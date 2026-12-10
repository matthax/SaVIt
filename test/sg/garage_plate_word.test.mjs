// Port of NotHGM/save-garage tests/test_garage_plate_word.py (GPL-3.0, with the additional terms in NOTICE): PLATE
// WORD: a plate_text part word in a record's tag-1 list overrides the tag-7 plate in the game, so every plate Save Garage
// writes also takes those words out of that record (and leaves records whose plate it doesn't set alone). Left out:
// nothing. Synthetic saves only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from './garagesynth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as g from '../../lib/sg/garage.mjs';
import * as gd from '../../lib/sg/garagedata.mjs';
import * as gs from '../../lib/sg/garagestock.mjs';
import * as gl from '../../lib/sg/garagelooks.mjs';
import * as gpl from '../../lib/sg/garageplates.mjs';
import { u32 } from '../../lib/sg/py.mjs';

const { _make_garage_save } = T;
const TURBO = g.UPGRADES.turbo;
const WORD = 0x8ef0e7d4;                                // "BN8  21X"
const OTHER = 0x8cb3fb2d;                               // "ID9  16C"
const PLAIN = [0x11111111, 0x22222222];

function record(s, key) {
  const recs = fl.payload(s.text(g.SEC_VEH), g.SEC_VEH)[g.K_RECORDS];
  return recs.find((r) => u32(r[g.K_REC_ID]) === parseInt(key, 16));
}
const raw_of = (b, key) => g._record_raw(record(new fl.Save(b), key));
const vehicle = (b, key) => g.read(b).vehicles.find((c) => c.key === key);
const formPlate = (p) => [p[0], p[2]];                  // record_plate(raw)[::2]
const intersects = (words, set) => words.some((w) => set.has(w));

test('the word list', () => {
  assert.equal(gpl.PLATE_TEXT_SLOT, 0xa622a940);
  assert.equal(gpl.PLATE_TEXT_WORDS().size, 923);
  for (const w of [WORD, OTHER, 0x99bdf265]) assert.ok(gpl.PLATE_TEXT_WORDS().has(w), w.toString(16));
  assert.ok([...gpl.PLATE_TEXT_WORDS()].every((w) => typeof w === 'number' && Number.isInteger(w) && w > 0 && w < 2 ** 32));
});

test('read shows the plate word', () => {
  const b = _make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001, words: [...PLAIN, WORD] },
    { model: 'comet7', spot: 1, key: 0x1002, words: PLAIN },
    { model: 'tulip', spot: 2, key: 0x1003, words: [OTHER], street: true }]);
  const out = g.read(b);
  assert.equal(out.problem, null);
  const words = Object.fromEntries(out.vehicles.map((c) => [c.key, c.plateWord]));
  assert.deepEqual(words, { '00001001': '8ef0e7d4', '00001002': null, '00001003': '8cb3fb2d' });
});

test('in place edit drops the word', () => {
  const b = _make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001, plate: 'BN8  21X',
    words: [0x11111111, WORD, TURBO.word, 0x22222222] },
  { model: 'comet7', spot: 1, key: 0x1002, plate: 'AR2  28X', words: [...PLAIN, OTHER] }]);
  const before = raw_of(b, '00001001');
  const [out, log] = g.apply(b, { plates: [{ key: '00001001', from: 'BN8  21X', to: 'GT3 RSS' }] });
  const raw = raw_of(out, '00001001');                  // _record_raw checks the CRC-32 too
  assert.notEqual(raw, null);
  assert.deepEqual(g.record_words(raw), [0x11111111, TURBO.word, 0x22222222]);
  assert.equal(raw.length, before.length - 4);
  assert.deepEqual(formPlate(g.record_plate(raw)), ['garage', 'GT3  RSS']);
  assert.equal(raw.readUInt32LE(0), raw.length);
  const rec = record(new fl.Save(out), '00001001');
  assert.equal(u32(rec[g.K_REC_CRC]), T.crc32(raw));
  const car = vehicle(out, '00001001');
  assert.deepEqual([car.plate, car.plateWord], ['GT3  RSS', null]);
  const step = log.find((x) => x.step === 'plate');
  assert.equal(step.plateWordDropped, '8ef0e7d4');
  assert.deepEqual(record(new fl.Save(b), '00001002'), record(new fl.Save(out), '00001002'));   // the other car untouched
  assert.equal(vehicle(out, '00001002').plateWord, '8cb3fb2d');
});

test('in place edit without a word changes only the plate', () => {
  const b = _make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001, plate: 'AR2  28X', words: PLAIN }]);
  const before = raw_of(b, '00001001');
  const [out, log] = g.apply(b, { plates: [{ key: '00001001', from: 'AR2  28X', to: 'GT3 RSS' }] });
  const raw = raw_of(out, '00001001');
  const off = g.record_plate(before)[1];
  assert.deepEqual(raw, Buffer.concat([before.subarray(0, off), Buffer.from('GT3  RSS', 'latin1'), before.subarray(off + 8)]));
  assert.equal(log.find((x) => x.step === 'plate').plateWordDropped, null);
});

test('in place edit with a word and an upgrade', () => {
  const b = _make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001, plate: 'BN8  21X', words: [...PLAIN, WORD] }]);
  const [out] = g.apply(b, { plates: [{ key: '00001001', from: 'BN8  21X', to: 'GT3 RSS' }],
    upgrades: [{ key: '00001001', add: ['turbo'] }], experimental: true });
  const raw = raw_of(out, '00001001');
  assert.deepEqual(g.record_words(raw), [...PLAIN, TURBO.word]);
  assert.deepEqual(formPlate(g.record_plate(raw)), ['garage', 'GT3  RSS']);
});

