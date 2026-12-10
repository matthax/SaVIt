// Port of NotHGM/save-garage tests/test_garage_police_alias_cr5013.py (GPL-3.0, with the additional terms in NOTICE):
// two Garage reports against 1.48.0 (garage.mjs POLICE LOOK and HELD BACK; 1.49.0). 1. "Police '19 Buffalo": the page's
// police rows add {model, spot, record: 'donor', police: true}, exactly the add the owner's 1.45.0 PS5 test made (with
// "experimental": true then, which changes nothing written); picked as the replacement for a parked car, 1.48.0 dropped
// the look: a replacement takes "police" now and writes what the add writes, and takes the add's model_not_garageable
// check too. 2. The CR5013 crashed the game when called: it is held back (model_held_back), not offered even with
// experimental, and a car of it already in a save is flagged so the page can say to remove it.
// The whole-save checks run on a real save on this computer (in memory) in place of the owner's game-written A6a: given
// the garage of A6a's free spot (72254fb4:0) and, for the replacements, the Shore Court Garage with a Chavos XS added in
// its spot 82398b06:0 (A6a's parked Chavos XS). Left out: the page's replace pick and Add handler (PageSendsTheLook:
// save-garage's own ui/app.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from './garagesynth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import { u32 } from '../../lib/sg/py.mjs';
import { game, NO_GAME, sorted } from './d_garagehelp.mjs';

const hex8 = T.hex8;
const TEMPESTA = 0x1044926f, BUFFALO6 = 0x36f2d2cf, CRANE = 0x5e2e6cb6;
// the police look goes under each model's NORMAL spec (POLICE LOOK)
const POLICE_SPEC = new Map([[TEMPESTA, garage.J('tempesta_base_spec')], [BUFFALO6, garage.J('buffalo6_base_spec')]]);
const PARKED_SPOT = '82398b06:0';

// The one vehicle row an edit added (or put in a freed spot), its child rows and its record's bytes.
function new_car(before, after) {
  const [v0, v1] = [before, after].map((b) => garage._view(new fl.Save(b).text(money.SEC_INV)));
  const old = new Set(v0.vehicles.map((r) => `${r.guid},${r.item}`));
  const rows = v1.vehicles.filter((r) => !old.has(`${r.guid},${r.item}`));
  assert.equal(rows.length, 1, String(rows.length));
  const r = rows[0];
  const recs = T.recs(after);
  const raw = recs.filter((x) => u32(x[garage.K_REC_ID]) === u32(r.cols[garage.V_KEY])).map((x) => garage._record_raw(x))[0];
  const kids = sorted((v1.kids.get(r.guid) || []).map((k) => [k.item, k.slot, k.eq]));
  return [r, kids, raw];
}

const G = game();
const noGame = { skip: !G && NO_GAME };
// A6a's parked Chavos XS: {b, key} (the base with its garage given and the car added in PARKED_SPOT), or null
let parkedCache;
function parked() {
  if (parkedCache !== undefined) return parkedCache;
  parkedCache = null;
  if (!G) return null;
  const [b] = garage.apply(G.b, { add: [{ model: hex8(garage.J('chavosxs')), spot: PARKED_SPOT, record: 'donor' }],
    properties: { give: ['82398b06'] } });
  const c = garage.read(b).vehicles.find((x) => x.spotId === PARKED_SPOT);
  parkedCache = { b, key: c.key };
  return parkedCache;
}

// ---------------------------------------------------------------- PoliceRowIsTheTestedAdd
// What the "Police Tempesta" and "Police '19 Buffalo" rows send is what the PS5 test wrote.
test('PoliceRowIsTheTestedAdd: the row writes what the experimental add wrote', noGame, () => {
  const base = G.b, spot = G.free;
  for (const mh of [TEMPESTA, BUFFALO6]) {
    const row = { add: [{ model: hex8(mh), spot, record: 'donor', police: true }] };
    const old = { add: [{ model: hex8(mh), spot, police: true }], experimental: true };
    const [a, la] = garage.apply(base, row);
    const [b] = garage.apply(base, old);
    assert.ok(a.equals(b), hex8(mh));
    const [r, kids, raw] = new_car(base, a);
    assert.equal(r.item, garage.MODELS().get(mh).item);
    assert.equal(r.cols[garage.V_BITS], garage.PARKED_BITS);
    assert.equal(garage._record_model(raw), mh);
    const build = garage._police_build(mh);
    assert.equal(build.spec, POLICE_SPEC.get(mh));
    assert.equal(raw.length, build.bytes);
    assert.ok(raw.includes(Buffer.from(build.parts_hex, 'hex')));          // the patrol car's parts, as built
    assert.equal(kids.length, garage._written_child_rows(mh, true).length);
    assert.ok(la.filter((e) => e.step === 'vehicle').every((e) => e.police));
  }
});

test('PoliceRowIsTheTestedAdd: the row rebuilds the ps5 tested saves byte for byte',
  { skip: "needs save-garage's private 1.45.0 PS5 test build (PS5TEST step2-4.jsav, not on this machine)" }, () => {});

