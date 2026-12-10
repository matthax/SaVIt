// Port of NotHGM/save-garage engine/player.py (GPL-3.0, with the additional terms in NOTICE): Lucia's and Jason's
// attributes, criminal profile and relationship, and full armour for the vest of a character who has none (the World
// tab). See player.py's docstring for the evidence behind every rule; the short form:
//
// WHAT IT CHANGES (each value is replaced in place after its old token is checked; everything else stays as written)
//   PlayerCharacter section 22a87829: attributeSet $0xdad204f6 holds one entry per character, found by its Name
//   $0xacec22be (joaat 'lucia' or 'jason'), with attributes $0x749dbb9e (int_array of 37) and the criminal profile
//   $0x177caa16 (a float); the breaking-point level $0x5a5b3473 next to it. The relationship $0xab1347a3 belongs to the
//   pair and sits next to relationshipScriptCap $0x41319109, relationshipScriptLowerCap $0xe32a3fbf, relationshipLevel
//   $0x650b110b, relationshipDisabled $0xa166f47a and relationshipLocked $0x5a51aa09.
//   PlayerAppearance section 9653b39d: PlayerSavedOutfits $0x32fe6867, one entry per character by $key (joaat
//   'player_lucia' / 'player_jason'), with ArmourParts $0x5e8a4ee1 (6 parts of fArmour $0x45b925e3, fMaxArmour
//   $0x9f8e2fa0 and $0x8034969a) and bCachedArmourValues $0x65be54f8; ActiveOutfitSlot $0x6a7e136d and SavedOutfits
//   $0x05d6ce7c (IncludedKits $0xfb5bb20d by KitName $0x65121749 and StateName $0x3eaddcd7).
//   * Special meter: attribute slot 24 raised to 100. Skills: slots 9, 10, 13, 15, 19, 20 and 35 raised to a chosen
//     value up to 99 (raise only; slot 14 is BodyWeight, written by levels.mjs).
//   * Criminal profile: -100 to +4, float32 with six decimals; six presets (PROFILES); the level 0..3 on its own
//     ('profileLevel'), or the override ('profileForce') that sets the level back to 0 with a score.
//   * Relationship: within relationshipScriptLowerCap..relationshipScriptCap while not locked or disabled; the override
//     ('relationshipForce') clears both flags, sets the value to the cap and the level to REL_FORCE_LEVEL.
//   * Vest: part 1 becomes 150/150 and bCachedArmourValues true for a bare vest the character owns. Wear the vest:
//     EquippedFlags true on its wardrobe row and the vest appended to the IncludedKits of the outfit worn now. Remove
//     body armour (issue #95): every vest row out (items.remove_vests), the vest out of the outfit worn now, every
//     armour part 0/0 and bCachedArmourValues false; verified against the expected parsed payload before it is kept.
// REFUSED (FeatureError, nothing written): attributes_layout, relationship_locked, relationship_disabled, no_vest,
//   out_of_range, bad_value, bad_request, layout_changed, verify_failed, profile_not_held; for removing body armour
//   also armour_layout and inventory_damaged.
import { createRequire } from 'node:module';
import * as fl from './featurelib.mjs';
import * as je from './jsonedit.mjs';
import * as money from './money.mjs';
import { loads, fmt6, tkey, u32 } from './py.mjs';

const _req = createRequire(import.meta.url);
const items = () => _req('./items.mjs');          // the vest garments and the row removal live with the inventory code

export const FEATURE = 'player';
export const CHAR = 0x22a87829, LOOKS = 0x9653b39d;
export const K_SETS = '$0xdad204f6', K_NAME = '$0xacec22be', K_ATTRS = '$0x749dbb9e', K_PROFILE = '$0x177caa16';
export const K_REL = '$0xab1347a3', K_REL_CAP = '$0x41319109', K_REL_LOW = '$0xe32a3fbf', K_REL_LEVEL = '$0x650b110b';
export const K_REL_OFF = '$0xa166f47a', K_REL_LOCKED = '$0x5a51aa09';
export const K_OUTFITS = '$0x32fe6867', K_PARTS = '$0x5e8a4ee1', K_ARMOUR = '$0x45b925e3', K_MAX = '$0x9f8e2fa0',
  K_PART_FLAG = '$0x8034969a', K_CACHED = '$0x65be54f8';
// ActiveOutfitSlot, SavedOutfits, IncludedKits and KitName: the kits of the outfit a character has on
export const K_ACTIVE = '$0x6a7e136d', K_SAVED = '$0x05d6ce7c', K_KITS = '$0xfb5bb20d', K_KIT = '$0x65121749';
export const K_KIT_STATE = '$0x3eaddcd7', KIT_BASE = 0x44e21c90;   // a kit's StateName; BASE is the state a worn garment's kit has
export const K_INVENTORIES = '$0x789bdd41', K_INVENTORY_ID = '$0x3e226822', K_WARDROBE = money.K_SUBLISTS[2];
export const CHARACTERS = [['lucia', 'Lucia'], ['jason', 'Jason']];
export const NAME = Object.fromEntries(CHARACTERS);
export const SET_NAME = { lucia: fl.joaat('lucia'), jason: fl.joaat('jason') };                     // attributeSet Name
export const OUTFIT_KEY = { lucia: fl.joaat('player_lucia'), jason: fl.joaat('player_jason') };     // PlayerSavedOutfits $key
export const INVENTORY_ID = { lucia: 0xc0000002, jason: 0xc0000003 };
export const VEST = { lucia: fl.joaat('garment_s01_armortorsomilitary_fr1_000_001'),
  jason: fl.joaat('garment_s01_armortorsomilitary_mr1_000_001') };
