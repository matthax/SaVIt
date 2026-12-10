// Port of NotHGM/save-garage engine/equip.py (GPL-3.0, with the additional terms in NOTICE): equip or unequip one
// wardrobe item by its hash (the Wardrobe and gear section's "Equip item by hash", experimental).
//
// The game records a worn garment twice: EquippedFlags true on the garment's row in the character's wardrobe list
// (inventory section d3f59a5e, list 4, at the garment's own slot), and the garment among the IncludedKits of the
// SavedOutfits record the character has on (PlayerAppearance section 9653b39d, the record whose $key is the entry's
// ActiveOutfitSlot): {KitName: garment, StateName: state}. Verified for the armour vest only (player.mjs's "wear the
// vest"); any other slot is 'unverified_slot' unless the request acknowledges it. Tested on a PS5: gloves put on this way
// didn't show, a mask came off after a save and load (see the Python docstring and docs/outfit-notes.md).
//   equip:   the item's wardrobe row gets EquippedFlags true; any other wardrobe row at the same slot loses it; the
//            item's kit is appended to the active outfit's IncludedKits and any other kit at that slot is removed
//            (kits the catalogue doesn't know are never removed).
//   unequip: the item's rows get EquippedFlags false and its kit leaves the active outfit's IncludedKits.
// A missing item is added through items.apply first when the request says so (addIfMissing), else 'not_owned'. Both
// sections are edited in their own text, re-parsed and compared with the planned change; the same edit again changes
// nothing. Refused (FeatureError, nothing written): bad_hash, unknown_item, not_compatible, hides_outfit, not_owned,
// no_vest, no_wardrobe_row, unknown_state, unverified_slot, kept_elsewhere, same_slot, equip_layout, bad_request,
// verify_failed, and items.apply's refusals. takeOffKept lets an unequip of an item worn at a slot kept elsewhere through
// (only that row's flag is written). A character wearing a named saved outfit has the kit go into that outfit.
import { isDeepStrictEqual } from 'node:util';
import * as fl from './featurelib.mjs';
import * as garmentnames from './garmentnames.mjs';
import * as items from './items.mjs';
import * as je from './jsonedit.mjs';
import * as money from './money.mjs';
import * as P from './player.mjs';
import { data } from './data.mjs';
import { loads, textMemo, u32 } from './py.mjs';

export { je };
export const FEATURE = 'equip';
// player.py's constants (the same values as lib/sg/player.mjs), kept here so nothing runs player's code while this
// module is first evaluated
export const LOOKS = 0x9653b39d, K_OUTFITS = '$0x32fe6867', K_ACTIVE = '$0x6a7e136d', K_SAVED = '$0x05d6ce7c',
  K_KITS = '$0xfb5bb20d', K_KIT = '$0x65121749', K_STATE = '$0x3eaddcd7';
export const K_LABEL = '$0xce95106e';                               // a SavedOutfits record's WardrobeName
export const BASE = 0x44e21c90;                                     // player.KIT_BASE
const VEST_SLOT = fl.joaat('slotid_wardrobe_armor_torso');          // player.VEST_SLOT
export const WHO = ['lucia', 'jason'];
const D = () => data('outfitdata');
// the 11 saved-outfit slots (never the outfit being worn here)
export const OUTFIT_SLOTS = new Set(data('outfitdata').OUTFIT_SLOTS.map((x) => parseInt(x, 16)));
const _JTAG = /^(?:0x)?([0-9a-fA-F]{1,8})$/;
const hx = fl.hexid;

// slot hash -> its slotid_ name: the game's names the app knows, plus the gloves slot (joaat('slotid_wardrobe_gloves'),
// f5da1b9e: both catalogue gloves sit at exactly that hash)
export const EXTRA_SLOTS = ['slotid_wardrobe_gloves'];
export const SLOT_NAME = new Map([...data('itemnames').SLOT_NAMES, ...EXTRA_SLOTS].map((n) => [fl.joaat(n), n]));
// garment names found by hashing the game's naming pattern, for items the catalogue has no name for
export const EXTRA_NAMES = new Map(['garment_s01_glovessports_fr1_001_001', 'garment_s01_glovessports_mr1_001_002'].map((n) => [fl.joaat(n), n]));
// garments whose slot the catalogue doesn't give but whose name does, used ONLY as StateName evidence (never to remove a
// kit): the chemical gloves of the bundled "Jumpsuit" outfits
export const NAMED_SLOT = new Map([[fl.joaat('garment_s01_gloveschemical_fr1_000_001'), fl.joaat('slotid_wardrobe_gloves')],
  [fl.joaat('garment_s01_gloveschemical_mr1_000_001'), fl.joaat('slotid_wardrobe_gloves')]]);
