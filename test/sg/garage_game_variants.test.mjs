// Port of NotHGM/save-garage tests/test_garage_game_variants.py (GPL-3.0, with the additional terms in NOTICE): the game's
// vehicle variants added in 1.54.0 (garage.mjs GAME VARIANTS, POLICE SPEC, REMOVE TRACKER: CALLED AIRCRAFT;
// garagevariants), each kind round-tripped on a real save with read-back: a game configuration look keyed by the game's
// own preset (the Comet S2 hardtop, GitHub #137) and a widebody; a standout from the game's data (Bret's Rebel, #170,
// oversized: called with ScooterBrothers); a model that had no record, with a build of the game's configuration (the
// Jugular), Experimental only; a police look new in 1.54.0 (the Police Montagne and the unmarked Montagne); the police
// spec (#155): an add on it, and a parked car switched on and back off.
// The OnARealSave class ran on save-garage's private REAL save; its checks are generic (adds into a free standard garage
// spot, every other car as before), so here they run on each real save on this machine (read only, in memory): in a free
// standard garage spot it has, or, for an early save with none, in one of a standard garage given in memory first
// (e_garagehelp.realGarageSaves); they skip without real saves. CalledAircraftTracker.test_untrack is skipped: it needs
// the owner's PS5 LAZER test save (its particular car); test_a_car_keeps_its_own_rule reads no save and runs.
// test_police_spec_apply_order patches _apply_specs/_apply_mods/_apply_sirens through garage._patch. Left out: the Page
// class (save-garage's ui/app.js under Node) and the Generator class (runs save-garage's Python generator on its machine's
// game data): SaVIt's page is its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from './garagesynth.mjs';
import * as H from './e_garagehelp.mjs';
import { hasRealSaves } from './real.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as gd from '../../lib/sg/garagedata.mjs';
import * as gpv from '../../lib/sg/garagepolicevariants.mjs';
import * as gs from '../../lib/sg/garagestock.mjs';
import * as gvar from '../../lib/sg/garagevariants.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as standout from '../../lib/sg/standout.mjs';
import { joaat as J } from '../../lib/sg/money.mjs';
import { tkey, u32 } from '../../lib/sg/py.mjs';

const COMET7 = J('comet7'), HARDTOP = 0x25fd8a86;
const REBEL = J('rebel'), BRETS = 0xecb1223f;
const MONTAGNE = J('montagne'), STANIER = J('stanierg2'), BISON = J('bison1800');
const JUGULAR = J('jugular');
const pair = (k) => k.split(',').map(Number);
const setEq = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
const BAD_CLASSES = ['Aircraft', 'Watercraft', 'Trains', 'Trailers', 'Unclassified', 'Industrial', 'Trucks'];

function record_of(b, key) {
  const recs = fl.payload(new fl.Save(b).text(garage.SEC_VEH), garage.SEC_VEH)[garage.K_RECORDS];
  const hit = recs.filter((r) => u32(r[garage.K_REC_ID]) === parseInt(key, 16));
  return hit.length === 1 ? garage._record_raw(hit[0]) : null;
}
// raw[:16] + raw[20:]: the record less its spec word
const lessSpec = (raw) => Buffer.concat([raw.subarray(0, 16), raw.subarray(20)]);

// ---------------------------------------------------------------- TheData
test('TheData: hardtop and looks', () => {
  const r = gvar.LOOKS().get(tkey(COMET7, HARDTOP));
  assert.deepEqual([r.spec, r.item, r.saved_preset], [J('comet7_base_spec'), garage.MODELS().get(COMET7).item, HARDTOP]);
  assert.equal(gvar.CONFIG().get(tkey(COMET7, HARDTOP)), 4);
  assert.equal(standout.kind(COMET7, HARDTOP), 'look');
  assert.equal(garage._standout_build(COMET7, HARDTOP, r).preset, HARDTOP);
  assert.ok(setEq(new Set([...gvar.LOOKS().keys()].map((k) => gvar.CONFIG().get(k))), new Set([4, 18, 6])));
  for (const [k, rec] of [...gvar.LOOKS(), ...gvar.STANDOUTS()]) {
    const [mh, key] = pair(k);
    assert.ok(!(rec.parts.some((w) => garage.OMITTED_PARTS.has(w)) || rec.parts.some((w) => standout.TRACKER_PARTS.has(w))), rec.name);
    assert.deepEqual(rec.children, garage._vehicle_child_rows(mh), rec.name);
    assert.equal(rec.checksum, standout.checksum(mh, key, rec), rec.name);
  }
});

