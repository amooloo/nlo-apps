"""Sharper gum line and tooth borders on top of the first-pass tooth detection.

Three steps, each optional and each safe to skip (the first-pass labels are returned unchanged if anything fails):

1. refine_gumline - the classifier's tooth mask runs a little past the gum line onto gingiva. Sure-crown seeds (the top
   of each tooth) and sure-gum seeds (outside the mask) are separated by a minimum cut that is cheap along concave
   creases, so the line settles in the gingival sulcus.
2. split_at_creases - the border between two neighbouring teeth settles in the embrasure crease between them.
3. scanner_tooth_mask / add_scanner_map - AS Connect stores its own tooth / gum / other label for every point of a scan
   (storage/cases/<id>/model/<arch>.vertex_type next to <arch>.a3d). Where that file is found for the scan in hand,
   tooth surface the scanner saw and we missed is added to the nearest tooth.

Scored against Titan's own tooth shells on four checked cases (112 teeth): first pass + steps 1-2: 5 teeth under 0.85
overlap, gum line within 0.5 mm on 96.8% of its length; with step 3: 2 teeth under 0.85, 97.4%.
The .a3d / .vertex_type layout was worked out from the files themselves; it is not a published format, so every read is
checked (sizes must add up) and a mismatch simply means "no scanner map".
"""
import os, glob, re, time
import numpy as np
import scipy.sparse as sp
import scipy.sparse.csgraph as csg
from scipy.spatial import cKDTree

from .mesh_utils import smooth_field

SPACE_MIN = 2.5       # mm between the tooth in front and the last tooth: from this on it is a space (a tooth gone)
SURE_BACK = 0.6       # of the points of a last tooth past its allowed length: this share surely tooth and it is crown, not pad

# typical crown heights (mm) by position from the midline: central, lateral, canine, premolars, molars
CROWN_H = {"upper": [10.5, 9.0, 10.0, 8.0, 7.5, 7.0, 7.0, 7.0], "lower": [9.0, 9.0, 10.5, 8.0, 8.0, 7.0, 7.0, 7.0]}
AS_STORAGE = r"C:\Users\Public\Documents\Alliedstar\Connect\storage\cases"


def _edge_graph(V, A):
    e = sp.triu(A).tocoo()
    i, j = e.row, e.col
    L = np.linalg.norm(V[i] - V[j], axis=1)
    n = len(V)
    return i, j, L, sp.csr_matrix((np.r_[L, L], (np.r_[i, j], np.r_[j, i])), shape=(n, n))


def _min_cut(n, i, j, w, source_side, sink_side, scale=1e4, big=10 ** 7):
    """True for the vertices on the source side of the cheapest cut. scipy only (no extra package)."""
    c = np.maximum((w * scale).astype(np.int64), 1).astype(np.int32)
    s, t = n, n + 1
    src = np.where(source_side)[0]
    snk = np.where(sink_side)[0]
    rows = np.r_[i, j, np.full(len(src), s), snk]
    cols = np.r_[j, i, src, np.full(len(snk), t)]
    caps = np.r_[c, c, np.full(len(src), big), np.full(len(snk), big)].astype(np.int32)
    C = sp.csr_matrix((caps, (rows, cols)), shape=(n + 2, n + 2))
    res = csg.maximum_flow(C, s, t)
    R = C - res.flow          # what is left of every edge after the flow
    R.data = (R.data > 0).astype(np.int8)
    R.eliminate_zeros()
    reach = csg.breadth_first_order(R, s, directed=True, return_predecessors=False)
    out = np.zeros(n + 2, bool)
    out[reach] = True
    return out[:n]


