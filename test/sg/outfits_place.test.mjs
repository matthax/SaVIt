// Port of NotHGM/save-garage tests/test_outfits_place.py (GPL-3.0, with the additional terms in NOTICE): the nine saved
// outfits of Lucia's and seven of Jason's captured with the Leonida mod menu and tested on a PS5 (src 'leonida'), the
// nine more of Lucia's built with the Outfit Studio and tested in 1.48.0, and where an outfit goes now that there are more
// outfits than outfit slots: the first empty listed outfit slot in the save's order while fewer than 10 are filled, or the
// slot the player names ('place'), with the record's text exactly the source record's but for its slot key; never twice,
// never into one of the 20 game slots, and the same edit again changing nothing. On the small synthetic save of
// outfits.test.mjs (nothing from a real save).
//
// Left out: the two checks against files on save-garage's owner's machine (the PS5-tested save, the Outfit Studio queue).
// savedit.apply({'outfits': X}) is outfits.apply(X). copyedits is a later port: its test is todo.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';

const L = await T.load('outfits', 'items');
const run = (name, fn, todo = L.todo) => test(name, { todo: todo || false }, (t) => (todo ? undefined : fn(L.mods, t)));

const D = data('outfitdata');
const J = M.joaat;
const hex = (x) => fl.hexid(x);
const LEONIDA_ALL = D.OUTFITS.filter((o) => o.src === 'leonida' && o.who === 'lucia');
const LEONIDA = LEONIDA_ALL.filter((o) => /^l-[0-9a-f]{8}-ps5$/.test(o.id));        // the first nine, ids l-<slot>-ps5
const STUDIO = LEONIDA_ALL.filter((o) => !LEONIDA.includes(o));                      // the nine of 1.48.0
const JASON = D.OUTFITS.filter((o) => o.src === 'leonida' && o.who === 'jason');
// the 1.48.0 nine: id: [the slot it was tested in, label, the game's text, variant, kits, the Outfit Studio queue entry]
const WANT_S = {
  'l-day-release-ps5': ['563e915a', 'a4f1724d', 'Day Release', 'hi_vis_vest', 12, 'q-20261203-224207-14af'],
  'l-vcia-attendant-ps5': ['6d89bedc', '37108ffc', 'VCIA Takedown', 'flight_attendant', 10, 'q-20261203-224207-6717'],
  'l-vcia-hivis-ps5': ['9c0b9d3b', '37108ffc', 'VCIA Takedown', 'yellow_hi_vis', 6, 'q-20261203-224207-732d'],
  'l-cooties-ps5': ['9dc7a0b3', 'b5c5cbea', 'Cooties', 'bandana', 9, 'q-20261203-224207-addc'],
  'l-get-the-chop-ps5': ['b8a05664', '55224cae', 'Get the Chop', 'chapter_2_jacket', 9, 'q-20261203-224207-4dd7'],
  'l-police-ps5': ['ca6379ea', '6d7920f8', 'Police', 'cap_vest_jeans', 10, 'q-20261203-224207-2930'],
  'l-dirt-bike-ps5': ['fd375f91', 'c0d82033', 'Dirt Bike', 'blacked_out', 9, 'q-20261203-224207-49cc'],
  'l-hidden-charges-ps5': ['563e915a', '373641d7', 'Hidden Charges', 'hospital_gown', 3, 'q-20261203-224207-dc10'],
  'l-vcia-cream-ps5': ['6d89bedc', '37108ffc', 'VCIA Takedown', 'cream_suit', 9, 'q-20261203-230226-6ee5'],
};
// slot: [label, the game's text for it, the mission id the label is the joaat of, where one is known]
const WANT = {
  '9c0b9d3b': ['30005f6d', 'Jumpsuit', null], '9dc7a0b3': ['845ad609', 'Mall Rats', 'csc_drt_mall'],
  b8a05664: ['45a85dea', 'The AudaCity', null], '880274e1': ['62131f35', 'Prologue', 'int_prolo'],
  '6d89bedc': ['62131f35', 'Prologue', 'int_prolo'], '563e915a': ['d1e3e73e', "Dealer's Choice", 'clb_deal'],
  ca6379ea: ['050f6e37', 'Operation Savage Glory', 'coa_ship'], e251a9c6: ['e9816d77', 'The Cartel Heist', 'ban_final'],
  fd375f91: ['5f04e6e1', 'Bird in the Hand', 'coa_helis'],
};
// Jason's seven: slot: [label, the game's text for it, kits]
const WANT_J = {
  '6d89bedc': ['e9816d77', 'The Cartel Heist', 13], '880274e1': ['37108ffc', 'VCIA Takedown', 8],
  '9c0b9d3b': ['30005f6d', 'Jumpsuit', 8], '9dc7a0b3': ['050f6e37', 'Operation Savage Glory', 10],
  b8a05664: ['0ce5d246', 'Soldier', 19], ca6379ea: ['6d7920f8', 'Police', 16], fd375f91: ['5f04e6e1', 'Bird in the Hand', 11],
};
const BODY = 23;                                                                // the body/appearance items a captured look starts with
const rec = (O, b, who, slot) => T.rec(O, b, who, slot);
// Both characters' 20 game-slot records, as text.
function game_slots(O, b) {
  const t = new fl.Save(b).text(O.SEC);
  const sp = O._layout(t);
  const out = {};
  for (const w of Object.keys(sp)) for (const s of O.SLOTS) if (!O.OUTFIT_SLOTS.has(s)) { const [a, z] = sp[w].get(s); out[`${w}:${s}`] = t.slice(a, z); }
  return out;
}
const sec = (b, O) => new fl.Save(b).text(O.SEC);
const replaced = (t0, sp, pairs) => {
  let want = t0;
  for (const [a, z, nw] of pairs.map(([s, nw]) => [...sp.get(s), nw]).sort((x, y) => y[0] - x[0])) want = want.slice(0, a) + nw + want.slice(z);
  return want;
};

