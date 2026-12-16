/* ---------- the A/R copy for NLO Connect (14 Dec 2026) ----------
   Amir (14 Dec 2026): "also I want to have an access to AR app as well. Same similar connection." NLO Connect
   (`../nlo-connect`) runs in the nlo-cases Google project under Dr. A's own Google sign-in and never has the A/R key. Like NLO
   Cases' report copies (`../nlo-cases-src/src/report.js`), an open A/R app keeps ONE small copy for it at `arRpt/digest`,
   sealed (gzip + ECDH P-256/HKDF/AES-GCM) to NLO Connect's own public key (`meta/rptKey`, only the owner sets it). The rules
   let people with A/R write it and nobody read it back in the browser. It's what a report needs and no more: the newest
   report's totals and goals, and for each account past due or in credit the patient's and responsible party's first name and
   last initial ("Jane D."), the amounts by age, Edge's status and days, the collections step, and the record's stage,
   follow-up, who has it and the last thing done (as its label). No full names, chart #, phone, address or Edge notes.
   Amir (16 Dec 2026, on a call): "can you give yourself access so you can use those going forward?" - the notes too. So from
   v3 each step also carries its note as written in A/R (up to 500 characters on the 90-day log, 300 on an account's last 20
   steps), with phone numbers, email addresses and long numbers taken out (arRptNote). Names typed into a note stay as typed.
   Written a little after a change (20 s), and at least hourly while A/R is open; nothing when NLO Connect isn't set up or the
   rules aren't live yet (the write is refused and the app stops trying until it's reopened). Read-only for NLO Connect:
   it can't change anything in A/R. ---------- */
