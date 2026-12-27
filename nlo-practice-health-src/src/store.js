/* =====================================================================
   Where the numbers live: the NLO Cases database, in records only Dr. A's login can read or write (phData, kept by
   the rules block "NLO Practice Health" in nlo-cases-src/firestore.rules). One record per dataset:
     phData/<dataset> = { v: 1, json: '{"rows":[...],"meta":[...]}', n: rows, asOf: 'YYYY-MM-DD', src, _up, _by }
   and every save first files the copy it replaces: phLog/<dataset>_<time> (never changed or deleted), so an earlier
   set of numbers can always be put back.
   Counts and totals only. A numbers file is checked column by column against PH_SETS before anything is saved: a
   column this page doesn't know (a patient's name, say) is refused, not stored.
   ===================================================================== */
const PH_APP = 'nlo-practice-health';
const PH_MAX_JSON = 700000;

/* every dataset the page reads: its name, where it comes from, and its columns (n: a number, s: short text) */
const PH_SETS = {
  pm: { name: 'Practice Monitor', from: 'Edge: Practice Monitor, by month', feeds: 'Production, collections, exams, patients, past due',
    cols: 'year:n month:s label:s collections:n production:n adjust:n adjProduction:n pd30:n pd60:n pd90:n pd120:n balance:n npExams:n records:n consults:n phase1:n phase2:n fullTx:n limited:n startsTotal:n startsPerExamPct:n fullDebonds:n placedOnObs:n obsSeen:n ptObs:n ptPhase1:n ptPhase2:n ptFull:n ptRet:n asOf:s partial:n' },
  contracts: { name: 'New contracts and adjustments', from: 'Edge: Transaction Summary with detail', feeds: 'Starts, start types, adjustments and write-offs',
    cols: 'key:s year:n month:s contracts:n contractAmount:n full:n phase1:n phase2:n limited:n other:n adjustments:n badDebt:n writeOff:n courtesy:n ended:n discounts:n changed:n otherAdj:n' },
  caseMix: { name: 'Patients by status', from: 'Edge: Status Count Comparison', feeds: 'Aligners, braces and other appliances; pending patients',
    cols: 'asOf:s status:s abbr:s active:n group:s patients:n' },
  counts: { name: 'Patient counts', from: 'Edge: Patients with No Appointment, Exceeds Length of Treatment', feeds: 'No appointment, past treatment time, same-day starts',
    cols: 'asOf:s activeNoAppointment:n observationNoAppointment:n pastTreatmentTime:n pastOver6Months:n pastOver12Months:n pastOver24Months:n sameDayStarts:n sameDayMonths:n sameDayYear:n medianDaysExamToStart:n' },
  exams: { name: 'New patient exams', from: 'Edge: NP Exam Analysis', feeds: 'Exams by month and how many started',
    cols: 'year:n month:s label:s exams:n started:n sameDay:n feeTotal:n feeCount:n daysToStartTotal:n daysToStartCount:n' },
  outcomes: { name: 'Exam outcomes', from: 'Edge: NP Exam Analysis', feeds: 'What happened after the exam', cols: 'outcome:s count:n' },
  caseStarts: { name: 'Starts by appliance', from: 'Edge: NP Exam Analysis', feeds: 'Starts by appliance and average fee', cols: 'appliance:s starts:n feeTotal:n feeCount:n' },
  referrals: { name: 'Referral sources', from: 'Edge: Referral Analysis', feeds: 'Who refers the starts', cols: 'source:s kind:s starts:n last6:n' },
  missed: { name: 'Missed appointments', from: 'Edge: Missed Appointments', feeds: 'Missed appointments by month', cols: 'label:s year:n month:s missed:n partial:n' },
  visitYears: { name: 'Kept visits by year', from: 'Edge: Kept Procedure Summary', feeds: 'Kept, comfort and missed visits', cols: 'year:n label:s month:s kept:n comfort:n missed:n' },
  visitTypes: { name: 'Kept visits by type', from: 'Edge: Kept Procedure Summary', feeds: 'Visit mix', cols: 'year:n category:s visits:n' },
  startsCheck: { name: 'Starts cross-check', from: 'Edge: Status Changes', feeds: 'Edge\u2019s own count of starts, for comparison',
    cols: 'year:n edgeCount:n movesIntoActive:n fromStartScheduled:n patientsFromStartScheduled:n fromRetention:n fromOther:n switches:n referralPatients:n' },
  ar: { name: 'Collections work', from: 'NLO A/R: overview', feeds: 'Past due by patient and insurance, credits', raw: true,
    cols: 'reportDate:s pastDue:n pastDueAccounts:n patientPastDue:n patientAccounts:n insurancePastDue:n insuranceAccounts:n over90:n over90Accounts:n creditsToWork:n creditAccounts:n patientDelinquencyPct:n patientGoalPct:n insuranceDelinquencyPct:n insuranceGoalPct:n' },
  qb: { name: 'Profit and loss, this year', from: 'QuickBooks: Profit and Loss by month, cash basis', feeds: 'Profit tab', raw: true,
    cols: 'kind:s label:s month:s year:n partial:n income:n expenses:n operatingIncome:n netIncome:n name:s amount:n' },
  qbPrev: { name: 'Profit and loss, last year', from: 'QuickBooks: Profit and Loss by month, cash basis', feeds: 'Profit tab, the year before', raw: true,
    cols: 'kind:s label:s month:s year:n partial:n income:n expenses:n operatingIncome:n netIncome:n name:s amount:n' }
};
Object.keys(PH_SETS).forEach((id) => {
  const m = {};
  PH_SETS[id].cols.split(' ').forEach((c) => { const at = c.indexOf(':'); m[c.slice(0, at)] = c.slice(at + 1); });
  PH_SETS[id].cols = m;
});

const phIsDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const phPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/* the notes that came with a dataset (what was read, how it was checked): short text only */
function phMeta(meta) {
  const out = [];
  (Array.isArray(meta) ? meta : []).forEach((m) => {
    const label = typeof m === 'string' ? 'Note' : phPlain(m) && typeof m.label === 'string' ? m.label : null;
    const value = typeof m === 'string' ? m : phPlain(m) && typeof m.value === 'string' ? m.value : null;
    if (label == null || value == null || value.length > 700 || label.length > 60 || out.length >= 8) return;   /* (a long entry is the parser's own code: not kept) */
    out.push({ label, value });
  });
  return out;
}

/* one dataset's rows against its columns → a list of what is wrong (empty: fine) */
function phCheckRows(id, rows) {
  const spec = PH_SETS[id], bad = [];
  if (!spec) return ['\u201c' + id + '\u201d is not a dataset this page knows.'];
  if (!Array.isArray(rows)) return [spec.name + ': no rows.'];
  if (rows.length > 6000) return [spec.name + ': too many rows (' + rows.length + ').'];
  for (let i = 0; i < rows.length && bad.length < 4; i++) {
    const r = rows[i];
    if (!phPlain(r)) { bad.push(spec.name + ': row ' + (i + 1) + ' is not a row.'); continue; }
    for (const k of Object.keys(r)) {
      const t = spec.cols[k], v = r[k];
      if (!t) { bad.push(spec.name + ': a column this page does not know (\u201c' + String(k).slice(0, 40) + '\u201d). Nothing was saved.'); break; }
      if (v === null || v === undefined) continue;
      if (t === 'n' && !(typeof v === 'number' && isFinite(v))) { bad.push(spec.name + ': \u201c' + k + '\u201d in row ' + (i + 1) + ' is not a number.'); break; }
      if (t === 's' && !(typeof v === 'string' && v.length <= 120)) { bad.push(spec.name + ': \u201c' + k + '\u201d in row ' + (i + 1) + ' is not short text.'); break; }
    }
  }
  return bad;
}

/* A numbers file → { sets: [{ id, rows, meta, asOf }], errors: [] }.
   { app: 'nlo-practice-health', v: 1, made: 'YYYY-MM-DD', datasets: { <id>: { rows, meta?, asOf? } | { raw, asOf? } } }
   `raw` is NLO A/R's overview or QuickBooks' report as it came: the page's own loaders (calcs.js) turn it into rows, the
   same way the first version of this dashboard read them. */
