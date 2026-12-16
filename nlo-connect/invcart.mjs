// NLO Connect: NLO Inventory's cart, order email and "It's ordered", done the way the Inventory app's own buttons do them.
// Ported from nlo-inventory-src (5.2.3): units.js (what a supply is bought in, its price), ops.js (cartAdd, cartSetQty,
// cartRemove, placeOrder, voidOrder, the OK rules, the trail), cart.js (orderText: the email the app's Email button writes),
// who.js (signName), marislist.js (mlOrderSay) and backend.js (clean: what the database takes). test/run.mjs runs the app's own
// code beside this and checks they give the same lines, orders and email.
// Dr. A is the owner: like his own adds in the app, Claude's carry his OK, and he places any line (ops.js placeOrder).

/* ---------- small helpers (core.js) ---------- */
export function listOf(v) { if (!v) return []; if (Array.isArray(v)) return v.filter(x => x != null); if (typeof v === 'object') return Object.keys(v).map(k => v[k]).filter(x => x != null); return []; }
export function round2(v) { const n = parseFloat(v); return isFinite(n) ? Math.round(n * 100) / 100 : null; }
export function uid() { return Date.now().toString(36) + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 6); }
export function money(n) { const v = Number(n) || 0, a = Math.abs(v); return (v < 0 ? '−$' : '$') + a.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
export function firstName(n) { return String(n || '').replace(/^dr\.?\s+/i, '').split(/\s+/)[0] || ''; }
function qtyFmt(n) { const v = Number(n) || 0; return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100); }
const UNIT_PLURALS = { box: 'boxes', case: 'cases', pack: 'packs', pkg: 'pkgs', bag: 'bags', bottle: 'bottles', roll: 'rolls', set: 'sets', tube: 'tubes', jug: 'jugs', kit: 'kits', each: 'each', ea: 'ea', carton: 'cartons', canister: 'canisters', container: 'containers', syringe: 'syringes', pouch: 'pouches', sleeve: 'sleeves', sheet: 'sheets', bracket: 'brackets', wire: 'wires', strip: 'strips', disc: 'discs', cartridge: 'cartridges', tip: 'tips', unit: 'units', gallon: 'gallons', bundle: 'bundles', pair: 'pairs', spool: 'spools', vial: 'vials', can: 'cans', cup: 'cups', jar: 'jars', pad: 'pads', piece: 'pieces', pc: 'pcs', dozen: 'dozen' };
function unitWord(u, n) { u = String(u || 'ea').trim(); const low = u.toLowerCase(); if (Number(n) === 1) return u; if (UNIT_PLURALS[low]) return UNIT_PLURALS[low]; if (/s$/i.test(u)) return u; return u + 's'; }
export function qtyUnit(n, u) { return qtyFmt(n) + ' ' + unitWord(u, n); }
/* what the database takes: no undefined, no NaN, no nulls kept, no list inside a list (backend.js clean) */
export function clean(v) {
  if (v === undefined) return null;
  const tidy = x => {
    if (x == null) return null;
    if (Array.isArray(x)) return x.filter(y => y != null).map(y => Array.isArray(y) ? Object.assign({}, y.map(tidy)) : tidy(y));
    if (typeof x === 'object') { const o = {}; Object.keys(x).forEach(k => { const c = tidy(x[k]); if (c != null) o[k] = c; }); return o; }
    if (typeof x === 'number' && !isFinite(x)) return null;
    return x;
  };
  return tidy(JSON.parse(JSON.stringify(v)));
}

