// Port of NotHGM/save-garage tests/test_garage_mods.py (GPL-3.0, with the additional terms in NOTICE): the Garage's mod
// editor (garage MODS; 1.51.0, EXPERIMENTAL, not tested on a PS5): the generated tables (garagemods: items are the
// shop's vehiclemod_<part> items, no tracker anywhere), the requests and the catalogue; the evidence and the writes on
// save-garage's private game-written saves are skipped (they name its cars), the added car is checked on a synthetic
// garage save and the real saves on this computer that have a free garage spot. Left out: test_generator_up_to_date
// (runs save-garage's tools/gen_garagemods.py).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from './garagesynth.mjs';
import * as H from './c_garagehelp.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as gm from '../../lib/sg/garagemods.mjs';

const J = garage.J;
const IMPALER = 0x6d5e8964;                               // the '80 Impaler's record id in save-garage's A6a
const exists = (m) => fs.existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url));
const A6A = { skip: "needs save-garage's private A6a (not on this machine)" };
const B7 = { skip: "needs save-garage's private B7a and B7b (not on this machine)" };
const model_of = H.model_of;
const inter = (a, b) => [...a].filter((x) => b.has(x));

// ---------------------------------------------------------------- Tables
test('Tables: items are the shops vehiclemod items', () => {
  for (const name of ['ganado_bumf_01', 'ganado_bumr_01', 'ganado_splitter_01', 'impaler6_bumf_01', 'rim_uni_10_suv_013']) {
    assert.equal(gm.ITEM().get(J(name)), J('vehiclemod_' + name), name);
  }
});

test('Tables: no tracker or marker anywhere', () => {
  const bad = new Set([...garage.TRACKER_WORDS.keys(), ...garage.TRACKER_ITEMS.keys(), 0x41c9fac3, J('null')]);
  for (const [mh, slots] of gm.MODS()) {
    for (const [s, [opts, stock]] of Object.entries(slots)) {
      assert.deepEqual(inter(gm.words(opts), bad), [], `${mh} ${s}`);
      assert.deepEqual(inter(gm.words(stock), bad), [], `${mh} ${s}`);
      const o = new Set(gm.words(opts));
      assert.ok(gm.words(stock).every((w) => o.has(w)), `${mh} ${s}`);
    }
  }
  const ITEM = gm.ITEM();
  assert.ok(!(inter(ITEM.keys(), bad).length || inter(ITEM.values(), bad).length || inter(gm.LOOSE_SLOT().keys(), bad).length));
});

test('Tables: slots', () => {
  assert.deepEqual(['bumper_f', 'bumper_r', 'spoiler', 'bonnet', 'exhaust', 'livery', 'rims', 'splitter', 'roof_attachments', 'aerials'].map(J),
    [0xe7a4b1f5, 0x8d48fd33, 0x8cb81681, 0x659da09b, 0x80116e55, 0x805d8f10, 0x5fbd8e4d, 0x473ddc0c, 0xff4fb4a6, 0xee6777a4]);
  assert.deepEqual(new Set(Object.keys(gm.LABELS())), new Set(gm.SLOTS().map(([s]) => s)));
  for (const [, lab] of gm.SLOTS()) assert.ok(!lab.includes('—'), lab);
  // the '19 Buffalo's police livery (its configuration 3) is a livery-slot part
  assert.ok(gm.slots(model_of('buffalo6')).get('livery').options.includes(0x888559ca));
});

// ---------------------------------------------------------------- Evidence (B7a -> B7b)
// B7a -> B7b, game only: the Ganado's bought body parts went into slots that were empty (the stock), each with the
// shop's row under the car; its rims were swapped. One word per slot before and after.
test('Evidence: bought parts', B7, () => {});

// ---------------------------------------------------------------- OnARealSave (A6a)
test('OnARealSave: read shape', A6A, () => {});
test('OnARealSave: refusals', A6A, () => {});
test('OnARealSave: swap a part', A6A, () => {});
test('OnARealSave: stock and a new slot', A6A, () => {});
test('OnARealSave: two cars at once', A6A, () => {});

