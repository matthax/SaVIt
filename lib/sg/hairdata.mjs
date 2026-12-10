// Port of NotHGM/save-garage engine/hairdata.py (GPL-3.0, with the additional terms in NOTICE): the game's hair kits by
// kind, so storyhair.mjs can tell Lucia's hair style and hair colour apart from the other kits in her PlayerAppearance
// records at any point of the story (a data module, no code).
// STYLES (1022) and COLOURS (1372): Sets of kit hashes (Numbers). NAMES (2394): '8 hex digits' -> a readable name, for
// the page only. The tables are data/sg/hairdata.json.
import { data } from './data.mjs';

const D = data('hairdata');
export const STYLES = new Set(D.STYLES.map((h) => parseInt(h, 16)));
export const COLOURS = new Set(D.COLOURS.map((h) => parseInt(h, 16)));
export const NAMES = D.NAMES;
