// Port of NotHGM/save-garage tests/test_garage_trackers.py (GPL-3.0, with the additional terms in NOTICE): trackers on
// cars in the Garage (garage.mjs TRACKERS, REMOVE TRACKER, POLICE LOOK THE TRACKER; 1.50.0). A car's tracker is a word
// in its record's parts (advanced_tracker bcd8a25f, integrated_tracker 3a402c7e) and, on some cars, one row under it
// (vehiclemod_advanced_tracker 2650b00f / vehiclemod_integrated_tracker 24532939 at slotid_vmod_<model>_base_tracker).
// Taking both out made a mod shop accept the car, tested on a PS5 by someasshole. Up to 1.49.0 Save Garage wrote one on
// 33 models, on the police '19 Buffalo and under the police Tempesta. Checked here: the names; which builds carry a
// tracker, and that nothing Save Garage now writes does; record_drop_words; that every add and replace writes what
// 1.49.0 wrote less exactly the tracker (1.49.0's output, through the WRITE_TRACKERS switch, with "untrack" applied, is
// section for section the 1.50.0 add); the "untrack" edit on synthetic saves with its refusals and read-back; the police
// look flag.
// Left out: ThePage (save-garage's own ui/app.js and ui/i18n). The checks on save-garage's private game-written save A6a
// (an add to a free spot, a replace of a parked car) run, read-only, on the first real save of this computer with a
// free garage spot, no tracker and no police look (skipped when there is none); those on its other private saves (the
// 1.45.0 PS5 test build, the owner's 1 Dec download, the replayed saves, the 24 Nov backup) are skipped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { isDeepStrictEqual } from 'node:util';
import * as T from './garagesynth.mjs';
import { realSaves } from './real.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as gd from '../../lib/sg/garagedata.mjs';
import * as gp from '../../lib/sg/garagepolice.mjs';
import * as gpv from '../../lib/sg/garagepolicevariants.mjs';
import * as gs from '../../lib/sg/garagestock.mjs';
import * as gt from '../../lib/sg/garagetracker.mjs';
import { u32 } from '../../lib/sg/py.mjs';

const require = createRequire(import.meta.url);
const exists = (m) => fs.existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url));
const J = garage.J;
const TEMPESTA = 0x1044926f, BUFFALO6 = 0x36f2d2cf;
const ADV = garage.ADVANCED_TRACKER, INT = garage.INTEGRATED_TRACKER;
const ADV_ITEM = 0x2650b00f, INT_ITEM = 0x24532939;
const TW = garage.TRACKER_WORDS;
const hx = (x) => fl.hexid(u32(x));

function unpackWords(b) {
  const out = [];
  for (let k = 0; k + 4 <= b.length; k += 4) out.push(b.readUInt32LE(k));
  return out;
}

// The part words of a garagestock entry or a garagedata donor record.
function words_of(d) {
  if (d.kind === 'stock') return unpackWords(Buffer.from(d.parts_hex, 'hex'));
  return garage.record_words(Buffer.from(d.hex, 'hex'));
}

// The same sections, entries and bytes; a file that shrank keeps its old length with zeros at the end.
function same_save(a, b) {
  const sa = new fl.Save(a), sb = new fl.Save(b);
  const [short, long_] = [a, b].sort((x, y) => x.length - y.length);
  return isDeepStrictEqual(sa.ents, sb.ents) && isDeepStrictEqual(sa.secs, sb.secs) && long_.subarray(0, short.length).equals(short)
    && long_.subarray(short.length).every((c) => c === 0);
}

const cars = (b) => garage.read(b).vehicles;

function changed_sections(a, b) {
  const sa = new fl.Save(a), sb = new fl.Save(b);
  const ta = new Map(sa.ents.map((e, i) => [e[0], sa.secs[i]])), tb = new Map(sb.ents.map((e, i) => [e[0], sb.secs[i]]));
  return new Set([...new Set([...ta.keys(), ...tb.keys()])].filter((k) => ta.get(k) !== tb.get(k)));
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const cmpTuple = (a, b) => { for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = cmp(a[i], b[i]); if (c) return c; } return a.length - b.length; };