def split_at_creases(V, G, Hs, labels, core_mm=1.3, crease_cost=25.0, k=5.0, h0=0.4):
    """Each tooth keeps its core (well away from any other tooth or gum); the rest of the tooth surface goes to whichever
    core reaches it first when crossing a concave crease is made expensive - so the borders settle in the embrasures."""
    n = len(V)
    tooth = labels > 0
    e = sp.triu(G).tocoo()
    i, j, L = e.row, e.col, e.data
    diff = labels[i] != labels[j]
    edge = np.zeros(n, bool)
    edge[i[diff]] = True
    edge[j[diff]] = True
    if not edge.any():
        return labels
    d = csg.dijkstra(G, indices=np.where(edge)[0], min_only=True, limit=core_mm + 0.5)
    core = tooth & (d >= core_mm)
    src = np.where(core)[0]
    if len(src) == 0:
        return labels
    ok = tooth[i] & tooth[j]
    conc = np.maximum(Hs[i], Hs[j])      # > 0 on a concave crease (convex is negative in this code base)
    w = L * (1.0 + crease_cost / (1.0 + np.exp(-k * (conc - h0))))
    Gt = sp.csr_matrix((np.r_[w[ok], w[ok]], (np.r_[i[ok], j[ok]], np.r_[j[ok], i[ok]])), shape=(n, n))
    _, _, srcs = csg.dijkstra(Gt, indices=src, min_only=True, return_predecessors=True)
    out = labels.copy()
    reach = tooth & (srcs >= 0)
    out[reach] = labels[srcs[reach]]
    return out


