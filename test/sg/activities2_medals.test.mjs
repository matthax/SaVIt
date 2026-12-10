// Port of save-garage tests/test_activities2_medals.py: the medal scale is 0 none, 1 passed, 2 bronze, 3 silver, 4 gold
// (a genuinely completed save holds all 42 shooting-range courses at 4 with 42 bronze, silver and gold and 126 medals in
// all). Courses an older version left at 3 read as silver and are raised to gold without being counted twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as synth from './synth.mjs';
import * as A from '../../lib/sg/activities2.mjs';
import * as challenges from '../../lib/sg/challenges.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import { ALL_GOLD, NONE, RACE_COUNTER, ST, k3, line, medalSave as save } from './activities2_synth.mjs';

const FULL = { lines: ['shootingranges', 'racechallenges'], level: 'full', unverified_ok: true };
const same = (x, y) => { assert.ok(x[0].equals(y[0])); assert.deepEqual(x[1], y[1]); };

test('medal scale', () => {
  assert.deepEqual([A.BRONZE, A.SILVER, A.GOLD], [2, 3, 4]);
  assert.deepEqual(A.MEDALS, ['none', 'passed', 'bronze', 'silver', 'gold']);
  assert.deepEqual([0, 1, 2, 3, 4].map(A._medals_won), [0, 0, 1, 2, 3]);
});

test('recount of a completed save', () => {
  for (const base of ['shootingrangebronzemedals', 'shootingrangesilvermedals', 'shootingrangegoldmedals']) assert.equal(ALL_GOLD.get(k3(base, 0, ST)), 42);
  assert.equal(ALL_GOLD.get(k3(A.TOTAL_MEDALS, 0, ST)), 126);
  assert.equal(ALL_GOLD.get(k3(A.TOTAL_MEDALS, 0, 'griffin')), 54);
  assert.equal(ALL_GOLD.get(k3(A.TOTAL_MEDALS, 0, 'rodgers')), 72);
  const silver = A._medal_counts(new Map(A._courses().map(([, r, t]) => [A.course_id(r, t), 3])));
  assert.deepEqual([silver.get(k3('shootingrangegoldmedals', 0, ST)), silver.get(k3(A.TOTAL_MEDALS, 0, ST))], [0, 84]);
});

test('completed save reads gold', () => {
  const b = save(4, ALL_GOLD);
  const sr = line(b, 'shootingranges');
  assert.deepEqual([sr.done, sr.consistent, sr.medals, sr.belowGold], [42, true, { gold: 42 }, 0]);
  assert.equal(sr.confidence, 'verified');
  assert.equal(line(b, 'racechallenges').confidence, 'inferred');
});

// 1.36 wrote highestmedal 3 and counted it gold: 42 'gold' courses, 13 'gold' race challenges
const old = () => save(3, ALL_GOLD, 3, 13);

test('old writer: reads silver', () => {
  const sr = line(old(), 'shootingranges'), rc = line(old(), 'racechallenges');
  assert.deepEqual([sr.done, sr.medals, sr.consistent, sr.belowGold], [0, { silver: 42 }, false, 42]);
  assert.deepEqual([rc.done, rc.medals, rc.consistent, rc.counter], [0, { silver: 13 }, false, 13]);
});

test('old writer: upgrade counts once', () => {
  const [out] = A.apply(old(), FULL);
  const st = synth.stats_of(out);
  assert.deepEqual(new Set(A._courses().map(([, r, t]) => st.value('highestmedal', t, r))), new Set([4]));
  assert.deepEqual(new Set(A.RACE_CHALLENGES.map(([c]) => st.value('highestmedal', c))), new Set([4]));
  for (const [k, v] of ALL_GOLD) assert.equal(st.value(...JSON.parse(k)), v, k);     // 42 gold, 126 in all: not 84 and 168
  assert.equal(st.value(...RACE_COUNTER), 13);                                          // not 26
  assert.ok(line(out, 'shootingranges').consistent && line(out, 'racechallenges').consistent);
  same(A.apply(out, FULL), [out, []]);
});

test('old writer: upgrade equals fresh edit', () => {
  const fresh = synth.stats_of(A.apply(save(0, NONE), FULL)[0]);
  const up = synth.stats_of(A.apply(old(), FULL)[0]);
  const keys = [...[...ALL_GOLD.keys()].map((k) => JSON.parse(k)), RACE_COUNTER, ...A._courses().map(([, r, t]) => ['highestmedal', t, r])];
  for (const k of keys) assert.deepEqual(up.value(...k), fresh.value(...k), String(k));
});

test('fresh full edit writes gold and only values move', () => {
  const b = save(0, NONE);
  const [out] = A.apply(b, FULL);
  const st = synth.stats_of(out);
  assert.equal(st.value('shootingrangegoldmedals'), 42);
  assert.equal(st.value(A.TOTAL_MEDALS), 126);
  assert.equal(st.value('challengesunlocked', 0, 'rodgers'), 24);
  assert.equal(st.value('shootingrangechallengesunlocked'), 42);
  assert.equal(st.value('totalprogressmade', 'shootingrangegoldmedals'), 100.0);
  const s0 = synth.sections(b), s1 = synth.sections(out);
  assert.equal(s0[challenges.SEC], s1[challenges.SEC]);
  assert.equal(synth.stats_skeleton(s0[fl.STATS]), synth.stats_skeleton(s1[fl.STATS]));
});

