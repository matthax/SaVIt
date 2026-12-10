// Port of NotHGM/save-garage tests/test_guns_155.py (GPL-3.0, with the additional terms in NOTICE): Save Garage 1.55.0's
// weapons gaps (five shop guns and the Goodwin LMG 6's standard kit, the Molotov and the Flash Grenade, the any-gun
// camos), on synthetic saves only. Left out: the checks against the owner's decoded item database and his game-written
// saves (paths on his machine; the real-save checks in guns_real.test.mjs read Savit's saves instead), the round trip
// through savedit.apply (todo until it is there), and the page and translation checks (the UI's). The special ammo
// checks are in ammo.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as gamekits from '../../lib/sg/gamekits.mjs';
import * as gundata from '../../lib/sg/gundata.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import * as gunvariants from '../../lib/sg/gunvariants.mjs';
import * as weaponunlocks from '../../lib/sg/weaponunlocks.mjs';
import * as savedit from '../../lib/sg/savedit_ammo.mjs';
import { data } from '../../lib/sg/data.mjs';
import { J as joaat, all_weapons, gtest, lib, make_save, needs } from './gunsave.mjs';

const J = (x) => (typeof x === 'string' ? joaat(x) : x) >>> 0;
const hex = (x) => J(x).toString(16).padStart(8, '0');
const FIVE = {                                                    // gun: [its name in the game, parts]
  weaponspec_pistol_polymer_auto: ['Klose K17 MCD', 7],
  weaponspec_smg_assault_default: ['AdB PD-90', 9],
  weaponspec_tacrifle_marksman_default: ['Hillinger M306', 8],
  weaponspec_launched_grenade_default: ['Deever Tech GLR40', 4],
  weaponspec_launched_rpg_default: ['Hauners H-AT', 0],
};
const GPMG = 'weaponspec_heavy_gpmg_default';
const KORDELL = J('weaponkit_heavy_gpmg_character_kordell_01');
const MOLOTOV = 'weaponspec_thrown_molotov_default', FLASH = 'weaponspec_thrown_flashbang_default';
const CAMO_SLOT = 0x06ff21b4;
const IC = () => data('itemcatalog');

function rows(b, who) {
  const [, invs] = guns._inventories(new fl.Save(b).text(M.SEC_INV));
  const inv = invs[guns.NTH[who]];
  const v = guns._view(inv, who);
  const qty = guns._column(inv[M.K_MAIN][M.K_QTY], false);
  const eq = guns._column(inv[M.K_MAIN][M.K_FLAG], true);
  const kids = new Map();
  for (const r of v.rows) {
    if (!kids.has(r.parent_guid)) kids.set(r.parent_guid, []);
    kids.get(r.parent_guid).push(r);
  }
  return [inv, v, qty, eq, (g) => kids.get(g) || []];
}

// [[kit, kit slot, equipped, [[part, slot, qty, equipped]] in row order]] under the character's rows of that gun
function gun_tree(b, who, spec) {
  const [, v, qty, eq, kids] = rows(b, who);
  const out = [];
  for (const r of v.rows) {
    if (r.list === 3 && r.item === J(spec)) {
      for (const k of kids(r.guid)) out.push([k.item, k.slot, eq[k.pos], kids(k.guid).map((p) => [p.item, p.slot, qty[p.pos], eq[p.pos]])]);
    }
  }
  return out;
}

function weapon_row(b, who, spec) {
  const [inv, v] = rows(b, who);
  const W = inv[guns.K_WEAPONS];
  for (const r of v.rows) {
    if (r.list === 3 && r.item === J(spec)) {
      const cols = Object.fromEntries(Object.entries(W).map(([k, c]) => [k, (Array.isArray(c) ? c : c.$data)[r.pos]]));
      return [r.slot, cols, v.history.includes(r.item)];
    }
  }
  return null;
}

function recipe(spec) {
  const [kit, slot, parts] = guns.ALL_RECIPES[spec];
  return [J(kit), J(slot), parts.map(([p, s]) => [J(p), J(s)])];
}

