// Port of NotHGM/save-garage tests/test_garage_plates.py (GPL-3.0, with the additional terms in NOTICE): plates in the
// Garage (garage.mjs; built on NexusRisen's pull request #38 and HelloMoon-1's pull request #41): the record layout every
// game-written record has, the plate TLV and its two forms, the placeholder the game writes when it holds no plate, the
// plates a player may write and how they are laid out (two halves of up to 3 either side of the state emblem, a short
// half padded at its end, as the game writes its plates), the refusals, Save Garage's own plate SAV  GAR on a donor
// record and another plate instead, and the in-place change of a record's plate and CRC-32. Synthetic records only
// (record() and section() are in garagesynth.mjs). Python bytes plates are latin1 strings here, so a Python str where
// bytes belong (the wrong type) is a Buffer. Left out: EveryCar.test_the_page and PageBoxes (save-garage's own
// ui/app.js, the latter run under node by subprocess; Savit's page is its own).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from './garagesynth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as gd from '../../lib/sg/garagedata.mjs';
import { u32, loads } from '../../lib/sg/py.mjs';

const M32 = 0xffffffff;
const { record, section } = T;
const crc32 = T.crc32;
const u32le = (x) => { const b = Buffer.alloc(4); b.writeUInt32LE(x >>> 0); return b; };
const formPlate = (p) => [p[0], p[2]];                  // record_plate(raw)[::2]
const L = (s) => Buffer.from(s, 'latin1');
const repr = (t) => (typeof t === 'string' ? JSON.stringify(t) : Buffer.isBuffer(t) ? `b${JSON.stringify(t.toString('latin1'))}` : JSON.stringify(t) ?? String(t));

// ---------------------------------------------------------------- Layout
test('Layout: garage and street forms', () => {
  const raw = record();
  assert.deepEqual(garage.record_tlvs(raw), [[7, 42 + 8 + 12, 8, 0]]);
  assert.deepEqual(garage.record_plate(raw), ['garage', 62, 'EN4  76T']);
  const [form, , p] = garage.record_plate(record({ street: true }));
  assert.deepEqual([form, p], ['street', 'EN4  76T']);
});

test('Layout: other layouts are not read', () => {
  const raw = record();
  assert.equal(garage.record_tlvs(Buffer.concat([raw.subarray(0, 4), u32le(1), raw.subarray(8)])), null);   // 0, 10, 1 after the length
  assert.equal(garage.record_tlvs(Buffer.concat([u32le(raw.length + 4), raw.subarray(4), Buffer.alloc(4)])), null);   // bytes after the end
  assert.equal(garage.record_tlvs(raw.subarray(0, -12)), null);                                // no end marker
  assert.equal(garage.record_tlvs(Buffer.concat([raw.subarray(0, -4), u32le(1)])), null);      // the end marker's last word 1
  let bad = Buffer.from(raw);
  bad.writeUInt32LE(12, 50);                                                                   // tag 12
  assert.equal(garage.record_tlvs(bad), null);
  bad = Buffer.from(raw);
  bad.writeUInt32LE(900, 54);                                                                  // a TLV past the end
  assert.equal(garage.record_tlvs(bad), null);
  const two = record({ plate: 'EN4  76T'.repeat(2) });                                         // a 16-byte plate TLV
  assert.equal(garage.record_plate(two), null);
});

// ---------------------------------------------------------------- Plates
test('Plates: text of the bytes', () => {
  assert.equal(garage.plate_text('EN4  76T'), 'EN4  76T');
  assert.equal(garage.plate_text('J26 4B7 '), 'J26 4B7');
  assert.equal(garage.plate_text('VBFIGHTR'), 'VBFIGHTR');
  assert.equal(garage.plate_text('AB   CDE'), 'AB   CDE');
  assert.equal(garage.plate_text('ABC  DE '), 'ABC  DE');
  for (const b8 of ['BOB  RU\0', 'BOB  RU ', '        ', '\0'.repeat(8), 'ab   cd ', 'A-B     ']) {
    assert.equal(garage.plate_text(b8), null, JSON.stringify(b8));
  }
});