export const VEST_SLOT = fl.joaat('slotid_wardrobe_armor_torso');   // the vest's wardrobe row (a locker's vests are elsewhere)
export const N_ATTRS = 37;
export const METER_SLOT = 24, METER_FULL = 100;
export const SKILL_SLOTS = [9, 10, 13, 15, 19, 20, 35];
export const SKILL_MIN = 1, SKILL_MAX = 99;
export const SKILL_CHOICES = [60, 99];       // the most the game wrote in any save checked; what GarlicSaves writes
// never changed here, and read-only in the Save data browser: the four capacity bars, kept twice (growth.mjs sets them on
// the World tab, with their two stats rows), and the two running meters, which the game rewrites as it plays
export const CAPACITY_SLOTS = [0, 1, 2, 3, 30, 31, 32, 33], METER_SLOTS = [17, 23];
// BodyWeight (14) and the muscle slot (29): levels.mjs writes them with the body value on the World tab (THE LOOK)
export const BODY_SLOTS = [14, 29];
export const NEVER = [...CAPACITY_SLOTS, ...METER_SLOTS, ...BODY_SLOTS];
export const PROFILE_MIN = -100.0, PROFILE_MAX = 4.0, PROFILE_NEW_GAME = -25.0;
export const K_PROFILE_LEVEL = '$0x5a5b3473';                     // the criminal profile's breaking-point level, an int 0..3
export const PROFILE_FORCE_LEVEL = 0;      // a level without breaking points, as every save that was never irredeemable holds
export const PROFILE_LEVEL_MIN = 0, PROFILE_LEVEL_MAX = 3;   // 0 normal, 1 and 2 the breaking-point warnings, 3 Irredeemable
// The six profile presets the page offers, each [key, name, score, level, PS5-seen score range or null, PS5-tested].
export const PROFILES = [
  ['professional', 'Professional', 4.0, 0, [4.0, PROFILE_MAX], true],
  ['hardened', 'Hardened', -25.0, 0, [-27.0, -24.2], true],
  ['violent', 'Violent', -55.0, 0, null, false],
  ['psycho', 'Psycho', -100.0, 0, null, false],
  ['psycho_breaking', 'Psycho (Breaking Point)', -100.0, 2, null, false],
  ['irredeemable', 'Irredeemable', -100.0, 3, null, false],
];
export const REL_FORCE_LEVEL = 4;    // the top relationship level the game shows (4 of 4); the override maxes the value to the cap
export const N_PARTS = 6, VEST_PART = 1, VEST_ARMOUR = 150.0;
export const KEYS = ['lucia', 'jason', 'relationship', 'relationshipForce'];   // the World tab's edits handled here
export const CHAR_KEYS = ['meter', 'skills', 'profile', 'profileLevel', 'profileForce', 'vest', 'wearVest', 'removeVest'];
// why the Save data browser keeps the relationship's own fields read-only (see raw_rules)
export const STORY_LIMIT = 'set by the story to limit the relationship';
export const PROFILE_LEVEL_UNKNOWN = "the criminal profile's breaking points (3: Irredeemable): use the World tab";
export const CAPACITY_SET = 'use the World tab';                   // ... and the attributes' capacity bars and running meters
export const METER_RUNNING = 'the game updates this as you play';
export const REL_LOCKED = 'the story has locked the relationship at this point';
export const REL_OFF = 'the story has switched the relationship off at this point';

const _INT = /^-?(?:0|[1-9][0-9]*)$/;
const _FLOAT = /^-?[0-9]+\.[0-9]+$/;
const _HASH = /^"0x([0-9a-fA-F]{8})"$/;
const isDict = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isInt = (x) => (typeof x === 'number' && Number.isInteger(x)) || typeof x === 'bigint';
const sub = (t, span) => t.slice(span[0], span[1]);
const sameKeys = (m, keys) => { const k = Object.keys(m); return k.length === keys.length && keys.every((x) => x in m); };
// Python == on parsed JSON (dict order ignored, 1 == 1.0, BigInt and Number by value)
function jsonEq(a, b) {
  if (a === b) return true;
  if ((typeof a === 'number' || typeof a === 'bigint') && (typeof b === 'number' || typeof b === 'bigint')) {
    if (typeof a === 'bigint' || typeof b === 'bigint') return Number.isInteger(Number(a)) && Number.isInteger(Number(b)) && BigInt(a) === BigInt(b);
    return a === b;
  }
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => jsonEq(x, b[i]));
  if (isDict(a) && isDict(b)) {
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && jsonEq(a[k], b[k]));
  }
  return false;
}

// ---------------------------------------------------------------- finding the values
// {key: [start, end]} of the object at s. A repeated key is a layout this module doesn't know.
export function _spans(t, s) {
  const m = fl.members(t, s);
  const d = Object.create(null);
  for (const [k, vs, ve] of m) d[k] = [vs, ve];
  if (Object.keys(d).length !== m.length) throw new fl.FeatureError('layout_changed');
  return d;
}

// A typed hash {"$data":"0x2fe5af54"} or a "0x..." string -> int, else null.
export function _hash_of(t, span) {
  let [vs, ve] = span;
  if (t[vs] === '{') {
    const m = _spans(t, vs);
    if (!sameKeys(m, ['$data'])) return null;
    [vs, ve] = m.$data;
  }
  const g = _HASH.exec(t.slice(vs, ve));
  return g ? parseInt(g[1], 16) : null;
}

export function _root(t) {
  const [s] = fl.walk(t, fl.CODE, fl.key(CHAR));
  return _spans(t, s);
}

// {character: spans of its attribute set}. Exactly one set per character, or attributes_layout.
export function _sets(t, root) {
  if (!(K_SETS in root) || t[root[K_SETS][0]] !== '[') throw new fl.FeatureError('attributes_layout');
  const whoOf = new Map(Object.entries(SET_NAME).map(([who, h]) => [h, who]));
  const out = {};
  for (const [es] of fl.elements(t, root[K_SETS][0])) {
    if (t[es] !== '{') throw new fl.FeatureError('attributes_layout');
    const m = _spans(t, es);
    const who = K_NAME in m ? whoOf.get(_hash_of(t, m[K_NAME])) : undefined;
    if (who === undefined) continue;                     // a set for someone else is left alone
    if (who in out) throw new fl.FeatureError('attributes_layout');
    out[who] = m;
  }
  if (!sameKeys(out, Object.keys(SET_NAME))) throw new fl.FeatureError('attributes_layout');
  return out;
}

// [start of the int_array object, its 37 tokens], or attributes_layout.
export function _attributes(t, m) {
  if (!(K_ATTRS in m) || t[m[K_ATTRS][0]] !== '{') throw new fl.FeatureError('attributes_layout');
  const obj = m[K_ATTRS][0];
  const om = _spans(t, obj);
  if (sub(t, om.$content || [0, 0]) !== '"int_array"') throw new fl.FeatureError('attributes_layout');
  const [, toks] = fl.typed_values(t, obj);
  if (toks.length !== N_ATTRS || !toks.every((x) => _INT.test(x))) throw new fl.FeatureError('attributes_layout');
  return [obj, toks];
}

// [[start, end], token] of the criminal profile, or layout_changed.
export function _profile(t, m) {
  if (!(K_PROFILE in m) || !_FLOAT.test(sub(t, m[K_PROFILE]))) throw new fl.FeatureError('layout_changed');
  return [m[K_PROFILE], sub(t, m[K_PROFILE])];
}

