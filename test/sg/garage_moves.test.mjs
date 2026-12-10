// Port of NotHGM/save-garage tests/test_garage_moves.py (GPL-3.0, with the additional terms in NOTICE): moving and
// swapping parked cars between the spots of their own garage (garage MOVING CARS: _plan_moves / _write_moves; pull
// request #171 by huoadf). A move names the car (record id or row GUID) and the spot it goes to; a car standing there
// takes the moved car's old spot. Only the vehicle row's SlotIds and ParkingSpots change; experimental only. A move to
// another garage is refused (other_garage): on a PS5 a car swapped from Persistence Road Garage into Atlantic Court
// Garage wasn't there, although the writer puts it there in the game's own shape (CrossGarageWriter). Skipped:
// RealSave and ReportedSwap (save-garage's private SARC0005 and third-party saves: they name their cars and spots).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as synth from './synth.mjs';
import * as T from './garagesynth.mjs';
import * as H from './c_garagehelp.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as g from '../../lib/sg/garage.mjs';
import * as money from '../../lib/sg/money.mjs';
import { u32 } from '../../lib/sg/py.mjs';

const EXP = { experimental: true };
const { PREFIX, _make_garage_save } = T;
const _with_parts = H._with_parts;
const SARC5 = { skip: "needs save-garage's private decrypted SARC0005 (not on this machine)" };
const VICOS = { skip: "needs save-garage's third-party test save 'test vicos' (not on this machine)" };

// The save with Lucia's parsed inventory changed by fn(inv), the rest as it was.
function _patch_inv(b, fn) {
  const s = new fl.Save(b);
  const p = structuredClone(fl.payload(s.text(g.SEC_INV), g.SEC_INV));
  fn(p[g.K_INVS][0]);
  s.set_text(g.SEC_INV, synth.code_section(g.SEC_INV, p));
  return s.build();
}

// A main-list container under the root and one wardrobe (list 4) row under it: a parent index after the garages', so a
// garage left empty shifts it.
function _add_wardrobe_row(inv) {
  const main = inv[money.K_MAIN], ward = inv[money.K_SUBLISTS[2]];
  const n = main[g.G].$data.length;
  const cont = PREFIX | 900n, row = PREFIX | 901n;
  for (const [key, val] of [[g.G, cont], [g.P, 0], [g.I, g.J('wardrobe_storage_test')], [g.S, g.J('slotid_storage')], [g.Q, 1]]) main[key].$data.push(val);
  main[g.F].push(false);
  inv[money.K_PARENTS].$data.push(cont);
  const pi = inv[money.K_PARENTS].$data.length - 1;
  for (const [key, val] of [[g.G, row], [g.P, pi], [g.I, g.J('outfit_test')], [g.S, g.J('slotid_outfit_test')], [g.Q, 1]]) ward[key].$data.push(val);
  ward[g.F].push(false);
  inv[money.K_ITEMS].$data.push((n << 4) | 1, ((ward[g.G].$data.length - 1) << 4) | 4);
}

function _set_bits(key, bits) {
  return (inv) => {
    const veh = inv[g.K_VEH];
    const i = veh[g.V_KEY].$data.findIndex((x) => u32(x) === key);
    veh[g.V_BITS].$data[i] = bits;
  };
}

const car = (info, key) => info.vehicles.find((v) => v.key === key);

// [{record id: {column: [old, new]}} of every vehicle row whose columns differ, the Set of changed sections]
function changed_cols(b0, b1) {
  const a = synth.sections(b0), b = synth.sections(b1);
  const v0 = g._view(a[money.SEC_INV]), v1 = g._view(b[money.SEC_INV]);
  const out = {};
  v0.vehicles.forEach((r0, i) => {
    const r1 = v1.vehicles[i];
    if (r1 === undefined) return;
    const d = {};
    for (const k of Object.keys(r0.cols)) if (r0.cols[k] !== r1.cols[k]) d[k] = [r0.cols[k], r1.cols[k]];
    if (Object.keys(d).length) out[T.hex8(r0.cols[g.V_KEY])] = d;
  });
  return [out, new Set(Object.keys(a).filter((h) => a[h] !== b[h]).map(Number))];
}
const colSets = (cols) => Object.fromEntries(Object.entries(cols).map(([k, d]) => [k, new Set(Object.keys(d))]));

