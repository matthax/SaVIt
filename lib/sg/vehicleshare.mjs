// Port of NotHGM/save-garage engine/vehicleshare.py (GPL-3.0, with the additional terms in NOTICE).
//
// Vehicle share codes and vehicle files (the Garage's Share and Import a shared car; EXPERIMENTAL, two cars tested on
// one PS5: TESTED): one parked car as a text code to paste in a chat, or several as a .sgvehicle.json file. Nothing here
// writes a save: a shared car goes in through the Garage's normal edit (garage.apply, "shared"), with the add path's
// checks, fresh identities, and the read-back check of every other Garage edit. save-garage's docs/vehicle-share.md has
// the format for other tools.
//
// WHAT A SHARED CAR IS (the car dict, the same in a code, a file and the API)
//   model   8 hex   the record's model (garagedata.MODELS); the spec is always joaat(<model>_base_spec), so not stored
//   preset  8 hex   OriginalPresets (garage.V_PRESET), the configuration preset; 00000000 for none
//   name    [8 hex, 8 hex]  the phone app's name, NameOptions1 and NameOptions2 (garage.V_B3, V_A5): a word of
//                   vehiclenames.NAMES each, 00000000 for none
//   plate   8 characters, the record's plate as it is laid out (A-Z, 0-9, spaces), or the game's placeholder ("BOB  RU"
//                   then a space or a NUL as the 8th character: the record holds no plate, the game picks one)
//   words   [8 hex]  the record's part words (tag 1) in their order
//   rows    [[item, slot, equipped, quantity]]  the rows directly under the vehicle row, in their order
//   Not shared, ever: the GUIDs, SerialNumber, SaveKey, VehicleBitSets, owner, property, spot, impound, repair cost and
//   radio of the row, and the record's number and footer. Left out when a car is shared (export): tracker words and
//   rows, the non-spawnable marker, what is in the trunk, and the plate_text words when the record holds its own plate.
//
// THE CODE: SGV1-<base64url> of a big-endian bit string, zero-padded to a byte, then the CRC-32 of 'SGV1' + those bytes.
// Known part words, items and slot suffixes are indices into the frozen tables of vehicleshare_data; unknown ones are
// written whole. The words can be written as the changes from a build Save Garage has (BASES), with a 16-bit fingerprint
// of that build; a code made from a build this Save Garage has differently is refused (share_base_changed).
//
// THE FILE: {"format": "save-garage-vehicles", "version": 1, "vehicles": [<car>, ...]}, 1 to 40 cars, each the car dict
// plus optional "label" and "note" (plain text, at most 100 chars).
//
// UNTRUSTED INPUT: read strictly (size limit first, only the fields above, hashes as exactly 8 hex digits, at most 1,024
// words and 256 rows, no 0 or ffffffff word, each word once, each row slot once and no garage or property slot,
// quantities 1 to 65,535, a name only from the game's words, a plate only in the game's characters); catalogue_check()
// then holds the car against Save Garage's catalogue, and preview() and the Garage edit against the save.
//
// REFUSED (FeatureError, .detail says more where it helps): share_empty, share_too_long, share_not_code,
// share_outfit_code, share_version, share_checksum, share_bad_code, share_bad_file, share_too_big, share_base_changed,
// share_unknown_model, model_held_back, share_edition_car, share_edition_missing, share_tracker, share_wrong_part,
// share_foreign_row. Export: stale_item, share_not_parked, read_only, vehicle_active, share_no_record, record_shared,
// share_unsupported.
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import * as fl from './featurelib.mjs';
import * as money from './money.mjs';
import * as g from './garage.mjs';
import * as gd from './garagedata.mjs';
import * as gl from './garagelooks.mjs';
import * as gm from './garagemods.mjs';
import * as gs from './garagestock.mjs';
import * as gp from './garagepolice.mjs';
import * as gpl from './garageplates.mjs';
import * as sd from './standoutdata.mjs';
import * as vn from './vehiclenames.mjs';
import * as vd from './vehicleshare_data.mjs';
import { loads, u32 } from './py.mjs';
import { data } from './data.mjs';

// other agents' modules (Python imports them inside the functions that use them)
const require_ = createRequire(import.meta.url);
const lazyMod = (p) => { let m; return () => (m ??= require_(p)); };
const invrepair = lazyMod('./invrepair.mjs');
const itemcatalog = () => data('itemcatalog');   // itemcatalog.py is data only in this port: data/sg/itemcatalog.json
const memo = gd.memo;

export const VERSION = 1;
export const PREFIX = `SGV${VERSION}`;
export const FILE_FORMAT = 'save-garage-vehicles', FILE_VERSION = 1, FILE_EXT = '.sgvehicle.json';
export const MAX_CODE = 8000;                 // characters, after taking out spaces and line breaks (the longest real car: ~1,300)
export const MAX_FILE = 1024 * 1024;          // bytes
export const MAX_CARS = 40;                   // a whole garage (garage.MAX_VEHICLES)
// tested on a PS5: two cars shared from one save and imported into another loaded, were called with the phone app under
// their names and plates, and stayed through the game's own save. Still experimental.
export const TESTED = true;
export const MAX_WORDS = 1024;
export const MAX_ROWS = 256;
export const MAX_QTY = 0xffff;
export const MAX_NAME = 100;
export const M32 = 0xffffffff;
export const J = g.J;
const HEX8 = /^[0-9a-fA-F]{8}$/;
const B64 = /^[A-Za-z0-9_-]*$/;
const CTRL = /[\x00-\x1f\x7f<>]/;
export const PLATE_ALPHABET = ' 0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const PLACEHOLDERS = ['BOB  RU\x00', 'BOB  RU '];   // the game's "no plate", NUL or space last, as records hold it
export const CAR_KEYS = new Set(['model', 'preset', 'name', 'plate', 'words', 'rows']);
export const FILE_CAR_KEYS = new Set([...CAR_KEYS, 'label', 'note']);
export const MARKER = 0x41c9fac3;                         // the non-spawnable marker (garage.OMITTED_PARTS)
// slots a car's own row is never at: the property, garage and parking spot slots (as garage._standout_build refuses)
export const NEVER_SLOTS = new Set([g.S_PROPERTY, g.S_AMBIENT, g.S_GARAGE, ...g.SPOT]);
// mod slots whose parts the game shares between models (rims, liveries, aerials, tow hitches), and 1.55.0's shop slots
export const SHARED_SLOTS = memo(() => new Set(['rims', 'livery', 'aerials', 'aerial_mounts', 'towing', ...gm.SHARED()]));

