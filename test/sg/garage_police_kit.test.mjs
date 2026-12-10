// Port of NotHGM/save-garage tests/test_garage_police_kit.py (GPL-3.0, with the additional terms in NOTICE): the game's
// police liveries (by department), light pattern sets and siren sound part of a police car (garage.mjs LIGHTS AND
// SIREN, 1.54.0, experimental; data in garagepolicekit). Synthetic saves. Left out: the page's controls (ThePage:
// save-garage's own ui/app.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import * as T from './garagesynth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as gmods from '../../lib/sg/garagemods.mjs';
import * as gp from '../../lib/sg/garagepolice.mjs';
import * as gpk from '../../lib/sg/garagepolicekit.mjs';
import * as gpv from '../../lib/sg/garagepolicevariants.mjs';

const J = money.joaat;
const hex8 = T.hex8;
const BUFFALO6 = J('buffalo6');
const VBPD = 0x05945925, LHP = 0x99b774ca, VCPD = 0x888559ca;     // '19 Buffalo liveries: Vice Beach, Highway Patrol, Vice City
const LIGHTS_VB = 0x5603ac09, LIGHTS_LHP = 0x870403ea;            // light sets: red and blue (Vice Beach ...), blue (Highway Patrol)
const SOUND = 0xe98f6ca0;
const POLICE_WORDS = [0x11111111, 0xb7ec0dd7, VBPD, 0x22222222, LIGHTS_VB, ...gp.POLICE_MARKERS];

const words_of = (b, idx = 0) => garage.record_words(garage._record_raw(T.recs(b)[idx]));

// ---------------------------------------------------------------- Data
test('Data: kit tables', () => {
  const depts = new Set(Object.keys(gpk.DEPARTMENTS()));
  assert.equal(gpk.DEPARTMENTS().lhp, 'Leonida Highway Patrol');
  assert.ok(gpk.SIREN_SOUNDS().has(gp.POLICE_MARKERS[1]));      // the "police marker" e98f6ca0 is the siren sound part
  const bad = new Set([...garage.TRACKER_WORDS.keys(), ...garage.TRACKER_ITEMS.keys()]);
  const subset = (ds) => ds.every((d) => depts.has(d));
  for (const [mh, k] of gpk.MODELS()) {
    assert.ok(gp.POLICE_MODEL_HASHES().has(mh) || mh === J('ambulance'), hex8(mh));
    for (const w of k.sound) assert.ok(gpk.SIREN_SOUNDS().has(w));
    for (const [w, ds] of k.liveries) {
      assert.ok(subset(ds), `${hex8(mh)} ${ds}`);
      assert.ok(!bad.has(w));
    }
    for (const [w, col, n, ds] of k.lights) {
      assert.ok(['red_blue', 'blue', 'amber'].includes(col));
      assert.ok(n > 0);
      assert.ok(subset(ds));
      assert.ok(!bad.has(w));
    }
  }
  // the department liveries are the mod editor's livery options of the model too (one word in the livery slot)
  for (const [mh, k] of gpk.MODELS()) {
    const e = (gmods.MODS().get(mh) || {}).livery;
    for (const [w, ds] of k.liveries) {
      if (ds.length) assert.ok(new Set(gmods.words(e[0])).has(w), `${hex8(mh)} ${hex8(w)}`);
    }
  }
  const b6 = gpk.MODELS().get(BUFFALO6);
  assert.deepEqual(new Map(b6.liveries).get(LHP), ['lhp']);
  assert.deepEqual(b6.lights.filter((x) => x[0] === LIGHTS_LHP).map((x) => x[1]), ['blue']);
  assert.deepEqual(b6.sound, [SOUND]);
});

test('Data: saved looks read as the game names them', () => {
  const looks = Object.fromEntries(garage.police_looks().map((x) => [x.id, x]));
  assert.deepEqual(looks[hex8(BUFFALO6)].kit, { livery: hex8(VBPD), lights: hex8(LIGHTS_VB), sound: hex8(SOUND) });
  const slick = gpv.VARIANTS().find((v) => v.model_name === 'tempesta' && v.config === 22);
  assert.equal(looks[hex8(slick.key)].kit.sound, null);        // the Tempesta slicktop lists no siren sound
});

// ---------------------------------------------------------------- Edits
const edits = () => T._make_garage_save([
  { model: 'buffalo6', spot: 0, key: 0x1001, words: POLICE_WORDS },
  { model: 'buffalo6', spot: 1, key: 0x1002, words: [0x33333333, LIGHTS_VB, VBPD] },
]);
const car = (b, key) => garage.read(b).vehicles.find((v) => v.key === key);

