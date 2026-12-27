// NLO Connect: Cadence (cadence.html), the office's recurring checklists. READ ONLY. Amir, 15 Dec 2026 (on a call):
// "connect that so I can ask you ... how are we doing with ... tasks, who is behind, who is not doing their ... task, or who
// is being late. And you can give me specific answers instead of me trying to dig in into the app itself."
//
// Cadence lives in NLO Cases' Firestore once moved there (cadMeta/moved.on): cadState/config (checklists, roles, staff,
// duties and their holders), cadState/day (today and the quarter), cadState/timeoff (its out-of-office board) and
// cadInst/<id> (each day's lists). Nothing there is patient data, so nothing is sealed.
//
// Changes, added on his yes the same day ("Add them"), each only with Dr. A's yes (confirmed: true; called without it they
// change nothing and show exactly what would change):
// - cadence_assign: give a day's lists to a person, or take them off someone (back to the team), as Claim does in the app.
// - cadence_duty: make a person the holder of a duty (a series of lists) for a quarter, as Rotations & duties does.
// - cadence_mark_out: put a person on Cadence's out-of-office board for a day (all day, morning or afternoon), as its Out
//   button does, and take that day's open lists off them (to the team, or to someone else).
// - cadence_line_add (26 Dec 2026, on a call: "I want you to be able to add lines to the checklist"): put a line at the end
//   of a checklist, as "+ Add item" and Save do in its editor. Only the checklist changes (cadState/config): each day's
//   lists already made keep the lines they were made with, and the next ones have the new line. cadence_lines reads a
//   checklist's lines.
// - cadence_week_split (26 Dec 2026, "Yes, build it"): spread a weekly checklist's lines over the office's days, one
//   checklist per day, each with that day as its weekday (schedule.weekday: Cadence's day maker goes by it, and its editor
//   keeps it on Save). The old checklist is archived whole, never emptied or deleted: Cadence shows a past list's items by
//   looking them up on its checklist, and the scoreboards need it there. Undo archives the day checklists and brings it back.
// Each change is one Firestore commit: the lists or setup only if nobody changed them since they were read, a line in
// Cadence's own activity log (cadAudit) and NLO Connect's sealed change log (app 'cadence'). Never a delete: a person's own
// copy of a list is taken off them, not removed (undoing a line takes that line off its checklist, as the editor's x does). undo_change puts back what it changed (what was changed again since, or
// certified, is left alone).
//
// Counting follows Cadence's own scoreboard: a list counts once its due time has passed (lists from 27 Jul 2026 on, event
// lists never), and it is on time when certified. Here we also tell certified late (certified after its due time that day)
// from never finished.

/* A weekly checklist spread over the week (NLO Connect's cadence_week_split names them "<name> (Monday)" ..., each with its
   weekday) counts as one list a week in the on-time score (Amir, 26 Dec 2026: "do it the fair way ... it's one"): each
   day's list weighs its share of the one, by how many of them came up that week (this week: also the days still to come).
   Every other list weighs a whole one. In 60ths, so the shares are whole numbers. The same function is in cadence.html,
   staff-meeting.html and nlo-connect/cadence.mjs; NLO Connect's tests check the three are the same. */
export function nloShare(checklists, instances, today) {
  const DAY = ["mon", "tues", "wednes", "thurs"], ok = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || "")), at = d => new Date(d + "T12:00:00Z"), dow = d => (at(d).getUTCDay() + 6) % 7;
  const mon = d => { const x = at(d); x.setUTCDate(x.getUTCDate() - dow(d)); return x.toISOString().slice(0, 10); };
  const G = new Map(), up = {}, add = (g, w) => (up[g.k + "|" + w] = up[g.k + "|" + w] || new Set()).add(g.d);
  (checklists || []).forEach(c => { const m = c && c.schedule && /^(.*\S)\s*\((mon|tues|wednes|thurs)day\)$/i.exec(String(c.name || "").trim()), d = m ? DAY.indexOf(m[2].toLowerCase()) : -1;
    if (m && c.schedule.kind !== "event" && c.schedule.weekday === d + 1) G.set(c.id, { k: m[1].toLowerCase(), d, live: !c.archived }); });
  (instances || []).forEach(i => { const g = i && G.get(i.checklistId); if (g && ok(i.date)) add(g, mon(i.date)); });
  G.forEach(g => { if (g.live && g.d >= dow(today)) add(g, mon(today)); });
  return i => { const g = G.get(i.checklistId); return g && ok(i.date) ? 60 / up[g.k + "|" + mon(i.date)].size : 60; };
}

const EPOCH = '2026-07-27';
const DONE = ['certified', 'in-review', 'failed'], OPEN = ['pending', 'in-progress'];