test('the five and the GPMG', () => {
  for (const [spec, [name, n]] of [...Object.entries(FIVE), [GPMG, ['Goodwin LMG 6', 10]]]) {
    const [kit, slot, parts] = recipe(spec);
    assert.deepEqual(guns.ALL_RECIPES[spec], gamekits.RECIPES[spec]);
    assert.equal(parts.length, n, spec);
    assert.equal(slot, gunvariants.KIT_SLOT[J(spec)], spec);        // the slot every kit of that gun sits in
    assert.equal(new Set(parts.map(([, s]) => s)).size, parts.length);   // one part per slot
    const cat = IC().ITEMS.find((e) => e.id === hex(kit));
    assert.equal(cat.b, 1, spec);                                  // the catalogue's base kit of that gun
    assert.ok(!weaponunlocks.VARIANT_KITS_().has(kit));            // so it isn't raised as a variant
    assert.equal(guns._label(spec)[0], name);
    assert.equal(guns.rows_of(spec), 2 + n);
    for (const who of ['lucia', 'jason']) {
      assert.ok(guns.EXPERIMENTAL[who].includes(spec));
      assert.ok(!guns.OFFERED[who].includes(spec));                // More guns, experimental
    }
    assert.ok(guns.NEW_155.has(spec));
  }
  assert.equal(J(gunvariants.RECIPES[GPMG][0]), KORDELL);          // what it was: the story's kit, no parts
  assert.ok(gunvariants.VARIANTS[J(GPMG)][1].includes(KORDELL));  // now one of its finishes
});

test('thrown', () => {
  for (const [spec, ammo_name, n, label] of [[MOLOTOV, 'ammo_molotov', 5, 'Molotov'], [FLASH, 'ammo_thrown_flashbang', 3, 'Flash Grenade']]) {
    assert.deepEqual(gundata.THROWN[spec], [ammo_name, n]);
    assert.deepEqual(guns.ALL_RECIPES[spec], [null, null, []]);
    assert.equal(guns.rows_of(spec), 2);
    assert.deepEqual(guns._label(spec), [label, '']);
    for (const who of ['lucia', 'jason']) assert.ok(guns.EXPERIMENTAL[who].includes(spec));
  }
  assert.equal(J(MOLOTOV), 0x517ab3f0);
  assert.equal(J(FLASH), 0x82ace2d4);
  assert.deepEqual([J('ammo_molotov'), J('ammo_thrown_flashbang')], [0x5633f9d5, 0x9aaa64ac]);
  assert.deepEqual(Object.keys(gundata.EXPERIMENTAL_RECIPES).filter((k) => k in gundata.THROWN_155), []);   // still the game-row recipes only
});

test('guns added like bought ones, to the trunk', () => {
  const b = make_save({ comp_weapons: all_weapons() });
  const specs = [...Object.keys(FIVE), GPMG];
  const ids = specs.map(hex);
  const before = Object.fromEntries(guns.read(b).characters.map((c) => [c.key, Object.fromEntries(c.experimental.map((g) => [g.name, g]))]));
  for (const spec of specs) assert.deepEqual([before.jason[spec].arrives, before.jason[spec].new], ['trunk', true], spec);
  const [out, log] = guns.apply(b, { experimental: { jason: ids } });
  for (const spec of specs) {
    const [kit, slot, parts] = recipe(spec);
    assert.deepEqual(gun_tree(out, 'jason', spec), [[kit, slot, true, parts.map(([p, s]) => [p, s, 1, true])]], spec);
    const [ws, cols, hist] = weapon_row(out, 'jason', spec);
    assert.deepEqual([ws, cols[guns.DAMAGE], cols[guns.X73], cols[guns.LOCATIONS], cols[guns.SOURCES], hist],
      [guns.OWNED_SLOT, 0, 0, 0, guns.INVENTORY_ID.jason, true]);   // stored: the car's trunk
  }
  assert.equal(log[0].rows, specs.reduce((n, s) => n + guns.rows_of(s), 0));
  const [again, log2] = guns.apply(out, { experimental: { jason: ids } });
  assert.equal(again, out);
  assert.deepEqual(log2, []);
});

