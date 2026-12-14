/* ---------- the report copy for NLO Connect (14 Dec 2026) ----------
   Amir (13 Dec 2026): "Is there any secure way where I can give you some sort of like login specifically to you where you
   can help me ... you would go and check certain things for me, like, you know, give me reports". NLO Connect
   (`../nlo-connect`) is a small read-only server in the nlo-cases Google project that Claude reaches with Dr. A's own Google
   sign-in. It never has the office key. Like the Tray Maker's queue (traymaker.js), every save of a case also writes a
   small sealed copy for it to `rpt/<case id>`, sealed to NLO Connect's OWN public key (`meta/rptKey`, put there by its
   setup script under Dr. A's Google login; the rules let only the owner change it). What it gets to see is only what a
   report needs: the patient's first name and last initial ("Jane D."), the kind of case, the stage, who's on it, the
   dates, the lab, whether it's shipped. No chart #, notes, instructions, Rx, photos, phone numbers or e-mails.
   The copy goes in the case's own batch / transaction (backend.js) and is deleted with the case. The owner's app writes
   the copies for the open cases once a day (rptMaintain), so cases saved by an older app or before the key existed are
   covered too. Needs the 14 Dec 2026 rules (`rpt`, `meta/rptKey`, `meta/rules_20261214`; FB.rptOn) - until they're live
   and NLO Connect is set up, nothing is written. ---------- */
const RPT = { key: null, keyAt: 0, warned: false, ran: 0 };
/* NLO Connect's public key, read at most every 10 minutes; none = not set up = nothing to write */
async function rptKey() {
  if (B !== FB || !FB.rptOn) return null;
  if (RPT.keyAt && Date.now() - RPT.keyAt < 600000) return RPT.key;
  try {
    const s = await FB.db.doc('meta/rptKey').get(), x = s.exists ? s.data() : null;
    RPT.key = x && x.pub && x.kid ? { pub: x.pub, kid: String(x.kid) } : null; RPT.keyAt = Date.now();
  } catch (e) { RPT.key = null; RPT.keyAt = Date.now() - 540000; if (window.console && !RPT.warned) { RPT.warned = true; console.warn('report key:', e && e.message); } }
  return RPT.key;
}
/* "Jane Doe" -> "Jane D."; "Doe, Jane" -> "Jane D." (the eye's short form, photos.js, without its CSS) */
function rptShortName(n) {
  let s = String(n || '').replace(/\s+/g, ' ').trim(); if (!s) return '';
  if (s.includes(',')) { const [a, b] = s.split(',', 2); s = (b.trim() + ' ' + a.trim()).trim(); }
  const w = s.split(' '); if (w.length < 2) return w[0].slice(0, 40);
  return (w[0].slice(0, 40) + ' ' + w[w.length - 1].charAt(0).toUpperCase() + '.');
}
/* what NLO Connect gets to see of the case (plain fields, nothing clinical, no chart #) */
function rptBody(id, body, status) {
  const s = (v, n) => String(v == null ? '' : v).slice(0, n || 120);
  let stages = [], steps = [], ty = {}, title = '', stLabel = '', live = '';
  try { ty = typeOf(body) || {}; live = liveStage(body) || ''; steps = caseStages(body).map(x => [s(x[0], 20), s(x[1], 50)]); stages = steps.map(x => x[0]); stLabel = stageLabel(body); } catch (e) { }
  try { title = caseTitle(body); } catch (e) { }
  const si = stages.indexOf('shipped'), at = stages.indexOf(live);
  let assignee = ''; try { assignee = staffName(body.assignee, body.assigneeName || ''); } catch (e) { assignee = body.assigneeName || ''; }
  return { v: 1, case: s(id, 40), status: status === 'done' ? 'done' : 'open', patient: s(rptShortName(body.patient), 50),
    type: s(body.type, 20), typeLabel: s(ty.l, 40), flow: s(ty.flow, 20), title: s(title, 80),
    stage: s(live, 20), stageLabel: s(stLabel, 60), stageNo: at, stageCount: stages.length, steps: steps.slice(0, 20),
    hasShipStep: si >= 0, shipped: si >= 0 && at >= si,
    assignee: s(assignee, 60), assigneeId: s(body.assignee, 40), lab: s(body.lab, 60), refN: Number(body.refN) > 0 ? Number(body.refN) : 0,
    scanDate: s(body.scanDate, 20), dueDate: s(body.dueDate, 20), due: s((() => { try { return dueDateOf(body); } catch (e) { return ''; } })(), 20), deliveryDate: s(body.deliveryDate, 20), deliveryTime: s(body.deliveryTime, 10),
    createdAt: s(body.createdAt, 30), dup: !!body.dup, at: new Date().toISOString() };
}
/* the sealed report document for a case (null when NLO Connect isn't set up; a duplicate removed is taken out) */
async function rptDoc(id, body, status) {
  if (B !== FB || !FB.rptOn || !body) return null;
  const k = await rptKey(); if (!k) return null;
  if (body.dup) return { ref: FB.db.doc('rpt/' + id), del: true };
  const box = await Crypto.sealTo(k.pub, TE.encode(JSON.stringify(rptBody(id, body, status))), 'rpt:' + id);
  return { ref: FB.db.doc('rpt/' + id), data: { kid: k.kid, epk: box.epk, iv: box.iv, ct: box.ct, at: FB.ts() } };
}
/* the owner's app: once a day, a fresh copy of every open case (saved by an app from before this, or before NLO Connect
   was set up); small batches, never more than one pass at a time */
