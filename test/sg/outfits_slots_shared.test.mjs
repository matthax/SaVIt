// Port of NotHGM/save-garage tests/test_outfit_slots_shared.py (GPL-3.0, with the additional terms in NOTICE): Saved
// outfits and the Outfit editor share one staged view of the 11 outfit slots (1.51.0): each slot's real number (1 to 11
// in the save's order, slot 6 the one the game doesn't list) and what it holds (outfits.read 'outfitSlots'). On the small
// synthetic save of outfits.test.mjs (nothing from a real save).
//
// Left out: SharedView and Wiring, which run or read save-garage's own page (ui/app.js ofSlotPlan in Node, its buttons
// and words); Savit's page is its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as T from './wardrobesynth.mjs';

const L = await T.load('outfits', 'items');
const run = (name, fn, todo = L.todo) => test(name, { todo: todo || false }, (t) => (todo ? undefined : fn(L.mods, t)));
const NUDIST = 0xe4cdbfa1;                                                       // a bundled outfit's label (Lucia's Nudist)

run('slot details: numbers, names and garments', ({ outfits: O }) => {
  const over = T.own_outfit();
  over.set(0x563e915a, [[[0x239be3cc, 0x44e21c90]], NUDIST, 1]);
  const b = T.save({ lucia: over });
  const c = O.read(b).characters.find((x) => x.key === 'lucia');
  const sl = c.outfitSlots;
  assert.deepEqual(sl.map((x) => x.number), Array.from({ length: 11 }, (_, i) => i + 1));
  assert.deepEqual(sl.map((x) => x.slot), O.OUTFIT_ORDER.map(fl.hexid));
  const six = sl[5];
  assert.deepEqual([six.slot, six.listed], ['a1205245', false]);                 // slot 6: the one the game doesn't list
  const own = sl.find((x) => x.slot === 'e251a9c6');
  assert.deepEqual([own.label, own.labelName, own.flag, own.empty], ['cbe62f7c', 'Outfit', 0, false]);
  assert.deepEqual(own.kits, T.OWN.map((g) => ({ id: g, state: '44e21c90' })));
  const nud = sl.find((x) => x.slot === '563e915a');
  assert.deepEqual([nud.labelName, nud.flag, nud.kits], ['Nudist', 1, [{ id: '239be3cc', state: '44e21c90' }]]);
  const empty = sl.find((x) => x.slot === '6d89bedc');
  assert.deepEqual([empty.empty, empty.label, empty.labelName, empty.kits], [true, '00000000', null, []]);
});

run('slot details: label names', ({ outfits: O }) => {
  assert.equal(O.label_name(O.OUTFIT_LABEL), 'Outfit');
  assert.equal(O.label_name(0x62131f35), 'Prologue');
  assert.equal(O.label_name(0x12345678), null);
});
