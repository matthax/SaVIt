// Port of NotHGM/save-garage engine/items.py (GPL-3.0, with the additional terms in NOTICE). Read that file's docstring
// for the evidence; the notes here are the port's.
//
// Add items from the item catalogue (data/sg/itemcatalog.json) to Lucia's or Jason's inventory: clothing and
// accessories, cosmetics, piercings, hair and tattoos, phone mods, weapons with their editions, parts, camos and
// finishes. Also: pocket rows (collectible cards), removing shop cosmetics, armour vests and wardrobe garments, and the
// page's read. Rows are appended column by column in the section's own text, never re-serialised, and every edit is
// read back and checked against the plan before it is kept.
//
// PORT NOTES
//   * Item and slot hashes are Numbers (u32); GUIDs and ParentGuids are BigInt (a GUID read from the save is put
//     through big(), so a small one compares too). _console returns [high, used, low] as BigInt, used holding unsigned
//     64-bit values; _signed(u) is BigInt.
//   * ITEMS and GUNS are Maps keyed by the item's hash (Python's dict: the last catalogue entry of a hash wins).
//     _State fields: have (Set), eq (Map guid -> flag), kids (Map guid -> rows), guns (Map weapon -> info, info's
//     kits/parts/fitted Sets), wardrobe/phone (guid or null), ammo (Set), view (guns._view).
//   * _layout's values: Map(list number -> Map(column -> values)); _edit and _verify also take plain objects.
//   * The page's tables (SHOWN_ITEMS, FAMILIES_PAGE, TRY_ON, ONLY_IN) are built on first use: SHOWN_ITEMS_() etc.
//   * The tattoo kits (tattoos.mjs), story hair (storyhair.mjs) and hair names (hairdata) are loaded when needed; the
//     report parts that use them are extra detail and are left out while a module is missing, as the Python leaves
//     them out on any error.
import { createRequire } from 'node:module';
import * as fl from './featurelib.mjs';
import * as gamenames from './gamenames.mjs';
import * as garmentnames from './garmentnames.mjs';
import * as guns from './guns.mjs';
import * as money from './money.mjs';
import { data } from './data.mjs';
import { big, u32, ValueError } from './py.mjs';

const _req = createRequire(import.meta.url);
const weaponunlocks = () => _req('./weaponunlocks.mjs');
const compendium = () => _req('./compendium.mjs');
const checklist = () => _req('./checklist.mjs');
const garmentfamilies = () => _req('./garmentfamilies.mjs');
const tryonpieces = () => _req('./tryonpieces.mjs');

export const FEATURE = 'items';
export const SEC = money.SEC_INV;
const J = money.joaat;
export const M32 = fl.M32;
const U64 = (1n << 64n) - 1n;
export const G = money.K_GUID, P = money.K_PARENT, I = money.K_ITEM, S = money.K_SLOT, Q = money.K_QTY, F = money.K_FLAG;
export const K_WEAR = '$0x9dac6294';                                     // WearStatusHashes
export const K_INVS = guns.K_INVS, K_HISTORY = guns.K_HISTORY;
export const LISTS = guns.LISTS;                                          // list numbers 1 to 5
export const K_WEAPONS = money.K_SUBLISTS[1], K_WARDROBE = money.K_SUBLISTS[2];
export const WARDROBE_COLUMNS = [G, P, I, S, Q, F, K_WEAR];
export const CHARACTERS = guns.CHARACTERS, NTH = guns.NTH, NAME = guns.NAME, INVENTORY_ID = guns.INVENTORY_ID;
export const WHO_CODE = { lucia: 'L', jason: 'J' };
export const OWNED = guns.OWNED_SLOT, UNOWNED = guns.UNOWNED_SLOT, AMMO_SLOT = guns.AMMO_SLOT;
export const WARDROBE = J('wardrobe'), WARDROBE_SLOT = J('slotid_wardrobe');
export const PHONE = J('phone_mod_container'), PHONE_SLOT = J('slotid_phone_mods');
export let ITEM_LIMIT = money.ITEM_LIMIT, ITEM_MAX = money.ITEM_MAX, ITEM_HEADROOM = money.ITEM_HEADROOM;

// The switches the Python tests set on the module (items.ITEM_MAX = ...): _patch({ITEM_MAX: n}) sets them and returns
// a function that puts the old values back.
export function _patch(vals) {
  const old = {};
  for (const [k, v] of Object.entries(vals)) {
    if (k === 'ITEM_MAX') { old[k] = ITEM_MAX; ITEM_MAX = v; }
    else if (k === 'ITEM_HEADROOM') { old[k] = ITEM_HEADROOM; ITEM_HEADROOM = v; }
    else if (k === 'ITEM_LIMIT') { old[k] = ITEM_LIMIT; ITEM_LIMIT = v; }
    else throw new Error(`items._patch: ${k}`);
  }
  return () => { _patch(old); };
}

// money.item_over with this module's ITEM_MAX and ITEM_HEADROOM (barber and tattoos use these too).
export const item_over = (n, add) => money.item_over(n, add, ITEM_MAX, ITEM_HEADROOM);
// FeatureError('item_limit') saying who has how many, how many the edit adds and the most it may leave.
export const item_limit = (who, n, add) => new fl.FeatureError('item_limit', money.item_detail(who, n, add, ITEM_MAX, ITEM_HEADROOM));

// ---------------------------------------------------------------- small helpers (Python semantics)
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const hex8 = (h) => u32(h).toString(16).padStart(8, '0');
const HEX8U = (h) => `0x${u32(h).toString(16).toUpperCase().padStart(8, '0')}`;
const seqEq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const jsonEq = guns._jsonEq;
const bisectLeft = (arr, x) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < x) lo = m + 1; else hi = m; } return lo; };
const lower = (a, b) => { const x = a.toLowerCase(), y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; };
const bump = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
// one of a values table's lists or columns, whether a Map or a plain object
const vget = (m, k) => (m == null ? undefined : m instanceof Map ? m.get(k) : m[k]);
const vkeys = (m) => (m == null ? [] : m instanceof Map ? [...m.keys()] : Object.keys(m));
const vlen = (m) => vkeys(m).length;
// the top of the inventory section without the inventories, for the before/after check
const rest = (top) => Object.fromEntries(Object.entries(top).filter(([k]) => k !== K_INVS));
const whoAt = (i) => Object.keys(NTH).find((w) => NTH[w] === i) ?? null;
const byNthDesc = (a, b) => NTH[b] - NTH[a];
const byNth = (a, b) => NTH[a] - NTH[b];
const reLayout = (e, code = 'items_layout') => (e instanceof fl.FeatureError && e.code === 'guns_layout' ? new fl.FeatureError(code) : e);

// ---------------------------------------------------------------- the catalogue
const CAT = data('itemcatalog');
export const ITEMS = new Map(CAT.ITEMS.map((e) => [parseInt(e.id, 16), e]));
export const GUNS = new Map(Object.entries(CAT.GUNS).map(([w, g]) => [parseInt(w, 16), g]));
export const PART_KINDS = ['attachment', 'camo', 'finish'];
export const PHONE_KINDS = ['phone_case', 'phone_tint', 'phone_wallpaper', 'phone_ringtone'];
// the order entries are worked through: a gun before its kits, a base kit before the parts that go under it
export const ORDER = { weapon: 0, weapon_kit: 1, attachment: 2, camo: 2, finish: 2 };
export const GEAR_KINDS = ['weapon', 'weapon_kit', ...PART_KINDS];

// an id from the catalogue (hex text) or a number
export const _h = (x) => (typeof x === 'string' ? parseInt(x, 16) : x);

// An item or gun id: 8 hex digits, with or without 0x -> Number, or bad_request.
export function _hex(x) {
  if (typeof x !== 'string') throw new fl.FeatureError('bad_request');
  const s = x.slice(0, 2).toLowerCase() === '0x' ? x.slice(2) : x;
  if (s.length !== 8 || !/^[0-9a-fA-F]{8}$/.test(s)) throw new fl.FeatureError('bad_request');
  return parseInt(s, 16);
}

// The catalogue's items as the page shows them: gear with no game text ('t') gets the game's own name (display only);
// 'wb' and 'wm' say who else wears a garment (npcgarments, display only).
let _SHOWN = null;
export function SHOWN_ITEMS_() {
  if (_SHOWN) return _SHOWN;
  const npc = data('npcgarments');
  _SHOWN = CAT.ITEMS.map((e) => (GEAR_KINDS.includes(e.k) && !e.t && gamenames.text(e.id) ? { ...e, t: gamenames.text(e.id) } : e))
    .map((e) => (has(npc.WORN_BY, e.id) || has(npc.SAME_MODEL, e.id)
      ? { ...e, ...(has(npc.WORN_BY, e.id) ? { wb: npc.WORN_BY[e.id] } : {}), ...(has(npc.SAME_MODEL, e.id) ? { wm: npc.SAME_MODEL[e.id] } : {}) }
      : e));
  return _SHOWN;
}

let _FAMILIES_PAGE = null;
export const FAMILIES_PAGE_ = () => (_FAMILIES_PAGE ??= garmentfamilies().for_page());

// Pieces of other characters' clothes the Outfit editor offers to try on, for the page only (see items.py TRY_ON):
// id -> who may try it, the picker's category and extra search words. None is a catalogue item.
let _TRY_ON = null;
export function TRY_ON_() {
  if (_TRY_ON) return _TRY_ON;
  _TRY_ON = {
    c98f25b5: { who: 'jason', cat: 'full',
      words: ['bondage', 'gimp', 'latex', 'bodysuit', 'body suit', 'full body', 'mask suit', 'mask', 'catsuit', 'one-piece', 'costume', 'black'] },
  };
  Object.assign(_TRY_ON, tryonpieces().try_on());
  return _TRY_ON;
}

