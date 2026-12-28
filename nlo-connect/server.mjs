// NLO Connect (14 Dec 2026): a small MCP server, in Dr. A's own Google project (nlo-cases, covered by Google's BAA), that lets
// Claude answer his questions about NLO Cases, NLO Inventory and NLO Time Clock, and make the few case changes he asks for.
//
// Amir (13-14 Dec 2026): "Is there any secure way where I can give you some sort of like login specifically to you ... give me
// reports" / "I want them all to be connected. So you can just answer my questions." / "if I tell you to change the date for
// delivery for this patient ... you're not gonna do anything that is like irreversible."
//
// How it stays safe:
// - Only Dr. A's own Google account gets in (ALLOW_EMAILS). Claude signs in with OAuth 2.1 + PKCE; Google checks who he is.
// - It never has the office key. NLO Cases' own app writes it a small sealed copy of each case (report.js): first name and
//   last initial, kind of case, stage, who's on it, the dates, the lab. No chart #, notes, Rx, photos, phone numbers, e-mails.
// - Changes: only delivery date/time, due date, stage and who's assigned, one case at a time, never a delete. A change is a
//   sealed request in the office inbox; the office app applies it like a person's save, so the case's history keeps the copy it
//   replaced. Each request is logged here (old and new value) and can be undone with undo_change.
// - Office Calendar: Claude can add events and tasks and change them (never delete); each change keeps the entry's earlier
//   copy in the log, and undo_change puts it back. Staff Hub's roster (names and roles): read only.
// - Staff Meeting Hub (24 Dec 2026, Amir: "I need you to be able to add stuff to the agenda as I go along when I brainstorm and I
//   talk to you"): Claude can add a topic to the coming meeting's agenda on his ask, always as a new record, logged; undo_change
//   takes it off (agenda.mjs). And take any topic off (Amir, the same day: "take stuff off the agenda, the old ones") as the Hub's
//   Resolved button does: closed, kept, and undo_change or the Hub's Reopen puts it back. Meetings, minutes, to-dos and decisions stay read only.
//   Tags (27 Dec 2026, Amir: tag agenda topics by area so related ones are discussed as a group): the Hub's own tag list is read,
//   a topic can be added with tags, and meeting_topic_tags sets one topic's tags (only that field; undo_change puts them back).
// - NLO Inventory (14 Dec 2026, Amir: "Need you to be able to add to the cart and send emails for the ones I approve (place the
//   order) and then move them ordered."): Claude can add to the cart and change a cart line, write the vendor's order email
//   exactly as the app's Email button does (Claude sends it from Dr. A's Gmail only on his yes to that email), and mark the lines
//   ordered as "It's ordered" does. Each change only with his confirmation, logged, and undo_change takes it back. No patient data
//   there. 15 Dec 2026 (Amir: "can you work on being able to move orders to received through your connector?"): Claude can also
//   receive an order as the app's Receive does (stock, dollars, a backorder for what came short, the price paid remembered), only
//   with his yes; undo_change reopens it as "Reopen (undo the receive)" does. Nothing else in Inventory changes (stock counts,
//   vendors, prices stay with the app). Time Clock is read only.
// - Month-End Numbers (15 Dec 2026, Amir: "make a connector for month end app ... automatically fill that out and also read it
//   and put it on staff ... because it's connected to the staff meeting"): read it; fill or correct one month's boxes only after
//   Dr. A's yes to the exact boxes and their old and new values (never a month marked complete); the totals are worked out as
//   the app does, so the Staff Meeting Hub's tiles follow. The whole earlier copy is logged and undo_change puts it back.
// - Onboarding: read only (training plans and progress; new hires as first name and last initial; no quiz answers or sign-off notes).
// No dependencies: Node 20's own http, fetch and WebCrypto.
import http from 'node:http';
import { sign, verify, s256, randId, importPrivJwk, openFrom, openJSONFrom, sealJSONTo, fromFields, toFields } from './lib.mjs';
import { gunzipSync } from 'node:zlib';
import * as IC from './invcart.mjs';
import { addVtTools } from './vt.mjs';
import { addMonthEndTools, meetingMonth } from './monthend.mjs';
import { addCadenceTools } from './cadence.mjs';
import { addAgendaTools, tagsOf, valueOf } from './agenda.mjs';

/* ---------- settings (env; the secrets come from Secret Manager at deploy) ---------- */
export function loadConfig(env = process.env) {
  const need = k => { if (!env[k]) throw new Error('missing setting ' + k); return env[k]; };
  return {
    project: env.PROJECT_ID || 'nlo-cases',
    base: need('PUBLIC_URL').replace(/\/+$/, ''),
    allow: need('ALLOW_EMAILS').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
    googleId: need('GOOGLE_CLIENT_ID'), googleSecret: need('GOOGLE_CLIENT_SECRET'),
    signKey: Buffer.from(need('SIGNING_KEY'), 'base64'),
    rptKey: JSON.parse(need('RPT_KEY')), // {kid, pub, priv} - NLO Connect's own key pair (meta/rptKey holds the public half)
    tokenVer: Number(env.TOKEN_VERSION || 1), // raise it to sign out every connection at once
    tz: env.TZ_OFFICE || 'America/New_York',
    aisaUrl: (env.AISA_URL || 'https://aisa-worker.akhavan-ak.workers.dev').replace(/\/+$/, ''), // AISA's worker: the live office manual
    aisaKey: env.AISA_KB_KEY || '', // the worker's KB_READ_KEY (read-only manual access)
    redirects: (env.REDIRECTS || 'https://claude.ai/api/mcp/auth_callback,https://claude.com/api/mcp/auth_callback').split(',').map(s => s.trim()).filter(Boolean),
  };
}

/* ---------- Firestore (REST, as NLO Connect's own service account) ---------- */
export function metadataToken(fetchFn = fetch) {
  let tok = null, exp = 0;
  return async () => {
    if (tok && Date.now() < exp - 60000) return tok;
    const r = await fetchFn('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', { headers: { 'Metadata-Flavor': 'Google' } });
    if (!r.ok) throw new Error('no service account token');
    const j = await r.json(); tok = j.access_token; exp = Date.now() + (j.expires_in || 300) * 1000; return tok;
  };
}
export function firestore(project, tokenFn, fetchFn = fetch) {
  const root = `projects/${project}/databases/(default)/documents`, base = 'https://firestore.googleapis.com/v1/' + root;
  const call = async (method, url, body) => {
    const go = async () => fetchFn(url, { method, headers: { Authorization: 'Bearer ' + await tokenFn(), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    let r;
    try { r = await go(); } catch (e) { if (method !== 'GET') throw e; await new Promise(f => setTimeout(f, 400)); r = await go(); }
    if (method === 'GET' && (r.status === 429 || r.status >= 500)) { await new Promise(f => setTimeout(f, 400)); r = await go(); }
    if (r.status === 404) return null;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error('firestore ' + r.status); e.status = r.status; throw e; }
    return j;
  };
  const doc = d => ({ id: d.name.split('/').pop(), data: fromFields(d.fields || {}), updated: Date.parse(d.updateTime || '') || 0, updateTime: d.updateTime || '' });
  return {
    async get(path) { const j = await call('GET', base + '/' + path); return j ? doc(j) : null; },
    async list(col, max = 5000) {
      const out = []; let page = '';
      do {
        const j = await call('GET', base + '/' + col + '?pageSize=300' + (page ? '&pageToken=' + encodeURIComponent(page) : ''));
        if (!j) break; (j.documents || []).forEach(d => out.push(doc(d))); page = j.nextPageToken || '';
      } while (page && out.length < max);
      return out;
    },
    // create only: refused if the document is already there (nothing here ever overwrites or deletes)
    async create(col, id, data, timeFields = []) {
      const fields = toFields(data); timeFields.forEach(k => { fields[k] = { timestampValue: new Date().toISOString() }; });
      return call('POST', base + '/' + col + '?documentId=' + encodeURIComponent(id), { fields });
    },
    // replace one document, only if nobody changed it since it was read (updateTime); used for Office Calendar entries only
    async replace(path, data, updateTime, timeFields = []) {
      const fields = toFields(data); timeFields.forEach(k => { fields[k] = { timestampValue: new Date().toISOString() }; });
      return call('PATCH', base + '/' + path + '?currentDocument.updateTime=' + encodeURIComponent(updateTime), { fields });
    },
    // several writes that go in together or not at all (NLO Inventory's cart, its orders and its change counter, as the app's
    // own transactions do). Each: { path, data, mask (only these fields), exists (true: must be there / false: must be new),
    // updateTime (only if nobody changed it since), serverTime: [fields], inc: { field: n } }. Never a delete.
    async commit(writes) {
      const w = writes.map(x => {
        const o = { update: { name: root + '/' + x.path, fields: toFields(x.data || {}) } };
        if (x.mask) o.updateMask = { fieldPaths: x.mask };
        if (x.updateTime) o.currentDocument = { updateTime: x.updateTime }; else if (x.exists !== undefined) o.currentDocument = { exists: x.exists };
        const tr = (x.serverTime || []).map(f => ({ fieldPath: f, setToServerValue: 'REQUEST_TIME' })).concat(Object.keys(x.inc || {}).map(f => ({ fieldPath: f, increment: { integerValue: String(x.inc[f]) } })));
        if (tr.length) o.updateTransforms = tr;
        return o;
      });
      const j = await call('POST', 'https://firestore.googleapis.com/v1/' + root + ':commit', { writes: w });
      return ((j && j.writeResults) || []).map(r => r.updateTime || '');
    },
    // documents whose string field is between lo and hi (both included); used for Cadence's day lists by date
    async between(col, field, lo, hi) {
      const f = (op, v) => ({ fieldFilter: { field: { fieldPath: field }, op, value: { stringValue: v } } });
      const j = await call('POST', 'https://firestore.googleapis.com/v1/' + root + ':runQuery', { structuredQuery: {
        from: [{ collectionId: col }], where: { compositeFilter: { op: 'AND', filters: [f('GREATER_THAN_OR_EQUAL', lo), f('LESS_THAN_OR_EQUAL', hi)] } }, limit: 20000 } });
      return (j || []).filter(x => x.document).map(x => doc(x.document));
    },
    async since(col, field, ms) {
      const j = await call('POST', 'https://firestore.googleapis.com/v1/' + root + ':runQuery', { structuredQuery: {
        from: [{ collectionId: col }], where: { fieldFilter: { field: { fieldPath: field }, op: 'GREATER_THAN_OR_EQUAL', value: { timestampValue: new Date(ms).toISOString() } } }, limit: 2000 } });
      return (j || []).filter(x => x.document).map(x => doc(x.document));
    },
  };
}

/* ---------- dates in the office's time zone ---------- */
export function todayIn(tz, now = Date.now()) { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now)); }
function addDays(ymd, n) { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function startOfDayMs(tz, now = Date.now()) {
  const ymd = todayIn(tz, now); // the office's midnight: try each UTC offset from -12 to +14 and keep the one that reads 00:00 there
  for (let h = -14; h <= 12; h++) { const t = Date.parse(ymd + 'T00:00:00Z') + h * 3600e3; const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(t)); if (p === '00:00' && todayIn(tz, t) === ymd) return t; }
  return Date.parse(ymd + 'T05:00:00Z');
}

/* ---------- what Claude may change, and how a value is checked here (the office app checks again) ---------- */
export const FIELDS = { deliveryDate: 'delivery / appointment date', deliveryTime: 'delivery / appointment time', dueDate: 'due date', stage: 'stage', assignee: 'assigned to' };
const dateOk = v => v === '' || (/^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + 'T12:00:00Z').toISOString().slice(0, 10) === v);
const timeOk = v => v === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

