// Port of NotHGM/save-garage tests/test_mask_pieces.py: masks in the Outfit editor (1.55.0, tryonpieces MASKS): the 27
// masks the owner's PS5 dropped from the wardrobe, offered to try on instead of refused; other characters' ski masks,
// diving masks and tactical masks made for each body (the neck gaiters were removed after a PS5 test); and the car trunk
// tip on every outfit with a mask. The page checks (save-garage's ui/app.js and translations) are left out: SaVIt's page
// is its own. The Outfit editor checks need outfiteditor (a later port): todo until then.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as F from '../../lib/sg/garmentfamilies.mjs';
import * as GN from '../../lib/sg/garmentnames.mjs';
import * as P from '../../lib/sg/tryonpieces.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';

const GAME_ITEMS = new Set(data('gamewardrobeitems').GAME_ITEMS);
const DROPS = data('garmentdrops').DROPPED.map((h) => parseInt(h, 16));
const DROPPED_SET = new Set(DROPS);
const TIP = 'Masks stay on when you wear the outfit from your car trunk: add the outfit to the trunk and change there.';
const MASKS = P.PIECES.filter((p) => p.sub === 'masks' && (p.dropped || ['wrapbalaclava', 'wrapneckgaiter', 'masksdiving', 'maskstactical',
  'masksrespirator'].includes(p.fam.split(':')[1].split('_')[0]) || p.model === 'masksnovelty_mr1_050'));
const DROPPED = MASKS.filter((p) => p.dropped), NPC = MASKS.filter((p) => !p.dropped);
const BODY = { jason: 'mr1', lucia: 'fr1' }, OTHER = { jason: 'lucia', lucia: 'jason' };
const EMPTY = '563e915a';
const DROPPED_IDS = {
  jason: ['07d365ef', '4ffd3a23', '423b9ea0', '537cc122', '3b91d3f6', '6d3fb751', '5f059add', '6ee43aa6', 'a0446deb', '69267fb0',
    '5255520e', 'e987e8e6', '50e92edf', '3ed38ab4'],
  lucia: ['bbf65c54', '696fb740', '585f151f', '32b227c2', '2080835f', '5ebd7fd8', 'd1ce4b4d', 'e708f5c2', '74629077', '60ce5f51',
    '8bbacef2', '324d2df4', 'd127451a'] };
const STORY_MASKS = ['0876bfe0', 'c0de3d00', '5e75d4f2', 'a0bc0744', '53e6dc59', 'd50ad07c', '5d30586a'];
const run = (name, L, fn) => test(name, { todo: L.todo || false }, () => (L.todo ? undefined : fn(L.mods)));
const lazy = (mod, name) => (typeof mod[`${name}_`] === 'function' ? mod[`${name}_`]() : mod[name]);
const flat = (x) => [...(x instanceof Map ? x.values() : Object.values(x))].flatMap((v) => [...(v instanceof Map ? v.keys() : v)]);   // equip.HIDES' ids
const hex = (x) => fl.hexid(x);
function edit(who, kits, allow = null) {
  const target = { kits, label: 'cbe62f7c' };
  if (allow !== null) target.allowUnwritten = allow;
  return { [who]: { slots: { [EMPTY]: target } } };
}

