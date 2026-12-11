// Port of NotHGM/save-garage tests/test_outfit_remove_152.py (GPL-3.0, with the additional terms in NOTICE): 1.52.0, two
// wardrobe reports against 1.51.0, on the small synthetic save of outfits.test.mjs (nothing from a real save).
// 1. "All I did was take something off": a piece the slot's record holds already stays writable there (outfiteditor KEPT
//    PIECES); a refusal names the outfit. All of it is the Outfit editor's: todo until outfiteditor is ported.
// 2. "You remove them, they still show": a removed outfit is the game's empty record when saved and frees its slot, and
//    the same edit again changes nothing (outfits.apply); the Outfit editor reads it empty too (todo until outfiteditor).
//
// savedit.apply({'outfits': X}) is outfits.apply(X); a savedit.apply with both 'outfits' and 'outfitEditor' needs the
// Edit tab's whole apply with the Outfit editor (todo). Left out: PageModel and PageWords, which run or read save-garage's
// own page (ui/app.js); SaVIt's page is its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';

const L = await T.load('outfits', 'items');
const LX = await T.load('outfits', 'items', 'equip', 'outfiteditor');
const run = (name, fn, todo = L.todo) => test(name, { todo: todo || false }, (t) => (todo ? undefined : fn(L.mods, t)));
const runX = (name, fn) => test(name, { todo: LX.todo || false }, (t) => (LX.todo ? undefined : fn(LX.mods, t)));

const D = data('outfitdata');
const SPARE = 0x6d89bedc;
const OTHER = 0x563e915a;
const GAITER = '796bab68';                                                       // The Cartel Heist neck gaiter: a costume piece, no wardrobe item
const hex = (x) => fl.hexid(x);
const bundled = (who, name) => D.OUTFITS.find((o) => o.who === who && o.name === name);
const slot_of = (X, b, who, slot) => X.read(b).characters.find((c) => c.key === who).slots.find((s) => s.slot === hex(slot));
const refusal = (fn) => { try { fn(); } catch (e) { if (e instanceof fl.FeatureError || e?.code) return e; throw e; } return null; };

// ---------------------------------------------------------------- 1. take off a piece (the Outfit editor)
function heist(X) {
  // Lucia's The Cartel Heist in SPARE, as the game (or a bundled copy) wrote it: every piece of the game outfit
  const o = bundled('lucia', 'The Cartel Heist');
  assert.ok(o.kits.some(([g]) => g === GAITER));
  const b0 = T.save({ lucia: T.own_outfit(), lucia_owned: T.OWN });
  const [b] = X.apply(b0, { lucia: { slots: { [hex(SPARE)]: { kits: o.kits, label: o.label } } } });
  return [o, b, (kits) => ({ kits, label: o.label })];
}

runX('taking a piece off keeps the rest', ({ outfiteditor: X }) => {
  const [o, b, target] = heist(X);
  const first = o.kits.map(([g]) => g).find((g) => g !== GAITER);
  const rest = o.kits.filter((k) => k[0] !== first);
  const edit = { lucia: { slots: { [hex(SPARE)]: target(rest) }, acknowledgeUnverified: true } };
  for (const codes of Object.values(X.check_pieces(b, edit).lucia[hex(SPARE)])) assert.ok(!codes.includes('unowned_garment'));
  const [out] = X.apply(b, edit);                                               // savedit.apply({'outfitEditor': ...})
  assert.deepEqual(slot_of(X, out, 'lucia', SPARE).kits.map((k) => k.id), rest.map(([g]) => g));
  assert.ok(slot_of(X, out, 'lucia', SPARE).kits.some((k) => k.id === GAITER));
});

runX('not into another outfit', ({ outfiteditor: X }) => {
  const [o, b, target] = heist(X);
  const mix = [[GAITER, Object.fromEntries(o.kits)[GAITER]], [T.OWN[0], '44e21c90']];
  const e = refusal(() => X.apply(b, { lucia: { slots: { [hex(OTHER)]: target(mix) }, acknowledgeUnverified: true } }));
  assert.equal(e.code, 'unowned_garment');
  assert.deepEqual([e.detail, e.part, e.field], [GAITER, 'outfitEditor', `lucia:${hex(OTHER)}`]);
});

runX('the proven refusals stay', ({ outfiteditor: X, equip }) => {
  const [o, b, target] = heist(X);
  const hid = [...equip.HIDES.lucia.keys()][0];                                     // a piece a PS5 showed hiding a whole outfit
  const kits = [...o.kits.slice(1), [hex(hid), '44e21c90']];
  const e = refusal(() => X.apply(b, { lucia: { slots: { [hex(SPARE)]: target(kits) }, acknowledgeUnverified: true } }));
  assert.deepEqual([e.code, e.field], ['hides_outfit', `lucia:${hex(SPARE)}`]);
});

// savedit.apply is SaVIt's lib/sg/apply.mjs: its error carries the code, the garment, and part and field for the page
runX('the job error names the outfit', async ({ outfiteditor: X }) => {
  const { apply } = await import('../../lib/sg/apply.mjs');
  const [o, b, target] = heist(X);
  const mix = [[GAITER, Object.fromEntries(o.kits)[GAITER]], [T.OWN[0], '44e21c90']];
  const e = await apply(b, { outfitEditor: { lucia: { slots: { [hex(OTHER)]: target(mix) }, acknowledgeUnverified: true } } }).then(() => null, (x) => x);
  assert.ok(e, 'refused');
  assert.deepEqual([e.code ?? e.message, e.detail, e.part, e.field], ['unowned_garment', GAITER, 'outfitEditor', `lucia:${hex(OTHER)}`]);
});

