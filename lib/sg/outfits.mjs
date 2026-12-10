// Port of NotHGM/save-garage engine/outfits.py (GPL-3.0, with the additional terms in NOTICE): copy bundled saved
// outfits into Lucia's and Jason's outfit slots, and clear or replace an outfit slot (the Wardrobe and gear section's
// Saved outfits part).
//
// WHERE THEY ARE (PlayerAppearance section 9653b39d): CodeSaveBlock / $0x9653b39d / PlayerSavedOutfits $0x32fe6867, two
// entries, Jason ($key 0x072b3ff4) then Lucia (0xd058819f), each with the same 11 keys. An entry's SavedOutfits
// $0x05d6ce7c holds 31 records, one per slot, in the same order in every save (outfitdata.SLOTS):
//   {"$key":"0x<slot>","$0xfb5bb20d":[<kit>,...],"$0x890aca98":[],"$0xce95106e":{"$data":"0x<label>"},"$0xd690d968":0}
//   <kit> = {"$0x65121749":{"$data":"0x<garment>"},"$0x3eaddcd7":{"$data":"0x<state>"}}
// 11 of the 31 are outfit slots (outfitdata.OUTFIT_SLOTS): the empty record or a named outfit. The other 20 are the
// game's own and never touched.
// LEFTOVERS: a record with a name but no garments (not the game's "Outfit", cbe62f7c) counts as an empty slot.
// THE 10-OUTFIT LIMIT: the game lists 10 of the 11; a1205245 (HIDDEN, the sixth) is never written into; an add never
// leaves more than 10 filled, a replace is always allowed.
// WHERE AN OUTFIT GOES: the slot a 'place' names, else the first empty listed outfit slot in the save's order; the record
// written is the source record with its $key set to that slot. An outfit already in any slot is 'has' and never written
// twice.
// WHAT IT CHANGES: (1) the catalogue garments of the outfits written that the character lacks go into its wardrobe first
// (items.apply); (2) a cleared outfit slot gets the empty record back; (3) each outfit's record is replaced in place,
// nothing re-serialised. The section is read back and verified. ActiveOutfitSlot (THE OUTFIT BEING WORN) is never
// cleared or replaced. UNKNOWN SLOTS (garments without a name, or an empty record with a flag) are listed, counted as in
// use, never written into, and may only be cleared. STORY OUTFITS are bundled outfits added one at a time ('all' leaves
// them out). Refusals: outfits_layout (.detail says which check), not_offered, bad_request, items.apply's, verify_failed.
//
// The car trunk tip (trunk_piece, mask_piece, trunk_ids, ...) and the armour tip (armour_piece, armour_ids) are display
// only: nothing written to a save reads them.
//
// JS shapes: a section's text is a latin1 string; _layout(t) -> {jason: Map<slot, [start, end]>, lucia: Map<...>};
// _slots(t, spans) -> Map<slot, record text> in the save's order; RECORD is anchored (Python's RECORD.fullmatch is
// RECORD.exec / RECORD.test).
import { isDeepStrictEqual } from 'node:util';
import * as fl from './featurelib.mjs';
import * as gamelabels from './gamelabels.mjs';
import * as guns from './guns.mjs';
import * as items from './items.mjs';
import * as money from './money.mjs';
import * as tryonpieces from './tryonpieces.mjs';
import { data } from './data.mjs';
import { ValueError, loads, textMemo } from './py.mjs';

const D = data('outfitdata');
const garmentdata = () => data('garmentdata');

export const FEATURE = 'outfits';
export const SEC = 0x9653b39d;
export const K_PLAYERS = '$0x32fe6867';                                 // PlayerSavedOutfits
export const K_OUTFITS = '$0x05d6ce7c';                                 // SavedOutfits
export const ENTRY_KEYS = ['$key', K_OUTFITS, '$0x6a7e136d', '$0x8272bc03', '$0x5e8a4ee1', '$0x65be54f8', '$0x80f2b967', '$0xcabbe057',
  '$0x86a96822', '$0xfb82c1d0', '$0x3d5b2169'];                         // $key, SavedOutfits, ActiveOutfitSlot, ... in every save
