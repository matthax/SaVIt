// lib/sg/compendium.mjs: port of save-garage tests/test_small_fixes.py (with its vehicles_compendium, fencing and gangs
// cases), apply on a synthetic compendium, and read-only / in-memory checks on the real saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as CP from '../../lib/sg/compendium.mjs';
import * as V from '../../lib/sg/vehicles_compendium.mjs';
import * as fencing from '../../lib/sg/fencing.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as synth from './synth.mjs';
import { realSaves } from './real.mjs';

const ST = 'story000';
const has = (m) => fs.existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url));

function compendiumSave({ animals = [], weapons = [], studied = 0, studied2 = 0, extraRows = [] } = {}) {
  const arr = (v) => (v.length ? { $content: 'int_array', $data: [...v] } : { $content: 'int_array' });
  const of = (t) => (t === CP.T_ANIMALS ? animals : t === CP.T_WEAPONS ? weapons : []);
  const lists = Array.from({ length: 7 }, (_, t) => ({ [CP.K_TYPE]: t, [CP.K_NAMES]: arr(of(t)), [CP.K_FLAGS]: arr(of(t).map(() => 1)) }));
  let rows = [['int32', 'studied', 'animals', ST, studied], ['int32', 'studied', CP.C_ANIMALS2, ST, studied2],
    ['int32', 'studied', 'weapons', ST, 0], ['int32', 'studied', CP.C_STANDARD, ST, 0],
    ['int32', 'studied', 'vehicles', ST, 0], ['int32', 'studied', CP.C_BASE, ST, 0],
    ['float', 'totalprogressmade', 'animalsdiscovered', ST, fl.pct32(studied, 100)],
    ['float', 'totalprogressmade', 'vehiclesdiscovered', ST, 0.0],
    ['float', 'totalprogressmade', 'weaponsdiscovered', ST, 0.0], ['float', 'totalprogressmade', 0, ST, 0.0]];
  rows = rows.concat(V.PAGES.map(([, q]) => ['int32', 'studied', q, ST, 0]), extraRows);
  return synth.container([[CP.SEC, synth.code_section(CP.SEC, { [CP.K_LIST]: lists })],
    [fl.STATS, synth.stats_section(rows)], [0x3000010d, synth.empty_challenges()]]);
}

// ---- test_small_fixes.py
test('CompendiumAnimals: the second counter stops at the tabs', () => {
  const cand = CP.CANDIDATES[CP.T_ANIMALS].map((c) => c.hash);
  const [out] = CP.apply(compendiumSave({ animals: cand.slice(0, 230), studied: 240, studied2: 230 }), { groups: ['animals'] });
  const st = synth.stats_of(out);
  assert.equal(st.value('studied', 'animals'), 240 + cand.length - 230);       // every added animal counts here
  assert.equal(st.value('studied', CP.C_ANIMALS2), CP.ANIMAL_TABS);            // 232, not 245
  assert.equal(CP.ANIMAL_TABS, 61 + 35 + 18 + 34 + 6 + 60 + 18);
});

test('CompendiumAnimals: counters are bounded by the list', () => {
  const cand = CP.CANDIDATES[CP.T_ANIMALS].map((c) => c.hash);
  const ok = CP.read(compendiumSave({ animals: cand.slice(0, 10), studied: 10, studied2: 10 })).counters.animals;
  assert.deepEqual([ok.listedCounting, ok.listed, ok.consistent], [10, 10, true]);
  const bad = CP.read(compendiumSave({ animals: cand.slice(0, 10), studied: 100, studied2: 100 })).counters.animals;
  assert.equal(bad.consistent, false);                                         // 100 counted for 10 listed
});

test('VehiclePageSum: no alarm when the pages add up to more', () => {
  const r = V.read(compendiumSave({ extraRows: [['int32', 'studied', 0x0c2adc23, ST, 2]] }));   // 2 in the owner's newest save
  assert.ok(!('pageSumConsistent' in r));
  assert.deepEqual([r.pageSum.excess, r.pagesConsistent], [2, true]);
});