test('counter level only moves the counter', () => {
  const [out] = A.apply(save(0, NONE), { lines: ['shootingranges'], level: 'counter' });
  const st = synth.stats_of(out);
  assert.equal(st.value('shootingrangegoldmedals'), 42);
  assert.deepEqual(new Set(A._courses().map(([, r, t]) => st.value('highestmedal', t, r))), new Set([0]));
});

// GitHub issue #37: 'courses' writes only those courses; every other course keeps its values, and the medal and unlock
// counters are recounted from all 42, never lowered
const PER_COURSE = ['highestmedal', 'unlocked', 'timescompleted', 'bestscore'];
const courseRows = (st, cid) => { const [rng, tier] = cid.split('/'); return PER_COURSE.map((base) => st.value(base, tier, rng)); };

test('course subset: one course', () => {
  const b = save(0, NONE);
  const cid = 'rodgersalienrange/master';
  const [out, log] = A.apply(b, { lines: ['shootingranges'], level: 'full', courses: [cid] });
  const st0 = synth.stats_of(b), st = synth.stats_of(out);
  assert.deepEqual(courseRows(st, cid), [4, true, 1, 0]);
  for (const other of [...A.COURSE_IDS].filter((c) => c !== cid).sort()) assert.deepEqual(courseRows(st, other), courseRows(st0, other), other);
  const rec = A._medal_counts(new Map(A._courses().map(([, r, t]) => [A.course_id(r, t), A.course_id(r, t) === cid ? 4 : 0])));
  for (const [k, v] of rec) assert.equal(st.value(...JSON.parse(k)), v, k);
  assert.equal(st.value('shootingrangegoldmedals'), 1);
  assert.ok(Math.abs(st.value('totalprogressmade', 'shootingrangegoldmedals') - fl.pct32(1, 42)) < 1e-5);
  assert.deepEqual([st.value('challengesunlocked', 0, 'rodgersalienrange'), st.value('uniquechallengescompleted', 0, 'rodgersalienrange')], [1, 1]);
  assert.deepEqual([st.value('challengesunlocked', 0, 'rodgers'), st.value('challengesunlocked', 0, 'griffin')], [1, 0]);
  assert.deepEqual([st.value('unlocked', 0, 'rodgersalienrange'), st.value('unlocked', 0, 'rodgers'), st.value('unlocked', 0, 'griffin')], [true, true, false]);
  assert.deepEqual([st.value('shootingrangecoursesunlocked', 0, 'rodgers'), st.value('shootingrangecoursesunlocked'),
    st.value('shootingrangelocationsunlocked'), st.value('shootingrangechallengesunlocked')], [1, 1, 1, 1]);
  assert.deepEqual(log.filter((x) => x.what === 'line').map((x) => x.line), ['shootingranges']);
  same(A.apply(out, { lines: ['shootingranges'], level: 'full', courses: [cid] }), [out, []]);
});

test('course subset: 41, then the last, is the same file as all 42 at once', () => {
  const b = save(0, NONE);
  const last = 'griffinvillarange/master';
  const [part] = A.apply(b, { lines: ['shootingranges'], level: 'full', courses: [...A.COURSE_IDS].filter((c) => c !== last).sort() });
  const st = synth.stats_of(part);
  assert.deepEqual([st.value('shootingrangegoldmedals'), st.value('highestmedal', 'master', 'griffinvillarange')], [41, 0]);
  assert.equal(line(part, 'shootingranges').consistent, true);
  const [done] = A.apply(part, { lines: ['shootingranges'], level: 'full', courses: [last] });
  const [whole] = A.apply(b, { lines: ['shootingranges'], level: 'full' });
  assert.deepEqual(synth.stats_of(done).groups, synth.stats_of(whole).groups);
});

test('course subset: counters never lowered', () => {
  const [b] = A.apply(save(0, NONE), { lines: ['shootingranges'], level: 'counter' });
  const [out] = A.apply(b, { lines: ['shootingranges'], level: 'full', courses: ['griffinhookrange/beginner'] });
  assert.equal(synth.stats_of(out).value('shootingrangegoldmedals'), 42);
});

test('course subset: refused', () => {
  const b = save(0, NONE);
  for (const bad of [{ lines: ['shootingranges'], level: 'full', courses: ['griffinhookrange/master'] },     // no such course
    { lines: ['shootingranges'], level: 'full', courses: 'griffinhookrange/beginner' },
    { lines: ['shootingranges'], level: 'counter', courses: ['griffinhookrange/beginner'] },
    { lines: ['pool'], level: 'full', unverified_ok: true, courses: ['griffinhookrange/beginner'] }]) {
    assert.throws(() => A.apply(b, bad), fl.FeatureError);
  }
  const r = A.apply(b, { lines: ['shootingranges'], level: 'full', courses: [] });
  assert.equal(r[0], b);
  assert.deepEqual(r[1], []);
});

test('course subset: read names the courses', () => {
  const sr = line(save(0, NONE), 'shootingranges');
  assert.deepEqual(new Set(sr.items.map((x) => x.id)), A.COURSE_IDS);
  assert.ok(sr.items.every((x) => x.rangeLabel));
});
