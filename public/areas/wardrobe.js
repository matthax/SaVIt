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

  // ---- the Barber (barber.mjs, edits.barber.<who>.<kind>: an offer id): hair, colour, beard, brows and lashes
  const B_LABEL = { style: 'Hairstyle', colour: 'Hair colour', beard: 'Beard', beardColour: 'Beard colour', brows: 'Brows', lashes: 'Lashes' };
  const B_WHY = { barber_no_hair: 'no look of theirs holds a hairstyle Savit knows', barber_layout: 'their looks aren’t laid out the way Savit expects', items_layout: 'the inventory can’t be read' };
  CTL.set('wdb', (el, ev) => {
    if (ev.type !== 'change') return;
    const w = D.who, kind = el.dataset.kind, key = `wd:barber:${w}:${kind}`, Bb = R.barber;
    const o = Bb.offer[w][kind].find((x) => x.id === el.value), c = Bb.characters.find((x) => x.key === w);
    if (!o) dequeue(key);
    else {
      enqueue(key, { area: 'wardrobe', exp: true, val: o.id, label: `${chars[w]}'s ${B_LABEL[kind].toLowerCase()}: ${c.current[kind]?.name || 'none'} to ${o.name}`,
        edit: { merge: ['barber', w], value: { [kind]: o.id } } });
    }
    paintArea();
  });
  const dot = (sw) => (sw ? `<span class="wd-swatch" style="background:${sw[1] ? `linear-gradient(135deg, ${sw[0]} 55%, ${sw[1]} 55%)` : sw[0]}" aria-hidden="true"></span>` : '');
  function barber(Bb) {
    const w = D.who, c = Bb.characters.find((x) => x.key === w), offer = Bb.offer[w];
    if (!c) return '';
    if (c.problem) return K.panel('Barber', chars[w], K.note(`Can’t change ${chars[w]}’s hair in this save: ${esc(B_WHY[c.problem] || c.problem)}${c.detail ? ` (${esc(c.detail)})` : ''}.`));
    const pick = (kind) => {
      const key = `wd:barber:${w}:${kind}`, q = queued(key), cur = c.current[kind], list = offer[kind] || [];
      const nowId = cur && (list.find((x) => x.id === cur.id || x.wears === cur.id)?.id || cur.id);
      const opt = (x) => `<option value="${esc(x.id)}" ${q?.val === x.id ? 'selected' : ''}>${esc(x.name)}${x.id === nowId ? ' (now)' : ''}</option>`;
      const shop = list.filter((x) => x.source === 'barber'), story = list.filter((x) => x.source === 'story');
      const sw = Bb.swatches?.[q?.val || nowId];
      return `<label class="k-sel${q ? ' queued' : ''}"><span class="k-l">${dot(sw)}${esc(B_LABEL[kind])}</span>
        <select data-ctl="wdb" data-kind="${kind}"><option value="">${esc(cur ? `Keep ${cur.name || cur.id}` : 'Keep it as it is')}</option>
          ${shop.length ? `<optgroup label="Sold by the barber">${shop.map(opt).join('')}</optgroup>` : ''}
          ${story.length ? `<optgroup label="From the story">${story.map(opt).join('')}</optgroup>` : ''}</select></label>`;
    };
    const kinds = Object.keys(offer);
    const both = w === 'lucia' && queued('wd:hair:lucia') && queued('wd:barber:lucia:style');
    return K.panel('Barber', `${chars[w]}: ${plural(c.records, 'look', 'looks')} with hair`, `
      <p class="faint">What the game’s barbers sell ${chars[w]}, and the looks the story gives ${w === 'lucia' ? 'her' : 'him'}. Every look with hair gets the pick; a barber item also becomes the one row the game keeps for it, as buying it in the game does.${w === 'jason' ? ` Beards: ${Bb.beardsOffered} of the ${Bb.beardsSold} the barber sells, the ones whose worn look a game save has shown.` : ''}</p>
      ${both ? K.note('Story hairstyles has a style queued too. The Barber’s pick is applied after it and is the one she ends up wearing.', 'warn') : ''}
      ${c.rowsProblem ? K.note(`The barber rows can’t be read (${esc(c.rowsProblem)}): barber items will be refused, story looks still work.`, 'warn') : ''}
      <div class="k-row wd-barber">${kinds.map(pick).join('')}</div>
      ${c.skipped?.length ? `<details><summary class="faint">${plural(c.skipped.length, 'look', 'looks')} left as they are</summary><ul class="faint">${c.skipped.map((s) => `<li>${esc(s.record || '?')}: ${esc(s.reason)}</li>`).join('')}</ul></details>` : ''}`, { exp: true });
  }

  // ---- Tattoos (tattoos.mjs, edits.tattoos {add, remove: [{owner, item}]}): the parlours' tattoos, row and kit together
  const TAT_WHY = { tattoo_layout: 'the inventory or the looks aren’t laid out the way the game writes them' };
  function tattoos(Tt) {
    const w = D.who, c = Tt.characters?.[w], her = w === 'lucia' ? 'her' : 'his';
    if (Tt.problem || !c) return K.panel('Tattoos', '', K.note(`Can’t read tattoos in this save: ${esc(TAT_WHY[Tt.problem] || Tt.problem || 'no data')}${Tt.detail ? ` (${esc(Tt.detail)})` : ''}.`));
    if (c.problem) return K.panel('Tattoos', chars[w], K.note(`Can’t change ${chars[w]}’s tattoos in this save: ${esc(c.detail || TAT_WHY[c.problem] || c.problem)}.`));
    const name = (o) => (o.name ? (o.style ? `${o.name} (${o.style})` : o.name) : `No name (${o.id})`);
    const GROUPS = ['Retired: on no parlour’s list now', 'Seen in a game save', 'Not seen in a game save yet', 'No name in the game’s text'];
    const group = (o) => (o.retired ? 0 : !o.name ? 3 : o.seen ? 1 : 2);
    const pool = Tt.offer.filter((o) => o.who === w).sort((a, z) => group(a) - group(z));
    const owned = Object.keys(c.have).length;
    const add = K.pick({ key: `wd:tat:${w}:add`, area: 'wardrobe', exp: true, cols: 230, all: 'Pick all shown',
      items: pool.map((o) => {
        const hv = c.have[o.id];
        return { id: o.id, label: name(o), group: GROUPS[group(o)], done: !!(hv?.owned && hv?.worn),
          note: hv?.owned && !hv.worn ? 'owned with no look: adds the look' : hv?.worn && !hv.owned ? 'worn with no row: adds the row' : '' };
      }),
      put: (ids) => ids.map((id) => ({ push: ['tattoos', 'add'], value: { owner: w, item: id } })),
      text: (x) => `${chars[w]}: tattoos added, ${x.length > 3 ? x.length : x.map((y) => y.label).join(', ')}${owned + x.length > Tt.seenMost || c.lookKits + x.length > Tt.kitsMost ? ' (more than any game save has held: they may not show)' : ''}` });
    const mine = Object.entries(c.have).map(([id, hv]) => ({ id, hv, o: Tt.offer.find((o) => o.id === id), other: false }));
    const theirs = Object.entries(c.otherHave).map(([id, hv]) => ({ id, hv, o: Tt.offer.find((o) => o.id === id), other: true }));
    const state = (hv) => (hv.owned && hv.worn ? '' : hv.owned ? 'owned, in no look' : 'in a look, not owned');
    const rm = [...mine, ...theirs].length ? K.pick({ key: `wd:tat:${w}:rm`, area: 'wardrobe', exp: true, cols: 230, all: 'Pick all',
      items: [...mine, ...theirs].map(({ id, hv, o, other }) => ({ id, label: o ? name(o) : hv.name || `Tattoo ${id}`, sub: state(hv),
        group: other ? `Not one ${chars[w]}’s parlours sell` : `${chars[w]}’s` })),
      put: (ids) => ids.map((id) => ({ push: ['tattoos', 'remove'], value: { owner: w, item: id } })),
      text: (x) => `${chars[w]}: tattoos taken off, ${x.length > 3 ? x.length : x.map((y) => y.label).join(', ')}` }) : `<p class="muted">${chars[w]} has no tattoos.</p>`;
    return K.panel('Tattoos', `${chars[w]}: ${plural(owned, 'tattoo', 'tattoos')} of ${pool.length.toLocaleString()}`, `
      <p class="faint">Any tattoo ${chars[w]}’s parlours sell, written the way the game writes a bought one: the inventory row and the tattoo in every look that carries ${her} tattoos${c.looks.length ? ` (${c.looks.length === 1 ? 'the base look' : `${c.looks.length} looks`})` : ''}. The game stores no body part for a tattoo, so they’re listed by name.</p>
      ${K.note(`Keep it to a handful. No look in a game save has held more than ${Tt.seenMost} tattoos, or ${Tt.kitsMost} pieces in all (${chars[w]}’s base look has ${c.lookKits} now), and a player who put them all on at once saw none of them.`, 'warn')}
      <h4 class="wp-h">Add</h4>${add}
      <h4 class="wp-h">Take off</h4>${rm}`, { exp: true });
  }

  // ---- Lucia's story hairstyles (storyhair.mjs, edits.storyHair.lucia {style, colour}); Fix has its look repair
  const HAIR = 'wd:hair:lucia';
  function queueHair(style) {
    if (!style) { dequeue(HAIR); return; }
    const H = R.storyHair, st = H.styles.find((x) => x.id === style), c = H.characters[0];
    const colour = D.storyColour ? 'story' : 'keep';
    enqueue(HAIR, { area: 'wardrobe', exp: !st.tested, val: style,
      label: `Lucia's hair: ${c.styleName || 'her hair'} to ${st.name}${colour === 'story' ? ', with her story colour' : ''}`,
      edit: { merge: ['storyHair', 'lucia'], value: { style, colour } } });
  }
  CTL.set('wdh', (el, ev) => {
    if (ev.type !== 'change') return;
    if (el.dataset.hairStyle !== undefined) queueHair(el.value);
    if (el.dataset.hairColour !== undefined) { D.storyColour = el.checked; if (queued(HAIR)) queueHair(queued(HAIR).val); }
    paintArea();
  });
  function storyHair(H) {
    const c = H.characters?.[0];
    if (D.who !== 'lucia') return K.panel('Story hairstyles', 'Lucia only', '<p class="muted">The story hairstyles are Lucia’s. Switch to Lucia above to pick one.</p>');
    if (!c || c.problem) {
      const why = { no_hair: 'no look of hers holds a hairstyle Savit knows', hair_layout: 'her looks aren’t laid out the way Savit expects' }[c?.problem] || c?.problem || 'unknown';
      return K.panel('Story hairstyles', 'Lucia', K.note(`Can’t change her hair in this save: ${esc(why)}${c?.problemReason ? ` (${esc(c.problemReason)})` : ''}.`));
    }
    const q = queued(HAIR), cur = q ? q.val : '';
    const opts = [...H.styles].sort((a, b) => b.tested - a.tested || a.name.localeCompare(b.name));
    const option = (s) => `<option value="${esc(s.id)}" ${s.id === cur ? 'selected' : ''}>${esc(s.name)}${s.id === c.style ? ' (now)' : ''}</option>`;
    const pick = q && H.styles.find((s) => s.id === q.val);
    return K.panel('Story hairstyles', `Lucia wears ${esc(c.styleName || c.style)}, ${esc(c.colourName || c.colour || 'her colour')}`, `
      <p class="faint">Hairstyles the story gives Lucia that no barber sells. Every look of hers that has hair gets the new style (${plural(c.records, 'look', 'looks')} here); nothing is added or taken out.</p>
      <label class="k-sel${q ? ' queued' : ''}"><span class="k-l">Hairstyle${pick && !pick.tested ? ` ${expPill('Not tried in the game yet')}` : ''}</span>
        <select data-ctl="wdh" data-hair-style><option value="">Keep it as it is</option>
          <optgroup label="Tried in the game">${opts.filter((s) => s.tested).map(option).join('')}</optgroup>
          <optgroup label="Not tried in the game yet">${opts.filter((s) => !s.tested).map(option).join('')}</optgroup></select></label>
      <label class="check"><input type="checkbox" data-ctl="wdh" data-hair-colour ${D.storyColour ? 'checked' : ''}><span>With her story hair colour <small class="faint">the dark brown the story gives her; otherwise her colour now stays</small></span></label>
      ${c.otherState?.length ? `<p class="faint">${plural(c.otherState.length, 'look wears', 'looks wear')} its hair a special way: those get the style with their colour kept.</p>` : ''}
      ${c.skipped?.length ? `<details><summary class="faint">${plural(c.skipped.length, 'look', 'looks')} left as they are</summary><ul class="faint">${c.skipped.map((s) => `<li>${esc(s.record || '?')}: ${esc(s.reason)}</li>`).join('')}</ul></details>` : ''}`);
  }

  // ---- the nail salon (nails.mjs, edits.nails.<who>.{manicure, pedicure}: a polish id to keep, or 'none')
  function nailsPanel(N) {
    const w = D.who, c = N.characters?.[w];
    if (!c) return '';
    if (c.problem) return K.panel('Nails', chars[w], K.note(`Can’t read the nails here: ${esc(c.problem)}.`));
    const LABEL = { manicure: 'Fingernails', pedicure: 'Toenails' };
    const kinds = Object.entries(c.kinds);
    if (!kinds.some(([, k]) => k.count)) {
      return K.panel('Nails', chars[w], `<p class="muted">${w === 'jason' ? 'Jason has no nail polish in a game save.' : 'Natural nails: Lucia hasn’t bought a manicure or pedicure. Buy one at the nail salon in the game; then you can switch between the ones she owns here.'}</p>`);
    }
    const body = kinds.map(([kind, k]) => {
      if (!k.count) return `<p class="faint">${LABEL[kind]}: natural, no polish bought.</p>`;
      const nm = (r) => r.name || `Polish ${r.id}`;
      const now = k.applied ? nm(k.rows.find((r) => r.id === k.applied)) : k.count > 1 ? `${k.count} owned, none applied` : nm(k.rows[0]);
      const opts = [['', `Leave as it is (${now})`], ...k.rows.map((r) => [r.id, `Keep only ${nm(r)}${r.applied ? ' (applied)' : ''}`]), ['none', 'Take the polish off (natural)']];
      return K.select({ key: `wd:nails:${w}:${kind}`, area: 'wardrobe', exp: true, label: LABEL[kind], value: '', options: opts,
        put: (v) => ({ merge: ['nails', w], value: { [kind]: v } }),
        text: (_, v) => `${chars[w]}'s ${LABEL[kind].toLowerCase()}: ${v === 'none' ? 'polish taken off' : `keep only ${nm(k.rows.find((r) => r.id === v))}`}`,
        hint: k.count > 1 ? `${k.count} polishes at this slot; a game save holds one.` : '' });
    }).join('');
    return K.panel('Nails', `${chars[w]}'s manicure and pedicure`, `<p class="faint">Keeps the one polish you pick and takes the others out, or takes it off. For a save that got every polish at once and left the salon stuck. Only polish ${chars[w]} owns is offered.</p>
      <div class="wd-nails">${body}</div>`, { exp: true });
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
    return `${switcher()}${clothing()}${K.part(r, 'outfits', 'Saved outfits', outfits)}
      ${K.part(r, 'barber', 'Barber', barber)}
      ${K.part(r, 'tattoos', 'Tattoos', tattoos)}
      <div class="cols wd-cols">${K.part(r, 'storyHair', 'Story hairstyles', storyHair)}${K.part(r, 'nails', 'Nails', nailsPanel)}</div>
      ${K.part(r, 'wardrobe', 'Take things out', removing)}
      <p class="faint">Coming as the rest of Save Garage's wardrobe is ported: the outfit editor.</p>`;
  }

  edArea({ id: 'wardrobe', name: 'Wardrobe', parts: ['items', 'outfits', 'wardrobe', 'barber', 'tattoos', 'storyHair', 'nails'], render });
})();
