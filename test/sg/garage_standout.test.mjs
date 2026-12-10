// Port of NotHGM/save-garage tests/test_garage_standout.py (GPL-3.0, with the additional terms in NOTICE): Standout adds
// through the normal Garage path, using synthetic saves (garage.mjs STANDOUT VEHICLES; pull request #92 by DKSus17).
// Since 1.51.0: no tracker in any recipe or anything written, and no police standout (the Valiant Tempesta is in the
// Police & emergency section). Left out: test_the_generator_gives_the_module (runs save-garage's Python generator and
// reads engine/standoutdata.py), test_captures (save-garage's own ui/art/standouts photos) and
// test_page_text_in_every_language (save-garage's ui/app.js and ui/i18n): Savit's page and files are its own.
// test_invalid_recipe_fails_before_edits patches _apply_removes and _write_inventory to see that neither runs; an ES
// module's exports can't be patched, so the port checks that _choice (which runs before _apply, the only caller of both)
// already refuses the request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as T from './garagesynth.mjs';
import * as H from './e_garagehelp.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as gpv from '../../lib/sg/garagepolicevariants.mjs';
import * as standout from '../../lib/sg/standout.mjs';
import * as sd from '../../lib/sg/standoutdata.mjs';
import { tkey, u32 } from '../../lib/sg/py.mjs';

const require = createRequire(import.meta.url);
const exists = (m) => fs.existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url));

const VALIANT = [0x1044926f, 0x1f500350];          // the Valiant Tempesta: a police standout, offered in Police & emergency
const GOLD = [0x1044926f, 0x6a3806d9];             // the Gold Rush Tempesta
const DUBSTA = [0x462fe277, 0x25520c8f];
const RECIPES = () => sd.RECIPES();                 // standout.RECIPES (standoutdata's own table)
const pair = (k) => k.split(',').map(Number);
const noneIn = (set, xs) => !xs.some((x) => set.has(x));

test('all recipes round trip', () => {
  const { base, garage: r } = H.standoutBase();
  // and the game configuration looks (1.52.0), the game's standouts (1.54.0, test_garage_game_variants.py), the
  // aircraft standouts and the mission looks (1.55.0, test_garage_standouts_155.py)
  assert.equal(r.standouts.filter((x) => !(x.look || x.game || x.called || x.mission)).length, 54);
  assert.equal(RECIPES().size, 54);
  assert.ok(r.standouts.every((row) => !('status' in row)));
  for (const [k, recipe] of RECIPES()) {
    const [model, preset] = pair(k);
    const msg = recipe.name;
    const choice = { experimental: true, add: [H.pick(model, preset)] };
    const [out, log] = garage.apply(base, choice);
    const save = new fl.Save(out);
    const view = garage._view(save.text(garage.SEC_INV));
    assert.equal(view.vehicles.length, 1, msg);
    const [car] = view.vehicles;
    assert.equal(car.item, recipe.item, msg);
    assert.equal(u32(car.cols[garage.V_PRESET]), recipe.saved_preset, msg);
    assert.equal(car.cols[garage.V_BITS], garage.PARKED_BITS, msg);
    const children = (view.kids.get(car.guid) || []).map((x) => [x.item, x.slot, x.eq]);
    let expected = recipe.children;
    if (['Gunrunner Kamacho', 'Black Moth Kamacho', 'Truth & Justice Caracara'].includes(recipe.name)) {
      expected = [...expected, [garage.TRUNK_ITEM.get(6), garage.S_TRUNK, false]];
    }
    assert.deepEqual(children, expected, msg);
    const recs = fl.payload(save.text(garage.SEC_VEH), garage.SEC_VEH)[garage.K_RECORDS];
    assert.equal(recs.length, 1, msg);
    const [record] = recs;
    const key = u32(car.cols[garage.V_KEY]);
    assert.equal(record[garage.K_REC_ID], key, msg);
    const raw = garage._record_raw(record);
    assert.deepEqual([raw.readUInt32LE(16), raw.readUInt32LE(20), raw.readUInt16LE(24)], [recipe.spec, model, garage._record_number(key)], msg);
    const words = garage.record_words(raw);
    assert.deepEqual(words, recipe.parts, msg);
    assert.ok(noneIn(standout.TRACKER_PARTS, recipe.parts), msg);
    assert.ok(noneIn(standout.TRACKER_ITEMS, children.map(([item]) => item)), msg);
    const tslot = standout.tracker_slot(garage.MODELS().get(model).name);
    assert.ok(children.every(([, slot]) => slot !== tslot), msg);
    assert.ok(noneIn(garage.TRACKER_WORDS, words), msg);
    assert.ok(noneIn(garage.OMITTED_PARTS, words), msg);
    assert.ok(noneIn(garage.TRACKER_ITEMS, children.map(([item]) => item)), msg);
    assert.equal(garage.record_plate(raw)[2], garage.DONOR_BYTES, msg);
    assert.ok(log.find((e) => e.step === 'vehicle').experimental, msg);
    const [again, againLog] = garage.apply(out, choice);
    assert.equal(again, out, msg);
    assert.deepEqual(againLog, [], msg);
  }
  assert.equal(RECIPES().get(tkey(...DUBSTA)).saved_preset, DUBSTA[1]);
  assert.ok(RECIPES().get(tkey(...DUBSTA)).children.some((c) => c[0] === 0x4f10b237 && c[1] === 0xe5dea054 && c[2] === false));
});

