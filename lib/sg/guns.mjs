// Port of NotHGM/save-garage engine/guns.py (GPL-3.0, with the additional terms in NOTICE): add the guns a character
// doesn't have yet, built the way the game writes a gun it gives you, and the finishes, extra parts, legendary and
// standout kits under the guns it has (the Ammo tab's guns).
//
// WHAT IT CHANGES (inventory section d3f59a5e, Lucia's inventory 0 and Jason's inventory 1 only): per added gun one
// weapons-list row (list 3, 14 columns) under the character's weapon container at slotid_owned_weapons_0 (stored: the
// car's trunk) with Quantities 1, not equipped, DamageModes 0, AttachPoints 0xFFFFFFFF, Locations 0, SourceLocations the
// InventoryId, favourite; its kit and default parts in the main list (gundata / gunvariants / gamekits recipes), each
// 1 and equipped; ParentGuids and Items entries; the gun in OwnedWeaponsHistory (sorted). Thrown weapons: the row at
// slotid_unowned_weapons_0, carried, and their ammo row under the character. Finishes and extra parts: kit rows under
// the gun (not equipped) and part rows under its default kit (the first in an empty slot fitted, ONE FITTED PER SLOT).
// Legendary kits: the kit equipped, the kit in use unequipped, the award id appended. Standout weapons: the kit for both
// characters (equipped on the save's character), the award id in both AwardIds. Then the compendium (compendium.mjs),
// the 100% figure (checklist.mjs) and the unlock lists (weaponunlocks.mjs).
// Existing rows are never changed (only the equipped flag of a kit a legendary/standout kit replaces): every edit is
// read back and refused (verify_failed) unless it is the old inventory plus exactly the planned rows, and held_weapons /
// check_kept refuse an edit that loses or changes a row a character held (weapons_lost).
// REFUSED (FeatureError): guns_layout, inventory_damaged, item_limit, not_offered, bad_request, verify_failed,
//   weapons_lost, standout_character.
//
// JS notes: a view's guid / parent_guid / parents are BigInt; item and slot are u32 Numbers. held_weapons(b) gives
// {who: Map(guid -> [list, item, slot, parent guid, quantity, equipped])}. LEGENDARY is LEGENDARY_() (it needs the item
// catalogue), STANDOUT and PS5_TESTED are Maps keyed by kit hash. The module-level switches tests change in Python
// (ITEM_MAX, ITEM_HEADROOM, LEGENDARY_WORKING, held_weapons as apply calls it) are set with _patch({...}), which returns
// a function putting the old values back.
import { createRequire } from 'node:module';
import * as fl from './featurelib.mjs';
import * as gamekits from './gamekits.mjs';
import * as gamelabels from './gamelabels.mjs';
import * as gundata from './gundata.mjs';
import * as gunvariants from './gunvariants.mjs';
import * as itemnames from './itemnames.mjs';
import * as money from './money.mjs';
import { data } from './data.mjs';
import { weapon_label } from './savedit_ammo.mjs';
import * as weaponawards from './weaponawards.mjs';
import { ValueError, big, index, loads, rindex, tkey, u32 } from './py.mjs';

// modules guns.py imports inside its functions (they import this module, or are only needed by one edit)
const _req = createRequire(import.meta.url);
const compendium = () => _req('./compendium.mjs');
const checklist = () => _req('./checklist.mjs');
const teleport = () => _req('./teleport.mjs');
const weaponunlocks = () => _req('./weaponunlocks.mjs');

export const FEATURE = 'guns';
export const SEC = money.SEC_INV;
const J = money.joaat;
export const M32 = fl.M32;
export const K_INVS = '$0x789bdd41', K_INV_ID = '$0x3e226822', K_HISTORY = '$0x62edb0ef';
const G = money.K_GUID, P = money.K_PARENT, I = money.K_ITEM, S = money.K_SLOT, Q = money.K_QTY, F = money.K_FLAG;
export const DAMAGE = '$0x4b22373a', ATTACH = '$0xc0251e62', X73 = '$0x73d707b5', LOCATIONS = '$0xce559722',
  SOURCES = '$0x37cd3fc1', FAVOURITE = '$0xc84eb3e9', X08 = '$0x0882cd47', X59 = '$0x590ad213';
export const LISTS = [money.K_MAIN, ...money.K_SUBLISTS];          // list numbers 1 to 5: main, vehicles, weapons, wardrobe, character
export const K_WEAPONS = money.K_SUBLISTS[1];
export const MAIN_COLUMNS = [G, P, I, S, Q, F];
export const WEAPON_COLUMNS = [G, P, I, S, Q, F, DAMAGE, ATTACH, X73, LOCATIONS, SOURCES, FAVOURITE, X08, X59];
export const BOOL_COLUMNS = new Set([F, FAVOURITE, X08, X59]);
export const CHARACTERS = [['lucia', 'Lucia', 0], ['jason', 'Jason', 1]];
export const NAME = Object.fromEntries(CHARACTERS.map(([k, n]) => [k, n]));
export const NTH = Object.fromEntries(CHARACTERS.map(([k, , i]) => [k, i]));
export const INVENTORY_ID = { lucia: 0xc0000002, jason: 0xc0000003 };
export const ROOT_ITEM = J('character');
export const ROOT_SLOT = { lucia: J('slotid_character_0'), jason: J('slotid_character_1') };
export const CONTAINER = J('weapon_container'), CONTAINER_SLOT = J('slotid_weapon_container');
export const OWNED_SLOT = J('slotid_owned_weapons_0'), UNOWNED_SLOT = J('slotid_unowned_weapons_0'), AMMO_SLOT = J('slotid_ammo');
export const OFFERED = { lucia: gundata.LUCIA, jason: gundata.JASON };
// gunvariants.RECIPES: guns the reference saves add; gamekits.RECIPES: guns the shop sells, from the game's own default
// kits, over a reward finish the saves showed instead (GUNS WITH ONLY A FINISH)
export const ALL_RECIPES = { ...gundata.ALL_RECIPES, ...gunvariants.RECIPES, ...gamekits.RECIPES };
export const EXPERIMENTAL = Object.fromEntries(Object.entries(gundata.EXPERIMENTAL).map(([who, xs]) =>
  [who, [...new Set([...xs, ...Object.keys(gunvariants.RECIPES), ...Object.keys(gamekits.RECIPES)])].sort()]));
export const OTHER = { lucia: 'jason', jason: 'lucia' };
// guns the saves hold but no compendium lists (flare gun, stun gun, spades, baton, speargun): the game doesn't discover them
export const UNLISTED = new Set(Object.keys(gunvariants.RECIPES).map(J).filter((h) => !gunvariants.DISCOVERED.has(h)));
export const UNARMED = J('weaponspec_unarmed_default');
export const THROWN_BY_HASH = new Map(Object.entries(gundata.THROWN).map(([sp, [ammo, amt]]) => [J(sp), [sp, ammo, amt]]));
// the weapons-list row's DamageModes and $0x73d707b5 of a thrown weapon, as game-written saves hold it
export const THROWN_COLUMNS = new Map(Object.entries(gundata.THROWN_COLUMNS).map(([sp, v]) => [J(sp), v]));
// 1.55.0: the guns and thrown weapons new in this version, marked new and not tested on a PS5
export const NEW_155 = new Set([...gamekits.NEW_155, ...Object.keys(gundata.THROWN_155)]);
const _ITEMS_BY_HASH = new Map(itemnames.ITEM_NAMES.map((n) => [J(n), n]));
export let ITEM_LIMIT = money.ITEM_LIMIT, ITEM_RESERVE = money.ITEM_RESERVE, ITEM_MAX = money.ITEM_MAX, ITEM_HEADROOM = money.ITEM_HEADROOM;

// ---------------------------------------------------------------- small helpers (Python semantics)
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isInt = (v) => (typeof v === 'number' && Number.isInteger(v)) || typeof v === 'bigint';
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const dataOf = (v) => (Array.isArray(v) ? v : (v && v.$data) || []);
const num = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// a comparator from a sort key (an array compared element by element, as Python compares tuples)
export const by = (key) => (a, b) => {
  const x = key(a), y = key(b);
  for (let i = 0; i < x.length; i++) { const c = num(x[i], y[i]); if (c) return c; }
  return 0;
};
const hex8U = (h) => u32(h).toString(16).toUpperCase().padStart(8, '0');
// Python == on parsed JSON: dicts equal whatever their key order, ints equal whether Number or BigInt
export function _jsonEq(a, b) {
  if (a === b) return true;
  const ta = typeof a, tb = typeof b;
  if ((ta === 'bigint' || tb === 'bigint') && isInt(a) && isInt(b)) return big(a) === big(b);
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => _jsonEq(x, b[i]));
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => has(b, k) && _jsonEq(a[k], b[k]));
  }
  return false;
}
const seqEq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const counter = (keys) => { const m = new Map(); for (const k of keys) m.set(k, (m.get(k) || 0) + 1); return m; };
const counterEq = (a, b) => a.size === b.size && [...a].every(([k, n]) => b.get(k) === n);
const byParent = (rows) => {
  const m = new Map();
  for (const r of rows) { const l = m.get(r.parent_guid); if (l) l.push(r); else m.set(r.parent_guid, [r]); }
  return m;
};
// the errors Python catches as (SaveError, ValueError, KeyError, TypeError, IndexError): a section that isn't one we read
export const _readErr = (e) => e instanceof money.SaveError || e instanceof ValueError || e instanceof TypeError ||
  e instanceof RangeError || e instanceof SyntaxError;
const layout = () => new fl.FeatureError('guns_layout');
const verifyFailed = () => new fl.FeatureError('verify_failed');

// the item catalogue's entries ({id: '8 hex digits', k, n, t, tg, ...}; itemcatalog.py is data only: data/sg/itemcatalog.json),
// the first entry of each hash, and the compendium's weapon tables
const _catItems = () => data('itemcatalog').ITEMS;
let _CAT = null;
const _catEntry = (h) => (_CAT ??= _catItems().reduce((m, e) => { const k = parseInt(e.id, 16); if (!m.has(k)) m.set(k, e); return m; }, new Map())).get(h);
const _tget = (x, k) => (x instanceof Map ? x.get(k) : x[k]);
const _compCands = (C) => { const x = typeof C.CANDIDATES === 'function' ? C.CANDIDATES() : (C.CANDIDATES ?? C.CANDIDATES_()); return _tget(x, C.T_WEAPONS) || []; };
const _compFound = (C, txt) => new Set((_tget(C._lists(txt), C.T_WEAPONS) || []).map((x) => x[0]));

// The switches the Python tests set on the module (guns.ITEM_MAX = ...; guns.held_weapons = fake): _patch({ITEM_MAX: n,
// held_weapons: fake, ...}) sets them and returns a function that puts the old values back.
export const _hook = {};
export function _patch(vals) {
  const old = {};
  for (const [k, v] of Object.entries(vals)) {
    if (k === 'ITEM_MAX') { old[k] = ITEM_MAX; ITEM_MAX = v; }
    else if (k === 'ITEM_HEADROOM') { old[k] = ITEM_HEADROOM; ITEM_HEADROOM = v; }
    else if (k === 'LEGENDARY_WORKING') { old[k] = LEGENDARY_WORKING; LEGENDARY_WORKING = v; }
    else if (k === 'ADD_WORKING') { old[k] = ADD_WORKING; ADD_WORKING = v; }
    else if (k === 'held_weapons') { old[k] = _hook.held_weapons; _hook.held_weapons = v; }
    else throw new Error(`guns._patch: ${k}`);
  }
  return () => { _patch(old); };
}

