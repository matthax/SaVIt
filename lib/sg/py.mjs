// Helpers for the save-garage port (lib/sg): what Python gives its engine for free.
//
// Conventions of the port (every module in lib/sg follows them):
//  * A section's text is a latin1 JS string: one char per byte, so string offsets are byte offsets, as with Python's
//    bytes. Readable text (an outfit name, a plate) is UTF-8 inside it: utf8() decodes it, latin1() encodes it back.
//  * A save is a Buffer (the decrypted JSAV). read(b) returns a plain object; apply(b, choice) returns [newBuffer, log],
//    as Python's (bytes, log).
//  * Integers past 2^53 (row Guids, ParentGuids) are BigInt; loads() keeps them exact. Everything else is a Number.
//  * Names keep the Python ones (money._inventory -> _inventory), so a module ports line for line.
import { parseBig } from '../jsav.mjs';

export class ValueError extends Error {}

// bytes.index / rindex / find / rfind with Python's start and end
export function index(t, sub, start = 0, end = t.length) {
  const i = t.indexOf(sub, start);
  if (i < 0 || i + sub.length > end) throw new ValueError('substring not found');
  return i;
}
export function rindex(t, sub, start = 0, end = t.length) {
  const i = rfind(t, sub, start, end);
  if (i < 0) throw new ValueError('substring not found');
  return i;
}
export function find(t, sub, start = 0, end = t.length) {
  const i = t.indexOf(sub, start);
  return i < 0 || i + sub.length > end ? -1 : i;
}
export function rfind(t, sub, start = 0, end = t.length) {
  if (end - sub.length < start) return -1;
  const i = t.lastIndexOf(sub, end - sub.length);
  return i < start ? -1 : i;
}
export const count = (t, sub, start = 0, end = t.length) => { let n = 0, i = start; for (;;) { i = t.indexOf(sub, i); if (i < 0 || i + sub.length > end) return n; n++; i += sub.length || 1; } };

// json.loads: integers past 2^53 come back as BigInt
export const loads = parseBig;
// json.dumps(x, separators=(',', ':')), BigInt written as a plain integer
export function dumps(x) {
  const marks = [], tag = `~big${Math.random().toString(36).slice(2)}~`;
  const s = JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? `${tag}${marks.push(v.toString()) - 1}` : v));
  return s === undefined ? s : s.replace(new RegExp(`"${tag}(\\d+)"`, 'g'), (m, i) => marks[i]);
}

// latin1 section text <-> readable text
export const utf8 = (s) => Buffer.from(s, 'latin1').toString('utf8');
export const latin1 = (s) => Buffer.from(String(s), 'utf8').toString('latin1');

// numbers
export const f32 = Math.fround;
export const M32 = 0xffffffff;
export const u32 = (x) => (typeof x === 'bigint' ? Number(BigInt.asUintN(32, x)) : Number(x) >>> 0);   // x & 0xffffffff
export const i32 = (x) => (typeof x === 'bigint' ? Number(BigInt.asIntN(32, x)) : Number(x) | 0);
export const big = (x) => (typeof x === 'bigint' ? x : BigInt(x));
// '%.6f' % v (the game's float format): toFixed rounds the exact binary value as Python does; -0.0 keeps its sign
// Python's '%.*f' and round(x, n): the exact binary value rounded half to even (toFixed rounds an exact tie up:
// 1.0078125 is '1.007813' in JavaScript and '1.007812' in Python)
export function pyfixed(v, n) {
  v = Number(v);
  if (Number.isNaN(v)) return 'nan';
  if (!Number.isFinite(v)) return v > 0 ? 'inf' : '-inf';
  const neg = v < 0 || Object.is(v, -0), a = Math.abs(v);
  if (a >= 1e21) return (neg ? '-' : '') + a.toFixed(n);
  const [ip, fp] = a.toFixed(100).split('.');  // every digit of the double
  const digits = ip + fp.slice(0, n), rest = fp.slice(n);
  const up = rest[0] > '5' || (rest[0] === '5' && (/[1-9]/.test(rest.slice(1)) || Number(digits.at(-1)) % 2 === 1));
  let s = (BigInt(digits) + (up ? 1n : 0n)).toString().padStart(n + 1, '0');
  if (n) s = `${s.slice(0, -n)}.${s.slice(-n)}`;
  return (neg ? '-' : '') + s;
}
export const pyround = (v, n) => Number(pyfixed(v, n));
export const fmt6 = (v) => pyfixed(v, 6);
// int(token): a number, or a BigInt when it needs one
export function pint(tok) {
  const s = String(tok).trim();
  if (!/^-?\d+$/.test(s)) { const f = Number(s); if (!Number.isFinite(f)) throw new ValueError(`invalid literal for int(): ${s}`); return Math.trunc(f); }
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : BigInt(s);
}
// value equality across Number and BigInt (Python ==)
export const eq = (a, b) => (typeof a === 'bigint' || typeof b === 'bigint' ? (typeof a === 'boolean' || typeof b === 'boolean' ? false : big(a) === big(b)) : a === b);
export const range = (a, b, step = 1) => { if (b === undefined) { b = a; a = 0; } const out = []; for (let i = a; step > 0 ? i < b : i > b; i += step) out.push(i); return out; };
export const sum = (xs) => xs.reduce((s, x) => s + x, 0);
export const max = (xs) => xs.reduce((m, x) => (x > m ? x : m));
export const min = (xs) => xs.reduce((m, x) => (x < m ? x : m));
// a JS Map keyed by a tuple: key(a, b, c) -> 'a,b,c'
export const tkey = (...xs) => xs.map(String).join(',');
// lru-free memo of fn(text) for the last few texts (featurelib.TextMemo): only for answers callers never change
export function textMemo(fn, size = 6) {
  const seen = [];
  return (t) => {
    const i = seen.findIndex((x) => x[0] === t);
    if (i >= 0) { const hit = seen.splice(i, 1)[0]; seen.push(hit); return hit[1]; }
    const ans = fn(t); seen.push([t, ans]); if (seen.length > size) seen.shift(); return ans;
  };
}
