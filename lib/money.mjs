// Money in a story save: wallet cash, the safehouse stash, checking (BuckMe) and Family Savings, and the stats and bank
// ledgers that mirror them. Ported from NotHGM/save-garage engine/money.py (GPL-3.0): the same accounts, boxes, limits,
// mirrors and refusals. Where PC saves differ, the note says "PC".
//
// Inventories[n] have a main list of six parallel arrays (Guids, ParentGuidIndices, ItemIds, SlotIds, Quantities,
// EquippedFlags); ParentGuidIndices index ParentGuids, which hold the parent row's Guid; every row is also registered in
// Items as (row << 4) | 1. Money is currency_cash with the amount as its quantity, in a money box under an account.
// All edits are made in the section text, never by re-serialising it: the game is format-sensitive.
import { hashName } from './codec.mjs';
import { SaveError } from './errors.mjs';
import * as J from './jsav.mjs';

const H = (name) => hashName(name) >>> 0;
export const MONEY_CAT = H('currency_cash');
const BANKS_SLOT = H('slotid_banks'), BOX_SLOT = H('slotid_currency_cash_container');
export const CASH_SLOT = H('slotid_currency_cash_20000');
export const CASH_MAX = 20000;
const PROPERTY_STORAGE = H('property_storage');
const STASH_PREFERRED_BOX = 0xf03af3b9;    // the stash box game-written saves fill first
// PC: the wallet is a box (0xed7f9a66 seen) under the account item 0x7b78a969 in slotid_banks. When a character carries
// nothing the game drops the money row and keeps the box, so cash goes back in as a new row in that box (experimental).
const WALLET_ACCOUNT = 0x7b78a969;
const BIG_BOXES = [[0xa61b8949, H('slotid_currency_cash_400000'), 400000], [0x6ab81283, H('slotid_currency_cash_500000'), 500000],
  [0x88e64edf, H('slotid_currency_cash_1000000'), 1000000]];
// Checking's own boxes in the game's fill order (box, money slot, capacity), one per BuckMe tier. Only these are spent.
const CHECKING_BOXES = [[0x26457c8e, 0x006854cf, 15000], [0x33894998, 0x81cc2559, 85000], [0x00fc0216, 0x9e5f7b71, 400000], [0xdb44180c, 0x33aff5cf, 1500000]];
const STACK_BOX = 0x33894998;               // the only box whose rows after the first count (extra stacks: not written here)
const TIERS = ['standard', 'silver', 'gold', 'black'];
const SAVINGS_BOXES = new Set([0xcfefdcf1, 0xb84a2da6, ...BIG_BOXES.map((b) => b[0])]);
const ACCOUNTS = {
  bank: [H('bank_checking'), CHECKING_BOXES],
  savings: [H('bank_savings'), [[0xcfefdcf1, H('slotid_currency_cash_5000'), 5000], [0xb84a2da6, H('slotid_currency_cash_95000'), 95000], ...BIG_BOXES]],
};
const PENDING_ACCOUNT = 0x72151ac3;
// Items entries an inventory may have after an edit: the most the game is known to have written (5,492) plus 300,
// or what it has now when that is more (save-garage ITEM_SEEN / ITEM_HEADROOM).
export const ITEM_MAX = 5492, ITEM_HEADROOM = 300;
const itemCap = (n) => Math.max(ITEM_MAX + ITEM_HEADROOM, n);
const MONEY_STATS = { cash: ['moneyownednowpocket', 265], checking: ['moneyownednowbank', 262], combined: ['moneyownednow', 274], savings: ['moneyownednowsavings', 275] };
const STASH_STAT = ['moneyownednowstash', 266];
export const SEC_INV = 0xd3f59a5e, SEC_STAT = 0x0635cbd9, SEC_LEDGER = 0x6296c122;
const K = { invs: '$0x789bdd41', main: '$0xfc8f2620', guid: '$0xb4bfeab1', parent: '$0xc5730137', item: '$0xbe8e255c', slot: '$0x12ae4287',
  qty: '$0xe3fead7a', flag: '$0x63b44f39', items: '$0xabb1e011', parents: '$0xd558e4da', invId: '$0x3e226822' };
