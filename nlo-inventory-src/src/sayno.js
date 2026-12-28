/* =====================================================================
   No (and why), and questions on a cart line — 5.4.
   Amir, 27 Dec 2026: "there is no way for me to reject something someone
   put in the cart or ask follow up questions. I don't want to delete it
   because I want a record of it and that it was rejected and WHY".
   - No: Dr. A says no to a line and has to say why. The line comes out of
     the cart and the whole of it (what, how many, from whom, at what
     price, who asked for it and when, its note, its questions and answers)
     goes into his own activity-log record with his reason, in the same
     save — the log only ever grows and the database checks whose record
     an entry is in, so the record can't be changed or removed. Everyone
     sees it under the cart ("Dr. A said no"), whoever asked sees it on
     their Home for a week, and adding that supply again shows it. He can
     put a line back (it comes back OK'd; the record of the no stays).
   - Ask: he asks about a line; it waits (an OK it had comes off) and shows
     his question to everyone; anyone answers; he hears of the answer as he
     does of a changed line, and then OKs it, says no, or asks again. The
     questions and answers stay on the line (qa) and go with it: onto the
     order when it's placed, into the log when it's turned down or taken
     out.
   Nothing here needs new database rules: the lines are the cart's, the
   OKs are still his alone, and the record is his own log.
   ===================================================================== */
const QA_MAX = 30, SAY_MAX = 500, NO_DAYS = 30;
const NO_WHY = ['We have enough', 'Too expensive', 'Not needed right now', 'Find a cheaper one', 'Wrong item'];
const ASK_Q = ['How many do we have left?', 'What is it for?', 'When do we need it by?', 'Is there a cheaper one?'];
function sayText(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, SAY_MAX); }
function lineById(id) { return S.D.cart.find(c => c && c.lineId === id) || null; }
function lineQa(c) { return listOf(c && c.qa).filter(m => m && m.x); }
/* the question a line waits on: Dr. A's, not answered yet (and not OK'd since — his OK means he doesn't need the answer) */
function lineAsk(c) { const q = lineQa(c), last = q[q.length - 1]; return last && last.t === 'q' && !okOf(c) ? last : null; }
/* answered and not OK'd since: it's with Dr. A again */
function lineAnswered(c) { const q = lineQa(c), last = q[q.length - 1]; return last && last.t === 'a' && !okOf(c) ? last : null; }

