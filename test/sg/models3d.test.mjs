// Port of NotHGM/save-garage tests/test_models3d.py (GPL-3.0, with the additional terms in NOTICE): where the page may
// ever reach for a model, what a model file must be before it is shown, and the page's Content-Security-Policy.
// Save Garage's endpoint tests (its own server) are here as checks of lib/app.mjs's routes and policy; the vendored
// files' hashes are test/sg/vendor.test.mjs. Savit: 3D is off until the player turns it on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import * as M from '../../lib/sg/models3d.mjs';
import * as G from '../../public/garage3d.js';

// a glTF binary with this JSON (and a BIN chunk when given)
function glb(j, bin = Buffer.alloc(0)) {
  let js = Buffer.from(JSON.stringify(j));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const head = (len, type) => { const h = Buffer.alloc(8); h.writeUInt32LE(len, 0); h.writeUInt32LE(type, 4); return h; };
  let out = Buffer.concat([head(js.length, 0x4E4F534A), js]);
  if (bin.length) { bin = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]); out = Buffer.concat([out, head(bin.length, 0x004E4942), bin]); }
  const top = Buffer.alloc(12); top.write('glTF', 0, 'latin1'); top.writeUInt32LE(2, 4); top.writeUInt32LE(12 + out.length, 8);
  return Buffer.concat([top, out]);
}
const GOOD = glb({ asset: { version: '2.0' }, extensionsUsed: ['EXT_texture_webp'], extensionsRequired: ['EXT_texture_webp'],
  buffers: [{ byteLength: 4 }], bufferViews: [{ buffer: 0, byteLength: 4 }], images: [{ bufferView: 0, mimeType: 'image/webp' }] }, Buffer.from('abcd'));

test('Addresses: the assets address', () => {
  assert.equal(M.clean_base(''), '');
  assert.equal(M.clean_base('https://savegarage.dev/web3d'), 'https://savegarage.dev/web3d/');
  assert.equal(M.clean_base('http://127.0.0.1:8907/web3d/'), 'http://127.0.0.1:8907/web3d/');
  for (const bad of ['http://savegarage.dev/web3d/', 'https://u:p@savegarage.dev/', 'https://savegarage.dev/?x=1', 'https://savegarage.dev/#a',
    'javascript:alert(1)', 'https://savegarage.dev/a b/', 'ftp://x/', 7]) assert.throws(() => M.clean_base(bad), Error, String(bad));
  assert.equal(M.settings({ models3d: { assetsBase: 'http://evil/' } }).assetsBase, '');
  assert.equal(M.settings({}).assetsBase, 'https://savegarage.dev/assets3d/');
  assert.equal(M.settings({ models3d: { assetsBase: '' } }).assetsBase, '');
});

test('Savit: off until the player turns it on', () => {
  for (const s of [undefined, {}, { models3d: {} }, { models3d: { on: false } }, { models3d: { on: 'yes' } }]) {
    assert.equal(M.settings(M.savitConfig(s)).assetsBase, '', JSON.stringify(s));
  }
  assert.equal(M.settings(M.savitConfig({ models3d: { on: true } })).assetsBase, M.DEFAULT_ASSETS);
  assert.equal(M.settings(M.savitConfig({ models3d: { on: true, assetsBase: 'http://localhost:8907/' } })).assetsBase, 'http://localhost:8907/');
  assert.equal(M.settings(M.savitConfig({ models3d: { on: true, assetsBase: 'http://evil/' } })).assetsBase, '');
});

test('Checks: a self-contained model passes', () => { assert.equal(M.check_glb(GOOD), true); });

test('Checks: refused models', () => {
  const cases = {
    'external image': { asset: { version: '2.0' }, images: [{ uri: 'https://example.com/a.png' }] },
    'data image': { asset: { version: '2.0' }, images: [{ uri: 'data:image/png;base64,AAAA' }] },
    'external buffer': { asset: { version: '2.0' }, buffers: [{ uri: 'model.bin', byteLength: 4 }] },
    draco: { asset: { version: '2.0' }, extensionsUsed: ['KHR_draco_mesh_compression'] },
    'KHR meshopt': { asset: { version: '2.0' }, extensionsUsed: ['KHR_meshopt_compression'] },
    basis: { asset: { version: '2.0' }, extensionsUsed: ['KHR_texture_basisu'] },
    'unknown required': { asset: { version: '2.0' }, extensionsRequired: ['EXT_something'] },
    'glTF 1': { asset: { version: '1.0' } },
  };
  for (const [why, j] of Object.entries(cases)) assert.throws(() => M.check_glb(glb(j)), M.Bad, why);
  const magic = Buffer.from(GOOD); magic.write('GLTF', 0, 'latin1');
  for (const raw of [Buffer.alloc(0), Buffer.from('glTF'), GOOD.subarray(0, -4), magic]) assert.throws(() => M.check_glb(raw), M.Bad);
  // meshopt: only for the Save Garage assets, whose decoder the page bundles
  const mo = glb({ asset: { version: '2.0' }, extensionsUsed: ['EXT_meshopt_compression'], extensionsRequired: ['EXT_meshopt_compression'] });
  assert.equal(M.check_glb(mo), true);
  assert.throws(() => M.check_glb(mo, false), M.Bad);
});

