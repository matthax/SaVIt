// Port of NotHGM/save-garage engine/lookrepair.py (GPL-3.0, with the additional terms in NOTICE): fix Lucia's look
// after a story hairstyle, the repair for piercings that show on her after a hair change ("a random piercing in her
// hair"). Tested on a PS5 (6 Dec 2026, a manual save of Credit Check: the 6 piercings in her base look were gone in the
// game; an Autosave is written over by the game as soon as it saves again).
//
// WHAT IT CHANGES ({lucia: {repair: true}}, through storyhair.apply, before any story hairstyle in the same edit), only
// in Lucia's own records:
//  * in a look (a record that holds a hair kit or her head kit): a piercing kit not in the outfit she has on and not
//    marked worn in her wardrobe is taken out ('removed', where 'look');
//  * in an outfit (a saved-outfit slot, the outfit she has on, or a record of the game's with no hair and no head): a
//    piercing she has no wardrobe row for, not marked worn, and not one the game's own outfits give her
//    (STORY_PIERCINGS, or a piercing of a bundled outfit) is taken out ('removed', where 'outfit');
//  * a story hairstyle kit at a StateName other than BASE is put back to BASE ('base').
// Everything else stays byte for byte. The section is read back and must equal the old one with exactly those changes,
// other sections must be unchanged, and a new plan on the result must find nothing left (verify_failed otherwise).
// REFUSED: hair_layout, look_layout (a record to change holds a kit not written the game's way), items_layout,
// verify_failed.
import * as equip from './equip.mjs';
import * as fl from './featurelib.mjs';
import * as items from './items.mjs';
import * as money from './money.mjs';
import * as P from './player.mjs';
import * as H from './storyhair.mjs';
import { data } from './data.mjs';
import { loads } from './py.mjs';
import { isDeepStrictEqual } from 'node:util';

export const FEATURE = 'lookrepair';
export const PIERCING = /^garment_s01_piercing/;
// her head kit: every look of hers that holds it is her face and body, never an outfit
export const HEADS = new Set([0x9b098d4e]);
// the piercings the game's own outfits give her
export const STORY_PIERCINGS = { lucia: new Set([0x4f4a1246, 0x1d5192cc, 0xff72b62f, 0x5d171207]), jason: new Set() };
const hex8 = (h) => (h >>> 0).toString(16).padStart(8, '0');
const KIT = /^\{"\$0x65121749":\{"\$data":"0x([0-9a-f]{8})"\},"\$0x3eaddcd7":\{"\$data":"0x([0-9a-f]{8})"\}\}$/;

// An item-catalogue piercing, or a garment named garment_s01_piercing... (catalogue 'n', garmentdata.FOUND).
export function is_piercing(h) {
  const e = items.ITEMS.get(h);
  if (e && e.k === 'piercing') return true;
  const n = e?.n || (data('garmentdata').FOUND[hex8(h)] || [''])[0];
  return PIERCING.test(n || '');
}

// A look storyhair skips (two styles, an odd hair kit) as [slot, null, null, null] when it is one of hers with a key
// and a list of kits; null for a saved outfit or a look that can't be read that far.
function _face_only(t, ra, slot) {
  if (slot === null || slot === undefined || H.OUTFIT_SLOTS.has(slot) || t[ra] !== '{') return null;
  const rm = new Map(fl.members(t, ra).map(([k, vs, ve]) => [k, [vs, ve]]));
  if (!rm.has(H.K_KITS) || t[rm.get(H.K_KITS)[0]] !== '[') return null;
  return [slot, null, null, null];
}

// A saved-outfit slot's record as [slot, null, null, null] when it is an object with a key and a list of kits.
function _saved_outfit(t, ra) {
  if (t[ra] !== '{') return null;
  const rm = new Map(fl.members(t, ra).map(([k, vs, ve]) => [k, [vs, ve]]));
  const key = /^"0x([0-9a-f]{8})"$/.exec(t.slice(...(rm.get('$key') || [0, 0])));
  if (!key || !H.OUTFIT_SLOTS.has(parseInt(key[1], 16)) || !rm.has(H.K_KITS) || t[rm.get(H.K_KITS)[0]] !== '[') return null;
  return [parseInt(key[1], 16), null, null, null];
}

