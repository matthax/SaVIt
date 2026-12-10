// Port of NotHGM/save-garage tests/test_garage_tracker.py (GPL-3.0, with the additional terms in NOTICE): the tracker
// removal in the Garage (garagetracker.mjs, garage.mjs TRACKER REMOVAL; 1.48.0, experimental). "¡Dale Mamba!" (task
// e3d0f7e5), Randy's optional mission, unlocks the removal of advanced trackers. The edit writes the values the game
// wrote across that mission in the owner's saves (SARC0003 -> SARC0004 of the 24 Nov 2026 backup): the unlock list
// 6df5d2cf's 74113c00 set to 15 and 143011d4 given the bit 2, the bit 0x40 of the showroomcontact entry 7915dfdf in
// ScriptAmbientObjective, and the ScriptContentPersistent bools 1b81b212 and 247feca8 true (appended at the end of the
// list where missing). Synthetic saves for the mechanics (a value already in place, a bool present as false, an empty
// bool list, the mission done, too early, bad layouts). Left out: nothing; the OwnerSaves class needs save-garage's
// private 24 Nov 2026 backup and PS5 test images (skipped), and its whole-Garage-path check is also run, read-only, on
// the real saves of this computer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from './garagesynth.mjs';
import { realSaves, hasRealSaves } from './real.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as gt from '../../lib/sg/garagetracker.mjs';
import * as wu from '../../lib/sg/weaponunlocks.mjs';
import { loads } from '../../lib/sg/py.mjs';

const { SCRIPT, DATA, make } = T;

// {section hash: text}
function docs(b) {
  const s = new fl.Save(b);
  return new Map(s.ents.map((e, i) => [e[0], s.secs[i]]));
}

// [the two unlock states, the showroomcontact values, the ScriptContentPersistent list as [[hash text, value]]]
function values(b) {
  const s = new fl.Save(b);
  const [found] = wu._lists(s);
  const ao = loads(s.text(gt.SEC_AO))[SCRIPT][fl.key(gt.SEC_AO)][DATA].$0xf0bdb803;
  const scp = loads(s.text(gt.SEC_SCP))[SCRIPT][fl.key(gt.SEC_SCP)][DATA].$0x7e28a2a9;
  return [new Map([0x74113c00, 0x143011d4].map((k) => [k, found.get(k)[2]])),
    ao.filter((e) => e.$0xe30a73b2.$data === '0x7915dfdf').map((e) => e.$0x4b621302),
    scp.map((x) => [x.$0x6098a50e.$data, x.$0xf4e53011])];
}

// ---------------------------------------------------------------- Mechanics

test('writes the game values and nothing else', () => {
  const b = make();
  assert.equal(gt.read(b).state, 'available');
  const [out, log] = gt.apply(b);
  const [un, ao, scp] = values(out);
  assert.deepEqual(un, new Map([[0x74113c00, 15], [0x143011d4, 2]]));
  assert.deepEqual(ao, [61 | 0x40]);
  assert.deepEqual(scp, [['0x68ff6a35', true], ['0xc5abdb83', false], ['0x1b81b212', true], ['0x247feca8', true]]);
  const a = docs(b), c = docs(out);
  assert.deepEqual(new Set([...a.keys()].filter((h) => a.get(h) !== c.get(h))), new Set([gt.SEC_UNLOCK, gt.SEC_AO, gt.SEC_SCP]));
  assert.equal(a.get(0x12345678), c.get(0x12345678));
  assert.equal(a.get(0x5299e475), c.get(0x5299e475));
  assert.deepEqual(log.map((x) => x.part), ['unlock', 'unlock', 'ambientObjective', 'bool', 'bool']);
  assert.ok(log.every((x) => x.experimental && x.step === 'tracker'));
  // the showroom contact's other fields stay as they were
  const e = loads(new fl.Save(out).text(gt.SEC_AO))[SCRIPT][fl.key(gt.SEC_AO)][DATA].$0xf0bdb803
    .filter((x) => x.$0xe30a73b2.$data === '0x7915dfdf')[0];
  assert.deepEqual([e.$0xaf496451, e.$0xb9f874c4], [0, 7]);
});

test('idempotent', () => {
  const [out] = gt.apply(make());
  assert.equal(gt.read(out).state, 'unlocked');
  const [o2, l2] = gt.apply(out);
  assert.equal(o2, out);
  assert.deepEqual(l2, []);
});

