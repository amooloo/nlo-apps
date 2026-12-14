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
//   copy in the log, and undo_change puts it back. Staff Hub's roster (names and roles) and the Staff Meeting Hub: read only.
// - Inventory and Time Clock are read only.
// No dependencies: Node 20's own http, fetch and WebCrypto.
import http from 'node:http';
import { sign, verify, s256, randId, importPrivJwk, openFrom, openJSONFrom, sealJSONTo, fromFields, toFields } from './lib.mjs';
import { gunzipSync } from 'node:zlib';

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
    const o = await outcome(req);
    return { request: req, patient: e.patient, field: FIELDS[e.field], from: e.fromLabel, to: e.toLabel, sentAt: e.at,
      status: !o ? 'waiting for NLO Cases to be open on an office computer' : o.ok ? 'done' : 'not applied', why: o && !o.ok ? whyText(o.why) : undefined };
  });
  tool('recent_changes', 'The changes Claude made or sent (NLO Cases and the Office Calendar), newest first, with old and new values and whether each went in.', { limit: { type: 'integer', minimum: 1, maximum: 100 } }, [], async a => {
    const docs = (await store.list('cxlog', 2000)).sort((x, y) => (y.data.at || 0) - (x.data.at || 0)).slice(0, a.limit || 20), out = [];
    for (const d of docs) { const e = await logEntry(d.id); if (!e) continue;
      if (e.app === 'calendar') { out.push({ request: d.id, at: e.at, app: 'Office Calendar', title: e.title, change: !e.before ? 'added' : e.undoOf ? 'undone' : 'changed', before: e.before ? calRow(e.event, e.before) : undefined, after: calRow(e.event, e.after), status: 'done' }); continue; }
      const o = await outcome(d.id);
      out.push({ request: d.id, at: e.at, patient: e.patient, field: FIELDS[e.field], from: e.fromLabel, to: e.toLabel, undoOf: e.undoOf || undefined, status: !o ? 'waiting' : o.ok ? 'done' : 'not applied', why: o && !o.ok ? whyText(o.why) : undefined }); }
    return { changes: out };
  });
  tool('undo_change', 'Put back what a change replaced: a case field that went in, or an Office Calendar entry Claude changed. ONLY after Dr. A confirms, with confirmed: true. If someone changed the field again since, NLO Cases leaves it alone.', {
    request: S('The request id of the change to undo'), confirmed: { type: 'boolean' } }, ['request', 'confirmed'], async (a, user) => {
    if (a.confirmed !== true) return { error: 'Ask Dr. A to confirm the undo first, then call again with confirmed: true.' };
    const req = String(a.request || ''), e = /^c[0-9a-f]{32}$/.test(req) ? await logEntry(req) : null; if (!e) return { error: 'No such request.' };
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
  tool('staff_list', 'Staff Hub: the people on staff with their role (names and roles only; no HR records).', {}, [], async () => {
    const d = await store.get('hubRoster/live'), ppl = d && d.data.people && typeof d.data.people === 'object' ? d.data.people : {};
    const list = Object.values(ppl).filter(p => p && p.name && !/^(former|terminated|inactive|left)/i.test(String(p.status || ''))).map(p => ({ name: String(p.name), role: String(p.role || '') }));
    return { count: list.length, staff: list.sort((a, b) => a.name.localeCompare(b.name)), asOf: d && d.data.updatedAt ? new Date(d.data.updatedAt).toISOString() : undefined };
  });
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
  tool('meetings', 'Staff Meeting Hub: staff meetings with their date, title, status, the topics taken up (and what came of each) and the minutes, newest first; for a meeting still collecting topics, the topics waiting for it (read only).', { limit: { type: 'integer', minimum: 1, maximum: 50 } }, [], async a => {
    await moved('mtgMeta/moved', 'The Staff Meeting Hub');
    const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    const arr = v => Array.isArray(v) ? v : Object.values(obj(v));
    const [ms, acts, inbox] = await Promise.all([store.list('mtgMeetings'), store.list('mtgActions'), store.list('mtgInbox')]);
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
      const topics = keys.map(k => { const o = obj(outs[k]); return { topic: topic(k), kind: k.startsWith('r:') ? 'action review' : k.startsWith('i:') ? 'raised item' : 'standing', outcome: String(o.type || '') }; }).filter(t => t.topic);
      const mins = obj(d.data.minutes);
      return { date: dateOf(d), title: String(m.title || ''), status: String(m.status || ''), attendance: arr(run.attendance).length || undefined,
        topics, minutes: mins.text ? String(mins.text).slice(0, 4000) : '' };
    });
    const collecting = out.find(x => x.status === 'collecting');
    if (collecting && !collecting.topics.length) {
      collecting.waitingTopics = inbox.map(d => d.data).filter(x => x && x.text && x.status !== 'closed').map(x => String(x.text).slice(0, 300)).slice(0, 60);
    }
    return { meetings: out };
  });


  /* What the Office Calendar shows without storing it as entries: staff birthdays (Staff Hub's dates, else the
     calendar's staff list; first name only, never the year), holidays and office closures (NLO Time Off's feed, else the
     handbook's fixed holidays, plus the calendar's own closures in Settings) and who is out (NLO Time Off's feed). */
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
    const [hub, staffDoc, setDoc] = await Promise.all([store.get('hubRoster/live'), store.get('calState/staff'), store.get('calState/settings')]);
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
  tool('calendar_list', 'Office Calendar: entries between two dates (default today and the next 14 days): events, tasks, who is out, holidays, birthdays. Repeating entries are listed once with how they repeat.', {
    from: S('YYYY-MM-DD (default today)'), to: S('YYYY-MM-DD (default 14 days on)'), q: S('Only entries whose title contains this') }, [], async a => {
    await moved('calMeta/moved', 'The Office Calendar');
    const from = dateOk(a.from || '') && a.from ? a.from : todayIn(cfg.tz, now()), to = dateOk(a.to || '') && a.to ? a.to : addDays(from, 14), q = String(a.q || '').toLowerCase();
    const list = (await store.list('calEvents')).filter(d => CAL_SHOW.includes(d.data.type)).filter(d => {
      const e = d.data, st = e.startDate || '', en = e.endDate || st;
      const rep = e.recurrence && st <= to && (!e.until || e.until >= from);
      return (rep || (st <= to && en >= from)) && (!q || String(e.title || e.staffName || '').toLowerCase().includes(q));
    }).map(d => calRow(d.id, d.data));
    const extra = await calDerived(from, to).catch(e => { console.error('calendar extras failed:', e && (e.status || e.name)); return { rows: [], note: 'Birthdays, holidays and time off could not be read just now.' }; });
    const all = list.concat(extra.rows.filter(r => !q || r.title.toLowerCase().includes(q))).sort((x, y) => (x.startDate + (x.time || '')).localeCompare(y.startDate + (y.time || '')));
    return { from, to, count: all.length, entries: all.slice(0, 300), note: extra.note };
  });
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
  tool('inventory_search', 'Find NLO Inventory supplies by name, SKU, category or vendor (read only).', { q: S('What to look for') }, ['q'], async a => {
    const q = String(a.q || '').toLowerCase(); const items = (await store.list('invItems')).map(d => d.data).filter(i => !i.archived && [i.name, i.sku, i.cat, i.vendor].some(v => String(v || '').toLowerCase().includes(q)));
    return { count: items.length, items: items.slice(0, 50).map(i => ({ name: i.name, sku: i.sku || '', onHand: i.qty, min: i.min, unit: i.unit || '', vendor: i.vendor || '', category: i.cat || '', location: i.location || '', price: i.price })) };
  });
  tool('inventory_orders', 'NLO Inventory supply orders that are open or backordered (read only).', {}, [], async () => {
    const os = (await store.list('invOrders')).map(d => Object.assign({ id: d.id }, d.data)).filter(o => o.status === 'open' || o.status === 'backordered');
    return { count: os.length, orders: os.map(o => ({ vendor: o.vendor || '', status: o.status, orderedAt: o.orderedAt || o.at || '', expected: o.expected || '', lines: Array.isArray(o.items) ? o.items.length : 0 })) };
  });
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
  tool('ar_account_history', 'The collection steps logged on NLO A/R accounts that are past due or hold a credit: for each match, the account (first name and last initial) and its last 20 steps, oldest first, with the date, what was done (its label: call, text, letter, insurance follow-up, resolved, Dr. A sign-off, follow-up moved and so on), who did it and any amount. Notes are never included. Search by patient or responsible party. Read only.', {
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
      instructions: 'Dr. A\'s NLO apps: NLO Cases, Inventory, Time Clock, Staff Hub (names and roles), the Staff Meeting Hub, the Office Calendar, NLO A/R (read only: totals, goals, trends, account step history without notes, and staff activity) and the AISA office manual (read only). Patients are first name and last initial only. Before change_case or undo_change, tell Dr. A exactly what will change (patient, field, old and new value) and wait for his yes. Changes go into NLO Cases when it is open on an office computer. For how the office does things (A/R and collections steps, payment plans, insurance, scheduling, SOPs, policies), check the live office manual with kb_search (and kb_section for a whole section) and name the section you used.' });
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
