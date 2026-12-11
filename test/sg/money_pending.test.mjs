// Port of NotHGM/save-garage tests/test_money_pending.py: BuckMe pending (0x72151ac3 under slotid_banks, currency_cash
// at slotid_currency) and its queue ($0x92a8e532) in ScriptBankLedger. Experimental; tested on a PS5 by NexusRisen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../lib/sg/money.mjs';
import * as copyedits from '../../lib/sg/copyedits.mjs';
import * as synth from './synth.mjs';
import { make_save, item_of, ledger_pending, pendingEntry, inventoryOf, invText, statText, ledgerText, col } from './moneysynth.mjs';

const ACTIVE = () => pendingEntry(260, 0xc0000003, '0x72835a4a', '0x07ff023d', 79200, -1, 'b8080dcc-8027-11dd-a594-719b49cfc845');
const statsOf = (b) => M.scan(b).stats;

test('PendingMoney: scan empty and tier chunk limits', () => {
  for (const [tier, , chunk] of [[1, 15000, 7500], [2, 100000, 50000], [3, 500000, 250000], [4, 2000000, 1000000]]) {
    const b = make_save({ tier, bank_vals: { 0: 1000 } }), p = item_of(b, 'pending');
    assert.equal(p.value, 0);
    assert.ok(p.empty); assert.ok(p.experimental);
    assert.equal(p.chunkSize, chunk);
    assert.equal(p.max, chunk * M.PENDING_MAX_ENTRIES);
    assert.equal(p.entries, 0);
    assert.ok(!M.scan(b).items.some((x) => x.kind === 'other'));       // never leaks into 'other'
  }
});

test('PendingMoney: fill from empty uses a single inventory row and chunks the ledger', () => {
  const b = make_save({ tier: 4, bank_vals: { 0: 15000, 1: 85000, 2: 400000, 3: 1500000 } }), p = item_of(b, 'pending');
  const before = M._inventory(synth.sections(b)[M.SEC_INV], 0).items_n;
  const [out, log] = M.patch(b, [{ inv: p.inv, idx: p.idx, value: 0, newValue: 3500000 }]);
  assert.equal(M._inventory(synth.sections(out)[M.SEC_INV], 0).items_n, before + 1);   // exactly one row added
  const p2 = item_of(out, 'pending');
  assert.equal(p2.value, 3500000);
  assert.ok(!p2.empty);
  assert.equal(p2.entries, 4);                                         // 3 x $1,000,000 + $500,000
  const entries = ledger_pending(out);
  assert.deepEqual(entries.map((e) => e[M.K_DELTA]), [1000000, 1000000, 1000000, 500000]);
  assert.ok(entries.every((e) => e[M.K_BALANCE] === -1));
  assert.deepEqual(entries.map((e) => e[M.K_ENTRY]), [311, 312, 313, 314]);
  assert.equal(new Set(entries.map((e) => e[M.K_PENDING_UUID].$data)).size, 4);
  const st = statsOf(out);
  assert.deepEqual([st[10], st[11]], [5500000, 5500000]);              // 262 and 274 from 2,000,000 to 5,500,000
  assert.ok(log.some((e) => e.what === 'pending_ledger' && e.entries === 4));
  const [out2] = M.patch(b, [{ inv: p.inv, idx: p.idx, value: 0, newValue: 3500000 }]);
  assert.ok(out.equals(out2));                                         // the same edit twice: the same bytes
});

test('PendingMoney: keeps an active entry the game wrote when raising', () => {
  const existing = [ACTIVE()];
  const b = make_save({ tier: 2, bank_vals: { 0: 5983, 1: 42626 }, pending_qty: 79200, pending_entries: existing });
  const p = item_of(b, 'pending');
  assert.deepEqual([p.value, p.entries], [79200, 1]);
  const [out] = M.patch(b, [{ inv: p.inv, idx: p.idx, value: 79200, newValue: 200000 }]);
  const entries = ledger_pending(out);
  assert.deepEqual(entries[0], existing[0]);                           // the game's entry kept as it was
  assert.equal(entries.reduce((s, e) => s + e[M.K_DELTA], 0), 200000);
  assert.deepEqual(entries.map((e) => e[M.K_DELTA]), [79200, 50000, 50000, 20800]);
  const st = statsOf(out);
  assert.deepEqual([st[10], st[11]], [48609 + 200000, 48609 + 200000]);
});

