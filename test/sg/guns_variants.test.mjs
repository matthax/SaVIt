// Port of NotHGM/save-garage tests/test_guns_variants.py (GPL-3.0, with the additional terms in NOTICE): weapon finishes
// (variants), extra parts, the guns the reference saves add, and discovery (gunvariants + guns), on synthetic saves only.
// savedit.apply({guns: x}) waits for savedit.apply (todo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as compendium from '../../lib/sg/compendium.mjs';
import * as gundata from '../../lib/sg/gundata.mjs';
import * as gunvariants from '../../lib/sg/gunvariants.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import { J, all_weapons, code, gtest, h, lib, make_save, needs, rows_under } from './gunsave.mjs';

const M32 = 0xffffffff;
const FINISH_GUN = 'weaponspec_pistol_polymer_default';          // has finishes and extra parts in the reference saves
const COMBAT_MG = 'weaponspec_heavy_combatmg_default';
const BARE = 'weaponspec_melee_knuckle_default';
const STORY = 'weaponspec_melee_bat_metal';                       // a story kit and no parts
const hx = (sp) => fl.hexid(J(sp));
const ok = (x) => { assert.ok(Number.isInteger(x), String(x)); assert.ok(x >= 0 && x <= M32, String(x)); };
const same = (a, b) => { assert.equal(a[0], b); assert.deepEqual(a[1], []); };

test('gunvariants holds hashes only', () => {
  for (const [sp, [kit, ks, mods]] of Object.entries(gunvariants.RECIPES)) {
    assert.ok(sp.startsWith('weaponspec_'), sp);
    assert.ok(!(sp in gundata.ALL_RECIPES), sp);
    if (kit === null) {
      assert.equal(ks, null);
      assert.deepEqual(mods, []);
      continue;
    }
    ok(h(kit)); ok(h(ks));
    for (const [m, s] of mods) { ok(h(m)); ok(h(s)); }
  }
  for (const [sp, ks] of Object.entries(gunvariants.KIT_SLOT)) { ok(Number(sp)); ok(ks); }
  for (const [sp, [ks, kits]] of Object.entries(gunvariants.VARIANTS)) {
    assert.equal(ks, gunvariants.KIT_SLOT[sp]);
    assert.equal(new Set(kits).size, kits.length);
    kits.forEach(ok);
  }
  for (const [sp, kits] of Object.entries(gunvariants.NAMED_VARIANTS)) {
    assert.ok(sp in gunvariants.KIT_SLOT);
    const seen = new Set((gunvariants.VARIANTS[sp] ?? [0, []])[1]);
    assert.ok(!kits.some((k) => seen.has(k)), 'named and seen overlap');
    kits.forEach(ok);
  }
  for (const [sp, [kit, mods]] of Object.entries(gunvariants.EXTRA_MODS)) {
    ok(Number(sp)); ok(kit);
    assert.equal(new Set(mods.map((x) => x.join())).size, mods.length);
    for (const [m, s] of mods) { ok(m); ok(s); }
  }
  for (const x of gunvariants.DISCOVERED) ok(x);
});

test('extra parts sit under the default kit and are not default parts', () => {
  for (const [sp, [kit, mods]] of Object.entries(gunvariants.EXTRA_MODS)) {
    const [kit_r, , dflt] = guns.ALL_RECIPES[Object.keys(guns.ALL_RECIPES).find((n) => J(n) === Number(sp))];
    assert.equal(kit, h(kit_r));
    const parts = new Set(dflt.map(([m]) => h(m)));
    assert.ok(!mods.some(([m]) => parts.has(m)));
  }
});

test('finishes are not default kits (but a story gun\'s one finish)', () => {
  for (const [sp, [, kits]] of Object.entries(gunvariants.VARIANTS)) {
    const name = Object.keys(guns.ALL_RECIPES).find((n) => J(n) === Number(sp));
    if (name && guns.ALL_RECIPES[name][0] !== null) {
      if (kits.includes(h(guns.ALL_RECIPES[name][0]))) assert.deepEqual(guns.ALL_RECIPES[name][2], []);
    }
  }
});