// The A6a check needs only a save with a free garage spot (A6a's 72254fb4:0): run on a synthetic garage save and on
// each real save on this computer that has one (not a safehouse's parking, where a car is not parked for the editor).
test('OnARealSave: an added car', () => {
  for (const { slot, b, spot: FREE } of H.freeSpotSaves()) {
    const m = fl.hexid(model_of('buffalo6'));
    const cat = Object.fromEntries(garage.mod_catalogue([m]).models[m].map((x) => [x.slot, x]));
    const bf = cat.bumper_f.options[0];
    const add = { model: m, spot: FREE, mods: { bumper_f: bf, livery: '888559ca' } };
    assert.throws(() => garage.apply(b, { add: [add] }), T.code('experimental_only'), slot);
    for (const [bad, c] of [[{ ...add, record: 'none' }, 'bad_request'], [{ ...add, mods: { bumper_f: '3a402c7e' } }, 'mod_tracker'],
      [{ ...add, mods: { bumper_f: cat.bumper_r.options[0] } }, 'mod_wrong_slot']]) {
      assert.throws(() => garage.apply(b, { add: [bad], experimental: true }), T.code(c), `${slot} ${c}`);
    }
    const [plain] = garage.apply(b, { add: [{ model: m, spot: FREE }], experimental: true });
    const [out, log] = garage.apply(b, { add: [add], experimental: true });
    assert.deepEqual(log.find((x) => x.step === 'vehicle').mods, { bumper_f: bf, livery: '888559ca' }, slot);
    const c = garage.read(out).vehicles.find((x) => x.spotId === FREE);
    assert.ok(c.modEdit, slot);
    assert.equal(c.mods.slots.bumper_f.part, bf);
    assert.deepEqual(c.mods.slots.livery, { part: '888559ca', item: null, locked: false });
    assert.equal(c.mods.slots.bumper_f.item, fl.hexid(gm.ITEM().get(parseInt(bf, 16))));
    assert.equal(c.trackerKind, null);
    const p = garage.read(plain).vehicles.find((x) => x.spotId === FREE);
    const pw = new Set(p.mods.words);
    assert.deepEqual(new Set(c.mods.words.filter((w) => !pw.has(w))), new Set([bf, '888559ca']));
    const v1 = T.view(out);
    const r = v1.vehicles.find((x) => fl.hexid(x.cols[garage.V_KEY]) === c.key);
    assert.ok(!(v1.kids.get(r.guid) || []).some((k) => garage.TRACKER_ITEMS.has(k.item)), slot);
  }
});

// ---------------------------------------------------------------- Requests
test('Requests: choice', async (t) => {
  const req = garage._choice({ mods: [{ key: '6d5e8964', set: { E7A4B1F5: null, spoiler: '0x0000abcd' } }], experimental: true });
  assert.deepEqual(req.mods, [{ key: IMPALER, set: [['bumper_f', null], ['spoiler', 0xabcd]] }]);
  assert.throws(() => garage._choice({ mods: [{ key: '6d5e8964', set: { bumper_f: null } }] }), T.code('experimental_only'));
  assert.throws(() => garage._choice({ mods: [{ key: '6d5e8964', set: { bumper_f: null } }, { key: '6D5E8964', set: { bumper_r: null } }],
    experimental: true }), T.code('bad_request'));
  await t.test('copyedits counts each slot', { todo: !exists('copyedits') && 'needs copyedits' }, async () => {
    const copyedits = await import('../../lib/sg/copyedits.mjs');
    assert.equal(copyedits.count({ garage: { mods: [{ key: '6d5e8964', set: { bumper_f: null, spoiler: null } }] } }), 2);
  });
});

test('Requests: catalogue', () => {
  const out = garage.mod_catalogue(['36f2d2cf', 'nonsense', 'ffffffff']);
  assert.deepEqual(Object.keys(out.models), ['36f2d2cf']);
  assert.equal(out.models['36f2d2cf'][0].slot, 'bumper_f');
  assert.equal(out.models['36f2d2cf'][0].hash, 'e7a4b1f5');
});
