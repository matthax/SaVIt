// Port of NotHGM/save-garage tests/test_consumables.py and the consumables and guns parts of tests/test_itemlimit_155.py
// (GPL-3.0, with the additional terms in NOTICE): Adrenaline, Zombix, Cigarettes, the Macizo Cigar and the rest to the
// most a character carries (lib/sg/consumables.mjs), on a small synthetic save shaped as the game writes the two
// characters' inventories. savedit.apply({consumables: x}) is consumables.apply(b, x) here. Edits go through items.mjs
// (the items port): those tests are todo until it is there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as C from '../../lib/sg/consumables.mjs';
import * as A from '../../lib/sg/ammo.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import * as synth from './synth.mjs';
import { J, code, col, gtest, needs, s64 } from './gunsave.mjs';

const ITEMS = needs('items');
const [ADRENALINE, ZOMBIX, CIGARETTES, CIGAR] = ['consumable_pocket_bullshark_001', 'consumable_pocket_pills_001',
  'consumable_pocket_cigarettes_001', 'consumable_pocket_cigars_001'].map(J);
const CARD = 0x86c4f67d;                                          // a pocket item that isn't a consumable (not offered)
const HIGH = 0x5eed0001n;                                         // the console's high 32 bits
const SP = (HIGH << 32n) | 1n;
const g = (k) => (HIGH << 32n) | BigInt(k);

