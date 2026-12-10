// Port of NotHGM/save-garage tests/test_garage_rebuild.py (GPL-3.0, with the additional terms in NOTICE): garage
// vehicle spawn completeness, registration, wear rows and gating. Part 1 (gate): a per-car add of a non-edition
// garage_unseen model is refused with model_not_garageable unless the request carries experimental: true; garage_seen
// models stay freely addable, edition cars keep their own path, and SPECIAL_VEHICLES stay exempt. Part 2: four-wheeled
// road cars get the 5 base wear rows and no registration row; record 'auto' resolves to 'donor' whenever a stock build
// or donor record exists, written as a complete garage-form record with VehicleBitSets 32, a serial of its own and a
// record number. Synthetic saves for the mechanics and refusals. Left out: nothing. The RealSave class (the owner's
// Autosave) runs on realSaves() instead, on each save that can take the add (a free garage spot, room under the
// vehicle limit, a parked car to replace); it skips when none can.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import * as T from './garagesynth.mjs';
import { realSaves, hasRealSaves } from './real.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as gd from '../../lib/sg/garagedata.mjs';
import * as gs from '../../lib/sg/garagestock.mjs';
import { u32 } from '../../lib/sg/py.mjs';

const { GS_DONOR, GS_NATIVE, GS_SHARED, GS_NODONOR, GS_MOTO, GS_BIKE, GU_SPECIAL, hex8, M32 } = T;
const GU_PLAIN = T.GU_PLAIN();
const crc32 = (b) => zlib.crc32(b) >>> 0;
// Python truthiness of a value read from the data (an empty list or dict is false)
const pyFalse = (x) => x === null || x === undefined || x === false || x === 0 || x === ''
  || (Array.isArray(x) && !x.length) || ((x instanceof Map || x instanceof Set) && !x.size)
  || (typeof x === 'object' && !Array.isArray(x) && !(x instanceof Map) && !(x instanceof Set) && !Object.keys(x).length);

// ---------------------------------------------------------------- RecordMode
// _record_mode: 'auto' chooses stock/donor records when available, and explicit records are untouched.
const mode = (mh, rec = 'auto', ed = false) => garage._record_mode({ model: mh, edition: ed, record: rec, spot: null, plate: null });

test('RecordMode: garage seen auto uses stock or donor when available', () => {
  assert.equal(mode(GS_DONOR), 'donor');
  assert.equal(mode(GS_NATIVE), 'donor');
  assert.equal(mode(GS_SHARED), 'donor');
  assert.equal(mode(GS_NODONOR), 'donor');           // GAME VARIANTS: its game data build (1.54.0)
  for (const m of gd.MODELS()) {
    if (m[6] === 'garage_seen') {
      const want = garage._donor(m[1], false) != null ? 'donor' : 'none';
      assert.equal(mode(m[1]), want, hex8(m[1]));
    }
  }
});

test('RecordMode: garage unseen edition and special auto', () => {
  assert.equal(mode(GU_SPECIAL), 'donor');           // Rhino keeps its garagedata donor route
  assert.equal(garage._donor(GU_SPECIAL, false), gd.DONORS().get(GU_SPECIAL));
  for (const m of gd.MODELS()) {
    if (m[6] === 'garage_unseen') {
      const d = garage._donor(m[1], false);
      const want = d != null && (d.source === 'native' || pyFalse(d.upgrades)) ? 'donor' : 'none';
      assert.equal(mode(m[1]), want, hex8(m[1]));
    }
  }
  for (const name of Object.keys(gd.EDITION_CARS())) {   // edition cars: delivered by the game, so none
    assert.equal(mode(garage.J(name), 'auto', true), 'none');
  }
});