export const WORD_INDEX = memo(() => new Map(vd.WORDS().map((w, i) => [w, i])));
export const ITEM_INDEX = memo(() => new Map(vd.ITEMS().map((w, i) => [w, i])));
export const SUFFIX_INDEX = memo(() => new Map(vd.SUFFIXES().map((s, i) => [s, i])));
// word code: a prefix, then the index in vd.WORDS (tiers of 256, 4,096 and 32,768 words), or 111 and the raw word
export const WORD_TIERS = [[0b0, 1, 8, 0], [0b10, 2, 12, 256], [0b110, 3, 15, 256 + 4096]];
export const ITEM_BITS = 13;                              // 0 and 13 bits for an item of vd.ITEMS (6,844 < 8,192), 1 + raw
export const SUFFIX_BITS = 7;                             // 0 and 7 bits for a suffix of vd.SUFFIXES (72 < 128)
export const BASE_NONE = 0, BASE_STOCK = 1, BASE_DONOR = 2, BASE_BUILD = 3;

const isDict = (x) => x !== null && typeof x === 'object' && !Array.isArray(x) && !(x instanceof Map) && !Buffer.isBuffer(x);
const pyInt = (x) => typeof x === 'number' && Number.isInteger(x);
const crc32 = (buf) => zlib.crc32(buf) >>> 0;
const getm = (x, k) => (x instanceof Map ? x.get(k) : x?.[k]);
const hasm = (x, k) => (x instanceof Map || x instanceof Set ? x.has(k) : isDict(x) && Object.hasOwn(x, k));

export function _err(code, detail = null) {
  const e = new fl.FeatureError(code);
  if (detail) e.detail = detail;
  return e;
}

export const _h = (v) => (Number(BigInt.asUintN(32, BigInt(v)))).toString(16).padStart(8, '0');

// ---------------------------------------------------------------- bits
class BitError extends Error {}                           // Python's ValueError while reading a code

export class _Writer {
  constructor() { this.bits = []; }
  put(x, k) {
    x = Number(x);
    for (let b = k - 1; b >= 0; b--) this.bits.push(Math.floor(x / 2 ** b) % 2);
  }
  // Elias gamma code of n + 1 (n >= 0): as many 0 bits as it has bits less one, then its bits.
  gamma(n) {
    const x = n + 1;
    const L = x.toString(2).length;
    this.put(0, L - 1);
    this.put(x, L);
  }
  data() {
    const n = this.bits.length, pad = ((-n % 8) + 8) % 8;
    const out = Buffer.alloc((n + pad) / 8);
    this.bits.forEach((bit, i) => { if (bit) out[i >> 3] |= 0x80 >> (i & 7); });
    return out;
  }
}

export class _Reader {
  constructor(data) { this.data = data; this.n = 8 * data.length; this.at = 0; }
  get(k) {
    if (this.at + k > this.n) throw new BitError('bytes missing');
    let x = 0;
    for (let i = 0; i < k; i++) {
      const p = this.at + i;
      x = x * 2 + ((this.data[p >> 3] >> (7 - (p & 7))) & 1);
    }
    this.at += k;
    return x;
  }
  gamma() {
    let z = 0;
    while (this.get(1) === 0) {
      z += 1;
      if (z > 24) throw new BitError('number too large');
    }
    return ((1 << z) | this.get(z)) - 1;
  }
  end() {
    const rest = this.n - this.at;
    if (rest >= 8 || this.get(rest) !== 0) throw new BitError('bytes left over');
  }
}

export function _put_word(w, x) {
  const i = WORD_INDEX().get(x);
  if (i !== undefined) {
    for (const [prefix, plen, bits, base] of WORD_TIERS) {
      if (i - base < 2 ** bits) { w.put(prefix, plen); w.put(i - base, bits); return; }
    }
  }
  w.put(0b111, 3);
  w.put(x, 32);
}

export function _get_word(r) {
  const W = vd.WORDS();
  for (const [, , bits, base] of WORD_TIERS) {
    if (r.get(1) === 0) {
      const i = base + r.get(bits);
      if (i >= W.length) throw new BitError('word index');
      return W[i];
    }
  }
  return r.get(32);
}

export function _word_bits(x) {
  const i = WORD_INDEX().get(x);
  if (i !== undefined) {
    for (const [, plen, bits, base] of WORD_TIERS) if (i - base < 2 ** bits) return plen + bits;
  }
  return 35;
}

export const _gamma_bits = (n) => 2 * (n + 1).toString(2).length - 1;

// ---------------------------------------------------------------- the builds a code's words can be written against
const sortedBuilds = (table) => memo(() => [...table()].map(([k, r]) => [k.split(',').map(Number), r])
  .sort((a, b) => a[0][0] - b[0][0] || a[0][1] - b[0][1]));
const RECIPES_SORTED = sortedBuilds(sd.RECIPES), LOOKS_SORTED = sortedBuilds(gl.LOOKS);

// [[kind, key, words]] of the builds Save Garage has for a model, in a fixed order: its garagestock build, its
// garagedata donor, its standout recipes and game configuration looks (key: the preset or look id).
export function bases(mh) {
  const out = [];
  let d = gs.STOCK().get(mh);
  if (d !== undefined) out.push([BASE_STOCK, 0, gm.words(d.parts_hex)]);
  d = gd.DONORS().get(mh);
  if (d !== undefined) {
    const ws = g.record_words(Buffer.from(d.hex, 'hex'));
    if (ws && ws.length) out.push([BASE_DONOR, 0, [...ws]]);
  }
  for (const table of [RECIPES_SORTED, LOOKS_SORTED]) {
    for (const [[m, key], r] of table()) if (m === mh) out.push([BASE_BUILD, key, [...r.parts]]);
  }
  return out;
}

