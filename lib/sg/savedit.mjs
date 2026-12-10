// Port of the stats core of NotHGM/save-garage engine/savedit.py (GPL-3.0, with the additional terms in NOTICE).
// Stats section 0635cbd9: per typed group four parallel arrays (base-name index, qualifier index, owner index, value);
// $0x50983a95 / $0x592f1d24 / $0xe93457ea are the base / qualifier / owner name tables (joaat hashes). Owner 0 is the
// game-wide total, 1 Lucia, 2 Jason. Floats are written with six decimals, bools as true/false.
// The rest of savedit.py is ported next to it: savedit_ammo.mjs (ammo) and savedit_more.mjs (names, stats table, stunts,
// the section browser).
import * as money from './money.mjs';
import { loads, fmt6, pint, u32, big } from './py.mjs';

export class SaveError extends money.SaveError {}
export const M32 = 0xffffffff;
export const joaat = money.joaat;
export const AUTOSAVE_FILE = 'sdimg_sce_sdmemory', AUTOSAVE_MAX = 2080000;

export const STAT_PATH = ['$0x7a47cb05', '$0x0635cbd9'];
export const K_BASE = '$0x92f37a48', K_QUAL = '$0x4d20ff5b', K_OWNER = '$0x46be9d78', K_VAL = '$0x450ce2f0';
export const T_BASE = '$0x50983a95', T_QUAL = '$0x592f1d24', T_OWNER = '$0xe93457ea';
export const GROUP_TYPES = {
  '$0x085ee24c': 'int32', '$0x0d49085d': 'float', '$0x77096582': 'bool', '$0x21b27639': 'bool',
  '$0x456ae73c': 'u8', '$0xa17a2c2b': 'int16', '$0x40ee3695': 'u32', '$0x97232209': 'int64', '$0x35e4daa8': 'int64',
};
export const TYPE_RANGE = { int32: [0, 2 ** 31 - 1], u32: [0, 2 ** 32 - 1], int64: [0, 2 ** 63 - 1], int16: [0, 2 ** 15 - 1], u8: [0, 127], float: [0.0, 1e12] };
export const MONEY_GROUP = '$0x97232209';
export const TELEPORT = true;
export const MONEY_BASES = [money.STAT_CHECKING, money.STAT_CASH_PLUS_CHECKING, money.STAT_SAVINGS, money.STAT_CASH, money.STAT_STASH];
const VAL_RE = /"\$0x450ce2f0":(?:\{"\$content":"[a-z0-9_]+","\$data":)?\[/y;

const _arr = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? (x.$data || []) : (x || []));

// -> [groups, tables]. groups: {key: {type, base, qual, owner, value}}; tables: {base, qual, owner} hash lists
export function stat_rows(secTxt) {
  const root = loads(secTxt)[STAT_PATH[0]][STAT_PATH[1]];
  const groups = {};
  for (const [g, t] of Object.entries(GROUP_TYPES)) {
    const v = root[g];
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    const cols = [K_BASE, K_QUAL, K_OWNER, K_VAL].map((k) => _arr(v[k]));
    if (cols.some((c) => c.length !== cols[0].length)) throw new SaveError('layout_changed');
    groups[g] = { type: t, base: cols[0], qual: cols[1], owner: cols[2], value: cols[3] };
  }
  const tables = {};
  for (const [k, key] of [['base', T_BASE], ['qual', T_QUAL], ['owner', T_OWNER]]) tables[k] = _arr(root[key]).map(u32);
  return [groups, tables];
}

// the base indexes of the stats money.py keeps in step (found by name); MONEY_BASES without the table
export function money_bases(names = null) {
  if (names === null) return MONEY_BASES;
  const sb = money.stash_base(names);
  return [...Object.values(money.money_bases(names)), sb].filter((i) => i !== null);
}
export const is_protected = (group, baseIndex, bases = MONEY_BASES) => group === MONEY_GROUP && bases.includes(baseIndex);

export function _fmt(t, v) {
  if (t === 'bool') return v ? 'true' : 'false';
  if (t === 'float') return fmt6(v);
  return String(typeof v === 'bigint' ? v : Math.trunc(v));
}
export function _parse_tok(t, tok) {
  tok = tok.trim();
  if (t === 'bool') { if (tok === 'true' || tok === 'false') return tok === 'true'; throw new SaveError('verify_failed'); }
  return t === 'float' ? parseFloat(tok) : pint(tok);
}
export function _same(t, a, b) {
  if (t === 'bool') return Boolean(a) === Boolean(b);
  if (t === 'float') return Math.abs(Number(a) - Number(b)) <= Math.max(1e-6, Math.abs(Number(b)) * 1e-6);
  const I = (x) => (typeof x === 'bigint' ? x : BigInt(Math.trunc(Number(x))));
  return typeof a === 'bigint' || typeof b === 'bigint' ? I(a) === I(b) : Math.trunc(Number(a)) === Math.trunc(Number(b));
}
// check a new value against the stat's type; returns it as the type wants
export function coerce(t, v) {
  if (t === 'bool') {
    if (typeof v === 'boolean') return v;
    if (v === 0 || v === 1) return Boolean(v);
    throw new SaveError('bad_value');
  }
  if (typeof v === 'boolean' || (typeof v !== 'number' && typeof v !== 'bigint')) throw new SaveError('bad_value');
  const [lo, hi] = TYPE_RANGE[t];
  if (t === 'float') {
    const f = Number(v);
    if (!Number.isFinite(f) || !(lo <= f && f <= hi)) throw new SaveError('out_of_range');
    return f;
  }
  if (typeof v === 'number' && !Number.isInteger(v)) throw new SaveError('bad_value');
  if (typeof v === 'bigint' ? v < BigInt(lo) || v > BigInt(hi) : !(lo <= v && v <= hi)) throw new SaveError('out_of_range');
  return v;
}
// [start, end] of the value array of one stats group
export function _val_span(txt, group, count) {
  const key = `"${group}":`;
  const g = txt.indexOf(key);
  if (g < 0 || txt.indexOf(key, g + 1) >= 0) throw new SaveError('layout_changed');
  const k = txt.indexOf('"$0x450ce2f0":', g);
  let s = -1;
  if (k >= 0) { VAL_RE.lastIndex = k; const m = VAL_RE.exec(txt); if (m) s = k + m[0].length; }
  if (s < 0) throw new SaveError('layout_changed');
  const e = txt.indexOf(']', s);
  const n = e > s ? txt.slice(s, e).split(',').length : 0;
  if (n !== count) throw new SaveError('layout_changed');
  return [s, e];
}

export const LIFETIME_EARNED = 0xd5188146;
export const EARN_SOURCES = new Set(['tasks', 'robberies', 'safe', 'till', 'pickups'].map(joaat));
const add = (a, b) => (typeof a === 'bigint' || typeof b === 'bigint' ? big(a) + big(b) : a + b);

// changes: [{group, row, base, qual, owner, value (old), newValue, label}] -> [new text, log]
export function _apply_stats(txt, changes) {
  const [groups, tables] = stat_rows(txt);
  const prot = money_bases(tables.base);
  const final = new Map(), explicitTotal = new Set(), log = [];
  const K = (g, r) => `${g}|${r}`, unK = (k) => { const [g, r] = k.split('|'); return [g, Number(r)]; };
  for (const ch of changes) {
    const g = ch.group, G = groups[g], r = Number(ch.row);
    if (!G || !(r >= 0 && r < G.value.length)) throw new SaveError('stale_item');
    if (G.base[r] !== Number(ch.base) || G.qual[r] !== Number(ch.qual) || G.owner[r] !== Number(ch.owner)) throw new SaveError('stale_item');
    if (!_same(G.type, G.value[r], ch.value)) throw new SaveError('stale_item');
    if (is_protected(g, G.base[r], prot)) throw new SaveError('protected_stat');
    const nv = coerce(G.type, ch.newValue);
    if (_same(G.type, nv, G.value[r])) continue;
    final.set(K(g, r), nv);
    if (G.owner[r] === 0) explicitTotal.add(K(g, r));
    log.push({ what: 'stat', group: g, row: r, label: ch.label || '', from: G.value[r], to: nv });
  }
  // keep the game-wide total (owner 0) equal to Lucia + Jason, where it was equal before the edit
  const where = new Map();
  for (const [g, G] of Object.entries(groups)) for (let r = 0; r < G.value.length; r++) where.set(`${g}|${G.base[r]}|${G.qual[r]}|${G.owner[r]}`, r);
  for (const k of [...final.keys()]) {
    const [g, r] = unK(k), G = groups[g];
    if (G.type === 'bool' || !(G.owner[r] === 1 || G.owner[r] === 2)) continue;
    const [r0, r1, r2] = [0, 1, 2].map((o) => where.get(`${g}|${G.base[r]}|${G.qual[r]}|${o}`));
    if ([r0, r1, r2].includes(undefined) || explicitTotal.has(K(g, r0))) continue;
    const [v0, v1, v2] = [r0, r1, r2].map((x) => G.value[x]);
    if (!_same(G.type, v0, add(v1, v2))) continue;
    const total = coerce(G.type, add(final.has(K(g, r1)) ? final.get(K(g, r1)) : v1, final.has(K(g, r2)) ? final.get(K(g, r2)) : v2));
    if (!_same(G.type, total, v0)) { final.set(K(g, r0), total); log.push({ what: 'stat_total', group: g, row: r0, from: v0, to: total }); }
  }
  // keep the money-earned totals in step with the sources edited (unless a total was edited itself)
  const A = tables.base, Q = tables.qual, delta = { 1: 0, 2: 0 };
  for (const [k, nv] of [...final.entries()]) {
    const [g, r] = unK(k), G = groups[g];
    if (A[G.base[r]] === LIFETIME_EARNED && G.qual[r] && EARN_SOURCES.has(Q[G.qual[r]]) && (G.owner[r] === 1 || G.owner[r] === 2)) delta[G.owner[r]] += Number(nv) - Number(G.value[r]);
  }
  if (delta[1] || delta[2]) {
    for (const [g, G] of Object.entries(groups)) {
      for (let r = 0; r < G.value.length; r++) {
        if (A[G.base[r]] !== LIFETIME_EARNED || G.qual[r] !== 0 || final.has(K(g, r))) continue;
        const o = G.owner[r], plus = o === 0 ? delta[1] + delta[2] : (delta[o] || 0);
        if (plus) {
          const nv = coerce(G.type, Math.max(0, Number(G.value[r]) + plus));
          final.set(K(g, r), nv); log.push({ what: 'stat_total', group: g, row: r, from: G.value[r], to: nv });
        }
      }
    }
  }
  for (const g of [...new Set([...final.keys()].map((k) => unK(k)[0]))].sort()) {
    const G = groups[g];
    const [s, e] = _val_span(txt, g, G.value.length);
    const toks = txt.slice(s, e).split(',');
    for (const [k, nv] of final) {
      const [gg, r] = unK(k);
      if (gg !== g) continue;
      if (!_same(G.type, _parse_tok(G.type, toks[r]), G.value[r])) throw new SaveError('verify_failed');
      toks[r] = _fmt(G.type, nv);
    }
    txt = txt.slice(0, s) + toks.join(',') + txt.slice(e);
  }
  return [txt, log];
}
