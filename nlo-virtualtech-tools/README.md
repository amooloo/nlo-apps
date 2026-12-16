# What the bridge, the second eye and the connector read on the lab PC (notes only - no Virtual Tech code is kept here)

Virtual Tech itself is not in this repository, which is public: it lives on the lab PC in `C:\NLO\nlo-virtualtech`. These notes
describe the three files in its `tools\` folder that the bridge and the connector rely on, so they are never again written
without sight of what they read.

- `checkcorrect.py` - the checker the bridge runs. Since 12/16/2026 its `check --json` also carries `shapes` (each tooth's built
  crown, mm), `aligners` (per arch: what the limits need, the models' own count) and findings under the rule `segmentation`.
- `crownshape.py` - reads a plan's teeth from `setupview\<case>_<arch>_setup.json`: `solid.v` is int16 x, y, z times the file's
  `scale` plus `org`; `solid.f` is int32 triangles. (`cap_f` / `bottom_f` are NOT the crown's points.)
- `snapshot.py` - a picture of the plan's teeth alone (no name, no face): `snapshot.py <case> <arch> occlusal|front|right|left|tooth <out.jpg>`.

## The bundle still to build (12/16/2026)
1. Bridge: send pictures made by `snapshot.py` (Dr. A said yes on 12/16 to tooth pictures with no name and no face leaving the lab PC).
2. Bridge + connector: the commands Dr. A asked for - run a plan again, adjust a tooth's axis / tooth line, fix a split, check and
   adjust the trim line; models and export only on his yes each time. The verbs must be declared on the lab PC (a file in
   `tools\`), so the cloud can never add one.
3. Done here, not yet installed on the lab PC: second eye 1.2 (uses the checker's `shapes` and `aligners`; the shape rule is never
   a clean "ok" when the crowns were not measured). Installing it needs the bridge's folder (`%LOCALAPPDATA%\NLO VT Bridge`) and
   a restart of the bridge; a new version makes it check every case again.
