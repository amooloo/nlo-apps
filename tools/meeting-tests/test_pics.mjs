// Pictures on agenda topics (Staff Meeting Hub 3.3, 1 Jan 2027): the real page on the NLO Cases system (Firestore emulator,
// the real rules), Dr. A on one computer and Gwen on another. A made-up office; nothing live. README.md.
// Amir: "for the staff meetings, can you make it so graphs and photos can be added".
// node test_pics.mjs   (emulators running, the repo served on 127.0.0.1:8766)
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
  page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::|Failed to load resource|ERR_BLOCKED|identitytoolkit|Could not reach Cloud Firestore backend|Permissions policy violation: unload/.test(m.text())) { errors.push(tag + ': ' + m.text()); console.log('  CONSOLE', tag, m.text().slice(0, 300)); } });
  page.on('dialog', d => d.accept());   /* "Remove this picture?", "Delete …?" */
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
const toastGone = p => p.waitForFunction(() => !document.getElementById('toast').className, null, { timeout: 8000 }).then(() => true, () => false);
const shot = async (p, name, full) => { await toastGone(p); await p.screenshot({ path: 'shots/' + name + '.png', fullPage: !!full }); };
const toastText = p => p.evaluate(() => document.getElementById('toast').className ? document.getElementById('toast').textContent : '');
const rec = async text => (await E.fsList('nlo-cases', 'mtgInbox')).find(d => d.data.text === text);
const picDocs = async () => E.fsList('nlo-cases', 'mtgPics');
const row = (p, text) => p.locator('#p-inbox .item', { hasText: text }).first();
const sheetShut = p => p.waitForFunction(() => !document.getElementById('sheet').classList.contains('open'));

/* test pictures, drawn in a browser: a graph (PNG, 2400 × 1350), a "photo" (a noisy JPEG, 4000 × 3000, several MB), a tall
   phone screenshot, and a file that says it is a picture but isn't */
