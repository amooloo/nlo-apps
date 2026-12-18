/* Unit tests: the policy — office days and closures, hours, tiers, the ledger (accruals, time off, shortfalls, year end,
   adjustments, orientation, part-time), previews, warnings and blocks, payroll, benefits, and the old Sheet's arithmetic.
   Made-up people only. Run: node test/unit.test.js */
const { load } = require('./load');
const A = load(['core.js', 'policy.js']);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : '\n       got      ' + JSON.stringify(a) + '\n       expected ' + JSON.stringify(b)));
const section = s => console.log('# ' + s);
const pol = A.policyOf({}), closed = A.makeClosed([]);
const R = (o) => Object.assign({ id: 'r' + Math.random().toString(36).slice(2, 8), status: 'approved', type: 'vac', paid: true, part: 'full' }, o);

section('Office days, holidays, closures');
eq(A.fixedHolidays(2026).map(h => h.date), ['2026-01-01', '2026-05-25', '2026-07-04', '2026-09-07', '2026-11-25', '2026-11-26', '2026-11-27', '2026-12-25'], '2026 handbook holidays');
eq(A.thanksgiving(2027), '2027-11-25', 'Thanksgiving 2027');
ok(A.isOfficeDay('2026-10-26', closed) && A.isOfficeDay('2026-10-29', closed), 'Mon and Thu are office days');
ok(!A.isOfficeDay('2026-10-30', closed) && !A.isOfficeDay('2026-10-31', closed) && !A.isOfficeDay('2026-11-01', closed), 'Fri, Sat, Sun are not');
ok(!A.isOfficeDay('2026-11-25', closed) && A.closed === undefined, 'the day before Thanksgiving is closed');
const cl2 = A.makeClosed([{ date: '2026-12-28', label: 'Christmas week' }]);
ok(!A.isOfficeDay('2026-12-28', cl2) && cl2('2026-12-28') === 'Christmas week' && A.isOfficeDay('2026-12-28', closed), 'a custom closure is skipped (and only where it’s set)');
eq(A.nextOfficeDay('2026-11-25', closed), '2026-11-30', 'next office day after the Wednesday before Thanksgiving is the Monday after');

section('Hours of a request (the review’s examples)');
eq(A.reqHours(R({ start: '2026-10-26', end: '2026-10-30' }), closed, pol), 34, 'a Mon–Fri week off: 4 office days = 34 h');
eq(A.oldScriptHours('2026-10-26', '2026-10-30', 'Full Day'), 42.5, '…the old 6 AM script took 42.5 h');
eq(A.reqHours(R({ start: '2026-11-23', end: '2026-11-27' }), closed, pol), 17, 'Thanksgiving week Mon–Fri: 17 h');
eq(A.oldScriptHours('2026-11-23', '2026-11-27', 'Full Day'), 42.5, '…the old script: 42.5 h');
eq(A.reqHours(R({ start: '2026-10-27', end: '2026-10-27', part: 'am' }), closed, pol), 4.25, 'one morning: 4.25 h');
eq(A.oldScriptHours('2026-10-27', '2026-10-27', 'Morning (AM)'), 8.5, '…the old script: 8.5 h');
eq(A.reqHours(R({ start: '2026-10-27', end: '2026-10-27', part: 'h2' }), closed, pol), 2, 'a 2-hour appointment: 2 h');
eq(A.oldScriptHours('2026-10-27', '2026-10-27', '2 Hours'), 8.5, '…the old script: 8.5 h');
eq(A.reqHours(R({ start: '2026-10-26', end: '2026-10-29', part: 'pm' }), closed, pol), 17, 'four afternoons: 17 h');
eq(A.reqHours(R({ start: '2026-10-30', end: '2026-11-01' }), closed, pol), 0, 'Fri–Sun: no office days');

section('Specific times (Dr. A, 14 Oct 2026: the front desk needs to know exactly when)');
eq(['14:00', '09:15', '12:00', '00:30', '19:00'].map(t => A.fmtClock(t)), ['2:00 PM', '9:15 AM', '12:00 PM', '12:30 AM', '7:00 PM'], 'times of day read the American way');
eq([A.fmtClock('14:00', true), A.fmtClock('14:30', true), A.fmtClock('9:00'), A.fmtClock('25:00')], ['2 PM', '2:30 PM', '', ''], '…compact on the hour; anything that isn’t HH:MM is nothing');
eq([A.fmtWindow('14:00', '15:30'), A.fmtWindow('14:00', '15:30', true), A.fmtWindow('11:30', '13:00'), A.fmtWindow('11:30', '13:00', true)],
  ['2:00–3:30 PM', '2–3:30 PM', '11:30 AM–1:00 PM', '11:30 AM–1 PM'], 'a window: AM/PM once when both share it');
eq([A.fmtWindow('15:00', '14:00'), A.fmtWindow('14:00', '14:00'), A.fmtWindow('', '15:00')], ['', '', ''], '…and nothing for one that ends before (or as) it starts');
eq([A.okWindow('09:00', '09:30'), A.okWindow('09:00', '09:00'), A.okWindow('9:00', '10:00'), A.okWindow('09:00', '24:00'), A.okWindow(null, '10:00')], [true, false, false, false, false], 'okWindow: two HH:MM times, the second later');
eq([A.windowHours('14:00', '15:30'), A.windowHours('08:00', '08:30'), A.windowHours('07:45', '09:00'), A.windowHours('15:00', '14:00')], [1.5, 0.5, 1.25, 0], 'the hours between: 1.5, 0.5, 1.25 (0 when it isn’t a window)');
const tc = A.timeChoices();
ok(tc[0] === '06:00' && tc[tc.length - 1] === '19:00' && tc.length === 53 && tc.every((t, i) => !i || A.hmMin(t) - A.hmMin(tc[i - 1]) === 15), 'the form offers every 15 minutes, 6 AM to 7 PM (' + tc.length + ')');
const T = (from, to, o) => R(Object.assign({ start: '2026-10-27', end: '2026-10-27', part: 'time', from, to }, o));
eq(A.reqHours(T('14:00', '15:30'), closed, pol), 1.5, '2:00–3:30 PM on a Tuesday: 1.5 h');
eq(A.reqHours(T('08:00', '08:30'), closed, pol), 0.5, '30 minutes: 0.5 h');
eq(A.reqHours(T('15:30', '17:30', { start: '2026-10-26', end: '2026-10-30' }), closed, pol), 8, '3:30–5:30 PM each day, Mon–Fri: 4 office days × 2 h = 8 h');
eq(A.reqHours(T('15:30', '17:30', { start: '2026-11-23', end: '2026-11-27' }), closed, pol), 4, '…Thanksgiving week: only Mon and Tue count (4 h)');
eq(A.reqHours(T('06:00', '19:00'), closed, pol), 8.5, 'longer than a day: counts as a full day (8.5 h)');
eq(A.reqHours(T('', ''), closed, pol), 8.5, 'no times (can’t be saved, never opens): counted as a full day, never as nothing');
eq([A.partOf(T('14:00', '15:30')), A.partShortOf(T('14:00', '15:30'))], ['2:00–3:30 PM', '2–3:30 PM'], 'what it says about the day: the times');
eq([A.partOf(R({ part: 'am' })), A.partShortOf(R({ part: 'am' })), A.partOf(R({ part: 'h2' })), A.partShortOf(R({ part: 'h2' })), A.partOf(T('', '')), A.partShortOf(R({}))],
  ['Morning (AM)', 'AM', '2 hours', '2 h', 'Specific times', 'Full'], '…and the other choices as before');
eq(A.PARTS.map(p => p.k), ['full', 'am', 'pm', 'time'], 'the form offers full day, morning, afternoon and specific times (no more 2/4/6 hours)');
ok(['h2', 'h4', 'h6', 'half'].every(k => A.PART[k]) && A.noTimes('h4') && !A.noTimes('time') && !A.noTimes('am'), '…the old 2/4/6-hour requests still read, and are known to have no times');
{
  const ctx = { pol, closed, blackouts: [], today: '2026-10-14', person: null, reqs: [], others: [] }, chk = r => A.checkRequest(Object.assign({ type: 'medical', paid: true }, r), ctx);
  const none = chk(T('', '')), back = chk(T('15:00', '14:00')), half = chk(T('14:00', '')), good = chk(T('14:00', '15:30'));
  ok(none.blocks.some(b => b.k === 'times' && /Pick the times/.test(b.msg)) && !none.days.length, 'specific times without times: blocked (“Pick the times — from and to.”)');
  ok(half.blocks.some(b => b.k === 'times' && /Pick the times/.test(b.msg)), '…with only From: blocked too');
  ok(back.blocks.some(b => b.k === 'times' && /end time is before the start/.test(b.msg)), 'an end before the start: blocked (“The end time is before the start time.”)');
  ok(!good.blocks.length && good.days.length === 1 && good.days[0].h === 1.5 && !good.warns.some(w => w.k === 'long' || w.k === 'notimes'), '2:00–3:30 PM: nothing in the way, 1.5 h');
  ok(chk(T('06:00', '19:00')).warns.some(w => w.k === 'long' && /counts as a full day/.test(w.msg)), 'longer than a day: a warning that it counts as a full day');
  const old = chk(R({ start: '2026-10-27', end: '2026-10-27', part: 'h2' }));
  ok(!old.blocks.length && old.warns.some(w => w.k === 'notimes' && /front desk won’t know when/.test(w.msg)), 'an old “2 hours” request: a warning that it has no times (approvers see it)');
  ok(!chk(R({ start: '2026-10-27', end: '2026-10-27', part: 'am' })).warns.some(w => w.k === 'notimes'), '…a morning has no such warning');
  const oc = chk(R({ start: '2026-10-27', end: '2026-10-27', part: 'full', from: '14:00', to: '15:30' }));
  ok(oc.warns.some(w => w.k === 'oldcopy' && /asked for 2:00–3:30 PM but now says full day — it was changed on an older copy/.test(w.msg)) && oc.days[0].h === 8.5,
    'a timed request changed on an older copy of Time Off (now a full day, times still inside): approvers are warned');
  ok(!good.warns.some(w => w.k === 'oldcopy'), '…a request that still says specific times isn’t');
}
ok(A.okContent({ start: '2026-10-27', end: '2026-10-27', type: 'vac', part: 'time', from: '14:00', to: '15:30' }), 'sealed content with specific times opens');
ok(!A.okContent({ start: '2026-10-27', end: '2026-10-27', type: 'vac', part: 'time' }) && !A.okContent({ start: '2026-10-27', end: '2026-10-27', type: 'vac', part: 'time', from: '15:30', to: '14:00' }), '…specific times without times, or backwards: treated as one that can’t be opened');
ok(!A.okContent({ start: '2026-10-27', end: '2026-10-27', type: 'vac', part: 'full', from: '2pm' }) && A.okContent({ start: '2026-10-27', end: '2026-10-27', type: 'vac', part: 'full' }), '…a time that isn’t HH:MM, likewise; a full day needs none');
eq(A.outEntry({ sid: 'riley', start: '2026-10-27', end: '2026-10-27', part: 'time', from: '14:00', to: '15:30', type: 'medical', note: 'Dentist', cover: 'Casey' }), { sid: 'riley', start: '2026-10-27', end: '2026-10-27', part: 'time', from: '14:00', to: '15:30' }, 'Who’s out gets the times — never the kind of time off, notes or cover');
eq(A.outEntry({ sid: 'riley', start: '2026-10-27', end: '2026-10-28', part: 'am', from: '14:00', to: '15:30' }), { sid: 'riley', start: '2026-10-27', end: '2026-10-28', part: 'am' }, '…and no times for anything but specific times');
{
  const p = { sid: 'x', hire: '2024-01-08', type: 'FT', open: { asOf: '2026-09-30', vac: 20, sick: 5 }, adj: [] };
  const L = A.ledger(p, [T('14:00', '15:30', { id: 'dent' })], pol, closed, '2026-10-28');
  ok(L.byReq.dent.vac === 1.5 && Math.abs(L.vac - 18.5) < 1e-9, 'the ledger takes 1.5 h of vacation for it (20 → ' + L.vac + ')');
}

section('Tiers and service');
eq(A.yearsOfService('2024-10-08', '2026-10-07'), 1, 'a day before the 2nd anniversary: 1 year');
eq(A.tierAt(pol, '2024-10-08', '2026-10-07').n, 1, '…Tier 1');
eq(A.tierAt(pol, '2024-10-08', '2026-10-08').n, 2, 'on the 2nd anniversary: Tier 2');
eq(A.tierAt(pol, '2021-10-08', '2026-10-08').n, 3, '5 years: Tier 3');
eq(A.oldScriptTier(1), 2, 'the old script put 1 year at Tier 2');
eq(A.nextTierDate(pol, '2025-03-15', '2026-10-08'), { n: 2, date: '2027-03-15', perMonth: 5.67, cap: 68 }, 'next tier date');
eq(A.nextTierDate(pol, '2019-01-02', '2026-10-08'), { n: 4, date: '2029-01-02', perMonth: 8.5, cap: 102 }, 'Gold (7 years): Platinum next, at 10 years — the same hours as Gold');
eq(A.nextTierDate(pol, '2010-01-02', '2026-10-08'), null, 'Double Platinum (16 years): no next tier');
eq([1, 2, 3, 4, 5, 6].map(A.tierName), ['Bronze', 'Silver', 'Gold', 'Platinum', 'Double Platinum', 'Tier 6'], 'the tiers’ names');
eq([A.tierAt(pol, '2016-10-08', '2026-10-08').n, A.tierAt(pol, '2011-10-08', '2026-10-08').n, A.tierAt(pol, '2011-10-09', '2026-10-08').n], [4, 5, 4], 'Platinum at 10 full years, Double Platinum at 15');
eq(A.nextTierDate(pol, '2024-02-29', '2025-01-01').date, '2026-02-28', 'a Feb 29 hire moves up on Feb 28 in a common year');
eq(A.orientEnd({ hire: '2026-08-15' }, pol), '2026-11-13', 'orientation ends 90 days after the hire date by default');
eq(A.orientEnd({ hire: '2026-08-15', orient: '2026-10-01' }, pol), '2026-10-01', '…or on the date set');

