// Port of NotHGM/save-garage tests/test_partswap_155.py (GPL-3.0, with the additional terms in NOTICE): the Mod shop's
// Parts from other cars (garage PARTS FROM OTHER CARS, 1.55.0; EXPERIMENTAL, not tested on a PS5): the generated
// mount tables (garagepartswap: one slot per word, rims on the wheel bone, every model with slots has a skeleton); the
// grades (fits, may not show, unsupported, own); the catalogue the page reads; and that game-written saves read as
// before (no slot of theirs holds another model's part: on the real saves on this computer). The refusals and round
// trips on a copy of save-garage's private game-written save A6a are skipped (they edit its Comet S2). Left out:
// test_generated_file_is_current (runs save-garage's tools/gen_garagepartswap.py), ThreeD (save-garage's
// ui/garage3d.js) and ThePage (save-garage's ui/app.js and ui/viewer3d.js): Savit's page is its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { realSaves, hasRealSaves } from './real.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as gm from '../../lib/sg/garagemods.mjs';
import * as gps from '../../lib/sg/garagepartswap.mjs';

const J = garage.J;
const A6A = { skip: "needs save-garage's private A6a (not on this machine)" };
const hex = (x) => '0x' + (x >>> 0).toString(16);
const isFeatureError = (e) => e instanceof fl.FeatureError;
const subset = (a, b) => [...a].every((x) => b.has(x));

const parts = (model, donor) => garage.partswap_catalogue(fl.hexid(J(model)), fl.hexid(J(donor))).parts;

// ---------------------------------------------------------------- Tables
test('Tables: slots', () => {
  const SLOTS = gps.SLOTS();
  for (const s of ['bumper_f', 'rims', 'livery']) assert.ok(SLOTS.includes(s), s);
  for (const s of SLOTS) {
    assert.ok(Object.hasOwn(gm.LABELS(), s), s);
    assert.ok(!gm.SHARED().has(s), s);
    assert.ok(!gm.NOT_3D().has(s), s);
  }
  assert.ok(!SLOTS.includes('plate_position'));
  assert.ok(!SLOTS.includes('engine'));
});

test('Tables: one slot per word and no tracker', () => {
  const [slot_of, donor] = garage._swap_index();
  assert.ok(slot_of.size > 5000);
  const seen = new Map();
  const SLOTS = gps.SLOT_SET();
  for (const mh of gm.MODS().keys()) {
    for (const [s, d] of gm.slots(mh)) {
      if (!SLOTS.has(s)) continue;
      for (const w of d.options) {
        if (slot_of.has(w)) {
          if (!seen.has(w)) seen.set(w, s);
          assert.equal(seen.get(w), s, hex(w));
          assert.equal(slot_of.get(w), s);
        }
      }
    }
  }
  for (const w of [...garage.PARTSWAP_NEVER, J('null'), 0]) assert.ok(!slot_of.has(w), hex(w));
  assert.ok(![...slot_of.keys()].some((w) => gm.LOOSE_SLOT().has(w)));          // the shop's shared parts are MODS'
  assert.ok([...gps.MOUNT().keys()].every((w) => slot_of.has(w)));
  assert.ok([...donor.values()].every((mh) => gm.MODS().has(mh)));
});

test('Tables: mounts', () => {
  const wheel = J('wheel_lf');
  for (const [w, s] of garage._swap_slot_of()) {
    if (s === 'rims') assert.deepEqual(gps.MOUNT().get(w), new Set([wheel]), hex(w));   // rims go on the wheels
  }
  assert.ok(!gps.BONES.includes(0));
  assert.deepEqual(new Set(gps.SKELETON().keys()), new Set(gm.MODS().keys()));
  assert.ok(gps.known(J('comet7')).has(wheel));
  assert.ok(gps.known(J('comet7')).has(J('bumper_f')));
  assert.deepEqual(gps.known(0x12345678), new Set());
});

