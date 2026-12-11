// Port of save-garage tests/test_activities2_race_records.py: the races and drones lines at 'full' (tested on a PS5):
// the game's own per-race records and per-route rows. Races: every known ContentId of the race pools won, appended at the
// end of its pool's list; a pool the game hasn't created is skipped; nothing else in ContentPools moves; written twice,
// nothing changes; checked after writing. Drones: every route at 3 with an attempt, every venue found, the counters
// raised to the recount. Synthetic saves only (the reference saves of the Python test are not on this computer; the
// real-save check is activities2_real.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as synth from './synth.mjs';
import * as A from '../../lib/sg/activities2.mjs';
import * as challenges from '../../lib/sg/challenges.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import { loads } from '../../lib/sg/py.mjs';
import { FOREIGN, MUD, pairSet, poolPairs, racePools, raceSave as save, won } from './activities2_synth.mjs';

const FULL = { lines: ['races'], level: 'full', unverified_ok: true };
const DRONES = { lines: ['drones'], level: 'full', unverified_ok: true };
const has = (m) => fs.existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url));
const same = (x, y) => { assert.ok(x[0].equals(y[0])); assert.deepEqual(x[1], y[1]); };
const big = (pairs) => pairs.map(([c, u]) => [BigInt(c), u]);

test('races: full wins every known content at the end of its pool', () => {
  const have = [[A.VC_SEEN[0], A.FINISHED], [A.VC_SEEN[0], A.THIRD]];
  const [out, log] = A.apply(save({ vc: have, mud: [[MUD, A.FINISHED]] }), FULL);
  const p = poolPairs(out);
  const vc = A.RACE_POOL.get(A.VC_POOL_ID)[3];
  assert.deepEqual(p['0x84f50707'].slice(0, 3), big([...have, FOREIGN]));        // what the game wrote stays first
  const haveK = pairSet(have);
  assert.deepEqual(p['0x84f50707'].slice(3), won(vc).filter((x) => !haveK.has(`${x[0]}|${x[1]}`)));
  assert.deepEqual(p['0x9ec1083f'], [[MUD, A.FINISHED], ...A.PLACES.filter((u) => u !== A.FINISHED).map((u) => [MUD, u]), ...won(A.MUD_CONTENT.slice(1))]);
  assert.deepEqual(p['0xbaa70621'], won(A.LC_CONTENT));
  const rec = log.find((x) => x.what === 'race_records');
  assert.deepEqual(rec.added, { streetracingvicecity: 4 * vc.length - 2, offroadracing: 3 + 8, '0xbaa70621': 32 });
  // the Gellhorn Raceway pool comes with its first race: this save hasn't got it
  assert.deepEqual([rec.skipped, rec.ints, rec.confidence], [['0xbfaffcf7'], A.VC_BEST.length, 'tested']);
});

test('races: other pools and sections are left as they were', () => {
  const b = save();
  const [out] = A.apply(b, FULL);
  const before = poolPairs(b), after = poolPairs(out);
  for (const key of ['0x1db1d389', '0x04568609', '0x49400941']) assert.deepEqual(before[key], after[key]);
  const [o, n] = [b, out].map((x) => loads(synth.sections(x)[A.POOLS])[fl.CODE][fl.key(A.POOLS)]['$0x86ed7191']);
  assert.deepEqual(o.map((x) => x['$0x9147ec30']), n.map((x) => x['$0x9147ec30']));     // the pools' own unlocks
  assert.equal(synth.sections(b)[challenges.SEC], synth.sections(out)[challenges.SEC]);
});

test('races: written twice changes nothing', () => {
  const [out] = A.apply(save(), FULL);
  same(A.apply(out, FULL), [out, []]);
});

test('races: records alone still written', () => {
  // every race already won in the stats (an older 'full'), records missing: the file changes, the stats don't
  const [once] = A.apply(save({ leaveOut: [A.POOLS] }), FULL);
  const secs = synth.sections(once);
  const b = synth.container([[fl.STATS, secs[fl.STATS]], [challenges.SEC, secs[challenges.SEC]], [A.POOLS, racePools([], [])],
    [A.SCRIPT_PERSISTENT, secs[A.SCRIPT_PERSISTENT]]]);
  const [out, log] = A.apply(b, FULL);
  assert.deepEqual(log.map((x) => x.what), ['race_records']);
  assert.equal(synth.sections(out)[fl.STATS], secs[fl.STATS]);
  assert.deepEqual(pairSet(poolPairs(out)['0x84f50707']), pairSet([...won(A.RACE_POOL.get(A.VC_POOL_ID)[3]), FOREIGN]));
});

test("races: a pool the game hasn't created is skipped", () => {
  const [out, log] = A.apply(save({ mud: null }), FULL);
  assert.ok(!('0x9ec1083f' in poolPairs(out)));
  assert.deepEqual(log.find((x) => x.what === 'race_records').skipped, ['offroadracing', '0xbfaffcf7']);
  assert.equal(synth.stats_of(out).value('uniqueraceswon'), A.RACES.length);
});

test('races: without ContentPools the stats are still written', () => {
  const [out, log] = A.apply(save({ leaveOut: [A.POOLS, A.SCRIPT_PERSISTENT] }), FULL);
  assert.ok(!log.map((x) => x.what).includes('race_records'));
  assert.equal(synth.stats_of(out).value('uniqueraceswon'), A.RACES.length);
});

test('races: without the ints list the pairs are still written', () => {
  const [, log] = A.apply(save({ leaveOut: [A.SCRIPT_PERSISTENT] }), FULL);
  const rec = log.find((x) => x.what === 'race_records');
  assert.deepEqual([rec.ints, rec.added.offroadracing], [0, 12]);
});

