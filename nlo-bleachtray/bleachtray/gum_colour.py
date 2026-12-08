"""The gum line by colour. A colour scan (PLY) shows gum and tooth in clearly different colours; the first split paints a
rim of gum as tooth around the back teeth, most of all on the papilla between two bicuspids (the doctor: "that is gum tissue
that counted as tooth"). Here every tooth-painted point that is gum-coloured AND joined to the gum goes back to the gum, so
the painted gum line sits where the colour changes.

Kept safe: the cut-off is this scan's own (half way between its gum colour and its tooth colour, each measured away from the
gum line); nothing further than REACH mm from the painted gum line changes; a scan without colour is left as it is.

(12/08/2026: brought over from Virtual Tech - vtech/engine/gum_colour.py - unchanged, so the two apps split a scan the same way.)"""
import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

REACH = 2.5       # mm from the painted gum line
MIN_SPLIT = 0.05  # gum and tooth must differ at least this much in pinkness for the colour to be trusted
BETWEEN = 2.2     # mm from the next tooth: the zone between two teeth
LOOSE = 40        # a piece of tooth left with fewer points than this goes to the gum too


def pink_of(rgb):
    """how pink each point is: (red - green) / brightness"""
    c = np.asarray(rgb, float)[:, :3]; return (c[:, 0] - c[:, 1]) / (c.sum(1) + 1e-6)


def _adj(n, F):
    i = np.r_[F[:, 0], F[:, 1], F[:, 2], F[:, 1], F[:, 2], F[:, 0]]; j = np.r_[F[:, 1], F[:, 2], F[:, 0], F[:, 0], F[:, 1], F[:, 2]]
    A = coo_matrix((np.ones(len(i)), (i, j)), shape=(n, n)).tocsr(); A.data[:] = 1; return A


def gum_by_colour(V, F, labels, pink, log=print):
    """-> (labels, report). labels: 0 gum, >0 tooth"""
    L = np.asarray(labels).copy(); n = len(V); A = _adj(n, np.asarray(F)); deg = np.maximum(np.asarray(A.sum(1)).ravel(), 1)
    E = np.c_[A.nonzero()]; cross = (L[E[:, 0]] > 0) != (L[E[:, 1]] > 0)
    if not cross.any(): return L, dict(moved=0, note="no gum line")
    bg = np.unique(E[cross]); d = cKDTree(V[bg]).query(V)[0]
    mt, mg = (L > 0) & (d > 2.5), (L == 0) & (d > 1.0)
    if mt.sum() < 200 or mg.sum() < 200: return L, dict(moved=0, note="too little to measure the colours")
    tooth_c, gum_c = float(np.median(pink[mt])), float(np.median(pink[mg]))
    if gum_c - tooth_c < MIN_SPLIT:
        return L, dict(moved=0, note=f"gum and tooth colours too alike ({gum_c:.3f} / {tooth_c:.3f}) - left as painted")
    thr = tooth_c + 0.5 * (gum_c - tooth_c); ps = np.asarray(pink, float).copy()
    for _ in range(2): ps = 0.5 * ps + 0.5 * (A @ ps) / deg                      # speckle averaged out
    # only between the teeth. Along the cheek and tongue sides the painted line already sits in the gum crease (checked on
    # five arches: 96% of it), and there the neck of the tooth itself looks pinkish - by colour alone the line climbed
    # 0.2-1.9 mm up the tooth. Between two teeth there is no crease to follow, and that is where gum was painted as tooth
    near = np.full(n, np.inf)
    for t in np.unique(L[L > 0]):
        o = (L > 0) & (L != t); me = L == t
        if o.any() and me.any(): near[me] = cKDTree(V[o]).query(V[me])[0]
    cand = (L > 0) & (ps > thr) & (d < REACH) & (near < BETWEEN)
    # joined to the gum through gum-coloured points only
    sub = cand | (L == 0); idx = np.where(sub)[0]; nc, comp = connected_components(A[idx][:, idx], directed=False)
    gum_comp = np.zeros(nc, bool); gum_comp[np.unique(comp[L[idx] == 0])] = True; moved = np.zeros(n, bool); moved[idx[gum_comp[comp] & cand[idx]]] = True
    L[moved] = 0; loose = 0
    for t in np.unique(L[L > 0]):                                                # scraps of a tooth cut off by it
        ii = np.where(L == t)[0]; k, c2 = connected_components(A[ii][:, ii], directed=False)
        if k > 1:
            big = np.bincount(c2).argmax(); small = ii[(c2 != big) & (np.bincount(c2)[c2] < LOOSE)]; L[small] = 0; loose += len(small)
    rep = dict(moved=int(moved.sum()), loose=int(loose), tooth_colour=round(tooth_c, 3), gum_colour=round(gum_c, 3), cut=round(thr, 3))
    log(f"gum line by colour: {rep['moved']} gum-coloured points left the teeth (tooth {tooth_c:.3f}, gum {gum_c:.3f}, cut {thr:.3f})")
    return L, rep


