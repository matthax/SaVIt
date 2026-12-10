// Port of NotHGM/save-garage engine/savebrowse.py (GPL-3.0, with the additional terms in NOTICE): browse every section
// of the save and change single numbers or true/false values in place (the Save data tab).
//
// This is the expert view behind the curated tabs. Values are replaced byte for byte (see jsonedit), the old value must
// still be there, and a number stays a number in the same style (whole, or with six decimals). Sections the game uses to
// run the story, the money and inventory (edited on their own tabs) and the vehicle records (protected by a checksum) are
// read-only here. Single fields keep the World tab's limits (FIELD_RULES): among them a character's capacity bars and
// running meters are read-only (player.attribute_rule).
import * as fog from './fog.mjs';
import * as hashnames from './hashnames.mjs';
import * as je from './jsonedit.mjs';
import * as money from './money.mjs';
import * as player from './player.mjs';
import * as savekeys from './savekeys.mjs';
import { tkey } from './py.mjs';

export const READ_ONLY = new Map([
  [0x029bbf82, 'the game version'],
  [0x7e56d644, 'vehicle records are protected by a checksum'],
  [0xd9851844, 'the story flow'],
  [0xc5c89169, 'script state'],
  [0xe9bcf3c7, 'heist state'],
  [money.SEC_INV, 'use the Money and Ammo tabs'],
  [money.SEC_STAT, 'use the Stats and All stats tabs'],
  [0x6296c122, 'the bank ledger is kept in step by the Money tab'],
  [0x46f14889, 'use the World tab'],                       // the strength, cardio and focus levels (levels.mjs)
  [fog.SEC, 'use the World tab'],
]);
// Single fields with their own rule: tkey(section, key) -> reason it can't be changed, the [low, high] range allowed, or
// a function of the section text and the field's path that returns one of those. A key can also name a typed array
// ({"$data": [...]}), for a rule on each of its elements.
export const PED = 0xe528fe31;
export const FIELD_RULES = new Map([
  [tkey(PED, '$0x4802abf7'), 'the game keeps maximum health at 100 in every save'],   // fMaxHealth
  [tkey(PED, '$0x0834e1d0'), [1.0, 250.0]],                                            // fHealth: the game itself goes up to 250
  ...player.raw_rules(),      // the World tab's limits for the attributes, criminal profile, relationship and armour
]);
export const RISKY = new Set([0x6df5d2cf, 0x7f587594, 0xe4fcc5fa, 0xba7a26ca, 0x8496351d, 0x22a87829, 0xdee848ca, 0x3a4cbf5d, 0x9653b39d,
  0x96f1a1c3, 0x86572177, 0x5299e475]);
const _HEX = /^\$0x([0-9a-f]{8})$/;

export class BrowseError extends Error {
  constructor(code) { super(code); this.code = code; }
}

export function label(key) {
  const m = typeof key === 'string' ? _HEX.exec(key) : null;
  if (!m) return key;
  const h = parseInt(m[1], 16);
  return savekeys.KEY_NAMES.get(h) || savekeys.SECTION_NAMES.get(h) || key;
}

export function _kind(raw) {
  const c = raw.slice(0, 1);
  if (c === '{') return 'object';
  if (c === '[') return 'array';
  if (c === '"') return 'text';
  if (raw === 'true' || raw === 'false') return 'bool';
  if (raw === 'null') return 'null';
  return raw.includes('.') || raw.toLowerCase().includes('e') ? 'float' : 'int';
}

const hex8 = (h) => (h >>> 0).toString(16).padStart(8, '0');
const utf8 = (raw) => Buffer.from(raw, 'latin1').toString('utf8');      // bytes.decode('utf-8', 'replace')

// -> [{hash, name, bytes, readOnly, risky}] for every section of the save
export function sections(b) {
  const { ents, secs } = money._load(b);
  return ents.map((e, i) => ({ hash: hex8(e[0]), name: savekeys.SECTION_NAMES.get(e[0]) ?? null, bytes: secs[i].length,
    readOnly: READ_ONLY.get(e[0]) ?? null, risky: RISKY.has(e[0]) }));
}

const _HEXTEXT = /^"0x([0-9a-fA-F]{8})"$/;
const _pyInt = (raw) => (/^\s*[-+]?\d+\s*$/.test(raw) ? BigInt(raw.trim()) : null);

// What a value stands for when it is the ID of something with a known name (a number or "0x..." text)
export function _means(kind, raw) {
  if (kind === 'int') {
    const v = _pyInt(raw);
    if (v === null) throw new Error(`invalid literal for int(): '${raw}'`);   // ValueError, as Python's int()
    return hashnames.lookup(v);
  }
  const m = kind === 'text' ? _HEXTEXT.exec(raw) : null;
  return m ? hashnames.lookup(parseInt(m[1], 16)) : null;
}