test('TheData: standouts from the game', () => {
  assert.ok(gvar.STANDOUTS().has(tkey(REBEL, BRETS)));
  assert.equal(gvar.STANDOUTS().get(tkey(REBEL, BRETS)).name, "Bret's Rebel");
  assert.ok(gvar.OVERSIZED().has(tkey(REBEL, BRETS)));
  const have = new Set([...[...standout.offered()].filter(([[mh, p]]) => standout.kind(mh, p) === 'standout').map(([[, p]]) => p),
    ...[...standout.CONFIG_LOOKS().keys()].map((k) => pair(k)[1]), ...gpv.BY_KEY().keys()]);
  for (const [k, rec] of gvar.STANDOUTS()) {
    const [mh, preset] = pair(k);
    const m = garage.MODELS().get(mh);
    assert.ok(!have.has(preset), rec.name);                      // never offered twice
    assert.equal(rec.saved_preset, preset, rec.name);             // the row keeps the standout's preset, as the game's do
    assert.ok(!BAD_CLASSES.includes(m.class), rec.name);
    assert.ok(!garage.HELD_BACK.has(mh), rec.name);
  }
  assert.equal(standout.BY_PRESET().size, standout.ALL().size);
});

test('TheData: game stock is only for models without a record', () => {
  for (const [mh, d] of gvar.GAME_STOCK()) {
    const m = garage.MODELS().get(mh);
    assert.ok(!gs.STOCK().has(mh), m.name);
    assert.ok(!gd.DONORS().has(mh), m.name);
    assert.deepEqual([d.spec, d.source], [J(m.name + '_base_spec'), 'gamedata'], m.name);
    assert.ok(!['Watercraft', 'Trains', 'Trailers', 'Unclassified', 'Industrial', 'Trucks'].includes(m.class), m.name);
    assert.ok(!['wheelchair', 'crane', 'dzy200', 'dzy80'].includes(m.name), m.name);
    const b = Buffer.from(d.parts_hex, 'hex');
    const words = [];
    for (let i = 0; i + 4 <= b.length; i += 4) words.push(b.readUInt32LE(i));
    assert.ok(!(words.some((w) => garage.OMITTED_PARTS.has(w)) || words.some((w) => standout.TRACKER_PARTS.has(w))), m.name);
  }
});

test('TheData: police spec table', () => {
  const PS = garage.POLICE_SPEC();
  assert.equal(PS.get(BISON), 0x70612be3);                // bison1800_police_spec (#155)
  assert.equal(PS.get(MONTAGNE), J('montagne_police_spec'));
  assert.deepEqual(garage.POLICE_SPEC_PS5, new Set([BISON]));
  for (const [mh, spec] of PS) {
    assert.equal(spec, J(garage.MODELS().get(mh).name + '_police_spec'));
    assert.notEqual(garage.MODELS().get(mh).gameClass, 'VC_BOAT');
  }
});

test('TheData: called tracker words', () => {
  assert.deepEqual(garage.CALLED_TRACKER_WORDS, new Map([[J('aircraft_tracker'), 'aircraft'], [J('military_tracker'), 'military']]));
});

test('TheData: police spec apply order', (t) => {
  // Switching police spec off runs before mods/sirens/plates/upgrades; switching on runs last.
  const calls = [];
  const req = {
    remove: [], replace: [], untrack: [], mods: [{ key: 1 }], sirens: [{ key: 1 }],
    specs: [{ key: 1, police: false }, { key: 2, police: true }],
    add: [], give: [], plates: [], upgrades: [], untag: [], owners: [], moves: [],
    experimental: true, autosave: false, ledger: true, tracker: false,
  };
  const rec = (name) => (b, r) => {
    calls.push([name, name === 'specs' ? (r.specs || []).map((x) => [x.key, x.police]) : null]);
    return [b, []];
  };
  t.after(() => { for (const n of ['_apply_specs', '_apply_mods', '_apply_sirens']) garage._patch(n); });
  garage._patch('_apply_specs', rec('specs'));
  garage._patch('_apply_mods', rec('mods'));
  garage._patch('_apply_sirens', rec('sirens'));
  garage._apply(Buffer.from('base'), req);
  assert.deepEqual(calls, [['specs', [[1, false]]], ['mods', null], ['sirens', null], ['specs', [[2, true]]]]);
});

