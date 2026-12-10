// Port of NotHGM/save-garage tests/test_garage_85_jugular.py (GPL-3.0, with the additional terms in NOTICE): two garage
// add paths that put cars in the game that it doesn't show right. GitHub issue #85: the GTA+ Elegy added to the GTA+
// garage showed on the map but the garage stayed empty; the game delivers that car itself and its record names a GTA+
// variant model, so the edition add of the Elegy is refused unless experimental: true (edition_not_delivered), and a car
// added that way comes out again by removing it by its spot. Discord "Jugular gifted": a car added with no record spawns
// on its brake discs; the Jugular and 12 more garage_seen models have only a build of the game's own configuration
// (GAME VARIANTS, 1.54.0), so without experimental the add is experimental_only, and "record": "none" is
// no_record_asked for a model that has a record. Synthetic saves for the plan-level gates. Left out: nothing. The
// copyedits tests are todo (copyedits is not ported). The owner's game-only saves (A0, B7a, the 15 GAME_ONLY saves) and
// Autosave run on realSaves() instead, each check on the saves that meet its precondition (A0: no Elegy row; B7a: the
// Elegy waiting; REAL: room for an add, a parked car), skipping when none does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from './garagesynth.mjs';
import { realSaves, hasRealSaves } from './real.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as gd from '../../lib/sg/garagedata.mjs';
import { u32 } from '../../lib/sg/py.mjs';

const exists = (m) => fs.existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url));
const needsCopy = !exists('copyedits') && 'needs copyedits';
const copyedits = needsCopy ? null : await import('../../lib/sg/copyedits.mjs');

const { hex8 } = T;
const JUGULAR = garage.J('jugular');                    // 0xf38c4245, garage_seen, no donor record and no stock build
const ELEGY = garage.J('elegy');                        // the GTA+ Elegy as an edition car (and the base '90 Elegy)
const GPLUS = 0xa5e222d4;                               // the GTA+ garage ("Crosstown Garage", Caledonia Boulevard)
const BALLER = 0x08852855;                              // a garage_seen model with a stock build and a clean donor
// the garage_seen models no save and no stock build has a record for (14 on 3 Dec 2026; 13 since 1.51.0, whose
// garagestock has the Esskey's PS5-tested build: tools/gen_garagestock_ps5.py); since 1.54.0 each has a game data build
const GAME_BUILD_SEEN = new Set(['Asterope GZ', 'Street Blazer', 'FAN-E', "'85 Emperor", "'78 Journey", 'Jugular', 'Sojourn',
  'Nimbe', 'Ragno', "'86 Rancher", "'70 Reclaimer", "'82 Ruiner", 'Transient']);

// garage._plan on a save (no write): [gives, adds].
function plan(b, choice) {
  const s = new fl.Save(b);
  const v = garage._view(s.text(money.SEC_INV));
  return garage._plan(garage._choice(choice), v, garage._context(s, v));
}
const vehicles = (b) => garage.read(b).vehicles;
const synthSave = () => T._make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001 }]);   // two spots free

// ---------------------------------------------------------------- NoRecordGate
// no_parts_record: a non-edition car that would go in without a record needs experimental: true.
test('NoRecordGate: jugular has only a game data build', () => {
  assert.equal(garage.MODELS().get(JUGULAR).tag, 'garage_seen');
  assert.ok(!gd.DONORS().has(JUGULAR));
  assert.equal(garage._donor(JUGULAR, false).source, 'gamedata');
  assert.equal(garage._record_mode({ model: JUGULAR, edition: false, record: 'auto' }), 'donor');
});

test('NoRecordGate: jugular refused without experimental', () => {
  const b = synthSave();
  assert.throws(() => plan(b, { add: [{ model: hex8(JUGULAR) }] }), T.code('experimental_only'));
});

test('NoRecordGate: explicit none refused without experimental', () => {
  const b = synthSave();
  // the Baller has a record (GitHub #196)
  assert.throws(() => plan(b, { add: [{ model: hex8(BALLER), record: 'none' }] }), T.code('no_record_asked'));
});

test('NoRecordGate: jugular with experimental is the old no record shape', () => {
  const [mode, , nrec, nv] = T._add_rows(synthSave(), hex8(JUGULAR), { record: 'none', experimental: true });
  assert.deepEqual([mode, nrec], ['none', 0]);
  assert.equal(u32(nv.cols[garage.V_KEY]), 0);
  assert.equal(nv.cols[garage.V_BITS], 0);
});

