// Saves from other platforms (lib/platforms.mjs, EXPERIMENTAL). Port of NotHGM/save-garage tests/test_platforms.py
// on saves made here (nothing in them comes from a real save), sealed with SaVIt's own codec. RealPlatforms runs the
// round trips on the real saves on this computer, in memory, and skips without them (CI).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import * as P from '../../lib/platforms.mjs';
import * as C from '../../lib/codec.mjs';
import { realSaves } from './real.mjs';

const CODE = '$0x7a47cb05', SCRIPT = '$0x24d043f2';
const section = (wrapper, h, payload) => Buffer.from(JSON.stringify({ [wrapper]: { [`$0x${h.toString(16).padStart(8, '0')}`]: payload } }));
// a JSAV laid out as the game writes it: the index, 8 zero bytes, {"CodeSaveBlocks":[...],"ScriptSaveBlocks":[...]}
function jsavLike(code, script) {
  const secs = [...code, ...script], head = Buffer.alloc(16 + 20 * secs.length + 8);
  head.write('JSAV', 0, 'latin1'); head.writeUInt32LE(3, 4); head.writeUInt32LE(code.length, 8); head.writeUInt32LE(script.length, 12);
  const parts = [head, Buffer.from('{"CodeSaveBlocks":[\r\n')]; let len = head.length + parts[1].length;
  secs.forEach(([h, text], i) => {
    if (i) { const sep = Buffer.from(i === code.length ? '],\r\n"ScriptSaveBlocks":[\r\n' : ',\r\n'); parts.push(sep); len += sep.length; }
    [h, 1, 0, len, text.length].forEach((x, k) => head.writeUInt32LE(x >>> 0, 16 + 20 * i + 4 * k));
    parts.push(text); len += text.length;
  });
  parts.push(Buffer.from(']\r\n}')); len += 4;
  parts.push(Buffer.alloc((16 - (len % 16)) % 16));
  return Buffer.concat(parts);
}
function sampleJsav(extra = 0, cash = 500) {
  const filler = {}; for (let i = 0; i < 60 + extra; i++) filler[`$0x${(0x1000 + i).toString(16).padStart(8, '0')}`] = { $data: [i, i * 7, 'x'.repeat(i % 13)], flag: i % 2 === 0 };
  return jsavLike([[0x029bbf82, section(CODE, 0x029bbf82, { $data: 'build 1.0.2' })], [0x0635cbd9, section(CODE, 0x0635cbd9, { cash })], [0x3000010d, section(CODE, 0x3000010d, filler)]],
    [[0x1ed95b5e, section(SCRIPT, 0x1ed95b5e, { $0xfc48fc80: true, n: [...Array(40).keys()] })]]);
}
// a story save's 0x170-byte header, laid out as the game writes it, with a valid checksum
function template({ version = P.PS5, slot = 'SARC0003', title = '(Test) Slam Dunk', index = 3, autosave = false, when = 1795098284, list = 0x001ca430, percent = 32.67 } = {}) {
  const h = Buffer.alloc(C.HDR);
  h.write('ASAV', 0, 'latin1');
  [version, 1, 3, 0x180, C.HDR, 0, 0].forEach((v, i) => h.writeUInt32LE(v, 4 + 4 * i));
  h.writeBigUInt64LE(BigInt(when), 0x20); Buffer.from(title, 'utf16le').copy(h, 0x28); h.write(slot, 0x128, 'latin1');
  h.writeUInt32LE(autosave ? 0x10000 : 0, 0x150); h.writeUInt32LE(list, 0x154); h.writeFloatLE(percent, 0x158); h.writeUInt32LE(index, 0x15C);
  h.writeUInt32LE(C.headerChecksum(h), 0x160);
  return h;
}
const xboxOf = (jsav, slot = 'SARC0003', title = '(Test) Slam Dunk') => P.encode(jsav, template({ version: P.XBOX, slot, title, index: Number(slot.slice(4)), autosave: slot === 'SARC0015' }));