/* ---------- the steps ---------- */
async function cartAsk(lineId, text) {
  if (!isOwnerAccount()) throw errCode('permission', 'Only Dr. A asks about a cart line.');
  text = sayText(text); if (!text) throw new Error('Type your question.');
  const s = stamp(); let line = null;
  await B.cart((list, ok) => {
    const c = list.find(x => x && x.lineId === lineId); line = null; if (!c) return undefined;
    c.qa = lineQa(c).concat([{ t: 'q', by: s.by, byId: s.byId || '', at: s.at, x: text }]).slice(-QA_MAX);
    delete ok[c.lineId];   /* (a line he asks about waits for his OK until he's heard back) */
    line = c; return list;
  });
  if (!line) throw new Error('That line isn’t in the cart any more.');
  return line;
}
async function cartAnswer(lineId, text) {
  text = sayText(text); if (!text) throw new Error('Type your answer.');
  const s = stamp(); let line = null;
  await B.cart(list => {
    const c = list.find(x => x && x.lineId === lineId); line = null; if (!c) return undefined;
    c.qa = lineQa(c).concat([{ t: 'a', by: s.by, byId: s.byId || '', at: s.at, x: text }]).slice(-QA_MAX);
    line = c; return list;
  });
  if (!line) throw new Error('That line isn’t in the cart any more.');
  /* Dr. A hears of it as he does of a changed line (the alert script's words: "… changed a line in the cart … needs your OK") */
  if (!isOwnerAccount()) B.alert([{ t: 'cart', at: Date.now(), by: s.by, note: 'changed', lines: alertLines([Object.assign({}, line, { name: alertStr(line.name, 30) + ' — answered: “' + alertStr(text, 34) + '”' })]), inCart: S.D.cart.length }]);
  return line;
}
/* no, with the reason: out of the cart and into his log record in one save */
async function cartSayNo(lineId, why) {
  if (!isOwnerAccount()) throw errCode('permission', 'Only Dr. A says no to a cart line.');
  why = sayText(why); if (!why) throw new Error('Say why — it’s kept with the line.');
  const s = stamp(); let gone = null, entry = null;
  await B.cart((list, ok, also) => {
    const i = list.findIndex(x => x && x.lineId === lineId); gone = null; entry = null; if (i < 0) return undefined;
    gone = list.splice(i, 1)[0];
    entry = logEntry({ type: 'cart', action: 'rejected', lineId: gone.lineId, itemId: gone.itemId || '', itemName: gone.name || '', sku: gone.sku || '', qty: Number(gone.qty) || 0, unit: gone.unit || 'ea', vendor: gone.vendor || '',
      price: Number(gone.price) || 0, note: why, askedBy: gone.addedBy || '', askedById: gone.addedById || '', askedAt: gone.addedAt || '', line: gone }, s);
    also.log = [entry];
    return list;
  });
  if (!gone) throw new Error('That line isn’t in the cart any more.');
  return entry;
}
/* he changed his mind: the line goes back as it was (OK'd, since it's his doing); the record of the no stays */
async function cartPutBack(entryId) {
  if (!isOwnerAccount()) throw errCode('permission', 'Only Dr. A puts a line back.');
  const e = saidNo().find(x => x.id === entryId);
  if (!e || !e.line) throw new Error('That one can’t be put back from here. Add it again from Supplies.');
  if (noBackMap()[e.id]) throw new Error('It was already put back.');
  const s = stamp(); let line = null, there = null;
  await B.cart((list, ok, also) => {
    line = null; there = list.find(c => c && e.line.itemId && c.itemId === e.line.itemId) || null;
    if (there) return undefined;
    line = Object.assign({}, e.line, { lineId: 'c-' + uid() }); line.trail = trailAdd(line.trail, 'back', s);
    list.push(line); ok[line.lineId] = okStamp(line, s);
    also.log = [logEntry({ type: 'cart', action: 'restored', ref: e.id, lineId: line.lineId, itemId: line.itemId || '', itemName: line.name || '', qty: Number(line.qty) || 0, unit: line.unit || 'ea', vendor: line.vendor || '' }, s)];
    return list;
  });
  if (there) throw new Error('It’s in the cart again already (' + lineQtyLabel(there) + ', added by ' + (there.addedBy || 'someone') + ').');
  return line;
}

/* ---------- what was turned down ---------- */
/* newest first; only Dr. A's own entries count (the database checks whose log record an entry is in) */
function saidNo() { return S.D.log.filter(e => e && e.type === 'cart' && e.action === 'rejected' && (personById(e.byId) || {}).role === 'owner'); }
function noBackMap() { const m = {}; S.D.log.forEach(e => { if (e && e.type === 'cart' && e.action === 'restored' && e.ref) m[e.ref] = e; }); return m; }
function sameWho(id, w) { const p = id && personById(id); return !!(w && id && (id === w.id || (p && p.id === w.id))); }
/* the last no to a supply that still stands (not put back), within the days given */
function lastNo(itemId, days) {
  if (!itemId) return null; const back = noBackMap(), since = Date.now() - (days || 60) * 864e5;
  return saidNo().find(e => e.itemId === itemId && !back[e.id] && logTime(e) >= since) || null;
}

