"""The teeth split again from the doctor's spheres - Titan's "pick the teeth" step. The Teeth screen puts a sphere on every
tooth the program found; he adds one on a tooth that shares a colour with its neighbour, takes one away (one tooth in two
colours, or a sphere on something that is not a tooth), or moves one, and the scan's tooth points round the spheres he
changed are shared out again so there is exactly one tooth per sphere:

- the teeth round a changed sphere (one added, moved, taken away, or sitting on a colour that is not its own or that has
  another sphere on it) are worked out again from their spheres together with their neighbours': each tooth grows from its
  sphere over its own surface and the teeth meet on the groove between them - the interproximal classifier and the concave
  crease, the signs the program's own split goes by - wherever that groove runs (a crowded tooth overlapping its neighbour
  included);
- every other tooth keeps its edges exactly as they are (so a split put right by hand stays put right);
- a colour left without a sphere goes to the teeth round it (they grow into it from where they touch it, highest points
  first, so they meet where it dips between them); one that touches no tooth was not a tooth - it goes back to gum;
- the gum line is kept: only the points that are tooth now are shared out.

    split(V, F, labels, seeds, arch) -> labels, report

`seeds`: [(scan point index, label[, touched])] - the label the sphere's tooth is to have (its own, or a new one for a new
tooth); touched: he placed or moved that sphere himself. full=True works out every tooth again from the spheres."""
import heapq, os, sys
import numpy as np

GROOVE_H = 0.25   # the concave crease's weight in the groove (per mm^-1 of mean curvature) next to the classifier's 0-1
BETA = 8.0        # how much harder a step across a groove is than one over a tooth's own surface: exp(-BETA * groove)
SEED_R = 0.8      # mm round a sphere he placed that is its tooth for sure (where the surface shows no groove)
BASIN = 0.3       # below this the surface is a tooth's own, between the grooves
RIDGE = 0.5       # from this the surface is a groove between teeth (where the Teeth screen keeps its spheres away from)

# (12/08/2026: brought over from Virtual Tech - vtech/engine/seed_split.py - as it stands there; only the imports are the
# package's own. Tray Maker uses claim(): a dot put on a tooth the program left as gum finds that tooth.)


def groove_field(V, F, cache=None):
    """per scan point, how much it looks like the groove between two teeth: the interproximal classifier (0-1) and the
    concave crease (mean curvature, positive = concave, GROOVE_H per mm^-1). The scan never changes, so it is kept in
    `cache` (a .npz path) once worked out (3 s)."""
    V = np.asarray(V, float); F = np.asarray(F)
    key = np.array([len(V), len(F), float(np.round(V.sum(), 3)), GROOVE_H, 2.0])
    if cache:
        try:
            z = np.load(cache)
            if np.allclose(z["key"], key):
                return z["g"].astype(float)
        except Exception:
            pass
    import trimesh
    from .features import compute_features
    from .segment import predict_tooth_prob, load_models
    from .mesh_utils import smooth_field
    mesh = trimesh.Trimesh(V, F, process=False)
    feats = compute_features(mesh, return_aux=True)
    _, pip, aux = predict_tooth_prob(mesh, load_models(), feats=feats); A = aux["A"]
    g = smooth_field(A, pip, 1) + GROOVE_H * np.clip(smooth_field(A, aux["Hs"], 2), 0, 2.0)
    if cache:
        try:
            np.savez_compressed(cache, g=g.astype(np.float32), key=key)
        except Exception:
            pass
    return g


CLAIM_R = 9.0      # mm: a tooth found from a sphere reaches no further than this from the sphere
CLAIM_STOP = 0.5   # the groove (the crease at the gum line, the dip between two teeth) the tooth does not grow across
CLAIM_LOW = 4.0    # mm above the gum line within which a groove stops the tooth
CLAIM_DROP = 9.0   # mm below the sphere at most, when no tooth near by gives the height of the gum line