// StateName words: joaat(word) == the StateName hash (docs/outfit-notes.md; issue #104; the last four from 1.50.0)
export const STATE_WORDS = ['base', 'down', 'raised', 'open', 'hooddown', 'hatcapbackwards', 'var_001', 'var_003',
  'tucked_short_tshirt', 'tucked_long_tshirt', 'holster_right_alt', 'no_belt',
  'tucked_mid_tshirt', 'hoodup', 'gloves_alt', 'var_002', 'state_002', 'var_007', 'up_helmet'];
export const STATES = new Map(STATE_WORDS.map((w) => [fl.joaat(w), w]));
// garments a PS5 showed hiding a whole saved outfit for that character: never equipped ('hides_outfit'), never written
// by the Outfit editor. {who: Map<item, what>}; the object's entries may be swapped (the tests do), the object stays.
export const HIDES = { lucia: new Map([[0x39fc8baa, 'the vest Armor Torso Military 000 002'], [0xe54125f5, 'work boots']]),
  jason: new Map([[0xd63d6549, 'sports gloves']]) };
// slots a game-written save shows worn, with what shows it (nothing else is verified)
export const VERIFIED_SLOTS = new Map([[VEST_SLOT, 'the armour vest: worn in 3 game-written saves, both marks, 34 saves agree']]);

// state names a catalogue slot's kits have in the bundled outfits (the evidence for StateName, not a rule):
// STATES_SEEN_() Map<slot, {state hex: count}>; STATES_SEEN_BY_() {who: Map<slot, {state hex: count}>}, what state_for
// reads (a slot's states are the body's). Lazy: they read items.ITEMS.
let _SEEN = null;
function _seen() {
  if (_SEEN) return _SEEN;
  const seen = new Map(), by = {};
  for (const o of D().OUTFITS) {
    if (o.story) continue;                 // the game's own looks (1.53.0): their states are the Outfit editor's evidence only
    for (const [g, s] of o.kits) {
      const e = items.ITEMS.get(parseInt(g, 16));
      const sl = e ? parseInt(e.s, 16) : NAMED_SLOT.get(parseInt(g, 16));
      if (sl) {
        if (!seen.has(sl)) seen.set(sl, {});
        seen.get(sl)[s] = (seen.get(sl)[s] || 0) + 1;
        by[o.who] ??= new Map();
        if (!by[o.who].has(sl)) by[o.who].set(sl, {});
        const x = by[o.who].get(sl);
        x[s] = (x[s] || 0) + 1;
      }
    }
  }
  _SEEN = [seen, by];
  return _SEEN;
}
export const STATES_SEEN_ = () => _seen()[0];
export const STATES_SEEN_BY_ = () => _seen()[1];

// a Python int (a JSON integer: Number or BigInt, never a bool)
const isInt = (x) => (typeof x === 'number' && Number.isInteger(x)) || typeof x === 'bigint';
// int(s, 16) of a "0x..." string; throws like Python's ValueError otherwise
function hexInt(s) {
  if (typeof s !== 'string' || !/^\s*(?:0[xX])?[0-9a-fA-F]+\s*$/.test(s)) throw new TypeError('not a hex string');
  return parseInt(s.trim().replace(/^0[xX]/, ''), 16);
}
// player._spans as a plain object (whatever player.mjs returns)
const spans = (t, s) => { const m = P._spans(t, s); return m instanceof Map ? Object.fromEntries(m) : m; };

// '0xD63D6549', 'd63d6549' or an int -> int in 1..0xFFFFFFFF, else bad_hash.
export function parse_hash(x) {
  let v;
  if (typeof x === 'boolean') throw new fl.FeatureError('bad_hash');
  if (isInt(x)) v = typeof x === 'bigint' ? (x >= 1n && x <= 0xffffffffn ? Number(x) : -1) : x;
  else if (typeof x === 'string') {
    const m = _JTAG.exec(x.trim());
    if (!m) throw new fl.FeatureError('bad_hash');
    v = parseInt(m[1], 16);
  } else throw new fl.FeatureError('bad_hash');
  if (!(v >= 1 && v <= 0xffffffff)) throw new fl.FeatureError('bad_hash');
  return v;
}

