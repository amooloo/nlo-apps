#!/usr/bin/env python3
"""Tests for nlo_vt_second_eye.py and its use in nlo-vt-bridge.py. Synthetic cases only - no patient data.
Run: python3 tools/vt-tests/test_second_eye.py"""
import base64, importlib.util, json, os, struct, sys, tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
sys.path.insert(0, ROOT)
import nlo_vt_second_eye as S

spec = importlib.util.spec_from_file_location('bridge', os.path.join(ROOT, 'nlo-vt-bridge.py'))
B = importlib.util.module_from_spec(spec); spec.loader.exec_module(B)

fails = 0
def ok(cond, what):
    global fails
    print(('PASS ' if cond else 'FAIL ') + what)
    if not cond: fails += 1

def tooth(m=0, f=0, v=0, tip=0, tq=0, rot=0, hand=None):
    return {'total': {'mesial': m, 'facial': f, 'vertical': v, 'tip': tip, 'torque': tq, 'rotation': rot}, 'hand': hand or {}}
def plan(upper=None, lower=None, findings=None):
    up = {str(u): tooth() for u in range(2, 16)}; lo = {str(u): tooth() for u in range(18, 32)}
    up.update({str(k): v for k, v in (upper or {}).items()}); lo.update({str(k): v for k, v in (lower or {}).items()})
    return {'case': 'x', 'findings': findings or [], 'warnings': [], 'missing': [], 'teeth': {'upper': up, 'lower': lo}}
CASE = {'kind': 'full', 'goals': '', 'limits': {'expand': 1}, 'bite_facts': {'cls': {'right': {'auto': 'I', 'chosen': 'auto'}, 'left': {'auto': 'II', 'chosen': 'auto'}}},
        'setups': {'lower': {'ipr_total': 0, 'ipr_sides': {}, 'distal': {}}, 'upper': {'ipr_total': 0, 'ipr_sides': {}, 'distal': {},
                   'ob_aim': {'after': 30}, 'canine_first': {'after': {'overjet': 2.0}}}}}
def rules(r, rule): return [f for f in r['findings'] if f['rule'] == rule]

# --- tooth numbers
ok(S.tname(19) == 'LL6' and S.tname(30) == 'LR6' and S.tname(3) == 'UR6' and S.tname(14) == 'UL6', 'tooth names')
ok(S.tno('LL5') == 20 and S.tno('UR1') == 8 and S.other_side(20) == 29, 'tooth numbers and the other side')

# --- 1. Class II / anchorage: lower left back teeth forward, nothing planned (the pattern Dr. A caught)
fwd = {19: tooth(m=1.4), 20: tooth(m=1.0), 21: tooth(m=1.4), 18: tooth(m=1.3), 22: tooth(m=0.9)}
r = S.review(plan(lower=fwd), CASE)
cl = rules(r, 'Class II / anchorage')
ok(r['verdict'] == 'problems', 'lower left forward with no mechanics: verdict problems')
ok(any(f['level'] == 'break' and 'Lower left back teeth come forward' in f['text'] for f in cl), '... flags the lower left back teeth')
ok(any('left molar relation' in f['text'] for f in cl), '... flags the left molar relation change')
ok(not any('right' in f['text'].split(':')[0] for f in cl), '... nothing on the right')
ok('Class II (Virtual Tech)' in cl[0]['text'], '... names the Class and where it came from')
# with Class II elastics set on the left, the same plan passes that rule
r2 = S.review(plan(lower=fwd), CASE, S.merge_settings({'elastics_left': True}))
ok(not rules(r2, 'Class II / anchorage'), 'with left elastics set for the case: no Class II / anchorage finding')
# a looser limit for all cases also works
r3 = S.review(plan(lower={19: tooth(m=0.8)}), CASE, S.merge_settings({'lower_back_forward_mm': 1.0, 'class_change_mm': 1.0}))
ok(not rules(r3, 'Class II / anchorage'), 'raised limits: 0.8 mm passes')
# IPR behind the canine on that side makes room; IPR at the front does not
ipr = lambda sides: dict(CASE, setups=dict(CASE['setups'], lower={'ipr_total': 1, 'ipr_sides': sides}))
ok(not any('Lower left back' in f['text'] for f in rules(S.review(plan(lower={19: tooth(m=1.2)}), ipr({'left back': 1.0})), 'Class II / anchorage')), '1 mm of left back IPR: 1.2 mm forward passes')
ok(any('Lower left back' in f['text'] for f in rules(S.review(plan(lower={19: tooth(m=1.2)}), ipr({'left front': 1.0})), 'Class II / anchorage')), '1 mm of left front IPR: 1.2 mm forward still flagged')
# upper molars going back with no distalization
r4 = S.review(plan(upper={3: tooth(m=-1.2)}), CASE)
ok(any('Upper right back teeth go back' in f['text'] for f in rules(r4, 'Class II / anchorage')), 'upper molar distal with no distalization: flagged')
r5 = S.review(plan(upper={3: tooth(m=-1.2)}), CASE, S.merge_settings({'distalize_right': True}))
ok(not any('go back' in f['text'] for f in rules(r5, 'Class II / anchorage')), '... allowed once distalization is set on that side')

