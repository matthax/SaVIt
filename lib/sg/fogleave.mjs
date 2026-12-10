// Port of NotHGM/save-garage engine/fogleave.py (GPL-3.0, with the additional terms in NOTICE): the map lists of the
// owner's game-written saves, for fog.mjs's leave-one-region reveal (data/sg/fogleave.json).
// SNAPSHOTS: [save, named regions held as bits over fogdata.NAMED, cells held as bits over fogdata.CELLS], the bits as
// hex, bit i = entry i. A cell held in a list that lacks a named region was uncovered while none of that region was,
// so it is not one of that region's cells (see fog.mjs, LEAVE ONE REGION).
import { data } from './data.mjs';

export const SNAPSHOTS = data('fogleave').SNAPSHOTS;
