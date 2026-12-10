// Port of NotHGM/save-garage engine/weaponunlocks.py (GPL-3.0, with the additional terms in NOTICE): make the weapon
// variants a character owns equippable, and the garments a character owns visible, through their state in the save's
// unlock lists (used by items.apply, guns.apply and the Wardrobe and gear section's "Make added weapon variants
// equippable").
//
// THE UNLOCK LISTS: four CodeSaveBlocks sections (6df5d2cf, 7f587594, 038b7dfc, 84ca8078), each an UnlockItemHashArray
// (int_array of ids, $0xc17a88eb) and an UnlockItemPackedDataArray (char_array, one state per id, $0xd681b464). One
// state per id for the whole save. A weapon variant (a weapon kit that isn't a gun's base kit) the characters own is at
// state 15 in every game-written save; Save Garage's added ones were at 0 and the weapon locker wouldn't equip them
// (Necrul, PS5: 0 -> 15 fixed it). So an owned variant gets state | 15, and an owned garment at 0 gets 15 (hidden in the
// wardrobe at 0). Base kits, guns, parts and camos don't follow ownership and are left alone.
// WHAT IT CHANGES: only those state tokens, each checked against the value it replaces; the save is then checked to be
// the same container with every other section byte for byte as it was (challenges._verify), and read back.
// REFUSED (FeatureError): unlock_layout (lists not as above), bad_request, verify_failed.
import * as fl from './featurelib.mjs';
import * as challenges from './challenges.mjs';
import * as guns from './guns.mjs';
import * as money from './money.mjs';
import { count, loads, u32 } from './py.mjs';
import { data } from './data.mjs';

// itemcatalog.py is data only (data/sg/itemcatalog.json)
const _catItems = () => data('itemcatalog').ITEMS;

export const FEATURE = 'variant_unlock';
export const OWNED = 15;                                                     // the state of every variant the characters own
export const K_IDS = challenges.K_UNLOCK_IDS, K_STATES = challenges.K_UNLOCK_STATES;   // c17a88eb, d681b464
export const _KEYS = challenges._UNLOCK_KEYS;
export const LABEL = 'Weapon variants made equippable';
export const GARMENT_LABEL = 'Owned garments shown in the wardrobe';
// weapon kits that aren't a gun's base kit: editions, bonus, character, reward and shop kits (the catalogue's weapon_kit
// items without 'b'); this covers every kit gunvariants.VARIANTS, NAMED_VARIANTS and the gun recipes add. Built on
// first use (from the item catalogue).
let VARIANT_KITS = null, GARMENTS = null;
export const VARIANT_KITS_ = () => (VARIANT_KITS ??= new Set(_catItems().filter((e) => e.k === 'weapon_kit' && !e.b).map((e) => parseInt(e.id, 16))));
// garments: the catalogue's clothing (the wardrobe list's items); owned ones at state 0 are hidden in the wardrobe
export const GARMENTS_ = () => (GARMENTS ??= new Set(_catItems().filter((e) => e.k === 'clothing').map((e) => parseInt(e.id, 16))));

const unlockLayout = () => new fl.FeatureError('unlock_layout');

// Every unlock list of save s: [Map(id -> [section index, position, state]), Map(section index -> [span of the states'
// "$data" inside or null, [state tokens]])]. Throws FeatureError('unlock_layout').
export function _lists(s) {
  const found = new Map(), lists = new Map();
  try {
    s.ents.forEach((e, n) => {
      const t = s.secs[n];
      if (!_KEYS.some((k) => t.includes(k))) return;
      if (_KEYS.some((k) => count(t, k) !== 1)) throw unlockLayout();
      const mem = new Map(fl.members(t, fl.walk(t, fl.CODE, fl.key(e[0]))[0]).map(([k, a]) => [k, a]));
      if (!mem.has(K_IDS) || !mem.has(K_STATES)) throw unlockLayout();
      const [, ids] = challenges._typed(t, mem.get(K_IDS), 'int_array');
      const [span, states] = challenges._typed(t, mem.get(K_STATES), 'char_array');
      if (ids.length !== states.length) throw unlockLayout();
      ids.forEach((tok, i) => {
        if (!challenges._INT.test(tok) || !(-0x80000000 <= Number(tok) && Number(tok) <= fl.M32)) throw unlockLayout();
        const u = u32(Number(tok));
        if (found.has(u) || !challenges._BYTE.test(states[i]) || Number(states[i]) > 255) throw unlockLayout();
        found.set(u, [n, i, Number(states[i])]);
      });
      lists.set(n, [span, states]);
    });
  } catch (e) {
    if (e instanceof fl.FeatureError || guns._readErr(e)) throw unlockLayout();
    throw e;
  }
  return [found, lists];
}

// Map(variant kit or garment id -> [characters who own it]): a row of it anywhere in a character's inventory. A
// character whose inventory Save Garage can't read counts for nothing.
export function owned(s) {
  const out = new Map();
  let invs;
  try {
    [, invs] = guns._inventories(s.text(money.SEC_INV));
  } catch (e) {
    if (guns._readErr(e)) return new Map();
    throw e;
  }
  const vk = VARIANT_KITS_(), gm = GARMENTS_();
  for (const [who, , nth] of guns.CHARACTERS) {
    let rows;
    try {
      rows = guns._view(invs[nth], who).rows;
    } catch (e) {
      if (guns._readErr(e)) continue;
      throw e;
    }
    for (const k of [...new Set(rows.map((r) => r.item))].filter((x) => vk.has(x) || gm.has(x)).sort((a, b) => a - b)) {
      if (!out.has(k)) out.set(k, []);
      out.get(k).push(who);
    }
  }
  return out;
}