// [{value, lowerCap, cap, level, locked, disabled}, span of the value], or layout_changed.
export function _relationship(t, root) {
  const out = {};
  for (const [k, name] of [[K_REL, 'value'], [K_REL_LOW, 'lowerCap'], [K_REL_CAP, 'cap'], [K_REL_LEVEL, 'level']]) {
    const tok = k in root ? sub(t, root[k]) : '';
    if (!_INT.test(tok)) throw new fl.FeatureError('layout_changed');
    out[name] = Number(tok);
  }
  for (const [k, name] of [[K_REL_LOCKED, 'locked'], [K_REL_OFF, 'disabled']]) {
    const tok = k in root ? sub(t, root[k]) : '';
    if (tok !== 'true' && tok !== 'false') throw new fl.FeatureError('layout_changed');
    out[name] = tok === 'true';
  }
  if (out.lowerCap > out.cap) throw new fl.FeatureError('layout_changed');
  return [out, root[K_REL]];
}

export const _rel_problem = (r) => (r.disabled ? 'relationship_disabled' : r.locked ? 'relationship_locked' : null);

// the SavedOutfits records of an entry m whose $key is its ActiveOutfitSlot -> [active, records]
function _activeRecords(t, m) {
  const active = _hash_of(t, m[K_ACTIVE]);
  const recs = fl.elements(t, m[K_SAVED][0]).map(([rs]) => _spans(t, rs)).filter((r) => '$key' in r && _hash_of(t, r.$key) === active);
  return [active, recs];
}

// Whether the vest is among the IncludedKits of the outfit a character has on, or null when that outfit can't be read.
export function _in_outfit(t, m, vest) {
  try {
    if (!(K_ACTIVE in m) || !(K_SAVED in m)) return null;
    const [active, recs] = _activeRecords(t, m);
    if (active === null || recs.length !== 1 || !(K_KITS in recs[0])) return null;
    const kits = fl.elements(t, recs[0][K_KITS][0]).map(([ks]) => _spans(t, ks));
    return kits.some((k) => K_KIT in k && _hash_of(t, k[K_KIT]) === vest);
  } catch (e) {
    if (e instanceof fl.FeatureError) return null;
    throw e;
  }
}

// {character: {parts: [spans of each armour part], cached: span of bCachedArmourValues, inOutfit: whether its vest is
// in the outfit it has on (null: can't tell)}}, or layout_changed.
export function _outfits(t) {
  const [s] = fl.walk(t, fl.CODE, fl.key(LOOKS), K_OUTFITS);
  if (t[s] !== '[') throw new fl.FeatureError('layout_changed');
  const whoOf = new Map(Object.entries(OUTFIT_KEY).map(([who, h]) => [h, who]));
  const out = {};
  for (const [es] of fl.elements(t, s)) {
    if (t[es] !== '{') throw new fl.FeatureError('layout_changed');
    const m = _spans(t, es);
    const who = '$key' in m ? whoOf.get(_hash_of(t, m.$key)) : undefined;
    if (who === undefined) continue;
    if (who in out || !(K_PARTS in m) || !(K_CACHED in m) || t[m[K_PARTS][0]] !== '[') throw new fl.FeatureError('layout_changed');
    const parts = [];
    for (const [ps] of fl.elements(t, m[K_PARTS][0])) {
      if (t[ps] !== '{') throw new fl.FeatureError('layout_changed');
      const pm = _spans(t, ps);
      if (!sameKeys(pm, [K_ARMOUR, K_MAX, K_PART_FLAG])) throw new fl.FeatureError('layout_changed');
      parts.push(pm);
    }
    out[who] = { parts, cached: m[K_CACHED], inOutfit: _in_outfit(t, m, VEST[who]) };
  }
  return out;
}

// ['worn' | 'stored' | 'can_add' | 'no_vest' | 'unknown', armour, its maximum] for one character: o is its saved outfit
// (_outfits), owns and on what _vests() says of its vest. The vest is worn when both marks the game sets for a worn
// vest are there: its wardrobe row equipped (on) and the vest in the outfit the character has on.
export function _vest_state(t, o, owns, on) {
  if (!o || o.parts.length !== N_PARTS) return ['unknown', null, null];
  const vals = [];
  for (const pm of o.parts) {
    const [a, mx, flag] = [K_ARMOUR, K_MAX, K_PART_FLAG].map((k) => sub(t, pm[k]));
    if (!(_FLOAT.test(a) && _FLOAT.test(mx)) || (flag !== 'true' && flag !== 'false')) return ['unknown', null, null];
    vals.push([parseFloat(a), parseFloat(mx), flag === 'true']);
  }
  const cached = sub(t, o.cached);
  const armour = vals.reduce((x, v) => x + v[0], 0), top = vals.reduce((x, v) => x + v[1], 0);
  if ((cached !== 'true' && cached !== 'false') || on === null || on === undefined || o.inOutfit === null || on !== o.inOutfit) {
    return ['unknown', armour, top];                    // half a worn vest, or one that can't be read: no save has shown it
  }
  const kept = vals.some((v) => v[0] || v[1]);
  if (on) return [kept ? 'worn' : 'unknown', armour, top];    // worn without an armour record: no save has shown it
  if (kept) return ['stored', armour, top];
  if (cached === 'true' || vals.some((v) => v[2])) return ['unknown', armour, top];   // bare but flagged: no save has shown it
  return [owns ? 'can_add' : 'no_vest', armour, top];
}

const whoByInventory = (iid) => (typeof iid === 'number' || typeof iid === 'bigint'
  ? Object.keys(INVENTORY_ID).find((w) => u32(iid) === INVENTORY_ID[w]) : undefined);
const isHash = (x) => typeof x === 'number' || typeof x === 'bigint';

// {character: [owns, on]} by InventoryId: whether its wardrobe list holds its vest garment, and whether the vest's
// wardrobe row (at slotid_wardrobe_armor_torso) has EquippedFlags true, null when that flag can't be read.
export function _vests(invTxt) {
  const invs = loads(invTxt)[fl.CODE][fl.key(money.SEC_INV)][K_INVENTORIES];
  const out = Object.fromEntries(Object.keys(INVENTORY_ID).map((w) => [w, [false, false]]));
  for (const inv of invs) {
    const who = whoByInventory(inv[K_INVENTORY_ID]);
    if (who) {
      const w = inv[K_WARDROBE] || {};
      const [its, slots, flags] = [money.K_ITEM, money.K_SLOT, money.K_FLAG].map((k) => money._data(w[k]));
      const vest = []; its.forEach((x, i) => { if (isHash(x) && u32(x) === VEST[who]) vest.push(i); });
      const rows = vest.filter((i) => i < slots.length && isHash(slots[i]) && u32(slots[i]) === VEST_SLOT);
      const known = rows.every((i) => i < flags.length && typeof flags[i] === 'boolean');
      out[who] = [vest.length > 0, known ? rows.some((i) => flags[i]) : null];
    }
  }
  return out;
}

