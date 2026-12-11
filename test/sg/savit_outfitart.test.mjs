// SaVIt's outfit photos (lib/outfitart.mjs, Save Garage's outfit-art rules): an image is taken by its bytes, under a
// plain key, in its own folder, and nothing outside that folder is ever read, written or removed. In a temp folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { outfitArt, sniff, MAX } from '../../lib/outfitart.mjs';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(24, 1)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(24, 2)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(24, 3)]);
const fresh = () => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'savit-art-')); return [root, outfitArt(path.join(root, 'outfit-art'))]; };
const code = (fn) => { try { fn(); } catch (e) { return e.message; } return null; };

test('the kind comes from the first bytes', () => {
  assert.deepEqual([sniff(PNG), sniff(JPG), sniff(WEBP)], ['.png', '.jpg', '.webp']);
  assert.equal(sniff(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
  assert.equal(sniff(Buffer.from('GIF89a......')), null);
  assert.equal(sniff(Buffer.alloc(4)), null);
});

test('save, list, read back, replace and remove', () => {
  const [root, A] = fresh();
  assert.deepEqual(A.manifest(), { items: {} });                    // no folder yet
  let m = A.save('Lucia-6D89BEDC', PNG);                            // keys are lower-cased
  assert.match(m.items['lucia-6d89bedc'], /^\/api\/outfit-art\/file\/lucia-6d89bedc\.png\?m=\d+$/);
  assert.deepEqual(A.file('lucia-6d89bedc.png'), { type: 'image/png', buf: PNG });
  m = A.save('lucia-6d89bedc', WEBP);                               // another kind under the same key replaces it
  assert.deepEqual(fs.readdirSync(A.dir), ['lucia-6d89bedc.webp']);
  assert.equal(A.file('lucia-6d89bedc.png'), null);
  assert.ok(m.items['lucia-6d89bedc'].includes('.webp'));
  A.save('jason-563e915a', JPG);
  assert.deepEqual(Object.keys(A.manifest().items).sort(), ['jason-563e915a', 'lucia-6d89bedc']);
  assert.deepEqual(Object.keys(A.remove('lucia-6d89bedc').items), ['jason-563e915a']);
  assert.deepEqual(A.remove('nothing-here').items, A.manifest().items);   // removing what isn't there is fine
  fs.rmSync(root, { recursive: true, force: true });
});

test('refused: not an image, too big, a bad key', () => {
  const [root, A] = fresh();
  assert.equal(code(() => A.save('lucia-1', Buffer.from('<svg onload="x"></svg>............'))), 'bad_image');
  assert.equal(code(() => A.save('lucia-1', Buffer.alloc(0))), 'bad_image');
  assert.equal(code(() => A.save('lucia-1', Buffer.concat([PNG, Buffer.alloc(MAX)]))), 'bad_image');
  for (const k of ['', '../x', '..', 'a/b', 'a\\b', 'x.png', '-lead', 'a'.repeat(65), 'with space']) assert.equal(code(() => A.save(k, PNG)), 'bad_key', k);
  assert.equal(code(() => A.remove('../vault')), 'bad_key');
  assert.ok(!fs.existsSync(A.dir) || fs.readdirSync(A.dir).length === 0);
  fs.rmSync(root, { recursive: true, force: true });
});

test('only its own images are served or listed', () => {
  const [root, A] = fresh();
  A.save('lucia-1', PNG);
  fs.writeFileSync(path.join(root, 'secret.png'), PNG);             // next to the folder, not in it
  fs.writeFileSync(path.join(A.dir, 'fake.png'), 'not a png at all, just text');
  fs.writeFileSync(path.join(A.dir, 'wrong.jpg'), PNG);             // a PNG under a .jpg name
  fs.writeFileSync(path.join(A.dir, 'notes.txt'), 'hello');
  for (const n of ['../secret.png', '..%2Fsecret.png', 'fake.png', 'wrong.jpg', 'notes.txt', 'LUCIA-1.PNG', '', null]) assert.equal(A.file(n), null, String(n));
  assert.ok(A.file('lucia-1.png'));
  assert.deepEqual(Object.keys(A.manifest().items), ['lucia-1']);  // listed and served only when the bytes agree with the name
  fs.rmSync(root, { recursive: true, force: true });
});