section('The ledger: accruals');
{
  const eve = { hire: '2020-01-05', type: 'FT', open: { asOf: '2025-12-31', vac: 0, sick: 0 } };
  const L = A.ledger(eve, [], pol, closed, '2026-03-31');
  eq([L.vac, L.sick], [25.5, 8.49], 'Tier 3 from Jan 1: Jan, Feb, Mar = 25.5 h vacation, 8.49 h sick');
  eq(L.entries.filter(e => e.k === 'accrue').map(e => e.date), ['2026-01-31', '2026-02-28', '2026-03-31'], 'accrues on the last day of each month');
  const L2 = A.ledger(eve, [], pol, closed, '2026-03-30');
  eq(L2.vac, 17, 'not before the month’s last day');
}
{
  const t1 = { hire: '2025-06-02', orient: '2025-08-31', type: 'FT', open: { asOf: '2025-12-31', vac: 0, sick: 0 } };
  const L = A.ledger(t1, [], pol, closed, '2026-12-31');
  eq(L.vac, 33.96, 'Tier 1 a whole year: 12 × 2.83 = 33.96 (under the 34 cap)');
  const t1b = { hire: '2025-06-02', orient: '2025-08-31', type: 'FT', open: { asOf: '2026-09-30', vac: 33, sick: 0 } };
  const L2 = A.ledger(t1b, [], pol, closed, '2026-10-31');
  eq(L2.vac, 34, 'the cap: 33 + 2.83 stops at 34');
  ok(L2.entries.find(e => e.k === 'accrue').capped === true && L2.entries.find(e => e.k === 'accrue').addVac === 1, 'and says it was capped (only 1 h added)');
}
{
  // a tier change mid-year: hired 2024-05-20 → Tier 2 from 2026-05-20, so May 31 accrues at Tier 2
  const p = { hire: '2024-05-20', orient: '2024-08-18', type: 'FT', open: { asOf: '2025-12-31', vac: 0, sick: 0 } };
  const L = A.ledger(p, [], pol, closed, '2026-06-30');
  eq(L.entries.filter(e => e.k === 'accrue').map(e => e.tier), [1, 1, 1, 1, 2, 2], 'Tier 1 through April, Tier 2 from the May 31 accrual');
  eq(L.vac, 4 * 2.83 + 2 * 5.67, '…4 × 2.83 + 2 × 5.67 = ' + L.vac);
}
{
  const n = { hire: '2026-08-15', type: 'FT' };
  const L = A.ledger(n, [], pol, closed, '2026-12-30');
  eq(L.entries.filter(e => e.k === 'accrue').map(e => e.date), ['2026-11-30'], 'orientation: nothing until it ends (Nov 13), then the Nov 30 accrual');
  eq(L.open.asOf, '2026-08-14', 'with no opening balance, it starts the day before the hire date at 0');
  const pt = { hire: '2024-01-08', type: 'PT', open: { asOf: '2025-12-31', vac: 0, sick: 0 } };
  eq([A.ledger(pt, [], pol, closed, '2026-12-30').vac, A.ledger(pt, [], pol, closed, '2026-12-30').sick], [0, 0], 'part-time: nothing earned');
  const pol2 = A.policyOf({ to: { policy: { ptAccrues: true } } });
  ok(A.ledger(pt, [], pol2, closed, '2026-01-31').vac === 5.67, 'unless Dr. A turns that on (2 years in: Tier 2)');
  const left = { hire: '2020-01-05', type: 'FT', left: '2026-03-12', open: { asOf: '2025-12-31', vac: 0, sick: 0 } };
  eq(A.ledger(left, [], pol, closed, '2026-06-30').vac, 17, 'someone who left: nothing after their last day');
}

section('The ledger: time off, shortfalls, year end, adjustments');
{
  const p = { hire: '2020-01-05', type: 'FT', open: { asOf: '2025-12-31', vac: 0, sick: 0 } };
  const r1 = R({ id: 'feb', start: '2026-02-02', end: '2026-02-05' });
  const L = A.ledger(p, [r1], pol, closed, '2026-02-28');
  eq([L.byReq.feb.hours, L.byReq.feb.vac, L.byReq.feb.unpaid], [34, 8.5, 25.5], 'Feb 2–5 with only January’s 8.5 h: 8.5 paid, 25.5 unpaid');
  eq(L.vac, 8.5, '…then Feb 28 adds 8.5 back');
  const sick = R({ id: 's', type: 'sick', start: '2026-03-03', end: '2026-03-03', part: 'am' });
  const L2 = A.ledger(p, [sick], pol, closed, '2026-03-03');
  eq([L2.byReq.s.sick, L2.sick], [4.25, round2(5.66 - 4.25)], 'a sick morning comes out of sick leave');
  const pers = R({ id: 'pd', type: 'personal', start: '2026-03-03', end: '2026-03-03' });
  const L3 = A.ledger(p, [pers], pol, closed, '2026-03-03');
  eq([L3.byReq.pd.free, L3.vac, L3.sick], [8.5, 17, 5.66], 'a personal day is paid but taken from no balance');
  const unp = R({ id: 'u', paid: false, start: '2026-03-03', end: '2026-03-04' });
  eq(A.ledger(p, [unp], pol, closed, '2026-03-04').byReq.u.unpaid, 17, 'unpaid time off: unpaid, balances untouched');
  const pend = R({ id: 'p', status: 'pending', start: '2026-03-03', end: '2026-03-03' });
  eq(A.ledger(p, [pend], pol, closed, '2026-03-04').vac, 17, 'a pending request takes nothing');
  const fut = R({ id: 'f', start: '2026-03-30', end: '2026-04-02' });
  const L4 = A.ledger(p, [fut], pol, closed, '2026-03-31');
  eq([L4.byReq.f.vac, L4.byReq.f.future], [17, 17], 'only days up to the date asked for are taken (the rest are “future”)');
  const set = R({ id: 'old', start: '2026-01-05', end: '2026-01-08' });
  const Ls = A.ledger(Object.assign({}, p, { settled: ['old'] }), [set], pol, closed, '2026-01-31'), Lr = A.ledger(p, [Object.assign({}, set, { settled: true })], pol, closed, '2026-01-31');
  eq([Ls.byReq.old.before, Ls.byReq.old.unpaid], [34, 0], 'time off the old Sheet already took (listed in the HR record) is not taken again');
  eq([Lr.byReq.old.before, Lr.byReq.old.unpaid], [0, 34], '…a request saying so itself counts for nothing (whoever asks could write that)');
}
function round2(n) { return Math.round(n * 100) / 100; }
{
  const p = { hire: '2020-01-05', type: 'FT', open: { asOf: '2026-11-30', vac: 40, sick: 10 } };
  const L = A.ledger(p, [], pol, closed, '2027-01-31');
  eq(L.payouts, [{ year: 2026, vac: 48.5, sick: 12.83, lostVac: 0, lostSick: 0 }], 'Dec 31: what’s left (after December’s accrual) is paid out');
  eq([L.vac, L.sick], [8.5, 2.83], 'January starts at 0, then January’s accrual');
  const pl = A.policyOf({ to: { policy: { yearEnd: { vac: 'payout', sick: 'lose' } } } });
  eq(A.ledger(p, [], pl, closed, '2027-01-01').payouts, [{ year: 2026, vac: 48.5, sick: 0, lostVac: 0, lostSick: 12.83 }], 'sick leave “use it or lose it” when set so');
  const adj = Object.assign({}, p, { adj: [{ id: 'a1', date: '2026-12-10', b: 'vac', h: 5, note: 'correction' }, { id: 'a2', date: '2026-12-11', b: 'sick', h: -50, note: 'too much' }] });
  const L2 = A.ledger(adj, [], pol, closed, '2026-12-11');
  eq([L2.vac, L2.sick], [45, 0], 'adjustments land on their day; a balance never goes below 0');
  const a2 = L2.entries.find(e => e.id === 'a2'); eq([a2.h, a2.want], [-10, -50], '…and the entry says only 10 h could come off');
}

section('Preview of a request and the warnings');
{
  const p = { hire: '2020-01-05', type: 'FT', open: { asOf: '2026-09-30', vac: 30, sick: 6 } };
  const r = { type: 'vac', paid: true, part: 'full', start: '2026-11-02', end: '2026-11-05' };
  const pv = A.preview(p, [], r, pol, closed, '2026-10-08');
  eq([pv.hours, pv.vac, pv.unpaid, pv.after.vac], [34, 34, 0, 4.5], '30 h now + Oct 31 accrual 8.5 = 38.5 by Nov 2 → 34 paid, 4.5 left (Nov 30 accrual not yet)');
  const other = R({ id: 'x', start: '2026-10-26', end: '2026-10-29' });
  const pv2 = A.preview(p, [other], r, pol, closed, '2026-10-08');
  eq([pv2.vac, pv2.unpaid], [8.5, 25.5], 'with another approved week first (Oct 26–29 uses the 30 h), only the Oct 31 accrual is left: 8.5 paid, 25.5 unpaid');
  const ctx = { pol, closed, blackouts: A.blackoutsOf({}), today: '2026-10-08', person: p, reqs: [other], others: [] };
  const c = A.checkRequest(r, ctx);
  eq(c.blocks, [], 'no blocks');
  ok(c.warns.some(w => w.k === 'short' && w.unpaid === 25.5 && /25.5 of the 34 hours/.test(w.msg)), 'warns that 25.5 h would be unpaid');
  ok(c.warns.some(w => w.k === 'notice'), 'warns about notice (4 days in a row, less than 3 months ahead)');
  const c2 = A.checkRequest(Object.assign({}, r, { start: '2027-02-01', end: '2027-02-04' }), Object.assign({}, ctx, { reqs: [] }));
  ok(!c2.warns.some(w => w.k === 'notice'), 'no notice warning 3+ months ahead');
  const two = A.checkRequest(Object.assign({}, r, { start: '2026-10-26', end: '2026-10-27' }), Object.assign({}, ctx, { reqs: [] }));
  ok(!two.warns.some(w => w.k === 'notice'), 'two days don’t need the notice');
}
{
  const ctx = { pol, closed, blackouts: A.blackoutsOf({}), today: '2026-10-08', person: null, reqs: [], others: [] };
  const jan = A.checkRequest({ type: 'vac', paid: true, part: 'full', start: '2027-01-11', end: '2027-01-12' }, ctx);
  ok(jan.blocks.some(b => b.k === 'blackout' && /January/.test(b.msg)), 'vacation in January is blocked: ' + JSON.stringify(jan.blocks));
  const janSick = A.checkRequest({ type: 'sick', paid: true, part: 'full', start: '2027-01-11', end: '2027-01-11' }, Object.assign({}, ctx, { today: '2027-01-14' }));
  eq(janSick.blocks, [], 'sick leave in January is not (recorded after the fact, as sick leave always is)');
  const janMed = A.checkRequest({ type: 'medical', paid: true, part: 'h2', start: '2027-01-11', end: '2027-01-11' }, ctx);
  eq(janMed.blocks, [], 'nor a medical appointment');
  const thx = A.checkRequest({ type: 'personal', paid: true, part: 'full', start: '2026-11-23', end: '2026-11-23' }, ctx);
  ok(thx.blocks.some(b => /Thanksgiving/.test(b.msg) && /Nov 23/.test(b.msg) && /Nov 29/.test(b.msg)), 'a personal day the Monday of Thanksgiving week is blocked (Nov 23 – 29)');
  const span = A.checkRequest({ type: 'vac', paid: true, part: 'full', start: '2026-12-28', end: '2027-01-04' }, ctx);
  ok(span.blocks.some(b => /January/.test(b.msg)), 'a December–January request runs into January');
  const own = A.blackoutsOf({ to: { blackouts: [{ id: 'x', label: 'Move week', kind: 'dates', from: '2026-12-07', to: '2026-12-10', types: ['vac'] }] } });
  ok(A.checkRequest({ type: 'vac', paid: true, part: 'full', start: '2026-12-09', end: '2026-12-09' }, Object.assign({}, ctx, { blackouts: own })).blocks.length === 1, 'Dr. A’s own dates block too');
  ok(A.checkRequest({ type: 'vac', paid: true, part: 'full', start: '2027-01-11', end: '2027-01-11' }, Object.assign({}, ctx, { blackouts: own })).blocks.length === 0, '…and replace the defaults when set');
  const closedOnly = A.checkRequest({ type: 'vac', paid: true, part: 'full', start: '2026-11-25', end: '2026-11-27' }, Object.assign({}, ctx, { blackouts: [] }));
  ok(closedOnly.blocks.some(b => b.k === 'closed'), 'all-closed days are refused');
  const back = A.checkRequest({ type: 'vac', paid: true, part: 'full', start: '2026-10-05', end: '2026-10-01' }, ctx);
  ok(back.blocks.some(b => b.k === 'dates'), 'end before start is refused');
  const br = A.checkRequest({ type: 'bereave', paid: true, part: 'full', start: '2026-10-12', end: '2026-10-19' }, Object.assign({}, ctx, { person: { type: 'PT', hire: '2024-01-01' } }));
  ok(br.warns.filter(w => w.k === 'bereave').length === 2, 'bereavement over 3 days, and paid for part-time: two warnings');
  // sick leave: today or days already past, never ahead of time (the only kind that can't be planned)
  const sk = (start, end, type) => A.checkRequest({ type: type || 'sick', paid: true, part: 'full', start, end }, Object.assign({}, ctx, { blackouts: [] }));
  ok(sk('2026-10-12', '2026-10-12').blocks.some(b => b.k === 'sickAhead' && /can’t be asked for ahead of time/.test(b.msg)), 'sick leave for next Monday: refused');
  eq(sk('2026-10-08', '2026-10-08').blocks, [], '…today is fine');
  eq(sk('2026-10-05', '2026-10-06').blocks, [], '…and so are days already past');
  ok(sk('2026-10-07', '2026-10-12').blocks.some(b => b.k === 'sickAhead'), '…but not running on into days to come');
  eq(['vac', 'medical', 'personal', 'family', 'bereave', 'other'].map(t => sk('2026-10-12', '2026-10-12', t).blocks.length), [0, 0, 0, 0, 0, 0], 'every other kind can be asked for ahead of time');
  const ov = A.checkRequest({ type: 'vac', paid: true, part: 'full', start: '2026-12-07', end: '2026-12-10' }, Object.assign({}, ctx, { others: [{ sid: 'gwen', name: 'Gwen', status: 'approved', sameDept: true, start: '2026-12-09', end: '2026-12-14' }, { sid: 'eve', name: 'Eve', status: 'pending', sameDept: false, start: '2026-12-01', end: '2026-12-07' }] }));
  ok(ov.warns.some(w => w.k === 'dept' && /Gwen is off 2 of these days/.test(w.msg)), 'same department off: ' + JSON.stringify(ov.warns.map(w => w.msg)));
  ok(ov.warns.some(w => w.k === 'overlap' && /Eve has asked for Mon, Dec 7/.test(w.msg)), 'someone else has asked: ' + JSON.stringify(ov.warns.map(w => w.msg)));
}