// COSTUME PIECES: the garments of the families that are no wardrobe item of the catalogue, with the game outfits they
// come with ('in') and the item database's reason it isn't offered ('db'). Display only.
export function _only_in() {
  const NOT_OFFERED = data('gamewardrobeitems').NOT_OFFERED;
  const where = {};
  for (const o of data('outfitdata').OUTFITS) {
    const n = o.mission || o.name;
    for (const [g] of o.kits) {
      const l = (where[g] ??= []);
      if (n && !l.includes(n)) l.push(n);
    }
  }
  const out = {};
  const tryOn = TRY_ON_();
  for (const f of Object.values(garmentfamilies().FAMILIES)) {
    for (const h of f[6]) {
      if (ITEMS.has(parseInt(h, 16)) || has(tryOn, h)) continue;
      const nd = has(NOT_OFFERED, h) ? NOT_OFFERED[h] : null;
      out[h] = { in: [...(where[h] || [])].sort().slice(0, 4), db: nd ? nd[3] : null };
    }
  }
  return out;
}
let _ONLY_IN = null;
export const ONLY_IN_ = () => (_ONLY_IN ??= _only_in());

// The catalogue as the page uses it (GET /api/items/catalog).
export function catalog() {
  return { tags: CAT.TAGS, types: CAT.TYPES, guns: CAT.GUNS, items: SHOWN_ITEMS_(), labels: garmentnames.LABELS,
    families: FAMILIES_PAGE_(), itemLimit: ITEM_LIMIT, itemMax: ITEM_MAX, itemSeen: money.ITEM_SEEN, itemHeadroom: ITEM_HEADROOM,
    tryOn: TRY_ON_(), onlyIn: ONLY_IN_() };
}

// Every garment the catalogue has for this character (wardrobe list 4), in catalogue order; story=false leaves out the
// 'story' garments, watches=false the luxury watches; the untested item database rows ('itemdb') are never in it.
export function clothing_ids(who, story = true, watches = true) {
  const code = WHO_CODE[who];
  return CAT.ITEMS.filter((e) => e.l === 4 && e.c.includes(code) && (story || !e.tg.includes('story'))
    && (watches || !e.tg.includes('watch')) && !e.tg.includes('itemdb')).map((e) => e.id);
}

// The apply choice that gives one character (or both, who null) every catalogue garment.
export function clothing_choice(who = null, story = true, watches = true) {
  return { add: CHARACTERS.filter(([w]) => who === null || who === w).flatMap(([w]) => clothing_ids(w, story, watches).map((i) => ({ owner: w, item: i }))) };
}

const _readErr = (e) => e instanceof fl.FeatureError || e instanceof money.SaveError || e instanceof ValueError
  || e instanceof TypeError || e instanceof RangeError || e instanceof SyntaxError;

// What each character has of its catalogue garments: {who: {total, owned, missing}} or {who: {problem}}. Read only.
export function clothing_status(b) {
  let invs;
  try {
    [, invs] = guns._inventories(new fl.Save(b).text(money.SEC_INV));
  } catch (e) {
    if (!_readErr(e)) throw e;
    return Object.fromEntries(CHARACTERS.map(([w]) => [w, { problem: 'items_layout' }]));
  }
  const out = {};
  for (const [who, , nth] of CHARACTERS) {
    let have;
    try {
      have = new _State(invs[nth], who).have;
    } catch (e) {
      if (!_readErr(e)) throw e;
      out[who] = { problem: 'items_layout' };
      continue;
    }
    const ids = clothing_ids(who);
    const owned = ids.filter((i) => have.has(parseInt(i, 16))).length;
    out[who] = { total: ids.length, owned, missing: ids.length - owned };
  }
  return out;
}

// ---------------------------------------------------------------- one character's inventory
// the values of a column: a bare list, or a typed array's $data
export const _column = (x) => (Array.isArray(x) ? x : (x || {}).$data || []);

// What one character has, read from its inventory after guns._view's checks.
export class _State {
  constructor(inv, who) {
    this.who = who;
    try {
      this.view = guns._view(inv, who);                   // inventory_damaged, or guns_layout: here items_layout
    } catch (e) {
      throw reLayout(e);
    }
    const wl = inv[K_WARDROBE];
    if (!isObj(wl) || !seqEq(Object.keys(wl), WARDROBE_COLUMNS)) throw new fl.FeatureError('items_layout');
    for (const k of WARDROBE_COLUMNS) {
      try { guns._column(wl[k], k === F); } catch (e) { throw reLayout(e); }   // the columns' types, as guns._view checks the others
    }
    this.eq = new Map();                                   // GUID -> EquippedFlags
    for (const L of LISTS) {
      const cols = inv[L], gs = _column(cols[G]), es = _column(cols[F]);
      for (let i = 0; i < Math.min(gs.length, es.length); i++) this.eq.set(big(gs[i]), es[i]);
    }
    const rows = this.view.rows;
    this.kids = new Map();
    for (const r of rows) {
      if (r.parent_guid !== r.guid) {
        const l = this.kids.get(r.parent_guid);
        if (l) l.push(r); else this.kids.set(r.parent_guid, [r]);
      }
    }
    this.have = new Set(rows.map((r) => r.item));
    const root = this.view.root;
    const container = (item, slot) => {
      const cs = (this.kids.get(root) || []).filter((r) => r.list === 1 && r.item === item && r.slot === slot);
      return cs.length === 1 ? cs[0].guid : null;
    };
    this.wardrobe = container(WARDROBE, WARDROBE_SLOT);
    this.phone = container(PHONE, PHONE_SLOT);
    this.ammo = this.view.ammo;
    this.guns = new Map();                                 // weapon -> {row, kits, base, parts, fitted, kitInUse}
    const byWeapon = new Map();
    for (const r of rows) {
      if (r.list === 3) {
        const l = byWeapon.get(r.item);
        if (l) l.push(r); else byWeapon.set(r.item, [r]);
      }
    }
    const kidsOf = (g) => this.kids.get(g) || [];
    for (const [w, rs] of byWeapon) {
      rs.sort((a, b) => (Number(a.slot !== OWNED && a.slot !== UNOWNED) - Number(b.slot !== OWNED && b.slot !== UNOWNED)) || a.pos - b.pos);
      const g = GUNS.get(w);
      const want = g && g.kit ? _h(g.kit) : null;
      let best = null;
      for (const r of rs) {
        const ks = kidsOf(r.guid).filter((k) => k.list === 1);
        const base = ks.find((k) => k.item === want) || ks.find((k) => kidsOf(k.guid).length) || null;
        if (best === null || (base !== null && best[2] === null)) best = [r, ks, base];
        if (base !== null) break;
      }
      const [r, ks, base] = best;
      this.guns.set(w, {
        row: ['old', r.guid], kits: new Set(ks.map((k) => k.item)),
        base: base ? ['old', base.guid] : null,
        parts: base ? new Set(kidsOf(base.guid).map((c) => c.item)) : new Set(),
        fitted: base ? new Set(kidsOf(base.guid).filter((c) => this.eq.get(c.guid) === true).map((c) => c.slot)) : new Set(),
        kitInUse: ks.some((k) => this.eq.get(k.guid) === true),
      });
    }
  }
}

// ---------------------------------------------------------------- the choice
// An item (and the gun it was for) as a refusal's detail names it: its name where the catalogue has one, and its hash.
export function _what(item, gun = null) {
  const c = ITEMS.get(item) || {};
  const name = c.t || c.n;
  let out = name ? `'${name}' (${HEX8U(item)})` : HEX8U(item);
  if (gun !== null && gun !== undefined) {
    const g = ITEMS.get(gun) || {};
    out += ` for the gun ${g.t ? `'${g.t}' (${HEX8U(gun)})` : HEX8U(gun)}`;
  }
  return out;
}

// [[who, item, gun or null]] from {add: [{owner, item, gun}]}, each once, in the order given.
export function _choice(choice) {
  if (!isObj(choice) || Object.keys(choice).some((k) => k !== 'add') || (has(choice, 'add') && !Array.isArray(choice.add))) {
    throw new fl.FeatureError('bad_request');
  }
  const out = [], seen = new Set();
  for (const e of choice.add || []) {
    if (!isObj(e) || Object.keys(e).some((k) => k !== 'owner' && k !== 'item' && k !== 'gun') || !has(NTH, e.owner ?? '')) {
      throw new fl.FeatureError('bad_request');
    }
    const who = e.owner, item = _hex(e.item);
    let gun = e.gun != null ? _hex(e.gun) : null;
    const c = ITEMS.get(item);
    if (c === undefined) throw new fl.FeatureError('not_offered', `Item ${_what(item)} is not in the catalogue`);
    if (!c.c.includes(WHO_CODE[who])) throw new fl.FeatureError('not_offered', `Item ${_what(item)} can't be given to ${NAME[who]}`);
    if (PART_KINDS.includes(c.k) || c.k === 'weapon_kit') {
      if (gun === null && c.k === 'weapon_kit' && (c.g || []).length === 1) gun = _h(c.g[0]);
      if (gun === null) throw new fl.FeatureError('bad_request');
      if (!(c.g || []).includes(hex8(gun))) throw new fl.FeatureError('not_offered', `Item ${_what(item, gun)} doesn't fit that gun`);
    } else if (gun !== null) throw new fl.FeatureError('bad_request');
    const k = `${who}|${item}|${gun}`;
    if (!seen.has(k)) { seen.add(k); out.push([who, item, gun]); }
  }
  return out;
}

// ---------------------------------------------------------------- planning
// The rows one character gets, in the order they are written; a parent is ['old', guid] or ['new', row index].
export class _Plan {
  constructor(who, state) {
    this.who = who;
    this.st = state;
    this.rows = [];
    this.history = [];
    this.compendium = [];
    this.new_guns = new Map();
    this.new_items = new Set();
    this.done = {};                                        // kind -> entries added
    this.skipped = {};                                     // why -> entries skipped
    this.left_out = [];                                    // [part, gun]: no standard kit to fit it on, not written
  }