test('experimental and explicit spot are required', () => {
  const { base, spot } = H.standoutBase();
  const p = H.pick(...GOLD);
  assert.throws(() => garage.apply(base, { add: [p] }), T.code('experimental_only'));
  for (const s of [null, spot.slice(0, spot.lastIndexOf(':')), spot.replaceAll(':', ':ambient:')]) {
    assert.throws(() => garage.apply(base, { experimental: true, add: [{ ...p, spot: s }] }), T.code('bad_spot'), `spot ${s}`);
  }
  for (const extra of [{ record: 'none' }, { police: true }]) {
    assert.throws(() => garage.apply(base, { experimental: true, add: [{ ...p, ...extra }] }), T.code('bad_request'), JSON.stringify(extra));
  }
});

test('occupied spot requires same variant', () => {
  const { base } = H.standoutBase();
  const p = H.pick(...GOLD);
  const normal = { model: p.model, spot: p.spot };
  let [out] = garage.apply(base, { add: [normal] });
  assert.throws(() => garage.apply(out, { experimental: true, add: [p] }), T.code('spot_taken'));
  [out] = garage.apply(base, { experimental: true, add: [p] });
  const [again, log] = garage.apply(out, { add: [normal] });
  assert.equal(again, out);
  assert.deepEqual(log, []);
  // another standout of the same model (the Emerus has two) doesn't take a spot its sibling stands in
  const purple = H.pick(0x4ee74355, 0xc40c688d), royal = H.pick(0x4ee74355, 0xa5871f08);
  [out] = garage.apply(base, { experimental: true, add: [purple] });
  assert.throws(() => garage.apply(out, { experimental: true, add: [royal] }), T.code('spot_taken'));
});

test('only ordinary garages already in the save are eligible', () => {
  const { base, garage: r } = H.standoutBase();
  const ordinary = r.properties.find((p) => p.kind === 'garage' && !p.owned);
  const edition = r.properties.find((p) => p.kind === 'edition' && !p.owned);
  const opts = { experimental: true };
  const grant = { give: [ordinary.id] };
  const p = { ...H.pick(...GOLD), spot: ordinary.id + ':0' };
  assert.throws(() => garage.apply(base, { ...opts, properties: grant, add: [p] }), T.code('bad_spot'));
  let [owned] = garage.apply(base, { ...opts, properties: grant });
  assert.ok(!garage.apply(owned, { ...opts, add: [p] })[0].equals(owned));

  [owned] = garage.apply(base, { ...opts, properties: { give: [edition.id] } });
  const spot = garage.read(owned).spots.find((s) => s.property === edition.id && !s.ambient).id;
  assert.throws(() => garage.apply(owned, { ...opts, add: [{ ...p, spot }] }), T.code('bad_spot'));
  assert.ok(!garage.apply(owned, { ...opts, add: [{ model: p.model, spot }] })[0].equals(owned));
});

test('invalid recipe fails before edits', () => {
  const { base } = H.standoutBase();
  const k = tkey(...GOLD);
  const recipe = RECIPES().get(k);
  const invalid = [
    { item: 0 }, { spec: 0x11112222 }, { saved_preset: true },
    { parts: [] }, { parts: [-1] }, { parts: [0x100000000] }, { parts: [0xbcd8a25f] },
    { children: [recipe.children[0], recipe.children[0]] }, { children: [[1, garage.S_TRUNK, 0]] },
    { children: [[1, garage.S_PROPERTY, false]] }, { children: [[0x24532939, 1, false]] },
    { children: [...recipe.children, [1, 2, false]] }, { hex: '' },
  ];
  const choice = { experimental: true, add: [H.pick(...DUBSTA), H.pick(...GOLD)], remove: ['12345678'] };
  for (const changes of invalid) {
    RECIPES().set(k, { ...recipe, ...changes });                   // patch.dict(standout.RECIPES, {GOLD: ...})
    try {
      assert.throws(() => garage.apply(base, choice), T.code('invalid_standout'), JSON.stringify(changes));
      // refused while the request is read: _apply (which removes and writes) never runs
      assert.throws(() => garage._choice(choice), T.code('invalid_standout'), JSON.stringify(changes));
    } finally {
      RECIPES().set(k, recipe);
    }
  }
});

