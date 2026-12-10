// Port of NotHGM/save-garage engine/standoutdata.py (GPL-3.0, with the additional terms in NOTICE): the Standout
// Vehicles recipes (pull request #92 by DKSus17; generated data, data/sg/standoutdata.json). RECIPES: Map
// {tkey(model, preset): recipe} with name, source, spec, item, saved_preset, checksum, parts and children.
import { memo, pymap, tupleKey } from './garagedata.mjs';

export const RECIPES = memo(() => pymap('standoutdata', 'RECIPES', tupleKey));
