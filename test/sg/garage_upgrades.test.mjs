// Port of NotHGM/save-garage tests/test_garage_upgrades.py (GPL-3.0, with the additional terms in NOTICE): experimental
// vehicle upgrades in the Garage (garage.mjs): tag-1 record word list helpers, reading upgrade state on parked cars,
// adding turbo/transmission/nitrous (both inventory child rows and record words), combining a plate edit and upgrades
// on the same car, refusals and idempotency. Synthetic saves only (_make_garage_save is in garagesynth.mjs). Left out:
// nothing; the copyedits half of test_refusals_and_copyedits waits for copyedits (another agent's port).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from './garagesynth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as gd from '../../lib/sg/garagedata.mjs';
import * as money from '../../lib/sg/money.mjs';
import { u32 } from '../../lib/sg/py.mjs';

const exists = (m) => fs.existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url));
const copyedits = exists('copyedits') ? await import('../../lib/sg/copyedits.mjs') : null;
const M32 = 0xffffffff;
const { _make_garage_save } = T;
const gp = { record: T.record };

// ---------------------------------------------------------------- RecordWords
test('RecordWords: append words updates lengths plate offset and crc', () => {
  const raw = gp.record({ plate: 'EN4  76T', words: [0x11111111, 0x22222222], spec: 'chavosxs' });
  assert.deepEqual(garage.record_words(raw), [0x11111111, 0x22222222]);
  const add = [garage.UPGRADES.turbo.word, garage.UPGRADES.nitrous.word];
  const [new_raw, crc] = garage.record_add_words(raw, add);
  assert.equal(new_raw.length, raw.length + 8);
  assert.equal(new_raw.readUInt32LE(0), new_raw.length);
  assert.deepEqual([0, 1, 2, 3].map((i) => new_raw.readUInt32LE(26 + 4 * i)), [1, 4 * 4 + 4, 0, 4]);
  assert.deepEqual(garage.record_words(new_raw), [0x11111111, 0x22222222, add[0], add[1]]);
  assert.deepEqual(garage.record_plate(new_raw), ['garage', 62 + 8, 'EN4  76T']);
  assert.equal(crc, T.crc32(new_raw));
  // Adding the same words again is a no-op
  const [same, same_crc] = garage.record_add_words(new_raw, add);
  assert.deepEqual(same, new_raw);
  assert.equal(same_crc, crc);
});

test('RecordWords: bad tlv1 is rejected', () => {
  const raw = Buffer.from(gp.record());
  raw.writeUInt32LE(2, 26);                             // wrong tag for word stream
  assert.equal(garage.record_words(raw), null);
  assert.throws(() => garage.record_add_words(raw, [0x587b20f4]), T.code('verify_failed'));
});

test('RecordWords: donors match known upgrade words', () => {
  const donors = [...gd.DONORS().values(), ...Object.values(gd.EDITION_CARS()).filter((e) => e.donor).map((e) => e.donor)];
  for (const d of donors) {
    const raw = Buffer.from(d.hex, 'hex');
    const words = garage.record_words(raw);
    assert.notEqual(words, null);
    assert.equal(words.length, d.words);
    const wset = new Set(words);
    if (d.upgrades.includes('nitrous')) assert.ok(wset.has(garage.UPGRADES.nitrous.word));
    if (d.upgrades.includes('03b0dbd7')) assert.ok(wset.has(garage.UPGRADES.turbo.word));
    if (d.upgrades.includes('20d4dd0a')) assert.ok(wset.has(garage.UPGRADES.transmission.word));
  }
});

