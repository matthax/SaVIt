// Port of NotHGM/save-garage tests/test_garage_remove.py (GPL-3.0, with the additional terms in NOTICE): removing and
// replacing a parked car in the Garage (garage.mjs). Removing a car is the exact inverse of adding one: only that car's
// own rows go (its vehicle row and the parts under it) and its vehicle record, nothing else; the Items array and
// ParentGuids are re-numbered, a freed ParentGuids entry dropped, every kept value left as the game wrote it. Replacing
// one takes it out and adds a chosen model in the freed spot (the add path). Synthetic saves for the mechanics and
// refusals (_make_phone_save and _retrack are in garagesynth.mjs); the real saves for a whole-save check of remove,
// replace and the add-then-remove round trip. Left out: nothing. RealSave ran on save-garage's private decrypted save;
// here it runs on every real save on this computer (realSaves(), in memory, nothing written), each check skipped for a
// save that has no parked garage car with a record (remove, replace) or no free garage spot (add then remove), where
// the Python's setUp has nothing to pick.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from './garagesynth.mjs';
import * as synth from './synth.mjs';
import { realSaves, hasRealSaves } from './real.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as money from '../../lib/sg/money.mjs';
import { u32, loads, big } from '../../lib/sg/py.mjs';

const M32 = 0xffffffff;
const H = T.H();
const { keys, sections, TRUNK, _make_phone_save, _retrack } = T;
const records = T.records_sorted;
const tu = { _make_garage_save: T._make_garage_save, PREFIX: T.PREFIX };
const changed = (a, c) => new Set(Object.keys(a).filter((h) => a[h] !== c[h]).map(Number));
const trackOf = (b) => loads(new fl.Save(b).text(garage.SEC_TRACK))[garage.SCRIPT][fl.key(garage.SEC_TRACK)][garage.K_TRACK_WRAP];
// garage.apply(b, x) == (b, [])
const noop = (b, choice) => { const [o, l] = garage.apply(b, choice); assert.equal(o, b); assert.deepEqual(l, []); };

// ---------------------------------------------------------------- RemoveMechanics
const three = () => tu._make_garage_save([
  { model: 'chavosxs', spot: 0, key: 0x1001, kids: [TRUNK] },
  { model: 'tulip', spot: 1, key: 0x1002, kids: [TRUNK] },
  { model: 'comet7', spot: 2, key: 0x1003 }]);

test('remove frees the spot and drops exactly that car', () => {
  const b = three();
  const before = garage.read(b);
  const [out, log] = garage.apply(b, { remove: ['00001002'] });
  assert.deepEqual(log.map((x) => x.step), ['remove']);
  assert.deepEqual(keys(out), ['00001001', '00001003']);        // only the tulip is gone
  assert.deepEqual(records(out), ['00001001', '00001003']);     // and only its record
  const after = garage.read(out);
  assert.equal(after.vehicles.length, before.vehicles.length - 1);
  assert.equal(after.freeSpots, before.freeSpots + 1);          // the spot it stood in is free
  garage._view(new fl.Save(out).text(money.SEC_INV));          // the result still parses and passes every rule
});

test('everything else is byte stable', () => {
  const b = three();
  const a = sections(b), c = sections(garage.apply(b, { remove: ['00001002'] })[0]);
  assert.deepEqual(changed(a, c), new Set([money.SEC_INV, garage.SEC_VEH]));   // only the inventory and the vehicle records
  assert.equal(a[money.SEC_STAT], c[money.SEC_STAT]);           // stats (ownednow, propertiesowned) untouched
});

