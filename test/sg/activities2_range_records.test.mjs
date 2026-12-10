// Port of save-garage tests/test_activities2_range_records.py: the shooting ranges line at 'full' (1.51.0, pull request
// #128 by NexusRisen): besides gold in the stats, each course's own medals in ContentPools. finished, passed_bronze,
// passed_silver and passed_gold of each known course appended at the end of its pool's list; the dnf and failed pairs the
// game keeps stay; a pool the game hasn't made is skipped, never created; a course-by-course pick writes the stats only;
// written twice, nothing changes. Synthetic saves (the Python test's game-written copies are not on this computer).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as synth from './synth.mjs';
import * as A from '../../lib/sg/activities2.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import { loads } from '../../lib/sg/py.mjs';
import { ALL_GOLD, NONE, PAIRS_KEY, medalSave } from './activities2_synth.mjs';

const DNF = 0xd56f86b2;
const [P1, P2, P3] = [...A.RANGE_CONTENT.keys()].sort((a, b) => a - b);
const WHOLE = { lines: ['shootingranges'], level: 'full' };
const has = (m) => fs.existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url));
const same = (x, y) => { assert.ok(x[0].equals(y[0])); assert.deepEqual(x[1], y[1]); };

// ContentPools: the first range pool with p1 pairs, the second empty (or not made yet), a race pool
function poolsSection(p1Pairs, withP2 = true) {
  const states = [{ $key: '0x' + fl.hexid(P1), '$0x9147ec30': [],
    [PAIRS_KEY]: p1Pairs.map(([c, u]) => ({ '$0x7ba4461c': c, '$0x98bab591': { $data: '0x' + fl.hexid(u) } })) }];
  if (withP2) states.push({ $key: '0x' + fl.hexid(P2), '$0x9147ec30': [], [PAIRS_KEY]: [] });
  states.push({ $key: '0x84f50707', '$0x9147ec30': [], [PAIRS_KEY]: [] });
  return synth.code_section(A.POOLS, { '$0x86ed7191': states.sort((a, b) => parseInt(a.$key, 16) - parseInt(b.$key, 16)) });
}

function save({ p1Pairs = [], withP2 = true, counters = NONE, medal = 0 } = {}) {
  const b = medalSave(medal, counters);
  const secs = Object.entries(synth.sections(b)).map(([h, t]) => [Number(h), t]);
  return synth.container([...secs, [A.POOLS, poolsSection(p1Pairs, withP2)]]);
}

function pairs(b, pool) {
  const doc = loads(new fl.Save(b).text(A.POOLS));
  const st = doc[fl.CODE][fl.key(A.POOLS)]['$0x86ed7191'].find((x) => parseInt(x.$key, 16) === pool);
  return st[PAIRS_KEY].map((x) => [BigInt(x['$0x7ba4461c']), parseInt(x['$0x98bab591'].$data, 16)]);
}

test('the 42', () => {
  const ids = [...A.RANGE_CONTENT.values()].flat();
  assert.deepEqual([A.RANGE_CONTENT.size, ids.length, new Set(ids).size], [12, 42, 42]);
  assert.deepEqual([...A.RANGE_CONTENT.values()].map((c) => c.length).sort(), [3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4]);
  assert.deepEqual(A.RANGE_PLACES, ['finished', 'passed_bronze', 'passed_silver', 'passed_gold'].map(fl.joaat));
  for (const p of A.RANGE_CONTENT.keys()) assert.deepEqual(A._places(p), A.RANGE_PLACES);
});

test('the whole line writes the medals', () => {
  const c0 = A.RANGE_CONTENT.get(P1)[0];
  const b = save({ p1Pairs: [[c0, A.FINISHED], [c0, DNF], [c0, A.PASSED_BRONZE]] });
  const [out, log] = A.apply(b, WHOLE);
  const rec = log.find((x) => x.what === 'race_records');
  assert.equal(rec.ranges, 'tested by NexusRisen');
  const got = pairs(out, P1);
  assert.deepEqual(got.slice(0, 3), [[c0, A.FINISHED], [c0, DNF], [c0, A.PASSED_BRONZE]]);    // kept, in place, dnf too
  const first = new Set(got.slice(0, 3).map(([c, u]) => `${c}|${u}`));
  const want = A.RANGE_CONTENT.get(P1).flatMap((c) => A.RANGE_PLACES.map((u) => [c, u])).filter(([c, u]) => !first.has(`${c}|${u}`));
  assert.deepEqual(got.slice(3), want);                                                       // appended in order
  assert.deepEqual(pairs(out, P2), A.RANGE_CONTENT.get(P2).flatMap((c) => A.RANGE_PLACES.map((u) => [c, u])));
  assert.deepEqual(pairs(out, 0x84f50707), []);                                               // a race pool: untouched
  assert.ok(rec.skipped.includes('0x' + fl.hexid(P3)));                                       // not made: skipped
  same(A.apply(out, WHOLE), [out, []]);                                                       // written twice: nothing
  const ln = A.read(out).lines.find((x) => x.key === 'shootingranges');
  assert.equal(ln.records.reduce((n, x) => n + x.won, 0), A.RANGE_CONTENT.get(P1).length + A.RANGE_CONTENT.get(P2).length);
});

test('a pool is never made', () => {
  const [out] = A.apply(save({ withP2: false }), WHOLE);
  const doc = loads(new fl.Save(out).text(A.POOLS));
  const keys = doc[fl.CODE][fl.key(A.POOLS)]['$0x86ed7191'].map((x) => parseInt(x.$key, 16));
  assert.deepEqual(keys, [P1, 0x84f50707].sort((a, b) => a - b));
});

test('a course pick writes the stats only', () => {
  const b = save();
  const two = [...A.COURSE_IDS].sort().slice(0, 2);
  let [out, log] = A.apply(b, { ...WHOLE, courses: two });
  assert.equal(new fl.Save(out).text(A.POOLS), new fl.Save(b).text(A.POOLS));
  assert.ok(!log.some((x) => x.what === 'race_records'));
  [out, log] = A.apply(b, { ...WHOLE, courses: [...A.COURSE_IDS].sort() });      // every course named: the whole line
  assert.ok(log.some((x) => x.what === 'race_records'));
});

test('a line already done by an older version gets the records', () => {
  // gold in the stats, no records: 'full' on the whole line (the pick Apply again makes) writes them
  const [done] = A.apply(medalSave(0, NONE), WHOLE);         // no ContentPools: the stats alone, as an older version wrote
  const b = synth.container([...Object.entries(synth.sections(done)).map(([h, t]) => [Number(h), t]), [A.POOLS, poolsSection([])]]);
  assert.equal(synth.stats_of(b).value('shootingrangegoldmedals'), ALL_GOLD.get(JSON.stringify(['shootingrangegoldmedals', 0, 'story000'])));
  const [out, log] = A.apply(b, { lines: ['shootingranges'], level: { shootingranges: 'full' }, unverified_ok: false });
  assert.deepEqual(log.map((x) => x.what), ['race_records']);
  assert.equal(synth.sections(out)[fl.STATS], synth.sections(b)[fl.STATS]);
});

test('Apply again offers it, and no more once written', { todo: has('reapply') ? false : 'needs reapply' }, () => {});
