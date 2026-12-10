// node scripts/pydata.mjs <module.py> [out.json]
// Reads the data tables of a save-garage engine module (Python source) as DATA and writes them as JSON. It never runs
// the Python: it parses the module's top-level assignments of literals (dicts, lists, tuples, sets, strings, numbers,
// True/False/None), names assigned earlier in the same file, + - * | & << >> on those, {**a, **b}, X.update(...),
// X |= / += ..., and a few pure calls (joaat, frozenset, set, tuple, list, sorted, dict, int). Anything else (a def, a
// comprehension, an import) is left out and listed under "__skipped__" with its line, for the port to do in JS.
//
// JSON shapes: dict -> object (int keys as decimal strings, tuple keys as their JSON array text); tuple, list, set ->
// array; bytes -> latin1 string; integers past 2^53 -> {"$big": "digits"}; inf / nan -> {"$float": "inf"}.
import fs from 'node:fs';
import path from 'node:path';
import { joaat as joaatBuf } from '../lib/codec.mjs';

const joaat = (s) => joaatBuf(Buffer.from(String(s), 'utf8')) >>> 0;
class Unsupported extends Error {}
class PySet { constructor(items) { this.items = items; } }
class PyTuple { constructor(items) { this.items = items; } }

// ---- split into top-level logical statements ----
function statements(src) {
  const out = []; let i = 0, line = 1;
  const n = src.length;
  while (i < n) {
    // skip blank lines and comments at column 0
    if (src[i] === '\n') { i++; line++; continue; }
    if (src[i] === '#') { while (i < n && src[i] !== '\n') i++; continue; }
    if (src[i] === ' ' || src[i] === '\t' || src[i] === '\r') {   // an indented line: part of a compound statement we skip
      const e = src.indexOf('\n', i); i = e < 0 ? n : e; continue;
    }
    const start = i, startLine = line; let depth = 0;
    while (i < n) {
      const c = src[i];
      if (c === '#') { while (i < n && src[i] !== '\n') i++; continue; }
      if (c === '"' || c === "'") { const e = stringEnd(src, i); line += count(src, '\n', i, e); i = e; continue; }
      if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) depth--;
      else if (c === '\\' && src[i + 1] === '\n') { i += 2; line++; continue; }
      else if (c === '\n') {
        line++;
        if (depth <= 0) { i++; break; }
      }
      i++;
    }
    let text = src.slice(start, i);
    // a compound statement (def, class, if, for, while, with, try) swallows the indented block after it
    if (/^(def|class|if|elif|else|for|while|with|try|except|finally|async|@)\b/.test(text)) { out.push({ line: startLine, text, compound: true }); continue; }
    out.push({ line: startLine, text });
  }
  return out;
}
const count = (s, ch, a, b) => { let k = 0; for (let i = a; i < b; i++) if (s[i] === ch) k++; return k; };
function stringEnd(s, i) {
  const q = s[i];
  if (s.startsWith(q.repeat(3), i)) {
    let j = i + 3;
    for (;;) { const k = s.indexOf(q.repeat(3), j); if (k < 0) throw new Error('unterminated triple string'); let b = k; while (s[b - 1] === '\\') b--; if ((k - b) % 2 === 0) return k + 3; j = k + 1; }
  }
  let j = i + 1;
  for (;;) { const c = s[j]; if (c === undefined || c === '\n') throw new Error('unterminated string'); if (c === '\\') { j += 2; continue; } if (c === q) return j + 1; j++; }
}

// ---- tokenizer for one statement ----
const OPS = ['**=', '//=', '>>=', '<<=', '**', '//', '<<', '>>', '<=', '>=', '==', '!=', '->', '+=', '-=', '*=', '/=', '|=', '&=', '^=', ':=',
  '+', '-', '*', '/', '%', '|', '&', '^', '~', '<', '>', '(', ')', '[', ']', '{', '}', ',', ':', '.', '=', ';', '@'];
