"""The gum line by a minimum cut - the standard way to place a border on a surface.

Round every tooth there is a narrow strip of the scan where a point could be tooth or gum. Points well inside a tooth stay
tooth, points well out on the gum stay gum, and the line is put through the strip where cutting the surface is cheapest:
along the bottom of the concave crease where tooth and gum meet, and no longer than it has to be - so it sits in the groove
and comes out smooth instead of wandering up the tooth or out on the gum.

Checked against Titan's own teeth on the same scans (8 arches, automatic, nothing corrected), lip and tongue side of the
teeth: the line within 0.2 mm of Titan's on 84% of its length before, 90% after (typical distance 0.12 -> 0.05 mm, the worst
twentieth 0.40 -> 0.33 mm). The step it takes the place of - gum between the teeth by colour, gum_colour.gum_by_colour -
had left 70%: it stays as the button on the Teeth screen, not as part of the automatic split.

Between two teeth (the papilla) this does not help yet: there the border follows from the side of the tooth, which the scan
does not show - that is the tooth-sides step.

split() then cuts the scan itself along that line: the gum the setup shows is the scan up to the line, point for point, and
the line is one even curve instead of the saw-tooth edge of whole triangles.

(12/08/2026: brought over from Virtual Tech - vtech/engine/gum_cut.py - unchanged, so the two apps split a scan the same way.)"""
import numpy as np
import scipy.sparse as sp
from scipy.sparse.csgraph import dijkstra, maximum_flow, breadth_first_order

VERSION = 1       # raise when the line comes out differently: cases split before are split again (polish_teeth.py)
IN = 0.6          # mm into the tooth from the line as it stands: this far the line may move up the tooth in one pass
OUT = 0.8         # mm out on the gum: this far it may move down
CREASE = 0.35     # 1/mm: a crease this sharp is cut at half the price of flat surface (sharper: cheaper still)
PASSES = 2        # the strip is laid round the new line and cut once more
KEEP = 0.5        # of a tooth's own depth: a small tooth keeps its middle whatever the strip's width - it cannot vanish
LOSS, GAIN = 0.6, 1.6   # a tooth left with less than LOSS or more than GAIN of its points keeps its old border


