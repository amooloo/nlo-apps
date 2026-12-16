#!/usr/bin/env python3
"""
NLO VT Second Eye - a second look at every Virtual Tech plan, after Virtual Tech's own checker (tools\\checkcorrect.py).

Amir, 16 Dec 2026, on a refinement the checker had passed: "lower posterior molars on the left moving forward.
that's not realstic" / "there is no class II correction build in so it assumes that much movement without IPR or class II
elastics. that is not gonna happen. Also how come you didn't catch the ll5 anatomy" / "I need the checker to be my second
eye! build as much into it as possible".

It only reads. It never changes a plan, makes models, exports or touches scans. NLO VT Bridge (nlo-vt-bridge.py) runs it
on the lab PC right after the checker and sends its findings to NLO Connect with the checker's; you can also run it alone:
    python nlo_vt_second_eye.py <case folder>            (findings, in words)
    python nlo_vt_second_eye.py <case folder> --json
    python nlo_vt_second_eye.py <case folder> --probe    (what it could read of the teeth' shapes - keys and sizes only)
    python nlo_vt_second_eye.py --defaults               (every setting and its default)

Every rule ends as "ok", "flagged" or "not checked" (with why). A rule that had no per-tooth numbers to work on is
"not checked", never "ok", and the plan's verdict is then "not checked", never "clean".

Settings: every limit below is a setting. NLO VT Bridge keeps Dr. A's changes in its own folder (second-eye-settings.json
for all cases, second-eye-cases.json for one case) and they are changed from Claude with vt_second_eye_set. Per case
there is also the Class (by side), and whether Class II elastics or distalization are planned on each side.

Python 3.8+ standard library only.
"""
import base64, gzip, json, math, os, re, struct, sys, zlib

VER = '1.2'

# ---------------------------------------------------------------------------------------------------- settings
# (name: default, lowest, highest, what it is) - the defaults are for Dr. A to confirm; each can be changed.
SETTINGS = {
    # Class II / anchorage
    'lower_back_forward_mm':   (0.5, 0, 5, 'Most a lower 4-7 may come forward (mesially) with no Class II elastics, IPR or space on that side'),
    'upper_back_distal_mm':    (0.5, 0, 5, 'Most an upper 4-7 may go back (distally) with no distalization or elastics on that side'),
    'upper_back_forward_mm':   (0.75, 0, 5, 'Most an upper 4-7 may come forward (anchorage loss) on any side'),
    'class_change_mm':         (0.5, 0, 5, 'Most the molar or canine relation may change front-to-back with no elastics or distalization on that side'),
    'elastics_class_change_mm': (2.0, 0, 6, 'Most the molar or canine relation may change on a side with Class II elastics'),
    'distalize_max_mm':        (2.0, 0, 6, 'Most an upper molar may go back on a side being distalized (Virtual Tech\'s own cap is 2 mm)'),
    # refinements
    'refine_back_mm':          (0.3, 0, 3, 'Refinement: a back tooth (4-7) the goals don\'t name is flagged when it moves this much'),
    'refine_back_deg':         (3.0, 0, 20, 'Refinement: ... or turns this much (tip, torque or rotation)'),
    'refine_front_mm':         (0.5, 0, 3, 'Refinement: a front tooth (1-3) the goals don\'t name is flagged when it moves this much'),
    'refine_front_deg':        (5.0, 0, 20, 'Refinement: ... or turns this much'),
    'goal_min_mm':             (0.2, 0, 3, 'A tooth the goals name is flagged when the plan moves it less than this (the way the goal asks)'),
    'goal_min_deg':            (2.0, 0, 20, '... or turns it less than this'),
    # tooth shape and segmentation
    'torque_back_max_deg':     (15.0, 5, 60, 'A back tooth\'s total torque above this is not a real movement: its split or long axis is wrong'),
    'torque_front_max_deg':    (20.0, 5, 60, 'Same for a front tooth'),
    'tip_max_deg':             (15.0, 5, 60, 'Total tip above this: its split or long axis is wrong'),
    'width_side_mm':           (0.7, 0.1, 5, 'Crown width (mesiodistal) differs from the same tooth on the other side by more than this'),
    'width_side_pct':          (12.0, 1, 50, '... and by more than this percent'),
    'width_norm_pct':          (25.0, 5, 80, 'Crown width differs from the usual width for that tooth by more than this percent'),
    'height_side_mm':          (1.2, 0.1, 6, 'Crown height differs from the same tooth on the other side by more than this'),
    'shape_side_pct':          (25.0, 5, 80, 'Crown surface (how much of the crown the split kept) differs from the other side by more than this percent'),
    # more second looks
    'second_molar_mm':         (1.5, 0, 6, 'Most a second molar may move in all (not on a side being distalized)'),
    'second_molar_rot_deg':    (10.0, 0, 45, 'Most a second molar may rotate'),
    'intrude_incisor_mm':      (2.0, 0, 6, 'Most total intrusion of an incisor'),
    'intrude_canine_mm':       (1.0, 0, 6, 'Most total intrusion of a canine'),
    'intrude_premolar_mm':     (0.75, 0, 6, 'Most total intrusion of a premolar'),
    'intrude_molar_mm':        (0.5, 0, 6, 'Most total intrusion of a molar'),
    'extrude_incisor_mm':      (1.5, 0, 6, 'Most total extrusion of an incisor'),
    'extrude_canine_mm':       (1.0, 0, 6, 'Most total extrusion of a canine'),
    'extrude_premolar_mm':     (0.75, 0, 6, 'Most total extrusion of a premolar'),
    'extrude_molar_mm':        (0.5, 0, 6, 'Most total extrusion of a molar'),
    'rotate_incisor_deg':      (25.0, 0, 90, 'Most total rotation of an incisor'),
    'rotate_canine_deg':       (20.0, 0, 90, 'Most total rotation of a canine'),
    'rotate_premolar_deg':     (20.0, 0, 90, 'Most total rotation of a premolar'),
    'rotate_molar_deg':        (10.0, 0, 90, 'Most total rotation of a first molar'),
    'overbite_min_pct':        (10.0, -50, 100, 'Finished overbite below this percent of the lower incisor crown'),
    'overbite_max_pct':        (40.0, 0, 100, 'Finished overbite above this percent'),
    'overjet_max_mm':          (3.5, 0, 10, 'Finished overjet above this'),
    'arch_ipr_max_mm':         (3.0, 0, 10, 'Most IPR in one arch, all contacts together'),
    'u1sn_min':                (95.0, 70, 120, 'Finished U1-SN below this'),
    'impa_min':                (85.0, 60, 110, 'Finished IMPA below this'),
    'upper_expand_tol_mm':     (0.25, 0, 3, 'An upper 3-7 may move facially this much past the case\'s expansion limit'),
    'aligners_max':            (40.0, 5, 100, 'An arch needing more aligners than this'),
    'aligners_ratio':          (2.0, 1, 10, 'One arch needing this many times the other\'s aligners (one tooth setting the length)'),
}
CASE_ONLY = {   # per case only
    'class_right': ('auto', ('auto', 'I', 'II', 'III'), 'Molar/canine Class on the right (auto: what Virtual Tech found)'),
    'class_left': ('auto', ('auto', 'I', 'II', 'III'), 'Class on the left'),
    'elastics_right': (False, (True, False), 'Class II (or III) elastics planned on the right'),
    'elastics_left': (False, (True, False), 'Elastics planned on the left'),
    'distalize_right': (False, (True, False), 'Upper distalization planned on the right'),
    'distalize_left': (False, (True, False), 'Upper distalization planned on the left'),
}

