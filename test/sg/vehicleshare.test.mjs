// Port of NotHGM/save-garage tests/test_vehicle_share.py (GPL-3.0, with the additional terms in NOTICE): vehicle share
// codes and vehicle files (vehicleshare.mjs; EXPERIMENTAL): the code's round trip, every way a code or a file is
// refused, the checksum catching a typo anywhere, the frozen tables, the shortening against every build, and a shared
// car going from one synthetic save into another (a free spot, a replaced car, the same save) and reading back exactly,
// with nothing else changed. Synthetic saves only: nothing from a real save.
// Save Garage's Api class drives its own server's /api/garage/share and /api/garage/import; Savit's routes
// (/api/sg/vehicle-export and vehicle-import, lib/store.mjs) are thin wrappers over exportCar, build_file, read and
// preview, so the same checks run on those functions here, plus Savit's page having words for every refusal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as g from '../../lib/sg/garage.mjs';
import * as gl from '../../lib/sg/garagelooks.mjs';
import * as gm from '../../lib/sg/garagemods.mjs';
import * as sd from '../../lib/sg/standoutdata.mjs';
import * as vn from '../../lib/sg/vehiclenames.mjs';
import * as vs from '../../lib/sg/vehicleshare.mjs';
import * as vd from '../../lib/sg/vehicleshare_data.mjs';
import * as vc from '../../lib/sg/vehicles_compendium.mjs';
import * as A from '../../lib/sg/apply.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as synth from './synth.mjs';
import * as tu from './garagesynth.mjs';

const h8 = (x) => (Number(x) >>> 0).toString(16).padStart(8, '0');
const H = Object.fromEntries([...g.MODELS()].map(([mh, m]) => [m.name, mh]));
const KEY = 0x1001;
const TRUNK = [g.J('slotid_trunk'), g.J('vehicle_trunk_storage_4')];
const TURBO = g.UPGRADES.turbo;
const TURBO_ROW = [g.J('slotid_vmod_chavosxs_base_induction'), TURBO.item];
const WEAR = [g.J('slotid_vmod_chavosxs_base_wear_engine'), 0xf976a238];
const PAINT = [g.J('slotid_vmod_chavosxs_base_respray_ext_roof'), 0x5eed5eed];   // an item no table has: written raw
const ODD = [0x0badc0de, 0x1badf00d];                                            // a slot no suffix makes: written raw
const TRACKER_ROW = [g.J('slotid_vmod_chavosxs_base_tracker'), 0x24532939];
const DREAM = 0x18da80ad, CAR = 0xf476ce8c;                                      // VEH_LAST_NAME_19 "Dream", _6 "Car"
const PLATE_WORD = 0x8ef0e7d4;                                                   // a plate_text word ("BN8  21X")
const DONOR = vs.bases(H.chavosxs)[0][2];
// the frozen tables' CRC-32s, pinned here too: a changed table would read old codes wrongly
const WORDS_CRC = 0x781d0181, ITEMS_CRC = 0xe3e01cdf;
// docs/vehicle-share.md's example (Save Garage's docs): a Chavos XS, its donor build plus a turbo, "Dream Car", GT3 RSS
const DOC_CODE = 'SGV1-FhhjRWW-kXhAAHHXYkngEbT_ZKfAAT5qFTVw6jm2oQ';
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const err = (fn) => { try { fn(); } catch (e) { if (e instanceof fl.FeatureError) return e.code ?? e.message; throw e; } return null; };
const errA = async (fn) => { try { await fn(); } catch (e) { if (e instanceof fl.FeatureError) return e.code ?? e.message; throw e; } return null; };
const only = (c) => Object.fromEntries([...vs.CAR_KEYS].filter((k) => Object.hasOwn(c, k)).map((k) => [k, c[k]]));
const ITEMS = (() => { const ic = data('itemcatalog'); return typeof ic.ITEMS === 'function' ? ic.ITEMS() : ic.ITEMS; })();
// a small seeded generator (Python's random.Random stands in the original: which characters are tried doesn't matter)
const rng = (seed) => () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);