test('PendingMoney: keeps a completed entry when raising', () => {
  const completed = pendingEntry(250, 0xc0000002, '0x11111111', '0x22222222', 5000, 90000, 'aaaaaaaa-0000-0000-0000-000000000001');
  const active = ACTIVE();
  const b = make_save({ tier: 2, bank_vals: { 0: 5983, 1: 42626 }, pending_qty: 79200, pending_entries: [completed, active] });
  const p = item_of(b, 'pending');
  assert.deepEqual([p.value, p.entries], [79200, 1]);                  // only the active entry is pending
  const [out] = M.patch(b, [{ inv: p.inv, idx: p.idx, value: 79200, newValue: 200000 }]);
  const entries = ledger_pending(out);
  assert.equal(entries.filter((e) => JSON.stringify(e) === JSON.stringify(completed)).length, 1);   // the cleared deposit kept
  assert.equal(entries.filter((e) => JSON.stringify(e) === JSON.stringify(active)).length, 1);      // the active one kept
  const actives = entries.filter((e) => e[M.K_BALANCE] === -1 && (e[M.K_DELTA] ?? 0) > 0);
  assert.equal(actives.reduce((s, e) => s + e[M.K_DELTA], 0), 200000);
  const [out2] = M.patch(b, [{ inv: p.inv, idx: p.idx, value: 79200, newValue: 200000 }]);
  assert.ok(out.equals(out2));
});

test('PendingMoney: clear to zero writes the zero placeholder', () => {
  const b = make_save({ tier: 2, bank_vals: { 0: 5983, 1: 42626 }, pending_qty: 79200, pending_entries: [ACTIVE()] });
  const p = item_of(b, 'pending');
  const [out] = M.patch(b, [{ inv: p.inv, idx: p.idx, value: 79200, newValue: 0 }]);
  assert.equal(item_of(out, 'pending').value, 0);
  assert.equal(item_of(out, 'pending').entries, 0);
  assert.deepEqual(ledger_pending(out), [JSON.parse(M.PENDING_ZERO_ENTRY)]);
  const st = statsOf(out);
  assert.deepEqual([st[10], st[11]], [48609, 48609]);
});

test('PendingMoney: bank and pending stats stay in step in either order', () => {
  const b = make_save({ tier: 2, bank_vals: { 0: 5983, 1: 42626 }, pending_qty: 79200 });
  const bank = item_of(b, 'bank'), pend = item_of(b, 'pending');
  const [outBank] = M.patch(b, [{ inv: bank.inv, idx: bank.idx, value: 48609, newValue: 100000 }]);
  assert.equal(statsOf(outBank)[10], 179200);                          // 262 stays checking + pending
  assert.equal(statsOf(outBank)[11], 179200);
  const cBank = { inv: bank.inv, idx: bank.idx, value: 48609, newValue: 100000 }, cPend = { inv: pend.inv, idx: pend.idx, value: 79200, newValue: 500000 };
  for (const changes of [[cBank, cPend], [cPend, cBank]]) {
    const [out] = M.patch(b, changes);
    assert.equal(item_of(out, 'bank').value, 100000);
    assert.equal(item_of(out, 'pending').value, 500000);
    assert.equal(statsOf(out)[10], 600000);
    assert.equal(statsOf(out)[11], 600000);
  }
});

// SaVIt: copyedits takes SaVIt's money edits ({kind, character, to}), so the copy names pending by kind
test('PendingMoney: copyedits matches and clamps pending', () => {
  const src = make_save({ tier: 4, bank_vals: { 0: 15000, 1: 85000, 2: 400000, 3: 1500000 } });
  const dst = make_save({ tier: 1, bank_vals: { 0: 5000 } });
  const skipped = [];
  const copied = copyedits._money(src, dst, [{ kind: 'pending', to: 10000000, label: 'BuckMe pending' }], skipped);
  assert.deepEqual(skipped, []);
  assert.equal(copied.length, 1);
  assert.equal(copied[0].to, 750000);                                  // Standard tier's most: 100 x $7,500
});

