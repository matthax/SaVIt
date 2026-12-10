// Port of NotHGM/save-garage engine/hideoutwatches.py (GPL-3.0, with the additional terms in NOTICE): the gang hideout
// watch repair (issue #116; EXPERIMENTAL, not tested on a PS5). A hideout keeps saying 'key items not all collected'
// when its one item left is a luxury watch the character already owns (likely from a bulk add): the pickup doesn't
// register. The repair takes those watch garments out of the wardrobe so the pickup can give the watch again; nothing in
// the gang operation itself is written. LOCATION_GARMENT maps which watch each hideout gives (from game-written saves);
// an unmapped hideout (Watson Bay Safehouse) lists the brand's watches for the player to pick one by one. KEPT: the
// watch of every hideout already looted, Jason's Halifax watch, and a watch tied to a luxury-watch collectible marked
// found. The other way out is gangs.mjs's experimental clear, which runs first in a save edit.
import * as collectibles2 from './collectibles2.mjs';
import * as fl from './featurelib.mjs';
import * as gangs from './gangs.mjs';
import * as garmentnames from './garmentnames.mjs';
import * as guns from './guns.mjs';
import * as items from './items.mjs';
import * as money from './money.mjs';
import { u32 } from './py.mjs';

export const FEATURE = 'hideoutWatches';
export const J = money.joaat;

export const BRANDS = { 'Crowex Watch': 'crowex', 'Blanc & Giroux Watch': 'blancgiroux', 'Novak Watch': 'novak' };
export const LOCATION_GARMENT = {
  compoundkoltbowlingalley: ['jason', 'garment_s01_watchcrowex_mr1_002_002'],
  compoundlapolillanegrafishwarehouse: ['lucia', 'garment_s01_watchcrowex_fr1_002_001'],
  compoundguardiabrothersstagingpoint: ['lucia', 'garment_s01_watchcrowex_fr1_000_001'],
  compoundguardiabrothersdistributioncenter: ['jason', 'garment_s01_watchblancgiroux_mr1_000_003'],
  compoundcriminalweaponsexport: ['lucia', 'garment_s01_watchcrowex_fr1_002_003'],
};
export const STORY_WATCHES = [['jason', 'garment_s01_watchcrowex_mr1_002_001']];          // the Halifax mission's watch
export const COLLECTIBLE_GARMENT = { blancgiroux005: ['lucia', 'garment_s01_watchblancgiroux_fr1_000_001'],
  blancgiroux003: ['jason', 'garment_s01_watchblancgiroux_mr1_001_001'] };
export const WHO_CODE = { lucia: 'L', jason: 'J' };

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const tags = (h) => items.ITEMS.get(h).tg || [];

// The catalogue's luxury watch garments of one character (tag 'watch'), of one brand or all: Map hash -> name
export function _watches(who, brand = null) {
  const out = new Map();
  for (const [h, e] of items.ITEMS) {
    if ((e.tg || []).includes('watch') && e.c === WHO_CODE[who]
        && (brand === null || e.n.startsWith('garment_s01_watch' + brand + '_'))) out.set(h, e.n);
  }
  return out;
}

// Whether both characters own every watch garment of this brand a game-written save has shown (tag 'game'), so
// whichever one an unmapped hideout gives, the character picking it up has it already. False for Novak (no garments).
export function brand_owned(owned, brand) {
  for (const who of ['lucia', 'jason']) {
    const game = [..._watches(who, brand).keys()].filter((h) => tags(h).includes('game'));
    const mine = owned[who] || new Set();
    if (!game.length || !game.every((h) => mine.has(h))) return false;
  }
  return true;
}

// [{who: Set of luxury watch garment hashes in its wardrobe, worn or not}, {who: Set of those worn}]
function _owned_save(b) {
  const [, invs] = guns._inventories(new fl.Save(b).text(money.SEC_INV));
  const owned = {}, worn = {};
  for (const [who, , nth] of items.CHARACTERS) {
    const inv = invs[nth];
    const v = guns._view(inv, who);
    const flags = items._column(inv[items.K_WARDROBE][items.F]);
    const mine = _watches(who);
    const rows = v.rows.filter((r) => mine.has(r.item) && r.list === 4);
    owned[who] = new Set(rows.map((r) => r.item));
    worn[who] = new Set(rows.filter((r) => r.pos < flags.length && flags[r.pos] === true).map((r) => r.item));
  }
  return [owned, worn];
}

