// Port of NotHGM/save-garage tests/test_money_pending_big.py: BuckMe pending past 100 chunks of half the BuckMe limit
// (1.52.0, experimental, not tested on a PS5). With stacks a pending change may queue up to BANK_CEILING in larger
// chunks, still at most PENDING_MAX_ENTRIES of them; without it nothing changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../lib/sg/money.mjs';
import * as copyedits from '../../lib/sg/copyedits.mjs';
import { make_save, item_of, ledger_pending } from './moneysynth.mjs';

const ch = (p, nw, kw = {}) => ({ inv: p.inv, idx: p.idx, value: p.value, newValue: nw, ...kw });

test('BigPendingQueue: scan offers the ceiling as maxStacks', () => {
  const p = item_of(make_save({ tier: 2, bank_vals: { 0: 15000, 1: 85000 } }), 'pending');
  assert.equal(p.max, 50000 * M.PENDING_MAX_ENTRIES);
  assert.equal(p.maxStacks, M.BANK_CEILING);
});

test('BigPendingQueue: nothing changes without the option', () => {
  const b = make_save({ tier: 2, bank_vals: { 0: 15000, 1: 85000 } }), p = item_of(b, 'pending');
  const [plain] = M.patch(b, [ch(p, 50000000)]), [off] = M.patch(b, [ch(p, 50000000, { stacks: false })]);
  assert.ok(plain.equals(off));
  assert.equal(item_of(plain, 'pending').value, p.max);              // cut to 100 x half the limit
  assert.ok(ledger_pending(plain).every((e) => e[M.K_DELTA] <= p.chunkSize));
});

test('BigPendingQueue: the option lifts the cap with larger chunks', () => {
  const b = make_save({ tier: 2, bank_vals: { 0: 15000, 1: 85000 } }), p = item_of(b, 'pending');
  const [out, log] = M.patch(b, [ch(p, 50000000, { stacks: true })]);
  const entries = ledger_pending(out);
  assert.equal(entries.length, M.PENDING_MAX_ENTRIES);
  assert.equal(entries.reduce((s, e) => s + e[M.K_DELTA], 0), 50000000);
  assert.ok(entries.every((e) => e[M.K_DELTA] === 500000 && e[M.K_BALANCE] === -1));
  const again = item_of(out, 'pending');                               // the written save reads back
  assert.deepEqual([again.value, again.entries], [50000000, M.PENDING_MAX_ENTRIES]);
  assert.deepEqual(M.scan(out).stats.slice(10, 12), [50100000, 50100000]);
  assert.ok(log.some((e) => e.what === 'pending_ledger' && e.entries === 100));
});

test('BigPendingQueue: keeps to the bank ceiling', () => {
  const b = make_save({ tier: 4, bank_vals: { 0: 15000, 1: 85000, 2: 400000, 3: 1500000 } }), p = item_of(b, 'pending');
  const [out] = M.patch(b, [ch(p, 2000000000, { stacks: true })]);
  assert.equal(item_of(out, 'pending').value, M.BANK_CEILING);
  const entries = ledger_pending(out);
  assert.ok(entries.length <= M.PENDING_MAX_ENTRIES);
  assert.equal(entries.reduce((s, e) => s + e[M.K_DELTA], 0), M.BANK_CEILING);
});

test('BigPendingQueue: lowering a big queue without the option goes back to the cap', () => {
  const b = make_save({ tier: 2, bank_vals: { 0: 15000, 1: 85000 } }), p = item_of(b, 'pending');
  const [big] = M.patch(b, [ch(p, 50000000, { stacks: true })]), q = item_of(big, 'pending');
  const [out] = M.patch(big, [ch(q, 40000000)]);
  assert.equal(item_of(out, 'pending').value, q.max);
  assert.ok(ledger_pending(out).filter((e) => e[M.K_BALANCE] === -1).every((e) => e[M.K_DELTA] <= q.chunkSize));
});

// Savit: copyedits takes Savit's money edits ({kind, character, to, stacks?})
test('BigPendingQueue: copying to other saves keeps the option', () => {
  const src = make_save({ tier: 2, bank_vals: { 0: 15000, 1: 85000 } }), dst = make_save({ tier: 2, bank_vals: { 0: 1000, 1: 2000 } });
  const out = copyedits._money(src, dst, [{ kind: 'pending', to: 50000000, stacks: true }], []);
  assert.equal(out.length, 1);
  assert.ok(out[0].stacks);
  assert.equal(out[0].to, 50000000);
});
