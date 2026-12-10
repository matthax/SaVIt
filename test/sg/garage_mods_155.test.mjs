// Port of NotHGM/save-garage tests/test_garage_mods_155.py (GPL-3.0, with the additional terms in NOTICE): the Garage
// mod editor's 1.55.0 slots (garage MODS; EXPERIMENTAL, not tested on a PS5): the generated tables (the shop's shared
// rims by wheel family, wheel size, plate design, frame and position, the part finishes, headlight tint, exhaust
// flames, engine stages by family, transmission levels and boost; each option's item the shop's vehiclemod_<word name>
// item; factory paint, paint finish, Pay'n'Spray paint, window tint, the chassis respray and the roof colour left out);
// the new slots on an added car (a synthetic garage save and the real saves with a free garage spot); read()'s names
// and wheel types for the page (a synthetic save with a parked Comet S2). The evidence, refusals and round trip on
// save-garage's private game-written save A6a are skipped (they name its Comet S2 and '72 Tulip).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from './garagesynth.mjs';
import * as H from './c_garagehelp.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as gm from '../../lib/sg/garagemods.mjs';
import * as vehicleshare from '../../lib/sg/vehicleshare.mjs';

const J = garage.J;
const A6A = { skip: "needs save-garage's private A6a (not on this machine)" };
const hex = (x) => '0x' + (x >>> 0).toString(16);

const named = (mh, slot, name) => gm.slots(mh).get(slot).options.find((w) => gm.NAME().get(w) === name);
const optNames = (mh, slot) => new Set(gm.slots(mh).get(slot).options.map((w) => gm.NAME().get(w)));
const sorted = (a) => [...a].sort();

// OnARealSave.setUpClass: one option of each new slot for the Comet S2
function want() {
  const mh = J('comet7');
  return {
    rims: gm.slots(mh).get('rims').options.find((w) => gm.GROUP().get(w) === 'muscle'),
    wheel_rim_size: J('cmn_statmod_rim_size_increase_03'),
    plate_front_rear: named(mh, 'plate_front_rear', 'Leonida Bass'),
    plate_base: named(mh, 'plate_base', 'Twisted Plate Frame'),
    respray_ext_bumper_f: named(mh, 'respray_ext_bumper_f', '24K Brushed Gold'),
    respray_wheel_brake_caliper: named(mh, 'respray_wheel_brake_caliper', 'Purple'),
    light_tint_front: named(mh, 'light_tint_front', 'Red Tint'),
    exhaust_vfx: named(mh, 'exhaust_vfx', 'Cyan flame'),
    engine: J('sport_statmod_engine4'),
    transmission: J('cmn_statmod_transmission2'),
    boost: 0x1b6f6504,                                    // KERS
  };
}

// ---------------------------------------------------------------- Tables
test('Tables: new slots', () => {
  const labels = gm.LABELS();
  for (const s of ['wheel_rim_size', 'plate_front_rear', 'plate_base', 'plate_position', 'respray_ext_bumper_f',
    'respray_ext_bumper_r', 'respray_ext_bonnet', 'respray_ext_mirrors', 'respray_ext_trim1', 'respray_ext_roof',
    'respray_ext_spoiler_body', 'respray_ext_bedliner', 'respray_eng_exh_tips', 'respray_int_stitching',
    'respray_wheel_brake_caliper', 'light_tint_front', 'exhaust_vfx', 'engine', 'transmission', 'boost']) {
    assert.ok(Object.hasOwn(labels, s), s);
    assert.ok(gm.NEW().has(s), s);
  }
  for (const [, lab] of gm.SLOTS()) assert.ok(!lab.includes('—'), lab);
  // left out: where the colour is held isn't proven (row without a word), or the shape isn't the game's
  for (const s of ['manufacturer_paint', 'manufacturer_paint_type', 'paynspray_paint', 'manufacturer_window_tints',
    'respray_chs_frame', 'respray_ext_roof_colour', 'brakediscs', 'induction', 'tracker']) {
    assert.ok(!Object.hasOwn(labels, s), s);
  }
  assert.ok([...gm.NOT_3D()].every((s) => gm.NEW().has(s)));
  assert.ok(!gm.NOT_3D().has('plate_front_rear'));
  assert.ok([...gm.SHARED()].every((s) => vehicleshare.SHARED_SLOTS().has(s)));
});