// {character: [index of its Inventory in PlayerInventories, index of its vest's wardrobe row]}; null when there is no
// such row (a vest kept only in the locker, or none) or it can't be read.
export function _vest_rows(invTxt) {
  const out = Object.fromEntries(Object.keys(INVENTORY_ID).map((w) => [w, null]));
  let invs;
  try {
    invs = loads(invTxt)[fl.CODE][fl.key(money.SEC_INV)][K_INVENTORIES];
    if (!Array.isArray(invs)) throw new TypeError('not a list');
  } catch { return out; }
  invs.forEach((inv, nth) => {
    const who = isDict(inv) ? whoByInventory(inv[K_INVENTORY_ID]) : undefined;
    if (who === undefined) return;
    const w = inv[K_WARDROBE] || {};
    const [its, slots, flags] = [money.K_ITEM, money.K_SLOT, money.K_FLAG].map((k) => money._data(w[k]));
    for (let i = 0; i < its.length; i++) {
      const x = its[i];
      if (isHash(x) && u32(x) === VEST[who] && i < slots.length && isHash(slots[i]) && u32(slots[i]) === VEST_SLOT
        && i < flags.length && typeof flags[i] === 'boolean') { out[who] = [nth, i]; break; }
    }
  });
  return out;
}

// The IncludedKits entry the game writes for a worn vest: the vest garment as KitName and StateName BASE.
export const _vest_kit = (who) => `{"${K_KIT}":{"$data":"0x${fl.hexid(VEST[who])}"},"${K_KIT_STATE}":{"$data":"0x${fl.hexid(KIT_BASE)}"}}`;

// [[start, end] of the IncludedKits array of the outfit `who` has on, the vest already among them]; null when the entry
// or that outfit can't be located, so nothing is inserted.
export function _active_kits(t, who) {
  try {
    const [s] = fl.walk(t, fl.CODE, fl.key(LOOKS), K_OUTFITS);
    if (t[s] !== '[') return null;
    for (const [es] of fl.elements(t, s)) {
      if (t[es] !== '{') return null;
      const m = _spans(t, es);
      if (!('$key' in m) || _hash_of(t, m.$key) !== OUTFIT_KEY[who]) continue;
      if (!(K_ACTIVE in m) || !(K_SAVED in m)) return null;
      const [active, recs] = _activeRecords(t, m);
      if (active === null || recs.length !== 1 || !(K_KITS in recs[0])) return null;
      const [ks, ke] = recs[0][K_KITS];
      if (t[ks] !== '[') return null;
      const present = fl.elements(t, ks).map(([e]) => _spans(t, e)).some((k) => K_KIT in k && _hash_of(t, k[K_KIT]) === VEST[who]);
      return [[ks, ke], present];
    }
    return null;
  } catch (e) {
    if (e instanceof fl.FeatureError) return null;
    throw e;
  }
}

// ---------------------------------------------------------------- removing body armour (issue #95)
export function _vest_garments() {
  const v = items().VEST_GARMENTS;
  return new Set([...(typeof v === 'function' ? v() : v)].map((x) => u32(x)));
}

// [[start, end] of the IncludedKits array of the outfit `who` has on, [[start, end] of each kit in it], [the KitName
// of each kit, null when it has none]]; null when the entry or that outfit can't be located.
export function _active_outfit_kits(t, who) {
  try {
    const [s] = fl.walk(t, fl.CODE, fl.key(LOOKS), K_OUTFITS);
    if (t[s] !== '[') return null;
    for (const [es] of fl.elements(t, s)) {
      if (t[es] !== '{') return null;
      const m = _spans(t, es);
      if (!('$key' in m) || _hash_of(t, m.$key) !== OUTFIT_KEY[who]) continue;
      if (!(K_ACTIVE in m) || !(K_SAVED in m) || t[m[K_SAVED][0]] !== '[') return null;
      const [active, recs] = _activeRecords(t, m);
      if (active === null || recs.length !== 1 || !(K_KITS in recs[0]) || t[recs[0][K_KITS][0]] !== '[') return null;
      const [ks, ke] = recs[0][K_KITS];
      const els = fl.elements(t, ks);
      const names = [];
      for (const [a] of els) {
        if (t[a] !== '{') return null;
        const km = _spans(t, a);
        names.push(K_KIT in km ? _hash_of(t, km[K_KIT]) : null);
      }
      return [[ks, ke], els, names];
    }
    return null;
  } catch (e) {
    if (e instanceof fl.FeatureError) return null;
    throw e;
  }
}

// The LOOKS edits that take `who` back to the no-vest state: [[[start, end], old token, new token]] and what they do
// {armour: kept armour before, inOutfit: a vest was in the outfit worn now}. outfit is _outfits()[who].
export function _armour_off(lt, who, outfit) {
  if (!outfit || outfit.parts.length !== N_PARTS) throw new fl.FeatureError('armour_layout');
  const swaps = []; let armour = 0.0;
  const zero = fmt6(0.0);
  for (const pm of outfit.parts) {
    if (sub(lt, pm[K_PART_FLAG]) !== 'false') throw new fl.FeatureError('armour_layout');   // false on every part of every game save
    for (const k of [K_ARMOUR, K_MAX]) {
      const tok = sub(lt, pm[k]);
      if (!_FLOAT.test(tok)) throw new fl.FeatureError('armour_layout');
      if (k === K_ARMOUR) armour += parseFloat(tok);
      if (parseFloat(tok) !== 0.0) swaps.push([pm[k], tok, zero]);
    }
  }
  const cached = sub(lt, outfit.cached);
  if (cached !== 'true' && cached !== 'false') throw new fl.FeatureError('armour_layout');
  if (cached === 'true') swaps.push([outfit.cached, cached, 'false']);
  const kits = _active_outfit_kits(lt, who);
  if (kits === null) throw new fl.FeatureError('armour_layout');
  const [[ks, ke], els, names] = kits;
  const vests = _vest_garments();
  const inOutfit = names.some((n) => vests.has(n));
  if (inOutfit) {                                  // the kits of the outfit worn now, without the vest, each byte for byte
    const kept = els.filter((_, i) => !vests.has(names[i])).map(([a, z]) => lt.slice(a, z));
    swaps.push([[ks, ke], lt.slice(ks, ke), '[' + kept.join(',') + ']']);
  }
  return [swaps, { armour, inOutfit }];
}