// ---------------------------------------------------------------- GarageUpgrades
test('read classifies installed blocked placeholder and street', () => {
  const b = _make_garage_save([
    { model: 'chavosxs', spot: 0, key: 0x1001, plate: 'BOB  RU ',
      words: [0x11111111, garage.UPGRADES.nitrous.word],
      kids: [[garage.J('slotid_vmod_chavosxs_base_boost'), garage.UPGRADES.nitrous.item],
        [garage.J('slotid_vmod_chavosxs_base_induction'), 0xdeadbeef]] },
    { model: 'tulip', spot: 1, key: 0x1002, plate: 'EN4  76T', street: true },
    { model: 'comet7', spot: 2, key: 0x1003, plate: 'AR2  28X' },
  ]);
  const r = garage.read(b);
  assert.deepEqual(r.upgrades.supported, ['turbo', 'transmission', 'nitrous']);
  assert.ok(r.upgrades.experimental);
  assert.ok(r.upgrades.tested);

  const by_key = Object.fromEntries(r.vehicles.map((v) => [v.key, v]));
  // Placeholder plate: since 1.51.0 its plate can be set too (not PS5-tested), and upgrades as before
  const c0 = by_key['00001001'];
  assert.equal(c0.plateEdit, true);
  assert.equal(c0.plateTested, false);
  assert.deepEqual([c0.plateWhy, c0.plateState, c0.plate], ['no_plate', 'placeholder', null]);
  assert.equal(c0.upgradeEdit, true);
  assert.deepEqual(c0.upgrades, { installed: ['nitrous'], canAdd: ['transmission'], blocked: ['turbo'] });

  // Street record blocks upgrades; its plate is shown and can be changed (1.51.0, not PS5-tested)
  const c1 = by_key['00001002'];
  assert.deepEqual([c1.plate, c1.plateEdit, c1.plateTested], ['EN4  76T', true, false]);
  assert.equal(c1.upgradeEdit, false);
  assert.equal(c1.upgradeWhy, 'street_record');
  assert.equal(c1.upgrades, null);

  // Stock garage car can take all three
  const c2 = by_key['00001003'];
  assert.equal(c2.upgradeEdit, true);
  assert.deepEqual(c2.upgrades, { installed: [], canAdd: ['turbo', 'transmission', 'nitrous'], blocked: [] });
});

test('apply upgrades and plate together and idempotent', () => {
  const b = _make_garage_save([
    { model: 'chavosxs', spot: 0, key: 0x2001, plate: 'EN4  76T', signed_crc: true },
    { model: 'tulip', spot: 1, key: 0x2002, plate: 'AR2  28X' },
  ]);
  const choice = {
    plates: [{ key: '00002001', from: 'EN4  76T', to: 'LUC IA1' }],
    upgrades: [
      { key: '00002001', add: ['turbo', 'transmission', 'nitrous'] },
      { key: '00002002', add: ['nitrous'] },
    ],
  };
  const [out, log] = garage.apply(b, choice);
  const steps = log.map((e) => e.step);
  assert.ok(steps.includes('plate'));
  assert.equal(steps.filter((x) => x === 'upgrade').length, 2);

  const r = garage.read(out);
  const by_key = Object.fromEntries(r.vehicles.map((v) => [v.key, v]));
  assert.equal(by_key['00002001'].plate, 'LUC  IA1');
  assert.deepEqual(by_key['00002001'].upgrades.installed, ['turbo', 'transmission', 'nitrous']);
  assert.deepEqual(by_key['00002001'].upgrades.canAdd, []);
  assert.deepEqual(by_key['00002002'].upgrades.installed, ['nitrous']);
  assert.deepEqual(by_key['00002002'].upgrades.canAdd, ['turbo', 'transmission']);

  // Check inventory child rows and vehicle record words directly
  const s = new fl.Save(out);
  const v = garage._view(s.text(money.SEC_INV));
  const chavos = v.vehicles.find((row) => u32(row.cols[garage.V_KEY]) === 0x2001);
  const kids = new Set(v.rows.filter((row) => row.parent_guid === chavos.guid).map((row) => `${row.slot},${row.item},${row.qty},${row.eq}`));
  for (const uid of garage.UPGRADE_ORDER) {
    const u = garage.UPGRADES[uid];
    assert.ok(kids.has(`${garage.J(`slotid_vmod_chavosxs_base_${u.slot}`)},${u.item},1,false`), uid);
  }

  // Signed CRC stayed signed
  const recs = fl.payload(s.text(garage.SEC_VEH), garage.SEC_VEH)[garage.K_RECORDS];
  const rec0 = recs.find((x) => u32(x[garage.K_REC_ID]) === 0x2001);
  const raw0 = Buffer.from(rec0[garage.K_REC_BYTES].$data);
  assert.equal(u32(rec0[garage.K_REC_CRC]), T.crc32(raw0));

  // Re-applying the same upgrades changes nothing
  const [out2, log2] = garage.apply(out, { upgrades: choice.upgrades });
  assert.equal(out2, out);
  assert.deepEqual(log2, []);
});