test('remove takes the whole subtree', () => {
  // the tulip carries a trunk child; removing it drops the vehicle row and the child, nothing of the others
  const b = three();
  const v0 = garage._view(new fl.Save(b).text(money.SEC_INV));
  const tulip = v0.vehicles.find((r) => u32(r.cols[garage.V_KEY]) === 0x1002);
  const sub = new Set(garage._subtree(v0, tulip.guid).map((r) => r.guid));
  assert.equal(sub.size, 2);                                    // the vehicle and its trunk
  const [out] = garage.apply(b, { remove: ['00001002'] });
  const v1 = garage._view(new fl.Save(out).text(money.SEC_INV));
  assert.ok(!v1.rows.some((r) => sub.has(r.guid)));             // none of the subtree's guids remain
  // the chavos (also has a trunk) is wholly intact
  const chavos = v1.vehicles.find((r) => u32(r.cols[garage.V_KEY]) === 0x1001);
  assert.equal(v1.rows.filter((r) => r.parent_guid === chavos.guid).length, 1);
});

test('idempotent', () => {
  const b = three();
  // a key no car has: a clean no-op
  noop(b, { remove: ['0000dead'] });
  const [out] = garage.apply(b, { remove: ['00001002'] });
  const [again, log] = garage.apply(out, { remove: ['00001002'] });   // removing it a second time changes nothing
  assert.equal(again, out);
  assert.deepEqual(log, []);
});

test('remove by spot id for a car with no record', () => {
  const b = tu._make_garage_save([{ model: 'chavosxs', spot: 0, key: 0 }]);   // SaveKey 0: no record
  const sid = garage.read(b).vehicles[0].spotId;
  assert.ok(sid.includes(':'));
  const [out, log] = garage.apply(b, { remove: [sid] });
  assert.deepEqual(keys(out), []);
  assert.deepEqual(records(out), []);
  assert.deepEqual(log.map((x) => x.step), ['remove']);
  garage._view(new fl.Save(out).text(money.SEC_INV));
});

test('removing a middle car renumbers parents and items', () => {
  const b = three();
  const [out] = garage.apply(b, { remove: ['00001001'] });     // the first car, in the middle of ParentGuids
  const v = garage._view(new fl.Save(out).text(money.SEC_INV));  // passes: Items multiset and parent indices consistent
  assert.deepEqual(keys(out), ['00001002', '00001003']);
  // the kept cars still point at their own garage rows
  for (const r of v.vehicles) assert.notEqual(v.by_guid.get(r.parent_guid) ?? null, null);
});

// ---------------------------------------------------------------- RoundTrip
// At the inventory-text level (no stats/compendium): adding rows then removing that car returns the exact bytes.
function _add_then_remove(cars, model) {
  const b = tu._make_garage_save(cars);
  const s = new fl.Save(b);
  const t = s.text(money.SEC_INV);
  const v = garage._view(t);
  const ctx = garage._context(s, v);
  const before = new Set(v.vehicles.map((r) => r.guid));
  const req = garage._choice({ add: [{ model: T.hex8(H[model]) }] });
  const [gives, adds] = garage._plan(req, v, ctx);
  const [rows] = garage._build(v, ctx, gives, adds);
  const [t2] = garage._write_inventory(t, v, rows);
  const v2 = garage._view(t2);
  const added = v2.vehicles.find((r) => !before.has(r.guid));
  const lay = garage._remove_layout(v2, garage._subtree(v2, added.guid));
  const t3 = garage._remove_inventory(t2, v2, lay);
  return [t, t3];
}

test('RoundTrip: add then remove restores the inventory bytes', () => {
  for (const cars of [[{ model: 'chavosxs', spot: 0, key: 0x2001 }],
    [{ model: 'chavosxs', spot: 0, key: 0x2001, kids: [TRUNK] }, { model: 'comet7', spot: 2, key: 0x2003 }]]) {
    const [t, t3] = _add_then_remove(cars, 'tulip');
    assert.equal(t3, t);
  }
});

// ---------------------------------------------------------------- Refusals
test('Refusals: a shared record is refused', () => {
  const b = tu._make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x5001 },
    { model: 'tulip', spot: 1, key: 0x5001 }]);                // two rows, one SaveKey
  assert.throws(() => garage.apply(b, { remove: ['00005001'] }), T.code('record_shared'));
});

