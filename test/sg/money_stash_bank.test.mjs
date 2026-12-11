// Port of NotHGM/save-garage tests/test_stash_bank_ammo.py's EmptyBank and BedStash (GPL-3.0, with the additional terms
// in NOTICE), on synthetic saves only: an empty checking account ($0 with own boxes) read, filled, repaired and copied;
// the safehouse bed stash under property_storage read apart from Lucia's wallet, filled and lowered, its stats kept in
// step, protected in the stats editor, and copied. MissingAmmo is in ammo.test.mjs; app.py's helpers are the page's.
// savedit.apply is lib/sg/apply.mjs's apply here, and copies take SaVIt's money edits ({kind, character, to}).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../lib/sg/money.mjs';
import * as savedit from '../../lib/sg/savedit.mjs';
import * as savedit_more from '../../lib/sg/savedit_more.mjs';
import * as copyedits from '../../lib/sg/copyedits.mjs';
import * as A from '../../lib/sg/apply.mjs';
import * as synth from './synth.mjs';
import { BOXES, SLOTS, col, inventoryOf, invText } from './moneysynth.mjs';

const J = M.joaat;
const STASH_BOXES = [0x10cbefec, 0x1bc8da6f, 0x48e6d5c4, 0x6785fcb1, 0x809f0363, 0xab3d0d94, 0xf03af3b9, 0xf18f47a8, 0xf8a15633, 0xfc1a7563];
const emptyStash = (boxes = STASH_BOXES) => boxes.map((h) => [h, null]);

// bank_money: {box index: [amounts]}; stash_boxes: [[box, qty or null]]; wallet: [Lucia's cash or null, Jason's or null];
// filler: rows added under sp_player (to reach the item budget)
function money_save({ tier = 2, bank_money = {}, foreign = false, stash_boxes = [], wallet = [null, null], ledger = null, stats = null, names = null, filler = 0 } = {}) {
  const rows = [[100, 0, J('sp_player'), J('slotid_none'), 1]], parents = [100];
  let guid = 200;
  if (tier !== null) {
    rows.push([101, 0, J('bank_checking'), J('slotid_banks'), 1]);
    parents.push(101);
    const bankP = parents.length - 1, boxGuids = [];
    for (let i = 0; i < tier; i++) { rows.push([110 + i, bankP, BOXES[i], M.BOX_SLOT, 1]); boxGuids.push([i, 110 + i]); }
    if (foreign) rows.push([130, bankP, M.BIG_BOXES[0][0], M.BOX_SLOT, 1]);
    for (const [i, bg] of boxGuids) {
      const amounts = bank_money[i] || [];
      if (!amounts.length) continue;
      parents.push(bg);
      for (const q of amounts) rows.push([guid++, parents.length - 1, M.MONEY_CAT, SLOTS.get(BOXES[i]), q]);
    }
  }
  if (stash_boxes.length) {
    rows.push([140, 0, M.PROPERTY_STORAGE, J('slotid_property_storage'), 1]);
    parents.push(140);
    const psP = parents.length - 1;
    stash_boxes.forEach(([bh, qty], k) => {
      rows.push([150 + k, psP, bh, M.BOX_SLOT, 1]);
      if (qty !== null) { parents.push(150 + k); rows.push([guid++, parents.length - 1, M.MONEY_CAT, M.CASH_SLOT, qty]); }
    });
  }
  if (wallet[0] !== null) {
    rows.push([180, 0, J('currency_container_wallet'), 0xc83ae766, 1]);
    parents.push(180);
    rows.push([181, parents.length - 1, J('currency_container_wallet_001'), M.BOX_SLOT, 1]);
    parents.push(181);
    rows.push([guid++, parents.length - 1, M.MONEY_CAT, M.CASH_SLOT, wallet[0]]);
  }
  for (let k = 0; k < filler; k++) rows.push([100000 + k, 0, J('filler_item'), J('slotid_none'), 1]);
  const invs = [inventoryOf(rows, parents)];
  if (wallet[1] !== null) {
    invs.push(inventoryOf([[300, 0, J('sp_player'), J('slotid_none'), 1], [301, 0, J('currency_container_wallet'), 0xc83ae766, 1],
      [302, 1, J('currency_container_wallet_001'), M.BOX_SLOT, 1], [303, 2, M.MONEY_CAT, M.CASH_SLOT, wallet[1]]], [300, 301, 302]));
  }
  if (stats === null) {
    const btot = Object.values(bank_money).flat().reduce((s, x) => s + x, 0);
    const stot = stash_boxes.reduce((s, [, q]) => s + (q ?? 0), 0), lc = wallet[0] || 0, jc = wallet[1] || 0;
    stats = [[M.STAT_CHECKING, 1, btot], [M.STAT_CASH, 1, lc], [M.STAT_STASH, 1, stot], [M.STAT_CASH_PLUS_CHECKING, 1, btot + lc + stot],
      [M.STAT_CHECKING, 2, btot], [M.STAT_CASH, 2, jc], [M.STAT_STASH, 2, stot], [M.STAT_CASH_PLUS_CHECKING, 2, btot + jc + stot]];
  }
  const group = { '$0x92f37a48': col('int_array', stats.map((s) => s[0])), '$0x4d20ff5b': col('int_array', stats.map(() => 0)),
    '$0x46be9d78': col('int_array', stats.map((s) => s[1])), '$0x450ce2f0': col('int64_array', stats.map((s) => s[2])) };
  const root = { '$0x97232209': group };
  if (names !== null) Object.assign(root, { [M.K_STAT_NAMES]: [...names], '$0x592f1d24': [0], '$0xe93457ea': [0, J('charlucia'), J('charjason')] });
  const secs = [[M.SEC_INV, invText(invs)], [M.SEC_STAT, JSON.stringify({ '$0x7a47cb05': { '$0x0635cbd9': root } })]];
  if (ledger !== null) secs.push([M.SEC_LEDGER, JSON.stringify({ '$0x24d043f2': { '$0x6296c122': { '$0x45a134ec': { [M.LEDGER_CHECKING]: ledger, [M.LEDGER_SAVINGS]: [] } } } })]);
  return synth.container(secs);
}