// A garage with a modded Chavos XS at spot 0 (key 1001: a name, a preset, mod rows, a tracker row, a trunk with a bag in
// it), a Comet S2 at spot 1 (key 1002) and spot 2 free.
function car_save({ words = null, plate = 'GT3  RSS', name = [DREAM, CAR], preset = 0x25fd8a86, extra = [], tracker = true, cargo = true,
  second = 'comet7', paint_qty = 1 } = {}) {
  const kids = [TRUNK, TURBO_ROW, WEAR, PAINT, ODD, ...(tracker ? [TRACKER_ROW] : []), ...extra];
  const ws = words === null ? [...DONOR.slice(0, 60), TURBO.word, 0x13572468, 0x2468ace0, ...DONOR.slice(70, 120)] : words;
  const cars = [{ model: 'chavosxs', spot: 0, key: KEY, plate, words: ws, kids }];
  if (second) cars.push({ model: second, spot: 1, key: 0x1002 });
  const s = new fl.Save(tu._make_garage_save(cars));
  const p = fl.payload(s.text(g.SEC_INV), g.SEC_INV);
  const inv = p[g.K_INVS][0];
  const main = inv[money.K_MAIN], veh = inv[g.K_VEH];
  veh[g.V_B3].$data[0] = g._s32(name[0]); veh[g.V_A5].$data[0] = g._s32(name[1]);
  veh[g.V_PRESET].$data[0] = g._s32(preset);
  const sl = main[g.S].$data;
  main[g.F][sl.indexOf(WEAR[0])] = true;                        // an equipped row
  main[g.Q].$data[sl.indexOf(PAINT[0])] = paint_qty;           // 3: a quantity other than 1 (the code carries it; an import refuses it)
  if (cargo) {                                                 // a bag in the trunk: cargo, not shared
    const parents = inv[money.K_PARENTS].$data;
    const tg = main[g.G].$data[sl.indexOf(TRUNK[0])];
    main[g.G].$data.push(tu.PREFIX | 900n);
    main[g.P].$data.push(parents.length);
    parents.push(tg);
    main[g.I].$data.push(0x970d49ae);
    main[g.S].$data.push(0x334bdc73);
    main[g.Q].$data.push(1);
    main[g.F].push(false);
    inv[money.K_ITEMS].$data.push(((main[g.G].$data.length - 1) << 4) | 1);
  }
  s.set_text(g.SEC_INV, synth.code_section(g.SEC_INV, p));
  return with_compendium(s.build());
}

// The save with the vehicle compendium and its stats (test_vehicles_all_discovered), as the add path needs them.
function with_compendium(b) {
  const s = new fl.Save(b), c = new fl.Save(tu.veh_save());
  return synth.container([...[g.SEC_INV, g.SEC_VEH].map((h) => [h, s.text(h)]), ...c.ents.map((e, i) => [e[0], c.secs[i]])]);
}

const a_car = (k = {}) => ({ model: h8(H.chavosxs), preset: '25fd8a86', name: ['18da80ad', 'f476ce8c'], plate: 'GT3  RSS',
  words: [...DONOR.slice(0, 50).map(h8), '13572468'],
  rows: [[h8(TRUNK[1]), h8(TRUNK[0]), false, 1], ['5eed5eed', h8(PAINT[0]), true, 7], ['1badf00d', '0badc0de', false, 1]], ...k });

const crcCode = (body) => { const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(Buffer.concat([Buffer.from('SGV1'), body])) >>> 0); return `SGV1-${Buffer.concat([body, c]).toString('base64url')}`; };
// the code with its bytes (less the CRC) changed by fn and a CRC that adds up again
function rebody(code, fn) {
  const raw = Buffer.from(code.slice(code.indexOf('-') + 1), 'base64url');
  return crcCode(fn(raw.subarray(0, raw.length - 4)));
}
// a code from raw bit fields [[value, nbits]] with the right CRC (to reach the content checks)
function bits_code(fields) {
  const w = new vs._Writer();
  for (const [x, n] of fields) w.put(x, n);
  return crcCode(w.data());
}

// ---------------------------------------------------------------- Tables
test('Tables: the frozen tables', () => {
  const crc = (vals) => { const b = Buffer.alloc(4 * vals.length); vals.forEach((v, i) => b.writeUInt32LE(v >>> 0, 4 * i)); return zlib.crc32(b) >>> 0; };
  assert.deepEqual([crc(vd.WORDS()), crc(vd.ITEMS())], [vd.WORDS_CRC, vd.ITEMS_CRC]);
  assert.deepEqual([vd.WORDS_CRC, vd.ITEMS_CRC], [WORDS_CRC, ITEMS_CRC]);
  assert.equal(new Set(vd.WORDS()).size, vd.WORDS().length);
  assert.equal(new Set(vd.ITEMS()).size, vd.ITEMS().length);
  assert.deepEqual(vd.SUFFIXES().slice(0, 3), ['aerial_mounts', 'aerials', 'body_kit']);
  assert.equal(vd.SUFFIXES().length, 72);
  for (const w of [...g.TRACKER_WORDS.keys(), vs.MARKER]) assert.ok(!vs.WORD_INDEX().has(w), h8(w));
  for (const it of g.TRACKER_ITEMS.keys()) assert.ok(!vs.ITEM_INDEX().has(it), h8(it));
});

test('Tables: the phone app names', () => {
  const N = vn.NAMES();
  assert.equal(N.length, 119);
  assert.equal(N.filter((x) => x[0].startsWith('VEH_NAME_')).length, 56);
  for (const [label, h, en] of N) {
    assert.equal(g.J(label.toLowerCase()) >>> 0, h >>> 0, label);
    assert.ok(en && !/[\x00-\x1f\x7f<>]/.test(en), label);
  }
  assert.equal(vn.text(285345881, 1729014), 'Dragway Turbo');          // as the owner's save shows them
  assert.equal(vn.text(416972973, -193540468), 'Dream Car');
  assert.equal(vn.text(0, 0) ?? null, null);
  assert.equal(vn.text(0, CAR), 'Car');
  assert.equal(vn.word(12345) ?? null, null);
});

