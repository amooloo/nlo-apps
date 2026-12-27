// NLO Practice Health, start to finish, on the Firebase emulators with a made-up office and made-up numbers (nothing live).
// Needs: the auth + Firestore emulators (9099, 8080), the repo served on SITE with the built page at its root, and
// node_modules with playwright and firebase@10.12.2 (see ../README.md). CHROME = a Chromium to use.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const AUTH = 'http://127.0.0.1:9099', FS = 'http://127.0.0.1:8080', SITE = process.env.SITE || 'http://127.0.0.1:8770';
const POOL = process.env.AUTH_PROJECT || 'demo-nlo', P = 'nlo-cases';
const ADMIN = { 'Content-Type': 'application/json', Authorization: 'Bearer owner' };
const SDK = process.env.FIREBASE_SDK_DIR || path.join(here, 'node_modules/firebase/');
const NUMBERS = process.env.NUMBERS || path.join(here, 'made-up-numbers.json');
const SHOTS = path.join(here, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (cond, what) => { if (cond) { pass++; console.log('  ok  ' + what); } else { fail++; console.log('FAIL  ' + what); } };
async function j(url, opt) { const r = await fetch(url, opt); const t = await r.text(); if (!r.ok) throw new Error(url + ' ' + r.status + ' ' + t.slice(0, 300)); try { return JSON.parse(t); } catch { return t; } }
function fv(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fv) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fv(x)])) } };
}
const docUrl = (p) => `${FS}/v1/projects/${P}/databases/(default)/documents/${p}`;
const fsSet = (p, obj) => j(docUrl(p), { method: 'PATCH', headers: ADMIN, body: JSON.stringify({ fields: fv(obj).mapValue.fields }) });
async function fsList(coll) { const r = await j(docUrl(coll) + '?pageSize=300', { headers: ADMIN }); return (r.documents || []).map((d) => ({ id: d.name.split('/').pop(), f: d.fields || {} })); }
const as = (tok) => ({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok });
const statusOf = async (url, opt) => (await fetch(url, opt)).status;
async function signUp(email, password) { return (await j(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).localId; }
async function token(email, password) { return (await j(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).idToken; }
const putRules = (content) => j(`${FS}/emulator/v1/projects/${P}:securityRules`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content }] } }) });

const OWNER = 'dr.owner@example.com', OWNER_PW = 'owner-made-up-1', STAFF = 'gwen@example.com', STAFF_PW = 'staff-made-up-1';
const rulesNow = fs.readFileSync(path.join(repo, 'nlo-cases-src/firestore.rules'), 'utf8').replace(/__OWNER_EMAIL__/g, OWNER);
const cut = rulesNow.indexOf('    // =====================================================================\n    // NLO Practice Health');
if (cut < 0) throw new Error('the rules file has no Practice Health block');
const rulesOld = rulesNow.slice(0, cut).replace(/\s+$/, '') + '\n  }\n}\n';

/* every Firebase app the page makes is pointed at the emulators */
const WIRE = `(() => { let fb; Object.defineProperty(window, 'firebase', { configurable: true, get() { return fb; }, set(v) { fb = v;
  if (v && v.initializeApp && !v.__emu) { const orig = v.initializeApp.bind(v);
    v.initializeApp = function (cfg, name) { const app = orig(cfg, name);
      try { app.auth().useEmulator('http://127.0.0.1:9099', { disableWarnings: true }); } catch (e) { console.warn('emu auth', e); }
      try { app.firestore().useEmulator('127.0.0.1', 8080); } catch (e) { console.warn('emu fs', e); }
      return app; }; v.__emu = true; } } }); })();`;

