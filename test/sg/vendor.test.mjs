// The third-party files the page's 3D views load (public/vendor) are the official releases, unmodified: each file's
// SHA-256 is the one public/vendor/README.md lists, which was checked against jsDelivr's published hashes for
// three@0.170.0 and meshoptimizer@1.3.0. A changed or extra file fails here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const DIR = fileURLToPath(new URL('../../public/vendor/', import.meta.url));
const listed = new Map([...fs.readFileSync(path.join(DIR, 'README.md'), 'utf8').matchAll(/^\| `([0-9a-f]{64})` \| `([^`]+)` \|$/gm)].map((m) => [m[2], m[1]]));
function* files(dir, rel = '') {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) yield* files(path.join(dir, e.name), r); else if (r !== 'README.md') yield r;
  }
}

test('vendor: every file is listed with its hash, and matches it', () => {
  const found = [...files(DIR)].sort();
  assert.deepEqual(found, [...listed.keys()].sort());
  for (const f of found) assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(DIR, f))).digest('hex'), listed.get(f), f);
});

test('vendor: the official hashes of the main files', () => {
  // jsDelivr's SHA-256 for the npm releases, written here by hand so the README can't drift with the files
  assert.equal(listed.get('three/build/three.module.min.js'), '08fd7545d13d2c7fb65ab691530a802dafefd638596501854f267d0fb13c39e7');
  assert.equal(listed.get('three/examples/jsm/loaders/GLTFLoader.js'), '45139faddd5aaf48ed2d62203d976e5cbd703db1a592de40527f9f6cf58abd44');
  assert.equal(listed.get('three/examples/jsm/controls/OrbitControls.js'), '80efaadea4f8a636a65fb0bd08bfef62f3d93a0bb94e2e7500f23176c5c07f4e');
  assert.equal(listed.get('meshoptimizer/meshopt_decoder_reference.js'), '207f64595be3d5d0c0d728a981673c3fee8b4d9e671341831d556485d96de8dc');
});