// apply() with nothing to change gives the same Buffer and an empty log
function assertNoChange(b, choice) {
  const [o, l] = g.apply(b, choice);
  assert.equal(o, b);
  assert.deepEqual(l, []);
}

// ---------------------------------------------------------------- Moves
// A 2-spot garage (spots 0 and 1) and a 1-spot garage (spot 2 of the helper).
function setUp() {
  const self = {};
  self.base = _with_parts(_make_garage_save([
    { model: 'chavosxs', spot: 0, key: 0x1001 },
    { model: 'comet7', spot: 2, key: 0x1003 }]));
  self.full = _with_parts(_make_garage_save([             // both spots of the 2-spot garage taken
    { model: 'chavosxs', spot: 0, key: 0x1001 },
    { model: 'tulip', spot: 1, key: 0x1002 },
    { model: 'comet7', spot: 2, key: 0x1003 }]));
  self.info = g.read(self.base);
  self.a = car(self.info, '00001001'); self.c = car(self.info, '00001003');
  self.g2 = self.a.property; self.g1 = self.c.property;
  self.refused = (choice, code, base = null) => assert.throws(() => g.apply(base === null ? self.base : base, choice), T.code(code));
  return self;
}

test('Moves: read offers cars of garages with another spot', () => {
  const self = setUp();
  assert.deepEqual([self.a.moveEdit, self.a.moveWhy], [true, null]);
  assert.deepEqual([self.c.moveEdit, self.c.moveWhy], [false, 'one_spot']);   // nowhere to go in its garage
});

test('Moves: move into a free spot of its garage', () => {
  const self = setUp();
  const [out, log] = g.apply(self.base, { ...EXP, moves: [{ key: '00001001', to: self.g2 + ':1' }] });
  assert.deepEqual(log.map((x) => [x.step, x.from, x.to, x.experimental, x.tested]), [['move', self.g2 + ':0', self.g2 + ':1', true, false]]);
  const moved = car(g.read(out), '00001001');
  assert.deepEqual([moved.spotId, moved.property, moved.guid, moved.plate], [self.g2 + ':1', self.g2, self.a.guid, self.a.plate]);
  const [cols, secs] = changed_cols(self.base, out);
  assert.deepEqual(secs, new Set([money.SEC_INV]));           // nothing else in the save changes
  assert.deepEqual(new Set(Object.keys(cols)), new Set(['00001001']));
  assert.deepEqual(new Set(Object.keys(cols['00001001'])), new Set([g.S, g.V_PARK]));   // same garage: same Parent and Properties
});

test('Moves: swap with the car in that spot', () => {
  const self = setUp();
  const [out, log] = g.apply(self.full, { ...EXP, moves: [{ key: '00001001', to: self.g2 + ':1' }] });
  assert.equal(log.length, 2);
  const info = g.read(out);
  assert.deepEqual([car(info, '00001001').spotId, car(info, '00001002').spotId], [self.g2 + ':1', self.g2 + ':0']);
  const [cols, secs] = changed_cols(self.full, out);
  assert.deepEqual(secs, new Set([money.SEC_INV]));
  assert.deepEqual(colSets(cols), { '00001001': new Set([g.S, g.V_PARK]), '00001002': new Set([g.S, g.V_PARK]) });
});