const by_kind = (b, kind, inv = 0) => M.scan(b).items.filter((x) => x.kind === kind && x.inv === inv);
function money_stats(b) {
  const info = M.scan(b), out = {};
  info.statIds.forEach((sid, i) => { out[`${sid}|${info.statChars[i]}`] = info.stats[i]; });
  return out;
}
const S = (st, base, owner) => st[`${base}|${owner}`];
const inv0 = (b) => M._inventory(synth.sections(b)[M.SEC_INV], 0);

test('EmptyBank: read by tier, and left out without own boxes', () => {
  for (const [tier, name, limit] of [[1, 'standard', 15000], [2, 'silver', 100000], [3, 'gold', 500000], [4, 'black', 2000000]]) {
    const banks = by_kind(money_save({ tier }), 'bank');
    assert.equal(banks.length, 1);
    const x = banks[0];
    assert.deepEqual([x.value, x.max, x.tier, x.empty, x.experimental], [0, limit, name, true, true]);
  }
  assert.deepEqual(by_kind(money_save({ tier: 0 }), 'bank'), []);   // bank_checking with no own boxes (not unlocked yet)
});

test('EmptyBank: filling it sets the boxes, the stats and the ledger', () => {
  const led = [{ [M.K_ENTRY]: 7, [M.K_OWNER]: 0xc0000002, [M.K_DELTA]: -500, [M.K_BALANCE]: 0 }];
  const b = money_save({ tier: 4, wallet: [2500, null], ledger: led }), x = by_kind(b, 'bank')[0];
  const [out, log] = M.patch(b, [{ inv: 0, idx: x.idx, value: 0, newValue: 2000000 }]);
  const after = by_kind(out, 'bank')[0];
  assert.equal(after.value, 2000000);
  assert.ok(!('empty' in after));
  const v = inv0(out), filled = {};
  for (const box of M._account(v, 'bank')) filled[BOXES.indexOf(box.box)] = box.qty;
  assert.deepEqual(filled, { 0: 15000, 1: 85000, 2: 400000, 3: 1500000 });
  const st = money_stats(out);
  assert.deepEqual([S(st, M.STAT_CHECKING, 1), S(st, M.STAT_CASH_PLUS_CHECKING, 1)], [2000000, 2002500]);
  assert.equal(M.scan(out).ledger_last.balance, 2000000);
  assert.equal(M.scan(out).ledger_last.amount, 1999500);
  assert.ok(log.map((e) => e.what).includes('ledger'));
});