def refine_gumline(mesh, labels, info, A, aux, p_tooth, arch, seed_frac=0.45, seed_frac_ant=0.30, k=5.0, h0=0.4, floor=0.03,
                   band_mm=0.8, cap_frac=1.35, seed_p=0.92, erode_mm=1.2, distal_slack=0.5, distal_max=11.8, min_area=40.0,
                   core_mm=1.3, crease_cost=25.0):
    """Returns (labels, info): the gum line cut along the sulcus, tooth borders along the embrasures, scraps dropped."""
    V, F = np.asarray(mesh.vertices), np.asarray(mesh.faces)
    A = A.tocsr()
    Hs = aux["Hs"]
    n = len(V)
    mask = labels > 0
    heights = CROWN_H["lower" if str(arch).startswith("lower") else "upper"]
    i, j, L, G = _edge_graph(V, A)
    # undecided band = the mask plus a thin ring outside it (the mask misses a little tooth on some lowers)
    d_out = csg.dijkstra(G, indices=np.where(mask)[0], min_only=True, limit=band_mm + 0.5)
    cand = d_out <= band_mm
    ps = smooth_field(A, p_tooth, 4)
    d_in = csg.dijkstra(G, indices=np.where(~mask)[0], min_only=True, limit=erode_mm + 0.5)   # depth inside the mask
    seed = np.zeros(n, bool)
    gum = ~cand
    noseed = np.zeros(n, bool)       # behind the last teeth: left for the crease to decide (no seed is put back there)
    toothish, gumish = tooth_coloured(mesh, labels, A)
    sure = (ps > seed_p) & (toothish if toothish is not None else True)     # surely tooth: by the detector and, where the scan has colour, by its colour
    for t, (s, pos) in info.items():
        m = labels == t
        if not m.any():
            continue
        idx = np.where(m)[0]
        z = V[m, 2]
        top = np.percentile(z, 98)
        H = heights[min(int(pos), 8) - 1]
        # front teeth: only the incisal third is a sure crown (their palatal gum stands high)
        seed[idx[z > top - (seed_frac_ant if pos <= 3 else seed_frac) * H]] = True
        gum[idx[z < top - cap_frac * H]] = True     # deeper than any crown: gum
    seed &= ~gum & (ps > seed_p) & (d_in >= erode_mm)
    # behind the last tooth of each side: a second molar is never longer than the molar in front of it plus a little,
    # measured from their contact. Past that is the pad / tuberosity: gum. The back of the allowed length is left
    # undecided so the crease decides where the crown ends.
    cents = {t: V[labels == t][:, :2].mean(0) for t in info if (labels == t).any()}
    for side in (-1, 1):
        seq = [t for pos, t in sorted((pos, t) for t, (sd, pos) in info.items() if sd == side and t in cents)]
        if len(seq) < 3:
            continue
        last, prev = seq[-1], seq[-2]
        d = cents[last] - cents[prev]
        d /= max(np.linalg.norm(d), 1e-6)
        pp = (V[labels == prev][:, :2] - cents[prev]) @ d
        m0 = np.percentile(pp, 97)
        wprev = m0 - np.percentile(pp, 3)
        proj = (V[:, :2] - cents[prev]) @ d
        lat = np.abs((V[:, :2] - cents[prev]) @ np.array([-d[1], d[0]]))
        # (12/08/2026, the staff's corrected cases: this rule took real back teeth away, two ways.
        # It measured from the back of the tooth in front - with a space between the two (a tooth gone) the whole last
        # tooth lay "past the pad" and went to the gum: both 7s of one lower, a lone molar of another. Now the length
        # runs from where the last tooth itself begins when a space lies in front of it.
        # And a last tooth longer than the one in front (two lower molars of 13 mm behind 9 mm teeth) lost its back half:
        # the sure-gum zone began inside the crown and the cut ran through its fissure. Where the detector is sure of
        # what lies past the length - and, on a colour scan, it is tooth-coloured - that is crown, not pad: the rule
        # stands aside and the crease decides. On the 27 last teeth of the corrected cases checked, the part past the
        # length was "surely tooth" on 82-85% of its points for those two molars and on 0-39% for every pad.)
        own = float(np.percentile(proj[labels == last], 3))      # where the last tooth itself begins
        space = own - m0 >= SPACE_MIN                             # a space in front of it: a tooth gone
        start = own if space else m0
        long_ = distal_max - distal_slack if space else wprev     # (across a space the tooth in front says nothing of this one's length: a molar's)
        cap = min(long_ + distal_slack, distal_max)
        zone = (proj > start + cap) & (lat < 12.0) & cand
        past = zone & (labels == last)
        if past.sum() >= 150 and sure[past].mean() >= SURE_BACK:
            continue
        gum |= zone
        seed &= ~zone
        back = (labels == last) & (proj > start + 0.75 * min(long_, 10.5))
        seed &= ~back
        noseed |= back | zone
    # every tooth of the first pass keeps a seed of its own. The seeds above are the top of each label: where the label
    # takes in the pad rising behind a last lower molar, the "top" is the pad's, the crown below it got no seed, and the
    # whole molar went to the gum - a tooth without a seed cannot survive the cut. A tooth left without one is seeded
    # from its surest points instead (well inside it, the detector sure of them, tooth-coloured where the scan has
    # colour) - and a "tooth" that is gum-coloured through and through (a pad, a flap) gets none and goes, as before.
    for t in info:
        m = labels == t
        if not m.any() or seed[m].any():
            continue
        inner = m & ~gum & ~noseed & (d_in >= erode_mm)
        if gumish is not None and inner.any() and gumish[inner].mean() > 0.6:
            continue                                   # gum-coloured: not a tooth
        ok = inner & (ps > seed_p) & (toothish if toothish is not None else True)
        if ok.sum() < 20:                              # the detector less sure of this one: its surest third
            pool = np.where(inner & (ps > 0.6) & (toothish if toothish is not None else True))[0]
            if len(pool) >= 20:
                ok = np.zeros(n, bool); ok[pool[ps[pool] >= np.percentile(ps[pool], 67)]] = True
        seed |= ok
    if not seed.any() or not gum.any():
        return labels, info
    conc = np.maximum(Hs[i], Hs[j])
    w = L.mean() * (floor + 1.0 / (1.0 + np.exp(k * (conc - h0))))   # cheap through creases, dear across smooth enamel
    tooth = _min_cut(n, i, j, w, seed, gum & ~seed)
    new = np.where(tooth, labels, 0)
    todo = tooth & (new == 0)
    if todo.any():
        src = np.where(tooth & (new > 0))[0]
        if len(src):
            _, _, srcs = csg.dijkstra(G, indices=src, min_only=True, return_predecessors=True, limit=6.0)
            ok = todo & (srcs >= 0)
            new[ok] = labels[srcs[ok]]
    new = split_at_creases(V, G, Hs, new, core_mm=core_mm, crease_cost=crease_cost)
    # a "tooth" with almost no surface is a scrap of gum (a patch on the tuberosity), not a tooth
    fa = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1) / 2
    fl = new[F]
    fl = np.where(fl[:, 1] == fl[:, 2], fl[:, 1], fl[:, 0])
    info2 = dict(info)
    for t in list(info2):
        if fa[fl == t].sum() < min_area:
            new[new == t] = 0
            info2.pop(t)
    return new, info2


