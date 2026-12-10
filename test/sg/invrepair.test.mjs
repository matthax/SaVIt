// Port of NotHGM/save-garage tests/test_invrepair.py (GPL-3.0, with the additional terms in NOTICE): fix the inventory
// (lib/sg/invrepair.mjs). An inventory another tool left with a row written twice, an Items entry listed twice, or rows
// whose container is gone is repaired; any other broken rule is named and left alone. Synthetic saves only (the
// consumables tests' inventories); the page tests of the Python suite are Savit's own (public/areas/fix.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import * as R from '../../lib/sg/invrepair.mjs';
import * as A from '../../lib/sg/apply.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as synth from './synth.mjs';
import { J, col, s64 } from './gunsave.mjs';

const [ADRENALINE, ZOMBIX, CIGARETTES] = ['consumable_pocket_bullshark_001', 'consumable_pocket_pills_001', 'consumable_pocket_cigarettes_001'].map(J);
const CARD = 0x86c4f67d;
const HIGH = 0x5eed0001n;
const SP = (HIGH << 32n) | 1n;
const g = (k) => (HIGH << 32n) | BigInt(k);

// the consumables tests' inventory: sp_player, the character's row, its weapon container, ammo, pocket rows
function inventory(who, pocket) {
  const n = who === 'lucia' ? 0 : 1, root = g(10 + n), base = 100 + 50 * n;
  const main = [[SP, 0, J('sp_player'), J('slotid_none'), 1], [g(base), 1, J('weapon_container'), J('slotid_weapon_container'), 1],
    [g(base + 1), 1, J('ammo_pistol'), J('slotid_ammo'), 40]];
  pocket.forEach(([item, qty], k) => main.push([g(base + 2 + k), 1, item, J('slotid_pocket'), qty]));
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
    [M.K_ITEMS]: col('int_array', [...main.map((_, k) => (k << 4) | 1), 5]), [M.K_PARENTS]: col('int64_array', [SP, root].map(s64)),
    [guns.K_HISTORY]: [] };
}

function build(luciaInv, jasonInv = null) {
  const invs = [luciaInv, jasonInv || inventory('jason', [[ADRENALINE, 1]])];
  const txt = synth.code_section(M.SEC_INV, { [guns.K_INVS]: invs, '$0x3521b964': 1 });
  return synth.container([[M.SEC_INV, txt], [M.SEC_STAT, synth.stats_section([['int32', 'numused', 'adrenaline', 'story000', 4]])]]);
}
const clean = () => inventory('lucia', [[ZOMBIX, 2], [CIGARETTES, 40]]);
const vals = (v) => (Array.isArray(v) ? v : (v.$data ??= []));

// the main list's row pos written again at the end, as a tool that copies a row would (Items listing it too)
function copyRow(inv, pos, items = true) {
  inv = structuredClone(inv);
  const m = inv[M.K_MAIN];
  for (const v of Object.values(m)) { const x = vals(v); x.push(x[pos]); }
  if (items) inv[M.K_ITEMS].$data.push(((vals(m[M.K_GUID]).length - 1) << 4) | 1);
  return inv;
}
function repeatItem(inv, i) {
  inv = structuredClone(inv);
  inv[M.K_ITEMS].$data.splice(i + 1, 0, inv[M.K_ITEMS].$data[i]);
  return inv;
}
const lucia = (b) => fl.payload(new fl.Save(b).text(M.SEC_INV), M.SEC_INV)[guns.K_INVS][0];
const state = async (b, who = 'lucia') => (await R.read(b)).characters.find((c) => c.key === who);
const code = async (p) => { try { await p; } catch (e) { return e.code || e.message; } return 'no error'; };

test('read: a clean inventory, a row written twice, an entry listed twice', async () => {
  let c = await state(build(clean()));
  assert.deepEqual([c.state, c.problems, c.changes], ['ok', {}, null]);
  c = await state(build(copyRow(clean(), 3)));
  assert.deepEqual([c.state, c.problems, c.changes], ['repairable', { duplicate_rows: 1 }, { rows: 1, items: 0, orphans: 0, reparented: 0 }]);
  c = await state(build(repeatItem(clean(), 2)));
  assert.deepEqual([c.state, c.problems], ['repairable', { items_listed_twice: 1 }]);
});

test('read: the wardrobe refuses a damaged inventory until it is repaired', async () => {
  const items = await import('../../lib/sg/items.mjs');
  assert.equal(items.read(build(repeatItem(clean(), 2))).characters[0].problem, 'inventory_damaged');
});