test('Edits: read', () => {
  const b = edits();
  const r = garage.read(b);
  const kit = r.sirens.kits[hex8(BUFFALO6)];
  assert.ok(kit.liveries.some((x) => isDeepStrictEqual(x, { hash: hex8(LHP), departments: ['lhp'] })));
  assert.equal(r.sirens.departments.vbpd, 'Vice Beach Police');
  const c = car(b, '00001001');
  assert.deepEqual([c.siren.livery, c.siren.lights, c.siren.sound], [hex8(VBPD), hex8(LIGHTS_VB), hex8(SOUND)]);
  const c2 = car(b, '00001002');                   // no markers and no bar, but the department's livery and lights
  assert.ok(c2.sirenEdit);
  assert.equal(c2.siren.sound, null);
});

test('Edits: livery lights in place and idempotent', () => {
  const b = edits();
  const want = { key: '00001001', livery: hex8(LHP), lights: hex8(LIGHTS_LHP) };
  const [out, log] = garage.apply(b, { experimental: true, sirens: [want] });
  assert.deepEqual(words_of(out), [0x11111111, 0xb7ec0dd7, LHP, 0x22222222, LIGHTS_LHP, ...gp.POLICE_MARKERS]);
  assert.ok(log[0].label.includes('Leonida Highway Patrol'), log[0].label);
  assert.ok(log[0].experimental);
  assert.deepEqual(words_of(out, 1), words_of(b, 1));              // the other car as it was
  assert.equal(new fl.Save(out).text(money.SEC_INV), new fl.Save(b).text(money.SEC_INV));
  const [o2, l2] = garage.apply(out, { experimental: true, sirens: [want] });
  assert.equal(o2, out);
  assert.deepEqual(l2, []);
  const c = car(out, '00001001');
  assert.deepEqual([c.siren.livery, c.siren.lights], [hex8(LHP), hex8(LIGHTS_LHP)]);
  assert.equal(c.trackerKind, null);
});

test('Edits: siren sound part', () => {
  const b = edits();
  const [out, log] = garage.apply(b, { experimental: true, sirens: [{ key: '00001002', sound: true }] });
  assert.deepEqual(words_of(out, 1), [0x33333333, LIGHTS_VB, VBPD, SOUND]);
  assert.ok(log[0].label.includes('siren sound part'), log[0].label);
  let [o, l] = garage.apply(out, { experimental: true, sirens: [{ key: '00001002', sound: true }] });
  assert.equal(o, out);
  assert.deepEqual(l, []);
  [o, l] = garage.apply(b, { experimental: true, sirens: [{ key: '00001001', sound: true }] });
  assert.equal(o, b);
  assert.deepEqual(l, []);
});

test('Edits: refusals', () => {
  const b = edits();
  const buffalo = new Map(gpk.MODELS().get(BUFFALO6).liveries);
  const other = gpk.MODELS().get(J('stanierg2')).liveries.map(([w]) => w).find((w) => !buffalo.has(w));
  for (const [choice, code] of [
    [{ sirens: [{ key: '00001001', livery: hex8(LHP) }] }, 'experimental_only'],
    [{ experimental: true, sirens: [{ key: '00001001', livery: '12345678' }] }, 'bad_request'],
    [{ experimental: true, sirens: [{ key: '00001001', lights: hex8(VBPD) }] }, 'bad_request'],
    [{ experimental: true, sirens: [{ key: '00001001', sound: false }] }, 'bad_request'],
    [{ experimental: true, sirens: [{ key: '00001001', paint: hex8(LHP) }] }, 'bad_request'],
    [{ experimental: true, sirens: [{ key: '00001001', livery: hex8(other) }] }, 'police_kit_none'],
  ]) assert.throws(() => garage.apply(b, choice), T.code(code), JSON.stringify(choice));
});

test('Edits: on an added police car', () => {
  const base = T._make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001 }]);
  const s = new fl.Save(base);
  const v = garage._view(s.text(money.SEC_INV));
  const ctx = garage._context(s, v);
  const req = garage._choice({ add: [{ model: hex8(BUFFALO6), police: true,
    siren: { livery: hex8(LHP), lights: hex8(LIGHTS_LHP) } }], experimental: true });
  const [gives, adds] = garage._plan(req, v, ctx);
  const [, recs] = garage._build(v, ctx, gives, adds);
  assert.equal(recs.length, 1);
  const [key, d] = recs[0];
  const words = garage.record_words(garage._record_raw_bytes(d, null, garage.DEFAULT_FOOTER, key)[0]);
  const look = gp.police_parts(BUFFALO6);
  assert.equal(words.length, look.length - 1);                     // the look less its tracker word, nothing more
  assert.equal(words.indexOf(LHP), look.filter((w) => w !== 0x3a402c7e).indexOf(VBPD));   // in the old livery's place
  assert.ok(words.includes(LIGHTS_LHP));
  assert.ok(!words.includes(VBPD));
  assert.ok(!words.includes(LIGHTS_VB));
});

// ---------------------------------------------------------------- RealSave
test('RealSave: round trip', { skip: "needs save-garage's private 1.45.0 PS5 test save (REAL, a police '19 Buffalo in the Vice Beach livery; not on this machine)" }, () => {});