# ---------------------------------------------------------------- AS Connect's own tooth / gum map

def read_a3d(path):
    """AS Connect stored scan: 32-byte header (vertex and face counts at bytes 8-16), xyz float32, rgb float32, faces
    uint32 at the end. Returns (vertices, faces, colours 0-1) or None when the sizes do not add up."""
    a = open(path, "rb").read()
    if len(a) < 32:
        return None
    nv, nf = (int(x) for x in np.frombuffer(a[8:16], np.uint32))
    if nv <= 0 or nf <= 0 or len(a) != 32 + nv * 24 + nf * 12:
        return None
    V = np.frombuffer(a[32:32 + nv * 12], np.float32).reshape(-1, 3).astype(float)
    C = np.frombuffer(a[32 + nv * 12:32 + nv * 24], np.float32).reshape(-1, 3)
    F = np.frombuffer(a[len(a) - nf * 12:], np.uint32).reshape(-1, 3).astype(int)
    return V, F, C


def read_vertex_type(path):
    """One number per vertex: about 2 = tooth, about 1 = gum, about 0 = other (cheek, tongue). None if malformed."""
    v = open(path, "rb").read()
    if len(v) < 24:
        return None
    n = int(np.frombuffer(v[20:24], np.uint32)[0])
    if n <= 0 or len(v) < 24 + 4 * n:
        return None
    return np.frombuffer(v[24:24 + 4 * n], np.float32)


def _a3d_count(path):
    try:
        with open(path, "rb") as f:
            h = f.read(16)
        return int(np.frombuffer(h[8:12], np.uint32)[0]) if len(h) == 16 else -1
    except OSError:
        return -1


MAPS_FOLDER = os.path.join("clinical", "3D printing", "AS Connect maps")


def shared_map_folders():
    """Case folders copied to the office's shared drive by the other PCs (as_sync_install.ps1 on each of them): one
    sub-folder per PC under <shared drive>\\clinical\\3D printing\\AS Connect maps. Found by looking, since the shared
    drive has a different letter on different PCs. NLO_AS_MAPS names the folder outright."""
    roots = []
    named = os.environ.get("NLO_AS_MAPS")
    if named:
        roots.append(named)
    else:
        for letter in "DEFGHIJKLMNOPQRSTUVWXYZ":
            roots.append(letter + ":\\" + MAPS_FOLDER)
        # and by the share's network name (set by the app from its print folder): a mapped letter is only there in
        # the Windows session that mapped it, the network name always is
        roots += [r for r in EXTRA_MAP_ROOTS if r not in roots]
    out, seen = [], set()
    for root in roots:
        try:
            if os.path.isdir(root):
                for c in glob.glob(os.path.join(root, "*", "cases")):
                    key = os.path.normcase(os.path.join(os.path.basename(os.path.dirname(c)), "cases"))   # the PC's name
                    if os.path.isdir(c) and key not in seen:      # (the same share reached by letter and by name: once)
                        seen.add(key)
                        out.append(c)
        except OSError:
            pass
    return out


# ---- waiting for the map of a scan that was exported a moment ago
# The other PCs copy their maps to the shared drive every 2 minutes (as_sync_install.ps1). A scan uploaded within that
# time is ahead of its own map (the doctor, 11/17/2026: exported 9:48:58, made 9:49:30 - without the map; made again
# ten minutes later - with it). So a scan whose AS Connect export time is that fresh waits for the map to arrive.
EXTRA_MAP_ROOTS = []           # "AS Connect maps" folders by network name (the app adds the one beside its print folder)
MAP_COPY_EVERY_S = 120.0       # how often the other PCs copy
MAP_WAIT_SLACK_S = 30.0        # the copy itself, and clocks a little apart
MAP_POLL_S = 5.0
_EXPORT_STAMP = re.compile(r"(?<!\d)(20\d{6})_(\d{2})-(\d{2})-(\d{2})(?!\d)")     # AS Connect: <name>_20261117_09-48-58_upper


