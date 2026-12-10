// Port of NotHGM/save-garage engine/completiondata.py (GPL-3.0, with the additional terms in NOTICE): the game's stunt
// list, by type, for the Completion tab. Each stunt is a stats qualifier with its own rows (found, completionstate,
// numtimescompleted, best-run records): 130 stunt jumps, 25 base jumps, and the 202 under-the-bridge flights and 40 knife
// flights listed together. The tables are data/sg/completiondata.json (scripts/pydata.mjs).
import { data } from './data.mjs';

const D = data('completiondata');
export const STUNT_JUMPS = D.STUNT_JUMPS;
export const BASE_JUMPS = D.BASE_JUMPS;
export const BRIDGES_AND_KNIFE_FLIGHTS = D.BRIDGES_AND_KNIFE_FLIGHTS;
