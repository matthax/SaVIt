// Port of NotHGM/save-garage engine/garmentfamilies.py (GPL-3.0, with the additional terms in NOTICE): garment
// families, every garment the page shows grouped the way the game groups it (one garment model and style, its colours
// as variants). DISPLAY ONLY: the page shows a family once with its colours as swatches; the editors still write each
// variant's own item hash, and nothing that checks or writes a save reads this table.
//
// FAMILIES: key -> [who, model, type, style, name, words, items]; key '<L|J>:<model>[:<style>]'. VARIANTS: item ->
// [key, colour, colour from ('game' | 'tag' | 'derived'), rgb, rgb from ('swatch' | 'preset' | 'thumb' | 'derived'),
// looks]. Generated tables in data/sg/garmentfamilies.json; the other try-on pieces (tryonpieces.family_rows) are merged
// in here, as the Python module does after its tables.
import { data } from './data.mjs';
import * as _tryon from './tryonpieces.mjs';
import { u32 } from './py.mjs';

const D = data('garmentfamilies');
export const FAMILIES = D.FAMILIES;
export const VARIANTS = D.VARIANTS;

// 1.54.0: the other try-on pieces (tryonpieces.py, display only), merged into the generated table
{
  const [fams, vars] = _tryon.family_rows();
  for (const [k, f] of Object.entries(fams)) {
    if (k in FAMILIES) {
      for (const h of f[6]) if (!FAMILIES[k][6].includes(h)) FAMILIES[k][6].push(h);
    } else FAMILIES[k] = f;
  }
  Object.assign(VARIANTS, vars);
}

const hex8 = (h) => u32(h).toString(16).padStart(8, '0');

// The family of an item (int or 8 hex digits): {key, who, model, type, style, name, words, items}, or null.
export function family(h) {
  const k = typeof h === 'string' ? h : hex8(h);
  const v = Object.hasOwn(VARIANTS, k) ? VARIANTS[k] : null;
  if (!v) return null;
  const f = FAMILIES[v[0]];
  return { key: v[0], who: f[0], model: f[1], type: f[2], style: f[3], name: f[4], words: f[5], items: f[6] };
}

// The table as the page reads it (items.catalog 'families'): {keys: [family key], fams: [[who, name, words]] (in the
// order of keys), vars: {item: [family index, colour, colour from ('g' game, 't' tag, 'd' derived), rgb, rgb from,
// looks]}}, the items family by family in the game's colour order.
export function for_page() {
  const keys = Object.keys(FAMILIES).sort();
  const at = new Map(keys.map((k, i) => [k, i]));
  const out = {};
  for (const k of keys) {
    for (const h of FAMILIES[k][6]) {
      const v = VARIANTS[h];
      out[h] = [at.get(k), v[1], (v[2] || '').slice(0, 1) || null, v[3], v[4], v[5]];
    }
  }
  return { keys, fams: keys.map((k) => [FAMILIES[k][0], FAMILIES[k][4], FAMILIES[k][5]]), vars: out };
}