export function _parsed_hash(x) {
  if (isDict(x)) x = x.$data;
  if (typeof x === 'string' && x.slice(0, 2) === '0x') return parseInt(x, 16);
  return isInt(x) ? u32(x) : null;
}

// The parsed PlayerAppearance payload removing body armour must produce, worked out from the parsed old one: for each
// character in whos every armour part 0 of 0, bCachedArmourValues false, and no vest among the IncludedKits of the
// outfit it has on. Everything else as it was.
export function _looks_expected(oldLt, whos) {
  const exp = fl.payload(oldLt, LOOKS);                 // a fresh parse: ours to change
  const vests = _vest_garments();
  for (const ent of exp[K_OUTFITS]) {
    const who = Object.keys(OUTFIT_KEY).find((w) => _parsed_hash(ent.$key) === OUTFIT_KEY[w]);
    if (!whos.includes(who)) continue;
    for (const part of ent[K_PARTS]) { part[K_ARMOUR] = 0.0; part[K_MAX] = 0.0; }
    ent[K_CACHED] = false;
    const active = _parsed_hash(ent[K_ACTIVE]);
    for (const rec of ent[K_SAVED]) {
      if (_parsed_hash(rec.$key) === active) rec[K_KITS] = rec[K_KITS].filter((k) => !vests.has(_parsed_hash(k[K_KIT])));
    }
  }
  return exp;
}

// Remove body armour for the characters in whos, in the Save s (its Inventory and PlayerAppearance sections), and log
// it. Inventory first (items.remove_vests, verified there), then the armour and the outfit worn now, each old token
// checked as it is replaced; then the whole PlayerAppearance payload is checked against _looks_expected and every
// character's vest must read no_vest. Nothing is kept unless all of it passes.
export function _remove_vests(s, whos, log) {
  const invTxt = s.text(money.SEC_INV), lt = s.text(LOOKS);
  let outfits;
  try { outfits = _outfits(lt); } catch (e) {
    if (e instanceof fl.FeatureError) throw new fl.FeatureError('armour_layout');
    throw e;
  }
  let swaps = []; const info = {};
  for (const who of whos) {
    const [sw, inf] = _armour_off(lt, who, outfits[who]);
    info[who] = inf;
    info[who].changes = sw.length;
    swaps = swaps.concat(sw);
  }
  const [inv2, removed] = items().remove_vests(invTxt, whos);
  let lt2 = lt;
  for (const [[vs, ve], old, nw] of [...swaps].sort((a, b) => b[0][0] - a[0][0])) {   // the last span first keeps the others valid
    if (lt2.slice(vs, ve) !== old) throw new fl.FeatureError('verify_failed');
    lt2 = lt2.slice(0, vs) + nw + lt2.slice(ve);
  }
  if (lt2 !== lt) {
    if (!jsonEq(fl.payload(lt2, LOOKS), _looks_expected(lt, whos))) throw new fl.FeatureError('verify_failed');
  }
  const outfits2 = _outfits(lt2), vests2 = _vests(inv2);
  for (const who of whos) {
    if (_vest_state(lt2, outfits2[who], ...vests2[who])[0] !== 'no_vest') throw new fl.FeatureError('verify_failed');
  }
  for (const [who, name] of CHARACTERS) {
    if (!whos.includes(who)) continue;
    const r = (removed instanceof Map ? removed.get(who) : removed && removed[who]) || {};
    if (!Object.keys(r).length && !info[who].changes) continue;    // nothing of a vest here (a second run): nothing to log
    log.push({ what: 'world', label: `Body armour removed (${name})`, from: r.vests ?? 0, to: 0, character: who,
      vests: r.vests ?? 0, worn: Boolean(r.worn) || info[who].inOutfit, locker: r.locker ?? 0, armour: info[who].armour,
      items: r.items ?? null });
  }
  if (inv2 !== invTxt) s.set_text(money.SEC_INV, inv2);
  if (lt2 !== lt) s.set_text(LOOKS, lt2);
}

// ---------------------------------------------------------------- read
// The profile key for a score and its breaking-point level. The level decides first: 3 is 'irredeemable' and 1 or 2 is
// 'psycho_breaking'. At level 0 the score decides, matching a PS5-seen range or an exact experimental preset. null
// where the level-0 score isn't mapped (or the score is unknown).
export function profile_tier(v, level = 0) {
  if (level !== null && level !== undefined && level >= PROFILE_LEVEL_MAX) return 'irredeemable';
  if (level) return 'psycho_breaking';
  if (v === null || v === undefined) return null;
  for (const [key, , score, lv, seen] of PROFILES) {
    if (lv !== 0) continue;
    if (seen !== null && seen[0] <= v && v <= seen[1]) return key;
    if (seen === null && fl.f32(v) === fl.f32(score)) return key;
  }
  return null;
}

const pyErr = (e) => !(e instanceof money.SaveError);     // a KeyError / ValueError / TypeError ... of Python's

