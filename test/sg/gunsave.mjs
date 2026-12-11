// The synthetic saves the save-garage gun tests share (tests/test_guns_copy_recipes.py's build_inventory and make_save,
// tests/test_guns_variants.py's all_weapons and rows_under), for the lib/sg guns / ammo / consumables / gear tests.
// Port of those helpers of NotHGM/save-garage (GPL-3.0, with the additional terms in NOTICE). Nothing here comes from a
// real save. needs(...) names a lib/sg module another port hasn't written yet, for a test's { todo }.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as gundata from '../../lib/sg/gundata.mjs';
import * as gunvariants from '../../lib/sg/gunvariants.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import { dumps, loads } from '../../lib/sg/py.mjs';
import * as synth from './synth.mjs';

export const J = M.joaat;
export const HIGH = 0x5eed0002n;
export const SP = (HIGH << 32n) | 1n;
export const TRUNK_SLOT = 0xb0d77466;
export const TOOL_SLOT = J('slotid_tool');
export const col = synth.col;
export const s64 = (x) => (BigInt(x) >= 1n << 63n ? BigInt(x) - (1n << 64n) : BigInt(x));
export const h = (x) => (typeof x === 'string' ? J(x) : x);
// compendium.py's keys (lib/sg/compendium.mjs), so the saves build without it
export const COMPENDIUM = { SEC: 0xdbf71c51, K_LIST: fl.key('DiscoverableMemoryData'), K_TYPE: fl.key('DiscoverableType'),
  K_NAMES: fl.key('NameHashes'), K_FLAGS: fl.key('Flags'), T_WEAPONS: 5 };

// 'needs <module>' for the first of these lib/sg modules that isn't there yet, else false (a test's { todo });
// 'savedit.apply' is savedit.mjs's apply, which comes later
const _req = createRequire(import.meta.url);
export function needs(...mods) {
  for (const m of mods) {
    if (m === 'savedit.apply') {
      // savedit.apply is SaVIt's lib/sg/apply.mjs (async): sapply below
      if (!fs.existsSync(new URL('../../lib/sg/apply.mjs', import.meta.url))) return 'needs savedit.apply';
    } else if (!fs.existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url))) return `needs ${m}`;
  }
  return false;
}
// a test that is todo (and not run) while todo is a string: test(name, { todo }, fn) without running fn
export const gtest = (name, todo, fn) => test(name, { todo: todo || false }, (t) => (todo ? undefined : fn(t)));
// a lib/sg module loaded when a test runs (so a file whose tests are todo still loads without it)
export const lib = (name) => _req(`../../lib/sg/${name}.mjs`);
// savedit.apply(b, edits) -> [save, log]: lib/sg/apply.mjs's apply, which is async
export const sapply = async (b, edits) => (await import('../../lib/sg/apply.mjs')).apply(b, edits);
// Python's d[k] on a table another port may give as a Map, a Python-style object or a plain object
export const tget = (x, k) => (x instanceof Map || typeof x.get === 'function' ? x.get(k) : x[k]);

