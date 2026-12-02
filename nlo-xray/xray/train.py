"""Learning from the doctor's confirmed tracings, on this PC.

    xray/base/base.pt          the STARTING network, shipped with the app: trained on 1000 public cephs (Aariz,
                               CC BY 4.0; tools/pretrain_public.py). In use until a tuned one beats it.
    models/current.pt          the network tuned to this office's x-rays (absent until one passes its check)
    models/prev_<stamp>.pt     the previous three, for going back
    models/base_check.json     how the starting network does on this office's confirmed tracings
    models/status.json         what happened last time (counts, accuracy, accepted or not, why)
    models/train.log           the full log

What counts as a lesson: every x-ray whose tracing was confirmed. Its points are taken as the truth, whether the
app placed them and the doctor accepted them or he moved them himself - except a point that sits far from where
that tracing's other points put it (shape.stray_points), which is left out until he has looked at it.

How a new x-ray is placed (place()): the network places the points it has proved itself on; a point the others
rule out is dropped; every remaining point goes where the office's average tracing puts it, fitted to the points
the network did place.

Which points the network is trusted with is decided on this office's own x-rays, point by point: the network's
miss against the average tracing's miss, on x-rays the network did not learn from. So a point is never placed by
the network when the average tracing would have done better.

Tuning (from TUNE_MIN_CASES confirmed tracings): the starting network is trained further on the office's tracings.
The check is five-fold: the tracings are split in five, and five times a network tuned on four parts is tested on
the fifth, so every tracing is a test once and none is tested by a network that saw it. The tuned network is used
only if it does better that way than the starting network does on the same x-rays. Then it is tuned once more on
all of them, for as many steps as did best in the check.

Without a starting network (the file removed) the app learns from scratch as before 1.12: MIN_CASES tracings, a
fifth held back, and the first network must average under FIRST_MODEL_MAX_MRE.

The CVM thresholds are tuned to the doctor's own flat / concave and body-shape judgements at the same time
(cvm.fit_thresholds).
"""
import datetime as dt
import glob
import hashlib
import json
import math
import os
import random
import shutil
import threading
import time

import numpy as np
import torch

from . import model as M
from . import shape as shape_mod
from .cvm import features as cvm_features, fit_thresholds
from .geometry import to_canonical, facing_of, dist
from .imageio import load_png
from .landmarks import CODES, GROUP_OF

MIN_CASES = 15           # from scratch (no starting network): confirmed tracings before the first network
TUNE_MIN_CASES = 8       # with the starting network: confirmed tracings before it is tuned to this office
MIN_PER_LANDMARK = 6     # a landmark the starting network does not know needs this many examples
MIN_TO_JUDGE = 3         # ... and any landmark this many, to be judged on this office's x-rays
FIRST_MODEL_MAX_MRE = 4.0
KEEP_PREV = 3
FOLDS = 5
MIN_PLACED = 6           # network points that must hang together before a tracing is built on them
GOOD_MM = 3.0            # a point the network places this well is trusted outright
MAX_TUNE_STEPS = 300     # tuning past this only fits the tracings harder (their own x-rays got no closer after ~100)
MAX_SCRATCH_STEPS = 8000
TUNE_AUG = dict(rot=10.0, scale=(0.82, 1.2), shift=0.10)
SCHEME = 2               # how rounds are run and judged; a round recorded under an older scheme is run again
BASE_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "base", "base.pt")


def _now():
    return dt.datetime.now().replace(microsecond=0).isoformat()


def _hash(s):
    return hashlib.sha1(s.encode()).hexdigest()


# ---------------------------------------------------------------------------------------- placing and scoring

def place(raw, shape, usable, facing=None):
    """What a new x-ray gets. raw: {code: {x, y, conf}} from the network (every landmark); usable: the landmarks it
    is trusted with. Returns {code: dict(x, y, by, conf)} for every landmark: by 'model' where the network's point
    stands, by 'template' where the average tracing (fitted to those) puts it. Empty when fewer than MIN_PLACED of
    the network's points agree with each other (not a ceph it can read): the doctor then starts from S, N, Me."""
    pts = {c: (v["x"], v["y"]) for c, v in raw.items() if c in usable}
    out_of_line = shape_mod.inconsistent(pts, shape, facing)
    known = {c: p for c, p in pts.items() if c not in out_of_line}
    if len(known) < MIN_PLACED:          # the network found too little that hangs together: no tracing from this
        return {}
    out = {c: dict(x=p[0], y=p[1], by="model", conf=raw[c].get("conf")) for c, p in known.items()}
    rest = [c for c in CODES if c not in known]
    for c, (x, y) in shape_mod.fill_missing(known, rest, shape).items():
        out[c] = dict(x=x, y=y, by="template", conf=None)
    return out


def _errors(points, sample):
    """{code: mm off} for the landmarks this confirmed tracing has."""
    return {c: math.hypot(v[0] - sample["pts"][c][0], v[1] - sample["pts"][c][1]) * sample["mm"]
            for c, v in points.items() if c in sample["pts"]}


