// lib/sg/garments.mjs (and the garmentdata table): port of save-garage tests/test_garments.py. Every name found by
// hashing hashes to its garment, the StateName words hash to their states, the priority garments read as the research
// found them, candidates are never shown as a garment's own model, and nothing in it reaches the tables that decide what
// an edit writes. Its Route class (GET /api/garments through app.py) is not ported: Savit has no app.py; build() is what
// that route returns, and the tests here call it.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import { data } from '../../lib/sg/data.mjs';
import { load } from './wardrobesynth.mjs';

const { mods: { garments: GM, equip, items }, todo } = await load('garments', 'equip', 'items');
const PATTERN = /^garment_s01_([a-z]+)_((?:m|f)[a-z]?[0-9])_([0-9]{3})_([0-9]{3})$/;
const G = data('garmentdata'), D = data('outfitdata');

// ---------------------------------------------------------------- Names
test('every found name hashes to its garment', () => {
  assert.ok(Object.keys(G.FOUND).length > 400);
  for (const [h, [name, grade]] of Object.entries(G.FOUND)) {
    assert.equal(fl.hexid(fl.joaat(name)), h, name);
    assert.match(name, PATTERN);
    assert.ok(['family', 'single'].includes(grade));
  }
});

test('found names are new', () => {
  // the search only names what nothing else named: no clash with the catalogue or the bundled outfits' names
  const cat = new Set(data('itemcatalog').ITEMS.filter((e) => e.n).map((e) => e.id));
  assert.equal(Object.keys(G.FOUND).filter((h) => cat.has(h)).length, 0);
  assert.equal(Object.keys(G.FOUND).filter((h) => Object.hasOwn(D.NAMES, h)).length, 0);
});

test('state words', { todo }, () => {
  for (const [h, w] of Object.entries(GM.STATES_())) assert.equal(fl.hexid(fl.joaat(w)), h);
  assert.equal(GM.STATES_()['44e21c90'], 'base');
  assert.equal(GM.STATES_()['9ed83011'], 'hooddown');
});

test('type words cover every name', { todo }, () => {
  const types = GM._types();
  for (const [name] of Object.values(G.FOUND)) assert.ok(Object.hasOwn(types, PATTERN.exec(name)[1]), name);
});

test('no links to other sites', () => {
  // 1.51.0: 3D comes from Save Garage's own models only; no GTA VI Explorer page addresses are bundled
  assert.ok(!('LINKS' in G) && !('OUTFIT_LINKS' in G));
});

// ---------------------------------------------------------------- Priority
let built, byId;
const B = () => { built ??= GM.build(); byId ??= Object.fromEntries(built.garments.map((g) => [g.id, g])); return [built, byId]; };

test('ids unique', { todo }, () => {
  const [b, g] = B();
  assert.equal(Object.keys(g).length, b.garments.length);
});

test('fishnets', { todo }, () => {
  const g = B()[1]['5d61ba5b'];
  assert.equal(g.name, 'garment_s01_basebottomstights_fr1_002_001');
  assert.deepEqual([g.label, g.grade, g.who, g.cat], ['Fishnet stockings', 'confirmed', ['lucia'], 'underwear']);
});

test('mission pieces named', { todo }, () => {
  const g = B()[1];
  assert.equal(g['4df03376'].name, 'garment_s01_shoessneakers_fr1_050_012');
  assert.equal(g.ba4d4518.name, 'garment_s01_wrapbandana_fr1_000_001');
  assert.equal(g.d63d6549.name, 'garment_s01_glovessports_mr1_001_002');
  assert.equal(g.ba4d4518.inCatalogue, false);
});

test('pieces that hide an outfit are marked', { todo }, () => {
  const by = Object.fromEntries(GM.build().garments.map((g) => [g.id, g]));
  for (const [who, x] of Object.entries(equip.HIDES)) for (const g of x.keys()) assert.ok(by[fl.hexid(g)].hidesOutfit.includes(who));
  assert.deepEqual(by.d63d6549.hidesOutfit, ['jason']);
  assert.ok(!('hidesOutfit' in by['51a1206f']));                 // Lucia's gloves: nothing seen
});