test('NoRecordGate: jugular with experimental gets the game data record', () => {
  const [mode, , nrec, nv] = T._add_rows(synthSave(), hex8(JUGULAR), { experimental: true });
  assert.deepEqual([mode, nrec], ['donor', 1]);
  assert.notEqual(u32(nv.cols[garage.V_KEY]), 0);
  assert.equal(nv.cols[garage.V_BITS], garage.PARKED_BITS);
});

test('NoRecordGate: a model with a record needs no flag', () => {
  const [, adds] = plan(synthSave(), { add: [{ model: hex8(BALLER) }] });
  assert.equal(adds[0].mode, 'donor');
});

test('NoRecordGate: fill plan leaves no record models out unless unseen', () => {
  const b = synthSave();
  const dflt = new Set(garage.fill_plan(b, [hex8(JUGULAR), hex8(BALLER)]).add.map((a) => parseInt(a.model, 16)));
  assert.deepEqual(dflt, new Set([BALLER]));
  const wide = garage.fill_plan(b, [hex8(JUGULAR)], true);
  assert.deepEqual(wide.add.map((a) => parseInt(a.model, 16)), [JUGULAR]);
});

test('NoRecordGate: read flags exactly the models without a record', () => {
  const cat = new Map(garage.read(synthSave()).catalogue.map((c) => [parseInt(c.model, 16), c]));
  const flagged = new Set([...cat].filter(([, c]) => c.noRecord && c.tag === 'garage_seen').map(([mh]) => garage.MODELS().get(mh).label));
  assert.deepEqual(flagged, new Set());
  const built = new Set([...cat].filter(([, c]) => c.gameBuild && c.tag === 'garage_seen').map(([mh]) => garage.MODELS().get(mh).label));
  assert.deepEqual(built, GAME_BUILD_SEEN);
  assert.ok(!cat.get(JUGULAR).noRecord);
  assert.equal(cat.get(JUGULAR).donor.source, 'gamedata');
  assert.ok(!cat.get(BALLER).noRecord);
  for (const [mh, c] of cat) {                          // noRecord is exactly what record 'auto' resolves to
    assert.equal(c.noRecord, garage._record_mode({ model: mh, edition: false, record: 'auto' }) === 'none', hex8(mh));
  }
});

// ---------------------------------------------------------------- EditionGate
// edition_not_delivered: the GTA+ Elegy needs experimental: true; the other two edition cars are unchanged.
test('EditionGate: elegy refused both ways without experimental', () => {
  const b = synthSave();
  for (const rec of ['none', 'donor', 'auto']) {
    assert.throws(() => plan(b, { add: [{ model: hex8(ELEGY), edition: true, record: rec }] }), T.code('edition_not_delivered'), rec);
  }
});

test('EditionGate: elegy with experimental plans spot 0 of the gtaplus garage', () => {
  const [gives, adds] = plan(synthSave(), { add: [{ model: hex8(ELEGY), edition: true, record: 'donor' }], experimental: true });
  assert.equal(adds[0].kind, 'edition');
  assert.ok(gives.includes(GPLUS));                     // delivered with its garage, as before
});

test('EditionGate: copy keeps experimental edition opt in', { todo: needsCopy }, () => {
  const b = synthSave();
  const elegy = { model: hex8(ELEGY), edition: true, record: 'donor' };
  const baller = { model: hex8(BALLER) };
  const copied = copyedits._garage(b, { add: [elegy, baller], experimental: true }, []);
  assert.ok(copied.experimental);
  assert.equal(plan(b, copied)[1].length, 2);
});

test('EditionGate: copy does not enable experiments for ordinary adds', { todo: needsCopy }, () => {
  const b = synthSave();
  const baller = { model: hex8(BALLER) };
  const copied = copyedits._garage(b, { add: [baller], experimental: true }, []);
  assert.ok(!('experimental' in copied));
  assert.equal(plan(b, copied)[1].length, 1);
});

test('EditionGate: copy does not grant experimental edition opt in', { todo: needsCopy }, () => {
  const b = synthSave();
  const elegy = { model: hex8(ELEGY), edition: true };
  const copied = copyedits._garage(b, { add: [elegy] }, []);
  assert.ok(!('experimental' in copied));
});

test('EditionGate: copy keeps experimental for scooterbrothers and armed even when owned', { todo: needsCopy }, () => {
  const buzzard = garage.J('buzzard'), banshee = garage.J('banshee');
  const dst = T._make_garage_save([{ model: 'buzzard', spot: 0, key: 0x1001 }]);
  const call = { model: hex8(buzzard), slotModel: hex8(banshee), armed: true, spot: '00000040:0' };
  const copied = copyedits._garage(dst, { add: [call], experimental: true }, []);
  assert.ok(copied.experimental);
  assert.equal((copied.add || []).length, 1);
  assert.equal(copied.add[0].slotModel, hex8(banshee));
  assert.ok(copied.add[0].armed);
  assert.equal(plan(dst, copied)[1].length, 1);
});

