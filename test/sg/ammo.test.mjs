// Port of NotHGM/save-garage tests/test_stash_bank_ammo.py's MissingAmmo and tests/test_guns_155.py's SpecialAmmo
// (GPL-3.0, with the additional terms in NOTICE): missing ammo types added at a full load under each character's root
// row (lib/sg/ammo.mjs), on synthetic saves only. savedit.apply({missingAmmo: x}) is ammo.apply(b, x) here. Adding
// rows goes through items.mjs (the items port): those tests are todo until it is there. app.py's helpers are the UI's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as A from '../../lib/sg/ammo.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import * as savedit from '../../lib/sg/savedit_ammo.mjs';
import * as synth from './synth.mjs';
import { AMMO_HIGH, J, ammo_save, code, gtest, lib, needs } from './gunsave.mjs';

const ITEMS = needs('items');
const base = () => ammo_save([[J('ammo_pistol'), 40], [J('ammo_shotgun'), 100], [J('ammo_thrown_grenade'), 3]],
  [[J('ammo_sniper'), 50], [J('ammo_launched_rpg'), 2]]);
const held = (b) => new Map(savedit.ammo(synth.sections(b)[M.SEC_INV]).map((a) => [`${a.inv},${a.type}`, a]));

test('read lists only the missing types', () => {
  const r = A.read(base());
  assert.equal(r.risk, 'experimental');
  const lucia_types = r.characters[0].missing.map((x) => x.type);
  const jason_types = r.characters[1].missing.map((x) => x.type);
  assert.ok(!lucia_types.includes('pistol'));
  assert.ok(!lucia_types.includes('shotgun'));
  assert.ok(lucia_types.includes('rifle'));
  assert.ok(lucia_types.includes('sporting'));
  assert.ok(!jason_types.includes('sniper'));
  assert.ok(jason_types.includes('pistol'));
  for (const bad of ['thrown_grenade', 'thrown_bomb', 'molotov', 'thrown_flashbang']) {   // they come with their weapons
    assert.ok(!lucia_types.includes(bad));
    assert.ok(!jason_types.includes(bad));
  }
  // 1.55.0: the special types, at the most a save holds (ammo.SPECIAL), marked special; Jason carries RPG ammo
  const special = Object.fromEntries(r.characters[0].missing.filter((x) => x.special).map((x) => [x.type, [x.full, x.special, x.name]]));
  assert.deepEqual(special, { launched_grenade: [12, true, 'ammo_launched_grenade'], special_flare: [5, true, 'ammo_special_flare'],
    special_stun: [12, true, 'ammo_special_stun'], launched_rpg: [5, true, 'ammo_launched_rpg'], speargun: [10, true, 'ammo_launched_spear'] });
  assert.ok(!jason_types.includes('launched_rpg'));
  assert.ok(jason_types.includes('speargun'));
  assert.ok(!r.characters[0].missing.some((x) => x.type === 'rifle' && x.special));
});

test('read: special ammo labels and full loads', () => {
  const b = ammo_save([[J('ammo_pistol'), 40]], [[J('ammo_launched_rpg'), 2]]);
  const lucia = Object.fromEntries(A.read(b).characters[0].missing.map((x) => [x.type, x]));
  assert.deepEqual(Object.fromEntries(Object.entries(lucia).filter(([, x]) => x.special).map(([t, x]) => [t, [x.full, x.special]])),
    { launched_grenade: [12, true], special_flare: [5, true], special_stun: [12, true], launched_rpg: [5, true], speargun: [10, true] });
  assert.equal(lucia.special_stun.label, 'Coil Shocker charge');
});

test('read marks a broken ammo layout', () => {
  const dup = ammo_save([[J('ammo_pistol'), 10]], [], [[J('ammo_pistol'), J('slotid_ammo'), 5, 'root']]);
  assert.equal(A.read(dup).characters[0].problem, 'ammo_layout');
});

gtest('apply adds rows under the character, and again changes nothing', ITEMS, () => {
  const b = base();
  const [out, log] = A.apply(b, { lucia: [fl.hexid(J('ammo_rifle')), fl.hexid(J('ammo_sporting'))], jason: 'all' });
  assert.deepEqual(log.slice(0, 2).map((x) => [x.what, x.type, x.from, x.to]), [['missing_ammo', 'rifle', 0, 300], ['missing_ammo', 'sporting', 0, 200]]);
  assert.equal(log.length, 2 + 9 + 4);                          // Lucia +2, Jason +9 (already had sniper) and 4 special (had RPG ammo)
  const after = held(out);                                       // existing ammo rows stay untouched
  assert.equal(after.get('0,pistol').value, 40);
  assert.equal(after.get('0,rifle').value, 300);
  assert.equal(after.get('0,sporting').value, 200);
  assert.equal(after.get('1,sniper').value, 50);
  assert.equal(after.get('1,rifle').value, 300);
  assert.deepEqual(A.read(out).characters[1].missing, []);
  // a console-prefixed guid, not equipped, under the character's root row
  const m = fl.payload(new fl.Save(out).text(M.SEC_INV), M.SEC_INV)[guns.K_INVS][0][M.K_MAIN];
  const r = m[M.K_ITEM].$data.indexOf(J('ammo_rifle'));
  assert.deepEqual([m[M.K_SLOT].$data[r], m[M.K_QTY].$data[r], m[M.K_FLAG][r]], [J('slotid_ammo'), 300, false]);
  assert.equal((BigInt(m[M.K_GUID].$data[r]) & ((1n << 64n) - 1n)) >> 32n, AMMO_HIGH);
  const [again, log2] = A.apply(out, { lucia: [fl.hexid(J('ammo_rifle'))], jason: 'all' });
  assert.equal(again, out);
  assert.deepEqual(log2, []);
});

