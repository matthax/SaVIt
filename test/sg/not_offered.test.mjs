// Port of NotHGM/save-garage tests/test_not_offered.py (GPL-3.0, with the additional terms in NOTICE): a pick an older
// version offered and this one doesn't (1.48.0 took Lucia's "Officer XXX" saved outfit out, outfits.RETIRED) is left out
// instead of refusing the whole save; refusals that remain say which item they were about (FeatureError detail). On the
// synthetic save of outfits.test.mjs.
//
// savedit.apply({'outfits': X}) is outfits.apply(X) and {'items': X} items.apply(X); {'items': X, 'outfits': Y} is
// items.apply then outfits.apply, savedit.apply's order. The note savedit.apply adds for a retired pick (skippedPicks)
// comes from SaVIt's lib/sg/apply.mjs, checked below with outfits.retired_picks it is built from.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';

const L = await T.load('outfits', 'items');
const run = (name, fn, todo = L.todo) => test(name, { todo: todo || false }, (t) => (todo ? undefined : fn(L.mods, t)));
const IC = data('itemcatalog');
const OFFICER = 'l-ca6379ea';                                                    // Lucia's "Officer XXX", offered up to 1.47.0
const DIRT_BIKE = 'l-563e915a';
const base = () => T.save({ lucia: T.own_outfit(), lucia_owned: T.OWN });
const garment = () => IC.ITEMS.find((e) => e.l === 4 && e.c === 'L' && !T.OWN.includes(e.id)).id;
function both({ items, outfits: O }, b, edits) {
  let log = [];
  if (edits.items) { const r = items.apply(b, edits.items); b = r[0]; log = log.concat(r[1]); }
  if (edits.outfits) { const r = O.apply(b, edits.outfits); b = r[0]; log = log.concat(r[1]); }
  return [b, log];
}

// ---------------------------------------------------------------- RetiredOutfit
run('retired and not offered', ({ outfits: O }) => {
  assert.ok(!(OFFICER in O.BY_ID));
  assert.equal(O.RETIRED[OFFICER][0], 'lucia');
  assert.ok(Object.keys(O.RETIRED).every((i) => !(i in O.BY_ID)));
});

run('the report: saved, the outfit left out', (mods) => {
  // Wardrobe picks with the old outfit pick kept from an earlier save: saved exactly as without the old pick
  const b = base();
  const edits = { items: { add: [{ owner: 'lucia', item: garment() }] }, outfits: { lucia: [OFFICER] } };
  const [out] = both(mods, b, edits);
  assert.ok(!out.equals(b));
  const [want] = both(mods, b, { items: edits.items });
  assert.ok(out.equals(want));
  assert.deepEqual(mods.outfits.retired_picks(edits.outfits), { lucia: ['Officer XXX'] });   // what the note names
});

// savedit.apply is SaVIt's lib/sg/apply.mjs
run("the report: savedit.apply's note (skippedPicks)", async () => {
  const { apply } = await import('../../lib/sg/apply.mjs');
  const b = base();
  const edits = { items: { add: [{ owner: 'lucia', item: garment() }] }, outfits: { lucia: [OFFICER] } };
  const [out, log] = await apply(b, edits);
  assert.ok(!out.equals(b));
  const [want] = await apply(b, { items: edits.items });
  assert.ok(out.equals(want));                                                   // exactly as without the old pick
  const note = log.filter((x) => x.skippedPicks);
  assert.equal(note.length, 1);
  assert.deepEqual(note[0].skippedPicks, ['Officer XXX']);
  assert.ok(note[0].label.includes('Officer XXX'));
  assert.equal(note[0].what, 'outfits');
  // next to outfits still offered
  const [, log2] = await apply(b, { outfits: { lucia: [OFFICER, DIRT_BIKE] } });
  assert.ok(log2.some((x) => JSON.stringify(x.skippedPicks) === JSON.stringify(['Officer XXX'])));
  // on their own they change nothing, and say nothing
  const [alone, log3] = await apply(b, { outfits: { lucia: [OFFICER] } });
  assert.ok(alone.equals(b));
  assert.deepEqual(log3, []);
});