test('Refusals: a part outside the main and vehicle lists is refused', () => {
  // inject a weapon-list (list 3) row under the car: no game save has one, so remove refuses rather than touch it
  const b = tu._make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x6001, kids: [TRUNK] }]);
  const s = new fl.Save(b);
  const payload = fl.payload(s.text(money.SEC_INV), money.SEC_INV);
  const inv0 = payload[garage.K_INVS][0];
  const vg = inv0[garage.K_VEH][garage.G].$data[0];              // the vehicle guid (already a parent: it has a trunk)
  const pidx = inv0[money.K_PARENTS].$data.findIndex((x) => big(x) === big(vg));
  assert.ok(pidx >= 0);
  const L3 = inv0[money.K_SUBLISTS[1]];
  const n3 = L3[garage.G].$data.length;
  L3[garage.G].$data.push(0x1122334400000000n | 0xBEEFn);
  L3[garage.P].$data.push(pidx);
  L3[garage.I].$data.push(garage.J('weapon_pistol'));
  L3[garage.S].$data.push(garage.J('slotid_trunk'));
  L3[garage.Q].$data.push(1);
  L3[garage.F].push(false);
  inv0[money.K_ITEMS].$data.push((n3 << 4) | 3);
  s.set_text(money.SEC_INV, synth.code_section(money.SEC_INV, payload));
  const bad = s.build();
  garage._view(new fl.Save(bad).text(money.SEC_INV));          // the crafted save itself is well-formed
  assert.throws(() => garage.apply(bad, { remove: ['00006001'] }), T.code('remove_unsupported'));
});

test('Refusals: a damaged inventory is refused', () => {
  const b = tu._make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x7001 }]);
  const s = new fl.Save(b);
  const t = s.text(money.SEC_INV);
  const mark = `"${money.K_ITEMS}":{"$content":"int_array","$data":[`;
  assert.ok(t.includes(mark));
  s.set_text(money.SEC_INV, t.replace(mark, () => mark + '9999999,'));   // a stray Items entry
  const e = T.raises(() => garage.apply(s.build(), { remove: ['00007001'] }));
  assert.ok(e instanceof fl.FeatureError, String(e));
  assert.ok(['inventory_damaged', 'garage_layout'].includes(e.message), e.message);
});

test('Refusals: bad requests', () => {
  const b = tu._make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x8001 }]);
  for (const bad of [{ remove: 'notalist' }, { remove: [123.5] }, { remove: ['zzzzzzzz'] },
    { remove: ['abcd:9'] }, { remove: ['guid:0000000000000000'] },
    { remove: ['guid:1234'] }, { remove: ['guid:zzzzzzzzzzzzzzzz'] },
    { replace: [{ key: '00008001' }] },
    { replace: [{ model: '16186345' }] }, { replace: 'x' }]) {
    assert.throws(() => garage.apply(b, bad), T.code('bad_request'), JSON.stringify(bad));
  }
  assert.throws(() => garage.apply(b, { replace: [{ key: '00008001', model: 'ffffffff' }] }), T.code('unknown_model'));
});

test('Refusals: remove and replace naming the same car is refused', () => {
  const b = tu._make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x9001 }]);
  assert.throws(() => garage.apply(b, { remove: ['00009001'], replace: [{ key: '00009001', model: '16186345' }] }), T.code('bad_request'));
  // Also refused when remove names the car by guid and replace names it by SaveKey
  const g = garage.read(b).vehicles[0].guid;
  assert.throws(() => garage.apply(b, { remove: ['guid:' + g], replace: [{ key: '00009001', model: '16186345' }] }), T.code('bad_request'));
});