test('Moves: same moves again change nothing', () => {
  const self = setUp();
  for (const [base, moves] of [[self.full, [{ key: '00001001', to: self.g2 + ':1' }]],          // a swap
    [self.base, [{ key: '00001001', to: self.g2 + ':1' }]],                                     // a move
    [self.full, [{ key: '00001001', to: self.g2 + ':1' },                                       // a swap and back
      { key: '00001002', to: self.g2 + ':1' }]]]) {
    const [out] = g.apply(base, { ...EXP, moves });
    assertNoChange(out, { ...EXP, moves });
  }
  assertNoChange(self.base, { ...EXP, moves: [{ key: '00001001', to: self.g2 + ':0' }] });
});

test('Moves: by guid', () => {
  const self = setUp();
  const [out] = g.apply(self.base, { ...EXP, moves: [{ key: 'guid:' + self.a.guid, to: self.g2 + ':1' }] });
  assert.equal(car(g.read(out), '00001001').spotId, self.g2 + ':1');
});

test('Moves: another garage is refused', () => {
  const self = setUp();
  self.refused({ ...EXP, moves: [{ key: '00001001', to: self.g1 + ':0' }] }, 'other_garage');            // a swap
  self.refused({ ...EXP, moves: [{ key: '00001001', to: self.g1 + ':0' }] }, 'other_garage', self.full);
  self.refused({ ...EXP, moves: [{ key: '00001003', to: self.g2 + ':1' }] }, 'read_only');               // one_spot
  const [out] = g.apply(self.base, { ...EXP, remove: ['00001003'] });                                     // an empty spot
  self.refused({ ...EXP, moves: [{ key: '00001001', to: self.g1 + ':0' }] }, 'other_garage', out);
});

test('Moves: after remove into the freed spot', () => {
  const self = setUp();
  const [out, log] = g.apply(self.full, { ...EXP, remove: ['00001002'], moves: [{ key: '00001001', to: self.g2 + ':1' }] });
  assert.deepEqual(log.map((x) => x.step), ['remove', 'move']);
  assert.equal(car(g.read(out), '00001001').spotId, self.g2 + ':1');
});

test('Moves: a spot another change fills is refused', () => {
  const self = setUp();
  self.refused({ ...EXP, replace: [{ key: '00001002', model: 'c1e908d2' }], moves: [{ key: '00001001', to: self.g2 + ':1' }] },
    'spot_taken', self.full);
  self.refused({ ...EXP, add: [{ model: 'c1e908d2', spot: self.g2 + ':1' }], moves: [{ key: '00001001', to: self.g2 + ':1' }] }, 'spot_taken');
  self.refused({ ...EXP, remove: ['00001001'], moves: [{ key: '00001001', to: self.g2 + ':1' }] }, 'stale_item');
});

test('Moves: refusals', () => {
  const self = setUp();
  const to = self.g2 + ':1';
  const refused = self.refused;
  refused({ moves: [{ key: '00001001', to }] }, 'experimental_only');
  refused({ ...EXP, moves: [{ key: '0000beef', to }] }, 'stale_item');
  refused({ ...EXP, moves: [{ from: self.g2 + ':0', to }] }, 'bad_request');
  refused({ ...EXP, moves: [{ key: '00001001', to }, { key: '1001', to }] }, 'bad_request');
  refused({ ...EXP, moves: [{ key: '00001001', to: 'bad' }] }, 'bad_spot');
  refused({ ...EXP, moves: [{ key: '00001001', to: self.g2 }] }, 'bad_spot');               // no spot number
  refused({ ...EXP, moves: [{ key: '00001001', to: self.g2 + ':2' }] }, 'bad_spot');        // a garage_02 has 2
  refused({ ...EXP, moves: [{ key: '00001001', to: self.g2 + ':ambient:0' }] }, 'bad_spot');
  const impound = fl.hexid([...g.PROPERTIES()].find(([, x]) => x.kind === 'impound')[0]);
  refused({ ...EXP, moves: [{ key: '00001001', to: impound + ':0' }] }, 'bad_spot');
  const other = self.info.properties.find((p) => p.kind === 'garage' && !p.owned).id;
  refused({ ...EXP, moves: [{ key: '00001001', to: other + ':0' }] }, 'not_owned');
});