/* ---------- units and prices (units.js) ---------- */
export function countUnit(item) { return String((item && item.unit) || 'ea').trim() || 'ea'; }
export function perBuy(item) { const n = Number(item && item.perBuy); return item && item.buyUnit && n > 1 ? n : 1; }
export function buyUnit(item) { return perBuy(item) > 1 ? String(item.buyUnit).trim() : countUnit(item); }
export function vendorFromSrc(src) {
  if (!src) return null; src = String(src);
  const m = [['americanortho', 'American Orthodontics'], ['sunsurgical', 'SunSurgical'], ['patterson', 'Patterson Dental'], ['reliance', 'Reliance Orthodontics'], ['ormco', 'Ormco'],
    ['henryschein', 'Henry Schein'], ['komet', 'Komet USA'], ['zendura', 'ZenduraDental'], ['amazon', 'Amazon Business']];
  for (const [k, v] of m) if (src.includes(k)) return v;
  return null;
}
export function allSources(item) {
  if (!item) return [];
  if (item.sources) { const arr = listOf(item.sources).filter(Boolean); if (arr.length) return arr; }
  if (item.src || item.price != null || item.sku) return [{ vendor: vendorFromSrc(item.src), sku: item.sku || '', price: item.price != null ? item.price : null, src: item.src || null }];
  return [];
}
const VENDOR_STOP_WORDS = { the: 1, inc: 1, llc: 1, co: 1, corp: 1, company: 1, usa: 1, dental: 1, ortho: 1, orthodontic: 1, orthodontics: 1, supply: 1, supplies: 1, products: 1, lab: 1, labs: 1 };
export function vendorNamesSimilar(a, b) {
  const an = String(a || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const bn = String(b || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!an || !bn) return false;
  if (an === bn || an.indexOf(bn) !== -1 || bn.indexOf(an) !== -1) return true;
  if (an.replace(/ /g, '') === bn.replace(/ /g, '')) return true;
  const aw = an.split(' '), bw = bn.split(' ');
  const awSig = aw.filter(w => w.length > 2 && !VENDOR_STOP_WORDS[w]), bwSig = bw.filter(w => w.length > 2 && !VENDOR_STOP_WORDS[w]);
  if (awSig.some(w => bwSig.indexOf(w) !== -1)) return true;
  const ai = aw.map(w => w.charAt(0)).join(''), bi = bw.map(w => w.charAt(0)).join('');
  const aCompact = an.replace(/ /g, ''), bCompact = bn.replace(/ /g, '');
  if (aCompact.length >= 2 && aCompact.length <= 4 && (aCompact === bi || bi.indexOf(aCompact) === 0)) return true;
  if (bCompact.length >= 2 && bCompact.length <= 4 && (bCompact === ai || ai.indexOf(bCompact) === 0)) return true;
  return false;
}
export function sourceFor(item, vendor) {
  const all = allSources(item); if (!vendor) return all[0] || null;
  return all.find(s => s.vendor === vendor) || all.find(s => vendorNamesSimilar(s.vendor, vendor)) || all[0] || null;
}
function countPrice(src) { const p = parseFloat(src && src.price); return isFinite(p) && p > 0 ? p : null; }
export function buyPriceOf(item, src) { const p = countPrice(src || allSources(item)[0]); return p == null ? null : round2(p * perBuy(item)); }
export function linePer(line) { const n = Number(line && line.per); return n > 1 ? n : 1; }

/* ---------- the cart and Dr. A's OK (ops.js) ---------- */
export function trailAdd(list, t, s, extra) { const out = listOf(list).slice(); out.push(Object.assign({ t }, s, extra || {})); return out.slice(-40); }
export function withLineId(c) { if (c && !c.lineId) c.lineId = 'c-' + (c.itemId || '') + '-' + (c.addedAt || ''); return c; }
export function lineCount(c) { return Math.round((Number(c && c.qty) || 0) * linePer(c) * 1000) / 1000; }
export function okOf(c, ok) {
  const o = c && c.lineId ? (ok || {})[c.lineId] : null;
  return o && o.it === (c.itemId || '') && lineCount(c) <= (Number(o.n) || 0) && (o.v == null || o.v === (c.vendor || ''))
    && (o.p == null || round2(Number(c.price) || 0) <= Number(o.p)) ? o : null;
}
function okSeen(c) { return { lineId: c.lineId, n: lineCount(c), it: c.itemId || '', v: c.vendor || '', p: round2(Number(c.price) || 0) }; }
export function okStamp(c, s) { const x = okSeen(c); return { by: s.by, byId: s.byId || '', at: s.at, n: x.n, it: x.it, v: x.v, p: x.p }; }
export function cartLineFor(item, qty, s, opt) {
  opt = opt || {};
  const src = opt.source || sourceFor(item, opt.vendor), per = perBuy(item);
  const price = opt.price != null ? round2(opt.price) : (src ? buyPriceOf(item, src) : null);
  const line = { lineId: 'c-' + uid(), itemId: item.id, name: item.name || 'Unnamed supply', sku: (src && src.sku) || item.sku || '', vendor: (src && src.vendor) || opt.vendor || '', price: price || 0, unit: buyUnit(item), qty,
    addedBy: s.by, addedById: s.byId || null, addedAt: s.at };
  if (per > 1) { line.per = per; line.countUnit = countUnit(item); }
  if (opt.note || item.note && opt.keepNote) line.note = opt.note || item.note;
  return line;
}
/* cartAdd, as Dr. A (his OK goes on with it): one line per supply; more of a supply already in the cart goes onto its line */
export function cartAddTo(list, ok, item, qty, s, opt) {
  qty = Number(qty) || 1; let added = null;
  const ex = list.find(c => c && c.itemId === item.id);
  if (ex) {
    const conv = linePer(ex) !== perBuy(item) ? perBuy(item) / linePer(ex) : 1, more = round2(qty * conv);
    ex.qty = round2((Number(ex.qty) || 0) + more); ex.trail = trailAdd(ex.trail, 'more', s, conv !== 1 ? { qty: more, as: qtyUnit(qty, buyUnit(item)) } : { qty }); added = ex;
  } else { added = cartLineFor(item, qty, s, opt); list.push(added); }
  ok[added.lineId] = okStamp(added, s);
  return added;
}
/* cartSetQty, as Dr. A */
export function cartSetQtyIn(list, ok, itemId, qty, s) {
  const c = list.find(x => x && x.itemId === itemId); if (!c) return null;
  const was = Number(c.qty) || 0; if (was === qty) return c;
  c.qty = qty; c.trail = trailAdd(c.trail, 'qty', s, { from: was, to: qty }); ok[c.lineId] = okStamp(c, s);
  return c;
}
/* the activity log entry a line taken out of the cart leaves (cartRemove) */
export function removedLogEntry(gone, s) {
  return { id: uid(), date: s.at, by: s.by, byId: s.byId || null, type: 'cart', action: 'removed', itemId: gone.itemId, itemName: gone.name, qty: gone.qty, unit: gone.unit, vendor: gone.vendor || '',
    note: 'Taken out of the cart (added by ' + (gone.addedBy || 'someone') + (gone.addedAt ? ', ' + fmtWhen(gone.addedAt) : '') + ')' };
}
function fmtWhen(iso) { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }

/* ---------- orders (ops.js) ---------- */
export function orderLineFromCart(c, ok) {
  const l = { itemId: c.itemId || '', name: c.name || '', sku: c.sku || '', qty: Number(c.qty) || 0, price: Number(c.price) || 0, unit: c.unit || 'ea' };
  if (linePer(c) > 1) { l.per = linePer(c); l.countUnit = c.countUnit || 'ea'; }
  l.lineTotal = round2(l.qty * l.price);
  ['addedBy', 'addedById', 'addedAt', 'note', 'cat'].forEach(k => { if (c[k] != null && c[k] !== '') l[k] = c[k]; });
  const tr = listOf(c.trail); if (tr.length) l.trail = tr;
  if (ok) l.ok = { by: ok.by || '', byId: ok.byId || '', at: ok.at || '' };
  return l;
}
/* placeOrder, as Dr. A: snap is the lines as he saw them in the email ({ lineId, qty } with the line's details now). The lines
   leave the cart and become one open order; more of a line added meanwhile stays in the cart as a line of its own.
   → { lines (the cart after), order } or null when none of those lines is in the cart any more */
export function placeIn(list, ok, vendor, snap, info, s, today) {
  const want = {}, out = []; let found = 0;
  snap.forEach(x => { want[x.lineId] = x; });
  list.forEach(c => {
    const x = c && want[c.lineId]; if (!x) { out.push(c); return; }
    found++;
    const rest = linePer(c) === linePer(x) ? round2((Number(c.qty) || 0) - (Number(x.qty) || 0)) : 0;
    if (rest > 0) out.push(Object.assign({}, c, { lineId: 'c-' + uid(), qty: rest }));
  });
  if (!found) return null;
  const order = { id: 'order-' + uid(), vendor: vendor || '', items: snap.map(x => { const l = Object.assign({}, x); delete l.okd; return orderLineFromCart(l, x.okd || okStamp(l, s)); }), status: 'open', dateOrdered: today, orderedAt: s.at, orderedBy: s.by, orderedById: s.byId || null,
    method: info.method || 'other', trail: trailAdd([], 'ordered', s, { how: info.method || 'other' }) };
  if (info.orderNumber) order.orderNumber = String(info.orderNumber).trim();
  if (info.expected) order.expectedDelivery = info.expected;
  if (info.note) order.note = String(info.note).trim();
  const live = new Set(out.map(c => c.lineId)); Object.keys(ok).forEach(k => { if (!live.has(k)) delete ok[k]; });
  return { lines: out, order };
}

/* ---------- the email the app's Email button writes (cart.js orderText / placeLinks) ---------- */
export const OFFICE = { name: 'Next Level Orthodontics', address: '320 NW 76th Drive, Gainesville, FL 32607', phone: '(352) 332-7466' };
/* Dr. A signs as the doctor: his roster name with "Dr." in front (who.js signName) */
export function signName(ownerName) { const n = String(ownerName || '').trim().replace(/^dr\.?\s+/i, ''); return n.split(/\s+/).length > 1 ? 'Dr. ' + n : 'Dr. A'; }
export function vendorByName(vendors, n) { if (!n) return null; return vendors.find(v => v.name === n) || vendors.find(v => vendorNamesSimilar(v.name, n)) || null; }
export function mlOrderSay(mlInfo, vn) {
  const vs = listOf(mlInfo && Array.isArray(mlInfo.vendors) ? mlInfo.vendors : null).filter(v => v && v.id); if (!vn || !vs.length) return '';
  const n = String(vn), mv = vs.find(v => v.cat !== 'services' && [v.name].concat(listOf(v.aka)).some(a => a && (a.toLowerCase() === n.toLowerCase() || vendorNamesSimilar(a, n))));
  return mv && mv.say ? 'We’re Mari’s List members — please apply our Mari’s List pricing.' : '';
}
export function orderEmail(v, vn, lines, ownerName, mlSay) {
  v = v || {};
  const body = 'Hello' + (v.rep ? ' ' + firstName(v.rep) : '') + ',\n\nPlease send the following to ' + OFFICE.name + (v.acct ? ' (account ' + v.acct + ')' : '') + ':\n\n' +
    lines.map(c => '• ' + qtyUnit(c.qty, c.unit) + ' — ' + c.name + (c.sku ? ' (#' + c.sku + ')' : '') + (c.price ? ' @ ' + money(c.price) : '')).join('\n') +
    (mlSay ? '\n\n' + mlSay : '') +
    '\n\nShip to: ' + OFFICE.address + '\nPhone: ' + OFFICE.phone + '\n\nPlease confirm the order and expected delivery. Thank you!\n' + signName(ownerName) + ', ' + OFFICE.name;
  return { to: v.repEmail || v.email || '', subject: 'Order — ' + OFFICE.name + (v.acct ? ' (acct ' + v.acct + ')' : ''), body };
}

/* ---------- the alert the "NLO Inventory Alerts" script emails Dr. A (ops.js alertOrderEvent) ---------- */
function alertStr(v, max) { v = v == null ? '' : String(v); return v.length > max ? v.slice(0, max - 1) + '…' : v; }
function alertNum(v) { const n = Number(v); return isFinite(n) ? Math.round(n * 100) / 100 : 0; }
function alertLines(list) {
  return listOf(list).filter(Boolean).slice(0, 60).map(l => {
    const o = { n: alertStr(l.name || l.itemName || l.itemId || 'Item', 80), q: alertNum(l.qty) };
    if (l.unit) o.u = alertStr(l.unit, 16);
    const hasLine = l.lineTotal != null && l.lineTotal !== '' && isFinite(Number(l.lineTotal));
    const p = alertNum(hasLine ? l.lineTotal : (Number(l.price) || 0) * (Number(l.qty) || 0)); if (p) o.p = p;
    if (l.vendor) o.v = alertStr(l.vendor, 60);
    return o;
  });
}
export function orderedAlert(o, at) {
  const lines = alertLines(o.items), total = lines.reduce((a, l) => a + (l.p || 0), 0);
  const e = { t: 'ordered', at, id: alertStr(o.id, 64), vendor: alertStr(o.vendor || '', 80), by: alertStr(o.orderedBy || '', 40), lines, total: alertNum(Math.max(0, total)) };
  if (o.note) e.note = alertStr(o.note, 160);
  if (o.dateOrdered) e.ordered = alertStr(o.dateOrdered, 24);
  if (o.method) e.how = alertStr(o.method, 20);
  return e;
}

/* ---------- receiving (ops.js receiveOrder, receiveBooks, rememberPrice, planReopen; receive.js receivePlaceholderPrice and the
   Receive dialog's numbers; units.js lineStockDelta; money.js orderItemCost). A short line keeps the rest on order (a backorder),
   stock goes up by what came, the dollars go in the activity log (the budget is read from it), and what was paid is remembered
   on the supply for that vendor. ctx: { log (every activity-log entry), itemById(id), today (YYYY-MM-DD in the office) } ---------- */
export function logEntryOf(fields, s) { return Object.assign({ id: uid(), date: s.at, by: s.by, byId: s.byId || null }, fields); }
export function lineStockDelta(line, qty) { return (qty == null ? Number(line && line.qty) || 0 : Number(qty) || 0) * linePer(line); }
export function orderItemCost(oi) {
  if (oi.lineTotal != null && isFinite(oi.lineTotal)) return Number(oi.lineTotal);
  return (Number(oi.price) || 0) * (Number(oi.slipQty) || Number(oi.qty) || 0);
}
/* the price hint the Receive dialog shows for a line: what was paid (line total + discount ÷ qty), else the order's price, else the supply's price from this vendor */
export function receivePlaceholderPrice(oi, order, item) {
  const q = Number(oi.qty) || 0;
  if (oi.lineTotal != null && q > 0 && Number(oi.lineTotal) > 0) return round2((Number(oi.lineTotal) + (Number(oi.discount) || 0)) / q);
  if (Number(oi.price) > 0) return round2(oi.price);
  if (!item) return null;
  const cp = countPrice(sourceFor(item, order.vendor));
  return cp == null ? null : round2(cp * linePer(oi));
}
export function receivedSoFar(log, orderId) { const m = {}; log.forEach(l => { if (l && l.type === 'receive' && l.orderId === orderId) m[l.itemId] = (m[l.itemId] || 0) + (Number(l.delta) || 0); }); return m; }
export function moneyBooked(log, orderId, type) { return log.reduce((a, l) => a + (l && l.type === type && l.orderId === orderId ? Number(l.amount) || 0 : 0), 0); }
export function rememberPrice(item, vendor, countPriceVal, sku, day) {
  const srcs = allSources(item).map(x => Object.assign({}, x));
  const ex = srcs.find(x => x && x.vendor === vendor) || srcs.find(x => x && x.vendor && vendorNamesSimilar(x.vendor, vendor));
  const p = Math.round(countPriceVal * 10000) / 10000;
  if (ex) { ex.price = p; ex.lastDate = day; if (sku && !ex.sku) ex.sku = sku; }
  else srcs.push({ vendor, sku: sku || '', price: p, src: '', lastDate: day });
  return srcs;
}
/* the Receive dialog's lines: what was typed for a line, else its grey hint (the ordered qty, the price hint, no discount) */
export function receiveLines(order, given, reason, itemById) {
  const zero = ['free', 'points', 'sample'].includes(reason);
  return listOf(order.items).map((l, k) => {
    const g = given[k] || {}, pp = receivePlaceholderPrice(l, order, itemById(l.itemId));
    const q = g.qty != null ? Number(g.qty) : Number(l.qty) || 0, p = g.price != null ? Number(g.price) : (pp != null ? pp : 0), d = Number(g.discount) || 0;
    return { qty: q, price: p, discount: d, lineTotal: zero ? 0 : round2(Math.max(0, q * p - d)), priceEntered: g.price != null, asCases: false };
  });
}
/* receiveOrder + receiveBooks, worked out (nothing written): → { patch (the order's, its trail step aside), stock { itemId: delta },
   log [entries], orders [a backorder], items(id, item now) → more for that supply } */
export function receivePlan(order, orderId, opts, s, ctx) {
  const count = opts.count !== false;
  const reason = opts.reason || null, zeroCost = reason === 'free' || reason === 'points' || reason === 'sample';
  const confirmed = count && Array.isArray(opts.lines) ? opts.lines : null;
  let items = listOf(order.items).map(oi => Object.assign({}, oi)); const backorder = [];
  if (confirmed) {
    items = items.map((oi, idx) => {
      const ln = confirmed[idx]; if (!ln) return oi;
      const q = Math.max(0, Number(ln.qty) || 0), pr = Math.max(0, Number(ln.price) || 0), d = Math.max(0, Number(ln.discount) || 0), ordered = Number(oi.qty) || 0;
      if (opts.makeBackorder !== false && q < ordered) {
        const b = { name: oi.name || '', qty: round2(ordered - q), price: pr || oi.price || 0, itemId: oi.itemId || '', sku: oi.sku || '', unit: oi.unit || 'ea' };
        if (linePer(oi) > 1) { b.per = linePer(oi); b.countUnit = oi.countUnit || 'ea'; }
        backorder.push(b);
      }
      const n = Object.assign({}, oi, { qty: q, price: pr, discount: d > 0 ? round2(d) : null, lineTotal: zeroCost ? 0 : round2(Math.max(0, q * pr - d)) });
      if (ordered !== q) n.orderedQty = oi.orderedQty != null ? oi.orderedQty : ordered;
      return n;
    });
  }
  const ship = opts.shipping != null && opts.shipping !== '' ? (parseFloat(opts.shipping) || 0) : (Number(order.shipping) || 0);
  const patch = { status: 'received', dateReceived: s.at, countUpdated: count, receivedBy: s.by, receivedById: s.byId || null, shipping: ship };
  if (confirmed) {
    Object.assign(patch, { items, discount: (Number(opts.discount) || 0) > 0 ? round2(Number(opts.discount)) : null, invoiceTaxes: (Number(opts.tax) || 0) > 0 ? round2(Number(opts.tax)) : null,
      invoiceShipping: ship > 0 ? round2(ship) : null, receiveMethod: opts.method || 'manual' });
    if (reason) patch.costBasis = reason;
  }
  if (opts.invoiceNumber) patch.invoiceNumber = opts.invoiceNumber;
  const out = { patch, stock: {}, log: [], orders: [], items: null, paid: {} };
  if (backorder.length) {
    out.orders.push({ id: 'order-' + uid(), vendor: order.vendor || '', items: backorder.map(b => Object.assign(b, { lineTotal: round2(b.qty * b.price) })), dateOrdered: order.dateOrdered || '', orderedAt: order.orderedAt || null,
      orderedBy: order.orderedBy || null, orderedById: order.orderedById || null, method: order.method || null, expectedDelivery: '', status: 'open',
      note: 'BACKORDERED — from order ' + (order.dateOrdered || ''), backorderOf: orderId, trail: trailAdd([], 'backorder', s, { from: orderId }) });
  }
  if (!count) return out;
  const already = receivedSoFar(ctx.log, orderId), onBooks = oi => (already[oi.itemId] || 0) > 0;
  const orderDisc = (confirmed && !zeroCost) ? Math.max(0, Number(opts.discount) || 0) : 0, share = {};
  if (orderDisc > 0) {
    const ls = items.map((oi, k) => [oi, k]).filter(([oi]) => oi.itemId && !onBooks(oi) && orderItemCost(oi) > 0), sum = ls.reduce((a, [oi]) => a + orderItemCost(oi), 0); let given = 0;
    ls.forEach(([oi, k], i) => { const sh = i === ls.length - 1 ? round2(Math.min(orderDisc, sum) - given) : round2(orderItemCost(oi) / sum * Math.min(orderDisc, sum)); given += sh; share[k] = sh; });
  }
  const paid = out.paid;
  items.forEach((oi, k) => {
    if (!oi.itemId || onBooks(oi)) return;
    const amt = zeroCost ? 0 : round2(Math.max(0, orderItemCost(oi) - (share[k] || 0)));
    const it = ctx.itemById(oi.itemId), delta = lineStockDelta(oi);
    const e = logEntryOf({ itemId: oi.itemId, itemName: (it && it.name) || oi.name || oi.itemId, delta, note: 'Order received: ' + (order.vendor || ''), type: 'receive', amount: zeroCost ? 0 : (amt > 0 ? amt : null), orderId }, s);
    if (linePer(oi) > 1) { e.unit = oi.countUnit || ''; e.bought = qtyUnit(oi.qty, oi.unit); }
    if (reason) e.amountReason = reason;
    out.log.push(e);
    if (delta && it) {
      out.stock[oi.itemId] = round2((out.stock[oi.itemId] || 0) + delta);
      const pr = Number(oi.price) || 0, list = paid[oi.itemId] || (paid[oi.itemId] = []);
      if (confirmed && !zeroCost && order.vendor && pr > 0) list.push([order.vendor, pr / linePer(oi), oi.sku]);
    }
  });
  const priorShip = moneyBooked(ctx.log, orderId, 'shipping'), priorTax = moneyBooked(ctx.log, orderId, 'tax'), tax = parseFloat(opts.tax);
  if (ship > 0 && priorShip <= 0) out.log.push(logEntryOf({ type: 'shipping', amount: round2(ship), note: 'Shipping: ' + (order.vendor || ''), orderId }, s));
  if (confirmed && isFinite(tax) && tax > 0 && priorTax <= 0) out.log.push(logEntryOf({ type: 'tax', amount: round2(tax), note: 'Sales tax: ' + (order.vendor || ''), orderId }, s));
  out.items = (id, it) => {
    const upd = { chk: s.at, chkBy: s.by };
    (paid[id] || []).forEach(([v, p, sku]) => { upd.sources = rememberPrice(Object.assign({}, it, upd.sources ? { sources: upd.sources } : {}), v, p, sku, ctx.today); });
    return upd;
  };
  return out;
}
/* undo a receive (ops.js planReopen/reopenOrder): the stock it added comes back out and the dollars it booked are reversed, worked
   out from the log entries tied to the order → { stock, log } */
export function reopenPlan(order, s, ctx) {
  const rec = {}, names = {}; let ship = 0, tax = 0;
  ctx.log.forEach(l => {
    if (!l || l.orderId !== order.id) return;
    if (l.type === 'receive') { const r = rec[l.itemId] || (rec[l.itemId] = { amt: 0, delta: 0, has: false }); if (l.amount != null && isFinite(l.amount)) { r.amt += Number(l.amount); r.has = true; } r.delta += Number(l.delta) || 0; names[l.itemId] = l.itemName; }
    else if (l.type === 'shipping') ship += Number(l.amount) || 0; else if (l.type === 'tax') tax += Number(l.amount) || 0;
  });
  ship = round2(ship); tax = round2(tax);
  const log = [], stock = {};
  Object.keys(rec).forEach(itemId => {
    const r = rec[itemId], delta = r.delta > 0 ? r.delta : 0, amt = round2(r.amt);
    if (!delta && !(r.has && amt)) return;
    const it = ctx.itemById(itemId);
    log.push(logEntryOf({ itemId, itemName: (it && it.name) || names[itemId] || itemId, delta: -delta, note: 'Order reopened (receive undone): ' + (order.vendor || ''), type: 'receive', amount: r.has && amt ? -amt : null, orderId: order.id }, s));
    if (it && delta) stock[itemId] = -delta;
  });
  if (ship > 0) log.push(logEntryOf({ type: 'shipping', amount: -ship, note: 'Order reopened (shipping undone): ' + (order.vendor || ''), orderId: order.id }, s));
  if (tax > 0) log.push(logEntryOf({ type: 'tax', amount: -tax, note: 'Order reopened (tax undone): ' + (order.vendor || ''), orderId: order.id }, s));
  return { stock, log };
}
/* the alert the "NLO Inventory Alerts" script emails Dr. A when an order is received or reopened (ops.js alertOrderEvent) */
export function orderEventAlert(t, o, at, byNow) {
  const lines = alertLines(o.items); let total = lines.reduce((a, l) => a + (l.p || 0), 0);
  if (t === 'received') total += (Number(o.invoiceTaxes) || 0) + (Number(o.shipping) || 0) - (Number(o.discount) || 0);
  const by = t === 'received' ? o.receivedBy : t === 'ordered' ? o.orderedBy : byNow;
  const e = { t, at, id: alertStr(o.id, 64), vendor: alertStr(o.vendor || '', 80), by: alertStr(by || '', 40), lines, total: alertNum(Math.max(0, total)) };
  if (o.note) e.note = alertStr(o.note, 160);
  if (o.dateOrdered) e.ordered = alertStr(o.dateOrdered, 24);
  if (o.method && t === 'ordered') e.how = alertStr(o.method, 20);
  if (t === 'received' && o.countUpdated === false) e.noCount = true;
  return e;
}