test('a record whose plate is not set keeps its word', () => {
  const b = _make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001, words: [...PLAIN, WORD] },
    { model: 'comet7', spot: 1, key: 0x1002, words: [...PLAIN, OTHER] }]);
  let [out] = g.apply(b, { plates: [{ key: '00001002', from: 'EN4  76T', to: 'GT3 RSS' }] });
  assert.deepEqual(record(new fl.Save(b), '00001001'), record(new fl.Save(out), '00001001'));
  assert.equal(vehicle(out, '00001001').plateWord, '8ef0e7d4');
  // an upgrade alone does not touch the plate word either
  [out] = g.apply(b, { upgrades: [{ key: '00001001', add: ['turbo'] }], experimental: true });
  assert.ok(g.record_words(raw_of(out, '00001001')).includes(WORD));
});

test('add with a plate drops the donor word', () => {
  const mh = [...g.MODELS()].find(([, x]) => x.name === 'comet7')[0];
  const donor = g._donor(mh, false);
  assert.ok(g._build_words(donor).includes(WORD));                          // the Comet S2 build carries the word
  const sav = _make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001 }]);
  const s = new fl.Save(sav);
  const v = g._view(s.text(g.SEC_INV));
  for (const [plate, want_word] of [['GT3 RSS', false], [null, true]]) {
    const req = g._choice({ add: [{ model: fl.hexid(mh), record: 'donor', ...(plate ? { plate } : {}) }] });
    const [gives, adds] = g._plan(req, v, g._context(s, v));
    const [, records] = g._build(v, g._context(s, v), gives, adds);
    assert.equal(records.length, 1, String(plate));
    const [key] = records[0];
    const t = g._write_records(s.text(g.SEC_VEH), records);
    const recs = fl.payload(t, g.SEC_VEH)[g.K_RECORDS];
    const nw = recs[recs.length - 1];
    const raw = g._record_raw(nw);                                           // null unless the CRC-32 is right
    assert.notEqual(raw, null, String(plate));
    assert.equal(u32(nw[g.K_REC_ID]), key);
    assert.equal(raw.readUInt32LE(0), raw.length);
    assert.equal(g.record_words(raw).includes(WORD), want_word, String(plate));
    assert.deepEqual(formPlate(g.record_plate(raw)), ['garage', plate ? g.plate_bytes(plate) : g.DONOR_BYTES]);
    assert.equal(g.record_tlvs(raw) !== null, true);
  }
});

test('add donor with the word dropped and untouched without a plate', () => {
  const d = gd.DONORS().get(0x440851d8);                // the Comet S2 donor: 8ef0e7d4
  assert.ok(g.record_words(Buffer.from(d.hex, 'hex')).includes(WORD));
  const [raw, crc] = g._record_raw_bytes(d, g.plate_bytes('GT3 RSS'));
  assert.ok(!g.record_words(raw).includes(WORD));
  assert.equal(crc, T.crc32(raw));
  assert.deepEqual(formPlate(g.record_plate(raw)), ['garage', 'GT3  RSS']);
  const [raw0] = g._record_raw_bytes(d);                // no plate named: the template as before
  assert.ok(g.record_words(raw0).includes(WORD));
  assert.deepEqual(formPlate(g.record_plate(raw0)), ['garage', g.DONOR_BYTES]);
  const keep = g.record_words(raw0).filter((w) => w !== WORD);
  assert.deepEqual(g.record_words(raw), keep);
});

test('every donor and stock build writes without a word when a plate is named', () => {
  const plate = g.plate_bytes('GT3 RSS');
  for (const source of [...gd.DONORS().values(), ...gs.STOCK().values()]) {
    const [raw, crc] = g._record_raw_bytes(g._tracker_free(source), plate, g.DEFAULT_FOOTER, 0x12345678);
    assert.ok(!intersects(g.record_words(raw), gpl.PLATE_TEXT_WORDS()));
    assert.deepEqual(formPlate(g.record_plate(raw)), ['garage', plate]);
    assert.equal(crc, T.crc32(raw));
    assert.equal(raw.readUInt32LE(0), raw.length);
  }
});

// A standout or configuration look keeps its parts as a tuple of ints (_build_words reads them as such).
test('standout and look builds read their words and drop the word', () => {
  const looks = [...gl.LOOKS()].map(([k, r]) => [k.split(',').map(Number), r]).sort(([a], [b]) => a[0] - b[0] || a[1] - b[1]);
  assert.ok(looks.some(([, r]) => r.parts.includes(OTHER)));                // the '88 Comet widebody looks carry 8cb3fb2d
  for (const [[mh, preset], recipe] of looks) {
    const d = g._standout_build(mh, preset, recipe);
    assert.deepEqual(g._build_words(d), [...recipe.parts]);
    const [raw, crc] = g._record_raw_bytes(d, g.plate_bytes('GT3 RSS'), g.DEFAULT_FOOTER, 0x12345678);
    assert.ok(!intersects(g.record_words(raw), gpl.PLATE_TEXT_WORDS()));
    assert.deepEqual(formPlate(g.record_plate(raw)), ['garage', 'GT3  RSS']);
    assert.equal(crc, T.crc32(raw));
    const [raw0] = g._record_raw_bytes(d, null, g.DEFAULT_FOOTER, 0x12345678);   // no plate: the word stays
    assert.equal(intersects(g.record_words(raw0), gpl.PLATE_TEXT_WORDS()), intersects(recipe.parts, gpl.PLATE_TEXT_WORDS()));
  }
});