const SUBLISTS = ['$0x6ebbccb1', '$0xc500ddf4', '$0x9098d12e', '$0x1085013f'];
const LEDGER = { checking: '$0x1e1e8a08', savings: '$0xf4a14422', pending: '$0x92a8e532' };
const LE = { entry: '$0x9d8e7980', owner: '$0x6d0bd92f', delta: '$0xa662d8be', balance: '$0x818f6f6d' };
const OWNERS = [0xc0000002, 0xc0000003];   // ledger owner ids of Lucia and Jason

const unwrap = (x) => (x && typeof x === 'object' && !Array.isArray(x) && '$data' in x ? x.$data : x);
const data = (x) => { const v = unwrap(x); return Array.isArray(v) ? v : []; };
const hashOf = (x) => { const v = unwrap(x); return typeof v === 'string' ? parseInt(v, 16) >>> 0 : Number(v) >>> 0; };
const parse = (t) => J.parseBig(Buffer.from(t, 'latin1').toString('utf8'));
const big = (x) => (typeof x === 'bigint' ? x : BigInt(x));
const num = (x) => (typeof x === 'bigint' ? Number(x) : x);

// ---- reading an inventory ----
function invList(t) { return parse(t)['$0x7a47cb05']['$0xd3f59a5e'][K.invs]; }
function inventory(t, nth) {
  const inv = invList(t)[nth], m = inv?.[K.main] || {};
  const v = { guid: data(m[K.guid]).map(big), parent: data(m[K.parent]).map(num), item: data(m[K.item]).map((x) => num(x) >>> 0),
    slot: data(m[K.slot]).map((x) => num(x) >>> 0), qty: data(m[K.qty]).map(num), parents: data(inv?.[K.parents]).map(big),
    itemsN: data(inv?.[K.items]).length, id: hashOf(inv?.[K.invId]) };
  v.used = new Set([...v.guid, ...v.parents]);
  for (const k of SUBLISTS) for (const g of data(inv?.[k]?.[K.guid])) v.used.add(big(g));
  return v;
}
function children(v, row) {
  const p = v.parents.indexOf(v.guid[row]); if (p < 0) return [];
  const out = []; for (let r = 0; r < v.guid.length; r++) if (v.parent[r] === p && r !== row) out.push(r);
  return out;
}
const boxOf = (v, r, cap, kind) => {
  const rows = children(v, r).filter((c) => v.item[c] === MONEY_CAT), m = rows.length ? rows[0] : null;
  return { box: v.item[r], boxRow: r, moneyRow: m, rows, qty: rows.reduce((s, c) => s + v.qty[c], 0), first: m === null ? 0 : v.qty[m],
    cap, foreign: kind === 'bank' && SAVINGS_BOXES.has(v.item[r]) };
};
// The money boxes under an account, or null without the account.
function account(v, kind) {
  const [root, table] = ACCOUNTS[kind], r = v.item.indexOf(root); if (r < 0) return null;
  const caps = new Map(table.map(([b, , c]) => [b, c]));
  return children(v, r).filter((c) => v.slot[c] === BOX_SLOT).map((c) => boxOf(v, c, caps.has(v.item[c]) ? caps.get(v.item[c]) : null, kind));
}
// Stash boxes under property_storage, each up to $20,000. PC: some boxes there hold currency_cash in slotid_currency
// (small amounts the stash stat doesn't count); those boxes are left out, so the total matches moneyownednowstash.
function stash(v) {
  const r = v.item.indexOf(PROPERTY_STORAGE); if (r < 0) return null;
  const out = children(v, r).filter((c) => v.slot[c] === BOX_SLOT).map((c) => boxOf(v, c, CASH_MAX))
    .filter((x) => x.rows.every((c) => v.slot[c] === CASH_SLOT));
  for (const x of out) x.cap = Math.max(CASH_MAX, x.first);
  return out.length ? out : null;
}
// PC: the wallet box, when the character has one.
function walletBox(v) {
  const r = v.item.findIndex((it, k) => it === WALLET_ACCOUNT && v.slot[k] === BANKS_SLOT); if (r < 0) return null;
  const c = children(v, r).find((k) => v.slot[k] === BOX_SLOT);
  return c === undefined ? null : boxOf(v, c, CASH_MAX);
}
function pending(v) {
  const r = v.item.findIndex((it, k) => it === PENDING_ACCOUNT && v.slot[k] === BANKS_SLOT); if (r < 0) return null;
  const rows = children(v, r).filter((c) => v.item[c] === MONEY_CAT);
  return { rootRow: r, rows, qty: rows.reduce((s, c) => s + v.qty[c], 0) };
}
function checkingCaps(boxes) {     // checking's own boxes the save has: their capacity, or what one holds when that is more
  const caps = new Map();
  for (const [box, , cap] of CHECKING_BOXES) { const held = boxes.filter((x) => x.box === box).map((x) => x.first); if (held.length) caps.set(box, Math.max(cap, ...held)); }
  return caps;
}
const ownLimit = (boxes) => [...checkingCaps(boxes).values()].reduce((s, c) => s + c, 0) + boxes.filter((x) => x.cap === null && !x.foreign).reduce((s, x) => s + x.qty, 0);
const sum = (a) => a.reduce((s, x) => s + x, 0);

