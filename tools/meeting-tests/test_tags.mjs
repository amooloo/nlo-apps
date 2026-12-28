// Tags on agenda topics (Staff Meeting Hub 3.1, 27 Dec 2026): the real page on the NLO Cases system (Firestore emulator, the
// real rules), Dr. A on one computer and Gwen on another. A made-up office; nothing live. README.md.
// Amir: "a way to tag agenda topics by area, so related topics can be pulled together and discussed as a group".
// node test_tags.mjs   (emulators running, the repo served on 127.0.0.1:8766)
import fs from 'node:fs';
import * as E from './seed.mjs';
import { WIRE } from './wire.mjs';
const { chromium } = await import('playwright');

const BASE = process.env.MTG_BASE || 'http://127.0.0.1:8766/';
const HUB = BASE + 'staff-meeting.html';
const SDK = new URL('./node_modules/firebase/', import.meta.url).pathname;
const CHROME = process.env.CHROME || ['/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'].find(p => fs.existsSync(p));
let pass = 0, fail = 0; const fails = [];
function ok(c, what) { if (c) { pass++; console.log('  ok  ' + what); } else { fail++; fails.push(what); console.log('  FAIL ' + what); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
fs.mkdirSync(new URL('./shots/', import.meta.url), { recursive: true });
process.chdir(new URL('./', import.meta.url).pathname);

const browser = await chromium.launch(CHROME ? { executablePath: CHROME } : {});
const errors = [];
async function device(tag, opts = {}) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 900 } }, opts));
  await ctx.addInitScript(WIRE);
  await ctx.route('**/*', route => {
    const u = route.request().url();
    if (u.startsWith('http://127.0.0.1') || u.startsWith('http://localhost')) return route.continue();
    const m = /gstatic\.com\/firebasejs\/10\.12\.\d+\/(firebase-[a-z-]+\.js)/.exec(u);
    if (m) return route.fulfill({ path: SDK + m[1], contentType: 'text/javascript' });
    return route.abort();
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => { errors.push(tag + ': ' + String(e && e.stack || e)); console.log('  PAGEERROR', tag, String(e).slice(0, 300)); });
  page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::|Failed to load resource|ERR_BLOCKED|identitytoolkit|Could not reach Cloud Firestore backend|Permissions policy violation: unload/.test(m.text())) { errors.push(tag + ': ' + m.text()); console.log('  console.error', tag, m.text().slice(0, 300)); } });
  return { ctx, page };
}
async function google(p, email) {
  await p.evaluate(async email => {
    const cred = firebase.auth.GoogleAuthProvider.credential(JSON.stringify({ sub: 'g-' + email, email, email_verified: true, name: email.split('@')[0] }));
    await firebase.auth().signInWithCredential(cred);
  }, email);
}
const waitApp = (p, ms = 30000) => p.waitForFunction(() => !document.getElementById('app').hidden && document.getElementById('gate').hidden, null, { timeout: ms }).then(() => true, () => false);
async function fsSignIn(p, user, pw) {
  await p.waitForSelector('#ncForm', { timeout: 20000 });
  await p.fill('#ncUser', user); await p.fill('#ncPw', pw); await p.click('#ncGo');
  return waitApp(p);
}
const until = async (fn, ms = 10000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return v; await sleep(150); } };
/* a screenshot once the last toast has gone */
const shot = async (p, name, full) => { const gone = await p.waitForFunction(() => !document.getElementById('toast').className, null, { timeout: 8000 }).then(() => true, () => false); if (!gone) console.log('   (toast still up for ' + name + ': ' + await p.evaluate(() => document.getElementById('toast').className + ' / ' + document.visibilityState) + ')'); await sleep(500); await p.screenshot({ path: 'shots/' + name + '.png', fullPage: !!full }); };
const rec = async text => (await E.fsList('nlo-cases', 'mtgInbox')).find(d => d.data.text === text);
const tagsIn = async text => { const d = await rec(text); return d ? (d.data.tags || []) : null; };
/* what the agenda shows: [group heading, [topic text + its pills]] */
const agenda = p => p.evaluate(() => Array.from(document.querySelectorAll('#p-inbox .card .group')).filter(g => g.querySelector('.item .txt')).map(g => [(g.querySelector('.group-h .tg, .group-h .eyebrow') || {}).textContent || '', Array.from(g.querySelectorAll('.item')).map(i => i.querySelector('.txt').textContent + (i.querySelectorAll('.meta .tg').length ? ' [' + Array.from(i.querySelectorAll('.meta .tg'), x => x.textContent).join(', ') + ']' : ''))]));
const rowBtn = (p, text) => p.locator('#p-inbox .item', { hasText: text }).first().locator('[data-act="it-tags"]');
async function pickTags(p, ids, none) {
  await p.waitForSelector('#tgPick');
  const on = await p.evaluate(() => Array.from(document.querySelectorAll('#tgPick .dchip.sel'), b => b.dataset.tg));
  for (const id of on) if (!ids.includes(id)) await p.click('#tgPick [data-tg="' + id + '"]');
  for (const id of ids) if (!on.includes(id)) await p.click('#tgPick [data-tg="' + id + '"]');
  await p.click(none ? '#tgNone' : '#tgSave');
  await p.waitForFunction(() => !document.getElementById('sheet').classList.contains('open'));
}