export function _base(mh, kind, key) {
  for (const [k, kk, ws] of bases(mh)) if (k === kind && (kind !== BASE_BUILD || kk === key)) return ws;
  return null;
}

export function _fingerprint(ws) {
  const b = Buffer.alloc(4 * ws.length);
  ws.forEach((w, i) => b.writeUInt32LE(w >>> 0, 4 * i));
  return crc32(b) & 0xffff;
}

// Python's difflib.SequenceMatcher(a, b, autojunk=False).get_opcodes(), with no junk: the same opcodes, so a code
// written here is the one save-garage writes for the same car.
export function _opcodes(a, b) {
  const b2j = new Map();
  b.forEach((x, j) => { if (!b2j.has(x)) b2j.set(x, []); b2j.get(x).push(j); });
  const longest = (alo, ahi, blo, bhi) => {
    let besti = alo, bestj = blo, bestsize = 0;
    let j2len = new Map();
    for (let i = alo; i < ahi; i++) {
      const newj2len = new Map();
      for (const j of b2j.get(a[i]) || []) {
        if (j < blo) continue;
        if (j >= bhi) break;
        const k = (j2len.get(j - 1) || 0) + 1;
        newj2len.set(j, k);
        if (k > bestsize) { besti = i - k + 1; bestj = j - k + 1; bestsize = k; }
      }
      j2len = newj2len;
    }
    while (besti > alo && bestj > blo && a[besti - 1] === b[bestj - 1]) { besti--; bestj--; bestsize++; }
    while (besti + bestsize < ahi && bestj + bestsize < bhi && a[besti + bestsize] === b[bestj + bestsize]) bestsize++;
    return [besti, bestj, bestsize];
  };
  const la = a.length, lb = b.length;
  const queue = [[0, la, 0, lb]], blocks = [];
  while (queue.length) {
    const [alo, ahi, blo, bhi] = queue.pop();
    const x = longest(alo, ahi, blo, bhi);
    const [i, j, k] = x;
    if (k) {
      blocks.push(x);
      if (alo < i && blo < j) queue.push([alo, i, blo, j]);
      if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi]);
    }
  }
  blocks.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
  let i1 = 0, j1 = 0, k1 = 0;
  const merged = [];
  for (const [i2, j2, k2] of blocks) {
    if (i1 + k1 === i2 && j1 + k1 === j2) k1 += k2;
    else { if (k1) merged.push([i1, j1, k1]); [i1, j1, k1] = [i2, j2, k2]; }
  }
  if (k1) merged.push([i1, j1, k1]);
  merged.push([la, lb, 0]);
  let i = 0, j = 0;
  const out = [];
  for (const [ai, bj, size] of merged) {
    const tag = i < ai && j < bj ? 'replace' : i < ai ? 'delete' : j < bj ? 'insert' : '';
    if (tag) out.push([tag, i, ai, j, bj]);
    i = ai + size; j = bj + size;
    if (size) out.push(['equal', ai, i, bj, j]);
  }
  return out;
}

// [[copy, delete, [inserted words]]] turning base into words, consuming base exactly.
export function _diff(base, words) {
  const out = [];
  let copy = 0, dele = 0, ins = [];
  for (const [op, a0, a1, b0, b1] of _opcodes(base, words)) {
    if (op === 'equal') {
      if (dele || ins.length) { out.push([copy, dele, ins]); copy = 0; dele = 0; ins = []; }
      copy += a1 - a0;
    } else {
      dele += a1 - a0;
      ins = [...ins, ...words.slice(b0, b1)];
    }
  }
  out.push([copy, dele, ins]);
  return out;
}

export const _diff_bits = (ops) => ops.reduce((n, [c, d, i]) => n + _gamma_bits(c) + _gamma_bits(d) + _gamma_bits(i.length) + i.reduce((m, x) => m + _word_bits(x), 0), 0);

// ---------------------------------------------------------------- the car dict
export function _hex8(v, what, code) {
  if (typeof v !== 'string' || !HEX8.test(v)) throw _err(code, what);
  return parseInt(v, 16);
}

export const _plate_ok = (p) => typeof p === 'string' && p.length === 8 && (PLACEHOLDERS.includes(p) || [...p].every((c) => PLATE_ALPHABET.includes(c)));

// The car dict read strictly (the rules under UNTRUSTED INPUT) -> the same dict, normalised (lower-case hex).
export function check_car(car, code = 'share_bad_code') {
  if (!isDict(car) || Object.keys(car).some((k) => !CAR_KEYS.has(k)) || [...CAR_KEYS].some((k) => !Object.hasOwn(car, k))) throw _err(code, 'fields');
  const model = _hex8(car.model, 'model', code);
  const preset = _hex8(car.preset, 'preset', code);
  const name = car.name;
  if (!Array.isArray(name) || name.length !== 2) throw _err(code, 'name');
  const n = name.map((x) => _hex8(x, 'name', code));
  if (n.some((x) => x && !vn.BY_HASH().has(x))) throw _err(code, 'name');
  if (!_plate_ok(car.plate)) throw _err(code, 'plate');
  const { words, rows } = car;
  if (!Array.isArray(words) || !(words.length >= 1 && words.length <= MAX_WORDS)) throw _err(code, 'words');
  const ws = words.map((x) => _hex8(x, 'words', code));
  if (ws.some((w) => w === 0 || w === M32) || new Set(ws).size !== ws.length) throw _err(code, 'words');
  if (!model) throw _err(code, 'model');
  if (!Array.isArray(rows) || rows.length > MAX_ROWS) throw _err(code, 'rows');
  const rs = [];
  for (const r of rows) {
    if (!Array.isArray(r) || r.length !== 4 || typeof r[2] !== 'boolean' || !pyInt(r[3])) throw _err(code, 'rows');
    const item = _hex8(r[0], 'rows', code), slot = _hex8(r[1], 'rows', code);
    if (!item || !slot || NEVER_SLOTS.has(slot) || !(r[3] >= 1 && r[3] <= MAX_QTY)) throw _err(code, 'rows');
    rs.push([_h(item), _h(slot), r[2], r[3]]);
  }
  if (new Set(rs.map((r) => r[1])).size !== rs.length) throw _err(code, 'rows');
  return { model: _h(model), preset: _h(preset), name: n.map(_h), plate: car.plate, words: ws.map(_h), rows: rs };
}

