// Port of NotHGM/save-garage tests/test_vehicles_all_discovered.py: mark every vehicle discovered as the 'all cars
// discovered' reference saves hold them: the extra pages (Emergency, Military, Trucks, Industrial, Off-Road), the
// held-back models, the flag, the caps that stop a page counter at the reference save's value; and garage.fill_plan
// (agent E's garage: todo until it is ported). Synthetic saves only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as synth from './synth.mjs';
import * as CP from '../../lib/sg/compendium.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as V from '../../lib/sg/vehicles_compendium.mjs';

const require = createRequire(import.meta.url);
const exists = (m) => fs.existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url));
// apply() mirrors challenge trackers through activities2 (ported by another agent)
const needsA2 = !exists('activities2') && 'needs activities2';
const ST = 'story000';

function vehSave(base = 0, pages = {}, counters = null) {
  const arr = (v) => (v.length ? { $content: 'int_array', $data: [...v] } : { $content: 'int_array' });
  const lists = [0, 1, 2, 3, 4, 5, 6].map((t) => ({ [CP.K_TYPE]: t, [CP.K_NAMES]: arr([]), [CP.K_FLAGS]: arr([]) }));
  const rows = [['int32', 'studied', 'animals', ST, 0], ['int32', 'studied', CP.C_ANIMALS2, ST, 0],
    ['int32', 'studied', 'weapons', ST, 0], ['int32', 'studied', CP.C_STANDARD, ST, 0],
    ['int32', 'studied', 'vehicles', ST, base], ['int32', 'studied', CP.C_BASE, ST, base],
    ['float', 'totalprogressmade', 'animalsdiscovered', ST, 0.0],
    ['float', 'totalprogressmade', 'vehiclesdiscovered', ST, fl.pct32(base, 200)],
    ['float', 'totalprogressmade', 'weaponsdiscovered', ST, 0.0], ['float', 'totalprogressmade', 0, ST, 0.0]];
  for (const q of counters === null ? V.CAPS.keys() : counters) rows.push(['int32', 'studied', q, ST, pages[q] ?? 0]);
  return synth.container([[CP.SEC, synth.code_section(CP.SEC, { [CP.K_LIST]: lists })],
    [fl.STATS, synth.stats_section(rows)], [0x3000010d, synth.empty_challenges()]]);
}
const listed = (b) => new Map(CP._lists(new fl.Save(b).text(CP.SEC))[CP.T_VEHICLES]);
const counter = (b, q) => synth.stats_of(b).value('studied', q);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

test('extra models are catalogue models on one page', { todo: !exists('garagedata') && 'needs garagedata' }, () => {
  const gd = require('../../lib/sg/garagedata.mjs');
  const models = typeof gd.MODELS === 'function' ? gd.MODELS() : gd.MODELS;
  const names = new Set([...models].map((m) => m[0]));
  const pages = V.PAGES.flatMap(([, , ms]) => ms);
  for (const [, , cap, ms] of V.EXTRA_PAGES) {
    assert.ok(cap <= ms.length);
    for (const m of ms) {
      assert.ok(names.has(m), m);
      assert.ok(!pages.includes(m), m);                     // not already on a base page
    }
  }
  assert.equal(new Set(V.EXTRA_MODELS).size, V.EXTRA_MODELS.length);
  assert.equal(V.EXTRA_MODELS.length, 40);
});

test('the caps are the reference counters', () => {
  assert.equal(sum([...V.CAPS.values()]), 228 + 7 + 8 + 11 + 6 + 7);
  assert.deepEqual(new Set(V.CAPS.keys()), new Set([...V.PAGES.map(([, q]) => q), ...V.EXTRA_PAGES.map(([, q]) => q)]));
});

