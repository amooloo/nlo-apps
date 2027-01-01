// Core values, tags and the presentation view on agenda topics (Staff Meeting Hub 3.1 and 3.2, 27 Dec 2026): the real page on the NLO Cases system (Firestore emulator, the
// real rules), Dr. A on one computer and Gwen on another. A made-up office; nothing live. README.md.
// Amir: "a way to tag agenda topics by area, so related topics can be pulled together and discussed as a group"; then: "the
// four core values are the bigger buckets, the small ones are more functional buckets, so I want both", "everything we do is
// guided by them", and "turn this into a presentation mode so it can be shown to the group".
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
const agenda = p => p.evaluate(() => Array.from(document.querySelectorAll('#p-inbox .card .group')).filter(g => g.querySelector('.item .txt') && !g.querySelector('.item.closed')).map(g => [(g.querySelector('.group-h .cv, .group-h .tg, .group-h .eyebrow') || {}).textContent || '', Array.from(g.querySelectorAll('.item')).map(i => i.querySelector('.txt').textContent + (i.querySelectorAll('.meta .tg').length ? ' [' + Array.from(i.querySelectorAll('.meta .tg'), x => x.textContent).join(', ') + ']' : ''))]));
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
  ok(await po.evaluate(() => SMH.version) === '3.3.0', 'Staff Meeting Hub 3.3.0');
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
ok(same((await agenda(pa)).map(g => g[0] + ' ' + g[1].length), ['No core value yet 7']) && await pa.evaluate(() => inboxView()) === 'value', 'a computer that never chose opens By core value: nothing is under one yet');
await pa.click('#p-inbox [data-act="ib-view"][data-v="section"]'); await pb.click('#p-inbox [data-act="ib-view"][data-v="section"]');
ok(await until(async () => same((await agenda(pa)).map(g => g[0]), ['Issues & decisions', 'Requests & to-dos'])), 'By section: the sections as always');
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
ok(await until(() => pb.evaluate(() => /Auto:.*Front desk/.test(document.getElementById('capTags').textContent))), 'the bar suggests a tag as she types (“Auto: Front desk”)');
await pb.click('[data-act="cap-add"]');
ok(await until(async () => same(await tagsIn('Phones are not being answered at lunch'), ['front_desk'])), '…and the topic is saved with it');
ok(await until(() => pb.evaluate(() => /＋ Core value · tag/.test(document.getElementById('capTags').textContent))), '…the bar is clear again');
await pb.fill('#capText', 'Why are we doing this?'); await pb.click('#capTags'); await pickTags(pb, ['team', 'marketing']);
ok(await until(() => pb.evaluate(() => /Marketing/.test(document.getElementById('capTags').textContent) && !/Auto/.test(document.getElementById('capTags').textContent))), 'her own pick replaces the suggestion');
await pb.click('[data-act="cap-add"]');
ok(await until(async () => same(await tagsIn('Why are we doing this?'), ['marketing', 'team'])), '…and is what gets saved');
await pb.fill('#capText', 'Instagram contest for March'); await pb.waitForFunction(() => /Marketing/.test(document.getElementById('capTags').textContent)); await pb.click('#capTags'); await pickTags(pb, [], true);
await pb.click('[data-act="cap-add"]');
ok(await until(async () => { const d = await rec('Instagram contest for March'); return d && !('tags' in d.data); }), '“No tags” on a suggested topic: saved without any');

