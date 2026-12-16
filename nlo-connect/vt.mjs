// NLO Connect: Virtual Tech (Dr. A's aligner setup app on the lab PC). Amir, 14 Dec 2026: "I'll tell you, hey, I check this
// setup and then get an answer ... your setup is ready. Here's a summary of it, and I can check it and then either approve it
// or make" changes - without the Allow prompts of working on the lab PC directly.
// NLO VT Bridge (nlo-vt-bridge.py, on the lab PC) runs Virtual Tech's own checker (tools\checkcorrect.py) on every case whose
// plan changes and leaves the result here sealed to NLO Connect's key (vtRpt/{case key}); its own public key and when it last
// checked in are at vtLab/lab. A correction Dr. A approves is queued here (vtq/{id}, sealed to the lab PC's key) and the bridge
// runs it with checkcorrect.py's own commands (each backs up the case first), checks the case again and answers once
// (vtr/{id}). Only plan numbers leave the lab PC: no scans, pictures or models. Patients are first name and last initial.
// Second eye (16 Dec 2026, Amir: "I need the checker to be my second eye! build as much into it as possible"): the bridge also
// runs nlo_vt_second_eye.py right after the checker (Class II / anchorage, tooth shape and segmentation, refinement teeth the
// goals don't name, goals not done, and his other limits) and sends it as secondEye. Every case gets one verdict - problems,
// needs a look, clean, or not checked - and a plan with no per-tooth numbers is "not checked", never clean. Its limits are
// settings he changes with vt_second_eye_set (queued like a correction; never touches the plan).
// Pictures (16 Dec 2026, Amir: yes to "tooth-model snapshots (no name, no face)" so Claude can see a bad split or trim line
// without being linked to the lab PC): vt_look queues a read-only "look" the same way; the bridge (1.3) runs Virtual Tech's own
// tools\snapshot.py - the plan's teeth alone, drawn from the plan's file - and sends the JPEG back sealed in vtr/{id}. Still
// never the scans, the patient's photo, models or a screenshot.
import { gunzipSync } from 'node:zlib';
import { randId, openFrom, sealJSONTo } from './lib.mjs';

const TOOTH = /^[UL][LR][1-8]$/, FIELD = /^[a-z][a-z_-]{0,23}$/;
const STALE_MIN = 15;

