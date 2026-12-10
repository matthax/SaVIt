// Port of NotHGM/save-garage engine/mm_gmods154.py (GPL-3.0, with the additional terms in NOTICE). MY MODS: Save Garage
// 1.54.0's garagemods kept unchanged, only for the part swap slot test (garage._swap_changes), so stacked My Mods parts
// come out as they did on 1.54 (1.55 counts the shop's shared parts as one-per-slot too). Data: data/sg/mm_gmods154.json.
import { data } from './data.mjs';
import { memo, pymap } from './garagedata.mjs';

const D = () => data('mm_gmods154');
export const SLOTS = memo(() => D().SLOTS);
export const MODS = memo(() => pymap('mm_gmods154', 'MODS'));
export const ITEMS = memo(() => D().ITEMS);
export const LOOSE = memo(() => D().LOOSE);

const wordCache = new Map();
// The words of a hex string of MODS or LOOSE.
export function words(x) {
  let out = wordCache.get(x);
  if (out) return out;
  out = [];
  for (let k = 0; k < x.length; k += 8) out.push(parseInt(x.slice(k, k + 8), 16));
  if (wordCache.size > 4096) wordCache.clear();
  wordCache.set(x, out);
  return out;
}

export const ITEM = memo(() => { const s = ITEMS(), out = new Map(); for (let k = 0; k < s.length; k += 16) out.set(parseInt(s.slice(k, k + 8), 16), parseInt(s.slice(k + 8, k + 16), 16)); return out; });
export const LOOSE_SLOT = memo(() => { const out = new Map(); for (const [s, x] of Object.entries(LOOSE())) for (const wd of words(x)) out.set(wd, s); return out; });
export const LABELS = memo(() => Object.fromEntries(SLOTS()));

const slotCache = new Map();
// Map {suffix: {options, stock, nullable}} of a model, in SLOTS order; empty for a model without mod slots.
export function slots(mh) {
  let out = slotCache.get(mh);
  if (out) return out;
  const m = MODS().get(mh) || {};
  out = new Map();
  for (const [s] of SLOTS()) if (Object.hasOwn(m, s)) out.set(s, { options: words(m[s][0]), stock: words(m[s][1]), nullable: m[s][2] });
  slotCache.set(mh, out);
  return out;
}
