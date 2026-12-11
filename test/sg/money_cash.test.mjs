// Port of NotHGM/save-garage tests/test_money_cash.py: a cash edit changes the edited protagonist's own cash stat
// (moneyownednowpocket, by owner, never by value: Lucia and Jason can hold the same amount) and moves that protagonist's
// cash-plus-bank stat (moneyownednow, 274 = 262 + cash) by as much; the money stats are found by name in the save's
// base-name table, with the usual indexes (265, 262, 274, 275) for a save that doesn't name them. Synthetic saves only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../lib/sg/money.mjs';
import * as savedit from '../../lib/sg/savedit.mjs';
import * as savedit_more from '../../lib/sg/savedit_more.mjs';
import * as A from '../../lib/sg/apply.mjs';
import * as synth from './synth.mjs';
import { col, invText } from './moneysynth.mjs';

const LUCIA = 0, JASON = 1;
const CASH = M.STAT_CASH, BANK = M.STAT_CHECKING, BOTH = M.STAT_CASH_PLUS_CHECKING;

// one protagonist: a wallet's cash row, and a checking account with one money row when bank is given
function inventory(cash, bank = null) {
  const rows = [[100, 0, M.joaat('sp_player'), M.joaat('slotid_none'), 1]], parents = [100];
  if (bank !== null) {
    const [box, slot] = M.CHECKING_BOXES[1];                          // the 85,000 box
    rows.push([101, 0, M.joaat('bank_checking'), M.joaat('slotid_banks'), 1], [102, 1, box, M.BOX_SLOT, 1], [200, 2, M.MONEY_CAT, slot, bank]);
    parents.push(101, 102);
  }
  rows.push([201, 0, M.MONEY_CAT, M.CASH_SLOT, cash]);
  return { [M.K_MAIN]: { [M.K_GUID]: col('int64_array', rows.map((r) => r[0])), [M.K_PARENT]: col('int_array', rows.map((r) => r[1])),
    [M.K_ITEM]: col('int_array', rows.map((r) => r[2])), [M.K_SLOT]: col('int_array', rows.map((r) => r[3])),
    [M.K_QTY]: col('int64_array', rows.map((r) => r[4])), [M.K_FLAG]: rows.map(() => false) },
  [M.K_ITEMS]: col('int_array', rows.map((_, k) => (k << 4) | 1)), [M.K_PARENTS]: col('int64_array', parents) };
}
// cash: [Lucia's, Jason's]; stats: [[base, owner, value]] in the int64 group, or with rows (how many) [[row, base,
// owner, value]], the other rows empty; names: the base-name table, or null for a save without one
function save(cash, { banks = [null, null], stats = [], names = null, rows = null } = {}) {
  const invs = cash.map((c, i) => inventory(c, banks[i]));
  if (rows !== null) {
    const table = Array.from({ length: rows }, () => [0, 0, 0]);
    for (const [r, base, owner, value] of stats) table[r] = [base, owner, value];
    stats = table;
  }
  const group = { '$0x92f37a48': col('int_array', stats.map((s) => s[0])), '$0x4d20ff5b': col('int_array', stats.map(() => 0)),
    '$0x46be9d78': col('int_array', stats.map((s) => s[1])), '$0x450ce2f0': col('int64_array', stats.map((s) => s[2])) };
  const root = { '$0x97232209': group };
  if (names !== null) Object.assign(root, { [M.K_STAT_NAMES]: [...names], '$0x592f1d24': [0], '$0xe93457ea': [0, M.joaat('charlucia'), M.joaat('charjason')] });
  return synth.container([[M.SEC_INV, invText(invs)], [M.SEC_STAT, JSON.stringify({ '$0x7a47cb05': { '$0x0635cbd9': root } })]]);
}
// {'base|owner': value} of the int64 group
function money_stats(b) {
  const info = M.scan(b), out = {};
  info.statIds.forEach((sid, i) => { out[`${sid}|${info.statChars[i]}`] = info.stats[i]; });
  return out;
}
const item = (b, inv, kind) => M.scan(b).items.find((x) => x.inv === inv && x.kind === kind);
const change = (b, inv, kind, value, kw = {}) => { const x = item(b, inv, kind); return { inv, idx: x.idx, value: x.value, newValue: value, ...kw }; };
const S = (st, base, owner) => st[`${base}|${owner}`];

// Lucia and Jason with the same cash: editing one leaves the other's stats. The cash stats sit where every game-written
// save has them: Jason's at row 552, Lucia's at row 3273.
const same = () => save([5000, 5000], { rows: 4967, stats: [[10, BANK, 1, 10000], [3273, CASH, 1, 5000], [11, BOTH, 1, 15000],
  [20, BANK, 2, 20000], [552, CASH, 2, 5000], [21, BOTH, 2, 25000]] });

test('SameCash: Lucia', () => {
  const b = same(), [out] = M.patch(b, [change(b, LUCIA, 'cash', 12345)]), st = money_stats(out);
  assert.deepEqual([S(st, CASH, 1), S(st, BOTH, 1), S(st, BANK, 1)], [12345, 22345, 10000]);     // 274 = 262 + cash
  assert.deepEqual([S(st, CASH, 2), S(st, BOTH, 2), S(st, BANK, 2)], [5000, 25000, 20000]);      // Jason's as they were
  assert.deepEqual([item(out, LUCIA, 'cash').value, item(out, JASON, 'cash').value], [12345, 5000]);
  assert.deepEqual(M.scan(out).statCash, [12345, 5000]);
});

test('SameCash: Jason lowered', () => {
  const b = same(), st = money_stats(M.patch(b, [change(b, JASON, 'cash', 0)])[0]);
  assert.deepEqual([S(st, CASH, 2), S(st, BOTH, 2)], [0, 20000]);
  assert.deepEqual([S(st, CASH, 1), S(st, BOTH, 1)], [5000, 15000]);
});

