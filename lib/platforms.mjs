// Saves from other platforms: PS5, Xbox Series, VIctory, Whiplash and other PC ports of the Xbox build. EXPERIMENTAL:
// not tested on those platforms by Savit.
//
// Port of NotHGM/save-garage engine/platforms.py, with the parts of engine/xboxsave.py it needs that lib/codec.mjs
// doesn't hold (GPL-3.0, with the additional terms in NOTICE). Save Garage adapted parts of those from ViceHex by spk-c
// (GPL-3.0: the checks on a profile zip's entries, replacing one slot of a profile) and gta6-ps5-to-victory by Noamb15
// (MIT: the PS5/Xbox conversion, the Save Game Header, the slot files); see NOTICE and CREDITS-save-garage.md. The
// MIT notice of gta6-ps5-to-victory (https://github.com/Noamb15/gta6-ps5-to-victory), as Save Garage carries it:
//
//   Copyright (c) 2026 Noamb15
//
//   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
//   documentation files (the "Software"), to deal in the Software without restriction, including without limitation
//   the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
//   to permit persons to whom the Software is furnished to do so, subject to the following conditions:
//
//   The above copyright notice and this permission notice shall be included in all copies or substantial portions of
//   the Software.
//
//   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
//   THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
//   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
//   CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
//   IN THE SOFTWARE.
//
// Files only. What a player has on this computer is read here: a decrypted PS5 save (SARC0003, memory.dat), a PS5
// save file as Garlic Manager gives it, a GarlicSaves chives.dat, Xbox blobs or a cloud-save downloader's folder
// (zipped), a VIctory export zip or a title-folder backup. A save is written back as a file for each of them. Save
// Garage's network parts (GarlicSaves, the Xbox cloud, PS5 pairing) aren't part of Savit.
//
// Every one of these saves is the game's ASAV container (lib/codec.mjs): version 1 on a PS5, version 2 in the Xbox
// build the PC ports run. The two differ in the version, the header checksum and the integrity trailer only; the
// encrypted save inside is the same bytes, so a conversion keeps the game's own bytes (convert, fitSlot).
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import * as C from './codec.mjs';
import { SaveError } from './errors.mjs';

const { HDR, TAG, OFF } = C;
export const PS5 = 1, XBOX = 2, STORY_KIND = 1, STORY_MODE = 3, STORY_FLAGS = 0x180;
export const AUTOSAVE_SLOT = 'SARC0015', PS5_AUTOSAVE_SIZE = 2 * 1024 * 1024;
export const MAX_FILE = 32 * 1024 * 1024, MAX_JSAV = 64 * 1024 * 1024;
export const SGH_SIZE = 0x128, SGH_VERSION = 6;
export const BLOB_DATA = 'Save Game Data', BLOB_HEADER = 'Save Game Header';
const BODY_MAGIC = Buffer.from('{"CodeSaveBlocks":[', 'latin1');

export const TITLE_ID = '7952987A';
export const USER = '0009000000000001';                         // the one player of VIctory's XGameSave
export const SCID = '00000000-0000-0000-0000-00007952987a';     // GTA VI's service configuration
export const SAVES = `saves/${USER}/${SCID}/`;                  // where the containers are, from the title folder
const PARTS = ['saves', 'storage'];
export const SETTINGS = 'SettingsProfileSettings';
export const STORY_RE = /^SARC[0-9]{4}$/;
const CONTAINER_RE = /^(.+)~([0-9a-f]{16})$/, VERSION_RE = /^v([1-9][0-9]{0,15})$/;
export const PLATFORMS = ['ps5', 'xbox', 'victory', 'whiplash'];
export const XBOX_FORMAT = ['victory', 'whiplash', 'xbox'];     // the platforms that keep the Xbox format
export const PCPORT = 'pcport';                                 // a neutral PC port of the Xbox build: offered, never guessed
export const MAX_UPLOAD = 64 * 1024 * 1024;                     // one file: a save, or a zip of a profile or backup
const MAX_UNPACKED = 96 * 1024 * 1024, MAX_ENTRIES = 4096;
export const MERGE_VERSION = 1000;                              // a slot folder's version when the player's own isn't known
export const README = 'README - Savit.txt';
const DEVICE_RE = /^(CON|PRN|AUX|NUL|COM[0-9¹²³]|LPT[0-9¹²³])$/i;

// ---------------------------------------------------------------- errors: a code (Save Garage's) and plain words
const WHY = {
  xbox_not_a_save: 'not a GTA VI save Savit knows',
  xbox_bad_header: 'the save\'s header doesn\'t add up',
  xbox_unknown_version: 'a container version Savit doesn\'t know',
  xbox_not_story: 'not a story save (only SARC0000 to SARC0015 are)',
  xbox_unknown_flags: 'not laid out the way the game writes a story save',
  xbox_bad_checksum: 'the header checksum doesn\'t match',
  xbox_truncated: 'the file ends before the save does',
  xbox_not_jsav: 'the content isn\'t a save',
  xbox_bad_jsav: 'the save inside doesn\'t read the way the game writes one',
  xbox_bad_save: 'the save doesn\'t decrypt or verify (damaged?)',
  xbox_header_blob_only: 'this is the Save Game Header: give the Save Game Data next to it',
  xbox_too_big: 'too big for a PS5 Autosave',
  xbox_verify_failed: 'what was written didn\'t read back as the same save',
  xbox_container_mismatch: 'the container doesn\'t hold this save',
  platform_too_big: 'too big',
  platform_bad_zip: 'a zip Savit won\'t open',
  platform_no_saves: 'no GTA VI story saves in it',
  platform_bad_manifest: 'a slot\'s manifest doesn\'t read',
  platform_missing_blob: 'a Save Game Data file is missing',
  platform_slot_mismatch: 'a slot\'s folder and its save don\'t match',
  platform_header_mismatch: 'the Save Game Header doesn\'t go with the Save Game Data',
  platform_not_xbox: 'not an Xbox-format save',
  platform_not_ps5: 'not a PS5 save',
  platform_jsav_name: 'a decrypted save needs its own name: SARC0000 to SARC0014, or memory.dat for the Autosave',
  platform_json_only: 'save data as text, without the JSAV around it',
  platform_no_such_save: 'no such save in the file',
  platform_bad_slot: 'not a story slot',
};
export class PlatformError extends SaveError {
  constructor(code, detail = '') { super(`${WHY[code] || code}${detail ? ` (${detail})` : ''}`); this.code = code; this.detail = detail; }
}
const fail = (code, detail) => { throw new PlatformError(code, detail); };
// a code in plain words, as a sentence
export const whyText = (code) => { const w = WHY[code] || code; return w.charAt(0).toUpperCase() + w.slice(1); };
const hex = (n) => `0x${(n >>> 0).toString(16)}`;

// ---------------------------------------------------------------- the ASAV header (xboxsave.py)
export function parseHeader(raw) {
  if (!raw || raw.length < HDR || raw.toString('latin1', 0, 4) !== 'ASAV') fail('xbox_not_a_save', 'no ASAV header');
  const h = C.parseHeader(raw);
  if (h.headerSize !== HDR) fail('xbox_bad_header', `header size ${hex(h.headerSize)}`);
  h.checksumOk = h.checksum === C.headerChecksum(raw);
  return h;
}
export const isStory = (h) => h.kind === STORY_KIND && STORY_RE.test(h.slot);
// Refuse anything but a story save laid out the way the game writes one. sizes false: only what the header says the
// save is (for a template, whose sizes are written anew).
export function checkStoryHeader(h, rawLen = null, sizes = true) {
  if (h.version !== PS5 && h.version !== XBOX) fail('xbox_unknown_version', `ASAV version ${h.version}`);
  if (!isStory(h)) fail('xbox_not_story', `kind ${h.kind}, slot ${JSON.stringify(h.slot)}`);
  if (h.flags !== STORY_FLAGS || h.mode !== STORY_MODE) fail('xbox_unknown_flags', `flags ${hex(h.flags)}, mode ${h.mode}`);
  if (!h.checksumOk) fail('xbox_bad_checksum');
  if (!sizes) return;
  if (h.end < HDR + 16 + TAG || (h.end - HDR - TAG) % 16) fail('xbox_bad_header', `end ${hex(h.end)}`);
  if (rawLen !== null && h.end > rawLen) fail('xbox_truncated', `the header says ${h.end} bytes, the file has ${rawLen}`);
  if (!(HDR < h.clear && h.clear <= h.end - TAG) || !(HDR < h.decoded && h.decoded <= HDR + MAX_JSAV)) fail('xbox_bad_header', `sizes ${hex(h.clear)} / ${hex(h.decoded)}`);
}
// the name a slot's decrypted save has elsewhere: SARCnnnn for a manual save, memory.dat for the Autosave
export const nameFor = (slot) => (slot === AUTOSAVE_SLOT ? 'memory.dat' : slot);