def claim(V, F, labels, v, groove):
    """the scan points of a tooth the program left as gum, from a sphere put on it: the surface round the sphere, grown
    over the tooth's own surface and stopped by the crease at the gum line, by the groove to the next tooth, by the
    teeth already there, and no lower than the gum line of the teeth near by. -> point indices (empty if nothing found)"""
    import scipy.sparse as sp
    from scipy.sparse.csgraph import dijkstra
    V = np.asarray(V, float); Fi = np.asarray(F, np.int64); n = len(V)
    near = np.flatnonzero(np.linalg.norm(V - V[v], axis=1) < CLAIM_R)
    if len(near) < 30: return np.zeros(0, np.int64)
    z = V[:, 2]; top = np.sign(np.median(z[labels > 0]) - np.median(z[labels <= 0])) if (labels > 0).any() else 1.0     # which way the crowns point
    # the gum line near by: the lowest tooth points of the teeth within 14 mm
    lt = np.flatnonzero((labels > 0) & (np.linalg.norm(V - V[v], axis=1) < 14.0))
    if len(lt) > 50: floor = float(np.percentile(top * z[lt], 8))
    else: floor = float(top * z[v]) - CLAIM_DROP
    ok = np.zeros(n, bool); ok[near] = True
    # (well above the gum line a groove is the tooth's own - a molar's fissures, the hollow behind an incisor - and is
    # crossed; within CLAIM_LOW of the gum line it is the crease where the gum begins, and is not)
    ok &= (labels <= 0) & ((groove < CLAIM_STOP) | (top * z > floor + CLAIM_LOW)) & (top * z > floor); ok[v] = True
    e = np.r_[Fi[:, [0, 1]], Fi[:, [1, 2]], Fi[:, [2, 0]]]; e = e[ok[e[:, 0]] & ok[e[:, 1]]]
    if not len(e): return np.zeros(0, np.int64)
    w = np.linalg.norm(V[e[:, 0]] - V[e[:, 1]], axis=1) * np.exp(1.0 * 0.5 * (groove[e[:, 0]] + groove[e[:, 1]]).clip(0))
    G = sp.csr_matrix((np.r_[w, w], (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(n, n))
    d = dijkstra(G, indices=v, limit=CLAIM_R * 4)          # (everything joined to the sphere inside those limits)
    return np.flatnonzero(np.isfinite(d))


def split(V, F, labels, seeds, arch, log=None, full=False, cache=None):
    from .segment import footprint_halfwidth, arch_curve, one_piece_per_tooth
    say = log or (lambda *a, **k: None)
    V = np.asarray(V, float); labels = np.asarray(labels, np.int64).copy(); n = len(V)
    # a sphere he put on a tooth the program left as gum (the doctor, 11/18/2026: "the whole purpose of putting the spheres
    # is to make sure that teeth are being detected"): that tooth is found first - see claim() - and then shared out with
    # its neighbours like any other
    claimed = 0
    gum_seeds = [q for q in seeds if 0 <= int(q[0]) < n and labels[int(q[0])] <= 0 and int(q[1]) > 0]
    if gum_seeds:
        gf = groove_field(V, F, cache)
        for q in gum_seeds:
            got = claim(V, F, labels, int(q[0]), gf)
            if len(got) >= 30: labels[got] = int(q[1]); claimed += 1
        say(f"spheres on gum: {claimed} of {len(gum_seeds)} found a tooth there")
    mask = labels > 0; idx = np.flatnonzero(mask)
    if len(idx) < 200:
        return labels, dict(note="too few tooth points")
    loc = -np.ones(n, np.int64); loc[idx] = np.arange(len(idx))
    L0 = labels[idx]; z = V[idx, 2]

    # the spheres on tooth points (one still on gum found no tooth there)
    S = []
    for q in seeds:
        v, l = int(q[0]), int(q[1]); t = bool(q[2]) if len(q) > 2 else False
        if 0 <= v < n and mask[v] and l > 0:
            S.append((v, l, t))
    gone = len(seeds) - len(S)
    if not S:
        return labels, dict(note="no sphere on a tooth")

    import scipy.sparse as sp
    Fi = np.asarray(F, np.int64)
    r = np.r_[Fi[:, 0], Fi[:, 1], Fi[:, 2], Fi[:, 1], Fi[:, 2], Fi[:, 0]]; c = np.r_[Fi[:, 1], Fi[:, 2], Fi[:, 0], Fi[:, 0], Fi[:, 1], Fi[:, 2]]
    G = sp.csr_matrix((np.ones(len(r), np.float32), (r, c)), shape=(n, n)); G.data[:] = 1.0
    sub = G[idx][:, idx].tocsr(); indptr, indices = sub.indptr, sub.indices

    # the spheres in order along the arch, and which colours touch which
    xy = V[idx, :2]; curve = arch_curve(xy, weight=footprint_halfwidth(xy)); s = curve.coordinate(xy)
    S.sort(key=lambda q: s[loc[q[0]]])
    rows = np.repeat(np.arange(len(idx)), np.diff(indptr)); cols = np.asarray(indices)
    d = L0[rows] != L0[cols]
    touch = set(zip(L0[rows[d]].tolist(), L0[cols[d]].tolist()))
    on = {}
    for v, l, t in S:
        on.setdefault(int(labels[v]), []).append(l)
    colours = set(np.unique(L0).tolist())
    orphans = colours - set(on)

    # which teeth are worked out again: the two either side of a changed sphere - one he placed or moved, one on a colour
    # that is not its own (a new tooth, or moved onto another tooth) - and, between two neighbouring spheres on their own
    # colours, those two when the colours do not meet (a colour between them lost its sphere); a colour with two spheres
    # is caught by the new one, which is never on its own colour
    def own(q):
        v, l, t = q
        return int(labels[v]) == l and not t
    if full:
        region_cols = set(colours)
    else:
        region_cols = set(orphans)
        for q in S:
            if not own(q):
                region_cols.add(int(labels[q[0]]))
        for a, b in zip(S[:-1], S[1:]):
            ca, cb = int(labels[a[0]]), int(labels[b[0]])
            if not (own(a) and own(b) and ca != cb and (ca, cb) in touch):
                region_cols |= {ca, cb}
    region = np.isin(L0, list(region_cols))
    Sr = [q for q in S if region[loc[q[0]]]]
    if not region.any():
        rep = dict(spheres=len(S), on_gum=gone, changed=0, kept=len(colours), loose=0, teeth=len(colours))
        say(f"spheres {len(S)}: every sphere has its own tooth - nothing to work out again")
        return labels, rep

    # the groove between two teeth, per point
    groove = groove_field(V, F, cache)[idx]

    def walk(lab, reg):
        """random-walker labels for the unlabelled points of `reg` from its labelled ones (each connected piece of the
        region on its own; a piece with no labelled point is left for the flood)"""
        from scipy.sparse import csr_matrix, diags
        from scipy.sparse.csgraph import connected_components
        from scipy.sparse.linalg import splu
        e = reg[rows] & reg[cols]
        ri, ci = rows[e], cols[e]
        w = np.exp(-BETA * 0.5 * (groove[ri] + groove[ci])) + 1e-9
        nr = len(idx)
        W = csr_matrix((w, (ri, ci)), shape=(nr, nr))
        ncomp, comp = connected_components(W, directed=False)
        seeded = lab > 0
        for k in range(ncomp):
            m = (comp == k) & reg
            if not m.any():
                continue
            sv = np.flatnonzero(m & seeded); uv = np.flatnonzero(m & ~seeded)
            if not len(uv) or not len(sv):
                continue
            ks = np.unique(lab[sv])
            if len(ks) == 1:
                lab[uv] = ks[0]; continue
            Wm = W[uv][:, uv]; deg = np.asarray(W[uv].sum(1)).ravel()
            Luu = (diags(deg) - Wm).tocsc()
            B = W[uv][:, sv]                                  # -L_us
            M = (lab[sv][:, None] == ks[None, :]).astype(float)
            X = splu(Luu).solve(np.asarray((B @ M)))
            lab[uv] = ks[np.argmax(X, axis=1)]
        return lab

    out = L0.copy(); out[region] = 0
    # where each sphere's tooth starts: its point (stepping off a groove to the lower side if it sits on one) and the
    # surface round it up to SEED_R where it shows no groove. The Teeth screen puts the program's spheres where a tooth's
    # surface is furthest from any groove and from the colour's edge, so a colour that runs over two teeth has its sphere
    # on the bigger of the two, not on the groove between them.
    low = region & (groove < BASIN)

    def step_off(i):
        for _ in range(60):
            if low[i]:
                return i
            nb = [j for j in indices[indptr[i]:indptr[i + 1]] if region[j]]
            if not nb:
                return i
            j = min(nb, key=lambda j: groove[j])
            if groove[j] >= groove[i]:
                return i
            i = j
        return i
    P = V[idx]
    for v, l, t in Sr:
        i0 = step_off(loc[v]); out[i0] = l; stack = [i0]
        while stack:
            i = stack.pop()
            for j in indices[indptr[i]:indptr[i + 1]]:
                if out[j] == 0 and low[j] and np.linalg.norm(P[j] - P[i0]) <= SEED_R:
                    out[j] = l; stack.append(j)
    # the rest of the region: each point goes to the sphere a random walk from it is most likely to reach first, stepping
    # easily over a tooth's own surface and hardly ever across a groove (Grady's random walker). The teeth meet on the
    # grooves between them, and a weak spot in a groove (where two incisors touch at their edges) lets little through: a
    # tooth is reached by its own sphere over its whole surface, not by its neighbour's through a narrow gap
    out = walk(out, region)

    def flood(lab, allowed=None):
        """the unlabelled points grow from the labelled ones, highest first (the program's own flood)"""
        hp = [(-z[i], i) for i in np.flatnonzero(lab > 0)]; heapq.heapify(hp)
        while hp:
            _, i = heapq.heappop(hp); li = lab[i]
            for j in indices[indptr[i]:indptr[i + 1]]:
                if lab[j] == 0 and (allowed is None or allowed[j]):
                    lab[j] = li; heapq.heappush(hp, (-z[j], j))
        return lab
    # a part of the region no sphere reached (a colour without a sphere): the teeth round it grow into it
    left = region & (out == 0)
    if left.any():
        out = flood(out, region)
        say(f"  {int(left.sum())} points without a sphere of their own given to the teeth round them")
    # every tooth in one piece; a loose bit goes to the tooth it touches. Teeth outside the region keep their edges.
    out, loose = one_piece_per_tooth(out, indptr, indices, flood)
    out[~region] = L0[~region]
    new = labels.copy(); new[idx] = out                # a colour that touched no tooth and had no sphere: gum again
    after = set(np.unique(out[out > 0]).tolist())
    rep = dict(spheres=len(S), on_gum=gone, changed=len(region_cols), kept=len(colours - region_cols), loose=int(loose),
               teeth=len(after))
    say(f"spheres {len(S)} ({gone} on gum left out): {rep['kept']} teeth kept as they were, {len(region_cols)} worked out again; {len(after)} teeth")
    return new, rep