section('Settings over the policy');
{
  const p = A.policyOf({ to: { policy: { day: 8, tiers: [{ from: 0, perMonth: 3, cap: 36 }, { from: 3, perMonth: 6, cap: 72 }], sickPerMonth: 'x', route: { medical: 'sick', other: 'nope' } } } });
  eq([p.day, p.tiers.length, p.tiers[1].from, p.sickPerMonth, p.route.medical, p.route.other], [8, 2, 3, 2.83, 'sick', 'vac'], 'good values used, bad ones fall back');
  const bad = A.policyOf({ to: { policy: { tiers: [{ from: 1, perMonth: 3, cap: 36 }] } } });
  eq(bad.tiers.length, 5, 'tiers that don’t start at 0 years are ignored (the default five)');
  eq(A.partHours('am', p), 4, 'half of an 8-hour day');
  eq(A.bucketOf({ type: 'medical', paid: true }, p), 'sick', 'a medical appointment from sick leave when set so');
  eq(A.bucketOf({ type: 'medical', paid: false }, p), 'unpaid', 'unpaid is unpaid');
}

section('Benefits and payroll');
eq(A.k401Entry('2025-03-15'), '2026-03-15', '401(k): eligible after 1 year of employment (the first anniversary)');
eq(A.k401Entry('2024-02-29'), '2025-03-01', '…a Feb 29 hire: the day after Feb 28');
// scrubs: 2 pairs a year by default; waiting and approved requests count, denied and cancelled don't; each year on its own
const P = (sid, pairs, status, year) => ({ sid, kind: 'scrubs', pairs, status, year, reason: 'x' });
const pk = [P('gwen', 1, 'approved', 2026), P('gwen', 1, 'denied', 2026), P('gwen', 2, 'approved', 2025), P('kim', 1, 'pending', 2026)];
eq([A.scrubsOf({}).perYear, A.scrubsUsed(pk, 'gwen', 2026), A.scrubsLeft(2, pk, 'gwen', 2026), A.scrubsLeft(2, pk, 'gwen', 2027), A.scrubsLeft(2, pk, 'kim', 2026)], [2, 1, 1, 2, 1], 'scrubs: used and left by person and year (nothing carries over)');
eq([A.scrubsOf({ to: { scrubs: { perYear: 1, byDay: 10 } } }), A.scrubsOf({ to: { scrubs: { perYear: 1.5, byDay: 40 } } }), A.scrubsOf({})], [{ perYear: 1, byDay: 10 }, { perYear: 2, byDay: 15 }, { perYear: 2, byDay: 15 }], 'scrubs settings: Dr. A’s whole numbers (0–10 pairs, December 1–31), else 2 pairs by December 15');
eq(['2026-12-15', '2026-12-16', '2026-12-31', '2027-01-01', '2026-11-30'].map(d => A.scrubsOpen(d, 15)), [true, false, false, true, true], 'asking closes after December 15 and opens again on January 1');
const IT = (color, piece, size, petite) => ({ color, piece, size, petite });
const okP = (items, extra) => A.okPerk(Object.assign({ kind: 'scrubs', items, pairs: items.length, reason: 'Torn' }, extra || {}));
eq([okP([IT('navy', 'set', 'M', false)]), okP([IT('teal', 'top', 'S', true), IT('black', 'bottom', '2XL', false)]), okP([IT('red', 'set', 'M', false)]), okP([IT('navy', 'shirt', 'M', false)]), okP([IT('navy', 'set', 'Medium', false)]),
  okP([IT('navy', 'set', 'M')]), okP([]), okP([IT('navy', 'set', 'M', false)], { pairs: 2 }), A.okPerk({ kind: 'scrubs', items: [IT('navy', 'set', 'M', false)], pairs: 1 })],
  [true, true, false, false, false, false, false, false, false], 'a scrubs request: navy, gray, teal or black; top, bottom or both; a listed size; petite or not; a reason');
eq(A.scrubItemText(IT('teal', 'set', 'S', true)) + ' | ' + A.scrubItemText(IT('gray', 'bottom', 'XL', false)), 'Teal · top and bottom · S · petite | Gray · bottom · XL', 'how a pair reads');
const sm = A.scrubsMail('Riley Example', [IT('navy', 'set', 'M', true), IT('teal', 'top', 'M', false)], 'Dr. A');
ok(sm.kind === 'scrubs' && sm.subject === 'Scrubs order: Riley Example — 2 pairs' && /Pair 1: Navy · top and bottom · M · petite\nPair 2: Teal · top · M/.test(sm.text) && /approved by Dr\. A/.test(sm.text), 'the order email: who, each pair — ' + JSON.stringify(sm));
eq(A.CELEBRATE.pays, [10, 32.5, 65], 'Celebrate Primary Care: what the practice pays by tier');
{
  const p = { hire: '2020-01-05', type: 'FT', open: { asOf: '2026-09-30', vac: 10, sick: 4 } };
  const L = A.ledger(p, [R({ id: 'a', start: '2026-10-05', end: '2026-10-06' }), R({ id: 'b', type: 'sick', start: '2026-10-07', end: '2026-10-07' }), R({ id: 'c', type: 'personal', start: '2026-10-08', end: '2026-10-08' }), R({ id: 'd', paid: false, start: '2026-10-12', end: '2026-10-12', part: 'h4' })], pol, closed, '2026-10-31');
  eq(A.payPeriod(L, '2026-10-01', '2026-10-15'), { vac: 10, sick: 4, free: 8.5, unpaid: 7 + 4.5 + 4, days: 5 }, 'Oct 1–15: 10 vac + 7 short, 4 sick + 4.5 short, 8.5 personal, 4 unpaid');
  eq(A.payPeriod(L, '2026-10-16', '2026-10-31'), { vac: 0, sick: 0, free: 0, unpaid: 0, days: 0 }, 'nothing in the second half');
}

section('The Time Clock’s pay periods, and each one’s time off for its Payroll page (Amir, 20 Nov 2026)');
{
  const AN = '2026-10-11'; // (the office's anchor: Sunday Oct 11, two-week periods)
  eq([A.payPeriodAt('2026-11-20', AN), A.payPeriodAt('2026-11-08', AN), A.payPeriodAt('2026-11-21', AN), A.payPeriodAt('2026-10-10', AN), A.payPeriodAt('2026-11-20', '')],
    [['2026-11-08', '2026-11-21'], ['2026-11-08', '2026-11-21'], ['2026-11-08', '2026-11-21'], ['2026-09-27', '2026-10-10'], null], 'the period a day is in (before the anchor too); none without an anchor');
  eq(['2026-11-21', '2026-11-22', '2026-11-26', '2026-11-23'].map(A.payDayOf), ['2026-11-20', '2026-11-20', '2026-11-27', '2026-11-27'], 'payroll Friday: the period’s last Friday (it ends on a Saturday) — or the first Friday after');
  eq([A.payPeriodToEnter('2026-11-20', AN), A.payPeriodToEnter('2026-11-21', AN), A.payPeriodToEnter('2026-11-22', AN), A.payPeriodToEnter('2026-11-09', AN)],
    [['2026-11-08', '2026-11-21'], ['2026-11-08', '2026-11-21'], ['2026-11-22', '2026-12-05'], ['2026-11-08', '2026-11-21']], 'the period to enter: on payroll Friday the one it pays; from Sunday the next');
  const a = '2026-11-08', z = '2026-11-21';
  // Gwen: Silver (2+ years), 20 h vacation and 10 h sick on Oct 9; Oct 31 adds 5.67 and 2.83
  const gwen = { hire: '2024-01-15', type: 'FT', open: { asOf: '2026-10-09', vac: 20, sick: 10 } };
  const gReqs = [
    R({ id: 'g1', start: '2026-11-02', end: '2026-11-02' }),                                   // (the period before)
    R({ id: 'g2', type: 'sick', start: '2026-11-10', end: '2026-11-10', part: 'am' }),
    R({ id: 'g3', type: 'personal', start: '2026-11-11', end: '2026-11-11' }),
    R({ id: 'g4', start: '2026-11-19', end: '2026-11-24' }),                                   // (runs into the next period)
    R({ id: 'g5', status: 'pending', start: '2026-11-16', end: '2026-11-16' }),
    R({ id: 'g6', status: 'pending', type: 'medical', start: '2026-11-17', end: '2026-11-17', part: 'time', from: '14:00', to: '15:30' }),
    R({ id: 'g7', status: 'denied', start: '2026-11-18', end: '2026-11-18' }),
    R({ id: 'g8', status: 'pending', start: '2026-11-30', end: '2026-12-01' })                 // (the next period: not here)
  ];
  const g = A.leaveIn(gwen, gReqs, pol, closed, a, z);
  eq(g.row, { vac: 8.5, sick: 4.25, free: 8.5, unpaid: 0, days: [{ d: '2026-11-10', sick: 4.25 }, { d: '2026-11-11', free: 8.5, full: true }, { d: '2026-11-19', vac: 8.5, full: true }] },
    'approved: only the days inside the period — a morning of sick leave, a personal day (paid, no balance), and Thu Nov 19 of a request that goes on into the next period (full: a whole day off; the morning isn’t)');
  eq(g.ids, ['g2', 'g3', 'g4', 'g5', 'g6'], 'the requests approved or waiting whose dates touch the period (not the one before, the denied one or the next period’s)');
  eq(g.wait, [{ id: 'g5', b: 'vac', days: ['2026-11-16'], h: 8.5, part: 'full', vac: 8.5, sick: 0, free: 0, unpaid: 0 }, { id: 'g6', b: 'sick', days: ['2026-11-17'], h: 1.5, part: 'time', vac: 0, sick: 1.5, free: 0, unpaid: 0, from: '14:00', to: '15:30' }],
    'waiting: each request’s days in the period and what it’d come to if approved — not the denied one, not the one in the next period');
  const next = A.leaveIn(gwen, gReqs, pol, closed, '2026-11-22', '2026-12-05');
  eq([next.row && next.row.days, next.wait.map(w => [w.id, w.days])], [[{ d: '2026-11-23', vac: 8.5, full: true }, { d: '2026-11-24', vac: 0.17, unpaid: 8.33, full: true }], [['g8', ['2026-11-30', '2026-12-01']]]],
    'the next period: the rest of that request (Thanksgiving Wed–Fri closed) — its last day runs past the balance (8.67 h left after Nov 19) — and its own waiting one');
  // Kim: 4 h of vacation on Oct 9, Bronze; Oct 31 adds 2.83 → 6.83, so a full day on Nov 9 runs short
  const kim = { hire: '2026-03-02', type: 'FT', open: { asOf: '2026-10-09', vac: 4, sick: 0 } };
  const kReqs = [R({ id: 'k1', start: '2026-11-09', end: '2026-11-09' }), R({ id: 'k2', status: 'pending', start: '2026-11-19', end: '2026-11-23' })];
  const k = A.leaveIn(kim, kReqs, pol, closed, a, z);
  eq(k.row, { vac: 6.83, sick: 0, free: 0, unpaid: 1.67, days: [{ d: '2026-11-09', vac: 6.83, unpaid: 1.67, full: true }] }, 'a balance that runs out: what’s left is paid, the rest unpaid — as Team → Payroll counts it (still a whole day off)');
  eq(k.wait, [{ id: 'k2', b: 'vac', days: ['2026-11-19'], h: 8.5, part: 'full', vac: 0, sick: 0, free: 0, unpaid: 8.5 }], 'waiting with no balance left: it would be unpaid (only its Thursday is in this period)');
  // the same numbers as Team → Payroll's (payPeriod on the ledger)
  const Lk = A.ledger(kim, kReqs, pol, closed, z), pk2 = A.payPeriod(Lk, a, z);
  eq([k.row.vac, k.row.sick, k.row.free, k.row.unpaid], [pk2.vac, pk2.sick, pk2.free, pk2.unpaid], '…the same hours as Team → Payroll');
  // on salary: nothing (not hours for payroll); no HR record: as asked
  eq(A.leaveIn({ hire: '2020-01-01', type: 'SAL' }, [R({ id: 's1', start: '2026-11-10', end: '2026-11-10' }), R({ id: 's2', status: 'pending', start: '2026-11-12', end: '2026-11-12' })], pol, closed, a, z), { row: null, wait: [], ids: [] }, 'on salary: nothing to hand over');
  const nh = A.leaveIn(null, [R({ id: 'n1', type: 'sick', start: '2026-11-12', end: '2026-11-12' }), R({ id: 'n2', status: 'pending', start: '2026-11-16', end: '2026-11-16', part: 'am' }), R({ id: 'n3', paid: false, start: '2026-11-17', end: '2026-11-17' })], pol, closed, a, z);
  eq([nh.row, nh.wait], [{ vac: 0, sick: 8.5, free: 0, unpaid: 8.5, days: [{ d: '2026-11-12', sick: 8.5, full: true }, { d: '2026-11-17', unpaid: 8.5, full: true }] }, [{ id: 'n2', b: 'vac', days: ['2026-11-16'], h: 4.25, part: 'am', vac: 4.25, sick: 0, free: 0, unpaid: 0 }]], 'no HR record: counted as asked');
  eq(A.leaveIn(gwen, [R({ id: 'w1', start: '2026-11-20', end: '2026-11-22' }), R({ id: 'w2', status: 'pending', start: '2026-11-21', end: '2026-11-21' })], pol, closed, a, z), { row: null, wait: [], ids: ['w1', 'w2'] }, 'only days the office is closed in the period: nothing (they’re still watched: a change could move them onto an open day)');
  // a morning and an afternoon off on the same day: a whole day; a time window that covers the day: a whole day
  const two = A.leaveIn(gwen, [R({ id: 't1', start: '2026-11-16', end: '2026-11-16', part: 'am' }), R({ id: 't2', type: 'sick', start: '2026-11-16', end: '2026-11-16', part: 'pm' }), R({ id: 't3', start: '2026-11-17', end: '2026-11-17', part: 'time', from: '08:00', to: '16:30' }), R({ id: 't4', start: '2026-11-18', end: '2026-11-18', part: 'time', from: '08:00', to: '12:00' })], pol, closed, a, z);
  eq(two.row.days, [{ d: '2026-11-16', vac: 4.25, sick: 4.25, full: true }, { d: '2026-11-17', vac: 8.5, full: true }, { d: '2026-11-18', vac: 4 }], 'a whole day off: a morning and an afternoon together, or times that cover the day — not four hours');
  eq([two.row.vac, two.row.sick], [16.75, 4.25], '…and the row’s hours are its days’ hours added up');
  // the whole office, as handed over
  const D = A.leaveDocOf([{ sid: 'gwen', p: gwen, reqs: gReqs }, { sid: 'kim', p: kim, reqs: kReqs }, { sid: 'nora', p: null, reqs: [R({ id: 'n1', start: '2026-11-12', end: '2026-11-12' })] }, { sid: 'amir', p: { hire: '2015-01-01', type: 'SAL' }, reqs: [R({ id: 'x1', start: '2026-11-12', end: '2026-11-12' })] }, { sid: 'lee', p: null, reqs: [] }],
    [{ status: 'pending', startMs: A.dayStartMs('2026-11-12') }, { status: 'cancelled', startMs: A.dayStartMs('2026-11-12') }, { status: 'approved', startMs: A.dayStartMs('2026-12-01') }], pol, closed, a, z);
  eq([Object.keys(D.rows), D.rows.nora.nohr, D.rows.gwen.nohr, D.wait.map(w => w.sid + ':' + w.id), D.odd, D.v, D.a, D.z], [['gwen', 'kim', 'nora'], true, undefined, ['gwen:g5', 'gwen:g6', 'kim:k2'], 1, 2, a, z],
    'everyone: rows by person (no one on salary), the waiting ones in day order, and how many couldn’t be opened here');
  eq(D.ids, ['g2', 'g3', 'g4', 'g5', 'g6', 'k1', 'k2', 'n1'], '…and every request it counts or lists, in order (none of the salaried one’s)');
  const lk = [{ status: 'approved', startMs: A.dayStartMs('2026-07-27') }, { status: 'approved', startMs: A.dayStartMs('2026-07-01') }, { status: 'pending', startMs: A.dayStartMs('2026-11-21') }, { status: 'approved', startMs: A.dayStartMs('2026-11-22') }];
  eq(A.leaveDocOf([], lk, pol, closed, a, z).odd, 2, 'couldn’t be opened: one starting up to 120 days before (a long leave) or in the period — not earlier, not after');
  const D2 = A.leaveDocOf([{ sid: 'kim', p: kim, reqs: kReqs }, { sid: 'gwen', p: gwen, reqs: gReqs.slice().reverse() }, { sid: 'nora', p: null, reqs: [R({ id: 'n1', start: '2026-11-12', end: '2026-11-12' })] }], [{ status: 'pending', startMs: A.dayStartMs('2026-11-12') }], pol, closed, a, z);
  eq(A.leaveKey(D2), A.leaveKey(D), 'the same time off reads the same, whatever order it came in');
  const D3 = A.leaveDocOf([{ sid: 'kim', p: kim, reqs: kReqs.concat([R({ id: 'k3', status: 'pending', start: '2026-11-12', end: '2026-11-12' })]) }, { sid: 'gwen', p: gwen, reqs: gReqs }, { sid: 'nora', p: null, reqs: [R({ id: 'n1', start: '2026-11-12', end: '2026-11-12' })] }], [{ status: 'pending', startMs: A.dayStartMs('2026-11-12') }], pol, closed, a, z);
  ok(A.leaveKey(D3) !== A.leaveKey(D), '…and a new request waiting reads differently');
  ok(A.leaveKey(Object.assign({}, D, { ids: D.ids.slice(1) })) !== A.leaveKey(D), '…and so does a different list of requests');
}