  add(li, item, slot, parent, qty = 1, eq = false, extra = null) {
    this.rows.push({ list: li, item, slot, parent, qty, eq, extra: extra || {} });
    return ['new', this.rows.length - 1];
  }

  gun(w) { return this.new_guns.get(w) || this.st.guns.get(w); }

  weapon(w) {
    const st = this.st, g = GUNS.get(w);
    if (g === undefined) throw new fl.FeatureError('not_offered', `Weapon ${_what(w)} has no recipe to add it from`);
    if (st.guns.has(w) || this.new_guns.has(w)) return 'has';
    const thrown = Boolean(g.u);
    if (thrown && g.ammo && st.ammo.has(_h(g.ammo[0]))) return 'has';    // its ammo without the weapon: left alone, as guns does
    const inv_id = INVENTORY_ID[this.who];
    const row = this.add(3, w, thrown ? UNOWNED : OWNED, ['old', st.view.container], 1, false, {
      [guns.DAMAGE]: 0, [guns.ATTACH]: M32, [guns.X73]: 0, [guns.LOCATIONS]: thrown ? inv_id : 0,
      [guns.SOURCES]: thrown ? 0 : inv_id, [guns.FAVOURITE]: true, [guns.X08]: true, [guns.X59]: false });
    const info = { row, kits: new Set(), base: null, parts: new Set(), fitted: new Set(), kitInUse: false };
    if (g.kit) {
      const kit = _h(g.kit);
      info.base = this.add(1, kit, _h(g.ks), row, 1, Boolean(g.keq));
      info.kits.add(kit);
      info.kitInUse = Boolean(g.keq);
      for (const [part, slot] of g.p) {
        this.add(1, _h(part), _h(slot), info.base, 1, true);
        info.parts.add(_h(part));
        info.fitted.add(_h(slot));
      }
    }
    if (thrown && g.ammo) this.add(1, _h(g.ammo[0]), AMMO_SLOT, ['old', st.view.root], parseInt(g.ammo[1], 10));
    this.new_guns.set(w, info);
    if (!thrown && !st.view.history.includes(w)) this.history.push(w);
    this.compendium.push(w);
    return 'add';
  }

  kit(k, w) {
    const c = ITEMS.get(k), info = this.gun(w);
    if (info === undefined) throw new fl.FeatureError('gun_not_owned');
    if (info.kits.has(k) || (c.b && info.base !== null)) return 'has';
    const slot = _h((c.gs || {})[hex8(w)] || c.s);
    if (c.b) {                                             // the gun's base kit, with its factory parts
      const eq = !info.kitInUse;
      info.base = this.add(1, k, slot, info.row, 1, eq);
      info.kitInUse = info.kitInUse || eq;
      for (const [part, pslot] of (GUNS.get(w) || {}).p || []) {
        this.add(1, _h(part), _h(pslot), info.base, 1, true);
        info.parts.add(_h(part));
        info.fitted.add(_h(pslot));
      }
    } else {                                               // an edition: owned, not in use
      this.add(1, k, slot, info.row);
      this.compendium.push(k);
    }
    info.kits.add(k);
    return 'add';
  }

  part(x, w) {
    const c = ITEMS.get(x), info = this.gun(w);
    if (info === undefined) throw new fl.FeatureError('gun_not_owned');
    if (info.base === null) {                              // left out, not refused (NO STANDARD KIT)
      this.left_out.push([x, w]);
      return 'no_base_kit';
    }
    if (info.parts.has(x)) return 'has';
    const slot = _h((c.gs || {})[hex8(w)] || c.s);
    const fit = !info.fitted.has(slot);                    // ONE FITTED PER SLOT
    this.add(1, x, slot, info.base, 1, fit);
    info.parts.add(x);
    if (fit) info.fitted.add(slot);
    return 'add';
  }

  wear(x) {
    const c = ITEMS.get(x), st = this.st;
    if (st.have.has(x) || this.new_items.has(x)) return 'has';
    const parent = PHONE_KINDS.includes(c.k) ? st.phone : st.wardrobe;
    if (parent === null) throw new fl.FeatureError('items_layout');
    this.add(c.l, x, _h(c.s), ['old', parent], 1, false, c.l === 4 ? { [K_WEAR]: 0 } : null);
    this.new_items.add(x);
    return 'add';
  }

  entry(item, gun) {
    const k = ITEMS.get(item).k;
    if (k === 'weapon') return this.weapon(item);
    if (k === 'weapon_kit') return this.kit(item, gun);
    if (PART_KINDS.includes(k)) return this.part(item, gun);
    return this.wear(item);
  }
}

// [Map(who -> _Plan), per entry what happens to it: 'add', 'has' or a refusal code (thrown when strict)].
export function _plans(t, entries, strict = true) {
  const [, invs] = guns._inventories(t);
  const order = entries.map((_, i) => i).sort((a, b) => ((ORDER[ITEMS.get(entries[a][1]).k] ?? 3) - (ORDER[ITEMS.get(entries[b][1]).k] ?? 3)) || a - b);
  const plans = new Map(), results = [];
  for (const i of order) {
    const [who, item, gun] = entries[i];
    if (!plans.has(who)) plans.set(who, new _Plan(who, new _State(invs[NTH[who]], who)));
    const p = plans.get(who);
    let r;
    try {
      r = p.entry(item, gun);
    } catch (e) {
      if (strict || !(e instanceof fl.FeatureError)) throw e;
      r = e.code;
    }
    results[i] = r;
    if (r === 'add') bump(p.done, ITEMS.get(item).k);
    else bump(p.skipped, r);
  }
  return [plans, results];
}

// What applying choice to save b would do with each entry ('add', 'has' or a refusal code), nothing written.
export function classify(b, choice) {
  const entries = _choice(choice);
  return [entries, _plans(new fl.Save(b).text(SEC), entries, false)[1]];
}

// ---------------------------------------------------------------- writing
// [high 32 bits of the console's GUIDs, every GUID in use (unsigned, BigInt), the highest low part of that console's
// GUIDs] (all BigInt).
export function _console(invs) {
  let root = null;
  for (const inv of invs.slice(0, 2)) {                    // sp_player, its own parent: the same row in both inventories
    const parents = _column(inv[money.K_PARENTS]);
    for (const L of LISTS) {
      const cols = inv[L] || {};
      const gs = _column(cols[G]), ps = _column(cols[P]);
      for (let i = 0; i < Math.min(gs.length, ps.length); i++) {
        const p = ps[i];
        if (p >= 0 && p < parents.length && big(parents[p]) === big(gs[i])) { root = big(gs[i]); break; }
      }
      if (root !== null) break;
    }
    if (root !== null) break;
  }
  if (root === null) throw new fl.FeatureError('items_layout');
  const high = (root & U64) >> 32n;
  const used = new Set();
  let low = 0n;
  for (const inv of invs) {
    for (const L of LISTS) for (const g of _column((inv[L] || {})[G])) used.add(big(g) & U64);
    for (const g of _column(inv[money.K_PARENTS])) used.add(big(g) & U64);
  }
  for (const u of used) if (u >> 32n === high && (u & 0xffffffffn) > low) low = u & 0xffffffffn;
  return [high, used, low];
}

export const _signed = (u) => (big(u) >= 1n << 63n ? big(u) - (1n << 64n) : big(u));
export const _token = (v) => (v === true ? 'true' : v === false ? 'false' : String(v));

// a function giving the next GUID of the console after low, skipping any in use (guid_overflow past 32 bits)
function _guidMaker(high, used, low) {
  let at = big(low);
  return () => {
    for (;;) {
      at += 1n;
      if (at > 0xffffffffn) throw new fl.FeatureError('guid_overflow');
      const u = (big(high) << 32n) | at;
      if (!used.has(u)) { used.add(u); return _signed(u); }
    }
  };
}

// Append tokens to the column whose value starts at vs: a typed array object, or a bare true/false list.
export function _append_column(t, vs, tokens) {
  if (!tokens.length) return t;
  if (t[vs] === '[') {
    const ve = fl.value_end(t, vs);
    return t.slice(0, ve - 1) + (ve - vs > 2 ? ',' : '') + tokens.join(',') + t.slice(ve - 1);
  }
  return fl.typed_append(t, vs, tokens);
}

// Put weapons into OwnedWeaponsHistory (the list at vs) in their sorted places; the old entries stay byte for byte.
export function _insert_history(t, vs, add) {
  for (const h of [...add].sort((a, b) => a - b)) {
    const els = fl.elements(t, vs);
    const tok = `{"$data":"0x${hex8(h)}"}`;
    const at = els.find(([a, z]) => parseInt(JSON.parse(t.slice(a, z)).$data, 16) > h);
    if (at === undefined) {
      const ve = fl.value_end(t, vs);
      t = t.slice(0, ve - 1) + (els.length ? ',' : '') + tok + t.slice(ve - 1);
    } else t = t.slice(0, at[0]) + tok + ',' + t.slice(at[0]);
  }
  return t;
}

// GUIDs, ParentGuids indices, Items entries and every column's new values for one character's plan.
// -> [values Map(list -> Map(column -> values)), new ParentGuids, new Items entries, guids]
export function _layout(plan, inv, next_guid) {
  const parents = _column(inv[money.K_PARENTS]);
  const index = new Map(parents.map((g, i) => [big(g), i]));
  const counts = {};
  LISTS.forEach((L, i) => { counts[i + 1] = _column(inv[L][G]).length; });
  const new_parents = [], new_items = [], guids = plan.rows.map(() => next_guid());
  const values = new Map();
  plan.rows.forEach((r, n) => {
    const [kind, ref] = r.parent;
    const pg = big(kind === 'old' ? ref : guids[ref]);
    if (!index.has(pg)) {
      index.set(pg, parents.length + new_parents.length);
      new_parents.push(pg);
    }
    const li = r.list;
    if (!values.has(li)) values.set(li, new Map());
    const cols = values.get(li);
    const put = (k, v) => { if (!cols.has(k)) cols.set(k, []); cols.get(k).push(v); };
    put(G, guids[n]); put(P, index.get(pg)); put(I, r.item); put(S, r.slot); put(Q, r.qty); put(F, r.eq);
    for (const [k, v] of Object.entries(r.extra)) put(k, v);
    new_items.push(counts[li] * 16 + li);
    counts[li] += 1;
  });
  return [values, new_parents, new_items, guids];
}

