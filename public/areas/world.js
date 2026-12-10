/* The World area of the Edit tab: where the player loads in (lib/sg/teleport.mjs), the time of day, health and armour
   (world.mjs), the map's fog (fog.mjs), radio tracks (radio.mjs) and phone contacts (phonecontacts.mjs). Every edit goes
   under edits.world: world.time/health/armour, world.teleport, world.fog, world.radio, world.contacts. */
'use strict';
(() => {
  const pad2 = (n) => String(n).padStart(2, '0');
  const LEVELS = [['street', 'Street level'], ['lowest', 'Lowest level'], ['upper', 'Upper floor or roof']];
  const TP = { level: 'street', open: '' };

  // ---- where you load in ----
  // The map: Save Garage's picture of Leonida from above (data/sg/map/land.webp, 8 m a pixel, made by its tools from the
  // game's map data) with the game's own place names, the positions Save Garage knows (save spots and checked ground
  // spots), where the save is now and the queued choice. Drag to move, the wheel or the buttons to zoom. Click a dot to
  // pick it, or anywhere else to drop a map marker whose height comes from the ground grid on the server. Without the
  // picture it is the same plot on a plain ground.
  const MAP = { meta: null, asked: false, W: 4, H: 3 };   // W:H the map's shape (CSS aspect-ratio)
  const PLACE_RANGE = { county: [6, Infinity], town: [1.2, 40], area: [0.6, 14] };   // metres per screen pixel, as Save Garage
  function mapMeta() {
    if (!MAP.asked) {
      MAP.asked = true;
      fetch('/sg-map/leonida.json').then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.land) { MAP.meta = j; if (ED.area === 'world') paintArea(); } }).catch(() => {});
    }
    return MAP.meta;
  }
  // the view: the middle and the metres across; the first one fits every spot and where the player is
  function view(T) {
    if (TP.view) return TP.view;
    const xs = T.spots.map((s) => s.x).concat(T.position ? [T.position.x] : []), ys = T.spots.map((s) => s.y).concat(T.position ? [T.position.y] : []);
    const pad = 500, minx = Math.min(...xs) - pad, maxx = Math.max(...xs) + pad, miny = Math.min(...ys) - pad, maxy = Math.max(...ys) + pad;
    TP.view = { cx: (minx + maxx) / 2, cy: (miny + maxy) / 2, w: Math.max(maxx - minx, (maxy - miny) * MAP.W / MAP.H) };
    return TP.view;
  }
  const box = (v) => [v.cx - v.w / 2, -(v.cy + v.w * MAP.H / MAP.W / 2), v.w, v.w * MAP.H / MAP.W];
  function plot(T, q) {
    const M = mapMeta(), v = view(T), [bx, by, bw, bh] = box(v);
    const u = v.w / (TP.px || 560);                                       // world metres per screen pixel
    const L = M?.land;
    const land = L ? `<image class="tp-land" href="/sg-map/land.webp" x="${L.xMin}" y="${-L.yMax}" width="${L.xMax - L.xMin}" height="${L.yMax - L.yMin}" preserveAspectRatio="none"/>` : '';
    const label = (x, y, name, cls, px) => `<text class="tp-area ${cls}" x="${x}" y="${-y}" font-size="${px * u}" stroke-width="${3 * u}" text-anchor="middle" dominant-baseline="middle">${esc(name)}</text>`;
    const names = M ? (M.places || []).filter((p) => { const r = PLACE_RANGE[p.kind] || [0, Infinity]; return u >= r[0] && u <= r[1]; })
      .map((p) => label(p.x, p.y, p.name, `k-${p.kind}`, p.kind === 'county' ? 13 : p.kind === 'town' ? 12 : 11)).join('')
      : T.areas.map((a) => {
        const ss = T.spots.filter((s) => s.area === a); if (!ss.length) return '';
        return label(ss.reduce((m, s) => m + s.x, 0) / ss.length, ss.reduce((m, s) => m + s.y, 0) / ss.length, a, '', 11);
      }).join('');
    const tgt = q?.val;
    const dots = T.spots.map((s) => `<circle class="tp-dot ${s.kind}${tgt?.spot === s.id ? ' on' : ''}" data-ctl="tp" data-spot="${esc(s.id)}" cx="${s.x}" cy="${-s.y}" r="${(tgt?.spot === s.id ? 6.5 : 3.6) * u}" stroke-width="${1.2 * u}"><title>${esc(s.label)}, ${esc(s.area)}</title></circle>`).join('');
    const here = T.position ? `<g class="tp-here"><circle cx="${T.position.x}" cy="${-T.position.y}" r="${9 * u}" fill="none" stroke-width="${2.2 * u}"/><circle cx="${T.position.x}" cy="${-T.position.y}" r="${3 * u}"/><title>Where ${esc(chars[T.character] || 'the player')} is now</title></g>` : '';
    const mk = tgt?.marker || tgt?.custom ? (() => { const p = tgt.marker || tgt.custom; return `<g class="tp-mark"><path d="M ${p.x} ${-p.y} l ${-6 * u} ${-14 * u} a ${6 * u} ${6 * u} 0 1 1 ${12 * u} 0 z" stroke-width="${1.5 * u}"/><title>Queued: ${Math.round(p.x)}, ${Math.round(p.y)}</title></g>`; })() : '';
    const big = 40000;
    return `<svg class="tp-map${L ? ' has-land' : ''}" viewBox="${bx} ${by} ${bw} ${bh}" role="img" aria-label="Map of Leonida with the places you can load in at" preserveAspectRatio="xMidYMid meet">
      ${land}<rect data-ctl="tp" data-bg="1" x="${-big}" y="${-big}" width="${2 * big}" height="${2 * big}" class="tp-bg"/>${dots}${names}${here}${mk}</svg>`;
  }
  // zoom by f around a world point (the middle when none), within the map's reach
  function zoom(f, at) {
    const v = TP.view; if (!v) return;
    const w = Math.min(26000, Math.max(250, v.w * f)), k = w / v.w;
    if (at) { v.cx = at.x + (v.cx - at.x) * k; v.cy = at.y + (v.cy - at.y) * k; }
    v.w = w;
    redrawMap();
  }
  function redrawMap() {
    const el = document.querySelector('#edArea .tp-map'); if (!el || !TP.T) return;
    TP.px = el.clientWidth || TP.px;
    el.outerHTML = plot(TP.T, queued('world:teleport'));
  }
  // the world point under a screen point
  function worldAt(svg, ev) {
    const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    return { x: p.x, y: -p.y };
  }
  // drag to move (a drag isn't a click: it drops no marker), the wheel to zoom; set up once for the page
  if (!window.__tpMapEvents) {
    window.__tpMapEvents = true;
    let drag = null;
    document.addEventListener('pointerdown', (e) => {
      const svg = e.target.closest?.('#edArea .tp-map'); if (!svg || e.button !== 0 || !TP.view) return;
      drag = { x: e.clientX, y: e.clientY, cx: TP.view.cx, cy: TP.view.cy, k: TP.view.w / svg.clientWidth, moved: false, svg };
      TP.dragged = false;
    });
    document.addEventListener('pointermove', (e) => {
      if (!drag || !(e.buttons & 1)) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true; TP.dragged = true; drag.svg.classList.add('dragging');
      TP.view.cx = drag.cx - dx * drag.k; TP.view.cy = drag.cy + dy * drag.k;
      if (drag.svg.isConnected) drag.svg.setAttribute('viewBox', box(TP.view).join(' '));
    });
    document.addEventListener('pointerup', () => { if (drag?.moved) { drag.svg.classList.remove('dragging'); setTimeout(redrawMap, 0); } drag = null; });   // after the click it ends with
    let rs = 0;
    window.addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(redrawMap, 120); });
    document.addEventListener('wheel', (e) => {
      const svg = e.target.closest?.('#edArea .tp-map'); if (!svg || !TP.view) return;
      e.preventDefault();
      zoom(e.deltaY > 0 ? 1.25 : 0.8, worldAt(svg, e));
    }, { passive: false });
  }

  function teleport(T) {
    if (T.problem) return K.panel('Where you load in', '', K.note(`Can't be changed in this save: ${esc(T.problem)}.`), { exp: true });
    const key = 'world:teleport', q = queued(key);
    TP.T = T;
    // labels and dots are sized in map metres for the map's width on screen, known once it is drawn
    requestAnimationFrame(() => { const el = document.querySelector('#edArea .tp-map'); if (el && Math.abs(el.clientWidth - (TP.px || 560)) > 4) redrawMap(); });
    CTL.set('tp', (el, ev) => {
      const d = el.dataset;
      if (ev.type === 'click' && d.spot) return pickSpot(T, d.spot);
      if (ev.type === 'click' && d.bg) {
        if (TP.dragged) { TP.dragged = false; return; }               // the end of a drag, not a click
        const p = worldAt(el.ownerSVGElement, ev);
        return queueTp({ marker: { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, level: TP.level } }, `Load in at a map marker (${Math.round(p.x)}, ${Math.round(p.y)}), ${LEVELS.find((l) => l[0] === TP.level)[1].toLowerCase()}`);
      }
      if (ev.type === 'click' && d.tpZoom) {
        if (d.tpZoom === 'in') return zoom(0.6);
        if (d.tpZoom === 'out') return zoom(1 / 0.6);
        if (d.tpZoom === 'all') { TP.view = null; view(T); return redrawMap(); }
        if (d.tpZoom === 'now' && T.position) { Object.assign(TP.view, { cx: T.position.x, cy: T.position.y, w: Math.min(TP.view.w, 2400) }); return redrawMap(); }
        return;
      }
      if (ev.type === 'change' && d.tpSpot !== undefined) return el.value ? pickSpot(T, el.value) : (dequeue(key), paintArea());
      if (ev.type === 'change' && d.tpLevel !== undefined) { TP.level = el.value; if (queued(key)?.val?.marker) { const m = queued(key).val.marker; queueTp({ marker: { ...m, level: TP.level } }, `Load in at a map marker (${Math.round(m.x)}, ${Math.round(m.y)}), ${LEVELS.find((l) => l[0] === TP.level)[1].toLowerCase()}`); } return; }
      if (ev.type === 'click' && d.tpCustom) {
        const box = el.closest('.tp-custom'), v = ['x', 'y', 'z'].map((a) => Number(box.querySelector(`[name=tp${a}]`).value));
        if (v.some((n) => !Number.isFinite(n)) || box.querySelectorAll('input:invalid').length) { toast('Give x, y and z as numbers (metres)', { err: true }); return; }
        return queueTp({ custom: { x: v[0], y: v[1], z: v[2] } }, `Load in at ${v.map((n) => Math.round(n)).join(', ')} (custom)`);
      }
      if (ev.type === 'click' && d.tpClear) { dequeue(key); paintArea(); }
    });
    const byArea = T.areas.map((a) => [a, T.spots.filter((s) => s.area === a)]).filter(([, ss]) => ss.length);
    const sel = `<select data-ctl="tp" data-tp-spot="1" aria-label="A place to load in at"><option value="">Pick a place…</option>${byArea.map(([a, ss]) => `<optgroup label="${esc(a)}">${ss.map((s) => `<option value="${esc(s.id)}" ${q?.val?.spot === s.id ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</optgroup>`).join('')}</select>`;
    const who = chars[T.character] || T.character;
    const now = T.position ? `${Math.round(T.position.x)}, ${Math.round(T.position.y)}, ${Math.round(T.position.z)}` : 'unknown';
    const body = `<div class="tp">
      <div class="tp-plot"><div class="tp-frame">${plot(T, q)}<div class="tp-zoom" role="group" aria-label="Map view">
          <button type="button" class="small" data-ctl="tp" data-tp-zoom="in" aria-label="Zoom in">+</button><button type="button" class="small" data-ctl="tp" data-tp-zoom="out" aria-label="Zoom out">−</button>
          <button type="button" class="small" data-ctl="tp" data-tp-zoom="all">Whole map</button>${T.position ? `<button type="button" class="small" data-ctl="tp" data-tp-zoom="now">${esc(who)}</button>` : ''}</div></div>
        <p class="faint tp-key"><span class="k save"></span>save spots <span class="k ground"></span>checked ground <span class="k here"></span>${esc(who)} now. Drag to move, scroll to zoom; click a dot, or anywhere to drop a marker.</p></div>
      <div class="tp-side">
        ${K.figs([['Saved as', esc(who)], ['Area now', esc(T.area || '—')], ['Position', `<span class="mono">${now}</span>`]])}
        ${T.nearest ? `<p class="faint">Nearest known spot: ${esc(T.nearest.label)}, ${T.nearest.distance} m away.</p>` : ''}
        <label class="k-sel"><span class="k-l">A known place</span>${sel}</label>
        <label class="k-sel"><span class="k-l">A dropped marker lands at</span><select data-ctl="tp" data-tp-level="1">${LEVELS.map(([v, t]) => `<option value="${v}" ${TP.level === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <details class="tp-custom" ${TP.open}><summary>Exact position</summary>
          <div class="row">${['x', 'y', 'z'].map((a) => `<label class="k-num"><span class="k-l">${a}</span><input type="number" step="0.1" name="tp${a}" value="${q?.val?.custom ? q.val.custom[a] : T.position ? Math.round(T.position[a] * 10) / 10 : ''}"></label>`).join('')}
            <button type="button" class="small" data-ctl="tp" data-tp-custom="1">Use these</button></div>
          <p class="faint">Metres: x east, y north, z up. There must be ground under x and y; z can't be more than ${T.belowM} m below it.</p></details>
        ${q ? `<div class="tp-q"><b>${esc(q.label)}</b><button type="button" class="quiet small" data-ctl="tp" data-tp-clear="1">Don't move</button></div>` : ''}
        <p class="faint">Only ${esc(who)} moves: the save keeps a position for the character it was made as. A wrong height can drop the player or put them under the map, so the ground grid picks the height for places and markers.</p>
      </div></div>`;
    return K.panel('Where you load in', 'teleport', body, { exp: T.risk !== 'tested' });
  }
  function pickSpot(T, id) {
    const s = T.spots.find((x) => x.id === id); if (!s) return;
    queueTp({ spot: id }, `Load in at ${s.label}, ${s.area}`);
  }
  function queueTp(choice, label) {
    enqueue('world:teleport', { area: 'world', exp: true, val: choice, label, edit: { set: ['world', 'teleport'], value: choice } });
    paintArea();
  }

  // ---- time, health, armour ----
  function clock(W) {
    const c = W.clock, key = 'world:time', q = queued(key);
    CTL.set(key, (el, ev) => {
      if (ev.type !== 'change') return;
      const [h, m] = el.value.split(':').map(Number);
      if (!el.value || (h === c.hour && m === c.minute)) { dequeue(key); return paintArea(); }
      enqueue(key, { area: 'world', val: el.value, label: `Time of day: ${pad2(c.hour)}:${pad2(c.minute)} to ${el.value}`, edit: { set: ['world', 'time'], value: { hour: h, minute: m } } });
      paintArea();
    });
    const date = new Date(Date.UTC(c.year, c.month - 1, c.day)).toLocaleDateString(undefined, { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
    return `<label class="k-num${q ? ' queued' : ''}"><span class="k-l">Time of day</span><input type="time" data-ctl="${key}" value="${q ? q.val : `${pad2(c.hour)}:${pad2(c.minute)}`}"><small class="faint">In-game date ${esc(date)}</small></label>`;
  }
  function vitals(W) {
    const armour = W.armourMax > 0
      ? K.check({ key: 'world:armour', area: 'world', label: W.armour >= W.armourMax ? `Armour full (${W.armour})` : `Fill the armour: ${W.armour} to ${W.armourMax}`, done: W.armour >= W.armourMax,
        text: `Armour filled to ${W.armourMax}`, put: () => ({ set: ['world', 'armour'], value: 'full' }) })
      : '<p class="faint">No armour to fill: the character wearing a vest has armour. Vests are in the Character area.</p>';
    return K.panel('Time and health', '', `<div class="w-row">${clock(W)}
      ${K.num({ key: 'world:health', area: 'world', label: 'Health', value: W.health, min: 1, max: W.healthMax, maxLabel: `Full (${W.healthMax})`, put: (v) => ({ set: ['world', 'health'], value: v }), text: (a, b) => `Health: ${a} to ${b}` })}</div>${armour}`);
  }

  // ---- the map's fog ----
  function fog(F) {
    if (F.problem) return K.panel('Map', '', K.note(`The map can't be changed in this save: ${esc(F.problem)}.`));
    const known = F.mapTotal - F.missing;
    const leave = F.namedRegions.filter((r) => !r.revealed && !r.visited);
    const opts = [['', 'Keep the map as it is'], ['known', 'Reveal the whole map'],
      ...leave.map((r) => [`leave:${r.key}`, `Reveal all but ${r.name}${r.key === F.leaveDefault ? ' (suggested)' : ''}`])];
    const sel = K.select({ key: 'world:fog', area: 'world', label: 'Reveal', value: '', options: opts, exp: F.risk !== 'tested',
      put: (v) => ({ set: ['world', 'fog'], value: v === 'known' ? 'known' : { leave: v.slice(6) } }),
      text: (_, v) => (v === 'known' ? 'Map: reveal everything' : `Map: reveal all but ${leave.find((r) => `leave:${r.key}` === v)?.name}`) });
    const pct = F.mapTotal ? Math.round((known / F.mapTotal) * 100) : 0;
    return K.panel('Map', `${known.toLocaleString()} of ${F.mapTotal.toLocaleString()} map pieces revealed`, `
      <div class="w-meter" aria-hidden="true"><span style="width:${pct}%"></span></div>
      ${K.figs([['Named areas', `${F.namedRegions.filter((r) => r.revealed).length} of ${F.namedRegions.length}`], ['Visited', String(F.visited)], ['Still covered', F.missing.toLocaleString()]])}
      ${sel}<p class="faint">Leaving one area covered lets you discover it yourself; an area you've visited can't be left. Fog can't be put back once revealed.</p>`);
  }

  // ---- radio ----
  function radio(R) {
    const locked = R.lockedMusic + R.lockedTalk;
    const opts = [['', 'Keep'], ...(R.lockedMusic ? [['music', `Unlock the music tracks (${R.lockedMusic})`]] : []), ...(locked ? [['all', `Unlock everything, talk shows too (${locked})`]] : [])];
    const rows = R.stations.map((s) => `<li><span>${esc(s.name || `Station ${s.id}`)}${s.talk ? ' <small class="faint">talk</small>' : ''}</span><span class="faint">${s.locked ? `${s.locked} of ${s.rows} locked` : `${s.rows} unlocked`}</span></li>`).join('');
    return K.panel('Radio', locked ? `${locked} story tracks locked` : 'nothing locked', `<ul class="w-list">${rows}</ul>
      ${locked ? K.select({ key: 'world:radio', area: 'world', label: 'Tracks', value: '', options: opts, exp: R.risk !== 'tested',
        put: (v) => ({ set: ['world', 'radio'], value: { unlock: v } }), text: (_, v) => (v === 'all' ? 'Radio: unlock every track' : 'Radio: unlock the music tracks') }) : ''}
      <p class="faint">Only the story-gated tracks the save lists can be turned on; ordinary songs are always there. VCRR's talk episodes lock again after they air.</p>`);
  }

  // ---- phone contacts ----
  function contacts(C) {
    if (C.problem) return K.panel('Phone contacts', '', K.note(`Can't be changed in this save: ${esc(C.problem)}.`));
    const phones = (p) => p.map((w) => chars[w] || w).join(' and ');
    const restore = C.restore.length ? `<h4 class="w-h">Taken off the phones by the story</h4>${K.pick({ key: 'world:contacts:restore', area: 'world', all: 'Put them all back',
      items: C.restore.map((c) => ({ id: c.id, label: c.name, sub: phones(c.phones || []) })), exp: C.risk !== 'tested', put: (ids) => ({ merge: ['world', 'contacts'], value: { restore: ids } }),
      text: (c) => `Contacts put back on the phones: ${c.length > 3 ? `${c.length} of them` : c.map((x) => x.label).join(', ')}` })}` : '';
    const add = C.add.length ? `<h4 class="w-h">Not on the phones yet</h4>${K.pick({ key: 'world:contacts:add', area: 'world', all: 'Add them all', cols: 200,
      items: C.add.map((c) => ({ id: c.id, label: c.name, sub: phones(c.phones || []) })), exp: C.risk !== 'tested', put: (ids) => ({ merge: ['world', 'contacts'], value: { add: ids } }),
      text: (c) => `Contacts added to the phones: ${c.length > 3 ? `${c.length} of them` : c.map((x) => x.label).join(', ')}` })}` : '';
    return K.panel('Phone contacts', `${C.onPhones} of ${C.contacts} on the phones`, `${restore}${add}${!restore && !add ? '<p class="muted">Every contact Save Garage knows is on the phones.</p>' : ''}
      <p class="faint">Adding a contact before the story introduces them can spoil who they are.</p>`, { exp: C.risk !== 'tested' });
  }

  function render(r) {
    return `${K.part(r, 'teleport', 'Where you load in', teleport)}
      <div class="cols w-cols">${K.part(r, 'world', 'Time and health', vitals)}${K.part(r, 'fog', 'Map', fog)}</div>
      <div class="cols w-cols">${K.part(r, 'radio', 'Radio', radio)}${K.part(r, 'contacts', 'Phone contacts', contacts)}</div>`;
  }

  document.addEventListener('toggle', (e) => { if (e.target.classList?.contains('tp-custom')) TP.open = e.target.open ? 'open' : ''; }, true);
  edArea({ id: 'world', name: 'World', parts: ['teleport', 'world', 'fog', 'radio', 'contacts'], render });
})();
