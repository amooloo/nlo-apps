"""The staff's corrected cases as a test of the tooth split: does every tooth they sent come out as a tooth?

Every case that is sent (or saved as a lesson) keeps its scan and the tooth labels as they left the app under
training/<patient - date>/ (scan_<arch>.ply, labels_<arch>.npz). This runs today's split again on each corrected arch -
the way the app itself would: a Phase I case with the mixed dentition's widths and without the gum-line step, any other
with it - and counts, against the labels the staff sent:

    not found     a tooth of theirs that came out as gum (less than half of it tooth)
    cut short     a tooth of theirs that lost between a fifth and a half
    run together  two of their teeth in one colour
    not a tooth   a colour of ours lying on what they left as gum

with the back teeth (the last two of each side) counted on their own - that is where the 12/08/2026 work was: the
gum-line step took whole last molars and the back third of first molars away. Run it after any change to the split
(segment.py, gumline.py, gum_cut.py, teeth_polish.py, gum_colour.py):

    python tools/test_lessons_teeth.py                 every corrected arch under training/
    python tools/test_lessons_teeth.py Reed Jenkins    only the folders with one of these words in the name
    python tools/test_lessons_teeth.py --since 2026-11-15

It only reads the lessons; the table is also written to training/_learn/teeth_test.json. The scanner's own tooth map is
left out (the lessons do not keep it), so a case that had the map can come out a little different from the day it was
made. About 30 s an arch.
"""
import os, sys, json, time
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); APP = os.path.dirname(HERE)
sys.path.insert(0, APP)
TRAIN = os.environ.get("NLO_TRAIN_DIR") or os.path.join(APP, "training")
JOBS = os.path.join(APP, "jobs")
quiet = lambda *a, **k: None  # noqa: E731


def is_phase1(case):
    """the case's kind from its job (jobs/<id>/case.json keeps what was made: P1 = a Phase I retainer)"""
    try:
        with open(os.path.join(JOBS, str(case.get("case")), "case.json"), encoding="utf-8") as f:
            return any(s.get("tag") == "P1" for s in json.load(f).get("scans", []))
    except (OSError, ValueError):
        return False


def split(scan, arch, phase1, M):
    from bleachtray.mesh_utils import load_scan, smooth_field
    from bleachtray.orient import rough_orient
    from bleachtray.features import compute_features
    from bleachtray.segment import predict_tooth_prob, tooth_threshold, snap_to_crease, clean_mask
    from bleachtray.pipeline import separate_teeth
    from bleachtray.colour import refine_with_colour
    from bleachtray import gumline as GL
    raw = load_scan(scan); mesh, _ = rough_orient(raw); feats = compute_features(mesh, return_aux=True)
    p, pip, aux = predict_tooth_prob(mesh, M, feats=feats); A = aux["A"]
    if mesh.metadata.get("rgb") is not None:
        p, _ = refine_with_colour(mesh, A, p, mesh.metadata["rgb"], log=quiet)
    mask = clean_mask(snap_to_crease(mesh, A, smooth_field(A, p, 4), aux["Hs"], thr=tooth_threshold(M)), A)
    lab = separate_teeth(mesh, mask, pip, A, aux, f"{arch}_mixed" if phase1 else arch, log=quiet)
    if not phase1 and os.environ.get("NLO_GUMLINE", "1") != "0":
        lab, _ = GL.improve(mesh, lab, A, aux, p, arch, raw_vertices=None, use_scanner=False, log=quiet)
        if os.environ.get("NLO_VT_FINISH", "0") == "1":
            lab, _ = GL.finish(mesh, lab, aux, log=quiet)
    return np.asarray(mesh.vertices), np.asarray(lab)