test('Tables: items are the shops', () => {
  // the item of each new option is joaat('vehiclemod_' + the word's name), as for the parts before
  const names = [1, 2, 3].map((k) => `cmn_statmod_transmission${k}`);
  names.push('nitrous_boost_basic');
  for (let k = 0; k < 10; k++) names.push(`cmn_statmod_rim_size_increase_${String(k).padStart(2, '0')}`);
  for (const f of ['hiend', 'sport', 'street', 'muscle', 'retro', 'offroad']) for (const k of [1, 2, 3, 4]) names.push(`${f}_statmod_engine${k}`);
  for (const name of names) assert.equal(gm.ITEM().get(J(name)), J('vehiclemod_' + name), name);
  assert.equal(gm.ITEM().get(0x1b6f6504), 0xc9a48bc7);                // KERS Boost
  assert.equal(gm.NAME().get(0x1b6f6504), 'KERS Boost');
  assert.equal(gm.ITEM().get(J('rim_uni_10_suv_013')), J('vehiclemod_rim_uni_10_suv_013'));
});

test('Tables: engine by family', () => {
  const stages = [1, 2, 3, 4].map((k) => `Engine Upgrade Stage ${k}`);
  // the Coquette D10's configurations use the hiend stages: all four of the family are offered, nothing else
  const e = gm.slots(J('coquette4')).get('engine');
  assert.deepEqual(new Set(e.options), new Set([1, 2, 3, 4].map((k) => J(`hiend_statmod_engine${k}`))));
  assert.deepEqual(sorted(e.options.map((w) => gm.NAME().get(w))), stages);
  // the '70 Ganado's configurations name none (cmn only), a game-written save showed its retro stage 1
  assert.deepEqual(new Set(gm.slots(J('ganado')).get('engine').options), new Set([1, 2, 3, 4].map((k) => J(`retro_statmod_engine${k}`))));
  // the bikes' family, by their configurations
  assert.deepEqual(new Set(gm.slots(J('sanchez')).get('engine').options), new Set([0xd11fcc53, 0xdf3a6888, 0x78871b1f, 0x86e837e1]));
  // a model whose family isn't known has no engine slot ('72 Tulip: cmn only)
  assert.ok(!gm.slots(J('tulip')).has('engine'));
  // every engine word is recognised in the record, offered or not
  for (const w of [J('cmn_statmod_engine3'), J('cmn_statmod_motor1'), J('donk_statmod_engine4')]) assert.equal(gm.LOOSE_SLOT().get(w), 'engine');
});

test('Tables: rims by wheel family', () => {
  const rims = gm.slots(J('ganado')).get('rims').options;
  assert.ok(rims.length > 400);
  const types = new Set(rims.map((w) => gm.GROUP().get(w) ?? null));
  for (const t of ['muscle', 'donk', 'highend', 'lowrider', 'race', 'street', 'offroad', 'hotrod']) assert.ok(types.has(t), t);
  assert.ok(![...types].some((t) => t && t.startsWith('motorbike')));
  assert.ok(!types.has('serv911'));
  const bike = gm.slots(J('sanchez')).get('rims').options;
  assert.ok(bike.every((w) => (gm.GROUP().get(w) || '').startsWith('motorbike')));
  // "Classic Muscle Fives", a shared rim a game-written '70 Ganado wears that its own data doesn't list
  assert.ok(new Set(rims.map((w) => gm.NAME().get(w))).has('Classic Muscle Fives'));
});

test('Tables: shop slots', () => {
  const sizes = gm.slots(J('ganado')).get('wheel_rim_size').options;
  assert.deepEqual(sorted(sizes.map((w) => gm.NAME().get(w))), sorted(Array.from({ length: 27 }, (_, i) => `Sizing: ${i + 1}`)));
  const tints = optNames(J('cometretro'), 'light_tint_front');
  for (const t of ['Red Tint', 'No Tint', '50% Black Tint']) assert.ok(tints.has(t), t);
  assert.ok(optNames(J('comet7'), 'exhaust_vfx').has('Cyan flame'));
  assert.ok(optNames(J('comet7'), 'plate_front_rear').has('Leonida Bass'));
  assert.ok(optNames(J('comet7'), 'plate_base').has('Twisted Plate Frame'));
  assert.ok(optNames(J('sanchez'), 'plate_position').has('Custom Off-Road Plate Position'));
  assert.deepEqual(optNames(J('comet7'), 'transmission'), new Set([1, 2, 3].map((k) => `Transmission Upgrade Level ${k}`)));
  assert.deepEqual(optNames(J('comet7'), 'boost'), new Set(['Nitrous Boost', 'KERS Boost']));
  // no transmission or boost for what has no engine of its own to tune: aircraft, boats, bicycles
  for (const [mh, m] of garage.MODELS()) {
    if (['Aircraft', 'Watercraft', 'Trains', 'Trailers'].includes(m.class) || ['VC_CYCLE', 'VC_BOAT'].includes(m.gameClass)) {
      const sl = gm.slots(mh);
      assert.ok(!['transmission', 'boost', 'engine'].some((s) => sl.has(s)), m.name);
    }
  }
});

