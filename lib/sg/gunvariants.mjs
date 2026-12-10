// Port of NotHGM/save-garage engine/gunvariants.py (GPL-3.0, with the additional terms in NOTICE): weapon variants
// (finishes), extra parts and more gun recipes for guns.mjs, generated from decrypted game saves. Hashes only. Data from
// data/sg/gunvariants.json.
//
// RECIPES: weapon name -> [kit, kit slot, [[mod, slot], ...]] for guns without a gundata recipe ([null, null, []] for a
//   bare weapon row). KIT_SLOT: gun hash -> the slot every kit of that gun sits in. VARIANTS: gun hash -> [kit slot,
//   [finishes seen under that gun]]. NAMED_VARIANTS: gun hash -> [finishes the game names that no save shows].
//   EXTRA_MODS: gun hash -> [default kit, [[part, slot], ...] owned in some save beyond the default ones].
//   The gun-hash tables are keyed by the decimal hash: KIT_SLOT[h], .get(h, dflt), .has(h).
// DISCOVERED: a Set of the weapon hashes the compendium listed as discovered in the saves.
import { data } from './data.mjs';
import { pydict } from './itemnames.mjs';

const D = data('gunvariants');
export const RECIPES = D.RECIPES;
export const KIT_SLOT = pydict(D.KIT_SLOT);
export const VARIANTS = pydict(D.VARIANTS);
export const NAMED_VARIANTS = pydict(D.NAMED_VARIANTS);
export const EXTRA_MODS = pydict(D.EXTRA_MODS);
export const DISCOVERED = new Set(D.DISCOVERED);
