// Port of NotHGM/save-garage engine/money.py (GPL-3.0, with the additional terms in NOTICE): the JSAV container, the
// inventory rows and the item budget the other modules build on, and the money itself: scan and patch, with the bank's
// boxes and extra stacks, BuckMe pending and its ledger queue, the stash, and the repair of the Family Savings boxes an
// old Save Garage put under the bank. Two Savit additions for PC saves are marked "Savit, PC". lib/money.mjs is the
// layer Savit's page and model call.
import { joaat as joaatBuf } from '../codec.mjs';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { index, rindex, find, rfind, loads, pint, big, u32 } from './py.mjs';
// featurelib (and savedit, which it imports) extend SaveError at load time: a static import here would evaluate them
// before this module when money.mjs is imported first (ReferenceError). Loaded when _remove_rows first needs it.
const _req = createRequire(import.meta.url);
const _fl = () => _req('./featurelib.mjs');

export class SaveError extends Error {
  constructor(code = '', detail) { super(code); this.code = code; if (detail !== undefined) this.detail = detail; }
}

// joaat of the exact-case name, UTF-8 encoded (money.joaat)
export const joaat = (name) => joaatBuf(Buffer.from(String(name), 'utf8')) >>> 0;

export const MONEY_CAT = joaat('currency_cash');
export const BANKS_SLOT = joaat('slotid_banks');
export const BOX_SLOT = joaat('slotid_currency_cash_container');
export const CASH_SLOT = joaat('slotid_currency_cash_20000');
export const PENDING_ACCOUNT = 0x72151ac3;
export const PENDING_SLOT = joaat('slotid_currency');
export const CASH_MAX = 20000;
export const PROPERTY_STORAGE = joaat('property_storage');
export const STASH_PREFERRED_BOX = 0xf03af3b9;
export const STACK_BOX = 0x33894998, STACK_SLOT = 0x81cc2559, STACK_MAX = 85000, STACK_CAP = 100;
export const ITEM_LIMIT = 4095, ITEM_RESERVE = 300;
export const ITEM_SEEN = 5492, ITEM_MAX = ITEM_SEEN, ITEM_HEADROOM = 300;
export const STAT_CASH = 265, STAT_CHECKING = 262, STAT_CASH_PLUS_CHECKING = 274, STAT_SAVINGS = 275, STAT_STASH = 266;
export const MONEY_STATS = { cash: ['moneyownednowpocket', STAT_CASH], checking: ['moneyownednowbank', STAT_CHECKING],
  combined: ['moneyownednow', STAT_CASH_PLUS_CHECKING], savings: ['moneyownednowsavings', STAT_SAVINGS] };
export const STASH_STAT = ['moneyownednowstash', STAT_STASH];
export const K_STAT_NAMES = '$0x50983a95';
export const SEC_INV = 0xd3f59a5e, SEC_STAT = 0x0635cbd9, SEC_LEDGER = 0x6296c122;
export const K_MAIN = '$0xfc8f2620', K_GUID = '$0xb4bfeab1', K_PARENT = '$0xc5730137', K_ITEM = '$0xbe8e255c', K_SLOT = '$0x12ae4287',
  K_QTY = '$0xe3fead7a', K_FLAG = '$0x63b44f39';
export const K_ITEMS = '$0xabb1e011', K_PARENTS = '$0xd558e4da';
export const K_SUBLISTS = ['$0x6ebbccb1', '$0xc500ddf4', '$0x9098d12e', '$0x1085013f'];
export const LEDGER_PENDING = '$0x92a8e532', LEDGER_CHECKING = '$0x1e1e8a08', LEDGER_SAVINGS = '$0xf4a14422';
export const K_ENTRY = '$0x9d8e7980', K_OWNER = '$0x6d0bd92f', K_DELTA = '$0xa662d8be', K_BALANCE = '$0x818f6f6d';

// ---- item budget ----
export const item_cap = (n, most = null, headroom = null) => Math.max((most ?? ITEM_MAX) + (headroom ?? ITEM_HEADROOM), n);
export const item_over = (n, add, most = null, headroom = null) => add > 0 && n + add > item_cap(n, most, headroom);
export const item_detail = (who, n, add, most = null, headroom = null) => `${who}: ${n} in use, ${add} to add, at most ${item_cap(n, most, headroom)}`;
export function _item_limit(nth, n, add) {
  return new SaveError('item_limit', item_detail(nth === 0 || nth === 1 ? ['lucia', 'jason'][nth] : `inventory ${nth}`, n, add));
}
export function item_counts(b) {
  try {
    const { ents, secs } = _load(b);
    const invs = loads(secs[_sec(ents, SEC_INV)])['$0x7a47cb05']['$0xd3f59a5e']['$0x789bdd41'];
    const out = {}; invs.forEach((inv, i) => { if (inv && typeof inv === 'object' && !Array.isArray(inv)) out[i] = _data(inv[K_ITEMS]).length; });
    return out;
  } catch { return {}; }
}

// ---- container: sections as latin1 strings, rebuilt with the game's padding ----
export function _load(b) {
  if (b.toString('latin1', 0, 4) !== 'JSAV') throw new SaveError('not_jsav');
  const n = b.readUInt32LE(8) + b.readUInt32LE(12);
  const ents = []; for (let i = 0; i < n; i++) { const o = 16 + 20 * i; ents.push([0, 4, 8, 12, 16].map((k) => b.readUInt32LE(o + k))); }
  const str = (s, e) => b.toString('latin1', s, e);
  const secs = ents.map((e) => str(e[3], e[3] + e[4]));
  const gaps = []; for (let i = 0; i + 1 < n; i++) gaps.push(str(ents[i][3] + ents[i][4], ents[i + 1][3]));
  const end = ents[n - 1][3] + ents[n - 1][4];
  return { ents, secs, gaps, head: str(0, ents[0][3]), tail: str(end, Math.min(end + 4, b.length)) };
}
export const jsav_padding = (bodyEnd) => '\0'.repeat(2 + ((((-(bodyEnd + 2)) % 16) + 16) % 16));
export function repad(b) {
  const { ents, tail } = _load(b);
  const end = ents[ents.length - 1][3] + ents[ents.length - 1][4] + tail.length;
  return Buffer.concat([b.subarray(0, end), Buffer.from(jsav_padding(end), 'latin1')]);
}
const PARSED = new Set();
function _parses(s) {
  if (PARSED.has(s)) return;
  JSON.parse(s);
  if (PARSED.size > 24) PARSED.clear();
  PARSED.add(s);
}
export function _rebuild(head, ents, secs, gaps, tail, minLen) {
  const parts = [head]; let len = head.length;
  secs.forEach((s, i) => {
    _parses(s);
    ents[i][3] = len; ents[i][4] = s.length; parts.push(s); len += s.length;
    if (i < secs.length - 1) { parts.push(gaps[i]); len += gaps[i].length; }
  });
  parts.push(tail); len += tail.length;
  parts.push(jsav_padding(len));
  const out = Buffer.from(parts.join(''), 'latin1');
  ents.forEach((e, i) => e.forEach((x, k) => out.writeUInt32LE(x >>> 0, 16 + 20 * i + 4 * k)));
  return out.length < minLen ? Buffer.concat([out, Buffer.alloc(minLen - out.length)]) : out;
}
export function _sec(ents, h) {
  const i = ents.findIndex((e) => e[0] === h >>> 0);
  if (i < 0) throw new SaveError('layout_changed');
  return i;
}

