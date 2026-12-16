// NLO Connect: Virtual Tech (Dr. A's aligner setup app on the lab PC). Amir, 14 Dec 2026: "I'll tell you, hey, I check this
// setup and then get an answer ... your setup is ready. Here's a summary of it, and I can check it and then either approve it
// or make" changes - without the Allow prompts of working on the lab PC directly.
// NLO VT Bridge (nlo-vt-bridge.py, on the lab PC) runs Virtual Tech's own checker (tools\checkcorrect.py) on every case whose
// plan changes and leaves the result here sealed to NLO Connect's key (vtRpt/{case key}); its own public key and when it last
// checked in are at vtLab/lab. A correction Dr. A approves is queued here (vtq/{id}, sealed to the lab PC's key) and the bridge
// runs it with checkcorrect.py's own commands (each backs up the case first), checks the case again and answers once
// (vtr/{id}). Only plan numbers leave the lab PC: no scans, pictures or models. Patients are first name and last initial.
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
  const row = v => Object.assign({ patient: v.patient, case: v.case, checkedAt: v.checkedAt, planChangedAt: v.filesChangedAt, checkerRan: v.checkerOk }, headline(v.check));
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

  tool('vt_check', 'Virtual Tech: the latest check of one case\'s plan, done on the lab PC by Virtual Tech\'s own checker (tools\\checkcorrect.py) every time the plan changes - every rule it checks, what is broken, and the plan\'s numbers (per-tooth movements, IPR, overjet and overbite, stages, Bolton) as the checker reports them. Use it when Dr. A says "check <patient>": answer with one short summary (ready, or what is off and the correction you suggest), from this result only. Read only; nothing on the lab PC is run or changed.', {
    patient: S('The patient, e.g. "Jarrette" or "Jarrette T.", or the case key from vt_cases') }, ['patient'], async a => {
    const l = await lab(); const list = match(await all(), a.patient);
    if (list.length === 0) return Object.assign(labState(l), { error: 'No checked Virtual Tech case for "' + a.patient + '". A new case is checked within a few minutes of its plan being run in Virtual Tech, while the lab PC is on.' });
    if (list.length > 1) return Object.assign(labState(l), { error: 'More than one case matches; say which.', matches: list.map(row) });
    const v = list[0];
    return Object.assign(labState(l), { patient: v.patient, case: v.case, planChangedAt: v.filesChangedAt, checkedAt: v.checkedAt, checkerRan: v.checkerOk, checkerExit: v.checkerExit,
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
      steps: (r.steps || []).map(s => ({ change: s.op, ok: s.ok, output: s.out })), notRun: r.notRun || undefined, planNow: r.after ? Object.assign({ checkerRan: r.after.checkerOk }, headline(r.after.check), { check: r.after.check, checkText: r.after.checkText || undefined }) : undefined };
  }
  tool('vt_change_status', 'Virtual Tech: whether a change sent with vt_change (or its undo) was made on the lab PC, what each step printed, and the plan\'s new check.', { request: S('The request id vt_change returned') }, ['request'], async a => {
    const id = String(a.request || ''); if (!/^q[0-9a-f]{32}$/.test(id)) return { error: 'Not a Virtual Tech request id.' };
    const e = await logVt(id); if (!e) return { error: 'No such request.' };
    return status(id, e);
  });

  return {
    // for recent_changes and undo_change
    async row(id, e) { const s = await status(id, e); return { request: id, at: e.at, app: 'Virtual Tech', patient: e.patient, change: e.ops, undoOf: e.undoOf || undefined, status: s.status, why: s.why }; },
    async undo(user, id, e) {
      if (e.undoOf) return { error: 'That was already an undo; to change the plan again, send a new correction.' };
      const r = await result(id); if (!r) return { error: 'That change has not run on the lab PC yet, so there is nothing to undo.' };
      const done = (r.steps || []).filter(s => s.ok).length; if (!done) return { error: 'None of that change went in, so there is nothing to undo.' };
      const list = await all(), v = list.find(x => x.case === e.case); if (!v) return { error: 'The case is no longer in Virtual Tech.' };
      const out = await queue(user, v, Array.from({ length: done }, () => ({ op: 'undo' })), id);
      return Object.assign(out, { undoes: id, note: 'The lab PC puts back the plan as it was before each of those ' + done + ' step' + (done === 1 ? '' : 's') + ', newest first; it refuses if the plan was changed again since. ' + out.note });
    },
  };
}
