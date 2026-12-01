/* NLO X-Ray Reader - the page. Talks only to the app on this PC (same origin); loads nothing else. */
'use strict';
(() => {
  // ------------------------------------------------------------------ helpers
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const enc = encodeURIComponent;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmtDate = (d) => {
    if (!d) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
    return m ? `${+m[2]}/${+m[3]}/${m[1]}` : d;
  };
  const fmtVal = (m) => {
    if (m.value == null) return '';
    const v = Number(m.value).toFixed(1);
    const signed = m.signed != null ? m.signed : (m.unit === 'mm' && m.group !== 'Lengths');
    const sign = signed && m.value > 0 ? '+' : '';
    return `${sign}${v}${m.unit === '°' ? '°' : ' ' + m.unit}`;
  };
  const statusWord = (s) => ({ new: 'to trace', traced: 'to confirm', confirmed: 'confirmed' }[s] || s);
  const lab = (c) => (S.lm[c] && S.lm[c].label) || c;      // a point's name on screen (Baccetti's for the vertebrae)
  const GROUP_COLORS = { cranial: '#8FB4FF', maxilla: '#64F4C9', mandible: '#FF8C7A', teeth: '#F6C453', soft: '#FF9BD2', cvm: '#C7A6FF' };
  const LINE_COLORS = { SN: '#8FB4FF', FH: '#64F4C9', NA: '#F6AF24', NB: '#F6AF24', MP: '#FF8C7A', PP: '#64F4C9', U1: '#FFFFFF',
    L1: '#FFFFFF', 'E-line': '#FF9BD2', OP: '#9DD9FF', Ramus: '#B8C2D3' };
  const LONG = new Set(['SN', 'FH', 'MP', 'PP', 'OP']);    // lines drawn past their end points
  // a line's end: a point, or "A+B" for the point midway between two (the incisor overlap, where the occlusal plane
  // runs to from the molars)
  function endOf(P, code) {
    if (!code.includes('+')) return P[code] || null;
    const [a, b] = code.split('+');
    return P[a] && P[b] ? { x: (P[a].x + P[b].x) / 2, y: (P[a].y + P[b].y) / 2 } : null;
  }
  function tplOf(T, code) {                 // the same in the textbook template ([x, y] mm)
    if (!code.includes('+')) return T[code];
    const [a, b] = code.split('+');
    return [(T[a][0] + T[b][0]) / 2, (T[a][1] + T[b][1]) / 2];
  }

  const S = {
    defs: null, lm: {}, order: [], status: null, cases: [], q: '',
    case: null, analysis: null, img: null, filtered: null, dpr: 1,
    view: { scale: 1, tx: 0, ty: 0 }, fitScale: 1,
    bright: 100, contrast: 100, invert: false, labels: true, lines: true, follow: true,
    mode: 'idle', anchorIdx: 0, anchorPts: {}, cur: null,
    pending: {}, saveTimer: 0, saving: null, undo: [], ruler: [], prevMode: null,
    ptr: null, hover: null, hoverPt: null, tips: true, space: false, raf: 0, settings: null, setTab: 'learn',
    // the magnifying glass: off until a right-click on the x-ray (gone again once the point is placed), or kept on with
    // the Loupe button / M
    loupeKeep: (() => { try { return localStorage.getItem('xr.loupeKeep') === '1'; } catch (e) { return false; } })(),
    loupePeek: false,
    outlines: (() => { try { return localStorage.getItem('xr.outlines') !== '0'; } catch (e) { return true; } })(),
    mouse: null, series: [],
  };
  const loupeOn = () => S.loupeKeep || S.loupePeek;

  // ------------------------------------------------------------------ server
  let passPromise = null;
  async function api(path, opts = {}) {
    const o = { headers: {}, ...opts };
    if (o.body !== undefined && !(o.body instanceof FormData)) {
      o.headers['Content-Type'] = 'application/json';
      o.body = JSON.stringify(o.body);
    }
    const r = await fetch(path, o);
    if (r.status === 401) {
      await askPasscode();
      return api(path, opts);
    }
    let data = null;
    try { data = await r.json(); } catch (e) { data = null; }
    if (!r.ok) throw new Error((data && data.detail) || r.statusText || 'request failed');
    return data;
  }

  function askPasscode() {
    if (passPromise) return passPromise;
    passPromise = new Promise((resolve) => {
      const dlg = $('#dlgPass');
      $('#passErr').textContent = '';
      $('#passIn').value = '';
      const onClose = async () => {
        try {
          const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: $('#passIn').value }) });
          if (r.ok) { dlg.removeEventListener('close', onClose); passPromise = null; resolve(); return; }
          $('#passErr').textContent = 'That passcode is not right.';
        } catch (e) { $('#passErr').textContent = 'Could not reach the app.'; }
        dlg.showModal();
      };
      dlg.addEventListener('close', onClose);
      dlg.addEventListener('cancel', (e) => e.preventDefault());
      dlg.showModal();
      $('#passIn').focus();
    });
    return passPromise;
  }

  let toastTimer = 0;
  function toast(msg, err = false, ms = 3800) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.toggle('err', !!err);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }

  function ask(title, text, yes = 'OK') {
    return new Promise((resolve) => {
      const d = $('#dlgAsk');
      $('#askTitle').textContent = title;
      $('#askText').textContent = text;
      $('#askYes').textContent = yes;
      const done = () => { d.removeEventListener('close', done); resolve(d.returnValue === 'yes'); };
      d.addEventListener('close', done);
      d.returnValue = '';
      d.showModal();
    });
  }

  // ------------------------------------------------------------------ boot
  async function boot() {
    try {
      const h = await (await fetch('/api/hello')).json();
      $('#verLine').textContent = `Version ${h.version}`;
      if (h.passcode && !h.signed_in) await askPasscode();
    } catch (e) { /* the api() calls below report it */ }
    S.defs = await api('/api/defs');
    for (const l of S.defs.landmarks) S.lm[l.code] = l;
    S.order = S.defs.landmarks.map((l) => l.code);
    wire();
    await Promise.all([refreshStatus(), refreshCases()]);
    const m = /case=([\w-]+)/.exec(location.hash);
    if (m) openCase(m[1]).catch(() => showWelcome());
    setInterval(refreshStatus, 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshStatus(); });
  }

  // the build this page was loaded with; when the PC's app is updated, open pages offer a reload
  const PAGE_BUILD = (document.querySelector('meta[name="build"]') || {}).content || '';

  async function refreshStatus() {
    try { S.status = await api('/api/status'); } catch (e) { return; }
    if (PAGE_BUILD && S.status.build && S.status.build !== PAGE_BUILD) $('#updBar').hidden = false;
    renderLearnLine();
    const wt = $('#welcomeTrace');
    if (wt && S.status.model) wt.textContent = 'The app places the points itself. Click where any point really belongs, or press Enter when it is right.';
  }

  async function refreshCases() {
    try { S.cases = await api('/api/cases'); } catch (e) { toast(e.message, true); return; }
    renderCases();
  }

  // ------------------------------------------------------------------ sidebar
  function renderCases() {
    const q = S.q.trim().toLowerCase();
    const rows = S.cases.filter((c) => !q || c.name.toLowerCase().includes(q) || (c.taken || '').includes(q) || fmtDate(c.taken).includes(q));
    $('#caseCount').textContent = S.cases.length ? `(${S.cases.length})` : '';
    $('#caseList').innerHTML = rows.map((c) => `
      <button class="case${S.case && S.case.id === c.id ? ' active' : ''}" data-id="${esc(c.id)}" type="button" title="${esc(c.name)}">
        <img src="/api/cases/${enc(c.id)}/thumb" alt="" loading="lazy">
        <span class="meta"><span class="nmRow"><span class="nm">${esc(c.name)}</span><span class="pill ${esc(c.status)}">${statusWord(c.status)}</span></span>
        <span class="sub">${esc(fmtDate(c.taken) || 'no date')}${c.age != null ? ' · ' + c.age + ' y' : ''}${c.stage ? ' · ' + esc(c.stage) : ''}</span></span>
      </button>`).join('') || `<div class="empty" style="color:#8EA0BE;padding:8px 12px">${S.cases.length ? 'Nothing matches.' : 'No x-rays yet.'}</div>`;
  }

  function renderLearnLine() {
    const st = S.status;
    if (!st) return;
    const L = st.learning || {};
    const el = $('#learnLine');
    if (L.running) {
      const p = L.progress || {};
      const pct = p.steps ? Math.round(100 * (p.step || 0) / p.steps) : 0;
      el.innerHTML = `<b>Learning now</b> from ${st.confirmed} tracings… ${pct}%<div class="learnBar"><div style="width:${pct}%"></div></div>`;
    } else if (st.model) {
      const m = st.model;
      const n = st.confirmed, need = st.min_cases;
      const acc = m.mre != null ? (m.checked_on === 'yours' && m.mre_face != null ? `about ${esc((+m.mre_face).toFixed(1))} mm off on your ${esc(m.n_val)} confirmed x-rays${m.mre_cvm != null ? ` (vertebrae ${esc((+m.mre_cvm).toFixed(0))} mm)` : ''}` : `about ${esc((+m.mre).toFixed(1))} mm off on ${m.checked_on === 'yours' ? `your ${esc(m.n_val)} confirmed x-rays` : 'public x-rays (not yet checked on yours)'}`) : '';
      if (m.base) {
        const tried = L.outcome === 'rejected' ? '<br>Tuning to your tracings did not beat it yet' : (n < need ? `<br>Tuned to you at ${need} confirmed tracings (${n} so far)` : '<br>Tunes to your tracings this evening');
        el.innerHTML = `<b>Places points itself</b> · starting network<br>${acc}${tried}`;
      } else {
        el.innerHTML = `<b>Places points itself</b> · v${esc(m.version)}${m.tuned ? ', tuned to you' : ''}<br>${acc}`;
      }
    } else {
      const n = st.confirmed, need = st.min_cases;
      // a round that ran and was turned down must not read as "still counting"
      el.innerHTML = (L.outcome === 'rejected' || L.outcome === 'error') && n >= need
        ? `<b>Not placing points yet</b><br>${esc(L.message || 'The last learning round was not good enough.')}`
        : `<b>Learning:</b> ${n} of ${need} confirmed tracings<div class="learnBar"><div style="width:${Math.min(100, 100 * n / need)}%"></div></div>`;
    }
    if (st.to_check) el.innerHTML += `<br><button class="linkBtn" id="learnCheck" type="button" style="color:#FFD08A">${st.to_check} confirmed x-ray${st.to_check > 1 ? 's have' : ' has'} a point to check</button>`;
    const lc = $('#learnCheck');
    if (lc) lc.onclick = () => openSettings('learn');
  }

  function showWelcome() {
    S.case = null;
    $('#caseView').hidden = true;
    $('#welcome').hidden = false;
    history.replaceState(null, '', location.pathname);
    renderCases();
  }

  // ------------------------------------------------------------------ import
  async function importFiles(files) {
    files = [...files].filter((f) => f && f.size);
    if (!files.length) return;
    if (files.some((f) => /\.xlsx?$/i.test(f.name))) {        // iOrtho's report among them: an iOrtho import
      openImport(null);
      runImport(files);
      return;
    }
    const fd = new FormData();
    for (const f of files) fd.append('files', f, f.name);
    toast(`Reading ${files.length} file${files.length > 1 ? 's' : ''}…`, false, 20000);
    let res;
    try { res = await api('/api/cases', { method: 'POST', body: fd }); } catch (e) { toast(e.message, true); return; }
    const ok = res.filter((r) => r.id);
    const bad = res.filter((r) => r.error);
    await refreshCases();
    if (bad.length) toast(bad.map((b) => `${b.name}: ${b.error}`).join(' · '), true, 8000);
    else if (ok.length > 1) toast(`${ok.length} x-rays added. Opening the first.`);
    else $('#toast').classList.remove('show');
    if (ok.length) {
      if (ok[0].duplicate && ok.length === 1) toast(`${ok[0].name} was already here - opened it.`);
      await openCase(ok[0].id, { fresh: !ok[0].duplicate });
    }
  }

  // ------------------------------------------------------------------ importing iOrtho tracings
  let impCase = null;          // null: new x-rays; a case id: iOrtho's tracing for that x-ray
  let impWaiting = [];         // files of a set that is not complete yet: sent again with the next drop
  let impFiles = [];           // the files of the last import (for "Replace it with iOrtho's tracing")
  let impRows = [];            // what the last import said, row by row
  function openImport(caseId) {
    impCase = caseId;
    impWaiting = []; impFiles = []; impRows = [];
    $('#impLead').innerHTML = caseId
      ? 'Drop <b>iOrtho\'s traced image</b> (the one with the dots) and <b>iOrtho\'s Excel report</b> (.xlsx) for this x-ray. iOrtho\'s points replace the ones placed here.'
      : 'For each patient: the <b>x-ray itself</b> (DICOM or JPG, without the tracing - not needed when the x-ray is already in the app), <b>iOrtho\'s traced image</b> (with the dots) and <b>iOrtho\'s Excel report</b> (.xlsx). Together or one after another; several patients at once is fine when the files are named after the patient.';
    $('#impOut').innerHTML = '';
    if (!$('#dlgImport').open) $('#dlgImport').showModal();
  }

  const fileKey = (f) => `${f.name}|${f.size}`;

  async function runImport(dropped) {
    dropped = [...dropped].filter((f) => f && f.size);
    if (!dropped.length) return;
    const seen = new Set(dropped.map(fileKey));
    const files = [...dropped, ...impWaiting.filter((f) => !seen.has(fileKey(f)))];
    impWaiting = [];
    const fd = new FormData();
    for (const f of files) fd.append('files', f, f.name);
    fd.append('confirm', $('#impConfirm').checked ? 'true' : 'false');
    const out = $('#impOut');
    out.innerHTML = '<p class="empty"><span class="spin"></span>Reading the files and laying iOrtho\'s tracing onto the x-ray - a few seconds a patient…</p>';
    try {
      if (impCase) {
        await flushSave();
        const r = await api(`/api/cases/${enc(impCase)}/iortho`, { method: 'POST', body: fd });
        impRows = [r.result];
        if (S.case && S.case.id === impCase) { applyServer(r, true); S.undo = []; startTracing(); }
      } else {
        const r = await api('/api/import/iortho', { method: 'POST', body: fd });
        impRows = [...(r.results || []), ...(r.errors || []).map((e) => ({ name: e.name, error: e.error }))];
      }
    } catch (e) {
      const partial = /Excel report|together/.test(e.message);      // a file still to come: keep what is here
      if (partial) impWaiting = files;
      out.innerHTML = `<div class="notes">${esc(e.message)}${partial ? ` ${files.length > 1 ? 'The files dropped so far are' : `<b>${esc(files[0].name)}</b> is`} kept - drop the rest.` : ''}</div>`;
      return;
    }
    impFiles = files;
    const waiting = new Set(impRows.flatMap((r) => r.waiting || []));
    impWaiting = files.filter((f) => waiting.has(f.name));
    renderImport();
    refreshCases();
    refreshStatus();
  }

  function renderImport() {
    const out = $('#impOut');
    const openBtn = (r) => (impCase || !r.id ? '' : `<button class="small" type="button" data-open="${esc(r.id)}">Open</button>`);
    const row = (r, i) => {
      if (r.skipped) {
        return `<div class="impRow"><span class="who">${esc(r.name || '')} <span class="pill confirmed">confirmed</span></span>
          <span class="what">${esc(r.skipped)}${r.replaceable ? ` <button class="linkBtn" type="button" data-replace="${i}">Replace it with iOrtho's tracing</button>` : ''}</span>${openBtn(r)}</div>`;
      }
      if (r.error) {
        return `<div class="impRow"><span class="who">${esc(r.name || '')}</span><span class="what ${r.waiting ? 'wait' : 'err'}">${esc(r.error)}${r.id && !impCase ? ' The x-ray itself was added - it can be traced here.' : ''}</span>${openBtn(r)}</div>`;
      }
      const doubt = (r.unverified || []).length ? ` · to check: ${esc(r.unverified.join(', '))}` : '';
      return `<div class="impRow"><span class="who">${esc(r.name || '(no name)')} ${r.confirmed ? '<span class="pill confirmed">confirmed</span>' : ''}</span>
        <span class="what"><span class="ok">${r.verified} points</span> reproduce iOrtho's numbers (${r.checks_ok} of ${r.checks} checks)${doubt}</span>
        ${openBtn(r)}${r.vertebrae === 'placed' ? '<span class="what wait">Vertebrae placed from your average tracing (iOrtho does not trace them) - check them, then confirm.</span>' : ''}${r.scale_note ? `<span class="what wait">${esc(r.scale_note)}</span>` : ''}</div>`;
    };
    out.innerHTML = impRows.map(row).join('')
      + (impRows.some((r) => !r.error && !r.skipped && !r.confirmed) ? '<p class="hint">Open each one, look the points over and press Confirm tracing - then it is a lesson for the app.</p>' : '');
    for (const b of $$('button[data-open]', out)) b.onclick = () => { $('#dlgImport').close(); openCase(b.dataset.open).catch((e) => toast(e.message, true)); };
    for (const b of $$('button[data-replace]', out)) b.onclick = () => replaceWithIortho(+b.dataset.replace, b);
  }

  async function replaceWithIortho(i, btn) {
    const r = impRows[i];
    const files = impFiles.filter((f) => (r.files || []).includes(f.name));
    if (files.length < 2) { toast('Drop iOrtho\'s files again to replace it.', true); return; }
    const fd = new FormData();
    for (const f of files) fd.append('files', f, f.name);
    fd.append('confirm', $('#impConfirm').checked ? 'true' : 'false');
    fd.append('replace', 'true');
    btn.disabled = true;
    btn.textContent = 'Replacing…';
    try {
      if (S.case && S.case.id === r.id) await flushSave();
      const res = await api(`/api/cases/${enc(r.id)}/iortho`, { method: 'POST', body: fd });
      impRows[i] = res.result;
      if (S.case && S.case.id === r.id) { applyServer(res, true); S.undo = []; startTracing(); }
      refreshCases();
      refreshStatus();
    } catch (e) { toast(e.message, true); }
    renderImport();
  }

  // ------------------------------------------------------------------ open a case
  async function openCase(id, { fresh = false } = {}) {
    await flushSave();
    S.filled = false;
    S.toldLearn = false;
    S.correcting = false;
    const r = await api(`/api/cases/${enc(id)}`);
    S.case = r.case;
    S.analysis = r.analysis;
    S.undo = [];
    S.pending = {};
    S.mode = 'idle';
    S.cur = null;
    S.ruler = [];
    history.replaceState(null, '', '#case=' + id);
    $('#welcome').hidden = true;
    $('#caseView').hidden = false;
    renderCases();
    $('#compareBtn').hidden = true;
    S.series = [];
    renderAll();
    loadImage();
    refreshSeries();
    if (fresh || !S.case.details_confirmed) await openDetails(true);
    startTracing();
  }

  function loadImage() {
    S.img = null;
    S.filtered = null;
    $('#vLoading').hidden = false;
    $('#vLoading').textContent = 'Loading the x-ray…';
    const id = S.case.id;
    const im = new Image();
    im.onload = () => {
      if (!S.case || S.case.id !== id) return;
      S.img = im;
      $('#vLoading').hidden = true;
      rebuildFiltered();
      fit();
      focusCurrent(false);
    };
    im.onerror = () => { $('#vLoading').textContent = 'Could not load the image.'; };
    im.src = `/api/cases/${enc(id)}/image?v=${enc(S.case.updated || '')}`;
  }

  // the points this tracing is checked with: a skipped group left out, and the facial-thirds points only once they are
  // on the x-ray (an x-ray traced before them, or imported from iOrtho, is complete without them)
  function required() {
    const sk = new Set(S.case.skipped || []);
    const lm = S.case.landmarks || {};
    return S.order.filter((c) => !sk.has(S.lm[c].group) && (!S.lm[c].optional || lm[c]));
  }

  const missingThirds = () => !(S.case.skipped || []).includes('soft')
    && S.order.some((c) => S.lm[c].optional && !(S.case.landmarks || {})[c]);

  // Tr, G', Stms, Stmi and Me' on an x-ray traced without them: placed where the average tracing puts them, then checked
  async function addThirds() {
    if (S.case.status === 'confirmed' && !await ask('Add the forehead and facial-thirds points?',
      "The tracing is reopened while you place the top of the forehead (Tr), G', Stms, Stmi and Me' (they start where your average tracing puts them). Confirm it again afterwards.",
      'Reopen and add')) return;
    await flushSave();
    try {
      applyServer(await api(`/api/cases/${enc(S.case.id)}/fill?optional=true`, { method: 'POST' }), true);
    } catch (e) { toast(e.message, true); return; }
    const lm = S.case.landmarks || {};
    const first = S.order.find((c) => S.lm[c].optional && lm[c] && lm[c].by !== 'doctor');
    if (first) { S.cur = first; S.mode = 'review'; S.correcting = false; renderAll(); draw(); focusCurrent(); }
    refreshCases();
  }

  function nextUnreviewed(from) {
    const req = required();
    const lm = S.case.landmarks || {};
    const start = from ? req.indexOf(from) + 1 : 0;
    for (let i = 0; i < req.length; i++) {
      const c = req[(start + i) % req.length];
      if (!lm[c] || lm[c].by !== 'doctor') return c;
    }
    return null;
  }

  function nextInOrder(code) {
    const req = required();
    const i = req.indexOf(code);
    return i >= 0 && i < req.length - 1 ? req[i + 1] : null;
  }

  function startTracing() {
    S.walkAll = false;
    S.correcting = false;
    const c = S.case;
    const n = Object.keys(c.landmarks || {}).length;
    if (c.status === 'confirmed') { S.mode = 'done'; S.cur = null; }
    else if (!n) {
      if (S.status && S.status.model) { autoTrace(); return; }
      S.mode = 'anchors'; S.anchorIdx = 0; S.anchorPts = {};
    } else {
      // a point added to the app since this x-ray was traced (or switched back on): place it from the others first
      const missing = required().filter((k) => !(c.landmarks || {})[k]);
      if (missing.length && n >= 4 && !S.filled) { S.filled = true; fillMissing(); return; }
      S.cur = nextUnreviewed(null);
      S.mode = S.cur ? 'review' : 'done';
    }
    renderTrace();
    draw();
    focusCurrent();
  }

  async function fillMissing() {
    try {
      applyServer(await api(`/api/cases/${enc(S.case.id)}/fill`, { method: 'POST' }), true);
    } catch (e) { toast(e.message, true); }
    startTracing();
  }

  async function autoTrace() {
    await flushSave();
    S.mode = 'busy';
    renderTrace();
    setHint('Placing the points…');
    try {
      const r = await api(`/api/cases/${enc(S.case.id)}/auto`, { method: 'POST' });
      applyServer(r, true);
      S.cur = nextUnreviewed(null);
      S.mode = S.cur ? 'review' : 'done';
      const low = Object.values(S.case.landmarks).filter((v) => v.by === 'model' && v.conf != null && v.conf < 0.5).length;
      const avg = Object.values(S.case.landmarks).filter((v) => v.by === 'template').length;
      toast(`Points placed${avg ? ` (${avg} from your average tracing)` : ''}. ${low ? `${low} the app is unsure about are marked orange. ` : ''}Check each one: Enter if right, or click where it belongs.`, false, 6000);
    } catch (e) {
      toast(e.message, true);
      S.mode = 'anchors'; S.anchorIdx = 0; S.anchorPts = {};
    }
    renderTrace();
    draw();
    focusCurrent();
  }

  async function placeFromAnchors() {
    S.mode = 'busy';
    renderTrace();
    try {
      const r = await api(`/api/cases/${enc(S.case.id)}/anchors`, { method: 'POST', body: S.anchorPts });
      applyServer(r, true);
      S.cur = nextUnreviewed(null);
      S.mode = S.cur ? 'review' : 'done';
    } catch (e) {
      toast(e.message, true);
      S.mode = 'anchors'; S.anchorIdx = 0; S.anchorPts = {};
    }
    renderTrace();
    draw();
    focusCurrent();
  }

  async function restartTracing() {
    if (!await ask('Start over?', 'All points on this x-ray are cleared and you click S, N and Me again.', 'Start over')) return;
    const clear = {};
    for (const c of Object.keys(S.case.landmarks || {})) clear[c] = null;
    try {
      const r = await api(`/api/cases/${enc(S.case.id)}`, { method: 'PATCH', body: { landmarks: clear, status: 'reopen' } });
      applyServer(r, true);
    } catch (e) { toast(e.message, true); return; }
    S.undo = [];
    S.mode = 'anchors'; S.anchorIdx = 0; S.anchorPts = {}; S.cur = null;
    renderAll();
    draw();
  }

  // ------------------------------------------------------------------ editing points
  function setPoint(code, x, y, { advance = false, by = 'doctor', old } = {}) {
    const lm = S.case.landmarks;
    const prev = old !== undefined ? old : (lm[code] ? { ...lm[code] } : null);
    S.undo.push({ code, old: prev });
    if (S.undo.length > 300) S.undo.shift();
    lm[code] = { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, by, conf: null };
    S.pending[code] = lm[code];
    scheduleSave();
    if (S.case.status === 'confirmed' && !S.toldLearn) {
      S.toldLearn = true;
      toast('Saved. The tracing stays confirmed, and the app learns from the correction.', false, 6000);
    }
    if (advance) {
      S.cur = S.walkAll ? nextInOrder(code) : nextUnreviewed(code);
      if (!S.cur) { S.mode = 'done'; S.walkAll = false; fit(); } else focusCurrent();
    }
    renderTrace();
    draw();
  }

  function setPoints(moves, olds) {               // several points moved as one (a tooth): one step to undo
    const lm = S.case.landmarks;
    S.undo.push({ group: moves.map(([c], i) => ({ code: c, old: olds[i] })) });
    if (S.undo.length > 300) S.undo.shift();
    for (const [c, x, y] of moves) {
      lm[c] = { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, by: 'doctor', conf: null };
      S.pending[c] = lm[c];
    }
    scheduleSave();
    if (S.case.status === 'confirmed' && !S.toldLearn) {
      S.toldLearn = true;
      toast('Saved. The tracing stays confirmed, and the app learns from the correction.', false, 6000);
    }
    renderTrace();
    draw();
  }

  function acceptCurrent() {
    if (S.correcting) { endCorrecting(); return; }
    if (S.mode !== 'review' || !S.cur) return;
    const v = S.case.landmarks[S.cur];
    if (!v) return;
    endPeek();
    if (v.by === 'doctor') {                     // already checked: on to the next point, nothing to save
      S.cur = S.walkAll ? nextInOrder(S.cur) : nextUnreviewed(S.cur);
      if (!S.cur) { S.mode = 'done'; S.walkAll = false; fit(); } else focusCurrent();
      renderTrace(); draw();
      return;
    }
    setPoint(S.cur, v.x, v.y, { advance: true });
  }

  function goBack() {
    if (S.mode === 'anchors') {
      if (S.anchorIdx > 0) { S.anchorIdx--; delete S.anchorPts[S.defs.anchors[S.anchorIdx]]; renderTrace(); draw(); }
      return;
    }
    if (S.case.status === 'confirmed') { if (S.correcting) endCorrecting(); return; }
    const req = required();
    if (S.mode === 'done' && !S.cur) { S.cur = req[req.length - 1]; S.mode = 'review'; }
    else if (S.cur) { const i = req.indexOf(S.cur); S.cur = req[Math.max(0, i - 1)]; }
    renderTrace(); draw(); focusCurrent();
  }

  function selectPoint(code) {
    S.cur = code;
    S.correcting = S.case.status === 'confirmed';     // a confirmed tracing: the next click moves this point, then done
    S.mode = 'review';
    renderTrace(); draw();
  }

  function endCorrecting() {                          // back to the confirmed tracing; the view stays where it is
    S.mode = 'done'; S.cur = null; S.correcting = false;
    renderTrace(); draw();
  }

  function undo() {
    const u = S.undo.pop();
    if (!u) return toast('Nothing to undo.');
    if (u.group) {                                    // a tooth moved: its points back together
      for (const { code, old } of u.group) {
        if (old) S.case.landmarks[code] = old; else delete S.case.landmarks[code];
        S.pending[code] = old;
      }
      scheduleSave();
      renderTrace(); draw();
      return;
    }
    if (u.unit) {                                     // a molar: back where it was (or on the occlusal plane)
      const o = ((S.analysis && S.analysis.outlines) || []).find((q) => q.key === u.unit);
      if (o) { baseOf(o); o.handles = u.old.handles; o.adjusted = u.old.adjusted; }
      S.pendingContours = { ...(S.pendingContours || {}), [u.unit]: u.old.adjusted ? u.old.handles : null };
      scheduleSave();
      renderTrace(); draw();
      return;
    }
    if (u.contour) {                                  // an outline dot: back where it was (or drawn from the points)
      const o = ((S.analysis && S.analysis.outlines) || []).find((q) => q.key === u.contour);
      if (o) { o.ctrl = u.old.ctrl; o.adjusted = u.old.adjusted; }
      S.pendingContours = { ...(S.pendingContours || {}), [u.contour]: u.old.adjusted ? u.old.ctrl : null };
      scheduleSave();
      renderTrace(); draw();
      return;
    }
    if (u.old) S.case.landmarks[u.code] = u.old; else delete S.case.landmarks[u.code];
    S.pending[u.code] = u.old;
    scheduleSave();
    S.cur = u.code;
    if (S.case.status !== 'confirmed') S.mode = 'review';
    renderTrace(); draw();
  }

  function nudge(dx, dy) {
    if (!S.cur || !S.case.landmarks[S.cur]) return;
    const v = S.case.landmarks[S.cur];
    const k = 1 / S.view.scale;
    setPoint(S.cur, v.x + dx * k, v.y + dy * k, { by: 'doctor' });
  }

  function scheduleSave() {
    clearTimeout(S.saveTimer);
    S.saveTimer = setTimeout(flushSave, 350);
  }

  async function flushSave() {
    clearTimeout(S.saveTimer);
    if (S.saving) await S.saving;
    const p = S.pending, pc = S.pendingContours || {};
    if (!S.case || (!Object.keys(p).length && !Object.keys(pc).length)) return;
    S.pending = {};
    S.pendingContours = {};
    const id = S.case.id;
    const body = {};
    if (Object.keys(p).length) body.landmarks = p;
    if (Object.keys(pc).length) body.contours = pc;
    S.saving = (async () => {
      try {
        const r = await api(`/api/cases/${enc(id)}`, { method: 'PATCH', body });
        if (S.case && S.case.id === id) applyServer(r, false);
        const row = S.cases.find((c) => c.id === id);
        if (row && row.status !== r.case.status) { row.status = r.case.status; renderCases(); }
      } catch (e) {
        toast('Not saved: ' + e.message, true);
        if (S.case && S.case.id === id) { S.pending = { ...p, ...S.pending }; S.pendingContours = { ...pc, ...S.pendingContours }; }
      }
    })();
    await S.saving;
    S.saving = null;
  }

  function applyServer(r, takeLandmarks) {
    const local = S.case ? S.case.landmarks : null;
    S.case = r.case;
    S.analysis = r.analysis;
    if (!takeLandmarks && local) S.case.landmarks = { ...r.case.landmarks, ...local };
    for (const [k, v] of Object.entries(S.pendingContours || {})) {   // dots moved since this was sent: as moved
      const o = ((S.analysis && S.analysis.outlines) || []).find((q) => q.key === k);
      if (o && v && o.unit === 'handles') { baseOf(o); o.handles = v; o.adjusted = true; } else if (o && v) { o.ctrl = v; o.adjusted = true; }
    }
    renderAll();
    draw();
  }

  // ------------------------------------------------------------------ rendering the panels
  function renderAll() {
    if (!S.case) return;
    renderTop();
    renderTrace();
    renderSummary();
    renderAi();
    renderAndrews();
    renderCvm();
    renderMeasures();
  }

  function calText() {
    const c = S.case.calibration || {};
    if (!c.mm_per_px) return '';
    const src = String(c.source || '');
    const from = src.startsWith('nasion-rod ruler') ? ' · nasion-rod ruler' : src.startsWith('ruler on this x-ray') ? ' · your ruler'
      : src.startsWith('from iOrtho') ? ' · from iOrtho' : '';
    return `${(+c.mm_per_px).toFixed(4)} mm per pixel${from}`;
  }

  function renderTop() {
    const c = S.case;
    const p = c.patient || {};
    $('#pName').textContent = p.name || '(no name)';
    const age = S.analysis && S.analysis.age;
    const bits = [];
    bits.push(c.taken ? `X-ray ${fmtDate(c.taken)}` : 'X-ray date not set');
    if (age != null) bits.push(`${age} years`);
    if (p.sex) bits.push(p.sex === 'F' ? 'female' : 'male');
    if (p.chart) bits.push(`#${p.chart}`);
    $('#pSub').innerHTML = esc(bits.join(' · '));
    const pill = $('#pStatus');
    pill.className = 'pill ' + c.status;
    pill.textContent = statusWord(c.status);
    const confirmed = c.status === 'confirmed';
    $('#confirmBtn').hidden = confirmed;
    $('#reopenBtn').hidden = !confirmed;
    const prog = S.analysis ? S.analysis.progress : null;
    $('#confirmBtn').disabled = !(prog && prog.placed === prog.total && prog.total > 0);
    const cal = $('#vCal');
    const t = calText();
    const chk = S.analysis && S.analysis.calibration_check;
    cal.className = 'vCal' + (t && !chk ? '' : ' warn');
    cal.textContent = chk || (t ? t : 'Not calibrated: angles only - use Ruler');
    cal.title = (c.calibration && c.calibration.source) || 'Millimetre measurements need the pixel size. Use the Ruler on a known length.';
    $('#ageSub').textContent = age != null ? `${age} y at the x-ray` : '';
  }

  function minimap(code) {
    const T = S.defs.template;
    const minX = -45, maxX = 100, minY = -110, maxY = 76;          // up to the top of the forehead
    const W = 112, H = 120, pad = 5;
    const k = Math.min((W - 2 * pad) / (maxX - minX), (H - 2 * pad) / (maxY - minY));
    const P = (c) => { const t = tplOf(T, c); return [pad + (t[0] - minX) * k, pad + (maxY - t[1]) * k]; };
    let s = `<svg class="minimap" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
    for (const l of S.defs.lines) {
      const a = P(l.a), b = P(l.b);
      s += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#C3C9D0" stroke-width="0.8"/>`;
    }
    for (const o of S.defs.outlines) {
      s += `<polyline fill="none" stroke="#C3C9D0" stroke-width="0.8" points="${o.map((c) => P(c).join(',')).join(' ')}"/>`;
    }
    for (const c of S.order) {
      const [x, y] = P(c);
      s += `<circle cx="${x}" cy="${y}" r="1.3" fill="#969FAB"/>`;
    }
    if (code && T[code]) {
      const [x, y] = P(code);
      s += `<circle cx="${x}" cy="${y}" r="6" fill="none" stroke="#FA624D" stroke-width="1.4"/><circle cx="${x}" cy="${y}" r="2.6" fill="#FA624D"/>`;
    }
    return s + '</svg>';
  }

  // ------------------------------------------------------------------ where a point goes: a diagram and close-ups
  // C2-C4 laid out as in Fig. 2 of Baccetti, Franchi & McNamara (2002), facing right (the front of the neck to the
  // right), in a 200 x 325 box: C2 one tapering outline (body and dens), C3 and C4 nearly rectangular; each lower
  // border with the line joining its two ends and the deepest point's distance from it (C2Conc, C3Conc, C4Conc)
  const VERT_PTS = {
    C2lp: [50, 102], C2d: [92, 92], C2la: [138, 102],
    C3up: [55, 138], C3ua: [135, 141], C3lp: [58, 203], C3d: [99, 191], C3la: [142, 203],
    C4up: [61, 239], C4ua: [142, 242], C4lp: [65, 306], C4d: [104, 293], C4la: [145, 306],
  };
  const VERT_SHAPES = [
    'M 50 102 C 44 84 36 48 36 26 C 36 10 44 4 54 5 C 64 6 72 12 78 22 L 138 102 Q 90 82 50 102 Z',
    'M 55 138 L 132 140 Q 136 141 136 145 L 142 203 Q 98 179 58 203 Z',
    'M 61 239 L 139 241 Q 143 242 143 246 L 145 306 Q 103 280 65 306 Z',
  ];
  const VERT_LOWER = { C2: ['C2lp', 'C2d', 'C2la'], C3: ['C3lp', 'C3d', 'C3la'], C4: ['C4lp', 'C4d', 'C4la'] };

  function whereCode() {
    if (!S.case || !S.defs) return null;
    if (S.mode === 'anchors') return S.defs.anchors[S.anchorIdx] || null;
    return S.mode === 'review' ? S.cur : null;
  }

  function vertebraeDiagram(code) {
    const left = S.case && S.case.facing === 'left';
    let s = '<svg class="tall" viewBox="0 0 200 325" aria-hidden="true">';
    s += `<g${left ? ' transform="translate(200,0) scale(-1,1)"' : ''}>`;
    for (const d of VERT_SHAPES) s += `<path d="${d}" fill="#E8ECF2" stroke="#7E8796" stroke-width="1.4"/>`;
    for (const [v, [ca, cd, cb]] of Object.entries(VERT_LOWER)) {
      // the line joining the two ends of the lower border, and the deepest point's distance from it
      const a = VERT_PTS[ca], d = VERT_PTS[cd], b = VERT_PTS[cb];
      const t = ((d[0] - a[0]) * (b[0] - a[0]) + (d[1] - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2);
      const f = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
      const col = code.startsWith(v) ? '#C2820A' : '#9AA3AF';
      s += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${col}" stroke-width="1.2" stroke-dasharray="2 2.5"/>`;
      s += `<line x1="${d[0]}" y1="${d[1]}" x2="${f[0].toFixed(1)}" y2="${f[1].toFixed(1)}" stroke="${col}" stroke-width="1.2" stroke-dasharray="2 2.5"/>`;
    }
    s += '</g>';
    const X = (x) => (left ? 200 - x : x);
    for (const [name, x, y] of [['C2', 60, 62], ['C3', 99, 168], ['C4', 104, 269]]) {
      s += `<text x="${X(x)}" y="${y}" text-anchor="middle" font-size="12" font-weight="700" fill="#C3C9D0">${name}</text>`;
    }
    for (const [c, [x0, y]] of Object.entries(VERT_PTS)) {
      const x = X(x0);
      const cur = c === code;
      if (cur) s += `<circle cx="${x}" cy="${y}" r="7.5" fill="none" stroke="#FA624D" stroke-width="1.8"/>`;
      s += `<circle cx="${x}" cy="${y}" r="${cur ? 3.4 : 2.8}" fill="${cur ? '#FA624D' : '#3E4A5B'}"/>`;
      // where the paper puts the names: the deepest point's above it, the upper ends above and outside, the lower
      // ends below and outside
      const deep = /^C\dd$/.test(c), upper = /u[pa]$/.test(c);
      const back = /(lp|up)$/.test(c);
      const outLeft = back !== left;
      let lx, ly, anchor;
      if (deep) { lx = x; ly = y - 7; anchor = 'middle'; }
      else if (upper) { lx = outLeft ? x - 4 : x + 4; ly = y - 4; anchor = outLeft ? 'end' : 'start'; }
      else { lx = outLeft ? x + 4 : x - 4; ly = y + 13; anchor = outLeft ? 'end' : 'start'; }
      s += `<text x="${lx}" y="${ly}" text-anchor="${anchor}" font-size="${cur ? 11 : 9.5}" font-weight="${cur ? 700 : 600}" fill="${cur ? '#D8412E' : '#33404F'}">${esc(lab(c))}</text>`;
    }
    s += `<text x="${left ? 196 : 4}" y="10" font-size="8" fill="#969FAB" text-anchor="${left ? 'end' : 'start'}">back</text>`;
    s += `<text x="${left ? 4 : 196}" y="10" font-size="8" fill="#969FAB" text-anchor="${left ? 'start' : 'end'}">front (face)</text>`;
    return s + '</svg>';
  }

  // the other points: the region of the point's group, zoomed from the textbook tracing, its points named
  function regionMap(code) {
    const T = S.defs.template;
    const grp = S.defs.groups.find((g) => g.codes.includes(code));
    const codes = grp ? grp.codes : [code];
    const left = S.case && S.case.facing === 'left';
    const P0 = (c) => { const t = tplOf(T, c); return [left ? -t[0] : t[0], -t[1]]; };
    const xs = codes.map((c) => P0(c)[0]), ys = codes.map((c) => P0(c)[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const half = Math.max(24, (Math.max(...xs) - Math.min(...xs)) / 2 + 14, (Math.max(...ys) - Math.min(...ys)) / 2 + 14);
    const k = 100 / half;
    const P = (c) => { const [x, y] = P0(c); return [100 + (x - cx) * k, 100 + (y - cy) * k]; };
    let s = '<svg viewBox="0 0 200 200" aria-hidden="true">';
    for (const l of S.defs.lines) {
      const a = P(l.a), b = P(l.b);
      s += `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="#C3C9D0" stroke-width="1"/>`;
    }
    for (const c of S.order) {
      const [x, y] = P(c);
      if (x < -4 || x > 204 || y < -4 || y > 204) continue;
      const cur = c === code, mine = codes.includes(c);
      if (cur) s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7" fill="none" stroke="#FA624D" stroke-width="1.6"/>`;
      s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${cur ? 3.2 : mine ? 2.6 : 1.8}" fill="${cur ? '#FA624D' : mine ? '#5471A0' : '#B5BDC7'}"/>`;
      if (mine || cur) {
        const lx = x > 160 ? x - 6 : x + 6;
        s += `<text x="${lx.toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="${x > 160 ? 'end' : 'start'}" font-size="${cur ? 10 : 8.5}" font-weight="${cur ? 700 : 500}" fill="${cur ? '#11203A' : '#6B7685'}">${esc(lab(c))}</text>`;
      }
    }
    return s + '</svg>';
  }

  function whereStrip(code) {
    if (!code || !S.lm[code]) return '';
    const cvm = S.lm[code].group === 'cvm';
    return `<div class="whereRow">
      <figure class="wherePic"><div class="pic${cvm ? ' tall' : ''}" id="wDiag" title="Click to enlarge">${cvm ? vertebraeDiagram(code) : regionMap(code)}</div>
        <figcaption><span>${cvm ? 'C2-C4 as in Baccetti et al. 2002, Fig. 2' : 'Where it sits (textbook tracing)'}</span></figcaption></figure>
      <figure class="wherePic" id="wEx"><div class="noEx">Looking for examples…</div><figcaption><span>On your x-rays</span></figcaption></figure>
    </div>`;
  }

  const EX = {};                  // close-ups from confirmed tracings, per x-ray being traced and point: {list, total, i}
  const exKey = (code) => `${S.case.id}|${S.lm[code].group === 'cvm' ? 'cvm' : code}`;

  async function fillWhere(code) {
    $('#wDiag').onclick = () => openPic(code, 'diagram');
    const key = exKey(code);
    if (!EX[key]) {
      EX[key] = { loading: true, list: [], total: 0, i: 0 };
      try {
        const r = await api(`/api/examples/${enc(code)}?exclude=${enc(S.case.id)}&n=3`);
        EX[key] = { list: r.examples || [], total: r.total || 0, i: 0 };
      } catch (e) { EX[key] = { list: [], total: 0, i: 0 }; }
    } else if (EX[key].loading) return;      // drawn when it arrives
    if (whereCode() === code) showExample(code);
  }

  function showExample(code) {
    const box = $('#wEx');
    if (!box) return;
    const e = EX[exKey(code)];
    if (!e || !e.list.length) {
      box.innerHTML = `<div class="noEx">${e && e.total ? 'No close-up of this point yet.' : 'Close-ups from your own confirmed x-rays appear here as you confirm tracings.'}</div><figcaption><span>On your x-rays</span></figcaption>`;
      return;
    }
    const n = e.list.length;
    box.innerHTML = `<canvas class="pic" title="Click to enlarge"></canvas><figcaption><span>On your x-rays · ${e.i + 1} of ${n}</span>
      <span><button type="button" data-d="-1" ${n < 2 ? 'disabled' : ''} aria-label="Previous">‹</button><button type="button" data-d="1" ${n < 2 ? 'disabled' : ''} aria-label="Next">›</button></span></figcaption>`;
    const c = $('canvas', box);
    const dpr = window.devicePixelRatio || 1;
    const css = c.clientWidth || 160;
    c.width = c.height = Math.round(css * dpr);
    drawExample(c, e.list[e.i], code, false);
    c.onclick = () => openPic(code, 'photo');
    for (const b of $$('button[data-d]', box)) b.onclick = () => { e.i = (e.i + n + Number(b.dataset.d)) % n; showExample(code); };
  }

  function drawExample(c, ex, focus, big) {
    if (!ex._img) { ex._img = new Image(); ex._img.src = ex.img; }
    const img = ex._img;
    if (!img.complete) { img.onload = () => drawExample(c, ex, focus, big); return; }
    const W = c.width, k = W / ex.size, u = window.devicePixelRatio || 1;
    const mirror = !!(ex.facing && S.case.facing && ex.facing !== S.case.facing);   // turned to face like this x-ray
    const g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, W);
    g.save();
    if (mirror) { g.translate(W, 0); g.scale(-1, 1); }
    g.drawImage(img, 0, 0, W, W);
    g.restore();
    const X = (x) => (mirror ? W - x * k : x * k);
    const label = (t, x, y, bold) => {
      g.font = `${bold ? 700 : 600} ${(big ? (bold ? 13 : 11) : (bold ? 11 : 9)) * u}px Montserrat, system-ui, sans-serif`;
      const w = g.measureText(t).width;
      const lx = x + 10 * u + w > W ? x - 10 * u - w : x + 10 * u;
      const ly = Math.max(12 * u, y - 8 * u);
      g.lineWidth = 3 * u; g.strokeStyle = 'rgba(11,20,36,.85)'; g.strokeText(t, lx, ly);
      g.fillStyle = '#fff'; g.fillText(t, lx, ly);
    };
    for (const [code2, [x, y]] of Object.entries(ex.points)) {
      if (code2 === focus || !S.lm[code2]) continue;
      g.fillStyle = GROUP_COLORS[S.lm[code2].group];
      g.beginPath(); g.arc(X(x), y * k, (big ? 3 : 2.2) * u, 0, 2 * Math.PI); g.fill();
      if (big) label(lab(code2), X(x), y * k, false);
    }
    const f = ex.points[focus];
    if (f) {
      const fx = X(f[0]), fy = f[1] * k;
      g.strokeStyle = '#FA624D'; g.lineWidth = 2 * u;
      g.beginPath(); g.arc(fx, fy, (big ? 14 : 9) * u, 0, 2 * Math.PI); g.stroke();
      g.fillStyle = '#FA624D'; g.beginPath(); g.arc(fx, fy, 2.6 * u, 0, 2 * Math.PI); g.fill();
      label(lab(focus), fx, fy, true);
    }
  }

  function openPic(code, kind) {
    const d = S.lm[code];
    $('#picTitle').textContent = `${lab(code)} · ${d.name}`;
    $('#picDef').textContent = d.definition;
    const big = $('#picBig'), nav = $('#picNav');
    nav.innerHTML = '';
    const dlg = $('#dlgPic');
    if (kind === 'diagram') {
      big.innerHTML = d.group === 'cvm' ? vertebraeDiagram(code) : regionMap(code);
      if (!dlg.open) dlg.showModal();
      return;
    }
    const e = EX[exKey(code)];
    if (!e || !e.list.length) return;
    big.innerHTML = '<canvas></canvas>';
    if (!dlg.open) dlg.showModal();
    const c = $('canvas', big);
    const dpr = window.devicePixelRatio || 1;
    c.width = c.height = Math.round((c.clientWidth || 520) * dpr);
    drawExample(c, e.list[e.i], code, true);
    const n = e.list.length;
    nav.innerHTML = `<span class="hint" style="margin:0">On a confirmed x-ray of this office · ${e.i + 1} of ${n}${e.total > n ? ` (newest ${n} of ${e.total})` : ''}</span>`
      + (n > 1 ? '<button class="small" type="button" data-d="-1">‹ Previous</button><button class="small" type="button" data-d="1">Next ›</button>' : '');
    for (const b of $$('button[data-d]', nav)) b.onclick = () => { e.i = (e.i + n + Number(b.dataset.d)) % n; openPic(code, 'photo'); showExample(code); };
  }

  function renderTrace() {
    if (!S.case) return;
    const body = $('#traceBody');
    const lm = S.case.landmarks || {};
    const req = required();
    const reviewed = req.filter((c) => lm[c] && lm[c].by === 'doctor').length;
    $('#traceSub').textContent = `${reviewed} / ${req.length} checked`;
    const prog = `<div class="prog"><div style="width:${req.length ? 100 * reviewed / req.length : 0}%"></div></div>`;
    const hasModel = !!(S.status && S.status.model);
    let html = '';
    let hint = '';
    if (S.mode === 'busy') {
      html = '<p class="empty">Working…</p>';
    } else if (S.mode === 'idle' && S.case.status !== 'confirmed') {
      html = '<p class="empty">Check the details to start.</p>';
    } else if (S.mode === 'anchors') {
      const code = S.defs.anchors[S.anchorIdx];
      const d = S.lm[code];
      html = `<div class="traceNow"><div><div class="code">${esc(lab(code))}</div><div class="lname">${esc(d.name)}</div>
        <div class="def">${esc(d.definition)}</div>
        <div class="cue">Click it on the x-ray (${S.anchorIdx + 1} of 3: S, N, Me). The other points then appear roughly in place.</div></div>${minimap(code)}</div>
        <div class="traceBtns">${S.anchorIdx ? '<button class="small" id="bBack" type="button">◀ Back</button>' : ''}
        ${hasModel ? '<button class="small" id="bAuto" type="button">Let the app place them</button>' : ''}</div>
        ${whereStrip(code)}
        <p class="hint">Traced it in iOrtho already? <button class="linkBtn" id="bIortho" type="button">Import iOrtho's tracing</button></p>
        <div class="keys">Scroll to zoom · drag to move around · <span class="kbd">Right-click</span> magnifier · <span class="kbd">Backspace</span> back</div>`;
      hint = `Click <b>${esc(d.name)}</b> (${S.anchorIdx + 1} of 3)`;
    } else if (S.mode === 'review' && S.cur) {
      const d = S.lm[S.cur];
      const v = lm[S.cur];
      let cue = '';
      if (!v) cue = '<div class="cue warn">Not placed yet - click where it belongs.</div>';
      else if (S.correcting) cue = '<div class="cue">Click where it belongs to correct it - saved at once, and the app learns from it. Esc to leave it as it is.</div>';
      else if (v.by === 'doctor') cue = '<div class="cue">Checked. Click elsewhere to move it, or Enter for the next point.</div>';
      else if (v.by === 'import') {
        cue = v.conf != null && v.conf < 1
          ? '<div class="cue warn">From iOrtho, but none of iOrtho\'s numbers pins this one down - check it.</div>'
          : '<div class="cue">From iOrtho - it reproduces iOrtho\'s own numbers. Enter if right, or click where it belongs.</div>';
      } else if (v.by === 'model') {
        const pct = v.conf != null ? Math.round(v.conf * 100) : null;
        cue = (v.conf != null && v.conf < 0.5)
          ? `<div class="cue warn">The app is unsure here (${pct}%). Click where it belongs, or Enter if it is right.</div>`
          : `<div class="cue">Placed by the app${pct != null ? ` (${pct}% sure)` : ''}. Enter if right, or click where it belongs.</div>`;
      } else cue = `<div class="cue${hasModel ? ' warn' : ''}">${hasModel ? 'Not placed by the network: this one is where your average tracing puts it, from the points the network did place. Check it - click where it belongs, or Enter if it is right.' : 'Placed from the average tracing. Click where it belongs, or Enter if it is right.'}</div>`;
      html = `<div class="traceNow"><div><div class="code">${esc(lab(S.cur))}</div><div class="lname">${esc(d.name)}</div>
        <div class="def">${esc(d.definition)}</div>${cue}</div>${minimap(S.cur)}</div>
        <div class="traceBtns">${S.correcting ? '<button class="small" id="bDone" type="button">Leave it as it is</button>' : `<button class="small" id="bBack" type="button">◀ Back</button>
        <button class="primary" id="bOk" type="button">Looks right ▶</button>`}</div>
        ${whereStrip(S.cur)}`;
      hint = S.correcting ? `Click where <b>${esc(d.name)}</b> belongs - Esc to leave it` : `Click where <b>${esc(d.name)}</b> belongs, or press Enter if it is right`;
    } else if (S.case.status === 'confirmed') {
      const when = S.case.confirmed_at ? fmtDate(S.case.confirmed_at.slice(0, 10)) : '';
      html = `<div class="doneNote">Confirmed ${esc(when)}. This tracing is a lesson for the app${S.case.cvm && S.case.cvm.doctor ? `, with CVM ${esc(S.case.cvm.doctor)} as your call` : ''}.</div>
        <p class="hint">To correct a point, click it and then click where it belongs (or drag it). It is saved at once: the tracing stays confirmed and the app learns from the correction.</p>`;
    } else {
      html = `<div class="doneNote">All points checked. Confirm the tracing to file it as a lesson.</div>
        <div class="traceBtns"><button class="primary" id="bConfirm2" type="button">Confirm tracing</button></div>
        <p class="hint">Confirming also records the CVM stage below as your call - change it there first if you see it differently.</p>`;
    }
    if (S.mode !== 'anchors' && S.mode !== 'busy' && !(S.mode === 'idle' && S.case.status !== 'confirmed')) {
      const groups = S.defs.groups.map((g) => {
        const sk = (S.case.skipped || []).includes(g.id);
        const codes = g.codes.filter((c) => !S.lm[c].optional || lm[c]);
        const n = codes.filter((c) => lm[c] && lm[c].by === 'doctor').length;
        const done = !sk && n === codes.length;
        return `<span class="gchip${done ? ' done' : ''}${sk ? ' skipped' : ''}" data-group="${g.id}" title="${sk ? 'Skipped' : 'Go to these points'}"><span class="dot" style="background:${GROUP_COLORS[g.id]}"></span>${esc(g.name)} ${sk ? '' : `${n}/${codes.length}`}</span>`;
      }).join('');
      const skipSoft = (S.case.skipped || []).includes('soft');
      const skipCvm = (S.case.skipped || []).includes('cvm');
      html += prog + `<div class="progTxt"><span>${reviewed} of ${req.length} points checked</span><span>${Object.keys(lm).length < req.length ? `${req.length - Object.keys(lm).filter((c) => req.includes(c)).length} not placed` : ''}</span></div>
        <div class="groups">${groups}</div>
        ${S.case.status === 'confirmed' ? '' : `<div class="skipRow"><label><input type="checkbox" id="skSoft" ${skipSoft ? 'checked' : ''}> Skip soft tissue</label>
        <label><input type="checkbox" id="skCvm" ${skipCvm ? 'checked' : ''}> Skip vertebrae (adult)</label></div>
        <div class="traceBtns">${hasModel ? '<button class="small" id="bAuto" type="button">Place with the app</button>' : ''}
        <button class="small" id="bRestart" type="button">Start over from S, N, Me</button></div>
        <p class="hint">Traced it in iOrtho? <button class="linkBtn" id="bIortho" type="button">Import iOrtho's tracing</button></p>`}
        ${outlineHint()}
        <div class="keys">${S.case.status === 'confirmed'
          ? 'Click a point, then where it belongs · <span class="kbd">Esc</span> leave it · <span class="kbd">Right-click</span> magnifier · <span class="kbd">←↑→↓</span> nudge · <span class="kbd">Ctrl Z</span> undo · <span class="kbd">O</span> outlines · <span class="kbd">F</span> fit · scroll to zoom'
          : '<span class="kbd">Enter</span> right, next · <span class="kbd">Backspace</span> back · <span class="kbd">Right-click</span> magnifier · <span class="kbd">←↑→↓</span> nudge · <span class="kbd">Ctrl Z</span> undo · <span class="kbd">O</span> outlines · <span class="kbd">F</span> fit · scroll to zoom · drag a point to move it'}</div>`;
    }
    const far = (S.mode !== 'anchors' && S.mode !== 'busy' && S.analysis && S.analysis.stray) || [];
    if (far.length) {
      html = `<div class="notes" style="margin:0 0 10px"><b>Check ${far.length > 1 ? 'these points' : 'this point'}:</b> ${far.map((q) => `<button class="linkBtn" type="button" data-far="${esc(q.code)}">${esc(q.label)}</button> (${esc(q.name)}) is ${Math.round(q.mm)} mm from where the other points put it`).join('; ')}.${S.case.status === 'confirmed' ? ' Until then the app does not learn from ' + (far.length > 1 ? 'them' : 'it') + '.' : ''}</div>` + html;
    }
    body.innerHTML = html;
    for (const b of $$('[data-far]', body)) b.onclick = () => { selectPoint(b.dataset.far); focusCurrent(); };
    setHint(hint);
    const wc = whereCode();
    if (wc && $('#wDiag', body)) fillWhere(wc);
    const on = (id, f) => { const el = $(id, body); if (el) el.onclick = f; };
    on('#bBack', goBack);
    on('#bOk', acceptCurrent);
    on('#bAuto', autoTrace);
    on('#bRestart', restartTracing);
    on('#bConfirm2', confirmTracing);
    on('#bDone', endCorrecting);
    on('#bIortho', () => openImport(S.case.id));
    on('#bRedraw', redrawOutlines);
    on('#bOutlOn', toggleOutlines);
    for (const g of $$('.gchip', body)) {
      g.onclick = () => {
        const grp = S.defs.groups.find((x) => x.id === g.dataset.group);
        if (!grp || (S.case.skipped || []).includes(grp.id)) return;
        const codes = grp.codes.filter((x) => !S.lm[x].optional || lm[x]);
        const c = codes.find((x) => !lm[x] || lm[x].by !== 'doctor') || codes[0];
        selectPoint(c);
        focusCurrent();
      };
    }
    const sk = (id, grp) => { const el = $(id, body); if (el) el.onchange = () => setSkip(grp, el.checked); };
    sk('#skSoft', 'soft');
    sk('#skCvm', 'cvm');
  }

  async function setSkip(group, on) {
    await flushSave();
    const cur = new Set(S.case.skipped || []);
    if (on) cur.add(group); else cur.delete(group);
    try {
      const r = await api(`/api/cases/${enc(S.case.id)}`, { method: 'PATCH', body: { skipped: [...cur] } });
      applyServer(r, true);
      if (!on && Object.keys(S.case.landmarks || {}).length >= 4) {
        // bring the group back: its points go where the average tracing says, from the points already placed
        applyServer(await api(`/api/cases/${enc(S.case.id)}/fill${group === 'soft' ? '?optional=true' : ''}`, { method: 'POST' }), true);
      }
      S.cur = nextUnreviewed(null);
      S.mode = S.case.status === 'confirmed' ? 'done' : (S.cur ? 'review' : 'done');
      renderAll(); draw();
    } catch (e) { toast(e.message, true); }
  }

  // the vertebrae of an x-ray that skipped them: placed where the average tracing puts them, then checked one by one
  async function traceVertebrae() {
    if (S.case.status === 'confirmed') {
      if (!await ask('Add the vertebrae?', 'The tracing is reopened while you place C2-C4 (they start where your average tracing puts them). Confirm it again afterwards.', 'Reopen and add')) return;
      try {
        applyServer(await api(`/api/cases/${enc(S.case.id)}`, { method: 'PATCH', body: { status: 'reopen' } }), true);
      } catch (e) { toast(e.message, true); return; }
    }
    await setSkip('cvm', false);
    const lm = S.case.landmarks || {};
    const first = required().find((c) => S.lm[c].group === 'cvm' && (!lm[c] || lm[c].by !== 'doctor'));
    if (first) { S.cur = first; S.mode = 'review'; renderAll(); draw(); focusCurrent(); }
    refreshCases();
  }

  function vertebraeToCheck() {
    const lm = (S.case && S.case.landmarks) || {};
    if ((S.case.skipped || []).includes('cvm')) return 0;
    return S.order.filter((k) => S.lm[k].group === 'cvm' && lm[k] && lm[k].by === 'template').length;
  }

  function renderSummary() {
    const a = S.analysis;
    const el = $('#summary');
    if (!a || !a.summary.length) { el.innerHTML = '<p class="empty">Appears as the points are placed.</p>'; return; }
    const guess = vertebraeToCheck();
    el.innerHTML = a.summary.map((s) => `<div class="sitem ${esc(s.level)}"><div class="t">${esc(s.title)}</div>
      <div class="c">${esc(s.call)}</div><div class="d">${esc(s.detail)}${s.key === 'cvm' && guess ? ' · only a guess until C2-C4 are checked' : ''}</div></div>`).join('');
  }

  // ------------------------------------------------------------------ the AI summary
  // A paragraph for the chart, written by the office's AISA from this tracing's NUMBERS. The page never talks to
  // AISA: it asks this PC, which sends the numbers (no name, chart number, dates, notes or picture) and keeps the
  // answer with the x-ray. "See what is sent" shows exactly that.
  const AI = { busy: null, sentFor: null, sent: null };
  function aiCopyText(ai) {
    return [ai.text].concat(ai.findings && ai.findings.length ? ['', 'Key findings:'].concat(ai.findings.map((f) => '- ' + f)) : []).join('\n');
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).catch(() => copyTextOld(text));
    return copyTextOld(text);
  }
  function copyTextOld(text) {
    return new Promise((resolve, reject) => {           // (the office opens the app over plain http: no clipboard API)
      const t = document.createElement('textarea');
      t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(t); t.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      t.remove();
      if (ok) resolve(); else reject(new Error('Could not copy - select the text and press Ctrl C.'));
    });
  }
  function aiSentHtml(d) {
    const p = d.sends;
    const who = [p.age != null ? `age ${p.age} years` : 'age not known', p.sex === 'F' ? 'female' : p.sex === 'M' ? 'male' : 'sex not known', `tracing ${p.tracing}`];
    const rows = p.measurements.map((m) => `<tr><td>${esc(m.name)}</td><td class="n">${esc(m.value)} ${esc(m.unit)}</td><td class="n">${m.norm ? 'norm ' + esc(m.norm) : ''}</td></tr>`).join('');
    const ch = p.change ? `<b>Against the earlier x-ray</b> (${esc(p.change.months)} months before${p.change.class_before ? ', then ' + esc(p.change.class_before) : ''})
      <table>${p.change.rows.map((r) => `<tr><td>${esc(r.name)}</td><td class="n">${esc(r.before)} → ${esc(r.now)} ${esc(r.unit)}</td></tr>`).join('')}</table>` : '';
    return `<b>This is all that goes to AISA:</b> ${esc(who.join(' · '))}
      <table>${p.calls.map((c) => `<tr><td>${esc(c.title)}</td><td>${esc(c.call)}</td></tr>`).join('')}</table>
      <b>Measurements</b><table>${rows}</table>${ch}
      ${p.notes.length ? `<b>Notes</b><br>${p.notes.map(esc).join('<br>')}` : ''}
      <div class="never">Never sent: the name, the chart number, the birth date, the x-ray date, your notes, the x-ray, the points.</div>`;
  }
  function renderAi() {
    const card = $('#aiCard'), el = $('#aiBody');
    const a = S.analysis, st = (a && a.ai) || { on: false };
    const ai = (S.case && S.case.ai) || null;
    card.hidden = !st.on && !(ai && ai.text);
    if (card.hidden) return;
    const id = S.case.id, busy = AI.busy === id;
    const prog = a.progress || {};
    const ready = prog.total > 0 && prog.placed === prog.total;
    const sent = AI.sentFor === id && AI.sent ? `<div class="aiSent">${aiSentHtml(AI.sent)}</div>` : '';
    const see = st.on ? `<button class="lnk" id="aiSee" type="button">${AI.sentFor === id ? 'Hide what is sent' : 'See what is sent'}</button>` : '';
    $('#aiSub').textContent = ai && ai.at ? `written ${fmtDate(ai.at.slice(0, 10))}` : '';
    if (!ai || !ai.text) {
      el.innerHTML = `<p class="empty">A paragraph for the chart, written by AISA from this tracing's numbers. Only the numbers go out - never the name, the dates or the x-ray.</p>
        <div class="aiBtns"><button class="primary" id="aiGo" type="button" ${ready && !busy ? '' : 'disabled'}>${busy ? '<span class="spin"></span>Writing…' : 'Write AI summary'}</button>${see}</div>
        ${ready ? '' : '<p class="hint">Place all the points first.</p>'}${sent}`;
    } else {
      el.innerHTML = `${st.stale ? '<div class="notes" style="margin:0 0 8px">The tracing changed after this was written. Write it again to match the numbers now.</div>' : ''}
        <p class="aiText${st.stale ? ' old' : ''}" id="aiText">${esc(ai.text)}</p>
        ${ai.findings && ai.findings.length ? `<div class="aiH">Stands out</div><ul class="aiList">${ai.findings.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
        ${ai.check && ai.check.length ? `<div class="aiH">Worth checking</div><ul class="aiList chk">${ai.check.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
        ${ai.unverified && ai.unverified.length ? `<div class="notes">Check ${ai.unverified.length > 1 ? 'these numbers' : 'this number'} against the measurements - ${ai.unverified.length > 1 ? 'they are' : 'it is'} not among the ones that were sent: <b>${ai.unverified.map(esc).join(', ')}</b></div>` : ''}
        <div class="aiBtns"><button class="primary" id="aiCopy" type="button">Copy</button>
          ${st.on ? `<button class="small" id="aiGo" type="button" ${ready && !busy ? '' : 'disabled'}>${busy ? '<span class="spin"></span>Writing…' : 'Write again'}</button>` : ''}
          <button class="small" id="aiDel" type="button">Remove</button>${see}</div>
        <p class="hint">Written by AI from the numbers of this tracing${ai.compared ? ' and the patient\'s earlier x-ray' : ''}. Read it against the measurements before it goes in the chart - the clinical judgement is the doctor's.</p>${sent}`;
    }
    const go = $('#aiGo'), cp = $('#aiCopy'), del = $('#aiDel'), sb = $('#aiSee');
    if (go) go.onclick = writeAi;
    if (cp) cp.onclick = () => copyText(aiCopyText(ai)).then(() => toast('Copied. Paste it into the chart.'), (e) => toast(e.message, true, 6000));
    if (del) del.onclick = async () => {
      try { applyServer(await api(`/api/cases/${enc(id)}/ai-summary`, { method: 'DELETE' }), false); } catch (e) { toast(e.message, true); }
    };
    if (sb) sb.onclick = async () => {
      if (AI.sentFor === id) { AI.sentFor = null; AI.sent = null; renderAi(); return; }
      try {
        await flushSave();
        const d = await api(`/api/cases/${enc(id)}/ai-summary`);
        if (!S.case || S.case.id !== id) return;
        AI.sentFor = id; AI.sent = d; renderAi();
      } catch (e) { toast(e.message, true); }
    };
  }
  async function writeAi() {
    const id = S.case && S.case.id;
    if (!id || AI.busy) return;
    AI.busy = id;
    renderAi();
    try {
      await flushSave();
      const r = await api(`/api/cases/${enc(id)}/ai-summary`, { method: 'POST' });
      AI.busy = null;
      if (S.case && S.case.id === id) { if (AI.sentFor === id) { AI.sentFor = null; AI.sent = null; } applyServer(r, false); }
    } catch (e) {
      AI.busy = null;
      toast(e.message, true, 9000);
      if (S.case && S.case.id === id) renderAi();
    }
  }

  // ------------------------------------------------------------------ Andrews' Six Elements, read for surgery
  // Distances from Andrews' goals on the lateral ceph: the maxilla and the mandible front to back (Element II), the
  // front of the maxilla's height and the occlusal plane (Element IV), the chin (Element V) - in his shorthand
  // (R3 = 3 mm ahead / red, B4 = 4 mm behind / black, G = on the goal), each on a ruler. The incisors are first set
  // upright over their roots (Element I) or taken as traced: the doctor's switch, kept with the x-ray.
  function renderAndrews() {
    const el = $('#andBody'), A = S.analysis && S.analysis.andrews;
    if (!A) {
      $('#andSub').textContent = '';
      el.innerHTML = '<p class="empty">For surgical cases: how far the jaws and the chin are from Andrews\' goals. Needs the pixel size, the incisors, the molar contact and the forehead points (top of the forehead and soft-tissue glabella) for the GALL line.</p>';
      return;
    }
    $('#andSub').textContent = A.shorthand;
    const tw = (t, name) => t ? `${name} incisor turned ${t.deg}° ${t.way} (${t.key === 'U1_SN' ? 'U1-SN' : 'IMPA'} ${t.was}° → ${t.to}°)` : '';
    const turned = A.incisors === 'e1' ? [tw(A.turned.upper, 'upper'), tw(A.turned.lower, 'lower')].filter(Boolean).join(', ') : '';
    const R = 14;                                            // the ruler runs from -14 to +14 mm
    const pct = (v) => 50 + 50 * Math.max(-R, Math.min(R, v)) / R;
    const row = (r) => {
      const mm = r.unit === 'mm';
      const cls = !r.code ? 'plain' : r.code === 'G' ? '' : /^[RL]/.test(r.code) ? 'red' : 'black';
      const m = (S.analysis.measurements || []).find((q) => q.key === { e2_mx: 'A_E2_Mx', e2_md: 'A_E2_Md', e5: 'A_E5', e4_mx: 'A_E4_Mx', op: 'A_OP' }[r.key]) || {};
      const nm = m.norm || { mean: 0, sd: 2 };
      const rule = mm
        ? `<div class="andRule"><span class="end" style="left:0">${r.key === 'e4_mx' ? 'above' : 'behind'}</span><span class="end" style="right:0">${r.key === 'e4_mx' ? 'below' : 'ahead'}</span>
            <span class="band" style="left:${pct(nm.mean - nm.sd)}%;width:${pct(nm.mean + nm.sd) - pct(nm.mean - nm.sd)}%"></span><span class="goal" style="left:${pct(nm.mean)}%"></span>
            <span class="mk" style="left:${pct(r.value)}%;background:${r.level === 'ok' ? 'var(--mint-700)' : r.value > 0 ? 'var(--coral-700)' : 'var(--navy-900)'}"></span></div>` : '';
      return `<div class="andRow"><div class="andCode ${cls}">${esc(r.code || r.value + '°')}</div>
        <div class="t">${esc(r.name)}</div>
        <div class="c">${esc(r.call)}${r.to_goal ? ` <span>· to the goal: ${esc(r.to_goal)}</span>` : ''}</div>${rule}</div>`;
    };
    const H = A.heights;
    const hmax = H ? Math.max(H.middle, H.lower, H.posterior || 0, 1) : 1;
    const hrow = (name, v) => v == null ? '' : `<span>${name}</span><span class="bar" style="width:${Math.max(4, 100 * v / hmax)}%"></span><span class="n">${v} mm</span>`;
    el.innerHTML = `<div class="andSw" role="group" aria-label="Incisors"><button type="button" data-inc="e1" class="${A.incisors === 'e1' ? 'on' : ''}">Incisors set upright first</button><button type="button" data-inc="traced" class="${A.incisors !== 'e1' ? 'on' : ''}">As traced</button></div>
      <p class="hint" style="margin:0 0 6px">${A.incisors === 'e1' ? (turned ? esc(turned.charAt(0).toUpperCase() + turned.slice(1)) + ', about the root - as before the jaws are judged (Element I).' : 'The incisors are already at the norm inclination.') : 'The incisors as they are on the x-ray - for a ceph taken after decompensation.'} Overjet then ${A.overjet} mm.</p>
      ${A.rows.map(row).join('')}
      ${H ? `<div class="andRow" style="display:block"><div class="t">Face heights (Element IV)</div><div class="c" style="margin:2px 0 4px">${esc(H.call.charAt(0).toUpperCase() + H.call.slice(1))}</div>
        <div class="andH">${hrow('Middle (G\'-Sn)', H.middle)}${hrow('Lower (Sn-Me\')', H.lower)}${hrow('Back (Po-Go)', H.posterior)}</div>
        ${A.fa_me != null ? `<p class="hint">Lower incisor FA to menton ${A.fa_me} mm - Andrews sets it against half the ramus from the top of the condyle to gonion, which is not traced here.</p>` : ''}</div>` : ''}
      <p class="hint" style="margin-top:8px">Distances from Andrews' goals on this x-ray, each jaw on its own - not a surgical plan: moving the maxilla up or down turns the mandible, and Andrews sets GALL on the patient by eye. Jaw widths (Element III) and the occlusion (Element VI) are not on a lateral ceph. The lines are on the x-ray with <i>Lines</i> on.</p>`;
    for (const b of $$('#andBody [data-inc]')) b.onclick = async () => {
      if (b.classList.contains('on')) return;
      try { await flushSave(); applyServer(await api(`/api/cases/${enc(S.case.id)}`, { method: 'PATCH', body: { andrews: { incisors: b.dataset.inc } } }), false); } catch (e) { toast(e.message, true); }
    };
  }

  // ------------------------------------------------------------------ CVM: pictures, the doctor's picks, three methods
  // Simple schematic shapes drawn here (front of the vertebra to the right).
  function bodyPath(shape, concave, x, y, s = 1) {
    const [w, h] = ({ trapezoid: [28, 18], rect_h: [28, 15], square: [22, 22], rect_v: [17, 27] }[shape] || [24, 20]).map((v) => v * s);
    const x0 = x - w / 2, x1 = x + w / 2, top = y - h / 2, bot = y + h / 2;
    const frontTop = shape === 'trapezoid' ? top + h * 0.45 : top;      // trapezoid: tapering from back to front
    const dip = concave ? Math.min(5 * s, h * 0.3) : 0;
    const bottom = concave ? `Q ${x} ${bot - 2 * dip} ${x0} ${bot}` : `L ${x0} ${bot}`;
    return `M ${x0} ${top} L ${x1} ${frontTop} L ${x1} ${bot} ${bottom} Z`;
  }
  function c2Path(concave, x, y, s = 1) {
    const k = (dx, dy) => `${x + dx * s} ${y + dy * s}`;
    const bottom = concave ? `Q ${k(0, 7)} ${k(-9, 14)}` : `L ${k(-9, 14)}`;
    return `M ${k(-9, 14)} L ${k(-10, -5)} Q ${k(-10, -16)} ${k(-4, -16)} Q ${k(0, -16)} ${k(2, -10)} L ${k(11, 9)} Q ${k(13, 14)} ${k(8, 14)} ${bottom} Z`;
  }
  const pic = (d, vb = '0 0 40 36') => `<svg viewBox="${vb}" aria-hidden="true"><path d="${d}"/></svg>`;
  const SHAPE_LABEL = { trapezoid: 'Trapezoid', rect_h: 'Rect. horizontal', square: 'Square', rect_v: 'Rect. vertical' };
  const SHAPE_NAME = { trapezoid: 'trapezoid', rect_h: 'rectangular horizontal', square: 'square', rect_v: 'rectangular vertical' };

  function stageSvg(jv, cls = 'stageSvg') {
    const c2 = c2Path(jv.C2 === 'concave', 30, 22, 1);
    const c3 = bodyPath(jv.C3shape || 'trapezoid', jv.C3 === 'concave', 30, 58, 1);
    const c4 = bodyPath(jv.C4shape || 'trapezoid', jv.C4 === 'concave', 30, 92, 1);
    return `<svg class="${cls}" viewBox="0 0 60 112" aria-hidden="true"><path d="${c2}"/><path d="${c3}"/><path d="${c4}"/></svg>`;
  }

  function timelineSvg(stage) {
    // Baccetti 2005: where each stage sits relative to the peak in mandibular growth
    const X = { CS1: 40, CS2: 90, CS3: 140, CS4: 190, CS5: 240, CS6: 290 };
    let s = '<svg class="tl" viewBox="0 0 320 80" role="img" aria-label="Stage relative to the peak in mandibular growth">';
    s += '<rect x="140" y="16" width="50" height="42" rx="2" fill="#DCE0E4"/><text x="165" y="41" text-anchor="middle" class="tlPeak">PEAK</text>';
    s += '<line x1="12" y1="58" x2="308" y2="58" stroke="#33404F" stroke-width="1.5"/>';
    for (const [k, x] of Object.entries(X)) {
      const on = k === stage;
      s += `<line x1="${x}" y1="16" x2="${x}" y2="58" stroke="${on ? '#EE4F3A' : '#969FAB'}" stroke-width="${on ? 3 : 1}"/>`;
      s += `<text x="${x}" y="11" text-anchor="middle" class="${on ? 'tlOn' : 'tlStage'}">${k}</text>`;
    }
    for (const [x, t] of [[40, '−2 y'], [90, '−1 y'], [165, '≈ 1 y'], [240, '+1 y'], [290, '+2 y']]) {
      s += `<text x="${x}" y="73" text-anchor="middle" class="tlAxis">${t}</text>`;
    }
    return s + '</svg>';
  }

  function hfBlock(hf) {
    if (!hf) return '';
    return `<div class="meth"><div class="mHd"><b>Hassel &amp; Farman</b> <span>CVMI ${hf.cvmi} · ${esc(hf.name)}</span></div>
      <div class="hfTrack"><div class="hfSeg" style="left:${hf.lo}%;width:${Math.max(2, hf.hi - hf.lo)}%"></div></div>
      <div class="hfScale"><span>0 %</span><span>adolescent growth still to come</span><span>100 %</span></div>
      <div class="mTxt">${esc(hf.text)}</div></div>`;
  }

  function mitoBlock(mi, cv) {
    if (!mi) {
      const check = (cv.notes || []).some((n) => /Check the vertebra points|Mito's bone age is left out/.test(n));
      return `<div class="meth"><div class="mHd"><b>Mito</b> <span>${check ? 'left out until the C3 and C4 corners are checked (see the note above)' : 'trace the C3 and C4 bodies'}</span></div></div>`;
    }
    let cmp = '<span class="mTxt">Add the birth date (Details) to compare it with the age.</span>';
    if (mi.age != null) {
      const d = mi.diff;
      const word = Math.abs(d) < 0.5 ? 'in line with the age' : d > 0 ? `${d.toFixed(1)} y ahead of the age` : `${(-d).toFixed(1)} y behind the age`;
      cmp = `<span class="mTxt">Age at the x-ray ${mi.age.toFixed(1)} y: the vertebrae are ${word}.</span>`;
    }
    return `<div class="meth"><div class="mHd"><b>Mito</b> <span>cervical vertebral bone age</span></div>
      <div class="mBig">${mi.bone_age.toFixed(1)} y</div>${cmp}
      ${mi.note ? `<div class="mNote">${esc(mi.note)}</div>` : ''}</div>`;
  }

  function pickRow(level, cv) {
    const j = cv.judgements;
    const conc = j[level] || {};
    const shapeK = `${level}shape`;
    const shp = j[shapeK] || {};
    const shapeNow = shp.value || 'trapezoid';
    const f = (cv.features || []).find((x) => x.level === level) || {};
    const btn = (k, v, svg, label, tip, jj) => {
      const cls = ['pick'];
      if (jj.value === v) cls.push('on');
      if (jj.auto === v) cls.push('auto');
      if (jj.mark === v) cls.push('mark');
      return `<button type="button" class="${cls.join(' ')}" data-k="${k}" data-v="${v}" title="${esc(tip)}">${svg}<span>${label}</span></button>`;
    };
    const ctip = f.concavity_pct != null ? `The lower border dips ${f.concavity_pct}% of its length${f.concavity_mm != null ? ` (${f.concavity_mm} mm)` : ''}; concave from ${cv.thresholds.concavity_pct}%.` : 'Not traced.';
    const isC2 = level === 'C2';
    const flatPic = isC2 ? pic(c2Path(false, 20, 19, 0.95)) : pic(bodyPath(shapeNow, false, 20, 18, 0.95));
    const concPic = isC2 ? pic(c2Path(true, 20, 19, 0.95)) : pic(bodyPath(shapeNow, true, 20, 18, 0.95));
    let html = `<div class="pRow"><div class="pLvl">${level}</div><div class="pGrp"><div class="pLbl">Lower border</div><div class="pBtns">`
      + btn(level, 'flat', flatPic, 'Flat', ctip, conc) + btn(level, 'concave', concPic, 'Concave', ctip, conc) + '</div></div>';
    if (!isC2) {
      const stip = f.height_width != null ? `Height / width ${f.height_width}, front / back height ${f.front_back}. Trapezoid below ${cv.thresholds.trapezoid_ratio} front/back; square from ${cv.thresholds.square_low} to ${cv.thresholds.square_high} height/width.` : 'Not traced.';
      const cc = conc.value === 'concave';
      html += `<div class="pGrp"><div class="pLbl">Body</div><div class="pBtns">`
        + ['trapezoid', 'rect_h', 'square', 'rect_v'].map((v) => btn(shapeK, v, pic(bodyPath(v, v !== 'trapezoid' && cc, 20, 18, 0.95)), SHAPE_LABEL[v], stip, shp)).join('')
        + '</div></div>';
    }
    return html + '</div>';
  }

  function renderCvm() {
    const el = $('#cvmBody');
    const a = S.analysis;
    if ((S.case.skipped || []).includes('cvm')) {
      const fromIortho = S.case.import && S.case.import.source === 'iOrtho';
      const age = a && a.age;
      el.innerHTML = `<p class="empty">Vertebrae skipped for this x-ray${fromIortho ? ' - iOrtho does not trace them' : ''}.${age != null && age >= 18 ? ' Adult: no CVM stage needed.' : ''}</p>
        <div class="traceBtns"><button class="small" id="bVert" type="button">Trace the vertebrae${S.case.status === 'confirmed' ? ' (reopens the tracing)' : ''}</button></div>`;
      $('#bVert', el).onclick = traceVertebrae;
      return;
    }
    const cv = a && a.cvm;
    const anyVert = S.order.some((k) => S.lm[k].group === 'cvm' && (S.case.landmarks || {})[k]);
    if (!cv || !cv.judgements || !anyVert) { el.innerHTML = '<p class="empty">Appears once C2-C4 are traced.</p>'; return; }
    const jv = {};
    for (const [k, v] of Object.entries(cv.judgements)) jv[k] = v.value;
    const m = cv.methods || {};
    const changed = Object.entries(cv.judgements).filter(([, v]) => v.mark && v.mark !== v.auto);
    const st = S.status && S.status.learning && S.status.learning.cvm;
    const guess = vertebraeToCheck();
    el.innerHTML = `${guess ? `<div class="notes" style="margin:0 0 10px">C2-C4 are still where your average tracing puts them (${guess} of 13 points to check): this stage is only a guess until you check them.</div>` : ''}
      <div class="cvmTop">
        <canvas id="cvmCrop" class="cvmCrop" title="This x-ray's C2-C4 - click to zoom the viewer here"></canvas>
        ${stageSvg(jv)}
        <div class="cvmRes">
          <div class="cvmStage">${esc(cv.stage || '-')}</div>
          <div class="cvmBy">${cv.overridden ? (cv.auto_stage && cv.auto_stage !== cv.stage ? `with your picks (the tracing reads ${esc(cv.auto_stage)})` : 'with your picks') : 'read from the tracing'}${a.age != null ? ` · ${a.age} y` : ''}</div>
          <div class="cvmTiming">${esc(cv.timing || '')}</div>
        </div>
      </div>
      ${cv.notes && cv.notes.length ? `<div class="notes">${cv.notes.map(esc).join('<br>')}</div>` : ''}
      ${cv.stage ? `<div class="meth"><div class="mHd"><b>Baccetti</b> <span>peak in mandibular growth</span></div>${timelineSvg(cv.stage)}</div>` : ''}
      ${hfBlock(m.hassel_farman)}
      ${mitoBlock(m.mito, cv)}
      <div class="pHead">What it is based on <span>click a picture to change it · your picks say "you"</span></div>
      ${['C2', 'C3', 'C4'].map((l) => pickRow(l, cv)).join('')}
      ${changed.length ? `<div class="pFoot">Your picks: ${changed.map(([k, v]) => `${k.replace('shape', ' body')} ${esc(SHAPE_NAME[v.mark] || v.mark)}`).join(', ')} · <button type="button" class="linkBtn" id="cvmReset">back to the app's reading</button></div>` : ''}
      <div class="tuned">${esc(st && st.message ? st.message : 'Your picks on confirmed x-rays tune the app\'s flat / concave and shape readings to your eye once there are 8.')}</div>`;
    for (const b of $$('.pick', el)) b.onclick = () => setCvmMark(b.dataset.k, b.dataset.v);
    const r = $('#cvmReset', el);
    if (r) r.onclick = () => setCvmMark(null, null);
    const crop = $('#cvmCrop', el);
    crop.onclick = zoomToVertebrae;
    drawCvmCrop();
  }

  async function setCvmMark(k, v) {
    let body;
    if (k === null) body = { cvm_marks: null };
    else {
      const jj = (S.analysis.cvm.judgements || {})[k] || {};
      body = { cvm_marks: { [k]: v === jj.auto ? null : v } };   // the app's own reading: no override needed
    }
    try {
      await flushSave();
      const r = await api(`/api/cases/${enc(S.case.id)}`, { method: 'PATCH', body });
      applyServer(r, false);
      refreshCases();
    } catch (e) { toast(e.message, true); }
  }

  function vertebraBox() {
    const lm = (S.case && S.case.landmarks) || {};
    const codes = S.order.filter((k) => S.lm[k].group === 'cvm' && lm[k]);
    if (codes.length < 3) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const k of codes) { const v = lm[k]; x0 = Math.min(x0, v.x); y0 = Math.min(y0, v.y); x1 = Math.max(x1, v.x); y1 = Math.max(y1, v.y); }
    const w = x1 - x0, h = y1 - y0, pad = Math.max(w, h) * 0.15;
    return { x0: x0 - pad, y0: y0 - h * 0.45 - pad, x1: x1 + pad, y1: y1 + pad };   // C2's body runs above its border
  }

  function drawCvmCrop() {
    const c = $('#cvmCrop');
    if (!c || !S.case) return;
    const box = vertebraBox();
    if (!box || !S.filtered) { c.hidden = !box; return; }
    c.hidden = false;
    const dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth || 96, H = c.clientHeight || 128;
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    const g = c.getContext('2d');
    const s = Math.min(W / (box.x1 - box.x0), H / (box.y1 - box.y0));
    const ox = (W - (box.x1 - box.x0) * s) / 2 - box.x0 * s, oy = (H - (box.y1 - box.y0) * s) / 2 - box.y0 * s;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0b1424';
    g.fillRect(0, 0, W, H);
    g.save();
    g.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
    g.imageSmoothingQuality = 'high';
    g.drawImage(S.filtered, 0, 0);
    g.restore();
    const lm = S.case.landmarks || {};
    g.strokeStyle = 'rgba(199,166,255,.95)';
    g.lineWidth = 1.2;
    for (const o of S.defs.outlines) {
      const pts = o.map((k) => lm[k]);
      if (pts.some((v) => !v)) continue;
      g.beginPath();
      pts.forEach((v, i) => { const X = ox + v.x * s, Y = oy + v.y * s; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); });
      g.stroke();
    }
  }

  function zoomToVertebrae() {
    const box = vertebraBox();
    if (!box) return;
    const r = cv.getBoundingClientRect();
    const s = Math.min(r.width / (box.x1 - box.x0), r.height / (box.y1 - box.y0)) * 0.8;
    S.view = { scale: s, tx: r.width / 2 - (box.x0 + box.x1) / 2 * s, ty: r.height / 2 - (box.y0 + box.y1) / 2 * s };
    draw();
  }

  function renderMeasures() {
    const a = S.analysis;
    const t = $('#measTable');
    if (!a) { t.innerHTML = ''; return; }
    let html = '';
    let grp = null;
    let n = 0;
    const thirdsRow = () => (missingThirds()
      ? '<tr class="addRow"><td colspan="4"><button class="linkBtn" type="button" id="addThirds">Add Tr, G\', Stms, Stmi and Me\' - for the soft-tissue thirds and GALL</button></td></tr>' : '');
    for (const m of a.measurements) {
      if (m.group !== grp) {
        if (grp === 'Facial thirds') html += thirdsRow();
        grp = m.group; html += `<tr class="g"><td colspan="4">${esc(grp)}</td></tr>`;
      }
      const z = m.z;
      const cls = z == null ? '' : Math.abs(z) > 2 ? 'w2' : Math.abs(z) > 1 ? 'w1' : '';
      const val = fmtVal(m);
      const norm = m.norm ? `${m.norm.mean}±${m.norm.sd}` : '';
      const dev = (m.value != null && z != null) ? `<div class="dev"><div class="band"></div><div class="mk" style="left:${clamp(50 + z * 100 / 6, 2, 98)}%"></div></div>` : '';
      if (m.value != null) n++;
      html += `<tr class="${cls}" title="${esc(m.desc)}"><td>${esc(m.label)}</td>`
        + (m.value == null ? `<td class="note" colspan="3">${esc(m.note)}</td>` : `<td class="v">${esc(val)}</td><td class="nm">${esc(norm)}</td><td>${dev}</td>`)
        + '</tr>';
    }
    if (grp === 'Facial thirds') html += thirdsRow();
    t.innerHTML = html;
    const add = $('#addThirds', t);
    if (add) add.onclick = addThirds;
    $('#measSub').textContent = `${n} of ${a.measurements.length}`;
  }

  function outlineHint() {
    const ol = (S.analysis && S.analysis.outlines) || [];
    if (!ol.length) return '';
    if (!S.outlines) return '<p class="hint">Outlines hidden · <button class="linkBtn" id="bOutlOn" type="button">show them</button> (O)</p>';
    const adj = ol.filter((o) => o.adjusted).length;
    return `<p class="hint">Outlines: drag a small white dot to fit the curve to the x-ray; drag a tooth to move it whole (a molar's small squares turn and size it)${adj ? ` · ${adj} fitted by hand · <button class="linkBtn" id="bRedraw" type="button">redraw from the points</button>` : ''}.</p>`;
  }

  function setHint(h) {
    const el = $('#vHint');
    el.hidden = !h;
    el.innerHTML = h || '';
  }

  // ------------------------------------------------------------------ the viewer
  const cv = $('#cv');
  const ctx = cv.getContext('2d');

  function resizeCanvas() {
    const r = cv.getBoundingClientRect();
    S.dpr = window.devicePixelRatio || 1;
    cv.width = Math.max(1, Math.round(r.width * S.dpr));
    cv.height = Math.max(1, Math.round(r.height * S.dpr));
    draw();
  }

  function rebuildFiltered() {
    if (!S.img) return;
    const c = document.createElement('canvas');
    c.width = S.img.naturalWidth;
    c.height = S.img.naturalHeight;
    const x = c.getContext('2d');
    x.filter = `brightness(${S.bright}%) contrast(${S.contrast}%)${S.invert ? ' invert(1)' : ''}`;
    x.drawImage(S.img, 0, 0);
    S.filtered = c;
    draw();
    drawCvmCrop();
  }

  function fit() {
    if (!S.case) return;
    const r = cv.getBoundingClientRect();
    const w = S.case.image.w, h = S.case.image.h;
    const s = Math.min(r.width / w, r.height / h) * 0.96;
    S.fitScale = s;
    S.view = { scale: s, tx: (r.width - w * s) / 2, ty: (r.height - h * s) / 2 };
    draw();
  }

  const toScreen = (x, y) => [S.view.tx + x * S.view.scale, S.view.ty + y * S.view.scale];
  const toImage = (sx, sy) => [(sx - S.view.tx) / S.view.scale, (sy - S.view.ty) / S.view.scale];

  function zoomAt(sx, sy, f) {
    const [ix, iy] = toImage(sx, sy);
    S.view.scale = clamp(S.view.scale * f, S.fitScale * 0.5, S.fitScale * 16);
    S.view.tx = sx - ix * S.view.scale;
    S.view.ty = sy - iy * S.view.scale;
    draw();
  }

  let anim = 0;
  function focusCurrent(animate = true) {
    if (!S.follow || !S.case || !S.img) return;
    const code = S.mode === 'anchors' ? null : S.cur;
    const v = code && S.case.landmarks[code];
    if (!v) return;
    const r = cv.getBoundingClientRect();
    const target = Math.max(S.view.scale, S.fitScale * 2.4);
    const goal = { scale: target, tx: r.width * 0.5 - v.x * target, ty: r.height * 0.45 - v.y * target };
    const [sx, sy] = toScreen(v.x, v.y);
    const inside = sx > r.width * 0.2 && sx < r.width * 0.8 && sy > r.height * 0.18 && sy < r.height * 0.8 && S.view.scale >= S.fitScale * 2.2;
    if (inside) return;
    if (!animate) { S.view = goal; draw(); return; }
    const from = { ...S.view };
    const t0 = performance.now();
    cancelAnimationFrame(anim);
    const stepA = (t) => {
      const k = Math.min(1, (t - t0) / 180);
      const e = 1 - Math.pow(1 - k, 3);
      S.view = { scale: from.scale + (goal.scale - from.scale) * e, tx: from.tx + (goal.tx - from.tx) * e, ty: from.ty + (goal.ty - from.ty) * e };
      draw();
      if (k < 1) anim = requestAnimationFrame(stepA);
    };
    anim = requestAnimationFrame(stepA);
  }

  function draw() {
    if (S.raf) return;
    S.raf = requestAnimationFrame(() => { S.raf = 0; paint(); });
  }

  function pointsForDraw() {
    if (!S.case) return {};
    const out = {};
    for (const [c, v] of Object.entries(S.case.landmarks || {})) out[c] = v;
    if (S.mode === 'anchors') for (const [c, v] of Object.entries(S.anchorPts)) out[c] = { x: v[0], y: v[1], by: 'doctor' };
    if (S.ptr && S.ptr.drag && S.ptr.moved) out[S.ptr.drag] = { ...out[S.ptr.drag], x: S.ptr.ix, y: S.ptr.iy, by: 'doctor' };
    const u = S.ptr && S.ptr.moved && S.ptr.unit;
    if (u && u.kind === 'points') {
      for (const c of u.codes) if (u.from[c]) out[c] = { ...out[c], x: u.from[c][0] + S.ptr.ix - u.x0, y: u.from[c][1] + S.ptr.iy - u.y0, by: 'doctor' };
    }
    return out;
  }

  function paintScene(c2, view, dpr, opts = {}) {
    const W = c2.canvas.width, H = c2.canvas.height;
    c2.setTransform(1, 0, 0, 1, 0, 0);
    c2.fillStyle = '#0b1424';
    c2.fillRect(0, 0, W, H);
    if (!S.filtered) return;
    c2.setTransform(dpr * view.scale, 0, 0, dpr * view.scale, dpr * view.tx, dpr * view.ty);
    c2.imageSmoothingEnabled = true;
    c2.imageSmoothingQuality = 'high';
    c2.drawImage(S.filtered, 0, 0);
    c2.setTransform(dpr, 0, 0, dpr, 0, 0);
    const P = pointsForDraw();
    const scr = (v) => [view.tx + v.x * view.scale, view.ty + v.y * view.scale];
    const K = opts.k || 1;                     // printing draws on a bigger canvas: thicker lines, bigger dots
    if (S.lines || opts.print) {
      c2.lineWidth = 1.3 * K;
      for (const l of S.defs.lines) {
        const a = endOf(P, l.a) || (l.name === 'MP' ? P.Go : null), b = endOf(P, l.b);   // MP: Go-Me until the lower-border point is placed
        if (!a || !b) continue;
        let [x1, y1] = scr(a), [x2, y2] = scr(b);
        if (LONG.has(l.name)) {
          const dx = x2 - x1, dy = y2 - y1;
          x1 -= dx * 0.12; y1 -= dy * 0.12; x2 += dx * 0.12; y2 += dy * 0.12;
        }
        c2.strokeStyle = LINE_COLORS[l.name] || '#FFFFFF';
        c2.globalAlpha = 0.8;
        c2.beginPath(); c2.moveTo(x1, y1); c2.lineTo(x2, y2); c2.stroke();
      }
      // Wits: A and B dropped onto the occlusal plane (molar contact to the incisor overlap)
      const opFront = endOf(P, 'U1T+L1T');
      if (P.A && P.B && P.MOL && opFront) {
        const [mx, my] = scr(P.MOL), [px, py] = scr(opFront);
        const dx = px - mx, dy = py - my, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
        c2.setLineDash([3 * K, 3 * K]);
        c2.strokeStyle = '#9DD9FF';
        for (const k of ['A', 'B']) {
          const [ax, ay] = scr(P[k]);
          const t = (ax - mx) * ux + (ay - my) * uy;
          c2.beginPath(); c2.moveTo(ax, ay); c2.lineTo(mx + ux * t, my + uy * t); c2.stroke();
        }
        c2.setLineDash([]);
      }
      c2.strokeStyle = GROUP_COLORS.cvm;
      for (const o of S.defs.outlines) {
        const pts = o.map((c) => P[c]).filter(Boolean);
        if (pts.length !== o.length) continue;
        c2.beginPath();
        pts.forEach((v, i) => { const [x, y] = scr(v); if (i) c2.lineTo(x, y); else c2.moveTo(x, y); });
        c2.stroke();
      }
      c2.globalAlpha = 1;
    }
    // the upper incisor shaded by where it sits against Andrews' GALL line (shown with the lines): ahead of it a see-
    // through red, on it (within the norm's band) green, behind it dark - the same call as the summary's
    const u1row = S.analysis && S.analysis.gall && (S.lines || opts.print) && (S.analysis.measurements || []).find((m) => m.key === 'U1_GALL');
    const u1o = u1row && u1row.value != null && (S.analysis.outlines || []).find((o) => o.key === 'u1');
    if (u1o) {
      const nm = u1row.norm || { mean: 0, sd: 2 }, v = u1row.value;
      c2.fillStyle = v > nm.mean + nm.sd ? 'rgba(255,59,48,.33)' : v < nm.mean - nm.sd ? 'rgba(0,0,0,.5)' : 'rgba(52,211,120,.33)';
      c2.beginPath();
      splinePts(outlineDots(u1o, P), true).forEach((q, i) => { const [x, y] = scr({ x: q[0], y: q[1] }); if (i) c2.lineTo(x, y); else c2.moveTo(x, y); });
      c2.closePath();
      c2.fill();
    }
    // the outlines: smooth curves through their dots - landmarks where they are now (also while dragged), and the
    // free dots in between, drawn small and white, to drag where the x-ray shows the edge
    if ((S.outlines || opts.print) && S.analysis && (S.analysis.outlines || []).length) {
      const drag = S.ptr && S.ptr.ctrl && S.ptr.moved ? { ...S.ptr.ctrl, x: S.ptr.ix, y: S.ptr.iy } : null;
      c2.lineJoin = 'round';
      c2.lineCap = 'round';
      const dots = [], handles = [];
      for (const o of S.analysis.outlines) {
        const xy = outlineDots(o, P, drag);
        if (xy.length < 2) continue;
        const soft = o.group === 'soft';
        c2.strokeStyle = GROUP_COLORS[o.group] || '#FFFFFF';
        c2.globalAlpha = opts.print ? 0.95 : soft ? 0.9 : 0.75;
        c2.lineWidth = (soft ? 1.7 : 1.3) * K;
        c2.beginPath();
        splinePts(xy, o.closed).forEach((q, i) => { const [x, y] = scr({ x: q[0], y: q[1] }); if (i) c2.lineTo(x, y); else c2.moveTo(x, y); });
        if (o.closed) c2.closePath();
        c2.stroke();
        if (!opts.print && !o.unit) o.ctrl.forEach((c, i) => { if (typeof c !== 'string') dots.push(drag && drag.key === o.key && drag.idx === i ? [drag.x, drag.y] : c); });
        if (!opts.print && o.unit === 'handles') handles.push(...unitNow(o, P));
      }
      c2.globalAlpha = 1;
      c2.lineCap = 'butt';
      c2.fillStyle = 'rgba(255,255,255,.92)';
      c2.strokeStyle = 'rgba(11,20,36,.9)';
      c2.lineWidth = 1;
      for (const q of dots) {
        const [x, y] = scr({ x: q[0], y: q[1] });
        c2.beginPath(); c2.arc(x, y, 2.6, 0, Math.PI * 2); c2.fill(); c2.stroke();
      }
      // a molar's handles (crown, root ends): small squares, to turn and size it; the tooth itself moves it
      c2.fillStyle = 'rgba(255,255,255,.92)';
      for (const q of handles) {
        const [x, y] = scr({ x: q[0], y: q[1] });
        c2.fillRect(x - 3.2, y - 3.2, 6.4, 6.4); c2.strokeRect(x - 3.2, y - 3.2, 6.4, 6.4);
      }
    }
    // Andrews' GALL: a true vertical (the x-ray's own vertical) through the forehead, the forehead's FA point (FFA) and the
    // upper incisor's FA point
    const gall = S.analysis && S.analysis.gall;
    if (gall && (S.lines || opts.print)) {
      const [x1, y1] = scr({ x: gall.line[0][0], y: gall.line[0][1] }), [x2, y2] = scr({ x: gall.line[1][0], y: gall.line[1][1] });
      c2.strokeStyle = '#F6AF24';
      c2.fillStyle = '#F6AF24';
      c2.lineWidth = 1.3 * K;
      c2.globalAlpha = 0.9;
      c2.setLineDash([7 * K, 5 * K]);
      c2.beginPath(); c2.moveTo(x1, y1); c2.lineTo(x2, y2); c2.stroke();
      c2.setLineDash([]);
      c2.globalAlpha = 1;
      c2.font = `700 ${11 * K}px Montserrat, system-ui, sans-serif`;
      c2.lineWidth = 3 * K;
      c2.strokeStyle = 'rgba(11,20,36,.85)';
      c2.strokeText('GALL', x1 + 6 * K, y1 + 14 * K);
      c2.fillText('GALL', x1 + 6 * K, y1 + 14 * K);
      for (const [q, t] of [[gall.ffa, 'FFA'], [gall.fa, 'FA']]) {
        const [x, y] = scr({ x: q[0], y: q[1] });
        c2.strokeStyle = '#F6AF24';
        c2.lineWidth = 1.6 * K;
        c2.beginPath(); c2.moveTo(x - 5 * K, y); c2.lineTo(x + 5 * K, y); c2.moveTo(x, y - 5 * K); c2.lineTo(x, y + 5 * K); c2.stroke();
        c2.font = `600 ${10 * K}px Montserrat, system-ui, sans-serif`;
        c2.lineWidth = 3 * K;
        c2.strokeStyle = 'rgba(11,20,36,.85)';
        c2.strokeText(t, x + 7 * K, y + 12 * K);
        c2.fillStyle = '#F6AF24';
        c2.fillText(t, x + 7 * K, y + 12 * K);
      }
    }
    // Andrews' Six Elements (with the lines): Will's plane - square to the occlusal plane through the lower incisor's FA
    // point, where pogonion belongs -, the lip line the upper FA point is judged against, and the incisors set upright
    const andr = S.analysis && S.analysis.andrews && S.analysis.andrews.draw;
    if (andr && (S.lines || opts.print)) {
      const P = (q) => scr({ x: q[0], y: q[1] });
      const seg = (a, b) => { const [x1, y1] = P(a), [x2, y2] = P(b); c2.beginPath(); c2.moveTo(x1, y1); c2.lineTo(x2, y2); c2.stroke(); };
      c2.strokeStyle = '#64F4C9';
      c2.lineWidth = 1.3 * K;
      c2.globalAlpha = 0.9;
      c2.setLineDash([7 * K, 5 * K]);
      seg(andr.wills[0], andr.wills[1]);
      if (andr.lip) { c2.setLineDash([3 * K, 3 * K]); seg(andr.lip[0], andr.lip[1]); }
      if (andr.ghost) {
        c2.strokeStyle = '#FFFFFF';
        c2.setLineDash([2 * K, 4 * K]);
        c2.lineWidth = 2 * K;
        for (const gq of Object.values(andr.ghost)) seg(gq[0], gq[1]);
      }
      c2.setLineDash([]);
      c2.globalAlpha = 1;
      {
        const [x, y] = P(andr.wills[1]);
        c2.font = `700 ${11 * K}px Montserrat, system-ui, sans-serif`;
        c2.lineWidth = 3 * K;
        c2.strokeStyle = 'rgba(11,20,36,.85)';
        c2.strokeText('Will\'s', x + 6 * K, y - 4 * K);
        c2.fillStyle = '#64F4C9';
        c2.fillText('Will\'s', x + 6 * K, y - 4 * K);
      }
      {
        const [x, y] = P(andr.fa_l);
        c2.strokeStyle = '#64F4C9';
        c2.lineWidth = 1.6 * K;
        c2.beginPath(); c2.moveTo(x - 5 * K, y); c2.lineTo(x + 5 * K, y); c2.moveTo(x, y - 5 * K); c2.lineTo(x, y + 5 * K); c2.stroke();
      }
    }
    // the nasion-rod ruler the pixel size was measured on: its marks circled
    const rl = !opts.print && S.lines && S.case && S.case.ruler;
    if (rl && (rl.points || []).length) {
      c2.strokeStyle = '#64F4C9';
      c2.lineWidth = 1.5;
      const rr = Math.max(7, 0.08 * (rl.spacing_px || 0) * view.scale);    // a little bigger than the mark at any zoom
      for (const [rx, ry] of rl.points) {
        const [x, y] = scr({ x: rx, y: ry });
        c2.beginPath(); c2.arc(x, y, rr, 0, Math.PI * 2); c2.stroke();
      }
      const [lx, ly] = scr({ x: rl.points[0][0], y: rl.points[0][1] });
      c2.font = '600 11px Montserrat, system-ui, sans-serif';
      c2.fillStyle = '#64F4C9';
      c2.fillText(`marks ${rl.mark_mm || 10} mm apart`, lx + rr + 6, ly + 4);
    }
    // points
    c2.font = `600 ${11 * K}px Montserrat, system-ui, sans-serif`;
    for (const code of S.order) {
      const v = P[code];
      if (!v) continue;
      const [x, y] = scr(v);
      const col = GROUP_COLORS[S.lm[code].group];
      const isCur = !opts.print && code === S.cur && S.mode !== 'anchors';
      const r = (isCur ? 5.5 : 4) * K;
      if (isCur) {
        c2.strokeStyle = 'rgba(255,255,255,.55)';
        c2.lineWidth = 1;
        c2.beginPath(); c2.moveTo(x - 22, y); c2.lineTo(x - 9, y); c2.moveTo(x + 9, y); c2.lineTo(x + 22, y);
        c2.moveTo(x, y - 22); c2.lineTo(x, y - 9); c2.moveTo(x, y + 9); c2.lineTo(x, y + 22); c2.stroke();
        c2.strokeStyle = '#FFFFFF';
        c2.lineWidth = 2;
        c2.beginPath(); c2.arc(x, y, 9, 0, Math.PI * 2); c2.stroke();
      }
      if (!opts.print && (v.by === 'model' || v.by === 'import') && v.conf != null && v.conf < 0.5) {
        c2.strokeStyle = '#F6AF24';
        c2.lineWidth = 2;
        c2.setLineDash([3, 2]);
        c2.beginPath(); c2.arc(x, y, 7.5, 0, Math.PI * 2); c2.stroke();
        c2.setLineDash([]);
      }
      c2.beginPath(); c2.arc(x, y, r, 0, Math.PI * 2);
      if (v.by === 'doctor' || opts.print) { c2.fillStyle = col; c2.fill(); c2.lineWidth = 1.2 * K; c2.strokeStyle = '#0b1424'; c2.stroke(); }
      else { c2.lineWidth = 2; c2.strokeStyle = col; c2.stroke(); }
      if (S.labels || isCur || opts.print) {
        c2.lineWidth = 3 * K;
        c2.strokeStyle = 'rgba(11,20,36,.85)';
        c2.strokeText(lab(code), x + 7 * K, y - 6 * K);
        c2.fillStyle = isCur ? '#FFFFFF' : col;
        c2.fillText(lab(code), x + 7 * K, y - 6 * K);
      }
    }
    // ruler
    if (S.ruler.length && !opts.print) {
      c2.strokeStyle = '#64F4C9';
      c2.fillStyle = '#64F4C9';
      c2.lineWidth = 2;
      const pts = S.ruler.map((p) => scr({ x: p[0], y: p[1] }));
      if (pts.length === 1 && S.hover) pts.push(S.hover);
      c2.beginPath(); pts.forEach(([x, y], i) => (i ? c2.lineTo(x, y) : c2.moveTo(x, y))); c2.stroke();
      for (const [x, y] of pts) { c2.beginPath(); c2.arc(x, y, 3.5, 0, Math.PI * 2); c2.fill(); }
    }
  }

  function paint() { paintScene(ctx, S.view, S.dpr); updateTip(); scheduleLoupe(); }

  // ------------------------------------------------------------------ the magnifying glass that follows the mouse
  const LOUPE_D = 220;          // its size on screen (px)
  let loupeRaf = 0;
  function scheduleLoupe() {
    if (!loupeRaf) loupeRaf = requestAnimationFrame(() => { loupeRaf = 0; drawLoupe(); });
  }

  function drawLoupe() {
    const el = $('#loupe');
    if (!el) return;
    const p = S.ptr;
    if (!loupeOn() || !S.case || !S.img || !S.filtered || !S.mouse || $('#caseView').hidden
        || document.querySelector('dialog[open]') || (p && p.pan && p.moved)) {
      el.hidden = true;
      return;
    }
    const D = LOUPE_D, dpr = S.dpr || 1;
    if (el.width !== Math.round(D * dpr)) { el.width = Math.round(D * dpr); el.height = Math.round(D * dpr); }
    const [sx, sy] = S.mouse;
    const [ix, iy] = toImage(sx, sy);
    const z = Math.max(S.view.scale * 1.5, Math.min(S.view.scale * 3, 8));   // about 3x what is on screen
    const c2 = el.getContext('2d');
    paintScene(c2, { scale: z, tx: D / 2 - ix * z, ty: D / 2 - iy * z }, dpr, { loupe: true });
    c2.setTransform(dpr, 0, 0, dpr, 0, 0);                                     // the crosshair: where a click lands
    c2.strokeStyle = 'rgba(100,244,201,.95)';
    c2.lineWidth = 1;
    const c = D / 2;
    c2.beginPath();
    c2.moveTo(c - 16, c); c2.lineTo(c - 5, c); c2.moveTo(c + 5, c); c2.lineTo(c + 16, c);
    c2.moveTo(c, c - 16); c2.lineTo(c, c - 5); c2.moveTo(c, c + 5); c2.lineTo(c, c + 16);
    c2.stroke();
    el.style.left = `${sx - D / 2}px`;
    el.style.top = `${sy - D / 2}px`;
    el.hidden = false;
  }

  function setLoupeKeep(on) {               // the Loupe button and M: keep it on (remembered on this computer)
    S.loupeKeep = on;
    if (!on) S.loupePeek = false;
    $('#tLoupe').classList.toggle('on', S.loupeKeep);
    try { localStorage.setItem('xr.loupeKeep', S.loupeKeep ? '1' : '0'); } catch (e) { /* a private window: this page only */ }
    scheduleLoupe();
  }
  const toggleLoupe = () => setLoupeKeep(!S.loupeKeep);

  // the curve through an outline's dots: centripetal Catmull-Rom (as xray/outlines.py draws it for its tests)
  function splinePts(P, closed, per = 10) {
    const n = P.length;
    if (n < 3) return P.slice();
    const ext = closed ? [P[n - 1], ...P, P[0], P[1]]
      : [[2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1]], ...P, [2 * P[n - 1][0] - P[n - 2][0], 2 * P[n - 1][1] - P[n - 2][1]]];
    const out = [];
    const kn = (a, b) => Math.max(1e-6, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
    const mix = (a, b, wa, wb) => [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb];
    for (let i = 1; i < ext.length - 2; i++) {
      const p0 = ext[i - 1], p1 = ext[i], p2 = ext[i + 1], p3 = ext[i + 2];
      if (Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) < 1e-9) { out.push(p1); continue; }
      const t0 = 0, t1 = kn(p0, p1), t2 = t1 + kn(p1, p2), t3 = t2 + kn(p2, p3);
      for (let k = 0; k < per; k++) {
        const t = t1 + (t2 - t1) * k / per;
        const a1 = mix(p0, p1, (t1 - t) / (t1 - t0), (t - t0) / (t1 - t0));
        const a2 = mix(p1, p2, (t2 - t) / (t2 - t1), (t - t1) / (t2 - t1));
        const a3 = mix(p2, p3, (t3 - t) / (t3 - t2), (t - t2) / (t3 - t2));
        const b1 = mix(a1, a2, (t2 - t) / (t2 - t0), (t - t0) / (t2 - t0));
        const b2 = mix(a2, a3, (t3 - t) / (t3 - t1), (t - t1) / (t3 - t1));
        out.push(mix(b1, b2, (t2 - t) / (t2 - t1), (t - t1) / (t2 - t1)));
      }
    }
    out.push(closed ? P[0] : P[n - 1]);
    return out;
  }

  // the move, turn and size taking a0, b0 to a1, b1 (image pixels)
  function simil(a0, b0, a1, b1) {
    const ux = b0[0] - a0[0], uy = b0[1] - a0[1], vx = b1[0] - a1[0], vy = b1[1] - a1[1];
    const uu = ux * ux + uy * uy || 1e-9;
    const c = (ux * vx + uy * vy) / uu, s = (ux * vy - uy * vx) / uu;
    return (p) => { const x = p[0] - a0[0], y = p[1] - a0[1]; return [a1[0] + c * x - s * y, a1[1] + s * x + c * y]; };
  }

  // a tooth: where its handles were when the server drew it (its dots, o.xy, go with them)...
  function baseOf(o) {
    if (!o.base) {
      o.base = o.unit === 'points' ? o.handles.map((c) => { const i = o.ctrl.indexOf(c); return i >= 0 ? o.xy[i].slice() : null; })
        : (o.handles || []).map((h) => h.slice());
    }
    return o.base;
  }

  // ...and where they are now: its two points, or its handles (as dragged)
  function unitNow(o, P) {
    if (o.unit === 'points') return o.handles.map((c) => (P[c] ? [P[c].x, P[c].y] : null));
    const u = S.ptr && S.ptr.moved && S.ptr.unit;
    return u && u.key === o.key && u.now ? u.now : o.handles;
  }

  // an outline's dots in image pixels: a landmark dot where that landmark is now (or is being dragged to)
  function outlineDots(o, P, drag) {
    if (o.unit) {
      const from = baseOf(o), to = unitNow(o, P);
      if (!from || !to || from.some((v) => !v) || to.some((v) => !v)) return o.xy.map((q) => q.slice());
      const f = simil(from[0], from[1], to[0], to[1]);
      return o.xy.map(f);
    }
    const out = [];
    o.ctrl.forEach((c, i) => {
      if (drag && drag.key === o.key && drag.idx === i) out.push([drag.x, drag.y]);
      else if (typeof c === 'string') { const v = P[c]; if (v) out.push([v.x, v.y]); }
      else out.push(c);
    });
    return out;
  }

  function hitCtrl(sx, sy) {                // a free outline dot under the mouse
    if (!S.outlines || !S.analysis) return null;
    let best = null, bd = 8;
    for (const o of S.analysis.outlines || []) {
      if (o.unit) continue;
      o.ctrl.forEach((c, i) => {
        if (typeof c === 'string') return;
        const [x, y] = toScreen(c[0], c[1]);
        const d = Math.hypot(x - sx, y - sy);
        if (d < bd) { bd = d; best = { key: o.key, idx: i }; }
      });
    }
    return best;
  }

  function hitUnitHandle(sx, sy) {           // a molar's handle under the mouse
    if (!S.outlines || !S.analysis) return null;
    let best = null, bd = 9;
    for (const o of S.analysis.outlines || []) {
      if (o.unit !== 'handles' || !o.handles) continue;
      o.handles.forEach((h, i) => {
        const [x, y] = toScreen(h[0], h[1]);
        const d = Math.hypot(x - sx, y - sy);
        if (d < bd) { bd = d; best = { key: o.key, idx: i }; }
      });
    }
    return best;
  }

  function hitUnitBody(sx, sy) {             // a tooth under the mouse (inside its outline, or on it)
    if (!S.outlines || !S.analysis) return null;
    const P = pointsForDraw();
    for (const o of S.analysis.outlines || []) {
      if (!o.unit) continue;
      const poly = splinePts(outlineDots(o, P), true, 6).map((q) => toScreen(q[0], q[1]));
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if ((yi > sy) !== (yj > sy) && sx < (xj - xi) * (sy - yi) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) return { key: o.key };
    }
    return null;
  }

  // where a tooth's handles go as it is dragged: all of it (by the tooth), or one end about the other (by a handle)
  function unitDragged(u, ix, iy) {
    const dx = ix - u.x0, dy = iy - u.y0;
    if (u.handle == null) return u.from.map((h) => [h[0] + dx, h[1] + dy]);
    return u.from.map((h, i) => (i === u.handle ? [h[0] + dx, h[1] + dy] : h.slice()));
  }

  function finishUnit(p) {                  // a tooth let go: its points (incisor) or its handles (molar) saved
    const u = p.unit, dx = p.ix - u.x0, dy = p.iy - u.y0;
    if (u.kind === 'points') {
      const codes = u.codes.filter((c) => u.from[c]);
      setPoints(codes.map((c) => [c, u.from[c][0] + dx, u.from[c][1] + dy]), codes.map((c) => u.old[c]));
      return;
    }
    const o = (S.analysis.outlines || []).find((q) => q.key === u.key);
    if (!o) return;
    baseOf(o);
    S.undo.push({ unit: o.key, old: { handles: o.handles.map((h) => h.slice()), adjusted: o.adjusted } });
    if (S.undo.length > 300) S.undo.shift();
    o.handles = unitDragged(u, p.ix, p.iy).map((h) => [Math.round(h[0] * 10) / 10, Math.round(h[1] * 10) / 10]);
    o.adjusted = true;
    S.pendingContours = { ...(S.pendingContours || {}), [o.key]: o.handles };
    scheduleSave();
    toldOutlineLearning();
    renderTrace();
    draw();
  }

  function toldOutlineLearning() {          // once a session: an outline fixed on a confirmed x-ray is a lesson
    if (S.case.status === 'confirmed' && !S.toldOutlines) {
      S.toldOutlines = true;
      toast('Saved. The app learns outline shapes from the ones you fix on confirmed x-rays.', false, 6000);
    }
  }

  function moveCtrl(ref, x, y) {            // a dot dragged: that outline keeps its dots as left (saved with the x-ray)
    const o = (S.analysis.outlines || []).find((q) => q.key === ref.key);
    if (!o) return;
    S.undo.push({ contour: o.key, old: { ctrl: o.ctrl.map((c) => (Array.isArray(c) ? [...c] : c)), adjusted: o.adjusted } });
    if (S.undo.length > 300) S.undo.shift();
    o.ctrl = o.ctrl.map((c, i) => (i === ref.idx ? [Math.round(x * 10) / 10, Math.round(y * 10) / 10] : c));
    o.adjusted = true;
    S.pendingContours = { ...(S.pendingContours || {}), [o.key]: o.ctrl };
    scheduleSave();
    toldOutlineLearning();
    renderTrace();
    draw();
  }

  async function redrawOutlines() {
    if (!await ask('Redraw the outlines?', 'Every outline goes back to being drawn from the points (and the soft-tissue profile followed on the x-ray); the dots you moved are forgotten.', 'Redraw')) return;
    await flushSave();
    try { applyServer(await api(`/api/cases/${enc(S.case.id)}`, { method: 'PATCH', body: { contours: null } }), false); } catch (e) { toast(e.message, true); }
  }

  function toggleOutlines() {
    S.outlines = !S.outlines;
    $('#tOutline').classList.toggle('on', S.outlines);
    try { localStorage.setItem('xr.outlines', S.outlines ? '1' : '0'); } catch (e) { /* a private window: this page only */ }
    renderTrace();
    draw();
  }

  function peekLoupe() {                    // a right-click on the x-ray: show it here, or put it away
    if (loupeOn()) { S.loupePeek = false; if (S.loupeKeep) setLoupeKeep(false); }
    else S.loupePeek = true;
    scheduleLoupe();
  }

  function endPeek() {                      // the point is placed: the glass that a right-click brought goes away
    if (S.loupePeek) { S.loupePeek = false; scheduleLoupe(); }
  }

  // ------------------------------------------------------------------ the pop-up that says what a point is
  function tipStatus(v) {
    if (!v) return 'not placed yet';
    if (v.by === 'doctor') return 'checked';
    if (v.by === 'model') return `placed by the app${v.conf != null ? ` · ${Math.round(v.conf * 100)}% sure` : ''}`;
    if (v.by === 'import') return v.conf != null && v.conf < 1 ? 'from iOrtho · check it' : 'from iOrtho · matches its numbers';
    return 'from the average tracing · check it';
  }

  function updateTip() {
    const el = $('#ptTip');
    if (!el) return;
    if (!S.tips || !S.case || !S.img || $('#caseView').hidden || document.querySelector('dialog[open]') || (S.ptr && S.ptr.pan && S.ptr.moved)) {
      el.hidden = true;
      return;
    }
    const P = pointsForDraw();
    let code = null, at = null, html = '';
    if (S.ptr && S.ptr.drag && S.ptr.moved) { code = S.ptr.drag; at = toScreen(S.ptr.ix, S.ptr.iy); }
    else if (S.mode === 'anchors' && S.hover) {
      code = S.defs.anchors[S.anchorIdx];
      at = S.hover;
      const d = S.lm[code];
      html = `<div class="tHd"><span class="dot" style="background:${GROUP_COLORS[d.group]}"></span><b>${esc(lab(code))}</b>${esc(d.name)}</div>`
        + `<div class="tDef">${esc(d.definition)}</div><div class="tSt">click it · ${S.anchorIdx + 1} of 3</div>`;
    } else if (S.hoverPt && P[S.hoverPt]) { code = S.hoverPt; at = toScreen(P[code].x, P[code].y); }
    // (not shown for the current point otherwise: the Tracing card and the hint already say what it is, and a
    // box parked next to it covers the very spot to click)
    if (!code || !at || !S.lm[code]) { el.hidden = true; return; }
    if (!html) {
      const d = S.lm[code];
      const v = (S.case.landmarks || {})[code];
      html = `<div class="tHd"><span class="dot" style="background:${GROUP_COLORS[d.group]}"></span><b>${esc(lab(code))}</b>${esc(d.name)}</div>`
        + `<div class="tDef">${esc(d.definition)}</div><div class="tSt">${esc(S.ptr && S.ptr.drag ? 'moving' : tipStatus(v))}</div>`;
    }
    if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
    el.hidden = false;
    const W = cv.clientWidth, H = cv.clientHeight, w = el.offsetWidth, h = el.offsetHeight;
    const besideLoupe = loupeOn() && S.mouse && !$('#loupe').hidden;
    let x, y;
    if (besideLoupe) {                                           // beside the magnifying glass, not under it
      const [mx, my] = S.mouse;
      x = mx + LOUPE_D / 2 + 12;
      y = my - h / 2;
      if (x + w > W - 8) x = mx - LOUPE_D / 2 - 12 - w;
    } else {
      x = at[0] + 18; y = at[1] - h - 16;                        // above and to the right of the point...
      if (x + w > W - 8) x = at[0] - w - 18;                     // ...or to its left near the right edge
      if (y < 56) y = at[1] + 20;                                // ...or below it near the top (the toolbar)
    }
    el.style.left = `${clamp(x, 8, Math.max(8, W - w - 8))}px`;
    el.style.top = `${clamp(y, 8, Math.max(8, H - h - 8))}px`;
  }

  function hitPoint(sx, sy) {
    const P = pointsForDraw();
    let best = null, bd = 11;
    for (const [c, v] of Object.entries(P)) {
      const [x, y] = toScreen(v.x, v.y);
      const d = Math.hypot(x - sx, y - sy);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  function wireViewer() {
    new ResizeObserver(() => { const keep = S.view; resizeCanvas(); if (S.case && S.img && S.view === keep && S.view.scale === S.fitScale) fit(); }).observe($('#viewer'));
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
    cv.addEventListener('pointerdown', (e) => {
      if (!S.case || !S.img) return;
      cv.setPointerCapture(e.pointerId);
      const r = cv.getBoundingClientRect();
      const sx = e.clientX - r.left, sy = e.clientY - r.top;
      const pan = e.button === 1 || e.button === 2 || S.space;
      const can = !pan && S.mode !== 'anchors' && S.mode !== 'ruler';
      const hit = can ? hitPoint(sx, sy) : null;
      const uh = can && !hit ? hitUnitHandle(sx, sy) : null;
      const ctrl = can && !hit && !uh ? hitCtrl(sx, sy) : null;
      const ub = can && !hit && !uh && !ctrl ? hitUnitBody(sx, sy) : null;
      const old = hit && S.case.landmarks[hit] ? { ...S.case.landmarks[hit] } : null;
      let unit = null;
      const uo = (uh || ub) && (S.analysis.outlines || []).find((q) => q.key === (uh || ub).key);
      if (uo) {
        const [x0, y0] = toImage(sx, sy);
        unit = { key: uo.key, kind: uo.unit, handle: uh ? uh.idx : null, x0, y0 };
        if (uo.unit === 'points') {
          unit.codes = uo.handles.slice();
          unit.from = {}; unit.old = {};
          for (const c of unit.codes) {
            const v = S.case.landmarks[c];
            if (v) { unit.from[c] = [v.x, v.y]; unit.old[c] = { ...v }; }
          }
        } else unit.from = uo.handles.map((h) => h.slice());
      }
      S.ptr = { id: e.pointerId, button: e.button, sx, sy, x0: S.view.tx, y0: S.view.ty, pan, drag: hit, ctrl, unit, old, moved: false, ix: 0, iy: 0 };
      if (pan) cv.classList.add('panning');
    });
    cv.addEventListener('pointermove', (e) => {
      const r = cv.getBoundingClientRect();
      const sx = e.clientX - r.left, sy = e.clientY - r.top;
      S.mouse = [sx, sy];
      scheduleLoupe();
      const p = S.ptr;
      if (!p) {
        S.hover = [sx, sy];
        const hp = S.mode !== 'anchors' && S.mode !== 'ruler' ? hitPoint(sx, sy) : null;
        const can = S.mode !== 'anchors' && S.mode !== 'ruler';
        const dot = !!hp || (can && (!!hitCtrl(sx, sy) || !!hitUnitHandle(sx, sy)));
        cv.classList.toggle('overpt', dot);
        cv.classList.toggle('overunit', !dot && can && !!hitUnitBody(sx, sy));
        if (hp !== S.hoverPt || S.mode === 'anchors') { S.hoverPt = hp; updateTip(); }
        if (S.mode === 'ruler' && S.ruler.length === 1) draw();
        return;
      }
      const dist = Math.hypot(sx - p.sx, sy - p.sy);
      if (!p.moved && dist > 4) {
        p.moved = true;
        if (!p.drag && !p.ctrl && !p.unit && !p.pan) { p.pan = true; cv.classList.add('panning'); }
      }
      if (!p.moved) return;
      if (p.pan) {
        S.view.tx = p.x0 + (sx - p.sx);
        S.view.ty = p.y0 + (sy - p.sy);
        draw();
      } else if (p.drag || p.ctrl || p.unit) {
        [p.ix, p.iy] = toImage(sx, sy);
        if (p.unit && p.unit.kind === 'handles') p.unit.now = unitDragged(p.unit, p.ix, p.iy);
        draw();
      }
    });
    const end = (e) => {
      const p = S.ptr;
      if (!p) return;
      S.ptr = null;
      cv.classList.remove('panning');
      try { cv.releasePointerCapture(e.pointerId); } catch (err) { /* already released */ }
      if (p.pan && p.moved) return;
      if (p.ctrl && p.moved) { moveCtrl(p.ctrl, p.ix, p.iy); return; }
      if (p.unit && p.moved) { finishUnit(p); return; }
      if (p.drag && p.moved) {
        setPoint(p.drag, p.ix, p.iy, { old: p.old });
        endPeek();
        if (S.case.status === 'confirmed') endCorrecting();
        else selectPoint(p.drag);
        return;
      }
      if (e.type === 'pointercancel') return;
      // a right-click (no drag) brings up the magnifying glass, or puts it away; the middle button only pans
      if (p.button === 2) { peekLoupe(); return; }
      if (p.button === 1) return;
      // a click: while checking points it places the current one when near it (even on top of another dot);
      // farther away, a dot is picked instead; otherwise a click on a dot picks it for a closer look
      if (p.drag && S.mode !== 'review') { selectPoint(p.drag); focusCurrent(); return; }
      const [ix, iy] = toImage(p.sx, p.sy);
      clickAt(ix, iy, p.drag);
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('pointerleave', () => { S.hover = null; S.hoverPt = null; S.mouse = null; updateTip(); scheduleLoupe(); });
  }

  const FAR_MM = 20;          // a click farther than this from the point being placed is not a correction of it

  function mmToPx(mm) {
    const c = S.case.calibration || {};
    if (c.mm_per_px) return mm / c.mm_per_px;
    const lm = S.case.landmarks || {};
    if (lm.S && lm.N) return mm * Math.hypot(lm.S.x - lm.N.x, lm.S.y - lm.N.y) / 68;   // S-N about 68 mm
    return mm * 10;
  }

  function clickAt(ix, iy, hit = null) {
    if (ix < 0 || iy < 0 || ix > S.case.image.w || iy > S.case.image.h) return;
    if (S.mode === 'review' && S.cur) {
      const v = S.case.landmarks[S.cur];
      if (v && Math.hypot(ix - v.x, iy - v.y) > mmToPx(FAR_MM)) {
        if (hit && hit !== S.cur) { selectPoint(hit); focusCurrent(); return; }          // another dot: go to it
        if (S.correcting) { endCorrecting(); return; }                                  // a confirmed tracing: let go
        toast(`That is far from ${lab(S.cur)} - nothing moved. Click near ${lab(S.cur)} to move it, or click another dot to go to it.`, false, 4000);
        return;
      }
    }
    if (S.mode === 'anchors') {
      const code = S.defs.anchors[S.anchorIdx];
      S.anchorPts[code] = [ix, iy];
      S.anchorIdx++;
      endPeek();
      if (S.anchorIdx >= S.defs.anchors.length) placeFromAnchors();
      else { renderTrace(); draw(); }
    } else if (S.mode === 'review' && S.cur && S.correcting) {
      setPoint(S.cur, ix, iy);
      endPeek();
      endCorrecting();
    } else if (S.mode === 'review' && S.cur) {
      setPoint(S.cur, ix, iy, { advance: true });
      endPeek();
    } else if (S.mode === 'ruler') {
      S.ruler.push([ix, iy]);
      draw();
      if (S.ruler.length === 2) finishRuler();
    }
  }

  // ------------------------------------------------------------------ calibration with a ruler
  function startRuler() {
    if (!S.case) return;
    if (S.mode === 'ruler') { endRuler(); return; }
    S.prevMode = S.mode;
    S.mode = 'ruler';
    S.ruler = [];
    $('#tRuler').classList.add('on');
    setHint('Click the two ends of a known length - e.g. <b>10 mm</b> on the nasion-rod ruler');
  }

  function endRuler() {
    S.mode = S.prevMode || 'idle';
    S.ruler = [];
    S.hover = null;
    $('#tRuler').classList.remove('on');
    renderTrace();
    draw();
  }

  async function finishRuler() {
    const [a, b] = S.ruler;
    const px = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const d = $('#dlgCal');
    $('#calInfo').textContent = `${px.toFixed(1)} pixels between the two clicks. Neighbouring marks on the nasion-rod ruler are ${(S.settings && S.settings.calibration && S.settings.calibration.ruler_mm) || 10} mm apart.`;
    $('#calDefault').checked = S.case.source && S.case.source.format !== 'dicom';
    d.returnValue = '';
    d.showModal();
    $('#calMm').select();
    await new Promise((res) => d.addEventListener('close', res, { once: true }));
    if (d.returnValue === 'ok') {
      const mm = parseFloat($('#calMm').value);
      if (mm > 0 && px > 5) {
        const mmpx = mm / px;
        try {
          const r = await api(`/api/cases/${enc(S.case.id)}`, { method: 'PATCH', body: { calibration: { mm_per_px: mmpx, source: `ruler on this x-ray: ${mm} mm over ${px.toFixed(1)} px` } } });
          applyServer(r, false);
          if ($('#calDefault').checked) {
            await api('/api/settings', { method: 'PUT', body: { calibration: { default_mm_per_px: mmpx } } });
            toast(`Calibrated: ${mmpx.toFixed(4)} mm per pixel - also the default for exported x-rays.`);
          } else toast(`Calibrated: ${mmpx.toFixed(4)} mm per pixel.`);
        } catch (e) { toast(e.message, true); }
      }
    }
    endRuler();
  }

  // ------------------------------------------------------------------ details, confirm, delete, print
  async function openDetails(isNew = false) {
    const d = $('#dlgDetails');
    const c = S.case;
    const p = c.patient || {};
    $('#detailsTitle').textContent = isNew ? 'New x-ray - check the details' : 'X-ray details';
    $('#detailsSave').textContent = isNew ? 'Start tracing' : 'Save';
    $('#detailsThumb').src = `/api/cases/${enc(c.id)}/thumb`;
    $('#dName').value = p.name || '';
    $('#dTaken').value = c.taken || '';
    $('#dChart').value = p.chart || '';
    $('#dDob').value = p.dob || '';
    $('#dSex').value = p.sex || '';
    const cal = c.calibration || {};
    $('#dCal').innerHTML = cal.mm_per_px
      ? `${(+cal.mm_per_px).toFixed(4)} mm per pixel - ${esc(cal.source || '')}`
      : 'Not known for this file: angles and ratios work; for millimetre measurements use <b>Ruler</b> on the x-ray once (it can become the default for exported x-rays).';
    d.returnValue = '';
    d.showModal();
    if (!p.name) $('#dName').focus();
    await new Promise((res) => d.addEventListener('close', res, { once: true }));
    if (d.returnValue !== 'save') return;
    try {
      const r = await api(`/api/cases/${enc(c.id)}`, {
        method: 'PATCH',
        body: { patient: { name: $('#dName').value, chart: $('#dChart').value, dob: $('#dDob').value || null, sex: $('#dSex').value || null }, taken: $('#dTaken').value || null, details_confirmed: true },
      });
      applyServer(r, false);
      await refreshCases();
      refreshSeries();                       // a name or birth date changed: perhaps other x-rays of this patient now
    } catch (e) { toast(e.message, true); }
  }

  async function confirmTracing() {
    await flushSave();
    const lm = S.case.landmarks || {};
    const unchecked = required().filter((c) => lm[c] && lm[c].by !== 'doctor');
    if (unchecked.length && !await ask('Confirm the tracing?',
      `${unchecked.length} point${unchecked.length > 1 ? 's were' : ' was'} not checked one by one (${unchecked.slice(0, 8).map(lab).join(', ')}${unchecked.length > 8 ? '…' : ''}). Confirming files every point as right, and the app learns from it.`,
      'Confirm anyway')) return;
    const far = (S.analysis && S.analysis.stray) || [];
    if (far.length) {
      if (!await ask(far.length > 1 ? 'Check these points first?' : 'Check this point first?',
        `${far.map((q) => `${q.label} (${q.name}) is ${Math.round(q.mm)} mm from where the other points put it`).join('; ')}. A slipped click looks like this. Cancel to go and look - or confirm ${far.length > 1 ? 'them where they are' : 'it where it is'}.`,
        far.length > 1 ? 'They are right - confirm' : 'It is right - confirm')) { selectPoint(far[0].code); focusCurrent(); return; }
    }
    try {
      const r = await api(`/api/cases/${enc(S.case.id)}`, { method: 'PATCH', body: far.length ? { status: 'confirmed', force: true } : { status: 'confirmed' } });
      applyServer(r, true);
      S.mode = 'done';
      S.cur = null;
      renderAll(); draw();
      fit();
      toast('Confirmed. This tracing is now a lesson for the app.');
      refreshCases();
      refreshStatus();
    } catch (e) { toast(e.message, true); }
  }

  async function reopen() {
    try {
      const r = await api(`/api/cases/${enc(S.case.id)}`, { method: 'PATCH', body: { status: 'reopen' } });
      applyServer(r, true);
      startTracing();
      if (S.mode === 'done') {          // every point was checked: walk through them all again, in order
        S.walkAll = true;
        S.mode = 'review';
        S.cur = required()[0];
        renderTrace(); draw(); focusCurrent();
      }
      refreshCases();
    } catch (e) { toast(e.message, true); }
  }

  async function deleteCase() {
    if (!await ask('Delete this x-ray?', `${(S.case.patient || {}).name || 'This x-ray'} - the image and its tracing go to the app's deleted folder (cases\\_deleted on this PC).`, 'Delete')) return;
    try {
      const gone = S.case.id;
      await api(`/api/cases/${enc(gone)}`, { method: 'DELETE' });
      S.pending = {};
      S.cases = S.cases.filter((c) => c.id !== gone);      // its thumbnail is gone too
      showWelcome();
      await refreshCases();
      refreshStatus();
    } catch (e) { toast(e.message, true); }
  }

  async function printReport() {
    await flushSave();
    const c = S.case, a = S.analysis, p = c.patient || {};
    // the tracing, drawn at print resolution
    const w = c.image.w, h = c.image.h;
    const scale = Math.min(1400 / w, 1700 / h);
    const off = document.createElement('canvas');
    off.width = Math.round(w * scale);
    off.height = Math.round(h * scale);
    paintScene(off.getContext('2d'), { scale, tx: 0, ty: 0 }, 1, { print: true, k: Math.max(1, off.width / 650) });
    const img = off.toDataURL('image/jpeg', 0.9);
    const sum = a.summary.map((s) => `<div class="sitem ${esc(s.level)}"><div class="t">${esc(s.title)}</div><div class="c">${esc(s.call)}</div><div class="d">${esc(s.detail)}</div></div>`).join('');
    const cvp = a.cvm && a.cvm.stage && !(c.skipped || []).includes('cvm') ? a.cvm : null;
    const jv = {};
    if (cvp) for (const [k, v] of Object.entries(cvp.judgements || {})) jv[k] = v.value;
    const row = (m) => `<tr><td>${esc(m.label)}</td><td class="v">${esc(fmtVal(m))}</td><td class="nm">${m.norm ? `${m.norm.mean}±${m.norm.sd}` : ''}</td></tr>`;
    const have = a.measurements.filter((m) => m.value != null);
    // every measurement group under the tracing and the summary, in two balanced columns: one page
    const groups = [];
    for (const m of have) {
      if (!groups.length || groups[groups.length - 1].name !== m.group) groups.push({ name: m.group, rows: [] });
      groups[groups.length - 1].rows.push(m);
    }
    const tables = groups.map((gr) => `<table class="mt"><tr class="g"><td colspan="3">${esc(gr.name)}</td></tr>${gr.rows.map(row).join('')}</table>`).join('');
    $('#printArea').innerHTML = `
      <div class="phead"><div><h1>Cephalometric analysis</h1><div class="pmeta">${esc(p.name || '')}${p.chart ? ' · #' + esc(p.chart) : ''}</div></div>
        <div class="pmeta" style="text-align:right">${c.taken ? `X-ray ${esc(fmtDate(c.taken))}` : 'X-ray date not set'}${a.age != null ? ` · age ${a.age}` : ''}${p.sex ? ' · ' + (p.sex === 'F' ? 'female' : 'male') : ''}<br>${c.status === 'confirmed' ? 'Tracing confirmed' : 'Tracing NOT confirmed'} · printed ${esc(fmtDate(new Date().toISOString().slice(0, 10)))}</div></div>
      <div class="pgrid"><div><img class="trace" src="${img}" alt=""></div>
        <div><div class="sum">${sum}</div>${cvp ? `<div class="pcvm">${stageSvg(jv)}${timelineSvg(cvp.stage)}</div>${cvp.overridden ? '<p class="pmeta">CVM read with the doctor\'s picks.</p>' : ''}` : ''}</div></div>
      <div class="pmeas">${tables}</div>
      <div class="pfoot">Next Level Orthodontics · NLO X-Ray Reader · ${esc(calText() || 'not calibrated: millimetre values omitted')}. A tracing aid - the clinical judgement is the doctor's.</div>`;
    setTimeout(() => window.print(), 60);
  }

  // ------------------------------------------------------------------ comparing tracings over time
  // The patient's x-rays drawn on top of each other, superimposed on the cranial base (S-N at S), the maxilla (the
  // palatal plane at ANS) or the mandible (the mandibular plane at menton), each at its own pixel size (millimetres,
  // so growth shows); how far points moved between the first and the last; and every measurement side by side.
  const CMP_COLORS = ['#11203A', '#D8412E', '#1D3EA9', '#1F9E7E', '#C2820A', '#7A3FB8'];
  const SUPER = {
    cranial: { name: 'Cranial base (S-N, at S)', short: 'cranial base', origin: 'S', dir: [['S', 'N']],
      axes: 'FH', moves: ['A', 'B', 'Pog', 'Me', 'U1T', 'L1T', 'MOL', 'Prn', 'Ls', 'Li', 'Pos'] },
    maxilla: { name: 'Maxilla (palatal plane, at ANS)', short: 'maxilla', origin: 'ANS', dir: [['PNS', 'ANS']],
      axes: 'PP', moves: ['U1T', 'U1A', 'MOL', 'A'] },
    mandible: { name: 'Mandible (mandibular plane, at menton)', short: 'mandible', origin: 'Me', dir: [['MPt', 'Me'], ['Go', 'Me']],
      axes: 'MP', moves: ['L1T', 'L1A', 'MOL', 'B', 'Pog'] },
  };
  const CMP = { rows: [], sel: [], on: 'cranial', pts: true, lines: true, data: {}, view: null, drawn: null };

  async function refreshSeries() {
    const id = S.case && S.case.id;
    if (!id) return;
    let rows = [];
    try { rows = await api(`/api/cases/${enc(id)}/series`); } catch (e) { rows = []; }
    if (!S.case || S.case.id !== id) return;
    S.series = rows;
    const n = rows.filter((r) => r.n_points >= 10).length;
    const b = $('#compareBtn');
    b.hidden = rows.length < 2;
    b.textContent = `Compare (${rows.length})`;
    b.title = n >= 2 ? 'This patient\'s x-rays over time, superimposed' : 'Trace a second x-ray of this patient to compare';
  }

  async function openCompare() {
    await flushSave();
    await refreshSeries();
    CMP.rows = S.series || [];
    const traced = CMP.rows.filter((r) => r.n_points >= 10);
    if (traced.length < 2) { toast('Trace a second x-ray of this patient first - then they can be compared.', true, 5000); return; }
    const mine = traced.find((r) => r.id === S.case.id);
    const pick = traced.length <= 3 ? traced : [traced[0], ...(mine && mine !== traced[0] && mine !== traced[traced.length - 1] ? [mine] : []), traced[traced.length - 1]];
    CMP.sel = pick.map((r) => r.id);
    CMP.view = null;
    $('#cmpWho').textContent = (S.case.patient || {}).name || '';
    $('#cmpOn').value = CMP.on;
    $('#cmpPts').checked = CMP.pts;
    $('#cmpLines').checked = CMP.lines;
    $('#dlgCompare').showModal();
    await loadCompare();
  }

  async function loadCompare() {
    const need = CMP.sel.filter((id) => !CMP.data[id]);
    if (need.length) {
      $('#cmpNote').textContent = 'Loading…';
      try {
        for (const d of await api(`/api/compare?ids=${need.map(enc).join(',')}`)) CMP.data[d.id] = d;
      } catch (e) { toast(e.message, true); }
    }
    renderCompare();
  }

  // one x-ray's points -> the first x-ray's frame (canonical millimetres: x forward, y up)
  const cmpCanon = (d, p, k) => [(d.facing === 'left' ? -p[0] : p[0]) * k, -p[1] * k];
  const vsub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const vlen = (a) => Math.hypot(a[0], a[1]);

  function cmpFrames(list) {
    const sup = SUPER[CMP.on];
    const ref = list[0];
    const snPx = (d) => (d.points.S && d.points.N ? vlen(vsub(d.points.S, d.points.N)) : null);
    const refMm = ref.mm_per_px || (snPx(ref) ? 68 / snPx(ref) : 0.1);
    const frames = [];
    let refO = null, refAng = 0;
    for (const d of list) {
      let k = d.mm_per_px, scaled = false;
      if (!k) {                                      // no pixel size: as large as the first x-ray's cranial base
        scaled = true;
        k = snPx(d) && snPx(ref) ? (snPx(ref) * refMm) / snPx(d) : refMm;
      }
      const pair = sup.dir.find(([a, b]) => d.points[a] && d.points[b]);
      if (!d.points[sup.origin] || !pair) { frames.push({ d, ok: false, why: `${sup.origin} or the ${sup.short} line not traced` }); continue; }
      const o = cmpCanon(d, d.points[sup.origin], k);
      const dv = vsub(cmpCanon(d, d.points[pair[1]], k), cmpCanon(d, d.points[pair[0]], k));
      const ang = Math.atan2(dv[1], dv[0]);
      if (!refO) { refO = o; refAng = ang; }
      const r = refAng - ang, c = Math.cos(r), s = Math.sin(r);
      const T = (p) => { const q = vsub(cmpCanon(d, p, k), o); return [refO[0] + c * q[0] - s * q[1], refO[1] + s * q[0] + c * q[1]]; };
      frames.push({ d, ok: true, T, scaled });
    }
    return frames;
  }

  function cmpAxes(f0) {                            // forward and up of the first x-ray, for how far points moved
    const sup = SUPER[CMP.on], P = f0.d.points;
    let a = null, b = null;
    if (sup.axes === 'FH' && P.Po && P.Or) { a = P.Po; b = P.Or; }
    else if (sup.axes === 'PP' && P.PNS && P.ANS) { a = P.PNS; b = P.ANS; }
    else if (sup.axes === 'MP' && P.Me && (P.MPt || P.Go)) { a = P.MPt || P.Go; b = P.Me; }
    let fw;
    if (a) fw = vsub(f0.T(b), f0.T(a));
    else {                                          // no FH: S-N turned 7° toward it
      const sn = vsub(f0.T(P.N), f0.T(P.S)), t = Math.atan2(sn[1], sn[0]) - 7 * Math.PI / 180;
      fw = [Math.cos(t), Math.sin(t)];
    }
    const L = vlen(fw) || 1;
    fw = [fw[0] / L, fw[1] / L];
    let up = [-fw[1], fw[0]];
    if (up[1] < 0) up = [-up[0], -up[1]];
    return { fw, up, name: a ? { FH: 'Frankfort horizontal', PP: 'the palatal plane', MP: 'the mandibular plane' }[sup.axes] : 'S-N less 7°' };
  }

  function drawCompare(c, frames, opts = {}) {
    const dpr = opts.dpr || window.devicePixelRatio || 1;
    const W = c.width, H = c.height;
    const g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#FFFFFF';
    g.fillRect(0, 0, W, H);
    const ok = frames.filter((f) => f.ok);
    if (!ok.length) return;
    // everything drawn, in the first x-ray's millimetres
    const shapes = ok.map((f, i) => {
      const d = f.d;
      const col = CMP_COLORS[CMP.sel.indexOf(d.id) % CMP_COLORS.length];
      const outl = (d.outlines || []).filter((o) => o.key !== 'ear').map((o) => ({ group: o.group, closed: o.closed, pts: splinePts(o.xy, o.closed).map((p) => f.T(p)) }));
      const P = {};
      for (const [code, p] of Object.entries(d.points)) P[code] = f.T(p);
      for (const o of S.defs.outlines) {            // C2-C4
        if (o.every((c) => P[c])) outl.push({ group: 'cvm', closed: false, pts: o.map((c) => P[c]) });
      }
      return { i, col, outl, P };
    });
    if (!CMP.view || opts.fit) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const sh of shapes) for (const q of [...sh.outl.flatMap((o) => o.pts), ...Object.values(sh.P)]) {
        x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]);
      }
      const pad = 0.05;
      const s = Math.min(W / ((x1 - x0) * (1 + 2 * pad)), H / ((y1 - y0) * (1 + 2 * pad)));
      const view = { s, ox: W / 2 - (x0 + x1) / 2 * s, oy: H / 2 + (y0 + y1) / 2 * s };
      if (opts.fit) return drawCompareView(g, shapes, view, dpr, opts);
      CMP.view = view;
    }
    drawCompareView(g, shapes, CMP.view, dpr, opts);
  }

  function drawCompareView(g, shapes, view, dpr, opts) {
    const X = (q) => [view.ox + q[0] * view.s, view.oy - q[1] * view.s];
    const u = dpr * (opts.k || 1);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    for (const sh of shapes) {
      g.strokeStyle = sh.col;
      g.fillStyle = sh.col;
      // the outlines: bone and teeth solid, the soft-tissue profile a little heavier
      for (const o of sh.outl) {
        if (o.pts.length < 2) continue;
        g.lineWidth = (o.group === 'soft' ? 1.8 : 1.4) * u;
        g.globalAlpha = o.group === 'cranial' ? 0.75 : 0.95;
        g.beginPath();
        o.pts.forEach((q, j) => { const [x, y] = X(q); if (j) g.lineTo(x, y); else g.moveTo(x, y); });
        if (o.closed) g.closePath();
        g.stroke();
      }
      g.globalAlpha = 1;
      if (CMP.lines) {                              // the reference lines, thin and dashed
        g.lineWidth = 0.9 * u;
        g.setLineDash([5 * u, 4 * u]);
        for (const l of S.defs.lines) {
          if (!['SN', 'FH', 'PP', 'MP', 'OP'].includes(l.name)) continue;
          const a = endOfArr(sh.P, l.a) || (l.name === 'MP' ? sh.P.Go : null), b = endOfArr(sh.P, l.b);
          if (!a || !b) continue;
          let [x1, y1] = X(a), [x2, y2] = X(b);
          const dx = x2 - x1, dy = y2 - y1;
          x1 -= dx * 0.08; y1 -= dy * 0.08; x2 += dx * 0.08; y2 += dy * 0.08;
          g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
        }
        g.setLineDash([]);
      }
      if (CMP.pts) {
        for (const code of S.order) {
          const q = sh.P[code];
          if (!q) continue;
          const [x, y] = X(q);
          g.beginPath(); g.arc(x, y, 2.2 * u, 0, Math.PI * 2); g.fill();
        }
      }
    }
  }
  function endOfArr(P, code) {
    if (!code.includes('+')) return P[code] || null;
    const [a, b] = code.split('+');
    return P[a] && P[b] ? [(P[a][0] + P[b][0]) / 2, (P[a][1] + P[b][1]) / 2] : null;
  }

  function cmpMoves(frames) {
    const ok = frames.filter((f) => f.ok);
    if (ok.length < 2) return '';
    const f0 = ok[0], f1 = ok[ok.length - 1];
    const ax = cmpAxes(f0);
    const rows = SUPER[CMP.on].moves.filter((c) => f0.d.points[c] && f1.d.points[c]).map((c) => {
      const dlt = vsub(f1.T(f1.d.points[c]), f0.T(f0.d.points[c]));
      const h = dlt[0] * ax.fw[0] + dlt[1] * ax.fw[1], v = dlt[0] * ax.up[0] + dlt[1] * ax.up[1];
      const hz = Math.abs(h) < 0.25 ? '-' : `${Math.abs(h).toFixed(1)} ${h > 0 ? 'forward' : 'back'}`;
      const vt = Math.abs(v) < 0.25 ? '-' : `${Math.abs(v).toFixed(1)} ${v > 0 ? 'up' : 'down'}`;
      return `<tr><td>${esc(S.lm[c].name)} <span class="mvName">${esc(lab(c))}</span></td><td class="v">${hz}</td><td class="v">${vt}</td><td class="v">${vlen(dlt).toFixed(1)}</td></tr>`;
    }).join('');
    const d0 = f0.d.taken ? fmtDate(f0.d.taken) : 'first', d1 = f1.d.taken ? fmtDate(f1.d.taken) : 'last';
    return `<div class="cmpH">How far points moved, ${esc(d0)} to ${esc(d1)} <span>mm, along ${esc(ax.name)} of the first x-ray, superimposed on the ${esc(SUPER[CMP.on].short)}</span></div>
      <table class="mt cmpT"><tr class="h"><td></td><td class="v">front-back</td><td class="v">up-down</td><td class="v">total</td></tr>${rows}</table>`;
  }

  function cmpTable(frames) {
    const list = frames.map((f) => f.d);
    const head = list.map((d) => `<td class="v"><span class="sw" style="background:${CMP_COLORS[CMP.sel.indexOf(d.id) % CMP_COLORS.length]}"></span>${esc(d.taken ? fmtDate(d.taken) : 'no date')}${d.age != null ? `<br><span class="mvName">${d.age} y</span>` : ''}</td>`).join('');
    const two = list.length >= 2;
    let html = `<table class="mt cmpT"><tr class="h"><td></td>${head}${two ? '<td class="v">change</td>' : ''}</tr>`;
    const call = (d, key) => ((d.summary || []).find((s) => s.key === key) || {}).call || '-';
    html += `<tr><td>CVM stage</td>${list.map((d) => `<td class="v">${esc(d.cvm_stage || '-')}</td>`).join('')}${two ? '<td></td>' : ''}</tr>`;
    html += `<tr><td>Skeletal class</td>${list.map((d) => `<td class="v sm">${esc(call(d, 'sagittal'))}</td>`).join('')}${two ? '<td></td>' : ''}</tr>`;
    html += `<tr><td>Vertical pattern</td>${list.map((d) => `<td class="v sm">${esc(call(d, 'vertical'))}</td>`).join('')}${two ? '<td></td>' : ''}</tr>`;
    let grp = null;
    for (const m of (list[0] && list[0].measurements) || []) {
      const vals = list.map((d) => (d.measurements || []).find((x) => x.key === m.key) || {});
      if (vals.every((x) => x.value == null)) continue;
      if (m.group !== grp) { grp = m.group; html += `<tr class="g"><td colspan="${list.length + 2}">${esc(grp)}</td></tr>`; }
      const a = vals[0].value, b = vals[vals.length - 1].value;
      const ch = two && a != null && b != null ? b - a : null;
      const chTxt = ch == null ? '' : `${ch > 0 ? '+' : ch < 0 ? '−' : ''}${Math.abs(ch).toFixed(1)}${m.unit === '°' ? '°' : ' ' + m.unit}`;
      html += `<tr title="${esc(m.desc)}"><td>${esc(m.label)}</td>${vals.map((x) => `<td class="v">${x.value == null ? '<span class="mvName">-</span>' : esc(fmtVal(x))}</td>`).join('')}${two ? `<td class="v ch">${chTxt}</td>` : ''}</tr>`;
    }
    return html + '</table>';
  }

  function renderCompare() {
    const box = $('#cmpXrays');
    box.innerHTML = CMP.rows.map((r) => {
      const on = CMP.sel.includes(r.id), can = r.n_points >= 10;
      const col = on ? CMP_COLORS[CMP.sel.indexOf(r.id) % CMP_COLORS.length] : 'transparent';
      return `<button type="button" class="cmpChip${on ? ' on' : ''}" data-id="${esc(r.id)}" ${can ? '' : 'disabled title="Not traced yet"'}>
        <span class="sw" style="background:${col}"></span>${esc(r.taken ? fmtDate(r.taken) : 'no date')}${r.age != null ? ` · ${r.age} y` : ''}
        <span class="pill ${esc(r.status)}">${statusWord(r.status)}</span></button>`;
    }).join('');
    for (const b of $$('.cmpChip', box)) {
      b.onclick = () => {
        const id = b.dataset.id;
        if (CMP.sel.includes(id)) { if (CMP.sel.length > 1) CMP.sel = CMP.sel.filter((x) => x !== id); }
        else CMP.sel = CMP.rows.filter((r) => CMP.sel.includes(r.id) || r.id === id).map((r) => r.id).slice(0, CMP_COLORS.length);
        CMP.view = null;
        loadCompare();
      };
    }
    const list = CMP.sel.map((id) => CMP.data[id]).filter(Boolean)
      .sort((a, b) => (a.taken || '').localeCompare(b.taken || '') || a.id.localeCompare(b.id));
    const frames = cmpFrames(list);
    CMP.drawn = frames;
    const c = $('#cmpCv');
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round((c.clientWidth || 600) * dpr);
    c.height = Math.round((c.clientHeight || 600) * dpr);
    drawCompare(c, frames);
    const notes = [];
    for (const f of frames) {
      const when = f.d.taken ? fmtDate(f.d.taken) : 'an x-ray without a date';
      if (!f.ok) notes.push(`${when}: not drawn - ${f.why}.`);
      else if (f.scaled) notes.push(`${when}: no pixel size, so it is drawn at the first x-ray's S-N length (growth of the cranial base does not show).`);
      else if (f.d.status !== 'confirmed') notes.push(`${when}: tracing not confirmed yet.`);
    }
    $('#cmpNote').innerHTML = notes.map(esc).join('<br>');
    $('#cmpLegend').innerHTML = frames.filter((f) => f.ok).map((f) => `<span><span class="sw" style="background:${CMP_COLORS[CMP.sel.indexOf(f.d.id) % CMP_COLORS.length]}"></span>${esc(f.d.taken ? fmtDate(f.d.taken) : 'no date')}${f.d.age != null ? ` (${f.d.age} y)` : ''}</span>`).join('')
      + `<span class="on">superimposed on the ${esc(SUPER[CMP.on].short)}</span>`;
    $('#cmpMoves').innerHTML = cmpMoves(frames);
    $('#cmpTable').innerHTML = cmpTable(list.map((d) => ({ d })));
  }

  function wireCompare() {
    const c = $('#cmpCv');
    $('#cmpOn').onchange = (e) => { CMP.on = e.target.value; CMP.view = null; renderCompare(); };
    $('#cmpPts').onchange = (e) => { CMP.pts = e.target.checked; renderCompare(); };
    $('#cmpLines').onchange = (e) => { CMP.lines = e.target.checked; renderCompare(); };
    $('#cmpFit').onclick = () => { CMP.view = null; renderCompare(); };
    $('#cmpPrint').onclick = printCompare;
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (!CMP.view) return;
      const r = c.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
      const sx = (e.clientX - r.left) * dpr, sy = (e.clientY - r.top) * dpr;
      const f = Math.exp(-e.deltaY * 0.0015);
      CMP.view = { s: CMP.view.s * f, ox: sx - (sx - CMP.view.ox) * f, oy: sy - (sy - CMP.view.oy) * f };
      drawCompare(c, CMP.drawn);
    }, { passive: false });
    let drag = null;
    c.addEventListener('pointerdown', (e) => { if (CMP.view) { drag = { x: e.clientX, y: e.clientY, ox: CMP.view.ox, oy: CMP.view.oy }; c.setPointerCapture(e.pointerId); } });
    c.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dpr = window.devicePixelRatio || 1;
      CMP.view = { ...CMP.view, ox: drag.ox + (e.clientX - drag.x) * dpr, oy: drag.oy + (e.clientY - drag.y) * dpr };
      drawCompare(c, CMP.drawn);
    });
    const up = () => { drag = null; };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
  }

  function printCompare() {
    const frames = CMP.drawn || [];
    if (!frames.some((f) => f.ok)) return;
    const off = document.createElement('canvas');
    off.width = 1500; off.height = 1500;
    drawCompare(off, frames, { fit: true, dpr: 1, k: 2.2 });
    const img = off.toDataURL('image/png');
    const p = S.case.patient || {};
    $('#printArea').innerHTML = `
      <div class="phead"><div><h1>Tracings compared</h1><div class="pmeta">${esc(p.name || '')}${p.chart ? ' · #' + esc(p.chart) : ''}</div></div>
        <div class="pmeta" style="text-align:right">Superimposed on the ${esc(SUPER[CMP.on].name.toLowerCase())}<br>printed ${esc(fmtDate(new Date().toISOString().slice(0, 10)))}</div></div>
      <div class="pgrid"><div><img class="trace cmpPrint" src="${img}" alt=""><div class="cmpLegend">${$('#cmpLegend').innerHTML}</div>
        <div class="pmeta">${$('#cmpNote').innerHTML}</div>${$('#cmpMoves').innerHTML}</div>
        <div>${$('#cmpTable').innerHTML}</div></div>
      <div class="pfoot">Next Level Orthodontics · NLO X-Ray Reader · bone and teeth outlines are drawn from the traced points (a textbook shape fitted to them), the soft-tissue profile followed on each x-ray. A tracing aid - the clinical judgement is the doctor's.</div>`;
    setTimeout(() => window.print(), 60);
  }

  // ------------------------------------------------------------------ settings & learning
  async function openSettings(tab) {
    S.setTab = tab || S.setTab || 'learn';
    try { S.settings = await api('/api/settings'); } catch (e) { toast(e.message, true); return; }
    $('#dlgSettings').showModal();
    renderSettings();
  }

  let learnPoll = 0;
  async function renderSettings() {
    for (const b of $$('#setTabs button')) b.classList.toggle('on', b.dataset.tab === S.setTab);
    const body = $('#setBody'), foot = $('#setFoot');
    clearInterval(learnPoll);
    foot.innerHTML = '';
    const s = S.settings;
    if (S.setTab === 'learn') {
      let st;
      try { st = await api('/api/model'); } catch (e) { body.innerHTML = esc(e.message); return; }
      const m = st.model;
      const worst = m && m.per_landmark ? Object.entries(m.per_landmark).sort((x, y) => y[1] - x[1]) : [];
      const byNet = new Set((m && m.usable) || []);
      const toCheck = st.to_check || [];
      const what = !m ? '' : (m.base
        ? `The <b>starting network</b> is placing the points: it was trained on 1000 public cephs (the Aariz dataset - no patient of this office). ${m.checked_on === 'yours' ? `On your ${m.n_val} confirmed x-rays, which it never saw, the points it and your average tracing place are ${(+m.mre).toFixed(1)} mm off on average.` : 'It has not been checked on your x-rays yet (that takes 3 confirmed tracings).'} From ${st.min_cases} confirmed tracings it is tuned to your x-rays, on this PC, and the tuned network is used only if it does better on x-rays it was not tuned on.`
        : `Network <b>v${esc(m.version)}</b>${m.tuned ? `, the starting network tuned to your ${m.n_train} confirmed tracings` : ''}. Trained ${esc(fmtDate((m.trained || '').slice(0, 10)))}. ${m.tuned ? `Checked five ways, each time on tracings it was not tuned on${m.base_mre != null ? ` (the starting network on the same x-rays: ${m.base_mre} mm)` : ''}.` : `Checked on ${m.n_val} x-rays it had not seen.`}`);
      const prog = st.progress || {};
      const ol = st.outlines || { cases: 0, by: [] };
      body.innerHTML = `
        <div class="statBig"><div><b>${st.confirmed}</b><span>confirmed tracings</span></div>
          <div><b>${m ? (m.base ? 'start' : 'v' + esc(m.version)) : '-'}</b><span>${m ? (m.base ? 'starting network in use' : 'network in use') : `starts at ${st.min_cases}`}</span></div>
          <div><b>${m && m.mre != null ? (+(m.mre_face != null ? m.mre_face : m.mre)).toFixed(1) + ' mm' : '-'}</b><span>${m && m.checked_on === 'public' ? 'average miss, public x-rays' : (m && m.mre_face != null ? 'average miss, face points, your x-rays it had not seen' : 'average miss, your x-rays it had not seen')}</span></div>
          <div><b>${m && m.mre_cvm != null ? (+m.mre_cvm).toFixed(1) + ' mm' : (m && m.sdr2 != null ? m.sdr2 + '%' : '-')}</b><span>${m && m.mre_cvm != null ? 'average miss, vertebra points' : 'points within 2 mm'}</span></div></div>
        ${st.running ? `<p><b>Learning now:</b> ${prog.stage ? esc(prog.stage) + (prog.fold && prog.stage === 'checking' ? ` ${prog.fold} of ${prog.folds}` : '') + ' · ' : ''}step ${prog.step || 0} of ${prog.steps || '?'}${prog.val_mre != null ? ` · held-out error ${prog.val_mre} mm` : ''}</p>` : ''}
        ${toCheck.length ? `<div class="notes" style="margin:0 0 10px"><b>Points to check on confirmed x-rays.</b> Each sits far from where that tracing's other points put it, so it is left out of the lessons and of your average tracing until you have looked: move it, or reopen and confirm it as it is.<br>${toCheck.map((t) => `<button class="linkBtn" type="button" data-open="${esc(t.id)}">${esc(t.name)}${t.taken ? ' · ' + esc(fmtDate(t.taken)) : ''}</button>: ${t.points.map((q) => `${esc(q.label)} (${esc(q.name)}) ${Math.round(q.mm)} mm off`).join(', ')}`).join('<br>')}</div>` : ''}
        <p>${esc(st.message || (st.outcome ? '' : 'No learning round has run yet.'))}</p>
        ${m ? `<p class="hint">${what}</p>` : `<p class="hint">After ${st.min_cases} confirmed tracings the app trains a network on this PC; until then the points start from your average tracing.</p>`}
        ${worst.length ? `<label class="f">Average miss by point, on x-rays it had not seen</label><div class="lmErr">${worst.map(([c, e]) => `<span class="${e > 2.5 ? 'bad' : ''}" title="${byNet.has(c) ? 'placed by the network' : 'placed from your average tracing, fitted to the points the network placed'}">${esc(lab(c))} ${e} mm${byNet.has(c) ? '' : ' ·avg'}</span>`).join('')}</div><p class="hint">Point by point, the network places a point only where it beats your average tracing on your own x-rays; the others (marked ·avg) go where the average tracing puts them, fitted to the points the network placed.</p>` : ''}
        <label class="f">Outlines</label>
        <p>${ol.cases ? `Learned from the outlines you fixed on <b>${ol.cases}</b> confirmed x-ray${ol.cases === 1 ? '' : 's'}: ${ol.by.map((b) => `${esc(b.name.toLowerCase())} ${b.n}`).join(' · ')}.` : 'Nothing yet: the outlines you fix on confirmed x-rays become the shapes the next x-rays start from.'}</p>
        <p class="hint">Learned again a few seconds after you change a confirmed x-ray. A shape gives way to yours a step at a time: a third of the way after one x-ray, two thirds after four, most of the way after ten.</p>
        <label class="f">When it learns</label>
        <label style="display:flex;gap:8px;align-items:center;font-size:12.5px"><input type="checkbox" id="lNightly" ${s.learning.nightly !== false ? 'checked' : ''}> Every evening when there are new confirmed tracings and nobody is using the app</label>
        <div class="row3"><div><label class="f" for="lStart">From (hour)</label><input class="in" id="lStart" type="number" min="0" max="23" value="${s.learning.window_start}"></div>
          <div><label class="f" for="lEnd">Until (hour)</label><input class="in" id="lEnd" type="number" min="0" max="23" value="${s.learning.window_end}"></div>
          <div><label class="f" for="lBudget">Up to (minutes)</label><input class="in" id="lBudget" type="number" min="5" max="600" value="${s.learning.budget_min}"></div></div>
        <p class="hint">Default 7 pm - 1 am so it never overlaps Tray Maker's 1-5 am round on the same PC. It uses half the processor at low priority.</p>
        <label class="f">Log</label><pre class="log">${esc(st.log_tail || '(empty)')}</pre>`;
      foot.innerHTML = `${(st.previous || []).length ? `<button class="small" id="lBack" type="button">${(st.previous || [])[0] === 'the starting network' ? 'Go back to the starting network' : 'Go back to the previous network'}</button>` : ''}
        ${st.running ? '<button class="small danger" id="lStop" type="button">Stop learning</button>' : `<button class="small" id="lNow" type="button" ${st.confirmed < 1 ? 'disabled' : ''}>Learn now</button>`}
        <button class="primary" id="lSave" type="button">Save</button>`;
      const on = (id, f) => { const el = $(id); if (el) el.onclick = f; };
      for (const b of $$('[data-open]', body)) b.onclick = () => { $('#dlgSettings').close(); openCase(b.dataset.open); };
      on('#lSave', async () => {
        await saveSettings({ learning: { nightly: $('#lNightly').checked, window_start: +$('#lStart').value, window_end: +$('#lEnd').value, budget_min: +$('#lBudget').value } });
      });
      on('#lNow', async () => { await api('/api/model/train', { method: 'POST' }); toast('Learning started. It keeps going if you close this.'); setTimeout(renderSettings, 800); refreshStatus(); });
      on('#lStop', async () => { await api('/api/model/stop', { method: 'POST' }); toast('Stopping…'); setTimeout(renderSettings, 1500); });
      on('#lBack', async () => {
        if (!await ask('Go back?', 'The app goes back to the network it used before the current one.', 'Go back')) return;
        try { await api('/api/model/rollback', { method: 'POST' }); toast('Done: the earlier network is in use again.'); refreshStatus(); renderSettings(); } catch (e) { toast(e.message, true); }
      });
      if (st.running) learnPoll = setInterval(() => { if ($('#dlgSettings').open && S.setTab === 'learn') renderSettings(); else clearInterval(learnPoll); }, 4000);
    } else if (S.setTab === 'norms') {
      const dn = S.defs.default_norms, mine = s.norms || {};
      const label = (k) => ({ Wits_M: 'Wits (male)', Wits_F: 'Wits (female)', Wits_U: 'Wits (sex not given)' }[k] || (S.defs.measures.find((m) => m.key === k) || {}).label || k);
      const unit = (k) => (k.startsWith('Wits') ? 'mm' : (S.defs.measures.find((m) => m.key === k) || {}).unit || '');
      const rows = Object.keys(dn).map((k) => {
        const v = mine[k] || dn[k];
        return `<tr><td>${esc(label(k))}</td><td>${esc(unit(k))}</td><td><input data-k="${k}" data-f="mean" value="${v.mean}" type="number" step="0.1"></td><td><input data-k="${k}" data-f="sd" value="${v.sd}" type="number" step="0.1" min="0.1"></td><td class="hint">${dn[k].mean} ± ${dn[k].sd}</td></tr>`;
      }).join('');
      const dc = S.defs.default_cutoffs, cu = { ...dc, ...(s.cutoffs || {}) };
      const cut = (k, l) => `<div><label class="f" for="cu_${k}">${l}</label><input class="in" id="cu_${k}" data-cut="${k}" type="number" step="0.5" value="${cu[k]}"></div>`;
      body.innerHTML = `<p class="hint">Mean ± one standard deviation for each measurement. Values more than 1 SD off show amber, more than 2 SD coral.</p>
        <table class="norms"><tr><th>Measurement</th><th></th><th>Mean</th><th>SD</th><th>Default</th></tr>${rows}</table>
        <label class="f" style="margin-top:18px">Calls in the summary</label>
        <div class="row2">${cut('anb_class2_above', 'Class II when ANB is above (°)')}${cut('anb_class3_below', 'Class III when ANB is below (°)')}</div>
        <div class="row2">${cut('wits_band', 'Wits: Class II/III this far from its norm (mm)')}<div></div></div>
        <div class="row2">${cut('fma_low_below', 'Low angle when FMA is below (°)')}${cut('fma_high_above', 'High angle when FMA is above (°)')}</div>
        <div class="row2">${cut('sngogn_low_below', 'Low angle when SN-GoGn is below (°)')}${cut('sngogn_high_above', 'High angle when SN-GoGn is above (°)')}</div>
        <div class="row2">${cut('gall_from_deg', 'GALL: moves forward beyond a forehead inclination of (°)')}${cut('gall_mm_per_deg', '... by this much per degree (mm)')}</div>
        <div class="row2">${cut('andrews_overjet', 'Andrews, mandible: the incisors couple at an overjet of (mm)')}<div></div></div>
        <p class="hint">Andrews: GALL runs through the forehead's FA point and moves forward with forehead inclination, never ahead of glabella. 7° and 0.6 mm is the rule taught in his course; his 2008 study (Angle Orthod 78:662) found the incisors about 0.5 mm further forward for each degree beyond 7.5°.</p>`;
      foot.innerHTML = '<button class="small" id="nReset" type="button">Back to defaults</button><button class="primary" id="nSave" type="button">Save</button>';
      $('#nReset').onclick = async () => { await saveSettings({ norms: {}, cutoffs: {} }); renderSettings(); };
      $('#nSave').onclick = async () => {
        const norms = {};
        for (const i of $$('#setBody input[data-k]')) {
          norms[i.dataset.k] = norms[i.dataset.k] || {};
          norms[i.dataset.k][i.dataset.f] = parseFloat(i.value);
        }
        const changed = {};
        for (const [k, v] of Object.entries(norms)) if (v.mean !== dn[k].mean || v.sd !== dn[k].sd) changed[k] = v;
        const cutoffs = {};
        for (const i of $$('#setBody input[data-cut]')) if (parseFloat(i.value) !== dc[i.dataset.cut]) cutoffs[i.dataset.cut] = parseFloat(i.value);
        await saveSettings({ norms: changed, cutoffs });
      };
    } else if (S.setTab === 'cvm') {
      const c = s.cvm || {}, dt = S.defs.default_cvm, th = { ...dt, ...(c.thresholds || {}) };
      const tuned = c.tuned;
      const f = (k, l, step) => `<div><label class="f" for="cv_${k}">${l}</label><input class="in" id="cv_${k}" data-th="${k}" type="number" step="${step}" value="${th[k]}"><p class="hint">default ${dt[k]}</p></div>`;
      body.innerHTML = `<p>Three methods read the same tracing. <b>Baccetti, Franchi &amp; McNamara (2005)</b> (CS1-CS6, timing of the peak in mandibular growth) and <b>Hassel &amp; Farman (1995)</b> (CVMI 1-6, share of adolescent growth still to come) both rest on which lower borders of C2-C4 are concave and the shape of the C3 and C4 bodies; <b>Mito et al. (2002)</b> turns the C3 and C4 proportions into a cervical vertebral bone age (derived for girls). The app measures the two judgements below; a click on a picture in the Growth panel overrules it for that x-ray.</p>
        <label class="f">Thresholds in use</label>
        <label style="display:flex;gap:8px;align-items:center;font-size:12.5px;margin:6px 0"><input type="radio" name="cvmMode" value="auto" ${c.mode !== 'manual' && c.mode !== 'defaults' ? 'checked' : ''}> Tuned to my own picks on confirmed x-rays (once there are 8, and only if it then agrees with me more often than the defaults)</label>
        <label style="display:flex;gap:8px;align-items:center;font-size:12.5px;margin:6px 0"><input type="radio" name="cvmMode" value="defaults" ${c.mode === 'defaults' ? 'checked' : ''}> The defaults</label>
        <label style="display:flex;gap:8px;align-items:center;font-size:12.5px;margin:6px 0"><input type="radio" name="cvmMode" value="manual" ${c.mode === 'manual' ? 'checked' : ''}> The values below</label>
        <p class="hint">${tuned ? esc(tuned.message || '') : 'Not tuned yet - your picks are collected as you confirm tracings.'}</p>
        <div class="row2">${f('concavity_pct', 'Concave when the border dips at least (% of its length)', 0.5)}${f('trapezoid_ratio', 'Trapezoid when front height / back height is below', 0.01)}</div>
        <div class="row2">${f('square_low', 'Square from height / width', 0.01)}${f('square_high', '... to (above: rectangular vertical)', 0.01)}</div>`;
      foot.innerHTML = '<button class="primary" id="cvSave" type="button">Save</button>';
      $('#cvSave').onclick = async () => {
        const mode = ($('input[name=cvmMode]:checked') || {}).value || 'auto';
        const thresholds = {};
        for (const i of $$('#setBody input[data-th]')) thresholds[i.dataset.th] = parseFloat(i.value);
        await saveSettings({ cvm: { mode, thresholds } });
        if (S.case) { const r = await api(`/api/cases/${enc(S.case.id)}`); applyServer(r, false); }
      };
    } else if (S.setTab === 'cal') {
      const c = s.calibration || {};
      body.innerHTML = `<p>Millimetre measurements (Wits, incisor to NA/NB, lips to the E-line, lengths) need the size of a pixel at the patient's midline. Angles and ratios do not.</p>
        <label class="ckRow"><input type="checkbox" id="caRuler" ${c.ruler_auto !== false ? 'checked' : ''}> Find the nasion-rod ruler on every x-ray and take the pixel size from it</label>
        <div class="row2" style="margin-top:6px"><div><label class="f" for="caRulerMm">Distance between two neighbouring marks (mm)</label><input class="in" id="caRulerMm" type="number" step="0.5" min="1" max="50" value="${c.ruler_mm ?? 10}"><p class="hint">As the marks show on the x-ray. On this office's cephs they measure 10 mm apart: with 10, S-N and N-Me come out as iOrtho measures them. The rod rests on nasion, so the ruler gives the size at the midline, magnification included. A pixel size set by hand with <b>Ruler</b> is kept, unless it makes S-N impossible and the rod's ruler makes it right.</p></div><div></div></div>
        <div class="row2"><div><label class="f" for="caDef">Pixel size for exported x-rays (mm)</label><input class="in" id="caDef" type="number" step="0.0001" value="${c.default_mm_per_px ?? ''}" placeholder="not set"><p class="hint">Used for JPG / PNG / TIFF files, which carry no pixel size. Easiest: on one x-ray click <b>Ruler</b>, mark 10 mm on the nasion-rod ruler and tick "use for every exported x-ray". Export the same way every time.</p></div>
        <div><label class="f" for="caMag">Ceph magnification</label><input class="in" id="caMag" type="number" step="0.001" min="1" max="1.5" value="${c.magnification ?? 1.13}"><p class="hint">For DICOM files that give the pixel size at the detector only. 1.13 is Carestream's figure for the CS 8200 ceph arm. Files that say their own magnification use that.</p></div></div>`;
      foot.innerHTML = '<button class="primary" id="caSave" type="button">Save</button>';
      $('#caSave').onclick = () => saveSettings({ calibration: { default_mm_per_px: $('#caDef').value === '' ? null : parseFloat($('#caDef').value), magnification: parseFloat($('#caMag').value), ruler_auto: $('#caRuler').checked, ruler_mm: parseFloat($('#caRulerMm').value) } });
    } else if (S.setTab === 'access') {
      body.innerHTML = `<p>${s.passcode ? '<b>A passcode is set.</b> Each computer types it once (remembered 30 days).' : 'No passcode: any computer on the office network can open the app.'}</p>
        <p class="hint">Worth setting if patients or guests can join the same Wi-Fi as the office computers. Changing it signs every other computer out.</p>
        <label class="f" for="pcNew">${s.passcode ? 'New passcode' : 'Passcode'}</label><input class="in" id="pcNew" type="password" autocomplete="new-password">`;
      foot.innerHTML = `${s.passcode ? '<button class="small danger" id="pcOff" type="button">Remove passcode</button>' : ''}<button class="primary" id="pcSet" type="button">Set passcode</button>`;
      $('#pcSet').onclick = async () => {
        const v = $('#pcNew').value.trim();
        if (v.length < 4) return toast('Use at least 4 characters.', true);
        await api('/api/settings/passcode', { method: 'POST', body: { code: v } });
        S.settings = await api('/api/settings'); toast('Passcode set.'); renderSettings();
      };
      const off = $('#pcOff');
      if (off) off.onclick = async () => { await api('/api/settings/passcode', { method: 'POST', body: { code: '' } }); S.settings = await api('/api/settings'); toast('Passcode removed.'); renderSettings(); };
    } else {
      const aiOn = !s.ai || s.ai.enabled !== false;
      body.innerHTML = `<p><b>The x-rays, the tracings and the names stay on this PC.</b></p>
        <ul style="margin:8px 0 0 18px;line-height:1.7;font-size:13px">
          <li>The x-rays, tracings and notes are kept in the app folder (<code>cases\\</code>), what the app learns from them in <code>models\\</code>. Nothing is uploaded or synced anywhere.</li>
          <li>The network the app starts from was trained elsewhere, on 1000 public cephs (the Aariz dataset) - none of this office's x-rays - and comes with the program files. What your tracings teach it stays on this PC.</li>
          <li><b>The AI summary is the one thing that goes out</b>, and only when someone clicks <i>Write AI summary</i>: this PC sends that tracing's numbers (measurements, the calls, the growth stage, age in years, sex) to the office's AISA, which writes the paragraph and keeps nothing. Never the name, the chart number, the birth date, the x-ray date, the notes, the x-ray or the points. <i>See what is sent</i> on the card shows it.</li>
          <li>The page itself still cannot reach the internet: it carries a security policy that stops the browser from loading or sending anything outside this app - fonts and pictures included.</li>
          <li>The network is trained here, from scratch, only on tracings confirmed in this office. No outside data or pre-trained models are used.</li>
          <li>It is reachable from computers on the office network only (it has no address on the internet). The optional passcode keeps it to staff computers.</li>
          <li>The only other time the app's PC talks to the internet for it is when someone runs the update, which downloads the app's program files from GitHub. No patient data goes the other way.</li>
          <li>Deleted x-rays go to <code>cases\\_deleted\\</code>; remove them there for good.</li>
        </ul>
        <label class="ckRow" style="margin-top:16px"><input type="checkbox" id="aiOn" ${aiOn ? 'checked' : ''}> Allow the AI summary (numbers only, to the office's AISA)</label>
        <p class="hint">Off: the button goes away and the app makes no internet connections at all. Summaries already written stay with their x-rays.</p>`;
      $('#aiOn').onchange = (e) => saveSettings({ ai: { enabled: e.target.checked } });
    }
  }

  async function saveSettings(patch) {
    try { S.settings = await api('/api/settings', { method: 'PUT', body: patch }); toast('Saved.'); } catch (e) { toast(e.message, true); return; }
    if (S.case) { try { const r = await api(`/api/cases/${enc(S.case.id)}`); applyServer(r, false); } catch (e) { /* ignore */ } }
  }

  // ------------------------------------------------------------------ wiring
  function wire() {
    wireViewer();
    wireCompare();
    resizeCanvas();
    $('#fileIn').onchange = (e) => { importFiles(e.target.files); e.target.value = ''; };
    $('#dropZone').onclick = () => $('#fileIn').click();
    $('#dropZone').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') $('#fileIn').click(); };
    let dragDepth = 0;
    window.addEventListener('dragenter', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { dragDepth++; document.body.classList.add('dragging'); } });
    window.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) document.body.classList.remove('dragging'); });
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      document.body.classList.remove('dragging');
      if (!e.dataTransfer?.files?.length) return;
      if ($('#dlgImport').open) runImport(e.dataTransfer.files);           // dropped on the import window
      else if (!document.querySelector('dialog[open]')) importFiles(e.dataTransfer.files);
    });
    let qTimer = 0;
    $('#search').oninput = (e) => { clearTimeout(qTimer); qTimer = setTimeout(() => { S.q = e.target.value; renderCases(); }, 120); };
    $('#caseList').onclick = (e) => { const b = e.target.closest('.case'); if (b) openCase(b.dataset.id).catch((err) => toast(err.message, true)); };
    $('#openSettings').onclick = () => openSettings();
    $('#importBtn').onclick = () => openImport(null);
    $('#picClose').onclick = () => $('#dlgPic').close();
    $('#updReload').onclick = () => { flushSave().catch(() => {}).finally(() => location.reload()); };   // edits saved first
    $('#impClose').onclick = () => $('#dlgImport').close();
    $('#impDrop').onclick = () => $('#impIn').click();
    $('#impDrop').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') $('#impIn').click(); };
    $('#impIn').onchange = (e) => { runImport(e.target.files); e.target.value = ''; };
    $('#impDrop').addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); $('#impDrop').classList.add('over'); });
    $('#impDrop').addEventListener('dragleave', () => $('#impDrop').classList.remove('over'));
    $('#impDrop').addEventListener('drop', (e) => {
      e.preventDefault(); e.stopPropagation();
      $('#impDrop').classList.remove('over');
      if (e.dataTransfer?.files?.length) runImport(e.dataTransfer.files);
    });
    $('#setClose').onclick = () => $('#dlgSettings').close();
    $('#setTabs').onclick = (e) => { const b = e.target.closest('button[data-tab]'); if (b) { S.setTab = b.dataset.tab; renderSettings(); } };
    $('#detailsBtn').onclick = () => openDetails(false);
    $('#confirmBtn').onclick = confirmTracing;
    $('#reopenBtn').onclick = reopen;
    $('#deleteBtn').onclick = deleteCase;
    $('#printBtn').onclick = printReport;
    $('#tFit').onclick = fit;
    $('#tIn').onclick = () => { const r = cv.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 1.25); };
    $('#tOut').onclick = () => { const r = cv.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 0.8); };
    $('#tBright').oninput = (e) => { S.bright = +e.target.value; rebuildFiltered(); };
    $('#tContrast').oninput = (e) => { S.contrast = +e.target.value; rebuildFiltered(); };
    $('#tInvert').onclick = (e) => { S.invert = !S.invert; e.currentTarget.classList.toggle('on', S.invert); rebuildFiltered(); };
    $('#tLabels').onclick = (e) => { S.labels = !S.labels; e.currentTarget.classList.toggle('on', S.labels); draw(); };
    $('#tLines').onclick = (e) => { S.lines = !S.lines; e.currentTarget.classList.toggle('on', S.lines); draw(); };
    $('#tFollow').onclick = (e) => { S.follow = !S.follow; e.currentTarget.classList.toggle('on', S.follow); if (S.follow) focusCurrent(); };
    $('#tTips').onclick = (e) => { S.tips = !S.tips; e.currentTarget.classList.toggle('on', S.tips); updateTip(); };
    $('#tLoupe').classList.toggle('on', S.loupeKeep);
    $('#tLoupe').onclick = toggleLoupe;
    $('#tOutline').classList.toggle('on', S.outlines);
    $('#tOutline').onclick = toggleOutlines;
    $('#compareBtn').onclick = () => openCompare();
    $('#cmpClose').onclick = () => $('#dlgCompare').close();
    $('#tRuler').onclick = startRuler;
    for (const h of $$('.fold')) h.onclick = () => $('#' + h.dataset.fold).classList.toggle('closed');
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', (e) => { if (e.code === 'Space') S.space = false; });
    window.addEventListener('pagehide', () => {
      const pc = S.pendingContours || {};
      if (S.case && (Object.keys(S.pending).length || Object.keys(pc).length)) {
        fetch(`/api/cases/${enc(S.case.id)}`, { method: 'PATCH', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ landmarks: S.pending, contours: pc }) });
      }
    });
  }

  function onKey(e) {
    if (document.querySelector('dialog[open]')) return;
    const tag = (e.target && e.target.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    if (!S.case || $('#caseView').hidden) return;
    const k = e.key;
    if (e.code === 'Space' && !S.space) { S.space = true; }
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'Enter') { e.preventDefault(); acceptCurrent(); }
    else if (k === 'Backspace') { e.preventDefault(); goBack(); }
    else if (k === 'Escape') {
      if (S.loupePeek) endPeek();
      else if (S.mode === 'ruler') endRuler();
      else if (S.correcting) endCorrecting();
    }
    else if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') {
      e.preventDefault();
      const step = e.shiftKey ? 5 : 1;
      nudge(k === 'ArrowLeft' ? -step : k === 'ArrowRight' ? step : 0, k === 'ArrowUp' ? -step : k === 'ArrowDown' ? step : 0);
    } else if (k === 'f' || k === 'F') fit();
    else if (k === '+' || k === '=') { const r = cv.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 1.25); }
    else if (k === '-' || k === '_') { const r = cv.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 0.8); }
    else if (k === 'l' || k === 'L') $('#tLabels').click();
    else if (k === 'm' || k === 'M') toggleLoupe();
    else if (k === 'o' || k === 'O') toggleOutlines();
    else if (k === 't' || k === 'T') $('#tLines').click();
    else if (k === 'i' || k === 'I') $('#tInvert').click();
  }

  if (/[?&]debug\b/.test(location.search)) window.__xr = { S, toScreen, toImage };   // for the app's own browser tests
  boot().catch((e) => toast('Could not start: ' + e.message, true, 10000));
})();
