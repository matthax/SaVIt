// Port of NotHGM/save-garage tests/test_garage_config_looks.py (GPL-3.0, with the additional terms in NOTICE): game
// configuration looks (garage.mjs GAME CONFIGURATION LOOKS; 1.52.0, EXPERIMENTAL, NOT TESTED ON A PS5): the '88 Comet's
// widebody configurations (the street racer's Comet), whose wide fenders are a body_kit part the Mod shop doesn't fit,
// added whole the way the standouts are. Synthetic saves only. Left out: test_page_shows_them_in_3d_and_in_every_language
// (save-garage's ui/app.js, ui/i18n and engine/garagelooks.py text): SaVIt's page is its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from './garagesynth.mjs';
import * as H from './e_garagehelp.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as garagelooks from '../../lib/sg/garagelooks.mjs';
import * as garagevariants from '../../lib/sg/garagevariants.mjs';
import * as garagemods from '../../lib/sg/garagemods.mjs';
import * as gpv from '../../lib/sg/garagepolicevariants.mjs';
import * as gs from '../../lib/sg/garagestock.mjs';
import * as standout from '../../lib/sg/standout.mjs';
import * as standoutdata from '../../lib/sg/standoutdata.mjs';
import { joaat as J } from '../../lib/sg/money.mjs';
import { tkey, u32 } from '../../lib/sg/py.mjs';

const COMET = J('cometretro');
const WIDEARCH = J('cometretro_body_kit_widearch_01');       // 6840fec1, slot body_kit
const WING = J('cometretro_whaletail_wing_01');              // 67e3c6a3, slot spoiler (the Mod shop has it)
const KEYS = new Map([5, 6, 7].map((n) => [n, J(`cometretro_config_${n}`)]));
const pair = (k) => k.split(',').map(Number);
const setEq = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

test('the three widebody comets', () => {
  assert.ok(setEq(new Set(garagelooks.LOOKS().keys()), new Set([...KEYS.values()].map((k) => tkey(COMET, k)))));
  assert.ok(setEq(new Set([...KEYS.values()].map((k) => garagelooks.CONFIG().get(tkey(COMET, k)))), new Set(KEYS.keys())));
  assert.equal(J('body_kit'), 0x9bbfb64c);
  assert.equal(WIDEARCH, 0x6840fec1);
  for (const [n, key] of KEYS) {
    const msg = `config ${n}`;
    const r = garagelooks.LOOKS().get(tkey(COMET, key));
    assert.ok(r.parts.includes(WIDEARCH), msg);
    assert.ok(r.parts.includes(WING), msg);
    assert.deepEqual(garagelooks.BODY_KIT().get(tkey(COMET, key)), [WIDEARCH], msg);
    assert.equal(r.spec, J('cometretro_base_spec'), msg);
    assert.equal(r.spec, gs.STOCK().get(COMET).spec, msg);
    assert.equal(r.item, garage.MODELS().get(COMET).item, msg);
    assert.equal(r.saved_preset, 0, msg);
    assert.deepEqual(r.children, [], msg);                    // the model's stock build has no rows either
    assert.equal(new Set(r.parts).size, r.parts.length, msg);
    assert.ok(!r.parts.some((w) => garage.OMITTED_PARTS.has(w)), msg);
    assert.ok(!r.parts.some((w) => standout.TRACKER_PARTS.has(w)), msg);
    assert.ok(r.name.includes(`(configuration ${n})`), msg);
    assert.equal(standout.config(COMET, key), n, msg);
    assert.deepEqual(garage._standout_build(COMET, key, r).parts, r.parts, msg);
  }
});

