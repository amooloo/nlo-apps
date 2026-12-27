const usdShort = (v) => {
  const a = Math.abs(v), s = v < 0 ? '-' : '';
  if (a >= 1e6) return s + '$' + (a / 1e6).toFixed(2) + 'M';
  if (a >= 1e4) return s + '$' + Math.round(a / 1e3) + 'K';
  return s + '$' + d3.format(',.0f')(a);
};
const signed = (v, text) => (v > 0 ? '+' : v < 0 ? '\u2212' : '') + text;
const FMT = {
  txt: (v) => String(v),
  int: (v) => d3.format(',.0f')(v),
  usd: usdShort,
  usdFull: (v) => d3.format('$,.0f')(v),
  pct: (v) => v.toFixed(1) + '%',
  pct0: (v) => Math.round(v) + '%',
  pctabs: (v) => Math.abs(v).toFixed(1) + '%',
  pctw: (v) => d3.format(',')(v) + '%',
  ratio: (v) => v.toFixed(2),
  date: (v) => d3.utcFormat('%B %-d, %Y')(new Date(v + 'T00:00:00Z'))
};
const DELTA = {
  pct: (v) => signed(v, Math.abs(v).toFixed(1) + '%'),
  pts: (v) => signed(v, Math.abs(v).toFixed(1) + ' pts'),
  count: (v) => signed(v, d3.format(',.0f')(Math.abs(v)))
};
const firstRow = (id) => {
  const k = dash.data(id || 'kpi');
  return { status: k.status, row: k.status === 'ok' && Array.isArray(k.data) && k.data.length ? k.data[0] : null };
};
const kpiRow = () => firstRow('kpi');
const sourceOf = (el) => (el.dataset.source || 'kpi').split(' ')[0];
const rowFor = (el) => {
  const k = dash.data(sourceOf(el));
  const rows = k.status === 'ok' && Array.isArray(k.data) ? k.data : [];
  if (!el.dataset.where) return { status: k.status, row: rows.length ? rows[0] : null };
  const at = el.dataset.where.indexOf('='), col = decodeURIComponent(el.dataset.where.slice(0, at)), want = decodeURIComponent(el.dataset.where.slice(at + 1));
  return { status: k.status, row: rows.find((r) => String(r[col]) === want) || null };
};

const V = (name) => 'var(--nlo-' + name + ')';
let gradientCount = 0;
function gradient(svg, from, to, fromOpacity, toOpacity) {
  const id = 'nlo-g' + (++gradientCount);
  let defs = svg.select('defs');
  if (defs.empty()) defs = svg.append('defs');
  const g = defs.append('linearGradient').attr('id', id).attr('x1', 0).attr('y1', 0).attr('x2', 0).attr('y2', 1);
  g.append('stop').attr('offset', '0%').style('stop-color', from).style('stop-opacity', fromOpacity == null ? 1 : fromOpacity);
  g.append('stop').attr('offset', '100%').style('stop-color', to || from).style('stop-opacity', toOpacity == null ? 1 : toOpacity);
  return 'url(#' + id + ')';
}

dash.onData(() => {
  const { row } = kpiRow();
  const m = dash.data('monthly');
  const rows = m.status === 'ok' && m.data ? m.data : [];
  const partial = row ? row.partial === 1 : false;
  document.querySelectorAll('.nlo-partial').forEach((n) => { n.hidden = !(row && partial); });
});

dash.draw('num', (el) => {
  const { status, row } = rowFor(el);
  if (status !== 'loading') el.classList.remove('dash-skeleton');
  const v = row ? row[el.dataset.field] : null;
  const f = FMT[el.dataset.fmt] || FMT.txt;
  el.textContent = v == null ? '\u2014' : f(v);
});

dash.draw('delta', (el) => {
  const { row } = rowFor(el);
  const v = row ? row[el.dataset.field] : null;
  el.classList.remove('nlo-good', 'nlo-bad');
  if (v == null) { el.textContent = '\u2014'; return; }
  el.textContent = (DELTA[el.dataset.fmt] || DELTA.pct)(v);
  if (v !== 0) el.classList.add((v > 0) === (el.dataset.good !== 'down') ? 'nlo-good' : 'nlo-bad');
});

dash.draw('dir', (el) => {
  const { row } = kpiRow();
  const v = row ? row[el.dataset.field] : null;
  el.textContent = v == null ? '\u2014' : v > 0 ? 'rose' : v < 0 ? 'fell' : 'held at';
});

dash.draw('goal', (el) => { el.textContent = window.NLO_COLLECTION_GOAL + '%'; });