test('PendingMoney: completed entries never pass the most entries and survive lowering and clearing', () => {
  const completed = Array.from({ length: 10 }, (_, i) => pendingEntry(200 + i, 0xc0000002, '0x11111111', '0x22222222', 5000, 90000,
    `aaaaaaaa-0000-0000-0000-${String(i).padStart(12, '0')}`));
  const b = make_save({ tier: 2, bank_vals: { 0: 5983, 1: 42626 }, pending_qty: 79200, pending_entries: [...completed, ACTIVE()] });
  const p = item_of(b, 'pending');
  // to the most ($5M = 100 x $50k): never more than PENDING_MAX_ENTRIES
  const [outMax] = M.patch(b, [{ inv: p.inv, idx: p.idx, value: 79200, newValue: p.max }]);
  const entMax = ledger_pending(outMax);
  assert.equal(entMax.length, M.PENDING_MAX_ENTRIES);
  assert.ok(entMax.every((e) => e[M.K_DELTA] <= p.chunkSize));
  assert.equal(entMax.filter((e) => e[M.K_BALANCE] === -1).reduce((s, e) => s + e[M.K_DELTA], 0), p.max);
  const [outMax2] = M.patch(b, [{ inv: p.inv, idx: p.idx, value: 79200, newValue: p.max }]);
  assert.ok(outMax.equals(outMax2));
  // $4.75M: 95 chunks; 11 + 94 = 105 > 100 on append, so the newest 5 completed + 95 active
  const [out95] = M.patch(b, [{ inv: p.inv, idx: p.idx, value: 79200, newValue: 4750000 }]);
  const ent95 = ledger_pending(out95);
  assert.equal(ent95.length, M.PENDING_MAX_ENTRIES);
  assert.deepEqual(ent95.slice(0, 5), completed.slice(-5));
  const act95 = ent95.filter((e) => e[M.K_BALANCE] === -1);
  assert.equal(act95.length, 95);
  assert.equal(act95.reduce((s, e) => s + e[M.K_DELTA], 0), 4750000);
  // lowering keeps all 10 completed entries with the new active chunk
  const [outLow] = M.patch(b, [{ inv: p.inv, idx: p.idx, value: 79200, newValue: 50000 }]);
  const entLow = ledger_pending(outLow);
  assert.deepEqual(entLow.slice(0, 10), completed);
  assert.deepEqual(entLow.slice(10).map((e) => e[M.K_DELTA]), [50000]);
  // clearing keeps the completed entries (no active ones left)
  const [outZero] = M.patch(b, [{ inv: p.inv, idx: p.idx, value: 79200, newValue: 0 }]);
  assert.deepEqual(ledger_pending(outZero), completed);
  assert.deepEqual([item_of(outZero, 'pending').value, item_of(outZero, 'pending').entries], [0, 0]);
});

test('PendingMoney: stuck Family Savings box with pending keeps the stats exact in either order', () => {
  const makeStuck = (pendingQty) => {
    const rows = [
      [100, 0, M.joaat('sp_player'), M.joaat('slotid_none'), 1], [101, 0, M.joaat('bank_checking'), M.BANKS_SLOT, 1],
      [102, 1, M.CHECKING_BOXES[0][0], M.BOX_SLOT, 1], [103, 1, M.CHECKING_BOXES[1][0], M.BOX_SLOT, 1],
      [104, 1, M.BIG_BOXES[0][0], M.BOX_SLOT, 1],                       // a stuck Family Savings box under checking
      [200, 2, M.MONEY_CAT, M.CHECKING_BOXES[0][1], 15000], [201, 3, M.MONEY_CAT, M.CHECKING_BOXES[1][1], 85000],
      [202, 4, M.MONEY_CAT, M.BIG_BOXES[0][1], 200000],
      [150, 0, M.PENDING_ACCOUNT, M.BANKS_SLOT, 1], [203, 5, M.MONEY_CAT, M.PENDING_SLOT, pendingQty],
      [204, 0, M.MONEY_CAT, M.CASH_SLOT, 5000],
    ];
    // the game writes 262 = spendable (100k) + pending, and 274 = 262 + cash (5k)
    const stats = [[M.STAT_CHECKING, 1, 100000 + pendingQty], [M.STAT_CASH, 1, 5000], [M.STAT_CASH_PLUS_CHECKING, 1, 105000 + pendingQty]];
    const st = { '$0x92f37a48': col('int_array', stats.map((x) => x[0])), '$0x4d20ff5b': col('int_array', [0, 0, 0]),
      '$0x46be9d78': col('int_array', stats.map((x) => x[1])), '$0x450ce2f0': col('int64_array', stats.map((x) => x[2])) };
    return synth.container([[M.SEC_INV, invText([inventoryOf(rows, [100, 101, 102, 103, 104, 150])])], [M.SEC_STAT, statText(st)],
      [M.SEC_LEDGER, ledgerText({ [M.LEDGER_PENDING]: [JSON.parse(M.PENDING_ZERO_ENTRY)], [M.LEDGER_CHECKING]: [], [M.LEDGER_SAVINGS]: [] })]]);
  };
  const b = makeStuck(50000), bk = item_of(b, 'bank'), pn = item_of(b, 'pending');
  const cb = { inv: 0, idx: bk.idx, value: bk.value, newValue: 100000 }, cp = { inv: 0, idx: pn.idx, value: pn.value, newValue: 500000 };
  for (const order of [[cb, cp], [cp, cb]]) {
    const st = statsOf(M.patch(b, order)[0]);
    assert.deepEqual([st[0], st[2]], [600000, 605000]);
  }
  // the bank alone, when spend + pending (100k + 200k) is old (300k): spend is the basis
  const b2 = makeStuck(200000), bk2 = item_of(b2, 'bank');
  const st2 = statsOf(M.patch(b2, [{ inv: 0, idx: bk2.idx, value: bk2.value, newValue: 80000 }])[0]);
  assert.deepEqual([st2[0], st2[2]], [280000, 285000]);
});