const PIX = await (async () => {
  const p = await (await browser.newContext()).newPage();
  const out = await p.evaluate(() => {
    const mk = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
    const graph = mk(2400, 1350, (x, w, h) => {
      x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.fillStyle = '#1B2F4C'; x.font = '600 64px sans-serif'; x.fillText('New patients entered, September to December', 110, 130);
      x.font = '40px sans-serif'; x.fillStyle = '#5b6b85'; x.fillText('Made-up numbers for the test', 110, 195);
      const a = [68, 50, 50, 44], b = [73, 50, 43, 26], m = ['Sep', 'Oct', 'Nov', 'Dec'], base = 1150, sc = 11;
      x.strokeStyle = '#d9dfea'; x.lineWidth = 3; for (let v = 0; v <= 80; v += 20) { x.beginPath(); x.moveTo(110, base - v * sc); x.lineTo(2290, base - v * sc); x.stroke(); x.fillStyle = '#5b6b85'; x.fillText(String(v), 40, base - v * sc + 14); }
      m.forEach((lab, i) => { const x0 = 260 + i * 520; x.fillStyle = '#9fb2d3'; x.fillRect(x0, base - a[i] * sc, 170, a[i] * sc); x.fillStyle = '#1d3ea9'; x.fillRect(x0 + 190, base - b[i] * sc, 170, b[i] * sc);
        x.fillStyle = '#1B2F4C'; x.font = '600 44px sans-serif'; x.fillText(String(a[i]), x0 + 55, base - a[i] * sc - 18); x.fillText(String(b[i]), x0 + 245, base - b[i] * sc - 18); x.font = '46px sans-serif'; x.fillText(lab, x0 + 140, base + 70); });
    });
    const photo = mk(4000, 3000, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#f2c58a'); g.addColorStop(1, '#3b6ea5'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      const im = x.getImageData(0, 0, w, h), d = im.data; let s = 12345;
      for (let i = 0; i < d.length; i += 4) { s = (s * 1103515245 + 12345) & 0x7fffffff; const n = (s >> 16) % 60 - 30; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
      x.putImageData(im, 0, 0); x.fillStyle = '#fff'; x.font = '700 220px sans-serif'; x.fillText('The new sterilization shelf', 300, 1500);
    });
    const tall = mk(1170, 2532, (x, w, h) => { x.fillStyle = '#f4f6fb'; x.fillRect(0, 0, w, h); x.fillStyle = '#1B2F4C'; x.font = '600 70px sans-serif'; for (let i = 0; i < 12; i++) x.fillText('Line ' + (i + 1) + ' of a phone screenshot', 80, 240 + i * 180); });
    return { graph: graph.toDataURL('image/png'), photo: photo.toDataURL('image/jpeg', 0.97), tall: tall.toDataURL('image/png') };
  });
  await p.context().close();
  const buf = u => Buffer.from(u.split(',')[1], 'base64');
  return {
    graph: { name: 'new-patients.png', mimeType: 'image/png', buffer: buf(out.graph) },
    photo: { name: 'IMG_2041.jpg', mimeType: 'image/jpeg', buffer: buf(out.photo) },
    tall: { name: 'screenshot.png', mimeType: 'image/png', buffer: buf(out.tall) },
    broken: { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('this is not a picture at all') },
    notes: { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') },
  };
})();
console.log('   test pictures: graph ' + Math.round(PIX.graph.buffer.length / 1024) + ' KB, photo ' + Math.round(PIX.photo.buffer.length / 1024) + ' KB');
/* pick files with a button that opens the chooser */
async function choose(p, locator, files) { const [fc] = await Promise.all([p.waitForEvent('filechooser', { timeout: 8000 }), locator.click()]); await fc.setFiles(files); }
/* a paste or a drop carrying files, as the browser delivers it */
const carry = (p, sel, type, files, text) => p.evaluate(async ({ sel, type, files, text }) => {
  const dt = new DataTransfer();
  for (const f of files) dt.items.add(new File([Uint8Array.from(atob(f.b64), c => c.charCodeAt(0))], f.name, { type: f.mimeType }));
  if (text) dt.setData('text/plain', text);
  const el = typeof sel === 'string' ? document.querySelector(sel) : null;
  const target = el || Array.from(document.querySelectorAll('#p-inbox .item')).find(r => r.textContent.includes(sel.text));
  if (type === 'paste') { const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }); target.dispatchEvent(ev); return ev.defaultPrevented; }
  const over = new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }); target.dispatchEvent(over);
  const marked = !!document.querySelector('.pic-drop');
  const ev = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }); target.dispatchEvent(ev);
  return ev.defaultPrevented && marked && !document.querySelector('.pic-drop');
}, { sel, type, files: files.map(f => ({ name: f.name, mimeType: f.mimeType, b64: f.buffer.toString('base64') })), text: text || '' });
const picsIn = async text => { const d = await rec(text); return d && d.data.pics ? Object.entries(d.data.pics).sort((a, b) => a[1].at - b[1].at) : []; };

console.log('0. a made-up office');
await E.loadRules(); await E.seedOffice(); await E.loadRtdbRules(); await E.seedHub();

// ---------- 1. before the move (the old database): no pictures there, and it says so ----------
console.log('1. on the old database');
{
  const O = await device('old'), po = O.page;
  await po.goto(HUB); await po.waitForSelector('#gate .gbtn:not([hidden])', { timeout: 20000 });
  await google(po, 'akhavan.ak@gmail.com'); ok(await waitApp(po), 'the Hub opens on the old database');
  await po.waitForFunction(() => Object.keys(S.inbox || {}).length >= 3, null, { timeout: 15000 }).catch(() => { });
  ok(await po.evaluate(() => SMH.version) === '3.3.0', 'Staff Meeting Hub 3.3.0');
  await po.click('#capPic');
  ok(/once the Hub is on the NLO Cases system/.test(await toastText(po)), 'the picture button on the old database says pictures come with the NLO Cases system');
  ok(await po.evaluate(() => !document.getElementById('sheet').classList.contains('open') && document.getElementById('capPics').hidden), 'and nothing else opens');
  await O.ctx.close();
}

