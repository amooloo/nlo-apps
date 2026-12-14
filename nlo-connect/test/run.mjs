// node nlo-connect/test/run.mjs — no network: Google and Firestore are stand-ins. Also checks the sealing matches NLO Cases' own
// code (nlo-cases-src/src/core.js) and the office app's checks on a change (report.js).
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { newKeyPair, importPrivJwk, sealJSONTo, openJSONFrom, s256, randId, TE, TD } from '../lib.mjs';
import { makeApp } from '../server.mjs';
const here = new URL('.', import.meta.url).pathname, repo = here + '../../';
let n = 0; const ok = (name) => { n++; console.log('ok', n, name); };

/* --- NLO Cases' own Crypto, run as the page runs it --- */
const core = fs.readFileSync(repo + 'nlo-cases-src/src/core.js', 'utf8');
const start = core.indexOf('function b64(buf)'), end = core.indexOf('/* ---------- parse Asana task text');
const ctx = vm.createContext({ crypto: webcrypto, btoa, atob, TextEncoder, TextDecoder, Uint8Array, JSON, String });
vm.runInContext('const TE = new TextEncoder(), TD = new TextDecoder();\n' + core.slice(start, end) + '\nthis.Crypto = Crypto;', ctx);
const AppCrypto = ctx.Crypto;
const kp = await newKeyPair();
{ // app seals -> connector opens
  const box = await AppCrypto.sealTo(kp.pub, TE.encode(JSON.stringify({ hi: 'Jane D.' })), 'rpt:abc');
  assert.deepEqual(await openJSONFrom(await importPrivJwk(kp.priv), box, 'rpt:abc'), { hi: 'Jane D.' });
  await assert.rejects(openJSONFrom(await importPrivJwk(kp.priv), box, 'rpt:other')); // (sealed to one case id only)
  ok('a report copy sealed by NLO Cases opens in NLO Connect');
}
const inbox = await newKeyPair(), inboxPriv = await AppCrypto.importPriv(new Uint8Array(await webcrypto.subtle.exportKey('pkcs8', await webcrypto.subtle.importKey('jwk', Object.assign({ ext: true }, inbox.priv), { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']))));

/* --- the office app's check on a change (report.js cxWhy), with stand-ins for the page's helpers --- */
const rep = fs.readFileSync(repo + 'nlo-cases-src/src/report.js', 'utf8');
const rctx = vm.createContext({ JSON, String, Number, Date, isNaN, Math, Array, Object,
  liveStage: c => c.stage, caseStages: () => [['scan', 'Scan'], ['ordered', 'Ordered'], ['shipped', 'Shipped'], ['done', 'Checked in']],
  isLastStage: (c, k) => k === 'done', stageNeeds: (c, to) => to === 'shipped' && !c.counts ? ['aligners'] : [], staff: sid => ({ s1: { active: true }, s2: { active: false } })[sid] });
vm.runInContext(rep + '\nthis.cxWhy = cxWhy; this.rptShortName = rptShortName;', rctx);
{
  const c = { stage: 'scan', deliveryDate: '2026-12-20', assignee: 's1' };
  assert.equal(rctx.cxWhy(c, 'deliveryDate', '2026-12-20', '2026-12-22'), '');
  assert.equal(rctx.cxWhy(c, 'deliveryDate', '2026-12-19', '2026-12-22'), 'changed'); // someone changed it since
  assert.equal(rctx.cxWhy(c, 'deliveryDate', '2026-12-20', '2026-02-30'), 'value');
  assert.equal(rctx.cxWhy(c, 'deliveryTime', '', '25:00'), 'value');
  assert.equal(rctx.cxWhy(c, 'stage', 'scan', 'ordered'), '');
  assert.equal(rctx.cxWhy(c, 'stage', 'scan', 'done'), 'last-step');
  assert.equal(rctx.cxWhy(c, 'stage', 'scan', 'shipped'), 'needs:aligners');
  assert.equal(rctx.cxWhy(c, 'stage', 'scan', 'nope'), 'value');
  assert.equal(rctx.cxWhy(c, 'assignee', 's1', 's2'), 'value'); // not an active person
  assert.equal(rctx.cxWhy(c, 'assignee', 's1', ''), '');
  assert.equal(rctx.cxWhy(c, 'notes', '', 'x'), 'field');
  assert.equal(rctx.cxWhy(null, 'dueDate', '', '2026-12-30'), 'not-open');
  assert.equal(rctx.rptShortName('Doe, Jane'), 'Jane D.'); assert.equal(rctx.rptShortName('Jane Mary Doe'), 'Jane D.');
  ok('the office app refuses changes it should (stale value, bad value, last step, gated step, other fields)');
}

/* --- an in-memory Firestore --- */
const db = new Map(), ver = new Map(); let tick = 0;
const store = {
  async get(p) { const d = db.get(p); return d ? { id: p.split('/').pop(), data: structuredClone(d), updateTime: 't' + (ver.get(p) || 0) } : null; },
  async replace(p, data, ut, tf = []) { if (!db.has(p) || ut !== 't' + (ver.get(p) || 0)) { const e = new Error('firestore 400'); e.status = 400; throw e; } const d = structuredClone(data); tf.forEach(f => { d[f] = Date.now(); }); db.set(p, d); ver.set(p, ++tick); },
  async list(col) { return [...db].filter(([k]) => k.startsWith(col + '/') && k.split('/').length === 2).map(([k, v]) => ({ id: k.split('/')[1], data: structuredClone(v) })); },
  async create(col, id, data, tf = []) { const k = col + '/' + id; if (db.has(k)) throw new Error('exists'); const d = structuredClone(data); tf.forEach(f => { d[f] = Date.now(); }); db.set(k, d); },
  async since(col, f, ms) { return (await this.list(col)).filter(d => d.data[f] >= ms); },
};
const putReport = async (id, body) => { const box = await AppCrypto.sealTo(kp.pub, TE.encode(JSON.stringify(Object.assign({ v: 1, case: id }, body))), 'rpt:' + id); db.set('rpt/' + id, { kid: 'k1', epk: box.epk, iv: box.iv, ct: box.ct, at: Date.now() }); };
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const plus = d => { const x = new Date(today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
const steps = [['scan', 'Scan'], ['ordered', 'Ordered'], ['shipped', 'Shipped'], ['done', 'Checked in']];
await putReport('case1', { status: 'open', patient: 'Jane D.', type: 'invisalign', typeLabel: 'Invisalign', stage: 'ordered', stageLabel: 'Ordered', stageNo: 1, stageCount: 4, steps, hasShipStep: true, shipped: false, assignee: 'Sam Lee', assigneeId: 's1', deliveryDate: plus(3), deliveryTime: '10:00', at: new Date().toISOString() });
await putReport('case2', { status: 'open', patient: 'Omar K.', type: 'retainer', typeLabel: 'Retainer', stage: 'scan', stageLabel: 'Scan', stageNo: 0, stageCount: 4, steps, deliveryDate: plus(-2), at: new Date().toISOString() });
await putReport('case3', { status: 'done', patient: 'Ann B.', type: 'retainer', typeLabel: 'Retainer', stage: 'done', stageLabel: 'Checked in', at: new Date().toISOString() });
db.set('rpt/forged', { kid: 'k1', epk: inbox.pub, iv: 'AAAAAAAAAAAAAAAA', ct: 'AAAA', at: 1 }); // (one that doesn't open is skipped)
db.set('meta/inbox', { pub: inbox.pub, kid: 'ib1' });
db.set('roster/s1', { name: 'Sam Lee', active: true }); db.set('roster/s2', { name: 'Kim Ray', active: true });
db.set('invItems/i1', { name: 'Elastics 1/4', qty: 2, min: 5, unit: 'bag', vendor: 'AO' }); db.set('invItems/i2', { name: 'Gloves M', qty: 40, min: 10 });
db.set('invOrders/o1', { vendor: 'AO', status: 'open', items: [{}, {}], orderedAt: '2026-12-10' });
db.set('tcPunch/p1', { sid: 's1', kind: 'in', at: Date.now() - 60000 });

/* --- the server, with Google as a stand-in --- */
const cfg = { project: 'nlo-cases', base: 'http://127.0.0.1:0', allow: ['dr.a@example.com'], googleId: 'gid.apps.googleusercontent.com', googleSecret: 'x', signKey: Buffer.from(randId(32), 'hex'),
  rptKey: { kid: 'k1', pub: kp.pub, priv: kp.priv }, tokenVer: 1, tz: 'America/New_York', aisaUrl: 'https://aisa.test', aisaKey: '', redirects: ['https://claude.ai/api/mcp/auth_callback'] };
let googleEmail = 'dr.a@example.com';
let aisaSeen = [];
const fakeFetch = async (url, o) => {
  if (String(url).startsWith('https://aisa.test/')) {
    aisaSeen.push({ url, key: o.headers['X-KB-Key'], body: JSON.parse(o.body) });
    if (String(url).includes('/old/')) return new Response('NLO Worker is Running!', { status: 200 }); // a worker without the routes
    if (o.headers['X-KB-Key'] !== 'kbkey') return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    if (url.endsWith('/kb-search')) return new Response(JSON.stringify({ kb: { version: '3.21' }, lowConfidence: false, excerpts: [{ section: 'Section 14 — Collections Protocol › Day 31', text: 'Call the responsible party.', score: 0.9 }] }), { status: 200 });
    if (url.endsWith('/kb-section')) return new Response(JSON.stringify({ kb: { version: '3.21' }, sections: [{ section: 'Section 14 — Collections Protocol', parts: 67 }] }), { status: 200 });
    return new Response('NLO Worker is Running!', { status: 200 });
  }
  assert.equal(url, 'https://oauth2.googleapis.com/token'); assert.match(String(o.body), /client_secret=x/);
  const idt = 'h.' + Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: cfg.googleId, email: googleEmail, email_verified: true, exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url') + '.s';
  return new Response(JSON.stringify({ id_token: idt }), { status: 200 });
};
const app = makeApp(cfg, store, { fetch: fakeFetch });
const srv = http.createServer((q, s) => app.handle(q, s)); await new Promise(r => srv.listen(0, '127.0.0.1', r));
cfg.base = 'http://127.0.0.1:' + srv.address().port; const B = cfg.base;
const go = (p, o) => fetch(B + p, Object.assign({ redirect: 'manual' }, o || {}));

{
  const r = await go('/mcp', { method: 'POST', body: '{}' }); assert.equal(r.status, 401); assert.match(r.headers.get('www-authenticate'), /resource_metadata=/);
  const m = await (await go('/.well-known/oauth-authorization-server')).json(); assert.equal(m.code_challenge_methods_supported[0], 'S256');
  assert.equal((await go('/register', { method: 'POST', body: JSON.stringify({ redirect_uris: ['https://evil.example/cb'] }) })).status, 400);
  assert.equal((await go('/mcp', { method: 'POST', headers: { Origin: 'https://evil.example' }, body: '{}' })).status, 403);
  ok('no way in without a sign-in; only Claude can register; other sites are refused');
}
async function signIn() {
  const reg = await (await go('/register', { method: 'POST', body: JSON.stringify({ redirect_uris: ['https://claude.ai/api/mcp/auth_callback'], client_name: 'Claude' }) })).json();
  const ver = randId(32), cc = s256(ver);
  const a = await go('/authorize?' + new URLSearchParams({ response_type: 'code', client_id: reg.client_id, redirect_uri: 'https://claude.ai/api/mcp/auth_callback', code_challenge: cc, code_challenge_method: 'S256', state: 'st1' }));
  assert.equal(a.status, 302); const g = new URL(a.headers.get('location')); assert.equal(g.host, 'accounts.google.com'); assert.equal(g.searchParams.get('scope'), 'openid email');
  const cb = await go('/oauth/google?' + new URLSearchParams({ code: 'gcode', state: g.searchParams.get('state') }));
  if (cb.status !== 302) return { status: cb.status };
  const back = new URL(cb.headers.get('location')); assert.equal(back.origin + back.pathname, 'https://claude.ai/api/mcp/auth_callback'); assert.equal(back.searchParams.get('state'), 'st1');
  const tok = (code, v) => go('/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: reg.client_id, redirect_uri: 'https://claude.ai/api/mcp/auth_callback', code_verifier: v }).toString() });
  assert.equal((await tok(back.searchParams.get('code'), 'wrong-verifier-wrong-verifier-wrong-verifier')).status, 400);
  const t = await (await tok(back.searchParams.get('code'), ver)).json(); assert.ok(t.access_token);
  assert.equal((await tok(back.searchParams.get('code'), ver)).status, 400); // a code works once
  return { reg, t };
}
const { reg, t } = await signIn();
ok('Dr. A signs in through Google with PKCE; a code works once, only with its verifier');
googleEmail = 'someone.else@example.com'; assert.equal((await signIn()).status, 403); googleEmail = 'dr.a@example.com';
ok('any other Google account is refused');
{
  const r = await (await go('/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: reg.client_id }).toString() })).json();
  assert.ok(r.access_token); ok('the connection stays signed in (refresh)');
}
let rid = 1;
const call = async (method, params) => { const r = await go('/mcp', { method: 'POST', headers: { Authorization: 'Bearer ' + t.access_token, 'Content-Type': 'application/json', Origin: 'https://claude.ai' }, body: JSON.stringify({ jsonrpc: '2.0', id: rid++, method, params }) }); assert.equal(r.status, 200); return (await r.json()).result; };
const tool = async (name, args) => (await call('tools/call', { name, arguments: args || {} })).structuredContent;
{
  const i = await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } }); assert.equal(i.serverInfo.name, 'nlo-connect');
  const names = (await call('tools/list')).tools.map(x => x.name);
  for (const x of ['cases_overview', 'find_cases', 'upcoming', 'case_details', 'change_case', 'change_status', 'recent_changes', 'undo_change', 'inventory_low_stock', 'inventory_search', 'inventory_orders', 'timeclock_today']) assert.ok(names.includes(x), x);
  assert.ok(!names.some(x => /delete|remove/.test(x)));
  ok('MCP: the tools, none that delete');
}
{
  const o = await tool('cases_overview'); assert.equal(o.openCases, 2); assert.equal(o.deliveriesNext7Days[0].patient, 'Jane D.'); assert.equal(o.deliveryDatePassedStillOpen[0].patient, 'Omar K.'); assert.equal(o.shipToPatientNotShippedDueSoon.length, 1);
  assert.equal((await tool('find_cases', { patient: 'jane' })).count, 1); assert.equal((await tool('find_cases', { status: 'done' })).count, 1);
  assert.equal((await tool('upcoming', { days: 7 })).count, 1);
  assert.equal((await tool('inventory_low_stock')).items[0].name, 'Elastics 1/4'); assert.equal((await tool('inventory_orders')).count, 1);
  assert.equal((await tool('timeclock_today')).people[0].name, 'Sam Lee');
  ok('reports: overview, find, upcoming, inventory, time clock');
}
{
  assert.match((await tool('change_case', { case: 'case1', field: 'deliveryDate', to: plus(5), confirmed: false })).error, /confirm/);
  assert.match((await tool('change_case', { case: 'case1', field: 'stage', to: 'Checked in', confirmed: true })).error, /last step/);
  assert.equal((await call('tools/call', { name: 'change_case', arguments: { case: 'case1', field: 'patient', to: 'x', confirmed: true } })).isError, true);
  const c = await tool('change_case', { case: 'case1', field: 'deliveryDate', to: plus(5), confirmed: true }); assert.equal(c.status, 'sent');
  const ib = [...db].find(([k]) => k.startsWith('inbox/')); assert.match(ib[0], /^inbox\/m[0-9a-f]{40}$/);
  const m = JSON.parse(TD.decode(await AppCrypto.openFrom(inboxPriv, ib[1], 'inbox:' + ib[0].split('/')[1])));
  assert.deepEqual([m.cx, m.case, m.field, m.from, m.to], [1, 'case1', 'deliveryDate', plus(3), plus(5)]);
  assert.equal((await tool('change_status', { request: c.request })).status.startsWith('waiting'), true);
  // the office app applies it and answers, sealed to NLO Connect's key
  const box = await AppCrypto.sealTo(kp.pub, TE.encode(JSON.stringify({ v: 1, req: c.request, ok: true })), 'cxr:' + c.request); db.set('cxr/' + c.request, Object.assign({ kid: 'k1' }, box));
  assert.equal((await tool('change_status', { request: c.request })).status, 'done');
  const h = await tool('recent_changes'); assert.equal(h.changes[0].from, plus(3)); assert.equal(h.changes[0].to, plus(5));
  const u = await tool('undo_change', { request: c.request, confirmed: true }); assert.equal(u.to, plus(3));
  const ib2 = [...db].filter(([k]) => k.startsWith('inbox/')).find(([k]) => k !== ib[0]);
  const m2 = JSON.parse(TD.decode(await AppCrypto.openFrom(inboxPriv, ib2[1], 'inbox:' + ib2[0].split('/')[1]))); assert.deepEqual([m2.from, m2.to], [plus(5), plus(3)]);
  const a = await tool('change_case', { case: 'case1', field: 'assignee', to: 'kim', confirmed: true }); assert.equal(a.to, 'Kim Ray');
  const s = await tool('change_case', { case: 'case1', field: 'stage', to: 'shipped', confirmed: true }); assert.equal(s.to, 'Shipped');
  assert.ok(![...db.keys()].some(k => k.startsWith('cases/')));
  ok('a change: only after confirmed, sealed to the office inbox, logged with old and new value, checked, undone');
}
{
  // not moved yet: says so and touches nothing
  assert.match((await call('tools/call', { name: 'calendar_list', arguments: {} })).content[0].text, /old database/);
  db.set('calMeta/moved', { on: true }); db.set('mtgMeta/moved', { on: true }); db.set('roster/own', { name: 'Dr. A', active: true, role: 'owner' });
  db.set('hubRoster/live', { people: { a: { name: 'Sam Lee', role: 'Assistant', status: 'active', dob: '1990-01-01', pay: 20 }, b: { name: 'Old Hand', role: 'Assistant', status: 'former' } }, updatedAt: Date.now() });
  const st = await tool('staff_list'); assert.deepEqual(st.staff, [{ name: 'Sam Lee', role: 'Assistant' }]);
  db.set('mtgActions/a1', { text: 'Order new chairs', owner: 's1', due: plus(4), status: 'open' }); db.set('mtgActions/a2', { text: 'Old', status: 'done' });
  db.set('mtgDecisions/d1', { text: 'Fridays close at 2', date: plus(-3) }); db.set('mtgActions/r9', { text: 'Holiday hours', status: 'done' }); db.set('mtgMeetings/m1', { meta: { date: plus(-3), title: 'Team meeting', status: 'done' }, run: { queue: ['r:r9', 'numbers'], attendance: { s1: true } }, minutes: { text: 'We agreed the hours.' } });
  const ac = await tool('meeting_actions'); assert.equal(ac.count, 1); assert.equal(ac.actions[0].owner, 'Sam Lee');
  assert.equal((await tool('meeting_decisions')).decisions[0].text, 'Fridays close at 2'); { const mt = (await tool('meetings')).meetings[0]; assert.equal(mt.date, plus(-3)); assert.equal(mt.status, 'done'); assert.ok(JSON.stringify(mt.topics).includes('Holiday hours')); assert.ok(!JSON.stringify(mt).includes('[object Object]')); }
  db.set('calEvents/hr1', { type: 'hr', title: 'Write-up', startDate: plus(1), endDate: plus(1) });
  db.set('calEvents/p1', { type: 'pto', staffName: 'Kim Ray', title: 'x', notes: 'private', startDate: plus(2), endDate: plus(3) });
  db.set('calEvents/e1', { type: 'event', title: 'Lunch and learn', startDate: plus(1), endDate: plus(1), time: '12:00', notes: '', createdAt: 1, _by: 's1' });
  const cl = await tool('calendar_list'); assert.deepEqual(cl.entries.filter(e => e.event).map(e => e.event), ['e1', 'p1']); assert.equal(cl.entries.find(e => e.event === 'p1').notes, undefined);
  { const md = plus(5).slice(5);
    db.set('hubRoster/live', { people: { a: { name: 'Sam Lee', first: 'Sam', active: true }, b: { name: 'Old Hand', active: false } }, dates: { a: { bday: md }, b: { bday: md } }, updatedAt: Date.now() });
    db.set('calState/staff', { x: { name: 'Pat Doe', birthday: '1985-' + plus(6).slice(5), active: true } });
    db.set('calState/settings', { closures: { [plus(7)]: 'Winter Holidays' }, blackoutDates: {} });
    const key = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12));
    const ck = await crypto.subtle.importKey('raw', key, { name: 'AES-GCM' }, false, ['encrypt']);
    const feed = { v: 1, ok: true, timeOff: [{ id: 't1', employeeName: 'Kim Ray', start: plus(8), end: plus(9), hours: 16 }], holidays: [{ date: plus(10), label: 'Christmas Eve', source: 'custom' }] };
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode('tofeed') }, ck, new TextEncoder().encode(JSON.stringify(feed)));
    const b64 = u => Buffer.from(u).toString('base64');
    db.set('cadMirror/tofeed', { key: b64(key) }); db.set('toFeed/live', { iv: b64(iv), ct: b64(new Uint8Array(ct)) });
    const c2 = await tool('calendar_list', { to: plus(14) }), titles = c2.entries.map(e => e.title);
    assert.ok(titles.includes("Sam's birthday")); assert.ok(!titles.some(t => t.startsWith('Old'))); assert.ok(titles.includes("Pat's birthday"));
    assert.ok(titles.includes('Winter Holidays')); assert.ok(titles.includes('Christmas Eve')); assert.ok(titles.includes('Out: Kim'));
    assert.ok(!JSON.stringify(c2).includes('1985'));
    const c3 = await tool('calendar_list', { q: 'winter', to: plus(14) }); assert.ok(c3.entries.some(e => e.title === 'Winter Holidays')); }
  assert.match((await tool('calendar_add', { type: 'event', title: 'Team photo', startDate: plus(6), confirmed: false })).error, /confirm/);
  assert.match((await tool('calendar_add', { type: 'pto', title: 'x', startDate: plus(6), confirmed: true })).error, /Only events and tasks/);
  const ad = await tool('calendar_add', { type: 'event', title: 'Team photo', startDate: plus(6), time: '09:30', confirmed: true });
  assert.equal(db.get('calEvents/' + ad.event).title, 'Team photo'); assert.equal(db.get('calEvents/' + ad.event)._by, 'own');
  assert.match((await tool('calendar_change', { event: 'p1', title: 'y', confirmed: true })).error, /Only events and tasks/);
  const ch = await tool('calendar_change', { event: 'e1', startDate: plus(2), time: '13:00', confirmed: true });
  assert.equal(db.get('calEvents/e1').startDate, plus(2)); assert.equal(db.get('calEvents/e1').endDate, plus(2)); assert.equal(db.get('calEvents/e1').time, '13:00');
  const rc = await tool('recent_changes'); assert.ok(rc.changes.some(c => c.request === ch.request && c.change === 'changed'));
  assert.match((await tool('undo_change', { request: ad.request, confirmed: true })).error, /remove it in the Office Calendar/);
  const un = await tool('undo_change', { request: ch.request, confirmed: true }); assert.equal(un.status, 'done');
  assert.equal(db.get('calEvents/e1').startDate, plus(1)); assert.equal(db.get('calEvents/e1').time, '12:00'); assert.equal(db.get('calEvents/e1').title, 'Lunch and learn');
  // someone else edits after Claude's change: undo leaves it alone
  const ch2 = await tool('calendar_change', { event: 'e1', title: 'Lunch & learn', confirmed: true }); const e = db.get('calEvents/e1'); e.notes = 'pizza'; db.set('calEvents/e1', e); ver.set('calEvents/e1', ++tick);
  assert.match((await tool('undo_change', { request: ch2.request, confirmed: true })).error, /changed that entry again/);
  assert.ok(!(await call('tools/list', {})).tools.some(t => /delete|remove/i.test(t.name)));
  ok('Staff Hub names and roles, staff meetings, Office Calendar: read, add, change and undo, never delete');
}
{ // NLO A/R: the page seals its summary with its own Crypto and gzip; the connector opens it
  const arCore = fs.readFileSync(repo + 'nlo-ar-src/src/core.js', 'utf8');
  const actx = vm.createContext({ crypto: webcrypto, btoa, atob, TextEncoder, TextDecoder, Uint8Array, JSON, String, Response, Blob, CompressionStream, DecompressionStream });
  vm.runInContext('const TE = new TextEncoder(), TD = new TextDecoder();\n' + arCore.slice(arCore.indexOf('function b64(buf)'), arCore.indexOf('function recoveryCodeNorm')) + '\nthis.Crypto = Crypto; this.gzip = gzip;', actx);
  assert.match((await tool('ar_overview')).error, /has not written its summary/);
  const body = { v: 1, app: 'nlo-ar', asOf: '2026-12-10', cover: { full: true, pastDue: true, credit: true, insurance: true },
    totals: { pastDue: { accounts: 2, total: 700, b0: 0, b31: 100, b61: 0, b91: 600, patient: { accounts: 1, total: 600, b91: 600 }, insurance: { accounts: 1, total: 100, b91: 0 } } },
    goals: { patientDelinquency: { accounts: 1, of: 3, ratePct: 33.3, goalPct: 4, met: false, toGoal: 1 }, insuranceDelinquency: { accounts: 0, of: 1, ratePct: 0, goalPct: 4, met: true, toGoal: 0 } },
    work: { openRecords: 1, followUpsDueToday: 1, waitingOnDrA: 1 },
    accounts: [{ patient: 'Maria G.', rp: 'Carlos L.', kind: 'patient', pastDue: 600, bucket: '91+', credit: 0, record: { followDue: true, askDrA: true } },
      { patient: 'Tom N.', rp: 'Delta Dental', kind: 'insurance', pastDue: 100, bucket: '31-90', credit: 0, record: null }, { patient: 'Ann L.', rp: 'Ann L.', kind: 'patient', pastDue: 0, bucket: '', credit: 50, record: null }], more: 0, at: new Date().toISOString() };
  const box = await actx.Crypto.sealTo(kp.pub, await actx.gzip(TE.encode(JSON.stringify(body))), 'arRpt:digest');
  db.set('arRpt/digest', { kid: 'k9', epk: box.epk, iv: box.iv, ct: box.ct, asOf: '2026-12-10', at: Date.now() });
  assert.match((await tool('ar_overview')).error, /older NLO Connect key/);
  db.set('arRpt/digest', { kid: 'k1', epk: box.epk, iv: box.iv, ct: box.ct, asOf: '2026-12-10', at: Date.now() });
  const ov = await tool('ar_overview');
  assert.equal(ov.reportDate, '2026-12-10'); assert.equal(ov.goals.patientDelinquency.ratePct, 33.3); assert.equal(ov.goals.insuranceDelinquency.met, true); assert.equal(ov.totals.pastDue.total, 700); assert.equal(ov.accountsListed, 3); assert.equal(ov.accounts, undefined);
  assert.equal((await tool('ar_accounts', { kind: 'insurance' })).accounts[0].patient, 'Tom N.');
  assert.equal((await tool('ar_accounts', { q: 'maria' })).count, 1); assert.equal((await tool('ar_accounts', { credits: true })).accounts[0].patient, 'Ann L.');
  assert.equal((await tool('ar_accounts', { askDrA: true })).count, 1); assert.equal((await tool('ar_accounts', { bucket: '91+' })).accounts[0].pastDue, 600);
  ok('NLO A/R: the page\'s sealed summary opens; goals, totals and accounts by first name and last initial');
}
{ // NLO A/R v2: trends, each account's steps (never notes) and who did the work
  assert.match((await tool('ar_trends')).error, /older summary/);
  const arCore = fs.readFileSync(repo + 'nlo-ar-src/src/core.js', 'utf8');
  const actx = vm.createContext({ crypto: webcrypto, btoa, atob, TextEncoder, TextDecoder, Uint8Array, JSON, String, Response, Blob, CompressionStream, DecompressionStream });
  vm.runInContext('const TE = new TextEncoder(), TD = new TextDecoder();\n' + arCore.slice(arCore.indexOf('function b64(buf)'), arCore.indexOf('function recoveryCodeNorm')) + '\nthis.Crypto = Crypto; this.gzip = gzip;', actx);
  const pt = (asOf, p, i, pd, o90) => ({ asOf, weekly: true, patientRatePct: p, insuranceRatePct: i, pastDue: pd, over90: o90 });
  const body = { v: 2, app: 'nlo-ar', asOf: '2026-12-07', today: '2026-12-14', goals: { patientDelinquency: { goalPct: 4 }, insuranceDelinquency: { goalPct: 4 } },
    trend: [pt('2026-10-05', 9.8, 32, 120000, 31000), pt('2026-11-02', 9.6, 28, 110000, 30000), pt('2026-11-30', 9.4, 25, 104000, 29800), pt('2026-12-07', 9.5, 24.5, 102624.16, 29424.63)],
    activity: { weeks: [{ weekOf: '2026-12-07', people: [{ who: 'Sarah', calls: 12, texts: 30, letters: 4, insurance: 6, resolved: 3, other: 1, all: 56 }, { who: 'Dr. A', calls: 0, texts: 0, letters: 2, insurance: 0, resolved: 0, other: 0, all: 2 }] }],
      followUps: [{ who: 'Sarah', open: 150, due: 130, lateOver7Days: 40, noFollowUp: 2, oldestLateDays: 33 }], resolvedLast30Days: [{ who: 'Sarah', outcome: 'Paid', accounts: 9 }] },
    accounts: [{ patient: 'Maria G.', rp: 'Carlos L.', kind: 'patient', pastDue: 600, bucket: '91+', credit: 0, record: { state: 'open', assignee: 'Sarah' }, steps: 2,
      history: [{ on: '2026-11-20', what: 'Letter #3 sent', who: 'Sarah' }, { on: '2026-12-01', what: 'Left a voicemail', who: 'Sarah' }] }], more: 0, at: new Date().toISOString() };
  const box = await actx.Crypto.sealTo(kp.pub, await actx.gzip(TE.encode(JSON.stringify(body))), 'arRpt:digest');
  db.set('arRpt/digest', { kid: 'k1', epk: box.epk, iv: box.iv, ct: box.ct, asOf: '2026-12-07', at: Date.now() });
  const realNow = Date.now; Date.now = () => realNow() + 120000; // past the one-minute cache
  try {
    const tr = await tool('ar_trends');
    assert.equal(tr.points.length, 4); assert.equal(tr.changeSinceFirst.insuranceRatePts, -7.5); assert.equal(tr.changeSinceAboutAMonthAgo.from, '2026-11-02'); assert.equal(tr.goals.patientPct, 4);
    const h = await tool('ar_account_history', { q: 'maria' }); assert.equal(h.count, 1); assert.equal(h.accounts[0].history[1].what, 'Left a voicemail'); assert.equal(h.accounts[0].stepsLogged, 2);
    assert.match((await tool('ar_account_history', { q: ' ' })).error, /whose account/);
    assert.equal((await tool('ar_accounts', { q: 'maria' })).accounts[0].history, undefined);
    const ac = await tool('ar_activity', { who: 'sarah' }); assert.equal(ac.weeks[0].people.length, 1); assert.equal(ac.weeks[0].people[0].calls, 12); assert.equal(ac.followUps[0].lateOver7Days, 40);
    assert.ok(!(await call('tools/list', {})).tools.some(t => /^ar_/.test(t.name) && t.annotations && t.annotations.readOnlyHint === false));
  } finally { Date.now = realNow; }
  ok('NLO A/R: trends over time, account step history (no notes) and staff activity');
}
{
  assert.match((await tool('kb_search', { query: 'collections' })).error, /not connected yet/);
  cfg.aisaKey = 'wrong'; assert.match((await tool('kb_search', { query: 'collections' })).error, /refused the key/);
  cfg.aisaKey = 'kbkey';
  const r = await tool('kb_search', { query: 'what do we do at 31 days past due' });
  assert.equal(r.kb.version, '3.21'); assert.match(r.excerpts[0].section, /Collections/);
  assert.equal(aisaSeen.at(-1).url, 'https://aisa.test/kb-search'); assert.equal(aisaSeen.at(-1).body.query, 'what do we do at 31 days past due');
  assert.equal((await tool('kb_section', {})).sections[0].parts, 67); assert.deepEqual(aisaSeen.at(-1).body, { section: '', offset: 0 });
  assert.match((await tool('kb_search', { query: '  ' })).error, /look up/);
  cfg.aisaUrl = 'https://aisa.test/old'; aisaSeen = []; assert.match((await tool('kb_search', { query: 'x' })).error, /2\.9\.1 or later/); cfg.aisaUrl = 'https://aisa.test';
  const kt = (await call('tools/list', {})).tools.filter(x => /^kb_/.test(x.name));
  assert.equal(kt.length, 2); assert.ok(kt.every(x => x.annotations.readOnlyHint === true));
  assert.match((await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } })).instructions, /kb_search/);
  ok('AISA manual: live search and sections through the key, read only; clear errors when the key is missing or wrong');
}
srv.close(); console.log('all', n, 'passed');
