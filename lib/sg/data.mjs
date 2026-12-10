// The save-garage data tables (data/sg/<module>.json, written by scripts/pydata.mjs from the engine's Python data
// modules), loaded on first use. Inside the single-file build (savit.exe) they come from the executable's assets.
import fs from 'node:fs';
import { createRequire } from 'node:module';

const cache = new Map();
let sea = null;
try { const req = createRequire(import.meta.url); sea = req('node:sea'); if (!sea.isSea()) sea = null; } catch { sea = null; }

export function data(name) {
  if (cache.has(name)) return cache.get(name);
  const rel = `data/sg/${name}.json`;
  const text = sea ? sea.getAsset(rel, 'utf8') : fs.readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
  const v = JSON.parse(text);
  cache.set(name, v);
  return v;
}
// a lazily loaded table: lazy('itemcatalog', 'ITEMS')() -> the ITEMS value
export const lazy = (name, key) => () => data(name)[key];
// {"$big": "digits"} (an integer past 2^53 in a table) -> BigInt
export const bigOf = (x) => (x && typeof x === 'object' && '$big' in x ? BigInt(x.$big) : x);
