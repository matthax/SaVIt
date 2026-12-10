// Port of NotHGM/save-garage engine/garagestock.py (GPL-3.0, with the additional terms in NOTICE): stock vehicle build
// parts for garage.mjs (generated data, data/sg/garagestock.json). Native stock configurations from the SaveRift native
// vehicle catalog (Apache-2.0), shared community builds from Neon Tide (GPL-3.0-or-later), and the PS5-tested standout
// builds; only part-hash lists, configuration and preset hashes. STOCK: Map {model hash: build}.
import { data } from './data.mjs';
import { memo } from './garagedata.mjs';

export const _ROWS = memo(() => data('garagestock')._ROWS);
export const _PS5_ROWS = memo(() => data('garagestock')._PS5_ROWS);
export const _NOTES = memo(() => data('garagestock')._NOTES);

export const STOCK = memo(() => new Map([..._ROWS(), ..._PS5_ROWS()].map(([mh, spec, cfg, preset, src, ups, phex]) => [mh, {
  kind: 'stock', model: mh, spec, config: cfg, preset, source: src,
  words: Math.floor(phex.length / 8), bytes: 74 + Math.floor(phex.length / 2), upgrades: ups, note: _NOTES()[src], parts_hex: phex,
}])));