def defaults():
    d = {k: v[0] for k, v in SETTINGS.items()}
    d.update({k: v[0] for k, v in CASE_ONLY.items()})
    return d

def check_settings(changes, per_case):
    """-> (clean dict, problem text or '') - only known names and values in range"""
    if not isinstance(changes, dict) or not changes: return {}, 'no settings given'
    out = {}
    for k, v in changes.items():
        if k in SETTINGS:
            lo, hi = SETTINGS[k][1], SETTINGS[k][2]
            if v is None: out[k] = None; continue   # (None puts the default back)
            if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v or not (lo <= v <= hi):
                return {}, '%s must be a number from %s to %s' % (k, lo, hi)
            out[k] = float(v)
        elif k in CASE_ONLY:
            if not per_case: return {}, '%s is set for one case, not for all' % k
            if v is None: out[k] = None; continue
            ok = CASE_ONLY[k][1]
            if k.startswith('class_'):
                v = str(v).strip().upper().replace('CLASS', '').strip() if str(v).lower() != 'auto' else 'auto'
            if v not in ok: return {}, '%s must be one of %s' % (k, ', '.join(str(x) for x in ok))
            out[k] = v
        else: return {}, '"%s" is not a second-eye setting' % k
    return out, ''

def merge_settings(*layers):
    s = defaults()
    for layer in layers:
        for k, v in (layer or {}).items():
            if k in s:
                if v is None: s[k] = defaults()[k]
                else: s[k] = v
    return s

# ---------------------------------------------------------------------------------------------------- teeth
def tname(u):
    u = int(u)
    if 1 <= u <= 8: return 'UR%d' % (9 - u)
    if 9 <= u <= 16: return 'UL%d' % (u - 8)
    if 17 <= u <= 24: return 'LL%d' % (25 - u)
    if 25 <= u <= 32: return 'LR%d' % (u - 24)
    return '#%d' % u
def tno(name):
    m = re.match(r'^([UL])([LR])([1-8])$', name.upper())
    if not m: return None
    a, s, n = m.group(1), m.group(2), int(m.group(3))
    return {('U', 'R'): 9 - n, ('U', 'L'): 8 + n, ('L', 'L'): 25 - n, ('L', 'R'): 24 + n}[(a, s)]
def num(u): return int(tname(u)[2])
def side(u): u = int(u); return 'right' if u <= 8 or u >= 25 else 'left'
def arch_of(u): return 'upper' if int(u) <= 16 else 'lower'
def kind_of(u): return {1: 'incisor', 2: 'incisor', 3: 'canine', 4: 'premolar', 5: 'premolar', 6: 'molar', 7: 'molar', 8: 'molar'}[num(u)]
def other_side(u): return tno(tname(u)[0] + ('L' if side(u) == 'right' else 'R') + str(num(u)))
def tooth(arch, s, n): return tno(('U' if arch == 'upper' else 'L') + ('R' if s == 'right' else 'L') + str(n))

def fnum(x):
    if isinstance(x, bool): return None
    if isinstance(x, (int, float)) and x == x: return float(x)
    try: return float(x)
    except (TypeError, ValueError): return None
def r1(x): return round(x + 0.0, 1)
def r2(x): return round(x + 0.0, 2)
def mm(x): return ('%.1f' % abs(x)).rstrip('0').rstrip('.') if abs(x) >= 0.095 else ('%.2f' % abs(x))
def dg(x): return '%.0f' % abs(x) if abs(x) >= 9.95 else '%.1f' % abs(x)
def signed(x, unit): return ('+' if x >= 0 else '-') + (mm(x) if unit == 'mm' else dg(x)) + (' mm' if unit == 'mm' else '°')

# Usual crown widths (mesiodistal, mm), adult averages - only a wide bound (width_norm_pct) is used against them
MD_NORM = {'upper': {1: 8.6, 2: 6.6, 3: 7.6, 4: 7.0, 5: 6.6, 6: 10.2, 7: 9.2},
           'lower': {1: 5.3, 2: 5.9, 3: 6.8, 4: 7.0, 5: 7.1, 6: 11.0, 7: 10.4}}

# ---------------------------------------------------------------------------------------------------- reading the plan
def movements(check):
    """{u: {'total': {...}, 'hand': {...}}} from the checker's 'teeth' (either arch), numbers only"""
    out = {}
    teeth = (check or {}).get('teeth') or {}
    if not isinstance(teeth, dict): return out
    for arch, m in teeth.items():
        if not isinstance(m, dict): continue
        for k, v in m.items():
            try: u = int(k)
            except (TypeError, ValueError):
                u = tno(str(k)) or 0
            if not (1 <= u <= 32) or not isinstance(v, dict): continue
            t = v.get('total') if isinstance(v.get('total'), dict) else v
            tot = {f: fnum(t.get(f)) for f in ('mesial', 'facial', 'vertical', 'tip', 'torque', 'rotation')}
            if all(x is None for x in tot.values()): continue
            tot = {f: (x or 0.0) for f, x in tot.items()}
            h = v.get('hand') if isinstance(v.get('hand'), dict) else {}
            out[u] = {'total': tot, 'hand': {f: (fnum(x) or 0.0) for f, x in h.items()}}
    return out

def setups(case): s = (case or {}).get('setups'); return s if isinstance(s, dict) else {}
def limits(case):
    l = (case or {}).get('limits')
    if isinstance(l, dict): return l
    for a in ('lower', 'upper'):
        l = setups(case).get(a, {}).get('limits') if isinstance(setups(case).get(a), dict) else None
        if isinstance(l, dict): return l
    return {}