test('Plates: the game layout', () => {
  // 3, the two positions under the state emblem, 3: the game's registrations and vanity plates as they are
  for (const t of ['EN4  76T', 'AR2  28X', 'ZR0  FKS', 'MTW  VC8', 'TH3  0VH', 'M0V  E1T', 'N9C  T4M']) {
    assert.equal(garage.plate_bytes(t), t);
    assert.equal(garage.plate_text(garage.plate_bytes(t)), t);
  }
  assert.deepEqual([garage.PLATE_LEN, garage.PLATE_HALF, garage.PLATE_GAP], [8, 3, 2]);
  assert.equal(garage.plate_layout('EN4', '76T'), 'EN4  76T');
});

test('Plates: the halves a player writes', () => {
  // the halves with spaces between them, the plate as read() shows it, or up to 6 without a space: a spaceless
  // plate fills the RIGHT half first, so its last up-to-3 characters go right of the emblem (the left may be short)
  for (const [t, halves, b8] of [['NZT EST', ['NZT', 'EST'], 'NZT  EST'], ['NZT  EST', ['NZT', 'EST'], 'NZT  EST'],
    ['NZT     EST', ['NZT', 'EST'], 'NZT  EST'], ['NZTEST', ['NZT', 'EST'], 'NZT  EST'],
    ['HGM TST', ['HGM', 'TST'], 'HGM  TST'], ['J26 4B7', ['J26', '4B7'], 'J26  4B7'],
    ['ABC123', ['ABC', '123'], 'ABC  123'], ['ABCDE', ['AB', 'CDE'], 'AB   CDE'],
    ['HGM67', ['HG', 'M67'], 'HG   M67']]) {
    assert.deepEqual(garage.plate_halves(t), halves, t);
    assert.equal(garage.plate_bytes(t), b8, t);
    assert.notEqual(garage.plate_bytes(t)[7], ' ', t);   // position 8 filled, so GTA VI keeps the plate
  }
});

test('Plates: a short half is the left one and the right stays full', () => {
  // a player's short half is the LEFT one (it starts at position 1, padded to the emblem); the RIGHT half is always
  // a full 3, so position 8 is never blank and GTA VI keeps the plate (a spaceless plate fills the right half first)
  for (const [t, b8] of [['AB CDE', 'AB   CDE'], ['A CDE', 'A    CDE'], ['A BCD', 'A    BCD'], ['ABCD', 'A    BCD'],
    ['ABCDE', 'AB   CDE'], ['AB   CDE', 'AB   CDE'], ['HGM TST', 'HGM  TST']]) {
    assert.equal(garage.plate_bytes(t), b8, t);
    const got = garage.plate_bytes(t);
    assert.equal(got.slice(3, 5), '  ', t);                                  // the emblem's two positions stay blank
    assert.notEqual(got.slice(0, 1), ' ', t);                                // the first position is never blank
    assert.notEqual(got[7], ' ', t);                                         // position 8 is filled, so the game keeps it
    assert.equal(garage.plate_bytes(garage.plate_text(got)), got, t);        // read back and written again: the same
  }
  assert.equal(garage.plate_layout('RU', ''), 'RU      ');
  assert.equal(garage.plate_layout('BOB', 'RU'), 'BOB   RU');                // a short right half ends at position 8
});

test('Plates: a short right half ends at the last position', () => {
  // #161: a right half of 1 or 2 is right-aligned, so position 8 is filled and the game keeps the plate, as the
  // game's own 1010 Cheetah plate "10    10" (word ab5d5d22) and a Vitello's "2F    2F" on a PS5 Pro (6 Dec 2026)
  for (const [t, b8] of [['2F 2F', '2F    2F'], ['2F    2F', '2F    2F'], ['10 10', '10    10'], ['ABC DE', 'ABC   DE'],
    ['AB CD', 'AB    CD'], ['A B', 'A      B'], ['HGM 67', 'HGM   67'], ['LUC 1', 'LUC    1'],
    ['0 0', '0      0'], ['ABC   DE', 'ABC   DE']]) {
    const got = garage.plate_bytes(t);
    assert.equal(got, b8, t);
    assert.equal(got.slice(3, 5), '  ', t);
    assert.notEqual(got[7], ' ', t);
    assert.equal(garage.plate_bytes(garage.plate_text(got)), got, t);
  }
  assert.deepEqual(garage.plate_halves('2F 2F'), ['2F', '2F']);
});