test('RecordMode: explicit record is honoured both ways', () => {
  assert.equal(mode(GS_DONOR, 'donor'), 'donor');
  assert.equal(mode(GS_DONOR, 'none'), 'none');
  assert.equal(mode(GS_NATIVE, 'none'), 'none');
  assert.equal(mode(GU_SPECIAL, 'donor'), 'donor');
  assert.equal(mode(GS_NODONOR, 'donor'), 'donor');  // its game data build (1.54.0)
  assert.equal(mode(GS_NODONOR, 'none'), 'none');
});

// ---------------------------------------------------------------- Gate
// Part 1: the per-car add refuses garage_unseen (non-special) without experimental; the others are untouched.
const gateSkip = GU_PLAIN == null && 'no non-special garage_unseen model without a build in the catalogue';
const gateSave = () => T._make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001 }]);   // spots 1 & 2 free

test('Gate: garage unseen refused without experimental', { skip: gateSkip }, () => {
  const b = gateSave();
  assert.throws(() => garage.apply(b, { add: [{ model: hex8(GU_PLAIN) }] }), T.code('model_not_garageable'));
  // the refusal lives in validation (_choice)
  assert.throws(() => garage._choice({ add: [{ model: hex8(GU_PLAIN) }] }), T.code('model_not_garageable'));
});

test('Gate: garage unseen allowed with experimental', { skip: gateSkip }, () => {
  const req = garage._choice({ add: [{ model: hex8(GU_PLAIN) }], experimental: true });
  assert.deepEqual(req.add.map((a) => a.model), [GU_PLAIN]);
});

test('Gate: garage seen is freely addable', { skip: gateSkip }, () => {
  const req = garage._choice({ add: [{ model: hex8(GS_DONOR) }] });          // no experimental needed
  assert.deepEqual(req.add.map((a) => a.model), [GS_DONOR]);
});

test('Gate: special vehicles are exempt', { skip: gateSkip }, () => {
  const req = garage._choice({ add: [{ model: hex8(GU_SPECIAL) }] });        // Rhino: garage_unseen but curated -> no gate
  assert.deepEqual(req.add.map((a) => a.model), [GU_SPECIAL]);
});

test('Gate: edition add is not gated', { skip: gateSkip }, () => {
  const name = Object.keys(gd.EDITION_CARS())[0];
  const req = garage._choice({ add: [{ model: hex8(garage.J(name)), edition: true }] });
  assert.ok(req.add[0].edition);
});

// ---------------------------------------------------------------- BuildShape
// Part 2 at the inventory & record level: base wear rows, VehicleBitSets 32, own serials and numbered records.
const buildBase = () => T._make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001 }]);
const kidMap = (kids) => new Map(kids.map((r) => [r.slot, [r.item, r.qty, r.eq]]));

test('BuildShape: garage seen with build writes record wear and bits 32', () => {
  const base = buildBase();
  const configs = new Set([...gs.STOCK().values()].map((d) => u32(d.config)));
  for (const mh of [GS_DONOR, GS_NATIVE, GS_SHARED]) {
    const [md, out, nrec, nv, kids] = T._add_rows(base, hex8(mh));
    assert.equal(md, 'donor', hex8(mh));
    assert.equal(nrec, 1, hex8(mh));
    const key = u32(nv.cols[garage.V_KEY]);
    assert.notEqual(key, 0);
    assert.equal(nv.cols[garage.V_BITS], garage.PARKED_BITS);
    assert.ok(!(nv.cols[garage.V_BITS] & garage.TAG_BIT));
    const stock = gs.STOCK().get(mh);
    assert.ok(!configs.has(u32(nv.cols[garage.V_SERIAL])));                  // no game row uses a configuration hash
    assert.equal(u32(nv.cols[garage.V_PRESET]), stock.preset);
    const nums = garage._record_numbers(new fl.Save(out));
    assert.notEqual(nums.get(key), 0);                                       // every game record has a number there
    assert.notEqual(nums.get(key), undefined);
    // no registration row; the 5 base wear rows (eq=False)
    const km = kidMap(kids);
    assert.ok(!km.has(garage.S_REGISTRATION));
    const mname = garage.MODELS().get(mh).name;
    for (const [kind, item] of garage.WEAR_ROWS) {
      const slot = garage.J(`slotid_vmod_${mname}_base_wear_${kind}`);
      assert.deepEqual(km.get(slot), [item, 1, false]);
    }
  }
});

