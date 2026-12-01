"""NLO X-Ray Reader - the local web app.

Serves the page to the office network and keeps everything in this app folder on this PC: the x-rays
(cases/), the tracings, the trained network (models/) and the settings (settings.json). Every page it serves
carries a Content-Security-Policy that stops the browser from loading or sending anything to anywhere but this PC.
The app makes one kind of outbound connection, and only on a click: *Write AI summary* sends the open tracing's
numbers (never the name, chart number, dates, notes or the x-ray) from this PC to the office's AISA - see
xray/ai_summary.py. Settings -> Privacy turns it off.
"""
import asyncio
import base64
import io
import re
import datetime as dt
import hashlib
import hmac
import json
import mimetypes
import os
import secrets
import sys
import threading
import time

for _ext, _mt in ((".js", "application/javascript"), (".mjs", "application/javascript"), (".css", "text/css"),
                  (".html", "text/html"), (".json", "application/json"), (".woff2", "font/woff2"),
                  (".png", "image/png"), (".svg", "image/svg+xml")):
    mimetypes.add_type(_mt, _ext)   # Windows registries sometimes map .js to text/plain

import numpy as np  # noqa: E402
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile  # noqa: E402
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from PIL import Image  # noqa: E402
from starlette.concurrency import run_in_threadpool  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from xray import __version__  # noqa: E402
from xray import geometry as geo  # noqa: E402
from xray.analysis import DEFAULT_CUTOFFS, DEFAULT_NORMS, MEASURES, analyze  # noqa: E402
from xray.cvm import DEFAULT_THRESHOLDS, clean_marks  # noqa: E402
from xray import ai_summary  # noqa: E402
from xray import iortho  # noqa: E402
from xray import outline_learn  # noqa: E402
from xray import outlines as outlines_mod  # noqa: E402
from xray import ruler as ruler_mod  # noqa: E402
from xray.imageio import ImageReadError, is_dicom_bytes, load_png  # noqa: E402
from xray.landmarks import ANCHORS, BY_CODE, CODES, GROUP_OF, LABEL, OPTIONAL, codes_in_group, public_definitions  # noqa: E402
from xray.shape import fill_missing, place_from_anchors  # noqa: E402
from xray.store import Store, age_years  # noqa: E402
from xray.train import Nightly, Trainer  # noqa: E402

STATIC = os.path.join(ROOT, "app", "static")
# where the x-rays, tracings, networks and settings are kept: the app folder, unless NLO_XRAY_DATA says otherwise
DATA = os.environ.get("NLO_XRAY_DATA") or ROOT
os.makedirs(DATA, exist_ok=True)
SETTINGS_PATH = os.path.join(DATA, "settings.json")
SESSIONS_PATH = os.path.join(DATA, "sessions.json")
MAX_UPLOAD = 200 * 1024 * 1024

DEFAULT_SETTINGS = {
    "norms": {},
    "cutoffs": {},
    "cvm": {"mode": "auto", "thresholds": {}, "tuned": None},
    "calibration": {"default_mm_per_px": None, "magnification": 1.13, "ruler_auto": True, "ruler_mm": ruler_mod.MARK_MM},
    "learning": {"nightly": True, "window_start": 19, "window_end": 1, "budget_min": 90},
    "passcode": None,           # {"salt": ..., "hash": ...} when set
    "ai": {"enabled": True},    # the AI summary: numbers only, to the office's AISA, on a click
}

_settings_lock = threading.RLock()