test('Checks: the bundled decoder needs no WebAssembly', () => {
  assert.ok(!fs.readFileSync(new URL('../../public/vendor/meshoptimizer/meshopt_decoder_reference.js', import.meta.url), 'utf8').includes('WebAssembly'));
});

test('Policy: the page names the assets origin only while 3D is on', () => {
  const html = fs.readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');
  const m = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  assert.ok(m, 'the page has an import map for three.js');
  const digest = crypto.createHash('sha256').update(m[1], 'utf8').digest('base64');
  const parts = (csp) => Object.fromEntries(csp.split('; ').map((p) => [p.split(' ')[0], p.slice(p.indexOf(' ') + 1)]));
  const off = parts(M.page_csp(html, M.savitConfig({})));
  assert.equal(off['script-src'], `'self' 'sha256-${digest}'`);
  assert.equal(off['connect-src'], "'self' blob:");
  assert.equal(off['img-src'], "'self' data: blob:");
  const on = parts(M.page_csp(html, M.savitConfig({ models3d: { on: true } })));
  assert.equal(on['connect-src'], "'self' blob: https://savegarage.dev");
  assert.equal(on['img-src'], "'self' data: blob: https://savegarage.dev");
  for (const p of [off, on]) { assert.ok(!JSON.stringify(p).includes('unsafe-eval')); assert.equal(p['worker-src'], "'none'"); assert.equal(p['frame-ancestors'], "'none'"); }
});

test('Policy: the import map points at the vendored three.js', () => {
  const html = fs.readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');
  const { imports } = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  assert.ok(fs.existsSync(new URL(`../../public/${imports.three}`, import.meta.url)));
  assert.ok(fs.existsSync(new URL(`../../public/${imports['three/addons/']}loaders/GLTFLoader.js`, import.meta.url)));
});

test('Policy: no inline handlers in the page', () => {
  for (const f of ['app.js', 'edit.js', 'm3d.js', 'index.html']) {
    assert.doesNotMatch(fs.readFileSync(new URL(`../../public/${f}`, import.meta.url), 'utf8'), /\son(?:click|submit|load|error|input|change)="/, f);
  }
});

// ---- the page's side (public/viewer3d.js, garage3d.js, m3d.js). viewer3d.js imports three.js by its bare name, which
// only the page's import map resolves, so its model check is read out of the file and run on its own here
const PUB = (f) => fs.readFileSync(new URL(`../../public/${f}`, import.meta.url), 'utf8');
function pageCheck() {
  const src = PUB('viewer3d.js'), a = src.indexOf('export const MAX_BYTES'), b = src.indexOf('// the files read lately');
  assert.ok(a > 0 && b > a, 'the check is where it was');
  const body = src.slice(a, b).replace(/^export /gm, '');
  return new Function(`${body}; return { checkGlb, ModelError };`)();
}
const ab = (buf) => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);

test('Page: the viewer checks a model as the server would', () => {
  const { checkGlb, ModelError } = pageCheck();
  assert.equal(checkGlb(ab(GOOD)), true);
  const refused = [{ asset: { version: '2.0' }, images: [{ uri: 'https://example.com/a.png' }] }, { asset: { version: '2.0' }, buffers: [{ uri: 'model.bin', byteLength: 4 }] },
    { asset: { version: '2.0' }, extensionsUsed: ['KHR_draco_mesh_compression'] }, { asset: { version: '2.0' }, extensionsRequired: ['EXT_something'] }, { asset: { version: '1.0' } },
    { asset: { version: '2.0' }, images: [{ mimeType: 'image/png' }] }];
  for (const j of refused) {
    assert.throws(() => checkGlb(ab(glb(j)), { meshopt: true }), ModelError, JSON.stringify(j));
    assert.throws(() => M.check_glb(glb(j)), M.Bad, JSON.stringify(j));
  }
  const mo = glb({ asset: { version: '2.0' }, extensionsUsed: ['EXT_meshopt_compression'], extensionsRequired: ['EXT_meshopt_compression'] });
  assert.equal(checkGlb(ab(mo), { meshopt: true }), true);
  assert.throws(() => checkGlb(ab(mo)), ModelError);
  assert.throws(() => checkGlb(ab(GOOD).slice(0, 20)), ModelError);
});