// Refuses with item_limit (its detail saying who has how many) when adding `add` Items entries to n passes
// money.item_cap, with this module's ITEM_MAX and ITEM_HEADROOM.
export function _item_check(who, n, add) {
  if (money.item_over(n, add, ITEM_MAX, ITEM_HEADROOM)) throw new fl.FeatureError('item_limit', money.item_detail(who, n, add, ITEM_MAX, ITEM_HEADROOM));
}
export const _HEX = /^(?:0x)?([0-9a-fA-F]{8})$/;
export const _HIST = /^0x[0-9a-f]{8}$/;

export const _h = (x) => (typeof x === 'string' ? J(x) : x);

// Inventory rows one gun adds (each takes an Items entry).
export function rows_of(spec) {
  if (has(gundata.THROWN, spec)) return 2;
  const [kit, , mods] = ALL_RECIPES[spec];
  return 1 + (kit !== null ? 1 + mods.length : 0);
}

// [what the game calls the weapon, its kind when the name doesn't say it], as the Ammo tab shows weapons.
export function _label(spec) {
  const h = J(spec);
  const kind = weapon_label(spec);
  const label = itemnames.ITEM_LABELS.get(h) || gamekits.LABELS.get(h) || gamelabels.QUALIFIER_LABELS.get(h);
  if (!label) return [kind, ''];
  return [label, label.toLowerCase().replaceAll(' ', '').includes(kind.split(' ')[0].toLowerCase()) ? '' : kind];
}

// [label, kind, spec or null] for a weapon hash; label is '' when the weapon isn't identified.
export function _label_hash(h) {
  const spec = _ITEMS_BY_HASH.get(h);
  if (spec) return [..._label(spec), spec];
  return [itemnames.ITEM_LABELS.get(h, ''), '', null];
}

// ---------------------------------------------------------------- legendary weapons (reward and ex-con kits)
export const _LEGEND = /_(?:reward|excon)_/;

// Map(kit hash -> {gun, slot, label, edition, game, seen}) for the reward and ex-con finishes of the guns gunvariants
// knows a kit slot for. game: the catalogue saw it in a game-written save; seen: a save holds it under that gun
// (VARIANTS), else the game only names it (NAMED_VARIANTS); edition: tagged edition.
export function _legendary_table() {
  const cat = new Map();
  for (const e of _catItems()) if (e.k === 'weapon_kit') cat.set(parseInt(e.id, 16), e);
  const out = new Map();
  const guns = [...new Set([...Object.keys(gunvariants.VARIANTS), ...Object.keys(gunvariants.NAMED_VARIANTS)].map(Number))].sort((a, b) => a - b);
  for (const gun of guns) {
    const ks = gunvariants.KIT_SLOT.get(gun);
    if (ks == null) continue;
    const seen = (gunvariants.VARIANTS.get(gun) ?? [null, []])[1];
    for (const k of [...seen, ...(gunvariants.NAMED_VARIANTS.get(gun) ?? [])]) {
      const e = cat.get(k);
      if (!e || out.has(k) || !_LEGEND.test(e.n || '')) continue;
      const tags = e.tg || [];
      out.set(k, { gun, slot: ks, label: e.t || gamelabels.QUALIFIER_LABELS.get(k) || e.n, edition: tags.includes('edition'),
        game: tags.includes('game'), seen: seen.includes(k) });
    }
  }
  return out;
}
// the award catalogue names each kit's gun (weaponawards); a kit it puts under another gun isn't offered as legendary
// (the Soldier's Combat Knife: the Combat Knife's, not the Hunting Knife's). Built on first use (from the item catalogue).
let LEGENDARY = null;
export const LEGENDARY_ = () => (LEGENDARY ??= new Map([..._legendary_table()].filter(([k, e]) =>
  !weaponawards.AWARDS.has(k) || weaponawards.AWARDS.get(k)[1] === e.gun)));
export let ADD_WORKING = true;                 // 1.53.0: an added gun works, from the car's trunk (WHERE ADDED GUNS GO)
export const ADDED_TO = 'trunk';               // where the game keeps an owned gun a character doesn't carry
export let LEGENDARY_WORKING = true;           // 1.53.1: back, written equipped (vyriith's PS5 test); withdrawn in 1.52.0
// legendary / standout weapons seen in the game on a PS5 after Save Garage wrote them: kit -> who tested it
export const PS5_TESTED = new Map([[0x555e2464, 'vyriith'], [0xb45b016e, 'vyriith']]);   // the Little Friend W-10 and Lyle's H&L .38
// 1.53.1: kit -> [award id, gun, kit slot], from the game's award catalogue (STANDOUT WEAPONS)
export const STANDOUT = new Map(Object.entries(weaponawards.AWARDS).map(([k, v]) => [Number(k), v]));
// 1.56.0: the story kits among them: the story gives them
export const STORY_STANDOUT = new Set([0x64572c77]);                 // Gil's Kalinga .50 (GitHub #194)

// Every row a character holds under its weapon container (weapon rows, their kits, parts and camos):
// {who: Map(guid -> [list, item, slot, parent guid, quantity, equipped])}. A character whose inventory can't be read
// is left out (the edits that need it refuse it themselves).
export function held_weapons(b) {
  let invs;
  try {
    [, invs] = _inventories(new fl.Save(b).text(SEC));
  } catch (e) {
    if (_readErr(e)) return {};                  // no inventory section, or not one we read
    throw e;
  }
  const out = {};
  for (const [who, , nth] of CHARACTERS) {
    let view;
    try {
      view = _view(invs[nth], who);
    } catch (e) {
      if (_readErr(e)) continue;
      throw e;
    }
    const inv = invs[nth];
    const bp = byParent(view.rows);
    const rows = new Map(), queue = [view.container], seen = new Set();
    while (queue.length) {
      const g = queue.pop();
      for (const r of bp.get(g) || []) {
        if (seen.has(r.guid) || r.guid === g) continue;
        seen.add(r.guid);
        const L = inv[LISTS[r.list - 1]];
        rows.set(r.guid, [r.list, r.item, r.slot, r.parent_guid, dataOf(L[Q])[r.pos], dataOf(L[F])[r.pos]]);
        queue.push(r.guid);
      }
    }
    out[who] = rows;
  }
  return out;
}
_hook.held_weapons = held_weapons;

const tupEq = (a, b) => a.length === b.length && a.every((x, i) => _jsonEq(x, b[i]));
// Refuse (FeatureError weapons_lost) when a weapon, kit, part or camo a character held before the edit isn't held
// after it in the same place: the same row (Guid) with the same item under the same parent and, strict, the same slot,
// quantity and equipped flag. A character readable before and not after is refused too.
export function check_kept(before, after, strict = true) {
  for (const [who, rows] of Object.entries(before)) {
    const now = after[who];
    if (now == null) throw new fl.FeatureError('weapons_lost', `${NAME[who]}'s weapons can't be read after the edit`);
    for (const [guid, old] of rows) {
      const nw = now.get(guid);
      const same = nw !== undefined && (strict ? tupEq(nw, old) : tupEq([nw[0], nw[1], nw[3]], [old[0], old[1], old[3]]));
      if (!same) throw new fl.FeatureError('weapons_lost', `${_what(old[1])} (${NAME[who]}) would be lost or changed`);
    }
  }
}

// ---------------------------------------------------------------- reading and checking one inventory
// The values of one list column: a typed array {"$content": ..., "$data": [...]} or, for true/false, a bare list.
export function _column(x, bools) {
  if (bools) {
    if (!Array.isArray(x) || !x.every((v) => typeof v === 'boolean')) throw layout();
    return x;
  }
  if (!isObj(x) || Object.keys(x).some((k) => k !== '$content' && k !== '$data') || !Array.isArray(x.$data ?? [])) throw layout();
  const vals = x.$data ?? [];
  if (!vals.every(isInt)) throw layout();
  return vals;
}

// Everything the edit needs from one character's inventory, after checking it. Throws FeatureError.
// {rows: [{list, pos, guid, parent, item, slot, parent_guid}], by_guid: Map, items, parents, history, weapons: Set,
//  ammo: Set, root, container}
export function _view(inv, who) {
  if (!isObj(inv) || [K_INV_ID, money.K_ITEMS, money.K_PARENTS, K_HISTORY, ...LISTS].some((k) => !has(inv, k))) throw layout();
  if (!isInt(inv[K_INV_ID]) || u32(inv[K_INV_ID]) !== INVENTORY_ID[who]) throw layout();
  const rows = [];
  LISTS.forEach((L, i) => {
    const li = i + 1, obj = inv[L];
    if (!isObj(obj) || MAIN_COLUMNS.some((k) => !has(obj, k))) throw layout();
    const keys = Object.keys(obj);
    if ((li === 1 && !seqEq(keys, MAIN_COLUMNS)) || (li === 3 && !seqEq(keys, WEAPON_COLUMNS))) throw layout();
    const cols = {};
    for (const k of keys) {
      const v = obj[k];
      if (k === G || k === P || k === I || k === S || k === Q || li === 1 || li === 3) cols[k] = _column(v, BOOL_COLUMNS.has(k));   // the columns this edit reads or writes: their types too
      else if (Array.isArray(v)) cols[k] = v;                    // other lists' own columns (names, flags): only their length
      else if (isObj(v) && Array.isArray(v.$data ?? [])) cols[k] = v.$data ?? [];
      else throw layout();
    }
    const n = cols[G].length;
    if (Object.values(cols).some((v) => v.length !== n)) throw layout();
    for (let p = 0; p < n; p++) {
      rows.push({ list: li, pos: p, guid: big(cols[G][p]), parent: Number(cols[P][p]), item: u32(cols[I][p]), slot: u32(cols[S][p]) });
    }
  });
  const items = _column(inv[money.K_ITEMS], false);
  const parents = _column(inv[money.K_PARENTS], false).map(big);
  const guids = rows.map((r) => r.guid);
  if (new Set(guids).size !== guids.length || new Set(parents).size !== parents.length) throw new fl.FeatureError('inventory_damaged');
  // a long Items array is over the usual size, not damage
  if (!counterEq(counter(items.map(String)), counter(rows.map((r) => String(r.pos * 16 + r.list))))) throw new fl.FeatureError('inventory_damaged');
  const known = new Set(guids);
  const used = new Set();
  for (const r of rows) {
    if (!(r.parent >= 0 && r.parent < parents.length) || !known.has(parents[r.parent])) throw new fl.FeatureError('inventory_damaged');
    used.add(r.parent);
  }
  if (used.size !== parents.length) throw new fl.FeatureError('inventory_damaged');   // a ParentGuids entry with nothing under it
  const by_guid = new Map(rows.map((r) => [r.guid, r]));
  for (const r of rows) r.parent_guid = parents[r.parent];
  const roots = rows.filter((r) => r.list === 5 && r.item === ROOT_ITEM && r.slot === ROOT_SLOT[who]);
  if (roots.length !== 1) throw layout();
  const conts = rows.filter((r) => r.list === 1 && r.item === CONTAINER && r.slot === CONTAINER_SLOT);
  if (conts.length !== 1 || conts[0].parent_guid !== roots[0].guid) throw layout();
  const hist = inv[K_HISTORY];
  if (!Array.isArray(hist) || !hist.every((x) => isObj(x) && seqEq(Object.keys(x), ['$data']) && typeof x.$data === 'string' && _HIST.test(x.$data))) throw layout();
  const history = hist.map((x) => parseInt(x.$data, 16));
  if (!seqEq(history, [...new Set(history)].sort((a, b) => a - b))) throw layout();
  const weapons = new Set(rows.filter((r) => r.list === 3).map((r) => r.item));
  const ammo = new Set(rows.filter((r) => r.list === 1 && r.slot === AMMO_SLOT && r.parent_guid === roots[0].guid).map((r) => r.item));
  return { rows, by_guid, items, parents, history, weapons, ammo, root: roots[0].guid, container: conts[0].guid };
}