// Append the new values to the nth inventory's text, from its last member to its first so every span found stays put.
export function _edit(t, nth, inv, values, new_parents, new_items, history) {
  const [s] = fl.walk(t, fl.CODE, fl.key(SEC), K_INVS);
  const [a] = fl.elements(t, s)[nth];
  const mem = fl.members(t, a);
  if (!seqEq(mem.map((m) => m[0]), Object.keys(inv))) throw new fl.FeatureError('items_layout');
  for (const [k, vs] of [...mem].reverse()) {
    if (k === K_HISTORY && history && history.length) t = _insert_history(t, vs, history);
    else if (k === money.K_PARENTS && new_parents.length) t = fl.typed_append(t, vs, new_parents.map(String));
    else if (k === money.K_ITEMS && new_items.length) t = fl.typed_append(t, vs, new_items.map(String));
    else if (LISTS.includes(k) && vlen(vget(values, LISTS.indexOf(k) + 1))) {
      const cols = vget(values, LISTS.indexOf(k) + 1);
      const cm = fl.members(t, vs);
      const ks = new Set(cm.map((c) => c[0])), want = vkeys(cols);
      if (ks.size !== want.length || !want.every((c) => ks.has(c))) throw new fl.FeatureError('items_layout');
      for (const [ck, cvs] of [...cm].reverse()) t = _append_column(t, cvs, vget(cols, ck).map(_token));
    }
  }
  return t;
}

// The new inventory is the old one plus exactly the planned rows, Items entries, ParentGuids and history entries.
export function _verify(old_inv, new_inv, who, values, new_parents, new_items, history, plan) {
  const fail = () => new fl.FeatureError('verify_failed');
  guns._view(new_inv, who);                                // every rule the game keeps still holds
  if (!seqEq(Object.keys(new_inv), Object.keys(old_inv))) throw fail();
  const special = new Set([...LISTS, money.K_ITEMS, money.K_PARENTS, K_HISTORY]);
  for (const k of Object.keys(new_inv)) if (!special.has(k) && !jsonEq(new_inv[k], old_inv[k])) throw fail();
  LISTS.forEach((L, i) => {
    const o = old_inv[L], n = new_inv[L];
    if (!seqEq(Object.keys(o), Object.keys(n))) throw fail();
    const want = vget(values, i + 1);
    for (const [k, v] of Object.entries(o)) {
      const ov = _column(v), nv = _column(n[k]);
      if (isObj(v) && (!isObj(n[k]) || v.$content !== n[k].$content)) throw fail();
      if (!jsonEq(nv.slice(0, ov.length), ov) || !jsonEq(nv.slice(ov.length), vget(want, k) || [])) throw fail();
    }
  });
  for (const [k, add] of [[money.K_ITEMS, new_items], [money.K_PARENTS, new_parents]]) {
    if (!jsonEq(_column(new_inv[k]), [..._column(old_inv[k]), ...add])) throw fail();
  }
  const oh = old_inv[K_HISTORY].map((x) => parseInt(x.$data, 16));
  const nh = new_inv[K_HISTORY].map((x) => parseInt(x.$data, 16));
  const hist = history || [];
  if (!seqEq(nh, [...new Set([...oh, ...hist])].sort((a, b) => a - b)) || nh.length !== oh.length + hist.length) throw fail();
  // nothing equipped twice: each new equipped row is the only equipped row in its slot under its parent
  const eq = new Map();
  const pg = _column(new_inv[money.K_PARENTS]);
  const newGuids = new Set();
  const keyOf = (p, s) => `${big(pg[p])}|${u32(s)}`;
  LISTS.forEach((L, i) => {
    const cols = new_inv[L];
    const [gs, ps, ss, fs] = [G, P, S, F].map((k) => _column(cols[k]));
    const n = (vget(vget(values, i + 1), G) || []).length;
    for (const g of gs.slice(gs.length - n)) if (n) newGuids.add(big(g));
    for (let j = 0; j < Math.min(gs.length, ps.length, ss.length, fs.length); j++) {
      if (fs[j] === true) eq.set(keyOf(ps[j], ss[j]), (eq.get(keyOf(ps[j], ss[j])) || 0) + 1);
    }
  });
  for (const L of LISTS) {
    const cols = new_inv[L];
    const [gs, ps, ss, fs] = [G, P, S, F].map((k) => _column(cols[k]));
    for (let j = 0; j < Math.min(gs.length, ps.length, ss.length, fs.length); j++) {
      if (newGuids.has(big(gs[j])) && fs[j] === true && eq.get(keyOf(ps[j], ss[j])) !== 1) throw fail();
    }
  }
}

// choice: {add: [{owner: 'lucia' | 'jason', item: '<8 hex>', gun: '<8 hex>'}]} ('gun' for parts, camos, finishes and
// kits that fit several guns) -> [new Buffer, log]. What a character has already is skipped.
export function apply(b, choice) {
  const entries = _choice(choice);
  if (!entries.length) return [b, []];
  const s = new fl.Save(b);
  const t = s.text(SEC);
  const [top, invs] = guns._inventories(t);
  let [plans] = _plans(t, entries);
  const left_log = _left_out_log(plans);                   // parts with no standard kit to go under: noted, not written
  plans = new Map([...plans].filter(([, p]) => p.rows.length));
  if (!plans.size) return [b, left_log];
  const [high, used, low] = _console(invs);
  const next_guid = _guidMaker(high, used, low);
  const laid = new Map();
  for (const who of [...plans.keys()].sort(byNth)) {       // Lucia's GUIDs first, then Jason's
    const p = plans.get(who), nth = NTH[who];
    const n_items = _column(invs[nth][money.K_ITEMS]).length;
    if (item_over(n_items, p.rows.length)) throw item_limit(who, n_items, p.rows.length);
    laid.set(who, _layout(p, invs[nth], next_guid));
  }
  let t2 = t;
  for (const who of [...plans.keys()].sort(byNthDesc)) {   // Jason's inventory comes later in the text: it goes first
    const [values, new_parents, new_items] = laid.get(who);
    t2 = _edit(t2, NTH[who], invs[NTH[who]], values, new_parents, new_items, plans.get(who).history);
  }
  const [top2, invs2] = guns._inventories(t2);
  if (invs2.length !== invs.length || !jsonEq(rest(top2), rest(top))) throw new fl.FeatureError('verify_failed');
  let log = [];
  for (let i = 0; i < invs.length; i++) {
    const a = invs[i], z = invs2[i], who = whoAt(i);
    if (!plans.has(who)) {
      if (!jsonEq(a, z)) throw new fl.FeatureError('verify_failed');
      continue;
    }
    const [values, new_parents, new_items] = laid.get(who);
    const p = plans.get(who);
    _verify(a, z, who, values, new_parents, new_items, p.history, p);
    const n_old = _column(a[money.K_ITEMS]).length;
    log.push({ what: 'items', label: `Items added (${NAME[who]})`, from: '', to: Object.values(p.done).reduce((x, y) => x + y, 0),
      character: who, added: { ...p.done }, skipped: { ...p.skipped }, rows: p.rows.length, items: [n_old, n_old + p.rows.length],
      history: p.history.length });
  }
  s.set_text(SEC, t2);
  let out = s.build();
  // the compendium: weapons and edition kits the character now owns are discovered, as in every game save
  const C = compendium();
  const found = new Set((C._lists(new fl.Save(out).text(C.SEC)).get(C.T_WEAPONS, []) || []).map((x) => x[0]));
  const known = new Set((C.CANDIDATES[C.T_WEAPONS] || []).map((c) => c.hash));
  const missing = [];
  for (const p of plans.values()) for (const h of p.compendium) if (!found.has(h) && known.has(h) && !missing.includes(h)) missing.push(h);
  if (missing.length) {
    let clog;
    [out, clog] = C.apply(out, { groups: ['weapons'], ids: missing.map(hex8), unverified_ok: true });
    if (!clog.some((x) => x.what === 'compendium' && x.added === missing.length)) throw new fl.FeatureError('verify_failed');
    log.push(...clog.map((x) => (x.what === 'compendium' ? { ...x, what: 'completion', step: x.what ?? null } : x)));
    let klog;
    [out, klog] = checklist().apply(out, { overall: 'recompute' });
    log.push(...klog.map((x) => ({ ...x, what: 'completion', step: x.what ?? null, label: '100% completion' })));
  }
  // the unlock lists: every weapon variant the characters own at 15, and every owned garment listed at 0 at 15
  let ulog;
  [out, ulog] = weaponunlocks().after_edit(out);
  log.push(...ulog);
  log[0].bytes = out.length - b.length;
  log = [...log, ...left_log];
  return [out, log];
}

// ---------------------------------------------------------------- pocket rows (collectible cards)
export const POCKET = J('slotid_pocket');

// The ids among wanted that any inventory of the save holds, in any list or slot: a lenient scan of the item column only.
export function held_items(b, wanted) {
  const t = new fl.Save(b).text(SEC);
  const [, invs] = guns._inventories(t);
  const want = new Set([...wanted].map(u32));
  const out = new Set();
  for (const inv of invs) {
    for (const L of LISTS) {
      const col = isObj(inv) ? (inv[L] || {})[I] : undefined;
      if (col == null) continue;
      for (const x of _column(col)) if (want.has(u32(x))) out.add(u32(x));
    }
  }
  return out;
}