dash.draw('rate', (el) => {
  const { row } = rowFor(el);
  const v = row ? row[el.dataset.field] : null, goal = row ? row[el.dataset.goalField] : null;
  el.classList.remove('nlo-good', 'nlo-bad');
  if (v == null) { el.textContent = '\u2014'; return; }
  el.textContent = v.toFixed(1) + '%';
  if (goal != null) el.classList.add(v <= goal ? 'nlo-good' : 'nlo-bad');
});

const played = new WeakSet();
const monthlyRows = (el, source) => {
  const m = dash.data(source || 'recent');
  if (m.status !== 'loading') el.classList.remove('dash-skeleton');
  if (m.status === 'ok' && Array.isArray(m.data) && m.data.length) return m.data;
  el.replaceChildren();
  el.textContent = m.status === 'error' ? 'This chart could not load its data.' : '\u2014';
  return null;
};

dash.draw('spark', (el) => {
  const rows = monthlyRows(el);
  if (!rows) return;
  const key = el.dataset.series, W = el.clientWidth || 180, H = 38, pad = 4;
  const x = d3.scaleLinear().domain([0, rows.length - 1]).range([pad, W - pad]);
  const ext = d3.extent(rows, (r) => r[key]);
  const y = d3.scaleLinear().domain(ext[0] === ext[1] ? [ext[0] - 1, ext[1] + 1] : ext).range([H - pad, pad]);
  el.replaceChildren();
  const svg = d3.select(el).append('svg').attr('class', 'nlo-svg').attr('width', W).attr('height', H)
    .attr('role', 'img').attr('aria-label', el.dataset.name + ' by month, ' + rows[0].label + ' to ' + rows[rows.length - 1].label);
  const color = V(el.dataset.color || 'blue');
  svg.append('path').datum(rows).attr('d', d3.area().x((r, i) => x(i)).y0(H).y1((r) => y(r[key])))
    .style('fill', gradient(svg, color, color, 0.22, 0));
  const path = svg.append('path').datum(rows).attr('class', 'nlo-line').attr('pathLength', 1)
    .attr('d', d3.line().x((r, i) => x(i)).y((r) => y(r[key]))).style('stroke', color).style('stroke-width', 2.2);
  const lastRow = rows[rows.length - 1];
  svg.append('circle').attr('cx', x(rows.length - 1)).attr('cy', y(lastRow[key])).attr('r', 3.4).style('fill', color);
  if (!played.has(el) && el.clientWidth > 0) { played.add(el); path.classed('nlo-drawin', true); }
});

