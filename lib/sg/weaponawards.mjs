// Port of NotHGM/save-garage engine/weaponawards.py (GPL-3.0, with the additional terms in NOTICE): the award the game
// writes for each standout weapon (the reward and ex-con finishes, and Gil's Kalinga .50), from the game's award
// catalogue. Data from data/sg/weaponawards.json.
//
// AWARDS: kit hash -> [award id, gun hash, kit slot], keyed by the decimal hash (AWARDS[h], .get(h), .has(h)). The award
// id is what a pickup appends to both characters' AwardIds ($0x767f4a33 / $0x1234eb01, with 1 in $0x1085b437); the kit
// goes under the gun in that slot (guns.mjs STANDOUT WEAPONS).
import { data } from './data.mjs';
import { pydict } from './itemnames.mjs';

export const AWARDS = pydict(data('weaponawards').AWARDS);
