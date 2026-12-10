// Port of NotHGM/save-garage engine/jsonedit.py (GPL-3.0, with the additional terms in NOTICE): find and replace
// single values in the save's JSON text (a latin1 string) without re-serialising it. Paths are lists of object keys
// (as written, e.g. '$0x765fb4e3') and array indexes.
import { fmt6 } from './py.mjs';

export class PathError extends Error {}
const WS = /[ \t\r\n]*/y, STR = /"(?:[^"\\]|\\.)*"/ys, NUM = /-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y, LIT = /true|false|null/y;
const at = (re, t, i) => { re.lastIndex = i; const m = re.exec(t); return m ? { end: i + m[0].length, text: m[0] } : null; };
const _ws = (t, i) => at(WS, t, i).end;

// index just after the JSON value that starts at i (leading whitespace allowed)
export function skip(t, i) {
  i = _ws(t, i);
  const c = t[i];
  if (c === '"') return at(STR, t, i).end;
  if (c === '{' || c === '[') {
    const close = c === '{' ? '}' : ']';
    i = _ws(t, i + 1);
    if (t[i] === close) return i + 1;
    for (;;) {
      if (c === '{') {
        i = at(STR, t, _ws(t, i)).end;
        i = _ws(t, i);
        if (t[i] !== ':') throw new PathError('bad_json');
        i++;
      }
      i = _ws(t, skip(t, i));
      const ch = t[i];
      if (ch === ',') { i++; continue; }
      if (ch === close) return i + 1;
      throw new PathError('bad_json');
    }
  }
  const m = at(NUM, t, i) || at(LIT, t, i);
  if (!m) throw new PathError('bad_json');
  return m.end;
}
// [key or index, value start, value end] for each member of the object or array starting at i
export function* _children(t, i) {
  i = _ws(t, i);
  const c = t[i];
  if (c !== '{' && c !== '[') throw new PathError('not_a_container');
  const close = c === '{' ? '}' : ']';
  i = _ws(t, i + 1);
  let n = 0;
  if (t[i] === close) return;
  for (;;) {
    let key;
    if (c === '{') {
      const m = at(STR, t, _ws(t, i));
      key = Buffer.from(m.text.slice(1, -1), 'latin1').toString('utf8');
      i = _ws(t, m.end) + 1;
    } else key = n;
    const start = _ws(t, i), end = skip(t, start);
    yield [key, start, end];
    n++;
    i = _ws(t, end);
    const ch = t[i];
    if (ch === ',') { i++; continue; }
    if (ch === close) return;
    throw new PathError('bad_json');
  }
}
// [start, end] of the value at path
export function find(t, path) {
  let start = _ws(t, 0), end = skip(t, 0);
  for (const step of path) {
    let hit = false;
    for (const [key, s, e] of _children(t, start)) if (key === step) { start = s; end = e; hit = true; break; }
    if (!hit) throw new PathError(`missing:${step}`);
  }
  return [start, end];
}
export const get = (t, path) => { const [s, e] = find(t, path); return t.slice(s, e); };
export const put = (t, path, token) => { const [s, e] = find(t, path); return t.slice(0, s) + token + t.slice(e); };
export const members = (t, path = []) => { const [s] = find(t, path); return [..._children(t, s)].map(([k, a, b]) => [k, t.slice(a, b)]); };
export const fmt_float = fmt6;
export const fmt_int = (v) => String(typeof v === 'bigint' ? v : Math.trunc(Number(v)));
