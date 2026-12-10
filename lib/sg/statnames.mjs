// Port of NotHGM/save-garage engine/statnames.py (GPL-3.0, with the additional terms in NOTICE): known names for the
// stat keys. The save stores stat names as joaat hashes of lower-case names; these were recovered by hashing candidate
// words against real saves (confirmed or likely only). INFERRED_BASE labels the stats whose real name is still unknown
// but whose meaning is clear from their values. The tables are data/sg/statnames.json.
import { data } from './data.mjs';

const D = data('statnames');
const imap = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));

export const BASE_NAMES = D.BASE_NAMES;
export const QUALIFIER_NAMES = D.QUALIFIER_NAMES;
export const OWNER_NAMES = D.OWNER_NAMES;
// Stats whose real name is still unknown, labelled with what the game's stats screens call them (hash -> label).
export const INFERRED_BASE = imap(D.INFERRED_BASE);
export const INFERRED_QUALIFIER = imap(D.INFERRED_QUALIFIER);
// Owner table: 0 is the game-wide total (story000), 1 is Lucia (charlucia), 2 is Jason (charjason).
export const OWNER_LABELS = imap(D.OWNER_LABELS);
