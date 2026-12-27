/* =====================================================================
   The page's sums and drawings (calcs.js, draws.js) were first written for Claude's dashboard runtime, and they
   still call it by name: dash.calc / dash.data / dash.draw / dash.onData / dash.params / dash.setParams / dash.loader.
   This is the small stand-in for it, so the same code runs by itself in the browser with nothing of Claude's behind it:
   - a dataset is the rows read from the database (PHStore puts them in with dash.put);
   - a calc is worked out from its inputs when something asks for it, once for each pass;
   - a drawing runs for every element marked data-draw="its name", again whenever the numbers, the picked period or
     the window's width change.
   ===================================================================== */
const dash = (() => {
  const calcs = new Map(), loaders = new Map(), draws = [], listeners = [];
  const sets = new Map();
  const DEFAULTS = { view: 'year', tab: 'goals', month: '', year: '', measure: 'netProduction' };
  let params = Object.assign({}, DEFAULTS), loading = true, memo = new Map(), queued = false;
  const safe = (what, fn) => { try { fn(); } catch (e) { console.error(what, e); } };

  function data(id) {
    if (memo.has(id)) return memo.get(id);
    let out;
    const c = calcs.get(id);
    if (c) {
      const ins = c.inputs.map((i) => data(i));
      if (ins.some((d) => d.status === 'loading')) out = { status: 'loading', data: null };
      else {
        try { out = { status: 'ok', data: c.fn.apply(null, ins.map((d) => d.data)) }; }
        catch (e) { console.error('calc ' + id, e); out = { status: 'error', data: null, message: String((e && e.message) || e) }; }
      }
    } else if (loading) out = { status: 'loading', data: null };
    else out = { status: 'ok', data: sets.has(id) ? sets.get(id) : [] };
    memo.set(id, out);
    return out;
  }
  function run() {
    queued = false;
    memo = new Map();
    listeners.forEach((fn) => safe('onData', fn));
    draws.forEach(([name, fn]) => document.querySelectorAll('[data-draw="' + name + '"]').forEach((el) => safe('draw ' + name, () => fn(el))));
  }
  function later() { if (!queued) { queued = true; requestAnimationFrame(run); } }

  let resizeT = 0, lastW = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth === lastW) return;   /* (a phone's address bar sliding away is a resize too: only the width matters) */
    lastW = window.innerWidth;
    clearTimeout(resizeT); resizeT = setTimeout(later, 120);
  });

  return {
    calc(id, o) { calcs.set(id, o); },
    loader(id, o) { loaders.set(id, o); },
    loaderOf(id) { return loaders.get(id) || null; },
    draw(name, fn) { draws.push([name, fn]); },
    onData(fn) { listeners.push(fn); },
    data,
    has(id) { return sets.has(id) && sets.get(id).length > 0; },
    params() { return Object.assign({}, params); },
    setParams(o) { params = Object.assign({}, params, o); run(); },
    resetParams() { params = Object.assign({}, DEFAULTS); run(); },
    /* the store: rows for one dataset; everything loaded (or emptied again when the page locks) */
    put(id, rows) { sets.set(id, Array.isArray(rows) ? rows : []); memo = new Map(); },
    clear() { sets.clear(); loading = true; memo = new Map(); },
    ready() { loading = false; run(); },
    refresh: run
  };
})();
