// Port of NotHGM/save-garage tests/test_nails_156.py (GPL-3.0, with the additional terms in NOTICE). 1.56.0: the nail
// salon (nails.mjs). It reads Lucia's manicure and pedicure from the save (not every option as applied), keeps the one
// nail polish she picks (taking the rest out) and takes them all off, back to natural nails. Built on the wardrobe test
// pattern (wardrobesynth.save + the edit pipeline).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import * as items from '../../lib/sg/items.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as nails from '../../lib/sg/nails.mjs';
import * as A from '../../lib/sg/apply.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as synth from './synth.mjs';
import * as T from './wardrobesynth.mjs';

const ITEMS = data('itemcatalog').ITEMS;
const _nails = (kind) => {
  const slot = kind === 'manicure' ? '908ce235' : '6d815602', k = kind === 'manicure' ? 'nail_polish' : 'toenail_polish';
  return ITEMS.filter((e) => e.k === k && e.c.includes('L') && e.s === slot).map((e) => e.id);
};
const MANI = _nails('manicure').slice(0, 4);
const PEDI = _nails('pedicure').slice(0, 3);
const code = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };

const clean = T.save({ lucia_owned: T.OWN });                    // a save with no nail polish rows: natural nails
const b = items.apply(clean, { add: [...MANI, ...PEDI].map((i) => ({ owner: 'lucia', item: i })) })[0];

test('fixture: the catalogue has nail polish for both kinds', () => {
  assert.equal(MANI.length, 4);
  assert.equal(PEDI.length, 3);
});

// ---- read: the actual state, not every option as applied
test('clean save reads natural', () => {
  const c = nails.read(clean).characters.lucia;
  assert.equal(c.problem, null);
  for (const kind of ['manicure', 'pedicure']) {
    assert.equal(c.kinds[kind].count, 0);
    assert.deepEqual(c.kinds[kind].rows, []);
    assert.equal(c.kinds[kind].applied, null);
  }
});

test('read reports owned but none applied', () => {
  const c = nails.read(b).characters.lucia.kinds;
  assert.equal(c.manicure.count, MANI.length);
  assert.equal(c.pedicure.count, PEDI.length);
  assert.deepEqual(new Set(c.manicure.rows.map((r) => r.id)), new Set(MANI));
  // "Add everything" rows are owned, none equipped: the page must not show them all as applied
  assert.equal(c.manicure.applied, null);
  assert.ok(!c.manicure.rows.some((r) => r.applied));
  assert.equal(c.pedicure.applied, null);
});

test('Jason has no nails', () => {
  const j = nails.read(b).characters.jason.kinds;
  assert.equal(j.manicure.count, 0);
  assert.equal(j.pedicure.count, 0);
});

// ---- pick a different set: keep one, take the rest out
test('keep one manicure removes the rest', () => {
  const kept = MANI[1];
  const [out, log] = nails.apply(b, { lucia: { manicure: kept } });
  const c = nails.read(out).characters.lucia.kinds;
  assert.equal(c.manicure.count, 1);
  assert.equal(c.manicure.rows[0].id, kept);
  assert.equal(c.pedicure.count, PEDI.length);                  // the other slot is untouched
  const entry = log.find((l) => l.feature === 'nails');
  assert.equal(entry.kept, kept);
  assert.notEqual(entry.to, 'Natural (no polish)');                       // a kept polish without a known name still reads as kept
  guns._view(guns._inventories(new fl.Save(out).text(M.SEC_INV))[1][0], 'lucia');   // inventory still valid
});

test('keep one each in one edit', () => {
  const [out] = nails.apply(b, { lucia: { manicure: MANI[0], pedicure: PEDI[2] } });
  const c = nails.read(out).characters.lucia.kinds;
  assert.deepEqual([c.manicure.count, c.pedicure.count], [1, 1]);
  assert.equal(c.manicure.rows[0].id, MANI[0]);
  assert.equal(c.pedicure.rows[0].id, PEDI[2]);
});

// ---- Remove / none: back to natural, no polish row (the valid default a game save holds)
test('remove clears to natural', () => {
  const [out] = nails.apply(b, { lucia: { manicure: 'none', pedicure: 'none' } });
  const c = nails.read(out).characters.lucia.kinds;
  assert.equal(c.manicure.count, 0);
  assert.equal(c.pedicure.count, 0);
  // back to exactly the natural-nail inventory the clean save had
  assert.deepEqual(synth.sections(out)[M.SEC_INV], synth.sections(clean)[M.SEC_INV]);
});

// ---- refusals and no-ops
test('a pick not owned is refused', () => assert.equal(code(() => nails.apply(b, { lucia: { manicure: 'deadbeef' } })), 'not_offered'));
test('an unknown kind is refused', () => assert.equal(code(() => nails.apply(b, { lucia: { eyebrows: MANI[0] } })), 'bad_request'));
test('bad requests', () => {
  for (const bad of [null, [], { bob: {} }, { lucia: 'none' }, { lucia: { manicure: 5 } }, { lucia: { manicure: 'xyz' } }]) {
    assert.equal(code(() => nails.apply(b, bad)), 'bad_request', JSON.stringify(bad));
  }
});

test('keeping the only row changes nothing', () => {
  const [once] = nails.apply(b, { lucia: { manicure: MANI[0], pedicure: PEDI[0] } });
  const [again, log] = nails.apply(once, { lucia: { manicure: MANI[0], pedicure: PEDI[0] } });
  assert.equal(again, once);
  assert.deepEqual(log, []);
});

test('remove on a natural save is a no-op', () => {
  const [out, log] = nails.apply(clean, { lucia: { manicure: 'none' } });
  assert.equal(out, clean);
  assert.deepEqual(log, []);
});

// ---- the whole pipeline, the way the page sends it
test('through the edit pipeline', async () => {
  const [out, log] = await A.apply(b, { nails: { lucia: { manicure: MANI[3], pedicure: 'none' } } });
  const c = nails.read(out).characters.lucia.kinds;
  assert.equal(c.manicure.count, 1);
  assert.equal(c.manicure.rows[0].id, MANI[3]);
  assert.equal(c.pedicure.count, 0);
  assert.ok(log.some((l) => l.feature === 'nails'));
});
