// Port of NotHGM/save-garage tests/test_items_156.py: items players asked for in 1.56.0 that come as display data or
// notes, not as new rows: Vicki's dancer boots for Lucia and Billy's white racing boots for Jason as try-on pieces
// (tryonpieces BOOTS PLAYERS ASKED FOR, GitHub #184), readable names for the night vision goggles and the Headliners
// "SECURITY" T-shirt (garments.EVIDENCE), the tattoo count limits (tattoos.py) and the Outfit editor's armour tip
// (outfits.py ARMOUR TIP). Left out: the names in every language (garmentnames_i18n, out of scope), the page's own text
// (save-garage's ui/app.js and translations), and the tattoo read of one of the save-garage owner's saves (a file on
// that machine). The edit checks need outfiteditor, the tattoo limits tattoos (later ports): todo until then.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../../lib/sg/garmentfamilies.mjs';
import * as GN from '../../lib/sg/garmentnames.mjs';
import * as tryonpieces from '../../lib/sg/tryonpieces.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';

const GAME_ITEMS = new Set(data('gamewardrobeitems').GAME_ITEMS);
const DROPPED = new Set(data('garmentdrops').DROPPED.map((h) => parseInt(h, 16)));
const npcgarments = data('npcgarments');
const BOOTS = { b9871841: ['lucia', 'bootscombat_fr1_003'], fb74931b: ['lucia', 'bootscombat_fr1_002'], '87eaf5ef': ['jason', 'bootsmotorcross_mr1_000'] };
const NVG = { '94cb20e2': 'jason', a6e45ac6: 'lucia' };
const TEE = { '0ba2a683': 'lucia', '37291f24': 'jason' };
const EMPTY = '563e915a';
const run = (name, L, fn) => test(name, { todo: L.todo || false }, () => (L.todo ? undefined : fn(L.mods)));
const lazy = (mod, name) => (typeof mod[`${name}_`] === 'function' ? mod[`${name}_`]() : mod[name]);
function edit(who, kits, allow = null) {
  const target = { kits, label: 'cbe62f7c' };
  if (allow !== null) target.allowUnwritten = allow;
  return { outfitEditor: { [who]: { slots: { [EMPTY]: target } } } };
}

test('boots: try-on pieces for their body', () => {
  for (const [h, [who, model]] of Object.entries(BOOTS)) {
    const p = tryonpieces.BY_ID[h];
    assert.deepEqual([p.who, p.model, p.cat, p.state], [who, model, 'shoes', tryonpieces.BASE], h);
    assert.equal(tryonpieces.try_on()[h].who, who);
    assert.ok(!GAME_ITEMS.has(h), h);                                // not in the game's item database
    assert.ok(!DROPPED.has(parseInt(h, 16)), h);
    assert.equal(GN.label(h), p.name, h);
    assert.ok(tryonpieces.note(p).includes('may not stay on'), h);
  }
});

run('boots: in items.TRY_ON, never a wardrobe item, a note on the page', await T.load('items', 'garments'), ({ items, garments }) => {
  for (const [h, [who]] of Object.entries(BOOTS)) {
    assert.equal(lazy(items, 'TRY_ON')[h].who, who, h);
    assert.ok(!items.ITEMS.has(parseInt(h, 16)), h);
    assert.ok(garments.info(h).note.includes('may not stay on'), h);
  }
});

test('boots: Vickis boots are the screenshots', () => {
  const look = npcgarments.SWAPPED_LOOKS.find((x) => x[0] === "Vicki's beach look");
  assert.ok(look[2].map((x) => x[0]).includes('b9871841'));
  for (const h of ['b9871841', 'fb74931b']) {
    assert.ok(tryonpieces.BY_ID[h].words.includes('vicki'), h);
    assert.ok(tryonpieces.BY_ID[h].worn.includes('Vicki'), h);
    assert.ok(tryonpieces.BY_ID[h].drawable.includes('_sh_'), h);
  }
});