// ---- edit bytes in place ----
export function _main(txt, nth) {
  let p = index(txt, '"$0x789bdd41":');
  for (let k = 0; k < nth + 1; k++) p = index(txt, `"${K_MAIN}":`, p + 1);
  return p;
}
export const _array_end = (txt, nth, key) => index(txt, ']', index(txt, `"${key}":`, _main(txt, nth)));
export function _append(txt, nth, key, value) {
  const e = _array_end(txt, nth, key);
  return txt.slice(0, e) + ',' + value + txt.slice(e);
}
export function _set(txt, span, idx, old, nw) {
  const it = txt.slice(span[0], span[1]).split(',');
  if (it[idx] !== String(old)) throw new SaveError('verify_failed');
  it[idx] = String(nw);
  return txt.slice(0, span[0]) + it.join(',') + txt.slice(span[1]);
}
export function _qty_span(txt, nth) {
  const e = _array_end(txt, nth, K_QTY);
  return [rindex(txt, '[', 0, e) + 1, e];
}
export function _set_many(txt, span, changes) {   // changes: Map or object {idx: [old, new]}
  const it = txt.slice(span[0], span[1]).split(',');
  for (const [idx, [old, nw]] of changes instanceof Map ? changes : Object.entries(changes)) {
    if (it[idx] !== String(old)) throw new SaveError('verify_failed');
    it[idx] = String(nw);
  }
  return txt.slice(0, span[0]) + it.join(',') + txt.slice(span[1]);
}

export const _data = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? (x.$data || []) : (x || []));

function tableAt(names) {
  const at = new Map();
  (names || []).forEach((h, i) => { const k = typeof h === 'number' || typeof h === 'bigint' ? u32(h) : null; if (!at.has(k)) at.set(k, i); });
  return [at, (names || []).length];
}
export function money_bases(names) {
  const [at, n] = tableAt(names), out = {};
  for (const [k, [name, usual]] of Object.entries(MONEY_STATS)) out[k] = at.has(joaat(name)) ? at.get(joaat(name)) : (usual >= n ? usual : null);
  return out;
}
export function stash_base(names) {
  const [at, n] = tableAt(names), [name, usual] = STASH_STAT;
  return at.has(joaat(name)) ? at.get(joaat(name)) : (usual >= n ? usual : null);
}

// One inventory's main list: guid and parents as BigInt (int64), the other columns as written.
const _invRoot = new Map();
function invList(secTxt) {
  let r = _invRoot.get(secTxt);
  if (!r) { r = loads(secTxt)['$0x7a47cb05']['$0xd3f59a5e']['$0x789bdd41']; if (_invRoot.size > 8) _invRoot.clear(); _invRoot.set(secTxt, r); }
  return r;
}
export function _inventory(secTxt, nth) {
  const inv = invList(secTxt)[nth];
  if (!inv) throw new SaveError('layout_changed');
  const f = inv[K_MAIN] || {};
  const B = (xs) => xs.map(big);
  const v = { guid: B(_data(f[K_GUID])), parent: [..._data(f[K_PARENT])], item: [..._data(f[K_ITEM])], slot: [..._data(f[K_SLOT])],
    qty: [..._data(f[K_QTY])], flag: [..._data(f[K_FLAG])], parents: B(_data(inv[K_PARENTS])) };
  v.items_n = _data(inv[K_ITEMS]).length;
  v.used = new Set([...v.guid, ...v.parents]);
  for (const k of K_SUBLISTS) for (const g of _data((inv[k] || {})[K_GUID])) v.used.add(big(g));
  return v;
}
export function _children(v, row) {
  const g = v.guid[row], p = v.parents.indexOf(g);
  if (p < 0) return [];
  const out = []; for (let r = 0; r < v.guid.length; r++) if (v.parent[r] === p && r !== row) out.push(r);
  return out;
}
export function _fresh_guid(v) {
  let g = v.guid.reduce((m, x) => (x > m ? x : m), -(1n << 63n)) + 1n;
  while (v.used.has(g)) g += 1n;
  if (g >= 1n << 63n) throw new SaveError('out_of_range');
  v.used.add(g);
  return g;
}
// a row in the main list, registered in Items -> [text, row, Guid]
export function _add_row(txt, nth, v, parentIdx, item, slot, qty, equipped = false) {
  const g = _fresh_guid(v), row = v.guid.length;
  for (const [key, val] of [[K_GUID, g], [K_PARENT, parentIdx], [K_ITEM, item], [K_SLOT, slot], [K_QTY, qty]]) txt = _append(txt, nth, key, String(val));
  txt = _append(txt, nth, K_FLAG, equipped ? 'true' : 'false');
  txt = _append(txt, nth, K_ITEMS, String((row << 4) | 1));
  return [txt, row, g];
}
// index of a Guid in ParentGuids, appended when missing -> [text, index]
export function _parent_index(txt, nth, guid) {
  const v = _inventory(txt, nth), g = big(guid), i = v.parents.indexOf(g);
  if (i >= 0) return [txt, i];
  return [_append(txt, nth, K_PARENTS, String(g)), v.parents.length];
}
// Rows added as _parent_index / _add_row add them one at a time (same bytes), written in one pass by flush().
export class RowBatch {
  constructor(txt, nth) { this.txt = txt; this.nth = nth; this.v = _inventory(txt, nth); this._calls = []; }
  parent_index(guid) {
    const g = big(guid), parents = this.v.parents, i = parents.indexOf(g);
    if (i >= 0) return i;
    this._calls.push([K_PARENTS, String(g)]); parents.push(g); this.v.used.add(g);
    return parents.length - 1;
  }
  add_row(parentIdx, item, slot, qty, equipped = false) {
    const v = this.v, g = _fresh_guid(v), row = v.guid.length;
    for (const [key, val] of [[K_GUID, g], [K_PARENT, parentIdx], [K_ITEM, item], [K_SLOT, slot], [K_QTY, qty]]) this._calls.push([key, String(val)]);
    this._calls.push([K_FLAG, equipped ? 'true' : 'false']);
    this._calls.push([K_ITEMS, String((row << 4) | 1)]);
    v.guid.push(g); v.parent.push(parentIdx); v.item.push(item); v.slot.push(slot); v.qty.push(qty); v.flag.push(equipped);
    v.items_n += 1;
    return [row, g];
  }
  flush() {
    if (!this._calls.length) return this.txt;
    let txt = this.txt; const nth = this.nth, calls = this._calls, vals = new Map();
    for (const [k, val] of calls) { if (!vals.has(k)) vals.set(k, []); vals.get(k).push(val); }
    const ends = new Map([...vals.keys()].map((k) => [k, _array_end(txt, nth, k)]));
    if (new Set(ends.values()).size !== ends.size) {
      for (const [k, val] of calls) txt = _append(txt, nth, k, val);
    } else {
      const parts = []; let last = txt.length;
      for (const k of [...ends.keys()].sort((a, b) => ends.get(b) - ends.get(a))) {
        const e = ends.get(k); parts.push(txt.slice(e, last), ',' + vals.get(k).join(',')); last = e;
      }
      parts.push(txt.slice(0, last));
      txt = parts.reverse().join('');
    }
    this.txt = txt; this._calls = [];
    return txt;
  }
}
// one main-list row per amount, all under the same parent, each registered in Items
export function _add_rows(txt, nth, v, parentIdx, item, slot, amounts) {
  const row0 = v.guid.length, guids = [];
  let g = [...v.used].reduce((m, x) => (x > m ? x : m), -(1n << 63n)) + 1n;
  for (const _ of amounts) {
    while (v.used.has(g)) g += 1n;
    if (g >= 1n << 63n) throw new SaveError('out_of_range');
    v.used.add(g); guids.push(g);
  }
  const n = amounts.length, rep = (x) => Array(n).fill(String(x));
  for (const [key, vals] of [[K_GUID, guids.map(String)], [K_PARENT, rep(parentIdx)], [K_ITEM, rep(item)], [K_SLOT, rep(slot)],
    [K_QTY, amounts.map(String)], [K_FLAG, rep('false')], [K_ITEMS, amounts.map((_, k) => String(((row0 + k) << 4) | 1))]]) txt = _append(txt, nth, key, vals.join(','));
  return txt;
}
// Take main-list rows out the way the game keeps the list (money._remove_rows): the parallel arrays lose the rows,
// Items loses their entries and renumbers the rest, ParentGuids loses entries nothing points to, indexes renumbered.
export function _remove_rows(txt, nth, rows) {
  rows = new Set(rows);
  if (!rows.size) return txt;
  const fl = _fl();
  const [s] = fl.walk(txt, '$0x7a47cb05', '$0xd3f59a5e', '$0x789bdd41');
  const [invS] = fl.elements(txt, s)[nth];
  const inv = new Map(fl.members(txt, invS).map(([k, vs, ve]) => [k, [vs, ve]]));
  const span = (vs, ve) => {
    if (txt[vs] === '[') return [vs + 1, ve - 1];
    const m = new Map(fl.members(txt, vs).map(([k, a, z]) => [k, [a, z]]));
    return m.has('$data') ? [m.get('$data')[0] + 1, m.get('$data')[1] - 1] : null;
  };
  const toks = (sp) => (sp === null || sp[0] === sp[1] ? [] : txt.slice(sp[0], sp[1]).split(','));
  const main = new Map(fl.members(txt, inv.get(K_MAIN)[0]).map(([k, vs, ve]) => [k, span(vs, ve)]));
  const keys = [K_GUID, K_PARENT, K_ITEM, K_SLOT, K_QTY, K_FLAG];
  if (main.size !== keys.length || keys.some((k) => !main.has(k) || main.get(k) === null)) throw new SaveError('layout_changed');
  const cols = new Map(keys.map((k) => [k, toks(main.get(k))]));
  const n = cols.get(K_GUID).length;
  if ([...cols.values()].some((c) => c.length !== n) || [...rows].some((r) => !(r >= 0 && r < n))) throw new SaveError('layout_changed');
  const subs = [];
  for (const k of K_SUBLISTS) {
    if (inv.has(k) && txt[inv.get(k)[0]] === '{') {
      const m = new Map(fl.members(txt, inv.get(k)[0]).map(([kk, a, z]) => [kk, [a, z]]));
      if (m.has(K_PARENT)) { const sp = span(...m.get(K_PARENT)); subs.push([sp, toks(sp)]); }
    }
  }
  const itemsSp = span(...inv.get(K_ITEMS)), parentsSp = span(...inv.get(K_PARENTS));
  const items = toks(itemsSp), parents = toks(parentsSp);
  const gone = new Set([...rows].map((r) => BigInt(cols.get(K_GUID)[r])));
  const goneIdx = new Set(); parents.forEach((g, i) => { if (gone.has(BigInt(g))) goneIdx.add(i); });
  const keep = []; for (let r = 0; r < n; r++) if (!rows.has(r)) keep.push(r);
  const keptRefs = new Set([...keep.map((r) => Number(cols.get(K_PARENT)[r])), ...subs.flatMap(([, t]) => t.map(Number))]);
  if ([...keptRefs].some((i) => goneIdx.has(i) || !(i >= 0 && i < parents.length))) throw new SaveError('layout_changed');
  const before = new Set([...keptRefs, ...[...rows].map((r) => Number(cols.get(K_PARENT)[r]))]);
  const drop = new Set([...goneIdx, ...[...before].filter((i) => !keptRefs.has(i))]);
  const newIdx = new Map(); let k = 0;
  for (let i = 0; i < parents.length; i++) if (!drop.has(i)) newIdx.set(i, k++);
  const shift = [...rows].sort((a, b) => a - b);
  const newRow = (r) => { let lo = 0, hi = shift.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (shift[mid] < r) lo = mid + 1; else hi = mid; } return r - lo; };
  const newItems = [], seen = [];
  for (const x of items) {
    const v = Number(x);
    if ((v & 0xf) === 1) {
      if (rows.has(v >> 4)) continue;
      const nr = newRow(v >> 4); seen.push(nr); newItems.push(String((nr << 4) | 1));
    } else newItems.push(x);
  }
  seen.sort((a, b) => a - b);
  if (seen.length !== keep.length || seen.some((x, i) => x !== i)) throw new SaveError('layout_changed');
  const edits = [];
  for (const key of keys) {
    let vals = keep.map((r) => cols.get(key)[r]);
    if (key === K_PARENT) vals = vals.map((x) => String(newIdx.get(Number(x))));
    edits.push([main.get(key), vals.join(',')]);
  }
  for (const [sp, t] of subs) if (sp !== null) edits.push([sp, t.map((x) => String(newIdx.get(Number(x)))).join(',')]);
  edits.push([itemsSp, newItems.join(',')]);
  edits.push([parentsSp, parents.filter((_, i) => !drop.has(i)).join(',')]);
  edits.sort((a, b) => b[0][0] - a[0][0]);
  for (const [[a, z], nw] of edits) txt = txt.slice(0, a) + nw + txt.slice(z);
  JSON.parse(txt);
  return txt;
}