// New main-list rows under a character's own row at slotid_pocket, one per item, holding qty, not equipped.
export class _PocketRows {
  constructor(view, ids, qty) {
    this.rows = ids.map((h) => ({ list: 1, item: h, slot: POCKET, parent: ['old', view.root], qty, eq: false, extra: {} }));
  }
}

// One pocket row per item in ids for who, as the game writes a picked-up collectible card -> [new Buffer, rows added].
export function add_pocket_rows(b, who, ids, qty = 1) {
  if (!has(NTH, who ?? '')) throw new fl.FeatureError('bad_request');
  ids = [...new Set([...ids].map(u32))];
  if (!ids.length) return [b, 0];
  const s = new fl.Save(b);
  const t = s.text(SEC);
  const [top, invs] = guns._inventories(t);
  const nth = NTH[who];
  let view;
  try { view = guns._view(invs[nth], who); } catch (e) { throw reLayout(e); }
  if (item_over(view.items.length, ids.length)) throw item_limit(who, view.items.length, ids.length);
  const [high, used, low] = _console(invs);
  const [values, new_parents, new_items] = _layout(new _PocketRows(view, ids, qty), invs[nth], _guidMaker(high, used, low));
  const t2 = _edit(t, nth, invs[nth], values, new_parents, new_items, []);
  const [top2, invs2] = guns._inventories(t2);
  if (invs2.length !== invs.length || !jsonEq(rest(top2), rest(top))) throw new fl.FeatureError('verify_failed');
  for (let i = 0; i < invs.length; i++) {
    if (i === nth) _verify(invs[i], invs2[i], who, values, new_parents, new_items, [], null);
    else if (!jsonEq(invs[i], invs2[i])) throw new fl.FeatureError('verify_failed');
  }
  s.set_text(SEC, t2);
  return [s.build(), ids.length];
}

const _items_of = (inv) => LISTS.flatMap((L) => _column((isObj(inv) ? inv[L] || {} : {})[I]));

// [[row, ok]] of the rows of one inventory holding an item in ids; ok when the row is the shape a pickup writes.
export function _pocket_scan(inv, who, ids) {
  if (!_items_of(inv).some((x) => ids.has(u32(x)))) return [];
  let v;
  try { v = guns._view(inv, who); } catch (e) { throw reLayout(e); }
  const qty = _column(inv[LISTS[0]][Q]);
  const parents = new Set(v.rows.filter((r) => r.parent_guid !== r.guid).map((r) => r.parent_guid));
  return v.rows.filter((r) => ids.has(r.item)).map((r) => [r, r.list === 1 && r.slot === POCKET && r.parent_guid === v.root
    && !parents.has(r.guid) && r.pos < qty.length && Number(qty[r.pos]) === 1]);
}

// Map(item -> [[who, ok]]) for every row holding an item in ids, read only.
export function pocket_rows(b, ids) {
  ids = new Set([...ids].map(u32));
  const [, invs] = guns._inventories(new fl.Save(b).text(SEC));
  const out = new Map();
  for (const [who, , nth] of CHARACTERS) {
    const inv = nth < invs.length ? invs[nth] : {};
    let rows;
    try {
      rows = _pocket_scan(inv, who, ids).map(([r, ok]) => [r.item, ok]);
    } catch (e) {
      if (!(e instanceof fl.FeatureError)) throw e;
      rows = _items_of(inv).filter((x) => ids.has(u32(x))).map((x) => [u32(x), false]);
    }
    for (const [item, ok] of rows) {
      if (!out.has(item)) out.set(item, []);
      out.get(item).push([who, ok]);
    }
  }
  return out;
}

// The reverse of add_pocket_rows: every row of an item in ids, in either character's inventory, comes out when it is
// the shape a pickup writes; any other shape refuses (items_layout). -> [new Buffer, {who: [item ids taken out]}]
export function drop_pocket_rows(b, ids) {
  ids = new Set([...ids].map(u32));
  if (!ids.size) return [b, {}];
  const s = new fl.Save(b);
  const t = s.text(SEC);
  const [top, invs] = guns._inventories(t);
  const plans = {};
  for (const [who, , nth] of CHARACTERS) {
    const rows = _pocket_scan(invs[nth], who, ids);
    if (rows.some(([, ok]) => !ok)) throw new fl.FeatureError('items_layout');
    if (rows.length) plans[who] = [rows.map(([r]) => r.pos).sort((a, c) => a - c), rows.map(([r]) => r.item)];
  }
  if (!Object.keys(plans).length) return [b, {}];
  let t2 = t;
  for (const who of Object.keys(plans).sort(byNthDesc)) t2 = _drop_edit(t2, NTH[who], invs[NTH[who]], { 1: new Set(plans[who][0]) });
  const [top2, invs2] = guns._inventories(t2);
  if (invs2.length !== invs.length || !jsonEq(rest(top2), rest(top))) throw new fl.FeatureError('verify_failed');
  for (let i = 0; i < invs.length; i++) {
    const who = whoAt(i);
    if (who !== null && has(plans, who)) _drop_verify(invs[i], invs2[i], who, { 1: new Set(plans[who][0]) });
    else if (!jsonEq(invs[i], invs2[i])) throw new fl.FeatureError('verify_failed');
  }
  s.set_text(SEC, t2);
  return [s.build(), Object.fromEntries(Object.entries(plans).map(([w, p]) => [w, p[1]]))];
}

export function _gun_name(w) {
  const e = ITEMS.get(w) || {};
  return e.t || gamenames.text(hex8(w)) || e.n || HEX8U(w);
}

// One log line per character whose plan left parts out for want of a standard kit (NO STANDARD KIT).
export function _left_out_log(plans) {
  const out = [];
  for (const who of [...plans.keys()].sort(byNth)) {
    const lo = plans.get(who).left_out;
    if (!lo.length) continue;
    const perGun = new Map();
    for (const [, w] of lo) perGun.set(w, (perGun.get(w) || 0) + 1);
    const names = [...new Set([...perGun.keys()].map(_gun_name))].sort(lower);
    out.push({ what: 'items', label: `Gun parts left out (${NAME[who]}), no standard kit to fit them on: ${names.join(', ')}`,
      from: '', to: lo.length, character: who, step: 'no_base_kit', leftOut: lo.length,
      guns: [...perGun.keys()].sort((a, c) => a - c).map(hex8), parts: lo.map(([x, w]) => ({ item: hex8(x), gun: hex8(w) })) });
  }
  return out;
}

// ---------------------------------------------------------------- removing rows (shop cosmetics, vests, garments, cards)
export const REMOVABLE_KINDS = new Set(['hair', 'makeup', 'nail_polish', 'toenail_polish', 'grillz', 'tattoo']);

// The element tokens of the array value at vs, whether a bare [..] list or a typed-array object.
export function _array_tokens(t, vs) {
  if (t[vs] === '[') {
    const ve = fl.value_end(t, vs);
    const inner = t.slice(vs + 1, ve - 1);
    return inner.trim() ? inner.split(',') : [];
  }
  return fl.typed_values(t, vs)[1];
}

// Replace the elements of the array value at vs with tokens.
export function _rewrite_array(t, vs, tokens) {
  if (t[vs] === '[') {
    const ve = fl.value_end(t, vs);
    return t.slice(0, vs + 1) + tokens.join(',') + t.slice(ve - 1);
  }
  const [span] = fl.typed_values(t, vs);
  if (span === null) return fl.typed_append(t, vs, tokens);
  return t.slice(0, span[0]) + tokens.join(',') + t.slice(span[1]);
}

// drop: {list number: Set of row positions} (an object or a Map)
const dropGet = (drop, li) => (drop instanceof Map ? drop.get(li) : drop[li]);
const dropKeys = (drop) => (drop instanceof Map ? [...drop.keys()] : Object.keys(drop)).map(Number);

// The Items tokens with the dropped rows' entries gone and the rest of each list's indices closed up; entries of a list
// nothing is dropped from keep their exact token.
export function _items_after_drop(tokens, drop) {
  const order = {};
  for (const li of dropKeys(drop)) order[li] = [...dropGet(drop, li)].sort((a, b) => a - b);
  const out = [];
  for (const tok of tokens) {
    const e = parseInt(tok, 10);
    const ln = e & 0xf, idx = Math.floor(e / 16);
    if (has(order, ln)) {
      if (dropGet(drop, ln).has(idx)) continue;
      out.push(String((idx - bisectLeft(order[ln], idx)) * 16 + ln));
    } else out.push(tok);
  }
  return out;
}

export const _items_after_removal = (tokens, del_pos) => _items_after_drop(tokens, { 1: new Set(del_pos) });

// Drop rows from the nth inventory's text (see items.py _drop_edit). parent_drop: ParentGuids indices left with no row
// under them; those entries go and every ParentIndices above them moves down. Every kept token stays byte for byte.
export function _drop_edit(t, nth, inv, drop, parent_drop = []) {
  const [s] = fl.walk(t, fl.CODE, fl.key(SEC), K_INVS);
  const [a] = fl.elements(t, s)[nth];
  const mem = fl.members(t, a);
  if (!seqEq(mem.map((m) => m[0]), Object.keys(inv))) throw new fl.FeatureError('items_layout');
  const pd = [...new Set(parent_drop)].sort((x, y) => x - y);
  const pdSet = new Set(pd);
  const anyDrop = dropKeys(drop).length > 0;
  for (const [k, vs] of [...mem].reverse()) {
    if (k === money.K_ITEMS && anyDrop) t = _rewrite_array(t, vs, _items_after_drop(_array_tokens(t, vs), drop));
    else if (k === money.K_PARENTS && pd.length) t = _rewrite_array(t, vs, _array_tokens(t, vs).filter((_, i) => !pdSet.has(i)));
    else if (LISTS.includes(k)) {
      const dp = dropGet(drop, LISTS.indexOf(k) + 1) || new Set();
      if (!dp.size && !pd.length) continue;
      for (const [ck, cvs] of [...fl.members(t, vs)].reverse()) {
        if (ck !== P && !dp.size) continue;
        const old = _array_tokens(t, cvs);
        if (!old.length) continue;                          // an empty column (a list with no rows): left as written
        let toks = old.filter((_, i) => !dp.has(i));
        if (ck === P && pd.length) {                        // an index above a freed entry moves down; the rest keep their bytes
          toks = toks.map((x) => { const n = bisectLeft(pd, parseInt(x, 10)); return n ? String(parseInt(x, 10) - n) : x; });
        }
        t = _rewrite_array(t, cvs, toks);
      }
    }
  }
  return t;
}

