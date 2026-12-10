// Port of NotHGM/save-garage engine/sidemissionsdata.py (GPL-3.0, with the additional terms in NOTICE): the optional
// tasks sidemissions.mjs can record, as game-written saves hold them (generated there by
// tools/gen_sidemissions_manifest.py from 41 game-written saves of 9 players; a data module, no code).
// TASKS: content id -> {title: game text or null, type: CompletionType (2 optional, 3 story and optional), objective:
// done as an ambient objective (State 3), map: has a Discovery entry with the done bit, chapter: earliest chapter in
// progress of a save holding it, players: independent players who recorded it}, in content id order.
// REFUSED: content id -> why it is never written (choice groups, missables, story records).
// The tables are data/sg/sidemissionsdata.json.
import { data } from './data.mjs';

const D = data('sidemissionsdata');
const byId = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]).sort((a, z) => a[0] - z[0]));
export const TASKS = byId(D.TASKS);
export const REFUSED = byId(D.REFUSED);
