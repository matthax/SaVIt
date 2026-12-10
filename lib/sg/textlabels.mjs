// Port of NotHGM/save-garage engine/textlabels.py (GPL-3.0, with the additional terms in NOTICE): the game's on-screen
// text for IDs in the save that are the hash of their own text key (discovery entries, radio stations, outfit
// categories, places). Short UI strings only, for IDs seen in real saves. From data/sg/textlabels.json.
import { data } from './data.mjs';

const D = data('textlabels');
const imap = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));

// hash -> text
export const TEXT = imap(D.TEXT);
// IDs whose text is keyed by their own name plus a suffix: social media posts (start of the caption), news articles
// (headline) and accounts (handle). hash -> [kind, text]
export const SUFFIX_TEXT = imap(D.SUFFIX_TEXT);