// What the app knows of a hash (no save needed): catalogue entry, its slot and the slot's name, category, who may have
// it, tags, and whether the slot is verified. {known: false} outside the catalogue (and the vests). 'label' and
// 'labelParts' are the readable name (garmentnames, display only).
export function resolve(h) {
  const vest = WHO.find((w) => P.VEST[w] === h);
  const shown = { label: garmentnames.label(h), labelParts: garmentnames.parts(h) };
  const e = items.ITEMS.get(h);
  if (vest) {
    return { hash: hx(h), known: true, name: 'Armour vest', kind: 'vest', cat: 'armour', slot: hx(P.VEST_SLOT),
      slotName: SLOT_NAME.get(P.VEST_SLOT) ?? null, who: [vest], tags: [], verified: true,
      evidence: VERIFIED_SLOTS.get(P.VEST_SLOT), statesSeen: {}, label: 'Armour vest', labelParts: ['Armour vest', null, null, null, 'game'] };
  }
  if (!e || e.k !== 'clothing') return { hash: hx(h), known: false, who: [], verified: false, ...shown };
  const slot = parseInt(e.s, 16);
  return { hash: hx(h), known: true, name: e.t || e.n || EXTRA_NAMES.get(h) || hx(h), kind: e.k, cat: e.cat,
    slot: e.s, slotName: SLOT_NAME.get(slot) ?? null, who: WHO.filter((w) => e.c.includes(items.WHO_CODE[w])), tags: e.tg ?? [],
    verified: VERIFIED_SLOTS.has(slot), evidence: VERIFIED_SLOTS.get(slot) ?? null,
    statesSeen: { ...(STATES_SEEN_().get(slot) || {}) }, ...shown };
}

// ---------------------------------------------------------------- reading the two sections
// {who: [index in PlayerInventories, [[item, slot, flag]] of its wardrobe list]}, equip_layout when unreadable.
function _wardrobes_read(invTxt) {
  let invs;
  try {
    invs = loads(invTxt)[fl.CODE][fl.key(money.SEC_INV)][P.K_INVENTORIES];
  } catch { throw new fl.FeatureError('equip_layout'); }
  if (!Array.isArray(invs)) throw new fl.FeatureError('equip_layout');
  const out = {};
  invs.forEach((inv, nth) => {
    const iid = inv && typeof inv === 'object' && !Array.isArray(inv) ? inv[P.K_INVENTORY_ID] : undefined;
    const who = Object.entries(P.INVENTORY_ID).find(([, i]) => isInt(iid) && u32(iid) === i)?.[0];
    if (who === undefined) return;
    const w = inv[P.K_WARDROBE];
    if (!w || typeof w !== 'object' || Array.isArray(w)) throw new fl.FeatureError('equip_layout');
    const [its, sl, fg] = [money.K_ITEM, money.K_SLOT, money.K_FLAG].map((k) => money._data(w[k]));
    if (!(its.length === sl.length && sl.length === fg.length) || !fg.every((f) => typeof f === 'boolean')) throw new fl.FeatureError('equip_layout');
    out[who] = [nth, its.map((i, k) => [u32(i), u32(sl[k]), fg[k]])];
  });
  return out;
}
// 1.53.0 (speed): the wardrobes of an inventory text seen a moment ago; each caller gets lists of its own (apply changes them)
const _wardrobes_memo = textMemo(_wardrobes_read);
export function _wardrobes(invTxt) {
  const out = _wardrobes_memo(invTxt);
  return Object.fromEntries(Object.entries(out).map(([w, [n, rows]]) => [w, [n, [...rows]]]));
}

// The slot (int) of the outfit `who` has on (its ActiveOutfitSlot), or null when it can't be read.
export function worn_slot(t, who) {
  try {
    const e = loads(t)[fl.CODE][fl.key(LOOKS)][K_OUTFITS].find((x) => x.$key === `0x${hx(P.OUTFIT_KEY[who])}`);
    if (!e) return null;
    return hexInt(e[K_ACTIVE].$data);
  } catch { return null; }
}