test('no key shared with a standout or police look', () => {
  const presets = new Set([...standoutdata.RECIPES().keys()].map((k) => pair(k)[1]));
  for (const k of garagelooks.LOOKS().keys()) {
    const [, key] = pair(k);
    assert.ok(!presets.has(key), k);
    assert.ok(!gpv.BY_KEY().has(key), k);
    assert.ok(!gpv.BY_PRESET().has(key), k);
  }
  // 1.54.0: the game variants' looks and standouts too (garagevariants; test_garage_game_variants.py)
  assert.equal(standout.ALL().size, standoutdata.RECIPES().size + garagelooks.LOOKS().size + garagevariants.LOOKS().size
    + garagevariants.STANDOUTS().size + garagevariants.CALLED().size + garagevariants.MISSION().size);   // 1.55.0
  assert.equal(standout.BY_PRESET().size, standout.ALL().size);
});

test('the mod shop still has no body kit slot', () => {
  // no game-written save holds a body_kit part in a car's record as a bought mod (GAME CONFIGURATION LOOKS), so the slot
  // is not offered; the wing is (spoiler)
  assert.ok(!garagemods.SLOTS().some(([s]) => s === 'body_kit'));
  const mods = garagemods.MODS().get(COMET);
  assert.ok(!Object.hasOwn(mods, 'body_kit'));
  assert.ok(garagemods.words(mods.spoiler[0]).includes(WING));
  assert.ok(!Object.values(mods).some((x) => garagemods.words(x[0]).includes(WIDEARCH)));
});

test('read offers them with their configuration', () => {
  const { garage: g } = H.standoutBase();
  const rows = new Map(g.standouts.map((r) => [tkey(r.model, r.preset), r]));
  for (const [n, key] of KEYS) {
    const r = rows.get(tkey(fl.hexid(COMET), fl.hexid(key)));
    assert.ok(r.look);
    assert.equal(r.config, n);
    assert.equal(r.image, null);
  }
  assert.equal([...rows.values()].filter((r) => r.look).length, 3 + garagevariants.LOOKS().size);   // 1.54.0: 3 more
  assert.ok([...rows.values()].filter((r) => standoutdata.RECIPES().has(tkey(parseInt(r.model, 16), parseInt(r.preset, 16))))
    .every((r) => r.config === null && !r.look));
});

test('added as the game lists it', () => {
  const { base, spot } = H.standoutBase();
  for (const [n, key] of KEYS) {
    const msg = `config ${n}`;
    const recipe = garagelooks.LOOKS().get(tkey(COMET, key));
    const choice = { experimental: true, add: [{ model: fl.hexid(COMET), standout: fl.hexid(key), spot }] };
    const [out, log] = garage.apply(base, choice);
    const save = new fl.Save(out);
    const view = garage._view(save.text(garage.SEC_INV));
    assert.equal(view.vehicles.length, 1, msg);
    const [car] = view.vehicles;
    assert.equal(car.item, recipe.item, msg);
    assert.equal(u32(car.cols[garage.V_PRESET]), 0, msg);
    assert.deepEqual(view.kids.get(car.guid) ?? [], [], msg);
    const recs = fl.payload(save.text(garage.SEC_VEH), garage.SEC_VEH)[garage.K_RECORDS];
    assert.equal(recs.length, 1, msg);
    const raw = garage._record_raw(recs[0]);
    assert.deepEqual([raw.readUInt32LE(16), raw.readUInt32LE(20)], [recipe.spec, COMET], msg);
    assert.deepEqual(garage.record_words(raw), recipe.parts, msg);
    assert.ok(garage.record_words(raw).includes(WIDEARCH), msg);
    assert.ok(log.find((e) => e.step === 'vehicle').experimental, msg);
    const [again, againLog] = garage.apply(out, choice);
    assert.equal(again, out, msg);
    assert.deepEqual(againLog, [], msg);
    assert.throws(() => garage.apply(base, { add: choice.add }), T.code('experimental_only'), msg);
  }
});

test('a changed look is refused', () => {
  const key = KEYS.get(7);
  const look = garagelooks.LOOKS().get(tkey(COMET, key));
  const bad = { ...look, parts: [...look.parts, 0xbcd8a25f] };
  assert.throws(() => garage._standout_build(COMET, key, bad), T.code('invalid_standout'));
  assert.throws(() => garage._standout_build(COMET, key, { ...look, saved_preset: key }), T.code('invalid_standout'));
});
