// NLO Connect: Month-End Numbers (month-end.html) and its tie to the Staff Meeting Hub. Amir, 15 Dec 2026: "make a connector
// for month end app ... I need you to be able to automatically fill that out and also read it and put it on staff ... because
// it's connected to the staff meeting."
// Month-End moved onto the NLO Cases system with the Staff Meeting Hub (nlo-meeting-db.js, 30 Oct 2026): one record per month
// (meMonths/<YYYY-MM>: each TC's new patients and starts under tcs/<id>, the money, patients and accounts boxes, who filled each
// section under by/<section>, final when it's marked complete, and the computed totals), the year's goals (meState/years) and
// the setup (meState/config: TC columns, tips). The Hub's KPI tiles read each month's stored totals, so a month filled here shows
// at the staff meeting by itself.
// Practice totals only: no patient names anywhere in it.
// Filling: only after Dr. A's yes to the exact month, boxes, old and new values (confirmed: true; without it nothing is saved and
// the tool shows what would change). Only boxes the app itself has; never a month marked complete; only if nobody changed the
// month since Claude read it (version). The totals are worked out exactly as the app does (computeTotals, checked against
// month-end.html in the tests). The whole earlier copy goes into the sealed log, and undo_change puts it back (only if nobody
// changed the month again since). Never a delete.
import { randId } from './lib.mjs';

/* ---------- the app's boxes (month-end.html) ---------- */
export const NP_ROWS = [['np', 'New patients'], ['obs', 'Went into observation'], ['pending', 'Went into pending'], ['sameday', 'Same-day start (contract signed)'], ['scheduled', 'Scheduled to start'], ['declined', 'Declined treatment'], ['notx', 'No treatment recommended']];
export const NP_OUT = ['obs', 'pending', 'sameday', 'scheduled', 'declined', 'notx'];
export const ST_ROWS = [['ph1', 'Phase I starts'], ['ph1a', 'Phase I aligners starts'], ['ph2', 'Phase II starts'], ['ph2a', 'Phase II aligners starts'], ['ft', 'Full treatment starts'], ['fta', 'Full treatment aligners starts'], ['lmt', 'Limited treatment starts'], ['retreat', 'Retreat starts']];
export const ST_EXCL = ['ph2', 'ph2a'];
const MONEY = [['net_coll', 'Net collections'], ['gross_prod', 'Gross production'], ['adj', 'Production adjustments'], ['cred_pt', 'Patient credits'], ['cred_ins', 'Insurance credits'], ['fees', 'Treatment fees for this month\'s starts']];
const PATIENTS = [['pending', 'Pending patients at month end'], ['active', 'Active patients (total)'], ['active_noappt', 'Active patients with no appointment'], ['obs', 'Observation patients (total)'], ['obs_noappt', 'Observation patients with no appointment'], ['past', 'Patients past their estimated completion']];
const ACCTS = [['ins_ar', 'Insurance accounts ($)', '$'], ['ins_ar_n', 'Insurance accounts (#)', ''], ['ins_pd', 'Insurance 30+ days past due ($)', '$'], ['ins_pd_n', 'Insurance 30+ days past due (#)', ''],
  ['pt_ar', 'Patient accounts ($)', '$'], ['pt_ar_n', 'Patient accounts (#)', ''], ['pt_pd', 'Patient 30+ days past due ($)', '$'], ['pt_pd_n', 'Patient 30+ days past due (#)', ''], ['ar_total', 'Total accounts receivable ($)', '$']];