export function addCadenceTools({ tool, S, store, cfg, now, todayIn, addDays, moved, officeOut, ownerSid, sealBody, randId }) {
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
    return { cfgDoc: c, C, toffDoc: toff, staff: arr(C.staff).filter(s => s.id), checklists: arr(C.checklists).filter(x => x.id), positions: arr(C.positions).filter(x => x.id), roles: arr(C.roles),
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
  // who a checklist goes to, and the day it comes up (as Cadence's own day maker picks them: weekly = Tuesday unless the
  // checklist names a day; monthly and quarterly = its day of the month, or the next office day, Monday to Thursday)
  const roleName = (st, id) => (st.roles.find(r => r.id === id) || {}).name || '';
  const holderOf = (st, p) => p.rotation && p.rotation.mode === 'auto' ? 'rotates through ' + (roleName(st, p.rotation.roleId) || 'a role') + ' (' + (p.rotation.cadence || 'daily') + ')' : nameOf(st, (p.holders || {})[st.quarter]) || '(nobody)';
  function goesTo(st, c) {
    const p = c.positionId ? st.positions.find(x => x.id === c.positionId) : null;
    return c.assignMode === 'perPerson' ? 'everyone who is ' + (roleName(st, c.roleId) || 'in its role') + ' (own copy each)' : p ? 'duty "' + p.name + '": ' + holderOf(st, p) : 'the team (' + (roleName(st, c.roleId) || 'anyone') + ' can claim it)';
  }
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function comesUp(c) {
    const s = c.schedule || {}, f = s.frequency, dom = 'day ' + (s.dayOfMonth ?? 1) + ' (or the next office day)';
    if (s.kind === 'event') return 'when it comes up';
    if (f === 'daily') return 'every day, Monday to Thursday';
    if (f === 'weekly') return 'every ' + (DAYS[s.weekday ?? 2] || 'week');
    if (f === 'monthly') return 'every month on ' + dom;
    if (f === 'quarterly') return 'every quarter (' + [0, 3, 6, 9].map(m => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m + (s.startMonth ?? 0) % 3]).join(', ') + ') on ' + dom;
    return String(f || '');
  }
  // one checklist by name: the exact name (dashes, capitals and spaces aside) before part of a name, one in use before an
  // archived one; never a guess between two
  const words = v => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  function findChecklist(st, q) {
    const s = words(q), live = st.checklists.filter(c => !c.archived), full = c => c.name + ' (' + comesUp(c) + ', ' + goesTo(st, c) + ')';
    if (!s) return { err: 'Say which checklist. Checklists: ' + live.map(c => String(c.name).trim()).join('; ') + '.' };
    const pick = l => { const x = l.filter(c => words(c.name) === s); return x.length ? x : l.filter(c => s.split(' ').every(w => words(c.name).split(' ').some(n => n.startsWith(w)))); };
    const hit = pick(live);
    if (hit.length === 1) return { c: hit[0] };
    if (hit.length) return { err: 'More than one checklist matches "' + q + '": ' + hit.map(full).join('; ') + '. Ask Dr. A which.' };
    if (pick(st.checklists).length) return { err: 'That checklist is archived in Cadence, so it makes no lists. Restore it there first.' };
    return { err: 'No checklist is called "' + q + '". Checklists: ' + live.map(c => String(c.name).trim()).join('; ') + '.' };
  }
  const linesOf = c => arr(c.items).map(i => String(i.title || ''));
  const periodProps = {
    period: S('today, yesterday, week (this week from Monday, the default), month (this month so far), last month or 30 days', { enum: ['today', 'yesterday', 'week', 'month', 'last month', '30 days'] }),
    from: S('YYYY-MM-DD, instead of period'), to: S('YYYY-MM-DD, instead of period') };

  tool('cadence_overview', 'Cadence (the office\'s recurring checklists): how the team is doing for a period - each person\'s lists that came due, certified on time, certified late and not done, worst first (who is behind); the checklists missed most; today\'s lists past due now and lists nobody has; who Cadence shows out today. Also Cadence\'s own 30-day on-time score per person, as its scoreboard shows. Read only.', periodProps, [], async a => {
    const st = await setup(), nm = nowMin(), [from, to] = period(a, st.today), lo30 = addDays(st.today, -30);
    const all = await instancesBetween(addDays(from < lo30 ? from : lo30, -6), to > st.today ? to : st.today), share = nloShare(st.checklists, all, st.today); // (whole weeks, for each day's share of a spread list)
    const people = {}, byList = {}, T = { w: 0, okW: 0, due: 0, onTime: 0, late: 0, notDone: 0, failed: 0, nobody: 0 };
    all.filter(i => i.date >= from && i.date <= to).forEach(i => { const j = judge(st, i, nm); if (!j.due) return;
      const w = share(i), good = j.certified && !j.late ? w : 0;
      T.w += w; T.okW += good; T.due++; if (j.certified) { if (j.late) T.late++; else T.onTime++; } else T.notDone++; if (i.status === 'failed') T.failed++;
      if (i.assigneeId) { const p = people[i.assigneeId] = people[i.assigneeId] || { w: 0, okW: 0, due: 0, onTime: 0, late: 0, notDone: 0, failed: 0, out: 0 };
        p.w += w; p.okW += good; p.due++; if (j.certified) { if (j.late) p.late++; else p.onTime++; } else p.notDone++; if (i.status === 'failed') p.failed++; if (j.whileOut) p.out++; }
      else if (!j.certified) T.nobody++;
      if (!j.certified) { const k = listName(st, i); byList[k] = (byList[k] || 0) + 1; } });
    const rows = Object.keys(people).map(sid => { const p = people[sid]; return { person: nameOf(st, sid), due: p.due, certifiedOnTime: p.onTime, certifiedLate: p.late, notDone: p.notDone,
      failedInspection: p.failed || undefined, onTimePct: pct(p.okW, p.w), dueWhileMarkedOut: p.out || undefined }; })
      .sort((x, y) => (x.onTimePct ?? 101) - (y.onTimePct ?? 101) || y.notDone - x.notDone);
    const s30 = {}; all.filter(i => i.date >= lo30 && i.assigneeId).forEach(i => { const j = judge(st, i, nm); if (!j.due) return; const x = s30[i.assigneeId] = s30[i.assigneeId] || [0, 0]; x[0] += share(i); if (i.status === 'certified') x[1] += share(i); });
    const tj = all.filter(i => i.date === st.today).map(i => [i, judge(st, i, nm)]);
    return { from, to,
      team: { due: T.due, certifiedOnTime: T.onTime, certifiedLate: T.late, notDone: T.notDone, failedInspection: T.failed || undefined, onTimePct: pct(T.okW, T.w), notDoneWithNobodyOnIt: T.nobody || undefined },
      people: rows, behind: rows.filter(r => r.notDone > 0 || r.certifiedLate > 0).map(r => r.person),
      missedMost: Object.entries(byList).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([checklist, times]) => ({ checklist, timesNotDone: times })),
      today: { date: st.today, lists: tj.length, certified: tj.filter(([, j]) => j.certified).length, pastDueNow: tj.filter(([, j]) => j.missed).map(([i, j]) => row(st, i, j)),
        notYetDue: tj.filter(([i, j]) => !j.due && !j.certified && !isEvent(st, i)).length, nobodyHasIt: tj.filter(([i, j]) => !i.assigneeId && !j.certified).map(([i, j]) => row(st, i, j)),
        outOnCadence: st.board.filter(o => o.date === st.today).map(o => nameOf(st, o.staffId) + (o.scope === 'am' ? ' (morning)' : o.scope === 'pm' ? ' (afternoon)' : '')),
        note: st.cadToday === st.today ? undefined : 'Cadence\'s day is still ' + st.cadToday + ': today\'s lists are made when a Cadence screen opens today.' },
      cadenceScore30Days: Object.keys(s30).map(sid => ({ person: nameOf(st, sid), onTimePct: pct(s30[sid][1], s30[sid][0]) })).sort((x, y) => (y.onTimePct ?? -1) - (x.onTimePct ?? -1)),
      note: 'A list counts once its due time has passed. Certified late = certified after its due time that day. Event lists and lists before 27 Jul 2026 are not counted, as on Cadence\'s scoreboard. In every on-time %, a weekly checklist spread over the week ("... (Monday)" and so on) counts as one list a week, each day its share; the counts are of the lists themselves.' };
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
    const st = await setup(), q = st.quarter, role = id => roleName(st, id), holder = p => holderOf(st, p);
    const lists = st.checklists.filter(c => !c.archived).map(c => { const s = c.schedule || {};
      return { checklist: c.name, often: s.kind === 'event' ? 'when it comes up' : String(s.frequency || ''), due: s.kind === 'event' ? undefined : clock(minOf(s.dueTime)), goesTo: goesTo(st, c) }; });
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

  tool('cadence_lines', 'Cadence: the lines (items) on one checklist, in order, with the day it comes up, its due time and who gets it. Use it when Dr. A asks what is on a checklist, and before adding a line, to see whether it is there already. Read only.', {
    checklist: S('The checklist\'s name (part of it is enough if only one fits; cadence_setup lists them)') }, ['checklist'], async a => {
    const st = await setup(), f = findChecklist(st, a.checklist); if (f.err) return { error: f.err };
    const c = f.c, s = c.schedule || {};
    return { checklist: c.name, comesUp: comesUp(c), due: s.kind === 'event' ? undefined : clock(minOf(s.dueTime)), goesTo: goesTo(st, c), count: arr(c.items).length,
      lines: arr(c.items).map(i => ({ line: String(i.title || ''), photoNeeded: i.photoRequired === true || undefined, subtasks: arr(i.subtasks).length ? arr(i.subtasks).map(x => String(x.title || '')) : undefined })) };
  });

  /* ----- changing Cadence (only with Dr. A's yes) ----- */
  const esc = x => String(x == null ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const audit = (sid, msg) => { const id = 'aud_' + now().toString(36) + '_' + randId(3);
    const at = new Date(now()).toLocaleTimeString('en-US', { timeZone: cfg.tz, hour: 'numeric', minute: '2-digit' }).replace(/\s?([AP])M$/i, (m, x) => x.toLowerCase());
    return { path: 'cadAudit/' + id, exists: false, serverTime: ['ts'], data: { id, tone: 'info', actor: 'Dr. A', message: msg, detail: 'via Claude (NLO Connect)', at, t0: now(), by: sid } }; };
  const instWrite = (d, to, sid) => ({ path: 'cadInst/' + d.id, data: { assigneeId: to || null, upBy: sid }, mask: ['assigneeId', 'upBy'], serverTime: ['up'], updateTime: d.updateTime });
  const fresh = async ids => (await Promise.all(ids.map(id => store.get('cadInst/' + id)))).map((d, k) => d && Object.assign({ id: ids[k], updateTime: d.updateTime }, d.data));
  async function commitLogged(user, body, writes) {
    const req = 'c' + randId(16), sealed = await sealBody(req, Object.assign({ req, app: 'cadence', by: user, at: new Date(now()).toISOString() }, body));
    try { await store.commit(writes.concat([{ path: 'cxlog/' + req, data: sealed, exists: false, serverTime: ['at'] }])); }
    catch (x) { if ([400, 409, 412].includes(x.status)) return { error: 'Someone changed Cadence a moment ago, so nothing was changed. Read it again, and ask Dr. A again if anything differs.' }; throw x; }
    return { req };
  }
  const notYet = { confirmed: false, note: 'Nothing was changed. Show Dr. A exactly these changes, and call again with the same values and confirmed: true only after his yes.' };
  const yesProp = { type: 'boolean', description: 'true only after Dr. A said yes to exactly the changes this tool showed' };

  tool('cadence_assign', 'Cadence: give a day\'s lists to a person, or take them off someone (to empty: back with the team, as if nobody had claimed them). Only lists not certified yet. Name the lists (several at once), or give from to move all of that person\'s open lists that day. Call it first WITHOUT confirmed: it changes nothing and returns exactly what would change (each list, its date, who has it now and who would have it). Show Dr. A that, and ONLY after his yes call again with the same values and confirmed: true. Logged in Cadence\'s activity log; undo_change puts them back. For every day from now on, use cadence_duty.', {
    lists: { type: 'array', items: { type: 'string' }, description: 'Checklist names (part of a name is enough). Leave out with from to move all of from\'s open lists that day.' },
    to: S('Who gets them (a staff name), or empty to take them off and leave them with the team'), from: S('Only lists this person has now'),
    date: S('YYYY-MM-DD (default today; a later day\'s lists don\'t exist until that morning)'), confirmed: yesProp }, ['to'], async (a, user) => {
    const st = await setup(), date = okDate(a.date) ? a.date : st.today; let to = null, from = null;
    if (String(a.to || '').trim()) { const f = findPerson(st, a.to); if (f.err) return { error: f.err }; to = f.p; }
    if (a.from) { const f = findPerson(st, a.from); if (f.err) return { error: f.err }; from = f.p; }
    const names = (a.lists || []).map(x => String(x).trim()).filter(Boolean); if (!names.length && !from) return { error: 'Say which lists, or whose lists (from).' };
    const day = (await instancesBetween(date, date)).filter(i => !isEvent(st, i) || i.status);
    if (!day.length) return { error: 'Cadence has no lists for ' + date + (date > st.cadToday ? ' yet (they are made that morning).' : '.') };
    const pick = [], skipped = [], unknown = [];
    (names.length ? names : ['']).forEach(n => { const hit = day.filter(i => (!n || listName(st, i).toLowerCase().includes(n.toLowerCase())) && (!from || i.assigneeId === from.id));
      if (!hit.length && n) unknown.push(n); hit.forEach(i => { if (!pick.includes(i)) pick.push(i); }); });
    if (unknown.length) return { error: 'No list on ' + date + (from ? ' that ' + from.name + ' has' : '') + ' matches: ' + unknown.join(', ') + '. Lists that day: ' + [...new Set(day.map(i => listName(st, i)))].join('; ') + '.' };
    const change = pick.filter(i => {
      if (!OPEN.includes(i.status || 'pending')) { skipped.push(listName(st, i) + ' (already certified)'); return false; }
      if ((i.assigneeId || null) === (to ? to.id : null)) { skipped.push(listName(st, i) + ' (already ' + (to ? 'with ' + to.name : 'with nobody') + ')'); return false; }
      if (chk(st, i).assignMode === 'perPerson' && to && day.some(x => x.checklistId === i.checklistId && x.assigneeId === to.id)) { skipped.push(listName(st, i) + ' (' + to.name + ' already has their own copy)'); return false; }
      return true; });
    const changes = change.map(i => ({ checklist: listName(st, i), date, due: clock(minOf(sched(st, i).dueTime)), now: nameOf(st, i.assigneeId) || '(nobody)', after: to ? to.name : '(nobody: back with the team)', alreadyStarted: i.status === 'in-progress' || undefined }));
    if (!changes.length) return { error: 'Nothing to change.', skipped };
    if (a.confirmed !== true) return Object.assign({ changes, skipped: skipped.length ? skipped : undefined }, notYet);
    const sid = await ownerSid(), cur = await fresh(change.map(i => i.id));
    if (cur.some((d, k) => !d || (d.assigneeId || null) !== (change[k].assigneeId || null) || !OPEN.includes(d.status || 'pending'))) return { error: 'Someone changed those lists a moment ago, so nothing was changed. Read them again, and ask Dr. A again if anything differs.' };
    const what = (to ? 'Gave ' + to.name + ' ' : 'Took off ' + (from ? from.name + ' ' : '')) + changes.map(c => c.checklist).join(', ') + ' (' + date + ')';
    const r = await commitLogged(user, { kind: 'assign', what, inst: change.map(i => ({ id: i.id, checklist: listName(st, i), date, from: i.assigneeId || null, to: to ? to.id : null })) },
      cur.map(d => instWrite(d, to && to.id, sid)).concat([audit(sid, '<b>Dr. A</b> ' + (to ? 'gave <b>' + esc(to.name) + '</b> ' : 'took off ' + (from ? '<b>' + esc(from.name) + '</b>' : 'whoever had them') + ': ') + changes.map(c => '<b>' + esc(c.checklist) + '</b>').join(', ') + ' (' + date + ')')]));
    if (r.error) return r;
    return { request: r.req, status: 'done', changes, skipped: skipped.length ? skipped : undefined, note: 'Open Cadence screens show it within moments.' };
  }, true);

  tool('cadence_duty', 'Cadence: make a person the holder of a duty (a series of checklists that always go to whoever holds it) for a quarter, as Rotations & duties does in the app; from then on those lists are made for them each day. Today\'s lists of that duty that nobody has go to them too, and with today: true also the ones the old holder has not certified yet. Call it first WITHOUT confirmed: it changes nothing and returns exactly what would change. Show Dr. A, and ONLY after his yes call again with the same values and confirmed: true. Logged; undo_change puts the old holder back.', {
    duty: S('The duty name (cadence_setup lists them), or one of its checklists'), to: S('Who will hold it'), quarter: S('YYYY-Qn (default this quarter)'),
    today: { type: 'boolean', description: 'Also move today\'s not-yet-certified lists of this duty from the old holder' }, confirmed: yesProp }, ['duty', 'to'], async (a, user) => {
    const st = await setup(), q = /^\d{4}-Q[1-4]$/.test(a.quarter || '') ? a.quarter : st.quarter, s = String(a.duty || '').trim().toLowerCase(), nm = p => String(p.name || '').toLowerCase();
    let hits = st.positions.filter(p => nm(p) === s); if (!hits.length) hits = st.positions.filter(p => nm(p).includes(s));
    if (!hits.length) hits = [...new Set(st.checklists.filter(c => c.positionId && nm(c).includes(s)).map(c => c.positionId))].map(id => st.positions.find(p => p.id === id)).filter(Boolean);
    if (hits.length !== 1) return { error: hits.length ? 'More than one duty matches: ' + hits.map(p => p.name).join(', ') + '.' : 'No duty matches "' + a.duty + '". Duties: ' + (st.positions.map(p => p.name).join(', ') || 'none') + '. A checklist that goes to the team or to everyone in a role has no holder; give a day\'s lists with cadence_assign.' };
    const pos = hits[0]; if (pos.rotation && pos.rotation.mode === 'auto') return { error: '"' + pos.name + '" rotates on its own, so it has no holder to set. Turn its rotation off in Cadence (Rotations & duties) first, or give a day\'s lists with cadence_assign.' };
    const f = findPerson(st, a.to); if (f.err) return { error: f.err }; const to = f.p, was = (pos.holders || {})[q] || null;
    const tl = q === st.quarter ? (await instancesBetween(st.today, st.today)).filter(i => chk(st, i).positionId === pos.id && OPEN.includes(i.status || 'pending')
      && (i.assigneeId == null || (a.today === true && i.assigneeId === was && was !== to.id))) : [];
    if (was === to.id && !tl.length) return { error: to.name + ' already holds "' + pos.name + '" for ' + q + '.' };
    const preview = { duty: pos.name, quarter: q, holderNow: nameOf(st, was) || '(nobody)', holderAfter: to.name, itsLists: st.checklists.filter(c => c.positionId === pos.id && !c.archived).map(c => c.name),
      todaysListsMoving: tl.map(i => ({ checklist: listName(st, i), now: nameOf(st, i.assigneeId) || '(nobody)', after: to.name })) };
    if (a.confirmed !== true) return Object.assign(preview, notYet);
    const sid = await ownerSid(), cur = await fresh(tl.map(i => i.id));
    if (cur.some((d, k) => !d || (d.assigneeId || null) !== (tl[k].assigneeId || null) || !OPEN.includes(d.status || 'pending'))) return { error: 'Someone changed today\'s lists a moment ago, so nothing was changed. Read them again first.' };
    const positions = arr(st.C.positions).map(p => p.id === pos.id ? Object.assign({}, p, { holders: Object.assign({}, p.holders || {}, { [q]: to.id }) }) : p);
    const r = await commitLogged(user, { kind: 'duty', what: 'Made ' + to.name + ' the holder of "' + pos.name + '" for ' + q + (was ? ' (was ' + nameOf(st, was) + ')' : ''), pos: pos.id, duty: pos.name, quarter: q, from: was, to: to.id,
      inst: tl.map(i => ({ id: i.id, checklist: listName(st, i), date: i.date, from: i.assigneeId || null, to: to.id })) },
      [{ path: 'cadState/config', data: { positions, upBy: sid }, mask: ['positions', 'upBy'], serverTime: ['up'], updateTime: st.cfgDoc.updateTime }]
        .concat(cur.map(d => instWrite(d, to.id, sid)), [audit(sid, '<b>Dr. A</b> made <b>' + esc(to.name) + '</b> the holder of <b>' + esc(pos.name) + '</b> for ' + q)]));
    if (r.error) return r;
    return Object.assign({ request: r.req, status: 'done' }, preview);
  }, true);

  tool('cadence_mark_out', 'Cadence: mark a person out for a day (all day, morning or afternoon) on Cadence\'s out-of-office board, as its own Out button does: Cadence makes no new lists for them that day, and that day\'s lists they have not certified (in that part of the day) come off them - back with the team, or to giveTo. Use cadence_setup\'s outButNotOnCadence (the Office Calendar\'s time off) to suggest it. Call it first WITHOUT confirmed: it changes nothing and returns exactly what would change. Show Dr. A, and ONLY after his yes call again with the same values and confirmed: true. Logged; undo_change takes the entry off the board and gives back the lists nobody has touched since.', {
    person: S('Who is out'), date: S('YYYY-MM-DD (default today)'), part: S('all day (default), morning or afternoon', { enum: ['all day', 'morning', 'afternoon'] }),
    giveTo: S('Optional: who gets their lists instead of the team'), confirmed: yesProp }, ['person'], async (a, user) => {
    const st = await setup(), date = okDate(a.date) ? a.date : st.today; if (date < st.today) return { error: 'That day has passed.' };
    const f = findPerson(st, a.person); if (f.err) return { error: f.err }; const p = f.p; let g = null;
    if (a.giveTo) { const x = findPerson(st, a.giveTo); if (x.err) return { error: x.err }; g = x.p; if (g.id === p.id) return { error: 'Give their lists to someone else.' }; }
    const scope = a.part === 'morning' ? 'am' : a.part === 'afternoon' ? 'pm' : 'full', inScope = m => scope === 'full' || (scope === 'am' && m < 720) || (scope === 'pm' && m >= 720);
    const old = st.board.filter(o => o.staffId === p.id && o.date === date);
    const lists = (await instancesBetween(date, date)).filter(i => i.assigneeId === p.id && OPEN.includes(i.status || 'pending') && inScope(minOf(sched(st, i).dueTime)));
    if (old.some(o => (o.scope || 'full') === scope) && !lists.length) return { error: p.name + ' is already marked out on Cadence for ' + date + ' and has no open lists then.' };
    const part = scope === 'am' ? 'morning' : scope === 'pm' ? 'afternoon' : 'all day';
    const preview = { person: p.name, date, part, cadenceBoardNow: old.length ? old.map(o => o.scope === 'am' ? 'out in the morning' : o.scope === 'pm' ? 'out in the afternoon' : 'out all day').join(', ') : 'not marked out',
      listsComingOff: lists.map(i => ({ checklist: listName(st, i), due: clock(minOf(sched(st, i).dueTime)), after: g ? g.name : '(nobody: back with the team)', alreadyStarted: i.status === 'in-progress' || undefined })),
      note: date > st.cadToday ? 'That day\'s lists are made that morning; Cadence will make none for them.' : undefined };
    if (a.confirmed !== true) return Object.assign(preview, notYet);
    const sid = await ownerSid(), cur = await fresh(lists.map(i => i.id));
    if (cur.some((d, k) => !d || d.assigneeId !== p.id || !OPEN.includes(d.status || 'pending'))) return { error: 'Someone changed those lists a moment ago, so nothing was changed. Read them again first.' };
    const rec = { id: 'to_' + now().toString(36) + '_' + randId(2), staffId: p.id, date, scope }, e = { [rec.id]: rec };
    const tw = Object.assign({ path: 'cadState/timeoff', data: { e, upBy: sid }, mask: ['e.`' + rec.id + '`'].concat(old.map(o => 'e.`' + o.id + '`'), ['upBy']), serverTime: ['up'] },
      st.toffDoc ? { updateTime: st.toffDoc.updateTime } : { exists: false });
    const r = await commitLogged(user, { kind: 'out', what: 'Marked ' + p.name + ' out ' + part + ' on ' + date + (lists.length ? ' and took ' + lists.length + ' list' + (lists.length > 1 ? 's' : '') + ' off them' + (g ? ' (to ' + g.name + ')' : '') : ''),
      added: rec, replaced: old.map(o => ({ id: o.id, staffId: o.staffId, date: o.date, scope: o.scope || 'full' })), inst: lists.map(i => ({ id: i.id, checklist: listName(st, i), date, from: p.id, to: g ? g.id : null })) },
      [tw].concat(cur.map(d => instWrite(d, g && g.id, sid)), [audit(sid, '<b>Dr. A</b> marked <b>' + esc(p.name) + '</b> out (' + part + ') on ' + date + (lists.length ? '; their open lists went to ' + (g ? '<b>' + esc(g.name) + '</b>' : 'the team') : ''))]));
    if (r.error) return r;
    return Object.assign({ request: r.req, status: 'done' }, preview);
  }, true);

  tool('cadence_line_add', 'Cadence: add one line (item) to the end of a checklist, for good: every list Cadence makes from it from then on has the line, for whoever gets that checklist. Lists already made, today\'s included, stay as they are. A line comes up on the checklist\'s own days; it has no day of its own. Never a patient name in a line. Call it first WITHOUT confirmed: it changes nothing and shows the checklist, who gets it, when it comes up, its lines now and the new one. Show Dr. A the line, the checklist and who gets it, and any line there that already says the same thing, and ONLY after his yes call again with the same values and confirmed: true. Logged in Cadence\'s activity log; undo_change takes the line off again. One call per line.', {
    checklist: S('The checklist\'s name (part of it is enough if only one fits; cadence_setup lists them)'), line: S('The line, as staff will read it', { maxLength: 400 }), confirmed: yesProp }, ['checklist', 'line'], async (a, user) => {
    const line = String(a.line || '').replace(/\s+/g, ' ').trim(); if (!line) return { error: 'Say what the line is.' };
    if (line.length > 400) return { error: 'That line is too long for a checklist (400 characters at most). Make it shorter, or two lines.' };
    const st = await setup(), f = findChecklist(st, a.checklist); if (f.err) return { error: f.err };
    const c = f.c, was = linesOf(c), s = c.schedule || {}, twin = was.find(x => words(x) === words(line));
    if (twin !== undefined) return { error: 'That line is already on "' + String(c.name).trim() + '": "' + twin + '". Nothing was changed.' };
    const preview = { checklist: c.name, addLine: line, comesUp: comesUp(c), due: s.kind === 'event' ? undefined : clock(minOf(s.dueTime)), goesTo: goesTo(st, c), linesNow: was, linesAfter: was.length + 1,
      starts: 'with the next list Cadence makes from it; lists already made stay as they are' };
    if (a.confirmed !== true) return Object.assign(preview, notYet);
    const sid = await ownerSid(), item = { id: 'item_' + randId(5), title: line, assignment: 'team', photoRequired: false, subtasks: [] }; // (as the editor's "+ Add item" makes it)
    const r = await commitLogged(user, { kind: 'line', what: 'Added a line to ' + String(c.name).trim() + ': "' + line + '"', list: c.id, checklist: c.name, item },
      [withLines(st, c.id, l => l.concat([item]), sid), audit(sid, '<b>Dr. A</b> added a line to <b>' + esc(String(c.name).trim()) + '</b>: ' + esc(line))]);
    if (r.error) return r;
    return Object.assign({ request: r.req, status: 'done' }, preview);
  }, true);
  tool('cadence_week_split', 'Cadence: spread one weekly checklist over the week. It makes one weekly checklist per day named "<name> (Monday)" and so on, each coming up on its own day, with the lines you give that day word for word and the same duty or role, due time and settings; the old checklist is archived with all its lines, so its past lists stay as they are. Every line must go to exactly one day, or nothing happens. Read cadence_lines first. Call it first WITHOUT confirmed: it changes nothing and shows each day\'s checklist with its lines, who gets it and when it starts. Show Dr. A all of it, and ONLY after his yes call again with the same values and confirmed: true. Logged in Cadence\'s activity log; undo_change archives the day checklists and brings the old one back.', {
    checklist: S('The weekly checklist\'s name (part of it is enough if only one fits)'),
    days: { type: 'array', minItems: 2, maxItems: 4, description: 'One entry per day, two to four days', items: { type: 'object', additionalProperties: false, required: ['day', 'lines'], properties: {
      day: S('An office day', { enum: DAYS.slice(1, 5) }), lines: { type: 'array', minItems: 1, items: { type: 'string' }, description: 'That day\'s lines, as cadence_lines shows them (a part that only one line has is enough)' } } } },
    confirmed: yesProp }, ['checklist', 'days'], async (a, user) => {
    const st = await setup(), f = findChecklist(st, a.checklist); if (f.err) return { error: f.err };
    const c = f.c, s = c.schedule || {}, name = String(c.name).trim(), base = name.replace(/\s*\((mon|tues|wednes|thurs)day\)$/i, ''), its = arr(c.items);
    if (s.kind === 'event' || s.frequency !== 'weekly') return { error: '"' + name + '" comes up ' + comesUp(c) + ', so it is not a weekly checklist to spread over the week.' };
    const days = arr(a.days), on = new Map(), bad = []; // (on: line -> its day)
    if (days.length < 2) return { error: 'Give at least two days, each with its lines.' };
    if (days.some(d => !DAYS.slice(1, 5).includes(d.day)) || new Set(days.map(d => d.day)).size !== days.length) return { error: 'Each day once, Monday to Thursday (the office\'s days).' };
    if (days.some(d => !Array.isArray(d.lines) || !d.lines.length)) return { error: 'Every day needs at least one line.' };
    days.forEach(d => d.lines.forEach(q => { const w = words(q), same = its.filter(i => words(i.title) === w), hit = !w ? [] : same.length ? same : its.filter(i => words(i.title).includes(w));
      if (hit.length !== 1) bad.push('"' + q + '" ' + (hit.length ? 'fits ' + hit.length + ' lines' : 'is not on it'));
      else if (on.has(hit[0])) bad.push('"' + hit[0].title + '" is given twice');
      else on.set(hit[0], d.day); }));
    const none = its.filter(i => !on.has(i)); if (none.length) bad.push('no day for: ' + none.map(i => '"' + i.title + '"').join(', '));
    if (bad.length) return { error: 'Nothing was changed: every line of "' + name + '" has to go to exactly one day. ' + bad.join('; ') + '.' };
    // a list made from it this morning would leave its lines up twice this week
    if ((await instancesBetween(st.today, st.today)).some(i => i.checklistId === c.id)) return { error: 'Today\'s "' + name + '" is already out, so spreading it now would put lines up twice this week. Nothing was changed; do it from tomorrow on.' };
    const from = st.cadToday >= st.today ? addDays(st.today, 1) : st.today, wd = new Date(from + 'T12:00:00Z').getUTCDay(); // (a day's lists are made once, as the day starts)
    const made = DAYS.slice(1, 5).filter(d => days.some(x => x.day === d)).map(d => ({ day: d, c: Object.assign({}, structuredClone(c), { id: 'cl_' + randId(5), name: base + ' (' + d + ')', schedule: Object.assign({}, s, { weekday: DAYS.indexOf(d) }), items: structuredClone(its.filter(i => on.get(i) === d)) }) }));
    const taken = made.find(m => st.checklists.some(x => x !== c && !x.archived && words(x.name) === words(m.c.name))); if (taken) return { error: 'There already is a checklist called "' + taken.c.name + '". Nothing was changed.' };
    const preview = { checklist: c.name, comesUpNow: comesUp(c), lines: its.length,
      days: made.map(m => ({ checklist: m.c.name, comesUp: comesUp(m.c), due: clock(minOf(s.dueTime)), goesTo: goesTo(st, m.c), startsOn: addDays(from, (DAYS.indexOf(m.day) - wd + 7) % 7) + ', or the first ' + m.day + ' after it that the office is open', lines: linesOf(m.c) })),
      oldChecklist: '"' + name + '" is archived with all its lines: it makes no new lists, and its past lists stay as they are',
      scoreboard: 'the ' + made.length + ' lists count as one list a week in the on-time score, each day its share, as long as they keep the day in their names' };
    if (a.confirmed !== true) return Object.assign(preview, notYet);
    const sid = await ownerSid(), all = Array.isArray(st.C.checklists) ? st.C.checklists : arr(st.C.checklists);
    const checklists = all.flatMap(x => x && x.id === c.id ? [Object.assign({}, x, { archived: true })].concat(made.map(m => m.c)) : [x]);
    const r = await commitLogged(user, { kind: 'split', what: 'Spread ' + name + ' over ' + made.map(m => m.day).join(', ') + ' (' + its.length + ' lines)', list: c.id, checklist: c.name, made: made.map(m => m.c) },
      [configWrite(st, checklists, sid), audit(sid, '<b>Dr. A</b> spread <b>' + esc(name) + '</b> over ' + made.map(m => m.day + ' (' + m.c.items.length + ')').join(', '))]);
    if (r.error) return r;
    return Object.assign({ request: r.req, status: 'done' }, preview);
  }, true);
  const configWrite = (st, checklists, sid) => ({ path: 'cadState/config', data: { checklists, upBy: sid }, mask: ['checklists', 'upBy'], serverTime: ['up'], updateTime: st.cfgDoc.updateTime });
  // the setup with one checklist's lines changed and everything else as it was read, only if nobody changed it since
  function withLines(st, id, fn, sid) {
    const checklists = (Array.isArray(st.C.checklists) ? st.C.checklists : arr(st.C.checklists)).map(c => c && c.id === id ? Object.assign({}, c, { items: fn(arr(c.items)) }) : c);
    return configWrite(st, checklists, sid);
  }

  /* ----- for recent_changes and undo_change ----- */
  return {
    row: (id, e) => ({ request: id, at: e.at, app: 'Cadence', change: e.what, undoOf: e.undoOf || undefined, status: 'done' }),
    async undo(user, req, e) {
      if (e.undoOf) return { error: 'That was already an undo.' };
      const st = await setup(), sid = await ownerSid(), writes = [], back = [], left = [], inst = e.inst || [];
      const cur = await fresh(inst.map(x => x.id));
      inst.forEach((x, k) => { const d = cur[k];
        if (!d) left.push(x.checklist + ' (no longer in Cadence)');
        else if ((d.assigneeId || null) !== (x.to || null) || !OPEN.includes(d.status || 'pending')) left.push(x.checklist + ' (changed or certified since)');
        else { writes.push(instWrite(d, x.from, sid)); back.push(Object.assign({}, x, { from: x.to, to: x.from })); } });
      const body = { kind: e.kind, inst: back };
      if (e.kind === 'duty') {
        const pos = st.positions.find(p => p.id === e.pos);
        if (!pos || ((pos.holders || {})[e.quarter] || null) !== e.to) left.push('the duty holder (changed since)');
        else { const positions = arr(st.C.positions).map(p => p.id === pos.id ? Object.assign({}, p, { holders: Object.assign({}, p.holders || {}, { [e.quarter]: e.from }) }) : p);
          writes.push({ path: 'cadState/config', data: { positions, upBy: sid }, mask: ['positions', 'upBy'], serverTime: ['up'], updateTime: st.cfgDoc.updateTime });
          Object.assign(body, { pos: e.pos, duty: e.duty, quarter: e.quarter, from: e.to, to: e.from }); }
      }
      if (e.kind === 'line') {
        // (a line keeps its id when its checklist is spread over the week, so it is found on the one in use)
        const c = st.checklists.filter(x => !x.archived).find(x => arr(x.items).some(i => i.id === e.item.id)), it = c && arr(c.items).find(x => x.id === e.item.id), same = x => JSON.stringify([x.title, x.assignment, x.photoRequired === true, arr(x.subtasks)]);
        if (!it) left.push('the line (no longer on that checklist)');
        else if (same(it) !== same(e.item)) left.push('the line (changed since)');
        else { writes.push(withLines(st, c.id, l => l.filter(x => x.id !== it.id), sid)); Object.assign(body, { list: c.id, checklist: c.name, item: it }); }
      }
      if (e.kind === 'split') {
        const key = v => Array.isArray(v) ? v.map(key) : v && typeof v === 'object' ? Object.keys(v).sort().map(k => [k, key(v[k])]) : v, same = (x, y) => JSON.stringify(key(x)) === JSON.stringify(key(y));
        const old = st.checklists.find(x => x.id === e.list), cur = e.made.map(m => st.checklists.find(x => x.id === m.id)), ids = e.made.map(m => m.id);
        const odd = e.made.filter((m, k) => !cur[k] || !same(cur[k], m)).map(m => m.name);
        if (!old || old.archived !== true) left.push('"' + e.checklist + '" (brought back or deleted in Cadence since)');
        else if (odd.length) left.push('the split (changed since: ' + odd.join(', ') + ')');
        else if (((old.schedule || {}).weekday ?? 2) === new Date(st.today + 'T12:00:00Z').getUTCDay() && (await instancesBetween(st.today, st.today)).some(i => ids.includes(i.checklistId))) left.push('the split (one of its lists is out today, the day "' + e.checklist + '" comes up; undo it from tomorrow on)');
        else { const all = Array.isArray(st.C.checklists) ? st.C.checklists : arr(st.C.checklists);
          writes.push(configWrite(st, all.map(x => x && x.id === e.list ? Object.assign({}, x, { archived: false }) : x && ids.includes(x.id) ? Object.assign({}, x, { archived: true }) : x), sid));
          Object.assign(body, { list: e.list, checklist: e.checklist, archived: ids }); }
      }
      if (e.kind === 'out') {
        if (!st.board.some(o => o.id === e.added.id)) left.push('the out-of-office entry (taken off since)');
        else { const data = { e: {}, upBy: sid }; (e.replaced || []).forEach(o => { data.e[o.id] = o; });
          writes.push({ path: 'cadState/timeoff', data, mask: ['e.`' + e.added.id + '`'].concat((e.replaced || []).map(o => 'e.`' + o.id + '`'), ['upBy']), serverTime: ['up'], updateTime: st.toffDoc.updateTime });
          Object.assign(body, { removed: e.added, restored: e.replaced || [] }); }
      }
      if (!writes.length) return { error: 'Nothing was put back: ' + left.join('; ') + '.' };
      writes.push(audit(sid, '<b>Dr. A</b> undid a change made through Claude: ' + esc(e.what)));
      const r = await commitLogged(user, Object.assign(body, { what: 'Undid: ' + e.what, undoOf: req }), writes); if (r.error) return r;
      return { request: r.req, undoes: req, status: 'done', putBack: back.map(x => x.checklist + ' to ' + (nameOf(st, x.to) || '(nobody)')), boardEntry: e.kind === 'out' && body.removed ? 'taken off' : undefined,
        backInUse: e.kind === 'split' ? e.checklist : undefined, nowArchived: e.kind === 'split' ? e.made.map(m => m.name) : undefined, lineTakenOff: body.item ? body.item.title : undefined, dutyHolder: body.pos ? (nameOf(st, body.to) || '(nobody)') : undefined, leftAlone: left.length ? left : undefined };
    },
  };
}