// Full 5-list character inventory for the guns tests. weapons: [[item, slot, under ('container' | 'root'), loc, src,
// tree]] where tree is [[parent index (-1 the weapon, >= 0 tree[parent index]), item, slot, qty, equipped]].
export function build_inventory(who, weapons = [], extra_ammo = []) {
  const n = who === 'lucia' ? 0 : 1;
  const inv_id = guns.INVENTORY_ID[who];
  const root = (HIGH << 32n) | BigInt(10 + n);
  const cont = (HIGH << 32n) | BigInt(20 + n);
  let guid_seq = 100 + 200 * n;
  const next_g = () => (HIGH << 32n) | BigInt(++guid_seq);
  const parents = [SP, root];
  const p_idx = (g) => {
    if (!parents.includes(g)) parents.push(g);
    return parents.indexOf(g);
  };
  const main = [[SP, 0, J('sp_player'), J('slotid_none'), 1, false], [cont, p_idx(root), guns.CONTAINER, guns.CONTAINER_SLOT, 1, false]];
  for (const [ammo_h, qty] of extra_ammo) main.push([next_g(), p_idx(root), ammo_h, guns.AMMO_SLOT, qty, false]);
  const wrows = [];
  const history = new Set();
  for (const [w_item, w_slot, under, loc, src, tree] of weapons) {
    const wg = next_g();
    const wp = p_idx(under === 'container' ? cont : root);
    wrows.push([wg, wp, w_item, w_slot, 1, false, 0, fl.M32, 0, loc, src, true, true, false]);
    if (w_slot !== guns.UNOWNED_SLOT && under === 'container' && w_item !== guns.UNARMED) history.add(w_item);
    const tguids = [];
    for (const [tp, ti, ts, tq, teq] of tree) {
      const tg = next_g();
      const parent_g = tp < 0 ? wg : tguids[tp];
      main.push([tg, p_idx(parent_g), ti, ts, tq, teq]);
      tguids.push(tg);
    }
  }
  const chars = [[root, 0, guns.ROOT_ITEM, guns.ROOT_SLOT[who], 1, false]];
  const make_main = (rows) => ({ [M.K_GUID]: col('int64_array', rows.map((r) => s64(r[0]))), [M.K_PARENT]: col('int_array', rows.map((r) => r[1])),
    [M.K_ITEM]: col('int_array', rows.map((r) => r[2])), [M.K_SLOT]: col('int_array', rows.map((r) => r[3])),
    [M.K_QTY]: col('int64_array', rows.map((r) => r[4])), [M.K_FLAG]: rows.map((r) => r[5]) });
  const make_empty = (extra_cols = []) => {
    const out = make_main([]);
    for (const k of extra_cols) out[k] = guns.BOOL_COLUMNS.has(k) ? [] : col('int_array', []);
    return out;
  };
  const make_weapons = (rows) => {
    const out = make_main(rows.map((r) => r.slice(0, 6)));
    out[guns.DAMAGE] = col('int_array', rows.map((r) => r[6]));
    out[guns.ATTACH] = col('int_array', rows.map((r) => r[7]));
    out[guns.X73] = col('int_array', rows.map((r) => r[8]));
    out[guns.LOCATIONS] = col('int_array', rows.map((r) => r[9]));
    out[guns.SOURCES] = col('int_array', rows.map((r) => r[10]));
    out[guns.FAVOURITE] = rows.map((r) => r[11]);
    out[guns.X08] = rows.map((r) => r[12]);
    out[guns.X59] = rows.map((r) => r[13]);
    return out;
  };
  const items_arr = [...main.map((_, i) => (i << 4) | 1), ...wrows.map((_, i) => (i << 4) | 3), 5];
  return {
    [guns.K_INV_ID]: inv_id - 2 ** 32,
    [M.K_MAIN]: make_main(main),
    [M.K_SUBLISTS[0]]: make_empty(),
    [M.K_SUBLISTS[1]]: make_weapons(wrows),
    [M.K_SUBLISTS[2]]: make_empty(['$0x9dac6294']),
    [M.K_SUBLISTS[3]]: make_main(chars),
    [M.K_ITEMS]: col('int_array', items_arr),
    [M.K_PARENTS]: col('int64_array', parents.map(s64)),
    [guns.K_HISTORY]: [...history].sort((a, b) => a - b).map((x) => ({ $data: `0x${fl.hexid(x)}` })),
  };
}