export function addVtTools({ tool, S, store, cfg, priv, now, logVt }) {
  async function lab() {
    const d = await store.get('vtLab/lab'); if (!d) return null;
    const at = typeof d.data.at === 'number' ? d.data.at : Date.parse(d.data.at || '') || 0;
    return { pub: d.data.pub, kid: String(d.data.kid || ''), ver: String(d.data.ver || ''), pc: String(d.data.pc || ''), cases: d.data.cases, err: String(d.data.err || ''), at,
      lastSeen: at ? new Date(at).toISOString() : '', minutesAgo: at ? Math.round((now() - at) / 60000) : null };
  }
  const labState = l => !l ? { lab: 'not set up', note: 'NLO VT Bridge has not checked in from the lab PC yet. It is set up once on the lab PC (python nlo-vt-bridge.py --install, as the Laboratory user).' }
    : { lab: l.minutesAgo != null && l.minutesAgo <= STALE_MIN ? 'online' : 'offline', labLastSeen: l.lastSeen, labMinutesAgo: l.minutesAgo, labProblem: l.err || undefined,
      note: l.minutesAgo != null && l.minutesAgo > STALE_MIN ? 'The lab PC has not checked in for ' + l.minutesAgo + ' minutes (off, asleep, or NLO VT Bridge stopped). Summaries below are from its last check; changes wait until it is back.' : undefined };
  async function openRpt(d) {
    if (String(d.data.kid) !== String(cfg.rptKey.kid)) return null;
    try { const v = JSON.parse(gunzipSync(Buffer.from(await openFrom(await priv(), d.data, 'vtRpt:' + d.id))).toString('utf8')); return v && v.app === 'nlo-vt' && (v.case === d.id || d.id === '_tool') ? v : null; } catch (e) { return null; }
  }
  async function all() { // (always read fresh: a few dozen small sealed documents)
    const docs = await store.list('vtRpt', 500), out = [];
    for (const d of docs) { if (d.id === '_tool') continue; const v = await openRpt(d); if (v) out.push(v); }
    out.sort((a, b) => String(b.filesChangedAt || '').localeCompare(String(a.filesChangedAt || '')));
    return out;
  }
  // a few headline numbers from the checker's own result, whatever its exact shape (the full result goes to Claude with vt_check)
  function headline(c) {
    if (!c || typeof c !== 'object') return {};
    const out = {}; let n = 0;
    const walk = (x, depth, key) => {
      if (depth > 6 || x == null) return;
      if (Array.isArray(x)) { if (/^(violations?|problems?|issues?|broken|fails?|failures?|errors?)$/i.test(key || '')) n += x.length; x.forEach(y => walk(y, depth + 1)); return; }
      if (typeof x === 'object') for (const k of Object.keys(x)) {
        const v = x[k];
        if (/^(ok|pass(ed)?|allok|all_ok|clean)$/i.test(k) && typeof v === 'boolean' && depth <= 1) out.rulesOk = v;
        if (/^(count|n)?_?(violations?|problems?|issues?|broken|fails?)$/i.test(k) && typeof v === 'number' && depth <= 1) out.rulesBroken = v;
        walk(v, depth + 1, k);
      }
    };
    walk(c, 0, ''); if (out.rulesBroken == null && n) out.rulesBroken = n;
    return out;
  }
  // one verdict per case: problems / needs a look / clean / not checked - never clean without per-tooth numbers and the second eye
  function verdict(v) {
    const c = v.check && typeof v.check === 'object' ? v.check : null, se = v.secondEye && typeof v.secondEye === 'object' ? v.secondEye : null;
    const teeth = !!(c && c.teeth && typeof c.teeth === 'object' && Object.values(c.teeth).some(m => m && typeof m === 'object' && Object.keys(m).length));
    const own = c && Array.isArray(c.findings) ? c.findings : [];
    if (!c) return { verdict: 'not checked', why: v.note ? 'the checker\'s full result was too big to send' : 'Virtual Tech\'s checker gave no result (Virtual Tech closed, or the checker failed)' };
    if (!teeth) return { verdict: 'not checked', why: 'the checker sent no per-tooth numbers, so nothing per tooth was checked - not a clean plan' };
    if (se && ['problems', 'needs a look', 'clean', 'not checked'].includes(se.verdict)) return { verdict: se.verdict, why: se.why, notChecked: Array.isArray(se.notChecked) && se.notChecked.length ? se.notChecked : undefined };
    if (own.some(f => f && f.level === 'break')) return { verdict: 'problems', why: 'Virtual Tech\'s checker found rules broken (the second eye has not run on this case yet)' };
    return { verdict: own.some(f => f && f.level === 'check') ? 'needs a look' : 'not checked', why: 'only Virtual Tech\'s own checker ran: the second eye (Class II / anchorage, tooth shape, refinement teeth, goals and the other limits) has not run on this case yet - ' + (se ? 'it failed: ' + (se.why || '') : 'update NLO VT Bridge on the lab PC') };
  }
  const row = v => Object.assign({ patient: v.patient, case: v.case, checkedAt: v.checkedAt, planChangedAt: v.filesChangedAt, checkerRan: v.checkerOk }, headline(v.check), { verdict: verdict(v).verdict });
  function match(list, q) {
    const s = String(q || '').trim().toLowerCase().replace(/\.$/, ''); if (!s) return list;
    if (/^v[0-9a-f]{24}$/.test(s)) return list.filter(v => v.case === s);
    const words = s.split(/\s+/);
    return list.filter(v => { const p = String(v.patient || '').toLowerCase().replace(/\./g, ''); const [f, l] = p.split(' ');
      return words.every((w, i) => i === 0 ? (f || '').startsWith(w) || (l || '') === w.slice(0, 1) && words.length === 1 && w.length === 1 : (l || '').startsWith(w.slice(0, 1))); });
  }

  tool('vt_cases', 'Virtual Tech (the aligner setup app on the lab PC): every case with a checked plan, newest plan first - patient (first name and last initial), when the plan last changed and was checked, and whether Virtual Tech\'s checker found rules broken; plus whether the lab PC is online. Read only.', {
    patient: S('Part of the patient name, e.g. "Jarrette" or "Jarrette T." (optional)') }, [], async a => {
    const l = await lab(), list = match(await all(), a.patient);
    return Object.assign(labState(l), { count: list.length, cases: list.slice(0, 100).map(row) });
  });

  tool('vt_check', 'Virtual Tech: the latest check of one case\'s plan, done on the lab PC every time the plan changes by Virtual Tech\'s own checker (tools\\checkcorrect.py) and then the second eye (secondEye: Class II / anchorage with the case\'s Class, elastics and distalization by side; tooth shape and segmentation; teeth a refinement\'s goals don\'t name; goals not done; second molars, intrusion, extrusion, rotation, overbite, overjet, arch IPR, U1-SN / IMPA, upper expansion, aligner count) - every finding, every rule that could not be checked and why, the settings it used, and the plan\'s numbers. Use it when Dr. A says "check <patient>": answer with one short summary that starts from verdict (problems, needs a look, clean, or not checked) and gives what is off and the correction you suggest, from this result only. Never call a plan ready unless verdict is clean; when verdict is not checked, say so and why; name the rules listed in notChecked. Read only; nothing on the lab PC is run or changed.', {
    patient: S('The patient, e.g. "Jarrette" or "Jarrette T.", or the case key from vt_cases') }, ['patient'], async a => {
    const l = await lab(); const list = match(await all(), a.patient);
    if (list.length === 0) return Object.assign(labState(l), { error: 'No checked Virtual Tech case for "' + a.patient + '". A new case is checked within a few minutes of its plan being run in Virtual Tech, while the lab PC is on.' });
    if (list.length > 1) return Object.assign(labState(l), { error: 'More than one case matches; say which.', matches: list.map(row) });
    const v = list[0], vd = verdict(v);
    return Object.assign(labState(l), { patient: v.patient, case: v.case, planChangedAt: v.filesChangedAt, checkedAt: v.checkedAt, verdict: vd.verdict, verdictWhy: vd.why, notChecked: vd.notChecked,
      secondEye: v.secondEye || undefined, checkerRan: v.checkerOk, checkerExit: v.checkerExit,
      headline: headline(v.check), check: v.check, checkText: v.checkText || undefined, checkerErrors: v.checkerErrors || undefined, note: v.note || undefined, caseSettings: v.caseSettings });
  });

  tool('vt_tool_help', 'Virtual Tech: the checker\'s own help on the lab PC (checkcorrect.py: its rules and the exact correct / undo commands and movement names it takes), as the lab PC last sent it. Read it before suggesting a correction with vt_change. Read only.', {}, [], async () => {
    const d = await store.get('vtRpt/_tool'); if (!d) return { error: 'The lab PC has not sent the checker\'s help yet.' };
    const v = await openRpt(Object.assign({ id: '_tool' }, d)); return v ? { help: v.help, at: v.at } : { error: 'The checker\'s help could not be opened.' };
  });

  const opSchema = { type: 'object', additionalProperties: false, properties: {
    op: { type: 'string', enum: ['move', 'reset', 'limit-intrusion'] },
    tooth: S('Tooth as Virtual Tech names it, e.g. LL1, UR6'),
    set: { type: 'object', description: 'For move: the movement amounts to set on that tooth, by Virtual Tech\'s own names (see vt_tool_help), e.g. {"torque": 5, "extrude": -0.5}. Numbers from -45 to 45.', additionalProperties: { type: 'number' } },
    mm: { type: 'number', minimum: 0, maximum: 10, description: 'For limit-intrusion: the most intrusion in mm' } }, required: ['op', 'tooth'] };
  function checkOps(ops) {
    if (!Array.isArray(ops) || ops.length < 1 || ops.length > 20) return 'Give one to 20 changes.';
    for (const o of ops) {
      if (!o || !['move', 'reset', 'limit-intrusion'].includes(o.op)) return 'Each change is move, reset or limit-intrusion.';
      if (!TOOTH.test(String(o.tooth || '').toUpperCase())) return '"' + o.tooth + '" is not a tooth like LL1 or UR6.';
      if (o.op === 'move') { const s = o.set; if (!s || typeof s !== 'object' || !Object.keys(s).length || Object.keys(s).length > 8) return 'A move needs one to eight amounts.';
        for (const k of Object.keys(s)) if (!FIELD.test(k) || typeof s[k] !== 'number' || !isFinite(s[k]) || Math.abs(s[k]) > 45) return '"' + k + '" must be a movement name with a number from -45 to 45.'; }
      if (o.op === 'limit-intrusion' && !(typeof o.mm === 'number' && o.mm >= 0 && o.mm <= 10)) return 'limit-intrusion needs mm from 0 to 10.';
    }
    return '';
  }
  const tidyOp = o => o.op === 'move' ? { op: 'move', tooth: String(o.tooth).toUpperCase(), set: o.set } : o.op === 'limit-intrusion' ? { op: o.op, tooth: String(o.tooth).toUpperCase(), mm: o.mm } : o.op === 'undo' ? { op: 'undo' } : { op: o.op, tooth: String(o.tooth).toUpperCase() };
  async function queue(user, v, ops, undoOf) {
    const l = await lab();
    if (!l || !l.pub || !l.kid) throw new Error('NLO VT Bridge is not set up on the lab PC yet, so changes cannot be sent.');
    const id = 'q' + randId(16), at = now();
    const body = { v: 1, id, case: v.case, ops, by: user, at };
    await logVt(id, { app: 'vt', req: id, case: v.case, patient: v.patient, ops, by: user, at: new Date(at).toISOString(), undoOf: undoOf || '' });
    await store.create('vtq', id, Object.assign({ kid: l.kid }, await sealJSONTo(l.pub, body, 'vtq:' + id)), ['at']);
    return { request: id, patient: v.patient, changes: ops, status: 'sent', note: l.minutesAgo != null && l.minutesAgo > STALE_MIN ? 'The lab PC is offline; it runs when it is back.' : 'The lab PC picks it up within about half a minute, backs up the case, makes the change and checks the plan again. See the result with vt_change_status.' };
  }

  tool('vt_change', 'Virtual Tech: correct a case\'s plan on the lab PC, the way the plan screen\'s hand move does, with Virtual Tech\'s own checkcorrect.py (it backs up the case first; undo_change takes it back). move sets movement amounts on a tooth, reset takes a tooth\'s hand moves off, limit-intrusion caps a tooth\'s intrusion. Never makes models, exports, re-runs the plan or touches scans. ONLY after Dr. A has said yes to these exact changes for this patient in the conversation, with confirmed: true.', {
    patient: S('The patient or the case key from vt_check'), changes: { type: 'array', items: opSchema, minItems: 1, maxItems: 20 }, confirmed: { type: 'boolean' } }, ['patient', 'changes', 'confirmed'], async (a, user) => {
    if (a.confirmed !== true) return { error: 'Tell Dr. A exactly which teeth and amounts will change, wait for his yes, then call again with confirmed: true.' };
    const bad = checkOps(a.changes); if (bad) return { error: bad };
    const list = match(await all(), a.patient);
    if (list.length !== 1) return { error: list.length ? 'More than one case matches; use the case key.' : 'No checked Virtual Tech case for "' + a.patient + '".', matches: list.map(row) };
    return queue(user, list[0], a.changes.map(tidyOp));
  }, true);

  // the second eye's settings: the case's Class, elastics and distalization by side, and every limit (each with a default)
  const SE_NAME = /^[a-z][a-z0-9_]{1,40}$/;
  tool('vt_second_eye_set', 'Virtual Tech second eye: change its settings on the lab PC - for one case (scope case: its Class by side, class_right / class_left = auto, I, II or III; elastics_right / elastics_left and distalize_right / distalize_left = true or false; or any limit for this case only) or for every case (scope all: the limits, e.g. lower_back_forward_mm, refine_back_mm, overjet_max_mm). null puts a setting back to its default. vt_check shows every setting and its value now in secondEye.settings (and secondEye.caseOnly for the case). It never touches the plan: the case is checked again with the new settings. ONLY after Dr. A has said yes to these exact settings in the conversation, with confirmed: true. To take a change back, set the old values again (vt_change_status shows them).', {
    scope: { type: 'string', enum: ['case', 'all'] }, patient: S('For scope case: the patient or the case key from vt_check'),
    set: { type: 'object', description: 'Setting name -> new value (number, true/false, auto/I/II/III, or null for the default)', additionalProperties: { type: ['number', 'boolean', 'string', 'null'] } },
    confirmed: { type: 'boolean' } }, ['scope', 'set', 'confirmed'], async (a, user) => {
    if (a.confirmed !== true) return { error: 'Tell Dr. A exactly which settings will change (old and new value, and for which case or for every case), wait for his yes, then call again with confirmed: true.' };
    const st = a.set; if (!st || typeof st !== 'object' || Array.isArray(st) || !Object.keys(st).length || Object.keys(st).length > 20) return { error: 'Give one to 20 settings.' };
    for (const k of Object.keys(st)) { const x = st[k];
      if (!SE_NAME.test(k)) return { error: '"' + k + '" is not a setting name.' };
      if (!(x === null || typeof x === 'boolean' || (typeof x === 'number' && isFinite(x)) || (typeof x === 'string' && /^(auto|I|II|III)$/.test(x)))) return { error: k + ' must be a number, true or false, auto/I/II/III, or null.' }; }
    if (a.scope === 'all') {
      if (Object.keys(st).some(k => /^(class|elastics|distalize)_/.test(k))) return { error: 'The Class, elastics and distalization are set for one case (scope case).' };
      return queue(user, { case: '', patient: 'all cases' }, [{ op: 'second-eye', scope: 'all', set: st }]);
    }
    if (a.scope !== 'case') return { error: 'scope is case or all.' };
    const list = match(await all(), a.patient || '');
    if (!a.patient || list.length !== 1) return { error: !a.patient ? 'Say which patient.' : list.length ? 'More than one case matches; use the case key.' : 'No checked Virtual Tech case for "' + a.patient + '".', matches: list.map(row) };
    return queue(user, list[0], [{ op: 'second-eye', scope: 'case', set: st }]);
  }, true);

  async function result(id) {
    const d = await store.get('vtr/' + id); if (!d) return null;
    try { return JSON.parse(gunzipSync(Buffer.from(await openFrom(await priv(), d.data, 'vtr:' + id))).toString('utf8')); } catch (e) { return null; }
  }
  const WHY = { interrupted: 'the lab PC stopped while it was running; check the case before trying again', unreadable: 'the lab PC could not open the request (its key changed); send it again', 'no-case': 'the case is no longer in Virtual Tech', expired: 'the lab PC was off for two days, so it was not run', refused: 'the lab PC refused it' };
  async function status(id, e) {
    const r = await result(id);
    if (!r) { const q = await store.get('vtq/' + id), l = await lab();
      return { request: id, patient: e.patient, changes: e.ops, sentAt: e.at, status: q ? (l && l.minutesAgo <= STALE_MIN ? 'waiting for the lab PC (it checks every 20 seconds)' : 'waiting: the lab PC is offline') : 'running on the lab PC' }; }
    return { request: id, patient: e.patient, changes: e.ops, sentAt: e.at, doneAt: r.at, status: r.ok ? 'done' : 'not done', why: r.ok ? undefined : (WHY[r.why] || (r.note || 'a step failed')) + (r.note && WHY[r.why] ? ' (' + r.note + ')' : ''),
      steps: (r.steps || []).map(s => ({ change: s.op, ok: s.ok, output: s.out, before: s.before })), notRun: r.notRun || undefined,
      planNow: r.after ? Object.assign({ checkerRan: r.after.checkerOk }, r.after.check ? headline(r.after.check) : {}, { check: r.after.check, checkText: r.after.checkText || undefined, secondEye: r.after.secondEye || undefined },
        r.after.secondEye ? { verdict: r.after.secondEye.verdict } : {}) : undefined };
  }
  tool('vt_change_status', 'Virtual Tech: whether a change sent with vt_change (or its undo) was made on the lab PC, what each step printed, and the plan\'s new check.', { request: S('The request id vt_change returned') }, ['request'], async a => {
    const id = String(a.request || ''); if (!/^q[0-9a-f]{32}$/.test(id)) return { error: 'Not a Virtual Tech request id.' };
    const e = await logVt(id); if (!e) return { error: 'No such request.' };
    return status(id, e);
  });

  // a picture of the plan's teeth alone (read only on the lab PC; nothing in the case changes)
  const VIEWS = ['occlusal', 'front', 'right', 'left', 'tooth'];
  const isLook = e => (e.ops || []).length > 0 && (e.ops || []).every(o => o && o.op === 'look');
  async function looked(id, e) {
    const r = await result(id);
    if (!r) { const q = await store.get('vtq/' + id), l = await lab();
      return { request: id, patient: e.patient, status: q ? (l && l.minutesAgo != null && l.minutesAgo <= STALE_MIN ? 'waiting for the lab PC (it checks every 20 seconds) - ask again with vt_look_result' : 'waiting: the lab PC is offline') : 'being drawn on the lab PC - ask again with vt_look_result' }; }
    const pics = (r.pictures || []).filter(p => p && typeof p.jpeg === 'string' && p.jpeg.length > 8 && p.jpeg.length <= 420000 && /^[A-Za-z0-9+/]+=*$/.test(p.jpeg));
    const bad = (r.steps || []).find(s => s && !s.ok);
    return { request: id, patient: e.patient, doneAt: r.at, status: r.ok && pics.length ? 'done' : 'not done',
      why: r.ok && pics.length ? undefined : (WHY[r.why] || r.note || (bad && bad.out) || 'the lab PC sent no picture') + (r.note && WHY[r.why] ? ' (' + r.note + ')' : ''),
      pictures: pics.map(p => ({ arch: p.arch, view: p.view, teeth: p.teeth && p.teeth.length ? p.teeth : undefined, bytes: p.bytes })),
      note: pics.length ? 'Each picture is the teeth as the digital plan built them, where the scan has them (before the plan\'s movements) - marked teeth in orange. The teeth only: no gum, no trim line, no models.' : undefined,
      _images: pics.map(p => ({ data: p.jpeg, mimeType: 'image/jpeg' })) };
  }
  tool('vt_look', 'Virtual Tech: look at a case\'s teeth - a picture drawn on the lab PC by Virtual Tech\'s own tools\\snapshot.py from the digital plan\'s file: each tooth as the plan built it, where the scan has it (teeth only: no name, no face, no gum, no trim line). Use it when a finding is about a tooth\'s shape, split, tooth line or long axis (rule "segmentation", "tooth shape and segmentation", an impossible torque) before saying what is wrong - the numbers alone cannot tell a bad split from a restoration or an attachment. views: one to three of occlusal, front, right, left, tooth (tooth: the teeth named in teeth and their neighbours, from the biting surface and from the facial). teeth marks teeth in the picture (needed for the tooth view). Read only: nothing on the lab PC is changed. It waits for the lab PC (about half a minute); if the picture is not back yet, call vt_look_result with the request id.', {
    patient: S('The patient, e.g. "Jarrette T.", or the case key from vt_check'), arch: { type: 'string', enum: ['upper', 'lower'] },
    views: { type: 'array', items: { type: 'string', enum: VIEWS }, minItems: 1, maxItems: 3 },
    teeth: { type: 'array', items: S('Tooth as Virtual Tech names it, e.g. LL5'), maxItems: 6, description: 'Teeth of that arch to mark (optional, except for the tooth view)' },
    wait_seconds: { type: 'integer', minimum: 0, maximum: 50, description: 'How long to wait for the lab PC (default 40; 0 = do not wait)' } }, ['patient', 'arch', 'views'], async (a, user) => {
    if (!['upper', 'lower'].includes(a.arch)) return { error: 'arch is upper or lower.' };
    const views = Array.isArray(a.views) ? a.views : []; if (views.length < 1 || views.length > 3 || views.some(v => !VIEWS.includes(v))) return { error: 'views is one to three of ' + VIEWS.join(', ') + '.' };
    const teeth = (Array.isArray(a.teeth) ? a.teeth : []).map(t => String(t).toUpperCase()); if (teeth.length > 6) return { error: 'Mark at most six teeth.' };
    for (const t of teeth) { if (!TOOTH.test(t)) return { error: '"' + t + '" is not a tooth like LL1 or UR6.' }; if ((t[0] === 'U') !== (a.arch === 'upper')) return { error: t + ' is not in the ' + a.arch + ' arch.' }; }
    if (views.includes('tooth') && !teeth.length) return { error: 'The tooth view needs the tooth or teeth to show (teeth).' };
    const list = match(await all(), a.patient);
    if (list.length !== 1) return { error: list.length ? 'More than one case matches; use the case key.' : 'No checked Virtual Tech case for "' + a.patient + '".', matches: list.map(row) };
    const l = await lab(), lv = l && (String(l.ver).match(/(\d+\.\d+)/) || [])[1]; if (lv && !(parseFloat(lv) >= 1.3)) return { error: 'The lab PC\'s NLO VT Bridge (' + lv + ') is older than 1.3, which is the first that draws pictures. Update it on the lab PC (python nlo-vt-bridge.py --install).' };
    const sent = await queue(user, list[0], views.map(v => teeth.length ? { op: 'look', arch: a.arch, view: v, teeth } : { op: 'look', arch: a.arch, view: v }));
    const e = { patient: list[0].patient, ops: sent.changes }, until = Date.now() + 1000 * (typeof a.wait_seconds === 'number' ? Math.max(0, Math.min(50, a.wait_seconds)) : 40);
    for (;;) { const out = await looked(sent.request, e); if (out.doneAt || Date.now() >= until) return out; await new Promise(r => setTimeout(r, 2000)); }
  });
  tool('vt_look_result', 'Virtual Tech: the picture(s) asked for with vt_look, when vt_look came back before the lab PC had drawn them.', { request: S('The request id vt_look returned') }, ['request'], async a => {
    const id = String(a.request || ''); if (!/^q[0-9a-f]{32}$/.test(id)) return { error: 'Not a Virtual Tech request id.' };
    const e = await logVt(id); if (!e) return { error: 'No such request.' };
    if (!isLook(e)) return { error: 'That request was a change, not a picture: use vt_change_status.' };
    return looked(id, e);
  });

  return {
    isLook,
    // for recent_changes and undo_change
    async row(id, e) { const s = await status(id, e); return { request: id, at: e.at, app: 'Virtual Tech', patient: e.patient, change: e.ops, undoOf: e.undoOf || undefined, status: s.status, why: s.why }; },
    async undo(user, id, e) {
      if (e.undoOf) return { error: 'That was already an undo; to change the plan again, send a new correction.' };
      if (isLook(e)) return { error: 'That was a picture, not a change: there is nothing to undo.' };
      if ((e.ops || []).some(o => o && o.op === 'second-eye')) return { error: 'That was a second-eye settings change, not a plan change: set the old values again with vt_second_eye_set (vt_change_status shows them under before).' };
      const r = await result(id); if (!r) return { error: 'That change has not run on the lab PC yet, so there is nothing to undo.' };
      const done = (r.steps || []).filter(s => s.ok).length; if (!done) return { error: 'None of that change went in, so there is nothing to undo.' };
      const list = await all(), v = list.find(x => x.case === e.case); if (!v) return { error: 'The case is no longer in Virtual Tech.' };
      const out = await queue(user, v, Array.from({ length: done }, () => ({ op: 'undo' })), id);
      return Object.assign(out, { undoes: id, note: 'The lab PC puts back the plan as it was before each of those ' + done + ' step' + (done === 1 ? '' : 's') + ', newest first; it refuses if the plan was changed again since. ' + out.note });
    },
  };
}
