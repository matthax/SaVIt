// Port of NotHGM/save-garage engine/garagedata.py (GPL-3.0, with the additional terms in NOTICE): the Garage's
// catalogue (generated data, data/sg/garagedata.json). MODELS: [name, hash, item, label, class, gameClass, tag, seen,
// trunk, edition, reason]; DONORS: {model hash: donor record}; EDITION_CARS: {model name: edition car}; PROPERTIES:
// [id, kind, name, label, storage, containers, layout, section, state, counted, sold, storyGiven].
//
// Also the helpers the other garage data wrappers use: a Python dict keyed by ints, read from its JSON in the order the
// Python wrote it (JSON.parse puts integer-like keys in ascending order), and tuple keys as py.tkey strings.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { data } from './data.mjs';
import * as fl from './featurelib.mjs';
import { tkey } from './py.mjs';

let sea = null;
try { const req = createRequire(import.meta.url); sea = req('node:sea'); if (!sea.isSea()) sea = null; } catch { sea = null; }
const rawCache = new Map();
function rawText(name) {
  if (rawCache.has(name)) return rawCache.get(name);
  const rel = `data/sg/${name}.json`;
  const text = sea ? Buffer.from(sea.getAsset(rel, 'utf8'), 'utf8').toString('latin1') : fs.readFileSync(new URL(`../../${rel}`, import.meta.url), 'latin1');
  rawCache.set(name, text);
  return text;
}
// the keys of data(name)[...path] in the order they are written (the Python dict's order)
export function keyOrder(name, ...path) {
  const t = rawText(name);
  const [s] = fl.walk(t, ...path);
  return fl.members(t, s).map((m) => Buffer.from(m[0], 'latin1').toString('utf8'));
}
// '[1,2]' (pydata's tuple key) -> tkey(1, 2)
export const tupleKey = (k) => tkey(...JSON.parse(k));
// a Python dict of data(name)[key] as a Map in the Python order; keys converted by conv (Number for int keys)
export function pymap(name, key, conv = Number, val = (x) => x) {
  const obj = data(name)[key];
  return new Map(keyOrder(name, key).map((k) => [conv(k), val(obj[k])]));
}
const memo = (fn) => { let v, done = false; return () => { if (!done) { v = fn(); done = true; } return v; }; };
export { memo };

export const MODELS = memo(() => data('garagedata').MODELS);
export const DONORS = memo(() => pymap('garagedata', 'DONORS'));
export const EDITION_CARS = memo(() => data('garagedata').EDITION_CARS);
export const PROPERTIES = memo(() => data('garagedata').PROPERTIES);
