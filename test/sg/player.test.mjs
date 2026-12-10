// lib/sg/player.mjs: ports of tests/test_criminal_profile.py, test_profile_force.py, test_relationship_force.py and
// test_vest_state.py (small synthetic saves; nothing from a real save), the parts of test_remove_armour.py that don't need
// the save-garage owner's own saves, and a read-only check against the real saves. The Save data browser parts of these
// files are in savebrowse.test.mjs; the checks of save-garage's own page (ui/app.js, i18n) are left out.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as P from '../../lib/sg/player.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as synth from './synth.mjs';
import { dumps } from '../../lib/sg/py.mjs';
import { realSaves } from './real.mjs';

const code = (fn) => { try { fn(); } catch (e) { if (e instanceof fl.FeatureError) return e.code; throw e; } return undefined; };
const floats = (t) => t.replace(/"@(-?[0-9]+\.[0-9]+)"/g, '$1');      // '@%f' strings -> the float tokens the game writes
const f6 = (v) => '@' + v.toFixed(6);
const hasItems = existsSync(new URL('../../lib/sg/items.mjs', import.meta.url));
const LEVEL = '$0x5a5b3473';

// ---------------------------------------------------------------- test_criminal_profile
function save_bytes({ lucia = -25.0, jason = -60.0, lucia_level = 0, jason_level = 3 } = {}) {
  const players = [['lucia', lucia, lucia_level], ['jason', jason, jason_level]].map(([name, v, lv]) => ({
    '$0xacec22be': { $data: '0x' + fl.hexid(fl.h(name)) }, '$0x749dbb9e': { $content: 'int_array', $data: Array(37).fill(50) },
    '$0x177caa16': f6(v), [LEVEL]: lv }));
  const char = { '$0x7a47cb05': { '$0x22a87829': { '$0xdad204f6': players, '$0xab1347a3': 85, '$0x41319109': 100, '$0xe32a3fbf': 0,
    '$0x650b110b': 2, '$0x5a51aa09': false, '$0xa166f47a': false } } };
  return synth.container([[P.CHAR, floats(dumps(char))], [P.LOOKS, '{"$0x7a47cb05":{"$0x9653b39d":{}}}'], [M.SEC_INV, '{}']]);
}
const chars = (b) => Object.fromEntries(P.read(b).characters.map((c) => [c.key, c]));
const charText = (b) => new fl.Save(b).text(P.CHAR);
const PRESETS = [['professional', 4.0, 0], ['hardened', -25.0, 0], ['violent', -55.0, 0], ['psycho', -100.0, 0],
  ['psycho_breaking', -100.0, 2], ['irredeemable', -100.0, 3]];
const lft = (log) => log.map((x) => [x.label, x.from, x.to]);

