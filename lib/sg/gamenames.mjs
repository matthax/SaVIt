// Port of NotHGM/save-garage engine/gamenames.py (GPL-3.0, with the additional terms in NOTICE): the game's own names
// for items and vehicles Save Garage had no game text for (generated from the game's item database and English text).
// DISPLAY ONLY: names for people to read; nothing that checks or writes a save reads them (guns.mjs doesn't).
//
// ITEMS: '8 hex digits' -> [name, variant or null]; VEHICLES: '8 hex digits' -> name; COLOURWAYS: '8 hex digits' -> the
// name of the item's colour or print. text(h), colourway(h), vehicle(h) take a number or 8 hex digits.
import { data } from './data.mjs';
import { pydict } from './itemnames.mjs';
import { u32 } from './py.mjs';

const hexKey = (h) => (typeof h === 'string' ? h : u32(h).toString(16).padStart(8, '0'));
const D = data('gamenames');
export const ITEMS = pydict(D.ITEMS, hexKey);
export const VEHICLES = pydict(D.VEHICLES, hexKey);
export const COLOURWAYS = pydict(D.COLOURWAYS, hexKey);

// The game's name of an item, its variant in brackets ("Pajama T-Shirt (Cream Bunny Print)"), or null.
export function text(h) {
  const p = ITEMS.get(h);
  return p ? p[0] + (p[1] ? ` (${p[1]})` : '') : null;
}
// The game's name of an item's colour or print where the item's own name has no text (COLOURWAYS), or null.
export const colourway = (h) => COLOURWAYS.get(h) ?? null;
// The game's name of a vehicle model, or null.
export const vehicle = (h) => VEHICLES.get(h) ?? null;