test('PendingMoney: lowering pending leaves a stat that never counted it', () => {
  let b = make_save({ tier: 2, bank_vals: { 0: 15000, 1: 85000 }, pending_qty: 50000 });
  const secs = synth.sections(b);
  b = synth.container([[M.SEC_INV, secs[M.SEC_INV]], [M.SEC_STAT, secs[M.SEC_STAT].replaceAll('150000', '100000')], [M.SEC_LEDGER, secs[M.SEC_LEDGER]]]);
  const p = item_of(b, 'pending');
  const [out, log] = M.patch(b, [{ inv: 0, idx: p.idx, value: 50000, newValue: 0 }]);
  assert.equal(item_of(out, 'pending').value, 0);
  assert.deepEqual([statsOf(out)[10], statsOf(out)[11]], [100000, 100000]);
  assert.ok(!log.map((e) => e.what).includes('stat_pending'));
});

test('PendingMoney: over the cap clamps to chunks that clear', () => {
  const b = make_save({ tier: 2, bank_vals: { 0: 15000, 1: 85000 }, pending_qty: 20000000 }), p = item_of(b, 'pending');
  assert.deepEqual([p.value, p.max, p.chunkSize], [20000000, 5000000, 50000]);
  const [out] = M.patch(b, [{ inv: 0, idx: p.idx, value: 20000000, newValue: 15000000 }]);
  assert.equal(item_of(out, 'pending').value, 5000000);
  const entries = ledger_pending(out);
  assert.equal(entries.length, M.PENDING_MAX_ENTRIES);
  assert.ok(entries.every((e) => e[M.K_DELTA] <= p.chunkSize));
});

test('PendingMoney: no pending ledger leaves pending out, and a bad checking entry is kept apart', () => {
  const bNoLed = make_save({ tier: 2, bank_vals: { 0: 5983, 1: 42626 }, pending_qty: 79200, with_ledger: false });
  assert.ok(!M.scan(bNoLed).items.some((x) => x.kind === 'pending' || x.kind === 'other'));
  const bk = item_of(bNoLed, 'bank');
  const [outBk] = M.patch(bNoLed, [{ inv: 0, idx: bk.idx, value: 48609, newValue: 100000 }]);
  assert.equal(statsOf(outBk)[10], 179200);                            // the bank still counts pending in 262
  // a damaged checking entry doesn't stop the pending queue from being read and written
  const b = make_save({ tier: 2, bank_vals: { 0: 5983, 1: 42626 } }), secs = synth.sections(b);
  const doc = JSON.parse(secs[M.SEC_LEDGER]);
  doc['$0x24d043f2']['$0x6296c122']['$0x45a134ec'][M.LEDGER_CHECKING] = [{}];
  const bBad = synth.container([[M.SEC_INV, secs[M.SEC_INV]], [M.SEC_STAT, secs[M.SEC_STAT]], [M.SEC_LEDGER, JSON.stringify(doc)]]);
  const p = item_of(bBad, 'pending');
  const [out, log] = M.patch(bBad, [{ inv: 0, idx: p.idx, value: 0, newValue: 100000 }]);
  assert.equal(item_of(out, 'pending').value, 100000);
  assert.ok(log.some((e) => e.what === 'pending_ledger' && e.entries === 2));
});
