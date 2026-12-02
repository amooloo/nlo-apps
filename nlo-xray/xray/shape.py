"""The average tracing: where every landmark sits relative to the others.

Before there are any confirmed tracings it is the textbook template (landmarks.TEMPLATE). After that it
is the middle of the doctor's own confirmed tracings (aligned for position, size and rotation), so each
new x-ray starts closer to where he puts the points. "Middle" is the median once there are five tracings, and a
point far from where the tracings agree is left out - so one slipped point on one confirmed x-ray cannot drag
the average (in 1.11 a lip point left on the neck moved every new x-ray's upper lip 7 mm).

Used for:
  - placing all points from the three clicked anchors (S, N, Me),
  - filling in any point the network does not place (or places somewhere the other points rule out),
  - stray_points: naming a point that sits far from where the tracing's other points say it should be.
"""
import numpy as np

from . import geometry as g
from .landmarks import ANCHORS, CODES, TEMPLATE

SN_MM = 68.0        # size used for tracings without a calibration


def _case_shape(points_px, facing, mm_per_px):
    """One tracing in the canonical frame, in mm (or SN-normalised when uncalibrated)."""
    p = g.to_canonical(points_px, facing or g.facing_of(points_px) or "right")
    if mm_per_px:
        k = float(mm_per_px)
    elif "S" in p and "N" in p and g.dist(p["S"], p["N"]) > 0:
        k = SN_MM / g.dist(p["S"], p["N"])
    else:
        return None
    return {c: v * k for c, v in p.items()}


STRAY_MM = 25.0         # a point this far from where the tracing's other points put it is called out
# ... with more room where people simply differ more: the neck is held differently from x-ray to x-ray, and the
# hairline (the top of the forehead) is anywhere
ROOM = dict({c: 1.4 for c in CODES if c[:2] in ("C2", "C3", "C4")}, Tr=1.6)
ROBUST_FROM = 5         # tracings before the median replaces the mean
UNREADABLE_MM = 10.0    # a network's points whose middle miss from the laid-over average is this large: not a ceph it reads


def _robust_fit(src, dst, cut=15.0):
    """Similarity src -> dst that ignores point pairs far off the first fit (more than cut, in dst units, and more
    than three times the middle miss). Returns (scale, R, t, kept indices)."""
    src, dst = np.asarray(src, float), np.asarray(dst, float)
    keep = np.arange(len(src))
    sc, R, t = g.similarity_fit(src, dst)
    for _ in range(2):
        res = np.hypot(*((sc * (src @ R.T) + t) - dst).T)
        ok = np.where(res <= max(cut, 3.0 * float(np.median(res))))[0]
        if len(ok) < 3 or len(ok) == len(keep) and np.all(ok == keep):
            break
        keep = ok
        sc, R, t = g.similarity_fit(src[keep], dst[keep])
    return sc, R, t, keep


def mean_shape(tracings, min_cases=3, iters=5):
    """tracings: list of (points_px, facing, mm_per_px). Returns (shape {code: np.array}, n_used).

    Generalised Procrustes on the landmarks each tracing has; a landmark nobody traced keeps the
    template position (moved into the mean's frame). Robust: each tracing is aligned on the points that agree
    with the others, and a landmark's place is the median of the tracings once there are ROBUST_FROM of them."""
    shapes = [s for s in (_case_shape(*t) for t in tracings) if s and len(s) >= 6]
    tmpl = {c: np.array(v, float) for c, v in TEMPLATE.items()}
    if len(shapes) < min_cases:
        return tmpl, len(shapes)
    ref = dict(tmpl)
    for _ in range(iters):
        acc = {c: [] for c in CODES}
        for s in shapes:
            common = [c for c in s if c in ref]
            if len(common) < 3:
                continue
            sc, R, t, _ = _robust_fit([s[c] for c in common], [ref[c] for c in common])
            for c, v in s.items():
                acc[c].append(sc * (R @ v) + t)
        new = {}
        for c, v in acc.items():
            if not v:
                continue
            v = np.array(v)
            if len(v) >= ROBUST_FROM:
                # the middle of the tracings; a point far from where the tracings themselves agree (not from the
                # textbook: an office may well put a point somewhere else, all of them) is left out, then the middle again
                mid = np.median(v, axis=0)
                near = v[np.hypot(*(v - mid).T) <= STRAY_MM * ROOM.get(c, 1.0)]
                new[c] = np.median(near if len(near) >= 3 else v, axis=0)
            else:
                new[c] = np.mean(v, axis=0)
        # keep the frame anchored to the template (no drift of scale/rotation between iterations)
        common = [c for c in new if c in tmpl]
        sc, R, t = g.similarity_fit([new[c] for c in common], [tmpl[c] for c in common])
        new = {c: sc * (R @ v) + t for c, v in new.items()}
        for c in CODES:            # untraced landmarks: template, in this frame
            if c not in new:
                new[c] = tmpl[c]
        ref = new
    return ref, len(shapes)