// A JSAV the way the game writes it: version 3, an index whose every entry points at a JSON section of its own hash,
// and the body around them valid JSON with as many blocks as the index says. Returns [code blocks, script blocks].
export function checkJsav(b) {
  if (!b || b.length < 16 || b.toString('latin1', 0, 4) !== 'JSAV') fail('xbox_not_jsav');
  const version = b.readUInt32LE(4), nCode = b.readUInt32LE(8), nScript = b.readUInt32LE(12), n = nCode + nScript;
  if (version !== 3) fail('xbox_bad_jsav', `JSAV version ${version}`);
  if (!(n > 0 && n <= 4096) || 16 + 20 * n > b.length) fail('xbox_bad_jsav', `${n} index entries`);
  for (let k = 0; k < n; k++) {
    const at = 16 + 20 * k, h = b.readUInt32LE(at), off = b.readUInt32LE(at + 12), size = b.readUInt32LE(at + 16);
    if (off < 16 + 20 * n || off + size > b.length) fail('xbox_bad_jsav', `entry ${k} points outside the file`);
    let first = null;
    try {
      const block = JSON.parse(b.toString('utf8', off, off + size)), inner = Object.values(block)[0];
      first = inner && typeof inner === 'object' && !Array.isArray(inner) ? Object.keys(inner)[0] ?? null : null;
    } catch { first = null; }
    if (first !== `$0x${h.toString(16).padStart(8, '0')}`) fail('xbox_bad_jsav', `section ${h.toString(16).padStart(8, '0')} does not hold its own block`);
  }
  const at = b.indexOf(BODY_MAGIC);
  if (at < 0) fail('xbox_bad_jsav', 'no JSON body');
  let doc;
  try { let end = b.length; while (end > at && b[end - 1] === 0) end--; doc = JSON.parse(b.toString('utf8', at, end)); } catch (e) { fail('xbox_bad_jsav', `the JSON body does not parse (${String(e.message).slice(0, 80)})`); }
  if (!doc || typeof doc !== 'object' || (doc.CodeSaveBlocks || []).length !== nCode || (doc.ScriptSaveBlocks || []).length !== nScript) fail('xbox_bad_jsav', 'the body and the index disagree');
  return [nCode, nScript];
}

// The JSAV inside a story save's container (PS5 or Xbox), with every check: the header, its checksum, the integrity
// trailer, the padding, both sizes and the JSAV itself. Returns [jsav, header].
export function decode(raw) {
  const h = parseHeader(raw);
  checkStoryHeader(h, raw.length);
  let d;
  try { d = C.decode(raw.subarray(0, h.end)); } catch (e) { fail('xbox_bad_save', e.message); }
  if (!d.intact) fail('xbox_bad_save', [!d.headerOk && 'header checksum', !d.tagOk && 'integrity trailer', !d.sizesOk && 'sizes'].filter(Boolean).join(', '));
  if (d.jsav.length !== h.decoded - HDR) fail('xbox_bad_save', 'size');
  checkJsav(d.jsav);
  return [d.jsav, h];
}
// a container from a header and the encrypted save: the end, the header checksum and the integrity trailer made again
function seal(head, ct) {
  const end = HDR + ct.length + TAG, o = Buffer.alloc(end);
  head.copy(o, 0, 0, HDR); ct.copy(o, HDR);
  o.writeUInt32LE(end, OFF.end);
  o.writeUInt32LE(C.headerChecksum(o), OFF.csum);
  C.saveTag(o.subarray(0, end - TAG)).copy(o, end - TAG);
  return o;
}
// jsav packed under head (its version set to version when given), decoded again to check
export function encode(jsav, head, version = null) {
  checkStoryHeader(parseHeader(head), null, false);
  const hd = Buffer.from(head.subarray(0, HDR));
  if (version !== null) hd.writeUInt32LE(version, 4);                       // the checksum is made again in rebuild
  const o = C.rebuild(hd, jsav), [back, bh] = decode(o);
  if (!back.equals(jsav) || (version !== null && bh.version !== version)) fail('xbox_verify_failed', 'the packed save does not read back');
  return o;
}
// The same story save for the other platform, 1 to 1: the encrypted bytes stay as the game wrote them. raw may be a
// PS5 Autosave's full 2 MiB file; the result ends where the container does. expect: the JSAV it must hold.
export function convert(raw, version, expect = null) {
  const h = parseHeader(raw);
  checkStoryHeader(h, raw.length);
  if (version !== PS5 && version !== XBOX) fail('xbox_unknown_version', `ASAV version ${version}`);
  const [before] = decode(raw);
  if (expect && !before.equals(expect)) fail('xbox_container_mismatch');
  const head = Buffer.from(raw.subarray(0, HDR)); head.writeUInt32LE(version, 4);
  const out = seal(head, raw.subarray(HDR, h.end - TAG)), [after, ah] = decode(out);
  if (!after.equals(before) || ah.version !== version) fail('xbox_verify_failed', 'the converted container does not give the same save');
  return out;
}
// a PS5 Autosave (memory.dat) is a fixed 2 MiB file: the container, then what the old file held past it, or zeros
export function toPs5AutosaveFile(asav, old = null) {
  if (asav.length > PS5_AUTOSAVE_SIZE) fail('xbox_too_big', `${asav.length} bytes, a PS5 Autosave holds ${PS5_AUTOSAVE_SIZE}`);
  const rest = old && old.length >= PS5_AUTOSAVE_SIZE ? old.subarray(asav.length, PS5_AUTOSAVE_SIZE) : Buffer.alloc(0);
  return Buffer.concat([asav, rest, Buffer.alloc(PS5_AUTOSAVE_SIZE - asav.length - rest.length)]);
}
// The 296-byte "Save Game Header" blob the Xbox build keeps next to "Save Game Data" (lib/codec.mjs companion), for an
// Xbox container that ends where its header says.
export function saveGameHeader(data) {
  const h = parseHeader(data);
  checkStoryHeader(h, data.length);
  if (h.version !== XBOX || data.length !== h.end) fail('xbox_bad_header', `a Save Game Header goes with an Xbox container that ends where its header says (version ${h.version}, ${data.length} of ${h.end} bytes)`);
  return C.companion(data);
}
// the container inside a GarlicSaves chives.dat ("SLAYER1\0", u32 version, then (u32 name length, name, u64 size,
// data) entries), or null
export function unwrapSlayer(b) {
  if (b.length < 8 || b.toString('latin1', 0, 8) !== 'SLAYER1\0') return null;
  let at = 12;
  while (at + 4 <= b.length) {
    at += 4 + b.readUInt32LE(at);
    if (at + 8 > b.length) return null;
    const size = Number(b.readBigUInt64LE(at)); at += 8;
    if (at + size > b.length) return null;
    if (b.toString('latin1', at, at + 4) === 'ASAV') return b.subarray(at, at + size);
    at += size;
  }
  return null;
}