// ---------------------------------------------------------------- PhoneAndStorageRemoval
test('PhoneAndStorageRemoval: read reports storage guid tracked and display plate', () => {
  const b = _make_phone_save([
    { model: 'tulip', storage: 'pool', key: 0x2001, serial: 0x990001, plate: 'MOD  001', kids: [TRUNK] },
    { model: 'comet7', storage: 'pool', key: 0, serial: 0x990002, kids: [TRUNK] },
    { model: 'ganado', storage: 'personal', key: 0x2003, serial: 0x990003, plate: 'J26 4B7 ', street: true },
  ], [0x990003]);
  const r = garage.read(b);
  const by_model = Object.fromEntries(r.vehicles.map((v) => [v.model, v]));
  const pool_rec = by_model[T.hex8(H.tulip)];
  const pool_norec = by_model[T.hex8(H.comet7)];
  const personal = by_model[T.hex8(H.ganado)];
  const parked = by_model[T.hex8(H.chavosxs)];

  assert.deepEqual([pool_rec.where, pool_rec.storage, pool_rec.spotId], ['storage', 'pool', null]);
  assert.equal(pool_rec.plate, 'MOD  001');
  assert.equal(pool_rec.plateEdit, false);
  assert.equal(pool_rec.plateWhy, 'not_parked');
  assert.equal(pool_rec.tracked, false);
  assert.equal(pool_rec.guid.length, 16);

  assert.deepEqual([pool_norec.where, pool_norec.storage, pool_norec.record, pool_norec.key], ['storage', 'pool', false, null]);
  assert.equal(pool_norec.guid.length, 16);

  assert.deepEqual([personal.where, personal.storage, personal.tracked], ['storage', 'personal', true]);
  assert.equal(personal.plate, 'J26 4B7');
  assert.equal(personal.plateEdit, false);
  assert.equal(parked.tracked, false);
  assert.equal(parked.storage, null);

  // Display-only plate on non-parked phone cars must remain strictly read-only
  assert.throws(() => garage.apply(b, { plates: [{ key: pool_rec.key, from: 'MOD  001', to: 'ABC 123' }] }), T.code('read_only'));
});

test('PhoneAndStorageRemoval: remove phone pool car with record by guid', () => {
  const b = _make_phone_save([
    { model: 'tulip', storage: 'pool', key: 0x2001, kids: [TRUNK] },
    { model: 'ganado', storage: 'personal', key: 0x2003, serial: 0x990003 },
  ], [0x990003]);
  const target = garage.read(b).vehicles.find((v) => v.storage === 'pool');
  const [out, log] = garage.apply(b, { remove: ['guid:' + target.guid] });
  assert.equal(log.length, 1);
  assert.equal(log[0].step, 'remove');
  assert.equal(log[0].from, 'storage');
  assert.equal(log[0].guid, target.guid);
  assert.ok(log[0].label.includes('phone list'), log[0].label);
  assert.deepEqual(keys(out), ['00001001', '00002003']);
  assert.deepEqual(records(out), ['00001001', '00002003']);
  // Only inventory and vehicle records changed; stats and tracking untouched
  assert.deepEqual(changed(sections(b), sections(out)), new Set([money.SEC_INV, garage.SEC_VEH]));
  garage._view(new fl.Save(out).text(money.SEC_INV));
  // Idempotent
  noop(out, { remove: ['guid:' + target.guid] });
});

test('PhoneAndStorageRemoval: remove record free phone car and empty pool parent compaction', () => {
  const b = _make_phone_save([
    { model: 'comet7', storage: 'pool', key: 0, kids: [TRUNK] },
  ]);
  const target = garage.read(b).vehicles.find((v) => v.where === 'storage');
  assert.equal(target.key, null);
  assert.equal(target.spotId, null);
  const [out, log] = garage.apply(b, { remove: ['guid:' + target.guid] });
  assert.deepEqual(log.map((x) => x.step), ['remove']);
  assert.ok(!log[0].record);
  assert.deepEqual(keys(out), ['00001001']);
  // No record existed, so Vehicles section stays byte-identical
  assert.deepEqual(changed(sections(b), sections(out)), new Set([money.SEC_INV]));
  const v = garage._view(new fl.Save(out).text(money.SEC_INV));
  // Empty pool container stays in main list, dropped cleanly from ParentGuids
  const pool_row = v.rows.find((r) => r.list === 1 && r.item === garage.VEHICLE_STORAGE_POOL);
  assert.ok(!v.parents.includes(pool_row.guid));
});