function drawChart(el, cfg) {
  const rows = cfg.rows || monthlyRows(el, cfg.source);
  if (!rows) return;
  const first = !played.has(el) && el.clientWidth > 0;
  if (el.clientWidth > 0) played.add(el);
  const W = el.clientWidth || 560, base = Math.round(Math.max(230, Math.min(320, W * 0.5)));
  const H = cfg.height || (cfg.fill ? Math.max(base, Math.min(460, el.clientHeight || 0)) : base);
  const mg = { t: 12, r: 6, b: 26, l: 6 };
  const n = rows.length;
  const band = d3.scaleBand().domain(d3.range(n)).range([mg.l, W - mg.r]).paddingInner(cfg.type === 'lines' ? 0 : 0.28).paddingOuter(0.1);
  const cx = (i) => band(i) + band.bandwidth() / 2;
  const top = cfg.type === 'stack' ? d3.max(rows, (r) => d3.sum(cfg.series, (s) => r[s.key])) : d3.max(rows, (r) => d3.max(cfg.series, (s) => r[s.key]));
  const low = cfg.zero === false ? d3.min(rows, (r) => d3.min(cfg.series, (s) => r[s.key])) : 0;
  const y = d3.scaleLinear().domain([cfg.zero === false ? low - (top - low) * 0.25 : 0, top + (top - low) * 0.12]).nice(4).range([H - mg.b, mg.t]);
  el.replaceChildren();
  const svg = d3.select(el).append('svg').attr('class', 'nlo-svg').attr('width', W).attr('height', H)
    .attr('role', 'img').attr('aria-label', cfg.label + ', ' + rows[0].label + ' to ' + rows[n - 1].label);
  const ticks = y.ticks(4).filter((t) => t > y.domain()[0]);
  const grid = svg.append('g');
  const tickText = grid.selectAll('text').data(ticks).join('text').attr('class', 'nlo-tick').attr('x', 0).attr('y', (t) => y(t) + 4).text((t) => cfg.fmtTick(t));
  let widest = 0;
  tickText.each(function () { widest = Math.max(widest, this.getComputedTextLength()); });
  mg.l = Math.ceil(widest) + 10;
  band.range([mg.l, W - mg.r]);
  grid.selectAll('line').data(ticks).join('line').attr('class', 'nlo-gridline').attr('x1', mg.l).attr('x2', W - mg.r).attr('y1', (t) => y(t)).attr('y2', (t) => y(t));
  const step = n <= 8 ? 1 : W < 430 ? 6 : W < 720 ? 3 : 2;
  svg.append('g').selectAll('text').data(rows.map((r, i) => ({ r, i })).filter((d) => d.i % step === 0)).join('text')
    .attr('class', 'nlo-tick').attr('x', (d) => cx(d.i)).attr('y', H - 7)
    .attr('text-anchor', 'middle')
    .text((d) => (d.r.month === 'Jan' || d.i === 0 ? d.r.label : d.r.month));
  const picked = rows.map((r, i) => (r.inPeriod === 1 ? i : -1)).filter((i) => i >= 0);
  if (picked.length && picked.length < n) {
    const x0 = Math.max(mg.l, cx(picked[0]) - band.step() / 2), x1 = Math.min(W - mg.r, cx(picked[picked.length - 1]) + band.step() / 2);
    svg.append('rect').attr('class', 'nlo-band').attr('x', x0).attr('y', mg.t - 6).attr('width', Math.max(0, x1 - x0)).attr('height', H - mg.b - mg.t + 10).attr('rx', 10);
  }
  const plot = svg.append('g');
  if (cfg.type === 'lines') {
    cfg.series.forEach((s) => {
      if (s.area !== false) plot.append('path').datum(rows).attr('d', d3.area().defined((r) => r[s.key] != null).x((r, i) => cx(i)).y0(y.range()[0]).y1((r) => y(r[s.key])))
        .style('fill', gradient(svg, s.color, s.to || s.color, cfg.series.length > 1 ? 0.2 : 0.3, 0));
    });
    cfg.series.forEach((s) => {
      const p = plot.append('path').datum(rows).attr('class', 'nlo-line').attr('pathLength', 1)
        .attr('d', d3.line().defined((r) => r[s.key] != null).x((r, i) => cx(i)).y((r) => y(r[s.key]))).style('stroke', s.color).style('stroke-width', s.width || null);
      if (first) p.classed('nlo-drawin', true);
      const lastAt = d3.max(d3.range(n).filter((i) => rows[i][s.key] != null));
      if (lastAt != null) plot.append('circle').attr('cx', cx(lastAt)).attr('cy', y(rows[lastAt][s.key])).attr('r', 3.6).style('fill', s.color);
    });
  } else if (cfg.type === 'bars') {
    cfg.series.forEach((s, si) => {
      const w = Math.min(72, band.bandwidth() * (si === 0 ? 1 : 0.5));
      plot.append('g').selectAll('rect').data(rows).join('rect')
        .attr('x', (r, i) => cx(i) - w / 2).attr('width', w).attr('rx', Math.min(cfg.series.length === 1 ? 6 : 4, w / 2))
        .attr('y', (r) => y(r[s.key])).attr('height', (r) => Math.max(0, y(0) - y(r[s.key])))
        .style('fill', s.to ? gradient(svg, s.color, s.to) : s.color).style('opacity', s.opacity == null ? 1 : s.opacity).classed('nlo-grow', first);
    });
  } else {
    const stacked = d3.stack().keys(cfg.series.map((s) => s.key))(rows);
    stacked.forEach((layer, li) => {
      plot.append('g').selectAll('rect').data(layer).join('rect')
        .attr('x', (d, i) => band(i)).attr('width', band.bandwidth())
        .attr('y', (d) => y(d[1])).attr('height', (d) => Math.max(0, y(d[0]) - y(d[1])))
        .style('fill', cfg.series[li].color).style('opacity', cfg.series[li].opacity == null ? 1 : cfg.series[li].opacity)
        .classed('nlo-grow', first);
    });
  }
  const rule = svg.append('line').attr('class', 'nlo-rule').attr('y1', mg.t).attr('y2', H - mg.b).style('display', 'none');
  const tip = document.createElement('div');
  tip.className = 'nlo-tip';
  tip.hidden = true;
  el.appendChild(tip);
  const show = (event) => {
    const px = d3.pointer(event, svg.node())[0];
    const i = Math.max(0, Math.min(n - 1, Math.floor((px - mg.l) / ((W - mg.l - mg.r) / n))));
    const r = rows[i];
    rule.attr('x1', cx(i)).attr('x2', cx(i)).style('display', null);
    tip.replaceChildren();
    const title = document.createElement('div');
    title.className = 'nlo-tip-title';
    title.textContent = r.label + (r.partial === 1 ? ' (month to date)' : '');
    tip.appendChild(title);
    const lines = cfg.series.map((s) => [s.name, r[s.key] == null ? '\u2014' : cfg.fmtValue(r[s.key]), s.color]);
    if (cfg.type === 'stack') lines.push(['Total past due', cfg.fmtValue(d3.sum(cfg.series, (s) => r[s.key]))]);
    if (cfg.extra) lines.push(cfg.extra(r));
    lines.forEach(([name, value, color]) => {
      const line = document.createElement('div');
      line.className = 'nlo-tip-row';
      const a = document.createElement('span'), b = document.createElement('span');
      a.className = 'nlo-tip-name';
      if (color) { const dot = document.createElement('i'); dot.className = 'nlo-tip-dot'; dot.style.background = color; a.appendChild(dot); }
      a.appendChild(document.createTextNode(name)); b.className = 'nlo-tip-val'; b.textContent = value;
      line.append(a, b); tip.appendChild(line);
    });
    tip.hidden = false;
    const tw = tip.offsetWidth, left = cx(i) + 14 + tw > W ? cx(i) - 14 - tw : cx(i) + 14;
    tip.style.left = Math.max(0, Math.min(W - tw, left)) + 'px';
  };
  const hide = () => { tip.hidden = true; rule.style('display', 'none'); };
  svg.append('rect').attr('x', 0).attr('y', 0).attr('width', W).attr('height', H).style('fill', 'transparent')
    .on('pointermove', show).on('pointerdown', show).on('pointerleave', hide);
}