// ---------------------------------------------------------------- Code
test('Code: round trip', () => {
  for (const car of [a_car(), a_car({ preset: '00000000', name: ['00000000', '00000000'] }), a_car({ plate: 'BOB  RU\x00' }),
    a_car({ plate: 'BOB  RU ' }), a_car({ plate: ' SX 661 ', name: ['00000000', 'f476ce8c'] }),
    a_car({ rows: [] }), a_car({ words: ['deadbeef'] }), a_car({ rows: [['00000001', '00000002', true, 65535]] })]) {
    const code = vs.encode(car);
    assert.match(code, /^SGV1-[A-Za-z0-9_-]+$/);
    assert.deepEqual(vs.decode(code), vs.check_car(car));
    assert.deepEqual(vs.decode(vs.encode(car, false)), vs.check_car(car));
    assert.deepEqual(vs.decode('  `' + code.slice(0, 20) + '\n' + code.slice(20) + '`  '), vs.check_car(car));
  }
});

test('Code: the example in the docs', () => {
  const car = vs.decode(DOC_CODE);
  assert.equal(car.model, h8(H.chavosxs));
  assert.equal(vs.encode(car), DOC_CODE);
  assert.equal(car.plate, 'GT3  RSS');
  assert.deepEqual(car.name, ['18da80ad', 'f476ce8c']);
});

test('Code: parse errors', () => {
  const good = vs.encode(a_car());
  const cases = {
    share_empty: ['', '   ', '``', null],
    share_too_long: ['SGV1-' + 'A'.repeat(9000), 'x'.repeat(40000)],
    share_not_code: ['hello', 'SGV-AAAA', 'SG1-AAAA', 'https://example.com/SGV1-x'],
    share_outfit_code: ['SG1-L-y-YvfAAAAUTiHJACXWG6WwDrKGmPAKUKekY', 'sg1-j-AAAA'],
    share_version: ['SGV2-' + good.slice(5), 'SGV0-AAAA'],
    share_checksum: [good.slice(0, -1), good + 'A', good.slice(0, 10) + '!' + good.slice(11), 'SGV1-A', 'SGV1-AAAAA',
      good.slice(0, -4) + (good.slice(-4) !== 'AAAA' ? 'AAAA' : 'BBBB')],
  };
  for (const [code, texts] of Object.entries(cases)) for (const t of texts) assert.equal(err(() => vs.decode(t)), code, String(t).slice(0, 60));
  // a last character whose unused bits differ: the same bytes, written another way
  const d = good.slice(5);
  if (d.length % 4) {
    const other = ABC[ABC.indexOf(d.at(-1)) ^ 1];
    assert.equal(err(() => vs.decode('SGV1-' + d.slice(0, -1) + other)), 'share_checksum');
  }
});

test('Code: bad content behind a good checksum', () => {
  const good = vs.encode(a_car());
  const mh = H.chavosxs;
  const dec = (c) => err(() => vs.decode(c));
  assert.equal(dec(rebody(good, (b) => b.subarray(0, b.length - 3))), 'share_bad_code');               // bytes missing
  assert.equal(dec(rebody(good, (b) => Buffer.concat([b, Buffer.from([0, 0])]))), 'share_bad_code');   // left over
  assert.equal(dec(rebody(good, (b) => ((b.at(-1) & 1) === 0 ? Buffer.concat([b.subarray(0, -1), Buffer.from([b.at(-1) | 1])]) : b))),
    'share_bad_code');                                                                                   // padding not 0
  assert.equal(dec(bits_code([])), 'share_checksum');                                                  // nothing but a CRC
  assert.equal(dec(bits_code([[0, 8]])), 'share_bad_code');
  const head = [[mh, 32], [0, 1], [0, 1]];
  const one_word = [[0, 2], [1, 1], [0b111, 3], [0x12345678, 32], [1, 1]];                             // 1 raw word, 0 rows
  assert.notEqual(vs.decode(bits_code([...head, [0, 2], ...one_word])), null);
  assert.equal(dec(bits_code([...head, [3, 2], ...one_word])), 'share_bad_code');                       // plate kind 3
  assert.equal(dec(bits_code([[mh, 32], [0, 1], [1, 1], [120, 7], [1, 7], [0, 2], ...one_word])), 'share_bad_code');   // name 120
  assert.equal(dec(bits_code([[mh, 32], [0, 1], [1, 1], [0, 7], [0, 7], [0, 2], ...one_word])), 'share_bad_code');     // a name of no word
  const two_same = [[0, 2], [0b010, 3], [0b111, 3], [0x12345678, 32], [0b111, 3], [0x12345678, 32], [1, 1]];
  assert.equal(dec(bits_code([...head, [0, 2], ...two_same])), 'share_bad_code');                     // a word twice
  const zero = [[0, 2], [1, 1], [0b111, 3], [0, 32], [1, 1]];
  assert.equal(dec(bits_code([...head, [0, 2], ...zero])), 'share_bad_code');                         // a 0 word
  const past = [[0, 2], [1, 1], [0b110, 3], [0x7fff, 15], [1, 1]];
  assert.equal(dec(bits_code([...head, [0, 2], ...past])), 'share_bad_code');                         // past the table
  const garage_slot = [[0, 2], [1, 1], [0b111, 3], [0x12345678, 32], [0b010, 3], [1, 1], [0x1234, 32], [0b111, 3],
    [g.S_GARAGE, 32], [0, 1], [0, 1]];
  assert.equal(dec(bits_code([...head, [0, 2], ...garage_slot])), 'share_bad_code');                  // a garage slot
  assert.equal(dec(bits_code([[0x01020304, 32], [0, 1], [0, 1], [0, 2], ...one_word])), 'share_unknown_model');
  // words written against a build this port has differently
  const with_base = [[mh, 32], [0, 1], [0, 1], [0, 2], [2, 2], [vs._fingerprint(DONOR) ^ 1, 16], [0, 1], [DONOR.length, 8]];
  assert.equal(dec(bits_code(with_base)), 'share_base_changed');
  const missing = [[mh, 32], [0, 1], [0, 1], [0, 2], [1, 2], [0, 16], [1, 1], [1, 1], [1, 1], [1, 1]];
  assert.equal(dec(bits_code(missing)), 'share_base_changed');                                         // no stock build
});

