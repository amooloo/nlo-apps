/* =====================================================================
   The page around the dashboard: who gets in, where the numbers come from, and Update numbers.
   - Sign-in is the NLO Cases login through the suite's shared layer (nlo-meeting-db.js: NLOM.forApp), as in Month-End
     Numbers and the Staff Meeting Hub: username + password, nothing kept across a reload, NLO Cases' idle minutes.
     Only the owner's login gets past the sign-in here, and the database refuses everyone else as well (the rules).
   - Nothing is shown, and no number is read, before that sign-in.
   ===================================================================== */
const PH = NLOM.forApp({ key: 'nloPH', name: 'Practice Health', root: 'nlo/practiceHealth', mounts: [], moved: 'phMeta/moved', info: 'phMeta/info', rulesMark: 'meta/rules_ph_1' });
const $ = (id) => document.getElementById(id);
let phDocs = {};

/* a small element maker: h('p', { class: 'x' }, 'text', child) — text always goes in as text */
function h(tag, props) {
  const el = document.createElement(tag);
  Object.keys(props || {}).forEach((k) => {
    const v = props[k];
    if (v == null || v === false) return;
    if (k === 'class') el.className = v;
    else if (k === 'on') Object.keys(v).forEach((ev) => el.addEventListener(ev, v[ev]));
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  });
  for (let i = 2; i < arguments.length; i++) {
    const c = arguments[i];
    if (c == null || c === false) continue;
    (Array.isArray(c) ? c : [c]).forEach((x) => { if (x != null && x !== false) el.append(x); });
  }
  return el;
}
const phDay = (ymd) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''; };
const phWhen = (ms) => (ms ? new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
let toastT = 0;
function toast(text) { const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3600); }

/* ---------- sign-in ---------- */
function gate(msg) {
  $('app').hidden = true; $('gate').hidden = false;
  const m = $('gateMsg'); m.textContent = msg || ''; m.hidden = !msg;
  const u = $('phUser'); if (!u.value) u.value = PH.lastLogin();
  setTimeout(() => { (u.value ? $('phPw') : u).focus(); }, 60);
}
async function onSignIn(ev) {
  ev.preventDefault();
  const btn = $('gateBtn'), err = $('gateErr'), pw = $('phPw');
  if (btn.disabled) return;
  btn.disabled = true; btn.textContent = 'Signing in\u2026'; err.textContent = '';
  const fail = (text) => { err.textContent = text; btn.disabled = false; btn.textContent = 'Sign in'; pw.value = ''; pw.focus(); };
  let me = null;
  try { me = await PH.signIn($('phUser').value, pw.value); }
  catch (x) { fail(PH.errText(x)); return; }
  pw.value = '';
  if (!me || me.role !== 'owner') {
    try { await PH.signOut(); } catch (e) { }
    fail('Practice Health is for Dr. Akhavan only.');
    return;
  }
  btn.disabled = false; btn.textContent = 'Sign in';
  enter();
}
function enter() {
  $('gate').hidden = true; $('gateMsg').hidden = true; $('app').hidden = false;
  PH.watch(() => PH.lock('Your access changed. Sign in again.'));
  idleStart();
  loadAll();
}

/* the idle lock: NLO Cases' minutes (10 unless Dr. A changed it there) */
let idleAt = Date.now(), idleT = 0;
function idleStart() {
  idleAt = Date.now();
  ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach((ev) => window.addEventListener(ev, () => { idleAt = Date.now(); }, { passive: true, capture: true }));
  clearInterval(idleT);
  idleT = setInterval(() => {
    if (!PH.me) return;
    const min = PH.idleMin();
    if (Date.now() - idleAt > min * 60000) { clearInterval(idleT); PH.lock('Locked after ' + min + ' minute' + (min === 1 ? '' : 's') + ' without activity.'); }
  }, 15000);
}