dash.draw('chart-money', (el) => drawChart(el, {
  type: 'lines', label: 'Net production and collections by month',
  series: [{ key: 'netProduction', name: 'Net production', color: V('blue') }, { key: 'collections', name: 'Collections', color: V('green') }],
  fmtTick: usdShort, fmtValue: FMT.usdFull,
  extra: (r) => ['Collection rate', r.netProduction ? (r.collections / r.netProduction * 100).toFixed(0) + '%' : '\u2014']
}));
dash.draw('chart-growth', (el) => drawChart(el, {
  type: 'bars', label: 'New patient exams and starts by month',
  series: [{ key: 'exams', name: 'New patient exams', color: V('teal'), opacity: 0.4 }, { key: 'starts', name: 'Starts', color: V('purple'), to: V('indigo') }],
  fmtTick: FMT.int, fmtValue: FMT.int
}));
dash.draw('chart-patients', (el) => drawChart(el, {
  type: 'lines', zero: false, label: 'Active patients at the end of each month',
  series: [{ key: 'active', name: 'Active patients', color: V('pink'), to: V('orange') }],
  fmtTick: FMT.int, fmtValue: FMT.int,
  extra: (r) => ['Full starts / debonds', FMT.int(r.fullStarts) + ' / ' + FMT.int(r.debonds) + (r.fullStarts ? '  (' + (r.debonds / r.fullStarts).toFixed(2) + ')' : '')]
}));
dash.draw('chart-ar', (el) => drawChart(el, {
  type: 'stack', label: 'Past-due accounts receivable by age at the end of each month',
  series: [{ key: 'pd30', name: '30 days', color: V('yellow') }, { key: 'pd60', name: '60 days', color: V('orange') },
    { key: 'pd90', name: '90 days', color: '#FF6A3D' }, { key: 'pd120', name: '120 days or more', color: V('pink') }],
  fmtTick: usdShort, fmtValue: FMT.usdFull
}));

dash.draw('chart-missed', (el) => drawChart(el, {
  source: 'missed', type: 'bars', height: 210, label: 'Missed appointments by month',
  series: [{ key: 'missed', name: 'Missed appointments', color: V('orange'), to: V('pink') }],
  fmtTick: FMT.int, fmtValue: FMT.int
}));
dash.draw('chart-years', (el) => drawChart(el, {
  source: 'visitYears', type: 'bars', height: 150, label: 'Kept visits by year',
  series: [{ key: 'kept', name: 'Kept visits', color: V('mint'), to: V('blue') }],
  fmtTick: (t) => (t >= 1000 ? d3.format(',.0f')(t / 1000) + 'K' : String(t)), fmtValue: FMT.int,
  extra: (r) => ['Comfort visits', FMT.int(r.comfort)]
}));

