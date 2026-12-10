// GTA VI story save container ("ASAV" version 2, Xbox Series / larp / VIctory layout).
//   header 0x170 bytes | AES-256-CTR( PKCS#7( LZ4 block( JSAV ) ) ) | 32-byte integrity tag
// Layout and constants: NeonTideVI/neon-tide codec.rs, NotHGM/save-garage engine/xboxsave.py (header map),
// spk-c/ViceHex engine/victory_save.py (the "1" Save Game Header blob). Port of save-tools/GtaSave.ps1.
import crypto from 'node:crypto';
import * as lz4 from './lz4.mjs';
import { SaveError } from './errors.mjs';
export { SaveError };

export const HDR = 0x170, TAG = 32;
const SEED = 0x4BF672ED, ENCRYPTED = 0x80, INTEGRITY = 0x100;
export const OFF = { flags: 0x10, clear: 0x18, decoded: 0x1C, time: 0x20, title: 0x28, slot: 0x128, autosave: 0x150,
  list: 0x154, percent: 0x158, index: 0x15C, csum: 0x160, end: 0x168 };
const KEY = Buffer.from('76a15074d1daeea87a1d19efac61e8bab3cce5a19658c5f5cb998d2261919eb2', 'hex');
const IV = Buffer.from('6370edc3c58aa56eaac4550b68556e06', 'hex');
const INNER = [0x4710EAAA, 0x037CCC2C, 0x6F0951E4, 0xF47E5CAB, 0x4336B48A, 0xD406CCBD, 0xFFB06142, 0x3AB12B69];
const OUTER = [0x249F1D72, 0x38AF7FB4, 0xFB751A8B, 0x18CC9974, 0x1983CA88, 0x9600194A, 0x1F423665, 0x81B17751];
const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
  0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08,
  0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];


// Jenkins one-at-a-time over SIGNED bytes (what the game uses for its checksums).
export function joaat(buf, seed = 0, start = 0, end = buf.length) {
  let h = seed >>> 0;
  for (let i = start; i < end; i++) {
    const b = buf[i];
    h = (h + (b < 128 ? b : b - 256)) >>> 0;
    h = (h + (h << 10)) >>> 0;
    h = (h ^ (h >>> 6)) >>> 0;
  }
  h = (h + (h << 3)) >>> 0; h = (h ^ (h >>> 11)) >>> 0;
  return (h + (h << 15)) >>> 0;
}
// joaat of a name, as the save's hashed keys are made (lower case).
export const hashName = (s) => joaat(Buffer.from(String(s).toLowerCase(), 'latin1'));
export const hex8 = (n) => '0x' + (n >>> 0).toString(16).padStart(8, '0');

export function headerChecksum(raw) {
  const h = Buffer.from(raw.subarray(0, HDR)); h.fill(0, OFF.csum, OFF.csum + 4);
  return joaat(h, SEED);
}

// SHA-256 resumed from a state that has already absorbed one 64-byte block.
const rotr = (x, n) => (x >>> n) | (x << (32 - n));
function compress(st, b, o) {
  const w = new Uint32Array(64);
  for (let i = 0; i < 16; i++) w[i] = b.readUInt32BE(o + 4 * i);
  for (let i = 16; i < 64; i++) {
    const x = w[i - 15], y = w[i - 2];
    w[i] = (w[i - 16] + (rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3)) + w[i - 7] + (rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10))) >>> 0;
  }
  let [a, bb, c, d, e, f, g, h] = st;
  for (let i = 0; i < 64; i++) {
    const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
    const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) >>> 0;
    h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
  }
  st[0] = (st[0] + a) >>> 0; st[1] = (st[1] + bb) >>> 0; st[2] = (st[2] + c) >>> 0; st[3] = (st[3] + d) >>> 0;
  st[4] = (st[4] + e) >>> 0; st[5] = (st[5] + f) >>> 0; st[6] = (st[6] + g) >>> 0; st[7] = (st[7] + h) >>> 0;
}
function resume(init, msg) {
  const st = init.slice(), len = msg.length;
  let padLen = len + 1; while ((padLen + 8) % 64) padLen++;
  const p = Buffer.alloc(padLen + 8); msg.copy(p, 0, 0, len); p[len] = 0x80;
  p.writeBigUInt64BE(BigInt(64 + len) * 8n, padLen);
  for (let o = 0; o < p.length; o += 64) compress(st, p, o);
  const out = Buffer.alloc(32); st.forEach((v, i) => out.writeUInt32BE(v >>> 0, 4 * i));
  return out;
}
export const saveTag = (covered) => resume(OUTER, resume(INNER, covered));