// The kits of the outfit `who` has on: [[start, end] of the IncludedKits array, [[kit hash, [start, end]]]].
// equip_layout when the entry, the active outfit or its kits can't be located exactly, or the outfit is a saved one
// without a name.
export function _active(t, who) {
  try {
    const [s] = fl.walk(t, fl.CODE, fl.key(LOOKS), K_OUTFITS);
    for (const [es] of fl.elements(t, s)) {
      const m = spans(t, es);
      if (!('$key' in m) || P._hash_of(t, m.$key) !== P.OUTFIT_KEY[who]) continue;
      const active = P._hash_of(t, m[K_ACTIVE]);
      const recs = fl.elements(t, m[K_SAVED][0]).map(([rs]) => spans(t, rs)).filter((r) => '$key' in r && P._hash_of(t, r.$key) === active);
      if (active === null || recs.length !== 1 || !(K_KITS in recs[0]) || t[recs[0][K_KITS][0]] !== '[') throw new fl.FeatureError('equip_layout');
      if (OUTFIT_SLOTS.has(active) && (!(K_LABEL in recs[0]) || !P._hash_of(t, recs[0][K_LABEL]))) {
        throw new fl.FeatureError('equip_layout');           // a saved outfit worn: it must keep its name
      }
      const ks = recs[0][K_KITS];
      const kits = [];
      for (const [es2, ee2] of fl.elements(t, ks[0])) {
        const km = spans(t, es2);
        const kh = K_KIT in km ? P._hash_of(t, km[K_KIT]) : null;
        if (kh === null) throw new fl.FeatureError('equip_layout');
        kits.push([kh, [es2, ee2]]);
      }
      return [ks, kits];
    }
  } catch (e) {
    const err = new fl.FeatureError('equip_layout');
    err.cause = e;
    throw err;
  }
  throw new fl.FeatureError('equip_layout');
}

// The wardrobe slot of an outfit kit (a catalogue garment or a vest), else null.
export function _slot_of_kit(h) {
  if (WHO.some((w) => P.VEST[w] === h)) return P.VEST_SLOT;
  const e = items.ITEMS.get(h);
  return e && e.k === 'clothing' ? parseInt(e.s, 16) : null;
}

// Map<item, slot> from a character's wardrobe rows: the game's own record of each garment's slot, which beats the
// catalogue (some worn kits, a hat for one, aren't in it).
export function _row_slots(rows) {
  const out = new Map();
  for (const [i, sl] of rows) if (!out.has(i)) out.set(i, sl);
  return out;
}
export const _kit_slot = (k, rowmap) => rowmap.get(k) || _slot_of_kit(k);

// Map<entry $key, [[kit, state]] of every SavedOutfits record of that entry> in the section text, in order.
function _records_by_key_read(t) {
  const doc = loads(t);
  const out = new Map();
  for (const e of doc[fl.CODE][fl.key(LOOKS)][K_OUTFITS]) {
    const key = e.$key ?? null;
    if (!out.has(key)) out.set(key, []);
    const got = out.get(key);
    for (const r of e[K_SAVED] ?? []) {
      for (const k of r[K_KITS] ?? []) {
        try { got.push([hexInt(k[K_KIT].$data), hexInt(k[K_STATE].$data)]); } catch { /* KeyError, TypeError, ValueError */ }
      }
    }
  }
  return out;
}
// 1.53.0 (speed): one read of the records a text (state_for asks for them once a garment)
export const _records_by_key = textMemo(_records_by_key_read);

// [[kit, state]] of every SavedOutfits record of `who` in the section text (all 31), for the state evidence.
export const _records = (t, who) => [...(_records_by_key(t).get(`0x${hx(P.OUTFIT_KEY[who])}`) ?? [])];

// ---------------------------------------------------------------- kinds of garment the game never wears in BASE (1.53.0)
// A PS5 left a whole outfit out of Saved Outfits for a pullover hoodie worn in BASE; the game's own outfit definitions
// (wearstates) wear every pullover hoodie hood down or up. So state_for doesn't answer BASE for a garment whose kind the
// game wears at least KIND_MIN times and never in BASE; kind_states gives the states it does use.
export const KIND_MIN = 3;
export const _KINDS = {};

// The kind word of a garment's internal name (hoodiepullover in garment_s01_hoodiepullover_mr1_010_001), or null.
export function garment_kind(h) {
  const e = items.ITEMS.get(h) || {};
  const found = data('garmentdata').FOUND;
  const n = e.n || (Object.hasOwn(found, hx(h)) ? found[hx(h)] : [null])[0] || '';
  const m = /^garment_s01_([a-z]+)_(?:fr1|mr1)_\d/.exec(n);
  return m ? m[1] : null;
}

// [StateName, ...] the game's own outfit definitions give garments of h's kind for this character, most used first,
// when they wear that kind at least KIND_MIN times; [] otherwise.
export function kind_states(who, h) {
  if (!(who in _KINDS)) {
    const acc = new Map();
    for (const [g, [, sts]] of Object.entries(data('wearstates').GAME[who] || {})) {
      const kd = garment_kind(Number(g));
      if (kd) {
        if (!acc.has(kd)) acc.set(kd, new Map());
        const c = acc.get(kd);
        for (const st of sts) c.set(st, (c.get(st) || 0) + 1);
      }
    }
    const out = new Map();
    for (const [kd, c] of acc) {
      if ([...c.values()].reduce((a, x) => a + x, 0) >= KIND_MIN) out.set(kd, [...c.keys()].sort((a, b) => c.get(b) - c.get(a) || a - b));
    }
    _KINDS[who] = out;
  }
  const kd = garment_kind(h);
  return kd ? (_KINDS[who].get(kd) ?? []) : [];
}

