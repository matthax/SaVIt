// Port of NotHGM/save-garage tests/test_outfits_leftovers.py (GPL-3.0, with the additional terms in NOTICE): outfits,
// 1.50.0: a saved-outfit record the game emptied itself (its garments dropped at a load, its name kept) is a leftover and
// counts as an empty slot. A user's save had 20 of them across both characters and one real outfit, so Save Garage said
// the outfits were full while the game listed that one outfit. A naked outfit the player saved, named "Outfit", still
// counts as in use. On the small synthetic save of outfits.test.mjs (no real save).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as T from './wardrobesynth.mjs';

const L = await T.load('outfits', 'items');
const run = (name, fn, todo = L.todo) => test(name, { todo: todo || false }, (t) => (todo ? undefined : fn(L.mods, t)));

// labels of bundled outfits, as the user's save held them with no garments
const LABELS = [0xe4cdbfa1, 0xbae85d3d, 0x5f04e6e1, 0x0ce5d246, 0xfb4c383c, 0x55224cae, 0x0ce5d246, 0xe9816d77, 0x3cb9fd4b, 0x55224cae];
const REAL = 0xe251a9c6;

// Every outfit slot but e251a9c6 named with no garments; e251a9c6 holds a real outfit when real, else a leftover.
function leftovers(O, real = true) {
  const others = O.OUTFIT_ORDER.filter((s) => s !== REAL);
  const over = new Map(others.map((s, i) => [s, [[], LABELS[i], 0]]).filter((_, i) => i < LABELS.length));
  over.set(REAL, real ? [[[parseInt(T.OWN[0], 16), 0x44e21c90], [parseInt(T.OWN[1], 16), 0x44e21c90]], T.OUTFIT, 0] : [[], 0x3cb9fd4b, 0]);
  return over;
}
const rec = (O, b, who, slot) => T.rec(O, b, who, slot);

run("the user's save had room", ({ outfits: O }) => {
  const b = T.save({ jason: leftovers(O), lucia: leftovers(O, false) });
  const c = T.chars(O, b);
  // before 1.50.0: Jason 11 in use and 'over', Lucia 10 in use (a1205245 counted), no room for either
  assert.deepEqual([c.jason.inUse, c.jason.free, c.jason.over, c.jason.leftovers], [1, 9, false, 10]);
  assert.deepEqual([c.lucia.inUse, c.lucia.free, c.lucia.over, c.lucia.leftovers], [0, 10, false, 11]);
  const slots = Object.fromEntries(c.jason.outfitSlots.map((s) => [s.slot, s]));
  assert.deepEqual([slots.e251a9c6.empty, slots.e251a9c6.leftover], [false, false]);
  assert.ok(Object.entries(slots).every(([k, s]) => k === 'e251a9c6' || (s.empty && s.leftover)));
  for (const who of ['lucia', 'jason']) assert.ok(c[who].outfits.every((o) => o.state === 'add' || o.state === 'has'));
});

run('an add writes over a leftover', ({ outfits: O }) => {
  const b = T.save({ jason: leftovers(O), lucia: leftovers(O, false) });
  const i = O.ORDER.jason[0];
  const [out, log] = O.apply(b, { jason: [i] });
  const lo = log.find((x) => x.what === 'outfits');
  assert.deepEqual(lo.slots, [fl.hexid(O.LISTED[0])]);
  assert.equal(rec(O, out, 'jason', O.LISTED[0]), O.outfit_text(O.BY_ID[i], O.LISTED[0]));
  assert.equal(rec(O, out, 'jason', REAL), rec(O, b, 'jason', REAL));          // the real outfit stays
  T.same(assert, O.apply(out, { jason: [i] }), out);                            // again: nothing to do
});

run('the fill stops at the limit and skips slot six', ({ outfits: O }) => {
  const b = T.save({ jason: leftovers(O), lucia: leftovers(O, false) });
  const [out, log] = O.apply(b, { lucia: 'all', jason: 'all' });
  const got = Object.fromEntries(log.filter((x) => x.what === 'outfits').map((x) => [x.character, x.slots]));
  assert.deepEqual(got.lucia, O.LISTED.map(fl.hexid));                          // 10, every listed slot
  assert.deepEqual(got.jason, O.LISTED.filter((s) => s !== REAL).map(fl.hexid));   // 9 more beside the real one
  for (const who of ['lucia', 'jason']) {
    assert.equal(rec(O, out, who, O.HIDDEN), rec(O, b, who, O.HIDDEN));        // a1205245: never written
    const c = T.chars(O, out)[who];
    assert.deepEqual([c.inUse, c.free], [10, 0]);
  }
});

run('a naked outfit named "Outfit" still counts', ({ outfits: O }) => {
  const over = new Map(O.OUTFIT_ORDER.map((s) => [s, [[], T.OUTFIT, 0]]));      // "Outfit" with no garments
  const c = T.chars(O, T.save({ jason: over })).jason;
  assert.deepEqual([c.inUse, c.free, c.over, c.leftovers], [11, 0, true, 0]);
});

run('clear a leftover', ({ outfits: O }) => {
  const b = T.save({ jason: leftovers(O) });
  const [out] = O.apply(b, { jason: { clear: [fl.hexid(O.HIDDEN)] } });
  assert.equal(rec(O, out, 'jason', O.HIDDEN), O.empty_text(O.HIDDEN));
});
