// Port of NotHGM/save-garage tests/test_garage_replace_config.py (GPL-3.0, with the additional terms in NOTICE):
// replacing a parked car with a game configuration look or Standout Vehicle, in place (garage.mjs replace + the add's
// standout path: STANDOUT VEHICLES, GAME CONFIGURATION LOOKS). The replacement keeps the garage spot, the old car's rows
// and record go completely, and an invalid target is refused before anything is written. Synthetic saves only. Nothing
// left out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as synth from './synth.mjs';
import * as T from './garagesynth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as standout from '../../lib/sg/standout.mjs';
import { u32 } from '../../lib/sg/py.mjs';

const TEMPESTA = 0x1044926f;
const GOLD = 0x6a3806d9;                    // the Gold Rush Tempesta: a plain Standout Vehicle (not police, not called)

const keys = (b) => T.keys(b);              // the SaveKeys of the save's vehicles, sorted ('%08x')
const records = (b) => T.records_sorted(b); // the Vehicles section's record ids, sorted ('%08x')

let cache = null;
// setUp: a garage save with two parked cars, merged with the vehicles-compendium sections the standout path reads
function setUp() {
  if (cache) return cache;
  const gar = new fl.Save(T._make_garage_save([{ model: 'comet7', spot: 0, key: 0x1001 }, { model: 'tulip', spot: 1, key: 0x1002 }]));
  const comp = new fl.Save(T.veh_save());
  const b = synth.container([...[garage.SEC_INV, garage.SEC_VEH].map((h) => [h, gar.text(h)]),
    ...comp.ents.map((e, i) => [e[0], comp.secs[i]]).filter(([h]) => h !== garage.SEC_INV && h !== garage.SEC_VEH)]);
  const r = garage.read(b);
  cache = { b, r, car: r.vehicles.find((v) => v.key === '00001001'), recipe: standout.recipe(TEMPESTA, GOLD) };
  return cache;
}

const _choice = (extra = {}) => ({ experimental: true, replace: [{ key: '00001001', model: fl.hexid(TEMPESTA), standout: fl.hexid(GOLD), ...extra }] });

test('replace swaps the config in place', () => {
  const { b, r, car, recipe } = setUp();
  const [out, log] = garage.apply(b, _choice());
  const r2 = garage.read(out);
  // one car out, one in: the count is unchanged and the old record key is gone
  assert.equal(r2.vehicles.length, r.vehicles.length);
  assert.ok(!keys(out).includes('00001001'));
  assert.ok(!records(out).includes('00001001'));
  assert.ok(keys(out).includes('00001002'));                       // the other car is untouched
  // the Standout stands in the freed spot, written as the game writes that configuration
  const view = garage._view(new fl.Save(out).text(money.SEC_INV));
  const nw = view.vehicles.find((c) => c.item === recipe.item);
  assert.equal(u32(nw.cols[garage.V_PRESET]), recipe.saved_preset);
  const placed = r2.vehicles.find((v) => v.model === fl.hexid(TEMPESTA));
  assert.equal(placed.spotId, car.spotId);                          // same garage, same spot
  assert.deepEqual(log.map((x) => x.step).filter((s) => s === 'remove' || s === 'vehicle'), ['remove', 'vehicle']);
});

test('no leftover rows from the old car', () => {
  const { b } = setUp();
  const v0 = garage._view(new fl.Save(b).text(money.SEC_INV));
  const old = v0.vehicles.find((x) => u32(x.cols[garage.V_KEY]) === 0x1001);
  const sub = new Set(garage._subtree(v0, old.guid).map((x) => x.guid));
  const [out] = garage.apply(b, _choice());
  const v1 = garage._view(new fl.Save(out).text(money.SEC_INV));
  assert.ok(!v1.rows.some((x) => sub.has(x.guid)));                // none of the old car's rows remain
});

test('applying again changes nothing', () => {
  const { b } = setUp();
  const [out] = garage.apply(b, _choice());
  const [again, log] = garage.apply(out, _choice());
  assert.equal(again, out);
  assert.deepEqual(log, []);
});

test('invalid target is refused', () => {
  const { b } = setUp();
  // a preset the model has no recipe for
  assert.throws(() => garage.apply(b, _choice({ standout: 'deadbeef' })), T.code('unknown_standout'));
});

test('a config replacement needs experimental', () => {
  const { b } = setUp();
  assert.throws(() => garage.apply(b, { replace: [{ key: '00001001', model: fl.hexid(TEMPESTA), standout: fl.hexid(GOLD) }] }),
    T.code('experimental_only'));
});

test('standout and police together is refused', () => {
  const { b } = setUp();
  assert.throws(() => garage.apply(b, _choice({ police: true })), T.code('bad_request'));
});
