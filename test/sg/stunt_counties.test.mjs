// Port of NotHGM/save-garage tests/test_stunt_counties.py (GPL-3.0, with the additional terms in NOTICE):
// savedit_more.stunt_edits: the 130th stunt jump 0x60b335d5 is listed, a whole stunt kind marked done also sets each
// county's counter on Progress > Stunts to its total, the 'challenges' and 'basePar' options write completionstate 3
// and their counters as the game does, and no best-run value is ever made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as cd from '../../lib/sg/completiondata.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as savedit from '../../lib/sg/savedit.mjs';
import * as sm from '../../lib/sg/savedit_more.mjs';
import { EMPTY, COUNTIES, BEST_RUN } from './stuntsynth.mjs';

// Map 'base,qualifier' hashes -> new value of a list of stunt edits
function after(edits) {
  const [, tables] = savedit.stat_rows(EMPTY);
  return new Map(edits.map((e) => [`${tables.base[e.base]},${tables.qual[e.qual]}`, e.newValue]));
}
const k = (b, q) => `${fl.h(b)},${fl.h(q)}`;
const zip = (a, b) => Object.fromEntries(a.map((x, i) => [x, b[i]]));

test('130 jumps', () => {
  assert.equal(cd.STUNT_JUMPS.length, 130);
  assert.equal(new Set(cd.STUNT_JUMPS).size, 130);
  assert.ok(cd.STUNT_JUMPS.includes(0x60b335d5));
  assert.deepEqual([...cd.STUNT_JUMPS], [...cd.STUNT_JUMPS].sort((a, z) => a - z));
  const other = new Set([...cd.BASE_JUMPS, ...cd.BRIDGES_AND_KNIFE_FLIGHTS]);
  assert.ok(!cd.STUNT_JUMPS.some((h) => other.has(h)));
});
test('counties when all done', () => {
  const v = after(sm.stunt_edits(EMPTY, ['jumps', 'bridges']));
  assert.deepEqual(Object.fromEntries(COUNTIES.map((c) => [c, v.get(k('uniquestuntscompleted', `stuntjump${c}countylocations`))])), zip(COUNTIES, [55, 17, 13, 16, 29]));
  assert.deepEqual(Object.fromEntries(COUNTIES.map((c) => [c, v.get(k('uniquestuntscompleted', `underthebridge${c}countylocations`))])), zip(COUNTIES, [67, 35, 32, 17, 51]));
  assert.equal(v.get(k('uniquestuntscompleted', 'stuntjumps')), 130);
  // no challenge rows and no state 3 without the option
  assert.ok(![...v.keys()].some((x) => x.startsWith(`${fl.h('stuntjumpchallengescompleted')},`)));
  assert.ok(![...v].some(([x, val]) => x.startsWith(`${fl.h('completionstate')},`) && val !== 1));
});
test('no best run is written', () => {
  const v = after(sm.stunt_edits(EMPTY, ['jumps', 'base', 'bridges'], { challenges: true, basePar: true }));
  const best = new Set(BEST_RUN.map((f) => String(fl.h(f))));
  assert.ok(![...v.keys()].some((x) => best.has(x.split(',')[0])));
});
test('challenges and par', () => {
  const v = after(sm.stunt_edits(EMPTY, ['jumps', 'base'], { challenges: true, basePar: true }));
  const states = [...v].filter(([x]) => x.startsWith(`${fl.h('completionstate')},`));
  assert.deepEqual(new Set(states.map(([, val]) => val)), new Set([3]));
  assert.equal(states.length, 130 + 25);
  assert.equal(v.get(k('stuntjumpchallengescompleted', 'stuntjumps')), 130);
  assert.deepEqual(Object.fromEntries(COUNTIES.map((c) => [c, v.get(k('stuntjumpchallengescompleted', `stuntjump${c}countylocations`))])), zip(COUNTIES, [55, 17, 13, 16, 29]));
  assert.equal(v.get(k('partimescompleted', 'basejumps')), 25);
});
test('already complete gives nothing more', () => {
  const [txt] = savedit._apply_stats(EMPTY, sm.stunt_edits(EMPTY, ['jumps']));
  assert.deepEqual(sm.stunt_edits(txt, ['jumps']), []);
});
test('bad options', () => {
  for (const o of [{ derivedValues: true }, { challenge: true }, { challenges: 1 }, ['challenges']]) {
    assert.throws(() => sm.stunt_edits(EMPTY, ['jumps'], o), money.SaveError, JSON.stringify(o));
  }
});
test('done extra', () => {
  const g = Object.fromEntries(sm.stunts(EMPTY).groups.map((x) => [x.id, x]));
  assert.deepEqual([g.jumps.count, g.jumps.doneExtra], [130, 0]);
});