test('EditionGate: copy keeps experimental for record none and unseen native models', { todo: needsCopy }, () => {
  const b = synthSave();
  const baller_none = { model: hex8(BALLER), record: 'none' };
  const copied_none = copyedits._garage(b, { add: [baller_none], experimental: true }, []);
  assert.ok(copied_none.experimental);
  assert.equal(plan(b, copied_none)[1].length, 1);

  const ambulance = { model: hex8(garage.J('ambulance')) };
  const copied_unseen = copyedits._garage(b, { add: [ambulance], experimental: true }, []);
  assert.ok(copied_unseen.experimental);
  assert.equal(plan(b, copied_unseen)[1].length, 1);
});

test('EditionGate: other edition cars are not gated', () => {
  const b = synthSave();
  for (const name of Object.keys(gd.EDITION_CARS())) {
    if (garage.J(name) === ELEGY) continue;
    const [, adds] = plan(b, { add: [{ model: hex8(garage.J(name)), edition: true }] });
    assert.equal(adds[0].kind, 'edition', name);
  }
});

test('EditionGate: base elegy is an ordinary car', () => {
  // the base '90 Elegy (not the edition car) is a normal garage_seen add with its own record
  const [, adds] = plan(synthSave(), { add: [{ model: hex8(ELEGY) }] });
  assert.deepEqual([adds[0].kind, adds[0].mode], ['garage', 'donor']);
});

test('EditionGate: read marks the elegy experimental', () => {
  const eds = garage.read(synthSave()).editionCars;
  assert.deepEqual(new Set(eds.filter((e) => e.experimental).map((e) => parseInt(e.model, 16))), new Set([ELEGY]));
});

// ---------------------------------------------------------------- Issue85OnGameSaves
// Issue #85 on game-written saves: refusal, the experimental add, and the way out (remove by spot). Python used A0
// (no Elegy row at all, the GTA+ garage not owned) and B7a (the Elegy waiting for delivery).
const realSkip = !hasRealSaves() && 'no real saves on this computer';
const elegyRows = (v) => v.vehicles.filter((r) => r.slot === garage.EDITIONS().get(ELEGY).slot && v.by_guid.get(r.parent_guid) === v.exclusive);
const viewOf = (b) => garage._view(new fl.Save(b).text(money.SEC_INV));
// like A0: no Elegy row and the GTA+ garage not owned
const likeA0 = () => realSaves().filter(({ jsav }) => { const v = viewOf(jsav); return !elegyRows(v).length && !v.owned.has(GPLUS); });

test('Issue85OnGameSaves: refused without experimental nothing written', { skip: realSkip }, (t) => {
  const saves = likeA0();
  if (!saves.length) return t.skip('no real save without the Elegy');
  for (const { slot, jsav: a0 } of saves) {
    for (const rec of ['none', 'donor']) {
      assert.throws(() => garage.apply(a0, { add: [{ model: hex8(ELEGY), edition: true, record: rec }] }), T.code('edition_not_delivered'), slot);
    }
  }
});

test('Issue85OnGameSaves: experimental add takes the spot and remove by spot frees it', { skip: realSkip }, (t) => {
  const saves = likeA0().filter(({ jsav }) => { const r = garage.read(jsav); return r.vehicles.length < r.maxVehicles; });
  if (!saves.length) return t.skip('no real save without the Elegy and with room for a car');
  for (const { slot, jsav: a0 } of saves) {
    const [out] = garage.apply(a0, { add: [{ model: hex8(ELEGY), edition: true, record: 'donor' }], experimental: true });
    const r = garage.read(out);
    const spot = `${hex8(GPLUS)}:0`;
    const car = r.vehicles.filter((v) => v.where === 'exclusive' && v.model === hex8(ELEGY));
    assert.equal(car.length, 1, slot);
    assert.equal(car[0].spotId, spot, slot);           // the map blip's spot, and the spot that reads taken (issue #85)
    assert.ok(!r.spots.find((x) => x.id === spot).free, slot);
    const [back, log] = garage.apply(out, { remove: [spot] });
    assert.deepEqual(log.map((x) => x.step), ['remove'], slot);
    const r2 = garage.read(back);
    assert.ok(r2.spots.find((x) => x.id === spot).free, slot);
    assert.ok(!r2.vehicles.filter((v) => v.where === 'exclusive' && v.model === hex8(ELEGY)).length, slot);
  }
});