// ---------- 2. on the NLO Cases system, the rules not yet published ----------
console.log('2. on the NLO Cases system, before the picture rules are published');
await E.seedHub();
{
  const now = Date.now(), H = E.hubData(now), st = { _up: new Date(), _by: 'amir' };
  for (const [id, v] of Object.entries(H.inbox)) await E.fsSet('nlo-cases', 'mtgInbox/' + id, Object.assign({}, v, st));
  await E.fsSet('nlo-cases', 'mtgInbox/-Opic000000000000001', Object.assign({ text: 'New patients: record who referred every new patient', cat: 'suggestion', auto: true, personId: 's_amir', name: 'Dr. Amir Akhavan', via: 'claude', status: 'open', star: false, parked: 0, createdAt: now - 3600000 }, st));
  await E.fsSet('nlo-cases', 'mtgInbox/-Opic000000000000002', Object.assign({ text: 'Google reviews and visibility', cat: 'kpi', auto: true, personId: 's_amir', name: 'Dr. Amir Akhavan', via: 'claude', status: 'open', star: false, parked: 0, createdAt: now - 3500000 }, st));
  for (const [id, v] of Object.entries(H.actionItems)) await E.fsSet('nlo-cases', 'mtgActions/' + id, Object.assign({}, v, st));
  for (const [id, v] of Object.entries(H.kpiDefs)) await E.fsSet('nlo-cases', 'mtgKpiDefs/' + id, Object.assign({}, v, st));
  for (const [id, v] of Object.entries(H.meetings)) { const m = Object.assign({}, v, st); delete m.transcript; await E.fsSet('nlo-cases', 'mtgMeetings/' + id, m); }
  await E.fsSet('nlo-cases', 'mtgState/current', Object.assign({ id: H.currentMeetingId }, st));
  await E.fsSet('nlo-cases', 'mtgState/config', Object.assign({ sources: { cadence: false, spend: false, out: false, newhires: false } }, st));
  await E.fsSet('nlo-cases', 'mtgMeta/moved', { on: true, at: new Date(), by: 'amir' });
}
/* the rules as they are live today: everything but the pictures' part */
const FULL = E.casesRules();
{
  const i = FULL.indexOf('    // ---------- pictures on a Staff Meeting Hub topic'), j = FULL.indexOf('    match /meta/rules_mtg_pics_1 {');
  const k = FULL.indexOf('\n    }\n', j) + 7;
  if (i < 0 || j < 0) throw new Error('the pictures block was not found in the rules');
  await E.putRules('nlo-cases', FULL.slice(0, i) + FULL.slice(k));
}
const REFER = 'New patients: record who referred every new patient', REVIEWS = 'Google reviews and visibility';
const A = await device('drA'), pa = A.page;
await pa.goto(HUB);
ok(await fsSignIn(pa, E.OWNER.email, E.PW), 'Dr. A signs in with his NLO Cases login');
await pa.waitForFunction(() => Object.keys(S.inbox || {}).length >= 5 && S.loaded.config, null, { timeout: 20000 }).catch(() => { });
const B = await device('gwen'), pb = B.page;
await pb.goto(HUB);
ok(await fsSignIn(pb, 'gwen', E.PW), 'Gwen signs in on another computer');
await pb.waitForFunction(() => Object.keys(S.inbox || {}).length >= 5, null, { timeout: 20000 }).catch(() => { });
ok(await until(() => pa.evaluate(() => S.picsLive === false)) && await until(() => pb.evaluate(() => S.picsLive === false)), 'with the older rules the Hub knows pictures are not on yet');
ok(await row(pa, REFER).locator('[data-act="inbox-pic"]').count() === 1 && await pa.locator('#capPic').isVisible(), 'every topic has a picture button, and so does the bar at the top');
await row(pa, REFER).locator('[data-act="inbox-pic"]').click();
await pa.waitForSelector('#sheet.open');
ok(/Pictures aren’t switched on yet/.test(await pa.textContent('#sheet .sheet-t')) && /publish-rules\.sh/.test(await pa.textContent('#sheet .sheet-card')), 'Dr. A, before publishing: a sheet with his one step (publish-rules.sh)');
await shot(pa, 'p01-not-on-yet-owner');
await pa.click('#sheet [data-act="sheet-close"].btn'); await sheetShut(pa);
await pb.click('#capPic'); await pb.waitForSelector('#sheet.open');
ok(/Dr\. A has one step to do first/.test(await pb.textContent('#sheet .sheet-card')) && !/publish-rules/.test(await pb.textContent('#sheet .sheet-card')), 'Gwen: told to wait for Dr. A, no commands');
await pb.click('#sheet [data-act="sheet-close"].btn'); await sheetShut(pb);
ok(await carry(pa, { text: REFER }, 'drop', [PIX.graph]) === true && await until(() => pa.evaluate(() => document.getElementById('sheet').classList.contains('open'))), 'a picture dropped on a topic before publishing: the same sheet');
await pa.click('#sheet [data-act="sheet-close"].btn'); await sheetShut(pa);
ok((await picsIn(REFER)).length === 0 && (await rec(REFER)).data.text === REFER, 'and the topic is untouched');
await pb.fill('#capText', 'Order more retainer cases'); await pb.click('[data-act="cap-add"]');
ok(await until(() => rec('Order more retainer cases')), 'everything else works as before (a topic added)');