async function seed() {
  await fetch(`${AUTH}/emulator/v1/projects/${POOL}/accounts`, { method: 'DELETE', headers: ADMIN });
  await fetch(`${FS}/emulator/v1/projects/${P}/databases/(default)/documents`, { method: 'DELETE', headers: ADMIN });
  const o = await signUp(OWNER, OWNER_PW), s = await signUp(STAFF, STAFF_PW);
  await fsSet('meta/setup', { owner: o });
  await fsSet('meta/settings', { idleMin: 10 });
  await fsSet('members/' + o, { active: true, role: 'owner', staffId: 's_owner', name: 'Dr. Amir Akhavan' });
  await fsSet('members/' + s, { active: true, role: 'staff', staffId: 's_gwen', name: 'Gwen Example' });
  await fsSet('roster/s_owner', { name: 'Dr. Amir Akhavan' });
  await fsSet('roster/s_gwen', { name: 'Gwen Example' });
  await fsSet('logins/dra', { email: OWNER });
  await fsSet('logins/gwen', { email: STAFF });
}

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
async function newPage(opt) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1366, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] }, opt || {}));
  await ctx.addInitScript(WIRE);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(SITE) || u.startsWith(AUTH) || u.startsWith(FS)) return route.continue();
    const m = /gstatic\.com\/firebasejs\/10\.12\.2\/(firebase-[a-z-]+\.js)$/.exec(u);
    if (m) return route.fulfill({ path: path.join(SDK, m[1]), contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' } });
    errs.push('outside request: ' + u);
    return route.abort();
  });
  return { ctx, page, errs };
}
const signInAs = async (page, user, pw) => { await page.fill('#phUser', user); await page.fill('#phPw', pw); await page.click('#gateBtn'); };
const textOf = (page, sel) => page.locator(sel).first().innerText();