def mesh_edges(V, F):
    """-> (edges n x 2, their lengths, for each edge the width of surface it stands for: a cut along the edge's dual is
    this long)"""
    E = np.sort(np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]], axis=1)
    A = 0.5 * np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1); Af = np.r_[A, A, A]
    key = E[:, 0].astype(np.int64) * len(V) + E[:, 1]; u, inv = np.unique(key, return_inverse=True)
    e = np.c_[u // len(V), u % len(V)].astype(np.int64); L = np.linalg.norm(V[e[:, 0]] - V[e[:, 1]], axis=1)
    dual = np.bincount(inv, weights=2 * Af / 3, minlength=len(u)) / np.maximum(L, 1e-9)
    return e, L, dual


def cut(V, F, labels, Hs, d_in=IN, d_out=OUT, crease=CREASE, edges=None):
    """one pass. labels: 0 gum, > 0 the tooth; Hs: curvature, concave positive (as in the case's res file).
    -> (labels, report)"""
    lab = np.asarray(labels); n = len(V); tooth = lab > 0; e, L, dual = edges or mesh_edges(V, F); a, b = e[:, 0], e[:, 1]
    cross = tooth[a] != tooth[b]; bv = np.unique(e[cross])
    if len(bv) < 10:
        return lab.copy(), dict(moved=0, note="no gum line")
    G = sp.coo_matrix((np.r_[L, L], (np.r_[a, b], np.r_[b, a])), shape=(n, n)).tocsr()
    d = dijkstra(G, directed=False, indices=bv, min_only=True, limit=max(d_in, d_out) + 0.5)
    # a small tooth keeps its middle: the strip reaches no deeper than KEEP of the tooth's own depth
    depth = np.zeros(int(lab.max()) + 1); fin = tooth & np.isfinite(d); np.maximum.at(depth, lab[fin], d[fin])
    deep_all = np.zeros(int(lab.max()) + 1, bool); deep_all[np.unique(lab[tooth & ~np.isfinite(d)])] = True   # has points beyond the search: a big tooth
    reach = np.where(deep_all[lab], d_in, np.minimum(d_in, KEEP * depth[lab]))
    band = (tooth & (d < reach)) | (~tooth & (d < d_out)); idx = np.where(band)[0]
    if len(idx) < 10:
        return lab.copy(), dict(moved=0, note="no strip to cut")
    pos = -np.ones(n, np.int64); pos[idx] = np.arange(len(idx)); s, t = len(idx), len(idx) + 1
    h = 0.5 * (Hs[a] + Hs[b]); price = 1.0 / (1.0 + (np.clip(h, 0, None) / crease) ** 2); cap = (dual * price * 1000).astype(np.int64) + 1
    ba, bb = band[a], band[b]; rows, cols, caps = [], [], []
    k = ba & bb; rows += [pos[a[k]], pos[b[k]]]; cols += [pos[b[k]], pos[a[k]]]; caps += [cap[k], cap[k]]
    for x, y, bx, by in ((a, b, ba, bb), (b, a, bb, ba)):          # one end in the strip, the other decided: tied to tooth (source) or gum (sink)
        k = bx & ~by; src = tooth[y[k]]; i = pos[x[k]]
        rows += [np.full(int(src.sum()), s), i[~src]]; cols += [i[src], np.full(int((~src).sum()), t)]; caps += [cap[k][src], cap[k][~src]]
    C = sp.coo_matrix((np.concatenate(caps), (np.concatenate(rows), np.concatenate(cols))), shape=(len(idx) + 2, len(idx) + 2)).tocsr()
    C.sum_duplicates(); C = C.astype(np.int32)
    res = maximum_flow(C, s, t); R = (C - res.flow).tocsr(); R.data = np.maximum(R.data, 0); R.eliminate_zeros()
    side = np.zeros(len(idx) + 2, bool); side[breadth_first_order(R, s, directed=True, return_predecessors=False)] = True
    newT = tooth.copy(); newT[idx] = side[:len(idx)]
    out = np.where(newT, lab, 0).astype(lab.dtype); todo = newT & (out == 0)          # a point new to the teeth joins the tooth it touches
    for _ in range(60):
        if not todo.any(): break
        for x, y in ((a, b), (b, a)):
            k = todo[x] & (out[y] > 0); out[x[k]] = out[y[k]]
        todo = newT & (out == 0)
    return out, dict(strip=int(len(idx)), to_tooth=int((newT & ~tooth).sum()), to_gum=int((~newT & tooth).sum()))


def gum_line(V, F, labels, Hs, passes=PASSES, log=print):
    """the gum line of every tooth put in the crease. -> (labels, report)"""
    V = np.asarray(V, float); F = np.asarray(F); old = np.asarray(labels).copy(); Hs = np.asarray(Hs, float); lab = old; E = mesh_edges(V, F)
    for _ in range(passes):
        lab, rep = cut(V, F, lab, Hs, edges=E)
        if rep.get("note"): break
    kept = []
    for t in np.unique(old[old > 0]):                                   # a tooth that came out very different keeps its old border
        was, now = int((old == t).sum()), int((lab == t).sum())
        if now < LOSS * was or now > GAIN * was:
            took = (lab == t) & (old != t); lab[took] = old[took]; lab[old == t] = t; kept.append(int(t))
    A = np.bincount(F.ravel(), weights=np.repeat(0.5 * np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1) / 3, 3), minlength=len(V))
    rep = dict(to_gum=round(float(A[(old > 0) & (lab == 0)].sum()), 1), to_tooth=round(float(A[(old == 0) & (lab > 0)].sum()), 1), kept=kept)
    log(f"gum line in the crease: {rep['to_gum']} mm2 of gum rim left the teeth, {rep['to_tooth']} mm2 of tooth neck joined them" + (f"; teeth {kept} kept their border (the cut changed them too much)" if kept else ""))
    return lab, rep


SLIDE = (0.25, 0.75)   # along its own triangle edge (0 at the tooth point, 1 at the gum point) a point of the line may sit in this range
SLIDE_PASSES = 10      # passes of pulling each point of the line towards the middle of its two neighbours on the line


EVEN_PASSES = 15       # passes of evening the finished line along itself
EVEN_MAX = 0.06        # mm: the furthest that moves a point of the line


