// Port of NotHGM/save-garage engine/garmentdrops.py (GPL-3.0, with the additional terms in NOTICE): the 934 garments the
// game dropped from a PS5 inventory after a load and save (data only: data/sg/garmentdrops.json).
// DROPPED: Set of the garments' item hashes (Numbers).
import { data } from './data.mjs';

export const DROPPED = new Set(data('garmentdrops').DROPPED.map((h) => parseInt(h, 16)));