test('GangHit: cleared everywhere without a hit is in step', { todo: !has('gangs') && 'needs gangs' }, async () => {
  const gangs = await import('../../lib/sg/gangs.mjs');
  const cleared = { hit: true, cleared: true };
  assert.equal(gangs.hit_in_step(cleared, 0, true), true);
  assert.equal(gangs.hit_in_step(cleared, 1, true), true);
  assert.equal(gangs.hit_in_step({ hit: true, cleared: false }, 0, false), false);
  assert.equal(gangs.hit_in_step({ hit: false, cleared: true }, 1, true), false);
  assert.equal(gangs.hit_in_step(cleared, 0, false), false);
});

test('FencingBuyers: Tyrone buys jewelry', () => {
  assert.ok(fencing.BUYERS.jewelry.includes('tyrone'));
  assert.equal(fencing.BUYERS.jewelry[0], 'yasmani');                           // still the default on a save with no sales
});

// ---- tables and apply
test('candidates: 245 animals, base-spec vehicles, weapons by grade; dict-style access', () => {
  assert.equal(CP.CANDIDATES[CP.T_ANIMALS].length, 245);
  assert.equal(CP.CANDIDATES.get(CP.T_WEAPONS), CP.CANDIDATES[CP.T_WEAPONS]);
  assert.deepEqual(CP.CANDIDATES.get(CP.T_PEOPLE, []), []);
  const w = CP.CANDIDATES[CP.T_WEAPONS];
  assert.ok(w.some((c) => c.grade === 'seen') && w.some((c) => c.grade === 'named'));
  for (const c of w) {
    if (c.name && c.name.startsWith('weaponkit_')) assert.deepEqual(c.counts, ['weapons']);
    if (CP.WEAPON_NOT_STANDARD.has(c.hash)) assert.deepEqual(c.counts, []);
  }
  assert.ok(CP.SEEN[CP.T_WEAPONS].has(0xf59f9d17));
  const claw = w.find((c) => c.hash === 0xf59f9d17);
  assert.deepEqual([claw.label, claw.counts], ['Claw Hammer', []]);
  const v = CP.CANDIDATES[CP.T_VEHICLES];
  assert.ok(v.some((c) => c.hash === 0xba1a380d && c.label === 'L35P' && c.grade === 'seen'));
  assert.equal(new Set(CP.CANDIDATES[CP.T_ANIMALS].map((c) => c.hash)).size, 245);
});

test('apply: animals and seen weapons appended with their counters', () => {
  const b = compendiumSave();
  const [out, log] = CP.apply(b, {});
  const lists = CP._lists(new fl.Save(out).text(CP.SEC));
  assert.equal(lists[CP.T_ANIMALS].length, 245);
  const seenW = CP.CANDIDATES[CP.T_WEAPONS].filter((c) => c.grade === 'seen');
  assert.equal(lists.get(CP.T_WEAPONS).length, seenW.length);
  assert.ok(lists[CP.T_WEAPONS].every(([, f]) => f === 1));
  const st = synth.stats_of(out);
  const std = seenW.filter((c) => c.counts.includes('standard')).length;
  assert.deepEqual([st.value('studied', 'animals'), st.value('studied', CP.C_ANIMALS2)], [245, 232]);
  assert.deepEqual([st.value('studied', CP.C_STANDARD), st.value('studied', 'weapons')], [std, seenW.filter((c) => c.counts.includes('weapons')).length]);
  assert.equal(st.value('totalprogressmade', 'animalsdiscovered'), 100.0);
  assert.ok(Math.abs(st.value('totalprogressmade', 'weaponsdiscovered') - fl.pct32(std, 50)) <= 2e-6);
  assert.deepEqual(log.filter((x) => x.what === 'compendium').map((x) => [x.group, x.added]), [['animals', 245], ['weapons', seenW.length]]);
  const r = CP.read(out);
  assert.deepEqual([r.counters.animals.consistent, r.counters.weapons.consistent], [true, true]);
  const [again, log2] = CP.apply(out, {});
  assert.equal(again, out);
  assert.deepEqual(log2, []);
});

