"""Aariz.zip -> small arrays: each ceph scaled to max side 1024 (uint8), landmarks = mean of the two annotators."""
import zipfile, json, io, csv, sys, os, collections
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
src, out = sys.argv[1], sys.argv[2]
z = zipfile.ZipFile(src); names = z.namelist()
mach = {r['cephalogram_id']: r for r in csv.DictReader(io.StringIO(z.read('Aariz/cephalogram_machine_mappings.csv').decode()))}
syms = collections.Counter(); titles = {}
meta = []
for split in ('train', 'valid', 'test'):
    imgs = [n for n in names if n.startswith(f'Aariz/{split}/Cephalograms/') and not n.endswith('/')]
    for k, n in enumerate(sorted(imgs)):
        cid = os.path.basename(n).rsplit('.', 1)[0]
        im = Image.open(io.BytesIO(z.read(n))).convert('L')
        w, h = im.size
        s = min(1.0, 1024.0 / max(w, h))
        nw, nh = max(1, round(w * s)), max(1, round(h * s))
        small = im.resize((nw, nh), Image.BILINEAR) if s < 1 else im
        pts = {}
        for who in ('Senior Orthodontists', 'Junior Orthodontists'):
            a = json.loads(z.read(f'Aariz/{split}/Annotations/Cephalometric Landmarks/{who}/{cid}.json'))
            for lm in a['landmarks']:
                titles[lm['symbol']] = lm['title']
                v = lm.get('value') or {}
                if v.get('x') is None: continue
                pts.setdefault(lm['symbol'], []).append((float(v['x']), float(v['y'])))
        for sname in pts: syms[sname] += 1
        kx, ky = nw / w, nh / h
        P = {sname: [float(np.mean([p[0] for p in v]) + 0.5) * kx - 0.5, float(np.mean([p[1] for p in v]) + 0.5) * ky - 0.5] for sname, v in pts.items()}
        D = {sname: float(np.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1])) * float(mach[cid]['pixel_size']) for sname, v in pts.items() if len(v) == 2}
        cvm = json.loads(z.read(f'Aariz/{split}/Annotations/CVM Stages/{cid}.json'))['cvm_stage']['value']
        small.save(os.path.join(out, cid + '.png'))
        meta.append(dict(id=cid, split=split, w=w, h=h, nw=nw, nh=nh, mm=float(mach[cid]['pixel_size']) / ((kx + ky) / 2),
                         mm_orig=float(mach[cid]['pixel_size']), machine=mach[cid]['machine'], pts=P, interobs=D, cvm=cvm))
        if k % 100 == 0: print(split, k, len(imgs), flush=True)
json.dump(dict(meta=meta, titles=titles), open(os.path.join(out, 'meta.json'), 'w'))
print(len(meta)); print(sorted(titles.items())); print(syms)