// ---------------------------------------------------------------- OnARealSave
// The Python class's methods on one real save {base, spot}; r: read(base).
function onSave({ base, spot }) {
  const r = garage.read(base);
  const atSpot = (rr) => rr.vehicles.filter((v) => v.spotId === spot);
  // [the read() car at the spot, its record bytes, its inventory row, its child rows]; every other car as before
  function added(out) {
    const r2 = garage.read(out);
    const cars = atSpot(r2);
    assert.equal(cars.length, 1);
    const [car] = cars;
    const sig = (rr) => rr.vehicles.filter((v) => v.spotId !== spot).map((v) => JSON.stringify([v.key, v.model, v.spotId ?? null, v.plate, v.where])).sort();
    assert.deepEqual(sig(r2), sig(r));
    const v = garage._view(new fl.Save(out).text(money.SEC_INV));
    const rows = v.vehicles.filter((x) => BigInt.asUintN(64, x.guid) === BigInt('0x' + car.guid));
    assert.equal(rows.length, 1);
    const [row] = rows;
    return [car, record_of(out, car.key), row, (v.kids.get(row.guid) || []).map((k) => [k.item, k.slot, k.eq])];
  }
  function look(mh, key) {
    const choice = { experimental: true, add: [{ model: fl.hexid(mh), standout: fl.hexid(key), spot }] };
    assert.throws(() => garage.apply(base, { ...choice, experimental: false }), T.code('experimental_only'));
    const [out, log] = garage.apply(base, choice);
    const rec = standout.recipe(mh, key);
    const [, raw, row, kids] = added(out);
    assert.equal(row.item, garage.MODELS().get(mh).item);
    assert.equal(u32(row.cols[garage.V_PRESET]), rec.saved_preset);
    assert.equal(row.cols[garage.V_BITS], garage.PARKED_BITS);
    assert.deepEqual([raw.readUInt32LE(16), raw.readUInt32LE(20)], [rec.spec, mh]);
    assert.deepEqual(garage.record_words(raw), rec.parts);
    assert.deepEqual(kids, rec.children);
    assert.ok(log.find((e) => e.step === 'vehicle').experimental);
    const [again, againLog] = garage.apply(out, choice);           // the same again changes nothing
    assert.equal(again, out);
    assert.deepEqual(againLog, []);
    return out;
  }
  function police_variant(label, spec_name) {
    const v = gpv.VARIANTS().find((x) => x.label === label);
    const choice = { add: [{ model: fl.hexid(v.model), spot, record: 'donor', police: true, variant: fl.hexid(v.key) }] };
    assert.throws(() => garage.apply(base, choice), T.code('experimental_only'));
    const [out] = garage.apply(base, { ...choice, experimental: true });
    const [car, raw, row] = added(out);
    assert.deepEqual([raw.readUInt32LE(16), raw.readUInt32LE(20)], [J(spec_name), v.model]);
    assert.deepEqual([...garage.record_words(raw)], [...v.parts]);
    assert.deepEqual([car.policeVariant, car.policeLook], [fl.hexid(v.key), true]);
    assert.equal(row.item, garage.MODELS().get(v.model).item);
    assert.equal(car.trackerKind, null);
    return car;
  }
  return {
    comet_s2_hardtop() {
      look(COMET7, HARDTOP);
      const row = r.standouts.find((x) => x.preset === fl.hexid(HARDTOP));
      assert.deepEqual([row.look, row.game, row.config, row.oversized], [true, false, 4, false]);
    },
    widebody_look() {
      const key = [...gvar.LOOKS().keys()].map(pair).find(([m]) => m === J('dubsta'))[1];
      look(J('dubsta'), key);
    },
    brets_rebel() {
      look(REBEL, BRETS);
      const row = r.standouts.find((x) => x.preset === fl.hexid(BRETS));
      assert.deepEqual([row.look, row.game, row.oversized], [false, true, true]);
      assert.ok(row.note.includes('ScooterBrothers'));
    },
    jugular_from_the_game_data() {
      const choice = { add: [{ model: fl.hexid(JUGULAR), spot }] };
      assert.throws(() => garage.apply(base, choice), T.code('experimental_only'));
      const [out, log] = garage.apply(base, { ...choice, experimental: true });
      const [car, raw, row] = added(out);
      const d = gvar.GAME_STOCK().get(JUGULAR);
      assert.deepEqual([raw.readUInt32LE(16), raw.readUInt32LE(20)], [J('jugular_base_spec'), JUGULAR]);
      const words = garage.record_words(raw);
      const packed = Buffer.alloc(4 * words.length);
      words.forEach((w, i) => packed.writeUInt32LE(w, 4 * i));
      assert.equal(packed.toString('hex'), d.parts_hex);
      assert.equal(row.cols[garage.V_BITS], garage.PARKED_BITS);
      const entry = log.find((e) => e.step === 'vehicle');
      assert.deepEqual([entry.donor.source, entry.experimental], ['gamedata', true]);
      assert.ok(car.record);
    },
    police_montagne() {
      const car = police_variant('Police Montagne (police config 1)', 'montagne_police_spec');
      assert.ok(car.policeSpec && car.specEdit);
    },
    unmarked_montagne() {
      const car = police_variant('Unmarked Montagne (config 13)', 'montagne_base_spec');
      assert.ok(!car.policeSpec);
    },
    police_spec_add() {
      // the Bison 1800 (PS5-tested, #155) without Experimental; the Stanier G2 (an unmarked Stanier) only with it
      const [out, log] = garage.apply(base, { add: [{ model: fl.hexid(BISON), spot, record: 'donor', policeSpec: true }] });
      const [car, raw, row] = added(out);
      assert.deepEqual([raw.readUInt32LE(16), raw.readUInt32LE(20)], [0x70612be3, BISON]);
      assert.equal(row.item, garage.MODELS().get(BISON).item);          // the row keeps the model's own item
      const [b2] = garage.apply(base, { add: [{ model: fl.hexid(BISON), spot, record: 'donor' }] });
      const plain = record_of(b2, atSpot(garage.read(b2))[0].key);
      assert.ok(lessSpec(raw).equals(lessSpec(plain)));                  // nothing but the spec word differs
      assert.deepEqual([car.policeSpec, car.specEdit, car.specTested], [true, true, true]);
      const entry = log.find((e) => e.step === 'vehicle');
      assert.ok(entry.policeSpec);
      assert.ok(entry.label.includes('(police spec)'));
      assert.ok(!entry.experimental);
      const stanier = { add: [{ model: fl.hexid(STANIER), spot, record: 'donor', policeSpec: true }] };
      assert.throws(() => garage.apply(base, stanier), T.code('experimental_only'));
      const [out2] = garage.apply(base, { ...stanier, experimental: true });
      const [, raw2] = added(out2);
      assert.equal(raw2.readUInt32LE(16), J('stanierg2_police_spec'));
      assert.throws(() => garage.apply(base, { add: [{ model: fl.hexid(COMET7), spot, policeSpec: true }], experimental: true }), T.code('no_police_spec'));
      assert.throws(() => garage.apply(base, { add: [{ model: fl.hexid(BISON), spot, policeSpec: true, record: 'none' }] }), T.code('bad_request'));
    },
    police_spec_on_a_parked_car_and_back() {
      const [plain] = garage.apply(base, { add: [{ model: fl.hexid(BISON), spot, record: 'donor' }] });
      const car = atSpot(garage.read(plain))[0];
      assert.deepEqual([car.policeSpec, car.specEdit, car.specTested], [false, true, true]);
      const [on, log] = garage.apply(plain, { specs: [{ key: car.key, police: true }] });
      assert.deepEqual(log.map((e) => [e.step, e.from, e.to]), [['police_spec', 'normal spec', 'police spec']]);
      const raw0 = record_of(plain, car.key), raw1 = record_of(on, car.key);
      assert.equal(raw1.readUInt32LE(16), 0x70612be3);
      assert.ok(lessSpec(raw0).equals(lessSpec(raw1)));
      const car1 = atSpot(garage.read(on))[0];
      assert.deepEqual([car1.policeSpec, car1.specEdit, car1.plateEdit], [true, true, false]);
      const [again, againLog] = garage.apply(on, { specs: [{ key: car.key, police: true }] });
      assert.equal(again, on);
      assert.deepEqual(againLog, []);
      const [off] = garage.apply(on, { specs: [{ key: car.key, police: false }] });
      assert.ok(off.equals(plain));                                       // and back: the same bytes as before
      // a model without a police spec, and one whose police spec isn't PS5-tested without Experimental. save-garage's
      // REAL save has a car of a model without one; a save here that has none gets a '19 Comet S2 (no police spec) in
      // the spot, in memory, first.
      let other = r.vehicles.find((v) => v.key && v.specWhy === 'no_police_spec'), otherSave = base;
      if (!other) {
        [otherSave] = garage.apply(base, { add: [{ model: fl.hexid(COMET7), spot, record: 'donor' }] });
        other = atSpot(garage.read(otherSave))[0];
        assert.equal(other.specWhy, 'no_police_spec');
      }
      assert.throws(() => garage.apply(otherSave, { specs: [{ key: other.key, police: true }] }), T.code('no_police_spec'));
      const [st] = garage.apply(base, { add: [{ model: fl.hexid(STANIER), spot, record: 'donor' }] });
      const sk = atSpot(garage.read(st))[0].key;
      assert.throws(() => garage.apply(st, { specs: [{ key: sk, police: true }] }), T.code('experimental_only'));
      assert.equal(garage.apply(st, { specs: [{ key: sk, police: true }], experimental: true })[1].length, 1);
      assert.throws(() => garage.apply(base, { specs: [{ key: 'deadbeef', police: true }] }), T.code('stale_item'));
      assert.throws(() => garage.apply(base, { specs: [{ key: sk, police: 'yes' }] }), T.code('bad_request'));
    },
    police_spec_combined_with_plate_and_upgrades() {
      const [plain] = garage.apply(base, { add: [{ model: fl.hexid(BISON), spot, record: 'donor', plate: 'TST 001' }] });
      const car = atSpot(garage.read(plain))[0];
      const [on] = garage.apply(plain, {
        specs: [{ key: car.key, police: true }],
        plates: [{ key: car.key, from: car.plate, to: 'COP 911' }],
        upgrades: [{ key: car.key, add: ['turbo'] }],
        experimental: true,
      });
      const car1 = atSpot(garage.read(on))[0];
      assert.deepEqual([car1.policeSpec, car1.plate], [true, 'COP  911']);
      const [off] = garage.apply(on, {
        specs: [{ key: car.key, police: false }],
        plates: [{ key: car.key, from: 'COP  911', to: 'CIV 001' }],
      });
      const car2 = atSpot(garage.read(off))[0];
      assert.deepEqual([car2.policeSpec, car2.plate], [false, 'CIV  001']);
      assert.ok(car2.upgrades.installed.includes('turbo'));
    },
  };
}

