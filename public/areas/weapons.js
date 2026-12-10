/* The Weapons and ammo area of the Edit tab: guns (lib/sg/guns.mjs) added per character, legendary finishes, the story's
   standout weapons, every finish and part on the guns they have, ammo levels (savedit_ammo) and ammo types they lack
   (ammo.mjs), consumables, each gun's kits and parts (gungear.mjs), and the unlock fix for finishes the game shows
   locked (weaponunlocks.mjs). Edits: edits.guns, edits.ammo, edits.missingAmmo, edits.consumables, edits.gunGear,
   edits.fixVariants. */
'use strict';
(() => {
  const WHO = ['lucia', 'jason'];
  const W = { who: 'lucia' };
  const other = (w) => (w === 'lucia' ? 'jason' : 'lucia');
  const INV = { 0: 'lucia', 1: 'jason' };          // guns.NTH: the inventory each character's items are in
  let NAMES = new Map();                             // gun or kit hex -> label

  function names(G) {
    const m = new Map();
    for (const c of G?.characters || []) for (const k of ['offered', 'owned', 'left', 'experimental', 'experimentalOwned', 'experimentalLeft', 'copyable']) for (const g of c[k] || []) m.set(g.id, g.label);
    for (const c of G?.characters || []) for (const g of c.legendary || []) { m.set(g.id, g.label); if (!m.has(g.gun)) m.set(g.gun, g.gunLabel); }
    for (const s of G?.standout?.weapons || []) { m.set(s.id, s.label); if (!m.has(s.gun)) m.set(s.gun, s.gunLabel); }
    return m;
  }
  const gunName = (hex) => NAMES.get(String(hex).split('#')[0]) || `Gun ${String(hex).split('#')[0]}`;
  const qn = (w) => [...pend().entries()].filter(([k, x]) => x.area === 'weapons' && k.includes(`:${w}`)).length;

  CTL.set('wp-who', (el, ev) => { if (ev.type === 'click' && el.dataset.who) { W.who = el.dataset.who; paintArea(); } });
  function switcher(G) {
    return `<div class="wp-who" role="tablist" aria-label="Whose weapons">${WHO.map((w) => {
      const c = G?.characters?.find((x) => x.key === w), n = qn(w);
      return `<button type="button" role="tab" aria-selected="${W.who === w}" class="${W.who === w ? 'on' : ''}" data-ctl="wp-who" data-who="${w}">
        <b>${chars[w]}</b><small>${c ? `${c.items.toLocaleString()} items, ${c.itemsFree.toLocaleString()} free` : ''}${n ? `, ${n} queued` : ''}</small></button>`;
    }).join('')}</div>`;
  }

  // ---- guns
  const gunItem = (g, extra = '') => ({ id: g.id, label: g.label, sub: [g.kind, extra, g.discovered === false ? 'not yet in the compendium' : '', g.rows ? `${g.rows} item rows` : ''].filter(Boolean).join(', '), group: g.kind || 'Melee and other' });
  function guns(G) {
    const c = G.characters.find((x) => x.key === W.who); if (!c) return '';
    if (c.problem) return K.panel('Guns', chars[W.who], K.note(`Can't add guns here: ${esc(c.problem)}.`));
    const w = W.who, sortK = (a, b) => (a.group || '').localeCompare(b.group || '') || a.label.localeCompare(b.label);
    const verified = c.offered.filter((g) => !c.owned.some((o) => o.id === g.id)).map((g) => gunItem(g)).sort(sortK);
    const exp = c.experimental.map((g) => gunItem(g)).sort(sortK);
    const copy = c.copyable.map((g) => gunItem(g, `as ${g.fromName} has it`)).sort(sortK);
    const pick = (key, items, put, what, opts = {}) => K.pick({ key, area: 'weapons', items, put, cols: 250, all: 'Pick all', empty: 'Nothing to add.', ...opts,
      text: (x) => `${chars[w]}: ${what} ${x.length > 3 ? `${x.length} guns` : x.map((y) => y.label).join(', ')}` });
    return K.panel('Guns', `${chars[w]} has ${(c.owned.length + c.experimentalOwned.length).toLocaleString()} of the guns offered here`, `
      <p class="faint">New guns go in the ${esc(G.addedTo || 'trunk')}, as the game puts a bought gun, with their standard kit and ammo.</p>
      <h4 class="wp-h">Tested in the game</h4>${pick(`wp:guns:${w}`, verified, (ids) => ({ set: ['guns', w], value: ids }), 'guns added:')}
      ${exp.length ? `<h4 class="wp-h">More guns ${expPill('Added the same way, but not seen in the game after an edit yet')}</h4>${pick(`wp:gunsx:${w}`, exp, (ids) => ({ set: ['guns', 'experimental', w], value: ids }), 'guns added (experimental):', { exp: true })}` : ''}
      ${copy.length ? `<h4 class="wp-h">Copied from ${chars[other(w)]} ${expPill()}</h4>${pick(`wp:gunsc:${w}`, copy, (ids) => ({ set: ['guns', 'copy', w], value: ids }), 'guns copied:', { exp: true })}` : ''}`, { exp: G.risk !== 'tested' });
  }
  function legendary(G) {
    const c = G.characters.find((x) => x.key === W.who); if (!c || c.problem || !G.legendaryWorking) return '';
    const w = W.who, have = new Set(c.legendaryOwned.map((g) => g.id));
    const items = c.legendary.filter((g) => !have.has(g.id)).map((g) => ({ id: g.id, label: g.label, group: g.gunLabel,
      sub: [g.withGun ? `adds the ${g.gunLabel} too` : '', g.edition ? 'edition only' : '', g.seen ? '' : 'not seen in a game save', g.ps5Tested ? 'tested on a PS5' : ''].filter(Boolean).join(', ') }))
      .sort((a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label));
    return K.panel('Legendary weapons', `${have.size} of ${c.legendary.length} found`, `<p class="faint">The reward and ex-con finishes the game hands out for jobs, secrets and collectibles. Each goes under its gun and is put in use in place of the finish ${chars[w]} had on it.</p>
      ${K.pick({ key: `wp:leg:${w}`, area: 'weapons', exp: true, items, cols: 260, all: 'Pick all', empty: 'Every legendary weapon offered here is found.',
        put: (ids) => ({ set: ['guns', 'legendary', w], value: ids }), text: (x) => `${chars[w]}: legendary ${x.length > 3 ? `${x.length} weapons` : x.map((y) => y.label).join(', ')}` })}`, { exp: true });
  }
  function standout(G) {
    const S2 = G.standout; if (!S2 || S2.problem || !S2.weapons.length) return '';
    const items = S2.weapons.map((s) => ({ id: s.id, label: s.label, group: s.gunLabel, done: s.state === 'owned',
      sub: s.state === 'needs_gun' ? `needs the ${s.gunLabel} (${s.needs.join(' or ')})` : s.story ? 'a story reward' : 'ready to add' }));
    return K.panel('Standout weapons', `${S2.owned} of ${S2.weapons.length}, for ${chars[S2.active] || 'the active character'}`, `<p class="faint">The award finishes the story and side jobs hand out. One whose gun the character lacks comes with the gun.</p>
      ${K.pick({ key: 'wp:standout', area: 'weapons', exp: true, items, cols: 260, put: (ids) => ({ set: ['guns', 'standout'], value: ids }), text: (x) => `Standout weapons: ${x.length > 3 ? x.length : x.map((y) => y.label).join(', ')}` })}`, { exp: true });
  }
  function armory(G) {
    const ch = G.characters.filter((c) => !c.problem), sum = (k) => ch.reduce((n, c) => n + (c.finishes?.[k] || 0), 0);
    const sw = (k, label, hint, value) => K.check({ key: `wp:arm:${k}`, area: 'weapons', exp: true, label, hint, text: label, put: () => ({ set: ['guns', k], value }) });
    return K.panel('Finishes, parts and discovery', 'on the guns each character has', `
      ${sw('variants', `Every finish on the guns they have (${sum('variants').toLocaleString()})`, 'Each camo or kit the reference saves show for that gun. One inventory row each.', { lucia: 'all', jason: 'all' })}
      ${sw('mods', `Every extra part on the guns they have (${sum('mods').toLocaleString()})`, 'Owned but not fitted, as the reference saves show them.', { lucia: 'all', jason: 'all' })}
      ${sw('discover', `Mark every weapon and finish discovered${G.discover ? ` (${G.discover.missing.toLocaleString()} not yet)` : ''}`, 'Ticks them off in the compendium, which Completion counts. It gives nobody anything.', true)}
      ${sw('named', `Also the finishes only named in the game's text${G.discover ? ` (${G.discover.missingNamedFinishes})` : ''}`, 'Never seen in a save yet, so riskier.', true)}`, { exp: true });
  }

  // ---- ammo and consumables
  function ammo(A) {
    const w = W.who, rows = (A.rows || []).filter((r) => INV[r.inv] === w);
    const nums = rows.map((r) => K.num({ key: `wp:ammo:${w}:${r.inv}:${r.idx}`, area: 'weapons', label: r.label, value: r.value, min: 0, max: r.max, maxLabel: `Full (${r.max})`,
      put: (v) => ({ push: ['ammo'], value: { inv: r.inv, idx: r.idx, value: r.value, newValue: v } }), text: (a, b) => `${chars[w]}'s ${r.label.toLowerCase()}: ${a} to ${b}` })).join('');
    const low = rows.filter((r) => r.value < r.max);
    const M = A.missing?.characters?.find((c) => c.key === w);
    const miss = M && !M.problem && M.missing.length ? `<h4 class="wp-h">Ammo types ${chars[w]} has none of ${expPill()}</h4>${K.pick({ key: `wp:miss:${w}`, area: 'weapons', exp: true, cols: 220, all: 'Pick all',
      items: M.missing.map((m) => ({ id: m.id, label: m.label, sub: `${m.full} rounds${m.special ? ', special' : ''}` })), put: (ids) => ({ set: ['missingAmmo', w], value: ids }),
      text: (x) => `${chars[w]}: ammo added, ${x.length > 3 ? `${x.length} types` : x.map((y) => y.label).join(', ')}` })}` : '';
    return K.panel('Ammo', `${chars[w]}: ${rows.length} kinds carried`, `${rows.length ? `<div class="wp-ammo">${nums}</div>` : '<p class="muted">No ammo rows for this character.</p>'}
      ${low.length > 1 ? `<button type="button" class="small" data-ctl="wp-fill" data-who="${w}">Fill every kind (${low.length})</button>` : ''}${miss}`);
  }
  CTL.set('wp-fill', (el, ev) => {
    if (ev.type !== 'click') return;
    const A = LAST?.ammo, w = el.dataset.who; if (!A) return;
    for (const r of A.rows.filter((x) => INV[x.inv] === w && x.value < x.max)) {
      enqueue(`wp:ammo:${w}:${r.inv}:${r.idx}`, { area: 'weapons', val: r.max, label: `${chars[w]}'s ${r.label.toLowerCase()}: ${r.value} to ${r.max}`, edit: { push: ['ammo'], value: { inv: r.inv, idx: r.idx, value: r.value, newValue: r.max } } });
    }
    paintArea();
  });
  function consumables(Cs) {
    const c = Cs.characters.find((x) => x.key === W.who); if (!c) return '';
    if (c.problem) return K.panel('Consumables', chars[W.who], K.note(`Can't be changed here: ${esc(c.problem)}.`));
    const w = W.who;
    return K.panel('Consumables', `${chars[w]}: pills, drinks and boosts`, K.pick({ key: `wp:cons:${w}`, area: 'weapons', exp: Cs.risk !== 'tested', cols: 200, all: 'Fill them all',
      items: c.consumables.map((x) => ({ id: x.id, label: x.label, sub: `${x.value} of ${x.max}`, done: x.value >= x.max })), put: (ids) => ({ set: ['consumables', w], value: ids }),
      text: (x) => `${chars[w]}: consumables filled, ${x.length > 3 ? `${x.length} kinds` : x.map((y) => y.label).join(', ')}` }) + '<p class="faint">Each one picked goes up to the most the game lets a character carry.</p>', { exp: Cs.risk !== 'tested' });
  }

  // ---- each gun's kits and parts
  const kitName = (k) => (k.standard ? 'Standard kit' : NAMES.get(k.item) || (k.award ? 'Award kit' : `Kit ${String(k.name || k.item).replace(/^weaponkit_/, '').replace(/_/g, ' ')}`));
  const REASON = { standard_kit: 'the standard kit stays', factory: 'a factory part stays', award: 'an award kit stays', last_kit: "the gun's last kit", no_standard_kit: 'in use, and the gun has no standard kit', with_kit: 'goes with its kit', done: 'already as the game starts it' };
  function gear(GG) {
    const g = GG?.[W.who], w = W.who;
    if (!g) return '';
    if (g.problem) return K.panel('Kits and parts', chars[w], K.note(`Can't be changed here: ${esc(g.problem)}.`));
    const keys = Object.keys(g.guns || {}).sort((a, b) => gunName(a).localeCompare(gunName(b)));
    if (!keys.length) return K.panel('Kits and parts', chars[w], '<p class="muted">No gun with kits.</p>');
    const act = (kind, gun, item, kit, label) => {
      const key = `wp:gear:${w}:${kind}:${gun}:${item}`, q = queued(key);
      const value = { owner: w, gun, item, ...(kit ? { kit } : {}) };
      return `<button type="button" class="small ${q ? '' : 'quiet'}" data-ctl="wp-gear" data-k="${esc(key)}" data-kind="${kind}" data-v="${esc(JSON.stringify(value))}" data-label="${esc(label)}" aria-pressed="${!!q}">${kind === 'remove' ? (q ? 'Removing' : 'Remove') : q ? 'Fitting' : 'Fit'}</button>`;
    };
    const guns = keys.map((gk) => {
      const G1 = g.guns[gk], gname = gunName(gk);
      const kits = G1.kits.map((k) => {
        const parts = (k.parts || []).map((p) => `<li class="${p.equipped ? 'on' : ''}"><span>${esc(p.name || p.item)}${p.equipped ? ' <small class="faint">fitted</small>' : ''}</span>
          <span>${!p.equipped && k.equipped ? act('use', gk, p.item, k.item, `${chars[w]}'s ${gname}: fit ${p.name}`) : ''}${p.remove ? `<small class="faint">${esc(REASON[p.remove] || p.remove)}</small>` : act('remove', gk, p.item, k.item, `${chars[w]}'s ${gname}: remove ${p.name}`)}</span></li>`).join('');
        return `<div class="wp-kit${k.equipped ? ' on' : ''}"><div class="wp-kit-h"><b>${esc(kitName(k))}</b>${k.equipped ? '<small class="faint">in use</small>' : ''}
          <span>${!k.equipped ? act('use', gk, k.item, null, `${chars[w]}'s ${gname}: put ${kitName(k)} in use`) : ''}${k.remove ? '' : act('remove', gk, k.item, null, `${chars[w]}'s ${gname}: remove ${kitName(k)}`)}</span></div>
          ${parts ? `<ul class="wp-parts">${parts}</ul>` : ''}</div>`;
      }).join('');
      const rk = `wp:gear:${w}:reset:${gk}`, rq = queued(rk);
      return `<details class="wp-gun"${G1.odd?.length ? ' open' : ''}><summary><b>${esc(gname)}</b><span class="faint">${G1.kits.length} ${G1.kits.length === 1 ? 'kit' : 'kits'}, ${G1.kits.reduce((n, k) => n + (k.parts?.length || 0), 0)} parts</span>${G1.odd?.length ? '<span class="bad-text">not as the game writes it</span>' : ''}</summary>
        ${kits}<div class="row">${G1.reset?.ok ? `<button type="button" class="small ${rq ? '' : 'quiet'}" data-ctl="wp-gear" data-k="${esc(rk)}" data-kind="reset" data-v="${esc(JSON.stringify({ owner: w, gun: gk }))}" data-label="${esc(`${chars[w]}'s ${gname}: back to the standard kit`)}" aria-pressed="${!!rq}">${rq ? 'Resetting' : 'Reset to the standard kit'}</button>` : G1.reset?.why ? `<small class="faint">Reset: ${esc(REASON[G1.reset.why] || G1.reset.why)}</small>` : ''}</div></details>`;
    }).join('');
    return K.panel('Kits and parts', `${chars[w]}'s ${keys.length} guns with kits`, `<p class="faint">What each gun holds, item by item. Removing a fitted part fits the factory one; removing the kit in use puts the standard kit in use.</p>${guns}`, { exp: true });
  }
  CTL.set('wp-gear', (el, ev) => {
    if (ev.type !== 'click') return;
    const d = el.dataset;
    if (queued(d.k)) dequeue(d.k);
    else enqueue(d.k, { area: 'weapons', exp: true, val: true, label: d.label, edit: { push: ['gunGear', d.kind], value: JSON.parse(d.v) } });
    paintArea();
  });

  function unlocks(U) {
    if (!U || U.problem || !(U.count + U.garments)) return '';
    return K.panel('Locked finishes', 'owned but shown locked', `${K.note(`${U.count ? `${U.count} weapon ${U.count === 1 ? 'finish' : 'finishes'}` : ''}${U.count && U.garments ? ' and ' : ''}${U.garments ? `${U.garments} ${U.garments === 1 ? 'garment' : 'garments'}` : ''} are owned but still locked in the game's unlock lists, so the game may not let you pick them.`, 'warn')}
      ${K.check({ key: 'wp:fixVariants', area: 'weapons', label: 'Unlock what they own', text: 'Unlock lists: everything owned unlocked', put: () => ({ set: ['fixVariants'], value: true }) })}`);
  }

  let LAST = null;
  function render(r) {
    LAST = r; NAMES = names(r.guns);
    const part = (k, t, f) => K.part(r, k, t, f);
    return `${switcher(bad(r.guns) ? null : r.guns)}
      ${part('weaponUnlocks', 'Locked finishes', unlocks)}
      ${part('guns', 'Guns', guns)}
      <div class="cols wp-cols">${part('ammo', 'Ammo', ammo)}${part('consumables', 'Consumables', consumables)}</div>
      ${bad(r.guns) ? '' : legendary(r.guns)}
      ${part('gunGear', 'Kits and parts', gear)}
      <h3 class="wp-more-h">For both</h3>
      ${bad(r.guns) ? '' : `${standout(r.guns)}${armory(r.guns)}`}`;
  }

  edArea({ id: 'weapons', name: 'Weapons and ammo', parts: ['guns', 'ammo', 'consumables', 'gunGear', 'weaponUnlocks'], render });
})();