test('Tables: stock in options and one slot per word', () => {
  for (const mh of gm.MODS().keys()) {
    const sl = gm.slots(mh);
    const seen = new Map();
    for (const [s, d] of sl) {
      const opts = new Set(d.options);
      assert.ok(d.stock.every((w) => opts.has(w)), `${hex(mh)} ${s}`);
      for (const w of d.options) {
        assert.ok(!seen.has(w), `${hex(mh)} ${s} ${hex(w)}`);
        seen.set(w, s);
        assert.equal(gm.LOOSE_SLOT().get(w) ?? s, s, `${hex(mh)} ${s} ${hex(w)}`);
      }
    }
  }
});

// ---------------------------------------------------------------- Evidence (A6a)
// The shape the write copies: in a game-written save every new slot's word in a parked car's record has the shop's
// item for that word in a row at slotid_vmod_<model>_base_<slot> (the '72 Tulip's exhaust tips and stitching are the
// one car of the saves read whose rows name another colour than its record). Not generic: A6a's Tulip and count.
test('Evidence: word and row agree', A6A, () => {});

// ---------------------------------------------------------------- OnARealSave (A6a)
test('OnARealSave: refusals', A6A, () => {});
test('OnARealSave: round trip', A6A, () => {});

// The A6a check needs only a free garage spot (A6a's 72254fb4:0): a synthetic garage save and the real saves with one.
test('OnARealSave: an added car', () => {
  const m = fl.hexid(J('buffalo6'));
  const mh = J('buffalo6');
  const mods = { rims: fl.hexid(gm.slots(mh).get('rims').options.find((w) => gm.GROUP().get(w) === 'donk')),
    wheel_rim_size: fl.hexid(J('cmn_statmod_rim_size_increase_05')),
    respray_ext_bumper_r: fl.hexid(named(mh, 'respray_ext_bumper_r', 'Chrome')),
    transmission: fl.hexid(J('cmn_statmod_transmission1')) };
  for (const { slot, b, spot: FREE } of H.freeSpotSaves()) {
    const [out, log] = garage.apply(b, { add: [{ model: m, spot: FREE, mods }], experimental: true });
    assert.deepEqual(log.find((x) => x.step === 'vehicle').mods, mods, slot);
    const c = garage.read(out).vehicles.find((x) => x.spotId === FREE);
    assert.ok(c.modEdit, slot);
    for (const [s, w] of Object.entries(mods)) {
      assert.deepEqual(c.mods.slots[s], { part: w, item: fl.hexid(gm.ITEM().get(parseInt(w, 16))), locked: false }, `${slot} ${s}`);
    }
  }
});

// The A6a check needs only a save with a parked Comet S2 (so read() lists its mod slots): a synthetic one.
test('OnARealSave: read names for the page', () => {
  const b = H._with_parts(T._make_garage_save([{ model: 'comet7', spot: 0, key: 0x1001 }]));
  const r = garage.read(b).mods;
  assert.ok(r.newNote.includes('not tested on a PS5'));
  const comet = Object.fromEntries(r.models[fl.hexid(J('comet7'))].map((x) => [x.slot, x]));
  assert.ok(comet.engine.new && !comet.engine.model3d);
  assert.ok(comet.plate_front_rear.new && comet.plate_front_rear.model3d);
  assert.equal(comet.bumper_f.new, false);
  assert.equal(r.names[fl.hexid(J('sport_statmod_engine4'))], 'Engine Upgrade Stage 4');
  assert.equal(r.groups[fl.hexid(want().rims)], 'muscle');
  assert.ok(r.slots.every((x) => x.new === gm.NEW().has(x.slot)));
});
