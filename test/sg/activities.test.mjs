// lib/sg/activities.mjs (meditation spots) on a synthetic save, and read-only / in-memory checks on the real saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../../lib/sg/activities.mjs';
import * as checklist from '../../lib/sg/checklist.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as synth from './synth.mjs';
import { realSaves } from './real.mjs';

const ST = 'story000';
const hx = (n) => '0x' + fl.hexid(n);
const scoreParam = (score, base) => ({ $type: 1108273321, [fl.key('score')]: score, [fl.key('sourceId')]: {
  [fl.key('BaseId')]: { $data: hx(fl.joaat(base)) }, [fl.key('ItemId')]: { $data: hx(0) }, [fl.key('Scope')]: { $data: hx(fl.joaat(ST)) } } });
const rec = (id, param) => ({ $type: 1423554252, [fl.key('pSaveParam')]: param, [fl.key('challengeId')]: { $data: hx(id) }, [fl.key('isComplete')]: false });

function save(done = 3, { total = 5, lucia = 4, jason = 1, trackerScores = [5, 3, 9] } = {}) {
  const rows = A.SPOTS.map((h, i) => ['bool', A.SPOT_BASE, h, ST, i < done]);
  rows.push(['int32', 'uniquemeditations', 0, ST, done], ['int32', 'totalmeditations', 0, ST, total],
    ['int32', 'totalmeditations', 0, 'charlucia', lucia], ['int32', 'totalmeditations', 0, 'charjason', jason],
    ['int32', 'totalmeditations', 0, 'withpartner', 0],
    ['float', 'totalprogressmade', 'uniquemeditations', ST, fl.pct32(done, 15)], ['float', 'totalprogressmade', 0, ST, 0.0]);
  const sets = [{ [fl.key('challengeSetId')]: { $data: hx(0xd6d53427) }, [fl.key('savedChallenges')]: [
    rec(0x5ae6671e, scoreParam(trackerScores[0], 'totalmeditations')), rec(0x1111, scoreParam(trackerScores[1], 'uniquemeditations')),
    rec(0x2222, scoreParam(trackerScores[2], 'totalmeditations'))] }];
  return synth.container([[fl.STATS, synth.stats_section(rows)], [0x3000010d, synth.code_section(0x3000010d, { [fl.key('savedChallengeSets')]: sets })]]);
}

test('read: spots, counters, trackers', () => {
  const r = A.read(save(3));
  assert.equal(r.meditation.spots.length, 18);
  assert.deepEqual([r.meditation.done, r.meditation.counters.unique, r.meditation.counters.consistent, r.meditation.percentConsistent], [3, 3, true, true]);
  assert.deepEqual(r.meditation.trackers.map((x) => [x.challenge, x.counter, x.score]),
    [['5ae6671e', 'totalmeditations', '5'], ['00001111', 'uniquemeditations', '3'], ['00002222', 'totalmeditations', '9']]);
  assert.equal(r.possible.length, 15);
  assert.equal(r.checklist.of, 15);
  assert.doesNotThrow(() => JSON.stringify(r));
});

test('apply: every spot, the counters, the 100% row, the overall figure and the mirrored trackers', () => {
  const [out, log] = A.apply(save(3), { character: 'jason' });
  const st = synth.stats_of(out);
  assert.ok(A.SPOTS.every((h) => st.value(A.SPOT_BASE, h) === true));
  assert.deepEqual([st.value('uniquemeditations'), st.value('totalmeditations'), st.value('totalmeditations', 0, 'charjason'), st.value('totalmeditations', 0, 'charlucia')],
    [18, 20, 16, 4]);
  assert.equal(st.value('totalprogressmade', 'uniquemeditations'), 100.0);
  assert.ok(Math.abs(st.value(...checklist.OVERALL) - checklist.overall(st)) <= 2e-6);
  assert.equal(log.filter((x) => x.what === 'meditation_spot').length, 15);
  const tr = A.read(out).meditation.trackers.map((x) => x.score);
  assert.deepEqual(tr, ['20', '18', '9']);
  assert.deepEqual(log.filter((x) => x.what === 'tracker_kept').map((x) => x.challenge), ['00002222']);
  assert.ok(log.some((x) => x.label === 'Solo meditations (Jason)'));
  const [again, log2] = A.apply(out, {});
  assert.equal(again, out);
  assert.deepEqual(log2, []);
});

test('apply: chosen spots and refusals', () => {
  const b = save(0);
  const [out, log] = A.apply(b, { spots: [fl.hexid(A.SPOTS[5]), '0x' + fl.hexid(A.SPOTS[6]).toUpperCase()] });
  assert.equal(log.filter((x) => x.what === 'meditation_spot').length, 2);
  assert.equal(synth.stats_of(out).value('uniquemeditations'), 2);
  assert.throws(() => A.apply(b, { spots: ['12345678'] }), (e) => e.code === 'unknown_spot');
  assert.throws(() => A.apply(b, { spots: 'some' }), (e) => e.code === 'bad_request');
  assert.throws(() => A.apply(b, { character: 'pete' }), (e) => e.code === 'bad_request');
});

const skip = !realSaves().length && 'no real saves on this computer';
test('real saves: read, and apply changes only the stats and challenges sections', { skip }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = A.read(jsav);
    assert.ok(r.meditation.spots.every((x) => x.present), slot);
    assert.equal(r.meditation.counters.consistent, true, slot);
    assert.doesNotThrow(() => JSON.stringify(r), slot);
    const [out, log] = A.apply(jsav, {});
    const a = synth.sections(jsav), o = synth.sections(out);
    for (const k of Object.keys(a)) {
      JSON.parse(o[k]);
      if (![fl.STATS, 0x3000010d].includes(Number(k))) assert.equal(o[k], a[k], `${slot} ${k}`);
    }
    assert.equal(synth.stats_skeleton(o[fl.STATS]), synth.stats_skeleton(a[fl.STATS]), slot);
    const r2 = A.read(out);
    assert.deepEqual([r2.meditation.done, r2.meditation.counters.unique, r2.meditation.counters.consistent], [18, 18, true], slot);
    assert.ok(log.length, slot);
    assert.equal(A.apply(out, {})[0], out, slot);
  }
});