// A save with both characters' inventories, a compendium weapons list (comp_weapons discovered) and the stats the
// compendium and the 100% checklist move.
export function make_save({ lucia_w = [], jason_w = [], lucia_ammo = [], jason_ammo = [], comp_weapons = [] } = {}) {
  const invs = [build_inventory('lucia', lucia_w, lucia_ammo), build_inventory('jason', jason_w, jason_ammo)];
  const inv_txt = synth.code_section(M.SEC_INV, { [guns.K_INVS]: invs, '$0x3521b964': 1 });
  const c = COMPENDIUM;
  const comp_txt = synth.code_section(c.SEC, { [c.K_LIST]: [{ [c.K_TYPE]: c.T_WEAPONS, [c.K_NAMES]: col('int_array', [...comp_weapons]),
    [c.K_FLAGS]: col('int_array', comp_weapons.map(() => 1)) }] });
  const st_i64 = { '$0x92f37a48': col('int_array', [0]), '$0x4d20ff5b': col('int_array', [0]), '$0x46be9d78': col('int_array', [1]),
    '$0x450ce2f0': col('int64_array', [0]) };
  const base_names = [J('other'), J('studied'), J('totalprogressmade')];
  const qual_names = [0, J('weapons'), 0x8dc8c123, J('weaponsdiscovered')];
  const owner_names = [J('story000'), J('charlucia'), J('charjason')];
  const st_i32 = { '$0x92f37a48': col('int_array', [1, 1]), '$0x4d20ff5b': col('int_array', [1, 2]), '$0x46be9d78': col('int_array', [0, 0]),
    '$0x450ce2f0': col('int_array', [comp_weapons.length, comp_weapons.length]) };
  const st_f = { '$0x92f37a48': col('int_array', [2, 2]), '$0x4d20ff5b': col('int_array', [0, 3]), '$0x46be9d78': col('int_array', [0, 0]),
    '$0x450ce2f0': col('float_array', [0.0, 0.0]) };
  const st_txt = synth.code_section(M.SEC_STAT, { '$0x085ee24c': st_i32, '$0x0d49085d': st_f, '$0x97232209': st_i64,
    '$0x50983a95': col('int_array', base_names), '$0x592f1d24': col('int_array', qual_names), '$0xe93457ea': col('int_array', owner_names) });
  return synth.container([[M.SEC_INV, inv_txt], [M.SEC_STAT, st_txt], [c.SEC, comp_txt]]);
}

// ---- tests/test_guns_keep_rewards.py's saves
export const MICRO = 'weaponspec_smg_micro_default', KNIFE = 'weaponspec_melee_knife_fixed';
export const LITTLE_FRIEND = 0x555e2464, CURSED = 0xb8c92e0f;
export const MICRO_KS = 0xfe5d2084, KNIFE_KS = 0x4e4e82c8;

// Lucia: the micro SMG with Tyrone's W-10 equipped and the Little Friend beside it (no _001 kit), the knife with the
// Cursed Knife equipped. Jason: nothing but what make_save gives.
export function reward_save() {
  const micro = [[-1, 0x71ce2f14, MICRO_KS, 1, true], [-1, LITTLE_FRIEND, MICRO_KS, 1, false]];
  const knife = [[-1, J('weaponkit_melee_knife_fixed_001'), KNIFE_KS, 1, false], [-1, CURSED, KNIFE_KS, 1, true]];
  const lw = [[J(MICRO), guns.OWNED_SLOT, 'container', 0, guns.INVENTORY_ID.lucia, micro],
    [J(KNIFE), guns.OWNED_SLOT, 'container', 0, guns.INVENTORY_ID.lucia, knife]];
  return make_save({ lucia_w: lw, comp_weapons: all_weapons() });
}

// The Guns tab's Everything button, as save-garage's page sends it: every offered and More guns pick, finishes, extra
// parts and discovery for both characters.
export function everything(b) {
  const choice = { variants: { lucia: 'all', jason: 'all' }, mods: { lucia: 'all', jason: 'all' }, discover: true, experimental: {} };
  for (const c of guns.read(b).characters) {
    if (c.offered.length) choice[c.key] = c.offered.map((g) => g.id);
    if (c.experimental.length) choice.experimental[c.key] = c.experimental.map((g) => g.id);
  }
  return choice;
}