def is_refinement(case):
    r = fnum((case or {}).get('refinement'))
    k = str((case or {}).get('kind') or '').lower()
    return bool(r and r >= 1) or 'refin' in k

# ---------------------------------------------------------------------------------------------------- goals
_ACTION = [('torque', r'torq'), ('tip', r'\btip|angul'), ('rotation', r'rotat|derot|\b[md]\s?-?\s?(out|in)\b|\bmesio?-?(out|in)|\bdisto?-?(out|in)'),
           ('intrusion', r'intru'), ('extrusion', r'extru'), ('ap', r'mesial|distal|\bclose|space|retract|forward|\bback\b'),
           ('facial', r'buccal|labial|facial|\bout\b|expan|lingual|palatal|\bin\b|constrict')]
_GROUP = [(r'incisors?|\b(1|2)s\b', (1, 2)), (r'canines?|cuspids?|\b3s\b', (3,)), (r'anteriors?|\bfront', (1, 2, 3)),
          (r'premolars?|bicuspids?', (4, 5)), (r'molars?', (6, 7)), (r'posteriors?|\bback teeth|buccal segments?', (4, 5, 6, 7))]

def parse_goals(text):
    """goals text -> ({u: set(actions)}, words it could not tie to a tooth)"""
    out = {}
    if not text: return out
    t = str(text)
    for clause in re.split(r'[.;\n]|\band\b|,', t, flags=re.I):
        c = clause.strip()
        if not c: continue
        low = c.lower()
        acts = set(a for a, rx in _ACTION if re.search(rx, low))
        if 'torque' in acts: acts.discard('facial')   # (buccal crown torque is torque)
        if 'rotation' in acts: acts.discard('facial'); acts.discard('ap')
        if not acts: acts = {'any'}
        teeth = set()
        for m in re.finditer(r'\b([ul])\s?([lr])\s?([1-8])\b', low): teeth.add(tno(m.group(1) + m.group(2) + m.group(3)))
        for m in re.finditer(r'#\s?(\d{1,2})\b', low):
            n = int(m.group(1))
            if 1 <= n <= 32: teeth.add(n)
        for m in re.finditer(r'\b(upper|lower)\s+(left|right)\s+(?:#\s?)?([1-8])\b', low):
            teeth.add(tooth(m.group(1), m.group(2), int(m.group(3))))
        if not teeth:   # "upper incisors", "lower left molars", "anteriors"
            arches = [a for a in ('upper', 'lower') if a in low] or ['upper', 'lower']
            sides = [s for s in ('right', 'left') if s in low] or ['right', 'left']
            for rx, ns in _GROUP:
                if re.search(rx, low):
                    for a in arches:
                        for s in sides:
                            for n in ns: teeth.add(tooth(a, s, n))
        for u in teeth:
            if u: out.setdefault(u, set()).update(acts)
    return out

def goal_amount(tot, act):
    if act == 'torque': return abs(tot['torque']), 'deg'
    if act == 'tip': return abs(tot['tip']), 'deg'
    if act == 'rotation': return abs(tot['rotation']), 'deg'
    if act == 'intrusion': return max(0.0, -tot['vertical']), 'mm'
    if act == 'extrusion': return max(0.0, tot['vertical']), 'mm'
    if act == 'ap': return abs(tot['mesial']), 'mm'
    if act == 'facial': return abs(tot['facial']), 'mm'
    return None, None
ACT_WORDS = {'torque': 'torque', 'tip': 'tip', 'rotation': 'rotation', 'intrusion': 'intrusion', 'extrusion': 'extrusion',
             'ap': 'mesial/distal movement', 'facial': 'facial/lingual movement'}

# ---------------------------------------------------------------------------------------------------- tooth shapes (from Virtual Tech's setup files, on the lab PC)
def _decode_points(b):
    """base64 mesh text -> list of (x, y, z), or None. Tries plain / zlib / gzip, float32 / float64 triples; keeps it only
    when the numbers look like a crown in mm (finite, 2-25 mm across)."""
    if not isinstance(b, str) or len(b) < 64: return None
    try: raw = base64.b64decode(b, validate=False)
    except Exception: return None
    cands = [raw]
    for f in (zlib.decompress, gzip.decompress):
        try: cands.append(f(raw))
        except Exception: pass
    for data in cands:
        for fmt, size in (('<f', 4), ('<d', 8)):
            n = len(data) // size
            if n < 30 or n % 3 or len(data) % size: continue
            try: vals = struct.unpack('<%d%s' % (n, fmt[1]), data)
            except struct.error: continue
            if not all(v == v and abs(v) < 1e4 for v in vals[:3000]): continue
            pts = [vals[i:i + 3] for i in range(0, n, 3)]
            ext = [max(p[k] for p in pts) - min(p[k] for p in pts) for k in range(3)]
            if 2 <= max(ext) <= 25 and min(ext) > 0.2: return pts
    return None

def _vec(x):
    if isinstance(x, (list, tuple)) and len(x) >= 3 and all(fnum(v) is not None for v in x[:3]): return [float(v) for v in x[:3]]
    if isinstance(x, dict) and all(k in x for k in 'xyz'): return [float(x['x']), float(x['y']), float(x['z'])]
    return None
def _sub(a, b): return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
def _dot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def _cross(a, b): return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
def _norm(a):
    l = math.sqrt(_dot(a, a))
    return [a[0] / l, a[1] / l, a[2] / l] if l > 1e-9 else None

def _axis_of(t):
    a = t.get('axis')
    if isinstance(a, dict):
        for k in ('z', 'dir', 'up', 'long'):
            v = _vec(a.get(k))
            if v: return _norm(v)
    v = _vec(a)
    if v and abs(math.sqrt(_dot(v, v)) - 1) < 0.2: return _norm(v)
    if isinstance(a, (list, tuple)) and len(a) == 2:   # (a line: two points)
        p, q = _vec(a[0]), _vec(a[1])
        if p and q: return _norm(_sub(q, p))
    return None