test('Issue85OnGameSaves: a save that has the elegy is a no op without the flag', { skip: realSkip }, (t) => {
  const saves = realSaves().filter(({ jsav }) => elegyRows(viewOf(jsav)).length);
  if (!saves.length) return t.skip('no real save has the Elegy (B7a: waiting for delivery)');
  for (const { slot, jsav: b7 } of saves) {
    const [out] = garage.apply(b7, { add: [{ model: hex8(ELEGY), edition: true }] });
    assert.equal(out, b7, slot);
  }
});

// ---------------------------------------------------------------- JugularOnRealSave
test('JugularOnRealSave: refused then added with experimental then a no op again', { skip: realSkip }, (t) => {
  let ran = 0;
  for (const { slot, jsav: b } of realSaves()) {
    const r = garage.read(b);
    if (r.vehicles.some((v) => v.model === hex8(JUGULAR))) continue;            // owns one: the add is a no-op
    // no room: the spot is picked before the record gate (parking_only / no_free_spot / vehicle_limit come first)
    if (r.vehicles.length >= r.maxVehicles || !r.spots.some((x) => x.free && !x.experimental)) continue;
    ran++;
    assert.throws(() => garage.apply(b, { add: [{ model: hex8(JUGULAR) }] }), T.code('experimental_only'), slot);
    const [out] = garage.apply(b, { add: [{ model: hex8(JUGULAR) }], experimental: true });
    const nw = vehicles(out).filter((v) => v.model === hex8(JUGULAR));
    assert.equal(nw.length, 1, slot);
    assert.ok(nw[0].record, slot);                      // the game's configuration 0 (GAME VARIANTS)
    const [again] = garage.apply(out, { add: [{ model: hex8(JUGULAR) }] });   // owned already: no flag needed to change nothing
    assert.equal(again, out, slot);
  }
  if (!ran) t.skip('no real save has a free garage spot');
});

test('JugularOnRealSave: replace with a jugular is refused without experimental', { skip: realSkip }, (t) => {
  let ran = 0;
  for (const { slot, jsav: b } of realSaves()) {
    const target = vehicles(b).find((v) => v.where === 'garage' && v.key);
    if (!target) continue;
    ran++;
    assert.throws(() => garage.apply(b, { replace: [{ key: target.key, model: hex8(JUGULAR) }] }), T.code('experimental_only'), slot);
  }
  if (!ran) t.skip('no real save has a parked garage car');
});

// ---------------------------------------------------------------- GameWrittenEvidence
// What the module notes claim from game-written saves (Python: the owner's 15 game-only saves).
test('GameWrittenEvidence: every non edition car has a record and no registration row', { skip: realSkip }, () => {
  for (const { slot: n, jsav } of realSaves()) {
    const v = viewOf(jsav);
    for (const r of v.vehicles) {
      const reg = (v.kids.get(r.guid) || []).some((k) => k.slot === garage.S_REGISTRATION);
      if (v.by_guid.get(r.parent_guid) === v.exclusive) {
        assert.ok(reg, n);                                         // edition cars: registration, always
      } else {
        assert.notEqual(u32(r.cols[garage.V_KEY]), 0, n);          // every other car: a record
        assert.ok(!reg, n);                                        // ... and never a registration row
      }
    }
  }
});

test('GameWrittenEvidence: the elegy waits without its garage or is delivered with it and its task', { skip: realSkip }, () => {
  for (const { slot: n, jsav } of realSaves()) {
    const s = new fl.Save(jsav);
    const v = garage._view(s.text(money.SEC_INV));
    const el = elegyRows(v);
    if (!el.length) continue;
    const c = el[0].cols;
    const task = s.secs.some((t) => t.includes('0x8c9379f4'));
    if (c[garage.V_KEY]) {
      assert.ok(v.owned.has(GPLUS), n);
      assert.ok(task, n);                                          // delivered: the delivery task is done
      assert.notEqual(u32(c[garage.V_PROP]), GPLUS, n);            // and never seen parked in the GTA+ garage
    } else {
      assert.ok(!v.owned.has(GPLUS), n);                           // waiting: the garage not owned yet
      assert.ok(!task, n);
      assert.deepEqual([u32(c[garage.V_PROP]), u32(c[garage.V_PARK])], [GPLUS, garage.SPOT[0]], n);
    }
  }
});

// a check on the data alone (Python ran it with the game-only saves' class)
test('GameWrittenEvidence: the elegy record names a model outside the catalogue', () => {
  assert.ok(!garage.MODELS().has(garage.EDITIONS().get(ELEGY).donor.model));
  for (const [mh, e] of garage.EDITIONS()) {
    if (mh !== ELEGY) assert.equal(e.donor.model, mh);
  }
});
