// Port of NotHGM/save-garage tests/test_outfits_unknown_slot.py (GPL-3.0, with the additional terms in NOTICE): one
// outfit slot Save Garage doesn't know (outfits UNKNOWN SLOTS, 1.53.0) no longer blocks every saved outfit: a save where
// Lucia's a1205245 holds garments with no WardrobeName (unknown garment hashes, as another tool might write) lists that
// slot, leaves it byte for byte as it is, and lets Saved outfits, the Story outfits and the Outfit editor work on every
// other slot of both characters. The slot can be cleared (the game's empty record, verified). A structurally broken
// layout still refuses everything. Synthetic saves only.
//
// savedit.apply({'outfits': X}) is outfits.apply(X). The Outfit editor's parts need outfiteditor (a later port): todo
// until it is there.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as T from './wardrobesynth.mjs';

const L = await T.load('outfits', 'items');
const LX = await T.load('outfits', 'items', 'outfiteditor');
const run = (name, fn, todo = L.todo) => test(name, { todo: todo || false }, (t) => (todo ? undefined : fn(L.mods, t)));
const runX = (name, fn) => test(name, { todo: LX.todo || false }, (t) => (LX.todo ? undefined : fn(LX.mods, t)));

const ODD = 0xa1205245;                                                          // the slot of the report (slot 6, HIDDEN)
const ODD_LISTED = 0x9c0b9d3b;                                                   // a listed outfit slot, for the place tests
const UNKNOWN_KITS = [[0xdeadbeef, 0x44e21c90], [0x0badf00d, 0x44e21c90], [0x12345678, 0x44e21c90]];   // no catalogue item, no name
const EMPTY_J = 0x563e915a;
const BASE = 0x44e21c90;
const hex = (x) => fl.hexid(x);

function odd_save({ slot = ODD, kits = UNKNOWN_KITS, flag = 0 } = {}) {
  const over = T.own_outfit();
  over.set(slot, [kits, 0, flag]);
  return T.save({ lucia: over, lucia_owned: T.OWN });
}
const rec = (O, b, who, slot) => T.rec(O, b, who, slot);
const added = (log) => log.filter((x) => x.label.startsWith('Saved outfits added'));

// ---------------------------------------------------------------- Saved outfits
run('read lists the slot and nothing is blocked', ({ outfits: O }) => {
  const c = T.chars(O, odd_save());
  for (const who of ['lucia', 'jason']) {
    assert.equal(c[who].problem, null, who);
    assert.equal(c[who].problemDetail, null, who);
    assert.ok(c[who].outfits.some((o) => o.state === 'add'), who);
  }
  assert.deepEqual(c.lucia.unknownSlots, [{ slot: 'a1205245', number: 6, pieces: 3 }]);
  assert.deepEqual(c.jason.unknownSlots, []);
  const sl = c.lucia.outfitSlots.find((x) => x.slot === 'a1205245');
  assert.deepEqual([sl.unknown, sl.pieces, sl.empty, sl.leftover], [true, 3, false, false]);
  assert.equal(c.lucia.inUse, 2);                                               // her own outfit and the unknown slot
  assert.equal(c.lucia.free, 8);
});

run('adds go elsewhere and leave the slot alone', ({ outfits: O }) => {
  const b = odd_save();
  const before = rec(O, b, 'lucia', ODD);
  const [out, log] = O.apply(b, { lucia: 'all', jason: 'all' });
  assert.equal(rec(O, out, 'lucia', ODD), before);                              // byte for byte
  const by = Object.fromEntries(added(log).map((x) => [x.character, x]));
  assert.ok(!by.lucia.slots.includes('a1205245'));
  assert.equal(by.lucia.slots.length, 8);                                       // 10 the game lists, less her own and the unknown one
  assert.equal(by.jason.slots.length, 10);
  T.same(assert, O.apply(out, { lucia: 'all', jason: 'all' }), out);
});