test('Moves: a car out of its garage stays', () => {
  const self = setUp();
  const base = _patch_inv(self.full, _set_bits(0x1002, 0x420));
  assert.equal(car(g.read(base), '00001002').moveWhy, 'car_out');
  self.refused({ ...EXP, moves: [{ key: '00001002', to: self.g2 + ':0' }] }, 'read_only', base);
  self.refused({ ...EXP, moves: [{ key: '00001001', to: self.g2 + ':1' }] }, 'spot_taken', base);   // nor swapped away
});

// ---------------------------------------------------------------- CrossGarageWriter
// The refusal isn't the writer's fault: _write_moves puts a car into another garage in the game's own shape (its Parent
// that garage's garage_0N, SlotIds = ParkingSpots = the spot, Properties the property), keeps ParentGuids and every
// list's parent indices right, and the result reads back. Kept for when a garage's limits are known.
const crossBase = () => _with_parts(_make_garage_save([
  { model: 'chavosxs', spot: 0, key: 0x1001 },
  { model: 'comet7', spot: 2, key: 0x1003 }]));

// b with [[record id, [property, ambient, spot]]] written by _write_moves directly, past _plan_moves.
function write(b, moves) {
  const s = new fl.Save(b);
  let t = s.text(g.SEC_INV);
  const v = g._view(t);
  const mg = new Set(g._garages(v).map((x) => g.spotKey([x.pid, x.ambient])));
  const gars = new Map(g._garages(v).map((x) => [g.spotKey([x.pid, x.ambient]), x]));
  const plan = [];
  for (const [key, to] of moves) {
    const r = v.vehicles.find((x) => u32(x.cols[g.V_KEY]) === key);
    plan.push([r, g._locate_vehicle(v, r, mg)[1], to, gars.get(g.spotKey(to.slice(0, 2)))]);
  }
  [t] = g._write_moves(t, v, plan);
  s.set_text(g.SEC_INV, t);
  return s.build();
}

test('CrossGarageWriter: swap across garages round trip', () => {
  const base = crossBase();
  const info = g.read(base);
  const a = car(info, '00001001'), c = car(info, '00001003');
  const pa = parseInt(a.property, 16), pc = parseInt(c.property, 16);
  const out = write(base, [[0x1001, [pc, false, 0]], [0x1003, [pa, false, 0]]]);
  const info2 = g.read(out);
  assert.deepEqual([car(info2, '00001001').spotId, car(info2, '00001003').spotId], [c.spotId, a.spotId]);
  const [v0, v1] = [base, out].map((x) => g._view(new fl.Save(x).text(g.SEC_INV)));
  const r0 = new Map(v0.vehicles.map((r) => [u32(r.cols[g.V_KEY]), r]));
  const r1 = new Map(v1.vehicles.map((r) => [u32(r.cols[g.V_KEY]), r]));
  const shape = (r) => [r.parent_guid, r.slot, r.cols[g.V_PARK], r.cols[g.V_PROP]];
  assert.deepEqual([shape(r1.get(0x1001)), shape(r1.get(0x1003))], [shape(r0.get(0x1003)), shape(r0.get(0x1001))]);
  const [cols, secs] = changed_cols(base, out);
  assert.deepEqual(secs, new Set([money.SEC_INV]));
  assert.deepEqual(colSets(cols), { '00001001': new Set([g.P, g.V_PROP]), '00001003': new Set([g.P, g.V_PROP]) });
});