// ---------------------------------------------------------------- Data
run('data: leonida', ({ outfits: O, items }) => {
  assert.equal(LEONIDA.length, 9);
  assert.deepEqual(new Set(LEONIDA.map((o) => o.slot)), new Set(Object.keys(WANT)));
  assert.ok(!LEONIDA.some((o) => o.slot === 'a1205245'));                       // the Cartel Heist variant the game hid
  for (const o of LEONIDA) {
    const [label, name, mission] = WANT[o.slot];
    assert.deepEqual([o.who, o.label, o.name, o.flag], ['lucia', label, name, 0]);
    if (mission) assert.equal(hex(J(mission)), o.label);                       // the game's own text key
    assert.ok(o.id.startsWith('l-') && o.id.endsWith('-ps5'));
    assert.ok(o.kits.length > 0 && o.kits.length < BODY);                      // garments only, no captured look
    for (const [g] of o.kits) {
      const e = items.ITEMS.get(parseInt(g, 16));
      assert.ok(e === undefined || e === null || e.k === 'clothing' || e.k === 'piercing', g);   // no hair, makeup or face paint
    }
  }
  const prologue = LEONIDA.filter((o) => o.name === 'Prologue').map((o) => [o.slot, o.variant ?? null]).sort();
  assert.deepEqual(prologue, [['6d89bedc', 'hood_down'], ['880274e1', 'hood_up']]);
  const hoodie = Object.fromEntries(LEONIDA.filter((o) => o.variant).map((o) => [o.variant, Object.fromEntries(o.kits).eaba8bc0]));
  assert.deepEqual(hoodie, { hood_up: hex(J('hoodup')), hood_down: hex(J('hooddown')) });
  assert.ok(D.OUTFITS.filter((o) => o.name !== 'Prologue' && !STUDIO.includes(o) && o.id !== 'l-a1205245' && o.src !== 'game')
    .every((o) => !('variant' in o)));                                          // 'game': tools/gen_gamewardrobe.py; Waitress relabelled
  assert.deepEqual(O.ORDER.lucia.filter((x) => O.BY_ID[x].src !== 'game').slice(-18, -9), LEONIDA.map((o) => o.id));   // numbers kept
  for (const g of ['eaba8bc0', '82677fe6']) assert.equal(hex(J(D.NAMES[g])), g);
});