test('Page: the viewer loads nothing a model names, and fetches without cookies or a referrer', () => {
  const v = PUB('viewer3d.js'), m = PUB('m3d.js');
  assert.match(v, /setURLModifier\(\(u\) => \(\/\^\(blob\|data\):\/\.test\(u\) \? u : 'data:,'\)\)/);
  assert.match(v, /credentials: 'omit', referrerPolicy: 'no-referrer'/);
  assert.match(m, /credentials: 'omit', referrerPolicy: 'no-referrer'/);
  assert.doesNotMatch(v + m, /WebAssembly|new Worker|eval\(/);
  // the viewer and the index are loaded only once 3D is on: no static import of either in the page's scripts
  assert.doesNotMatch(PUB('index.html'), /viewer3d|garage3d/);
  assert.match(m, /const on = \(\) => S\.status\?\.models3d\?\.on === true/);
  assert.match(m, /if \(!on\(\)\) return false;/);
});

// a small web3d index: one car with two configurations, a mod and a livery
const BASE = 'https://savegarage.dev/assets3d/';
const CAR = {
  format: 'save-garage-web3d/1',
  vehicles: {
    '070da056': { display_name: 'Kit Car', make: 'Reynolds', body: [{ file: 'garage/070da056/body.glb', bytes: 1000 }],
      pieces: { wl: { file: 'garage/070da056/wl.glb', bytes: 10, role: 'wheel' }, hood: { file: 'garage/070da056/hood.glb', bytes: 20, role: 'switch', part: 'aaaaaaaa' },
        scoop: { file: 'garage/070da056/scoop.glb', bytes: 30, role: 'switch', part: 'bbbbbbbb' }, evil: { file: '../../x.glb', bytes: 1 }, far: { file: 'https://evil.example/x.glb', bytes: 1 } },
      palettes: [['#ff0000', '#000000', 'nope']],
      mods: { aaaaaaaa: { slot: '11111111', pieces: ['hood'], hides: [] }, bbbbbbbb: { slot: '11111111', pieces: ['scoop'], hides: ['body/hood_stock'] } },
      decals: { cccccccc: { file: 'garage/070da056/livery.glb', bytes: 5, slot: '22222222' } },
      configurations: {
        0: { paint_linear: [1, 0, 0], pieces: ['wl', 'hood', 'evil'], parts: ['aaaaaaaa'], body_hidden: [] },
        1: { colour_rgb: '#808080', pieces: ['wl', 'hood'], parts: ['aaaaaaaa', 'cccccccc'], body_hidden: ['body/door_l'], hd: { file: 'hd/garage/070da056/1.glb', bytes: 9000 } },
      } },
    nothex: { body: [{ file: 'garage/x/body.glb' }] },
  },
};

test('Page: a car of the assets index, checked', () => {
  assert.deepEqual(G.readGarage({ format: 'other' }, BASE), {});
  const cars = G.readGarage(CAR, BASE), v = cars['070da056'];
  assert.deepEqual(Object.keys(cars), ['070da056']);
  assert.equal(v.name, 'Kit Car');
  assert.deepEqual(Object.keys(v.tiers.web.pieces).sort(), ['hood', 'scoop', 'wl'], 'pieces outside the assets are dropped');
  assert.deepEqual(v.configs[0].pieces, ['wl', 'hood']);
  assert.equal(v.configs[0].paint, '#ff0000');
  assert.equal(v.configs[1].paint, G.gameColour('#808080'));
  assert.deepEqual(v.palettes, [['#ff0000', '#000000']]);
  assert.equal(G.srcOf({ file: '../x.glb' }, BASE), null);
  assert.equal(G.srcOf({ file: 'a/b.png' }, BASE), null);
  assert.equal(G.srcOf({ file: 'a/b.glb', bytes: 4 }, BASE).url, `${BASE}a/b.glb`);
  assert.equal(G.linToHex(0.5, 0.5, 0.5), '#bcbcbc');
});

test('Page: what a car loads, with its mods and its livery', () => {
  const v = G.readGarage(CAR, BASE)['070da056'];
  const urls = (a) => a.files.map((f) => `${f.role}:${f.src.url.slice(BASE.length)}`);
  const a0 = G.assemble(v, 0);
  assert.deepEqual(urls(a0), ['body:garage/070da056/body.glb', 'wheel:garage/070da056/wl.glb', 'part:garage/070da056/hood.glb']);
  assert.equal(a0.bytes, 1030);
  // the record's words pick the configuration and the mods: the scoop in place of the stock hood
  assert.equal(G.closestConfig(v, ['aaaaaaaa', 'cccccccc']), '1');
  const mods = G.modsFromWords(v, 1, ['BBBBBBBB', 'cccccccc']);
  assert.deepEqual(mods, { 11111111: 'bbbbbbbb' });
  const a1 = G.assemble(v, 1, 'web', { mods });
  assert.deepEqual(urls(a1), ['body:garage/070da056/body.glb', 'wheel:garage/070da056/wl.glb', 'part:garage/070da056/scoop.glb', 'decal:garage/070da056/livery.glb']);
  assert.deepEqual(a1.hidden, ['body/door_l', 'body/hood_stock']);
  // high detail: the configuration's own whole-car file while nothing is changed
  assert.deepEqual(urls(G.assemble(v, 1, 'hd')), ['body:hd/garage/070da056/1.glb', 'decal:garage/070da056/livery.glb']);
  assert.equal(G.assemble(v, 7), null);
  assert.deepEqual(G.swatches(v, 0), ['#ff0000', '#000000']);
});