section('The old Sheet’s rows');
eq([A.legacyType('Sick Leave'), A.legacyType('Personal Day'), A.legacyType('Medical Appointment'), A.legacyType('Jury Duty')], ['sick', 'personal', 'medical', 'other'], 'types');
eq([A.legacyPart('Full Day'), A.legacyPart('Morning (AM)'), A.legacyPart('Afternoon (PM)'), A.legacyPart('6 Hours'), A.legacyPart('Half Day'), A.legacyPart('')], ['full', 'am', 'pm', 'h6', 'half', 'full'], 'hours');
eq([A.legacyStatus('Approved'), A.legacyStatus('Canceled'), A.legacyStatus('weird')], ['approved', 'cancelled', 'pending'], 'statuses');
eq([A.legacyPaid('Paid Time Off'), A.legacyPaid('Unpaid Time Off'), A.legacyPaid('')], [true, false, true], 'paid / unpaid');


section('The office’s time zone');
eq([new Date(A.dayStartMs('2026-07-01')).toISOString(), new Date(A.dayStartMs('2026-12-01')).toISOString()], ['2026-07-01T04:00:00.000Z', '2026-12-01T05:00:00.000Z'], 'a day starts at midnight in Gainesville, summer and winter');
eq([A.isoOfMs(A.dayStartMs('2026-11-01')), A.isoOfMs(A.dayStartMs('2026-03-08') + 22.5 * 3600000), A.isoOfMs(A.dayStartMs('2026-03-08') + 23.5 * 3600000)], ['2026-11-01', '2026-03-08', '2026-03-09'], '…including the days the clocks change (Mar 8 has 23 hours)');
ok(A.okContent({ start: '2026-10-05', end: '2026-10-06', type: 'vac', note: 'x', events: [] }) && !A.okContent({ start: 5, end: '2026-10-06', type: 'vac' }) && !A.okContent({ start: '2026-10-07', end: '2026-10-06', type: 'vac' }) && !A.okContent(null), 'a request’s content is checked before it’s shown');

section('A policy change applies from its day');
{
  const st = { to: { policy: { day: 8, tiers: [{ from: 0, perMonth: 4, cap: 50 }, { from: 2, perMonth: 6, cap: 72 }, { from: 5, perMonth: 8, cap: 96 }] }, policyFrom: '2026-07-01',
    policyOld: [{ until: '2026-06-30', policy: {} }, { until: '2026-08-31', policy: { day: 9 } }] } };
  const p = A.policyOf(st);
  eq([p.from, p.prev.length, A.polOn(p, '2026-06-30').tiers[0].perMonth, A.polOn(p, '2026-07-01').tiers[0].perMonth, A.polOn(p, '2026-07-01').day], ['2026-07-01', 1, 2.83, 4, 8], 'before Jul 1 the earlier version; a version kept past the change is ignored');
  const person = { hire: '2025-06-02', type: 'FT', open: { asOf: '2025-12-31', vac: 0, sick: 0 } };
  const L = A.ledger(person, [], p, closed, '2026-09-30');
  eq(L.vac, A.round2(6 * 2.83 + 3 * 4), 'Jan–Jun earn 2.83 a month, Jul–Sep 4 (the new tiers)');
  eq(A.reqHours(R({ start: '2026-06-29', end: '2026-07-02' }), closed, p), 8.5 * 2 + 8 * 2, 'a day is 8.5 h before the change and 8 h after');
  eq(A.bucketOf({ type: 'medical', paid: true, start: '2026-06-01' }, A.policyOf({ to: { policy: { route: { medical: 'vac' } }, policyFrom: '2026-07-01', policyOld: [{ until: '2026-06-30', policy: {} }] } })), 'sick', 'a request goes where the policy on its first day sends it');
  const ye = A.policyOf({ to: { policy: { yearEnd: { vac: 'payout', sick: 'payout' } }, policyFrom: '2027-01-01', policyOld: [{ until: '2026-12-31', policy: { yearEnd: { vac: 'lose', sick: 'payout' } } }] } });
  const L2 = A.ledger({ hire: '2020-01-06', type: 'FT', open: { asOf: '2026-12-30', vac: 20, sick: 5 } }, [], ye, closed, '2027-01-02');
  eq(L2.payouts[0], { year: 2026, vac: 0, sick: 7.83, lostVac: 28.5, lostSick: 0 }, 'Dec 31 (after its accrual) follows the policy in force that year (vacation not carried over), not the new one');
  eq(A.policyOf({}).prev, [], 'no versions: just the policy');
}

/* the made-up old Sheet: demoOldSheet in demo.js simulates the old 6 AM script day by day (Fridays and holidays counted,
   partial days as full, tiers at 1 and 3 years, part-time and orientation ignored, never below 0) */
const M = load(['core.js', 'policy.js', 'reader.js', 'demo.js', 'importer.js'], 'var S = { roster: [], settings: {} }, ACT = {}, CHG = {};');
const T0 = '2026-10-08', OLD = M.demoOldSheet(T0), D = M.parseOldSheet(OLD), mpol = M.policyOf({}), mclosed = M.makeClosed(D.closures);
const person = n => D.people.find(p => p.name === n);
section('The old Sheet: reading its tabs');
eq(D.people.map(p => p.name), ['Jordan Sample', 'Riley Example', 'Taylor Mock', 'Morgan Test', 'Casey Demo', 'Drew Newhire', 'Sam Former', 'Pat Gone'], 'everyone: BenefitsEmployees, FormerStaff, then a name only on requests');
eq([person('Morgan Test').type, person('Riley Example').hire, person('Riley Example').vac, person('Riley Example').sick, person('Sam Former').former, person('Sam Former').moved, person('Pat Gone').noRow],
  ['PT', '2023-03-13', 51, 22.64, true, '2026-08-09', true], 'type, hire date, balances; FormerStaff with the day they moved; a name only on requests');
ok(!JSON.stringify(D).includes('NOT-A-REAL') && !JSON.stringify(D).toLowerCase().includes('passcode'), 'the Password and Passcode columns are never read');
eq(M.headMap(['Name', 'Passcode', 'Password', 'SickLeaveBalance', 'VacationBalance', 'PersonalDaysBalance'], M.OLD_EMP_HEAD), { name: 0, sick: 3, vac: 4 }, 'headings: password columns never mapped, personal days ignored');
eq([D.reqs.length, D.bad.length, D.bad[0].why], [18, 1, 'no start date'], '18 requests; a row with no start date is reported, not moved');
const rq = (n, t) => D.reqs.filter(r => r.name === n && (!t || r.typeRaw === t));
eq(rq('Riley Example', 'Medical Appointment')[0].part, 'am', 'Morning (AM) → a morning');
eq(rq('Taylor Mock', 'Other')[0].part, 'h2', '2 Hours → 2 hours');
eq(rq('Drew Newhire')[0].part + ' ' + rq('Drew Newhire')[0].status, 'pm pending', 'Afternoon (PM), pending');
eq(rq('Casey Demo', 'Vacation')[0].ded, '', 'approved, but the 6 AM script never took it off: no DeductedOn');
eq(rq('Riley Example', 'Sick Leave')[0].ded, rq('Riley Example', 'Sick Leave')[0].start, 'DeductedOn kept');
eq(D.reqs.map(r => r.status).sort().filter((x, i, a) => a.indexOf(x) === i), ['approved', 'cancelled', 'denied', 'pending'], 'statuses');
eq(rq('Riley Example', 'Personal Day')[0].type + ' ' + rq('Jordan Sample', 'Bereavement')[0].type, 'personal bereave', 'kinds');
eq([D.log.length, D.log.filter(l => l.kind === 'manual').length, D.log.filter(l => l.kind === 'reset').length], [120, 1, 10], 'balance log: 120 lines, 1 by hand, the Jan 1 resets (not for this year’s two new hires)');
eq(D.log.find(l => l.kind === 'manual'), { date: '2026-07-16', name: 'Jordan Sample', b: 'vac', h: 8.5, kind: 'manual', reason: 'Worked the Saturday open house', by: 'Amir Akhavan' }, 'a hand adjustment (6 columns)');
eq(D.closures, [{ date: '2026-07-04', label: 'Independence Day' }, { date: '2026-12-24', label: 'Christmas Eve' }], 'Holidays tab');
eq(D.blackouts.map(M.usualBlackout), [true, true, false], 'Blackouts: January and Thanksgiving week are the usual ones; a third isn’t');
eq([M.oldStatus('Approved'), M.oldStatus('canceled'), M.oldStatus('Rejected'), M.oldStatus('???')], ['approved', 'cancelled', 'denied', ''], 'an unknown status isn’t guessed');