test('only what is missing', () => {
  // 143011d4 keeps its other bits (OR 2), a bit already set stays, a bool there as false is set in place
  const b = make({ unlock: [15, 5], ao: 127, bools: [['0x247feca8', false], ['0x68ff6a35', true]] });
  const [out, log] = gt.apply(b);
  const [un, ao, scp] = values(out);
  assert.deepEqual(un, new Map([[0x74113c00, 15], [0x143011d4, 7]]));
  assert.deepEqual(ao, [127]);
  assert.deepEqual(scp, [['0x247feca8', true], ['0x68ff6a35', true], ['0x1b81b212', true]]);
  assert.deepEqual(log.map((x) => [x.part, x.id]), [['unlock', '143011d4'], ['bool', '1b81b212'], ['bool', '247feca8']]);
  assert.equal(docs(b).get(gt.SEC_AO), docs(out).get(gt.SEC_AO));
});

test('an empty bool list', () => {
  const [out] = gt.apply(make({ bools: [] }));
  assert.deepEqual(values(out)[2], [['0x1b81b212', true], ['0x247feca8', true]]);
});

test('mission done is skipped', () => {
  const b = make({ task_done: true });
  assert.equal(gt.read(b).state, 'done');
  const [out, log] = gt.apply(b);
  assert.equal(out, b);
  assert.deepEqual(log.map((x) => x.skipped), ['mission_done']);
});

test('too early', () => {
  const b = make({ ao: null });
  assert.equal(gt.read(b).state, 'too_early');
  assert.throws(() => gt.apply(b), T.code('tracker_too_early'));
});

test('layouts refused', () => {
  for (const b of [make({ ao: '61' }), make({ bools: [['0x1b81b212', true], ['0x1b81b212', false]] }), make({ bools: [['0x1b81b212', 1]] })]) {
    assert.equal(gt.read(b).state, 'layout');
    assert.throws(() => gt.apply(b), T.code('tracker_layout'));
  }
});

// ---------------------------------------------------------------- GaragePath

test('GaragePath: choice', () => {
  assert.ok(garage._choice({ tracker: true }).tracker);
  assert.ok(!garage._choice({}).tracker);
  assert.throws(() => garage._choice({ tracker: 'yes' }), T.code('bad_request'));
});

test('GaragePath: read reports the state', () => {
  const r = gt.read(make());
  assert.deepEqual([r.state, r.experimental, r.tested, r.task], ['available', true, true, 'e3d0f7e5']);
  assert.ok(r.missing.includes('ambientObjective'));
});

// ---------------------------------------------------------------- OwnerSaves (save-garage's private backup)

const BACKUP = "needs save-garage's private 24 Nov 2026 backup (not on this machine)";
test('OwnerSaves: states', { skip: BACKUP }, () => {});
test('OwnerSaves: same values as the game wrote', { skip: BACKUP }, () => {});
test('OwnerSaves: whole garage path and done save untouched', { skip: BACKUP }, () => {});
test('OwnerSaves: copy carries it only where it can go', { skip: BACKUP }, () => {});
test('OwnerSaves: byte for byte the image tested on the ps5', { skip: "needs save-garage's private PS5 test images (not on this machine)" }, () => {});

// The whole Garage path of test_whole_garage_path_and_done_save_untouched on the real saves here, whatever their
// state: a save the mission (or an earlier edit) unlocked is left as it is; one before it gets exactly what is
// missing, reads 'unlocked' after, and the same edit again changes nothing; one before Randy is met is refused (as
// test_too_early). In memory only.
test('real saves: whole garage path and done save untouched', { skip: !hasRealSaves() && 'no real saves on this computer' }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = gt.read(jsav);
    assert.ok(['available', 'unlocked', 'done', 'too_early', 'layout'].includes(r.state), slot);
    assert.deepEqual(garage.read(jsav).tracker, r, slot);
    if (r.state === 'done' || r.state === 'unlocked') {
      assert.equal(garage.apply(jsav, { tracker: true })[0], jsav, slot);
    } else if (r.state === 'available') {
      const [out, log] = garage.apply(jsav, { tracker: true });
      assert.equal(gt.read(out).state, 'unlocked', slot);
      assert.equal(log.filter((x) => x.step === 'tracker').length, r.missing.length, slot);
      assert.equal(garage.apply(out, { tracker: true })[0], out, slot);
    } else if (r.state === 'too_early') {
      assert.throws(() => garage.apply(jsav, { tracker: true }), T.code('tracker_too_early'), slot);   // as test_too_early
    }
  }
});
