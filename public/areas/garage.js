/* The Garage area of the Edit tab (garage.mjs, edits.garage): the cars the save has, with their plates, performance
   upgrades, owner, spot, tracker and red tag, or taken out; garages and other properties given; cars added from the
   catalogue, edition cars, and the game's standout vehicles put in free indoor spots. Most of it is experimental in
   Save Garage, and some of it only runs with its "experimental" switch, which here is the switch at the top. */
'use strict';
(() => {
  const G = { cls: null, open: new Set() };
  const WHY = { not_parked: 'only for a car parked in a garage', layout: "its rows aren't laid out as the game writes them", impounded: 'impounded',
    parking: "in a safehouse's parking: needs experimental edits", no_record: 'it has no record', share_not_parked: 'only for a parked car' };
  const why = (w) => WHY[w] || String(w || '').replace(/_/g, ' ');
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
    if (!to || to === v.plate) { dequeue(k); paintBar(); return; }
    if (!/^([A-Z0-9]{1,3} [A-Z0-9]{1,3}|[A-Z0-9]{1,8})$/.test(to) || to === 'BOB RU') { el.setCustomValidity('Up to 8 letters and digits, or two groups of up to 3 with a space'); el.reportValidity(); return; }
    enqueue(k, { area: 'garage', exp: true, val: to, label: `${v.label}: plate ${v.plate || 'none'} to ${to}`, edit: { push: ['garage', 'plates'], value: { key: v.key, from: v.plate || '', to } } });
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
      enqueue(k, { area: 'garage', exp: true, needsExp: d.act === 'untag' || (d.act === 'untrack' && v.trackerExp), val: true, label: A[0], edit: A[1] });
    }
    paintArea();
  });

  // the mod shop (garagemods): one queued edit per car holding every slot it changes, {slot: part hex | null (none)}
  CTL.set('gr-mod', (el, ev) => {
    if (ev.type !== 'change') return;
    const v = R.garage.vehicles.find((x) => carId(x) === el.dataset.car), slot = el.dataset.slot, k = `gr:mods:${carId(v)}`;
    const set = { ...(queued(k)?.val || {}) }, now = v.mods.slots[slot]?.part ?? null, to = el.value || null;
    if (to === now) delete set[slot]; else set[slot] = to;
    const n = Object.keys(set).length;
    if (!n) dequeue(k);
    else enqueue(k, { area: 'garage', exp: true, needsExp: true, val: set, label: `${v.label}: ${n === 1 ? 'a mod slot' : `${n} mod slots`} changed`, edit: { push: ['garage', 'mods'], value: { key: v.key, set } } });
    paintArea();
  });
  // a car's folds (the mod shop) stay open across repaints
  CTL.set('gr-fold', (el, ev) => { if (ev.type === 'toggle') { if (el.open) G.open.add(el.dataset.fold); else G.open.delete(el.dataset.fold); } });
  function modShop(v, g) {
    const slots = g.mods.models?.[v.model] || [], set = queued(`gr:mods:${carId(v)}`)?.val || {}, exp = expOn(), fold = `mods:${carId(v)}`;
    if (!slots.length) return '';
    const nm = (h) => g.mods.names?.[h] || `Part ${h}`;
    const sel = (s) => {
      const cur = v.mods.slots[s.slot] || { part: null }, val = Object.hasOwn(set, s.slot) ? set[s.slot] : cur.part;
      const opts = [...new Set([...s.options, ...(cur.part ? [cur.part] : [])])];
      const byGroup = new Map();
      for (const h of opts) { const gr = g.mods.groups?.[h] || ''; if (!byGroup.has(gr)) byGroup.set(gr, []); byGroup.get(gr).push(h); }
      const opt = (h) => `<option value="${h}" ${h === val ? 'selected' : ''}>${esc(nm(h))}${s.stock.includes(h) ? ' (stock)' : ''}</option>`;
      const body = byGroup.size > 1 ? [...byGroup].map(([gr, hs]) => (gr ? `<optgroup label="${esc(gr.replace(/^uni_/, '').replace(/_/g, ' '))}">${hs.map(opt).join('')}</optgroup>` : hs.map(opt).join(''))).join('') : opts.map(opt).join('');
      const locked = cur.locked ? 'disabled title="Locked: the game ties this part to the car"' : exp ? '' : 'disabled title="Turn on experimental garage edits"';
      return `<label class="gr-mod${Object.hasOwn(set, s.slot) ? ' queued' : ''}"><span class="faint">${esc(s.label)}${s.new ? ' (new)' : ''}</span>
        <select data-ctl="gr-mod" data-car="${esc(carId(v))}" data-slot="${esc(s.slot)}" ${locked}>${s.nullable || val === null ? `<option value="" ${val === null ? 'selected' : ''}>None</option>` : ''}${body}</select></label>`;
    };
    const n = Object.keys(set).length;
    return `<details class="gr-fold" data-ctl="gr-fold" data-fold="${esc(fold)}" ${G.open.has(fold) ? 'open' : ''}><summary>Mod shop: ${slots.length} slots${n ? `, ${n} changing` : ''} ${expPill()}</summary>
      ${exp ? '' : '<p class="faint">Turn on experimental garage edits at the top to change parts.</p>'}
      <div class="gr-mods">${slots.map(sel).join('')}</div>
      ${slots.some((s) => s.new) && g.mods.newNote ? `<p class="faint">${esc(g.mods.newNote)}</p>` : ''}</details>`;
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
    const plate = v.plateEdit ? `<label class="gr-plate"><span class="faint">Plate</span><input type="text" maxlength="8" spellcheck="false" autocomplete="off" value="${esc(queued(k('plate'))?.val || v.plate || '')}" data-ctl="gr-plate" data-car="${esc(carId(v))}" aria-label="Plate of the ${esc(v.label)}"></label>`
      : `<span class="gr-plate-ro"><span class="faint">Plate</span> <b>${esc(v.plate || 'none')}</b></span>`;
    const moves = v.moveEdit ? `<select data-ctl="gr-move" data-car="${esc(carId(v))}" aria-label="Move the ${esc(v.label)}" ${expOn() ? '' : 'disabled title="Turn on experimental garage edits"'}><option value="">Leave it here</option>${freeSpots(g, v.moveStandard).map((s) => `<option value="${esc(s.id)}" ${queued(k('move'))?.val === s.id ? 'selected' : ''}>${esc(spotName(s.id))}</option>`).join('')}</select>` : '';
    const owner = v.ownerEdit ? `<select data-ctl="gr-owner" data-car="${esc(carId(v))}" aria-label="Who the ${esc(v.label)} is registered to" ${expOn() ? '' : 'disabled title="Turn on experimental garage edits"'}>${[['shared', 'Both'], ['lucia', 'Lucia'], ['jason', 'Jason']].map(([o, t]) => `<option value="${o}" ${(queued(k('owner'))?.val || v.owner || 'shared') === o ? 'selected' : ''}>${t}</option>`).join('')}</select>` : '';
    const removing = !!queued(k('remove'));
    return `<li class="gr-car${removing ? ' gone' : ''}">
      <div class="gr-car-h"><b>${esc(v.label)}</b>${v.owner ? `<span class="chip">${chars[v.owner] || esc(v.owner)}</span>` : ''}${v.policeLook ? '<span class="chip">police look</span>' : ''}${v.modded ? '<span class="chip">modded</span>' : ''}${v.heldBack ? '<span class="bad-text">held back: crashed the game on a PS5</span>' : ''}
        <span class="faint">${esc(where)}</span><span class="gr-car-x">${v.tracked && g.vehicles.filter((x) => x.tracked).length === 1 ? '<small class="faint">The only personal vehicle: the game needs one</small>' : btn('remove', 'Take out', 'Taking out')}</span></div>
      <div class="gr-car-b">${plate}<div class="gr-ups">${ups}</div>${owner ? `<label class="gr-sel"><span class="faint">Registered to</span>${owner}</label>` : ''}${moves ? `<label class="gr-sel"><span class="faint">Move to</span>${moves}</label>` : ''}
        ${v.trackerEdit || v.trackerExp ? btn('untrack', `Take out the ${v.trackerKind || ''} tracker`.replace('  ', ' '), 'Tracker coming out') : ''}${v.untagEdit ? btn('untag', 'Clear the red tag', 'Red tag clearing', expOn() ? '' : 'disabled') : ''}</div>
      ${v.modEdit ? modShop(v, g) : ''}</li>`;
  }
  function cars(g) {
    const vs = g.vehicles || [];
    return K.panel('Your cars', `${vs.length} of ${g.maxVehicles} the save holds`, vs.length ? `<ul class="gr-cars">${vs.map((v) => car(v, g)).join('')}</ul>
      <p class="faint">Plates, upgrades and mods change only on a car parked in a garage. Taking a car out removes it and its record, nothing else.</p>${g.mods?.note && vs.some((v) => v.modEdit) ? `<p class="faint">Mod shop: ${esc(g.mods.note)}</p>` : ''}` : '<p class="muted">No cars yet.</p>', { exp: true });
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
      ${g.crashWarnText && cat.some((c) => c.crashWarn) ? `<p class="faint">${esc(g.crashWarnText)}</p>` : ''}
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
      <label class="check gr-exp"><input type="checkbox" data-ctl="gr" data-exp="1" ${expOn() ? 'checked' : ''}><span><b>Experimental garage edits</b> ${expPill()}<small class="faint">Safehouse parking, cars never parked in a game save, owners, moves and red tags. Keep a backup; Savit keeps one for you.</small></span></label></div>
      ${cars(g)}${properties(g)}${adding(g)}${standouts(g)}${tracker(g)}
      <p class="faint">Coming as the rest of Save Garage's garage is ported here: sirens and police specs, replacing a car, shared cars and part swaps.</p>`;
  }

  edArea({ id: 'garage', name: 'Garage', parts: ['garage'], render });
})();