// ---------------------------------------------------------------- PoliceReplacement
// A police row picked as the replacement for a parked car keeps the look (1.48.0 wrote the plain car).
test('PoliceReplacement: replace writes what remove then add writes', noGame, () => {
  const { b: base, key: PARKED } = parked();
  for (const mh of [TEMPESTA, BUFFALO6]) {
    const [rep, log] = garage.apply(base, { replace: [{ key: PARKED, model: hex8(mh), police: true }] });
    const [gone] = garage.apply(base, { remove: [PARKED] });
    const [add] = garage.apply(gone, { add: [{ model: hex8(mh), spot: PARKED_SPOT, record: 'donor', police: true }] });
    assert.ok(rep.equals(add), hex8(mh));
    assert.ok(log.some((e) => e.step === 'vehicle' && e.police));
    const [, , raw] = new_car(base, rep);
    assert.ok(raw.includes(Buffer.from(garage._police_build(mh).parts_hex, 'hex')));
  }
});

test('PoliceReplacement: a plain replacement stays plain', noGame, () => {
  const { b: base, key: PARKED } = parked();
  const [rep, log] = garage.apply(base, { replace: [{ key: PARKED, model: hex8(BUFFALO6) }] });
  const [, , raw] = new_car(base, rep);
  assert.ok(!raw.includes(Buffer.from(garage._police_build(BUFFALO6).parts_hex, 'hex')));
  assert.ok(!log.some((e) => e.step === 'vehicle' && e.police));
});

test('PoliceReplacement: refusals', noGame, () => {
  const { b: base, key: PARKED } = parked();
  for (const [x, code] of [[{ model: hex8(garage.J('chavosxs')), police: true }, 'no_police_build'],
    [{ model: hex8(BUFFALO6), police: true, record: 'none' }, 'bad_request'],
    [{ model: hex8(BUFFALO6), police: 1 }, 'bad_request'],
    // a replacement takes the add's check: an ungaragerable model only with experimental
    [{ model: hex8(garage.J('bulldozer')) }, 'model_not_garageable']]) {
    assert.throws(() => garage.apply(base, { replace: [{ ...x, key: PARKED }] }), T.code(code), JSON.stringify(x));
  }
  const [out] = garage.apply(base, { replace: [{ key: PARKED, model: hex8(garage.J('bulldozer')) }], experimental: true });
  assert.ok(!out.equals(base));
});

// ---------------------------------------------------------------- CR5013HeldBack
const PARKED = '958e300a';      // A6a's parked Chavos XS: no car of the synthetic save
const synthBase = () => T._make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001 }]);

test('CR5013HeldBack: what the data says', () => {
  const m = garage.MODELS().get(CRANE);
  assert.deepEqual([m.name, m.label, m.class, m.tag], ['crane', 'CR5013', 'Industrial', 'garage_unseen']);
  const d = garage._donor(CRANE, false);
  assert.deepEqual([d.source, u32(d.spec), d.words], ['native', garage.J('crane_base_spec'), 55]);
  assert.deepEqual(garage._vehicle_child_rows(CRANE), []);
  assert.ok(!garage.SPECIAL_VEHICLES.includes(CRANE));
});

test('CR5013HeldBack: refused even with experimental', () => {
  const base = synthBase();
  for (const exp of [false, true]) {
    for (const choice of [{ add: [{ model: '5e2e6cb6' }] }, { add: [{ model: '5e2e6cb6', record: 'donor' }] },
      { replace: [{ key: PARKED, model: '5e2e6cb6' }] }]) {
      assert.throws(() => garage.apply(base, { ...choice, experimental: exp }), T.code('model_held_back'), JSON.stringify(choice));
    }
  }
});

test('CR5013HeldBack: not offered', () => {
  const base = synthBase();
  const r = garage.read(base);
  assert.ok(!r.catalogue.some((c) => c.model === '5e2e6cb6'));
  assert.ok(!garage.fill_plan(base, null, true).add.some((a) => a.model === '5e2e6cb6' && Object.keys(a).length === 1));
  assert.ok(r.catalogue.some((c) => c.model === hex8(garage.J('bulldozer'))));   // still there with Experimental
});

test('CR5013HeldBack: a car already added is flagged and removable', noGame, () => {
  const held = new Map(garage.HELD_BACK);
  garage.HELD_BACK.clear();                       // as 1.48.0 added it
  let b;
  try {
    [b] = garage.apply(G.b, { add: [{ model: '5e2e6cb6', spot: G.free }], experimental: true });
  } finally {
    for (const [k, v] of held) garage.HELD_BACK.set(k, v);
  }
  const cars = garage.read(b).vehicles;
  const crane = cars.find((v) => v.model === '5e2e6cb6');
  assert.equal(crane.heldBack, garage.HELD_BACK.get(CRANE));
  assert.ok(cars.every((v) => v === crane || v.heldBack === null));
  const [out] = garage.apply(b, { remove: [crane.spotId] });
  assert.ok(!garage.read(out).vehicles.some((v) => v.model === '5e2e6cb6'));
});