// [the vehicle row after has that before hasn't, its child rows as sorted [item, slot, eq]]
function new_row(before, after) {
  const [v0, v1] = [before, after].map((x) => garage._view(new fl.Save(x).text(money.SEC_INV)));
  const old = new Set(v0.vehicles.map((r) => r.guid));
  const hits = v1.vehicles.filter((r) => !old.has(r.guid));
  assert.equal(hits.length, 1);
  const r = hits[0];
  return [r, (v1.kids.get(r.guid) || []).map((k) => [k.item, k.slot, k.eq]).sort(cmpTuple)];
}

const tracker_slot = (name) => J(`slotid_vmod_${name}_base_tracker`);
const hasTracker = (ws) => ws.some((w) => TW.has(w));

// mock.patch.object(garage, 'WRITE_TRACKERS', on)
function withTrackers(fn, on = true) {
  const was = garage.WRITE_TRACKERS;
  garage._set_switches({ writeTrackers: on });
  try { return fn(); } finally { garage._set_switches({ writeTrackers: was }); }
}

// ---------------------------------------------------------------- Names

test('Names: the hashes are the names', () => {
  assert.deepEqual([J('advanced_tracker'), J('integrated_tracker')], [ADV, INT]);
  assert.deepEqual([J('vehiclemod_advanced_tracker'), J('vehiclemod_integrated_tracker')], [ADV_ITEM, INT_ITEM]);
  assert.deepEqual(garage.TRACKER_WORDS, new Map([[ADV, 'advanced'], [INT, 'integrated']]));
  assert.deepEqual(garage.TRACKER_ITEMS, new Map([[ADV_ITEM, 'advanced'], [INT_ITEM, 'integrated']]));
  assert.equal(tracker_slot('tempesta'), 0x94e5b446);
  assert.deepEqual(garage.OMITTED_PARTS, new Set([0x41c9fac3, ADV, INT]));
  assert.equal(garage.WRITE_TRACKERS, false);
});

// ---------------------------------------------------------------- WhatCarriedATracker
// The census behind the fix: the builds 1.49.0 wrote with a tracker, and none now.

test('WhatCarriedATracker: donors', () => {
  const hit = new Map([...gd.DONORS()].map(([d, e]) => [d, words_of(e).filter((w) => TW.has(w)).map((w) => TW.get(w))]));
  const name = new Map([...garage.MODELS().values()].map((m) => [m.hash, m.name]));
  const got = Object.fromEntries([...hit].filter(([, k]) => k.length).map(([d, k]) => [name.get(d), k]));
  assert.equal(gd.DONORS().size, 56);
  assert.deepEqual(got, {
    ...Object.fromEntries(['tempesta', 'mambagt', 'vitello', 'infernus2', 'toros', 'banshee', 'zorrusso', 'paragon'].map((n) => [n, ['advanced']])),
    ...Object.fromEntries(['baller2', 'contender', 'bison3800', 'lowline'].map((n) => [n, ['integrated']])) });
  for (const [d, e] of gd.DONORS()) {
    const free = garage._tracker_free(e);
    const raw = Buffer.from(free.hex, 'hex');
    assert.equal(T.crc32(raw), free.crc);
    assert.deepEqual([raw.length, garage.record_words(raw).length], [free.bytes, free.words]);
    assert.ok(!hasTracker(garage.record_words(raw)));
    assert.deepEqual(garage.record_words(raw), words_of(e).filter((w) => !TW.has(w)));
    assert.equal(free === e, !hit.get(d).length);                 // a build without one is the entry itself
    assert.equal(garage._tracker_free(e), free);                  // kept per entry
  }
});

test('WhatCarriedATracker: stock builds', () => {
  const got = [...gs.STOCK()].filter(([, e]) => hasTracker(words_of(e))).map(([mh]) => garage.MODELS().get(mh).name).sort();
  assert.equal(got.length, 26);
  assert.ok(got.includes('vstr'));
  assert.ok(![...gs.STOCK().values()].some((e) => words_of(e).includes(ADV)));   // the generator always took that one out
  for (const e of gs.STOCK().values()) {
    const free = garage._tracker_free(e);
    const [raw] = garage._stock_record_raw(free);
    assert.deepEqual([raw.length, garage.record_words(raw).length], [free.bytes, free.words]);
    assert.deepEqual(garage.record_words(raw), words_of(e).filter((w) => !TW.has(w)));
  }
});