/* ---------- the numbers ---------- */
function state(children) { const s = $('phState'); s.replaceChildren.apply(s, children); s.hidden = false; $('phMain').hidden = true; }
function working(text) { state([h('h2', null, text)]); }
function problem(title, detail, again) {
  state([h('h2', null, title), h('p', null, detail), h('div', { class: 'ph-row' }, h('button', { class: 'ph-btn', type: 'button', on: { click: again } }, 'Try again'))]);
}
async function loadAll() {
  working('Getting the numbers\u2026');
  $('phStamp').textContent = '';
  let live = false;
  try { live = await PH.rulesLive(); }
  catch (x) { problem('Can\u2019t reach the NLO Cases database', PH.errText(x), loadAll); return; }
  if (!live) { rulesCard(); return; }
  try { phDocs = await PHStore.load(PH.fs); }
  catch (x) {
    if (/permission/i.test(String((x && (x.code || x.message)) || ''))) { rulesCard(); return; }
    problem('The numbers could not be read', PH.errText(x), loadAll); return;
  }
  if (!Object.keys(phDocs).length) { firstCard(); return; }
  show();
}
function show() {
  dash.clear();
  Object.keys(phDocs).forEach((id) => dash.put(id, phDocs[id].rows));
  $('phState').hidden = true; $('phMain').hidden = false;   /* (shown first: the drawings measure their own width) */
  dash.ready();
  const newest = Math.max.apply(null, Object.keys(phDocs).map((id) => phDocs[id].up || 0));
  $('phStamp').textContent = newest ? 'Numbers saved ' + phWhen(newest) : '';
}
/* a section whose numbers aren't loaded yet says so (NLO A/R, QuickBooks) */
dash.onData(() => { document.querySelectorAll('[data-missing]').forEach((n) => { n.hidden = dash.data(n.dataset.missing).status !== 'ok' || dash.has(n.dataset.missing); }); });

/* nothing saved yet */
function firstCard() {
  state([
    h('h2', null, 'Load the first numbers'),
    h('p', null, 'Nothing has been saved here yet. Choose the numbers file Claude prepared (', h('b', null, 'practice-health-numbers.json'), '). It holds counts and totals only, and it is checked before anything is saved.'),
    h('div', { class: 'ph-row' }, h('button', { class: 'ph-btn', type: 'button', on: { click: () => openSheet(true) } }, 'Choose the numbers file'))
  ]);
}