// b with AwardIds in Lucia's and Jason's inventories, as every game-written save has them
export function with_awards(b, ids = []) {
  const s = new fl.Save(b);
  const pl = loads(s.text(M.SEC_INV));
  for (const inv of pl[fl.CODE][fl.key(M.SEC_INV)][guns.K_INVS]) {
    inv[guns.K_AWARDS] = { [guns.K_AWARD_IDS]: { $content: 'int_array', ...(ids.length ? { $data: [...ids] } : {}) },
      [guns.K_AWARD_COUNTS]: { $content: 'int_array', ...(ids.length ? { $data: ids.map(() => 1) } : {}) } };
  }
  s.set_text(M.SEC_INV, dumps(pl));
  return s.build();
}

// is row (an array of numbers and booleans) one of rows, by value (Python's `in` on tuples)
export const hasRow = (rows, row) => rows.some((r) => JSON.stringify(r) === JSON.stringify(row));

// ---- tests/test_variant_unlock_states.py's unlock lists
export const [A, B, C, D] = [0x6df5d2cf, 0x7f587594, 0x038b7dfc, 0x84ca8078];
export const BLOCK = '$0x56585b94';
const signed32 = (x) => (x & 0x80000000 ? (x >>> 0) - 2 ** 32 : x);
const K_UNLOCK_IDS = '$0xc17a88eb', K_UNLOCK_STATES = '$0xd681b464';     // weaponunlocks.K_IDS, K_STATES
// one unlock-list section: [[id, state]] in block n
export const unlock_section = (sec, block, pairs) => synth.code_section(sec, {
  [K_UNLOCK_IDS]: col('int_array', pairs.map(([i]) => signed32(i))), [K_UNLOCK_STATES]: col('char_array', pairs.map(([, s]) => s)), [BLOCK]: block });
// [[section hash, text]] of a container
export const sec_list = (b) => { const s = new fl.Save(b); return s.ents.map((e, i) => [e[0], s.secs[i]]); };
// {id: state} over the four unlock lists, in their order
export function unlock_states(b) {
  const out = new Map();
  for (const [h, t] of sec_list(b)) {
    if (![A, B, C, D].includes(h)) continue;
    const pl = loads(t)[fl.CODE][fl.key(h)];
    const ids = pl[K_UNLOCK_IDS].$data || [], st = pl[K_UNLOCK_STATES].$data || [];
    ids.forEach((x, i) => out.set(Number(BigInt.asUintN(32, BigInt(x))), st[i]));
  }
  return out;
}

// ---- tests/test_guns_standout.py's pickup saves (vyriith's save just before picking up Lyle's H&L .38, in small)
export const LYLE = 0xb45b016e, LYLE_AWARD = 0x4d6ecbbf, REVOLVER = 0xb0942fb7, KS = 0x27608c92;
export const RIDE_FREE = 0xdd6a1fb3, RIDE_FREE_AWARD = 0x27aea44a;   // another standout finish of the H&L .38
export const JASON_KIT = 0xd65874c6;                                 // the kit Jason had in use on the gun
export const BASE_KIT = J('weaponkit_revolver_civilian_001');
export const REVOLVER_SPEC = J('weaponspec_revolver_civilian_default');
export const K_AW = '$0x767f4a33', K_IDS = '$0x1234eb01', K_CNT = '$0x1085b437';
export const OTHER_AWARDS = [0xbc4dc457, 0xc3366103, 0x35dacc09];  // awards already in the save (not weapons)

// PlayerPed and ScriptInitialSpawn as the game writes them (teleport reads the character from both)
export function player(model) {
  const teleport = lib('teleport');
  const sgn = model >= 2 ** 31 ? model - 2 ** 32 : model;
  const p = '{"$x":-3170.608154,"$y":-6655.684082,"$z":3.280289}';
  const ped = `{"$0x7a47cb05":{"$0xe528fe31":{"$0x4e97df33":${model},"$0x0c928991":${p},"$0x2b1468f0":true,"$0x0834e1d0":155.306183,`
    + '"$0x4802abf7":100.000000,"$0x1ab99a0d":772601983,"$0x1b02caf4":[]}}}';
  const spawn = `{"$0x24d043f2":{"$0xec2a7ce9":{"$0x45a134ec":{"$0xdee94c27":{"$0x2118c848":${p},"$0x72f469e2":${sgn},`
    + '"$0xf9c3b122":0,"$0x353ff1e9":0,"$0xebc4f380":0.000000,"$0x98775f68":1568021826,"$0x6bc7b5af":false,'
    + '"$0x5e5ae6ce":1795510198},"$0x9e1e8a1b":[{"$0x5f0b1a1e":0,"$0x0d9b8d5c":0}]}}}}';
  return [[teleport.PED, ped], [teleport.SPAWN, spawn]];
}

