// Port of NotHGM/save-garage engine/featurelib.py (GPL-3.0, with the additional terms in NOTICE): shared helpers for
// the feature modules. Nothing re-serialises JSON: every change is a splice into the section's original text.
import * as money from './money.mjs';
import * as savedit from './savedit.mjs';
import { loads, f32, M32, u32 } from './py.mjs';

export { M32 };
export const joaat = money.joaat;
export const CODE = '$0x7a47cb05';
export const STATS = 0x0635cbd9;
export const INVENTORY = 0xd3f59a5e;
export const STORY = 'story000';

// Raised with a short machine code (stale_item, layout_changed, not_allowed, ...); .detail says what it was about.
export class FeatureError extends money.SaveError {}

const hex8 = (n) => (n >>> 0).toString(16).padStart(8, '0');
// 'NameHashes' -> '$0x872289a1' (exact-case joaat), or a hash -> '$0x%08x'
export const key = (name) => `$0x${hex8(typeof name === 'string' ? joaat(name) : u32(name))}`;
// name or int -> 32-bit hash ('0x..' strings are read as hex)
export const h = (x) => (typeof x === 'string' ? (x.startsWith('0x') ? parseInt(x, 16) >>> 0 : joaat(x)) : u32(x));
export const hexid = (x) => hex8(u32(x));
export { f32 };
export function pct32(count, total) {
  if (!total) return 0.0;
  return f32(f32(Math.min(count, total) / total) * 100.0);
}

// A decrypted JSAV split into sections (latin1 strings); edit with setText and call build() for the new Buffer.
export class Save {
  constructor(b) {
    this.orig = b;
    Object.assign(this, money._load(b));
  }
  index(secHash) { return money._sec(this.ents, secHash); }
  text(secHash) { return this.secs[this.index(secHash)]; }
  set_text(secHash, txt) { this.secs[this.index(secHash)] = txt; }
  has(secHash) { return this.ents.some((e) => e[0] === secHash >>> 0); }
  build() { return money._rebuild(this.head, this.ents.map((e) => [...e]), [...this.secs], this.gaps, this.tail, this.orig.length); }
}

// parsed section payload with the code wrapper removed
export const payload = (secTxt, secHash) => loads(secTxt)[CODE][key(secHash)];

