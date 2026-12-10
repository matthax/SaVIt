// Port of NotHGM/save-garage tests/test_garmentfamilies.py: garment families (lib/sg/garmentfamilies.mjs): every
// wardrobe garment has a family of one character and one garment model, its colours as variants with a colour name and
// a stable key; the page gets them with the catalogue; and the table is DISPLAY ONLY: nothing that checks or writes a
// save reads it (here: no lib/sg module but items.mjs imports it).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as F from '../../lib/sg/garmentfamilies.mjs';
import { data } from '../../lib/sg/data.mjs';
import { load } from './wardrobesynth.mjs';

const IC = data('itemcatalog');
const KEY = /^[LJ]:(?:[a-z]+_[mf]r1_[0-9]{3}|d[0-9a-f]{8}|i[0-9a-f]{8})(?::[0-9a-f]{8})?$/;
const WARDROBE = IC.ITEMS.filter((e) => e.l === 4 && (e.k === 'clothing' || e.k === 'piercing'));
const L = await load('items');
const run = (name, Lx, fn) => test(name, { todo: Lx.todo || false }, () => (Lx.todo ? undefined : fn(Lx.mods)));

test('every wardrobe garment has a family of its character', () => {
  for (const e of WARDROBE) {
    const f = F.family(e.id);
    assert.ok(f, e.id);
    assert.equal(f.who, { L: 'lucia', J: 'jason' }[e.c], e.id);
    assert.ok(f.items.includes(e.id), e.id);
  }
});

test('keys and variants agree', () => {
  const seen = new Set();
  for (const [k, f] of Object.entries(F.FAMILIES)) {
    assert.match(k, KEY);
    assert.equal(k[0], f[0] === 'lucia' ? 'L' : 'J', k);
    if (f[1] && !f[1].startsWith('piercinginv')) assert.equal(f[1].split('_')[1], f[0] === 'lucia' ? 'fr1' : 'mr1', k);   // one body per family
    assert.ok(f[6].length, k);
    for (const h of f[6]) {
      assert.equal(F.VARIANTS[h][0], k, h);
      assert.ok(!seen.has(h), h);
      seen.add(h);
    }
  }
  assert.deepEqual(seen, new Set(Object.keys(F.VARIANTS)));
});

test('colours', () => {
  for (const [h, v] of Object.entries(F.VARIANTS)) {
    assert.ok(['game', 'tag', 'derived', null].includes(v[2]), h);
    assert.ok(['swatch', 'preset', 'thumb', 'derived', null].includes(v[4]), h);
    if (v[3]) assert.match(v[3], /^#[0-9a-f]{6}$/, h);
    assert.ok(!(v[1] || '').includes('—'), h);
  }
  const game = Object.values(F.VARIANTS).filter((v) => v[2] === 'game').length;
  assert.ok(game > 4500);                                       // the game names most colours itself
});

test('the game groups a style and its colours', () => {
  const f = F.family('d63d6549');
  assert.equal(f.key, 'J:glovessports_mr1_001:c863fccc');
  assert.equal(f.name, 'Mayhem Racing Gloves');
  for (const h of ['d63d6549', '994934ad', 'be0ca13f']) assert.ok(f.items.includes(h));
  assert.equal(F.family('51a1206f').key, 'L:glovessports_fr1_001:c863fccc');
  assert.equal(F.family(0x51a1206f).key, 'L:glovessports_fr1_001:c863fccc');   // int or hex
  assert.equal(F.family('12345678'), null);
  const crop = Object.keys(F.FAMILIES).filter((k) => k.startsWith('L:tshirtcrop_fr1_010:'));
  assert.ok(crop.length > 10);
});

test('fingerless and sleeves', () => {
  const fl = Object.entries(F.FAMILIES).filter(([, f]) => f[5].includes('fingerless')).map(([k]) => k).sort();
  assert.deepEqual(fl, ['J:glovestactical_mr1_000', 'L:glovestactical_fr1_000']);
  assert.deepEqual(F.FAMILIES['L:glovestactical_fr1_000'][6], ['4615f86c', 'e91b96f1']);
  const words = new Set(Object.values(F.FAMILIES).flatMap((f) => f[5]));
  assert.deepEqual(words, new Set(['fingerless', 'long sleeves', 'short sleeves', 'sleeveless']));
});

test('for_page: keys sorted, every variant once, its family index', () => {
  const p = F.for_page();
  assert.deepEqual(p.keys, Object.keys(F.FAMILIES).sort());
  assert.equal(p.fams.length, p.keys.length);
  assert.deepEqual(new Set(Object.keys(p.vars)), new Set(Object.keys(F.VARIANTS)));
  for (const [h, v] of Object.entries(p.vars)) {
    assert.equal(p.keys[v[0]], F.VARIANTS[h][0], h);
    assert.ok(['g', 't', 'd', null].includes(v[2]), h);
  }
});

run('the page gets them', L, ({ items }) => {
  const p = items.catalog().families;
  assert.equal(p.keys.length, Object.keys(F.FAMILIES).length);
  assert.equal(p.fams.length, p.keys.length);
  assert.deepEqual(new Set(Object.keys(p.vars)), new Set(Object.keys(F.VARIANTS)));
  for (const [h, v] of Object.entries(p.vars).slice(0, 200)) {
    assert.equal(p.keys[v[0]], F.VARIANTS[h][0]);
    assert.ok(['g', 't', 'd', null].includes(v[2]));
  }
});

// DisplayOnly: the Python test reads the engine's source; here the lib/sg modules': none but items.mjs (and the
// module itself) names it.
test('only the catalogue view reads it', () => {
  const dir = new URL('../../lib/sg/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.mjs'))) {
    if (f === 'garmentfamilies.mjs' || f === 'items.mjs') continue;
    assert.ok(!fs.readFileSync(new URL(f, dir), 'utf8').includes('garmentfamilies'), f);
  }
});