def map_wait_deadline(name, now=None):
    """Until when (time.time()) it is worth waiting for the scanner map of the scan called `name`, or None. Only a scan
    AS Connect exported within the last copy interval waits: an older export's map is already there or never will be,
    and a scan from another scanner has no such time in its name. NLO_MAP_WAIT=0 switches the wait off on a PC."""
    if os.environ.get("NLO_MAP_WAIT", "1") == "0":
        return None
    m = _EXPORT_STAMP.search(str(name or ""))
    if not m:
        return None
    try:
        exported = time.mktime(time.strptime(m.group(1) + m.group(2) + m.group(3) + m.group(4), "%Y%m%d%H%M%S"))
    except (ValueError, OverflowError):
        return None
    now = time.time() if now is None else now
    until = exported + MAP_COPY_EVERY_S + MAP_WAIT_SLACK_S
    if until <= now or exported > now + 60.0:        # exported long ago / a clock that is far off: no wait
        return None
    return min(until, now + MAP_COPY_EVERY_S + MAP_WAIT_SLACK_S)


def scanner_tooth_mask(raw_vertices, storage=None, tol=0.02, log=None, wait_until=None, _sleep=time.sleep, _now=time.time):
    """The scanner's tooth mask for these raw scan points, or None (see _scanner_tooth_mask_once). With `wait_until`
    (map_wait_deadline) and other PCs sharing their maps, a map that is not there yet is looked for again every few
    seconds until then: only files that are new or have changed since the last look are opened."""
    seen = {}
    sm = _scanner_tooth_mask_once(raw_vertices, storage=storage, tol=tol, log=log, seen=seen)
    if sm is not None:
        return sm
    waited = 0.0
    if wait_until is not None and shared_map_folders():
        t0 = _now()
        if wait_until > t0:
            if log:
                log(f"scanner's map is not on the shared drive yet (this scan was exported a moment ago) - waiting up to {int(round(wait_until - t0))} s for it")
            while _now() < wait_until:
                _sleep(min(MAP_POLL_S, max(0.5, wait_until - _now())))
                sm = _scanner_tooth_mask_once(raw_vertices, storage=storage, tol=tol, log=log, seen=seen)
                if sm is not None:
                    if log:
                        log(f"scanner's map arrived after {int(round(_now() - t0))} s")
                    return sm
            waited = _now() - t0
    if log:
        n = len(shared_map_folders())
        where = f"this PC's AS Connect folder and {n} other PC{'s' if n != 1 else ''} on the shared drive" if n else "this PC's AS Connect folder (no other PC's maps were found on the shared drive)"
        log(f"no scanner map for this scan{f' after waiting {int(round(waited))} s' if waited else ''} - looked in {where}; our own detection is used")
    return None