function tokens(text) {
  const t = []; let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n') { i++; continue; }
    if (c === '\\' && text[i + 1] === '\n') { i += 2; continue; }
    if (c === '#') { while (i < text.length && text[i] !== '\n') i++; continue; }
    const pm = /^([rRbBuUfF]{0,2})(['"])/.exec(text.slice(i, i + 4));
    if (pm && (pm[1] === '' || /^[a-zA-Z]/.test(c))) {
      const prefix = pm[1].toLowerCase(), q = i + pm[1].length, e = stringEnd(text, q);
      if (prefix.includes('f')) throw new Unsupported('f-string');
      const triple = text.startsWith(text[q].repeat(3), q);
      const body = text.slice(q + (triple ? 3 : 1), e - (triple ? 3 : 1));
      t.push({ k: 'str', v: prefix.includes('r') ? body : unescape(body, prefix.includes('b')), bytes: prefix.includes('b') }); i = e; continue;
    }
    const num = /^(0[xX][0-9a-fA-F_]+|0[oO][0-7_]+|0[bB][01_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?[jJ]?)/.exec(text.slice(i));
    if (num && /[\d.]/.test(c) && !(c === '.' && !/\d/.test(text[i + 1]))) { t.push({ k: 'num', v: num[1] }); i += num[1].length; continue; }
    const name = /^[A-Za-z_][A-Za-z0-9_]*/.exec(text.slice(i));
    if (name) { t.push({ k: 'name', v: name[0] }); i += name[0].length; continue; }
    const op = OPS.find((o) => text.startsWith(o, i));
    if (!op) throw new Unsupported(`character ${JSON.stringify(c)}`);
    t.push({ k: 'op', v: op }); i += op.length;
  }
  t.push({ k: 'end' });
  return t;
}
function unescape(s, bytes) {
  return s.replace(/\\(\n|\\|'|"|a|b|f|n|r|t|v|x[0-9a-fA-F]{2}|[0-7]{1,3}|N\{[^}]+\}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8})/g, (m, e) => {
    if (e === '\n') return '';
    const simple = { '\\': '\\', "'": "'", '"': '"', a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' };
    if (e in simple) return simple[e];
    if (e[0] === 'x') return String.fromCharCode(parseInt(e.slice(1), 16));
    if (/^[0-7]/.test(e)) return String.fromCharCode(parseInt(e, 8));
    if (e[0] === 'N') throw new Unsupported('\\N{} escape');
    if (bytes) return m;
    return String.fromCodePoint(parseInt(e.slice(1), 16));
  });
}

// ---- expression evaluator ----
function parser(toks, env) {
  let p = 0;
  const peek = () => toks[p], next = () => toks[p++];
  const isOp = (v) => toks[p].k === 'op' && toks[p].v === v;
  const expect = (v) => { if (!isOp(v)) throw new Unsupported(`expected ${v} at ${toks[p].v ?? toks[p].k}`); p++; };
  const kw = (v) => toks[p].k === 'name' && toks[p].v === v;

  function expr() {   // conditional expressions and lambdas are not data
    const v = orExpr();
    if (kw('if') || kw('for')) throw new Unsupported('comprehension or conditional');
    return v;
  }
  function orExpr() { let v = andExpr(); while (kw('or')) { next(); const r = andExpr(); v = truthy(v) ? v : r; } return v; }
  function andExpr() { let v = notExpr(); while (kw('and')) { next(); const r = notExpr(); v = truthy(v) ? r : v; } return v; }
  function notExpr() { if (kw('not')) { next(); return !truthy(notExpr()); } return cmp(); }
  function cmp() { const v = bor(); if (['<', '>', '==', '!=', '<=', '>='].some(isOp) || kw('in') || kw('is')) throw new Unsupported('comparison'); return v; }
  const bin = (sub, ops, f) => () => { let v = sub(); while (ops.some(isOp)) { const o = next().v; v = f(o, v, sub()); } return v; };
  const bor = bin(() => bxor(), ['|'], (o, a, b) => (a instanceof PySet || a instanceof Map ? union(a, b) : ibin(o, a, b)));
  const bxor = bin(() => band(), ['^'], (o, a, b) => ibin(o, a, b));
  const band = bin(() => shift(), ['&'], (o, a, b) => ibin(o, a, b));
  const shift = bin(() => arith(), ['<<', '>>'], (o, a, b) => ibin(o, a, b));
  const arith = bin(() => term(), ['+', '-'], (o, a, b) => {
    if (o === '+' && (Array.isArray(a) || a instanceof PyTuple || typeof a === 'string')) return concat(a, b);
    return nbin(o, a, b);
  });
  const term = bin(() => unary(), ['*', '/', '//', '%'], (o, a, b) => {
    if (o === '*' && (Array.isArray(a) || a instanceof PyTuple || typeof a === 'string')) return repeat(a, b);
    return nbin(o, a, b);
  });
  function unary() {
    if (isOp('-')) { next(); const v = unary(); return typeof v === 'bigint' ? -v : -v; }
    if (isOp('+')) { next(); return unary(); }
    if (isOp('~')) { next(); const v = unary(); return typeof v === 'bigint' ? ~v : ~v; }
    return power();
  }
  function power() { const v = postfix(); if (isOp('**')) { next(); return nbin('**', v, unary()); } return v; }
  function postfix() {
    let v = atom();
    for (;;) {
      if (isOp('(')) {
        next(); const args = [], kwargs = {};
        while (!isOp(')')) {
          if (toks[p].k === 'name' && toks[p + 1].k === 'op' && toks[p + 1].v === '=') { const k = next().v; next(); kwargs[k] = expr(); }
          else if (isOp('*')) throw new Unsupported('*args');
          else args.push(expr());
          if (kw('for')) throw new Unsupported('generator expression');
          if (!isOp(')')) expect(',');
        }
        next();
        v = call(v, args, kwargs);
      } else if (isOp('[')) {
        next(); const k = expr(); expect(']');
        v = subscript(v, k);
      } else if (isOp('.')) {
        next(); const name = next().v;
        if (v && v.$module) { const full = `${v.$module}.${name}`; if (CALLS[name] && /joaat$/.test(name)) v = { $fn: name }; else throw new Unsupported(`name ${full}`); }
        else if (v instanceof Map && name === 'get') v = { $method: 'get', of: v };
        else if (typeof v === 'string' && name === 'split') v = { $method: 'split', of: v };   // a literal's words: still data
        else throw new Unsupported(`attribute .${name}`);
      } else return v;
    }
  }
  function atom() {
    const t = next();
    if (t.k === 'num') return number(t.v);
    if (t.k === 'str') { let s = t.v; while (peek().k === 'str') s += next().v; return s; }
    if (t.k === 'name') {
      if (t.v === 'True') return true;
      if (t.v === 'False') return false;
      if (t.v === 'None') return null;
      if (t.v in env) return env[t.v];
      if (CALLS[t.v]) return { $fn: t.v };
      if (MODULES.has(t.v)) return { $module: t.v };
      throw new Unsupported(`name ${t.v}`);
    }
    if (t.k === 'op' && t.v === '(') {
      if (isOp(')')) { next(); return new PyTuple([]); }
      const first = expr();
      if (kw('for')) throw new Unsupported('generator expression');
      if (isOp(')')) { next(); return first; }
      const items = [first];
      while (isOp(',')) { next(); if (isOp(')')) break; items.push(starred()); }
      expect(')');
      return new PyTuple(items.flat(1).length === items.length ? items : spread(items));
    }
    if (t.k === 'op' && t.v === '[') {
      const items = [];
      while (!isOp(']')) { items.push(starred()); if (kw('for')) throw new Unsupported('list comprehension'); if (!isOp(']')) expect(','); }
      next();
      return spread(items);
    }
    if (t.k === 'op' && t.v === '{') {
      if (isOp('}')) { next(); return new Map(); }
      if (isOp('**')) return dictBody(new Map());
      const k = starred();
      if (isOp(':')) { next(); const m = new Map(); setKey(m, k, expr()); if (kw('for')) throw new Unsupported('dict comprehension'); if (isOp(',')) next(); return dictBody(m); }
      if (kw('for')) throw new Unsupported('set comprehension');
      const items = [k];
      while (isOp(',')) { next(); if (isOp('}')) break; items.push(starred()); }
      expect('}');
      return new PySet(dedupe(spread(items)));
    }
    throw new Unsupported(`token ${t.v ?? t.k}`);
  }
  function starred() { if (isOp('*')) { next(); return { $star: iter(orExpr()) }; } return expr(); }
  function dictBody(m) {
    while (!isOp('}')) {
      if (isOp('**')) { next(); const o = orExpr(); if (!(o instanceof Map)) throw new Unsupported('** of a non-dict'); for (const [k, v] of o) m.set(k, v); }
      else { const k = expr(); expect(':'); setKey(m, k, expr()); }
      if (kw('for')) throw new Unsupported('dict comprehension');
      if (!isOp('}')) expect(',');
    }
    next();
    return m;
  }
  return { expr: () => { const v = exprList(); return v; }, at: () => toks[p], done: () => toks[p].k === 'end' || isOp(';'), isOp, next, peek };
  function exprList() {
    const first = starred();
    if (!isOp(',')) return first && first.$star ? first.$star : first;
    const items = [first];
    while (isOp(',')) { next(); if (toks[p].k === 'end' || isOp('=')) break; items.push(starred()); }
    return new PyTuple(spread(items));
  }
}
const MODULES = new Set(['money', 'fl', 'featurelib', 'savedit']);
const keyOf = (k) => (k instanceof PyTuple ? 't' + JSON.stringify(k.items.map(plain)) : (typeof k) + ':' + String(k));
function setKey(m, k, v) { for (const kk of m.keys()) if (keyOf(kk) === keyOf(k)) { m.set(kk, v); return; } m.set(k, v); }
const dedupe = (xs) => { const seen = new Set(), out = []; for (const x of xs) { const k = keyOf(x); if (!seen.has(k)) { seen.add(k); out.push(x); } } return out; };
const spread = (items) => items.flatMap((x) => (x && x.$star ? x.$star : [x]));
const truthy = (v) => !(v === null || v === false || v === 0 || v === '' || (Array.isArray(v) && !v.length) || (v instanceof Map && !v.size));
function iter(v) {
  if (Array.isArray(v)) return v;
  if (v instanceof PyTuple || v instanceof PySet) return v.items;
  if (v instanceof Map) return [...v.keys()];
  if (typeof v === 'string') return [...v];
  throw new Unsupported('iterating a non-sequence');
}
function number(s) {
  s = s.replace(/_/g, '');
  if (/[jJ]$/.test(s)) throw new Unsupported('complex');
  if (/^0[xXoObB]/.test(s)) { const b = BigInt(s); return b <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(b) : b; }
  if (/[.eE]/.test(s)) return parseFloat(s);
  const b = BigInt(s); return b <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(b) : b;
}
function ibin(o, a, b) {
  if (typeof a === 'boolean') a = +a; if (typeof b === 'boolean') b = +b;
  if (!Number.isInteger(a) && typeof a !== 'bigint') throw new Unsupported(`${o} on a non-integer`);
  const A = BigInt(a), B = BigInt(b);
  const r = o === '|' ? A | B : o === '&' ? A & B : o === '^' ? A ^ B : o === '<<' ? A << B : A >> B;
  return r <= BigInt(Number.MAX_SAFE_INTEGER) && r >= -BigInt(Number.MAX_SAFE_INTEGER) ? Number(r) : r;
}
function nbin(o, a, b) {
  if (typeof a === 'bigint' || typeof b === 'bigint') {
    const A = BigInt(a), B = BigInt(b);
    const r = o === '+' ? A + B : o === '-' ? A - B : o === '*' ? A * B : o === '//' ? A / B : o === '%' ? A % B : o === '**' ? A ** B : null;
    if (r === null) throw new Unsupported(`${o} on big integers`);
    return r;
  }
  if (typeof a !== 'number' || typeof b !== 'number') throw new Unsupported(`${o} on ${typeof a}`);
  switch (o) {
    case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return a / b;
    case '//': return Math.floor(a / b); case '%': return ((a % b) + b) % b; case '**': return a ** b;
  }
  throw new Unsupported(o);
}
function union(a, b) {
  if (a instanceof Map) { const m = new Map(a); for (const [k, v] of b) setKey(m, k, v); return m; }
  return new PySet(dedupe([...a.items, ...iter(b)]));
}
function concat(a, b) {
  if (typeof a === 'string') return a + b;
  const items = [...iter(a), ...iter(b)];
  return a instanceof PyTuple ? new PyTuple(items) : items;
}
function repeat(a, n) { if (typeof a === 'string') return a.repeat(n); const items = []; for (let i = 0; i < n; i++) items.push(...iter(a)); return a instanceof PyTuple ? new PyTuple(items) : items; }
function subscript(v, k) {
  if (v instanceof Map) { for (const [kk, vv] of v) if (keyOf(kk) === keyOf(k)) return vv; throw new Unsupported('missing key'); }
  const xs = typeof v === 'string' ? v : iter(v);
  if (typeof k !== 'number') throw new Unsupported('slice or odd index');
  return xs[k < 0 ? xs.length + k : k];
}
const CALLS = {
  joaat: ([s]) => joaat(s), J: ([s]) => joaat(s),
  frozenset: ([x]) => new PySet(x === undefined ? [] : dedupe(iter(x))), set: ([x]) => new PySet(x === undefined ? [] : dedupe(iter(x))),
  tuple: ([x]) => new PyTuple(x === undefined ? [] : iter(x)), list: ([x]) => (x === undefined ? [] : [...iter(x)]),
  sorted: ([x], kw) => { if (Object.keys(kw).length) throw new Unsupported('sorted(key=...)'); return [...iter(x)].sort(pyCompare); },
  dict: ([x], kw) => { const m = x === undefined ? new Map() : x instanceof Map ? new Map(x) : new Map(iter(x).map((p) => iter(p))); for (const [k, v] of Object.entries(kw)) m.set(k, v); return m; },
  int: ([x, base]) => (typeof x === 'string' ? number(base === 16 ? '0x' + x.replace(/^0x/i, '') : x) : Math.trunc(x)),
  len: ([x]) => iter(x).length,
};
function call(f, args, kwargs) {
  if (f && f.$fn) {
    const fn = CALLS[f.$fn] || (/joaat$/.test(f.$fn) ? CALLS.joaat : null);
    if (!fn) throw new Unsupported(`call ${f.$fn}`);
    return fn(args, kwargs);
  }
  if (f && f.$method === 'split') { if (args.length) throw new Unsupported('split with a separator'); return f.of.split(/[ \t\r\n]+/).filter(Boolean); }
  if (f && f.$method === 'get') { for (const [k, v] of f.of) if (keyOf(k) === keyOf(args[0])) return v; return args[1] ?? null; }
  throw new Unsupported('call');
}
function pyCompare(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
  if (a instanceof PyTuple && b instanceof PyTuple) { for (let i = 0; i < Math.min(a.items.length, b.items.length); i++) { const c = pyCompare(a.items[i], b.items[i]); if (c) return c; } return a.items.length - b.items.length; }
  throw new Unsupported('sorting mixed values');
}

// ---- to JSON ----
function plain(v) {
  if (v instanceof Map) {
    const o = {};
    for (const [k, x] of v) o[k instanceof PyTuple ? JSON.stringify(k.items.map(plain)) : k === null ? 'None' : typeof k === 'boolean' ? (k ? 'True' : 'False') : String(k)] = plain(x);
    return o;
  }
  if (v instanceof PyTuple || v instanceof PySet) return v.items.map(plain);
  if (Array.isArray(v)) return v.map(plain);
  if (typeof v === 'bigint') return { $big: v.toString() };
  if (typeof v === 'number' && !Number.isFinite(v)) return { $float: String(v) };
  return v;
}

export function convert(src) {
  const env = {}, skipped = [], order = [];
  for (const st of statements(src)) {
    const text = st.text.trim();
    if (!text) continue;
    if (st.compound) { skipped.push({ line: st.line, text: text.split('\n')[0].slice(0, 160) }); continue; }
    if (/^(import|from)\b/.test(text)) continue;
    if (/^[rRbBuU]?("""|'''|"|')/.test(text) && !/^\w+\s*=/.test(text)) continue;   // a docstring
    if (/^__\w+__\s*=/.test(text)) continue;
    try {
      const toks = tokens(text);
      // X.update(...)
      if (toks[0].k === 'name' && toks[1].v === '.' && toks[2].k === 'name' && toks[2].v === 'update' && toks[3].v === '(') {
        const target = env[toks[0].v]; if (!target) throw new Unsupported(`update of ${toks[0].v}`);
        const P = parser(toks.slice(4), env); const arg = P.expr(); P.isOp(')') && P.next();
        if (target instanceof Map) for (const [k, v] of arg) setKey(target, k, v);
        else if (target instanceof PySet) target.items = dedupe([...target.items, ...iter(arg)]);
        else throw new Unsupported('update of a non-dict');
        continue;
      }
      // targets
      const targets = []; let p = 0;
      for (;;) {
        let q = p, depth = 0, eq = -1;
        for (; toks[q].k !== 'end'; q++) {
          const t = toks[q];
          if (t.k === 'op' && '([{'.includes(t.v)) depth++;
          else if (t.k === 'op' && ')]}'.includes(t.v)) depth--;
          else if (depth === 0 && t.k === 'op' && ['=', '|=', '+=', ':'].includes(t.v)) { eq = q; break; }
        }
        if (eq < 0) break;
        const lhs = toks.slice(p, eq);
        if (toks[eq].v === ':') {   // an annotation: X: T = value
          let r = eq + 1, d = 0; for (; toks[r].k !== 'end'; r++) { const t = toks[r]; if (t.k === 'op' && '([{'.includes(t.v)) d++; else if (t.k === 'op' && ')]}'.includes(t.v)) d--; else if (d === 0 && t.k === 'op' && t.v === '=') break; }
          if (toks[r].k === 'end') throw new Unsupported('bare annotation');
          targets.push({ names: lhs.filter((t) => t.k === 'name').map((t) => t.v), op: '=' }); p = r + 1; continue;
        }
        if (!lhs.every((t) => t.k === 'name' || (t.k === 'op' && [',', '(', ')'].includes(t.v)))) throw new Unsupported('assignment target');
        targets.push({ names: lhs.filter((t) => t.k === 'name').map((t) => t.v), op: toks[eq].v });
        p = eq + 1;
      }
      if (!targets.length) throw new Unsupported('expression statement');
      const P = parser(toks.slice(p), env);
      const value = P.expr();
      if (!P.done()) throw new Unsupported(`trailing ${P.at().v}`);
      for (const tg of targets) {
        if (tg.op === '|=' || tg.op === '+=') {
          const name = tg.names[0], cur = env[name];
          if (cur === undefined) throw new Unsupported(`${tg.op} on unknown ${name}`);
          env[name] = tg.op === '|=' ? (cur instanceof PySet || cur instanceof Map ? union(cur, value) : ibin('|', cur, value)) : (Array.isArray(cur) || cur instanceof PyTuple || typeof cur === 'string' ? concat(cur, value) : nbin('+', cur, value));
          if (!order.includes(name)) order.push(name);
          continue;
        }
        if (tg.names.length === 1) { env[tg.names[0]] = value; if (!order.includes(tg.names[0])) order.push(tg.names[0]); }
        else { const xs = iter(value); if (xs.length !== tg.names.length) throw new Unsupported('unpack length'); tg.names.forEach((nm, i) => { env[nm] = xs[i]; if (!order.includes(nm)) order.push(nm); }); }
      }
    } catch (e) {
      if (!(e instanceof Unsupported)) throw new Error(`line ${st.line}: ${e.message}`);
      skipped.push({ line: st.line, why: e.message, text: text.slice(0, 160) });
    }
  }
  const out = {};
  for (const k of order) if (!(env[k] && (env[k].$fn || env[k].$module))) out[k] = plain(env[k]);
  if (skipped.length) out.__skipped__ = skipped;
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  const [src, dest] = process.argv.slice(2);
  if (!src) { console.error('usage: node scripts/pydata.mjs <module.py> [out.json]'); process.exit(2); }
  const out = convert(fs.readFileSync(src, 'utf8'));
  const json = JSON.stringify(out);
  if (dest) { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, json); }
  else process.stdout.write(json);
  const names = Object.keys(out).filter((k) => k !== '__skipped__');
  console.error(`${path.basename(src)}: ${names.length} names (${names.slice(0, 12).join(', ')}${names.length > 12 ? ', ...' : ''}), ${json.length} bytes${out.__skipped__ ? `, ${out.__skipped__.length} skipped` : ''}`);
  for (const s of out.__skipped__ || []) console.error(`  skipped line ${s.line}: ${s.why || 'compound'}: ${s.text.split('\n')[0].slice(0, 100)}`);
}
