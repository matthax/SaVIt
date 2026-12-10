// Port of NotHGM/save-garage engine/vehiclenames.py (GPL-3.0, with the additional terms in NOTICE): the phone vehicle
// app's car names (Scooter Bros, Rename), for the Garage's app name and vehicle share codes. A name is two words from the
// game's fixed lists VEH_NAME_1..56 and VEH_LAST_NAME_1..63, kept in the vehicle row's columns NameOptions1 (garage.V_B3)
// and NameOptions2 (garage.V_A5) as the word's text label hash in a signed int32; 0 is no word. NAMES: [label, hash,
// English text] in the game's order (the index a share code uses, 1-based). Data: data/sg/vehiclenames.json.
import { data } from './data.mjs';
import { memo } from './garagedata.mjs';

export const NAMES = memo(() => data('vehiclenames').NAMES);
export const GERMAN = memo(() => data('vehiclenames').GERMAN);
export const BY_HASH = memo(() => new Map(NAMES().map(([label, h, en]) => [h, [label, en]])));
export const INDEX = memo(() => new Map(NAMES().map(([, h], i) => [h, i + 1])));

// The English text of a name word by its hash (an int, signed or not), or null.
export function word(h) {
  const x = typeof h === 'number' && Number.isInteger(h) ? BY_HASH().get(h >>> 0) : typeof h === 'bigint' ? BY_HASH().get(Number(BigInt.asUintN(32, h))) : undefined;
  return x ? x[1] : null;
}
// The app name of a car from its two columns, the words joined by a space; null when neither holds a word.
export function text(n1, n2) {
  const ws = [word(n1), word(n2)].filter(Boolean);
  return ws.join(' ') || null;
}
