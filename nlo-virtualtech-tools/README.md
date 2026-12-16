# What the bridge, the second eye and the connector read on the lab PC (notes only - no Virtual Tech code is kept here)

Virtual Tech itself is not in this repository, which is public: it lives on the lab PC in `C:\NLO\nlo-virtualtech`. These notes
describe the three files in its `tools\` folder that the bridge and the connector rely on, so they are never again written
without sight of what they read.

- `checkcorrect.py` - the checker the bridge runs. Since 12/16/2026 its `check --json` also carries `shapes` (each tooth's built
  crown, mm), `aligners` (per arch: what the limits need, the models' own count) and findings under the rule `segmentation`.
- `crownshape.py` - reads a plan's teeth from `setupview\<case>_<arch>_setup.json`: `solid.v` is int16 x, y, z times the file's
  `scale` plus `org`; `solid.f` is int32 triangles. (`cap_f` / `bottom_f` are NOT the crown's points.)
- `snapshot.py` - a picture of the plan's teeth alone (no name, no face): `snapshot.py <case> <arch> occlusal|front|right|left|tooth <out.jpg>`.

## The bundle (12/16/2026)
Built and tested here, NOT yet on the lab PC or in the cloud (needs `python nlo-vt-bridge.py --install` on the lab PC and
`./deploy.sh` in Cloud Shell):
- Second eye 1.2: uses the checker's `shapes` and `aligners`; the shape rule is never a clean "ok" when the crowns were not
  measured. A new version makes the bridge check every case again.
- Bridge 1.3 + connector `vt_look` / `vt_look_result`: a picture of the plan's teeth alone, drawn by `tools\snapshot.py` on the
  lab PC (Dr. A said yes on 12/16 to tooth pictures with no name and no face). Read only, one to three a request, 300 KB each
  at most, sealed like every answer; the connector returns it as image content.

Still to build:
- The commands Dr. A asked for: run a plan again, adjust a tooth's axis / tooth line, fix a split, check and adjust the trim
  line; models and export only on his yes each time. The verbs must be declared on the lab PC (a file in `tools\`), so the
  cloud can never add one. Models need the plan screen's own staging (worked out in the browser), so they come last.
- Pictures show the built teeth only: no gum, no trim line, no models yet.