test('WhatCarriedATracker: no build offered carries one', () => {
  const before = withTrackers(() => [...garage.MODELS().keys()]
    .filter((mh) => garage._donor(mh, false) && hasTracker(words_of(garage._donor(mh, false))))
    .map((mh) => garage.MODELS().get(mh).name).sort());
  assert.equal(before.length, 33);
  for (const n of ['vstr', 'toros', 'paragon', 'infernus2', 'hermes', 'cavalcade3']) assert.ok(before.includes(n), n);
  for (const mh of garage.MODELS().keys()) {
    for (const ed of garage.EDITIONS().has(mh) ? [false, true] : [false]) {
      const d = garage._donor(mh, ed);
      if (d !== null) {
        assert.ok(!hasTracker(words_of(d)), garage.MODELS().get(mh).name);
        const [raw] = garage._record_raw_bytes(d, null, garage.DEFAULT_FOOTER, 0x12345678);
        assert.ok(!hasTracker(garage.record_words(raw)));
      }
    }
  }
});

test('WhatCarriedATracker: police', () => {
  assert.ok(gp.police_parts(BUFFALO6).includes(INT));
  assert.ok(gp.police_parts(TEMPESTA).includes(ADV));
  assert.ok(gp.mod_rows(TEMPESTA).some((r) => isDeepStrictEqual([...r], [ADV_ITEM, tracker_slot('tempesta'), false])));
  for (const mh of [TEMPESTA, BUFFALO6]) {
    const words = words_of(garage._police_build(mh));
    assert.deepEqual(words, gp.police_parts(mh).filter((p) => !garage.OMITTED_PARTS.has(p)));
    assert.ok(!hasTracker(words));
    assert.ok(!garage._written_child_rows(mh, true).some(([i]) => garage.TRACKER_ITEMS.has(i)));
  }
  assert.equal(garage._written_child_rows(TEMPESTA, true).length, gp.mod_rows(TEMPESTA).length - 1);
  withTrackers(() => {                                             // what 1.49.0 wrote: the integrated word kept
    assert.ok(words_of(garage._police_build(BUFFALO6)).includes(INT));
    assert.ok(!words_of(garage._police_build(TEMPESTA)).includes(ADV));
  });
});

test('WhatCarriedATracker: a tracker word is never written', () => {
  const bad = { ...garage._tracker_free(gs.STOCK().get(J('vstr'))) };
  const w = Buffer.alloc(4);
  w.writeUInt32LE(INT);
  bad.parts_hex += w.toString('hex');
  bad.words += 1;
  bad.bytes += 4;
  assert.throws(() => garage._record_raw_bytes(bad), T.code('verify_failed'));
  assert.throws(() => garage._record_raw_bytes(gd.DONORS().get(J('toros'))), fl.FeatureError);   // a donor as it is in garagedata
});

// ---------------------------------------------------------------- DropWords

test('DropWords: garage and street forms', () => {
  for (const street of [false, true]) {
    const raw = T.record({ street, words: [0x11111111, ADV, 0x22222222, INT] });
    const [out, crc] = garage.record_drop_words(raw, garage.TRACKER_WORDS);
    assert.equal(crc, T.crc32(out));
    assert.deepEqual(garage.record_words(out), [0x11111111, 0x22222222]);
    assert.ok(out.equals(T.record({ street, words: [0x11111111, 0x22222222] })));
    const p = (x) => { const r = garage.record_plate(x); return [r[0], r[2]]; };
    assert.deepEqual(p(out), p(raw));
    const [back] = !street ? garage.record_add_words(out, [ADV, INT]) : [null, null];
    if (back !== null) {                                           // the inverse of record_add_words (at the end)
      assert.deepEqual(garage.record_words(back), [0x11111111, 0x22222222, ADV, INT]);
    }
  }
});

test('DropWords: nothing to drop and bad layout', () => {
  const raw = T.record();
  const [out, crc] = garage.record_drop_words(raw, garage.TRACKER_WORDS);
  assert.ok(out.equals(raw));
  assert.equal(crc, T.crc32(raw));
  assert.throws(() => garage.record_drop_words(raw.subarray(0, -1), garage.TRACKER_WORDS), fl.FeatureError);
});