// Whether the game never wears garments of h's kind in BASE (kind_states, KIND_MIN): a pullover hoodie.
export function no_base(who, h) {
  const sts = kind_states(who, h);
  return sts.length > 0 && !sts.includes(BASE);
}

// [StateName to write, why]. The game's own state for this very garment when any of the character's records holds it
// (one state only); else BASE when every state seen at this slot (this character's bundled outfits and this save) is
// BASE or none is seen; else null: the slot's garments use other states (shoes, some tops), so BASE would be a guess.
export function state_for(t, who, h, slot, rowmap) {
  const recs = _records(t, who);
  const mine = new Set(recs.filter(([k]) => k === h).map(([, st]) => st));
  if (mine.size === 1) return [[...mine][0], "the state this garment has in another of the character's outfits"];
  if (mine.size > 1) return [null, 'this garment has more than one state in the save'];
  const seen = new Set(recs.filter(([k]) => _kit_slot(k, rowmap) === slot).map(([, st]) => st));
  for (const x of Object.keys(STATES_SEEN_BY_()[who]?.get(slot) || {})) seen.add(parseInt(x, 16));
  const onlyBase = [...seen].every((x) => x === BASE);
  if (onlyBase && no_base(who, h)) return [null, `the game wears this kind of garment only in other states (${garment_kind(h)})`];
  if (onlyBase) return [BASE, seen.size ? 'BASE: every garment seen at this slot uses it' : 'BASE: no garment at this slot was ever seen worn (a guess)'];
  return [null, 'garments at this slot use states other than BASE'];
}

// ---------------------------------------------------------------- inspect / preview
// The page's lookup for one character and one hash, nothing written: resolve() plus, for this save, 'owned', 'wearable',
// 'equipped' (the row flag), 'inOutfit' (the kit), 'keptElsewhere', 'status' (worn | owned | not_owned | half),
// 'compatible', 'wornOutfit' ({slot, saved}), 'conflicts' ({rows, kits}: what an equip would take off), 'kitsKept',
// 'state' and 'stateWhy'. The StateName evidence comes from `evidence` (PlayerAppearance text) when given.
export function inspect(b, who, hashIn, evidence = null) {
  if (!WHO.includes(who)) throw new fl.FeatureError('bad_request');
  const h = parse_hash(hashIn);
  const r = resolve(h);
  r.character = who;
  r.compatible = r.who.includes(who);
  const s = new fl.Save(b);
  const wd = _wardrobes(s.text(money.SEC_INV))[who];
  if (wd === undefined) throw new fl.FeatureError('equip_layout');
  let rows = wd[1].filter(([i]) => i === h);
  const own = r.slot ? parseInt(r.slot, 16) : null;
  r.wearable = rows.some(([, sl]) => sl === own);                    // a wardrobe row at the item's own slot (a locker copy isn't)
  const lt = s.text(LOOKS);
  const [, kits] = _active(lt, who);
  const worn = worn_slot(lt, who);
  r.wornOutfit = { slot: hx(worn), saved: OUTFIT_SLOTS.has(worn) };   // a saved outfit worn: the kit goes into it
  r.owned = rows.length > 0;
  r.inOutfit = kits.some(([k]) => k === h);
  rows = rows.filter((x) => x[1] === own);                            // only the wardrobe row counts as worn or not
  r.equipped = rows.some(([, , f]) => f);
  const slot = r.slot ? parseInt(r.slot, 16) : null;
  const inKits = new Set(kits.map(([k]) => k));
  r.keptElsewhere = slot !== null && r.kind !== 'vest' && wd[1].some(([i, sl, f]) => f && sl === slot && !inKits.has(i));
  r.status = r.equipped && (r.inOutfit || r.keptElsewhere) ? 'worn' : r.equipped || r.inOutfit ? 'half' : rows.length ? 'owned' : 'not_owned';
  const rowmap = _row_slots(wd[1]);
  r.conflicts = { rows: slot ? wd[1].filter(([i, sl, f]) => f && sl === slot && i !== h).map(([i]) => hx(i)) : [],
    kits: kits.filter(([k]) => k !== h && slot !== null && _kit_slot(k, rowmap) === slot).map(([k]) => hx(k)) };
  r.kitsKept = kits.filter(([k]) => _kit_slot(k, rowmap) === null).map(([k]) => hx(k));   // slot unknown: never removed
  const [st, why] = slot !== null ? state_for(evidence || s.text(LOOKS), who, h, slot, rowmap) : [null, 'no slot'];
  r.state = st !== null ? hx(st) : null;
  r.stateWhy = why;
  return r;
}