// ---------------------------------------------------------------- accounts, limits, scan and patch
export const PENDING_MAX_ENTRIES = 100;
export const BIG_BOXES = [[0xa61b8949, joaat('slotid_currency_cash_400000'), 400000], [0x6ab81283, joaat('slotid_currency_cash_500000'), 500000],
  [0x88e64edf, joaat('slotid_currency_cash_1000000'), 1000000]];
// checking's own boxes in the game's fill order (box item, money slot, capacity), one added per BuckMe tier
export const CHECKING_BOXES = [[0x26457c8e, 0x006854cf, 15000], [0x33894998, 0x81cc2559, 85000], [0x00fc0216, 0x9e5f7b71, 400000],
  [0xdb44180c, 0x33aff5cf, 1500000]];
export const TIERS = ['standard', 'silver', 'gold', 'black'];
export const BANK_CEILING = 999999999;
export const SAVINGS_BOXES = new Set([0xcfefdcf1, 0xb84a2da6, ...BIG_BOXES.map((x) => x[0])]);
export const ACCOUNTS = {
  bank: [joaat('bank_checking'), CHECKING_BOXES],
  savings: [joaat('bank_savings'), [[0xcfefdcf1, joaat('slotid_currency_cash_5000'), 5000], [0xb84a2da6, joaat('slotid_currency_cash_95000'), 95000], ...BIG_BOXES]],
};
export const K_PENDING_UUID = '$0x1d8ea5ae';
export const PENDING_ZERO_ENTRY = '{"$0x9d8e7980":0,"$0x6d0bd92f":0,"$0xf0e40798":{"$data":"0x00000000"},"$0x37f7ebed":{"$data":"0x00000000"},'
  + '"$0xd876c338":{"$data":"0x00000000"},"$0xcfcdc72c":0,"$0x706a1287":0,"$0xa662d8be":0,"$0x818f6f6d":0,'
  + '"$0x1d8ea5ae":{"$data":"00000000-0000-0000-0000-000000000000"}}';
// Savit, PC: the wallet is a box under this account item (in slotid_banks). When a character carries nothing the game
// drops the money row and keeps the box; scan lists that wallet as empty cash, and patch puts a row back (_set_wallet).
export const WALLET_ACCOUNT = 0x7b78a969;
export const OWNER_IDS = [0xc0000002, 0xc0000003];       // Lucia's and Jason's inventory ids and ledger owners
const isDict = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const sum = (xs) => xs.reduce((s, x) => s + x, 0);
const n32 = (x) => (typeof x === 'bigint' ? u32(x) : typeof x === 'number' ? x >>> 0 : NaN);

