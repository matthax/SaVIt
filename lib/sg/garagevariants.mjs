// Port of NotHGM/save-garage engine/garagevariants.py (GPL-3.0, with the additional terms in NOTICE): the game's vehicle
// variants added in 1.54.0 (garage.mjs GAME VARIANTS; EXPERIMENTAL). Generated data (data/sg/garagevariants.json).
// GAME_STOCK: Map {model: build} (garagestock's shape, source 'gamedata'); LOOKS, STANDOUTS, CALLED (1.55.0, aircraft
// standouts added only called with ScooterBrothers), MISSION (1.55.0, mission versions as looks of their base model):
// Map {tkey(model, key): recipe}; CONFIG: {tkey: configuration number or null}; NOTE; MODEL3D; DROPPED; OVERSIZED (a Set
// of tkeys); POLICE_SPEC: Map {model: <model>_police_spec}.
import { data } from './data.mjs';
import { memo, pymap, tupleKey } from './garagedata.mjs';

const N = 'garagevariants';
const joinHex = (d) => ({ ...d, parts_hex: Array.isArray(d.parts_hex) ? d.parts_hex.join('') : d.parts_hex });
export const GAME_STOCK = memo(() => pymap(N, 'GAME_STOCK', Number, joinHex));
export const LOOKS = memo(() => pymap(N, 'LOOKS', tupleKey));
export const STANDOUTS = memo(() => pymap(N, 'STANDOUTS', tupleKey));
export const CALLED = memo(() => pymap(N, 'CALLED', tupleKey));
export const MISSION = memo(() => pymap(N, 'MISSION', tupleKey));
export const CONFIG = memo(() => pymap(N, 'CONFIG', tupleKey));
export const NOTE = memo(() => pymap(N, 'NOTE', tupleKey));
export const MODEL3D = memo(() => pymap(N, 'MODEL3D', tupleKey));
export const DROPPED = memo(() => pymap(N, 'DROPPED', tupleKey));
export const OVERSIZED = memo(() => new Set(data(N).OVERSIZED.map((k) => k.join(','))));
export const POLICE_SPEC = memo(() => pymap(N, 'POLICE_SPEC'));
