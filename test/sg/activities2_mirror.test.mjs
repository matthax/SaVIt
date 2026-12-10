// activities2.mirror_trackers and finish (save-garage has no test of its own for them; hoops and vehicles_compendium go
// through them): an incomplete challenge tracker whose score points at a moved stat row and equals its old value gets
// the new value; a different score is kept and logged; complete trackers, bools and floats are never touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as synth from './synth.mjs';
import * as A from '../../lib/sg/activities2.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import { raceSave } from './activities2_synth.mjs';

const K = (n) => fl.key(n), hx = (n) => ({ $data: '0x' + fl.hexid(n) });
const ROW = (base, item, scope = 'story000') => `${fl.h(base)},${item ? fl.h(item) : 0},${fl.h(scope)}`;

// a challenges section: one set, a tracker per [id, base, item, score, complete]
function challengesSection(trackers) {
  const saved = trackers.map(([id, base, item, score, done]) => ({ $type: '0x1', [K('challengeId')]: hx(id), [K('isComplete')]: done,
    [K('pSaveParam')]: { $type: '0x12345678', [K('score')]: score, [K('sourceId')]: { [K('BaseId')]: hx(fl.h(base)),
      [K('ItemId')]: hx(item ? fl.h(item) : 0), [K('Scope')]: hx(fl.joaat('story000')) } } }));
  return synth.code_section(0x3000010d, { [K('savedChallengeSets')]: [{ [K('challengeSetId')]: hx(0x8d42de3f), [K('savedChallenges')]: saved }] });
}
// the score of the tracker with challenge id (the first score after its id)
const score = (t, id) => Number(t.slice(t.indexOf(`"${K('score')}":`, t.indexOf(`"0x${fl.hexid(id)}"`))).match(/^"[^"]+":(-?\d+)/)[1]);

test('mirror_trackers: the moved row follows, other scores are kept', () => {
  const t = challengesSection([[0x1, 'uniqueraceswon', 0, 3, false], [0x2, 'uniqueraceswon', 0, 1, false],
    [0x3, 'uniqueraceswon', 0, 3, true], [0x4, 'raceswon', 'vcgroup', 3, false]]);
  const [t2, log] = A.mirror_trackers(t, new Map([[ROW('uniqueraceswon', 0), [3, 30]]]));
  assert.deepEqual(log.map((x) => [x.what, x.challenge]), [['tracker_score', '00000001'], ['tracker_kept', '00000002']]);
  assert.deepEqual([0x1, 0x2, 0x3, 0x4].map((id) => score(t2, id)), [30, 1, 3, 3]);
  assert.equal(t2.length, t.length + 1);                    // only the one token
});

test('mirror_trackers: the other key shapes give the same edit', () => {
  const t = challengesSection([[0x1, 'uniqueraceswon', 0, 3, false], [0x4, 'raceswon', 'vcgroup', 2, false]]);
  const want = A.mirror_trackers(t, new Map([[ROW('uniqueraceswon', 0), [3, 30]], [ROW('raceswon', 'vcgroup'), [2, 9]]]));
  assert.equal(want[1].length, 2);
  assert.deepEqual(A.mirror_trackers(t, { [ROW('uniqueraceswon', 0)]: [3, 30], [ROW('raceswon', 'vcgroup')]: [2, 9] }), want);
  assert.deepEqual(A.mirror_trackers(t, new Map([[['uniqueraceswon', 0, 'story000'], [3, 30]], [['raceswon', 'vcgroup', 'story000'], [2, 9]]])), want);
});

test('mirror_trackers: bools and floats are never mirrored', () => {
  const t = challengesSection([[0x1, 'started', 0, 0, false], [0x2, 'totalprogressmade', 'uniqueraceswon', 0, false]]);
  const [t2, log] = A.mirror_trackers(t, new Map([[ROW('started', 0), [false, true]],
    [ROW('totalprogressmade', 'uniqueraceswon'), [0, 100, 'float']]]));
  assert.equal(t2, t);
  assert.deepEqual(log, []);
});

test('apply: a tracker on the races counter follows it', () => {
  const b = raceSave();
  const s = new fl.Save(b);
  s.set_text(0x3000010d, challengesSection([[0x450d7231, 'uniqueraceswon', 0, 0, false]]));
  const [out, log] = A.apply(s.build(), { lines: ['races'], level: 'counter' });
  assert.ok(log.some((x) => x.what === 'tracker_score' && x.from === 0 && x.to === 30));
  assert.equal(score(synth.sections(out)[0x3000010d], 0x450d7231), 30);
});