export const ENTRIES = [['jason', 0x072b3ff4], ['lucia', 0xd058819f]];   // the entries' order: player_jason, player_lucia
export const NAME = { lucia: 'Lucia', jason: 'Jason' };                 // guns.NAME
export const NTH = { lucia: 0, jason: 1 };                              // guns.NTH
export const ITEM_LIMIT = money.ITEM_LIMIT, ITEM_MAX = money.ITEM_MAX, ITEM_HEADROOM = money.ITEM_HEADROOM;
export const SLOTS = D.SLOTS.map((x) => parseInt(x, 16));
export const OUTFIT_SLOTS = new Set(D.OUTFIT_SLOTS.map((x) => parseInt(x, 16)));
export const OUTFIT_ORDER = SLOTS.filter((s) => OUTFIT_SLOTS.has(s));  // the outfit slots in the save's order
export const OUTFIT_LABEL = 0xcbe62f7c;                                 // "Outfit", the name the game gives an outfit a player saves
export const HIDDEN = 0xa1205245;                                       // the outfit slot the game's wardrobe doesn't list
export const LISTED = OUTFIT_ORDER.filter((s) => s !== HIDDEN);         // the 10 it lists, in the save's order
export const LIMIT = 10;                                                // the most saved outfits the game lists a character
export const BY_ID = Object.fromEntries(D.OUTFITS.map((o) => [o.id, o]));
export const ORDER = Object.fromEntries(ENTRIES.map(([who]) => [who, D.OUTFITS.filter((o) => o.who === who).map((o) => o.id)]));
// Outfits an earlier version offered and this one doesn't: {id: [character, name]}; a pick of one is left out with a note.
export const RETIRED = { 'l-ca6379ea': ['lucia', 'Officer XXX'] };     // taken out in 1.48.0
export const GEAR = ['weapon', 'weapon_kit', 'attachment', 'camo', 'finish'];   // ('weapon', 'weapon_kit') + items.PART_KINDS
const _KIT = '\\{"\\$0x65121749":\\{"\\$data":"0x[0-9a-f]{8}"\\},"\\$0x3eaddcd7":\\{"\\$data":"0x[0-9a-f]{8}"\\}\\}';
// Python's RECORD (used with fullmatch): anchored here
export const RECORD = new RegExp('^\\{"\\$key":"0x([0-9a-f]{8})","\\$0xfb5bb20d":\\[((?:' + _KIT + '(?:,' + _KIT + ')*)?)\\],'
  + '"\\$0x890aca98":\\[\\],"\\$0xce95106e":\\{"\\$data":"0x([0-9a-f]{8})"\\},"\\$0xd690d968":([0-9]+)\\}$');
export const KEY_LEN = '{"$key":"0x00000000"'.length;                   // a record's text up to its first comma: the slot key
const fullmatch = (rec) => RECORD.exec(rec);
// the errors Python catches as (SaveError, ValueError, KeyError, TypeError, IndexError): a section that isn't one we read
const _readErr = (e) => e instanceof money.SaveError || e instanceof ValueError || e instanceof TypeError || e instanceof RangeError
  || e instanceof SyntaxError;
const hex8 = (x) => fl.hexid(x);
const own = Object.prototype.hasOwnProperty;
const isDict = (x) => x !== null && typeof x === 'object' && !Array.isArray(x) && !(x instanceof Map) && !(x instanceof Set);
const pget = (o, k) => (o instanceof Map ? o.get(k) : o && own.call(o, k) ? o[k] : undefined);
const phas = (o, k) => (o instanceof Map ? o.has(k) : !!o && own.call(o, k));

// ---------------------------------------------------------------- what Saved Outfits takes off: the car trunk tip (1.53.0)
// Worn from Wardrobe > Saved Outfits the game takes masks and face covers off (PS5, 6 Dec 2026); a car trunk keeps them.
// Where the game keeps a trunk outfit isn't known, so Save Garage only says which pieces need one.
export const TRUNK_SLOT = 0x31ef8d0c;                                   // slotid_wardrobe_headwear_03: masks and face covers
export const TRUNK_KINDS = /^(?:masks[a-z]*|wrapbalaclava|wrapneckgaiter|wrapbandana|backpacktank)$/;   // internal name kinds
// costume pieces with no internal name known (the black surgical mask, the two Cartel Heist neck gaiters) and the
// try-on pieces' masks (tryonpieces.TRUNK)
let _trunkCostume, _noTrunkModels;
export const TRUNK_COSTUME_ = () => (_trunkCostume ??= new Set([0x6fa0a94b, 0x796bab68, 0xcbab7572, ...[...tryonpieces.TRUNK].map(Number)]));
// 1.55.0: the models of the try-on pieces without the tip (the mascot heads)
export const NO_TRUNK_MODELS_ = () => (_noTrunkModels ??= new Set(tryonpieces.PIECES.filter((p) => !p.trunk).map((p) => p.model)));

const toInt = (g) => (typeof g === 'string' ? parseInt(g, 16) : g);

// [kind, model]: a garment's internal name kind (garment_s01_<kind>_...) from the catalogue, the hashed names or the bundled
// outfit names, else its try-on piece's or garment family's model kind; [null, null] when none is known.
export function _kind(g) {
  const h = hex8(g);
  const e = items.ITEMS.get(g) || {};
  const name = e.n || (pget(garmentdata().FOUND, h) || [null])[0] || pget(D.NAMES, h) || '';
  let m = /^garment_s01_([a-z]+)_/.exec(name);
  if (m) return [m[1], null];
  const p = pget(tryonpieces.BY_ID, h);
  if (p) return [p.model.split('_')[0], p.model];
  const fp = items.FAMILIES_PAGE_();
  const v = pget(fp.vars, h);
  m = v ? /^[LJ]:(([a-z]+)_(?:fr1|mr1)_\d{3})/.exec(fp.keys[v[0]]) : null;
  return m ? [m[2], m[1]] : [null, null];
}

// Whether Saved Outfits takes this garment (int or hex) off and a car trunk keeps it.
export function trunk_piece(g) {
  g = toInt(g);
  if (TRUNK_COSTUME_().has(g)) return true;
  if (phas(tryonpieces.BY_ID, hex8(g))) return false;                  // a try-on piece without the tip
  const e = items.ITEMS.get(g) || {};
  if (e.s && parseInt(e.s, 16) === TRUNK_SLOT) return true;
  const [kind, model] = _kind(g);
  return Boolean(kind && TRUNK_KINDS.test(kind) && !NO_TRUNK_MODELS_().has(model));
}

