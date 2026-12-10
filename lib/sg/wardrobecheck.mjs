// Port of NotHGM/save-garage engine/wardrobecheck.py (GPL-3.0, with the additional terms in NOTICE): earlier clothing
// edits that aren't on the PS5 any more (1.52.0): whether the clothes an earlier edit gave Lucia or Jason are in any save
// of a new download (GET /api/wardrobe-check). Nothing here writes a save.
//
// The newest earlier download whose saved edits gave at least MIN_GARMENTS catalogue garments (items.apply's 'add',
// clothing only; given(): only those the edited copy owns and the original didn't) is the one checked. Each save of
// the new download counts as holding those clothes when each character owns at least HELD of the garments added for
// it: 'present' (the save that was edited holds them), 'elsewhere' (another save of the download does), 'missing'
// (none does), 'unchecked' (none does, but a save couldn't be read). Saved outfits aren't checked.
import * as guns from './guns.mjs';
import * as items from './items.mjs';
import * as fl from './featurelib.mjs';
import * as money from './money.mjs';
import { data } from './data.mjs';
import { ValueError } from './py.mjs';

export const MIN_GARMENTS = 5;     // an earlier edit that added fewer garments isn't checked: too few to tell
export const HELD = 0.9;           // the share of the added garments a save must own, per character, to count as holding them
export const CLOTHING = new Set(data('itemcatalog').ITEMS.filter((e) => e.k === 'clothing').map((e) => e.id));
let WHO;
export const WHO_ = () => (WHO ??= guns.CHARACTERS.map(([k]) => k));

// the errors Python catches as a damaged or unreadable save (FeatureError, SaveError, struct.error, ValueError,
// KeyError, TypeError, IndexError): a missing key or index is a TypeError here, a bad number a RangeError, bad JSON a
// SyntaxError
const unreadable = (e) => e instanceof money.SaveError || e instanceof ValueError || e instanceof TypeError || e instanceof RangeError || e instanceof SyntaxError;
const hex8 = (h) => fl.hexid(h);
const asSet = (x) => (x instanceof Set ? x : new Set(x || []));
const size = (x) => (x instanceof Set ? x.size : (x || []).length);

// {who: Set of garment ids (int)} that a saved edit's 'items' added: catalogue clothing only.
export function added(edits) {
  const out = Object.fromEntries(WHO_().map((w) => [w, new Set()]));
  const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const choice = isObj(edits) ? edits.items : null;
  const adds = isObj(choice) ? choice.add : null;
  for (const e of Array.isArray(adds) ? adds : []) {
    if (!isObj(e) || !Object.hasOwn(out, e.owner) || (e.gun !== undefined && e.gun !== null)) continue;
    let h;
    try {
      h = items._hex(e.item);
    } catch (err) {
      if (err instanceof money.SaveError || err instanceof ValueError || err instanceof TypeError) continue;
      throw err;
    }
    if (CLOTHING.has(hex8(h))) out[e.owner].add(h);
  }
  return out;
}

export const total = (garments) => Object.values(garments).reduce((s, v) => s + size(v), 0);

// {who: Set of every item id the character has}, or null when save b's inventory can't be read.
export function _have(b) {
  try {
    const [, invs] = guns._inventories(new fl.Save(b).text(money.SEC_INV));
    return Object.fromEntries(guns.CHARACTERS.map(([who, , nth]) => [who, new items._State(invs[nth], who).have]));
  } catch (e) {
    if (unreadable(e)) return null;
    throw e;
  }
}

// {who: how many of garments[who] save b owns}, or null when its inventory can't be read.
export function owned(b, garments) {
  const have = _have(b);
  if (have === null) return null;
  return Object.fromEntries(WHO_().map((w) => [w, [...asSet(garments[w])].filter((g) => have[w].has(g)).length]));
}

// What an earlier edit gave, {who: garment ids}: the garments its saved edits asked for (added()) that the edited copy
// owns and the original didn't, when both copies can be read; else what it asked for.
export function given(edits, before = null, after = null) {
  const asked = added(edits);
  const old = before ? _have(before) : null, nw = after ? _have(after) : null;
  if (old === null || nw === null) return asked;
  return Object.fromEntries(WHO_().map((w) => [w, new Set([...asked[w]].filter((g) => nw[w].has(g) && !old[w].has(g)))]));
}

// Whether a save's counts (owned()) hold at least HELD of what was added for each character.
export function holds(counts, garments) {
  if (counts === null || counts === undefined) return false;
  return Object.keys(garments).filter((w) => size(garments[w])).every((w) => counts[w] >= HELD * size(garments[w]));
}

// an OSError: a file the callable couldn't read
const osError = (e) => e instanceof Error && (typeof e.errno === 'number' || typeof e.syscall === 'string');

// earlier: {file, download, garments: added()} or null; saves: [[file, Buffer or a function returning one]] of the new
// download -> {status: null | 'present' | 'elsewhere' | 'missing' | 'unchecked', file, download, garments (how many
// were added), holding: [files of the download holding them]}. incomplete is true when there are skipped slots.
export function check(earlier, saves, incomplete = false) {
  const out = { status: null, file: null, download: null, garments: 0, holding: [] };
  if (!earlier || total(earlier.garments || {}) < MIN_GARMENTS) return out;
  const g = earlier.garments;
  Object.assign(out, { file: earlier.file, download: earlier.download, garments: total(g) });
  for (const [file, d] of saves) {
    let b;
    try {
      b = typeof d === 'function' ? d() : d;
    } catch (e) {
      if (!osError(e)) throw e;
      incomplete = true;
      continue;
    }
    const counts = owned(b, g);
    if (counts === null) incomplete = true;
    else if (holds(counts, g)) out.holding.push(file);
  }
  out.status = out.holding.includes(earlier.file) ? 'present' : out.holding.length ? 'elsewhere' : incomplete ? 'unchecked' : 'missing';
  return out;
}