def read_shapes(case_dir, folder, probe=False):
    """per tooth crown sizes from setupview\\<case>_<arch>_setup.json, or (None, why)"""
    if not case_dir or not os.path.isdir(case_dir): return None, 'the case folder is not here (this runs on the lab PC)'
    shapes = {}; seen = []; why = ''
    for arch in ('upper', 'lower'):
        p = os.path.join(case_dir, 'setupview', '%s_%s_setup.json' % (folder, arch))
        if not os.path.isfile(p):   # (named by Virtual Tech's own case id, which may not be the folder's name)
            sv = os.path.join(case_dir, 'setupview')
            alt = sorted((os.path.join(sv, n) for n in (os.listdir(sv) if os.path.isdir(sv) else []) if n.endswith('_%s_setup.json' % arch)), key=os.path.getmtime)
            if alt: p = alt[-1]
        if not os.path.isfile(p): why = why or 'no setup view saved yet (setupview\\<case>_%s_setup.json)' % arch; continue
        try:
            with open(p, encoding='utf-8-sig') as f: js = json.load(f)
        except Exception as e: why = why or 'its setup view could not be read (%s)' % e; continue
        teeth = js.get('teeth') if isinstance(js, dict) else None
        if not isinstance(teeth, list): why = why or 'its setup view has no teeth list'; continue
        centres = {}
        for t in teeth:
            if not isinstance(t, dict): continue
            u = None
            for k in ('u', 'fdi', 'num', 'number'):
                if fnum(t.get(k)) is not None: u = int(fnum(t.get(k))); break
            if u is None and isinstance(t.get('label'), str): u = tno(t['label'])
            if not u or not (1 <= u <= 32): continue
            if probe and len(seen) < 2:
                seen.append({'tooth': tname(u), 'keys': {k: (type(v).__name__ + ('[%d]' % len(v) if isinstance(v, (list, str, dict)) else '')) for k, v in t.items()}})
            pts = None
            for k in ('cap_f', 'crown', 'f'):
                pts = _decode_points(t.get(k))
                if pts: break
            c = _vec(t.get('cc')) or _vec(t.get('c_new')) or (([sum(p[i] for p in pts) / len(pts) for i in range(3)]) if pts else None)
            if c: centres[u] = c
            shapes[u] = {'pts': pts, 'axis': _axis_of(t), 'centre': c,
                         'mdl': fnum(t.get('mdl')), 'half': fnum(t.get('half')), 'flags': t.get('flags')}
        # crown sizes: height along the long axis; width along the arch (towards the neighbours); depth across it
        order = sorted(centres, key=lambda u: (side(u) == 'left', -num(u)) if arch == 'upper' else (side(u) == 'right', -num(u)))
        for i, u in enumerate(order):
            s = shapes[u]
            if s['pts'] is None or not s['axis']: continue
            nb = [centres[order[j]] for j in (i - 1, i + 1) if 0 <= j < len(order)]
            if not nb: continue
            along = _sub(nb[-1], nb[0]) if len(nb) == 2 else _sub(nb[0], s['centre'])
            z = s['axis']; along = _sub(along, [z[k] * _dot(along, z) for k in range(3)]); x = _norm(along)
            if not x: continue
            y = _cross(z, x)
            px = [_dot(p, x) for p in s['pts']]; py = [_dot(p, y) for p in s['pts']]; pz = [_dot(p, z) for p in s['pts']]
            s['width'] = max(px) - min(px); s['depth'] = max(py) - min(py); s['height'] = max(pz) - min(pz)
            s['count'] = len(s['pts'])
    for s in shapes.values(): s.pop('pts', None)
    if probe: return {'teeth': len(shapes), 'measured': sum(1 for s in shapes.values() if 'width' in s), 'sample': seen,
                      'sizes': {tname(u): {k: r2(s[k]) for k in ('width', 'depth', 'height') if k in s} for u, s in sorted(shapes.items())}}, why
    if not any('width' in s for s in shapes.values()):
        return None, why or 'the teeth\'s crown shapes in the setup view could not be read'
    return shapes, ''