export const _items_path = (nth, idx) => [fl.CODE, fl.key(money.SEC_INV), P.K_INVENTORIES, nth, P.K_WARDROBE, money.K_FLAG, idx];

// inspect() for one item of the edit, after its refusals (unknown_item, not_compatible, hides_outfit (equip only),
// kept_elsewhere, unverified_slot). `kept` lets an unequip take off a row the game keeps outside the active outfit, only
// for the also-worn item itself (its row flagged worn, its kit not in the outfit).
export function _plan(b, who, h, equip, ack, evidence = null, kept = false) {
  const r = inspect(b, who, h, evidence);
  if (!r.known) throw new fl.FeatureError('unknown_item');
  if (!r.compatible) throw new fl.FeatureError('not_compatible');
  if (equip && HIDES[who]?.has(h)) throw new fl.FeatureError('hides_outfit');
  if (r.keptElsewhere && !(kept && !equip && r.equipped && !r.inOutfit)) throw new fl.FeatureError('kept_elsewhere');
  if (equip && !r.verified && !ack) throw new fl.FeatureError('unverified_slot');
  return r;
}

// What apply(b, edit) would do, as lines for the page, nothing written; the refusals are apply's.
export function preview(b, edit, evidence = null) {
  const [, log] = apply(b, edit, evidence);
  return log;
}

const isDict = (x) => x !== null && typeof x === 'object' && !Array.isArray(x) && !(x instanceof Map);

// edit {who: {equip: [hash], unequip: [hash], addIfMissing, acknowledgeUnverified, takeOffKept}} -> checked.
export function _norm(edit) {
  if (!isDict(edit) || Object.keys(edit).some((k) => !WHO.includes(k))) throw new fl.FeatureError('bad_request');
  const out = {};
  for (const who of WHO) {
    const c = edit[who];
    if (c === undefined || c === null) continue;
    if (!isDict(c) || Object.keys(c).some((k) => !['equip', 'unequip', 'addIfMissing', 'acknowledgeUnverified', 'takeOffKept'].includes(k))) {
      throw new fl.FeatureError('bad_request');
    }
    for (const k of ['addIfMissing', 'acknowledgeUnverified', 'takeOffKept']) {
      if (typeof (k in c ? c[k] : false) !== 'boolean') throw new fl.FeatureError('bad_request');
    }
    const lists = {};
    for (const k of ['equip', 'unequip']) {
      const v = k in c ? c[k] : [];
      if (!Array.isArray(v) || v.length > 8) throw new fl.FeatureError('bad_request');
      lists[k] = v.map(parse_hash);
    }
    if (lists.equip.some((h) => lists.unequip.includes(h)) || new Set(lists.equip).size !== lists.equip.length) throw new fl.FeatureError('bad_request');
    const slots = lists.equip.map((h) => resolve(h).slot).filter((x) => x);
    if (new Set(slots).size !== slots.length) throw new fl.FeatureError('same_slot');   // the second would take the first off again
    out[who] = { ...lists, add: c.addIfMissing ?? false, ack: c.acknowledgeUnverified ?? false, kept: c.takeOffKept ?? false };
  }
  return out;
}