// ---------------------------------------------------------------- VIctory's container folders and manifests
export function fnv1a64(name) {
  let h = 0xcbf29ce484222325n;
  for (const c of Buffer.from(name, 'utf8')) h = ((h ^ BigInt(c)) * 0x100000001b3n) & 0xffffffffffffffffn;
  return h;
}
// a container's name as a folder name, as XGameSave makes it: letters, digits, - and _ stay, every other byte %XX
export const fileName = (name) => [...Buffer.from(name, 'utf8')].map((b) => (b < 128 && /[A-Za-z0-9_-]/.test(String.fromCharCode(b)) ? String.fromCharCode(b) : `%${b.toString(16).toUpperCase().padStart(2, '0')}`)).join('').slice(0, 100);
export const containerFolder = (name) => `${fileName(name)}~${fnv1a64(name).toString(16).padStart(16, '0')}`;
export function manifest(name, display, blobs) {
  return Buffer.concat([name, display, ...blobs].flatMap((s) => { const b = Buffer.from(s, 'utf8'), l = Buffer.alloc(4); l.writeUInt32LE(b.length); return [l, b]; }));
}
// [name, display, blob names...], or null when it doesn't read
export function parseManifest(b) {
  const out = []; let at = 0;
  if (!b) return null;
  while (at < b.length) {
    if (at + 4 > b.length) return null;
    const n = b.readUInt32LE(at); at += 4;
    if (n > 4096 || at + n > b.length) return null;
    const s = b.subarray(at, at + n);
    const t = s.toString('utf8'); if (!Buffer.from(t, 'utf8').equals(s)) return null;   // not UTF-8
    out.push(t); at += n;
  }
  return out.length >= 2 ? out : null;
}
// the three files of a story save's version folder, from its Save Game Data (an Xbox container)
export function slotFiles(asav) {
  const h = parseHeader(asav);
  checkStoryHeader(h, asav.length);
  if (h.version !== XBOX || asav.length !== h.end) fail('platform_not_xbox', 'a slot folder holds an Xbox container that ends where its header says');
  return { 0: Buffer.from(asav), 1: saveGameHeader(asav), manifest: manifest(h.slot, h.slot, [BLOB_DATA, BLOB_HEADER]) };
}
// A story slot from the files of one version folder: [asav, header] once the manifest names it, its Save Game Header
// goes with the data and the folder is the one its name gives.
export function readVersion(files, folderName = null) {
  const names = parseManifest(files.manifest);
  if (!names) fail('platform_bad_manifest', 'the manifest does not read');
  const blobs = names.slice(2);
  if (!blobs.includes(BLOB_DATA)) fail('platform_bad_manifest', 'no Save Game Data blob');
  const data = files[String(blobs.indexOf(BLOB_DATA))];
  if (!data) fail('platform_missing_blob');
  const h = parseHeader(data);
  checkStoryHeader(h, data.length);
  if (h.slot !== names[0]) fail('platform_slot_mismatch', `the manifest names ${names[0]}, the save ${h.slot}`);
  if (folderName !== null && folderName !== containerFolder(h.slot)) fail('platform_slot_mismatch', `the folder ${folderName} is not the one of ${h.slot}`);
  if (blobs.includes(BLOB_HEADER)) {
    const sgh = files[String(blobs.indexOf(BLOB_HEADER))];
    if (h.version === XBOX && data.length === h.end && !(sgh && sgh.equals(saveGameHeader(data)))) fail('platform_header_mismatch');
  }
  return [data, h];
}

// ---------------------------------------------------------------- zips, read with care (no dependency: node:zlib)
const CP437 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';
const cp437 = (b) => [...b].map((c) => (c < 128 ? String.fromCharCode(c) : CP437[c - 128])).join('');
const crc32 = (b) => zlib.crc32(b) >>> 0;
const badPart = (p) => !p || p === '.' || p === '..' || p.endsWith(' ') || p.endsWith('.') || DEVICE_RE.test(p.split('.')[0])
  || [...p].some((c) => c.charCodeAt(0) < 32 || '\\:<>"|?*'.includes(c));