def _deep_merge(base, extra):
    out = json.loads(json.dumps(base))
    for k, v in (extra or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def load_settings():
    with _settings_lock:
        try:
            with open(SETTINGS_PATH, encoding="utf-8") as f:
                saved = json.load(f)
        except (OSError, ValueError):
            saved = {}
        return _deep_merge(DEFAULT_SETTINGS, saved)


def save_settings(s):
    with _settings_lock:
        tmp = SETTINGS_PATH + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(s, f, indent=1)
        os.replace(tmp, SETTINGS_PATH)


def effective_settings(s=None):
    """Settings as the analysis uses them: the CVM thresholds tuned to the doctor's calls when on."""
    s = s or load_settings()
    cvm = s.get("cvm") or {}
    thr = dict(DEFAULT_THRESHOLDS)
    if cvm.get("mode") == "auto" and (cvm.get("tuned") or {}).get("accepted"):
        thr.update(cvm["tuned"].get("thresholds") or {})
    elif cvm.get("mode") == "manual":
        thr.update(cvm.get("thresholds") or {})
    return dict(norms=s.get("norms") or {}, cutoffs=s.get("cutoffs") or {}, cvm=dict(thresholds=thr))


STORE = Store(DATA)
LAST_ACTIVITY = [0.0]


def _log(msg):
    print(msg, flush=True)


def _after_training(st):
    """Keep the CVM thresholds the trainer tuned to the doctor's calls."""
    if not st or "cvm" not in st:
        return
    s = load_settings()
    s.setdefault("cvm", {})["tuned"] = dict(st["cvm"], when=st.get("finished") or st.get("started"))
    save_settings(s)


TRAINER = Trainer(DATA, STORE, load_settings, log=_log)
_orig_train = TRAINER.train


def _train_and_keep(*a, **kw):
    st = _orig_train(*a, **kw)
    try:
        _after_training(st)
    except Exception as ex:  # noqa
        _log(f"could not keep the CVM tuning: {ex}")
    return st


TRAINER.train = _train_and_keep


class BaseCheck:
    """Keeps models/base_check.json current while the starting network is the one in use: how it does on the
    confirmed tracings, and which points it is trusted with here. A few seconds of work, off the request thread."""

    def __init__(self):
        self._lock = threading.Lock()

    def due(self):
        f = TRAINER.finder
        if not (f and f.ckpt.get("base")) or TRAINER.running:
            return False
        n = len(TRAINER.confirmed_cases())
        bc = TRAINER.base_check()
        return n >= 3 and (not bc or bc.get("n") != n)

    def run(self):
        if not self._lock.acquire(blocking=False):
            return
        try:
            if self.due():
                TRAINER.check_base()
        except Exception as ex:  # noqa
            _log(f"could not check the starting network: {ex}")
        finally:
            self._lock.release()

    def soon(self):
        if self.due():
            threading.Thread(target=self.run, name="base-check", daemon=True).start()


BASE_CHECK = BaseCheck()
if not os.environ.get("NLO_XRAY_NO_NIGHTLY"):
    BASE_CHECK.soon()
NIGHTLY = Nightly(TRAINER, load_settings, lambda: LAST_ACTIVITY[0])
if not os.environ.get("NLO_XRAY_NO_NIGHTLY"):
    threading.Thread(target=NIGHTLY.run_forever, name="nightly", daemon=True).start()


class OutlineLearning:
    """The doctor's own outline shapes (xray/outline_learn.py), learned from the outlines he fixed on his confirmed
    x-rays: kept in memory and on this PC (outline_learning.json), learned again a few seconds after he changes a
    confirmed x-ray - and once at start, so what he fixed before this version counts too."""

    def __init__(self, path, store, log):
        self.path, self.store, self.log = path, store, log
        self.learned = None
        self._due = None
        self._cv = threading.Condition()
        try:
            with open(path, encoding="utf-8") as f:
                d = json.load(f)
            if d.get("version") == outline_learn.VERSION:
                self.learned = d
        except (OSError, ValueError):
            pass

    def relearn(self):
        cases = [dict(points=STORE.points_px(c), facing=c.get("facing"), contours=c.get("contours") or {},
                      mm_per_px=(c.get("calibration") or {}).get("mm_per_px"))
                 for c in self.store.list() if c.get("status") == "confirmed" and c.get("contours")]
        learned = outline_learn.learn(cases)
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(learned, f)
        os.replace(tmp, self.path)
        self.learned = learned
        return learned

    def soon(self, delay=6.0):
        """Learn again once nothing has changed for `delay` seconds."""
        with self._cv:
            self._due = time.time() + delay
            self._cv.notify()

    def run_forever(self):
        while True:
            with self._cv:
                while self._due is None:
                    self._cv.wait()
                wait = self._due - time.time()
                if wait > 0:
                    self._cv.wait(wait)
                    continue
                self._due = None
            try:
                self.relearn()
            except Exception as ex:  # noqa - learning outlines must never stop the app
                self.log(f"outline learning failed: {ex}")


OUTLINES = OutlineLearning(os.path.join(DATA, "outline_learning.json"), STORE, _log)
if not os.environ.get("NLO_XRAY_NO_NIGHTLY"):            # (the tests learn when they say)
    threading.Thread(target=OUTLINES.run_forever, name="outline-learning", daemon=True).start()
    OUTLINES.soon(3.0)

app = FastAPI(title="NLO X-Ray Reader", docs_url=None, redoc_url=None, openapi_url=None)

CSP = ("default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; "
       "connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; "
       "form-action 'self'")

# ----------------------------------------------------------------------------- passcode (optional)
_sessions_lock = threading.Lock()


def _load_sessions():
    try:
        with open(SESSIONS_PATH, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _save_sessions(d):
    tmp = SESSIONS_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(d, f)
    os.replace(tmp, SESSIONS_PATH)


def _hash_code(code, salt):
    return base64.b64encode(hashlib.pbkdf2_hmac("sha256", code.encode(), salt.encode(), 120_000)).decode()


def passcode_on():
    return bool((load_settings().get("passcode") or {}).get("hash"))


def _session_ok(request):
    tok = request.cookies.get("nlo_xray")
    if not tok:
        return False
    with _sessions_lock:
        exp = _load_sessions().get(hashlib.sha256(tok.encode()).hexdigest())
    return bool(exp and exp > time.time())


OPEN_PATHS = {"/", "/api/login", "/api/hello", "/favicon.ico"}


@app.middleware("http")
async def guard(request: Request, call_next):
    path = request.url.path
    if request.method in ("POST", "PATCH", "PUT", "DELETE") and path.startswith("/api/") and path != "/api/login":
        LAST_ACTIVITY[0] = time.time()
    if (path.startswith("/api/") and path not in OPEN_PATHS) and passcode_on() and not _session_ok(request):
        resp = JSONResponse({"detail": "passcode"}, status_code=401)
    else:
        resp = await call_next(request)
    resp.headers["Content-Security-Policy"] = CSP
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Referrer-Policy"] = "no-referrer"
    resp.headers["X-Frame-Options"] = "SAMEORIGIN"
    if path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"
    elif path.startswith("/static/"):
        resp.headers["Cache-Control"] = "no-cache"          # always ask: after an update the new files are used at once
    return resp


@app.post("/api/login")
async def login(request: Request):
    body = await request.json()
    pc = load_settings().get("passcode") or {}
    if not pc.get("hash"):
        return {"ok": True}
    code = str(body.get("code") or "")
    if not hmac.compare_digest(_hash_code(code, pc["salt"]), pc["hash"]):
        await asyncio.sleep(0.8)          # slows guessing without holding up anyone else
        raise HTTPException(403, "That passcode is not right.")
    tok = secrets.token_urlsafe(32)
    with _sessions_lock:
        d = {k: v for k, v in _load_sessions().items() if v > time.time()}
        d[hashlib.sha256(tok.encode()).hexdigest()] = time.time() + 30 * 86400
        _save_sessions(d)
    resp = JSONResponse({"ok": True})
    resp.set_cookie("nlo_xray", tok, max_age=30 * 86400, httponly=True, samesite="strict")
    return resp


@app.get("/api/hello")
def hello(request: Request):
    """Open to everyone: does this browser need the passcode?"""
    return {"app": "NLO X-Ray Reader", "version": __version__, "build": BUILD, "passcode": passcode_on(),
            "signed_in": (not passcode_on()) or _session_ok(request)}


# ----------------------------------------------------------------------------- definitions & status

@app.get("/api/defs")
def defs():
    d = public_definitions()
    d["measures"] = [dict(key=k, label=lb, group=gr, unit=u, needs=list(n), needs_mm=nm, desc=ds)
                     for k, lb, gr, u, n, nm, ds in MEASURES]
    d["default_norms"] = {k: dict(mean=m, sd=s) for k, (m, s) in DEFAULT_NORMS.items()}
    d["default_cutoffs"] = DEFAULT_CUTOFFS
    d["default_cvm"] = DEFAULT_THRESHOLDS
    d["min_cases"] = TRAINER.min_cases()
    return d


@app.get("/api/status")
def status():
    cases = STORE.list()
    st = TRAINER.status()
    return dict(version=__version__, build=BUILD, cases=len(cases), confirmed=sum(1 for c in cases if c.get("status") == "confirmed"),
                learning=st, model=st.get("model"), passcode=passcode_on(), min_cases=TRAINER.min_cases(),
                to_check=len(_confirmed_with_strays()))


_stray_cache = {"key": None, "rows": []}


def _confirmed_with_strays():
    """Confirmed tracings with a point far from where their other points put it (left out of the lessons until
    looked at): [{id, name, taken, points: [{code, label, mm}]}]."""
    conf = TRAINER.confirmed_cases()
    key = (len(conf), max([c.get("confirmed_at") or "" for c in conf] + [""]), max([c.get("updated") or "" for c in conf] + [""]))
    if _stray_cache["key"] != key:
        shape = TRAINER.average()[0]
        rows = []
        for c in conf:
            bad = TRAINER.strays(c, shape)
            if bad:
                rows.append(dict(id=c["id"], name=(c.get("patient") or {}).get("name") or "(no name)", taken=c.get("taken"),
                                 points=[dict(code=k, label=LABEL.get(k, k), name=BY_CODE[k]["name"], mm=v)
                                         for k, v in sorted(bad.items(), key=lambda kv: -kv[1])]))
        _stray_cache.update(key=key, rows=rows)
    return _stray_cache["rows"]


# ----------------------------------------------------------------------------- cases

def _codes_for(case):
    """Every point this x-ray is traced with (a skipped group left out): what a fresh tracing places."""
    skipped = set(case.get("skipped") or [])
    return [c for c in CODES if GROUP_OF[c] not in skipped]


def _required_codes(case):
    """The points a tracing needs before it can be confirmed: the facial-thirds points only once they are on it (an
    x-ray traced before they existed, or imported from iOrtho, is complete without them)."""
    lm = case.get("landmarks") or {}
    return [c for c in _codes_for(case) if c not in OPTIONAL or c in lm]


SN_PLAUSIBLE = (50.0, 90.0)       # mm: an anterior cranial base outside this means the pixel size is wrong


def _sn_mm(pts, mm):
    """S-N in millimetres at pixel size mm (None without S, N or a pixel size)."""
    if not mm or "S" not in pts or "N" not in pts:
        return None
    return geo.dist(pts["S"], pts["N"]) * mm


def _calibration_check(pts, mm):
    """A pixel size that makes the anterior cranial base implausible (S-N outside 50-90 mm) is flagged, wherever it
    came from - a wrong ruler spacing or magnification shows up at once."""
    sn = _sn_mm(pts, mm)
    if sn is None or SN_PLAUSIBLE[0] <= sn <= SN_PLAUSIBLE[1]:
        return None
    return f"S-N comes out {sn:.0f} mm (expected 55-80): check the pixel size."


HAND_SET = ("set by hand", "ruler on this x-ray")


def _ruler_check(case, settings=None):
    """The nasion-rod ruler: looked for once per x-ray, and its pixel size used unless the pixel size was set by
    hand - or was set by hand but makes S-N impossible while the ruler's makes it right (a ruler click on the wrong
    marks); x-rays calibrated from it follow the mark-spacing setting. True when the case changed."""
    cfg = (settings or load_settings()).get("calibration") or {}
    if cfg.get("ruler_auto") is False:
        return False
    mark = float(cfg.get("ruler_mm") or ruler_mod.MARK_MM)
    changed = False
    if "ruler" not in case:
        try:
            r = ruler_mod.find_ruler(load_png(STORE.image_path(case["id"])), mark)
        except Exception:  # noqa - an unreadable image is reported elsewhere
            r = None
        case["ruler"] = dict(points=r["points"], spacing_px=r["spacing_px"], n=r["n"]) if r else None
        changed = True
    r = case.get("ruler")
    cal = case.get("calibration") or {}
    src = str(cal.get("source") or "")
    if not r:
        return changed
    mm = round(mark / r["spacing_px"], 6)
    wrong = ""
    if src.startswith(HAND_SET):
        pts = STORE.points_px(case)
        sn_hand, sn_ruler = _sn_mm(pts, cal.get("mm_per_px")), _sn_mm(pts, mm)
        ok = lambda sn: sn is not None and SN_PLAUSIBLE[0] <= sn <= SN_PLAUSIBLE[1]      # noqa: E731
        if sn_hand is None or ok(sn_hand) or not ok(sn_ruler):
            return changed
        wrong = f"; the pixel size set by hand ({cal['mm_per_px']:.4f}) made S-N {sn_hand:.0f} mm"
    if r.get("mark_mm") != mark:
        r["mark_mm"] = mark
        changed = True
    if src.startswith("nasion-rod ruler") and cal.get("mm_per_px") and abs(cal["mm_per_px"] - mm) < 1e-6:
        return changed
    old = cal.get("mm_per_px")
    note = wrong
    if not wrong and old and not src.startswith("nasion-rod ruler") and abs(old / mm - 1) > 0.05:
        note = f"; before: {old:.4f} from {src.split(' (')[0] or 'elsewhere'} ({(old / mm - 1) * 100:+.0f} %)"
    case["calibration"] = dict(mm_per_px=mm, source=f"nasion-rod ruler: {r['n']} marks {mark:g} mm apart{note}")
    case.setdefault("history", []).append(dict(t=dt.datetime.now().replace(microsecond=0).isoformat(),
                                               what=f"pixel size {mm:.4f} mm from the nasion-rod ruler"))
    return True


_img_cache = {}                   # case id -> (image file's mtime, greyscale array): the last few x-rays opened
_img_lock = threading.Lock()


def _image(cid):
    """The x-ray as a greyscale array (kept for the last few opened: outlines are redrawn at every saved click)."""
    path = STORE.image_path(cid)
    try:
        mt = os.path.getmtime(path)
    except OSError:
        return None
    with _img_lock:
        hit = _img_cache.get(cid)
        if hit and hit[0] == mt:
            return hit[1]
    try:
        img = load_png(path)
    except Exception:  # noqa - an unreadable image: no traced profile, the rest still works
        return None
    with _img_lock:
        if len(_img_cache) >= 6:
            _img_cache.pop(next(iter(_img_cache)))
        _img_cache[cid] = (mt, img)
    return img


def _outlines(case, pts):
    """The anatomy drawn from the points and the soft-tissue profile followed on the x-ray (see xray/outlines.py)."""
    if not pts:
        return []
    try:
        return outlines_mod.outlines(_image(case["id"]), pts, case.get("facing"),
                                     (case.get("calibration") or {}).get("mm_per_px"), case.get("contours"),
                                     learned=OUTLINES.learned)
    except Exception as ex:  # noqa - outlines are a drawing aid: never let them stop the analysis
        _log(f"outlines failed for {case.get('id')}: {ex}")
        return []


def _analysis(case, settings=None):
    pts = STORE.points_px(case)
    cal = case.get("calibration") or {}
    age = age_years((case.get("patient") or {}).get("dob"), case.get("taken"))
    outl = _outlines(case, pts)
    prof = next((o for o in outl if o["key"] == "profile"), None)
    dense = outlines_mod.spline(prof["xy"]).tolist() if prof and len(prof["xy"]) >= 2 else None
    a = analyze(pts, cal.get("mm_per_px"), case.get("facing"), (case.get("patient") or {}).get("sex"),
                effective_settings(settings), cvm_marks=(case.get("cvm") or {}).get("marks"), age=age, profile=dense,
                andrews_incisors=(case.get("andrews") or {}).get("incisors") or "e1")
    a["age"] = age
    a["outlines"] = outl
    a["calibration_check"] = _calibration_check(pts, cal.get("mm_per_px"))
    a["stray"] = [dict(code=k, label=LABEL.get(k, k), name=BY_CODE[k]["name"], mm=v)
                  for k, v in sorted(TRAINER.strays(case).items(), key=lambda kv: -kv[1])]
    req = _required_codes(case)
    a["progress"] = dict(placed=sum(1 for c in req if c in pts), total=len(req),
                         reviewed=sum(1 for c in req if (case["landmarks"].get(c) or {}).get("by") == "doctor"))
    return a


def _refresh(case, settings=None):
    """Derived fields: facing, traced/new status, and the short result shown in the case list."""
    pts = STORE.points_px(case)
    f = geo.facing_of(pts)
    if f:
        case["facing"] = f
    req = _required_codes(case)
    if case.get("status") != "confirmed":
        case["status"] = "traced" if req and all(c in pts for c in req) else "new"
    a = _analysis(case, settings)
    sag = next((s for s in a["summary"] if s["key"] == "sagittal"), None)
    case["result"] = dict(sagittal=sag["call"] if sag else None, cvm=(a["cvm"] or {}).get("stage"))
    return case, a


def _get(cid):
    try:
        return STORE.get(cid)
    except KeyError:
        raise HTTPException(404, "No such x-ray (it may have been deleted).")


def _vertebrae_unchecked(case):
    if "cvm" in (case.get("skipped") or []):
        return 0
    lm = case.get("landmarks") or {}
    return sum(1 for c in codes_in_group("cvm") if (lm.get(c) or {}).get("by") == "template")


def _ai_on(settings=None):
    return bool(((settings or load_settings()).get("ai") or {}).get("enabled", True))


def _ai_state(case, a):
    """For the page: is the AI summary on, and is the saved write-up older than this x-ray's numbers?"""
    ai = case.get("ai") or {}
    stale = bool(ai.get("text")) and ai.get("sig") != ai_summary.signature(
        ai_summary.build_payload(case, a, _vertebrae_unchecked(case)))
    return dict(on=_ai_on(), stale=stale)


def _reply(case, a=None):
    if a is None:
        a = _analysis(case)
    a["ai"] = _ai_state(case, a)
    return dict(case=case, analysis=a)


@app.get("/api/cases")
def list_cases(q: str = ""):
    return [STORE.summary_row(c) for c in STORE.list(q or None)]


@app.post("/api/cases")
async def import_cases(files: list[UploadFile] = File(...)):
    settings = load_settings()
    out = []
    for f in files:
        data = await f.read()
        if len(data) > MAX_UPLOAD:
            out.append(dict(name=f.filename, error="File too large."))
            continue
        try:
            case, dup = await run_in_threadpool(STORE.create, data, f.filename or "", settings)
            if not dup and await run_in_threadpool(_ruler_check, case, settings):
                STORE.save(case)
            out.append(dict(name=f.filename, id=case["id"], duplicate=dup, case=case))
        except ImageReadError as ex:
            out.append(dict(name=f.filename, error=str(ex)))
        except Exception as ex:  # noqa
            out.append(dict(name=f.filename, error=f"Could not import: {ex}"))
    return out


def _name_tokens(p):
    return {w for w in re.split(r"[^a-z]+", str((p or {}).get("name") or "").lower()) if len(w) >= 2}


def _same_patient(a, b):
    """Two x-rays of one patient: the same chart number; else the same birth date and a matching name; else (no
    birth date) the same name."""
    pa, pb = a.get("patient") or {}, b.get("patient") or {}
    ca, cb = str(pa.get("chart") or "").strip(), str(pb.get("chart") or "").strip()
    if ca and cb:
        return ca == cb
    ta, tb = _name_tokens(pa), _name_tokens(pb)
    names = bool(ta and tb) and (ta == tb or len(ta & tb) >= min(2, len(ta), len(tb)))
    if pa.get("dob") and pb.get("dob"):
        return pa["dob"] == pb["dob"] and (names or not (ta and tb))
    return names and len(ta & tb) >= 2


def _series(case):
    rows = [c for c in STORE.list() if c["id"] == case["id"] or _same_patient(case, c)]
    rows.sort(key=lambda c: (c.get("taken") or c["created"][:10], c["created"]))
    return rows


@app.get("/api/cases/{cid}/series")
def series(cid: str):
    """This patient's x-rays, oldest first: the ones to compare (before / during / after treatment)."""
    return [STORE.summary_row(c) for c in _series(_get(cid))]


@app.get("/api/compare")
def compare(ids: str):
    """What the comparison draws and tabulates for each x-ray (oldest first): its points and outlines in its own
    pixels, its pixel size and facing, its measurements and stages."""
    out = []
    for cid in [x for x in ids.split(",") if x][:6]:
        case = _get(cid)
        a = _analysis(case)
        pts = STORE.points_px(case)
        cal = case.get("calibration") or {}
        out.append(dict(id=case["id"], taken=case.get("taken"), age=a.get("age"), status=case.get("status"),
                        name=(case.get("patient") or {}).get("name") or "", facing=a.get("facing"),
                        mm_per_px=cal.get("mm_per_px"), cal_source=cal.get("source"), image=case.get("image"),
                        points={c: [round(x, 2), round(y, 2)] for c, (x, y) in pts.items()},
                        outlines=a.get("outlines") or [], measurements=a.get("measurements") or [],
                        summary=a.get("summary") or [], cvm_stage=(a.get("cvm") or {}).get("stage")
                        if "cvm" not in (case.get("skipped") or []) else None))
    out.sort(key=lambda r: (r["taken"] or "", r["id"]))
    return out


@app.get("/api/cases/{cid}")
def get_case(cid: str):
    case = _get(cid)
    changed = _ruler_check(case)
    changed = _vertebrae_for_import(case) or changed
    if changed:
        case, a = _refresh(case)
        STORE.save(case)
        return _reply(case, a)
    return _reply(case)


# ----------------------------------------------------------------------------- the AI summary (numbers only)

def _ai_ready(case, a):
    pr = a.get("progress") or {}
    if not pr.get("total") or pr.get("placed", 0) < pr["total"]:
        raise HTTPException(409, "Place all the points first - the summary is written from the measurements.")


def _ai_payload(case, a=None):
    """What would be sent for this x-ray: its own numbers and, when the patient has an earlier traced x-ray, that
    one's as 'before' with the months between."""
    a = a or _analysis(case)
    earlier = None
    if case.get("taken"):
        prev = [c for c in _series(case) if c["id"] != case["id"] and c.get("taken") and c["taken"] < case["taken"]
                and c.get("status") in ("traced", "confirmed")]
        if prev:
            earlier = (prev[-1], _analysis(prev[-1]))
    return ai_summary.build_payload(case, a, _vertebrae_unchecked(case), earlier)


@app.get("/api/cases/{cid}/ai-summary")
def ai_preview(cid: str):
    """Exactly what *Write AI summary* would send for this x-ray (the page shows it)."""
    case = _get(cid)
    return dict(on=_ai_on(), sends=_ai_payload(case))


def _ai_write(cid):
    if not _ai_on():
        raise HTTPException(403, "The AI summary is turned off (Settings -> Privacy).")
    case = _get(cid)
    a = _analysis(case)
    _ai_ready(case, a)
    payload = _ai_payload(case, a)
    try:
        got = ai_summary.ask(payload, os.environ.get("NLO_XRAY_AI_URL") or ai_summary.AISA_URL)
    except ai_summary.AiError as ex:
        raise HTTPException(502, str(ex))
    with STORE._lock:
        case = _get(cid)                     # as it is now: points may have been saved while AISA was writing
        case["ai"] = dict(text=got["text"], findings=got["findings"], check=got["check"],
                          unverified=ai_summary.unverified_numbers([got["text"], *got["findings"], *got["check"]], payload),
                          sig=ai_summary.signature(payload), compared=bool(payload.get("change")),
                          at=dt.datetime.now().isoformat(timespec="seconds"))
        STORE.save(case)
    return _reply(case)


@app.post("/api/cases/{cid}/ai-summary")
async def ai_write(cid: str):
    return await run_in_threadpool(_ai_write, cid)


@app.delete("/api/cases/{cid}/ai-summary")
def ai_remove(cid: str):
    case = _get(cid)
    if case.pop("ai", None) is not None:
        STORE.save(case)
    return _reply(case)


_PATIENT_FIELDS = ("name", "dob", "sex", "chart")


def _valid_date(v):
    if v in (None, ""):
        return None
    try:
        return dt.date.fromisoformat(str(v)).isoformat()
    except ValueError:
        raise HTTPException(400, f"Not a date: {v}")


@app.patch("/api/cases/{cid}")
async def patch_case(cid: str, request: Request):
    body = await request.json()
    return await run_in_threadpool(_patch_case, cid, body)


def _patch_case(cid, body):
    case = _get(cid)
    was_confirmed = case.get("status") == "confirmed"
    hist = []
    if "patient" in body:
        p = case.setdefault("patient", {})
        for k in _PATIENT_FIELDS:
            if k in body["patient"]:
                v = body["patient"][k]
                if k == "dob":
                    v = _valid_date(v)
                elif k == "sex":
                    v = (str(v or "").upper()[:1] or None)
                    v = v if v in ("M", "F") else None
                else:
                    v = str(v or "").strip()[:120]
                p[k] = v
    if "taken" in body:
        case["taken"] = _valid_date(body["taken"])
    if body.get("details_confirmed"):
        case["details_confirmed"] = True
    if "calibration" in body:
        c = body["calibration"] or {}
        mm = c.get("mm_per_px")
        if mm is not None:
            mm = float(mm)
            if not (0.005 <= mm <= 2.0):
                raise HTTPException(400, "That pixel size is outside what an x-ray could have.")
        case["calibration"] = dict(mm_per_px=mm, source=str(c.get("source") or "set by hand")[:200])
        hist.append("calibration " + (f"{mm:.4f} mm per pixel" if mm else "cleared"))
    if "landmarks" in body:
        lm = case.setdefault("landmarks", {})
        changed = 0
        for code, v in (body["landmarks"] or {}).items():
            if code not in CODES:
                continue
            if v is None:
                lm.pop(code, None)
                changed += 1
                continue
            x, y = float(v["x"]), float(v["y"])
            if not (-50 <= x <= case["image"]["w"] + 50 and -50 <= y <= case["image"]["h"] + 50):
                continue
            if code in (case.get("stray_ok") or []):
                case["stray_ok"] = [c for c in case["stray_ok"] if c != code]      # moved: judged afresh
            lm[code] = dict(x=round(x, 2), y=round(y, 2), by=v.get("by") if v.get("by") in ("doctor", "model", "template", "import") else "doctor",
                            conf=v.get("conf"))
            changed += 1
        if changed and case.get("status") == "confirmed":
            case["confirmed_at"] = dt.datetime.now().replace(microsecond=0).isoformat()   # learn from the edit
            hist.append(f"{', '.join(LABEL.get(c, c) for c in list(body['landmarks'])[:6])} corrected on the confirmed tracing (a new lesson)")
    if "contours" in body:
        # outline dots moved by hand: landmark codes and [x, y] pixels per outline; None for an outline (or for all)
        # draws it from the points again
        upd = body["contours"]
        if upd is None:
            if case.get("contours"):
                hist.append("outlines redrawn from the points")
            case["contours"] = {}
        else:
            cur = case.setdefault("contours", {})
            W, H = case["image"]["w"], case["image"]["h"]
            for key, dots in (upd or {}).items():
                if key not in outlines_mod.NAMES:
                    continue
                if dots is None:
                    cur.pop(key, None)
                    continue
                clean = []
                for d in (dots or [])[:80]:
                    if isinstance(d, str) and d in CODES:
                        clean.append(d)
                    elif isinstance(d, (list, tuple)) and len(d) == 2:
                        try:
                            x, y = float(d[0]), float(d[1])
                        except (TypeError, ValueError):
                            continue
                        if -50 <= x <= W + 50 and -50 <= y <= H + 50:
                            clean.append([round(x, 1), round(y, 1)])
                if len(clean) >= 2:
                    cur[key] = clean
    if "skipped" in body:
        sk = [g for g in (body["skipped"] or []) if g in ("soft", "cvm")]
        case["skipped"] = sk
        for code in list(case.get("landmarks", {})):
            if GROUP_OF.get(code) in sk:
                case["landmarks"].pop(code, None)
    if "andrews" in body:                          # the Andrews card: the incisors set upright first, or as traced
        inc = (body["andrews"] or {}).get("incisors")
        if inc in ("e1", "traced"):
            case["andrews"] = dict(incisors=inc)
    if "cvm_marks" in body:
        cv = case.setdefault("cvm", {})
        marks = dict(cv.get("marks") or {})
        upd = body["cvm_marks"]
        if upd is None:
            marks = {}
            hist.append("CVM back to the app's reading")
        else:
            for k, v in upd.items():
                if v is None:
                    marks.pop(k, None)
                elif clean_marks({k: v}):
                    marks[k] = v
                    hist.append(f"CVM {k.replace('shape', ' body')}: {v.replace('_', ' ')}")
        cv["marks"] = marks
    if "notes" in body:
        case["notes"] = str(body["notes"] or "")[:4000]
    if "status" in body:
        s = body["status"]
        if s == "confirmed":
            missing = [c for c in _required_codes(case) if c not in (case.get("landmarks") or {})]
            if missing:
                raise HTTPException(400, f"{len(missing)} points still to place: {', '.join(missing[:6])}")
            far = TRAINER.strays(case)
            if far and not body.get("force"):
                raise HTTPException(409, "Check " + ", ".join(f"{LABEL.get(c, c)} ({v:.0f} mm from where the other points "
                                                              f"put it)" for c, v in far.items()) + " before confirming.")
            if far:                         # he looked and says they are right: they stay, and count as lessons
                case["stray_ok"] = sorted(set(case.get("stray_ok") or []) | set(far))
                hist.append(f"{', '.join(LABEL.get(c, c) for c in far)} confirmed where placed (far from the usual place)")
            for code in case["landmarks"]:
                case["landmarks"][code]["by"] = "doctor"
            case["status"] = "confirmed"
            case["confirmed_at"] = dt.datetime.now().replace(microsecond=0).isoformat()
            hist.append("tracing confirmed")
        elif s in ("traced", "new", "reopen"):
            if case.get("status") == "confirmed":
                hist.append("tracing reopened")
            case["status"] = "new"
            case.pop("confirmed_at", None)
            cv = case.setdefault("cvm", {})
            cv.pop("confirmed", None)                 # taken again at the next confirm
            cv.pop("doctor", None)
    now = dt.datetime.now().replace(microsecond=0).isoformat()
    case, a = _refresh(case)
    if case.get("status") == "confirmed" and "cvm" not in (case.get("skipped") or []):
        # what the doctor confirmed: every flat / concave and body-shape judgement as shown (his picks and the
        # app's readings he let stand) and the stage they give - the lessons for tuning the CVM thresholds.
        # A confirmed case that is corrected later keeps them up to date.
        cv = case.setdefault("cvm", {})
        jd = (a.get("cvm") or {}).get("judgements") or {}
        now_conf = {k: v.get("value") for k, v in jd.items() if v.get("value")}
        stage_now = (a.get("cvm") or {}).get("stage")
        # only when he confirms or changes the tracing / a pick - never because the thresholds moved since
        touched = body.get("status") == "confirmed" or "landmarks" in body or "cvm_marks" in body
        if touched and (now_conf != cv.get("confirmed") or stage_now != cv.get("doctor")):
            if body.get("status") == "confirmed" and stage_now:
                hist.append(f"CVM {stage_now} confirmed")
            cv["confirmed"], cv["doctor"] = now_conf, stage_now
            if body.get("status") != "confirmed":
                case["confirmed_at"] = now          # a correction is a new lesson
    for h in hist:
        case.setdefault("history", []).append(dict(t=now, what=h))
    STORE.save(case)
    if (was_confirmed or case.get("status") == "confirmed") and \
            any(k in body for k in ("contours", "landmarks", "status", "calibration", "facing")):
        OUTLINES.soon()                                  # the outlines learn from his confirmed x-rays
        BASE_CHECK.soon()                                # and the starting network is judged on one more x-ray
    return _reply(case, a)


@app.delete("/api/cases/{cid}")
def delete_case(cid: str):
    case = _get(cid)
    STORE.delete(cid)
    if case.get("status") == "confirmed" and case.get("contours"):
        OUTLINES.soon()
    return {"ok": True}


def _no_store_file(path, media):
    if not os.path.isfile(path):
        raise HTTPException(404, "missing image")
    return FileResponse(path, media_type=media, headers={"Cache-Control": "no-store"})


@app.get("/api/cases/{cid}/image")
def case_image(cid: str):
    _get(cid)
    return _no_store_file(STORE.image_path(cid), "image/png")


@app.get("/api/cases/{cid}/thumb")
def case_thumb(cid: str):
    _get(cid)
    return _no_store_file(STORE.thumb_path(cid), "image/jpeg")


# ----------------------------------------------------------------------------- placing points

def current_shape():
    """The office's average tracing (xray/shape.py): the middle of the confirmed tracings, a slipped point left out."""
    return TRAINER.average()


@app.post("/api/cases/{cid}/anchors")
async def from_anchors(cid: str, request: Request):
    """The doctor clicked S, N and Me: put every other point where the average tracing says."""
    body = await request.json()
    return await run_in_threadpool(_from_anchors, cid, body)


def _from_anchors(cid, body):
    case = _get(cid)
    anchors = {}
    for c in ANCHORS:
        v = body.get(c)
        if not v:
            raise HTTPException(400, f"Click {c} first.")
        anchors[c] = (float(v[0]), float(v[1]))
    shape, _ = current_shape()
    try:
        pts = place_from_anchors(anchors, shape)
    except ValueError as ex:
        raise HTTPException(400, str(ex))
    req = set(_codes_for(case))
    lm = {}
    for code, (x, y) in pts.items():
        if code not in req:
            continue
        lm[code] = dict(x=round(x, 2), y=round(y, 2), by="doctor" if code in anchors else "template", conf=None)
    case["landmarks"] = lm
    case.setdefault("history", []).append(dict(t=dt.datetime.now().replace(microsecond=0).isoformat(),
                                               what="points placed from S, N, Me"))
    case, a = _refresh(case)
    STORE.save(case)
    return _reply(case, a)


# ----------------------------------------------------------------------------- importing iOrtho tracings

ADULT_AGE = 18.0        # from this age at the x-ray an imported x-ray skips the vertebrae (no CVM stage needed)


def _vertebrae_for_import(case):
    """X-rays imported from iOrtho before 1.5.0 skipped the vertebrae for everyone. For a patient under 18 whose
    tracing is not confirmed they are placed from the average tracing (to check), the first time it is opened."""
    imp = case.get("import")
    if not imp or "vertebrae" in imp:
        return False
    lm = case.setdefault("landmarks", {})
    if case.get("status") == "confirmed" or "cvm" not in (case.get("skipped") or []) or \
            any(GROUP_OF.get(c) == "cvm" for c in lm):
        imp["vertebrae"] = "kept"
        return True
    age = age_years((case.get("patient") or {}).get("dob"), case.get("taken"))
    if age is not None and age >= ADULT_AGE:
        imp["vertebrae"] = "skipped (adult)"
        return True
    case["skipped"] = [g for g in case["skipped"] if g != "cvm"]
    known = {c: (v["x"], v["y"]) for c, v in lm.items()}
    missing = [c for c in _required_codes(case) if c not in known]
    shape, _ = current_shape()
    for c, (x, y) in fill_missing(known, missing, shape).items():
        lm[c] = dict(x=round(x, 2), y=round(y, 2), by="template", conf=None)
    imp["vertebrae"] = "placed"
    case.setdefault("history", []).append(dict(t=dt.datetime.now().replace(microsecond=0).isoformat(),
                                               what="vertebrae placed from the average tracing (iOrtho does not "
                                                    "trace them) - to check"))
    return True


def _last_first(name):
    """iOrtho writes 'First Last'; the case list uses 'Last, First'."""
    parts = [w for w in str(name or "").replace(",", " ").split() if w]
    if len(parts) >= 2:
        return f"{parts[-1].title()}, {' '.join(w.title() for w in parts[:-1])}"
    return " ".join(w.title() for w in parts)


def _apply_iortho(case, result, report, confirm=False):
    """iOrtho's points onto a case: verified ones marked as such, the vertebrae (iOrtho has none) skipped."""
    now = dt.datetime.now().replace(microsecond=0).isoformat()
    lm = case.setdefault("landmarks", {})
    for c, (x, y) in result["points"].items():
        lm[c] = dict(x=round(x, 2), y=round(y, 2), by="import", conf=1.0 if c in result["verified"] else 0.4)
    p = case.setdefault("patient", {})
    rp = report.get("patient") or {}
    from_file = (case.get("source") or {}).get("format") != "dicom"
    if rp.get("name") and (from_file or not p.get("name")):
        p["name"] = _last_first(rp["name"])
    if rp.get("dob") and not p.get("dob"):
        p["dob"] = rp["dob"]
    if rp.get("sex") in ("M", "F") and not p.get("sex"):
        p["sex"] = rp["sex"]
    if rp.get("taken") and not case.get("taken"):
        case["taken"] = rp["taken"]
    if p.get("name"):
        case["details_confirmed"] = True
    cal = case.get("calibration") or {}
    mm = result.get("mm_per_px")
    scale_note = None
    if mm and 0.01 < mm < 2 and (not cal.get("mm_per_px") or str(cal.get("source") or "").startswith("office default")):
        case["calibration"] = dict(mm_per_px=round(mm, 5), source="from iOrtho's measurements (its S-N length)")
    elif mm and cal.get("mm_per_px") and abs(mm / cal["mm_per_px"] - 1) > 0.03:
        scale_note = (f"iOrtho's millimetres differ from this x-ray's pixel size by {(mm / cal['mm_per_px'] - 1) * 100:+.0f} % "
                      f"({str(cal.get('source') or '').split(';')[0]}) - check the calibration here or in iOrtho.")
    vertebrae = None
    if not any(GROUP_OF[c] == "cvm" for c in lm):            # iOrtho traces no vertebrae
        age = age_years(p.get("dob"), case.get("taken"))
        if age is not None and age >= ADULT_AGE:            # an adult: no CVM stage needed
            case["skipped"] = sorted(set(case.get("skipped") or []) | {"cvm"})
            vertebrae = "skipped (adult)"
        elif "cvm" not in (case.get("skipped") or []):
            vertebrae = "placed"                            # from the average tracing below, to check
    missing = [c for c in _required_codes(case) if c not in lm]
    if missing:                                # anything iOrtho did not give: from the average tracing
        shape, _ = current_shape()
        known = {c: (v["x"], v["y"]) for c, v in lm.items()}
        for c, (x, y) in fill_missing(known, missing, shape).items():
            lm[c] = dict(x=round(x, 2), y=round(y, 2), by="template", conf=None)
    n_ok = sum(1 for r in result["checks"] if r["ok"])
    case["import"] = dict(source="iOrtho", when=now, verified=result["verified"], unverified=result["unverified"],
                          checks=result["checks"], registration=result["registration"], scale_note=scale_note,
                          vertebrae=vertebrae or "kept")
    case["status"] = "new" if case.get("status") != "confirmed" else case["status"]
    case.setdefault("history", []).append(dict(t=now, what=f"tracing imported from iOrtho: {len(result['verified'])} points "
                                               f"match iOrtho's numbers ({n_ok} of {len(result['checks'])} checks)"))
    case, a = _refresh(case)
    STORE.save(case)
    real_doubt = [c for c in result["unverified"] if c != "PM"]
    # points from the average tracing (the vertebrae of a growing patient) must be checked before it is a lesson
    templated = [c for c in _required_codes(case) if (case["landmarks"].get(c) or {}).get("by") == "template"]
    if confirm and not real_doubt and not templated and case.get("status") != "confirmed":
        out = _patch_case(case["id"], {"status": "confirmed"})
        return out["case"], out["analysis"]
    return case, a


def _import_one(case, traced_rgb, report, confirm, reg=None):
    img = load_png(STORE.image_path(case["id"]))
    result = iortho.import_tracing(img, traced_rgb, report, reg=reg)
    case, a = _apply_iortho(case, result, report, confirm)
    n_ok = sum(1 for r in result["checks"] if r["ok"])
    return dict(id=case["id"], name=case["patient"].get("name") or "", verified=len(result["verified"]),
                unverified=result["unverified"], checks_ok=n_ok, checks=len(result["checks"]),
                confirmed=case.get("status") == "confirmed", registration=result["registration"],
                scale_note=(case.get("import") or {}).get("scale_note"),
                vertebrae=(case.get("import") or {}).get("vertebrae"))


def _tokens(s):
    return {w for w in re.split(r"[^a-z]+", str(s or "").lower()) if len(w) >= 2} - {
        "cephalometry", "report", "ceph", "cephalometric", "lateral", "lat", "traced", "tracing", "image", "export",
        "iortho", "icep", "iceph", "png", "jpg", "jpeg", "dcm", "xlsx", "the", "and"}


def _same_patient_cases(rep):
    """X-rays already here that may be the one iOrtho traced: the same name, or the same birth date and x-ray date."""
    rp = rep.get("patient") or {}
    want = _tokens(rp.get("name"))
    found = []
    for case in STORE.list():
        p = case.get("patient") or {}
        have = _tokens(p.get("name")) | _tokens((case.get("source") or {}).get("name"))
        score = 2 if want and len(have & want) >= min(2, len(want)) else 0
        score += (1 if rp.get("dob") and p.get("dob") == rp["dob"] else 0)
        score += (1 if rp.get("taken") and case.get("taken") == rp["taken"] else 0)
        if score >= 2:
            found.append((score, case))
    found.sort(key=lambda t: -t[0])
    return [c for _, c in found[:6]]


def _find_in_app(rep, trgb):
    """The x-ray already here that iOrtho's picture shows - checked by laying the picture onto each x-ray of that
    patient; the closest fit wins (another x-ray of the same patient fits far less well): (case, reg)."""
    best = (None, None)
    for case in _same_patient_cases(rep):
        try:
            reg = iortho.register(trgb, load_png(STORE.image_path(case["id"])))
        except (iortho.ImportError_, OSError, ImageReadError):
            continue
        key = (reg["residual_px"] if reg["residual_px"] is not None else 99.0, -reg["similarity"])
        if best[1] is None or key < best[1][0]:
            best = (case, (key, reg))
    return (best[0], best[1][1]) if best[0] is not None else (None, None)


def _left_alone(case, who, names):
    return dict(name=case["patient"].get("name") or who, id=case["id"], confirmed=True, replaceable=True, files=names,
                skipped="Already here and confirmed - left as it is.")


def _import_iortho_batch(items, confirm):
    """items: [(filename, bytes)]. One or more patients: per patient the original x-ray, iOrtho's traced image and
    iOrtho's Excel report. Files are grouped by the patient's name when there is more than one patient."""
    reports, originals, traced, errors, other_reports = [], [], [], [], []
    for name, data in items:
        low = (name or "").lower()
        if low.endswith((".xlsx", ".xlsm")):
            try:
                reports.append((name, iortho.read_report(data)))
            except iortho.ImportError_ as ex:
                errors.append(dict(name=name, error=str(ex)))
        elif low.endswith((".pdf", ".xls", ".csv", ".txt", ".doc", ".docx")):
            other_reports.append(name)            # iOrtho's PDF next to its Excel report: not needed
        elif is_dicom_bytes(data) or low.endswith((".dcm", ".dicom")):
            originals.append((name, data, None))
        else:
            try:
                rgb = iortho.load_rgb(data)
            except iortho.ImportError_ as ex:
                errors.append(dict(name=name, error=str(ex)))
                continue
            (traced if iortho.looks_traced(rgb) else originals).append((name, data, rgb))
    if not reports:
        raise HTTPException(400, "No iOrtho Excel report (.xlsx) among the files" + (
            " - the PDF report cannot be read; export the Excel one from iOrtho too." if other_reports else "."))
    groups = []
    if len(reports) == 1:
        groups.append((reports[0], originals, traced))
    else:
        for rname, rep in reports:
            want = _tokens(rep["patient"].get("name")) or _tokens(rname)
            def mine(fname, data):
                t = _tokens(fname)
                if is_dicom_bytes(data):
                    try:
                        import pydicom
                        ds = pydicom.dcmread(io.BytesIO(data), stop_before_pixels=True, force=True)
                        t |= _tokens(str(getattr(ds, "PatientName", "")))
                    except Exception:  # noqa
                        pass
                return len(t & want) >= min(2, len(want))
            groups.append(((rname, rep), [o for o in originals if mine(o[0], o[1])], [x for x in traced if mine(x[0], x[1])]))
    out = []
    settings = load_settings()
    for (rname, rep), origs, trs in groups:
        who = _last_first(rep["patient"].get("name")) or rname
        names = [rname] + [t[0] for t in trs] + [o[0] for o in origs]
        if len(trs) == 1 and not origs:                    # no x-ray among the files: perhaps it is here already
            tname, _, trgb = trs[0]
            case, reg = _find_in_app(rep, trgb)
            if case is not None:
                if case.get("status") == "confirmed":
                    out.append(_left_alone(case, who, [tname, rname]))
                    continue
                if _ruler_check(case, settings):
                    STORE.save(case)
                try:
                    out.append(_import_one(case, trgb, rep, confirm, reg=reg))
                except iortho.ImportError_ as ex:
                    out.append(dict(name=who, id=case["id"], error=str(ex)))
                continue
        if len(origs) != 1 or len(trs) != 1:
            if len(origs) > 1 or len(trs) > 1:
                err = (f"{len(origs) or 'No'} x-ray{'s' if len(origs) != 1 else ''} and {len(trs) or 'no'} iOrtho "
                       f"picture{'s' if len(trs) != 1 else ''} for this report - drop one patient's files at a time, "
                       "or name the files after the patient.")
                out.append(dict(name=who, error=err))
                continue
            if not trs and not origs:
                err = "Still needed: iOrtho's traced image (the one with the dots) and the x-ray itself."
            elif not trs:
                err = "Still needed: iOrtho's traced image (the one with the dots)."
            else:
                err = ("Still needed: the x-ray itself, without iOrtho's drawing (the DICOM or JPG from the x-ray "
                       "software) - it is not in the app yet.")
            out.append(dict(name=who, error=err + " Drop it here; the files already dropped are kept.", waiting=names))
            continue
        oname, odata, _ = origs[0]
        tname, tdata, trgb = trs[0]
        try:
            case, dup = STORE.create(odata, oname, settings)
        except ImageReadError as ex:
            out.append(dict(name=who, error=f"{oname}: {ex}"))
            continue
        if dup and case.get("status") == "confirmed":      # never overwrite a tracing the doctor has confirmed
            out.append(_left_alone(case, who, [tname, rname]))
            continue
        if _ruler_check(case, settings):
            STORE.save(case)
        try:
            out.append(_import_one(case, trgb, rep, confirm))
        except iortho.ImportError_ as ex:
            out.append(dict(name=who, id=case["id"], error=str(ex)))
    return dict(results=out, errors=errors)


@app.post("/api/import/iortho")
async def import_iortho(files: list[UploadFile] = File(...), confirm: bool = Form(False)):
    items = []
    for f in files:
        data = await f.read()
        if len(data) > MAX_UPLOAD:
            raise HTTPException(400, f"{f.filename}: file too large.")
        items.append((f.filename or "", data))
    return await run_in_threadpool(_import_iortho_batch, items, confirm)


@app.post("/api/cases/{cid}/iortho")
async def import_iortho_onto(cid: str, files: list[UploadFile] = File(...), confirm: bool = Form(False),
                             replace: bool = Form(False)):
    """iOrtho's tracing for an x-ray that is already here: the traced image and the Excel report. A confirmed
    tracing is replaced only when asked (replace)."""
    case = _get(cid)
    if case.get("status") == "confirmed" and not replace:
        raise HTTPException(409, "This tracing is confirmed. Reopen it first if iOrtho's tracing should replace it.")
    rep, rgb = None, None
    for f in files:
        data = await f.read()
        low = (f.filename or "").lower()
        if low.endswith((".xlsx", ".xlsm")):
            try:
                rep = iortho.read_report(data)
            except iortho.ImportError_ as ex:
                raise HTTPException(400, str(ex))
        else:
            try:
                rgb = iortho.load_rgb(data)
            except iortho.ImportError_ as ex:
                raise HTTPException(400, str(ex))
    if rep is None or rgb is None:
        raise HTTPException(400, "Drop iOrtho's traced image and its Excel report (.xlsx) together.")
    if not iortho.looks_traced(rgb):
        raise HTTPException(400, "That image has no iOrtho tracing on it (no red landmark dots).")
    img = load_png(STORE.image_path(cid))
    if await run_in_threadpool(_ruler_check, case):
        STORE.save(case)
    try:
        reg = await run_in_threadpool(iortho.register, rgb, img)       # the right x-ray? before anything changes
    except iortho.ImportError_ as ex:
        raise HTTPException(400, str(ex))
    if case.get("status") == "confirmed":                              # replace: reopen, then import
        _patch_case(cid, {"status": "reopen"})
        case = STORE.get(cid)
        case.setdefault("history", []).append(dict(t=dt.datetime.now().replace(microsecond=0).isoformat(),
                                                   what="confirmed tracing replaced with iOrtho's"))
    try:
        res = await run_in_threadpool(_import_one, case, rgb, rep, confirm, reg)
    except iortho.ImportError_ as ex:
        raise HTTPException(400, str(ex))
    return dict(result=res, **_reply(STORE.get(cid)))


# ----------------------------------------------------------------------------- where a point goes: close-ups

EXAMPLE_PX = 480                  # side of an example close-up (shown at about a third of this, larger on click)
_example_cache = {}               # (case id, confirmed_at, code or "cvm") -> example
_example_lock = threading.Lock()


def _example(case, code):
    """A close-up of a confirmed x-ray round one landmark (round C2-C4 together for the vertebrae): the picture,
    contrast-stretched, as a JPEG data URL, and every landmark inside it in picture pixels. No name or date."""
    pts = STORE.points_px(case)
    if code not in pts:
        return None
    if GROUP_OF[code] == "cvm":
        cv = [p for c, p in pts.items() if GROUP_OF.get(c) == "cvm"]
        if len(cv) < len(codes_in_group("cvm")):
            return None
        xs, ys = [p[0] for p in cv], [p[1] for p in cv]
        cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
        side = max(max(xs) - min(xs), max(ys) - min(ys)) * 1.6
    else:
        cx, cy = pts[code]
        mm = (case.get("calibration") or {}).get("mm_per_px")
        if mm:
            side = 34.0 / mm                              # 34 mm across
        elif "S" in pts and "N" in pts:
            side = 0.5 * geo.dist(pts["S"], pts["N"])
        else:
            side = 0.12 * max(case["image"]["w"], case["image"]["h"])
    try:
        img = load_png(STORE.image_path(case["id"]))
    except Exception:  # noqa
        return None
    side = max(32, int(round(side)))
    x0, y0 = int(round(cx - side / 2)), int(round(cy - side / 2))
    H, W = img.shape
    crop = np.zeros((side, side), np.float64)
    ya, yb, xa, xb = max(0, y0), min(H, y0 + side), max(0, x0), min(W, x0 + side)
    if ya >= yb or xa >= xb:
        return None
    part = img[ya:yb, xa:xb].astype(np.float64)
    lo, hi = np.percentile(part, [1, 99.5])
    crop[ya - y0:yb - y0, xa - x0:xb - x0] = np.clip((part - lo) / max(1.0, hi - lo) * 255, 0, 255)
    im = Image.fromarray(crop.astype(np.uint8)).resize((EXAMPLE_PX, EXAMPLE_PX), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=86)
    k = EXAMPLE_PX / side
    inside = {c: [round((x - x0) * k, 1), round((y - y0) * k, 1)] for c, (x, y) in pts.items()
              if x0 <= x <= x0 + side and y0 <= y <= y0 + side}
    return dict(img="data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode(), size=EXAMPLE_PX,
                points=inside, facing=case.get("facing"))


@app.get("/api/examples/{code}")
def examples(code: str, exclude: str = "", n: int = 3):
    """Where a point goes, on this office's own confirmed tracings (newest first; never the x-ray being traced)."""
    if code not in CODES:
        raise HTTPException(404, "Unknown landmark.")
    group = GROUP_OF[code]
    key_code = "cvm" if group == "cvm" else code
    conf = [c for c in STORE.list() if c.get("status") == "confirmed" and c["id"] != exclude
            and group not in (c.get("skipped") or []) and code in (c.get("landmarks") or {})]
    conf.sort(key=lambda c: c.get("confirmed_at") or "", reverse=True)
    out = []
    for case in conf:
        key = (case["id"], case.get("confirmed_at"), key_code)
        with _example_lock:
            ex = _example_cache.get(key)
        if ex is None:
            ex = _example(case, code) or {}
            with _example_lock:
                if len(_example_cache) > 300:
                    _example_cache.clear()
                _example_cache[key] = ex
        if ex:
            out.append(ex)
        if len(out) >= max(1, min(n, 6)):
            break
    return dict(examples=out, total=len(conf))


@app.post("/api/cases/{cid}/fill")
def fill_case(cid: str, optional: bool = False):
    """Points still missing (a group switched back on; with optional, the facial-thirds points of an x-ray traced
    without them) go where the average tracing says, from the others. On a confirmed tracing the new points reopen it:
    they must be checked before it is a lesson again."""
    case = _get(cid)
    known = {c: (v["x"], v["y"]) for c, v in (case.get("landmarks") or {}).items()}
    want = _codes_for(case) if optional else _required_codes(case)
    missing = [c for c in want if c not in known]
    if missing and case.get("status") == "confirmed":
        _patch_case(cid, {"status": "reopen"})
        case = _get(cid)
    if missing:
        shape, _ = current_shape()
        for c, (x, y) in fill_missing(known, missing, shape).items():
            case["landmarks"][c] = dict(x=round(x, 2), y=round(y, 2), by="template", conf=None)
        if optional:
            case.setdefault("history", []).append(dict(t=dt.datetime.now().replace(microsecond=0).isoformat(),
                                                       what=f"{', '.join(LABEL.get(c, c) for c in missing)} added from "
                                                            "the average tracing - to check"))
    case, a = _refresh(case)
    STORE.save(case)
    return _reply(case, a)


@app.post("/api/cases/{cid}/auto")
def auto_trace(cid: str):
    """The network places the points it is trusted with on this office's x-rays; a point the others rule out, and
    every point it is not trusted with, goes where the average tracing puts it from those (train.place)."""
    case = _get(cid)
    if not TRAINER.finder:
        raise HTTPException(409, "The app has not learned to place points yet.")
    img = load_png(STORE.image_path(cid))
    placed, facing = TRAINER.place(img, None)
    if not placed:
        raise HTTPException(409, "The app could not find its way on this x-ray. Click S, N and Me to start.")
    req = set(_codes_for(case))
    lm = {c: dict(x=round(v["x"], 2), y=round(v["y"], 2), by=v["by"], conf=v["conf"]) for c, v in placed.items() if c in req}
    case["landmarks"] = lm
    case["facing"] = facing
    info = TRAINER.model_info() or {}
    ver = info.get("version")
    case["model_version"] = ver
    n_net = sum(1 for v in lm.values() if v["by"] == "model")
    case.setdefault("history", []).append(dict(
        t=dt.datetime.now().replace(microsecond=0).isoformat(),
        what=(f"{n_net} of {len(lm)} points placed by the " + ("starting network" if info.get("base") else f"network v{ver}")
              + ("; the rest from the average tracing" if n_net < len(lm) else ""))))
    case, a = _refresh(case)
    STORE.save(case)
    return _reply(case, a)


# ----------------------------------------------------------------------------- learning

@app.get("/api/model")
def model_status():
    st = TRAINER.status()
    s = load_settings()
    st["cvm_tuned"] = (s.get("cvm") or {}).get("tuned")
    st["cvm_mode"] = (s.get("cvm") or {}).get("mode")
    try:
        with open(TRAINER.log_path, encoding="utf-8") as f:
            st["log_tail"] = f.read()[-4000:]
    except OSError:
        st["log_tail"] = ""
    st["to_check"] = _confirmed_with_strays()
    bc = TRAINER.base_check()
    st["base_check"] = bc and {k: bc.get(k) for k in ("mre", "sdr2", "n", "at", "per_landmark", "usable")}
    ol = OUTLINES.learned or {}
    st["outlines"] = dict(cases=ol.get("cases", 0), at=ol.get("at"),
                          by=[dict(key=k, name=outlines_mod.NAMES.get(k, k), n=n)
                              for k, n in sorted(outline_learn.summary(ol).items(), key=lambda kv: -kv[1])])
    return st


@app.post("/api/model/train")
def model_train():
    if TRAINER.running:
        return {"started": False, "message": "Already learning."}
    threading.Thread(target=TRAINER.train, kwargs=dict(reason="Train now"), name="train", daemon=True).start()
    return {"started": True}


@app.post("/api/model/stop")
def model_stop():
    TRAINER.stop_flag.set()
    return {"ok": True}


@app.post("/api/model/rollback")
def model_rollback():
    if not TRAINER.rollback():
        raise HTTPException(400, "There is no earlier network to go back to.")
    BASE_CHECK.soon()
    return {"ok": True, "model": TRAINER.model_info()}


# ----------------------------------------------------------------------------- settings

def _public_settings(s):
    out = json.loads(json.dumps(s))
    out["passcode"] = bool((s.get("passcode") or {}).get("hash"))
    return out


@app.get("/api/settings")
def get_settings():
    return _public_settings(load_settings())


def _num(v, lo, hi, what):
    try:
        x = float(v)
    except (TypeError, ValueError):
        raise HTTPException(400, f"{what}: not a number")
    if not (lo <= x <= hi):
        raise HTTPException(400, f"{what}: {x:g} is outside {lo:g}-{hi:g}")
    return x


@app.put("/api/settings")
async def put_settings(request: Request):
    body = await request.json()
    s = load_settings()
    if "norms" in body:
        norms = {}
        for k, v in (body["norms"] or {}).items():
            if k in DEFAULT_NORMS and isinstance(v, dict):
                norms[k] = dict(mean=_num(v.get("mean"), -200, 400, k), sd=_num(v.get("sd"), 0.01, 100, k))
        s["norms"] = norms
    if "cutoffs" in body:
        s["cutoffs"] = {k: _num(v, -200, 400, k) for k, v in (body["cutoffs"] or {}).items() if k in DEFAULT_CUTOFFS}
    if "cvm" in body:
        c = body["cvm"] or {}
        cv = s.setdefault("cvm", {})
        if c.get("mode") in ("auto", "manual", "defaults"):
            cv["mode"] = c["mode"]
        if "thresholds" in c:
            cv["thresholds"] = {k: _num(v, 0.01, 50, k) for k, v in (c["thresholds"] or {}).items() if k in DEFAULT_THRESHOLDS}
    if "calibration" in body:
        c = body["calibration"] or {}
        cal = s.setdefault("calibration", {})
        if "default_mm_per_px" in c:
            cal["default_mm_per_px"] = None if c["default_mm_per_px"] in (None, "") else _num(c["default_mm_per_px"], 0.005, 2.0, "pixel size")
        if "magnification" in c:
            cal["magnification"] = _num(c["magnification"], 1.0, 1.5, "magnification")
        if "ruler_auto" in c:
            cal["ruler_auto"] = bool(c["ruler_auto"])
        if "ruler_mm" in c:
            cal["ruler_mm"] = _num(c["ruler_mm"], 1.0, 50.0, "ruler mark spacing")
    if "ai" in body:
        s.setdefault("ai", {})["enabled"] = bool((body["ai"] or {}).get("enabled"))
    if "learning" in body:
        c = body["learning"] or {}
        le = s.setdefault("learning", {})
        if "nightly" in c:
            le["nightly"] = bool(c["nightly"])
        for k, lo, hi in (("window_start", 0, 23), ("window_end", 0, 23), ("budget_min", 5, 600)):
            if k in c:
                le[k] = int(_num(c[k], lo, hi, k))
    save_settings(s)
    return _public_settings(s)


@app.post("/api/settings/passcode")
async def set_passcode(request: Request):
    body = await request.json()
    code = str(body.get("code") or "").strip()
    s = load_settings()
    if not code:
        s["passcode"] = None
    else:
        if len(code) < 4:
            raise HTTPException(400, "Use at least 4 characters.")
        salt = secrets.token_hex(8)
        s["passcode"] = dict(salt=salt, hash=_hash_code(code, salt))
    save_settings(s)
    with _sessions_lock:
        _save_sessions({})            # everyone signs in again with the new code
    resp = JSONResponse({"ok": True, "passcode": bool(code)})
    if code:                          # the browser that set it stays signed in
        tok = secrets.token_urlsafe(32)
        with _sessions_lock:
            _save_sessions({hashlib.sha256(tok.encode()).hexdigest(): time.time() + 30 * 86400})
        resp.set_cookie("nlo_xray", tok, max_age=30 * 86400, httponly=True, samesite="strict")
    return resp


# ----------------------------------------------------------------------------- the page

def _build_id():
    """Changes with every update: the version and the page's own files. Open pages compare it to offer a reload."""
    h = hashlib.sha1(__version__.encode())
    for name in ("index.html", "app.js", "style.css"):
        try:
            with open(os.path.join(STATIC, name), "rb") as f:
                h.update(f.read())
        except OSError:
            pass
    return h.hexdigest()[:10]


BUILD = _build_id()


@app.get("/")
def index():
    with open(os.path.join(STATIC, "index.html"), encoding="utf-8") as f:
        html = f.read()
    # the page's script and styles under a name that changes with each update, so no browser keeps an old copy
    html = (html.replace('/static/app.js"', f'/static/app.js?v={BUILD}"')
                .replace('/static/style.css"', f'/static/style.css?v={BUILD}"')
                .replace('<meta name="build" content="">', f'<meta name="build" content="{BUILD}">'))
    return HTMLResponse(html, headers={"Cache-Control": "no-cache"})


app.mount("/static", StaticFiles(directory=STATIC), name="static")