// box -> { label, unit, sec } (sec: the app's section, for its "filled by" line)
export const BOXES = {};
MONEY.forEach(([k, l]) => { BOXES[k] = { label: l, unit: '$', sec: 'money' }; });
PATIENTS.forEach(([k, l]) => { BOXES[k] = { label: l, unit: '', sec: 'pts' }; });
ACCTS.forEach(([k, l, u]) => { BOXES[k] = { label: l, unit: u, sec: 'acct' }; });
export const TC_BOXES = {};
NP_ROWS.forEach(([k, l]) => { TC_BOXES[k] = { label: l, unit: '', sec: 'np' }; });
ST_ROWS.forEach(([k, l]) => { TC_BOXES[k] = { label: l, unit: '', sec: 'st' }; });
// where each number is in Edge (the app's own tips; Goals & setup can override them)
const TIPS = {
  net_coll: 'Edge: Practice Statistics for the month, page 3, Receipts by Account total (same as Practice Monitor, Collections).',
  gross_prod: 'Edge: Practice Statistics, page 3, Gross Charge (Practice Monitor, Production).',
  adj: 'Edge: Practice Statistics, page 3, Total Adj (Practice Monitor, Adjust). Courtesies, promotions and transfer-out adjustments.',
  cred_pt: 'Credit balances owed to patients at month end.', cred_ins: 'Credit balances owed to insurance at month end.',
  fees: 'Edge: Practice Statistics, New Treatment Fees, total Gross Tx Fee (contract fees for this month\'s starts).',
  ar_total: 'Edge: Practice Monitor dated the last day of the month, Balance for that month.',
  ins_pd: 'Accounts with balances 30+ days past due at month end.', pt_pd: 'Accounts with balances 30+ days past due at month end.',
  np: 'Seen for the first time ever at NLO this month.', pending: 'Patients in pending (will think about it) at month end.',
};

/* ---------- the totals, exactly as month-end.html works them out (computeTotals; the Hub reads these) ---------- */
function num(v) { if (v == null || v === '') return null; const n = Number(String(v).replace(/[$,%\s]/g, '')); return isFinite(n) ? n : null; }
const ratio = (a, b) => (a != null && b) ? Math.round(Math.abs(a) / Math.abs(b) * 1000) / 10 : null;
const sumOf = (...v) => { const d = v.filter(x => x != null && isFinite(x)); return d.length ? d.reduce((s, x) => s + x, 0) : null; };
export function computeTotals(rec) {
  rec = rec || {}; const t = {}; const tcs = rec.tcs || {};
  const sumTc = k => { let s = null; Object.keys(tcs).forEach(id => { const v = num(tcs[id] && tcs[id][k]); if (v != null) s = (s || 0) + v; }); return s; };
  const set = (k, v) => { if (v != null && isFinite(v)) t[k] = Math.round(v * 100) / 100; };
  NP_ROWS.forEach(([k]) => set(k === 'np' ? 'np_total' : 'np_' + k, sumTc(k)));
  ST_ROWS.forEach(([k]) => set('st_' + k, sumTc(k)));
  const stTotal = sumOf(...ST_ROWS.map(([k]) => sumTc(k)));
  set('st_total', stTotal);
  const less = stTotal == null ? null : stTotal - ST_EXCL.reduce((s, k) => s + (sumTc(k) || 0), 0);
  set('st_less_ph2', less);
  set('conv', ratio(less, t.np_total));
  const outSum = sumOf(...NP_OUT.map(k => sumTc(k)));
  set('np_accounted', outSum);
  set('np_check', ratio(outSum, t.np_total));
  const tcConv = {}; Object.keys(tcs).forEach(id => { const c = tcs[id] || {}; const st = sumOf(...ST_ROWS.map(([k]) => num(c[k]))); const l = st == null ? null : st - ST_EXCL.reduce((s, k) => s + (num(c[k]) || 0), 0); const r = ratio(l, num(c.np)); if (r != null) tcConv[id] = r; });
  if (Object.keys(tcConv).length) t.tc_conv = tcConv;
  ['net_coll', 'gross_prod', 'cred_pt', 'cred_ins', 'fees', 'pending', 'active', 'active_noappt', 'obs', 'obs_noappt', 'past', 'ar_total'].forEach(k => set(k, num(rec[k])));
  const adj = num(rec.adj); if (adj != null) set('adj', Math.abs(adj));
  if (t.gross_prod != null) set('net_prod', t.gross_prod - (t.adj || 0));
  set('coll_rate', ratio(t.net_coll, t.net_prod));
  set('adj_rate', ratio(t.adj, t.gross_prod));
  set('cred_total', sumOf(t.cred_pt, t.cred_ins));
  if (t.fees != null && t.st_total) set('avg_fee', t.fees / t.st_total);
  set('active_noappt_pct', ratio(t.active_noappt, t.active));
  if (t.obs) set('obs_appt_pct', ratio(t.obs - (t.obs_noappt || 0), t.obs));
  set('past_pct', ratio(t.past, t.active));
  [['ins'], ['pt']].forEach(([p]) => { ['ar', 'ar_n', 'pd', 'pd_n'].forEach(s => set(p + '_' + s, num(rec[p + '_' + s]))); set(p + '_pd_pct', ratio(t[p + '_pd'], t[p + '_ar'])); set(p + '_pd_pct_n', ratio(t[p + '_pd_n'], t[p + '_ar_n'])); });
  return t;
}
const filledCount = rec => { const t = computeTotals(rec); return ['np_total', 'st_total', 'net_coll', 'gross_prod', 'active', 'ins_ar', 'pt_ar'].filter(k => t[k] != null).length; };
const TOTAL_LABELS = { np_total: 'New patients', st_total: 'Starts (all)', st_less_ph2: 'Starts not counting Phase II', conv: 'Conversion rate % (starts less Phase II / new patients)',
  np_check: 'New-patient outcomes accounted for %', net_prod: 'Net production', coll_rate: 'Collection rate %', adj_rate: 'Adjustment rate %', cred_total: 'Total credits', avg_fee: 'Average case fee',
  active_noappt_pct: '% of active patients without an appointment', obs_appt_pct: '% of observation patients with an appointment', past_pct: '% of active patients past completion',
  ins_pd_pct: 'Insurance % past due ($)', pt_pd_pct: 'Patient % past due ($)', ins_pd_pct_n: 'Insurance % past due (accounts)', pt_pd_pct_n: 'Patient % past due (accounts)' };

