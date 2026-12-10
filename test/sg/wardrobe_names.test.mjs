// Port of NotHGM/save-garage tests/test_wardrobe_names.py (1.52.0): every garment, outfit and hair kit the wardrobe views
// show has a readable name, the game's own wherever the game has one, never a raw hash, an internal id or "Unknown"; and
// every garment and cosmetic of the game's item database is in the catalogue or named as not offered
// (gamewardrobeitems). The generator check (tools/gen_itemdbwardrobe.py on the owner's game files) is save-garage's
// tooling and isn't run. The hair names need storyhair and hairdata, the mission title label outfiteditor (later
// ports): todo until then.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as GA from '../../lib/sg/gamenames.mjs';
import * as GN from '../../lib/sg/garmentnames.mjs';
import * as itemnames from '../../lib/sg/itemnames.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';

const IC = data('itemcatalog'), D = data('outfitdata'), GW = data('gamewardrobeitems');
const GEAR = ['weapon', 'weapon_kit', 'attachment', 'camo', 'finish'];
const WARDROBE = IC.ITEMS.filter((e) => !GEAR.includes(e.k));
const BY_ID = new Map(WARDROBE.map((e) => [e.id, e]));
const PIECES = [...new Set(D.OUTFITS.filter((o) => !o.story).flatMap((o) => o.kits.map(([g]) => g)))].sort();
const RAW = /(^|\s)(0x)?[0-9a-fA-F]{8}($|\s)|garment_|groom_|cosmetic_s01_|phone_mod_|\bunknown\b/i;
// Items the game names nowhere: Save Garage's own plain description (src 'described', 1.52.0).
const DESCRIBED = {
  '1b3fcbdd': 'makeup from an edited save', '5549e0bc': 'makeup from an edited save',
  '8d8ecee5': 'makeup from an edited save', '9f50f269': 'makeup from an edited save',
  '176b1b7d': 'phone wallpaper an award gives', ac16f4d6: 'phone wallpaper an award gives',
  e78d82f5: 'underwear from an edited save',
};
// Bundled saved outfits under the game's generic "Outfit" name (cbe62f7c)
const GENERIC_OUTFITS = new Set(['j-e251a9c6-m', 'j-fd375f91-m', 'l-e251a9c6-m']);
const run = (name, L, fn) => test(name, { todo: L.todo || false }, () => (L.todo ? undefined : fn(L.mods)));
const gameName = (h) => BY_ID.get(h)?.t || GA.text(h) || itemnames.ITEM_LABELS.get(parseInt(h, 16)) || null;

test('every garment and outfit piece reads as a name', () => {
  for (const h of [...WARDROBE.map((e) => e.id), ...PIECES]) {
    const p = GN.parts(h);
    assert.ok(p, h);
    assert.doesNotMatch(p[0], RAW, h);
    assert.doesNotMatch(GN.label(h), RAW, h);
    assert.ok(!GN.label(h).includes('—'), h);
  }
});

test('nothing is known by its kind alone', () => {
  const kind = [...WARDROBE.map((e) => e.id), ...PIECES].filter((h) => GN.parts(h)[4] === 'kind');
  assert.deepEqual(kind, []);
  const described = new Set(WARDROBE.filter((e) => GN.parts(e.id)[4] === 'described').map((e) => e.id));
  assert.deepEqual(described, new Set(Object.keys(DESCRIBED)));
  for (const h of Object.keys(DESCRIBED)) {
    assert.equal(gameName(h), null, h);                            // the game has no name for it
    assert.ok(GN.parts(h)[0].includes('no name in the game'), h);
  }
});

test('the games name wins wherever it has one', () => {
  for (const h of [...WARDROBE.map((e) => e.id), ...PIECES]) {
    const g = gameName(h);
    if (g) {
      assert.equal(GN.parts(h)[4], 'game', h);
      assert.ok(GN.parts(h)[0].startsWith(g.split(' (')[0]), h);
    }
  }
});

test('a name that isnt the games is for an item the game doesnt name', () => {
  for (const h of [...WARDROBE.map((e) => e.id), ...PIECES]) if (!['game', 'model'].includes(GN.parts(h)[4])) assert.equal(gameName(h), null, h);
});

test('colourways from the games text', () => {
  const shown = Object.keys(GA.COLOURWAYS).filter((h) => GN.parts(h));
  assert.ok(shown.length >= 20);
  for (const h of shown) assert.ok(GN.parts(h)[0].endsWith(`(${GA.colourway(h)})`), h);
  assert.equal(GN.parts('0e4ce3c3')[0], 'Dress trousers (Black Satin)');
});