test('Code: a typo anywhere is caught', () => {
  const rnd = rng(7);
  const sample = (k) => { const a = [...ABC]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, k); };
  const ok = new Set(['share_checksum', 'share_not_code', 'share_version', 'share_outfit_code']);
  for (const car of [a_car(), a_car({ words: DONOR.map(h8) })]) {
    const code = vs.encode(car);
    for (let i = 0; i < code.length; i++) {
      for (const c of i >= 5 ? sample(3) : ['X', '2']) {
        if (c === code[i]) continue;
        const e = err(() => vs.decode(code.slice(0, i) + c + code.slice(i + 1)));
        assert.ok(ok.has(e), `${i} ${c}: ${e}`);
      }
    }
    // two characters swapped
    for (let i = 5; i < code.length - 1; i++) {
      if (code[i] !== code[i + 1]) assert.equal(err(() => vs.decode(code.slice(0, i) + code[i + 1] + code[i] + code.slice(i + 2))), 'share_checksum', String(i));
    }
  }
});

test('Code: the shortening round trips every build', () => {
  let seen = 0;
  for (const mh of [...new Set(g.MODELS().keys())].sort((a, b) => a - b)) {
    for (const [kind, key, base] of vs.bases(mh)) {
      const words = [...base];
      const variants = [words];
      if (words.length > 8) {                                 // a few parts changed, as a player's car would be
        const w2 = [...words];
        w2.splice(3, 2);
        const mid = Math.floor(w2.length / 2);
        w2.splice(mid, 0, 0x0f0f0f0f, !w2.includes(vd.WORDS()[5]) ? vd.WORDS()[5] : 0x0e0e0e0e);
        // (Save Garage shuffles a copy of the last six here, which leaves the list as it is)
        variants.push(w2.filter((x, i) => !w2.slice(0, i).includes(x)));
      }
      for (const ws of variants) {
        const car = a_car({ model: h8(mh), words: ws.map(h8), rows: [] });
        const code = vs.encode(car);
        assert.deepEqual(vs.decode(code).words, car.words, `${h8(mh)} ${kind} ${key}`);
        assert.ok(code.length <= vs.encode(car, false).length);
      }
      seen++;
    }
  }
  assert.ok(seen > 300, String(seen));
  // a car that is a build exactly is a short code
  const [k0, r0] = [...sd.RECIPES()][0];
  const exact = vs.encode(a_car({ model: h8(Number(String(k0).split(',')[0])), words: r0.parts.map(h8), rows: [] }));
  assert.ok(exact.length < 50, exact);
  assert.equal(vs._code_base(exact), 'build');
});

test('Code: every look and recipe reads back', () => {
  for (const [k, r] of [...sd.RECIPES(), ...gl.LOOKS()]) {
    const mh = Number(String(k).split(',')[0]);
    const rows = r.children.map(([it, sl, eq]) => [h8(it), h8(sl), eq, 1]);
    const car = a_car({ model: h8(mh), preset: h8(r.saved_preset), words: r.parts.map(h8), rows });
    assert.deepEqual(vs.decode(vs.encode(car)), vs.check_car(car), String(k));
  }
});

// ---------------------------------------------------------------- File
test('File: round trip', () => {
  const cars = [{ ...a_car(), label: 'Chavos XS', note: 'my daily' }, a_car({ plate: 'BOB  RU ' })];
  const text = vs.build_file(cars);
  const back = vs.parse_file(text);
  assert.equal(back[0].label, 'Chavos XS');
  assert.deepEqual(back.map(only), [a_car(), a_car({ plate: 'BOB  RU ' })].map((c) => vs.check_car(c)));
  assert.deepEqual(vs.parse_file(Buffer.from(text, 'utf8')), back);
  assert.deepEqual(vs.read({ file: text }), back);
  assert.deepEqual(vs.read({ code: vs.encode(a_car()) }), [vs.check_car(a_car())]);
});