// -> [new Buffer, log]. Equips and unequips as the header says. A second run changes nothing. `evidence`: the save
// (a Buffer) the StateName evidence is read from (savedit passes the save before the patch's outfit parts), else b.
export function apply(b, edit, evidence = null) {
  edit = _norm(edit);
  const evT = evidence !== null && evidence !== undefined ? new fl.Save(evidence).text(LOOKS) : new fl.Save(b).text(LOOKS);
  let log = [];
  // 0. validate everything against the original save before writing anything
  const need = {}, vest = {};
  for (const [who, c] of Object.entries(edit)) {
    for (const h of c.equip) {
      const r = _plan(b, who, h, true, c.ack, evT);
      if (!r.owned) {
        if (!c.add) throw new fl.FeatureError('not_owned');
        if (r.kind === 'vest') throw new fl.FeatureError('no_vest');     // a vest isn't a catalogue item: it can't be added here
        (need[who] ??= []).push(hx(h));
      } else if (!r.wearable) throw new fl.FeatureError('no_wardrobe_row');
      if (r.kind !== 'vest' && r.owned && r.state === null) throw new fl.FeatureError('unknown_state');
    }
    for (const h of c.unequip) {
      const r = _plan(b, who, h, false, true, evT, c.kept);
      if (r.kind === 'vest') throw new fl.FeatureError('unverified_slot');   // taking the vest off is not something a game-written save shows
    }
    vest[who] = c.equip.some((h) => resolve(h).kind === 'vest');
  }
  if (Object.values(vest).some(Boolean)) {
    // the vest is player.py's 'wear the vest' (it seeds the armour record, flags only its wardrobe row): not re-done here
    let vlog;
    [b, vlog] = P.apply(b, Object.fromEntries(Object.entries(vest).filter(([, v]) => v).map(([w]) => [w, { wearVest: true }])));
    log = log.concat(vlog);
    for (const who of Object.keys(edit)) edit[who].equip = edit[who].equip.filter((h) => resolve(h).kind !== 'vest');
  }
  if (Object.keys(need).length) {                                       // a missing item goes into the wardrobe first
    let ilog;
    [b, ilog] = items.apply(b, { add: WHO.flatMap((w) => (need[w] || []).map((i) => ({ owner: w, item: i }))) });
    log = log.concat(ilog);
  }
  const s = new fl.Save(b);
  let lt = s.text(LOOKS), it = s.text(money.SEC_INV);
  const lt0 = lt, it0 = it;
  const wds = _wardrobes(it);
  const removed = {};
  for (const [who, c] of Object.entries(edit)) {
    const [nth, rows] = wds[who];
    const rowmap = _row_slots(rows);
    for (const h of [...c.equip, ...c.unequip]) {
      const on = c.equip.includes(h);
      const slot = parseInt(resolve(h).slot, 16);
      const [ks, kits] = _active(lt, who);
      const wantRows = new Set(), drop = new Set();
      rows.forEach(([ih, sl, f], i) => {
        if (ih === h && sl === slot) wantRows.add(i);                  // the wardrobe row only
        if (on && sl === slot && ih !== h && f) drop.add(i);
      });
      let did = false;
      for (const i of [...new Set([...wantRows, ...drop])].sort((a, z) => a - z)) {
        const nw = wantRows.has(i) && on;
        if (rows[i][2] !== nw) {
          it = je.put(it, _items_path(nth, i), nw ? 'true' : 'false');
          rows[i] = [rows[i][0], rows[i][1], nw];
          did = true;
        }
      }
      const gone = kits.map(([k]) => k).filter((k) => (k === h && !on) || (on && k !== h && _kit_slot(k, rowmap) === slot));
      removed[who] ??= new Set();
      for (const k of gone) removed[who].add(k);
      const have = kits.some(([k]) => k === h);
      if (gone.length || (on && !have)) {
        const keep = kits.filter(([k]) => !gone.includes(k)).map(([, [a, z]]) => lt.slice(a, z));
        if (on && !have) {
          const [st] = state_for(evT, who, h, slot, rowmap);
          if (st === null) throw new fl.FeatureError('unknown_state');
          keep.push(`{"${K_KIT}":{"$data":"0x${hx(h)}"},"${K_STATE}":{"$data":"0x${hx(st)}"}}`);
        }
        lt = lt.slice(0, ks[0]) + '[' + keep.join(',') + ']' + lt.slice(ks[1]);
        did = true;
      }
      const r = resolve(h);
      if (!did) continue;
      const saved = OUTFIT_SLOTS.has(worn_slot(lt, who)) && Boolean(gone.length || (on && !have));   // the saved outfit worn changed
      log.push({ what: 'equip', label: `Garment ${on ? 'put on' : 'taken off'} (${P.NAME[who]}${saved ? ', in the saved outfit worn' : ''}): ${r.name || hx(h)}`,
        from: !on ? 'worn' : 'off', to: on ? 'worn' : 'off', character: who, hash: hx(h),
        slot: r.slotName || r.slot, verified: r.verified, savedOutfit: saved, replaced: gone.filter((k) => k !== h).map(hx) });
    }
  }
  if (lt === lt0 && it === it0) return [b, log];
  _verify(lt0, lt, it0, it, edit, removed);
  s.set_text(LOOKS, lt);
  s.set_text(money.SEC_INV, it);
  return [s.build(), log];
}