export function makeApp(cfg, store, opts = {}) {
  const now = opts.now || (() => Date.now()), fetchFn = opts.fetch || fetch;
  const used = new Map(); // codes already traded for a token (single use; one instance - max-instances 1)
  let privP = null; const priv = () => (privP = privP || importPrivJwk(cfg.rptKey.priv));
  let cache = { at: 0, list: null };

  /* ----- reading ----- */
  async function reports(fresh) {
    if (!fresh && cache.list && now() - cache.at < 60000) return cache.list;
    const docs = await store.list('rpt'), k = await priv(), out = [];
    for (const d of docs) {
      if (String(d.data.kid) !== String(cfg.rptKey.kid)) continue;
      try { const r = await openJSONFrom(k, d.data, 'rpt:' + d.id); if (r && r.case === d.id) out.push(r); } catch (e) { }
    }
    cache = { at: now(), list: out }; return out;
  }
  async function oneReport(id) {
    const d = await store.get('rpt/' + id); if (!d || String(d.data.kid) !== String(cfg.rptKey.kid)) return null;
    try { const r = await openJSONFrom(await priv(), d.data, 'rpt:' + id); return r && r.case === id ? r : null; } catch (e) { return null; }
  }
  const row = r => ({ case: r.case, patient: r.patient, kind: r.typeLabel || r.type, stage: r.stageLabel, step: (r.stageNo >= 0 ? r.stageNo + 1 : '?') + ' of ' + r.stageCount,
    assignedTo: r.assignee || '', lab: r.lab || '', deliveryDate: r.deliveryDate || '', deliveryTime: r.deliveryTime || '', dueDate: r.dueDate || r.due || '',
    shipped: r.hasShipStep ? !!r.shipped : undefined, status: r.status });
  const open = list => list.filter(r => r.status !== 'done' && !r.dup);
  const freshness = list => { const t = list.reduce((m, r) => Math.max(m, Date.parse(r.at) || 0), 0); return t ? new Date(t).toISOString() : null; };

  async function roster() {
    const list = await store.list('roster', 500);
    return list.map(d => ({ sid: d.id, name: String(d.data.name || ''), active: d.data.active !== false }));
  }

  /* ----- the change log (sealed to NLO Connect's own key) ----- */
  async function logEntry(req) {
    const d = await store.get('cxlog/' + req); if (!d) return null;
    try { return await openJSONFrom(await priv(), d.data, 'cxlog:' + req); } catch (e) { return null; }
  }
  async function outcome(req) {
    const d = await store.get('cxr/' + req); if (!d) return null;
    try { return await openJSONFrom(await priv(), d.data, 'cxr:' + req); } catch (e) { return null; }
  }
  const WHY = { changed: 'someone changed it in NLO Cases since Claude read it, so it was left alone', same: 'it already had that value', 'not-open': 'the case is not an open case any more',
    value: 'NLO Cases did not accept that value', 'last-step': 'the last step completes a case, which is done in NLO Cases by a person', expired: 'no office computer had NLO Cases open within two days, so it was not applied', field: 'that field cannot be changed this way' };
  const whyText = w => WHY[w] || (String(w).startsWith('needs:') ? 'that step needs ' + String(w).slice(6).replace(/,/g, ' and ') + ' first, in NLO Cases' : String(w));

  async function request(user, r, field, from, to, labels, undoOf) {
    const ib = await store.get('meta/inbox');
    if (!ib || !ib.data.pub || !ib.data.kid) throw new Error('The office inbox is not set up in NLO Cases, so changes cannot be sent.');
    const req = 'c' + randId(16), at = now();
    const body = { cx: 1, v: 1, req, case: r.case, field, from, to, at };
    const box = await sealJSONTo(ib.data.pub, body, 'inbox:m' + req.slice(1) + '00000000');
    await store.create('cxlog', req, Object.assign({ kid: cfg.rptKey.kid }, await sealJSONTo(cfg.rptKey.pub,
      { req, case: r.case, patient: r.patient, field, from, to, fromLabel: labels.from, toLabel: labels.to, by: user, at: new Date(at).toISOString(), undoOf: undoOf || '' }, 'cxlog:' + req)), ['at']);
    await store.create('inbox', 'm' + req.slice(1) + '00000000', Object.assign({ kid: ib.data.kid }, box), ['at']);
    return req;
  }

  /* ----- the tools ----- */
  const T = [];
  const tool = (name, description, props, required, handler, write) => T.push({ name, description, inputSchema: { type: 'object', properties: props, required: required || [], additionalProperties: false },
    annotations: { readOnlyHint: !write, destructiveHint: false, idempotentHint: !write, openWorldHint: false }, handler });
  const S = (d, extra) => Object.assign({ type: 'string', description: d }, extra || {});
  // Virtual Tech on the lab PC (vt.mjs); its log entries go in cxlog with app 'vt', sealed like the others
  const logVt = async (id, body) => { if (body === undefined) { const d = await store.get('cxlog/' + id); if (!d) return null; try { const e = await openJSONFrom(await priv(), d.data, 'cxlog:' + id); return e && e.app === 'vt' ? e : null; } catch (x) { return null; } }
    await store.create('cxlog', id, Object.assign({ kid: cfg.rptKey.kid }, await sealJSONTo(cfg.rptKey.pub, body, 'cxlog:' + id)), ['at']); };
  const VT = addVtTools({ tool, S, store, cfg, priv, now, logVt });

  tool('cases_overview', 'NLO Cases at a glance: open cases by kind and stage, deliveries in the next 7 days, appointments past with the case still open, and ship-to-patient cases not shipped yet. Patients are first name and last initial.', {}, [], async () => {
    const list = open(await reports()), today = todayIn(cfg.tz), wk = addDays(today, 7), byKind = {}, byStage = {};
    list.forEach(r => { const k = r.typeLabel || r.type || 'Other'; byKind[k] = (byKind[k] || 0) + 1; const s = k + ' · ' + (r.stageLabel || r.stage); byStage[s] = (byStage[s] || 0) + 1; });
    const nextWeek = list.filter(r => r.deliveryDate && r.deliveryDate >= today && r.deliveryDate <= wk).sort((a, b) => (a.deliveryDate + a.deliveryTime).localeCompare(b.deliveryDate + b.deliveryTime));
    const past = list.filter(r => r.deliveryDate && r.deliveryDate < today);
    const notShipped = list.filter(r => r.hasShipStep && !r.shipped && r.deliveryDate && r.deliveryDate <= wk);
    return { today, openCases: list.length, byKind, byStage, deliveriesNext7Days: nextWeek.map(row), deliveryDatePassedStillOpen: past.map(row), shipToPatientNotShippedDueSoon: notShipped.map(row), copiesAsOf: freshness(list) };
  });
  tool('find_cases', 'Find NLO Cases cases by patient (first name or last initial), kind, stage, assignee or lab. Open cases unless status says otherwise. Returns the case id needed to change a case.', {
    patient: S('Part of the patient name, e.g. "Jane" or "Jane D."'), kind: S('Kind of case, e.g. Invisalign, retainer, MARPE'), stage: S('Part of the stage name'),
    assignee: S('Part of the name of the person assigned'), lab: S('Part of the lab name'), status: S('open (default), done or all', { enum: ['open', 'done', 'all'] }), limit: { type: 'integer', minimum: 1, maximum: 200 } }, [], async a => {
    const has = (v, q) => !q || String(v || '').toLowerCase().includes(String(q).toLowerCase().replace(/\.$/, ''));
    let list = await reports(); const st = a.status || 'open';
    if (st !== 'all') list = list.filter(r => (r.status === 'done') === (st === 'done') && !r.dup);
    list = list.filter(r => has(r.patient, a.patient) && (has(r.typeLabel, a.kind) || has(r.type, a.kind)) && has(r.stageLabel, a.stage) && has(r.assignee, a.assignee) && has(r.lab, a.lab));
    list.sort((x, y) => String(x.patient).localeCompare(String(y.patient)));
    return { count: list.length, cases: list.slice(0, a.limit || 50).map(row), note: st !== 'open' ? 'Completed cases are included only from when NLO Connect was set up.' : undefined };
  });
  tool('upcoming', 'Open NLO Cases cases with a delivery/appointment date (or due date) in the next N days, soonest first.', {
    days: { type: 'integer', minimum: 1, maximum: 120, description: 'How many days ahead (default 14)' }, by: S('delivery (default) or due', { enum: ['delivery', 'due'] }) }, [], async a => {
    const today = todayIn(cfg.tz), end = addDays(today, a.days || 14), f = a.by === 'due' ? (r => r.dueDate || r.due) : (r => r.deliveryDate);
    const list = open(await reports()).filter(r => f(r) && f(r) >= today && f(r) <= end).sort((x, y) => (f(x) + (x.deliveryTime || '')).localeCompare(f(y) + (y.deliveryTime || '')));
    return { from: today, to: end, count: list.length, cases: list.map(row) };
  });
  tool('case_details', 'One NLO Cases case by id: its stage, its steps, dates, lab and who is on it, and the values change_case can set.', { case: S('The case id from find_cases') }, ['case'], async a => {
    const r = await oneReport(String(a.case || '')); if (!r) return { error: 'No case with that id in NLO Connect.' };
    const people = (await roster()).filter(p => p.active).map(p => p.name);
    return Object.assign(row(r), { steps: (r.steps || []).map(s => s[1]), canAssignTo: people });
  });

  tool('change_case', 'Change one field of one open NLO Cases case: deliveryDate (YYYY-MM-DD), deliveryTime (HH:MM, 24-hour), dueDate (YYYY-MM-DD), stage (a step name of that case) or assignee (a staff name; empty to unassign). An empty date clears it. ONLY call this after Dr. A has confirmed this exact change in the conversation, and pass confirmed: true. The change goes into NLO Cases the next time it is open on an office computer; the case history keeps the earlier copy, and undo_change can put the old value back. Check it with change_status.', {
    case: S('The case id from find_cases'), field: S('Which field', { enum: Object.keys(FIELDS) }), to: S('The new value'), confirmed: { type: 'boolean', description: 'true only when Dr. A confirmed this exact change' } }, ['case', 'field', 'to', 'confirmed'], async (a, user) => {
    if (a.confirmed !== true) return { error: 'Ask Dr. A to confirm this exact change first, then call again with confirmed: true.' };
    const field = String(a.field || ''); if (!FIELDS[field]) return { error: 'That field cannot be changed.' };
    const r = await oneReport(String(a.case || '')); if (!r) return { error: 'No case with that id in NLO Connect.' };
    if (r.status === 'done') return { error: 'That case is completed; changes go only to open cases.' };
    let to = String(a.to == null ? '' : a.to).trim(), from, fromLabel, toLabel;
    if (field === 'deliveryDate' || field === 'dueDate' || field === 'deliveryTime') {
      if (field === 'deliveryTime' && /^\d:\d\d$/.test(to)) to = '0' + to;
      if (!(field === 'deliveryTime' ? timeOk(to) : dateOk(to))) return { error: field === 'deliveryTime' ? 'Use HH:MM, 24-hour (e.g. 14:30).' : 'Use YYYY-MM-DD.' };
      from = String(r[field] || ''); fromLabel = from || '(none)'; toLabel = to || '(cleared)';
    } else if (field === 'stage') {
      const steps = r.steps || [], m = steps.find(s => s[0] === to) || steps.find(s => s[1].toLowerCase() === to.toLowerCase()) || steps.filter(s => s[1].toLowerCase().includes(to.toLowerCase()));
      const hit = Array.isArray(m) && typeof m[0] === 'string' ? m : Array.isArray(m) && m.length === 1 ? m[0] : null;
      if (!hit) return { error: 'Pick one of this case’s steps.', steps: steps.map(s => s[1]) };
      if (steps.length && hit[0] === steps[steps.length - 1][0]) return { error: 'The last step completes the case; that is done in NLO Cases by a person.' };
      to = hit[0]; toLabel = hit[1]; from = r.stage; fromLabel = r.stageLabel;
    } else {
      const people = (await roster()).filter(p => p.active);
      const hit = to === '' ? { sid: '', name: '(nobody)' } : people.find(p => p.name.toLowerCase() === to.toLowerCase()) || (people.filter(p => p.name.toLowerCase().includes(to.toLowerCase())).length === 1 ? people.find(p => p.name.toLowerCase().includes(to.toLowerCase())) : null);
      if (!hit) return { error: 'Pick one person.', people: people.map(p => p.name) };
      to = hit.sid; toLabel = hit.name; from = String(r.assigneeId || ''); fromLabel = r.assignee || '(nobody)';
    }
    if (from === to) return { error: 'It already has that value.' };
    const req = await request(user, r, field, from, to, { from: fromLabel, to: toLabel });
    cache.at = 0;
    return { request: req, case: r.case, patient: r.patient, field: FIELDS[field], from: fromLabel, to: toLabel, status: 'sent', note: 'It goes into NLO Cases the next time NLO Cases is open on an office computer (usually within a minute during office hours). Check with change_status.' };
  }, true);
  tool('change_status', 'Whether a change sent with change_case (or undo_change) went into NLO Cases, and if not, why.', { request: S('The request id change_case returned') }, ['request'], async a => {
    const req = String(a.request || ''); if (!/^c[0-9a-f]{32}$/.test(req)) return { error: 'Not a request id.' };
    const e = await logEntry(req); if (!e) return { error: 'No such request.' };
    if (e.app === 'calendar') return { request: req, app: 'Office Calendar', title: e.title, status: 'done', at: e.at };
    if (e.app === 'inventory') return { request: req, app: 'NLO Inventory', change: e.what, status: 'done', at: e.at };
    const o = await outcome(req);
    return { request: req, patient: e.patient, field: FIELDS[e.field], from: e.fromLabel, to: e.toLabel, sentAt: e.at,
      status: !o ? 'waiting for NLO Cases to be open on an office computer' : o.ok ? 'done' : 'not applied', why: o && !o.ok ? whyText(o.why) : undefined };
  });
  tool('recent_changes', 'The changes Claude made or sent (NLO Cases, the Office Calendar, the NLO Inventory cart and orders, Month-End Numbers, Cadence lists, duties and checklist lines, Staff Meeting Hub agenda topics and their tags, and Virtual Tech plan corrections), newest first, with old and new values and whether each went in.', { limit: { type: 'integer', minimum: 1, maximum: 100 } }, [], async a => {
    const docs = (await store.list('cxlog', 2000)).sort((x, y) => (y.data.at || 0) - (x.data.at || 0)).slice(0, a.limit || 20), out = [];
    for (const d of docs) { const e = await logEntry(d.id); if (!e) continue;
      if (e.app === 'vt') { out.push(await VT.row(d.id, e)); continue; }
      if (e.app === 'monthend') { out.push(ME.row(d.id, e)); continue; }
      if (e.app === 'cadence') { out.push(CAD.row(d.id, e)); continue; }
      if (e.app === 'agenda') { out.push(AG.row(d.id, e)); continue; }
      if (e.app === 'inventory') { out.push({ request: d.id, at: e.at, app: 'NLO Inventory', change: e.what, undoOf: e.undoOf || undefined, status: 'done' }); continue; }
      if (e.app === 'calendar') { out.push({ request: d.id, at: e.at, app: 'Office Calendar', title: e.title, change: !e.before ? 'added' : e.undoOf ? 'undone' : 'changed', before: e.before ? calRow(e.event, e.before) : undefined, after: calRow(e.event, e.after), status: 'done' }); continue; }
      const o = await outcome(d.id);
      out.push({ request: d.id, at: e.at, patient: e.patient, field: FIELDS[e.field], from: e.fromLabel, to: e.toLabel, undoOf: e.undoOf || undefined, status: !o ? 'waiting' : o.ok ? 'done' : 'not applied', why: o && !o.ok ? whyText(o.why) : undefined }); }
    return { changes: out };
  });
  tool('undo_change', 'Put back what a change replaced: a case field that went in, an Office Calendar entry Claude changed, an NLO Inventory cart line Claude added or changed, or an order Claude marked ordered (the order is voided and its lines go back in the cart; an email already sent to the vendor is not taken back), an order Claude received (it is reopened as the app\'s "Reopen (undo the receive)" does: its stock and dollars are taken back, and a backorder it made is voided), a Month-End month Claude filled (its whole earlier copy goes back, totals and all), a Cadence change (lists go back to who had them, a duty to its old holder, an out-of-office entry comes off the board, an added checklist line comes off its checklist, a weekly checklist spread over the week is one checklist again; a list certified or moved since is left alone), a Staff Meeting Hub topic Claude added (it comes off the agenda; Dr. A asking for that is the yes) or took off (it goes back on) or whose core value or tags Claude changed (what it had goes back), or a Virtual Tech plan correction (the lab PC puts the plan back as it was). ONLY after Dr. A confirms, with confirmed: true. If someone changed it again since, it is left alone.', {
    request: S('The request id of the change to undo'), confirmed: { type: 'boolean' } }, ['request', 'confirmed'], async (a, user) => {
    if (a.confirmed !== true) return { error: 'Ask Dr. A to confirm the undo first, then call again with confirmed: true.' };
    const req = String(a.request || ''), e = /^[cq][0-9a-f]{32}$/.test(req) ? await logEntry(req) : null; if (!e) return { error: 'No such request.' };
    if (e.app === 'vt') return VT.undo(user, req, e);
    if (e.app === 'monthend') return ME.undo(user, req, e);
    if (e.app === 'cadence') return CAD.undo(user, req, e);
    if (e.app === 'agenda') return AG.undo(user, req, e);
    if (e.app === 'inventory') return invUndo(user, req, e);
    if (e.app === 'calendar') {
      if (!e.before) return { error: 'That entry was added by Claude; to take it off, remove it in the Office Calendar.' };
      const d = await store.get('calEvents/' + e.event); if (!d) return { error: 'That entry is no longer on the Office Calendar.' };
      const cur = Object.assign({}, d.data); delete cur._up; const was = Object.assign({}, e.after);
      delete cur._by; delete was._by;
      if (JSON.stringify(cur) !== JSON.stringify(was)) return { error: 'Someone changed that entry again since, so it was left alone.' };
      const back = Object.assign({}, e.before, { _by: await ownerSid() }), nreq = 'c' + randId(16);
      await calLog(user, nreq, e.event, e.after, back, req);
      try { await store.replace('calEvents/' + e.event, back, d.updateTime, ['_up']); } catch (x) { if ([400, 409, 412].includes(x.status)) return { error: 'Someone changed that entry a moment ago; nothing was changed.' }; throw x; }
      return { request: nreq, undoes: req, event: e.event, restored: calRow(e.event, back), status: 'done' };
    }
    const o = await outcome(req); if (!o || !o.ok) return { error: 'That change did not go in, so there is nothing to undo.' };
    const r = await oneReport(e.case); if (!r) return { error: 'The case is not in NLO Connect any more.' };
    const nreq = await request(user, r, e.field, e.to, e.from, { from: e.toLabel, to: e.fromLabel }, req);
    return { request: nreq, undoes: req, patient: e.patient, field: FIELDS[e.field], from: e.toLabel, to: e.fromLabel, status: 'sent' };
  }, true);


  /* ----- Staff Hub's roster (names and roles only), the Staff Meeting Hub, the Office Calendar: all in this project once
     Dr. A moved them onto the NLO Cases system (calMeta/moved, mtgMeta/moved) ----- */
  const moved = async (path, app) => { const d = await store.get(path); if (!d || d.data.on !== true) throw new Error(app + ' is still in its old database (outside this Google project). Move it from its Admin settings ("Move to the NLO Cases system") to use it here.'); };
  const nameOf = async () => { const people = await roster(); return sid => (people.find(p => p.sid === sid) || {}).name || ''; };
  tool('staff_list', 'Staff Hub: the people on staff with their role, start date and full- or part-time (current staff only; staff_details has the rest).', {}, [], async () => {
    const d = await store.get('hubRoster/live'), ppl = d && d.data.people && typeof d.data.people === 'object' ? d.data.people : {};
    const list = Object.values(ppl).filter(p => p && p.name && p.active !== false && !/^(former|terminated|inactive|left)/i.test(String(p.status || '')))
      .map(p => { const o = { name: String(p.name), role: String(p.title || p.role || '') }; if (p.start) o.start = String(p.start); if (p.employment) o.employment = String(p.employment); return o; });
    return { count: list.length, staff: list.sort((a, b) => a.name.localeCompare(b.name)), asOf: d && d.data.updatedAt ? new Date(d.data.updatedAt).toISOString() : undefined };
  });

  /* ----- Staff Hub's own details (15 Dec 2026). Amir: "there's a lot more information on Staff Hub that you should know" - role,
     start date, their color, the notes he keeps. Staff Hub's data is sealed with his passphrase, so like NLO A/R an unlocked Staff
     Hub writes ONE copy for NLO Connect (hubRpt/digest, gzip, sealed to meta/rptKey): per person the work record (name, role,
     full/part time, start and last day, next review, birthday month and day, chairside, color and color quiz, profile note,
     certification names and expiry dates, open discussion topics) and his notes. Since 24 Dec 2026 (Amir: "you can have more
     information in there", and "Sure." to reviews and incident notes) also phone and email, and, kept apart in v.records, his
     performance reviews and incident write-ups: confidential, so they come out only when asked for (reviews: true) and only for
     one named person. Never photo, pay, Social Security or bank numbers, paperwork or signatures. Notes go the other way only
     as a NEW note: staff_add_note seals the note to Staff Hub's own key (hubKey/pub) at hubReq/<id>; the next time Staff Hub is open it adds it to that person's notes (never edits or
     removes one) and takes the request away. ----- */
  let hubCache = { at: 0, v: null };
  async function hubDigest() {
    const d = await store.get('hubRpt/digest');
    if (d && hubCache.v && hubCache.at === d.data.at && hubCache.ct === d.data.ct) return hubCache.v;   /* only reopen a new copy */
    if (!d) return { error: 'Staff Hub has not shared its details yet. Open Staff Hub once on a computer (unlocked, with the NLO Cases login), wait about half a minute, then ask again.' };
    if (String(d.data.kid) !== String(cfg.rptKey.kid)) return { error: 'The Staff Hub copy was sealed to an older NLO Connect key. Open Staff Hub once so it writes a new one.' };
    let v = null; try { v = JSON.parse(gunzipSync(Buffer.from(await openFrom(await priv(), d.data, 'hubRpt:digest'))).toString('utf8')); } catch (e) { }
    if (!v || v.app !== 'staff-hub' || !Array.isArray(v.staff)) return { error: 'The Staff Hub copy could not be opened. Open Staff Hub once so it writes a new one.' };
    v.written = typeof d.data.at === 'number' && isFinite(d.data.at) ? new Date(d.data.at).toISOString() : (v.at || '');
    hubCache = { at: d.data.at, ct: d.data.ct, v }; return v;
  }
  const hubNorm = x => String(x || '').toLowerCase().normalize('NFKD').replace(/[^a-z ]/g, '').trim();
  const hubFind = (v, q) => {
    const n = hubNorm(q); if (!n) return [];
    const exact = v.staff.filter(p => [p.name, p.legalName, p.first].some(x => hubNorm(x) === n));
    const words = p => [p.name, p.legalName, p.first].map(hubNorm).join(' ').split(' ').filter(Boolean), tok = n.split(' ');
    return exact.length ? exact : v.staff.filter(p => { const w = words(p); return tok.every(t => w.some(x => x.startsWith(t))); });
  };
  async function hubWaiting() {
    const out = [];
    for (const d of await store.list('hubReq', 200)) { const e = await logEntry(d.id); if (e && e.app === 'staff-hub') out.push({ request: d.id, person: e.person, date: e.date, category: e.category, text: e.text, asked: e.at }); }
    return out;
  }
  tool('staff_details', 'Staff Hub: each staff member\'s phone numbers and emails (each says where it came from: their Staff Hub profile, new-hire record or job application; the first is the best one) and work record - role, full- or part-time, start date (and how long they have been here), last day for former staff, next review, birthday (month and day), chairside, their communication color (Red/Blue/Green/Purple from the Shimmin color system, with how to talk to them) and color quiz, profile note, certifications with expiry dates, open discussion topics, and Dr. A\'s notes about them (praise, coaching, concern, general; newest first). With one person\'s name and reviews: true, also their performance reviews (ratings, strengths, areas to improve, goals, employee comments, private manager notes) and incident write-ups: confidential HR records, so ask for them only when Dr. A asks about that person\'s reviews or incidents, and never put them, or anyone\'s personal phone or email, in anything other staff can see. Read only. Current staff unless includeFormer. No pay, Social Security or bank numbers, paperwork or home address.', {
    name: S('One person (first name, the name they go by, or full name); leave out for everyone'), includeFormer: { type: 'boolean', description: 'Also list people who have left' },
    notes: { type: 'integer', minimum: 0, maximum: 200, description: 'How many of each person\'s newest notes to include (default 20 for one person, 5 for everyone)' },
    reviews: { type: 'boolean', description: 'true: also this one person\'s performance reviews and incident write-ups (needs name)' }
  }, [], async a => {
    const v = await hubDigest(); if (v.error) return v;
    if (a.reviews && !hubNorm(a.name)) return { error: 'Reviews and incident write-ups are read one person at a time: give the name.' };
    let list = a.name ? hubFind(v, a.name) : v.staff.filter(p => a.includeFormer || p.status !== 'former');
    if (a.name && !list.length) return { error: 'No one in Staff Hub matches "' + a.name + '".', staff: v.staff.filter(p => p.status !== 'former').map(p => p.name) };
    if (a.reviews && list.length > 1) return { error: 'More than one person matches "' + a.name + '": ' + list.map(p => p.name).join(', ') + '. Say which one; reviews and incident write-ups are read one person at a time.' };
    const older = !(v.v >= 2), rec = a.reviews && !older ? ((v.records || {})[list[0].id] || {}) : null; // (a copy from before 24 Dec 2026 has no contact details, reviews or write-ups)
    const k = a.notes != null ? a.notes : (a.name ? 20 : 5), today = todayIn(cfg.tz, now());
    const yrs = s => { if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return undefined; const m = (Number(today.slice(0, 4)) - Number(s.slice(0, 4))) * 12 + Number(today.slice(5, 7)) - Number(s.slice(5, 7)) - (today.slice(8) < s.slice(8) ? 1 : 0); return m < 0 ? undefined : (m >= 12 ? Math.floor(m / 12) + ' yr ' : '') + (m % 12) + ' mo'; };
    list = list.map(p => { const o = Object.assign({}, p); if (p.start) o.timeHere = yrs(p.start); o.notesTotal = (p.notes || []).length; o.notes = (p.notes || []).slice(0, k);
      if (rec) { o.reviews = rec.reviews || []; o.incidents = rec.incidents || []; } return o; });
    const waiting = await hubWaiting();
    return { staffHubCopyWritten: v.written, note: older ? 'This copy is from before Staff Hub shared phone numbers, emails, reviews and incident write-ups, so they are missing here, not empty in Staff Hub. Reload Staff Hub once (unlocked, with the NLO Cases login), wait about half a minute, then ask again.'
        : 'From Staff Hub\'s copy; it refreshes while Staff Hub is open.' + (v.newestOnly ? ' The copy was large, so it holds only each person\'s newest ' + v.newestOnly + ' notes, reviews and write-ups.' : ''), count: list.length, staff: list,
      notesWaitingForStaffHub: waiting.length ? waiting : undefined, notAddedFromEarlier: (v.failed || []).length ? v.failed : undefined };
  });
  tool('staff_add_note', 'Staff Hub: add ONE new dated note to one staff member\'s notes (append only; it never changes or removes a note). Before calling, tell Dr. A the person, the category and the exact note text and wait for his yes. The note goes into Staff Hub the next time Staff Hub is open and unlocked on a computer.', {
    name: S('The staff member (first name, the name they go by, or full name)'), text: S('The note, as Dr. A approved it', { maxLength: 2000 }),
    category: { type: 'string', enum: ['general', 'praise', 'coaching', 'concern'], description: 'Default general' }, date: S('YYYY-MM-DD the note is about (default today)'),
    followUp: { type: 'boolean', description: 'Mark it for follow-up' }
  }, ['name', 'text'], async (a, user) => {
    const text = String(a.text || '').trim(); if (!text) return { error: 'The note is empty.' };
    const date = a.date || todayIn(cfg.tz, now()); if (!dateOk(date) || !date) return { error: 'The date must be YYYY-MM-DD.' };
    const cat = a.category || 'general';
    const v = await hubDigest(); if (v.error) return v;
    const m = hubFind(v, a.name); if (!m.length) return { error: 'No one in Staff Hub matches "' + a.name + '".' };
    if (m.length > 1) return { error: 'More than one person matches "' + a.name + '": ' + m.map(p => p.name).join(', ') + '. Say which one.' };
    const p = m[0], k = await store.get('hubKey/pub');
    if (!k || !k.data.pub || !k.data.kid) return { error: 'Staff Hub has not set up its key for NLO Connect yet. Open Staff Hub once (unlocked), then try again.' };
    const req = 'h' + randId(16), at = now();
    const body = { v: 1, req, staff: p.id, name: p.name, date, cat, text, followUp: !!a.followUp, at };
    await store.create('cxlog', req, Object.assign({ kid: cfg.rptKey.kid }, await sealJSONTo(cfg.rptKey.pub,
      { req, app: 'staff-hub', person: p.name, staff: p.id, date, category: cat, text, followUp: !!a.followUp, by: user, at: new Date(at).toISOString() }, 'cxlog:' + req)), ['at']);
    await store.create('hubReq', req, Object.assign({ kid: String(k.data.kid) }, await sealJSONTo(k.data.pub, body, 'hubReq:' + req)), ['at']);
    return { request: req, person: p.name, date, category: cat, text, followUp: !!a.followUp, status: 'sent', note: 'It goes into ' + p.name + '\'s notes the next time Staff Hub is open and unlocked; staff_details shows it waiting until then.' };
  }, true);
  tool('meeting_actions', 'Staff Meeting Hub: action items that are still open (or all), with who owns them and when they are due (read only).', { all: { type: 'boolean', description: 'true to include finished ones' } }, [], async a => {
    await moved('mtgMeta/moved', 'The Staff Meeting Hub'); const nm = await nameOf();
    const list = (await store.list('mtgActions')).map(d => d.data).filter(x => a.all || !/^(done|closed|complete)/i.test(String(x.status || '')));
    return { count: list.length, actions: list.map(x => ({ text: String(x.text || x.summary || ''), owner: nm(x.owner) || String(x.ownerName || x.owner || ''), due: x.due || '', status: x.status || 'open' })).sort((p, q) => String(p.due || '9').localeCompare(String(q.due || '9'))).slice(0, 100) };
  });
  tool('meeting_decisions', 'Staff Meeting Hub: decisions recorded at staff meetings, newest first (read only).', { limit: { type: 'integer', minimum: 1, maximum: 100 } }, [], async a => {
    await moved('mtgMeta/moved', 'The Staff Meeting Hub');
    const list = (await store.list('mtgDecisions')).map(d => d.data).sort((p, q) => String(q.date || '').localeCompare(String(p.date || '')));
    return { decisions: list.slice(0, a.limit || 20).map(x => ({ date: x.date || '', text: String(x.text || '') })) };
  });
  tool('meetings', 'Staff Meeting Hub: staff meetings with their date, title, status, the topics taken up (what came of each, and its tags) and the minutes, newest first; for a meeting still collecting topics, the topics waiting for it, the same topics under NLO\'s four core values (waitingByCoreValue: the big buckets; "None yet" = not placed under one) and grouped by tag (waitingByTag: the areas; a topic with two tags is under both). coreValues and tags are the Hub\'s own lists, the names meeting_topic_add and meeting_topic_tags take (read only).', { limit: { type: 'integer', minimum: 1, maximum: 50 } }, [], async a => {
    await moved('mtgMeta/moved', 'The Staff Meeting Hub');
    const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    const arr = v => Array.isArray(v) ? v : Object.values(obj(v));
    const [ms, acts, inbox, [tl, vl]] = await Promise.all([store.list('mtgMeetings'), store.list('mtgActions'), store.list('mtgInbox'), AG.buckets()]);
    const tagNames = x => tagsOf(x, tl).map(t => t.name), valName = x => (valueOf(x, vl) || {}).name;
    const A = new Map(acts.map(d => [d.id, d.data])), I = new Map(inbox.map(d => [d.id, d.data]));
    const dateOf = d => String(obj(d.data.meta).date || d.data.date || d.id || '');
    const topic = k => {
      k = String(k || '');
      if (k === 'numbers') return 'The numbers (KPIs, spending, month-end)';
      if (k === 'team') return 'Team (time off, new hires)';
      const id = k.slice(2), x = k.startsWith('r:') ? A.get(id) : k.startsWith('i:') ? I.get(id) : null;
      return x ? String(x.text || '').slice(0, 300) : '';
    };
    const list = ms.slice().sort((p, q) => dateOf(q).localeCompare(dateOf(p))).slice(0, a.limit || 10);
    const out = list.map(d => {
      const m = obj(d.data.meta), run = obj(d.data.run), outs = obj(run.outcomes);
      const keys = []; arr(run.queue).forEach(k => { if (typeof k === 'string' && !keys.includes(k)) keys.push(k); });
      Object.keys(outs).forEach(k => { if (!keys.includes(k)) keys.push(k); });
      const topics = keys.map(k => { const o = obj(outs[k]), tg = k.startsWith('i:') && I.get(k.slice(2)) ? tagNames(I.get(k.slice(2))) : []; return { topic: topic(k), kind: k.startsWith('r:') ? 'action review' : k.startsWith('i:') ? 'raised item' : 'standing', outcome: String(o.type || ''), coreValue: k.startsWith('i:') && I.get(k.slice(2)) ? valName(I.get(k.slice(2))) : undefined, tags: tg.length ? tg : undefined }; }).filter(t => t.topic);
      const mins = obj(d.data.minutes);
      return { date: dateOf(d), title: String(m.title || ''), status: String(m.status || ''), numbersFor: meetingMonth(m, d.id) || undefined, attendance: arr(run.attendance).length || undefined,
        topics, minutes: mins.text ? String(mins.text).slice(0, 4000) : '' };
    });
    const collecting = out.find(x => x.status === 'collecting');
    if (collecting && !collecting.topics.length) {
      const waiting = inbox.map(d => d.data).filter(x => x && x.text && x.status !== 'closed').slice(0, 60), by = {};
      collecting.waitingTopics = waiting.map(x => String(x.text).slice(0, 300));
      /* the same topics by tag, in the Hub's tag order, the untagged ones last */
      tl.forEach(t => { const l = waiting.filter(x => tagsOf(x, [t]).length).map(x => String(x.text).slice(0, 300)); if (l.length) by[t.name] = l; });
      { const l = waiting.filter(x => !tagsOf(x, tl).length).map(x => String(x.text).slice(0, 300)); if (l.length && Object.keys(by).length) by['No tag'] = l; }
      if (Object.keys(by).length) collecting.waitingByTag = by;
      /* and under the four core values, in their order; the ones not placed yet last */
      const bv = {}; vl.forEach(v => { const l = waiting.filter(x => (valueOf(x, vl) || {}).id === v.id).map(x => String(x.text).slice(0, 300)); if (l.length) bv[v.name] = l; });
      { const l = waiting.filter(x => !valueOf(x, vl)).map(x => String(x.text).slice(0, 300)); if (l.length) bv['None yet'] = l; }
      if (waiting.length) collecting.waitingByCoreValue = bv;
    }
    return { meetings: out, coreValues: vl.map(v => v.name), tags: tl.filter(t => !t.retired).map(t => t.name) };
  });

  /* ----- the Staff Meeting Hub's agenda (agenda.mjs): add a topic on Dr. A's ask; undo_change takes it off ----- */
  const AG = addAgendaTools({ tool, S, store, cfg, now, todayIn, moved, ownerSid: () => ownerSid(), randId,
    sealBody: async (id, body) => Object.assign({ kid: cfg.rptKey.kid }, await sealJSONTo(cfg.rptKey.pub, body, 'cxlog:' + id)) });

  /* ----- Month-End Numbers (monthend.mjs): read; fill only with Dr. A's yes; the Staff Meeting Hub's tiles follow its totals ----- */
  const ME = addMonthEndTools({ tool, S, store, cfg, priv, now, todayIn, moved, ownerSid: () => ownerSid(),
    sealLog: async (id, body) => store.create('cxlog', id, Object.assign({ kid: cfg.rptKey.kid }, await sealJSONTo(cfg.rptKey.pub, body, 'cxlog:' + id)), ['at']) });

  /* ----- Onboarding (read only): each new hire's training plan, what's due today, what's behind, what's waiting for a
     trainer's sign-off and what's done. Same rules as the Onboarding page: a module's target date is training day N
     (Day 1 = the first office day on or after the start; office days from its Settings, Mon-Thu by default), a quiz counts
     at its pass mark, a skill check only once a trainer signs it off. Names as first name and last initial. Quiz answers,
     sign-off notes and feedback are never read out. Amir, 14 Dec 2026: "include the onboarding ... give me a summary of
     what needs to be done for that day." ----- */
  const oObj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const oArr = v => Array.isArray(v) ? v.filter(x => x != null) : v && typeof v === 'object' ? Object.keys(v).sort((a, b) => (+a) - (+b)).map(k => v[k]).filter(x => x != null) : [];
  const shortName = n => { const w = String(n || '').replace(/\s*\(.*\)\s*$/, '').trim().split(/\s+/).filter(Boolean); if (!w.length) return ''; if (/^dr\.?$/i.test(w[0])) return w.join(' '); return w.length > 1 ? w[0] + ' ' + w[w.length - 1][0].toUpperCase() + '.' : w[0]; };
  const wdOf = ymd => new Date(ymd + 'T12:00:00Z').getUTCDay();
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const KINDS = { read: 'Read', sop: 'SOP', doc: 'Document', video: 'Video', quiz: 'Quiz', skill: 'Skill check', task: 'Checklist', ack: 'Policy' };
  async function onbData() {
    await moved('onbMeta/moved', 'Onboarding');
    const [people, mods, tracks, setDoc, hub] = await Promise.all([store.list('onbPeople'), store.list('onbMods'), store.list('onbTracks'), store.get('onbState/settings'), store.get('hubRoster/live')]);
    const set = oObj(setDoc && setDoc.data);
    let od = oArr(set.officeDays).map(Number).filter(n => n >= 0 && n <= 6); if (!od.length) od = [1, 2, 3, 4];
    const pass = +set.pass >= 1 && +set.pass <= 100 ? +set.pass : 80;
    const M = {}; mods.forEach(d => { const m = d.data || {}; m.id = m.id || d.id; m.tracks = oArr(m.tracks); m.lessons = oArr(m.lessons).map(l => { l = oObj(l); if (l.kind === 'task') l.steps = oArr(l.steps); return l; }); M[m.id] = m; });
    const TR = {}; tracks.forEach(d => { TR[d.id] = Object.assign({ id: d.id }, d.data); });
    const ros = oObj(hub && hub.data && hub.data.people);
    return { people, M, TR, od, pass, ros };
  }
  function onbOf(D, doc, today) {
    const rec = oObj(doc.data), plan = oObj(rec.plan), prog = oObj(rec.progress), sign = oObj(rec.signoffs), log = oObj(rec.log), rid = doc.id;
    const isOff = ymd => D.od.includes(wdOf(ymd));
    const firstOff = ymd => { let d = ymd; for (let i = 0; i < 14 && !isOff(d); i++) d = addDays(d, 1); return d; };
    const dateOfDay = n => { if (!plan.start) return null; let d = firstOff(plan.start), c = 1, g = 0; while (c < n && g++ < 1000) { d = addDays(d, 1); if (isOff(d)) c++; } return d; };
    const dayNo = on => { if (!plan.start) return 0; let d = firstOff(plan.start); if (on < d) return 0; let c = 0, g = 0; while (d <= on && g++ < 2000) { if (isOff(d)) c++; d = addDays(d, 1); } return c; };
    const nextOff = ymd => { let d = addDays(ymd, 1); for (let i = 0; i < 14 && !isOff(d); i++) d = addDays(d, 1); return d; };
    const p = (m, l) => oObj(oObj(prog[m])[l]);
    const signed = (m, l) => !!oObj(sign[m])[l] && Object.keys(oObj(sign[m])[l]).length > 0;
    const state = (m, l) => {
      const x = p(m.id, l.id), has = Object.keys(x).length > 0, steps = oArr(l.steps), ticked = steps.filter((_, i) => oObj(x.checks)[i] || (Array.isArray(x.checks) && x.checks[i])).length;
      const done = l.kind === 'quiz' ? x.best != null && +x.best >= (+l.pass >= 1 && +l.pass <= 100 ? +l.pass : D.pass)
        : l.kind === 'skill' ? signed(m.id, l.id) : l.kind === 'ack' ? !!x.ack : l.kind === 'task' ? !!(x.done || (steps.length && ticked >= steps.length)) : !!x.done;
      if (done) return 'done';
      if (!has) return 'to do';
      if (l.kind === 'skill' && x.ready) return 'waiting for sign-off';
      if (l.kind === 'quiz' && x.tries) return 'quiz not passed yet (best ' + (x.best != null ? x.best + '%' : '-') + ')';
      if (l.kind === 'task' && ticked) return 'started (' + ticked + ' of ' + steps.length + ' steps)';
      return x.opened ? 'started' : 'to do';
    };
    const tids = Object.keys(oObj(plan.tracks)).filter(t => plan.tracks[t] && D.TR[t]);
    const tOrd = t => (D.TR[t] && D.TR[t].order) || 99;
    const seen = {}, mods = [];
    tids.forEach(t => Object.values(D.M).filter(m => m.tracks.includes(t)).forEach(m => { if (!seen[m.id]) { seen[m.id] = 1; mods.push(m); } }));
    mods.sort((a, b) => (a.day || 0) - (b.day || 0) || tOrd(a.tracks[0]) - tOrd(b.tracks[0]) || (a.order || 0) - (b.order || 0));
    const day = dayNo(today);
    const name = shortName((D.ros[rid] && D.ros[rid].name) || plan.name || rid);
    const lead = plan.lead ? shortName((D.ros[plan.lead] && D.ros[plan.lead].name) || plan.lead) : '';
    const sod = Date.parse(today + 'T00:00:00Z') - 14 * 3600e3; // (a little early; checked against the office's date below)
    const doneTodayKeys = new Set(Object.values(log).filter(e => e && e.at && e.at >= sod && todayIn(cfg.tz, e.at) === today && ['done', 'ack', 'quiz', 'task', 'signoff'].includes(e.t)).map(e => e.m + '|' + e.l));
    const all = mods.map(m => {
      const due = plan.start ? dateOfDay(Math.max(1, m.day || 1)) : null;
      const ls = m.lessons.map(l => ({ m, l, state: state(m, l) }));
      const done = ls.filter(x => x.state === 'done').length;
      return { m, due, ls, done, total: ls.length, complete: ls.length > 0 && done === ls.length };
    });
    const left = x => x.ls.filter(y => y.state !== 'done').map(y => ({ item: String(y.l.title || ''), kind: KINDS[y.l.kind] || y.l.kind || '', status: y.state, minutes: y.l.minutes || undefined }));
    const modOut = x => ({ module: String(x.m.title || x.m.id), trainingDay: x.m.day || 1, target: x.due || '', done: x.done + ' of ' + x.total, left: left(x) });
    const total = all.reduce((s, x) => s + x.total, 0), doneN = all.reduce((s, x) => s + x.done, 0);
    const status = String(plan.status || 'active');
    const waiting = []; all.forEach(x => x.ls.forEach(y => { if (y.state === 'waiting for sign-off') waiting.push({ module: String(x.m.title || ''), item: String(y.l.title || ''), since: (() => { const r = p(x.m.id, y.l.id).ready; return r ? todayIn(cfg.tz, r) : ''; })() }); }));
    const lastAt = Math.max(0, ...Object.values(log).map(e => (e && e.at) || 0));
    const nxt = nextOff(today);
    return {
      rid, name, title: String(plan.title || (D.ros[rid] && D.ros[rid].role) || ''), status, start: plan.start || '', trainer: lead,
      tracks: tids.map(t => String(D.TR[t].name || t)),
      trainingDay: day, officeDayToday: isOff(today), percentDone: total ? Math.round(doneN * 100 / total) : 0, itemsDone: doneN, itemsTotal: total,
      complete: total > 0 && doneN === total,
      dueToday: all.filter(x => !x.complete && x.due === today).map(modOut),
      overdue: all.filter(x => !x.complete && x.due && x.due < today).map(modOut),
      nextOfficeDay: nxt,
      dueNextOfficeDay: all.filter(x => !x.complete && x.due === nxt).map(modOut),
      waitingForSignOff: waiting,
      doneToday: all.flatMap(x => x.ls.filter(y => y.state === 'done' && doneTodayKeys.has(x.m.id + '|' + y.l.id)).map(y => ({ module: String(x.m.title || ''), item: String(y.l.title || '') }))),
      lastActivity: lastAt ? todayIn(cfg.tz, lastAt) : '',
      all
    };
  }
  const onbPick = (list, who) => { const q = String(who || '').trim().toLowerCase(); if (!q) return list; return list.filter(x => x.name.toLowerCase().includes(q) || x.rid.toLowerCase() === q); };
  const onbActive = x => x.status === 'active';
  tool('onboarding_today', 'Onboarding: what each new hire in training needs to do today (or on the date given) - the modules due that day with the items still left, anything overdue, what is waiting for a trainer to sign off, what they finished that day, and what is due the next office day. Leave who empty for everyone in training. Names are first name and last initial. Read only.', {
    who: S('A new hire\'s first name (optional)'), date: S('YYYY-MM-DD; defaults to today in the office')
  }, [], async a => {
    if (a.date && !(a.date && dateOk(a.date))) return { error: 'The date must be YYYY-MM-DD.' };
    const today = a.date || todayIn(cfg.tz);
    const D = await onbData();
    const list = onbPick(D.people.map(d => onbOf(D, d, today)).filter(x => x.start || x.itemsTotal), a.who);
    const act = a.who ? list : list.filter(onbActive);
    if (!act.length) return { date: today, people: [], note: a.who ? 'No one on an onboarding plan matches "' + a.who + '".' : 'No one is in onboarding training right now.' };
    return { date: today, weekday: WD[wdOf(today)], people: act.map(x => {
      const { all, rid, ...o } = x;
      if (!x.officeDayToday) o.note = 'Not an office training day; nothing is due on this date.';
      if (x.status !== 'active') o.note = 'Plan is ' + x.status + '.';
      if (x.trainingDay === 0 && x.start) o.note = 'Training starts ' + x.start + '.';
      return o;
    }) };
  });
  tool('onboarding_progress', 'Onboarding: every new hire with a training plan - start date, trainer, training day, percent done, how many modules are behind, items waiting for sign-off and last activity; with who, also every module on their plan (target date, done or what is left). Read only.', {
    who: S('A new hire\'s first name (optional; gives the full module list)'), all: { type: 'boolean', description: 'true to include finished, paused and archived plans' }
  }, [], async a => {
    const today = todayIn(cfg.tz), D = await onbData();
    let list = onbPick(D.people.map(d => onbOf(D, d, today)).filter(x => x.start || x.itemsTotal), a.who);
    if (!a.who && !a.all) list = list.filter(x => onbActive(x) && !x.complete);
    return { date: today, count: list.length, people: list.map(x => {
      const o = { name: x.name, title: x.title, status: x.complete ? 'complete' : x.status, start: x.start, trainer: x.trainer, tracks: x.tracks, trainingDay: x.trainingDay,
        percentDone: x.percentDone, itemsDone: x.itemsDone, itemsTotal: x.itemsTotal, modulesBehind: x.overdue.length, waitingForSignOff: x.waitingForSignOff.length, lastActivity: x.lastActivity };
      if (a.who) o.modules = x.all.map(m => ({ module: String(m.m.title || m.m.id), trainingDay: m.m.day || 1, target: m.due || '', status: m.complete ? 'done' : m.due && m.due < today ? 'behind' : m.done ? 'in progress' : 'not started', done: m.done + ' of ' + m.total, left: m.complete ? undefined : m.ls.filter(y => y.state !== 'done').map(y => String(y.l.title || '') + ' (' + y.state + ')') }));
      return o;
    }) };
  });

  /* What the Office Calendar shows without storing it as entries: staff birthdays (Staff Hub's dates, else the
     calendar's staff list; first name only, never the year), holidays and office closures (NLO Time Off's feed, else the
     handbook's fixed holidays, plus the calendar's own closures in Settings), who is out (NLO Time Off's feed) and admin
     days (calState/adminDays: a flag on the day itself, 'admin' or 'meeting' = admin day + staff meeting; not an entry). */
  const ymdOf = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const nthWd = (y, m, wd, n) => { const d = new Date(y, m, 1); d.setDate(1 + ((wd - d.getDay() + 7) % 7) + 7 * (n - 1)); return d; };
  const lastWd = (y, m, wd) => { const d = new Date(y, m + 1, 0); d.setDate(d.getDate() - ((d.getDay() - wd + 7) % 7)); return d; };
  function fixedHols(y) {
    const o = {}, thx = nthWd(y, 10, 4, 4), b = new Date(thx), a = new Date(thx); b.setDate(thx.getDate() - 1); a.setDate(thx.getDate() + 1);
    o[ymdOf(new Date(y, 0, 1))] = "New Year's Day"; o[ymdOf(lastWd(y, 4, 1))] = 'Memorial Day'; o[ymdOf(new Date(y, 6, 4))] = 'Independence Day';
    o[ymdOf(nthWd(y, 8, 1, 1))] = 'Labor Day'; o[ymdOf(b)] = 'Day Before Thanksgiving'; o[ymdOf(thx)] = 'Thanksgiving Day'; o[ymdOf(a)] = 'Day After Thanksgiving';
    o[ymdOf(new Date(y, 11, 25))] = 'Christmas Day'; return o;
  }
  const first = n => { const t = String(n || '').split(' (')[0].trim(); return /^dr\.?\s/i.test(t) ? t : t.split(' ')[0]; };
  async function timeOffFeed() {
    const k = await store.get('cadMirror/tofeed'), f = await store.get('toFeed/live');
    const key = k && k.data && k.data.key, iv = f && f.data && f.data.iv, ct = f && f.data && f.data.ct;
    if (!key || !iv || !ct) return null;
    const b = x => Buffer.from(String(x), 'base64');
    const ck = await crypto.subtle.importKey('raw', b(key), { name: 'AES-GCM' }, false, ['decrypt']);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b(iv), additionalData: new TextEncoder().encode('tofeed') }, ck, b(ct));
    const j = JSON.parse(new TextDecoder().decode(pt)); return j && Array.isArray(j.timeOff) ? j : null;
  }
  async function calDerived(from, to) {
    const rows = [], notes = [], y0 = +from.slice(0, 4), y1 = +to.slice(0, 4), inR = d => d >= from && d <= to;
    const [hub, staffDoc, setDoc, admDoc] = await Promise.all([store.get('hubRoster/live'), store.get('calState/staff'), store.get('calState/settings'), store.get('calState/adminDays')]);
    const adm = (admDoc && admDoc.data) || {};
    Object.keys(adm).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && inR(d) && (adm[d] === 'admin' || adm[d] === 'meeting'))
      .forEach(d => rows.push({ type: 'admin', title: adm[d] === 'meeting' ? 'Admin day + staff meeting' : 'Admin day', startDate: d, endDate: d, canChange: false }));
    const ppl = (hub && hub.data.people) || {}, dates = (hub && hub.data.dates) || {}, staff = (staffDoc && staffDoc.data) || {};
    const today = todayIn(cfg.tz, now()), active = p => !!p && p.active !== false && !(p.end && p.end <= today);
    const seen = {};
    const addBday = (name, md) => { if (!/^\d{2}-\d{2}$/.test(md) || seen[name + md]) return; seen[name + md] = 1;
      for (let y = y0; y <= y1; y++) { const d = y + '-' + md; if (inR(d)) rows.push({ type: 'bday', title: name + "'s birthday", startDate: d, endDate: d, canChange: false }); } };
    Object.keys(ppl).forEach(pid => { const p = ppl[pid], dd = dates[pid]; if (active(p) && dd && typeof dd.bday === 'string') addBday(first(p.nick || p.first || p.name), dd.bday); });
    Object.keys(staff).forEach(id => { const s = staff[id]; if (!s || typeof s !== 'object' || s.active === false || s.left) return;
      const bd = String(s.birthday || ''); if (/^\d{4}-\d{2}-\d{2}$/.test(bd) && !(ppl[id] && dates[id] && dates[id].bday)) addBday(first(s.name), bd.slice(5)); });
    let feed = null; try { feed = await timeOffFeed(); } catch (e) { notes.push("NLO Time Off's feed could not be opened, so who is out is missing and holidays are the handbook's."); }
    const hol = {};
    if (feed && feed.holidays && feed.holidays.length) feed.holidays.forEach(h => { if (h && h.date) hol[String(h.date).slice(0, 10)] = h.label || 'Day off'; });
    else for (let y = y0; y <= y1; y++) Object.assign(hol, fixedHols(y));
    const cl = (setDoc && setDoc.data && setDoc.data.closures) || {};
    Object.keys(cl).forEach(d => { hol[d] = cl[d] || 'Office closed'; });
    Object.keys(hol).filter(inR).forEach(d => rows.push({ type: 'holiday', title: String(hol[d]), startDate: d, endDate: d, canChange: false }));
    if (feed) feed.timeOff.forEach(t => { const st = String(t.start || '').slice(0, 10), en = String(t.end || t.start || '').slice(0, 10);
      if (st && st <= to && en >= from) rows.push({ type: 'out', title: 'Out: ' + first(t.employeeName) + (t.part ? ' (part day)' : ''), startDate: st, endDate: en, canChange: false }); });
    else if (!notes.length) notes.push("NLO Time Off's feed isn't set up, so who is out comes only from calendar entries.");
    return { rows, note: notes.join(' ') || undefined };
  }
  const CAL_SHOW = ['event', 'task', 'pto', 'holiday', 'lab', 'bday', 'anniv'], CAL_EDIT = ['event', 'task']; // (HR entries are never shown)
  const calRow = (id, e) => ({ event: id, type: e.type === 'pto' ? 'out' : e.type, title: e.type === 'pto' ? 'Out: ' + (e.staffName || '') : String(e.title || ''), startDate: e.startDate || '', endDate: e.endDate || e.startDate || '',
    time: e.time || '', repeats: e.recurrence || undefined, until: e.until || undefined, notes: e.type === 'pto' ? undefined : (e.notes ? String(e.notes).slice(0, 300) : undefined), done: e.type === 'task' ? !!e.done : undefined, canChange: CAL_EDIT.includes(e.type) });
  tool('calendar_list', 'Office Calendar: entries between two dates (default today and the next 14 days): events, tasks, who is out, holidays, birthdays, admin days (type admin: the whole day is an admin day, or an admin day + staff meeting). Repeating entries are listed once with how they repeat.', {
    from: S('YYYY-MM-DD (default today)'), to: S('YYYY-MM-DD (default 14 days on)'), q: S('Only entries whose title contains this') }, [], async a => {
    await moved('calMeta/moved', 'The Office Calendar');
    const from = dateOk(a.from || '') && a.from ? a.from : todayIn(cfg.tz, now()), to = dateOk(a.to || '') && a.to ? a.to : addDays(from, 14), q = String(a.q || '').toLowerCase();
    const list = (await store.list('calEvents')).filter(d => CAL_SHOW.includes(d.data.type)).filter(d => {
      const e = d.data, st = e.startDate || '', en = e.endDate || st;
      const rep = e.recurrence && st <= to && (!e.until || e.until >= from);
      return (rep || (st <= to && en >= from)) && (!q || String(e.title || e.staffName || '').toLowerCase().includes(q));
    }).map(d => calRow(d.id, d.data));
    const extra = await calDerived(from, to).catch(e => { console.error('calendar extras failed:', e && (e.status || e.name)); return { rows: [], note: 'Birthdays, holidays, time off and admin days could not be read just now.' }; });
    const all = list.concat(extra.rows.filter(r => !q || r.title.toLowerCase().includes(q))).sort((x, y) => (x.startDate + (x.time || '')).localeCompare(y.startDate + (y.time || '')));
    return { from, to, count: all.length, entries: all.slice(0, 300), note: extra.note };
  });
  // who is out between two dates on the Office Calendar (its own time-off entries and NLO Time Off's feed), for Cadence
  async function officeOut(from, to) {
    const ev = (await store.list('calEvents')).map(d => d.data).filter(e => e.type === 'pto' && (e.startDate || '') <= to && (e.endDate || e.startDate || '') >= from)
      .map(e => ({ name: first(e.staffName), startDate: e.startDate, endDate: e.endDate || e.startDate }));
    const feed = await timeOffFeed();
    return ev.concat(feed ? feed.timeOff.map(t => ({ name: first(t.employeeName), startDate: String(t.start || '').slice(0, 10), endDate: String(t.end || t.start || '').slice(0, 10) }))
      .filter(t => t.startDate && t.startDate <= to && t.endDate >= from) : []);
  }
  const CAD = addCadenceTools({ tool, S, store, cfg, now, todayIn, addDays, moved, officeOut, ownerSid: () => ownerSid(), randId,
    sealBody: async (id, body) => Object.assign({ kid: cfg.rptKey.kid }, await sealJSONTo(cfg.rptKey.pub, body, 'cxlog:' + id)) });
  async function ownerSid() { const r = (await store.list('roster', 500)).find(d => d.data.role === 'owner'); if (!r) throw new Error('No owner in the NLO Cases roster.'); return r.id; }
  function calCheck(x) {
    if (x.title !== undefined && !String(x.title).trim()) return 'Give it a title.';
    for (const k of ['startDate', 'endDate']) if (x[k] !== undefined && !(dateOk(x[k]) && x[k])) return 'Use YYYY-MM-DD for ' + k + '.';
    if (x.time !== undefined && x.time !== '' && !timeOk(x.time)) return 'Use HH:MM, 24-hour, for the time (or leave it out for all day).';
    return '';
  }
  async function calLog(user, req, id, before, after, undoOf) {
    await store.create('cxlog', req, Object.assign({ kid: cfg.rptKey.kid }, await sealJSONTo(cfg.rptKey.pub,
      { req, app: 'calendar', event: id, title: String(after.title || before && before.title || ''), before: before || null, after, by: user, at: new Date(now()).toISOString(), undoOf: undoOf || '' }, 'cxlog:' + req)), ['at']);
  }
  tool('calendar_add', 'Office Calendar: add an event or a task (not time off, HR or holidays). ONLY after Dr. A confirms the exact entry, with confirmed: true. Logged; it can be removed in the Office Calendar.', {
    type: S('event or task', { enum: CAL_EDIT }), title: S('Title'), startDate: S('YYYY-MM-DD'), endDate: S('YYYY-MM-DD (default: same day)'), time: S('HH:MM 24-hour for an event at a time; leave out for all day'),
    notes: S('Notes (no patient details)'), confirmed: { type: 'boolean' } }, ['type', 'title', 'startDate', 'confirmed'], async (a, user) => {
    if (a.confirmed !== true) return { error: 'Ask Dr. A to confirm this exact entry first, then call again with confirmed: true.' };
    await moved('calMeta/moved', 'The Office Calendar');
    if (!CAL_EDIT.includes(a.type)) return { error: 'Only events and tasks can be added here.' };
    const bad = calCheck(a); if (bad) return { error: bad };
    const end = a.endDate && a.endDate >= a.startDate ? a.endDate : a.startDate;
    const rec = { type: a.type, title: String(a.title).trim().slice(0, 200), staffId: null, staffName: null, startDate: a.startDate, endDate: end, time: a.type === 'event' && a.time ? a.time : null,
      notes: String(a.notes || '').trim().slice(0, 2000), recurrence: null, until: null, createdAt: now(), _by: await ownerSid() };
    const id = 'e' + now() + Math.floor(Math.random() * 999), req = 'c' + randId(16);
    await store.create('calEvents', id, rec, ['_up']);
    await calLog(user, req, id, null, rec);
    return { request: req, event: id, added: calRow(id, rec), note: 'It is on the Office Calendar now. To take it off, remove it in the Office Calendar.' };
  }, true);
  tool('calendar_change', 'Office Calendar: change an event or task (title, dates, time, notes). ONLY after Dr. A confirms the exact change, with confirmed: true. The earlier copy is logged and undo_change puts it back.', {
    event: S('The entry id from calendar_list'), title: S('New title'), startDate: S('YYYY-MM-DD'), endDate: S('YYYY-MM-DD'), time: S('HH:MM 24-hour, or empty for all day'), notes: S('New notes'), confirmed: { type: 'boolean' } }, ['event', 'confirmed'], async (a, user) => {
    if (a.confirmed !== true) return { error: 'Ask Dr. A to confirm this exact change first, then call again with confirmed: true.' };
    await moved('calMeta/moved', 'The Office Calendar');
    const id = String(a.event || ''); if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return { error: 'Not an entry id.' };
    const d = await store.get('calEvents/' + id); if (!d) return { error: 'No such entry.' };
    if (!CAL_EDIT.includes(d.data.type)) return { error: 'Only events and tasks can be changed here.' };
    const bad = calCheck(a); if (bad) return { error: bad };
    const before = Object.assign({}, d.data); delete before._up;
    const after = Object.assign({}, before);
    if (a.title !== undefined) after.title = String(a.title).trim().slice(0, 200);
    if (a.notes !== undefined) after.notes = String(a.notes).trim().slice(0, 2000);
    if (a.startDate !== undefined) after.startDate = a.startDate;
    if (a.endDate !== undefined) after.endDate = a.endDate;
    if (after.recurrence || !after.endDate || after.endDate < after.startDate) after.endDate = after.startDate;
    if (a.time !== undefined) after.time = after.type === 'event' && a.time ? a.time : null;
    if (JSON.stringify(after) === JSON.stringify(before)) return { error: 'Nothing would change.' };
    after._by = await ownerSid(); const req = 'c' + randId(16);
    await calLog(user, req, id, before, after);
    try { await store.replace('calEvents/' + id, after, d.updateTime, ['_up']); } catch (e) { if (e.status === 400 || e.status === 409 || e.status === 412) return { error: 'Someone changed that entry a moment ago; nothing was changed. Read it again first.' }; throw e; }
    return { request: req, event: id, from: calRow(id, before), to: calRow(id, after), status: 'done' };
  }, true);

  tool('inventory_low_stock', 'NLO Inventory supplies at or below their minimum (read only).', {}, [], async () => {
    const items = (await store.list('invItems')).map(d => d.data).filter(i => !i.archived && Number(i.min) > 0 && Number(i.qty) <= Number(i.min));
    return { count: items.length, items: items.map(i => ({ name: i.name, onHand: i.qty, min: i.min, unit: i.unit || '', vendor: i.vendor || '', category: i.cat || '', location: i.location || '' })).sort((a, b) => String(a.name).localeCompare(String(b.name))) };
  });
  tool('inventory_search', 'Find NLO Inventory supplies by name, SKU, category or vendor (read only). Gives each supply\'s id (for cart_add), what it is bought in, the vendors that sell it and how many are in the cart now.', { q: S('What to look for') }, ['q'], async a => {
    const q = String(a.q || '').toLowerCase(), [docs, cart] = await Promise.all([store.list('invItems'), store.get('invState/cart')]);
    const inCart = {}; IC.listOf(cart && cart.data.lines).forEach(c => { if (c && c.itemId) inCart[c.itemId] = (inCart[c.itemId] || 0) + (Number(c.qty) || 0); });
    const items = docs.map(d => Object.assign({}, d.data, { id: d.data.id || d.id })).filter(i => !i.archived && [i.name, i.sku, i.cat, i.vendor].concat(IC.allSources(i).map(s => (s.vendor || '') + ' ' + (s.sku || ''))).some(v => String(v || '').toLowerCase().includes(q)));
    return { count: items.length, items: items.slice(0, 50).map(i => ({ id: i.id, name: i.name, sku: i.sku || '', onHand: i.qty, min: i.min, unit: i.unit || '', vendor: i.vendor || '', category: i.cat || '', location: i.location || '', price: i.price,
      boughtIn: IC.perBuy(i) > 1 ? IC.buyUnit(i) + ' of ' + IC.qtyUnit(IC.perBuy(i), IC.countUnit(i)) : IC.countUnit(i),
      sources: IC.allSources(i).map(s => ({ vendor: s.vendor || '', sku: s.sku || '', pricePerBuyUnit: IC.buyPriceOf(i, s) })), inCart: inCart[i.id] || 0 })) };
  });
  tool('inventory_orders', 'NLO Inventory supply orders that are open or backordered (read only).', {}, [], async () => {
    const os = (await store.list('invOrders')).map(d => Object.assign({ id: d.id }, d.data)).filter(o => o.status === 'open' || o.status === 'backordered');
    const ids = [...new Set(os.flatMap(o => IC.listOf(o.items).map(l => l && l.itemId).filter(Boolean)))], its = {};
    (await Promise.all(ids.map(id => store.get('invItems/' + id)))).forEach(d => { if (d) its[d.id] = d.data; });
    return { count: os.length, orders: os.map(o => ({ id: o.id, vendor: o.vendor || '', status: o.status, orderedAt: o.orderedAt || o.at || '', orderedBy: o.orderedBy || '', method: o.method || '', orderNumber: o.orderNumber || '',
      expected: o.expectedDelivery || o.expected || '', note: o.note || undefined, lines: IC.listOf(o.items).map((l, k) => {
        const it = l.itemId ? its[l.itemId] : null, pp = IC.receivePlaceholderPrice(l, o, it ? Object.assign({ id: l.itemId }, it) : null);
        return { line: k + 1, name: l.name || '', sku: l.sku || undefined, qty: Number(l.qty) || 0, unit: l.unit || 'ea', addsToStock: IC.linePer(l) > 1 ? IC.qtyUnit(IC.lineStockDelta(l), l.countUnit || 'ea') : undefined,
          priceEach: pp != null ? pp : undefined, onHandNow: it ? Number(it.qty) || 0 : undefined, isSupply: !!it }; }) })) };
  });

  /* ----- NLO Inventory: the cart, the order email and "It's ordered" (Amir, 14 Dec 2026: "Need you to be able to add to the
     cart and send emails for the ones I approve (place the order) and then move them ordered.") Done as the app's own buttons do
     them (invcart.mjs), as Dr. A: his adds carry his OK; an order leaves the cart and is saved in one step with the change counter
     the alert script watches. The email itself goes from Dr. A's Gmail, sent by Claude only after he says yes to that email. ----- */
  // NLO Inventory is in this project once it was moved over (the app checks invMeta/moved is there, backend.js)
  const invMoved = async () => { if (!await store.get('invMeta/moved')) throw new Error('NLO Inventory is still in its old database. Move it from its Admin settings to use it here.'); };
  const invStamp = async () => ({ by: 'Dr. A', byId: await ownerSid(), at: new Date(now()).toISOString() });
  const invRev = sid => ({ path: 'invState/rev', data: { upBy: sid }, mask: ['upBy'], serverTime: ['up'], inc: { n: 1 } });
  const invCartWrite = (cart, lines, ok, sid) => Object.assign({ path: 'invState/cart', data: { lines: IC.clean(lines) || [], ok: IC.clean(ok) || {}, upBy: sid }, serverTime: ['up'] }, cart ? { updateTime: cart.updateTime } : { exists: false });
  const invLogWrite = (entry, sid) => { const mon = entry.date.slice(0, 7); return { path: 'invLog/m' + mon + '~' + sid, data: { e: { [entry.id]: IC.clean(Object.assign({}, entry, { byId: sid })) }, mon, who: sid, upBy: sid }, mask: ['e.`' + entry.id + '`', 'mon', 'who', 'upBy'], serverTime: ['up'] }; };
  async function invCart() { const c = await store.get('invState/cart'); const d = c ? c.data : {}; return { doc: c, lines: IC.listOf(d.lines).map(x => IC.withLineId(Object.assign({}, x))), ok: Object.assign({}, d.ok && typeof d.ok === 'object' ? d.ok : {}) }; }
  async function invItem(id) { id = String(id || ''); if (!/^[A-Za-z0-9_.:-]{1,120}$/.test(id)) return null; const d = await store.get('invItems/' + id); return d && !d.data.archived ? Object.assign({}, d.data, { id: d.data.id || d.id }) : null; }
  async function invCommit(writes) { try { return await store.commit(writes); } catch (e) { if ([400, 409, 412].includes(e.status)) { const x = new Error('stale'); x.stale = true; throw x; } throw e; } }
  async function invLog(user, req, body) {
    await store.create('cxlog', req, Object.assign({ kid: cfg.rptKey.kid }, await sealJSONTo(cfg.rptKey.pub, Object.assign({ req, app: 'inventory', by: user, at: new Date(now()).toISOString() }, body), 'cxlog:' + req)), ['at']);
  }
  const STALE = { error: 'Someone changed the cart a moment ago; nothing was changed. Read it again (inventory_cart) and try again.' };
  const lineRow = (c, ok) => ({ lineId: c.lineId, itemId: c.itemId || '', name: c.name || '', sku: c.sku || '', qty: Number(c.qty) || 0, unit: c.unit || 'ea', per: IC.linePer(c) > 1 ? IC.linePer(c) + ' ' + (c.countUnit || 'ea') + ' each' : undefined,
    price: Number(c.price) || 0, lineTotal: IC.round2((Number(c.qty) || 0) * (Number(c.price) || 0)), addedBy: c.addedBy || '', addedAt: c.addedAt || '', note: c.note || undefined, okByDrA: !!IC.okOf(c, ok) });
  const vendorKey = (lines, name) => { const vs = [...new Set(lines.map(c => c.vendor || ''))]; const n = String(name == null ? '' : name).trim(); return vs.find(v => v === n) ?? vs.find(v => v.toLowerCase() === n.toLowerCase()) ?? (n ? vs.find(v => v && IC.vendorNamesSimilar(v, n)) : undefined); };

  tool('inventory_cart', 'NLO Inventory\'s shared cart, by vendor: each line (lineId, supply, qty, price, who added it, whether Dr. A OK\'d it), each vendor\'s total and how that vendor takes orders (read only).', {}, [], async () => {
    const [{ lines, ok }, vendors] = await Promise.all([invCart(), store.list('invVendors').then(l => l.map(d => d.data))]), by = {};
    lines.forEach(c => { (by[c.vendor || ''] = by[c.vendor || ''] || []).push(c); });
    return { lines: lines.length, vendors: Object.keys(by).map(vn => { const v = IC.vendorByName(vendors, vn) || {}, ls = by[vn];
      return { vendor: vn || '(no vendor)', orderEmail: v.repEmail || v.email || '', website: v.portal || '', phone: v.tollFree || v.phone || '', account: v.acct || '',
        lines: ls.map(c => lineRow(c, ok)), total: IC.round2(ls.reduce((a, c) => a + (Number(c.qty) || 0) * (Number(c.price) || 0), 0)) }; }) };
  });
  tool('cart_add', 'NLO Inventory: add a supply to the cart, as the app\'s Add to cart does for Dr. A (his OK goes on with it). qty is in what the supply is bought in (inventory_search: boughtIn). If it is already in the cart, the qty is added to its line. ONLY after Dr. A confirms the exact supply and quantity, with confirmed: true. Logged; undo_change takes it back out.', {
    item: S('The supply id from inventory_search'), qty: { type: 'number', exclusiveMinimum: 0, maximum: 999, description: 'How many, in what it is bought in' }, vendor: S('Which vendor (one of the supply\'s sources); leave out for its usual one'),
    note: S('A note on the line (optional)'), confirmed: { type: 'boolean' } }, ['item', 'qty', 'confirmed'], async (a, user) => {
    if (a.confirmed !== true) return { error: 'Ask Dr. A to confirm this exact supply and quantity first, then call again with confirmed: true.' };
    await invMoved();
    const qty = IC.round2(a.qty); if (!(qty > 0 && qty <= 999)) return { error: 'Give a quantity above 0.' };
    const item = await invItem(a.item); if (!item) return { error: 'No supply with that id (use inventory_search).' };
    let vendor;
    if (a.vendor) { const src = IC.allSources(item).find(s => s.vendor === a.vendor) || IC.allSources(item).find(s => IC.vendorNamesSimilar(s.vendor, a.vendor));
      if (!src) return { error: item.name + ' is not set up with that vendor. Its vendors: ' + (IC.allSources(item).map(s => s.vendor).filter(Boolean).join(', ') || 'none') + '.' }; vendor = src.vendor || a.vendor; }
    const s = await invStamp(), { doc, lines, ok } = await invCart();
    const ex = lines.find(c => c && c.itemId === item.id);
    if (ex && vendor && (ex.vendor || '') !== vendor) return { error: item.name + ' is already in the cart from ' + (ex.vendor || 'no vendor') + '. Change that line in NLO Inventory, or add it from there.' };
    const before = ex ? JSON.parse(JSON.stringify(ex)) : null, okBefore = ex && ok[ex.lineId] ? Object.assign({}, ok[ex.lineId]) : null;
    const line = IC.cartAddTo(lines, ok, item, qty, s, { vendor, note: a.note ? String(a.note).trim().slice(0, 300) : '' });
    try { await invCommit([invCartWrite(doc, lines, ok, s.byId), invRev(s.byId)]); } catch (e) { if (e.stale) return STALE; throw e; }
    const req = 'c' + randId(16), what = (before ? 'Added ' : 'Put ') + IC.qtyUnit(qty, line.unit) + ' of ' + line.name + ' ' + (before ? 'to its cart line (now ' + IC.qtyUnit(line.qty, line.unit) + ')' : 'in the cart') + (line.vendor ? ', from ' + line.vendor : '');
    await invLog(user, req, { kind: 'cart', what, lineId: line.lineId, before, okBefore, after: IC.clean(line), okAfter: ok[line.lineId] });
    return { request: req, done: what, line: lineRow(line, ok) };
  }, true);
  tool('cart_change', 'NLO Inventory: change how many of a supply are in the cart (0 takes its line out), as the app does for Dr. A. ONLY after Dr. A confirms the exact change, with confirmed: true. Logged; undo_change puts it back.', {
    item: S('The supply id (inventory_cart: itemId)'), qty: { type: 'number', minimum: 0, maximum: 999, description: 'The new quantity, in what it is bought in; 0 takes it out of the cart' }, confirmed: { type: 'boolean' } }, ['item', 'qty', 'confirmed'], async (a, user) => {
    if (a.confirmed !== true) return { error: 'Ask Dr. A to confirm this exact change first, then call again with confirmed: true.' };
    await invMoved();
    const qty = Math.max(0, IC.round2(a.qty) || 0), s = await invStamp(), { doc, lines, ok } = await invCart();
    const i = lines.findIndex(c => c && c.itemId === String(a.item || '')); if (i < 0) return { error: 'That supply is not in the cart.' };
    const before = JSON.parse(JSON.stringify(lines[i])), okBefore = ok[before.lineId] ? Object.assign({}, ok[before.lineId]) : null;
    if ((Number(before.qty) || 0) === qty) return { error: 'It already has that quantity.' };
    let after = null, writes, what;
    if (!qty) { lines.splice(i, 1); delete ok[before.lineId]; what = 'Took ' + before.name + ' out of the cart (' + IC.qtyUnit(before.qty, before.unit) + ')';
      writes = [invCartWrite(doc, lines, ok, s.byId), invLogWrite(IC.removedLogEntry(before, s), s.byId), invRev(s.byId)]; }
    else { after = IC.cartSetQtyIn(lines, ok, before.itemId, qty, s); what = 'Changed ' + before.name + ' in the cart from ' + IC.qtyUnit(before.qty, before.unit) + ' to ' + IC.qtyUnit(qty, before.unit);
      writes = [invCartWrite(doc, lines, ok, s.byId), invRev(s.byId)]; }
    try { await invCommit(writes); } catch (e) { if (e.stale) return STALE; throw e; }
    const req = 'c' + randId(16);
    await invLog(user, req, { kind: 'cart', what, lineId: before.lineId, before, okBefore, after: after ? IC.clean(after) : null, okAfter: after ? ok[after.lineId] : null });
    return { request: req, done: what, line: after ? lineRow(after, ok) : undefined };
  }, true);
  tool('order_email', 'NLO Inventory: the order email for one vendor\'s cart lines, word for word what the app\'s Email button writes (to, subject, body, signed by Dr. A), and the lines it covers (read only; nothing is sent). Show Dr. A the whole email and the total; only on his yes to that exact email, send it from his Gmail (akhavan.ak@gmail.com is where the app\'s emails have gone from), then call mark_ordered with these same lines.', {
    vendor: S('The vendor, as inventory_cart shows it'), lines: { type: 'array', items: { type: 'string' }, description: 'Only these lineIds (default: all of that vendor\'s lines)' } }, ['vendor'], async a => {
    const [{ lines, ok }, vendors, ml, people] = await Promise.all([invCart(), store.list('invVendors').then(l => l.map(d => d.data)), store.get('invMl/info'), store.list('roster', 500)]);
    const vn = vendorKey(lines, a.vendor); if (vn === undefined) return { error: 'No cart lines for that vendor. In the cart: ' + ([...new Set(lines.map(c => c.vendor || '(no vendor)'))].join(', ') || 'nothing') + '.' };
    let ls = lines.filter(c => (c.vendor || '') === vn);
    if (Array.isArray(a.lines) && a.lines.length) { const want = new Set(a.lines.map(String)); ls = ls.filter(c => want.has(c.lineId)); if (ls.length !== want.size) return { error: 'Some of those lines are not in the cart for ' + (vn || 'no vendor') + ' (read inventory_cart again).' }; }
    const v = IC.vendorByName(vendors, vn) || { name: vn }, owner = people.find(d => d.data.role === 'owner'), mail = IC.orderEmail(v, vn, ls, owner && owner.data.name, IC.mlOrderSay(ml && ml.data, vn));
    const total = IC.round2(ls.reduce((s2, c) => s2 + (Number(c.qty) || 0) * (Number(c.price) || 0), 0));
    return { vendor: vn, to: mail.to, subject: mail.subject, body: mail.body, total, lines: ls.map(c => ({ lineId: c.lineId, qty: Number(c.qty) || 0, name: c.name, okByDrA: !!IC.okOf(c, ok) })),
      note: mail.to ? 'Nothing is sent. Show Dr. A this email and the total; send it only on his yes, then mark_ordered with these lines.' : 'There is no email saved for ' + (vn || 'this vendor') + ' in NLO Inventory (Vendors). Ask Dr. A where it should go, or how he wants to order.' };
  });
  tool('mark_ordered', 'NLO Inventory: mark cart lines as ordered, as the app\'s "It\'s ordered" does: they leave the cart and become one open order for that vendor, stamped as ordered by Dr. A today, in one step. Call it after the order went out (for an email: after it was sent), with the lines order_email gave. ONLY with Dr. A\'s yes, with confirmed: true. Logged; undo_change voids the order and puts the lines back in the cart.', {
    vendor: S('The vendor, as inventory_cart shows it'), lines: { type: 'array', minItems: 1, items: { type: 'object', properties: { lineId: S('Cart line id'), qty: { type: 'number', exclusiveMinimum: 0 } }, required: ['lineId', 'qty'], additionalProperties: false }, description: 'The lines and quantities ordered (from order_email)' },
    method: S('How it was ordered (default email)', { enum: ['email', 'online', 'call', 'text', 'rep', 'other'] }), orderNumber: S('The vendor\'s order number, if there is one'), expected: S('Expected delivery, YYYY-MM-DD (optional)'), note: S('A note on the order (optional)'),
    confirmed: { type: 'boolean' } }, ['vendor', 'lines', 'confirmed'], async (a, user) => {
    if (a.confirmed !== true) return { error: 'Ask Dr. A first, then call again with confirmed: true.' };
    await invMoved();
    if (a.expected && !(dateOk(a.expected) && a.expected)) return { error: 'Use YYYY-MM-DD for the expected delivery.' };
    const s = await invStamp(), [{ doc, lines, ok }, settings] = await Promise.all([invCart(), store.get('invState/settings')]);
    const vn = vendorKey(lines, a.vendor); if (vn === undefined) return { error: 'No cart lines for that vendor (read inventory_cart again).' };
    const snap = [], before = [];
    for (const x of a.lines) {
      const c = lines.find(l => l.lineId === String(x.lineId)); const q = IC.round2(x.qty);
      if (!c || (c.vendor || '') !== vn) return { error: 'A line is no longer in the cart for ' + (vn || 'no vendor') + '; someone may have just ordered it. Read inventory_cart again.' };
      if (!(q > 0) || q > (Number(c.qty) || 0)) return { error: c.name + ' has ' + IC.qtyUnit(c.qty, c.unit) + ' in the cart now, not ' + q + '. Read it again and redo the email.' };
      const l = Object.assign({}, c, { qty: q }); l.okd = IC.okOf(l, ok) || null; snap.push(l);
      before.push({ line: JSON.parse(JSON.stringify(c)), ok: ok[c.lineId] ? Object.assign({}, ok[c.lineId]) : null, qty: q });
    }
    const r = IC.placeIn(lines, ok, vn, snap, { method: a.method || 'email', orderNumber: a.orderNumber, expected: a.expected, note: a.note ? String(a.note).slice(0, 500) : '' }, s, todayIn(cfg.tz, now()));
    if (!r) return { error: 'Those cart lines are gone; someone may have just ordered them.' };
    const order = IC.clean(r.order), t = now(), items = (await Promise.all([...new Set(order.items.map(l => l.itemId).filter(Boolean))].map(id => store.get('invItems/' + id)))).filter(Boolean);
    const writes = [invCartWrite(doc, r.lines, ok, s.byId), { path: 'invOrders/' + order.id, data: Object.assign({}, order, { upBy: s.byId }), exists: false, serverTime: ['up'] }]
      .concat(items.map(d => ({ path: 'invItems/' + d.id, data: { lastOrderedVendorId: order.vendor || '', lastOrderedTimestamp: t, upBy: s.byId }, mask: ['lastOrderedVendorId', 'lastOrderedTimestamp', 'upBy'], exists: true, serverTime: ['up'] })));
    if (settings && settings.data.alertsOn === true) writes.push({ path: 'invAlerts/a' + randId(10), data: Object.assign(IC.clean(IC.orderedAlert(order, t)), { upBy: s.byId }), exists: false, serverTime: ['up'] });
    writes.push(invRev(s.byId));
    let res; try { res = await invCommit(writes); } catch (e) { if (e.stale) return STALE; throw e; }
    const total = IC.round2(order.items.reduce((x, l) => x + (Number(l.lineTotal) || 0), 0)), req = 'c' + randId(16);
    const what = 'Marked ordered from ' + (vn || 'no vendor') + ' by ' + order.method + ': ' + order.items.map(l => IC.qtyUnit(l.qty, l.unit) + ' ' + l.name).join('; ') + ' (' + IC.money(total) + ')';
    await invLog(user, req, { kind: 'order', what, order: order.id, orderUpdateTime: res[1] || '', vendor: vn, lines: before });
    return { request: req, done: what, order: order.id, status: 'open', dateOrdered: order.dateOrdered, total, leftInCart: r.lines.filter(c => (c.vendor || '') === vn).length };
  }, true);
  /* ----- receiving (Amir, 15 Dec 2026: "can you work on being able to move orders to received through your connector?"): the
     app's Receive dialog, as Dr. A, all in one step: the order received, a backorder for what came short, the stock, the dollars
     in the activity log, the price paid remembered on the supply, the alert. undo_change reopens it as "Reopen (undo the receive)"
     does, and voids the backorder it made if nobody touched it. ----- */
  const invLogWrites = (entries, sid) => { const by = {}; entries.forEach(e => { const m = e.date.slice(0, 7); (by[m] = by[m] || {})[e.id] = IC.clean(Object.assign({}, e, { byId: sid })); });
    return Object.keys(by).map(mon => ({ path: 'invLog/m' + mon + '~' + sid, data: { e: by[mon], mon, who: sid, upBy: sid }, mask: Object.keys(by[mon]).map(id => 'e.`' + id + '`').concat(['mon', 'who', 'upBy']), serverTime: ['up'] })); };
  const invAllLog = async () => (await store.list('invLog', 20000)).flatMap(d => Object.values((d.data && d.data.e) || {})).filter(Boolean);
  async function invItemsNow(ids) { const out = {}; (await Promise.all(ids.map(id => store.get('invItems/' + id)))).forEach((d, k) => { if (d && !d.data.deleted) out[ids[k]] = d; }); return out; }
  // a patch, the app's way (backend.js patchOf): each field replaced whole, a null one removed
  const orderPatchWrite = (path, patch, ut, sid) => { const data = {}; Object.keys(patch).forEach(k => { if (patch[k] != null) data[k] = IC.clean(patch[k]); });
    return { path, data: Object.assign(data, { upBy: sid }), mask: Object.keys(patch).concat(['upBy']), updateTime: ut, serverTime: ['up'] }; };
  const stockWrite = (d, delta, more, sid) => { const qty = Math.max(0, Math.round(((Number(d.data.qty) || 0) + Number(delta)) * 1000) / 1000), data = { qty, upBy: sid }, mask = ['qty', 'upBy'];
    Object.keys(more || {}).forEach(k => { mask.push(k); if (more[k] != null) data[k] = IC.clean(more[k]); });
    return { w: { path: 'invItems/' + d.id, data, mask, updateTime: d.updateTime, serverTime: ['up'] }, from: Number(d.data.qty) || 0, to: qty }; };
  const RSTALE = { error: 'That order or one of its supplies changed a moment ago; nothing was changed. Read inventory_orders again and try again.' };

  tool('mark_received', 'NLO Inventory: receive an open or backordered order, as the app\'s Receive does, as Dr. A, in one step: stock goes up by what came, its dollars go in the activity log (the budget), the price paid is remembered for that vendor, and a line that came short keeps the rest on order as a backorder (unless backorder: false). Lines you leave out came as ordered, at the price inventory_orders shows (priceEach). count: false is the app\'s "Mark received, don\'t count" (only the status changes). ONLY after Dr. A confirms this exact order and what came (each line\'s qty), with confirmed: true. Logged; undo_change reopens it (stock and dollars taken back).', {
    order: S('The order id from inventory_orders'),
    lines: { type: 'array', items: { type: 'object', properties: { line: { type: 'integer', minimum: 1, description: 'The line number from inventory_orders' }, qty: { type: 'number', minimum: 0, description: 'How many came, in what it was ordered in' },
      price: { type: 'number', minimum: 0, description: 'Price each, if not the one shown' }, discount: { type: 'number', minimum: 0, description: 'Line discount in dollars' } }, required: ['line', 'qty'], additionalProperties: false }, description: 'Only the lines that differ from the order (came short, or another price)' },
    shipping: { type: 'number', minimum: 0, description: 'Shipping on the invoice (default: what the order has)' }, tax: { type: 'number', minimum: 0, description: 'Sales tax on the invoice' }, discount: { type: 'number', minimum: 0, description: 'Order discount in dollars' },
    invoiceNumber: S('Invoice number (optional)'), reason: S('What it cost (default paid)', { enum: ['paid', 'discount', 'points', 'free', 'sample'] }),
    backorder: { type: 'boolean', description: 'Keep what came short on order (default true)' }, count: { type: 'boolean', description: 'false: mark received without adding to stock or the budget (default true)' },
    confirmed: { type: 'boolean' } }, ['order', 'confirmed'], async (a, user) => {
    if (a.confirmed !== true) return { error: 'Ask Dr. A to confirm this exact order and what came first, then call again with confirmed: true.' };
    await invMoved();
    const oid = String(a.order || ''); if (!/^[A-Za-z0-9_.:-]{1,120}$/.test(oid)) return { error: 'No order with that id (use inventory_orders).' };
    const od = await store.get('invOrders/' + oid); if (!od) return { error: 'No order with that id (use inventory_orders).' };
    const order = Object.assign({}, od.data, { id: od.data.id || oid });
    if (order.status === 'received') return { error: 'That order was already received' + (order.receivedBy ? ' by ' + order.receivedBy : '') + '.' };
    if (order.status !== 'open' && order.status !== 'backordered') return { error: 'That order is ' + (order.status || 'not open') + ', so it cannot be received.' };
    const count = a.count !== false, n = IC.listOf(order.items).length, given = {};
    if (!count && ((a.lines || []).length || a.shipping != null || a.tax != null || a.discount != null || a.reason)) return { error: 'With count: false nothing is counted, so leave out lines, prices, shipping, tax and the reason.' };
    for (const x of a.lines || []) { const k = Number(x.line) - 1; if (!(k >= 0 && k < n)) return { error: 'That order has ' + n + ' line(s); line ' + x.line + ' is not one of them.' }; if (given[k]) return { error: 'Line ' + x.line + ' is given twice.' }; given[k] = x; }
    const s = await invStamp(), [settings, log] = await Promise.all([store.get('invState/settings'), invAllLog()]);
    const ids = [...new Set(IC.listOf(order.items).map(l => l && l.itemId).filter(Boolean))], docs = await invItemsNow(ids);
    const itemById = id => docs[id] ? Object.assign({}, docs[id].data, { id }) : null, reason = a.reason || 'paid';
    const opts = count ? { lines: IC.receiveLines(order, given, reason, itemById), discount: ['free', 'points', 'sample'].includes(reason) ? 0 : Number(a.discount) || 0, tax: Number(a.tax) || 0,
      shipping: a.shipping != null ? a.shipping : '', reason, makeBackorder: a.backorder !== false, invoiceNumber: a.invoiceNumber ? String(a.invoiceNumber).trim().slice(0, 60) || null : null } : { count: false };
    const P = IC.receivePlan(order, oid, opts, s, { log, itemById, today: todayIn(cfg.tz, now()) }), claim = 'k' + IC.uid();
    const trail = IC.trailAdd(order.trail, 'received', s, count ? null : { note: 'stock not counted' });
    const writes = [orderPatchWrite('invOrders/' + oid, Object.assign({}, P.patch, { trail, claim }), od.updateTime, s.byId)], stockRows = [], srcBefore = {}, srcAfter = {};
    Object.keys(P.stock).forEach(id => { const d = docs[id]; if (!d) return; const more = P.items(id, Object.assign({}, d.data));
      if (more.sources) { srcBefore[id] = d.data.sources == null ? null : d.data.sources; srcAfter[id] = IC.clean(more.sources); }
      const r = stockWrite(d, P.stock[id], more, s.byId); writes.push(r.w); stockRows.push({ supply: d.data.name || id, added: P.stock[id], onHand: r.from + ' → ' + r.to }); });
    writes.push(...invLogWrites(P.log, s.byId));
    P.orders.forEach(b => writes.push({ path: 'invOrders/' + b.id, data: Object.assign(IC.clean(b), { upBy: s.byId }), exists: false, serverTime: ['up'] }));
    const t = now(), after = Object.assign({}, order, P.patch);
    if (settings && settings.data.alertsOn === true) writes.push({ path: 'invAlerts/a' + randId(10), data: Object.assign(IC.clean(IC.orderEventAlert('received', after, t)), { upBy: s.byId }), exists: false, serverTime: ['up'] });
    writes.push(invRev(s.byId));
    let res; try { res = await invCommit(writes); } catch (e) { if (e.stale) return RSTALE; throw e; }
    const items = IC.listOf(after.items), sub = items.reduce((x, l) => x + IC.orderItemCost(l), 0);
    const total = IC.round2(sub - (Number(after.discount) || 0) + (Number(after.invoiceTaxes) || 0) + (Number(after.invoiceShipping != null ? after.invoiceShipping : after.shipping) || 0));
    const bo = P.orders[0], boIdx = bo ? writes.findIndex(w => w.path === 'invOrders/' + bo.id) : -1, req = 'c' + randId(16);
    const what = (count ? 'Received the ' : 'Marked received (stock not counted) the ') + (order.vendor || '') + ' order: ' + items.map(l => IC.qtyUnit(l.qty, l.unit) + ' ' + l.name).join('; ') + (count ? ' (' + IC.money(total) + ')' : '') + (bo ? '; backorder for ' + bo.items.map(l => IC.qtyUnit(l.qty, l.unit) + ' ' + l.name).join('; ') : '');
    const changed = {}; Object.keys(P.patch).concat(['trail', 'claim']).forEach(k => { changed[k] = { before: od.data[k] === undefined ? null : od.data[k], after: k === 'trail' ? null : k === 'claim' ? claim : IC.clean(P.patch[k]) }; });
    await invLog(user, req, { kind: 'receive', what, order: oid, vendor: order.vendor || '', claim, changed, backorder: bo ? bo.id : '', backorderUpdateTime: boIdx >= 0 ? res[boIdx] || '' : '', srcBefore, srcAfter });
    return { request: req, done: what, order: oid, status: 'received', receivedBy: s.by, received: s.at, total: count ? total : undefined, stock: stockRows, backorder: bo ? { order: bo.id, lines: bo.items.map(l => IC.qtyUnit(l.qty, l.unit) + ' ' + l.name) } : undefined };
  }, true);

  async function invUndo(user, req, e) {
    await invMoved();
    const s = await invStamp(), { doc, lines, ok } = await invCart(), same = (x, y) => JSON.stringify(IC.clean(x)) === JSON.stringify(IC.clean(y));
    const nreq = 'c' + randId(16);
    if (e.kind === 'cart') {
      const i = lines.findIndex(c => c.lineId === e.lineId), cur = i >= 0 ? lines[i] : null;
      if (e.after ? !(cur && same(cur, e.after)) : !!cur || lines.some(c => e.before && c.itemId === e.before.itemId)) return { error: 'That cart line was changed again since (or ordered), so it was left alone.' };
      const writes = [];
      if (!e.before) { lines.splice(i, 1); delete ok[e.lineId]; writes.push(invLogWrite(IC.removedLogEntry(cur, s), s.byId)); }
      else { const back = JSON.parse(JSON.stringify(e.before)); if (cur) lines[i] = back; else lines.push(back); if (e.okBefore) ok[e.lineId] = e.okBefore; else delete ok[e.lineId]; }
      try { await invCommit([invCartWrite(doc, lines, ok, s.byId)].concat(writes, [invRev(s.byId)])); } catch (x) { if (x.stale) return STALE; throw x; }
      const what = 'Undid: ' + e.what;
      await invLog(user, nreq, { kind: 'cart', what, lineId: e.lineId, before: cur ? IC.clean(cur) : null, okBefore: e.okAfter || null, after: e.before, okAfter: e.okBefore || null, undoOf: req });
      return { request: nreq, undoes: req, done: what, status: 'done' };
    }
    if (e.kind === 'order') {
      const od = await store.get('invOrders/' + e.order); if (!od) return { error: 'That order is gone.' };
      if (od.data.status !== 'open' || (e.orderUpdateTime && od.updateTime !== e.orderUpdateTime)) return { error: 'That order was changed since (received, edited or voided), so it was left alone. Change it in NLO Inventory.' };
      e.lines.forEach(b => {
        const c = lines.find(x => x.itemId === b.line.itemId && IC.linePer(x) === IC.linePer(b.line));
        if (c) { c.qty = IC.round2((Number(c.qty) || 0) + b.qty); c.trail = IC.trailAdd(c.trail, 'more', s, { qty: b.qty }); ok[c.lineId] = IC.okStamp(c, s); }
        else { const l = Object.assign(JSON.parse(JSON.stringify(b.line)), { qty: b.qty }); if (lines.some(x => x.lineId === l.lineId)) l.lineId = 'c-' + IC.uid(); lines.push(l); ok[l.lineId] = IC.okStamp(l, s); }
      });
      const voided = { status: 'voided', dateVoided: s.at, voidedBy: s.by, voidedById: s.byId, trail: IC.clean(IC.trailAdd(od.data.trail, 'voided', s, { note: 'Undone in Claude' })), upBy: s.byId };
      try { await invCommit([invCartWrite(doc, lines, ok, s.byId), { path: 'invOrders/' + e.order, data: voided, mask: Object.keys(voided), updateTime: od.updateTime, serverTime: ['up'] }, invRev(s.byId)]); } catch (x) { if (x.stale) return { error: 'Someone changed the cart or that order a moment ago; nothing was changed. Try again.' }; throw x; }
      const what = 'Undid: ' + e.what + '. The order is voided and its lines are back in the cart.';
      await invLog(user, nreq, { kind: 'undo-order', what, order: e.order, undoOf: req });
      return { request: nreq, undoes: req, done: what, status: 'done', note: 'An email already sent to the vendor is not taken back; tell them if the order should not go ahead.' };
    }
    if (e.kind === 'receive') {
      const od = await store.get('invOrders/' + e.order); if (!od) return { error: 'That order is gone.' };
      if (od.data.status !== 'received' || od.data.claim !== e.claim) return { error: 'That order was reopened or received again since, so it was left alone. Change it in NLO Inventory.' };
      const order = Object.assign({}, od.data, { id: e.order }), log = await invAllLog(), same = (x, y) => JSON.stringify(IC.clean(x)) === JSON.stringify(IC.clean(y));
      const ids = [...new Set(log.filter(l => l && l.orderId === e.order && l.itemId).map(l => l.itemId).concat(Object.keys(e.srcAfter || {})))], docs = await invItemsNow(ids);
      const R = IC.reopenPlan(order, s, { log, itemById: id => docs[id] ? Object.assign({}, docs[id].data, { id }) : null });
      // the order as it was, field by field, where nobody changed it since (paperwork added later stays)
      const patch = {}; Object.keys(e.changed || {}).forEach(k => { if (k === 'trail' || k === 'claim') return; const c = e.changed[k]; if (same(od.data[k] === undefined ? null : od.data[k], c.after)) patch[k] = c.before; });
      Object.assign(patch, { status: 'open', claim: 'k' + IC.uid(), trail: IC.trailAdd(od.data.trail, 'reopened', s, { note: 'Undone in Claude' }) });
      if (patch.dateReceived === undefined) patch.dateReceived = null;
      const writes = [orderPatchWrite('invOrders/' + e.order, patch, od.updateTime, s.byId)], stockRows = [], kept = [];
      ids.forEach(id => { const d = docs[id]; if (!d) return; const more = {};
        if (e.srcAfter && e.srcAfter[id] !== undefined) { if (same(d.data.sources, e.srcAfter[id])) more.sources = e.srcBefore[id]; else kept.push(d.data.name || id); }
        if (!R.stock[id] && !Object.keys(more).length) return;
        const r = stockWrite(d, R.stock[id] || 0, more, s.byId); writes.push(r.w); if (R.stock[id]) stockRows.push({ supply: d.data.name || id, takenBack: -R.stock[id], onHand: r.from + ' → ' + r.to }); });
      writes.push(...invLogWrites(R.log, s.byId));
      let boNote = '';
      if (e.backorder) { const bd = await store.get('invOrders/' + e.backorder);
        if (bd && bd.data.status === 'open' && (!e.backorderUpdateTime || bd.updateTime === e.backorderUpdateTime)) writes.push(orderPatchWrite('invOrders/' + e.backorder, { status: 'voided', dateVoided: s.at, voidedBy: s.by, voidedById: s.byId, trail: IC.trailAdd(bd.data.trail, 'voided', s, { note: 'Undone in Claude' }) }, bd.updateTime, s.byId));
        else if (bd) boNote = 'The backorder it made was changed since, so it was left as it is.'; }
      const settings = await store.get('invState/settings');
      if (settings && settings.data.alertsOn === true) writes.push({ path: 'invAlerts/a' + randId(10), data: Object.assign(IC.clean(IC.orderEventAlert('reopened', Object.assign({}, order, { status: 'open' }), now(), s.by)), { upBy: s.byId }), exists: false, serverTime: ['up'] });
      writes.push(invRev(s.byId));
      try { await invCommit(writes); } catch (x) { if (x.stale) return RSTALE; throw x; }
      const what = 'Undid: ' + e.what + '. The order is open again; its stock and dollars are taken back' + (e.backorder && !boNote ? ' and the backorder is voided' : '') + '.';
      await invLog(user, nreq, { kind: 'undo-receive', what, order: e.order, undoOf: req });
      return { request: nreq, undoes: req, done: what, status: 'done', stock: stockRows, note: [boNote, kept.length ? 'Prices remembered on ' + kept.join(', ') + ' were changed since and were left.' : ''].filter(Boolean).join(' ') || undefined };
    }
    return { error: 'That change cannot be undone here.' };
  }
  tool('timeclock_today', 'NLO Time Clock: who has clocked in today and their last punch (read only).', {}, [], async () => {
    const [p, people] = await Promise.all([store.since('tcPunch', 'at', startOfDayMs(cfg.tz, now())), roster()]), name = sid => (people.find(x => x.sid === sid) || {}).name || 'Unknown';
    const by = {}; p.map(d => d.data).sort((a, b) => a.at - b.at).forEach(x => { (by[x.sid] = by[x.sid] || []).push(x); });
    const word = { in: 'clocked in', lunch: 'out to lunch', back: 'back from lunch', out: 'clocked out' };
    return { date: todayIn(cfg.tz, now()), people: Object.keys(by).map(sid => { const l = by[sid], last = l[l.length - 1];
      return { name: name(sid), firstIn: new Date(l[0].at).toLocaleTimeString('en-US', { timeZone: cfg.tz, hour: 'numeric', minute: '2-digit' }), now: word[last.kind] || last.kind, lastPunch: new Date(last.at).toLocaleTimeString('en-US', { timeZone: cfg.tz, hour: 'numeric', minute: '2-digit' }) }; }) };
  });

  /* ----- NLO A/R: a sealed summary the A/R page writes while it is open (arRpt/digest); first name + last initial only ----- */
  let arCache = { at: 0, v: null };
  async function arDigest() {
    if (arCache.v && now() - arCache.at < 60000) return arCache.v;
    const d = await store.get('arRpt/digest');
    if (!d) return { error: 'NLO A/R has not written its summary yet. Open NLO A/R once on an office computer (signed in), wait about half a minute, then ask again.' };
    if (String(d.data.kid) !== String(cfg.rptKey.kid)) return { error: 'The NLO A/R summary was sealed to an older NLO Connect key. Open NLO A/R once so it writes a new one.' };
    let v = null; try { v = JSON.parse(gunzipSync(Buffer.from(await openFrom(await priv(), d.data, 'arRpt:digest'))).toString('utf8')); } catch (e) { }
    if (!v || v.app !== 'nlo-ar') return { error: 'The NLO A/R summary could not be opened. Open NLO A/R once so it writes a new one.' };
    const at = typeof d.data.at === 'number' && isFinite(d.data.at) ? new Date(d.data.at).toISOString() : (v.at || '');
    v.written = at; arCache = { at: now(), v }; return v;
  }
  const arFresh = v => ({ reportDate: v.asOf, summaryWritten: v.written, note: 'From the Edge report dated ' + v.asOf + ' loaded in NLO A/R; the summary refreshes while NLO A/R is open.' });

  tool('ar_overview', 'NLO A/R (accounts receivable) at a glance from the latest Edge report: past due by age (0-30, 31-60, 61-90, 91+), patient vs insurance, over 90 days, credits, insurance never paid, the patient and insurance delinquency rates against their goals (4%), and the collection work open (records, follow-ups due, waiting on Dr. A). Read only.', {}, [], async () => {
    const v = await arDigest(); if (v.error) return v;
    return Object.assign(arFresh(v), { coverage: v.cover, totals: v.totals, goals: v.goals, work: v.work, accountsListed: (v.accounts || []).length + (v.more || 0) });
  });
  tool('ar_accounts', 'NLO A/R accounts that are past due or hold a credit, largest first: patient (first name and last initial), responsible party, patient or insurance, past due by age, balance, credit, the collections ladder step, the work record (stage, follow-up date, who has it, waiting on Dr. A) and the last thing done. Filter by name, kind, age bucket or what is due. Read only.', {
    q: S('Patient or responsible party, first name or last initial (optional)'), kind: { type: 'string', enum: ['patient', 'insurance'] },
    bucket: { type: 'string', enum: ['0-30', '31-90', '91+'], description: 'Oldest money past due' }, followUpDue: { type: 'boolean', description: 'Only accounts whose follow-up is due' },
    askDrA: { type: 'boolean', description: 'Only accounts waiting on Dr. A' }, credits: { type: 'boolean', description: 'Only accounts holding a credit' }, limit: { type: 'integer', minimum: 1, maximum: 200 }
  }, [], async a => {
    const v = await arDigest(); if (v.error) return v; const q = String(a.q || '').trim().toLowerCase();
    let l = (v.accounts || []).filter(x => (!q || [x.patient, x.rp].some(n => String(n || '').toLowerCase().includes(q)))
      && (!a.kind || x.kind === a.kind) && (!a.bucket || x.bucket === a.bucket) && (!a.followUpDue || (x.record && x.record.followDue))
      && (!a.askDrA || (x.record && x.record.askDrA)) && (!a.credits || x.credit > 0));
    const n = l.length; l = l.slice(0, a.limit || 50).map(x => { const o = Object.assign({}, x); delete o.history; return o; });
    return Object.assign(arFresh(v), { count: n, shown: l.length, accounts: l });
  });
  const arNeedsV2 = v => (v.v || 1) < 2 ? { error: 'NLO A/R is still sending its older summary, without trends, account history or staff activity. Open NLO A/R once (signed in) so it writes the newer one, then ask again.' } : null;
  tool('ar_trends', 'NLO A/R over time: one point per saved Edge report (oldest first, up to 26), each with the patient and insurance delinquency rates (worked out the same way as the A/R Trends card, against the 4% goals), past due, over 30 and over 90 days, insurance never paid and credits. Also gives the change from the first point and from about a month back to the latest. Read only.', {}, [], async () => {
    const v = await arDigest(); if (v.error) return v; const e = arNeedsV2(v); if (e) return e;
    const p = v.trend || [], last = p[p.length - 1] || null, d = (a, b, k) => a && b && a[k] != null && b[k] != null ? Math.round((b[k] - a[k]) * 100) / 100 : null;
    const back = last ? p.slice().reverse().find(x => x.asOf <= new Date(new Date(last.asOf + 'T12:00:00Z').getTime() - 28 * 86400000).toISOString().slice(0, 10)) || null : null;
    const chg = (a) => a && last ? { from: a.asOf, to: last.asOf, patientRatePts: d(a, last, 'patientRatePct'), insuranceRatePts: d(a, last, 'insuranceRatePct'), pastDue: d(a, last, 'pastDue'), over90: d(a, last, 'over90') } : null;
    return Object.assign(arFresh(v), { goals: { patientPct: v.goals && v.goals.patientDelinquency ? v.goals.patientDelinquency.goalPct : 4, insurancePct: v.goals && v.goals.insuranceDelinquency ? v.goals.insuranceDelinquency.goalPct : 4 },
      points: p, changeSinceFirst: chg(p[0]), changeSinceAboutAMonthAgo: chg(back) });
  });
  tool('ar_account_history', 'The collection steps logged on NLO A/R accounts that are past due or hold a credit: for each match, the account (first name and last initial) and its last 20 steps, oldest first, with the date, what was done (its label: call, text, letter, insurance follow-up, resolved, Dr. A sign-off, follow-up moved and so on), who did it, any amount and the note written with it (phone numbers, emails and long numbers taken out; up to 300 characters). Search by patient or responsible party. Read only.', {
    q: S('Patient or responsible party: first name, or first name and last initial'), limit: { type: 'integer', minimum: 1, maximum: 10 }
  }, ['q'], async a => {
    const v = await arDigest(); if (v.error) return v; const e = arNeedsV2(v); if (e) return e; const q = String(a.q || '').trim().toLowerCase();
    if (!q) return { error: 'Say whose account: a first name, or first name and last initial.' };
    const l = (v.accounts || []).filter(x => [x.patient, x.rp].some(n => String(n || '').toLowerCase().includes(q)));
    return Object.assign(arFresh(v), { count: l.length, accounts: l.slice(0, a.limit || 5).map(x => ({ patient: x.patient, rp: x.rp, kind: x.kind, pastDue: x.pastDue, credit: x.credit, bucket: x.bucket,
      record: x.record ? { state: x.record.state, stage: x.record.stage, followUp: x.record.followUp, assignee: x.record.assignee, askDrA: x.record.askDrA } : null, stepsLogged: x.steps || 0, history: x.history || [] })) });
  });
  tool('ar_activity', 'Who worked NLO A/R and how: for each of the last 8 weeks (Monday start), each person\'s calls, texts, letters, insurance follow-ups and accounts resolved, counted the way the A/R This week card counts them; the follow-ups each person holds now (open, due, more than 7 days late, oldest late in days, none set); and what was resolved in the last 30 days, by person and outcome. Read only.', {
    who: S('Only this person (first name, optional)')
  }, [], async a => {
    const v = await arDigest(); if (v.error) return v; const e = arNeedsV2(v); if (e) return e; const w = String(a.who || '').trim().toLowerCase();
    const m = x => !w || String(x.who || '').toLowerCase().includes(w), act = v.activity || {};
    return Object.assign(arFresh(v), { activityAsOf: v.today, weeks: (act.weeks || []).map(k => ({ weekOf: k.weekOf, people: (k.people || []).filter(m) })),
      followUps: (act.followUps || []).filter(m), resolvedLast30Days: (act.resolvedLast30Days || []).filter(m) });
  });

  /* Amir, 16 Dec 2026 (on a call, about A/R): "can you give yourself access so you can use those going forward?" - which
     accounts each person worked and what the notes said. The A/R page (v3) sends every step of the last 90 days with its note. */
  const AR_TYPES = ['call', 'text', 'letter', 'insurance', 'resolved', 'note', 'reopened', 'other'];
  tool('ar_activity_detail', 'Each step logged in NLO A/R (last 90 days, newest first): the date and time, who logged it, what was done (its label), the kind of work (call, text, letter, insurance, resolved, note, reopened, other), the account (patient and responsible party, first name and last initial; patient or insurance; past due or credit), any amount or outcome, and the note written with it (phone numbers, emails and long numbers taken out; up to 500 characters). Filter by dates (default the last 7 days), person, account, kind of work, or only steps with a note. Use it for "what did Sarah log this week, on which accounts, and what did the notes say". Read only.', {
    from: S('First day, YYYY-MM-DD (default 7 days ago)'), to: S('Last day, YYYY-MM-DD (default today)'), who: S('Only this person (first name, optional)'),
    q: S('Only this account: patient or responsible party, first name or last initial (optional)'), type: { type: 'string', enum: AR_TYPES, description: 'Only this kind of work (optional)' },
    withNote: { type: 'boolean', description: 'Only steps that have a note' }, limit: { type: 'integer', minimum: 1, maximum: 500, description: 'How many to show (default 100)' }
  }, [], async a => {
    const v = await arDigest(); if (v.error) return v;
    if ((v.v || 1) < 3 || !Array.isArray(v.log)) return { error: 'NLO A/R is still sending its older summary, without each step\'s account and note. Once the newer NLO A/R page is live, open NLO A/R once (signed in) and wait about half a minute, then ask again.' };
    const iso = x => /^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) ? String(x) : '', today = todayIn(cfg.tz, now());
    const to = iso(a.to) || today, from = iso(a.from) || new Date(new Date(to + 'T12:00:00Z').getTime() - 6 * 86400000).toISOString().slice(0, 10);
    if (a.from && !iso(a.from) || a.to && !iso(a.to)) return { error: 'Dates go as YYYY-MM-DD.' };
    if (from > to) return { error: 'The first day is after the last day.' };
    const w = String(a.who || '').trim().toLowerCase(), q = String(a.q || '').trim().toLowerCase(), has = (x, t) => String(x || '').toLowerCase().includes(t);
    const l = v.log.filter(e => e && e.on >= from && e.on <= to && (!w || has(e.who, w)) && (!q || has(e.patient, q) || has(e.rp, q)) && (!a.type || e.type === a.type) && (!a.withNote || e.note));
    const tm = x => { const d = new Date(x); return isNaN(d) ? '' : d.toLocaleTimeString('en-US', { timeZone: cfg.tz, hour: 'numeric', minute: '2-digit' }); };
    const byWho = {}; l.forEach(e => { const k = e.who || 'Unknown', r = byWho[k] = byWho[k] || { who: k, steps: 0, accounts: new Set(), withNote: 0 }; r.steps++; r.accounts.add(e.patient + '|' + e.rp); if (e.note) r.withNote++; });
    const oldest = new Date(new Date(v.today + 'T12:00:00Z').getTime() - (v.logDays || 90) * 86400000).toISOString().slice(0, 10);
    return Object.assign(arFresh(v), { activityAsOf: v.today, from, to, logCovers: 'Steps logged from ' + oldest + ' to ' + v.today + (v.logCut ? ' (the oldest were left out to keep the copy small)' : ''),
      count: l.length, people: Object.values(byWho).map(r => ({ who: r.who, steps: r.steps, accounts: r.accounts.size, withNote: r.withNote })),
      shown: Math.min(l.length, a.limit || 100), steps: l.slice(0, a.limit || 100).map(e => { const o = { date: e.on, time: tm(e.at), who: e.who, what: e.what, type: e.type, patient: e.patient, rp: e.rp, kind: e.kind, record: e.record };
        ['outcome', 'amount', 'date'].forEach(k => { if (e[k] != null && e[k] !== '') o[k === 'date' ? 'forDate' : k] = e[k]; }); if (e.note) o.note = e.note; return o; }) });
  });

  /* ----- NLO Time Off and staff benefits (18 Dec 2026). Amir, on a call: "can you make a connector so it actually connects
     directly to staff benefits?" … "And time off request and staff benefits." Time Off's records are sealed to its HR key, so
     like NLO A/R an open Time Off page of someone who approves time off writes ONE copy for NLO Connect (toRpt/digest, gzip,
     sealed to meta/rptKey): the policy, each person's balances, opening balance, adjustments, statement, year-end figure and
     benefits, and every request from Jan 1 last year (no request notes, HR notes, scrubs reasons or forms). Read only. ----- */
  let toCache = { at: 0, v: null };
  async function toDigest() {
    if (toCache.v && now() - toCache.at < 60000) return toCache.v;
    const d = await store.get('toRpt/digest');
    if (!d) return { error: 'NLO Time Off has not shared its copy yet. Open Time Off once as Dr. A (or someone who approves time off) on a computer, signed in, wait about half a minute, then ask again.' };
    if (String(d.data.kid) !== String(cfg.rptKey.kid)) return { error: 'The Time Off copy was sealed to an older NLO Connect key. Open Time Off once (as someone who approves) so it writes a new one.' };
    let v = null; try { v = JSON.parse(gunzipSync(Buffer.from(await openFrom(await priv(), d.data, 'toRpt:digest'))).toString('utf8')); } catch (e) { }
    if (!v || v.app !== 'nlo-timeoff') return { error: 'The Time Off copy could not be opened. Open Time Off once (as someone who approves) so it writes a new one.' };
    const at = typeof d.data.at === 'number' && isFinite(d.data.at) ? new Date(d.data.at).toISOString() : (v.at || '');
    v.written = at; toCache = { at: now(), v }; return v;
  }
  const toFresh = v => ({ asOf: v.asOf, copyWritten: v.written, note: 'From NLO Time Off as it stood on ' + v.asOf + '; the copy refreshes while Time Off is open for someone who approves time off. Balances are worked out the way Time Off\'s Team and Year end screens do.' });
  const toWho = (v, q) => { const s = String(q || '').trim().toLowerCase(); return (v.people || []).filter(p => !s || String(p.name || '').toLowerCase().includes(s)); };
  const isoDay = x => /^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) ? String(x) : '';
  tool('timeoff_balances', 'NLO Time Off: each person\'s vacation and sick leave (hours) - balance today, the opening balance (as of, hours, note, where it came from), adjustments, what was earned, used and unpaid this year, the Dec 31 year-end figure (to pay or lost), employment (full-time, part-time, salary), hire date, orientation end, last day and tier (Bronze, Silver, Gold…). Filter by name; leavers are left out unless asked. Read only.', {
    name: S('Only this person (first or full name, optional)'), includeLeft: { type: 'boolean', description: 'Also people who have left' }
  }, [], async a => {
    const v = await toDigest(); if (v.error) return v;
    const l = toWho(v, a.name).filter(p => a.includeLeft || a.name || (!p.lastDay || p.lastDay >= v.asOf));
    if (a.name && !l.length) return { error: 'Nobody in Time Off matches "' + a.name + '".' };
    return Object.assign(toFresh(v), { count: l.length, people: l.map(p => { const o = Object.assign({}, p); delete o.statement; delete o.benefits; return o; }) });
  });
  tool('timeoff_statement', 'NLO Time Off: one person\'s statement, line by line, as Time Off shows it - the opening balance, each month\'s vacation and sick leave earned, each day of time off (kind, which balance, hours, paid or unpaid), adjustments with their notes, the year-end payout, and the balances after each line. Covers Jan 1 last year to today. Read only.', {
    name: S('Whose statement (first or full name)'), from: S('First day, YYYY-MM-DD (optional)'), to: S('Last day, YYYY-MM-DD (optional)')
  }, ['name'], async a => {
    const v = await toDigest(); if (v.error) return v; const l = toWho(v, a.name);
    if (!String(a.name || '').trim()) return { error: 'Say whose statement.' };
    if (!l.length) return { error: 'Nobody in Time Off matches "' + a.name + '".' };
    if (l.length > 1) return { error: 'More than one person matches "' + a.name + '": ' + l.map(p => p.name).join(', ') + '. Say which.' };
    const p = l[0], f = isoDay(a.from), t = isoDay(a.to);
    if (a.from && !f || a.to && !t) return { error: 'Dates go as YYYY-MM-DD.' };
    return Object.assign(toFresh(v), { name: p.name, balances: p.balances, opening: p.opening, statement: (p.statement || []).filter(e => (!f || e.date >= f) && (!t || e.date <= t)) });
  });
  tool('timeoff_requests', 'NLO Time Off requests from Jan 1 last year on (any status: pending, approved, denied, cancelled), newest first: who, the kind (vacation, sick leave, personal day, medical appointment, family emergency, bereavement, other), first and last day, part of the day (and times), paid or not, status, hours, which balance it comes from, how its hours were counted once approved (vacation, sick, from no balance, unpaid, still to come), when it was asked, and who decided and when. No request notes. Filter by person, kind, status or dates (a request that overlaps them). Read only.', {
    name: S('Only this person (optional)'), kind: S('Only this kind, e.g. Vacation or Medical appointment (optional)'),
    status: { type: 'string', enum: ['pending', 'approved', 'denied', 'cancelled', 'archived'] }, from: S('From this day, YYYY-MM-DD (optional)'), to: S('To this day, YYYY-MM-DD (optional)'),
    limit: { type: 'integer', minimum: 1, maximum: 500, description: 'How many to show (default 100)' }
  }, [], async a => {
    const v = await toDigest(); if (v.error) return v;
    const n = String(a.name || '').trim().toLowerCase(), k = String(a.kind || '').trim().toLowerCase(), f = isoDay(a.from), t = isoDay(a.to);
    if (a.from && !f || a.to && !t) return { error: 'Dates go as YYYY-MM-DD.' };
    const l = (v.requests || []).filter(r => (!n || String(r.name || '').toLowerCase().includes(n)) && (!k || String(r.kind || '').toLowerCase().includes(k))
      && (!a.status || r.status === a.status) && (!f || r.end >= f) && (!t || r.start <= t));
    return Object.assign(toFresh(v), { count: l.length, shown: Math.min(l.length, a.limit || 100), requests: l.slice(0, a.limit || 100) });
  });
  tool('timeoff_policy', 'NLO Time Off\'s policy settings as Dr. A set them: hours in an office day, the vacation tiers (years of service, hours earned a month, cap), sick leave a month, orientation days, whether part-time staff earn, what happens at year end, which kind of time off comes out of which balance, bereavement days, the notice rule, the date the current policy applies from and the versions before it, office closures (Mon to Thu, last year to next year), blackout periods, the scrubs allowance, and the Celebrate Primary Care and 401(k) rules. Read only.', {}, [], async () => {
    const v = await toDigest(); if (v.error) return v;
    return Object.assign(toFresh(v), { policy: v.policy });
  });
  tool('staff_benefits', 'Staff benefits from NLO Time Off, per person: Celebrate Primary Care (enrolled, what the practice pays a month at their tier), the 401(k) (enrolled, eligible from, eligible now) and scrubs (pairs a year, used and left this year, each request with what was asked for, status and who decided). Also the rules for each. Filter by name; leavers are left out unless asked. Read only.', {
    name: S('Only this person (optional)'), includeLeft: { type: 'boolean', description: 'Also people who have left' }
  }, [], async a => {
    const v = await toDigest(); if (v.error) return v;
    const l = toWho(v, a.name).filter(p => a.includeLeft || a.name || (!p.lastDay || p.lastDay >= v.asOf));
    if (a.name && !l.length) return { error: 'Nobody in Time Off matches "' + a.name + '".' };
    const P = v.policy || {};
    return Object.assign(toFresh(v), { rules: { celebratePrimaryCare: P.celebratePrimaryCare, k401EligibleAfter: P.k401EligibleAfter, scrubs: P.scrubs },
      count: l.length, people: l.map(p => ({ name: p.name, employment: p.employment, hire: p.hire, tier: p.tier ? p.tier.name : '', lastDay: p.lastDay, benefits: p.benefits })) });
  });

  /* ----- AISA: the office manual, read live from AISA's worker (read only) ----- */
  const aisa = async (route, body) => {
    if (!cfg.aisaKey) return { error: 'The AISA manual is not connected yet: AISA_KB_KEY is not set on NLO Connect (run deploy.sh, then add the same key to the AISA worker as KB_READ_KEY).' };
    let r;
    try { r = await fetchFn(cfg.aisaUrl + route, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-KB-Key': cfg.aisaKey }, body: JSON.stringify(body || {}) }); }
    catch (e) { return { error: 'Could not reach AISA: ' + ((e && e.message) || e) }; }
    let j = null; try { j = await r.json(); } catch (e) {}
    if (r.status === 401) return { error: 'AISA refused the key: the AISA worker\'s KB_READ_KEY must match NLO Connect\'s AISA_KB_KEY.' };
    if (!j || (r.status === 404 && j.error && !j.sections && !j.kb)) return { error: 'AISA does not have the read-only manual routes yet: paste the new aisa-worker.js (2.9.1 or later) into Cloudflare.' };
    if (!r.ok && !(j && (j.sections || j.choices))) return { error: (j && j.error) || ('AISA answered ' + r.status) };
    return j;
  };
  tool('kb_search', 'Search the NLO office manual (the AISA knowledge base the staff use, read live, so always the current version) for how the office does things: A/R and collections steps, payment plans, insurance, scheduling, front desk and clinical protocols, SOPs, policies, fees, phone scripts. Returns the manual\'s own passages with their section names, plus the manual version. Quote or follow the passages and name the section; if lowConfidence is true, say the manual may not cover it. Read only.', {
    query: S('What to look up, in plain words (up to 500 characters)')
  }, ['query'], async a => {
    const q = String(a.query || '').trim(); if (!q) return { error: 'Say what to look up.' };
    return aisa('/kb-search', { query: q.slice(0, 500) });
  });
  tool('kb_section', 'Read a whole section of the NLO office manual (AISA knowledge base, live) when a search passage is not enough. With no section, lists the manual\'s sections. Section by number ("14"), name ("Collections Protocol") or sub-section name. Long sections come in pages: pass nextOffset as offset for the next page. Read only.', {
    section: S('Section number or name (optional; leave out to list sections)'), offset: { type: 'integer', minimum: 0, description: 'Where to continue a long section (nextOffset from the last page)' }
  }, [], async a => aisa('/kb-section', { section: String(a.section || '').trim(), offset: a.offset || 0 }));

  /* ----- MCP over Streamable HTTP (JSON responses) ----- */
  const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
  async function rpc(m, user) {
    const ok = result => ({ jsonrpc: '2.0', id: m.id, result }), err = (code, message) => ({ jsonrpc: '2.0', id: m.id, error: { code, message } });
    if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return err(-32600, 'Invalid request');
    if (m.id === undefined) return null; // a notification
    if (m.method === 'initialize') return ok({ protocolVersion: VERSIONS.includes(m.params && m.params.protocolVersion) ? m.params.protocolVersion : VERSIONS[0], capabilities: { tools: {} },
      serverInfo: { name: 'nlo-connect', version: '1.0.0' },
      instructions: 'Dr. A\'s NLO apps: NLO Cases, Inventory, Time Clock, Staff Hub (each person\'s phone and email, role, start date, color, his notes about them, and, for one named person when he asks, performance reviews and incident write-ups: staff_details; adding a note), the Staff Meeting Hub (meetings, to-dos, decisions; adding an agenda topic or taking one off), the Office Calendar, NLO A/R (read only: totals, goals, trends, account step history with notes, staff activity, and each logged step with its account and note: ar_activity_detail), NLO Time Off and staff benefits (read only: each person\'s vacation and sick balances, opening balance, statement and year-end figure, every request by kind and date, the policy settings, and Celebrate Primary Care, 401(k) and scrubs; timeoff_balances first), Month-End Numbers (the month-end report the staff meeting\'s KPI tiles come from), Cadence (the office\'s recurring checklists: who is behind, which lists were missed or certified late, per person and period; cadence_overview first), the AISA office manual (read only) and Onboarding (read only: each new hire\'s training for the day, what is behind, waiting for sign-off and done). Virtual Tech (the aligner setup app on the lab PC): when Dr. A says "check <patient>", read vt_check and answer in one short summary that starts from its verdict (problems, needs a look, clean, or not checked) - what is off and the exact correction you suggest; call a setup ready only when the verdict is clean, and when it is not checked say so and why. Before vt_change (or undoing one), tell Dr. A the exact teeth and amounts and wait for his yes; vt_change never makes models or exports. The second eye\'s settings (a case\'s Class, elastics and distalization by side, and each limit) change with vt_second_eye_set only after his yes to the exact old and new values. Patients, and new hires in Onboarding, are first name and last initial only. Before change_case or undo_change, tell Dr. A exactly what will change (patient, field, old and new value) and wait for his yes. Month-End: read it with month_end; to fill or correct boxes, call month_end_fill without confirmed first, show Dr. A the month and each box with its old and new value, and only after his yes call it again with confirmed: true (a month marked complete is never changed). The Staff Meeting Hub\'s tiles follow the month\'s totals by themselves. Staff meeting agenda: when Dr. A asks to put something on it, also while he is brainstorming out loud, call meeting_topic_add right away (his ask is the yes; no second question, no sign-in), one call per topic, then read back what was added and for which meeting; no patient names in a topic; when he says to take a topic off or cross it off, call meeting_topic_off right away in the same way (nothing is deleted; undo_change puts it back), and if it is not clear which topic he means, read him the topics and ask. Every agenda topic belongs under one of NLO\'s four core values (Great Finish, Great Hospitality, Great Accountability, Great Communication: the big buckets; everything the office does is guided by them) and carries tags by area inside it (Financial, Front desk, Clinical ...); meetings returns both lists and the waiting topics under each. When he names a topic\'s core value or says to tag it, call meeting_topic_tags right away in the same way (or pass core_value and tags to meeting_topic_add for a new topic), then read back the topic with its core value and tags, and say so when a topic has no core value yet; new tags are made by him in the Hub\'s Settings, never here. Cadence: to give lists to someone, take them away, change a duty\'s holder or mark someone out, call cadence_assign, cadence_duty or cadence_mark_out without confirmed first, show Dr. A exactly what will change (person, lists, date, who has them now and after), and only after his yes call it again with confirmed: true. To add a line (item) to a checklist, call cadence_line_add in the same two steps, one call per line, and read him the line, the checklist and who gets it; cadence_lines reads what is on a checklist. A line comes up on its checklist\'s days and has no day of its own; to spread a weekly checklist over the week, read cadence_lines, then call cadence_week_split in the same two steps and show him every day with its lines. NLO Inventory: before cart_add, cart_change, mark_ordered or undo_change, tell Dr. A the exact supplies and quantities and wait for his yes; for an order, show him the whole email from order_email and send it from his Gmail only on his yes to it, then mark_ordered. Changes go into NLO Cases when it is open on an office computer. For how the office does things (A/R and collections steps, payment plans, insurance, scheduling, SOPs, policies), check the live office manual with kb_search (and kb_section for a whole section) and name the section you used.' });
    if (m.method === 'ping') return ok({});
    if (m.method === 'tools/list') return ok({ tools: T.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations })) });
    if (m.method === 'tools/call') {
      const t = T.find(x => x.name === (m.params && m.params.name)); if (!t) return err(-32602, 'Unknown tool');
      try { const out = await t.handler((m.params && m.params.arguments) || {}, user);
        return ok({ content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out, isError: !!(out && out.error) }); }
      catch (e) { console.error('tool failed:', t && t.name, e && (e.status || e.name)); return ok({ content: [{ type: 'text', text: 'NLO Connect could not do that just now: ' + String(e && e.message || e).slice(0, 200) }], isError: true }); }
    }
    return err(-32601, 'Method not found');
  }

  /* ----- OAuth 2.1 (Claude is the client; Google says who's signing in) ----- */
  const meta = () => ({ issuer: cfg.base, authorization_endpoint: cfg.base + '/authorize', token_endpoint: cfg.base + '/token', registration_endpoint: cfg.base + '/register',
    response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], scopes_supported: ['nlo'] });
  const prm = () => ({ resource: cfg.base + '/mcp', authorization_servers: [cfg.base], bearer_methods_supported: ['header'], scopes_supported: ['nlo'] });
  const sec = () => Math.floor(now() / 1000);
  const client = id => { const c = verify(cfg.signKey, 'client', id); return c && Array.isArray(c.r) ? c : null; };
  const allowed = email => cfg.allow.includes(String(email || '').toLowerCase());
  function tokens(email, cid) {
    const a = sign(cfg.signKey, 'access', { e: email, c: cid, v: cfg.tokenVer, exp: sec() + 3600 });
    const r = sign(cfg.signKey, 'refresh', { e: email, c: cid, v: cfg.tokenVer, exp: sec() + 30 * 86400, j: randId(8) });
    return { access_token: a, token_type: 'Bearer', expires_in: 3600, refresh_token: r, scope: 'nlo' };
  }
  function bearer(req) {
    const h = String(req.headers.authorization || ''); if (!h.startsWith('Bearer ')) return null;
    const t = verify(cfg.signKey, 'access', h.slice(7).trim()); return t && t.v === cfg.tokenVer && allowed(t.e) ? t : null;
  }

  async function handle(req, res) {
    const u = new URL(req.url, cfg.base), p = u.pathname;
    const send = (code, body, headers) => { res.writeHead(code, Object.assign({ 'Content-Type': typeof body === 'string' ? 'text/html; charset=utf-8' : 'application/json', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }, headers || {})); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
    const page = (code, msg) => send(code, '<!doctype html><meta name="viewport" content="width=device-width"><title>NLO Connect</title><p style="font:16px system-ui;margin:2em">' + msg + '</p>');
    const redirect = to => { res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' }); res.end(); };
    // (a page from another site can't drive this server from a browser)
    const origin = req.headers.origin; if (origin && !/^https:\/\/(claude\.ai|claude\.com)$/.test(origin)) return send(403, { error: 'origin' });
    const body = async () => { let s = ''; for await (const c of req) { s += c; if (s.length > 200000) throw new Error('too big'); } return s; };
    try {
      if (req.method === 'GET' && p === '/') return page(200, 'NLO Connect is running.');
      if (req.method === 'GET' && (p === '/.well-known/oauth-protected-resource' || p === '/.well-known/oauth-protected-resource/mcp')) return send(200, prm());
      if (req.method === 'GET' && p === '/.well-known/oauth-authorization-server') return send(200, meta());
      if (req.method === 'POST' && p === '/register') {
        let j; try { j = JSON.parse(await body()); } catch (e) { return send(400, { error: 'invalid_client_metadata' }); }
        const ru = Array.isArray(j.redirect_uris) ? j.redirect_uris.map(String) : [];
        if (!ru.length || ru.some(x => !cfg.redirects.includes(x))) return send(400, { error: 'invalid_redirect_uri', error_description: 'Only Claude can connect.' });
        const id = sign(cfg.signKey, 'client', { r: ru, t: sec() });
        return send(201, { client_id: id, client_id_issued_at: sec(), redirect_uris: ru, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], client_name: String(j.client_name || 'Claude').slice(0, 60) });
      }
      if (req.method === 'GET' && p === '/authorize') {
        const q = u.searchParams, c = client(q.get('client_id') || ''), ru = q.get('redirect_uri') || '';
        if (!c || !c.r.includes(ru)) return page(400, 'This sign-in link is not valid.');
        if (q.get('response_type') !== 'code' || q.get('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43,128}$/.test(q.get('code_challenge') || '')) return page(400, 'This sign-in link is not valid.');
        const st = sign(cfg.signKey, 'gstate', { c: q.get('client_id'), ru, cc: q.get('code_challenge'), s: (q.get('state') || '').slice(0, 500), exp: sec() + 600 });
        const g = new URL('https://accounts.google.com/o/oauth2/v2/auth');
        Object.entries({ client_id: cfg.googleId, redirect_uri: cfg.base + '/oauth/google', response_type: 'code', scope: 'openid email', state: st, prompt: 'select_account' }).forEach(([k, v]) => g.searchParams.set(k, v));
        return redirect(g.toString());
      }
      if (req.method === 'GET' && p === '/oauth/google') {
        const st = verify(cfg.signKey, 'gstate', u.searchParams.get('state') || ''), code = u.searchParams.get('code');
        if (!st || !code) return page(400, 'Sign-in was cancelled or has expired. Try connecting again from Claude.');
        const r = await fetchFn('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ code, client_id: cfg.googleId, client_secret: cfg.googleSecret, redirect_uri: cfg.base + '/oauth/google', grant_type: 'authorization_code' }).toString() });
        const j = await r.json().catch(() => ({}));
        // (the ID token comes straight from Google's token endpoint over TLS, so its claims can be read without checking its signature)
        let id = null; try { id = JSON.parse(Buffer.from(String(j.id_token || '').split('.')[1] || '', 'base64url').toString('utf8')); } catch (e) { }
        if (!r.ok || !id || id.aud !== cfg.googleId || !['accounts.google.com', 'https://accounts.google.com'].includes(id.iss) || !id.email_verified || !(id.exp > sec())) return page(403, 'Google sign-in did not go through. Try again.');
        if (!allowed(id.email)) return page(403, 'This Google account can’t use NLO Connect. Sign in with Dr. A’s account.');
        const ours = sign(cfg.signKey, 'code', { e: String(id.email).toLowerCase(), c: st.c, ru: st.ru, cc: st.cc, j: randId(12), exp: sec() + 300 });
        const back = new URL(st.ru); back.searchParams.set('code', ours); if (st.s) back.searchParams.set('state', st.s);
        return redirect(back.toString());
      }
      if (req.method === 'POST' && p === '/token') {
        const f = new URLSearchParams(await body()), bad = (d) => send(400, { error: 'invalid_grant', error_description: d });
        for (const [k, t] of used) if (t < now()) used.delete(k);
        if (f.get('grant_type') === 'authorization_code') {
          const c = verify(cfg.signKey, 'code', f.get('code') || '');
          if (!c || used.has(c.j)) return bad('code');
          if (c.c !== f.get('client_id') || c.ru !== f.get('redirect_uri') || s256(f.get('code_verifier') || '') !== c.cc || !allowed(c.e)) return bad('code');
          used.set(c.j, now() + 600000);
          return send(200, tokens(c.e, c.c));
        }
        if (f.get('grant_type') === 'refresh_token') {
          const t = verify(cfg.signKey, 'refresh', f.get('refresh_token') || '');
          if (!t || t.v !== cfg.tokenVer || !allowed(t.e) || (f.get('client_id') && f.get('client_id') !== t.c)) return bad('refresh');
          return send(200, tokens(t.e, t.c));
        }
        return send(400, { error: 'unsupported_grant_type' });
      }
      if (p === '/mcp') {
        const who = bearer(req);
        if (!who) return send(401, { error: 'invalid_token' }, { 'WWW-Authenticate': 'Bearer resource_metadata="' + cfg.base + '/.well-known/oauth-protected-resource"' });
        if (req.method !== 'POST') return send(405, { error: 'method' }, { Allow: 'POST' });
        let m; try { m = JSON.parse(await body()); } catch (e) { return send(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
        if (Array.isArray(m)) { const out = (await Promise.all(m.map(x => rpc(x, who.e)))).filter(Boolean); return out.length ? send(200, out) : send(202, ''); }
        const out = await rpc(m, who.e); if (!out) { res.writeHead(202); return res.end(); }
        return send(200, out);
      }
      return send(404, { error: 'not found' });
    } catch (e) { console.error('request failed:', e && e.message); return send(500, { error: 'server' }); } // (no request contents in the logs)
  }
  return { handle, rpc, tools: T, reports };
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const cfg = loadConfig(), store = firestore(cfg.project, metadataToken());
  const app = makeApp(cfg, store);
  http.createServer((q, s) => app.handle(q, s)).listen(Number(process.env.PORT || 8080), () => console.log('NLO Connect listening'));
}