test('Plates: a block across the emblem', () => {
  // #161: 7 or 8 characters without a space are one block ending at position 8, the emblem over positions 4 and 5
  // (a Comet S2 written PARTYGRL showed all 8 letters on a PS5 Pro, 6 Dec 2026; the game writes 47936504, GTCH0PP4)
  for (const [t, halves, b8] of [['PARTYGRL', ['PAR', 'TYGRL'], 'PARTYGRL'], ['VBFIGHTR', ['VBF', 'IGHTR'], 'VBFIGHTR'],
    ['47936504', ['479', '36504'], '47936504'], ['PARTYGR', ['PAR', 'TYGR'], ' PARTYGR'],
    [' PARTYGR', ['PAR', 'TYGR'], ' PARTYGR'], ['ABCDEFG', ['ABC', 'DEFG'], ' ABCDEFG']]) {
    assert.deepEqual(garage.plate_halves(t), halves, t);
    assert.equal(garage.plate_bytes(t), b8, t);
    assert.equal(garage.plate_bytes(garage.plate_text(b8)), b8, t);         // read() shows it, written again: same
  }
  assert.equal(garage.plate_layout('PA', 'RTYGR'), ' PARTYGR');              // the page's halves of a block of 7
});

test('Plates: refusals', () => {
  const cases = {
    plate_characters: ['nzt est', 'Nzt', 'NZT-EST', 'A.B', 'ÄB', 'Ａ1', 'AB\tCD', 'AB\nCD', 'AB_CD', 'AB/CD'],
    plate_too_long: ['LUCIA 1', 'ABCD EF', 'AB CDEF', 'A BCDE', 'PARTYGRLS', 'ABCDEFGHI', 'PAR TYGRL', 'PARTY GRL'],
    // nothing left of the emblem (3 or fewer without a space), and the placeholder's own halves in any layout
    bad_plate: ['ABC', 'AB', 'A', 'BOB RU', 'BOB  RU', 'BOB   RU',
      '', ' ', '  ', ' AB', 'AB ', ' AB CD', 'AB CD ', 'A B C', 'AB CD EF', '  PARTYG', ' PARTYGRL',
      ' PARTY G', 'PARTYGR ',
      7, null, L('AB'), ['AB', 'CD'], { left: 'AB' }],
  };
  for (const [code, texts] of Object.entries(cases)) {
    for (const t of texts) assert.throws(() => garage.plate_bytes(t), T.code(code), repr(t));
  }
});