function phReadFile(text) {
  const errors = [], sets = [];
  let f = null;
  try { f = JSON.parse(text); } catch (e) { return { sets, errors: ['That file is not a numbers file (it could not be read).'] }; }
  if (!phPlain(f) || f.app !== PH_APP || f.v !== 1 || !phPlain(f.datasets)) return { sets, errors: ['That file is not a Practice Health numbers file.'] };
  const made = phIsDay(f.made) ? f.made : null;
  Object.keys(f.datasets).forEach((id) => {
    const d = f.datasets[id], spec = PH_SETS[id];
    if (!spec) { errors.push('\u201c' + String(id).slice(0, 40) + '\u201d is not a dataset this page knows.'); return; }
    if (!phPlain(d)) { errors.push(spec.name + ': nothing in it.'); return; }
    let rows = d.rows;
    if (d.raw !== undefined) {
      const loader = spec.raw ? dash.loaderOf(id) : null;
      if (!loader) { errors.push(spec.name + ': this page cannot read it in that form.'); return; }
      try { const out = loader.fn({ answer: d.raw, items: [d.raw] }); rows = Array.isArray(out) ? out : out && out.data; }
      catch (e) { errors.push(spec.name + ': ' + String((e && e.message) || e)); return; }
    }
    const bad = phCheckRows(id, rows);
    if (bad.length) { bad.forEach((b) => errors.push(b)); return; }
    if (!rows.length) { errors.push(spec.name + ': no rows.'); return; }
    const set = { id, rows, meta: phMeta(d.meta), asOf: phIsDay(d.asOf) ? d.asOf : made };
    if (JSON.stringify({ rows: set.rows, meta: set.meta }).length > PH_MAX_JSON) { errors.push(spec.name + ': too large to save.'); return; }
    sets.push(set);
  });
  if (!sets.length && !errors.length) errors.push('That file has no numbers in it.');
  return { sets, errors };
}

/* a saved record → { rows, meta, asOf, n, up } (null when it can't be read; the page then treats the dataset as missing) */
function phOpen(id, d) {
  if (!PH_SETS[id] || !phPlain(d) || typeof d.json !== 'string') return null;
  let o = null;
  try { o = JSON.parse(d.json); } catch (e) { return null; }
  if (!phPlain(o) || phCheckRows(id, o.rows).length) return null;
  const up = d._up && typeof d._up.toMillis === 'function' ? d._up.toMillis() : typeof d._up === 'number' ? d._up : 0;
  return { rows: o.rows, meta: phMeta(o.meta), asOf: phIsDay(d.asOf) ? d.asOf : null, n: o.rows.length, up, src: typeof d.src === 'string' ? d.src : '' };
}

const PHStore = {
  /* everything saved, by dataset id */
  async load(fs) {
    const snap = await fs.collection('phData').get({ source: 'server' });
    const out = {};
    snap.forEach((doc) => { const o = phOpen(doc.id, doc.data()); if (o) out[doc.id] = o; });
    return out;
  },
  /* Save datasets, one at a time: the copy being replaced is filed first, in the same save. A dataset whose numbers
     are the same as the saved ones is left alone. → { saved: [ids], same: [ids] } */
  async save(fs, sid, sets, src) {
    const now = () => firebase.firestore.FieldValue.serverTimestamp();
    const saved = [], same = [];
    for (const set of sets) {
      const ref = fs.doc('phData/' + set.id);
      const json = JSON.stringify({ rows: set.rows, meta: set.meta });
      const cur = await ref.get({ source: 'server' });
      const was = cur.exists ? cur.data() : null;
      if (was && was.json === json && (was.asOf || null) === (set.asOf || null)) { same.push(set.id); continue; }
      const batch = fs.batch();
      if (was && typeof was.json === 'string') {
        const at = was._up && typeof was._up.toMillis === 'function' ? was._up.toMillis() : Date.now();
        batch.set(fs.doc('phLog/' + set.id + '_' + at), { v: 1, of: set.id, json: was.json, n: Number(was.n) || 0, asOf: was.asOf || null, src: String(was.src || ''), _up: now(), _by: sid });
      }
      batch.set(ref, { v: 1, json, n: set.rows.length, asOf: set.asOf || null, src: String(src || 'file'), _up: now(), _by: sid });
      await batch.commit();
      saved.push(set.id);
    }
    return { saved, same };
  }
};