// -> {feature, characters: [{key, name, meter, skills, profile, profileTier, profileLevel, profileHeld, attributesProblem,
// vest: {state, armour, max, owned, canWear, vests, locker, worn, canRemove, removeProblem}}], relationship: {value,
// lowerCap, cap, level, locked, disabled, problem}, and the ranges and presets the page offers}
export function read(b) {
  const s = new fl.Save(b);
  const t = s.text(CHAR), lt = s.text(LOOKS);
  let root = null, sets = null, setProblem = 'attributes_layout';
  try {
    root = _root(t);
    sets = _sets(t, root); setProblem = null;
  } catch (e) {
    if (!(e instanceof fl.FeatureError)) throw e;
    setProblem = e.code;
  }
  let outfits;
  try { outfits = _outfits(lt); } catch (e) {
    if (!(e instanceof fl.FeatureError)) throw e;
    outfits = {};
  }
  let vests, rows, invTxt;
  try {
    invTxt = s.text(money.SEC_INV);
    vests = _vests(invTxt); rows = _vest_rows(invTxt);
  } catch (e) {
    if (!pyErr(e)) throw e;
    vests = {}; rows = {}; invTxt = null;
  }
  let vestRows;
  try {
    vestRows = invTxt !== null ? items().vest_status(invTxt) : {};
  } catch (e) {
    if (!(e instanceof fl.FeatureError) && !pyErr(e)) throw e;
    vestRows = {};
  }
  const chars = [];
  for (const [who, name] of CHARACTERS) {
    const c = { key: who, name, meter: null, skills: null, profile: null, profileTier: null, profileLevel: null, profileHeld: false,
      attributesProblem: setProblem };
    if (sets) {
      try {
        const [, toks] = _attributes(t, sets[who]);
        c.meter = Number(toks[METER_SLOT]);
        c.skills = SKILL_SLOTS.map((i) => Number(toks[i]));
      } catch (e) {
        if (!(e instanceof fl.FeatureError)) throw e;
        c.attributesProblem = e.code;
      }
      const lv = K_PROFILE_LEVEL in sets[who] ? sub(t, sets[who][K_PROFILE_LEVEL]) : '';
      c.profileLevel = _INT.test(lv) ? Number(lv) : null;
      // held: breaking points counted (at 3 Irredeemable), which the score alone doesn't undo; the override can
      c.profileHeld = c.profileLevel !== null && c.profileLevel !== PROFILE_FORCE_LEVEL;
      try {                                          // the shown profile depends on both the score and the level
        c.profile = parseFloat(_profile(t, sets[who])[1]);
        c.profileTier = profile_tier(c.profile, c.profileLevel);
      } catch (e) {
        if (!(e instanceof fl.FeatureError)) throw e;
      }
    }
    const [owns, on] = vests[who] || [null, null];
    const [state, armour, top] = _vest_state(lt, outfits[who], Boolean(owns), on);
    // 'wear the vest' can put it on in the save only when it is off with its armour known (can_add or stored) and there
    // is a wardrobe row to equip (not a vest kept only in the locker)
    const canWear = (state === 'can_add' || state === 'stored') && rows[who] !== null && rows[who] !== undefined;
    c.vest = { state, armour, max: top, owned: owns, canWear };
    // remove body armour (issue #95): offered when the character has a vest row, kept armour or a vest in the outfit worn
    // now, and the vests, the armour and that outfit are laid out as the game writes them
    const vr = vestRows[who] || { problem: 'armour_layout' };
    let problem = vr.problem ?? null, anything;
    if (problem === null) {
      try {
        const [sw] = _armour_off(lt, who, outfits[who]);
        anything = Boolean(vr.vests) || sw.length > 0;      // a vest row, or armour or an outfit mark to clear
      } catch (e) {
        if (!(e instanceof fl.FeatureError)) throw e;
        problem = e.code; anything = state !== 'no_vest';
      }
    } else {
      anything = state !== 'no_vest';                // a layout problem is shown only where there is a vest to remove
    }
    Object.assign(c.vest, { vests: vr.vests ?? null, locker: vr.locker ?? null, worn: vr.worn ?? null,
      canRemove: problem === null && Boolean(anything), removeProblem: anything ? problem : null });
    chars.push(c);
  }
  let rel = { problem: 'layout_changed' };
  if (root !== null) {
    try {
      [rel] = _relationship(t, root);
      rel.problem = _rel_problem(rel);
    } catch (e) {
      if (!(e instanceof fl.FeatureError)) throw e;
      rel = { problem: e.code };
    }
  }
  return {
    feature: FEATURE, characters: chars, relationship: rel,
    meterSlot: METER_SLOT, meterFull: METER_FULL, skillSlots: [...SKILL_SLOTS], skillMin: SKILL_MIN,
    skillMax: SKILL_MAX, skillChoices: [...SKILL_CHOICES], profileMin: PROFILE_MIN,
    profileMax: PROFILE_MAX, profileNewGame: PROFILE_NEW_GAME, vestArmour: VEST_ARMOUR,
    profiles: PROFILES.map(([key, name, value, level, r, tested]) => ({ key, name, value, level, seen: r ? [...r] : [], tested })),
    profileLevelMin: PROFILE_LEVEL_MIN, profileLevelMax: PROFILE_LEVEL_MAX,
    relationshipForceLevel: REL_FORCE_LEVEL, profileForceLevel: PROFILE_FORCE_LEVEL,
    risk: { profileForce: 'experimental', profileLevel: 'experimental', meter: 'caution',
      skills: 'experimental', profile: { jason: 'tested', lucia: 'experimental' },
      relationship: 'tested', vest: 'tested', wearVest: 'experimental', removeVest: 'tested' },
  };
}

// ---------------------------------------------------------------- apply
function _number(v, whole) {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new fl.FeatureError('bad_value');
  if (whole) {
    if (!Number.isInteger(v)) throw new fl.FeatureError('bad_value');
    return v;
  }
  return v;
}

// The edit with its types and fixed ranges checked (the relationship's range comes from the save).
export function _checked(edit) {
  if (!isDict(edit) || Object.keys(edit).some((k) => !KEYS.includes(k))) throw new fl.FeatureError('bad_request');
  const out = {};
  const given = (c, k) => c[k] !== null && c[k] !== undefined;
  for (const who of Object.keys(SET_NAME)) {
    const c = edit[who];
    if (c === null || c === undefined) continue;
    if (!isDict(c) || Object.keys(c).some((k) => !CHAR_KEYS.includes(k))) throw new fl.FeatureError('bad_request');
    const cc = {};
    if (given(c, 'meter')) {
      if (c.meter !== 'full') throw new fl.FeatureError('bad_request');
      cc.meter = METER_FULL;
    }
    if (given(c, 'skills')) {
      cc.skills = _number(c.skills, true);
      if (!(SKILL_MIN <= cc.skills && cc.skills <= SKILL_MAX)) throw new fl.FeatureError('out_of_range');
    }
    if (given(c, 'profile')) {
      cc.profile = _number(c.profile, false);
      if (!(PROFILE_MIN <= cc.profile && cc.profile <= PROFILE_MAX)) throw new fl.FeatureError('out_of_range');
    }
    if (given(c, 'profileLevel')) {
      cc.profileLevel = _number(c.profileLevel, true);
      if (!(PROFILE_LEVEL_MIN <= cc.profileLevel && cc.profileLevel <= PROFILE_LEVEL_MAX)) throw new fl.FeatureError('out_of_range');
    }
    if (given(c, 'profileForce')) {
      if (c.profileForce !== true) throw new fl.FeatureError('bad_request');
      if (cc.profileLevel) throw new fl.FeatureError('bad_request');   // the override clears the level to 0; a non-zero level fights it
      cc.profileForce = true;
    }
    if (given(c, 'vest')) {
      if (c.vest !== true) throw new fl.FeatureError('bad_request');
      cc.vest = true;
    }
    if (given(c, 'wearVest')) {
      if (c.wearVest !== true) throw new fl.FeatureError('bad_request');
      cc.wearVest = true;
    }
    if (given(c, 'removeVest')) {
      if (c.removeVest !== true || cc.vest || cc.wearVest) throw new fl.FeatureError('bad_request');   // contradicting edits
      cc.removeVest = true;
    }
    out[who] = cc;
  }
  if (given(edit, 'relationship') && given(edit, 'relationshipForce')) throw new fl.FeatureError('bad_request');
  if (given(edit, 'relationshipForce')) {
    if (edit.relationshipForce !== true) throw new fl.FeatureError('bad_request');
    out.relationshipForce = true;
  }
  if (given(edit, 'relationship')) out.relationship = _number(edit.relationship, true);
  return out;
}

