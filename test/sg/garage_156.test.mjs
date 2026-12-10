// Port of NotHGM/save-garage tests/test_garage_156.py (GPL-3.0, with the additional terms in NOTICE): the Garage fixes
// of 1.56.0, from player reports. GitHub #196 follow-ups: every rule that keeps "untrack" from a car has its own reason
// (impound, not_parked, parking, no_record, shared, layout), and a car in a safehouse's parking has its tracker taken out
// with Experimental. xjessi's police Tempesta: an add with no spot was the "owned already" no-op whenever the save held a
// Tempesta, plain or police; the same car now is the same model with the same look. Left out: ThePage and Translations
// (save-garage's ui/app.js run under Node, its wiring and its ui/i18n/*.json strings): Savit's page is its own. The
// owner's saves: DELIVERED's read check (its four cars in a parking) and PLAIN_TEMPESTA (a given car) are skipped;
// the untrack in a parking (DELIVERED) and the impound (IMPOUNDED) checks run on realSaves() instead, on the saves that
// hold such a car, skipping when none does. test_copied_to_another_save also needs copyedits (not ported).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { realSaves, hasRealSaves } from './real.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';

const cars = (b) => garage.read(b).vehicles;
function err(fn) {
  try { fn(); } catch (e) { if (e instanceof fl.FeatureError) return e.message; throw e; }
  return null;
}
const realSkip = !hasRealSaves() && 'no real saves on this computer';

// ---------------------------------------------------------------- TrackerInTheParking
test('TrackerInTheParking: read', { skip: "needs save-garage's private DELIVERED (not on this machine): its four cars in a safehouse's parking" }, () => {});

test('TrackerInTheParking: only with experimental', { skip: realSkip }, (t) => {
  let ran = 0;
  for (const { slot, jsav: b } of realSaves()) {
    const park = cars(b).filter((v) => v.trackerWhy === 'parking');
    if (!park.length) continue;
    ran++;
    const keys = park.map((v) => v.key);
    assert.equal(err(() => garage.apply(b, { untrack: keys.slice(0, 1) })), 'experimental_only', slot);
    const [out, log] = garage.apply(b, { untrack: keys, experimental: true });
    assert.equal(log.length, keys.length, slot);       // DELIVERED: 4
    const after = new Map(cars(out).map((v) => [v.key, v]));
    assert.ok(keys.every((k) => after.get(k).trackerKind === null), slot);
    const before = new Map(cars(b).map((v) => [v.key, v]));
    for (const [k, v] of before) {                      // every other car keeps its tracker, and every car its spot
      if (!keys.includes(k)) assert.equal(after.get(k).trackerKind, v.trackerKind, slot);
      assert.equal(after.get(k).spotId, v.spotId, slot);
    }
    const [o2, l2] = garage.apply(out, { untrack: keys, experimental: true });
    assert.equal(o2, out, slot);
    assert.deepEqual(l2, [], slot);
  }
  if (!ran) t.skip('no real save has a tracked car in a safehouse parking');
});

// ---------------------------------------------------------------- TrackerInTheImpound
test('TrackerInTheImpound: impound', { skip: realSkip }, (t) => {
  let ran = 0;
  for (const { slot, jsav: b } of realSaves()) {
    const v = cars(b).find((x) => x.where === 'impound' && x.trackerKind);
    if (!v) continue;
    ran++;
    assert.deepEqual([v.trackerWhy, v.trackerEdit, v.trackerExp], ['impound', false, false], slot);
    assert.equal(err(() => garage.apply(b, { untrack: [v.key], experimental: true })), 'read_only', slot);
  }
  if (!ran) t.skip('no real save has an impounded car with a tracker');
});

// ---------------------------------------------------------------- PoliceTempestaBesideThePlainOne
const noTempesta = "needs save-garage's private PLAIN_TEMPESTA (not on this machine): a plain Tempesta parked in a one-spot garage";
test('PoliceTempestaBesideThePlainOne: police look goes in', { skip: noTempesta }, () => {});
test('PoliceTempestaBesideThePlainOne: plain add still owned already', { skip: noTempesta }, () => {});
test('PoliceTempestaBesideThePlainOne: police look into the plain ones spot is refused', { skip: noTempesta }, () => {});
test('PoliceTempestaBesideThePlainOne: copied to another save', { skip: noTempesta }, () => {});
