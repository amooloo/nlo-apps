// node nlo-connect/test/run.mjs — no network: Google and Firestore are stand-ins. Also checks the sealing matches NLO Cases' own
// code (nlo-cases-src/src/core.js) and the office app's checks on a change (report.js).
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { newKeyPair, importPrivJwk, sealJSONTo, openJSONFrom, s256, randId, TE, TD } from '../lib.mjs';
import { makeApp, todayIn } from '../server.mjs';
import * as IC from '../invcart.mjs';
import * as MEX from '../monthend.mjs';
import * as AGX from '../agenda.mjs';
import { nloShare } from '../cadence.mjs';
import * as L from '../lib.mjs';
import { gzipSync } from 'node:zlib';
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
  async between(col, f, lo, hi) { return (await this.list(col)).filter(d => typeof d.data[f] === 'string' && d.data[f] >= lo && d.data[f] <= hi); },
  async commit(writes) { // all or nothing, preconditions first (as Firestore's :commit)
    const bad = () => { const e = new Error('firestore 400'); e.status = 400; return e; };
    for (const w of writes) { const has = db.has(w.path); if ((w.updateTime && (!has || w.updateTime !== 't' + (ver.get(w.path) || 0))) || (w.exists === true && !has) || (w.exists === false && has)) throw bad(); }
    return writes.map(w => {
      let d = w.mask ? structuredClone(db.get(w.path) || {}) : structuredClone(w.data || {});
      if (w.mask) w.mask.forEach(f => { const k = f.split('.').map(x => x.replace(/^`|`$/g, '')); let src = w.data, dst = d; for (let i = 0; i < k.length - 1; i++) { src = src[k[i]]; dst = dst[k[i]] = dst[k[i]] || {}; } if (src[k.at(-1)] === undefined) delete dst[k.at(-1)]; else dst[k.at(-1)] = structuredClone(src[k.at(-1)]); });
      (w.serverTime || []).forEach(f => { d[f] = Date.now(); }); Object.keys(w.inc || {}).forEach(f => { d[f] = (Number(d[f]) || 0) + w.inc[f]; });
      db.set(w.path, d); ver.set(w.path, ++tick); return 't' + tick;
    });
  },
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
  db.set('hubRoster/live', { people: { a: { name: 'Sam Lee', title: 'Orthodontic Assistant', active: true, start: '2024-03-04', employment: 'Full-time', photo: 'x' }, b: { name: 'Old Hand', title: 'Assistant', active: false } }, updatedAt: Date.now() });
  assert.deepEqual((await tool('staff_list')).staff, [{ name: 'Sam Lee', role: 'Orthodontic Assistant', start: '2024-03-04', employment: 'Full-time' }]);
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
    const c3 = await tool('calendar_list', { q: 'winter', to: plus(14) }); assert.ok(c3.entries.some(e => e.title === 'Winter Holidays'));
    db.set('calState/adminDays', { [plus(4)]: 'admin', [plus(11)]: 'meeting', [plus(40)]: 'admin', 'bad': 'admin', [plus(12)]: 'other' });
    const c4 = await tool('calendar_list', { to: plus(14) }), adm = c4.entries.filter(e => e.type === 'admin');
    assert.deepEqual(adm.map(e => [e.startDate, e.title]), [[plus(4), 'Admin day'], [plus(11), 'Admin day + staff meeting']]);
    assert.equal(adm[0].canChange, false);
    const c5 = await tool('calendar_list', { q: 'admin', from: plus(0), to: plus(60) }); assert.deepEqual(c5.entries.map(e => e.startDate), [plus(4), plus(11), plus(40)]); }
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
{ // Month-End Numbers: the totals and the Hub's tiles worked out exactly as the pages do; read; fill only with confirmed; undo
  const page = fs.readFileSync(repo + 'month-end.html', 'utf8'), hub = fs.readFileSync(repo + 'staff-meeting.html', 'utf8');
  const cut = (src, a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return src.slice(i, j); };
  const mctx = vm.createContext({ Math, Object, Number, String, isFinite, Array });
  vm.runInContext(cut(page, 'const NP_ROWS', 'const MONEY') + cut(page, 'const ACCTS', 'const DEFAULT_TIPS') + cut(page, 'function num(v)', 'function fmtNum') + cut(page, 'const ratio', 'const sleep') +
    cut(page, 'function computeTotals', 'function filledCount') + '\nthis.computeTotals = computeTotals;', mctx);
  const hctx = vm.createContext({ Math, Object, Number, String, isFinite, Array });
  vm.runInContext(cut(hub, 'const sumOf', 'const meFn') + '\nthis.ME_KPI = ME_KPI;', hctx);
  const rnd = (p) => Math.random() < p ? null : Math.floor(Math.random() * 60);
  for (let i = 0; i < 300; i++) {
    const rec = { tcs: {} };
    ['s_wila', 's_kay', 'all'].slice(0, 1 + (i % 3)).forEach(id => { rec.tcs[id] = {}; ['np', 'obs', 'pending', 'sameday', 'scheduled', 'declined', 'notx', 'ph1', 'ph1a', 'ph2', 'ph2a', 'ft', 'fta', 'lmt', 'retreat'].forEach(k => { const v = rnd(.3); if (v != null) rec.tcs[id][k] = v; }); });
    ['net_coll', 'gross_prod', 'adj', 'cred_pt', 'cred_ins', 'fees', 'ins_ar', 'ins_pd', 'pt_ar', 'pt_pd', 'ar_total'].forEach(k => { if (Math.random() < .7) rec[k] = Math.round((Math.random() - .1) * 1e7) / 100; });
    ['pending', 'active', 'active_noappt', 'obs', 'obs_noappt', 'past', 'ins_ar_n', 'ins_pd_n', 'pt_ar_n', 'pt_pd_n'].forEach(k => { const v = rnd(.3); if (v != null) rec[k] = v * 7; });
    if (i % 17 === 0) rec.adj = String(rec.adj); // (the old database kept some as text)
    const mine = MEX.computeTotals(rec), theirs = JSON.parse(JSON.stringify(mctx.computeTotals(JSON.parse(JSON.stringify(rec)))));
    assert.deepEqual(mine, theirs);
    for (const k of Object.keys(hctx.ME_KPI)) assert.equal(MEX.ME_KPI[k](mine), hctx.ME_KPI[k](theirs), k);
  }
  assert.deepEqual(Object.keys(MEX.ME_KPI).sort(), Object.keys(hctx.ME_KPI).sort());
  assert.equal(MEX.meetingMonth({ date: '2026-11-24' }), '2026-11'); assert.equal(MEX.meetingMonth({ date: '2026-12-15' }), '2026-11');
  assert.equal(MEX.meetingMonth({ date: '2026-01-08' }), '2025-12'); assert.equal(MEX.meetingMonth({ date: '2026-10-22', kpiMonth: '2026-09' }), '2026-09');
  ok('Month-End: the totals and the Staff Meeting tiles come out exactly as month-end.html and staff-meeting.html work them out');

  const ym = today.slice(0, 7), prev = MEX.meetingMonth({ date: ym + '-01' }), prev2 = MEX.meetingMonth({ date: prev + '-01' }), next = MEX.meetingMonth({ date: (+ym.slice(0, 4) + 1) + '-01-28' }).slice(0, 4) + '-01';
  db.set('meState/config', { tcs: [{ id: 's_wila', name: 'Wila' }, { id: 's_kay', name: 'Kaylee' }], dueDay: 5 });
  db.set('meState/years', { [ym.slice(0, 4)]: { goals: { conv: 60 } } });
  db.set('meMonths/' + prev2, { tcs: { s_wila: { np: 20, sameday: 4, ft: 9 } }, net_coll: 100000, final: { at: 1, id: 's_sarah', name: 'Sarah' }, _up: 5, _by: 's_sarah' });
  db.set('meMonths/' + prev, { tcs: { s_wila: { np: 30, obs: 10, pending: 5, sameday: 5, scheduled: 6, declined: 2, notx: 2, ft: 8, fta: 4, ph2: 3 } }, net_coll: 210000, gross_prod: 250000, adj: -10000,
    by: { np: { id: 's_wila', name: 'Wila', at: 2 } }, _up: 7, _by: 's_wila' });
  db.set('mtgKpiDefs/k1', { label: 'Conversion Rate per month', goal: '60%', goalNum: 60, unit: '%', dir: 'up', enabled: true });
  db.set('mtgKpiDefs/k2', { label: 'Collection Rate', goal: '98%', goalNum: 98, unit: '%', dir: 'up', enabled: true });
  db.set('mtgKpiDefs/k3', { label: 'Spot Check Chart (1/tech/day)', goalNum: 60, enabled: true });
  db.set('mtgMeetings/mx', { meta: { date: today, title: 'December meeting', status: 'collecting', kpiMonth: prev } });
  const r = await tool('month_end', { month: prev });
  assert.equal(r.status, 'in progress'); assert.deepEqual(r.tcColumns, ['Wila', 'Kaylee']); assert.equal(r.entered.newPatients.Wila.np, 30); assert.equal(r.entered.starts.Kaylee.ft, null);
  assert.equal(r.totals['Conversion rate % (starts less Phase II / new patients)'], 40); assert.equal(r.totals['Net production'], 240000); assert.equal(r.totals['Collection rate %'], 87.5);
  assert.equal(r.conversionGoal, 60); assert.equal(r.outcomesAddUp, true); assert.equal(r.filledBy['New patients'].name, 'Wila');
  assert.deepEqual(r.staffMeeting.tiles.map(x => [x.kpi, x.value, x.met]), [['Conversion Rate per month', 40, false], ['Collection Rate', 87.5, false]]);
  assert.ok(r.staffMeeting.meetingsShowingThisMonth.some(x => x.title === 'December meeting')); assert.ok(r.stillEmpty.some(x => x.box === 'ar_total' && /Practice Monitor/.test(x.where)));
  assert.equal(r.version, 't0');
  assert.equal((await tool('meetings')).meetings.find(m => m.title === 'December meeting').numbersFor, prev);
  const yr = await tool('month_end', { year: prev.slice(0, 4) }); assert.ok(yr.months.some(x => x.month === prev && x.netCollections === 210000));
  // fill: a version, the user's yes, real boxes and columns, never a month marked complete
  const before = JSON.stringify(db.get('meMonths/' + prev));
  assert.match((await tool('month_end_fill', { month: prev, set: { ar_total: 50000 } })).error, /version/);
  assert.match((await tool('month_end_fill', { month: prev, version: 't9', set: { ar_total: 50000 } })).error, /changed/);
  assert.match((await tool('month_end_fill', { month: prev2, version: 't0', set: { ar_total: 50000 }, confirmed: true })).error, /marked complete/);
  assert.match((await tool('month_end_fill', { month: prev, version: 't0', tcs: { Gwen: { np: 3 } }, confirmed: true })).error, /Wila, Kaylee/);
  assert.match((await tool('month_end_fill', { month: prev, version: 't0', tcs: { Kaylee: { np: 2.5 } }, confirmed: true })).error, /whole number/);
  assert.match((await tool('month_end_fill', { month: next, version: 'new', set: { ar_total: 1 }, confirmed: true })).error, /not started/);
  assert.equal((await call('tools/call', { name: 'month_end_fill', arguments: { month: prev, version: 't0', set: { patient_names: 1 } } })).isError, true);
  assert.match((await tool('month_end_fill', { month: prev, version: 't0', set: { net_coll: 210000 }, confirmed: true })).error, /Nothing would change/);
  const pv = await tool('month_end_fill', { month: prev, version: 't0', set: { gross_prod: 260000, ar_total: 50000 }, tcs: { Kaylee: { np: 10, notx: 10, fta: 2 } } });
  assert.equal(pv.saved, false); assert.equal(JSON.stringify(db.get('meMonths/' + prev)), before);
  assert.deepEqual(pv.changes.map(c => [c.label, c.from, c.to]), [['Gross production', '$250,000', '$260,000'], ['Total accounts receivable ($)', '(empty)', '$50,000'], ['New patients (Kaylee)', '(empty)', '10'], ['No treatment recommended (Kaylee)', '(empty)', '10'], ['Full treatment aligners starts (Kaylee)', '(empty)', '2']]);
  assert.deepEqual(pv.staffMeetingTilesThatChange.map(x => [x.kpi, x.from, x.to]), [['Conversion Rate per month', '40%', '35%'], ['Collection Rate', '87.5%', '84%']]);
  const fl = await tool('month_end_fill', { month: prev, version: 't0', set: { gross_prod: 260000, ar_total: 50000 }, tcs: { Kaylee: { np: 10, notx: 10, fta: 2 } }, confirmed: true });
  assert.equal(fl.status, 'done'); const m1 = db.get('meMonths/' + prev);
  assert.equal(m1.gross_prod, 260000); assert.equal(m1.ar_total, 50000); assert.deepEqual(m1.tcs.s_kay, { np: 10, notx: 10, fta: 2 }); assert.equal(m1._by, 'own');
  assert.equal(m1.by.money.name, 'Dr. A via Claude'); assert.equal(m1.by.np.name, 'Dr. A via Claude'); assert.equal(m1.by.acct.name, 'Dr. A via Claude');
  assert.deepEqual(m1.totals, JSON.parse(JSON.stringify(mctx.computeTotals(JSON.parse(JSON.stringify(m1)))))); assert.equal(m1.totals.conv, 35); assert.equal(m1.totals.tc_conv.s_kay, 20);
  const back = await tool('month_end', { month: prev }); assert.equal(back.staffMeeting.tiles[0].value, 35); assert.equal(back.filledBy['Accounts'].name, 'Dr. A via Claude');
  const rc = (await tool('recent_changes')).changes.find(c => c.request === fl.request); assert.equal(rc.app, 'Month-End Numbers'); assert.ok(rc.boxes.includes('Gross production: $250,000 -> $260,000'));
  // undo puts the whole earlier copy back; a second undo, or an undo after someone else's edit, is refused
  const un = await tool('undo_change', { request: fl.request, confirmed: true }); assert.equal(un.status, 'done');
  const m2 = db.get('meMonths/' + prev); assert.equal(m2.gross_prod, 250000); assert.equal(m2.ar_total, undefined); assert.equal(m2.tcs.s_kay, undefined); assert.equal(m2.by.np.name, 'Wila'); assert.equal(m2.totals, undefined);
  assert.match((await tool('undo_change', { request: un.request, confirmed: true })).error, /already an undo/);
  const v2 = (await tool('month_end', { month: prev })).version;
  const f2 = await tool('month_end_fill', { month: prev, version: v2, set: { cred_pt: 1200 }, confirmed: true });
  const e2 = db.get('meMonths/' + prev); e2.cred_ins = 300; db.set('meMonths/' + prev, e2); ver.set('meMonths/' + prev, ++tick);
  assert.match((await tool('undo_change', { request: f2.request, confirmed: true })).error, /changed .* again/);
  // a month with no record yet: made, and an undo leaves it empty (no delete)
  const fresh = MEX.meetingMonth({ date: prev2 + '-01' });
  const f3 = await tool('month_end_fill', { month: fresh, version: 'new', set: { active: 410 }, confirmed: true }); assert.equal(db.get('meMonths/' + fresh).active, 410);
  assert.equal((await tool('undo_change', { request: f3.request, confirmed: true })).status, 'done'); assert.deepEqual(Object.keys(db.get('meMonths/' + fresh)).sort(), ['_by', '_up']);
  assert.equal((await tool('month_end', { month: fresh })).status, 'not started');
  const tl = (await call('tools/list', {})).tools; assert.equal(tl.find(x => x.name === 'month_end').annotations.readOnlyHint, true); assert.equal(tl.find(x => x.name === 'month_end_fill').annotations.readOnlyHint, false);
  assert.match(tl.find(x => x.name === 'month_end_fill').description, /ONLY after his yes/);
  ok('Month-End: read with the Staff Meeting tiles; fill only with a fresh version and confirmed (preview first), never a completed month; logged; undo');
}
{ // Staff Hub: its own code builds and seals the copy, NLO Connect reads it; a note goes back sealed and Staff Hub adds it
  const hub = fs.readFileSync(repo + 'nlo-staff-hub.html', 'utf8'), cut = (a, b) => hub.slice(hub.indexOf(a), hub.indexOf(b, hub.indexOf(a)));
  const code = [cut('const b64 = buf =>', 'const unb64'), cut('const unb64', '\n'), cut('const NOTE_CATS = {', '/* Shimmin'), cut('const REVIEW_TYPES', '\n'), cut('const STAFF_COLORS = {', 'const colorMeta'),
    cut('const NCX = {', 'const ncSlug'), cut('var ROSTER_CHAIR_LABEL', '\n'), cut('function rosterNameParts', 'function rosterIsOwner'), cut('function rosterChairside', '/* legacy id'),
    cut('function rosterEnd', 'function rosterPeople'), cut('const HUBC = {', 'H.rosterNow')].join('\n');
  const fdb = new Map(), hctx = vm.createContext({ crypto: webcrypto, btoa, atob, TextEncoder, TextDecoder, Uint8Array, JSON, String, Response, Blob, CompressionStream, Date, Math, Object, Array, setTimeout, clearTimeout, setInterval: () => 1, console, structuredClone });
  hctx.firebase = { firestore: { FieldValue: { serverTimestamp: () => Date.now() } } };
  hctx.NC = { db: { doc: p => ({ get: async () => ({ exists: fdb.has(p), data: () => structuredClone(fdb.get(p)) }), set: async v => { fdb.set(p, structuredClone(v)); }, delete: async () => { fdb.delete(p); } }),
    collection: c => ({ get: async () => ({ docs: [...fdb].filter(([k]) => k.startsWith(c + '/')).map(([k, v]) => ({ id: k.split('/')[1], data: () => structuredClone(v) })) }) }) } };
  vm.runInContext(code + `\nvar SEP_YMD = /^\\d{4}-\\d{2}-\\d{2}$/, saves = 0, acts = [];
    function photoOK() { return false; } function act(t) { acts.push(t); } function uid() { return 'n' + Math.random().toString(36).slice(2); } function todayYMD() { return '2026-12-15'; }
    function rosterNcReady() { return true; } async function shSaveWhenFree() { saves++; return { ok: true }; } function render() {}
    var S = { settings: {}, staff: [
      { id: 'p1', rosterId: 's_sam', name: 'Samantha Lee', nick: 'Sam', role: 'Orthodontic Assistant', employment: 'Full-time', hireDate: '2024-03-04', birthday: '1990-07-09', phone: '(555) 010-0001', email: 'sam@example.com', address: 'HOMEADDR', color: 'green', status: 'active', profileNote: 'Great with kids', colorQuiz: { primary: 'green', secondary: 'purple', at: 1765000000000 } },
      { id: 'p2', rosterId: 's_bri', name: 'Brianna Brower', nick: 'Bri', role: 'Assistant', status: 'former', endDate: '2026-11-01' },
      { id: 'p3', rosterId: 's_new', name: 'Nora Newhire', role: 'Assistant', phone: '', email: '', status: 'active' },
      { id: 'p4', rosterId: 's_tw1', name: 'Terry Twin', status: 'active' }, { id: 'p5', rosterId: 's_tw2', name: 'Terry Twin', status: 'active' }],
      notes: [{ id: 'o1', staffId: 'p1', date: '2026-12-01', cat: 'praise', text: 'Stayed late for the emergency', created: 1 }],
      topics: [{ staffId: 'p1', text: 'Lab hours', created: 1765000000000, done: false }], certs: [{ staffId: 'p1', name: 'Radiology', expires: '2027-05-01' }],
      reviews: [{ id: 'r1', staffId: 'p1', date: '2026-03-01', type: 'annual', ratings: [{ area: 'Teamwork', score: 4 }, { area: 'Initiative', score: 5 }], strengths: 'REVOLD', created: 1 },
        { id: 'r2', staffId: 'p1', date: '2026-09-01', type: 'quarterly', ratings: [], strengths: 'REVNEW', growth: 'Typed 123-45-6789 here', goals: 'g', empComments: 'e', privateNotes: 'PRIVNOTE', created: 2 },
        { id: 'r3', staffId: 'p2', date: '2026-01-01', type: 'adhoc', ratings: [], strengths: 'BRIREV', created: 1 }],
      incidents: [{ id: 'i1', staffId: 'p1', date: '2026-05-05', severity: 'serious', title: 'INCTITLE', description: 'INCDESC', action: 'Coached', acknowledged: true, ackDate: '2026-05-06', created: 1 }],
      nh: { hires: [{ id: 'h1', staffId: 'p3', candId: 'c1', name: 'Nora Newhire', cell: '555-010-0002', homePhone: '1 (555) 010-0002', email: '', wage: 'WAGE19', dob: '1999-01-01', street: 'HOMEADDR', ec1Name: 'EMERG', ec1Phone: '555-010-9999' }],
        cands: [{ id: 'c1', hireId: 'h1', status: 'hired', name: 'Nora Newhire', phone: '555-010-0002', email: '', app: { sum: { email: 'nora@example.com', phone: '555-010-0003', pay: 'WAGE20', street: 'HOMEADDR' } } },
          { id: 'c2', status: 'active', name: 'Terry Twin', email: 'wrongtwin@example.com' }, { id: 'c3', status: 'active', name: 'Only Candidate', email: 'cand@example.com' }] } };
    this.S = S; this.run = hubcRun; this.HUBC = HUBC; this.info = () => ({ saves, acts });`, hctx);
  fdb.set('meta/rptKey', { pub: kp.pub, kid: 'k1' });
  assert.match((await tool('staff_details')).error, /has not shared/);
  await hctx.run();
  assert.ok(fdb.has('hubRpt/digest') && fdb.has('hubKey/pub')); assert.equal(hctx.info().saves, 1); // (the key is saved before it is published)
  db.set('hubRpt/digest', fdb.get('hubRpt/digest')); db.set('hubKey/pub', fdb.get('hubKey/pub'));
  const sd = await tool('staff_details', { name: 'sam' });
  assert.equal(sd.count, 1); const sam = sd.staff[0];
  assert.equal(sam.name, 'Sam Lee'); assert.equal(sam.role, 'Orthodontic Assistant'); assert.equal(sam.start, '2024-03-04'); assert.equal(sam.birthday, '07-09');
  assert.equal(sam.color.color, 'green'); assert.match(sam.color.label, /Analytical/); assert.equal(sam.colorQuiz.secondary, 'purple'); assert.equal(sam.notes[0].text, 'Stayed late for the emergency');
  assert.equal(sam.toDiscuss[0].text, 'Lab hours'); assert.equal(sam.certifications[0].name, 'Radiology'); assert.ok(sam.timeHere);
  assert.deepEqual(sam.phones, [{ value: '(555) 010-0001', from: 'Staff Hub profile' }]); assert.deepEqual(sam.emails, [{ value: 'sam@example.com', from: 'Staff Hub profile' }]);
  const HR = ['REVOLD', 'REVNEW', 'PRIVNOTE', 'BRIREV', 'INCTITLE', 'INCDESC', 'Coached'], NEVER = ['1990', '1999', 'WAGE', 'HOMEADDR', 'EMERG', '9999', '123-45-6789', 'wrongtwin', 'cand@'];
  const all = await tool('staff_details'), former = await tool('staff_details', { includeFormer: true }); assert.equal(all.count, 4); assert.equal(former.count, 5);
  for (const x of [sd, all, former]) { const flat = JSON.stringify(x); for (const bad of [...HR, ...NEVER]) assert.ok(!flat.includes(bad), bad); }
  // nothing on the profile: the linked new-hire record and job application, once each, and where each came from; never by a shared name
  const nora = (await tool('staff_details', { name: 'Nora' })).staff[0];
  assert.deepEqual(nora.phones, [{ value: '555-010-0002', from: 'new-hire record (cell)' }, { value: '555-010-0003', from: 'job application' }]); assert.deepEqual(nora.emails, [{ value: 'nora@example.com', from: 'job application' }]);
  assert.ok(all.staff.filter(p => /Terry/.test(p.name)).every(p => !p.emails));
  // the sealed copy: unreadable as stored, readable only with NLO Connect's key
  assert.ok(!/sam@example|REVNEW/.test(JSON.stringify(fdb.get('hubRpt/digest')) + Buffer.from(fdb.get('hubRpt/digest').ct, 'base64').toString('latin1')));
  const stranger = await L.newKeyPair(); await assert.rejects(async () => L.openFrom(await L.importPrivJwk(stranger.priv), fdb.get('hubRpt/digest'), 'hubRpt:digest'));
  ok('Staff Hub seals its copy (role, start, color, notes, phone, email; never pay, address or birth year) and NLO Connect opens it');
  // reviews and incident write-ups: only on asking, only for one person
  assert.match((await tool('staff_details', { reviews: true })).error, /one person at a time/); assert.match((await tool('staff_details', { reviews: true, name: ' . ' })).error, /one person at a time/);
  const tw = await tool('staff_details', { name: 'Terry', reviews: true }); assert.match(tw.error, /More than one person/); assert.equal(tw.staff, undefined);
  const hr = (await tool('staff_details', { name: 'Sam', reviews: true })).staff; assert.equal(hr.length, 1);
  assert.deepEqual(hr[0].reviews.map(r => [r.date, r.type, r.overall, r.strengths]), [['2026-09-01', 'Quarterly', undefined, 'REVNEW'], ['2026-03-01', 'Annual', 4.5, 'REVOLD']]);
  assert.equal(hr[0].reviews[0].privateManagerNotes, 'PRIVNOTE'); assert.equal(hr[0].reviews[0].areasToImprove, 'Typed [number left out] here'); assert.equal(hr[0].reviews[1].ratings[0].score, 4);
  assert.deepEqual(hr[0].incidents, [{ date: '2026-05-05', severity: 'Serious', title: 'INCTITLE', whatHappened: 'INCDESC', shownToEmployee: true, actionTaken: 'Coached', shownOn: '2026-05-06' }]);
  for (const bad of ['BRIREV', ...NEVER]) assert.ok(!JSON.stringify(hr).includes(bad), bad);
  assert.deepEqual((await tool('staff_details', { name: 'Nora', reviews: true })).staff[0].incidents, []);
  const sdt = (await call('tools/list', {})).tools.find(t => t.name === 'staff_details'); assert.equal(sdt.annotations.readOnlyHint, true); assert.match(sdt.description, /emails/); assert.match(sdt.description, /incident write-ups/);
  // a copy written by the earlier page says these are missing, not empty
  const oldBody = { v: 1, app: 'staff-hub', staff: [{ id: 's_sam', name: 'Sam Lee', first: 'Sam', status: 'current', notes: [] }], at: '' };
  db.set('hubRpt/digest', Object.assign({ kid: 'k1', at: 1 }, await L.sealTo(kp.pub, gzipSync(Buffer.from(JSON.stringify(oldBody))), 'hubRpt:digest')));
  const od = await tool('staff_details', { name: 'Sam', reviews: true }); assert.match(od.note, /Reload Staff Hub/); assert.equal(od.staff[0].reviews, undefined);
  // too big for the rules' limit: the newest entries, still written
  const small = hctx.S.reviews; const rnd = () => Buffer.from(webcrypto.getRandomValues(new Uint8Array(2900))).toString('base64');
  hctx.S.reviews = small.concat(Array.from({ length: 300 }, (_, i) => ({ staffId: 'p1', date: '2020-01-01', type: 'adhoc', ratings: [], strengths: rnd(), growth: rnd(), created: i })));
  await hctx.run(); assert.ok(fdb.get('hubRpt/digest').ct.length <= 1000000); db.set('hubRpt/digest', fdb.get('hubRpt/digest'));
  const big = await tool('staff_details', { name: 'Sam', reviews: true }); assert.match(big.note, /newest \d+ notes/); assert.equal(big.staff[0].reviews[0].strengths, 'REVNEW');
  hctx.S.reviews = small; hctx.HUBC.sig = ''; await hctx.run(); db.set('hubRpt/digest', fdb.get('hubRpt/digest'));
  ok('staff_details: reviews and incident write-ups only with reviews: true for one named person; an older or oversized copy says so');
  assert.match((await tool('staff_add_note', { name: 'nobody', text: 'x' })).error, /No one/);
  const an = await tool('staff_add_note', { name: 'Sam', text: 'Asked for more lab hours', category: 'general', followUp: true });
  assert.equal(an.status, 'sent'); assert.equal(an.person, 'Sam Lee');
  assert.equal((await tool('staff_details', { name: 'Sam Lee' })).notesWaitingForStaffHub[0].text, 'Asked for more lab hours');
  fdb.set('hubReq/' + an.request, db.get('hubReq/' + an.request));
  hctx.HUBC.sig = ''; await hctx.run();
  const added = hctx.S.notes.find(n => n.connectReq === an.request);
  assert.equal(added.text, 'Asked for more lab hours'); assert.equal(added.staffId, 'p1'); assert.equal(added.via, 'claude'); assert.equal(added.followUp, true);
  assert.equal(hctx.S.notes.length, 2); assert.equal(hctx.S.notes[0].text, 'Stayed late for the emergency'); assert.ok(!fdb.has('hubReq/' + an.request));
  fdb.set('hubReq/' + an.request, db.get('hubReq/' + an.request)); hctx.HUBC.sig = ''; await hctx.run(); assert.equal(hctx.S.notes.length, 2); // (never twice)
  db.set('hubRpt/digest', fdb.get('hubRpt/digest')); db.delete('hubReq/' + an.request);
  const sd2 = await tool('staff_details', { name: 'Sam' }); assert.equal(sd2.staff[0].notes.find(n => n.text === 'Asked for more lab hours').addedByClaude, true); assert.equal(sd2.staff[0].notesTotal, 2); assert.equal(sd2.notesWaitingForStaffHub, undefined);
  ok('staff_add_note: sealed to Staff Hub, added there as a new note once, then shows in staff_details');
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
    assert.match((await tool('ar_activity_detail')).error, /older summary/);
  } finally { Date.now = realNow; }
  ok('NLO A/R: trends over time, account step history (no notes) and staff activity');
}
{ // NLO A/R v3: each logged step with its account and note
  const arCore = fs.readFileSync(repo + 'nlo-ar-src/src/core.js', 'utf8');
  const actx = vm.createContext({ crypto: webcrypto, btoa, atob, TextEncoder, TextDecoder, Uint8Array, JSON, String, Response, Blob, CompressionStream, DecompressionStream });
  vm.runInContext('const TE = new TextEncoder(), TD = new TextDecoder();\n' + arCore.slice(arCore.indexOf('function b64(buf)'), arCore.indexOf('function recoveryCodeNorm')) + '\nthis.Crypto = Crypto; this.gzip = gzip;', actx);
  const t = todayIn('America/New_York', Date.now() + 120000), back = n => new Date(new Date(t + 'T12:00:00Z').getTime() - n * 86400000).toISOString().slice(0, 10);
  const st = (on, who, type, patient, note, x) => Object.assign({ at: on + 'T15:05:00.000Z', on, who, what: type === 'call' ? 'Left a voicemail' : type === 'resolved' ? 'Resolved — paid' : 'Note', type, patient, rp: patient, kind: 'patient', record: 'past due' }, note ? { note } : {}, x || {});
  const body = { v: 3, app: 'nlo-ar', asOf: back(2), today: t, logDays: 90, accounts: [{ patient: 'Maria G.', rp: 'Carlos L.', kind: 'patient', pastDue: 600, steps: 1,
      history: [{ on: back(1), what: 'Left a voicemail', who: 'Sarah', note: 'Dad says Friday' }] }],
    log: [st(t, 'Sarah', 'resolved', 'Jane D.', 'Paid in full at the desk', { outcome: 'Paid', amount: 420 }), st(back(1), 'Sarah', 'call', 'Maria G.', 'Dad says Friday'),
      st(back(3), 'Dr. A', 'note', 'Tom N.', 'Waive the late fee'), st(back(5), 'Sarah', 'call', 'Ann L.'), st(back(20), 'Sarah', 'call', 'Old A.', 'old')], at: new Date().toISOString() };
  const box = await actx.Crypto.sealTo(kp.pub, await actx.gzip(TE.encode(JSON.stringify(body))), 'arRpt:digest');
  db.set('arRpt/digest', { kid: 'k1', epk: box.epk, iv: box.iv, ct: box.ct, asOf: body.asOf, at: Date.now() });
  const realNow = Date.now; Date.now = () => realNow() + 240000;
  try {
    const d = await tool('ar_activity_detail');
    assert.equal(d.from, back(6)); assert.equal(d.to, t); assert.equal(d.count, 4); assert.deepEqual(d.steps.map(x => x.patient), ['Jane D.', 'Maria G.', 'Tom N.', 'Ann L.']);
    assert.equal(d.steps[0].note, 'Paid in full at the desk'); assert.equal(d.steps[0].amount, 420); assert.equal(d.steps[0].outcome, 'Paid'); assert.equal(d.steps[0].time, '10:05 AM'); assert.equal(d.steps[3].note, undefined);
    assert.deepEqual(d.people.find(p => p.who === 'Sarah'), { who: 'Sarah', steps: 3, accounts: 3, withNote: 2 });
    const s1 = await tool('ar_activity_detail', { who: 'sarah', withNote: true }); assert.deepEqual(s1.steps.map(x => x.patient), ['Jane D.', 'Maria G.']);
    assert.equal((await tool('ar_activity_detail', { q: 'tom', type: 'note' })).steps[0].note, 'Waive the late fee');
    assert.equal((await tool('ar_activity_detail', { from: back(30) })).count, 5);
    assert.match((await tool('ar_activity_detail', { from: t, to: back(3) })).error, /after/); assert.match((await tool('ar_activity_detail', { from: '12/1' })).error, /YYYY-MM-DD/);
    assert.equal((await tool('ar_account_history', { q: 'maria' })).accounts[0].history[0].note, 'Dad says Friday');
    const tl = (await call('tools/list', {})).tools.find(x => x.name === 'ar_activity_detail'); assert.equal(tl.annotations.readOnlyHint, true);
  } finally { Date.now = realNow; }
  ok('NLO A/R: each logged step with its account (first name and last initial) and note, by date, person, account and kind; read only');
}
{ // NLO Time Off: the page's own copy (rpt.js, run here) sealed to NLO Connect's key, read by the Time Off and benefits tools
  assert.match((await tool('timeoff_balances')).error, /has not shared its copy yet/);
  const { createRequire } = await import('node:module'); const req = createRequire(import.meta.url);
  const { load } = req(repo + 'nlo-timeoff-src/test/load.js');
  const A = load(['core.js', 'policy.js', 'rpt.js'], `
const S = { inApp: true, gotHR: true, gotReqs: true, gotRoster: true, hrRecs: new Map(), reqs: new Map(), perks: new Map(), roster: [] };
let B = null; const FB = {};
function isHR() { return true; }
function staff(sid) { return S.roster.find(r => r.sid === sid); }
function staffName(sid, fb) { const r = staff(sid); return r ? (r.role === 'owner' ? 'Dr. A' : r.name) : (fb || sid || ''); }
function allReqs() { return Array.from(S.reqs.values()); }
function allPerks() { return Array.from(S.perks.values()); }
function busyNow() { return false; }`);
  const St = A.S, td = A.todayISO(), y = Number(td.slice(0, 4));
  St.pol = A.policyOf({}); St.closed = A.makeClosed([]); St.scrubs = A.scrubsOf({}); St.blackouts = A.blackoutsOf({});
  St.roster = [{ sid: 'a1', name: 'Ann Example', active: true }, { sid: 'b2', name: 'Bea Sample', active: true }, { sid: 'c3', name: 'Cal Gone', active: false }, { sid: 'own', name: 'Dr. Owner', role: 'owner', active: true }];
  St.hrRecs.set('a1', { sid: 'a1', hire: (y - 1) + '-09-02', type: 'FT', notes: 'PRIVATE', open: { asOf: y + '-10-09', vac: 28.3, sick: 11.8, note: 'from the old app' }, ben: { celebrate: true } });
  St.hrRecs.set('b2', { sid: 'b2', hire: (y - 4) + '-04-18', type: 'FT', ben: { k401: true } });
  St.hrRecs.set('c3', { sid: 'c3', hire: (y - 3) + '-01-10', left: (y - 1) + '-06-30', type: 'FT' });
  St.reqs.set('r1', { id: 'r1', sid: 'a1', type: 'vac', start: y + '-11-09', end: y + '-11-11', part: 'full', paid: true, status: 'approved', note: 'SECRET', events: [{ a: 'ask', by: 'a1', at: Date.parse(y + '-10-01T14:00:00Z') }], decision: { s: 'approved', by: 'own', at: Date.parse(y + '-10-02T14:00:00Z') } });
  St.reqs.set('r2', { id: 'r2', sid: 'b2', type: 'medical', start: y + '-06-03', end: y + '-06-03', part: 'full', paid: true, status: 'approved', events: [] });
  St.reqs.set('r3', { id: 'r3', sid: 'b2', type: 'vac', start: (y + 1) + '-03-01', end: (y + 1) + '-03-01', part: 'full', paid: true, status: 'pending', events: [] });
  St.perks.set('p1', { id: 'p1', sid: 'a1', kind: 'scrubs', year: y, pairs: 2, status: 'approved', reason: 'SECRET', items: [{ color: 'navy', piece: 'set', size: 'M' }, { color: 'teal', piece: 'top', size: 'M' }], events: [] });
  const body = A.toRptBody(); assert.ok(body && body.people.length === 3);
  const box = await A.Crypto.sealTo(kp.pub, await A.toRptGzip(TE.encode(JSON.stringify(body))), 'toRpt:digest');
  db.set('toRpt/digest', { kid: 'k9', epk: box.epk, iv: box.iv, ct: box.ct, asOf: body.asOf, at: Date.now() });
  assert.match((await tool('timeoff_policy')).error, /older NLO Connect key/);
  db.set('toRpt/digest', { kid: 'k1', epk: box.epk, iv: box.iv, ct: box.ct, asOf: body.asOf, at: Date.now() });
  const realNow = Date.now; Date.now = () => realNow() + 120000; // past the one-minute cache
  try {
    const bal = await tool('timeoff_balances');
    assert.equal(bal.asOf, td); assert.equal(bal.count, 2); assert.ok(!bal.people.some(p => p.name === 'Cal Gone'));
    const ann = bal.people.find(p => p.name === 'Ann Example');
    assert.deepEqual(ann.opening, { asOf: y + '-10-09', vacation: 28.3, sick: 11.8, note: 'from the old app' });
    const L = A.ledger(St.hrRecs.get('a1'), [St.reqs.get('r1')], St.pol, St.closed, td);
    assert.equal(ann.balances.vacation, L.vac); assert.equal(ann.statement, undefined);
    assert.equal((await tool('timeoff_balances', { includeLeft: true })).count, 3);
    assert.match((await tool('timeoff_balances', { name: 'zed' })).error, /Nobody/);
    const stt = await tool('timeoff_statement', { name: 'ann' });
    assert.equal(stt.name, 'Ann Example'); assert.equal(stt.statement[0].what, 'opening balance');
    assert.ok(stt.statement.some(e => e.request === 'r1'));
    assert.match((await tool('timeoff_statement', { name: 'a' })).error, /More than one/);
    const rq = await tool('timeoff_requests');
    assert.deepEqual(rq.requests.map(r => r.id), ['r3', 'r1', 'r2']);
    const r1 = rq.requests.find(r => r.id === 'r1'); assert.equal(r1.hours, 25.5); assert.equal(r1.decided.by, 'Dr. A'); assert.equal(r1.asked, y + '-10-01');
    assert.equal((await tool('timeoff_requests', { kind: 'medical' })).requests[0].comesFrom, 'sick leave');
    assert.equal((await tool('timeoff_requests', { status: 'pending' })).count, 1);
    assert.equal((await tool('timeoff_requests', { from: y + '-11-01', to: y + '-11-30' })).count, 1);
    const pol = await tool('timeoff_policy');
    assert.equal(pol.policy.tiers[1].name, 'Silver'); assert.equal(pol.policy.comesFrom.find(x => x.kind === 'Medical appointment').from, 'sick leave');
    const ben = await tool('staff_benefits', { name: 'ann' });
    assert.equal(ben.people[0].benefits.celebratePrimaryCare.enrolled, true); assert.equal(ben.people[0].benefits.scrubs.usedThisYear, 2);
    assert.equal((await tool('staff_benefits', { name: 'bea' })).people[0].benefits.k401.enrolled, true);
    assert.ok(!JSON.stringify([bal, stt, rq, pol, ben]).includes('SECRET') && !JSON.stringify(bal).includes('PRIVATE'));
    const tl = (await call('tools/list', {})).tools.filter(x => /^timeoff_|^staff_benefits$/.test(x.name));
    assert.equal(tl.length, 5); assert.ok(tl.every(x => x.annotations && x.annotations.readOnlyHint === true));
  } finally { Date.now = realNow; }
  ok('NLO Time Off: the page\'s own sealed copy opens; balances, statement, requests (no notes), policy and staff benefits; read only');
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
{ // NLO Inventory: the cart, the order email and "It's ordered", checked against the Inventory app's own code (run here as the page runs it)
  const invSrc = repo + 'nlo-inventory-src/src/';
  const appCode = ['core.js', 'units.js', 'money.js', 'who.js', 'ops.js', 'marislist.js', 'cart.js'].map(f => fs.readFileSync(invSrc + f, 'utf8')).join('\n;\n');
  const runApp = (st) => {
    const ctx = vm.createContext({ console, navigator: { userAgent: '' }, window: {}, document: { querySelector() { return null; }, querySelectorAll() { return []; }, addEventListener() { } }, localStorage: { getItem() { return null; }, setItem() { } }, setTimeout, clearTimeout, Intl, Date, Math, JSON, structuredClone });
    vm.runInContext(appCode + '\nfunction vendorByName(n) { if (!n) return null; return S.D.vendors.find(v => v.name === n) || S.D.vendors.find(v => vendorNamesSimilar(v.name, n)) || null; }\nfunction itemById(id) { return S.D.items.find(i => i.id === id) || null; }\nthis.A = { S, setB: b => { B = b; } };', ctx);
    const A = ctx.A, alerts = [];
    A.S.D.vendors = st.vendors; A.S.D.items = st.items; A.S.D.cart = st.lines; A.S.D.cartOk = st.ok; A.S.ml.info = st.ml;
    A.setB({ me: { staffId: 'own', role: 'owner', name: 'Amir Akhavan' }, isOwner: () => true, alert: e => alerts.push(...e), patchItems: async () => { },
      cart: async fn => { const list = structuredClone(st.lines).map(x => ctx.withLineId(x)), ok = structuredClone(st.ok), also = {}; const next = fn(list, ok, also); if (next === undefined) return;
        const live = new Set(next.map(c => c.lineId)); Object.keys(ok).forEach(k => { if (!live.has(k)) delete ok[k]; }); st.lines = JSON.parse(JSON.stringify(next)); st.ok = ok; st.orders = also.orders || []; A.S.D.cart = st.lines; A.S.D.cartOk = st.ok; } });
    return { ctx, st, alerts };
  };
  const ISO = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/g;
  const norm = (lines, ok) => { const ls = structuredClone(lines).sort((a, b) => (a.itemId + a.qty).localeCompare(b.itemId + b.qty)), map = {}; ls.forEach((c, i) => { map[c.lineId] = 'L' + i; c.lineId = 'L' + i; });
    const o = {}; Object.keys(ok || {}).forEach(k => { o[map[k] || k] = ok[k]; }); return JSON.parse(JSON.stringify({ lines: ls, ok: o }).replace(ISO, 'T')); };
  const normOrder = o => { const x = JSON.parse(JSON.stringify(o).replace(ISO, 'T')); delete x.id; delete x.up; delete x.upBy; delete x.dateOrdered; return x; };

  const items = [{ id: 'g1', name: 'Nitrile gloves M', unit: 'box', buyUnit: 'case', perBuy: 10, qty: 3, min: 10, sources: [{ vendor: 'Patterson Dental', sku: '123-4567', price: 8.5 }, { vendor: 'Henry Schein', sku: 'HS-9', price: 9 }] },
    { id: 'b1', name: 'Bite wings', unit: 'pack', sku: 'BW1', price: 12.25, src: 'https://www.pattersondental.com/item/x', qty: 1, min: 2 }];
  const vendors = [{ id: 'v1', name: 'Patterson Dental', acct: '020-001454', rep: 'Shannon Becker', repEmail: 'shannon@example.com', email: 'orders@example.com' }, { id: 'v2', name: 'Henry Schein', email: 'hs@example.com' }];
  const ml = { vendors: [{ id: 'm1', name: 'Patterson', say: true }, { id: 'm2', name: 'Henry Schein' }] };
  const kimLine = { lineId: 'c-old1', itemId: 'b1', name: 'Bite wings', sku: 'BW1', vendor: 'Patterson Dental', price: 12.25, unit: 'pack', qty: 2, addedBy: 'Kim R.', addedById: 's2', addedAt: '2026-12-13T15:00:00.000Z' };
  items.forEach(i => db.set('invItems/' + i.id, structuredClone(i))); vendors.forEach(v => db.set('invVendors/' + v.id, structuredClone(v)));
  db.set('invMl/info', structuredClone(ml)); db.set('invState/settings', { alertsOn: true }); db.set('invState/rev', { n: 41 });
  db.set('invState/cart', { lines: [structuredClone(kimLine)], ok: {} });
  db.set('roster/own', { name: 'Amir Akhavan', active: true, role: 'owner' });
  const app = runApp({ lines: [structuredClone(kimLine)], ok: {}, items: structuredClone(items), vendors: structuredClone(vendors), ml: structuredClone(ml) });

  assert.match((await call('tools/call', { name: 'cart_add', arguments: { item: 'g1', qty: 2, confirmed: true } })).content[0].text, /old database/); // (not moved over yet)
  db.set('invMeta/moved', { at: 1, from: 'nlo-inventory' });
  assert.match((await tool('cart_add', { item: 'g1', qty: 2, confirmed: false })).error, /confirm/);
  assert.equal(db.get('invState/cart').lines.length, 1);
  const a1 = await tool('cart_add', { item: 'g1', qty: 2, confirmed: true });
  assert.match(a1.done, /Put 2 cases of Nitrile gloves M in the cart, from Patterson Dental/); assert.equal(a1.line.price, 85); assert.equal(a1.line.okByDrA, true);
  await app.ctx.cartAdd(app.ctx.itemById('g1'), 2);
  assert.deepEqual(norm(db.get('invState/cart').lines, db.get('invState/cart').ok), norm(app.st.lines, app.st.ok));
  const a2 = await tool('cart_add', { item: 'g1', qty: 1, confirmed: true }); assert.match(a2.done, /now 3 cases/);
  await app.ctx.cartAdd(app.ctx.itemById('g1'), 1);
  assert.deepEqual(norm(db.get('invState/cart').lines, db.get('invState/cart').ok), norm(app.st.lines, app.st.ok));
  assert.equal(db.get('invState/rev').n, 43); assert.equal(db.get('invState/cart').upBy, 'own'); assert.ok(db.get('invState/cart').up);
  // the app itself sees Dr. A's OK on Claude's line, and none on Kim's
  { const c = db.get('invState/cart'); assert.ok(app.ctx.okOf(c.lines.find(x => x.itemId === 'g1'), c.ok)); assert.equal(app.ctx.okOf(c.lines.find(x => x.itemId === 'b1'), c.ok), null); }
  assert.match((await tool('cart_add', { item: 'g1', qty: 1, vendor: 'Henry Schein', confirmed: true })).error, /already in the cart from Patterson/);
  assert.match((await tool('cart_add', { item: 'g1', qty: 1, vendor: 'Ormco', confirmed: true })).error, /not set up with that vendor/);
  assert.match((await tool('cart_add', { item: 'nope', qty: 1, confirmed: true })).error, /No supply/);
  ok('cart_add: only with confirmed, as Dr. A (his OK on), the same lines and OKs the app\'s own Add to cart makes');

  const sr = (await tool('inventory_search', { q: 'nitrile' })).items; assert.equal(sr.length, 1); assert.equal(sr[0].id, 'g1'); assert.equal(sr[0].inCart, 3); assert.equal(sr[0].boughtIn, 'case of 10 boxes'); assert.equal(sr[0].sources[1].pricePerBuyUnit, 90);
  assert.equal((await tool('inventory_search', { q: 'HS-9' })).items[0].id, 'g1');
  const ct = await tool('inventory_cart'); assert.equal(ct.vendors.length, 1); assert.equal(ct.vendors[0].orderEmail, 'shannon@example.com'); assert.equal(ct.vendors[0].total, 279.5);
  assert.deepEqual(ct.vendors[0].lines.map(l => [l.name, l.okByDrA]).sort(), [['Bite wings', false], ['Nitrile gloves M', true]]);
  const em = await tool('order_email', { vendor: 'patterson' });
  assert.equal(em.to, 'shannon@example.com'); assert.equal(em.subject, 'Order — Next Level Orthodontics (acct 020-001454)'); assert.equal(em.total, 279.5);
  app.st.lines = structuredClone(db.get('invState/cart').lines); app.st.ok = structuredClone(db.get('invState/cart').ok); app.ctx.A.S.D.cart = app.st.lines; app.ctx.A.S.D.cartOk = app.st.ok;
  const appText = app.ctx.orderText('Patterson Dental', app.st.lines.filter(c => c.vendor === 'Patterson Dental'), { owner: true, name: 'Amir Akhavan' });
  assert.equal(em.body, appText);
  assert.match(em.body, /^Hello Shannon,/); assert.match(em.body, /Mari’s List pricing/); assert.match(em.body, /Dr\. Amir Akhavan, Next Level Orthodontics$/);
  const appLinks = app.ctx.placeLinks('Patterson Dental', app.st.lines, { owner: true, name: 'Amir Akhavan' }); assert.ok(appLinks.mailto.startsWith('mailto:shannon@example.com?subject=' + encodeURIComponent(em.subject) + '&body=' + encodeURIComponent(em.body)));
  const em1 = await tool('order_email', { vendor: 'Patterson Dental', lines: [em.lines.find(l => l.name === 'Bite wings').lineId] }); assert.equal(em1.lines.length, 1); assert.equal(em1.total, 24.5);
  assert.match((await tool('order_email', { vendor: 'Ormco' })).error, /No cart lines/);
  ok('order_email: word for word the email the app\'s Email button writes (to, subject, body, Mari\'s List line, signed Dr. Amir Akhavan), and sends nothing');

  const before = structuredClone(db.get('invState/cart'));
  const snapArgs = em.lines.map(l => ({ lineId: l.lineId, qty: l.name === 'Bite wings' ? 1 : l.qty }));
  assert.match((await tool('mark_ordered', { vendor: 'Patterson Dental', lines: snapArgs, confirmed: false })).error, /confirmed/);
  assert.match((await tool('mark_ordered', { vendor: 'Patterson Dental', lines: [{ lineId: snapArgs[0].lineId, qty: 99 }], confirmed: true })).error, /in the cart now/);
  const realCommit = store.commit; store.commit = async () => { const e = new Error('firestore 400'); e.status = 400; throw e; };
  assert.match((await tool('mark_ordered', { vendor: 'Patterson Dental', lines: snapArgs, confirmed: true })).error, /changed the cart a moment ago/); store.commit = realCommit;
  assert.deepEqual(db.get('invState/cart'), before);
  const mo = await tool('mark_ordered', { vendor: 'Patterson Dental', lines: snapArgs, orderNumber: ' PO-77 ', confirmed: true });
  assert.equal(mo.status, 'open'); assert.equal(mo.total, 267.25); assert.equal(mo.leftInCart, 1); assert.match(mo.done, /Marked ordered from Patterson Dental by email: 1 pack Bite wings; 3 cases Nitrile gloves M/);
  const order = db.get('invOrders/' + mo.order); assert.equal(order.dateOrdered, today); assert.equal(order.orderedBy, 'Dr. A'); assert.equal(order.orderedById, 'own'); assert.equal(order.method, 'email'); assert.equal(order.orderNumber, 'PO-77');
  // the app's own placeOrder with the same lines makes the same order, leaves the same cart and sends the same alert
  const snap = app.ctx.placeSnap(app.st.lines).map(x => { const y = Object.assign({}, x); if (y.itemId === 'b1') { y.qty = 1; y.okd = app.ctx.okOf(y, app.st.ok); } return y; });
  const appOrder = await app.ctx.placeOrder('Patterson Dental', snap, { method: 'email', orderNumber: ' PO-77 ' });
  assert.deepEqual(normOrder(order), normOrder(JSON.parse(JSON.stringify(appOrder))));
  assert.deepEqual(norm(db.get('invState/cart').lines, db.get('invState/cart').ok), norm(app.st.lines, app.st.ok));
  const al = [...db].filter(([k]) => k.startsWith('invAlerts/')).map(([, v]) => v); assert.equal(al.length, 1);
  const x1 = Object.assign({}, al[0]), x2 = JSON.parse(JSON.stringify(app.alerts.find(e => e.t === 'ordered'))); [x1, x2].forEach(x => { delete x.at; delete x.id; delete x.up; delete x.upBy; delete x.ordered; }); assert.deepEqual(x1, x2);
  assert.equal(db.get('invItems/g1').lastOrderedVendorId, 'Patterson Dental'); assert.equal(db.get('invItems/g1').name, 'Nitrile gloves M'); assert.equal(db.get('invItems/g1').qty, 3); // (stock untouched)
  assert.equal(db.get('invState/rev').n, 44);
  assert.equal((await tool('inventory_orders')).orders.find(o => o.id === mo.order).orderNumber, 'PO-77');
  ok('mark_ordered: only with confirmed; the same order, cart and alert as the app\'s "It\'s ordered", in one step (nothing changes if the cart moved meanwhile)');

  const un = await tool('undo_change', { request: mo.request, confirmed: true }); assert.equal(un.status, 'done'); assert.match(un.note, /not taken back/);
  assert.equal(db.get('invOrders/' + mo.order).status, 'voided'); assert.equal(db.get('invOrders/' + mo.order).trail.at(-1).t, 'voided');
  const back = db.get('invState/cart').lines; assert.equal(back.length, 2); assert.equal(back.find(c => c.itemId === 'b1').qty, 2); assert.equal(back.find(c => c.itemId === 'g1').qty, 3);
  assert.match((await tool('undo_change', { request: mo.request, confirmed: true })).error, /changed since/);
  ok('undo_change on an order: the order is voided and its lines are back in the cart (once)');

  const c1 = await tool('cart_change', { item: 'g1', qty: 0, confirmed: true }); assert.match(c1.done, /Took Nitrile gloves M out/);
  assert.ok(!db.get('invState/cart').lines.some(c => c.itemId === 'g1'));
  const lg = db.get('invLog/m' + new Date().toISOString().slice(0, 7) + '~own'); assert.equal(Object.values(lg.e)[0].action, 'removed'); assert.equal(Object.values(lg.e)[0].byId, 'own');
  const u1 = await tool('undo_change', { request: c1.request, confirmed: true }); assert.equal(u1.status, 'done'); assert.equal(db.get('invState/cart').lines.find(c => c.itemId === 'g1').qty, 3);
  const c2 = await tool('cart_change', { item: 'b1', qty: 5, confirmed: true }); assert.equal(c2.line.okByDrA, true); assert.equal(db.get('invState/cart').lines.find(c => c.itemId === 'b1').trail.at(-1).t, 'qty');
  const c3 = await tool('cart_change', { item: 'b1', qty: 6, confirmed: true });
  assert.match((await tool('undo_change', { request: c2.request, confirmed: true })).error, /changed again/);
  assert.equal((await tool('undo_change', { request: c3.request, confirmed: true })).status, 'done'); assert.equal(db.get('invState/cart').lines.find(c => c.itemId === 'b1').qty, 5);
  const a3 = await tool('cart_add', { item: 'b1', qty: 1, confirmed: true }); await tool('undo_change', { request: a3.request, confirmed: true }); assert.equal(db.get('invState/cart').lines.find(c => c.itemId === 'b1').qty, 5);
  assert.match((await tool('cart_change', { item: 'zzz', qty: 1, confirmed: true })).error, /not in the cart/);
  const rc = await tool('recent_changes', { limit: 30 }); assert.ok(rc.changes.some(x => x.app === 'NLO Inventory' && /Marked ordered/.test(x.change)));
  assert.equal((await tool('change_status', { request: mo.request })).app, 'NLO Inventory');
  ok('cart_change: set or take out a line (the log keeps who took it out); undo puts it back, and leaves it alone if it changed again');

  { // mark_received: the app's own Receive (receiveOrder) with the same numbers gives the same order, stock, log, backorder and alert
    const ord = { id: 'order-r1', vendor: 'Patterson Dental', status: 'open', dateOrdered: '2026-12-01', orderedAt: '2026-12-01T21:38:58.343Z', orderedBy: 'Dr. A', orderedById: 'own', method: 'text',
      items: [{ itemId: 'g1', name: 'Nitrile gloves M', sku: '123-4567', qty: 3, unit: 'case', per: 10, countUnit: 'box', price: 85, lineTotal: 255 }, { itemId: 'b1', name: 'Bite wings', sku: 'BW1', qty: 2, unit: 'pack', price: 12.25, lineTotal: 24.5 }],
      trail: [{ t: 'ordered', by: 'Dr. A', byId: 'own', at: '2026-12-01T21:38:58.343Z', how: 'text' }] };
    db.set('invOrders/order-r1', structuredClone(ord)); db.set('invItems/g1', Object.assign(db.get('invItems/g1'), { qty: 3 })); db.set('invItems/b1', Object.assign(db.get('invItems/b1'), { qty: 1 }));
    const io = (await tool('inventory_orders')).orders.find(o => o.id === 'order-r1');
    assert.deepEqual(io.lines.map(l => [l.line, l.qty, l.unit, l.addsToStock, l.priceEach, l.onHandNow]), [[1, 3, 'case', '30 boxes', 85, 3], [2, 2, 'pack', undefined, 12.25, 1]]);
    assert.match((await tool('mark_received', { order: 'order-r1', confirmed: false })).error, /confirm/);
    assert.match((await tool('mark_received', { order: 'order-r1', lines: [{ line: 3, qty: 1 }], confirmed: true })).error, /2 line/);
    assert.match((await tool('mark_received', { order: 'nope', confirmed: true })).error, /No order/);
    const rev0 = db.get('invState/rev').n, beforeItems = structuredClone([db.get('invItems/g1'), db.get('invItems/b1')]);
    const realCommit = store.commit; store.commit = async () => { const e = new Error('firestore 400'); e.status = 400; throw e; };
    assert.match((await tool('mark_received', { order: 'order-r1', confirmed: true })).error, /changed a moment ago/); store.commit = realCommit;
    assert.equal(db.get('invOrders/order-r1').status, 'open'); assert.deepEqual([db.get('invItems/g1'), db.get('invItems/b1')], beforeItems);
    const mr = await tool('mark_received', { order: 'order-r1', lines: [{ line: 2, qty: 1 }], shipping: 9.5, tax: 2, invoiceNumber: 'INV-1', confirmed: true });
    assert.equal(mr.status, 'received'); assert.equal(mr.total, 278.75); assert.equal(db.get('invItems/g1').qty, 33); assert.equal(db.get('invItems/b1').qty, 2);
    assert.deepEqual(mr.stock.map(r => r.onHand).sort(), ['1 → 2', '3 → 33']); assert.deepEqual(mr.backorder.lines, ['1 pack Bite wings']);
    assert.equal(db.get('invState/rev').n, rev0 + 1);
    const got = db.get('invOrders/order-r1'); assert.equal(got.receivedBy, 'Dr. A'); assert.equal(got.receivedById, 'own'); assert.equal(got.trail.at(-1).t, 'received'); assert.ok(got.claim);
    // the app's own receiveOrder, on the same order, items and numbers
    const A = app.ctx.A; A.S.D.orders = [structuredClone(ord)]; A.S.D.items = structuredClone(items).map(i => Object.assign(i, { qty: i.id === 'g1' ? 3 : 1 })); A.S.D.log = []; let booked = null;
    vm.runInContext('function orderById(id) { return S.D.orders.find(o => o.id === id) || null; }', app.ctx);
    A.setB({ me: { staffId: 'own', role: 'owner', name: 'Amir Akhavan' }, isOwner: () => true, alert: e => app.alerts.push(...e), book: async (id, claimId, claimFn, o) => { booked = { patch: claimFn(structuredClone(ord)), o }; return { done: true }; } });
    await app.ctx.receiveOrder('order-r1', { lines: [{ qty: 3, price: 85, discount: 0 }, { qty: 1, price: 12.25, discount: 0 }], discount: 0, tax: 2, shipping: 9.5, reason: 'paid', makeBackorder: true, invoiceNumber: 'INV-1' });
    const T = x => JSON.parse(JSON.stringify(x).replace(ISO, 'T')), pick = o => { const x = T(o); ['claim', 'up', 'upBy', 'trail'].forEach(k => delete x[k]); return x; };
    const appOrder = Object.assign({}, ord, booked.patch); Object.keys(appOrder).forEach(k => { if (appOrder[k] == null) delete appOrder[k]; });
    assert.deepEqual(pick(got), pick(IC.clean(appOrder))); assert.deepEqual(T(got.trail), T(booked.patch.trail));
    assert.deepEqual(JSON.parse(JSON.stringify(booked.o.stock)), { g1: 30, b1: 1 });
    const monLog = db.get('invLog/m' + new Date().toISOString().slice(0, 7) + '~own'), mine = Object.values(monLog.e).filter(e => e.orderId === 'order-r1');
    const nl = l => T(l).map(e => { const x = Object.assign({}, e); delete x.id; delete x.byId; return x; }).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    assert.deepEqual(nl(mine), nl(booked.o.log.map(e => Object.assign({}, e)))); assert.equal(mine.length, 4);
    const bo = db.get('invOrders/' + mr.backorder.order), abo = T(booked.o.orders[0]); [bo, abo].forEach(x => { delete x.id; delete x.up; delete x.upBy; }); assert.deepEqual(T(bo), abo);
    const appG1 = booked.o.items('g1', structuredClone(A.S.D.items[0])); assert.deepEqual(T(db.get('invItems/g1').sources), T(appG1.sources)); assert.equal(db.get('invItems/g1').chkBy, 'Dr. A');
    const al = [...db].filter(([k, v]) => k.startsWith('invAlerts/') && v.t === 'received').map(([, v]) => v); assert.equal(al.length, 1);
    const x1 = Object.assign({}, al[0]), x2 = JSON.parse(JSON.stringify(app.alerts.find(e => e.t === 'received'))); [x1, x2].forEach(x => { delete x.at; delete x.up; delete x.upBy; }); assert.deepEqual(x1, x2);
    assert.match((await tool('mark_received', { order: 'order-r1', confirmed: true })).error, /already received/);
    assert.ok(!(await tool('inventory_orders')).orders.some(o => o.id === 'order-r1'));
    ok('mark_received: only with confirmed; the same order, stock, log entries, backorder, remembered price and alert as the app\'s own Receive, in one step (nothing changes if it moved meanwhile)');

    // undo: reopened as the app's "Reopen (undo the receive)", stock and dollars taken back, the backorder voided; once
    const un = await tool('undo_change', { request: mr.request, confirmed: true }); assert.equal(un.status, 'done');
    const re = db.get('invOrders/order-r1'); assert.equal(re.status, 'open'); assert.equal(re.dateReceived, undefined); assert.equal(re.items[1].qty, 2); assert.equal(re.invoiceNumber, undefined); assert.equal(re.trail.at(-1).t, 'reopened');
    assert.equal(db.get('invItems/g1').qty, 3); assert.equal(db.get('invItems/b1').qty, 1); assert.deepEqual(T(db.get('invItems/g1').sources), T(items[0].sources));
    assert.equal(db.get('invOrders/' + mr.backorder.order).status, 'voided');
    const all = Object.values(db.get('invLog/m' + new Date().toISOString().slice(0, 7) + '~own').e).filter(e => e.orderId === 'order-r1');
    assert.equal(IC.round2(all.reduce((a, e) => a + (Number(e.amount) || 0), 0)), 0); assert.equal(all.filter(e => e.type === 'receive').reduce((a, e) => a + e.delta, 0), 0);
    // the app's own planReopen gives the same reversing entries
    A.S.D.log = mine; const ap = app.ctx.planReopen(Object.assign({}, ord)); assert.equal(ap.ship, 9.5); assert.equal(ap.tax, 2); assert.equal(IC.round2(ap.rec.g1.amt), 255);
    assert.match((await tool('undo_change', { request: mr.request, confirmed: true })).error, /left alone/);
    assert.ok(db.get('invState/rev').n > rev0 + 1); assert.ok([...db].some(([k, v]) => k.startsWith('invAlerts/') && v.t === 'reopened' && v.by === 'Dr. A'));
    // "Mark received, don't count": only the status, nothing in stock or the budget
    const nc = await tool('mark_received', { order: 'order-r1', count: false, confirmed: true }); assert.equal(db.get('invOrders/order-r1').countUpdated, false);
    assert.equal(db.get('invItems/g1').qty, 3); assert.equal(nc.stock.length, 0); assert.match(nc.done, /stock not counted/);
    assert.match((await tool('mark_received', { order: 'order-r1', count: false, lines: [{ line: 1, qty: 1 }], confirmed: true })).error, /already received/);
    ok('undo_change on a receive: reopened, stock and dollars taken back, the backorder voided, once; count: false only changes the status');
  }

  const tl = (await call('tools/list', {})).tools, w = ['cart_add', 'cart_change', 'mark_ordered', 'mark_received'];
  w.forEach(nm => { const t2 = tl.find(x => x.name === nm); assert.equal(t2.annotations.readOnlyHint, false); assert.ok(t2.inputSchema.required.includes('confirmed')); });
  ['inventory_cart', 'order_email'].forEach(nm => assert.equal(tl.find(x => x.name === nm).annotations.readOnlyHint, true));
  assert.ok(!tl.some(x => /delete|remove|send/.test(x.name))); // (no tool sends an email: Claude sends it from Dr. A's Gmail on his yes)
  ok('MCP: the inventory write tools all need confirmed; reading the cart and writing the email are read only; no tool sends or deletes');
}
{ // what NLO Connect sends Firestore for those steps (the REST :commit body)
  const { firestore } = await import('../server.mjs'); let seen = null;
  const fs2 = firestore('nlo-cases', async () => 'tok', async (url, o) => { seen = { url, body: JSON.parse(o.body) }; return { status: 200, ok: true, json: async () => ({ writeResults: [{ updateTime: 'u1' }, { updateTime: 'u2' }] }) }; });
  const r = await fs2.commit([{ path: 'invState/cart', data: { lines: [], upBy: 's' }, updateTime: '2026-12-14T00:00:00.1Z', serverTime: ['up'] }, { path: 'invState/rev', data: { upBy: 's' }, mask: ['upBy'], serverTime: ['up'], inc: { n: 1 } }]);
  assert.deepEqual(r, ['u1', 'u2']); assert.match(seen.url, /documents:commit$/);
  const [w1, w2] = seen.body.writes;
  assert.equal(w1.update.name, 'projects/nlo-cases/databases/(default)/documents/invState/cart'); assert.deepEqual(w1.currentDocument, { updateTime: '2026-12-14T00:00:00.1Z' }); assert.equal(w1.updateMask, undefined);
  assert.deepEqual(w2.updateMask, { fieldPaths: ['upBy'] }); assert.deepEqual(w2.updateTransforms, [{ fieldPath: 'up', setToServerValue: 'REQUEST_TIME' }, { fieldPath: 'n', increment: { integerValue: '1' } }]);
  assert.ok(!JSON.stringify(seen.body).includes('delete'));
  ok('Firestore: one :commit, the cart only if nobody changed it since it was read, the counter moved by one, no deletes');
}
{ // Onboarding: today's training, what's behind, waiting for sign-off, done (read only; first name and last initial)
  { const r = await call('tools/call', { name: 'onboarding_today', arguments: {} }); assert.equal(r.isError, true); assert.match(r.content[0].text, /still in its old database/); }
  db.set('onbMeta/moved', { on: true });
  db.set('onbState/settings', { officeDays: [1, 2, 3, 4], pass: 80 });
  db.set('hubRoster/live', { people: { s_brandi: { name: 'Brandi Hand', role: 'Orthodontic Assistant' }, s_gwen: { name: 'Gwen Rodis' }, s_kay: { name: 'Kaylee Doty' } }, updatedAt: Date.now() });
  db.set('onbTracks/core', { id: 'core', name: 'NLO Foundations', order: 1 }); db.set('onbTracks/clinic', { id: 'clinic', name: 'Clinical Assistant', order: 2 });
  db.set('onbMods/core-welcome', { id: 'core-welcome', tracks: ['core'], title: 'Welcome to NLO', day: 1, lessons: [
    { id: 'r1', kind: 'read', title: 'Our story' }, { id: 'q1', kind: 'quiz', title: 'Quick check', pass: 80, questions: { 0: { q: 'Where?', options: ['Gainesville', 'Ocala'], answer: 0 } } }, { id: 'a1', kind: 'ack', title: 'Handbook' }] });
  db.set('onbMods/core-phones', { id: 'core-phones', tracks: ['core'], title: 'Phones', day: 2, lessons: [{ id: 'v1', kind: 'video', title: 'Answering the phone' }] });
  db.set('onbMods/clinic-steri', { id: 'clinic-steri', tracks: ['clinic'], title: 'Sterilization basics', day: 5, lessons: [
    { id: 't1', kind: 'task', title: 'Run a cycle', steps: ['Load', 'Start', 'Log'] }, { id: 's1', kind: 'skill', title: 'Wrap a tray', criteria: ['Indicator inside'] }] });
  db.set('onbMods/clinic-chair', { id: 'clinic-chair', tracks: ['clinic'], title: 'Chairside setup', day: 6, lessons: [{ id: 'c1', kind: 'read', title: 'Tray setup' }] });
  db.set('onbMods/admin-only', { id: 'admin-only', tracks: ['admin'], title: 'Front desk', day: 1, lessons: [{ id: 'x1', kind: 'read', title: 'Not hers' }] });
  const at = (ymd, h) => Date.parse(ymd + 'T' + String(h + 5).padStart(2, '0') + ':00:00Z'); // h o'clock in the office (EST)
  db.set('onbPeople/s_brandi', { plan: { tracks: { core: true, clinic: true }, start: '2026-12-07', lead: 's_gwen', status: 'active', name: 'Brandi Hand', title: 'Orthodontic Assistant' },
    progress: { 'core-welcome': { r1: { opened: 1, done: at('2026-12-07', 9) }, q1: { tries: 1, best: 60 } }, 'core-phones': { v1: { opened: 1, done: at('2026-12-14', 10) } },
      'clinic-steri': { t1: { opened: 1, checks: { 0: true, 2: true } }, s1: { opened: 1, ready: at('2026-12-10', 15) } } },
    signoffs: { 'core-welcome': {} },
    log: { a: { at: at('2026-12-07', 9), t: 'done', m: 'core-welcome', l: 'r1' }, b: { at: at('2026-12-14', 10), t: 'done', m: 'core-phones', l: 'v1' }, c: { at: at('2026-12-10', 15), t: 'ready', m: 'clinic-steri', l: 's1' } } });
  db.set('onbPeople/s_kay', { plan: { tracks: { core: true }, start: '2026-11-02', status: 'paused', name: 'Kaylee Doty' }, progress: {} });
  const t = await tool('onboarding_today', { date: '2026-12-14' });
  assert.equal(t.weekday, 'Mon'); assert.equal(t.people.length, 1);
  const b = t.people[0];
  assert.equal(b.name, 'Brandi H.'); assert.equal(b.trainer, 'Gwen R.'); assert.equal(b.trainingDay, 5); assert.equal(b.itemsDone, 2); assert.equal(b.itemsTotal, 7);
  assert.deepEqual(b.dueToday.map(m => m.module), ['Sterilization basics']);
  assert.deepEqual(b.dueToday[0].left.map(x => x.status), ['started (2 of 3 steps)', 'waiting for sign-off']);
  assert.deepEqual(b.overdue.map(m => m.module), ['Welcome to NLO']); assert.equal(b.overdue[0].target, '2026-12-07');
  assert.deepEqual(b.overdue[0].left.map(x => x.item + ': ' + x.status), ['Quick check: quiz not passed yet (best 60%)', 'Handbook: to do']);
  assert.equal(b.nextOfficeDay, '2026-12-15'); assert.deepEqual(b.dueNextOfficeDay.map(m => m.module), ['Chairside setup']);
  assert.deepEqual(b.waitingForSignOff, [{ module: 'Sterilization basics', item: 'Wrap a tray', since: '2026-12-10' }]);
  assert.deepEqual(b.doneToday, [{ module: 'Phones', item: 'Answering the phone' }]);
  assert.ok(!JSON.stringify(t).includes('Gainesville') && !JSON.stringify(t).includes('Brandi Hand') && !JSON.stringify(t).includes('Not hers')); // no quiz answers, full names or other tracks
  const fri = await tool('onboarding_today', { who: 'brandi', date: '2026-12-18' }); assert.match(fri.people[0].note, /Not an office training day/); assert.equal(fri.people[0].nextOfficeDay, '2026-12-21');
  assert.equal((await tool('onboarding_today', { who: 'kaylee' })).people[0].note, 'Plan is paused.');
  assert.match((await tool('onboarding_today', { who: 'zed' })).note, /No one/);
  assert.match((await tool('onboarding_today', { date: '12/14' })).error, /YYYY-MM-DD/);
  db.set('onbMods/core-welcome', Object.assign(db.get('onbMods/core-welcome'), {})); // (unchanged)
  const pr = await tool('onboarding_progress'); assert.equal(pr.count, 1); assert.equal(pr.people[0].waitingForSignOff, 1);
  const pb = await tool('onboarding_progress', { who: 'brandi' }); assert.equal(pb.people[0].modules.length, 4); assert.equal(pb.people[0].modules[1].status, 'done');
  assert.equal((await tool('onboarding_progress', { all: true })).count, 2);
  assert.ok(!(await call('tools/list', {})).tools.some(x => /^onboarding_/.test(x.name) && x.annotations.readOnlyHint !== true));
  ok('Onboarding: today\'s training, what is behind, waiting for sign-off and done, by first name and last initial (read only)');
}

{ // Virtual Tech on the lab PC (vt.mjs): the lab PC's sealed checks, a correction queued only with confirmed, its result, undo
  const { gzipSync } = await import('node:zlib');
  const { sealTo, openJSONFrom: openJ } = await import('../lib.mjs');
  const labKp = await newKeyPair();
  const putVt = async (key, body) => { const box = await sealTo(kp.pub, gzipSync(Buffer.from(JSON.stringify(Object.assign({ app: 'nlo-vt', v: 1, case: key }, body)))), 'vtRpt:' + key); db.set('vtRpt/' + key, { kid: 'k1', epk: box.epk, iv: box.iv, ct: box.ct, at: Date.now() }); };
  assert.match((await tool('vt_cases')).note, /not checked in/);
  db.set('vtLab/lab', { pub: labKp.pub, kid: 'vtabc', ver: 'vt 1.0', pc: 'Lab PC LAB', cases: 3, err: '', at: Date.now() - 60000 });
  const kJ = 'v' + 'a'.repeat(24), kE = 'v' + 'b'.repeat(24), kE2 = 'v' + 'c'.repeat(24);
  await putVt(kJ, { patient: 'Jarrette T.', checkedAt: '2026-12-14T16:00:00Z', filesChangedAt: '2026-12-14T15:58:00Z', checkerOk: true, checkerExit: 0, check: { ok: false, violations: [{ tooth: 'LL1', rule: 'IPR front limit 0.4', value: 0.6 }], overbite: { before: 42, after: 4.5, aim: -8.5 } } });
  await putVt(kE, { patient: 'Emmanuel R.', checkedAt: '2026-12-14T15:10:00Z', filesChangedAt: '2026-12-14T15:05:00Z', checkerOk: true, checkerExit: 0, check: { ok: true, violations: [] } });
  await putVt(kE2, { patient: 'Emma R.', checkedAt: '2026-12-13T15:10:00Z', filesChangedAt: '2026-12-13T15:05:00Z', checkerOk: true, checkerExit: 0, check: { ok: true } });
  db.set('vtRpt/v' + 'd'.repeat(24), { kid: 'k1', epk: labKp.pub, iv: 'AAAAAAAAAAAAAAAA', ct: 'AAAA', at: 1 }); // (one that doesn't open is skipped)
  const vc = await tool('vt_cases'); assert.equal(vc.lab, 'online'); assert.equal(vc.count, 3); assert.equal(vc.cases[0].patient, 'Jarrette T.');
  assert.equal(vc.cases[0].rulesOk, false); assert.equal(vc.cases[0].rulesBroken, 1); assert.equal(vc.cases[1].rulesBroken, undefined);
  const j = await tool('vt_check', { patient: 'jarrette' }); assert.equal(j.patient, 'Jarrette T.'); assert.equal(j.check.overbite.after, 4.5); assert.equal(j.headline.rulesBroken, 1);
  assert.match((await tool('vt_check', { patient: 'Em' })).error, /More than one/);
  assert.equal((await tool('vt_check', { patient: 'Emmanuel R.' })).case, kE);
  assert.match((await tool('vt_check', { patient: 'Zed' })).error, /No checked/);
  // a correction: only with confirmed, only real teeth and numbers, sealed to the lab PC's key, logged
  assert.match((await tool('vt_change', { patient: 'Jarrette', changes: [{ op: 'move', tooth: 'LL1', set: { intrude: 0.5 } }], confirmed: false })).error, /yes/);
  assert.match((await tool('vt_change', { patient: 'Jarrette', changes: [{ op: 'move', tooth: 'XX9', set: { intrude: 0.5 } }], confirmed: true })).error, /not a tooth/);
  assert.match((await tool('vt_change', { patient: 'Jarrette', changes: [{ op: 'move', tooth: 'LL1', set: { intrude: 99 } }], confirmed: true })).error, /-45 to 45/);
  assert.match((await tool('vt_change', { patient: 'Jarrette', changes: [{ op: 'move', tooth: 'LL1', set: { 'a b': 1 } }], confirmed: true })).error, /movement name/);
  const sent = await tool('vt_change', { patient: 'Jarrette T.', changes: [{ op: 'move', tooth: 'll1', set: { intrude: 0.5, torque: -2 } }, { op: 'limit-intrusion', tooth: 'LR1', mm: 3 }], confirmed: true });
  assert.equal(sent.status, 'sent'); assert.match(sent.request, /^q[0-9a-f]{32}$/);
  const q = db.get('vtq/' + sent.request); assert.equal(q.kid, 'vtabc'); assert.ok(!JSON.stringify(q).includes('Jarrette'));
  const qb = await openJ(await importPrivJwk(labKp.priv), q, 'vtq:' + sent.request);
  assert.deepEqual(qb.ops, [{ op: 'move', tooth: 'LL1', set: { intrude: 0.5, torque: -2 } }, { op: 'limit-intrusion', tooth: 'LR1', mm: 3 }]); assert.equal(qb.case, kJ); assert.equal(qb.id, sent.request);
  await assert.rejects(openJ(await importPrivJwk(labKp.priv), q, 'vtq:qother'));
  assert.match((await tool('vt_change_status', { request: sent.request })).status, /waiting for the lab PC/);
  assert.match((await tool('undo_change', { request: sent.request, confirmed: true })).error, /not run/);
  // the lab PC answers (as nlo-vt-bridge.py does): first step done, second failed
  const res = { id: sent.request, case: kJ, patient: 'Jarrette T.', ok: false, steps: [{ op: qb.ops[0], ok: true, exit: 0, out: 'Saved LL1.' }, { op: qb.ops[1], ok: false, exit: 2, out: 'LR1 has no intrusion' }], notRun: 0, after: { checkerOk: true, check: { ok: true, violations: [] } }, at: '2026-12-14T16:10:00Z' };
  const rb = await sealTo(kp.pub, gzipSync(Buffer.from(JSON.stringify(res))), 'vtr:' + sent.request); db.set('vtr/' + sent.request, Object.assign({ kid: 'k1' }, rb)); db.delete('vtq/' + sent.request);
  const st = await tool('vt_change_status', { request: sent.request }); assert.equal(st.status, 'not done'); assert.equal(st.steps.length, 2); assert.equal(st.planNow.rulesOk, true);
  const rc = (await tool('recent_changes')).changes.find(x => x.request === sent.request); assert.equal(rc.app, 'Virtual Tech'); assert.equal(rc.patient, 'Jarrette T.');
  // undo: one undo per step that went in, only with confirmed
  assert.match((await tool('undo_change', { request: sent.request })).error || (await call('tools/call', { name: 'undo_change', arguments: { request: sent.request } })).content[0].text, /confirm|required|invalid/i);
  const un = await tool('undo_change', { request: sent.request, confirmed: true }); assert.equal(un.status, 'sent'); assert.equal(un.undoes, sent.request);
  const ub = await openJ(await importPrivJwk(labKp.priv), db.get('vtq/' + un.request), 'vtq:' + un.request); assert.deepEqual(ub.ops, [{ op: 'undo' }]);
  assert.match((await tool('undo_change', { request: un.request, confirmed: true })).error, /already an undo|not run/);
  // one verdict per case: never clean without per-tooth numbers; the second eye's verdict when the lab PC sent one
  assert.equal(j.verdict, 'not checked'); assert.match(j.verdictWhy, /per-tooth/);
  const kS = 'v' + 'e'.repeat(24), kN = 'v' + 'f'.repeat(24), kO = 'v' + '9'.repeat(24);
  const teeth = { lower: { 19: { total: { mesial: 1.4 } } } };
  await putVt(kS, { patient: 'Sam V.', checkedAt: '2026-12-16T13:30:00Z', filesChangedAt: '2026-12-16T13:29:00Z', checkerOk: true, checkerExit: 0, check: { findings: [], teeth },
    secondEye: { verdict: 'problems', why: 'not realistic', notChecked: ['U1-SN / IMPA low end'], findings: [{ level: 'break', rule: 'Class II / anchorage', text: 'Lower left back teeth come forward: LL6 1.4 mm' }], settings: { lower_back_forward_mm: 0.5 } } });
  await putVt(kN, { patient: 'Nia Q.', checkedAt: '2026-12-16T13:00:00Z', filesChangedAt: '2026-12-16T12:59:00Z', checkerOk: false, checkerExit: 3, check: null });
  await putVt(kO, { patient: 'Ola P.', checkedAt: '2026-12-16T12:00:00Z', filesChangedAt: '2026-12-16T11:59:00Z', checkerOk: true, checkerExit: 0, check: { findings: [], teeth } });
  const sv = await tool('vt_check', { patient: 'Sam' }); assert.equal(sv.verdict, 'problems'); assert.deepEqual(sv.notChecked, ['U1-SN / IMPA low end']); assert.equal(sv.secondEye.findings[0].rule, 'Class II / anchorage');
  assert.equal((await tool('vt_check', { patient: 'Nia' })).verdict, 'not checked');
  const ov = await tool('vt_check', { patient: 'Ola' }); assert.equal(ov.verdict, 'not checked'); assert.match(ov.verdictWhy, /has not run on this case/);
  assert.equal((await tool('vt_cases', { patient: 'Sam' })).cases[0].verdict, 'problems');
  // second-eye settings: only with confirmed, per case or for all, sealed and queued like a correction; not undone as a plan change
  assert.match((await tool('vt_second_eye_set', { scope: 'case', patient: 'Sam', set: { elastics_left: true }, confirmed: false })).error, /yes/);
  assert.match((await tool('vt_second_eye_set', { scope: 'all', set: { class_left: 'II' }, confirmed: true })).error, /one case/);
  assert.match((await tool('vt_second_eye_set', { scope: 'case', patient: 'Sam', set: { 'a b': 1 }, confirmed: true })).error, /setting name/);
  assert.match((await tool('vt_second_eye_set', { scope: 'case', set: { elastics_left: true }, confirmed: true })).error, /which patient/);
  const se1 = await tool('vt_second_eye_set', { scope: 'case', patient: 'Sam V.', set: { class_left: 'II', elastics_left: true }, confirmed: true }); assert.equal(se1.status, 'sent');
  const sq = await openJ(await importPrivJwk(labKp.priv), db.get('vtq/' + se1.request), 'vtq:' + se1.request);
  assert.deepEqual(sq.ops, [{ op: 'second-eye', scope: 'case', set: { class_left: 'II', elastics_left: true } }]); assert.equal(sq.case, kS);
  const se2 = await tool('vt_second_eye_set', { scope: 'all', set: { lower_back_forward_mm: 0.75 }, confirmed: true });
  const sq2 = await openJ(await importPrivJwk(labKp.priv), db.get('vtq/' + se2.request), 'vtq:' + se2.request); assert.equal(sq2.case, ''); assert.equal(sq2.ops[0].scope, 'all');
  const sr = { id: se1.request, case: kS, ok: true, settingsOnly: true, steps: [{ op: sq.ops[0], ok: true, exit: 0, before: { class_left: null, elastics_left: null }, out: 'Saved' }], after: { checkerOk: true, secondEye: { verdict: 'needs a look' } }, at: '2026-12-16T13:40:00Z' };
  const srb = await sealTo(kp.pub, gzipSync(Buffer.from(JSON.stringify(sr))), 'vtr:' + se1.request); db.set('vtr/' + se1.request, Object.assign({ kid: 'k1' }, srb)); db.delete('vtq/' + se1.request);
  const ss = await tool('vt_change_status', { request: se1.request }); assert.equal(ss.status, 'done'); assert.equal(ss.planNow.verdict, 'needs a look'); assert.deepEqual(ss.steps[0].before, { class_left: null, elastics_left: null });
  assert.match((await tool('undo_change', { request: se1.request, confirmed: true })).error, /vt_second_eye_set/);
  // the lab PC goes quiet
  db.set('vtLab/lab', Object.assign(db.get('vtLab/lab'), { at: Date.now() - 3600e3 })); const off = await tool('vt_cases'); assert.equal(off.lab, 'offline'); assert.match(off.note, /60 minutes/);
  const tl = (await call('tools/list', {})).tools.filter(x => /^vt_/.test(x.name));
  assert.deepEqual(tl.filter(x => x.annotations.readOnlyHint !== true).map(x => x.name).sort(), ['vt_change', 'vt_second_eye_set']);
  assert.deepEqual(tl.find(x => x.name === 'vt_second_eye_set').inputSchema.required, ['scope', 'set', 'confirmed']);
  assert.deepEqual(tl.find(x => x.name === 'vt_change').inputSchema.required, ['patient', 'changes', 'confirmed']);
  ok('Virtual Tech: sealed checks from the lab PC, one verdict per case (never clean without per-tooth numbers), a correction or second-eye setting only with confirmed (sealed to the lab PC), its result, undo');
}
{ // Cadence: read only - who is behind, what was missed or certified late
  assert.match((await call('tools/call', { name: 'cadence_overview', arguments: {} })).content[0].text, /old database/);
  db.set('cadMeta/moved', { on: true });
  const y = plus(-1), y2 = plus(-2), old = plus(-40);
  db.set('cadState/config', { roles: [{ id: 'r1', name: 'Assistant' }], staff: [{ id: 's_ana', name: 'Ana Lopez', roleId: 'r1' }, { id: 's_bo', name: 'Bo Kim', roleId: 'r1' }, { id: 's_doc', name: 'Dr. A', status: 'admin' }],
    positions: [{ id: 'p1', name: 'Sterilization', holders: { '2026-Q4': 's_bo' } }],
    checklists: [{ id: 'c_open', name: 'Opening', roleId: 'r1', assignMode: 'perPerson', schedule: { frequency: 'daily', dueTime: '12:01a' } },
      { id: 'c_ster', name: 'Sterilization log', positionId: 'p1', schedule: { frequency: 'daily', dueTime: '9:00a' } },
      { id: 'c_late', name: 'Closing', roleId: 'r1', schedule: { frequency: 'daily', dueTime: '11:59p' } },
      { id: 'c_ev', name: 'Spill kit', schedule: { kind: 'event' } }] });
  db.set('cadState/day', { today, currentQuarter: '2026-Q4' });
  db.set('cadState/timeoff', { e: { to_1: { id: 'to_1', staffId: 's_bo', date: y2, scope: 'full' } } });
  const I = (id, o) => db.set('cadInst/' + id, Object.assign({ id, items: { a: { checked: true }, b: { checked: false } }, itemOrder: ['a', 'b'] }, o));
  I('i1', { checklistId: 'c_open', date: y, assigneeId: 's_ana', status: 'certified', certifiedAt: '7:00a' }); // due 12:01a, certified 7:00a: late
  I('i2', { checklistId: 'c_ster', date: y, assigneeId: 's_bo', status: 'certified', certifiedAt: '8:30a' }); // on time
  I('i3', { checklistId: 'c_ster', date: y2, assigneeId: 's_bo', status: 'pending' }); // missed, while out
  I('i4', { checklistId: 'c_open', date: y2, assigneeId: 's_ana', status: 'in-progress' }); // missed
  I('i5', { checklistId: 'c_late', date: today, assigneeId: null, status: 'pending' }); // not due yet, nobody has it
  I('i6', { checklistId: 'c_open', date: today, assigneeId: 's_bo', status: 'pending' }); // past due today
  I('i7', { checklistId: 'c_ev', date: y, assigneeId: 's_ana', status: 'pending' }); // event list: never counted
  I('i8', { checklistId: 'c_ster', date: old, assigneeId: 's_ana', status: 'pending' }); // outside the period
  const o = await tool('cadence_overview', { from: y2, to: today });
  assert.deepEqual(o.team, { due: 5, certifiedOnTime: 1, certifiedLate: 1, notDone: 3, onTimePct: 20 });
  assert.deepEqual(o.people.map(r => [r.person, r.due, r.certifiedOnTime, r.certifiedLate, r.notDone]), [['Ana Lopez', 2, 0, 1, 1], ['Bo Kim', 3, 1, 0, 2]]);
  assert.equal(o.people[1].dueWhileMarkedOut, 1); assert.deepEqual(o.behind, ['Ana Lopez', 'Bo Kim']);
  assert.deepEqual(o.missedMost[0], { checklist: 'Opening', timesNotDone: 2 });
  assert.equal(o.today.pastDueNow.length, 1); assert.equal(o.today.pastDueNow[0].person, 'Bo Kim'); assert.equal(o.today.nobodyHasIt[0].checklist, 'Closing');
  assert.ok(!JSON.stringify(o).includes('Spill kit'));
  const l = await tool('cadence_lists', { person: 'ana', show: 'all', from: y2, to: today });
  assert.deepEqual(l.lists.map(r => [r.checklist, r.status]), [['Opening', 'not done'], ['Opening', 'certified late']]); assert.equal(l.lists[1].lateByMinutes, 419); assert.equal(l.lists[0].items, '1/2');
  assert.equal((await tool('cadence_lists', { show: 'missed', period: 'month' })).count >= 2, true);
  assert.match((await tool('cadence_lists', { person: 'Zed' })).error, /Nobody on Cadence/);
  db.set('calEvents/pto1', { type: 'pto', staffName: 'Ana Lopez', startDate: plus(1), endDate: plus(1) });
  const s = await tool('cadence_setup');
  assert.equal(s.checklists.find(c => c.checklist === 'Sterilization log').goesTo, 'duty "Sterilization": Bo Kim');
  assert.match(s.checklists.find(c => c.checklist === 'Opening').goesTo, /own copy/); assert.ok(!s.staff.some(x => x.name === 'Dr. A'));
  const wd = new Date(plus(1) + 'T12:00:00Z').getUTCDay(); if (wd && wd !== 6) assert.deepEqual(s.outButNotOnCadence, [{ person: 'Ana Lopez', date: plus(1) }]);
  const ct = (await call('tools/list', {})).tools.filter(x => /^cadence_/.test(x.name));
  ['cadence_lines', 'cadence_lists', 'cadence_overview', 'cadence_setup'].forEach(nm => assert.equal(ct.find(x => x.name === nm).annotations.readOnlyHint, true));
  ok('Cadence: on time, certified late and not done per person and period, today, setup and time off');
}
{ // Cadence changes: only with confirmed, one commit with Cadence's activity log and the sealed change log, undo
  const cx = () => [...db.keys()].filter(k => k.startsWith('cxlog/')).length, au = () => [...db.keys()].filter(k => k.startsWith('cadAudit/')).length;
  const c0 = cx(), a0 = au();
  const pv = await tool('cadence_assign', { lists: ['closing'], to: 'Ana' });
  assert.equal(pv.confirmed, false); assert.deepEqual(pv.changes.map(c => [c.checklist, c.now, c.after]), [['Closing', '(nobody)', 'Ana Lopez']]);
  assert.equal(db.get('cadInst/i5').assigneeId, null); assert.equal(cx(), c0);
  const as = await tool('cadence_assign', { lists: ['closing'], to: 'Ana', confirmed: true }); assert.equal(as.status, 'done'); assert.match(as.request, /^c[0-9a-f]{32}$/);
  assert.equal(db.get('cadInst/i5').assigneeId, 's_ana'); assert.equal(db.get('cadInst/i5').upBy, 'own'); assert.equal(db.get('cadInst/i5').status, 'pending');
  assert.equal(cx(), c0 + 1); assert.equal(au(), a0 + 1); assert.ok(!JSON.stringify(db.get('cxlog/' + as.request)).includes('Ana'));
  const rc = (await tool('recent_changes')).changes.find(x => x.request === as.request); assert.equal(rc.app, 'Cadence'); assert.match(rc.change, /Gave Ana Lopez Closing/);
  assert.match((await tool('cadence_assign', { lists: ['Opening'], from: 'Ana', to: 'Bo', date: plus(-1), confirmed: true })).error, /Nothing to change/); // certified: left alone
  assert.match((await tool('cadence_assign', { lists: ['Nope'], to: 'Bo' })).error, /No list/);
  const un = await tool('undo_change', { request: as.request, confirmed: true }); assert.equal(un.status, 'done'); assert.equal(db.get('cadInst/i5').assigneeId, null);
  assert.match((await tool('undo_change', { request: as.request, confirmed: true })).error, /Nothing was put back/);
  assert.match((await tool('undo_change', { request: un.request, confirmed: true })).error, /already an undo/);
  // mark Bo out today: on the board, his open list back with the team; undo takes both back
  const mp = await tool('cadence_mark_out', { person: 'Bo' }); assert.equal(mp.cadenceBoardNow, 'not marked out'); assert.deepEqual(mp.listsComingOff.map(x => x.checklist), ['Opening']);
  assert.equal(Object.keys(db.get('cadState/timeoff').e).length, 1);
  const mo = await tool('cadence_mark_out', { person: 'Bo', confirmed: true }); assert.equal(mo.status, 'done');
  const ent = Object.values(db.get('cadState/timeoff').e).filter(Boolean); assert.equal(ent.length, 2); assert.ok(ent.some(o => o.staffId === 's_bo' && o.date === today && o.scope === 'full'));
  assert.equal(db.get('cadInst/i6').assigneeId, null); assert.equal(db.get('cadState/timeoff').e.to_1.date, plus(-2));
  assert.equal((await tool('cadence_overview', { period: 'today' })).today.outOnCadence[0], 'Bo Kim');
  const mu = await tool('undo_change', { request: mo.request, confirmed: true }); assert.equal(mu.boardEntry, 'taken off');
  assert.equal(Object.values(db.get('cadState/timeoff').e).filter(Boolean).length, 1); assert.equal(db.get('cadInst/i6').assigneeId, 's_bo');
  // a duty's holder for the quarter; undo puts the old holder back
  const dp = await tool('cadence_duty', { duty: 'sterilization log', to: 'Ana' }); assert.equal(dp.holderNow, 'Bo Kim'); assert.equal(dp.quarter, '2026-Q4'); assert.equal(dp.confirmed, false);
  const du = await tool('cadence_duty', { duty: 'Sterilization', to: 'Ana', confirmed: true }); assert.equal(du.status, 'done');
  assert.equal(db.get('cadState/config').positions[0].holders['2026-Q4'], 's_ana'); assert.equal(db.get('cadState/config').checklists.length, 4);
  assert.equal((await tool('cadence_setup')).duties[0].holderThisQuarter, 'Ana Lopez');
  await tool('undo_change', { request: du.request, confirmed: true }); assert.equal(db.get('cadState/config').positions[0].holders['2026-Q4'], 's_bo');
  const ct = (await call('tools/list', {})).tools.filter(x => /^cadence_/.test(x.name));
  assert.deepEqual(ct.filter(x => x.annotations.readOnlyHint !== true).map(x => x.name).sort(), ['cadence_assign', 'cadence_duty', 'cadence_line_add', 'cadence_mark_out', 'cadence_week_split']);
  ct.filter(x => x.annotations.readOnlyHint !== true).forEach(x => assert.match(x.description, /WITHOUT confirmed/));
  assert.ok(!ct.some(x => /delete|remove/i.test(x.name)));
  ok('Cadence changes: assign, take away, duty holder and mark out only with confirmed, logged in Cadence and the sealed log, undo');
}
{ // Cadence: a line added to a checklist is the item its own editor makes; lists already made are not touched; undo
  const cad = fs.readFileSync(repo + 'cadence.html', 'utf8'), cut = (a, b) => { const i = cad.indexOf(a), j = cad.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return cad.slice(i, j); };
  assert.ok(cad.includes('{id:bl("item"),title:"New item",assignment:"team",photoRequired:!1,subtasks:[]}')); // (what "+ Add item" makes)
  const cctx = vm.createContext({ Date, Math, Object }); // Cadence's own day maker: which checklists come up, and a new list's items
  vm.runInContext('const nloIsClosed = () => false;' + cut('function sv(e)', 'function __rotPool') + cut('function nloDueDom(', 'function Xd(') + ';this.C = { sv, Va };', cctx);
  const it = (id, title, o) => Object.assign({ id, title, assignment: 'team', photoRequired: false, subtasks: [] }, o);
  const conf = db.get('cadState/config'), day = o => Object.assign({ kind: 'recurring', slaMinutes: 120, dueTime: '9:00a' }, o);
  conf.checklists.push({ id: 'c_fw', name: 'FC — Weekly', roleId: 'r1', areaId: 'a1', positionId: 'p1', schedule: day({ frequency: 'weekly' }), items: [it('it1', 'Post the deposits', { photoRequired: true }), it('it2', 'Call the late accounts', { assignment: 'claimable', subtasks: [{ id: 'sub1', title: 'Log each call' }] })] },
    { id: 'c_fd', name: 'FC — Daily Close', positionId: 'p1', schedule: day({ frequency: 'daily' }), items: [it('it3', 'Close the drawer')] },
    { id: 'c_fm', name: 'FC — Monthly ', positionId: 'p1', schedule: day({ frequency: 'monthly', dayOfMonth: 5 }), items: [] },
    { id: 'c_fq', name: 'FC — Quarterly', positionId: 'p1', schedule: day({ frequency: 'quarterly', startMonth: 1 }), items: [] },
    { id: 'c_mon', name: 'Monday walk', roleId: 'r1', schedule: day({ frequency: 'weekly', weekday: 1 }), items: [] },
    { id: 'c_gone', name: 'Old rounds', archived: true, schedule: day({ frequency: 'weekly' }), items: [] });
  db.set('cadState/config', conf);
  db.set('cadInst/w1', { id: 'w1', checklistId: 'c_fw', date: today, assigneeId: 's_bo', status: 'in-progress', items: { it1: { itemId: 'it1', checked: true }, it2: { itemId: 'it2', checked: false } }, itemOrder: ['it1', 'it2'] });
  db.set('cadInst/w0', { id: 'w0', checklistId: 'c_fw', date: plus(-7), assigneeId: 's_bo', status: 'certified', certifiedAt: '8:00a', items: { it1: { itemId: 'it1', checked: true }, it2: { itemId: 'it2', checked: true } }, itemOrder: ['it1', 'it2'] });
  const snap = () => JSON.stringify([...db].filter(([k]) => /^cad(Inst|State)\//.test(k)).map(([k, v]) => { const x = structuredClone(v); delete x.up; delete x.upBy; return [k, x]; })), insts = () => JSON.stringify([...db].filter(([k]) => k.startsWith('cadInst/')));
  const cx = () => [...db.keys()].filter(k => k.startsWith('cxlog/')).length, au = () => [...db.keys()].filter(k => k.startsWith('cadAudit/')).length;
  const before = snap(), made = insts(), c0 = cx(), a0 = au();
  // reading a checklist's lines, and its day, as Cadence picks it
  const r = await tool('cadence_lines', { checklist: 'fc weekly' });
  assert.equal(r.checklist, 'FC — Weekly'); assert.equal(r.comesUp, 'every Tuesday'); assert.equal(r.due, '9:00 AM'); assert.equal(r.goesTo, 'duty "Sterilization": Bo Kim'); assert.equal(r.count, 2);
  assert.deepEqual(r.lines, [{ line: 'Post the deposits', photoNeeded: true }, { line: 'Call the late accounts', subtasks: ['Log each call'] }]);
  const up = {}; for (let i = 0; i < 366; i++) { const d = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10); cctx.C.Va({ today: d, checklists: structuredClone(conf.checklists.filter(c => c.items)) }).forEach(c => (up[c.id] = up[c.id] || []).push(d)); }
  const wds = id => [...new Set(up[id].map(d => new Date(d + 'T12:00:00Z').getUTCDay()))].sort().join();
  assert.equal(wds('c_fw'), '2'); assert.equal(wds('c_mon'), '1'); assert.equal(wds('c_fd'), '1,2,3,4'); assert.equal(up.c_gone, undefined);
  assert.equal((await tool('cadence_lines', { checklist: 'Monday walk' })).comesUp, 'every Monday');
  assert.equal((await tool('cadence_lines', { checklist: 'daily close' })).comesUp, 'every day, Monday to Thursday');
  assert.equal((await tool('cadence_lines', { checklist: 'FC Monthly' })).comesUp, 'every month on day 5 (or the next office day)'); assert.equal(up.c_fm.length, 12);
  assert.equal((await tool('cadence_lines', { checklist: 'FC Quarterly' })).comesUp, 'every quarter (Feb, May, Aug, Nov) on day 1 (or the next office day)'); assert.deepEqual(up.c_fq.map(d => d.slice(5, 7)), ['02', '05', '08', '11']);
  // unclear, unknown or archived: nothing happens
  assert.match((await tool('cadence_line_add', { checklist: 'FC', line: 'X', confirmed: true })).error, /More than one checklist matches "FC": FC — Weekly \(every Tuesday/);
  assert.match((await tool('cadence_line_add', { checklist: 'Payroll', line: 'X', confirmed: true })).error, /No checklist is called/);
  assert.match((await tool('cadence_line_add', { checklist: '', line: 'X', confirmed: true })).error, /Say which checklist/);
  assert.match((await tool('cadence_line_add', { checklist: 'old rounds', line: 'X', confirmed: true })).error, /archived/);
  assert.match((await tool('cadence_line_add', { checklist: 'FC weekly', line: '  ', confirmed: true })).error, /what the line is/);
  assert.match((await tool('cadence_line_add', { checklist: 'FC weekly', line: 'x'.repeat(401), confirmed: true })).error, /too long/);
  assert.match((await tool('cadence_line_add', { checklist: 'FC weekly', line: 'post the DEPOSITS.', confirmed: true })).error, /already on "FC — Weekly"/);
  // first call: shows, changes nothing
  const say = { checklist: 'FC weekly', line: ' Check the receipts <queue>  & post what\'s due. ' }, line = 'Check the receipts <queue> & post what\'s due.';
  const pv = await tool('cadence_line_add', say);
  assert.equal(pv.confirmed, false); assert.equal(pv.addLine, line); assert.equal(pv.goesTo, 'duty "Sterilization": Bo Kim'); assert.equal(pv.comesUp, 'every Tuesday'); assert.deepEqual(pv.linesNow, ['Post the deposits', 'Call the late accounts']);
  assert.equal(snap(), before); assert.equal(cx(), c0); assert.equal(au(), a0);
  // his yes: one new item at the end, everything else as it was, no list touched
  const ad = await tool('cadence_line_add', Object.assign({ confirmed: true }, say)); assert.equal(ad.status, 'done');
  const now1 = db.get('cadState/config'), fw = now1.checklists.find(c => c.id === 'c_fw'), item = fw.items[2];
  assert.equal(fw.items.length, 3); assert.match(item.id, /^item_[0-9a-f]{10}$/); assert.deepEqual(Object.assign({}, item, { id: 0 }), it(0, line)); assert.equal(now1.upBy, 'own');
  const w = structuredClone(now1); w.checklists.find(c => c.id === 'c_fw').items.pop(); ['up', 'upBy'].forEach(k => { delete w[k]; delete conf[k]; }); assert.deepEqual(w, conf);
  assert.equal(insts(), made); assert.equal(cx(), c0 + 1); assert.equal(au(), a0 + 1); assert.ok(!JSON.stringify(db.get('cxlog/' + ad.request)).includes('receipts'));
  const log = [...db].filter(([k]) => k.startsWith('cadAudit/')).map(([, v]) => v).find(v => /added a line/.test(v.message)); assert.ok(log.message.includes('&lt;queue&gt; &amp; post')); assert.deepEqual(Object.keys(log).sort(), ['actor', 'at', 'by', 'detail', 'id', 'message', 't0', 'tone', 'ts']);
  assert.deepEqual(cctx.C.sv(structuredClone(fw)).map(x => [x.itemId, x.checked]).at(-1), [item.id, false]); // the next list Cadence makes has it, unticked
  assert.match((await tool('recent_changes')).changes.find(x => x.request === ad.request).change, /Added a line to FC — Weekly: "Check the receipts/);
  assert.match((await tool('cadence_line_add', Object.assign({ confirmed: true }, say))).error, /already on/); // said twice: once
  // someone saves the setup in between: nothing goes in
  const get = store.get; store.get = async p => { const d = await get.call(store, p); if (p === 'cadState/config') ver.set(p, ++tick); return d; };
  assert.match((await tool('cadence_line_add', { checklist: 'FC weekly', line: 'Another', confirmed: true })).error, /nothing was changed/); store.get = get;
  assert.equal(db.get('cadState/config').checklists.find(c => c.id === 'c_fw').items.length, 3);
  // undo: the line comes off, the rest stays (also a line added in Cadence since); one reworded there since is left alone
  const later = db.get('cadState/config'); later.checklists.find(c => c.id === 'c_fw').items.push(it('it9', 'Added in Cadence')); db.set('cadState/config', later);
  const un = await tool('undo_change', { request: ad.request, confirmed: true }); assert.equal(un.status, 'done'); assert.equal(un.lineTakenOff, line);
  assert.deepEqual(db.get('cadState/config').checklists.find(c => c.id === 'c_fw').items.map(x => x.id), ['it1', 'it2', 'it9']); assert.equal(insts(), made);
  assert.match((await tool('undo_change', { request: ad.request, confirmed: true })).error, /no longer on that checklist/);
  const b2 = await tool('cadence_line_add', { checklist: 'FC Monthly', line: 'Second', confirmed: true }); assert.equal(b2.status, 'done');
  const re = db.get('cadState/config'); re.checklists.find(c => c.id === 'c_fm').items[0].title = 'Second, reworded'; db.set('cadState/config', re);
  assert.match((await tool('undo_change', { request: b2.request, confirmed: true })).error, /changed since/); assert.equal(db.get('cadState/config').checklists.find(c => c.id === 'c_fm').items.length, 1);
  ok('Cadence: a checklist\'s lines and day read, a line added only with confirmed as its own editor adds it, never twice, lists already made untouched, undone');
}
{ // Cadence: a weekly checklist spread over the week, run through Cadence's own day maker, editor save and scoreboard
  const cad = fs.readFileSync(repo + 'cadence.html', 'utf8'), cut = (a, b) => { const i = cad.indexOf(a), j = cad.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return cad.slice(i, j); };
  // the editor's Save puts back the whole checklist it opened, its schedule spread over, so a weekday it doesn't show is kept
  assert.ok(cad.includes('a(l?structuredClone(l)') || cad.includes('j.useState(l?structuredClone(l):Hv(')); assert.ok(cad.includes('h=f=>a(x=>({...x,schedule:{...x.schedule,...f}}))'));
  const cctx = vm.createContext({ Date, Math, Object, Set, structuredClone, RegExp });
  vm.runInContext('const nloIsClosed = () => false, nloRosOff = () => false, nloSkipGen = () => false, __rotHolder = () => null, nloActor = () => "Dr. A", dn = () => [], Ge = () => "";' + cut('let lv=0;', 'function __rotPool') + cut('function av(', 'const nloTOApi') + cut('function nloDueDom(', 'function Xd(') +
    cut('function et(e)', 'function ba(') + cut('function ov(e)', 'const uv=') + 'const save = (e, t) => { switch (t.type) {' + cut('case"SAVE_CHECKLIST":', 'case"ASSIGN_ROTATION"') + '} };this.C = { ov, save };', cctx);
  const it = (id, title, o) => Object.assign({ id, title, assignment: 'team', photoRequired: false, subtasks: [] }, o), next = wd => { let i = 1; while (new Date(plus(i) + 'T12:00:00Z').getUTCDay() !== wd) i++; return plus(i); };
  const conf0 = db.get('cadState/config'), titles = ['Recap the plans', 'Work the declined cards', 'Past due report (every other week)', 'Import the aging', 'Work the aging line by line', 'Open claims with the insurance aging', 'Insurance credits', 'Letters', 'KPI pulse', 'Check the receipts'];
  conf0.checklists = conf0.checklists.filter(c => !/^c_f/.test(c.id)); conf0.staff.forEach(p => { p.status = p.status || 'active'; });
  const wk = { id: 'c_wk', name: 'FC — Weekly', roleId: 'r1', areaId: 'a1', positionId: 'p1', estMinutes: 30, schedule: { kind: 'recurring', frequency: 'weekly', dueTime: '9:00a', slaMinutes: 120 },
    items: titles.map((t, i) => it('w' + i, t, i === 1 ? { photoRequired: true, subtasks: [{ id: 'sb', title: 'Log it' }] } : {})) };
  conf0.checklists.push(wk, { id: 'c_dd', name: 'FC — Daily', positionId: 'p1', schedule: { kind: 'recurring', frequency: 'daily', dueTime: '9:00a' }, items: [it('d1', 'Drawer')] });
  ['w0', 'w1'].forEach(k => db.delete('cadInst/' + k)); db.set('cadState/config', structuredClone(conf0)); db.set('cadState/day', { today, currentQuarter: '2026-Q4' });
  db.set('cadInst/p1', { id: 'p1', checklistId: 'c_wk', date: plus(-7), assigneeId: 's_bo', status: 'pending', items: Object.fromEntries(wk.items.map((x, i) => [x.id, { itemId: x.id, checked: i < 1 }])), itemOrder: wk.items.map(x => x.id) });
  const insts = () => JSON.stringify([...db].filter(([k]) => k.startsWith('cadInst/'))), lists = () => structuredClone(db.get('cadState/config').checklists), made = insts(), conf1 = JSON.stringify(db.get('cadState/config')), cx = () => [...db.keys()].filter(k => k.startsWith('cxlog/')).length, c0 = cx();
  const days = [{ day: 'Thursday', lines: ['Letters', 'KPI'] }, { day: 'Monday', lines: ['Recap the plans', 'declined cards', 'past due report'] }, { day: 'Tuesday', lines: ['Import the aging', 'line by line', 'receipts'] }, { day: 'Wednesday', lines: ['open claims', 'Insurance credits'] }], ask = o => Object.assign({ checklist: 'FC weekly', days }, o);
  const alt = (k, lines) => days.map((d, i) => i === k ? Object.assign({}, d, { lines }) : d);
  // a line left out, given twice, unclear or unknown, or not a weekly checklist: nothing happens
  for (const [o, re] of [[{ days: alt(0, ['Letters']) }, /no day for: "KPI pulse"/], [{ days: alt(0, ['Letters', 'KPI', 'receipts']) }, /"Check the receipts" is given twice/], [{ days: alt(3, ['insurance', 'Insurance credits']) }, /"insurance" fits 2 lines/], [{ days: alt(0, ['Letters', 'KPI', 'Payroll']) }, /"Payroll" is not on it/],
    [{ days: alt(0, ['Letters', 'KPI', ' — ']) }, /is not on it/], [{ checklist: 'FC Daily' }, /not a weekly checklist/], [{ days: days.map(d => d.day === 'Monday' ? Object.assign({}, d, { day: 'Friday' }) : d) }, /Monday to Thursday/], [{ days: days.concat([days[0]]) }, /Each day once/], [{ days: [days[0]] }, /at least two/], [{ days: alt(0, []) }, /at least one line/]])
    assert.match((await tool('cadence_week_split', ask(Object.assign({ confirmed: true }, o)))).error, re);
  // its list is out today: not today
  db.set('cadInst/t1', { id: 't1', checklistId: 'c_wk', date: today, assigneeId: 's_bo', status: 'certified', items: {}, itemOrder: [] });
  assert.match((await tool('cadence_week_split', ask({ confirmed: true }))).error, /already out.*from tomorrow/); db.delete('cadInst/t1');
  // first call: shows, changes nothing
  const pv = await tool('cadence_week_split', ask()); assert.equal(pv.confirmed, false); assert.equal(pv.lines, 10); assert.equal(pv.comesUpNow, 'every Tuesday');
  assert.deepEqual(pv.days.map(d => [d.checklist, d.comesUp, d.lines.length, d.goesTo, d.due]), [['Monday', 3], ['Tuesday', 3], ['Wednesday', 2], ['Thursday', 2]].map(([d, k]) => ['FC — Weekly (' + d + ')', 'every ' + d, k, 'duty "Sterilization": Bo Kim', '9:00 AM']));
  assert.deepEqual(pv.days.map(d => d.startsOn.slice(0, 10)), [1, 2, 3, 4].map(next)); assert.equal(JSON.stringify(db.get('cadState/config')), conf1); assert.equal(cx(), c0);
  // his yes: four checklists, every line once and whole, the old one archived with all of its lines, no list touched
  const sp = await tool('cadence_week_split', ask({ confirmed: true })); assert.equal(sp.status, 'done'); assert.equal(cx(), c0 + 1); assert.equal(insts(), made);
  const old = lists().find(c => c.id === 'c_wk'), four = lists().filter(c => /^FC — Weekly \(/.test(c.name)); assert.deepEqual(old, Object.assign({}, wk, { archived: true })); assert.equal(four.length, 4); assert.equal(new Set(four.map(c => c.id)).size, 4);
  assert.deepEqual(four.flatMap(c => c.items).sort((x, y) => x.id < y.id ? -1 : 1), wk.items); assert.deepEqual(four[1].items.map(x => x.title), ['Import the aging', 'Work the aging line by line', 'Check the receipts']);
  four.forEach((c, k) => assert.deepEqual(Object.assign({}, c, { id: 0, name: 0, items: 0 }), Object.assign({}, wk, { id: 0, name: 0, items: 0, schedule: Object.assign({}, wk.schedule, { weekday: k + 1 }) })));
  assert.deepEqual(lists().filter(c => c.id !== 'c_wk' && !four.some(x => x.id === c.id)), conf0.checklists.filter(c => c.id !== 'c_wk'));
  // Cadence's own day maker, over a week: each day its own list, to the duty's holder; also after the editor saved one
  const week = cls => [0, 1, 2, 3, 4, 5, 6].map(i => { const d = plus(1 + i); return [new Date(d + 'T12:00:00Z').getUTCDay(), cctx.C.ov(structuredClone({ today: d, currentQuarter: '2026-Q4', instances: [], timeOff: [], staff: conf0.staff, positions: conf0.positions, checklists: cls.filter(c => c.items && (c.id === 'c_wk' || four.some(x => x.id === c.id))) }))]; }).sort((x, y) => x[0] - y[0]);
  const chkWeek = cls => week(cls).forEach(([wd, mk]) => { assert.equal(mk.length, wd >= 1 && wd <= 4 ? 1 : 0); if (mk.length) { const c = four[wd - 1]; assert.equal(mk[0].checklistId, c.id); assert.equal(mk[0].assigneeId, 's_bo'); assert.deepEqual([...mk[0].items].map(x => x.itemId), c.items.map(x => x.id)); } });
  chkWeek(lists()); const ed = structuredClone(four[0]); ed.schedule = Object.assign({}, ed.schedule, { dueTime: '10:00a' }); chkWeek(cctx.C.save({ checklists: lists(), audit: [] }, { type: 'SAVE_CHECKLIST', checklist: ed }).checklists);
  // the old week still counts and reads as before, and a day checklist is found by name
  const o = await tool('cadence_lists', { checklist: 'FC — Weekly', show: 'missed', from: plus(-8), to: today }); assert.deepEqual(o.lists.map(r => [r.checklist, r.items]), [['FC — Weekly', '1/10']]);
  assert.equal((await tool('cadence_lines', { checklist: 'FC weekly wednesday' })).comesUp, 'every Wednesday'); assert.match((await tool('cadence_lines', { checklist: 'FC weekly' })).error, /More than one checklist/);
  // undo: one checklist again; the day ones archived, kept for the lists made from them. Changed since, or out on its day: left alone
  const c2 = structuredClone(db.get('cadState/config')), keep = structuredClone(c2); c2.checklists.find(c => c.id === four[2].id).items[0].title = 'Reworded'; db.set('cadState/config', c2);
  assert.match((await tool('undo_change', { request: sp.request, confirmed: true })).error, /changed since: FC — Weekly \(Wednesday\)/); assert.deepEqual(db.get('cadState/config'), c2);
  keep.checklists.find(c => c.id === 'c_wk').schedule.weekday = new Date(today + 'T12:00:00Z').getUTCDay(); db.set('cadState/config', structuredClone(keep)); db.set('cadInst/n1', { id: 'n1', checklistId: four[1].id, date: today, assigneeId: 's_bo', status: 'pending', items: {}, itemOrder: [] });
  assert.match((await tool('undo_change', { request: sp.request, confirmed: true })).error, /out today/); db.delete('cadInst/n1'); delete keep.checklists.find(c => c.id === 'c_wk').schedule.weekday; db.set('cadState/config', structuredClone(keep));
  // a line added before the split comes off the checklist it is on now
  const un = await tool('undo_change', { request: sp.request, confirmed: true }); assert.equal(un.status, 'done'); assert.equal(un.backInUse, 'FC — Weekly'); assert.equal(insts(), made);
  assert.deepEqual(lists().find(c => c.id === 'c_wk'), Object.assign({}, wk, { archived: false })); assert.deepEqual(lists().filter(c => four.some(x => x.id === c.id)), four.map(c => Object.assign({}, c, { archived: true })));
  assert.match((await tool('undo_change', { request: sp.request, confirmed: true })).error, /brought back/);
  const ad = await tool('cadence_line_add', { checklist: 'FC weekly', line: 'Extra', confirmed: true }), s2 = await tool('cadence_week_split', ask({ days: alt(0, ['Letters', 'KPI', 'Extra']), confirmed: true })); assert.equal(s2.status, 'done');
  assert.equal((await tool('undo_change', { request: ad.request, confirmed: true })).lineTakenOff, 'Extra'); assert.ok(!lists().filter(c => !c.archived).some(c => (c.items || []).some(x => x.title === 'Extra')));
  assert.match((await tool('recent_changes')).changes.find(x => x.request === s2.request).change, /Spread FC — Weekly over Monday, Tuesday, Wednesday, Thursday \(11 lines\)/);
  ok('Cadence: a weekly checklist spread over the week, every line once, each on its own day by Cadence\'s own day maker and after its editor\'s Save, past lists and scores untouched, undone');
}
{ // Cadence's on-time score: a weekly checklist spread over the week counts as one list, the same in Cadence, the Hub and here
  const read = f => fs.readFileSync(repo + f, 'utf8'), cad = read('cadence.html'), hub = read('staff-meeting.html'), con = read('nlo-connect/cadence.mjs'), layer = read('nlo-meeting-db.js');
  const cut = (src, x, b) => { const i = src.indexOf(x), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, x); return src.slice(i, j); }, fnOf = src => cut(src, 'function nloShare(', '\n}\n') + '\n}\n';
  assert.equal(fnOf(cad), fnOf(hub)); assert.equal(fnOf(cad), fnOf(con));
  // each page's own score code, on a given day
  let clock = ''; class D extends Date { constructor(...x) { if (x.length) super(...x); else super(clock + 'T23:00:00'); } static now() { return new Date(clock + 'T23:00:00').getTime(); } }
  const pg = vm.createContext({ Math, Object, String, Number, Set, Map, Date: D, RegExp, Array });
  const minD = "const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), addYmd = (y, n) => { const d = new Date(y + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d); };";
  vm.runInContext(minD + 'const nloRosOff = () => false, me = (e, t) => e.checklists.find(n => n.id === t.checklistId);' + cut(cad, 'const NLO_EPOCH=', 'let nloRos=null') + fnOf(cad) +
    "const nloYmd = ymd, nloAddDays = addYmd;" + cut(cad, 'function nloForMeeting(e) {', 'function nloForMeetingPut') + 'this.C = { nloOnTime, nloPractice, nloForMeeting };', pg);
  const hg = vm.createContext({ Math, Object, String, Number, Set, Map, Date: D, RegExp, Array });
  vm.runInContext(minD + "const todayYmd = () => ymd(new Date()), addDaysYmd = addYmd, CADENCE_EPOCH = '2026-07-27', SCORE_HIDE = [], S = { rosterById: {} }, matchPerson = () => null, isActive = () => true;" + fnOf(hub) + cut(hub, 'function computeCadence(', 'function computeOut(') + 'this.compute = computeCadence;', hg);
  const lg = vm.createContext({ Math, Object, String, Number, Set, Map, Date: D, RegExp, Array, Promise });
  vm.runInContext(cut(layer, 'const ymdOf = ', "/* ---------- Inventory's spending") + 'this.copy = cadenceCopy;', lg);
  // the records, as each reads them: Cadence's state, the Hub's copy from the database, NLO Connect over its store
  const put = (cls, ins) => { [...db.keys()].filter(k => /^cad(Inst|State)\//.test(k)).forEach(k => db.delete(k)); const staff = [{ id: 's_a', name: 'Ana Lopez', status: 'active' }, { id: 's_b', name: 'Bo Kim', status: 'active' }];
    db.set('cadState/config', { staff, roles: [], positions: [], checklists: cls }); db.set('cadState/day', { today: clock, currentQuarter: '2027-Q1' }); ins.forEach((i, k) => db.set('cadInst/z' + k, Object.assign({ id: 'z' + k, items: {}, itemOrder: [], certifiedAt: i.status === 'certified' ? '8:00a' : null }, i))); };
  const fsx = { doc: q => ({ get: async () => ({ exists: db.has(q), data: () => structuredClone(db.get(q)) }) }), collection: () => { const f = []; const q = { where: (k, op, v) => { f.push([op, v]); return q; }, get: async () => ({ forEach: cb => [...db].filter(([k, v]) => k.startsWith('cadInst/') && f.every(([op, x]) => op === '>=' ? v.date >= x : v.date <= x)).forEach(([k, v]) => cb({ id: k.slice(8), data: () => structuredClone(v) })) }) }; return q; } };
  const score = async () => { const c = db.get('cadState/config'), e = structuredClone({ today: clock, staff: c.staff, checklists: c.checklists, instances: [...db].filter(([k]) => k.startsWith('cadInst/')).map(([, v]) => v) });
    const h = hg.compute(await lg.copy(fsx)), h2 = hg.compute(pg.C.nloForMeeting(e)), of = (r, id) => (r.top.find(t => t.id === id) || { onTime: null }).onTime;
    assert.equal(JSON.stringify(h), JSON.stringify(h2)); const w = nloShare(c.checklists, e.instances, clock), mine = id => { const d = e.instances.filter(i => i.assigneeId === id && i.date <= clock && i.date >= new Date(Date.parse(clock + 'T12:00:00Z') - 30 * 864e5).toISOString().slice(0, 10)), sum = l => l.reduce((x, i) => x + w(i), 0); return d.length ? Math.round(100 * sum(d.filter(i => i.status === 'certified')) / sum(d)) : null; };
    ['s_a', 's_b'].forEach(id => { assert.equal(of(h, id), pg.C.nloOnTime(e, id)); assert.equal(mine(id), pg.C.nloOnTime(e, id)); }); assert.equal(h.practice == null ? '—' : h.practice + '%', pg.C.nloPractice(e)); return [pg.C.nloOnTime(e, 's_a'), pg.C.nloOnTime(e, 's_b'), h.practice]; };
  const S1 = (id, name, weekday, o) => Object.assign({ id, name, schedule: Object.assign({ kind: 'recurring', frequency: 'weekly', dueTime: '9:00a' }, weekday == null ? {} : { weekday }) }, o), four = ['Monday', 'Tuesday', 'Wednesday', 'Thursday'].map((d, k) => S1('d' + (k + 1), 'FC — Weekly (' + d + ')', k + 1)); // (as the live tool saved them)
  const daily = S1('dd', 'Opening', null, { schedule: { kind: 'recurring', frequency: 'daily', dueTime: '8:00a' } }), old = S1('d0', 'FC — Weekly', null, { archived: true }), all = [old, ...four, daily], I = (checklistId, date, ok, who) => ({ checklistId, date, assigneeId: who || 's_a', status: ok ? 'certified' : 'pending' });
  // Mon Jan 4 to Thu Jan 7, 2027: one missed day costs a quarter of one list, whatever else the person has
  clock = '2027-01-09'; const wk = (m, oks) => oks.map((o, k) => o == null ? null : I('d' + (k + 1), new Date(Date.parse(m + 'T12:00:00Z') + k * 864e5).toISOString().slice(0, 10), o)).filter(Boolean);
  put(all, wk('2027-01-04', [1, 1, 1, 0])); assert.deepEqual(await score(), [75, null, 75]);
  put(all, wk('2027-01-04', [0, 0, 0, 0]).concat([I('dd', '2027-01-04', 1)])); assert.deepEqual(await score(), [50, null, 50]); // one weekly missed, one daily done: half, not a fifth
  put(all, wk('2027-01-04', [1, 1, 1, 0]).concat([I('dd', '2027-01-04', 1), I('dd', '2027-01-05', 1), I('dd', '2027-01-06', 0, 's_b')])); assert.deepEqual(await score(), [92, 0, 69]); // (2.75 of 3; the team 2.75 of 4)
  // a closed Monday: the three that came up share the one; one list handed to someone else goes with its share
  put(all, wk('2027-01-04', [null, 1, 1, 0]).concat([I('dd', '2027-01-05', 1)])); assert.deepEqual(await score(), [83, null, 83]);
  put(all, wk('2027-01-04', [1, 1, 1]).concat([I('d4', '2027-01-07', 0, 's_b'), I('dd', '2027-01-07', 1, 's_b')])); assert.deepEqual(await score(), [100, 80, 88]);
  // in the middle of the week a day is already a quarter, not the whole one
  clock = '2027-01-04'; put(all, wk('2027-01-04', [0]).concat([I('dd', '2027-01-04', 1)])); assert.deepEqual(await score(), [80, null, 80]);
  clock = '2027-01-06'; put(all, wk('2027-01-04', [0, 1, 1]).concat([I('dd', '2027-01-04', 1)])); assert.deepEqual(await score(), [86, null, 86]);
  // the weeks before the split keep their whole list; so do the weeks after an undo, and the days already made still share
  clock = '2027-01-09'; put(all, [I('d0', '2026-12-15', 0)].concat(wk('2027-01-04', [1, 1, 1, 1]))); assert.deepEqual(await score(), [50, null, 50]);
  clock = '2027-01-13'; put([Object.assign({}, old, { archived: false }), ...four.map(c => Object.assign({}, c, { archived: true })), daily], wk('2027-01-04', [1, 1, 1, 0]).concat([I('d0', '2027-01-12', 1)])); assert.deepEqual(await score(), [88, null, 88]);
  clock = '2027-01-05'; put([Object.assign({}, old, { archived: false }), ...four.map(c => Object.assign({}, c, { archived: true })), daily], wk('2027-01-04', [0]).concat([I('d0', '2027-01-05', 1)])); assert.deepEqual(await score(), [50, null, 50]);
  // the 30 days start on a Thursday (Jan 7 for Feb 6): that week's earlier days still count toward its shares
  clock = '2027-02-06'; put(all, wk('2027-01-04', [1, 1, 1, 0]).concat([I('dd', '2027-02-01', 1)])); assert.deepEqual(await score(), [80, null, 80]);
  // lists that only look alike weigh a whole one: no weekday, another day's weekday, one-off lists
  clock = '2027-01-09'; put([S1('x1', 'Rounds (Monday)', null), S1('x2', 'Rounds (Tuesday)', 4), daily], [I('x1', '2027-01-05', 1), I('x2', '2027-01-07', 0), I('dd', '2027-01-04', 1)]); assert.deepEqual(await score(), [67, null, 67]);
  // with no spread list every score is exactly what it was
  let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let k = 0; k < 40; k++) { const ins = Array.from({ length: 1 + rnd(60) }, () => I(['dd', 'd0', 'x9'][rnd(3)], new Date(Date.parse('2027-01-09T12:00:00Z') - rnd(29) * 864e5).toISOString().slice(0, 10), rnd(2), ['s_a', 's_b'][rnd(2)]));
    put([old, daily, S1('x9', 'Deep clean', 3)], ins); const was = l => l.length ? Math.round(100 * l.filter(i => i.status === 'certified').length / l.length) : null; assert.deepEqual(await score(), [was(ins.filter(i => i.assigneeId === 's_a')), was(ins.filter(i => i.assigneeId === 's_b')), was(ins)]); }
  // NLO Connect's own overview, today: the spread list is one, the counts stay lists
  clock = today; const tw = (new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7, mon0 = plus(-tw - 7); put(all, wk(mon0, [1, 1, 1, 0]).concat([0, 1].map(k => I('dd', new Date(Date.parse(mon0 + 'T12:00:00Z') + k * 864e5).toISOString().slice(0, 10), 1)))); ['z4', 'z5'].forEach(k => { db.get('cadInst/' + k).certifiedAt = '7:00a'; });
  const o = await tool('cadence_overview', { from: mon0, to: plus(-tw - 1) }); assert.deepEqual([o.team.due, o.team.certifiedOnTime, o.team.notDone, o.team.onTimePct], [6, 5, 1, 92]); assert.equal(o.people[0].onTimePct, 92); assert.equal(o.cadenceScore30Days.find(p => p.person === 'Ana Lopez').onTimePct, 92);
  ok('Cadence on-time score: a spread weekly list is one list a week, each day its share, the same in Cadence, the Staff Meeting Hub and here; every other score exactly as before');
}
{ // Staff Meeting Hub: a topic Claude adds is the topic the Hub's own bar makes, read back through the Hub's own code
  const hub = fs.readFileSync(repo + 'staff-meeting.html', 'utf8'), layer = fs.readFileSync(repo + 'nlo-meeting-db.js', 'utf8');
  const cut = (src, a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return src.slice(i, j); };
  const line = (src, a) => cut(src, a, '\n');
  [...db.keys()].filter(k => /^mtg(Inbox|Meetings|State|KpiDefs)\/|^cxlog\//.test(k)).forEach(k => db.delete(k));
  db.set('hubRoster/live', { people: { s_amir: { name: 'Dr. Amir Test', first: 'Amir', nick: 'Dr. A', active: true }, s_gwen: { name: 'Gwen Rodis', first: 'Gwen', active: true }, s_old: { name: 'Zelda Gone', first: 'Zelda', active: false } }, updatedAt: Date.now() });
  db.set('mtgKpiDefs/k1', { label: 'Conversion Rate per month', enabled: true }); db.set('mtgKpiDefs/k2', { label: 'Patient Referrals sent', enabled: true });
  const mtg = plus(12); db.set('mtgState/current', { id: mtg, _up: 1, _by: 's1' });
  db.set('mtgMeetings/' + mtg, { meta: { date: mtg, title: 'Monthly Staff Meeting', status: 'collecting' }, _up: 1, _by: 's1' });
  db.set('mtgInbox/-A', { text: 'Protocol change for MARPE', cat: 'issue', auto: true, personId: 's_amir', name: 'Dr. Amir Test', via: 'hub', status: 'open', star: true, parked: 1, createdAt: 5, _up: 5, _by: 'own' });
  db.set('mtgInbox/-B', { text: 'Old one', cat: 'issue', status: 'closed', createdAt: 6, outcome: { type: 'covered', at: 7 }, _up: 7, _by: 's1' });
  db.set('mtgInbox/-C', { text: 'Summer hours', cat: 'suggestion', status: 'open', createdAt: 8, pushUntil: plus(60), _up: 8, _by: 's1' });

  // the Hub's own code, as its page runs it, over whatever is in the database now (nlo-meeting-db.js plain() reads each record)
  const hctx = vm.createContext({ Math, Object, Number, String, Array, RegExp, Set, JSON, isFinite, Date, console });
  vm.runInContext("const STAMPS = ['_up', '_by'], OWNER_ID = 's_amir'; const S = { roster: [], inbox: {}, actions: {}, kpiDefs: {}, meeting: null };\n" +
    cut(layer, 'function plain(v', 'function getIn') + line(hub, 'function arrOf(') + '\n' + line(hub, 'const valsOf') + '\n' + line(hub, 'const entriesOf') + '\n' + line(hub, 'function clip(') + '\n' +
    'const todayYmd = () => ' + JSON.stringify(today) + ';\n' + line(hub, 'const isActive =') + '\n' + cut(hub, 'const CATS = {', 'function catPill') + cut(hub, 'const DEFAULT_TAGS = [', 'const tags = () =>') + line(hub, 'const meetingDate =') + '\n' +
    cut(hub, 'const isPushed =', 'const pushedInbox') + line(hub, 'const byStarThenOld') + '\n' + cut(hub, 'const byTagOrder =', 'RENDER.inbox') + 'const sortActions = x => x, openActions = () => [], snapHasNumbers = () => true, snapHasTeam = () => true, okey = k => k;\n' +
    cut(hub, 'function buildQueue(', 'function snapshotNow') + 'let made = null; const P = (...a) => a.join("/"), newKey = () => "k", db = { ref: () => ({ set: async v => { made = v; } }) };\n' + cut(hub, 'async function addInbox(', 'function capAdd') +
    '\nthis.H = { S, plain, guessCategory, addInbox, openInbox, buildQueue, runQueue, tagList, tagsOf, guessTags, tagGroups, valueList, guessValue, made: () => made };', hctx);
  const H = hctx.H, col = c => Object.fromEntries([...db].filter(([k]) => k.startsWith(c + '/')).map(([k, v]) => [k.split('/')[1], H.plain(structuredClone(v), true)]).filter(([, v]) => v !== null));
  const load = () => { H.S.inbox = col('mtgInbox'); H.S.kpiDefs = col('mtgKpiDefs'); const p = db.get('hubRoster/live').people; H.S.roster = Object.keys(p).map(id => Object.assign({ id }, p[id])); H.S.meeting = H.plain(structuredClone(db.get('mtgMeetings/' + mtg)), true); };
  load();
  // sorted into the same section as the Hub sorts it
  const say = ['Gloves: we are running low on mediums', 'What if we close at 4 on Thursdays', 'Charts are late', 'Gwen needs to call the lab', 'ask Zelda about it', 'Zelda should do it', 'Conversion was 63%', 'patient referrals: sent 12', 'FYI new scanner arrived', 'Shout-out to the team',
    'New patient card policy: paper only, no 3-digit code, no scanning', 'Dr. A will talk about wires', 'Whitening trays', 'Why are we doing this?', 'order more brackets by Friday', 'the pano keeps breaking', 'remind Gwen please', ''];
  say.forEach(x => assert.equal(AGX.guessCategory(x, H.S.roster, Object.values(H.S.kpiDefs), today), H.guessCategory(x), x));
  // the same table of rules, word for word
  const mine = fs.readFileSync(here + '../agenda.mjs', 'utf8'), rules = src => cut(src, 'const CAT_RULES = [', '\n];').replace(/,?\s*$/, '');
  assert.equal(rules(mine), rules(hub));

  const topic = 'New patient card policy: paper only, no 3-digit code, no scanning', before = structuredClone([...db]);
  const ad = await tool('meeting_topic_add', { topic: '  New patient card policy:  paper only,\nno 3-digit code, no scanning ', meeting: mtg });
  assert.equal(ad.added, true); assert.equal(ad.topic, topic); assert.deepEqual(ad.meeting, { date: mtg, title: 'Monthly Staff Meeting', status: 'coming up' });
  // everything that was there is exactly as it was; two new records: the topic and its sealed log line
  before.forEach(([k, v]) => assert.equal(JSON.stringify(db.get(k)), JSON.stringify(v), k)); const fresh = [...db.keys()].filter(k => !before.some(([b]) => b === k)); assert.equal(fresh.length, 2);
  const key = fresh.find(k => k.startsWith('mtgInbox/')), id = key.split('/')[1]; assert.match(id, /^[A-Za-z0-9_-]{20}$/); // (an id the rules take)
  assert.ok(!JSON.stringify(db.get(fresh.find(k => k.startsWith('cxlog/')))).includes('card policy')); // (sealed)
  // the record is the one the Hub's Add button makes (its own code, signed in as Dr. A), but for the time and "via"
  await H.addInbox(topic, H.guessCategory(topic), H.S.roster.find(p => p.id === 's_amir'), true, 'claude', H.guessTags(topic, H.tagList(H.S.config)), H.guessValue(topic, H.valueList(H.S.config)));
  assert.deepEqual(ad.tags, ['New patients']); assert.match(ad.tagsFrom, /keyword rules/); assert.deepEqual(Array.from(H.made().tags), ['new_patients']);
  const rec = H.plain(structuredClone(db.get(key)), true); assert.ok(Math.abs(rec.createdAt - Date.now()) < 5000);
  assert.equal(JSON.stringify(Object.assign({}, rec, { createdAt: 0 })), JSON.stringify(Object.assign({}, H.made(), { createdAt: 0 })));
  assert.equal(db.get(key)._by, 'own'); assert.ok(db.get(key)._up > 0);
  // the Hub shows it on the agenda and runs it in the meeting, once, beside the others
  load(); assert.deepEqual(Array.from(H.openInbox(), x => x[0]).sort(), ['-A', id].sort()); assert.equal(Array.from(H.buildQueue({})).filter(k => k === 'i:' + id).length, 1);
  // connector reads agree
  assert.ok((await tool('meetings')).meetings.find(m => m.date === mtg).waitingTopics.includes(topic));

  // not twice; one pushed to later says so; another day's meeting, empty, too long, unknown section: nothing is added
  const count = () => [...db.keys()].filter(k => k.startsWith('mtgInbox/')).length, c0 = count();
  const again = await tool('meeting_topic_add', { topic: topic.toUpperCase() + '.' }); assert.equal(again.added, false); assert.match(again.note, /already on the agenda/);
  assert.match((await tool('meeting_topic_add', { topic: 'summer hours' })).note, /pushed to a later meeting/);
  assert.match((await tool('meeting_topic_add', { topic: 'Party', meeting: plus(40) })).error, new RegExp('is on ' + mtg + '.*Nothing was added'));
  assert.match((await tool('meeting_topic_add', { topic: '  ' })).error, /what the topic is/); assert.match((await tool('meeting_topic_add', { topic: 'x'.repeat(601) })).error, /longer/);
  assert.match((await tool('meeting_topic_add', { topic: 'x', section: 'toString' })).error, /No such section/); assert.equal(count(), c0);
  // two at once, while someone edits another topic in the Hub: all three stay
  const [t1, t2] = await Promise.all([tool('meeting_topic_add', { topic: 'Scrub colors' }), tool('meeting_topic_add', { topic: 'Great job on the open house', section: 'kudos' }), (async () => { const x = structuredClone(db.get('mtgInbox/-A')); x.text = 'Protocol change for MARPE, 6 swings'; db.set('mtgInbox/-A', x); ver.set('mtgInbox/-A', ++tick); })()]);
  assert.ok(t1.added && t2.added); assert.equal(count(), c0 + 2); assert.equal(db.get('mtgInbox/-A').text, 'Protocol change for MARPE, 6 swings'); assert.equal(t2.section, 'Shout-outs');
  // the log and the topic go in together or not at all
  const real = store.commit; store.commit = async w => { assert.deepEqual(w.map(x => x.path.split('/')[0]).sort(), ['cxlog', 'mtgInbox']); assert.ok(w.every(x => x.exists === false)); const e = new Error('firestore 503'); e.status = 503; throw e; };
  assert.equal((await call('tools/call', { name: 'meeting_topic_add', arguments: { topic: 'Lost' } })).isError, true); store.commit = real; assert.equal(count(), c0 + 2);

  // undo: only with confirmed; the topic is gone from the Hub, as one deleted there; the rest stays
  assert.match((await tool('undo_change', { request: ad.request, confirmed: false })).error, /confirm/);
  db.set(key, Object.fromEntries(Object.entries(db.get(key)).reverse())); // (Firestore gives a record's fields back in its own order)
  const un = await tool('undo_change', { request: ad.request, confirmed: true }); assert.equal(un.status, 'done'); assert.equal(un.topic, topic);
  assert.deepEqual(Object.keys(db.get(key)).sort(), ['_by', '_up']); load(); assert.ok(!(id in H.S.inbox)); assert.ok(!Array.from(H.buildQueue({})).includes('i:' + id));
  assert.ok(!JSON.stringify(await tool('meetings')).includes('card policy'));
  const rows = (await tool('recent_changes')).changes.filter(c => c.app === 'Staff Meeting Hub'); assert.deepEqual(rows.filter(c => c.topic === topic).map(c => c.change).sort(), ['added to the agenda', 'taken off the agenda']);
  assert.match((await tool('undo_change', { request: ad.request, confirmed: true })).error, /not in the Hub any more/); assert.match((await tool('undo_change', { request: un.request, confirmed: true })).error, /add it again/);
  assert.equal((await tool('meeting_topic_add', { topic })).added, true); // (and it can go back on)
  // someone starred it since: left alone
  const k1 = [...db.keys()].find(k => k.startsWith('mtgInbox/') && db.get(k).text === 'Scrub colors'); db.get(k1).star = true;
  assert.match((await tool('undo_change', { request: t1.request, confirmed: true })).error, /changed or handled/); assert.equal(db.get(k1).text, 'Scrub colors');

  // during a running meeting it joins the end of that meeting's list, before the wrap-up; after the meeting ended, no date yet
  const run = db.get('mtgMeetings/' + mtg); run.run = { live: true, startedAt: Date.now() - 1000, queue: ['i:-A', 'wrap'], outcomes: {} };
  [...db.keys()].filter(k => k.startsWith('mtgInbox/') && k !== 'mtgInbox/-A').forEach(k => { if (db.get(k).createdAt) db.get(k).createdAt = 9; });
  const lv = await tool('meeting_topic_add', { topic: 'One more thing' }); assert.equal(lv.meeting.status, 'running now');
  load(); const q = Array.from(H.runQueue()), k2 = [...db.keys()].find(k => db.get(k).text === 'One more thing').split('/')[1]; assert.deepEqual(q, ['i:-A', 'i:' + k2, 'wrap']);
  run.run.live = false; run.meta.status = 'done'; const dn = await tool('meeting_topic_add', { topic: 'For next time' }); assert.equal(dn.added, true); assert.equal(dn.meeting, undefined);

  db.delete('mtgMeta/moved'); assert.match((await call('tools/call', { name: 'meeting_topic_add', arguments: { topic: 'x' } })).content[0].text, /old database/); db.set('mtgMeta/moved', { on: true });
  const tl = (await call('tools/list', {})).tools.filter(x => /^meeting/.test(x.name)); assert.deepEqual(tl.filter(x => !x.annotations.readOnlyHint).map(x => x.name), ['meeting_topic_add', 'meeting_topic_off', 'meeting_topic_tags']);
  assert.match(tl.find(x => x.name === 'meeting_topic_add').description, /his ask is the yes/);
  ok('Staff Meeting Hub: a topic added on his ask is the one the Hub itself would make, never twice, nothing else touched, logged, undone');
}
{ // Staff Meeting Hub: a topic taken off is closed as the Hub's own Resolved button closes it, kept, and comes back whole
  const hub = fs.readFileSync(repo + 'staff-meeting.html', 'utf8'), layer = fs.readFileSync(repo + 'nlo-meeting-db.js', 'utf8');
  const cut = (src, a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return src.slice(i, j); };
  const line = (src, a) => cut(src, a, '\n'), J = x => JSON.parse(JSON.stringify(x));
  [...db.keys()].filter(k => /^mtg(Inbox|Meetings|State)\/|^cxlog\//.test(k)).forEach(k => db.delete(k));
  const mtg = plus(12); db.set('mtgState/current', { id: mtg }); db.set('mtgMeetings/' + mtg, { meta: { date: mtg, title: 'Monthly Staff Meeting', status: 'collecting' } });
  const put = (id, o) => { db.set('mtgInbox/' + id, Object.assign({ cat: 'issue', auto: true, personId: 's_amir', name: 'Dr. Amir Test', via: 'hub', status: 'open', star: false, parked: 0, createdAt: 5, _up: 5, _by: 's1' }, o)); ver.set('mtgInbox/' + id, ++tick); };
  const MARPE = 'Protocol Change for MARPE - up to 6 swings on initial delivery, 2 swings/day until diastema appears and then 1 swing every other day.';
  put('-A', { text: MARPE, parked: 1, star: true, trail: { '-t1': { kind: 'pushed', until: plus(-9), at: 3, by: 'Sam' } } }); put('-B', { text: 'Change whitening material (follow protocol)', parked: 1, name: 'Gwen Rodis', personId: 's_gwen' });
  put('-C', { text: 'Check for Finish/Finish - Verbiage' }); put('-D', { text: 'Summer hours', pushUntil: plus(60) }); put('-E', { text: 'Old whitening trays', status: 'closed', outcome: { type: 'covered', at: 7 } });
  // the Hub's own code over the database, its writes caught
  const hctx = vm.createContext({ Math, Object, Number, String, Array, RegExp, Set, JSON, isFinite, Date, console });
  vm.runInContext("const STAMPS = ['_up', '_by']; const S = { inbox: {}, actions: {}, meeting: null, decisions: {} }; let sent = null; const P = (...a) => a.join('/'), up = async m => { sent = m; }, toast = () => {}, toastUndo = () => {}, byWho = () => 'Dr. A', clean = o => JSON.parse(JSON.stringify(o));\n" +
    'const todayYmd = () => ' + JSON.stringify(today) + ', defaultOutcomeDate = () => todayYmd(), newKey = () => "k", joinLiveQueue = () => false, fmtShort = x => x, arrOf = x => Array.isArray(x) ? x : [], outcomeInfo = () => ({ label: "x", text: "" }), liveRun = () => { const r = S.meeting && S.meeting.run; return r && r.live ? r : null; }, setTab = () => {}, goRun = () => {}, setTimeout = () => {};\n' +
    cut(layer, 'function plain(v', 'function getIn') + line(hub, 'const entriesOf') + '\n' + line(hub, 'function clip(') + '\n' + line(hub, 'const meetingDate =') + '\n' + cut(hub, 'const isPushed =', 'const openActions') +
    cut(hub, 'function undoClose(', 'async function saveOutcome(') + cut(hub, 'async function reopenItem(', '/* the sheet behind') + '\nthis.H = { S, plain, openInbox, pushedInbox, closedInbox, quickResolve, undoClose, reopenItem, sent: () => sent };', hctx);
  const H = hctx.H, load = () => { H.S.inbox = Object.fromEntries([...db].filter(([k]) => k.startsWith('mtgInbox/')).map(([k, v]) => [k.split('/')[1], H.plain(structuredClone(v), true)]).filter(([, v]) => v)); H.S.meeting = structuredClone(db.get('mtgMeetings/' + mtg)); };
  const ids = x => Array.from(x, y => y[0]).sort(), snap = () => J([...db].filter(([k]) => /^mtg/.test(k)).sort());
  load(); assert.deepEqual(ids(H.openInbox()), ['-A', '-B', '-C']);

  // words that fit no topic, or several, or none said: nothing changes
  const s0 = snap();
  const no = await tool('meeting_topic_off', { topic: 'winding materials' }); assert.match(no.error, /No open topic fits/); assert.equal(no.openTopics.length, 4);
  const two = await tool('meeting_topic_off', { topic: 'the protocol' }); assert.match(two.error, /More than one/); assert.equal(two.fits.length, 2);
  for (const topic of ['', '   ', 'the', 'old trays', '-- !!']) assert.ok((await tool('meeting_topic_off', { topic })).error, topic); assert.deepEqual(snap(), s0);

  // off: the same three fields the Hub's button writes, the rest of the topic and the other topics as they were
  const off = await tool('meeting_topic_off', { topic: 'MARPE protocols' }); assert.equal(off.off, true); assert.equal(off.topic, MARPE); assert.deepEqual(off.stillOnTheAgenda, ['Change whitening material (follow protocol)', 'Check for Finish/Finish - Verbiage']);
  await H.quickResolve('-A'); const want = J(H.sent()), got = db.get('mtgInbox/-A'), wo = want['inbox/-A/outcome'];
  assert.equal(got.status, want['inbox/-A/status']); assert.equal(want['inbox/-A/pushUntil'], null); assert.ok(!('pushUntil' in got));
  assert.ok(Math.abs(got.outcome.at - wo.at) < 5000); assert.deepEqual(J(Object.assign({}, got.outcome, { at: 0 })), Object.assign({}, wo, { at: 0 }));
  { const was = J(s0.find(([k]) => k === 'mtgInbox/-A')[1]), is = J(got); ['status', 'outcome', '_up', '_by'].forEach(k => { delete was[k]; delete is[k]; }); assert.deepEqual(is, was); assert.equal(got._by, 'own'); }
  assert.deepEqual(snap().filter(([k]) => k !== 'mtgInbox/-A'), s0.filter(([k]) => k !== 'mtgInbox/-A'));
  load(); assert.deepEqual(ids(H.openInbox()), ['-B', '-C']); assert.ok(ids(H.closedInbox()).includes('-A'));
  assert.deepEqual((await tool('meetings')).meetings.find(x => x.date === mtg).waitingTopics.includes(MARPE), false);
  assert.match((await tool('meeting_topic_off', { topic: MARPE })).error, /No open topic/); // (already off)
  // the Hub's own Reopen works on it
  await H.reopenItem('-A'); assert.equal(H.sent()['inbox/-A/status'], 'open');

  // with what came of it; someone else's topic; then back, whole, also when Firestore gives fields in another order
  const w = await tool('meeting_topic_off', { topic: 'whitening material', outcome: ' Already  figured it out @Gwen ' }); assert.equal(w.raisedBy, 'Gwen Rodis'); assert.equal(db.get('mtgInbox/-B').outcome.text, 'Already figured it out Gwen');
  assert.match((await tool('undo_change', { request: off.request, confirmed: false })).error, /confirm/);
  { const x = db.get('mtgInbox/-A'); x.outcome = Object.fromEntries(Object.entries(x.outcome).reverse()); db.set('mtgInbox/-A', Object.fromEntries(Object.entries(x).reverse())); }
  const back = await tool('undo_change', { request: off.request, confirmed: true }); assert.equal(back.note, 'It is back on the agenda.');
  { const strip = o => Object.fromEntries(Object.entries(J(o)).filter(([k]) => !/^_/.test(k)).sort()); assert.deepEqual(strip(db.get('mtgInbox/-A')), strip(s0.find(([k]) => k === 'mtgInbox/-A')[1])); }
  load(); assert.deepEqual(ids(H.openInbox()), ['-A', '-C']);
  assert.match((await tool('undo_change', { request: off.request, confirmed: true })).error, /already back/); assert.match((await tool('undo_change', { request: back.request, confirmed: true })).error, /already an undo/);
  // someone wrote on the outcome in the Hub since: left alone
  db.get('mtgInbox/-B').outcome.text = 'New gel ordered'; assert.match((await tool('undo_change', { request: w.request, confirmed: true })).error, /left alone/); assert.equal(db.get('mtgInbox/-B').status, 'closed');
  // one pushed to a later meeting can go too, and comes back still pushed
  const sm = await tool('meeting_topic_off', { topic: 'summer hours' }); assert.ok(sm.off); await tool('undo_change', { request: sm.request, confirmed: true }); assert.equal(db.get('mtgInbox/-D').pushUntil, plus(60));

  // someone edits it in the Hub at the same moment: their edit stays, the topic stays, nothing is logged
  const real = store.commit, logs = () => [...db.keys()].filter(k => k.startsWith('cxlog/')).length, l0 = logs();
  store.commit = async x => { db.get('mtgInbox/-C').text = 'Check for Finish - wording'; ver.set('mtgInbox/-C', ++tick); return real.call(store, x); };
  assert.match((await tool('meeting_topic_off', { topic: 'finish verbiage' })).error, /a moment ago/); store.commit = real;
  assert.equal(db.get('mtgInbox/-C').status, 'open'); assert.equal(db.get('mtgInbox/-C').text, 'Check for Finish - wording'); assert.equal(logs(), l0);
  // a running meeting's topics are left to the Run screen
  db.get('mtgMeetings/' + mtg).run = { live: true, startedAt: 100, queue: ['i:-A', 'wrap'] };
  assert.match((await tool('meeting_topic_off', { topic: 'marpe' })).error, /Run screen/); assert.equal(db.get('mtgInbox/-A').status, 'open'); delete db.get('mtgMeetings/' + mtg).run;
  // one Claude added comes off the same way, and can be put back
  const ad = await tool('meeting_topic_add', { topic: 'Scrub colors' }), so = await tool('meeting_topic_off', { topic: 'scrub color' }); assert.ok(so.off); assert.match((await tool('undo_change', { request: ad.request, confirmed: true })).error, /changed or handled/);
  await tool('undo_change', { request: so.request, confirmed: true }); assert.equal((await tool('undo_change', { request: ad.request, confirmed: true })).status, 'done');
  const ch = (await tool('recent_changes')).changes.map(c => c.change); assert.ok(['added to the agenda', 'taken off the agenda', 'put back on the agenda'].every(x => ch.includes(x)));
  ok('Staff Meeting Hub: a topic taken off on his ask is closed as the Hub closes it, never deleted, only when it is clear which, and undone whole');
}
{ // Staff Meeting Hub: tags on agenda topics are the Hub's own (its list, its rules, its picker's write), set only on his ask, undone whole
  const hub = fs.readFileSync(repo + 'staff-meeting.html', 'utf8'), layer = fs.readFileSync(repo + 'nlo-meeting-db.js', 'utf8'), mine = fs.readFileSync(here + '../agenda.mjs', 'utf8');
  const cut = (src, a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return src.slice(i, j); };
  const line = (src, a) => cut(src, a, '\n'), J = x => JSON.parse(JSON.stringify(x));
  // the list, a topic's tags and the suggestion rules: the same text in the Hub's page and here
  assert.equal(cut(mine, 'const DEFAULT_TAGS = [', 'export { DEFAULT_TAGS'), cut(hub, 'const DEFAULT_TAGS = [', 'const tags = () =>'));
  [...db.keys()].filter(k => /^mtg(Inbox|Meetings|State)\/|^cxlog\//.test(k)).forEach(k => db.delete(k));
  const mtg = plus(12); db.set('mtgState/current', { id: mtg }); db.set('mtgMeetings/' + mtg, { meta: { date: mtg, title: 'Monthly Staff Meeting', status: 'collecting' } });
  const put = (id, o) => { db.set('mtgInbox/' + id, Object.assign({ cat: 'action', auto: true, personId: 's_amir', name: 'Dr. Amir Test', via: 'claude', status: 'open', star: false, parked: 0, createdAt: 5, _up: 5, _by: 's1' }, o)); ver.set('mtgInbox/' + id, ++tick); };
  const EDGE = ['merge duplicate responsible parties', 'fix the old contract dates', 'close out finished patients', 'tidy the referral list', 'check the recall list'].map(x => 'Clean Edge data: ' + x);
  EDGE.forEach((t, i) => put('-E' + i, { text: t, createdAt: 10 + i })); put('-M', { text: 'Protocol change for MARPE', cat: 'issue', star: true, tags: ['clinical'] }); put('-P', { text: 'Summer hours', cat: 'suggestion', pushUntil: plus(60) });
  put('-Z', { text: 'Old one', status: 'closed', outcome: { type: 'covered', at: 7 }, tags: ['team'] }); put('-K', { text: 'Great job at the open house', cat: 'kudos', tags: ['marketing'] });
  // the Hub's own code, as its page runs it, its writes caught
  const hctx = vm.createContext({ Math, Object, Number, String, Array, RegExp, Set, JSON, isFinite, Date, console, Promise });
  vm.runInContext("const STAMPS = ['_up', '_by']; const S = { inbox: {}, actions: {}, meeting: null, config: {} }; let sent = null, made = null; const P = (...a) => a.join('/'), up = async m => { sent = m; }, toast = () => {}, newKey = () => 'k', db = { ref: () => ({ set: async v => { made = v; } }) };\n" +
    'const todayYmd = () => ' + JSON.stringify(today) + ';\n' + cut(layer, 'function plain(v', 'function getIn') + line(hub, 'function arrOf(') + '\n' + line(hub, 'const entriesOf') + '\n' + line(hub, 'function clip(') + '\n' + cut(hub, 'const CATS = {', 'function catPill') +
    cut(hub, 'const DEFAULT_TAGS = [', 'const tags = () =>') + cut(hub, 'function setItemTags(', 'function itemTagsSheet(') + line(hub, 'const meetingDate =') + '\n' + cut(hub, 'const isPushed =', 'const pushedInbox') + line(hub, 'const byStarThenOld') + '\n' + cut(hub, 'const byTagOrder =', 'RENDER.inbox') +
    'const sortActions = x => x, openActions = () => [], snapHasNumbers = () => true, snapHasTeam = () => true, okey = k => k;\n' + cut(hub, 'function buildQueue(', 'function snapshotNow') + cut(hub, 'async function addInbox(', 'function capAdd') +
    '\nthis.H = { S, plain, tagList, tagsOf, guessTags, tagGroups, valueList, valueOf, guessValue, valueGroups, setItemTags, setItemBuckets, addInbox, openInbox, buildQueue, sent: () => sent, made: () => made };', hctx);
  const H = hctx.H, load = () => { H.S.inbox = Object.fromEntries([...db].filter(([k]) => k.startsWith('mtgInbox/')).map(([k, v]) => [k.split('/')[1], H.plain(structuredClone(v), true)]).filter(([, v]) => v)); H.S.meeting = structuredClone(db.get('mtgMeetings/' + mtg)); const c = db.get('mtgState/config'); H.S.config = c ? H.plain(structuredClone(c), true) : {}; };
  const snap = () => J([...db].filter(([k]) => /^mtg/.test(k)).sort()), logs = () => [...db.keys()].filter(k => k.startsWith('cxlog/')).length;
  load();
  // the same list and the same suggestions, side by side: the starting eight, then a list Dr. A changed
  const LISTS = [undefined, {}, { tags: 'x' }, { tags: { financial: { name: ' Money  matters ', order: 2, c: 11 }, ins: { name: 'Insurance', order: 0, c: -3, words: 'eob, claim, delta dental' }, old: { name: 'Old', order: 1, retired: true }, 'Bad Id': { name: 'x' }, empty: { name: ' ' }, clinical: { name: 'Clinical', order: 3 } } }];
  const SAY = EDGE.concat(['Statements are going out late', 'Phones are not being answered at lunch', 'Too many no-shows on Mondays', 'Instagram contest for March', 'PTO requests need 2 weeks notice', 'Team lead for the clinic', '3D printer resin is low', 'Delta Dental claims are slow', 'EOBs piling up', 'money matter', 'old stuff', 'Whitening trays', 'What if we close at 4 on Thursdays', '$500 budget for the holiday party', 'New patient card policy: paper only', '']);
  LISTS.forEach(cfg => { const a = AGX.tagList(cfg), b = J(H.tagList(cfg)); assert.deepEqual(J(a), b); SAY.forEach(x => assert.deepEqual(AGX.guessTags(x, a), Array.from(H.guessTags(x, H.tagList(cfg))), x)); });
  assert.deepEqual(AGX.tagList().map(t => t.name), ['Financial', 'Front desk', 'Scheduling', 'New patients', 'Clinical', 'Lab', 'Marketing', 'Team']);
  assert.deepEqual(AGX.tagList(LISTS[3]).map(t => [t.id, t.name, t.c, t.retired]), [['ins', 'Insurance', 5, false], ['old', 'Old', 0, true], ['financial', 'Money matters', 3, false], ['clinical', 'Clinical', 0, false]]);
  assert.deepEqual(AGX.guessTags('EOBs piling up', AGX.tagList(LISTS[3])), ['ins']); assert.deepEqual(AGX.guessTags('Statements are going out late', AGX.tagList(LISTS[3])), []); // (a renamed tag keeps only its own name and words)
  assert.deepEqual(AGX.tagsOf({ tags: { 0: 'team', 1: 'nope', 2: 'financial' } }, AGX.tagList()).map(t => t.id), ['financial', 'team']);

  // meetings: the list, each waiting topic, and the same topics by tag
  const m0 = await tool('meetings'), c0 = m0.meetings.find(x => x.date === mtg);
  assert.deepEqual(m0.tags, AGX.tagList().map(t => t.name)); assert.equal(c0.waitingTopics.length, 8); assert.deepEqual(c0.waitingByTag, { Clinical: ['Protocol change for MARPE'], Marketing: ['Great job at the open house'], 'No tag': EDGE.concat(['Summer hours']) });

  // First use (Amir, 27 Dec 2026): the five "Clean Edge data:" topics tagged Financial, one call each; only `tags` changes
  const s0 = snap();
  for (const [i, t] of EDGE.entries()) {
    const r = await tool('meeting_topic_tags', { topic: t, add: ['financial'.replace(/^f/, 'F')] }); assert.equal(r.changed, true); assert.equal(r.topic, t); assert.deepEqual(r.tags, ['Financial']); assert.deepEqual(r.tagsBefore, []);
    const got = db.get('mtgInbox/-E' + i), was = J(s0.find(([k]) => k === 'mtgInbox/-E' + i)[1]), is = J(got); assert.deepEqual(is.tags, ['financial']); assert.equal(got._by, 'own');
    ['tags', '_up', '_by'].forEach(k => { delete was[k]; delete is[k]; }); assert.deepEqual(is, was);
    // exactly what the Hub's own picker writes for the same pick
    load(); await H.setItemTags('-E' + i, ['financial']); assert.deepEqual(J(H.sent()), { ['inbox/-E' + i + '/tags']: ['financial'] });
  }
  assert.deepEqual(snap().filter(([k]) => !/^mtgInbox\/-E/.test(k)), s0.filter(([k]) => !/^mtgInbox\/-E/.test(k))); assert.equal(logs(), 5);
  assert.ok(!JSON.stringify([...db].filter(([k]) => k.startsWith('cxlog/'))).includes('Edge')); // (sealed)
  const c1 = (await tool('meetings')).meetings.find(x => x.date === mtg); assert.deepEqual(c1.waitingByTag.Financial, EDGE); assert.deepEqual(c1.waitingByTag['No tag'], ['Summer hours']);
  // the Hub pulls them together: its "By tag" agenda, and a meeting run by tag takes them back to back
  load(); const g = Array.from(H.tagGroups(H.openInbox()), x => [x[0] ? x[0].name : 'No tag', Array.from(x[1], y => y[0])]);
  assert.deepEqual(g, [['Financial', ['-E0', '-E1', '-E2', '-E3', '-E4']], ['Clinical', ['-M']], ['Marketing', ['-K']]]);
  assert.deepEqual(Array.from(H.buildQueue({}, 'tag')), ['numbers', 'i:-E0', 'i:-E1', 'i:-E2', 'i:-E3', 'i:-E4', 'i:-M', 'team', 'i:-K', 'wrap']);
  assert.deepEqual(Array.from(H.buildQueue({})), ['numbers', 'i:-M', 'i:-E0', 'i:-E1', 'i:-E2', 'i:-E3', 'i:-E4', 'team', 'i:-K', 'wrap']); // (by section: as before)

  // more than one tag, in the list's order whatever the order said; taking one off; the last one off leaves no field
  const two = await tool('meeting_topic_tags', { topic: 'marpe', add: ['team', 'Front Desk'] }); assert.deepEqual(two.tags, ['Front desk', 'Clinical', 'Team']); assert.deepEqual(two.tagsBefore, ['Clinical']); assert.deepEqual(db.get('mtgInbox/-M').tags, ['front_desk', 'clinical', 'team']);
  const swap = await tool('meeting_topic_tags', { topic: 'marpe', add: ['lab'], remove: ['Team', 'front desk'] }); assert.deepEqual(swap.tags, ['Clinical', 'Lab']);
  assert.equal((await tool('meeting_topic_tags', { topic: 'marpe', add: ['Clinical', 'new patient'] })).tags.join(), 'New patients,Clinical,Lab');
  assert.match((await tool('meeting_topic_tags', { topic: 'marpe', add: ['Team', 'Marketing'] })).error, /up to 4 tags/); assert.deepEqual(db.get('mtgInbox/-M').tags, ['new_patients', 'clinical', 'lab']);
  const none = await tool('meeting_topic_tags', { topic: 'marpe', remove: ['Clinical', 'Lab', 'New patients'] }); assert.deepEqual(none.tags, []); assert.match(none.note, /no tags now/); assert.ok(!('tags' in db.get('mtgInbox/-M')));
  load(); await H.setItemTags('-M', []); assert.deepEqual(J(H.sent()), { 'inbox/-M/tags': null }); // (the Hub takes the field off too)
  // a topic pushed to a later meeting can be tagged too; a closed one is not on the agenda
  assert.deepEqual((await tool('meeting_topic_tags', { topic: 'summer hours', add: ['Scheduling'] })).tags, ['Scheduling']); assert.match((await tool('meeting_topic_tags', { topic: 'Old one', add: ['Team'] })).error, /No open topic/);

  // nothing changes: no tag said, a tag that isn't on the list (tags are never made here), the same tag both ways, words that fit none or several, the tags it already has
  const s1 = snap(), l1 = logs();
  assert.match((await tool('meeting_topic_tags', { topic: 'marpe' })).error, /which tag/); assert.match((await tool('meeting_topic_tags', { topic: 'marpe', add: [' '] })).error, /which tag/);
  const bad = await tool('meeting_topic_tags', { topic: 'marpe', add: ['Financial', 'Hygiene'] }); assert.match(bad.error, /No such tag: Hygiene\..*Financial, Front desk, Scheduling, New patients, Clinical, Lab, Marketing, Team.*Nothing was changed/);
  assert.match((await tool('meeting_topic_tags', { topic: 'marpe', add: ['Lab'], remove: ['lab'] })).error, /both add and remove/);
  assert.match((await tool('meeting_topic_tags', { topic: 'winding materials', add: ['Lab'] })).error, /No open topic fits/); const many = await tool('meeting_topic_tags', { topic: 'clean edge data', add: ['Lab'] }); assert.match(many.error, /More than one/); assert.equal(many.fits.length, 5);
  assert.match((await tool('meeting_topic_tags', { topic: '', add: ['Lab'] })).error, /which topic/);
  const same = await tool('meeting_topic_tags', { topic: EDGE[0], add: ['Financial'] }); assert.equal(same.changed, false); assert.deepEqual(same.tags, ['Financial']);
  assert.equal((await tool('meeting_topic_tags', { topic: EDGE[0], remove: ['Lab'] })).changed, false); assert.deepEqual(snap(), s1); assert.equal(logs(), l1);
  // someone edits the topic in the Hub at the same moment: their edit stays, the tags stay, nothing is logged
  const real = store.commit; store.commit = async x => { db.get('mtgInbox/-E1').text = EDGE[1] + ' (by March)'; ver.set('mtgInbox/-E1', ++tick); return real.call(store, x); };
  assert.match((await tool('meeting_topic_tags', { topic: EDGE[1], add: ['Team'] })).error, /a moment ago/); store.commit = real; assert.deepEqual(db.get('mtgInbox/-E1').tags, ['financial']); assert.equal(db.get('mtgInbox/-E1').text, EDGE[1] + ' (by March)'); assert.equal(logs(), l1);
  // the tags and their log line go in together or not at all
  store.commit = async w => { assert.deepEqual(w.map(x => x.path.split('/')[0]).sort(), ['cxlog', 'mtgInbox']); assert.deepEqual(w.find(x => x.path.startsWith('mtgInbox/')).mask, ['tags', 'value', '_by']); const e = new Error('firestore 503'); e.status = 503; throw e; };
  assert.equal((await call('tools/call', { name: 'meeting_topic_tags', arguments: { topic: EDGE[2], add: ['Team'] } })).isError, true); store.commit = real; assert.deepEqual(db.get('mtgInbox/-E2').tags, ['financial']);

  // undo: only with confirmed; the tags it had go back (also when Firestore gives the record back in another order); changed since: left alone
  assert.match((await tool('undo_change', { request: swap.request, confirmed: false })).error, /confirm/);
  const tm = await tool('meeting_topic_tags', { topic: EDGE[3], add: ['Team'], remove: ['Financial'] }); assert.deepEqual(db.get('mtgInbox/-E3').tags, ['team']);
  db.set('mtgInbox/-E3', Object.fromEntries(Object.entries(db.get('mtgInbox/-E3')).reverse()));
  const un = await tool('undo_change', { request: tm.request, confirmed: true }); assert.equal(un.status, 'done'); assert.deepEqual(un.tags, ['Financial']); assert.deepEqual(db.get('mtgInbox/-E3').tags, ['financial']);
  assert.match((await tool('undo_change', { request: un.request, confirmed: true })).error, /already an undo.*meeting_topic_tags/); assert.match((await tool('undo_change', { request: tm.request, confirmed: true })).error, /core value or tags since/);
  const t4 = await tool('meeting_topic_tags', { topic: EDGE[4], add: ['Lab'] }); db.get('mtgInbox/-E4').tags = ['financial', 'lab', 'team']; // (someone added Team in the Hub)
  assert.match((await tool('undo_change', { request: t4.request, confirmed: true })).error, /left alone/); assert.deepEqual(db.get('mtgInbox/-E4').tags, ['financial', 'lab', 'team']);
  // undoing the tag that took the last one off... and the one that put the first one on (no field again)
  const un2 = await tool('undo_change', { request: none.request, confirmed: true }); assert.deepEqual(un2.tags, ['New patients', 'Clinical', 'Lab']); assert.deepEqual(db.get('mtgInbox/-M').tags, ['new_patients', 'clinical', 'lab']);
  const first = (await tool('recent_changes', { limit: 100 })).changes.filter(c => c.topic === EDGE[0] && c.change === 'tags changed'); assert.equal(first.length, 1);
  await tool('undo_change', { request: first[0].request, confirmed: true }); assert.ok(!('tags' in db.get('mtgInbox/-E0')));
  const ch = (await tool('recent_changes', { limit: 100 })).changes.filter(c => c.app === 'Staff Meeting Hub').map(c => c.change); assert.ok(ch.includes('tags changed') && ch.includes('tags put back'));

  // a new topic with tags: named (by name, any case), none ([]), suggested by the Hub's rules (left out); the record is the Hub's own
  const n0 = [...db.keys()].filter(k => k.startsWith('mtgInbox/')).length, keyOf = t => [...db.keys()].find(k => k.startsWith('mtgInbox/') && db.get(k).text === t);
  const a1 = await tool('meeting_topic_add', { topic: 'Clean Edge data: archive inactive employers', tags: ['FINANCIAL', 'front desk'] }); assert.equal(a1.added, true); assert.deepEqual(a1.tags, ['Financial', 'Front desk']); assert.equal(a1.tagsFrom, 'as asked');
  load(); await H.addInbox(a1.topic, 'action', { id: 's_amir', name: 'Dr. Amir Test' }, true, 'claude', ['financial', 'front_desk']);
  { const rec = H.plain(structuredClone(db.get(keyOf(a1.topic))), true); assert.equal(JSON.stringify(Object.assign({}, rec, { createdAt: 0, cat: 'action' })), JSON.stringify(Object.assign({}, H.made(), { createdAt: 0 }))); }
  const a2 = await tool('meeting_topic_add', { topic: 'Statements are going out late', tags: [] }); assert.deepEqual(a2.tags, []); assert.equal(a2.tagsFrom, undefined); assert.ok(!('tags' in db.get(keyOf(a2.topic))));
  const a3 = await tool('meeting_topic_add', { topic: 'Phones are not being answered at lunch' }); assert.deepEqual(a3.tags, ['Front desk']); assert.match(a3.tagsFrom, /keyword rules/); assert.deepEqual(db.get(keyOf(a3.topic)).tags, ['front_desk']);
  const a4 = await tool('meeting_topic_add', { topic: 'Why are we doing this?' }); assert.deepEqual(a4.tags, []); assert.ok(!('tags' in db.get(keyOf(a4.topic))));
  assert.match((await tool('meeting_topic_add', { topic: 'Sealants', tags: ['Hygiene'] })).error, /No such tag: Hygiene/); assert.match((await tool('meeting_topic_add', { topic: 'Sealants', tags: ['Lab', 'Team', 'Clinical', 'Financial', 'Marketing'] })).error, /up to 4|must NOT have more than 4|maxItems/i);
  assert.equal([...db.keys()].filter(k => k.startsWith('mtgInbox/')).length, n0 + 4);
  assert.deepEqual((await tool('meeting_topic_add', { topic: a1.topic })).tags, ['Financial', 'Front desk']); // (already there: its tags are read back)
  // undoing the add takes the tagged topic off; once its tags were changed since, it is left alone
  assert.equal((await tool('undo_change', { request: a3.request, confirmed: true })).status, 'done'); await tool('meeting_topic_tags', { topic: a1.topic, remove: ['Front desk'] }); assert.match((await tool('undo_change', { request: a1.request, confirmed: true })).error, /changed or handled/);

  // ----- core values: the big buckets (Amir: "the four core values are the bigger buckets ... so I want both") -----
  { // the same four and the same suggestions as the Hub, side by side; a reworded name keeps its place
    const VC = [undefined, {}, { values: 'x' }, { values: { finish: { name: ' Great  Results ', words: 'debond, smile reveal' }, nope: { name: 'x' }, communication: { words: 'weave' } } }];
    const VSAY = SAY.concat(['Coffee bar needs restocking for parents', 'Morning huddle keeps starting late', 'Cadence checklists are not getting done', 'Debond photos are being skipped', 'Greeting patients by name at check-in', 'Hand-off notes to the next assistant', 'smile reveal day', 'great results!', 'Weave texts', 'accountability for the lab']);
    VC.forEach(cfg => { const a = AGX.valueList(cfg); assert.deepEqual(J(a), J(H.valueList(cfg))); VSAY.forEach(x => assert.equal(AGX.guessValue(x, a), H.guessValue(x, H.valueList(cfg)), x)); });
    assert.deepEqual(AGX.valueList().map(v => v.name), ['Great Finish', 'Great Hospitality', 'Great Accountability', 'Great Communication']);
    assert.deepEqual(AGX.valueList(VC[3]).map(v => v.id + ':' + v.name), ['finish:Great Results', 'hospitality:Great Hospitality', 'accountability:Great Accountability', 'communication:Great Communication']);
    assert.equal(AGX.guessValue('Morning huddle keeps starting late', AGX.valueList()), 'communication'); assert.equal(AGX.guessValue('Why are we doing this?', AGX.valueList()), '');
    assert.equal(AGX.valueOf({ value: 'hospitality' }, AGX.valueList()).name, 'Great Hospitality'); assert.equal(AGX.valueOf({ value: 'nope' }, AGX.valueList()), null);
    const m = await tool('meetings'), c = m.meetings.find(x => x.date === mtg); assert.deepEqual(m.coreValues, ['Great Finish', 'Great Hospitality', 'Great Accountability', 'Great Communication']); assert.deepEqual(Object.keys(c.waitingByCoreValue), ['None yet']);
    // set on his ask, by name (the word after Great is enough), with or without tags in the same call; only the two fields
    const sv = snap(), k2 = 'mtgInbox/-E2', was2 = J(db.get(k2));
    const r = await tool('meeting_topic_tags', { topic: EDGE[2], core_value: 'accountability' }); assert.equal(r.changed, true); assert.equal(r.coreValue, 'Great Accountability'); assert.equal(r.coreValueBefore, 'none yet'); assert.deepEqual(r.tags, ['Financial']); assert.match(r.note, /core value is set/);
    { const is = J(db.get(k2)); assert.equal(is.value, 'accountability'); assert.deepEqual(is.tags, was2.tags); ['value', '_up', '_by'].forEach(k => { delete is[k]; delete was2[k]; }); assert.deepEqual(is, was2); }
    assert.deepEqual(snap().filter(([k]) => k !== k2), sv.filter(([k]) => k !== k2));
    load(); await H.setItemBuckets('-E2', ['financial'], 'accountability'); assert.deepEqual(J(H.sent()), { 'inbox/-E2/tags': ['financial'], 'inbox/-E2/value': 'accountability' }); // (the Hub's picker writes the same two fields)
    const both = await tool('meeting_topic_tags', { topic: 'marpe', core_value: 'Great Finish', add: ['Team'], remove: ['Lab'] }); assert.equal(both.coreValue, 'Great Finish'); assert.deepEqual(both.tags, ['New patients', 'Clinical', 'Team']); assert.match(both.note, /core value and tags are set/);
    assert.equal(db.get('mtgInbox/-M').value, 'finish'); assert.deepEqual(db.get('mtgInbox/-M').tags, ['new_patients', 'clinical', 'team']);
    assert.equal((await tool('meeting_topic_tags', { topic: EDGE[2], core_value: 'GREAT accountability' })).changed, false);
    assert.match((await tool('meeting_topic_tags', { topic: EDGE[2], core_value: 'Great Teamwork' })).error, /No such core value: Great Teamwork\. The four are: Great Finish, Great Hospitality, Great Accountability, Great Communication/); assert.equal(db.get(k2).value, 'accountability');
    // meetings puts the topics under the four, in their order; the Hub groups and runs them the same way
    const c2 = (await tool('meetings')).meetings.find(x => x.date === mtg); assert.deepEqual(Object.keys(c2.waitingByCoreValue), ['Great Finish', 'Great Accountability', 'None yet']); assert.deepEqual(c2.waitingByCoreValue['Great Accountability'], [EDGE[2]]); assert.deepEqual(c2.waitingByCoreValue['Great Finish'], ['Protocol change for MARPE']);
    load(); const vg = Array.from(H.valueGroups(H.openInbox()), x => [x[0] ? x[0].name : 'none', Array.from(x[1], y => (y[0] ? y[0].name : 'No tag') + ' ' + y[1].length)]);
    assert.deepEqual(vg.slice(0, 2), [['Great Finish', ['New patients 1']], ['Great Accountability', ['Financial 1']]]); assert.equal(vg[2][0], 'none');
    const qv = Array.from(H.buildQueue({}, 'value')); assert.deepEqual(qv.slice(0, 3), ['numbers', 'i:-M', 'i:-E2']); assert.equal(qv.filter(k => k.startsWith('i:')).length, Array.from(H.buildQueue({})).filter(k => k.startsWith('i:')).length); assert.deepEqual(qv.slice(-2), ['i:-K', 'wrap']);
    // taken off with "none"; undone: back under it; someone changed it since: left alone
    const off = await tool('meeting_topic_tags', { topic: EDGE[2], core_value: 'none' }); assert.equal(off.coreValue, 'none yet'); assert.ok(!('value' in db.get(k2))); assert.match(off.note, /no core value yet/);
    load(); await H.setItemBuckets('-E2', ['financial'], ''); assert.deepEqual(J(H.sent()), { 'inbox/-E2/tags': ['financial'], 'inbox/-E2/value': null });
    const ub = await tool('undo_change', { request: off.request, confirmed: true }); assert.equal(ub.coreValue, 'Great Accountability'); assert.equal(db.get(k2).value, 'accountability'); assert.match(ub.note, /core value is as before/);
    db.get('mtgInbox/-M').value = 'hospitality'; assert.match((await tool('undo_change', { request: both.request, confirmed: true })).error, /core value or tags since/); assert.equal(db.get('mtgInbox/-M').value, 'hospitality');
    const rows = (await tool('recent_changes', { limit: 100 })).changes.filter(x => x.app === 'Staff Meeting Hub').map(x => x.change); assert.ok(['core value changed', 'core value and tags changed', 'core value put back'].every(x => rows.includes(x)), rows.join());
    // a new topic: named, none, or suggested by the Hub's rules; the record is the Hub's own
    const n1 = await tool('meeting_topic_add', { topic: 'Sealant shelf labels', core_value: 'hospitality', tags: ['Clinical'] }); assert.equal(n1.coreValue, 'Great Hospitality'); assert.equal(n1.coreValueFrom, 'as asked'); assert.equal(db.get(keyOf(n1.topic)).value, 'hospitality');
    load(); await H.addInbox(n1.topic, 'issue', { id: 's_amir', name: 'Dr. Amir Test' }, true, 'claude', ['clinical'], 'hospitality');
    { const rec = H.plain(structuredClone(db.get(keyOf(n1.topic))), true); assert.equal(JSON.stringify(Object.assign({}, rec, { createdAt: 0, cat: 'issue' })), JSON.stringify(Object.assign({}, H.made(), { createdAt: 0 }))); }
    const n2 = await tool('meeting_topic_add', { topic: 'Morning huddle keeps starting late' }); assert.equal(n2.coreValue, 'Great Communication'); assert.match(n2.coreValueFrom, /keyword rules/);
    const n3 = await tool('meeting_topic_add', { topic: 'Cadence checklists are not getting done', core_value: 'none' }); assert.equal(n3.coreValue, 'none yet'); assert.ok(!('value' in db.get(keyOf(n3.topic))));
    const n4 = await tool('meeting_topic_add', { topic: 'Parking' }); assert.equal(n4.coreValue, 'none yet'); assert.equal(n4.coreValueFrom, undefined);
    assert.match((await tool('meeting_topic_add', { topic: 'Sealants again', core_value: 'Teamwork' })).error, /No such core value/); assert.equal((await tool('meeting_topic_add', { topic: n1.topic })).coreValue, 'Great Hospitality');
    for (const x of [n1, n2, n3, n4]) await tool('undo_change', { request: x.request, confirmed: true }); assert.ok(!keyOf(n2.topic) || !db.get(keyOf(n2.topic)).text);
  }

  // Dr. A changed the list in the Hub's Settings: his names and order; a retired tag can't be put on but stays where it is and can come off
  db.set('mtgState/config', { sources: { cadence: true }, tags: { financial: { name: 'Money', order: 1, c: 1 }, ins: { name: 'Insurance', order: 0, c: 2, words: 'eob, claims' }, lab: { name: 'Lab', order: 2, c: 2, retired: true } }, _up: 1, _by: 's1' });
  put('-L', { text: 'Printer resin', tags: ['lab', 'financial', 'clinical'] });
  const m2 = await tool('meetings'); assert.deepEqual(m2.tags, ['Insurance', 'Money']); assert.deepEqual(m2.meetings.find(x => x.date === mtg).waitingByTag.Lab, ['Clean Edge data: check the recall list', 'Printer resin']); // (a retired tag still groups the topics that have it) assert.ok(m2.meetings.find(x => x.date === mtg).waitingByTag.Money.includes(EDGE[1] + ' (by March)'));
  assert.match((await tool('meeting_topic_tags', { topic: 'printer resin', add: ['Lab'] })).error, /No such tag: Lab\. The Hub's tags are: Insurance, Money\./); assert.match((await tool('meeting_topic_tags', { topic: 'printer resin', add: ['Financial'] })).error, /No such tag/);
  const r1 = await tool('meeting_topic_tags', { topic: 'printer resin', add: ['insurance'] }); assert.deepEqual(r1.tags, ['Insurance', 'Money', 'Lab']); assert.deepEqual(db.get('mtgInbox/-L').tags, ['ins', 'financial', 'lab']); // (a tag no longer on the list is dropped, as the Hub's picker drops it)
  const r2 = await tool('meeting_topic_tags', { topic: 'printer resin', remove: ['Lab'] }); assert.deepEqual(r2.tags, ['Insurance', 'Money']);
  assert.deepEqual((await tool('meeting_topic_add', { topic: 'EOBs piling up' })).tags, ['Insurance']); assert.equal(JSON.stringify(db.get('mtgState/config')), JSON.stringify({ sources: { cadence: true }, tags: { financial: { name: 'Money', order: 1, c: 1 }, ins: { name: 'Insurance', order: 0, c: 2, words: 'eob, claims' }, lab: { name: 'Lab', order: 2, c: 2, retired: true } }, _up: 1, _by: 's1' })); // (the list itself is never written here)

  db.delete('mtgMeta/moved'); assert.match((await call('tools/call', { name: 'meeting_topic_tags', arguments: { topic: 'x', add: ['Lab'] } })).content[0].text, /old database/); db.set('mtgMeta/moved', { on: true });
  const td = (await call('tools/list', {})).tools.find(x => x.name === 'meeting_topic_tags'); assert.equal(td.annotations.readOnlyHint, false); assert.match(td.description, /his ask is the yes/); assert.deepEqual(td.inputSchema.required, ['topic']);
  ok('Staff Meeting Hub core values and tags: the Hub\'s own lists and rules word for word, a topic\'s buckets set only on his ask and only those fields, never a new tag, the five "Clean Edge data" topics pulled together under Financial, logged, undone');
}
srv.close(); console.log('all', n, 'passed');