// ---------------------------------------------------------------- the code
// A car dict -> its code. use_base false writes the words without a build to start from (for measuring).
export function encode(car, use_base = true) {
  car = check_car(car);
  const mh = parseInt(car.model, 16);
  const m = g.MODELS().get(mh);
  if (m === undefined) throw _err('share_unknown_model');
  const w = new _Writer();
  w.put(mh, 32);
  const preset = parseInt(car.preset, 16);
  w.put(preset ? 1 : 0, 1);
  if (preset) w.put(preset, 32);
  const [n1, n2] = car.name.map((x) => parseInt(x, 16));
  w.put(n1 || n2 ? 1 : 0, 1);
  if (n1 || n2) {
    w.put(n1 ? vn.INDEX().get(n1) : 0, 7);
    w.put(n2 ? vn.INDEX().get(n2) : 0, 7);
  }
  const plate = car.plate;
  if (PLACEHOLDERS.includes(plate)) w.put(PLACEHOLDERS.indexOf(plate), 2);
  else {
    w.put(2, 2);
    for (const c of plate) w.put(PLATE_ALPHABET.indexOf(c), 6);
  }
  const words = car.words.map((x) => parseInt(x, 16));
  let best = [_gamma_bits(words.length - 1) + words.reduce((s, x) => s + _word_bits(x), 0), null];
  if (use_base) {
    for (const [kind, key, base] of bases(mh)) {
      const ops = _diff(base, words);
      const bits = 2 + (kind === BASE_BUILD ? 32 : 0) + 16 + _diff_bits(ops);
      if (bits < best[0]) best = [bits, [kind, key, base, ops]];
    }
  }
  if (best[1] === null) {
    w.put(BASE_NONE, 2);
    w.gamma(words.length - 1);
    for (const x of words) _put_word(w, x);
  } else {
    const [kind, key, base, ops] = best[1];
    w.put(kind, 2);
    if (kind === BASE_BUILD) w.put(key, 32);
    w.put(_fingerprint(base), 16);
    for (const [c, d, ins] of ops) {
      w.gamma(c); w.gamma(d); w.gamma(ins.length);
      for (const x of ins) _put_word(w, x);
    }
  }
  const sfx = m.name ? new Map([...SUFFIX_INDEX()].map(([s, i]) => [J(`slotid_vmod_${m.name}_base_${s}`), i])) : new Map();
  w.gamma(car.rows.length);
  for (const [item_h, slot_h, eq, qty] of car.rows) {
    const item = parseInt(item_h, 16), slot = parseInt(slot_h, 16);
    if (ITEM_INDEX().has(item)) { w.put(0, 1); w.put(ITEM_INDEX().get(item), ITEM_BITS); }
    else { w.put(1, 1); w.put(item, 32); }
    if (sfx.has(slot)) { w.put(0, 1); w.put(sfx.get(slot), SUFFIX_BITS); }
    else if (slot === g.S_TRUNK) w.put(0b10, 2);
    else if (slot === g.S_REGISTRATION) w.put(0b110, 3);
    else { w.put(0b111, 3); w.put(slot, 32); }
    w.put(eq ? 1 : 0, 1);
    w.put(qty !== 1 ? 1 : 0, 1);
    if (qty !== 1) w.gamma(qty - 2);
  }
  const body = w.data();
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(PREFIX, 'ascii'), body])));
  return `${PREFIX}-${Buffer.concat([body, crc]).toString('base64url')}`;
}

// The length a code would have as plain bytes (every hash whole, no tables, no bits): the "before" of the docs'
// measurements.
export function plain_length(car) {
  const n = 4 + 4 + 2 + 8 + 2 + 4 * car.words.length + 2 + 9 * car.rows.length + 4;
  return PREFIX.length + 1 + Math.floor((4 * n + 2) / 3);
}

// A pasted code without the chat's wrapping: spaces and line breaks out, backticks or quotes around it.
export function clean(text) {
  if (typeof text !== 'string') throw _err('share_empty');
  if (text.length > MAX_CODE * 4) throw _err('share_too_long');
  let t = text.replace(/\s+/gu, '');
  let s = 0, e = t.length;
  while (s < e && '`\'"<>'.includes(t[s])) s++;
  while (e > s && '`\'"<>'.includes(t[e - 1])) e--;
  t = t.slice(s, e);
  if (!t) throw _err('share_empty');
  if (t.length > MAX_CODE) throw _err('share_too_long');
  return t;
}

const _index = (i, n) => { if (i >= n) throw new BitError('index'); return i; };

