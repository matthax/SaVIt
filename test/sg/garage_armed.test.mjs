// Port of NotHGM/save-garage tests/test_garage_armed.py (GPL-3.0, with the additional terms in NOTICE): armed builds of
// called vehicles (garage.mjs ARMED BUILDS; garagearmed.mjs from tools/gen_garagearmed.py; 1.54.0, EXPERIMENTAL, NOT
// TESTED ON A PS5). The game keeps the Buzzard's gun and rocket pods as parts (buzzard_weap_lf1/rf1/lf2/rf2 in slot
// 9a9019bc), and the build a call wrote for it (its configuration 1) has none of them; the P-996 LAZER has no weapon part
// at all. Checked here: the shape of every build in the table; an add with "armed": true on a call (its record, log,
// read-back, the same add again) and its refusals; "untrack" on the armed Buzzard, which takes the military tracker out
// and keeps the weapon mounts; the catalogue's 'armed'. Armed inherits Synthetic's tests (test_garage_aircraft_call.py)
// with the Buzzard, so they run here with it too.
// Left out: test_generator_up_to_date (runs save-garage's Python generator on the game's data), the Page class and the
// inherited test_ui_text_translated (save-garage's own ui/app.js and ui/i18n).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as H from './f_garagehelp.mjs';
import * as T from './garagesynth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as g from '../../lib/sg/garage.mjs';
import * as garm from '../../lib/sg/garagearmed.mjs';
import { u32 } from '../../lib/sg/py.mjs';

const { LAZER, BANSHEE, _record_model_of } = H;
const BUZZARD = 0x2f03547b;
const PODS = [0xd0675fd2, 0xde2dfb5f, 0x0f8dde1e, 0xf988b214, 0xebcb1699];   // the Buzzard's 9a9019bc weapon-mount parts
const MILITARY_TRACKER = 0x6cfddd3e;

function words(d) {
  const b = Buffer.from(d.parts_hex, 'hex');
  const out = [];
  for (let k = 0; k + 4 <= b.length; k += 4) out.push(b.readUInt32LE(k));
  return out;
}

function record_of(out, key) {
  const recs = fl.payload(new fl.Save(out).text(g.SEC_VEH), g.SEC_VEH)[g.K_RECORDS];
  const hits = recs.filter((r) => u32(r[g.K_REC_ID]) === parseInt(key, 16));
  assert.equal(hits.length, 1);
  return g._record_raw(hits[0]);
}

// ---------------------------------------------------------------- Table

test('Table: builds', () => {
  const A = garm.ARMED();
  assert.ok(!A.has(LAZER));                                       // no weapon part in any LAZER configuration
  assert.equal(A.get(BUZZARD).configNumber, 8);
  assert.deepEqual(new Set(A.keys()), new Set(['buzzard', 'valkyrie', 'seasparrow', 'apc', 'patriot3'].map((n) => g.J(n))));
  for (const [mh, d] of A) {
    const w = words(d);
    assert.ok(g.CALLABLE().has(mh));
    assert.deepEqual([d.kind, d.model, d.spec, d.preset, d.source, d.words, d.bytes],
      ['stock', mh, g.J(g.MODELS().get(mh).name + '_base_spec'), 0, 'gamedata-armed', w.length, 42 + 4 * w.length + 12 + g.PLATE_LEN + 12]);
    assert.ok(!w.some((x) => g.OMITTED_PARTS.has(x)));           // no marker, no advanced or integrated tracker
    assert.ok(d.weapons.length && d.weapons.every((x) => w.includes(x)));
    assert.equal(new Set(w).size, w.length);
    const own = new Set(g._donor(mh, false).kind === 'stock' ? words(g._donor(mh, false))
      : g.record_words(Buffer.from(g._donor(mh, false).hex, 'hex')));
    assert.ok(!d.weapons.every((x) => own.has(x)));              // more weapon mounts than the build a plain call writes
    const [raw] = g._stock_record_raw(d, null, g.DEFAULT_FOOTER, 0x12345678);
    assert.deepEqual([g._record_model(raw), g.record_words(raw)], [mh, w]);
  }
  const buz = words(A.get(BUZZARD));
  assert.ok(buz.includes(0xd0675fd2));                           // both pod pairs, the stub wings and the ammo box
  assert.ok(buz.includes(MILITARY_TRACKER));                     // every armed Buzzard configuration lists it; untrack takes it
  assert.ok(!PODS.some((p) => words(g._donor(BUZZARD, false)).includes(p)));   // the plain call's build has no pod
});