// For an object: a typed hash {"$data": "0x..."} names itself; a small record is named by the first ID in it
export function _record_means(members) {
  if (members.length === 1 && members[0][0] === '$data') return _means('text', members[0][1]);
  for (const [, v] of members.slice(0, 8)) {
    if (v.length > 200) continue;
    const kv = _kind(v);
    let m;
    if (kv === 'object') {
      const sub = je.members(v);
      m = sub.length === 1 && sub[0][0] === '$data' ? _means('text', sub[0][1]) : null;
    } else {
      m = _means(kv, v);
    }
    if (m) return m;
  }
  return null;
}

// The rule for the field at path (see FIELD_RULES): a reason it is read-only, a [low, high] range, or null
export function _rule(secHash, txt, path) {
  if (!path.length) return null;
  let rule = FIELD_RULES.get(tkey(secHash, path[path.length - 1]));
  if (rule === undefined && path.length >= 3 && path[path.length - 2] === '$data') rule = FIELD_RULES.get(tkey(secHash, path[path.length - 3]));
  if (rule === undefined) return null;
  return typeof rule === 'function' ? rule(txt, [...path]) : rule;
}

// One level of a section: the members at path (offset, limit) -> {section, path, total, offset, items: [{key, label,
// kind, count | raw, readOnly | min, max, means}], readOnly, risky}
export function node(b, secHash, path, offset = 0, limit = 200) {
  const { ents, secs } = money._load(b);
  const txt = secs[money._sec(ents, secHash)];
  const rows = je.members(txt, path);
  const out = [];
  for (const [k, raw] of rows.slice(offset, offset + limit)) {
    const kind = _kind(raw);
    const item = { key: k, label: typeof k === 'string' ? label(k) : k, kind };
    if (kind === 'object' || kind === 'array') {
      const members = je.members(raw);
      item.count = members.length;
      const means = kind === 'object' ? _record_means(members) : null;
      if (means) item.means = means;
    } else {
      item.raw = utf8(raw).slice(0, 200);
      const rule = _rule(secHash, txt, [...path, k]);
      if (typeof rule === 'string') item.readOnly = rule;
      else if (rule) [item.min, item.max] = rule;
      const means = _means(kind, raw);
      if (means) item.means = means;
    }
    out.push(item);
  }
  return { section: hex8(secHash), path, total: rows.length, offset, items: out, readOnly: READ_ONLY.get(secHash) ?? null,
    risky: RISKY.has(secHash) };
}

const _isNum = (v) => (typeof v === 'number' || typeof v === 'bigint');

export function _token(oldRaw, nw) {
  const kind = _kind(oldRaw);
  if (kind === 'bool') {
    if (typeof nw !== 'boolean') throw new BrowseError('bad_value');
    return nw ? 'true' : 'false';
  }
  if (kind === 'int') {
    if (!_isNum(nw) || (typeof nw === 'number' && !Number.isInteger(nw))) throw new BrowseError('bad_value');
    const n = BigInt(nw);
    if (!(n >= -(2n ** 63n) && n < 2n ** 64n)) throw new BrowseError('out_of_range');
    return n.toString();
  }
  if (kind === 'float') {
    if (!_isNum(nw) || !Number.isFinite(Number(nw)) || Math.abs(Number(nw)) > 1e12) throw new BrowseError('bad_value');
    return je.fmt_float(Number(nw));
  }
  throw new BrowseError('not_editable');
}

// edits: [{section: hex, path: [...], value: old raw text, newValue: number or bool[, label]}] -> [new Buffer, log]
export function apply(b, edits) {
  const { ents, secs, gaps, head, tail } = money._load(b);
  const log = [];
  for (const e of edits) {
    const h = parseInt(e.section, 16);
    if (READ_ONLY.has(h)) throw new BrowseError('read_only');
    const i = money._sec(ents, h);
    const path = [...e.path];
    const cur = je.get(secs[i], path);
    if (utf8(cur) !== String(e.value)) throw new BrowseError('stale_item');
    const rule = _rule(h, secs[i], path);
    if (typeof rule === 'string') throw new BrowseError('read_only');
    const nv = e.newValue;
    if (rule && !(_isNum(nv) && rule[0] <= nv && nv <= rule[1])) throw new BrowseError('out_of_range');
    const tok = _token(cur, nv);
    if (tok !== cur) {
      secs[i] = je.put(secs[i], path, tok);
      log.push({ what: 'raw', label: e.label || path.slice(-2).map((p) => String(label(p))).join('/'), from: utf8(cur), to: tok });
    }
  }
  if (!log.length) return [b, log];
  return [money._rebuild(head, ents, secs, gaps, tail, b.length), log];
}
