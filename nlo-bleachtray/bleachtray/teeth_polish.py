"""Clean tooth edges after the teeth are split (and after the doctor repaints them).

The split can run a little past the gum line: a thin strip of the gum's own rim (the gingival margin) stays on the tooth,
which then shows as a lip round the tooth where it meets the gum - most of all where the scanner's own tooth map added
points along the margin. Here every tooth's border with the gum is moved onto the bottom of the crease where tooth meets
gum (the sulcus), and the teeth are tidied:

1. along each tooth's border with the gum (1.2 mm into the tooth, 1.0 mm out into the gum) a smooth field runs from the
   tooth (1) to the gum (0); the resistance of the surface is highest along the bottom of the crease, so the field drops
   there, and the border is put where it crosses one half. Where there is no crease the border stays about where it was.
   A tooth only gives up its rim here - it never takes gum. Borders between two teeth are not touched.
2. a tooth keeps only its own piece (loose bits of it lying on the gum go to the gum);
3. small spots of gum inside a tooth (under 3 mm2, all round by that tooth) go to the tooth.

polish(V, F, labels, Hs) -> (new labels, report). Labels are per scan point, 0 = gum.

scanner_fill(V, F, labels, scanner_mask) - the scanner's own tooth map (AS Connect) used only where it fills a gap the
split left inside or between teeth (a spot it missed on a crown, a contact): a patch it marks as tooth that lies along the
gum line is the gum's own rim, and is left to the gum. (Adding those patches was what put the lip on many teeth.)


(12/08/2026: brought over from Virtual Tech - vtech/engine/teeth_polish.py - unchanged, so the two apps split a scan the same way.)"""
import numpy as np
import scipy.sparse as sp
import scipy.sparse.csgraph as csg
from scipy.sparse.linalg import spsolve

VERSION = 1
IN_MM, OUT_MM = 1.2, 1.0          # how far into the tooth / out into the gum the border may move


def _graph(V, F):
    E = np.unique(np.sort(np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]], axis=1), axis=0)
    i, j = E[:, 0], E[:, 1]; L = np.linalg.norm(V[i] - V[j], axis=1); n = len(V)
    return i, j, L, sp.csr_matrix((np.r_[L, L], (np.r_[i, j], np.r_[j, i])), shape=(n, n))


def _areas(V, F):
    a = np.zeros(len(V)); fa = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1) / 2
    for k in range(3):
        np.add.at(a, F[:, k], fa / 3)
    return a


def scanner_fill(V, F, labels, scanner_mask, enclosed=0.65, min_pts=8):
    """see the top of the file. Returns (labels, points added, points left to the gum)"""
    V = np.asarray(V, float); F = np.asarray(F, np.int64); lab = np.asarray(labels).astype(np.int64).copy()
    n = len(V); i, j, L, G = _graph(V, F)
    add = np.asarray(scanner_mask, bool) & (lab == 0)
    if not add.any():
        return lab, 0, 0
    idx = np.where(add)[0]; nc, cl = csg.connected_components(G[idx][:, idx], directed=False)
    comp = -np.ones(n, np.int64); comp[idx] = cl
    # what each patch touches outside itself: teeth or gum
    e1 = (comp[i] >= 0) & (comp[j] != comp[i]); e2 = (comp[j] >= 0) & (comp[i] != comp[j])
    pc = np.r_[comp[i[e1]], comp[j[e2]]]; other = np.r_[lab[j[e1]], lab[i[e2]]]; otherc = np.r_[comp[j[e1]], comp[i[e2]]]
    keep_o = otherc < 0
    pc, other = pc[keep_o], other[keep_o]
    tooth_n = np.bincount(pc, weights=(other > 0).astype(float), minlength=nc); all_n = np.bincount(pc, minlength=nc).astype(float)
    ok = (all_n > 0) & (tooth_n >= enclosed * all_n)              # mostly surrounded by tooth: a gap, not the gum's rim
    good = ok[cl]
    take = idx[good]
    if len(take):
        src = np.where(lab > 0)[0]
        _, _, s_ = csg.dijkstra(G, indices=src, min_only=True, return_predecessors=True, limit=3.0)
        okk = s_[take] >= 0; lab[take[okk]] = lab[s_[take[okk]]]
        n_add = int(okk.sum())
    else:
        n_add = 0
    return lab, n_add, int(len(idx) - n_add)


