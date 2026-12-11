// Port of NotHGM/save-garage tests/test_trunk_outfits.py (GPL-3.0, with the additional terms in NOTICE): the 1.53.0 PS5
// round's outfit findings: Saved Outfits takes masks and face covers off, which a car trunk keeps (outfits.trunk_piece,
// the trunk tip, never written to a save), and a pullover hoodie in BASE hid Jason's All-black tryhard (equip.no_base).
// Synthetic saves only.
//
// Left out: the page's tip in 12 languages (save-garage's ui/app.js and i18n; SaVIt's page is its own). The Outfit editor
// (outfiteditor) and the modded looks (moddedlooks) are later ports: their parts are todo until they are there.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';

const L = await T.load('outfits', 'items', 'equip');
const LX = await T.load('outfits', 'items', 'equip', 'outfiteditor');
const LM = await T.load('outfits', 'items', 'equip', 'outfiteditor', 'moddedlooks');
const mk = (LL) => (name, fn) => test(name, { todo: LL.todo || false }, (t) => (LL.todo ? undefined : fn(LL.mods, t)));
const run = mk(L), runX = mk(LX), runM = mk(LM);

const D = data('outfitdata');
const HOODIE = 0xdab21d5b;                                                       // Hoxxoh Hoodie (Black), garment_s01_hoodiepullover_mr1_010_001
const HOODDOWN = 0x9ed83011, HOODUP = 0xa03cdd16, BASE = 0x44e21c90;
const FREE = '563e915a';
const hex = (x) => fl.hexid(x);

// ---------------------------------------------------------------- the trunk tip
run('what the PS5 took off is named', ({ outfits: O }) => {
  // the masks the PS5 took off (ski mask, Creepy Woman Mask, black surgical mask), the neck gaiters of the Cartel Heist
  // looks, and what the owner's trunk tests kept (diving mask, air tank, full respirator, bandana)
  for (const g of ['44f79a15', '7b4ab8f2', '6fa0a94b', '88c33563', '796bab68', 'cbab7572', 'f7016e22', '1f0413a1', 'f402de5f', 'e2473ae8', 'ba4d4518']) {
    assert.ok(O.trunk_piece(g), g);
  }
});

run('what stayed on is not', ({ outfits: O }) => {
  // glasses and caps stayed on from Saved Outfits on the PS5; a mascot head came off even from a trunk; a hoodie
  for (const g of ['ff589435', 'e3570f00', '9b8c3c63', 'c8c19db6', 'aa0360d4', 'b6f2da7a', '431ebb22', 'dab21d5b']) assert.ok(!O.trunk_piece(g), g);
});

run('trunk_pieces keeps order and takes any shape', ({ outfits: O }) => {
  assert.deepEqual(O.trunk_pieces([['dab21d5b', '9ed83011'], ['88c33563', '44e21c90'], ['88c33563', '44e21c90']]), ['88c33563']);
  assert.deepEqual(O.trunk_pieces([0x7b4ab8f2, '44f79a15']), ['7b4ab8f2', '44f79a15']);
  assert.deepEqual(O.trunk_pieces([]), []);
  const ids = O.trunk_ids();
  assert.deepEqual(ids, [...new Set(ids)].sort());
  assert.ok(['44f79a15', '7b4ab8f2', '6fa0a94b', '796bab68'].every((g) => ids.includes(g)));
  assert.ok(ids.every((g) => O.trunk_piece(g)));
  assert.ok(O.mask_ids().every((g) => ids.includes(g) && O.mask_piece(g)));
});

run('reads carry them', ({ outfits: O }) => {
  const b = T.save();
  for (const c of O.read(b).characters) {
    for (const o of c.outfits) assert.deepEqual(o.trunkPieces, O.trunk_pieces(O.BY_ID[o.id].kits));
    for (const sl of c.outfitSlots) assert.deepEqual(sl.trunkPieces, O.trunk_pieces(sl.kits.map((k) => [k.id, k.state])));
  }
  const jumpsuit = O.read(b).characters.flatMap((c) => c.outfits).find((o) => o.id === 'l-9dc7a0b3');
  assert.deepEqual(jumpsuit.trunkPieces, ['f402de5f']);
});

