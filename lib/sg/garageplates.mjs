// Port of NotHGM/save-garage engine/garageplates.py (GPL-3.0, with the additional terms in NOTICE): the game's
// plate_text part words (garage.mjs PLATES). A vehicle record's tag-1 word list can hold one word of the item database's
// slot plate_text (a622a940), each standing for one fixed plate string; when a record carries one the game shows that
// plate and writes it back over the tag-7 plate bytes, so whenever Save Garage writes a plate the player chose it also
// takes these words out of the record (garage.record_drop_words). Data: data/sg/garageplates.json.
import { data } from './data.mjs';
import { memo } from './garagedata.mjs';

export const PLATE_TEXT_SLOT = 0xa622a940;
export const PLATE_TEXT_WORDS = memo(() => new Set(data('garageplates').PLATE_TEXT_WORDS));