describe('player: the criminal profile', () => {
  test('read names the tier from score and level', () => {
    const c = chars(save_bytes({ lucia: -25.0, jason: -60.0 }));
    assert.deepEqual([c.lucia.profile, c.lucia.profileTier, c.lucia.profileLevel], [-25.0, 'hardened', 0]);
    assert.deepEqual([c.jason.profile, c.jason.profileTier, c.jason.profileLevel], [-60.0, 'irredeemable', 3]);
    const tier = (kw) => chars(save_bytes(kw)).lucia.profileTier;
    assert.equal(tier({ lucia: 4.0 }), 'professional');
    assert.equal(tier({ lucia: -55.0, lucia_level: 0 }), 'violent');
    assert.equal(tier({ lucia: -100.0, lucia_level: 0 }), 'psycho');
    assert.equal(tier({ lucia: -100.0, lucia_level: 1 }), 'psycho_breaking');
    assert.equal(tier({ lucia: -100.0, lucia_level: 2 }), 'psycho_breaking');
    assert.equal(tier({ lucia: 4.0, lucia_level: 3 }), 'irredeemable');
    assert.equal(tier({ lucia: 0.25, lucia_level: 0 }), null);
    assert.equal(tier({ lucia: -60.0, lucia_level: 0 }), null);
  });

  test('read exposes the six presets and the ranges', () => {
    const r = P.read(save_bytes());
    assert.deepEqual(r.profiles.map((p) => [p.key, p.value, p.level]), PRESETS);
    assert.deepEqual(r.profiles.map((p) => p.tested), [true, true, false, false, false, false]);
    assert.deepEqual([r.profileMin, r.profileMax], [-100.0, 4.0]);
    assert.deepEqual([r.profileLevelMin, r.profileLevelMax], [0, 3]);
    assert.equal(r.risk.profileLevel, 'experimental');
  });

  test('every preset round-trips', () => {
    const b = save_bytes({ lucia: -25.0, jason: -25.0, lucia_level: 0, jason_level: 0 });
    for (const [key, score, level] of PRESETS) {
      const [out] = P.apply(b, { lucia: { profile: score, profileLevel: level } });
      const c = chars(out).lucia;
      assert.deepEqual([c.profile, c.profileLevel, c.profileTier], [score, level, key]);
      assert.deepEqual(P.apply(out, { lucia: { profile: score, profileLevel: level } })[1], []);
      const back = chars(P.apply(out, { lucia: { profile: 4.0, profileLevel: 0 } })[0]).lucia;
      assert.deepEqual([back.profile, back.profileLevel, back.profileTier, back.profileHeld], [4.0, 0, 'professional', false]);
    }
  });

  test('the level can be set on its own', () => {
    const b = save_bytes({ lucia: -25.0, lucia_level: 0 });
    const [out, log] = P.apply(b, { lucia: { profileLevel: 2 } });
    assert.deepEqual(lft(log), [['Criminal profile level (Lucia)', 0, 2]]);
    assert.ok(out.includes('"$0x177caa16":-25.000000,"$0x5a5b3473":2'));
    assert.deepEqual([chars(out).lucia.profileLevel, chars(out).lucia.profileTier], [2, 'psycho_breaking']);
    assert.equal(charText(out).replace('"$0x5a5b3473":2', '"$0x5a5b3473":0'), charText(b));
    assert.deepEqual(P.apply(out, { lucia: { profileLevel: 2 } })[1], []);
  });

  test('the level and the score write together', () => {
    const [out, log] = P.apply(save_bytes({ lucia: -25.0, lucia_level: 0 }), { lucia: { profile: -100.0, profileLevel: 3 } });
    assert.deepEqual(lft(log), [['Criminal profile level (Lucia)', 0, 3], ['Criminal profile (Lucia)', -25.0, -100.0]]);
    assert.deepEqual([chars(out).lucia.profile, chars(out).lucia.profileLevel], [-100.0, 3]);
  });

  test('the level range is clamped', () => {
    const b = save_bytes({ lucia: -25.0, lucia_level: 0 });
    for (const bad of [-1, 4, 7]) assert.equal(code(() => P.apply(b, { lucia: { profileLevel: bad } })), 'out_of_range', String(bad));
    for (const bad of [1.5, '2', true]) assert.equal(code(() => P.apply(b, { lucia: { profileLevel: bad } })), 'bad_value', String(bad));
    assert.deepEqual(P.apply(b, { lucia: { profileLevel: null } })[1], []);
  });

  test('a hand-set level cannot be combined with the override', () => {
    assert.equal(code(() => P.apply(save_bytes({ lucia_level: 3 }), { lucia: { profileForce: true, profileLevel: 2 } })), 'bad_request');
    assert.ok(P.apply(save_bytes({ lucia_level: 3 }), { lucia: { profileForce: true, profileLevel: 0 } })[1].length);
  });

  test('the score range is clamped', () => {
    const b = save_bytes();
    for (const v of [4.01, 9.0, -100.5]) assert.equal(code(() => P.apply(b, { jason: { profile: v } })), 'out_of_range', String(v));
    assert.equal(P.apply(b, { jason: { profile: -100.0 } })[1].length, 1);
  });

  test('Professional leaves a level-0 character alone', () => {
    const [out, log] = P.apply(save_bytes(), { lucia: { profile: 4.0 } });
    assert.deepEqual(lft(log), [['Criminal profile (Lucia)', -25.0, 4.0]]);
    assert.ok(out.includes('"$0x177caa16":4.000000,"$0x5a5b3473":0'));
    assert.equal(chars(out).jason.profileLevel, 3);
    assert.deepEqual(P.apply(out, { lucia: { profile: 4.0 } })[1], []);
  });

  test('the PS5 result is said per character', () => {
    assert.deepEqual(P.read(save_bytes()).risk.profile, { jason: 'tested', lucia: 'experimental' });
  });
});