test('every finish count', () => {
  const seen = Object.values(gunvariants.VARIANTS).reduce((n, [, k]) => n + k.length, 0);
  const named = Object.values(gunvariants.NAMED_VARIANTS).reduce((n, k) => n + k.length, 0);
  assert.ok(seen >= 80);
  assert.ok(seen + named >= 120);
});

test('the reference saves\' recipes merge into guns', () => {
  for (const sp of Object.keys(gunvariants.RECIPES)) {
    assert.ok(guns.EXPERIMENTAL.lucia.includes(sp));
    assert.ok(guns.EXPERIMENTAL.jason.includes(sp));
    assert.ok(!guns.OFFERED.lucia.includes(sp));
    assert.equal(guns.rows_of(sp), guns._recipe_plan(sp, 'experimental').rows);
  }
});

test('new recipe shapes: kit and parts, a bare row, one finish', () => {
  const b = make_save({ comp_weapons: all_weapons() });
  const ids = [COMBAT_MG, BARE, STORY].map(hx);
  const [out, log] = guns.apply(b, { experimental: { lucia: ids } });
  assert.equal(log[0].rows, guns.rows_of(COMBAT_MG) + 1 + guns.rows_of(STORY));
  const heavy = rows_under(out, 'lucia', COMBAT_MG);
  assert.equal(heavy.length, 1);                                  // the default kit, equipped, with its ten parts
  assert.equal(heavy[0][4].length, 10);
  assert.ok(heavy[0][3] && heavy[0][4].every((c) => c[3]));
  assert.deepEqual(rows_under(out, 'lucia', BARE), []);           // a bare weapon row
  const story = rows_under(out, 'lucia', STORY);                  // one finish, equipped, no parts
  assert.deepEqual(story.map((s) => [s[4].length, s[2], s[3]]), [[0, 1, true]]);
  const [out2, log2] = guns.apply(out, { experimental: { lucia: ids } });
  same([out2, log2], out);
});

test('all new recipes add in one go', () => {
  const [out] = guns.apply(make_save({ comp_weapons: all_weapons() }), { experimental: { jason: 'all' }, lucia: 'all' });
  assert.deepEqual(guns.read(out).characters[1].experimental, []);
});

// a save where Lucia has the finish gun, the Combat MG and the story bat
let _fin = null;
const finishes = () => (_fin ??= guns.apply(make_save({ comp_weapons: all_weapons() }), { experimental: { lucia: [FINISH_GUN, COMBAT_MG, STORY].map(hx) } })[0]);

test('variants and mods add exactly the missing rows', () => {
  const b = finishes();
  const before = guns.read(b).characters[0].items;
  const [out, log] = guns.apply(b, { variants: { lucia: 'all' }, mods: { lucia: 'all' } });
  assert.equal(log.length, 1);
  assert.equal(log[0].character, 'lucia');
  const kits = (gunvariants.VARIANTS[J(FINISH_GUN)] ?? [0, []])[1];
  const under = rows_under(out, 'lucia', FINISH_GUN);
  const got = new Map(under.map((u) => [u[0], u]));
  for (const k of kits) {
    assert.deepEqual(got.get(k).slice(1, 4), [gunvariants.KIT_SLOT[J(FINISH_GUN)], 1, false], String(k));
    assert.deepEqual(got.get(k)[4], []);
  }
  const em = gunvariants.EXTRA_MODS[J(FINISH_GUN)];
  const default_kit = under.filter((u) => u[0] === h(em[0]))[0];
  const have = new Map(default_kit[4].map((m) => [`${m[0]},${m[1]}`, m]));
  const extra = new Set(em[1].map(([m, s]) => `${m},${s}`));
  const fitted = new Set(default_kit[4].filter((m) => m[3] && !extra.has(`${m[0]},${m[1]}`)).map((m) => m[1]));   // the default parts' slots
  const first = new Map();
  for (const [m, s] of em[1]) {                                   // 1.56.0 (GitHub #199): the first part for a slot with nothing fitted is fitted
    if (!first.has(s)) first.set(s, m);
    assert.deepEqual(have.get(`${m},${s}`).slice(2, 4), [1, !fitted.has(s) && first.get(s) === m], `${m},${s}`);
  }
  assert.equal(default_kit[4].length, guns.ALL_RECIPES[FINISH_GUN][2].length + em[1].length);
  assert.equal(log[0].rows, log[0].variants + log[0].mods);
  assert.equal(guns.read(out).characters[0].items, before + log[0].rows);
  assert.deepEqual(log[0].items, [before, before + log[0].rows]);
  // applying again adds nothing, and Jason (who has none of these guns) is untouched
  same(guns.apply(out, { variants: { lucia: 'all' }, mods: { lucia: 'all' } }), out);
  same(guns.apply(b, { variants: { jason: 'all' }, mods: { jason: 'all' } }), b);
});

