// Port of NotHGM/save-garage engine/garagelooks.py (GPL-3.0, with the additional terms in NOTICE): game configuration
// looks (garage.mjs GAME CONFIGURATION LOOKS; 1.52.0, EXPERIMENTAL, NOT TESTED ON A PS5): the game's own configurations of
// a car that carry a part the Mod shop can't fit, added whole the way the standouts are. Generated data
// (data/sg/garagelooks.json). LOOKS: Map {tkey(model, key): recipe}, key = joaat("<model>_config_<n>"); CONFIG: the
// game's configuration number; NOTE: what the look has; BODY_KIT: its part in the body_kit slot.
import { memo, pymap, tupleKey } from './garagedata.mjs';

export const LOOKS = memo(() => pymap('garagelooks', 'LOOKS', tupleKey));
export const CONFIG = memo(() => pymap('garagelooks', 'CONFIG', tupleKey));
export const NOTE = memo(() => pymap('garagelooks', 'NOTE', tupleKey));
export const BODY_KIT = memo(() => pymap('garagelooks', 'BODY_KIT', tupleKey));