test('PhoneAndStorageRemoval: remove dangling savekey phone car', () => {
  const b = _make_phone_save([
    { model: 'tulip', storage: 'pool', key: 0xdeadbeef, missing_record: true, kids: [TRUNK] },
  ]);
  const target = garage.read(b).vehicles.find((v) => v.where === 'storage');
  const [out, log] = garage.apply(b, { remove: ['guid:' + target.guid] });
  assert.deepEqual(log.map((x) => x.step), ['remove']);
  assert.ok(!log[0].record);
  assert.deepEqual(keys(out), ['00001001']);
  assert.equal(sections(b)[garage.SEC_VEH], sections(out)[garage.SEC_VEH]);
  garage._view(new fl.Save(out).text(money.SEC_INV));
});

test('PhoneAndStorageRemoval: remove high bit signed guid phone car', () => {
  const b = _make_phone_save([
    { model: 'tulip', storage: 'pool', key: 0, kids: [TRUNK] },
  ], [], true);
  const target = garage.read(b).vehicles.find((v) => v.where === 'storage');
  assert.ok(target.guid.startsWith('81223344'), target.guid);
  const [out, log] = garage.apply(b, { remove: ['guid:' + target.guid] });
  assert.equal(log.length, 1);
  assert.deepEqual(keys(out), ['00001001']);
  garage._view(new fl.Save(out).text(money.SEC_INV));
});

test('PhoneAndStorageRemoval: replace phone car by guid is refused', () => {
  const b = _make_phone_save([
    { model: 'tulip', storage: 'pool', key: 0x2001 },
  ]);
  const target = garage.read(b).vehicles.find((v) => v.where === 'storage');
  assert.throws(() => garage.apply(b, { replace: [{ key: 'guid:' + target.guid, model: T.hex8(H.comet7) }] }), T.code('bad_spot'));
});

test('PhoneAndStorageRemoval: shared record on phone car still refused', () => {
  const b = _make_phone_save([
    { model: 'tulip', storage: 'pool', key: 0x1001, missing_record: true },   // shares key with parked chavosxs
  ]);
  const target = garage.read(b).vehicles.find((v) => v.where === 'storage');
  assert.throws(() => garage.apply(b, { remove: ['guid:' + target.guid] }), T.code('record_shared'));
});