test('File: refused', () => {
  const ok = JSON.parse(vs.build_file([a_car()]));
  const f = (fn) => { const o = structuredClone(ok); fn(o); return JSON.stringify(o); };
  const v0 = (o) => o.vehicles[0];
  const cases = [
    ['share_bad_file', 'not json'], ['share_bad_file', '[]'], ['share_bad_file', 'NaN'],
    ['share_bad_file', f((o) => { o.format = 'save-garage-outfits'; })],
    ['share_version', f((o) => { o.version = 2; })],
    ['share_bad_file', f((o) => { o.extra = 1; })],
    ['share_bad_file', f((o) => { o.vehicles = []; })],
    ['share_bad_file', f((o) => { v0(o).evil = 1; })],
    ['share_bad_file', f((o) => { v0(o).label = '<script>'; })],
    ['share_bad_file', f((o) => { v0(o).note = 'x'.repeat(101); })],
    ['share_bad_file', f((o) => { v0(o).model = '0x123456'; })],
    ['share_bad_file', f((o) => { v0(o).plate = 'ab  cdef'; })],
    ['share_bad_file', f((o) => { v0(o).name = ['deadbeef', '00000000']; })],
    ['share_bad_file', f((o) => { v0(o).words.push(v0(o).words[0]); })],
    ['share_bad_file', f((o) => { v0(o).rows.push(['00000001', h8(g.SPOT[0]), false, 1]); })],
    ['share_bad_file', f((o) => { v0(o).rows.push(['00000001', v0(o).rows[0][1], false, 1]); })],
    ['share_bad_file', f((o) => { v0(o).rows[0][3] = 0; })],
    ['share_bad_file', f((o) => { v0(o).rows[0][2] = 1; })],
    ['share_bad_file', f((o) => { v0(o).words = Array.from({ length: 1099 }, (_, i) => h8(i + 1)); })],
    ['share_bad_file', Buffer.from([0xff, 0xfe])],
    ['share_too_big', f((o) => { o.vehicles = Array.from({ length: 41 }, () => o.vehicles[0]); })],
    ['share_too_big', 'x'.repeat(vs.MAX_FILE + 1)],
  ];
  for (const [code, text] of cases) assert.equal(err(() => vs.parse_file(text)), code, String(text).slice(0, 80));
  assert.equal(err(() => vs.read({})), 'share_empty');
});

// ---------------------------------------------------------------- ExportImport
const B = car_save();
const car_of = (b, key) => vs.exportCar(b, key, true);
const free_spot = (b) => g.read(b).spots.find((s) => s.free).id;
function new_key(out, old = B) {
  const before = new Set(g.read(old).vehicles.map((c) => c.key));
  return g.read(out).vehicles.find((c) => !before.has(c.key)).key;
}
const keyOf = (r) => Number(r.cols[g.V_KEY]) >>> 0;
// only the shared car (and the car it replaced) changed: every other row, record and section is as it was
function only_the_car_changed(before, out, key, replaced = null) {
  const v0 = g._view(new fl.Save(before).text(g.SEC_INV)), v1 = g._view(new fl.Save(out).text(g.SEC_INV));
  const rows = (v, skip) => new Map([...v.by_guid.values()].filter((r) => !skip.has(r.guid)).map((r) => [r.guid,
    [r.list, r.parent_guid, r.item, r.slot, Object.fromEntries(Object.entries(r.cols || {}).filter(([k]) => k !== g.P))]]));
  let gone = new Set();
  if (replaced) {
    const r0 = v0.vehicles.find((r) => keyOf(r) === parseInt(replaced, 16));
    gone = new Set(g._subtree(v0, r0.guid).map((r) => r.guid));
  }
  const r1 = v1.vehicles.find((r) => keyOf(r) === parseInt(key, 16));
  const added = new Set(g._subtree(v1, r1.guid).map((r) => r.guid));
  assert.deepEqual(rows(v0, gone), rows(v1, added));
  const recs = (x) => new Map(tu.recs(x).map((r) => [Number(r[g.K_REC_ID]) >>> 0, r]));
  const ra = recs(before), rb = recs(out);
  if (replaced) ra.delete(parseInt(replaced, 16));
  rb.delete(parseInt(key, 16));
  assert.deepEqual(ra, rb);
  const s0 = new fl.Save(before), s1 = new fl.Save(out);
  const changed = s0.ents.map((e, i) => (s0.secs[i] !== s1.secs[i] ? e[0] >>> 0 : null)).filter((x) => x !== null);
  const may = new Set([g.SEC_INV, g.SEC_VEH, fl.STATS, vc.SEC].map((x) => x >>> 0));   // as an add: owned, and in the compendium
  for (const c of changed) assert.ok(may.has(c), h8(c));
}

test('Export drops the tracker and cargo and keeps the rest', () => {
  const x = vs.exportCar(car_save({ paint_qty: 3 }), '00001001');
  const car = x.car;
  assert.deepEqual(car.name, ['18da80ad', 'f476ce8c']);
  assert.equal(x.appName, 'Dream Car');
  assert.equal(car.preset, '25fd8a86');
  assert.equal(car.plate, 'GT3  RSS');
  assert.deepEqual(x.dropped, { trackerWords: 0, marker: 0, plateWords: 0, trackerRows: 1, cargoRows: 1 });
  assert.deepEqual(car.rows.map((r) => r[1]), [TRUNK, TURBO_ROW, WEAR, PAINT, ODD].map(([s]) => h8(s)));
  assert.deepEqual(car.rows[2].slice(2), [true, 1]);
  assert.deepEqual(car.rows[3].slice(2), [false, 3]);
  assert.deepEqual(vs.decode(x.code), car);
  assert.ok(x.length < x.plainLength);
  assert.ok(x.length <= x.tablesLength);
});