run('data: the studio nine', ({ outfits: O }) => {
  // the kits and labels the PS5 showed, ids and display names (name and variant) of their own, listed last
  assert.deepEqual(STUDIO.map((o) => o.id), Object.keys(WANT_S));
  assert.deepEqual(O.ORDER.lucia.filter((x) => O.BY_ID[x].src !== 'game').slice(-9), Object.keys(WANT_S));
  for (const o of STUDIO) {
    const [slot, label, name, variant, n] = WANT_S[o.id];
    assert.deepEqual([o.who, o.slot, o.label, o.name, o.variant ?? null, o.flag, o.src, o.kits.length], ['lucia', slot, label, name, variant, 0, 'leonida', n]);
    assert.ok(o.kits.length > 0 && o.kits.length < BODY);
  }
  const cream = STUDIO.find((o) => o.variant === 'cream_suit');
  assert.ok(!cream.kits.some(([g]) => g === 'e6756d72'));                      // the cream suit with it was hidden
  const shown = D.OUTFITS.filter((o) => o.who === 'lucia' && o.name).map((o) => `${o.name}|${o.variant ?? null}`);
  for (const o of STUDIO) assert.equal(shown.filter((x) => x === `${o.name}|${o.variant}`).length, 1, o.id);
  assert.equal(new Set(LEONIDA_ALL.map((o) => O._body(O.outfit_text(o)))).size, 18);
  const c = T.chars(O, T.save()).lucia;
  assert.ok(c.outfits.filter((x) => x.id in WANT_S).every((x) => x.tested));
});

test("data: the studio nine are the Outfit Studio queue's entries", { skip: "the Outfit Studio queue is save-garage's owner's file" }, () => {});

run('data: Jason', ({ outfits: O, items }) => {
  // his own slots, the game's labels and names, garments only, ids that clash with no other; the pieces that hid an
  // outfit on the PS5 left out
  assert.equal(JASON.length, 7);
  assert.deepEqual(new Set(JASON.map((o) => o.slot)), new Set(Object.keys(WANT_J)));
  assert.ok(Object.keys(WANT_J).every((s) => D.OUTFIT_SLOTS.includes(s)));
  for (const o of JASON) {
    const [label, name, n] = WANT_J[o.slot];
    assert.deepEqual([o.who, o.label, o.name, o.flag, o.kits.length], ['jason', label, name, 0, n]);
    assert.equal(o.id, `j-${o.slot}-ps5`);
    assert.ok(!('variant' in o));
    assert.ok(o.kits.length > 0 && o.kits.length < BODY);
    for (const [g] of o.kits) {
      const e = items.ITEMS.get(parseInt(g, 16));
      assert.ok(e === undefined || e === null || e.k === 'clothing' || e.k === 'piercing', g);
    }
  }
  assert.deepEqual(O.ORDER.jason.filter((i) => !O.BY_ID[i].story).slice(-7), JASON.map((o) => o.id));
  const kits = Object.fromEntries(JASON.map((o) => [o.name, o.kits.map(([g]) => g)]));
  assert.ok(!kits.Police.includes('7b3dc03d'));                                 // the camo shorts that hid the sheriff look
  assert.ok(!kits['Bird in the Hand'].includes('03fc7fc1'));                    // the green vest that hid it
  assert.ok(!kits['Bird in the Hand'].includes('82c4094b'));
  assert.ok(kits['Bird in the Hand'].includes('960ac1f8'));                     // the headset
  // Jumpsuit, Soldier and Police share a label with one of his bundled outfits, but not the record
  for (const name of ['Jumpsuit', 'Soldier', 'Police']) {
    const mine = JASON.find((o) => o.name === name);
    const old = D.OUTFITS.find((o) => o.who === 'jason' && o.name === name && (o.src === 'both' || o.src === 'mega'));
    assert.equal(old.label, mine.label);
    assert.notEqual(O._body(O.outfit_text(old)), O._body(O.outfit_text(mine)));
  }
});

