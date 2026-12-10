// Port of NotHGM/save-garage engine/itemnames.py (GPL-3.0, with the additional terms in NOTICE): known names for the
// game's inventory item and slot ids (joaat hashes of lower-case names) and the game's own text for items. Data only,
// from data/sg/itemnames.json (scripts/pydata.mjs); nothing here reads or writes a save.
//
// ITEM_NAMES, SLOT_NAMES: arrays of names. ITEM_LABELS: item hash -> the game's text. VEHICLE_MODELS: vehicle item hash
// -> its model. The two hash-keyed tables are plain objects keyed by the decimal hash (as the JSON has them), so
// ITEM_LABELS[h] works for a number h; .get(h, dflt) and .has(h) work too, as Python's dict.get and `in` do.
import { data } from './data.mjs';

const own = Object.prototype.hasOwnProperty;
// A table from data/sg as Python code reads a dict: o[k], plus non-enumerable get(k, dflt) and has(k). keyOf turns the
// key Python uses (an int, a tuple) into the JSON's key (its decimal text, its JSON array text).
export function pydict(o, keyOf = (k) => String(k)) {
  if (!own.call(o, 'get')) {
    Object.defineProperties(o, {
      get: { value: (k, dflt) => { const s = keyOf(k); return own.call(o, s) ? o[s] : dflt; } },
      has: { value: (k) => own.call(o, keyOf(k)) },
    });
  }
  return o;
}

const D = data('itemnames');
export const ITEM_NAMES = D.ITEM_NAMES;
export const SLOT_NAMES = D.SLOT_NAMES;
export const ITEM_LABELS = pydict(D.ITEM_LABELS);
export const VEHICLE_MODELS = pydict(D.VEHICLE_MODELS);