// Whether this garment (int or hex) is a mask or face cover the trunk tip is for: a trunk_piece that isn't an air tank.
export function mask_piece(g) {
  g = toInt(g);
  return trunk_piece(g) && _kind(g)[0] !== 'backpacktank';
}

// The garments (hex) of an outfit's kits ([garment, state] pairs or garments, int or hex) that trunk_piece names.
export function trunk_pieces(kits) {
  const out = [];
  for (const k of kits) {
    const g = Array.isArray(k) ? k[0] : k;
    const h = typeof g === 'string' ? g : hex8(g);
    if (trunk_piece(h) && !out.includes(h)) out.push(h);
  }
  return out;
}

let _TRUNK_IDS = null, _MASK_IDS = null, _ARMOUR_IDS = null;
function _candidates(withCostume) {
  const fp = items.FAMILIES_PAGE_();
  const vars = fp.vars instanceof Map ? [...fp.vars.keys()] : Object.keys(fp.vars);
  const cand = new Set([...items.ITEMS.keys(), ...Object.keys(garmentdata().FOUND).map((x) => parseInt(x, 16)),
    ...Object.keys(D.NAMES).map((x) => parseInt(x, 16)), ...(withCostume ? TRUNK_COSTUME_() : []), ...vars.map((x) => parseInt(x, 16))]);
  return [...cand];
}
// Every known garment (hex, sorted) trunk_piece names (for the Outfit editor).
export function trunk_ids() {
  if (_TRUNK_IDS === null) _TRUNK_IDS = _candidates(true).filter((g) => trunk_piece(g)).map(hex8).sort();
  return _TRUNK_IDS;
}
// The trunk_ids that are masks or face covers (mask_piece).
export function mask_ids() {
  if (_MASK_IDS === null) _MASK_IDS = trunk_ids().filter((h) => mask_piece(h));
  return _MASK_IDS;
}

// ARMOUR TIP (1.56.0): torso armour other than the vest the shop sells (armortorso*, not armortorsomilitary). Display only.
export function armour_piece(g) {
  g = toInt(g);
  const [kind] = _kind(g);
  return Boolean(kind && kind.startsWith('armortorso') && kind !== 'armortorsomilitary');
}
// Every known garment (hex, sorted) armour_piece names (the same candidates as trunk_ids).
export function armour_ids() {
  if (_ARMOUR_IDS === null) _ARMOUR_IDS = _candidates(false).filter((g) => armour_piece(g)).map(hex8).sort();
  return _ARMOUR_IDS;
}

// A SavedOutfits record as the game writes it: kits [[garment, state]], all hashes as ints.
export function record_text(slot, kits, label, flag) {
  const k = kits.map(([g, s]) => `{"$0x65121749":{"$data":"0x${hex8(g)}"},"$0x3eaddcd7":{"$data":"0x${hex8(s)}"}}`).join(',');
  return `{"$key":"0x${hex8(slot)}","$0xfb5bb20d":[` + k + `],"$0x890aca98":[],"$0xce95106e":{"$data":"0x${hex8(label)}"},"$0xd690d968":${Math.trunc(flag)}}`;
}
export const empty_text = (slot) => record_text(slot, [], 0, 0);

// The source record of an outfit (an outfitdata.OUTFITS entry), with the key of slot (an int) when it goes elsewhere.
export function outfit_text(o, slot = null) {
  return record_text(slot === null || slot === undefined ? parseInt(o.slot, 16) : slot, o.kits.map(([g, s]) => [parseInt(g, 16), parseInt(s, 16)]),
    parseInt(o.label, 16), o.flag);
}

// A record's text after its slot key: what it holds, wherever it is.
export const _body = (rec) => rec.slice(KEY_LEN);

// The garment's catalogue entry when it is clothing the Wardrobe adds to this character, else null.
export function _catalog(g, who) {
  const e = items.ITEMS.get(parseInt(g, 16));
  return e && e.c.includes(items.WHO_CODE[who]) && !GEAR.includes(e.k) ? e : null;
}

// ---------------------------------------------------------------- the layout
// A slot as the page names it: "outfit slot 6 (a1205245)", else "game slot 1116fccb".
export function slot_words(slot) {
  if (OUTFIT_SLOTS.has(slot)) return `outfit slot ${OUTFIT_ORDER.indexOf(slot) + 1} (${hex8(slot)})`;
  return `game slot ${hex8(slot)}`;
}

// Whether an outfit slot's record is one Save Garage doesn't know (UNKNOWN SLOTS): the game's record shape, but garments
// with no WardrobeName, or no garments, no name and a flag.
export function _unknown(rec) {
  const m = fullmatch(rec);
  if (!m || m[3] !== '00000000') return false;
  return Boolean(m[2]) || m[4] !== '0';
}

const KITS_RE = /"\$0x65121749":\{"\$data":"0x([0-9a-f]{8})"\},"\$0x3eaddcd7":\{"\$data":"0x([0-9a-f]{8})"\}/g;
export const _KITS = KITS_RE;
const findKits = (s) => [...s.matchAll(KITS_RE)].map((m) => [m[1], m[2]]);

// Map<slot, the number of garments its record holds> of one character's outfit slots (Map<slot, record>) Save Garage
// doesn't know (UNKNOWN SLOTS).
export function unknown_slots(recs) {
  const out = new Map();
  for (const [slot, rec] of recs) if (_unknown(rec)) out.set(slot, findKits(rec).length);
  return out;
}