// A code -> the car dict. Raises the codes under REFUSED.
export function decode(text) {
  const t = clean(text);
  if (/^SG\d{1,3}-[LJ]-.*$/i.test(t)) throw _err('share_outfit_code');
  const m = /^SGV(\d{1,3})-(.*)$/i.exec(t);
  if (!m) throw _err('share_not_code');
  if (Number(m[1]) !== VERSION) throw _err('share_version', m[1]);
  const data = m[2];
  if (!B64.test(data) || data.length % 4 === 1) throw _err('share_checksum');
  const raw = Buffer.from(data, 'base64url');
  if (raw.toString('base64url') !== data || raw.length < 5) throw _err('share_checksum');
  const body = raw.subarray(0, raw.length - 4), crc = raw.readUInt32BE(raw.length - 4);
  if (crc32(Buffer.concat([Buffer.from(PREFIX, 'ascii'), body])) !== crc) throw _err('share_checksum');
  let mh, preset, n1 = 0, n2 = 0, plate, words, rows;
  try {
    const r = new _Reader(body);
    mh = r.get(32);
    preset = r.get(1) ? r.get(32) : 0;
    if (r.get(1)) {
      const i1 = r.get(7), i2 = r.get(7);
      const N = vn.NAMES();
      if (i1 > N.length || i2 > N.length || !(i1 || i2)) throw new BitError('name');
      n1 = i1 ? N[i1 - 1][1] : 0;
      n2 = i2 ? N[i2 - 1][1] : 0;
    }
    const pk = r.get(2);
    if (pk === 3) throw new BitError('plate');
    if (pk < 2) plate = PLACEHOLDERS[pk];
    else {
      plate = '';
      for (let k = 0; k < 8; k++) plate += PLATE_ALPHABET[_index(r.get(6), PLATE_ALPHABET.length)];
    }
    const kind = r.get(2);
    if (kind === BASE_NONE) {
      const n = r.gamma() + 1;
      if (n > MAX_WORDS) throw new BitError('words');
      words = [];
      for (let k = 0; k < n; k++) words.push(_get_word(r));
    } else {
      const key = kind === BASE_BUILD ? r.get(32) : 0;
      const fp = r.get(16);
      if (!g.MODELS().has(mh)) throw _err('share_unknown_model');
      const base = _base(mh, kind, key);
      if (base === null || _fingerprint(base) !== fp) throw _err('share_base_changed');
      words = [];
      let at = 0;
      for (;;) {
        const c = r.gamma(), d = r.gamma(), k = r.gamma();
        if (at + c + d > base.length || words.length + c + k > MAX_WORDS) throw new BitError('words');
        words.push(...base.slice(at, at + c));
        at += c + d;
        for (let x = 0; x < k; x++) words.push(_get_word(r));
        if (at === base.length) break;
      }
    }
    const mm = g.MODELS().get(mh);
    if (mm === undefined) throw _err('share_unknown_model');
    const sfx = vd.SUFFIXES(), ITEMS = vd.ITEMS();
    const nrows = r.gamma();
    if (nrows > MAX_ROWS) throw new BitError('rows');
    rows = [];
    for (let x = 0; x < nrows; x++) {
      const item = r.get(1) === 0 ? ITEMS[_index(r.get(ITEM_BITS), ITEMS.length)] : r.get(32);
      let slot;
      if (r.get(1) === 0) {
        if (!mm.name) throw new BitError('slot');
        slot = J(`slotid_vmod_${mm.name}_base_${sfx[_index(r.get(SUFFIX_BITS), sfx.length)]}`);
      } else if (r.get(1) === 0) slot = g.S_TRUNK;
      else if (r.get(1) === 0) slot = g.S_REGISTRATION;
      else slot = r.get(32);
      const eq = Boolean(r.get(1));
      const qty = r.get(1) ? r.gamma() + 2 : 1;
      rows.push([_h(item), _h(slot), eq, qty]);
    }
    r.end();
  } catch (e) {
    if (e instanceof BitError) throw _err('share_bad_code', e.message);
    throw e;
  }
  return check_car({ model: _h(mh), preset: _h(preset), name: [_h(n1), _h(n2)], plate, words: words.map(_h), rows });
}

// ---------------------------------------------------------------- the file
// [car dict, with optional label and note] -> the file's text.
export function build_file(cars) {
  const out = [];
  for (const c of cars) {
    const x = check_car(Object.fromEntries([...CAR_KEYS].filter((k) => Object.hasOwn(c, k)).map((k) => [k, c[k]])), 'share_bad_file');
    for (const k of ['label', 'note']) if (c[k]) x[k] = c[k];
    out.push(x);
  }
  const text = JSON.stringify({ format: FILE_FORMAT, version: FILE_VERSION, vehicles: out }, null, 1);
  parse_file(text);                                     // never a file this module wouldn't read back
  return text;
}

// A file's text (string or Buffer) -> [car dict] (with label and note when it has them).
export function parse_file(text) {
  if (Buffer.isBuffer(text) || text instanceof Uint8Array) {
    if (text.length > MAX_FILE) throw _err('share_too_big');
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(text);   // a BOM is taken off, as utf-8-sig does
    } catch {
      throw _err('share_bad_file', 'not UTF-8');
    }
  }
  if (typeof text !== 'string') throw _err('share_bad_file');
  if (Buffer.byteLength(text, 'utf8') > MAX_FILE) throw _err('share_too_big');
  text = text.replace(/^﻿+/, '');
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    throw _err('share_bad_file', 'not JSON');
  }
  if (!isDict(obj) || obj.format !== FILE_FORMAT) throw _err('share_bad_file', 'format');
  if (obj.version !== FILE_VERSION) throw _err('share_version', String(obj.version === undefined ? 'None' : obj.version));
  if (Object.keys(obj).some((k) => !['format', 'version', 'vehicles'].includes(k))) throw _err('share_bad_file', 'fields');
  const cars = obj.vehicles;
  if (!Array.isArray(cars) || !cars.length) throw _err('share_bad_file', 'vehicles');
  if (cars.length > MAX_CARS) throw _err('share_too_big');
  const out = [];
  cars.forEach((c, i) => {
    const where = `vehicle ${i + 1}`;
    if (!isDict(c) || Object.keys(c).some((k) => !FILE_CAR_KEYS.has(k))) throw _err('share_bad_file', `${where}: fields`);
    let x;
    try {
      x = check_car(Object.fromEntries([...CAR_KEYS].filter((k) => Object.hasOwn(c, k)).map((k) => [k, c[k]])), 'share_bad_file');
    } catch (e) {
      if (e instanceof fl.FeatureError) throw _err('share_bad_file', `${where}: ${e.detail || 'fields'}`);
      throw e;
    }
    for (const k of ['label', 'note']) {
      const v = c[k];
      if (v === null || v === undefined) continue;
      if (typeof v !== 'string' || v.length > MAX_NAME || CTRL.test(v)) throw _err('share_bad_file', `${where}: ${k}`);
      x[k] = v;
    }
    out.push(x);
  });
  return out;
}

// {code: text} or {file: text} -> [car dict].
export function read(body) {
  if (!isDict(body)) throw _err('share_empty');
  if (typeof body.code === 'string') return [decode(body.code)];
  if (typeof body.file === 'string') return parse_file(body.file);
  throw _err('share_empty');
}