console.log('0. a made-up office');
await E.loadRules(); await E.seedOffice(); await E.loadRtdbRules(); await E.seedHub();
const EDGE = ['merge duplicate responsible parties', 'fix the old contract dates', 'close out finished patients', 'tidy the referral list', 'check the recall list'].map(x => 'Clean Edge data: ' + x);

// ---------- 1. before the move (the old database): tags save there too ----------
console.log('1. on the old database');
{
  const O = await device('old'), po = O.page;
  await po.goto(HUB); await po.waitForSelector('#gate .gbtn:not([hidden])', { timeout: 20000 });
  await google(po, 'akhavan.ak@gmail.com'); ok(await waitApp(po), 'the Hub opens on the old database');
  await po.waitForFunction(() => Object.keys(S.inbox || {}).length >= 3, null, { timeout: 15000 }).catch(() => { });
  ok(await po.evaluate(() => SMH.version) === '3.1.0', 'Staff Meeting Hub 3.1.0');
  await rowBtn(po, 'Chart notes are piling up').click(); await pickTags(po, ['clinical', 'front_desk']);
  const v = await until(async () => { const x = await E.dbGet('nlo/staffMeeting/inbox/-Nq0aaaaaaaaaaaaaaa1'); return x && x.tags ? x : null; });
  ok(v && same(v.tags, ['front_desk', 'clinical']) && v.text === 'Chart notes are piling up on Thursdays' && v.cat === 'issue', 'a topic tagged in the Hub: its tags are saved as a short list, in the list’s order, nothing else changed');
  await po.fill('#capText', 'Statements are going out late'); await po.waitForFunction(() => /Financial/.test(document.getElementById('capTags').textContent));
  await po.click('[data-act="cap-add"]');
  const all = await until(async () => { const x = await E.dbGet('nlo/staffMeeting/inbox'); return Object.values(x || {}).find(i => i.text === 'Statements are going out late'); });
  ok(all && same(all.tags, ['financial']), 'a typed topic takes the tag its wording suggests');
  await rowBtn(po, 'Chart notes are piling up').click(); await pickTags(po, [], true);
  ok(await until(async () => { const x = await E.dbGet('nlo/staffMeeting/inbox/-Nq0aaaaaaaaaaaaaaa1'); return x && !('tags' in x); }), '“No tags” takes the list off the record');
  await O.ctx.close();
}