run('a story outfit can be added', ({ outfits: O }) => {
  const b = odd_save();
  const sid = O.ORDER.lucia.find((i) => O.BY_ID[i].story);
  const [out, log] = O.apply(b, { lucia: [sid] });
  assert.deepEqual(added(log).map((x) => x.outfits), [[sid]]);
  assert.equal(rec(O, out, 'lucia', ODD), rec(O, b, 'lucia', ODD));
});

run('through save edits', ({ outfits: O }) => {
  const b = odd_save();
  const [out] = O.apply(b, { lucia: [O.ORDER.lucia[0]] });                      // savedit.apply({'outfits': ...})
  assert.ok(!out.equals(b));
  assert.equal(rec(O, out, 'lucia', ODD), rec(O, b, 'lucia', ODD));
});

run('no outfit is placed into it', ({ outfits: O }) => {
  const b = odd_save({ slot: ODD_LISTED });
  const o = O.ORDER.lucia[0];
  let [out, log] = O.apply(b, { lucia: { add: [o], place: { [o]: hex(ODD_LISTED) } } });   // not cleared: no room there
  assert.equal(rec(O, out, 'lucia', ODD_LISTED), rec(O, b, 'lucia', ODD_LISTED));
  [out, log] = O.apply(b, { lucia: { add: [o], clear: [hex(ODD_LISTED)], place: { [o]: hex(ODD_LISTED) } } });
  assert.equal(rec(O, out, 'lucia', ODD_LISTED), O.empty_text(ODD_LISTED));    // cleared, and the outfit not written there
  assert.deepEqual(added(log), []);
  // an add without a place skips it too, even when it is cleared in the same edit
  [out, log] = O.apply(b, { lucia: { add: O.ORDER.lucia.slice(0, 9), clear: [hex(ODD_LISTED)] } });
  assert.ok(!added(log)[0].slots.includes(hex(ODD_LISTED)));
});

run('clear this slot', ({ outfits: O }) => {
  const b = odd_save();
  const [out, log] = O.apply(b, { lucia: { clear: ['a1205245'] } });
  assert.equal(rec(O, out, 'lucia', ODD), O.empty_text(ODD));                   // the game's own empty record, verified by apply
  const x = log.find((y) => y.label === 'Saved outfit slots cleared (Lucia)');
  assert.deepEqual([x.cleared, x.unknownCleared], [['a1205245'], ['a1205245']]);
  assert.deepEqual(T.chars(O, out).lucia.unknownSlots, []);
  const t0 = new fl.Save(b).text(O.SEC), t1 = new fl.Save(out).text(O.SEC);    // nothing else changed
  const [a, z] = O._layout(t0).lucia.get(ODD);
  assert.equal(t1, t0.slice(0, a) + O.empty_text(ODD) + t0.slice(z));
});

run('an empty record with a flag is one too', ({ outfits: O }) => {
  const b = odd_save({ kits: [], flag: 3 });
  const c = T.chars(O, b).lucia;
  assert.equal(c.problem, null);
  assert.deepEqual(c.unknownSlots, [{ slot: 'a1205245', number: 6, pieces: 0 }]);
  const [out] = O.apply(b, { lucia: { clear: ['a1205245'] } });
  assert.equal(rec(O, out, 'lucia', ODD), O.empty_text(ODD));
});

function broken(O) {
  const b = odd_save();
  const t = new fl.Save(b).text(O.SEC);
  const s = new fl.Save(b);                                                     // a record with one more key: not the game's shape
  s.set_text(O.SEC, T.replace1(t, '"$0xd690d968":0}', '"$0xd690d968":0,"$0x00000001":0}'));
  return [b, t, s.build()];
}

