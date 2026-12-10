// Shared by garage_aircraft_call.test.mjs and garage_armed.test.mjs: the port of save-garage tests/
// test_garage_aircraft_call.py's _record_model_of, its Mixin and its Synthetic class (whose tests test_garage_armed.py's
// Armed inherits with the Buzzard), GPL-3.0 with the additional terms in NOTICE. Synthetic saves only.
import assert from 'node:assert/strict';
import * as T from './garagesynth.mjs';
import * as synth from './synth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as g from '../../lib/sg/garage.mjs';
import { u32 } from '../../lib/sg/py.mjs';

export const LAZER = 0xb39b0ae6, BANSHEE = 0xc1e908d2;
export const RHINO = 0x2ea68690, MAVERICK = 0x9d0450ca, AMLC2 = 0x194ee929;   // tank (a Special vehicle), helicopter, a train car

// the model hash in the record a vehicle row names (exactly one record)
export function _record_model_of(out, row) {
  const recs = fl.payload(new fl.Save(out).text(g.SEC_VEH), g.SEC_VEH)[g.K_RECORDS];
  const hits = recs.filter((r) => u32(r[g.K_REC_ID]) === u32(row.cols[g.V_KEY]));
  assert.equal(hits.length, 1);
  return g._record_model(g._record_raw(hits[0]));
}

const guidHex = (x) => (BigInt(x) & g.M64).toString(16).padStart(16, '0');

// Mixin: a call of this.model in a Banshee's slot, at this.spot, and its round trip.
export class Mixin {
  // call(extra, a): Python's call(extra=None, **a)
  call(extra = null, a = {}) {
    const pick = { model: fl.hexid(this.model), slotModel: fl.hexid(BANSHEE), spot: this.spot, ...a };
    return { experimental: true, add: [pick], ...(extra || {}) };
  }

  check_round_trip() {
    const mh = this.model;
    const before = new Set(g.read(this.base).vehicles.map((v) => v.guid));
    const [out, log] = g.apply(this.base, this.call());
    const lines = log.filter((x) => x.step === 'vehicle');
    assert.equal(lines.length, 1);
    const line = lines[0];
    assert.ok(line.label.includes('called with ScooterBrothers as Banshee'), line.label);
    assert.equal(line.slotModel, fl.hexid(BANSHEE));
    assert.ok(line.experimental);
    assert.equal(line.record, 'donor');
    const v = g._view(new fl.Save(out).text(money.SEC_INV));
    const rows = v.vehicles.filter((r) => !before.has(guidHex(r.guid)));
    assert.equal(rows.length, 1);
    const row = rows[0];
    assert.equal(row.item, g.MODELS().get(BANSHEE).item);           // the road car's ItemId on the row
    assert.equal(_record_model_of(out, row), mh);                    // the vehicle's own model in its record
    assert.equal(row.cols[g.V_BITS], g.PARKED_BITS);
    assert.equal((v.kids.get(row.guid) || []).length, g._written_child_rows(mh, false).length);   // its own build
    const cs = g.read(out).vehicles.filter((c) => !before.has(c.guid));
    assert.equal(cs.length, 1);
    const car = cs[0];
    assert.deepEqual([car.model, car.label, car.modded, car.slotModel, car.item],
      [fl.hexid(mh), g.model_label(mh), true, 'Banshee', fl.hexid(g.MODELS().get(BANSHEE).item)]);
    const [out2, log2] = g.apply(out, this.call());                  // the same add again changes nothing
    assert.equal(out2, out);
    assert.deepEqual(log2, []);
    return out;
  }
}

// Synthetic: an empty synthetic garage (a 2-spot and a 1-spot property) with a vehicles compendium, and its first free
// spot that isn't experimental.
export class Synthetic extends Mixin {
  constructor(model = LAZER) {
    super();
    this.model = model;
    const garage = new fl.Save(T._make_garage_save([]));
    const comp = new fl.Save(T.veh_save());
    this.base = synth.container([g.SEC_INV, g.SEC_VEH].map((h) => [h, garage.text(h)])
      .concat(comp.ents.map((e, i) => [e[0], comp.secs[i]])));
    this.spot = g.read(this.base).spots.find((o) => o.free && !o.experimental).id;
  }
}

// ---------------------------------------------------------------- Synthetic's tests (each takes a fresh Synthetic)

export function test_round_trip(self) {
  self.check_round_trip();
}