// ---------- 3. the rules published: pictures on topics ----------
console.log('3. the picture rules published');
await E.putRules('nlo-cases', FULL);
await row(pa, REFER).locator('[data-act="inbox-pic"]').click();   /* the first press looks again */
ok(await until(() => pa.evaluate(() => S.picsLive === true && !document.getElementById('sheet').classList.contains('open'))) && /Pictures are on now/.test(await toastText(pa)), 'after publishing, the next press finds pictures are on (no reload): the sheet closes by itself and says to press again');
await toastGone(pa);
await choose(pa, row(pa, REFER).locator('[data-act="inbox-pic"]'), [PIX.graph]);
const g1 = await until(async () => { const x = await picsIn(REFER); return x.length === 1 ? x : null; });
ok(!!g1, 'a graph picked for a topic is saved on it');
{
  const [pid, meta] = g1[0], docs = await picDocs(), d = docs.find(x => x.id === pid);
  ok(d && d.data.topic === '-Opic000000000000001' && /^data:image\/png;base64,/.test(d.data.d) && d.data.d.length <= 450000 && d.data._by === 'amir' && d.data.w === 1600 && d.data.h === 900, 'the picture is its own record (mtgPics): the topic’s id, a PNG at 1600 × 900, stamped with who saved it (' + (d ? Math.round(d.data.d.length / 1024) + ' KB' : 'missing') + ')');
  ok(/^data:image\/jpeg;base64,/.test(meta.t) && meta.t.length < 40000 && meta.w === 1600 && meta.h === 900 && meta.by === 'Dr. A', 'the topic keeps only a small thumbnail (' + Math.round(meta.t.length / 1024) + ' KB) with the size and who added it');
  const r = (await rec(REFER)).data;
  ok(r.text === REFER && r.cat === 'suggestion' && r.status === 'open' && r.via === 'claude' && Object.keys(r.pics).length === 1, 'nothing else on the topic changed');
}
ok(await until(() => row(pa, REFER).locator('.pics .pic img').count().then(n => n === 1)) && await until(() => row(pb, REFER).locator('.pics .pic img').count().then(n => n === 1)), 'its thumbnail shows under the topic, on Gwen’s screen too');
ok(/Picture added/.test(await toastText(pa)), 'and a toast says so');