// ---------------------------------------------------------------- AddsAreThe149CarLessItsTracker (a game-written save)
// Every add and replace writes what 1.49.0 wrote less exactly the tracker: 1.49.0's output with "untrack" applied is,
// section for section, what 1.50.0 writes (the file keeps the longer one's length, zeros at the end). save-garage runs
// these on its private A6a (a free spot 72254fb4:0, its parked Chavos XS 958e300a); here, on the first real save with
// a free garage spot and no car with a tracker or a police look, and any car parked in one of its garages.
let _game;
function game() {
  if (_game !== undefined) return _game;
  _game = null;
  for (const { slot, jsav } of realSaves()) {
    const r = garage.read(jsav);
    const free = r.spots.find((o) => o.free && !o.experimental);
    if (!free || r.vehicles.some((v) => v.trackerKind || v.policeLook)) continue;
    const parked = r.vehicles.find((v) => v.where === 'garage' && v.spotId && !v.spotId.includes(':ambient') && v.key);
    _game = { slot, base: jsav, FREE: free.id, PARKED: parked ? parked.key : null };
    break;
  }
  return _game;
}
const NO_GAME = 'no real save here has a free garage spot, without a tracker or a police look (save-garage uses its private A6a)';
const noGame = () => !game() && NO_GAME;
const noParked = () => (!game() ? NO_GAME : !game().PARKED && 'the real save has no car parked in a garage to replace');

function check(base, choice) {
  const [nw, log] = garage.apply(base, choice);
  const [old] = withTrackers(() => garage.apply(base, choice));
  const keys = cars(old).filter((v) => v.trackerKind).map((v) => v.key);
  assert.equal(keys.length, 1, JSON.stringify(choice));
  const [fixed, ulog] = garage.apply(old, { untrack: keys });
  assert.ok(same_save(fixed, nw), JSON.stringify(choice));
  assert.deepEqual(ulog.map((x) => x.step), ['untrack']);
  assert.ok(!cars(nw).some((v) => v.trackerKind));
  return [nw, log];
}

test('AddsAreThe149CarLessItsTracker: every model that had one', { skip: noGame() }, () => {
  const { base, FREE } = game();
  const models = withTrackers(() => [...garage.MODELS().keys()].filter((mh) => garage._donor(mh, false) && hasTracker(words_of(garage._donor(mh, false)))));
  assert.equal(models.length, 33);
  for (const mh of models) check(base, { add: [{ model: hx(mh), spot: FREE, record: 'donor' }], experimental: true });
});

test('AddsAreThe149CarLessItsTracker: police looks and replacements', { skip: noParked() }, () => {
  const { base, FREE, PARKED } = game();
  for (const mh of [TEMPESTA, BUFFALO6]) {
    const [nw] = check(base, { add: [{ model: hx(mh), spot: FREE, record: 'donor', police: true }] });
    assert.ok(cars(nw).filter((v) => v.policeLook).length);
    check(base, { replace: [{ key: PARKED, model: hx(mh), police: true }] });
  }
  check(base, { replace: [{ key: PARKED, model: hx(J('vstr')) }] });
});

test('AddsAreThe149CarLessItsTracker: a car without one is written as before', { skip: noGame() }, () => {
  const { base, FREE } = game();
  for (const n of ['italirsx', 'dubsta', 'vigero3']) {
    const choice = { add: [{ model: hx(J(n)), spot: FREE, record: 'donor' }] };
    const [nw] = garage.apply(base, choice);
    assert.ok(withTrackers(() => garage.apply(base, choice))[0].equals(nw), n);
  }
});

test('ThePS5TestedPoliceCars: new add is the tested save with the tracker taken out', { skip: "needs save-garage's private 1.45.0 PS5 test build (not on this machine)" }, () => {});

// ---------------------------------------------------------------- Untrack
// The edit on synthetic saves: exactly the word and the row, refusals, no-op on re-apply.

const untrackSave = () => T._make_garage_save([
  { model: 'tempesta', spot: 0, key: 0x1001, words: [0x11111111, ADV, 0x22222222],
    kids: [[J('slotid_trunk'), J('vehicle_trunk_storage_2')], [tracker_slot('tempesta'), ADV_ITEM]] },
  { model: 'vstr', spot: 1, key: 0x1002, street: true, words: [0x33333333, INT] },
  { model: 'toros', spot: 2, key: 0x1003, kids: [[tracker_slot('toros'), ADV_ITEM]] },
]);

