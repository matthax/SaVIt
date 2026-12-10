// Port of NotHGM/save-garage tests/test_garage_standouts_155.py (GPL-3.0, with the additional terms in NOTICE): the
// standouts and looks added in 1.55.0 (garagevariants; EXPERIMENTAL, NOT TESTED ON A PS5), each round-tripped with
// read-back on a synthetic garage save and on the real saves: the Tormentor, Chrome and Azalea Street Blazers
// (standouts of blazer4); the 16 aircraft standouts, added only called with ScooterBrothers in a road car's slot (the
// call's row: the road car's ItemId, preset 0, over the recipe's record); the game's mission versions as looks of their
// base model (the rally Sugoi, the '70 Reclaimer Tow, ...), never with the version's own model hash (GitHub #85).
// The RealSave class ran on save-garage's private REAL save; its checks are generic (add to a free standard garage spot,
// every other car as before), so here they run on each real save on this machine (read only, in memory): in a free
// standard garage spot it has, or, for an early save with none, in one of a standard garage given in memory first
// (e_garagehelp.realGarageSaves); they skip without real saves. Left out: the Page class (save-garage's ui/app.js under Node and ui/i18n): Savit's page
// is its own. test_generator_is_in_step is skipped: it needs the game data and recipes on save-garage's machine (and
// runs its Python generator).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from './garagesynth.mjs';
import * as H from './e_garagehelp.mjs';
import { hasRealSaves } from './real.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as gvar from '../../lib/sg/garagevariants.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as standout from '../../lib/sg/standout.mjs';
import * as sd from '../../lib/sg/standoutdata.mjs';
import { joaat as J } from '../../lib/sg/money.mjs';
import { tkey, u32 } from '../../lib/sg/py.mjs';

const BLAZER = J('blazer4');
const BLAZERS = new Map([[0x1c34e01f, 'Tormentor Street Blazer'], [0x8bcd6c57, 'Chrome Street Blazer'], [0xc7b68315, 'Azalea Street Blazer']]);
const SHAMAL = J('shamal'), LOVE_FIST = 0xfa2f8c2f;
const SEASPARROW = J('seasparrow'), BOGSKIMMER = 0x67ad1c63;
const MALLARD = J('mallard'), BLACK_DRAGON = 0xbce463cc;
const BANSHEE = 0xc1e908d2;
const SUGOI = J('sugoi'), RALLY = 0x5b653ef6;
const RECLAIMER = J('reclaimerclassic'), TOW = 0x6e7590fc;
const CALLED_NAMES = new Set(['Love Fist Shamal', 'Cellerica Shamal', 'Lacewing Maverick', 'Black Dragon Maverick', 'Black Dragon Mallard',
  'Silver Bullet Mallard', "Kyle's Mallard", 'Blazing Mallard', 'Stolen Valor 300-H', 'Pussycat Mammatus',
  'Meteor Duster', 'Dragonfly Volatus', 'Atlantic Volatus', 'Booty Bang Nimbus', 'Bogskimmer Sea Sparrow',
  'Avalanche Supervolito']);
const TRACKERS = new Set([...garage.TRACKER_WORDS.keys(), ...garage.CALLED_TRACKER_WORDS.keys(), ...standout.TRACKER_PARTS, 0x41c9fac3]);
const pair = (k) => k.split(',').map(Number);
const setEq = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
const noTracker = (words) => !words.some((w) => TRACKERS.has(w));

const mission_key = (base, variant, n) => J(`${base}_mission_${fl.hexid(variant)}_config_${n}`);

function record_of(b, key) {
  const recs = fl.payload(new fl.Save(b).text(garage.SEC_VEH), garage.SEC_VEH)[garage.K_RECORDS];
  const hit = recs.filter((r) => u32(r[garage.K_REC_ID]) === key);
  return hit.length === 1 ? garage._record_raw(hit[0]) : null;
}

// ---------------------------------------------------------------- TheData
test('TheData: street blazers', () => {
  for (const [preset, name] of BLAZERS) {
    const r = gvar.STANDOUTS().get(tkey(BLAZER, preset));
    assert.deepEqual([r.name, r.spec, r.item, r.saved_preset], [name, J('blazer4_base_spec'), garage.MODELS().get(BLAZER).item, preset]);
    assert.equal(standout.kind(BLAZER, preset), 'game');
    assert.ok(!standout.called(BLAZER, preset));
    garage._standout_build(BLAZER, preset, r);
  }
  assert.ok(setEq(new Set([...BLAZERS.keys()].map((p) => gvar.CONFIG().get(tkey(BLAZER, p)))), new Set([21, 22, 23])));
  assert.ok(![...standout.ALL().keys()].some((k) => pair(k)[0] === 0x01ae51fc));   // the recipes' model, no vehicle data
});