test('Plates: only the game characters', () => {
  assert.equal(garage.PLATE_CHARS, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
  for (const c of garage.PLATE_CHARS) {                                      // every game character is accepted in a plate
    assert.equal(garage.plate_bytes('A ' + c.repeat(3)), 'A    ' + c.repeat(3));
  }
  for (let i = 0x20; i < 0x7f; i++) {
    const c = String.fromCharCode(i);
    if (!garage.PLATE_CHARS.includes(c) && c !== ' ') assert.throws(() => garage.plate_bytes('A' + c), T.code('plate_characters'), c);
  }
});

test('Plates: the default plate', () => {
  // Save Garage's own: 3 + 3 in the game's layout, letters only (so never one of the game's registrations, which
  // are letter, letter, digit, digit, digit, letter), and not the donors' old SGARAGE
  assert.equal(garage.DONOR_PLATE, 'SAV  GAR');
  assert.equal(garage.DONOR_BYTES, 'SAV  GAR');
  assert.equal(garage.plate_bytes(garage.DONOR_PLATE), garage.DONOR_BYTES);
  assert.equal(garage.plate_text(garage.DONOR_BYTES), garage.DONOR_PLATE);
  assert.ok(/^[A-Za-z]+$/.test(garage.DONOR_BYTES.slice(0, 3)) && /^[A-Za-z]+$/.test(garage.DONOR_BYTES.slice(5)) && garage.DONOR_BYTES.slice(3, 5) === '  ');
});

test('Plates: every donor takes a plate', () => {
  const donors = [...gd.DONORS().values(), ...Object.values(gd.EDITION_CARS()).filter((e) => e.donor).map((e) => e.donor)];
  assert.equal(donors.length, 59);
  for (const d of donors) {
    const tpl = Buffer.from(d.hex, 'hex');
    const [form, off, p] = garage.record_plate(tpl);
    assert.deepEqual([form, p], ['garage', 'SGARAGE ']);                    // the template's plate is never written
    const [raw0, crc0] = garage._donor_raw(d);
    assert.deepEqual(raw0, Buffer.concat([tpl.subarray(0, off), L('SAV  GAR'), tpl.subarray(off + 8)]));
    assert.equal(crc0, crc32(raw0));
    assert.deepEqual(garage.record_plate(raw0), ['garage', off, 'SAV  GAR']);
    const [raw, crc] = garage._donor_raw(d, garage.plate_bytes('LUC 123'));
    assert.deepEqual(raw, Buffer.concat([tpl.subarray(0, off), L('LUC  123'), tpl.subarray(off + 8)]));
    assert.equal(crc, crc32(raw));
    // Python: b'SHORT', b'TOO LONG!' and the str 'LUC  1  ' (8 long but not bytes): here the str is the Buffer
    for (const bad of ['SHORT', 'TOO LONG!', L('LUC  1  ')]) {
      assert.throws(() => garage._donor_raw(d, bad), T.code('verify_failed'), repr(bad));
    }
  }
});

// ---------------------------------------------------------------- InPlace
test('InPlace: only the plate and the crc change', () => {
  const a = record(), c = record({ plate: 'N9C  T4M', words: [5, 6, 7] });
  let signed = null;                                                         // written signed: negative
  for (let e = 0; e < 64 && signed === null; e++) { const r = record({ plate: 'TH3  0VH', end: e }); if (crc32(r) & 0x80000000) signed = r; }
  const recs = [[0x958e300a, crc32(a), a], [0x11111111, crc32(c), c], [0x22222222, garage._s32(crc32(signed)), signed]];
  const t = section(recs);
  const old = fl.payload(t, garage.SEC_VEH)[garage.K_RECORDS];
  const plan = [{ index: 0, offset: 62, old: 'EN4  76T', new: garage.plate_bytes('LUC IA1') },
    { index: 2, offset: 62, old: 'TH3  0VH', new: garage.plate_bytes('VVC 155') }];
  const t2 = garage._write_plates(t, old, plan);
  const nw = fl.payload(t2, garage.SEC_VEH)[garage.K_RECORDS];
  assert.deepEqual(nw[1], old[1]);
  [recs[0], recs[2]].forEach(([rid, , raw], i) => {
    const p = plan[i];
    const r = nw[p.index];
    const b = Buffer.from(r[garage.K_REC_BYTES].$data);
    assert.deepEqual(b, Buffer.concat([raw.subarray(0, 62), L(p.new), raw.subarray(70)]));
    assert.equal(u32(r[garage.K_REC_CRC]), crc32(b));
    assert.equal(r[garage.K_REC_ID], rid);
  });
  assert.ok(nw[0][garage.K_REC_CRC] >= 0);                                   // unsigned, as the game writes it
  assert.ok(old[2][garage.K_REC_CRC] < 0);                                   // a CRC a save writes signed stays signed
  assert.equal(nw[2][garage.K_REC_CRC], garage._s32(crc32(Buffer.from(nw[2][garage.K_REC_BYTES].$data))));
  const rest = (x) => x.replaceAll(' ', '');
  const digits = (s) => [...L(s)].reduce((n, x) => n + String(x).length, 0);
  assert.equal(rest(t2).length - rest(t).length, String(nw[0][garage.K_REC_CRC]).length - String(old[0][garage.K_REC_CRC]).length
    + String(nw[2][garage.K_REC_CRC]).length - String(old[2][garage.K_REC_CRC]).length
    + digits('LUC  IA1VVC  155') - digits('EN4  76TTH3  0VH'));
  loads(t2);
});

test('InPlace: a changed record is refused', () => {
  const a = record();
  const t = section([[1, crc32(a), a]]);
  const old = fl.payload(t, garage.SEC_VEH)[garage.K_RECORDS];
  assert.throws(() => garage._write_plates(t, old, [{ index: 0, offset: 62, old: 'XXXXXXXX', new: 'LUC  IA1' }]), T.code('verify_failed'));
});

// ---------------------------------------------------------------- AddedCarPlate
// A car the Garage adds carries its plate in the donor record it writes (the one place a plate lives). The game
// re-rolls that plate on the first phone summon (see the module notes), so this only checks the bytes the save holds.
const base = () => section([[0x958e300a, crc32(record()), record()]]);    // a Vehicles section with one record

test('AddedCarPlate: a named plate goes into the added car record', () => {
  const d = gd.DONORS().get(0x2ea68690);                                     // the Rhino donor
  const key = 0x1a2b3c4d;
  const t = garage._write_records(base(), [[key, d, garage.plate_bytes('HGM TST')]]);
  const recs = fl.payload(t, garage.SEC_VEH)[garage.K_RECORDS];
  assert.equal(recs.length, 2);                                              // the base record plus the added one
  const r = recs[1];
  const raw = Buffer.from(r[garage.K_REC_BYTES].$data);
  const [form, , pb] = garage.record_plate(raw);
  assert.equal(u32(r[garage.K_REC_ID]), key);
  assert.deepEqual([form, pb], ['garage', 'HGM  TST']);                      // the game's 3 + 2 + 3 layout
  assert.equal(garage.plate_text(pb), 'HGM  TST');
  assert.equal(u32(r[garage.K_REC_CRC]), crc32(raw));
  loads(t);
});

test('AddedCarPlate: an added car without a plate gets save garages own', () => {
  const d = gd.DONORS().get(0x2ea68690);
  const t = garage._write_records(base(), [[0x44445555, d, null]]);
  const raw = Buffer.from(fl.payload(t, garage.SEC_VEH)[garage.K_RECORDS][1][garage.K_REC_BYTES].$data);
  assert.deepEqual(formPlate(garage.record_plate(raw)), ['garage', garage.DONOR_BYTES]);
  assert.equal(garage.plate_text(garage.DONOR_BYTES), garage.DONOR_PLATE);
});

test('AddedCarPlate: a bad plate for an added car is refused', () => {
  const d = gd.DONORS().get(0x2ea68690);
  assert.throws(() => garage._write_records(base(), [[0x66667777, d, 'TOO LONG!']]), T.code('verify_failed'));
});

// ---------------------------------------------------------------- SpecialVehicles
// The Experimental special-vehicle set: a curated, opt-in list, each with a donor record so it can be delivered the
// way the Rhino Tank was (issue #45).
test('SpecialVehicles: the list builds and every entry has a record source', () => {
  assert.ok(garage.SPECIAL_VEHICLES.length);
  assert.equal(new Set(garage.SPECIAL_VEHICLES).size, garage.SPECIAL_VEHICLES.length);   // no duplicates
  for (const mh of garage.SPECIAL_VEHICLES) {
    const h = T.hex8(mh);
    assert.ok(garage.MODELS().has(mh), h);                                   // a known, addable model
    assert.ok(garage.MODELS().get(mh).item, h);                              // has its own spec-item id
    assert.equal(garage.MODELS().get(mh).tag, 'garage_unseen', h);
    const d = garage._donor(mh, false);                                      // a curated donor record or a native stock build
    assert.notEqual(d, null, h);
    const [raw, crc] = garage._record_raw_bytes(d);                          // writes a valid garage-form record
    assert.deepEqual(formPlate(garage.record_plate(raw)), ['garage', garage.DONOR_BYTES], h);
    assert.equal(crc, crc32(raw), h);
    assert.equal(garage._record_mode({ model: mh, edition: false, record: 'donor' }), 'donor', h);
  }
});

test('SpecialVehicles: ps5 tested specials are a subset', () => {
  // Rhino Tank, Brigade, '20 Marshall and '92 Patriot are PS5-confirmed (they list in ScooterBrothers and are callable).
  assert.deepEqual(new Set(garage.SPECIAL_PS5_TESTED), new Set([0x2ea68690, 0x5a9ec131, 0x49863e9c, 0xd80f4a44]));
  assert.ok([...garage.SPECIAL_PS5_TESTED].every((x) => garage.SPECIAL_VEHICLES.includes(x)));
});

test('SpecialVehicles: patriot is a special vehicle with a native stock build', () => {
  // the '92 Patriot (patriot3): a PS5 Pro delivered it from a donor record, called with the phone's vehicle app
  const mh = 0xd80f4a44;
  assert.equal(garage.MODELS().get(mh).name, 'patriot3');
  assert.ok(garage.SPECIAL_VEHICLES.includes(mh));
  assert.ok(garage.SPECIAL_PS5_TESTED.has(mh));
  const d = garage._donor(mh, false);
  assert.deepEqual([d.kind, d.source], ['stock', 'native']);
  const [raw] = garage._record_raw_bytes(d, garage.plate_bytes('PAT IOT'));
  assert.deepEqual(formPlate(garage.record_plate(raw)), ['garage', 'PAT  IOT']);
});

test('SpecialVehicles: ridgway is a special vehicle built from the game configuration', () => {
  // the Hauners Ridgway (ridgway, Military): no save or garagestock build holds one, so its record is the game's
  // own configuration 0 (GAME_STOCK, source 'gamedata'). It is curated into SPECIAL_VEHICLES and so, unlike an
  // ordinary game-config build, is offered as owned rather than experimental-only; no PS5 has shown it yet.
  const mh = 0x45990315;
  assert.deepEqual([garage.MODELS().get(mh).name, garage.MODELS().get(mh).class], ['ridgway', 'Military']);
  assert.equal(garage.MODELS().get(mh).item, 0xefd24926);
  assert.ok(garage.SPECIAL_VEHICLES.includes(mh));
  assert.ok(!garage.SPECIAL_PS5_TESTED.has(mh));
  assert.ok(garage.CALLABLE().has(mh));                                      // Military: callable from ScooterBrothers
  const d = garage._donor(mh, false);
  assert.deepEqual([d.kind, d.source, d.spec], ['stock', 'gamedata', 0xe1e5b6cf]);
  assert.equal(garage._gamebuild_gated(mh, d), false);                       // curated special: not held behind experimental
  assert.equal(garage._record_mode({ model: mh, edition: false, record: 'auto' }), 'donor');
  const [raw, crc] = garage._record_raw_bytes(d, garage.plate_bytes('HAU NER'));
  assert.deepEqual(formPlate(garage.record_plate(raw)), ['garage', 'HAU  NER']);
  assert.equal(crc, crc32(raw));
});

test('SpecialVehicles: ridgway adds owned registered and plated without experimental', () => {
  // added to a free spot without "experimental": true, it parks as a registered, plate-bearing garage car that
  // round-trips through read() - owned, a record of its own, no tracker and no red tag
  const b = T._make_garage_save([]);
  const [mode, out, n_recs, nv] = T._add_rows(b, '45990315', { experimental: false, plate: 'HAU NER' });
  assert.deepEqual([mode, n_recs], ['donor', 1]);
  assert.equal(nv.cols[garage.V_BITS], garage.PARKED_BITS);
  assert.ok(!(nv.cols[garage.V_BITS] & garage.TAG_BIT));
  const r = garage.read(out);
  const cars = r.vehicles.filter((v) => v.model === '45990315');
  assert.equal(cars.length, 1);
  const c = cars[0];
  assert.deepEqual([c.where, c.record, c.plate], ['garage', true, 'HAU  NER']);
  assert.ok(!(c.tracked || c.tagged));
  assert.ok(c.ownerEdit);
  const cat = r.catalogue.find((x) => x.model === '45990315');
  assert.ok(cat.owned && cat.special && cat.callable);
  assert.ok(r.special.some((x) => { try { assert.deepEqual(x, { model: '45990315', tested: false }); return true; } catch { return false; } }));
});

test('SpecialVehicles: pulsebike is a drivable special bike added like any car', () => {
  // the Pulsebike (Papa Audacity's rocket bike from "The Unknown Stuntman"): a Bikes-class special with its own
  // native garagestock build, so it adds with a record and takes a plate, no experimental needed. Not PS5-tested,
  // and flagged crash-prone so its card carries the keep-a-backup warning.
  const mh = 0x0535315e;
  const m = garage.MODELS().get(mh);
  assert.deepEqual([m.name, m.class], ['pulsebike', 'Bikes']);
  assert.ok(garage.SPECIAL_VEHICLES.includes(mh));
  assert.ok(!garage.SPECIAL_PS5_TESTED.has(mh));                             // no console has shown it yet
  assert.ok(garage.CRASH_WARN_MODELS.has(mh));                               // keep-a-backup warning rides this
  const d = garage._donor(mh, false);
  assert.deepEqual([d.kind, d.source], ['stock', 'native']);
  // its record carries a plate laid out the usual way (two halves either side of the state emblem)
  const [raw] = garage._record_raw_bytes(d, garage.plate_bytes('ROCKET'));
  assert.deepEqual(formPlate(garage.record_plate(raw)), ['garage', 'ROC  KET']);
});

test('SpecialVehicles: pulsebike adds and round trips without experimental', () => {
  const b = T._make_garage_save([]);                                         // all spots free
  const [mode, out, n_recs] = T._add_rows(b, '0535315e', { experimental: false, plate: 'ROCKET' });
  assert.deepEqual([mode, n_recs], ['donor', 1]);                            // built with its native stock record
  const parked = garage.read(out).vehicles.filter((v) => v.model === '0535315e');
  assert.equal(parked.length, 1);
  const pb = parked[0];
  // parked in a garage, registered, no tracker, no red tag, owner editable, plate as written
  assert.deepEqual([pb.where, pb.record, pb.tracked, pb.tagged, pb.ownerEdit, pb.plate],
    ['garage', true, false, false, true, 'ROC  KET']);
});

// ---------------------------------------------------------------- EveryCar
// 1.51.0 (NeoK182: "most of my cars didn't even show a plate ... the couple that did show plates I couldn't edit.
// Clicking customize didn't bring it up"): every car shows the plate its record holds and what kind it is, and a
// parked car with the game's placeholder (BOB  RU) or a street-form record can be given a plate too, marked as not
// tested on a PS5, written the same way: the 8 bytes and the CRC-32.
const everySave = () => T._make_garage_save([
  { model: 'chavosxs', spot: 0, key: 0x5001, plate: 'BOB  RU\0' },
  { model: 'tulip', spot: 1, key: 0x5002, plate: 'BN8  21X', street: true },
  { model: 'comet7', spot: 2, key: 0x5003, plate: 'AR2  28X' },
]);
const carsOf = (b) => Object.fromEntries(garage.read(b).vehicles.map((v) => [v.key, v]));

test('EveryCar: read', () => {
  const cars = carsOf(everySave());
  assert.deepEqual(['00005001', '00005002', '00005003'].map((k) => [cars[k].plate, cars[k].plateState, cars[k].plateEdit, cars[k].plateTested, cars[k].plateWhy]),
    [[null, 'placeholder', true, false, 'no_plate'], ['BN8  21X', 'set', true, false, 'street_record'],
      ['AR2  28X', 'set', true, true, null]]);
});

test('EveryCar: a placeholder car takes a plate', () => {
  const b = everySave();
  const [out, log] = garage.apply(b, { plates: [{ key: '00005001', from: '', to: 'AB CDE' }] });
  const cars = carsOf(out);
  assert.deepEqual([cars['00005001'].plate, cars['00005001'].plateState, cars['00005001'].plateTested], ['AB   CDE', 'set', true]);
  assert.deepEqual(log.map((e) => e.step), ['plate']);
  // applying again changes nothing; a stale "from" is refused
  assert.equal(garage.apply(out, { plates: [{ key: '00005001', from: '', to: 'AB CDE' }] })[0], out);
  assert.throws(() => garage.apply(b, { plates: [{ key: '00005001', from: 'XYZ  123', to: 'AB CDE' }] }), T.code('stale_item'));
});

test('EveryCar: a street record takes a plate in place', () => {
  const b = everySave();
  const [out] = garage.apply(b, { plates: [{ key: '00005002', from: 'BN8  21X', to: 'SG1 TST' }] });
  const cars = carsOf(out);
  assert.deepEqual([cars['00005002'].plate, cars['00005002'].plateWhy], ['SG1  TST', 'street_record']);
  const r0 = T.recs(b), r1 = T.recs(out);
  for (let i = 0; i < Math.min(r0.length, r1.length); i++) {
    const a = r0[i], c = r1[i];
    const raw0 = T.rawOf(a), raw1 = T.rawOf(c);
    if (u32(a[garage.K_REC_ID]) !== 0x5002) {
      assert.deepEqual(a, c);
      continue;
    }
    const p0 = garage.record_plate(raw0), p1 = garage.record_plate(raw1);
    assert.deepEqual([p1[0], p1[1], p1[2]], ['street', p0[1], 'SG1  TST']);
    assert.deepEqual(Buffer.concat([raw1.subarray(0, p0[1]), raw1.subarray(p0[1] + 8)]),
      Buffer.concat([raw0.subarray(0, p0[1]), raw0.subarray(p0[1] + 8)]));   // only the plate's 8 bytes
    assert.equal(u32(c[garage.K_REC_CRC]), crc32(raw1));
  }
});

test('EveryCar: plate text and state', () => {
  assert.equal(garage.plate_text('ABC  DE\0'), 'ABC  DE');                   // a NUL pad, as the placeholder has
  assert.equal(garage.plate_text('A\0C  DEF'), null);                        // a NUL inside is no plate
  assert.deepEqual(['BOB  RU\0', 'BOB  RU ', 'EN4  76T', 'ab   cd ', null].map((x) => garage.plate_state(x)),
    ['placeholder', 'placeholder', 'set', null, null]);
});