# --- 2. no per-tooth numbers: never clean
r = S.review({'case': 'x', 'findings': [], 'teeth': {}}, CASE)
ok(r['verdict'] == 'not checked', 'no per-tooth numbers: verdict not checked')
ok(all(x['status'] != 'ok' for x in r['rules'] if x['rule'] in ('Class II / anchorage', 'second molars', 'total intrusion')), '... and those rules say not checked, not ok')
r = S.review(None, CASE)
ok(r['verdict'] == 'not checked', 'checker failed (no result): not checked')

# --- 3. tooth shape and segmentation
r = S.review(plan(lower={20: tooth(tq=-35), 29: tooth(tq=-52)}), CASE)
sh = rules(r, 'tooth shape and segmentation')
ok(len([f for f in sh if f['level'] == 'break']) == 2 and 'LL5' in sh[0]['text'] + sh[1]['text'], 'impossible torque on two premolars: two segmentation breaks')
r = S.review(plan(lower={20: tooth(tq=-12)}), CASE)
ok(not rules(r, 'tooth shape and segmentation'), '12 degrees of torque on a premolar is not flagged')
r = S.review(plan(findings=[{'level': 'check', 'tooth': 20, 'rule': 'fa', 'text': "LL5's FA point can't be read"}]), CASE)
ok(rules(r, 'tooth shape and segmentation'), "Virtual Tech's own note about a tooth is passed on")

# crown sizes from a synthetic setup view (float32 points, base64)
def box(cx, w, d=7.0, h=7.0, n=6):
    pts = []
    for i in range(n):
        for j in range(n):
            for k in range(n):
                pts += [cx - w / 2 + w * i / (n - 1), -d / 2 + d * j / (n - 1), h * k / (n - 1)]
    return base64.b64encode(struct.pack('<%df' % len(pts), *pts)).decode()
