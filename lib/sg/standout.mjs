// Port of NotHGM/save-garage engine/standout.py (GPL-3.0, with the additional terms in NOTICE): Standout Vehicles
// (garage.mjs STANDOUT VEHICLES; pull request #92 by DKSus17): the recipe checksum, the tracker parts and rows a recipe
// never carries, and the optional captures. The recipes are in standoutdata (generated). Recipes are keyed by
// py.tkey(model, preset).
import fs from 'node:fs';
import zlib from 'node:zlib';
import { joaat } from './money.mjs';
import * as garagelooks from './garagelooks.mjs';
import * as garagevariants from './garagevariants.mjs';
import { RECIPES } from './standoutdata.mjs';
import { memo } from './garagedata.mjs';
import { tkey } from './py.mjs';

// the captures (DKSus17's own, on his PS5), where Savit ships them; save-garage keeps them in ui/art/standouts
export const ART = new URL('../../public/art/standouts/', import.meta.url);
// a plate a recipe comes with (none since 1.51.0)
export const PLATES = {};
// TRACKERS (garage.mjs): integrated_tracker, advanced_tracker and two more tracker parts the research recipes name
export const TRACKER_PARTS = new Set([0x3a402c7e, 0x499debec, 0x6cfddd3e, 0xbcd8a25f]);
export const TRACKER_ITEMS = new Set([0x24532939, 0x2650b00f]);     // vehiclemod_integrated_tracker, vehiclemod_advanced_tracker
// GAME CONFIGURATION LOOKS (1.52.0) and GAME VARIANTS (1.54.0, 1.55.0): all added the same way ("standout": <key>)
export const CONFIG_LOOKS = memo(() => new Map([...garagelooks.LOOKS(), ...garagevariants.LOOKS()]));
export const GAME = () => garagevariants.STANDOUTS();
export const CALLED = () => garagevariants.CALLED();
export const MISSION = () => garagevariants.MISSION();
export const ALL = memo(() => new Map([...RECIPES(), ...CONFIG_LOOKS(), ...GAME(), ...CALLED(), ...MISSION()]));
// the recipes by preset hash (the value the game writes in a standout's row): {preset: [model, preset]}
export const BY_PRESET = memo(() => new Map([...ALL().keys()].map((k) => { const [model, preset] = k.split(',').map(Number); return [preset, [model, preset]]; })));
// RECIPE_NOTES (1.56.0, GitHub #201): a standout whose signature look is a mission-only modkit
export const RECIPE_NOTES = new Map([
  [tkey(0xba5334ac, 0x842a9a8f),
    'In the game this Toros gets its gold body and scorched rear from its mission, and the game does not put that '
    + 'look on a car you own, so an added one keeps the plain dark paint of the base model. For a gold Toros you can '
    + 'keep, add the Lustrous Toros instead.'],
]);

// The recipe of a standout or a game configuration look, or null.
export function recipe(model, preset) {
  const k = tkey(model, preset);
  return RECIPES().get(k) || CONFIG_LOOKS().get(k) || GAME().get(k) || CALLED().get(k) || MISSION().get(k) || null;
}
// [[[model, preset], recipe]]: the standouts, then the game configuration looks, the game's standouts, the called
// aircraft standouts and the mission looks.
export function offered() {
  const pair = (k) => k.split(',').map(Number);
  return [...RECIPES(), ...CONFIG_LOOKS(), ...GAME(), ...CALLED(), ...MISSION()].map(([k, r]) => [pair(k), r]);
}
// The game's configuration number a look or a game standout is (what the 3D view shows), or null.
export function config(model, preset) {
  const c = garagelooks.CONFIG().get(tkey(model, preset));
  return c !== undefined && c !== null ? c : (garagevariants.CONFIG().get(tkey(model, preset)) ?? null);
}
// 'standout' (DKSus17's, tested on his PS5), 'look', 'game' (1.54.0), 'called' (1.55.0) or 'mission' (1.55.0).
export function kind(model, preset) {
  const k = tkey(model, preset);
  return RECIPES().has(k) ? 'standout' : CONFIG_LOOKS().has(k) ? 'look' : CALLED().has(k) ? 'called' : MISSION().has(k) ? 'mission' : 'game';
}
// True for a standout added only called with ScooterBrothers in a road car's slot (CALLED).
export const called = (model, preset) => CALLED().has(tkey(model, preset));
// [the mission version's model hash, the parts left out] of a mission look, or null.
export function mission(model, preset) {
  const k = tkey(model, preset);
  return MISSION().has(k) ? [garagevariants.MODEL3D().get(k), garagevariants.DROPPED().get(k)] : null;
}
// What a look has, or why a car is called rather than driven out, or why a standout's signature look cannot be carried
// on an owned car, or null.
export const note = (model, preset) => garagevariants.NOTE().get(tkey(model, preset)) || RECIPE_NOTES.get(tkey(model, preset)) || null;
export const tracker_slot = (model) => joaat(`slotid_vmod_${model}_base_tracker`);
// Bind the component words and child rows to the identity checked by the generator.
export function checksum(model, preset, recipe) {
  const values = [model, preset, recipe.spec, recipe.item, recipe.saved_preset, recipe.parts, recipe.children];
  return zlib.crc32(Buffer.from(JSON.stringify(values), 'ascii')) >>> 0;
}
// The capture's file name, or null for the vehicle icon.
export function picture(model, preset) {
  const name = `${(model >>> 0).toString(16).padStart(8, '0')}-${(preset >>> 0).toString(16).padStart(8, '0')}.webp`;
  try { return fs.statSync(new URL(name, ART)).isFile() ? name : null; } catch { return null; }
}