dash.draw('mix', (el) => {
  const m = dash.data('visitMix');
  if (m.status !== 'loading') el.classList.remove('dash-skeleton');
  const rows = m.status === 'ok' && Array.isArray(m.data) ? m.data : [];
  el.replaceChildren();
  if (!rows.length) { el.textContent = m.status === 'error' ? 'This list could not load its data.' : '\u2014'; return; }
  const first = !played.has(el);
  played.add(el);
  const top = d3.max(rows, (r) => r.visits) || 1;
  const mixColors = ['blue', 'purple', 'pink', 'orange', 'yellow', 'green', 'teal', 'indigo'];
  rows.forEach((r, ri) => {
    const where = 'category=' + encodeURIComponent(r.category);
    const line = document.createElement('div');
    line.className = 'nlo-mix-row';
    const name = document.createElement('span');
    name.className = 'nlo-mix-name';
    name.textContent = r.category;
    const track = document.createElement('span');
    track.className = 'nlo-mix-track';
    const fill = document.createElement('span');
    fill.className = 'nlo-mix-fill' + (first ? ' nlo-widen' : '');
    fill.style.width = Math.max(2, r.visits / top * 100) + '%';
    fill.style.background = V(mixColors[ri % mixColors.length]);
    track.appendChild(fill);
    const val = document.createElement('span');
    val.className = 'nlo-mix-val';
    val.dataset.source = 'visitMix'; val.dataset.field = 'visits'; val.dataset.where = where;
    val.textContent = FMT.int(r.visits);
    const chg = document.createElement('span');
    chg.className = 'nlo-mix-chg';
    const pill = document.createElement('span');
    pill.className = 'nlo-delta';
    pill.dataset.source = 'visitMix'; pill.dataset.field = 'change'; pill.dataset.where = where;
    pill.textContent = r.change == null ? '\u2014' : DELTA.pct(r.change);
    chg.appendChild(pill);
    line.append(name, track, val, chg);
    el.appendChild(line);
  });
});

FMT.deltaPct = DELTA.pct;
FMT.deltaPts = DELTA.pts;
FMT.deltaCount = DELTA.count;

dash.draw('chart-cohort', (el) => drawChart(el, {
  source: 'examRows', type: 'bars', label: 'New patient exams by month and how many have started so far',
  series: [{ key: 'exams', name: 'Exams that month', color: V('teal'), opacity: 0.4 }, { key: 'started', name: 'Started so far', color: V('mint'), to: V('green') }],
  fmtTick: FMT.int, fmtValue: FMT.int,
  extra: (r) => ['Share started', r.exams ? Math.round(r.started / r.exams * 100) + '%' : '\u2014']
}));
dash.draw('chart-profit', (el) => drawChart(el, {
  source: 'qbMonths', type: 'lines', label: 'Income and operating expenses by month, from QuickBooks',
  series: [{ key: 'income', name: 'Income', color: V('green') }, { key: 'expenses', name: 'Operating expenses', color: V('orange') }],
  fmtTick: usdShort, fmtValue: FMT.usdFull,
  extra: (r) => ['Operating profit', FMT.usdFull(r.operatingIncome)]
}));

dash.draw('list', (el) => {
  const source = sourceOf(el), m = dash.data(source);
  if (m.status !== 'loading') el.classList.remove('dash-skeleton');
  const rows = m.status === 'ok' && Array.isArray(m.data) ? m.data : [];
  el.replaceChildren();
  if (!rows.length) { el.textContent = m.status === 'error' ? 'This list could not load its data.' : '\u2014'; return; }
  const key = el.dataset.key, valueKey = el.dataset.value, subKey = el.dataset.sub;
  const first = !played.has(el) && el.clientWidth > 0;
  if (el.clientWidth > 0) played.add(el);
  const top = d3.max(rows, (r) => r[valueKey]) || 1;
  const colors = ['blue', 'purple', 'pink', 'orange', 'yellow', 'green', 'teal', 'indigo'];
  rows.forEach((r, ri) => {
    const where = key + '=' + encodeURIComponent(r[key]);
    const line = document.createElement('div');
    line.className = 'nlo-mix-row';
    const name = document.createElement('span');
    name.className = 'nlo-mix-name';
    name.textContent = r[key];
    const track = document.createElement('span');
    track.className = 'nlo-mix-track';
    const fill = document.createElement('span');
    fill.className = 'nlo-mix-fill' + (first ? ' nlo-widen' : '');
    fill.style.width = Math.max(2, r[valueKey] / top * 100) + '%';
    fill.style.background = V(colors[ri % colors.length]);
    track.appendChild(fill);
    const val = document.createElement('span');
    val.className = 'nlo-mix-val';
    val.dataset.source = source; val.dataset.field = valueKey; val.dataset.where = where;
    val.textContent = r[valueKey] == null ? '\u2014' : (FMT[r.fmt] || FMT[el.dataset.fmt] || FMT.int)(r[valueKey]);
    const sub = document.createElement('span');
    sub.className = 'nlo-mix-chg';
    if (subKey) {
      sub.dataset.source = source; sub.dataset.field = subKey; sub.dataset.where = where;
      sub.textContent = r[subKey] == null ? '\u2014' : (FMT[r.subFmt] || FMT[el.dataset.subFmt] || FMT.pct0)(r[subKey]);
    }
    line.append(name, track, val, sub);
    el.appendChild(line);
  });
});

