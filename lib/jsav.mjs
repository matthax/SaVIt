// JSAV: "JSAV", version, two counts at 8 and 12, then one 20-byte entry per section (id, ?, ?, offset, length);
// each section is a JSON text {"$0x7a47cb05":{"$0x<id>":{...}}} and the sections sit in offset order inside one
// JSON document ({"CodeSaveBlocks":[ ... ]}). Rebuild rules from NotHGM/save-garage engine/money.py.
import { hex8 } from './codec.mjs';
import { SaveError } from './errors.mjs';

// JSON.parse that keeps integers past 2^53 exact (as BigInt): the save has int64 arrays (row guids, some stats).
export const parseBig = (text) => JSON.parse(text, (k, v, ctx) =>
  (typeof v === 'number' && !Number.isSafeInteger(v) && ctx?.source && /^-?\d+$/.test(ctx.source) ? BigInt(ctx.source) : v));
export const stringifyBig = (v) => JSON.stringify(v, (k, x) => (typeof x === 'bigint' ? `${x}n` : x));

export function entries(j) {
  if (j.toString('latin1', 0, 4) !== 'JSAV') throw new SaveError('not a JSAV');
  const n = j.readUInt32LE(8) + j.readUInt32LE(12), e = [];
  for (let i = 0; i < n; i++) {
    const o = 16 + 20 * i;
    e.push({ id: j.readUInt32LE(o), a: j.readUInt32LE(o + 4), b: j.readUInt32LE(o + 8), off: j.readUInt32LE(o + 12), len: j.readUInt32LE(o + 16) });
  }
  for (let i = 0; i + 1 < n; i++) if (e[i + 1].off < e[i].off + e[i].len) throw new SaveError('sections out of order');
  return e;
}
export const section = (j, i) => { const e = entries(j)[i]; return j.subarray(e.off, e.off + e.len); };
export function indexOf(j, id) {
  const hits = entries(j).map((e, i) => (e.id === id >>> 0 ? i : -1)).filter((i) => i >= 0);
  if (hits.length !== 1) throw new SaveError(`section ${hex8(id)} found ${hits.length} times`);
  return hits[0];
}
// The parsed body of section id: the object under {"$0x7a47cb05":{"$0x<id>": ... }}.
export function sectionJson(j, id) {
  const root = parseBig(section(j, indexOf(j, id)).toString('utf8'));
  const outer = Object.values(root)[0];
  return outer[`$${hex8(id)}`];
}

// Same layout with new section texts: gaps and the 4-byte tail kept, offsets and lengths updated, then the zero
// padding the game writes (2..17 bytes up to a 16-byte boundary), never shorter than the original.
export function rebuild(j, secs) {
  const e = entries(j), n = e.length, parts = [j.subarray(0, e[0].off)], pos = [];
  let len = e[0].off;
  for (let i = 0; i < n; i++) {
    pos.push(len); parts.push(secs[i]); len += secs[i].length;
    if (i + 1 < n) { const g = j.subarray(e[i].off + e[i].len, e[i + 1].off); parts.push(g); len += g.length; }
  }
  const tail = e[n - 1].off + e[n - 1].len; parts.push(j.subarray(tail, tail + 4)); len += 4;
  const pad = 2 + (((-(len + 2)) % 16) + 16) % 16;
  const b = Buffer.alloc(Math.max(len + pad, j.length));
  let p = 0; for (const x of parts) { x.copy(b, p); p += x.length; }
  for (let i = 0; i < n; i++) { b.writeUInt32LE(pos[i], 16 + 20 * i + 12); b.writeUInt32LE(secs[i].length, 16 + 20 * i + 16); }
  return b;
}

// ---- in-place text edits (the game is format-sensitive, so the text is never re-serialised) ----
// Strings here are latin1: one char per byte.
export function arraySpan(t, from, key) {   // [start, end) of the items of the first "key" array at or after from
  const k = t.indexOf(`"${key}":`, from); if (k < 0) throw new SaveError(`no ${key}`);
  const e = t.indexOf(']', k), s = t.lastIndexOf('[', e) + 1;
  if (s <= k) throw new SaveError(`unexpected layout at ${key}`);
  return [s, e];
}
export function setArrayItem(t, span, i, oldTok, newTok) {
  const items = t.slice(span[0], span[1]).split(',');
  if (items[i] !== String(oldTok)) throw new SaveError(`expected ${oldTok} at item ${i}, found '${items[i]}'`);
  items[i] = String(newTok);
  return t.slice(0, span[0]) + items.join(',') + t.slice(span[1]);
}
// Positions of the scalar values of every "key": in t, in text order.
export function scalarSpans(t, key) {
  const out = [], pat = `"${key}":`; let p = 0;
  while ((p = t.indexOf(pat, p)) >= 0) {
    let s = p + pat.length; while (' \t\r\n'.includes(t[s])) s++;
    let e = s; while (e < t.length && !',}] \t\r\n'.includes(t[e])) e++;
    out.push([s, e]); p = e;
  }
  return out;
}
export const replaceSpan = (t, [s, e], tok) => t.slice(0, s) + tok + t.slice(e);

// Deep differences between two parsed values: [{path, a, b}], at most `max`.
export function diff(a, b, path = [], out = [], max = 5000) {
  if (out.length >= max) return out;
  if (a === b) return out;
  const ta = Array.isArray(a) ? 'array' : typeof a, tb = Array.isArray(b) ? 'array' : typeof b;
  if (ta !== tb || a === null || b === null || (ta !== 'object' && ta !== 'array')) {
    out.push({ path, a, b });     // primitives (BigInt included) compare by value with ===
    return out;
  }
  if (ta === 'array') {
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n && out.length < max; i++) {
      if (i >= a.length) out.push({ path: [...path, i], a: undefined, b: b[i] });
      else if (i >= b.length) out.push({ path: [...path, i], a: a[i], b: undefined });
      else diff(a[i], b[i], [...path, i], out, max);
    }
    return out;
  }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (out.length >= max) break;
    if (!(k in a)) out.push({ path: [...path, k], a: undefined, b: b[k] });
    else if (!(k in b)) out.push({ path: [...path, k], a: a[k], b: undefined });
    else diff(a[k], b[k], [...path, k], out, max);
  }
  return out;
}