function ctr(data) {        // 128-bit big-endian counter from IV, the same both ways
  const c = crypto.createCipheriv('aes-256-ctr', KEY, IV);
  return Buffer.concat([c.update(data), c.final()]);
}

export function parseHeader(raw) {
  if (raw.length < HDR || raw.toString('latin1', 0, 4) !== 'ASAV') throw new SaveError('not an ASAV save');
  const z = (s) => s.split('\0')[0];
  return {
    version: raw.readUInt32LE(4), kind: raw.readUInt32LE(8), mode: raw.readUInt32LE(0xC), flags: raw.readUInt32LE(OFF.flags),
    headerSize: raw.readUInt32LE(0x14), clear: raw.readUInt32LE(OFF.clear), decoded: raw.readUInt32LE(OFF.decoded),
    time: Number(raw.readBigUInt64LE(OFF.time)), title: z(raw.toString('utf16le', OFF.title, OFF.slot)),
    slot: z(raw.toString('latin1', OFF.slot, OFF.autosave)), autosave: raw.readUInt32LE(OFF.autosave),
    list: raw.readUInt32LE(OFF.list), percent: raw.readFloatLE(OFF.percent), index: raw.readUInt32LE(OFF.index),
    checksum: raw.readUInt32LE(OFF.csum), end: raw.readUInt32LE(OFF.end),
  };
}

export function decode(raw) {
  const h = parseHeader(raw);
  if (h.headerSize !== HDR) throw new SaveError('unexpected header size');
  if ((h.flags & (ENCRYPTED | INTEGRITY)) !== (ENCRYPTED | INTEGRITY)) throw new SaveError('not an encrypted story save');
  const end = h.end;
  if (end > raw.length || end < HDR + TAG) throw new SaveError('truncated');
  const headerOk = h.checksum === headerChecksum(raw);
  const tagOk = saveTag(raw.subarray(0, end - TAG)).equals(raw.subarray(end - TAG, end));
  let p = ctr(raw.subarray(HDR, end - TAG));
  const n = p[p.length - 1];
  let padOk = n >= 1 && n <= 16;
  for (let i = p.length - n; padOk && i < p.length; i++) if (p[i] !== n) padOk = false;
  if (!padOk) throw new SaveError('bad padding: wrong key or damaged save');
  p = p.subarray(0, p.length - n);
  const sizesOk = HDR + p.length === h.clear;
  const jsav = lz4.decompress(p, h.decoded - HDR);
  return { header: h, jsav, headerOk, tagOk, padOk, sizesOk, intact: headerOk && tagOk && padOk && sizesOk };
}

