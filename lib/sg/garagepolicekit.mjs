// Port of NotHGM/save-garage engine/garagepolicekit.py (GPL-3.0, with the additional terms in NOTICE): the game's police
// liveries (by department), light pattern sets and siren sound parts per police model, for garage.mjs LIGHTS AND SIREN
// (1.54.0; EXPERIMENTAL, not tested on a PS5). Generated data (data/sg/garagepolicekit.json).
// MODELS: Map {model hash: {sound: [parts], liveries: [[part, [department keys]], ...], lights: [[part, colours,
// emergency patterns, [department keys]], ...]}}: a part with no department key is a police configuration's own.
import { data } from './data.mjs';
import { memo, pymap } from './garagedata.mjs';

export const SIREN_SLOT = 0x6bb95519, LIGHTS_SLOT = 0x2964c66a, LIVERY_SLOT = 0x805d8f10;
export const SIREN_SOUNDS = memo(() => new Set(data('garagepolicekit').SIREN_SOUNDS));
export const DEPARTMENTS = memo(() => data('garagepolicekit').DEPARTMENTS);
export const MODELS = memo(() => pymap('garagepolicekit', 'MODELS'));
export const ALL_LIVERIES = memo(() => new Set([...MODELS().values()].flatMap((d) => d.liveries.map(([w]) => w))));
export const ALL_LIGHTS = memo(() => new Set([...MODELS().values()].flatMap((d) => d.lights.map((x) => x[0]))));