// outfits_layout, with detail saying which expectation the save broke.
export const _bad = (detail) => new fl.FeatureError('outfits_layout', detail);

// {who: Map<slot, [start, end] of its record>} in the section text t, after every check (outfits_layout otherwise).
function _layout_(t) {
  try {
    let s;
    try {
      [s] = fl.walk(t, fl.CODE, fl.key(SEC), K_PLAYERS);
    } catch (e) {
      throw _bad('PlayerSavedOutfits ($0x32fe6867) is not in the PlayerAppearance section: this save has no saved-outfit data yet '
        + '(or the game wrote it in another layout)');
    }
    const entries = fl.elements(t, s);
    if (entries.length !== ENTRIES.length) throw _bad(`PlayerSavedOutfits holds ${entries.length} character entries, expected ${ENTRIES.length} (Jason, Lucia)`);
    const out = {};
    for (let n = 0; n < ENTRIES.length; n++) {
      const [who, h] = ENTRIES[n], [a] = entries[n];
      const mem = fl.members(t, a);
      const keys = mem.map(([k]) => k);
      if (keys.length !== ENTRY_KEYS.length || keys.some((k, i) => k !== ENTRY_KEYS[i])) {
        const extra = keys.filter((k) => !ENTRY_KEYS.includes(k)), lack = ENTRY_KEYS.filter((k) => !keys.includes(k));
        throw _bad(`${who}: the entry has keys ${extra.length ? pyList(extra) : 'in another order'}, expected ${lack.length ? pyList(lack) : 'the same keys'}`);
      }
      if (t.slice(mem[0][1], mem[0][2]) !== `"0x${hex8(h)}"`) throw _bad(`${who}: the entries are not in the order Jason, Lucia`);
      const recs = fl.elements(t, mem[1][1]);
      if (recs.length !== SLOTS.length) throw _bad(`${who}: ${recs.length} saved-outfit slots, expected ${SLOTS.length}`);
      const spans = new Map();
      for (let i = 0; i < SLOTS.length; i++) {
        const slot = SLOTS[i], [ra, rz] = recs[i];
        const m = fullmatch(t.slice(ra, rz));
        if (!m) throw _bad(`${who}: ${slot_words(slot)} is not a record of the expected shape (kits, WardrobeName, flag)`);
        if (parseInt(m[1], 16) !== slot) throw _bad(`${who}: slot ${m[1]} is where ${slot_words(slot)} was expected (the slots are in another order)`);
        const kits = Boolean(m[2]), named = m[3] !== '00000000';
        // an outfit slot holding garments without a name, or an empty record with a flag: that slot alone (UNKNOWN SLOTS)
        if (!OUTFIT_SLOTS.has(slot) && named) throw _bad(`${who}: game slot ${hex8(slot)} is named (this save uses a slot Save Garage treats as the game's own)`);
        if (!OUTFIT_SLOTS.has(slot) && !kits && !named && m[4] !== '0') throw _bad(`${who}: game slot ${hex8(slot)} is empty but its flag is set`);
        spans.set(slot, [ra, rz]);
      }
      out[who] = spans;
    }
    return out;
  } catch (e) {
    if (e instanceof fl.FeatureError && 'detail' in e) throw e;
    throw new fl.FeatureError('outfits_layout', `the section could not be read (${e?.constructor?.name || 'Error'})`);
  }
}
const pyList = (xs) => `[${xs.map((x) => `'${x}'`).join(', ')}]`;
// 1.53.0 (speed): the layout of a text seen a moment ago, handed out as a copy
const _layoutMemo = textMemo(_layout_);
export const _layout = (t) => {
  const spans = _layoutMemo(t);
  return Object.fromEntries(Object.entries(spans).map(([who, v]) => [who, new Map(v)]));
};

// One character's outfit slots: Map<slot, record text>, in the save's order.
export function _slots(t, spans) {
  return new Map(OUTFIT_ORDER.map((slot) => { const [a, z] = spans.get(slot); return [slot, t.slice(a, z)]; }));
}

// The outfit slot holding this outfit (its record, whatever the key), or null.
export function _at(recs, o) {
  const body = _body(outfit_text(o));
  for (const [slot, rec] of recs) if (_body(rec) === body) return slot;
  return null;
}

// Whether a record is a leftover: named, but no garments and not the game's "Outfit".
export function _leftover(slot, rec) {
  const m = fullmatch(rec);
  return Boolean(m) && !m[2] && m[3] !== '00000000' && m[3] !== hex8(OUTFIT_LABEL);
}

// Whether an outfit slot is free for an outfit: the empty record, or a leftover.
export const _vacant = (slot, rec) => rec === empty_text(slot) || _leftover(slot, rec);

// {who: the slot (int) its ActiveOutfitSlot names} in the section text t (THE OUTFIT BEING WORN).
export function _worn(t) {
  const out = {};
  for (const e of loads(t)[fl.CODE][fl.key(SEC)][K_PLAYERS]) {
    for (const [who, h] of ENTRIES) if (e.$key === `0x${hex8(h)}`) out[who] = parseInt(e[ENTRY_KEYS[2]].$data, 16);
  }
  return out;
}