export function _stat_span(txt) {
  const p = index(txt, '"$0x450ce2f0":', index(txt, '"$0x97232209":'));
  const s = index(txt, '[', p) + 1;
  return [s, index(txt, ']', s)];
}
export function _ledger_set(txt, listKey, entryId, delta, balance, newDelta, newBalance) {
  const s = index(txt, `"${listKey}":[`), e = index(txt, ']', s);
  let k = rfind(txt, `"${K_ENTRY}":${entryId},`, s, e);
  const old = `"${K_DELTA}":${delta},"${K_BALANCE}":${balance}}`;
  k = k >= 0 ? find(txt, old, k, e) : -1;
  if (k < 0) throw new SaveError('ledger_not_found');
  return txt.slice(0, k) + `"${K_DELTA}":${newDelta},"${K_BALANCE}":${newBalance}}` + txt.slice(k + old.length);
}
export const _pending_entry_bytes = (entryId, ownerId, delta, uid) => `{"$0x9d8e7980":${entryId},"$0x6d0bd92f":${ownerId},"$0xf0e40798":{"$data":"0x00000000"},`
  + '"$0x37f7ebed":{"$data":"0x00000000"},"$0xd876c338":{"$data":"0x00000000"},'
  + `"$0xcfcdc72c":0,"$0x706a1287":0,"$0xa662d8be":${delta},"$0x818f6f6d":-1,`
  + `"$0x1d8ea5ae":{"$data":"${uid}"}}`;
