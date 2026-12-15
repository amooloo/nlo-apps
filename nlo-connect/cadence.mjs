// NLO Connect: Cadence (cadence.html), the office's recurring checklists. READ ONLY. Amir, 15 Dec 2026 (on a call):
// "connect that so I can ask you ... how are we doing with ... tasks, who is behind, who is not doing their ... task, or who
// is being late. And you can give me specific answers instead of me trying to dig in into the app itself."
//
// Cadence lives in NLO Cases' Firestore once moved there (cadMeta/moved.on): cadState/config (checklists, roles, staff,
// duties and their holders), cadState/day (today and the quarter), cadState/timeoff (its out-of-office board) and
// cadInst/<id> (each day's lists). Nothing there is patient data, so nothing is sealed. These tools only read.
//
// Counting follows Cadence's own scoreboard: a list counts once its due time has passed (lists from 27 Jul 2026 on, event
// lists never), and it is on time when certified. Here we also tell certified late (certified after its due time that day)
// from never finished.

const EPOCH = '2026-07-27';
const DONE = ['certified', 'in-review', 'failed'];

export function addCadenceTools({ tool, S, store, cfg, now, todayIn, addDays, moved, officeOut }) {
  const arr = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : v && typeof v === 'object' ? Object.values(v).filter(x => x && typeof x === 'object') : [];
  const okDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + 'T12:00:00Z').toISOString().slice(0, 10) === v;
  async function instancesBetween(from, to) {
    const docs = await store.between('cadInst', 'date', from, to);
    return docs.map(d => Object.assign({}, d.data, { id: d.data.id || d.id })).filter(i => typeof i.date === 'string' && i.date >= from && i.date <= to);
  }
  async function setup() {
    await moved('cadMeta/moved', 'Cadence');
    const [c, day, toff] = await Promise.all([store.get('cadState/config'), store.get('cadState/day'), store.get('cadState/timeoff')]);
    if (!c) throw new Error('Cadence has no setup in this project yet.');
    const C = c.data || {}, today = todayIn(cfg.tz, now()), D = (day && day.data) || {};
    const board = Object.entries((toff && toff.data.e) || {}).map(([k, o]) => o && typeof o === 'object' && okDate(o.date) ? Object.assign({ id: k }, o) : null).filter(Boolean);
    return { staff: arr(C.staff).filter(s => s.id), checklists: arr(C.checklists).filter(x => x.id), positions: arr(C.positions).filter(x => x.id), roles: arr(C.roles),
      board, today, cadToday: String(D.today || today), quarter: String(D.currentQuarter || (today.slice(0, 4) + '-Q' + (Math.floor((+today.slice(5, 7) - 1) / 3) + 1))) };
  }
  const minOf = t => { const m = /^(\d{1,2}):(\d{2})\s*([ap])m?$/i.exec(String(t || '').trim()); if (!m) return 1440; let h = +m[1] % 12; if (m[3].toLowerCase() === 'p') h += 12; return h * 60 + +m[2]; };
  const clock = m => m >= 1440 ? 'end of day' : (((Math.floor(m / 60) + 11) % 12) + 1) + ':' + String(m % 60).padStart(2, '0') + (m < 720 ? ' AM' : ' PM');
  const nowMin = () => { const p = new Intl.DateTimeFormat('en-GB', { timeZone: cfg.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(now())).split(':'); return +p[0] * 60 + +p[1]; };
  const nameOf = (st, id) => id ? ((st.staff.find(s => s.id === id) || {}).name || 'someone no longer on Cadence') : '';
  const chk = (st, i) => st.checklists.find(c => c.id === i.checklistId) || {};
  const listName = (st, i) => chk(st, i).name || 'a list no longer in Cadence';
  const sched = (st, i) => chk(st, i).schedule || {};
  const isEvent = (st, i) => sched(st, i).kind === 'event';
  const outOn = (st, sid, date, m) => st.board.some(o => o.staffId === sid && o.date === date && (!o.scope || o.scope === 'full' || (o.scope === 'am' && m < 720) || (o.scope === 'pm' && m >= 720)));
  const items = i => { const m = i.items && typeof i.items === 'object' ? i.items : {}; const order = Array.isArray(i.itemOrder) ? i.itemOrder : Object.keys(m); return order.map(k => m[k]).filter(x => x && typeof x === 'object'); };
  function judge(st, i, nm) {
    const dueMin = minOf(sched(st, i).dueTime), due = !isEvent(st, i) && i.date >= EPOCH && (i.date < st.today || (i.date === st.today && dueMin <= nm));
    const it = items(i), cm = i.certifiedAt ? minOf(i.certifiedAt) : null, certified = DONE.includes(i.status);
    const late = certified && cm != null && cm < 1440 && dueMin < 1440 && cm > dueMin;
    return { due, dueMin, certified, late, lateBy: late ? cm - dueMin : 0, missed: due && !certified, itemsDone: it.filter(x => x.checked === true).length, itemsTotal: it.length,
      whileOut: !!i.assigneeId && outOn(st, i.assigneeId, i.date, dueMin) };
  }
  const row = (st, i, j) => ({ date: i.date, checklist: listName(st, i), person: nameOf(st, i.assigneeId) || '(nobody)', due: clock(j.dueMin),
    status: i.status === 'in-review' ? 'certified, inspection open' : i.status === 'failed' ? 'certified, failed inspection' : i.status === 'certified' ? (j.late ? 'certified late' : 'certified')
      : j.missed ? (i.date < st.today ? 'not done' : 'past due today') : i.status === 'in-progress' ? 'started' : 'not started',
    certifiedAt: i.certifiedAt || undefined, lateByMinutes: j.late ? j.lateBy : undefined, certifiedBy: i.certifiedBy && i.certifiedBy !== i.assigneeId ? nameOf(st, i.certifiedBy) || undefined : undefined,
    items: j.itemsDone + '/' + j.itemsTotal, personWasOut: j.whileOut || undefined });
  function period(a, today) {
    if (a.from || a.to) { const f = okDate(a.from) ? a.from : today, t = okDate(a.to) ? a.to : today; return f <= t ? [f, t] : [t, f]; }
    const p = a.period || 'week', m1 = today.slice(0, 8) + '01';
    if (p === 'today') return [today, today];
    if (p === 'yesterday') return [addDays(today, -1), addDays(today, -1)];
    if (p === 'month') return [m1, today];
    if (p === 'last month') return [addDays(m1, -1).slice(0, 8) + '01', addDays(m1, -1)];
    if (p === '30 days') return [addDays(today, -29), today];
    const wd = new Date(today + 'T12:00:00Z').getUTCDay(); return [addDays(today, -((wd + 6) % 7)), today]; // this week, from Monday
  }
  const pct = (a, b) => b ? Math.round(100 * a / b) : null;
  function findPerson(st, q) {
    const s = String(q || '').trim().toLowerCase().replace(/^dr\.?\s+/, ''), nm = p => String(p.name || '').toLowerCase();
    let hit = st.staff.filter(p => nm(p) === s);
    if (hit.length !== 1) hit = st.staff.filter(p => nm(p).startsWith(s));
    if (hit.length !== 1) hit = st.staff.filter(p => nm(p).includes(s));
    if (hit.length === 1) return { p: hit[0] };
    return { err: hit.length ? 'More than one person matches "' + q + '": ' + hit.map(p => p.name).join(', ') + '.' : 'Nobody on Cadence is called "' + q + '". On Cadence: ' + st.staff.map(p => p.name).join(', ') + '.' };
  }
  const periodProps = {
    period: S('today, yesterday, week (this week from Monday, the default), month (this month so far), last month or 30 days', { enum: ['today', 'yesterday', 'week', 'month', 'last month', '30 days'] }),
    from: S('YYYY-MM-DD, instead of period'), to: S('YYYY-MM-DD, instead of period') };

  tool('cadence_overview', 'Cadence (the office\'s recurring checklists): how the team is doing for a period - each person\'s lists that came due, certified on time, certified late and not done, worst first (who is behind); the checklists missed most; today\'s lists past due now and lists nobody has; who Cadence shows out today. Also Cadence\'s own 30-day on-time score per person, as its scoreboard shows. Read only.', periodProps, [], async a => {
    const st = await setup(), nm = nowMin(), [from, to] = period(a, st.today), lo30 = addDays(st.today, -30);
    const all = await instancesBetween(from < lo30 ? from : lo30, to > st.today ? to : st.today);
    const people = {}, byList = {}, T = { due: 0, onTime: 0, late: 0, notDone: 0, failed: 0, nobody: 0 };
    all.filter(i => i.date >= from && i.date <= to).forEach(i => { const j = judge(st, i, nm); if (!j.due) return;
      T.due++; if (j.certified) { if (j.late) T.late++; else T.onTime++; } else T.notDone++; if (i.status === 'failed') T.failed++;
      if (i.assigneeId) { const p = people[i.assigneeId] = people[i.assigneeId] || { due: 0, onTime: 0, late: 0, notDone: 0, failed: 0, out: 0 };
        p.due++; if (j.certified) { if (j.late) p.late++; else p.onTime++; } else p.notDone++; if (i.status === 'failed') p.failed++; if (j.whileOut) p.out++; }
      else if (!j.certified) T.nobody++;
      if (!j.certified) { const k = listName(st, i); byList[k] = (byList[k] || 0) + 1; } });
    const rows = Object.keys(people).map(sid => { const p = people[sid]; return { person: nameOf(st, sid), due: p.due, certifiedOnTime: p.onTime, certifiedLate: p.late, notDone: p.notDone,
      failedInspection: p.failed || undefined, onTimePct: pct(p.onTime, p.due), dueWhileMarkedOut: p.out || undefined }; })
      .sort((x, y) => (x.onTimePct ?? 101) - (y.onTimePct ?? 101) || y.notDone - x.notDone);
    const s30 = {}; all.filter(i => i.date >= lo30 && i.assigneeId).forEach(i => { const j = judge(st, i, nm); if (!j.due) return; const x = s30[i.assigneeId] = s30[i.assigneeId] || [0, 0]; x[0]++; if (i.status === 'certified') x[1]++; });
    const tj = all.filter(i => i.date === st.today).map(i => [i, judge(st, i, nm)]);
    return { from, to,
      team: { due: T.due, certifiedOnTime: T.onTime, certifiedLate: T.late, notDone: T.notDone, failedInspection: T.failed || undefined, onTimePct: pct(T.onTime, T.due), notDoneWithNobodyOnIt: T.nobody || undefined },
      people: rows, behind: rows.filter(r => r.notDone > 0 || r.certifiedLate > 0).map(r => r.person),
      missedMost: Object.entries(byList).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([checklist, times]) => ({ checklist, timesNotDone: times })),
      today: { date: st.today, lists: tj.length, certified: tj.filter(([, j]) => j.certified).length, pastDueNow: tj.filter(([, j]) => j.missed).map(([i, j]) => row(st, i, j)),
        notYetDue: tj.filter(([i, j]) => !j.due && !j.certified && !isEvent(st, i)).length, nobodyHasIt: tj.filter(([i, j]) => !i.assigneeId && !j.certified).map(([i, j]) => row(st, i, j)),
        outOnCadence: st.board.filter(o => o.date === st.today).map(o => nameOf(st, o.staffId) + (o.scope === 'am' ? ' (morning)' : o.scope === 'pm' ? ' (afternoon)' : '')),
        note: st.cadToday === st.today ? undefined : 'Cadence\'s day is still ' + st.cadToday + ': today\'s lists are made when a Cadence screen opens today.' },
      cadenceScore30Days: Object.keys(s30).map(sid => ({ person: nameOf(st, sid), onTimePct: pct(s30[sid][1], s30[sid][0]) })).sort((x, y) => (y.onTimePct ?? -1) - (x.onTimePct ?? -1)),
      note: 'A list counts once its due time has passed. Certified late = certified after its due time that day. Event lists and lists before 27 Jul 2026 are not counted, as on Cadence\'s scoreboard.' };
  });

  tool('cadence_lists', 'Cadence: the lists themselves for a person, a checklist or the whole team in a period - date, checklist, who has it, due time, status (certified, certified late and by how many minutes, not done, past due today, started, not started, inspection open or failed), when certified and items done. show picks missed (default), late, open (not certified yet), done or all. Read only.', Object.assign({
    person: S('A staff name (first name is enough)'), checklist: S('Part of a checklist name'), show: S('missed (default), late, open, done or all', { enum: ['missed', 'late', 'open', 'done', 'all'] }),
    limit: { type: 'integer', minimum: 1, maximum: 300 } }, periodProps), [], async a => {
    const st = await setup(), nm = nowMin(), [from, to] = period(a, st.today); let who = null;
    if (a.person) { const f = findPerson(st, a.person); if (f.err) return { error: f.err }; who = f.p; }
    const q = String(a.checklist || '').toLowerCase(), show = a.show || 'missed';
    const keep = (i, j) => show === 'all' || (show === 'missed' ? j.missed : show === 'late' ? j.late : show === 'open' ? !j.certified : j.certified);
    const out = (await instancesBetween(from, to)).filter(i => (!who || i.assigneeId === who.id) && (!q || listName(st, i).toLowerCase().includes(q)) && !isEvent(st, i))
      .map(i => [i, judge(st, i, nm)]).filter(([i, j]) => keep(i, j)).sort(([x, j1], [y, j2]) => x.date.localeCompare(y.date) || j1.dueMin - j2.dueMin);
    return { from, to, person: who ? who.name : undefined, show, count: out.length, lists: out.slice(0, a.limit || 100).map(([i, j]) => row(st, i, j)) };
  });

  tool('cadence_setup', 'Cadence\'s setup: each checklist (how often, due time, and who gets it: a duty and its holder this quarter, the team, or everyone in a role), the duties with their holders and rotations, staff names and roles, and who is out in the next 14 days on Cadence\'s out-of-office board and on the Office Calendar / NLO Time Off - including anyone out there but not on Cadence\'s board, whom Cadence would still give lists. Read only.', {}, [], async () => {
    const st = await setup(), q = st.quarter, role = id => (st.roles.find(r => r.id === id) || {}).name || '';
    const holder = p => p.rotation && p.rotation.mode === 'auto' ? 'rotates through ' + (role(p.rotation.roleId) || 'a role') + ' (' + (p.rotation.cadence || 'daily') + ')' : nameOf(st, (p.holders || {})[q]) || '(nobody)';
    const lists = st.checklists.filter(c => !c.archived).map(c => { const p = c.positionId ? st.positions.find(x => x.id === c.positionId) : null, s = c.schedule || {};
      return { checklist: c.name, often: s.kind === 'event' ? 'when it comes up' : String(s.frequency || ''), due: s.kind === 'event' ? undefined : clock(minOf(s.dueTime)),
        goesTo: c.assignMode === 'perPerson' ? 'everyone who is ' + (role(c.roleId) || 'in its role') + ' (own copy each)' : p ? 'duty "' + p.name + '": ' + holder(p) : 'the team (' + (role(c.roleId) || 'anyone') + ' can claim it)' }; });
    const end = addDays(st.today, 14);
    const board = st.board.filter(o => o.date >= st.today && o.date <= end).sort((x, y) => x.date.localeCompare(y.date))
      .map(o => ({ person: nameOf(st, o.staffId), date: o.date, part: o.scope === 'am' ? 'morning' : o.scope === 'pm' ? 'afternoon' : 'all day' }));
    let cal = [], calNote; try { cal = await officeOut(st.today, end); } catch (e) { calNote = 'The Office Calendar\'s time off could not be read just now.'; }
    const first = s => String(s || '').toLowerCase().replace(/^dr\.?\s+/, '').split(/\s+/)[0], gap = [];
    cal.forEach(o => { const p = st.staff.find(s => first(s.name) === first(o.name)); if (!p) return;
      for (let d = o.startDate < st.today ? st.today : o.startDate; d <= (o.endDate || o.startDate) && d <= end; d = addDays(d, 1)) {
        const wd = new Date(d + 'T12:00:00Z').getUTCDay(); if (wd === 0 || wd === 6) continue;
        if (!st.board.some(b => b.staffId === p.id && b.date === d)) gap.push({ person: p.name, date: d }); } });
    return { quarter: q, staff: st.staff.filter(s => s.status !== 'admin').map(s => ({ name: s.name, role: role(s.roleId) || undefined })), checklists: lists,
      duties: st.positions.map(p => ({ duty: p.name, holderThisQuarter: holder(p), lists: st.checklists.filter(c => c.positionId === p.id && !c.archived).map(c => c.name) })),
      outOnCadence: board, outOnOfficeCalendar: cal.map(o => ({ person: o.name, from: o.startDate, to: o.endDate || o.startDate })), outButNotOnCadence: gap, note: calNote };
  });
}