test('data: the records are the tested ones', { skip: "the PS5-tested Leonida save is save-garage's owner's file" }, () => {});

// ---------------------------------------------------------------- Leonida
run('the nine write in order', ({ outfits: O }) => {
  // on a save with every outfit slot empty the nine go into the first nine listed outfit slots (a1205245 skipped), in
  // outfitdata's order, each the source record with only its key changed; nothing else changes; again changes nothing
  const b = T.save();
  const [out, log] = O.apply(b, { lucia: LEONIDA.map((o) => o.id) });
  const slots = O.LISTED.slice(0, 9);
  assert.ok(!slots.includes(0xa1205245));
  const t0 = sec(b, O);
  assert.equal(sec(out, O), replaced(t0, O._layout(t0).lucia, LEONIDA.map((o, k) => [slots[k], O.outfit_text(o, slots[k])])));
  const lo = log.find((x) => x.what === 'outfits');
  assert.deepEqual([lo.to, lo.outfits, lo.slots], [9, LEONIDA.map((o) => o.id), slots.map(hex)]);
  const c = T.chars(O, out).lucia;
  assert.deepEqual([c.free, c.empty, c.inUse], [1, 1, 9]);
  const st = Object.fromEntries(c.outfits.map((o) => [o.id, [o.state, o.at]]));
  assert.ok(LEONIDA.every((o, k) => st[o.id][0] === 'has' && st[o.id][1] === hex(slots[k])));
  assert.ok(c.outfits.every((x) => x.tested === (x.src === 'leonida' || Boolean(O.BY_ID[x.id].tested))));
  T.same(assert, O.apply(out, { lucia: LEONIDA.map((o) => o.id) }), out);
  assert.deepEqual(game_slots(O, out), game_slots(O, b));
});

run('into other empty slots', ({ outfits: O }) => {
  // with seven bundled outfits in the first seven listed slots, the nine go into the listed slots left, in the save's
  // order, until 10 are filled; a1205245 stays empty
  const [b] = O.apply(T.save(), { lucia: ['l-563e915a', 'l-6d89bedc', 'l-880274e1', 'l-9c0b9d3b', 'l-9dc7a0b3', 'l-a1205245', 'l-b8a05664'] });
  const left = O.OUTFIT_ORDER.filter((s) => rec(O, b, 'lucia', s) === O.empty_text(s));
  assert.deepEqual(left.map(hex), ['a1205245', 'e251a9c6', 'fd375f91', 'fefd631d']);
  let [out, log] = O.apply(b, { lucia: 'all' });
  let lo = log.find((x) => x.what === 'outfits');
  assert.deepEqual(Object.fromEntries(lo.outfits.map((x, k) => [x, lo.slots[k]])), { 'l-e251a9c6': 'e251a9c6', 'l-fd375f91': 'fd375f91', 'l-fefd631d': 'fefd631d' });
  assert.equal(rec(O, out, 'lucia', 0xa1205245), O.empty_text(0xa1205245));
  // the nine alone: the first three into the three listed slots left, with only the key changed
  [out, log] = O.apply(b, { lucia: LEONIDA.map((o) => o.id) });
  lo = log.find((x) => x.what === 'outfits');
  const byId = Object.fromEntries(LEONIDA.map((o) => [o.id, o]));
  const placed = Object.fromEntries(lo.outfits.map((x, k) => [x, lo.slots[k]]));
  assert.deepEqual(placed, { 'l-9c0b9d3b-ps5': 'e251a9c6', 'l-9dc7a0b3-ps5': 'fd375f91', 'l-b8a05664-ps5': 'fefd631d' });
  for (const [i, s] of Object.entries(placed)) {
    const r = rec(O, out, 'lucia', parseInt(s, 16));
    assert.equal(r, O.outfit_text(byId[i], parseInt(s, 16)));
    assert.equal(O._body(r), O._body(O.outfit_text(byId[i])));
    assert.equal(JSON.parse(r).$key, `0x${s}`);
    if (s === byId[i].slot) assert.equal(r, O.outfit_text(byId[i]));           // in its own slot: the source record itself
  }
  const c = T.chars(O, out).lucia;
  assert.deepEqual([c.free, c.empty, c.inUse], [0, 0, 10]);
  const nine = new Set(LEONIDA.map((o) => o.id));
  assert.deepEqual(c.outfits.filter((x) => nine.has(x.id)).map((x) => x.state), [...Array(3).fill('has'), ...Array(6).fill('slot_in_use')]);
  assert.deepEqual(Object.fromEntries(c.outfitSlots.filter((x) => ['e251a9c6', 'a1205245'].includes(x.slot)).map((x) => [x.slot, x.has])),
    { e251a9c6: 'l-9c0b9d3b-ps5', a1205245: null });
  T.same(assert, O.apply(out, { lucia: LEONIDA.map((o) => o.id) }), out);
  assert.deepEqual(game_slots(O, out), game_slots(O, b));
});