section('The old Sheet: matching names to logins');
{
  const roster = [{ sid: 'riley', name: 'Riley (demo)', username: 'riley' }, { sid: 'amir', name: 'Dr. Akhavan' }, { sid: 'bri', name: 'Bri Brower', username: 'bri' }, { sid: 'gwen', name: 'Gwen Smith', username: 'gwen' }, { sid: 'gwenj', name: 'Gwen Jones', username: 'gwenj' }, { sid: 'eve', name: 'Eve Adams', username: 'eve' }];
  eq([M.matchSid('Riley Example', roster), M.matchSid('Amir Akhavan', roster), M.matchSid('bri  brower', roster), M.matchSid('Gwen', roster), M.matchSid('Gwen S.', roster), M.matchSid('Eve', roster), M.matchSid('Pat Gone', roster)],
    ['riley', 'amir', 'bri', '', 'gwen', 'eve', ''], 'username, last name, whole name; two Gwens need a last initial; nobody → none');
}

section('The old Sheet: the check against the handbook');
const audit = n => M.auditOld(person(n), D.reqs, D.log, mpol, mclosed, T0);
for (const p of D.people.filter(p => !p.noRow)) {
  const a = audit(p.name);
  ['vac', 'sick'].forEach(b => ok(Math.abs(a.lines.filter(l => l.b === b).reduce((s, l) => s + l.d, 0) - (a.hand[b] - a.old[b])) < 0.011, p.name + ' (' + b + '): the lines add up to the difference'));
}
{
  const r = audit('Riley Example');
  eq([r.old, r.hand], [{ vac: 51, sick: 22.64 }, { vac: 39.69, sick: 18.39 }], 'Riley: the old app 51 h vacation, the handbook 39.69 h (a medical morning is sick leave: §41, Dr. A 18 Dec 2026)');
  eq(r.lines.map(l => [l.b, l.d]), [['vac', -19.81], ['vac', 8.5], ['sick', -4.25]], '…7 months at Tier 3 from 3 years (−19.81); the medical morning the old app took from vacation as a full day goes back (+8.5) and comes out of sick leave as a morning (−4.25)');
  ok(/7 months at a higher tier/.test(r.lines[0].why) && /1 request counted differently/.test(r.lines[1].why) && /1 request counted differently/.test(r.lines[2].why), '…with the reasons');
  eq(M.oldReplay(D.log.filter(l => l.name === 'Riley Example' && l.date >= '2026-01-01'), 'vac'), { acc: 70.84, took: 19.84, man: 0, other: 0, hand: 0, end: 51 }, 'the old log replayed by balance: a week off with 11.34 h left took 11.34, not the 42.5 the row says');
  ok(r.notes.some(x => /22\.66 h/.test(x)), '…and 22.66 h of that week would have been unpaid under the handbook');
  const t = audit('Taylor Mock');
  eq(t.lines.map(l => l.d), [-25.56, 20.71, -4.25], 'Taylor: Tier 2 at 1 year (−25.56), a week Mon–Fri and 2 hours as a full day (+20.71), 4.25 h typed into the Sheet (−4.25)');
  ok(/More in the Sheet than its own log/.test(t.lines[2].title), '…the typed-in hours found');
  const m = audit('Morgan Test');
  eq([m.hand, m.lines.map(l => l.d)], [{ vac: 0, sick: 0 }, [-51.03, 17, -25.47]], 'Morgan (part-time): the handbook gives no paid time off');
  ok(/part-time/.test(m.lines[0].why), '…because part-time');
  const c = audit('Casey Demo');
  ok(/3 months added during orientation \(it ends Aug 9\)/.test(c.lines[0].why) && /never taken off by the old app: Thu, Oct 1/.test(c.lines[1].why), 'Casey: earned during orientation; a day off the old app never took');
  eq(audit('Drew Newhire').hand, { vac: 0, sick: 0 }, 'Drew: still in orientation');
  const s = audit('Sam Former');
  eq([s.hand.sick, s.old.sick], [19.81, 19.81], 'Sam (left): nothing earned after the day they left');
  const j = audit('Jordan Sample');
  eq([j.lines.length, j.notes.length], [0, 1], 'Jordan: the same balance both ways (one note: a week bigger than the balance)');
}

section('Staff Hub’s roster: who is who');
const H = load(['core.js', 'policy.js', 'roster.js']);
{
  const T = '2026-10-09';
  const shp = (id, name, o) => Object.assign({ id, name, first: name.split(' ')[0], last: name.split(' ').slice(1).join(' '), nick: name.split(' ')[0], title: 'Staff', active: true }, o || {});
  const people = H.shPeopleOf({ people: Object.fromEntries([shp('s_amir', 'Dr. Akhavan'), shp('s_riley', 'Riley Tester', { start: '2023-03-01', employment: 'Full-time' }), shp('s_sas', 'Sasha Sands', { start: '2021-05-03', employment: 'Part-time' }),
    shp('s_kel', 'Kelsey Dunn', { start: '2024-01-08' }), shp('s_ali', 'Ali Gone', { active: false, end: '2026-08-01', start: '2020-01-06' }), shp('s_nina', 'Nina Rostered', { start: '2099-11-02' }),
    shp('s_jo', 'Jo March', { nick: 'Jojo' }), shp('s_sam1', 'Sam Lee'), shp('s_sam2', 'Sam Lee'), shp('s_old', 'Ola Left', { active: false, end: '2025-01-31' }),
    shp('s_tessb', 'Tess Barlow', { active: false, end: '2026-06-30' }), shp('s_mia1', 'Mia Ross', { active: false, end: '2024-02-01' }), shp('s_mia2', 'Mia Ross'),
    { id: 's_x', name: '' }, null].map(p => [p ? p.id || 'x' : 'n', p])) });
  eq(people.length, 13, 'people without a name (or nothing at all) are left out');
  const roster = [{ sid: 'amir', name: 'Dr. Akhavan', role: 'owner', active: true }, { sid: 'riley', name: 'Riley Tester', role: 'staff', active: true },
    { sid: 'sasha', name: 'Sasha Bell', role: 'staff', active: true, rid: 's_sas' }, { sid: 'kelsey', name: 'Kelsey Dunn', role: 'staff', active: true },
    { sid: 'kelsey3', name: 'Kelsey Dunn', role: 'staff', active: true }, { sid: 'kelsey2', name: 'Kelsey Dunn', role: 'staff', active: false },
    { sid: 'ali', name: 'Ali Gone', role: 'staff', active: false, rid: 's_ali' }, { sid: 'jojo', name: 'Jojo March', role: 'staff', active: true },
    { sid: 'pat', name: 'Pat Nobody', role: 'staff', active: true }, { sid: 'sam', name: 'Sam Lee', role: 'staff', active: true }, { sid: 'ola', name: 'Ola Left', role: 'staff', active: false },
    { sid: 'tess', name: 'Tess', role: 'staff', active: true }, { sid: 'mia', name: 'Mia Ross', role: 'staff', active: true }, { sid: 'ivy', name: 'Ivy Adams', role: 'staff', active: true, rid: '-' },
    { sid: 'riley2', name: 'Riley Tester', role: 'staff', active: true, rid: 's_riley_old' }];
  const L = H.shLinks(roster, people, T), linked = Array.from(L, ([sid, p]) => sid + '→' + p.id).sort();
  eq(linked, ['ali→s_ali', 'jojo→s_jo', 'mia→s_mia2', 'riley→s_riley', 'sasha→s_sas'],
    'linked: by name; by the saved id after a change of name (Sasha); by the name they go by (Jojo); the Mia still on staff, not the one who left; a removed login only by its saved id (Ali)');
  ok(!L.has('kelsey') && !L.has('kelsey3') && !L.has('kelsey2') && !L.has('amir') && !L.has('pat') && !L.has('sam') && !L.has('ola') && !L.has('tess') && !L.has('ivy') && !L.has('riley2'),
    '…not: two current logins for one person, a removed login by name, the owner, nobody there, two Sam Lees there, a first name alone (Tess ≠ Tess Barlow who left), “not on Staff Hub”, a saved id Staff Hub doesn’t have');
  eq(H.shByName('Tess', people, T), null, 'a single name never matches');
  eq(H.shLinks([{ sid: 'a', name: 'Riley Tester', role: 'staff', active: true }, { sid: 'b', name: 'Somebody Else', role: 'staff', active: true, rid: 's_riley' }], people, T).get('b').id, 's_riley', 'a saved link wins over a match by name');
  ok(!H.shLinks([{ sid: 'a', name: 'Riley Tester', role: 'staff', active: true }, { sid: 'b', name: 'Somebody Else', role: 'staff', active: true, rid: 's_riley' }], people, T).has('a'), '…and the login matched only by name isn’t linked');
  const st = H.shTeamState(roster, people, T);
  eq([st.logins, st.linked], [11, 4], '11 current logins (not the owner), 4 of them linked');
  eq(st.noLogin.map(p => p.name), ['Nina Rostered', 'Sam Lee', 'Sam Lee'], 'on Staff Hub without a login: Nina (starting later too) — not anyone who left, nor Dr. A');
  eq(st.missing.map(r => r.name), ['Pat Nobody', 'Riley Tester', 'Sam Lee', 'Tess'], 'current logins not linked to Staff Hub (Ivy, “not on Staff Hub”, isn’t listed)');
  eq(st.twice.map(x => x.p.id + ':' + x.names.length), ['s_kel:2'], 'two current logins for one person');
  eq(st.free.map(p => p.id), ['s_kel', 's_nina', 's_sam1', 's_sam2', 's_ali', 's_mia1', 's_old', 's_tessb'], 'Staff Hub people no current login is linked to, for linking by hand (still on staff first; Ali, linked only through a removed login, can be a rehire’s)');
  ok(H.shGone(people.find(p => p.id === 's_ali'), T) && !H.shGone(people.find(p => p.id === 's_nina'), T) && H.shGone({ end: '2026-10-01' }, T) && !H.shGone({ end: '2026-10-09' }, T), 'gone: shown as left, or past the last day');
}

