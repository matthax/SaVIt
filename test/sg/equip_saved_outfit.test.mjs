// lib/sg/equip.mjs when the character wears one of its saved outfits (ActiveOutfitSlot one of the 11 saved-outfit
// slots): port of save-garage tests/test_equip_saved_outfit.py. The kit goes into that saved outfit, which keeps its
// name; a saved outfit worn without a name is still refused. Its Api class (GET /api/equip through app.py) and the
// real-save test pinned to one file on the author's machine are not ported: SaVIt has no app.py, and the real saves
// are covered by equip.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import { V, load, code } from './wardrobesynth.mjs';
import { loads } from '../../lib/sg/py.mjs';

const { mods: { equip: E, player: P, items: I }, todo } = await load('equip', 'player', 'items');
const J = M.joaat;
const GLOVES = 0xd63d6549, GLOVE_SLOT = J('slotid_wardrobe_gloves');
const SAVED = 0xe251a9c6;                                          // one of the 11 saved-outfit slots
const NAME = 0xfdeffef1;                                           // the WardrobeName the game-written save has there
const SENATOR = 0x88da602e;                                        // Masks Novelty 063 (garment_s01_masksnovelty_mr1_063_001), Jason's
const hx = fl.hexid;
const ACK = { acknowledgeUnverified: true };
const same = (x, y) => assert.ok(Buffer.isBuffer(x) && Buffer.isBuffer(y) && x.equals(y));

// test_equip.LEG_A / LEG_SLOT: a Jason clothing slot where every garment seen worn is BASE
let LEG_SLOT, LEG_A;
if (!todo) {
  const j = [...I.ITEMS.values()].filter((e) => e.k === 'clothing' && e.c === 'J');
  LEG_SLOT = [...new Set(j.map((e) => parseInt(e.s, 16)))].sort((a, b) => a - b).find((sl) => {
    const seen = Object.keys(E.STATES_SEEN_().get(sl) || {});
    return seen.length === 1 && seen[0] === hx(E.BASE) && j.filter((e) => parseInt(e.s, 16) === sl).length >= 2;
  });
  LEG_A = parseInt(j.find((e) => parseInt(e.s, 16) === LEG_SLOT).id, 16);
}

// Jason with his worn outfit in saved-outfit slot e251a9c6, named `label`.
function wearing_saved(label = NAME, outfit = []) {
  const j = V.character('jason', { outfit, active: SAVED });
  const rec = j[V.P.K_SAVED].find((r) => r.$key === `0x${hx(V.OUTFIT)}`);
  rec.$key = `0x${hx(SAVED)}`;
  rec['$0xce95106e'] = { $data: `0x${hx(label)}` };
  return V.save(V.character('lucia'), j, [], [[GLOVES, GLOVE_SLOT, false], [LEG_A, LEG_SLOT, false]]);
}
function worn_record(b) {
  const e = loads(new fl.Save(b).text(V.P.LOOKS))[fl.CODE][fl.key(V.P.LOOKS)][V.P.K_OUTFITS].find((x) => x.$key === `0x${hx(V.P.OUTFIT_KEY.jason)}`);
  return e[V.P.K_SAVED].find((r) => r.$key === `0x${hx(SAVED)}`);
}

test('lookup works and says so', { todo }, () => {
  const r = E.inspect(wearing_saved(), 'jason', '0xD63D6549');
  assert.deepEqual([r.known, r.owned, r.status], [true, true, 'owned']);
  assert.deepEqual(r.wornOutfit, { slot: 'e251a9c6', saved: true });
  assert.equal(E.inspect(V.save(V.character('lucia'), V.character('jason'), [], []), 'jason', GLOVES).wornOutfit.saved, false);
});

test('equip goes into the saved outfit, which keeps its name', { todo }, () => {
  const b = wearing_saved();
  const [out, log] = E.apply(b, { jason: { equip: [LEG_A], ...ACK } });
  const rec = worn_record(out);
  assert.deepEqual(rec['$0xce95106e'], { $data: `0x${hx(NAME)}` });
  assert.ok(rec[V.P.K_KITS].map((k) => k['$0x65121749'].$data).includes(`0x${hx(LEG_A)}`));
  assert.equal(E.inspect(out, 'jason', LEG_A).status, 'worn');
  assert.deepEqual(log.map((x) => [x.savedOutfit, x.label]), [[true, `Garment put on (Jason, in the saved outfit worn): ${E.resolve(LEG_A).name}`]]);
  const [again, log2] = E.apply(out, { jason: { equip: [LEG_A], ...ACK } });   // again: nothing
  same(again, out);
  assert.deepEqual(log2, []);
  const [back] = E.apply(out, { jason: { unequip: [LEG_A] } });
  assert.deepEqual(worn_record(back)[V.P.K_KITS], worn_record(b)[V.P.K_KITS]);
});

test('the other refusals still hold', { todo }, () => {
  const b = wearing_saved();
  assert.equal(code(() => E.apply(b, { jason: { equip: [LEG_A] } })), 'unverified_slot');
  assert.equal(code(() => E.apply(b, { jason: { equip: [GLOVES], ...ACK } })), 'hides_outfit');
  assert.equal(code(() => E.apply(b, { jason: { equip: [SENATOR], ...ACK } })), 'not_owned');
  assert.equal(code(() => E.apply(b, { jason: { equip: [0x0badf00d], ...ACK } })), 'unknown_item');
  // 19755ec5 (the Senator mask) was unknown until names-149 put it in the catalogue: now refused as not owned
  assert.equal(code(() => E.apply(b, { jason: { equip: [0x19755ec5], ...ACK } })), 'not_owned');
});

test('an unnamed saved outfit worn is refused', { todo }, () => {
  const b = wearing_saved(0);
  assert.equal(code(() => E.inspect(b, 'jason', GLOVES)), 'equip_layout');
  assert.equal(code(() => E.apply(b, { jason: { equip: [GLOVES], ...ACK } })), 'equip_layout');
});

test('worn_slot reads the ActiveOutfitSlot', { todo }, () => {
  assert.equal(E.worn_slot(new fl.Save(wearing_saved()).text(P.LOOKS), 'jason'), SAVED);
  assert.equal(E.worn_slot('{}', 'jason'), null);
});