test('BuildShape: garage seen without build and explicit none get wear rows', () => {
  // a car without a record is experimental-only since the Jugular report (no_parts_record, test_garage_85_jugular)
  const base = buildBase();
  for (const [mh, rec] of [[GS_NODONOR, 'none'], [GS_DONOR, 'none']]) {
    const [md, , nrec, nv, kids] = T._add_rows(base, hex8(mh), { record: rec, experimental: true });
    assert.equal(md, 'none', hex8(mh));
    assert.equal(nrec, 0, hex8(mh));
    assert.equal(u32(nv.cols[garage.V_KEY]), 0);
    assert.equal(nv.cols[garage.V_BITS], 0);
    const km = kidMap(kids);
    assert.ok(!km.has(garage.S_REGISTRATION));
    const mname = garage.MODELS().get(mh).name;
    for (const [kind, item] of garage.WEAR_ROWS) {
      const slot = garage.J(`slotid_vmod_${mname}_base_wear_${kind}`);
      assert.deepEqual(km.get(slot), [item, 1, false]);
    }
  }
});

test('BuildShape: motorcycle and bicycle get no rows', () => {
  const base = buildBase();
  const [md, , nrec, , kids] = T._add_rows(base, hex8(GS_MOTO));
  assert.equal(md, 'donor');
  assert.equal(nrec, 1);
  assert.deepEqual(kids, []);                                                // no registration row (RED TAG)

  const [, , , , kids2] = T._add_rows(base, hex8(GS_BIKE));
  assert.deepEqual(kids2, []);
});

test('BuildShape: duplicate model add gets distinct serial', () => {
  const base = buildBase();
  const [, out1, , nv1] = T._add_rows(base, hex8(GS_NATIVE));
  // Add a second Landstalker XL into spot 2 (specifying spot explicitly so _plan doesn't dedupe)
  const s = new fl.Save(out1);
  const t = s.text(money.SEC_INV);
  const v = garage._view(t);
  const ctx = garage._context(s, v);
  const free_spot = garage.read(out1).spots.find((sp) => sp.free).id;
  const req = garage._choice({ add: [{ model: hex8(GS_NATIVE), spot: free_spot }] });
  const [gives, adds] = garage._plan(req, v, ctx);
  const [rows] = garage._build(v, ctx, gives, adds);
  const nv2 = rows.find((r) => r.list === 2);
  const config = gs.STOCK().get(GS_NATIVE).config;
  assert.notEqual(u32(nv1.cols[garage.V_SERIAL]), config);
  assert.notEqual(u32(nv2[garage.V_SERIAL]), config);
  assert.notEqual(u32(nv2[garage.V_SERIAL]), u32(nv1.cols[garage.V_SERIAL]));
});