const noReal = !hasRealSaves() && 'no real saves on this machine';
function onReals(t, name) {
  const reals = H.realGarageSaves();
  if (!reals.length) { t.skip('no real save with a standard garage to use'); return; }
  for (const { slot, base, spot } of reals) {
    try { onSave({ base, spot })[name](); } catch (e) { e.message = `${slot}: ${e.message}`; throw e; }
  }
}
for (const [name, words] of [['comet_s2_hardtop', 'comet s2 hardtop'], ['widebody_look', 'widebody look'], ['brets_rebel', "bret's rebel"],
  ['jugular_from_the_game_data', 'jugular from the game data'], ['police_montagne', 'police montagne'], ['unmarked_montagne', 'unmarked montagne'],
  ['police_spec_add', 'police spec add'], ['police_spec_on_a_parked_car_and_back', 'police spec on a parked car and back'],
  ['police_spec_combined_with_plate_and_upgrades', 'police spec combined with plate and upgrades']]) {
  test(`OnARealSave: ${words}`, { skip: noReal }, (t) => onReals(t, name));
}

// ---------------------------------------------------------------- CalledAircraftTracker
test('CalledAircraftTracker: untrack', { skip: "needs the owner's PS5 LAZER test save from save-garage's machine (not on this machine)" }, () => {});

test('CalledAircraftTracker: a car keeps its own rule', () => {
  // the aircraft and military tracker words count only on a record of a callable model: a road car's record never holds
  // one in the game's data, and isn't read for them
  assert.ok(![J('banshee'), BISON].some((mh) => garage.CALLABLE().has(mh)));
});