dash.draw('year-table', (el) => {
  const source = sourceOf(el), m = dash.data(source);
  if (m.status !== 'loading') el.classList.remove('dash-skeleton');
  const rows = m.status === 'ok' && Array.isArray(m.data) ? m.data : [];
  el.replaceChildren();
  if (!rows.length) { el.textContent = m.status === 'error' ? 'This table could not load its data.' : '\u2014'; return; }
  const years = String(rows[0].years || '').split(' ').filter(Boolean);
  const table = document.createElement('table');
  table.className = 'nlo-table';
  const head = table.createTHead().insertRow();
  const corner = document.createElement('th'); corner.scope = 'col'; corner.textContent = ''; head.appendChild(corner);
  years.forEach((y) => { const th = document.createElement('th'); th.scope = 'col'; th.textContent = y; head.appendChild(th); });
  const body = table.createTBody();
  rows.forEach((r) => {
    const tr = body.insertRow();
    if (r.id === 'adjustments') tr.className = 'nlo-table-total';
    const th = document.createElement('th'); th.scope = 'row'; th.textContent = r.name; tr.appendChild(th);
    years.forEach((y) => {
      const td = tr.insertCell(), v = r['y' + y];
      td.dataset.source = source; td.dataset.field = 'y' + y; td.dataset.where = 'id=' + encodeURIComponent(r.id);
      td.textContent = v == null ? '\u2014' : (FMT[r.fmt] || FMT.usd)(v);
    });
  });
  el.appendChild(table);
});

dash.draw('goals', (el) => {
  const m = dash.data('goals');
  if (m.status !== 'loading') el.classList.remove('dash-skeleton');
  const rows = m.status === 'ok' && Array.isArray(m.data) ? m.data : [];
  el.replaceChildren();
  if (!rows.length) { el.textContent = m.status === 'error' ? 'The goals could not load their data.' : '\u2014'; return; }
  const first = !played.has(el) && el.clientWidth > 0;
  if (el.clientWidth > 0) played.add(el);
  rows.forEach((g) => {
    const where = 'id=' + g.id;
    const show = (v) => (v == null ? '\u2014' : (g.unit === '%' ? v.toFixed(1) + '%' : v.toFixed(1)));
    const tile = document.createElement('div');
    tile.className = 'nlo-goal';
    tile.id = 'goal-' + g.id;
    const name = document.createElement('span');
    name.className = 'nlo-goal-name';
    name.textContent = g.name;
    const value = document.createElement('span');
    value.className = 'nlo-goal-value';
    value.dataset.source = 'goals'; value.dataset.field = 'value'; value.dataset.where = where;
    value.textContent = show(g.value);
    const line = document.createElement('span');
    line.className = 'nlo-goal-line';
    const pill = document.createElement('span');
    pill.className = 'nlo-delta' + (g.met === 1 ? ' nlo-good' : g.met === 0 ? ' nlo-bad' : '');
    pill.textContent = g.met == null ? '\u2014' : g.met === 1 ? 'On goal' : Math.abs(g.gap).toFixed(1) + (g.unit === '%' ? ' pts ' : ' ') + (g.gap > 0 ? 'over' : 'under');
    line.append(pill, document.createTextNode(' Goal ' + (g.better === 'lower' ? 'at most ' : '') + g.goal + g.unit));
    const track = document.createElement('span');
    track.className = 'nlo-goal-track';
    const scale = Math.max(g.value || 0, g.goal) * 1.25 || 1;
    const fill = document.createElement('span');
    fill.className = 'nlo-goal-fill' + (g.met === 1 ? ' nlo-met' : '') + (first ? ' nlo-widen' : '');
    fill.style.width = Math.max(1, (g.value || 0) / scale * 100) + '%';
    const mark = document.createElement('span');
    mark.className = 'nlo-goal-mark';
    mark.style.left = g.goal / scale * 100 + '%';
    track.append(fill, mark);
    const basis = document.createElement('span');
    basis.className = 'nlo-goal-basis';
    basis.dataset.source = 'goals'; basis.dataset.field = 'basis'; basis.dataset.where = where;
    basis.textContent = g.basis;
    tile.append(name, value, line, track, basis);
    el.appendChild(tile);
  });
});