def _scanner_tooth_mask_once(raw_vertices, storage=None, tol=0.02, log=None, seen=None):


    """The scanner's tooth mask for these raw scan points (in the scan's own coordinates), or None. The stored scan of
    the same arch is found by content: same points, wherever the export was saved and whatever it was named."""
    # one folder or several (a list, or one string with ; between them): this PC's own AS Connect storage and, where
    # the office shares them, the storage folders of the other PCs people export from (read only - nothing is written)
    storage = storage or os.environ.get("NLO_AS_STORAGE") or AS_STORAGE
    folders = [f.strip() for f in (storage.split(";") if isinstance(storage, str) else list(storage)) if f and f.strip()]
    if AS_STORAGE not in folders:
        folders.append(AS_STORAGE)
    # and what the other PCs have copied to the shared drive
    for f in shared_map_folders():
        if f not in folders:
            folders.append(f)
    P = np.asarray(raw_vertices, float)
    probe = P[:: max(1, len(P) // 400)]
    files = []
    for folder in folders:
        try:
            if os.path.isdir(folder):
                files += glob.glob(os.path.join(folder, "*", "model", "*.a3d"))
        except OSError:
            pass          # a shared folder that is switched off or unreachable right now
    if not files:
        return None
    # most recent first: the scan in hand is usually one of the latest cases
    def _when(p):
        try:
            return -os.path.getmtime(p)
        except OSError:
            return 0.0
    files.sort(key=_when)
    for f in files:
        base = os.path.basename(f).lower()
        if base not in ("upper.a3d", "lower.a3d"):
            continue
        if seen is not None:           # (a second look while waiting: a file already turned down is not opened again)
            try:
                st = os.stat(f); vt_ = f[:-4] + ".vertex_type"
                sig = (st.st_mtime, st.st_size, os.path.getsize(vt_) if os.path.isfile(vt_) else -1)
            except OSError:
                continue
            if seen.get(f) == sig:
                continue
            seen[f] = sig
        nv = _a3d_count(f)
        if nv < 0.6 * len(P) or nv > 4 * len(P):      # (our loader may have thinned a dense scan)
            continue
        vt = f[:-4] + ".vertex_type"
        if not os.path.isfile(vt):
            continue
        try:
            with open(f, "rb") as fh:
                fh.seek(32)
                head = np.frombuffer(fh.read(12 * min(nv, 3000)), np.float32).reshape(-1, 3)
        except OSError:
            continue
        # cheap first look: the stored scan's first points must lie on our scan
        if np.median(cKDTree(P).query(head[::10])[0]) > 1.0:
            continue
        got = read_a3d(f)
        ty = read_vertex_type(vt)
        if got is None or ty is None or len(ty) != len(got[0]):
            continue
        tree = cKDTree(got[0])
        if np.median(tree.query(probe)[0]) > tol:
            continue
        d, idx = tree.query(P)
        if log:
            log(f"scanner's own tooth/gum map found for this scan ({os.path.basename(os.path.dirname(os.path.dirname(f)))[:8]}..., {base[:-4]})")
        return (ty[idx] >= 1.5) & (d < 0.3)
    return None


def add_scanner_map(mesh, labels, scanner_mask, A, reach_mm=2.5, min_verts=400):
    """Tooth surface the scanner marked and we did not is added to the nearest tooth of ours (never further than
    `reach_mm`, so a whole tooth we did not find is not invented here)."""
    from .segment import clean_mask
    V = np.asarray(mesh.vertices)
    m = clean_mask(np.asarray(scanner_mask, bool), A, min_verts=min_verts)
    out = labels.copy()
    add = m & (labels == 0)
    src = np.where(labels > 0)[0]
    if not add.any() or len(src) == 0:
        return out, 0
    d, i = cKDTree(V[src]).query(V[add])
    ok = d < reach_mm
    idx = np.where(add)[0][ok]
    out[idx] = labels[src[i[ok]]]
    return out, int(len(idx))


def same_points(mesh, raw_vertices):
    """True when the mesh in hand is the raw scan point for point, only turned (not a cleaned or rebuilt copy)."""
    Vm, Pr = np.asarray(mesh.vertices), np.asarray(raw_vertices, float)
    if len(Vm) != len(Pr):
        return False
    k = slice(None, None, max(1, len(Pr) // 3000))
    a, b = Pr[k] - Pr[k].mean(0), Vm[k] - Vm[k].mean(0)
    U, _, Vt = np.linalg.svd(a.T @ b)
    R = Vt.T @ np.diag([1, 1, np.sign(np.linalg.det(Vt.T @ U.T))]) @ U.T
    return bool(np.median(np.linalg.norm(a @ R.T - b, axis=1)) <= 0.01)


def scanner_outline(mesh, raw_vertices, A, first_mask, storage=None, log=print, wait_until=None):
    """Phase I: the scanner's own tooth map as the tooth outline (it stays off the gum in the open spaces of a mixed
    dentition, where the detection does not). Returns the cleaned mask, or None when there is no map for this scan or
    it disagrees wildly with the detection (then the detection stands)."""
    from .segment import clean_mask
    try:
        if raw_vertices is None or not same_points(mesh, raw_vertices):
            return None
        sm = scanner_tooth_mask(raw_vertices, storage=storage, log=log, wait_until=wait_until)
        if sm is None:
            return None
        sm = clean_mask(sm, A)
        both = int((sm & first_mask).sum())
        if sm.sum() < 2000 or both < 0.5 * sm.sum() or sm.sum() < 0.4 * first_mask.sum():
            log("scanner's map does not match the detection on this scan - detection kept")
            return None
        return sm
    except Exception as ex:  # noqa
        log(f"scanner map skipped: {ex}")
        return None


def tooth_coloured(mesh, labels, A, cut=0.5, min_split=0.05):
    """(tooth-coloured, gum-coloured) per scan point, by this scan's own colours - each None for a scan without colour or
    one whose gum and tooth colours are too alike to go by. Pinkness is (red - green) / brightness (gum_colour.pink_of);
    the tooth colour is measured on the labels well inside the teeth, the gum colour well out on the gum."""
    rgb = mesh.metadata.get("rgb") if getattr(mesh, "metadata", None) else None
    if rgb is None or len(rgb) != len(labels):
        return None, None
    try:
        from .gum_colour import pink_of
        V = np.asarray(mesh.vertices); A = A.tocsr(); pink = pink_of(rgb)
        e = sp.triu(A).tocoo(); cross = (labels[e.row] > 0) != (labels[e.col] > 0)
        if not cross.any():
            return None, None
        d = cKDTree(V[np.unique(np.r_[e.row[cross], e.col[cross]])]).query(V)[0]
        mt, mg = (labels > 0) & (d > 2.5), (labels == 0) & (d > 1.0)
        if mt.sum() < 200 or mg.sum() < 200:
            return None, None
        tc, gc = float(np.median(pink[mt])), float(np.median(pink[mg]))
        if gc - tc < min_split:
            return None, None
        ps = smooth_field(A, pink, 3)
        score = (ps - tc) / (gc - tc)               # 0 = this scan's tooth colour, 1 = its gum colour
        return score < cut, score > 0.75
    except Exception:  # noqa
        return None, None


def keep_real_teeth(mesh, first, new, A, p_tooth, lost_frac=0.75, min_mm2=6.0, log=print):
    """The safety net behind the gum-line cut: a tooth of the first pass that the cut took away (three quarters of it or
    more) gets back the part it lost that is tooth - tooth-coloured on a colour scan, surely tooth by the detector on
    one without. The staff's corrected cases showed whole last molars and the back halves of first molars going to the
    gum here; the rule in refine_gumline is put right, and this stands behind it: no real tooth leaves by this step.
    -> (labels, teeth given back)"""
    V, F = np.asarray(mesh.vertices), np.asarray(mesh.faces)
    toothish, _ = tooth_coloured(mesh, first, A)
    sure = toothish if toothish is not None else (smooth_field(A, p_tooth, 4) > 0.85)
    area = np.bincount(F.ravel(), weights=np.repeat(np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1) / 6, 3), minlength=len(V))
    out = new.copy(); back = []
    G = A.tocsr()
    for t in np.unique(first[first > 0]):
        m = first == t
        lost = m & (new == 0)
        if lost.sum() < lost_frac * m.sum():
            continue
        cand = np.where(lost & sure)[0]
        if not len(cand):
            continue
        nc, comp = csg.connected_components(G[cand][:, cand], directed=False)
        sz = np.bincount(comp, weights=area[cand], minlength=nc)
        take = cand[sz[comp] >= min_mm2]
        if area[take].sum() < 0.5 * area[lost].sum() and area[take].sum() < 15.0:
            continue                                   # what it lost is mostly gum: the cut was right
        out[take] = t
        back.append(int(t))
    if back:
        by = "the scan's colour" if toothish is not None else "the detection"
        log(f"{len(back)} tooth/teeth the gum-line step had cut short or left out put back (what they had lost is tooth, by {by})")
    return out, back


def finish(mesh, labels, aux, log=print):
    """The finishing steps Virtual Tech runs after the split, in its order (segment_case.py), so both apps split a scan the
    same way: tooth edges cleaned (teeth_polish: the gum's own rim off the teeth, loose bits and small holes tidied), tooth
    left to the gum joined to its tooth by the scan's colour (gum_colour.tooth_by_colour: exposed necks, the back of a last
    molar cut short), and the gum line of every tooth put in the crease by a minimum cut (gum_cut). Each step on its own:
    one that fails is skipped and the labels it was given go on. -> (labels, report)"""
    V, F = np.asarray(mesh.vertices), np.asarray(mesh.faces)
    rep = {}
    try:
        from . import teeth_polish as TP
        labels, r = TP.polish(V, F, labels, aux["Hs"]); rep["edges"] = r
        log(f"tooth edges cleaned: {r.get('left', 0)} mm2 of gum rim left the teeth, {r.get('loose', 0)} mm2 of loose bits, {r.get('holes', 0)} mm2 of holes filled")
    except Exception as ex:  # noqa
        log(f"tooth-edge clean-up skipped: {ex}")
    rgb = mesh.metadata.get("rgb") if getattr(mesh, "metadata", None) else None
    if rgb is not None and len(rgb) == len(labels):
        try:
            from . import gum_colour
            labels, r = gum_colour.tooth_by_colour(V, F, labels, gum_colour.pink_of(rgb), log=log); rep["colour"] = r
        except Exception as ex:  # noqa
            log(f"teeth by colour skipped: {ex}")
    try:
        from . import gum_cut
        labels, rep["gum_cut"] = gum_cut.gum_line(V, F, labels, aux["Hs"], log=log)
    except Exception as ex:  # noqa
        log(f"gum line in the crease skipped: {ex}")
    return np.asarray(labels), rep


def improve(mesh, labels, A, aux, p_tooth, arch, raw_vertices=None, storage=None, use_scanner=True, log=print, wait_until=None):
    """First-pass labels in, improved labels out, plus a small report. Never raises: on any problem the labels that
    came in are returned."""
    from .segment import order_teeth, edentulous_gaps, number_by_type
    rep = dict(refined=False, scanner_map=False)
    quiet = lambda *a, **k: None   # noqa
    try:
        info = order_teeth(mesh, labels, aux)[0]
        _, _, info = edentulous_gaps(mesh, labels, info, log=quiet)
        info, _ = number_by_type(mesh, labels, info, "lower" if str(arch).startswith("lower") else "upper", log=quiet)
        new, _ = refine_gumline(mesh, labels, info, A, aux, p_tooth, arch)
        new, back = keep_real_teeth(mesh, labels, new, A, p_tooth, log=log)
        if back:
            rep["teeth_put_back"] = len(back)
        n0, n1 = int((labels > 0).sum()), int((new > 0).sum())
        if len(np.unique(new[new > 0])) >= max(1, len(np.unique(labels[labels > 0])) - 2) and n1 > 0.6 * n0:
            rep.update(refined=True, tooth_points_before=n0, tooth_points_after=n1)
            labels = new
            log(f"gum line refined along the sulcus ({n0 - n1:+d} points left the teeth)" if n1 <= n0 else f"gum line refined along the sulcus ({n1 - n0} points joined the teeth)")
        else:
            log("gum-line refinement changed too much - first-pass detection kept")
    except Exception as ex:  # noqa
        log(f"gum-line refinement skipped: {ex}")
    if use_scanner and raw_vertices is not None and len(raw_vertices) == len(labels):
        try:
            if not same_points(mesh, raw_vertices):
                raise ValueError("the mesh is no longer the scan point for point")
            sm = scanner_tooth_mask(raw_vertices, storage=storage, log=log, wait_until=wait_until)
            if sm is not None:
                labels, added = add_scanner_map(mesh, labels, sm, A)
                rep.update(scanner_map=True, scanner_points_added=added)
                log(f"scanner's map added {added} tooth points we had missed")
        except Exception as ex:  # noqa
            log(f"scanner map skipped: {ex}")
    return labels, rep