// replaceable for tests, as unittest's mock.patch.object(HW, '_owned', ...): _patch({_owned: fn}) returns the undo
export let _owned = _owned_save;
export function _patch(vals) {
  const old = {};
  for (const [k, v] of Object.entries(vals)) {
    if (k === '_owned') { old[k] = _owned; _owned = v; } else throw new Error(`hideoutwatches._patch: ${k}`);
  }
  return () => { _patch(old); };
}

// The luxury-watch collectibles marked found (collectibles2), or an empty set when that section can't be read
export function _collectibles_found(b) {
  const c2 = collectibles2;
  let tabs;
  try { tabs = c2._tables(new fl.Save(b).text(c2.SEC)); } catch { return new Set(); }
  const out = new Set();
  for (const [name, h] of Object.entries(c2.WATCHES)) {
    const ps = tabs.U.pos.get(u32(h));
    if (ps && [c2.DONE, c2.RETURNED].includes(c2._entry(tabs, 'U', ps[0])[1])) out.add(name);
  }
  return out;
}

const tk = (w, h) => `${w},${h}`;
const untk = (k) => { const [w, h] = k.split(','); return [w, Number(h)]; };

// {feature, locations: [{owner, label, brand, slot, garments: [{who, name}], basis, canRepair, why}], keep, offered}:
// every hideout watch slot not taken, with the watches the repair would remove for it
export function read(b) {
  let g, owned, worn;
  try {
    g = gangs.read(b);
    [owned, worn] = _owned(b);
  } catch {
    return { feature: FEATURE, locations: [], problem: 'layout_changed', risk: 'experimental', offered: false };
  }
  const found = _collectibles_found(b);
  const keep = new Set(STORY_WATCHES.map(([w, n]) => tk(w, J(n))));
  for (const [c, [w, n]] of Object.entries(COLLECTIBLE_GARMENT)) if (found.has(c)) keep.add(tk(w, J(n)));
  const taken_watch = [], stuck = [];
  for (const loc of g.locations) {
    for (const sl of loc.items) {
      const brand = BRANDS[sl.item || ''];
      if (brand === undefined) continue;
      (sl.taken ? taken_watch : stuck).push([loc, sl, brand]);
    }
  }
  for (const [loc] of taken_watch) {
    if (has(LOCATION_GARMENT, loc.owner)) {
      const [w, n] = LOCATION_GARMENT[loc.owner];
      keep.add(tk(w, J(n)));
    }
  }
  const out = [];
  for (const [loc, sl, brand] of stuck) {
    let targets = new Set(), basis = 'known';
    if (brand === 'novak') {
      basis = 'no_garment';
    } else if (has(LOCATION_GARMENT, loc.owner)) {
      const [w, n] = LOCATION_GARMENT[loc.owner];
      if (owned[w].has(J(n))) targets.add(tk(w, J(n)));
    } else {
      basis = 'bulk';
      for (const w of ['lucia', 'jason']) {
        const whole = [..._watches(w, brand).keys()];
        const mine = whole.filter((h) => owned[w].has(h));
        // the sign of a bulk add: the brand's whole set, or a watch of it only ever seen in edited saves
        if (whole.length && (whole.every((h) => owned[w].has(h)) || mine.some((h) => tags(h).includes('edited')))) {
          for (const h of mine) targets.add(tk(w, h));
        }
      }
    }
    targets = [...targets].filter((k) => !keep.has(k)).map(untk);
    const is_worn = targets.filter(([w, h]) => worn[w].has(h)).map(([, h]) => items.ITEMS.get(h).n).sort();
    const why = basis === 'no_garment' ? 'no_garment' : is_worn.length ? 'worn' : !targets.length ? 'not_owned' : null;
    const order = (a, z) => (Number(a[0] !== 'lucia') - Number(z[0] !== 'lucia'))
      || (items.ITEMS.get(a[1]).n < items.ITEMS.get(z[1]).n ? -1 : items.ITEMS.get(a[1]).n > items.ITEMS.get(z[1]).n ? 1 : 0);
    out.push({ owner: loc.owner, label: loc.label, gang: loc.gang, item: sl.item, brand,
      slot: sl.slot, basis, canRepair: why === null, why, worn: is_worn,
      garments: [...targets].sort(order).map(([w, h]) => ({ who: w, name: items.ITEMS.get(h).n, id: fl.hexid(h),
        label: (garmentnames.parts(h) || [null])[0] ?? null })) });
  }
  const keepList = [...keep].map(untk)
    .sort((a, z) => (a[0] < z[0] ? -1 : a[0] > z[0] ? 1 : a[1] - z[1]))
    .filter(([w, h]) => (owned[w] || new Set()).has(h))
    .map(([w, h]) => ({ who: w, name: items.ITEMS.get(h).n }));
  return { feature: FEATURE, locations: out, risk: 'experimental', offered: out.some((x) => x.canRepair), keep: keepList };
}

