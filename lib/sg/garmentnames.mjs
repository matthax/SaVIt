// Port of NotHGM/save-garage engine/garmentnames.py (GPL-3.0, with the additional terms in NOTICE): readable names of
// wardrobe items and outfit pieces. DISPLAY ONLY: names for people to read on the page (items.catalog, outfiteditor's
// garments, equip.resolve, garments.build); nothing that checks or writes a save may read them.
//
// LABELS: item hash (8 hex digits) -> [words, style, colour, variant, src] (src: game, model, colour, described, drawn,
// tested, shop, name, costume, search or kind; see the Python docstring). The generated table is in
// data/sg/garmentnames.json; the other try-on pieces' names (tryonpieces.labels) are added here, as the Python does.
import { data } from './data.mjs';
import * as _tryon from './tryonpieces.mjs';
import { u32 } from './py.mjs';

export const LABELS = data('garmentnames').LABELS;
Object.assign(LABELS, _tryon.labels());   // 1.54.0: other characters' pieces to try on, names in English

const hex8 = (h) => u32(h).toString(16).padStart(8, '0');

// [words, style, colour, variant, src] of a hash (int or 8 hex digits), or null.
export function parts(h) {
  const k = typeof h === 'string' ? h : hex8(h);
  return Object.hasOwn(LABELS, k) ? LABELS[k] : null;
}

// The readable name of a hash, or null: "Crewneck T-shirt, style 35, colour 24".
export function label(h) {
  const p = parts(h);
  if (!p) return null;
  const [w, style, colour, variant] = p;
  const out = [w];
  if (style !== null) out.push(`style ${style}`);
  if (colour !== null) out.push(`colour ${colour}`);
  if (variant !== null) out.push(`variant ${variant}`);
  return out.join(', ');
}