test('thrown weapons added carried, to the weapon wheel', () => {
  const b = make_save({ comp_weapons: all_weapons() });
  const ids = [MOLOTOV, FLASH].map(hex);
  const offered = Object.fromEntries(guns.read(b).characters[0].experimental.map((g) => [g.name, g]));
  assert.deepEqual(Object.fromEntries([MOLOTOV, FLASH].map((s) => [s, [offered[s].arrives, offered[s].ammo, offered[s].thrown]])),
    { [MOLOTOV]: ['wheel', 5, true], [FLASH]: ['wheel', 3, true] });
  const [out] = guns.apply(b, { experimental: { lucia: ids, jason: ids } });
  for (const who of ['lucia', 'jason']) {
    for (const spec of [MOLOTOV, FLASH]) {
      const [ws, cols, hist] = weapon_row(out, who, spec);
      const [damage, x73] = gundata.THROWN_COLUMNS[spec];
      assert.deepEqual([ws, cols[guns.DAMAGE], cols[guns.X73], cols[guns.ATTACH], cols[guns.LOCATIONS], cols[guns.SOURCES], cols[guns.FAVOURITE], hist],
        [guns.UNOWNED_SLOT, damage, x73, fl.M32, guns.INVENTORY_ID[who], 0, true, false]);
      assert.deepEqual(gun_tree(out, who, spec), []);
    }
    const h = Object.fromEntries(savedit.ammo(new fl.Save(out).text(M.SEC_INV)).filter((a) => a.inv === guns.NTH[who]).map((a) => [a.type, a.value]));
    assert.deepEqual([h.molotov, h.thrown_flashbang], [5, 3]);
  }
  // the frag grenade keeps the 0 and 0 the PS5-tested 1.53.0 rows had
  const [out2] = guns.apply(b, { experimental: { jason: [hex('weaponspec_thrown_grenade_default')] } });
  const [, cols] = weapon_row(out2, 'jason', 'weaponspec_thrown_grenade_default');
  assert.deepEqual([cols[guns.DAMAGE], cols[guns.X73]], [0, 0]);
  // copying a Molotov to the other character writes the same columns
  const [one] = guns.apply(b, { experimental: { lucia: [ids[0]] } });
  const [copied] = guns.apply(one, { copy: { jason: [ids[0]] } });
  assert.equal(weapon_row(copied, 'jason', MOLOTOV)[1][guns.DAMAGE], gundata.THROWN_COLUMNS[MOLOTOV][0]);
});

test('the story GPMG isn\'t called finish-only', () => {
  const tree = [[-1, KORDELL, gunvariants.KIT_SLOT[J(GPMG)], 1, true]];
  const b = make_save({ jason_w: [[J(GPMG), guns.OWNED_SLOT, 'container', 0, guns.INVENTORY_ID.jason, tree]], comp_weapons: all_weapons() });
  const jason = guns.read(b).characters[1];
  assert.deepEqual(jason.finishOnly, []);
  assert.ok(jason.experimentalOwned.map((g) => g.name).includes(GPMG));
  const [out] = guns.apply(b, { experimental: { jason: [hex(GPMG)] } });
  assert.equal(out, b);                                            // a gun the character has is never changed
});

test('the camos in the catalogue', () => {
  const camos = IC().ITEMS.filter((e) => e.k === 'camo');
  const fresh = camos.filter((e) => e.tg.includes('anycamo'));
  assert.deepEqual([camos.length, fresh.length], [129, 122]);
  const og = camos.find((e) => e.id === '60b03d92');
  for (const e of fresh) {
    assert.deepEqual([e.l, e.c, e.s, e.cat, e.g], [1, 'LJ', hex(CAMO_SLOT), 'gear', og.g]);
    assert.ok([['game', 'anycamo'], ['edited', 'anycamo'], ['anycamo']].some((x) => JSON.stringify(x) === JSON.stringify(e.tg)), e.id);
    assert.ok(e.t);
  }
  assert.deepEqual(new Set(fresh.filter((e) => e.tg[0] === 'game').map((e) => e.t)), new Set(['Desert Camo', 'Urban Zebra']));
  assert.equal(new Set(camos.map((e) => e.t)).size, 129);
  assert.ok('anycamo' in IC().TAGS);
  for (const spec of [...Object.keys(FIVE), GPMG]) assert.ok(og.g.includes(hex(spec)));
});

gtest('a camo goes under the base kit', needs('items'), () => {
  const items = lib('items');
  const gun = hex('weaponspec_pistol_polymer_auto');
  const [b] = guns.apply(make_save({ comp_weapons: all_weapons() }), { experimental: { lucia: [gun] } });
  const desert = IC().ITEMS.find((e) => e.t === 'Desert Camo' && e.k === 'camo');
  const [out] = items.apply(b, { add: [{ owner: 'lucia', item: desert.id, gun }] });
  const tree = gun_tree(out, 'lucia', 'weaponspec_pistol_polymer_auto');
  assert.equal(tree.length, 1);
  // 1.56.0 (GitHub #199): the gun has no camo, so the first one is fitted, as the game holds one
  assert.ok(tree[0][3].some((p) => JSON.stringify(p) === JSON.stringify([parseInt(desert.id, 16), CAMO_SLOT, 1, true])));
  const [again] = items.apply(out, { add: [{ owner: 'lucia', item: desert.id, gun }] });
  assert.equal(again, out);
});