/* the database still has the older rules: Dr. A publishes the current file once (as for the other apps) */
function rulesCard() {
  const out = h('span', { class: 'ph-hint' }), note = h('p', { class: 'ph-hint' });
  const copy = h('button', { class: 'ph-btn', type: 'button' }, 'Copy the new rules');
  const check = h('button', { class: 'ph-btn ph-quiet', type: 'button' }, 'Check again');
  copy.addEventListener('click', async () => {
    out.textContent = 'Getting the rules\u2026';
    try {
      const r = await fetch('nlo-cases-src/firestore.rules?cb=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const text = (await r.text()).replace(/__OWNER_EMAIL__/g, PH.me.email);
      if (text.indexOf('rules_ph_1') < 0 || text.indexOf('rules_onb_1') < 0) throw new Error('that file doesn\u2019t have Practice Health\u2019s part yet');
      let ok = false;
      try { await navigator.clipboard.writeText(text); ok = true; } catch (e) { }
      out.textContent = ok ? 'Copied. Now paste it in the console.' : 'Couldn\u2019t copy by itself: select everything in the box below and copy it.';
      if (!ok && !$('phRulesBox')) { const ta = h('textarea', { class: 'ph-box', id: 'phRulesBox', rows: 6, readOnly: true }); ta.value = text; note.before(ta); }
    } catch (x) { out.textContent = 'Couldn\u2019t get the rules: ' + ((x && x.message) || x); }
  });
  check.addEventListener('click', async () => {
    note.textContent = 'Checking\u2026';
    try { await PH.fs.disableNetwork(); await PH.fs.enableNetwork(); } catch (e) { }   /* (a fresh connection: one opened before Publish can keep the older rules for a few minutes) */
    try { if (await PH.rulesLive()) loadAll(); else note.textContent = 'Not yet. The database still has the older rules (it can take a few minutes after Publish).'; }
    catch (x) { note.textContent = 'Can\u2019t reach the database: ' + PH.errText(x); }
  });
  state([
    h('h2', null, 'One step first: publish the database rules'),
    h('p', null, 'The updated rules add Practice Health\u2019s part: its numbers can be read and saved by your login only. Every other app\u2019s part stays as it is.'),
    h('ol', null,
      h('li', null, copy, ' ', out),
      h('li', null, h('a', { href: 'https://console.firebase.google.com/project/nlo-cases/firestore', target: '_blank', rel: 'noopener' }, 'Open the Firebase console (nlo-cases)'), ', then ', h('b', null, 'Firestore Database'), ' in the left menu and the ', h('b', null, 'Rules'), ' tab'),
      h('li', null, 'Select all, paste, ', h('b', null, 'Publish'))),
    h('div', { class: 'ph-row' }, check),
    note
  ]);
}

/* ---------- Update numbers ---------- */
let sheetBack = null;
function closeSheet() { $('sheet').hidden = true; $('sheetBody').replaceChildren(); if (sheetBack && sheetBack.focus) sheetBack.focus(); sheetBack = null; }
function setRow(id, extra) {
  const spec = PH_SETS[id], d = phDocs[id];
  return h('li', { class: 'ph-set' },
    h('span', { class: 'ph-set-name' }, spec.name, extra ? ' ' : null, extra || null),
    h('span', { class: 'ph-set-from' }, spec.from + '. ' + spec.feeds + '.'),
    h('span', { class: 'ph-set-when' }, d ? [h('b', null, d.asOf ? 'Through ' + phDay(d.asOf) : d.n + ' rows'), 'saved ' + phWhen(d.up)] : h('span', { class: 'ph-pill ph-none' }, 'Not loaded')));
}
function openSheet(pick) {
  sheetBack = document.activeElement;
  const body = $('sheetBody');
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
  const choose = h('button', { class: 'ph-btn', type: 'button', on: { click: () => file.click() } }, 'Choose a numbers file');
  const list = h('ul', { class: 'ph-sets' }, Object.keys(PH_SETS).map((id) => setRow(id)));
  const review = h('div');
  file.addEventListener('change', async () => {
    const f = file.files && file.files[0];
    file.value = '';
    if (!f) return;
    if (f.size > 8e6) { review.replaceChildren(h('ul', { class: 'ph-problems' }, h('li', null, 'That file is too large to be a numbers file.'))); return; }
    reviewFile(await f.text(), f.name, review, list, choose);
  });
  body.replaceChildren(
    h('p', { class: 'ph-hint' }, 'Each set of numbers below is kept on the NLO Cases system, where only your login can read it. Loading a newer file replaces a set; the copy it replaces is kept, so it can be put back.'),
    h('div', { class: 'ph-row' }, choose, file),
    review, list,
    h('p', { class: 'ph-hint' }, 'Counts and totals only: a file with any other kind of column is refused. Reading Edge\u2019s report PDFs right here (Manual upload) is the next piece to be built.'));
  $('sheet').hidden = false;
  $('sheetClose').focus();
  if (pick === true) file.click();
}
function reviewFile(text, name, review, list, choose) {
  const got = phReadFile(text);
  const parts = [];
  if (got.errors.length) parts.push(h('ul', { class: 'ph-problems' }, got.errors.map((e) => h('li', null, e))));
  if (got.sets.length && !got.errors.length) {
    const save = h('button', { class: 'ph-btn', type: 'button' }, 'Save ' + got.sets.length + (got.sets.length === 1 ? ' set' : ' sets') + ' of numbers');
    const said = h('span', { class: 'ph-hint' });
    save.addEventListener('click', async () => {
      save.disabled = true; choose.disabled = true; said.textContent = 'Saving\u2026';
      try {
        const done = await PHStore.save(PH.fs, PH.me.sid, got.sets, 'file');
        phDocs = await PHStore.load(PH.fs);
        closeSheet();
        show();
        toast(done.saved.length ? 'Saved ' + done.saved.length + (done.saved.length === 1 ? ' set' : ' sets') + ' of numbers' + (done.same.length ? ' (' + done.same.length + ' unchanged)' : '') : 'Those numbers were already saved');
      } catch (x) {
        save.disabled = false; choose.disabled = false;
        said.textContent = 'Not everything was saved: ' + PH.errText(x) + ' Nothing was lost. Try again.';
        try { phDocs = await PHStore.load(PH.fs); } catch (e) { }
      }
    });
    parts.push(h('p', null, h('b', null, name), ' reads fine. It holds:'));
    parts.push(h('ul', { class: 'ph-sets' }, got.sets.map((s) => {
      const d = phDocs[s.id];
      return h('li', { class: 'ph-set' },
        h('span', { class: 'ph-set-name' }, PH_SETS[s.id].name, ' ', h('span', { class: 'ph-pill ph-new' }, d ? 'Replaces the saved set' : 'New')),
        h('span', { class: 'ph-set-from' }, s.rows.length + (s.rows.length === 1 ? ' row' : ' rows') + (d ? ' (saved now: ' + d.n + ')' : '') + '.'),
        h('span', { class: 'ph-set-when' }, s.asOf ? h('b', null, 'Through ' + phDay(s.asOf)) : null));
    })));
    parts.push(h('div', { class: 'ph-row' }, save, said));
    list.hidden = true;
  } else if (got.errors.length) {
    parts.push(h('p', { class: 'ph-hint' }, 'Nothing was saved.'));
    list.hidden = false;
  }
  review.replaceChildren.apply(review, parts);
}

/* ---------- start ---------- */
function boot() {
  $('gateForm').addEventListener('submit', onSignIn);
  $('phLock').addEventListener('click', () => PH.lock('Locked. Sign in to continue.'));
  $('phUpdate').addEventListener('click', () => openSheet(false));
  $('sheetClose').addEventListener('click', closeSheet);
  $('sheet').addEventListener('click', (ev) => { if (ev.target === $('sheet')) closeSheet(); });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !$('sheet').hidden) closeSheet(); });
  gate(PH.lockMsg());
}