// the filter and the two views
await pa.waitForFunction(() => document.querySelectorAll('#tgBar .fchip').length >= 6, null, { timeout: 10000 }).catch(() => { });
const chips = () => pa.evaluate(() => Array.from(document.querySelectorAll('#tgBar .fchip'), b => b.textContent.replace(/\s+/g, ' ').trim()));
{ const want = ['All 10', 'Financial 5', 'Front desk 1', 'Scheduling 1', 'Clinical 2', 'Lab 1', 'Marketing 1', 'Team 1', 'No tag 1']; const got = await until(async () => same(await chips(), want)); if (!got) console.log('   chips:', JSON.stringify(await chips())); ok(got, 'the filter row: each tag in use with its count, and “No tag”'); }
await shot(pa, 't03-agenda-by-section', true);
await pa.click('#tgBar [data-k="financial"]');
ok(await until(async () => (await agenda(pa)).flatMap(g => g[1]).length === 5 && /showing 5/.test(await pa.textContent('#p-inbox .card-h'))), 'filter on Financial: the five topics, pulled together');
await pa.click('#tgBar [data-k="_none"]');
ok(await until(async () => same((await agenda(pa)).flatMap(g => g[1]), ['Instagram contest for March'])), 'filter on “No tag”');
await pa.click('#tgBar [data-k=""]');
await pa.click('#p-inbox [data-act="ib-view"][data-v="tag"]');
const want = ['Financial 5', 'Front desk 1', 'Clinical 2', 'Marketing 1', 'No tag 1'];
ok(await until(async () => same((await agenda(pa)).map(g => g[0] + ' ' + g[1].length), want)), 'By tag: every topic once, under its first tag, in the list’s order; untagged last');
const byTag = await agenda(pa), clin = (byTag.find(g => g[0] === 'Clinical') || [0, ['']])[1][0];
ok(clin.startsWith('We are out of medium gloves') && /\[Clinical, Lab\]/.test(clin), '…priority first inside a tag, all its pills shown');
ok(await pa.evaluate(() => localStorage.getItem('nloMtgView')) === 'tag' && await pb.evaluate(() => inboxView()) === 'section', 'the view is this computer’s own choice');
await shot(pa, 't04-agenda-by-tag', true);
await pa.click('#tgBar [data-k="clinical"]');
ok(await until(async () => same((await agenda(pa)).map(g => g[0] + ' ' + g[1].length), ['Clinical 2'])), 'By tag with a filter: one group');
await pa.click('#tgBar [data-k=""]'); await until(async () => (await agenda(pa)).length === 5);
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
ok(await until(() => pb.evaluate(() => /Auto:.*Insurance/.test(document.getElementById('capTags').textContent))), 'his words suggest his tag (“EOBs” → Insurance)');
await pb.fill('#capText', 'Statements are going out late');
ok(await until(() => pb.evaluate(() => /＋ Core value · tag/.test(document.getElementById('capTags').textContent))), 'a renamed starting tag no longer follows the old built-in words');
await pb.fill('#capText', '');
// Gwen changes another setting: the tag list stays
await pb.evaluate(() => db.ref(P('config', 'sources', 'out')).set(true));
ok(await until(async () => (await cfg()).sources.out === true) && Object.keys((await cfg()).tags).length === 9, 'another setting changed from Gwen’s screen leaves the tag list as it is');
await pa.evaluate(() => db.ref(P('config', 'sources', 'out')).set(false));

// ---------- 4. the meeting, run by tag ----------
console.log('4. the meeting by tag');
await pa.click('#tabs [data-tab="run"]'); await pa.waitForSelector('#runStart');
ok(await until(() => pa.evaluate(() => !!document.querySelector('#p-run .vseg .on[data-v="tag"]') && /Tag by tag/.test(document.getElementById('p-run').textContent))), 'Run: “Go through the topics” shows By tag (this computer’s choice)');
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
ok(await pb.evaluate(() => { const q = buildQueue({}, inboxView()).filter(k => k.startsWith('i:')).map(k => catOf(S.inbox[k.slice(2)])); return inboxView() === 'section' && q.join() === q.slice().sort((a, b) => ['kpi', 'issue', 'action', 'suggestion', 'update', 'kudos'].indexOf(a) - ['kpi', 'issue', 'action', 'suggestion', 'update', 'kudos'].indexOf(b)).join(); }), 'By section: the order a meeting ran in before');

// taking every tag off a topic takes the list off its record (on the NLO Cases system too)
await rowBtn(pa, 'Phones are not being answered at lunch').click(); await pickTags(pa, [], true);
ok(await until(async () => { const d = await rec('Phones are not being answered at lunch'); return d && !('tags' in d.data) && d.data.text && d.data._by === 'amir'; }), '“No tags” on a tagged topic: the list comes off the record, the rest stays');


