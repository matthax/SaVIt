/* The Garage area of the Edit tab (garage.mjs, edits.garage): the cars the save has, with their plates, performance
   upgrades, owner, spot, tracker and red tag, or taken out; garages and other properties given; cars added from the
   catalogue, edition cars, and the game's standout vehicles put in free indoor spots. Most of it is experimental in
   Save Garage, and some of it only runs with its "experimental" switch, which here is the switch at the top. */
'use strict';
(() => {
  const G = { cls: null, open: new Set(), find: {}, ps: {}, psFrom: {}, mc: {}, mcFrom: {} };
  const WHY = { not_parked: 'only for a car parked in a garage', layout: "its rows aren't laid out as the game writes them", impounded: 'impounded',
    parking: "in a safehouse's parking: needs experimental edits", no_record: 'it has no record', share_not_parked: 'only for a parked car' };
  const why = (w) => WHY[w] || String(w || '').replace(/_/g, ' ');
  // plates Save Garage can change but hasn't seen the game keep (read()'s plateTested false), by plateWhy
  const PLATE_UNTESTED = {
    no_plate: 'The save holds no plate for this car (the game’s placeholder), so the game picks one when it comes out. Setting one here isn’t tested in the game yet.',
    street_record: 'The game sometimes saves this car’s plate as its placeholder instead. Changing it isn’t tested in the game yet, and the new plate may not stay.' };
  const carId = (v) => (v.key ? v.key : `guid:${v.guid}`);
  const EXP_KEY = 'gr:exp';
  const expOn = () => !!queued(EXP_KEY);
  // a garage edit: its ops, plus the experimental switch when the piece needs it
  const ops = (o) => (Array.isArray(o) ? o : [o]);
  let R = null;

  CTL.set('gr', (el, ev) => {
    const d = el.dataset;
    if (ev.type === 'click' && d.cls !== undefined) { G.cls = d.cls || null; return paintArea(); }
    if (ev.type === 'change' && d.exp) {
      if (el.checked) enqueue(EXP_KEY, { area: 'garage', exp: true, val: true, label: 'Garage: experimental edits allowed', edit: { merge: ['garage'], value: { experimental: true } } });
      else { dequeue(EXP_KEY); for (const [k, x] of pend()) if (x.area === 'garage' && x.needsExp) dequeue(k); }
      paintBar(); return paintArea();
    }
  });
  // plates: typed, upper-cased, checked as the game allows them, queued on change
  CTL.set('gr-plate', (el, ev) => {
    if (ev.type === 'input') { el.value = el.value.toUpperCase(); el.setCustomValidity(''); return; }
    if (ev.type !== 'change') return;
    const v = R.garage.vehicles.find((x) => carId(x) === el.dataset.car), k = `gr:plate:${carId(v)}`, to = el.value.trim();
    if (!to || to === v.plate) { dequeue(k); if (v.plateReverts) paintArea(); paintBar(); return; }
    if (!/^([A-Z0-9]{1,3} [A-Z0-9]{1,3}|[A-Z0-9]{1,8})$/.test(to) || to === 'BOB RU') { el.setCustomValidity('Up to 8 letters and digits, or two groups of up to 3 with a space'); el.reportValidity(); return; }
    enqueue(k, { area: 'garage', exp: v.plateTested === false, val: to, label: `${v.label}: plate ${v.plate || 'none'} to ${to}`, edit: { push: ['garage', 'plates'], value: { key: v.key, from: v.plate || '', to } } });
    if (v.plateReverts) paintArea();   // the blank-ending warning goes once a plate that stays is queued
    paintBar();
  });
  CTL.set('gr-move', (el, ev) => {
    if (ev.type !== 'change') return;
    const v = R.garage.vehicles.find((x) => carId(x) === el.dataset.car), k = `gr:move:${carId(v)}`;
    if (!el.value) dequeue(k);
    else enqueue(k, { area: 'garage', exp: true, needsExp: true, val: el.value, label: `${v.label}: moved to ${spotName(el.value)}`, edit: { push: ['garage', 'moves'], value: { key: carId(v), to: el.value } } });
    paintArea();
  });
  CTL.set('gr-owner', (el, ev) => {
    if (ev.type !== 'change') return;
    const v = R.garage.vehicles.find((x) => carId(x) === el.dataset.car), k = `gr:owner:${carId(v)}`;
    if (el.value === (v.owner || 'shared')) dequeue(k);
    else enqueue(k, { area: 'garage', exp: true, needsExp: true, val: el.value, label: `${v.label}: registered to ${el.value === 'shared' ? 'both' : chars[el.value]}`, edit: { push: ['garage', 'owners'], value: { key: carId(v), owner: el.value } } });
    paintArea();
  });
  // one-click actions on a car: remove, untrack, untag, an upgrade
  CTL.set('gr-act', (el, ev) => {
    if (ev.type !== 'click' && ev.type !== 'change') return;
    const d = el.dataset, v = R.garage.vehicles.find((x) => carId(x) === d.car);
    const k = `gr:${d.act}:${carId(v)}${d.up ? `:${d.up}` : ''}`;
    if (queued(k)) dequeue(k);
    else {
      const A = {
        remove: [`${v.label}: taken out of the save`, { push: ['garage', 'remove'], value: carId(v) }],
        untrack: [`${v.label}: tracker taken out`, { push: ['garage', 'untrack'], value: v.key }],
        untag: [`${v.label}: red tag cleared`, { push: ['garage', 'untag'], value: v.key }],
        upgrade: [`${v.label}: ${d.label} fitted`, { push: ['garage', 'upgrades'], value: { key: v.key, add: [d.up] } }],
      }[d.act];
      if (d.act === 'remove') dropCar(v);                       // a car taken out takes its other queued edits with it
      enqueue(k, { area: 'garage', exp: true, needsExp: d.act === 'untag' || (d.act === 'untrack' && v.trackerExp), val: true, label: A[0], edit: A[1] });
    }
    paintArea();
  });
  // every queued edit of one car (its plate, mods, lights, spec, upgrades, move, owner, removal or replacement)
  const dropCar = (v) => { for (const [k, x] of [...pend()]) if (x.area === 'garage' && k.startsWith('gr:') && k.split(':').slice(2).join(':').startsWith(carId(v))) dequeue(k); };

  // ---- replace a parked car with another model (garage.replace): the car goes, the model takes its spot through the
  // ordinary add path (its own record, trunk and plate, and every add check)
  CTL.set('gr-rep', (el, ev) => {
    const d = el.dataset, v = R.garage.vehicles.find((x) => carId(x) === d.car), k = `gr:replace:${carId(v)}`;
    if (ev.type === 'input' && d.find !== undefined) { G.find[carId(v)] = el.value; return paintFind(v, el); }
    if (ev.type !== 'click') return;
    if (d.act === 'undo') { dequeue(k); return paintArea(); }
    const c = R.garage.catalogue.find((x) => x.model === d.model);
    if (!c) return;
    dropCar(v);
    enqueue(k, { area: 'garage', exp: true, needsExp: c.tag === 'garage_unseen', val: d.model, label: `${v.label}: replaced by the ${c.label}`, edit: { push: ['garage', 'replace'], value: { key: carId(v), model: d.model } } });
    G.find[carId(v)] = '';
    paintArea();
  });
  // the search's results are repainted on their own, so typing keeps the input's focus
  function paintFind(v, input) {
    const box = input.closest('.gr-fold')?.querySelector('.gr-found');
    if (box) box.innerHTML = found(v, R.garage);
  }
  function found(v, g) {
    const f = (G.find[carId(v)] || '').trim().toLowerCase(), exp = expOn();
    if (f.length < 2) return '<p class="faint">Type two letters or more of a model’s name.</p>';
    const hits = g.catalogue.filter((c) => c.model !== v.model && !HIDE.test(c.reason || '') && c.tag !== 'edition' && `${c.label} ${c.name} ${c.class}`.toLowerCase().includes(f)).slice(0, 30);
    if (!hits.length) return '<p class="muted">No model matches.</p>';
    return `<ul class="gr-hits">${hits.map((c) => { const lock = c.tag === 'garage_unseen' && !exp;
      return `<li><button type="button" class="small quiet" data-ctl="gr-rep" data-car="${esc(carId(v))}" data-model="${c.model}" ${lock ? 'disabled title="Never parked in a game save: turn on experimental garage edits"' : ''}>${esc(c.label)}<small class="faint"> ${esc(c.class)}${c.tag === 'garage_unseen' ? ', never parked in a game save' : ''}${c.crashWarn ? ', reported to crash the game' : ''}</small></button></li>`; }).join('')}</ul>`;
  }
  function replace(v, g) {
    const q = queued(`gr:replace:${carId(v)}`), fold = `rep:${carId(v)}`;
    if (q) {
      const c = g.catalogue.find((x) => x.model === q.val);
      return `<p class="gr-rep-q">Being replaced by the <b>${esc(c?.label || q.val)}</b> in this spot. <button type="button" class="small quiet" data-ctl="gr-rep" data-car="${esc(carId(v))}" data-act="undo">Keep the ${esc(v.label)}</button></p>`;
    }
    return `<details class="gr-fold" data-ctl="gr-fold" data-fold="${esc(fold)}" ${G.open.has(fold) ? 'open' : ''}><summary>Replace with another model</summary>
      <p class="faint">The ${esc(v.label)} and everything under it go; the model you pick takes this spot with its own trunk, a fresh plate and its stock parts.</p>
      <input type="search" placeholder="Search models" value="${esc(G.find[carId(v)] || '')}" data-ctl="gr-rep" data-find data-car="${esc(carId(v))}" aria-label="Search a model to replace the ${esc(v.label)} with">
      <div class="gr-found">${found(v, g)}</div></details>`;
  }

  // the mod shop (garagemods): one queued edit per car holding every slot it changes, {slot: part hex | null (none)}
  CTL.set('gr-mod', (el, ev) => {
    if (ev.type !== 'change') return;
    const v = R.garage.vehicles.find((x) => carId(x) === el.dataset.car), slot = el.dataset.slot, k = `gr:mods:${carId(v)}`;
    const set = { ...(queued(k)?.val || {}) }, now = v.mods.slots[slot]?.part ?? null, to = el.value || null;
    if (to === now) delete set[slot]; else set[slot] = to;
    putMods(v, set);
    const sw = { ...(queued(`gr:swap:${carId(v)}`)?.val || {}) };   // the slot is a mod pick now, not a part from another car
    if (Object.hasOwn(sw, slot)) { delete sw[slot]; putSwaps(v, sw); }
    paintArea();
  });
  // one queued edit per car for its mod-shop picks ({slot: part|null}) and one for its parts from other cars
  // ({slot: {part, name, grade, from}}); an empty set takes the edit out
  function putMods(v, set) {
    const k = `gr:mods:${carId(v)}`, n = Object.keys(set).length;
    if (!n) return dequeue(k);
    enqueue(k, { area: 'garage', exp: true, needsExp: true, val: set, label: `${v.label}: ${n === 1 ? 'a mod slot' : `${n} mod slots`} changed`, edit: { push: ['garage', 'mods'], value: { key: v.key, set } } });
  }
  function putSwaps(v, sw) {
    const k = `gr:swap:${carId(v)}`, ps = Object.entries(sw);
    if (!ps.length) return dequeue(k);
    enqueue(k, { area: 'garage', exp: true, needsExp: true, val: sw, label: `${v.label}: ${ps.length === 1 ? `${ps[0][1].name} from another car` : `${ps.length} parts from other cars`}`,
      edit: { push: ['garage', 'partSwaps'], value: { key: v.key, set: Object.fromEntries(ps.map(([sl, x]) => [sl, x.part])) } } });
  }

  // ---- parts from other cars (garage.partSwaps, Save Garage's PARTS FROM OTHER CARS; experimental, not tested on a
  // PS5): pick a car to take parts from, then a part for any slot this car has, each graded by the engine (fits: the car
  // has the slot and the bones the part hangs on; may not show: the slot, but its mount isn't known on this car)
  const psCat = (model, donor) => {
    const k = `${model}|${donor || ''}`;
    if (G.ps[k] === undefined) {
      G.ps[k] = null;
      api('GET', `/api/sg/partswap?model=${model}${donor ? `&donor=${donor}` : ''}`).then((r) => { G.ps[k] = r; }, (e) => { G.ps[k] = { error: e.message }; }).finally(paintArea);
    }
    return G.ps[k];
  };
  const GRADE = { fits: 'fits', mayNotShow: 'may not show' };
  CTL.set('gr-ps', (el, ev) => {
    if (ev.type !== 'change') return;
    const d = el.dataset, v = R.garage.vehicles.find((x) => carId(x) === d.car);
    if (d.from !== undefined) { G.psFrom[carId(v)] = el.value; return paintArea(); }
    const sw = { ...(queued(`gr:swap:${carId(v)}`)?.val || {}) }, from = G.psFrom[carId(v)];
    if (!el.value) delete sw[d.slot];
    else {
      const p = (psCat(v.model, from)?.parts || []).find((x) => x.slot === d.slot && x.part === el.value);
      sw[d.slot] = { part: el.value, name: p?.name || `Part ${el.value}`, grade: p?.grade || null, from };
      const set = { ...(queued(`gr:mods:${carId(v)}`)?.val || {}) };   // the slot is a part from another car now
      if (Object.hasOwn(set, d.slot)) { delete set[d.slot]; putMods(v, set); }
    }
    putSwaps(v, sw);
    paintArea();
  });
  function partSwap(v, g) {
    const cat = psCat(v.model), id = carId(v), sw = queued(`gr:swap:${id}`)?.val || {}, exp = expOn();
    if (!cat) return '<p class="faint">Loading the parts other cars have…</p>';
    if (cat.error) return '';                                       // a model without such slots
    const label = (m) => g.catalogue.find((c) => c.model === m)?.label || cat.donors.find((x) => x.model === m)?.label || m;
    const from = G.psFrom[id] || '', dc = from ? psCat(v.model, from) : null;
    const dis = exp ? '' : 'disabled title="Turn on experimental garage edits"';
    const picked = Object.entries(sw).map(([sl, x]) => `<li>${esc(cat.slots.find((s) => s.slot === sl)?.label || sl)}: <b>${esc(x.name)}</b> <span class="faint">from the ${esc(label(x.from))}${x.grade === 'mayNotShow' ? ', may not show' : ''}</span></li>`).join('');
    let parts = '';
    if (from && !dc) parts = '<p class="faint">Loading its parts…</p>';
    else if (dc?.parts) {
      const by = new Map();
      for (const p of dc.parts) if (p.grade !== 'unsupported') { if (!by.has(p.slot)) by.set(p.slot, []); by.get(p.slot).push(p); }
      const cant = dc.parts.filter((p) => p.grade === 'unsupported').length;
      parts = `<div class="gr-mods">${cat.slots.filter((s) => by.has(s.slot)).map((s) => `<label class="gr-mod${sw[s.slot] ? ' queued' : ''}"><span class="faint">${esc(s.label)}</span>
        <select data-ctl="gr-ps" data-car="${esc(id)}" data-slot="${esc(s.slot)}" ${dis}><option value="">Leave it</option>${by.get(s.slot).map((p) => `<option value="${p.part}" ${sw[s.slot]?.part === p.part ? 'selected' : ''}>${esc(p.name || `Part ${p.part}`)} (${GRADE[p.grade] || p.grade})</option>`).join('')}</select></label>`).join('') || '<p class="muted">None of its parts go in a slot this car has.</p>'}</div>
        ${cant ? `<p class="faint">${plural(cant, 'part', 'parts')} of the ${esc(label(from))} ${cant === 1 ? 'is' : 'are'} for slots this car doesn’t have, so ${cant === 1 ? 'it isn’t' : 'they aren’t'} offered.</p>` : ''}`;
    }
    return `<div class="gr-ps"><h5>Parts from other cars ${expPill()}</h5>
      <p class="faint">${esc(cat.note)} “Fits” means this car has the slot and the mounts the part hangs on; “may not show” means it has the slot, but the mount isn’t known on this car.</p>
      ${picked ? `<ul class="gr-ps-q">${picked}</ul>` : ''}
      <label class="gr-sel"><span class="faint">Take parts from</span><select data-ctl="gr-ps" data-from data-car="${esc(id)}" ${dis}><option value="">Pick a car</option>${cat.donors.map((x) => `<option value="${x.model}" ${x.model === from ? 'selected' : ''}>${esc(x.label)} (${x.fits} of ${plural(x.parts, 'part', 'parts')} fit)</option>`).join('')}</select></label>
      ${parts}</div>`;
  }
  // a car's folds (the mod shop, Merge Cars) stay open across repaints
  CTL.set('gr-fold', (el, ev) => {
    if (ev.type !== 'toggle') return;
    const f = el.dataset.fold, was = G.open.has(f);
    if (el.open) G.open.add(f); else G.open.delete(f);
    if (el.open && !was && /^(mods|mm):/.test(f)) paintArea();    // what they list loads when they open
  });

  // ---- Merge Cars (garage.mmSwaps): Save Garage's My Mods, a feature by expcodes; experimental, largely untested on a
  // console. Parts of any car put on this one, or its own parts taken off. Save Garage picks them in its 3D viewer;
  // here they're listed by slot, from the slot data the swap uses. One queued edit per car:
  // {put: {part: {name, slot, label, from, fit}}, drop: {part: {name, label}}}.
  const mcCat = (v, donor) => {
    const k = donor ? `${v.model}|${donor}` : `${carId(v)}|${v.mods.words.join('')}`;
    if (G.mc[k] === undefined) {
      G.mc[k] = null;
      const q = donor ? `&donor=${donor}` : `&words=${v.mods.words.join(',')}`;
      api('GET', `/api/sg/mergecars?model=${v.model}${q}`).then((r) => { G.mc[k] = r; }, (e) => { G.mc[k] = { error: e.message }; }).finally(paintArea);
    }
    return G.mc[k];
  };
  function putMerge(v, m) {
    // a part put on takes the place of what the car has in that slot (as Save Garage's pmWords does)
    const k = `gr:mm:${carId(v)}`, put = Object.keys(m.put);
    const drop = [...new Set([...Object.keys(m.drop), ...Object.values(m.put).flatMap((x) => (x.replaces || []).map((r) => r.part))])].filter((w) => !put.includes(w));
    if (!put.length && !drop.length) return dequeue(k);
    const what = [put.length ? `${plural(put.length, 'part', 'parts')} put on` : '', drop.length ? `${plural(drop.length, 'part', 'parts')} taken off` : ''].filter(Boolean).join(', ');
    enqueue(k, { area: 'garage', exp: true, val: m, label: `${v.label}: Merge Cars, ${what}`, edit: { push: ['garage', 'mmSwaps'], value: { key: v.key, put, drop } } });
  }
  CTL.set('gr-mm', (el, ev) => {
    if (ev.type !== 'change') return;
    const d = el.dataset, v = R.garage.vehicles.find((x) => carId(x) === d.car), id = carId(v);
    if (d.from !== undefined) { G.mcFrom[id] = el.value; return paintArea(); }
    const q = queued(`gr:mm:${id}`)?.val, m = { put: { ...(q?.put || {}) }, drop: { ...(q?.drop || {}) } };
    if (d.drop) {
      const p = (mcCat(v)?.onCar || []).find((x) => x.part === d.drop);
      if (el.checked) m.drop[d.drop] = { name: p?.name || `Part ${d.drop}`, label: p?.label || '' }; else delete m.drop[d.drop];
    } else if (d.put) {
      const from = G.mcFrom[id], dc = mcCat(v, from), p = (dc?.parts || []).find((x) => x.part === d.put);
      if (el.checked && p) {
        for (const [w, x] of Object.entries(m.put)) if (x.slot === p.slot) delete m.put[w];   // one part a slot: the game keeps one
        const replaces = (mcCat(v)?.onCar || []).filter((x) => x.slot === p.slot && x.part !== p.part).map((x) => ({ part: x.part, name: x.name || `Part ${x.part}` }));
        m.put[p.part] = { name: p.name || `Part ${p.part}`, slot: p.slot, label: p.label, fit: p.fit, replaces, from: mcCat(v)?.donors.find((x) => x.model === from)?.label || from };
      } else delete m.put[d.put];
    }
    putMerge(v, m);
    paintArea();
  });
  function mergeCars(v) {
    const id = carId(v), fold = `mm:${id}`, m = queued(`gr:mm:${id}`)?.val || { put: {}, drop: {} };
    const n = Object.keys(m.put).length + Object.keys(m.drop).length;
    const head = `<summary>Merge Cars: parts of any car${n ? `, ${n} changing` : ''} ${expPill('Save Garage’s My Mods, by expcodes: largely untested on a console')}</summary>`;
    if (!G.open.has(fold)) return `<details class="gr-fold" data-ctl="gr-fold" data-fold="${esc(fold)}">${head}</details>`;
    const cat = mcCat(v);
    let body;
    if (!cat) body = '<p class="faint">Loading every car’s parts…</p>';
    else if (cat.error) body = `<p class="muted">${esc(cat.error)}</p>`;
    else {
      const own = cat.onCar.filter((x) => x.slot), mine = new Map(own.map((x) => [x.slot, x]));   // what each slot holds now
      const row = (attr, on, title, sub) => `<label class="pick-row"><input type="checkbox" data-ctl="gr-mm" data-car="${esc(id)}" ${attr} ${on ? 'checked' : ''}><span><b>${esc(title)}</b><small>${esc(sub)}</small></span></label>`;
      const sections = (list, rowOf) => {
        const by = new Map();
        for (const x of list) { if (!by.has(x.label)) by.set(x.label, []); by.get(x.label).push(x); }
        return [...by].map(([lab, xs]) => `<div class="pick-sec${xs.length > 4 ? ' wide' : ''}"><h4 class="pick-group">${esc(lab)}</h4><div class="pick-sec-rows">${xs.map(rowOf).join('')}</div></div>`).join('');
      };
      const onCar = own.length ? `<h5>On this car <span class="faint">tick to take a part off</span></h5><div class="pick-grid" style="--cols:230px">${sections(own, (x) => row(`data-drop="${x.part}"`, m.drop[x.part], x.name || `Part ${x.part}`, x.fromLabel ? `from the ${x.fromLabel}` : x.part))}</div>` : '';
      const from = G.mcFrom[id] || '', dc = from ? mcCat(v, from) : null;
      let parts = '';
      if (from && !dc) parts = '<p class="faint">Loading its parts…</p>';
      else if (dc?.error) parts = `<p class="muted">${esc(dc.error)}</p>`;
      else if (dc?.parts) {
        parts = dc.parts.length ? `<div class="pick-grid" style="--cols:230px">${sections(dc.parts, (p) => row(`data-put="${p.part}"`, m.put[p.part],
          p.name || `Part ${p.part}`, [mine.get(p.slot) ? `takes the place of ${mine.get(p.slot).name || mine.get(p.slot).part}${mine.get(p.slot).fromLabel ? ` (the ${mine.get(p.slot).fromLabel}’s)` : ''}` : p.fit === 'slot' ? 'goes in an empty slot' : '', p.fit === 'extra' ? 'a slot this car doesn’t have: may not show' : ''].filter(Boolean).join('; ')))}</div>` : '<p class="muted">It has no parts this car doesn’t have already.</p>';
      }
      const picked = [...Object.entries(m.put).map(([w, x]) => `<li>${esc(x.label)}: <b>${esc(x.name)}</b> <span class="faint">from the ${esc(x.from)}${x.replaces?.length ? `, in place of ${esc(x.replaces.map((r) => r.name).join(' and '))}` : ''}${x.fit === 'extra' ? ', may not show' : ''}</span></li>`),
        ...Object.entries(m.drop).map(([w, x]) => `<li>${esc(x.label)}: <b>${esc(x.name)}</b> <span class="faint">taken off</span></li>`)].join('');
      body = `<p class="faint">Put parts of other cars on this one, or take its own parts off. Save Garage picks these in a 3D viewer; Savit lists them by slot.
          One part a slot: a part put on takes the place of what the car has in that slot. A part for a slot this car’s model doesn’t have may not show in the game.
          Merge Cars is a feature by expcodes (github.com/expcodes/save-garage), ported into Save Garage.</p>
        ${picked ? `<ul class="gr-ps-q">${picked}</ul>` : ''}${onCar}
        <h5>Add parts</h5><label class="gr-sel"><span class="faint">Take parts from</span><select data-ctl="gr-mm" data-from data-car="${esc(id)}"><option value="">Pick a car</option>${cat.donors.map((x) => `<option value="${x.model}" ${x.model === from ? 'selected' : ''}>${esc(x.label)} (${plural(x.parts, 'part', 'parts')}, ${x.inSlots} for slots this car has)</option>`).join('')}</select></label>
        ${parts}`;
    }
    return `<details class="gr-fold" data-ctl="gr-fold" data-fold="${esc(fold)}" open>${head}${body}</details>`;
  }
  function modShop(v, g) {
    const slots = g.mods.models?.[v.model] || [], set = queued(`gr:mods:${carId(v)}`)?.val || {}, exp = expOn(), fold = `mods:${carId(v)}`;
    if (!slots.length) return '';
    const nm = (h) => g.mods.names?.[h] || `Part ${h}`;
    const sel = (s) => {
      const cur = v.mods.slots[s.slot] || { part: null }, val = Object.hasOwn(set, s.slot) ? set[s.slot] : cur.part;
      const opts = [...new Set([...s.options, ...(cur.part ? [cur.part] : [])])];
      const byGroup = new Map();
      for (const h of opts) { const gr = g.mods.groups?.[h] || ''; if (!byGroup.has(gr)) byGroup.set(gr, []); byGroup.get(gr).push(h); }
      const other = cur.other ? g.catalogue.find((c) => c.model === cur.other)?.label || 'another car' : null;
      const opt = (h) => `<option value="${h}" ${h === val ? 'selected' : ''}>${esc(nm(h))}${s.stock.includes(h) ? ' (stock)' : ''}${other && h === cur.part ? ` (from the ${esc(other)})` : ''}</option>`;
      const body = byGroup.size > 1 ? [...byGroup].map(([gr, hs]) => (gr ? `<optgroup label="${esc(gr.replace(/^uni_/, '').replace(/_/g, ' '))}">${hs.map(opt).join('')}</optgroup>` : hs.map(opt).join(''))).join('') : opts.map(opt).join('');
      const locked = cur.locked ? 'disabled title="Locked: the game ties this part to the car"' : exp ? '' : 'disabled title="Turn on experimental garage edits"';
      return `<label class="gr-mod${Object.hasOwn(set, s.slot) ? ' queued' : ''}"><span class="faint">${esc(s.label)}${s.new ? ' (new)' : ''}</span>
        <select data-ctl="gr-mod" data-car="${esc(carId(v))}" data-slot="${esc(s.slot)}" ${locked}>${s.nullable || val === null ? `<option value="" ${val === null ? 'selected' : ''}>None</option>` : ''}${body}</select></label>`;
    };
    const n = new Set([...Object.keys(set), ...Object.keys(queued(`gr:swap:${carId(v)}`)?.val || {})]).size;
    return `<details class="gr-fold" data-ctl="gr-fold" data-fold="${esc(fold)}" ${G.open.has(fold) ? 'open' : ''}><summary>Mod shop: ${slots.length} slots${n ? `, ${n} changing` : ''} ${expPill()}</summary>
      ${exp ? '' : '<p class="faint">Turn on experimental garage edits at the top to change parts.</p>'}
      <div class="gr-mods">${slots.map(sel).join('')}</div>
      ${slots.some((s) => s.new) && g.mods.newNote ? `<p class="faint">${esc(g.mods.newNote)}</p>` : ''}
      ${G.open.has(fold) ? partSwap(v, g) : ''}</details>`;
  }

  // ---- police: lights and siren of a parked police car (one queued edit per car with what changes), its police spec
  const barName = (n) => String(n || '').replace(/^cmn_siren_/, '').replace(/^roofbar(\d+)_0*(\d+)/, 'Roof bar $1, style $2').replace(/_tinted_rb$/, ', tinted').replace(/_/g, ' ');
  const lightsName = (l) => `${l.colours.split('_').map((c, i) => (i ? c : c[0].toUpperCase() + c.slice(1))).join(' and ')}, ${plural(l.patterns, 'pattern', 'patterns')}`;
  CTL.set('gr-siren', (el, ev) => {
    if (ev.type !== 'change') return;
    const v = R.garage.vehicles.find((x) => carId(x) === el.dataset.car), part = el.dataset.part, k = `gr:siren:${carId(v)}`;
    const ch = { ...(queued(k)?.val || {}) }, now = part === 'sound' ? false : v.siren?.[part] ?? null;
    const to = part === 'sound' ? el.checked : el.value || null;
    if (to === now) delete ch[part]; else ch[part] = to;
    const n = Object.keys(ch).length;
    if (!n) dequeue(k);
    else enqueue(k, { area: 'garage', exp: true, needsExp: true, val: ch, label: `${v.label}: lights and siren changed (${Object.keys(ch).join(', ')})`, edit: { push: ['garage', 'sirens'], value: { key: v.key, ...ch } } });
    paintArea();
  });
  CTL.set('gr-spec', (el, ev) => {
    if (ev.type !== 'change') return;
    const v = R.garage.vehicles.find((x) => carId(x) === el.dataset.car), k = `gr:spec:${carId(v)}`;
    if (el.checked === !!v.policeSpec) dequeue(k);
    else enqueue(k, { area: 'garage', exp: true, needsExp: !v.specTested, val: el.checked, label: `${v.label}: ${el.checked ? 'police spec' : 'back to its base spec'}`, edit: { push: ['garage', 'specs'], value: { key: v.key, police: el.checked } } });
    paintArea();
  });
  function siren(v, g) {
    const kit = g.sirens?.kits?.[v.model], ch = queued(`gr:siren:${carId(v)}`)?.val || {}, exp = expOn(), fold = `siren:${carId(v)}`;
    const cur = (p) => (Object.hasOwn(ch, p) ? ch[p] : v.siren?.[p] ?? null), dis = exp ? '' : 'disabled title="Turn on experimental garage edits"';
    const sel = (part, label, opts) => `<label class="gr-mod${Object.hasOwn(ch, part) ? ' queued' : ''}"><span class="faint">${label}</span><select data-ctl="gr-siren" data-car="${esc(carId(v))}" data-part="${part}" ${opts.length < 2 ? 'disabled title="The only one this model has"' : dis}>
      ${opts.map(([h, t]) => `<option value="${h}" ${h === (cur(part) || '') ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
    const dept = (ds) => (ds.length ? ds.map((d) => g.sirens.departments?.[d] || d).join(', ') : 'No department markings');
    const bars = [['', 'No roof light bar'], ...(g.sirens.options || []).map((o) => [o.hash, barName(o.name)])];
    const n = Object.keys(ch).length;
    return `<details class="gr-fold" data-ctl="gr-fold" data-fold="${esc(fold)}" ${G.open.has(fold) ? 'open' : ''}><summary>Lights and siren${n ? `: ${n} changing` : ''} ${expPill()}</summary>
      ${exp ? '' : '<p class="faint">Turn on experimental garage edits at the top to change them.</p>'}
      <div class="gr-mods">${sel('bar', 'Roof light bar', bars)}
        ${kit ? sel('livery', 'Livery', kit.liveries.map((l) => [l.hash, dept(l.departments)])) : ''}
        ${kit ? sel('lights', 'Light pattern', kit.lights.map((l) => [l.hash, lightsName(l)])) : ''}
        ${kit && kit.sound && v.siren?.sound !== kit.sound ? `<label class="check sm"><input type="checkbox" data-ctl="gr-siren" data-car="${esc(carId(v))}" data-part="sound" ${ch.sound ? 'checked' : ''} ${dis}><span>Give it the siren’s sound</span></label>` : ''}</div></details>`;
  }
  function spec(v) {
    const q = queued(`gr:spec:${carId(v)}`), on = q ? q.val : !!v.policeSpec, dis = v.specTested || expOn() ? '' : 'disabled title="Turn on experimental garage edits: this model’s police spec isn’t tested on a PS5"';
    return `<label class="check sm"><input type="checkbox" data-ctl="gr-spec" data-car="${esc(carId(v))}" ${on ? 'checked' : ''} ${dis}><span>Police spec ${v.specTested ? '<small class="faint">tested on a PS5</small>' : expPill()}</span></label>`;
  }

  // ---- police and emergency looks to add (garage.read's policeLooks): a patrol car's parts on the normal car, a police
  // variant (experimental), or the model's police spec
  const P_GROUP = { police: 'Police looks', slicktop: 'Slicktops (no roof light bar)', fire_ems: 'Fire and EMS', police_spec: 'Police spec' };
  const P_KIND = { police: 'police', ambulance: 'ambulance', fire: 'fire' };
  function policeAdd(g) {
    const exp = expOn(), cat = new Map(g.catalogue.map((c) => [c.model, c]));
    const have = new Set(g.vehicles.map((v) => (v.policeVariant ? `${v.model}:v:${v.policeVariant}` : v.policeLook ? `${v.model}:p` : v.policeSpec ? `${v.model}:s` : '')));
    const keyOf = (l) => (l.policeSpec ? `${l.model}:s` : l.variant ? `${l.model}:v:${l.variant}` : `${l.model}:p`);
    const can = (l) => { const c = cat.get(l.model); return !!c && (l.policeSpec ? !!c.policeSpec : l.variant ? true : !!c.policeLook); };
    const looks = (g.policeLooks || []).filter(can);
    const items = looks.map((l) => ({ id: l.id + (l.policeSpec ? ':s' : ''), label: l.label, group: P_GROUP[l.group] || l.group, done: have.has(keyOf(l)), disabled: l.experimental && !exp,
      sub: [l.modelLabel !== l.label ? l.modelLabel : '', P_KIND[l.kind] && l.kind !== 'police' ? P_KIND[l.kind] : '', l.unmarked ? 'unmarked' : '', l.tested ? 'tested on a PS5' : 'not tested yet', l.experimental ? (exp ? 'experimental' : 'needs experimental edits') : ''].filter(Boolean).join(', ') }))
      .sort((a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label));
    const byId = new Map(looks.map((l) => [l.id + (l.policeSpec ? ':s' : ''), l]));
    return K.panel('Police and emergency', `${looks.length} looks`, `<p class="faint">Patrol cars, slicktops, fire and EMS: the model with its patrol parts, roof light bar and markings, the way Neon Tide's method builds them. Each goes in the next free spot like any added car. Change a parked one's lights and siren under the car.</p>
      ${K.pick({ key: 'gr:police', area: 'garage', items, cols: 260, search: true, empty: 'No police looks for this save.',
        put: (ids) => ids.map((id) => { const l = byId.get(id); return { push: ['garage', 'add'], value: l.policeSpec ? { model: l.model, record: 'donor', policeSpec: true } : { model: l.model, record: 'donor', police: true, ...(l.variant ? { variant: l.variant } : {}) } }; }),
        text: (x) => `Garage: police looks added, ${x.length > 3 ? x.length : x.map((y) => y.label).join(', ')}` })}`, { exp: true });
  }

  const props = () => new Map((R.garage.properties || []).map((p) => [p.id, p]));
  function spotName(id) {
    const [pid, a, n] = String(id).split(':'), p = props().get(pid);
    return `${p?.label || `Property ${pid}`}, ${a === 'ambient' ? `parking ${Number(n) + 1}` : `spot ${Number(a) + 1}`}`;
  }
  const freeSpots = (g, indoor) => (g.spots || []).filter((s) => s.free && (!indoor || !s.ambient) && (expOn() || !s.experimental));

  // ---- the cars the save has
  function car(v, g) {
    const k = (a, up) => `gr:${a}:${carId(v)}${up ? `:${up}` : ''}`;
    const btn = (act, text, on, extra = '') => `<button type="button" class="small ${queued(k(act)) ? '' : 'quiet'}" data-ctl="gr-act" data-act="${act}" data-car="${esc(carId(v))}" aria-pressed="${!!queued(k(act))}" ${extra}>${queued(k(act)) ? on : text}</button>`;
    const where = v.where === 'garage' ? spotName(v.spotId || `${v.property}:${v.spot}`) : v.where === 'storage' ? `In ${v.storage || 'the'} storage` : why(v.where);
    const ups = v.upgradeEdit ? g.upgrades.items.map((u) => {
      const has = v.upgrades.installed.includes(u.id), can = v.upgrades.canAdd.includes(u.id), q = queued(k('upgrade', u.id));
      return `<label class="check sm"><input type="checkbox" data-ctl="gr-act" data-act="upgrade" data-up="${u.id}" data-label="${esc(u.label.toLowerCase())}" data-car="${esc(carId(v))}" ${has || q ? 'checked' : ''} ${has || !can ? 'disabled' : ''}><span>${esc(u.label)}</span></label>`;
    }).join('') : `<small class="faint">Upgrades: ${esc(why(v.upgradeWhy))}</small>`;
    const plate = v.plateEdit ? `<label class="gr-plate"><span class="faint">Plate</span><input type="text" maxlength="8" spellcheck="false" autocomplete="off" value="${esc(queued(k('plate'))?.val || v.plate || '')}" data-ctl="gr-plate" data-car="${esc(carId(v))}" aria-label="Plate of the ${esc(v.label)}">${v.plateTested === false ? expPill(PLATE_UNTESTED[v.plateWhy] || 'Not tested in the game yet') : ''}</label>`
      : `<span class="gr-plate-ro"><span class="faint">Plate</span> <b>${esc(v.plate || 'none')}</b></span>`;
    const plateNotes = v.plateEdit ? [v.plateTested === false && PLATE_UNTESTED[v.plateWhy] ? `<small class="faint">${esc(PLATE_UNTESTED[v.plateWhy])}</small>` : '',
      v.plateReverts && !queued(k('plate')) ? '<small class="warn-text">This plate ends in a blank, so in the game the car shows its own registered plate instead. A plate that ends at the last position stays, for example “AB CD”.</small>' : ''].filter(Boolean) : [];
    // a car moves within its own garage only (Save Garage's MOVING CARS): a free indoor spot there, or a swap with a car
    // that can move too
    const here = g.spots.find((s) => s.id === v.spotId), occ = (s) => g.vehicles.find((x) => x.spotId === s.id);
    const dests = here ? g.spots.filter((s) => s.property === here.property && s.garage === here.garage && !s.ambient && s.id !== here.id && (s.free || occ(s)?.moveEdit)) : [];
    const moves = v.moveEdit && dests.length ? `<select data-ctl="gr-move" data-car="${esc(carId(v))}" aria-label="Move the ${esc(v.label)}" ${expOn() ? '' : 'disabled title="Turn on experimental garage edits"'}><option value="">Leave it here</option>${dests.map((s) => `<option value="${esc(s.id)}" ${queued(k('move'))?.val === s.id ? 'selected' : ''}>${esc(spotName(s.id))}${s.free ? '' : `, swap with the ${esc(occ(s).label)}`}</option>`).join('')}</select>` : '';
    const owner = v.ownerEdit ? `<select data-ctl="gr-owner" data-car="${esc(carId(v))}" aria-label="Who the ${esc(v.label)} is registered to" ${expOn() ? '' : 'disabled title="Turn on experimental garage edits"'}>${[['shared', 'Both'], ['lucia', 'Lucia'], ['jason', 'Jason']].map(([o, t]) => `<option value="${o}" ${(queued(k('owner'))?.val || v.owner || 'shared') === o ? 'selected' : ''}>${t}</option>`).join('')}</select>` : '';
    const removing = !!queued(k('remove')), replacing = !!queued(k('replace'));
    return `<li class="gr-car${removing ? ' gone' : replacing ? ' swapping' : ''}">
      <div class="gr-car-h"><b>${esc(v.label)}</b>${v.owner ? `<span class="chip">${chars[v.owner] || esc(v.owner)}</span>` : ''}${v.policeLook ? '<span class="chip">police look</span>' : ''}${v.appName ? `<span class="chip" title="Its name in the phone app">${esc(v.appName)}</span>` : ''}${v.modded ? '<span class="chip">modded</span>' : ''}${v.heldBack ? '<span class="bad-text">held back: crashed the game on a PS5</span>' : ''}
        <span class="faint">${esc(where)}</span><span class="gr-car-x">${M3.btn('vehicle', v.model, { title: v.label, sub: where, words: v.mods?.words || [] })}${v.tracked && g.vehicles.filter((x) => x.tracked).length === 1 ? '<small class="faint">The only personal vehicle: the game needs one</small>' : btn('remove', 'Take out', 'Taking out')}</span></div>
      <div class="gr-car-b">${plate}<div class="gr-ups">${ups}</div>${owner ? `<label class="gr-sel"><span class="faint">Registered to</span>${owner}</label>` : ''}${moves ? `<label class="gr-sel"><span class="faint">Move to</span>${moves}</label>` : ''}
        ${v.trackerEdit || v.trackerExp ? btn('untrack', `Take out the ${v.trackerKind || ''} tracker`.replace('  ', ' '), 'Tracker coming out') : ''}${v.untagEdit ? btn('untag', 'Clear the red tag', 'Red tag clearing', expOn() ? '' : 'disabled') : ''}${v.specEdit ? spec(v) : ''}${v.shareable ? `<button type="button" class="small quiet" data-ctl="gr-share" data-act="copy" data-car="${esc(carId(v))}">Copy share code</button><button type="button" class="small quiet" data-ctl="gr-share" data-act="file" data-car="${esc(carId(v))}">Save as file</button>` : ''}</div>${plateNotes.length ? `<div class="gr-plate-notes">${plateNotes.join('')}</div>` : ''}
      ${G.vcode?.car === carId(v) ? `<input class="gr-code" readonly value="${esc(G.vcode.code)}" data-ctl="gr-share" data-act="selcode" aria-label="Share code of the ${esc(v.label)}">` : ''}
      ${removing ? '' : queued(k('replace')) ? replace(v, g) : `${v.modEdit ? modShop(v, g) + mergeCars(v) : ''}${v.sirenEdit ? siren(v, g) : ''}${v.where === 'garage' && v.spotId && !v.spotId.includes(':ambient:') && !v.heldBack ? replace(v, g) : ''}`}
      ${v.policeSpec && v.specEdit && !v.modEdit ? `<p class="faint">On its police spec: its mods and lights are locked.${tip('Switch police spec off, apply, change the mods and lights, then switch it back on.')}</p>` : ''}</li>`;
  }
  function cars(g) {
    const vs = g.vehicles || [];
    const help = `Plates, upgrades and mods change only on a car parked in a garage. Taking a car out removes it and its record, nothing else.${g.mods?.note && vs.some((v) => v.modEdit) ? `<br><br>Mod shop: ${esc(g.mods.note)}` : ''}`;
    return K.panel('Your cars', `${vs.length} of ${g.maxVehicles} the save holds`, vs.length ? `<ul class="gr-cars">${vs.map((v) => car(v, g)).join('')}</ul>` : '<p class="muted">No cars yet.</p>', { exp: true, help });
  }

  // ---- properties
  function properties(g) {
    const exp = expOn(), list = g.properties.filter((p) => !p.owned && !p.sold);
    const EXPK = new Set(['safehouse', 'story', 'impound', 'unavailable']), KIND = { garage: 'Garages', edition: 'Edition garages', safehouse: 'Safehouses', story: 'Story properties', unavailable: 'Not on sale in the story', impound: 'Impounds' };
    const items = list.map((p) => ({ id: p.id, label: p.label, group: KIND[p.kind] || p.kind, disabled: EXPK.has(p.kind) && !exp,
      sub: [p.garages?.length ? `${p.garages.length} ${p.garages.length === 1 ? 'garage' : 'garages'}` : '', EXPK.has(p.kind) ? (exp ? 'experimental' : 'needs experimental edits') : '', p.kind === 'edition' ? 'only with that edition' : ''].filter(Boolean).join(', ') }))
      .sort((a, b) => (a.disabled - b.disabled) || a.group.localeCompare(b.group) || a.label.localeCompare(b.label));
    const owned = g.properties.filter((p) => p.owned).length;
    return K.panel('Properties', `${owned} of ${g.properties.length} owned`, `<p class="faint">A garage given here is owned as if bought, with its spots free for the cars below. Its price goes in the ledger as the game writes a purchase.</p>
      ${K.pick({ key: 'gr:props', area: 'garage', items, cols: 260, all: 'Pick all garages', put: (ids) => ({ set: ['garage', 'properties', 'give'], value: ids }),
        text: (x) => `Garage: properties given, ${x.length > 3 ? x.length : x.map((y) => y.label).join(', ')}` })}`, { exp: g.risk !== 'tested' });
  }

  // ---- cars added
  const HIDE = /^(not an ownable vehicle|aircraft or boat)/;
  function adding(g) {
    const exp = expOn(), free = freeSpots(g).length, given = (queued('gr:props')?.val || []).length;
    const cat = g.catalogue.filter((c) => !c.owned && c.tag !== 'edition' && !HIDE.test(c.reason || ''));
    const classes = [...new Set(cat.map((c) => c.class))].sort();
    const shown = G.cls ? cat.filter((c) => c.class === G.cls) : cat;
    const items = shown.map((c) => {
      const unseen = c.tag === 'garage_unseen' && !c.special;
      return { id: c.model, label: c.label, group: unseen ? 'Never parked in a game save (experimental)' : 'Seen in game garages', disabled: unseen && !exp,
        sub: [c.crashWarn ? 'reported to crash the game' : '', c.trunk ? `trunk ${c.trunk}` : '', unseen && !exp ? 'needs experimental edits' : '', c.editionMissing ? 'edition the save lacks' : ''].filter(Boolean).join(', ') };
    }).sort((a, b) => a.group.localeCompare(b.group) * -1 || a.label.localeCompare(b.label));
    const q = (queued('gr:add')?.val || []).length;
    const ed = (g.editionCars || []).filter((e) => !e.owned);
    return K.panel('Add cars', `${free} free ${free === 1 ? 'spot' : 'spots'}${given ? ', plus the garages picked above' : ''}`, `
      <p class="faint">Each car goes in the first free spot, garages before safehouse parking (which needs experimental edits), with its model's own trunk and a fresh plate. A car the save has already is skipped.</p>
      ${q > free && !given ? K.note(`${q} cars picked but only ${free} spots are free: give a garage above, or pick fewer.`, 'warn') : ''}
      ${g.crashWarnText && cat.some((c) => c.crashWarn) ? `<p class="faint">Some models are marked “reported to crash the game”.${tip(esc(g.crashWarnText))}</p>` : ''}
      <nav class="wd-cats" aria-label="Vehicle classes"><button type="button" class="chip${G.cls ? '' : ' on'}" data-ctl="gr" data-cls="">All ${cat.length}</button>${classes.map((c) => `<button type="button" class="chip${G.cls === c ? ' on' : ''}" data-ctl="gr" data-cls="${esc(c)}">${esc(c)} ${cat.filter((x) => x.class === c).length}</button>`).join('')}</nav>
      ${K.pick({ key: 'gr:add', area: 'garage', items, cols: 240, search: true, empty: 'Nothing to add in this class.', put: (ids) => ids.map((m) => ({ push: ['garage', 'add'], value: { model: m } })),
        text: (x) => `Garage: cars added, ${x.length > 3 ? x.length : x.map((y) => y.label).join(', ')}` })}
      ${ed.length ? `<h4 class="wp-h">Edition cars</h4><p class="faint">Each goes in spot 1 of its own edition garage.</p>${K.pick({ key: 'gr:edition', area: 'garage', cols: 260,
        items: ed.map((e) => ({ id: e.model, label: e.label, sub: `${e.edition}, ${e.garageLabel}` })), put: (ids) => ids.map((m) => ({ push: ['garage', 'add'], value: { model: m, edition: true } })),
        text: (x) => `Garage: edition cars added, ${x.map((y) => y.label).join(', ')}` })}` : ''}`, { exp: g.risk !== 'tested' });
  }

  // ---- standout vehicles: each into its own free indoor spot of a garage the save owns
  function standouts(g) {
    const spots = freeSpots(g, true).filter((s) => props().get(s.property)?.kind === 'garage');
    const byModel = new Map(g.catalogue.map((c) => [c.model, c]));
    const items = g.standouts.map((s) => ({ id: `${s.model}:${s.preset}`, label: s.name, group: byModel.get(s.model)?.class || 'Other',
      sub: [s.mission ? "the game's mission version" : '', s.crashWarn ? 'reported to crash the game' : '', s.game ? 'seen in a game save' : ''].filter(Boolean).join(', ') }))
      .sort((a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label));
    const body = !spots.length ? K.note('A standout goes in an indoor spot of a standard garage the save owns already, and none is free here. Buy a garage in the game, or give one above, apply, then come back.')
      : K.pick({ key: 'gr:standout', area: 'garage', items, cols: 260, search: true, max: spots.length, all: `Pick the first ${spots.length}`, exp: true,
        put: (ids) => ids.map((id, i) => { const [model, standout] = id.split(':'); return { push: ['garage', 'add'], value: { model, standout, spot: spots[i].id } }; }),
        text: (x) => `Garage: standout vehicles added, ${x.length > 3 ? x.length : x.map((y) => y.label).join(', ')}` });
    return K.panel('Standout vehicles', `${g.standouts.length} looks; ${spots.length} indoor ${spots.length === 1 ? 'spot' : 'spots'} free`, `<p class="faint">Cars built the way the game builds its showroom, mission and Snapmatic cars: their parts, paint and wheels.</p>${body}`, { exp: true });
  }

  // ---- shared cars (vehicleshare.mjs, Save Garage's SGV1 codes and .sgvehicle.json files; experimental)
  const V_WHY = {
    share_empty: 'Paste a code first, or open a vehicle file.', share_not_code: 'That isn’t a vehicle code: they start with SGV1-.',
    share_outfit_code: 'That’s an outfit code: paste it in the Wardrobe’s Outfit editor.', share_checksum: 'This code doesn’t add up: a character is wrong or missing. Copy the whole code again.',
    share_version: 'Made by a newer version of Savit or Save Garage. Update, then try again.', share_too_long: 'That’s too long to be a vehicle code.',
    share_bad_code: 'The code adds up, but what’s in it isn’t a car.', share_bad_file: 'That isn’t a vehicle file, or it breaks the format’s rules.',
    share_too_big: 'That file is too big: a vehicle file holds at most 40 cars.', share_base_changed: 'Made from a build of this car that Savit has differently: ask for a new code.',
    share_unknown_model: 'A model Savit doesn’t know.', model_held_back: 'This model crashed the game on a PS5, so it’s held back.',
    share_edition_car: 'An edition car: it only goes in its own edition garage.', share_edition_missing: 'An edition car of an edition this save doesn’t have.',
    share_tracker: 'It carries a tracker, which a shared car never does.', share_wrong_part: 'It has a part that isn’t this model’s.', share_foreign_row: 'It has a row the game never puts under a car.',
    share_not_parked: 'Only a car parked in a garage can be shared.', read_only: 'This car can’t be shared.', share_no_record: 'This car has no record to share.',
    record_shared: 'Its record is shared with another car.', share_unsupported: 'This car has something a code can’t carry.', stale_item: 'That car isn’t in the save any more: reload.',
    vehicle_active: 'It’s the car you’re using in the game: park it in a garage, save, and share it then.', bad_spot: 'That spot isn’t in this save.',
    garage_layout: 'This save’s garage isn’t laid out the way Savit knows.', bad_request: 'Savit couldn’t read that request: reload and try again.',
  };
  const vWhy = (m) => V_WHY[m] || String(m || '').replace(/_/g, ' ');
  CTL.set('gr-share', (el, ev) => {
    const d = el.dataset;
    if (ev.type === 'input' && d.paste !== undefined) { G.vpaste = el.value; return; }
    if (ev.type === 'input' && d.f === 'plate') { el.value = el.value.toUpperCase(); el.setCustomValidity(''); return; }
    if (ev.type === 'change' && d.file !== undefined) {
      const f = el.files?.[0]; if (!f) return;
      if (f.size > 1024 * 1024) { G.vimp = { src: S.sel.slot, cars: [], err: vWhy('share_too_big') }; return paintArea(); }
      f.text().then((txt) => vImport({ file: txt }));
      return;
    }
    if (ev.type === 'change' && d.i !== undefined) { const o = G.vimp?.cars[+d.i]; if (o) { o.pick = { ...(o.pick || {}), [d.f]: el.value }; } return; }
    if (ev.type !== 'click') return;
    if (d.act === 'read') return vImport({ code: G.vpaste || '' });
    if (d.act === 'file') {
      const v = R.garage.vehicles.find((x) => carId(x) === d.car);
      api('POST', '/api/sg/vehicle-export', { src: `slot:${S.sel.slot}`, key: v.key }).then((r) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([r.file], { type: 'application/json' }));
        a.download = `${(v.appName || v.label).normalize('NFKD').replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'car'}.sgvehicle.json`;
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        toast(`The ${v.label} saved as a vehicle file.`);
      }).catch((e) => toast(`Can’t share the ${v.label}: ${vWhy(e.message)}`, { err: true }));
      return;
    }
    if (d.act === 'copy') {
      const v = R.garage.vehicles.find((x) => carId(x) === d.car);
      api('POST', '/api/sg/vehicle-export', { src: `slot:${S.sel.slot}`, key: v.key }).then((r) => {
        G.vcode = { car: carId(v), code: r.code }; paintArea();
        return navigator.clipboard?.writeText(r.code).then(() => toast(`Share code for the ${v.label} copied (${r.code.length.toLocaleString()} characters).`), () => toast('Select the code under the car and copy it.'));
      }).catch((e) => toast(`Can’t share the ${v.label}: ${vWhy(e.message)}`, { err: true }));
      return;
    }
    if (d.act === 'selcode') { el.select(); return; }
    if (d.act === 'put') {
      const o = G.vimp?.cars[+d.i]; if (!o) return;
      const pk = o.pick || {}, to = pk.to || 'auto', plate = (pk.plate || '').trim().toUpperCase(), name = [pk.n1 ?? o.car.name[0], pk.n2 ?? o.car.name[1]];
      if (plate && (!/^([A-Z0-9]{1,3} [A-Z0-9]{1,3}|[A-Z0-9]{1,8})$/.test(plate) || plate === 'BOB RU')) {
        const box = el.closest('.gr-sh')?.querySelector('input[data-f="plate"]');
        if (box) { box.setCustomValidity('Up to 8 letters and digits, or two groups of up to 3 with a space'); box.reportValidity(); }
        return;
      }
      const entry = { car: o.car, ...(to.startsWith('spot:') ? { spot: to.slice(5) } : to.startsWith('replace:') ? { replace: to.slice(8) } : {}), ...(plate ? { plate } : {}),
        ...(name[0] !== o.car.name[0] || name[1] !== o.car.name[1] ? { name } : {}) };
      const n = (G.sharedN = (G.sharedN || 0) + 1), lab = o.label || o.summary.label || o.check?.label || 'a shared car';
      const where = to.startsWith('spot:') ? spotName(to.slice(5)) : to.startsWith('replace:') ? `in place of the ${R.garage.vehicles.find((x) => carId(x) === to.slice(8))?.label || 'car'}` : 'the next free spot';
      enqueue(`gr:shared:${n}`, { area: 'garage', exp: true, needsExp: true, val: entry, label: `Garage: shared car ${lab} into ${where}`, edit: { push: ['garage', 'shared'], value: entry } });
      o.queued = n;
      return paintArea();
    }
  });
  function vImport(body) {
    api('POST', '/api/sg/vehicle-import', { src: `slot:${S.sel.slot}`, ...body })
      .then((r) => { G.vimp = { src: S.sel.slot, cars: r.cars, err: null }; }).catch((e) => { G.vimp = { src: S.sel.slot, cars: [], err: vWhy(e.message) }; }).finally(paintArea);
  }
  function shared(g) {
    const exp = expOn(), dis = exp ? '' : 'disabled';
    if (G.vimp && G.vimp.src !== S.sel.slot) G.vimp = null;   // read against another save
    const first = (g.appNames || []).filter((x) => x.list === 'first'), last = (g.appNames || []).filter((x) => x.list === 'last');
    const nameSel = (i, f, list, cur) => `<select data-ctl="gr-share" data-i="${i}" data-f="${f}" ${dis}><option value="00000000">${f === 'n1' ? 'No first word' : 'No second word'}</option>${list.map((x) => `<option value="${x.hash}" ${x.hash === cur ? 'selected' : ''}>${esc(x.text)}</option>`).join('')}</select>`;
    const spots = (g.spots || []).filter((s) => s.free && (exp || !s.ambient));
    const reps = g.vehicles.filter((v) => v.where === 'garage' && v.spotId && !v.spotId.includes(':ambient:') && !queued(`gr:remove:${carId(v)}`) && !queued(`gr:replace:${carId(v)}`));
    const cards = (G.vimp?.cars || []).map((o, i) => {
      const s = o.summary, lab = o.label || o.check?.label || 'Shared car', pk = o.pick || {};
      const facts = [s.plate ? `plate ${s.plate}` : 'no plate of its own', s.appName ? `app name ${s.appName}` : '', s.parts.length ? `${plural(s.parts.length, 'mod', 'mods')}: ${s.parts.join(', ')}` : 'stock parts',
        s.upgrades.length ? s.upgrades.join(', ') : '', s.trunk ? `trunk ${s.trunk}` : ''].filter(Boolean).join('; ');
      if (o.refused) return `<li class="gr-sh"><b>${esc(lab)}</b><small class="faint">${esc(facts)}</small>${K.note(`Can’t go in this save: ${esc(vWhy(o.refused))}${o.detail ? ` (${esc(o.detail)})` : ''}`, 'bad')}</li>`;
      return `<li class="gr-sh${o.queued && queued(`gr:shared:${o.queued}`) ? ' queued' : ''}"><b>${esc(lab)}</b>${o.check?.class ? `<span class="chip">${esc(o.check.class)}</span>` : ''}${o.note ? `<small>${esc(o.note)}</small>` : ''}<small class="faint">${esc(facts)}</small>
        <div class="gr-sh-f"><label class="gr-sel"><span class="faint">Put it in</span><select data-ctl="gr-share" data-i="${i}" data-f="to" ${dis}>
          <option value="auto">The next free spot</option>${spots.map((sp) => `<option value="spot:${esc(sp.id)}" ${pk.to === `spot:${sp.id}` ? 'selected' : ''}>${esc(spotName(sp.id))}</option>`).join('')}
          ${reps.map((v) => `<option value="replace:${esc(carId(v))}" ${pk.to === `replace:${carId(v)}` ? 'selected' : ''}>In place of the ${esc(v.label)} (${esc(spotName(v.spotId))})</option>`).join('')}</select></label>
          <label class="gr-plate"><span class="faint">Plate</span><input type="text" maxlength="8" spellcheck="false" autocomplete="off" placeholder="${esc(s.plate || 'its own')}" value="${esc(pk.plate || '')}" data-ctl="gr-share" data-i="${i}" data-f="plate" ${dis}></label>
          <label class="gr-sel"><span class="faint">Phone app name</span><span class="gr-name">${nameSel(i, 'n1', first, pk.n1 ?? o.car.name[0])}${nameSel(i, 'n2', last, pk.n2 ?? o.car.name[1])}</span></label>
          <button type="button" class="small" data-ctl="gr-share" data-act="put" data-i="${i}" ${dis}>${o.queued && queued(`gr:shared:${o.queued}`) ? 'Put in again' : 'Put it in'}</button></div></li>`;
    }).join('');
    return K.panel('Shared cars', 'codes and files from Savit and Save Garage', `<p class="faint">Copy a parked car’s share code from its row above, or put in a car someone shared: its model, parts, paint, wheels, plate and phone app name, with fresh identities of its own. ${exp ? '' : 'Turn on experimental garage edits to put one in.'}</p>
      <textarea rows="2" data-ctl="gr-share" data-paste placeholder="Paste a code (SGV1-…), or the chat message with one in it" aria-label="Vehicle code">${esc(G.vpaste || '')}</textarea>
      <div class="row"><button type="button" class="small" data-ctl="gr-share" data-act="read">Read the code</button>
        <label class="small btn-file quiet">Open vehicle file<input type="file" accept=".json,application/json" data-ctl="gr-share" data-file hidden></label></div>
      ${G.vimp?.err ? K.note(esc(G.vimp.err), 'bad') : ''}${cards ? `<ul class="gr-shs">${cards}</ul>` : ''}`, { exp: true });
  }

  function tracker(g) {
    const t = g.tracker; if (!t) return '';
    const S2 = { too_early: 'Not yet: Randy\'s "¡Dale Mamba!" has to be offered first.', done: 'Already unlocked in this save.', unlocked: 'Already unlocked in this save.', layout: "This save's mission data isn't laid out as expected." };
    return K.panel('Tracker removal', 'lets a mod shop work on a tracked car', t.state === 'available' ? K.check({ key: 'gr:tracker', area: 'garage', exp: true, label: 'Unlock tracker removal early', hint: 'Writes what finishing "¡Dale Mamba!" unlocks, and nothing else. Tested on a PS5.', text: 'Garage: tracker removal unlocked', put: () => ({ set: ['garage', 'tracker'], value: true }) })
      : `<p class="muted">${esc(S2[t.state] || t.state)}</p>`, { exp: true });
  }

  function render(r) {
    R = r;
    const g = r.garage;
    if (bad(g)) return partNote('Garage', g);
    return `<div class="gr-top">${K.figs([['Cars', `${g.vehicles.length} of ${g.maxVehicles}`], ['Free spots', g.freeSpots + g.spots.filter((s) => s.free && s.ambient).length], ['Properties owned', g.properties.filter((p) => p.owned).length], ['Item rows free', g.itemsFree.toLocaleString()]])}
      <label class="check gr-exp"><input type="checkbox" data-ctl="gr" data-exp="1" ${expOn() ? 'checked' : ''}><span><b>Experimental garage edits</b>${tip('Safehouse parking, cars never parked in a game save, owners, moves and red tags. Keep a backup; Savit keeps one for you.', 'About experimental garage edits')} ${expPill()}</span></label></div>
      ${cars(g)}${properties(g)}${adding(g)}${policeAdd(g)}${standouts(g)}${shared(g)}${tracker(g)}`;
  }

  edArea({ id: 'garage', name: 'Garage', parts: ['garage'], render });
})();
