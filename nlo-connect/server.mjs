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
// - Inventory and Time Clock are read only.
// No dependencies: Node 20's own http, fetch and WebCrypto.
import http from 'node:http';
import { sign, verify, s256, randId, importPrivJwk, openJSONFrom, sealJSONTo, fromFields, toFields } from './lib.mjs';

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
    const r = await fetchFn(url, { method, headers: { Authorization: 'Bearer ' + await tokenFn(), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 404) return null;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error('firestore ' + r.status); e.status = r.status; throw e; }
    return j;
  };
  const doc = d => ({ id: d.name.split('/').pop(), data: fromFields(d.fields || {}), updated: Date.parse(d.updateTime || '') || 0 });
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
    const o = await outcome(req);
    return { request: req, patient: e.patient, field: FIELDS[e.field], from: e.fromLabel, to: e.toLabel, sentAt: e.at,
      status: !o ? 'waiting for NLO Cases to be open on an office computer' : o.ok ? 'done' : 'not applied', why: o && !o.ok ? whyText(o.why) : undefined };
  });
  tool('recent_changes', 'The changes Claude sent to NLO Cases, newest first, with old and new values and whether each went in.', { limit: { type: 'integer', minimum: 1, maximum: 100 } }, [], async a => {
    const docs = (await store.list('cxlog', 2000)).sort((x, y) => (y.data.at || 0) - (x.data.at || 0)).slice(0, a.limit || 20), out = [];
    for (const d of docs) { const e = await logEntry(d.id); if (!e) continue; const o = await outcome(d.id);
      out.push({ request: d.id, at: e.at, patient: e.patient, field: FIELDS[e.field], from: e.fromLabel, to: e.toLabel, undoOf: e.undoOf || undefined, status: !o ? 'waiting' : o.ok ? 'done' : 'not applied', why: o && !o.ok ? whyText(o.why) : undefined }); }
    return { changes: out };
  });
  tool('undo_change', 'Put back the value a change replaced (one that went in). ONLY after Dr. A confirms, with confirmed: true. If someone changed the field again since, NLO Cases leaves it alone.', {
    request: S('The request id of the change to undo'), confirmed: { type: 'boolean' } }, ['request', 'confirmed'], async (a, user) => {
    if (a.confirmed !== true) return { error: 'Ask Dr. A to confirm the undo first, then call again with confirmed: true.' };
    const req = String(a.request || ''), e = /^c[0-9a-f]{32}$/.test(req) ? await logEntry(req) : null; if (!e) return { error: 'No such request.' };
    const o = await outcome(req); if (!o || !o.ok) return { error: 'That change did not go in, so there is nothing to undo.' };
    const r = await oneReport(e.case); if (!r) return { error: 'The case is not in NLO Connect any more.' };
    const nreq = await request(user, r, e.field, e.to, e.from, { from: e.toLabel, to: e.fromLabel }, req);
    return { request: nreq, undoes: req, patient: e.patient, field: FIELDS[e.field], from: e.toLabel, to: e.fromLabel, status: 'sent' };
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

  /* ----- MCP over Streamable HTTP (JSON responses) ----- */
  const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
  async function rpc(m, user) {
    const ok = result => ({ jsonrpc: '2.0', id: m.id, result }), err = (code, message) => ({ jsonrpc: '2.0', id: m.id, error: { code, message } });
    if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return err(-32600, 'Invalid request');
    if (m.id === undefined) return null; // a notification
    if (m.method === 'initialize') return ok({ protocolVersion: VERSIONS.includes(m.params && m.params.protocolVersion) ? m.params.protocolVersion : VERSIONS[0], capabilities: { tools: {} },
      serverInfo: { name: 'nlo-connect', version: '1.0.0' },
      instructions: 'Dr. A\'s NLO apps. Patients are first name and last initial only. Before change_case or undo_change, tell Dr. A exactly what will change (patient, field, old and new value) and wait for his yes. Changes go into NLO Cases when it is open on an office computer.' });
    if (m.method === 'ping') return ok({});
    if (m.method === 'tools/list') return ok({ tools: T.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations })) });
    if (m.method === 'tools/call') {
      const t = T.find(x => x.name === (m.params && m.params.name)); if (!t) return err(-32602, 'Unknown tool');
      try { const out = await t.handler((m.params && m.params.arguments) || {}, user);
        return ok({ content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out, isError: !!(out && out.error) }); }
      catch (e) { return ok({ content: [{ type: 'text', text: 'NLO Connect could not do that just now: ' + String(e && e.message || e).slice(0, 200) }], isError: true }); }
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
