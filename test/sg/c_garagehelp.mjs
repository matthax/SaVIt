// Shared helpers of group C's Garage test ports (garage_mods, garage_mods_155, garage_mods_force_156, partswap_155,
// garage_moves): the small helpers those Python tests each define (view, car, changed_sections, model_of) and
// test_garage_moves.py's _with_parts. Nothing here writes a file.
import { realSaves } from './real.mjs';
import * as synth from './synth.mjs';
import * as T from './garagesynth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';

// [the inventory's view, the Vehicles section's records]
export function view(b) {
  const s = new fl.Save(b);
  return [garage._view(s.text(garage.SEC_INV)), fl.payload(s.text(garage.SEC_VEH), garage.SEC_VEH)[garage.K_RECORDS]];
}

// read()'s car with record id key
export const car = (b, key) => garage.read(b).vehicles.find((c) => c.key === fl.hexid(key));

// the hashes of the sections that differ between two saves (a Set of numbers)
export function changed_sections(a, b) {
  const ta = synth.sections(a), tb = synth.sections(b);
  return new Set([...new Set([...Object.keys(ta), ...Object.keys(tb)])].filter((k) => ta[k] !== tb[k]).map(Number));
}

export const model_of = (name) => [...garage.MODELS().values()].find((m) => m.name === name).hash;

// test_garage_moves.py _with_parts: the synthetic save with every section a whole save has for the garage (the
// compendium and stats too)
export function _with_parts(b) {
  const gs = new fl.Save(b), comp = new fl.Save(T.veh_save());
  return synth.container([...[garage.SEC_INV, garage.SEC_VEH].map((h) => [h, gs.text(h)]),
    ...comp.ents.map((e, i) => [e[0], comp.secs[i]])]);
}

// Saves with a free garage spot a parked car can be edited in (not a safehouse's parking) for the A6a checks that only
// need one: [{slot, b, spot}], a synthetic garage save (a parked Chavos XS in a 2-spot garage, so the check runs on
// every machine) and each real save on this computer that has such a spot.
export function freeSpotSaves() {
  const out = [];
  const syn = _with_parts(T._make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001 }]));
  for (const [slot, b] of [['synthetic', syn], ...realSaves().map((r) => [r.slot, r.jsav])]) {
    const free = garage.read(b).spots.find((s) => s.free && !s.ambient);
    if (free) out.push({ slot, b, spot: free.id });
  }
  return out;
}