// uuid.uuid5(uuid.NAMESPACE_OID, name)
const NS_OID = Buffer.from('6ba7b8129dad11d180b400c04fd430c8', 'hex');
export function uuid5(name) {
  const b = crypto.createHash('sha1').update(NS_OID).update(Buffer.from(name, 'utf8')).digest().subarray(0, 16);
  b[6] = (b[6] & 0x0f) | 0x50; b[8] = (b[8] & 0x3f) | 0x80;
  const x = b.toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
// amount in positive chunks of at most chunkSize, at most maxEntries of them (larger chunks past that)
export function _pending_chunks(amount, chunkSize, maxEntries = PENDING_MAX_ENTRIES) {
  if (amount <= 0) return [];
  const step = Math.max(1, chunkSize, Math.ceil(amount / maxEntries)), n = Math.ceil(amount / step);
  return [...Array(n - 1).fill(step), amount - step * (n - 1)];
}
export const _is_pending_active = (e) => isDict(e) && (e[K_DELTA] ?? 0) > 0 && e[K_BALANCE] === -1;
export const _is_pending_placeholder = (e) => isDict(e) && (e[K_ENTRY] ?? 0) === 0 && (e[K_DELTA] ?? 0) === 0 && (e[K_BALANCE] ?? 0) === 0;
// The ScriptBankLedger pending queue ($0x92a8e532) set in place so its active chunks sum to target -> [text, entries].
// At 0 the completed entries stay (or the game's all-zero placeholder when none are left). Raising an active queue that
// sums to the old amount keeps it whole and adds chunks when they fit in PENDING_MAX_ENTRIES; otherwise the active
// chunks are written again, with as many completed entries kept as fit.
export function _ledger_set_pending(txt, target, chunkSize, pendInfo) {
  const fl = _fl();
  let arrS, arrE, rawEls;
  try {
    [arrS, arrE] = fl.walk(txt, '$0x24d043f2', fl.key(SEC_LEDGER), '$0x45a134ec', LEDGER_PENDING);
    rawEls = fl.elements(txt, arrS).map(([a, z]) => txt.slice(a, z));
  } catch (e) {
    if (e instanceof fl.FeatureError) throw new SaveError('ledger_not_found');
    throw e;
  }
  const innerS = arrS + 1, e = arrE - 1;
  const nonActive = rawEls.filter((raw) => { const ent = loads(raw); return !_is_pending_active(ent) && !_is_pending_placeholder(ent); });
  if (target === 0) {
    const body = nonActive.length ? nonActive.slice(-PENDING_MAX_ENTRIES).join(',') : PENDING_ZERO_ENTRY;
    return [txt.slice(0, innerS) + body + txt.slice(e), 0];
  }
  const existing = pendInfo.active || [], existingSum = sum(existing.map((x) => x[K_DELTA]));
  const nextId = (pendInfo.max_entry ?? 0) + 1, ownerId = pendInfo.owner ?? OWNER_IDS[0];
  let keepRaw = null, rem = target, chunks = [];
  if (existing.length && target > existingSum && existingSum === (pendInfo.old ?? -1)) {
    const extra = _pending_chunks(target - existingSum, chunkSize, PENDING_MAX_ENTRIES);
    if (rawEls.length + extra.length <= PENDING_MAX_ENTRIES && extra.every((c) => c <= chunkSize)) {
      keepRaw = txt.slice(innerS, e);           // the whole queue as it is, completed entries and placeholders too
      chunks = extra; rem = 0;
    }
  }
  if (rem) {
    chunks = _pending_chunks(target, chunkSize, PENDING_MAX_ENTRIES);
    const keepHist = chunks.length < PENDING_MAX_ENTRIES ? nonActive.slice(-(PENDING_MAX_ENTRIES - chunks.length)) : [];
    if (keepHist.length) keepRaw = keepHist.join(',');
  }
  const added = chunks.map((amt, k) => {
    const eid = nextId + k;
    return _pending_entry_bytes(eid, ownerId, amt, uuid5(`save-garage:pending:${eid}:${amt}:${k}`));
  });
  const body = keepRaw && added.length ? `${keepRaw},${added.join(',')}` : (keepRaw || added.join(','));
  const count = (!rem ? existing.length : 0) + added.length;
  return [txt.slice(0, innerS) + body + txt.slice(e), count];
}

const _boxOf = (v, r, cap, foreign = false) => {
  const rows = _children(v, r).filter((c) => v.item[c] === MONEY_CAT), m = rows.length ? rows[0] : null;
  return { box: v.item[r], box_row: r, money_row: m, rows, qty: sum(rows.map((c) => v.qty[c])), first: m !== null ? v.qty[m] : 0, cap, foreign };
};
// The money boxes under an account [{box, box_row, money_row, rows, qty, first, cap, foreign}], or null without it.
// foreign: a Family Savings box under checking, which the game doesn't spend from.
export function _account(v, kind) {
  const [rootItem, table] = ACCOUNTS[kind], ri = v.item.indexOf(rootItem);
  if (ri < 0) return null;
  const caps = new Map(table.map(([box, , cap]) => [box, cap]));
  return _children(v, ri).filter((r) => v.slot[r] === BOX_SLOT)
    .map((r) => _boxOf(v, r, caps.has(v.item[r]) ? caps.get(v.item[r]) : null, kind === 'bank' && SAVINGS_BOXES.has(v.item[r])));
}
// The safehouse stash's boxes under property_storage, each up to $20,000, or null without any. Savit, PC: a box whose
// money is in another slot than slotid_currency_cash_20000 (small amounts the stash stat doesn't count) is left out, so
// the total is what moneyownednowstash holds.
export function _stash(v) {
  const pi = v.item.indexOf(PROPERTY_STORAGE);
  if (pi < 0) return null;
  const out = _children(v, pi).filter((r) => v.slot[r] === BOX_SLOT).map((r) => _boxOf(v, r, CASH_MAX))
    .filter((x) => x.rows.every((c) => v.slot[c] === CASH_SLOT));
  for (const x of out) x.cap = Math.max(CASH_MAX, x.first);
  return out.length ? out : null;
}
// BuckMe pending (0x72151ac3 under slotid_banks): currency_cash right under it, no boxes; null without it
export function _pending(v) {
  const root = v.item.findIndex((it, r) => it === PENDING_ACCOUNT && v.slot[r] === BANKS_SLOT);
  if (root < 0) return null;
  const rows = _children(v, root).filter((c) => v.item[c] === MONEY_CAT), m = rows.length ? rows[0] : null;
  return { root_row: root, rows, money_row: m, qty: sum(rows.map((c) => v.qty[c])) };
}
// Savit, PC: the wallet box, when the character has one
export function _wallet_box(v) {
  const r = v.item.findIndex((it, k) => it === WALLET_ACCOUNT && v.slot[k] === BANKS_SLOT);
  if (r < 0) return null;
  const c = _children(v, r).find((k) => v.slot[k] === BOX_SLOT);
  return c === undefined ? null : _boxOf(v, c, CASH_MAX);
}
// {box: capacity} of checking's own boxes the save has: the known capacity, or what the box holds when more
export function _checking_caps(boxes) {
  const caps = new Map();
  for (const [box, , cap] of CHECKING_BOXES) {
    const held = boxes.filter((x) => x.box === box).map((x) => x.first);
    if (held.length) caps.set(box, Math.max(cap, ...held));
  }
  return caps;
}
// checking within its own boxes (what shops spend from): their first rows and any other box as it is
export const _own_limit = (boxes) => sum([..._checking_caps(boxes).values()]) + sum(boxes.filter((x) => x.cap === null && !x.foreign).map((x) => x.qty));
export function _stack_count(boxes) {
  const stack = boxes.find((x) => x.box === STACK_BOX);
  return stack ? Math.max(0, stack.rows.length - 1) : 0;
}
export const _box_limit = (boxes) => _own_limit(boxes) + STACK_MAX * _stack_count(boxes);
// how many new 85,000 stacks fit (Items entries left above the reserve, less the rows the own boxes still need); null
// without the 85,000 box (the game adds it later in the story, and it is never added here)
export function _new_stacks(boxes, itemsN) {
  if (!boxes.some((x) => x.box === STACK_BOX)) return null;
  let need = 0;
  for (const box of _checking_caps(boxes).keys()) for (const x of boxes) if (x.box === box && x.money_row === null) need++;
  return Math.max(0, ITEM_LIMIT - ITEM_RESERVE - itemsN - need);
}
// The most an account can hold. Checking (scan's maxStacks): its own boxes and stacks, plus 85,000 for each stack that
// still fits, at most STACK_CAP stacks and BANK_CEILING. Savings: every box it can have (missing ones are added).
export function _limit(kind, boxes, itemsN = 0) {
  if (kind === 'bank') {
    const have = _stack_count(boxes);
    let lim = _own_limit(boxes) + STACK_MAX * Math.min(have, STACK_CAP);
    let n = _new_stacks(boxes, itemsN);
    if (n) {
      n = Math.min(n, Math.max(0, STACK_CAP - have));
      lim = Math.max(Math.min(lim + STACK_MAX * n, BANK_CEILING), lim);
    }
    return lim;
  }
  return sum(ACCOUNTS[kind][1].map(([, , cap]) => cap)) + sum(boxes.filter((x) => x.cap === null).map((x) => x.qty));
}
// Savit: whose inventory it is, from its id
function _character(inv) {
  const x = isDict(inv) ? inv['$0x3e226822'] : undefined, raw = isDict(x) ? x.$data : x;
  const id = typeof raw === 'string' ? parseInt(raw, 16) >>> 0 : n32(raw ?? 0);
  return id === OWNER_IDS[0] ? 'lucia' : id === OWNER_IDS[1] ? 'jason' : null;
}

// What money a save holds, from its section texts {inv, stat, ledger (or null)}: items [{inv, idx, type, kind, value,
// max, ...}] (kind: bank, savings, pending, stash, cash or other), the money stats, the ledgers and the pending queue.
// Savit adds each item's character (lucia, jason or null) and the PC's emptied wallet (kind cash, empty, wallet).
export function scan_texts(texts) {
  const invs = invList(texts.inv), items = [], pendQty = {};
  for (let n = 0; n < invs.length; n++) {
    const v = _inventory(texts.inv, n);
    if (!v.qty.length) continue;
    const who = _character(invs[n]), seen = new Set();
    for (const kind of ['bank', 'savings']) {
      const boxes = _account(v, kind), rows = (boxes || []).filter((x) => x.money_row !== null).map((x) => x.money_row);
      const emptyBank = kind === 'bank' && !rows.length && Boolean(boxes?.length) && _own_limit(boxes) > 0;
      if (!rows.length && !emptyBank) continue;
      for (const x of boxes) for (const r of x.rows) seen.add(r);
      let idx, typ;
      if (emptyBank) {
        const firstOwn = boxes.find((x) => x.cap !== null);
        idx = firstOwn.box_row; typ = CHECKING_BOXES.find(([b]) => b === firstOwn.box)[1];
      } else { idx = rows[0]; typ = v.slot[rows[0]]; }
      const item = { inv: n, idx, type: typ, kind, value: sum(boxes.map((x) => x.qty)), max: kind === 'bank' ? _own_limit(boxes) : _limit(kind, boxes, v.items_n) };
      if (emptyBank) { item.empty = true; item.experimental = true; }
      if (kind === 'bank') {       // value: what the BuckMe app shows; spendable: all but stuck, the Family Savings boxes
        item.maxStacks = _limit(kind, boxes, v.items_n);
        item.spendable = sum(boxes.filter((x) => !x.foreign).map((x) => x.qty));
        item.stuck = item.value - item.spendable;
        item.boxMax = _box_limit(boxes);
        item.stacks = sum(boxes.filter((x) => x.box === STACK_BOX).map((x) => Math.max(0, x.rows.length - 1)));
        item.stackCap = STACK_CAP;
        const have = CHECKING_BOXES.map(([box], i) => (boxes.some((x) => x.box === box) ? i : -1)).filter((i) => i >= 0);
        item.tier = have.length ? TIERS[Math.max(...have)] : null;
        item.extraRows = sum(boxes.filter((x) => x.cap !== null && x.box !== STACK_BOX).map((x) => Math.max(0, x.rows.length - 1)));
        const foreign = boxes.filter((x) => x.foreign), caps = new Map(ACCOUNTS.savings[1].map(([box, , cap]) => [box, cap]));
        item.foreignBoxes = foreign.length;
        item.extraLimit = sum(foreign.map((x) => caps.get(x.box) || 0));
      }
      item.character = who;
      items.push(item);
    }
    const bankIt = items.find((x) => x.inv === n && x.kind === 'bank'), pend = _pending(v);
    if (pend) { for (const r of pend.rows) seen.add(r); pendQty[n] = pend.qty; }
    if (pend && bankIt) {
      const chunk = Math.max(1, Math.floor(bankIt.max / 2)), cap = Math.min(BANK_CEILING, chunk * PENDING_MAX_ENTRIES);
      items.push({ inv: n, idx: pend.money_row !== null ? pend.money_row : pend.root_row, type: pend.money_row !== null ? v.slot[pend.money_row] : PENDING_SLOT,
        kind: 'pending', value: pend.qty, max: cap, chunkSize: chunk, maxEntries: PENDING_MAX_ENTRIES, entries: 0,
        // 1.52.0, experimental: with stacks a change may queue up to BANK_CEILING, in chunks past half the BuckMe limit
        maxStacks: Math.max(cap, BANK_CEILING), empty: pend.money_row === null, experimental: true,
        tested: true, character: who });         // tested on a PS5 (1.43): BuckMe showed it pending and the game paid it in
    }
    const sboxes = _stash(v);
    if (sboxes) {
      for (const x of sboxes) for (const r of x.rows) seen.add(r);
      const srows = sboxes.filter((x) => x.money_row !== null).map((x) => x.money_row);
      items.push({ inv: n, idx: srows.length ? srows[0] : sboxes[0].box_row, type: srows.length ? v.slot[srows[0]] : CASH_SLOT, kind: 'stash',
        value: sum(sboxes.map((x) => x.qty)), max: sum(sboxes.map((x) => x.cap)), boxes: sboxes.length, empty: !srows.length, experimental: true, character: who });
    }
    let cash = false;
    v.qty.forEach((q, k) => {
      if (v.item[k] !== MONEY_CAT || seen.has(k)) return;
      const isCash = v.slot[k] === CASH_SLOT; cash ||= isCash;
      items.push({ inv: n, idx: k, type: v.slot[k], kind: isCash ? 'cash' : 'other', value: q, ...(isCash ? { max: CASH_MAX } : {}), character: who });
    });
    const w = cash ? null : _wallet_box(v);             // Savit, PC: an emptied wallet
    if (w && w.money_row === null) items.push({ inv: n, idx: w.box_row, type: CASH_SLOT, kind: 'cash', value: 0, max: CASH_MAX, empty: true, experimental: true, wallet: true, character: who });
  }
  items.sort((a, b) => a.inv - b.inv || a.idx - b.idx);
  const root = loads(texts.stat)['$0x7a47cb05']['$0x0635cbd9'], st = root['$0x97232209'];
  const stats = st['$0x450ce2f0'].$data, ids = st['$0x92f37a48'].$data, chars = st['$0x46be9d78'].$data;
  const statNames = _data(root[K_STAT_NAMES]), bases = money_bases(statNames);
  const cashStat = [1, 2].map((owner) => { const i = ids.findIndex((sid, k) => sid === bases.cash && chars[k] === owner); return i >= 0 && i < stats.length ? stats[i] : null; });
  const info = { items, stats, statIds: ids, statChars: chars, statBases: bases, statStashBase: stash_base(statNames), statCash: cashStat,
    ledger: null, savings: null, ledgers: {}, ledger_last: null, pending_ledger: null, pending_qty: pendQty };
  let book = null;
  try { book = loads(texts.ledger)['$0x24d043f2']['$0x6296c122']['$0x45a134ec']; } catch { /* no ledger */ }
  if (isDict(book)) {
    try {
      const list = book[LEDGER_CHECKING] || [];
      for (const l of list) info.ledgers[n32(l[K_OWNER]) - OWNER_IDS[0]] = { entry: l[K_ENTRY], amount: l[K_DELTA], balance: l[K_BALANCE] };
      info.ledger = info.ledgers[0] ?? null;
      const both = list.filter((l) => OWNER_IDS.includes(n32(l[K_OWNER])));
      if (both.length) {                                // one running balance for the shared account: the newest entry of either
        const l = both.reduce((a, b) => (b[K_ENTRY] > a[K_ENTRY] ? b : a));
        info.ledger_last = { entry: l[K_ENTRY], amount: l[K_DELTA], balance: l[K_BALANCE], owner: l[K_OWNER] };
      }
    } catch { /* as Save Garage: a ledger it can't read is left alone */ }
    try {
      const sav = book[LEDGER_SAVINGS] || [];
      if (sav.length) { const l = sav[sav.length - 1]; info.savings = { entry: l[K_ENTRY], amount: l[K_DELTA], balance: l[K_BALANCE] }; }
    } catch { /* as above */ }
    if (Array.isArray(book[LEDGER_PENDING])) {
      const rawPend = book[LEDGER_PENDING], active = rawPend.filter(_is_pending_active);
      let maxEid = 0;
      for (const k of [LEDGER_PENDING, LEDGER_CHECKING, LEDGER_SAVINGS]) for (const l of Array.isArray(book[k]) ? book[k] : []) if (isDict(l)) maxEid = Math.max(maxEid, Number(l[K_ENTRY] ?? 0));
      info.pending_ledger = { active, total: rawPend.length, max_entry: maxEid, owner: info.ledger_last?.owner ?? OWNER_IDS[0] };
      for (const x of items) if (x.kind === 'pending') x.entries = active.length;
    }
  }
  if (info.pending_ledger === null) {                   // without the queue in ScriptBankLedger, pending can't clear
    for (let i = items.length - 1; i >= 0; i--) if (items[i].kind === 'pending') items.splice(i, 1);
  }
  return info;
}
const _ledgerText = (ents, secs) => { try { return secs[_sec(ents, SEC_LEDGER)]; } catch { return null; } };
export function scan(b) {
  const { ents, secs } = _load(b);
  return scan_texts({ inv: secs[_sec(ents, SEC_INV)], stat: secs[_sec(ents, SEC_STAT)], ledger: _ledgerText(ents, secs) });
}
export const same_item = (item, change) => (item.src ?? 'inv') === (change.src ?? 'inv') && item.inv === change.inv && item.idx === change.idx;

// An account's total set to target: existing boxes first, then new boxes smallest first. Checking fills only its own
// boxes, in the game's order, and gets none new; boxes under it that aren't its own are emptied.
export function _set_account(txt, nth, kind, target) {
  const [rootItem, table] = ACCOUNTS[kind];
  const boxes = _account(_inventory(txt, nth), kind);
  let left = target - sum(boxes.filter((x) => x.cap === null && !x.foreign).map((x) => x.qty));
  if (left < 0) throw new SaveError('out_of_range');
  let v = _inventory(txt, nth);
  const zero = new Map();
  for (const x of boxes) if (x.foreign) for (const r of x.rows) if (v.qty[r]) zero.set(r, [v.qty[r], 0]);
  const own = kind === 'bank' ? _checking_caps(boxes) : null;
  let need = 0, rem = left;
  for (const [box, , cap0] of table) {
    if (own && !own.has(box)) continue;
    const cap = own ? own.get(box) : cap0, amount = Math.min(cap, rem); rem -= amount;
    const cur = boxes.find((x) => x.box === box);
    if (amount && (!cur || cur.money_row === null)) need += cur ? 1 : 2;
  }
  if (item_over(v.items_n, need)) throw _item_limit(nth, v.items_n, need);
  if (own) {    // only a box's first row is spent: extra rows under an own box (not the 85,000 box's stacks) are emptied
    for (const x of boxes) if (own.has(x.box) && x.box !== STACK_BOX) for (const r of x.rows.slice(1)) if (v.qty[r]) zero.set(r, [v.qty[r], 0]);
  }
  if (zero.size) txt = _set_many(txt, _qty_span(txt, nth), zero);
  for (const [box, slot, cap0] of table) {
    if (own && !own.has(box)) continue;         // the game adds checking's boxes as the story raises the limit
    const cap = own ? own.get(box) : cap0, amount = Math.min(cap, left); left -= amount;
    v = _inventory(txt, nth);
    const cur = _account(v, kind).find((x) => x.box === box);
    if (cur && cur.money_row !== null) {
      if (cur.first !== amount) txt = _set(txt, _qty_span(txt, nth), cur.money_row, cur.first, amount);
      continue;
    }
    if (!amount) continue;
    let boxGuid, rootIdx, boxIdx;
    if (cur) boxGuid = v.guid[cur.box_row];
    else {
      [txt, rootIdx] = _parent_index(txt, nth, v.guid[v.item.indexOf(rootItem)]);
      [txt, , boxGuid] = _add_row(txt, nth, _inventory(txt, nth), rootIdx, box, BOX_SLOT, 1);
    }
    [txt, boxIdx] = _parent_index(txt, nth, boxGuid);
    [txt] = _add_row(txt, nth, _inventory(txt, nth), boxIdx, MONEY_CAT, slot, amount);
  }
  if (kind === 'bank') [txt, left] = _fill_stacks(txt, nth, left);
  if (left) throw new SaveError('out_of_range');
  return txt;
}
// The stash set to target: existing money rows first, then the other boxes (the one game-written saves fill first),
// $20,000 each. Never adds boxes.
export function _set_stash(txt, nth, target) {
  const v = _inventory(txt, nth), boxes = _stash(v);
  if (!boxes) throw new SaveError('layout_changed');
  if (target > sum(boxes.map((x) => x.cap))) throw new SaveError('out_of_range');
  const ordered = [...boxes.filter((x) => x.money_row !== null), ...boxes.filter((x) => x.money_row === null && x.box === STASH_PREFERRED_BOX),
    ...boxes.filter((x) => x.money_row === null && x.box !== STASH_PREFERRED_BOX)];
  let need = 0, rem = target;
  for (const x of ordered) { const amount = Math.min(x.cap, rem); rem -= amount; if (amount && x.money_row === null) need++; }
  if (item_over(v.items_n, need)) throw _item_limit(nth, v.items_n, need);
  const zero = new Map();
  for (const x of boxes) for (const r of x.rows.slice(1)) if (v.qty[r]) zero.set(r, [v.qty[r], 0]);
  if (zero.size) txt = _set_many(txt, _qty_span(txt, nth), zero);
  let left = target;
  for (const x of ordered) {
    const amount = Math.min(x.cap, left); left -= amount;
    const v2 = _inventory(txt, nth), cur = (_stash(v2) || []).find((y) => y.box_row === x.box_row);
    if (!cur) throw new SaveError('layout_changed');
    if (cur.money_row !== null) {
      if (cur.first !== amount) txt = _set(txt, _qty_span(txt, nth), cur.money_row, cur.first, amount);
      continue;
    }
    if (!amount) continue;
    let boxIdx;
    [txt, boxIdx] = _parent_index(txt, nth, v2.guid[cur.box_row]);
    [txt] = _add_row(txt, nth, _inventory(txt, nth), boxIdx, MONEY_CAT, CASH_SLOT, amount);
  }
  if (left) throw new SaveError('out_of_range');
  return txt;
}
// BuckMe pending set to target in one currency_cash row at slotid_currency (added under 0x72151ac3 when empty)
export function _set_pending(txt, nth, target) {
  const v = _inventory(txt, nth), pend = _pending(v);
  if (!pend) throw new SaveError('layout_changed');
  const zero = new Map();
  for (const r of pend.rows.slice(1)) if (v.qty[r]) zero.set(r, [v.qty[r], 0]);
  if (zero.size) txt = _set_many(txt, _qty_span(txt, nth), zero);
  if (pend.money_row !== null) {
    const cur = v.qty[pend.money_row];
    if (cur !== target) txt = _set(txt, _qty_span(txt, nth), pend.money_row, cur, target);
    return txt;
  }
  if (!target) return txt;
  if (item_over(v.items_n, 1)) throw _item_limit(nth, v.items_n, 1);
  let rootIdx;
  [txt, rootIdx] = _parent_index(txt, nth, v.guid[pend.root_row]);
  [txt] = _add_row(txt, nth, _inventory(txt, nth), rootIdx, MONEY_CAT, PENDING_SLOT, target);
  return txt;
}
// Savit, PC: cash back into an emptied wallet, as a new money row in its box
export function _set_wallet(txt, nth, target) {
  const v = _inventory(txt, nth), w = _wallet_box(v);
  if (!w || w.money_row !== null) throw new SaveError('layout_changed');
  if (target > CASH_MAX) throw new SaveError('out_of_range');
  if (!target) return txt;
  if (item_over(v.items_n, 1)) throw _item_limit(nth, v.items_n, 1);
  let boxIdx;
  [txt, boxIdx] = _parent_index(txt, nth, v.guid[w.box_row]);
  [txt] = _add_row(txt, nth, _inventory(txt, nth), boxIdx, MONEY_CAT, CASH_SLOT, target);
  return txt;
}
// The Family Savings boxes versions before 1.24 put under checking, taken out with their money rows (GitHub issue
// #19): the game counts every box under an account in its limit, an empty one too. Only empty boxes go (setting the
// bank first moves their money out) -> [text, the boxes taken out].
export function _remove_foreign(txt, nth) {
  const v = _inventory(txt, nth), boxes = (_account(v, 'bank') || []).filter((x) => x.foreign);
  if (!boxes.length) return [txt, []];
  if (boxes.some((x) => x.rows.some((r) => v.qty[r]))) throw new SaveError('verify_failed');
  for (const x of boxes) {
    const kids = _children(v, x.box_row);
    if (kids.some((r) => !x.rows.includes(r))) throw new SaveError('layout_changed');   // only its money rows may hang under a box
  }
  const rows = [...boxes.map((x) => x.box_row), ...boxes.flatMap((x) => x.rows)];
  return [_remove_rows(txt, nth, rows), boxes];
}
// What is left into checking's extra 85,000 stacks: the rows after the box's first (emptied when nothing is left), then
// new rows under the box -> [text, what still didn't fit]
export function _fill_stacks(txt, nth, left) {
  const v = _inventory(txt, nth), stack = (_account(v, 'bank') || []).find((x) => x.box === STACK_BOX);
  if (!stack) return [txt, left];
  const changes = new Map();
  for (const r of stack.rows.slice(1)) {
    const amount = Math.min(STACK_MAX, left); left -= amount;
    if (v.qty[r] !== amount) changes.set(r, [v.qty[r], amount]);
  }
  if (changes.size) txt = _set_many(txt, _qty_span(txt, nth), changes);
  const n = Math.ceil(left / STACK_MAX);
  if (n <= 0) return [txt, left];
  if (_inventory(txt, nth).items_n + n > ITEM_LIMIT - ITEM_RESERVE) return [txt, left];
  let boxIdx;
  [txt, boxIdx] = _parent_index(txt, nth, v.guid[stack.box_row]);
  const amounts = [...Array(n - 1).fill(STACK_MAX), left - STACK_MAX * (n - 1)];
  return [_add_rows(txt, nth, _inventory(txt, nth), boxIdx, MONEY_CAT, STACK_SLOT, amounts), 0];
}
// Python's int(round(x)): halves to even
const roundInt = (x) => { const f = Math.floor(x), d = x - f; return d > 0.5 ? f + 1 : d < 0.5 ? f : f % 2 === 0 ? f : f + 1; };

// changes: [{inv, idx, value (old), newValue, stacks?, repair?}] applied to the section texts {inv, stat, ledger} in
// place -> log. Values above the limit are written as the limit ('max', or with stacks 'maxStacks'). A lower bank
// balance is always allowed and empties the stacks it no longer needs. repair (bank only) also takes out the Family
// Savings boxes an old version put under the bank (_remove_foreign). The money stats are the protagonist's own rows
// (owner inv + 1); a stat two changes keep in step (274: cash and bank) goes from what the first one left.
export function patch_texts(texts, changes) {
  const info = scan_texts(texts), log = [];
  const ids = info.statIds, chars = info.statChars, vals = [...info.stats], bases = info.statBases;
  const stat = (si, nw) => { texts.stat = _set(texts.stat, _stat_span(texts.stat), si, vals[si], nw); vals[si] = nw; };
  const own_rows = (base, inv) => (base === null || base === undefined ? [] : ids.map((sid, si) => (sid === base && chars[si] === inv + 1 ? si : -1)).filter((si) => si >= 0));
  const isAccount = (ch) => { const it = info.items.find((x) => same_item(x, ch)); return it !== undefined && (Object.hasOwn(ACCOUNTS, it.kind) || it.kind === 'stash' || it.kind === 'pending'); };
  // checking and pending as they are: the game counts pending in 262 and 274, and checking's own boxes (not stuck money)
  const bankNow = new Map(info.items.filter((x) => x.kind === 'bank').map((x) => [x.inv, [x.value, x.spendable ?? x.value, x.max ?? x.value]]));
  const pendNow = new Map(Object.entries(info.pending_qty || {}).map(([k, q]) => [Number(k), q]));
  const repaired = (it) => {
    let gone;
    [texts.inv, gone] = _remove_foreign(texts.inv, it.inv);
    if (gone.length) log.push({ what: 'inventory', kind: 'bank_repair', inv: it.inv, from: it.extraLimit ?? 0, to: 0, label: 'BuckMe limit fixed', boxes: gone.length });
  };
  // A cash change names its row by index, as read; an account change finds its boxes itself and can take rows out (the
  // repair), which moves the rows after them, so accounts go last.
  for (const ch of [...changes].sort((a, b) => isAccount(a) - isAccount(b))) {
    const it = info.items.find((x) => same_item(x, ch));
    if (!it || it.value !== ch.value) throw new SaveError('stale_item');
    const stacks = ch.stacks ?? false, repair = ch.repair ?? false;
    if (typeof stacks !== 'boolean' || typeof repair !== 'boolean' || (repair && it.kind !== 'bank')) throw new SaveError('bad_request');
    let nv = roundInt(Number(ch.newValue));
    if (!(nv >= 0 && nv <= 2147483647)) throw new SaveError('out_of_range');
    let lim = it.max ?? nv;
    if (stacks) lim = it.maxStacks ?? lim;
    nv = Math.min(nv, lim);
    const old = it.value;
    if (nv === old && !it.stuck) {          // same total; money the game can't spend would still have to move
      if (repair) repaired(it);
      continue;
    }
    if (Object.hasOwn(ACCOUNTS, it.kind)) {
      texts.inv = _set_account(texts.inv, it.inv, it.kind, nv);
      if (repair) repaired(it);
    } else if (it.kind === 'stash') texts.inv = _set_stash(texts.inv, it.inv, nv);
    else if (it.kind === 'pending') {
      if (info.pending_ledger === null) throw new SaveError('ledger_not_found');
      texts.inv = _set_pending(texts.inv, it.inv, nv);
    } else if (it.wallet) texts.inv = _set_wallet(texts.inv, it.inv, nv);
    else texts.inv = _set(texts.inv, _qty_span(texts.inv, it.inv), it.idx, old, nv);
    log.push({ what: 'inventory', kind: it.kind, inv: it.inv, from: old, to: nv });
    if (it.kind === 'bank') {
      const spend = it.spendable ?? old, pCur = pendNow.get(it.inv) || 0;
      let bankBasis = null;
      for (const si of own_rows(bases.checking, it.inv)) {
        const x = vals[si];
        const basis = x === spend + pCur ? spend : x === old + pCur ? old : x === spend ? spend : x === old ? old : null;
        if (basis === null) continue;
        bankBasis = basis;
        stat(si, x - basis + nv); log.push({ what: 'stat_bank' });
      }
      for (const si of own_rows(bases.combined, it.inv)) {
        if (vals[si] < spend) continue;
        const basis = bankBasis !== null ? bankBasis : vals[si] >= old + pCur ? old : spend;
        if (vals[si] >= basis) { stat(si, vals[si] - basis + nv); log.push({ what: 'stat_bank' }); }
      }
      bankNow.set(it.inv, [nv, nv, it.max ?? nv]);
      const led = info.ledger_last;
      if (led) {      // the newest entry's balance is checking (one shared account); also mends older inventory-only edits
        texts.ledger = _ledger_set(texts.ledger, LEDGER_CHECKING, led.entry, led.amount, led.balance, led.amount + nv - led.balance, nv);
        log.push({ what: 'ledger' });
      } else log.push({ what: 'ledger_skipped' });
    } else if (it.kind === 'pending') {
      const [bOld, bSpend, bMax] = bankNow.get(it.inv) || [0, 0, 0], expected = new Set([bOld + old, bSpend + old, bMax + old]);
      let moved = false;
      for (const si of own_rows(bases.checking, it.inv)) {
        if (expected.has(vals[si]) && vals[si] >= old) { stat(si, vals[si] - old + nv); moved = true; log.push({ what: 'stat_pending' }); }
      }
      if (moved) for (const si of own_rows(bases.combined, it.inv)) if (vals[si] >= old) { stat(si, vals[si] - old + nv); log.push({ what: 'stat_pending' }); }
      pendNow.set(it.inv, nv);
      let nEnt;
      [texts.ledger, nEnt] = _ledger_set_pending(texts.ledger, nv, it.chunkSize ?? 1, { ...info.pending_ledger, old });
      log.push({ what: 'pending_ledger', entries: nEnt });
    } else if (it.kind === 'savings') {
      ids.forEach((sid, si) => { if (sid === bases.savings && vals[si] === old) { stat(si, nv); log.push({ what: 'stat_savings' }); } });
      const sav = info.savings;
      if (sav) {
        texts.ledger = _ledger_set(texts.ledger, LEDGER_SAVINGS, sav.entry, sav.amount, sav.balance, sav.amount + nv - sav.balance, nv);
        log.push({ what: 'savings_ledger' });
      }
    } else if (it.kind === 'stash') {
      const sbase = info.statStashBase;
      for (const invI of [0, 1]) {
        let moved = false;
        for (const si of own_rows(sbase, invI)) if (vals[si] === old) { stat(si, nv); moved = true; log.push({ what: 'stat_stash' }); }
        if (moved) for (const si of own_rows(bases.combined, invI)) if (vals[si] >= old) { stat(si, vals[si] - old + nv); log.push({ what: 'stat_stash' }); }
      }
    } else if (it.kind === 'cash') {        // this protagonist's cash stat, never the other's (they can hold the same amount)
      let moved = false;
      for (const si of own_rows(bases.cash, it.inv)) if (vals[si] === old) { stat(si, nv); moved = true; log.push({ what: 'stat_cash' }); }
      if (moved) for (const si of own_rows(bases.combined, it.inv)) if (vals[si] >= old) { stat(si, vals[si] - old + nv); log.push({ what: 'stat_cash' }); }
    }
  }
  return log;
}
// patch on save bytes -> [new bytes, log]
export function patch(b, changes) {
  const { ents, secs, gaps, head, tail } = _load(b);
  const iInv = _sec(ents, SEC_INV), iStat = _sec(ents, SEC_STAT);
  let iLed = -1;
  try { iLed = _sec(ents, SEC_LEDGER); } catch { /* none */ }
  const texts = { inv: secs[iInv], stat: secs[iStat], ledger: iLed >= 0 ? secs[iLed] : null };
  const log = patch_texts(texts, changes);
  secs[iInv] = texts.inv; secs[iStat] = texts.stat;
  if (iLed >= 0) secs[iLed] = texts.ledger;
  return [_rebuild(head, ents, secs, gaps, tail, b.length), log];
}

export { pint };
