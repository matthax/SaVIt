// Port of NotHGM/save-garage engine/outfitshare.py (GPL-3.0, with the additional terms in NOTICE). Outfit share codes
// and outfit files (Save Garage 1.52.0, the Outfit editor's Share): one saved outfit as a short text code to paste in a
// chat, or one or more outfits as a small .sgoutfit.json file. The same format as Save Garage's, so codes and files go
// both ways between the two. Nothing here writes a save: an imported outfit goes into the Outfit editor's draft, and
// every piece goes through outfiteditor.check before anything is written.
//
// The code: SG1-L-<base64url> (Lucia) or SG1-J-<base64url> (Jason). The base64url text (no padding) is a big-endian
// binary: label u32, flag u16, nstates u8, states u32 x nstates, nkits u8, kits (garment u32, state index u8) x nkits,
// crc u32 (zlib's CRC-32 of 'SG1' + the character letter + everything above). 60 garments fit in 742 characters.
//
// The file: {"format": "save-garage-outfits", "version": 1, "outfits": [{character, label, flag, kits, name?,
// pieces?}, ...]}, 1 to 50 outfits. The Outfit editor's single-outfit export ("save-garage-outfit") is read too.
//
// Untrusted input, read strictly: size limits first, only the fields above, hashes as exactly 8 hex digits, StateNames
// and garments not 0, each garment once, at most 60, the flag 0-999, a name with garments, nothing left over after the
// last kit, display names plain text of at most 100 characters.
//
// Refused (FeatureError): share_empty, share_too_long, share_not_code, share_version, share_checksum, share_bad_code,
// share_bad_file (.detail says what), share_too_big.
import { crc32 } from 'node:zlib';
import * as fl from './featurelib.mjs';

export const VERSION = 1;
export const PREFIX = `SG${VERSION}`;
export const FILE_FORMAT = 'save-garage-outfits', FILE_VERSION = 1, FILE_EXT = '.sgoutfit.json';
export const LEGACY_FORMAT = 'save-garage-outfit';             // outfiteditor.export
export const WHO = { L: 'lucia', J: 'jason' };
export const LETTER = { lucia: 'L', jason: 'J' };
export const MAX_KITS = 60, MAX_CODE = 1000, MAX_FILE = 256 * 1024, MAX_OUTFITS = 50, MAX_NAME = 100;
const HEX8 = /^[0-9a-fA-F]{8}$/;
const B64 = /^[A-Za-z0-9_-]*$/;
const OUTFIT_KEYS = new Set(['character', 'label', 'flag', 'kits', 'name', 'pieces']);
const CTRL = /[\x00-\x1f\x7f<>]/;                              // control characters and angle brackets: never in a display name
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const _h = (v) => (v >>> 0).toString(16).padStart(8, '0');
const _err = (code, detail = null) => new fl.FeatureError(code, detail ?? undefined);
const crc = (letter, body) => crc32(Buffer.concat([Buffer.from(PREFIX + letter, 'ascii'), body])) >>> 0;

// ---------------------------------------------------------------- the code
// one outfit -> its code. kits [[garment, state]] as hex or ints; label as hex or an int
export function encode(who, kits, label, flag = 0) {
  if (!own(LETTER, who)) throw _err('share_bad_code', 'character');
  const n = (v) => (Number.isInteger(v) ? v : parseInt(v, 16));
  const ks = kits.map(([g, s]) => [n(g), n(s)]);
  const lab = label === null || label === undefined || label === '' ? 0 : n(label);
  if (ks.length > MAX_KITS || !(flag >= 0 && flag <= 999) || !ks.every(([g, s]) => g > 0 && g <= 0xffffffff && s > 0 && s <= 0xffffffff)
    || !(lab >= 0 && lab <= 0xffffffff) || new Set(ks.map(([g]) => g)).size !== ks.length) throw _err('share_bad_code', 'outfit');
  const states = [];
  for (const [, s] of ks) if (!states.includes(s)) states.push(s);
  const body = Buffer.alloc(7 + 4 * states.length + 1 + 5 * ks.length);
  let at = body.writeUInt32BE(lab, 0);
  at = body.writeUInt16BE(flag, at);
  at = body.writeUInt8(states.length, at);
  for (const s of states) at = body.writeUInt32BE(s, at);
  at = body.writeUInt8(ks.length, at);
  for (const [g, s] of ks) { at = body.writeUInt32BE(g, at); at = body.writeUInt8(states.indexOf(s), at); }
  const letter = LETTER[who], tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc(letter, body));
  return `${PREFIX}-${letter}-${Buffer.concat([body, tail]).toString('base64url')}`;
}