test('Untrack: read', () => {
  const got = Object.fromEntries(cars(untrackSave()).map((v) => [v.key, [v.trackerKind, v.trackerEdit, v.trackerWhy]]));
  assert.deepEqual(got, { '00001001': ['advanced', true, null], '00001002': ['integrated', true, null], '00001003': ['advanced', true, null] });
});

test('Untrack: takes out exactly the word and the row', () => {
  const b = untrackSave();
  const [out, log] = garage.apply(b, { untrack: ['00001001', '00001002', '00001003'] });
  assert.deepEqual(log.map((x) => [x.key, x.from, x.words, x.rows]),
    [['00001001', 'advanced tracker', 1, 1], ['00001002', 'integrated tracker', 1, 0], ['00001003', 'advanced tracker', 0, 1]]);
  assert.ok(!cars(out).some((v) => v.trackerKind));
  const s0 = new fl.Save(b), s1 = new fl.Save(out);
  const [v0, v1] = [s0, s1].map((s) => garage._view(s.text(money.SEC_INV)));
  const gone = new Set(v0.rows.filter((r) => r.item === ADV_ITEM).map((r) => r.guid));
  assert.equal(gone.size, 2);
  const shape = (r) => [r.guid, r.item, r.slot, r.parent_guid];
  assert.deepEqual(v0.rows.filter((r) => !gone.has(r.guid)).map(shape), v1.rows.map(shape));
  const noP = (r) => Object.fromEntries(Object.entries(r.cols).filter(([k]) => k !== garage.P));
  assert.deepEqual(v0.vehicles.map(noP), v1.vehicles.map(noP));
  const [r0, r1] = [s0, s1].map((s) => fl.payload(s.text(garage.SEC_VEH), garage.SEC_VEH)[garage.K_RECORDS]);
  const raws = r1.map((r) => Buffer.from(r[garage.K_REC_BYTES].$data));
  assert.ok(raws[0].equals(T.record({ words: [0x11111111, 0x22222222], spec: 'tempesta' })));
  assert.ok(raws[1].equals(T.record({ street: true, words: [0x33333333], spec: 'vstr' })));
  assert.deepEqual(r1[2], r0[2]);                                  // a row only: the record as it was
  assert.ok(raws.every((x, i) => T.crc32(x) === u32(r1[i][garage.K_REC_CRC])));
  assert.deepEqual(changed_sections(b, out), new Set([money.SEC_INV, garage.SEC_VEH]));
  const [o2, l2] = garage.apply(out, { untrack: ['00001001', '00001002', '00001003'] });   // no-op
  assert.equal(o2, out);
  assert.deepEqual(l2, []);
});

test('Untrack: one car leaves the others alone', () => {
  const b = untrackSave();
  const [out] = garage.apply(b, { untrack: [0x1002] });
  const got = Object.fromEntries(cars(out).map((v) => [v.key, v.trackerKind]));
  assert.deepEqual(got, { '00001001': 'advanced', '00001002': null, '00001003': 'advanced' });
  assert.deepEqual(changed_sections(b, out), new Set([garage.SEC_VEH]));   // a word only: the inventory as it was
});

test('Untrack: with a plate and upgrades in the same edit', () => {
  const [out, log] = garage.apply(untrackSave(), { untrack: ['00001001'], plates: [{ key: '00001001', from: 'EN4  76T', to: 'ABC DEF' }],
    upgrades: [{ key: '00001001', add: ['turbo'] }] });
  assert.deepEqual(log.map((x) => x.step), ['untrack', 'plate', 'upgrade']);
  const car = cars(out).find((v) => v.key === '00001001');
  assert.deepEqual([car.trackerKind, car.plate, car.upgrades.installed], [null, 'ABC  DEF', ['turbo']]);
});

