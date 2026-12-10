/* The Wardrobe area of the Edit tab: garments from the item catalogue added to Lucia's or Jason's wardrobe (items.mjs,
   edits.items.add), saved outfits put in their outfit slots (outfits.mjs, edits.outfits), and what can come back out:
   owned garments (removeclothes.mjs, edits.removeClothing) and shop cosmetics such as hair and make-up (items.remove,
   edits.removeItems). The catalogue comes once from GET /api/sg/wardrobe. */
'use strict';
(() => {
  const WHO = ['lucia', 'jason'], CODE = { lucia: 'L', jason: 'J' };
  const D = { who: 'lucia', story: false, watches: true, cat: null, catalog: null, loading: false };
  const CAT_NAMES = { tops: 'Tops', bottoms: 'Bottoms', shoes: 'Shoes', underwear: 'Underwear', hats: 'Hats', glasses: 'Glasses', jewellery: 'Jewellery', bags: 'Bags', piercings: 'Piercings', other: 'Other' };
  const SALON = { hair: 'Hair and body hair', makeup: 'Make-up', nail_polish: 'Nail polish', toenail_polish: 'Toenail polish', grillz: 'Grillz', tattoo: 'Tattoos' };
  let R = null;

  function loadCatalog() {
    if (D.catalog || D.loading) return;
    D.loading = true;
    api('GET', '/api/sg/wardrobe').then((c) => { D.catalog = c; D.byId = new Map(c.items.map((x) => [x.id, x])); D.loading = false; paintArea(); })
      .catch((e) => { D.loading = false; D.err = e.message || String(e); paintArea(); });
  }
  const nameOf = (id) => D.byId?.get(id)?.name || `Item ${id}`;
  const qn = (w) => [...pend().entries()].filter(([k, x]) => x.area === 'wardrobe' && k.includes(`:${w}`)).length;
  CTL.set('wd', (el, ev) => {
    const d = el.dataset;
    if (ev.type === 'click' && d.who) { D.who = d.who; return paintArea(); }
    if (ev.type === 'click' && d.cat !== undefined) { D.cat = d.cat || null; return paintArea(); }
    if (ev.type === 'change' && d.opt) { D[d.opt] = el.checked; const k = `wd:all:${D.who}`; if (queued(k)) { dequeue(k); queueAll(D.who); } return paintArea(); }
    if (ev.type === 'change' && d.all) { if (el.checked) queueAll(D.who); else dequeue(`wd:all:${D.who}`); return paintArea(); }
  });
  function switcher() {
    const st = R?.wardrobe && !bad(R.wardrobe) ? R.wardrobe.status : {};
    return `<div class="wp-who" role="tablist" aria-label="Whose wardrobe">${WHO.map((w) => { const s = st[w], n = qn(w);
      return `<button type="button" role="tab" aria-selected="${D.who === w}" class="${D.who === w ? 'on' : ''}" data-ctl="wd" data-who="${w}"><b>${chars[w]}</b>
        <small>${s && !s.problem ? `${s.owned.toLocaleString()} of ${s.total.toLocaleString()} garments` : ''}${n ? `, ${n} queued` : ''}</small></button>`; }).join('')}</div>`;
  }

  // ---- garments
  const have = (w) => new Set(R?.items && !bad(R.items) ? R.items.characters.find((c) => c.key === w)?.have || [] : []);
  // every garment the catalogue has for w that w doesn't own (items.clothing_ids: never the untested item-database rows)
  function missing(w) {
    const h = have(w), code = CODE[w];
    return D.catalog.items.filter((e) => e.c.includes(code) && !h.has(e.id) && !e.tg.includes('itemdb'));
  }
  const allList = (w) => missing(w).filter((e) => (D.story || !e.tg.includes('story')) && (D.watches || !e.tg.includes('watch')));
  function queueAll(w) {
    const list = allList(w);
    dequeue(`wd:pick:${w}`);
    enqueue(`wd:all:${w}`, { area: 'wardrobe', exp: true, val: true, label: `${chars[w]}: every garment (${list.length.toLocaleString()})`,
      edit: list.map((e) => ({ push: ['items', 'add'], value: { owner: w, item: e.id } })) });
  }
  function clothing() {
    const w = D.who;
    if (D.err) return K.panel('Clothing', '', K.note(`The clothing catalogue couldn't load: ${esc(D.err)}.`, 'bad'));
    if (!D.catalog) { loadCatalog(); return K.panel('Clothing', '', '<p class="muted">Loading the clothing catalogue…</p>'); }
    const it = R.items;
    if (bad(it)) return partNote('Clothing', it);
    const ch = it.characters.find((c) => c.key === w);
    if (ch?.problem) return K.panel('Clothing', chars[w], K.note(`Can't add clothing here: ${esc(ch.problem)}.`));
    const miss = missing(w), all = allList(w), allQ = !!queued(`wd:all:${w}`);
    const cats = D.catalog.cats.filter((c) => miss.some((e) => e.cat === c));
    const shown = D.cat ? miss.filter((e) => e.cat === D.cat) : miss;
    const tag = (e) => [e.tg.includes('story') ? 'story item' : '', e.tg.includes('watch') ? 'luxury watch' : '', e.tg.includes('edition') ? 'edition' : '', e.tg.includes('edited') ? 'not seen in a game save' : ''].filter(Boolean).join(', ');
    const items = shown.map((e) => ({ id: e.id, label: e.name, sub: tag(e), group: CAT_NAMES[e.cat] || e.cat }))
      .sort((a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label));
    const free = ch ? it.itemMax - ch.items : null;
    return K.panel('Clothing', `${chars[w]} lacks ${miss.length.toLocaleString()} garments`, `
      <div class="wd-all">
        <label class="check"><input type="checkbox" data-ctl="wd" data-all="1" ${allQ ? 'checked' : ''}><span><b>Give ${chars[w]} every garment</b> (${all.length.toLocaleString()}) ${expPill()}<small class="faint">Each is one inventory row${free !== null ? `; ${free.toLocaleString()} rows are free` : ''}.</small></span></label>
        <div class="wd-opts"><label class="check"><input type="checkbox" data-ctl="wd" data-opt="story" ${D.story ? 'checked' : ''}><span>Include story items <small class="faint">adding one before its mission may clash with it</small></span></label>
          <label class="check"><input type="checkbox" data-ctl="wd" data-opt="watches" ${D.watches ? 'checked' : ''}><span>Include luxury watches <small class="faint">owning one first may stop a gang hideout's watch counting</small></span></label></div></div>
      ${allQ ? '<p class="muted">Every garment is queued; untick it to pick garments one by one.</p>' : `
      <nav class="wd-cats" aria-label="Kinds of garment"><button type="button" class="chip${D.cat ? '' : ' on'}" data-ctl="wd" data-cat="">All ${miss.length.toLocaleString()}</button>${cats.map((c) => `<button type="button" class="chip${D.cat === c ? ' on' : ''}" data-ctl="wd" data-cat="${c}">${esc(CAT_NAMES[c] || c)} ${miss.filter((e) => e.cat === c).length}</button>`).join('')}</nav>
      ${K.pick({ key: `wd:pick:${w}`, area: 'wardrobe', exp: true, items, cols: 260, limit: 240, all: 'Pick all shown', empty: 'Nothing left to add here.', search: true,
        put: (ids) => ids.map((id) => ({ push: ['items', 'add'], value: { owner: w, item: id } })),
        text: (x) => `${chars[w]}: garments added, ${x.length > 3 ? `${x.length.toLocaleString()} of them` : x.map((y) => y.label).join(', ')}` })}`}`, { exp: it.risk !== 'tested' });
  }

  // ---- saved outfits
  function outfits(O) {
    const w = D.who, c = O.characters.find((x) => x.key === w); if (!c) return '';
    if (c.problem) return K.panel('Saved outfits', chars[w], K.note(`Can't add outfits here: ${esc(c.problem)}.`));
    const items = c.outfits.filter((o) => o.state === 'add').map((o) => ({ id: o.id, label: `${o.name || o.labelName || `Outfit ${o.number ?? o.label}`}${o.variant ? ` (${o.variant})` : ''}`,
      sub: (o.notes || []).join('; '), group: o.tested ? 'Tried in the game' : 'Not tried in the game yet', exp: !o.tested }))
      .sort((a, b) => a.group.localeCompare(b.group) * -1 || a.label.localeCompare(b.label));
    const q = queued(`wd:out:${w}`)?.val?.length || 0;
    return K.panel('Saved outfits', `${c.free} of ${c.outfitSlots.length} outfit slots free`, `<p class="faint">Story and special outfits put in ${chars[w]}'s saved outfits, with the garments they need. The outfit being worn is never touched.</p>
      ${q > c.free ? K.note(`${q} picked but only ${c.free} slots are free: the rest won't fit. Clear slots in the game first, or pick fewer.`, 'warn') : ''}
      ${K.pick({ key: `wd:out:${w}`, area: 'wardrobe', items, cols: 260, all: 'Pick all', exp: O.risk !== 'tested', put: (ids) => ({ set: ['outfits', w], value: ids }),
        text: (x) => `${chars[w]}: saved outfits added, ${x.length > 3 ? x.length : x.map((y) => y.label).join(', ')}` })}`, { exp: O.risk !== 'tested' });
  }

  // ---- taking things out
  function removing(Wd) {
    const w = D.who, rc = Wd.clothing?.[w], rm = Wd.removable?.[w];
    const kept = rc?.kept ? Object.entries(rc.kept).filter(([, n]) => n).map(([k, n]) => `${n} ${{ story: 'the story gives', worn: 'worn', outfit: 'in a saved outfit', other: 'laid out differently' }[k] || k}`) : [];
    const clothes = rc?.problem ? K.note(`Owned garments can't be removed here: ${esc(rc.problem)}.`)
      : rc?.items?.length ? `${K.pick({ key: `wd:rmc:${w}`, area: 'wardrobe', exp: true, cols: 260, all: 'Pick all',
          items: rc.items.map((id) => ({ id, label: nameOf(id), group: CAT_NAMES[D.byId?.get(id)?.cat] || 'Other' })).sort((a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label)),
          put: (ids) => ids.map((id) => ({ push: ['removeClothing', 'remove'], value: { owner: w, item: id } })),
          text: (x) => `${chars[w]}: garments removed, ${x.length > 3 ? x.length : x.map((y) => y.label).join(', ')}` })}
        ${kept.length ? `<p class="faint">Kept: ${kept.join(', ')}.</p>` : ''}` : `<p class="muted">No owned garment can be taken out${kept.length ? ` (kept: ${kept.join(', ')})` : ''}.</p>`;
    const shop = rm?.problem ? '' : rm?.items?.length ? K.pick({ key: `wd:rms:${w}`, area: 'wardrobe', exp: true, cols: 220, all: 'Pick all',
      items: rm.items.map((id) => { const s = D.catalog?.salon?.[id]; return { id, label: s?.[0] || `Salon item ${id}`, group: SALON[s?.[1]] || 'Other' }; }),
      put: (ids) => ids.map((id) => ({ push: ['removeItems', 'remove'], value: { owner: w, item: id } })),
      text: (x) => `${chars[w]}: salon items removed, ${x.length}` }) : '<p class="muted">Nothing from the salon or tattoo parlour to take out.</p>';
    return K.panel('Take things out', `${chars[w]}'s owned garments and salon items`, `<p class="faint">For a save that got everything and left a mission nothing to sell, such as the merch stall in Thrillbillies.</p>
      <h4 class="wp-h">Garments</h4>${clothes}<h4 class="wp-h">Hair, make-up and tattoos</h4>${shop}`, { exp: true });
  }

  function render(r) {
    R = r;
    if (!D.catalog) loadCatalog();
    return `${switcher()}${clothing()}${K.part(r, 'outfits', 'Saved outfits', outfits)}${K.part(r, 'wardrobe', 'Take things out', removing)}
      <p class="faint">Coming as the rest of Save Garage's wardrobe is ported: the outfit editor, barber, tattoos, nails and Lucia's story hair.</p>`;
  }

  edArea({ id: 'wardrobe', name: 'Wardrobe', parts: ['items', 'outfits', 'wardrobe'], render });
})();
