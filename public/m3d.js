/* View in 3D: Save Garage's 3D assets (savegarage.dev, made by NotHGM from the game's own files) for the cars in the
   Garage and the garments in the Wardrobe. Off unless "3D views" is on in Settings: then, and only when the Garage or the
   Wardrobe is opened, the page fetches the assets' index (manifest.json) once, and a model when a 3D view opens. The
   requests carry no cookies and no referrer, and nothing about the saves. The viewer (viewer3d.js, three.js) is loaded
   only when a view first opens. A 3D view is a preview: it never changes the save.
   Shares app.js's globals (S, esc, toast). */
'use strict';
const M3 = (() => {
  const st = { state: 'idle', cars: null, garments: null, G: null, err: '' };
  const on = () => S.status?.models3d?.on === true && !!S.status.models3d.base;
  const base = () => S.status.models3d.base;

  // ---- the index: what the assets have, read once and kept small (the file is about 23 MB of JSON)
  async function load() {
    st.state = 'loading';
    try {
      st.G = await import('./garage3d.js');
      const r = await fetch(new URL('manifest.json', base()).href, { credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'cors' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      if (!String(j?.format || '').startsWith('save-garage-web3d/')) throw new Error('not a Save Garage 3D index');
      const b = base(), src = (x) => st.G.srcOf(x, b);
      st.cars = st.G.readGarage(j, b);
      st.garments = new Map();
      const rgb = (a) => (Array.isArray(a) && a.length === 3 && a.every((x) => Number.isInteger(x) && x >= 0 && x <= 255) ? a : null);
      for (const [k, list] of Object.entries(j.garments_by_item || {})) {
        if (!/^(lucia|jason):[0-9a-f]{8}$/.test(k) || !Array.isArray(list)) continue;
        const [w, id] = k.split(':');
        // a hair kit the export has twice (a short stub and the whole style): the biggest file, as Save Garage picks
        const g = list.map((i) => j.garments?.[i]).filter((x) => x && x.character === w && x.item_id === id && src(x))
          .sort((a, b) => (a.slot === 'hair' && b.slot === 'hair' ? (Number(b.bytes) || 0) - (Number(a.bytes) || 0) : 0))[0];
        // colours_baked false: the file's fabric is neutral, one file for every colourway, tinted with preset_rgb
        if (g) st.garments.set(k, { src: src(g), hd: src(g.hd), slot: String(g.slot || '').slice(0, 40), tint: g.colours_baked === false ? rgb(g.preset_rgb) : null });
      }
      st.state = 'ready';
    } catch (e) {
      st.state = 'failed'; st.err = e.message || String(e);
      toast('3D views: the list of models couldn’t be read from savegarage.dev. Check your internet connection, then open the area again.', { err: true });
    }
    if (S.tab === 'edit') paintArea();
  }
  // true once the index is read; starts reading it the first time an area that shows 3D buttons asks
  function ready() {
    if (!on()) return false;
    if (st.state === 'idle' || (st.state === 'failed' && Date.now() - (st.failedAt ||= Date.now()) > 30000)) { st.failedAt = 0; load(); }
    return st.state === 'ready';
  }

  // ---- buttons. kind: vehicle (key: model hash; words: the car's record words) or garment (key: who:item). '' when
  // 3D is off or the assets have no model of it
  function has(kind, key) {
    if (!ready()) return false;
    return kind === 'vehicle' ? !!st.cars[key] && Object.keys(st.cars[key].configs).length > 0 : kind === 'garment' ? st.garments.has(key) : false;
  }
  function btn(kind, key, { title = '', sub = '', words = [], label = 'View in 3D', cls = 'small quiet' } = {}) {
    if (!has(kind, key)) return '';
    return `<button type="button" class="${cls} m3d-btn" data-m3d="${kind}" data-key="${esc(key)}" data-title="${esc(title)}" data-sub="${esc(sub)}"${words.length ? ` data-words="${esc(words.join(','))}"` : ''} aria-haspopup="dialog" title="Preview the model in 3D (nothing in the save changes)">${esc(label)}</button>`;
  }

  // ---- the dialog
  const ERR = {
    none: 'The assets have no 3D model of this.',
    offline: 'The model couldn’t be downloaded. Check your internet connection and try again.',
    bad: 'The model file didn’t pass the checks, so it isn’t shown.',
    large: 'The model file is too large to show.',
    webgl: 'This browser can’t show 3D (WebGL is off or not supported).',
    module: 'The 3D viewer couldn’t start in this browser.',
    lost: 'The 3D view ran out of graphics memory. Close other programs or tabs, then open it again.',
  };
  const MB = (n) => (n / 1048576).toFixed(n < 10485760 ? 1 : 0);
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let D = null;           // the open view: {dlg, viewer, abort, kind, key, ...}

  function close() {
    if (!D) return;
    D.abort?.abort();
    try { D.viewer?.dispose(); } catch { /* already gone */ }
    D.dlg.close(); D.dlg.remove();
    D.from?.focus?.();
    D = null;
  }
  function status(text, kind = '') { const el = D?.dlg.querySelector('.m3d-status'); if (el) { el.textContent = text; el.className = `m3d-status ${kind}`; el.hidden = !text; } }
  function progress(got, total) { status(total ? `Downloading the model: ${MB(got)} of ${MB(total)} MB` : `Downloading the model: ${MB(got)} MB`); }
  function fail(e) {
    if (e?.name === 'AbortError') return;
    console.error(e);
    status(ERR[e?.code] || `The model couldn’t be shown: ${e?.message || e}`, 'bad');
  }

  async function open(b) {
    close();
    const kind = b.dataset.m3d, key = b.dataset.key, words = (b.dataset.words || '').split(',').filter(Boolean);
    const v = kind === 'vehicle' ? st.cars?.[key] : null;
    const title = b.dataset.title || v?.name || 'Model', sub = b.dataset.sub || '';
    const hdOk = kind === 'vehicle' ? !!v?.tiers.hd || Object.values(v?.configs || {}).some((c) => c.hd) : kind === 'garment' ? !!st.garments.get(key)?.hd : false;
    const dlg = document.createElement('dialog');
    dlg.className = 'm3d';
    dlg.setAttribute('aria-labelledby', 'm3dTitle');
    let n = null, configs = [];
    if (v) {
      configs = Object.keys(v.configs);
      n = words.length ? st.G.closestConfig(v, words) : configs.find((k) => !v.configs[k].emergency) ?? configs[0];
    }
    dlg.innerHTML = `<header><div><h2 id="m3dTitle">${esc(title)}</h2>${sub ? `<p class="muted">${esc(sub)}</p>` : ''}</div>
        <button type="button" class="quiet" data-m3d-act="close" aria-label="Close the 3D view">Close</button></header>
      <div class="m3d-wrap">
        <div class="m3d-stage" tabindex="0" role="img" aria-label="${esc(`3D model of ${title}. Drag or use the arrow keys to turn it, plus and minus to zoom, 0 to reset the view.`)}"></div>
        <p class="m3d-status" role="status"></p>
        <div class="m3d-view" role="group" aria-label="The view">
          <button type="button" class="m3d-tg" data-m3d-act="reset" title="Or press 0 with the model focused">Reset view</button>
          <button type="button" class="m3d-tg" data-m3d-act="spin" aria-pressed="${!reduced()}">Turntable</button>
          ${hdOk ? '<button type="button" class="m3d-tg" data-m3d-act="hd" aria-pressed="false" title="A bigger download">High detail</button>' : ''}
        </div>
        <p class="m3d-credit">Model: Save Garage${tip('A preview: nothing here changes the save. The model comes from Save Garage’s 3D assets on savegarage.dev, made by NotHGM from the game’s files.', 'About this model')}</p>
      </div>
      ${v ? `<footer>
        ${v && configs.length > 1 ? `<label class="m3d-sel"><span class="faint">Configuration</span><select data-m3d-act="config">${configs.map((k) => `<option value="${k}" ${k === n ? 'selected' : ''}>${Number(k) + 1}${k === n && words.length ? ' (closest to this car)' : ''}${v.configs[k].emergency ? ', emergency' : ''}</option>`).join('')}</select></label>` : ''}
        <div class="m3d-paint" role="group" aria-label="Paint to preview"></div>
      </footer>` : ''}`;
    document.body.append(dlg);
    D = { dlg, kind, key, v, n, words, from: b, hd: false, paint: null };
    dlg.addEventListener('close', () => { if (D?.dlg === dlg) close(); });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });   // the backdrop
    dlg.showModal();
    dlg.querySelector('.m3d-stage').focus();
    let V;
    try { V = await import('./viewer3d.js'); } catch (e) { console.error(e); return fail({ code: 'module' }); }
    if (D?.dlg !== dlg) return;
    const host = dlg.querySelector('.m3d-stage');
    try {
      D.viewer = kind === 'vehicle' ? new V.Showroom(host, { quality: 'web' }) : new V.Viewer(host, { quality: 'web', view: [0.35, 0.12, 1] });
    } catch (e) { return fail(e); }
    host.addEventListener('savit-3d-lost', () => fail({ code: 'lost' }));
    const spin = dlg.querySelector('[data-m3d-act=spin]');
    D.viewer.onSpin = (on) => { spin.setAttribute('aria-pressed', String(on)); };
    D.viewer.setSpin(!reduced());
    show();
  }

  // (re)load what the dialog shows: the car at its configuration and detail, or the garment
  async function show() {
    const d = D; if (!d?.viewer) return;
    d.abort?.abort();
    const ac = (d.abort = new AbortController()), opts = { signal: ac.signal, onProgress: progress };
    status('Downloading the model…');
    try {
      if (d.kind === 'vehicle') {
        const mods = st.G.modsFromWords(d.v, d.n, d.words);
        const a = st.G.assemble(d.v, d.n, d.hd ? 'hd' : 'web', { mods });
        if (!a) throw Object.assign(new Error('none'), { code: 'none' });
        await d.viewer.loadAssembly({ ...a, paint: d.paint || a.paint }, opts);
        swatches(a.paint);
        if (a.missing.length) return status(`${a.missing.length === 1 ? 'One part' : `${a.missing.length} parts`} of this car ${a.missing.length === 1 ? 'has' : 'have'} no 3D model yet, so ${a.missing.length === 1 ? 'it isn’t' : 'they aren’t'} shown.`);
      } else {
        const g = st.garments.get(d.key);
        await d.viewer.show(d.hd && g.hd ? g.hd : g.src, { ...opts, tint: g.tint });
      }
      if (D === d && !ac.signal.aborted) status('');
    } catch (e) { if (D === d) fail(e); }
  }
  function swatches(own) {
    const box = D?.dlg.querySelector('.m3d-paint'); if (!box) return;
    const list = st.G.swatches(D.v, D.n, 18), cur = D.paint || own;
    box.innerHTML = `<span class="faint">Paint</span>${list.map((c, i) => `<button type="button" class="m3d-sw" style="--c:${c}" data-m3d-act="paint" data-c="${c}" aria-pressed="${c === cur}" aria-label="${i ? `Paint ${c}` : `This configuration’s paint, ${c}`}" title="${i ? c : `This configuration’s paint (${c})`}"></button>`).join('')}`;
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-m3d]');
    if (b) { e.preventDefault(); return open(b); }
    const a = e.target.closest?.('[data-m3d-act]');
    if (!a || !D || !D.dlg.contains(a)) return;
    const act = a.dataset.m3dAct;
    if (act === 'close') close();
    else if (act === 'reset') D.viewer?.reset();
    else if (act === 'spin') D.viewer?.setSpin(a.getAttribute('aria-pressed') !== 'true');
    else if (act === 'hd') { D.hd = !D.hd; a.setAttribute('aria-pressed', String(D.hd)); show(); }
    else if (act === 'paint') { D.paint = a.dataset.c; D.viewer?.setPaint(D.paint); D.dlg.querySelectorAll('.m3d-sw').forEach((x) => x.setAttribute('aria-pressed', String(x === a))); }
  });
  document.addEventListener('change', (e) => {
    const a = e.target.closest?.('[data-m3d-act]');
    if (!a || !D || !D.dlg.contains(a)) return;
    const act = a.dataset.m3dAct;
    if (act === 'config') { D.n = a.value; D.paint = null; show(); }
  });
  // the arrow keys turn the model, + and - zoom, 0 resets: while the stage has the focus
  document.addEventListener('keydown', (e) => {
    if (!D?.viewer || !e.target.classList?.contains('m3d-stage')) return;
    const k = e.key, step = e.shiftKey ? 0.4 : 0.15;
    const f = { ArrowLeft: () => D.viewer.rotate(-step), ArrowRight: () => D.viewer.rotate(step), ArrowUp: () => D.viewer.rotate(0, step), ArrowDown: () => D.viewer.rotate(0, -step),
      '+': () => D.viewer.zoom(0.85), '=': () => D.viewer.zoom(0.85), '-': () => D.viewer.zoom(1.18), 0: () => D.viewer.reset() }[k];
    if (f) { e.preventDefault(); f(); }
  });

  return { on, ready, has, btn, close, get state() { return st.state; } };
})();