const ARPT = { key: null, keyAt: 0, timer: 0, sig: '', at: 0, off: false, busy: false, warned: false };
async function arRptKey() {
  if (B !== FB || ARPT.off) return null;
  if (ARPT.keyAt && Date.now() - ARPT.keyAt < 600000) return ARPT.key;
  try {
    const s = await FB.db.doc('meta/rptKey').get(), x = s.exists ? s.data() : null;
    ARPT.key = x && x.pub && x.kid ? { pub: x.pub, kid: String(x.kid) } : null; ARPT.keyAt = Date.now();
  } catch (e) { ARPT.key = null; ARPT.keyAt = Date.now() - 540000; }
  return ARPT.key;
}
/* "Jane Doe" -> "Jane D."; "Doe, Jane" -> "Jane D." */
function arShort(n) {
  let s = String(n || '').replace(/^\s*ins\s*:\s*/i, '').replace(/\s+/g, ' ').trim(); if (!s) return '';
  if (s.includes(',')) { const [a, b] = s.split(',', 2); s = (b.trim() + ' ' + a.trim()).trim(); }
  const w = s.split(' ').filter(x => !/^(mr|mrs|ms|miss|dr)\.?$/i.test(x)); if (w.length < 2) return (w[0] || '').slice(0, 30);
  return w[0].slice(0, 30) + ' ' + w[w.length - 1].charAt(0).toUpperCase() + '.';
}
/* what NLO Connect gets to see (null = nothing to say yet) */
function arRptBody() {
  if (!S.inApp || !S.rep || !S.cfg) return null;
  const rep = S.rep, cfg = S.cfg, t = todayISO(), r2 = x => Math.round((Number(x) || 0) * 100) / 100, s = (v, n) => String(v == null ? '' : v).slice(0, n || 80);
  let sum = null, kp = null; try { sum = summarize(rep, cfg); } catch (e) { } try { kp = kpis(rep, cfg); } catch (e) { }
  const pct = x => x == null ? null : Math.round(x * 1000) / 10;
  const goal = g => g ? { accounts: g.n, of: g.of, ratePct: pct(g.rate), goalPct: pct(g.goal), met: g.ok, toGoal: g.need } : null;
  const step = x => x ? s(x.s || x.l, 40) : '';
  const accts = [];
  (S.accts || []).forEach(a => {
    if (!(a.pd > 0 || a.credit > 0)) return;
    const it = itemFor(a.key), open = it && it.state === 'open' ? it : null;
    let lad = null, aa = null, car = null, last = null;
    try { lad = ladFor(a); } catch (e) { } try { aa = aaFor(a.key); } catch (e) { } try { car = a.ins ? carrierOf(S.book, a.key, a) : null; } catch (e) { } try { last = it ? lastLog(it) : null; } catch (e) { }
    accts.push({
      patient: s(arShort(a.patient), 40), rp: s(arShort(rpName(a)), 40), kind: a.ins ? 'insurance' : 'patient', edgeStatus: s(a.sts, 30), inactive: !!a.inactive,
      pastDue: r2(a.pd), b0: r2(a.b0), b31: r2(a.b30), b61: r2(a.b60), b91: r2(a.b90), bucket: a.bucket ? (a.bucket === '91' ? '91+' : a.bucket === '31' ? '31-90' : '0-30') : '',
      days: a.days == null ? null : Number(a.days) || 0, balance: a.bal == null ? null : r2(a.bal), credit: r2(a.credit), creditAge: s(a.ageBucket, 12),
      neverPaidMonths: a.months || 0, insTriage: a.tier && TIERS[a.tier] ? TIERS[a.tier].s : '', carrier: car ? s(car.name, 60) : '',
      ladder: lad ? { day: lad.day, due: step(lad.due), next: step(lad.next), nextOn: s(lad.nextOn, 10), paused: s(lad.paused, 12), letterSigned: Object.keys(lad.signed || {}).map(k => step(LAD_BY[k])) } : null,
      arrangement: aa && aa.st ? s(aa.st.st, 20) : '',
      record: it ? { state: it.state, stage: s(STAGES[it.stage] || '', 30), outcome: s(OUTCOMES[it.outcome] || '', 30), followUp: s(it.follow, 10),
        followDue: !!(open && it.follow && it.follow <= t), assignee: s(staffName(it.assignee, ''), 40), askDrA: !!it.drA,
        last: last ? { what: s(logLabel(last), 80), on: last.at ? isoOf(new Date(last.at)) : '' } : null } : null,
      steps: it ? (it.log || []).length : 0,
      history: it ? (it.log || []).slice(-20).map(e => arRptStep(e)) : []
    });
  });
  accts.sort((x, y) => (y.pastDue - x.pastDue) || (y.credit - x.credit));
  const recs = openItemsList();
  return arRptFit({
    v: 3, app: 'nlo-ar', asOf: s(rep.asOf, 10), today: t, reports: (S.reports || []).filter(r => !r.locked).slice(0, 12).map(r => s(r.asOf, 10)),
    cover: rep.cover ? { full: !!rep.cover.full, pastDue: !!rep.cover.pastDue, credit: !!rep.cover.credit, insurance: !!rep.cover.ins } : null,
    totals: sum ? {
      pastDue: { accounts: sum.pd.n, total: sum.pd.total, b0: sum.pd.b0, b31: sum.pd.b30, b61: sum.pd.b60, b91: sum.pd.b90,
        patient: { accounts: sum.pd.pt.n, total: sum.pd.pt.total, b91: sum.pd.pt.b90 }, insurance: { accounts: sum.pd.ins.n, total: sum.pd.ins.total, b91: sum.pd.ins.b90 } },
      over90: { accounts: sum.conc.n, total: sum.conc.total, top10: sum.conc.top10, accountsFor70pct: sum.conc.reach70 },
      insuranceNothingPaid: { accounts: sum.never.n, pastDue: sum.never.pd },
      credits: { accounts: sum.cr.n, total: sum.cr.total, prepayments: sum.cr.prepay.total, toWork: sum.cr.work.total, toWorkAccounts: sum.cr.work.n },
      book: sum.book ? { balance: sum.book.bal } : null, netDue: sum.netDue, monthEnd: sum.monthEnd || null
    } : null,
    goals: kp ? { patientDelinquency: goal(kp.pt), insuranceDelinquency: goal(kp.ins) } : null,
    trend: arRptTrend(), activity: arRptActivity(recs), log: arRptLog(), logDays: 90,
    work: { openRecords: recs.length, followUpsDueToday: recs.filter(it => it.follow && it.follow <= t).length, waitingOnDrA: recs.filter(it => it.drA).length },
    accounts: accts.slice(0, 1500), more: Math.max(0, accts.length - 1500), at: new Date().toISOString()
  });
}
/* keep the sealed copy well under the rules' 1 MB: first drop the notes on each account's last 20 steps (the 90-day log keeps
   them), then shorten the log from its oldest end */
