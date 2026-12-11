// Port of NotHGM/save-garage tests/test_npc_garments.py (1.52.0, other characters' clothes): "Worn by other characters"
// only ever offers catalogue wardrobe items the character can own (npcgarments, display only), written by items.apply
// like any garment; Lucia's Chapter 1 light blue crop top, which can't be owned, comes as the game's own outfit
// (outfitdata, src 'game'); the five swapped looks' pieces are never offered. The checks of save-garage's page
// (ui/app.js) are left out: SaVIt's page is its own. The Python adds the garment through savedit.apply (a later port),
// which hands the 'items' choice to items.apply: here items.apply directly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';

const N = data('npcgarments'), D = data('outfitdata');
const CAT = Object.fromEntries(data('itemcatalog').ITEMS.map((e) => [e.id, e]));
const DROPPED = new Set(data('garmentdrops').DROPPED.map((h) => parseInt(h, 16)));
const run = (name, L, fn) => test(name, { todo: L.todo || false }, () => (L.todo ? undefined : fn(L.mods)));
const LI = await T.load('items');

test('only ownable catalogue garments', () => {
  assert.ok(Object.keys(N.WORN_BY).length);
  for (const table of [N.WORN_BY, N.SAME_MODEL]) {
    for (const [h, who] of Object.entries(table)) {
      const e = CAT[h];
      assert.ok(e, h);
      assert.equal(e.l, 4, h);                                   // a wardrobe-list garment, owned like a bought one
      assert.ok(!DROPPED.has(parseInt(h, 16)), h);
      assert.ok(who.length && who.every((w) => typeof w === 'string' && w), h);
    }
  }
  assert.ok(!Object.keys(N.WORN_BY).some((h) => h in N.SAME_MODEL));
});

test('the characters body matches the item', () => {
  for (const [h, who] of Object.entries(N.WORN_BY)) for (const w of who) assert.ok(CAT[h].c.includes(N.PEOPLE[w]), `${h} ${w}`);
});

test('counts say what isnt offered', () => {
  assert.deepEqual(new Set(Object.keys(N.COUNTS)), new Set(['exact', 'model', 'none']));
  assert.ok(N.COUNTS.none > 0);
});

run('catalog marks them for the page', LI, ({ items }) => {
  const shown = Object.fromEntries(items.catalog().items.map((e) => [e.id, e]));
  const h = Object.keys(N.WORN_BY)[0];
  assert.deepEqual(shown[h].wb, N.WORN_BY[h]);
  const m = Object.keys(N.SAME_MODEL)[0];
  assert.deepEqual(shown[m].wm, N.SAME_MODEL[m]);
  assert.ok(!('wb' in CAT[h]));                                  // the catalogue itself is left as it is
});

run('added with the usual writer', LI, ({ items }) => {
  const h = Object.keys(N.WORN_BY).find((x) => CAT[x].c.includes('L') && !CAT[x].tg.includes('story'));
  const b = T.save({ lucia_owned: T.OWN });
  const [out, log] = items.apply(b, { add: [{ owner: 'lucia', item: h }] });
  assert.ok(log.some((l) => l.what === 'items' && l.to === 1));
  const lucia = items.read(out).characters.find((c) => c.key === 'lucia');
  assert.ok(lucia.have.includes(h));
});

test('Chapter 1 top: the blue crop top is named', () => {
  assert.equal(data('garmentnames').LABELS['936336fd'][0], 'Light blue crop top (Chapter 1 look)');
});

test('Chapter 1 top: it comes as the games own outfits', () => {
  const rows = Object.fromEntries(D.OUTFITS.filter((o) => ['93b26265', 'f9f1502a'].includes(o.gameOutfit)).map((o) => [o.id, o]));
  assert.deepEqual(new Set(Object.keys(rows)), new Set(['l-ch1-blue-crop-jeans-game', 'l-ch1-blue-crop-shorts-game']));
  for (const o of Object.values(rows)) {
    assert.deepEqual([o.who, o.src, o.label], ['lucia', 'game', '97628e9f']);
    assert.ok(o.tested);
    assert.ok(o.kits.map(([g]) => g).includes('936336fd'));
  }
  assert.ok(DROPPED.has(0x936336fd));                           // the PS5 dropped it from the wardrobe
  assert.ok(!('936336fd' in CAT));                              // and the catalogue doesn't offer it
});

test('swapped looks: four looks and their pieces', () => {
  assert.deepEqual(N.SWAPPED_LOOKS.map((l) => l[0]), ["Andy's look", "Valentina's look", "Vicki's look", "Vicki's beach look", 'Beach look (ambient)']);
  assert.equal(new Set(N.SWAPPED_LOOKS.flatMap((l) => l[2].map((p) => p[0]))).size, 30);
});

test('swapped looks: no piece is owned or offered', () => {
  for (const [, , rows] of N.SWAPPED_LOOKS) {
    for (const [g, , inCat, alts] of rows) {
      assert.ok(!inCat, g);
      assert.ok(!(g in CAT), g);
      assert.ok(!(g in N.WORN_BY), g);
      assert.ok(!(g in N.SAME_MODEL), g);
      for (const a of alts) {                                      // the shops' colours of the same model: Lucia's items
        assert.ok(CAT[a].c.includes('L'), a);
        assert.equal(CAT[a].l, 4, a);
      }
    }
  }
});

test('swapped looks: no ready-made outfit holds them outside the games own', () => {
  const pieces = new Set(N.SWAPPED_LOOKS.flatMap((l) => l[2].map((p) => p[0])));
  for (const o of D.OUTFITS) if (o.kits.some(([g]) => pieces.has(g))) assert.ok(['both', 'game'].includes(o.src), o.id);
});

test('swapped looks: offered alternatives', () => {
  const andy = Object.fromEntries(N.SWAPPED_LOOKS[0][2].map((p) => [p[0], p[3]]));
  assert.equal(andy.cc8f05f5.length, 4);
  const vicki = Object.fromEntries(N.SWAPPED_LOOKS[2][2].map((p) => [p[0], p[3]]));
  assert.ok(vicki['2bef8f94'].includes('0ecebfac'));
  const beach = Object.fromEntries(N.SWAPPED_LOOKS[4][2].map((p) => [p[0], [p[1], p[3]]]));
  assert.deepEqual(beach['67af8a89'], ['shoessandals_fr1_001', []]);
  assert.ok(beach['8b902ec1'][1].includes('8190efb9'));
});