test("'all' reaches the reference counters", { todo: needsA2 }, () => {
  const [out, log] = V.apply(vehSave(), { count: 'all' });
  const got = listed(out);
  for (const m of V.ORDER) assert.equal(got.get(V.key_of(m)), 1, m);   // the default flag
  assert.equal(got.size, V.ORDER.length + 1);               // and the Police Lowline's key
  assert.ok(got.has(0x7fc98542));
  for (const m of V.HELD_ORDER) assert.ok(!got.has(V.key_of(m)), m);
  const total = sum([...V.CAPS.keys()].map((q) => counter(out, q)));
  assert.equal(counter(out, V.C_BASE), total);
  assert.equal(counter(out, 'vehicles'), total);
  assert.equal(synth.stats_of(out).value('totalprogressmade', 'vehiclesdiscovered'), 100.0);
  assert.equal(V.apply(out, { count: 'all' })[0], out);    // nothing left: the same bytes
  assert.ok(log.some((x) => x.what === 'compendium_vehicles'));
});

test('held models and flag 3 match the reference totals', { todo: needsA2 }, () => {
  const [out] = V.apply(vehSave(), { count: 'all', held: true, flag: 3 });
  const got = listed(out);
  assert.deepEqual(new Set(got.values()), new Set([3]));
  for (const m of V.HELD_ORDER) assert.ok(got.has(V.key_of(m)), m);
  for (const [q, cap] of V.CAPS) assert.equal(counter(out, q), cap, fl.hexid(q));   // every page exactly at the reference value
  assert.equal(counter(out, V.C_BASE), sum([...V.CAPS.values()]));
});

test('a counter is never raised past its cap', { todo: needsA2 }, () => {
  const q = 0xacc5c529;                                     // Off-Road: 8 models, the reference reads 7
  const [out] = V.apply(vehSave(0, { [q]: 6 }), { count: 'all' });
  assert.equal(counter(out, q), 7);
  const offroad = V.EXTRA_PAGES.find((e) => e[0] === 'Off-Road Vehicles')[3];
  const got = listed(out);
  assert.equal(offroad.filter((m) => got.has(V.key_of(m))).length, 8);   // all 8 are listed
});

test("'min' is unchanged and stays on the base pages", { todo: needsA2 }, () => {
  const [out] = V.apply(vehSave(163), { count: 'min' });
  assert.equal(counter(out, V.C_BASE), 200);
  const got = listed(out);
  assert.ok(!V.EXTRA_MODELS.some((m) => got.has(V.key_of(m))));
});

test('the model filter and refusals', { todo: needsA2 }, () => {
  const [out] = V.apply(vehSave(), { count: 'all', models: ['rhino', 'benson'] });
  assert.deepEqual(new Set(listed(out).keys()), new Set([V.key_of('rhino'), V.key_of('benson')]));
  assert.equal(counter(out, 0x0085e736), 1);
  assert.equal(counter(out, 0xadeae663), 1);
  for (const bad of [{ flag: 2 }, { flag: true }, { held: 1 }, { models: ['deviant'] }, { models: ['nosuchcar'] }]) {
    assert.throws(() => V.apply(vehSave(), { ...bad, count: 'all' }), fl.FeatureError, JSON.stringify(bad));
  }
  V.apply(vehSave(), { count: 'all', models: ['deviant'], held: true });
});

test('a missing page counter is refused', () => {
  const baseOnly = V.PAGES.map(([, q]) => q);
  assert.throws(() => V.apply(vehSave(0, {}, baseOnly), { count: 'all' }), fl.FeatureError);
});

test('read reports the extra pages and all', () => {
  const r = V.read(vehSave());
  assert.deepEqual(r.extraPages.map((p) => p.category), V.EXTRA_PAGES.map((e) => e[0]));
  assert.equal(r.all.adds, V.ORDER.length + 1);
  assert.equal(r.all.held.length, V.HELD_ORDER.length);
  assert.deepEqual(r.all.uncountedPages['Transport Vehicles'], [...V.UNCOUNTED_PAGES['Transport Vehicles']]);
  assert.doesNotThrow(() => JSON.stringify(r));
});

test('read after all adds nothing', { todo: needsA2 }, () => {
  const done = V.read(V.apply(vehSave(), { count: 'all' })[0]);
  assert.equal(done.all.adds, 0);
});

