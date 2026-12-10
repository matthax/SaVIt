// Port of NotHGM/save-garage engine/money.py (GPL-3.0, with the additional terms in NOTICE): the JSAV container, the
// inventory rows and the item budget the other modules build on. Savit's own money edits (scan, patch) are in
// lib/money.mjs; this file keeps money.py's helper names so the feature modules port line for line.
import { joaat as joaatBuf } from '../codec.mjs';
import { createRequire } from 'node:module';
import { index, rindex, loads, pint, big, u32 } from './py.mjs';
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

export { pint };