// ---- the stats table: rows by base name and owner (1 Lucia, 2 Jason) ----
function statsOf(t) {
  const root = parse(t)['$0x7a47cb05']['$0x0635cbd9'], g = root['$0x97232209'];
  const names = data(root['$0x50983a95']).map((h) => (typeof h === 'number' ? h >>> 0 : null));
  const at = new Map(); names.forEach((h, i) => { if (!at.has(h)) at.set(h, i); });
  const baseOf = ([name, usual]) => (at.has(H(name)) ? at.get(H(name)) : usual >= names.length ? usual : null);
  const bases = Object.fromEntries(Object.entries(MONEY_STATS).map(([k, s]) => [k, baseOf(s)]));
  return { ids: data(g['$0x92f37a48']).map(num), owners: data(g['$0x46be9d78']).map(num), vals: data(g['$0x450ce2f0']).map(num), bases, stashBase: baseOf(STASH_STAT) };
}
function ledgerBook(t) {
  try { return parse(t)['$0x24d043f2']['$0x6296c122']['$0x45a134ec']; } catch { return null; }
}

// What money a save holds and what can be edited: items [{inv, character, kind, value, max, idx, empty?, experimental?}].
// kind: cash (a wallet), stash, bank (checking), savings, other (money the editor leaves alone).
export function scan(text) {   // text(id) -> latin1 text of that section, or null
  const tInv = text(SEC_INV), invs = invList(tInv), items = [];
  invs.forEach((_, n) => {
    const v = inventory(tInv, n); if (!v.qty.length) return;
    const who = v.id === OWNERS[0] ? 'lucia' : v.id === OWNERS[1] ? 'jason' : null;
    const seen = new Set();
    for (const kind of ['bank', 'savings']) {
      const boxes = account(v, kind), rows = (boxes || []).filter((x) => x.moneyRow !== null).map((x) => x.moneyRow);
      const emptyBank = kind === 'bank' && !rows.length && !!boxes?.length && ownLimit(boxes) > 0;
      if (!rows.length && !emptyBank) continue;
      for (const x of boxes) for (const r of x.rows) seen.add(r);
      const it = { inv: n, character: who, kind, idx: rows.length ? rows[0] : boxes.find((x) => x.cap !== null).boxRow, value: sum(boxes.map((x) => x.qty)),
        max: kind === 'bank' ? ownLimit(boxes) : sum(ACCOUNTS.savings[1].map((b) => b[2])) + sum(boxes.filter((x) => x.cap === null).map((x) => x.qty)) };
      if (emptyBank) Object.assign(it, { empty: true, experimental: true });
      if (kind === 'bank') {
        it.spendable = sum(boxes.filter((x) => !x.foreign).map((x) => x.qty)); it.stuck = it.value - it.spendable;
        const have = CHECKING_BOXES.map(([b], i) => (boxes.some((x) => x.box === b) ? i : -1)).filter((i) => i >= 0);
        it.tier = have.length ? TIERS[Math.max(...have)] : null;
        it.stacks = sum(boxes.filter((x) => x.box === STACK_BOX).map((x) => x.rows.length - 1));
      }
      items.push(it);
    }
    const pend = pending(v); if (pend) for (const r of pend.rows) seen.add(r);
    const s = stash(v);
    if (s) {
      for (const x of s) for (const r of x.rows) seen.add(r);
      const rows = s.filter((x) => x.moneyRow !== null);
      items.push({ inv: n, character: who, kind: 'stash', idx: rows.length ? rows[0].moneyRow : s[0].boxRow, value: sum(s.map((x) => x.qty)),
        max: sum(s.map((x) => x.cap)), boxes: s.length, empty: !rows.length, experimental: true });
    }
    let cash = false;
    v.qty.forEach((q, k) => {
      if (v.item[k] !== MONEY_CAT || seen.has(k)) return;
      const isCash = v.slot[k] === CASH_SLOT; cash ||= isCash;
      items.push({ inv: n, character: who, kind: isCash ? 'cash' : 'other', idx: k, value: q, ...(isCash ? { max: CASH_MAX } : {}) });
    });
    const w = !cash && walletBox(v);
    if (w && w.moneyRow === null) items.push({ inv: n, character: who, kind: 'cash', idx: w.boxRow, value: 0, max: CASH_MAX, empty: true, experimental: true });
  });
  items.sort((a, b) => a.inv - b.inv || a.idx - b.idx);
  const pend = Object.fromEntries(invs.map((_, n) => [n, pending(inventory(tInv, n))?.qty || 0]));
  const info = { items, stats: statsOf(text(SEC_STAT)), pending: pend, ledgerLast: null, savingsLast: null };
  const tL = text(SEC_LEDGER), book = tL === null ? null : ledgerBook(tL);
  if (book) {
    const both = (book[LEDGER.checking] || []).filter((l) => OWNERS.includes(num(l[LE.owner]) >>> 0));
    if (both.length) { const l = both.reduce((a, b) => (num(b[LE.entry]) > num(a[LE.entry]) ? b : a)); info.ledgerLast = { entry: num(l[LE.entry]), amount: num(l[LE.delta]), balance: num(l[LE.balance]) }; }
    const sav = book[LEDGER.savings] || [];
    if (sav.length) { const l = sav.at(-1); info.savingsLast = { entry: num(l[LE.entry]), amount: num(l[LE.delta]), balance: num(l[LE.balance]) }; }
  }
  return info;
}