test('variants only, on picked guns', () => {
  const gun_id = hx(FINISH_GUN);
  const [out, log] = guns.apply(finishes(), { variants: { lucia: [gun_id] } });
  assert.equal(log[0].mods, 0);
  assert.deepEqual(log[0].guns, [gun_id]);
  const under = rows_under(out, 'lucia', FINISH_GUN);
  assert.equal(under.length, 1 + gunvariants.VARIANTS[J(FINISH_GUN)][1].length);
  const default_kit = under.filter((u) => u[0] === h(guns.ALL_RECIPES[FINISH_GUN][0]))[0];   // the kit's parts are unchanged
  assert.equal(default_kit[4].length, guns.ALL_RECIPES[FINISH_GUN][2].length);
  assert.equal(rows_under(out, 'lucia', COMBAT_MG).length, 1);    // other guns got none
});

test('a story gun gets finishes but no parts', () => {
  const [out] = guns.apply(finishes(), { variants: { lucia: 'all' }, mods: { lucia: 'all' } });
  assert.ok(!gunvariants.EXTRA_MODS.has(J(STORY)));
  assert.ok(rows_under(out, 'lucia', STORY).every((s) => s[4].length === 0));
});

test('a gun whose kit rows sit in another slot is left alone', () => {
  const b = finishes();
  const k = String(J(FINISH_GUN)), orig = gunvariants.KIT_SLOT[k];
  try {
    gunvariants.KIT_SLOT[k] = 0x12345678;
    same(guns.apply(b, { variants: { lucia: [hx(FINISH_GUN)] } }), b);
  } finally {
    gunvariants.KIT_SLOT[k] = orig;
  }
});

test('bad choices', () => {
  const b = finishes();
  for (const bad of [{ variants: 'all' }, { variants: { bob: 'all' } }, { variants: { lucia: 'nope' } }, { mods: { lucia: ['zz'] } },
    { named: 'yes' }, { complete: 1 }, { variants: { lucia: [1] } }]) {
    assert.equal(code(() => guns.apply(b, bad)), 'bad_request', JSON.stringify(bad));
  }
});

test('the item limit', () => {
  const b = finishes();
  const restore = guns._patch({ ITEM_MAX: guns.read(b).characters[0].items + 3, ITEM_HEADROOM: 0 });
  try {
    assert.equal(code(() => guns.apply(b, { variants: { lucia: 'all' } })), 'item_limit');
  } finally {
    restore();
  }
});

test('a wrong row written is refused', () => {
  const real = M.RowBatch.prototype.add_row;                       // 1.53.0: the rows go in through money.RowBatch
  M.RowBatch.prototype.add_row = function (parent_idx, item, slot, qty, equipped = false) { return real.call(this, parent_idx, item, slot, 2, equipped); };
  try {
    assert.equal(code(() => guns.apply(finishes(), { variants: { lucia: 'all' } })), 'verify_failed');
  } finally {
    M.RowBatch.prototype.add_row = real;
  }
});