// A "0" from decoded data and a header template; decoded again and compared. The compressor is the game's own, so
// for a save the game wrote, encode(decode(raw).jsav, raw) gives back raw byte for byte.
// The whole "0" from a header (its first HDR bytes) and decoded data. Sizes, checksum and tag are made again; the rest
// of the header is kept as given.
export function rebuild(header, jsav) {
  const comp = lz4.compress(jsav);
  const pad = 16 - (comp.length % 16);
  const ct = ctr(Buffer.concat([comp, Buffer.alloc(pad, pad)]));
  const end = HDR + ct.length + TAG, o = Buffer.alloc(end);
  header.copy(o, 0, 0, HDR);
  o.writeUInt32LE(HDR + comp.length, OFF.clear);
  o.writeUInt32LE(HDR + jsav.length, OFF.decoded);
  o.writeUInt32LE(end, OFF.end);
  o.writeUInt32LE(headerChecksum(o), OFF.csum);
  ct.copy(o, HDR);
  saveTag(o.subarray(0, end - TAG)).copy(o, end - TAG);
  return o;
}
export function encode(jsav, template) {
  const h = parseHeader(template);
  if (h.end !== template.length) throw new SaveError('template has data past its stored length');
  const o = rebuild(template, jsav);
  const back = decode(o);
  if (!back.intact || !back.jsav.equals(jsav)) throw new SaveError('round trip failed');
  return o;
}

// Same save with header fields changed (slot, slot number, autosave mark, title, time); the encrypted body stays
// byte for byte, the header checksum and the integrity tag are made again.
export function reseal(raw, patch = {}) {
  const o = Buffer.from(raw);
  if (patch.title !== undefined) {
    const t = Buffer.from(patch.title, 'utf16le');
    if (t.length > OFF.slot - OFF.title - 2) throw new SaveError('title too long');
    o.fill(0, OFF.title, OFF.slot); t.copy(o, OFF.title);
  }
  if (patch.slot !== undefined) { o.fill(0, OFF.slot, OFF.autosave); Buffer.from(patch.slot, 'latin1').copy(o, OFF.slot); }
  if (patch.autosave !== undefined) o.writeUInt32LE(patch.autosave >>> 0, OFF.autosave);
  if (patch.index !== undefined) o.writeUInt32LE(patch.index >>> 0, OFF.index);
  if (patch.time !== undefined) o.writeBigUInt64LE(BigInt(Math.floor(patch.time)), OFF.time);
  o.writeUInt32LE(headerChecksum(o), OFF.csum);
  const end = o.readUInt32LE(OFF.end);
  saveTag(o.subarray(0, end - TAG)).copy(o, end - TAG);
  const back = decode(o);
  if (!back.intact) throw new SaveError('reseal did not verify');
  return o;
}

// The 296-byte "1" blob (Save Game Header) that goes with a "0".
export function companion(raw) {
  const c = Buffer.alloc(296);
  c.writeUInt32LE(6, 0); c.writeUInt32LE(raw.length, 4); c.writeUInt32LE(joaat(raw), 8);
  raw.copy(c, 16, 32, 40); raw.copy(c, 24, 340, 344); raw.copy(c, 28, 24, 28); raw.copy(c, 32, 28, 32); raw.copy(c, 36, 40, 296);
  let d = 0;
  for (const [a, b] of [[16, 24], [36, 292], [24, 28], [28, 32], [32, 36], [8, 12]]) d = joaat(c, d, a, b);
  c.writeUInt32LE(d, 12);
  return c;
}

export function manifest(slot) {
  const parts = [slot, slot, 'Save Game Data', 'Save Game Header'].map((s) => {
    const b = Buffer.from(s, 'utf8'), l = Buffer.alloc(4); l.writeUInt32LE(b.length); return Buffer.concat([l, b]);
  });
  return Buffer.concat(parts);
}
export function parseManifest(b) {
  const out = []; let p = 0;
  while (p < b.length) { const l = b.readUInt32LE(p); out.push(b.toString('utf8', p + 4, p + 4 + l)); p += 4 + l; }
  return out;
}

// larp's container folder name: the name, '~', 64-bit FNV-1a of the exact name.
export function containerFolder(name) {
  let h = 0xcbf29ce484222325n;
  for (const c of Buffer.from(name, 'latin1')) h = ((h ^ BigInt(c)) * 0x100000001b3n) & 0xffffffffffffffffn;
  return `${name}~${h.toString(16).padStart(16, '0')}`;
}