run('place replaces a chosen slot', ({ outfits: O }) => {
  // 'place' puts an outfit into the slot the player names: a slot being cleared (a replace), or an empty one
  const full = T.save({ lucia: T.full_outfits(), lucia_owned: T.OWN });
  const bird = LEONIDA.find((o) => o.name === 'Bird in the Hand');
  assert.equal(T.chars(O, full).lucia.outfits.find((x) => x.id === bird.id).state, 'slot_in_use');
  const choice = { lucia: { add: [bird.id], clear: ['9c0b9d3b'], place: { [bird.id]: '9c0b9d3b' } } };
  const [out, log] = O.apply(full, choice);
  assert.equal(rec(O, out, 'lucia', 0x9c0b9d3b), O.outfit_text(bird, 0x9c0b9d3b));
  const t0 = sec(full, O);
  const [a, z] = O._layout(t0).lucia.get(0x9c0b9d3b);
  assert.equal(sec(out, O), t0.slice(0, a) + O.outfit_text(bird, 0x9c0b9d3b) + t0.slice(z));   // exactly that one record changed
  assert.deepEqual(log.filter((x) => x.what === 'outfits').map((x) => [x.label, x.slots]), [['Saved outfits added (Lucia)', ['9c0b9d3b']]]);
  T.same(assert, O.apply(out, choice), out);                                    // the same replace again: nothing
  // into an empty slot that isn't the first one (and not its own)
  const b = T.save();
  const [out2] = O.apply(b, { lucia: { add: [bird.id], place: { [bird.id]: 'fefd631d' } } });
  assert.equal(rec(O, out2, 'lucia', 0xfefd631d), O.outfit_text(bird, 0xfefd631d));
  assert.equal(rec(O, out2, 'lucia', parseInt(bird.slot, 16)), O.empty_text(parseInt(bird.slot, 16)));
  // a slot in use that isn't being cleared: skipped, nothing written
  T.same(assert, O.apply(full, { lucia: { add: [bird.id], place: { [bird.id]: '9c0b9d3b' } } }), full);
  // the chosen slot isn't given to another outfit, and the others still find the first free slot
  const [, log3] = O.apply(b, { lucia: { add: [bird.id, 'l-563e915a'], place: { [bird.id]: '563e915a' } } });
  const lo = log3.find((x) => x.what === 'outfits');
  assert.deepEqual(Object.fromEntries(lo.outfits.map((x, k) => [x, lo.slots[k]])), { 'l-563e915a': '6d89bedc', [bird.id]: '563e915a' });
});