// How many of one character's outfit slots hold an outfit (neither the empty record nor a leftover).
export function _in_use(recs) {
  let n = 0;
  for (const [slot, rec] of recs) if (!_vacant(slot, rec)) n++;
  return n;
}

// a WardrobeName's words: a bundled outfit's name, else none
export const LABEL_NAMES = new Map();
for (const o of D.OUTFITS) if (o.name && !LABEL_NAMES.has(parseInt(o.label, 16))) LABEL_NAMES.set(parseInt(o.label, 16), o.name);

// The words the game shows for an outfit's WardrobeName (display only), or null.
export function label_name(label) {
  if (label === OUTFIT_LABEL) return 'Outfit';
  return LABEL_NAMES.get(label) || gamelabels.OWNER_LABELS.get(label) || null;
}

// [label, flag, [[garment hex, state hex]]] of a record outfits accepts (RECORD), else [null, null, []].
export function _what(rec) {
  const m = fullmatch(rec);
  if (!m) return [null, null, []];
  return [parseInt(m[3], 16), parseInt(m[4], 10), findKits(m[2] || '')];
}

// 'has', 'add' (a listed outfit slot is empty and fewer than LIMIT are filled) or 'slot_in_use'.
export function _state(recs, o) {
  if (_at(recs, o) !== null) return 'has';
  const room = _in_use(recs) < LIMIT && LISTED.some((slot) => _vacant(slot, recs.get(slot)));
  return room ? 'add' : 'slot_in_use';
}

// Where one character's outfits go. recs: Map<slot, record>; adds: outfit ids in outfitdata's order; clears: slots to
// empty; places: {id: slot}. -> [Map<slot, the record it should hold>, {id: state}, {id: slot}].
export function _plan(recs, adds, clears, places) {
  clears = [...clears];
  const target = new Map(clears.map((slot) => [slot, empty_text(slot)]));
  const vacant = OUTFIT_ORDER.filter((slot) => clears.includes(slot) || _vacant(slot, recs.get(slot)));   // leftovers too
  const odd = unknown_slots(recs);                                     // UNKNOWN SLOTS: cleared at most, never written into
  const free = vacant.filter((slot) => slot !== HIDDEN && !odd.has(slot));   // where an outfit may go: a listed slot
  const held = new Set();
  for (const [slot, rec] of recs) if (!clears.includes(slot) && !_vacant(slot, rec)) held.add(_body(rec));   // what stays
  const states = {}, where = {}, chosen = new Set(Object.values(places));
  let filled = OUTFIT_ORDER.length - vacant.length;                    // the slots that stay in use, HIDDEN included
  const put = (i, slot) => {
    const o = BY_ID[i];
    free.splice(free.indexOf(slot), 1);
    filled += 1;
    held.add(_body(outfit_text(o)));
    target.set(slot, outfit_text(o, slot));
    states[i] = 'add'; where[i] = slot;
  };
  for (const i of adds.filter((x) => own.call(places, x))) {          // 1. the player's places
    const slot = places[i];
    const replace = !_vacant(slot, recs.get(slot));                    // it held an outfit (it is free, so it is being cleared)
    if (held.has(_body(outfit_text(BY_ID[i])))) states[i] = 'has';
    else if (free.includes(slot) && (replace || filled < LIMIT)) put(i, slot);
    else states[i] = 'slot_in_use';
  }
  for (const i of adds.filter((x) => !own.call(places, x))) {         // 2. into the first free slot, while under the limit
    const avail = free.filter((s) => !chosen.has(s));
    if (held.has(_body(outfit_text(BY_ID[i])))) states[i] = 'has';
    else if (avail.length && filled < LIMIT) put(i, avail[0]);
    else states[i] = 'slot_in_use';
  }
  return [target, states, where];
}