// a big phone photo: made smaller first
ok(await pb.evaluate(() => S.picsLive === false) && await carry(pb, { text: REFER }, 'drop', [PIX.photo]) === true, 'Gwen’s screen has been open since before publishing; she drops a ' + (PIX.photo.buffer.length / 1048576).toFixed(1) + ' MB photo on the same topic');
const g2 = await until(async () => { const x = await picsIn(REFER); return x.length === 2 ? x : null; }, 20000);
ok(!!g2 && await pb.evaluate(() => !document.getElementById('sheet').classList.contains('open')), 'it is saved, with no "not switched on" sheet');
{
  const d = (await picDocs()).find(x => x.id === g2[1][0]);
  ok(d && /^data:image\/jpeg;base64,/.test(d.data.d) && d.data.d.length <= 700000 && Math.max(d.data.w, d.data.h) <= 1600 && d.data._by === 'gwen', 'it is kept as a JPEG under the limit (' + (d ? Math.round(d.data.d.length / 1024) + ' KB, ' + d.data.w + ' × ' + d.data.h : 'missing') + ')');
  ok(g2[1][1].by === 'Gwen', 'and marked as hers');
}

// drag and drop, the limit of three
ok(await carry(pa, { text: REFER }, 'drop', [PIX.tall, PIX.graph]) === true, 'two more pictures dragged onto the topic: the topic lights up while they are over it');
ok(await until(async () => (await picsIn(REFER)).length === 3, 15000), 'the third is saved');
await sleep(800);
ok((await picsIn(REFER)).length === 3 && (await picDocs()).length === 3, 'the fourth is not: a topic holds three');
ok(await until(async () => /up to 3/.test(await toastText(pa)), 4000), 'and the toast says a topic holds up to 3');
await toastGone(pa);
await row(pa, REFER).locator('[data-act="inbox-pic"]').click();
ok(/up to 3 pictures/.test(await toastText(pa)), 'the picture button on a full topic says so instead of opening the chooser');
await shot(pa, 'p02-agenda-with-pictures');

// what isn't a picture
await toastGone(pa);
await choose(pa, row(pa, REVIEWS).locator('[data-act="inbox-pic"]'), [PIX.broken]);
ok(await until(async () => /can’t be read here/.test(await toastText(pa)), 6000), 'a file that can’t be read as a picture: said so, nothing saved');
await toastGone(pa);
ok(await carry(pa, { text: REVIEWS }, 'drop', [PIX.notes]) === true && /isn’t a picture/.test(await toastText(pa)), 'a text file dropped on a topic: "that isn’t a picture"');
ok((await picsIn(REVIEWS)).length === 0 && (await picDocs()).length === 3, 'that topic still has none');

// ---------- 4. the bar at the top: paste, then Add ----------
console.log('4. pasting into the bar');
await toastGone(pb);
await pb.fill('#capText', 'The new sterilization shelf is up');
ok(await carry(pb, '#capText', 'paste', [PIX.photo]) === true, 'a picture pasted into the bar is taken');
ok(await until(() => pb.locator('#capPics .pic img').count().then(n => n === 1), 15000) && await pb.evaluate(() => !document.getElementById('capPics').hidden), 'it waits under the bar, with a note that it goes on with the topic');
ok(await carry(pb, '#capText', 'paste', [PIX.graph], 'copied cells') === false, 'a paste that carries text as well (cells copied from a spreadsheet) is left to paste as text');
await shot(pb, 'p03-bar-with-picture');
ok((await picDocs()).length === 3, 'nothing is saved until Add');
await pb.click('[data-act="cap-add"]');
const SHELF = 'The new sterilization shelf is up';
ok(await until(async () => (await picsIn(SHELF)).length === 1, 15000), 'Add: the new topic has the picture');
ok(await pb.evaluate(() => document.getElementById('capPics').hidden && !S.capPics.length), 'and the bar is clear again');
{
  const [fc] = await Promise.all([pb.waitForEvent('filechooser', { timeout: 8000 }), pb.click('#capPic')]).catch(() => [null]);
  if (fc) await fc.setFiles([PIX.tall]);
  ok(!!fc && await until(() => pb.locator('#capPics .pic img').count().then(n => n === 1)), 'the bar’s picture button picks one too');
  await pb.click('[data-act="cap-add"]');
  ok(/Type a line about the picture first/.test(await toastText(pb)) && (await picDocs()).length === 4, 'Add with a picture but no words: asks for a line first');
  await pb.click('#capPics [data-act="cap-pic-x"]');
  ok(await pb.evaluate(() => document.getElementById('capPics').hidden), 'the × takes a waiting picture off');
}