test('PhoneAndStorageRemoval: modded swapped model and owner detected and tracking cleaned', () => {
  const b = _make_phone_save([
    { model: 'tulip', rec_model: 'volatus', storage: 'personal', key: 0x2010, serial: 0x0db71d5f,
      owner: garage.OWNER_JASON, kids: [TRUNK] },
    { model: 'ganado', storage: 'personal', key: 0x2011, serial: 0xa61d6df1,
      owner: garage.OWNER_LUCIA, kids: [TRUNK] },
  ], [0x0db71d5f, 0xa61d6df1]);
  const r = garage.read(b);
  const vol = r.vehicles.find((v) => v.key === '00002010');
  const gan = r.vehicles.find((v) => v.key === '00002011');

  // Modded swapped vehicle surfaces the real record model (Volatus) + modded flag + Jason owner
  assert.equal(vol.model, T.hex8(H.volatus));
  assert.equal(vol.label, 'Volatus');
  assert.equal(vol.modded, true);
  assert.equal(vol.slotModel, "'72 Tulip");
  assert.equal(vol.owner, 'jason');
  assert.equal(vol.tracked, true);

  assert.equal(gan.modded, false);
  assert.equal(gan.slotModel, null);
  assert.equal(gan.owner, 'lucia');
  assert.equal(gan.tracked, true);

  // Removing Jason's tracked Volatus logs real model name and cleans ScriptVehicleTracking
  const [out, log] = garage.apply(b, { remove: ['guid:' + vol.guid] });
  assert.equal(log.length, 1);
  assert.ok(log[0].label.includes('Volatus'), log[0].label);
  assert.deepEqual(keys(out), ['00001001', '00002011']);
  assert.deepEqual(records(out), ['00001001', '00002011']);
  const tr = trackOf(out);
  // As the game empties them: the personal-vehicle list loses the entry (it never holds a 0 serial), the
  // last-driven list keeps one entry per character and names no car with -1, Lucia's entries stay
  assert.deepEqual(tr.$0x0e889caa.map((x) => u32(x[garage.K_TRACK_SERIAL])), [0xa61d6df1]);
  assert.deepEqual(tr.$0x7babc747.map((x) => x[garage.K_TRACK_SERIAL]), [-1, garage._s32(0xa61d6df1)]);
  assert.deepEqual(tr.$0x7babc747.map((x) => u32(x.$0x24757f18)), [garage.OWNER_JASON, garage.OWNER_LUCIA]);
  // World-position array drops the removed entry and keeps Lucia's
  assert.deepEqual(tr[garage.K_TRACK_WORLD].map((x) => u32(x[garage.K_TRACK_SERIAL])), [0xa61d6df1]);
  // Re-read confirms Lucia's car stays tracked and valid
  const r2 = garage.read(out);
  const gan2 = r2.vehicles.find((v) => v.key === '00002011');
  assert.equal(gan2.tracked, true);
  garage._view(new fl.Save(out).text(money.SEC_INV));
  // Removing it again changes nothing
  noop(out, { remove: ['guid:' + vol.guid] });
});

test('PhoneAndStorageRemoval: only personal vehicle is refused', () => {
  // the game never leaves the personal-vehicle list empty: switch cars in the game first
  let b = _make_phone_save([
    { model: 'ganado', storage: 'personal', key: 0x2011, serial: 0xa61d6df1, kids: [TRUNK] },
  ], [0xa61d6df1]);
  b = _retrack(b, { personal: [0xa61d6df1] });
  const gan = garage.read(b).vehicles.find((v) => v.key === '00002011');
  assert.throws(() => garage.apply(b, { remove: ['guid:' + gan.guid] }), T.code('vehicle_active'));
});

test('PhoneAndStorageRemoval: one entry lists become the games empty entry', () => {
  // the impound list's only entry and dc7073fc become all zero, as the game writes them when they name no car
  let b = _make_phone_save([
    { model: 'tulip', storage: 'personal', key: 0x2010, serial: 0x0db71d5f, kids: [TRUNK] },
    { model: 'ganado', storage: 'personal', key: 0x2011, serial: 0xa61d6df1, kids: [TRUNK] },
  ], [0x0db71d5f, 0xa61d6df1]);
  b = _retrack(b, { impound: 0x0db71d5f, one: 0x0db71d5f });
  const tul = garage.read(b).vehicles.find((v) => v.key === '00002010');
  const [out] = garage.apply(b, { remove: ['guid:' + tul.guid] });
  const tr = trackOf(out);
  assert.deepEqual(tr.$0x464def97, [{ $0x044dcf59: 0, $0x8d510c64: 0, $0xe84872f9: false,
    $0xfb5833a9: { $data: '0x0000000000000000' }, [garage.K_TRACK_SERIAL]: 0,
    $0xfd11e25e: 0 }]);
  assert.deepEqual(tr.$0xdc7073fc, [{ $0x285cceca: 0, [garage.K_TRACK_SERIAL]: 0 }]);
  noop(out, { remove: ['guid:' + tul.guid] });
});

