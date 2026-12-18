/* ---------- the Time Off copy for NLO Connect (18 Dec 2026) ----------
   Amir (18 Dec 2026, on a call): "can you make a connector so it actually connects directly to staff benefits?" … "And time
   off request and staff benefits." NLO Connect (`../nlo-connect`) runs in the nlo-cases Google project and never has the
   Time Off (HR) key. Like NLO A/R (`../nlo-ar-src/src/rpt.js`), an open Time Off page of someone who approves time off keeps
   ONE small copy for it at `toRpt/digest`, sealed (gzip + ECDH P-256/HKDF/AES-GCM) to NLO Connect's own public key
   (`meta/rptKey`, only the owner sets it). The rules let people who approve time off write it and nobody read it back in the
   browser. What's in it is what the Team, Year end and Benefits screens show, worked out the same way (ledger()):
   - the policy (tiers, sick leave a month, orientation, year end, which kind of time off comes from which balance, the
     versions before a change, closures, blackouts, the scrubs allowance);
   - for each person with an HR record: name, employment, department, hire date, orientation end, last day, tier, the
     opening balance (and its note), adjustments (and their notes), balances today, this year's earned / used / unpaid, the
     Dec 31 year-end figure, the statement since Jan 1 last year, and benefits (Celebrate Primary Care, 401(k), scrubs);
   - every request (any status) from Jan 1 last year on: who, kind, days, part of the day, paid or not, status, hours and
     which balance they came from, when it was asked and decided, and by whom.
   Left out: request notes and reasons (between the person and approvers), the HR record's private notes, scrubs reasons,
   and every form (some are sealed to Dr. A alone). Notes that do go (the opening balance's and adjustments') have phone
   numbers, email addresses and long numbers taken out.
   Written a little after a change (20 s) and at least every half hour while Time Off is open; nothing when NLO Connect
   isn't set up or the rules aren't live yet (the write is refused and the page stops trying until it's reopened).
   Read-only for NLO Connect: it can't change anything in Time Off. ---------- */