// ---------- 5. opening a picture ----------
console.log('5. opening a picture');
await toastGone(pa);
await row(pa, REFER).locator('.pics .pic').first().click();
await pa.waitForSelector('#lightbox img');
ok(await until(() => pa.evaluate(() => { const im = document.querySelector('#lightbox img'); return !im.dataset.full && /^data:image\/png/.test(im.src) && im.naturalWidth === 1600; })), 'a tap on a thumbnail opens the picture itself, full size (1600 wide)');
ok(await pa.textContent('#lightbox .lb-c') === '1 of 3', 'with "1 of 3"');
await shot(pa, 'p04-picture-open');
await pa.keyboard.press('ArrowRight');
ok(await until(() => pa.evaluate(() => document.querySelector('#lightbox .lb-c').textContent === '2 of 3' && /^data:image\/jpeg/.test(document.querySelector('#lightbox img').src) && !document.querySelector('#lightbox img').dataset.full)), '→ goes to the next one');
await pa.keyboard.press('Escape');
ok(await pa.evaluate(() => !document.getElementById('lightbox')), 'Esc closes it');
await row(pa, REFER).locator('.pics .pic').first().click(); await pa.waitForSelector('#lightbox img');
await pa.mouse.click(200, 880);   /* (not the top-left corner: the NLO Apps button sits there, over everything) */
ok(await pa.evaluate(() => !document.getElementById('lightbox')), 'so does a click beside it');

// ---------- 6. presentation and Run ----------
console.log('6. on the big screen');
await pa.evaluate(() => SMH.presentOpen());
await pa.waitForSelector('#present.on .pz-card');
ok(await pa.evaluate(t => Array.from(document.querySelectorAll('#present .pz-card')).some(c => c.textContent.includes(t) && /3 pictures/.test(c.querySelector('.m').textContent)), REFER), 'presentation board: the topic’s card says "3 pictures"');
await pa.locator('#present .pz-card', { hasText: REFER }).click();
ok(await until(() => pa.evaluate(() => { const ims = Array.from(document.querySelectorAll('#present .pz-focus .pics.big img')); return ims.length === 3 && ims.every(im => !im.dataset.full && im.naturalWidth > 400); }), 15000), 'the topic opened large shows its three pictures, the real ones (not the thumbnails)');
await sleep(300); await shot(pa, 'p05-presentation-topic');
await pa.locator('#present .pics.big .pic').first().click(); await pa.waitForSelector('#lightbox img');
ok(await pa.evaluate(() => +getComputedStyle(document.getElementById('lightbox')).zIndex > +getComputedStyle(document.getElementById('present')).zIndex && document.elementFromPoint(640, 450).closest('#lightbox')), 'a picture opens over the presentation');
await pa.keyboard.press('Escape');
ok(await pa.evaluate(() => !document.getElementById('lightbox') && !!SMH.S.present && !!SMH.S.present.focus), 'Esc closes the picture first, the topic stays up');
await pa.evaluate(() => SMH.presentClose());
ok(await pa.evaluate(id => { const h = stageItemHTML('i:' + id); return /class="pics big n3"/.test(h) && (h.match(/data-act="pic-open"/g) || []).length === 3; }, '-Opic000000000000001'), 'Run: the topic on the stage carries its pictures, large');
ok(/3 pictures in the Hub/.test(await pa.evaluate(() => SMH.agendaMarkdown())), 'the printed agenda says the topic has 3 pictures in the Hub');

