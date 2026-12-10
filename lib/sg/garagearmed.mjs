// Port of NotHGM/save-garage engine/garagearmed.py (GPL-3.0, with the additional terms in NOTICE): armed builds of the
// callable vehicles whose record carries no weapon mount (garage.mjs ARMED BUILDS; EXPERIMENTAL, NOT TESTED ON A PS5).
// Generated data (data/sg/garagearmed.json). ARMED: Map {model: build} in garagestock's shape (source 'gamedata-armed'):
// the game's configuration of the model with the most weapon-mount models, less the marker and the advanced and
// integrated tracker words; 'weapons' are its weapon-mount parts.
import { memo, pymap } from './garagedata.mjs';

export const ARMED = memo(() => pymap('garagearmed', 'ARMED', Number, (d) => ({ ...d, parts_hex: Array.isArray(d.parts_hex) ? d.parts_hex.join('') : d.parts_hex })));