// Every hideout's stats owner name as read() reports it
export function gangs_owners() {
  return new Set(gangs.LOCATIONS.map(([name]) => (typeof name === 'string' ? name
    : (gangs.CRACKED.has(name) ? gangs.CRACKED.get(name)[0] : fl.hexid(name)))));
}

// choice: {locations: [owner, ...] | 'all', watches: {owner: ['<8 hex>', ...]}} -> [new bytes, log].
// 'locations' repairs the hideouts whose watch is mapped (basis 'known'): their one watch goes. A hideout whose watch
// isn't mapped (basis 'bulk') is never repaired by 'locations' or 'all': only the watches picked for it one by one in
// 'watches' go, each of them one read() lists for that hideout. Only hideouts read() offers.
export function apply(b, choice = null) {
  const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  if (!isObj(choice) || Object.keys(choice).some((k) => k !== 'locations' && k !== 'watches')) throw new fl.FeatureError('bad_request');
  const want = has(choice, 'locations') ? choice.locations : [];
  if (want !== 'all' && (!Array.isArray(want) || !want.every((x) => typeof x === 'string'))) throw new fl.FeatureError('bad_request');
  const each = has(choice, 'watches') ? choice.watches : {};
  if (!isObj(each) || !Object.values(each).every((v) => Array.isArray(v) && v.every((i) => typeof i === 'string'))) {
    throw new fl.FeatureError('bad_request');
  }
  const r = read(b);
  if (r.problem) throw new fl.FeatureError(r.problem);
  const offered = new Map(r.locations.filter((x) => x.canRepair).map((x) => [x.owner, x]));
  const asked = want === 'all' ? new Set(offered.keys()) : new Set([...want, ...Object.keys(each)]);
  if (r.locations.some((x) => asked.has(x.owner) && x.why === 'worn') && want !== 'all') throw new fl.FeatureError('garment_worn');
  const stuck = new Set(r.locations.map((x) => x.owner));
  const owners = gangs_owners();
  if ([...asked].some((x) => !stuck.has(x) && !owners.has(x))) throw new fl.FeatureError('not_offered');   // not a hideout at all
  // a hideout no longer stuck (its watch taken meanwhile, or nothing of it owned): nothing to do for it
  const targets = { lucia: new Set(), jason: new Set() };
  const picks = [];
  for (const o of [...asked].filter((x) => offered.has(x)).sort()) {
    const loc = offered.get(o);
    let targets_add;
    if (loc.basis === 'known') {
      if (each[o] && each[o].length) throw new fl.FeatureError('not_offered');   // a mapped hideout's watch isn't picked one by one
      if (want === 'all' || want.includes(o)) targets_add = loc.garments.map((g) => [g.who, parseInt(g.id, 16)]);
      else continue;
    } else {                                                 // unmapped: only the watches picked one by one
      const ids = new Map(loc.garments.map((g) => [g.id, g]));
      const chosen = (each[o] || []).map((x) => x.toLowerCase());
      const brand = new Set(['lucia', 'jason'].flatMap((w) => [..._watches(w, loc.brand).keys()].map(fl.hexid)));
      if (chosen.some((x) => !brand.has(x))) throw new fl.FeatureError('not_offered');   // not a watch of this hideout's brand
      targets_add = chosen.filter((x) => ids.has(x)).map((x) => [ids.get(x).who, parseInt(x, 16)]);   // one gone already: nothing to do
    }
    if (targets_add.length) picks.push(o);
    for (const [w, h] of targets_add) targets[w].add(h);
  }
  if (!Object.values(targets).some((x) => x.size)) return [b, []];
  const s = new fl.Save(b);
  const [t2, removed] = items.remove_garments(s.text(money.SEC_INV), targets);
  if (!Object.keys(removed).length) return [b, []];
  s.set_text(money.SEC_INV, t2);
  const log = Object.entries(removed).map(([w, hs]) => ({ what: 'completion', label: `Hideout watches removed (${items.NAME[w]})`,
    from: '', to: hs.length, character: w, items: hs.map((h) => items.ITEMS.get(h).n).sort(),
    hideouts: picks.map((o) => offered.get(o).label) }));
  return [s.build(), log];
}