// ---------- 7. the Edit sheet: add by pasting, remove ----------
console.log('7. the Edit sheet');
await row(pb, REVIEWS).locator('[data-act="inbox-edit"]').click();
await pb.waitForSelector('#edPics');
ok(/up to 3/.test(await pb.textContent('#edPics')) && /nothing that identifies a patient/.test(await pb.textContent('#edPics')), 'Edit has a Pictures part, with the reminder about patients');
await pb.fill('#edText', 'Google reviews and visibility (edited, not saved yet)');
ok(await carry(pb, '#edText', 'paste', [PIX.graph]) === true, 'a picture pasted while Edit is open goes onto that topic');
ok(await until(() => pb.locator('#edPics .pic img').count().then(n => n === 1), 15000), 'it shows in the sheet');
ok(await pb.inputValue('#edText') === 'Google reviews and visibility (edited, not saved yet)', 'what was being typed is still there');
await shot(pb, 'p06-edit-sheet');
const before = (await picsIn(REVIEWS))[0][0];
await pb.click('#edPics [data-act="pic-del"]');
ok(await until(async () => (await picsIn(REVIEWS)).length === 0) && await until(async () => !(await picDocs()).some(d => d.id === before)), 'the × removes it: off the topic, and its record is gone');
ok(await until(() => pb.locator('#edPics .pic img').count().then(n => n === 0)), 'and off the sheet');
await pb.click('#sheet .sheet-x'); await sheetShut(pb);
ok((await rec(REVIEWS)) && (await rec(REVIEWS)).data.text === REVIEWS, 'closing Edit without Save leaves the wording as it was');

// ---------- 8. deleting a topic takes its pictures along; closed topics keep theirs ----------
console.log('8. deleting and closing');
const shelfPid = (await picsIn(SHELF))[0][0];
await row(pa, SHELF).locator('[data-act="inbox-del"]').click();
ok(await until(async () => !(await rec(SHELF))) && await until(async () => !(await picDocs()).some(d => d.id === shelfPid)), 'a deleted topic’s picture record goes with it');
await row(pa, REFER).locator('[data-act="it-resolve"]').click();
ok(await until(async () => ((await rec(REFER)) || { data: {} }).data.status === 'closed'), 'the topic with three pictures is resolved');
await toastGone(pa);
await pa.click('[data-act="ib-show"][data-k="closed"]');
ok(await until(() => pa.locator('#p-inbox .item.closed', { hasText: REFER }).locator('.pics .pic img').count().then(n => n === 3)) && (await picDocs()).length === 3, 'under "Resolved & closed" it still shows them, and they are kept');
await shot(pa, 'p07-closed-with-pictures', true);