// ---- text edits ----
function mainPos(t, nth) {
  let p = t.indexOf(`"${K.invs}":`); if (p < 0) throw new SaveError('inventory list not found');
  for (let i = 0; i <= nth; i++) { p = t.indexOf(`"${K.main}":`, p + 1); if (p < 0) throw new SaveError('inventory main list not found'); }
  return p;
}
function arrayEnd(t, nth, key) { const k = t.indexOf(`"${key}":`, mainPos(t, nth)); if (k < 0) throw new SaveError(`no ${key}`); return t.indexOf(']', k); }
const append = (t, nth, key, val) => { const e = arrayEnd(t, nth, key); return t.slice(0, e) + (t[e - 1] === '[' ? '' : ',') + val + t.slice(e); };
function qtySpan(t, nth) { const e = arrayEnd(t, nth, K.qty); return [t.lastIndexOf('[', e) + 1, e]; }
function setMany(t, span, changes) {   // changes: Map idx -> [old, new], each old checked
  const it = t.slice(span[0], span[1]).split(',');
  for (const [i, [o, n]] of changes) { if (it[i] !== String(o)) throw new SaveError(`expected ${o} at item ${i}, found '${it[i]}'`); it[i] = String(n); }
  return t.slice(0, span[0]) + it.join(',') + t.slice(span[1]);
}
const setOne = (t, span, i, o, n) => setMany(t, span, new Map([[i, [o, n]]]));
function freshGuid(v) {
  let g = v.guid.reduce((a, b) => (b > a ? b : a), -(1n << 63n)) + 1n;
  while (v.used.has(g)) g += 1n;
  if (g >= 1n << 63n) throw new SaveError('no row id left');
  v.used.add(g); return g;
}
function parentIndex(t, nth, guid) {
  const v = inventory(t, nth), i = v.parents.indexOf(guid);
  return i >= 0 ? [t, i] : [append(t, nth, K.parents, String(guid)), v.parents.length];
}
function addRow(t, nth, parentIdx, item, slot, qty) {   // a money row: never equipped, registered in Items
  const v = inventory(t, nth), g = freshGuid(v), row = v.guid.length;
  for (const [k, val] of [[K.guid, g], [K.parent, parentIdx], [K.item, item >>> 0], [K.slot, slot >>> 0], [K.qty, qty]]) t = append(t, nth, k, String(val));
  t = append(t, nth, K.flag, 'false');
  return append(t, nth, K.items, String((row << 4) | 1));
}
function checkItems(v, nth, need) {
  if (need > 0 && v.itemsN + need > itemCap(v.itemsN)) throw new SaveError(`${nth === 0 ? 'Lucia' : nth === 1 ? 'Jason' : `inventory ${nth}`} has ${v.itemsN} items: ${need} more would pass ${itemCap(v.itemsN)}`);
}
// Fill existing boxes first, then add boxes in the table's order. Checking only fills its own boxes (in the game's
// order) and never gets new ones; Family Savings boxes found under checking are emptied (the game doesn't spend them).
function setAccount(t, nth, kind, target) {
  const [root, table] = ACCOUNTS[kind];
  let v = inventory(t, nth); const boxes = account(v, kind);
  let left = target - sum(boxes.filter((x) => x.cap === null && !x.foreign).map((x) => x.qty));
  if (left < 0) throw new SaveError('below what other boxes hold');
  const zero = new Map(); for (const x of boxes) if (x.foreign) for (const r of x.rows) if (v.qty[r]) zero.set(r, [v.qty[r], 0]);
  const own = kind === 'bank' ? checkingCaps(boxes) : null;
  const plan = [];
  for (const [box, slot, cap0] of table) {
    if (own && !own.has(box)) continue;
    const cap = own ? own.get(box) : cap0, amount = Math.min(cap, left); left -= amount; plan.push([box, slot, amount]);
  }
  if (left) throw new SaveError(`more than this account holds`);
  checkItems(v, nth, sum(plan.map(([box, , amount]) => { const cur = boxes.find((x) => x.box === box); return amount && (!cur || cur.moneyRow === null) ? (cur ? 1 : 2) : 0; })));
  if (own) for (const x of boxes) if (own.has(x.box) && x.box !== STACK_BOX) for (const r of x.rows.slice(1)) if (v.qty[r]) zero.set(r, [v.qty[r], 0]);
  if (kind === 'bank') { const st = boxes.find((x) => x.box === STACK_BOX); if (st) for (const r of st.rows.slice(1)) if (v.qty[r]) zero.set(r, [v.qty[r], 0]); }
  if (zero.size) t = setMany(t, qtySpan(t, nth), zero);
  for (const [box, slot, amount] of plan) {
    v = inventory(t, nth); const cur = account(v, kind).find((x) => x.box === box);
    if (cur && cur.moneyRow !== null) { if (cur.first !== amount) t = setOne(t, qtySpan(t, nth), cur.moneyRow, cur.first, amount); continue; }
    if (!amount) continue;
    let boxGuid;
    if (cur) boxGuid = v.guid[cur.boxRow];
    else {
      let ri; [t, ri] = parentIndex(t, nth, v.guid[v.item.indexOf(root)]);
      t = addRow(t, nth, ri, box, BOX_SLOT, 1); const v2 = inventory(t, nth); boxGuid = v2.guid[v2.guid.length - 1];
    }
    let bi; [t, bi] = parentIndex(t, nth, boxGuid);
    t = addRow(t, nth, bi, MONEY_CAT, slot, amount);
  }
  return t;
}
// Fill boxes from what they hold, the preferred box first, $20,000 each; never adds boxes.
function setBoxes(t, nth, boxes, target, refresh) {
  if (target > sum(boxes.map((x) => x.cap))) throw new SaveError(`at most ${sum(boxes.map((x) => x.cap))} here`);
  const ordered = [...boxes.filter((x) => x.moneyRow !== null), ...boxes.filter((x) => x.moneyRow === null && x.box === STASH_PREFERRED_BOX),
    ...boxes.filter((x) => x.moneyRow === null && x.box !== STASH_PREFERRED_BOX)];
  let rem = target, need = 0; for (const x of ordered) { const a = Math.min(x.cap, rem); rem -= a; if (a && x.moneyRow === null) need++; }
  const v = inventory(t, nth); checkItems(v, nth, need);
  const zero = new Map(); for (const x of boxes) for (const r of x.rows.slice(1)) if (v.qty[r]) zero.set(r, [v.qty[r], 0]);
  if (zero.size) t = setMany(t, qtySpan(t, nth), zero);
  let left = target;
  for (const x of ordered) {
    const amount = Math.min(x.cap, left); left -= amount;
    const cur = refresh(inventory(t, nth)).find((b) => b.boxRow === x.boxRow); if (!cur) throw new SaveError('box moved');
    if (cur.moneyRow !== null) { if (cur.first !== amount) t = setOne(t, qtySpan(t, nth), cur.moneyRow, cur.first, amount); continue; }
    if (!amount) continue;
    let bi; [t, bi] = parentIndex(t, nth, inventory(t, nth).guid[cur.boxRow]);
    t = addRow(t, nth, bi, MONEY_CAT, CASH_SLOT, amount);
  }
  if (left) throw new SaveError('did not fit');
  return t;
}
function ledgerSet(t, listKey, l, newDelta, newBalance) {
  const s = t.indexOf(`"${listKey}":[`), e = t.indexOf(']', s);
  if (s < 0 || e < 0) throw new SaveError('ledger not found');
  let k = t.lastIndexOf(`"${LE.entry}":${l.entry},`, e); if (k < s) k = -1;
  const old = `"${LE.delta}":${l.amount},"${LE.balance}":${l.balance}}`;
  const at = k >= 0 ? t.indexOf(old, k) : -1;
  if (at < 0 || at > e) throw new SaveError('ledger entry not found');
  return t.slice(0, at) + `"${LE.delta}":${newDelta},"${LE.balance}":${newBalance}}` + t.slice(at + old.length);
}
function statSpan(t) {
  const p = t.indexOf('"$0x450ce2f0":', t.indexOf('"$0x97232209":')), s = t.indexOf('[', p) + 1;
  if (p < 0 || s <= 0) throw new SaveError('stats not found');
  return [s, t.indexOf(']', s)];
}