// The piercings an outfit of this character keeps whatever its wardrobe says.
export function story_piercings(who) {
  const out = new Set(STORY_PIERCINGS[who] || []);
  for (const o of data('outfitdata').OUTFITS) {
    if (o.who !== who || o.story) continue;
    for (const [k] of o.kits) { const h = parseInt(k, 16); if (is_piercing(h)) out.add(h); }
  }
  return out;
}

// [[record slot, [start, end] of its kits list, the new text, [[kit, state, 'removed' | 'base']], 'look' | 'outfit']],
// and the slot of the outfit she has on.
export function plan(t, invTxt, who = 'lucia') {
  const m = H._entry(t, who);
  if (!m.has(H.K_SAVED) || t[m.get(H.K_SAVED)[0]] !== '[') throw H._layout('records_layout');
  const am = m.has(P.K_ACTIVE) ? /^\{"\$data":"0x([0-9a-f]{8})"\}$/.exec(t.slice(...m.get(P.K_ACTIVE))) : null;
  const act = am ? parseInt(am[1], 16) : null;
  let rows;
  try {
    rows = (equip._wardrobes(invTxt)[who] || [null, []])[1];
  } catch (e) {
    if (e instanceof fl.FeatureError) throw new fl.FeatureError('items_layout');
    throw e;
  }
  const worn = new Set(rows.filter(([, , f]) => f).map(([i]) => i)), owned = new Set(rows.map(([i]) => i)), story = story_piercings(who);
  const recs = [];
  let active = new Set(), actWhere = null;
  for (const [ra] of fl.elements(t, m.get(H.K_SAVED)[0])) {
    let r, hairOk;
    try { r = H._record(t, ra); hairOk = true; } catch (e) {
      if (!(e instanceof fl.FeatureError)) throw e;
      r = _face_only(t, ra, e.slot ?? null); hairOk = false;           // a face look storyhair skips
    }
    if (r === null && hairOk) { r = _saved_outfit(t, ra); hairOk = null; }   // a saved outfit
    if (r === null) continue;
    const rm = new Map(fl.members(t, ra).map(([k, vs, ve]) => [k, [vs, ve]]));
    const kits = fl.elements(t, rm.get(H.K_KITS)[0]).map(([ka, kz]) => { const text = t.slice(ka, kz); return [text, KIT.exec(text)]; });
    const names = new Set(kits.filter(([, k]) => k).map(([, k]) => parseInt(k[1], 16)));
    let where;
    if ((hairOk && (r[1] || r[2] || r[3])) || [...names].some((h) => HEADS.has(h))) where = 'look';
    else if (hairOk !== false) where = 'outfit';                       // a saved outfit, or a record with no hair and no head
    else where = null;
    if (r[0] === act) { active = new Set(names); actWhere = where; }
    if (where) recs.push([r[0], rm.get(H.K_KITS), kits, hairOk, where]);
  }
  const stray = (h) => is_piercing(h) && !owned.has(h) && !worn.has(h) && !story.has(h);
  if (actWhere === 'outfit') active = new Set([...active].filter((h) => !stray(h)));
  const out = [];
  for (const [slot, [va, vz], kits, hairOk, where] of recs) {
    const keep = [], changes = [];
    for (const [text, k] of kits) {
      const h = k ? parseInt(k[1], 16) : null, st = k ? parseInt(k[2], 16) : null;
      if (k && where === 'outfit' && stray(h)) changes.push([h, st, 'removed']);
      else if (k && where === 'look' && is_piercing(h) && !active.has(h) && !worn.has(h)) changes.push([h, st, 'removed']);
      else if (k && where === 'look' && hairOk && H.STYLE_IDS.has(h) && st !== H.BASE) {
        changes.push([h, st, 'base']);
        keep.push(text.slice(0, -'00000000"}}'.length) + `${hex8(H.BASE)}"}}`);
      } else keep.push(text);
    }
    if (changes.length && where === 'look' && !hairOk && kits.some(([, k]) => k === null)) continue;
    if (changes.length) {
      if (kits.some(([, k]) => k === null)) throw new fl.FeatureError('look_layout', hex8(slot));
      out.push([slot, [va, vz], `[${keep.join(',')}]`, changes, where]);
    }
  }
  return [out, act];
}