function arRptFit(b) {
  const big = () => JSON.stringify(b).length > 1500000;
  if (big()) (b.accounts || []).forEach(a => (a.history || []).forEach(e => { delete e.note; }));
  while (big() && b.log && b.log.length > 50) { b.log = b.log.slice(0, Math.floor(b.log.length * 0.8)); b.logCut = true; }
  return b;
}
/* a note as NLO Connect gets it: one line, phone numbers, email addresses and long numbers (card, account, chart) taken out */
function arRptNote(t, n) {
  let s = String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); if (!s) return '';
  s = s.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g, '[phone]')
    .replace(/\b\d(?:[\s-]?\d){7,}\b/g, '[number]');
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
/* the kind of work a step is, as the This week card counts it */
function arRptType(e) {
  if (e.k === 'ladder' && own(LAD_BY, e.step)) { const st = LAD_BY[e.step]; return st.call ? 'call' : st.n ? 'letter' : 'text'; }
  if (/^ins_/.test(e.k)) return 'insurance';
  return ({ pt_vm: 'call', pt_noans: 'call', pt_spoke: 'call', pt_text: 'text', pt_email: 'letter', pt_letter: 'letter', done: 'resolved', note: 'note', reopen: 'reopened' })[e.k] || 'other';
}
/* every step logged on any A/R record in the last 90 days, newest first (Edge tasks brought in are not steps): when, who,
   what (its label), the kind of work, the account (first name and last initial) and the note */
function arRptLog() {
  const t0 = Date.now() - 90 * 86400000, out = [];
  (S.items || []).forEach(it => {
    if (!it || it.locked) return;
    (it.log || []).forEach(e => {
      if (!e || !e.at || e.at < t0 || e.k === 'edgetask') return;
      const o = { at: new Date(e.at).toISOString(), on: isoOf(new Date(e.at)), who: e.by ? String(shortName(e.by) || '').slice(0, 30) : '',
        what: String(logLabel(e) || '').slice(0, 80), type: arRptType(e), patient: arShort(it.name).slice(0, 40), rp: arShort(rpName(it)).slice(0, 40),
        kind: it.src === 'ins' ? 'insurance' : 'patient', record: it.kind === 'cr' ? 'credit' : 'past due' };
      const nt = arRptNote(e.note, 500); if (nt) o.note = nt;
      if (e.k === 'done') o.outcome = String(OUTCOMES[e.outcome] || e.outcome || '').slice(0, 40);
      if (e.amt != null && isFinite(Number(e.amt))) o.amount = Math.round(Number(e.amt) * 100) / 100;
      if (e.date) o.date = String(e.date).slice(0, 10);
      out.push(o);
    });
  });
  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, 3000);
}
/* one logged step on an account: when, what (its label), who, any amount, and its note (v3) */
function arRptStep(e) {
  const o = { on: e && e.at ? isoOf(new Date(e.at)) : '', what: String(logLabel(e) || '').slice(0, 80), who: e && e.by ? String(shortName(e.by) || '').slice(0, 30) : '' };
  const nt = e ? arRptNote(e.note, 300) : ''; if (nt) o.note = nt;
  if (e && e.amt != null && isFinite(Number(e.amt))) o.amount = Math.round(Number(e.amt) * 100) / 100;
  if (e && e.date) o.date = String(e.date).slice(0, 10);
  return o;
}
/* the saved reports over time (one per report date, oldest first, up to 26): the delinquency rates the way the
   Trends card works them out, and the past-due totals each report carried */
function arRptTrend() {
  const from30 = S.cfg && S.cfg.kpiFrom > 1, byDay = new Map(), r2 = x => Math.round((Number(x) || 0) * 100) / 100,
    pc = (a, b) => b ? Math.round(a / b * 1000) / 10 : null;
  (S.reports || []).filter(r => r.sum && !r.locked).slice()
    .sort((a, b) => (a.asOf < b.asOf ? -1 : a.asOf > b.asOf ? 1 : (a.at || 0) - (b.at || 0))).forEach(r => byDay.set(r.asOf, r));
  return Array.from(byDay.values()).slice(-26).map(r => {
    const m = r.sum, k = m.kp, ptN = k ? (from30 ? k.ptPd30 : k.ptPd) : null;
    return {
      asOf: String(r.asOf || '').slice(0, 10), weekly: !m.cover || !!m.cover.pastDue,
      patientRatePct: k && k.ptOf ? pc(ptN, k.ptOf) : null, patientDelinquent: k ? ptN : null, patientAccounts: k ? k.ptOf : null,
      insuranceRatePct: k && k.insOf ? pc(k.insLate, k.insOf) : null, insuranceLate: k ? k.insLate : null, insuranceAccounts: k ? k.insOf : null,
      pastDue: r2(m.pd), over30: r2(m.b31), over90: r2(m.b90), over90Accounts: m.n91, insuranceNothingPaid: m.never, insuranceNothingPaidAmount: r2(m.neverPd),
      credits: r2(m.cr), creditAccounts: m.crN, creditsToWork: r2(m.crWork), book: m.bal == null ? null : r2(m.bal)
    };
  });
}
/* what each person logged, week by week (Monday start, last 8 weeks), counted the way the "This week" card counts it,
   plus who holds which follow-ups now and how late they are, and what was resolved in the last 30 days */