/* ---------- the Staff Meeting Hub's tiles that come straight from these totals (staff-meeting.html ME_KPI) ---------- */
export const ME_KPI = {
  'conversion rate per month': t => t.conv,
  'aligner case starts per month': t => sumOf(t.st_ph1a, t.st_ph2a, t.st_fta),
  'same day starts per month': t => t.np_sameday,
  'credits': t => t.cred_total,
  'collection rate': t => t.coll_rate,
  'production adjustment %': t => t.adj_rate,
  'observation patients scheduled': t => t.obs_appt_pct,
  'active patients w/o appointments': t => t.active_noappt_pct,
  'active patients over tx time': t => t.past_pct,
};
const ME_LABEL = { 'conversion rate per month': ['Conversion Rate per month', '%'], 'aligner case starts per month': ['Aligner Case Starts per month', ''], 'same day starts per month': ['Same Day Starts per month', ''],
  'credits': ['Credits', '$'], 'collection rate': ['Collection Rate', '%'], 'production adjustment %': ['Production Adjustment %', '%'], 'observation patients scheduled': ['Observation Patients Scheduled', '%'],
  'active patients w/o appointments': ['Active Patients w/o Appointments', '%'], 'active patients over tx time': ['Active Patients over Tx Time', '%'] };
// the month a meeting shows (staff-meeting.html kpiMonth): its own pick, else after the 20th its own month, else the month before
export function meetingMonth(meta, idDate) {
  if (/^\d{4}-\d{2}$/.test((meta && meta.kpiMonth) || '')) return meta.kpiMonth;
  const ds = String((meta && meta.date) || idDate || ''); const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ds); if (!m) return '';
  let y = +m[1], mo = +m[2]; if (+m[3] <= 20) { mo -= 1; if (!mo) { mo = 12; y -= 1; } }
  return y + '-' + String(mo).padStart(2, '0');
}

