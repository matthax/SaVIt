// Port of NotHGM/save-garage tests/test_money_black.py: checking's four own boxes, one per BuckMe tier (15,000, 85,000,
// 400,000, 1,500,000), so a Black account reaches the game's $2,000,000 on first rows only; extra rows under the fourth
// box are emptied by any bank edit, and the experimental stacks stay under the 85,000 box.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../lib/sg/money.mjs';
import * as synth from './synth.mjs';
import { BOXES, SLOTS, STAT_ROWS, col, inventoryOf, invText, statText } from './moneysynth.mjs';

// tier: how many own boxes (1 standard .. 4 black); money: {box index: [amounts]} (rows under that box)
function save(tier, money) {
  const rows = [[100, 0, M.joaat('sp_player'), M.joaat('slotid_none'), 1], [101, 0, M.joaat('bank_checking'), M.joaat('slotid_banks'), 1]];
  const parents = [100, 101];
  let guid = 200;
  for (let i = 0; i < tier; i++) rows.push([102 + i, 1, BOXES[i], M.BOX_SLOT, 1]);
  for (let i = 0; i < tier; i++) {
    const amounts = money[i] || [];
    if (amounts.length) parents.push(102 + i);
    for (const q of amounts) rows.push([guid++, parents.length - 1, M.MONEY_CAT, SLOTS.get(BOXES[i]), q]);
  }
  const total = Object.values(money).flat().reduce((s, x) => s + x, 0);
  const base = Array(STAT_ROWS).fill(0), owner = Array(STAT_ROWS).fill(0), vals = Array(STAT_ROWS).fill(0);
  [base[10], owner[10], vals[10]] = [M.STAT_CHECKING, 1, total];
  [base[11], owner[11], vals[11]] = [M.STAT_CASH_PLUS_CHECKING, 1, total + 500];
  const st = { '$0x92f37a48': col('int_array', base), '$0x4d20ff5b': col('int_array', Array(STAT_ROWS).fill(0)),
    '$0x46be9d78': col('int_array', owner), '$0x450ce2f0': col('int64_array', vals) };
  return synth.container([[M.SEC_INV, invText([inventoryOf(rows, parents)])], [M.SEC_STAT, statText(st)]]);
}
const bank = (b) => M.scan(b).items.find((x) => x.kind === 'bank');
function box_rows(b) {
  const v = M._inventory(synth.sections(b)[M.SEC_INV], 0), out = {};
  for (const x of M._account(v, 'bank')) out[BOXES.indexOf(x.box)] = x.rows.map((r) => v.qty[r]);
  return out;
}
const set_bank = (b, value, kw = {}) => { const x = bank(b); return M.patch(b, [{ inv: 0, idx: x.idx, value: x.value, newValue: value, ...kw }])[0]; };

test('Tiers: limits follow the tiers', () => {
  for (const [tier, name, limit] of [[1, 'standard', 15000], [2, 'silver', 100000], [3, 'gold', 500000], [4, 'black', 2000000]]) {
    const x = bank(save(tier, { 0: [1000] }));
    assert.deepEqual([x.tier, x.max], [name, limit], name);
  }
});

test('Tiers: Black fills first rows to two million', () => {
  const out = set_bank(save(4, { 0: [1000] }), 2000000);
  assert.deepEqual(box_rows(out), { 0: [15000], 1: [85000], 2: [400000], 3: [1500000] });
  const v = M._inventory(synth.sections(out)[M.SEC_INV], 0);
  const row = M._account(v, 'bank').find((x) => x.box === 0xdb44180c).money_row;
  assert.equal(v.slot[row], 0x33aff5cf);                               // the fourth box's money slot
  assert.equal(bank(out).value, 2000000);
  assert.equal(M.scan(out).stats[10], 2000000);                        // stat 262 follows
});

test('Tiers: more than the limit is cut to it', () => {
  assert.equal(bank(set_bank(save(4, { 0: [1000] }), 999999999)).value, 2000000);
});

// what the third-party saves hold: the fourth box's first row full and hundreds of rows after it
const extra = () => save(4, { 1: [60814], 2: [400000], 3: [...Array(5).fill(1500000), 999339, ...Array(661).fill(1)] });

test('ExtraRows: read', () => {
  const x = bank(extra());
  assert.deepEqual([x.value, x.max, x.extraRows, x.stacks], [8960814, 2000000, 666, 0]);
});

test('ExtraRows: made spendable', () => {
  const out = set_bank(extra(), 2000000), rows = box_rows(out);      // what "Make it spendable" sends
  assert.equal(rows[3][0], 1500000);
  assert.deepEqual([...new Set(rows[3].slice(1))], [0]);               // emptied in place, the rows kept
  assert.equal(rows[3].length, 667);
  assert.equal(bank(out).value, 2000000);
});

test('ExtraRows: no stacks under the fourth box', () => {
  const out = set_bank(extra(), 1000000000, { stacks: true }), rows = box_rows(out);
  assert.equal(rows[3].reduce((s, x) => s + x, 0), 1500000);
  const x = bank(out);
  assert.ok(x.stacks <= M.STACK_CAP);
  assert.ok(x.value <= 2000000 + M.STACK_CAP * M.STACK_MAX);
  assert.ok(rows[1].every((q) => q <= M.STACK_MAX));
});