test('EmptyBank: filling it with no ledger entries and with stacks', () => {
  const b = money_save({ tier: 2, ledger: [] }), x = by_kind(b, 'bank')[0];
  const [out, log] = M.patch(b, [{ inv: 0, idx: x.idx, value: 0, newValue: 185000, stacks: true }]);
  assert.equal(by_kind(out, 'bank')[0].value, 185000);
  assert.ok(log.map((e) => e.what).includes('ledger_skipped'));
});

test('EmptyBank: the repair takes the Family Savings box out', () => {
  const b = money_save({ tier: 2, foreign: true }), x = by_kind(b, 'bank')[0];
  assert.equal(x.foreignBoxes, 1);
  const [out, log] = M.patch(b, [{ inv: 0, idx: x.idx, value: 0, newValue: 0, repair: true }]);
  assert.equal(by_kind(out, 'bank')[0].foreignBoxes, 0);
  assert.ok(log.map((e) => e.kind).includes('bank_repair'));
});

test('EmptyBank: copying between a bank with money and an empty one', async () => {
  const src = money_save({ tier: 3, bank_money: { 0: [15000], 1: [5000] } }), dst = money_save({ tier: 2 });
  const [copied, skipped] = await copyedits.translate(src, dst, { money: [{ kind: 'bank', to: 300000, label: 'Bank account' }] });
  assert.deepEqual(skipped, []);
  assert.equal(copied.money[0].to, 100000);                            // cut to the other save's Silver limit
  const [out] = await A.apply(dst, copied);
  assert.equal(by_kind(out, 'bank')[0].value, 100000);
});

test('BedStash: kept apart from the wallet, and the preferred box filled first', () => {
  const b0 = money_save({ tier: 2, bank_money: { 0: [5000] }, stash_boxes: emptyStash(), wallet: [20000, 12000] });
  const stashes = by_kind(b0, 'stash');
  assert.equal(stashes.length, 1);
  assert.equal(by_kind(b0, 'cash', 0).length, 1);                     // Lucia has only her wallet as 'cash'
  const s = stashes[0];
  assert.deepEqual([s.value, s.max, s.boxes, s.empty, s.experimental], [0, 200000, 10, true, true]);
  const [out1] = M.patch(b0, [{ inv: 0, idx: s.idx, value: 0, newValue: 20000 }]);
  const filled = {};
  for (const x of M._stash(inv0(out1))) if (x.qty) filled[x.box] = x.qty;
  assert.deepEqual(filled, { [M.STASH_PREFERRED_BOX]: 20000 });
  // the filled stash has the wallet's money slot (slotid_currency_cash_20000); the wallet stays apart
  assert.equal(by_kind(out1, 'cash', 0).length, 1);
  assert.equal(by_kind(out1, 'cash', 0)[0].value, 20000);
  assert.equal(by_kind(out1, 'stash')[0].value, 20000);
  assert.ok(!by_kind(out1, 'stash')[0].empty);
  // both stash stats were 0, so both move by 20,000
  const st = money_stats(out1);
  assert.deepEqual([S(st, M.STAT_STASH, 1), S(st, M.STAT_CASH_PLUS_CHECKING, 1)], [20000, 45000]);
  assert.deepEqual([S(st, M.STAT_STASH, 2), S(st, M.STAT_CASH_PLUS_CHECKING, 2)], [20000, 37000]);
});