test('Untrack: refusals', () => {
  const b0 = untrackSave();
  for (const [choice, code] of [[{ untrack: ['0000beef'] }, 'stale_item'], [{ untrack: 'all' }, 'bad_request'],
    [{ untrack: [true] }, 'bad_request'], [{ untrack: [0] }, 'bad_request'], [{ untrack: 5 }, 'bad_request']]) {
    assert.throws(() => garage.apply(b0, choice), T.code(code), JSON.stringify(choice));
  }
  // a tracker row at another slot, or two rows: not the game's shape, left alone (layout -> read_only)
  for (const kids of [[[J('slotid_trunk'), ADV_ITEM]], [[tracker_slot('toros'), ADV_ITEM], [tracker_slot('toros'), INT_ITEM]]]) {
    const b = T._make_garage_save([{ model: 'toros', spot: 0, key: 0x1001, kids }]);
    assert.deepEqual(cars(b).map((v) => [v.trackerEdit, v.trackerWhy]), [[false, 'layout']]);
    assert.throws(() => garage.apply(b, { untrack: ['00001001'] }), T.code('read_only'));
  }
  // a record two rows name
  const b = T._make_garage_save([{ model: 'toros', spot: 0, key: 0x1001, words: [ADV] }, { model: 'toros', spot: 1, key: 0x1001, words: [ADV] }]);
  assert.throws(() => garage.apply(b, { untrack: ['00001001'] }), T.code('record_shared'));
});

test('Untrack: a car without one is skipped', () => {
  const b = T._make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001 }]);
  const [out, log] = garage.apply(b, { untrack: ['00001001'] });
  assert.equal(out, b);
  assert.deepEqual(log, []);
  assert.deepEqual(cars(b).map((v) => [v.trackerKind, v.trackerEdit, v.trackerWhy]), [[null, false, null]]);
});

test('Untrack: not copied to another save', { todo: !exists('copyedits') && 'needs copyedits' }, () => {
  const copyedits = require('../../lib/sg/copyedits.mjs');
  const skipped = [];
  assert.deepEqual(copyedits._garage(untrackSave(), { untrack: ['00001001'] }, skipped), {});
});

// ---------------------------------------------------------------- OnCarsTheGameSaved

test('OnCarsTheGameSaved: every parked one', { skip: "needs save-garage's private 1 Dec 2026 download (not on this machine)" }, () => {});

// ---------------------------------------------------------------- PoliceVariants
// The police variants (POLICE VARIANTS, from police-150) follow the same rule: written without a tracker, and a parked
// one that has one (another editor's, or the game's own on first build) can have it taken out.

test('PoliceVariants: their builds and rows carry none', () => {
  assert.equal(gpv.BY_PRESET().size, 3);
  assert.deepEqual(new Set(gpv.TRACKER_ITEMS), new Set(garage.TRACKER_ITEMS.keys()));
  assert.ok([...garage.OMITTED_PARTS].every((p) => garage.VARIANT_OMITTED.has(p)));
  for (const [pre, x] of gpv.BY_KEY()) {
    for (const write of [false, true]) {                           // new in 1.50.0: never one, whatever the switch
      const [words, rows] = withTrackers(() => [words_of(garage._police_build(x.model, pre)), garage._written_child_rows(x.model, true, pre)], write);
      assert.ok(!hasTracker(words), x.label);
      assert.ok(!rows.some(([i]) => garage.TRACKER_ITEMS.has(i)), x.label);
    }
  }
});

test('PoliceVariants: added then given a tracker then untracked', { skip: noGame() }, () => {
  const { base, FREE } = game();
  for (const [pre, x] of gpv.BY_KEY()) {
    const [out] = garage.apply(base, { add: [{ model: hx(x.model), spot: FREE, record: 'donor', police: true, variant: hx(pre) }], experimental: true });
    const mine = cars(out).filter((v) => v.spotId === FREE);
    assert.equal(mine.length, 1);
    const car = mine[0];
    assert.deepEqual([car.policeVariant, car.trackerKind], [hx(pre), null], x.label);
    // the record as another editor (or the game on first build) would leave it: the integrated word appended
    const s = new fl.Save(out);
    const recs = fl.payload(s.text(garage.SEC_VEH), garage.SEC_VEH)[garage.K_RECORDS];
    const idx = recs.findIndex((r) => hx(r[garage.K_REC_ID]) === car.key);
    const [vt] = garage._write_record_edits(s.text(garage.SEC_VEH), recs, [], [{ index: idx, words: [INT] }]);
    s.set_text(garage.SEC_VEH, vt);
    const tracked = s.build();
    const mine2 = cars(tracked).filter((v) => v.spotId === FREE);
    assert.equal(mine2.length, 1);
    assert.deepEqual([mine2[0].policeVariant, mine2[0].trackerKind, mine2[0].trackerEdit], [hx(pre), 'integrated', true]);
    const [fixed, log] = garage.apply(tracked, { untrack: [car.key] });
    assert.ok(same_save(fixed, out), x.label);
    assert.equal(log[0].from, 'integrated tracker');
  }
});