/* ---------- on the screens ---------- */
function qaHTML(list) {
  list = listOf(list).filter(m => m && m.x); if (!list.length) return '';
  return '<div class="qa">' + list.map(m => '<div class="qaMsg ' + (m.t === 'q' ? 'q' : 'a') + '">' + avatarHTML(m.by, 'xs', m.byId) + '<div class="b"><div class="w"><b>' + esc(stampName(m.by, m.byId) || 'Someone') + '</b> ' + (m.t === 'q' ? 'asked' : 'answered') + (m.at ? ' · ' + esc(fmtWhen(m.at)) : '') + '</div><div class="x">' + esc(m.x) + '</div></div></div>').join('') + '</div>';
}
/* what Dr. A can say about a line (beside his OK), and the Answer button for everyone else */
function sayBtnsHTML(c, small) {
  const L = ' data-line="' + esc(c.lineId) + '"';
  if (!isAdmin()) return lineAsk(c) ? '<button class="btn btn-act btn-sm" data-act="cartAnswer"' + L + '>' + ic('text', 14) + 'Answer</button>' : '';
  return small ? '<button class="linkBtn sayLink" data-act="cartAsk"' + L + '>Ask</button><button class="linkBtn sayLink no" data-act="cartNo"' + L + '>No</button>'
    : '<button class="btn btn-sec btn-sm" data-act="cartAsk"' + L + '>' + ic('ask', 14) + 'Ask</button><button class="btn btn-sec btn-sm sayNo" data-act="cartNo"' + L + '>' + ic('x', 14) + 'No</button>';
}
function noLineHTML(e, back) {
  const l = e.line || {}, it = itemById(e.itemId), q = { qty: e.qty, unit: e.unit, per: l.per, countUnit: l.countUnit };
  return '<div class="noLine">' + (it ? thumbHTML(it, 'md', true) : '<span class="thumb md">' + ic('bolt', 20) + '</span>') +
    '<div style="min-width:0"><div class="nm">' + (it ? '<a href="#" data-act="openItem" data-id="' + esc(it.id) + '" style="color:inherit;text-decoration:none">' + esc(e.itemName || it.name) + '</a>' : esc(e.itemName || 'A supply')) + (e.sku ? ' <small>#' + esc(e.sku) + '</small>' : '') + '</div>' +
    '<div class="meta">' + esc(lineQtyLabel(q, true)) + (e.vendor ? ' · ' + esc(e.vendor) : '') + (e.price ? ' · ' + money(e.price * e.qty) : '') + '</div>' +
    '<div class="stamps"><span class="stamp">' + avatarHTML(e.askedBy, 'xs', e.askedById) + '<span>Asked for by <b>' + esc(stampName(e.askedBy, e.askedById) || 'someone') + '</b>' + (e.askedAt ? ' · ' + esc(fmtWhen(e.askedAt)) : '') + '</span></span></div>' +
    (l.note ? '<div class="note">' + ic('text', 12) + ' ' + esc(l.note) + '</div>' : '') + qaHTML(l.qa) +
    '<div class="noWhy">' + avatarHTML(e.by, 'xs', e.byId) + '<div class="b"><div class="w"><b>' + esc(stampName(e.by, e.byId) || 'Dr. A') + '</b> said no · ' + esc(fmtWhen(e.date)) + '</div><div class="x">' + esc(e.note || 'No reason given.') + '</div></div></div>' +
    (back ? '<div class="okRow"><span class="stat ok">' + ic('undo', 12) + 'Put back in the cart · ' + esc(fmtWhen(back.date)) + '</span></div>'
      : isAdmin() && e.line ? '<div class="okRow"><button class="btn btn-sec btn-sm" data-act="noBack" data-id="' + esc(e.id) + '">' + ic('undo', 14) + 'Put it back in the cart</button></div>' : '') + '</div></div>';
}
/* under the cart: what Dr. A turned down — the last 30 days, or all of it */
function saidNoCardHTML() {
  const all = saidNo(); if (!all.length) return '';
  const u = S.ui.no || (S.ui.no = {}), back = noBackMap(), recent = all.filter(e => logTime(e) >= Date.now() - NO_DAYS * 864e5), list = u.all ? all.slice(0, 300) : recent;
  return '<div class="card noCard"><div class="cardHd"><span class="noIco">' + ic('x', 15) + '</span><h3>' + (isAdmin() ? 'You said no' : 'Dr. A said no') + '</h3><span class="sub">' + (u.all ? plural(all.length, 'line') + ', all kept' : 'the last ' + NO_DAYS + ' days') + '</span><span style="flex:1"></span>' +
    (all.length > recent.length ? '<button class="btn btn-ghost btn-sm" data-act="noAll">' + (u.all ? 'Just the last ' + NO_DAYS + ' days' : 'Show all ' + all.length) + '</button>' : '') + '</div>' +
    (list.length ? list.map(e => noLineHTML(e, back[e.id])).join('') : '<div class="cardBd"><div class="empty">Nothing in the last ' + NO_DAYS + ' days.</div></div>') + '</div>';
}
ACT.noAll = () => { const u = S.ui.no || (S.ui.no = {}); u.all = !u.all; renderView(true); };
ACT.noBack = t => withAdmin(() => act(async () => { await cartPutBack(t.dataset.id); }, 'Back in the cart, OK’d.'), '', 'put a line back');
/* on the cart, for everyone but Dr. A: his questions waiting for an answer */
function askBarHTML() {
  if (isAdmin()) return '';
  const n = S.D.cart.filter(lineAsk).length;
  return n ? '<div class="okBar ask">' + ic('ask', 16) + '<span class="grow"><b>Dr. A has a question</b> on ' + plural(n, 'line') + '. He OKs ' + (n === 1 ? 'it' : 'them') + ' once he hears back.</span></div>' : '';
}
/* Home, for everyone but Dr. A: his questions (answer from here), and what he turned down of theirs in the last week */
function saySayHomeHTML() {
  if (isAdmin()) return '';
  const w = whoNow(), asks = S.D.cart.filter(lineAsk), back = noBackMap();
  const nos = saidNo().filter(e => !back[e.id] && logTime(e) >= Date.now() - 7 * 864e5 && sameWho(e.askedById, w));
  let h = '';
  if (asks.length) h += '<div class="sayBox ask"><div class="hd">' + ic('ask', 16) + '<b>Dr. A has a question</b> on ' + plural(asks.length, 'cart line') + '</div>' +
    asks.slice(0, 4).map(c => '<div class="sayRow"><div class="grow"><div class="pt">' + esc(c.name) + ' <span class="muted">· ' + esc(lineQtyLabel(c)) + '</span></div><div class="x">“' + esc(lineAsk(c).x) + '”</div></div>' + sayBtnsHTML(c) + '</div>').join('') +
    (asks.length > 4 ? '<button class="linkBtn" data-act="nav" data-v="cart">and ' + (asks.length - 4) + ' more in the cart</button>' : '') + '</div>';
  if (nos.length) h += '<div class="sayBox no"><div class="hd">' + ic('x', 16) + '<b>Dr. A said no</b> to ' + (nos.length === 1 ? 'something' : nos.length + ' things') + ' you asked for</div>' +
    nos.slice(0, 4).map(e => '<div class="sayRow"><div class="grow"><div class="pt">' + esc(e.itemName || 'A supply') + ' <span class="muted">· ' + esc(qtyUnit(e.qty || 0, e.unit || 'ea')) + ' · ' + esc(fmtWhen(e.date)) + '</span></div><div class="x">“' + esc(e.note || '') + '”</div></div></div>').join('') +
    '<button class="linkBtn" data-act="nav" data-v="cart">' + (nos.length > 4 ? 'and ' + (nos.length - 4) + ' more — ' : '') + 'See it in the cart</button></div>';
  return h;
}
/* adding a supply he turned down not long ago says so first */
function addNoNoticeHTML(itemId) {
  const e = lastNo(itemId, 60); if (!e) return '';
  return '<div class="notice bad">' + (isAdmin() ? 'You' : 'Dr. A') + ' said no to this ' + esc(fmtAgo(e.date)) + ' (' + esc(qtyUnit(e.qty || 0, e.unit || 'ea')) + ', asked for by ' + esc(stampName(e.askedBy, e.askedById) || 'someone') + '): “' + esc(e.note || '') + '”' +
    (isAdmin() ? '' : ' If it’s needed after all, say why in the note.') + '</div>';
}