test('BuildShape: stock car supports plate edit upgrades and exact remove round trip', () => {
  const base = buildBase();
  const [md, added_save, nrec, nv] = T._add_rows(base, hex8(GS_NATIVE));
  assert.deepEqual([md, nrec], ['donor', 1]);
  const new_key = hex8(nv.cols[garage.V_KEY]);

  // read() sees the added stock car with a valid garage-form record, editable plate and editable upgrades
  const r = garage.read(added_save);
  const car = r.vehicles.find((c) => c.key === new_key);
  assert.ok(car.record);
  assert.equal(car.plate, garage.DONOR_PLATE);
  assert.ok(car.plateEdit);
  assert.ok(car.upgradeEdit);
  assert.ok(car.upgrades.canAdd.includes('turbo'));
  assert.ok(car.upgrades.canAdd.includes('transmission'));

  // Plate edit + upgrades apply cleanly to the added stock car
  const [modded] = garage.apply(added_save, {
    plates: [{ key: new_key, from: garage.DONOR_PLATE, to: 'VIC 001' }],
    upgrades: [{ key: new_key, add: ['turbo', 'transmission'] }],
  });
  const car2 = garage.read(modded).vehicles.find((c) => c.key === new_key);
  assert.equal(car2.plate, 'VIC  001');
  assert.ok(car2.upgrades.installed.includes('turbo'));
  assert.ok(car2.upgrades.installed.includes('transmission'));

  // Removing the added (and upgraded) car restores BOTH SEC_INV and SEC_VEH byte-for-byte
  const [removed] = garage.apply(modded, { remove: [new_key] });
  const a = T.sections(base), c = T.sections(removed);
  assert.equal(a[money.SEC_INV], c[money.SEC_INV]);
  assert.equal(a[garage.SEC_VEH], c[garage.SEC_VEH]);
});

// ---------------------------------------------------------------- StockCatalog
// Every entry in garagestock.STOCK builds a valid, clean garage-form vehicle record.
test('StockCatalog: every stock entry is valid and clean', () => {
  assert.ok(gs.STOCK().size >= 200);
  for (let [mh, entry] of gs.STOCK()) {
    entry = garage._tracker_free(entry);                  // the build as Save Garage writes it (TRACKERS)
    assert.ok(garage.MODELS().has(mh), hex8(mh));
    const m = garage.MODELS().get(mh);
    assert.ok(m.name, hex8(mh));
    assert.equal(entry.spec, garage.J(m.name + '_base_spec'), m.name);
    const [raw, crc] = garage._stock_record_raw(entry, null, 0x12345678);
    assert.equal(raw.length, entry.bytes, m.name);
    assert.equal(crc, crc32(raw), m.name);
    assert.equal(raw.readUInt32LE(raw.length - 8), 0x12345678, m.name);
    const words = garage.record_words(raw);
    assert.equal(words.length, entry.words, m.name);
    assert.ok(!words.some((w) => garage.OMITTED_PARTS.has(w)), m.name);
    const [form, , plate] = garage.record_plate(raw);
    assert.deepEqual([form, plate], ['garage', garage.DONOR_BYTES], m.name);
    // Custom plate + upgrade append work on stock records
    const [raw2, crc2] = garage._stock_record_raw(entry, garage.plate_bytes('LUC 123'));
    assert.equal(garage.record_plate(raw2)[2], 'LUC  123');
    assert.equal(crc2, crc32(raw2));
  }
});

// ---------------------------------------------------------------- RealSave
// Whole-save add/replace on the real saves (every section present). Python ran these on the owner's Autosave, which has
// free garage spots and parked cars; here each check runs on every real save that can take it, and skips when none can.
const realSkip = !hasRealSaves() && 'no real saves on this computer';
function realCases() {
  const out = [];
  for (const { slot, jsav: b } of realSaves()) {
    const r = garage.read(b);
    const model = (r.catalogue.find((c) => !c.owned && c.tag === 'garage_seen' && c.donor) || {}).model;
    const gar = r.vehicles.filter((v) => v.where === 'garage' && v.key);
    const room = r.vehicles.length < r.maxVehicles && r.spots.some((x) => x.free && !x.experimental);
    out.push({ slot, b, r, model, gar, room });
  }
  return out;
}
const vehiclesOf = (b) => garage.read(b).vehicles;

test('RealSave: garage seen add writes complete record and registration', { skip: realSkip }, (t) => {
  let ran = 0;
  for (const { slot, b, model, room } of realCases()) {
    if (!room || !model) continue;
    ran++;
    const [out] = garage.apply(b, { add: [{ model }] });
    assert.equal(T.records(out).length, T.records(b).length + 1, slot);
    const nw = vehiclesOf(out).filter((v) => v.model === model);
    assert.equal(nw.length, 1, slot);
    assert.ok(nw[0].record && nw[0].key, slot);
  }
  if (!ran) t.skip('no real save has a free garage spot');
});