def polish(V, F, labels, Hs, teeth=None, crease_mid=1.0, crease_k=4.0, crease_res=30.0, hole_mm2=3.0, grow=False):
    """see the top of the file; teeth: the labels that are teeth (default: every label > 0)"""
    V = np.asarray(V, float); F = np.asarray(F, np.int64); lab = np.asarray(labels).astype(np.int64).copy(); Hs = np.asarray(Hs, float)
    n = len(V); i, j, L, G = _graph(V, F); area = _areas(V, F)
    tset = set(int(t) for t in (teeth if teeth is not None else np.unique(lab[lab > 0])))
    tooth = np.isin(lab, list(tset)); gum = lab == 0
    rep = dict(before=float(area[tooth].sum()))
    # ---- 1. the border with the gum onto the bottom of the crease
    tg = (tooth[i] & gum[j]) | (gum[i] & tooth[j])
    bt = np.zeros(n, bool); bt[np.where(tooth[i], i, j)[tg]] = True
    bg = np.zeros(n, bool); bg[np.where(gum[i], i, j)[tg]] = True
    if bt.any():
        din = csg.dijkstra(G, indices=np.where(bg)[0], min_only=True, limit=IN_MM + 0.5)
        dout = csg.dijkstra(G, indices=np.where(bt)[0], min_only=True, limit=OUT_MM + 0.5)
        band = (tooth & (din < IN_MM)) | (gum & (dout < OUT_MM))
        core = tooth & ~band
        for t in tset:                                                # a tooth too small to have a core is left alone
            m = lab == t
            if m.any() and not (core & m).any():
                band &= ~m
        if not core.any():
            band[:] = False
        conc = 0.5 * (Hs[i] + Hs[j])
        c = 1.0 / (L * (1.0 + crease_res / (1.0 + np.exp(-crease_k * (conc - crease_mid)))))
        ok = ~((lab[i] > 0) & (lab[j] > 0) & (lab[i] != lab[j]))         # no flow across a border between two teeth
        W = sp.csr_matrix((np.r_[c[ok], c[ok]], (np.r_[i[ok], j[ok]], np.r_[j[ok], i[ok]])), shape=(n, n))
        deg = np.asarray(W.sum(1)).ravel()
        idx = np.where(band)[0]
        if len(idx):
            Lb = (sp.diags(deg[idx]) - W[idx][:, idx]).tocsc() + sp.identity(len(idx), format="csc") * 1e-9
            phi = np.zeros(n); phi[core] = 1.0
            phi[idx] = spsolve(Lb, np.asarray(W[idx][:, np.where(core)[0]].sum(1)).ravel())
            out_ = band & tooth & (phi <= 0.5)
            in_ = band & gum & (phi > 0.5) & grow                       # (by default a tooth only gives up its rim, never takes gum)
            lab[out_] = 0
            if in_.any():                                             # gum that joins a tooth takes the nearest tooth's label
                src = np.where(np.isin(lab, list(tset)))[0]
                _, _, s_ = csg.dijkstra(G, indices=src, min_only=True, return_predecessors=True, limit=OUT_MM + 0.5)
                ok2 = in_ & (s_ >= 0); lab[ok2] = lab[s_[ok2]]
            rep.update(left=float(area[out_].sum()), joined=float(area[in_].sum()))
    # ---- 2. a tooth keeps its own piece only
    loose = 0.0
    for t in tset:
        m = np.where(lab == t)[0]
        if len(m) < 2:
            continue
        nc, cl = csg.connected_components(G[m][:, m], directed=False)
        if nc > 1:
            sz = np.bincount(cl, weights=area[m]); keep = int(np.argmax(sz)); drop = m[cl != keep]
            loose += float(area[drop].sum()); lab[drop] = 0
    # ---- 3. small spots of gum inside a tooth
    holes = 0.0
    g = np.where(lab == 0)[0]
    if len(g):
        nc, cl = csg.connected_components(G[g][:, g], directed=False)
        sz = np.bincount(cl, weights=area[g])
        small = np.where(sz < hole_mm2)[0]
        if len(small):
            Gc = G.tocoo(); a_, b_ = Gc.row, Gc.col
            comp = -np.ones(n, np.int64); comp[g] = cl
            for k in small:
                vs = g[cl == k]; inside = np.isin(a_, vs); nb = lab[b_[inside]]; nb = nb[comp[b_[inside]] != k]
                if len(nb) and (nb == nb[0]).all() and int(nb[0]) in tset:
                    lab[vs] = nb[0]; holes += float(sz[k])
    rep.update(loose=round(loose, 1), holes=round(holes, 1), after=float(area[np.isin(lab, list(tset))].sum()))
    rep = {k: (round(v, 1) if isinstance(v, float) else v) for k, v in rep.items()}
    return lab, rep