// the Info-ZIP Unicode Path field's name when its CRC is that of the entry's own name, or null
function unicodePath(extra, rawName) {
  let at = 0;
  while (at + 4 <= extra.length) {
    const tag = extra.readUInt16LE(at), size = extra.readUInt16LE(at + 2), f = extra.subarray(at + 4, at + 4 + size); at += 4 + size;
    if (tag === 0x7075 && f.length > 5 && f[0] === 1 && f.readUInt32LE(1) === crc32(rawName)) return f.subarray(5).toString('utf8');
  }
  return null;
}
// The members of a zip, checked: no name that could leave the folder or that Windows can't hold, no link, no
// encryption, stored or deflated only, at most MAX_ENTRIES, no name twice (in any case) and no file where a folder is.
// Returns {members: [[parts, info]], read(info)}; read unpacks one, the total held to MAX_UNPACKED. No zip64: a save
// never needs it.
export function zipMembers(data) {
  if (!(data.length > 0 && data.length <= MAX_UPLOAD)) fail('platform_too_big', `${data.length} bytes`);
  const bad = (why) => fail('platform_bad_zip', why);
  let e = -1;
  for (let i = data.length - 22; i >= Math.max(0, data.length - 22 - 0xffff); i--) if (data.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) bad('no end of the central directory');
  const count = data.readUInt16LE(e + 10), cdSize = data.readUInt32LE(e + 12), cdOff = data.readUInt32LE(e + 16);
  if (data.readUInt16LE(e + 4) || data.readUInt16LE(e + 6) || data.readUInt16LE(e + 8) !== count) bad('a zip in parts');
  if (count === 0xffff || cdOff === 0xffffffff || cdSize === 0xffffffff) bad('zip64');
  if (cdOff + cdSize > e) bad('the central directory runs past its end');
  if (count > MAX_ENTRIES) bad(`${count} entries`);
  const members = [], seen = new Set(), files = new Set();
  let p = cdOff;
  for (let k = 0; k < count; k++) {
    if (p + 46 > e || data.readUInt32LE(p) !== 0x02014b50) bad('a damaged central directory');
    const flags = data.readUInt16LE(p + 8), method = data.readUInt16LE(p + 10), crc = data.readUInt32LE(p + 16);
    const csize = data.readUInt32LE(p + 20), usize = data.readUInt32LE(p + 24), nlen = data.readUInt16LE(p + 28), elen = data.readUInt16LE(p + 30), clen = data.readUInt16LE(p + 32);
    const eattr = data.readUInt32LE(p + 38), local = data.readUInt32LE(p + 42);
    const rawName = data.subarray(p + 46, p + 46 + nlen), extra = data.subarray(p + 46 + nlen, p + 46 + nlen + elen);
    p += 46 + nlen + elen + clen;
    if (p > e) bad('a damaged central directory');
    if (csize === 0xffffffff || usize === 0xffffffff || local === 0xffffffff) bad('zip64');
    const orig = flags & 0x800 ? rawName.toString('utf8') : cp437(rawName);
    const uni = unicodePath(extra, rawName), name = uni ?? orig;
    const parts = name.replace(/\/+$/, '').split('/');
    if (orig.includes('\0') || orig.includes('\\') || (uni !== null && /[\\\0]/.test(uni)) || name.startsWith('/') || parts.some(badPart)
      || ((eattr >>> 16) & 0o170000) === 0o120000 || flags & 1 || (method !== 0 && method !== 8)) {
      // Windows PowerShell 5's Compress-Archive writes a backslash between folders, which a zip mustn't: say how to zip it
      if (orig.includes('\\') && !orig.includes('\0')) bad('its folders are joined with a backslash, as Windows PowerShell 5\'s Compress-Archive writes them: zip the folder with File Explorer (Send to, Compressed folder), 7-Zip or PowerShell 7 instead');
      bad(`an entry Savit does not open: ${JSON.stringify(name.slice(0, 120))}`);
    }
    const key = parts.join('/').toLowerCase(), dir = name.endsWith('/');
    if (seen.has(key)) bad(`an entry twice: ${JSON.stringify(name.slice(0, 120))}`);
    seen.add(key);
    if (!dir) files.add(key);
    members.push([parts, { name, dir, crc, csize, usize, method, local }]);
  }
  for (const [parts, info] of members) for (let i = 1; i < parts.length; i++) if (files.has(parts.slice(0, i).join('/').toLowerCase())) bad(`a file where a folder is: ${JSON.stringify(info.name.slice(0, 120))}`);
  let total = 0;
  const read = (info) => {
    if (info.dir) return Buffer.alloc(0);
    total += info.usize;
    if (total > MAX_UNPACKED || info.usize > MAX_FILE + PS5_AUTOSAVE_SIZE) fail('platform_too_big', `the zip unpacks to more than ${MAX_UNPACKED} bytes`);
    const l = info.local;
    if (l + 30 > data.length || data.readUInt32LE(l) !== 0x04034b50) bad('a damaged entry');
    const start = l + 30 + data.readUInt16LE(l + 26) + data.readUInt16LE(l + 28);
    if (start + info.csize > data.length) bad('an entry runs past the end');
    const comp = data.subarray(start, start + info.csize);
    let out;
    try { out = info.method === 0 ? Buffer.from(comp) : zlib.inflateRawSync(comp, { maxOutputLength: Math.max(1, info.usize) }); } catch (err) { bad(String(err.message).slice(0, 120)); }
    if (out.length !== info.usize || crc32(out) !== info.crc) bad(`an entry does not check out: ${JSON.stringify(info.name.slice(0, 120))}`);
    return out;
  };
  return { members, read };
}
const dirsFor = (paths) => {
  const out = new Set();
  for (const p of paths) { const parts = p.replace(/\/+$/, '').split('/'); for (let i = 1; i < parts.length + (p.endsWith('/') ? 1 : 0); i++) out.add(parts.slice(0, i).join('/') + '/'); }
  return out;
};
const cmpParts = (a, b) => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; return a.length - b.length; };
// A zip of entries (a Map of path -> Buffer; a path ending in '/' is a folder), every folder listed, deflated, dated now.
export function writeZip(entries, readme = null) {
  const m = entries instanceof Map ? entries : new Map(Object.entries(entries));
  const names = [...new Set([...dirsFor([...m.keys()]), ...m.keys()])]
    .sort((a, b) => cmpParts(a.replace(/\/+$/, '').split('/'), b.replace(/\/+$/, '').split('/')) || (a.endsWith('/') ? 0 : 1) - (b.endsWith('/') ? 0 : 1));
  const all = names.map((n) => [n, n.endsWith('/') ? null : m.get(n)]);
  if (readme) all.push([README, Buffer.from(readme.replace(/\r?\n/g, '\r\n'), 'utf8')]);
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const locals = [], central = []; let off = 0;
  for (const [n, body] of all) {
    const nb = Buffer.from(n, 'utf8'), utf = /[^\x20-\x7e]/.test(n) ? 0x800 : 0, isDir = body === null;
    const raw = isDir ? Buffer.alloc(0) : body, comp = isDir ? raw : zlib.deflateRawSync(raw, { level: 6 }), method = isDir ? 0 : 8, crc = crc32(raw);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(utf, 6); lh.writeUInt16LE(method, 8); lh.writeUInt16LE(time, 10); lh.writeUInt16LE(date, 12);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nb.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE((3 << 8) | 20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(utf, 8); ch.writeUInt16LE(method, 10); ch.writeUInt16LE(time, 12); ch.writeUInt16LE(date, 14);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nb.length, 28);
    ch.writeUInt32LE(isDir ? ((0o40755 << 16) | 0x10) >>> 0 : (0o100644 << 16) >>> 0, 38); ch.writeUInt32LE(off, 42);
    locals.push(lh, nb, comp); central.push(ch, nb);
    off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(all.length, 8); end.writeUInt16LE(all.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}

// ---------------------------------------------------------------- VIctory and Whiplash profiles and backups
const unescape = (s) => s.replace(/%([0-9A-F]{2})/g, (_, x) => String.fromCharCode(parseInt(x, 16)));
function isContainerPart(p) {
  const m = CONTAINER_RE.exec(p);
  return !!m && m[2] === fnv1a64(Buffer.from(unescape(m[1]), 'latin1').toString('utf8')).toString(16).padStart(16, '0');
}
const containerName = (folderPart) => Buffer.from(unescape(folderPart), 'latin1').toString('utf8');
// Where a member of a VIctory or Whiplash zip goes in the title folder: [wrapper parts, path from saves/ or storage/],
// or null when it isn't part of a save (a readme, crash logs). As VIctory's import takes them: saves/ or storage/ (in
// any case) with folders around them, or a zip that starts at the player's, the title's or a container's folder.
function profilePlace(parts) {
  const low = parts.map((p) => p.toLowerCase());
  for (let i = 0; i < Math.min(4, low.length); i++) if (PARTS.includes(low[i])) return [parts.slice(0, i), [low[i], ...parts.slice(i + 1)]];
  for (let i = 0; i < Math.min(4, parts.length); i++) {
    const p = parts[i];
    if (p.toUpperCase() === USER) return [parts.slice(0, i), ['saves', USER, ...parts.slice(i + 1)]];
    if (p.toLowerCase() === SCID) return [parts.slice(0, i), ['saves', USER, SCID, ...parts.slice(i + 1)]];
    if (isContainerPart(p)) return [parts.slice(0, i), ['saves', USER, SCID, ...parts.slice(i)]];
  }
  return null;
}
// A VIctory profile zip (F1 > EXPORT SAVE, a "backup before import" zip) or a title-folder backup: {entries: Map of
// path ('saves/...', 'storage/...'; folders end with '/') -> Buffer, wrapper: the folders around them, skipped}.
export function readProfile(z) {
  const entries = new Map(), placed = [], seen = new Set(), files = new Set();
  let wrapper = null, skipped = 0;
  for (const [parts, info] of z.members) {
    const pl = profilePlace(parts);
    if (!pl) { skipped++; continue; }
    const [wrap, path] = pl, w = wrap.length ? wrap.join('/') + '/' : '';
    if (wrapper === null) wrapper = w;
    else if (w.toLowerCase() !== wrapper.toLowerCase()) fail('platform_bad_zip', 'saves in two places in one zip');
    const key = path.join('/');
    if (PARTS.includes(key) && !info.dir) fail('platform_bad_zip', `a file named ${key}`);
    const folded = key.toLowerCase();
    if (seen.has(folded)) fail('platform_bad_zip', `two entries for one path: ${JSON.stringify(key.slice(0, 120))}`);
    seen.add(folded);
    if (!info.dir) files.add(folded);
    placed.push([path, key + (info.dir ? '/' : ''), info]);
  }
  for (const [path, key, info] of placed) {
    for (let i = 1; i < path.length; i++) if (files.has(path.slice(0, i).join('/').toLowerCase())) fail('platform_bad_zip', `a file where a folder is: ${JSON.stringify(key.slice(0, 120))}`);
    entries.set(key, z.read(info));
  }
  if (![...entries.keys()].some((k) => k.startsWith(SAVES))) fail('platform_no_saves', 'no saves/ folder of GTA VI in the zip');
  return { entries, wrapper: wrapper || '', skipped };
}
// Map of container folder -> {name, versions: Map of N -> {file: Buffer}, highest}, under SAVES
export function profileContainers(entries) {
  const out = new Map();
  for (const [path, data] of entries) {
    if (!path.startsWith(SAVES) || path.endsWith('/')) continue;
    const rest = path.slice(SAVES.length).split('/');
    if (rest.length !== 3) continue;
    const [folder, ver, fname] = rest, m = CONTAINER_RE.exec(folder), v = VERSION_RE.exec(ver);
    if (!m || !v) continue;
    if (!out.has(folder)) out.set(folder, { name: containerName(m[1]), versions: new Map(), highest: 0 });
    const c = out.get(folder), n = Number(v[1]);
    if (!c.versions.has(n)) c.versions.set(n, {});
    c.versions.get(n)[fname] = data;
    c.highest = Math.max(c.highest, n);
  }
  return out;
}
// [N, files] of a container's newest version whose manifest reads, as XGameSave takes it, or [null, null]
export function currentVersion(c) {
  for (const n of [...c.versions.keys()].sort((a, b) => b - a)) { const f = c.versions.get(n); if (parseManifest(f.manifest)) return [n, f]; }
  return [null, null];
}
// the story saves of a profile: [{slot, folder, version, highest, header, asav, why}], by folder
export function profileSaves(profile) {
  const saves = [];
  for (const [folder, c] of [...profileContainers(profile.entries)].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    if (!STORY_RE.test(c.name || '') || folder !== containerFolder(c.name)) continue;
    const [n, files] = currentVersion(c);
    const item = { slot: c.name, folder, version: n, highest: c.highest, header: null, asav: null, why: null };
    if (n === null) item.why = 'platform_bad_manifest';
    else try { [item.asav, item.header] = readVersion(files, folder); } catch (e) { if (!(e instanceof PlatformError)) throw e; item.why = e.code; }
    saves.push(item);
  }
  return saves;
}
export function profileSummary(profile) {
  const names = [...profileContainers(profile.entries).values()].map((c) => c.name);
  return { player: names.includes('Player'), settings: names.some((n) => (n || '').startsWith(SETTINGS)), storage: [...profile.entries.keys()].some((k) => k.startsWith('storage/')),
    containers: names.length, wrapper: profile.wrapper, skipped: profile.skipped };
}

// ---------------------------------------------------------------- what a file is
const SLOT_NAME_RE = /^(SARC[0-9]{4}|memory\.dat)(?:\.[A-Za-z0-9]{1,8})?$/;
const jsavName = (name) => { const m = SLOT_NAME_RE.exec(String(name || '').replace(/\\/g, '/').split('/').pop()); return m ? m[1] : null; };
// a platform a name or path speaks of, if any
function hint(text) {
  const t = String(text || '').toLowerCase();
  for (const [w, p] of [['whiplash', 'whiplash'], ['victory', 'victory'], ['xbox', 'xbox'], ['save game data', 'xbox'], ['ppsa', 'ps5'], ['sdimg_', 'ps5'], ['ps5', 'ps5']]) if (t.includes(w)) return p;
  return null;
}
function saveOfHeader(h, rawLen) {
  let supported = true, why = null;
  try { checkStoryHeader(h, rawLen); } catch (e) { if (!(e instanceof PlatformError)) throw e; supported = false; why = e.code; }
  return { slot: h.slot, name: isStory(h) ? nameFor(h.slot) : null, title: h.title, time: h.time, percent: Number.isFinite(h.percent) ? Math.round(h.percent * 1e4) / 1e4 : null,
    autosave: h.slot === AUTOSAVE_SLOT, version: h.version, encrypted: !!(h.flags & 0x80), supported, why };
}
const platformOfVersion = (version, guess) => (version === PS5 ? 'ps5' : XBOX_FORMAT.includes(guess) ? guess : 'xbox');
// the platforms a player may say an Xbox-format save is from: the detected one first, the other named ones, then PCPORT
const xboxPicks = (d) => [d, ...XBOX_FORMAT.filter((p) => p !== d), PCPORT];

// What a file is, without decrypting it: {kind, platform, platforms, saves: [...], supported, why, size, ...}. kind:
// jsav (a decrypted PS5 save), asav (a container: PS5 or Xbox format), slayer (a GarlicSaves chives.dat), xbox-zip
// (Save Game Data blobs, or a cloud-save downloader's wgs/ folder), profile (a VIctory profile zip), backup (a title-
// folder backup), ps5-zip (a PS5 save folder zipped), files (a zip of save files), or unknown. Each save: {id, slot,
// name, title, time, percent, autosave, version, encrypted, supported, why}. Never throws for a file it doesn't know.
export function inspect(name, data) {
  const out = { kind: 'unknown', platform: null, platforms: [], saves: [], supported: false, why: null, experimental: true, tested: false, size: data.length };
  try {
    if (data.length > MAX_UPLOAD) fail('platform_too_big', `${data.length} bytes`);
    const magic = data.toString('latin1', 0, 4);
    Object.assign(out, magic === 'PK\x03\x04' || magic === 'PK\x05\x06' ? inspectZip(name, data) : inspectFile(name, data));
  } catch (e) {
    if (!(e instanceof PlatformError)) throw e;
    out.supported = false; out.why = e.code; out.detail = e.message;
    out.whyText = e.message.charAt(0).toUpperCase() + e.message.slice(1);
    return out;
  }
  out.saves.forEach((s, i) => { s.id = i; if (s.why) s.whyText = whyText(s.why); });
  const usable = out.saves.filter((s) => s.supported);
  out.supported = usable.length > 0;
  if (!out.saves.length && !out.why) out.why = 'platform_no_saves';
  else if (out.saves.length && !usable.length && !out.why) out.why = out.saves[0].why || 'platform_no_saves';
  if (out.why) out.whyText = whyText(out.why);
  return out;
}
function inspectFile(name, data) {
  let guess = hint(name);
  const base = String(name || '').replace(/\\/g, '/').split('/').pop(), magic = data.toString('latin1', 0, 4);
  if (magic === 'JSAV') {
    const n = jsavName(name);
    return { kind: 'jsav', platform: 'ps5', platforms: ['ps5'], saves: [{ slot: n === 'memory.dat' ? AUTOSAVE_SLOT : n, name: n, title: null, time: null, percent: null,
      autosave: n === 'memory.dat', version: null, encrypted: false, supported: n !== null, why: n ? null : 'platform_jsav_name' }] };
  }
  if (magic === 'ASAV') {
    const h = parseHeader(data);
    if (base === BLOB_DATA) guess = 'xbox';
    else if (base === '0' && !XBOX_FORMAT.includes(guess)) guess = 'victory';          // a VIctory or Whiplash slot's data file
    const platform = platformOfVersion(h.version, guess);
    return { kind: 'asav', platform, platforms: platform === 'ps5' ? ['ps5'] : xboxPicks(platform), saves: [saveOfHeader(h, data.length)] };
  }
  if (data.length >= 8 && data.toString('latin1', 0, 8) === 'SLAYER1\0') {
    const inner = unwrapSlayer(data);
    if (!inner) fail('xbox_not_a_save', 'a chives.dat without a save in it');
    return { kind: 'slayer', platform: 'ps5', platforms: ['ps5'], saves: [saveOfHeader(parseHeader(inner), inner.length)] };
  }
  if (data.length === SGH_SIZE && data.readUInt32LE(0) === SGH_VERSION) fail('xbox_header_blob_only');
  if (data[0] === 0x7b || (data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf)) fail('platform_json_only');
  fail('xbox_not_a_save', 'not a GTA VI save Savit knows');
}
function inspectZip(name, data) {
  const z = zipMembers(data), names = z.members.map(([p]) => p);
  const h = hint(name) || names.map((p) => hint(p.join('/'))).find(Boolean) || null;
  if (z.members.some(([p, i]) => !i.dir && (p[p.length - 1] === BLOB_DATA || p[p.length - 1].toLowerCase() === 'containers.index'))) {
    const got = inspectXboxZip(z);
    if (got.saves.length) return got;
  }
  if (z.members.some(([p, i]) => !i.dir && profilePlace(p)) && z.members.some(([p]) => p.some(isContainerPart))) {
    const profile = readProfile(z), backup = profile.wrapper.toLowerCase().includes(TITLE_ID.toLowerCase());
    const platform = h === 'victory' || h === 'whiplash' ? h : backup ? 'whiplash' : 'victory';
    const saves = profileSaves(profile).map((s) => {
      let item;
      if (s.header) { item = saveOfHeader(s.header, s.asav.length); if (s.header.version !== XBOX) Object.assign(item, { supported: false, why: 'platform_not_xbox' }); }
      else item = { slot: s.slot, name: nameFor(s.slot), title: null, time: null, percent: null, autosave: s.slot === AUTOSAVE_SLOT, version: null, encrypted: true, supported: false, why: s.why };
      item.folder = s.folder;
      return item;
    });
    return { kind: backup ? 'backup' : 'profile', platform, platforms: xboxPicks(platform), saves, profile: profileSummary(profile) };
  }
  if (names.some((p) => p.some((x) => x.startsWith('sdimg_')))) return inspectPs5Zip(z);
  return inspectFilesZip(z, h);
}
const u16str = (b, at) => {
  const n = b.readUInt32LE(at);
  if (n > 4096 || at + 4 + 2 * n > b.length) throw new RangeError('a string runs past the end');
  return [b.toString('utf16le', at + 4, at + 4 + 2 * n), at + 4 + 2 * n];
};
// a GUID's 16 bytes, as Windows stores them (the first three fields little-endian), as 32 upper-case hex digits
const guidHex = (b) => Buffer.from([b[3], b[2], b[1], b[0], b[5], b[4], b[7], b[6], ...b.subarray(8, 16)]).toString('hex').toUpperCase();
// The containers of a Windows Gaming Services containers.index (as Xbox cloud save downloaders write the wgs/ folder):
// [[name, number, folder]], folder being the container's GUID as 32 upper-case hex digits.
export function parseWgsIndex(b) {
  const count = b.readUInt32LE(4);
  if (count > MAX_ENTRIES) throw new RangeError(`${count} containers`);
  let at; [, at] = u16str(b, 8); [, at] = u16str(b, at); at += 12; [, at] = u16str(b, at); at += 8;
  const out = [];
  for (let k = 0; k < count; k++) {
    let nm; [nm, at] = u16str(b, at); [, at] = u16str(b, at); [, at] = u16str(b, at);
    if (at + 21 > b.length) throw new RangeError('the index ends early');
    const number = b[at], guid = guidHex(b.subarray(at + 5, at + 21));
    at += 21 + 24;
    if (at > b.length) throw new RangeError('the index ends early');
    out.push([nm, number, guid]);
  }
  return out;
}
// the blobs of a container.N: [[name, [file names]]], each blob's file named by one of its two GUIDs
export function parseWgsContainer(b) {
  const count = b.readUInt32LE(4);
  if (count > 256 || 8 + count * 160 > b.length) throw new RangeError(`${count} blobs`);
  const out = [];
  for (let k = 0; k < count; k++) {
    const at = 8 + 160 * k, nm = b.toString('utf16le', at, at + 128).split('\0')[0];
    const g1 = guidHex(b.subarray(at + 128, at + 144)), g2 = guidHex(b.subarray(at + 144, at + 160));
    out.push([nm, g2 !== g1 ? [g1, g2] : [g1]]);
  }
  return out;
}
// Xbox saves as a player has them: a SARCnnnn folder with Save Game Data (and Save Game Header), or the wgs/ folder of
// a cloud-save downloader (containers.index, container.N and blobs named by GUID). One save per slot and content.
function inspectXboxZip(z) {
  const saves = [], seen = new Set();
  const add = (path, raw) => {
    let item;
    try { item = saveOfHeader(parseHeader(raw), raw.length); } catch (e) { if (!(e instanceof PlatformError)) throw e; item = { slot: null, name: null, title: null, supported: false, why: e.code }; }
    const key = `${item.slot}|${crypto.createHash('sha256').update(raw).digest('hex')}`;
    if (seen.has(key)) return;
    seen.add(key); item.path = path; saves.push(item);
  };
  for (const [parts, info] of z.members) if (!info.dir && parts[parts.length - 1] === BLOB_DATA) add(parts.join('/'), z.read(info));
  if (!saves.length) {
    const files = new Map(z.members.filter(([, i]) => !i.dir).map(([p, i]) => [p.join('/').toLowerCase(), [p, i]]));
    for (const [parts, info] of z.members) {
      if (info.dir || parts[parts.length - 1].toLowerCase() !== 'containers.index') continue;
      const base = parts.slice(0, -1);
      let containers; try { containers = parseWgsIndex(z.read(info)); } catch (e) { if (e instanceof PlatformError) throw e; continue; }
      for (const [nm, number, folder] of containers) {
        const cname = nm.toLowerCase().endsWith(',savedgame') ? nm.slice(0, -',savedgame'.length) : nm;
        if (!STORY_RE.test(cname)) continue;
        const cfile = files.get([...base, folder, `container.${number}`].join('/').toLowerCase());
        if (!cfile) continue;
        let blobs; try { blobs = parseWgsContainer(z.read(cfile[1])); } catch (e) { if (e instanceof PlatformError) throw e; continue; }
        for (const [bname, guids] of blobs) {
          if (bname !== BLOB_DATA) continue;
          const got = guids.map((g) => files.get([...base, folder, g].join('/').toLowerCase())).find(Boolean);
          if (got) add(got[0].join('/'), z.read(got[1]));
        }
      }
    }
  }
  return { kind: 'xbox-zip', platform: 'xbox', platforms: xboxPicks('xbox'), saves };
}
// A PS5 save folder in a zip: Map of name -> {name, backup, dir, file, chives, sfo} for sdimg_SAVEDATASARCnnnn/SARCnnnn and
// sdimg_sce_sdmemory/memory.dat (the PS5's sdimg_sce_bu_ copies only when a slot has no main copy).
function ps5Slots(z) {
  const found = new Map();
  for (const [parts, info] of z.members) {
    if (info.dir || parts.length < 2) continue;
    const folder = [...parts.slice(0, -1)].reverse().find((p) => p.startsWith('sdimg_'));
    if (!folder) continue;
    const fname = parts[parts.length - 1], backup = folder.startsWith('sdimg_sce_bu');
    let key = null;
    if (fname === 'memory.dat' || (STORY_RE.test(fname) && folder.endsWith(fname))) key = fname;
    if (!key) continue;
    const k = `${key}|${backup ? 1 : 0}`;
    if (!found.has(k)) found.set(k, { name: key, backup, dir: parts.slice(0, -1).join('/') });
    found.get(k).file = info;
  }
  for (const [parts, info] of z.members) {
    const last = parts[parts.length - 1];
    if (info.dir || (last !== 'chives.dat' && last !== 'param.sfo')) continue;
    const d = (last === 'param.sfo' && parts.length > 2 && parts[parts.length - 2] === 'sce_sys' ? parts.slice(0, -2) : parts.slice(0, -1)).join('/');
    for (const s of found.values()) if (s.dir === d) s[last === 'chives.dat' ? 'chives' : 'sfo'] = info;
  }
  const out = new Map();
  for (const k of [...found.keys()].sort()) { const s = found.get(k); if (!out.has(s.name) || (out.get(s.name).backup && !s.backup)) out.set(s.name, s); }
  return out;
}
// SUBTITLE of a param.sfo (the mission title the PS5 load menu shows), or null; no other field is read
function sfoSubtitle(b) {
  try {
    if (b.toString('latin1', 0, 4) !== '\0PSF') return null;
    const keys = b.readUInt32LE(8), values = b.readUInt32LE(12), count = b.readUInt32LE(16);
    for (let i = 0; i < Math.min(count, 64); i++) {
      const at = 20 + 16 * i, ko = b.readUInt16LE(at), length = b.readUInt32LE(at + 4), vo = b.readUInt32LE(at + 12);
      const end = b.indexOf(0, keys + ko);
      if (end < 0) return null;
      if (b.toString('latin1', keys + ko, end) === 'SUBTITLE') { const v = b.subarray(values + vo, values + vo + length); const z0 = v.indexOf(0); return v.subarray(0, z0 < 0 ? v.length : z0).toString('utf8'); }
    }
  } catch { return null; }
  return null;
}
function inspectPs5Zip(z) {
  const saves = [];
  for (const [key, s] of ps5Slots(z)) {
    const raw = z.read(s.file);
    const item = { slot: key === 'memory.dat' ? AUTOSAVE_SLOT : key, name: key, title: null, time: null, percent: null, autosave: key === 'memory.dat',
      version: null, encrypted: false, supported: true, why: null, path: s.file.name };
    if (s.sfo) item.title = sfoSubtitle(z.read(s.sfo));
    const magic = raw.toString('latin1', 0, 4);
    if (magic === 'ASAV') {
      const h = parseHeader(raw), d = saveOfHeader(h, raw.length);
      for (const k of ['time', 'percent', 'version', 'encrypted', 'supported', 'why']) item[k] = d[k];
      item.title = item.title || h.title;
      if (h.version !== PS5) Object.assign(item, { supported: false, why: 'platform_not_ps5' });
    } else if (magic !== 'JSAV') Object.assign(item, { supported: false, why: 'xbox_not_a_save' });
    saves.push(item);
  }
  return { kind: 'ps5-zip', platform: 'ps5', platforms: ['ps5'], saves };
}
function inspectFilesZip(z, h) {
  const saves = [];
  for (const [parts, info] of z.members) {
    if (info.dir || info.usize < 16 || info.usize > MAX_FILE + PS5_AUTOSAVE_SIZE) continue;
    const raw = z.read(info), magic = raw.toString('latin1', 0, 4);
    if (!['ASAV', 'JSAV', 'SLAY'].includes(magic)) continue;
    let got; try { got = inspectFile(parts.join('/'), raw); } catch (e) { if (!(e instanceof PlatformError)) throw e; continue; }
    for (const s of got.saves) { s.path = parts.join('/'); s.kindInZip = got.kind; saves.push(s); }
  }
  let platform = null;
  if (saves.length) platform = saves.every((s) => s.version === null || s.version === PS5) ? 'ps5' : XBOX_FORMAT.includes(h) ? h : 'xbox';
  return { kind: 'files', platform, platforms: platform === 'ps5' ? ['ps5'] : xboxPicks(platform), saves };
}

// One save of a file, ready for the editor: {jsav, name (memory.dat or SARCnnnn), slot, title, container (the ASAV it
// came in, or null), platform, platforms, kind, profile (for a profile or backup: to write back into)}.
export function extract(name, data, saveId) {
  const info = inspect(name, data), saves = info.saves;
  if (!Number.isInteger(saveId) || saveId < 0 || saveId >= saves.length) fail('platform_no_such_save', `save ${saveId}`);
  const s = saves[saveId];
  if (!s.supported) fail(s.why || 'xbox_not_a_save', 'that save can\'t be opened');
  const kind = info.kind, out = { platform: info.platform, platforms: info.platforms, kind, slot: s.slot, name: s.name, title: s.title ?? null, container: null, profile: null };
  let raw;
  if (kind === 'jsav') raw = data;
  else if (kind === 'asav' || kind === 'slayer') raw = kind === 'slayer' ? unwrapSlayer(data) : data;
  else {
    const z = zipMembers(data);
    if (kind === 'profile' || kind === 'backup') {
      const profile = readProfile(z), found = profileSaves(profile).find((p) => p.folder === s.folder);
      if (!found || !found.asav) fail('platform_no_such_save', 'the save is not in the zip any more');
      raw = found.asav; out.profile = profile;
    } else if (kind === 'ps5-zip') {
      const slot = ps5Slots(z).get(s.name);
      raw = z.read(slot.file);
      if (raw.toString('latin1', 0, 4) === 'JSAV' && slot.chives) out.container = unwrapSlayer(z.read(slot.chives));
    } else {
      const byPath = new Map(z.members.map(([p, i]) => [p.join('/'), i]));
      raw = z.read(byPath.get(s.path));
      if (raw.length >= 8 && raw.toString('latin1', 0, 8) === 'SLAYER1\0') raw = unwrapSlayer(raw);
    }
  }
  if (raw.toString('latin1', 0, 4) === 'JSAV') {
    checkJsav(raw);
    out.jsav = Buffer.from(raw);
    return out;
  }
  const [jsav, h] = decode(raw);
  out.jsav = jsav;
  out.container = Buffer.from(raw.subarray(0, h.end));
  out.title = out.title || h.title;
  return out;
}

// ---------------------------------------------------------------- writing a save for a platform
// a copy of a header for another story slot: its name, number and Autosave mark, and the checksum; the rest stays
export function retarget(head, slot) {
  if (!STORY_RE.test(slot || '')) fail('platform_bad_slot', JSON.stringify(slot));
  const h = Buffer.from(head.subarray(0, HDR));
  h.fill(0, OFF.slot, OFF.autosave); h.write(slot, OFF.slot, 'latin1');
  h.writeUInt32LE(slot === AUTOSAVE_SLOT ? 0x10000 : 0, OFF.autosave);
  h.writeUInt32LE(Number(slot.slice(4)), OFF.index);
  h.writeUInt32LE(C.headerChecksum(h), OFF.csum);
  return h;
}
// A story save's header made from nothing (a decrypted save that came without its container): the slot, the title,
// when and the percentage. The list value (the mission the load menu shows) can't be worked out from the save.
export function makeHeader(slot, title, { when = null, percent = 0, list = 0, version = XBOX } = {}) {
  const h = Buffer.alloc(HDR);
  h.write('ASAV', 0, 'latin1');
  [version, STORY_KIND, STORY_MODE, STORY_FLAGS, HDR, 0, 0].forEach((v, i) => h.writeUInt32LE(v >>> 0, 4 + 4 * i));
  h.writeBigUInt64LE(BigInt(Math.floor(when ?? Date.now() / 1000)), OFF.time);
  Buffer.from(title || slot, 'utf16le').subarray(0, 254).copy(h, OFF.title);
  h.writeUInt32LE(list >>> 0, OFF.list);
  h.writeFloatLE(Number(percent) || 0, OFF.percent);
  return retarget(h, slot);
}
// The container of jsav for slot, version 1 (PS5) or 2 (Xbox format), with the best header there is: the container
// it came in (converted 1 to 1 when the save is unchanged and the slot the same: the game's own encrypted bytes kept),
// else template (the destination's own save in that slot) moved to slot, else a header made from nothing.
export function makeAsav(jsav, slot, { version = XBOX, container = null, original = null, template = null, title = null, percent = null } = {}) {
  let head;
  if (container) {
    const h = parseHeader(container);
    checkStoryHeader(h, container.length);
    if (h.slot === slot && original && jsav.equals(original)) {
      if (h.version === version) return Buffer.from(container.subarray(0, h.end));
      const hd = Buffer.from(container.subarray(0, HDR)); hd.writeUInt32LE(version, 4);
      return seal(hd, container.subarray(HDR, h.end - TAG));
    }
    head = h.slot === slot ? container.subarray(0, HDR) : retarget(container, slot);
  } else if (template) head = retarget(template, slot);
  else head = makeHeader(slot, title, { percent, version });
  return encode(jsav, head, version);
}
// An Xbox-format save dated now (never earlier than its own time + 1), so it is the newest save the game lists:
// Continue loads the newest. Only the time, the checksum and the trailer change.
export function newest(asav, jsav, now = null) {
  const h = parseHeader(asav);
  checkStoryHeader(h, asav.length);
  if (h.version !== XBOX || asav.length !== h.end) fail('platform_not_xbox', `version ${h.version}`);
  const when = Math.max(Math.floor(now ?? Date.now() / 1000), h.time + 1);
  const head = Buffer.from(asav.subarray(0, HDR)); head.writeBigUInt64LE(BigInt(when), OFF.time);
  const out = seal(head, asav.subarray(HDR, h.end - TAG)), [back, bh] = decode(out);
  if (!back.equals(jsav) || bh.version !== XBOX || bh.slot !== h.slot || bh.time !== when || bh.title !== h.title) fail('xbox_verify_failed', 'the dated container does not give the save back');
  return out;
}
// The save file as a PS5 keeps it inside a save image, for a tool that mounts the image on a jailbroken PS5 and
// replaces the file in it (Garlic Manager): the encrypted container, dated now, the Autosave filled up to its fixed
// 2 MiB memory.dat. asav is a PS5 container (makeAsav with version PS5). Returns [bytes, summary].
export function ps5Container(asav, jsav, now = null) {
  const h = parseHeader(asav);
  checkStoryHeader(h, asav.length);
  if (h.version !== PS5) fail('platform_not_ps5', `version ${h.version}`);
  const when = Math.max(Math.floor(now ?? Date.now() / 1000), h.time + 1);
  const head = Buffer.from(asav.subarray(0, HDR)); head.writeBigUInt64LE(BigInt(when), OFF.time);
  let out = seal(head, asav.subarray(HDR, h.end - TAG));
  if (h.slot === AUTOSAVE_SLOT) out = toPs5AutosaveFile(out);
  const [back, bh] = decode(out);
  if (!back.equals(jsav) || bh.version !== PS5 || bh.slot !== h.slot || bh.time !== when) fail('xbox_verify_failed', 'the PS5 container does not give the save back');
  return [out, { how: 'container', time: when }];
}
// entries with the story slot's newest version holding asav, or a new container for the slot when the profile has
// none: [entries, 'replaced' | 'added', version]
function replaceSlot(entries, asav, slot) {
  const out = new Map(entries), folder = containerFolder(slot), c = profileContainers(entries).get(folder), files = slotFiles(asav);
  const [n, current] = c ? currentVersion(c) : [null, null];
  if (n === null) { for (const [k, v] of Object.entries(files)) out.set(`${SAVES}${folder}/v1/${k}`, v); return [out, 'added', 1]; }
  const names = parseManifest(current.manifest), base = `${SAVES}${folder}/v${n}/`;
  if (!names.slice(2).includes(BLOB_HEADER)) fail('platform_bad_manifest', 'the slot has no Save Game Header blob');
  names.slice(2).forEach((blob, i) => { if (blob === BLOB_DATA) out.set(base + i, files[0]); else if (blob === BLOB_HEADER) out.set(base + i, files[1]); });
  return [out, 'replaced', n];
}
// Read a written zip back like any file: the slot must give jsav back, and (expect: the entries it was made from)
// every other entry must be there unchanged.
function checkWritten(zbytes, slot, jsav, expect = null) {
  const profile = readProfile(zipMembers(zbytes)), found = profileSaves(profile).filter((s) => s.slot === slot);
  if (found.length !== 1 || !found[0].asav) fail('xbox_verify_failed', 'the zip does not hold the slot');
  if (!decode(found[0].asav)[0].equals(jsav)) fail('xbox_verify_failed', 'the slot in the zip does not give the save back');
  if (expect) {
    const got = new Map([...profile.entries].filter(([k]) => !k.endsWith('/'))), want = new Map([...expect].filter(([k]) => !k.endsWith('/')));
    const allowed = (k) => got.has(k) && k.startsWith(`${SAVES}${containerFolder(slot)}/`);   // the slot's own files, as written
    for (const [k, v] of want) if (!(got.get(k) && got.get(k).equals(v)) && !allowed(k)) fail('xbox_verify_failed', 'the zip changed what it should keep');
    for (const k of got.keys()) if (!want.has(k) && !allowed(k)) fail('xbox_verify_failed', 'the zip added what it should not');
  }
  return profile;
}
const settingsPath = (p) => p.split('/').some((x) => x.startsWith(SETTINGS));
// VIctory's F1 > IMPORT SAVE zip with this save in slot. With the player's profile (their F1 > EXPORT SAVE zip or a
// backup), every other container of saves/ is kept and only the slot changes; the settings containers and storage/
// are left out, as VIctory's own export does. Without one the zip holds this one save, and the import replaces all
// of the player's saves with it. Returns [zip, summary].
export function victoryImport(asav, slot, jsav, profile = null, readme = null) {
  const kept = new Map(profile ? [...profile.entries].filter(([k]) => k.startsWith('saves/') && !settingsPath(k)) : []);
  const [entries, how, version] = replaceSlot(kept, asav, slot), z = writeZip(entries, readme);
  checkWritten(z, slot, jsav, profile ? kept : null);
  const others = profile ? [...new Set(profileSaves({ entries: kept, wrapper: '', skipped: 0 }).map((s) => s.slot))].filter((s) => s !== slot).sort() : [];
  return [z, { how, version, others, player: [...entries.keys()].some((k) => k.startsWith(`${SAVES}${containerFolder('Player')}/`)), withProfile: !!profile }];
}
// A Whiplash save (or any PC port's) written back into its backup: the title folder with only the slot changed,
// everything else kept, to put in place of the old folder with the game closed. Returns [zip, summary].
export function whiplashBackup(asav, slot, jsav, profile, readme = null) {
  const kept = new Map(profile.entries), wrapper = profile.wrapper.toLowerCase().includes(TITLE_ID.toLowerCase()) ? profile.wrapper : `${TITLE_ID}/`;
  const [entries, how, version] = replaceSlot(kept, asav, slot);
  const z = writeZip(new Map([...entries].map(([k, v]) => [wrapper + k, v])), readme);
  checkWritten(z, slot, jsav, kept);
  return [z, { how, version, others: [...new Set(profileSaves(profile).map((s) => s.slot))].filter((s) => s !== slot).sort(), wrapper, whole: true, storage: [...kept.keys()].some((k) => k.startsWith('storage/')) }];
}
// the version a slot folder on its own gets: one above any the player's profile has, or MERGE_VERSION
export function folderVersion(profile, slot) {
  const c = profile ? profileContainers(profile.entries).get(containerFolder(slot)) : null;
  return c ? c.highest + 1 : MERGE_VERSION;
}
// The slot's folder alone (7952987A/saves/.../SARCnnnn~hash/vN/), N from folderVersion: copied over the slot's folder,
// merged or replaced, it is the one the game reads. Returns [zip, summary].
export function slotFolderZip(asav, slot, jsav, profile = null, readme = null) {
  const folder = containerFolder(slot), version = folderVersion(profile, slot);
  const entries = new Map(Object.entries(slotFiles(asav)).map(([k, v]) => [`${TITLE_ID}/${SAVES}${folder}/v${version}/${k}`, v]));
  const z = writeZip(entries, readme);
  checkWritten(z, slot, jsav);
  return [z, { how: 'folder', version, folder: `${TITLE_ID}/${SAVES}${folder}` }];
}
// The two blobs of an Xbox slot's connected-storage container: SARCnnnn/Save Game Data and SARCnnnn/Save Game Header.
export function xboxZip(asav, slot, jsav, readme = null) {
  const files = slotFiles(asav), z = writeZip(new Map([[`${slot}/${BLOB_DATA}`, files[0]], [`${slot}/${BLOB_HEADER}`, files[1]]]), readme);
  const zz = zipMembers(z), got = new Map(zz.members.filter(([, i]) => !i.dir).map(([p, i]) => [p.join('/'), zz.read(i)]));
  const data = got.get(`${slot}/${BLOB_DATA}`);
  if (!data || !decode(data)[0].equals(jsav) || !(got.get(`${slot}/${BLOB_HEADER}`) || Buffer.alloc(0)).equals(saveGameHeader(data))) fail('xbox_verify_failed', 'the zip does not give the save back');
  return [z, { how: 'blobs' }];
}
// Someone else's story save (any platform's container, a PS5 Autosave file too) made to fit an Xbox-format slot: the
// slot's name, number and Autosave mark in the header, version 2, sealed again. The encrypted save is kept byte for
// byte; the title, time, list value and percentage stay. expect: the JSAV it must hold.
export function fitSlot(asav, slot, expect = null) {
  const h = parseHeader(asav);
  checkStoryHeader(h, asav.length);
  const [before] = decode(asav);
  if (expect && !before.equals(expect)) fail('xbox_container_mismatch');
  const head = retarget(asav.subarray(0, HDR), slot); head.writeUInt32LE(XBOX, 4);
  const out = seal(head, asav.subarray(HDR, h.end - TAG)), [after, ah] = decode(out);
  if (!after.equals(before) || ah.slot !== slot || ah.version !== XBOX || ah.index !== Number(slot.slice(4)) || (ah.autosave !== 0) !== (slot === AUTOSAVE_SLOT)
    || !out.subarray(HDR, out.length - TAG).equals(asav.subarray(HDR, h.end - TAG))) fail('xbox_verify_failed', `the container moved to ${slot} does not give the same save`);
  return out;
}