// ---------------------------------------------------------------- test_profile_force
describe('player: the criminal profile override', () => {
  test('read says which profile is held', () => {
    const c = chars(save_bytes({ lucia: -100.0, jason: -60.0, lucia_level: 3, jason_level: 0 }));
    assert.deepEqual([c.lucia.profileHeld, c.jason.profileHeld], [true, false]);
    const r = P.read(save_bytes());
    assert.deepEqual([r.profileForceLevel, r.risk.profileForce], [0, 'experimental']);
  });

  test('the level goes to 0 and the score to Professional', () => {
    const b = save_bytes({ lucia: -100.0, lucia_level: 3 });
    const [out, log] = P.apply(b, { lucia: { profileForce: true } });
    assert.deepEqual(log.map((x) => [x.label, x.from, x.to, x.forced]),
      [['Criminal profile level (Lucia)', 3, 0, true], ['Criminal profile (Lucia)', -100.0, 4.0, true]]);
    const c = chars(out).lucia;
    assert.deepEqual([c.profile, c.profileLevel, c.profileHeld, c.profileTier], [4.0, 0, false, 'professional']);
    assert.equal(charText(out).replace(`"$0x177caa16":4.000000,"${LEVEL}":0`, `"$0x177caa16":-100.000000,"${LEVEL}":3`), charText(b));
    assert.deepEqual(P.apply(out, { lucia: { profileForce: true } })[1], []);
  });

  test('with a profile picked', () => {
    const [out] = P.apply(save_bytes({ lucia: -100.0, lucia_level: 3 }), { lucia: { profileForce: true, profile: -25.0 } });
    assert.deepEqual([chars(out).lucia.profile, chars(out).lucia.profileLevel], [-25.0, 0]);
    assert.deepEqual(P.apply(out, { lucia: { profileForce: true, profile: -25.0 } })[1], []);
  });

  test('refused where nothing holds the profile', () => {
    const b = save_bytes({ jason: -60.0, jason_level: 0 });
    assert.equal(code(() => P.apply(b, { jason: { profileForce: true } })), 'profile_not_held');
    assert.equal(code(() => P.apply(b, { jason: { profileForce: 1 } })), 'bad_request');
  });
});

// ---------------------------------------------------------------- test_relationship_force
function relSave({ value = 85, cap = 100, low = 0, level = 2, locked = true, disabled = false } = {}) {
  const players = ['lucia', 'jason'].map((name) => ({ '$0xacec22be': { $data: '0x' + fl.hexid(fl.h(name)) },
    '$0x749dbb9e': { $content: 'int_array', $data: Array(37).fill(50) } }));
  const char = { '$0x7a47cb05': { '$0x22a87829': { '$0xdad204f6': players, '$0xab1347a3': value, '$0x41319109': cap,
    '$0xe32a3fbf': low, '$0x650b110b': level, '$0x5a51aa09': locked, '$0xa166f47a': disabled } } };
  return synth.container([[P.CHAR, dumps(char)], [P.LOOKS, dumps({ '$0x7a47cb05': { '$0x9653b39d': {} } })], [M.SEC_INV, '{}']]);
}

