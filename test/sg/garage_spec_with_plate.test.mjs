// Port of NotHGM/save-garage tests/test_garage_spec_with_plate.py (GPL-3.0, with the additional terms in NOTICE): "That
// part of the save is read-only." (1.54.0, a manual save): a parked car switched onto its police spec (garage POLICE
// SPEC, #155) and given a new plate or an upgrade in the same edit was refused read_only, though read() offered all three
// on that car. The spec switch was written in place before the rest of the edit was planned, and a car on its police spec
// reads as 'layout' for PLATES and UPGRADES (its record no longer names the model's base spec), so the plate or the
// upgrade planned after it found a car it couldn't change. The spec now goes after the rest, as if the plate and the
// upgrade had been saved first, which a PS5 save takes: the same bytes as the two edits one after the other.
// Left out: nothing. The check needs a game-written save with a free garage spot: test_the_playthrough_save runs it on
// every real save on this computer (realSaves(), in memory, nothing written; skipped without one);
// test_sarc0005 names save-garage's private 24 Nov 2026 backup and is skipped (the same check as above).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { realSaves, hasRealSaves } from './real.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as g from '../../lib/sg/garage.mjs';
import { joaat as J } from '../../lib/sg/money.mjs';

const BISON = J('bison1800');                           // a PS5-tested police spec (#155), so no Experimental needed

// [the save with a Bison added on a free garage spot, the car as read() shows it], or null when the save has no free
// garage spot (Python skips a missing save)
function parked(base, slot) {
  const r = g.read(base);
  const kinds = Object.fromEntries(r.properties.map((p) => [p.id, p.kind]));
  const o = r.spots.find((x) => x.free && !x.experimental && kinds[x.property] === 'garage');
  if (!o) return null;
  const spot = o.id;
  const [plain] = g.apply(base, { add: [{ model: fl.hexid(BISON), spot, record: 'donor' }] });
  const car = g.read(plain).vehicles.find((v) => v.spotId === spot);
  assert.deepEqual([car.policeSpec, car.specEdit, car.plateEdit, car.upgradeEdit], [false, true, true, true], slot);
  return [plain, car];
}

function check(base, slot) {
  const p = parked(base, slot);
  if (p === null) return false;
  const [plain, car] = p;
  const k = car.key;
  const spec = { specs: [{ key: k, police: true }] };
  const rest = { plates: [{ key: k, from: car.plate, to: 'ABC123' }], upgrades: [{ key: k, add: ['turbo'] }] };
  let out, log, first;
  for (const part of [{ plates: rest.plates }, { upgrades: rest.upgrades }, rest]) {
    [out, log] = g.apply(plain, { ...spec, ...part });  // 1.54.0: read_only
    assert.equal(log[log.length - 1].step, 'police_spec', slot);
    [first] = g.apply(plain, part);
    assert.ok(out.equals(g.apply(first, spec)[0]), `${slot}: as the rest saved first, then the spec`);
  }
  const now = g.read(out).vehicles.find((v) => v.key === k);
  assert.ok(now.policeSpec, slot);
  assert.equal(now.plate.replaceAll(' ', ''), 'ABC123', slot);
  // a car on its police spec reads no upgrades ('layout'), so the turbo is read on the edit before the spec
  assert.ok(g.read(first).vehicles.find((v) => v.key === k).upgrades.installed.includes('turbo'), slot);
  // the spec alone and the rest alone are as before
  assert.equal(g.apply(plain, spec)[1].length, 1, slot);
  assert.equal(g.apply(plain, rest)[1].length, 2, slot);
  return true;
}

test('the playthrough save', { skip: !hasRealSaves() && 'no real saves on this computer' }, (t) => {
  let n = 0;
  for (const { slot, jsav } of realSaves()) if (check(jsav, slot)) n++;
  if (!n) t.skip('no real save with a free garage spot');
});

test('sarc0005', { skip: "needs save-garage's private 24 Nov 2026 backup SARC0005 (not on this machine); the check above runs on this computer's saves" }, () => {});