// 'owned' (the character has it), 'can_add', or 'ammo_only' (a thrown weapon's ammo row without its weapon row,
// which no save shows; left alone).
export function _state(spec, view) {
  if (view.weapons.has(J(spec))) return 'owned';
  if (has(gundata.THROWN, spec) && view.ammo.has(J(gundata.THROWN[spec][0]))) return 'ammo_only';
  return 'can_add';
}

export function _plan_state(wp, view) {
  if (view.weapons.has(wp.item)) return 'owned';
  if (wp.thrown && view.ammo.has(wp.ammo[0])) return 'ammo_only';
  return 'can_add';
}

// [spec, bucket] to add a gun a character doesn't carry: 'verified' when offered, 'experimental' when a recipe of the
// More guns list has it; [null, null] when it can't be added.
export function _gun_spec_for(gun, who) {
  const spec = _ITEMS_BY_HASH.get(gun);
  if (spec !== undefined && OFFERED[who].includes(spec)) return [spec, 'verified'];
  if (spec !== undefined && EXPERIMENTAL[who].includes(spec) && !has(gundata.THROWN, spec)) return [spec, 'experimental'];
  return [null, null];
}

// Map(kit -> state) for every LEGENDARY kit: 'owned' (a row of it under any of the character's weapons), 'add' (the
// character's own gun at slotid_owned_weapons_0 takes it: every row under the gun is in the gun's kit slot), 'with_gun'
// (the character has no row of that gun, which can be added by recipe first), or null (can't be added here).
export function _legendary_states(view, who) {
  const bp = byParent(view.rows);
  const held = new Set(), owned = new Map();
  for (const r of view.rows) {
    if (r.list === 3) {
      for (const c of bp.get(r.guid) || []) held.add(c.item);
      if (r.parent_guid === view.container && r.slot === OWNED_SLOT && !owned.has(r.item)) owned.set(r.item, r);
    }
  }
  const out = new Map();
  for (const [k, e] of LEGENDARY_()) {
    if (held.has(k)) out.set(k, 'owned');
    else if (owned.has(e.gun)) {
      const kids = (bp.get(owned.get(e.gun).guid) || []).filter((c) => c.list === 1);
      out.set(k, kids.every((c) => c.slot === e.slot) ? 'add' : null);
    } else if (!view.weapons.has(e.gun) && _gun_spec_for(e.gun, who)[0]) out.set(k, 'with_gun');
    else out.set(k, null);
  }
  return out;
}

export const _SHOP_KITS = new Map(Object.keys(gamekits.RECIPES).map((n) => [J(n), n]));

// Guns the character holds (its row at slotid_owned_weapons_0) that the shop sells with a default kit
// (gamekits.RECIPES) but whose kits don't include that default kit: the shape Save Garage's More guns wrote before 1.53.0
// (one finish, no parts). Only read: [{id, label, kind, name, finish}], finish the finish's hash when it is the one the
// old recipe wrote.
export function _finish_only(view) {
  const bp = byParent(view.rows);
  const out = [];
  for (const r of view.rows) {
    if (r.list !== 3 || r.parent_guid !== view.container || r.slot !== OWNED_SLOT) continue;
    const spec = _SHOP_KITS.get(r.item);
    if (spec === undefined || !gamekits.FINISH_ONLY_BEFORE.has(r.item)) continue;   // 1.55.0: the story's GPMG is the game's shape
    const kits = new Set((bp.get(r.guid) || []).filter((c) => c.list === 1).map((c) => c.item));
    if (!kits.size || kits.has(_h(gamekits.RECIPES[spec][0]))) continue;
    const [label, kind] = _label(spec);
    const old = gamekits.FINISH_ONLY_BEFORE.get(r.item);
    out.push({ id: fl.hexid(r.item), label, kind, name: spec, finish: kits.has(old) ? fl.hexid(old) : null });
  }
  return out.sort(by((x) => [x.label.toLowerCase(), x.id]));
}

export function _legendary_entry(k, state, who) {
  const e = LEGENDARY_().get(k);
  const spec = _ITEMS_BY_HASH.get(e.gun) ?? null;
  const glabel = _label_hash(e.gun)[0];
  const extra = state === 'with_gun' ? rows_of(_gun_spec_for(e.gun, who)[0]) : 0;
  return { id: fl.hexid(k), label: e.label, gun: fl.hexid(e.gun), gunLabel: glabel, name: spec, kind: glabel, edition: e.edition,
    gameWritten: e.game, seen: e.seen, withGun: state === 'with_gun', rows: 1 + extra, experimental: !PS5_TESTED.has(k),
    ps5Tested: PS5_TESTED.has(k) };
}

// A planned weapon from a recipe (verified or experimental): {item, name, label, kind, thrown, ammo, tree, rows, parts,
// mode}; tree: [[parent index (-1 the weapon row), item, slot, quantity, equipped]].
export function _recipe_plan(spec, mode) {
  const [label, kind] = _label(spec);
  if (has(gundata.THROWN, spec)) {
    const [ammo, amount] = gundata.THROWN[spec];
    return { item: J(spec), name: spec, label, kind, thrown: true, ammo: [J(ammo), amount], tree: [], rows: 2, parts: 0, mode };
  }
  const [kit, kit_slot, mods] = ALL_RECIPES[spec];
  if (kit === null) {                       // a bare weapon row, as the game writes a tool or a plain melee weapon
    return { item: J(spec), name: spec, label, kind, thrown: false, ammo: null, tree: [], rows: 1, parts: 0, mode };
  }
  const tree = [[-1, _h(kit), _h(kit_slot), 1, true], ...mods.map(([m, sl]) => [0, _h(m), _h(sl), 1, true])];
  return { item: J(spec), name: spec, label, kind, thrown: false, ammo: null, tree, rows: 1 + tree.length, parts: mods.length, mode };
}

// Weapons carried under this character's weapon container that can be copied to the other character:
// Map(weapon hash -> planned weapon), keeping each weapon's kit(s) and main-list parts and attachments.
export function _copy_sources(inv, view) {
  const bp = byParent(view.rows);
  const qty_col = _column(inv[money.K_MAIN][Q], false);
  const flag_col = _column(inv[money.K_MAIN][F], true);
  // breadth-first walk of the main-list rows under guid -> [[parent index, item, slot, qty, equipped]], or null
  const subtree = (guid) => {
    const tree = [];
    const queue = (bp.get(guid) || []).map((c) => [-1, c]);
    while (queue.length) {
      const [pidx, node] = queue.shift();
      if (node.list !== 1) return null;
      const q = qty_col[node.pos];
      if (q < 1) return null;
      const idx = tree.length;
      tree.push([pidx, node.item, node.slot, q, flag_col[node.pos]]);
      for (const ch of bp.get(node.guid) || []) queue.push([idx, ch]);
    }
    return tree;
  };
  const grouped = new Map();
  for (const wr of view.rows) {
    if (wr.list === 3 && wr.parent_guid === view.container && wr.item !== UNARMED) {
      if (!grouped.has(wr.item)) grouped.set(wr.item, []);
      grouped.get(wr.item).push(wr);
    }
  }
  const out = new Map();
  for (const [h, rows] of grouped) {
    // the character's owned row over a trunk or locker copy, then the row with the most attachments and parts
    const candidates = [];
    for (const wr of rows) {
      if (wr.slot === UNOWNED_SLOT) {
        if (!THROWN_BY_HASH.has(h)) continue;
        const [sp, ammo, amount] = THROWN_BY_HASH.get(h);
        const [label, kind] = _label(sp);
        candidates.push([1, 0, -wr.pos, { item: h, name: sp, label, kind, thrown: true, ammo: [J(ammo), amount], tree: [], rows: 2, parts: 0, mode: 'copy' }]);
        continue;
      }
      const [label, kind, spec] = _label_hash(h);
      if (!label) continue;                          // keep unidentified hex-only weapons off the page
      const tree = subtree(wr.guid);
      if (tree === null) continue;
      const parts = tree.filter(([p]) => p >= 0).length;
      candidates.push([wr.slot === OWNED_SLOT ? 2 : 1, tree.length, -wr.pos, {
        item: h, name: spec, label, kind, thrown: false, ammo: null, tree, rows: 1 + tree.length, parts, mode: 'copy' }]);
    }
    if (candidates.length) {
      candidates.sort(by((x) => [-x[0], -x[1], -x[2]]));
      out.set(h, candidates[0][3]);
    }
  }
  return out;
}

// [section payload, inventories] of the inventory section text; FeatureError guns_layout without two inventories.
export function _inventories(t) {
  const p = fl.payload(t, SEC);
  const invs = isObj(p) ? p[K_INVS] : null;
  if (!Array.isArray(invs) || invs.length < 2) throw layout();
  return [p, invs];
}

// ---------------------------------------------------------------- read
// Where an added weapon is found in the game ('wheel': thrown weapons, written carried; 'trunk': every gun, written
// stored) and whether it is new in 1.55.0 (not tested on a PS5).
export const _arrival = (spec) => ({ arrives: has(gundata.THROWN, spec) ? 'wheel' : ADDED_TO, new: NEW_155.has(spec) });

// Map(hash -> 'seen' | 'named-finish') for the weapon entries 'discover' can add (never the guns no save shows).
export function _weapon_candidates() {
  const out = new Map();
  for (const c of _compCands(compendium())) {
    if (c.grade === 'seen') out.set(c.hash, 'seen');
    else if ((c.name || '').startsWith('weaponkit_') && !c.name.endsWith('_001')) out.set(c.hash, 'named-finish');
  }
  return out;
}