test('SameCash: both in one edit', () => {
  const b = same(), st = money_stats(M.patch(b, [change(b, LUCIA, 'cash', 7000), change(b, JASON, 'cash', 9000)])[0]);
  assert.deepEqual([S(st, CASH, 1), S(st, BOTH, 1), S(st, CASH, 2), S(st, BOTH, 2)], [7000, 17000, 9000, 29000]);
});

test('StepWithTheBank: cash and bank of one protagonist in one edit', () => {
  // both move 274, each from what the other left, so it ends at 262 + cash
  const b = save([5000, 100], { banks: [10000, null], stats: [[BANK, 1, 10000], [CASH, 1, 5000], [BOTH, 1, 15000]] });
  for (const rev of [false, true]) {
    const changes = [change(b, LUCIA, 'cash', 6000), change(b, LUCIA, 'bank', 12000)];
    const st = money_stats(M.patch(b, rev ? changes.reverse() : changes)[0]);
    assert.deepEqual([S(st, BANK, 1), S(st, CASH, 1), S(st, BOTH, 1)], [12000, 6000, 18000]);
  }
});

test('StepWithTheBank: a cash stat behind the wallet moves nothing', () => {
  // A2's Lucia: 17,250 in the wallet, 7,250 in the stat (274 = 262 + 7,250): the stats stay as the game left them
  const b = save([17250, 0], { stats: [[BANK, 1, 49135], [CASH, 1, 7250], [BOTH, 1, 56385]] });
  const [out, log] = M.patch(b, [change(b, LUCIA, 'cash', 20000)]);
  assert.deepEqual(money_stats(out), money_stats(b));
  assert.equal(item(out, LUCIA, 'cash').value, 20000);
  assert.ok(!log.map((x) => x.what).includes('stat_cash'));
});

// The base-name table says where each money stat is; the usual indexes are only for a save that doesn't say.
const WHERE = { moneyownednowsavings: 10, moneyownednowbank: 11, moneyownednow: 12, moneyownednowpocket: 13 };
function names(money = true) {
  const table = Array.from({ length: 300 }, (_, i) => M.joaat(`other_stat_${i}`));   // 262, 265, 274 and 275 name other stats
  if (money) for (const [name, i] of Object.entries(WHERE)) table[i] = M.joaat(name);
  return table;
}

test('ByName: bases', () => {
  assert.deepEqual(M.money_bases(names()), { cash: 13, checking: 11, combined: 12, savings: 10 });
  assert.deepEqual(M.money_bases(null), { cash: 265, checking: 262, combined: 274, savings: 275 });
  assert.deepEqual(M.money_bases(names(false)), { cash: null, checking: null, combined: null, savings: null });
  const short = [M.joaat('moneyownednowpocket'), M.joaat('other')];  // names only the cash stat: the rest as usual
  assert.deepEqual(M.money_bases(short), { cash: 0, checking: 262, combined: 274, savings: 275 });
});

test('ByName: the named rows change and the stats at the usual indexes do not', () => {
  const b = save([5000, 5000], { names: names(), stats: [[13, 1, 5000], [12, 1, 9000], [11, 1, 4000], [13, 2, 5000], [12, 2, 5000],
    [CASH, 1, 5000], [BOTH, 1, 9000], [CASH, 2, 5000]] });            // other stats holding the same values
  assert.deepEqual(M.scan(b).statCash, [5000, 5000]);
  const st = money_stats(M.patch(b, [change(b, LUCIA, 'cash', 6000)])[0]);
  assert.deepEqual([S(st, 13, 1), S(st, 12, 1), S(st, 13, 2), S(st, 12, 2)], [6000, 10000, 5000, 5000]);
  assert.deepEqual([S(st, CASH, 1), S(st, BOTH, 1), S(st, CASH, 2)], [5000, 9000, 5000]);
});

test('ByName: a save that names other stats there has no money stats', () => {
  const b = save([5000, 0], { names: names(false), stats: [[CASH, 1, 5000], [BOTH, 1, 9000]] });
  assert.deepEqual(M.scan(b).statCash, [null, null]);
  const [out] = M.patch(b, [change(b, LUCIA, 'cash', 6000)]);
  assert.deepEqual(money_stats(out), money_stats(b));
  assert.equal(item(out, LUCIA, 'cash').value, 6000);
});

test('ByName: a short stats group reads', () => {
  // the cash stats used to be read at fixed rows 552 and 3273, which a save with fewer rows doesn't have
  assert.deepEqual(M.scan(save([5000, 300], { stats: [[CASH, 2, 300]] })).statCash, [null, 300]);
});

// SaVIt: savedit.apply's stats are lib/sg/apply.mjs's (A.apply), and the stats table is savedit_more's
test('ByName: the stats editor protects the named rows', async () => {
  const stats = [[13, 1, 5000], [12, 1, 9000], [CASH, 1, 5000]];
  const b = save([5000, 0], { names: names(), stats });
  const sec = synth.sections(b)[M.SEC_STAT];
  assert.deepEqual([...savedit_more.stats_table(sec).protected[savedit.MONEY_GROUP]].sort((x, y) => x - y), [10, 11, 12, 13]);
  const edit = (row) => { const [base, owner, value] = stats[row]; return { group: savedit.MONEY_GROUP, row, base, qual: 0, owner, value, newValue: value + 1 }; };
  for (const row of [0, 1]) await assert.rejects(A.apply(b, { stats: [edit(row)] }), (e) => e.code === 'protected_stat');
  const [out] = await A.apply(b, { stats: [edit(2)] });               // another stat at index 265 here
  assert.equal(S(money_stats(out), CASH, 1), 5001);
});