def choose_usable(raws, samples, shapes, candidates, keep=()):
    """Point by point: is the network's own point better than the average tracing's, on these x-rays?

    raws {id: raw}, shapes {id: the average tracing made without that x-ray}. Returns (usable set, net error per
    landmark, average-tracing error per landmark)."""
    net = {}
    for s in samples:
        for c, e in _errors({c: (v["x"], v["y"]) for c, v in raws[s["id"]].items()}, s).items():
            net.setdefault(c, []).append(e)
    net_err = {c: float(np.mean(v)) for c, v in net.items() if len(v) >= MIN_TO_JUDGE and c in candidates}
    good = {c for c, e in net_err.items() if e <= GOOD_MM}
    if len(good) < 6:
        good = set(sorted(net_err, key=net_err.get)[:6])
    fill = {}
    for s in samples:
        placed = place(raws[s["id"]], shapes[s["id"]], good, s["facing"])
        for c, e in _errors({c: (v["x"], v["y"]) for c, v in placed.items() if v["by"] == "template"}, s).items():
            fill.setdefault(c, []).append(e)
    fill_err = {c: float(np.mean(v)) for c, v in fill.items()}
    usable = set(good) | {c for c, e in net_err.items() if c not in good and e < fill_err.get(c, float("inf"))}
    return usable | set(keep), net_err, fill_err


def score(raws, samples, shapes, usable):
    """The errors of what the doctor would get (place()) on these x-rays: mean radial error and success rates."""
    errs, per = [], {}
    for s in samples:
        placed = place(raws[s["id"]], shapes[s["id"]], usable, s["facing"]) or raws[s["id"]]   # unreadable: its misses still count
        for c, e in _errors({c: (v["x"], v["y"]) for c, v in placed.items()}, s).items():
            errs.append(e)
            per.setdefault(c, []).append(e)
    if not errs:
        return None
    e = np.array(errs)
    # the vertebrae apart: the neck is held differently on every x-ray, so they are the hardest to place and would
    # hide how close the points of the face are
    face = [x for c, v in per.items() if GROUP_OF[c] != "cvm" for x in v]
    neck = [x for c, v in per.items() if GROUP_OF[c] == "cvm" for x in v]
    return dict(mre=round(float(e.mean()), 2), median=round(float(np.median(e)), 2),
                sdr2=round(float((e <= 2).mean() * 100), 1), sdr25=round(float((e <= 2.5).mean() * 100), 1),
                sdr3=round(float((e <= 3).mean() * 100), 1), sdr4=round(float((e <= 4).mean() * 100), 1),
                mre_face=round(float(np.mean(face)), 2) if face else None,
                sdr2_face=round(float((np.array(face) <= 2).mean() * 100), 1) if face else None,
                mre_cvm=round(float(np.mean(neck)), 2) if neck else None,
                n_points=int(e.size), per_landmark={c: round(float(np.mean(v)), 2) for c, v in sorted(per.items())})