test('CrossGarageWriter: a garage left empty leaves parent guids and every list is renumbered', () => {
  const base = _patch_inv(crossBase(), _add_wardrobe_row);
  const v0 = g._view(new fl.Save(base).text(g.SEC_INV));
  const c = v0.vehicles.find((r) => r.cols[g.V_KEY] === 0x1003);
  const gar1 = c.parent_guid, pa = parseInt(car(g.read(base), '00001001').property, 16);
  const ward0 = v0.rows.filter((r) => r.list === 4);
  const out = write(base, [[0x1003, [pa, false, 1]]]);
  const v1 = g._view(new fl.Save(out).text(g.SEC_INV));
  assert.ok(!v1.parents.includes(gar1));
  const ward1 = v1.rows.filter((r) => r.list === 4);
  assert.deepEqual(ward1.map((r) => r.parent_guid), ward0.map((r) => r.parent_guid));
  assert.equal(ward1[0].parent, ward0[0].parent - 1);
  // and back: the garage gets its first car again, appended to ParentGuids as an add does
  const pc = parseInt(car(g.read(base), '00001003').property, 16);
  const back = write(out, [[0x1003, [pc, false, 0]]]);
  const v2 = g._view(new fl.Save(back).text(g.SEC_INV));
  assert.equal(v2.parents.at(-1), gar1);
  assert.equal(car(g.read(back), '00001003').spotId, car(g.read(base), '00001003').spotId);
});

// ---------------------------------------------------------------- SpecialCars
function specialSetUp() {
  const base = _with_parts(_make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001 }]));
  const info = g.read(base);
  const g2 = car(info, '00001001').property;
  const g1 = info.spots.find((s) => s.property !== g2).property;
  return { base, info, g2, g1 };
}

test('SpecialCars: an aircraft in a road cars slot stays', () => {
  const self = specialSetUp();
  const [out] = g.apply(self.base, { ...EXP, add: [{ model: 'b39b0ae6', slotModel: 'c1e908d2', spot: self.g2 + ':1' }] });
  const lazer = g.read(out).vehicles.find((v) => v.slotModel);
  assert.deepEqual([lazer.moveEdit, lazer.moveWhy], [false, 'called_car']);
  for (const [moves, code] of [[[{ key: lazer.key, to: self.g2 + ':0' }], 'read_only'],
    [[{ key: '00001001', to: self.g2 + ':1' }], 'spot_taken']]) {
    assert.throws(() => g.apply(out, { ...EXP, moves }), T.code(code));
  }
});

test('SpecialCars: an edition cars spot is refused and the edition car stays', () => {
  const self = specialSetUp();
  const [out] = g.apply(self.base, { ...EXP, add: [{ model: '2bd3b846', edition: true, record: 'donor' }] });
  const info = g.read(out);
  const ed = info.vehicles.find((v) => v.where === 'exclusive');
  assert.deepEqual([ed.moveEdit, ed.moveWhy], [false, 'not_parked']);
  for (const [moves, code] of [[[{ key: '00001001', to: ed.spotId }], 'other_garage'],
    [[{ key: ed.key, to: self.g2 + ':1' }], 'read_only']]) {
    assert.throws(() => g.apply(out, { ...EXP, moves }), T.code(code));
  }
});

// ---------------------------------------------------------------- RealSave (SARC0005)
// SARC0005: three standard garages, a safehouse, three edition garages, edition cars holding spots (the '90 Elegy in
// the safehouse's spot 3), an impounded car and two cars in storage.
test('RealSave: move changes only the inventory', SARC5, () => {});
test('RealSave: spots and cars that cant move', SARC5, () => {});

// ---------------------------------------------------------------- ReportedSwap (test vicos)
// The PS5 report on pull request #171: a Caracara 4x4 swapped into Atlantic Court Garage wasn't there in the game. The
// same cars and garages on a save that has them: the swap across garages is refused, a swap within a garage is
// written, and the writer's cross-garage result has the game's shape (CrossGarageWriter).
test('ReportedSwap: the swap across garages is refused', VICOS, () => {});
test('ReportedSwap: swap within a garage round trip', VICOS, () => {});
test('ReportedSwap: the writer puts the caracara where the game parks a car', VICOS, () => {});
