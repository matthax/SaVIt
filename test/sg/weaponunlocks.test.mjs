// Port of NotHGM/save-garage tests/test_variant_unlock_states.py (GPL-3.0, with the additional terms in NOTICE): weapon
// variants made equippable (lib/sg/weaponunlocks.mjs; Necrul's PS5 report: a variant at state 0 in the unlock lists
// showed but the weapon locker wouldn't equip it; 15 made it equippable). Synthetic saves only.
// A save "written the 1.44.0 way" is built here with the rows items.apply adds (the K17, the Hillinger bonus and shop
// kits under Lucia's K17 pistol, Donnie's H&L .38 under Jason's revolver) and the states left as they were; the checks
// through items.apply wait for items.mjs (todo). savedit.apply({fixVariants: true}) is weaponunlocks.apply(b) here.
// app.patch_edits is the server's. The owner's real saves: see guns_real.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import * as gunvariants from '../../lib/sg/gunvariants.mjs';
import * as wu from '../../lib/sg/weaponunlocks.mjs';
import { A, B, C, D, code, gtest, lib, make_save, needs, sec_list, unlock_section, unlock_states as states } from './gunsave.mjs';
import * as synth from './synth.mjs';

const K17 = 0x520e3438, DONNIE = 0xd6587a06, BONUS = 0x818f19bc, SHOP = 0x64c5a615;   // DWNPLY's K17, Donnie's H&L .38, ...
const PETE = 0x2c65966e;                                          // a variant nobody owns here
const POLYMER = 0x5875b5dc, POLYMER_KIT = 0x8926a49b;              // the K17's gun and its base kit
const REVOLVER = 0xb0942fb7, REVOLVER_KS = 0x27608c92;             // Donnie's gun
const LISTS_A = [[0x11111111, 15], [K17, 0], [POLYMER, 0], [DONNIE, 18], [0x22222222, 2]];
const LISTS_B = [[BONUS, 1], [POLYMER_KIT, 0], [PETE, 0], [0x33333333, 9]];
const hex = (x) => (x >>> 0).toString(16).padStart(8, '0');

function with_lists(b, a = LISTS_A, bb = LISTS_B) {
  return synth.container([...sec_list(b), [A, unlock_section(A, 0, a)], [B, unlock_section(B, 1, bb)], [C, unlock_section(C, 2, [])],
    [D, unlock_section(D, 3, [])]]);
}
const secs = (b) => new Map(sec_list(b));
const changedSecs = (x, y) => new Set([...x].filter(([h, t]) => y.get(h) !== t).map(([h]) => h));

// the rows items.apply adds for ADD_K17 (Lucia: the K17 pistol, the K17, bonus and shop kits; Jason: the H&L .38 and
// Donnie's kit), the unlock states as they were (1.44.0)
function owned_save() {
  const pks = gunvariants.KIT_SLOT[POLYMER];
  const lw = [[POLYMER, guns.OWNED_SLOT, 'container', 0, guns.INVENTORY_ID.lucia,
    [[-1, POLYMER_KIT, pks, 1, true], [-1, K17, pks, 1, false], [-1, BONUS, pks, 1, false], [-1, SHOP, pks, 1, false]]]];
  const jw = [[REVOLVER, guns.OWNED_SLOT, 'container', 0, guns.INVENTORY_ID.jason, [[-1, DONNIE, REVOLVER_KS, 1, true]]]];
  return make_save({ lucia_w: lw, jason_w: jw });
}
const old = () => with_lists(owned_save());

test('the variants are catalogue kits, the gun and its base kit are not', () => {
  for (const k of [K17, DONNIE, BONUS, SHOP, PETE]) assert.ok(wu.VARIANT_KITS_().has(k), hex(k));
  for (const k of [POLYMER, POLYMER_KIT]) assert.ok(!wu.VARIANT_KITS_().has(k), hex(k));
});

test('status reports the locked variants', () => {
  const st = wu.status(old());
  assert.deepEqual([st.count, [...st.ids].sort(), st.owned, st.unlisted, st.problem], [3, ['520e3438', '818f19bc', 'd6587a06'], 4, 1, null]);
});

