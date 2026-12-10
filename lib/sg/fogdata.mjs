// Port of NotHGM/save-garage engine/fogdata.py (GPL-3.0, with the additional terms in NOTICE): the map regions Save
// Garage knows, for fog.mjs. Generated from game-written saves (data/sg/fogdata.json).
// NAMED: the 52 named regions (regionType 2) as 'region_<name>'; a region's ID is joaat of its name. They are the
// qualifiers of the game's 'Region visited' stat.
// CELLS: the 837 unnamed map cells (regionType 1), as region IDs, sorted.
import { data } from './data.mjs';

const D = data('fogdata');
export const NAMED = D.NAMED;
export const CELLS = D.CELLS;