async function rptMaintain() {
  if (B !== FB || !FB.rptOn || !S.inApp || !isOwner() || RPT.busy) return;
  if (Date.now() - (Number(localStorage.getItem('nloCases.rptAt')) || 0) < 20 * 3600e3) return;
  if (!(await rptKey())) return;
  RPT.busy = true;
  try {
    const all = Array.from(S.cases.values()); let b = FB.db.batch(), n = 0;
    for (const c of all) {
      const d = await rptDoc(c.id, c, 'open'); if (!d) continue;
      if (d.del) b.delete(d.ref); else b.set(d.ref, d.data);
      if (++n >= 200) { await b.commit(); b = FB.db.batch(); n = 0; }
    }
    if (n) await b.commit();
    localStorage.setItem('nloCases.rptAt', String(Date.now()));
  } catch (e) { if (window.console) console.warn('report copies:', e && e.message); }
  finally { RPT.busy = false; }
}

/* ---------- changes Dr. A asks Claude for, through NLO Connect (14 Dec 2026) ----------
   Amir (14 Dec 2026): "if I tell you to change the date for delivery for this patient or whatever. So can you make sure that
   that is possible? Because ... you're not gonna do anything that is like irreversible." NLO Connect can't open a case, so it
   can't change one itself. It leaves a sealed request in the inbox, sealed to the office inbox key like a lab's email:
   {cx:1, v:1, req, case, field, from, to, at}. An open office app applies it the way a person's save is applied, so the case's
   history keeps the copy it replaces (Saved versions can put it back), and writes the outcome to `cxr/<req>`, sealed to NLO
   Connect's own key, so Claude can tell Dr. A it went in, or why not. Only these fields, only on open cases, and only when the
   value is still what Claude saw (`from`): a value someone changed since is left alone. No deletes, no completing a case, no new
   cases. A stage move that needs something first (aligner counts, records, the Zoom call) is refused, as are the last step
   (completing is a person's) and a step the case doesn't have. ---------- */