// ---------------------------------------------------------------- Armed (Synthetic's tests, with the Buzzard)

const armed = () => new H.Synthetic(BUZZARD);

test('Armed: round trip', () => H.test_round_trip(armed()));
test('Armed: without a spot not skipped as owned', () => H.test_without_a_spot_not_skipped_as_owned(armed()));
test('Armed: refusals', () => H.test_refusals(armed()));
test('Armed: catalogue', () => H.test_catalogue(armed()));

test('Armed: armed add', () => {
  const self = armed();
  const [out, log] = g.apply(self.base, self.call(null, { armed: true }));
  const lines = log.filter((x) => x.step === 'vehicle');
  assert.equal(lines.length, 1);
  const line = lines[0];
  assert.ok(line.label.includes('called with ScooterBrothers as Banshee, armed'), line.label);
  assert.ok(line.armed && line.experimental);
  assert.equal(line.donor.source, 'gamedata-armed');
  const cs = g.read(out).vehicles.filter((c) => c.model === fl.hexid(BUZZARD));
  assert.equal(cs.length, 1);
  const car = cs[0];
  assert.deepEqual([car.slotModel, car.trackerKind], ['Banshee', 'military']);
  const raw = record_of(out, car.key);
  assert.deepEqual(g.record_words(raw), words(garm.ARMED().get(BUZZARD)));
  const v = g._view(new fl.Save(out).text(money.SEC_INV));
  const rows = v.vehicles.filter((r) => u32(r.cols[g.V_KEY]) === parseInt(car.key, 16));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].item, g.MODELS().get(BANSHEE).item);
  assert.equal(_record_model_of(out, rows[0]), BUZZARD);
  const [o2, l2] = g.apply(out, self.call(null, { armed: true }));   // the same add again changes nothing
  assert.equal(o2, out);
  assert.deepEqual(l2, []);
  // a plain call of the Buzzard still writes its old build (configuration 1, no pods)
  const [plain] = g.apply(self.base, self.call());
  const pcs = g.read(plain).vehicles.filter((c) => c.model === fl.hexid(BUZZARD));
  assert.equal(pcs.length, 1);
  assert.ok(!PODS.some((p) => g.record_words(record_of(plain, pcs[0].key)).includes(p)));
});

test('Armed: untrack keeps the weapons', () => {
  const self = armed();
  const [out] = g.apply(self.base, self.call(null, { armed: true }));
  const cs = g.read(out).vehicles.filter((c) => c.model === fl.hexid(BUZZARD));
  assert.equal(cs.length, 1);
  const car = cs[0];
  assert.ok(car.trackerEdit);
  const [out2, log] = g.apply(out, { experimental: true, untrack: [car.key] });
  assert.deepEqual(log.map((x) => x.step), ['untrack']);
  const after = g.record_words(record_of(out2, car.key));
  assert.deepEqual(after, words(garm.ARMED().get(BUZZARD)).filter((w) => w !== MILITARY_TRACKER));
  assert.ok(garm.ARMED().get(BUZZARD).weapons.every((w) => after.includes(w)));
  const cs2 = g.read(out2).vehicles.filter((c) => c.model === fl.hexid(BUZZARD));
  assert.equal(cs2.length, 1);
  assert.equal(cs2[0].trackerKind, null);
});

test('Armed: armed refusals', () => {
  const self = armed();
  const refused = (choice, code) => assert.throws(() => g.apply(self.base, choice), T.code(code), JSON.stringify(choice));
  refused(self.call(null, { armed: true, model: fl.hexid(LAZER) }), 'no_armed_build');
  refused(self.call(null, { armed: 'yes' }), 'bad_request');
  refused({ experimental: true, add: [{ model: fl.hexid(BUZZARD), spot: self.spot, armed: true }] }, 'bad_request');
  refused(self.call({ experimental: false }, { armed: true }), 'model_not_garageable');
});

test('Armed: catalogue armed', () => {
  const cat = Object.fromEntries(g.read(armed().base).catalogue.map((c) => [c.model, c]));
  assert.deepEqual(cat[fl.hexid(BUZZARD)].armed, { config: 8, weapons: garm.ARMED().get(BUZZARD).weapons.map((w) => fl.hexid(w)) });
  assert.equal(cat[fl.hexid(LAZER)].armed, null);
  assert.equal(cat[fl.hexid(BANSHEE)].armed, null);
});