// ---------------------------------------------------------------- read
// The outfits each character can be given, for the page (see the header): per character the room ('free', 'empty',
// 'inUse', 'over', 'leftovers', 'unknownSlots'), its outfits (state 'add' | 'has' | 'slot_in_use', 'at', garments with
// 'catalog' and 'owned', 'trunkPieces', ...), each of the 11 outfit slots ('outfitSlots') and the inventory's room.
export function read(b) {
  const s = new fl.Save(b);
  let detail = null, t, spans, problem;
  try {
    t = s.text(SEC);
    spans = _layout(t);
    problem = null;
  } catch (e) {
    if (!(e instanceof money.SaveError)) throw e;
    t = null; spans = null; problem = 'outfits_layout';
    detail = 'detail' in e ? e.detail : 'the PlayerAppearance section (9653b39d) is missing from this save';
  }
  let invs;
  try {
    [, invs] = guns._inventories(s.text(money.SEC_INV));
  } catch (e) {
    if (!_readErr(e)) throw e;
    invs = null;
  }
  const chars = [];
  for (const [who, name, nth] of items.CHARACTERS) {
    const c = { key: who, name, problem, problemDetail: detail, itemsProblem: null, items: null, itemsFree: null,
      free: null, empty: null, inUse: null, over: null, leftovers: null, unknownSlots: null, outfitSlots: null, outfits: [] };
    let have = null;
    try {
      if (invs === null) throw new fl.FeatureError('items_layout');
      const st = new items._State(invs[nth], who);
      have = st.have;
      c.items = st.view.items.length;
      c.itemsFree = money.item_cap(c.items, ITEM_MAX, ITEM_HEADROOM) - c.items;
    } catch (e) {
      if (!(e instanceof fl.FeatureError)) throw e;
      c.itemsProblem = e.code;
    }
    const recs = spans ? _slots(t, spans[who]) : null;
    const worn = recs ? _worn(t)[who] : null;
    let empty, leftover, odd;
    if (recs) {
      empty = new Set([...recs].filter(([slot, rec]) => _vacant(slot, rec)).map(([slot]) => slot));   // leftovers too
      leftover = new Set([...recs].filter(([slot, rec]) => _leftover(slot, rec)).map(([slot]) => slot));
      c.inUse = OUTFIT_SLOTS.size - empty.size;
      c.empty = empty.size - (empty.has(HIDDEN) ? 1 : 0);              // empty: listed slots only
      c.leftovers = leftover.size;
      c.free = Math.max(0, Math.min(c.empty, LIMIT - c.inUse));        // THE 10-OUTFIT LIMIT: the room an add may fill
      c.over = c.inUse > LIMIT;
      odd = unknown_slots(recs);                                       // UNKNOWN SLOTS: listed, left alone, clearable
      c.unknownSlots = [...odd].map(([slot, n]) => ({ slot: hex8(slot), number: OUTFIT_ORDER.indexOf(slot) + 1, pieces: n }));
    }
    ORDER[who].forEach((oid, k) => {
      const n = k + 1, o = BY_ID[oid];
      const garments = o.kits.map(([g, st_]) => ({ id: g, state: st_, catalog: _catalog(g, who) !== null,
        owned: have === null ? null : have.has(parseInt(g, 16)), n: pget(D.NAMES, g) ?? null }));
      const at = recs ? _at(recs, o) : null;
      const extra = o.story ? { story: true, title: o.title, group: o.group, mission: o.mission, chapter: o.chapter, grade: o.grade,
        look: o.look, descIds: o.descIds, descWords: o.descWords, storyNumber: o.number }
        : o.group ? { group: o.group, chapter: o.chapter ?? null } : {};
      c.outfits.push({ id: oid, name: o.name, variant: o.variant ?? null, number: n, label: o.label, flag: o.flag,
        slot: o.slot, src: o.src, tested: o.src === 'leonida' || Boolean(o.tested), notes: [...(o.notes || [])],
        gameOutfit: o.gameOutfit ?? null, ...extra, state: recs ? _state(recs, o) : null, at: at === null ? null : hex8(at),
        trunkPieces: trunk_pieces(o.kits), garments });
    });
    if (recs) {                                                        // each outfit slot's occupancy, for the clear/replace controls
      const hasBySlot = {};
      for (const o of c.outfits) if (o.at !== null && !own.call(hasBySlot, o.at)) hasBySlot[o.at] = o.id;
      c.outfitSlots = OUTFIT_ORDER.map((slot, k) => {
        const [label, flag, kits] = _what(recs.get(slot));
        return { slot: hex8(slot), number: k + 1, empty: empty.has(slot), has: hasBySlot[hex8(slot)] ?? null,
          listed: slot !== HIDDEN, leftover: leftover.has(slot), worn: slot === worn, unknown: odd.has(slot), pieces: kits.length,
          label: label === null ? null : hex8(label), labelName: label ? label_name(label) : null, flag,
          trunkPieces: trunk_pieces(kits), kits: kits.map(([g, st]) => ({ id: g, state: st })) };
      });
    }
    chars.push(c);
  }
  return { feature: FEATURE, characters: chars, types: D.TYPES, slots: OUTFIT_SLOTS.size, limit: LIMIT, itemLimit: ITEM_LIMIT,
    itemMax: ITEM_MAX, itemSeen: money.ITEM_SEEN, itemHeadroom: ITEM_HEADROOM, risk: 'experimental' };
}

// ---------------------------------------------------------------- apply
// int(sk, 16) as Python reads it: whitespace, a sign, an optional 0x, digits with single underscores between
function pyHex(sk) {
  const m = /^\s*([+-]?)(0[xX]_?)?([0-9a-fA-F](?:_?[0-9a-fA-F])*)\s*$/.exec(sk);
  if (!m) return null;
  const v = parseInt(m[3].replace(/_/g, ''), 16);
  return m[1] === '-' ? -v : v;
}
// An outfit slot key as the edit gives it (8 hex digits, '0x' optional) -> int; bad_request or not_offered.
export function _slot_key(sk) {
  if (typeof sk !== 'string') throw new fl.FeatureError('bad_request');
  const si = pyHex(sk);
  if (si === null) throw new fl.FeatureError('bad_request');
  if (!OUTFIT_SLOTS.has(si)) throw new fl.FeatureError('not_offered');
  return si;
}

const outfitWords = (o, x) => (o ? `'${o.name || 'Outfit'}' (${x})` : x);

