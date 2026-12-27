// The numbers-file checks (src/store.js) and the calcs on made-up numbers, in Node: node test/unit.test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = (f) => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) pass++; else { fail++; console.log('FAIL ' + what); } };

/* the page's own script, in order, with a stand-in for the browser's parts the calcs don't need */
const box = { console, window: { addEventListener() {}, innerWidth: 1200 }, document: { querySelectorAll: () => [] }, requestAnimationFrame: (f) => f(), setTimeout, clearTimeout };
box.d3 = require(path.join(__dirname, '../vendor/d3.min.js'));
vm.createContext(box);
vm.runInContext(src('runtime.js') + '\n' + src('calcs.js') + '\n' + src('store.js') + '\n;this.dash = dash; this.PH_SETS = PH_SETS; this.phReadFile = phReadFile; this.phCheckRows = phCheckRows; this.phOpen = phOpen; this.phMeta = phMeta;', box);
const { dash, PH_SETS, phReadFile, phCheckRows, phOpen, phMeta } = box;
const good = fs.readFileSync(path.join(__dirname, 'made-up-numbers.json'), 'utf8');
const file = () => JSON.parse(good);

let r = phReadFile(good);
ok(r.errors.length === 0 && r.sets.length === Object.keys(PH_SETS).length, 'the made-up file reads: every dataset, no problems ' + JSON.stringify(r.errors));
ok(r.sets.every((s) => s.asOf === '2026-12-27'), 'each takes the file\u2019s date');
const qb = r.sets.find((s) => s.id === 'qb'), ar = r.sets.find((s) => s.id === 'ar');
ok(qb.rows.filter((x) => x.kind === 'month').length === 12 && qb.rows.some((x) => x.kind === 'expense') && qb.rows.some((x) => x.kind === 'doctorPay') && qb.rows.some((x) => x.kind === 'clearing'), 'QuickBooks\u2019 report becomes rows through the page\u2019s own loader');
ok(ar.rows.length === 1 && ar.rows[0].pastDue === 41000.5 && ar.rows[0].reportDate === '2026-12-14', 'and NLO A/R\u2019s overview');

ok(phReadFile('not json').errors.length === 1 && phReadFile('{"a":1}').errors.length === 1 && phReadFile('[]').errors.length === 1, 'other files are refused');
let f = file(); f.app = 'something-else'; ok(phReadFile(JSON.stringify(f)).sets.length === 0, 'a file for another app is refused');
f = file(); f.v = 2; ok(phReadFile(JSON.stringify(f)).errors.length === 1, 'so is a version this page doesn\u2019t know');
f = file(); f.datasets.pm.rows[3].patient = 'Someone Example'; r = phReadFile(JSON.stringify(f));
ok(r.errors.length === 1 && /does not know/.test(r.errors[0]) && !r.sets.some((s) => s.id === 'pm'), 'a column the page doesn\u2019t know stops that dataset');
f = file(); f.datasets.pm.rows[0].collections = '12,345'; ok(/not a number/.test(phReadFile(JSON.stringify(f)).errors[0]), 'a number typed as text is refused');
f = file(); f.datasets.pm.rows[0].collections = null; ok(phReadFile(JSON.stringify(f)).errors.length === 0, 'an empty figure is fine');
f = file(); f.datasets.referrals.rows[0].source = 'x'.repeat(121); ok(/not short text/.test(phReadFile(JSON.stringify(f)).errors[0]), 'long text is refused');
f = file(); f.datasets.pm.rows = []; ok(/no rows/.test(phReadFile(JSON.stringify(f)).errors[0]), 'an empty dataset is refused');
f = file(); f.datasets.extra = { rows: [{ a: 1 }] }; ok(/not a dataset/.test(phReadFile(JSON.stringify(f)).errors[0]), 'a dataset the page doesn\u2019t know is refused');
f = file(); f.datasets.pm.rows[0].nested = { a: 1 }; ok(phReadFile(JSON.stringify(f)).errors.length === 1, 'nothing nested');
f = file(); f.datasets.qb.raw = { rows: 'x' }; ok(/QuickBooks/.test(phReadFile(JSON.stringify(f)).errors[0]), 'a QuickBooks report that isn\u2019t one says so');
f = file(); f.datasets.pm.raw = { anything: 1 }; ok(/cannot read it/.test(phReadFile(JSON.stringify(f)).errors[0]), 'only NLO A/R and QuickBooks come in raw');
ok(phCheckRows('pm', 'x').length === 1 && phCheckRows('nope', []).length === 1, 'rows must be rows');