def split(V, F, labels, slide=SLIDE, passes=SLIDE_PASSES, even_passes=EVEN_PASSES, even_max=EVEN_MAX):
    """The scan cut along the gum line - nothing taken away, nothing moved.

    The labels put the line somewhere inside one row of triangles (each has tooth points and gum points). The line is drawn
    through that row as one even curve: a point on every crossed edge, started at the middle and slid along its own edge
    towards the middle of its two neighbours on the line (so the saw-tooth of the triangle row goes, and no point of the
    scan changes side). Every crossed triangle is then cut in two along it.

    -> dict: V the scan's points followed by the new points on the line; Ft the faces on the tooth side, Fg the faces on
    the gum side (both index V; the line's points are shared by the two); line the indices (into V) of the line's points,
    tooth the label of the tooth each belongs to, seg the line as pairs of those indices."""
    V = np.asarray(V, float); F = np.asarray(F, np.int64); lab = np.asarray(labels); tooth = lab > 0; n = len(V)
    st = tooth[F]; cnt = st.sum(1); cross = (cnt == 1) | (cnt == 2); Fs = F[cross]
    if not len(Fs):
        return dict(V=V, Ft=F[cnt == 3], Fg=F[cnt == 0], line=np.zeros(0, np.int64), tooth=np.zeros(0, lab.dtype), seg=np.zeros((0, 2), np.int64))
    ss = tooth[Fs]; one = ss.sum(1) == 1                                # one tooth point (and two gum points), or the other way round
    lone = np.where(one[:, None], ss, ~ss).argmax(1); r = np.arange(len(Fs)); a, b, c = Fs[r, lone], Fs[r, (lone + 1) % 3], Fs[r, (lone + 2) % 3]
    key = lambda x, y: np.where(tooth[x], x, y) * n + np.where(tooth[x], y, x)        # an edge, its tooth point first
    kab, kac = key(a, b), key(a, c); ku, inv = np.unique(np.r_[kab, kac], return_inverse=True); iab, iac = inv[:len(Fs)], inv[len(Fs):]
    T, G = ku // n, ku % n; m = len(ku); D = V[G] - V[T]; L2 = np.maximum((D * D).sum(1), 1e-12); t = np.full(m, 0.5)
    A = sp.coo_matrix((np.ones(2 * len(Fs)), (np.r_[iab, iac], np.r_[iac, iab])), shape=(m, m)).tocsr(); deg = np.asarray(A.sum(1)).ravel(); ok = deg == 2
    for _ in range(passes):
        P = V[T] + t[:, None] * D; M = (A @ P) / np.maximum(deg, 1)[:, None]
        t = np.where(ok, 0.5 * t + 0.5 * np.clip(((M - V[T]) * D).sum(1) / L2, slide[0], slide[1]), t)
    P = V[T] + t[:, None] * D
    # ... and then evened along itself, free of the triangle edges: what is left of the saw-tooth (each point could only
    # slide along its own edge) goes. Evening that does not shrink (Taubin's), so the line's own shape - the scallop round
    # each tooth, the tips of the papillae - stays; no point moves more than EVEN_MAX from where the scan put it
    if even_passes and even_max > 0:
        P0 = P.copy()
        for i in range(2 * even_passes):
            d = (A @ P) / np.maximum(deg, 1)[:, None] - P; P = np.where(ok[:, None], P + (0.5 if i % 2 == 0 else -0.53) * d, P)
        d = P - P0; l = np.linalg.norm(d, axis=1); P = P0 + d * np.minimum(1.0, even_max / np.maximum(l, 1e-12))[:, None]
    V2 = np.vstack([V, P]); pab, pac = n + iab, n + iac
    tri = np.c_[a, pab, pac]                                            # the lone point's corner
    # the other part is four-sided (pab, b, c, pac): cut across its shorter diagonal
    d1 = np.linalg.norm(V2[pab] - V[c], axis=1) <= np.linalg.norm(V[b] - V2[pac], axis=1)
    q1 = np.where(d1[:, None], np.c_[pab, b, c], np.c_[pab, b, pac]); q2 = np.where(d1[:, None], np.c_[pab, c, pac], np.c_[b, c, pac])
    # (a point of the line moved off its edge can turn a thin triangle over: any that did is put back on its edge)
    if even_passes and even_max > 0:
        for _ in range(3):
            new3 = np.vstack([tri, q1, q2]); old_n = np.cross(V[b] - V[a], V[c] - V[a]); old_n = np.vstack([old_n, old_n, old_n])
            nn = np.cross(V2[new3[:, 1]] - V2[new3[:, 0]], V2[new3[:, 2]] - V2[new3[:, 0]]); bad = (nn * old_n).sum(1) <= 0
            if not bad.any(): break
            back = np.unique(new3[bad]); back = back[back >= n]; V2[back] = V[T[back - n]] + t[back - n, None] * D[back - n]
    lone_tooth = tooth[a]
    Ft = np.vstack([F[cnt == 3], tri[lone_tooth], q1[~lone_tooth], q2[~lone_tooth]]); Fg = np.vstack([F[cnt == 0], tri[~lone_tooth], q1[lone_tooth], q2[lone_tooth]])
    return dict(V=V2, Ft=Ft, Fg=Fg, line=n + np.arange(m), tooth=lab[T], seg=np.c_[pab, pac])