describe('player: the relationship override', () => {
  test('read reports the lock and the top level', () => {
    const R = P.read(relSave()).relationship;
    assert.equal(R.problem, 'relationship_locked');
    assert.deepEqual([R.value, R.level, R.locked], [85, 2, true]);
    assert.equal(P.read(relSave()).relationshipForceLevel, P.REL_FORCE_LEVEL);
  });
  test('force unlocks, maxes the value and sets level 4', () => {
    const [out, log] = P.apply(relSave({ value: 85, cap: 100, level: 2 }), { relationshipForce: true });
    assert.deepEqual(log.map((x) => [x.label, x.from, x.to, x.forced]), [['Relationship', 85, 100, true]]);
    const R = P.read(out).relationship;
    assert.equal(R.problem, null);
    assert.deepEqual([R.value, R.level, R.locked, R.disabled], [100, P.REL_FORCE_LEVEL, false, false]);
  });
  test("force maxes to the save's own cap", () => {
    const R = P.read(P.apply(relSave({ value: 52, cap: 69, level: 1, locked: true }), { relationshipForce: true })[0]).relationship;
    assert.deepEqual([R.value, R.level], [69, P.REL_FORCE_LEVEL]);
  });
  test('force also clears the disabled flag', () => {
    const [out, log] = P.apply(relSave({ locked: false, disabled: true }), { relationshipForce: true });
    assert.ok(log.length);
    const R = P.read(out).relationship;
    assert.deepEqual([R.locked, R.disabled, R.level], [false, false, P.REL_FORCE_LEVEL]);
  });
  test('force is idempotent', () => {
    const [out] = P.apply(relSave(), { relationshipForce: true });
    const [again, log] = P.apply(out, { relationshipForce: true });
    assert.deepEqual(log, []);
    assert.equal(again, out);
  });
  test('force works on an unlocked save too', () => {
    const [out, log] = P.apply(relSave({ value: 60, cap: 100, level: 1, locked: false }), { relationshipForce: true });
    assert.ok(log.length);
    const R = P.read(out).relationship;
    assert.deepEqual([R.value, R.level], [100, P.REL_FORCE_LEVEL]);
  });
  test('refusals', () => {
    assert.equal(code(() => P.apply(relSave({ locked: true }), { relationship: 50 })), 'relationship_locked');
    assert.equal(code(() => P.apply(relSave(), { relationship: 50, relationshipForce: true })), 'bad_request');
    assert.equal(code(() => P.apply(relSave(), { relationshipForce: 1 })), 'bad_request');
  });
});

// ---------------------------------------------------------------- test_vest_state
const J = M.joaat;
const OUTFIT = 0x9d26590d, OTHER_OUTFIT = 0x1116fccb, BASE = 0x44e21c90;
const SHIRT = { lucia: J('garment_s01_tanktopcasual_fr1_000_028'), jason: J('garment_s01_tanktopcasual_mr1_001_044') };
const LOCKER = J('slotid_locker_armor_01');
const hx = (x) => '0x' + fl.hexid(x);