test('costume pieces named by their garment model', () => {
  assert.deepEqual([GN.parts('984fa1ba')[0], GN.parts('984fa1ba')[4]], ['Tactical Cargos', 'model']);
  assert.deepEqual([GN.parts('e3c07ceb')[0], GN.parts('e3c07ceb')[4]], ['Bathrobe', 'game']);
});

test('counts', () => {
  assert.ok(WARDROBE.filter((e) => GN.parts(e.id)[4] === 'game').length >= 5112);
  assert.ok(PIECES.filter((g) => ['game', 'model'].includes(GN.parts(g)[4])).length >= 72);
});

test('complete: every game wardrobe item is in the catalogue or not offered', () => {
  const cat = new Set(IC.ITEMS.map((e) => e.id));
  assert.deepEqual(GW.GAME_ITEMS.filter((h) => !cat.has(h) && !(h in GW.NOT_OFFERED)).sort(), []);
  assert.deepEqual(Object.keys(GW.NOT_OFFERED).filter((h) => cat.has(h)), []);
  assert.ok(GW.GAME_ITEMS.length > 6000);
  assert.equal(new Set(GW.GAME_ITEMS).size, GW.GAME_ITEMS.length);
});

test('complete: not offered items have a reason and a name where the game has one', () => {
  for (const [h, [name, kind, , why]] of Object.entries(GW.NOT_OFFERED)) {
    assert.ok(['garment', 'cosmetic'].includes(kind), h);
    assert.ok(why && !why.includes('—'), h);
    if (name) assert.doesNotMatch(name, RAW, h);
    else assert.equal(why, "no name in the game's text", h);
  }
});

run('complete: item database rows are offered one at a time', await T.load('items'), ({ items }) => {
  const rows = IC.ITEMS.filter((e) => e.tg.includes('itemdb'));
  assert.ok(rows.length > 500);
  for (const e of rows) {
    assert.deepEqual(e.tg, ['itemdb'], e.id);
    assert.ok(['L', 'J'].includes(e.c), e.id);
    assert.equal(GN.parts(e.id)[4], 'game', e.id);
  }
  const ids = new Set(rows.map((e) => e.id));
  for (const who of ['lucia', 'jason']) assert.ok(!items.clothing_ids(who).some((h) => ids.has(h)));   // not in the bulk unlocks
  assert.ok('itemdb' in IC.TAGS);
});

run('outfits: every bundled outfit has its name', await T.load('outfits'), ({ outfits: O }) => {
  const names = (h) => (O.LABEL_NAMES instanceof Map ? O.LABEL_NAMES.get(h) : O.LABEL_NAMES[h]);
  for (const o of D.OUTFITS) {
    if (GENERIC_OUTFITS.has(o.id) || (o.story && o.label === 'cbe62f7c')) {
      assert.equal(o.label, 'cbe62f7c', o.id);
      assert.equal(O.label_name(parseInt(o.label, 16)), 'Outfit', o.id);
    } else {
      assert.ok(o.name, o.id);
      assert.equal(O.label_name(parseInt(o.label, 16)), names(parseInt(o.label, 16)), o.id);
    }
  }
});

run('outfits: the outfit editor names a mission title label', await T.load('outfits', 'outfiteditor', 'gamelabels'), ({ outfits: O, outfiteditor: X, gamelabels }) => {
  const bundled = new Set([...(X.BUNDLED_LABELS instanceof Map ? X.BUNDLED_LABELS.keys() : Object.keys(X.BUNDLED_LABELS))].map(Number));
  const [h, title] = Object.entries(gamelabels.OWNER_LABELS).map(([k, v]) => [Number(k), v]).find(([k]) => !bundled.has(k));
  assert.equal(O.label_name(h), title);
});

run('hair: every hair kit has a name and the games wins', await T.load('storyhair'), ({ storyhair: H }) => {
  const hairdata = data('hairdata');
  const story = new Set(H.STYLES.map(([i]) => parseInt(i, 16)));
  let named = 0;
  for (const h of [...hairdata.STYLES, ...hairdata.COLOURS].map((x) => (typeof x === 'string' ? parseInt(x, 16) : x))) {
    const n = H.name(h);
    assert.ok(n && !RAW.test(n), String(h));
    if (!story.has(h) && GA.text(h)) { assert.equal(n, GA.text(h)); named++; }
  }
  assert.ok(named >= 280);
});