// ---------- 9. the rules ----------
console.log('9. the rules');
{
  const r = await pb.evaluate(async () => {
    const fs = NLOM.fs, FV = firebase.firestore.FieldValue, sid = NLOM.me.sid, out = {};
    const tryIt = async (k, fn) => { try { await fn(); out[k] = 'ok'; } catch (e) { out[k] = e.code || String(e); } };
    const good = { topic: '-Opic000000000000002', d: 'data:image/png;base64,iVBORw0KGgo=', w: 1, h: 1, _up: FV.serverTimestamp(), _by: sid };
    await tryIt('good', () => fs.doc('mtgPics/ruletest1').set(good));
    await tryIt('change', () => fs.doc('mtgPics/ruletest1').set(Object.assign({}, good, { w: 2 })));
    await tryIt('notPicture', () => fs.doc('mtgPics/ruletest2').set(Object.assign({}, good, { d: 'data:text/html;base64,PGI+' })));
    await tryIt('script', () => fs.doc('mtgPics/ruletest3').set(Object.assign({}, good, { d: 'javascript:alert(1)' })));
    await tryIt('tooBig', () => fs.doc('mtgPics/ruletest4').set(Object.assign({}, good, { d: 'data:image/png;base64,' + 'A'.repeat(960000) })));
    await tryIt('justUnder', () => fs.doc('mtgPics/ruletest5').set(Object.assign({}, good, { d: 'data:image/jpeg;base64,' + 'A'.repeat(900000) })));
    await tryIt('extraField', () => fs.doc('mtgPics/ruletest6').set(Object.assign({}, good, { note: 'x' })));
    await tryIt('otherName', () => fs.doc('mtgPics/ruletest7').set(Object.assign({}, good, { _by: 'amir' })));
    await tryIt('list', () => fs.collection('mtgPics').get());
    await tryIt('get', () => fs.doc('mtgPics/ruletest1').get({ source: 'server' }));
    await tryIt('del', () => fs.doc('mtgPics/ruletest1').delete());
    await tryIt('del5', () => fs.doc('mtgPics/ruletest5').delete());
    return out;
  });
  ok(r.good === 'ok' && r.get === 'ok' && r.del === 'ok' && r.justUnder === 'ok' && r.del5 === 'ok', 'a member may save a picture record, read it by its id, and remove it (also one of 900 KB)');
  ok(r.change === 'permission-denied', 'a saved picture can’t be changed');
  ok(r.notPicture === 'permission-denied' && r.script === 'permission-denied', 'only a JPEG, PNG or WebP picture is taken');
  ok(r.tooBig === 'permission-denied' && r.extraField === 'permission-denied' && r.otherName === 'permission-denied', 'not one over the size limit, with extra fields, or under someone else’s name');
  ok(r.list === 'permission-denied', 'and the pictures can’t be listed all at once');
  if (!(r.good === 'ok' && r.list === 'permission-denied')) console.log('   ', JSON.stringify(r));
}

// ---------- 10. a phone ----------
console.log('10. a phone');
{
  const P1 = await device('phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }), pp = P1.page;
  await pp.goto(HUB); ok(await fsSignIn(pp, 'gwen', E.PW), 'Gwen on a phone');
  await pp.waitForFunction(() => Object.keys(S.inbox || {}).length >= 5, null, { timeout: 20000 }).catch(() => { });
  ok(!(await row(pp, REVIEWS).locator('.acts [data-act="inbox-pic"]').isVisible()), 'on a phone the rows stay as narrow as before: no picture button in the row');
  await row(pp, REVIEWS).locator('[data-act="inbox-edit"]').click(); await pp.waitForSelector('#edPics');
  await choose(pp, pp.locator('#edPics [data-act="inbox-pic"]'), [PIX.tall]);
  ok(await until(async () => (await picsIn(REVIEWS)).length === 1, 15000) && await until(() => pp.locator('#edPics .pic img').count().then(n => n === 1)), 'a screenshot added from the phone, from the topic’s Edit');
  await pp.click('#sheet .sheet-x'); await sheetShut(pp);
  ok(await pp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'the agenda still fits the phone’s width');
  await shot(pp, 'p08-phone');
  await row(pp, REVIEWS).locator('.pics .pic').first().click(); await pp.waitForSelector('#lightbox img');
  ok(await until(() => pp.evaluate(() => { const im = document.querySelector('#lightbox img'), b = im.getBoundingClientRect(); return !im.dataset.full && b.width <= window.innerWidth && b.height <= window.innerHeight && b.height > 400; })), 'opened, the tall picture fits the screen');
  await shot(pp, 'p09-phone-open');
  await P1.ctx.close();
}

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) { console.log('FAILED:\n - ' + fails.join('\n - ')); process.exit(1); }