run('a broken layout still blocks everything', ({ outfits: O }) => {
  const [b, t, bad] = broken(O);
  const c = T.chars(O, bad);
  for (const who of ['lucia', 'jason']) assert.equal(c[who].problem, 'outfits_layout');
  assert.ok(c.jason.problemDetail.includes('game slot 1116fccb is not a record of the expected shape'), c.jason.problemDetail);
  assert.equal(T.code(() => O.apply(bad, { jason: 'all' })), 'outfits_layout');
  const s = new fl.Save(b);                                                     // the same in an outfit slot names its number
  const i = t.indexOf('{"$key":"0x563e915a"');
  s.set_text(O.SEC, t.slice(0, i) + T.replace1(t.slice(i), '"$0xd690d968":0}', '"$0xd690d968":0,"$0x00000001":0}'));
  const d = T.chars(O, s.build()).jason.problemDetail;
  assert.ok(d.includes('outfit slot 1 (563e915a) is not a record of the expected shape'), d);
});

runX('a broken layout blocks the Outfit editor too', ({ outfits: O, outfiteditor: X }) => {
  const [, , bad] = broken(O);
  assert.equal(T.code(() => X.apply(bad, { jason: { slots: { [hex(EMPTY_J)]: null } } })), 'outfits_layout');
});

// ---------------------------------------------------------------- the Outfit editor
const xchars = (X, b) => Object.fromEntries(X.read(b).characters.map((c) => [c.key, c]));
const own_target = () => ({ kits: T.OWN.map((g) => [g, hex(BASE)]), label: 'cbe62f7c', flag: 0 });

runX('the Outfit editor: read', ({ outfiteditor: X }) => {
  const c = xchars(X, odd_save());
  assert.equal(c.lucia.problem, null);
  assert.equal(c.jason.problem, null);
  const sl = c.lucia.slots.find((x) => x.slot === 'a1205245');
  assert.deepEqual([sl.unknown, sl.pieces, sl.empty], [true, 3, false]);
  assert.deepEqual(c.lucia.unknownSlots, [{ slot: 'a1205245', number: 6, pieces: 3 }]);
  assert.ok(!c.jason.slots.some((x) => x.unknown));
});

runX('the Outfit editor: other slots can be edited', ({ outfits: O, outfiteditor: X }) => {
  const b = odd_save();
  const [out] = X.apply(b, { lucia: { slots: { [hex(EMPTY_J)]: own_target() } } });
  assert.equal(rec(O, out, 'lucia', EMPTY_J), O.record_text(EMPTY_J, T.OWN.map((g) => [parseInt(g, 16), BASE]), 0xcbe62f7c, 0));
  assert.equal(rec(O, out, 'lucia', ODD), rec(O, b, 'lucia', ODD));
});

runX('the Outfit editor: the slot can only be emptied', ({ outfits: O, outfiteditor: X }) => {
  const b = odd_save();
  let err = null;
  try { X.apply(b, { lucia: { slots: { a1205245: own_target() } } }); } catch (e) { err = e; }
  assert.ok(err instanceof fl.FeatureError, 'written');
  assert.deepEqual([err.code, err.part, err.field], ['slot_unknown', 'outfitEditor', 'lucia:a1205245']);
  const [out, log] = X.apply(b, { lucia: { slots: { a1205245: null } } });
  assert.equal(rec(O, out, 'lucia', ODD), O.empty_text(ODD));
  assert.deepEqual(log.map((x) => x.label), ['Outfit slot a1205245 cleared (Lucia)']);
});

runX("the Outfit editor: its garments are no evidence", ({ outfiteditor: X }) => {
  // a garment only the unknown slot holds isn't one 'the game wrote for this character'
  const b = odd_save();
  const tgt = { kits: [['deadbeef', hex(BASE)]], label: 'cbe62f7c', flag: 0 };
  assert.equal(T.code(() => X.apply(b, { lucia: { slots: { [hex(EMPTY_J)]: tgt } } })), 'unverified_garment');
  const pieces = X.check_pieces(b, { lucia: { slots: { [hex(EMPTY_J)]: tgt } } });
  assert.deepEqual(pieces.lucia[hex(EMPTY_J)].deadbeef, ['unverified_garment']);
});