/* ---------- helpers ---------- */
const STAMPS = ['_up', '_by'];
const strip = d => { const o = Object.assign({}, d || {}); STAMPS.forEach(k => delete o[k]); return o; };
export const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, kk) => { o[kk] = x[kk]; return o; }, {}) : x);
const ymOk = s => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(s || ''));
const ymLabel = ym => { const [y, m] = ym.split('-'); return ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][+m - 1] + ' ' + y; };
const addYm = (ym, n) => { let [y, m] = ym.split('-').map(Number); m += n; while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } return y + '-' + String(m).padStart(2, '0'); };
const arrOf = x => Array.isArray(x) ? x.filter(v => v != null) : x && typeof x === 'object' ? Object.keys(x).sort((a, b) => (+a) - (+b)).map(k => x[k]).filter(v => v != null) : [];
const fmt = (v, unit) => v == null ? '(empty)' : unit === '$' ? (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 2 }) : unit === '%' ? v + '%' : String(v);
const SECS = { np: 'New patients', st: 'Treatment starts', money: 'Production & collections', pts: 'Patients at month end', acct: 'Accounts' };

export function addMonthEndTools({ tool, S, store, cfg, priv, now, todayIn, moved, ownerSid, sealLog }) {
  const hubMoved = () => moved('mtgMeta/moved', 'Month-End Numbers (it moves with the Staff Meeting Hub)');
  const today = () => todayIn(cfg.tz, now());
  const defaultMonth = () => { const d = today(); const ym = d.slice(0, 7); return +d.slice(8, 10) <= 20 ? addYm(ym, -1) : ym; };
  async function rosterPeople() {
    let d = await store.get('hubRoster/live'); let p = d && d.data && d.data.people;
    if (!p || typeof p !== 'object') { d = await store.get('cadMirror/roster'); p = d && d.data && d.data.people; }
    return p && typeof p === 'object' ? Object.keys(p).map(k => p[k] && p[k].name ? Object.assign({}, p[k], { id: String(p[k].id || k) }) : null).filter(Boolean) : [];
  }
  const short = p => !p ? '' : p.id === 's_amir' ? 'Dr. A' : (p.nick || p.first || String(p.name || '').split(/\s+/)[0]);
  // the TC columns, as the app shows them: the ones picked in Goals & setup, else everyone whose Staff Hub title says
  // Treatment Coordinator, plus any column the month already has; no TCs at all: one "Team" column
  async function tcColumns(rec, config) {
    const people = await rosterPeople(), byId = id => people.find(p => p.id === id), d = today();
    const active = p => p.active !== false && !(p.end && p.end <= d);
    const cfgTc = arrOf(config.tcs).filter(x => x && x.id);
    let cols = cfgTc.length ? cfgTc.map(x => ({ id: String(x.id), name: x.name || short(byId(x.id)) || String(x.id) }))
      : people.filter(p => active(p) && /treatment coord/i.test(String(p.title || p.role || ''))).map(p => ({ id: p.id, name: short(p) }));
    if (!cols.length) cols = [{ id: 'all', name: 'Team' }];
    Object.keys((rec && rec.tcs) || {}).forEach(id => { if (!cols.some(c => c.id === id)) cols.push({ id, name: id === 'all' ? 'Team' : (short(byId(id)) || id) }); });
    return cols;
  }
  async function state() {
    const [y, c] = await Promise.all([store.get('meState/years'), store.get('meState/config')]);
    return { years: (y && y.data) || {}, config: (c && c.data) || {} };
  }
  async function monthDoc(ym) { const d = await store.get('meMonths/' + ym); return d ? { rec: strip(d.data), updateTime: d.updateTime, has: Object.keys(strip(d.data)).length > 0 } : { rec: {}, updateTime: '', has: false }; }
  const version = d => d.updateTime || 'new';
  const statusOf = rec => rec.final ? 'complete' : filledCount(rec) ? 'in progress' : 'not started';
  function dueOf(ym, config) { const day = Math.max(1, Math.min(28, num(config.dueDay) || 5)); return addYm(ym, 1) + '-' + String(day).padStart(2, '0'); }
  function tilesFor(t, defs) {
    const out = [], seen = new Set();
    defs.filter(d => d.enabled !== false).forEach(d => { const k = String(d.label || '').toLowerCase().trim(), f = ME_KPI[k]; if (!f || seen.has(k)) return; seen.add(k);
      const v = t ? num(f(t)) : null, g = d.goalNum == null ? null : Number(d.goalNum);
      out.push({ kpi: String(d.label), value: v, unit: d.unit === '%' ? '%' : d.unit === '$' ? '$' : '', goal: d.goal || undefined, met: v == null || g == null || d.dir === 'target' ? undefined : d.dir === 'down' ? v <= g : v >= g }); });
    if (!defs.length) Object.keys(ME_KPI).forEach(k => out.push({ kpi: ME_LABEL[k][0], value: t ? num(ME_KPI[k](t)) : null, unit: ME_LABEL[k][1] }));
    return out;
  }
  async function meetingsShowing(ym) {
    const ms = await store.list('mtgMeetings', 500);
    return ms.map(d => { const m = d.data.meta || {}; return { date: String(m.date || d.data.date || d.id || '').slice(0, 10), title: String(m.title || ''), status: String(m.status || ''), month: meetingMonth(m, d.id) }; })
      .filter(x => x.month === ym).map(x => ({ date: x.date, title: x.title, status: x.status })).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  }
  const entered = (rec, cols) => {
    const o = { newPatients: {}, starts: {}, money: {}, patients: {}, accounts: {} };
    cols.forEach(c => { const tc = (rec.tcs || {})[c.id] || {};
      o.newPatients[c.name] = Object.fromEntries(NP_ROWS.map(([k]) => [k, num(tc[k])]));
      o.starts[c.name] = Object.fromEntries(ST_ROWS.map(([k]) => [k, num(tc[k])])); });
    Object.keys(BOXES).forEach(k => { const b = BOXES[k], tgt = b.sec === 'money' ? o.money : b.sec === 'pts' ? o.patients : o.accounts; tgt[k] = num(rec[k]); });
    return o;
  };

  tool('month_end', 'Month-End Numbers (the office\'s month-end report; practice totals only, no patient names). For one month (default: the month the app opens on, last month until the 20th): whether it is complete, in progress or not started, when it is due, who filled each section, every box as entered (new patients and starts per Treatment Coordinator; production and collections; patients at month end; accounts), the totals the app works out (conversion, net production, collection and adjustment rates, credits, average case fee, % past due), the boxes still empty with where each number is found in Edge, the version to pass to month_end_fill, and the Staff Meeting Hub: the KPI tiles these totals fill and the meetings that show this month. With year (YYYY): a row per month with its status and main totals, plus the year\'s goals. Read only.', {
    month: S('YYYY-MM (default: the month the app opens on)'), year: S('YYYY: the whole year instead of one month') }, [], async a => {
    await hubMoved();
    const st = await state();
    if (a.year !== undefined && a.year !== '') {
      if (!/^\d{4}$/.test(String(a.year))) return { error: 'Use YYYY for year.' };
      const yr = String(a.year), docs = (await store.list('meMonths', 500)).filter(d => d.id.startsWith(yr + '-'));
      const rows = docs.map(d => { const rec = strip(d.data), t = computeTotals(rec); return { month: d.id, label: ymLabel(d.id), status: statusOf(rec), newPatients: t.np_total ?? null, starts: t.st_total ?? null, conversion: t.conv ?? null,
        netCollections: t.net_coll ?? null, netProduction: t.net_prod ?? null, collectionRate: t.coll_rate ?? null, credits: t.cred_total ?? null }; }).filter(r => r.status !== 'not started').sort((p, q) => p.month.localeCompare(q.month));
      const sum = k => rows.reduce((s, r) => r[k] == null ? s : (s || 0) + r[k], null);
      return { year: yr, months: rows, yearToDate: { months: rows.length, newPatients: sum('newPatients'), starts: sum('starts'), netCollections: sum('netCollections'), netProduction: sum('netProduction') }, goals: (st.years[yr] || {}).goals || {}, lastYearEntered: (st.years[yr] || {}).prev || undefined };
    }
    const ym = a.month ? String(a.month) : defaultMonth(); if (!ymOk(ym)) return { error: 'Use YYYY-MM for month.' };
    const [d, defs, shown] = await Promise.all([monthDoc(ym), store.list('mtgKpiDefs', 500), meetingsShowing(ym)]);
    const cols = await tcColumns(d.rec, st.config), t = computeTotals(d.rec), tips = Object.assign({}, TIPS, st.config.tips || {});
    const missing = [];
    cols.forEach(c => { const tc = (d.rec.tcs || {})[c.id] || {}; Object.keys(TC_BOXES).forEach(k => { if (num(tc[k]) == null) missing.push({ box: k, tc: c.name, label: TC_BOXES[k].label + ' (' + c.name + ')' }); }); });
    Object.keys(BOXES).forEach(k => { if (num(d.rec[k]) == null) missing.push({ box: k, label: BOXES[k].label, where: tips[k] || undefined }); });
    const by = {}; Object.keys(d.rec.by || {}).forEach(s => { const b = d.rec.by[s]; if (b) by[SECS[s] || s] = { name: b.name || '', at: b.at ? new Date(b.at).toISOString() : '' }; });
    const summary = {}; Object.keys(TOTAL_LABELS).forEach(k => { if (t[k] != null) summary[TOTAL_LABELS[k]] = t[k]; });
    const due = dueOf(ym, st.config), status = statusOf(d.rec);
    const recent = []; for (let i = 1; i <= 5; i++) { const m = addYm(ym, -i); const x = await monthDoc(m); recent.push({ month: m, status: statusOf(x.rec) }); }
    return { month: ym, label: ymLabel(ym), status, completed: d.rec.final ? { by: d.rec.final.name || '', at: d.rec.final.at ? new Date(d.rec.final.at).toISOString() : '' } : undefined,
      due, late: status !== 'complete' && today() > due ? true : undefined, version: version(d), tcColumns: cols.map(c => c.name), entered: entered(d.rec, cols), filledBy: by,
      totals: summary, conversionGoal: num((((st.years[ym.slice(0, 4)] || {}).goals) || {}).conv) ?? undefined,
      outcomesAddUp: t.np_total ? t.np_accounted === t.np_total : undefined,
      stillEmpty: missing.slice(0, 80), stillEmptyCount: missing.length,
      staffMeeting: { tiles: tilesFor(Object.keys(t).length ? t : null, defs.map(x => x.data)), meetingsShowingThisMonth: shown,
        note: 'The Staff Meeting Hub fills these tiles from this month\'s totals by itself; a meeting after the 20th shows its own month (month to date), earlier ones show the month before.' },
      recentMonths: recent };
  });

  /* ----- filling: the boxes asked for, one month, only with Dr. A's yes ----- */
  const NUMBER = { type: ['number', 'null'] };
  const tcProps = {}; Object.keys(TC_BOXES).forEach(k => { tcProps[k] = Object.assign({ description: TC_BOXES[k].label }, NUMBER); });
  const setProps = {}; Object.keys(BOXES).forEach(k => { setProps[k] = Object.assign({ description: BOXES[k].label + (BOXES[k].unit === '$' ? ' (dollars)' : ' (count)') }, NUMBER); });
  function check(k, v, unit) {
    if (v === null) return '';
    if (typeof v !== 'number' || !isFinite(v)) return k + ': give a number (or null to empty the box).';
    if (unit === '$') return Math.abs(v) >= 1e9 ? k + ': that amount is too large.' : '';
    return Number.isInteger(v) && v >= 0 && v <= 100000 ? '' : k + ': give a whole number, 0 or more.';
  }
  async function plan(a) {
    const ym = String(a.month || ''); if (!ymOk(ym)) return { error: 'Use YYYY-MM for month.' };
    if (ym > today().slice(0, 7)) return { error: 'That month has not started yet.' };
    const st = await state(), d = await monthDoc(ym);
    if (d.rec.final) return { error: ymLabel(ym) + ' is marked complete (' + (d.rec.final.name || '') + '). It has to be reopened in Month-End before its numbers change; nothing was changed.' };
    if (!a.version) return { error: 'Read the month with month_end first and pass its version, so the old values shown to Dr. A are the current ones.' };
    if (String(a.version) !== version(d)) return { error: 'Someone changed ' + ymLabel(ym) + ' since it was read. Read it again with month_end and show Dr. A the current values; nothing was changed.' };
    const cols = await tcColumns(d.rec, st.config), after = JSON.parse(JSON.stringify(d.rec)), changes = [], secs = new Set();
    for (const k of Object.keys(a.set || {})) {
      const b = BOXES[k]; if (!b) return { error: 'Month-End has no box "' + k + '".' };
      const v = a.set[k] === undefined ? null : a.set[k], bad = check(k, v, b.unit); if (bad) return { error: bad };
      const nv = v === null ? null : b.unit === '$' ? Math.round(v * 100) / 100 : v, ov = num(d.rec[k]);
      if (ov === nv) continue;
      if (nv === null) delete after[k]; else after[k] = nv;
      changes.push({ box: k, label: b.label, from: fmt(ov, b.unit), to: fmt(nv, b.unit) }); secs.add(b.sec);
    }
    for (const who of Object.keys(a.tcs || {})) {
      const w = who.trim().toLowerCase();
      const hit = cols.filter(c => c.id.toLowerCase() === w || c.name.toLowerCase() === w || c.name.toLowerCase().split(/\s+/)[0] === w.split(/\s+/)[0]);
      if (hit.length !== 1) return { error: (hit.length ? '"' + who + '" fits more than one column' : 'No Treatment Coordinator column "' + who + '"') + '. The columns for ' + ymLabel(ym) + ' are: ' + cols.map(c => c.name).join(', ') + '.' };
      const c = hit[0], vals = a.tcs[who] || {};
      for (const k of Object.keys(vals)) {
        const b = TC_BOXES[k]; if (!b) return { error: 'Month-End has no new-patient or start box "' + k + '".' };
        const v = vals[k] === undefined ? null : vals[k], bad = check(k, v, ''); if (bad) return { error: bad };
        const cur = ((d.rec.tcs || {})[c.id] || {}), ov = num(cur[k]);
        if (ov === v) continue;
        after.tcs = after.tcs || {}; after.tcs[c.id] = after.tcs[c.id] || {};
        if (v === null) { delete after.tcs[c.id][k]; if (!Object.keys(after.tcs[c.id]).length) delete after.tcs[c.id]; if (!Object.keys(after.tcs).length) delete after.tcs; }
        else after.tcs[c.id][k] = v;
        changes.push({ box: k, tc: c.name, label: b.label + ' (' + c.name + ')', from: fmt(ov, ''), to: fmt(v, '') }); secs.add(b.sec);
      }
    }
    if (!changes.length) return { error: 'Nothing would change: those boxes already have those values.' };
    const at = now();
    after.by = Object.assign({}, after.by || {}); secs.forEach(s => { after.by[s] = { id: 's_amir', name: 'Dr. A via Claude', at }; });
    after.updatedAt = at;
    const t = computeTotals(after); if (Object.keys(t).length) after.totals = t; else delete after.totals;
    if (Object.keys(after).length > 110) return { error: 'That month record is too large to save.' };
    const defs = (await store.list('mtgKpiDefs', 500)).map(x => x.data), tb = tilesFor(Object.keys(computeTotals(d.rec)).length ? computeTotals(d.rec) : null, defs), ta = tilesFor(Object.keys(t).length ? t : null, defs);
    const tiles = ta.map((x, i) => ({ kpi: x.kpi, from: fmt(tb[i] && tb[i].value, x.unit), to: fmt(x.value, x.unit), goal: x.goal, met: x.met })).filter(x => x.from !== x.to);
    const summary = {}; Object.keys(TOTAL_LABELS).forEach(k => { if (t[k] != null) summary[TOTAL_LABELS[k]] = t[k]; });
    return { ym, d, after, changes, tiles, summary, outcomesAddUp: t.np_total ? t.np_accounted === t.np_total : undefined };
  }
  tool('month_end_fill', 'Month-End Numbers: fill in or correct boxes for one month, as typing them into the app does (each section\'s "filled by" line says Dr. A via Claude, and the totals and the Staff Meeting Hub\'s tiles update with them). set holds the practice boxes (money, patients at month end, accounts; null empties a box); tcs holds each Treatment Coordinator\'s new-patient outcomes and starts, by the TC\'s name as month_end lists the columns. Pass the version month_end gave. Without confirmed: true nothing is saved and it returns exactly what would change (each box with its old and new value, the new totals and the meeting tiles that change): show Dr. A that month, those boxes and their old and new values, and ONLY after his yes call again with confirmed: true. A month marked complete is never changed (it is reopened in the app). Logged with the whole earlier copy; undo_change puts it back. Sends nothing to anyone.', {
    month: S('YYYY-MM'), version: S('The version month_end gave for this month'), set: { type: 'object', description: 'Practice boxes to set', properties: setProps, additionalProperties: false },
    tcs: { type: 'object', description: 'Per Treatment Coordinator (by name, as month_end lists the columns): new-patient outcomes and starts', additionalProperties: { type: 'object', properties: tcProps, additionalProperties: false } },
    confirmed: { type: 'boolean', description: 'true only after Dr. A said yes to this exact change' } }, ['month', 'version'], async (a, user) => {
    await hubMoved();
    const p = await plan(a); if (p.error) return p;
    const show = { month: p.ym, label: ymLabel(p.ym), changes: p.changes, newTotals: p.summary, outcomesAddUp: p.outcomesAddUp, staffMeetingTilesThatChange: p.tiles };
    if (a.confirmed !== true) return Object.assign({ saved: false, note: 'Nothing was saved. Show Dr. A this month, these boxes and their old and new values; only after his yes, call again with the same values and confirmed: true.' }, show);
    const before = p.d.has ? p.d.rec : null, req = 'c' + randId(16);
    const rec = Object.assign({}, p.after, { _by: await ownerSid() });
    await sealLog(req, { req, app: 'monthend', month: p.ym, before, after: p.after, changes: p.changes, by: user, at: new Date(now()).toISOString(), undoOf: '' });
    try { if (p.d.updateTime) await store.replace('meMonths/' + p.ym, rec, p.d.updateTime, ['_up']); else await store.create('meMonths', p.ym, rec, ['_up']); }
    catch (e) { if ([400, 409, 412].includes(e.status) || /exists/.test(e.message)) return { error: 'Someone changed ' + ymLabel(p.ym) + ' a moment ago; nothing was saved. Read it again first.' }; throw e; }
    return Object.assign({ request: req, saved: true, status: 'done', note: 'It is in Month-End now, and the Staff Meeting Hub shows the new totals. undo_change with this request puts the earlier copy back.' }, show);
  }, true);

  return {
    row: (id, e) => ({ request: id, at: e.at, app: 'Month-End Numbers', month: e.month, change: e.undoOf ? 'undone' : 'filled', boxes: (e.changes || []).map(c => c.label + ': ' + c.from + ' -> ' + c.to), undoOf: e.undoOf || undefined, status: 'done' }),
    async undo(user, req, e) {
      if (e.undoOf) return { error: 'That was already an undo.' };
      const d = await store.get('meMonths/' + e.month), cur = d ? strip(d.data) : {};
      if (canon(cur) !== canon(e.after)) return { error: 'Someone changed ' + ymLabel(e.month) + ' again since, so it was left alone.' };
      if (cur.final) return { error: ymLabel(e.month) + ' is marked complete now, so it was left alone.' };
      const back = Object.assign({}, e.before || {}, { _by: await ownerSid() }), nreq = 'c' + randId(16);
      await sealLog(nreq, { req: nreq, app: 'monthend', month: e.month, before: e.after, after: e.before || {}, changes: (e.changes || []).map(c => Object.assign({}, c, { from: c.to, to: c.from })), by: user, at: new Date(now()).toISOString(), undoOf: req });
      try { await store.replace('meMonths/' + e.month, back, d.updateTime, ['_up']); } catch (x) { if ([400, 409, 412].includes(x.status)) return { error: 'Someone changed that month a moment ago; nothing was changed.' }; throw x; }
      return { request: nreq, undoes: req, month: e.month, restored: (e.changes || []).map(c => c.label + ': back to ' + c.from), status: 'done' };
    },
  };
}