test('BedStash: raise, lower, and a stash stat only one protagonist has', () => {
  // like a real PS5 save where Jason stashed $20,000 (Lucia's stash stat 0, Jason's 20,000)
  const boxes = STASH_BOXES.map((h) => [h, h === M.STASH_PREFERRED_BOX ? 20000 : null]);
  const stats = [[M.STAT_CHECKING, 1, 10000], [M.STAT_CASH, 1, 5000], [M.STAT_STASH, 1, 0], [M.STAT_CASH_PLUS_CHECKING, 1, 15000],
    [M.STAT_CHECKING, 2, 10000], [M.STAT_CASH, 2, 5000], [M.STAT_STASH, 2, 20000], [M.STAT_CASH_PLUS_CHECKING, 2, 35000]];
  const b = money_save({ tier: 2, bank_money: { 0: [10000] }, stash_boxes: boxes, wallet: [5000, 5000], stats });
  const sx = by_kind(b, 'stash')[0];
  // to $50,000: the preferred box keeps its 20,000 and two more boxes fill (20,000 + 10,000)
  const [up] = M.patch(b, [{ inv: 0, idx: sx.idx, value: 20000, newValue: 50000 }]);
  assert.equal(by_kind(up, 'stash')[0].value, 50000);
  const vUp = M._stash(inv0(up));
  assert.equal(vUp.find((x) => x.box === M.STASH_PREFERRED_BOX).qty, 20000);
  assert.deepEqual(vUp.filter((x) => x.qty).map((x) => x.qty).sort((a, z) => a - z), [10000, 20000, 20000]);
  const st = money_stats(up);
  assert.deepEqual([S(st, M.STAT_STASH, 2), S(st, M.STAT_CASH_PLUS_CHECKING, 2)], [50000, 65000]);   // only Jason's matched 20,000
  assert.deepEqual([S(st, M.STAT_STASH, 1), S(st, M.STAT_CASH_PLUS_CHECKING, 1)], [0, 15000]);
  // to $0 in place: no rows added
  const [down] = M.patch(b, [{ inv: 0, idx: sx.idx, value: 20000, newValue: 0 }]);
  assert.equal(by_kind(down, 'stash')[0].value, 0);
  assert.equal(inv0(down).item.length, inv0(b).item.length);
  const sd = money_stats(down);
  assert.deepEqual([S(sd, M.STAT_STASH, 2), S(sd, M.STAT_CASH_PLUS_CHECKING, 2)], [0, 15000]);
});

test('BedStash: the stash stat is protected when named, and stash edits copy', async () => {
  const names = Array.from({ length: 300 }, (_, i) => J(`other_${i}`));
  [names[10], names[11], names[12], names[13], names[14]] = ['moneyownednowsavings', 'moneyownednowbank', 'moneyownednow', 'moneyownednowpocket', 'moneyownednowstash'].map(J);
  assert.deepEqual(M.money_bases(names), { cash: 13, checking: 11, combined: 12, savings: 10 });
  assert.equal(M.stash_base(names), 14);
  const b = money_save({ tier: 1, bank_money: { 0: [1000] }, stash_boxes: emptyStash(), stats: [[14, 1, 0], [12, 1, 1000]], names });
  assert.ok(savedit_more.stats_table(synth.sections(b)[M.SEC_STAT]).protected[savedit.MONEY_GROUP].includes(14));
  await assert.rejects(A.apply(b, { stats: [{ group: savedit.MONEY_GROUP, row: 0, base: 14, qual: 0, owner: 1, value: 0, newValue: 5 }] }),
    (e) => e.code === 'protected_stat');
  // copied to a save with a stash, and left out where there is none
  const dstWith = money_save({ tier: 1, bank_money: { 0: [1000] }, stash_boxes: emptyStash(STASH_BOXES.slice(0, 3)) });
  const dstNone = money_save({ tier: 1, bank_money: { 0: [1000] } });
  const edits = { money: [{ kind: 'stash', to: 100000, label: 'Bed stash' }] };
  const [c1, sk1] = await copyedits.translate(b, dstWith, edits);
  assert.deepEqual(sk1, []);
  assert.equal(c1.money[0].to, 60000);                                 // cut to that save's 3 boxes ($60,000)
  const [c2, sk2] = await copyedits.translate(b, dstNone, edits);
  assert.deepEqual(c2.money, []);
  assert.equal(sk2[0].why, 'not_in_save');
});