// [owned variants and garments, Map(id -> [section index, position, old, new]) to raise, [unlisted variant ids], lists]
export function _plan(s) {
  const have = owned(s);
  if (!have.size) return [have, new Map(), [], new Map()];
  const [found, lists] = _lists(s);
  const vk = VARIANT_KITS_();
  const todo = new Map(), unlisted = [];
  for (const k of [...have.keys()].sort((a, b) => a - b)) {
    if (!found.has(k)) {
      if (vk.has(k)) unlisted.push(k);           // an unlisted garment is normal
      continue;
    }
    const [n, pos, old] = found.get(k);
    const nw = vk.has(k) ? old | OWNED : old === 0 ? OWNED : old;
    if (nw !== old) todo.set(k, [n, pos, old, nw]);
  }
  return [have, todo, unlisted, lists];
}

// What the Wardrobe and gear section shows: {count: owned variants not yet equippable, ids: [hex], owned: owned
// variants, unlisted: owned variants in neither list, garments: owned garments hidden at state 0, problem: null or a
// refusal code}. Read only.
export function status(b) {
  const empty = { count: 0, ids: [], owned: 0, unlisted: 0, garments: 0 };
  let have, todo, unlisted;
  try {
    [have, todo, unlisted] = _plan(new fl.Save(b));
  } catch (e) {
    if (e instanceof fl.FeatureError) return { ...empty, problem: e.code };
    if (guns._readErr(e)) return { ...empty, problem: 'unlock_layout' };
    throw e;
  }
  const vk = VARIANT_KITS_();
  const variants = [...todo.keys()].filter((k) => vk.has(k));
  return { count: variants.length, ids: variants.map(fl.hexid), owned: [...have.keys()].filter((k) => vk.has(k)).length,
    unlisted: unlisted.length, garments: todo.size - variants.length, problem: null };
}

// choice: true (or {variants: 'owned'}) -> [new Buffer, log]. Every weapon variant a character owns gets state | 15 in
// the unlock lists, and every garment a character owns at state 0 gets 15; nothing else changes, and applying it again
// changes nothing.
export function apply(b, choice = true) {
  const asked = choice === true || (choice !== null && typeof choice === 'object' && !Array.isArray(choice)
    && Object.keys(choice).length === 1 && choice.variants === 'owned');
  if (!asked) throw new fl.FeatureError('bad_request');
  const s = new fl.Save(b);
  const [have, todo, unlisted, lists] = _plan(s);
  if (!todo.size) return [b, []];
  const per = new Map();
  for (const [, [n, pos, old, nw]] of todo) {
    if (!per.has(n)) per.set(n, []);
    per.get(n).push([pos, old, nw]);
  }
  const expect = new Map();                      // section index -> the parsed section it must become
  for (const [n, edits] of per) {                // each list's states joined again, so a token may change width
    const txt = s.secs[n];
    const [span, toks0] = lists.get(n);
    if (span === null) throw new fl.FeatureError('verify_failed');
    const toks = [...toks0];
    const doc = loads(txt);
    const data = doc[fl.CODE][fl.key(s.ents[n][0])][K_STATES].$data;
    for (const [pos, old, nw] of edits) {
      if (toks[pos] !== String(old) || data[pos] !== old) throw new fl.FeatureError('verify_failed');
      toks[pos] = String(nw);
      data[pos] = nw;
    }
    s.secs[n] = txt.slice(0, span[0]) + toks.join(',') + txt.slice(span[1]);
    expect.set(n, doc);
  }
  const out = s.build();
  challenges._verify(b, out, expect);
  const s2 = new fl.Save(out);                   // read back: each one at its new state, nothing left to raise
  const [found2] = _lists(s2);
  const [, todo2] = _plan(s2);
  if (todo2.size || [...todo].some(([k, [, , , nw]]) => (found2.get(k) ?? [null, null, null])[2] !== nw)) throw new fl.FeatureError('verify_failed');
  const vk = VARIANT_KITS_();
  const log = [];
  for (const [label, part] of [[LABEL, [...todo.keys()].filter((k) => vk.has(k))], [GARMENT_LABEL, [...todo.keys()].filter((k) => !vk.has(k))]]) {
    if (part.length) {
      log.push({ what: 'items', step: FEATURE, label, from: '', to: part.length, ids: part.map(fl.hexid),
        states: Object.fromEntries(part.map((k) => [fl.hexid(k), todo.get(k).slice(2)])),
        owners: Object.fromEntries(part.map((k) => [fl.hexid(k), [...have.get(k)]])) });
    }
  }
  log[0].unlisted = unlisted.map(fl.hexid);
  log[0].bytes = out.length - b.length;
  return [out, log];
}

// apply(b) for items.apply and guns.apply: [new Buffer, log], or [b, []] when the save's unlock lists aren't as expected
// (the inventory edit stands as it was, and the Wardrobe and gear section reports the problem).
export function after_edit(b) {
  try {
    return apply(b);
  } catch (e) {
    if (!(e instanceof fl.FeatureError) || e.code !== 'unlock_layout') throw e;
    return [b, []];
  }
}