run('a moved outfit counts as in the save', ({ outfits: O }) => {
  // an outfit in another slot than its own is 'has' there; adding it, or 'all', never writes it twice; clearing that slot
  // and adding it puts it into the first free slot
  const b = T.save();
  const jump = LEONIDA[0];
  const [out] = O.apply(b, { lucia: { add: [jump.id], place: { [jump.id]: 'fefd631d' } } });
  const x = T.chars(O, out).lucia.outfits.find((y) => y.id === jump.id);
  assert.deepEqual([x.state, x.at], ['has', 'fefd631d']);
  T.same(assert, O.apply(out, { lucia: [jump.id] }), out);
  const [allout] = O.apply(out, { lucia: 'all' });
  assert.equal(sec(allout, O).split(O._body(O.outfit_text(jump))).length - 1, 1);
  const [back] = O.apply(out, { lucia: { add: [jump.id], clear: ['fefd631d'] } });
  assert.equal(rec(O, back, 'lucia', 0x563e915a), O.outfit_text(jump, 0x563e915a));
  assert.equal(rec(O, back, 'lucia', 0xfefd631d), O.empty_text(0xfefd631d));
});

run("Jason's seven write exactly", ({ outfits: O }) => {
  const b = T.save();
  const ids = JASON.map((o) => o.id);
  const [out, log] = O.apply(b, { jason: ids });
  const slots = O.LISTED.slice(0, 7);
  const t0 = sec(b, O);
  assert.equal(sec(out, O), replaced(t0, O._layout(t0).jason, JASON.map((o, k) => [slots[k], O.outfit_text(o, slots[k])])));
  const lo = log.find((x) => x.what === 'outfits');
  assert.deepEqual([lo.to, lo.outfits, lo.slots], [7, ids, slots.map(hex)]);
  const c = T.chars(O, out);
  assert.deepEqual([c.jason.free, c.jason.empty, c.jason.inUse, c.lucia.free], [3, 3, 7, 10]);
  const st = Object.fromEntries(c.jason.outfits.map((o) => [o.id, [o.state, o.at, o.tested]]));
  assert.ok(JASON.every((o, k) => st[o.id][0] === 'has' && st[o.id][1] === hex(slots[k]) && st[o.id][2] === true));
  assert.ok(c.jason.outfits.every((x) => x.tested === (x.src === 'leonida' || Boolean(O.BY_ID[x.id].tested))));
  T.same(assert, O.apply(out, { jason: ids }), out);
  assert.deepEqual(game_slots(O, out), game_slots(O, b));
});

run('Jason into other empty slots', ({ outfits: O }) => {
  const [b] = O.apply(T.save(), { jason: ['j-563e915a', 'j-6d89bedc', 'j-880274e1', 'j-9c0b9d3b', 'j-9dc7a0b3', 'j-a1205245', 'j-b8a05664'] });
  const left = O.OUTFIT_ORDER.filter((s) => rec(O, b, 'jason', s) === O.empty_text(s));
  assert.deepEqual(left.map(hex), ['a1205245', 'e251a9c6', 'fd375f91', 'fefd631d']);
  const [out, log] = O.apply(b, { jason: JASON.map((o) => o.id) });
  const lo = log.find((x) => x.what === 'outfits');
  const placed = Object.fromEntries(lo.outfits.map((x, k) => [x, lo.slots[k]]));
  assert.deepEqual(placed, { 'j-6d89bedc-ps5': 'e251a9c6', 'j-880274e1-ps5': 'fd375f91', 'j-9c0b9d3b-ps5': 'fefd631d' });
  const byId = Object.fromEntries(JASON.map((o) => [o.id, o]));
  for (const [i, s] of Object.entries(placed)) assert.equal(rec(O, out, 'jason', parseInt(s, 16)), O.outfit_text(byId[i], parseInt(s, 16)));
  const c = T.chars(O, out).jason;
  assert.deepEqual([c.free, c.empty], [0, 0]);
  assert.equal(rec(O, out, 'jason', 0xa1205245), O.empty_text(0xa1205245));
  assert.deepEqual(c.outfits.filter((x) => x.src === 'leonida').map((x) => x.state), [...Array(3).fill('has'), ...Array(4).fill('slot_in_use')]);
  T.same(assert, O.apply(out, { jason: JASON.map((o) => o.id) }), out);
  assert.deepEqual(game_slots(O, out), game_slots(O, b));
});