// The Saved-outfits edit -> [{who: [ids to add, in outfitdata's order]}, {who: [slots to clear]}, {who: {id: slot}}].
// Per character: [ids] | 'all', or {add: [ids] | 'all', clear: [slot keys], place: {id: slot key}}.
export function _choice(choice) {
  if (!isDict(choice) || Object.keys(choice).some((k) => !own.call(ORDER, k))) throw new fl.FeatureError('bad_request');
  const adds = {}, clears = {}, places = {};
  for (const who of ['lucia', 'jason']) {                              // Lucia, then Jason
    const spec = own.call(choice, who) ? choice[who] : null;
    if (spec === null || spec === undefined) continue;
    let add, clear, place;
    if (isDict(spec)) {
      if (Object.keys(spec).some((k) => !['add', 'clear', 'place'].includes(k))) throw new fl.FeatureError('bad_request');
      add = spec.add ?? null; clear = spec.clear ?? null; place = spec.place ?? null;
    } else {
      add = spec; clear = null; place = null;
    }
    let ids = [];
    if (add === 'all') {
      ids = ORDER[who].filter((i) => !BY_ID[i].story);                 // the story outfits only one by one
    } else if (add !== null) {
      if (!Array.isArray(add) || !add.every((x) => typeof x === 'string')) throw new fl.FeatureError('bad_request');
      for (const x of add) {
        if (own.call(RETIRED, x) && RETIRED[x][0] === who) continue;   // no longer offered: left out (retired_picks)
        const o = own.call(BY_ID, x) ? BY_ID[x] : null;
        if ((o ? o.who : null) !== who) throw new fl.FeatureError('not_offered', `Saved outfit ${outfitWords(o, x)} can't be given to ${NAME[who]}`);
      }
      const want = new Set(add);
      ids = ORDER[who].filter((i) => want.has(i));
    }
    if (ids.length) adds[who] = ids;
    if (clear !== null) {
      if (!Array.isArray(clear)) throw new fl.FeatureError('bad_request');
      const slots = clear.map(_slot_key);
      if (slots.length) clears[who] = [...new Set(slots)].sort((a, b) => OUTFIT_ORDER.indexOf(a) - OUTFIT_ORDER.indexOf(b));
    }
    if (place !== null) {
      if (!isDict(place)) throw new fl.FeatureError('bad_request');
      const pl = {};
      for (const [i, sk] of Object.entries(place)) if (!own.call(RETIRED, i)) pl[i] = _slot_key(sk);
      const hid = Object.entries(pl).filter(([, sk]) => sk === HIDDEN).map(([i]) => i);
      if (hid.length) {
        const o = own.call(BY_ID, hid[0]) ? BY_ID[hid[0]] : null;
        throw new fl.FeatureError('not_offered', `Saved outfit ${outfitWords(o, hid[0])} can't go in outfit slot 0x${hex8(HIDDEN)}, which the game's wardrobe doesn't list`);
      }
      const keys = Object.keys(pl);
      if (keys.some((i) => !ids.includes(i)) || new Set(Object.values(pl)).size !== keys.length) throw new fl.FeatureError('bad_request');
      if (keys.length) places[who] = pl;
    }
  }
  return [adds, clears, places];
}

// The picks in a Saved-outfits edit that are no longer offered (RETIRED), {who: [names]}; {} when none.
export function retired_picks(choice) {
  const out = {};
  if (!isDict(choice)) return out;
  for (const [who, spec] of Object.entries(choice)) {
    const add = isDict(spec) ? spec.add : spec;
    if (Array.isArray(add)) {
      const names = add.filter((x) => typeof x === 'string' && own.call(RETIRED, x) && RETIRED[x][0] === who).map((x) => RETIRED[x][1]);
      if (names.length) out[who] = names;
    }
  }
  return out;
}

// What applying choice's adds to save b would do with each outfit: [[[who, id]], ['add' | 'has' | 'slot_in_use']].
export function classify(b, choice) {
  const [adds] = _choice(choice);
  const entries = Object.keys(adds).sort((a, c) => NTH[a] - NTH[c]).flatMap((who) => adds[who].map((i) => [who, i]));
  if (!entries.length) return [entries, []];
  const t = new fl.Save(b).text(SEC);
  const spans = _layout(t);
  const states = {};
  for (const who of Object.keys(adds)) states[who] = _plan(_slots(t, spans[who]), adds[who], [], {})[1];
  return [entries, entries.map(([who, i]) => states[who][i])];
}

// The section read back: laid out as before, and the old one with exactly the planned slot records replaced.
// writes: {who: Map<slot, record>}.
export function _verify(t, t2, writes) {
  const spans = _layout(t2);
  const old = loads(t), nw = loads(t2);
  const entries = old[fl.CODE][fl.key(SEC)][K_PLAYERS];
  for (const [who, h] of ENTRIES) {
    const e = entries.find((x) => x.$key === `0x${hex8(h)}`);
    for (const [slot, rec] of writes[who] || new Map()) {
      if (!OUTFIT_SLOTS.has(slot)) throw new fl.FeatureError('verify_failed');
      e[K_OUTFITS][SLOTS.indexOf(slot)] = loads(rec);
      const [a, z] = spans[who].get(slot);
      if (t2.slice(a, z) !== rec) throw new fl.FeatureError('verify_failed');
    }
  }
  if (!isDeepStrictEqual(nw, old)) throw new fl.FeatureError('verify_failed');
}

