// Port of NotHGM/save-garage engine/meanings.py (GPL-3.0, with the additional terms in NOTICE): what unnamed stat keys
// hold, for the keys whose real name is still unknown. Descriptions worked out from how each value behaves across real
// saves, not the game's own names (the app shows them marked as such). hash -> text, from data/sg/meanings.json.
import { data } from './data.mjs';

const D = data('meanings');
const imap = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));

export const BASE = imap(D.BASE);
export const QUALIFIER = imap(D.QUALIFIER);
export const OWNER = imap(D.OWNER);