const CX_FIELDS = ['deliveryDate', 'deliveryTime', 'dueDate', 'assignee', 'stage'];
function cxDateOk(v) { if (v === '') return true; if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false; const d = new Date(v + 'T12:00:00'); return !isNaN(d) && d.toISOString().slice(0, 10) === v; }
function cxCur(c, f) { return f === 'stage' ? String(liveStage(c) || '') : String(c[f] == null ? '' : c[f]); }
/* why a request can't go in ('' = it can) */
function cxWhy(c, f, from, to) {
  if (!CX_FIELDS.includes(f)) return 'field';
  if (!c) return 'not-open';
  if (cxCur(c, f) !== from) return cxCur(c, f) === to ? 'same' : 'changed';
  if (from === to) return 'same';
  if (f === 'deliveryDate' || f === 'dueDate') return cxDateOk(to) ? '' : 'value';
  if (f === 'deliveryTime') return to === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(to) ? '' : 'value';
  if (f === 'assignee') { if (to === '') return ''; const r = staff(to); return r && r.active ? '' : 'value'; }
  if (f === 'stage') {
    const keys = caseStages(c).map(x => x[0]);
    if (!keys.includes(to)) return 'value';
    if (isLastStage(c, to)) return 'last-step';
    if (stageNeeds(c, to).length) return 'needs:' + stageNeeds(c, to).join(',');
    return '';
  }
  return 'field';
}
async function cxResult(req, out) {
  const k = await rptKey(); if (!k || !/^c[0-9a-f]{32}$/.test(req)) return false;
  const box = await Crypto.sealTo(k.pub, TE.encode(JSON.stringify(Object.assign({ v: 1, req }, out, { at: new Date().toISOString() }))), 'cxr:' + req);
  try { await FB.db.doc('cxr/' + req).set({ kid: k.kid, epk: box.epk, iv: box.iv, ct: box.ct, at: FB.ts() }); return true; }
  catch (e) { return /already|exists|permission/i.test(String(e.code || e.message || '')) && !!(await FB.db.doc('cxr/' + req).get().then(x => x.exists, () => false)); }
}
async function cxSync(docs) {
  if (B !== FB || !FB.rptOn) return;
  for (const d of docs) {
    const m = d.mail || {}, req = plainStr(m.req), id = plainStr(m.case), f = plainStr(m.field), from = plainStr(m.from).slice(0, 40), to = plainStr(m.to).slice(0, 40);
    if (!/^c[0-9a-f]{32}$/.test(req)) { await B.inboxDelete(d.id).catch(() => { }); continue; }
    if (!(await B.inboxClaim(d.id))) continue; // another open app is on it
    const base = { case: id, field: f, from, to };
    // asked more than two days ago: too old to apply without asking again
    if (Date.now() - (Number(m.at) || d.at || 0) > 2 * 864e5) { if (await cxResult(req, Object.assign(base, { ok: false, why: 'expired' }))) await B.inboxDelete(d.id).catch(() => { }); continue; }
    const c = S.cases.get(id); let why = cxWhy(c, f, from, to);
    if (!why) {
      const action = f === 'stage' ? { a: 'stage', from, to, via: 'connect', req } : f === 'assignee' ? { a: 'assign', to, via: 'connect', req } : { a: 'edit', fields: [f], via: 'connect', req };
      try {
        await B.mutateCase(id, x => {
          const w = cxWhy(Object.assign({}, x, { id }), f, from, to); if (w) throw errCode(w === 'same' ? 'skip' : 'cx', w);
          if (f === 'assignee') { x.assignee = to; if (to) x.assigneeName = ''; } else x[f] = to;
        }, action);
        toast((ptNameText(c.patient) || 'A case') + ': changed for Dr. A (NLO Connect)');
      } catch (e) { why = e && e.code === 'skip' ? 'same' : e && e.code === 'cx' ? String(e.message || 'changed') : e && e.code === 'gone' ? 'not-open' : 'error'; }
    }
    if (why === 'error') continue; // (tried again on the next sync; a request two days old is answered as expired)
    if (await cxResult(req, Object.assign(base, why ? { ok: false, why } : { ok: true }))) await B.inboxDelete(d.id).catch(() => { });
  }
}