test('read reports what is left', () => {
  const b = finishes();
  const c = guns.read(b).characters[0];
  assert.ok(c.finishes.variants > 0);
  assert.ok(c.finishes.mods > 0);
  assert.equal(c.finishes.rows, c.finishes.variants + c.finishes.mods);
  const [out] = guns.apply(b, { variants: { lucia: 'all' }, mods: { lucia: 'all' } });
  const c2 = guns.read(out).characters[0];
  assert.deepEqual([c2.finishes.variants, c2.finishes.mods, c2.finishes.rows], [0, 0, 0]);
  assert.equal(c2.finishes.named, c.finishes.named);              // the named-only ones are still there
});

const listed = (out) => new Set((compendium._lists(new fl.Save(out).text(compendium.SEC))[compendium.T_WEAPONS] ?? []).map(([x]) => x));
const candidates = () => new Set(compendium.CANDIDATES[compendium.T_WEAPONS].map((c) => c.hash));

test('discover marks every listed weapon and finish', () => {
  const b = make_save();
  const [out, log] = guns.apply(b, { discover: true });
  const found = listed(out), cands = candidates();
  for (const x of gunvariants.DISCOVERED) if (cands.has(x)) assert.ok(found.has(x), String(x));
  assert.ok(log.some((x) => x.what === 'completion' && x.step === 'compendium'));
  same(guns.apply(out, { discover: true }), out);                 // again: nothing
});

test('named-only finishes need named', () => {
  const b = make_save();
  const unseen = new Set(Object.values(gunvariants.NAMED_VARIANTS).flat().filter((k) => !gunvariants.DISCOVERED.has(k)));   // in no save at all
  assert.ok(unseen.size >= 30);
  const [out] = guns.apply(b, { discover: true });
  const l1 = listed(out);
  assert.ok(![...unseen].some((k) => l1.has(k)));
  const [out2] = guns.apply(b, { discover: true, named: true });
  const l2 = listed(out2);
  assert.ok([...unseen].every((k) => l2.has(k)));
});

test('never lists guns no compendium lists', () => {
  const [out] = guns.apply(make_save(), { experimental: { lucia: [hx(BARE)] }, discover: true, named: true });
  const l = listed(out);
  for (const sp of Object.keys(gunvariants.RECIPES)) if (guns.UNLISTED.has(J(sp))) assert.ok(!l.has(J(sp)), sp);
  assert.ok(guns.UNLISTED.has(J('weaponspec_special_stungun_default')));
});

test('an added gun and its finishes are discovered', () => {
  const [out] = guns.apply(make_save(), { experimental: { lucia: [hx(FINISH_GUN)] }, variants: { lucia: 'all' } });
  const found = listed(out), cands = candidates();
  assert.ok(found.has(J(FINISH_GUN)));
  for (const k of gunvariants.VARIANTS[J(FINISH_GUN)][1]) if (cands.has(k)) assert.ok(found.has(k), String(k));
});

test('read reports discovery', () => {
  const b = make_save();
  assert.ok(guns.read(b).discover.missing > 100);
  const [out] = guns.apply(b, { discover: true });
  assert.equal(guns.read(out).discover.missing, 0);
});

test('complete gives every gun, finish and part', () => {
  const [out] = guns.apply(make_save(), { complete: true });
  const r = guns.read(out);
  for (const c of r.characters) {
    assert.deepEqual([c.offered, c.experimental], [[], []]);
    assert.deepEqual([c.finishes.variants, c.finishes.mods], [0, 0]);
  }
  assert.equal(r.discover.missing, 0);
  same(guns.apply(out, { complete: true }), out);
  // Lucia has the finishes of every gun she was given
  assert.equal(rows_under(out, 'lucia', FINISH_GUN).length, 1 + gunvariants.VARIANTS[J(FINISH_GUN)][1].length);
});

gtest('complete through savedit.apply', needs('savedit.apply'), () => {
  const savedit = lib('savedit');
  const b = make_save();
  const [out, log] = savedit.apply(b, { guns: { complete: true } });
  assert.ok(out.equals(guns.apply(b, { complete: true })[0]));
  assert.ok(log.some((x) => x.what === 'guns'));
});