with tempfile.TemporaryDirectory() as td:
    cd = os.path.join(td, 'demo-case'); os.makedirs(os.path.join(cd, 'setupview'))
    lower = []; x = -40.0
    widths = {18: 10.4, 19: 11.0, 20: 5.2, 21: 7.0, 22: 6.8, 23: 5.9, 24: 5.3, 25: 5.3, 26: 5.9, 27: 6.8, 28: 7.0, 29: 7.1, 30: 11.0, 31: 10.4}
    for u in range(18, 32):
        w = widths[u]; lower.append({'u': u, 'cc': [x + w / 2, 0, 3.5], 'axis': [0, 0, 1], 'cap_f': box(x + w / 2, w)}); x += w + 0.3
    json.dump({'teeth': lower}, open(os.path.join(cd, 'setupview', 'demo-case_lower_setup.json'), 'w'))
    shapes, why = S.read_shapes(cd, 'demo-case')
    ok(shapes and abs(shapes[19]['width'] - 11.0) < 0.05, 'crown width measured from the setup view (LL6 11.0 mm)')
    r = S.review(plan(), CASE, None, cd, 'demo-case')
    sh = rules(r, 'tooth shape and segmentation')
    ok(any(f['level'] == 'break' and f['name'] == 'LL5' and 'width' in f['text'] for f in sh), 'LL5 much narrower than LR5: flagged as a split problem')
    ok(not any(f['name'] in ('LL6', 'LR6', 'LL4') for f in sh), '... normal teeth are not flagged')
    pr, _ = S.read_shapes(cd, 'demo-case', probe=True)
    ok(pr['measured'] == 14 and 'keys' in pr['sample'][0], '--probe reports keys and sizes only')
    r = S.review(plan(), CASE, None, os.path.join(td, 'nothing'), 'nothing')
    ok(any(x['rule'] == 'tooth shape and segmentation' and x['status'] == 'not checked' and 'crown sizes not measured' in (x['why'] or '') for x in r['rules']), 'no setup view: shape check is never a clean ok: not checked, and why (12/16/2026)')
    # (12/16/2026) the checker measures the crowns itself: its "shapes" and its "segmentation" lines are used, not measured again
    pv = plan(findings=[{'level': 'check', 'arch': 'lower', 'tooth': 20, 'rule': 'segmentation', 'text': 'its built crown is 9.0 mm wide, but the plan lines it up as a 6.5 mm tooth'}])
    pv['shapes'] = {'lower': {'20': {'w': 9.0, 'd': 7.7, 'h': 6.4, 'half2': 6.5}}, 'upper': {}}
    rv = S.review(pv, CASE, None, None, None)
    ok(any('9.0 mm wide' in f['text'] and f['level'] == 'check' for f in rules(rv, 'tooth shape and segmentation')), "the checker's segmentation line is passed on, to look at")
    ok(any(x['rule'] == 'tooth shape and segmentation' and x['status'] == 'flagged' and not x['why'] for x in rv['rules']), "with the checker's crown sizes the shape rule is whole (no 'not measured')")
    pv2 = plan(); pv2['shapes'] = {'lower': {'20': {'w': 7.0, 'd': 7.7, 'h': 6.4, 'half2': 6.9}}}
    ok(any(x['rule'] == 'tooth shape and segmentation' and x['status'] == 'ok' and not x['why'] for x in S.review(pv2, CASE, None, None, None)['rules']), "crown sizes measured and nothing off: ok")
    pv3 = plan(findings=[{'level': 'cannot', 'arch': 'lower', 'tooth': None, 'rule': 'segmentation', 'text': 'the crowns could not be measured (ValueError: x)'}]); pv3['shapes'] = {'upper': {'8': {'w': 8.8, 'd': 7.9, 'h': 9.5, 'half2': 8.4}}, 'lower': {}}
    ok(any(x['rule'] == 'tooth shape and segmentation' and x['status'] == 'not checked' and 'could not be measured' in (x['why'] or '') for x in S.review(pv3, CASE, None, None, None)['rules']), "an arch the checker could not measure: not checked, with its reason")
    pa = plan(); pa['aligners'] = {'upper': {'need': 6, 'by': '#7 UR2 rotation', 'models': 10, 'models_in_date': True}, 'lower': {'need': 45, 'by': '#29 LR5 torque', 'models': None, 'models_in_date': False}}
    ra = S.review(pa, CASE, None, None, None)
    ok(any(x['rule'] == 'aligner count' and x['status'] == 'flagged' for x in ra['rules']) and any('45 aligners' in f['text'] for f in rules(ra, 'aligner count')), "aligner counts taken from the checker's own numbers (models or limits)")