test('TheData: called', () => {
  assert.ok(setEq(new Set([...gvar.CALLED().values()].map((r) => r.name)), CALLED_NAMES));
  for (const [k, r] of gvar.CALLED()) {
    const [mh, preset] = pair(k);
    const msg = r.name;
    assert.ok(garage.CALLABLE().has(mh), msg);
    assert.ok(garage.AIRCRAFT().has(mh), msg);
    const m = garage.MODELS().get(mh);
    assert.deepEqual([r.spec, r.item, r.saved_preset], [J(m.name + '_base_spec'), m.item, 0], msg);
    assert.ok(noTracker(r.parts), msg);
    assert.deepEqual(r.children, garage._vehicle_child_rows(mh), msg);
    assert.equal(r.checksum, standout.checksum(mh, preset, r), msg);
    assert.equal(standout.kind(mh, preset), 'called', msg);
    assert.ok(standout.called(mh, preset), msg);
    const c = gvar.CONFIG().get(k);
    assert.ok(c !== null && c !== undefined, msg);
    assert.ok(gvar.NOTE().get(k).includes('ScooterBrothers'), msg);
    assert.equal(garage._standout_build(mh, preset, r).preset, 0, msg);
  }
  assert.ok(![...gvar.CALLED().keys()].some((k) => gvar.STANDOUTS().has(k)));
});

test('TheData: mission', () => {
  assert.equal(gvar.MISSION().size, 19);
  const variants = new Set([0x5b653ef6, 0x0d84c659, 0x85e85c24, 0x6e7590fc, 0x74b7bc25, 0xee6d0531, 0x88790415, 0x42bd8f69,
    0xb0fa08f4, 0xdd9ae4f2]);
  assert.ok(setEq(new Set(gvar.MODEL3D().values()), variants));
  for (const [k, r] of gvar.MISSION()) {
    const [mh, key] = pair(k);
    const msg = r.name;
    const m = garage.MODELS().get(mh), v = gvar.MODEL3D().get(k);
    assert.ok(!variants.has(mh), msg);                                          // never the version's own model
    assert.ok(!(garage.MODELS().get(v) || {}).name, msg);                       // no vehicle data of its own
    assert.equal(key, mission_key(m.name, v, gvar.CONFIG().get(k)), msg);
    assert.deepEqual([r.spec, r.item, r.saved_preset], [J(m.name + '_base_spec'), m.item, 0], msg);
    assert.ok(noTracker(r.parts), msg);
    assert.equal(r.checksum, standout.checksum(mh, key, r), msg);
    assert.equal(standout.kind(mh, key), 'mission', msg);
    assert.deepEqual(standout.mission(mh, key), [v, gvar.DROPPED().get(k)], msg);
    assert.ok(!['Aircraft', 'Watercraft', 'Trains', 'Trailers', 'Unclassified', 'Industrial', 'Trucks'].includes(m.class), msg);
    garage._standout_build(mh, key, r);
  }
  assert.ok(![...gvar.MODEL3D().values()].includes(0x88093e1b));                // the GTA+ Elegy (#85)
  assert.equal([...gvar.MISSION().keys()].filter((k) => pair(k)[0] === SUGOI).length, 4);
  assert.equal([...gvar.MISSION().keys()].filter((k) => gvar.MODEL3D().get(k) === TOW).length, 5);
  assert.equal(gvar.MISSION().get(tkey(SUGOI, mission_key('sugoi', RALLY, 0))).name, 'Sugoi rally (mission version, config 0)');
  assert.equal(gvar.MISSION().get(tkey(RECLAIMER, mission_key('reclaimerclassic', TOW, 0))).name, "'70 Reclaimer Tow (config 0)");
  assert.ok([...gvar.MISSION().values()].some((r) => r.name === 'Speedy Boomazoom (mission version, config 0)'));
  assert.equal(standout.BY_PRESET().size, standout.ALL().size);
  assert.equal(standout.ALL().size, sd.RECIPES().size + standout.CONFIG_LOOKS().size + gvar.STANDOUTS().size
    + gvar.CALLED().size + gvar.MISSION().size);
});

test('TheData: generator is in step', { skip: "needs the game data and the recipes on save-garage's machine (not on this machine)" }, () => {});