function character(who, { armour = 0.0, top = 0.0, cached = false, outfit = [], other = [], active = OUTFIT } = {}) {
  const kits = (xs) => xs.map((k) => ({ '$0x65121749': { $data: hx(k) }, '$0x3eaddcd7': { $data: hx(BASE) } }));
  const parts = Array.from({ length: P.N_PARTS }, (_, i) => ({ [P.K_ARMOUR]: f6(i === P.VEST_PART ? armour : 0.0),
    [P.K_MAX]: f6(i === P.VEST_PART ? top : 0.0), [P.K_PART_FLAG]: false }));
  return { $key: hx(P.OUTFIT_KEY[who]),
    [P.K_SAVED]: [{ $key: hx(OTHER_OUTFIT), [P.K_KITS]: kits(other), '$0x890aca98': [], '$0xce95106e': { $data: '0x00000000' }, '$0xd690d968': 0 },
      { $key: hx(OUTFIT), [P.K_KITS]: kits([SHIRT[who], ...outfit]), '$0x890aca98': [], '$0xce95106e': { $data: '0x00000000' }, '$0xd690d968': 0 }],
    [P.K_ACTIVE]: { $data: hx(active) }, '$0x8272bc03': { $data: hx(active) },
    [P.K_PARTS]: parts, [P.K_CACHED]: cached, '$0xcabbe057': [], '$0xfb82c1d0': false };
}
function inventory(who, rows) {
  const wardrobe = { [M.K_GUID]: synth.col('int64_array', rows.map((_, i) => 1000 + i)), [M.K_PARENT]: synth.col('int_array', rows.map(() => 0)),
    [M.K_ITEM]: synth.col('int_array', rows.map((r) => r[0])), [M.K_SLOT]: synth.col('int_array', rows.map((r) => r[1])),
    [M.K_QTY]: synth.col('int64_array', rows.map(() => 1)), [M.K_FLAG]: rows.map((r) => r[2]) };
  return { [P.K_INVENTORY_ID]: P.INVENTORY_ID[who] - 2 ** 32, [P.K_WARDROBE]: wardrobe };
}
function save(lucia, jason, luciaRows, jasonRows) {
  const looks = floats(synth.code_section(P.LOOKS, { [P.K_OUTFITS]: [jason, lucia] }));
  const inv = synth.code_section(M.SEC_INV, { [P.K_INVENTORIES]: [inventory('lucia', luciaRows), inventory('jason', jasonRows)] });
  return synth.container([[P.CHAR, synth.code_section(P.CHAR, {})], [P.LOOKS, looks], [M.SEC_INV, inv]]);
}
const vest_row = (who, equipped = false) => [P.VEST[who], P.VEST_SLOT, equipped];
const WORN = { armour: 150.0, top: 150.0, cached: true };
const states = (b) => Object.fromEntries(P.read(b).characters.map((c) => [c.key,
  { state: c.vest.state, armour: c.vest.armour, max: c.vest.max, owned: c.vest.owned }]));
const vest_of = (b, who) => P.read(b).characters.find((c) => c.key === who).vest;
const stateOnly = (b) => Object.fromEntries(Object.entries(states(b)).map(([k, v]) => [k, v.state]));