try {
  await seed();

  console.log('\n— signed out —');
  await putRules(rulesOld);
  let { ctx, page, errs } = await newPage();
  await page.goto(SITE + '/nlo-practice-health.html');
  await page.waitForSelector('#gate:not([hidden])');
  ok(await page.locator('#app').isHidden(), 'nothing but the sign-in shows before signing in');
  ok((await page.locator('nlo-home').count()) === 1, 'the NLO Apps button is on the page');
  ok(await page.evaluate(() => typeof d3 === 'object' && typeof dash === 'object' && typeof NLOM === 'object'), 'the page\u2019s own script ran under its Content-Security-Policy');
  await page.screenshot({ path: path.join(SHOTS, '01-sign-in.png') });

  console.log('\n— a staff login —');
  await signInAs(page, 'gwen', STAFF_PW);
  await page.waitForFunction(() => document.getElementById('gateErr').textContent.length > 0);
  ok(/Dr\. Akhavan only/.test(await textOf(page, '#gateErr')), 'a staff login is turned away: ' + (await textOf(page, '#gateErr')));
  ok(await page.locator('#app').isHidden(), 'and sees nothing');
  ok(await page.evaluate(() => PH.auth.currentUser === null), 'and is signed out again');
  await signInAs(page, 'dra', 'wrong-password-1');
  await page.waitForFunction(() => /incorrect/.test(document.getElementById('gateErr').textContent));
  ok(true, 'a wrong password: ' + (await textOf(page, '#gateErr')));

  console.log('\n— Dr. A, with the older database rules —');
  await signInAs(page, 'dra', OWNER_PW);
  await page.waitForSelector('#phState:not([hidden]) ol');
  ok(/publish the database rules/.test(await textOf(page, '#phState h2')), 'the page asks for the rules to be published');
  await page.click('#phState ol button');
  await page.waitForFunction(() => /Copied|select everything/.test(document.querySelector('#phState ol .ph-hint').textContent));
  const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
  const copied = clip || (await page.locator('#phRulesBox').inputValue().catch(() => ''));
  ok(copied.includes('rules_ph_1') && copied.includes(OWNER) && !copied.includes('__OWNER_EMAIL__') && copied.includes('match /cases/{id}'), 'Copy hands over the whole current rules file with his email filled in');
  await page.click('#phState .ph-row button');
  await page.waitForFunction(() => /Not yet/.test(document.querySelector('#phState > p.ph-hint').textContent));
  ok(true, 'Check again before publishing: not yet');
  await putRules(copied);
  await page.click('#phState .ph-row button');
  await page.waitForFunction(() => /Load the first numbers/.test(document.querySelector('#phState h2').textContent));
  ok(true, 'after publishing: the first-numbers screen');
  await page.screenshot({ path: path.join(SHOTS, '02-first-numbers.png') });

  console.log('\n— what the database lets each login do —');
  const oTok = await token(OWNER, OWNER_PW), sTok = await token(STAFF, STAFF_PW);
  ok((await statusOf(docUrl('phData/pm'), { headers: as(sTok) })) === 403, 'a staff login cannot read a record');
  ok((await statusOf(docUrl('phData'), { headers: as(sTok) })) === 403, 'nor list them');
  ok((await statusOf(docUrl('phLog'), { headers: as(sTok) })) === 403, 'nor the earlier copies');
  ok((await statusOf(docUrl('phData/pm'), { method: 'PATCH', headers: as(sTok), body: JSON.stringify({ fields: fv({ v: 1, json: '{}', n: 0 }).mapValue.fields }) })) === 403, 'nor write one');
  ok((await statusOf(docUrl('phData/pm'))) === 403, 'signed out: nothing');
  ok((await statusOf(docUrl('meta/rules_ph_1'), { headers: as(sTok) })) === 403, 'the rules marker is Dr. A\u2019s too');
  ok([200, 404].includes(await statusOf(docUrl('phData/pm'), { headers: as(oTok) })), 'Dr. A\u2019s login can read');
  ok((await statusOf(docUrl('phData/pm'), { method: 'PATCH', headers: as(oTok), body: JSON.stringify({ fields: fv({ v: 1, json: '{}', n: 0 }).mapValue.fields }) })) === 403, 'even his save is refused without the database\u2019s own time and his staff id');

  console.log('\n— a file that isn\u2019t right —');
  const good = JSON.parse(fs.readFileSync(NUMBERS, 'utf8'));
  const bad = JSON.parse(JSON.stringify(good)); bad.datasets.pm.rows[0].patientName = 'Someone Example';
  await page.click('#phState .ph-btn');
  await page.waitForSelector('#sheet:not([hidden])');
  await page.setInputFiles('#sheetBody input[type=file]', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bad)) });
  await page.waitForSelector('.ph-problems');
  ok(/does not know/.test(await textOf(page, '.ph-problems')), 'a column the page doesn\u2019t know is refused: ' + (await textOf(page, '.ph-problems')).slice(0, 90));
  ok((await page.locator('#sheetBody .ph-btn').count()) === 1, 'with nothing to save');
  await page.setInputFiles('#sheetBody input[type=file]', { name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
  await page.waitForFunction(() => /not a Practice Health numbers file/.test(document.querySelector('.ph-problems').textContent));
  ok(true, 'some other file is refused');
  ok((await fsList('phData')).length === 0, 'nothing was saved');

  console.log('\n— the numbers file —');
  await page.setInputFiles('#sheetBody input[type=file]', NUMBERS);
  await page.waitForSelector('#sheetBody .ph-pill.ph-new');
  const n = Object.keys(good.datasets).length;
  ok((await page.locator('#sheetBody .ph-pill.ph-new').count()) === n, 'the file is read and listed: ' + n + ' sets, all new');
  await page.screenshot({ path: path.join(SHOTS, '03-review.png') });
  await page.click('#sheetBody .ph-row .ph-btn >> nth=1');
  await page.waitForSelector('#phMain:not([hidden])', { timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector('#phMain .dash-skeleton'));
  const saved = await fsList('phData');
  ok(saved.length === n, 'every set is saved (' + saved.length + ')');
  ok(saved.every((d) => d.f._by && d.f._by.stringValue === 's_owner' && d.f._up && d.f._up.timestampValue && d.f.json), 'each stamped with who and when');
  ok((await fsList('phLog')).length === 0, 'no earlier copies yet');
  ok(!/^\u2014$/.test(await textOf(page, '#phMain .nlo-kpi-value')) && /\$/.test(await textOf(page, '#phMain .nlo-kpi-value')), 'the dashboard shows the numbers: net production ' + (await textOf(page, '#phMain .nlo-kpi-value')));
  ok((await page.locator('#phMain .nlo-goal').count()) === 5, 'the five goals are drawn');
  ok(/Numbers saved/.test(await textOf(page, '#phStamp')), 'the top bar says when: ' + (await textOf(page, '#phStamp')));
  await page.screenshot({ path: path.join(SHOTS, '04-goals.png'), fullPage: true });

  console.log('\n— every tab, every period —');
  for (const tab of ['trends', 'money', 'growth', 'patients', 'schedule', 'profit', 'goals']) {
    await page.click('.nlo-tab[data-tab="' + tab + '"]');
    await page.waitForSelector('[data-panel="' + tab + '"]:not([hidden])');
    const panel = page.locator('[data-panel="' + tab + '"]');
    const charts = await panel.locator('.nlo-chart svg').count(), dashes = await panel.locator('.nlo-stat-value').evaluateAll((els) => els.filter((e) => e.textContent.trim() === '\u2014').length);
    const broke = await panel.evaluate((el) => /could not load/.test(el.textContent));
    ok(!broke && dashes === 0, tab + ': drawn (' + charts + ' charts, no empty figures)');
    await page.screenshot({ path: path.join(SHOTS, 'tab-' + tab + '.png'), fullPage: true });
  }
  ok(await page.locator('[data-missing="qb"]').isHidden() && await page.locator('[data-missing="ar"]').isHidden(), 'no "not loaded" notes when NLO A/R and QuickBooks numbers are in');
  for (const view of ['month', 'quarter', '12m', 'year']) {
    await page.click('.nlo-seg-btn[data-view="' + view + '"]');
    ok((await page.getAttribute('.nlo-seg-btn[data-view="' + view + '"]', 'aria-pressed')) === 'true' && !/^\u2014$/.test(await textOf(page, '#phMain .nlo-kpi-value')), view + ': ' + (await textOf(page, '#summary')).slice(0, 70).replace(/\s+/g, ' '));
  }
  await page.click('.nlo-seg-btn[data-view="month"]');
  const before = await page.inputValue('#month-select');
  await page.click('.nlo-step[data-step="-1"]');
  ok((await page.inputValue('#month-select')) !== before, 'stepping to an earlier month: ' + (await page.inputValue('#month-select')));
  await page.click('.nlo-tab[data-tab="trends"]');
  await page.selectOption('#measure-select', 'collections');
  ok((await page.locator('[data-panel="trends"] .nlo-chart svg').count()) === 1, 'Year over year, another measure picked');
  await page.click('.nlo-tab[data-tab="goals"]');
  await page.click('.nlo-seg-btn[data-view="year"]');

  console.log('\n— newer numbers —');
  const newer = JSON.parse(JSON.stringify(good)); newer.datasets = { pm: newer.datasets.pm, counts: newer.datasets.counts };
  newer.datasets.pm.rows[newer.datasets.pm.rows.length - 1].collections += 1234;
  const pmBefore = (await fsList('phData')).find((d) => d.id === 'pm').f.json.stringValue;
  await page.click('#phUpdate');
  await page.waitForSelector('#sheet:not([hidden])');
  ok((await page.locator('nlo-home').evaluate((el) => getComputedStyle(el).display)) === 'none', 'the NLO Apps button steps aside for the sheet');
  ok((await page.locator('#sheetBody .ph-set').count()) === Object.keys(good.datasets).length && (await page.locator('#sheetBody .ph-pill.ph-none').count()) === 0, 'Update numbers lists every set with its dates');
  await page.screenshot({ path: path.join(SHOTS, '05-update-numbers.png') });
  await page.setInputFiles('#sheetBody input[type=file]', { name: 'newer.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(newer)) });
  await page.waitForSelector('#sheetBody .ph-pill.ph-new');
  await page.waitForSelector('#toast', { state: 'hidden' });
  await page.click('#sheetBody .ph-row .ph-btn >> nth=1');
  await page.waitForSelector('#toast:not([hidden])').catch(async () => { console.log('   (no toast) ' + (await page.locator('#sheetBody').innerText()).slice(0, 400)); });
  ok(/Saved 1 set.*1 unchanged/.test(await textOf(page, '#toast')), 'only the set that changed is saved: ' + (await textOf(page, '#toast')));
  const log = await fsList('phLog');
  ok(log.length === 1 && log[0].id.startsWith('pm_') && log[0].f.json.stringValue === pmBefore && log[0].f.of.stringValue === 'pm', 'and the copy it replaced is kept');
  ok((await statusOf(docUrl('phData/pm'), { method: 'DELETE', headers: as(oTok) })) === 403, 'a saved set cannot be deleted, even by Dr. A');
  ok((await statusOf(docUrl('phLog/' + log[0].id), { method: 'DELETE', headers: as(oTok) })) === 403, 'nor an earlier copy');
  ok((await statusOf(docUrl('phLog/' + log[0].id) + '?updateMask.fieldPaths=n', { method: 'PATCH', headers: as(oTok), body: JSON.stringify({ fields: fv({ n: 1 }).mapValue.fields }) })) === 403, 'nor changed');
  ok((await statusOf(docUrl('phLog/' + log[0].id), { headers: as(sTok) })) === 403, 'and staff still cannot read any of it');

  console.log('\n— lock, and nothing kept —');
  await page.click('#phLock');
  await page.waitForSelector('#gateMsg:not([hidden])');
  ok(/Locked/.test(await textOf(page, '#gateMsg')) && await page.locator('#app').isHidden(), 'Lock goes back to the sign-in');
  ok(await page.evaluate(() => !dash.has('pm') && Object.keys(phDocs).length === 0 && PH.auth === null), 'with no numbers left in the page');
  ok((await page.inputValue('#phUser')) === 'dra' && (await page.inputValue('#phPw')) === '', 'the username is remembered, never the password');
  await page.reload();
  await page.waitForSelector('#gate:not([hidden])');
  ok(await page.locator('#app').isHidden(), 'a reload asks for the sign-in again');
  await signInAs(page, 'dra', OWNER_PW);
  await page.waitForSelector('#phMain:not([hidden])', { timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector('#phMain .dash-skeleton'));
  ok(/\$/.test(await textOf(page, '#phMain .nlo-kpi-value')), 'signing in again brings the numbers back from the database');

  console.log('\n— his login turned off while the page is open —');
  const members = await fsList('members'); const own = members.find((m) => m.f.role.stringValue === 'owner');
  await fsSet('members/' + own.id, { active: false, role: 'owner', staffId: 's_owner', name: 'Dr. Amir Akhavan' });
  await page.waitForSelector('#gateMsg:not([hidden])', { timeout: 20000 });
  ok(/access changed/.test(await textOf(page, '#gateMsg')), 'the page locks at once');
  await fsSet('members/' + own.id, { active: true, role: 'owner', staffId: 's_owner', name: 'Dr. Amir Akhavan' });
  const real = errs.filter((e) => !/status of 400/.test(e));   /* (the wrong password above: the sign-in's own refusal) */
  ok(real.length === 0 && errs.length === 1, 'no page errors, no blocked or outside requests' + (real.length ? ': ' + real.slice(0, 4).join(' | ') : ''));
  await ctx.close();

  console.log('\n— a phone, and inside another page —');
  ({ ctx, page, errs } = await newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }));
  await page.goto(SITE + '/nlo-practice-health.html');
  await signInAs(page, 'dra', OWNER_PW);
  await page.waitForSelector('#phMain:not([hidden])', { timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector('#phMain .dash-skeleton'));
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'on a phone nothing runs off the side');
  const homeBox = await page.locator('nlo-home').evaluate((el) => { const a = el.shadowRoot.querySelector('a').getBoundingClientRect(); return { r: a.right, b: a.bottom }; });
  const nameBox = await page.locator('.ph-top-name').evaluate((el) => el.getBoundingClientRect().left);
  ok(nameBox >= homeBox.r, 'and the top bar starts after the NLO Apps button');
  await page.screenshot({ path: path.join(SHOTS, '06-phone.png') });
  await page.setContent('<iframe id="f" src="' + SITE + '/nlo-practice-health.html" style="width:800px;height:600px"></iframe>');
  const frame = await (await page.waitForSelector('#f')).contentFrame();
  await page.waitForTimeout(1500);
  ok((await frame.locator('#gateForm').count()) === 0, 'opened inside another page, it shows nothing at all');
  await ctx.close();
} finally {
  await browser.close();
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