test('read: other broken rules are named, not repaired', async () => {
  let inv = copyRow(clean(), 3);
  const q = inv[M.K_MAIN][M.K_QTY].$data; q[q.length - 1] = BigInt(q[q.length - 1]) + 1n;   // the copy differs now
  let c = await state(build(inv));
  assert.deepEqual([c.state, c.problems], ['damaged', { guid_twice: 1 }]);
  inv = clean(); inv[M.K_ITEMS].$data.push((40 << 4) | 1);
  assert.deepEqual((await state(build(inv))).problems, { items_unknown: 1 });
  inv = clean(); inv[M.K_ITEMS].$data.splice(1, 1);
  assert.deepEqual((await state(build(inv))).problems, { items_missing: 1 });
  inv = clean(); inv[M.K_PARENTS].$data.push(12345n);
  assert.deepEqual((await state(build(inv))).problems, { parent_unused: 1 });
  inv = clean(); inv[M.K_MAIN][M.K_PARENT].$data[2] = 9;
  assert.deepEqual((await state(build(inv))).problems, { parent_dangling: 1 });
  inv = clean(); inv[M.K_PARENTS].$data[1] = 12345n;
  assert.deepEqual((await state(build(inv))).problems, { parent_dangling: 4 });
  inv = clean(); inv[M.K_PARENTS].$data.push(inv[M.K_PARENTS].$data[0]);
  assert.ok('parents_twice' in (await state(build(inv))).problems);
});

test('apply: the copy taken out, the first kept', async () => {
  const [out, log] = await R.apply(build(copyRow(clean(), 3)), { characters: ['lucia'] });
  assert.deepEqual(lucia(out), lucia(build(clean())));
  assert.equal((await state(out)).state, 'ok');
  assert.deepEqual([log[0].rows, log[0].items, log[0].experimental], [1, 0, true]);
  guns._view(lucia(out), 'lucia');
});

test('apply: a copy in the middle renumbers Items', async () => {
  let inv = copyRow(clean(), 1);
  const it = inv[M.K_ITEMS].$data; it.unshift(it.pop());
  inv = repeatItem(inv, 3);
  const b = build(inv);
  assert.deepEqual((await state(b)).problems, { duplicate_rows: 1, items_listed_twice: 1 });
  const [out] = await R.apply(b, { characters: ['lucia'] });
  assert.deepEqual(lucia(out), lucia(build(clean())));
});

test('apply: only the named character and only the inventory', async () => {
  const b = build(repeatItem(clean(), 2), repeatItem(inventory('jason', [[ADRENALINE, 1]]), 1));
  const [out] = await R.apply(b, { characters: ['lucia'] });
  const [inv0, inv1] = [b, out].map((x) => fl.payload(new fl.Save(x).text(M.SEC_INV), M.SEC_INV)[guns.K_INVS]);
  assert.deepEqual(inv1[1], inv0[1]);
  assert.equal((await state(out, 'jason')).state, 'repairable');
  assert.equal(new fl.Save(out).text(M.SEC_STAT), new fl.Save(b).text(M.SEC_STAT));
  const [both] = await R.apply(b, { characters: ['jason', 'lucia'] });
  assert.deepEqual((await R.read(both)).characters.map((c) => c.state), ['ok', 'ok']);
});

test('apply: refused', async () => {
  assert.equal(await code(R.apply(build(clean()), { characters: ['lucia'] })), 'inventory_ok');
  const inv = copyRow(clean(), 3); inv[M.K_ITEMS].$data.push((40 << 4) | 1);
  assert.equal((await state(build(inv))).state, 'damaged');
  assert.equal(await code(R.apply(build(inv), { characters: ['lucia'] })), 'not_repairable');
  for (const bad of [{}, { characters: [] }, { characters: ['niko'] }, { characters: 'lucia' }, ['lucia']]) {
    assert.equal(await code(R.apply(build(clean()), bad)), 'bad_request');
  }
});

test('apply: through the edit pipeline with another edit', async () => {
  const b = build(repeatItem(clean(), 2));
  assert.equal(await code(A.apply(b, { consumables: { lucia: 'all' } })), 'inventory_damaged');
  const [out, log] = await A.apply(b, { fixInventory: { characters: ['lucia'] }, consumables: { lucia: 'all' } }).then((r) => [r.jsav ?? r[0] ?? r.b, r.log ?? r[1]]);
  assert.equal(log[0].feature, 'invrepair');
  assert.equal((await state(out)).state, 'ok');
});