// {problem, detail, lucia: [{record, kit, state, action, where, worn}]}: what apply would change.
export function read(b) {
  const s = new fl.Save(b);
  let inv;
  try { inv = s.text(money.SEC_INV); } catch (e) { if (e instanceof money.SaveError) return { problem: 'items_layout', detail: null, lucia: [] }; throw e; }
  if (inv === undefined) return { problem: 'items_layout', detail: null, lucia: [] };
  let found, act;
  try { [found, act] = plan(s.text(H.LOOKS), inv); } catch (e) {
    if (!(e instanceof fl.FeatureError)) throw e;
    return { problem: e.code, detail: e.detail ?? null, lucia: [] };
  }
  return { problem: null, detail: null, lucia: found.flatMap(([sl, , , ch, w]) => ch.map(([h, st, a]) => ({ record: hex8(sl), kit: hex8(h), state: hex8(st), action: a, where: w, worn: sl === act }))) };
}

// The section's document with the planned changes made on the parsed data (for the read-back).
function _expected(t, found, who) {
  const doc = loads(t);
  const e = doc[fl.CODE][fl.key(H.LOOKS)][H.K_OUTFITS].find((x) => x.$key === `0x${hex8(P.OUTFIT_KEY[who])}`);
  const by = new Map(found.map(([sl, , , ch]) => [sl, ch]));
  for (const r of e[H.K_SAVED]) {
    for (const [h, st, a] of by.get(parseInt(r.$key, 16)) || []) {
      const i = r[H.K_KITS].findIndex((k) => parseInt(k[P.K_KIT].$data, 16) === h && parseInt(k[P.K_KIT_STATE].$data, 16) === st);
      if (a === 'removed') r[H.K_KITS].splice(i, 1);
      else r[H.K_KITS][i][P.K_KIT_STATE].$data = `0x${hex8(H.BASE)}`;
    }
  }
  return doc;
}

// -> [Buffer, log].
export function apply(b, who = 'lucia') {
  const s = new fl.Save(b);
  const t = s.text(H.LOOKS);
  let inv;
  try { inv = s.text(money.SEC_INV); } catch (e) { if (e instanceof money.SaveError) throw new fl.FeatureError('items_layout'); throw e; }
  if (inv === undefined) throw new fl.FeatureError('items_layout');
  const [found] = plan(t, inv, who);
  if (!found.length) return [b, []];
  let t2 = t;
  for (const [, [x, y], nw] of [...found].sort((p, q) => q[1][0] - p[1][0])) t2 = t2.slice(0, x) + nw + t2.slice(y);
  let ok;
  try { ok = isDeepStrictEqual(loads(t2), _expected(t, found, who)); } catch { ok = false; }
  if (ok) { try { ok = plan(t2, inv, who)[0].length === 0; } catch (e) { if (!(e instanceof fl.FeatureError)) throw e; ok = false; } }
  if (!ok) throw new fl.FeatureError('verify_failed');
  s.set_text(H.LOOKS, t2);
  const out = s.build();
  const s2 = new fl.Save(out), s0 = new fl.Save(b);
  if (s0.secs.length !== s2.secs.length || s0.secs.some((x, i) => i !== s0.index(H.LOOKS) && x !== s2.secs[i])) throw new fl.FeatureError('verify_failed');
  const all = found.flatMap(([sl, , , ch, w]) => ch.map(([h, , a]) => [sl, h, a, w]));
  const rem = all.filter(([, , a, w]) => a === 'removed' && w === 'look'), remO = all.filter(([, , a, w]) => a === 'removed' && w === 'outfit');
  const base = all.filter(([, , a]) => a === 'base');
  const uniq = (xs) => [...new Set(xs)].sort();
  const log = [];
  if (rem.length) log.push({ what: FEATURE, feature: FEATURE, character: who, label: `Piercings taken out of her looks (${P.NAME[who]})`,
    from: rem.length, to: 0, kits: uniq(rem.map(([, h]) => hex8(h))), records: uniq(rem.map(([sl]) => hex8(sl))) });
  if (remO.length) log.push({ what: FEATURE, feature: FEATURE, character: who, label: `Piercings taken out of her outfits (${P.NAME[who]})`,
    from: remO.length, to: 0, kits: uniq(remO.map(([, h]) => hex8(h))), records: uniq(remO.map(([sl]) => hex8(sl))) });
  if (base.length) log.push({ what: FEATURE, feature: FEATURE, character: who, label: `Story hairstyle back to its base state (${P.NAME[who]})`,
    from: base.length, to: 0, records: uniq(base.map(([sl]) => hex8(sl))) });
  return [out, log];
}
