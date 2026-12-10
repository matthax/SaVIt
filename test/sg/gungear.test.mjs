// Port of NotHGM/save-garage tests/test_guns_gear_199.py (GPL-3.0, with the additional terms in NOTICE): what a gun
// holds, with a Remove per item, Use this kit / Fit and Reset to the standard kit (lib/sg/gungear.mjs; GitHub #199), on
// the synthetic saves of guns_rewards.test.mjs. gungear reads a character through items.mjs (items._State): every test
// here is todo until the items port is there. savedit.apply({gunGear: x}) is gungear.apply(b, x) here. Left out: the
// owner's game-written saves and the Xbox container round trip (paths and keys on his machine; guns_real.test.mjs
// reads Savit's saves instead), app.patch_edits (the server's) and the page checks (the UI's).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import * as gungear from '../../lib/sg/gungear.mjs';
import * as weaponawards from '../../lib/sg/weaponawards.mjs';
import { CURSED, LITTLE_FRIEND, code, gtest, needs, reward_save, with_awards } from './gunsave.mjs';

const ITEMS = needs('items');
const MICRO = '241c85a2', KNIFE = '8d6185fc';
const hex = (x) => (x >>> 0).toString(16).padStart(8, '0');
const inv_text = (b) => new fl.Save(b).text(M.SEC_INV);

test('a gun\'s key and the game\'s limits', () => {
  assert.equal(gungear._gun_key(0x241c85a2, 0), MICRO);
  assert.equal(gungear._gun_key(0x241c85a2, 1), `${MICRO}#2`);
  assert.deepEqual([gungear.CAMO_SLOT, gungear.GAME_MAX_KITS, gungear.GAME_MAX_PARTS, gungear.GAME_MAX_PER_SLOT], [0x06ff21b4, 3, 34, 5]);
});

gtest('read lists the kits and why they stay', ITEMS, () => {
  const g = gungear.read(reward_save()).lucia.guns;
  const micro = g[MICRO], knife = g[KNIFE];
  assert.deepEqual(micro.reset, { ok: false, why: 'no_standard_kit', rows: 0, flags: 0 });
  assert.deepEqual(micro.kits.map((k) => [k.equipped, k.remove]), [[true, 'no_standard_kit'], [false, null]]);
  assert.deepEqual(knife.kits.map((k) => [k.standard, k.remove]), [[true, 'standard_kit'], [false, null]]);
  assert.ok(knife.reset.ok);
});

gtest('removing the kit in use puts the standard kit in use', ITEMS, () => {
  const [out, log] = gungear.apply(reward_save(), { remove: [{ owner: 'lucia', gun: KNIFE, item: hex(CURSED) }] });
  const k = gungear.read(out).lucia.guns[KNIFE].kits;
  assert.deepEqual(k.map((x) => [x.standard, x.equipped]), [[true, true]]);
  assert.equal(log[0].label, 'Gun items removed (Lucia)');
  guns._view(guns._inventories(inv_text(out))[1][0], 'lucia');   // read back: every rule the game keeps
});

gtest('reset is the same as removing the variant', ITEMS, () => {
  const b = reward_save();
  const [a] = gungear.apply(b, { reset: [{ owner: 'lucia', gun: KNIFE }] });
  const [z] = gungear.apply(b, { remove: [{ owner: 'lucia', gun: KNIFE, item: hex(CURSED) }] });
  assert.ok(a.equals(z));
  const [again, log] = gungear.apply(a, { reset: [{ owner: 'lucia', gun: KNIFE }] });
  assert.equal(again, a);                                          // nothing left to do
  assert.deepEqual(log, []);
});

gtest('never removed', ITEMS, () => {
  const b = reward_save();
  const std = hex(M.joaat('weaponkit_melee_knife_fixed_001'));
  for (const choice of [{ remove: [{ owner: 'lucia', gun: KNIFE, item: std }] }, { remove: [{ owner: 'lucia', gun: MICRO, item: '71ce2f14' }] },
    { reset: [{ owner: 'lucia', gun: MICRO }] }]) {
    assert.equal(code(() => gungear.apply(b, choice)), 'not_offered', JSON.stringify(choice));
  }
});

gtest('a found weapon stays', ITEMS, () => {
  const b = with_awards(reward_save(), [weaponawards.AWARDS[CURSED][0]]);
  let k = gungear.read(b).lucia.guns[KNIFE].kits;
  assert.deepEqual(k.map((x) => [x.award, x.remove]), [[false, 'standard_kit'], [true, 'award']]);
  const [out] = gungear.apply(b, { reset: [{ owner: 'lucia', gun: KNIFE }] });
  k = gungear.read(out).lucia.guns[KNIFE].kits;
  assert.deepEqual(k.map((x) => [x.standard, x.equipped]), [[true, true], [false, false]]);   // kept, not in use
});

gtest('use puts a kit back in use', ITEMS, () => {
  const b = reward_save();
  const [out, log] = gungear.apply(b, { use: [{ owner: 'lucia', gun: MICRO, item: hex(LITTLE_FRIEND) }] });
  assert.deepEqual(gungear.read(out).lucia.guns[MICRO].kits.map((x) => x.equipped), [false, true]);
  assert.equal(log[0].label, 'Gun items put back in use (Lucia)');
  assert.equal(code(() => gungear.apply(b, { use: [{ owner: 'lucia', gun: KNIFE, item: hex(CURSED) }],
    remove: [{ owner: 'lucia', gun: KNIFE, item: hex(CURSED) }] })), 'not_offered');   // not both taken out and put in use
});

gtest('bad requests', ITEMS, () => {
  const b = reward_save();
  for (const c of [{ remove: 'x' }, { what: [] }, { reset: [{ owner: 'lucia' }] }, { remove: [{ owner: 'lucia', gun: 'zz', item: '1' }] },
    { reset: [{ owner: 'nobody', gun: KNIFE }] }, { reset: [{ owner: 'lucia', gun: `${KNIFE}#0` }] }]) {
    assert.equal(code(() => gungear.apply(b, c)), 'bad_request', JSON.stringify(c));
  }
  assert.equal(code(() => gungear.apply(b, { reset: [{ owner: 'jason', gun: KNIFE }] })), 'gun_not_owned');
});