// ---------------------------------------------------------------- rows whose parent is gone (parent_dangling)
const GAUNTLET = 0x981cf7ea;
const CAR = (HIGH << 32n) | 900n, CAR2 = (HIGH << 32n) | 1000n, WARDROBE = (HIGH << 32n) | 1100n;
const PARTS = [[0x37055c7c, J('slotid_trunk')], [0x7521f812, J('slotid_vmod_gauntlet4_base_wear_bodywork')], [0x11112222, J('slotid_vmod_gauntlet4_base_bumper_f')]];

function addRow(inv, li, guid, parent, item, slot, qty = 1) {
  const obj = inv[guns.LISTS[li - 1]];
  const v0 = { [M.K_GUID]: s64(guid), [M.K_PARENT]: parent, [M.K_ITEM]: item, [M.K_SLOT]: slot, [M.K_QTY]: qty };
  const n = R._values(obj[M.K_GUID]).length;
  for (const [k, v] of Object.entries(obj)) {
    const x = k in v0 ? v0[k] : Array.isArray(v) || guns.BOOL_COLUMNS.has(k) ? false : 0;
    vals(v).push(x);
  }
  inv[M.K_ITEMS].$data.push((n << 4) | li);
  return inv;
}
const addParent = (inv, guid) => { inv[M.K_PARENTS].$data.push(s64(guid)); return inv[M.K_PARENTS].$data.length - 1; };
function withCar(model = GAUNTLET, parts = PARTS) {
  const inv = addRow(clean(), 2, CAR, 1, model, J('slotid_vehicle_0'));
  const at = addParent(inv, CAR);
  parts.forEach(([item, slot], k) => addRow(inv, 1, CAR + 10n + BigInt(k), at, item, slot));
  return inv;
}
function carPartsLeftBehind(parts = PARTS, index = null) {
  const inv = clean();
  const at = index === null ? inv[M.K_PARENTS].$data.length : index;
  parts.forEach(([item, slot], k) => addRow(inv, 1, CAR + 10n + BigInt(k), at, item, slot));
  return inv;
}
function withWardrobe() {
  const inv = clean();
  addRow(inv, 1, WARDROBE, 1, J('wardrobe'), J('slotid_wardrobe'));
  const at = addParent(inv, WARDROBE);
  addRow(inv, 4, WARDROBE + 10n, at, 0x00663c84, J('slotid_wardrobe_footwear_02'));
  return [inv, at];
}
// an inventory with empty columns written either way ({$content} or with $data: [])
function norm(inv) {
  inv = structuredClone(inv);
  for (const L of guns.LISTS) for (const c of Object.values(inv[L])) if (c && !Array.isArray(c) && typeof c === 'object' && Array.isArray(c.$data) && !c.$data.length) delete c.$data;
  return inv;
}
async function fixed(inv) {
  const [out, log] = await R.apply(build(inv), { characters: ['lucia'] });
  assert.equal((await state(out)).state, 'ok');
  guns._view(lucia(out), 'lucia');
  const items = await import('../../lib/sg/items.mjs');
  assert.ok(!items.read(out).characters[0].problem);
  return [out, log];
}
async function damaged(inv) {
  const c = await state(build(inv));
  assert.equal(c.state, 'damaged', JSON.stringify(c));
  assert.equal(await code(R.apply(build(inv), { characters: ['lucia'] })), 'not_repairable');
}

test("orphans: a car's parts left behind are taken out, byte for byte", async () => {
  const inv = carPartsLeftBehind();
  const c = await state(build(inv));
  assert.deepEqual([c.state, c.problems, c.changes], ['repairable', { parent_dangling: 3 }, { rows: 0, items: 0, orphans: 3, reparented: 0 }]);
  const [out, log] = await fixed(inv);
  assert.deepEqual(lucia(out), lucia(build(clean())));
  assert.equal(new fl.Save(out).text(M.SEC_INV), new fl.Save(build(clean())).text(M.SEC_INV));
  assert.deepEqual([log[0].orphans, log[0].reparented, log[0].to], [3, 0, '3 rows whose container is gone taken out']);
});