test('Export and import: the plate words', () => {
  const ws = [...DONOR.slice(0, 40), PLATE_WORD, g.ADVANCED_TRACKER, vs.MARKER];
  const held = vs.exportCar(car_save({ words: ws }), '00001001');                     // a plate of its own: the word goes
  assert.ok(!held.car.words.includes(h8(PLATE_WORD)));
  assert.equal(held.dropped.plateWords, 1);
  assert.equal(held.dropped.trackerWords, 1);
  assert.equal(held.dropped.marker, 1);
  const ph = vs.exportCar(car_save({ words: ws, plate: 'BOB  RU\x00' }), '00001001');  // no plate of its own: the word is the plate
  assert.ok(ph.car.words.includes(h8(PLATE_WORD)));
  assert.equal(ph.car.plate, 'BOB  RU\x00');
  assert.equal(ph.plate ?? null, null);
  // imported as it is, the word stays; imported with a plate written, it goes
  let [out] = g.apply(B, { shared: [{ code: ph.code, spot: free_spot(B) }], experimental: true });
  assert.ok(car_of(out, new_key(out)).car.words.includes(h8(PLATE_WORD)));
  [out] = g.apply(B, { shared: [{ code: ph.code, spot: free_spot(B), plate: 'ABC 123' }], experimental: true });
  const back = car_of(out, new_key(out));
  assert.ok(!back.car.words.includes(h8(PLATE_WORD)));
  assert.equal(back.plate, 'ABC  123');
});

test('Import into a free spot of another save', async () => {
  const x = vs.exportCar(B, '00001001');
  let other = car_save({ second: 'tulip', tracker: false, cargo: false, name: [0, 0], preset: 0, plate: 'AAA  111' });
  // the other save has the same car at spot 0: take it out first, so its spot is free too
  [other] = g.apply(other, { remove: ['00001001'] });
  const spot = free_spot(other);
  const [out, log] = await A.apply(other, { garage: { shared: [{ code: x.code, spot }], experimental: true } });
  const step = log.find((e) => e.step === 'shared');
  assert.equal(step.experimental, true);
  assert.equal(step.tested, true);
  assert.equal(step.appName, 'Dream Car');
  assert.equal(step.plate, 'GT3  RSS');
  assert.deepEqual(car_of(out, step.key).car, x.car);
  only_the_car_changed(other, out, step.key);
  const r = g.read(out).vehicles.find((c) => c.key === step.key);
  assert.deepEqual([r.appName, r.plate, r.spotId], ['Dream Car', 'GT3  RSS', spot]);
  assert.deepEqual(r.nameWords, ['18da80ad', 'f476ce8c']);
  // no identity of the sender: fresh GUIDs, serial and key
  const v = g._view(new fl.Save(out).text(g.SEC_INV));
  const row = v.vehicles.find((rr) => keyOf(rr) === parseInt(step.key, 16));
  assert.equal(Number(row.cols[g.V_BITS]) >>> 0, g.PARKED_BITS >>> 0);
  assert.equal(Number(row.cols[g.V_OWNER]), 0);
  assert.notEqual(step.key, '00001001');
  // applying the same edit again with the spot it took changes nothing
  const [again] = g.apply(out, { shared: [{ code: x.code, spot }], experimental: true });
  assert.ok(Buffer.from(again).equals(Buffer.from(out)));
});

test('Import replacing a car of another model', () => {
  const x = vs.exportCar(B, '00001001');
  const [out, log] = g.apply(B, { shared: [{ code: x.code, replace: '00001002' }], experimental: true });
  assert.deepEqual(log.filter((e) => e.what === 'garage').map((e) => e.step).slice(0, 2), ['remove', 'shared']);
  const key = log.find((e) => e.step === 'shared').key;
  assert.deepEqual(car_of(out, key).car, x.car);
  only_the_car_changed(B, out, key, '00001002');
  const moved = g.read(out).vehicles.find((c) => c.key === key);
  const old = g.read(B).vehicles.find((c) => c.key === '00001002');
  assert.equal(moved.spotId, old.spotId);
});

test('Import into the same save, and over itself', () => {
  const x = vs.exportCar(B, '00001001');
  const [out] = g.apply(B, { shared: [{ code: x.code }], experimental: true });       // the first free spot
  const key = new_key(out);
  assert.deepEqual(car_of(out, key).car, x.car);
  only_the_car_changed(B, out, key);
  const [out2] = g.apply(B, { shared: [{ car: x.car, replace: '00001001' }], experimental: true });
  const key2 = new_key(out2);
  assert.deepEqual(car_of(out2, key2).car, x.car);
  only_the_car_changed(B, out2, key2, '00001001');
});

test('Import with a name and plate set first', () => {
  const x = vs.exportCar(B, '00001001');
  const [out] = g.apply(B, { shared: [{ code: x.code, plate: 'SG 007', name: ['11020859', '00000000'] }], experimental: true });
  const back = car_of(out, new_key(out));
  assert.equal(back.plate, 'SG   007');
  assert.equal(back.appName, 'Dragway');
  assert.deepEqual(back.car.words, x.car.words);
  assert.equal(err(() => g.apply(B, { shared: [{ code: x.code, plate: 'TOO LONGX' }], experimental: true })), 'plate_too_long');
  assert.equal(err(() => g.apply(B, { shared: [{ code: x.code, name: ['12345678', '00000000'] }], experimental: true })), 'share_bad_code');
});

