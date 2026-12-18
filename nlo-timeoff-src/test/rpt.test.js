/* NLO Connect's copy (rpt.js): what it holds and what it leaves out, on made-up people. Run: node test/rpt.test.js */
const { load } = require('./load');
const prelude = `
const S = { inApp: true, gotHR: true, gotReqs: true, gotRoster: true, hrRecs: new Map(), reqs: new Map(), perks: new Map(), roster: [] };
let B = null; const FB = {};
function isHR() { return true; }
function staff(sid) { return S.roster.find(r => r.sid === sid); }
function staffName(sid, fb) { const r = staff(sid); return r ? (r.role === 'owner' ? 'Dr. A' : r.name) : (fb || sid || ''); }
function allReqs() { return Array.from(S.reqs.values()); }
function allPerks() { return Array.from(S.perks.values()); }
function busyNow() { return false; }
`;
const A = load(['core.js', 'policy.js', 'rpt.js'], prelude);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : '\n       got      ' + JSON.stringify(a) + '\n       expected ' + JSON.stringify(b)));
const S = A.S, t = A.todayISO(), y = Number(t.slice(0, 4));
S.pol = A.policyOf({}); S.closed = A.makeClosed([]); S.scrubs = A.scrubsOf({}); S.blackouts = A.blackoutsOf({});
S.roster = [{ sid: 'a1', name: 'Ann Example', active: true }, { sid: 'b2', name: 'Bea Sample', active: true }, { sid: 'own', name: 'Dr. Owner', role: 'owner', active: true }];
const ann = { sid: 'a1', hire: (y - 1) + '-09-02', orient: (y - 1) + '-10-01', type: 'FT', notes: 'PRIVATE HR NOTE',
  open: { asOf: y + '-10-09', vac: 28.3, sick: 11.8, note: 'from the old app, call 352-555-1234', from: { pick: 'old' } }, ben: { celebrate: true }, adj: [{ date: y + '-10-20', b: 'vac', h: -1, note: 'fix' }] };
const bea = { sid: 'b2', hire: (y - 4) + '-04-18', type: 'FT', ben: { k401: true } };
S.hrRecs.set('a1', ann); S.hrRecs.set('b2', bea);
const r1 = { id: 'r1', sid: 'a1', type: 'vac', start: y + '-11-09', end: y + '-11-11', part: 'full', paid: true, status: 'approved', note: 'SECRET REASON',
  events: [{ a: 'ask', by: 'a1', at: Date.parse(y + '-10-01T14:00:00Z'), note: 'SECRET TOO' }], decision: { s: 'approved', by: 'own', at: Date.parse(y + '-10-02T14:00:00Z'), note: 'SECRET DECISION' } };
const r2 = { id: 'r2', sid: 'b2', type: 'medical', start: y + '-06-03', end: y + '-06-03', part: 'full', paid: true, status: 'approved', events: [] };
const r3 = { id: 'r3', sid: 'b2', type: 'vac', start: (y - 2) + '-06-03', end: (y - 2) + '-06-03', part: 'full', paid: true, status: 'approved', events: [] };
[r1, r2, r3].forEach(r => S.reqs.set(r.id, r));
S.perks.set('p1', { id: 'p1', sid: 'a1', kind: 'scrubs', year: y, pairs: 1, status: 'approved', reason: 'SECRET SCRUBS', items: [{ color: 'navy', piece: 'set', size: 'M' }], events: [{ a: 'ask', at: Date.parse(y + '-11-01T14:00:00Z') }] });
S.perks.set('f1', { id: 'f1', sid: 'a1', kind: 'form', form: 'complaint', status: 'pending', f: { text: 'SECRET FORM' } });

const b = A.toRptBody(), txt = JSON.stringify(b);
ok(b && b.app === 'nlo-timeoff' && b.v === 1 && b.asOf === t, 'it says what it is and when');
ok(!/SECRET|PRIVATE|352-555|complaint/.test(txt), 'request notes, decision notes, HR notes, scrubs reasons, forms and phone numbers stay out');
const pa = b.people.find(p => p.name === 'Ann Example'), pb = b.people.find(p => p.name === 'Bea Sample');
const L = A.ledger(ann, [r1], S.pol, S.closed, t);
eq(pa.balances, { asOf: t, vacation: L.vac, sick: L.sick }, 'balances today are the ledger’s');
eq(pa.opening, { asOf: y + '-10-09', vacation: 28.3, sick: 11.8, note: 'from the old app, call [phone]', picked: 'old' }, 'the opening balance, its note (phone taken out) and where it came from');
eq(pa.adjustments, [{ date: y + '-10-20', from: 'vacation', hours: -1, note: 'fix' }], 'adjustments');
ok(pa.statement[0].what === 'opening balance' && pa.statement.some(e => e.what === 'time off' && e.request === 'r1'), 'the statement starts at the opening balance and shows the time off');
ok(pa.benefits.celebratePrimaryCare.enrolled && !pa.benefits.k401.enrolled && pa.benefits.k401.eligibleFrom === y + '-09-02', 'Celebrate and the 401(k)');
eq([pa.benefits.scrubs.usedThisYear, pa.benefits.scrubs.leftThisYear, pa.benefits.scrubs.requests[0].items], [1, 1, ['Navy · top and bottom · M']], 'scrubs used, left and what was asked for');
ok(pb.tier.name === 'Silver' && pb.benefits.k401.enrolled && pb.benefits.k401.eligibleNow, 'Bea: Silver, in the 401(k)');
const q1 = b.requests.find(r => r.id === 'r1'), q2 = b.requests.find(r => r.id === 'r2');
eq([q1.name, q1.kind, q1.hours, q1.comesFrom, q1.decided.by, q1.asked], ['Ann Example', 'Vacation', 25.5, 'vacation', 'Dr. A', y + '-10-01'], 'a request: who, kind, hours, balance, who decided, when asked');
ok(t > y + '-11-11' ? q1.counted.vacation === 25.5 : q1.counted.stillToCome === 25.5, '…and how its hours were counted');
eq([q2.kind, q2.comesFrom], ['Medical appointment', 'sick leave'], 'a medical appointment comes out of sick leave');
ok(!b.requests.some(r => r.id === 'r3'), 'requests from before Jan 1 last year are left out');
ok(b.policy.tiers.length === 5 && b.policy.comesFrom.find(x => x.kind === 'Family emergency').from === 'sick leave' && b.policy.closures.some(c => c.date === A.thanksgiving(y)), 'the policy, with routes and closures');
const ye = A.ledger(ann, [r1], S.pol, S.closed, (y + 1) + '-01-01').payouts.find(x => x.year === y) || { vac: 0 };
ok(pa.yearEnd.vacationToPay === ye.vac, 'the year-end figure matches Year end');
ok(txt.length < 200000, 'small');
S.gotHR = false; ok(A.toRptBody() === null, 'nothing until the HR records are read');
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