# --- 4. refinement teeth the goals don't name, and goals not done
REF = dict(CASE, kind='finishing', refinement=2, goals='Move LR2 M out and add buccal crown torque of UL3.')
r = S.review(plan(upper={11: tooth(tq=0)}, lower={26: tooth(rot=11), 19: tooth(m=0.6), 4: tooth()}), REF)
ref = rules(r, "refinement: teeth the goals don't name"); gl = rules(r, 'goals done')
ok(ref and 'LL6' in ref[0]['text'] and 'LR2' not in ref[0]['text'].split('but')[1], 'refinement: LL6 moving is flagged, LR2 (named) is not')
ok(any('torque on UL3' in f['text'] for f in gl), 'goals: UL3 torque asked for but not planned')
ok(not any('LR2' in f['text'] for f in gl), 'goals: LR2 rotation done')
g = S.parse_goals('Intrude upper incisors 1mm; tip LL3 distally, #19 mesial')
ok(g.get(8) == {'intrusion'} and g.get(9) == {'intrusion'} and 'tip' in g.get(22, set()) and g.get(19) == {'ap'}, 'goal words: groups, tooth names and numbers')
r = S.review(plan(), dict(CASE, kind='finishing', refinement=1, goals=''))
ok(any(x['rule'].startswith('refinement') and x['status'] == 'not checked' for x in r['rules']), 'a refinement with no goals is not checked (and says to write them)')

# --- 5. the other limits
r = S.review(plan(upper={2: tooth(m=1.2, f=1.0, rot=12), 4: tooth(f=1.6), 8: tooth(v=-2.5), 7: tooth(v=1.8)}, lower={27: tooth(rot=30)}),
             dict(CASE, setups={'upper': {'ipr_total': 3.4, 'ob_aim': {'after': 55}, 'canine_first': {'after': {'overjet': 4.2}}},
                                'lower': {'ipr_total': 1, 'ceph': {'finish': {'impa': 80}}}}))
names = {f['rule'] for f in r['findings']}
for rule in ('second molars', 'total intrusion', 'total extrusion', 'total rotation', 'upper expansion', 'overbite range', 'overjet max', 'arch IPR total', 'U1-SN / IMPA low end'):
    ok(rule in names, 'flags: ' + rule)
r = S.review(plan(findings=[{'level': 'check', 'arch': 'lower', 'rule': 'aligners', 'text': 'about 35 aligners (#29 LR5 torque)'},
                            {'level': 'check', 'arch': 'upper', 'rule': 'aligners', 'text': 'about 7 aligners'}]), CASE)
ok(any('one tooth sets the length' in f['text'] for f in rules(r, 'aligner count')), 'aligners: one arch 5x the other is flagged')
r = S.review(plan(), CASE)
ok(r['verdict'] == 'clean' and any(x['status'] == 'not checked' for x in r['rules']), 'a quiet plan is clean, and still lists what was not checked')

# --- 6. settings
c, bad = S.check_settings({'lower_back_forward_mm': 0.8, 'class_left': 'II', 'elastics_left': True}, True)
ok(not bad and c['class_left'] == 'II', 'settings: per case values accepted')
ok(S.check_settings({'class_left': 'II'}, False)[1], 'settings: Class is per case only')
ok(S.check_settings({'lower_back_forward_mm': 99}, False)[1], 'settings: out of range refused')
ok(S.check_settings({'rm -rf': 1}, False)[1], 'settings: unknown name refused')
ok(S.merge_settings({'overjet_max_mm': 4.0}, {'overjet_max_mm': None})['overjet_max_mm'] == 3.5, 'settings: null puts the default back')
ok(not [k for k in S.defaults() if B.DROP_KEYS.search(k)], 'every setting name survives the bridge scrubber')