export const _remove_edit = (t, nth, inv, del_pos) => _drop_edit(t, nth, inv, { 1: new Set(del_pos) });

// The parsed inventory _drop_edit must produce, worked out from the parsed old one (independent of the text edit).
export function _expected_after_drop(old_inv, drop, parent_drop = []) {
  const exp = structuredClone(old_inv);
  const pd = [...new Set(parent_drop)].sort((x, y) => x - y);
  LISTS.forEach((L, i) => {
    const dp = dropGet(drop, i + 1) || new Set();
    if (!dp.size && !pd.length) return;
    for (const [ck, v] of Object.entries(exp[L])) {
      if (isObj(v) && !has(v, '$data')) continue;          // an empty column, as the game writes one: nothing to move
      let vals = _column(v).filter((_, j) => !dp.has(j));
      if (ck === P) vals = vals.map((x) => x - bisectLeft(pd, x));
      if (Array.isArray(v)) exp[L][ck] = vals; else v.$data = vals;
    }
  });
  const put = (obj, k, vals) => { if (Array.isArray(obj[k])) obj[k] = vals; else obj[k].$data = vals; };
  put(exp, money.K_ITEMS, _items_after_drop(_column(old_inv[money.K_ITEMS]).map(String), drop).map((x) => parseInt(x, 10)));
  if (pd.length) {
    const pdSet = new Set(pd);
    put(exp, money.K_PARENTS, _column(old_inv[money.K_PARENTS]).filter((_, j) => !pdSet.has(j)));
  }
  return exp;
}

// The new inventory is exactly the old one with the dropped rows (and freed ParentGuids entries) gone, and every rule
// guns._view checks still holds.
export function _drop_verify(old_inv, new_inv, who, drop, parent_drop = []) {
  const exp = _expected_after_drop(old_inv, drop, parent_drop);
  if (!jsonEq(new_inv, exp) || !seqEq(Object.keys(new_inv), Object.keys(exp))) throw new fl.FeatureError('verify_failed');
  for (const L of LISTS) if (!seqEq(Object.keys(new_inv[L]), Object.keys(exp[L]))) throw new fl.FeatureError('verify_failed');
  try {
    guns._view(new_inv, who);
  } catch (e) {
    if (e instanceof fl.FeatureError) throw new fl.FeatureError('verify_failed');
    throw e;
  }
}

export function _remove_verify(old_inv, new_inv, who, del_pos) {
  guns._view(new_inv, who);
  _drop_verify(old_inv, new_inv, who, { 1: new Set(del_pos) });
}

// ---------------------------------------------------------------- removing shop cosmetics
// The slots the game keeps exactly one row at per character (hair style and colour, make-up, nails, grillz; Jason's
// facial hair, its colour and chest hair): any row there under the wardrobe comes out (see items.py SHOP_SLOTS).
export const SHOP_SLOTS = new Map([[0x68146fbf, 'hair'], [0xc428c925, 'hair'], [0xd1845892, 'makeup'], [0x908ce235, 'nail_polish'],
  [0x6d815602, 'toenail_polish'], [0x6c67c3c3, 'grillz'], [0x1eeeb258, 'hair'], [0x104ddb0a, 'hair'], [0xda736954, 'hair']]);
export const SLOT_NAMES = new Map([[0x68146fbf, 'hair style'], [0xc428c925, 'hair colour'], [0xd1845892, 'make-up'], [0x908ce235, 'nail polish'],
  [0x6d815602, 'toenail polish'], [0x6c67c3c3, 'grillz'], [0x1eeeb258, 'facial hair'], [0x104ddb0a, 'facial hair colour'],
  [0xda736954, 'body hair'], [0x1e13e02c, 'tattoos']]);
export const TATTOO_SLOT = 0x1e13e02c;

// The REMOVABLE_KINDS kind of a main-list row the Remove button takes out, else null.
export function _shop_kind(r, v) {
  if (r.list !== 1) return null;
  const e = ITEMS.get(r.item);
  if (e !== undefined) return REMOVABLE_KINDS.has(e.k) ? e.k : null;
  if (!SHOP_SLOTS.has(r.slot)) return null;
  const p = v.by_guid.get(r.parent_guid);
  if (p === undefined || p.list !== 1 || p.item !== WARDROBE) return null;
  return SHOP_SLOTS.get(r.slot);
}

let _TATTOO_LOOKS = [null, null];                          // the last save read and its _tattoo_looks
// {who: {id: {owned, worn, listed}}} of every tattoo each character has or wears (tattoos.read), or {}. Read only.
export function _tattoo_looks(b) {
  if (_TATTOO_LOOKS[0] === b) return _TATTOO_LOOKS[1];
  let out;
  try {
    const tattoos = _req('./tattoos.mjs');
    out = {};
    for (const [who, c] of Object.entries(tattoos.read(b).characters)) {
      if (c.problem) continue;
      out[who] = {};
      for (const part of ['have', 'otherHave']) {
        for (const [h, x] of Object.entries(c[part] || {})) out[who][h] = { owned: x.owned, worn: x.worn, listed: (ITEMS.get(parseInt(h, 16)) || {}).k === 'tattoo' };
      }
    }
  } catch {                                                // the inventory part stands alone
    out = {};
  }
  _TATTOO_LOOKS = [b, out];
  return out;
}

// What each character has of the shop cosmetics remove() can take out: {who: {items, count, byKind, unlisted,
// wornOnly}} or {who: {problem}}. Read only.
export function removable_status(b) {
  const looks = _tattoo_looks(b);
  let invs;
  try {
    [, invs] = guns._inventories(new fl.Save(b).text(SEC));
  } catch (e) {
    if (!_readErr(e)) throw e;
    return Object.fromEntries(CHARACTERS.map(([w]) => [w, { problem: 'items_layout' }]));
  }
  const out = {};
  for (const [who, , nth] of CHARACTERS) {
    let v;
    try {
      v = guns._view(invs[nth], who);
    } catch (e) {
      if (!_readErr(e)) throw e;
      out[who] = { problem: 'items_layout' };
      continue;
    }
    const rows = v.rows.map((r) => [r, _shop_kind(r, v)]).filter(([, k]) => k);
    const ids = [...new Set(rows.map(([r]) => hex8(r.item)))];
    const worn = Object.entries(looks[who] || {}).sort(([a], [c]) => (a < c ? -1 : a > c ? 1 : 0))
      .filter(([h, x]) => x.listed && x.worn && !x.owned && !ids.includes(h)).map(([h]) => h);
    const kinds = {};
    for (const [, k] of rows) bump(kinds, k);
    if (worn.length) bump(kinds, 'tattoo', worn.length);
    out[who] = { items: [...ids, ...worn], count: rows.length + worn.length, byKind: kinds,
      unlisted: rows.filter(([r]) => !ITEMS.has(r.item)).length, wornOnly: worn.length };
  }
  return out;
}

// A shop cosmetic's name for the report (display only), or null.
export function _shop_name(h) {
  const e = ITEMS.get(h) || {};
  const no = data('gamewardrobeitems').NOT_OFFERED[hex8(h)];
  let hair = null;
  try { hair = (data('hairdata').NAMES || {})[hex8(h)] || null; } catch { hair = null; }
  return e.t || gamenames.text(hex8(h)) || hair || (no ? no[0] : null);
}

// Why the barber, salon or tattoo shop may still be stuck: per character the rows at each shop slot and the flags that
// don't look like a game-written save (see items.py salon_report). Read only.
export function salon_report(b) {
  let invs;
  try {
    [, invs] = guns._inventories(new fl.Save(b).text(SEC));
  } catch (e) {
    if (!_readErr(e)) throw e;
    return { problem: 'items_layout', characters: {} };
  }
  const out = {};
  for (const [who, , nth] of CHARACTERS) {
    let v;
    try {
      v = guns._view(invs[nth], who);
    } catch (e) {
      if (!_readErr(e)) throw e;
      out[who] = { problem: 'items_layout' };
      continue;
    }
    const parents = new Set(v.rows.filter((r) => r.parent_guid !== r.guid).map((r) => r.parent_guid));
    const slots = {}, flags = [];
    for (const r of v.rows) {
      if (!SHOP_SLOTS.has(r.slot) && r.slot !== TATTOO_SLOT) continue;
      const e = ITEMS.get(r.item);
      if (e !== undefined && !REMOVABLE_KINDS.has(e.k)) continue;
      const kind = _shop_kind(r, v);
      const removable = Boolean(kind) && !parents.has(r.guid);
      const row = { item: hex8(r.item), name: _shop_name(r.item), list: r.list, listed: e !== undefined, removable };
      (slots[hex8(r.slot)] ??= []).push(row);
      if (!removable && (r.slot !== TATTOO_SLOT || r.list !== 1)) flags.push({ flag: 'kept', slot: hex8(r.slot), item: row.item, list: r.list });
      else if (r.slot === TATTOO_SLOT && !removable) flags.push({ flag: 'tattoo_left', slot: hex8(r.slot), item: row.item });
      else if (e === undefined) flags.push({ flag: 'unlisted', slot: hex8(r.slot), item: row.item });
    }
    for (const [sl, rows] of Object.entries(slots)) {
      if (parseInt(sl, 16) !== TATTOO_SLOT && rows.length > 1) flags.push({ flag: 'several', slot: sl, count: rows.length });
    }
    out[who] = { slots, flags };
  }
  try {
    const storyhair = _req('./storyhair.mjs');
    for (const c of storyhair.read(b).characters) {
      const o = out[c.key];
      if (!o || !o.slots) continue;
      for (const [part, sl] of [['style', '68146fbf'], ['colour', 'c428c925']]) {
        if (c[part] && !(o.slots[sl] || []).some((x) => x.item === c[part])) o.flags.push({ flag: 'worn_not_owned', slot: sl, item: c[part] });
      }
      for (const sk of c.skipped || []) o.flags.push({ flag: 'look_skipped', record: sk.record, reason: sk.reason });
    }
  } catch {                                                // the looks are only extra detail: the inventory part stands alone
  }
  for (const [who, have] of Object.entries(_tattoo_looks(b))) {
    const o = out[who];
    if (!o || !o.slots) continue;
    for (const [h, x] of Object.entries(have).sort(([a], [c]) => (a < c ? -1 : a > c ? 1 : 0))) {
      if (x.worn && !x.owned) o.flags.push({ flag: 'tattoo_worn', slot: hex8(TATTOO_SLOT), item: h, listed: x.listed });
    }
  }
  return { problem: null, characters: out };
}