describe('player: the vest, read', () => {
  test('worn needs both marks', () => {
    const b = save(character('lucia', { outfit: [P.VEST.lucia], ...WORN }), character('jason', { outfit: [P.VEST.jason], armour: 41.0, top: 150.0, cached: true }),
      [vest_row('lucia', true)], [vest_row('jason', true)]);
    assert.deepEqual(states(b), { lucia: { state: 'worn', armour: 150.0, max: 150.0, owned: true },
      jason: { state: 'worn', armour: 41.0, max: 150.0, owned: true } });
  });
  test('armour with the vest off is stored', () => {
    const b = save(character('lucia', { armour: 129.286865, top: 150.0, cached: true }), character('jason', WORN),
      [vest_row('lucia'), [P.VEST.lucia, LOCKER, false]], [vest_row('jason')]);
    assert.deepEqual(states(b), { lucia: { state: 'stored', armour: 129.286865, max: 150.0, owned: true },
      jason: { state: 'stored', armour: 150.0, max: 150.0, owned: true } });
  });
  test('the vest in another saved outfit is not worn', () => {
    const b = save(character('lucia', { other: [P.VEST.lucia], ...WORN }), character('jason'), [vest_row('lucia')], [vest_row('jason')]);
    assert.equal(states(b).lucia.state, 'stored');
  });
  test('bare', () => {
    let b = save(character('lucia'), character('jason'), [vest_row('lucia')], [[P.VEST.jason, LOCKER, false]]);
    assert.deepEqual(states(b), { lucia: { state: 'can_add', armour: 0.0, max: 0.0, owned: true },
      jason: { state: 'can_add', armour: 0.0, max: 0.0, owned: true } });
    b = save(character('lucia'), character('jason'), [[SHIRT.lucia, J('slotid_wardrobe'), true]], []);
    assert.deepEqual(stateOnly(b), { lucia: 'no_vest', jason: 'no_vest' });
    assert.equal(states(b).jason.owned, false);
  });
  test('states no save has shown are unknown', () => {
    const cases = {
      'equipped, not in the outfit': [character('lucia', WORN), [vest_row('lucia', true)]],
      'in the outfit, not equipped': [character('lucia', { outfit: [P.VEST.lucia], ...WORN }), [vest_row('lucia')]],
      'worn with no armour record': [character('lucia', { outfit: [P.VEST.lucia] }), [vest_row('lucia', true)]],
      'bare with the cache flag': [character('lucia', { cached: true }), [vest_row('lucia')]],
      'no record for the outfit it has on': [character('lucia', { active: 0x12345678, ...WORN }), [vest_row('lucia')]],
      "an EquippedFlags it can't read": [character('lucia', WORN), [[P.VEST.lucia, P.VEST_SLOT, 1]]],
    };
    for (const [what, [lucia, rows]] of Object.entries(cases)) {
      const got = states(save(lucia, character('jason'), rows, [vest_row('jason')]));
      assert.equal(got.lucia.state, 'unknown', what);
      assert.equal(got.jason.state, 'can_add', what);
    }
  });
  test("an inventory it can't read", () => {
    const s = new fl.Save(save(character('lucia', WORN), character('jason'), [vest_row('lucia')], [vest_row('jason')]));
    s.set_text(M.SEC_INV, synth.code_section(M.SEC_INV, {}));
    assert.deepEqual(Object.fromEntries(P.read(s.build()).characters.map((c) => [c.key, [c.vest.state, c.vest.owned]])),
      { lucia: ['unknown', null], jason: ['unknown', null] });
  });
});

describe('player: the vest, apply', () => {
  test('the vest edit gives the vest its armour and leaves it off', () => {
    const b = save(character('lucia'), character('jason', { armour: 60.0, top: 150.0, cached: true }), [vest_row('lucia')], [vest_row('jason')]);
    const [out, log] = P.apply(b, { lucia: { vest: true }, jason: { vest: true } });
    assert.deepEqual(log, [{ what: 'world', label: 'Vest (Lucia)', from: 0.0, to: 150.0 }]);
    const before = synth.sections(b), after = synth.sections(out);
    assert.equal(after[M.SEC_INV], before[M.SEC_INV]);
    assert.equal(after[P.CHAR], before[P.CHAR]);
    const [old, nw] = [before, after].map((x) => fl.payload(x[P.LOOKS], P.LOOKS)[P.K_OUTFITS]);
    old[1][P.K_PARTS][1][P.K_ARMOUR] = old[1][P.K_PARTS][1][P.K_MAX] = 150.0;
    old[1][P.K_CACHED] = true;
    assert.deepEqual(nw, old);
    assert.ok(after[P.LOOKS].includes('"$0x45b925e3":150.000000,"$0x9f8e2fa0":150.000000'));
    assert.deepEqual(states(out), { lucia: { state: 'stored', armour: 150.0, max: 150.0, owned: true },
      jason: { state: 'stored', armour: 60.0, max: 150.0, owned: true } });
    const [again, l2] = P.apply(out, { lucia: { vest: true } });
    assert.equal(again, out); assert.deepEqual(l2, []);
  });
  test('nothing to do for a vest with armour', () => {
    const b = save(character('lucia', { outfit: [P.VEST.lucia], ...WORN }), character('jason', { armour: 12.5, top: 150.0, cached: true }),
      [vest_row('lucia', true)], [vest_row('jason')]);
    assert.deepEqual(stateOnly(b), { lucia: 'worn', jason: 'stored' });
    const [out, log] = P.apply(b, { lucia: { vest: true }, jason: { vest: true } });
    assert.equal(out, b); assert.deepEqual(log, []);
  });
  test('refusals leave the save alone', () => {
    const b = save(character('lucia'), character('jason', WORN), [], [vest_row('jason', true)]);
    assert.equal(code(() => P.apply(b, { lucia: { vest: true } })), 'no_vest');
    assert.equal(code(() => P.apply(b, { jason: { vest: true } })), 'layout_changed');
  });
});