// One character's inventory: sp_player, the character's row (list 5), its weapon container, ammo, and pocket rows
// [[item, quantity]] under the character; extra: more [item, slot, quantity, parent 'root' | 'sp'] main-list rows.
function inventory(who, pocket, extra = []) {
  const n = who === 'lucia' ? 0 : 1;
  const root = g(10 + n);
  const base = 100 + 50 * n;
  const parents = [SP, root];
  const main = [[SP, 0, J('sp_player'), J('slotid_none'), 1], [g(base), 1, J('weapon_container'), J('slotid_weapon_container'), 1],
    [g(base + 1), 1, J('ammo_pistol'), J('slotid_ammo'), 40]];
  pocket.forEach(([item, qty], k) => main.push([g(base + 2 + k), 1, item, J('slotid_pocket'), qty]));
  extra.forEach(([item, slot, qty, under], k) => main.push([g(base + 20 + k), under === 'sp' ? 0 : 1, item, slot, qty]));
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

function save(lucia, jason, lucia_extra = [], jason_extra = []) {
  const invs = [inventory('lucia', lucia, lucia_extra), inventory('jason', jason, jason_extra)];
  const inv_txt = synth.code_section(M.SEC_INV, { [guns.K_INVS]: invs, '$0x3521b964': 1 });
  return synth.container([[M.SEC_INV, inv_txt], [M.SEC_STAT, synth.stats_section([['int32', 'numused', 'adrenaline', 'story000', 4]])]]);
}

const state = (b) => Object.fromEntries(C.read(b).characters.map((c) => [c.key, Object.fromEntries(c.consumables.map((x) => [x.key, [x.value, x.state]]))]));
function main_rows(b, n) {
  const inv = fl.payload(new fl.Save(b).text(M.SEC_INV), M.SEC_INV)[guns.K_INVS][n];
  const m = inv[M.K_MAIN];
  const dat = (k) => (Array.isArray(m[k]) ? m[k] : m[k].$data || []);
  const cols = guns.MAIN_COLUMNS.map(dat);
  return [cols[0].map((_, i) => cols.map((c) => c[i])), inv];
}

test('read: each consumable\'s state', () => {
  const b = save([[ZOMBIX, 2], [CIGARETTES, 40], [CIGAR, 9]], [[ADRENALINE, 3]]);
  const fresh = { vape: [0, 'add'], joint: [0, 'add'], manifestick: [0, 'add'], manifestick_pure: [0, 'add'] };
  assert.deepEqual(state(b), {
    lucia: { adrenaline: [0, 'add'], zombix: [2, 'raise'], cigarettes: [40, 'full'], cigar: [9, 'over'], ...fresh },
    jason: { adrenaline: [3, 'full'], zombix: [0, 'add'], cigarettes: [0, 'add'], cigar: [0, 'add'], ...fresh } });
  const r = C.read(b);
  assert.deepEqual(r.characters[0].consumables.map((x) => x.max), [3, 5, 40, 3, 2, 1, 5, 5]);
  assert.deepEqual(r.characters[0].consumables.map((x) => x.label),
    ['Adrenaline', 'Zombix', 'Cigarettes', 'Macizo Cigar', 'Driip Vape', 'Joint', 'Vitality Manifestick', 'Pure Manifestick']);
  assert.equal(r.characters[0].items, 7);                         // 6 main rows and the character's row
  assert.deepEqual([r.itemMax, r.itemSeen, r.itemHeadroom], [5492, 5492, 300]);   // 1.55.1: heraizen's fresh PS5 save
});

test('read: a broken layout, a row kept elsewhere', () => {
  const two = save([[ZOMBIX, 2]], [], [[ZOMBIX, J('slotid_pocket'), 1, 'root']]);
  assert.equal(C.read(two).characters[0].problem, 'consumables_layout');   // two rows of one consumable
  const kept = save([], [], [[ZOMBIX, J('slotid_safehouse_storage'), 4, 'sp']]);   // kept elsewhere: not the pocket's
  assert.deepEqual(state(kept).lucia.zombix, [0, 'add']);
});

test('the item budget (test_itemlimit_155 Rule)', () => {
  for (const mod of [guns, C, A]) assert.deepEqual([mod.ITEM_MAX, mod.ITEM_HEADROOM], [5492, 300]);
});

const applyBase = () => save([[ZOMBIX, 2], [CARD, 1]], [[ADRENALINE, 1], [CIGARETTES, 40]]);

gtest('all, and again changes nothing', ITEMS, () => {
  const b = applyBase();
  const [out, log] = C.apply(b, { lucia: 'all', jason: 'all' });
  const most = Object.fromEntries(C.CONSUMABLES.map(([key, , m]) => [key, m]));
  assert.deepEqual(state(out), Object.fromEntries(['lucia', 'jason'].map((w) => [w, Object.fromEntries(Object.entries(most).map(([k, m]) => [k, [m, 'full']]))])));
  assert.deepEqual(log.map((x) => [x.label, x.from, x.to, x.added]), [
    ['Adrenaline (Lucia)', 0, 3, true], ['Zombix (Lucia)', 2, 5, false], ['Cigarettes (Lucia)', 0, 40, true],
    ['Macizo Cigar (Lucia)', 0, 3, true], ['Driip Vape (Lucia)', 0, 2, true], ['Joint (Lucia)', 0, 1, true],
    ['Vitality Manifestick (Lucia)', 0, 5, true], ['Pure Manifestick (Lucia)', 0, 5, true],
    ['Adrenaline (Jason)', 1, 3, false], ['Zombix (Jason)', 0, 5, true], ['Macizo Cigar (Jason)', 0, 3, true],
    ['Driip Vape (Jason)', 0, 2, true], ['Joint (Jason)', 0, 1, true], ['Vitality Manifestick (Jason)', 0, 5, true],
    ['Pure Manifestick (Jason)', 0, 5, true]]);
  const [again, log2] = C.apply(out, { lucia: 'all', jason: 'all' });
  assert.equal(again, out);                                       // the same edit again changes nothing
  assert.deepEqual(log2, []);
  assert.ok(C.apply(b, { lucia: 'all', jason: 'all' })[0].equals(out));
});

gtest('the rows: one raised in place, one added', ITEMS, () => {
  const b = applyBase();
  const [out] = C.apply(b, { lucia: [fl.hexid(ZOMBIX), fl.hexid(CIGARETTES)] });
  const [old, oinv] = main_rows(b, 0);
  const [now, ninv] = main_rows(out, 0);
  assert.equal(now.length, old.length + 1);
  old.forEach((o, i) => assert.deepEqual(now[i], o[2] === ZOMBIX ? [...o.slice(0, 4), 5, ...o.slice(5)] : o));   // only Zombix's quantity
  const [gg, p, item, slot, qty, eq] = now[now.length - 1];       // the new row: under the character, at the pocket
  const parents = ninv[M.K_PARENTS].$data;
  assert.deepEqual([item, slot, qty, eq], [CIGARETTES, J('slotid_pocket'), 40, false]);
  assert.equal(BigInt(parents[p]) & ((1n << 64n) - 1n), (HIGH << 32n) | 10n);
  assert.equal((BigInt(gg) & ((1n << 64n) - 1n)) >> 32n, HIGH);  // a GUID of the console's
  assert.deepEqual(ninv[M.K_ITEMS].$data, [...oinv[M.K_ITEMS].$data, (old.length << 4) | 1]);
  assert.deepEqual(ninv[M.K_PARENTS], oinv[M.K_PARENTS]);
  assert.deepEqual(main_rows(out, 1), main_rows(b, 1));           // Jason's inventory as it was
  assert.equal(synth.sections(out)[M.SEC_STAT], synth.sections(b)[M.SEC_STAT]);   // no stat changes
  assert.deepEqual(state(out).lucia.adrenaline, [0, 'add']);      // not chosen: left alone
});

gtest('nothing to do', ITEMS, () => {
  const b = save([[ADRENALINE, 3], [ZOMBIX, 7]], []);
  const [o1, l1] = C.apply(b, { lucia: [fl.hexid(ADRENALINE), fl.hexid(ZOMBIX)] });   // at the most, and above it
  assert.equal(o1, b);
  assert.deepEqual(l1, []);
  const [o2, l2] = C.apply(b, { lucia: [], jason: [] });
  assert.equal(o2, b);
  assert.deepEqual(l2, []);
});

gtest('refusals', ITEMS, () => {
  const b = applyBase();
  assert.equal(code(() => C.apply(b, { lucia: [fl.hexid(CARD)] })), 'not_offered');
  for (const bad of [{ lucia: 'some' }, { lucia: ['xyz'] }, { franklin: 'all' }, ['lucia'], { lucia: [11] }]) {
    assert.equal(code(() => C.apply(b, bad)), 'bad_request', JSON.stringify(bad));
  }
  const two = save([[ZOMBIX, 2]], [], [[ZOMBIX, J('slotid_pocket'), 1, 'root']]);
  assert.equal(code(() => C.apply(two, { lucia: 'all' })), 'consumables_layout');
  const other = save([], [], [[ZOMBIX, J('slotid_pocket'), 1, 'sp']]);
  assert.equal(code(() => C.apply(other, { lucia: 'all' })), 'consumables_layout');   // under another parent
  const zero = save([[ZOMBIX, 0]], []);
  assert.equal(code(() => C.apply(zero, { lucia: 'all' })), 'consumables_layout');    // a row holding 0
  const restore = C._patch({ ITEM_MAX: C.read(b).characters[0].items, ITEM_HEADROOM: 0 });   // room for no new row
  try {
    assert.equal(code(() => C.apply(b, { lucia: [fl.hexid(ADRENALINE)] })), 'item_limit');
    assert.equal(C.apply(b, { lucia: [fl.hexid(ZOMBIX)] })[1][0].to, 5);   // raising a row takes no entry
  } finally {
    restore();
  }
  const s = new fl.Save(b);
  const t = s.text(M.SEC_INV);
  const i = t.indexOf('"$data":[1,', t.indexOf(`"${M.K_ITEMS}":`));   // Lucia's first Items entry, row 0 of the main list
  s.set_text(M.SEC_INV, `${t.slice(0, i)}"$data":[513,${t.slice(i + '"$data":[1,'.length)}`);   // now a row that doesn't exist
  assert.equal(code(() => C.apply(s.build(), { lucia: 'all' })), 'inventory_damaged');
});

gtest('past the budget: a raise goes through, a new row is refused (itemlimit 1.55.1)', ITEMS, () => {
  const b = save([[ZOMBIX, 2]], []);
  const restore = C._patch({ ITEM_MAX: C.read(b).characters[0].items - 1, ITEM_HEADROOM: 0 });
  try {
    assert.equal(C.apply(b, { lucia: [fl.hexid(ZOMBIX)] })[1][0].to, 5);
    let err = null;
    try { C.apply(b, { lucia: [fl.hexid(ADRENALINE)] }); } catch (e) { err = e; }
    assert.equal(err?.code, 'item_limit');                         // a new row is still refused
    assert.match(err.detail, /^lucia: \d+ in use, 1 to add, at most \d+$/);
  } finally {
    restore();
  }
});
