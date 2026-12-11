// Merge Cars without the 3D studio. Save Garage's Merge Cars (My Mods, a feature by expcodes, github.com/expcodes/save-garage;
// EXPERIMENTAL, largely untested on a console) puts part words of any car on a parked car through garage's mmSwaps.
// Save Garage picks the parts in its 3D viewer; SaVIt lists them from the slot data the swap itself uses
// (mm_gmods154, Save Garage 1.54's garagemods), named by the shop's part names where they are known.
import * as fl from './sg/featurelib.mjs';
import * as G from './sg/garage.mjs';
import * as g154 from './sg/mm_gmods154.mjs';
import * as gmods from './sg/garagemods.mjs';

const hex = (x) => (x >>> 0).toString(16).padStart(8, '0');
const never = (w) => G.TRACKER_WORDS.has(w) || G.TRACKER_ITEMS.has(w) || G.OMITTED_PARTS.has(w);   // _swap_spec refuses these
const parse = (x) => { const s = String(x ?? '').toLowerCase(); if (!/^[0-9a-f]{1,8}$/.test(s)) throw new fl.FeatureError('bad_request'); return parseInt(s, 16) >>> 0; };

// The parts of donor model dh a car of model mh doesn't already have options for: [{slot, label, part, name, fit}].
// fit 'slot': the car has that slot, and the part takes the place of the one there; 'extra': a slot the car's model
// doesn't have, so the part is added beside the others and the game may not show it.
function donorParts(mh, dh) {
  const own = g154.slots(mh), LABELS = g154.LABELS(), NAME = gmods.NAME(), out = [];
  for (const [slot, x] of g154.slots(dh)) {
    for (const w of x.options) {
      if (never(w) || own.get(slot)?.options.includes(w)) continue;
      out.push({ slot, label: LABELS[slot] || slot, part: hex(w), name: NAME.get(w) ?? null, fit: own.has(slot) ? 'slot' : 'extra' });
    }
  }
  return out;
}

const donorCache = new Map();
// {model, slots: [{slot, label}], donors: [{model, label, parts, inSlots}], and with donor: donor, parts}
export function catalogue(model, donor = null) {
  const mh = parse(model);
  if (!g154.MODS().has(mh)) throw new fl.FeatureError('bad_request');
  const LABELS = g154.LABELS();
  let donors = donorCache.get(mh);
  if (!donors) {
    donors = [];
    for (const d of g154.MODS().keys()) {
      if (d === mh) continue;
      const ps = donorParts(mh, d);
      if (ps.length) donors.push({ model: hex(d), label: G.model_label(d), parts: ps.length, inSlots: ps.filter((p) => p.fit === 'slot').length });
    }
    donors.sort((a, b) => a.label.localeCompare(b.label));
    if (donorCache.size >= 32) donorCache.delete(donorCache.keys().next().value);
    donorCache.set(mh, donors);
  }
  const out = { experimental: true, tested: false, model: hex(mh), slots: [...g154.slots(mh).keys()].map((s) => ({ slot: s, label: LABELS[s] || s })), donors };
  if (donor !== null && donor !== undefined && donor !== '') {
    const dh = parse(donor);
    if (dh === mh || !g154.MODS().has(dh)) throw new fl.FeatureError('bad_request');
    Object.assign(out, { donor: hex(dh), parts: donorParts(mh, dh) });
  }
  return out;
}

// The part words on a car, named: [{part, slot, label, name, from}] for the words of a read() car's mods view.
// from: the first other model with that part, for a part a merge or another tool put there.
let wordIndex = null;
export function describe(model, words) {
  const mh = parse(model), own = g154.slots(mh), LABELS = g154.LABELS(), NAME = gmods.NAME();
  if (!wordIndex) {
    wordIndex = new Map();
    for (const [d, slots] of g154.MODS()) for (const [s, x] of g154.slots(d)) for (const w of x.options) if (!wordIndex.has(w)) wordIndex.set(w, [s, d]);
    for (const [w, s] of g154.LOOSE_SLOT()) if (!wordIndex.has(w)) wordIndex.set(w, [s, null]);
  }
  return (words || []).map((hx) => {
    const w = parse(hx), [slot, d] = wordIndex.get(w) || [null, null];
    // its own part, or a shared shop part (rims, liveries, aerials) any model may hold: not from another car
    const mine = slot !== null && (own.get(slot)?.options.includes(w) || own.get(slot)?.stock.includes(w) || g154.LOOSE_SLOT().has(w));
    return { part: hex(w), slot, label: slot ? LABELS[slot] || slot : null, name: NAME.get(w) ?? null,
      from: !mine && d !== null && d !== mh ? hex(d) : null, fromLabel: !mine && d !== null && d !== mh ? G.model_label(d) : null };
  });
}
