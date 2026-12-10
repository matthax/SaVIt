// Shared setup of group E's standout tests (garage_standout, garage_standout_where_186, garage_standouts_155,
// garage_config_looks, garage_toros_201): the port of save-garage's tests/test_garage_standout.py Standout.setUp, which
// those Python tests copy or borrow; and the real-save setup of garage_standouts_155, garage_game_variants and
// garage_tempesta_map_202 (read only, in memory).
import * as synth from './synth.mjs';
import * as T from './garagesynth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import { realSaves } from './real.mjs';

let cache = null;
// {base, garage: read(base), spot}: an empty synthetic garage save (_make_garage_save([])) merged with the vehicles
// compendium sections (veh_save()) the add path reads, and its first free spot that needs no Experimental. Built once:
// the Python setUp builds the same bytes for every test, and nothing changes them (apply returns a new Buffer).
export function standoutBase() {
  if (cache) return cache;
  const gar = new fl.Save(T._make_garage_save([]));
  const comp = new fl.Save(T.veh_save());
  const base = synth.container([...[garage.SEC_INV, garage.SEC_VEH].map((h) => [h, gar.text(h)]),
    ...comp.ents.map((e, i) => [e[0], comp.secs[i]])]);
  const r = garage.read(base);
  const spot = r.spots.find((o) => o.free && !o.experimental).id;
  cache = { base, garage: r, spot };
  return cache;
}

// The real saves for the checks save-garage ran on its private REAL / A6a saves (an add into a free spot of a standard
// garage, every other car as before): [{slot, base, spot, given}] for each real save on this machine (test/sg/real.mjs).
// base is the save as the game wrote it when it has a free spot needing no Experimental in a standard garage; when it
// has none (an early-story save), the same save with its first unowned standard garage given in memory (apply's
// properties.give, given: that garage's id), so the checks still run on game-written data. Nothing is written anywhere.
let realCache = null;
export function realGarageSaves() {
  if (realCache) return realCache;
  realCache = [];
  const freeStd = (r) => {
    const kinds = new Map(r.properties.map((p) => [p.id, p.kind]));
    return r.spots.find((o) => o.free && !o.experimental && kinds.get(o.property) === 'garage');
  };
  for (const { slot, jsav } of realSaves()) {
    let base = jsav, given = null;
    let r = garage.read(base);
    let o = freeStd(r);
    if (!o) {
      const p = r.properties.find((x) => x.kind === 'garage' && !x.owned);
      if (!p) continue;
      [base] = garage.apply(jsav, { properties: { give: [p.id] } });
      given = p.id;
      r = garage.read(base);
      o = freeStd(r);
    }
    if (o) realCache.push({ slot, base, spot: o.id, given, read: r });
  }
  return realCache;
}

// Standout.pick: an add of that standout into the spot
export const pick = (model, preset, spot = standoutBase().spot) => ({ model: fl.hexid(model), standout: fl.hexid(preset), spot });

// Python's dict(a, **b)
export const merge = (a, b) => ({ ...a, ...b });