// {feature, characters: [{key, name, problem, offered, owned, left, experimental, experimentalOwned, experimentalLeft,
//  copyable, legendary, legendaryOwned, finishOnly, items, itemsFree, finishes}], discover, itemLimit, itemReserve,
//  itemMax, itemSeen, itemHeadroom, notOffered, legendaryWorking, addWorking, addedTo, risk, standout}
export function read(b) {
  const s = new fl.Save(b);
  const t = s.text(SEC);
  let invs;
  try {
    [, invs] = _inventories(t);
  } catch (e) {
    if (!_readErr(e)) throw e;
    invs = null;
  }
  let found;
  try {
    const C = compendium();
    found = _compFound(C, s.text(C.SEC));
  } catch {
    found = null;
  }
  const views = {}, problems = {};
  for (const [who, , nth] of CHARACTERS) {
    try {
      if (invs === null) throw layout();
      views[who] = _view(invs[nth], who);
    } catch (e) {
      if (!(e instanceof fl.FeatureError)) throw e;
      problems[who] = e.code;
    }
  }
  const sources = Object.fromEntries(Object.keys(views).map((who) => [who, _copy_sources(invs[NTH[who]], views[who])]));
  const chars = [];
  const disc = (h) => (found === null ? null : found.has(h));
  for (const [who, name] of CHARACTERS) {
    const c = { key: who, name, problem: problems[who] ?? null, offered: [], owned: [], left: [], experimental: [], experimentalOwned: [],
      experimentalLeft: [], copyable: [], legendary: [], legendaryOwned: [], finishOnly: [], items: null, itemsFree: null };
    if (!has(views, who)) { chars.push(c); continue; }
    const view = views[who];
    c.items = view.items.length;
    c.itemsFree = money.item_cap(view.items.length, ITEM_MAX, ITEM_HEADROOM) - view.items.length;
    const full = _ext_plan(view, who, 'all', 'all', true);       // what finishes and parts could still go under the guns it has
    const plain = _ext_plan(view, who, 'all', 'all', false);
    c.finishes = { guns: plain.guns.length, variants: plain.seen.length, named: full.named.length,
      mods: plain.rows.filter((r) => r[3] === 'mod').length, rows: plain.rows.length, rowsWithNamed: full.rows.length };
    for (const spec of OFFERED[who]) {
      const [label, kind] = _label(spec);
      const entry = { id: fl.hexid(J(spec)), name: spec, label, kind, rows: rows_of(spec), thrown: has(gundata.THROWN, spec),
        ammo: has(gundata.THROWN, spec) ? gundata.THROWN[spec][1] : null, discovered: disc(J(spec)), ..._arrival(spec) };
      const state = _state(spec, view);
      c[state === 'can_add' ? 'offered' : state === 'owned' ? 'owned' : 'left'].push(entry);
    }
    for (const spec of EXPERIMENTAL[who]) {
      const [label, kind] = _label(spec);
      const entry = { id: fl.hexid(J(spec)), name: spec, label, kind, rows: rows_of(spec), thrown: has(gundata.THROWN, spec),
        ammo: has(gundata.THROWN, spec) ? gundata.THROWN[spec][1] : null, discovered: disc(J(spec)), experimental: true, ..._arrival(spec) };
      const state = _state(spec, view);
      c[state === 'can_add' ? 'experimental' : state === 'owned' ? 'experimentalOwned' : 'experimentalLeft'].push(entry);
    }
    c.finishOnly = _finish_only(view);
    const leg = _legendary_states(view, who);
    const legSort = by((x) => [x.gunLabel.toLowerCase(), x.label.toLowerCase()]);
    c.legendary = LEGENDARY_WORKING ? [...leg].filter(([, st]) => st === 'add' || st === 'with_gun').map(([k, st]) => _legendary_entry(k, st, who)).sort(legSort) : [];
    c.legendaryOwned = [...leg].filter(([, st]) => st === 'owned').map(([k, st]) => _legendary_entry(k, st, who)).sort(legSort);
    const other = OTHER[who];
    if (has(sources, other)) {
      const copy_list = [];
      for (const [h, wp] of sources[other]) {
        if (_plan_state(wp, view) !== 'can_add') continue;
        copy_list.push({ id: fl.hexid(h), name: wp.name, label: wp.label, kind: wp.kind, rows: wp.rows, parts: wp.parts, thrown: wp.thrown,
          ammo: wp.thrown ? wp.ammo[1] : null, from: other, fromName: NAME[other], discovered: disc(h), experimental: true,
          arrives: wp.thrown ? 'wheel' : ADDED_TO, new: false });
      }
      c.copyable = copy_list.sort(by((x) => [x.label.toLowerCase(), x.id]));
    }
    chars.push(c);
  }
  let discover = null;
  if (found !== null) {
    const cands = [..._weapon_candidates()];
    discover = { missing: cands.filter(([h, g]) => g === 'seen' && !found.has(h)).length,
      missingNamedFinishes: cands.filter(([h, g]) => g === 'named-finish' && !found.has(h)).length };
  }
  return { feature: FEATURE, characters: chars, discover, itemLimit: ITEM_LIMIT, itemReserve: ITEM_RESERVE, itemMax: ITEM_MAX,
    itemSeen: money.ITEM_SEEN, itemHeadroom: ITEM_HEADROOM,
    notOffered: Object.fromEntries(CHARACTERS.map(([who]) => [who, gundata.NOT_OFFERED[who].map((sp) => {
      const [label, kind] = _label(sp);
      return { label, kind, id: fl.hexid(J(sp)) };
    })])),
    legendaryWorking: LEGENDARY_WORKING, addWorking: ADD_WORKING, addedTo: ADDED_TO, risk: 'experimental',
    standout: _standout_read(b, views, invs) };
}

// ---------------------------------------------------------------- standout weapons (1.53.1): written the way a pickup is
export const K_AWARDS = '$0x767f4a33', K_AWARD_IDS = '$0x1234eb01', K_AWARD_COUNTS = '$0x1085b437';

// The game's name for an item from the Wardrobe catalogue, or ''.
export function _catalog_label(h) {
  const e = _catEntry(h);
  return e ? e.t || '' : '';
}

export const _standout_label = (k) => (LEGENDARY_().get(k) || {}).label || _catalog_label(k) || _what(k);

// [ids, counts] of one inventory's AwardIds, each an array of ints; FeatureError guns_layout when it isn't the two typed
// arrays of equal length the game writes (missing_ok: null when the inventory has no AwardIds at all).
export function _award_ids(inv, missing_ok = false) {
  if (missing_ok && isObj(inv) && !has(inv, K_AWARDS)) return null;
  const aw = isObj(inv) ? inv[K_AWARDS] : undefined;
  if (!isObj(aw) || Object.keys(aw).length !== 2 || !has(aw, K_AWARD_IDS) || !has(aw, K_AWARD_COUNTS)) throw layout();
  const ids = _column(aw[K_AWARD_IDS], false), counts = _column(aw[K_AWARD_COUNTS], false);
  if (ids.length !== counts.length) throw layout();
  return [ids.map(u32), counts];
}

// 'lucia' or 'jason': the character the save was made as (PlayerPed's model, as teleport.mjs reads it). FeatureError
// standout_character when the save doesn't say.
export function _active_character(b) {
  const tp = teleport();
  let st;
  try {
    st = tp._state(new fl.Save(b));
  } catch (e) {
    if (_readErr(e)) throw new fl.FeatureError('standout_character');   // no PlayerPed section, or no player
    throw e;
  }
  if (!isObj(st) || !has(st, 'character')) throw new fl.FeatureError('standout_character');
  return st.character;
}

// One character's side of a standout kit: {gun: its gun row or null, kits: its kit rows under that gun, have: the kit is
// under any of its weapons, award: the award id is in its AwardIds, fits: the gun row only holds kits in the kit's slot}.
export function _standout_char(view, inv, k) {
  const [award, gun, slot] = STANDOUT.get(k);
  const bp = byParent(view.rows);
  const row = view.rows.find((r) => r.list === 3 && r.item === gun && r.parent_guid === view.container && r.slot === OWNED_SLOT) ?? null;
  const kids = row ? bp.get(row.guid) || [] : [];
  const have = view.rows.some((r) => r.list === 3 && (bp.get(r.guid) || []).some((c) => c.item === k));
  return { gun: row, kits: kids.filter((c) => c.list === 1), have,
    fits: row !== null && kids.every((c) => c.list === 1 && c.slot === slot), award: _award_ids(inv)[0].includes(award) };
}

// Map(kit -> [state, {who: side}]): 'owned' (both characters hold the kit and the award), 'ready' (whatever is missing
// can be written), 'needs_gun' (a character without the kit has no row of the gun at slotid_owned_weapons_0), 'layout'
// (its gun row holds something other than kits in the kit's slot).
export function _standout_states(views, invs) {
  const out = new Map();
  for (const k of STANDOUT.keys()) {
    const sides = Object.fromEntries(Object.keys(NTH).map((who) => [who, _standout_char(views[who], invs[NTH[who]], k)]));
    const ss = Object.values(sides);
    let st;
    if (ss.every((x) => x.have && x.award)) st = 'owned';
    else if (ss.some((x) => !x.have && x.gun === null)) st = 'needs_gun';
    else if (ss.some((x) => !x.have && !x.fits)) st = 'layout';
    else st = 'ready';
    out.set(k, [st, sides]);
  }
  return out;
}

// read()'s 'standout': {active, problem, weapons: [{id, label, gun, gunLabel, name, award, state, ps5Tested, story,
// needs, rows}], owned}.
export function _standout_read(b, views, invs) {
  const out = { active: null, problem: null, weapons: [], owned: 0 };
  try {
    out.active = _active_character(b);
  } catch (e) {
    if (!(e instanceof fl.FeatureError)) throw e;
    out.problem = e.code;
  }
  if (invs === null || Object.keys(views).length !== Object.keys(NTH).length) {
    out.problem = out.problem || 'guns_layout';
    return out;
  }
  let states;
  try {
    states = _standout_states(views, invs);
  } catch (e) {
    if (!(e instanceof fl.FeatureError)) throw e;
    out.problem = out.problem || e.code;
    return out;
  }
  for (const [k, [st, sides]] of states) {
    if (st === 'owned') { out.owned += 1; continue; }
    const [award, gun] = STANDOUT.get(k);
    const glabel = _label_hash(gun)[0] || _catalog_label(gun);
    out.weapons.push({ id: fl.hexid(k), label: _standout_label(k), gun: fl.hexid(gun), gunLabel: glabel, name: _ITEMS_BY_HASH.get(gun) ?? null,
      award: fl.hexid(award), state: st, ps5Tested: PS5_TESTED.has(k), story: STORY_STANDOUT.has(k),
      needs: Object.entries(sides).filter(([, x]) => !x.have && x.gun === null).map(([w]) => NAME[w]),
      rows: Object.values(sides).filter((x) => !x.have).length });
  }
  out.weapons.sort(by((x) => [x.label.toLowerCase(), x.id]));
  return out;
}

// 'all', null, or [kit hashes] from the choice's 'standout'.
export function _parse_standout(want) {
  if (want == null || want === 'all') return want ?? null;
  if (!Array.isArray(want) || !want.every((x) => typeof x === 'string')) throw new fl.FeatureError('bad_request');
  const out = [];
  for (const x of want) {
    const m = _HEX.exec(x);
    if (!m) throw new fl.FeatureError('bad_request');
    const h = parseInt(m[1], 16);
    if (!out.includes(h)) out.push(h);
  }
  return out;
}

export function _flag_span(txt, nth) {
  const e = money._array_end(txt, nth, F);
  return [rindex(txt, '[', 0, e) + 1, e];
}

// Start of the nth inventory's AwardIds typed array `key` in the section text.
export function _award_obj(txt, nth, key) {
  const [s] = fl.walk(txt, fl.CODE, fl.key(SEC), K_INVS);
  const inv = fl.elements(txt, s)[nth][0];
  const [aw] = fl.member(txt, inv, K_AWARDS);
  return fl.member(txt, aw, key)[0];
}