// ---------------------------------------------------------------- export: a parked car of a save
// The parked car with SaveKey key (8 hex or an int) of save b as a shared car: {car, code, key, model, label, plate,
// appName, length, tablesLength, plainLength, base, dropped, spot}. parking: read a car in a safehouse's parking too.
export function exportCar(b, key, parking = false) {
  const k = g._hexid(key, 'bad_request');
  if (!k) throw _err('bad_request');
  const s = new fl.Save(b);
  const v = g._view(s.text(g.SEC_INV));
  let recs;
  try {
    recs = fl.payload(s.text(g.SEC_VEH), g.SEC_VEH)[g.K_RECORDS];
    if (!Array.isArray(recs)) throw new TypeError();
  } catch (e) {
    if (e instanceof TypeError || e instanceof SyntaxError || e instanceof RangeError || e instanceof money.SaveError) throw _err('garage_layout');
    throw e;
  }
  const rows = v.vehicles.filter((r) => u32(r.cols[g.V_KEY]) === k);
  if (!rows.length) throw _err('stale_item');
  if (rows.length > 1) throw _err('record_shared');
  const row = rows[0];
  const main_garage = new Set(g._garages(v).map((x) => `${x.pid},${x.ambient}`));
  const [where, spot] = g._locate_vehicle(v, row, main_garage);
  if (where !== 'garage' || spot === null) throw _err('share_not_parked', where);
  if (spot[1] && !parking) throw _err('read_only', 'parking');   // a story car in a safehouse's parking (as garage._plates)
  let tracked;
  try {
    tracked = g._tracked_serials(loads(s.text(g.SEC_TRACK)));
  } catch (e) {
    if (e instanceof money.SaveError) tracked = new Set();
    else if (e instanceof SyntaxError || e instanceof TypeError || e instanceof RangeError) throw _err('read_only');
    else throw e;
  }
  if (tracked.has(u32(row.cols[g.V_SERIAL]))) throw _err('vehicle_active');
  const hits = recs.filter((rec) => isDict(rec) && pyInt(rec[g.K_REC_ID]) && u32(rec[g.K_REC_ID]) === k);
  if (hits.length > 1) throw _err('record_shared');
  const raw = hits.length ? g._record_raw(hits[0]) : null;
  if (raw === null) throw _err('share_no_record');
  const mh = g._record_model(raw);
  const m = g.MODELS().get(mh);
  if (m === undefined || m.item !== row.item) throw _err('read_only', 'model');
  if (g.HELD_BACK.has(mh)) throw _err('model_held_back');
  if (g.EDITIONS().has(mh)) throw _err('share_edition_car');
  const words = g.record_words(raw), plate = g.record_plate(raw);
  if (words === null || plate === null) throw _err('share_unsupported', 'record');
  let p8 = plate[2];
  if (!PLACEHOLDERS.includes(p8)) {
    p8 = p8.replace(/\0+$/, '').padEnd(8, ' ');
    if (!_plate_ok(p8)) throw _err('share_unsupported', 'plate');
  }
  const held = !PLACEHOLDERS.includes(p8);              // the record holds the car's plate: the plate_text word goes
  const dropped = { trackerWords: 0, marker: 0, plateWords: 0, trackerRows: 0, cargoRows: 0 };
  const keep = [];
  for (const w of words) {
    if (g.TRACKER_WORDS.has(w)) dropped.trackerWords += 1;
    else if (w === MARKER) dropped.marker += 1;
    else if (held && gpl.PLATE_TEXT_WORDS().has(w)) dropped.plateWords += 1;
    else keep.push(w);
  }
  const tslot = m.name ? J(`slotid_vmod_${m.name}_base_tracker`) : null;
  const out_rows = [];
  for (const c of [...(v.kids.get(row.guid) || [])].sort((x, y) => (x.guid < y.guid ? -1 : x.guid > y.guid ? 1 : 0))) {
    if (c.list !== 1) throw _err(c.list === 2 ? 'read_only' : 'share_unsupported', 'rows');
    const below = g._subtree(v, c.guid).slice(1);
    if (g.TRACKER_ITEMS.has(c.item) || c.slot === tslot) {
      dropped.trackerRows += 1;
      if (below.length) throw _err('share_unsupported', 'rows');
      continue;
    }
    if (below.length) {
      if (c.slot !== g.S_TRUNK) throw _err('share_unsupported', 'rows');
      dropped.cargoRows += below.length;              // bags and what is in them: the trunk's cargo, not the car
    }
    out_rows.push([_h(c.item), _h(c.slot), Boolean(c.eq), Number(c.qty)]);
  }
  const cols = row.cols;
  let car = { model: _h(mh), preset: _h(cols[g.V_PRESET]), name: [_h(cols[g.V_B3]), _h(cols[g.V_A5])],
    plate: p8, words: keep.map(_h), rows: out_rows };
  if (car.name.some((x) => x !== '00000000' && !vn.BY_HASH().has(parseInt(x, 16)))) car.name = ['00000000', '00000000'];   // not the game's lists: not shared
  car = check_car(car, 'share_unsupported');
  const code = encode(car);
  const plain = encode(car, false);
  return { car, code, key: _h(k), model: _h(mh), label: g.model_label(mh), plate: g.plate_text(plate[2]),
    appName: vn.text(cols[g.V_B3], cols[g.V_A5]), length: code.length, tablesLength: plain.length,
    plainLength: plain_length(car), base: _code_base(code), dropped, spot: g._spot_id(...spot) };
}
export { exportCar as export };

// 'stock', 'donor', 'build' or null: what the words of a code are written against.
export function _code_base(code) {
  const raw = Buffer.from(code.split('-').slice(1).join('-'), 'base64url');
  const r = new _Reader(raw.subarray(0, raw.length - 4));
  r.get(32);
  if (r.get(1)) r.get(32);
  if (r.get(1)) r.get(14);
  if (r.get(2) === 2) r.get(48);
  return { [BASE_NONE]: null, [BASE_STOCK]: 'stock', [BASE_DONOR]: 'donor', [BASE_BUILD]: 'build' }[r.get(2)];
}