// ---------------------------------------------------------------- RealSave
// A whole-save check on each real save (every section present), as the dev test does.
const isEmpty = (x) => !x || ((Array.isArray(x) || typeof x === 'string') && !x.length) || (typeof x === 'object' && !Array.isArray(x) && !Object.keys(x).length);
function setUp(b) {
  const r = garage.read(b);
  const gar = r.vehicles.filter((v) => v.where === 'garage' && v.key);
  const m = r.catalogue.find((c) => !c.owned && c.donor && isEmpty(c.donor.upgrades) && c.tag === 'garage_seen');
  return { b, r, gar, model: m ? m.model : null };
}
// runs fn(self, slot) on each real save that passes want(self); skips the test when none does
function onReal(t, want, why, fn) {
  let n = 0;
  for (const { slot, jsav } of realSaves()) {
    const self = setUp(jsav);
    if (!want(self)) continue;
    fn(self, slot);
    n++;
  }
  if (!n) t.skip(why);
}
const noReal = !hasRealSaves() && 'no real saves on this computer';

test('RealSave: remove changes only the inventory and records', { skip: noReal }, (t) => {
  onReal(t, (x) => x.gar.length > 0, 'no real save with a parked garage car with a record', (self, slot) => {
    const target = self.gar[0];
    const [out, log] = garage.apply(self.b, { remove: [target.key] });
    assert.deepEqual(changed(sections(self.b), sections(out)), new Set([money.SEC_INV, garage.SEC_VEH]), slot);
    const r2 = garage.read(out);
    assert.ok(!r2.vehicles.map((v) => v.key).includes(target.key), slot);
    assert.equal(r2.vehicles.length, self.r.vehicles.length - 1, slot);
    for (const other of self.gar.slice(1)) {                  // every other garage car and its record intact
      assert.ok(r2.vehicles.map((v) => v.key).includes(other.key), slot);
    }
    assert.deepEqual(log.filter((x) => x.step === 'remove').map((x) => x.key), [target.key], slot);
    garage._view(new fl.Save(out).text(money.SEC_INV));
    noop(out, { remove: [target.key] });                      // idempotent
  });
});

test('RealSave: add then remove restores the inventory and records', { skip: noReal }, (t) => {
  // self.model is garage_seen, so auto now writes no record (the game rebuilds the car); ask for the donor record
  // explicitly so this still exercises the record round trip -- add writes the record, remove takes it back out
  onReal(t, (x) => x.model && x.r.spots.some((o) => o.free && !o.experimental), 'no real save with a free garage spot', (self, slot) => {
    const [addout] = garage.apply(self.b, { add: [{ model: self.model, record: 'donor' }] });
    const had = self.r.vehicles.map((x) => x.key);
    const added = garage.read(addout).vehicles.map((v) => v.key).filter((k) => !had.includes(k));
    assert.equal(added.length, 1, slot);
    const [rmout] = garage.apply(addout, { remove: [added[0]] });
    const a = sections(self.b), c = sections(rmout);
    assert.equal(a[money.SEC_INV], c[money.SEC_INV], slot);   // the inventory returns to the exact bytes
    assert.equal(a[garage.SEC_VEH], c[garage.SEC_VEH], slot); // and so do the records
  });
});

test('RealSave: replace puts the model in the freed spot', { skip: noReal }, (t) => {
  onReal(t, (x) => x.gar.length > 0 && x.model, 'no real save with a parked garage car with a record', (self, slot) => {
    const target = self.gar[0];
    const [out, log] = garage.apply(self.b, { replace: [{ key: target.key, model: self.model }] });
    const r2 = garage.read(out);
    assert.ok(!r2.vehicles.map((v) => v.key).includes(target.key), slot);
    assert.equal(r2.vehicles.length, self.r.vehicles.length, slot);   // one out, one in
    const nw = r2.vehicles.filter((v) => v.model === self.model && v.spotId === target.spotId);
    assert.ok(nw.length, `${slot}: the replacement should stand in the freed spot`);
    assert.deepEqual(log.filter((x) => ['remove', 'vehicle'].includes(x.step)).map((x) => x.step), ['remove', 'vehicle'], slot);
    garage._view(new fl.Save(out).text(money.SEC_INV));
  });
});