// ---- in-place JSON scanner (compact JSON as the game writes it); t is a latin1 string ----
function stringEnd(t, i) {
  const start = i + 1; let j = start;
  for (;;) {
    j = t.indexOf('"', j);
    if (j < 0) throw new RangeError('unterminated string');
    let k = j; while (k > start && t[k - 1] === '\\') k--;
    if ((j - k) % 2 === 0) return j + 1;
    j++;
  }
}
const STRUCTURAL = /"[^"\\]*(?:\\.[^"\\]*)*"|"|[{}[\]]/gs;
// index just past the JSON value starting at i
export function value_end(t, i) {
  const c = t[i];
  if (c === '"') return stringEnd(t, i);
  if (c === '{' || c === '[') {
    let depth = 0;
    for (;;) {
      STRUCTURAL.lastIndex = i;
      const m = STRUCTURAL.exec(t);
      if (!m) throw new RangeError('unterminated value');
      i = m.index;
      const ch = t[i];
      if (ch === '"') { if (m[0].length < 2) throw new RangeError('unterminated string'); i += m[0].length; continue; }
      if (ch === '{' || ch === '[') depth++;
      else if (--depth === 0) return i + 1;
      i++;
    }
  }
  let j = i;
  while (j < t.length && !',}]'.includes(t[j])) j++;
  if (j === i) throw new FeatureError('layout_changed');
  return j;
}
// [[key, valueStart, valueEnd]] of the object at t[i] === '{'
export function members(t, i) {
  if (t[i] !== '{') throw new FeatureError('layout_changed');
  const out = []; i++;
  if (t[i] === '}') return out;
  for (;;) {
    if (t[i] !== '"') throw new FeatureError('layout_changed');
    const ke = stringEnd(t, i);
    if (t[ke] !== ':') throw new FeatureError('layout_changed');
    const vs = ke + 1, ve = value_end(t, vs);
    out.push([t.slice(i + 1, ke - 1), vs, ve]);
    if (t[ve] === ',') i = ve + 1;
    else if (t[ve] === '}') return out;
    else throw new FeatureError('layout_changed');
  }
}
// [[valueStart, valueEnd]] of the array at t[i] === '['
export function elements(t, i) {
  if (t[i] !== '[') throw new FeatureError('layout_changed');
  const out = []; i++;
  if (t[i] === ']') return out;
  for (;;) {
    const ve = value_end(t, i);
    out.push([i, ve]);
    if (t[ve] === ',') i = ve + 1;
    else if (t[ve] === ']') return out;
    else throw new FeatureError('layout_changed');
  }
}
export function member(t, i, k) {
  for (const [kk, vs, ve] of members(t, i)) if (kk === k) return [vs, ve];
  throw new FeatureError('layout_changed');
}
// follow object keys from the document root -> [start, end] of the final value
export function walk(t, ...keys) {
  let s = 0, e = t.length;
  for (const k of keys) [s, e] = member(t, s, k);
  return [s, e];
}
export const splice = (t, s, e, nw) => t.slice(0, s) + nw + t.slice(e);

// typed arrays: {"$content":"int_array","$data":[...]} or {"$content":"int_array"} when empty -> [dataSpan | null, tokens]
export function typed_values(t, objStart) {
  for (const [k, vs, ve] of members(t, objStart)) {
    if (k === '$data') {
      if (t[vs] !== '[') throw new FeatureError('layout_changed');
      const inner = t.slice(vs + 1, ve - 1);
      return [[vs + 1, ve - 1], inner ? inner.split(',') : []];
    }
  }
  return [null, []];
}
export function typed_append(t, objStart, tokens) {
  if (!tokens.length) return t;
  const [span, cur] = typed_values(t, objStart);
  if (span === null) {
    const end = value_end(t, objStart);
    return t.slice(0, end - 1) + ',"$data":[' + tokens.join(',') + ']' + t.slice(end - 1);
  }
  const [, e] = span;
  return t.slice(0, e) + (cur.length ? ',' : '') + tokens.join(',') + t.slice(e);
}
export function typed_set(t, objStart, idx, old, nw) {
  const [span, cur] = typed_values(t, objStart);
  if (span === null || !(idx >= 0 && idx < cur.length) || cur[idx] !== String(old)) throw new FeatureError('verify_failed');
  cur[idx] = String(nw);
  return t.slice(0, span[0]) + cur.join(',') + t.slice(span[1]);
}

// ---- stats ----
// Stat rows by (base, qualifier, owner) names or hashes, edited in place through savedit.
export class Stats {
  constructor(secTxt) {
    this.txt = secTxt;
    [this.groups, this.tables] = savedit.stat_rows(secTxt);
    const { base: A, qual: Q, owner: O } = this.tables;
    this.where = new Map();
    for (const [g, G] of Object.entries(this.groups)) {
      for (let r = 0; r < G.value.length; r++) this.where.set(`${A[G.base[r]]},${Q[G.qual[r]]},${O[G.owner[r]]}`, [g, r]);
    }
    this.changes = new Map();
  }
  _loc(base, qual, owner) { return this.where.get(`${h(base)},${qual ? h(qual) : 0},${h(owner)}`); }
  row(base, qual = 0, owner = STORY) {
    const loc = this._loc(base, qual, owner);
    if (!loc) return null;
    const [g, r] = loc, G = this.groups[g], ck = `${g},${r}`;
    return { group: g, row: r, base: G.base[r], qual: G.qual[r], owner: G.owner[r], type: G.type,
      value: this.changes.has(ck) ? this.changes.get(ck).newValue : G.value[r] };
  }
  value(base, qual = 0, owner = STORY, dflt = null) {
    const r = this.row(base, qual, owner);
    return r === null ? dflt : r.value;
  }
  // queue a change; false when the row does not exist
  set(base, qual, nw, label, owner = STORY) {
    const loc = this._loc(base, qual, owner);
    if (!loc) return false;
    const [g, r] = loc, G = this.groups[g], old = G.value[r], ck = `${g},${r}`;
    if (G.type === 'float') nw = f32(nw);
    if (savedit._same(G.type, old, nw)) { this.changes.delete(ck); return true; }
    this.changes.set(ck, { group: g, row: r, base: G.base[r], qual: G.qual[r], owner: G.owner[r], value: old, newValue: nw, label });
    return true;
  }
  // -> [new section text, log]
  apply() {
    if (!this.changes.size) return [this.txt, []];
    return savedit._apply_stats(this.txt, [...this.changes.values()]);
  }
}