// A code pasted from a chat: the whole message with the outfit's name and "Code:", bold, underline, spoiler and quote
// markdown, a full stop after it, line breaks in it, a phone's dashes and invisible characters. The code is found from
// SG<n>-<letter>- on; words that follow it on the next line are tried without and with each next piece, and the
// checksum tells which is the code.
const SPACE = '[ \\t\\r\\n\\f\\v\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]';
const INVISIBLE = /[­​-‍⁠﻿]/g;
const DASHES = /[‐-―−﹘﹣－]/g;
const HEAD = new RegExp(`(?<![A-Za-z0-9_/-])SG${SPACE}*(\\d{1,3})${SPACE}*-${SPACE}*([A-Za-z])${SPACE}*-`, 'i');
const PIECE = new RegExp(`${SPACE}*([A-Za-z0-9_-]+)`, 'y');
const SPACES = new RegExp(`${SPACE}+`, 'g');
const stripChars = (s, cs) => { let a = 0, z = s.length; while (a < z && cs.includes(s[a])) a++; while (z > a && cs.includes(s[z - 1])) z--; return s.slice(a, z); };

// what a pasted code is once the chat's wrapping is gone; the text when no code is found in it
export const clean = (text) => candidates(text)[0];

// the ways of reading the code in a pasted text, most likely first. Raises share_empty, share_too_long.
export function candidates(text) {
  if (typeof text !== 'string') throw _err('share_empty');
  if (text.length > MAX_CODE * 4) throw _err('share_too_long');
  const t = text.replace(INVISIBLE, '').replace(DASHES, '-');
  const m = HEAD.exec(t);
  if (!m) {
    const s = stripChars(t.replace(SPACES, ''), '`\'"<>*_|~');
    if (!s) throw _err('share_empty');
    if (s.length > MAX_CODE) throw _err('share_too_long');
    return [s];
  }
  const head = `SG${m[1]}-${m[2]}-`, pieces = [];
  let at = m.index + m[0].length;
  for (;;) {
    PIECE.lastIndex = at;
    const p = PIECE.exec(t);
    if (!p) break;
    pieces.push(p[1]);
    at = PIECE.lastIndex;
    if (pieces.reduce((n, x) => n + x.length, 0) > MAX_CODE) break;
  }
  const out = [];
  for (let k = 1; k <= pieces.length; k++) {
    const c = head + pieces.slice(0, k).join('');
    for (const x of [c, c.replace(/_+$/, '')]) if (x.length <= MAX_CODE && !out.includes(x)) out.push(x);   // __bold__: its underscores after the code
  }
  if (!out.length) {
    if (pieces.length) throw _err('share_too_long');
    out.push(head);
  }
  return out;
}

// a code (or a chat message with one in it) -> {character, label, flag, kits: [[garment, state]]} (hex). For a text read
// more than one way, the first reading that adds up, else the error of the longest one.
export function decode(text) {
  let err = null;
  for (const t of candidates(text)) {
    try { return _decode(t); } catch (e) {
      if (!(e instanceof fl.FeatureError) || e.code !== 'share_checksum') throw e;
      err = e;
    }
  }
  throw err;
}