// Standout weapons written the way picking one up in the world writes it (vyriith's saves, #156): for both characters
// the kit under the gun and the award id in AwardIds, the kit equipped on the character the save was made as (the kit it
// had equipped on that gun unequipped). [new bytes, log, kits added, {who: Set(guid of an unequipped kit)}]. A weapon
// both characters already have is skipped, so applying the result again changes nothing.
export function _standout(b, want) {
  if (!want || (Array.isArray(want) && !want.length)) return [b, [], [], {}];
  const s = new fl.Save(b);
  const t = s.text(SEC);
  const [, invs] = _inventories(t);
  const views = Object.fromEntries(Object.keys(NTH).map((who) => [who, _view(invs[NTH[who]], who)]));
  const states = _standout_states(views, invs);
  let kits;
  if (want === 'all') {
    kits = [...STANDOUT.keys()].sort((a, b2) => a - b2).filter((k) => states.get(k)[0] === 'ready');
  } else {
    kits = [];
    for (const k of want) {
      if (!STANDOUT.has(k)) throw new fl.FeatureError('not_offered', `${_what(k)} is not a standout weapon`);
      const [st, sides] = states.get(k);
      if (st === 'needs_gun') {
        const gun = STANDOUT.get(k)[1];
        const gl = _label_hash(gun)[0] || _catalog_label(gun) || _what(gun);
        throw new fl.FeatureError('not_offered', `${_standout_label(k)} needs the ${gl} for ${Object.entries(sides)
          .filter(([, sd]) => !sd.have && sd.gun === null).map(([w]) => NAME[w]).join(' and ')} first`);
      }
      if (st === 'layout') throw new fl.FeatureError('not_offered', `${_standout_label(k)}: the gun it goes under isn't laid out the way the game writes it`);
      if (st === 'ready') kits.push(k);
    }
  }
  if (!kits.length) return [b, [], [], {}];
  const active = _active_character(b);
  const plans = Object.fromEntries(Object.keys(NTH).map((who) => [who, { rows: [], off: [], awards: [] }]));
  const last = new Map();                 // several for one gun: the last one is the one in use, as if picked up in turn
  for (const k of kits) if (!states.get(k)[1][active].have) last.set(STANDOUT.get(k)[1], k);
  for (const k of kits) {
    const [award, gun, slot] = STANDOUT.get(k);
    for (const [who, side] of Object.entries(states.get(k)[1])) {
      const p = plans[who];
      if (!side.have) {
        const on = who === active && last.get(gun) === k;
        p.rows.push([side.gun.guid, k, slot, on]);
        if (on) for (const c of side.kits) if (!p.off.includes(c)) p.off.push(c);
      }
      if (!side.award) p.awards.push(award);
    }
  }
  const [t2, unequipped] = _write_kits(t, invs, views, plans);
  s.set_text(SEC, t2);
  const log = [];
  for (const [who, p] of Object.entries(plans)) {
    if (p.rows.length || p.awards.length) {
      log.push({ what: 'guns', label: `Standout weapons added (${NAME[who]})`, from: '', to: p.rows.length, character: who,
        standout: p.rows.length, awards: p.awards.length, equipped: who === active && Boolean(p.rows.length),
        names: p.rows.map((r) => _standout_label(r[1])), rows: p.rows.length,
        items: [views[who].items.length, views[who].items.length + p.rows.length] });
    }
  }
  return [s.build(), log, kits, unequipped];
}

// The legendary kits picked ({who: Set of kits}, resolved by _legendary_picks; their guns are there by now), each written
// for that character the way vyriith's PS5 test showed works: the kit row under the gun in the gun's kit slot, 1,
// EQUIPPED, the kit in use on that gun unequipped (several for one gun: the last one is in use), and its award id
// appended to the character's AwardIds when the award catalogue knows it and it isn't there.
// [new bytes, log, {who: Set(guid of an unequipped kit)}].
export function _legendary(b, picks) {
  picks = Object.fromEntries(Object.entries(picks).filter(([, kits]) => kits && kits.size));
  if (!Object.keys(picks).length) return [b, [], {}];
  const s = new fl.Save(b);
  const t = s.text(SEC);
  const [, invs] = _inventories(t);
  const LEG = LEGENDARY_();
  const views = {}, plans = {};
  for (const who of Object.keys(picks).sort((a, b2) => NTH[a] - NTH[b2])) {
    const view = views[who] = _view(invs[NTH[who]], who);
    const bp = byParent(view.rows);
    const held = new Set();
    for (const r of view.rows) if (r.list === 3) for (const c of bp.get(r.guid) || []) held.add(c.item);
    const owned = new Map();
    for (const r of view.rows) {
      if (r.list === 3 && r.parent_guid === view.container && r.slot === OWNED_SLOT && !owned.has(r.item)) owned.set(r.item, r);
    }
    const aw = _award_ids(invs[NTH[who]], true);      // null: no AwardIds to write to (the award is left out)
    const have_awards = aw === null ? null : new Set(aw[0]);
    const kits = [...picks[who]].filter((k) => !held.has(k)).sort((a, b2) => a - b2);
    const last = new Map(kits.map((k) => [LEG.get(k).gun, k]));
    const p = plans[who] = { rows: [], off: [], awards: [] };
    for (const k of kits) {
      const e = LEG.get(k);
      const row = owned.get(e.gun) ?? null;
      const kids = row ? (bp.get(row.guid) || []).filter((c) => c.list === 1) : null;
      if (row === null || !kids.every((c) => c.slot === e.slot)) throw verifyFailed();
      const on = last.get(e.gun) === k;
      p.rows.push([row.guid, k, e.slot, on]);
      if (on) for (const c of kids) if (!p.off.includes(c)) p.off.push(c);
      const award = STANDOUT.get(k);
      if (award && have_awards !== null && award[1] === e.gun && !have_awards.has(award[0]) && !p.awards.includes(award[0])) p.awards.push(award[0]);
    }
    if (!p.rows.length) delete plans[who];
  }
  if (!Object.keys(plans).length) return [b, [], {}];
  const [t2, unequipped] = _write_kits(t, invs, views, plans);
  s.set_text(SEC, t2);
  const log = Object.entries(plans).map(([who, p]) => ({ what: 'guns', label: `Legendary weapons added (${NAME[who]})`, from: '',
    to: p.rows.length, character: who, legendary: p.rows.length, awards: p.awards.length, equipped: true,
    names: p.rows.map((r) => LEG.get(r[1]).label), rows: p.rows.length,
    items: [views[who].items.length, views[who].items.length + p.rows.length] }));
  return [s.build(), log, unequipped];
}

// Writes plans {who: {rows: [[gun row guid, kit, slot, equipped]], off: [kit rows to unequip], awards: [award ids]}} into
// the inventory section text t: the kit rows (1, equipped as planned), the planned kits unequipped, the award ids
// appended to AwardIds with a count of 1, then checks that nothing else changed. [new text, {who: Set(guid unequipped)}].
export function _write_kits(t, invs, views, plans) {
  for (const [who, p] of Object.entries(plans)) _item_check(who, views[who].items.length, p.rows.length);
  let t2 = t;
  const unequipped = {};
  for (const [who, p] of Object.entries(plans)) {
    const nth = NTH[who];
    const inv = invs[nth];
    const flags = _column(inv[money.K_MAIN][F], true);
    for (const c of p.off) {
      if (flags[c.pos]) {
        t2 = money._set(t2, _flag_span(t2, nth), c.pos, 'true', 'false');
        (unequipped[who] ??= new Set()).add(c.guid);
      }
    }
    if (p.rows.length) {
      const batch = new money.RowBatch(t2, nth);
      for (const [parent_guid, item, slot, on] of p.rows) batch.add_row(batch.parent_index(parent_guid), item, slot, 1, on);
      t2 = batch.flush();
    }
    if (p.awards.length) {
      t2 = fl.typed_append(t2, _award_obj(t2, nth, K_AWARD_COUNTS), p.awards.map(() => '1'));
      t2 = fl.typed_append(t2, _award_obj(t2, nth, K_AWARD_IDS), p.awards.map((a) => String(a)));
    }
  }
  _verify_standout(t, t2, invs, views, plans, unequipped);
  return [t2, unequipped];
}

const without = (o, k) => { const c = { ...o }; delete c[k]; return c; };
const whoOf = (i) => Object.keys(NTH).find((w) => NTH[w] === i) ?? null;

// The new inventory section is the old one plus exactly the planned kit rows (with their Items and ParentGuids entries),
// the planned flags turned off and the planned award ids appended (with a count of 1); nothing else.
export function _verify_standout(t, t2, invs, views, plans, unequipped) {
  const [top, invs2] = _inventories(t2);
  const [top0] = _inventories(t);
  if (invs2.length !== invs.length || !_jsonEq(without(top, K_INVS), without(top0, K_INVS))) throw verifyFailed();
  for (let i = 0; i < Math.min(invs.length, invs2.length); i++) {
    const a = invs[i], z = invs2[i];
    const who = whoOf(i);
    if (who === null || !has(plans, who)) {
      if (!_jsonEq(a, z)) throw verifyFailed();
      continue;
    }
    const p = plans[who], view = views[who];
    if (has(a, K_AWARDS) || p.awards.length) {
      const [ids0, cnt0] = _award_ids(a);
      const [ids1, cnt1] = _award_ids(z);
      if (!_jsonEq(ids1, [...ids0, ...p.awards]) || !_jsonEq(cnt1, [...cnt0, ...p.awards.map(() => 1)])) throw verifyFailed();
    } else if (has(z, K_AWARDS)) throw verifyFailed();
    const a2 = without(a, K_AWARDS), z2 = without(z, K_AWARDS);
    if (!seqEq(Object.keys(a), Object.keys(z))) throw verifyFailed();
    const off = new Set(p.off.filter((c) => unequipped[who] && unequipped[who].has(c.guid)).map((c) => c.pos));
    if (off.size) {                                      // the flags turned off: compare as if they hadn't been
      const m = { ...a2[money.K_MAIN] };
      const flags = [..._column(m[F], true)];
      for (const pos of off) flags[pos] = false;
      m[F] = flags;
      a2[money.K_MAIN] = m;
    }
    if (!p.rows.length) {
      if (!_jsonEq(a2, z2)) throw verifyFailed();
      continue;
    }
    const plan = { rows: p.rows.map(([g, k, sl]) => [g, k, sl, 'standout']) };
    _verify_rows(a2, z2, view, who, plan, new Map(p.rows.map((r) => [r[1], r[3]])));
  }
}

// every old value of every column of one list (and the old columns' types) is still there, first
function _keptColumns(oldList, newList) {
  for (const [k, v] of Object.entries(oldList)) {
    const nw = newList[k];
    const nvals = Array.isArray(v) ? nw : dataOf(nw);
    const ovals = dataOf(v);
    if (!Array.isArray(nvals) || !_jsonEq(nvals.slice(0, ovals.length), ovals) || (isObj(v) && (!isObj(nw) || v.$content !== nw.$content))) throw verifyFailed();
  }
}
const prefixEq = (now, old) => _jsonEq(now.slice(0, old.length), old);

// _verify_ext for kit rows that may be added equipped: equipped Map(kit -> flag) gives each added row's flag.
export function _verify_rows(old_inv, new_inv, old_view, who, plan, equipped) {
  const nv = _view(new_inv, who);
  for (const k of Object.keys(new_inv)) {
    if (k !== money.K_MAIN && k !== money.K_ITEMS && k !== money.K_PARENTS && !_jsonEq(new_inv[k], old_inv[k])) throw verifyFailed();
  }
  _keptColumns(old_inv[money.K_MAIN], new_inv[money.K_MAIN]);
  if (!prefixEq(nv.items, old_view.items) || !prefixEq(nv.parents, old_view.parents)) throw verifyFailed();
  const old_rows = new Set(old_view.rows.map((r) => `${r.list},${r.pos}`));
  const added = nv.rows.filter((r) => !old_rows.has(`${r.list},${r.pos}`));
  if (added.length !== plan.rows.length || added.some((r) => r.list !== 1)) throw verifyFailed();
  const qty = _column(new_inv[money.K_MAIN][Q], false);
  const flag = _column(new_inv[money.K_MAIN][F], true);
  if (added.some((r) => Number(qty[r.pos]) !== 1 || flag[r.pos] !== equipped.get(r.item))) throw verifyFailed();
  const want = counter(plan.rows.map(([p, i, sl]) => tkey(p, i, sl)));
  const got = counter(added.map((r) => tkey(r.parent_guid, r.item, r.slot)));
  if (!counterEq(want, got)) throw verifyFailed();
}