test('BedStash: stash, bank repair and cash in one edit', () => {
  const b = money_save({ tier: 2, bank_money: { 0: [5000] }, foreign: true, stash_boxes: emptyStash(), wallet: [3000, null] });
  const [bx, sx, cx] = [by_kind(b, 'bank')[0], by_kind(b, 'stash')[0], by_kind(b, 'cash', 0)[0]];
  const [out] = M.patch(b, [{ inv: 0, idx: bx.idx, value: 5000, newValue: 10000, repair: true },
    { inv: 0, idx: sx.idx, value: 0, newValue: 25000 }, { inv: 0, idx: cx.idx, value: 3000, newValue: 7000 }]);
  assert.deepEqual([by_kind(out, 'bank')[0].value, by_kind(out, 'stash')[0].value, by_kind(out, 'cash', 0)[0].value], [10000, 25000, 7000]);
  assert.equal(by_kind(out, 'bank')[0].foreignBoxes, 0);
});

// SaVIt: ITEM_MAX is a constant of the module here, so the inventory is filled to the item budget instead
test('BedStash: refused at the item limit', () => {
  const base = money_save({ tier: 2, stash_boxes: emptyStash() });
  const b = money_save({ tier: 2, stash_boxes: emptyStash(), filler: M.ITEM_MAX + M.ITEM_HEADROOM - inv0(base).items_n });
  assert.equal(inv0(b).items_n, M.ITEM_MAX + M.ITEM_HEADROOM);
  for (const kind of ['bank', 'stash']) {
    assert.throws(() => M.patch(b, [{ inv: 0, idx: by_kind(b, kind)[0].idx, value: 0, newValue: 1000 }]),
      (e) => e instanceof M.SaveError && e.code === 'item_limit', kind);
  }
});

// SaVIt: the Money area's read and apply (lib/sg/apply.mjs) carry Save Garage's bank fields and flags
test('SaVIt: the read gives the fields the Money area uses, and apply takes stacks and repair', async () => {
  const b = money_save({ tier: 2, bank_money: { 0: [5000] }, foreign: true });
  const r = await A.read(b, ['money']), bank = r.money.items.find((x) => x.kind === 'bank');
  assert.deepEqual([bank.tier, bank.max, bank.foreignBoxes, bank.stuck, bank.spendable], ['silver', 100000, 1, 0, 5000]);
  assert.ok(bank.maxStacks > bank.max && bank.extraLimit > 0);
  // the repair alone (the amount as it is) still goes in, and the Family Savings box goes
  const [fixed, log] = await A.apply(b, { money: [{ kind: 'bank', to: 5000, repair: true }] });
  assert.equal(by_kind(fixed, 'bank')[0].foreignBoxes, 0);
  assert.ok(log.some((x) => /BuckMe limit/.test(x.label)));
  // past the plain maximum only with stacks
  await assert.rejects(A.apply(b, { money: [{ kind: 'bank', to: 185000 }] }));
  const [more] = await A.apply(b, { money: [{ kind: 'bank', to: 185000, stacks: true }] });
  assert.equal(by_kind(more, 'bank')[0].value, 185000);
});
