// Port of NotHGM/save-garage tests/test_outfits_slot6.py (GPL-3.0, with the additional terms in NOTICE): a1205245, the
// sixth outfit slot in the save's order, is the one the game's wardrobe doesn't list (docs/outfit-notes.md). 1.48.0 filled
// from the first empty slot, so with the first five in use an added outfit went into a1205245 and never showed ("slot 6
// doesn't work, slot 11 does"). Now an outfit never goes there: not by the first-empty fill, not by a place or a replace;
// it can still be emptied. On the small synthetic save of outfits.test.mjs, and on the game-written saves on this
// computer (test/sg/real.mjs, in memory: save-garage's own machine paths are SaVIt's real saves here).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as T from './wardrobesynth.mjs';
import { realSaves } from './real.mjs';

const L = await T.load('outfits', 'items');
const run = (name, fn, todo = L.todo) => test(name, { todo: todo || false }, (t) => (todo ? undefined : fn(L.mods, t)));

const SIX = 0xa1205245;
const rec = (O, b, who, slot) => T.rec(O, b, who, slot);

run('the sixth slot is the hidden one', ({ outfits: O }) => {
  assert.equal(O.OUTFIT_ORDER[5], SIX);
  assert.equal(O.HIDDEN, SIX);
  assert.equal(O.LISTED.length, O.LIMIT);
  assert.ok(!O.LISTED.includes(SIX));
});

run('with the first five in use the next goes to the seventh', ({ outfits: O }) => {
  for (const who of ['lucia', 'jason']) {
    const b = T.save({ [who]: T.own_in(O.OUTFIT_ORDER.slice(0, 5)) });
    const i = O.ORDER[who][0];
    const [out, log] = O.apply(b, { [who]: [i] });
    const lo = log.find((x) => x.what === 'outfits');
    assert.deepEqual(lo.slots, ['b8a05664'], who);                              // 1.48.0: a1205245
    assert.equal(rec(O, out, who, SIX), O.empty_text(SIX));
  }
});

run('fills ten listed slots and never the sixth', ({ outfits: O }) => {
  const [out, log] = O.apply(T.save(), { lucia: 'all', jason: 'all' });
  for (const x of log.filter((x) => x.what === 'outfits')) assert.deepEqual(x.slots, O.LISTED.map(fl.hexid));
  for (const who of ['lucia', 'jason']) {
    assert.equal(rec(O, out, who, SIX), O.empty_text(SIX));
    const c = T.chars(O, out)[who];
    assert.deepEqual([c.inUse, c.empty, c.free], [10, 0, 0]);
  }
});

run('a place or replace into the sixth is refused', ({ outfits: O }) => {
  const i = O.ORDER.lucia[0];
  assert.equal(T.code(() => O.apply(T.save(), { lucia: { add: [i], place: { [i]: 'a1205245' } } })), 'not_offered');
  const full = T.save({ lucia: T.full_outfits(), lucia_owned: T.OWN });
  const rep = { lucia: { add: [i], clear: ['a1205245'], place: { [i]: 'a1205245' } } };
  assert.equal(T.code(() => O.apply(full, rep)), 'not_offered');
});

run('an outfit already there can be emptied and still counts', ({ outfits: O }) => {
  // a save 1.48.0 put an outfit into a1205245: it counts towards the 10, the page sees it as unlisted, and clearing it
  // frees room for a listed slot
  const b = T.save({ jason: T.own_in([...O.LISTED.slice(0, 9), SIX]) });
  const c = T.chars(O, b).jason;
  assert.deepEqual([c.inUse, c.empty, c.free], [10, 1, 0]);
  assert.deepEqual(c.outfitSlots.filter((s) => s.slot === 'a1205245').map((s) => s.listed), [false]);
  const i = O.ORDER.jason[0];
  T.same(assert, O.apply(b, { jason: [i] }), b);                                // no room under the 10
  const [out, log] = O.apply(b, { jason: { add: [i], clear: ['a1205245'] } });
  assert.equal(rec(O, out, 'jason', SIX), O.empty_text(SIX));
  assert.deepEqual(log.find((x) => x.outfits).slots, [fl.hexid(O.LISTED[9])]);
});

run('game-written saves', ({ outfits: O }, t) => {
  const saves = realSaves();
  if (!saves.length) return t.skip('no game-written save on this computer');
  for (const { slot, jsav: b } of saves) {
    for (const who of ['lucia', 'jason']) {
      assert.equal(rec(O, b, who, SIX), O.empty_text(SIX), `${slot} ${who}`);  // the game itself never fills it
      const c = T.chars(O, b)[who];
      const open = c.outfits.filter((o) => o.state === 'add').map((o) => o.id);
      if (!open.length) continue;
      const [out, log] = O.apply(b, { [who]: open });
      assert.equal(rec(O, out, who, SIX), O.empty_text(SIX), `${slot} ${who}`);
      const written = log.filter((x) => x.outfits).flatMap((x) => x.slots);
      assert.ok(!written.includes('a1205245'));
      assert.equal(T.chars(O, out)[who].inUse, 10, `${slot} ${who}`);
      assert.equal(T.code(() => O.apply(b, { [who]: { add: open.slice(0, 1), place: { [open[0]]: 'a1205245' } } })), 'not_offered');
    }
  }
});