// a VIctory title folder's saves/ and storage/: Map of path -> Buffer
function profileEntries(slots, { player = true, settings = true, storage = true, version = 3 } = {}) {
  const out = new Map();
  for (const [slot, asav] of Object.entries(slots)) for (const [k, v] of Object.entries(P.slotFiles(asav))) out.set(`${P.SAVES}${P.containerFolder(slot)}/v${version}/${k}`, v);
  if (player) { out.set(`${P.SAVES}${P.containerFolder('Player')}/v41/0`, Buffer.from('the player profile')); out.set(`${P.SAVES}${P.containerFolder('Player')}/v41/manifest`, P.manifest('Player', 'Player', ['Save Game Data'])); }
  if (settings) { out.set(`${P.SAVES}${P.containerFolder(P.SETTINGS)}/v2/0`, Buffer.from('the player settings')); out.set(`${P.SAVES}${P.containerFolder(P.SETTINGS)}/v2/manifest`, P.manifest(P.SETTINGS, P.SETTINGS, ['Save Game Data'])); }
  if (storage) out.set('storage/titledata/cache.bin', Buffer.from('persistent local storage'));
  return out;
}
// A zip of exactly these entries, as another tool writes one (no folders added): [{name, data, extra, utf8, stored}];
// a name ending in / is a folder. Names are written as given, so a fixture can hold what a zip shouldn't.
function rawZip(list) {
  const locals = [], central = []; let off = 0;
  for (const { name, data = Buffer.alloc(0), extra = Buffer.alloc(0), utf8 = /[^\x00-\x7f]/.test(name), stored = false } of list) {
    const nb = Buffer.from(name, utf8 ? 'utf8' : 'latin1'), raw = Buffer.from(data), comp = stored ? raw : zlib.deflateRawSync(raw), method = stored ? 0 : 8;
    const crc = zlib.crc32(raw) >>> 0, flags = utf8 ? 0x800 : 0;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(flags, 6); lh.writeUInt16LE(method, 8); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nb.length, 26); lh.writeUInt16LE(extra.length, 28);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(flags, 8); ch.writeUInt16LE(method, 10); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt16LE(extra.length, 30); ch.writeUInt32LE(off, 42);
    locals.push(lh, nb, extra, comp); central.push(ch, nb, extra); off += 30 + nb.length + extra.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(list.length, 8); end.writeUInt16LE(list.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}
const zipOf = (entries, prefix = '', extra = []) => rawZip([...[...(entries instanceof Map ? entries : new Map(Object.entries(entries)))].map(([name, data]) => ({ name: prefix + name, data })), ...extra.map(([name, data]) => ({ name, data }))]);
const unicodeExtra = (name, unicodeName, matching = true) => {
  const crc = zlib.crc32(Buffer.from(name, 'utf8')) >>> 0, f = Buffer.concat([Buffer.from([1]), Buffer.alloc(4), Buffer.from(unicodeName, 'utf8')]);
  f.writeUInt32LE(matching ? crc : (crc ^ 1) >>> 0, 1);
  const h = Buffer.alloc(4); h.writeUInt16LE(0x7075, 0); h.writeUInt16LE(f.length, 2);
  return Buffer.concat([h, f]);
};
const entriesOf = (zb) => { const z = P.zipMembers(zb); return new Map(z.members.filter(([, i]) => !i.dir).map(([p, i]) => [p.join('/'), z.read(i)])); };
const code = (fn) => { try { fn(); } catch (e) { return e.code ?? e.message; } return null; };
const slayer = (asav) => { const n = Buffer.alloc(16); n.writeUInt32LE(1, 0); n.writeUInt32LE(8, 4); const s = Buffer.alloc(8); s.writeBigUInt64LE(BigInt(asav.length)); return Buffer.concat([Buffer.from('SLAYER1\0', 'latin1'), n.subarray(0, 8), Buffer.from('SARC0003'), s, asav]); };

const jsav = sampleJsav(), edited = sampleJsav(0, 12345), ps5 = P.encode(jsav, template()), xbox = P.convert(ps5, P.XBOX);

test('Platforms_ContainerFoldersAreTheNamesFnv1a64', () => {
  assert.equal(P.containerFolder('SARC0015'), 'SARC0015~f3ad35e1a05a7da0');
  assert.equal(P.containerFolder('Player'), 'Player~333dc56ddffd8ea0');                // as VIctory's save_share tests have it
  assert.equal(P.fileName('a b/c.d'), 'a%20b%2Fc%2Ed');
  assert.equal(P.containerFolder('SARC0003'), C.containerFolder('SARC0003'));          // the same folders SaVIt writes
});

test('Platforms_ManifestRoundTrips', () => {
  const m = P.manifest('SARC0001', 'SARC0001', [P.BLOB_DATA, P.BLOB_HEADER]);
  assert.deepEqual(P.parseManifest(m), ['SARC0001', 'SARC0001', P.BLOB_DATA, P.BLOB_HEADER]);
  assert.equal(m.readUInt32LE(0), 8);
  assert.ok(m.equals(C.manifest('SARC0001')));
  const big = Buffer.alloc(5); big.writeUInt32LE(1 << 20); big[4] = 0x78;
  for (const bad of [Buffer.alloc(0), Buffer.from('\x08\0\0\0SARC', 'latin1'), m.subarray(0, -1), big]) assert.equal(P.parseManifest(bad), null);
});

test('Platforms_SlotFilesAndTheirChecks', () => {
  const asav = xboxOf(jsav, 'SARC0001'), files = P.slotFiles(asav);
  assert.ok(files[1].equals(P.saveGameHeader(asav)));
  assert.ok(files[1].equals(C.companion(asav)));
  assert.ok(P.readVersion(files, P.containerFolder('SARC0001'))[0].equals(asav));
  assert.equal(code(() => P.readVersion({ ...files, 1: Buffer.alloc(P.SGH_SIZE) })), 'platform_header_mismatch');
  assert.equal(code(() => P.readVersion(files, P.containerFolder('SARC0002'))), 'platform_slot_mismatch');
  assert.equal(code(() => P.slotFiles(ps5)), 'platform_not_xbox');                       // a PS5 container has no slot folder
  const swapped = { 0: files[1], 1: files[0], manifest: P.manifest('SARC0001', 'SARC0001', [P.BLOB_HEADER, P.BLOB_DATA]) };
  assert.ok(P.readVersion(swapped)[0].equals(asav));                                     // blobs as the manifest names them
});

test('Platforms_ConvertKeepsTheGamesBytes', () => {
  const h1 = P.parseHeader(ps5), h2 = P.parseHeader(xbox);
  assert.deepEqual([h1.version, h2.version], [1, 2]);
  assert.ok(xbox.subarray(C.HDR, h2.end - C.TAG).equals(ps5.subarray(C.HDR, h1.end - C.TAG)));
  assert.ok(P.decode(xbox)[0].equals(jsav));
  assert.ok(P.convert(xbox, P.PS5).equals(ps5));
  const auto = P.toPs5AutosaveFile(P.encode(jsav, template({ slot: 'SARC0015', index: 15, autosave: true })));
  assert.equal(auto.length, P.PS5_AUTOSAVE_SIZE);
  assert.ok(P.decode(auto)[0].equals(jsav));                                             // the 2 MiB file reads to its end
  assert.equal(P.convert(auto, P.XBOX).length, P.parseHeader(auto).end);                 // an Xbox blob ends with the container
  assert.equal(code(() => P.convert(xbox, P.XBOX, edited)), 'xbox_container_mismatch');
  const broken = Buffer.from(xbox); broken[C.HDR + 40] ^= 1;
  assert.equal(code(() => P.decode(broken)), 'xbox_bad_save');
  assert.ok(P.unwrapSlayer(slayer(ps5)).equals(ps5));
  assert.equal(P.unwrapSlayer(Buffer.from('SLAYER1\0xx', 'latin1')), null);
});

test('Platforms_EveryWayAProfileZipComesReadsTheSame', () => {
  const asav = xboxOf(jsav, 'SARC0003'), entries = profileEntries({ SARC0003: asav, SARC0015: xboxOf(sampleJsav(3), 'SARC0015', '(Autosave) Gear Up') });
  const sub = (fn) => new Map([...entries].filter(([k]) => fn(k) !== null).map(([k, v]) => [fn(k), v]));
  const ways = {
    export: zipOf(entries),
    'title folder': zipOf(entries, '7952987A/', [['7952987A/crashes.log', 'private'], ['7952987A/temp/x.dmp', 'dump']]),
    'data folder': zipOf(entries, 'state/7952987A/'),
    'capital letters': zipOf(sub((k) => k.replace('saves/', 'Saves/'))),
    'inside saves': zipOf(sub((k) => (k.startsWith('saves/') ? k.slice('saves/'.length) : null))),
    'inside the title': zipOf(sub((k) => (k.startsWith(P.SAVES) ? k.slice(P.SAVES.length) : null))),
  };
  for (const [way, zb] of Object.entries(ways)) {
    const slots = Object.fromEntries(P.profileSaves(P.readProfile(P.zipMembers(zb))).map((s) => [s.slot, s]));
    assert.ok(slots.SARC0003.asav.equals(asav), way);
    assert.equal(slots.SARC0003.version, 3, way);
    assert.deepEqual(Object.keys(slots).sort(), ['SARC0003', 'SARC0015'], way);
  }
  const backup = P.readProfile(P.zipMembers(ways['title folder']));
  assert.deepEqual([backup.wrapper, backup.skipped], ['7952987A/', 2]);
});

test('Platforms_WhatAZipMayNotHold', () => {
  const entries = profileEntries({ SARC0003: xbox });
  for (const name of ['saves/../escape', 'storage/CON', 'saves/a:b', 'saves/trailing.', '/abs/path', 'saves/x\\y', 'saves/a\0.txt']) {
    assert.equal(code(() => P.zipMembers(zipOf(entries, '', [[name, 'bad']]))), 'platform_bad_zip', name);
  }
  assert.equal(code(() => P.zipMembers(rawZip([{ name: 'saves/a', data: '1' }, { name: 'SAVES/A', data: '2' }]))), 'platform_bad_zip');   // a name twice
  assert.equal(code(() => P.zipMembers(zipOf({ 'saves/f': 'file', 'saves/f/child': 'x' }))), 'platform_bad_zip');                        // a file where a folder is
  assert.equal(code(() => P.readProfile(P.zipMembers(zipOf(entries, '', [['other/saves/x/y', '']])))), 'platform_bad_zip');             // saves in two places
  assert.equal(code(() => P.readProfile(P.zipMembers(zipOf({ 'readme.txt': 'hi' })))), 'platform_no_saves');
  assert.equal(P.inspect('x.zip', Buffer.from('PK\x03\x04 not really', 'latin1')).why, 'platform_bad_zip');
  const link = rawZip([{ name: 'saves/link', data: 'target' }]); link.writeUInt32LE((0o120777 << 16) >>> 0, link.indexOf(Buffer.from([0x50, 0x4b, 1, 2])) + 38);
  assert.equal(code(() => P.zipMembers(link)), 'platform_bad_zip');                                                                    // a link
  const enc = rawZip([{ name: 'saves/secret', data: 'x' }]); enc.writeUInt16LE(1, enc.indexOf(Buffer.from([0x50, 0x4b, 1, 2])) + 8);
  assert.equal(code(() => P.zipMembers(enc)), 'platform_bad_zip');                                                                     // encrypted
  const crc = rawZip([{ name: 'saves/x', data: 'hello', stored: true }]); crc[30 + 'saves/x'.length] ^= 1;
  assert.equal(code(() => P.zipMembers(crc).read(P.zipMembers(crc).members[0][1])), 'platform_bad_zip');                              // damaged data
});

test('Platforms_ASecondNameInTheZipDoesNotGetPastTheChecks', () => {
  for (const u of ['saves/folder\\marker.txt', 'saves/a\0.txt']) assert.equal(code(() => P.zipMembers(rawZip([{ name: 'saves/legacy.txt', data: 'bad', extra: unicodeExtra('saves/legacy.txt', u) }]))), 'platform_bad_zip', u);
  for (const [name, u] of [['saves/folder/marker.txt', null], ['saves/legacy.txt', 'saves/caf\u00e9.txt'], ['saves/plain.txt', 'saves/plain.txt'], ['saves/caf\u00e9.txt', null]]) {
    const z = P.zipMembers(rawZip([{ name, data: 'ok', extra: u ? unicodeExtra(name, u) : undefined }]));
    assert.equal(z.members.length, 1);
    assert.equal(z.read(z.members[0][1]).toString(), 'ok');
    assert.equal(z.members[0][0][0], 'saves');
  }
  const ignored = P.zipMembers(rawZip([{ name: 'saves/marker.txt', data: 'ok', extra: unicodeExtra('saves/marker.txt', 'saves/folder\\marker.txt', false) }]));
  assert.deepEqual(ignored.members[0][0], ['saves', 'marker.txt']);                     // a Unicode name with another CRC is ignored
});

test('Platforms_ADamagedSlotIsNamedAndTheRestStillOpen', () => {
  const e = profileEntries({ SARC0003: xbox, SARC0015: xboxOf(sampleJsav(3), 'SARC0015') });
  e.set(`${P.SAVES}${P.containerFolder('SARC0003')}/v3/1`, Buffer.alloc(P.SGH_SIZE));
  const info = P.inspect('export.zip', zipOf(e)), by = Object.fromEntries(info.saves.map((s) => [s.slot, s]));
  assert.deepEqual([by.SARC0003.supported, by.SARC0003.why], [false, 'platform_header_mismatch']);
  assert.ok(by.SARC0015.supported && info.supported);
});

test('Platforms_SingleFiles', () => {
  const cases = [['SARC0003', jsav, 'jsav', 'ps5'], ['memory.dat', jsav, 'jsav', 'ps5'], ['SARC0003', ps5, 'asav', 'ps5'], ['chives.dat', slayer(ps5), 'slayer', 'ps5'],
    ['Save Game Data', xbox, 'asav', 'xbox'], ['0', xbox, 'asav', 'victory'], ['C:/Games/Whiplash/state/0', xbox, 'asav', 'whiplash'], ['anything', xbox, 'asav', 'xbox']];
  for (const [name, data, kind, platform] of cases) {
    const info = P.inspect(name, data);
    assert.deepEqual([info.kind, info.platform, info.supported, info.experimental, info.tested], [kind, platform, true, true, false], name);
  }
  assert.equal(P.inspect('memory.dat', jsav).saves[0].slot, 'SARC0015');
  assert.equal(P.inspect('extracted.jsav', jsav).why, 'platform_jsav_name');
  assert.equal(P.inspect('SARC0007.bin', jsav).saves[0].name, 'SARC0007');
  assert.equal(P.inspect('x', P.saveGameHeader(xbox)).why, 'xbox_header_blob_only');
  assert.equal(P.inspect('x', Buffer.from('{"CodeSaveBlocks":[]}')).why, 'platform_json_only');
  assert.equal(P.inspect('x', Buffer.from('hello')).why, 'xbox_not_a_save');
  assert.equal(P.inspect('x', Buffer.alloc(0)).why, 'xbox_not_a_save');
});

test('Platforms_ZipsOfEachPlatform', () => {
  const entries = profileEntries({ SARC0003: xbox }), [xz] = P.xboxZip(xbox, 'SARC0003', jsav);
  const ps5z = new Map([['PPSA38500/sdimg_SAVEDATASARC0003/SARC0003', ps5], ['PPSA38500/sdimg_SAVEDATASARC0003/sce_sys/param.sfo', Buffer.from('not an sfo')],
    ['PPSA38500/sdimg_sce_bu_x/sdimg_SAVEDATASARC0003/SARC0003', ps5]]);
  const garlic = new Map([['dec/sdimg_SAVEDATASARC0003/SARC0003', jsav], ['dec/sdimg_SAVEDATASARC0003/chives.dat', slayer(ps5)]]);
  const cases = [['export.zip', zipOf(entries), 'profile', 'victory'], ['backup.zip', zipOf(entries, '7952987A/'), 'backup', 'whiplash'],
    ['victory backup.zip', zipOf(entries, '7952987A/'), 'backup', 'victory'], ['Whiplash saves.zip', zipOf(entries), 'profile', 'whiplash'],
    ['SARC0003-xbox.zip', xz, 'xbox-zip', 'xbox'], ['PPSA38500_saves_dec.zip', zipOf(ps5z), 'ps5-zip', 'ps5'], ['my saves.zip', zipOf(garlic), 'ps5-zip', 'ps5'],
    ['loose.zip', zipOf({ 'some/folder/0': xbox }), 'files', 'xbox']];
  for (const [name, data, kind, platform] of cases) {
    const info = P.inspect(name, data);
    assert.deepEqual([info.kind, info.platform, info.supported], [kind, platform, true], name);
    assert.deepEqual(info.saves.map((s) => s.slot), ['SARC0003'], name);
  }
  const info = P.inspect('export.zip', zipOf(entries));
  assert.deepEqual(info.profile, { player: true, settings: true, storage: true, containers: 3, wrapper: '', skipped: 0 });
  assert.equal(info.saves[0].title, '(Test) Slam Dunk');
});

test('Platforms_ExtractGivesTheJsavAndItsContainer', () => {
  const entries = profileEntries({ SARC0003: xbox });
  for (const [name, data] of [['0', xbox], ['SARC0003', ps5], ['export.zip', zipOf(entries)], ['backup.zip', zipOf(entries, '7952987A/')], ['SARC0003', jsav]]) {
    const got = P.extract(name, data, 0);
    assert.ok(got.jsav.equals(jsav), name);
    assert.deepEqual([got.name, got.slot], ['SARC0003', 'SARC0003']);
    if (data !== jsav) { assert.ok(P.decode(got.container)[0].equals(jsav)); assert.equal(got.title, '(Test) Slam Dunk'); }
    assert.equal(got.profile !== null, name.endsWith('.zip'), name);
  }
  const g = P.extract('dec.zip', zipOf(new Map([['dec/sdimg_SAVEDATASARC0003/SARC0003', jsav], ['dec/sdimg_SAVEDATASARC0003/chives.dat', slayer(ps5)]])), 0);
  assert.ok(g.container.equals(ps5));                                                    // GarlicSaves' container, next to its JSAV
  assert.equal(code(() => P.extract('0', xbox, 5)), 'platform_no_such_save');
});

// A Windows Gaming Services folder as Xbox cloud save downloaders write wgs/ (containers.index version 14, one
// container.1 per container listing its blobs, each blob a file named by its GUID), for {slot: asav}
function wgsEntries(slots, base) {
  const s16 = (t) => { const e = Buffer.from(t, 'utf16le'), n = Buffer.alloc(4); n.writeUInt32LE(e.length / 2); return Buffer.concat([n, e]); };
  const guid = (seed) => { const b = Buffer.from(C.saveTag(Buffer.from(seed)).subarray(0, 16)); return b; };       // 16 bytes from a name
  const le = (b) => Buffer.from([b[3], b[2], b[1], b[0], b[5], b[4], b[7], b[6], ...b.subarray(8, 16)]);       // as Windows stores a GUID
  const hexOf = (b) => b.toString('hex').toUpperCase();
  const out = new Map(), rows = [];
  for (const [slot, asav] of Object.entries(slots)) {
    const cg = guid(`container:${slot}`), blobs = [[P.BLOB_DATA, asav], [P.BLOB_HEADER, P.saveGameHeader(asav)]];
    const c = [Buffer.from([4, 0, 0, 0, blobs.length, 0, 0, 0])];
    for (const [name, data] of blobs) {
      const g = guid(slot + name), nm = Buffer.alloc(128); Buffer.from(name, 'utf16le').copy(nm);
      c.push(nm, le(g), le(g));
      out.set(`${base}${hexOf(cg)}/${hexOf(g)}`, data);
    }
    out.set(`${base}${hexOf(cg)}/container.1`, Buffer.concat(c));
    const tail = Buffer.alloc(5 + 16 + 24); tail[0] = 1; tail.writeUInt32LE(1, 1); le(cg).copy(tail, 5); tail.writeBigUInt64LE(133000000000000000n, 21); tail.writeBigUInt64LE(BigInt(asav.length), 37);
    rows.push(Buffer.concat([s16(`${slot},savedgame`), s16(slot), s16('"0x8D"'), tail]));
  }
  const h = Buffer.alloc(8); h.writeUInt32LE(14, 0); h.writeUInt32LE(rows.length, 4);
  const mid = Buffer.alloc(12); mid.writeBigUInt64LE(133000000000000000n, 0); mid.writeUInt32LE(3, 8);
  const quota = Buffer.alloc(8); quota.writeBigUInt64LE(1n << 30n);
  out.set(`${base}containers.index`, Buffer.concat([h, s16(''), s16('RockstarGamesInc.28872443D20A7_k2ss7vbb13xte!Game'), mid, s16('5f0e6b3c-0000-0000-0000-000000000000'), quota, ...rows]));
  return out;
}

test('Platforms_XboxDownloads', () => {
  const autoJsav = sampleJsav(5, 3), manual = xboxOf(jsav, 'SARC0003'), auto = xboxOf(autoJsav, 'SARC0015', '(Autosave) Gear Up');
  const title = 'Grand Theft Auto VI__2035456122/', reconstructed = new Map();
  for (const [slot, asav] of [['SARC0003', manual], ['SARC0015', auto]]) {
    reconstructed.set(`${title}reconstructed/${slot}/${P.BLOB_DATA}`, asav);
    reconstructed.set(`${title}reconstructed/${slot}/${P.BLOB_HEADER}`, P.saveGameHeader(asav));
  }
  const wgs = wgsEntries({ SARC0003: manual, SARC0015: auto }, `${title}wgs/0009000000000001_000000000000000000000000007952987A/`);
  const raw = new Map([manual, auto].map((a, i) => [`${title}raw_atoms/${i.toString(16).toUpperCase().padStart(8, '0')}-0000-0000-0000-000000000000.bin`, a]));
  for (const [name, entries] of [['reconstructed.zip', reconstructed], ['wgs.zip', wgs], ['export.zip', new Map([...reconstructed, ...wgs, ...raw])]]) {
    const data = zipOf(entries), info = P.inspect(name, data);
    assert.deepEqual([info.kind, info.platform, info.supported], ['xbox-zip', 'xbox', true], name);
    const by = Object.fromEntries(info.saves.map((s) => [s.slot, s]));
    assert.deepEqual(Object.keys(by).sort(), ['SARC0003', 'SARC0015'], name);
    assert.deepEqual([by.SARC0015.name, by.SARC0015.autosave, by.SARC0003.name], ['memory.dat', true, 'SARC0003']);
    const got = P.extract(name, data, by.SARC0015.id);
    assert.deepEqual(got.name, 'memory.dat'); assert.ok(got.jsav.equals(autoJsav));
    assert.ok(P.extract(name, data, by.SARC0003.id).jsav.equals(jsav));
  }
  const index = [...wgs.keys()].find((k) => k.endsWith('containers.index')), rows = P.parseWgsIndex(wgs.get(index));
  assert.deepEqual(rows.map((r) => r[0]), ['SARC0003,savedgame', 'SARC0015,savedgame']);
  assert.deepEqual(P.parseWgsContainer(wgs.get(`${index.slice(0, index.lastIndexOf('/'))}/${rows[0][2]}/container.1`)).map((b) => b[0]), [P.BLOB_DATA, P.BLOB_HEADER]);
  const broken = new Map(wgs); broken.set(index, wgs.get(index).subarray(0, 40));          // a damaged index is passed over
  const info = P.inspect('wgs.zip', zipOf(broken));
  assert.deepEqual([info.kind, info.saves.map((s) => s.slot).sort()], ['files', ['SARC0003', 'SARC0015']]);
  for (const bad of [Buffer.alloc(0), Buffer.from([14, 0, 0, 0, 255, 255, 255, 255])]) assert.throws(() => P.parseWgsIndex(bad), RangeError);
});

test('Platforms_RetargetAndMadeHeaders', () => {
  let h = P.parseHeader(P.retarget(xbox, 'SARC0015'));
  assert.deepEqual([h.slot, h.index, h.autosave, h.title, h.checksumOk], ['SARC0015', 15, 0x10000, '(Test) Slam Dunk', true]);
  h = P.parseHeader(P.retarget(xbox, 'SARC0011'));
  assert.deepEqual([h.slot, h.index, h.autosave], ['SARC0011', 11, 0]);
  h = P.parseHeader(P.makeHeader('SARC0004', 'A title', { when: 1795000000, percent: 12.5 }));
  assert.deepEqual([h.version, h.kind, h.mode, h.flags, h.slot, h.index, h.title, h.time, h.percent, h.list, h.checksumOk], [2, 1, 3, 0x180, 'SARC0004', 4, 'A title', 1795000000, 12.5, 0, true]);
  assert.equal(code(() => P.retarget(xbox, 'Player')), 'platform_bad_slot');
});

test('Platforms_MakeAsavKeepsTheGamesBytesWhenNothingChanged', () => {
  const out = P.makeAsav(jsav, 'SARC0003', { container: ps5, original: jsav }), h = P.parseHeader(out);
  assert.equal(h.version, 2);
  assert.ok(out.equals(xbox));
  assert.ok(P.makeAsav(jsav, 'SARC0003', { container: xbox, original: jsav }).equals(xbox));
  const e = P.makeAsav(edited, 'SARC0003', { container: ps5, original: jsav });               // edited: packed anew under the same header
  assert.ok(P.decode(e)[0].equals(edited));
  assert.equal(P.parseHeader(e).title, '(Test) Slam Dunk');
  const m = P.makeAsav(jsav, 'SARC0009', { container: ps5, original: jsav });                 // to another slot: moved there
  assert.deepEqual([P.parseHeader(m).slot, P.decode(m)[0].equals(jsav)], ['SARC0009', true]);
  const t = P.makeAsav(jsav, 'SARC0002', { template: xbox });
  assert.deepEqual([P.parseHeader(t).slot, P.parseHeader(t).title], ['SARC0002', '(Test) Slam Dunk']);
  const n = P.makeAsav(jsav, 'SARC0002', { title: 'From a file', percent: 40 });
  assert.deepEqual([P.parseHeader(n).title, Math.round(P.parseHeader(n).percent * 100) / 100], ['From a file', 40]);
  assert.equal(P.parseHeader(P.makeAsav(jsav, 'SARC0003', { version: P.PS5, container: xbox, original: jsav })).version, 1);
});

test('Platforms_AnEditedSaveIsDatedNow', () => {
  const e = P.makeAsav(edited, 'SARC0015', { container: xbox, original: jsav }), h0 = P.parseHeader(e);
  const out = P.newest(e, edited, h0.time + 5000), h = P.parseHeader(out);
  assert.deepEqual([h.time, h.slot, h.title, h.autosave, h.list, h.percent, h.end, h.checksumOk], [h0.time + 5000, h0.slot, h0.title, h0.autosave, h0.list, h0.percent, h0.end, true]);
  assert.ok(out.subarray(C.HDR, h.end - C.TAG).equals(e.subarray(C.HDR, h0.end - C.TAG)));
  const changed = []; for (let i = 0; i < C.HDR; i++) if (out[i] !== e[i]) changed.push(i);
  assert.ok(changed.every((i) => (i >= 0x20 && i < 0x28) || (i >= 0x160 && i < 0x164)), 'only the time and the checksum');
  assert.ok(P.decode(out)[0].equals(edited));
  assert.equal(P.parseHeader(P.newest(e, edited, 1)).time, h0.time + 1);                        // never older than it was
  assert.throws(() => P.newest(ps5, jsav), P.PlatformError);                                     // a PS5 container
  assert.throws(() => P.newest(e, jsav), P.PlatformError);                                       // not the save it holds
});

test('Platforms_Ps5ContainerIsDatedAndTheAutosaveFilled', () => {
  const a5 = P.makeAsav(jsav, 'SARC0015', { version: P.PS5, container: xbox, original: jsav });
  const [out, s] = P.ps5Container(a5, jsav, 1900000000);
  assert.equal(out.length, P.PS5_AUTOSAVE_SIZE);
  const h = P.parseHeader(out);
  assert.deepEqual([h.version, h.slot, h.time, s.time], [1, 'SARC0015', 1900000000, 1900000000]);
  assert.ok(P.extract('memory.dat', out, 0).jsav.equals(jsav));
  const [m] = P.ps5Container(P.makeAsav(jsav, 'SARC0003', { version: P.PS5, container: xbox, original: jsav }), jsav);
  assert.equal(m.length, P.parseHeader(m).end);                                                  // a manual save ends with the container
  assert.equal(code(() => P.ps5Container(xbox, jsav)), 'platform_not_ps5');
});

test('Platforms_VictoryImportKeepsTheProfileAndChangesOneSlot', () => {
  const entries = profileEntries({ SARC0003: xbox, SARC0015: xboxOf(sampleJsav(3), 'SARC0015', '(Autosave) Gear Up') });
  const profile = P.readProfile(P.zipMembers(zipOf(entries))), asav = P.makeAsav(edited, 'SARC0003', { container: xbox, original: jsav });
  const [out, summary] = P.victoryImport(asav, 'SARC0003', edited, profile, 'how to'), got = entriesOf(out);
  assert.deepEqual([summary.how, summary.version, summary.others, summary.player], ['replaced', 3, ['SARC0015'], true]);
  const base = `${P.SAVES}${P.containerFolder('SARC0003')}/v3/`;
  assert.ok(P.decode(got.get(`${base}0`))[0].equals(edited));
  assert.ok(got.get(`${base}1`).equals(P.saveGameHeader(got.get(`${base}0`))));
  for (const [k, v] of entries) {
    if (k.startsWith('storage/') || k.includes(P.SETTINGS)) assert.ok(!got.has(k), k);         // VIctory keeps the player's own storage and settings
    else if (!k.startsWith(base)) assert.ok(got.get(k).equals(v), k);                          // every other save and the profile, unchanged
  }
  assert.equal(got.get(P.README).toString(), 'how to');
  assert.ok([...got.keys()].every((n) => n.startsWith('saves/') || n === P.README));
  const [out2, s2] = P.victoryImport(P.makeAsav(jsav, 'SARC0007', { container: xbox, original: jsav }), 'SARC0007', jsav, profile);
  assert.deepEqual([s2.how, s2.version], ['added', 1]);
  assert.ok(entriesOf(out2).has(`${P.SAVES}${P.containerFolder('SARC0007')}/v1/manifest`));
  const [alone, s3] = P.victoryImport(asav, 'SARC0003', edited);
  assert.deepEqual([...entriesOf(alone).keys()].sort(), ['0', '1', 'manifest'].map((k) => `${P.SAVES}${P.containerFolder('SARC0003')}/v1/${k}`).sort());
  assert.equal(s3.withProfile, false);
});

test('Platforms_WhiplashBackupAndSlotFolders', () => {
  const entries = profileEntries({ SARC0003: xbox }), zb = zipOf(entries, '7952987A/', [['7952987A/crashes.log', 'private']]);
  const profile = P.readProfile(P.zipMembers(zb)), asav = P.makeAsav(edited, 'SARC0003', { container: xbox, original: jsav });
  const [out, summary] = P.whiplashBackup(asav, 'SARC0003', edited, profile), got = entriesOf(out);
  assert.ok(summary.whole);
  assert.ok([...got.keys()].every((n) => n.startsWith('7952987A/')));
  assert.ok(!got.has('7952987A/crashes.log'));                                                   // what isn't part of a save stays out
  for (const [k, v] of entries) if (!k.startsWith(`${P.SAVES}${P.containerFolder('SARC0003')}/`)) assert.ok(got.get(`7952987A/${k}`).equals(v), k);
  assert.ok(P.decode(got.get(`7952987A/${P.SAVES}${P.containerFolder('SARC0003')}/v3/0`))[0].equals(edited));
  const flat = P.readProfile(P.zipMembers(zipOf(entries)));
  assert.ok([...entriesOf(P.whiplashBackup(asav, 'SARC0003', edited, flat)[0]).keys()].every((n) => n.startsWith('7952987A/')));
  const [folder, s] = P.slotFolderZip(asav, 'SARC0003', edited, profile);
  assert.equal(s.version, 4);
  assert.deepEqual([...entriesOf(folder).keys()].sort(), ['0', '1', 'manifest'].map((k) => `7952987A/${P.SAVES}${P.containerFolder('SARC0003')}/v4/${k}`).sort());
  assert.equal(P.slotFolderZip(asav, 'SARC0003', edited)[1].version, P.MERGE_VERSION);
});

test('Platforms_XboxBlobs', () => {
  const [out] = P.xboxZip(xbox, 'SARC0003', jsav, 'note'), got = entriesOf(out);
  assert.ok(got.get('SARC0003/Save Game Data').equals(xbox));
  assert.ok(got.get('SARC0003/Save Game Header').equals(P.saveGameHeader(xbox)));
  assert.equal(got.get(P.README).toString(), 'note');
  assert.throws(() => P.xboxZip(xbox, 'SARC0003', edited), P.PlatformError);                     // it checks the save it was asked for
});

test('Platforms_WrittenZipsOpenAgain', () => {
  const profile = P.readProfile(P.zipMembers(zipOf(profileEntries({ SARC0003: xbox })))), asav = P.makeAsav(edited, 'SARC0003', { container: xbox, original: jsav });
  for (const [name, out] of [['import.zip', P.victoryImport(asav, 'SARC0003', edited, profile)[0]], ['backup.zip', P.whiplashBackup(asav, 'SARC0003', edited, profile)[0]],
    ['folder.zip', P.slotFolderZip(asav, 'SARC0003', edited)[0]], ['x.zip', P.xboxZip(asav, 'SARC0003', edited)[0]]]) {
    assert.ok(P.inspect(name, out).supported, name);
    assert.ok(P.extract(name, out, 0).jsav.equals(edited), name);
  }
});

test('Platforms_ProfilePaths', () => {
  const full = `${P.SAVES}marker.txt`;
  for (const suffix of ['marker.txt', 'Marker.txt', 'marker.txt/', 'Marker.txt/child']) {
    const short = `${P.SCID}/${suffix}`;
    for (const [a, b] of [[full, short], [short, full]]) assert.equal(code(() => P.readProfile(P.zipMembers(zipOf({}, '', [[a, ''], [b, '']])))), 'platform_bad_zip', `${a} ${b}`);
  }
  const folder = `${P.SAVES}markers/`;
  const profile = P.readProfile(P.zipMembers(zipOf(new Map([[folder, ''], [`${P.SCID}/markers/first.txt`, 'first'], [`${folder}second.txt`, 'second']]))));
  assert.deepEqual([...profile.entries].map(([k, v]) => [k, v.toString()]), [[folder, ''], [`${folder}first.txt`, 'first'], [`${folder}second.txt`, 'second']]);
});

test('Platforms_WriteZipIsAPlainZip', () => {
  // folders listed before what they hold, every entry deflated and read back by the reader
  const zb = P.writeZip(new Map([['a/b/c.txt', Buffer.from('hello')], ['a/d.txt', Buffer.from('x'.repeat(5000))]]), 'read me\nplease');
  const z = P.zipMembers(zb);
  assert.deepEqual(z.members.map(([, i]) => i.name), ['a/', 'a/b/', 'a/b/c.txt', 'a/d.txt', P.README]);
  assert.equal(z.read(z.members[3][1]).length, 5000);
  assert.equal(z.read(z.members[4][1]).toString(), 'read me\r\nplease');
});

// ---- the real saves on this computer (PC, Xbox format), in memory: each platform's form, opened again
const real = realSaves().slice(0, 3);
test('RealPlatforms_EachPlatformRoundTrip', { skip: real.length ? false : 'no real saves on this computer' }, () => {
  for (const { slot, jsav: j, raw } of real) {
    const asav = Buffer.from(raw.subarray(0, P.parseHeader(raw).end));
    assert.ok(P.decode(asav)[0].equals(j), slot);
    const a5 = P.makeAsav(j, slot, { version: P.PS5, container: asav, original: j });
    assert.ok(a5.subarray(C.HDR, a5.length - C.TAG).equals(asav.subarray(C.HDR, asav.length - C.TAG)), `${slot}: the PS5 container keeps the game's bytes`);
    const [ps5file] = P.ps5Container(a5, j);
    const outs = { 'ps5.bin': ps5file, 'victory.zip': P.victoryImport(asav, slot, j)[0], 'folder.zip': P.slotFolderZip(asav, slot, j)[0], 'xbox.zip': P.xboxZip(asav, slot, j)[0] };
    for (const [name, out] of Object.entries(outs)) {
      const got = P.extract(name === 'ps5.bin' ? P.nameFor(slot) : name, out, 0);
      assert.ok(got.jsav.equals(j), `${slot} ${name}`);
      assert.equal(got.slot, slot);
      const pc = P.fitSlot(got.container, slot, j);                                              // and back into a PC slot
      assert.ok(pc.subarray(C.HDR, pc.length - C.TAG).equals(asav.subarray(C.HDR, asav.length - C.TAG)), `${slot} ${name}: the game's bytes all the way`);
    }
    const back = P.fitSlot(P.convert(asav, P.PS5), slot, j);
    assert.ok(back.equals(asav), `${slot}: PC to PS5 and back is the same file`);
  }
});
