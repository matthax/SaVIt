// Port of NotHGM/save-garage tests/test_hideout_watches.py (GPL-3.0, with the additional terms in NOTICE): the gang
// hideout watch repair (hideoutwatches, issue #116, experimental). The Repair class needs the #116 reporter's saves and
// the Page class Save Garage's own page, so this keeps what applies here: the watch labels, the completion key, and on the
// real saves on this computer (read only, in memory) the bad requests and that a game-written save is left alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../../lib/sg/apply.mjs';
import * as gangs from '../../lib/sg/gangs.mjs';
import * as HW from '../../lib/sg/hideoutwatches.mjs';
import { realSaves } from './real.mjs';

const skip = !realSaves().length && 'no real saves on this computer';
const code = (fn) => { try { fn(); } catch (e) { return e.code; } return 'no error'; };

test('Page: labels for every watch in the game text', () => {
  for (const h of [0x415c4713, 0xee789964, 0xcf04c5b9]) assert.equal(gangs.ITEM_LABELS.get(h), 'Blanc & Giroux Watch');
  assert.equal(HW.BRANDS[gangs.ITEM_LABELS.get(0xf68c21a0)], 'crowex');
});

test('Repair: a completion key that changes no checklist line', () => {
  assert.ok(A.COMPLETION_ORDER.includes('hideoutWatches'));
  assert.ok(!A.COMPLETION_PARTS.includes('hideoutWatches'));
});

test('Repair: bad requests (real saves)', { skip }, () => {
  for (const { slot, jsav: b } of realSaves()) {
    for (const c of [null, { locations: 'some' }, { locations: [1] }, { other: 1 }, { locations: ['nowhere'] }]) {
      assert.throws(() => HW.apply(b, c), (e) => typeof e.code === 'string', `${slot} ${JSON.stringify(c)}`);
    }
    assert.equal(code(() => HW.apply(b, { locations: ['nowhere'] })), 'not_offered');
    assert.deepEqual(HW.apply(b, { locations: ['compoundpttyabandonedcommunitycenter'] })[1], []);   // nothing stuck there
  }
});

test('NotOffered: game-written saves are left alone (real saves)', { skip }, () => {
  for (const { slot, jsav: b } of realSaves()) {
    const r = HW.read(b);
    assert.equal(r.problem, undefined, slot);
    assert.equal(r.offered, false, slot);
    const [out, log] = HW.apply(b, { locations: 'all' });
    assert.equal(out, b);
    assert.deepEqual(log, []);
  }
});