// The remove choice that takes out every shop cosmetic one character (or both, who null) has, read from save b.
export function remove_choice(b, who = null) {
  const st = removable_status(b);
  return { remove: Object.entries(st).filter(([w, info]) => (who === null || who === w) && info.items)
    .flatMap(([w, info]) => info.items.map((i) => ({ owner: w, item: i }))) };
}

// choice: {remove: [{owner, item}]} -> [new Buffer, log]. Only hair, make-up, nail polish, grillz and tattoos; a
// catalogue tattoo goes through tattoos.mjs (its rows and its kit in every look record together).
export function remove(b, choice) {
  if (!isObj(choice) || Object.keys(choice).some((k) => k !== 'remove') || (has(choice, 'remove') && !Array.isArray(choice.remove))) {
    throw new fl.FeatureError('bad_request');
  }
  const targets = {};
  for (const e of choice.remove || []) {
    if (!isObj(e) || Object.keys(e).some((k) => k !== 'owner' && k !== 'item') || !has(NTH, e.owner ?? '')) throw new fl.FeatureError('bad_request');
    const item = _hex(e.item);
    const c = ITEMS.get(item);
    if (c !== undefined && !REMOVABLE_KINDS.has(c.k)) {
      throw new fl.FeatureError('not_offered', `Item ${_what(item)} isn't a hairstyle, make-up, nail, grillz or tattoo item, so it isn't removed`);
    }
    (targets[e.owner] ??= new Set()).add(item);
  }
  if (!Object.values(targets).some((x) => x.size)) return [b, []];
  const b0 = b;
  let tlog = [];
  const tat = Object.keys(targets).sort().flatMap((w) => [...targets[w]].sort((x, y) => x - y)
    .filter((h) => (ITEMS.get(h) || {}).k === 'tattoo').map((h) => ({ owner: w, item: hex8(h) })));
  if (tat.length) {
    const tattoos = _req('./tattoos.mjs');
    try {
      [b, tlog] = tattoos.apply(b, { remove: tat });
    } catch (e) {
      if (!(e instanceof fl.FeatureError) || e.code !== 'tattoo_layout') throw e;
    }
    for (const x of tlog) delete x.bytes;
  }
  const s = new fl.Save(b);
  const t = s.text(SEC);
  const [top, invs] = guns._inventories(t);
  const plans = {};                                        // who -> [sorted del positions, kind counts]
  for (const [who, want] of Object.entries(targets)) {
    const inv = invs[NTH[who]];
    const v = guns._view(inv, who);
    const parents = new Set(v.rows.filter((r) => r.parent_guid !== r.guid).map((r) => r.parent_guid));
    const del_pos = [], removed = {}, del_rows = [];
    for (const r of v.rows) {
      const kind = r.list === 1 && want.has(r.item) ? _shop_kind(r, v) : null;
      if (kind) {
        if (parents.has(r.guid)) throw new fl.FeatureError('items_layout');   // a cosmetic is a leaf
        del_pos.push(r.pos);
        del_rows.push(r);
        bump(removed, kind);
      }
    }
    if (del_pos.length) {
      // every ParentGuids entry must still have a row under it after the removal
      const gone = new Set(del_rows.map((r) => `${r.list}|${r.pos}`));
      const still = new Set(v.rows.filter((r) => !gone.has(`${r.list}|${r.pos}`)).map((r) => r.parent));
      if (still.size !== _column(inv[money.K_PARENTS]).length) throw new fl.FeatureError('items_layout');
      plans[who] = [[...new Set(del_pos)].sort((x, y) => x - y), removed];
    }
  }
  if (!Object.keys(plans).length) {
    if (tlog.length) tlog[0].bytes = b.length - b0.length;
    return [b, tlog];
  }
  let t2 = t;
  for (const who of Object.keys(plans).sort(byNthDesc)) t2 = _remove_edit(t2, NTH[who], invs[NTH[who]], plans[who][0]);
  const [top2, invs2] = guns._inventories(t2);
  if (invs2.length !== invs.length || !jsonEq(rest(top2), rest(top))) throw new fl.FeatureError('verify_failed');
  let log = [];
  for (let i = 0; i < invs.length; i++) {
    const a = invs[i], z = invs2[i], who = whoAt(i);
    if (who === null || !has(plans, who)) {
      if (!jsonEq(a, z)) throw new fl.FeatureError('verify_failed');
      continue;
    }
    const [del_pos, removed] = plans[who];
    _remove_verify(a, z, who, del_pos);
    const n_old = _column(a[money.K_ITEMS]).length;
    log.push({ what: 'items', label: `Items removed (${NAME[who]})`, from: '', to: Object.values(removed).reduce((x, y) => x + y, 0),
      character: who, removed: { ...removed }, rows: del_pos.length, items: [n_old, n_old - del_pos.length] });
  }
  s.set_text(SEC, t2);
  const out = s.build();
  log = [...tlog, ...log];
  if (log.length) log[0].bytes = out.length - b0.length;
  return [out, log];
}

// ---------------------------------------------------------------- removing body armour (issue #95)
// A vest is a wardrobe-list row (list 4) under the wardrobe (worn slot) or container_locker (locker slots); taking the
// vest rows out puts the character back where a save from before the first vest is (see items.py for the evidence).
export const VEST_GARMENTS = new Set([...['fr1', 'mr1'].flatMap((g) => [1, 2, 3, 4].map((v) => J(`garment_s01_armortorsomilitary_${g}_000_${String(v).padStart(3, '0')}`))),
  0xc07229a3, 0x6ef3077f]);                                  // the two unnamed vests at slotid_wardrobe_armor_torso (edited saves)
export const VEST_SLOTS = new Set(['slotid_wardrobe_armor_torso', 'slotid_locker_armor_01', 'slotid_locker_armor_02', 'slotid_locker_armor_03'].map(J));
export const VEST_WORN_SLOT = J('slotid_wardrobe_armor_torso');
export const LOCKER = J('container_locker');

// The vest rows of one character's inventory and what removing them takes: [drop {4: positions}, ParentGuids indices
// left with nothing under them (Set), rows (each with equipped and locker)]. Raises armour_layout or inventory_damaged.
export function _vest_plan(inv, who) {
  let v;
  try { v = guns._view(inv, who); } catch (e) { throw reLayout(e, 'armour_layout'); }
  const wl = inv[K_WARDROBE];
  if (!isObj(wl) || !seqEq(Object.keys(wl), WARDROBE_COLUMNS)) throw new fl.FeatureError('armour_layout');
  try {
    for (const k of WARDROBE_COLUMNS) guns._column(wl[k], k === F);
  } catch (e) {
    if (e instanceof fl.FeatureError) throw new fl.FeatureError('armour_layout');
    throw e;
  }
  const flags = _column(wl[F]);
  const by = v.by_guid;
  const inUse = new Set(v.rows.filter((r) => r.parent_guid !== r.guid).map((r) => r.parent_guid));
  const rows = [];
  for (const r of v.rows) {
    const vest = VEST_GARMENTS.has(r.item);
    if (!vest && !VEST_SLOTS.has(r.slot)) continue;
    if (!vest || r.list !== 4 || inUse.has(r.guid)) throw new fl.FeatureError('armour_layout');
    const parent = by.get(r.parent_guid);
    if (parent === undefined || parent.list !== 1 || (parent.item !== WARDROBE && parent.item !== LOCKER)) throw new fl.FeatureError('armour_layout');
    rows.push({ ...r, equipped: flags[r.pos] === true, locker: parent.item === LOCKER });
  }
  if (!rows.length) return [{}, new Set(), []];
  if (_column(wl[G]).length <= rows.length) throw new fl.FeatureError('armour_layout');   // the body and saved-outfit rows stay
  const gone = new Set(rows.map((r) => `${r.list}|${r.pos}`));
  const still = new Set(v.rows.filter((r) => !gone.has(`${r.list}|${r.pos}`)).map((r) => r.parent));
  const freed = new Set([...v.parents.keys()].filter((i) => !still.has(i)));
  for (const i of freed) if (by.get(v.parents[i]).item !== LOCKER) throw new fl.FeatureError('armour_layout');   // only the locker may be left empty
  return [{ 4: new Set(rows.map((r) => r.pos)) }, freed, rows];
}

const _vestCounts = (rows) => ({ vests: rows.length, worn: rows.filter((r) => r.equipped).length,
  locker: rows.filter((r) => r.locker).length, wardrobe: rows.filter((r) => !r.locker).length });

