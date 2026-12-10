// Port of NotHGM/save-garage engine/gundata.py (GPL-3.0, with the additional terms in NOTICE): the guns Save Garage can
// add, for guns.mjs (generated from 15 game saves). Data from data/sg/gundata.json; the two tables gundata.py builds
// with comprehensions (EXPERIMENTAL, and the Molotov and Flash Grenade in ALL_RECIPES) are built here.
//
// RECIPES, EXPERIMENTAL_RECIPES, ALL_RECIPES: weapon name -> [kit, kit slot, [[mod, mod slot], ...]] (names, or hashes
//   where the name isn't known; [null, null, []] for a weapon with no kit). THROWN: weapon -> [ammo item, amount].
// LUCIA, JASON: the verified weapons offered to each. EXPERIMENTAL: {lucia, jason} -> sorted weapon names.
// NOT_OFFERED: {lucia, jason} -> weapons with no recipe. EVIDENCE: weapon -> the saves it was seen in.
// THROWN_155, THROWN_COLUMNS: the Molotov and Flash Grenade (1.55.0) and their weapons-list DamageModes and $0x73d707b5.
import { data } from './data.mjs';

const D = data('gundata');
export const RECIPES = D.RECIPES;
export const THROWN = D.THROWN;                       // already holds THROWN_155 (THROWN.update in gundata.py)
export const LUCIA = D.LUCIA;
export const JASON = D.JASON;
export const NOT_OFFERED = D.NOT_OFFERED;
export const EVIDENCE = D.EVIDENCE;
export const EXPERIMENTAL_RECIPES = D.EXPERIMENTAL_RECIPES;
export const THROWN_155 = D.THROWN_155;
export const THROWN_COLUMNS = D.THROWN_COLUMNS;
// {**RECIPES, **EXPERIMENTAL_RECIPES}, then the 1.55.0 thrown weapons with no kit
export const ALL_RECIPES = { ...RECIPES, ...EXPERIMENTAL_RECIPES };
for (const sp of Object.keys(THROWN_155)) ALL_RECIPES[sp] = [null, null, []];
// the game-written EXPERIMENTAL_RECIPES plus verified recipes evidenced only for the other character, and the 1.55.0
// thrown weapons for both
const sorted = (xs) => [...new Set(xs)].sort();
export const EXPERIMENTAL = {
  lucia: sorted([...Object.keys(EXPERIMENTAL_RECIPES), ...JASON.filter((x) => !LUCIA.includes(x)), ...Object.keys(THROWN_155)]),
  jason: sorted([...Object.keys(EXPERIMENTAL_RECIPES), ...LUCIA.filter((x) => !JASON.includes(x)), ...Object.keys(THROWN_155)]),
};