GROW_REACH = 3.5  # mm from the painted gum line: how far a tooth may grow down its own neck
GROW_CUT = 0.40   # of the way from tooth colour to gum colour: only clearly tooth-coloured points join a tooth


def tooth_by_colour(V, F, labels, pink, log=print):
    """the other way round: tooth painted as gum. Where the gum has receded the neck and root surface show, and the first
    split - which follows the gum crease - leaves them to the gum (the doctor's own scan: "a lot of the tooth structure was
    not recognized as tooth"). Gum-painted points that are clearly tooth-coloured and joined to a tooth through such points
    join that tooth, up to GROW_REACH mm from the painted gum line. -> (labels, report)"""
    L = np.asarray(labels).copy(); n = len(V); A = _adj(n, np.asarray(F)); deg = np.maximum(np.asarray(A.sum(1)).ravel(), 1)
    E = np.c_[A.nonzero()]; cross = (L[E[:, 0]] > 0) != (L[E[:, 1]] > 0)
    if not cross.any(): return L, dict(added=0, note="no gum line")
    bg = np.unique(E[cross]); d = cKDTree(V[bg]).query(V)[0]
    mt, mg = (L > 0) & (d > 2.5), (L == 0) & (d > 1.0)
    if mt.sum() < 200 or mg.sum() < 200: return L, dict(added=0, note="too little to measure the colours")
    tooth_c, gum_c = float(np.median(pink[mt])), float(np.median(pink[mg]))
    if gum_c - tooth_c < MIN_SPLIT: return L, dict(added=0, note="gum and tooth colours too alike - left as painted")
    thr = tooth_c + GROW_CUT * (gum_c - tooth_c); ps = np.asarray(pink, float).copy()
    for _ in range(3): ps = 0.5 * ps + 0.5 * (A @ ps) / deg
    cand = (L == 0) & (ps < thr) & (d < GROW_REACH)
    sub = cand | (L > 0); idx = np.where(sub)[0]; nc, comp = connected_components(A[idx][:, idx], directed=False)
    tooth_comp = np.zeros(nc, bool); tooth_comp[np.unique(comp[L[idx] > 0])] = True; add = np.zeros(n, bool); add[idx[tooth_comp[comp] & cand[idx]]] = True
    if add.any():
        tv = np.where(L > 0)[0]; L[add] = L[tv[cKDTree(V[tv]).query(V[add])[1]]]
    rep = dict(added=int(add.sum()), tooth_colour=round(tooth_c, 3), gum_colour=round(gum_c, 3), cut=round(thr, 3))
    log(f"teeth by colour: {rep['added']} tooth-coloured points next to the teeth joined them (exposed necks and roots)")
    return L, rep


def both(V, F, labels, pink, log=print):
    """the gum line put right by colour, both ways: exposed tooth joins the teeth, gum between the teeth leaves them"""
    L, r1 = tooth_by_colour(V, F, labels, pink, log); L, r2 = gum_by_colour(V, F, L, pink, log)
    rep = dict(r2); rep["added"] = r1.get("added", 0)
    if r1.get("note") and not rep.get("note"): rep["note"] = r1["note"]
    return L, rep