// ---------- 2. on the NLO Cases system (as the live Hub is since 31 Oct) ----------
console.log('2. on the NLO Cases system');
await E.seedHub();
{
  const now = Date.now(), H = E.hubData(now), st = { _up: new Date(), _by: 'amir' };
  for (const [id, v] of Object.entries(H.inbox)) await E.fsSet('nlo-cases', 'mtgInbox/' + id, Object.assign({}, v, st));
  let i = 0; for (const t of EDGE) await E.fsSet('nlo-cases', 'mtgInbox/-Oedge00000000000000' + (i++), Object.assign({ text: t, cat: 'action', auto: true, personId: 's_amir', name: 'Dr. Amir Akhavan', via: 'claude', status: 'open', star: false, parked: 0, createdAt: now - 3600000 + i }, st));
  for (const [id, v] of Object.entries(H.actionItems)) await E.fsSet('nlo-cases', 'mtgActions/' + id, Object.assign({}, v, st));
  for (const [id, v] of Object.entries(H.kpiDefs)) await E.fsSet('nlo-cases', 'mtgKpiDefs/' + id, Object.assign({}, v, st));
  for (const [id, v] of Object.entries(H.meetings)) { const m = Object.assign({}, v, st); delete m.transcript; await E.fsSet('nlo-cases', 'mtgMeetings/' + id, m); }
  await E.fsSet('nlo-cases', 'mtgState/current', Object.assign({ id: H.currentMeetingId }, st));
  await E.fsSet('nlo-cases', 'mtgState/config', Object.assign({ sources: { cadence: false, spend: false, out: false, newhires: false } }, st));
  await E.fsSet('nlo-cases', 'mtgMeta/moved', { on: true, at: new Date(), by: 'amir' });
}
const A = await device('drA'), pa = A.page;
await pa.goto(HUB);
ok(await fsSignIn(pa, E.OWNER.email, E.PW), 'Dr. A signs in with his NLO Cases login');
await pa.waitForFunction(() => Object.keys(S.inbox || {}).length >= 8 && S.loaded.config, null, { timeout: 20000 }).catch(() => { });
const B = await device('gwen'), pb = B.page;
await pb.goto(HUB);
ok(await fsSignIn(pb, 'gwen', E.PW), 'Gwen signs in on another computer');
await pb.waitForFunction(() => Object.keys(S.inbox || {}).length >= 8, null, { timeout: 20000 }).catch(() => { });

// nothing tagged yet: the agenda as before, with a quiet "+ Tag" on every topic and the view switch
ok(await pa.evaluate(() => !document.querySelector('#p-inbox .tgbar') && document.querySelectorAll('#p-inbox .item [data-act="it-tags"]').length === 7 && !document.querySelector('#p-inbox .item .meta .tg')), 'no topic has tags yet: no filter row, a “+ Tag” on each open topic');
ok(same((await agenda(pa)).map(g => g[0]), ['Issues & decisions', 'Requests & to-dos']), '…and the sections as always');
await shot(pa, 't01-agenda-before', true);

// First use: the five "Clean Edge data:" topics tagged Financial
for (const t of EDGE) { await rowBtn(pa, t).click(); await pickTags(pa, ['financial']); }
ok(await until(async () => (await Promise.all(EDGE.map(tagsIn))).every(x => same(x, ['financial']))), 'the five “Clean Edge data” topics are tagged Financial (saved under the real rules)');
{ const d = await rec(EDGE[0]); ok(d.data._by === 'amir' && d.data.via === 'claude' && d.data.cat === 'action' && d.data.status === 'open' && Object.keys(d.data).length === 13, '…only the tags were added to the record, stamped in his name'); }
ok(await until(() => pb.evaluate(() => document.querySelectorAll('#p-inbox .item .meta .tg').length === 5)), 'Gwen’s screen shows the tags within a moment');
// the sheet suggests a tag from the wording; a pick of two
await rowBtn(pa, 'We are out of medium gloves').click(); await pa.waitForSelector('#tgPick');
ok(/Clinical ✦/.test(await pa.textContent('#tgPick [data-tg="clinical"]')) && /suggested by the wording/.test(await pa.textContent('#sheet')), 'the tag picker marks the tag the wording suggests');
await shot(pa, 't02-tag-picker');
await pickTags(pa, ['clinical', 'lab']);
ok(await until(async () => same(await tagsIn('We are out of medium gloves'), ['clinical', 'lab'])), 'two tags on one topic');
// up to four
await rowBtn(pa, 'Chart notes are piling up').click(); await pa.waitForSelector('#tgPick');
for (const id of ['team', 'clinical', 'front_desk', 'scheduling', 'marketing']) await pa.click('#tgPick [data-tg="' + id + '"]');
ok(await pa.evaluate(() => document.querySelectorAll('#tgPick .dchip.sel').length === 4) && /Up to 4 tags/.test(await pa.textContent('#toast')), 'a fifth tag is refused: up to four');
await pa.click('#tgSave'); await pa.waitForFunction(() => !document.getElementById('sheet').classList.contains('open'));
ok(await until(async () => same(await tagsIn('Chart notes are piling up on Thursdays'), ['front_desk', 'scheduling', 'clinical', 'team'])), '…saved in the list’s order');
await rowBtn(pa, 'Chart notes are piling up').click(); await pickTags(pa, ['clinical']);
await until(async () => same(await tagsIn('Chart notes are piling up on Thursdays'), ['clinical']));