test('boots: Billys boots join Jasons motocross boots', () => {
  const f = F.family('87eaf5ef');
  assert.equal(f.key, 'J:bootsmotorcross_mr1_000:669806ce');
  assert.deepEqual(f.items.slice(0, 3), ['f4a482a5', '52473de9', '870b4320']);   // the catalogue's colours stay first
  assert.ok(f.items.includes('87eaf5ef'));
  assert.equal(F.family('f4a482a5').key, f.key);
  assert.ok(tryonpieces.BY_ID['87eaf5ef'].words.includes('billy'));
});

run('boots: written only with the outfits allow and on its character', await T.load('outfiteditor'), ({ outfiteditor: X }) => {
  const b = T.save();
  for (const [h, [who]] of Object.entries(BOOTS)) {
    const other = who === 'lucia' ? 'jason' : 'lucia', kits = [[h, tryonpieces.BASE]];
    const pieces = (w, allow) => X.check_pieces(b, edit(w, kits, allow).outfitEditor)[w][EMPTY][h];
    assert.deepEqual(pieces(who, null), ['unverified_garment']);
    assert.deepEqual(pieces(who, true), ['unwritten_garment']);
    assert.deepEqual(pieces(other, true), ['not_compatible']);
    const [out, log] = X.apply(b, edit(who, kits, true).outfitEditor);   // savedit.apply's outfitEditor part
    const c = X.read(out).characters.find((x) => x.key === who);
    assert.deepEqual(c.slots.find((s) => s.slot === EMPTY).kits.map((k) => k.id), [h]);
    assert.deepEqual(log.filter((x) => x.what === 'items'), []);
  }
});

test('names: night vision goggles', () => {
  for (const [h, who] of Object.entries(NVG)) {
    assert.deepEqual(GN.LABELS[h], ['Bird in the Hand night vision goggles (costume)', null, null, null, 'tested'], h);
    assert.equal(F.family(h).model, `gogglestactical_${who === 'jason' ? 'mr1' : 'fr1'}_001`, h);
  }
});
run('names: night vision goggles, evidence and outfits', await T.load('items', 'garments'), ({ items, garments }) => {
  for (const h of Object.keys(NVG)) {
    assert.equal(lazy(garments, 'EVIDENCE')[h].label, GN.LABELS[h][0], h);
    assert.ok(lazy(items, 'ONLY_IN')[h].in.includes('Bird in the Hand'), h);
  }
});

test('names: Headliners T-shirt', () => {
  for (const h of Object.keys(TEE)) assert.deepEqual(GN.LABELS[h], ['Headliners security T-shirt (black)', null, null, null, 'tested'], h);
});
run('names: Headliners T-shirt, evidence and outfits', await T.load('items', 'garments'), ({ items, garments }) => {
  for (const h of Object.keys(TEE)) {
    const ev = lazy(garments, 'EVIDENCE')[h];
    assert.equal(ev.label, GN.LABELS[h][0], h);
    assert.deepEqual(lazy(items, 'ONLY_IN')[h].in, ['Headliners'], h);
    assert.ok(ev.note.includes('isn’t checked here'), h);
  }
});

run('tattoos: limits sent to the page', await T.load('tattoos', 'outfiteditor'), ({ tattoos, outfiteditor: X }) => {
  assert.deepEqual([tattoos.SEEN_MOST, tattoos.KITS_MOST], [17, X.MAX_KITS]);
});

run('armour: which pieces', await T.load('outfits', 'player'), ({ outfits: O, player: P }) => {
  for (const h of ['0ee1c578', '5599fb5b', '24fa27f3', '8c81e84d', '1b3f8f56']) assert.ok(O.armour_piece(h), h);
  for (const v of Object.values(P.VEST)) assert.ok(!O.armour_piece(fl.hexid(v)), fl.hexid(v));   // the vest the shop sells
  for (const h of ['94cb20e2', '0ba2a683', '6fa0a94b']) assert.ok(!O.armour_piece(h), h);
  assert.deepEqual(O.armour_ids(), [...new Set(O.armour_ids())].sort());
  assert.ok(O.armour_ids().includes('0ee1c578'));
});
run('armour: the editor sends them', await T.load('outfits', 'outfiteditor'), ({ outfits: O, outfiteditor: X }) => {
  assert.deepEqual(X.read(T.save()).armourPieces, O.armour_ids());
});