test('the page sum is not an alarm when the pages add up to more', () => {
  // test_small_fixes.VehiclePageSum: studied.<0c2adc23> 2 in the owner's newest save
  const b = vehSave(0, { 0x0c2adc23: 2 }, [...V.PAGES.map(([, q]) => q), 0x0c2adc23]);
  const r = V.read(b);
  assert.ok(!('pageSumConsistent' in r));
  assert.deepEqual([r.pageSum.excess, r.pagesConsistent], [2, true]);
});

test('an incomplete tracker on studied.vehicles follows the counter', { todo: needsA2 }, () => {
  const K = (n) => fl.key(n), hx = (n) => ({ $data: '0x' + fl.hexid(n) });
  const param = { $type: '0x12345678', [K('score')]: 5, [K('sourceId')]: { [K('BaseId')]: hx(fl.joaat('studied')),
    [K('ItemId')]: hx(fl.joaat('vehicles')), [K('Scope')]: hx(fl.joaat('story000')) } };
  const ch = synth.code_section(0x3000010d, { [K('savedChallengeSets')]: [{ [K('challengeSetId')]: hx(0x8d42de3f),
    [K('savedChallenges')]: [{ $type: '0x1', [K('challengeId')]: hx(0x450d7231), [K('isComplete')]: false, [K('pSaveParam')]: param }] }] });
  const b = vehSave(5);
  const s = new fl.Save(b);
  s.set_text(0x3000010d, ch);
  const [out, log] = V.apply(s.build(), { count: 'min' });
  assert.ok(log.some((x) => x.what === 'tracker_score' && x.from === 5 && x.to === 200));
  assert.ok(synth.sections(out)[0x3000010d].includes(`"${K('score')}":200`));
});

test('key_of uses the gameName', () => {
  assert.equal(V.key_of('airgator'), 0xe54c8bcf);           // listed as joaat('airboat'): 'Airboat 09'
  assert.equal(V.key_of('chavosxs'), fl.joaat('chavosxs'));
  assert.equal(V.grade('deviant'), 'held back');
  assert.equal(V.grade('taco'), 'likely');
  assert.equal(V.grade('chavosxs'), 'confirmed');
});

// garage.fill_plan (test_vehicles_all_discovered.FillPlan), on test_garage_upgrades' garage (garagesynth.mjs)
test('garage.fill_plan lists unowned models within the free spots', async () => {
  const garage = await import('../../lib/sg/garage.mjs'), gd = await import('../../lib/sg/garagedata.mjs'), gu = await import('./garagesynth.mjs');
  const b = gu._make_garage_save([{ model: 'chavosxs', spot: 0, key: 11 }]);
  const plan = garage.fill_plan(b);
  const r = garage.read(b);
  assert.equal(plan.add.length, Math.min(r.freeSpots, garage.MAX_VEHICLES - r.vehicles.length));
  const mods = plan.add.map((a) => parseInt(a.model, 16));
  assert.equal(mods.length, new Set(mods).size);
  assert.ok(!mods.includes(garage.J('chavosxs')));
  for (const mh of mods) {
    assert.equal(garage.MODELS().get(mh).tag, 'garage_seen');
    assert.ok(!garage.SPECIAL_VEHICLES.includes(mh));
  }
  const rec = mods.map((mh) => gd.DONORS().has(mh));
  assert.deepEqual(rec, [...rec].sort((x, y) => Number(y) - Number(x)));            // donor models first
  assert.ok(plan.left > 0);
  assert.equal(garage._choice({ add: plan.add }).add.length, plan.add.length);      // apply() takes it as it is
});
test('garage.fill_plan: unseen models only when asked, and a filter', async () => {
  const garage = await import('../../lib/sg/garage.mjs'), gu = await import('./garagesynth.mjs');
  const b = gu._make_garage_save([{ model: 'chavosxs', spot: 0, key: 11 }]);
  assert.ok(garage.fill_plan(b, null, true).left > garage.fill_plan(b).left);
  const one = garage.fill_plan(b, [`0x${(garage.J('baller2') >>> 0).toString(16).padStart(8, '0')}`]);
  assert.deepEqual(one.add.map((a) => a.model), [fl.hexid(garage.J('baller2'))]);
});