// ---------------------------------------------------------------- apply
// A weapon as a refusal's detail names it: its label where it has one, and its hash.
export function _what(h) {
  let label = _label_hash(h)[0];
  if (!label) {                                   // the Wardrobe catalogue names more weapons
    const e = _catEntry(h);
    label = e ? e.t ?? null : null;
  }
  return label ? `Weapon '${label}' (0x${hex8U(h)})` : `Weapon 0x${hex8U(h)}`;
}

// [[specs], named] from 'all' or [hex ids] restricted to allowed.
export function _parse_specs(want, allowed) {
  const by_id = new Map(allowed.map((sp) => [J(sp), sp]));
  if (want === 'all') return [[...allowed], false];
  if (!Array.isArray(want) || !want.every((x) => typeof x === 'string')) throw new fl.FeatureError('bad_request');
  const specs = [];
  for (const x of want) {
    const m = _HEX.exec(x);
    if (!m) throw new fl.FeatureError('bad_request');
    const h = parseInt(m[1], 16);
    const sp = by_id.get(h);
    if (sp === undefined) throw new fl.FeatureError('not_offered', `${_what(h)} is not offered here`);
    if (!specs.includes(sp)) specs.push(sp);
  }
  return [allowed.filter((sp) => specs.includes(sp)), true];
}

// ['all' | [u32 hashes], named] from 'all' or [hex ids].
export function _parse_copy(want) {
  if (want === 'all') return ['all', false];
  if (!Array.isArray(want) || !want.every((x) => typeof x === 'string')) throw new fl.FeatureError('bad_request');
  const hashes = [];
  for (const x of want) {
    const m = _HEX.exec(x);
    if (!m) throw new fl.FeatureError('bad_request');
    const h = parseInt(m[1], 16);
    if (!hashes.includes(h)) hashes.push(h);
  }
  return [hashes, true];
}

// {verified: {who: [[specs], named]}, experimental: {who: [[specs], named]}, copy: {who: ['all' | [hashes], named]}} from
// {lucia: ..., jason: ..., experimental: {...}, copy: {...}}.
export function _choice(choice) {
  if (!isObj(choice) || Object.keys(choice).some((k) => !has(NTH, k) && k !== 'experimental' && k !== 'copy')) throw new fl.FeatureError('bad_request');
  const out = { verified: {}, experimental: {}, copy: {} };
  for (const who of Object.keys(NTH)) if (choice[who] != null) out.verified[who] = _parse_specs(choice[who], OFFERED[who]);
  for (const [key, parser] of [['experimental', (w, who) => _parse_specs(w, EXPERIMENTAL[who])], ['copy', (w) => _parse_copy(w)]]) {
    const sub = choice[key];
    if (sub == null) continue;
    if (!isObj(sub) || Object.keys(sub).some((k) => !has(NTH, k))) throw new fl.FeatureError('bad_request');
    for (const who of Object.keys(NTH)) if (sub[who] != null) out[key][who] = parser(sub[who], who);
  }
  // refuse a weapon named in more than one mode for the same character
  for (const who of Object.keys(NTH)) {
    const seen = new Set();
    for (const bucket of ['verified', 'experimental', 'copy']) {
      if (!has(out[bucket], who)) continue;
      const [items_, named] = out[bucket][who];
      if (!named) continue;
      const hashes = new Set(items_.map((x) => (typeof x === 'string' ? J(x) : x)));
      if ([...hashes].some((h) => seen.has(h))) throw new fl.FeatureError('bad_request');
      for (const h of hashes) seen.add(h);
    }
  }
  return out;
}

export const _token = (v) => (v === true ? 'true' : v === false ? 'false' : String(v));

// [start, end] of one key's value in the nth inventory, found the way money.mjs finds its columns: the first such key
// after that inventory's main list (the key order is checked by _view, and the result by _verify).
export function _member_span(t, nth, key) {
  const k = `"${key}":`;
  const vs = index(t, k, money._main(t, nth)) + k.length;
  if (t[vs] !== '{' && t[vs] !== '[') throw layout();
  return [vs, fl.value_end(t, vs)];
}

// Append one row to the weapons list (all 14 columns) and register it in Items; returns [text, row].
export function _append_weapon_row(t, nth, values) {
  const [ws] = _member_span(t, nth, K_WEAPONS);
  const mem = fl.members(t, ws);
  if (!seqEq(mem.map((m) => m[0]), WEAPON_COLUMNS)) throw layout();
  const row = fl.typed_values(t, mem[0][1])[1].length;
  for (const [k, vs, ve] of [...mem].reverse()) {     // the last column first, so the earlier spans stay where they are
    const tok = _token(values[k]);
    if (t[vs] === '[') t = t.slice(0, ve - 1) + (ve - vs > 2 ? ',' : '') + tok + t.slice(ve - 1);   // a bare true/false list
    else t = fl.typed_append(t, vs, [tok]);
  }
  return [money._append(t, nth, money.K_ITEMS, String(row * 16 + 3)), row];
}

// Insert weapons into OwnedWeaponsHistory in their sorted places; the old entries stay byte for byte.
export function _add_history(t, nth, specs) {
  for (const h of [...specs].sort((a, b) => a - b)) {
    const [hs, he] = _member_span(t, nth, K_HISTORY);
    const els = fl.elements(t, hs);
    const tok = `{"$data":"0x${u32(h).toString(16).padStart(8, '0')}"}`;
    const at = els.find(([a, z]) => parseInt(JSON.parse(t.slice(a, z)).$data, 16) > h);
    if (at === undefined) t = t.slice(0, he - 1) + (els.length ? ',' : '') + tok + t.slice(he - 1);
    else t = t.slice(0, at[0]) + tok + ',' + t.slice(at[0]);
  }
  return t;
}

// Append one planned gun's rows (verified recipe, experimental recipe, or copy from the other character) through batch
// (money.RowBatch of the character's inventory: the rows, Guids and order of _parent_index and _add_row).
export function _add_planned(batch, who, wp, view) {
  const cidx = batch.parent_index(view.container);
  const g = money._fresh_guid(batch.v);
  const thrown = wp.thrown;
  const t = batch.flush();                         // the weapon row is spliced into the text itself
  const [damage, x73] = thrown ? THROWN_COLUMNS.get(wp.item) ?? [0, 0] : [0, 0];
  [batch.txt] = _append_weapon_row(t, batch.nth, {
    [G]: g, [P]: cidx, [I]: wp.item, [S]: thrown ? UNOWNED_SLOT : OWNED_SLOT, [Q]: 1, [F]: false, [DAMAGE]: damage, [ATTACH]: M32,
    [X73]: x73, [LOCATIONS]: thrown ? INVENTORY_ID[who] : 0, [SOURCES]: thrown ? 0 : INVENTORY_ID[who],
    [FAVOURITE]: true, [X08]: true, [X59]: false });
  batch.v.items_n += 1;                            // its Items entry (its Guid is in .v's used already)
  if (thrown) {                                    // the grenades or sticky bombs themselves, under the character
    const [ammo_h, amount] = wp.ammo;
    const ridx = batch.parent_index(view.root);
    batch.add_row(ridx, ammo_h, AMMO_SLOT, amount);
    return;
  }
  const node_guids = [];
  for (const [pidx, item_h, slot_h, qty, eq] of wp.tree) {
    const parent_guid = pidx < 0 ? g : node_guids[pidx];
    const pi = batch.parent_index(parent_guid);
    const [, ng] = batch.add_row(pi, item_h, slot_h, qty, eq);
    node_guids.push(ng);
  }
}

// Canonical sorted signature of a planned weapon's main-list child tree.
export function _tree_sig_planned(tree) {
  const children = new Map();
  tree.forEach(([pidx, item_h, slot_h, qty, eq], i) => {
    if (!children.has(pidx)) children.set(pidx, []);
    children.get(pidx).push([i, item_h, slot_h, qty, eq]);
  });
  const sig = (parent) => (children.get(parent) || []).map(([i, item_h, slot_h, qty, eq]) => `${item_h}|${slot_h}|${qty}|${eq}|(${sig(i)})`).sort().join(';');
  return sig(-1);
}

// Canonical sorted signature of the actual added main-list child tree under parent_guid.
export function _tree_sig_actual(parent_guid, by_parent, main_qty, main_flag) {
  const out = [];
  for (const r of by_parent.get(parent_guid) || []) {
    if (r.list !== 1) throw verifyFailed();
    out.push(`${r.item}|${r.slot}|${main_qty[r.pos]}|${main_flag[r.pos]}|(${_tree_sig_actual(r.guid, by_parent, main_qty, main_flag)})`);
  }
  return out.sort().join(';');
}

// The new inventory is the old one plus exactly the new rows, Items entries, ParentGuids and history entries.
export function _verify(old_inv, new_inv, old_view, who, planned, history_add) {
  const nv = _view(new_inv, who);                  // every rule still holds
  if (!seqEq(Object.keys(new_inv), Object.keys(old_inv))) throw verifyFailed();
  const free = new Set([...LISTS, money.K_ITEMS, money.K_PARENTS, K_HISTORY]);
  for (const k of Object.keys(new_inv)) if (!free.has(k) && !_jsonEq(new_inv[k], old_inv[k])) throw verifyFailed();
  const old_rows = new Map(old_view.rows.map((r) => [`${r.list},${r.pos}`, r]));
  const added = [];
  for (const r of nv.rows) {
    const o = old_rows.get(`${r.list},${r.pos}`);
    if (o === undefined) { added.push(r); continue; }
    if (r.guid !== o.guid || r.parent !== o.parent || r.item !== o.item || r.slot !== o.slot) throw verifyFailed();
  }
  for (const L of LISTS) _keptColumns(old_inv[L], new_inv[L]);     // every old value of every column, and the old columns' types
  if (!prefixEq(nv.items, old_view.items) || !prefixEq(nv.parents, old_view.parents)) throw verifyFailed();
  if (added.length !== planned.reduce((n, wp) => n + wp.rows, 0)) throw verifyFailed();
  const added_w = added.filter((r) => r.list === 3);
  if (added_w.length !== planned.length) throw verifyFailed();
  const bp = byParent(added);
  const main_qty = _column(new_inv[money.K_MAIN][Q], false);
  const main_flag = _column(new_inv[money.K_MAIN][F], true);
  const w_by_item = new Map(added_w.map((r) => [r.item, r]));
  if (w_by_item.size !== planned.length) throw verifyFailed();
  const root_ammo_actual = [];
  for (const r of bp.get(old_view.root) || []) {
    if (r.list !== 1 || r.slot !== AMMO_SLOT) throw verifyFailed();
    root_ammo_actual.push(tkey(r.item, main_qty[r.pos], main_flag[r.pos]));
  }
  const root_ammo_expected = [];
  const W = new_inv[K_WEAPONS];
  for (const wp of planned) {
    const wr = w_by_item.get(wp.item);
    if (wr === undefined || wr.parent_guid !== old_view.container) throw verifyFailed();
    const thrown = wp.thrown;
    if (wr.slot !== (thrown ? UNOWNED_SLOT : OWNED_SLOT)) throw verifyFailed();
    const val = Object.fromEntries(Object.entries(W).map(([k, v]) => [k, dataOf(v)[wr.pos]]));
    const [damage, x73] = thrown ? THROWN_COLUMNS.get(wp.item) ?? [0, 0] : [0, 0];
    const want = { [Q]: 1, [F]: false, [DAMAGE]: damage, [ATTACH]: M32, [X73]: x73, [LOCATIONS]: thrown ? INVENTORY_ID[who] : 0,
      [SOURCES]: thrown ? 0 : INVENTORY_ID[who], [FAVOURITE]: true, [X08]: true, [X59]: false };
    if (Object.entries(want).some(([k, v]) => !_jsonEq(val[k], v))) throw verifyFailed();
    if (thrown) {
      if ((bp.get(wr.guid) || []).length) throw verifyFailed();
      root_ammo_expected.push(tkey(wp.ammo[0], wp.ammo[1], false));
    } else if (_tree_sig_actual(wr.guid, bp, main_qty, main_flag) !== _tree_sig_planned(wp.tree)) throw verifyFailed();
  }
  if (!seqEq(root_ammo_actual.sort(), root_ammo_expected.sort())) throw verifyFailed();
  const hist = [...new Set([...old_view.history, ...history_add])].sort((a, b) => a - b);
  if (!seqEq(nv.history, hist) || nv.history.length !== old_view.history.length + history_add.length) throw verifyFailed();
  return nv;
}