/* ---------- the dialogs ---------- */
function sayLineSub(c) { return esc(c.name) + ' · ' + esc(lineQtyLabel(c, true)) + (c.vendor ? ' from ' + esc(c.vendor) : '') + (c.price ? ' · ' + money(c.price * c.qty) : '') + ' · added by ' + esc(c.addedBy || '—') + (c.addedAt ? ', ' + esc(fmtWhen(c.addedAt)) : ''); }
function sayPicksHTML(list, to) { return '<div class="pickRow sayPicks">' + list.map(x => '<button type="button" class="pick sm" data-act="sayPick" data-to="' + to + '" data-x="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>'; }
ACT.sayPick = t => { const el = document.getElementById(t.dataset.to); if (!el) return; const had = el.value.trim(); el.value = had ? had.replace(/[.\s]+$/, '') + '. ' + t.dataset.x : t.dataset.x; el.focus(); };
function sayDialog(c, o) {
  openModal('<h3>' + esc(o.title) + '</h3><div class="lsub">' + sayLineSub(c) + '</div>' + (c.note ? '<div class="note sayNote">' + ic('text', 12) + ' ' + esc(c.note) + '</div>' : '') + qaHTML(c.qa) +
    field(o.label, '<textarea id="sayX" rows="3" maxlength="' + SAY_MAX + '" placeholder="' + esc(o.placeholder || '') + '"></textarea>', o.hint || '') + (o.picks ? sayPicksHTML(o.picks, 'sayX') : '') +
    '<div class="mFt"><button class="btn btn-sec" data-act="closeModal">Cancel</button><button class="btn ' + (o.danger ? 'btn-danger' : 'btn-pri') + '" data-act="' + o.go + '" data-line="' + esc(c.lineId) + '">' + ic(o.icon, 16) + esc(o.ok) + '</button></div>', { cls: 'mid', focus: '#sayX' });
}
async function sayGo(t, fn, need, done) {
  const x = sayText(val('sayX')); if (!x) { toast(need, { bad: true }); const el = document.getElementById('sayX'); if (el) el.focus(); return; }
  busyBtn(t, true, 'Saving…');
  if (await act(() => fn(t.dataset.line, x), done)) closeModal(true); else busyBtn(t, false);
}
ACT.cartNo = t => withAdmin(() => {
  const c = lineById(t.dataset.line); if (!c) return; const who = stampName(c.addedBy, c.addedById) || 'whoever asked';
  sayDialog(c, { title: 'Say no to this?', label: 'Why not?', placeholder: 'e.g. we still have 3 boxes in the back', picks: NO_WHY, go: 'cartNoGo', ok: 'Say no', icon: 'x', danger: true,
    hint: 'It comes out of the cart and is kept under <b>You said no</b>, with who asked for it and your reason. ' + esc(who) + ' sees it.' });
}, '', 'say no to a cart line');
ACT.cartNoGo = t => withAdmin(() => sayGo(t, cartSayNo, 'Say why — it’s kept with the line.', 'Out of the cart. It’s kept under “You said no”.'), '', 'say no to a cart line');
ACT.cartAsk = t => withAdmin(() => {
  const c = lineById(t.dataset.line); if (!c) return; const who = stampName(c.addedBy, c.addedById) || 'Whoever added it';
  sayDialog(c, { title: 'Ask about this line', label: 'Your question', placeholder: 'e.g. how many do we have left?', picks: ASK_Q, go: 'cartAskGo', ok: 'Ask', icon: 'ask',
    hint: esc(who) + ' sees it on the line and on Home; anyone can answer. The line waits for your OK' + (okOf(c) ? ' again (your OK comes off).' : '.') });
}, '', 'ask about a cart line');
ACT.cartAskGo = t => withAdmin(() => sayGo(t, cartAsk, 'Type your question.', 'Asked. The line waits for an answer.'), '', 'ask about a cart line');
ACT.cartAnswer = t => withWho(() => {
  const c = lineById(t.dataset.line); if (!c) return;
  if (!lineAsk(c)) return toast('That question was answered already.');
  sayDialog(c, { title: 'Answer Dr. A', label: 'Your answer', placeholder: 'e.g. one box left, and we have 6 bondings next week', go: 'cartAnswerGo', ok: 'Send the answer', icon: 'check', hint: 'Dr. A gets it, with your name, and OKs the line or says no.' });
});
ACT.cartAnswerGo = t => withWho(() => sayGo(t, cartAnswer, 'Type your answer.', 'Sent to Dr. A.'));

/* ---------- on the Activity list ---------- */
/* a line's questions and answers, wherever the line is now (the cart, an order, the log) — each said once */
function qaEvents(l, ref, seen) {
  return lineQa(l).map(m => {
    const k = [m.t, m.byId || m.by, m.at, m.x].join('|'); if (seen[k]) return null; seen[k] = 1;
    return { at: msOf(m.at), who: m.by, whoId: m.byId, kind: 'cart', icon: m.t === 'q' ? 'ask' : 'text', html: (m.t === 'q' ? 'asked about ' : 'answered about ') + esc(l.name || l.itemName || 'a supply') + ' in the cart', sub: '“' + m.x + '”', ref };
  }).filter(Boolean);
}
function noLogEvent(e, at, name) {
  if (e.action === 'rejected') return { at, who: e.by, whoId: e.byId, kind: 'bad', icon: 'x', html: 'said no to <b>' + esc(qtyUnit(e.qty || 0, e.unit || 'ea')) + '</b> of ' + name + (e.askedBy ? ' <span class="muted">(asked for by ' + esc(stampName(e.askedBy, e.askedById)) + ')</span>' : ''), sub: e.note ? '“' + e.note + '”' : '', ref: { item: e.itemId } };
  if (e.action === 'restored') return { at, who: e.by, whoId: e.byId, kind: 'cart', icon: 'undo', html: 'put <b>' + esc(qtyUnit(e.qty || 0, e.unit || 'ea')) + '</b> of ' + name + ' back in the cart', ref: { item: e.itemId } };
  return null;
}
