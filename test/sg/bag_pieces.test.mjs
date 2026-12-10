// Port of NotHGM/save-garage tests/test_bag_pieces.py: bags in the Outfit editor (after 1.54.0, tryonpieces BAGS):
// other characters' air tank colours to try on (the waist bags were removed after the owner's PS5 test), the game's own
// air tanks, the "for looks only" line, and the gloves the catalogue files under "bags". The page checks (save-garage's
// ui/app.js and its translations) are left out: Savit's page is its own. The edit checks need the Outfit editor
// (outfiteditor, a later port): todo until then.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as F from '../../lib/sg/garmentfamilies.mjs';
import * as GN from '../../lib/sg/garmentnames.mjs';
import * as P from '../../lib/sg/tryonpieces.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';

const GW = data('gamewardrobeitems'), IC = data('itemcatalog');
const GAME_ITEMS = new Set(GW.GAME_ITEMS);
const DROPPED = new Set(data('garmentdrops').DROPPED.map((h) => parseInt(h, 16)));
const BAGS = P.PIECES.filter((p) => p.sub === 'bags');
const BODY = { jason: 'mr1', lucia: 'fr1' }, OTHER = { jason: 'lucia', lucia: 'jason' };
const EMPTY = '563e915a';
const BASE = 0x44e21c90;
const TANK = { jason: 0xd28a15ab, lucia: 0x1f0413a1 };              // the game's own air tanks
const DIVE_SLOTS = [0x1d58649e, 0x687cb981];                        // the game's own slots that hold them in every save
const GLOVES_SLOT = 'f5da1b9e';                                     // joaat('slotid_wardrobe_gloves')
const run = (name, L, fn) => test(name, { todo: L.todo || false }, () => (L.todo ? undefined : fn(L.mods)));
const lazy = (mod, name) => (typeof mod[`${name}_`] === 'function' ? mod[`${name}_`]() : mod[name]);
const flat = (x) => [...(x instanceof Map ? x.values() : Object.values(x))].flatMap((v) => [...(v instanceof Map ? v.keys() : v)]);   // equip.HIDES' ids
const hex = (x) => fl.hexid(x);

function edit(who, kits, allow = null) {
  const target = { kits, label: 'cbe62f7c' };
  if (allow !== null) target.allowUnwritten = allow;
  return { [who]: { slots: { [EMPTY]: target } } };
}
// a save as the game writes the dive kits: each character's own tank (with its diving light) in the game's two slots
function game_save() {
  const light = { jason: 0x04fe4273, lucia: 0x74c5e395 };
  const rec = (who) => new Map(DIVE_SLOTS.map((s) => [s, [[[TANK[who], BASE], [light[who], BASE]], 0, 0]]));
  return T.save({ lucia: rec('lucia'), jason: rec('jason') });
}

