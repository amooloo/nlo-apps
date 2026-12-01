"""Train the starting network (models/base.pt in the app folder -> shipped as xray/base/base.pt) on PUBLIC cephs.

Not run in the office: this is how the network the app starts from was made, kept here so it can be made again.

Data: the Aariz dataset - 1000 lateral cephs from 7 x-ray machines, 29 landmarks marked by two orthodontists,
CC BY 4.0 (Khalid et al., Scientific Data 12, 1336 (2025), https://doi.org/10.6084/m9.figshare.27986417.v1).
tools/prep_aariz.py shrinks it to a folder of PNGs + meta.json first.

    python tools/pretrain_public.py DATA_DIR OUT.pt [--steps 9000] [--minutes 115]

It can be stopped and started again: OUT.pt.state holds where it was.

The network has one output per landmark of the app (xray.landmarks.CODES). The public x-rays have 23 of them
(AARIZ_MAP below); the rest (vertebra corners, forehead, stomion, soft-tissue menton, the lower-border point) are
left untaught here and are learned from the office's own confirmed tracings on top of this network.
"""
import argparse
import json
import math
import os
import random
import sys
import time

import numpy as np
import torch
from PIL import Image

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
from xray import model as M  # noqa: E402
from xray.landmarks import CODES  # noqa: E402

# Aariz symbol -> the app's code. MOL (where the first molars' mesial cusps meet) is taken midway between the
# upper and lower first-molar cusp tips.
AARIZ_MAP = {"S": "S", "N": "N", "Or": "Or", "Po": "Po", "Ar": "Ar", "PNS": "PNS", "ANS": "ANS", "A": "A",
             "UIA": "U1A", "UIT": "U1T", "LIT": "L1T", "LIA": "L1A", "B": "B", "Pog": "Pog", "Gn": "Gn", "Me": "Me",
             "Go": "Go", "Pn": "Prn", "Sn": "Sn", "Ls": "Ls", "Li": "Li", "Pog`": "Pos"}
AARIZ_MID = {"MOL": ("UMT", "LMT")}
TAUGHT = [c for c in CODES if c in set(AARIZ_MAP.values()) | set(AARIZ_MID)]

AUG = dict(rot=12.0, scale=(0.78, 1.25), shift=0.12)


def app_points(pts):
    out = {AARIZ_MAP[s]: tuple(v) for s, v in pts.items() if s in AARIZ_MAP}
    for c, (a, b) in AARIZ_MID.items():
        if a in pts and b in pts:
            out[c] = ((pts[a][0] + pts[b][0]) / 2, (pts[a][1] + pts[b][1]) / 2)
    return out


def load(data_dir, split, limit=None):
    meta = json.load(open(os.path.join(data_dir, "meta.json")))["meta"]
    rows = [m for m in meta if m["split"] == split][:limit]
    out = []
    for m in rows:
        img = np.asarray(Image.open(os.path.join(data_dir, m["id"] + ".png")).convert("L"))
        pts = app_points(m["pts"])
        facing = "right" if pts["N"][0] >= pts["S"][0] else "left"
        out.append(dict(id=m["id"], img=img, pts=pts, facing=facing, mm=m["mm"], machine=m["machine"]))
    return out


def tensorize(samples, size=M.INPUT):
    X = torch.zeros((len(samples), size, size), dtype=torch.uint8)
    XY = torch.zeros((len(samples), len(CODES), 2))
    P = torch.zeros((len(samples), len(CODES)))
    for i, s in enumerate(samples):
        canvas, info = M.prep(s["img"], s["facing"], size)
        X[i] = torch.from_numpy(np.round(canvas * 255).astype(np.uint8))
        for j, c in enumerate(CODES):
            if c in s["pts"]:
                XY[i, j] = torch.tensor(M.to_model(s["pts"][c], info))
                P[i, j] = 1.0
    return X, XY, P


