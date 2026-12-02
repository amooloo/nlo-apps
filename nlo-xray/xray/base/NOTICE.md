# The starting network (`base.pt`)

The network the X-Ray Reader places points with before - and underneath - anything it learns in the office.

- **Made from:** the **Aariz** cephalometric dataset: 1000 lateral cephs from 7 x-ray machines, each marked by a
  senior and a junior orthodontist. Licence: **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/).
  Khalid, M. A., Zulfiqar, K., Bashir, U., Shaheen, A., Iqbal, R., Rizwan, Z., Rizwan, G., & Fraz, M. M.
  *A Benchmark Dataset for Automatic Cephalometric Landmark Detection and CVM Stage Classification.*
  Scientific Data 12, 1336 (2025). https://doi.org/10.1038/s41597-025-05542-3 -
  data: https://doi.org/10.6084/m9.figshare.27986417.v1
- **Changes made to the data:** each x-ray shrunk to 1024 pixels on its long side; each point taken as the mean
  of the two annotators' points; 22 of the dataset's 29 landmarks used under the app's names, and the app's molar
  contact taken midway between the upper and lower first-molar cusp tips (`tools/prep_aariz.py`,
  `tools/pretrain_public.py`). The x-rays are not in this repository or in the app: only this network.
- **No patient of the office** is in it, and nothing the office's tracings teach the app is ever added to it
  (that stays in `models\` on the office PC).
- **Trained:** on the dataset's training set (700 x-rays), 5000 steps of 4 x-rays, on a CPU, 1 Dec 2026.
- **It places 23 of the app's 42 points:** S, N, Or, Po, Ar, PNS, ANS, A, U1A, U1T, L1T, L1A, B, Pog, Gn, Me, Go, MOL, Prn, Sn, Ls, Li, Pos.

## How close it is on public x-rays it never saw

Against the mean of the two annotators, in millimetres (Aariz's own split):

| | x-rays | average miss | middle miss | within 2 mm | within 4 mm |
|---|---|---|---|---|---|
| validation set | 150 | 1.08 | 0.74 | 87.4 % | 97.3 % |
| test set | 150 | 1.11 | 0.76 | 86.3 % | 96.8 % |

By point (test set): S 0.73, N 0.99, Or 1.35, Po 1.87, Ar 1.87, PNS 1.49, ANS 1.42, A 0.96, U1A 1.26, U1T 0.66, L1T 0.97, L1A 1.45, B 0.9, Pog 0.67, Gn 0.59, Me 0.53, Go 2.16, MOL 1.32, Prn 0.7, Sn 0.69, Ls 0.81, Li 1.16, Pos 1.06.

By machine (test set): ART Plus 1.39, ProMax 2D 1.22, ProMax with ProTouch 1.21, Hyperion X5 0.44, Smart3D 0.51, Veraviewepocs 2D 0.75, Rotograph EVO 1.96.

These are the dataset's machines and its annotators' way of placing each point. **On another office's x-rays it
is further off** - another machine, another hand. What counts is the check on the office's own confirmed
tracings, which the app runs itself (Settings → Learning).