def score(V, lab, gt):
    ids = [int(t) for t in np.unique(gt) if t > 0]
    if not ids:
        return None
    cen = np.array([V[gt == t].mean(0) for t in ids]); c0 = V[gt > 0].mean(0)
    ang = np.arctan2(cen[:, 1] - c0[1], cen[:, 0] - c0[0]); o = np.argsort(ang)
    gaps = np.diff(np.r_[ang[o], ang[o][0] + 2 * np.pi]); st = (int(np.argmax(gaps)) + 1) % len(o); order = np.r_[o[st:], o[:st]]
    rank = np.empty(len(ids), int); rank[order] = np.arange(len(ids)); back = np.minimum(rank, len(ids) - 1 - rank) <= 1
    r = dict(teeth=len(ids), not_found=0, not_found_back=0, cut=0, cut_back=0, together=0, not_a_tooth=0)
    best = {}
    for k, t in enumerate(ids):
        m = gt == t; got = float((lab[m] > 0).mean())
        if got < 0.5:
            r["not_found"] += 1; r["not_found_back"] += int(back[k])
        elif got < 0.8:
            r["cut"] += 1; r["cut_back"] += int(back[k])
        u, c = np.unique(lab[m][lab[m] > 0], return_counts=True)
        if len(u) and c.max() >= 0.5 * m.sum():
            best.setdefault(int(u[np.argmax(c)]), []).append(t)
    r["together"] = sum(len(v) - 1 for v in best.values())
    for l in np.unique(lab[lab > 0]):
        if (gt[lab == l] > 0).mean() < 0.3:
            r["not_a_tooth"] += 1
    return r


def main(argv):
    since = argv[argv.index("--since") + 1] if "--since" in argv else ""
    words = [a.lower() for a in argv if not a.startswith("--") and a != since]
    from bleachtray.segment import load_models
    M = load_models(); rows = []; t0 = time.time()
    for name in sorted(os.listdir(TRAIN)):
        d = os.path.join(TRAIN, name)
        try:
            with open(os.path.join(d, "case.json"), encoding="utf-8") as f:
                case = json.load(f)
        except (OSError, ValueError):
            continue
        if words and not any(w in name.lower() for w in words): continue
        if since and str(case.get("sent", ""))[:10] < since: continue
        p1 = is_phase1(case)
        for arch, a in (case.get("arches") or {}).items():
            scan, labf = os.path.join(d, f"scan_{arch}.ply"), os.path.join(d, f"labels_{arch}.npz")
            if not a.get("corrected") or not (os.path.isfile(scan) and os.path.isfile(labf)): continue
            try:
                gt = np.load(labf, allow_pickle=True)["labels"].astype(int); V, lab = split(scan, arch, p1, M)
                if len(lab) != len(gt):
                    print(f"{name} {arch}: skipped - the scan has {len(lab)} points, the labels {len(gt)}", flush=True); continue
                r = score(V, lab, gt)
            except Exception as ex:  # noqa
                print(f"{name} {arch}: skipped - {ex}", flush=True); continue
            if r is None: continue
            r.update(case=name, arch=arch, phase1=p1); rows.append(r)
            print(f"{name[:40]:40s} {arch:5s} {'P1' if p1 else '  '} teeth {r['teeth']:2d}  not found {r['not_found']} (back {r['not_found_back']})  cut short {r['cut']} (back {r['cut_back']})  run together {r['together']}  not a tooth {r['not_a_tooth']}", flush=True)
    if not rows:
        print("no corrected arch found under", TRAIN); return 1
    tot = {k: sum(r[k] for r in rows) for k in ("teeth", "not_found", "not_found_back", "cut", "cut_back", "together", "not_a_tooth")}
    clean = sum(1 for r in rows if not (r["not_found"] or r["cut"] or r["together"] or r["not_a_tooth"]))
    print(f"\n{len(rows)} corrected arches, {tot['teeth']} teeth: not found {tot['not_found']} (back teeth {tot['not_found_back']}), cut short {tot['cut']} (back teeth {tot['cut_back']}), "
          f"run together {tot['together']}, not a tooth {tot['not_a_tooth']}; {clean} arches with none of these ({time.time() - t0:.0f} s)")
    try:
        os.makedirs(os.path.join(TRAIN, "_learn"), exist_ok=True)
        with open(os.path.join(TRAIN, "_learn", "teeth_test.json"), "w", encoding="utf-8") as f:
            json.dump(dict(at=time.strftime("%Y-%m-%d %H:%M"), total=tot, arches=len(rows), clean=clean, rows=rows), f, indent=1)
    except OSError:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