def evaluate(net, samples, codes=CODES, usable=None):
    f = M.Finder(dict(state=net.state_dict(), codes=list(codes), usable=usable or list(codes), input=M.INPUT, arch={}))
    per = {}
    for s in samples:
        pred, _ = f.predict(s["img"], s["facing"])
        for c, v in pred.items():
            if c in s["pts"]:
                per.setdefault(c, []).append(math.hypot(v["x"] - s["pts"][c][0], v["y"] - s["pts"][c][1]) * s["mm"])
    e = np.concatenate([np.array(v) for v in per.values()])
    return dict(mre=round(float(e.mean()), 3), median=round(float(np.median(e)), 3),
                sdr2=round(float((e <= 2).mean() * 100), 1), sdr4=round(float((e <= 4).mean() * 100), 1), n=int(e.size),
                per_landmark={c: round(float(np.mean(v)), 2) for c, v in per.items()})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data")
    ap.add_argument("out")
    ap.add_argument("--steps", type=int, default=9000)
    ap.add_argument("--minutes", type=float, default=115.0, help="stop (to be started again) after this long")
    ap.add_argument("--batch", type=int, default=4)
    ap.add_argument("--lr", type=float, default=2e-3)
    ap.add_argument("--eval-every", type=int, default=500)
    ap.add_argument("--val-n", type=int, default=60)
    a = ap.parse_args()
    t0 = time.time()
    state_path = a.out + ".state"
    train = load(a.data, "train")
    val = load(a.data, "valid", a.val_n)
    X, XY, P = tensorize(train)
    out = M.INPUT // M.STRIDE
    print(f"{len(train)} to learn from, {len(val)} to check on; {len(TAUGHT)} of {len(CODES)} landmarks taught; "
          f"loaded in {time.time() - t0:.0f} s", flush=True)
    torch.manual_seed(0)
    net = M.CephNet(len(CODES))
    opt = torch.optim.AdamW(net.parameters(), lr=a.lr, weight_decay=1e-4)
    step, best, hist = 0, None, []
    if os.path.isfile(state_path):
        st = torch.load(state_path, map_location="cpu", weights_only=False)
        net.load_state_dict(st["net"])
        opt.load_state_dict(st["opt"])
        step, best, hist = st["step"], st["best"], st["hist"]
        print(f"going on from step {step}", flush=True)
    warm, n = 200, len(train)
    while step < a.steps:
        rng = random.Random(1000 + step)
        idx = [rng.randrange(n) for _ in range(a.batch)]
        imgs, xy = M.augment_batch(X[idx].float().div(255.0)[:, None], XY[idx], rng, out, **AUG)
        pres = P[idx] * ((xy[..., 0] >= 0) & (xy[..., 0] <= out - 1) & (xy[..., 1] >= 0) & (xy[..., 1] <= out - 1)).float()
        net.train()
        loss = M.heat_loss(net(M.normalize(imgs)), xy, pres)
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(net.parameters(), 5.0)
        step += 1
        lr = a.lr * (step / warm if step < warm else 0.5 * (1 + math.cos(math.pi * min(1.0, step / a.steps))))
        for g in opt.param_groups:
            g["lr"] = max(lr, 2e-5)
        opt.step()
        if step % 50 == 0:
            print(f"step {step}/{a.steps} loss {float(loss):.3f} lr {lr:.5f} {time.time() - t0:.0f}s", flush=True)
        done = step >= a.steps
        out_of_time = (time.time() - t0) > a.minutes * 60
        if step % a.eval_every == 0 or done or out_of_time:
            net.eval()
            with torch.no_grad():
                ev = evaluate(net, val)
            hist.append(dict(step=step, loss=round(float(loss), 4), mre=ev["mre"], sdr2=ev["sdr2"]))
            print(f"== step {step}: check MRE {ev['mre']} mm, median {ev['median']}, within 2 mm {ev['sdr2']}%", flush=True)
            if best is None or ev["mre"] < best["mre"]:
                best = dict(ev, step=step)
                torch.save(dict(state={k: v.detach().clone() for k, v in net.state_dict().items()}, codes=list(CODES),
                                usable=list(TAUGHT), taught=list(TAUGHT), input=M.INPUT, arch={}, version=0, base=True,
                                source="Aariz (CC BY 4.0)", n_train=len(train), val=ev, history=hist, step=step), a.out)
            torch.save(dict(net=net.state_dict(), opt=opt.state_dict(), step=step, best=best, hist=hist), state_path)
        if out_of_time and not done:
            print(f"out of time at step {step}; start again to go on", flush=True)
            return
    print(f"finished: best check MRE {best['mre']} mm at step {best['step']}", flush=True)


if __name__ == "__main__":
    main()