// b's sections with AwardIds set in the two inventories (lists of ids), then extra sections
export function with_award_lists(b, [lucia_ids, jason_ids], extra = []) {
  const out = sec_list(b).map(([h, t]) => {
    if (h !== M.SEC_INV) return [h, t];
    const pl = loads(t);
    pl[fl.CODE][fl.key(M.SEC_INV)][guns.K_INVS].slice(0, 2).forEach((inv, i) => {
      const ids = [lucia_ids, jason_ids][i];
      inv[K_AW] = { [K_IDS]: col('int_array', ids), [K_CNT]: col('int_array', ids.map(() => 1)) };
    });
    return [h, dumps(pl)];
  });
  return synth.container([...out, ...extra]);
}

// both characters have the H&L .38 (Lucia its base kit in use, Jason the base kit and 0xd65874c6 in use), AwardIds with
// other awards in them, the compendium without the kit, the unlock lists with it at 0, and PlayerPed /
// ScriptInitialSpawn naming the character the save was made as
export function pickup_save({ active = 'jason', lucia_gun = true, jason_gun = true, lucia_awards = null, jason_awards = null, lucia_kits = [],
  with_player = true, unlocks = [[LYLE, 0], [RIDE_FREE, 0]] } = {}) {
  const lw = [[REVOLVER, guns.OWNED_SLOT, 'container', 0, guns.INVENTORY_ID.lucia, [[-1, BASE_KIT, KS, 1, true], ...lucia_kits]]];
  const jw = [[REVOLVER, guns.OWNED_SLOT, 'container', 0, guns.INVENTORY_ID.jason, [[-1, BASE_KIT, KS, 1, false], [-1, JASON_KIT, KS, 1, true]]]];
  const b = make_save({ lucia_w: lucia_gun ? lw : [], jason_w: jason_gun ? jw : [], comp_weapons: [REVOLVER_SPEC, BASE_KIT] });
  const extra = [[A, unlock_section(A, 0, [[0x11111111, 15], ...unlocks])], [B, unlock_section(B, 1, [[0x33333333, 9]])],
    [C, unlock_section(C, 2, [])], [D, unlock_section(D, 3, [])], ...(with_player ? player(fl.joaat(`player_${active}`)) : [])];
  return with_award_lists(b, [lucia_awards ?? OTHER_AWARDS, jason_awards ?? OTHER_AWARDS.slice(0, 2)], extra);
}

export const section = (b, h) => loads(new fl.Save(b).text(h))[fl.CODE][fl.key(h)];
export const inventories = (b) => section(b, M.SEC_INV)[guns.K_INVS];
const u32b = (x) => Number(BigInt.asUintN(32, BigInt(x)));
// [ids, counts] of an inventory's AwardIds
export const awards = (inv) => [(inv[K_AW][K_IDS].$data || []).map(u32b), inv[K_AW][K_CNT].$data || []];
// Map(hash -> flag) of the compendium's weapons, in its order
export function comp_weapons(b) {
  const C_ = lib('compendium');
  return new Map(C_._lists(new fl.Save(b).text(C_.SEC))[C_.T_WEAPONS] ?? []);
}
// Map(kit -> [slot, qty, equipped]) under the character's gun row
export function kit_rows(b, who, gun = REVOLVER) {
  const inv = inventories(b)[guns.NTH[who]];
  const view = guns._view(inv, who);
  const qty = guns._column(inv[M.K_MAIN][M.K_QTY], false), flag = guns._column(inv[M.K_MAIN][M.K_FLAG], true);
  const g = view.rows.find((r) => r.list === 3 && r.item === gun && r.slot === guns.OWNED_SLOT);
  return new Map(view.rows.filter((r) => r.parent_guid === g.guid).map((r) => [r.item, [r.slot, qty[r.pos], flag[r.pos]]]));
}