test('A vehicle file goes in the same way', () => {
  const x = vs.exportCar(B, '00001001');
  const cars = vs.parse_file(vs.build_file([{ ...x.car, label: 'Chavos XS' }]));
  const [out] = g.apply(B, { shared: [{ car: only(cars[0]) }], experimental: true });
  assert.deepEqual(car_of(out, new_key(out)).car, x.car);
});

function foreign_body_part(mh) {
  const own = vs._own_words(mh);
  for (const [other, slots] of gm.MODS()) {
    if (other !== mh && slots.bumper_f) for (const w of gm.words(slots.bumper_f[0])) if (!own.has(w)) return w;
  }
  assert.fail('no foreign part');
}

test('Import refusals', () => {
  const x = vs.exportCar(B, '00001001');
  const code = x.code;
  const go = (entry, exp = true, b = B) => err(() => g.apply(b, { shared: [entry], experimental: exp }));
  assert.equal(go({ code }, false), 'experimental_only');
  assert.equal(go({ code, spot: `${g.read(B).vehicles[0].spotId.split(':')[0]}:0` }), 'spot_taken');
  assert.equal(go({ code, replace: '0000abcd' }), null);                               // no such car: a clean no-op
  assert.equal(go({ code, spot: 'zz' }), 'bad_spot');
  assert.equal(go({ code, car: x.car }), 'bad_request');
  assert.equal(go({ code, spot: free_spot(B), replace: '00001002' }), 'bad_request');
  assert.equal(go({ code: 'SG1-L-y-YvfAAAAUTiHJACXWG6WwDrKGmPAKUKekY' }), 'share_outfit_code');
  const [full] = g.apply(B, { shared: [{ code }], experimental: true });
  assert.equal(go({ code }, true, full), 'no_free_spot');

  const car = (k) => ({ car: { ...x.car, ...k } });
  assert.equal(go(car({ model: '01020304' })), 'share_unknown_model');
  assert.equal(go(car({ model: h8(g.J('crane')) })), 'model_held_back');
  assert.equal(go(car({ model: h8(H.dominatorbuggy) })), 'share_edition_car');
  assert.equal(go(car({ model: h8(H.deviant), rows: [] })), 'share_edition_missing');
  assert.equal(go(car({ words: [...x.car.words, h8(g.INTEGRATED_TRACKER)] })), 'share_tracker');
  assert.equal(go(car({ words: [...x.car.words, h8(vs.MARKER)] })), 'share_tracker');
  assert.equal(go(car({ rows: [...x.car.rows, ['24532939', '00000077', false, 1]] })), 'share_tracker');
  assert.equal(go(car({ rows: [...x.car.rows, ['00000077', h8(TRACKER_ROW[0]), false, 1]] })), 'share_tracker');
  assert.equal(go(car({ words: [...x.car.words, h8(foreign_body_part(H.chavosxs))] })), 'share_wrong_part');
  const other_slot = h8(g.J('slotid_vmod_comet7_base_bumper_f'));
  assert.equal(go(car({ rows: [...x.car.rows, ['00000077', other_slot, false, 1]] })), 'share_wrong_part');
  // ROWS UNDER A CAR: a row that is no car's (a gun or garment, another vehicle, a count other than 1, a trunk or
  // registration row that isn't one) is refused, whatever the code says
  const gun = ITEMS.find((i) => i.k === 'weapon').id;
  const garment = ITEMS.find((i) => i.k === 'clothing');
  const rows = x.car.rows;
  for (const bad of [[gun, '0badc0d1', false, 1], [h8(g.MODELS().get(H.comet7).item), '0badc0d1', false, 1],
    ['0badf00e', garment.s, false, 1], ['0badf00e', '0badc0d1', false, 2],
    [garment.id, '0badc0d1', false, 1], ['0badf00e', h8(g.S_REGISTRATION), true, 1],
    [h8(g.REGISTRATION_ITEM), h8(g.S_REGISTRATION), false, 1],
    [h8(g.REGISTRATION_ITEM), '0badc0d1', true, 1]]) {
    assert.equal(go(car({ rows: [...rows, bad] })), 'share_foreign_row', JSON.stringify(bad));
  }
  const trunk = rows.findIndex((r) => r[1] === h8(g.S_TRUNK));
  for (const bad of [['0badf00e', h8(g.S_TRUNK), false, 1], [rows[trunk][0], h8(g.S_TRUNK), true, 1]]) {
    assert.equal(go(car({ rows: [...rows.slice(0, trunk), bad, ...rows.slice(trunk + 1)] })), 'share_foreign_row', JSON.stringify(bad));
  }
  assert.equal(go(car({ rows: [...rows, [rows[trunk][0], '0badc0d1', false, 1]] })), 'share_foreign_row');
  assert.equal(go({ code: vs.exportCar(car_save({ paint_qty: 3 }), '00001001').code }), 'share_foreign_row');
  // the registration row the game writes under the edition cars, and a trunk of size 10 (a game-written Toros)
  const okRows = [...rows.slice(0, trunk), [h8(g.J('vehicle_trunk_storage_10')), h8(g.S_TRUNK), false, 1], ...rows.slice(trunk + 1),
    [h8(g.REGISTRATION_ITEM), h8(g.S_REGISTRATION), true, 1]];
  assert.equal(vs.catalogue_check(vs.check_car({ ...x.car, rows: okRows })).variant, null);
  // a shared rim or tow hitch of another model is no sign of a wrong code (the owner's cars carry them)
  const own = vs._own_words(H.chavosxs);
  let rim = null;
  for (const [mh, sl] of gm.MODS()) {
    if (mh === H.chavosxs || !sl.rims) continue;
    rim = gm.words(sl.rims[0]).find((w) => !own.has(w)) ?? null;
    if (rim !== null) break;
  }
  assert.equal(vs.catalogue_check(vs.check_car({ ...x.car, words: [...x.car.words, h8(rim)] })).variant, null);
});