// The guns of want ({verified, experimental, copy}) added to the characters: [new bytes, log, discovered weapon hashes,
// whether any is experimental]. Nothing to add: [b, [], [], false].
export function _add_guns(b, want) {
  const targets = new Set(Object.values(want).flatMap((bucket) => Object.keys(bucket)));
  if (!targets.size) return [b, [], [], false];
  const s = new fl.Save(b);
  const t = s.text(SEC);
  const [top, invs] = _inventories(t);
  const need_views = new Set([...targets, ...Object.keys(want.copy).map((w) => OTHER[w])]);
  const views = {};
  for (const who of need_views) views[who] = _view(invs[NTH[who]], who);
  const sources = Object.fromEntries(Object.keys(want.copy).map((w) => [OTHER[w], _copy_sources(invs[NTH[OTHER[w]]], views[OTHER[w]])]));
  const log = [], discovered = [];
  let any_experimental = false;
  const plan = new Map();
  for (const who of [...targets].sort((a, c) => NTH[a] - NTH[c])) {
    const view = views[who];
    const add = [], seen = new Set();
    // 1. copies from the other character first (keeps their customized kit and parts when 'all' overlaps recipes)
    if (has(want.copy, who)) {
      const [req, named] = want.copy[who];
      const src = sources[OTHER[who]];
      const hashes = req === 'all' ? [...src.keys()].sort(by((h) => [src.get(h).label.toLowerCase(), h])) : req;
      for (const h of hashes) {
        if (view.weapons.has(h)) continue;
        const wp = src.get(h);
        if (wp === undefined) {
          if (named) throw new fl.FeatureError('not_offered', `${_what(h)} can't be copied: ${NAME[OTHER[who]]} doesn't carry it`);
          continue;
        }
        const state = _plan_state(wp, view);
        if (state === 'ammo_only' && named) throw new fl.FeatureError('not_offered', `${_what(h)}: ${NAME[who]} has its ammo only, so it is left alone`);
        if (state === 'can_add' && !seen.has(h)) { add.push(wp); seen.add(h); any_experimental = true; }
      }
    }
    // 2. verified recipes, then experimental recipes
    for (const mode of ['verified', 'experimental']) {
      if (!has(want[mode], who)) continue;
      const [specs, named] = want[mode][who];
      for (const spec of specs) {
        const h = J(spec);
        if (seen.has(h)) continue;
        const state = _state(spec, view);
        if (state === 'ammo_only' && named) throw new fl.FeatureError('not_offered', `${_what(h)}: ${NAME[who]} has its ammo only, so it is left alone`);
        if (state === 'can_add') {
          add.push(_recipe_plan(spec, mode)); seen.add(h);
          if (mode === 'experimental') any_experimental = true;
        }
      }
    }
    if (!add.length) continue;
    _item_check(who, view.items.length, add.reduce((n, wp) => n + wp.rows, 0));
    plan.set(who, [view, add]);
  }
  if (!plan.size) return [b, [], [], false];
  let t2 = t;
  const history = {};
  for (const [who, [view, add]] of plan) {
    const nth = NTH[who];
    const batch = new money.RowBatch(t2, nth);
    for (const wp of add) _add_planned(batch, who, wp, view);
    t2 = batch.flush();
    history[who] = add.filter((wp) => !wp.thrown && !view.history.includes(wp.item)).map((wp) => wp.item);
    if (history[who].length) t2 = _add_history(t2, nth, history[who]);
  }
  // read back: every inventory but the edited ones as it was, and those exactly the old one plus the new rows
  const [top2, invs2] = _inventories(t2);
  if (invs2.length !== invs.length || !_jsonEq(without(top2, K_INVS), without(top, K_INVS))) throw verifyFailed();
  for (let i = 0; i < Math.min(invs.length, invs2.length); i++) {
    const a = invs[i], z = invs2[i];
    const who = whoOf(i);
    if (!plan.has(who)) {
      if (!_jsonEq(a, z)) throw verifyFailed();
      continue;
    }
    const [view, add] = plan.get(who);
    const hist = history[who];
    _verify(a, z, view, who, add, hist);
    const added_recipes = add.filter((wp) => wp.mode !== 'copy');
    const copied = add.filter((wp) => wp.mode === 'copy');
    const n_before = view.items.length;
    const n_after = n_before + add.reduce((n, wp) => n + wp.rows, 0);
    const rows = (xs) => xs.reduce((n, wp) => n + wp.rows, 0);
    if (added_recipes.length) {
      log.push({ what: 'guns', label: `Guns added (${NAME[who]})`, from: '', to: added_recipes.length, character: who,
        guns: added_recipes.map((wp) => fl.hexid(wp.item)), names: added_recipes.map((wp) => wp.label),
        rows: rows(added_recipes), items: [n_before, n_after], history: added_recipes.filter((wp) => hist.includes(wp.item)).length });
    }
    if (copied.length) {
      log.push({ what: 'guns', label: `Guns copied to ${NAME[who]}`, from: NAME[OTHER[who]], to: copied.length, character: who,
        guns: copied.map((wp) => fl.hexid(wp.item)), names: copied.map((wp) => wp.label),
        rows: rows(copied), items: [n_before, n_after], history: copied.filter((wp) => hist.includes(wp.item)).length });
    }
    for (const wp of add) if (!discovered.includes(wp.item)) discovered.push(wp.item);
  }
  s.set_text(SEC, t2);
  return [s.build(), log, discovered, any_experimental];
}

// ---------------------------------------------------------------- finishes (variants) and extra parts, on guns a character has
export const EXTRA_KEYS = ['variants', 'mods', 'named', 'discover', 'complete', 'legendary', 'standout'];

// 'all' or the Set of weapon hashes from [hex ids]; the guns are then matched against what the character has.
export function _parse_owned(want) {
  if (want === 'all') return 'all';
  if (!Array.isArray(want) || !want.every((x) => typeof x === 'string')) throw new fl.FeatureError('bad_request');
  const out = new Set();
  for (const x of want) {
    const m = _HEX.exec(x);
    if (!m) throw new fl.FeatureError('bad_request');
    out.add(parseInt(m[1], 16));
  }
  return out;
}

// {variants: {who: 'all' | Set}, mods: {...}, legendary: {...}, named: bool, discover: bool} from the choice's extra keys.
// complete: true is all of it for both characters; named: true also adds the finishes the game names that no save shows.
export function _extras(choice) {
  const out = { variants: {}, mods: {}, named: false, discover: false, legendary: {} };
  if (!isObj(choice)) throw new fl.FeatureError('bad_request');
  for (const k of ['named', 'discover', 'complete']) if (has(choice, k) && typeof choice[k] !== 'boolean') throw new fl.FeatureError('bad_request');
  for (const key of ['variants', 'mods', 'legendary']) {
    const sub = choice[key];
    if (sub == null) continue;
    if (!isObj(sub) || Object.keys(sub).some((k) => !has(NTH, k))) throw new fl.FeatureError('bad_request');
    for (const who of Object.keys(NTH)) if (sub[who] != null) out[key][who] = _parse_owned(sub[who]);
  }
  out.named = Boolean(choice.named);
  out.discover = Boolean(choice.discover);
  if (choice.complete) {
    for (const who of Object.keys(NTH)) out.variants[who] = out.mods[who] = 'all';
    out.discover = true;
  }
  return out;
}

// Rows to add under guns the character already has (its weapons-list row at slotid_owned_weapons_0): the finishes
// missing under the weapon row (kit rows in the gun's kit slot, 1, not equipped) and the extra parts missing under the
// gun's default kit (1, not equipped, but for the first in a slot with nothing fitted: eq is the Set of Guids fitted
// now). {rows: [[parent guid, item, slot, kind]], fit: Set(row index), guns: [...], seen: [...], named: [...]}.
export function _ext_plan(view, who, variants, mods, named, legendary = null, eq = null) {
  const bp = byParent(view.rows);
  const owned = new Map();
  for (const r of view.rows) {
    if (r.list === 3 && r.parent_guid === view.container && r.slot === OWNED_SLOT && !owned.has(r.item)) owned.set(r.item, r);
  }
  const rows = [], touched = new Set(), kits_seen = [], kits_named = [], fit = new Set();
  for (const [h, wr] of [...owned].sort((a, b) => a[0] - b[0])) {
    const kids = (bp.get(wr.guid) || []).filter((c) => c.list === 1);
    const have_ = new Set(kids.map((c) => c.item));
    const ks = gunvariants.KIT_SLOT.get(h);
    if (variants != null && (variants === 'all' || variants.has(h)) && ks != null && kids.every((c) => c.slot === ks)) {
      const seen_k = (gunvariants.VARIANTS.get(h) ?? [null, []])[1];
      const named_k = named ? gunvariants.NAMED_VARIANTS.get(h) ?? [] : [];
      for (const k of [...seen_k, ...named_k]) {
        if (!have_.has(k)) {
          have_.add(k);
          rows.push([wr.guid, k, ks, 'variant']);
          touched.add(h);
          (seen_k.includes(k) ? kits_seen : kits_named).push(k);
        }
      }
    }
    const em = gunvariants.EXTRA_MODS.get(h);
    if (mods != null && (mods === 'all' || mods.has(h)) && em) {
      const kit_row = kids.find((c) => c.item === em[0]) ?? null;
      if (kit_row !== null) {
        const under = bp.get(kit_row.guid) || [];
        const mhave = new Set(under.map((c) => c.item));
        const fitted = new Set(under.filter((c) => eq && eq.has(c.guid)).map((c) => c.slot));
        for (const [m, sl] of em[1]) {
          if (!mhave.has(m)) {
            mhave.add(m);
            rows.push([kit_row.guid, m, sl, 'mod']);
            if (!fitted.has(sl)) {                 // ONE FITTED PER SLOT: the first part in a slot with nothing fitted
              fitted.add(sl);                      // is fitted, as the game fits one you buy
              fit.add(rows.length - 1);
            }
            touched.add(h);
          }
        }
      }
    }
    if (legendary && legendary.size && ks != null && kids.every((c) => c.slot === ks)) {
      for (const k of [...legendary].sort((a, b) => a - b)) {
        if (LEGENDARY_().get(k).gun === h && !have_.has(k)) {   // a reward or ex-con kit, beside the kits the gun has
          have_.add(k);
          rows.push([wr.guid, k, ks, 'legendary']);
          touched.add(h);
        }
      }
    }
  }
  return { rows, fit, guns: [...touched].sort((a, b) => a - b), seen: kits_seen, named: kits_named };
}