test('orphans: two gone cars and rows after them, numbered down', async () => {
  const inv = carPartsLeftBehind();
  const n = inv[M.K_PARENTS].$data.length;
  [[0x37055c7c, J('slotid_trunk')], [0x2222, J('slotid_vmod_tempesta_base_rims')]].forEach(([item, slot], k) => addRow(inv, 1, CAR2 + 10n + BigInt(k), n + 1, item, slot));
  addRow(inv, 1, CAR2 + 50n, 1, CARD, J('slotid_pocket'));
  const it = inv[M.K_ITEMS].$data; it.unshift(it.pop());
  const [out] = await fixed(inv);
  const rows = R._rows(lucia(out)).filter((r) => r.list === 1);
  assert.equal(String(rows[rows.length - 1].guid), String(s64(CAR2 + 50n)));
  assert.equal(Number(lucia(out)[M.K_ITEMS].$data[0]), ((rows.length - 1) << 4) | 1);
});

test("orphans: the car's parent entry lost, the car still there: re-parented", async () => {
  const good = withCar(), inv = structuredClone(good);
  inv[M.K_PARENTS].$data.pop();
  assert.deepEqual((await state(build(inv))).changes, { rows: 0, items: 0, orphans: 0, reparented: 3 });
  const [out, log] = await fixed(inv);
  assert.deepEqual(norm(lucia(out)), norm(lucia(build(good))));
  assert.equal(log[0].to, '3 rows put back under their container');
});

test('orphans: a parent entry at a wrong GUID is set back', async () => {
  const good = withCar(), inv = structuredClone(good);
  const p = inv[M.K_PARENTS].$data; p[p.length - 1] = 4242;
  const [out] = await fixed(inv);
  assert.deepEqual(norm(lucia(out)), norm(lucia(build(good))));
});

test('orphans: a garment goes back under the wardrobe', async () => {
  const [good] = withWardrobe(), inv = structuredClone(good);
  const pc = inv[guns.LISTS[3]][M.K_PARENT].$data; pc[pc.length - 1] = 40;
  assert.equal((await state(build(inv))).changes.reparented, 1);
  const [out] = await fixed(inv);
  assert.deepEqual(norm(lucia(out)), norm(lucia(build(good))));
});

test('orphans: guesses are refused', async () => {
  let inv = withCar(); inv[M.K_PARENTS].$data.pop(); addRow(inv, 2, CAR2, 1, GAUNTLET, J('slotid_vehicle_1'));
  await damaged(inv);                                   // two cars of the model
  inv = withCar(); inv[M.K_PARENTS].$data.pop(); addRow(inv, 1, CAR + 30n, 8, ...PARTS[1]);
  await damaged(inv);                                   // two parents' rows that would both go under the one car
  inv = withCar(); PARTS.forEach(([item, slot], k) => addRow(inv, 1, CAR + 30n + BigInt(k), 9, item, slot));
  await damaged(inv);                                   // the car has its own parts already
  const story = data('itemcatalog').ITEMS.find((e) => (e.tg || []).includes('story') && e.l === 1);
  await damaged(carPartsLeftBehind([...PARTS, [parseInt(story.id, 16), J('slotid_pocket')]]));   // a story item stays
  inv = clean(); addRow(inv, 4, WARDROBE + 10n, 7, 0x00663c84, J('slotid_wardrobe_footwear_02'));
  await damaged(inv);                                   // a garment whose wardrobe is gone
  inv = carPartsLeftBehind(); addParent(inv, CAR + 10n);
  addRow(inv, 1, CAR + 40n, inv[M.K_PARENTS].$data.length - 1, CARD, J('slotid_pocket'));
  inv[M.K_MAIN][M.K_PARENT].$data.splice(-4, 3, 9, 9, 9);
  await damaged(inv);                                   // a row left behind that has rows under it
  [inv] = withWardrobe(); const pc = inv[guns.LISTS[3]][M.K_PARENT].$data; pc[pc.length - 1] = 9;
  addRow(inv, 2, CAR, 1, GAUNTLET, J('slotid_vehicle_0')); addRow(inv, 1, CAR + 10n, 9, ...PARTS[1]);
  await damaged(inv);                                   // one index, two containers named
  inv = clean(); const at = addParent(inv, 4242n); addRow(inv, 1, CAR + 10n, at, ...PARTS[0]);
  await damaged(inv);                                   // inside ParentGuids, no container: the entry would be left empty
});

test('orphans: through the edit pipeline', async () => {
  const r = await A.apply(build(carPartsLeftBehind()), { fixInventory: { characters: ['lucia'] }, consumables: { lucia: 'all' } });
  const [out, log] = [r.jsav ?? r[0] ?? r.b, r.log ?? r[1]];
  assert.equal(log[0].feature, 'invrepair');
  assert.equal((await state(out)).state, 'ok');
});