function arRptActivity(recs) {
  const K = { pt_vm: 'calls', pt_noans: 'calls', pt_spoke: 'calls', pt_text: 'texts', pt_email: 'letters', pt_letter: 'letters', done: 'resolved' };
  const day0 = new Date(); day0.setHours(0, 0, 0, 0);
  const mon = new Date(day0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7)); mon.setDate(mon.getDate() - 7 * 7);
  const t0 = mon.getTime(), weeks = new Map(), out30 = new Map(), t30 = day0.getTime() - 30 * 86400000, t = todayISO();
  const wk = at => { const d = new Date(at); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoOf(d); };
  const one = (w, who) => { if (!weeks.has(w)) weeks.set(w, new Map()); const m = weeks.get(w);
    if (!m.has(who)) m.set(who, { who, calls: 0, texts: 0, letters: 0, insurance: 0, resolved: 0, other: 0, all: 0 }); return m.get(who); };
  S.items.forEach(it => {
    if (!it || it.locked) return;
    (it.log || []).forEach(e => {
      if (!e || !e.by || (e.at || 0) < t0 || e.k === 'reopen' || e.k === 'edgetask') return;
      const who = String(shortName(e.by) || '').slice(0, 30), r = one(wk(e.at), who); r.all++;
      if (e.k === 'ladder' && own(LAD_BY, e.step)) { const st = LAD_BY[e.step]; if (st.n) r.letters++; else r.texts++; if (st.call) r.calls++; }
      else if (/^ins_/.test(e.k)) r.insurance++;
      else if (K[e.k]) r[K[e.k]]++;
      else r.other++;
      if (e.k === 'done' && (e.at || 0) >= t30) { const o = String(OUTCOMES[e.outcome] || e.outcome || 'Other').slice(0, 40), key = who + '|' + o;
        out30.set(key, { who, outcome: o, accounts: ((out30.get(key) || {}).accounts || 0) + 1 }); }
    });
  });
  const fu = new Map(), dd = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
  (recs || []).forEach(it => {
    const who = it.assignee ? String(shortName(it.assignee) || 'Someone else').slice(0, 30) : 'Nobody';
    if (!fu.has(who)) fu.set(who, { who, open: 0, due: 0, lateOver7Days: 0, noFollowUp: 0, oldestLateDays: 0 }); const r = fu.get(who); r.open++;
    if (!it.follow) { r.noFollowUp++; return; }
    if (it.follow <= t) { r.due++; const late = dd(it.follow, t); if (late > 7) r.lateOver7Days++; if (late > r.oldestLateDays) r.oldestLateDays = late; }
  });
  return {
    weeks: Array.from(weeks.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([w, m]) => ({ weekOf: w, people: Array.from(m.values()).sort((x, y) => y.all - x.all) })),
    followUps: Array.from(fu.values()).sort((x, y) => y.open - x.open),
    resolvedLast30Days: Array.from(out30.values()).sort((x, y) => y.accounts - x.accounts)
  };
}
function openItemsList() { try { return openItems(); } catch (e) { return []; } }
/* write it (only when it changed, or hourly) */
async function arRptWrite() {
  ARPT.timer = 0;
  if (B !== FB || ARPT.off || ARPT.busy || !S.inApp) return;
  const k = await arRptKey(); if (!k) return;
  const body = arRptBody(); if (!body) return;
  const sig = JSON.stringify(Object.assign({}, body, { at: '' }));
  if (sig === ARPT.sig && Date.now() - ARPT.at < 3600e3) return;
  ARPT.busy = true;
  try {
    const box = await Crypto.sealTo(k.pub, await gzip(TE.encode(JSON.stringify(body))), 'arRpt:digest');
    await FB.db.doc('arRpt/digest').set({ kid: k.kid, epk: box.epk, iv: box.iv, ct: box.ct, asOf: body.asOf, at: FB.ts() });
    ARPT.sig = sig; ARPT.at = Date.now();
  } catch (e) {
    if (FB.isPerm(e)) ARPT.off = true; // the rules for it aren't live yet
    if (window.console && !ARPT.warned) { ARPT.warned = true; console.warn('A/R copy for NLO Connect:', e && e.message); }
  } finally { ARPT.busy = false; }
}
function arRptSoon() { if (B !== FB || ARPT.off || ARPT.timer) return; ARPT.timer = setTimeout(() => { arRptWrite(); }, 20000); }
function arRptStop() { if (ARPT.timer) clearTimeout(ARPT.timer); ARPT.timer = 0; ARPT.sig = ''; ARPT.at = 0; }