test('refusals and copyedits', async (t) => {
  const b = _make_garage_save([
    { model: 'chavosxs', spot: 0, key: 0x3001,
      kids: [[garage.J('slotid_vmod_chavosxs_base_boost'), 0xdeadbeef]] },
    { model: 'tulip', spot: 1, key: 0x3002, street: true },
  ]);
  for (const bad_name of ['engine', 'brakes', 'suspension', 'armour', 'kers']) {
    assert.throws(() => garage.apply(b, { upgrades: [{ key: '00003001', add: [bad_name] }] }), T.code('not_supported_yet'), bad_name);
  }
  assert.throws(() => garage.apply(b, { add: [{ model: '16186345', upgrades: ['nitrous'] }] }), T.code('not_supported_yet'));
  assert.throws(() => garage.apply(b, { upgrades: [{ key: '00003001', add: ['wings'] }] }), T.code('bad_request'));
  assert.throws(() => garage.apply(b, { upgrades: [{ key: '00003001', add: ['nitrous'] }] }), T.code('slot_in_use'));
  assert.throws(() => garage.apply(b, { upgrades: [{ key: '00003002', add: ['nitrous'] }] }), T.code('read_only'));
  assert.throws(() => garage.apply(b, { upgrades: [{ key: '00009999', add: ['nitrous'] }] }), T.code('stale_item'));

  // copyedits counts parked-car upgrades but doesn't copy them to another save (like plates)
  await t.test('copyedits', { todo: copyedits ? false : 'needs copyedits' }, () => {
    const edits = { garage: { upgrades: [{ key: '00003001', add: ['turbo', 'transmission'] }] } };
    assert.equal(copyedits.count(edits), 2);
    const skipped = [];
    assert.deepEqual(copyedits._garage(b, edits.garage, skipped), {});
  });
});

test('installed parts and upgrade metadata', () => {
  const b = _make_garage_save([
    { model: 'ganado', spot: 0, key: 0x4001, plate: 'EN4  76T',
      words: [0x11111111, garage.UPGRADES.turbo.word],
      kids: [
        [garage.S_TRUNK, garage.TRUNK_ITEM.get(4)],
        [garage.S_REGISTRATION, 0x11111111],
        [garage.J('slotid_vmod_ganado_base_induction'), garage.UPGRADES.turbo.item],
        [garage.J('slotid_vmod_ganado_base_exhaust'), 0x8b6e3a02],
        [garage.J('slotid_vmod_ganado_base_spoiler'), 0xbc77d50a],
        [garage.J('slotid_vmod_ganado_base_manufacturer_window_tints'), 0x12345678],
        [garage.J('slotid_vmod_ganado_base_rims'), 0xd9c6cd24],
        [0xdeadbeef, 0x22222222],                       // unknown slot ignored
      ] },
    { model: 'comet7', spot: 1, key: 0x4002, plate: 'AR2  28X' },
  ]);
  const r = garage.read(b);
  for (const item of r.upgrades.items) {
    assert.ok('category' in item);
    assert.ok(item.detail);
  }
  const by_key = Object.fromEntries(r.vehicles.map((v) => [v.key, v]));
  // Excludes trunk, registration, unknown slots, and writable upgrade slots (induction/turbo)
  assert.deepEqual(by_key['00004001'].installedParts, ['Exhaust', 'Spoiler', 'Window tint', 'Rims']);
  assert.deepEqual(by_key['00004002'].installedParts, []);
});