// ---------- 6. core values: the big buckets ----------
console.log('6. core values');
const valueIn = async text => { const d = await rec(text); return d ? (d.data.value || '') : null; };
async function pickValue(p, id) { await p.waitForSelector('#cvPick'); if (id) { if (!(await p.evaluate(v => !!document.querySelector('#cvPick [data-cv="' + v + '"].sel'), id))) await p.click('#cvPick [data-cv="' + id + '"]'); } else { const on = await p.evaluate(() => (document.querySelector('#cvPick .dchip.sel') || { dataset: {} }).dataset.cv || ''); if (on) await p.click('#cvPick [data-cv="' + on + '"]'); } await p.click('#tgSave'); await p.waitForFunction(() => !document.getElementById('sheet').classList.contains('open')); }
ok(await valueIn('One more thing about the lobby') === 'hospitality', 'a topic typed in the bar takes the core value its wording suggests (“the lobby” → Great Hospitality)');
ok(await pa.evaluate(() => Array.from(document.querySelectorAll('#p-inbox .item [data-act="it-tags"]'), b => b.textContent).filter(x => x === '＋ Core value').length >= 5), 'every topic without a core value asks for one (“＋ Core value”)');
await rowBtn(pa, EDGE[0]).click(); await pa.waitForSelector('#cvPick');
ok(await pa.evaluate(() => document.querySelectorAll('#cvPick .dchip').length === 4 && Array.from(document.querySelectorAll('#cvPick .dchip'), b => b.textContent.replace(' ✦', '')).join('|') === 'Great Finish|Great Hospitality|Great Accountability|Great Communication' && !!document.querySelector('#tgPick [data-tg="financial"].sel')), 'the picker: the four core values on top (one), the tags under them');
await shot(pa, 't10-picker-core-value');
await pickValue(pa, 'accountability');
ok(await until(async () => await valueIn(EDGE[0]) === 'accountability') && same(await tagsIn(EDGE[0]), ['financial']), 'a topic put under Great Accountability: only its core value is added, its tag stays');
for (const t of [EDGE[1], EDGE[2], EDGE[3]]) { await rowBtn(pa, t).click(); await pickValue(pa, 'accountability'); }
await rowBtn(pa, 'Chart notes are piling up').click(); await pickValue(pa, 'finish');
await rowBtn(pb, 'We are out of medium gloves').click(); await pickValue(pb, 'finish');
ok(await until(async () => await valueIn(EDGE[3]) === 'accountability' && await valueIn('We are out of medium gloves') === 'finish') && (await rec('We are out of medium gloves')).data._by === 'gwen', 'Gwen sets a core value from her screen too');
await rowBtn(pa, 'Chart notes are piling up').click(); await pa.waitForSelector('#cvPick'); await pa.click('#cvPick [data-cv="communication"]');
ok(await pa.evaluate(() => document.querySelectorAll('#cvPick .dchip.sel').length === 1), 'one core value at a time: picking another replaces it');
await pa.click('#tgSave'); await pa.waitForFunction(() => !document.getElementById('sheet').classList.contains('open'));
ok(await until(async () => await valueIn('Chart notes are piling up on Thursdays') === 'communication'), '…saved');
await pb.fill('#capText', 'Morning huddle keeps starting late');
ok(await until(() => pb.evaluate(() => /Auto:\s*Great Communication/.test(document.getElementById('capTags').textContent))), 'the bar suggests the core value as she types (“Auto: Great Communication”)');
await pb.click('#capTags'); await pb.waitForSelector('#cvPick'); await pb.click('#cvPick [data-cv="accountability"]'); await pb.click('#tgSave'); await pb.waitForFunction(() => !document.getElementById('sheet').classList.contains('open'));
await pb.click('[data-act="cap-add"]');
ok(await until(async () => await valueIn('Morning huddle keeps starting late') === 'accountability'), 'her own pick wins over the suggestion');
// the filter row and the By core value view: the big buckets, the tags inside them
const vchips = () => pa.evaluate(() => Array.from(document.querySelectorAll('#cvBar .fchip'), b => b.textContent.replace(/\s+/g, ' ').trim()));
{ const want = ['All 11', 'Great Finish 1', 'Great Hospitality 1', 'Great Accountability 5', 'Great Communication 1', 'None yet 3']; const got = await until(async () => same(await vchips(), want)); if (!got) console.log('   vchips:', JSON.stringify(await vchips())); ok(got, 'the core value filter row, in the four’s order, with counts and “None yet”'); }
await pa.click('#cvBar [data-k="accountability"]');
ok(await until(async () => (await agenda(pa)).flatMap(g => g[1]).length === 5 && /showing 5/.test(await pa.textContent('#p-inbox .card-h'))), 'filter on Great Accountability');
await pa.click('#cvBar [data-k=""]');
await pa.click('#p-inbox [data-act="ib-view"][data-v="value"]');
{ const want = ['Great Finish 1', 'Great Hospitality 1', 'Great Accountability 5', 'Great Communication 1', 'No core value yet 3']; const got = await until(async () => same((await agenda(pa)).map(g => g[0] + ' ' + g[1].length), want)); if (!got) console.log('   groups:', JSON.stringify((await agenda(pa)).map(g => g[0] + ' ' + g[1].length))); ok(got, 'By core value: the four big buckets in order, then the topics not under one yet'); }
{ const subs = await pa.evaluate(() => { const g = Array.from(document.querySelectorAll('#p-inbox .card .group')).find(x => /Great Accountability/.test(x.querySelector('.group-h').textContent)); return g ? Array.from(g.querySelectorAll('.sub-h'), x => x.textContent.replace(/\s+/g, ' ').trim()).join('|') : ''; }); if (subs !== 'Money4|Team1') console.log('   subs:', subs); ok(subs === 'Money4|Team1', '…and inside a core value its topics are grouped by tag'); }
await shot(pa, 't11-agenda-by-core-value', true);
const md3 = await pa.evaluate(() => agendaMarkdown());
ok(/## \d\. Great Finish\n- ★ We are out of medium gloves \[Clinical, Lab\]/.test(md3) && /## \d\. Great Accountability\n- Clean Edge data: merge duplicate responsible parties \[Money\]/.test(md3) && /## \d\. No core value yet\n/.test(md3), 'the printed agenda by core value: a heading per value, each topic’s tags beside it');
ok(/\[Great Accountability · Money\]/.test(await pb.evaluate(() => agendaMarkdown())), 'the printed agenda by section names each topic’s core value and tags');
// Settings: the four are fixed; Dr. A can reword one and give it words
await pb.evaluate(() => settingsSheet());
ok(await pb.evaluate(() => !document.getElementById('cvRows') && document.querySelectorAll('#sheet .tgs .cv').length === 4), 'Gwen sees the four core values in Settings, not editable');
await pb.evaluate(() => closeSheet());
await pa.evaluate(() => settingsSheet());
ok(await pa.evaluate(() => document.querySelectorAll('#cvRows .tgrow').length === 4 && !document.querySelector('#cvRows [data-tret]')), 'Dr. A’s Settings: the four core values, each with a name and its words (none can be removed)');
await shot(pa, 't12-settings-core-values');
await pa.fill('#cvRows [data-vwords="hospitality"]', 'parking, snacks'); await pa.press('#cvRows [data-vwords="hospitality"]', 'Tab');
ok(await until(async () => ((await cfg()).values || {}).hospitality && (await cfg()).values.hospitality.words === 'parking, snacks') && Object.keys((await cfg()).values).length === 1 && Object.keys((await cfg()).tags).length === 9, 'his words for a core value are saved; the tag list and the rest stay');
await pa.fill('#cvRows [data-vname="finish"]', 'great accountability'); await pa.press('#cvRows [data-vname="finish"]', 'Tab');
ok(await pa.inputValue('#cvRows [data-vname="finish"]') === 'Great Finish', 'a name another core value has is refused');
await pa.evaluate(() => closeSheet());
await pb.fill('#capText', 'Parking is tight on Mondays');
ok(await until(() => pb.evaluate(() => /Auto:\s*Great Hospitality/.test(document.getElementById('capTags').textContent))), 'his words suggest the value (“parking” → Great Hospitality)');
await pb.fill('#capText', '');
// taking the core value off again
await rowBtn(pa, EDGE[3]).click(); await pickValue(pa, '');
ok(await until(async () => { const d = await rec(EDGE[3]); return d && !('value' in d.data) && same(d.data.tags, ['financial']); }), 'a core value taken off: the field comes off the record, the tag stays');
await rowBtn(pa, EDGE[3]).click(); await pickValue(pa, 'accountability'); await until(async () => await valueIn(EDGE[3]) === 'accountability');

// ---------- 7. presentation: the agenda on the big screen ----------
console.log('7. presentation');
await pa.setViewportSize({ width: 1600, height: 900 });
await pa.click('#p-inbox .hero [data-act="present"]');
ok(await until(() => pa.evaluate(() => document.getElementById('present').classList.contains('on') && document.querySelectorAll('#present .pz-board .pz-col').length === 4)), 'Present: the agenda fills the screen, the four core values side by side');
{ const heads = await pa.evaluate(() => Array.from(document.querySelectorAll('#present .pz-board .pz-col h3'), h => h.textContent.replace(/\s+/g, ' ').trim())); if (!same(heads, ['Great Finish1', 'Great Hospitality1', 'Great Accountability5', 'Great Communication1'])) console.log('   heads:', JSON.stringify(heads));
  ok(same(heads, ['Great Finish1', 'Great Hospitality1', 'Great Accountability5', 'Great Communication1']) && await pa.evaluate(() => /No core value yet\s*3/.test(document.querySelector('#present .pz-rest h3').textContent) && document.querySelectorAll('#present .pz-card').length === 11), 'each column with its count and topics; the three not under a value yet in a row below'); }
ok(await pa.evaluate(() => { const c = Array.from(document.querySelectorAll('#present .pz-col')).find(x => /Great Accountability/.test(x.querySelector('h3').textContent)); return Array.from(c.querySelectorAll('.pz-sub'), x => x.textContent.trim()).join('|'); }) === 'Money|Team', 'inside a column the topics sit under their tags');
ok(await pa.evaluate(() => { const r = document.getElementById('present').getBoundingClientRect(), t = document.querySelector('.cap').getBoundingClientRect(); return r.width >= window.innerWidth && r.height >= window.innerHeight && document.elementFromPoint(t.left + 40, t.top + 20).closest('#present') !== null; }), 'it covers the Hub: nothing can be typed or changed underneath');
await shot(pa, 't13-present-board');
await pb.fill('#capText', 'Welcome gifts for new patients'); await pb.click('[data-act="cap-add"]');
ok(await until(() => pa.evaluate(() => Array.from(document.querySelectorAll('#present .pz-card .t'), x => x.textContent).some(x => /Welcome gifts/.test(x)))), 'a topic raised on another computer appears on the board by itself');
await pa.click('#present .pz-card >> nth=0');
ok(await until(() => pa.evaluate(() => { const b = document.querySelector('#present .pz-big'); return !!b && /medium gloves/.test(b.textContent) && /Great Finish/.test(document.querySelector('#present .pz-val').textContent) && /1 of 12/.test(document.querySelector('#present .pz-count').textContent); })), 'a tap opens a topic large, under its core value, “1 of 12”');
await shot(pa, 't14-present-topic');
await pa.keyboard.press('ArrowRight');
ok(await until(() => pa.evaluate(() => /2 of 12/.test(document.querySelector('#present .pz-count').textContent) && /Great Hospitality/.test(document.querySelector('#present .pz-val').textContent))), '→ goes to the next topic, into the next core value');
await pa.keyboard.press('ArrowLeft'); await pa.keyboard.press('ArrowLeft');
ok(await until(() => pa.evaluate(() => /1 of 12/.test(document.querySelector('#present .pz-count').textContent) && document.querySelector('#present [data-act="pz-prev"]').disabled)), '← goes back and stops at the first');
const before = JSON.stringify((await E.fsList('nlo-cases', 'mtgInbox')).map(d => [d.id, d.data]).sort());
await pa.keyboard.press('d'); await pa.keyboard.press('x'); await pa.keyboard.press('c'); await sleep(600);
ok(JSON.stringify((await E.fsList('nlo-cases', 'mtgInbox')).map(d => [d.id, d.data]).sort()) === before && !(await pa.evaluate(() => sheetOpen())), 'the meeting keys do nothing here: the presentation is read only');
await pa.keyboard.press('Escape');
ok(await until(() => pa.evaluate(() => !document.querySelector('#present .pz-big') && document.querySelectorAll('#present .pz-board .pz-col').length === 4)), 'Esc goes back to the board');
await pa.keyboard.press('Escape');
ok(await until(() => pa.evaluate(() => !document.getElementById('present').classList.contains('on') && !document.body.classList.contains('noscroll') && !SMH.S.present)), 'Esc again closes it');
// a meeting run by core value, with the board up on another screen
await pa.click('#tabs [data-tab="run"]'); await pa.waitForSelector('#runStart');
{ const good = await until(async () => await pa.evaluate(() => !!document.querySelector('#p-run .vseg .on[data-v="value"]') && /Core value by core value/.test(document.getElementById('p-run').textContent)) && /5 Great Accountability/.test(await pa.textContent('#p-run .glance'))); if (!good) console.log('   run card:', (await pa.textContent('#p-run')).replace(/\s+/g, ' ').slice(0, 500)); ok(good, 'Run: By core value, the glance counts by core value'); }
await pa.click('#runStart'); await pa.waitForSelector('#stage', { timeout: 30000 });
const mid2 = await pa.evaluate(() => S.meetingId);
const run2 = await until(async () => { const m = await E.fsGet('nlo-cases', 'mtgMeetings/' + mid2); return m && m.run && m.run.live ? m.run : null; }, 15000);
const ids2 = {}; for (const d of await E.fsList('nlo-cases', 'mtgInbox')) ids2[d.id] = d.data;
const vorder = run2.queue.filter(k => k.startsWith('i:')).map(k => ids2[k.slice(2)].value || '-');
if (!same(vorder, ['finish', 'hospitality', 'hospitality', 'accountability', 'accountability', 'accountability', 'accountability', 'accountability', 'communication', '-', '-', '-'])) console.log('   vorder:', JSON.stringify(vorder));
ok(run2.order === 'value' && same(vorder, ['finish', 'hospitality', 'hospitality', 'accountability', 'accountability', 'accountability', 'accountability', 'accountability', 'communication', '-', '-', '-']), 'the meeting’s record says it runs by core value, and the order follows the four buckets');
await pa.evaluate(k => goRun(k), run2.queue.find(k => k.startsWith('i:') && ids2[k.slice(2)].value === 'accountability'));
ok(await until(() => pa.evaluate(() => /^Great Accountability · 1 of 5$/.test(document.querySelector('#stage .sec').textContent) && Array.from(document.querySelectorAll('#stage .smeta .tg'), x => x.textContent).join() === 'Money')), 'the stage heads a topic with its core value (“Great Accountability · 1 of 5”), its tag beside it');
await shot(pa, 't15-run-by-core-value');
await pa.keyboard.press('c');
await pb.click('#tabs [data-tab="inbox"]'); await pb.setViewportSize({ width: 1600, height: 900 }); await pb.click('#p-inbox .hero [data-act="present"]');
ok(await until(() => pb.evaluate(() => /live/.test(document.querySelector('#present .pz-t').textContent) && document.querySelectorAll('#present .pz-card.done').length === 1 && document.querySelectorAll('#present .pz-card.cur').length === 1)), 'the board on another screen during the meeting: the handled topic ticked, the current one marked');
await shot(pb, 't16-present-live');
await pb.click('#present [data-act="pz-close"]');
ok(await until(() => pb.evaluate(() => !document.getElementById('present').classList.contains('on'))), 'Close puts the Hub back');
const next2 = await pa.evaluate(() => nextMeetingDefault());
await pa.evaluate(n => endMeeting(n), next2);
{ const m = await until(async () => { const x = await E.fsGet('nlo-cases', 'mtgMeetings/' + mid2); return x && x.meta.status === 'done' && x.minutes ? x : null; }, 15000); const good = !!m && /## Topics by core value\n- Great Finish: 1\n- Great Hospitality: 2\n- Great Accountability: 5\n- Great Communication: 1/.test(m.minutes.text); if (!good) console.log('   minutes:', m ? m.minutes.text.slice(-400) : 'none'); ok(good, 'the minutes count the meeting’s topics under each core value'); }
await pa.evaluate(() => closeSheet()); await pa.click('#tabs [data-tab="inbox"]'); await pa.setViewportSize({ width: 1280, height: 900 });

// ---------- 5. a phone ----------
console.log('5. a phone');
{
  const P1 = await device('phone', { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true }), pp = P1.page;
  await pp.goto(HUB); ok(await fsSignIn(pp, 'gwen', E.PW), 'Gwen on a phone');
  await pp.waitForFunction(() => document.querySelectorAll('#p-inbox .item').length >= 5, null, { timeout: 20000 }).catch(() => { });
  await pp.click('#p-inbox .hero [data-act="present"]');
  ok(await until(() => pp.evaluate(() => document.getElementById('present').classList.contains('on') && document.querySelectorAll('#present .pz-col').length >= 4 && document.getElementById('present').scrollWidth <= window.innerWidth + 1)), 'the presentation on a phone: the four values stacked, no sideways scroll');
  await shot(pp, 't17-phone-present'); await pp.click('#present [data-act="pz-close"]');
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