test('data: what is offered', () => {
  assert.equal(DROPPED.length, 27);
  assert.equal(NPC.length, 61);
  assert.equal(MASKS.filter((p) => p.who === 'jason').length, 61);
  assert.equal(MASKS.filter((p) => p.who === 'lucia').length, 27);
  assert.ok(!MASKS.some((p) => p.model.includes('gaiter')));
  for (const [who, ids] of Object.entries(DROPPED_IDS)) assert.deepEqual(new Set(DROPPED.filter((p) => p.who === who).map((p) => p.id)), new Set(ids));
  assert.deepEqual(P.DROPPED_OK, new Set(DROPPED.map((p) => parseInt(p.id, 16))));
  for (const p of MASKS) {
    assert.deepEqual([p.cat, p.sub, p.state, p.trunk], ['hats', 'masks', P.BASE, true], p.id);
    assert.ok(p.drawable.includes(`_${BODY[p.who]}_`), p.id);
    assert.ok(p.drawable.startsWith(p.model + '_'), p.id);
    assert.match(p.model, /^(masks[a-z]+|wrapbalaclava|wrapneckgaiter)_(fr1|mr1)_\d{3}$/);
    assert.doesNotMatch(p.model, /helmet|armou?r|costume|wrapbandana/);
    assert.ok(p.words.includes('mask'), p.id);
    for (const s of [p.name, p.what, ...p.words]) assert.ok(!s.includes('—'), p.id);
    if (p.rgb) assert.match(p.rgb, /^#[0-9a-f]{6}$/);
  }
});

test('data: search words', () => {
  const words = (kind) => new Set(MASKS.filter((p) => p.model.startsWith(kind)).flatMap((p) => p.words));
  assert.ok(words('wrapbalaclava').has('ski mask') && words('wrapbalaclava').has('balaclava'));
  assert.equal(words('wrapneckgaiter').size, 0);
  assert.ok(words('masksdiving').has('diving mask'));
  assert.ok(words('masksrespirator').has('gas mask'));
  for (const p of MASKS) assert.ok(!p.words.includes('face mask'), p.id);
});

run('data: neck gaiters are no longer offered', await T.load('items'), ({ items }) => {
  for (const p of P.PIECES) assert.ok(!p.model.startsWith('wrapneckgaiter'), p.id);
  assert.ok(!Object.keys(P.MASK_KINDS).some((k) => k.includes('gaiter')));
  for (const h of ['393838e6', '4d020a96', '9d752d98', '44e44527']) {
    assert.ok(!(h in lazy(items, 'TRY_ON')), h);
    assert.ok(!(h in P.BY_ID), h);
    assert.equal(GN.label(h), null, h);
  }
});
run('data: a save holding a removed gaiter still reads', await T.load('outfiteditor'), ({ outfiteditor: X }) => {
  assert.ok(X.read(T.save({ jason: new Map([[parseInt(EMPTY, 16), [[[0x393838e6, 0x44e21c90]], 0, 0]]]) })));
});

run('data: the dropped masks are the PS5s ids', await T.load('items'), ({ items }) => {
  for (const p of DROPPED) {
    const i = parseInt(p.id, 16);
    assert.ok(DROPPED_SET.has(i), p.id);
    assert.match(p.internal, /^garment_s01_(masksnovelty|maskstactical)_(fr1|mr1)_\d{3}_\d{3}$/);
    assert.equal(hex(fl.joaat(p.internal)), p.id);
    assert.ok(p.name.includes('shop colour'), p.id);
    assert.ok(!items.ITEMS.has(i), p.id);
  }
  assert.equal(DROPS.length, 934);                                   // the drop list itself is unchanged
});

run('data: other characters masks are no refused piece', await T.load('items', 'equip'), ({ items, equip }) => {
  const hides = new Set(flat(lazy(equip, 'HIDES')));
  for (const p of NPC) {
    const i = parseInt(p.id, 16);
    assert.ok(!items.ITEMS.has(i), p.id);
    assert.ok(!GAME_ITEMS.has(p.id), p.id);
    assert.ok(!DROPPED_SET.has(i), p.id);
    assert.ok(!hides.has(i), p.id);
    if (p.internal) assert.equal(hex(fl.joaat(p.internal)), p.id);
  }
  for (const [h, who] of [['457baaa0', "Dre'Quan"], ['30e97fb6', 'Emilio Rayos'], ['b8024552', 'Gabriel'], ['58ca7cb0', 'Andrea']]) {
    assert.ok(P.BY_ID[h].worn.includes(who), h);
  }
});

test('data: one name per family', () => {
  const by = {};
  for (const p of P.PIECES) (by[p.fam] ??= []).push(p.name);
  for (const [k, names] of Object.entries(by)) assert.equal(names.length, new Set(names).size, k);
});

test('data: names and families', () => {
  for (const p of MASKS) {
    assert.equal(GN.label(p.id), p.name, p.id);
    assert.equal(F.family(p.id).key, p.fam, p.id);
    assert.ok(P.note(p).endsWith(TIP), p.id);
    assert.equal(P.try_on()[p.id].sub, 'masks', p.id);
  }
  assert.ok(F.family('99aad10d').items.includes('60ce5f51'));        // Lucia's Hockey Mask
  assert.ok(F.family('7b4ab8f2').items.includes('32b227c2'));        // Creepy Woman Mask
  assert.ok(F.family('b93f835c').items.includes('4ffd3a23'));        // Jason's werewolf mask (try on)
});

run('data: names, families, notes on the page', await T.load('items', 'garments'), ({ items, garments }) => {
  for (const p of MASKS) {
    const note = garments.info(p.id).note;
    assert.ok(note.endsWith(TIP), p.id);
    assert.ok(note.includes('may not stay on'), p.id);
    assert.equal(lazy(items, 'TRY_ON')[p.id].sub, 'masks', p.id);
  }
  assert.ok(garments.info('04912531').note.endsWith(TIP));
  assert.equal(lazy(items, 'TRY_ON')['04912531'].sub, 'masks');
  assert.ok(!garments.info('764295ab').note.includes(TIP));
  assert.ok(!garments.info('846ee34e').note.includes(TIP));
});

const LO = await T.load('outfits');
run('trunk: every mask gets the tip', LO, ({ outfits: O }) => {
  for (const p of MASKS) assert.ok(O.trunk_piece(p.id) && O.mask_piece(p.id), p.id);
  for (const h of [...STORY_MASKS, '44f79a15', '7b4ab8f2', '6fa0a94b', '796bab68', 'f402de5f']) assert.ok(O.trunk_piece(h) && O.mask_piece(h), h);
  const ids = new Set(O.mask_ids());
  assert.ok(STORY_MASKS.every((h) => ids.has(h)));
});
run('trunk: not the tanks or the mascot heads', LO, ({ outfits: O }) => {
  for (const h of ['d28a15ab', '1f0413a1', '846ee34e']) {
    assert.ok(O.trunk_piece(h), h);
    assert.ok(!O.mask_piece(h), h);
  }
  for (const h of ['b6f2da7a', 'c69879c5', '764295ab', 'f253ef95', '9851d678', 'ff589435']) assert.ok(!O.mask_piece(h), h);
  const trunk = new Set(O.trunk_ids());
  assert.ok(O.mask_ids().every((h) => trunk.has(h)));
  assert.deepEqual(O.mask_ids(), [...new Set(O.mask_ids())].sort());
});

const LX = await T.load('outfits', 'outfiteditor');
run('trunk: the editor sends them', LX, ({ outfits: O, outfiteditor: X }) => {
  const r = X.read(T.save());
  assert.deepEqual(r.maskPieces, O.mask_ids());
  assert.deepEqual(r.trunkPieces, O.trunk_ids());
});
run('edit: masks like any try-on piece', LX, ({ outfiteditor: X }) => {
  const b = T.save();
  for (const p of MASKS) {
    const kits = [[p.id, '44e21c90']];
    const got = (who, allow) => X.check_pieces(b, edit(who, kits, allow))[who][EMPTY][p.id];
    assert.deepEqual(got(p.who, null), ['unverified_garment'], p.id);
    assert.deepEqual(got(p.who, true), ['unwritten_garment'], p.id);
    assert.deepEqual(got(OTHER[p.who], true), ['not_compatible'], p.id);
  }
});
run('edit: every other dropped garment stays refused', LX, ({ outfiteditor: X }) => {
  const b = T.save();
  for (const g of DROPS.filter((x) => !P.DROPPED_OK.has(x)).sort((a, z) => a - z).slice(0, 5)) {
    const h = hex(g);
    assert.deepEqual(X.check_pieces(b, edit('lucia', [[h, '44e21c90']], true)).lucia[EMPTY][h], ['garment_dropped'], h);
  }
});
run('edit: written with the allow, nothing added to a wardrobe', LX, ({ outfiteditor: X }) => {
  const b = T.save();
  const [out, log] = X.apply(b, edit('lucia', [['bbf65c54', '44e21c90'], ['58ca7cb0', '44e21c90']], true));   // savedit.apply's outfitEditor part
  const c = X.read(out).characters.find((x) => x.key === 'lucia');
  assert.deepEqual(c.slots.find((s) => s.slot === EMPTY).kits.map((k) => k.id), ['bbf65c54', '58ca7cb0']);
  assert.deepEqual(log.filter((x) => x.what === 'items'), []);
});

test('the tip', () => {
  assert.equal(P.MASK_TIP, TIP);
  assert.ok(!TIP.includes('—'));
});