section('Staff Hub’s roster: start date, full-/part-time, last day');
{
  eq(['Full-time', 'Part-time', 'PRN / Temp', 'Contractor', 'part time', 'Volunteer', ''].map(H.shEmpType), ['FT', 'PT', 'PT', 'PT', 'PT', '', ''], 'full-time is FT; part-time, PRN and contractors earn no paid time off (PT); anything else says nothing');
  eq(H.shFacts({ start: '2023-03-01', employment: 'Full-time', active: true }), { hire: '2023-03-01', type: 'FT', emp: 'Full-time', left: '' }, 'on staff: start date, full-time, no last day');
  eq(H.shFacts({ start: '2020-01-06', active: false, end: '2026-08-01' }), { hire: '2020-01-06', left: '2026-08-01' }, 'left: the last day (no employment given: nothing said about it)');
  eq(H.shFacts({ active: false }), {}, 'shown as left with no day: says nothing about the last day');
  eq(H.shFacts({ start: '2026-02-30', end: '2025-01-01', employment: 'PRN / Temp' }), { type: 'PT', emp: 'PRN / Temp', left: '2025-01-01' }, 'a date that isn’t one is ignored');
  eq(H.shFacts({ start: '2024-05-01', end: '2024-04-30' }), { hire: '2024-05-01' }, 'a last day before the start date is ignored');
  const f = H.shFacts({ start: '2023-03-01', employment: 'Part-time', active: true });
  const rec = { sid: 'riley', hire: '2023-03-13', type: 'FT', left: '', dept: 'Clinical', open: { asOf: '2026-10-08', vac: 10, sick: 2 } };
  const ch = H.shChanges(rec, f, 's_riley');
  eq([ch.any, ch.list], [true, [{ k: 'hire', from: '2023-03-13', to: '2023-03-01' }, { k: 'type', from: 'FT', to: 'PT' }]], 'what would change: the start date and part-time (these wait for Dr. A)');
  eq(ch.list.map(c => H.shChangeLine(c, f, c.k === 'type' ? '2026-10-09' : '')), ['start date Mar 13, 2023 → Mar 1, 2023', 'part-time from Oct 9'], '…in words');
  ok(/^last day Aug 1/.test(H.shChangeLine({ k: 'left', from: '', to: '2026-08-01' })) && H.shChangeLine({ k: 'left', from: '2026-08-01', to: '' }) === 'on staff (no last day)'
    && H.shChangeLine({ k: 'type', to: 'PT' }, { emp: 'PRN / Temp' }) === 'PRN / Temp', '…a last day, back on staff, PRN');
  const d = JSON.parse(JSON.stringify(rec)); H.shApply(d, f, 's_riley', '2026-10-09');
  eq(d, { sid: 'riley', hire: '2023-03-01', type: 'PT', left: '', dept: 'Clinical', open: { asOf: '2026-10-08', vac: 10, sick: 2 }, typeWas: [{ until: '2026-10-08', type: 'FT' }], emp: 'Part-time', sh: { id: 's_riley', f: ['hire', 'type', 'left'] } },
    'brought in: the three, Staff Hub’s word, which came from it, and full-time kept for the days before today — the rest untouched');
  eq(H.shChanges(d, f, 's_riley'), { list: [], any: false }, 'again: nothing to change');
  eq(H.shChanges(Object.assign({}, d, { sh: null }), f, 's_riley'), { list: [], any: true }, 'the same values but not marked as Staff Hub’s: only the mark (it goes in by itself)');
  const n = { sid: 'nina' }; H.shApply(n, H.shFacts({ start: '2026-10-14', employment: 'Part-time', active: true }), 's_nina', '');
  ok(n.type === 'PT' && !n.typeWas && n.hire === '2026-10-14', 'a new record: no earlier full-/part-time to keep');
  const d2 = JSON.parse(JSON.stringify(d)); H.shApply(d2, { hire: '2023-03-01' }, 's_riley', '2026-10-09');
  eq([d2.type, d2.emp, d2.left, d2.sh.f], ['PT', undefined, '', ['hire']], 'Staff Hub says only the start date: the rest is kept, and is this app’s to change');
  // a record without a type (made from Staff Hub when it gave no employment) is full-time: a later part-time counts from its day too
  const nt = { sid: 'n', hire: '2020-01-06' }; H.shApply(nt, { type: 'PT', emp: 'Part-time' }, 's_n', '2026-07-01');
  eq(nt.typeWas, [{ until: '2026-06-30', type: 'FT' }], 'a record without a type: full-time kept for the days before');
  // Keep Time Off’s: Staff Hub’s value for a field is set aside until Staff Hub says something else for it
  const kr = { hire: '2010-06-01', type: 'FT', shKeep: { hire: '2012-03-05' } };
  eq([H.shOwn(kr, { hire: '2012-03-05', type: 'FT', emp: 'Full-time', left: '' }), H.shOwn(kr, { hire: '2012-04-02', left: '' }), H.shOwn({ shKeep: { type: 'PT' } }, { type: 'PT', emp: 'PRN / Temp', left: '' })],
    [{ type: 'FT', emp: 'Full-time', left: '' }, { hire: '2012-04-02', left: '' }, { left: '' }], 'kept: that value isn’t offered again (nor Staff Hub’s word with a kept employment); a different one is');
  eq(H.shChanges(kr, H.shOwn(kr, { hire: '2012-03-05', type: 'FT', emp: 'Full-time', left: '' }), 's_k').list, [], '…so nothing waits for it');
  eq([H.empWord('PT', 'PRN / Temp'), H.empWord('PT', 'Part-time'), H.empWord('FT', 'Full-time'), H.empWord('PT')], ['PRN / Temp', 'part-time', 'full-time', 'part-time'], 'employment in a sentence');
  eq([H.empText({ type: 'PT', emp: 'PRN / Temp' }), H.empText({ type: 'PT' }), H.empText({ type: 'FT', emp: 'Full-time' }), H.empText({ type: 'PT', emp: 'Full-time' }), H.empText(null)],
    ['PRN / Temp', 'Part-time', 'Full-time', 'Part-time', 'Full-time'], 'how employment is shown');
  // a change of full-/part-time counts from its day: the months before keep what was earned
  const pol0 = H.policyOf({}), cl0 = H.makeClosed([]);
  const ft = { sid: 'x', hire: '2020-01-06', type: 'FT', left: '', open: { asOf: '2025-12-31', vac: 0, sick: 0 } };
  const ptNow = Object.assign({}, ft); H.shApply(ptNow, { type: 'PT', emp: 'Part-time' }, 's_x', '2026-07-01');
  const Lft = H.ledger(ft, [], pol0, cl0, '2026-09-30'), Lpt = H.ledger(ptNow, [], pol0, cl0, '2026-09-30'), Lall = H.ledger(Object.assign({}, ft, { type: 'PT' }), [], pol0, cl0, '2026-09-30');
  eq([H.typeOn(ptNow, '2026-06-30'), H.typeOn(ptNow, '2026-07-01'), H.typeOn(ft, '2026-07-01')], ['FT', 'PT', 'FT'], 'full-time through June 30, part-time from July 1');
  eq([Lft.vac, Lpt.vac, Lall.vac], [76.5, 51, 0], 'vacation by Sept 30 (Gold, 8.5 h a month): full-time all year 76.5 h; part-time from July 1 keeps Jan–June’s 51 h (not 0, as part-time all along)');
  const back = JSON.parse(JSON.stringify(ptNow)); H.shApply(back, { type: 'FT', emp: 'Full-time' }, 's_x', '2026-09-01');
  eq([H.typeOn(back, '2026-06-30'), H.typeOn(back, '2026-08-31'), H.typeOn(back, '2026-09-30'), H.ledger(back, [], pol0, cl0, '2026-09-30').vac], ['FT', 'PT', 'FT', 59.5], '…and full-time again from Sept 1: July and August earn nothing (51 + 8.5 h)');
}

section('Salary: no balance (Dr. A, 9 Oct 2026)');
{
  eq(['Full-time (salary)', 'Salary', 'salaried', 'Full-time'].map(H.shEmpType), ['SAL', 'SAL', 'SAL', 'FT'], 'Staff Hub’s “Full-time (salary)” (or any word with salary) is salary, not full-time');
  eq(H.shFacts({ start: '2020-01-06', employment: 'Full-time (salary)', active: true }), { hire: '2020-01-06', type: 'SAL', emp: 'Full-time (salary)', left: '' }, 'Staff Hub’s facts: salary');
  eq([H.empText({ type: 'SAL', emp: 'Full-time (salary)' }), H.empText({ type: 'SAL' }), H.empWord('SAL', 'Full-time (salary)'), H.normType('SAL'), H.normType('x'), H.isSalaried({ type: 'SAL' }), H.isSalaried({ type: 'FT' }), H.isSalaried(null)],
    ['Full-time (salary)', 'Salary', 'salary', 'SAL', 'FT', true, false, false], 'how salary is shown, and what counts as salary');
  const pol0 = H.policyOf({}), cl0 = H.makeClosed([]);
  const was = { sid: 'e', hire: '2020-01-06', type: 'FT', left: '', open: { asOf: '2026-10-09', vac: 85, sick: 28.3 }, adj: [{ id: 'a1', date: '2026-10-20', b: 'vac', h: 4, note: 'x' }] };
  eq(H.shChanges(was, { type: 'SAL', emp: 'Full-time (salary)', left: '' }, 's_e').list, [{ k: 'type', from: 'FT', to: 'SAL' }], 'full-time → salary waits for Dr. A like any change of employment');
  const sal = JSON.parse(JSON.stringify(was)); H.shApply(sal, { type: 'SAL', emp: 'Full-time (salary)' }, 's_e', '2026-10-12');
  eq([sal.type, sal.emp, sal.typeWas, H.typeOn(sal, '2026-10-11'), H.typeOn(sal, '2026-10-12')], ['SAL', 'Full-time (salary)', [{ until: '2026-10-11', type: 'FT' }], 'FT', 'SAL'], 'brought in on Oct 12: full-time through Oct 11, salary from Oct 12');
  const vac = [{ id: 'v1', status: 'approved', type: 'vac', paid: true, start: '2026-10-26', end: '2026-10-29', part: 'full' }, { id: 'u1', status: 'approved', type: 'vac', paid: false, start: '2026-11-02', end: '2026-11-02', part: 'full' }];
  const L = H.ledger(sal, vac, pol0, cl0, '2027-01-31'), close = L.entries.filter(e => e.k === 'salary');
  eq(close.map(e => [e.date, e.closed]), [['2026-10-12', { vac: 85, sick: 28.3 }]], 'on the first salaried day the 85 h vacation and 28.3 h sick leave close (not paid out — Eve’s were dropped)');
  eq([L.vac, L.sick, L.payouts, L.entries.filter(e => e.k === 'accrue').length, L.entries.filter(e => e.k === 'adjust').length], [0, 0, [], 0, 0], '…then no balance: nothing earned, nothing paid out at year end, adjustments don’t apply');
  eq([L.byReq.v1.free, L.byReq.v1.vac, L.byReq.u1.unpaid], [34, 0, 8.5], 'paid time off on salary comes from no balance; unpaid stays unpaid');
  const pp = H.payPeriod(L, '2026-10-01', '2026-11-30');
  eq([pp.vac, pp.free, pp.unpaid], [0, 0, 8.5], 'payroll: salaried paid days aren’t hours to pay (only the unpaid day shows)');
  eq([H.accruesOn(sal, pol0, '2026-10-31'), H.nextAccrual(sal, pol0, '2026-10-12'), H.accruesOn(sal, pol0, '2026-09-30')], [false, null, true], 'nothing is earned on salary (September, still full-time, was)');
  const own = { sid: 'a', hire: '2019-05-21', type: 'SAL', open: { asOf: '2026-10-09', vac: 85, sick: 28.3 } };
  const Lo = H.ledger(own, [], pol0, cl0, '2026-12-31');
  eq([Lo.vac, Lo.sick, Lo.entries.filter(e => e.k === 'salary').map(e => e.date)], [0, 0, ['2026-10-10']], 'a record that is salary from the start (Dr. A): what it opened with closes the next day');
  const pv = H.preview(own, [], { type: 'vac', paid: true, start: '2026-11-02', end: '2026-11-03', part: 'full' }, pol0, cl0, '2026-10-12');
  eq([pv.vac, pv.free, pv.unpaid], [0, 17, 0], 'asking on salary: no balance taken, nothing unpaid');
  const ck = H.checkRequest({ type: 'vac', paid: true, start: '2026-11-02', end: '2026-11-03', part: 'full' }, { pol: pol0, closed: cl0, blackouts: [], today: '2026-10-12', person: own, reqs: [], others: [] });
  ok(!ck.warns.some(w => w.k === 'short' || w.k === 'pt'), 'no “not enough vacation” warning on salary');
}