// after is before plus exactly what picking the kit up writes, for both characters: the kit row under the gun (in use on
// the active character, the kit in use there put away), the award id appended once, the kit appended to the
// compendium's weapons, its unlock state | 15
export function check_pickup(before, after, kit, award, slot, active) {
  const C_ = lib('compendium'), weaponawards = lib('weaponawards');
  const sb = sec_list(before), sa = sec_list(after);
  assert.equal(sb.length, sa.length);
  const changed = new Set(sb.filter(([h, t], i) => t !== sa[i][1]).map(([h]) => h));
  assert.ok(changed.has(M.SEC_INV) && changed.has(C_.SEC), [...changed].join());
  // stats: the compendium's counters (studied.weapons), as compendium keeps them when the list grows
  for (const h of changed) assert.ok([M.SEC_INV, C_.SEC, M.SEC_STAT, A, B].includes(h), h.toString(16));
  const i0 = section(before, M.SEC_INV), i1 = section(after, M.SEC_INV);
  const rest = (x, drop) => Object.fromEntries(Object.entries(x).filter(([k]) => !drop.includes(k)));
  assert.deepEqual(rest(i0, [guns.K_INVS]), rest(i1, [guns.K_INVS]));
  assert.deepEqual(i0[guns.K_INVS].slice(2), i1[guns.K_INVS].slice(2));
  for (const [who, n] of Object.entries(guns.NTH)) {
    const a = i0[guns.K_INVS][n], z = i1[guns.K_INVS][n];
    const [ids0, c0] = awards(a), [ids1, c1] = awards(z);
    if (ids0.includes(award)) assert.deepEqual([ids1, c1], [ids0, c0], who);
    else {
      assert.deepEqual(ids1, [...ids0, award], who);              // appended once, at the end
      assert.deepEqual(c1, [...c0, 1], who);
    }
    assert.equal(ids1.filter((x) => x === award).length, 1, who);
    const gun = weaponawards.AWARDS[kit][1];
    const k0 = kit_rows(before, who, gun), k1 = kit_rows(after, who, gun);
    if (k0.has(kit)) {
      assert.deepEqual(k0, k1, who);
      continue;
    }
    assert.deepEqual(k1.get(kit), [slot, 1, who === active], who);
    for (const [k, [sl, q, eq]] of k0) assert.deepEqual(k1.get(k), [sl, q, who === active ? false : eq], `${who} ${k.toString(16)}`);   // the kit in use put away
    assert.deepEqual(new Set(k1.keys()), new Set([...k0.keys(), kit]));
    assert.equal([...k1.values()].filter((r) => r[2]).length, who === active ? 1 : [...k0.values()].filter((r) => r[2]).length);
    const drop = [K_AW, M.K_MAIN, M.K_ITEMS, M.K_PARENTS];
    assert.deepEqual(rest(a, drop), rest(z, drop), who);           // nothing else in the inventory
    assert.equal(guns._view(z, who).rows.length, guns._view(a, who).rows.length + 1, who);
  }
  const c0 = comp_weapons(before), c1 = comp_weapons(after);
  assert.ok(!c0.has(kit));
  assert.deepEqual(c1, new Map([...c0, [kit, 1]]));
  assert.equal([...c1.keys()].at(-1), kit);                        // appended
  const u0 = unlock_states(before), u1 = unlock_states(after);
  if (u0.has(kit)) assert.deepEqual(u1, new Map([...u0, [kit, u0.get(kit) | 15]]));
}

// tests/test_stash_bank_ammo.py's ammo saves: another console's high 32 bits
export const AMMO_HIGH = 0x5eed0001n;
const AMMO_SP = (AMMO_HIGH << 32n) | 1n;