run('Jason replace', ({ outfits: O }) => {
  // every one of Jason's outfit slots in use: the tested Soldier replaces the slot the player clears, only that record
  // changes; never a1205245
  const full = T.save({ jason: T.full_outfits() });
  const soldier = JASON.find((o) => o.name === 'Soldier');
  assert.equal(T.chars(O, full).jason.outfits.find((x) => x.id === soldier.id).state, 'slot_in_use');
  const choice = { jason: { add: [soldier.id], clear: ['fefd631d'], place: { [soldier.id]: 'fefd631d' } } };
  const [out] = O.apply(full, choice);
  const t0 = sec(full, O);
  const [a, z] = O._layout(t0).jason.get(0xfefd631d);
  assert.equal(sec(out, O), t0.slice(0, a) + O.outfit_text(soldier, 0xfefd631d) + t0.slice(z));
  T.same(assert, O.apply(out, choice), out);
  const hidden = { jason: { add: [soldier.id], clear: ['a1205245'], place: { [soldier.id]: 'a1205245' } } };
  assert.equal(T.code(() => O.apply(full, hidden)), 'not_offered');
});

run('place refusals', ({ outfits: O }) => {
  const b = T.save();
  const i = LEONIDA[0].id;
  for (const bad of [{ lucia: { add: [i], place: ['9c0b9d3b'] } }, { lucia: { add: [i], place: { [i]: 5 } } },
    { lucia: { add: [i], place: { [i]: 'zzzzzzzz' } } }, { lucia: { place: { [i]: '9c0b9d3b' } } },
    { lucia: { add: [i, 'l-563e915a'], place: { [i]: '9c0b9d3b', 'l-563e915a': '9c0b9d3b' } } },
    { lucia: { add: [i], place: { 'l-563e915a': '9c0b9d3b' } } }]) {
    assert.equal(T.code(() => O.apply(b, bad)), 'bad_request', JSON.stringify(bad));
  }
  assert.equal(T.code(() => O.apply(b, { lucia: { add: [i], place: { [i]: '1116fccb' } } })), 'not_offered');   // a game slot
  assert.equal(T.code(() => O.apply(b, { jason: [i] })), 'not_offered');       // Lucia's outfit, not Jason's
  assert.equal(T.code(() => O.apply(b, { lucia: [JASON[0].id] })), 'not_offered');
});

const copyedits = await import('../../lib/sg/copyedits.mjs');
run('copy takes what fits', () => {
  // copyedits keeps as many outfits as the other save has room for (empty slots, up to 10 filled); places and clears
  // stay behind
  const dst = T.save({ lucia: T.full_outfits(), lucia_owned: T.OWN });
  let skipped = [];
  assert.deepEqual(copyedits._outfits(dst, { lucia: LEONIDA_ALL.map((o) => o.id) }, skipped), {});
  assert.deepEqual(skipped, [{ part: 'outfits', label: 'Saved outfits (Lucia)', why: 'slot_in_use', count: LEONIDA_ALL.length }]);
  skipped = [];
  const rest = new Map([...T.full_outfits()].filter(([s]) => s !== 0x563e915a && s !== 0x6d89bedc));
  const two = T.save({ lucia: rest, lucia_owned: T.OWN });
  assert.deepEqual(copyedits._outfits(two, { lucia: { add: 'all', place: { [LEONIDA[0].id]: '9c0b9d3b' } } }, skipped),
    { lucia: ['l-563e915a'] });                                                  // two empty, but 9 filled: room for one
});