gtest('refusals', ITEMS, () => {
  const b = base();
  for (const h of [J('ammo_thrown_grenade'), J('ammo_thrown_bomb'), J('ammo_molotov'), J('ammo_thrown_flashbang')]) {
    assert.equal(code(() => A.apply(b, { lucia: [fl.hexid(h)] })), 'not_offered');
  }
  for (const bad of [{ lucia: 'some' }, { lucia: ['xyz'] }, { trevor: 'all' }, ['lucia'], { lucia: [11] }]) {
    assert.equal(code(() => A.apply(b, bad)), 'bad_request', JSON.stringify(bad));
  }
  const dup = ammo_save([[J('ammo_pistol'), 10]], [], [[J('ammo_pistol'), J('slotid_ammo'), 5, 'root']]);
  assert.equal(code(() => A.apply(dup, { lucia: 'all' })), 'ammo_layout');
  const wrong_parent = ammo_save([], [], [[J('ammo_pistol'), J('slotid_ammo'), 10, 'sp']]);
  assert.equal(code(() => A.apply(wrong_parent, { lucia: 'all' })), 'ammo_layout');
  const zero = ammo_save([[J('ammo_pistol'), 0]], []);
  assert.equal(code(() => A.apply(zero, { lucia: 'all' })), 'ammo_layout');
  const restore = A._patch({ ITEM_MAX: A.read(b).characters[0].items, ITEM_HEADROOM: 0 });
  try {
    assert.equal(code(() => A.apply(b, { lucia: [fl.hexid(J('ammo_rifle'))] })), 'item_limit');
  } finally {
    restore();
  }
  const s = new fl.Save(b);
  const t = s.text(M.SEC_INV);
  const i = t.indexOf('"$data":[1,', t.indexOf(`"${M.K_ITEMS}":`));
  s.set_text(M.SEC_INV, `${t.slice(0, i)}"$data":[513,${t.slice(i + '"$data":[1,'.length)}`);
  assert.equal(code(() => A.apply(s.build(), { lucia: 'all' })), 'inventory_damaged');
});

gtest('special ammo added and read back', ITEMS, () => {
  const b = ammo_save([[J('ammo_pistol'), 40]], [[J('ammo_launched_rpg'), 2]]);
  const lucia = Object.fromEntries(A.read(b).characters[0].missing.map((x) => [x.type, x]));
  const want = Object.keys(A.SPECIAL).map((t) => lucia[t].id);
  const [out] = A.apply(b, { lucia: want, jason: 'all' });
  const h = held(out);
  for (const [t, n] of Object.entries(A.SPECIAL)) {
    const a = h.get(`0,${t}`);
    assert.deepEqual([a.value, a.full, a.max], [n, null, savedit.AMMO_MAX]);   // editable as before, full load unknown
  }
  assert.equal(h.get('1,launched_rpg').value, 2);                // carried already: left alone
  assert.deepEqual(A.read(out).characters[0].missing, A.read(b).characters[0].missing.filter((x) => !x.special));
  const [again, log2] = A.apply(out, { lucia: want, jason: 'all' });
  assert.equal(again, out);
  assert.deepEqual(log2, []);
  const m = fl.payload(new fl.Save(out).text(M.SEC_INV), M.SEC_INV)[guns.K_INVS][0][M.K_MAIN];
  const i = m[M.K_ITEM].$data.indexOf(0x785b097b);                // ammo_launched_spear
  assert.deepEqual([m[M.K_SLOT].$data[i], m[M.K_QTY].$data[i], m[M.K_FLAG][i]], [J('slotid_ammo'), 10, false]);
});

gtest('copyedits drops what the other save carries', needs('items', 'copyedits'), async () => {
  const copyedits = lib('copyedits');
  const dst = ammo_save([[J('ammo_rifle'), 150]], [[J('ammo_pistol'), 50]]);
  const edits = { missingAmmo: { lucia: [fl.hexid(J('ammo_rifle')), fl.hexid(J('ammo_sporting'))], jason: 'all' } };
  const [copied, skipped] = await copyedits.translate(base(), dst, edits);
  assert.deepEqual(skipped, []);
  assert.deepEqual(copied.missingAmmo.lucia, [fl.hexid(J('ammo_sporting'))]);   // rifle dropped: dst carries it
  assert.ok(!copied.missingAmmo.jason.includes(fl.hexid(J('ammo_pistol'))));
  assert.equal(copyedits.count(copied), 1 + 9 + 5);
});