class Trainer:
    def __init__(self, root, store, get_settings, log=print, base_path=BASE_PATH):
        self.root = root
        self.store = store
        self.get_settings = get_settings
        self.dir = os.path.join(root, "models")
        os.makedirs(self.dir, exist_ok=True)
        self.log_path = os.path.join(self.dir, "train.log")
        self._print = log
        self.lock = threading.Lock()          # one training at a time
        self.model_lock = threading.RLock()   # swapping the network in use
        self.finder = None
        self.running = False
        self.progress = {}
        self.stop_flag = threading.Event()
        self.min_steps = 200          # the shortest round (tests lower it)
        self.max_tune_steps = MAX_TUNE_STEPS
        self._shape_cache = (None, None)
        self.base_ckpt = None
        if base_path and os.path.isfile(base_path) and not os.environ.get("NLO_XRAY_NO_BASE"):
            try:
                self.base_ckpt = torch.load(base_path, map_location="cpu", weights_only=False)
            except Exception as ex:  # noqa
                self.log(f"could not load the starting network ({ex})")
        self.load_current()

    # ------------------------------------------------------------------ files
    @property
    def current_path(self):
        return os.path.join(self.dir, "current.pt")

    @property
    def status_path(self):
        return os.path.join(self.dir, "status.json")

    @property
    def base_check_path(self):
        return os.path.join(self.dir, "base_check.json")

    def log(self, msg):
        line = f"{time.strftime('%Y-%m-%d %H:%M:%S')}  {msg}"
        try:
            self._print(line)
        except Exception:  # noqa
            pass
        try:
            with open(self.log_path, "a", encoding="utf-8") as f:
                f.write(line + "\n")
        except OSError:
            pass

    def min_cases(self):
        return TUNE_MIN_CASES if self.base_ckpt else MIN_CASES

    def status(self):
        try:
            with open(self.status_path, encoding="utf-8") as f:
                st = json.load(f)
        except (OSError, ValueError):
            st = {}
        st["running"] = self.running
        st["progress"] = dict(self.progress)
        st["model"] = self.model_info()
        st["confirmed"] = len(self.confirmed_cases())
        st["min_cases"] = self.min_cases()
        st["has_base"] = bool(self.base_ckpt)
        st["previous"] = [os.path.basename(p) for p in sorted(glob.glob(os.path.join(self.dir, "prev_*.pt")))]
        if self.base_ckpt and os.path.isfile(self.current_path):
            st["previous"] = st["previous"] or ["the starting network"]
        return st

    def _write_status(self, st):
        tmp = self.status_path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(st, f, indent=1)
        os.replace(tmp, self.status_path)

    def base_check(self):
        try:
            with open(self.base_check_path, encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            return None

    def load_current(self):
        with self.model_lock:
            if os.path.isfile(self.current_path):
                try:
                    self.finder = M.Finder.load(self.current_path)
                    return True
                except Exception as ex:  # noqa
                    self.log(f"could not load the current network ({ex}); using the starting network")
            self.finder = None
            if self.base_ckpt:
                self.finder = M.Finder(self.base_ckpt)
                bc = self.base_check()
                if bc and bc.get("usable"):
                    self.finder.usable = set(bc["usable"])
                return True
            return False

    def model_info(self):
        f = self.finder
        if not f:
            return None
        c = f.ckpt
        if c.get("base"):
            bc = self.base_check() or {}
            v = bc if bc.get("mre") is not None else {}
            return dict(version=0, base=True, source=c.get("source"), trained=None, n_train=c.get("n_train"),
                        n_val=v.get("n"), checked_on="yours" if v else "public",
                        mre=v.get("mre", (c.get("val") or {}).get("mre")), sdr2=v.get("sdr2", (c.get("val") or {}).get("sdr2")),
                        mre_face=v.get("mre_face"), sdr2_face=v.get("sdr2_face"), mre_cvm=v.get("mre_cvm"),
                        per_landmark=v.get("per_landmark"), usable=sorted(f.usable), public_mre=(c.get("val") or {}).get("mre"))
        return dict(version=c.get("version"), base=False, tuned=bool(c.get("tuned_from")), trained=c.get("trained"),
                    n_train=c.get("n_train"), n_val=c.get("n_val"), checked_on="yours",
                    mre=c.get("val", {}).get("mre"), sdr2=c.get("val", {}).get("sdr2"),
                    mre_face=c.get("val", {}).get("mre_face"), sdr2_face=c.get("val", {}).get("sdr2_face"),
                    mre_cvm=c.get("val", {}).get("mre_cvm"),
                    per_landmark=c.get("val", {}).get("per_landmark"), usable=sorted(f.usable),
                    base_mre=c.get("base_mre"))

    # ------------------------------------------------------------------ data
    def confirmed_cases(self):
        return [c for c in self.store.list() if c.get("status") == "confirmed" and len(c.get("landmarks") or {}) >= 3]

    def average(self):
        """(the office's average tracing, how many confirmed tracings are in it) - kept until a tracing changes."""
        conf = self.confirmed_cases()
        key = (len(conf), max([c.get("confirmed_at") or "" for c in conf] + [""]), getattr(self.store, "gen", 0))
        if self._shape_cache[0] != key:
            tr = [(self.store.points_px(c), c.get("facing"), (c.get("calibration") or {}).get("mm_per_px")) for c in conf]
            self._shape_cache = (key, shape_mod.mean_shape(tr))
        return self._shape_cache[1]

    def strays(self, case, shape=None):
        """{code: mm off} for this tracing's points that sit far from where its other points put them, less the ones
        the doctor confirmed as they are (case['stray_ok'])."""
        shape = shape or self.average()[0]
        ok = set(case.get("stray_ok") or [])
        return {c: v for c, v in shape_mod.stray_points(self.store.points_px(case), shape).items() if c not in ok}

    def lesson_points(self, case, shape=None):
        bad = self.strays(case, shape)
        return {c: p for c, p in self.store.points_px(case).items() if c not in bad}

    def _sample(self, case, max_side=1024, shape=None):
        """One confirmed tracing, with its image scaled down to max_side (the network sees 512 anyway), so a
        few hundred cases fit in memory."""
        all_pts = self.store.points_px(case)
        pts = self.lesson_points(case, shape)
        facing = case.get("facing") or facing_of(all_pts) or "right"
        img = load_png(self.store.image_path(case["id"]))
        mm = (case.get("calibration") or {}).get("mm_per_px")
        if not mm and "S" in pts and "N" in pts and dist(pts["S"], pts["N"]) > 0:
            mm = 68.0 / dist(pts["S"], pts["N"])        # uncalibrated: errors judged on an SN of 68 mm
        mm = mm or 0.1
        h, w = img.shape
        k = min(1.0, max_side / float(max(h, w)))
        if k < 1.0:
            from PIL import Image
            img = np.asarray(Image.fromarray(img).resize((max(1, round(w * k)), max(1, round(h * k))), Image.BILINEAR))
            ky, kx = img.shape[0] / h, img.shape[1] / w
            pts = {c: ((x + 0.5) * kx - 0.5, (y + 0.5) * ky - 0.5) for c, (x, y) in pts.items()}
            mm = mm / ((kx + ky) / 2)
        return dict(id=case["id"], img=img, facing=facing, pts=pts, mm=mm, cal=(case.get("calibration") or {}).get("mm_per_px"))

    def _tensorize(self, samples, codes, size):
        X = np.zeros((len(samples), 1, size, size), np.float32)
        XY = np.zeros((len(samples), len(codes), 2), np.float32)
        P = np.zeros((len(samples), len(codes)), np.float32)
        infos = []
        for i, s in enumerate(samples):
            canvas, info = M.prep(s["img"], s["facing"], size)
            X[i, 0] = canvas
            infos.append(info)
            for j, c in enumerate(codes):
                if c in s["pts"]:
                    XY[i, j] = M.to_model(s["pts"][c], info)
                    P[i, j] = 1.0
        return torch.from_numpy(X), torch.from_numpy(XY), torch.from_numpy(P), infos

    @staticmethod
    def _shapes_without(samples):
        """{id: the average tracing made from the other samples} - so a tracing is never judged against an average
        it is part of."""
        tr = {s["id"]: (s["pts"], s["facing"], s["mm"]) for s in samples}
        return {s["id"]: shape_mod.mean_shape([v for k, v in tr.items() if k != s["id"]])[0] for s in samples}

    # ------------------------------------------------------------------ evaluation
    @staticmethod
    def raw(finder, sample):
        return finder.predict(sample["img"], sample["facing"], everything=True)[0]

    @staticmethod
    def evaluate(finder, samples):
        """Errors (mm) of a finder's own points on held-out samples (no average tracing involved)."""
        errs, per = [], {}
        for s in samples:
            pred, _ = finder.predict(s["img"], s["facing"])
            for c, v in pred.items():
                if c in s["pts"]:
                    e = math.hypot(v["x"] - s["pts"][c][0], v["y"] - s["pts"][c][1]) * s["mm"]
                    errs.append(e)
                    per.setdefault(c, []).append(e)
        if not errs:
            return None
        e = np.array(errs)
        return dict(mre=round(float(e.mean()), 2), sdr2=round(float((e <= 2).mean() * 100), 1),
                    sdr25=round(float((e <= 2.5).mean() * 100), 1), sdr3=round(float((e <= 3).mean() * 100), 1),
                    sdr4=round(float((e <= 4).mean() * 100), 1), n_points=int(e.size),
                    per_landmark={c: round(float(np.mean(v)), 2) for c, v in sorted(per.items())})

    def check_base(self, samples=None):
        """How the starting network does on this office's confirmed tracings (it never saw them), and which points
        it is trusted with here. Written to models/base_check.json; applied at once when it is the network in use."""
        if not self.base_ckpt:
            return None
        if samples is None:
            shape = self.average()[0]
            samples = [self._sample(c, shape=shape) for c in self.confirmed_cases()]
        taught = list(self.base_ckpt.get("taught") or self.base_ckpt.get("usable") or CODES)
        if len(samples) < MIN_TO_JUDGE:
            return None
        base = M.Finder(self.base_ckpt)
        raws = {s["id"]: self.raw(base, s) for s in samples}
        shapes = self._shapes_without(samples)
        counts = {c: sum(1 for s in samples if c in s["pts"]) for c in CODES}
        keep = [c for c in taught if counts[c] < MIN_TO_JUDGE]          # no evidence either way: trust what it was taught
        usable, net_err, fill_err = choose_usable(raws, samples, shapes, set(taught), keep)
        sc = score(raws, samples, shapes, usable)
        out = dict(sc, n=len(samples), at=_now(), usable=sorted(usable),
                   net_per_landmark={c: round(v, 2) for c, v in sorted(net_err.items())},
                   fill_per_landmark={c: round(v, 2) for c, v in sorted(fill_err.items())})
        tmp = self.base_check_path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(out, f, indent=1)
        os.replace(tmp, self.base_check_path)
        with self.model_lock:
            if self.finder and self.finder.ckpt.get("base"):
                self.finder.usable = set(usable)
        self.log(f"   starting network on your {len(samples)} confirmed tracings: {sc['mre']} mm on average "
                 f"(face {sc['mre_face']} mm, vertebrae {sc['mre_cvm']} mm), {sc['sdr2']}% of points within 2 mm; "
                 f"trusted with {len(usable)} of {len(CODES)} points")
        return dict(out, raws=raws, shapes=shapes)

    # ------------------------------------------------------------------ training
    def _run(self, train, codes, steps, init=None, seed=0, size=M.INPUT, batch=4, lr=2e-3, head_lr=None, aug=None,
             eval_every=100, on_eval=None, done_before=0, total_all=None):
        """The training loop. steps: a number, or a function of the seconds one step takes (called once, after the
        first few steps). on_eval(step, net, last) is called every eval_every steps and at the end."""
        torch.manual_seed(seed)
        rng = random.Random(seed)
        X, XY, P, _ = self._tensorize(train, codes, size)
        out = size // M.STRIDE
        net = M.CephNet(len(codes))
        if init is not None:
            net.load_state_dict(init)
        heads = [p for n_, p in net.named_parameters() if n_.startswith(("local.", "sc."))]
        body = [p for n_, p in net.named_parameters() if not n_.startswith(("local.", "sc."))]
        groups = [dict(params=body, lr=lr, base=lr), dict(params=heads, lr=head_lr or lr, base=head_lr or lr)]
        opt = torch.optim.AdamW(groups, lr=lr, weight_decay=1e-4)
        n = len(train)
        t0 = time.time()
        planned = steps if isinstance(steps, int) else None
        probe = min(10, self.min_steps)
        warm = 30 if init is None else 15
        step = 0
        while True:
            if self.stop_flag.is_set():
                self.log("training stopped on request")
                break
            idx = [rng.randrange(n) for _ in range(min(batch, n))]
            imgs, xy = M.augment_batch(X[idx], XY[idx], rng, out, **(aug or {}))
            pres = P[idx] * ((xy[..., 0] >= 0) & (xy[..., 0] <= out - 1) & (xy[..., 1] >= 0) &
                             (xy[..., 1] <= out - 1)).float()
            net.train()
            loss = M.heat_loss(net(M.normalize(imgs)), xy, pres)
            opt.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 5.0)
            step += 1
            if planned is None and step == probe:
                per_step = (time.time() - t0) / step
                planned = int(steps(per_step))
                self.log(f"   {per_step:.2f} s a step -> {planned} steps")
            total = planned or max(probe, self.min_steps)
            k = step / warm if step < warm else 0.5 * (1 + math.cos(math.pi * min(1.0, step / total)))
            for gp in opt.param_groups:
                gp["lr"] = max(gp["base"] * k, gp["base"] * 0.02)
            opt.step()
            lv = float(loss.detach())
            self.progress.update(step=done_before + step, steps=total_all or total, loss=round(lv, 4),
                                 elapsed=round(time.time() - t0))
            last = planned is not None and step >= planned
            every = eval_every() if callable(eval_every) else eval_every
            if on_eval and (step % every == 0 or last):
                net.eval()
                on_eval(step, net, lv)
            if last:
                break
        return net, step, (time.time() - t0) / max(1, step)

    @staticmethod
    def _finder_of(net, codes, size=M.INPUT):
        return M.Finder(dict(codes=list(codes), input=size, usable=list(codes),
                             state={k: v.detach().clone() for k, v in net.state_dict().items()}))

    def _fit(self, train, val, codes, budget_s, seed=0):
        """From scratch (no starting network): one network, the best step on the held-back x-rays kept. It uses
        the whole time budget (before 1.12 a step limit cut a 90-minute round to about ten minutes)."""
        best = dict(ev=None, state=None)
        hist = []

        def on_eval(step, net, lv):
            f = self._finder_of(net, codes)
            ev = self.evaluate(f, val) if val else None
            hist.append(dict(step=step, loss=round(lv, 4), mre=ev and ev["mre"]))
            self.progress.update(val_mre=ev and ev["mre"])
            self.log(f"   step {step}  loss {lv:.3f}  held-out error {ev and ev['mre']} mm")
            if ev and (best["ev"] is None or ev["mre"] < best["ev"]["mre"]):
                best.update(ev=ev, state=f.ckpt["state"])

        def plan(per_step):
            return max(self.min_steps, min(MAX_SCRATCH_STEPS, budget_s / max(per_step, 1e-6)))

        net, _, _ = self._run(train, codes, plan, seed=seed, aug=TUNE_AUG, on_eval=on_eval)
        if best["state"] is None:
            best["state"] = {k: v.detach().clone() for k, v in net.state_dict().items()}
        return best["state"], best["ev"], hist

    def _tune(self, samples, counts, budget_s):
        """Tune the starting network to the office's tracings: the five-fold check, then once more on all of them.
        Returns (state, usable, score dict, steps used, history) or None when stopped."""
        init = self.base_ckpt["state"]
        taught = set(self.base_ckpt.get("taught") or self.base_ckpt.get("usable") or CODES)
        order = sorted(samples, key=lambda s: _hash(s["id"]))
        K = min(FOLDS, len(order))
        folds = [[s for i, s in enumerate(order) if i % K == k] for k in range(K)]
        shapes = self._shapes_without(samples)
        raws_at = {}                    # step -> {id: raw}
        plan = dict(steps=None, every=None)

        def steps_for(per_step):
            # K + 1 fits share the budget; checks on the held-back x-rays take about a sixth as long again
            n = int(budget_s * 0.85 / ((K + 1) * max(per_step, 1e-6) * 1.15))
            plan["steps"] = max(self.min_steps, min(self.max_tune_steps, n))
            plan["every"] = max(1, min(50, plan["steps"] // 6))
            return plan["steps"]

        for k in range(K):
            trn = [s for j, f in enumerate(folds) if j != k for s in f]
            val = folds[k]

            def on_eval(step, net, lv, val=val):
                f = self._finder_of(net, CODES)
                for s in val:
                    raws_at.setdefault(step, {})[s["id"]] = self.raw(f, s)

            # the first fold times a step and fixes the number of steps (and how often to test) for all of them
            self.progress.update(stage="checking", fold=k + 1, folds=K)
            first = plan["steps"] is None
            self._run(trn, CODES, steps_for if first else plan["steps"], init=init, seed=k, lr=2e-4,
                      head_lr=1e-3, aug=TUNE_AUG, eval_every=lambda: plan["every"] or 10 ** 9,
                      on_eval=on_eval, done_before=k * (plan["steps"] or 0),
                      total_all=(K + 1) * (plan["steps"] or self.min_steps))
            if self.stop_flag.is_set():
                return None
            self.log(f"   check {k + 1} of {K}: tuned on {len(trn)}, tested on {len(val)}")
        full = [st for st, r in raws_at.items() if len(r) == len(samples)]
        if not full:
            return None
        cand = {c for c in CODES if (c in taught and counts[c] >= MIN_TO_JUDGE) or counts[c] >= MIN_PER_LANDMARK}
        keep = [c for c in taught if counts[c] < MIN_TO_JUDGE]
        best = None
        hist = []
        for st in sorted(full):
            usable, net_err, fill_err = choose_usable(raws_at[st], samples, shapes, cand, keep)
            sc = score(raws_at[st], samples, shapes, usable)
            hist.append(dict(step=st, mre=sc["mre"], sdr2=sc["sdr2"]))
            self.log(f"   after {st} steps: {sc['mre']} mm on x-rays it was not tuned on (face {sc['mre_face']} mm, "
                     f"vertebrae {sc['mre_cvm']} mm), {sc['sdr2']}% within 2 mm")
            if best is None or sc["mre"] < best[2]["mre"]:
                best = (st, usable, dict(sc, net_per_landmark={c: round(v, 2) for c, v in sorted(net_err.items())},
                                         fill_per_landmark={c: round(v, 2) for c, v in sorted(fill_err.items())}))
        steps, usable, sc = best
        self.progress.update(stage="tuning on all", fold=K + 1, folds=K)
        net, _, _ = self._run(samples, CODES, steps, init=init, seed=99, lr=2e-4, head_lr=1e-3, aug=TUNE_AUG,
                              done_before=K * plan["steps"], total_all=K * plan["steps"] + steps)
        if self.stop_flag.is_set():
            return None
        state = {k: v.detach().clone() for k, v in net.state_dict().items()}
        return state, usable, sc, steps, hist

    def train(self, budget_min=None, reason="manual"):
        """One training round. Returns the status dict. Safe to call from a background thread."""
        if not self.lock.acquire(blocking=False):
            return dict(outcome="busy", message="A training round is already running.")
        self.running = True
        self.stop_flag.clear()
        self.progress = dict(stage="preparing")
        st = dict(started=_now(), reason=reason, scheme=SCHEME)
        try:
            settings = self.get_settings() or {}
            budget = 60 * float(budget_min or (settings.get("learning") or {}).get("budget_min") or 90)
            cases = self.confirmed_cases()
            st["n_cases"] = len(cases)
            self.log(f"training ({reason}): {len(cases)} confirmed tracings")
            # --- CVM thresholds from the doctor's own judgements (flat / concave, body shapes) on confirmed x-rays
            ex = []
            for c in cases:
                cv = c.get("cvm") or {}
                if cv.get("confirmed") and "cvm" not in (c.get("skipped") or []):
                    pts = self.store.points_px(c)
                    canon = to_canonical(pts, c.get("facing") or facing_of(pts) or "right")
                    ex.append((cvm_features(canon, (c.get("calibration") or {}).get("mm_per_px")), cv["confirmed"]))
            fit = fit_thresholds(ex)
            st["cvm"] = {k: fit[k] for k in ("accepted", "n", "default_agree", "loo_agree", "total", "message")}
            st["cvm"]["thresholds"] = fit["thresholds"]
            self.log("   CVM: " + fit["message"])
            # --- the network
            need = self.min_cases()
            shape = self.average()[0]
            left_out = {c["id"]: sorted(self.strays(c, shape)) for c in cases}
            left_out = {k: v for k, v in left_out.items() if v}
            st["left_out"] = left_out
            if left_out:
                self.log(f"   {sum(len(v) for v in left_out.values())} points on {len(left_out)} confirmed x-rays sit far "
                         f"from where their other points put them - left out of the lessons until they are checked")
            if len(cases) < need and not self.base_ckpt:
                st.update(outcome="waiting", message=f"{len(cases)} of the {need} confirmed tracings needed "
                                                     f"before the app learns to place the points itself.")
                return st
            samples = [self._sample(c, shape=shape) for c in cases]
            counts = {c: sum(1 for s in samples if c in s["pts"]) for c in CODES}
            if self.base_ckpt:
                return self._train_tuned(st, samples, counts, budget, need)
            return self._train_scratch(st, samples, counts, budget)
        except Exception as ex:  # noqa
            import traceback
            self.log("training failed: " + "".join(traceback.format_exception(ex))[-1500:])
            st.update(outcome="error", message=f"Training failed: {ex}")
            return st
        finally:
            st["finished"] = _now()
            try:
                self._write_status({k: v for k, v in st.items()})
            except OSError:
                pass
            self.progress = {}
            self.running = False
            self.lock.release()

    def _next_version(self):
        cur = 0
        if os.path.isfile(self.current_path) and self.finder and not self.finder.ckpt.get("base"):
            cur = int(self.finder.ckpt.get("version") or 0)
        try:
            with open(self.status_path, encoding="utf-8") as f:
                cur = max(cur, int(json.load(f).get("version") or 0))
        except (OSError, ValueError, TypeError):
            pass
        return cur + 1

    def _train_tuned(self, st, samples, counts, budget, need):
        """With the starting network: check it on the office's tracings, then (from `need` tracings) tune it."""
        self.progress = dict(stage="checking the starting network")
        bc = self.check_base(samples)
        st["base"] = bc and {k: bc[k] for k in ("mre", "mre_face", "mre_cvm", "sdr2", "sdr4", "n", "per_landmark")}
        if len(samples) < need:
            st.update(outcome="waiting", message=(
                f"The app places the points with its starting network"
                + (f" ({bc['mre']} mm off on average on your {bc['n']} confirmed tracings)" if bc else "")
                + f". At {need} confirmed tracings it is tuned to your x-rays ({len(samples)} so far)."))
            self.log("   " + st["message"])
            return st
        self.log(f"   tuning the starting network to {len(samples)} confirmed tracings, checked {min(FOLDS, len(samples))} ways")
        res = self._tune(samples, counts, budget)
        if res is None:
            st.update(outcome="stopped", message="Stopped before it finished; nothing changed.")
            return st
        state, usable, sc, steps, hist = res
        st["new"] = {k: v for k, v in sc.items() if k not in ("net_per_landmark", "fill_per_landmark")}
        st["current"] = st["base"]
        if bc and sc["mre"] > bc["mre"]:
            st.update(outcome="rejected", message=(
                f"Tuning to your {len(samples)} tracings did not beat the starting network on x-rays it was not tuned "
                f"on ({sc['mre']} mm against {bc['mre']} mm) - keeping what is in use."))
            self.log("   " + st["message"])
            return st
        ver = self._next_version()
        ckpt = dict(state=state, codes=CODES, usable=sorted(usable), input=M.INPUT, arch={}, version=ver,
                    trained=_now(), n_train=len(samples), n_val=len(samples), counts=counts, val=sc, history=hist,
                    tuned_from=self.base_ckpt.get("source") or "starting network", steps=steps,
                    base_mre=bc and bc["mre"])
        self._install(ckpt)
        st.update(outcome="accepted", version=ver, message=(
            f"Network v{ver} in use, tuned to your {len(samples)} confirmed tracings: {sc['mre']} mm off on average "
            f"on x-rays it was not tuned on (the face {sc['mre_face']} mm, the vertebrae {sc['mre_cvm']} mm; "
            f"{sc['sdr2']}% of points within 2 mm)"
            + (f"; the starting network: {bc['mre']} mm." if bc else ".")))
        self.log("   " + st["message"])
        return st

    def _train_scratch(self, st, samples, counts, budget):
        """No starting network: learn from scratch, a fifth of the tracings held back (as before 1.12)."""
        usable = [c for c in CODES if counts[c] >= 8]
        # hold back a fifth (at least 3), chosen by a hash so the split is stable from round to round
        order = sorted(samples, key=lambda s: _hash(s["id"]))
        nv = max(3, round(len(order) * 0.2))
        val, trn = order[:nv], order[nv:]
        self.progress = dict(stage="training", step=0)
        self.log(f"   learning from {len(trn)}, checking on {len(val)}; {len(usable)} of {len(CODES)} landmarks "
                 f"have >= 8 examples")
        state, ev, hist = self._fit(trn, val, CODES, budget)
        if self.stop_flag.is_set():
            st.update(outcome="stopped", message="Stopped before it finished; nothing changed.")
            return st
        ver = self._next_version()
        ckpt = dict(state=state, codes=CODES, usable=usable, input=M.INPUT, arch={}, version=ver,
                    trained=_now(), n_train=len(trn), n_val=len(val), counts=counts, val=ev or {}, history=hist)
        # --- the check against the network in use, on the same held-back x-rays
        new_ev = ev
        cur_ev = None
        with self.model_lock:
            if self.finder:
                cur_ev = self.evaluate(self.finder, val)
        st["new"], st["current"] = new_ev, cur_ev
        if new_ev is None:
            st.update(outcome="rejected", message="Could not check the new network (no held-back points).")
        elif cur_ev is None and new_ev["mre"] > FIRST_MODEL_MAX_MRE:
            st.update(outcome="rejected", message=f"First network averages {new_ev['mre']} mm on the held-back "
                      f"x-rays - not good enough yet (needs under {FIRST_MODEL_MAX_MRE:g} mm). More tracings will help.")
        elif cur_ev is not None and new_ev["mre"] > cur_ev["mre"]:
            st.update(outcome="rejected", message=f"New network {new_ev['mre']} mm vs current {cur_ev['mre']} mm on "
                      f"the same held-back x-rays - keeping the current one.")
        else:
            self._install(ckpt)
            st.update(outcome="accepted", version=ver,
                      message=f"Network v{ver} in use: average error {new_ev['mre']} mm on {len(val)} held-back "
                              f"x-rays, {new_ev['sdr2']}% of points within 2 mm.")
        self.log("   " + st["message"])
        return st

    def _install(self, ckpt):
        with self.model_lock:
            if os.path.isfile(self.current_path):
                stamp = time.strftime("%Y%m%d-%H%M%S")
                shutil.move(self.current_path, os.path.join(self.dir, f"prev_{stamp}.pt"))
                prev = sorted(glob.glob(os.path.join(self.dir, "prev_*.pt")))
                for old in prev[:-KEEP_PREV]:
                    try:
                        os.remove(old)
                    except OSError:
                        pass
            tmp = self.current_path + ".tmp"
            torch.save(ckpt, tmp)
            os.replace(tmp, self.current_path)
            self.finder = M.Finder(ckpt)

    def rollback(self):
        """Back to the previous tuned network; with none left, back to the starting network."""
        with self.model_lock:
            prev = sorted(glob.glob(os.path.join(self.dir, "prev_*.pt")))
            if not prev and not (self.base_ckpt and os.path.isfile(self.current_path)):
                return False
            if os.path.isfile(self.current_path):
                os.replace(self.current_path, os.path.join(self.dir, "rejected_" + time.strftime("%Y%m%d-%H%M%S") + ".pt"))
            if prev:
                os.replace(prev[-1], self.current_path)
                self.log(f"went back to {os.path.basename(prev[-1])}")
            else:
                self.log("went back to the starting network")
            return self.load_current()

    def predict(self, img_u8, facing=None):
        with self.model_lock:
            if not self.finder:
                return None, facing
            return self.finder.predict(img_u8, facing)

    def place(self, img_u8, facing=None):
        """Every landmark for a new x-ray (see place()). Returns ({code: dict(x, y, by, conf)}, facing) or (None, facing)."""
        with self.model_lock:
            f = self.finder
            if not f:
                return None, facing
            raw, facing = f.predict(img_u8, facing, everything=True)
            usable = set(f.usable)
        return place(raw, self.average()[0], usable, facing), facing


class Nightly:
    """Starts a training round in the evening window when there are new confirmed tracings and the
    app has been idle for a while (default 7 pm - 1 am, so it never overlaps Tray Maker's 1-5 am round
    when both run on the same PC)."""

    def __init__(self, trainer, get_settings, last_activity):
        self.trainer = trainer
        self.get_settings = get_settings
        self.last_activity = last_activity

    def due(self, now=None):
        now = now or dt.datetime.now()
        cfg = (self.get_settings() or {}).get("learning") or {}
        if cfg.get("nightly") is False:
            return False
        start, end = int(cfg.get("window_start", 19)), int(cfg.get("window_end", 1))
        h = now.hour
        in_window = (start <= h or h < end) if start > end else (start <= h < end)
        if not in_window or self.trainer.running:
            return False
        if time.time() - self.last_activity() < 15 * 60:
            return False
        st = self.trainer.status()
        newest = max([c.get("confirmed_at") or "" for c in self.trainer.confirmed_cases()] + [""])
        if not newest:
            return False
        if self.trainer.base_ckpt and st.get("scheme") != SCHEME and st.get("started"):
            return True                # the last round was run the old way (before the starting network): run it again
        if newest <= (st.get("started") or ""):
            return False               # nothing confirmed or corrected since the last round started
        try:                           # at most one round in 6 hours (once an evening)
            if now - dt.datetime.fromisoformat(st.get("finished")) < dt.timedelta(hours=6):
                return False
        except (TypeError, ValueError):
            pass
        return True

    def run_forever(self, every_s=600):
        while True:
            try:
                if self.due():
                    self.trainer.train(reason="nightly")
            except Exception as ex:  # noqa
                self.trainer.log(f"nightly check failed: {ex}")
            time.sleep(every_s)