run('next to outfits still offered', ({ outfits: O }) => {
  const b = base();
  const [out, log] = O.apply(b, { lucia: [OFFICER, DIRT_BIKE] });
  const [want] = O.apply(b, { lucia: [DIRT_BIKE] });
  assert.ok(out.equals(want));
  assert.deepEqual(log.filter((x) => x.what === 'outfits' && 'outfits' in x).map((x) => x.outfits), [[DIRT_BIKE]]);
  assert.deepEqual(O.retired_picks({ lucia: [OFFICER, DIRT_BIKE] }), { lucia: ['Officer XXX'] });
  // placed: the place goes with the pick
  const [out2] = O.apply(b, { lucia: { add: [OFFICER], clear: ['e251a9c6'], place: { [OFFICER]: 'e251a9c6' } } });
  assert.ok(out2.equals(O.apply(b, { lucia: { add: [], clear: ['e251a9c6'] } })[0]));
  assert.deepEqual(O.retired_picks({ lucia: { add: [OFFICER] } }), { lucia: ['Officer XXX'] });
  assert.deepEqual(O.retired_picks({ jason: [OFFICER] }), {});                  // never Jason's
  assert.deepEqual(O.retired_picks('all'), {});
});

run('alone it changes nothing', ({ outfits: O }) => {
  const b = base();
  T.same(assert, O.apply(b, { lucia: [OFFICER] }), b);
  assert.deepEqual(O.classify(b, { lucia: [OFFICER] }), [[], []]);
});

run('the other character is still refused, and named', ({ outfits: O }) => {
  const b = base();
  assert.equal(T.refusal(() => O.apply(b, { jason: [OFFICER] }))[0], 'not_offered');   // never Jason's
  const [code, detail] = T.refusal(() => O.apply(b, { lucia: [T.by('jason', 'SWAT').id] }));
  assert.equal(code, 'not_offered');
  assert.ok(detail.includes('SWAT'));
  assert.ok(detail.includes('Lucia'));
  assert.deepEqual(T.refusal(() => O.apply(b, { jason: ['j-00000000'] })), ['not_offered', "Saved outfit j-00000000 can't be given to Jason"]);
});

// ---------------------------------------------------------------- NamedRefusals
run('named refusals: items', ({ items }) => {
  const b = base();
  const jasonOnly = IC.ITEMS.find((e) => e.c === 'J' && e.t);
  let [code, detail] = T.refusal(() => items.apply(b, { add: [{ owner: 'lucia', item: jasonOnly.id }] }));
  assert.equal(code, 'not_offered');
  assert.ok(detail.includes(jasonOnly.t));
  assert.ok(detail.includes(`0x${jasonOnly.id.toUpperCase()}`));
  assert.ok(detail.includes('Lucia'));
  assert.deepEqual(T.refusal(() => items.apply(b, { add: [{ owner: 'lucia', item: '12345678' }] })), ['not_offered', 'Item 0x12345678 is not in the catalogue']);
  const part = IC.ITEMS.find((e) => e.k === 'attachment' && e.g.length === 1);
  const other = Object.keys(IC.GUNS).find((w) => !part.g.includes(w));
  [code, detail] = T.refusal(() => items.apply(b, { add: [{ owner: 'lucia', item: part.id, gun: other }] }));
  assert.equal(code, 'not_offered');
  assert.ok(detail.includes(`0x${part.id.toUpperCase()}`));
  assert.ok(detail.includes(`0x${other.toUpperCase()}`));
});

test('named refusals: guns', () => {
  assert.deepEqual(T.refusal(() => guns._parse_specs(['0x12345678'], [])), ['not_offered', 'Weapon 0x12345678 is not offered here']);
  assert.ok(guns._what(0xacbf3e81).includes("'Hillinger M306'"));
});

test('named refusals: the code is still the code', () => {
  const e = new fl.FeatureError('not_offered', 'something');
  assert.deepEqual([e.code, e.detail], ['not_offered', 'something']);
  assert.ok(!('detail' in new fl.FeatureError('not_offered')));
  // save-garage: an instance of savedit.SaveError, the engine's base; here the base is money.SaveError (lib/sg/savedit.mjs's
  // SaveError is a sibling subclass of it, not FeatureError's base)
  assert.ok(e instanceof M.SaveError);
});