# ---------------------------------------------------------------------------------------------------- the review
class Review:
    def __init__(self, check, case, settings, case_dir=None, folder=None):
        self.check = check if isinstance(check, dict) else {}
        self.case = case if isinstance(case, dict) else {}
        self.s = settings; self.case_dir = case_dir; self.folder = folder
        self.mv = movements(self.check)
        self.findings = []; self.rules = []
    def flag(self, level, rule, text, u=None, arch=None):
        self.findings.append({'level': level, 'rule': rule, 'arch': arch or (arch_of(u) if u else 'both'), 'tooth': u, 'name': tname(u) if u else None, 'text': text})
    def done(self, rule, before, why=''):
        n = len(self.findings) - before
        self.rules.append({'rule': rule, 'status': 'not checked' if why else ('flagged' if n else 'ok'), 'why': why or None, 'flags': n or None})
    def need_teeth(self):
        if not self.mv: return 'the checker sent no per-tooth movements for this plan'
        return ''
    def tot(self, u): return self.mv[u]['total'] if u in self.mv else None

    # --- the Class and what is planned for it, by side
    def side_plan(self, sd):
        cs = self.s.get('class_' + sd, 'auto'); src = 'set for this case'
        if cs == 'auto':
            bf = ((self.case.get('bite_facts') or {}).get('cls') or {}).get(sd) or {}
            ch = bf.get('chosen') if isinstance(bf, dict) else None
            cs = (ch if ch and ch != 'auto' else (bf.get('auto') if isinstance(bf, dict) else None)) or '?'; src = 'Virtual Tech'
        st = setups(self.case)
        dist = bool(self.s.get('distalize_' + sd)) or any(isinstance((st.get(a) or {}).get('distal'), dict) and (st.get(a) or {}).get('distal', {}).get(sd) for a in ('upper',))
        ipr_low = 0.0
        lo = st.get('lower') or {}
        sides = lo.get('ipr_sides') if isinstance(lo.get('ipr_sides'), dict) else {}
        # (only IPR behind the canine makes room for the back teeth to come forward)
        back = [fnum(v) for k, v in sides.items() if sd in str(k).lower() and 'front' not in str(k).lower() and fnum(v) is not None]
        if back: ipr_low = sum(back)
        elif fnum(lo.get('ipr_back')): ipr_low = fnum(lo.get('ipr_back')) / 2
        return {'class': str(cs), 'class_from': src, 'elastics': bool(self.s.get('elastics_' + sd)), 'distalize': dist, 'ipr_lower': ipr_low}

    def rule_anchorage(self):
        b = len(self.findings); why = self.need_teeth()
        if why: return self.done('Class II / anchorage', b, why)
        s = self.s
        for sd in ('right', 'left'):
            p = self.side_plan(sd)
            mech = [w for w, on in (('elastics', p['elastics']), ('distalization', p['distalize']), ('lower IPR %s mm' % mm(p['ipr_lower']), p['ipr_lower'] > 0.05)) if on]
            nothing = 'no Class II elastics, distalization or IPR is planned on that side' if not mech else 'planned: ' + ', '.join(mech)
            cls = 'Class %s (%s)' % (p['class'], p['class_from'])
            # lower back teeth forward
            allow = s['lower_back_forward_mm'] + p['ipr_lower'] + (s['elastics_class_change_mm'] if p['elastics'] else 0)
            fwd = [(u, self.tot(u)['mesial']) for u in (tooth('lower', sd, n) for n in (4, 5, 6, 7)) if self.tot(u) and self.tot(u)['mesial'] > allow]
            if fwd:
                prog = all(abs((self.mv[u]['hand'] or {}).get('mesial', 0)) < 0.1 for u, _ in fwd)
                self.flag('break', 'Class II / anchorage', 'Lower %s back teeth come forward: %s (the most it allows is %s mm). %s; %s. Those teeth won\'t move forward like that on their own%s.' % (
                    sd, ', '.join('%s %s mm' % (tname(u), mm(v)) for u, v in fwd), mm(allow), cls, nothing,
                    ' (the program moved them, not a hand move)' if prog else ''), arch='lower')
            # upper back teeth back / forward
            allow_d = s['distalize_max_mm'] if p['distalize'] else s['upper_back_distal_mm'] + (s['elastics_class_change_mm'] if p['elastics'] else 0)
            back = [(u, self.tot(u)['mesial']) for u in (tooth('upper', sd, n) for n in (4, 5, 6, 7)) if self.tot(u) and -self.tot(u)['mesial'] > allow_d]
            if back:
                self.flag('break', 'Class II / anchorage', 'Upper %s back teeth go back: %s (the most it allows is %s mm). %s; %s.' % (
                    sd, ', '.join('%s %s mm' % (tname(u), mm(v)) for u, v in back), mm(allow_d), cls, nothing), arch='upper')
            fwd_u = [(u, self.tot(u)['mesial']) for u in (tooth('upper', sd, n) for n in (4, 5, 6, 7)) if self.tot(u) and self.tot(u)['mesial'] > s['upper_back_forward_mm']]
            if fwd_u:
                self.flag('check', 'Class II / anchorage', 'Upper %s back teeth come forward: %s (anchorage loss; more than %s mm)%s.' % (
                    sd, ', '.join('%s %s mm' % (tname(u), mm(v)) for u, v in fwd_u), mm(s['upper_back_forward_mm']),
                    ' - in a Class II that makes the bite worse' if p['class'].upper() == 'II' else ''), arch='upper')
            # the molar and canine relation, front to back. The molars' change rests on the back teeth's anchorage, so it is a
            # break with nothing planned; a canine's can come from the front teeth moving into space (a midline or space closure),
            # so it is a check.
            allow_c = s['elastics_class_change_mm'] if p['elastics'] else (s['distalize_max_mm'] if p['distalize'] else s['class_change_mm'])
            for n, what in ((6, 'molar'), (3, 'canine')):
                lo, up = self.tot(tooth('lower', sd, n)), self.tot(tooth('upper', sd, n))
                if not lo or not up: continue
                ch = lo['mesial'] - up['mesial']   # + : the lower comes forward against the upper (a Class II correction)
                if abs(ch) > allow_c:
                    how = ('the lower %s comes %s mm forward against the upper (a Class II correction)' if ch > 0 else
                           'the upper %s comes %s mm forward against the lower (towards Class II, or a Class III correction)') % (what, mm(ch))
                    level = 'break' if (what == 'molar' and not mech) else 'check'
                    self.flag(level, 'Class II / anchorage', 'The %s %s relation changes: %s. %s moves %s, %s moves %s. %s; %s - the most it allows is %s mm%s.' % (
                        sd, what, how, tname(tooth('lower', sd, n)), signed(lo['mesial'], 'mm'), tname(tooth('upper', sd, n)), signed(up['mesial'], 'mm'),
                        cls, nothing, mm(allow_c), '' if what == 'molar' else ' (fine if it is the front teeth closing space; not if it needs the back teeth to move)'), arch='both')
        self.done('Class II / anchorage', b)

    def rule_refinement(self):
        b = len(self.findings)
        if not is_refinement(self.case): return self.done('refinement: teeth the goals don\'t name', b, 'not a refinement')
        why = self.need_teeth()
        goals = str(self.case.get('goals') or '').strip()
        if why: return self.done('refinement: teeth the goals don\'t name', b, why)
        if not goals: return self.done('refinement: teeth the goals don\'t name', b, 'this refinement has no goals written, so every movement is unexplained - write the goals')
        named = parse_goals(goals); s = self.s
        for arch in ('upper', 'lower'):
            extra = []
            for u in sorted(self.mv):
                if arch_of(u) != arch or u in named: continue
                t = self.tot(u); back = num(u) >= 4
                lim_mm, lim_deg = (s['refine_back_mm'], s['refine_back_deg']) if back else (s['refine_front_mm'], s['refine_front_deg'])
                parts = []
                for f, w in (('mesial', 'forward'), ('facial', 'facial'), ('vertical', 'up/down')):
                    if abs(t[f]) >= lim_mm:
                        parts.append('%s mm %s' % (mm(t[f]), ('back' if t[f] < 0 else 'forward') if f == 'mesial' else ('lingual' if t[f] < 0 and f == 'facial' else ('intrusion' if t[f] < 0 else 'extrusion') if f == 'vertical' else w)))
                for f in ('tip', 'torque', 'rotation'):
                    if abs(t[f]) >= lim_deg: parts.append('%s° %s' % (dg(t[f]), f))
                if parts: extra.append((back, u, parts))
            if extra:
                backs = [e for e in extra if e[0]]
                self.flag('check', 'refinement: teeth the goals don\'t name',
                          'Refinement %s: the goals name %s, but %d other %s %s that the goals don\'t ask for: %s.' % (
                              int(fnum(self.case.get('refinement')) or 0) or '', ', '.join(tname(u) for u in sorted(named)) or 'no tooth', len(extra), arch,
                              'tooth moves' if len(extra) == 1 else 'teeth move', '; '.join('%s %s' % (tname(u), ', '.join(p)) for _, u, p in extra[:10]) + ('; and %d more' % (len(extra) - 10) if len(extra) > 10 else '')), arch=arch)
        self.done('refinement: teeth the goals don\'t name', b)

    def rule_goals(self):
        b = len(self.findings)
        goals = str(self.case.get('goals') or '').strip()
        if not goals: return self.done('goals done', b, 'no goals written for this case')
        why = self.need_teeth()
        if why: return self.done('goals done', b, why)
        named = parse_goals(goals)
        if not named: return self.done('goals done', b, 'no tooth could be read from the goals ("%s")' % goals[:80])
        for u, acts in sorted(named.items()):
            t = self.tot(u)
            if not t: self.flag('check', 'goals done', 'The goals name %s, but the plan has no movement for it.' % tname(u), u); continue
            for a in sorted(acts):
                if a == 'any':
                    tr = max(abs(t['mesial']), abs(t['facial']), abs(t['vertical'])); an = max(abs(t['tip']), abs(t['torque']), abs(t['rotation']))
                    if tr < self.s['goal_min_mm'] and an < self.s['goal_min_deg']:
                        self.flag('check', 'goals done', 'The goals name %s, but the plan barely moves it (%s mm, %s°).' % (tname(u), mm(tr), dg(an)), u)
                    continue
                v, unit = goal_amount(t, a)
                lim = self.s['goal_min_deg'] if unit == 'deg' else self.s['goal_min_mm']
                if v is not None and v < lim:
                    self.flag('check', 'goals done', 'The goals ask for %s on %s, but the plan gives it %s%s.' % (
                        ACT_WORDS[a], tname(u), mm(v) if unit == 'mm' else dg(v), ' mm' if unit == 'mm' else '°'), u)
        self.done('goals done', b)

    def rule_shape(self):
        """tooth shape and segmentation: impossible torque/tip (a wrong split or long axis), crown sizes against the other side
        and the usual size, the checker's own words about a short or odd crown"""
        b = len(self.findings); s = self.s; ran = False
        for u, m in sorted(self.mv.items()):
            ran = True; t = m['total']; back = num(u) >= 4
            lim = s['torque_back_max_deg'] if back else s['torque_front_max_deg']
            bad = []
            if abs(t['torque']) > lim: bad.append('%s torque' % signed(t['torque'], 'deg'))
            if abs(t['tip']) > s['tip_max_deg']: bad.append('%s tip' % signed(t['tip'], 'deg'))
            if bad:
                h = m['hand']; by_hand = abs(h.get('torque', 0)) > lim / 2 or abs(h.get('tip', 0)) > s['tip_max_deg'] / 2
                self.flag('break', 'tooth shape and segmentation', '%s gets %s - %s. That is not a real movement: %s. Check its segmentation and long axis before anything else.' % (
                    tname(u), ' and '.join(bad), 'mostly a hand move' if by_hand else 'from the program, not a hand move',
                    'the hand move is likely wrong' if by_hand else 'the tooth was most likely split badly (its crown shape is off) or its long axis is wrong'), u)
        for f in (self.check.get('findings') or []) + (self.check.get('warnings') or []):
            txt = str(f.get('text', '') if isinstance(f, dict) else f)
            own = isinstance(f, dict) and f.get('rule') == 'segmentation'    # (the checker's own crown measurements, 12/16/2026)
            if own and f.get('level') == 'cannot': continue                   # (said below, as why the crowns were not measured)
            if own or re.search(r"can'?t be read|short or odd|crown is missing|missing at the back|odd shape|segment", txt, re.I):
                u = f.get('tooth') if isinstance(f, dict) else None
                self.flag('check', 'tooth shape and segmentation', 'Virtual Tech\'s own note%s: %s' % (' on ' + tname(u) if u else '', txt[:200]), u if isinstance(u, int) else None)
        # Crown sizes: Virtual Tech's checker measures them itself since 12/16/2026 (its result's "shapes": per arch and tooth, mm)
        # and lists what stands out under its rule "segmentation" - taken from it above, with its limits, not measured again here.
        vt_shapes = self.check.get('shapes'); by_vt = isinstance(vt_shapes, dict) and any(isinstance(v, dict) and v for v in vt_shapes.values())
        cannot = [str(f.get('text', '')) for f in (self.check.get('findings') or []) if isinstance(f, dict) and f.get('rule') == 'segmentation' and f.get('level') == 'cannot']
        if by_vt: ran = True; shapes, why = None, '; '.join(cannot)
        else: shapes, why = read_shapes(self.case_dir, self.folder) if self.folder else (None, 'run on the lab PC to measure the crowns')
        if shapes:
            ran = True
            for u, a in sorted(shapes.items()):
                if 'width' not in a: continue
                o = other_side(u); bb = shapes.get(o) or {}
                if side(u) == 'right' and 'width' in bb:   # (each pair once)
                    dw = a['width'] - bb['width']; pct = 100 * abs(dw) / max(a['width'], bb['width'])
                    if abs(dw) > s['width_side_mm'] and pct > s['width_side_pct']:
                        small = u if dw < 0 else o
                        self.flag('break', 'tooth shape and segmentation', '%s and %s crowns differ in width by %s mm (%s vs %s mm, %d%%): %s is likely split wrong - check its segmentation.' % (
                            tname(u), tname(o), mm(dw), mm(a['width']), mm(bb['width']), pct, tname(small)), small)
                    dh = a['height'] - bb['height']
                    if abs(dh) > s['height_side_mm']:
                        small = u if dh < 0 else o
                        self.flag('check', 'tooth shape and segmentation', '%s and %s crowns differ in height by %s mm: check %s\'s split at the gum line.' % (tname(u), tname(o), mm(dh), tname(small)), small)
                    if a.get('count') and bb.get('count'):
                        pc = 100 * abs(a['count'] - bb['count']) / max(a['count'], bb['count'])
                        if pc > s['shape_side_pct']:
                            small = u if a['count'] < bb['count'] else o
                            self.flag('check', 'tooth shape and segmentation', '%s\'s crown has %d%% less surface than %s\'s: part of it may be cut off or joined to its neighbour.' % (tname(small), pc, tname(o if small == u else u)), small)
                nm = MD_NORM[arch_of(u)].get(num(u))
                if nm and 100 * abs(a['width'] - nm) / nm > s['width_norm_pct']:
                    self.flag('check', 'tooth shape and segmentation', '%s crown is %s mm wide; usual is about %s mm: check its segmentation.' % (tname(u), mm(a['width']), mm(nm)), u)
        shape_why = '' if (shapes or (by_vt and not cannot)) else 'crown sizes not measured: ' + (why or 'no reason given')
        if not ran: return self.done('tooth shape and segmentation', b, self.need_teeth() + ('; ' + shape_why if shape_why else ''))
        if shape_why and len(self.findings) == b:
            # (never a clean "ok" on a rule half of which did not run - 12/16/2026)
            return self.done('tooth shape and segmentation', b, shape_why + ' (impossible torque and tip were checked: none)')
        self.done('tooth shape and segmentation', b)
        if shape_why: self.rules[-1]['why'] = 'partly: ' + shape_why

    def rule_teeth_limits(self):
        s = self.s
        for rule, fn in (('second molars', self._sevens), ('total intrusion', self._intr), ('total extrusion', self._extr), ('total rotation', self._rot), ('upper expansion', self._upexp)):
            b = len(self.findings); why = self.need_teeth()
            if why: self.done(rule, b, why); continue
            fn(); self.done(rule, b)
    def _sevens(self):
        for u, m in sorted(self.mv.items()):
            if num(u) != 7: continue
            t = m['total']; sd = side(u)
            if self.side_plan(sd)['distalize'] and arch_of(u) == 'upper': continue
            d = math.sqrt(t['mesial'] ** 2 + t['facial'] ** 2 + t['vertical'] ** 2)
            if d > self.s['second_molar_mm']: self.flag('check', 'second molars', '%s moves %s mm in all (most %s mm).' % (tname(u), mm(d), mm(self.s['second_molar_mm'])), u)
            if abs(t['rotation']) > self.s['second_molar_rot_deg']: self.flag('check', 'second molars', '%s rotates %s° (most %s°).' % (tname(u), dg(t['rotation']), dg(self.s['second_molar_rot_deg'])), u)
    def _intr(self):
        for u, m in sorted(self.mv.items()):
            v = -m['total']['vertical']; lim = self.s['intrude_%s_mm' % kind_of(u)]
            if v > lim: self.flag('check', 'total intrusion', '%s intrudes %s mm in all (most for a %s %s mm).' % (tname(u), mm(v), kind_of(u), mm(lim)), u)
    def _extr(self):
        for u, m in sorted(self.mv.items()):
            v = m['total']['vertical']; lim = self.s['extrude_%s_mm' % kind_of(u)]
            if v > lim: self.flag('check', 'total extrusion', '%s extrudes %s mm in all (most for a %s %s mm) - extrusion is the hardest aligner movement.' % (tname(u), mm(v), kind_of(u), mm(lim)), u)
    def _rot(self):
        for u, m in sorted(self.mv.items()):
            if num(u) >= 7: continue
            v = m['total']['rotation']; lim = self.s['rotate_%s_deg' % kind_of(u)]
            if abs(v) > lim: self.flag('check', 'total rotation', '%s rotates %s° in all (most for a %s %s°).' % (tname(u), dg(v), kind_of(u), dg(lim)), u)
    def _upexp(self):
        lim = (fnum(limits(self.case).get('expand')) or 1.0) + self.s['upper_expand_tol_mm']
        over = [(u, m['total']['facial']) for u, m in sorted(self.mv.items()) if arch_of(u) == 'upper' and 3 <= num(u) <= 7 and m['total']['facial'] > lim]
        if over: self.flag('check', 'upper expansion', 'Upper teeth move facially past the case\'s expansion limit (%s mm a side): %s. The lower has a WALA rule; the upper only follows it.' % (
            mm(lim - self.s['upper_expand_tol_mm']), ', '.join('%s %s mm' % (tname(u), mm(v)) for u, v in over)), arch='upper')

    def rule_bite(self):
        st = setups(self.case); s = self.s
        # overbite
        b = len(self.findings)
        ob = ((st.get('upper') or {}).get('ob_aim') or {}) if isinstance(st.get('upper'), dict) else {}
        after = fnum(ob.get('after')) if isinstance(ob, dict) else None
        if after is None: self.done('overbite range', b, 'the plan sends no finished overbite')
        else:
            if after > s['overbite_max_pct']: self.flag('check', 'overbite range', 'Finished overbite is %s%% of the lower incisor (most %s%%).' % (dg(after), dg(s['overbite_max_pct'])))
            if after < s['overbite_min_pct']: self.flag('check', 'overbite range', 'Finished overbite is %s%% (least %s%%).' % (dg(after), dg(s['overbite_min_pct'])))
            self.done('overbite range', b)
        # overjet
        b = len(self.findings)
        oj = None
        for a in ('upper', 'lower'):
            cf = (st.get(a) or {}).get('canine_first') if isinstance(st.get(a), dict) else None
            if isinstance(cf, dict) and isinstance(cf.get('after'), dict) and fnum(cf['after'].get('overjet')) is not None: oj = fnum(cf['after']['overjet']); break
        if oj is None: self.done('overjet max', b, 'the plan sends no finished overjet')
        else:
            if oj > s['overjet_max_mm']: self.flag('check', 'overjet max', 'Finished overjet is %s mm (most %s mm).' % (mm(oj), mm(s['overjet_max_mm'])))
            self.done('overjet max', b)
        # arch IPR
        b = len(self.findings); got = False
        for a in ('upper', 'lower'):
            t = fnum((st.get(a) or {}).get('ipr_total')) if isinstance(st.get(a), dict) else None
            if t is None: continue
            got = True
            if t > s['arch_ipr_max_mm']: self.flag('check', 'arch IPR total', 'The %s arch has %s mm of IPR in all (most %s mm).' % (a, mm(t), mm(s['arch_ipr_max_mm'])), arch=a)
        self.done('arch IPR total', b, '' if got else 'the plan sends no IPR totals')
        # U1-SN / IMPA lower limits
        b = len(self.findings); got = False
        for a in ('upper', 'lower'):
            ce = (st.get(a) or {}).get('ceph') if isinstance(st.get(a), dict) else None
            fin = ce.get('finish') if isinstance(ce, dict) else None
            if isinstance(fin, dict):
                for k, v in fin.items():
                    v = fnum(v)
                    if v is None: continue
                    if re.search(r'u1', k, re.I): got = True
                    if re.search(r'u1', k, re.I) and v < s['u1sn_min']: self.flag('check', 'U1-SN / IMPA low end', 'Finished U1-SN is %s° (least %s°).' % (dg(v), dg(s['u1sn_min'])), arch='upper')
                    if re.search(r'impa|l1', k, re.I): got = True
                    if re.search(r'impa|l1', k, re.I) and v < s['impa_min']: self.flag('check', 'U1-SN / IMPA low end', 'Finished IMPA is %s° (least %s°).' % (dg(v), dg(s['impa_min'])), arch='lower')
            elif fnum(fin) is not None: got = True
        self.done('U1-SN / IMPA low end', b, '' if got else 'no ceph tracing for this case')

    def rule_aligners(self):
        b = len(self.findings); counts = {}
        for f in self.check.get('findings') or []:
            if not isinstance(f, dict) or f.get('rule') != 'aligners': continue
            m = re.search(r'about (\d+) aligners(?: \((.*?)\))?', str(f.get('text', '')))
            if m: counts[f.get('arch')] = (int(m.group(1)), m.group(2) or '')
        al = self.check.get('aligners')             # (the checker's own counts, 12/16/2026: with models too)
        if isinstance(al, dict):
            for a, v in al.items():
                if not isinstance(v, dict) or a in counts: continue
                n = v.get('models') if v.get('models_in_date') and v.get('models') else v.get('need')
                if isinstance(n, (int, float)) and n > 0: counts[a] = (int(n), ('the models on file' if v.get('models_in_date') and v.get('models') else (v.get('by') or '')))
        if not counts: return self.done('aligner count', b, 'the checker sent no aligner counts')
        for a, (n, why) in counts.items():
            if n > self.s['aligners_max']: self.flag('check', 'aligner count', 'The %s needs about %d aligners (most %d)%s.' % (a, n, self.s['aligners_max'], ', set by ' + why if why else ''), arch=a)
        if len(counts) == 2:
            (a1, (n1, w1)), (a2, (n2, w2)) = sorted(counts.items(), key=lambda kv: -kv[1][0])
            if n2 and n1 >= 10 and n1 / n2 >= self.s['aligners_ratio']:
                self.flag('check', 'aligner count', 'The %s needs about %d aligners and the %s %d: one tooth sets the length (%s) - check that tooth first.' % (a1, n1, a2, n2, w1 or '?'), arch=a1)
        self.done('aligner count', b)

    def run(self):
        self.rule_anchorage(); self.rule_shape(); self.rule_refinement(); self.rule_goals()
        self.rule_teeth_limits(); self.rule_bite(); self.rule_aligners()
        return self.result()

    def result(self):
        lv = {'break': 0, 'check': 1}
        self.findings.sort(key=lambda f: (lv.get(f['level'], 2), f['rule']))
        own = [f for f in (self.check.get('findings') or []) if isinstance(f, dict)]
        own_break = any(f.get('level') == 'break' for f in own); own_check = any(f.get('level') == 'check' for f in own)
        not_checked = [r['rule'] for r in self.rules if r['status'] == 'not checked'] + \
            ['%s (Virtual Tech)' % f.get('rule') for f in own if f.get('level') == 'cannot']
        if not self.mv: verdict, why = 'not checked', 'the checker sent no per-tooth numbers, so nothing per tooth was checked - this is not a clean plan'
        elif any(f['level'] == 'break' for f in self.findings) or own_break: verdict, why = 'problems', 'something here is not realistic as planned'
        elif self.findings or own_check: verdict, why = 'needs a look', 'nothing breaks, but some things need your eye'
        else: verdict, why = 'clean', 'every rule that could run passed'
        return {'v': VER, 'verdict': verdict, 'why': why, 'findings': self.findings, 'rules': self.rules, 'notChecked': not_checked,
                'sides': {sd: self.side_plan(sd) for sd in ('right', 'left')},
                'settings': {k: v for k, v in self.s.items()}, 'changed': {k: v for k, v in self.s.items() if defaults().get(k) != v}}