test('copy edits leaves the standout spot for the player', { todo: !exists('copyedits') && 'needs copyedits' }, () => {
  const copyedits = require('../../lib/sg/copyedits.mjs');
  const { base, spot } = H.standoutBase();
  const normal = { model: fl.hexid(DUBSTA[0]), spot };
  const skipped = [];
  const copied = copyedits._garage(base, { experimental: true, add: [H.pick(...GOLD), normal] }, skipped);
  assert.deepEqual(copied, { add: [{ model: normal.model }] });
  assert.deepEqual(skipped, [{ part: 'garage', label: 'Standout vehicles', why: 'standout_needs_spot' }]);
});

// ---- 1.51.0: no police standout here, no tracker anywhere, and the generated module is what its generator gives
test('no police standout is offered here', () => {
  const { base, garage: r, spot } = H.standoutBase();
  for (const k of RECIPES().keys()) {
    const [, preset] = pair(k);
    assert.ok(!gpv.BY_PRESET().has(preset), k);
    assert.ok(!gpv.BY_KEY().has(preset), k);
  }
  assert.ok(!RECIPES().has(tkey(...VALIANT)));
  assert.ok(!standout.BY_PRESET().has(VALIANT[1]));
  const offered = new Set(r.standouts.map((row) => row.preset));
  assert.ok(![...gpv.BY_PRESET().keys()].some((p) => offered.has(fl.hexid(p))));
  assert.throws(() => garage.apply(base, { experimental: true, add: [H.pick(...VALIANT)] }), T.code('unknown_standout'));
  // the police section still adds it, as a police variant
  const [out] = garage.apply(base, { experimental: true, add: [
    { model: fl.hexid(VALIANT[0]), police: true, variant: fl.hexid(VALIANT[1]), spot }] });
  assert.ok(!out.equals(base));
  // a police standout slipped into the catalogue is refused before anything is written
  RECIPES().set(tkey(...VALIANT), RECIPES().get(tkey(...GOLD)));
  try {
    assert.throws(() => garage._standout_build(...VALIANT, RECIPES().get(tkey(...GOLD))), T.code('invalid_standout'));
  } finally {
    RECIPES().delete(tkey(...VALIANT));
  }
});

test('a standout and a police variant are one or the other', () => {
  const { base } = H.standoutBase();
  assert.throws(() => garage.apply(base, { experimental: true, add: [{ ...H.pick(...GOLD), police: true, variant: fl.hexid(VALIANT[1]) }] }),
    T.code('bad_request'));
});

test('no recipe holds a tracker', () => {
  for (const [k, recipe] of RECIPES()) {
    const [model] = pair(k);
    const msg = recipe.name;
    assert.ok(noneIn(garage.TRACKER_WORDS, recipe.parts), msg);
    assert.ok(noneIn(garage.OMITTED_PARTS, recipe.parts), msg);
    assert.ok(noneIn(standout.TRACKER_PARTS, recipe.parts), msg);
    const tslot = standout.tracker_slot(garage.MODELS().get(model).name);
    for (const [item, slot] of recipe.children) {
      assert.ok(!garage.TRACKER_ITEMS.has(item), msg);
      assert.notEqual(slot, tslot, msg);
    }
  }
  const recipe = RECIPES().get(tkey(...GOLD));
  const tslot = standout.tracker_slot(garage.MODELS().get(GOLD[0]).name);
  for (const changes of [{ parts: [...recipe.parts, garage.INTEGRATED_TRACKER] }, { parts: [...recipe.parts, 0x41c9fac3] },
    { children: [...recipe.children, [0x2650b00f, 0x12345678, false]] },
    { children: [...recipe.children, [0x12345678, tslot, false]] }]) {
    const bad = { ...recipe, ...changes };
    bad.checksum = standout.checksum(...GOLD, bad);                // even with a matching checksum
    assert.throws(() => garage._standout_build(...GOLD, bad), T.code('invalid_standout'), JSON.stringify(changes));
  }
});