// Gwen tags too (any member may); the capture bar: suggested, picked, none
await rowBtn(pb, EDGE[4]).click(); await pickTags(pb, ['financial', 'scheduling']);
ok(await until(async () => same(await tagsIn(EDGE[4]), ['financial', 'scheduling'])) && (await rec(EDGE[4])).data._by === 'gwen', 'Gwen adds a tag from her screen, in her name');
await pb.fill('#capText', 'Phones are not being answered at lunch');
ok(await until(() => pb.evaluate(() => /Auto:\s*Front desk/.test(document.getElementById('capTags').textContent))), 'the bar suggests a tag as she types (“Auto: Front desk”)');
await pb.click('[data-act="cap-add"]');
ok(await until(async () => same(await tagsIn('Phones are not being answered at lunch'), ['front_desk'])), '…and the topic is saved with it');
ok(await pb.evaluate(() => /＋ Tag/.test(document.getElementById('capTags').textContent)), '…the bar is clear again');
await pb.fill('#capText', 'Why are we doing this?'); await pb.click('#capTags'); await pickTags(pb, ['team', 'marketing']);
ok(await until(() => pb.evaluate(() => /Marketing/.test(document.getElementById('capTags').textContent) && !/Auto/.test(document.getElementById('capTags').textContent))), 'her own pick replaces the suggestion');
await pb.click('[data-act="cap-add"]');
ok(await until(async () => same(await tagsIn('Why are we doing this?'), ['marketing', 'team'])), '…and is what gets saved');
await pb.fill('#capText', 'Instagram contest for March'); await pb.waitForFunction(() => /Marketing/.test(document.getElementById('capTags').textContent)); await pb.click('#capTags'); await pickTags(pb, [], true);
await pb.click('[data-act="cap-add"]');
ok(await until(async () => { const d = await rec('Instagram contest for March'); return d && !('tags' in d.data); }), '“No tags” on a suggested topic: saved without any');