// Full 5-list character inventory for the ammo tests: ammo_map [[item, qty]] under the character's root row, extra
// [[item, slot, qty, under ('sp' | 'root')]].
export function ammo_inventory(who, ammo_map, extra = []) {
  const n = who === 'lucia' ? 0 : 1;
  const root = (AMMO_HIGH << 32n) | BigInt(10 + n);
  const base = 100 + 50 * n;
  const g = (k) => (AMMO_HIGH << 32n) | BigInt(k);
  const parents = [AMMO_SP, root];
  const main = [[AMMO_SP, 0, J('sp_player'), J('slotid_none'), 1], [g(base), 1, J('weapon_container'), J('slotid_weapon_container'), 1]];
  ammo_map.forEach(([item, qty], k) => main.push([g(base + 1 + k), 1, item, J('slotid_ammo'), qty]));
  extra.forEach(([item, slot, qty, under], k) => main.push([g(base + 30 + k), under === 'sp' ? 0 : 1, item, slot, qty]));
  const chars = [[root, 0, J('character'), J(`slotid_character_${n}`), 1]];
  const lst = (rows, cols) => {
    const out = { [M.K_GUID]: col('int64_array', rows.map((r) => s64(r[0]))), [M.K_PARENT]: col('int_array', rows.map((r) => r[1])),
      [M.K_ITEM]: col('int_array', rows.map((r) => r[2])), [M.K_SLOT]: col('int_array', rows.map((r) => r[3])),
      [M.K_QTY]: col('int64_array', rows.map((r) => r[4])), [M.K_FLAG]: rows.map(() => false) };
    for (const k of cols) out[k] = guns.BOOL_COLUMNS.has(k) ? [] : col('int_array', []);
    return out;
  };
  return { [guns.K_INV_ID]: guns.INVENTORY_ID[who] - 2 ** 32, [M.K_MAIN]: lst(main, []), [M.K_SUBLISTS[0]]: lst([], []),
    [M.K_SUBLISTS[1]]: lst([], guns.WEAPON_COLUMNS.slice(6)), [M.K_SUBLISTS[2]]: lst([], ['$0x9dac6294']), [M.K_SUBLISTS[3]]: lst(chars, []),
    [M.K_ITEMS]: col('int_array', [...main.map((_, k) => (k << 4) | 1), 5]), [M.K_PARENTS]: col('int64_array', parents.map(s64)),
    [guns.K_HISTORY]: [] };
}

// A save with both characters' ammo (lucia, jason: [[item, qty]]) and a stats section
export function ammo_save(lucia, jason, lucia_extra = [], jason_extra = []) {
  const invs = [ammo_inventory('lucia', lucia, lucia_extra), ammo_inventory('jason', jason, jason_extra)];
  const inv_txt = synth.code_section(M.SEC_INV, { [guns.K_INVS]: invs, '$0x3521b964': 1 });
  const st_group = { '$0x92f37a48': col('int_array', [0]), '$0x4d20ff5b': col('int_array', [0]), '$0x46be9d78': col('int_array', [1]),
    '$0x450ce2f0': col('int64_array', [0]) };
  const st_txt = synth.code_section(M.SEC_STAT, { '$0x97232209': st_group });
  return synth.container([[M.SEC_INV, inv_txt], [M.SEC_STAT, st_txt]]);
}

// every weapon and finish a recipe or the reference saves know
export const all_weapons = () => [...new Set([...Object.keys(guns.ALL_RECIPES), ...Object.keys(gundata.THROWN)])].map(J)
  .concat(Object.values(gunvariants.VARIANTS).flatMap(([, ks]) => ks));

// Python's sorted() of nested tuples / lists of numbers, booleans and strings
export function cmpDeep(a, b) {
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = cmpDeep(a[i], b[i]); if (c) return c; }
    return a.length - b.length;
  }
  const x = typeof a === 'boolean' ? Number(a) : a, y = typeof b === 'boolean' ? Number(b) : b;
  return x < y ? -1 : x > y ? 1 : 0;
}