const TORPT = { key: null, keyAt: 0, timer: 0, tick: 0, sig: '', at: 0, off: false, busy: false, warned: false };
async function toRptKey() {
  if (B !== FB || TORPT.off) return null;
  if (TORPT.keyAt && Date.now() - TORPT.keyAt < 600000) return TORPT.key;
  try {
    const s = await FB.db.doc('meta/rptKey').get(), x = s.exists ? s.data() : null;
    TORPT.key = x && x.pub && x.kid ? { pub: x.pub, kid: String(x.kid) } : null; TORPT.keyAt = Date.now();
  } catch (e) { TORPT.key = null; TORPT.keyAt = Date.now() - 540000; }
  return TORPT.key;
}
async function toRptGzip(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
/* a note as NLO Connect gets it: one line, phone numbers, email addresses and long numbers taken out */
function toRptNote(t, n) {
  let s = String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); if (!s) return '';
  s = s.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g, '[phone]')
    .replace(/\b\d(?:[\s-]?\d){7,}\b/g, '[number]');
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
const TORPT_BUCKET = { vac: 'vacation', sick: 'sick leave', none: 'paid, from no balance', unpaid: 'unpaid' };
function toRptPolicy(P) {
  return {
    officeDayHours: P.day, sickPerMonth: P.sickPerMonth, orientationDays: P.orientDays, partTimeEarns: !!P.ptAccrues,
    tiers: P.tiers.map((t, i) => ({ name: tierName(i + 1), fromYears: t.from, vacationPerMonth: t.perMonth, vacationCap: t.cap })),
    yearEnd: { vacation: P.yearEnd.vac === 'payout' ? 'paid out' : 'lost', sick: P.yearEnd.sick === 'payout' ? 'paid out' : 'lost' },
    comesFrom: TYPES.map(t => ({ kind: t.l, from: TORPT_BUCKET[P.route[t.k] || t.b] || P.route[t.k] })),
    bereavementDays: P.bereaveDays, noticeOver: { days: P.noticeDays, months: P.noticeMonths }
  };
}
/* the statement as NLO Connect gets it (one line per entry) */
function toRptEntry(e) {
  const o = { date: e.date, what: e.k };
  if (e.k === 'open') { o.what = 'opening balance'; if (e.note) o.note = toRptNote(e.note, 240); }
  else if (e.k === 'accrue') { o.what = 'earned'; o.vacation = e.addVac; o.sick = e.addSick; o.tier = tierName(e.tier); if (e.capped) o.capped = true; }
  else if (e.k === 'take') { o.what = 'time off'; o.kind = typeLabel(e.type); o.from = TORPT_BUCKET[e.b]; o.hours = e.h; o.paid = e.paid; if (e.unpaid) o.unpaid = e.unpaid; o.request = e.id; }
  else if (e.k === 'free') { o.what = 'time off'; o.kind = typeLabel(e.type); o.from = e.sal ? 'salary (no balance)' : TORPT_BUCKET.none; o.hours = e.h; o.request = e.id; }
  else if (e.k === 'unpaid') { o.what = 'time off'; o.kind = typeLabel(e.type); o.from = 'unpaid'; o.hours = e.h; o.request = e.id; }
  else if (e.k === 'adjust') { o.what = 'adjustment'; o.from = TORPT_BUCKET[e.b]; o.hours = e.h; if (e.want !== e.h) o.asked = e.want; if (e.note) o.note = toRptNote(e.note, 240); }
  else if (e.k === 'yearend') { o.what = 'year end'; o.year = e.year; o.paidOut = e.pay; o.lost = e.lost; }
  else if (e.k === 'salary') { o.what = 'moved to salary'; o.closed = e.closed; }
  o.after = { vacation: e.vac, sick: e.sick };
  return o;
}
/* what NLO Connect gets to see (null = nothing to say yet) */
function toRptBody() {
  if (!S.inApp || !isHR() || !S.gotHR || !S.gotReqs || !S.gotRoster) return null;
  const t = todayISO(), y = Number(t.slice(0, 4)), from = (y - 1) + '-01-01', yEnd = y + '-12-31', s = (v, n) => String(v == null ? '' : v).slice(0, n || 80);
  const who = sid => s(staffName(sid, ''), 60), on = ms => ms ? isoOf(new Date(ms)) : '';
  const reqs = allReqs(), perks = allPerks();
  const people = [], far = new Map();
  Array.from(S.hrRecs.entries()).forEach(([sid, p]) => {
    const mine = reqs.filter(r => r.sid === sid), sal = isSalaried(p);
    const last = mine.filter(r => r.status === 'approved').reduce((m, r) => r.end > m ? r.end : m, yEnd);
    const L = ledger(p, mine, S.pol, S.closed, t), YE = ledger(p, mine, S.pol, S.closed, (y + 1) + '-01-01'), F = ledger(p, mine, S.pol, S.closed, last);
    far.set(sid, F);
    const tr = tierAt(S.pol, p.hire, t), nx = nextTierDate(S.pol, p.hire, t), yr = { earnedVacation: 0, earnedSick: 0, usedVacation: 0, usedSick: 0, unpaidHours: 0, fromNoBalanceHours: 0, adjustedVacation: 0, adjustedSick: 0 };
    L.entries.forEach(e => {
      if (e.date < y + '-01-01' || e.date > t) return;
      if (e.k === 'accrue') { yr.earnedVacation += e.addVac; yr.earnedSick += e.addSick; }
      else if (e.k === 'take') { yr[e.b === 'sick' ? 'usedSick' : 'usedVacation'] += e.paid; yr.unpaidHours += e.unpaid || 0; }
      else if (e.k === 'unpaid') yr.unpaidHours += e.h;
      else if (e.k === 'free') yr.fromNoBalanceHours += e.h;
      else if (e.k === 'adjust') yr[e.b === 'sick' ? 'adjustedSick' : 'adjustedVacation'] += e.h;
    });
    Object.keys(yr).forEach(k => { yr[k] = round2(yr[k]); });
    const po = YE.payouts.find(x => x.year === y) || { vac: 0, sick: 0, lostVac: 0, lostSick: 0 };
    const ben = p.ben || {}, k = k401Entry(p.hire), cp = CELEBRATE.pays[Math.min(tr.n, CELEBRATE.pays.length) - 1];
    const sc = perks.filter(x => x.sid === sid && x.kind === 'scrubs' && Number(x.year) >= y - 1);
    const o = p.open && isISO(p.open.asOf) ? p.open : null, pick = o && o.from && o.from.pick ? String(o.from.pick).slice(0, 10) : '';
    people.push({
      name: who(sid), active: !!(staff(sid) || {}).active, employment: sal ? 'salary (no balance)' : normType(p.type) === 'PT' ? 'part-time' : 'full-time',
      department: s(p.dept, 40), hire: p.hire || '', orientationEnds: orientEnd(p, S.pol), lastDay: p.left || '',
      tier: isISO(p.hire) ? { name: tierName(tr.n), years: tr.years, vacationPerMonth: tr.perMonth, vacationCap: tr.cap } : null,
      nextTier: nx ? { name: tierName(nx.n), on: nx.date, vacationPerMonth: nx.perMonth, vacationCap: nx.cap } : null,
      opening: o ? Object.assign({ asOf: o.asOf, vacation: round2(o.vac), sick: round2(o.sick) }, o.note ? { note: toRptNote(o.note, 240) } : {}, pick ? { picked: pick } : {}) : null,
      adjustments: (p.adj || []).filter(a => a && isISO(a.date)).map(a => Object.assign({ date: a.date, from: TORPT_BUCKET[a.b] || a.b, hours: round2(a.h) }, a.note ? { note: toRptNote(a.note, 240) } : {})).slice(-100),
      balances: sal ? null : { asOf: t, vacation: L.vac, sick: L.sick },
      thisYear: sal ? null : Object.assign({ year: y }, yr),
      yearEnd: sal ? null : { year: y, vacationToPay: po.vac, sickToPay: po.sick, vacationLost: po.lostVac, sickLost: po.lostSick, note: 'Balance on Dec 31 with the approved time off still to come this year, worked out as Team → Year end does.' },
      statement: L.entries.filter(e => e.date >= from).map(toRptEntry).slice(-400),
      benefits: {
        celebratePrimaryCare: { enrolled: !!ben.celebrate, practicePaysMonthly: cp == null ? null : cp, ofMonthly: CELEBRATE.monthly },
        k401: { enrolled: !!ben.k401, eligibleFrom: k || '', eligibleNow: !!(k && k <= t) },
        scrubs: { perYear: S.scrubs.perYear, usedThisYear: scrubsUsed(perks, sid, y), leftThisYear: scrubsLeft(S.scrubs.perYear, perks, sid, y),
          requests: sc.map(x => ({ year: x.year, pairs: Number(x.pairs) || 0, status: s(x.status, 20), items: (x.items || []).slice(0, 10).map(it => s(scrubItemText(it), 80)),
            asked: on(((x.events || [])[0] || {}).at || x.at), decided: x.decision && x.decision.at ? { as: s(x.decision.s, 20), by: who(x.decision.by), on: on(x.decision.at) } : null })) }
      }
    });
  });
  people.sort((a, b) => a.name.localeCompare(b.name));
  const requests = reqs.filter(r => isISO(r.start) && isISO(r.end) && r.end >= from).map(r => {
    const F = far.get(r.sid), st = F && F.byReq[r.id], ask = (r.events || []).find(e => e.a === 'ask') || (r.events || [])[0];
    const o = { id: s(r.id, 40), name: who(r.sid), kind: typeLabel(r.type), start: r.start, end: r.end, part: partLabel(r.part), paid: !!r.paid, status: s(r.status, 20),
      comesFrom: TORPT_BUCKET[bucketOf(r, S.pol)], hours: reqHours(r, S.closed, S.pol), asked: on(ask && ask.at) };
    if (r.part === 'time' && r.from && r.to) { o.from = r.from; o.to = r.to; }
    if (st && r.status === 'approved') o.counted = { days: st.days, vacation: st.vac, sick: st.sick, fromNoBalance: st.free, unpaid: st.unpaid, inOpeningBalance: st.before, stillToCome: st.future };
    if (r.decision && r.decision.at) o.decided = { as: s(r.decision.s, 20), by: who(r.decision.by), on: on(r.decision.at) };
    return o;
  }).sort((a, b) => (a.start < b.start ? 1 : a.start > b.start ? -1 : 0)).slice(0, 3000);
  const closures = []; for (let d = from, g = 0; d <= (y + 1) + '-12-31' && g < 1200; d = addDays(d, 1), g++) { const w = weekday(d), c = w >= 1 && w <= 4 ? S.closed(d) : ''; if (c) closures.push({ date: d, label: s(c, 60) }); }
  return {
    v: 1, app: 'nlo-timeoff', asOf: t, today: t,
    policy: Object.assign(toRptPolicy(S.pol), {
      appliesFrom: S.pol.from || '', earlierVersions: (S.pol.prev || []).map(x => Object.assign({ until: x.until }, toRptPolicy(x.p))),
      officeOpen: 'Monday to Thursday', closures, blackouts: (S.blackouts || []).map(b => ({ name: s(b.label, 60), when: s(blackoutText(b), 80), kinds: (b.types || []).map(typeLabel) })),
      scrubs: { pairsPerYear: S.scrubs.perYear, askBy: 'December ' + S.scrubs.byDay }, celebratePrimaryCare: { monthly: CELEBRATE.monthly, practicePaysByTier: CELEBRATE.pays }, k401EligibleAfter: '1 year of employment'
    }),
    people, requests, at: new Date().toISOString()
  };
}
/* write it (only when it changed, or every half hour) */
async function toRptWrite() {
  TORPT.timer = 0;
  if (B !== FB || TORPT.off || TORPT.busy || !S.inApp || !isHR()) return;
  if (typeof busyNow === 'function' && busyNow()) { toRptSoon(); return; }
  const k = await toRptKey(); if (!k) return;
  let body = null; try { body = toRptBody(); } catch (e) { if (window.console && !TORPT.warned) { TORPT.warned = true; console.warn('Time Off copy for NLO Connect:', e && e.message); } return; }
  if (!body) return;
  const sig = JSON.stringify(Object.assign({}, body, { at: '' }));
  if (sig === TORPT.sig && Date.now() - TORPT.at < 1800e3) return;
  TORPT.busy = true;
  try {
    const box = await Crypto.sealTo(k.pub, await toRptGzip(TE.encode(JSON.stringify(body))), 'toRpt:digest');
    await FB.db.doc('toRpt/digest').set({ kid: k.kid, epk: box.epk, iv: box.iv, ct: box.ct, asOf: body.asOf, at: FB.ts() });
    TORPT.sig = sig; TORPT.at = Date.now();
  } catch (e) {
    if (FB.isPerm(e)) TORPT.off = true; // the rules for it aren't live yet
    if (window.console && !TORPT.warned) { TORPT.warned = true; console.warn('Time Off copy for NLO Connect:', e && e.message); }
  } finally { TORPT.busy = false; }
}
function toRptSoon() {
  if (B !== FB || TORPT.off || !S.inApp || !isHR()) return;
  if (!TORPT.tick) TORPT.tick = setInterval(() => { if (!TORPT.timer) toRptSoon(); }, 1800e3);
  if (!TORPT.timer) TORPT.timer = setTimeout(() => { toRptWrite(); }, 20000);
}