describe('player: wear the vest', () => {
  test('the vest kit is the exact entry a worn save holds', () => {
    assert.equal(P._vest_kit('lucia'), '{"$0x65121749":{"$data":"0xaa9decef"},"$0x3eaddcd7":{"$data":"0x44e21c90"}}');
    assert.equal(P._vest_kit('jason'), '{"$0x65121749":{"$data":"0x63eebfa8"},"$0x3eaddcd7":{"$data":"0x44e21c90"}}');
    assert.equal(J('garment_s01_armortorsomilitary_fr1_000_001'), P.VEST.lucia);
  });
  test('canWear is offered only when the vest can be put on', () => {
    let b = save(character('lucia', { armour: 150.0, top: 150.0, cached: true }), character('jason'), [vest_row('lucia')], [vest_row('jason')]);
    assert.deepEqual([vest_of(b, 'lucia').canWear, vest_of(b, 'jason').canWear], [true, true]);
    assert.deepEqual([vest_of(b, 'lucia').state, vest_of(b, 'jason').state], ['stored', 'can_add']);
    b = save(character('lucia', { outfit: [P.VEST.lucia], ...WORN }), character('jason'), [vest_row('lucia', true)], [vest_row('jason')]);
    assert.equal(vest_of(b, 'lucia').canWear, false);
    b = save(character('lucia'), character('jason'), [[P.VEST.lucia, LOCKER, false]], [vest_row('jason')]);
    const v = vest_of(b, 'lucia');
    assert.deepEqual([v.state, v.owned, v.canWear], ['can_add', true, false]);
    b = save(character('lucia'), character('jason'), [[SHIRT.lucia, J('slotid_wardrobe'), true]], []);
    assert.equal(vest_of(b, 'lucia').canWear, false);
  });
  test('wearing a stored vest matches a game-written worn save', () => {
    const stored = save(character('lucia', { armour: 150.0, top: 150.0, cached: true }), character('jason'), [vest_row('lucia')], [vest_row('jason')]);
    const worn = save(character('lucia', { outfit: [P.VEST.lucia], armour: 150.0, top: 150.0, cached: true }), character('jason'),
      [vest_row('lucia', true)], [vest_row('jason')]);
    const [out, log] = P.apply(stored, { lucia: { wearVest: true } });
    assert.deepEqual(log, [{ what: 'world', label: 'Wear the vest (Lucia)', from: 'stored', to: 'worn' }]);
    const got = synth.sections(out), ref = synth.sections(worn);
    for (const h of [P.LOOKS, M.SEC_INV, P.CHAR]) assert.equal(got[h], ref[h]);
    assert.deepEqual(states(out).lucia, { state: 'worn', armour: 150.0, max: 150.0, owned: true });
    const [again, l2] = P.apply(out, { lucia: { wearVest: true } });
    assert.equal(again, out); assert.deepEqual(l2, []);
  });
  test('wearing a bare vest fills its armour and puts it on', () => {
    const base = save(character('lucia'), character('jason'), [vest_row('lucia')], [vest_row('jason')]);
    const [out, log] = P.apply(base, { lucia: { wearVest: true } });
    assert.deepEqual(log, [{ what: 'world', label: 'Vest (Lucia)', from: 0.0, to: 150.0 },
      { what: 'world', label: 'Wear the vest (Lucia)', from: 'can_add', to: 'worn' }]);
    assert.deepEqual(states(out).lucia, { state: 'worn', armour: 150.0, max: 150.0, owned: true });
    const worn = save(character('lucia', { outfit: [P.VEST.lucia], ...WORN }), character('jason'), [vest_row('lucia', true)], [vest_row('jason')]);
    assert.equal(synth.sections(out)[P.LOOKS], synth.sections(worn)[P.LOOKS]);
    assert.equal(synth.sections(out)[M.SEC_INV], synth.sections(worn)[M.SEC_INV]);
  });
  test('wearing both characters at once', () => {
    const base = save(character('lucia'), character('jason', { armour: 150.0, top: 150.0, cached: true }), [vest_row('lucia')], [vest_row('jason')]);
    assert.deepEqual(stateOnly(P.apply(base, { lucia: { wearVest: true }, jason: { wearVest: true } })[0]), { lucia: 'worn', jason: 'worn' });
  });
  test('wear refuses a vest it cannot put on', () => {
    for (const rows of [[[SHIRT.lucia, J('slotid_wardrobe'), true]], [[P.VEST.lucia, LOCKER, false]]]) {
      const b = save(character('lucia'), character('jason'), rows, [vest_row('jason')]);
      assert.equal(code(() => P.apply(b, { lucia: { wearVest: true } })), 'no_vest');
    }
  });
  test('wearing a worn vest does nothing', () => {
    const b = save(character('lucia', { outfit: [P.VEST.lucia], ...WORN }), character('jason'), [vest_row('lucia', true)], [vest_row('jason')]);
    const [out, log] = P.apply(b, { lucia: { wearVest: true } });
    assert.equal(out, b); assert.deepEqual(log, []);
  });
  test('contradicting edits (test_remove_armour)', () => {
    const b = save(character('lucia', { outfit: [P.VEST.lucia], ...WORN }), character('jason'), [vest_row('lucia', true)], [vest_row('jason')]);
    for (const c of [{ removeVest: true, wearVest: true }, { removeVest: true, vest: true }, { removeVest: 'yes' }]) {
      assert.equal(code(() => P.apply(b, { lucia: c })), 'bad_request');
    }
  });
});