function _decode(t) {
  const m = /^SG(\d{1,3})-([A-Za-z])-(.*)$/i.exec(t);
  if (!m) throw _err('share_not_code');
  if (Number(m[1]) !== VERSION) throw _err('share_version', m[1]);
  const letter = m[2].toUpperCase(), data = m[3];
  if (!own(WHO, letter)) throw _err('share_bad_code', 'character');
  if (!B64.test(data) || data.length % 4 === 1) throw _err('share_checksum');
  const raw = Buffer.from(data, 'base64url');
  // a different last character can hide in the bits base64 leaves unused: only the one way of writing it counts
  if (raw.toString('base64url') !== data || raw.length < 4) throw _err('share_checksum');
  const body = raw.subarray(0, raw.length - 4);
  if (crc(letter, body) !== raw.readUInt32BE(raw.length - 4)) throw _err('share_checksum');
  let label, flag, kits;
  try {
    const need = (n) => { if (at + n > body.length) throw new RangeError('short'); };
    let at = 0;
    need(7);
    label = body.readUInt32BE(0); flag = body.readUInt16BE(4);
    const ns = body.readUInt8(6); at = 7;
    if (ns > MAX_KITS) throw new RangeError('states');
    need(4 * ns);
    const states = Array.from({ length: ns }, (_, i) => body.readUInt32BE(at + 4 * i));
    at += 4 * ns;
    need(1);
    const nk = body.readUInt8(at); at += 1;
    if (nk > MAX_KITS) throw new RangeError('kits');
    kits = [];
    for (let k = 0; k < nk; k++) {
      need(5);
      const g = body.readUInt32BE(at), i = body.readUInt8(at + 4);
      at += 5;
      if (i >= ns) throw new RangeError('state index');
      kits.push([g, states[i]]);
    }
    if (at !== body.length) throw new RangeError('trailing bytes');
  } catch (e) {
    if (e instanceof RangeError) throw _err('share_bad_code', e.message === 'short' ? 'unpack requires a buffer of more bytes' : e.message);
    throw e;
  }
  _check_outfit(kits, label, flag, 'share_bad_code');
  return { character: WHO[letter], label: _h(label), flag, kits: kits.map(([g, s]) => [_h(g), _h(s)]) };
}

function _check_outfit(kits, label, flag, code) {
  if (!(flag >= 0 && flag <= 999)) throw _err(code, 'flag');
  if (kits.some(([g, s]) => !g || !s)) throw _err(code, 'zero hash');
  if (new Set(kits.map(([g]) => g)).size !== kits.length) throw _err(code, 'a garment twice');
  if (kits.length && !label) throw _err(code, 'no name');
  if (!kits.length && flag) throw _err(code, 'flag without garments');
}

// ---------------------------------------------------------------- the file
// [{character, label, flag, kits, name?, pieces?}] -> the file's text
export function build_file(outfits) {
  const out = outfits.map((o) => {
    const x = { character: o.character, label: o.label, flag: o.flag ?? 0, kits: o.kits.map((k) => [...k]) };
    if (o.name) x.name = o.name;
    if (o.pieces && Object.keys(o.pieces).length) x.pieces = { ...o.pieces };
    return x;
  });
  const text = JSON.stringify({ format: FILE_FORMAT, version: FILE_VERSION, outfits: out }, null, 2);
  parse_file(text);                                           // never a file this module wouldn't read back
  return text;
}

function _hex8(v, what) {
  if (typeof v !== 'string' || !HEX8.test(v)) throw _err('share_bad_file', what);
  return parseInt(v, 16);
}
function _name(v, what) {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string' || v.length > MAX_NAME || CTRL.test(v)) throw _err('share_bad_file', what);
  return v;
}

function _outfit(o, i) {
  const where = `outfit ${i + 1}`;
  if (!isObj(o) || Object.keys(o).some((k) => !OUTFIT_KEYS.has(k)) || !['character', 'label', 'kits'].every((k) => own(o, k))) throw _err('share_bad_file', `${where}: fields`);
  const who = o.character;
  if (typeof who !== 'string' || !own(LETTER, who)) throw _err('share_bad_file', `${where}: character`);
  const label = _hex8(o.label, `${where}: label`);
  const flag = o.flag ?? 0;
  if (!Number.isInteger(flag) || flag < 0 || flag > 999) throw _err('share_bad_file', `${where}: flag`);
  const kits = o.kits;
  if (!Array.isArray(kits) || kits.length > MAX_KITS) throw _err('share_bad_file', `${where}: kits`);
  const ks = kits.map((k) => {
    if (!Array.isArray(k) || k.length !== 2) throw _err('share_bad_file', `${where}: kits`);
    return [_hex8(k[0], `${where}: garment`), _hex8(k[1], `${where}: state`)];
  });
  _check_outfit(ks, label, flag, 'share_bad_file');
  const x = { character: who, label: _h(label), flag, kits: ks.map(([g, s]) => [_h(g), _h(s)]) };
  const name = _name(o.name, `${where}: name`);
  if (name) x.name = name;
  const pieces = o.pieces;
  if (pieces !== null && pieces !== undefined) {
    if (!isObj(pieces) || Object.keys(pieces).length > MAX_KITS) throw _err('share_bad_file', `${where}: pieces`);
    const have = new Set(ks.map(([g]) => g)), ps = {};
    for (const [g, n] of Object.entries(pieces)) {
      if (!have.has(_hex8(g, `${where}: pieces`))) throw _err('share_bad_file', `${where}: pieces`);
      ps[g.toLowerCase()] = _name(n, `${where}: pieces`);
    }
    x.pieces = ps;
  }
  return x;
}

