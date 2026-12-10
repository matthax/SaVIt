// Port of NotHGM/save-garage engine/vehicleshare_data.py (GPL-3.0, with the additional terms in NOTICE): the frozen
// tables of the vehicle share code SGV1 (vehicleshare.mjs). A code names a known part word, child-row item or slot suffix
// by its index here; these tables never change. WORDS: part words, the most common first; ITEMS: child-row items;
// SUFFIXES: slot suffixes (slotid_vmod_<model>_base_<suffix>). Data: data/sg/vehicleshare_data.json.
import { data } from './data.mjs';
import { memo } from './garagedata.mjs';

const D = () => data('vehicleshare_data');
export const WORDS_HEX = memo(() => D().WORDS_HEX);
export const ITEMS_HEX = memo(() => D().ITEMS_HEX);
export const SUFFIXES = memo(() => D().SUFFIXES);
export const WORDS_CRC = 0x781d0181;
export const ITEMS_CRC = 0xe3e01cdf;

export function _words(x) {
  const out = [];
  for (let k = 0; k < x.length; k += 8) out.push(parseInt(x.slice(k, k + 8), 16));
  return out;
}
export const WORDS = memo(() => _words(WORDS_HEX()));
export const ITEMS = memo(() => _words(ITEMS_HEX()));