export function test_without_a_spot_not_skipped_as_owned(self) {
  const [out] = g.apply(self.base, self.call(null, { spot: null }));
  const [, log2] = g.apply(out, { experimental: true, add: [{ model: fl.hexid(LAZER), slotModel: fl.hexid(BANSHEE) }] });
  assert.equal(log2.filter((x) => x.step === 'vehicle').length, 1);   // a second one goes in
}

export function test_refusals(self) {
  const refused = (choice, code) => assert.throws(() => g.apply(self.base, choice), T.code(code), JSON.stringify(choice));
  refused(self.call({ experimental: false }), 'model_not_garageable');            // an aircraft, as before
  assert.throws(() => g._choice(self.call({ experimental: false }, { model: fl.hexid(g.J('rhino')) })),
    (e) => e instanceof fl.FeatureError && /experimental_only/.test(e.message));
  refused(self.call(null, { record: 'none' }), 'bad_request');
  refused(self.call(null, { slotModel: 'zzzz' }), 'bad_slot_model');
  refused(self.call(null, { slotModel: fl.hexid(LAZER) }), 'bad_slot_model');                 // not a road car
  refused(self.call(null, { slotModel: fl.hexid(g.J('bati')) }), 'bad_slot_model');           // a bike
  refused(self.call(null, { slotModel: 'deadbeef' }), 'bad_slot_model');                      // no such model
  refused(self.call(null, { model: fl.hexid(g.J('comet7')) }), 'bad_slot_model');             // not an aircraft
  refused(self.call(null, { model: fl.hexid(AMLC2) }), 'bad_slot_model');                     // a train car, not callable
  refused(self.call(null, { model: fl.hexid(0xfe6d9e0b) }), 'bad_slot_model');                // an edition model
  const no_rec = [...g.AIRCRAFT()].find((mh) => g._donor(mh, false) === null);
  refused(self.call(null, { model: fl.hexid(no_rec) }), 'no_donor');
  // 1.54.0: the APC has a build of the game's configuration (GAME VARIANTS), so it is callable now
  assert.equal(g._donor(g.J('apc'), false).source, 'gamedata');
}

export function test_catalogue(self) {
  const r = g.read(self.base);
  const cat = Object.fromEntries(r.catalogue.map((c) => [c.model, c]));
  const M = g.MODELS(), AIR = g.AIRCRAFT(), CALL = g.CALLABLE();
  assert.equal(r.slotDefault, fl.hexid(BANSHEE));
  assert.ok(cat[fl.hexid(LAZER)].callable && cat[fl.hexid(BANSHEE)].slotCar);
  assert.ok(!(cat[fl.hexid(BANSHEE)].callable || cat[fl.hexid(LAZER)].slotCar));
  assert.ok([...AIR].every((mh) => cat[fl.hexid(mh)].callable === (g._donor(mh, false) !== null)));
  // 1.53.1: aircraft and the Military class with a record (tested on a PS5); not trains, boats, trailers or the
  // rest, which stay out until tested (a called wheelchair crashed a player's game)
  const callable_ = new Set(r.catalogue.filter((c) => c.callable).map((c) => parseInt(c.model, 16)));
  assert.ok([...AIR].every((mh) => CALL.has(mh)) && [...callable_].every((mh) => CALL.has(mh)));
  assert.deepEqual(callable_, new Set([...M].filter(([mh, m]) => !g.HELD_BACK.has(mh) && !g.EDITIONS().has(mh)
    && (AIR.has(mh) || (m.tag === 'garage_unseen' && m.class === 'Military')) && g._donor(mh, false) !== null).map(([mh]) => mh)));
  for (const mh of [RHINO, MAVERICK, g.J('valkyrie'), g.J('buzzard'), g.J('cargobob'), g.J('patriot3')]) {
    assert.ok(cat[fl.hexid(mh)].callable, M.get(mh).label);
  }
  assert.ok(![AMLC2, 0xfe6d9e0b, BANSHEE].some((mh) => cat[fl.hexid(mh)].callable));
  assert.ok(cat[fl.hexid(g.J('apc'))].callable && cat[fl.hexid(g.J('apc'))].gameBuild);   // 1.54.0
  assert.ok(!r.catalogue.some((c) => c.callable && (c.class === 'Trains' || (c.tag !== 'garage_unseen' && !AIR.has(parseInt(c.model, 16))))));
  assert.ok(!cat[fl.hexid(g.J('firetruk2'))].callable);                                   // untested classes stay out
  assert.ok([...callable_].every((mh) => ['Aircraft', 'Military'].includes(M.get(mh).class)));
  assert.ok(![...g.SLOT_CARS()].some((mh) => M.get(mh).class === 'Bikes'));
}
