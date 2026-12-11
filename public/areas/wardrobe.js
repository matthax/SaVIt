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
    const items = shown.map((e) => ({ id: e.id, label: e.name, sub: tag(e), group: CAT_NAMES[e.cat] || e.cat, extra: M3.btn('garment', `${w}:${e.id}`, { title: e.name, sub: `For ${chars[w]}`, label: '3D' }) }))
      .sort((a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label));
    const free = ch ? it.itemMax - ch.items : null;
    return K.panel('Clothing', `${chars[w]} lacks ${miss.length.toLocaleString()} garments`, `
      <div class="wd-all">
        <label class="check"><input type="checkbox" data-ctl="wd" data-all="1" ${allQ ? 'checked' : ''}><span><b>Give ${chars[w]} every garment</b> (${all.length.toLocaleString()}) ${expPill()} <small class="faint">Each is one inventory row${free !== null ? `; ${free.toLocaleString()} rows are free` : ''}.</small></span></label>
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

  // ---- the Outfit editor (outfiteditor.mjs, edits.outfitEditor.<who> {slots: {slot: target | null}, acknowledgeUnverified,
  // allowUntested}): one saved outfit piece by piece. The queued target is the draft; POST /api/sg/outfit-check gives each
  // piece's status on this save while it's edited.
  const OE = { slot: {}, ack: {}, unt: {}, find: '', check: null, checking: null, share: false, paste: '', imp: null, impErr: null, code: null };
  const BASE_STATE = '44e21c90';
  const OE_WHY = {
    not_compatible: 'made for the other character’s body', hides_outfit: 'a PS5 showed this piece hiding the whole outfit',
    bad_state: 'a way of wearing the game never writes', garment_dropped: 'a PS5 dropped this piece from the wardrobe after a load',
    unverified_garment: 'nothing shows the game writing this piece for them: tick “Allow garments the game hasn’t written” to write it anyway',
    unowned_garment: 'a costume piece they don’t own and can’t be given, away from its game outfit: tick “Allow garments the game hasn’t written” to write it anyway',
    unwritten_garment: 'not written by the game for them (allowed for this outfit)', untested_state: 'a way of wearing nobody has tested (allowed)',
    unknown_state: 'a way of wearing not seen on this piece: tick “Accept ways of wearing and names…” to write it',
    unknown_label: 'a mission title the game has, never seen naming an outfit: tick “Accept ways of wearing and names…”',
    slot_clash: 'two pieces at one wardrobe slot (a PS5 hid an outfit like that)', bad_label: 'a name the game doesn’t use',
    unverified_flag: 'a flag value nothing shows the game giving this outfit', too_many_kits: 'more than 60 pieces',
    unnamed_outfit: 'an outfit with pieces needs a name', slot_worn: 'the outfit being worn now', slot_unknown: 'a slot Savit doesn’t know, which can only be emptied',
    outfits_layout: 'the saved outfits aren’t laid out the way the game writes them', bad_hash: 'a piece or name that isn’t a hash', bad_request: 'the edit isn’t one the editor understands',
  };
  const SHARE_WHY = {
    share_empty: 'Paste a code first, or open an outfit file.', share_not_code: 'That isn’t an outfit code: codes start with SG1-L- (Lucia) or SG1-J- (Jason).',
    share_checksum: 'This code doesn’t add up: a character is wrong or missing. Copy the whole code again and paste it.',
    share_version: 'This code or file was made by a newer version of Savit or Save Garage. Update, then try again.',
    share_too_long: 'That’s too long to be an outfit code.', share_bad_code: 'This code adds up, but what’s in it isn’t an outfit.',
    share_bad_file: 'That isn’t an outfit file, or it breaks the format’s rules.', share_too_big: 'That file is too big: an outfit file holds at most 50 outfits.',
  };
  const shareWhy = (m) => SHARE_WHY[m] || m;
  const oeKey = (w, slot) => `wd:oe:${w}:${slot}`;
  const pieceName = (k) => k.labelParts?.[0] || k.label || k.name || 'Costume piece';
  function oeOps(w, slot, target) {
    const ops = [{ merge: ['outfitEditor', w, 'slots'], value: { [slot]: target } }];
    if (OE.ack[w]) ops.push({ merge: ['outfitEditor', w], value: { acknowledgeUnverified: true } });
    if (OE.unt[w]) ops.push({ merge: ['outfitEditor', w], value: { allowUntested: true } });
    return ops;
  }
  function oeQueue(w, s, target) {
    const k = oeKey(w, s.slot), nm = (t) => (t === null ? 'emptied' : `${t.kits.length} piece${t.kits.length === 1 ? '' : 's'}`);
    enqueue(k, { area: 'wardrobe', exp: true, val: target, label: `${chars[w]}'s outfit slot ${s.n}: ${s.empty ? 'empty' : `${s.pieces} pieces`} to ${nm(target)}`, edit: oeOps(w, s.slot, target) });
  }
  const recOf = (s) => (s.empty ? null : { kits: s.kits.map((k) => [k.id, k.state]), label: s.label, flag: s.flag });
  const draftOf = (w, s) => { const q = queued(oeKey(w, s.slot)); return q ? q.val : recOf(s); };
  const stateFor = (c, id) => c.shown[id]?.[0] || c.modelStates?.[id] || (c.untested?.includes(id) ? c.guessStates?.[id] : null) || BASE_STATE;
  function oeCheck(w) {
    const ed = buildEdits().outfitEditor, key = JSON.stringify(ed || null);
    if (!ed || OE.check?.key === key || OE.checking === key) return;
    OE.checking = key;
    api('POST', '/api/sg/outfit-check', { src: `slot:${S.sel.slot}`, edit: ed })
      .then((r) => { OE.check = { key, ...r }; }).catch((e) => { OE.check = { key, error: { code: e.message } }; })
      .finally(() => { OE.checking = null; if (D.who === w) paintArea(); });
  }
  function oeImport(body) {
    OE.impErr = null;
    api('POST', '/api/sg/outfit-import', { src: `slot:${S.sel.slot}`, who: D.who, slot: OE.slot[D.who], ...body })
      .then((r) => { OE.imp = r.outfits; OE.impSrc = S.sel.slot; }).catch((e) => { OE.imp = null; OE.impErr = shareWhy(e.message); }).finally(paintArea);
  }
  function oeShare(w, s, t, as) {
    const c = R.outfitEditor.characters.find((x) => x.key === w), lab = c.labels.find((l) => l.hash === t.label)?.name;
    const byId = new Map([...c.slots.flatMap((x) => x.kits), ...c.current.kits].map((k) => [k.id, pieceName(k)]));
    const pieces = Object.fromEntries(t.kits.map(([g]) => [g, byId.get(g) || D.byId?.get(g)?.name]).filter(([, v]) => v).map(([g, v]) => [g, v.replace(/[\x00-\x1f\x7f<>]/g, ' ').slice(0, 100)]));
    const o = { character: w, label: t.label, flag: t.flag || 0, kits: t.kits, ...(lab ? { name: lab.replace(/[\x00-\x1f\x7f<>]/g, ' ').slice(0, 100) } : {}), pieces };
    return api('POST', '/api/sg/outfit-share', { as, outfits: [o] });
  }
  CTL.set('oe', (el, ev) => {
    const d = el.dataset, w = D.who, c = R.outfitEditor.characters.find((x) => x.key === w);
    const s = c.slots.find((x) => x.slot === (d.slot || OE.slot[w]));
    if (ev.type === 'input' && d.find !== undefined) { OE.find = el.value; return paintArea(); }
    if (ev.type === 'change' && d.char) { OE[d.char][w] = el.checked; for (const x of c.slots) { const q = queued(oeKey(w, x.slot)); if (q) oeQueue(w, { ...x, n: c.slots.indexOf(x) + 1 }, q.val); } return paintArea(); }
    if (ev.type === 'input' && d.paste !== undefined) { OE.paste = el.value; return; }
    if (ev.type === 'toggle' && d.act === 'share') { OE.share = el.open; return; }
    if (ev.type === 'click' && d.act === 'read') return oeImport({ code: OE.paste });
    if (ev.type === 'click' && d.act === 'put') {
      const o = OE.imp?.[+d.i], op = o?.options[+d.j], cc = o && R.outfitEditor.characters.find((x) => x.key === o.character), sl = cc?.slots.find((x) => x.slot === op?.slot);
      if (!sl) return;
      D.who = o.character; OE.slot[o.character] = sl.slot;
      oeQueue(o.character, { ...sl, n: cc.slots.indexOf(sl) + 1 }, op.target);
      toast(`Imported into ${chars[o.character]}’s outfit slot ${cc.slots.indexOf(sl) + 1}. It’s checked against this save before anything is written.`);
      return paintArea();
    }
    if (ev.type === 'click' && d.act === 'selcode') { el.select(); return; }
    if (ev.type === 'change' && d.file !== undefined) {
      const f = el.files?.[0]; if (!f) return;
      if (f.size > 256 * 1024) { OE.imp = null; OE.impErr = shareWhy('share_too_big'); return paintArea(); }
      f.text().then((txt) => oeImport({ file: txt }));
      return;
    }
    if (ev.type === 'click' && d.pick) { OE.slot[w] = d.pick; OE.find = ''; return paintArea(); }
    if (!s) return;
    const n = c.slots.indexOf(s) + 1, cur = draftOf(w, s), base = cur || { kits: [], label: c.labels.find((l) => l.hash === s.label && l.hash !== '00000000') ? s.label : 'cbe62f7c', flag: 0 };
    const put = (t) => { oeQueue(w, { ...s, n }, t); paintArea(); };
    if (ev.type === 'click' && d.act === 'reset') { dequeue(oeKey(w, s.slot)); return paintArea(); }
    if (ev.type === 'click' && d.act === 'empty') return put(null);
    if (ev.type === 'click' && d.act === 'wear') return put({ ...base, kits: c.current.kits.map((k) => [k.id, k.state]), flag: 0 });
    if (ev.type === 'click' && d.act === 'bare') return put({ kits: c.barePreset.kits, label: c.barePreset.label, flag: 0 });
    if (ev.type === 'click' && d.act === 'add') { OE.find = ''; return put({ ...base, kits: [...base.kits.filter(([g]) => g !== d.id), [d.id, stateFor(c, d.id)]] }); }
    if (ev.type === 'click' && d.act === 'drop') return put({ ...base, kits: base.kits.filter(([g]) => g !== d.id) });
    if (ev.type === 'click' && d.act === 'code' && cur?.kits.length) {
      oeShare(w, s, cur, 'code').then((r) => {
        OE.code = { key: `${w}:${s.slot}:${JSON.stringify(cur)}`, code: r.code };
        paintArea();
        return navigator.clipboard?.writeText(r.code).then(() => toast('Share code copied. Paste it in a chat; Savit and Save Garage both read it.'), () => toast('Select the code below and copy it.'));
      }).catch((e) => toast(`Can’t make a code for this outfit: ${shareWhy(e.message)}`, { err: true }));
      return;
    }
    if (ev.type === 'click' && d.act === 'export' && cur) {
      oeShare(w, s, cur, 'file').then((r) => {
        const nm = (c.labels.find((l) => l.hash === cur.label)?.name || 'outfit').replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-').slice(0, 40) || 'outfit';
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([r.file], { type: 'application/json' }));
        a.download = `${chars[w]}-${nm}-${n}.sgoutfit.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }).catch((e) => toast(`Can’t save this outfit to a file: ${shareWhy(e.message)}`, { err: true }));
      return;
    }
    if (ev.type === 'change' && d.state) return put({ ...base, kits: base.kits.map(([g, st]) => (g === d.state ? [g, el.value] : [g, st])) });
    if (ev.type === 'change' && d.act === 'label') return put({ ...base, label: el.value });
    if (ev.type === 'change' && d.act === 'allow') { const t = { ...base }; if (el.checked) t.allowUnwritten = true; else delete t.allowUnwritten; return put(t); }
  });

  // Your own photo of an outfit slot (GET/POST /api/outfit-art, lib/outfitart.mjs): kept in Savit's data folder under
  // "<character>-<slot>", Save Garage's name for it, so it stays with the slot across saves. A big screenshot is made
  // at most 1600 pixels across (WebP) in the page before it is sent to the local server.
  const OA = { items: null, loading: false, busy: null, err: null };
  const artKey = (w, slot) => `${w}-${slot}`;
  const artOf = (w, slot) => OA.items?.[artKey(w, slot)] || null;
  function loadArt() {
    if (OA.items || OA.loading) return;
    OA.loading = true;
    api('GET', '/api/outfit-art').then((r) => { OA.items = r.items || {}; }).catch(() => { OA.items = {}; }).finally(() => { OA.loading = false; paintArea(); });
  }
  async function shrink(file) {
    try {
      const bmp = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      if (k === 1 && file.size < 3e6) return file;
      const cv = document.createElement('canvas');
      cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      return (await new Promise((ok) => cv.toBlob(ok, 'image/webp', 0.86))) || file;
    } catch { return file; }                                                     // not an image the browser reads: the server says so
  }
  async function artPut(key, file) {
    OA.busy = key; OA.err = null; paintArea();
    try {
      const body = await shrink(file);
      const r = await fetch(`/api/outfit-art?key=${encodeURIComponent(key)}`, { method: 'POST', headers: { 'x-vi': '1', 'content-type': 'application/octet-stream' }, body });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.statusText);
      OA.items = j.items || {};
    } catch (e) { OA.err = { key, text: e.message === 'bad_image' ? 'Choose a PNG, JPG or WebP image, 16 MB at most.' : `The photo wasn’t saved (${e.message}).` }; }
    OA.busy = null; paintArea();
  }
  CTL.set('oa', (el, ev) => {
    const key = el.dataset.key;
    if (ev.type === 'change' && el.files?.[0]) { artPut(key, el.files[0]); el.value = ''; return; }
    if (ev.type === 'click' && el.dataset.act === 'drop') {
      api('POST', '/api/outfit-art/remove', { key }).then((r) => { OA.items = r.items || {}; }).catch((e) => { OA.err = { key, text: e.message }; }).finally(paintArea);
    }
  });
  function photo(w, s, n) {
    const key = artKey(w, s.slot), src = artOf(w, s.slot), busy = OA.busy === key, err = OA.err?.key === key ? OA.err.text : '';
    const pick = (label) => `<label class="btn-file small"><input type="file" accept="image/png,image/jpeg,image/webp" data-ctl="oa" data-key="${esc(key)}">${label}</label>`;
    return `<figure class="oe-photo${src ? '' : ' none'}">
      ${src ? `<a href="${esc(src)}" target="_blank" rel="noopener" title="Open the photo full size"><img src="${esc(src)}" alt="Your photo of outfit slot ${n}" loading="lazy" decoding="async"></a>` : `<div class="oe-photo-empty" aria-hidden="true">No photo</div>`}
      <figcaption>${busy ? '<span class="faint">Saving the photo…</span>' : `<div class="row">${pick(src ? 'Change photo' : 'Add a photo')}${src ? `<button type="button" class="small quiet" data-ctl="oa" data-act="drop" data-key="${esc(key)}" aria-label="Remove the photo of slot ${n}">Remove</button>` : ''}</div>`}
        ${tip(`Your own screenshot, so you know the outfit at a glance. Kept on this computer for ${chars[w]}’s slot ${n}.`, 'About the photo')}
        ${err ? `<small class="bad-text">${esc(err)}</small>` : ''}</figcaption></figure>`;
  }

  function outfitEditor(X) {
    const w = D.who, c = X.characters.find((x) => x.key === w);
    loadArt();
    if (!c) return '';
    if (c.problem) return K.panel('Outfit editor', chars[w], K.note(`Can’t edit ${chars[w]}’s saved outfits here: ${esc(OE_WHY[c.problem] || c.problem)}${c.problemDetail ? ` (${esc(c.problemDetail)})` : ''}.`));
    const used = c.slots.filter((s) => !s.empty).length;
    const worn = c.current.slot;
    if (!OE.slot[w] || !c.slots.some((s) => s.slot === OE.slot[w])) OE.slot[w] = (c.slots.find((s) => !s.empty) || c.slots[0]).slot;
    const chips = c.slots.map((s, i) => {
      const q = queued(oeKey(w, s.slot)), t = q ? q.val : null;
      const what = q ? (t === null ? 'emptied' : `${t.kits.length} pieces, edited`) : s.empty ? 'empty' : s.leftover && !s.pieces ? 'a name only' : `${s.labelName || 'Outfit'}, ${s.pieces}`;
      return `<button type="button" class="oe-chip${OE.slot[w] === s.slot ? ' on' : ''}${q ? ' queued' : ''}" data-ctl="oe" data-pick="${s.slot}" ${s.slot === worn ? 'title="Being worn now: can’t be edited"' : ''}>${artOf(w, s.slot) ? `<img class="oe-chip-pic" src="${esc(artOf(w, s.slot))}" alt="" loading="lazy" decoding="async">` : ''}<b>${i + 1}</b><small>${esc(what)}${s.listed ? '' : ', not listed in the game'}${s.slot === worn ? ', worn now' : ''}</small></button>`;
    }).join('');
    const s = c.slots.find((x) => x.slot === OE.slot[w]), n = c.slots.indexOf(s) + 1;
    const body = `<div class="oe-main"><div>${s.slot === worn ? K.note(`${chars[w]} is wearing this outfit right now, so it can’t be edited. Change into another in the game first.`)
      : editor(X, c, s, n)}</div>${photo(w, s, n)}</div>`;
    return K.panel('Outfit editor', `${chars[w]}: ${used} of ${c.slots.length} outfit slots hold an outfit`, `
      <p class="faint">Make or change ${chars[w]}’s saved outfits piece by piece. Savit writes a piece only where the game has been seen writing it for ${w === 'lucia' ? 'her' : 'him'}: in this save, in a game outfit, or on a PS5. Anything else needs a tick below, and the game may then hide the outfit or drop the piece.</p>
      <div class="oe-chips" role="group" aria-label="Outfit slots">${chips}</div>${body}`, { exp: true });
  }

  function editor(X, c, s, n) {
    const w = c.key, q = queued(oeKey(w, s.slot)), t = draftOf(w, s);
    if (s.unknown) {
      return `${K.note(`Savit doesn’t know what wrote outfit slot ${n} (${s.pieces} pieces and no name), so it can only empty it.`, 'warn')}
        <div class="row"><button type="button" data-ctl="oe" data-act="empty">Empty slot ${n}</button>${q ? '<button type="button" class="quiet" data-ctl="oe" data-act="reset">Put back the original</button>' : ''}</div>`;
    }
    oeCheck(w);
    const ck = OE.check && OE.check.key === JSON.stringify(buildEdits().outfitEditor || null) ? OE.check : null;
    const pcs = ck?.pieces?.[w]?.[s.slot] || {}, probs = ck?.problems?.[w]?.[s.slot];
    const err = ck?.error && (!ck.error.field || ck.error.field === `${w}:${s.slot}`) ? ck.error : null;
    const byId = new Map([...c.slots.flatMap((x) => x.kits), ...c.current.kits].map((k) => [k.id, k]));
    const nm = (id) => (byId.has(id) ? pieceName(byId.get(id)) : D.byId?.get(id)?.name || 'Costume piece');
    const stName = new Map(c.states.map((x) => [x.hash, x.name]));
    const trunk = new Set([...(X.trunkPieces || [])]), mask = new Set(X.maskPieces || []), bare = new Set(X.barePieces || []);
    const rows = (t?.kits || []).map(([id, st]) => {
      const p = pcs[id], bad = p?.find((x) => !['unwritten_garment', 'untested_state'].includes(x)), sts = [...new Set([st, ...(c.shown[id] || []), stateFor(c, id), BASE_STATE])];
      return `<li class="oe-piece${bad ? ' bad' : p?.length ? ' warn' : ''}"><span><b>${esc(nm(id))}</b><small class="faint">${esc(id)}${byId.get(id)?.slotName ? `, ${esc(byId.get(id).slotName.replace(/^slotid_wardrobe_/, '').replace(/_/g, ' '))}` : ''}${mask.has(id) ? ', mask: comes off in Saved Outfits' : trunk.has(id) ? ', comes off in Saved Outfits' : ''}</small>
        ${p?.length ? `<small class="${bad ? 'bad-text' : 'warn-text'}">${esc(p.map((x) => OE_WHY[x] || x).join('; '))}</small>` : ''}</span>
        <select data-ctl="oe" data-state="${esc(id)}" aria-label="How ${esc(nm(id))} is worn">${sts.map((x) => `<option value="${x}" ${x === st ? 'selected' : ''}>${esc((stName.get(x) || x).replace(/_/g, ' '))}</option>`).join('')}</select>
        <button type="button" class="small quiet" data-ctl="oe" data-act="drop" data-id="${esc(id)}" aria-label="Take ${esc(nm(id))} out">Remove</button></li>`;
    }).join('');
    const have = new Set((t?.kits || []).map(([g]) => g)), f = OE.find.trim().toLowerCase();
    const found = f.length > 1 && D.catalog ? D.catalog.items.filter((e) => e.c.includes(CODE[w]) && !have.has(e.id) && `${e.name} ${e.id}`.toLowerCase().includes(f)).slice(0, 24) : [];
    const labels = c.labels.filter((l) => l.name);
    const hasMask = (t?.kits || []).some(([g]) => trunk.has(g)), hasBare = (t?.kits || []).some(([g]) => bare.has(g));
    return `<div class="oe-ed">
      <div class="row oe-acts">
        <button type="button" class="small" data-ctl="oe" data-act="wear">Start from what ${chars[w]} wears now</button>
        ${c.barePreset ? `<button type="button" class="small" data-ctl="oe" data-act="bare">Remove all clothing</button>` : ''}
        <button type="button" class="small" data-ctl="oe" data-act="empty" ${t === null ? 'disabled' : ''}>Empty the slot</button>
        ${q ? '<button type="button" class="small quiet" data-ctl="oe" data-act="reset">Put back the original</button>' : ''}</div>
      ${t === null ? `<p class="muted">Slot ${n} ${q ? 'will be emptied' : 'is empty'}. Start from what ${chars[w]} wears, or add pieces below.</p>` : `
      <label class="k-sel oe-name"><span class="k-l">Name in the game</span><select data-ctl="oe" data-act="label">${labels.map((l) => `<option value="${l.hash}" ${l.hash === t.label ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}${labels.some((l) => l.hash === t.label) ? '' : `<option value="${esc(t.label)}" selected>${esc(t.label)}</option>`}</select></label>
      <ol class="oe-pieces">${rows || '<li class="muted">No pieces: a named outfit with nothing on.</li>'}</ol>`}
      <div class="oe-add"><input type="search" placeholder="Add a piece: search ${chars[w]}’s clothes" value="${esc(OE.find)}" data-ctl="oe" data-find aria-label="Search clothes to add">
        ${found.length ? `<ul class="oe-found">${found.map((e) => `<li><button type="button" class="small quiet" data-ctl="oe" data-act="add" data-id="${e.id}">${esc(e.name)}</button></li>`).join('')}</ul>` : f.length > 1 && D.catalog ? '<p class="muted">Nothing matches.</p>' : ''}</div>
      ${hasBare ? K.note('A recent GTA VI update, the one that fixed invisible character models, can stop a bare or no-clothing look from showing in the game, or drop it from the wardrobe. Keep a backup.', 'warn') : ''}
      ${hasMask ? K.note('Saved Outfits takes masks and some face pieces off when the outfit is put on. Wear it from a car trunk to keep them.') : ''}
      <div class="oe-opts">
        <label class="check"><input type="checkbox" data-ctl="oe" data-act="allow" ${t?.allowUnwritten ? 'checked' : ''} ${t === null ? 'disabled' : ''}><span>Allow garments the game hasn’t written for ${chars[w]} ${expPill()} <small class="faint">this outfit only; the game may hide the outfit or drop the piece on a load</small></span></label>
        <label class="check"><input type="checkbox" data-ctl="oe" data-char="ack" ${OE.ack[w] ? 'checked' : ''}><span>Accept ways of wearing and names the game uses but wasn’t seen with here <small class="faint">every outfit of ${chars[w]}’s</small></span></label>
        <label class="check"><input type="checkbox" data-ctl="oe" data-char="unt" ${OE.unt[w] ? 'checked' : ''}><span>Allow pieces with an untested way of wearing ${expPill()} <small class="faint">every outfit of ${chars[w]}’s</small></span></label></div>
      ${!q ? '' : err ? K.note(`This can’t be written: ${esc(OE_WHY[err.code] || err.code)}${err.detail ? ` (${esc(nm(err.detail))})` : ''}.`, 'bad')
        : probs ? (probs.filter((x) => !['unwritten_garment', 'untested_state'].includes(x)).length && !OE.ack[w] ? K.note(`Needs a tick before it can be written: ${esc(probs.map((x) => OE_WHY[x] || x).join('; '))}.`, 'warn') : '<p class="ok-text">Checked on this save: it can be written.</p>')
        : '<p class="faint">Checking on this save…</p>'}
      ${share(c, s, t)}
    </div>`;
  }

  // Share: this slot's outfit as a code or a file (outfitshare.mjs, Save Garage's format), and a code or file read back
  // in (POST /api/sg/outfit-import: fitted to the slot, checked like any other edit before it is written)
  function share(c, s, t) {
    const w = c.key, has = !!t?.kits.length, key = `${w}:${s.slot}:${JSON.stringify(t)}`;
    const codeBox = OE.code?.key === key ? `<input class="oe-code" readonly value="${esc(OE.code.code)}" data-ctl="oe" data-act="selcode" aria-label="Share code">` : '';
    if (OE.imp && OE.impSrc !== S.sel.slot) OE.imp = null;           // read for another save: its slots and fits differ
    const imp = (OE.imp || []).map((o, i) => {
      const op = o.options[0], other = o.character !== w, who = other ? `${chars[o.character]}’s ` : '';
      const notes = [
        other ? `This is ${chars[o.character]}’s outfit, so it goes into ${o.character === 'lucia' ? 'her' : 'his'} outfits: their clothes don’t fit each other.` : '',
        ...(op?.notes || []).map((x) => (x.what === 'flag' ? `The code has flag ${x.from}, a number from the sharer’s own outfit slot, so it goes in with 0.` : `Its name in the game (${esc(x.from)}) isn’t one this save uses, so it goes in named Outfit.`)),
        op?.allowFor.length ? `“Allow garments the game hasn’t written” is turned on for this outfit ${expPill()}: ${chars[o.character]} can’t be given ${esc(op.allowFor.map((g) => o.names[g] || g).join(', '))} as wardrobe items. Shared outfits like this have been worn on a PS5, but the game may still hide the outfit or drop a piece when the save loads.` : '',
        o.problem ? `Can’t go in: ${esc(OE_WHY[o.problem] || o.problem)}.` : '',
      ].filter(Boolean);
      const shown = Object.values(o.names).filter(Boolean);
      const btns = o.options.map((x, j) => `<button type="button" class="small${x.replaces ? ' quiet' : ''}" data-ctl="oe" data-act="put" data-i="${i}" data-j="${j}">${x.replaces ? `Replace ${who}slot ${x.n}` : `Put it in ${who}slot ${x.n}`}</button>`).join('');
      return `<li><span><b>${esc(o.name || `Outfit ${i + 1}`)}</b><small class="faint">${plural(o.count, 'piece', 'pieces')}, ${chars[o.character]}’s${shown.length ? `: ${esc(shown.slice(0, 6).join(', '))}${shown.length > 6 ? ` and ${shown.length - 6} more` : ''}` : ''}</small>
        ${notes.map((x) => `<small>${x}</small>`).join('')}</span>
        <span class="oe-imp-go">${btns || (o.problem ? '' : '<small class="warn-text">No free outfit slot: pick one above to replace it</small>')}</span></li>`;
    }).join('');
    return `<div class="oe-share">
      <div class="row">
        <button type="button" class="small" data-ctl="oe" data-act="code" ${has ? '' : 'disabled'}>Copy share code</button>
        <button type="button" class="small quiet" data-ctl="oe" data-act="export" ${has ? '' : 'disabled'}>Save to a file</button>
        <small class="faint">Codes and files work in Savit and Save Garage.</small></div>
      ${codeBox}
      <details data-ctl="oe" data-act="share" ${OE.share || OE.imp || OE.impErr ? 'open' : ''}><summary>Import a shared outfit</summary>
        <textarea rows="2" data-ctl="oe" data-paste placeholder="Paste a code (SG1-L-… or SG1-J-…), or the whole chat message with one in it" aria-label="Outfit code">${esc(OE.paste)}</textarea>
        <div class="row"><button type="button" class="small" data-ctl="oe" data-act="read">Read the code</button>
          <label class="small btn-file quiet">Open outfit file<input type="file" accept=".json,application/json" data-ctl="oe" data-file></label></div>
        ${OE.impErr ? K.note(esc(OE.impErr), 'bad') : ''}
        ${imp ? `<ul class="oe-imp">${imp}</ul>` : ''}
      </details>
    </div>`;
  }

  // ---- Ready-made looks (moddedlooks.mjs): each goes into a free outfit slot through the Outfit editor's own path, so
  // the editor's check and allow switches apply to it like any outfit made by hand
  const oeOpen = (c, x) => x.listed && !x.unknown && x.slot !== c.current?.slot;
  const lookSlot = (c, lk) => c.slots.find((x) => JSON.stringify(queued(oeKey(c.key, x.slot))?.val ?? null) === JSON.stringify(lk.target));
  CTL.set('ml', (el, ev) => {
    if (ev.type === 'toggle') { D.costumeOpen = el.open; return; }
    if (ev.type !== 'click') return;
    const w = D.who, lk = D.catalog?.looks?.[w]?.find((x) => x.id === el.dataset.id), c = R?.outfitEditor?.characters?.find((x) => x.key === w);
    if (!lk || !c || c.problem) return;
    if (el.dataset.act === 'code') {
      navigator.clipboard?.writeText(lk.code).then(() => toast(`Share code for ${lk.title} copied.`), () => toast(lk.code));
      return;
    }
    const at = lookSlot(c, lk);
    if (at) { OE.slot[w] = at.slot; return paintArea(); }
    const sl = c.slots.find((x) => oeOpen(c, x) && x.empty && !queued(oeKey(w, x.slot)));
    if (!sl) return toast(`${chars[w]} has no empty outfit slot left. Empty one in the Outfit editor first.`, { err: true });
    OE.slot[w] = sl.slot;
    oeQueue(w, { ...sl, n: c.slots.indexOf(sl) + 1 }, lk.target);
    toast(`${lk.title} goes into ${chars[w]}’s outfit slot ${c.slots.indexOf(sl) + 1}. The Outfit editor checks it on this save.`);
    paintArea();
  });
  function looks() {
    const w = D.who, all = D.catalog?.looks?.[w];
    if (!all) return K.panel('Ready-made looks', chars[w], `<p class="faint">${D.err ? `Can’t load the looks: ${esc(D.err)}` : 'Loading…'}</p>`);
    const c = R?.outfitEditor && !bad(R.outfitEditor) ? R.outfitEditor.characters.find((x) => x.key === w) : null;
    const free = c && !c.problem ? c.slots.filter((x) => oeOpen(c, x) && x.empty && !queued(oeKey(w, x.slot))).length : 0;
    const card = (lk) => {
      const at = c && !c.problem ? lookSlot(c, lk) : null, names = lk.target.kits.map(([g]) => lk.names[g] || g);
      const mascot = lk.combos.some((x) => x.id === 'mascot_head');
      const notes = [
        lk.anime ? 'The game has no anime or doll mask: the Creepy Woman Mask stands in for it.' : '',
        ...lk.combos.map((x) => x.note),
        lk.trunkPieces.length && !mascot ? `Saved Outfits takes off ${esc(lk.trunkPieces.map((g) => lk.names[g] || g).join(', '))}: wear it from a car trunk to keep ${lk.trunkPieces.length === 1 ? 'it' : 'them'}.` : '',
      ].filter(Boolean);
      const shown = names.length > 3 ? `${esc(names.slice(0, 3).join(', '))} and ${names.length - 3} more${tip(esc(names.join(', ')), 'Every piece')}` : esc(names.join(', '));
      return `<li class="ml-card${at ? ' queued' : ''}"><div class="ml-head"><b>${esc(lk.title)}</b>${notes.length ? tip(notes.join('<br><br>'), `Notes on ${lk.title}`) : ''}${lk.experimental ? expPill() : ''}</div>
        <small>${shown}</small>
        <div class="row">${at ? `<button type="button" class="small quiet" data-ctl="ml" data-id="${lk.id}">In slot ${c.slots.indexOf(at) + 1}: show it</button>`
          : `<button type="button" class="small" data-ctl="ml" data-id="${lk.id}" ${free ? '' : 'disabled'}>Add to a free slot</button>`}
          <button type="button" class="small quiet" data-ctl="ml" data-act="code" data-id="${lk.id}">Copy code</button></div></li>`;
    };
    const mod = all.filter((lk) => lk.group !== 'costume'), cos = all.filter((lk) => lk.group === 'costume');
    return K.panel('Ready-made looks', `${chars[w]}: ${mod.length} tryhard and modded, ${cos.length} costumes`, `
      <p class="faint">${c?.problem ? `They can’t go in here: ${esc(OE_WHY[c.problem] || c.problem)}.` : free ? `${chars[w]} has ${plural(free, 'empty slot', 'empty slots')} left.` : `${chars[w]} has no empty outfit slot left: empty one in the Outfit editor to add a look.`}</p>
      <ul class="ml-grid">${mod.map(card).join('')}</ul>
      <details data-ctl="ml" ${D.costumeOpen ? 'open' : ''}><summary>Costume looks (${cos.length})${tip('Furry, mascot and uniforms, with other characters’ pieces tried on. None tested on a PS5.')}</summary>
        <ul class="ml-grid">${cos.map(card).join('')}</ul></details>`, { exp: true, help: 'Looks the in-game wardrobe won’t put together, ported from Save Garage. Each goes into an empty outfit slot through the Outfit editor above, which checks it on this save first.' });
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
      ${K.note(`Keep it to a handful.${tip(`No look in a game save has held more than ${Tt.seenMost} tattoos, or ${Tt.kitsMost} pieces in all (${chars[w]}’s base look has ${c.lookKits} now), and a player who put them all on at once saw none of them.`, 'Why only a handful')}`, 'warn')}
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
      return K.panel('Nails', chars[w], `<p class="muted">${w === 'jason' ? 'Jason has no nail polish in a game save.' : `Natural nails: Lucia hasn’t bought a manicure or pedicure yet.${tip('Buy one at the nail salon in the game; then you can switch between the ones she owns here.')}`}</p>`);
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

  // ---- Wear by hash (equip.mjs, edits.equip.<who>: {equip, unequip, addIfMissing, acknowledgeUnverified}; Save Garage's
  // experimental "Equip item by hash"). Look a garment up (GET /api/sg/equip), see what wearing it would change, and
  // queue it only once the engine's preview says it can be applied. Only the armour vest's slot is checked against
  // game-written saves; any other needs "I understand" ticked, or the engine refuses it. The options are part of what
  // was checked, so they lock while anything is queued for that character.
  const EQ = { q: '', r: null, busy: false, add: false, ack: false };
  const EQ_WHY = {
    bad_hash: 'That isn’t a hash: use 1 to 8 hexadecimal digits, such as 0xD63D6549.',
    unknown_item: 'Savit doesn’t know this item, so it won’t write it. Unknown hashes are never written.',
    not_compatible: 'This item isn’t for this character.',
    not_owned: 'The character doesn’t have this item. Tick “Add it to the wardrobe if missing”.',
    unverified_slot: 'No game-written save shows this kind of item worn, so writing it is a guess. Tick “I understand” to try it anyway.',
    no_wardrobe_row: 'The item isn’t in the wardrobe list at its own slot (a locker copy can’t be worn), so there is nothing to put on.',
    no_vest: 'There is no armour vest in the wardrobe to wear.',
    unknown_state: 'Garments in this slot are worn in more than one way, and this save doesn’t show which one this item uses, so it won’t be written.',
    kept_elsewhere: 'The game keeps what is worn at this slot outside the outfit in this save (as it does for hats and glasses), so it can’t be changed here. Use a saved outfit and the in-game wardrobe instead.',
    same_slot: 'Two items for the same slot are queued; only one can be worn.',
    hides_outfit: 'On a PS5 this item made the game hide a whole saved outfit and didn’t show when put on this way, so Savit won’t put it on.',
    equip_layout: 'This save’s wardrobe or worn outfit isn’t laid out the way Savit expects, so nothing can be put on. If another tool edited this save, try one the game wrote itself.',
    verify_failed: 'The change didn’t read back as planned, so nothing would be written.',
    empty_slot: 'Pick a save first.' };
  const eqWhy = (c) => EQ_WHY[c] || `Can’t look this up (${c}).`;
  const eqKey = (w) => `wd:eq:${w}`;
  const HEXQ = /^\s*(?:0x)?([0-9a-f]{1,8})\s*$/i;
  const eqName = (it) => it.label || it.name || `0x${it.hash.toUpperCase()}`;
  function eqLook(hash, mode) {
    const w = D.who, slot = S.sel.slot, q = new URLSearchParams({ src: `slot:${slot}`, who: w, hash });
    const o = queued(eqKey(w))?.val || EQ;
    if (mode) { q.set('mode', mode); q.set('add', o.add ? '1' : '0'); q.set('ack', o.ack ? '1' : '0'); }
    EQ.busy = true; paintArea();
    return api('GET', `/api/sg/equip?${q}`).then((r) => { EQ.r = { who: w, slot, hash, ...r }; })
      .catch((e) => { EQ.r = { who: w, slot, hash, error: e.message }; })
      .finally(() => { EQ.busy = false; paintArea(); });
  }
  function eqQueue(w, v) {
    if (!v.equip.length && !v.unequip.length) { dequeue(eqKey(w)); return; }
    const nm = (h) => v.names[h] || `0x${h.toUpperCase()}`;
    const what = [v.equip.length ? `wear ${v.equip.map(nm).join(', ')}` : '', v.unequip.length ? `take off ${v.unequip.map(nm).join(', ')}` : ''].filter(Boolean);
    enqueue(eqKey(w), { area: 'wardrobe', exp: true, val: v, label: `${chars[w]}: ${what.join('; ')}`,
      edit: { set: ['equip', w], value: { equip: v.equip, unequip: v.unequip, addIfMissing: v.add, acknowledgeUnverified: v.ack } } });
  }
  async function eqStage(mode) {
    const w = D.who, it = EQ.r?.item;
    if (!it?.known || !it.compatible) return;
    await eqLook(it.hash, mode);
    const r = EQ.r;
    if (r.refused || r.error || !r.preview?.length) return;             // refused, or nothing to do: shown, not queued
    const cur = queued(eqKey(w))?.val || { equip: [], unequip: [], names: {}, slots: {}, add: EQ.add, ack: EQ.ack };
    const v = { ...cur, equip: cur.equip.filter((h) => h !== it.hash), unequip: cur.unequip.filter((h) => h !== it.hash),
      names: { ...cur.names, [it.hash]: eqName(it) }, slots: { ...cur.slots, [it.hash]: it.slot } };
    if (mode === 'equip') {
      const n = v.equip.length;
      v.equip = v.equip.filter((h) => v.slots[h] !== it.slot);           // one item a slot: this one replaces the one queued there
      if (v.equip.length < n) r.note = 'It replaces the item queued for the same slot.';
    }
    if (v[mode].length >= 8) { r.note = `At most 8 items to ${mode === 'equip' ? 'wear' : 'take off'} at a time. Save these first.`; return paintArea(); }
    v[mode].push(it.hash);
    eqQueue(w, v);
    r.queued = true;
    paintArea();
  }
  CTL.set('wdeq', (el, ev) => {
    const d = el.dataset;
    if (ev.type === 'input' && d.eqQ !== undefined) {
      EQ.q = el.value;
      const box = el.closest('.wd-eq')?.querySelector('.wd-eq-found');
      if (box) box.innerHTML = eqFound(D.who);
      return;
    }
    if (ev.type === 'change' && d.eqOpt) { EQ[d.eqOpt] = el.checked; if (EQ.r) EQ.r.preview = EQ.r.refused = undefined; return paintArea(); }
    if (ev.type !== 'click') return;
    if (d.eqLook) return eqLook(d.eqLook);
    if (d.eqDo) return eqStage(d.eqDo);
    if (d.eqDrop) {
      const w = D.who, cur = queued(eqKey(w))?.val;
      if (cur) eqQueue(w, { ...cur, equip: cur.equip.filter((h) => h !== d.eqDrop), unequip: cur.unequip.filter((h) => h !== d.eqDrop) });
      return paintArea();
    }
  });
  function eqFound(w) {
    const q = EQ.q.trim().toLowerCase();
    if (q.length < 2) return '<p class="faint">Type two letters or more of a garment’s name or kind, or a hash.</p>';
    const hx = HEXQ.exec(q)?.[1]?.padStart(8, '0');
    const hits = (D.catalog?.items || []).filter((e) => e.c.includes(CODE[w]) && (`${e.name} ${CAT_NAMES[e.cat] || e.cat}`.toLowerCase().includes(q) || (hx && e.id === hx))).slice(0, 20);
    const own = hx && !hits.some((e) => e.id === hx) ? `<li><span><b>0x${esc(hx.toUpperCase())}</b><small class="faint">look up this hash</small></span><button type="button" class="small" data-ctl="wdeq" data-eq-look="${esc(hx)}" aria-label="Look up 0x${esc(hx.toUpperCase())}">Look up</button></li>` : '';
    if (!hits.length && !own) return '<p class="muted">Nothing in the catalogue matches.</p>';
    return `<ul class="wd-eq-hits">${own}${hits.map((e) => `<li><span><b>${esc(e.name)}</b><small class="faint">${esc(CAT_NAMES[e.cat] || e.cat)}, 0x${esc(e.id.toUpperCase())}</small></span><button type="button" class="small" data-ctl="wdeq" data-eq-look="${esc(e.id)}" aria-label="Look up ${esc(e.name)}">Look up</button></li>`).join('')}</ul>`;
  }
  function eqCard(w, r) {
    if (r.error) return K.note(esc(eqWhy(r.error)), 'bad');
    const it = r.item, hash = `0x${it.hash.toUpperCase()}`;
    const STATUS = { worn: 'Worn now', owned: 'In the wardrobe, not worn', not_owned: 'Not in the wardrobe', half: 'Half worn (one of its two marks only)' };
    const off = new Set([...(it.conflicts?.rows || []), ...(it.conflicts?.kits || [])]).size;
    const facts = it.known ? [
      `Slot: ${esc((it.slotName || it.slot || '').replace(/^slotid_wardrobe_/, '').replace(/_/g, ' '))}`,
      it.state !== undefined ? `How it’s worn: ${it.state ? `<code>0x${esc(it.state.toUpperCase())}</code>` : 'unknown'}${it.stateWhy ? `, ${esc(it.stateWhy)}` : ''}` : '',
      `For ${it.who.map((x) => chars[x]).join(' and ') || 'nobody'}${it.compatible ? '' : ` (not ${chars[w]})`}`,
      `${esc(STATUS[it.status] || it.status)}${it.keptElsewhere ? ' (the game keeps this slot outside the outfit in this save, so it can’t be changed here)' : ''}`,
      it.wornOutfit?.saved ? `${chars[w]} is wearing one of the saved outfits, so wearing or taking this off changes that saved outfit too.` : '',
      it.tags?.includes('edited') ? 'Only seen in edited saves, never in one the game wrote.' : '',
      it.verified ? `Checked: ${esc(it.evidence)}` : 'Not checked: no game-written save shows this slot worn. The worn marks are copied from the armour vest’s.',
      off ? `Wearing it takes off ${plural(off, 'other item', 'other items')} at the same slot.` : ''].filter(Boolean) : [];
    const after = r.refused ? `<p class="wd-eq-res bad">Can’t be queued: ${esc(eqWhy(r.refused))}</p>`
      : r.preview?.length ? `<p class="wd-eq-res">${r.queued ? 'Queued. It will' : 'It would'}: ${r.preview.map((p) => esc(p.label)).join('; ')}.${r.note ? ` ${esc(r.note)}` : ''}</p>`
      : r.preview ? '<p class="wd-eq-res">Nothing to change: it’s already that way.</p>' : r.note ? `<p class="wd-eq-res">${esc(r.note)}</p>` : '';
    const can = it.known && it.compatible && !EQ.busy;
    return `<div class="wd-eq-card${it.known && it.compatible ? '' : ' bad'}">
      <p><b>${esc(it.known ? eqName(it) : it.label || 'Unknown item')}</b> <code>${esc(hash)}</code>${it.known && it.label && it.name && it.name !== it.label ? ` <span class="faint">${esc(it.name)}</span>` : ''}</p>
      ${it.known ? `<ul class="faint">${facts.map((f) => `<li>${f}</li>`).join('')}</ul>` : `<p class="faint">${esc(eqWhy('unknown_item'))}</p>`}
      <div class="row"><button type="button" class="primary small" data-ctl="wdeq" data-eq-do="equip" ${can ? '' : 'disabled'}>Wear it</button>
        <button type="button" class="small" data-ctl="wdeq" data-eq-do="unequip" ${can ? '' : 'disabled'}>Take it off</button></div>${after}</div>`;
  }
  function wear() {
    const w = D.who, q = queued(eqKey(w)), v = q?.val, o = v || EQ, r = EQ.r && EQ.r.who === w && EQ.r.slot === S.sel.slot ? EQ.r : null;
    const staged = v ? [...v.equip.map((h) => ['Wear', h]), ...v.unequip.map((h) => ['Take off', h])] : [];
    return K.panel('Wear by hash', `${chars[w]}: items the in-game wardrobe doesn’t list`, `<div class="wd-eq">
      <input type="search" class="wd-eq-q" data-ctl="wdeq" data-eq-q placeholder="A garment’s name or kind, or a hash such as 0xD63D6549" value="${esc(EQ.q)}" autocomplete="off" spellcheck="false" aria-label="Find a garment">
      <div class="wd-eq-found">${eqFound(w)}</div>
      <div class="wd-opts wd-eq-opts"><label class="check"><input type="checkbox" data-ctl="wdeq" data-eq-opt="add" ${o.add ? 'checked' : ''} ${v ? 'disabled' : ''}><span>Add it to the wardrobe if missing</span></label>
        <label class="check"><input type="checkbox" data-ctl="wdeq" data-eq-opt="ack" ${o.ack ? 'checked' : ''} ${v ? 'disabled' : ''}><span>I understand this slot isn’t checked <small class="faint">needed for anything but the armour vest</small></span></label></div>
      ${v ? '<p class="faint">These options were part of the check when you queued; take the queued items out to change them.</p>' : ''}
      ${EQ.busy && !r ? '<p class="muted">Looking it up…</p>' : r ? eqCard(w, r) : ''}
      ${staged.length ? `<h4 class="wp-h">Queued for ${chars[w]}</h4><ul class="wd-eq-staged">${staged.map(([k, h]) => `<li><span>${k} <b>${esc(v.names[h] || '')}</b> <code>0x${esc(h.toUpperCase())}</code></span><button type="button" class="quiet small" data-ctl="wdeq" data-eq-drop="${esc(h)}" aria-label="Take ${esc(v.names[h] || h)} out of the queue">Remove</button></li>`).join('')}</ul>` : ''}
      </div>`, { exp: true, help: `Puts one garment on ${chars[w]} or takes it off, for items the in-game wardrobe doesn’t list (gloves, bags and so on). It writes the two marks the game writes for a worn garment; only the armour vest’s are checked against saves the game wrote. In a PS5 test Jason’s sports gloves 0xD63D6549 didn’t show when put on this way and hid any saved outfit holding them, so they are refused. Masks and some face items come off when the game saves and loads again.` });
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
      ${K.part(r, 'outfitEditor', 'Outfit editor', outfitEditor)}
      ${K.part(r, 'outfitEditor', 'Ready-made looks', looks)}
      ${wear()}
      ${K.part(r, 'barber', 'Barber', barber)}
      ${K.part(r, 'tattoos', 'Tattoos', tattoos)}
      <div class="cols wd-cols">${K.part(r, 'storyHair', 'Story hairstyles', storyHair)}${K.part(r, 'nails', 'Nails', nailsPanel)}</div>
      ${K.part(r, 'wardrobe', 'Take things out', removing)}`;
  }

  edArea({ id: 'wardrobe', name: 'Wardrobe', parts: ['items', 'outfits', 'outfitEditor', 'wardrobe', 'barber', 'tattoos', 'storyHair', 'nails'], render });
})();