test('data: what is offered', () => {
  assert.equal(BAGS.length, 6);
  assert.equal(BAGS.filter((p) => p.who === 'jason').length, 3);
  assert.equal(BAGS.filter((p) => p.who === 'lucia').length, 3);
  assert.ok(!BAGS.some((p) => p.model.startsWith('beltattachmentfannypack')));
  assert.deepEqual(new Set(BAGS.map((p) => p.model)), new Set(Object.values(P.BAG_KINDS).map((k) => k[1])));
  for (const p of BAGS) {
    assert.deepEqual([p.cat, p.sub, p.state], ['other', 'bags', P.BASE], p.id);
    assert.ok(p.drawable.includes(`_${BODY[p.who]}_`), p.id);
    assert.ok(p.drawable.startsWith(p.model + '_'), p.id);
    assert.match(p.model, /^(beltattachmentfannypack|backpacktank)_/);
    assert.equal(p.trunk, p.model.startsWith('backpacktank'), p.id);   // the tanks get the trunk tip
    assert.ok(p.words.includes('bag'), p.id);
    for (const s of [p.name, p.what, ...p.words]) assert.ok(!s.includes('—'), p.id);
    if (p.rgb) assert.match(p.rgb, /^#[0-9a-f]{6}$/);
  }
});

run('data: waist bags are no longer offered', await T.load('items'), ({ items }) => {
  for (const p of P.PIECES) assert.ok(!p.model.startsWith('beltattachmentfannypack'), p.id);
  assert.ok(!Object.keys(P.BAG_KINDS).some((k) => k.startsWith('waist_')));
  for (const h of ['551843d6', 'ce34983d', 'f50ee0e8', '06d14b15', 'f51add9f']) {
    assert.ok(!(h in lazy(items, 'TRY_ON')), h);
    assert.ok(!(h in P.BY_ID), h);
    assert.equal(GN.label(h), null, h);
  }
});

run('data: a save holding a removed waist bag still reads', await T.load('outfiteditor'), ({ outfiteditor: X }) => {
  const save = T.save({ jason: new Map([[parseInt(EMPTY, 16), [[[0x551843d6, BASE]], 0, 0]]]) });
  assert.ok(X.read(save));
});

run('data: no backpack or duffle model', await T.load('items'), ({ items }) => {
  for (const p of BAGS) assert.doesNotMatch(p.model, /^(?:backpack(casual|hiking|sling|sports|drawstring)|bagduffle|strapduffle|bagclip|bagstrap)/, p.id);
  for (const h of ['d28a15ab', '1f0413a1']) assert.ok(!(h in lazy(items, 'TRY_ON')), h);   // the game's own tanks aren't try-on pieces
});

test('data: one colour name per family', () => {
  const by = {};
  for (const p of BAGS) (by[p.fam] ??= []).push(p.name);
  for (const [k, names] of Object.entries(by)) assert.equal(names.length, new Set(names).size, k);
});

run('data: never a wardrobe item or a refused piece', await T.load('items', 'equip'), ({ items, equip }) => {
  const hides = new Set(flat(lazy(equip, 'HIDES')));
  for (const p of BAGS) {
    const i = parseInt(p.id, 16);
    assert.ok(!items.ITEMS.has(i), p.id);
    assert.ok(!GAME_ITEMS.has(p.id), p.id);
    assert.ok(!(p.id in GW.NOT_OFFERED), p.id);
    assert.ok(!DROPPED.has(i), p.id);
    assert.ok(!hides.has(i), p.id);
  }
});

test('data: internal names', () => {
  const named = Object.fromEntries(BAGS.filter((p) => p.internal).map((p) => [p.id, p.internal]));
  assert.deepEqual(named, { '0d04898d': 'garment_backpacktank_mr1_001_002_001' });
  for (const [h, n] of Object.entries(named)) assert.equal(hex(fl.joaat(n)), h);
  assert.equal(hex(fl.joaat('garment_s01_backpacktank_mr1_000_001')), 'd28a15ab');
  assert.equal(hex(fl.joaat('garment_s01_backpacktank_fr1_000_001')), '1f0413a1');
  assert.equal(hex(fl.joaat('slotid_wardrobe_bag_02')), 'a1577178');
});

run('data: try-on entries carry the subcategory', await T.load('items'), ({ items }) => {
  const TRY_ON = lazy(items, 'TRY_ON');
  for (const p of BAGS) assert.equal(TRY_ON[p.id].sub, 'bags');
  assert.ok(!('sub' in TRY_ON.c98f25b5));
  assert.ok(!('sub' in TRY_ON['408405aa']));
  assert.equal(items.catalog().tryOn['846ee34e'].sub, 'bags');
});

test('data: names and families', () => {
  for (const p of BAGS) {
    assert.equal(GN.label(p.id), p.name, p.id);
    assert.equal(F.family(p.id).key, p.fam, p.id);
    const note = P.note(p);
    assert.ok(note.includes('For looks only: it holds nothing'), p.id);
    assert.ok(note.includes('may not stay on'), p.id);
  }
  // the tank colours join the game's own tank's family, first in it
  assert.equal(F.family('846ee34e').items[0], 'd28a15ab');
  assert.equal(F.family('99de687d').items[0], '1f0413a1');
  assert.ok(F.family('d28a15ab').items.includes('4dae84cd'));
  assert.equal(GN.label('846ee34e'), 'Air tank backpack (green)');
});

run('data: notes', await T.load('garments'), ({ garments }) => {
  for (const p of BAGS) {
    const note = garments.info(p.id).note;
    assert.ok(note.includes('For looks only: it holds nothing'), p.id);
    assert.ok(note.includes('may not stay on'), p.id);
  }
  assert.ok(garments.info('4dae84cd').note.includes('Worn in the game by Chart Friend'));
  assert.ok(!garments.info('408405aa').note.includes('For looks only'));   // a costume piece: no bag line
});

run('data: trunk tip', await T.load('outfits'), ({ outfits: O }) => {
  for (const h of ['846ee34e', '0d04898d', '99de687d', 'd28a15ab', '1f0413a1']) assert.ok(O.trunk_piece(h), h);
  for (const p of BAGS) assert.ok(O.trunk_piece(p.id), p.id);
});

const LX = await T.load('outfiteditor');
run('edit: bags like any try-on piece', LX, ({ outfiteditor: X }) => {
  const b = T.save();
  for (const p of BAGS) {
    const kits = [[p.id, '44e21c90']];
    const got = (who, allow) => X.check_pieces(b, edit(who, kits, allow))[who][EMPTY][p.id];
    assert.deepEqual(got(p.who, null), ['unverified_garment']);
    assert.deepEqual(got(p.who, true), ['unwritten_garment']);
    assert.deepEqual(got(OTHER[p.who], true), ['not_compatible']);
  }
});
run('edit: written with the allow, nothing added to a wardrobe', LX, ({ outfiteditor: X }) => {
  const b = T.save();
  const kits = [['4dae84cd', '44e21c90'], ['846ee34e', '44e21c90']];
  const [out, log] = X.apply(b, edit('jason', kits, true));          // savedit.apply's outfitEditor part
  const c = X.read(out).characters.find((x) => x.key === 'jason');
  assert.deepEqual(c.slots.find((s) => s.slot === EMPTY).kits.map((k) => k.id), ['4dae84cd', '846ee34e']);
  assert.deepEqual(log.filter((x) => x.what === 'items'), []);
});
run('edit: the games own tank is evidence', LX, ({ outfiteditor: X }) => {
  const b = game_save();
  for (const who of ['jason', 'lucia']) {
    const kits = [[hex(TANK[who]), '44e21c90']];
    const got = (allow) => X.check_pieces(b, edit(who, kits, allow))[who][EMPTY][hex(TANK[who])];
    assert.deepEqual(got(null), ['unowned_garment']);
    assert.deepEqual(got(true), ['unwritten_garment']);
  }
  assert.deepEqual(X.check_pieces(T.save(), edit('jason', [['d28a15ab', '44e21c90']])).jason[EMPTY].d28a15ab, ['unowned_garment']);
});

test('the bundled Diver outfits hold the game tanks', () => {
  const D = data('outfitdata');
  const has = (who, h) => D.OUTFITS.some((o) => o.who === who && o.name === 'Diver' && o.kits.some(([g]) => g === h));
  assert.ok(has('jason', 'd28a15ab'));
  assert.ok(has('lucia', '1f0413a1'));
});

test('gloves: the bags category holds only gloves', () => {
  const bags = IC.ITEMS.filter((e) => e.cat === 'bags');
  assert.ok(bags.length >= 3);
  for (const e of bags) {
    assert.equal(e.s, GLOVES_SLOT, e.id);
    assert.equal(e.k, 'clothing', e.id);
  }
  assert.equal(hex(fl.joaat('slotid_wardrobe_gloves')), GLOVES_SLOT);
});