const _zero = (tok) => _FLOAT.test(tok) && parseFloat(tok) === 0.0;

// The criminal profile as the game writes it: the float32 value with six decimals ('-45.450001').
export function profile_token(v) {
  v = fl.f32(v);
  return fmt6(v || 0.0);
}

// edit: {lucia: {meter: 'full', skills: 99, profile: -25.0, profileLevel: 0..3, profileForce: true, vest: true,
// wearVest: true, removeVest: true}, jason: {...}, relationship: 69 | relationshipForce: true}; any key may be missing
// -> [new Buffer, log]. Applying the result again changes nothing.
export function apply(b, edit) {
  edit = _checked(edit);
  const s = new fl.Save(b);
  let t = s.text(CHAR);
  const log = [];
  for (const [who, name] of CHARACTERS) {
    let c = edit[who] || {};
    const want = new Map();
    if (c.meter) want.set(METER_SLOT, c.meter);
    if (c.skills !== undefined) for (const i of SKILL_SLOTS) want.set(i, c.skills);
    if (want.size) {
      const [obj, toks] = _attributes(t, _sets(t, _root(t))[who]);
      const raised = [...want.entries()].sort((x, y) => x[0] - y[0]).filter(([i, v]) => v > Number(toks[i])).map(([i, v]) => [i, Number(toks[i]), v]);
      for (const [i, , v] of raised) t = fl.typed_set(t, obj, i, toks[i], String(v));   // old token checked
      const meter = raised.find(([i]) => i === METER_SLOT);
      if (meter) log.push({ what: 'world', label: `Special meter (${name})`, from: meter[1], to: METER_FULL });
      const skills = raised.filter(([i]) => SKILL_SLOTS.includes(i));
      if (skills.length) {
        log.push({ what: 'world', label: `Skills (${name})`, from: Math.min(...skills.map((x) => x[1])),
          to: c.skills, slots: skills.map((x) => x[0]) });
      }
    }
    if (c.profileForce) {                              // the override: the level back to 0, then the score below
      const target = c.profile !== undefined ? c.profile : PROFILES[0][2];   // Professional when none is picked
      const m = _sets(t, _root(t))[who];
      const lv = K_PROFILE_LEVEL in m ? sub(t, m[K_PROFILE_LEVEL]) : '';
      if (!_INT.test(lv)) throw new fl.FeatureError('layout_changed');
      if (Number(lv) !== PROFILE_FORCE_LEVEL) {
        const [ls, le] = m[K_PROFILE_LEVEL];
        t = t.slice(0, ls) + String(PROFILE_FORCE_LEVEL) + t.slice(le);
        log.push({ what: 'world', label: `Criminal profile level (${name})`, from: Number(lv), to: PROFILE_FORCE_LEVEL, forced: true });
      } else if (_profile(t, m)[1] !== profile_token(target)) {
        throw new fl.FeatureError('profile_not_held');    // nothing holds this profile: set the score on its own
      }
      c = { ...c, profile: target };
    } else if (c.profileLevel !== undefined) {         // the breaking-point level directly (0-3)
      const m = _sets(t, _root(t))[who];
      const lv = K_PROFILE_LEVEL in m ? sub(t, m[K_PROFILE_LEVEL]) : '';
      if (!_INT.test(lv)) throw new fl.FeatureError('layout_changed');
      if (Number(lv) !== c.profileLevel) {
        const [ls, le] = m[K_PROFILE_LEVEL];
        t = t.slice(0, ls) + String(c.profileLevel) + t.slice(le);
        log.push({ what: 'world', label: `Criminal profile level (${name})`, from: Number(lv), to: c.profileLevel });
      }
    }
    if (c.profile !== undefined) {
      const [[vs, ve], tok] = _profile(t, _sets(t, _root(t))[who]);
      const nw = profile_token(c.profile);
      if (nw !== tok) {
        t = t.slice(0, vs) + nw + t.slice(ve);
        log.push({ what: 'world', label: `Criminal profile (${name})`, from: parseFloat(tok), to: parseFloat(nw),
          ...(c.profileForce ? { forced: true } : {}) });
      }
    }
  }
  if (edit.relationshipForce) {
    const root = _root(t);
    const [rel] = _relationship(t, root);
    const value = rel.cap;                              // the most the save's own cap allows (100 late in the story)
    const targets = [[K_REL_LOCKED, rel.locked ? 'true' : 'false', 'false'],
      [K_REL_OFF, rel.disabled ? 'true' : 'false', 'false'],
      [K_REL, String(rel.value), String(value)],
      [K_REL_LEVEL, String(rel.level), String(REL_FORCE_LEVEL)]];
    const spans = [];
    for (const [k, old, nw] of targets) {
      const [ks, ke] = root[k];
      if (t.slice(ks, ke) !== old) throw new fl.FeatureError('verify_failed');   // the field still holds the value read
      if (old !== nw) spans.push([ks, ke, nw]);
    }
    for (const [ks, ke, nw] of spans.sort((x, y) => y[0] - x[0])) t = t.slice(0, ks) + nw + t.slice(ke);   // last span first
    if (spans.length) log.push({ what: 'world', label: 'Relationship', from: rel.value, to: value, forced: true });
  } else if (edit.relationship !== undefined) {
    const [rel, [vs, ve]] = _relationship(t, _root(t));
    if (_rel_problem(rel)) throw new fl.FeatureError(_rel_problem(rel));
    const v = edit.relationship;
    if (!(rel.lowerCap <= v && v <= rel.cap)) throw new fl.FeatureError('out_of_range');
    if (v !== rel.value) {
      if (t.slice(vs, ve) !== String(rel.value)) throw new fl.FeatureError('verify_failed');
      t = t.slice(0, vs) + String(v) + t.slice(ve);
      log.push({ what: 'world', label: 'Relationship', from: rel.value, to: v });
    }
  }
  if (t !== s.text(CHAR)) s.set_text(CHAR, t);
  const vestWant = new Set(CHARACTERS.filter(([w]) => (edit[w] || {}).vest).map(([w]) => w));
  const wearWant = new Set(CHARACTERS.filter(([w]) => (edit[w] || {}).wearVest).map(([w]) => w));
  if (vestWant.size || wearWant.size) {
    let lt = s.text(LOOKS), invTxt = s.text(money.SEC_INV);
    const outfits = _outfits(lt), vests = _vests(invTxt), rows = _vest_rows(invTxt);
    const swaps = [], flags = [];                       // LOOKS edits, then EquippedFlags in Inventory
    for (const [who] of CHARACTERS) {
      if (!vestWant.has(who) && !wearWant.has(who)) continue;
      const wear = wearWant.has(who);
      const [state] = _vest_state(lt, outfits[who], ...vests[who]);
      if (state === 'can_add') {                        // give the vest the armour the game keeps for it
        const part = outfits[who].parts[VEST_PART];
        swaps.push([part[K_ARMOUR], _zero, fmt6(VEST_ARMOUR)], [part[K_MAX], _zero, fmt6(VEST_ARMOUR)],
          [outfits[who].cached, (tok) => tok === 'false', 'true']);
        log.push({ what: 'world', label: `Vest (${NAME[who]})`, from: 0.0, to: VEST_ARMOUR });
      } else if (state !== 'worn' && state !== 'stored') {   // worn/stored already have the kept armour (a second run, too)
        throw new fl.FeatureError(state === 'no_vest' ? 'no_vest' : 'layout_changed');
      }
      if (wear && state !== 'worn') {                   // put the vest on: the two marks the game sets for a worn vest
        if (rows[who] === null || rows[who] === undefined) throw new fl.FeatureError('no_vest');   // only in the locker
        const kits = _active_kits(lt, who);
        if (kits === null) throw new fl.FeatureError('layout_changed');
        const [[ks, ke], present] = kits;
        if (!present) {                                 // append the vest to the IncludedKits of the outfit it has on
          const orig = lt.slice(ks, ke);
          const nw = orig.slice(0, -1) + (orig !== '[]' ? ',' : '') + _vest_kit(who) + ']';
          swaps.push([[ks, ke], (cur) => cur === orig, nw]);
        }
        flags.push(rows[who]);
        log.push({ what: 'world', label: `Wear the vest (${NAME[who]})`, from: state, to: 'worn' });
      }
    }
    for (const [[vs, ve], was, nw] of [...swaps].sort((x, y) => y[0][0] - x[0][0])) {   // the last span first
      if (!was(lt.slice(vs, ve))) throw new fl.FeatureError('verify_failed');           // the old token is still there
      lt = lt.slice(0, vs) + nw + lt.slice(ve);
    }
    if (swaps.length) s.set_text(LOOKS, lt);
    for (const [nth, idx] of flags) {                    // EquippedFlags true on each equipped vest's wardrobe row
      const path = [fl.CODE, fl.key(money.SEC_INV), K_INVENTORIES, nth, K_WARDROBE, money.K_FLAG, idx];
      if (je.get(invTxt, path) !== 'false') throw new fl.FeatureError('verify_failed');
      invTxt = je.put(invTxt, path, 'true');
    }
    if (flags.length) s.set_text(money.SEC_INV, invTxt);
  }
  const removeWant = CHARACTERS.filter(([w]) => (edit[w] || {}).removeVest).map(([w]) => w);
  if (removeWant.length) _remove_vests(s, removeWant, log);   // inventory rows, armour, the outfit worn now
  if (!log.length) return [b, []];
  return [s.build(), log];
}