# --- 7. the bridge: second eye in each case's summary, and a queued settings change
with tempfile.TemporaryDirectory() as td:
    vt = os.path.join(td, 'vt'); app = os.path.join(td, 'app'); os.makedirs(os.path.join(vt, 'tools')); os.makedirs(app)
    cd = os.path.join(vt, 'cases', 'demo-patient-20261216-1'); os.makedirs(cd)
    json.dump(CASE, open(os.path.join(cd, 'case.json'), 'w'))
    json.dump(plan(lower=fwd), open(os.path.join(td, 'check.json'), 'w'))
    open(os.path.join(vt, 'tools', 'checkcorrect.py'), 'w').write(
        'import sys\nprint(open(%r).read())\nsys.exit(0)\n' % os.path.join(td, 'check.json'))
    b = B.Bridge(app, vt, log=lambda m: None); b.cfg = {'salt': 'test'}
    sent = []; done = []
    b.send_case = lambda folder, sig, dry=False: (b.key_of(folder), b.summary(folder, sig)[1]) if not sent.append(folder) else None
    b.finish = lambda rid, folder, res: done.append(res)
    key, body = b.summary('demo-patient-20261216-1', (0, 0))
    se = body.get('secondEye') or {}
    ok(se.get('verdict') == 'problems' and any(f['rule'] == 'Class II / anchorage' for f in se['findings']), 'bridge: each case summary carries the second eye')
    ok(all(k in se for k in ('rules', 'notChecked', 'settings', 'sides')), 'bridge: rules, not-checked list, settings and sides survive the scrubber')
    b.apply('q1', 'demo-patient-20261216-1', {'ops': [{'op': 'second-eye', 'scope': 'case', 'set': {'elastics_left': True, 'class_left': 'II'}}]})
    st = json.load(open(os.path.join(app, 'second-eye.json')))
    ok(done[-1]['ok'] and st['cases'][key] == {'elastics_left': True, 'class_left': 'II'}, 'bridge: a case setting is saved in its own folder, not the case')
    ok(not any(f['rule'] == 'Class II / anchorage' for f in done[-1]['after']['secondEye']['findings']), 'bridge: the case is checked again with the new setting')
    ok(done[-1]['steps'][0]['before'] == {'elastics_left': None, 'class_left': None}, 'bridge: the result says what it was before')
    ok(sorted(os.listdir(cd)) == ['case.json'], 'bridge: nothing written in the case folder')
    b.apply('q2', None, {'ops': [{'op': 'second-eye', 'scope': 'all', 'set': {'overjet_max_mm': 4}}]})
    ok(done[-1]['ok'] and json.load(open(os.path.join(app, 'second-eye.json')))['all'] == {'overjet_max_mm': 4.0}, 'bridge: an all-cases setting is saved')
    b.apply('q3', 'demo-patient-20261216-1', {'ops': [{'op': 'second-eye', 'scope': 'all', 'set': {'class_left': 'II'}}]})
    ok(not done[-1]['ok'] and done[-1]['why'] == 'refused', 'bridge: a per-case setting for all cases is refused')
    b.apply('q4', 'demo-patient-20261216-1', {'ops': [{'op': 'second-eye', 'scope': 'case', 'set': {'x': 1}}, {'op': 'undo'}]})
    ok(not done[-1]['ok'], 'bridge: a settings change never rides with plan changes')
    b.apply('q5', 'demo-patient-20261216-1', {'ops': [{'op': 'export'}]})
    ok(not done[-1]['ok'] and done[-1]['why'] == 'refused', 'bridge: other ops still refused as before')
    # pictures (1.3): Virtual Tech's own tools\\snapshot.py, read only, alone, sealed back like any answer
    b.apply('q6', 'demo-patient-20261216-1', {'ops': [{'op': 'look', 'arch': 'lower', 'view': 'occlusal'}]})
    ok(not done[-1]['ok'] and 'snapshot.py' in done[-1].get('note', ''), 'bridge: a picture is refused when Virtual Tech has no snapshot.py')
    open(os.path.join(vt, 'tools', 'snapshot.py'), 'w').write(
        'import sys, json\na = sys.argv[1:]\nopen(a[3], "wb").write(b"\\xff\\xd8" + json.dumps(a[:3] + a[4:]).encode() + b"\\xff\\xd9")\n')
    before = sorted(os.listdir(cd))
    b.apply('q7', 'demo-patient-20261216-1', {'ops': [{'op': 'look', 'arch': 'lower', 'view': 'tooth', 'teeth': ['ll5', 'LR5']}]})
    pic = (done[-1].get('pictures') or [{}])[0]; drawn = base64.b64decode(pic.get('jpeg', '')) if pic else b''
    ok(done[-1]['ok'] and done[-1].get('look') and pic.get('teeth') == ['LL5', 'LR5'] and drawn[:2] == b'\xff\xd8', 'bridge: a picture is drawn and sent back')
    ok(json.loads(drawn[2:-2].decode()) == ['demo-patient-20261216-1', 'lower', 'tooth', '--teeth', '20,29'], 'bridge: snapshot.py gets the case, arch, view and the teeth as numbers (LL5 = 20, LR5 = 29)')
    ok(sorted(os.listdir(cd)) == before and not os.listdir(os.path.join(app, 'look')), 'bridge: a picture writes nothing in the case folder and leaves no file behind')
    for bad, why in (({'op': 'look', 'arch': 'lower', 'view': 'tooth'}, 'the tooth view without a tooth'), ({'op': 'look', 'arch': 'upper', 'view': 'occlusal', 'teeth': ['LL5']}, 'a lower tooth on the upper arch'),
                     ({'op': 'look', 'arch': 'lower', 'view': '../scans'}, 'a view that is not one of its five'), ({'op': 'look', 'arch': 'both', 'view': 'front'}, 'an arch that is not upper or lower')):
        b.apply('q8', 'demo-patient-20261216-1', {'ops': [bad]}); ok(not done[-1]['ok'] and done[-1]['why'] == 'refused' and not done[-1].get('pictures'), 'bridge: a picture request is refused for ' + why)
    b.apply('q9', 'demo-patient-20261216-1', {'ops': [{'op': 'look', 'arch': 'lower', 'view': 'front'}, {'op': 'undo'}]})
    ok(not done[-1]['ok'] and done[-1]['why'] == 'refused', 'bridge: a picture never rides with a plan change')
    b.apply('q10', 'demo-patient-20261216-1', {'ops': [{'op': 'look', 'arch': 'lower', 'view': 'front'}] * 4})
    ok(not done[-1]['ok'] and done[-1]['why'] == 'refused', 'bridge: at most three pictures a request')
    open(os.path.join(vt, 'tools', 'snapshot.py'), 'w').write('import sys\nopen(sys.argv[4], "wb").write(b"\\xff\\xd8" + b"x" * 400000)\n')
    b.apply('q11', 'demo-patient-20261216-1', {'ops': [{'op': 'look', 'arch': 'lower', 'view': 'front'}]})
    ok(not done[-1]['ok'] and not done[-1]['pictures'] and '300 KB' in done[-1]['steps'][0]['out'], 'bridge: a picture over 300 KB is not sent')
    # after an update, every case is checked again (not only the ones whose plan changes)
    json.dump({'cases': {'demo-patient-20261216-1': {'sig': 123.0, 'key': key}}, 'done': [], 'started': {}, 'kid': '', 'ver': '1.1/1.0'}, open(os.path.join(app, 'state.json'), 'w'))
    b2 = B.Bridge(app, vt, log=lambda m: None)
    ok(b2.state['cases']['demo-patient-20261216-1']['sig'] == 0 and b2.state['ver'] == B.run_ver(), 'bridge: a new version checks every case again')
    b2.state['cases']['demo-patient-20261216-1']['sig'] = 123.0; b2.save_state()
    ok(B.Bridge(app, vt, log=lambda m: None).state['cases']['demo-patient-20261216-1']['sig'] == 123.0, 'bridge: the same version does not check every case again')
    # the stop file
    ok(B.stop_running(app, wait_s=1) is False and not os.path.exists(B.stop_file(app)), 'bridge: --stop with none running cleans up after itself')

print('\n%s (%d failed)' % ('ALL PASSED' if not fails else 'FAILED', fails))
sys.exit(1 if fails else 0)
