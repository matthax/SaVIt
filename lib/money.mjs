// Money in a story save, for SaVIt's callers (lib/model.mjs, lib/sg/apply.mjs, lib/sg/copyedits.mjs): a layer over
// lib/sg/money.mjs, the port of NotHGM/save-garage engine/money.py (GPL-3.0, with the additional terms in NOTICE), which
// also has SaVIt's PC additions (the emptied wallet, the stash boxes the stash stat leaves out). Both work on the
// section texts. Unlike Save Garage's patch, which writes an amount past the limit as the limit, this refuses it: an
// edit does what the review said or nothing.
import * as S from './sg/money.mjs';
import { SaveError } from './errors.mjs';

export const { MONEY_CAT, CASH_SLOT, CASH_MAX, ITEM_MAX, ITEM_HEADROOM, SEC_INV, SEC_STAT, SEC_LEDGER } = S;

const texts = (text) => ({ inv: text(SEC_INV), stat: text(SEC_STAT), ledger: text(SEC_LEDGER) });
// What money a save holds and what can be edited, from text(id) -> the latin1 text of that section, or null:
// items [{inv, idx, kind, character, value, max, empty?, experimental?, ...}] as lib/sg/money.mjs scans them, and
// pending: {inventory: what BuckMe pending holds}, and the money stats as stats {ids, owners, vals, bases, stashBase}.
export function scan(text) {
  const info = S.scan_texts(texts(text));
  return { ...info, pending: { ...info.pending_qty },
    stats: { ids: info.statIds, owners: info.statChars, vals: info.stats, bases: info.statBases, stashBase: info.statStashBase } };
}

const NAMES = { stash: 'Safehouse stash', bank: 'Checking account', savings: 'Family Savings', pending: 'BuckMe pending' };
const SHORT = { stash: 'Stash', bank: 'Checking', savings: 'Savings', pending: 'Pending' };
const whose = (who, inv) => (who ? `${who[0].toUpperCase()}${who.slice(1)}` : `Inventory ${inv}`);
// changes: [{inv, kind, value (what it holds now), to, stacks?, repair?}] -> log [{what, name, kind, inv, from, to}].
// texts: {inv, stat, ledger} latin1 section texts, updated in place. stacks: the bank past its own boxes (or BuckMe
// pending in larger chunks), experimental. repair: the bank's Family Savings boxes taken out (the BuckMe limit fix).
export function patch(tx, changes) {
  const info = S.scan_texts(tx), list = [];
  for (const ch of changes) {
    const it = info.items.find((x) => x.inv === ch.inv && x.kind === ch.kind);
    if (!it || it.kind === 'other') throw new SaveError(`no ${ch.kind} money here`);
    if (it.value !== ch.value) throw new SaveError(`the ${ch.kind} holds ${it.value} now, not ${ch.value}`);
    const lim = ch.stacks ? it.maxStacks ?? it.max : it.max;
    if (!Number.isInteger(ch.to) || ch.to < 0 || ch.to > lim) throw new SaveError(`${ch.kind} must be 0..${lim} here`);
    if (ch.repair && it.kind !== 'bank') throw new SaveError('only the bank has a BuckMe limit to fix');
    list.push({ inv: it.inv, idx: it.idx, value: it.value, newValue: ch.to, ...(ch.stacks ? { stacks: true } : {}), ...(ch.repair ? { repair: true } : {}) });
  }
  let raw;
  try { raw = S.patch_texts(tx, list); } catch (e) {
    if (e.code === 'item_limit') throw new SaveError(`too many items: ${e.detail}`);
    throw e;
  }
  const log = [];
  for (const x of raw) {
    if (x.what !== 'inventory') continue;
    const it = info.items.find((y) => y.inv === x.inv && (y.kind === x.kind || (x.kind === 'bank_repair' && y.kind === 'bank')));
    if (x.kind === 'bank_repair') {
      log.push({ what: `BuckMe limit fixed (${x.boxes} Family Savings ${x.boxes === 1 ? 'box' : 'boxes'} out of the bank)`, name: 'BuckMe limit', kind: 'bank', inv: x.inv, from: x.from, to: x.to, repair: true });
      continue;
    }
    const label = x.kind === 'cash' ? `${whose(it?.character, x.inv)} wallet` : SHORT[x.kind];
    const name = x.kind === 'cash' ? `${whose(it?.character, x.inv)}'s wallet` : NAMES[x.kind];
    log.push({ what: `${label} ${x.from} -> ${x.to}`, name, kind: x.kind, inv: x.inv, from: x.from, to: x.to });
  }
  // the edit must say what was asked
  const after = S.scan_texts(tx);
  for (const ch of changes) {
    const x = after.items.find((y) => y.inv === ch.inv && y.kind === ch.kind);
    if (!x || x.value !== ch.to) throw new SaveError(`the ${ch.kind} edit did not land (${x ? x.value : 'gone'} instead of ${ch.to})`);
  }
  return log;
}