test('races: counter leaves the records alone', () => {
  const b = save();
  const [out] = A.apply(b, { ...FULL, level: 'counter' });
  assert.deepEqual(poolPairs(out), poolPairs(b));
});

test('races and drones: full no longer needs the opt-in', () => {
  assert.ok(A.apply(save(), { ...FULL, unverified_ok: false })[0].equals(A.apply(save(), FULL)[0]));
  assert.ok(A.apply(save(), { ...DRONES, unverified_ok: false })[0].equals(A.apply(save(), DRONES)[0]));
});

test("races: a write that doesn't read back is refused", () => {
  // the Python test patches _expect_pools; an ES module can't be patched, so _verify_records is given the wrong expectation
  const [out] = A.apply(save(), FULL);
  assert.throws(() => A._verify_records(out, new Map([[A.POOLS, { not: 'it' }]]), A.RACE_CONTENT), (e) => e instanceof fl.FeatureError && e.code === 'verify_failed');
  A._verify_records(out, new Map(), A.RACE_CONTENT);
  const b = save();
  const half = racePools([[A.VC_CONTENT[0], A.FINISHED]], []);       // a known pool without every pair: refused too
  assert.throws(() => A._verify_records(synth.container([...Object.entries(synth.sections(b)).map(([h, t]) => [Number(h), Number(h) === A.POOLS ? half : t])]), new Map(), A.RACE_CONTENT),
    (e) => e.code === 'verify_failed');
});

test("races: counter first, then full, counts the races once", () => {
  const [b] = A.apply(save(), { ...FULL, level: 'counter' });
  assert.equal(synth.stats_of(b).value('uniqueraceswon'), 30);
  const st = synth.stats_of(A.apply(b, FULL)[0]);
  assert.equal(st.value('uniqueraceswon'), A.RACES.length);
  assert.equal(st.value('totalprogressmade', 'uniqueraceswon'), 100.0);
});

test('races: read reports each pool', () => {
  let ln = A.read(save({ mud: null })).lines.find((x) => x.key === 'races');
  assert.equal(ln.confidence, 'tested');
  assert.deepEqual(ln.records.map((r) => [r.pool, r.present, r.known, r.won]),
    [['streetracingvicecity', true, 10, 0], ['offroadracing', false, 3, 0], ['0xbaa70621', true, 8, 0], ['0xbfaffcf7', false, 4, 0]]);
  ln = A.read(A.apply(save(), FULL)[0]).lines.find((x) => x.key === 'races');
  assert.deepEqual(ln.records.map((r) => r.won), [10, 3, 8, 0]);
});

test('drones: every route flown, every venue found', () => {
  const [out, log] = A.apply(save(), DRONES);
  const st = synth.stats_of(out);
  for (const v of A.DRONE_VENUES) {
    assert.equal(st.value('found', 0, v), true);
    assert.equal(st.value('routescompleted', 0, v), 3);
    for (const r of A.DRONE_ROUTES) assert.deepEqual([st.value('completionstate', r, v), st.value('attempts', r, v), st.value('besttime', r, v)], [3, 1, 0]);
  }
  assert.deepEqual([st.value('droneracesroutescompleted'), st.value('droneracesfound')], [42, 14]);
  assert.equal(log.find((x) => x.line === 'drones').confidence, 'tested');
  same(A.apply(out, DRONES), [out, []]);
});

test('drones: a route flown for real keeps its time and attempts', () => {
  const [out] = A.apply(save({ route: ['watsonbay', 'routea', 106934, 4] }), DRONES);
  const st = synth.stats_of(out);
  assert.deepEqual([st.value('besttime', 'routea', 'watsonbay'), st.value('attempts', 'routea', 'watsonbay'),
    st.value('besttime', 0, 'watsonbay'), st.value('routescompleted', 0, 'watsonbay')], [106934, 4, 106934, 3]);
});

test('drones: counter first, then full, counts the routes once', () => {
  const [b] = A.apply(save(), { ...DRONES, level: 'counter' });
  assert.equal(synth.stats_of(b).value('droneracesroutescompleted'), 42);
  const [out, log] = A.apply(b, DRONES);
  assert.equal(synth.stats_of(out).value('droneracesroutescompleted'), 42);
  assert.equal(log.find((x) => x.line === 'drones').added, 42);
});

test('page: races and drones are the tested lines', () => {
  assert.deepEqual(new Set(A.LINES.filter((x) => x[5] === 'tested').map((x) => x[0])), new Set(['races', 'drones']));
  assert.deepEqual(A.LINES.filter((x) => x[5] === 'experimental'), []);
});

// Save Garage's page half (strings of its ui/app.js) has no counterpart: SaVIt's page is its own; the engine half is here
test('page: reapply.choice writes races and drones full', async () => {
  const reapply = await import('../../lib/sg/reapply.mjs');
  for (const line of [{ key: 'races', confidence: 'tested' }, { key: 'drones', confidence: 'tested' }]) {
    const [, pick] = reapply.choice(line.key, [line]);
    assert.deepEqual(pick, { lines: [line.key], level: { [line.key]: 'full' }, unverified_ok: false });
  }
});

test('through savedit.apply', async () => {
  const { apply } = await import('../../lib/sg/apply.mjs');
  const [out] = await apply(save(), { completion: { activities2: { lines: ['races', 'drones'], level: 'full', unverified_ok: true } } });
  assert.equal(synth.stats_of(out).value('droneracesroutescompleted'), 42);
  assert.equal(poolPairs(out)['0x84f50707'].length, 4 * 10 + 1);
});
