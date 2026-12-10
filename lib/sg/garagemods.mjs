// Port of NotHGM/save-garage engine/garagemods.py (GPL-3.0, with the additional terms in NOTICE): the mod slots of the
// Garage's mod editor (garage.mjs MODS; EXPERIMENTAL, not tested on a PS5). Generated data (data/sg/garagemods.json):
// SLOTS: [suffix, label], the editor's order; MODS: {model hash: {suffix: [options, stock, nullable]}} with options and
// stock as strings of 8-hex part words (options may end in |<list>, a list of LISTS); ITEMS: 16-hex pairs (part word,
// item); LOOSE: {suffix: words}, the shop's shared parts of a slot; NEW: the 1.55.0 slots; SHARED; NOT_3D; NAMES:
// {name: words}; GROUPS: {wheel type: words}. Tables are lazy: call them (MODS(), ITEM(), ...).
import { data } from './data.mjs';
import { memo, pymap } from './garagedata.mjs';

const D = () => data('garagemods');
export const SLOTS = memo(() => D().SLOTS);
export const MODS = memo(() => pymap('garagemods', 'MODS'));
export const LISTS = memo(() => D().LISTS);
export const ITEMS = memo(() => D().ITEMS);
export const LOOSE = memo(() => D().LOOSE);
export const NEW = memo(() => new Set(D().NEW));
export const SHARED = memo(() => new Set(D().SHARED));
export const NOT_3D = memo(() => new Set(D().NOT_3D));
export const NAMES = memo(() => D().NAMES);
export const GROUPS = memo(() => D().GROUPS);

const wordCache = new Map();
// The words of a hex string of MODS or LOOSE; a MODS options string may end in |<list> references to LISTS (the shop's
// shared lists, written once), and then gives the union, sorted.
export function words(x) {
  let out = wordCache.get(x);
  if (out) return out;
  if (!x.includes('|')) {
    out = [];
    for (let k = 0; k < x.length; k += 8) out.push(parseInt(x.slice(k, k + 8), 16));
  } else {
    const [own, ...refs] = x.split('|');
    const all = new Set(words(own));
    for (const r of refs) for (const w of words(LISTS()[r])) all.add(w);
    out = [...all].sort((a, b) => a - b);
  }
  if (wordCache.size > 4096) wordCache.clear();
  wordCache.set(x, out);
  return out;
}

export const ITEM = memo(() => { const s = ITEMS(), out = new Map(); for (let k = 0; k < s.length; k += 16) out.set(parseInt(s.slice(k, k + 8), 16), parseInt(s.slice(k + 8, k + 16), 16)); return out; });
export const LOOSE_SLOT = memo(() => { const out = new Map(); for (const [s, x] of Object.entries(LOOSE())) for (const wd of words(x)) out.set(wd, s); return out; });
export const LABELS = memo(() => Object.fromEntries(SLOTS()));
export const NAME = memo(() => { const out = new Map(); for (const [n, x] of Object.entries(NAMES())) for (const wd of words(x)) out.set(wd, n); return out; });
export const GROUP = memo(() => { const out = new Map(); for (const [g, x] of Object.entries(GROUPS())) for (const wd of words(x)) out.set(wd, g); return out; });

const slotCache = new Map();
// Map {suffix: {options: [word, ...], stock: [word, ...], nullable}} of a model, in SLOTS order; empty for a model
// without mod slots. Shared between callers: never change it.
export function slots(mh) {
  let out = slotCache.get(mh);
  if (out) return out;
  const m = MODS().get(mh) || {};
  out = new Map();
  for (const [s] of SLOTS()) if (Object.hasOwn(m, s)) out.set(s, { options: words(m[s][0]), stock: words(m[s][1]), nullable: m[s][2] });
  slotCache.set(mh, out);
  return out;
}
