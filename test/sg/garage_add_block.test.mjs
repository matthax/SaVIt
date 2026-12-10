// Port of NotHGM/save-garage tests/test_garage_add_block.py (GPL-3.0, with the additional terms in NOTICE): an add with
// free spots refused (woodstret, 1.51.0), and the Garage says exactly why. The phone's 40 vehicles (vehicle_limit):
// every vehicle of the save counts, so a save at 40 refuses with garage spots free; and a story safehouse's parking takes
// a car only with Experimental on, so with no free garage spot the engine says parking_only, not no_free_spot. Left out:
// the Page class (save-garage's ui/app.js gaAddBlock run under Node, and its ui/i18n/*.json strings): Savit's page is its
// own. The playthrough saves (REAL, PARKING, MEGA) run on realSaves() instead, each check on the saves that meet its
// precondition (REAL: a garage spot free and a parked car, also checked on the synthetic save; PARKING: garages full,
// parking free; MEGA: at the vehicle limit with a spot free), skipping when none does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from './garagesynth.mjs';
import * as synth from './synth.mjs';
import { realSaves, hasRealSaves } from './real.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as garage from '../../lib/sg/garage.mjs';

// A garage_seen model with a record the save doesn't own.
function model(b) {
  const r = garage.read(b);
  return r.catalogue.find((c) => !c.owned && c.tag === 'garage_seen' && !c.noRecord && !c.special).model;
}
const realSkip = !hasRealSaves() && 'no real saves on this computer';

test('Engine: the vehicle limit refuses with spots free', () => {
  // the synthetic save (one parked car, two spots free, and the vehicles compendium a whole-save add writes) always, and
  // each real save that has a spot free and a parked car
  const g = new fl.Save(T._make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001 }])), c = new fl.Save(T.veh_save());
  const synthetic = synth.container([money.SEC_INV, garage.SEC_VEH].map((h) => [h, g.text(h)]).concat(c.ents.map((e, i) => [e[0], c.secs[i]])));
  const saves = [{ slot: 'synthetic', jsav: synthetic }, ...realSaves()];
  for (const { slot, jsav: b } of saves) {
    const r = garage.read(b);
    if (!(r.freeSpots > 0)) continue;
    const gone = r.vehicles.find((v) => v.where === 'garage' && v.spotId);
    if (!gone) continue;
    assert.ok(r.freeSpots > 0, slot);
    const was = garage.MAX_VEHICLES;
    let out;
    garage._set_switches({ maxVehicles: r.vehicles.length });   // mock.patch.object(garage, 'MAX_VEHICLES', ...)
    try {
      assert.throws(() => garage.apply(b, { add: [{ model: model(b) }] }), T.code('vehicle_limit'), slot);
      // a car out first makes room: remove and add in one edit goes through
      [out] = garage.apply(b, { remove: [gone.spotId], add: [{ model: model(b) }] });
    } finally {
      garage._set_switches({ maxVehicles: was });
    }
    assert.equal(garage.read(out).vehicles.length, r.vehicles.length, slot);
  }
});

test('Engine: only parking free says so', { skip: realSkip }, (t) => {
  let ran = 0;
  for (const { slot, jsav: b } of realSaves()) {
    const r = garage.read(b);
    const park = r.spots.filter((s) => s.free && s.experimental).map((s) => s.id);
    if (r.freeSpots !== 0 || !park.length || r.vehicles.length >= r.maxVehicles) continue;
    ran++;
    assert.equal(r.freeSpots, 0, slot);
    assert.ok(park.length, slot);
    assert.throws(() => garage.apply(b, { add: [{ model: model(b) }] }), T.code('parking_only'), slot);
    const [out] = garage.apply(b, { add: [{ model: model(b) }], experimental: true });   // with it, the parking takes it
    assert.equal(garage.read(out).spots.filter((s) => s.free && s.experimental).length, park.length - 1, slot);
  }
  if (!ran) t.skip('no real save has its garages full and parking free');
});

test('Engine: no spot at all is still no free spot', () => {
  const b = T._make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001 }, { model: 'tulip', spot: 1, key: 0x1002 },
    { model: 'comet7', spot: 2, key: 0x1003 }]);
  assert.throws(() => garage.apply(b, { add: [{ model: model(b) }] }), T.code('no_free_spot'));
});

test('Engine: the mega save', { skip: realSkip }, (t) => {
  let ran = 0;
  for (const { slot, jsav: b } of realSaves()) {
    const r = garage.read(b);
    const spot = r.spots.find((s) => s.free && !s.experimental);
    if (r.vehicles.length !== r.maxVehicles || !spot) continue;   // the mega save: 40 vehicles, 2 spots free
    ran++;
    assert.deepEqual([r.vehicles.length, r.maxVehicles], [40, 40], slot);
    assert.ok(r.freeSpots > 0, slot);
    assert.throws(() => garage.apply(b, { add: [{ model: model(b), spot: spot.id }] }), T.code('vehicle_limit'), slot);
  }
  if (!ran) t.skip('no real save is at the vehicle limit with a spot free');
});