// ---------------------------------------------------------------- Mixin
// ctx: {base, spot}. The Python Mixin's methods, on that save.
function mixin(ctx) {
  let oldRead = null;
  const readBase = () => (oldRead ??= garage.read(ctx.base));
  const guidHex = (g) => BigInt.asUintN(64, g).toString(16).padStart(16, '0');
  // [the read() car, its record bytes, its inventory row, its child rows]; every other car as before
  function added(out, before) {
    const r = garage.read(out);
    const nw = r.vehicles.filter((c) => !before.has(c.guid));
    assert.equal(nw.length, 1);
    const car = nw[0];
    const sig = (rr) => rr.vehicles.filter((v) => before.has(v.guid)).map((v) => JSON.stringify([v.key, v.model, v.spotId ?? null, v.plate])).sort();
    assert.deepEqual(sig(r), sig(readBase()));
    const v = garage._view(new fl.Save(out).text(money.SEC_INV));
    const rows = v.vehicles.filter((x) => guidHex(x.guid) === car.guid);
    assert.equal(rows.length, 1);
    const row = rows[0];
    return [car, record_of(out, parseInt(car.key, 16)), row, (v.kids.get(row.guid) || []).map((k) => [k.item, k.slot, k.eq])];
  }
  function add(mh, key, extra = {}) {
    const choice = { experimental: true, add: [{ model: fl.hexid(mh), standout: fl.hexid(key), spot: ctx.spot, record: 'donor', ...extra }] };
    // without Experimental: experimental_only, or model_not_garageable for an aircraft (as for any call)
    const e = T.raises(() => garage.apply(ctx.base, { ...choice, experimental: false }));
    assert.ok(e instanceof fl.FeatureError && ['experimental_only', 'model_not_garageable'].includes(e.message), String(e?.message));
    const before = new Set(readBase().vehicles.map((c) => c.guid));
    const [out, log] = garage.apply(ctx.base, choice);
    const [car, raw, row, kids] = added(out, before);
    const rec = standout.recipe(mh, key);
    assert.deepEqual([raw.readUInt32LE(16), raw.readUInt32LE(20)], [rec.spec, mh]);
    assert.deepEqual(garage.record_words(raw), rec.parts);
    assert.ok(noTracker(garage.record_words(raw)));
    assert.equal(u32(row.cols[garage.V_PRESET]), rec.saved_preset);
    assert.equal(row.cols[garage.V_BITS], garage.PARKED_BITS);
    assert.deepEqual(kids, rec.children.filter((c) => !garage.TRACKER_ITEMS.has(c[0])));
    assert.equal(car.model, fl.hexid(mh));
    assert.equal(car.trackerKind, null);
    const lines = log.filter((x) => x.step === 'vehicle');
    assert.equal(lines.length, 1);
    const [line] = lines;
    assert.ok(line.experimental);
    assert.equal(line.standout, fl.hexid(key));
    assert.ok(line.label.includes(rec.name));
    const [again, againLog] = garage.apply(out, choice);                         // the same again changes nothing
    assert.equal(again, out);
    assert.deepEqual(againLog, []);
    return [out, car, row, line];
  }

  return {
    street_blazer() {
      for (const preset of BLAZERS.keys()) {
        const [, , row] = add(BLAZER, preset);
        assert.equal(row.item, garage.MODELS().get(BLAZER).item);
        assert.equal(u32(row.cols[garage.V_PRESET]), preset);
      }
    },
    called_standout() {
      const [out, car, row, line] = add(SHAMAL, LOVE_FIST, { slotModel: fl.hexid(BANSHEE) });
      assert.equal(row.item, garage.MODELS().get(BANSHEE).item);                  // the road car's ItemId, as any call
      assert.equal(u32(row.cols[garage.V_PRESET]), 0);
      assert.deepEqual([car.modded, car.slotModel, car.label], [true, 'Banshee', garage.model_label(SHAMAL)]);
      assert.ok(line.label.includes('Love Fist Shamal (called with ScooterBrothers as Banshee)'));
      assert.deepEqual([line.slotModel, line.armed], [fl.hexid(BANSHEE), false]);
      // another called standout into that spot is a different car
      assert.throws(() => garage.apply(out, { experimental: true, add: [{ model: fl.hexid(MALLARD), standout: fl.hexid(BLACK_DRAGON),
        spot: ctx.spot, record: 'donor', slotModel: fl.hexid(BANSHEE) }] }), T.code('spot_taken'));
      // untrack finds no tracker word to take out
      const [again, log] = garage.apply(out, { untrack: [car.key] });
      assert.equal(again, out);
      assert.deepEqual(log, []);
    },
    called_refusals() {
      const refused = (code, a = {}) => {
        let p = { model: fl.hexid(SHAMAL), standout: fl.hexid(LOVE_FIST), spot: ctx.spot, record: 'donor', slotModel: fl.hexid(BANSHEE), ...a };
        p = Object.fromEntries(Object.entries(p).filter(([, v]) => v !== null));
        const e = T.raises(() => garage.apply(ctx.base, { experimental: true, add: [p] }));
        assert.ok(e instanceof fl.FeatureError, `${code}: ${e}`);
        assert.equal(e.message, code, JSON.stringify(a));
      };
      refused('standout_call_only', { slotModel: null });                         // an aircraft standout goes in only as a call
      refused('bad_slot_model', { slotModel: fl.hexid(J('bati')) });              // a bike's slot
      refused('bad_slot_model', { slotModel: fl.hexid(SHAMAL) });                 // not a road car
      refused('bad_request', { model: fl.hexid(SEASPARROW), standout: fl.hexid(BOGSKIMMER), armed: true });   // its own parts
      refused('bad_spot', { spot: null });                                        // a standout: a spot named explicitly
      refused('unknown_standout', { standout: fl.hexid(BLACK_DRAGON) });          // a Mallard's preset on the Shamal
      refused('bad_slot_model', { model: fl.hexid(BLAZER), standout: fl.hexid(0x1c34e01f) });   // a garage standout isn't called
      refused('bad_slot_model', { model: fl.hexid(SUGOI), standout: fl.hexid(mission_key('sugoi', RALLY, 0)) });
    },
    mission_looks() {
      for (const [mh, key] of [[SUGOI, mission_key('sugoi', RALLY, 0)], [RECLAIMER, mission_key('reclaimerclassic', TOW, 0)]]) {
        const [out, car, row] = add(mh, key);
        const raw = record_of(out, parseInt(car.key, 16));
        assert.equal(raw.readUInt32LE(20), mh);                                   // the base model, not the version's
        assert.ok(![...gvar.MODEL3D().values()].includes(raw.readUInt32LE(20)));
        assert.deepEqual([row.item, u32(row.cols[garage.V_PRESET])], [garage.MODELS().get(mh).item, 0]);
        assert.ok(!car.modded);
      }
    },
    read() {
      const rows = new Map(garage.read(ctx.base).standouts.map((x) => [tkey(parseInt(x.model, 16), parseInt(x.preset, 16)), x]));
      let x = rows.get(tkey(SHAMAL, LOVE_FIST));
      assert.deepEqual([x.called, x.game, x.look, x.mission, x.name], [true, false, false, null, 'Love Fist Shamal']);
      const mk = tkey(SUGOI, mission_key('sugoi', RALLY, 0));
      x = rows.get(mk);
      assert.deepEqual([x.called, x.game, x.look, x.mission, x.dropped, x.config], [false, false, false, fl.hexid(RALLY), gvar.DROPPED().get(mk), 0]);
      x = rows.get(tkey(BLAZER, 0x1c34e01f));
      assert.deepEqual([x.called, x.game, x.mission], [false, true, null]);
      assert.equal([...rows.values()].filter((y) => y.called).length, 16);
      assert.equal([...rows.values()].filter((y) => y.mission).length, 19);
    },
  };
}

