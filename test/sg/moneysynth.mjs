// Synthetic money saves for the money tests: port of make_save, item_of and ledger_pending in NotHGM/save-garage
// tests/test_money_pending.py, which the other money tests import. Nothing here comes from a real save.
import * as M from '../../lib/sg/money.mjs';
import * as synth from './synth.mjs';

export const BOXES = M.CHECKING_BOXES.map(([box]) => box);
export const SLOTS = new Map(M.CHECKING_BOXES.map(([box, slot]) => [box, slot]));
export const STAT_ROWS = 3300;
// typed column with $data even when empty (as these tests build them)
export const col = (kind, vals) => ({ $content: kind, $data: vals });
export const dumps = (x) => JSON.stringify(x);

export function inventoryOf(rows, parents) {
  return {
    '$0x6e2ab3b8': -1073741822,
    [M.K_MAIN]: {
      [M.K_GUID]: col('int64_array', rows.map((r) => r[0])), [M.K_PARENT]: col('int_array', rows.map((r) => r[1])),
      [M.K_ITEM]: col('int_array', rows.map((r) => r[2])), [M.K_SLOT]: col('int_array', rows.map((r) => r[3])),
      [M.K_QTY]: col('int64_array', rows.map((r) => r[4])), [M.K_FLAG]: rows.map(() => false),
    },
    [M.K_ITEMS]: col('int_array', rows.map((_, k) => (k << 4) | 1)),
    [M.K_PARENTS]: col('int64_array', parents),
  };
}
export const invText = (invs) => dumps({ '$0x7a47cb05': { '$0xd3f59a5e': { '$0x789bdd41': invs } } });
export const statText = (st) => dumps({ '$0x7a47cb05': { '$0x0635cbd9': { '$0x97232209': st } } });
export const ledgerText = (book) => dumps({ '$0x24d043f2': { '$0x6296c122': { '$0x45a134ec': book } } });

// A synthetic save with checking boxes (tier 1..4) and the 0x72151ac3 pending account
export function make_save({ tier = 2, bank_vals = null, pending_qty = null, pending_entries = null, with_ledger = true } = {}) {
  bank_vals = bank_vals ?? { 0: 5983, 1: 42626 };
  const rows = [[100, 0, M.joaat('sp_player'), M.joaat('slotid_none'), 1], [101, 0, M.joaat('bank_checking'), M.BANKS_SLOT, 1]];
  const parents = [100, 101];
  let guid = 200;
  for (let i = 0; i < tier; i++) rows.push([102 + i, 1, BOXES[i], M.BOX_SLOT, 1]);
  let checkingTotal = 0;
  for (let i = 0; i < tier; i++) {
    if (i in bank_vals) {
      parents.push(102 + i);
      rows.push([guid, parents.length - 1, M.MONEY_CAT, SLOTS.get(BOXES[i]), bank_vals[i]]);
      checkingTotal += bank_vals[i];
      guid++;
    }
  }
  const pendRoot = 150;
  rows.push([pendRoot, 0, M.PENDING_ACCOUNT, M.BANKS_SLOT, 1]);
  let pendTotal = 0;
  if (pending_qty !== null) {
    parents.push(pendRoot);
    rows.push([guid, parents.length - 1, M.MONEY_CAT, M.PENDING_SLOT, pending_qty]);
    pendTotal = pending_qty; guid++;
  }
  const base = Array(STAT_ROWS).fill(0), owner = Array(STAT_ROWS).fill(0), vals = Array(STAT_ROWS).fill(0);
  // as real saves have them, moneyownednowbank (262) and moneyownednow (274) count pending with checking
  [base[10], owner[10], vals[10]] = [M.STAT_CHECKING, 1, checkingTotal + pendTotal];
  [base[11], owner[11], vals[11]] = [M.STAT_CASH_PLUS_CHECKING, 1, checkingTotal + pendTotal];
  const st = { '$0x92f37a48': col('int_array', base), '$0x4d20ff5b': col('int_array', Array(STAT_ROWS).fill(0)),
    '$0x46be9d78': col('int_array', owner), '$0x450ce2f0': col('int64_array', vals) };
  const secs = [[M.SEC_INV, invText([inventoryOf(rows, parents)])], [M.SEC_STAT, statText(st)]];
  if (with_ledger) {
    const pendList = pending_entries === null ? [JSON.parse(M.PENDING_ZERO_ENTRY)] : pending_entries;
    const chk = { [M.K_ENTRY]: 310, [M.K_OWNER]: 0xc0000002, '$0xf0e40798': { $data: '0x00000000' }, '$0x37f7ebed': { $data: '0x00000000' },
      '$0xd876c338': { $data: '0x00000000' }, '$0xcfcdc72c': 0, '$0x706a1287': 0, [M.K_DELTA]: -156, [M.K_BALANCE]: checkingTotal };
    secs.push([M.SEC_LEDGER, ledgerText({ [M.LEDGER_PENDING]: pendList, [M.LEDGER_CHECKING]: [chk], [M.LEDGER_SAVINGS]: [] })]);
  }
  return synth.container(secs);
}
export const item_of = (b, kind) => M.scan(b).items.find((x) => x.kind === kind);
export const ledger_pending = (b) => JSON.parse(synth.sections(b)[M.SEC_LEDGER])['$0x24d043f2']['$0x6296c122']['$0x45a134ec'][M.LEDGER_PENDING];
// an entry of the pending queue
export const pendingEntry = (entry, owner, f0, f3, delta, balance, uuid) => ({ [M.K_ENTRY]: entry, [M.K_OWNER]: owner,
  '$0xf0e40798': { $data: f0 }, '$0x37f7ebed': { $data: f3 }, '$0xd876c338': { $data: '0x00000000' }, '$0xcfcdc72c': 0, '$0x706a1287': 0,
  [M.K_DELTA]: delta, [M.K_BALANCE]: balance, [M.K_PENDING_UUID]: { $data: uuid } });