// ---------------------------------------------------------------- checks against the catalogue and a save
// Map {word: Set of models} of the parts of every model's own body slots (garagemods.MODS, not SHARED_SLOTS).
export const _body_owners = memo(() => {
  const own = new Map();
  for (const [mh, slots] of gm.MODS()) {
    for (const [slot, [opts, stock]] of Object.entries(slots)) {
      if (SHARED_SLOTS().has(slot)) continue;
      for (const w of [...gm.words(opts), ...gm.words(stock)]) {
        if (!own.has(w)) own.set(w, new Set());
        own.get(w).add(mh);
      }
    }
  }
  return own;
});

export function _own_words(mh) {
  const ws = new Set();
  for (const slot of gm.slots(mh).values()) { for (const w of slot.options) ws.add(w); for (const w of slot.stock) ws.add(w); }
  for (const [, , b] of bases(mh)) for (const w of b) ws.add(w);
  return ws;
}

// {a model's own part slot: that model's item}, as invrepair._vmod_slots() has it. Built here, synchronously: that one is
// async in this port (it imports garage.mjs lazily), and a Promise here let every other model's slot through.
export const _vmod_owner = memo(() => {
  const out = new Map();
  for (const m of g.MODELS().values()) {
    if (m.name) for (const suf of invrepair().VMOD_SUFFIXES) { const k = J(`slotid_vmod_${m.name}_base_${suf}`); if (!out.has(k)) out.set(k, u32(m.item)); }
  }
  return out;
});

// ROWS UNDER A CAR: every row under a car of the 85 game-written cars of the owner's and players' saves (2,076 rows,
// 6 Dec 2026) has quantity 1 and is a car part, wear, trunk or registration row; none is an item the Wardrobe, gear or
// guns catalogue knows or another vehicle. A row that isn't that shape is refused before it can reach a save.
export const TRUNK_ITEMS = new Set(Array.from({ length: 16 }, (_, i) => J(`vehicle_trunk_storage_${i + 1}`)));   // sizes 2 to 10 seen

// [items, slots] that are never a row under a car: every item and slot of the Wardrobe and gear catalogue, and every
// vehicle's own item (a car under a car).
export const _foreign = memo(() => {
  const ic = itemcatalog();
  const ITEMS = typeof ic.ITEMS === 'function' ? ic.ITEMS() : ic.ITEMS;
  const items = new Set([...ITEMS.map((x) => parseInt(x.id, 16)), ...[...g.MODELS().values()].map((x) => u32(x.item)), ...[...gp.POLICE_ITEMS().keys()].map(u32)]);
  const slots = new Set(ITEMS.filter((x) => x.s).map((x) => parseInt(x.s, 16)));
  return [items, slots];
});

// Raises share_foreign_row for a row under the car that isn't a car's own row (ROWS UNDER A CAR).
export function _rows_check(rows) {
  const [items, slots] = _foreign();
  for (const [it, sl, eq, qty] of rows) {
    if (qty !== 1 || items.has(it) || slots.has(sl)
      || (sl === g.S_TRUNK && (!TRUNK_ITEMS.has(it) || eq))
      || (sl === g.S_REGISTRATION && (it !== g.REGISTRATION_ITEM || !eq))
      || (TRUNK_ITEMS.has(it) && sl !== g.S_TRUNK) || (it === g.REGISTRATION_ITEM && sl !== g.S_REGISTRATION)) {
      throw _err('share_foreign_row', `${_h(it)} at ${_h(sl)}`);
    }
  }
}

// True when the save holds a car or the garage of the edition named (an EDITIONS car of it, or its garage).
export function has_edition(v, edition) {
  for (const [mh, e] of g.EDITIONS()) {
    if (e.edition !== edition) continue;
    if (v.owned.has(e.garage) || v.vehicles.some((r) => r.item === g.MODELS().get(mh).item)) return true;
  }
  return false;
}

// What Save Garage's catalogue says about a car dict (no save needed): raises the first refusal, else returns {model,
// label, class, tag, variant, edition}.
export function catalogue_check(car) {
  const mh = parseInt(car.model, 16);
  const m = g.MODELS().get(mh);
  if (m === undefined) throw _err('share_unknown_model');
  if (g.HELD_BACK.has(mh)) throw _err('model_held_back', g.HELD_BACK.get(mh));
  if (g.EDITIONS().has(mh)) throw _err('share_edition_car');
  const words = car.words.map((x) => parseInt(x, 16));
  const bad = words.filter((w) => g.TRACKER_WORDS.has(w) || w === MARKER);
  const tslot = m.name ? J(`slotid_vmod_${m.name}_base_tracker`) : null;
  const rows = car.rows.map(([a, b2, eq, q]) => [parseInt(a, 16), parseInt(b2, 16), eq, q]);
  if (bad.length || rows.some(([it, sl]) => g.TRACKER_ITEMS.has(it) || sl === tslot)) throw _err('share_tracker');
  const owners = _body_owners();
  let own = null;
  for (const w of words) {
    if (owners.has(w) && !owners.get(w).has(mh)) {
      own = own !== null ? own : _own_words(mh);
      if (!own.has(w)) throw _err('share_wrong_part', _h(w));
    }
  }
  const vmod = _vmod_owner();
  for (const [, sl] of rows) {
    if (hasm(vmod, sl) && getm(vmod, sl) !== u32(m.item)) throw _err('share_wrong_part', _h(sl));
  }
  _rows_check(rows);
  const preset = parseInt(car.preset, 16);
  const so = sd.RECIPES().get(`${mh},${preset}`) || gl.LOOKS().get(`${mh},${preset}`) || null;
  return { model: car.model, label: g.model_label(mh), class: m.class, tag: m.tag, variant: so ? so.name : null, edition: m.edition || null };
}