dash.draw('attention', (el) => {
  const parts = ['attention', 'attentionAr'].map((id) => ({ id, d: dash.data(id) }));
  if (parts[0].d.status !== 'loading') el.classList.remove('dash-skeleton');
  el.replaceChildren();
  const items = [];
  parts.forEach(({ id, d }) => { if (d.status === 'ok' && Array.isArray(d.data)) d.data.forEach((r) => items.push({ source: id, r })); });
  if (parts[0].d.status !== 'ok') { el.textContent = parts[0].d.status === 'error' ? 'This list could not load its data.' : '\u2014'; return; }
  if (!items.length) {
    const ok = document.createElement('p');
    ok.className = 'nlo-attn-ok';
    ok.textContent = 'Every goal measured here is being met.';
    el.appendChild(ok);
    return;
  }
  items.sort((a, b) => (a.r.tone === 'bad' ? 0 : 1) - (b.r.tone === 'bad' ? 0 : 1));
  items.forEach(({ source, r }) => {
    const where = 'id=' + r.id;
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'nlo-attn-item' + (r.tone === 'bad' ? ' nlo-tone-bad' : '');
    item.dataset.openTab = r.tab;
    const title = document.createElement('span');
    title.className = 'nlo-attn-title';
    title.dataset.source = source; title.dataset.field = 'title'; title.dataset.where = where;
    title.textContent = r.title;
    const detail = document.createElement('span');
    detail.className = 'nlo-attn-detail';
    detail.dataset.source = source; detail.dataset.field = 'detail'; detail.dataset.where = where;
    detail.textContent = r.detail;
    item.append(title, detail);
    el.appendChild(item);
  });
});

dash.draw('picker', (el) => {
  const d = dash.data('period');
  const all = d.status === 'ok' && Array.isArray(d.data) ? d.data : [];
  if (!all.length) return;
  const p = dash.params() || {}, byYear = p.view === 'year';
  const compared = all.filter((r) => all.some((x) => x.year === r.year - 1 && x.mi === r.mi));
  const rows = compared.length ? compared : all;
  const options = (byYear ? Array.from(new Set(rows.map((r) => r.year))).map((y) => ({ value: String(y), text: String(y) }))
    : rows.map((r) => ({ value: r.key, text: r.monthName + ' ' + r.year }))).reverse();
  const list = (byYear ? 'y:' : 'm:') + options.map((o) => o.value).join(',');
  if (el.dataset.list !== list) {
    el.replaceChildren();
    options.forEach((o) => {
      const option = document.createElement('option');
      option.value = o.value;
      option.textContent = o.text;
      el.appendChild(option);
    });
    el.dataset.list = list;
  }
  const picked = String(byYear ? p.year : p.month);
  if (document.activeElement !== el) el.value = options.some((o) => o.value === picked) ? picked : options[0].value;
});

const trendYears = () => {
  const d = dash.data('trendMonths');
  const rows = d.status === 'ok' && Array.isArray(d.data) ? d.data : [];
  const years = Array.from(new Set(rows.map((r) => r.year))).sort().slice(-4);
  const colorOf = (i) => (i === years.length - 1 ? V('blue') : i === years.length - 2 ? V('teal') : 'color-mix(in srgb, var(--color-fg-muted) 45%, transparent)');
  return { status: d.status, rows, years, colorOf };
};
dash.draw('trend-legend', (el) => {
  const { years, colorOf } = trendYears();
  el.replaceChildren();
  years.forEach((year, i) => {
    const item = document.createElement('li');
    item.className = 'nlo-legend-item';
    const swatch = document.createElement('i');
    swatch.className = 'nlo-sw';
    swatch.style.background = colorOf(i);
    item.append(swatch, document.createTextNode(String(year)));
    el.appendChild(item);
  });
});
dash.draw('chart-trend', (el) => {
  const { status, rows, years, colorOf } = trendYears();
  if (status !== 'loading') el.classList.remove('dash-skeleton');
  if (!rows.length) { el.replaceChildren(); el.textContent = status === 'error' ? 'This chart could not load its data.' : '\u2014'; return; }
  const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const wide = SHORT.map((month, mi) => {
    const row = { label: month, month, partial: 0 };
    years.forEach((year) => { const hit = rows.find((r) => r.year === year && r.mi === mi); row['y' + year] = hit ? hit.value : null; });
    return row;
  });
  const fmt = rows[0].fmt, kind = rows[0].kind;
  drawChart(el, {
    rows: wide, type: 'lines', zero: kind === 'sum' ? undefined : false, label: rows[0].name + ' by month, one line for each year',
    series: years.map((year, i) => ({ key: 'y' + year, name: String(year), color: colorOf(i), width: i === years.length - 1 ? 3 : 2, area: i === years.length - 1 })),
    fmtTick: fmt === 'usd' ? usdShort : fmt === 'pct' ? FMT.pct0 : FMT.int,
    fmtValue: fmt === 'usd' ? FMT.usdFull : fmt === 'pct' ? FMT.pct : FMT.int
  });
});

