// Port of NotHGM/save-garage engine/gamelabels.py (GPL-3.0, with the additional terms in NOTICE): what the game itself
// calls stats, qualifiers and stat owners, from its stats screens and text. Data only, from data/sg/gamelabels.json.
//
// GAME_LABELS: (base hash, qualifier hash, owner hash) -> the on-screen label; keyed by the tuple's JSON text
// ('[34805564,307971639,1532948478]'), and GAME_LABELS.get([b, q, o]) / .has([b, q, o]) take the tuple itself.
// QUALIFIER_LABELS, OWNER_LABELS: hash -> text, keyed by the decimal hash (QUALIFIER_LABELS[h] or .get(h, dflt)).
import { data } from './data.mjs';
import { pydict } from './itemnames.mjs';
import { u32 } from './py.mjs';

const tupleKey = (k) => (Array.isArray(k) ? JSON.stringify(k.map((x) => u32(x))) : String(k));
const D = data('gamelabels');
export const GAME_LABELS = pydict(D.GAME_LABELS, tupleKey);
export const QUALIFIER_LABELS = pydict(D.QUALIFIER_LABELS);
export const OWNER_LABELS = pydict(D.OWNER_LABELS);