// choice: per character ('lucia', 'jason') [outfit ids] | 'all', or {add: [ids] | 'all', clear: [slot keys],
// place: {id: slot key}} -> [new Buffer, log]. Clears go before adds (clear + place = replace).
export function apply(b, choice) {
  const [adds, clears, places] = _choice(choice);
  if (!Object.keys(adds).length && !Object.keys(clears).length) return [b, []];
  const t0 = new fl.Save(b).text(SEC);
  const spans0 = _layout(t0);
  const worn = _worn(t0), kept = {};                                   // THE OUTFIT BEING WORN: never cleared or replaced
  for (const who of Object.keys(clears)) {
    if (clears[who].includes(worn[who])) {
      kept[who] = worn[who];
      clears[who] = clears[who].filter((sl) => sl !== worn[who]);
    }
  }
  // the records to actually rewrite, {who: Map<slot, new text>}: a write equal to the record there is dropped
  const writes = {}, added = [], oddCleared = {};
  const byNth = (a, c) => NTH[a] - NTH[c];
  for (const who of [...new Set([...Object.keys(adds), ...Object.keys(clears)])].sort(byNth)) {
    const recs = _slots(t0, spans0[who]);
    const cl = clears[who] || [];
    oddCleared[who] = [...unknown_slots(recs).keys()].filter((sl) => cl.includes(sl)).map(hex8).sort();
    const [target, , where] = _plan(recs, adds[who] || [], cl, places[who] || {});
    for (const [slot, rec] of target) if (rec !== recs.get(slot)) (writes[who] ??= new Map()).set(slot, rec);
    for (const [i, slot] of Object.entries(where)) if (target.get(slot) !== recs.get(slot)) added.push([who, BY_ID[i], slot]);
  }
  if (!Object.keys(writes).length) return [b, []];
  const logKept = Object.entries(kept).sort((a, c) => byNth(a[0], c[0])).map(([who, sl]) => ({ what: 'outfits',
    label: `Outfit slot ${hex8(sl)} kept: it is the outfit ${NAME[who]} is wearing`, from: '', to: 'kept', character: who, kept: hex8(sl) }));
  added.sort((x, y) => NTH[x[0]] - NTH[y[0]] || ORDER[x[0]].indexOf(x[1].id) - ORDER[y[0]].indexOf(y[1].id));
  // 1. the garments the Wardrobe can add for the outfits being written, through its own add path; refused, nothing written
  const plan = {}, need = {}, lacking = {};
  for (const [who, o] of added) (plan[who] ??= []).push(o);
  for (const [who, os] of Object.entries(plan)) {
    const gs = [];
    for (const o of os) for (const [g] of o.kits) if (_catalog(g, who) && !gs.includes(g)) gs.push(g);
    if (gs.length) need[who] = gs;
  }
  let log = [], b1 = b;
  if (Object.keys(need).length) {
    const [, invs] = guns._inventories(new fl.Save(b).text(money.SEC_INV));
    for (const [who, gs] of Object.entries(need)) {
      const st = new items._State(invs[NTH[who]], who);                // inventory_damaged or items_layout: refused
      const miss = gs.filter((g) => !st.have.has(parseInt(g, 16)));
      if (miss.length) lacking[who] = miss;
    }
    if (Object.keys(lacking).length) {
      let ilog;
      [b1, ilog] = items.apply(b, { add: Object.keys(lacking).sort(byNth).flatMap((who) => lacking[who].map((g) => ({ owner: who, item: g }))) });
      for (const x of ilog) if (x.what === 'items' && x.character) x.label = `Items added for saved outfits (${NAME[x.character]})`;
      log = log.concat(ilog);
    }
  }
  // 2. the records, rewritten in the section's text from the last to the first, so every span found stays put
  const s = new fl.Save(b1);
  const t = s.text(SEC);
  if (t !== t0) throw new fl.FeatureError('verify_failed');
  const spans = _layout(t);
  let t2 = t;
  const cuts = [];
  for (const [who, w] of Object.entries(writes)) for (const [slot, rec] of w) cuts.push([...spans[who].get(slot), rec]);
  cuts.sort((x, y) => y[0] - x[0]);
  for (const [a, z, nw] of cuts) t2 = t2.slice(0, a) + nw + t2.slice(z);
  _verify(t, t2, writes);
  s.set_text(SEC, t2);
  const out = s.build();
  let first = true;
  for (const who of [...new Set([...Object.keys(writes), ...Object.keys(plan)])].sort(byNth)) {
    const cleared = [...(writes[who] || new Map())].filter(([slot, rec]) => rec === empty_text(slot)).map(([slot]) => hex8(slot)).sort();
    if (cleared.length) {
      log.push({ what: 'outfits', label: `Saved outfit slots cleared (${NAME[who]})`, from: '', to: cleared.length, character: who, cleared,
        ...(oddCleared[who]?.length ? { unknownCleared: oddCleared[who] } : {}), ...(first ? { bytes: t2.length - t.length } : {}) });
      first = false;
    }
    const os = added.filter(([w]) => w === who).map(([, o, slot]) => [o, slot]);
    if (os.length) {
      const notitems = os.reduce((n, [o]) => n + o.kits.filter(([g]) => !_catalog(g, who)).length, 0);
      log.push({ what: 'outfits', label: `Saved outfits added (${NAME[who]})`, from: '', to: os.length, character: who,
        outfits: os.map(([o]) => o.id), names: os.map(([o]) => o.name), slots: os.map(([, slot]) => hex8(slot)),
        garments: os.reduce((n, [o]) => n + o.kits.length, 0), itemsAdded: (lacking[who] || []).length, notItems: notitems,
        ...(first ? { bytes: t2.length - t.length } : {}) });
      first = false;
    }
  }
  return [out, log.concat(logKept)];
}