const NLO_TABS = ['goals', 'trends', 'money', 'growth', 'patients', 'schedule', 'profit'];
const NLO_VIEWS = ['month', 'quarter', 'year', '12m'];
function nloSync() {
  const p = dash.params() || {};
  const tab = NLO_TABS.includes(p.tab) ? p.tab : 'goals', view = NLO_VIEWS.includes(p.view) ? p.view : 'year';
  document.querySelectorAll('.nlo [data-panel]').forEach((panel) => { panel.hidden = panel.dataset.panel !== tab; });
  document.querySelectorAll('.nlo .nlo-tab').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.tab === tab)); });
  document.querySelectorAll('.nlo .nlo-seg-btn').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.view === view)); });
  document.querySelectorAll('.nlo .nlo-monthpick').forEach((m) => { m.hidden = view !== 'month' && view !== 'year'; });
}
function nloOpen(tab, goto) {
  if (!NLO_TABS.includes(tab)) return;
  document.querySelectorAll('.nlo [data-panel]').forEach((panel) => { panel.hidden = panel.dataset.panel !== tab; });
  dash.setParams({ tab });
  nloSync();
  const target = goto ? document.getElementById(goto) : null;
  if (!target) return;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  requestAnimationFrame(() => target.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' }));
}
document.querySelectorAll('.nlo').forEach((root) => {
  root.addEventListener('click', (event) => {
    const seg = event.target.closest('.nlo-seg-btn');
    if (seg) { dash.setParams({ view: seg.dataset.view }); nloSync(); return; }
    const step = event.target.closest('.nlo-step');
    if (step) {
      const select = root.querySelector('#month-select');
      if (!select || !select.options.length) return;
      const at = Math.max(0, Math.min(select.options.length - 1, select.selectedIndex - Number(step.dataset.step)));
      select.selectedIndex = at;
      dash.setParams((dash.params() || {}).view === 'year' ? { year: select.options[at].value } : { view: 'month', month: select.options[at].value });
      nloSync();
      return;
    }
    const tab = event.target.closest('.nlo-tab');
    if (tab) { nloOpen(tab.dataset.tab); return; }
    const opener = event.target.closest('[data-open-tab]');
    if (opener) nloOpen(opener.dataset.openTab, opener.dataset.goto || 'sections');
  });
  root.addEventListener('change', (event) => {
    const select = event.target.closest('.nlo-month-select');
    if (!select || !select.value) return;
    if (select.classList.contains('nlo-measure')) { dash.setParams({ measure: select.value }); return; }
    dash.setParams((dash.params() || {}).view === 'year' ? { year: select.value } : { view: 'month', month: select.value });
    nloSync();
  });
});
dash.onData(() => {
  nloSync();
  const p = firstRow('profit').row;
  document.querySelectorAll('.nlo-clearing').forEach((n) => { n.hidden = !(p && p.byMonth !== 1 && Math.abs(p.payrollClearing) >= 1); });
  document.querySelectorAll('.nlo-month-note').forEach((n) => { n.hidden = !(p && p.byMonth === 1); });
  document.querySelectorAll('.nlo-prev-part').forEach((n) => { n.hidden = !(p && p.prevScope); });
  document.querySelectorAll('.nlo-own-part').forEach((n) => { n.hidden = !(p && p.ownPayWaiting > 0); });
  document.querySelectorAll('.nlo [data-show-if]').forEach((n) => {
    const d = dash.data(n.dataset.showIf);
    n.hidden = !(d.status === 'ok' && Array.isArray(d.data) && d.data.length > 0);
  });
});
