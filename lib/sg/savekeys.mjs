// Port of NotHGM/save-garage engine/savekeys.py (GPL-3.0, with the additional terms in NOTICE): names for the save's
// sections and JSON keys, where known (exact-case joaat of the name; confirmed or likely only). hash -> name, from
// data/sg/savekeys.json.
import { data } from './data.mjs';

const D = data('savekeys');
const imap = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));

export const SECTION_NAMES = imap(D.SECTION_NAMES);
export const KEY_NAMES = imap(D.KEY_NAMES);