test('apply: ids filter, flag 3, vehicles need unverified_ok, refusals', () => {
  const b = compendiumSave();
  const a = CP.CANDIDATES[CP.T_ANIMALS].slice(0, 2).map((c) => fl.hexid(c.hash));
  const [out] = CP.apply(b, { groups: ['animals'], ids: a, flag: 3 });
  assert.deepEqual(CP._lists(new fl.Save(out).text(CP.SEC))[CP.T_ANIMALS].map(([h, f]) => [fl.hexid(h), f]), a.map((h) => [h, 3]));
  assert.equal(synth.stats_of(out).value('studied', 'animals'), 2);
  assert.throws(() => CP.apply(b, { groups: ['vehicles'] }), (e) => e.code === 'vehicles_unverified');
  assert.throws(() => CP.apply(b, { groups: ['plants'] }), (e) => e.code === 'unknown_group');
  assert.throws(() => CP.apply(b, { flag: 2 }), (e) => e.code === 'bad_value');
  const [veh, vlog] = CP.apply(b, { groups: ['vehicles'], unverified_ok: true });
  assert.ok(vlog.some((x) => x.what === 'category_counters_not_updated'));
  const n = CP.CANDIDATES[CP.T_VEHICLES].length;
  assert.equal(synth.stats_of(veh).value('studied', 'vehicles'), n);
  const [wAll] = CP.apply(b, { groups: ['weapons'], unverified_ok: true });
  assert.equal(CP._lists(new fl.Save(wAll).text(CP.SEC))[CP.T_WEAPONS].length, CP.CANDIDATES[CP.T_WEAPONS].length);
});

test('_append: names and flags stay parallel in an empty and a filled list', () => {
  const t = new fl.Save(compendiumSave({ animals: [5] })).text(CP.SEC);
  const t2 = CP._append(CP._append(t, CP.T_ANIMALS, [0xffffffff, 7], 1), CP.T_PEOPLE, [9], 1);
  const l = CP._lists(t2);
  assert.deepEqual(l[CP.T_ANIMALS], [[5, 1], [0xffffffff, 1], [7, 1]]);
  assert.deepEqual(l[CP.T_PEOPLE], [[9, 1]]);
  assert.throws(() => CP._append(t, 2 + 100, [1], 1), (e) => e.code === 'layout_changed');
});

// ---- real saves, in memory
const skip = !realSaves().length && 'no real saves on this computer';
test('real saves: read, and the default apply changes only the compendium and stats sections', { skip }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = CP.read(jsav);
    assert.equal(r.types.length, 3, slot);
    assert.notEqual(r.counters.animals.consistent, false, slot);
    assert.notEqual(r.counters.weapons.consistent, false, slot);
    assert.doesNotThrow(() => JSON.stringify(r), slot);
    const [out, log] = CP.apply(jsav, {});
    const a = synth.sections(jsav), o = synth.sections(out);
    for (const k of Object.keys(a)) {
      JSON.parse(o[k]);
      if (![CP.SEC, fl.STATS].includes(Number(k))) assert.equal(o[k], a[k], `${slot} ${k}`);
    }
    assert.equal(synth.stats_skeleton(o[fl.STATS]), synth.stats_skeleton(a[fl.STATS]), slot);
    assert.ok(log.some((x) => x.what === 'compendium'), slot);
    const r2 = CP.read(out);
    assert.equal(r2.types[0].missingSeen + r2.types[0].missingNamed, 0, slot);
    assert.equal(CP.apply(out, {})[0], out, slot);
  }
});