// The new inventory is the old one plus exactly the planned kit and part rows (and their Items and ParentGuids entries).
export function _verify_ext(old_inv, new_inv, old_view, who, plan) {
  const nv = _view(new_inv, who);
  if (!seqEq(Object.keys(new_inv), Object.keys(old_inv))) throw verifyFailed();
  for (const k of Object.keys(new_inv)) {
    if (k !== money.K_MAIN && k !== money.K_ITEMS && k !== money.K_PARENTS && !_jsonEq(new_inv[k], old_inv[k])) throw verifyFailed();   // every other list, the weapons list and the history, untouched
  }
  _keptColumns(old_inv[money.K_MAIN], new_inv[money.K_MAIN]);   // the main list: every old value and its column type
  if (!prefixEq(nv.items, old_view.items) || !prefixEq(nv.parents, old_view.parents)) throw verifyFailed();
  const old_rows = new Set(old_view.rows.map((r) => `${r.list},${r.pos}`));
  const added = nv.rows.filter((r) => !old_rows.has(`${r.list},${r.pos}`));
  if (added.length !== plan.rows.length || added.some((r) => r.list !== 1)) throw verifyFailed();
  const qty = _column(new_inv[money.K_MAIN][Q], false);
  const flag = _column(new_inv[money.K_MAIN][F], true);
  if (added.some((r) => Number(qty[r.pos]) !== 1)) throw verifyFailed();
  const fit = plan.fit || new Set();
  const want = counter(plan.rows.map(([p, i, sl], n) => tkey(p, i, sl, fit.has(n))));
  const got = counter(added.map((r) => tkey(r.parent_guid, r.item, r.slot, flag[r.pos])));
  if (!counterEq(want, got)) throw verifyFailed();
  if (fit.size) {                                    // never two fitted in one slot under one kit
    const on = counter(nv.rows.filter((r) => r.list === 1 && flag[r.pos] === true).map((r) => tkey(r.parent_guid, r.slot)));
    if (added.some((r) => flag[r.pos] === true && on.get(tkey(r.parent_guid, r.slot)) !== 1)) throw verifyFailed();
  }
  return nv;
}

// Finishes and extra parts under the guns the characters have: [new bytes, log, finishes seen, named finishes added].
export function _extend(b, extra) {
  const who_list = [...new Set([...Object.keys(extra.variants), ...Object.keys(extra.mods), ...Object.keys(extra.legendary)])]
    .sort((a, c) => NTH[a] - NTH[c]);
  if (!who_list.length) return [b, [], [], []];
  const s = new fl.Save(b);
  const t = s.text(SEC);
  const [top, invs] = _inventories(t);
  const plans = new Map();
  for (const who of who_list) {
    const view = _view(invs[NTH[who]], who);
    const flags = _column(invs[NTH[who]][money.K_MAIN][F], true);
    const fitted = new Set(view.rows.filter((r) => r.list === 1 && flags[r.pos] === true).map((r) => r.guid));
    const plan = _ext_plan(view, who, extra.variants[who], extra.mods[who], extra.named, extra.legendary[who] ?? null, fitted);
    if (!plan.rows.length) continue;
    _item_check(who, view.items.length, plan.rows.length);
    plans.set(who, [view, plan]);
  }
  if (!plans.size) return [b, [], [], []];
  let t2 = t;
  for (const [who, [, plan]] of plans) {
    const batch = new money.RowBatch(t2, NTH[who]);          // the rows _parent_index and _add_row would add, one read of the inventory
    plan.rows.forEach(([parent_guid, item, slot], n) => batch.add_row(batch.parent_index(parent_guid), item, slot, 1, plan.fit.has(n)));
    t2 = batch.flush();
  }
  const [top2, invs2] = _inventories(t2);
  if (invs2.length !== invs.length || !_jsonEq(without(top2, K_INVS), without(top, K_INVS))) throw verifyFailed();
  const log = [], seen = [], named = [];
  for (let i = 0; i < Math.min(invs.length, invs2.length); i++) {
    const a = invs[i], z = invs2[i];
    const who = whoOf(i);
    if (!plans.has(who)) {
      if (!_jsonEq(a, z)) throw verifyFailed();
      continue;
    }
    const [view, plan] = plans.get(who);
    _verify_ext(a, z, view, who, plan);
    const nv = plan.rows.filter((r) => r[3] === 'variant').length;
    const nl = plan.rows.filter((r) => r[3] === 'legendary').length;
    log.push({ what: 'guns', label: `Gun finishes and parts added (${NAME[who]})`, from: '', to: plan.rows.length, character: who,
      variants: nv, mods: plan.rows.length - nv - nl, legendary: nl,
      names: plan.rows.filter((r) => r[3] === 'legendary').map((r) => LEGENDARY_().get(r[1]).label),
      guns: plan.guns.map(fl.hexid), rows: plan.rows.length, items: [view.items.length, view.items.length + plan.rows.length] });
    seen.push(...plan.seen);
    named.push(...plan.named);
  }
  s.set_text(SEC, t2);
  return [s.build(), log, seen, named];
}

// The compendium: every weapon the characters have is discovered, so add what it lacks (and, with everything, every
// weapon and finish the saves list as discovered); the 100% figure is worked out again.
export function _discover(out, log, hashes, everything, named_kits) {
  if (!hashes.length && !everything) return [out, log];
  const C = compendium(), K = checklist();
  const found = _compFound(C, new fl.Save(out).text(C.SEC));
  const cands = new Map(_compCands(C).map((c) => [c.hash, c]));
  const ids = new Set(hashes.filter((h) => !UNLISTED.has(h)));
  if (everything) {
    for (const [h, c] of cands) if (c.grade === 'seen') ids.add(h);
    if (named_kits) {                               // the finishes the game names but no save shows (never the unseen guns)
      for (const [h, c] of cands) if ((c.name || '').startsWith('weaponkit_') && !c.name.endsWith('_001')) ids.add(h);
    }
  }
  const missing = [...ids].filter((h) => !found.has(h) && cands.has(h)).sort((a, b) => a - b);
  if (!missing.length) return [out, log];
  const req = { groups: ['weapons'], ids: missing.map(fl.hexid) };
  if (missing.some((h) => cands.get(h).grade !== 'seen')) req.unverified_ok = true;
  let clog, klog;
  [out, clog] = C.apply(out, req);
  if (!clog.some((x) => x.what === 'compendium' && x.added === missing.length)) throw verifyFailed();
  log = [...log, ...clog.map((x) => (x.what === 'compendium' ? { ...x, what: 'completion', step: x.what } : x))];
  [out, klog] = K.apply(out, { overall: 'recompute' });
  log = [...log, ...klog.map((x) => ({ ...x, what: 'completion', step: x.what ?? null, label: '100% completion' }))];
  return [out, log];
}

// The legendary kits of the choice resolved against the save: extra.legendary[who] becomes the Set of kits to add, and a
// gun a kit needs that the character doesn't carry is added to want (verified, else experimental) so the kit has a gun
// to go under. A kit asked for by id that can't be added refuses with not_offered; one the character already has is
// skipped, so applying the result again changes nothing.
export function _legendary_picks(b, extra, want) {
  if (!Object.keys(extra.legendary).length) return;
  if (!LEGENDARY_WORKING) {                         // withdrawn: 'all' adds nothing, a kit named by id isn't offered
    for (const [who, req] of Object.entries(extra.legendary)) {
      if (req !== 'all' && req.size) throw new fl.FeatureError('not_offered', `Legendary weapons are not working yet (${_what([...req].sort((a, b2) => a - b2)[0])})`);
      extra.legendary[who] = new Set();
    }
    return;
  }
  const [, invs] = _inventories(new fl.Save(b).text(SEC));
  for (const [who, req] of Object.entries(extra.legendary)) {
    const states = _legendary_states(_view(invs[NTH[who]], who), who);
    let kits;
    if (req === 'all') kits = new Set([...states].filter(([, st]) => st === 'add' || st === 'with_gun').map(([k]) => k));
    else {
      kits = new Set();
      for (const k of req) {
        const st = states.get(k);
        if (!LEGENDARY_().has(k) || st == null) throw new fl.FeatureError('not_offered', `${_what(k)} is not offered to ${NAME[who]}`);
        if (st !== 'owned') kits.add(k);
      }
    }
    for (const k of [...kits].sort((a, b2) => a - b2)) {
      if (states.get(k) !== 'with_gun') continue;
      const [spec, bucket] = _gun_spec_for(LEGENDARY_().get(k).gun, who);
      const [specs, named] = want[bucket][who] ?? [[], true];
      if (!specs.includes(spec)) want[bucket][who] = [[...specs, spec], named];
    }
    extra.legendary[who] = kits;
  }
}

// choice: {lucia: [verified ids] | 'all', jason: ..., experimental: {lucia: ...}, copy: {lucia: ...},
//   variants: {lucia: 'all' | [gun ids]}, mods: {...}, legendary: {lucia: 'all' | [kit ids]}, standout: 'all' | [kit ids],
//   named: bool, discover: bool, complete: bool} -> [new bytes, log]. Guns a character already has are skipped, so
// applying the result again changes nothing.
export function apply(b, choice) {
  const extra = _extras(choice);
  const want = _choice(Object.fromEntries(Object.entries(choice).filter(([k]) => !EXTRA_KEYS.includes(k))));
  if (choice.complete) {
    for (const who of Object.keys(NTH)) {
      want.verified[who] = _parse_specs('all', OFFERED[who]);
      want.experimental[who] = _parse_specs('all', EXPERIMENTAL[who]);
    }
  }
  const standout = _parse_standout(choice.standout ?? null);
  const before = _hook.held_weapons(b);            // every weapon, kit and part the characters hold, checked again at the end
  _legendary_picks(b, extra, want);
  let [out, log, discovered] = _add_guns(b, want);
  let llog, unequipped, xlog, seen, named, slog, picked_up, s_off;
  [out, llog, unequipped] = _legendary(out, extra.legendary);    // before the finishes, so a legendary kit is the one in use
  log = [...log, ...llog];
  [out, xlog, seen, named] = _extend(out, { ...extra, legendary: {} });
  log.push(...xlog);
  [out, slog, picked_up, s_off] = _standout(out, standout);       // after the guns above, so a gun added here can take one
  log.push(...slog);
  for (const [who, guids] of Object.entries(s_off)) {
    unequipped[who] ??= new Set();
    for (const g of guids) unequipped[who].add(g);
  }
  const legend = [...new Set(Object.values(extra.legendary).flatMap((kits) => [...kits]))].sort((a, b2) => a - b2);
  [out, log] = _discover(out, log, [...discovered, ...seen, ...named, ...legend, ...picked_up], extra.discover, extra.named);
  if (out !== b) {                                 // the unlock lists: every variant owned at the state of an owned one
    let ulog;
    [out, ulog] = weaponunlocks().after_edit(out);
    log.push(...ulog);
  }
  if (legend.length) {                             // every legendary kit asked for is now under its gun
    const [, invs] = _inventories(new fl.Save(out).text(SEC));
    for (const [who, kits] of Object.entries(extra.legendary)) {
      const states = _legendary_states(_view(invs[NTH[who]], who), who);
      if ([...kits].some((k) => states.get(k) !== 'owned')) throw verifyFailed();
    }
  }
  for (const [who, guids] of Object.entries(unequipped)) {   // a legendary or standout weapon is equipped in place of the kit
    for (const g of guids) {                                   // in use: exactly those kits may change, and only their flag
      if (before[who] && before[who].has(g)) before[who].set(g, [...before[who].get(g).slice(0, 5), false]);
    }
  }
  check_kept(before, _hook.held_weapons(out));     // nothing a character held is lost, moved, re-slotted or re-equipped
  return [out, log];
}