test('An edition model into a save with the edition', () => {
  const x = vs.exportCar(B, '00001001');
  const car = { ...x.car, model: h8(H.deviant), rows: [] };
  const [with_ed] = g.apply(B, { add: [{ model: h8(H.dominatorbuggy), edition: true }] });
  const [, log] = g.apply(with_ed, { shared: [{ car }], experimental: true });
  assert.ok(log.some((e) => e.step === 'shared'));
  assert.equal(vs.preview(B, car).refused, 'share_edition_missing');
});

test('Export refusals', () => {
  assert.equal(err(() => vs.exportCar(B, '0000abcd')), 'stale_item');
  assert.equal(err(() => vs.exportCar(B, 'zz')), 'bad_request');
  const phone = tu._make_phone_save([{ model: 'comet7', storage: 'pool', key: 0x2001, serial: 0x7001 }]);
  assert.equal(err(() => vs.exportCar(phone, '00002001')), 'share_not_parked');
  const tracked = tu._make_phone_save([], [0x5000]);
  assert.equal(err(() => vs.exportCar(tracked, '00001001')), 'vehicle_active');
  const s = new fl.Save(B);
  s.set_text(g.SEC_VEH, synth.code_section(g.SEC_VEH, { [g.K_RECORDS]: tu.recs(B).filter((r) => (Number(r[g.K_REC_ID]) >>> 0) !== KEY) }));
  assert.equal(err(() => vs.exportCar(s.build(), '00001001')), 'share_no_record');
  const r = Object.fromEntries(g.read(B).vehicles.map((c) => [c.key, c]));
  assert.equal(r['00001001'].shareable, true);
  assert.equal(r['00001001'].shareWhy ?? null, null);
});

test('Preview', () => {
  const x = vs.exportCar(B, '00001001');
  const p = vs.preview(B, x.car);
  assert.equal(p.refused, null);
  assert.equal(p.summary.appName, 'Dream Car');
  assert.equal(p.summary.plate, 'GT3  RSS');
  assert.ok(p.summary.upgrades.includes('Turbo'));
  assert.equal(p.summary.trunk, 4);
  assert.equal(p.check.label, g.model_label(H.chavosxs));
  let t = vs.preview(B, x.car, { spot: free_spot(B) });
  assert.ok(t.trial.log.some((e) => e.step === 'shared'));
  t = vs.preview(B, x.car, { spot: g.read(B).vehicles[0].spotId });
  assert.equal(t.trial.refused, 'spot_taken');
});

// ---------------------------------------------------------------- what Savit's routes do with these
test('Savit: share then import, as /api/sg/vehicle-export and vehicle-import do', () => {
  const x = vs.exportCar(B, '00001001');
  const file = vs.build_file([{ ...x.car, label: `${x.label} "${x.appName}"` }]);
  assert.match(x.code, /^SGV1-/);
  assert.equal(x.appName, 'Dream Car');
  assert.equal(vs.parse_file(file)[0].label, `${x.label} "Dream Car"`);
  const [car] = vs.read({ code: x.code });
  const p = vs.preview(B, car);
  assert.equal(p.refused, null);
  assert.deepEqual(p.car, x.car);
  assert.equal(p.code, x.code);
  const t = vs.preview(B, x.car, { spot: free_spot(B) }, 'NEW 123');
  assert.equal(t.trial.log.find((e) => e.step === 'shared').plate, 'NEW  123');
  assert.equal(vs.read({ file }).length, 1);
  assert.equal(err(() => vs.read({ code: 'SGV1-AAAA' })), 'share_checksum');
  assert.equal(err(() => vs.read({})), 'share_empty');
});

test('Savit: every refusal of the share module has words on the Garage page', () => {
  const src = fs.readFileSync(new URL('../../lib/sg/vehicleshare.mjs', import.meta.url), 'utf8');
  const page = fs.readFileSync(new URL('../../public/areas/garage.js', import.meta.url), 'utf8');
  const codes = new Set([...src.matchAll(/_err\('([a-z_]+)'/g)].map((m) => m[1]));
  assert.ok(codes.has('share_wrong_part'));
  assert.ok(codes.has('share_foreign_row'));
  const why = page.slice(page.indexOf('const V_WHY = {'), page.indexOf('const vWhy'));
  for (const c of codes) assert.ok(why.includes(`${c}:`), c);
});
