// Port of NotHGM/save-garage engine/teleportdata.py (GPL-3.0, with the additional terms in NOTICE): the places
// teleport.mjs offers. SPOTS (data/sg/teleportdata.json) is generated from game-written saves.
// SPOTS: [id, area, what, n, kind, x, y, z], z as written to the save; n numbers the spots of an area with the same
// 'what' (0 when there is one).
//   kind 'save':   where the game itself loaded a player in (ScriptInitialSpawn LastSavePosition of a save); 'what' is
//                  the mission the save was made after when the save came with its English title, else ''.
//   kind 'ground': a Robbery LocationRecords position (a place the game recorded a crime at); 'what' is the kind of
//                  place the game gives it, and 1 m is added to its floor height.
// AREAS: the game's map regions have no coordinates in a save, so the area names are a rough split of the map.
import { data } from './data.mjs';

const D = data('teleportdata');
export const AREA_ORDER = D.AREA_ORDER;
export const SPOTS = D.SPOTS;

// The rough area name for a position (see AREAS above).
export function area_of(x, y) {
  if (y < -4500) return 'Leonida Keys';
  if (x < -5400 && 2200 < y && y < 4600) return 'Port Gellhorn';
  if (x > -3000 && -2600 < y && y < 1700) return 'Vice City';
  if (y >= 4600) return 'North Leonida';
  if (x <= -4500) return 'West Leonida';
  return 'Central Leonida';
}
