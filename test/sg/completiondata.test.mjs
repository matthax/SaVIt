// lib/sg/completiondata.mjs (the stunt lists): port of save-garage tests/test_stunt_counties.py and of
// test_map_153.py EngineLists.test_stunts_list_the_done_ones, both through savedit_more.stunts / stunt_edits.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as cd from '../../lib/sg/completiondata.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as savedit from '../../lib/sg/savedit.mjs';
import * as more from '../../lib/sg/savedit_more.mjs';
import * as synth from './synth.mjs';

const ST = 'story000';
const COUNTIES = ['vicedale', 'mariana', 'leonard', 'lummox', 'kelly'];
const BEST_RUN = ['farthestdist', 'fastestspeed', 'maxairtime', 'mostheightgained', 'activity_distance_in'];
const ALL = [...cd.STUNT_JUMPS, ...cd.BASE_JUMPS, ...cd.BRIDGES_AND_KNIFE_FLIGHTS];
const BASE = new Set(cd.BASE_JUMPS);

// a stats section with every stunt's rows (the first jumpsDone stunts done) and the stunt counters at 0
function stats(jumpsDone = 0) {
  const rows = [];
  ALL.forEach((h, i) => {
    const done = i < jumpsDone;
    rows.push(['bool', 'found', h, ST, done], ['int32', 'completionstate', h, ST, done ? 1 : 0], ['int32', 'numtimescompleted', h, ST, done ? 1 : 0]);
    for (const f of BEST_RUN) rows.push(['float', f, h, ST, 0.0]);
    if (BASE.has(h)) rows.push(['bool', 'partimecompleted', h, ST, false]);
  });
  for (const q of ['stuntjumps', 'basejumps', 'underthebridge', 'knifeflights', 'totalstunts']) {
    rows.push(['int32', 'uniquestuntscompleted', q, ST, 0], ['int32', 'numfound', q, ST, 0], ['int32', 'stuntscompleted', q, ST, 0]);
  }
  rows.push(['int32', 'stuntjumpchallengescompleted', 'stuntjumps', ST, 0], ['int32', 'partimescompleted', 'basejumps', ST, 0],
    ['float', 'totalprogressmade', 'totalstunts', ST, 0.0]);
  for (const c of COUNTIES) {
    rows.push(['int32', 'uniquestuntscompleted', `stuntjump${c}countylocations`, ST, 0],
      ['int32', 'stuntjumpchallengescompleted', `stuntjump${c}countylocations`, ST, 0],
      ['int32', 'uniquestuntscompleted', `underthebridge${c}countylocations`, ST, 0]);
  }
  return synth.stats_section(rows);
}
const EMPTY = stats();

// Map "base,qual" (hashes) -> new value of a list of stunt edits
function after(edits) {
  const [, tables] = savedit.stat_rows(EMPTY);
  return new Map(edits.map((e) => [`${tables.base[e.base]},${tables.qual[e.qual]}`, e.newValue]));
}
const at = (v, base, qual) => v.get(`${fl.h(base)},${fl.h(qual)}`);
const baseOf = (k) => Number(k.split(',')[0]);
const zip = (vals) => Object.fromEntries(COUNTIES.map((c, i) => [c, vals[i]]));

test('StuntCounties: 130 jumps', () => {
  assert.equal(cd.STUNT_JUMPS.length, 130);
  assert.equal(new Set(cd.STUNT_JUMPS).size, 130);
  assert.ok(cd.STUNT_JUMPS.includes(0x60b335d5));
  assert.deepEqual([...cd.STUNT_JUMPS], [...cd.STUNT_JUMPS].sort((a, b) => a - b));
  const others = new Set([...cd.BASE_JUMPS, ...cd.BRIDGES_AND_KNIFE_FLIGHTS]);
  assert.ok(!cd.STUNT_JUMPS.some((h) => others.has(h)));
  assert.deepEqual([cd.BASE_JUMPS.length, cd.BRIDGES_AND_KNIFE_FLIGHTS.length], [25, 242]);
});

test('StuntCounties: counties when all done', () => {
  const v = after(more.stunt_edits(EMPTY, ['jumps', 'bridges']));
  assert.deepEqual(Object.fromEntries(COUNTIES.map((c) => [c, at(v, 'uniquestuntscompleted', `stuntjump${c}countylocations`)])), zip([55, 17, 13, 16, 29]));
  assert.deepEqual(Object.fromEntries(COUNTIES.map((c) => [c, at(v, 'uniquestuntscompleted', `underthebridge${c}countylocations`)])), zip([67, 35, 32, 17, 51]));
  assert.equal(at(v, 'uniquestuntscompleted', 'stuntjumps'), 130);
  assert.ok(![...v.keys()].some((k) => baseOf(k) === fl.h('stuntjumpchallengescompleted')));   // no challenge rows
  assert.ok(![...v].some(([k, x]) => baseOf(k) === fl.h('completionstate') && x !== 1));       // and no state 3 without the option
});

test('StuntCounties: no best run is written', () => {
  const v = after(more.stunt_edits(EMPTY, ['jumps', 'base', 'bridges'], { challenges: true, basePar: true }));
  const best = new Set(BEST_RUN.map((f) => fl.h(f)));
  assert.ok(![...v.keys()].some((k) => best.has(baseOf(k))));
});

test('StuntCounties: challenges and par', () => {
  const v = after(more.stunt_edits(EMPTY, ['jumps', 'base'], { challenges: true, basePar: true }));
  const states = [...v].filter(([k]) => baseOf(k) === fl.h('completionstate')).map(([, x]) => x);
  assert.deepEqual(new Set(states), new Set([3]));
  assert.equal(states.length, 130 + 25);
  assert.equal(at(v, 'stuntjumpchallengescompleted', 'stuntjumps'), 130);
  assert.deepEqual(Object.fromEntries(COUNTIES.map((c) => [c, at(v, 'stuntjumpchallengescompleted', `stuntjump${c}countylocations`)])), zip([55, 17, 13, 16, 29]));
  assert.equal(at(v, 'partimescompleted', 'basejumps'), 25);
});

test('StuntCounties: already complete gives nothing more', () => {
  const first = more.stunt_edits(EMPTY, ['jumps']);
  const [txt] = savedit._apply_stats(EMPTY, first);
  assert.deepEqual(more.stunt_edits(txt, ['jumps']), []);
});

test('StuntCounties: bad options', () => {
  for (const o of [{ derivedValues: true }, { challenge: true }, { challenges: 1 }, ['challenges']]) {
    assert.throws(() => more.stunt_edits(EMPTY, ['jumps'], o), savedit.SaveError, JSON.stringify(o));
  }
});

test('StuntCounties: done extra', () => {
  const g = Object.fromEntries(more.stunts(EMPTY).groups.map((x) => [x.id, x]));
  assert.deepEqual([g.jumps.count, g.jumps.doneExtra], [130, 0]);
});

test('EngineLists: stunts list the done ones', () => {
  const first = cd.STUNT_JUMPS.length + cd.BASE_JUMPS.length;
  const g = Object.fromEntries(more.stunts(stats(first + 2)).groups.map((x) => [x.id, x]));
  assert.deepEqual(g.bridges.doneKeys, cd.BRIDGES_AND_KNIFE_FLIGHTS.slice(0, 2).map((h) => fl.hexid(h)));
  assert.equal(g.jumps.doneKeys.length, cd.STUNT_JUMPS.length);
  assert.equal(g.bridges.done, 2);
});