runM('reads carry them: the Outfit editor and the modded looks', ({ outfits: O, outfiteditor: X, moddedlooks: M }) => {
  const b = T.save();
  assert.deepEqual(X.read(b).trunkPieces, O.trunk_ids());
  const looks = Object.fromEntries(Object.values(M.read().looks).flat().map((lk) => [lk.id, lk]));
  assert.deepEqual(looks['l-md-anime'].trunkPieces, ['7b4ab8f2']);
  assert.deepEqual(looks['j-md-stealth'].trunkPieces, ['6fa0a94b']);
  assert.deepEqual(looks['j-md-riot-hero'].trunkPieces, []);
});

test('the page shows the tip in 12 languages', { skip: "save-garage's ui/app.js and i18n; SaVIt's page is its own" }, () => {});

// ---------------------------------------------------------------- the hoodie state
run('the game never wears a pullover hoodie in BASE', ({ equip }) => {
  assert.equal(equip.garment_kind(HOODIE), 'hoodiepullover');
  for (const who of ['jason', 'lucia']) {
    assert.ok(equip.no_base(who, HOODIE));
    assert.ok(![...equip.kind_states(who, HOODIE)].includes(BASE));
    assert.ok([...equip.kind_states(who, HOODIE)].includes(HOODDOWN));
  }
  assert.deepEqual([...equip.kind_states('jason', HOODIE)].slice(0, 2), [HOODDOWN, HOODUP]);
  assert.ok(!equip.no_base('jason', 0xf8511dd0));                               // a long-sleeved top: BASE is the game's state for it
  assert.equal(equip.garment_kind(0x6fa0a94b), null);                           // a costume piece without a known name
});

run('no bundled outfit has one in BASE', ({ equip }) => {
  for (const o of D.OUTFITS) {
    for (const [g, s] of o.kits) {
      if (equip.no_base(o.who, parseInt(g, 16))) assert.ok([...equip.kind_states(o.who, parseInt(g, 16))].includes(parseInt(s, 16)), `${o.id} ${g} ${s}`);
    }
  }
});

runX('state_for no longer answers BASE', ({ equip, outfiteditor: X }) => {
  const b = T.save();
  const s = new fl.Save(b);
  const ev = new X._Evidence(s.text(X.SEC), s.text(M.SEC_INV), 'jason');
  const slot = equip._kit_slot(HOODIE, ev.rowmap);
  const [st, why] = equip.state_for(ev.t, 'jason', HOODIE, slot, ev.rowmap);
  assert.equal(st, null);
  assert.ok(why.includes('hoodiepullover'));
  assert.equal(ev.model_states()[hex(HOODIE)], hex(HOODDOWN));                  // the page puts it on hood down
  assert.ok(!ev.untested().includes(hex(HOODIE)));
});

runX('the editor refuses BASE and takes hood down', ({ outfiteditor: X }) => {
  const b = T.save();
  const chk = (state) => {
    const e = { jason: { slots: { [FREE]: { kits: [[hex(HOODIE), hex(state)], ['7dcfb6c3', '44e21c90']], label: 'cbe62f7c' } } } };
    return X.check_pieces(b, e).jason[FREE][hex(HOODIE)] ?? [];
  };
  assert.deepEqual(chk(BASE), ['unknown_state']);
  assert.deepEqual(chk(HOODDOWN), []);
  assert.deepEqual(chk(HOODUP), []);
});

runX('a BASE hoodie already in the save can go hood down', ({ outfiteditor: X }) => {
  let b = T.save();
  let e = { jason: { slots: { [FREE]: { kits: [[hex(HOODIE), hex(BASE)]], label: 'cbe62f7c' } }, acknowledgeUnverified: true } };
  [b] = X.apply(b, e);
  e = { jason: { slots: { '6d89bedc': { kits: [[hex(HOODIE), hex(HOODDOWN)]], label: 'cbe62f7c' } } } };
  assert.deepEqual(X.check(b, e).jason['6d89bedc'], []);
});

runM('the look wears the hood down', ({ outfiteditor: X, moddedlooks: M }) => {
  const lk = M.LOOKS.find((x) => x.id === 'j-md-all-black');
  assert.equal(Object.fromEntries(lk.kits).dab21d5b, hex(HOODDOWN));
  const b = T.save();
  assert.deepEqual(X.check(b, { jason: { slots: { [FREE]: M.target(lk) } } }).jason[FREE], []);
});