section('Staff Hub’s roster: the move uses its dates');
{
  const row = person('Riley Example'), f = H.shFacts({ start: '2023-03-01', employment: 'Full-time', active: true });
  const o = H.shOverOld(row, f);
  eq([o.p.hire, o.p.type, o.p.former, o.diffs], ['2023-03-01', 'FT', false, [{ k: 'hire', sheet: '2023-03-13', sh: '2023-03-01' }]], 'Riley: Staff Hub’s start date in place of the Sheet’s, and where they differ');
  eq(H.shDiffText(o.diffs[0]), 'started Mar 1, 2023 (the Sheet: Mar 13, 2023)', '…in words');
  eq(H.shOverOld(row, null), { p: row, diffs: [] }, 'not on Staff Hub: the Sheet’s');
  const sam = H.shOverOld(person('Sam Former'), H.shFacts({ start: '2022-02-07', employment: 'Full-time', active: true }));
  eq([sam.p.former, sam.p.moved, sam.diffs.map(x => x.k)], [false, '', ['left']], 'the Sheet has Sam as former staff, Staff Hub on staff: Staff Hub’s');
  ok(/^still on staff \(the Sheet: former staff, moved Aug 9/.test(H.shDiffText(sam.diffs[0])), '…in words: ' + H.shDiffText(sam.diffs[0]));
  // the check uses them: Morgan full-time in Staff Hub earns what the handbook gives full-time staff
  const mt = H.shOverOld(person('Morgan Test'), H.shFacts({ start: '2024-09-09', employment: 'Full-time', active: true }));
  const a = M.auditOld(mt.p, D.reqs, D.log, mpol, mclosed, T0), a0 = audit('Morgan Test');
  ok(mt.diffs.some(x => x.k === 'type') && a0.hand.vac === 0 && a.hand.vac > 0 && !a.lines.some(l => /part-time/.test(l.why)), 'Morgan full-time on Staff Hub (part-time in the Sheet): the check gives her ' + a.hand.vac + ' h vacation instead of 0');
}

section('The old Sheet: the downloaded files');
section('Staff forms (Dr. A, 31 Oct 2026): what each one takes, and what a saved one must look like');
{
  const F = load(['core.js', 'policy.js', 'forms.js']);
  const today = F.todayISO(), tomorrow = F.addDays(today, 1);
  const TYPES = ['text', 'area', 'date', 'time', 'num', 'money', 'yesno', 'pick', 'checks', 'check', 'dates', 'pay', 'say', 'aud'];
  ok(F.FORM_ORDER.every(id => F.formDef(id) && F.formDef(id).id === id) && Object.keys(F.FORMS).sort().join() === F.FORM_ORDER.slice().sort().join(), 'every form is listed once, under its own id');
  eq(F.FORM_GROUPS.map(g => g[1]).reduce((a, b) => a.concat(b), []).sort(), F.FORM_ORDER.slice().sort(), 'the Forms screen shows every form once');
  ok(F.formDef('toString') === null && F.formDef('constructor') === null && F.formDef('nope') === null, 'a name that isn’t a form is no form (not even one from Object’s prototype)');
  const probs = [];
  for (const id of F.FORM_ORDER) {
    const D = F.formDef(id), fds = F.formFields(D), keys = fds.map(fd => fd.k);
    if (new Set(keys).size !== keys.length) probs.push(id + ': a key twice');
    D.parts.forEach(p => p.fields.forEach(fd => {
      const nm = id + '.' + (fd.k || fd.t);
      if (!TYPES.includes(fd.t)) probs.push(nm + ': type ' + fd.t);
      if (fd.t !== 'say' && fd.t !== 'aud' && (!fd.k || !fd.l)) probs.push(nm + ': no key or label');
      if ((fd.t === 'pick' || fd.t === 'checks') && !(fd.opts && fd.opts.length)) probs.push(nm + ': no options');
      if (fd.if && !keys.includes(typeof fd.if === 'string' ? fd.if : fd.if[0])) probs.push(nm + ': shown if ' + fd.if);
      if (fd.t === 'aud' && !F.audPick(D)) probs.push(nm + ': a choice of who reads it, but it’s fixed');
      if (fd.from) { const src = F.formField(D, fd.from); if (!src || JSON.stringify(src.opts) !== JSON.stringify(fd.opts)) probs.push(nm + ': from ' + fd.from); }
      if ((fd.t === 'text' || fd.t === 'area') && !(fd.max > 0)) probs.push(nm + ': no length limit');
    }));
    if (D.kind === 'send') {
      if (!D.sign || !['file', 'approve'].includes(D.decide) || !D.act || !D.done || !D.parts.some(p => p.by === 'staff') || typeof D.sum !== 'function') probs.push(id + ': not complete');
      if (!(D.aud === 'hr' || D.aud === 'owner' || F.audPick(D))) probs.push(id + ': who reads it');
      if (F.audPick(D) && !D.parts.some(p => p.fields.some(fd => fd.t === 'aud'))) probs.push(id + ': a choice of who reads it, but nowhere to choose');
    } else if (D.kind !== 'print' || D.aud) probs.push(id + ': kind');
  }
  eq(probs, [], 'each form: keys once, known kinds of fields with labels, options and limits, “shown if” answers that exist, how it’s decided');
  eq(F.FORM_ORDER.filter(id => F.formDef(id).kind === 'send').map(id => [id, F.audDefault(F.formDef(id)), F.audPick(F.formDef(id))]),
    [['accident', 'hr', false], ['hazard', 'hr', false], ['overtime', 'hr', false], ['ce', 'hr', false], ['deduct', 'owner', false], ['advance', 'owner', false], ['concern', 'owner', true], ['harass', 'owner', true], ['religious', 'owner', true]],
    'who reads each: Dr. A and the people who approve time off; only Dr. A for money, complaints and accommodation (for those three the person may choose)');
  const acc = F.formDef('accident'), harass = F.formDef('harass'), ded = F.formDef('deduct'), adv = F.formDef('advance'), ce = F.formDef('ce'), ot = F.formDef('overtime');
  eq([F.audOk(acc, 'hr'), F.audOk(acc, 'owner'), F.audOk(harass, 'hr'), F.audOk(harass, 'owner'), F.audOk(harass, 'everyone'), F.audOk(ded, 'hr'), F.audOk(ded, 'owner')], [true, false, true, true, false, false, true], '…and nothing else: a fixed audience can’t be changed, a choice is one of the two');

  const fAcc = k => F.formField(acc, k);
  eq([F.fieldShown(fAcc('treatedBy'), {}), F.fieldShown(fAcc('treatedBy'), { treated: false }), F.fieldShown(fAcc('treatedBy'), { treated: true }), F.fieldShown(fAcc('where'), {})], [false, false, true, true], '“Treated by” shows only after “Yes”');
  eq([F.fieldShown(F.formField(ce, 'itemsOther'), { items: ['air'] }), F.fieldShown(F.formField(ce, 'itemsOther'), { items: ['air', 'other'] }), F.fieldShown(F.formField(ce, 'itemsOther'), {})], [false, true, false], '“Other cost” shows when Other is ticked');
  eq([F.fieldShown(F.formField(adv, 'pays'), { repay: 'pto' }), F.fieldShown(F.formField(adv, 'pays'), { repay: 'pay' }), F.fieldShown(F.formField(adv, 'pays'), {})], [false, true, false], 'the payments table: for separate payments only');

  const V = (t, v, o) => F.okValue(Object.assign({ k: 'x', t }, o || {}), v), AB = { opts: [['a', 'A'], ['b', 'B']] };
  eq([V('text', 'a', { max: 80 }), V('text', 'x'.repeat(81), { max: 80 }), V('text', 5), V('area', 'x'.repeat(1001)), V('date', '2026-02-30'), V('date', '2026-02-28'), V('time', '24:00'), V('time', '09:40'), V('time', '9:40')],
    [true, false, false, false, false, true, false, true, false], 'values: text within its limit; real dates; times as HH:MM');
  eq([V('num', -1), V('num', 0.5, { min: 0.25, max: 100 }), V('num', 0.1, { min: 0.25 }), V('num', Infinity), V('money', 12.345), V('money', 12.34), V('money', -1), V('money', '12')],
    [false, true, false, false, false, true, false, false], '…numbers within their range; money in dollars and cents, never less than zero');
  eq([V('yesno', 'yes'), V('yesno', false), V('pick', 'a', AB), V('pick', 'c', AB), V('checks', ['a', 'a'], AB), V('checks', ['a', 'b'], AB), V('checks', 'a', AB), V('check', 1)],
    [false, true, true, false, false, true, false, false], '…yes/no; a listed option; ticks from the list, each once');
  eq([V('dates', ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05'], { max: 3 }), V('dates', ['2026-11-02', '2026-11-02']), V('dates', ['2026-11-02']), V('pay', [{ d: '2026-11-15', a: 50 }]), V('pay', [{ d: '2026-11-15', a: 0 }]), V('pay', [{ d: 'soon', a: 5 }]), V('text', ''), V('text', null), V('mystery', 'x')],
    [false, false, true, true, false, false, true, true, false], '…at most 3 different days; payments with a date and an amount; blank is fine (whether it’s needed is checked separately); an unknown kind isn’t');

  const accStaff = { position: 'Clinical assistant', day: today, time: '09:40', where: 'Sterilization', how: 'A chipped tray edge', cause: 'A chipped tray', injury: 'A small cut', treated: false };
  eq(F.formMissing(acc, accStaff, 'staff'), [], 'an accident report with everything it needs');
  eq(F.formMissing(acc, {}, 'staff').map(m => m.k), ['position', 'day', 'time', 'where', 'how', 'cause', 'injury', 'treated'], '…an empty one: what’s needed, in the form’s order');
  eq(F.formMissing(acc, Object.assign({}, accStaff, { treated: true }), 'staff').map(m => m.k), ['treatedBy'], '…treated: then who treated you is needed too');
  eq(F.formMissing(acc, Object.assign({}, accStaff, { day: tomorrow }), 'staff').map(m => m.msg), ['Date of the accident can’t be in the future.'], '…and it can’t have happened tomorrow');
  eq(F.formMissing(acc, Object.assign({}, accStaff, { time: '25:00' }), 'staff').map(m => m.msg), ['Time doesn’t look right.'], '…a time that isn’t one');
  eq(F.formMissing(acc, accStaff, 'hr').map(m => m.k), ['authorized', 'leave', 'prevent', 'unsafe'], 'the office part: what’s needed to sign and file it (the workers’ comp date is optional)');
  eq(F.formMissing(adv, { amount: 500, repay: 'pay', pays: [{ d: '2026-11-15', a: 200 }, { d: '2026-11-30', a: 200 }] }, 'staff').map(m => m.msg), ['The payments add up to $400, not $500.'], 'a salary advance: the payments have to add up to the amount');
  eq([F.formMissing(adv, { amount: 500, repay: 'pay', pays: [{ d: '2026-11-15', a: 166.67 }, { d: '2026-11-30', a: 166.67 }, { d: '2026-12-15', a: 166.66 }] }, 'staff'), F.formMissing(adv, { amount: 500, repay: 'pto' }, 'staff'), F.formMissing(adv, { amount: 500, repay: 'pay' }, 'staff').map(m => m.k)],
    [[], [], ['pays']], '…to the cent; paid back with time off, no table; separate payments need one');
  eq(F.formMissing(ded, {}, 'staff').map(m => m.msg), ['Tick employee only, employee plus family, or both.'], 'payroll deduction: one of the two premiums has to be ticked');
  eq([F.formMissing(ded, { self: true }, 'staff').map(m => m.k), F.formMissing(ded, { fam: true, famAmt: 120.5, famPer: 'month', famCov: ['medical', 'dental'] }, 'staff')], [['selfAmt', 'selfPer', 'selfCov'], []], '…ticked: its amount, how often and what it covers');
  eq([F.formMissing(ot, { days: [today], why: 'Two extra patients', total: 2 }, 'staff'), F.formMissing(ot, { days: [], why: 'x', total: 2 }, 'staff').map(m => m.k)], [[], ['days']], 'overtime: the day(s), why, and the total hours');
  eq(F.formMissing(ce, { course: 'Radiology course', from: today, items: ['air', 'other'] }, 'staff').map(m => m.k), ['itemsOther'], 'CE: “Other” ticked needs to say what');

  const now = Date.now(), base = o => Object.assign({ sid: 'riley', kind: 'form', form: 'accident', fv: 1, aud: 'hr', f: accStaff, at: now, sign: {}, events: [{ a: 'send', by: 'riley', at: now }] }, o || {});
  eq([F.okForm(base()), F.okForm(base({ aud: 'owner' })), F.okForm(base({ form: 'pregnancy' })), F.okForm(base({ form: 'nope' })), F.okForm(base({ kind: 'scrubs' })), F.okForm(base({ f: [] })), F.okForm(base({ f: Object.assign({}, accStaff, { time: '9:40pm' }) }))],
    [true, false, false, false, false, false, false], 'a saved form: a form to send, with the audience it allows and each value the right kind (a printout is never saved)');
  eq([F.okForm(base({ at: 'today' })), F.okForm(base({ sign: { hr: { by: 'sarah' } } })), F.okForm(base({ sign: { hr: { by: 'sarah', at: now, n: 'Sarah' } } })), F.okForm(base({ back: { by: 'sarah', at: now, note: 'x'.repeat(601) } })), F.okForm(base({ decision: { s: 'approved', by: 'sarah', at: now, note: 'Filed' } })), F.okForm(base({ events: Array.from({ length: 81 }, () => ({ a: 'edit', by: 'riley', at: now })) }))],
    [false, false, true, false, true, false], '…signatures, a send-back and a decision say who and when; notes and history have limits');
  eq([F.okForm(base({ f: Object.assign({}, accStaff, { newer: 'A field from a newer Time Off' }) })), F.okForm(base({ f: Object.assign({}, accStaff, { newer: { x: 1 } }) }))], [true, false], '…a field from a newer copy of Time Off is kept if it’s plain (text, a number, yes/no)');
  ok(F.okPerk(base()) && !F.okPerk(base({ aud: 'owner' })) && !A.okPerk(base()), 'requests: a form is checked as a form (a copy of Time Off without forms opens none)');
  eq([F.formTooBig(base()), F.okForm(base({ f: Object.assign({}, accStaff, { how: 'x'.repeat(1200), cause: 'x'.repeat(600), injury: 'x'.repeat(400), doctor: 'x'.repeat(300), prevent: 'x'.repeat(800) }), decision: { s: 'approved', by: 'sarah', at: now, note: 'n'.repeat(500) } }))], ['', true], 'an ordinary form isn’t too long; nor is one with long answers in every box');
  const huge = base({ form: 'harass', aud: 'owner', f: { day: today, position: 'x', complaint: 'c'.repeat(600), what: 'w'.repeat(1400), acted: 'a'.repeat(1000), resolution: 'r'.repeat(900) }, events: Array.from({ length: 6 }, (_, i) => ({ a: 'back', by: 'amir', at: now + i, note: 'n'.repeat(500 - i) })) });
  const fitted = F.formFit(JSON.parse(JSON.stringify(huge)));
  ok(!F.okForm(huge) && F.bytesOf(fitted) <= F.FORM_MAX && fitted.events.length === 6 && fitted.events[0].note && fitted.events[5].note && !fitted.events[1].note && fitted.events.findIndex(e => !e.note) === 1 && fitted.events.slice(1, 5).map(e => !!e.note).join() === fitted.events.slice(1, 5).map(e => !!e.note).sort().join(), 'too long with six send-backs: the oldest notes give way first, only as many as needed (the first and the latest stay, every line kept) — ' + F.bytesOf(huge) + ' → ' + F.bytesOf(fitted) + ' bytes');
  const many = base({ form: 'harass', aud: 'owner', f: { day: today, position: 'x', witness: 'w'.repeat(200), manager: 'm'.repeat(80), complaint: 'c'.repeat(600), what: 'w'.repeat(1400), acted: 'a'.repeat(1000), resolution: 'r'.repeat(900) }, events: Array.from({ length: 40 }, (_, i) => ({ a: i % 2 ? 'back' : 'resend', by: i % 2 ? 'amir' : 'riley', at: now + i, note: 'n'.repeat(300) })) });
  const m2 = F.formFit(JSON.parse(JSON.stringify(many)));
  ok(F.bytesOf(m2) <= F.FORM_MAX && m2.events.length < 40 && m2.events.length >= 4 && m2.events[0].at === now && m2.events[m2.events.length - 1].at === now + 39, '…a very long history keeps its first line and the latest ones (' + m2.events.length + ' of 40 lines)');
  const big1 = base({ form: 'concern', aud: 'owner', f: { position: 'x', reason: 'r'.repeat(6000) } });
  ok(/^This form is longer than it can hold — shorten “The reason for my concern” by about \d+0 characters\.$/.test(F.formTooBig(big1)), 'too long to seal: the sender is told which box to shorten, and by about how much — ' + F.formTooBig(big1));
  const big2 = base({ f: Object.assign({}, accStaff, { prevent: 'p'.repeat(6000) }) });
  ok(/— shorten “Steps taken so it doesn’t happen again” by about/.test(F.formTooBig(big2, 'hr')), '…the office, its own part — ' + F.formTooBig(big2, 'hr'));
  const nearly = k => base({ f: Object.assign({}, accStaff, { how: 'h'.repeat(k) }), events: [{ a: 'send', by: 'riley', at: now }, { a: 'file', by: 'sarah', at: now, note: 'n'.repeat(500) }] });
  let k0 = 1000; while (F.bytesOf(nearly(k0)) < F.FORM_MAX + 200) k0 += 10;
  ok(/— shorten your note by about/.test(F.formTooBig(nearly(k0), 'hr')), '…or the note just written, when shortening it would do — ' + F.formTooBig(nearly(k0), 'hr'));
  ok(/the answers it was sent with take up most of the room/.test(F.formTooBig(nearly(k0 + 800), 'hr')), '…and when shortening the office’s part couldn’t do it, it says so instead of naming a box — ' + F.formTooBig(nearly(k0 + 800), 'hr'));
  const fdPick = F.formField(adv, 'repay'), fdChecks = F.formField(ded, 'selfCov');
  eq([F.okValue(fdPick, 'loan'), F.okValue(fdPick, 'loan', true), F.okValue(fdChecks, ['medical', 'life']), F.okValue(fdChecks, ['medical', 'life'], true), F.okValue(fdChecks, ['medical', 'medical'], true), F.okValue(fAcc('treatedBy'), 'x'.repeat(300)), F.okValue(fAcc('treatedBy'), 'x'.repeat(300), true), F.okValue(fdPick, 7, true)],
    [false, true, false, true, false, false, true, false], 'reading (loose): an option or a longer answer from a newer copy of Time Off is taken; saving isn’t; a wrong kind of value never is');
  eq([F.okForm(base({ f: Object.assign({}, accStaff, { treated: true, treatedBy: 'x'.repeat(300) }) })), F.okForm(base({ f: Object.assign({}, accStaff, { treated: true, treatedBy: 'x'.repeat(300) }) }), true)], [false, true], '…so a form a newer copy saved still opens on an older one');
  eq([F.okForm(base({ sign: { staff: { by: 'sarah', at: now, n: 'Sarah' } } })), F.okForm(base({ sign: { staff: { by: 'riley', at: now, n: 'Riley' } } })), F.okForm(base({ decision: { s: 'maybe', by: 'amir', at: now } })), F.okForm(base({ sid: 7 }))], [false, true, false, false], 'the sender’s signature is the sender’s; a decision is approved, not approved or cancelled');
  eq([F.okValue(F.formField(adv, 'amount'), 0), F.okValue(F.formField(adv, 'amount'), 1), F.formMissing(adv, { amount: 0, repay: 'pto' }, 'staff').map(m => m.msg)], [false, true, ['Amount doesn’t look right.']], 'a salary advance of $0 isn’t one (money keeps its minimum)');
  ok(F.FORM_MAX <= 5984 - 16 && Math.ceil((F.FORM_MAX + 16) / 3) * 4 <= 8000, 'the limit fits the database’s: base64 of the form and the seal’s 16 bytes, at most 8,000 characters');

  const e0 = [{ a: 'send', by: 'riley', at: 1000 }];
  const e1 = F.formEvent(e0, { a: 'edit', by: 'riley', at: 2000 }), e2 = F.formEvent(e1, { a: 'edit', by: 'riley', at: 3000 }), e3 = F.formEvent(e2, { a: 'edit', by: 'riley', at: 3000 + 31 * 60000 }), e4 = F.formEvent(e3, { a: 'edit', by: 'sarah', at: 3000 + 32 * 60000 }), e5 = F.formEvent(e4, { a: 'save', by: 'sarah', at: 3000 + 33 * 60000 });
  eq([e1.length, e2.length, e2[1].at, e3.length, e4.length, e5.length, e0.length], [2, 2, 3000, 3, 4, 5, 1], 'history: changes by the same person within half an hour count once (at the latest time); later, or by someone else, they count again; the old list isn’t changed');
  let long = e0; for (let i = 0; i < 60; i++) long = F.formEvent(long, { a: i % 2 ? 'back' : 'resend', by: i % 2 ? 'sarah' : 'riley', at: 5000 + i });
  ok(long.length === F.FORM_EVENTS && long[0].a === 'send' && long[long.length - 1].at === 5059 && long[1].at === 5000 + 60 - F.FORM_EVENTS + 1, 'a long history keeps the first line (sent) and the latest ' + (F.FORM_EVENTS - 1));

  eq([['accident', 'pending'], ['accident', 'pending', { back: { by: 'sarah' } }], ['accident', 'approved'], ['deduct', 'approved'], ['concern', 'approved'], ['overtime', 'denied'], ['ce', 'cancelled', { sid: 'riley', decision: { by: 'riley' } }], ['ce', 'cancelled', { sid: 'riley', decision: { by: 'amir' } }]].map(([form, status, o]) => F.formStatus(Object.assign({ form, status }, o || {}))[0]),
    ['Waiting', 'Sent back', 'Filed', 'Set up', 'Answered', 'Not approved', 'Taken back', 'Cancelled'], 'where a form stands, in its own words');
  eq([F.formSay('I, {name}, authorize {employer} to take', { name: 'Riley Example' }), F.formSay('I, {name}, authorize {employer} to take')], ['I, Riley Example, authorize Next Level Orthodontics to take', 'I, ________, authorize Next Level Orthodontics to take'], 'a form’s sentences, with the person’s name and the office’s');
  ok(F.FORM_ORDER.filter(id => F.formDef(id).sum).every(id => typeof F.formDef(id).sum({}) === 'string'), 'each form’s one-line summary works on an empty form');
  eq([F.formDef('accident').sum(accStaff).split(' · ')[1], F.formDef('deduct').sum({ self: true, selfAmt: 42.5, selfPer: 'period' }), F.formDef('advance').sum({ amount: 300, repay: 'pay', pays: [{}, {}] })], ['Sterilization', '$42.50 per pay period, employee only', '$300 · 2 payments'], '…and says what it’s about');
  eq([F.clip('  a   b  ', 10), F.clip('abcdefghijk', 5), F.optLabel([['a', 'Apple']], 'a'), F.optLabel([['a', 'Apple']], 'z'), F.optLabel(null, null)], ['a b', 'abcd…', 'Apple', 'z', ''], 'small helpers: a shortened line; an option’s words');
}

(async () => {
  const fs = require('fs'), path = require('path'), FX = path.join(__dirname, 'fixtures');
  const file = n => { const b = fs.readFileSync(path.join(FX, n)); return { name: n, size: b.length, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
  const json = JSON.parse(fs.readFileSync(path.join(FX, 'old-sheet.json'), 'utf8'));
  const fromJSON = M.parseOldSheet({ tabs: new Map(Object.entries(json.tabs)), date1904: false });
  const same = (x, m) => { eq(JSON.stringify(x.people), JSON.stringify(fromJSON.people), m + ': people'); eq(JSON.stringify(x.reqs), JSON.stringify(fromJSON.reqs), m + ': requests'); eq(JSON.stringify(x.log), JSON.stringify(fromJSON.log), m + ': balance log'); eq(JSON.stringify([x.closures, x.blackouts]), JSON.stringify([fromJSON.closures, fromJSON.blackouts]), m + ': closures, blackouts'); };
  eq(JSON.stringify(fromJSON.people), JSON.stringify(D.people), 'the fixture is the made-up Sheet as of Oct 8');
  const xl = await M.readOldSheet([file('old-sheet.xlsx')]);
  eq(Array.from(xl.tabs.keys()), ['Requests', 'BenefitsEmployees', 'FormerStaff', 'BalanceLog', 'Holidays', 'Blackouts'], '.xlsx: every tab, by name');
  same(M.parseOldSheet(xl), '.xlsx (dates and times as Excel numbers)');
  const csv = await M.readOldSheet(fs.readdirSync(FX).filter(n => n.endsWith('.csv')).map(file));
  eq(Array.from(csv.tabs.keys()).sort(), ['BalanceLog', 'BenefitsEmployees', 'Blackouts', 'FormerStaff', 'Holidays', 'Requests'], 'CSV files: the tab from each file’s name');
  same(M.parseOldSheet(csv), 'CSV');
  let e1 = ''; try { M.parseOldSheet({ tabs: new Map([['Sheet1', [['a', 'b']]]]) }); } catch (e) { e1 = e.message; }
  ok(/doesn’t look like the old Time-Off Sheet/.test(e1), 'some other file: “doesn’t look like the old Time-Off Sheet”');
  let e2 = ''; try { await M.readOldSheet([{ name: 'x.pdf', size: 10, arrayBuffer: async () => new Uint8Array([0x25, 0x50, 0x44, 0x46, 1, 2]).buffer }]); } catch (e) { e2 = e.message; }
  ok(/PDF/.test(e2), 'a PDF: told to download the .xlsx');
  eq([M.toISODate(46303), M.toISODate('10/8/2026'), M.toISODate('2026-10-08 14:05:00'), M.toISODate('nope'), M.toISODate('2026-02-30')], ['2026-10-08', '2026-10-08', '2026-10-08', '', ''], 'dates: Excel numbers, US and ISO text; not-dates are blank');
  eq(new Date(M.toWhenMs(46303.5)).toString().slice(16, 21), '12:00', 'an Excel date-time is office (local) time');

  section('The front-desk email says exactly when (Dr. A, 14 Oct 2026)');
  {
    // views.js with just what deskMail needs: the front-desk switch and first names
    const pre = ['const ACT = {}, CHG = {};', 'const S = { settings: { to: {} } };', 'function shortName(s) { return { riley: "Riley" }[s] || s; }'].join('\n');
    const V = load(['core.js', 'policy.js', 'views.js'], pre);
    // a Tuesday to Friday this year (the email leaves out this year), Mon–Thu office days
    let d = new Date().getFullYear() + '-10-01'; while (V.weekday(d) !== 2) d = V.addDays(d, 1);
    const tue = d, thu = V.addDays(d, 2), mon = V.addDays(d, -1), day = V.fmtDayY(tue);
    const M2 = (o, k) => V.deskMail(Object.assign({ sid: 'riley', type: 'vac', note: 'Beach trip', cover: 'Casey', start: tue, end: tue, part: 'full' }, o), k || 'block');
    const tm = M2({ part: 'time', from: '14:00', to: '15:30' });
    eq(tm, { subject: 'Schedule block needed: Riley, ' + V.fmtRange(tue, tue) + ', 2:00–3:30 PM', text: 'Please block the schedule for Riley on ' + day + ' from 2:00 PM to 3:30 PM (1.5 hours). Their time off was approved.\n\n— NLO Time Off' }, 'specific times: the day and exactly when, in the subject and the email');
    ok(/\(1 hour\)/.test(M2({ part: 'time', from: '08:00', to: '09:00' }).text) && /from 8:00 AM to 8:30 AM \(0\.5 hours\)/.test(M2({ part: 'time', from: '08:00', to: '08:30' }).text), '…“(1 hour)”, “(0.5 hours)”');
    eq(M2({ part: 'time', from: '15:30', to: '17:30', start: mon, end: thu }).text.split('.')[0], 'Please block the schedule for Riley from 3:30 PM to 5:30 PM each day, ' + V.fmtDayY(mon) + ' to ' + V.fmtDayY(thu) + ' (2 hours a day)', '…several days: the times each day');
    ok(/, 3:30–5:30 PM each day$/.test(M2({ part: 'time', from: '15:30', to: '17:30', start: mon, end: thu }).subject), '…and in the subject');
    eq(M2({ part: 'time', from: '14:00', to: '15:30' }, 'release'), { subject: 'Schedule block no longer needed: Riley, ' + V.fmtRange(tue, tue) + ', 2:00–3:30 PM', text: 'Riley’s time off on ' + day + ' from 2:00 PM to 3:30 PM (1.5 hours) was cancelled. Please take the schedule block off.\n\n— NLO Time Off' }, 'cancelled: the same times, “no longer needed”');
    eq([M2({ part: 'am' }).text.split('.')[0], M2({ part: 'pm', start: mon, end: thu }).text.split('.')[0], M2({}).text.split('.')[0], M2({ start: mon, end: thu }).text.split('.')[0]],
      ['Please block the schedule for Riley on ' + day + ' (morning)', 'Please block the schedule for Riley on ' + V.fmtDayY(mon) + ' to ' + V.fmtDayY(thu) + ' (afternoon each day)', 'Please block the schedule for Riley on ' + day + ' (full day)', 'Please block the schedule for Riley on ' + V.fmtDayY(mon) + ' to ' + V.fmtDayY(thu) + ' (full days)'],
      'a morning, afternoons, a full day, full days (no more “(morning (am))”)');
    ok(/, morning$/.test(M2({ part: 'am' }).subject) && /, afternoon$/.test(M2({ part: 'pm' }).subject) && M2({}).subject === 'Schedule block needed: Riley, ' + V.fmtRange(tue, tue), '…the subject says morning or afternoon too');
    eq([M2({ part: 'h2' }).text.split('.')[0], M2({ part: 'h4', start: mon, end: thu }).text.split('.')[0]], ['Please block the schedule for Riley on ' + day + ' (2 hours — no times given)', 'Please block the schedule for Riley on ' + V.fmtDayY(mon) + ' to ' + V.fmtDayY(thu) + ' (4 hours each day — no times given)'], 'an old 2-/4-hour request: says no times were given');
    ok(['time', 'am', 'full', 'h2'].every(p => !/Beach|Casey|vac|Vacation/i.test(JSON.stringify(M2({ part: p, from: '14:00', to: '15:30' })))), 'never the kind of time off, notes or who covers');
    V.S.settings.to.frontDesk = false;
    ok(M2({ part: 'time', from: '14:00', to: '15:30' }) === null, 'front-desk emails off: none');
  }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();