// ---------------------------------------------------------------- the real saves
const others = (a, b, keep) => {
  const s0 = synth.sections(a), s1 = synth.sections(b);
  for (const h of Object.keys(s0)) if (!keep.includes(Number(h))) assert.equal(s1[h], s0[h], Number(h).toString(16));
  for (const h of keep) if (s1[h] !== undefined) JSON.parse(s1[h]);
};
test('real saves: read, a meter and skills edit, only the character section changes', { skip: !realSaves().length && 'no real saves on this computer' }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = P.read(jsav);
    assert.equal(r.characters.length, 2, slot);
    for (const c of r.characters) {
      assert.equal(c.attributesProblem, null, slot);
      assert.equal(c.skills.length, P.SKILL_SLOTS.length, slot);
      assert.ok(['worn', 'stored', 'can_add', 'no_vest', 'unknown'].includes(c.vest.state), slot);
    }
    const [b, log] = P.apply(jsav, { lucia: { meter: 'full', skills: 60 }, jason: { skills: 99 } });
    const r2 = P.read(b);
    assert.equal(r2.characters[0].meter, P.METER_FULL, slot);
    assert.ok(r2.characters[1].skills.every((x) => x === 99), slot);
    assert.ok(log.length >= 0);
    others(jsav, b, [P.CHAR]);
  }
});

test('real saves: remove body armour', { skip: !realSaves().length && 'no real saves on this computer', todo: !hasItems && 'needs items' }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = P.read(jsav);
    const whos = r.characters.filter((c) => c.vest.canRemove).map((c) => c.key);
    if (!whos.length) continue;
    const [b] = P.apply(jsav, Object.fromEntries(whos.map((w) => [w, { removeVest: true }])));
    for (const w of whos) assert.equal(vest_of(b, w).state, 'no_vest', `${slot} ${w}`);
    others(jsav, b, [P.LOOKS, M.SEC_INV]);
    const [again, log] = P.apply(b, Object.fromEntries(whos.map((w) => [w, { removeVest: true }])));
    assert.equal(again, b, slot); assert.deepEqual(log, []);
  }
});