def review(check, case, settings=None, case_dir=None, folder=None):
    """the bridge calls this: check = checkcorrect.py check --json; case = case.json; settings = merged settings"""
    return Review(check, case, settings or defaults(), case_dir, folder).run()

def words(res):
    out = ['Second eye: %s - %s' % (res['verdict'].upper(), res['why'])]
    for f in res['findings']: out.append('  [%s] %s: %s' % (f['level'], f['rule'], f['text']))
    for r in res['rules']:
        if r['status'] == 'not checked': out.append('  (not checked) %s: %s' % (r['rule'], r['why']))
    for r in res['notChecked']:
        if r.endswith('(Virtual Tech)'): out.append('  (not checked) %s' % r)
    return '\n'.join(out)

def main(argv):
    import argparse
    ap = argparse.ArgumentParser(description='NLO VT Second Eye: a second look at a Virtual Tech plan (reads only)')
    ap.add_argument('case', nargs='?'); ap.add_argument('--root', default=r'C:\NLO\nlo-virtualtech')
    ap.add_argument('--json', action='store_true'); ap.add_argument('--probe', action='store_true'); ap.add_argument('--defaults', action='store_true')
    ap.add_argument('--check-file', default='', help='use a saved checkcorrect.py check --json result instead of running it')
    ap.add_argument('--case-file', default='', help='use a saved case.json')
    ap.add_argument('--settings', default='', help='settings file (NLO VT Bridge\'s second-eye-settings.json)')
    a = ap.parse_args(argv)
    if a.defaults:
        for k, v in SETTINGS.items(): print('%-26s %-6s %s' % (k, v[0], v[3]))
        for k, v in CASE_ONLY.items(): print('%-26s %-6s %s (per case)' % (k, v[0], v[2]))
        return 0
    if not a.case and not (a.check_file and a.case_file): ap.error('give a case folder')
    case_dir = os.path.join(a.root, 'cases', a.case) if a.case else None
    if a.probe:
        res, why = read_shapes(case_dir, a.case, probe=True); print(json.dumps({'shapes': res, 'why': why}, indent=1)); return 0
    case = json.load(open(a.case_file, encoding='utf-8-sig')) if a.case_file else json.load(open(os.path.join(case_dir, 'case.json'), encoding='utf-8-sig'))
    if a.check_file: check = json.load(open(a.check_file, encoding='utf-8-sig'))
    else:
        import subprocess
        r = subprocess.run([sys.executable, os.path.join(a.root, 'tools', 'checkcorrect.py'), 'check', a.case, '--json'], cwd=a.root, capture_output=True)
        out = r.stdout.decode('utf-8', 'replace'); i = out.find('{'); check = json.loads(out[i:]) if i >= 0 else {}
    st = json.load(open(a.settings, encoding='utf-8')) if a.settings and os.path.isfile(a.settings) else {}
    res = review(check, case, merge_settings(st.get('all') if 'all' in st else st), case_dir, a.case)
    print(json.dumps(res, indent=1) if a.json else words(res))
    return 0

if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