// the filter and the two views
await pa.waitForFunction(() => document.querySelectorAll('#p-inbox .tgbar .fchip').length >= 6, null, { timeout: 10000 }).catch(() => { });
const chips = () => pa.evaluate(() => Array.from(document.querySelectorAll('#p-inbox .tgbar .fchip'), b => b.textContent.replace(/\s+/g, ' ').trim()));
{ const want = ['All 10', 'Financial 5', 'Front desk 1', 'Scheduling 1', 'Clinical 2', 'Lab 1', 'Marketing 1', 'Team 1', 'No tag 1']; const got = await until(async () => same(await chips(), want)); if (!got) console.log('   chips:', JSON.stringify(await chips())); ok(got, 'the filter row: each tag in use with its count, and “No tag”'); }
await shot(pa, 't03-agenda-by-section', true);
await pa.click('#p-inbox .tgbar [data-k="financial"]');
ok(await until(async () => (await agenda(pa)).flatMap(g => g[1]).length === 5 && /showing 5/.test(await pa.textContent('#p-inbox .card-h'))), 'filter on Financial: the five topics, pulled together');
await pa.click('#p-inbox .tgbar [data-k="_none"]');
ok(await until(async () => same((await agenda(pa)).flatMap(g => g[1]), ['Instagram contest for March'])), 'filter on “No tag”');
await pa.click('#p-inbox .tgbar [data-k=""]');
await pa.click('#p-inbox [data-act="ib-view"][data-v="tag"]');
const want = ['Financial 5', 'Front desk 1', 'Clinical 2', 'Marketing 1', 'No tag 1'];
ok(await until(async () => same((await agenda(pa)).map(g => g[0] + ' ' + g[1].length), want)), 'By tag: every topic once, under its first tag, in the list’s order; untagged last');
const byTag = await agenda(pa), clin = (byTag.find(g => g[0] === 'Clinical') || [0, ['']])[1][0];
ok(clin.startsWith('We are out of medium gloves') && /\[Clinical, Lab\]/.test(clin), '…priority first inside a tag, all its pills shown');
ok(await pa.evaluate(() => localStorage.getItem('nloMtgView')) === 'tag' && await pb.evaluate(() => inboxView()) === 'section', 'the view is this computer’s own choice');
await shot(pa, 't04-agenda-by-tag', true);
await pa.click('#p-inbox .tgbar [data-k="clinical"]');
ok(await until(async () => same((await agenda(pa)).map(g => g[0] + ' ' + g[1].length), ['Clinical 2'])), 'By tag with a filter: one group');
await pa.click('#p-inbox .tgbar [data-k=""]'); await until(async () => (await agenda(pa)).length === 5);
// the printed agenda follows the view
const md = await pa.evaluate(() => agendaMarkdown());
ok(/## \d\. Financial\n- Clean Edge data: merge/.test(md) && /## \d\. Clinical\n- ★ We are out of medium gloves \[Lab\]/.test(md) && /## \d\. No tag\n- Instagram/.test(md) && !/Requests & to-dos/.test(md), 'the printed agenda by tag: a heading per tag, a topic’s other tags beside it');
const md2 = await pb.evaluate(() => agendaMarkdown());
ok(/Requests & to-dos/.test(md2) && /- Clean Edge data: check the recall list \[Financial, Scheduling\]/.test(md2), 'the printed agenda by section: as before, with each topic’s tags beside it');

// ---------- 3. Settings → Tags (Dr. A only) ----------
console.log('3. the tag list');
await pb.evaluate(() => settingsSheet());
ok(await pb.evaluate(() => !document.getElementById('tgRows') && !document.getElementById('tAdd') && /Dr\. A keeps the list/.test(document.getElementById('sheet').textContent) && document.querySelectorAll('#sheet .tgs .tg').length === 8), 'Gwen sees the eight tags in Settings but can’t change the list');
// a staff change to another setting leaves the tag list alone (written later)
await pa.evaluate(() => settingsSheet());
ok(await pa.evaluate(() => document.querySelectorAll('#tgRows .tgrow').length === 8), 'Dr. A’s Settings: the eight starting tags, each with a name, its words, a color and Retire');
await shot(pa, 't05-settings-tags');
await pa.fill('#tgRows [data-tname="financial"]', 'Money'); await pa.press('#tgRows [data-tname="financial"]', 'Tab');
const cfg = async () => (await E.fsGet('nlo-cases', 'mtgState/config')) || {};
ok(await until(async () => ((await cfg()).tags || {}).financial && (await cfg()).tags.financial.name === 'Money'), 'rename: saved in the Hub’s settings record');
{ const c = await cfg(); ok(Object.keys(c.tags).length === 8 && same(Object.keys(c.tags).sort((a, b) => c.tags[a].order - c.tags[b].order), ['financial', 'front_desk', 'scheduling', 'new_patients', 'clinical', 'lab', 'marketing', 'team']) && c.sources && c.sources.cadence === false && c._by === 'amir', '…the whole list in his order, the other settings untouched'); }
ok(await until(() => pb.evaluate(() => Array.from(document.querySelectorAll('#p-inbox .item .meta .tg'), x => x.textContent).filter(x => x === 'Money').length === 5)), 'the new name shows on every topic that has the tag, on Gwen’s screen too');
ok(same(await tagsIn(EDGE[0]), ['financial']), '…the topics themselves are not rewritten');
// a name already taken, an empty name
await pa.fill('#tgRows [data-tname="lab"]', 'money'); await pa.press('#tgRows [data-tname="lab"]', 'Tab');
ok(await pa.inputValue('#tgRows [data-tname="lab"]') === 'Lab' && /already a tag/.test(await pa.textContent('#toast')), 'a name another tag has is refused');
await pa.fill('#tgRows [data-tname="lab"]', '  '); await pa.press('#tgRows [data-tname="lab"]', 'Tab');
ok(await pa.inputValue('#tgRows [data-tname="lab"]') === 'Lab', 'an empty name is refused');
// a new tag with its own words; a color; retire
await pa.fill('#tNew', 'Insurance'); await pa.click('#tAdd');
await pa.waitForSelector('#tgRows [data-tname="insurance"]', { timeout: 10000 });
await pa.fill('#tgRows [data-twords="insurance"]', 'eob,claims ,  delta dental'); await pa.press('#tgRows [data-twords="insurance"]', 'Tab');
ok(await until(async () => { const t = ((await cfg()).tags || {}).insurance; return t && t.words === 'eob, claims, delta dental' && t.order === 8; }), 'a new tag “Insurance”, with words that suggest it');
const c0 = (await cfg()).tags.team.c; await pa.click('#tgRows [data-tcol="team"]');
ok(await until(async () => (await cfg()).tags.team.c === (c0 + 1) % 8), 'a tap on the swatch changes a tag’s color');
await pa.click('#tgRows [data-tret="lab"]');
ok(await until(async () => (await cfg()).tags.lab.retired === true) && /Bring back/.test(await pa.textContent('#tgRows [data-tret="lab"]')), 'Retire: marked in the list');
await pa.evaluate(() => closeSheet());
ok(await until(() => pb.evaluate(() => !!document.querySelector('#p-inbox .item .meta .tg.off'))) && same(await tagsIn('We are out of medium gloves'), ['clinical', 'lab']), 'a retired tag stays on the topic that has it (struck through)');
await pb.evaluate(() => closeSheet()); await rowBtn(pb, EDGE[1]).click(); await pb.waitForSelector('#tgPick');
ok(await pb.evaluate(() => !document.querySelector('#tgPick [data-tg="lab"]') && !!document.querySelector('#tgPick [data-tg="insurance"]') && /Money/.test(document.querySelector('#tgPick [data-tg="financial"]').textContent)), '…but can’t be picked any more; the new tag and the new name are in the picker');
await pickTags(pb, ['financial', 'insurance']);
ok(await until(async () => same(await tagsIn(EDGE[1]), ['financial', 'insurance'])), 'Gwen uses the new tag');
await rowBtn(pb, 'We are out of medium gloves').click(); await pb.waitForSelector('#tgPick');
ok(await pb.evaluate(() => !!document.querySelector('#tgPick [data-tg="lab"].sel')), 'on the topic that has the retired tag it is still shown, so it can come off');
await pb.click('#tgSave'); await pb.waitForFunction(() => !document.getElementById('sheet').classList.contains('open'));
await pb.fill('#capText', 'EOBs are piling up');
ok(await until(() => pb.evaluate(() => /Auto:\s*Insurance/.test(document.getElementById('capTags').textContent))), 'his words suggest his tag (“EOBs” → Insurance)');
await pb.fill('#capText', 'Statements are going out late');
ok(await until(() => pb.evaluate(() => /＋ Tag/.test(document.getElementById('capTags').textContent))), 'a renamed starting tag no longer follows the old built-in words');
await pb.fill('#capText', '');
// Gwen changes another setting: the tag list stays
await pb.evaluate(() => db.ref(P('config', 'sources', 'out')).set(true));
ok(await until(async () => (await cfg()).sources.out === true) && Object.keys((await cfg()).tags).length === 9, 'another setting changed from Gwen’s screen leaves the tag list as it is');
await pa.evaluate(() => db.ref(P('config', 'sources', 'out')).set(false));

// ---------- 4. the meeting, run by tag ----------
console.log('4. the meeting by tag');
await pa.click('#tabs [data-tab="run"]'); await pa.waitForSelector('#runStart');
ok(await pa.evaluate(() => !!document.querySelector('#p-run .vseg .on[data-v="tag"]') && /Tag by tag/.test(document.getElementById('p-run').textContent)), 'Run: “Go through the topics” shows By tag (this computer’s choice)');
ok(/5 Money/.test(await pa.textContent('#p-run .glance')) && /2 Clinical/.test(await pa.textContent('#p-run .glance')), '…and the glance counts by tag');
await shot(pa, 't06-run-start', true);
await pa.click('#runStart');
await pa.waitForSelector('#stage', { timeout: 30000 });
const mid = await pa.evaluate(() => S.meetingId);
const run = await until(async () => { const m = await E.fsGet('nlo-cases', 'mtgMeetings/' + mid); return m && m.run && m.run.live ? m.run : null; }, 15000);
const ids = {}; for (const d of await E.fsList('nlo-cases', 'mtgInbox')) ids[d.id] = d.data.text;
const order = run.queue.filter(k => k.startsWith('i:')).map(k => ids[k.slice(2)]);
ok(run.order === 'tag', 'the meeting’s record says it runs by tag');
ok(same(order.slice(0, 5).map(x => x.slice(0, 16)), Array(5).fill('Clean Edge data:')) && order[5] === 'Phones are not being answered at lunch' && same(order.slice(6, 8), ['We are out of medium gloves', 'Chart notes are piling up on Thursdays']) && same(order.slice(8), ['Why are we doing this?', 'Instagram contest for March']), 'the order: the Money topics back to back, then Front desk, Clinical, Marketing, the untagged one last');
ok(same(run.queue.slice(0, 2).map(k => k[0]), ['r', 'r']) && run.queue[run.queue.length - 1] === 'wrap', '…after last time’s to-dos, before the wrap-up');
await pa.evaluate(k => goRun(k), run.queue.find(k => k.startsWith('i:')));
ok(await until(() => pa.evaluate(() => /^Money · 1 of 5$/.test(document.querySelector('#stage .sec').textContent))), 'the stage heads a topic with its tag and where it is in the group (“Money · 1 of 5”)');
ok(await pa.evaluate(() => /Requests & to-dos/.test(document.querySelector('#stage .smeta').textContent)), '…with its section beside it');
await shot(pa, 't07-run-stage');
await pb.click('#tabs [data-tab="run"]');
ok(await until(() => pb.evaluate(() => { const s = document.querySelector('#stage .sec'); return !!s && /^Money · 1 of 5$/.test(s.textContent); })), 'Gwen’s screen follows the same order (her own view is By section)');
await pa.evaluate(k => goRun(k), run.queue.find(k => ids[k.slice(2)] === EDGE[4]));
ok(await until(() => pa.evaluate(() => /Money · 5 of 5/.test(document.querySelector('#stage .sec').textContent) && Array.from(document.querySelectorAll('#stage .smeta .tg'), x => x.textContent).join() === 'Scheduling')), 'a topic with two tags runs under the first, the other shown as a pill');
await pa.click('[data-act="run-overview"]'); await pa.waitForSelector('#sheet [data-go]');
ok(same(await pa.evaluate(() => Array.from(document.querySelectorAll('#sheet .sheet-card > .eyebrow'), e => e.textContent)), ['Last time’s to-dos', 'Money', 'Front desk', 'Clinical', 'Marketing', 'No tag', 'Wrap-up']), '“All items” lists the meeting under the same tag headings');
await pa.evaluate(() => closeSheet());
// handled as always: decided, covered; a topic added mid-meeting joins the end
await pa.keyboard.press('c');
ok(await until(async () => { const d = await rec(EDGE[4]); return d && d.data.status === 'closed' && same(d.data.tags, ['financial', 'scheduling']); }), 'Covered works as before, and the closed topic keeps its tags');
await pb.click('#tabs [data-tab="inbox"]'); await pb.fill('#capText', 'One more thing about the lobby'); await pb.click('[data-act="cap-add"]');
ok(await until(() => pa.evaluate(() => { const q = runQueue(); return q[q.length - 2] && (S.inbox[q[q.length - 2].slice(2)] || {}).text === 'One more thing about the lobby'; })), 'a topic added during the meeting joins the end of the list');
const next = await pa.evaluate(() => nextMeetingDefault());
await pa.evaluate(n => endMeeting(n), next);
ok(await until(async () => { const m = await E.fsGet('nlo-cases', 'mtgMeetings/' + mid); return m && m.meta.status === 'done' && m.minutes && /Staff meeting/.test(m.minutes.text); }, 15000), 'End: the minutes are written as before');
await pa.evaluate(() => closeSheet());
await pa.click('#tabs [data-tab="inbox"]');
ok(await until(() => pa.evaluate(() => { const c = document.querySelector('#p-inbox [data-act="ib-show"][data-k="closed"]'); return !!c; })), 'the next meeting’s agenda opens, the unreached topics still tagged');
await pa.click('#p-inbox [data-act="ib-show"][data-k="closed"]');
ok(await until(() => pa.evaluate(() => Array.from(document.querySelectorAll('#p-inbox .item.closed')).some(i => /check the recall list/.test(i.textContent) && /Money/.test(i.querySelector('.meta').textContent)))), 'a closed topic shows its tags under “Resolved & closed”');
// a meeting started from a computer on By section runs by section, as always
ok(await pb.evaluate(() => { const q = buildQueue({}, inboxView()).filter(k => k.startsWith('i:')).map(k => catOf(S.inbox[k.slice(2)])); return inboxView() === 'section' && q.join() === q.slice().sort((a, b) => ['kpi', 'issue', 'action', 'suggestion', 'update', 'kudos'].indexOf(a) - ['kpi', 'issue', 'action', 'suggestion', 'update', 'kudos'].indexOf(b)).join(); }), 'By section: the order a meeting has always run in');

// taking every tag off a topic takes the list off its record (on the NLO Cases system too)
await rowBtn(pa, 'Phones are not being answered at lunch').click(); await pickTags(pa, [], true);
ok(await until(async () => { const d = await rec('Phones are not being answered at lunch'); return d && !('tags' in d.data) && d.data.text && d.data._by === 'amir'; }), '“No tags” on a tagged topic: the list comes off the record, the rest stays');

// ---------- 5. a phone ----------
console.log('5. a phone');
{
  const P1 = await device('phone', { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true }), pp = P1.page;
  await pp.goto(HUB); ok(await fsSignIn(pp, 'gwen', E.PW), 'Gwen on a phone');
  await pp.waitForFunction(() => document.querySelectorAll('#p-inbox .item').length >= 5, null, { timeout: 20000 }).catch(() => { });
  ok(await pp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'the agenda with tags fits a 390 px phone (no sideways scroll)');
  await shot(pp, 't08-phone', true);
  await pp.locator('#p-inbox .item [data-act="it-tags"]').first().click(); await pp.waitForSelector('#tgPick');
  ok(await pp.evaluate(() => { const r = document.querySelector('.sheet-card').getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth + 1 && document.querySelector('#tgSave').getBoundingClientRect().bottom <= window.innerHeight + 1; }), 'the tag picker fits the phone, Save in reach');
  await shot(pp, 't09-phone-picker');
  await P1.ctx.close();
}

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) { console.log('FAILED:\n - ' + fails.join('\n - ')); process.exit(1); }