// Both sections still parse, and differ from the old ones only in the planned places: the same row counts and columns,
// flags only on the planned rows, and the active outfit's kits as planned.
export function _verify(lt0, lt, it0, it, edit, removed) {
  let a, z, ia, iz;
  try {
    a = loads(lt0); z = loads(lt);
    ia = loads(it0); iz = loads(it);
  } catch (e) {
    const err = new fl.FeatureError('verify_failed');
    err.cause = e;
    throw err;
  }
  const ka = _kitsjson(a), kz = _kitsjson(z);
  for (const who of WHO) {
    const c = edit[who];
    const old = ka[who], nw = kz[who];
    if (c === undefined) {
      if (!isDeepStrictEqual(old, nw)) throw new fl.FeatureError('verify_failed');
      continue;
    }
    const touched = new Set([...c.equip, ...c.unequip]);
    const gone = removed[who] || new Set();
    // every kit that is neither named nor planned to go (a same-slot conflict) survives, in order
    if (!isDeepStrictEqual(old.filter((k) => !touched.has(k[0]) && !gone.has(k[0])), nw.filter((k) => !touched.has(k[0])))) {
      throw new fl.FeatureError('verify_failed');
    }
    const newKits = nw.map((k) => k[0]);
    if (c.equip.some((h) => !newKits.includes(h)) || c.unequip.some((h) => newKits.includes(h))) throw new fl.FeatureError('verify_failed');
  }
  // everything outside the two arrays is identical: blank the arrays out and compare
  for (const doc of [a, z]) _blank(doc);
  for (const doc of [ia, iz]) {
    for (const inv of doc[fl.CODE][fl.key(money.SEC_INV)][P.K_INVENTORIES]) {
      if (isDict(inv) && isDict(inv[P.K_WARDROBE])) inv[P.K_WARDROBE][money.K_FLAG] = null;
    }
  }
  if (!isDeepStrictEqual(a, z) || !isDeepStrictEqual(ia, iz)) throw new fl.FeatureError('verify_failed');
  const ra = _flags(loads(it0)), rz = _flags(loads(it));
  for (const who of WHO) {
    const c = edit[who] || {};
    const touched = new Set([...(c.equip || []), ...(c.unequip || [])]);
    const slots = new Set((c.equip || []).map((h) => parseInt(resolve(h).slot, 16)));
    const n = Math.min(ra[who].length, rz[who].length);
    for (let k = 0; k < n; k++) {
      const [i, sl, f] = ra[who][k], [i2, sl2, f2] = rz[who][k];
      if (i !== i2 || sl !== sl2) throw new fl.FeatureError('verify_failed');
      if (f !== f2 && !touched.has(i) && !slots.has(sl)) throw new fl.FeatureError('verify_failed');
    }
  }
}

// {who: [[kit, state text]] of its active outfit}
export function _kitsjson(doc) {
  const out = {};
  const entries = doc[fl.CODE][fl.key(LOOKS)][K_OUTFITS];
  for (const who of WHO) {
    const e = entries.find((x) => x.$key === `0x${hx(P.OUTFIT_KEY[who])}`);
    const rec = e && e[K_SAVED].find((r) => r.$key === e[K_ACTIVE].$data);
    if (!rec) throw new fl.FeatureError('equip_layout');                // an entry or its active outfit is missing
    out[who] = rec[K_KITS].map((k) => [hexInt(k[K_KIT].$data), k[K_STATE].$data]);
  }
  return out;
}

export function _blank(doc) {
  const keys = WHO.map((w) => `0x${hx(P.OUTFIT_KEY[w])}`);
  for (const e of doc[fl.CODE][fl.key(LOOKS)][K_OUTFITS]) {
    if (keys.includes(e.$key)) {
      const act = e[K_ACTIVE].$data;
      for (const r of e[K_SAVED]) if (r.$key === act) r[K_KITS] = null;
    }
  }
}

export function _flags(doc) {
  const out = {};
  for (const inv of doc[fl.CODE][fl.key(money.SEC_INV)][P.K_INVENTORIES]) {
    const iid = isDict(inv) ? inv[P.K_INVENTORY_ID] : undefined;
    const who = Object.entries(P.INVENTORY_ID).find(([, i]) => isInt(iid) && u32(iid) === i)?.[0];
    if (who) {
      const w = inv[P.K_WARDROBE];
      const [its, sl, fg] = [money.K_ITEM, money.K_SLOT, money.K_FLAG].map((k) => money._data(w[k]));
      out[who] = its.map((i, k) => [u32(i), u32(sl[k]), fg[k]]);
    }
  }
  return out;
}