// ---------------------------------------------------------------- the Save data browser's rules for the same fields
// The relationship value: within the story's caps, read-only while the story has it locked or switched off.
export function relationship_rule(txt, path) {
  let rel;
  try { [rel] = _relationship(txt, _root(txt)); } catch (e) {
    if (e instanceof fl.FeatureError || pyErr(e)) return STORY_LIMIT;
    throw e;
  }
  if (rel.disabled) return REL_OFF;
  if (rel.locked) return REL_LOCKED;
  return [rel.lowerCap, rel.cap];
}

// One element of a character's attributes: the special meter up to 100 and the skills up to 99, as on the World tab;
// the capacity bars, the body's fat and muscle and the running meters read-only.
export function attribute_rule(txt, path) {
  const last = path[path.length - 1];
  if (path.length < 2 || path[path.length - 2] !== '$data' || typeof last !== 'number') return null;
  if (CAPACITY_SLOTS.includes(last) || BODY_SLOTS.includes(last)) return CAPACITY_SET;
  if (METER_SLOTS.includes(last)) return METER_RUNNING;
  if (last === METER_SLOT) return [0, METER_FULL];
  if (SKILL_SLOTS.includes(last)) return [0, SKILL_MAX];
  return null;
}

// fArmour of one armour part: up to that part's fMaxArmour, as the World tab fills it.
export function armour_rule(txt, path) {
  try {
    const tok = je.get(txt, [...path.slice(0, -1), K_MAX]).trim();
    if (!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(tok)) return null;
    return [0.0, parseFloat(tok)];
  } catch (e) {
    if (e instanceof je.PathError || pyErr(e)) return null;
    throw e;
  }
}

// {tkey(section, key): rule} for savebrowse.FIELD_RULES.
export function raw_rules() {
  return new Map([[tkey(CHAR, K_PROFILE), [PROFILE_MIN, PROFILE_MAX]], [tkey(CHAR, K_PROFILE_LEVEL), PROFILE_LEVEL_UNKNOWN],
    [tkey(CHAR, K_REL), relationship_rule], [tkey(CHAR, K_ATTRS), attribute_rule],
    [tkey(CHAR, K_REL_CAP), STORY_LIMIT], [tkey(CHAR, K_REL_LOW), STORY_LIMIT], [tkey(CHAR, K_REL_LOCKED), STORY_LIMIT],
    [tkey(CHAR, K_REL_OFF), STORY_LIMIT], [tkey(LOOKS, K_ARMOUR), armour_rule], [tkey(LOOKS, K_MAX), [0.0, VEST_ARMOUR]]]);
}