// ---------------------------------------------------------------- Grades
test('Grades: grades', () => {
  const comet = J('comet7');
  const g = Object.fromEntries(parts('comet7', 'ganado').map((x) => [x.part, x]));
  assert.deepEqual(garage.partswap_grade(comet, J('ganado_bumf_01')), ['fits', null]);
  assert.equal(g[fl.hexid(J('ganado_bumf_01'))].grade, 'fits');
  const own = gm.slots(comet).get('bumper_f').options[0];
  assert.deepEqual(garage.partswap_grade(comet, own), ['own', null]);
  assert.ok(!Object.hasOwn(g, fl.hexid(own)));                                   // the car's own parts are MODS'
  assert.deepEqual(garage.partswap_grade(comet, 0x12345678), ['unsupported', 'not_a_part']);
  assert.deepEqual(garage.partswap_grade(comet, J('advanced_tracker')), ['unsupported', 'not_a_part']);
  // every grade the page shows comes with its reason; a slot the Comet hasn't got is unsupported
  const kinds = new Set(Object.values(g).map((x) => `${x.grade},${x.why}`));
  assert.ok(subset(['fits,null', 'mayNotShow,mount_unknown', 'unsupported,no_slot'], kinds), [...kinds].join(' '));
  for (const x of Object.values(g)) {
    if (x.grade === 'unsupported') assert.ok(!gm.slots(comet).has(x.slot), x.slot);
    else assert.ok(gm.slots(comet).has(x.slot), x.slot);
  }
  // a livery made only of stickers has no known mount
  const liv = Object.values(g).filter((x) => x.slot === 'livery');
  assert.ok(liv.length && liv.every((x) => x.grade === 'mayNotShow'));
});

test('Grades: mount missing', () => {
  const models = [...gm.MODS().keys()].sort((a, b) => a - b).slice(0, 60);
  const words = [...garage._swap_slot_of().keys()].slice(0, 3000);
  const hits = [];
  for (const mh of models) {
    for (const w of words) {
      const [grade, why] = garage.partswap_grade(mh, w);
      if (grade === 'mayNotShow' && why === 'mount_missing') hits.push([mh, w]);
    }
  }
  assert.ok(hits.length);
  const [mh, w] = hits[0];
  assert.ok(!subset(gps.MOUNT().get(w), gps.known(mh)));
});

test('Grades: catalogue', () => {
  const c = garage.partswap_catalogue(fl.hexid(J('comet7')));
  assert.deepEqual([c.experimental, c.tested], [true, false]);
  assert.ok(c.note.includes('not tested on a PS5'));
  assert.ok(c.note.toLowerCase().includes('backup'));
  assert.ok(c.slots.every((x) => gps.SLOTS().includes(x.slot)));
  const d = Object.fromEntries(c.donors.map((x) => [x.model, x]));
  assert.ok(!Object.hasOwn(d, fl.hexid(J('comet7'))));
  assert.ok(d[fl.hexid(J('ganado'))].parts > d[fl.hexid(J('ganado'))].fits - 1);
  assert.throws(() => garage.partswap_catalogue('zz'), isFeatureError);
  assert.throws(() => garage.partswap_catalogue(fl.hexid(J('comet7')), fl.hexid(J('comet7'))), isFeatureError);
});

// ---------------------------------------------------------------- OnARealSave (A6a)
test('OnARealSave: refusals', A6A, () => {});
test('OnARealSave: round trip', A6A, () => {});
// a mod and a part from another car on the same car: one plan, one write
test('OnARealSave: with mods in one edit', A6A, () => {});
test('OnARealSave: an own part is a mod', A6A, () => {});

// ---------------------------------------------------------------- GameSavesReadAsBefore
// Game-written saves hold no part of another model in a slot: reading a slot with the other models' parts too
// (_slot_words) changes nothing in them (save-garage checked it over its 34 decrypted saves, 330 cars; here: the real
// saves on this computer, so the count of slots read is theirs).
test('GameSavesReadAsBefore: no other parts', { skip: !hasRealSaves() && 'no real saves on this computer' }, (t) => {
  let n = 0;
  for (const { slot, jsav } of realSaves()) {
    const r = garage.read(jsav);
    for (const c of r.vehicles || []) {
      for (const [s, x] of Object.entries(c.mods?.slots || {})) {
        assert.ok(!Object.hasOwn(x, 'other'), `${slot} ${c.key} ${s}`);
        n += 1;
      }
    }
  }
  if (!n) t.skip('no parked car with mod slots in the real saves');
});
