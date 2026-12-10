// Port of NotHGM/save-garage engine/barberdata.py (GPL-3.0, with the additional terms in NOTICE), converted to
// data/sg/barberdata.json by scripts/pydata.mjs. What the game's barbers sell Lucia and Jason (1.55.0):
//   STYLES, COLOURS: per character, [item id, the game's name] of every hairstyle (slot 68146fbf) and hair colour
//     (slot c428c925) in that character's barber pools, in the catalogue's order.
//   BEARDS, BEARD_COLOURS: Jason's (slot 1eeeb258; slot 104ddb0a).
//   ALL_STYLES, ALL_COLOURS, ALL_BEARDS, ALL_BEARD_COLOURS: every item at those slots in the item database, sold or
//     not, so a look kit can be told apart (Sets of hex ids).
//   NAMES: the game's English name of each of those items. Display only.
import { data } from './data.mjs';

const D = data('barberdata');
export const STYLES = D.STYLES, COLOURS = D.COLOURS, BEARDS = D.BEARDS, BEARD_COLOURS = D.BEARD_COLOURS, NAMES = D.NAMES;
export const ALL_STYLES = new Set(D.ALL_STYLES), ALL_COLOURS = new Set(D.ALL_COLOURS);
export const ALL_BEARDS = new Set(D.ALL_BEARDS), ALL_BEARD_COLOURS = new Set(D.ALL_BEARD_COLOURS);