// {who: {vests, worn, locker, wardrobe} | {problem}} from the Inventory section's text. Read only.
export function vest_status(inv_txt) {
  let invs;
  try {
    [, invs] = guns._inventories(inv_txt);
  } catch (e) {
    if (!_readErr(e)) throw e;
    return Object.fromEntries(CHARACTERS.map(([w]) => [w, { problem: 'armour_layout' }]));
  }
  const out = {};
  for (const [who, , nth] of CHARACTERS) {
    try {
      out[who] = _vestCounts(_vest_plan(invs[nth], who)[2]);
    } catch (e) {
      if (e instanceof fl.FeatureError) out[who] = { problem: e.code };
      else if (_readErr(e)) out[who] = { problem: 'armour_layout' };
      else throw e;
    }
  }
  return out;
}

// The Inventory section's text is byte for byte the same outside the inventories in `edited` (their indices).
export function _outside_unchanged(t, t2, edited) {
  const [s1] = fl.walk(t, fl.CODE, fl.key(SEC), K_INVS);
  const [s2] = fl.walk(t2, fl.CODE, fl.key(SEC), K_INVS);
  const e1 = fl.elements(t, s1), e2 = fl.elements(t2, s2);
  if (e1.length !== e2.length || !e1.length || t.slice(0, e1[0][0]) !== t2.slice(0, e2[0][0]) || t.slice(e1.at(-1)[1]) !== t2.slice(e2.at(-1)[1])) return false;
  for (let i = 0; i < e1.length; i++) {
    const [a1, z1] = e1[i], [a2, z2] = e2[i];
    if (!edited.has(i) && t.slice(a1, z1) !== t2.slice(a2, z2)) return false;
    if (i + 1 < e1.length && t.slice(z1, e1[i + 1][0]) !== t2.slice(z2, e2[i + 1][0])) return false;
  }
  return true;
}

// Take every armour vest row out of the inventories of the characters in whos -> [new text, {who: counts}].
export function remove_vests(inv_txt, whos) {
  const [top, invs] = guns._inventories(inv_txt);
  const plans = {};
  for (const who of whos) {
    const plan = _vest_plan(invs[NTH[who]], who);
    if (plan[2].length) plans[who] = plan;
  }
  if (!Object.keys(plans).length) return [inv_txt, {}];
  let t2 = inv_txt;
  for (const who of Object.keys(plans).sort(byNthDesc)) {
    const [drop, freed] = plans[who];
    t2 = _drop_edit(t2, NTH[who], invs[NTH[who]], drop, freed);
  }
  const [top2, invs2] = guns._inventories(t2);
  if (invs2.length !== invs.length || !jsonEq(rest(top2), rest(top))) throw new fl.FeatureError('verify_failed');
  if (!_outside_unchanged(inv_txt, t2, new Set(Object.keys(plans).map((w) => NTH[w])))) throw new fl.FeatureError('verify_failed');
  const out = {};
  for (let i = 0; i < invs.length; i++) {
    const a = invs[i], z = invs2[i], who = whoAt(i);
    if (who === null || !has(plans, who)) {
      if (!jsonEq(a, z)) throw new fl.FeatureError('verify_failed');
      continue;
    }
    const [drop, freed, rows] = plans[who];
    _drop_verify(a, z, who, drop, freed);
    if (_vest_plan(z, who)[2].length) throw new fl.FeatureError('verify_failed');   // nothing of the vest is left
    out[who] = { ..._vestCounts(rows), items: [_column(a[money.K_ITEMS]).length, _column(z[money.K_ITEMS]).length] };
  }
  return [t2, out];
}

// ---------------------------------------------------------------- removing wardrobe garments (issue #116, luxury watches)
// The wardrobe rows of garments (a Set of item hashes) in one character's inventory: [{4: positions}, rows]; each must
// be laid out as the game writes a luxury watch, else items_layout, or garment_worn for one the character has on.
export function _garment_plan(inv, who, garments) {
  const v = guns._view(inv, who);
  const wl = inv[K_WARDROBE];
  if (!isObj(wl) || !seqEq(Object.keys(wl), WARDROBE_COLUMNS)) throw new fl.FeatureError('items_layout');
  const flags = _column(wl[F]);
  const inUse = new Set(v.rows.filter((r) => r.parent_guid !== r.guid).map((r) => r.parent_guid));
  const rows = [];
  for (const r of v.rows) {
    if (!garments.has(r.item)) continue;
    const parent = v.by_guid.get(r.parent_guid);
    if (r.list !== 4 || inUse.has(r.guid) || parent === undefined || parent.item !== WARDROBE) throw new fl.FeatureError('items_layout');
    if (r.pos >= flags.length || flags[r.pos] !== false) throw new fl.FeatureError('garment_worn');
    rows.push(r);
  }
  if (!rows.length) return [{}, []];
  const gone = new Set(rows.map((r) => `${r.list}|${r.pos}`));
  const still = new Set(v.rows.filter((r) => !gone.has(`${r.list}|${r.pos}`)).map((r) => r.parent));
  if (still.size !== v.parents.length || ![...still].every((i) => i >= 0 && i < v.parents.length)) throw new fl.FeatureError('items_layout');
  return [{ 4: new Set(rows.map((r) => r.pos)) }, rows];
}

// Take the wardrobe rows of the garments in want ({who: Set or list of item hashes}, or a Map) out of those characters'
// inventories -> [new text, {who: [item hashes removed]}].
export function remove_garments(inv_txt, want) {
  const entries = want instanceof Map ? [...want] : Object.entries(want);
  const [top, invs] = guns._inventories(inv_txt);
  const plans = {}, wanted = {};
  for (const [who, garments] of entries) {
    const set = new Set(garments);
    wanted[who] = set;
    if (set.size) {
      const [drop, rows] = _garment_plan(invs[NTH[who]], who, set);
      if (rows.length) plans[who] = [drop, rows];
    }
  }
  if (!Object.keys(plans).length) return [inv_txt, {}];
  let t2 = inv_txt;
  for (const who of Object.keys(plans).sort(byNthDesc)) t2 = _drop_edit(t2, NTH[who], invs[NTH[who]], plans[who][0]);
  const [top2, invs2] = guns._inventories(t2);
  if (invs2.length !== invs.length || !jsonEq(rest(top2), rest(top))) throw new fl.FeatureError('verify_failed');
  if (!_outside_unchanged(inv_txt, t2, new Set(Object.keys(plans).map((w) => NTH[w])))) throw new fl.FeatureError('verify_failed');
  const out = {};
  for (let i = 0; i < invs.length; i++) {
    const a = invs[i], z = invs2[i], who = whoAt(i);
    if (who === null || !has(plans, who)) {
      if (!jsonEq(a, z)) throw new fl.FeatureError('verify_failed');
      continue;
    }
    const [drop, rows] = plans[who];
    _drop_verify(a, z, who, drop);
    if (_garment_plan(z, who, wanted[who])[1].length) throw new fl.FeatureError('verify_failed');   // nothing of them is left
    out[who] = rows.map((r) => r.item);
  }
  return [t2, out];
}

// ---------------------------------------------------------------- read
// What each character has of the catalogue, for the page (GET /api/items).
export function read(b) {
  const s = new fl.Save(b);
  const t = s.text(SEC);
  let invs = null;
  try {
    [, invs] = guns._inventories(t);
  } catch (e) {
    if (!_readErr(e)) throw e;
  }
  let guidDigits = null;
  if (invs !== null) {
    try {
      const [high, , low] = _console(invs);
      const l = low + 1n < 0xffffffffn ? low + 1n : 0xffffffffn;
      guidDigits = String(_signed((high << 32n) | l)).length;
    } catch (e) {
      if (!_readErr(e)) throw e;
    }
  }
  const chars = [];
  for (const [who, name, nth] of CHARACTERS) {
    const c = { key: who, name, problem: null, items: null, have: [], guns: {}, parents: null, rows: null };
    let st;
    try {
      if (invs === null || guidDigits === null) throw new fl.FeatureError('items_layout');
      st = new _State(invs[nth], who);
    } catch (e) {
      if (!(e instanceof fl.FeatureError)) throw e;
      c.problem = e.code;
      chars.push(c);
      continue;
    }
    const inv = invs[nth];
    c.items = st.view.items.length;
    c.parents = st.view.parents.length;
    c.rows = {};
    LISTS.forEach((L, i) => { if ([1, 3, 4].includes(i + 1)) c.rows[i + 1] = _column(inv[L][G]).length; });
    c.have = [...st.have].filter((h) => ITEMS.has(h) && ITEMS.get(h).k !== 'weapon_kit' && !PART_KINDS.includes(ITEMS.get(h).k)).map(hex8).sort();
    for (const [w, info] of st.guns) {
      c.guns[hex8(w)] = { base: info.base !== null, kitInUse: info.kitInUse,
        kits: [...info.kits].filter((k) => ITEMS.has(k)).map(hex8).sort(),
        parts: [...info.parts].filter((x) => ITEMS.has(x)).map(hex8).sort() };
    }
    c.ammoOnly = [...GUNS].filter(([w, g]) => g.u && g.ammo && st.ammo.has(_h(g.ammo[0])) && !st.guns.has(w)).map(([w]) => hex8(w)).sort();
    c.containers = { wardrobe: st.wardrobe !== null, phone: st.phone !== null };
    const pidx = new Map(st.view.parents.map((g, i) => [g, i]));
    c.indexDigits = {};
    for (const [k, g] of [['wardrobe', st.wardrobe], ['phone', st.phone], ['container', st.view.container], ['root', st.view.root]]) {
      c.indexDigits[k] = g !== null && pidx.has(g) ? String(pidx.get(g)).length : String(pidx.size).length;
    }
    chars.push(c);
  }
  return { feature: FEATURE, characters: chars, guidDigits, itemLimit: ITEM_LIMIT, itemMax: ITEM_MAX, itemSeen: money.ITEM_SEEN,
    itemHeadroom: ITEM_HEADROOM, size: b.length, risk: 'experimental' };
}