test('the fix raises the owned variants only, in their state tokens', () => {
  const b = old();
  const [out, log] = wu.apply(b);
  const st = states(out);
  assert.deepEqual([st.get(K17), st.get(BONUS), st.get(DONNIE), st.get(PETE)], [15, 15, 31, 0]);   // 0 and 1 to 15; bit 16 of 18 kept
  assert.deepEqual([st.get(POLYMER), st.get(POLYMER_KIT)], [0, 0]); // the gun, its base kit
  const before = states(b);
  for (const [k, v] of before) if (![K17, BONUS, DONNIE].includes(k)) assert.equal(st.get(k), v, hex(k));
  assert.deepEqual([...st.keys()], [...before.keys()]);            // no id added, moved or dropped
  assert.deepEqual(changedSecs(secs(b), secs(out)), new Set([A, B]));
  assert.equal(secs(out).get(A), secs(b).get(A).replace('"$data":[15,0,0,18,2]', '"$data":[15,15,0,31,2]'));
  assert.deepEqual(log.map((l) => l.step), ['variant_unlock']);
  assert.equal(log[0].label, 'Weapon variants made equippable');
  assert.equal(log[0].to, 3);
  assert.deepEqual(log[0].states, { '520e3438': [0, 15], '818f19bc': [1, 15], d6587a06: [18, 31] });
  assert.deepEqual(log[0].owners['520e3438'], ['lucia']);
  assert.deepEqual(log[0].unlisted, ['64c5a615']);                  // in neither list: not appended
  assert.equal(wu.status(out).count, 0);
  const [again, log2] = wu.apply(out);
  assert.equal(again, out);
  assert.deepEqual(log2, []);
});

test('after_edit is the fix, and leaves a save without lists alone', () => {
  const b = old();
  assert.ok(wu.after_edit(b)[0].equals(wu.apply(b)[0]));
  const bare = owned_save();
  assert.deepEqual(wu.status(bare), { count: 0, ids: [], owned: 4, unlisted: 4, garments: 0, problem: null });
  const [out, log] = wu.after_edit(bare);
  assert.equal(out, bare);
  assert.deepEqual(log, []);
});

test('a bad choice', () => {
  assert.equal(code(() => wu.apply(old(), { variants: 'all' })), 'bad_request');
});

test('the guns armory\'s variants are raised', () => {
  const [b] = guns.apply(with_lists(make_save()), { experimental: { lucia: [hex(POLYMER)] } });
  assert.equal(states(b).get(K17), 0);
  const [out, log] = guns.apply(b, { variants: { lucia: 'all' } });
  const st = states(out);
  assert.deepEqual([st.get(K17), st.get(BONUS)], [0, 15]);         // the finishes seen in saves; the K17 is a named one
  assert.deepEqual([st.get(POLYMER), st.get(POLYMER_KIT)], [0, 0]);
  assert.ok(log.some((x) => x.step === 'variant_unlock'));
  const [out2] = guns.apply(out, { variants: { lucia: 'all' }, named: true });
  assert.equal(states(out2).get(K17), 15);
  const [again, log3] = guns.apply(out2, { variants: { lucia: 'all' }, named: true });
  assert.equal(again, out2);
  assert.deepEqual(log3, []);
});

for (const [name, make] of [
  ['an id in two lists', () => with_lists(owned_save(), LISTS_A, [...LISTS_B, [K17, 0]])],
  ['the lengths differ', () => {
    const s = new fl.Save(with_lists(owned_save()));
    const n = s.ents.findIndex((e) => e[0] === A);
    s.secs[n] = s.secs[n].replace('"$data":[15,0,0,18,2]', '"$data":[15,0,0,18]');
    return s.build();
  }],
]) {
  test(`unlock lists not as expected: ${name}`, () => {
    const b = make();
    assert.equal(wu.status(b).problem, 'unlock_layout');
    assert.equal(code(() => wu.apply(b)), 'unlock_layout');
    const [out, log] = wu.after_edit(b);                           // an item or gun edit leaves the lists alone
    assert.equal(out, b);
    assert.deepEqual(log, []);
  });
}

const ADD_K17 = { add: [{ owner: 'lucia', item: hex(POLYMER) }, { owner: 'lucia', item: hex(K17) }, { owner: 'lucia', item: hex(BONUS) },
  { owner: 'lucia', item: hex(SHOP) }, { owner: 'jason', item: hex(REVOLVER) }, { owner: 'jason', item: hex(DONNIE) }] };

gtest('items.apply raises the added variants, and again changes nothing', needs('items'), () => {
  const items = lib('items');
  const b = with_lists(make_save());
  const [out, log] = items.apply(b, ADD_K17);
  const st = states(out);
  assert.deepEqual([st.get(K17), st.get(BONUS), st.get(DONNIE)], [15, 15, 31]);
  assert.deepEqual([st.get(POLYMER), st.get(POLYMER_KIT), st.get(PETE)], [0, 0, 0]);
  const line = log.filter((x) => x.step === 'variant_unlock');
  assert.equal(line.length, 1);
  assert.deepEqual(line[0].unlisted, ['64c5a615']);
  const [again, log2] = items.apply(out, ADD_K17);
  assert.equal(again, out);
  assert.deepEqual(log2, []);
  assert.equal(wu.status(out).count, 0);
});