test('costume pieces', { todo }, () => {
  const g = B()[1];
  const bag = g.bb95c020;
  assert.deepEqual([bag.label, bag.grade, bag.cat], ['Yellow waist bag', 'ps5', 'costume']);
  assert.deepEqual(bag.outfits, ['j-fefd631d', 'l-b8a05664']);
  assert.deepEqual(bag.who, ['lucia', 'jason']);
  for (const h of ['fc317d49', 'bdfb6b05', 'e91b96f1', '5fbc5b9f', '8175868d', '5981b546', 'fe941ccf', '11a1bdcf']) {
    const x = g[h];
    assert.equal(x.cat, 'costume', h);
    if (h === 'fe941ccf') assert.deepEqual([x.name, x.nameFrom], ['garment_tapepasties_fr1_002_002_001', 'outfits']);   // named in 1.49.0
    else assert.ok(!('name' in x), h);                            // unnamed: nothing pretends otherwise
    if (['fc317d49', 'bdfb6b05', 'e91b96f1', '5fbc5b9f', '5981b546', '11a1bdcf'].includes(h)) assert.equal(x.grade, 'ps5', h);   // seen on a PS5
    else {                                                        // no reading at all: no grade, the generic label
      assert.ok(!('grade' in x), h);
      assert.equal(x.label, 'Costume piece', h);
    }
  }
  assert.deepEqual(g['8175868d'].states, ['9a169951']);
  assert.deepEqual(['bdfb6b05', 'fc317d49', 'e91b96f1'].map((h) => g[h].label), ['Cape', 'Black gloves', 'Black gloves']);
  assert.deepEqual(['03b49e0f', 'ccffceef', 'd047460f'].map((h) => g[h].grade), ['ps5', 'ps5', 'ps5']);   // the second PS5 test
  for (const h of ['4efa7dce', '5599fb5b', 'fffc9516']) {        // a guessed label is marked as a guess
    assert.equal(g[h].grade, 'candidate', h);
    assert.ok(g[h].label.includes('(likely)'), h);
  }
});

test('every bundled outfit garment listed', { todo }, () => {
  const [b, g] = B();
  for (const o of b.outfits) for (const [k] of o.kits) { assert.ok(g[k], k); assert.ok(g[k].outfits.includes(o.id)); }
});

test('categories', { todo }, () => {
  const [b] = B();
  for (const g of b.garments) assert.ok(b.categories.includes(g.cat), g.cat);
});

test('no pictures in the garments', { todo }, () => {
  const [b] = B();
  assert.doesNotMatch(JSON.stringify(b), /\.glb\b/);
  assert.doesNotMatch(JSON.stringify(b.garments), /\.(?:webp|png|jpe?g|glb)\b/);
  assert.ok(!('explorer' in b));
  assert.ok(!JSON.stringify(b).includes('six.mics.dev'));
});

test('info: one garment as build lists it', { todo }, () => {
  assert.equal(GM.info('5d61ba5b').label, 'Fishnet stockings');
  assert.equal(GM.info(0x5d61ba5b).id, '5d61ba5b');
  assert.equal(GM.info('0x00000001'), null);
});

// ---------------------------------------------------------------- EngineUntouched
test('new names stay out of the write side', { todo }, () => {
  assert.deepEqual(new Set(equip.EXTRA_NAMES.keys()), new Set([fl.joaat('garment_s01_glovessports_fr1_001_001'), fl.joaat('garment_s01_glovessports_mr1_001_002')]));
  for (const h of ['bb95c020', 'fc317d49', 'bdfb6b05', 'e91b96f1', 'ba4d4518', '4df03376']) {
    assert.ok(!items.ITEMS.has(parseInt(h, 16)), h);
    assert.ok(!Object.hasOwn(D.NAMES, h), h);
  }
});
