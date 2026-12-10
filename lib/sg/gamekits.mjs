// Port of NotHGM/save-garage engine/gamekits.py (GPL-3.0, with the additional terms in NOTICE): gun recipes from the
// game's own item database, for guns.mjs: guns the gun shop sells whose default kit no game-written save showed bought
// (the Hillinger M306 TMR, the seven More guns that came with only a finish, five 1.55.0 shop guns and the Goodwin LMG
// 6's standard kit). Hashes and names only. Data from data/sg/gamekits.json.
//
// RECIPES: weapon name -> [kit, kit slot, [[part, part slot], ...]] (names, or hashes where the names aren't known).
// NEW_155: the weapons 1.55.0 added. FINISH_ONLY_BEFORE: gun hash -> the finish earlier versions added it with.
// HASHES: name -> its hash (checked in the tests). LABELS: gun hash -> the game's name.
// The hash-keyed tables are keyed by the decimal hash: FINISH_ONLY_BEFORE[h], .get(h), .has(h).
import { data } from './data.mjs';
import { pydict } from './itemnames.mjs';

const D = data('gamekits');
export const RECIPES = D.RECIPES;
export const NEW_155 = D.NEW_155;
export const FINISH_ONLY_BEFORE = pydict(D.FINISH_ONLY_BEFORE);
export const HASHES = D.HASHES;
export const LABELS = pydict(D.LABELS);
