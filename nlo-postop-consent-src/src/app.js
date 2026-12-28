/* Post-Op & Consents: library, details and the live page.
   Wording comes from content.js (PC_DOCS, PC_TEXT). Nothing typed is stored anywhere. */
(function () {
  'use strict';

  var DOCS = PC_DOCS, T = PC_TEXT;
  var byId = {};
  DOCS.forEach(function (d) { byId[d.id] = d; });

  var OFFICE = ['320 NW 76th Drive, Gainesville, FL 32607', '(352) 332-7466', 'thenextlevelorthodontics.com'];
  var PATIENT_LABELS = { 'Patient Name': 1, 'Date of Birth': 1, 'Date': 1, 'Responsible Party': 1, 'Relationship': 1 };
  var CUES = {
    'Review with Patient': 'Go over these with the patient before they leave.',
    'Review Verbally': 'Go over each risk out loud before the patient signs.',
    'Review Each': 'The patient initials each authorization on the printed page.'
  };
  var PAGE_W = 816;   // US Letter at 96 px per inch
  var state = { id: null, lang: 'en', q: '', values: {} };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function tr(pair) { return (state.lang === 'es' && pair && pair.es) ? pair.es : pair.en; }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function fmtDate(v) {
    if (!v) return '';
    var p = v.split('-');
    return p.length === 3 ? parseInt(p[1], 10) + '/' + parseInt(p[2], 10) + '/' + p[0] : v;
  }

  /* ---------- What has been typed (kept only while the page is open) ---------- */
  function blank(doc) {
    return doc.fields.map(function (f) {
      if (f.type === 'select') return 0;
      if (f.type === 'choice') return -1;
      if (f.type === 'date' && f.label.en === 'Date') return today();
      return '';
    });
  }
  function vals(doc) { return state.values[doc.id] || (state.values[doc.id] = blank(doc)); }
  function role(doc, name) {
    for (var i = 0; i < doc.fields.length; i++) if (doc.fields[i].role === name) return i;
    return -1;
  }
  // How many turns fall on a day (0 = the first day) at a pace: a number per day, 'eod' = one every other day,
  // '2wk' = two a week (the 1st and 4th day of each week, counted from the start date).
  function swingsOn(pace, i) {
    if (pace === 'eod') return i % 2 === 0 ? 1 : 0;
    if (pace === '2wk') return (i % 7 === 0 || i % 7 === 3) ? 1 : 0;
    return pace || 0;
  }
  function chartNumbers(doc) {
    var v = vals(doc), di = role(doc, 'days'), ti = role(doc, 'turns');
    if (di < 0 || ti < 0) return null;
    var days = parseInt(v[di], 10) || 0;
    var pace = doc.fields[ti].values[v[ti]] || 0, total = 0;
    if (pace) for (var i = 0; i < Math.min(days, 5000); i++) total += swingsOn(pace, i);
    return { days: days, turns: pace, total: total };
  }
  function shown(doc, i) {
    var f = doc.fields[i], v = vals(doc)[i];
    if (f.role === 'total') { var n = chartNumbers(doc); return n && n.total ? String(n.total) : ''; }
    if (f.type === 'select') return (f.printAs && f.printAs[v]) || f.options[v] || '';
    if (f.type === 'date') return fmtDate(v);
    return v || '';
  }
  function patientName(doc) {
    for (var i = 0; i < doc.fields.length; i++) if (doc.fields[i].label.en === 'Patient Name') return (vals(doc)[i] || '').trim();
    return '';
  }

  /* ---------- Titles ---------- */
  var PREFIX = /^(Post-Op:|Informed Consent —|Consent —|Consentimiento Informado —|Consentimiento —)\s*/;
  function titleParts(doc) {
    var t = tr(doc.title), m = t.match(PREFIX);
    return m ? { kind: m[1].replace(/[:—]\s*$/, '').trim(), title: t.slice(m[0].length) } : { kind: '', title: t };
  }

  /* ---------- The page, as a list of blocks that are then laid onto sheets ---------- */
  function build(doc) {
    var out = [], lang = state.lang, v = vals(doc);
    function add(node, keep) { out.push({ el: node, keep: !!keep }); }

    var tp = titleParts(doc);
    add(el('div', 'p-head',
      '<div>' + (tp.kind ? '<div class="p-kind">' + esc(tp.kind) + '</div>' : '') +
      '<div class="p-title">' + esc(tp.title) + '</div>' +
      '<div class="p-sub">' + esc(tr(doc.sub)) + '</div></div>' +
      '<img class="p-logo" alt="Next Level Orthodontics" src="' + NLO_LOGO + '">'));

    var info = '';
    doc.fields.forEach(function (f, i) {
      var dd;
      if (f.type === 'choice') {
        dd = '<dd class="pick">' + f.options.map(function (o, k) {
          return '<span class="p-opt' + (v[i] === k ? ' on' : '') + '"><i class="p-box"></i>' + esc(o) + '</span>';
        }).join('') + '</dd>';
      } else {
        dd = '<dd>' + esc(shown(doc, i)) + '</dd>';
      }
      info += '<div class="p-field' + (f.wide && (f.type === 'text' || f.type === 'textarea') ? ' wide' : '') + '"><dt>' + esc(tr(f.label)) + '</dt>' + dd + '</div>';
    });
    add(el('dl', 'p-info', info));

    chart(doc).forEach(function (b) { add(b.el, b.keep); });

    if (doc.note) add(el('div', 'p-note', tr(doc.note)));

    if (doc.items) {
      var en = doc.items.en, es = doc.items.es || [];
      add(el('div', 'p-h', esc(tr(doc.kind === 'consent' ? T.sectionConsent : T.sectionPostop))), true);
      // A slower pace picked in the details (MARPE: every other day, twice a week) replaces the schedule line.
      var slow = doc.slowSchedule, pace = slow ? (chartNumbers(doc) || {}).turns : null;
      en.forEach(function (item, i) {
        var text = (lang === 'es' && es[i]) ? es[i] : item;
        if (slow && slow[pace] && i === slow.item) text = slow[pace][lang] || slow[pace].en;
        add(el('div', 'p-item', '<span class="n">' + (i + 1) + '</span><div>' + text + '</div>'));
      });
    }

    if (doc.authorizations) {
      add(el('div', 'p-h', esc(tr(T.sectionAuth))), true);
      tr(doc.authorizations).forEach(function (a) {
        add(el('div', 'p-auth', '<span class="p-init"></span><div>' + a + '</div>'));
      });
    }

    var end = '';
    if (doc.kind === 'consent') {
      var photo = doc.id === 'consent-photo';
      end = '<div class="p-ack">' + esc(tr(photo ? T.ackPhoto : T.ackConsent)) + '</div>' +
        '<div class="p-sign"><div>' + esc(tr(photo ? T.sigStaff : T.sigOrthodontist)) + '</div><div>' + esc(tr(T.sigPatient)) + '</div></div>';
    } else {
      end = '<div class="p-ack">' + esc(tr(T.ackPostop)) + '</div>';
    }
    add(el('div', 'p-end', end));
    return out;
  }

  // The day-by-day activation tracker (expander, MSE and MARPE sheets): one box per turn, a week per row.
  function chart(doc) {
    if (!doc.chart) return [];
    var n = chartNumbers(doc), start = '';
    doc.fields.some(function (f, i) { if (f.type === 'date') { start = vals(doc)[i]; return true; } return false; });
    if (!n || !start || !n.days || n.days > 100 || !n.turns) return [];
    var lang = state.lang, p = start.split('-');
    var first = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
    var names = T.dayNames[lang], marks = n.turns === 2 ? ['AM', 'PM'] : n.turns === 3 ? ['AM', 'PM', 'EVE'] : [''];
    var out = [{ el: el('div', '', '<div class="p-chart-h">' + esc(T.chartTitle[doc.chart][lang]) + '</div><div class="p-chart-help">' + esc(T.chartHelp[lang]) + '</div>'), keep: true }];
    for (var w = 0; w < n.days; w += 7) {
      var row = '';
      for (var i = w; i < Math.min(w + 7, n.days); i++) {
        var d = new Date(first); d.setDate(d.getDate() + i);
        var on = swingsOn(n.turns, i);
        row += '<div class="p-day' + (on ? '' : ' rest') + '"><i>' + T.day[lang] + ' ' + (i + 1) + '</i><b>' + names[d.getDay()] + ' ' + (d.getMonth() + 1) + '/' + d.getDate() + '</b><div>' +
          (on ? marks.map(function (m) { return '<span>' + m + '<em class="p-box"></em></span>'; }).join('') : '') + '</div></div>';
      }
      out.push({ el: el('div', 'p-week', row), keep: false });
    }
    var rate = n.turns === 'eod' ? (lang === 'es' ? '1 cada dos días' : '1 every other day')
      : n.turns === '2wk' ? (lang === 'es' ? '2/semana' : '2/week')
      : n.turns + (lang === 'es' ? '/día' : '/day');
    var sum = lang === 'es'
      ? 'Total de ' + n.total + ' giros sobre ' + n.days + ' días (' + rate + ')'
      : 'Total of ' + n.total + ' ' + (doc.chart === 'marpe' ? 'swings' : 'turns') + ' over ' + n.days + ' days (' + rate + ')';
    out.push({ el: el('div', 'p-chart-sum', esc(sum)), keep: false });
    return out;
  }

  // Lay the page out. If it runs onto another sheet, try once more with slightly tighter spacing, and keep
  // that only when it saves a sheet (so a consent's signature lines are not left alone on a second page).
  function paginate() {
    if (!byId[state.id]) return;
    var n = lay(false);
    if (n > 1 && lay(true) >= n) lay(false);
    fit();
  }
  function lay(snug) {
    var doc = byId[state.id], pages = $('pages');
    pages.textContent = '';
    pages.className = snug ? 'pages snug' : 'pages';
    pages.setAttribute('lang', state.lang);
    var tp = titleParts(doc), name = patientName(doc), sheets = [];
    function sheet() {
      var s = el('div', 'sheet'), b = el('div', 'sheet-body');
      s.appendChild(b); pages.appendChild(s); sheets.push(s);
      if (sheets.length > 1) b.appendChild(el('div', 'p-run', esc(tp.title) + (name ? ' <span>' + esc(name) + '</span>' : '')));
      return b;
    }
    var blocks = build(doc), body = sheet(), onPage = 0;
    blocks.forEach(function (blk, i) {
      body.appendChild(blk.el);
      if (body.scrollHeight > body.clientHeight && onPage > 0) {
        // Doesn't fit: it starts the next sheet, and takes a heading with it so no heading is left alone.
        var move = [blk.el], j = i - 1;
        while (j >= 0 && blocks[j].keep && blocks[j].el.parentNode === body && move.length < onPage) { move.unshift(blocks[j].el); j--; }
        // The closing line and signatures never go onto a sheet by themselves: the last item goes with them.
        if (blk.el.className === 'p-end' && move.length === 1 && onPage > 3 && /p-item|p-auth/.test(blocks[i - 1].el.className)) move.unshift(blocks[i - 1].el);
        body = sheet(); onPage = 0;
        move.forEach(function (m) { body.appendChild(m); onPage++; });
      } else {
        onPage++;
      }
    });
    sheets.forEach(function (s, i) {
      var pg = sheets.length > 1 ? (state.lang === 'es' ? 'Página ' + (i + 1) + ' de ' + sheets.length : 'Page ' + (i + 1) + ' of ' + sheets.length) : '';
      s.appendChild(el('div', 'sheet-foot', '<div>' + OFFICE.map(function (o) { return '<span>' + esc(o) + '</span>'; }).join('') + '</div>' +
        '<div class="pg">' + esc(pg) + '</div>'));
    });
    $('barMeta').textContent = sheets.length === 1 ? '1 page' : sheets.length + ' pages';
    return sheets.length;
  }

  // Scale the sheets to the room available; printing always uses full size.
  function fit() {
    var canvas = $('canvas'), pages = $('pages'), wrap = $('pagesFit');
    if (!state.id || !canvas.clientWidth) return;
    var cs = getComputedStyle(canvas);
    var room = canvas.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var s = Math.max(0.3, Math.min(1.12, room / PAGE_W));
    pages.style.transform = 'scale(' + s + ')';
    wrap.style.width = Math.round(PAGE_W * s) + 'px';
    wrap.style.height = Math.round(pages.offsetHeight * s) + 'px';
  }

  var queued = false;
  function refresh() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; paginate(); });
  }

  /* ---------- Details panel ---------- */
  function inspector(doc) {
    var box = $('inspIn'), v = vals(doc);
    box.textContent = '';
    if (doc.cue && CUES[doc.cue]) box.appendChild(el('p', 'cue', pcIcon('info') + '<span>' + esc(CUES[doc.cue]) + '</span>'));

    var groups = [{ name: 'Patient', rows: [] }, { name: 'Details', rows: [] }, { name: 'Clinical notes', rows: [] }, { name: 'Activation tracker', rows: [] }];
    doc.fields.forEach(function (f, i) {
      var g = f.role ? 3 : f.group === 'Clinical Notes' ? 2 : PATIENT_LABELS[f.label.en] ? 0 : 1;
      groups[g].rows.push(row(doc, f, i, v));
    });
    groups.forEach(function (g) {
      if (!g.rows.length) return;
      var wrap = el('div');
      wrap.appendChild(el('h2', '', esc(g.name)));
      var grp = el('div', 'group');
      g.rows.forEach(function (r) { grp.appendChild(r); });
      wrap.appendChild(grp);
      if (g.name === 'Activation tracker') wrap.appendChild(el('p', 'foot', 'Enter the number of days to add a day-by-day checklist to the page. It starts on the date above.' + (doc.trackerTip ? ' ' + esc(doc.trackerTip) : '')));
      box.appendChild(wrap);
    });
    if (doc.source) box.appendChild(el('p', 'source', esc(doc.source)));
  }

  function row(doc, f, i, v) {
    var id = 'f' + i, r = el('div', 'row'), lab, c;
    if (f.type === 'choice') {
      lab = el('span', 'lab', esc(f.label.en)); lab.id = id + 'l';
      c = el('div', 'seg'); c.setAttribute('role', 'group'); c.setAttribute('aria-labelledby', lab.id);
      f.options.forEach(function (o, k) {
        var b = el('button', '', esc(o)); b.type = 'button';
        b.setAttribute('aria-pressed', v[i] === k ? 'true' : 'false');
        b.addEventListener('click', function () {
          v[i] = v[i] === k ? -1 : k;   // press again to leave it unanswered
          Array.prototype.forEach.call(c.children, function (x, n) { x.setAttribute('aria-pressed', v[i] === n ? 'true' : 'false'); });
          refresh();
        });
        c.appendChild(b);
      });
      if (f.options.join('').length > 12 || f.label.en.length > 22) r.classList.add('stack');
      r.appendChild(lab); r.appendChild(c);
      return r;
    }
    lab = el('label', '', esc(f.label.en)); lab.htmlFor = id;
    if (f.role === 'total') {
      c = el('output'); c.id = id; c.textContent = shown(doc, i) || '—';
      r.appendChild(lab); r.appendChild(c);
      return r;
    }
    if (f.type === 'select') {
      c = el('select');
      f.options.forEach(function (o, k) { var op = el('option', '', esc(o)); op.value = k; c.appendChild(op); });
      c.value = v[i];
      c.addEventListener('change', function () { v[i] = parseInt(c.value, 10); changed(doc); });
    } else if (f.type === 'textarea') {
      c = el('textarea'); c.rows = 3; c.value = v[i];
      r.classList.add('stack');
      c.addEventListener('input', function () { v[i] = c.value; changed(doc); });
    } else {
      c = el('input'); c.type = f.type; c.value = v[i];
      if (f.type === 'number') { c.min = 1; c.max = 100; c.inputMode = 'numeric'; }
      if (f.type === 'text') { c.autocomplete = 'off'; c.spellcheck = false; }
      if (f.type === 'date') c.classList.toggle('blank', !v[i]);
      if (f.wide) r.classList.add('stack');
      c.addEventListener('input', function () {
        v[i] = c.value;
        if (f.type === 'date') c.classList.toggle('blank', !c.value);
        changed(doc);
      });
    }
    c.id = id;
    if (f.placeholder && f.type !== 'date') c.placeholder = f.placeholder === 'auto-calculated' ? '' : f.placeholder;
    r.appendChild(lab); r.appendChild(c);
    return r;
  }

  function changed(doc) {
    var ti = role(doc, 'total');
    if (ti >= 0) { var o = $('f' + ti); if (o) o.textContent = shown(doc, ti) || '—'; }
    refresh();
  }

  /* ---------- Sidebar and library ---------- */
  function matches(doc) {
    var q = state.q.trim().toLowerCase();
    if (!q) return true;
    var hay = (doc.name.en + ' ' + doc.name.es + ' ' + doc.title.en + ' ' + doc.blurb + ' ' + (doc.kind === 'consent' ? 'consent' : 'post-op postop instructions')).toLowerCase();
    return q.split(/\s+/).every(function (w) { return hay.indexOf(w) > -1; });
  }
  var SHELVES = [['postop', 'Post-op instructions'], ['consent', 'Consents']];

  function sidebar() {
    var nav = $('nav'); nav.textContent = '';
    var home = el('button', 'nav-item home', pcIcon('library') + '<span>Library</span>');
    home.type = 'button';
    if (!state.id) home.setAttribute('aria-current', 'page');
    home.addEventListener('click', function () { go(''); });
    nav.appendChild(home);
    var any = false;
    SHELVES.forEach(function (sh) {
      var list = DOCS.filter(function (d) { return d.kind === sh[0] && matches(d); });
      if (!list.length) return;
      any = true;
      nav.appendChild(el('h2', sh[0], '<span>' + sh[1] + '</span>'));
      list.forEach(function (d) {
        var b = el('button', 'nav-item ' + d.kind, pcIcon(PC_ICON_FOR[d.id]) + '<span>' + esc(d.name.en) + '</span>');
        b.type = 'button';
        if (state.id === d.id) b.setAttribute('aria-current', 'page');
        b.addEventListener('click', function () { go(d.id); });
        nav.appendChild(b);
      });
    });
    if (!any) nav.appendChild(el('p', 'nav-empty', 'No documents match.'));
  }

  function library() {
    var box = $('libraryIn'); box.textContent = '';
    box.appendChild(el('h1', '', 'Post-Op &amp; Consents'));
    box.appendChild(el('p', 'lede', 'Choose a document, fill in the details, and print.'));
    var any = false;
    SHELVES.forEach(function (sh) {
      var list = DOCS.filter(function (d) { return d.kind === sh[0] && matches(d); });
      if (!list.length) return;
      any = true;
      var s = el('section', 'shelf');
      s.appendChild(el('h2', '', sh[1] + ' <span>' + list.length + '</span>'));
      var grid = el('div', 'tiles');
      list.forEach(function (d) {
        var t = el('button', 'tile ' + d.kind, '<span class="tile-icon">' + pcIcon(PC_ICON_FOR[d.id]) + '</span><b>' + esc(d.name.en) + '</b><small>' + esc(d.blurb) + '</small>');
        t.type = 'button';
        t.addEventListener('click', function () { go(d.id); });
        grid.appendChild(t);
      });
      s.appendChild(grid); box.appendChild(s);
    });
    if (!any) box.appendChild(el('div', 'empty', '<b>No documents match</b>Try a different word, like “retainer” or “consent”.'));
  }

  /* ---------- Moving around ---------- */
  function go(id) {
    var h = id ? '#' + id : '';
    if ((location.hash || '') === h || (!h && location.hash === '#')) show(id);
    else location.hash = h || '#';
  }
  function show(id) {
    var doc = byId[id] || null;
    state.id = doc ? doc.id : null;
    $('app').classList.remove('side-open'); scrim(false);
    $('library').hidden = !!doc;
    $('work').hidden = !doc;
    ['langSeg', 'clearBtn', 'printBtn'].forEach(function (k) { $(k).hidden = !doc; });
    $('barTitle').textContent = doc ? doc.name.en : 'Library';
    $('barMeta').textContent = '';
    sidebar();
    if (doc) {
      inspector(doc);
      paginate();
      $('canvas').scrollTop = 0; $('insp').scrollTop = 0; $('work').scrollTop = 0;
    } else {
      library();
    }
  }
  function scrim(on) {
    var s = $('scrim');
    if (on && !s) {
      s = el('div', 'scrim'); s.id = 'scrim';
      s.addEventListener('click', function () { $('app').classList.remove('side-open'); scrim(false); });
      $('app').appendChild(s);
    } else if (!on && s) {
      s.parentNode.removeChild(s);
    }
  }

  function setLang(lang) {
    state.lang = lang === 'es' ? 'es' : 'en';
    Array.prototype.forEach.call($('langSeg').children, function (b) {
      b.setAttribute('aria-checked', b.getAttribute('data-lang') === state.lang ? 'true' : 'false');
    });
    try { localStorage.setItem('nlo-pc-lang', state.lang); } catch (e) {}
    if (state.id) paginate();
  }

  /* ---------- Start ---------- */
  $('brandLogo').src = NLO_LOGO;
  try { if (localStorage.getItem('nlo-pc-lang') === 'es') state.lang = 'es'; } catch (e) {}
  Array.prototype.forEach.call($('langSeg').children, function (b) {
    b.setAttribute('aria-checked', b.getAttribute('data-lang') === state.lang ? 'true' : 'false');
    b.addEventListener('click', function () { setLang(b.getAttribute('data-lang')); });
  });
  $('q').addEventListener('input', function () {
    state.q = this.value;
    $('qClear').hidden = !this.value;
    sidebar();
    if (!state.id) library();
  });
  $('qClear').addEventListener('click', function () {
    var q = $('q'); q.value = ''; state.q = ''; this.hidden = true; sidebar(); if (!state.id) library(); q.focus();
  });
  $('sideBtn').addEventListener('click', function () {
    var open = $('app').classList.toggle('side-open'); scrim(open);
  });
  $('clearBtn').addEventListener('click', function () {
    var doc = byId[state.id]; if (!doc) return;
    delete state.values[doc.id];
    inspector(doc); paginate();
    var first = $('f0'); if (first) first.focus();
  });
  $('printBtn').addEventListener('click', function () { if (state.id) window.print(); });

  // Saving as a PDF from the print window: name the file after the document, the patient and the date.
  var pageTitle = document.title;
  window.addEventListener('beforeprint', function () {
    var doc = byId[state.id]; if (!doc) return;
    paginate();
    var name = patientName(doc).replace(/[\\/:*?"<>|]+/g, ' ').trim();
    document.title = [doc.name.en.replace(/\s*[\/—]\s*/g, ' '), name, today()].filter(Boolean).join(' - ');
  });
  window.addEventListener('afterprint', function () { document.title = pageTitle; });

  window.addEventListener('hashchange', function () { show((location.hash || '').slice(1)); });
  window.addEventListener('resize', fit);
  if (window.ResizeObserver) { try { new ResizeObserver(fit).observe($('canvas')); } catch (e) {} }
  show((location.hash || '').slice(1));
  // The page is measured to lay out the sheets, so measure again once the typeface has loaded.
  if (document.fonts && document.fonts.load) {
    document.fonts.load('600 12px "Inter Variable"').then(function () { if (state.id) paginate(); }, function () {});
    if (document.fonts.ready) document.fonts.ready.then(function () { if (state.id) paginate(); });
  }

  window.NLOPC = { go: go, setLang: setLang, state: state, paginate: paginate, reopen: function () { show(state.id); } };   // for the tests and the preview
})();