// ---------------------------------------------------------------- RoofBars
// garagepolice's note: each patrol list has one roof light bar part, a different one.

test('RoofBars: each list has its own', () => {
  const bar1 = J('cmn_siren_roofbar1_01'), bar2 = J('cmn_siren_roofbar1_02');
  assert.deepEqual([bar1, bar2], [0x5d95d924, 0xb7ec0dd7]);
  assert.ok(gp.police_parts(TEMPESTA).includes(bar1));
  assert.ok(!gp.police_parts(TEMPESTA).includes(bar2));
  assert.ok(gp.police_parts(BUFFALO6).includes(bar2));
  assert.ok(!gp.police_parts(BUFFALO6).includes(bar1));
});

// ---------------------------------------------------------------- PoliceLookFlag
// read() marks a car whose record is a police look, and no other.

test('PoliceLookFlag: synthetic', () => {
  const words = [...gp.police_parts(BUFFALO6)];
  let b = T._make_garage_save([
    { model: 'buffalo6', spot: 0, key: 0x1001, words },                                  // the police look
    { model: 'buffalo6', spot: 1, key: 0x1002 },                                         // a plain one
    { model: 'chavosxs', spot: 2, key: 0x1003, words: [0x11111111, ...gp.POLICE_MARKERS] },   // not a police model
  ]);
  const flags = Object.fromEntries(cars(b).map((v) => [v.key, v.policeLook]));
  assert.deepEqual(Object.values(flags).sort(), [false, false, true]);
  assert.equal(Object.fromEntries(cars(b).map((v) => [v.key, v.trackerKind]))['00001001'], 'integrated');   // 1.49.0's, as written
  const one = words.filter((w) => w !== gp.POLICE_MARKERS[0]);                          // a marker short
  b = T._make_garage_save([{ model: 'buffalo6', spot: 0, key: 0x1001, words: one }]);
  assert.ok(!cars(b)[0].policeLook);
});

test('PoliceLookFlag: added cars', { skip: noGame() }, () => {
  const { base, FREE } = game();
  assert.ok(!cars(base).some((v) => v.policeLook));
  for (const mh of [TEMPESTA, BUFFALO6]) {
    const [out] = garage.apply(base, { add: [{ model: hx(mh), spot: FREE, record: 'donor', police: true }] });
    const hit = cars(out).filter((v) => v.policeLook);
    assert.deepEqual(hit.map((v) => [v.model, v.spotId, v.trackerKind]), [[hx(mh), FREE, null]]);
  }
});

test('PoliceLookFlag: the game kept the look and the tracker when it saved the cars', { skip: "needs save-garage's private saves replayed after the PS5 test (not on this machine)" }, () => {});

// ---------------------------------------------------------------- PoliceLookIsThePlainCarButTheParts
// A police '19 Buffalo writes what the plain car writes but for the record's parts.

test('PoliceLookIsThePlainCarButTheParts: same row, rows and sections as the plain car', { skip: noGame() }, () => {
  const { base, FREE } = game();
  const [pol] = garage.apply(base, { add: [{ model: hx(BUFFALO6), spot: FREE, record: 'donor', police: true }] });
  const [plain] = garage.apply(base, { add: [{ model: hx(BUFFALO6), spot: FREE, record: 'donor' }] });
  const [[rp, kp], [rn, kn]] = [new_row(base, pol), new_row(base, plain)];
  const drop = new Set([garage.G, garage.V_SERIAL, garage.V_KEY]);
  const keep = (r) => Object.fromEntries(Object.entries(r.cols).filter(([k]) => !drop.has(k)));
  assert.deepEqual(keep(rp), keep(rn));
  assert.deepEqual(kp, kn);
  assert.deepEqual(changed_sections(base, pol), changed_sections(base, plain));
  assert.ok(!changed_sections(base, pol).has(garage.SEC_TRACK));
  assert.ok(![gt.SEC_UNLOCK, gt.SEC_AO, gt.SEC_SCP].some((h) => changed_sections(base, pol).has(h)));
});

// ---------------------------------------------------------------- TrackerRemovalSwitchBeside

test('TrackerRemovalSwitchBeside: the switch and an added car', { skip: "needs save-garage's private 24 Nov 2026 backup (the last save before \"¡Dale Mamba!\"; not on this machine)" }, () => {});