// a file's text (string or Buffer) -> [outfit] (hex, as decode's, with name and pieces when it has them)
export function parse_file(text) {
  if (Buffer.isBuffer(text) || text instanceof Uint8Array) {
    if (text.length > MAX_FILE) throw _err('share_too_big');
    try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(text); } catch { throw _err('share_bad_file', 'not UTF-8'); }
  }
  if (typeof text !== 'string') throw _err('share_bad_file');
  if (Buffer.byteLength(text, 'utf8') > MAX_FILE) throw _err('share_too_big');
  text = text.replace(/^﻿+/, '');
  let obj;
  try { obj = JSON.parse(text); } catch { throw _err('share_bad_file', 'not JSON'); }
  if (!isObj(obj)) throw _err('share_bad_file');
  if (obj.format === LEGACY_FORMAT) {                          // the editor's single-outfit export
    if (obj.version !== 1 || Object.keys(obj).some((k) => !['format', 'version', 'character', 'slot', 'label', 'labelName', 'flag', 'kits'].includes(k))) {
      throw _err(obj.version !== 1 ? 'share_version' : 'share_bad_file', 'export');
    }
    const o = {};
    for (const k of ['character', 'label', 'flag', 'kits']) if (own(obj, k)) o[k] = obj[k];
    if (typeof obj.labelName === 'string') o.name = obj.labelName;
    return [_outfit(o, 0)];
  }
  if (obj.format !== FILE_FORMAT) throw _err('share_bad_file', 'format');
  if (obj.version !== FILE_VERSION) throw _err('share_version', String(obj.version));
  if (Object.keys(obj).some((k) => !['format', 'version', 'outfits'].includes(k))) throw _err('share_bad_file', 'fields');
  const outfits = obj.outfits;
  if (!Array.isArray(outfits) || !outfits.length) throw _err('share_bad_file', 'outfits');
  if (outfits.length > MAX_OUTFITS) throw _err('share_too_big');
  return outfits.map(_outfit);
}

// {code: text} or {file: text} -> {outfits: [...]}
export function read(body) {
  if (!isObj(body)) throw _err('share_empty');
  if (typeof body.code === 'string') return { outfits: [decode(body.code)] };
  if (typeof body.file === 'string') return { outfits: parse_file(body.file) };
  throw _err('share_empty');
}

export const GENERIC = 'cbe62f7c';                             // the game's "Outfit" (outfiteditor.GENERIC)

// an imported outfit made to fit the slot it goes into: [o with label and flag changed where needed, notes]. The flag
// stays when it is 0 or the slot's own, else 0; the name stays when it is one of labels (the hex names the Outfit
// editor lists for this character), else "Outfit". The garments and their states are never changed.
export function fit(o, labels, slot_flag = 0) {
  const x = { ...o }, notes = [];
  if (x.kits?.length && x.flag && x.flag !== slot_flag) { notes.push({ what: 'flag', from: x.flag, to: 0 }); x.flag = 0; }
  const known = new Set([...(labels || [])].map((h) => String(h).toLowerCase()).concat(GENERIC));
  if (x.kits?.length && x.label && !known.has(x.label.toLowerCase())) { notes.push({ what: 'label', from: x.label, to: GENERIC }); x.label = GENERIC; }
  return [x, notes];
}

// an imported outfit as the Outfit editor's slot target
export function target(o, allow_unwritten = false) {
  const t = { kits: o.kits.map((k) => [...k]), label: o.label, flag: o.flag };
  if (allow_unwritten && t.kits.length) t.allowUnwritten = true;
  return t;
}