// What the page shows of a car: its plate, app name, the mod slots its parts fill, its upgrades, its rows.
export function summary(car) {
  const mh = parseInt(car.model, 16);
  const m = g.MODELS().get(mh) || null;
  const words = car.words.map((x) => parseInt(x, 16));
  const slots = m ? g._slot_words(mh, words) : new Map();
  const LABELS = gm.LABELS();
  const parts = [...slots].filter(([, ws]) => ws.length).map(([s]) => LABELS[s]);
  const kids = car.rows.map(([, sl]) => ({ slot: parseInt(sl, 16) }));
  const installed = g._installed_parts(m ? m.name : null, kids);
  const ups = Object.values(g.UPGRADES).filter((u) => words.includes(u.word)).map((u) => u.label);
  let trunk = null;
  for (const [n, it] of g.TRUNK_ITEM) if (car.rows.some((r) => parseInt(r[0], 16) === it)) { trunk = n; break; }
  const plate = car.plate;
  return { plate: PLACEHOLDERS.includes(plate) ? null : (plate.replace(/ +$/, '') || null),
    plateLayout: plate, placeholder: PLACEHOLDERS.includes(plate),
    appName: vn.text(parseInt(car.name[0], 16), parseInt(car.name[1], 16)), name: car.name,
    words: words.length, rows: car.rows.length, parts,
    installed: installed.filter((x) => !parts.includes(x)), upgrades: ups, trunk };
}

// A shared car held against this save: the catalogue's checks, the edition check, and with a target ({spot: id} or
// {replace: car}) a trial of the whole Garage edit (garage.apply, nothing kept). -> {car, summary, check, refused,
// detail, trial, sent, code, experimental, tested}.
export function preview(b, car, target = null, plate = null, name = null) {
  if (isDict(car) && Object.keys(car).some((k) => !FILE_CAR_KEYS.has(k))) throw _err('share_bad_code', 'fields');
  const sent = isDict(car) ? Object.fromEntries(['label', 'note'].filter((k) => car[k]).map((k) => [k, car[k]])) : {};   // a file's display fields
  car = check_car(isDict(car) ? Object.fromEntries([...CAR_KEYS].filter((k) => Object.hasOwn(car, k)).map((k) => [k, car[k]])) : car);
  const out = { car, summary: summary(car), check: null, refused: null, detail: null, trial: null,
    sent, code: g.MODELS().has(parseInt(car.model, 16)) ? encode(car) : null, experimental: true, tested: TESTED };
  try {
    out.check = catalogue_check(car);
    const mh = parseInt(car.model, 16);
    const m = g.MODELS().get(mh);
    if (m.tag === 'edition') {
      const s = new fl.Save(b);
      const v = g._view(s.text(g.SEC_INV));
      if (!has_edition(v, m.edition)) throw _err('share_edition_missing', m.edition);
    }
  } catch (e) {
    if (!(e instanceof fl.FeatureError)) throw e;
    out.refused = e.message;
    out.detail = e.detail ?? null;
    return out;
  }
  if (target !== null && target !== undefined) {
    const entry = { ...target, car };
    if (plate !== null && plate !== undefined) entry.plate = plate;
    if (name !== null && name !== undefined) entry.name = name;
    try {
      const [, log] = g.apply(b, { shared: [entry], experimental: true });
      out.trial = { log };
    } catch (e) {
      if (!(e instanceof fl.FeatureError)) throw e;
      out.trial = { refused: e.message, detail: e.detail ?? null };
    }
  }
  return out;
}

// ---------------------------------------------------------------- the Garage edit (garage.apply "shared")
// One "shared" entry of a Garage edit -> what garage.mjs writes: {car, model, build, plate (8 latin1 chars),
// keep_plate_words, rows, n1, n2, target: ['spot', text] | ['replace', ident] | ['auto', null]}. entry: {code} or {car},
// and optionally spot (a spot id) or replace (a car), plate (a plate the player writes: the record's plate_text words
// go) and name ([8 hex, 8 hex], the app name).
export function prepare(entry) {
  if (!isDict(entry) || Object.keys(entry).some((k) => !['code', 'car', 'spot', 'replace', 'plate', 'name'].includes(k))
    || Object.hasOwn(entry, 'code') === Object.hasOwn(entry, 'car') || (Object.hasOwn(entry, 'spot') && Object.hasOwn(entry, 'replace'))) throw _err('bad_request');
  let car = Object.hasOwn(entry, 'code') ? decode(entry.code) : check_car(entry.car);
  if (entry.name !== null && entry.name !== undefined) car = check_car({ ...car, name: entry.name });
  catalogue_check(car);
  const mh = parseInt(car.model, 16);
  const m = g.MODELS().get(mh);
  let words = car.words.map((x) => parseInt(x, 16));
  let p8, keep;
  if (entry.plate !== null && entry.plate !== undefined) {
    p8 = g.plate_bytes(entry.plate);
    keep = false;
  } else {
    p8 = car.plate;
    keep = PLACEHOLDERS.includes(car.plate);            // the code's plate_text word, if any, is its plate then
  }
  if (!keep && words.some((w) => gpl.PLATE_TEXT_WORDS().has(w))) words = words.filter((w) => !gpl.PLATE_TEXT_WORDS().has(w));
  const build = { kind: 'stock', model: mh, spec: m.name ? J(m.name + '_base_spec') : 0, config: 0, preset: parseInt(car.preset, 16),
    parts: words, source: 'shared', words: words.length, bytes: 42 + 4 * words.length + 12 + 8 + 12, upgrades: [],
    note: 'shared car', keep_plate_words: keep };
  if (!build.spec) throw _err('share_unknown_model');
  let target;
  if (Object.hasOwn(entry, 'replace')) target = ['replace', entry.replace];
  else if (entry.spot !== null && entry.spot !== undefined) {
    if (typeof entry.spot !== 'string') throw _err('bad_spot');
    target = ['spot', entry.spot];
  } else target = ['auto', null];
  return { car, model: mh, build, plate: p8, keep_plate_words: keep,
    rows: car.rows.map(([a, s, eq, q]) => [parseInt(a, 16), parseInt(s, 16), eq, q]),
    n1: parseInt(car.name[0], 16), n2: parseInt(car.name[1], 16), target };
}