test('RealSave: explicit none add still writes no record', { skip: realSkip }, (t) => {
  // experimental-only since the Jugular report: refused without it, written as asked with it (a model that has a
  // record asked for without one is no_record_asked since 1.56.0, GitHub #196)
  let ran = 0;
  for (const { slot, b, model, room } of realCases()) {
    if (!room || !model) continue;
    ran++;
    assert.throws(() => garage.apply(b, { add: [{ model, record: 'none' }] }), T.code('no_record_asked'), slot);
    const [out] = garage.apply(b, { add: [{ model, record: 'none' }], experimental: true });
    assert.deepEqual(T.records(out), T.records(b), slot);
    const nw = vehiclesOf(out).filter((v) => v.model === model);
    assert.equal(nw.length, 1, slot);
    assert.ok(!nw[0].record, slot);
    assert.equal(nw[0].key, null, slot);
  }
  if (!ran) t.skip('no real save has a free garage spot');
});

test('RealSave: replace with a garage seen car writes complete record', { skip: realSkip }, (t) => {
  let ran = 0;
  for (const { slot, b, r, model, gar } of realCases()) {
    if (!gar.length || !model) continue;
    ran++;
    const target = gar[0];
    const [out] = garage.apply(b, { replace: [{ key: target.key, model }] });
    const r2 = garage.read(out);
    assert.ok(!r2.vehicles.map((v) => v.key).includes(target.key), slot);
    assert.equal(r2.vehicles.length, r.vehicles.length, slot);              // one out, one in
    const nw = r2.vehicles.filter((v) => v.model === model && v.spotId === target.spotId);
    assert.ok(nw.length, 'the replacement stands in the freed spot');
    assert.ok(nw[0].record && nw[0].key, slot);
    assert.ok(!T.records(out).includes(target.key), slot);
    assert.equal(T.records(out).length, T.records(b).length, slot);         // one record out, one new stock record in
  }
  if (!ran) t.skip('no real save has a parked garage car');
});

test('RealSave: garage unseen refused then allowed with experimental', { skip: realSkip || (GU_PLAIN == null && 'no suitable garage_unseen model') }, (t) => {
  let ran = 0;
  for (const { slot, b, room } of realCases()) {
    assert.throws(() => garage.apply(b, { add: [{ model: hex8(GU_PLAIN) }] }), T.code('model_not_garageable'), slot);
    if (!room) continue;                                                     // the add needs a free garage spot
    ran++;
    const [out] = garage.apply(b, { add: [{ model: hex8(GU_PLAIN) }], experimental: true });
    assert.ok(vehiclesOf(out).filter((v) => v.model === hex8(GU_PLAIN)).length, slot);
  }
  if (!ran) t.skip('no real save has a free garage spot');
});

test('RealSave: special add keeps its donor record', { skip: realSkip }, (t) => {   // regression: the Rhino route is unchanged
  let ran = 0;
  for (const { slot, b, r, room } of realCases()) {
    if (!r.catalogue.filter((c) => c.special).map((c) => c.model).includes(hex8(GU_SPECIAL))) continue;   // the Rhino has no donor in this save
    if (!room) continue;
    ran++;
    const [out] = garage.apply(b, { add: [{ model: hex8(GU_SPECIAL) }] });   // SPECIAL: exempt, auto -> donor
    assert.equal(T.records(out).length, T.records(b).length + 1, slot);
    const nw = vehiclesOf(out).filter((v) => v.model === hex8(GU_SPECIAL));
    assert.ok(nw.length && nw[0].record, slot);
  }
  if (!ran) t.skip('no real save has the Rhino and a free garage spot');
});