// changes: [{inv, kind, value (what it holds now), to}] -> log. texts: {inv, stat, ledger} latin1 section texts, updated.
// The mirrors move with the money: the protagonist's own rows (owner inv + 1) of moneyownednowpocket (cash),
// moneyownednowbank (checking), moneyownednow (cash + checking + stash), moneyownednowsavings and moneyownednowstash,
// and the newest checking / savings ledger entry. A stat that doesn't hold the old amount is left as the game wrote it.
export function patch(texts, changes) {
  const info = scan((id) => (id === SEC_INV ? texts.inv : id === SEC_STAT ? texts.stat : texts.ledger));
  const { ids, owners, bases, stashBase } = info.stats, vals = [...info.stats.vals], log = [];
  const stat = (si, nv) => { texts.stat = setOne(texts.stat, statSpan(texts.stat), si, vals[si], nv); vals[si] = nv; };
  const ownRows = (base, inv) => (base === null ? [] : ids.map((sid, si) => (sid === base && owners[si] === inv + 1 ? si : -1)).filter((si) => si >= 0));
  const isAccount = (c) => ['bank', 'savings', 'stash'].includes(c.kind);
  for (const ch of [...changes].sort((a, b) => isAccount(a) - isAccount(b))) {
    const it = info.items.find((x) => x.inv === ch.inv && x.kind === ch.kind);
    if (!it || it.kind === 'other') throw new SaveError(`no ${ch.kind} money here`);
    if (it.value !== ch.value) throw new SaveError(`the ${ch.kind} holds ${it.value} now, not ${ch.value}`);
    const nv = ch.to, old = it.value;
    if (!Number.isInteger(nv) || nv < 0 || nv > it.max) throw new SaveError(`${ch.kind} must be 0..${it.max} here`);
    if (nv === old && !it.stuck) continue;
    if (it.kind === 'bank' || it.kind === 'savings') texts.inv = setAccount(texts.inv, it.inv, it.kind, nv);
    else if (it.kind === 'stash') texts.inv = setBoxes(texts.inv, it.inv, stash(inventory(texts.inv, it.inv)), nv, (v) => stash(v) || []);
    else if (it.empty) texts.inv = setBoxes(texts.inv, it.inv, [walletBox(inventory(texts.inv, it.inv))], nv, (v) => [walletBox(v)]);
    else texts.inv = setOne(texts.inv, qtySpan(texts.inv, it.inv), it.idx, old, nv);
    const label = it.kind === 'cash' ? `${it.character ? it.character[0].toUpperCase() + it.character.slice(1) : `inventory ${it.inv}`} wallet`
      : { stash: 'Stash', bank: 'Checking', savings: 'Savings' }[it.kind];
    const name = it.kind === 'cash' ? `${it.character ? `${it.character[0].toUpperCase()}${it.character.slice(1)}'s` : `Inventory ${it.inv}`} wallet`
      : { stash: 'Safehouse stash', bank: 'Checking account', savings: 'Family Savings' }[it.kind];
    log.push({ what: `${label} ${old} -> ${nv}`, name, kind: it.kind, inv: it.inv, from: old, to: nv });   // what: the short line; name, from, to for the page
    if (it.kind === 'cash') {
      let moved = false;
      for (const si of ownRows(bases.cash, it.inv)) if (vals[si] === old) { stat(si, nv); moved = true; }
      if (moved) for (const si of ownRows(bases.combined, it.inv)) if (vals[si] >= old) stat(si, vals[si] - old + nv);
    } else if (it.kind === 'stash') {
      for (const inv of [0, 1]) {
        let moved = false;
        for (const si of ownRows(stashBase, inv)) if (vals[si] === old) { stat(si, nv); moved = true; }
        if (moved) for (const si of ownRows(bases.combined, inv)) if (vals[si] >= old) stat(si, vals[si] - old + nv);
      }
    } else if (it.kind === 'bank') {
      const spend = it.spendable, p = info.pending[it.inv] || 0; let basis0 = null;
      for (const si of ownRows(bases.checking, it.inv)) {
        const v = vals[si], basis = v === spend + p ? spend : v === old + p ? old : v === spend ? spend : v === old ? old : null;
        if (basis === null) continue; basis0 = basis; stat(si, v - basis + nv);
      }
      for (const si of ownRows(bases.combined, it.inv)) {
        if (vals[si] < spend) continue;
        const basis = basis0 !== null ? basis0 : vals[si] >= old + p ? old : spend;
        if (vals[si] >= basis) stat(si, vals[si] - basis + nv);
      }
      const l = info.ledgerLast;
      if (l) { texts.ledger = ledgerSet(texts.ledger, LEDGER.checking, l, l.amount + nv - l.balance, nv); log.push({ what: 'checking ledger updated' }); }
    } else if (it.kind === 'savings') {
      for (let si = 0; si < ids.length; si++) if (ids[si] === bases.savings && vals[si] === old) stat(si, nv);
      const l = info.savingsLast;
      if (l) { texts.ledger = ledgerSet(texts.ledger, LEDGER.savings, l, l.amount + nv - l.balance, nv); log.push({ what: 'savings ledger updated' }); }
    }
  }
  // the edit must parse and say what was asked
  for (const k of ['inv', 'stat', 'ledger']) if (texts[k] !== null) parse(texts[k]);
  const after = scan((id) => (id === SEC_INV ? texts.inv : id === SEC_STAT ? texts.stat : texts.ledger));
  for (const ch of changes) {
    const x = after.items.find((y) => y.inv === ch.inv && y.kind === ch.kind);
    if (!x || x.value !== ch.to) throw new SaveError(`the ${ch.kind} edit did not land (${x ? x.value : 'gone'} instead of ${ch.to})`);
  }
  return log;
}