// ---------------------------------------------------------------- 2. a removed outfit frees its slot
run('removed is empty, frees room and stays gone', ({ outfits: O }) => {
  const b = T.save({ lucia: T.full_outfits(), lucia_owned: T.OWN });
  let c = T.chars(O, b).lucia;
  assert.deepEqual([c.inUse, c.free], [11, 0]);
  const clear = hex(SPARE);
  const [out] = O.apply(b, { lucia: { add: [], clear: [clear] } });
  const t = new fl.Save(out).text(O.SEC);
  assert.equal(O._slots(t, O._layout(t).lucia).get(SPARE), O.empty_text(SPARE)); // the game's own empty record
  c = T.chars(O, out).lucia;
  assert.equal(c.inUse, 10);
  assert.ok(c.outfitSlots.find((x) => x.slot === clear).empty);
  assert.deepEqual(O.apply(out, { lucia: { add: [], clear: [clear] } })[1], []);   // again: nothing
});

runX('removed reads empty in the Outfit editor too', ({ outfits: O, outfiteditor: X }) => {
  const b = T.save({ lucia: T.full_outfits(), lucia_owned: T.OWN });
  const [out] = O.apply(b, { lucia: { add: [], clear: [hex(SPARE)] } });
  assert.ok(slot_of(X, out, 'lucia', SPARE).empty);
});

run('a removed slot takes a new outfit', ({ outfits: O }) => {
  const over = T.full_outfits();
  over.set(0xa1205245, [[], 0, 0]);                                             // 10 filled, slot 6 empty
  const b = T.save({ lucia: over, lucia_owned: T.OWN });
  assert.equal(T.chars(O, b).lucia.free, 0);
  const o = T.by('lucia', 'Nudist');
  const [out] = O.apply(b, { lucia: { add: [o.id], clear: [hex(SPARE)] } });
  assert.equal(T.chars(O, out).lucia.outfits.find((x) => x.id === o.id).state, 'has');
});

// the Outfit editor takes over a removed slot instead (the page drops the Remove: never both, outfit_slot_twice)
runX('a removed slot taken over by the Outfit editor (outfit_slot_twice)', async ({ outfiteditor: X }) => {
  const { apply } = await import('../../lib/sg/apply.mjs');
  const over = T.full_outfits();
  over.set(0xa1205245, [[], 0, 0]);
  const b = T.save({ lucia: over, lucia_owned: T.OWN });
  const target = { kits: [[T.OWN[0], '44e21c90']], label: 'cbe62f7c' };
  const both = { outfits: { lucia: { add: [], clear: [hex(SPARE)] } }, outfitEditor: { lucia: { slots: { [hex(SPARE)]: target } } } };
  const e = await apply(b, both).then(() => null, (x) => x);
  assert.equal(e?.code ?? e?.message, 'outfit_slot_twice');
  const [out] = await apply(b, { outfitEditor: { lucia: { slots: { [hex(SPARE)]: target } } } });
  assert.deepEqual(slot_of(X, out, 'lucia', SPARE).kits.map((k) => k.id), [T.OWN[0]]);
});

run('the outfit being worn stays', ({ outfits: O }) => {
  // THE OUTFIT BEING WORN: Lucia wears her saved outfit in e251a9c6; a Remove of it is left out with a line in the log,
  // the other Remove goes through
  const own = 0xe251a9c6;
  const entry = (h, over, active = 0x9d26590d) => {
    const recs = O.SLOTS.map((sl) => T.record(sl, ...(over.get(sl) ?? [sl === 0x1116fccb ? [[0x239be3cc, 0x44e21c90]] : [], 0, 0])));
    return { $key: `0x${hex(h)}`, '$0x05d6ce7c': recs, ...T.EMPTY_REST, '$0x6a7e136d': { $data: `0x${hex(active)}` } };
  };
  const lucia = T.own_outfit();
  lucia.set(SPARE, [[[parseInt(T.OWN[1], 16), 0x44e21c90]], O.OUTFIT_LABEL, 0]);
  const app = T.appearance(null, null, [entry(0x072b3ff4, new Map()), entry(0xd058819f, lucia, own)]);
  const b = T.save({ app, lucia_owned: T.OWN });
  let sl = Object.fromEntries(T.chars(O, b).lucia.outfitSlots.map((x) => [x.slot, x]));
  assert.deepEqual([sl[hex(own)].worn, sl[hex(SPARE)].worn], [true, false]);
  const [out, log] = O.apply(b, { lucia: { add: [], clear: [hex(own), hex(SPARE)] } });
  sl = Object.fromEntries(T.chars(O, out).lucia.outfitSlots.map((x) => [x.slot, x]));
  assert.deepEqual([sl[hex(own)].empty, sl[hex(SPARE)].empty], [false, true]);
  assert.deepEqual(log.filter((x) => x.kept).map((x) => x.kept), [hex(own)]);
});

runX('the Outfit editor marks leftovers', ({ outfits: O, outfiteditor: X }) => {
  const over = T.own_outfit();
  over.set(SPARE, [[], 0xe4cdbfa1, 0]);
  over.set(OTHER, [[], O.OUTFIT_LABEL, 0]);
  const b = T.save({ lucia: over });
  assert.deepEqual([slot_of(X, b, 'lucia', SPARE).leftover, slot_of(X, b, 'lucia', SPARE).empty], [true, false]);
  assert.equal(slot_of(X, b, 'lucia', OTHER).leftover, false);                  // a naked outfit the player saved: in use
});