def place_from_anchors(anchors_px, shape=None):
    """All landmarks in image pixels from the clicked anchors {S, N, Me: (x, y)} (three or more points)."""
    shape = shape or {c: np.array(v, float) for c, v in TEMPLATE.items()}
    used = [c for c in ANCHORS if c in anchors_px]
    extra = [c for c in anchors_px if c not in used and c in shape]
    used += extra
    if len(used) < 3:
        raise ValueError("click S, N and Me first")
    M = g.affine_fit([shape[c] for c in used], [anchors_px[c] for c in used])
    pts = g.affine_apply(M, [shape[c] for c in CODES])
    out = {c: (float(x), float(y)) for c, (x, y) in zip(CODES, pts)}
    for c in anchors_px:
        out[c] = tuple(float(v) for v in anchors_px[c])
    return out


def fill_missing(known_px, codes, shape=None, min_known=4):
    """Positions for `codes` from the known landmarks (least-squares affine of the average shape)."""
    shape = shape or {c: np.array(v, float) for c, v in TEMPLATE.items()}
    known = [c for c in known_px if c in shape]
    if len(known) < min_known:
        return {}
    M = g.affine_fit([shape[c] for c in known], [known_px[c] for c in known])
    pts = g.affine_apply(M, [shape[c] for c in codes])
    return {c: (float(x), float(y)) for c, (x, y) in zip(codes, pts)}


def _mm_per_px(M):
    """Pixel size implied by an affine that maps the average tracing (mm) onto image pixels."""
    det = abs(float(np.linalg.det(np.asarray(M)[:, :2])))
    return 1.0 / np.sqrt(det) if det > 0 else None


def stray_points(points_px, shape=None, limit=STRAY_MM, min_points=8):
    """Points that sit far from where this tracing's OTHER points put them: {code: mm off}.

    Each point in turn is left out, the average tracing is fitted to the rest, and the point's distance from
    where that fit puts it is measured (in mm, by the size the fit itself implies - no calibration needed).
    A tracing with a point on the wrong structure (a slipped click) shows up as tens of millimetres; ordinary
    differences between patients stay well under the limit."""
    shape = shape or {c: np.array(v, float) for c, v in TEMPLATE.items()}
    pts = {c: p for c, p in points_px.items() if c in shape and p is not None}
    if len(pts) < min_points:
        return {}
    out = {}
    codes = list(pts)
    for c in codes:
        rest = [k for k in codes if k != c]
        # the fit must not lean on another stray: drop the worst-fitting few of the rest first
        M = g.affine_fit([shape[k] for k in rest], [pts[k] for k in rest])
        res = np.hypot(*(g.affine_apply(M, [shape[k] for k in rest]) - np.array([pts[k] for k in rest])).T)
        mm = _mm_per_px(M)
        if mm is None:
            continue
        good = [k for k, r in zip(rest, res) if r * mm <= max(limit, 3.0 * float(np.median(res)) * mm)]
        if 6 <= len(good) < len(rest):
            M = g.affine_fit([shape[k] for k in good], [pts[k] for k in good])
            mm = _mm_per_px(M) or mm
        want = g.affine_apply(M, [shape[c]])[0]
        off = float(np.hypot(want[0] - pts[c][0], want[1] - pts[c][1])) * mm
        if off > limit * ROOM.get(c, 1.0):
            out[c] = round(off, 1)
    return out


def inconsistent(points_px, shape=None, facing=None, limit=20.0, min_points=8):
    """Among points a network placed: the ones the others rule out (a peak on the wrong structure). Returns a set.

    The average tracing is laid over the points (position, size and rotation only - nothing that could bend to fit
    a wrong point, and nothing that swings wildly for a point at the edge of the others, as leaving each point out
    of an affine fit did), the worst-fitting points are set aside and it is laid again; a point more than `limit`
    mm from its place (more for the vertebrae and the hairline), and far beyond the ordinary miss, is ruled out.
    On the office's first 15 confirmed tracings the largest such distance for a rightly placed point was 15.5 mm
    (and the middle distance about 3 mm). When the middle distance itself is over UNREADABLE_MM the points do not
    make a face at all, and every one of them is ruled out."""
    shape = shape or {c: np.array(v, float) for c, v in TEMPLATE.items()}
    pts = {c: p for c, p in points_px.items() if c in shape and p is not None}
    if len(pts) < min_points:
        return set()
    can = g.to_canonical(pts, facing or g.facing_of(pts) or "right")
    codes = list(pts)
    src = np.array([shape[c] for c in codes])
    dst = np.array([can[c] for c in codes])
    room = np.array([limit * ROOM.get(c, 1.0) for c in codes])
    keep = np.arange(len(codes))
    res = None
    for _ in range(3):
        sc, R, t = g.similarity_fit(src[keep], dst[keep])
        if sc <= 0:
            return set()
        res = np.hypot(*((sc * (src @ R.T) + t) - dst).T) / sc          # mm
        ok = np.where(res <= np.maximum(room, 3.0 * float(np.median(res))))[0]
        if len(ok) < max(4, len(codes) // 2) or (len(ok) == len(keep) and np.all(ok == keep)):
            break
        keep = ok
    mid = float(np.median(res))
    if mid > UNREADABLE_MM:              # the points as a whole do not make a face: none of them stands
        return set(codes)
    return {c for c, r, lim in zip(codes, res, room) if r > lim and r > 3.0 * mid}