// [[item, slot, qty, equipped, [children...]]] of the kit rows under a weapon row and the parts under each kit
export function rows_under(out, who, weapon) {
  const s = new fl.Save(out);
  const inv = fl.payload(s.text(guns.SEC), guns.SEC)[guns.K_INVS][guns.NTH[who]];
  const view = guns._view(inv, who);
  const qty = guns._column(inv[M.K_MAIN][M.K_QTY], false);
  const flag = guns._column(inv[M.K_MAIN][M.K_FLAG], true);
  const by_parent = new Map();
  for (const r of view.rows) {
    if (!by_parent.has(r.parent_guid)) by_parent.set(r.parent_guid, []);
    by_parent.get(r.parent_guid).push(r);
  }
  const wr = view.rows.find((r) => r.list === 3 && r.item === J(weapon) && r.slot === guns.OWNED_SLOT);
  const node = (r) => [r.item, r.slot, qty[r.pos], flag[r.pos], (by_parent.get(r.guid) || []).map(node).sort(cmpDeep)];
  return (by_parent.get(wr.guid) || []).map(node).sort(cmpDeep);
}

// FeatureError code of a call, or null when it doesn't throw one
export function code(fn) {
  try {
    fn();
  } catch (e) {
    if (e instanceof fl.FeatureError) return e.code;
    throw e;
  }
  return null;
}

// (moved here from consumables.test.mjs for the collectibles tests: test_consumables.inventory)
const HIGH_ = 0x5eed0001n;                                        // the console's high 32 bits
const SP_ = (HIGH_ << 32n) | 1n;
const g_ = (k) => (HIGH_ << 32n) | BigInt(k);
// One character's inventory: sp_player, the character's row (list 5), its weapon container, ammo, and pocket rows
// [[item, quantity]] under the character; extra: more [item, slot, quantity, parent 'root' | 'sp'] main-list rows.
export function pocket_inventory(who, pocket, extra = []) {
  const n = who === 'lucia' ? 0 : 1;
  const root = g_(10 + n);
  const base = 100 + 50 * n;
  const parents = [SP_, root];
  const main = [[SP_, 0, J('sp_player'), J('slotid_none'), 1], [g_(base), 1, J('weapon_container'), J('slotid_weapon_container'), 1],
    [g_(base + 1), 1, J('ammo_pistol'), J('slotid_ammo'), 40]];
  pocket.forEach(([item, qty], k) => main.push([g_(base + 2 + k), 1, item, J('slotid_pocket'), qty]));
  extra.forEach(([item, slot, qty, under], k) => main.push([g_(base + 20 + k), under === 'sp' ? 0 : 1, item, slot, qty]));
  const chars = [[root, 0, J('character'), J(`slotid_character_${n}`), 1]];
  const lst = (rows, cols) => {
    const out = { [M.K_GUID]: col('int64_array', rows.map((r) => s64(r[0]))), [M.K_PARENT]: col('int_array', rows.map((r) => r[1])),
      [M.K_ITEM]: col('int_array', rows.map((r) => r[2])), [M.K_SLOT]: col('int_array', rows.map((r) => r[3])),
      [M.K_QTY]: col('int64_array', rows.map((r) => r[4])), [M.K_FLAG]: rows.map(() => false) };
    for (const k of cols) out[k] = guns.BOOL_COLUMNS.has(k) ? [] : col('int_array', []);
    return out;
  };
  return { [guns.K_INV_ID]: guns.INVENTORY_ID[who] - 2 ** 32, [M.K_MAIN]: lst(main, []), [M.K_SUBLISTS[0]]: lst([], []),
    [M.K_SUBLISTS[1]]: lst([], guns.WEAPON_COLUMNS.slice(6)), [M.K_SUBLISTS[2]]: lst([], ['$0x9dac6294']), [M.K_SUBLISTS[3]]: lst(chars, []),
    [M.K_ITEMS]: col('int_array', [...main.map((_, k) => (k << 4) | 1), 5]), [M.K_PARENTS]: col('int64_array', parents.map(s64)),
    [guns.K_HISTORY]: [] };
}