// ---------------------------------------------------------------- Synthetic
const synthetic = () => mixin({ base: H.standoutBase().base, spot: H.standoutBase().spot });
test('Synthetic: street blazer', () => synthetic().street_blazer());
test('Synthetic: called standout', () => synthetic().called_standout());
test('Synthetic: called refusals', () => synthetic().called_refusals());
test('Synthetic: mission looks', () => synthetic().mission_looks());
test('Synthetic: read', () => synthetic().read());

// ---------------------------------------------------------------- RealSave
// each real save, with a free spot (no Experimental needed) in a standard garage (e_garagehelp.realGarageSaves)
const noReal = !hasRealSaves() && 'no real saves on this machine';
function onReals(t, fn) {
  const reals = H.realGarageSaves();
  if (!reals.length) { t.skip('no real save with a standard garage to use'); return; }
  for (const { slot, base, spot } of reals) {
    try { fn(mixin({ base, spot })); } catch (e) { e.message = `${slot}: ${e.message}`; throw e; }
  }
}
test('RealSave: street blazer', { skip: noReal }, (t) => onReals(t, (m) => m.street_blazer()));
test('RealSave: called standout', { skip: noReal }, (t) => onReals(t, (m) => m.called_standout()));
test('RealSave: called refusals', { skip: noReal }, (t) => onReals(t, (m) => m.called_refusals()));
test('RealSave: mission looks', { skip: noReal }, (t) => onReals(t, (m) => m.mission_looks()));
// (RealSave sets test_read = None: the read rows are the catalogue's, the same on any save)