const m = phMeta([{ label: 'Input', value: 'Three reports.' }, { label: 'parse.py', value: 'x'.repeat(900) }, 'A plain note', { label: 5, value: 'x' }, null]);
ok(m.length === 2 && m[0].label === 'Input' && m[1].label === 'Note', 'the notes keep short text and drop the rest');

const pm = phReadFile(good).sets.find((s) => s.id === 'pm');
const doc = { v: 1, json: JSON.stringify({ rows: pm.rows, meta: pm.meta }), n: pm.rows.length, asOf: '2026-12-27', src: 'file', _up: { toMillis: () => 1798400000000 } };
const o = phOpen('pm', doc);
ok(o && o.n === 36 && o.asOf === '2026-12-27' && o.up === 1798400000000, 'a saved record opens');
ok(phOpen('pm', { json: '{' }) === null && phOpen('pm', { json: JSON.stringify({ rows: [{ secret: 1 }] }) }) === null && phOpen('nope', doc) === null && phOpen('pm', null) === null, 'a record that isn\u2019t right opens as nothing');

/* the calcs, on the made-up numbers */
phReadFile(good).sets.forEach((s) => dash.put(s.id, s.rows));
ok(dash.data('kpi').status === 'loading', 'before the numbers are in, everything waits');
dash.ready();
const ids = ['monthly', 'period', 'recent', 'kpi', 'tx', 'txBefore', 'adjYears', 'trendMonths', 'trendTotals', 'goals', 'attention', 'attentionAr', 'examStats', 'outcomeMix', 'refKinds', 'refTop', 'mixActive', 'mixSummary', 'mixStarts', 'pipeline', 'qbScope', 'profit', 'qbMonths', 'qbCats', 'missedRows', 'missedPick', 'examRows', 'examPick', 'sched', 'visitMix'];
ids.forEach((id) => { const d = dash.data(id); ok(d.status === 'ok' && Array.isArray(d.data), 'calc ' + id + (d.message ? ': ' + d.message : '')); });
ok(dash.data('kpi').data[0].periodLabel === '2026' && dash.data('goals').data.length === 5 && dash.data('profit').data.length === 1, 'the headline figures, the five goals and the profit row are there');
['month', 'quarter', '12m', 'year'].forEach((view) => { dash.setParams({ view }); ok(dash.data('kpi').status === 'ok' && dash.data('kpi').data.length === 1 && dash.data('profit').status === 'ok', 'period: ' + view); });
dash.setParams({ view: 'month', month: '2025-03' }); ok(dash.data('kpi').data[0].periodLabel === 'March 2025', 'one month picked');
dash.setParams({ view: 'year', year: '2025' }); ok(dash.data('kpi').data[0].periodLabel === '2025' && dash.data('profit').data[0].scope === '2025', 'last year picked: QuickBooks\u2019 last-year report is used');
dash.clear(); ok(dash.data('kpi').status === 'loading' && !dash.has('pm'), 'cleared again when the page locks');
/* with QuickBooks and NLO A/R not loaded, their sections are empty, not broken */
phReadFile(good).sets.filter((s) => !/^(qb|qbPrev|ar)$/.test(s.id)).forEach((s) => dash.put(s.id, s.rows));
dash.ready();
ok(dash.data('profit').status === 'ok' && dash.data('profit').data.length === 0 && dash.data('attentionAr').status === 'ok' && dash.data('kpi').data.length === 1, 'without QuickBooks and NLO A/R the rest still works');

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
