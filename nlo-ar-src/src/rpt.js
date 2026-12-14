/* ---------- the A/R copy for NLO Connect (14 Dec 2026) ----------
   Amir (14 Dec 2026): "also I want to have an access to AR app as well. Same similar connection." NLO Connect
   (`../nlo-connect`) runs in the nlo-cases Google project under Dr. A's own Google sign-in and never has the A/R key. Like NLO
   Cases' report copies (`../nlo-cases-src/src/report.js`), an open A/R app keeps ONE small copy for it at `arRpt/digest`,
   sealed (gzip + ECDH P-256/HKDF/AES-GCM) to NLO Connect's own public key (`meta/rptKey`, only the owner sets it). The rules
   let people with A/R write it and nobody read it back in the browser. It's what a report needs and no more: the newest
   report's totals and goals, and for each account past due or in credit the patient's and responsible party's first name and
   last initial ("Jane D."), the amounts by age, Edge's status and days, the collections step, and the record's stage,
   follow-up, who has it and the last thing done (as its label). No full names, chart #, phone, address, notes or Edge notes.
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
        last: last ? { what: s(logLabel(last), 80), on: last.at ? isoOf(new Date(last.at)) : '' } : null } : null
    });
  });
  accts.sort((x, y) => (y.pastDue - x.pastDue) || (y.credit - x.credit));
  const recs = openItemsList();
  return {
    v: 1, app: 'nlo-ar', asOf: s(rep.asOf, 10), today: t, reports: (S.reports || []).filter(r => !r.locked).slice(0, 12).map(r => s(r.asOf, 10)),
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
    work: { openRecords: recs.length, followUpsDueToday: recs.filter(it => it.follow && it.follow <= t).length, waitingOnDrA: recs.filter(it => it.drA).length },
    accounts: accts.slice(0, 1500), more: Math.max(0, accts.length - 1500), at: new Date().toISOString()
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
