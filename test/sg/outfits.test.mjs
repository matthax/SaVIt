// Port of NotHGM/save-garage tests/test_outfits.py (GPL-3.0, with the additional terms in NOTICE): the Wardrobe's Saved
// outfits on a small synthetic save shaped as the game writes PlayerSavedOutfits and the two inventories (nothing comes
// from a real save; the outfits are outfitdata's): each outfit into the first empty listed outfit slot in the save's
// order with only the record's key changed, never more than 10 filled, never twice, the player's own outfit left alone,
// the catalogue garments a character lacks added through the Wardrobe's add path first, nothing else touched, the same
// edit again changing nothing, and the refusals. Clearing and replacing a slot. Plus a read-only check on the real saves
// on this computer (test/sg/real.mjs).
//
// Left out: the ui/i18n translation checks and the ui/app.js text checks (save-garage's page; Savit's page is its own),
// and the tools/gen_gamewardrobe.py run (a subprocess of save-garage's code). savedit.apply({'outfits': X}) is
// outfits.apply(X), the one step savedit.apply runs for it; {'items': .., 'outfits': ..} is items.apply then
// outfits.apply, savedit.apply's order. copyedits is a later port: its test is todo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as synth from './synth.mjs';
import * as T from './wardrobesynth.mjs';
import { realSaves } from './real.mjs';

const L = await T.load('outfits', 'items');
const run = (name, fn, todo = L.todo) => test(name, { todo: todo || false }, (t) => (todo ? undefined : fn(L.mods, t)));
const D = data('outfitdata');
const J = M.joaat;
const OUTFIT = T.OUTFIT, OWN = T.OWN;
const hex = (x) => fl.hexid(x);
const chars = (O, b) => T.chars(O, b);
const sec = (b, id) => new fl.Save(b).text(id);
const span = (O, t, who, slot) => O._layout(t)[who].get(slot);
const nameOf = (o) => o.name || 'Outfit';
const own_outfit = T.own_outfit, full_outfits = T.full_outfits, by = T.by;

// ---------------------------------------------------------------- Data
run('data: the bundled outfits', ({ outfits: O }) => {
  assert.equal(D.SLOTS.length, 31);
  assert.deepEqual([...D.SLOTS].sort(), D.SLOTS);
  assert.ok(D.OUTFIT_SLOTS.every((s) => D.SLOTS.includes(s)) && D.OUTFIT_SLOTS.length === 11);
  const named = D.OUTFITS.filter((o) => o.src === 'both' || o.src === 'mega');
  const modded = D.OUTFITS.filter((o) => o.src === 'modded');
  for (const [who, n, both] of [['lucia', 10, 8], ['jason', 11, 9]]) {          // Lucia's "Officer XXX" taken out in 1.48.0
    const mine = named.filter((o) => o.who === who);
    assert.equal(mine.length, n);
    assert.deepEqual(mine.map((o) => o.slot).sort(), D.OUTFIT_SLOTS.filter((s) => !(who === 'lucia' && s === 'ca6379ea')).sort());
    assert.equal(mine.filter((o) => o.src === 'both').length, both);
  }
  assert.ok(!D.OUTFITS.some((o) => o.who === 'lucia' && o.name === 'Officer XXX'));
  assert.ok(D.OUTFITS.some((o) => o.who === 'jason' && o.name === 'Officer XXX'));
  // six of Lucia's bundled outfits and the three bundled Nudists confirmed on a PS5 in 1.48.0; of the 'game' ones only the
  // bunny pyjamas and the two Chapter 1 blue crop top outfits
  const gameTested = ['l-bunny-pyjamas-game', 'l-ch1-blue-crop-jeans-game', 'l-ch1-blue-crop-shorts-game'];
  assert.deepEqual(D.OUTFITS.filter((o) => o.tested).map((o) => o.id).sort(),
    ['j-e251a9c6', 'l-563e915a', 'l-6d89bedc', 'l-880274e1', 'l-9c0b9d3b', 'l-9dc7a0b3', 'l-a1205245', 'l-e251a9c6', 'l-fd375f91', ...gameTested].sort());
  assert.ok(D.OUTFITS.filter((o) => o.tested).every((o) => o.src === 'both' || o.src === 'mega' || gameTested.includes(o.id)));
  // notes: short English phrases for the cards, no em dash, each a non-empty list (the story outfits' in GameOutfits)
  const noted = Object.fromEntries(D.OUTFITS.filter((o) => 'notes' in o && !o.story).map((o) => [o.id, o.notes]));
  assert.equal(Object.keys(noted).length, 17);                                   // 1.52.0: + the two Chapter 1 blue crop top outfits
  for (const [oid, notes] of Object.entries(noted)) {
    assert.ok(notes.length && notes.every((n) => typeof n === 'string' && n && n === n.trim() && !n.includes('—')), oid);
  }
  assert.deepEqual(noted['l-fd375f91-ps5'], ['Goggles are saveable', 'Permanent gloves', 'Permanent boots', 'Armour is under Equipment']);
  // 1.49.0: three of Lucia's 'leonida' outfits, confirmed on the owner's PS5 on 4 Dec 2026
  assert.deepEqual(noted['l-cooties-ps5'], ['Fishnet leggings']);
  assert.deepEqual(noted['l-ca6379ea-ps5'], ['Permanent gloves', 'Combat belt', 'Utility trousers (black)']);
  assert.deepEqual(noted['l-e251a9c6-ps5'], ['Skull bandana', 'Permanent gloves', 'Wear it from a car trunk to keep the bandana']);
  // (left out: every note translated in ui/i18n, save-garage's page)
  const nudist = 'Undresses the character; the game may put underwear back after a load or cutscene.';
  assert.deepEqual(D.OUTFITS.filter((o) => o.name === 'Nudist' && isDeepStrictEqual(o.notes, [nudist]) && o.tested).map((o) => o.id).sort(),
    ['j-e251a9c6', 'l-e251a9c6', 'l-fd375f91']);
  // the three community 'modded' outfits: the generic "Outfit" label, every garment a catalogue item for that character,
  // each in a slot a bundled outfit already fills
  assert.deepEqual(modded.map((o) => [o.who, o.slot]).sort(), [['jason', 'e251a9c6'], ['jason', 'fd375f91'], ['lucia', 'e251a9c6']]);
  for (const o of modded) {
    assert.equal(o.name, null);
    assert.equal(parseInt(o.label, 16), OUTFIT);
    assert.ok(D.OUTFIT_SLOTS.includes(o.slot));
    assert.ok(o.kits.length && o.kits.every(([g]) => O._catalog(g, o.who)));
  }
  assert.equal(new Set(D.OUTFITS.map((o) => o.id)).size, D.OUTFITS.length);      // ids unique though slots repeat
  for (const who of ['lucia', 'jason']) {                                         // no two outfits hold the same record
    assert.equal(new Set(D.OUTFITS.filter((o) => o.who === who).map((o) => O._body(O.outfit_text(o)))).size, O.ORDER[who].length);
  }
  for (const o of D.OUTFITS) {
    assert.ok(o.kits.length);
    assert.ok(['both', 'mega', 'modded', 'leonida', 'game'].includes(o.src));
    assert.equal(Boolean(o.name), o.src !== 'modded' && o.label !== 'cbe62f7c', o.id);   // named unless 'modded' or a story look's "Outfit"
    if (parseInt(o.label, 16) === OUTFIT) assert.ok(o.src === 'modded' || o.story, o.id);
    assert.equal(O._body(O.outfit_text(o, 0x563e915a)), O._body(O.outfit_text(o)));     // another slot: only the key
    assert.ok(O.RECORD.test(O.outfit_text(o)));
    assert.deepEqual(JSON.parse(O.outfit_text(o)), T.record(parseInt(o.slot, 16), o.kits.map(([g, s]) => [parseInt(g, 16), parseInt(s, 16)]),
      parseInt(o.label, 16), o.flag));
  }
  for (const [g, n] of Object.entries(D.NAMES)) assert.equal(hex(J(n)), g);
});

run('data: every label is one the game shows', ({ outfits: O }) => {
  // PS5, 4 Dec 2026: Waitress's label (8c247d46, from a mission's own text table) showed a blank name. Every outfit but the
  // generic 'modded' ones carries a mission title (OWNER_LABELS) or a label from a shared text table (SHOWN_LABELS)
  const OWNER = data('gamelabels').OWNER_LABELS;
  for (const o of D.OUTFITS) {
    if (o.src === 'modded' || (o.story && o.label === 'cbe62f7c')) continue;     // the game's own "Outfit"
    const title = OWNER[String(parseInt(o.label, 16))];
    const shown = D.SHOWN_LABELS[o.label];
    assert.ok(title || shown, `${o.id} ${o.label}`);
    assert.equal(o.name, title || shown[0], o.id);
    assert.ok(['C0898', 'C0919', 'S0593', 'C1092', 'title'].includes(shown ? shown[1] : 'title'));
  }
  const waitress = D.OUTFITS.find((o) => o.id === 'l-a1205245');
  // (left out: ui/app.js's "(bunny pyjamas)" and "(waitress)" variant words, save-garage's page)
  assert.deepEqual([waitress.label, waitress.name, waitress.variant, waitress.sourceLabel], [hex(J('int_priso')), 'Coming Home', 'waitress', '8c247d46']);
  assert.ok(!D.OUTFITS.some((o) => o.label === '8c247d46'));
  assert.ok(O.LABEL_NAMES instanceof Map);
});

// ---------------------------------------------------------------- Read
run('read: states', ({ outfits: O }) => {
  const b = T.save({ lucia: own_outfit(), lucia_owned: OWN });
  const c = chars(O, b);
  // 'free' is the room under the game's 10 and 'empty' the listed slots empty (a1205245 left out)
  assert.deepEqual([c.lucia.free, c.lucia.empty, c.lucia.inUse, c.lucia.over], [9, 9, 1, false]);
  assert.deepEqual([c.jason.free, c.jason.empty, c.jason.inUse, c.jason.over], [10, 10, 0, false]);
  assert.equal(O.read(b).limit, 10);
  const ls = c.lucia.outfitSlots;                                               // the 11 outfit slots
  assert.deepEqual(ls.map((s) => s.slot), [...O.OUTFIT_SLOTS].map(hex).sort());
  assert.deepEqual(ls.filter((s) => !s.empty).map((s) => [s.empty, s.has]), [[false, null]]);   // only e251a9c6, her own outfit
  assert.deepEqual(ls.find((s) => s.slot === 'e251a9c6'), { slot: 'e251a9c6', empty: false, has: null, listed: true, leftover: false,
    worn: false, unknown: false, pieces: 2, number: 9, label: 'cbe62f7c', labelName: 'Outfit', flag: 0, trunkPieces: [],
    kits: OWN.map((g) => ({ id: g, state: '44e21c90' })) });
  assert.deepEqual(ls.filter((s) => !s.listed).map((s) => s.slot), ['a1205245']);
  assert.ok(c.jason.outfitSlots.every((s) => s.empty && s.has === null));
  const states = Object.fromEntries(c.lucia.outfits.map((o) => [o.id, o.state]));
  assert.equal(states['l-e251a9c6'], 'add');                                    // her own outfit's slot, but ten are empty
  assert.ok(Object.values(states).every((st) => st === 'add'));
  assert.equal(c.lucia.outfits.filter((o) => !o.story).length, 32);
  assert.ok(c.lucia.outfits.every((o) => o.at === null));
  assert.ok(c.jason.outfits.every((o) => o.state === 'add'));
  assert.deepEqual(c.jason.outfits.filter((o) => !o.story).map((o) => o.number), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.deepEqual(c.lucia.outfits.filter((o) => !o.story).map((o) => o.number), Array.from({ length: 32 }, (_, i) => i + 1));
  const modded = c.jason.outfits.filter((o) => o.src === 'modded');            // shown as "Outfit N" (no name)
  assert.deepEqual(modded.map((o) => [o.number, o.name]), [[12, null], [13, null]]);
  assert.ok(modded.every((o) => o.garments.every((g) => g.catalog)));
  assert.equal(c.lucia.problem, null);
  assert.ok(!c.lucia.outfits.some((o) => o.name === 'Officer XXX'));
  const officer = c.jason.outfits.find((o) => o.name === 'Officer XXX');
  assert.deepEqual([officer.tested, officer.notes], [false, []]);
  let diver = c.lucia.outfits.find((o) => o.name === 'Diver');                // tested on PS5 in 1.48.0, with notes
  assert.deepEqual([diver.src, diver.tested], ['mega', true]);
  assert.deepEqual(diver.notes, ['Permanent flippers', 'Wear it from a car trunk to keep the goggles and tank']);
  assert.ok(c.lucia.outfits.filter((o) => o.src === 'leonida').every((o) => o.tested));
  diver = c.jason.outfits.find((o) => o.name === 'Diver');
  assert.deepEqual(diver.garments.filter((g) => g.n).map((g) => g.n).slice(0, 3),   // the watch named in 1.49.0
    ['garment_s01_backpacktank_mr1_000_001', 'garment_s01_watchsports_mr1_000_001_003', 'garment_s01_gilettactical_mr1_000_001']);
  assert.equal(c.lucia.items, 3 + 2 + 1);                                       // 3 main rows, 2 wardrobe rows, the character
  assert.equal(O.read(b).risk, 'experimental');
  assert.doesNotThrow(() => JSON.stringify(O.read(b)));                         // JSON-safe for the page
});

run('read: eleven filled', ({ outfits: O }) => {
  let c = chars(O, T.save({ lucia: full_outfits(), lucia_owned: OWN })).lucia;
  assert.deepEqual([c.free, c.empty, c.inUse, c.over], [0, 0, 11, true]);
  assert.ok(c.outfits.every((o) => o.state === 'slot_in_use'));
  const ten = new Map([...full_outfits()].filter(([s]) => s !== 0xfefd631d));
  c = chars(O, T.save({ lucia: ten, lucia_owned: OWN })).lucia;                 // 10 in use and one empty: no room either
  assert.deepEqual([c.free, c.empty, c.inUse, c.over], [0, 1, 10, false]);
  assert.ok(c.outfits.every((o) => o.state === 'slot_in_use'));
});

run('read: layout problem', ({ outfits: O }) => {
  const bad = T.save({ app: T.appearance(new Map([[0x563e915a, [[[1, 2]], OUTFIT, 0]]]), new Map([[0x1116fccb, [[[1, 2]], OUTFIT, 0]]])) });
  const c = chars(O, bad);
  assert.equal(c.lucia.problem, 'outfits_layout');
  assert.ok(c.lucia.outfits.every((o) => o.state === null));
  assert.equal(c.lucia.outfitSlots, null);                                     // unreadable: no per-slot occupancy
  assert.ok(c.lucia.problemDetail.includes('game slot 1116fccb is named'));
  assert.equal(chars(O, T.save()).lucia.problemDetail, null);
  // an outfit slot holding unnamed garments is that slot's problem only (UNKNOWN SLOTS, outfits_unknown_slot.test.mjs)
  const odd = chars(O, T.save({ app: T.appearance(new Map([[0x563e915a, [[[1, 2]], 0, 0]]])) })).lucia;
  assert.equal(odd.problem, null);
  assert.deepEqual(odd.unknownSlots, [{ slot: '563e915a', number: O.OUTFIT_ORDER.indexOf(0x563e915a) + 1, pieces: 1 }]);
});

run('read: the layout problem says which check failed', ({ outfits: O }) => {
  const detail = (b) => { try { O._layout(sec(b, O.SEC)); } catch (e) { if (e instanceof fl.FeatureError) return e.detail; throw e; } return undefined; };
  let s = new fl.Save(T.save());
  s.set_text(O.SEC, synth.code_section(O.SEC, {}));                            // a save before the outfits exist
  assert.ok(detail(s.build()).includes('no saved-outfit data'));
  const one = T.save({ app: T.appearance() });
  const t = sec(one, O.SEC);
  s = new fl.Save(one);
  s.set_text(O.SEC, T.replace1(t, '"$0x5e8a4ee1"', '"$0x5e8a4ee2"'));           // an unknown key in an entry
  assert.ok(detail(s.build()).includes('the entry has keys'));
});

run('read: accepts a flag other than 0 or 1', ({ outfits: O }) => {
  // GTA VI writes outfit flags other than 0 or 1 (8 seen in a real save)
  const ok = T.save({ app: T.appearance(null, new Map([[0x563e915a, [[[0x239be3cc, 0x44e21c90]], 0xcbe62f7c, 8]]])) });
  const c = chars(O, ok);
  assert.equal(c.jason.problem, null);
  assert.notEqual(c.jason.outfitSlots, null);
});

// ---------------------------------------------------------------- Apply
const base = () => T.save({ lucia: own_outfit(), lucia_owned: OWN });

run('apply: all', ({ outfits: O, items }) => {
  const b = base();
  const [out, log] = O.apply(b, { lucia: 'all', jason: 'all' });                // savedit.apply({'outfits': ...})
  const c = chars(O, out);
  // the outfits fill the empty listed slots from the first in the save's order, in outfitdata's order, until 10 are
  // filled: Jason's first ten (a1205245 stays empty), and nine of Lucia's (her own outfit is the tenth)
  const fill = { lucia: T.expected_fill(O, b, 'lucia', O.ORDER.lucia), jason: T.expected_fill(O, b, 'jason', O.ORDER.jason) };
  assert.deepEqual([fill.lucia.length, fill.jason.length], [9, 10]);
  assert.deepEqual(fill.jason.map(([, s]) => s), O.LISTED);
  assert.ok(!O.LISTED.includes(0xa1205245));
  assert.equal(new Map(fill.lucia).get('l-e251a9c6'), 0xfd375f91);             // her Nudist: the eighth listed slot left, not its own
  assert.deepEqual(c.jason.outfits.filter((o) => o.state === 'has').map((o) => o.id), O.ORDER.jason.slice(0, 10));
  assert.deepEqual(c.lucia.outfits.filter((o) => o.state === 'has').map((o) => o.id), O.ORDER.lucia.slice(0, 9));
  assert.ok(['lucia', 'jason'].every((w) => c[w].outfits.every((o) => o.state === 'has' || o.state === 'slot_in_use')));
  assert.deepEqual(['lucia', 'jason'].map((w) => [c[w].free, c[w].empty, c[w].inUse]), [[0, 0, 10], [0, 0, 10]]);
  assert.ok(['lucia', 'jason'].every((w) => c[w].outfitSlots.every((s) => s.empty === (s.slot === 'a1205245'))));
  // Lucia's own outfit as it was, every record but the chosen ones' as it was, the rest of the section byte for byte
  const t0 = sec(b, O.SEC), t1 = sec(out, O.SEC);
  const spans = O._layout(t0);
  const cuts = Object.entries(fill).flatMap(([who, f]) => f.map(([i, slot]) => [...spans[who].get(slot), O.outfit_text(O.BY_ID[i], slot)]));
  let want = t0;
  for (const [a, z, nw] of cuts.sort((x, y) => y[0] - x[0])) want = want.slice(0, a) + nw + want.slice(z);
  assert.equal(t1, want);
  // the catalogue garments each lacked, now in the wardrobe; the others aren't items and aren't added
  const need = {};
  for (const who of ['lucia', 'jason']) {
    need[who] = new Set(fill[who].flatMap(([i]) => O.BY_ID[i].kits.map(([g]) => g)).filter((g) => O._catalog(g, who) && !(who === 'lucia' && OWN.includes(g))));
  }
  const have = Object.fromEntries(items.read(out).characters.map((c2) => [c2.key, new Set(c2.have)]));
  for (const who of ['lucia', 'jason']) {
    assert.ok(need[who].size && [...need[who]].every((g) => have[who].has(g)), who);
    assert.deepEqual([...have[who]].filter((g) => !need[who].has(g) && !(who === 'lucia' && OWN.includes(g))), []);
  }
  assert.deepEqual(log.map((x) => [x.what, x.label, x.to]), [
    ['items', 'Items added for saved outfits (Lucia)', need.lucia.size], ['items', 'Items added for saved outfits (Jason)', need.jason.size],
    ['outfits', 'Saved outfits added (Lucia)', 9], ['outfits', 'Saved outfits added (Jason)', 10]]);
  const lo = log[2];
  assert.deepEqual([lo.itemsAdded, lo.character, lo.outfits.length, lo.bytes], [need.lucia.size, 'lucia', 9, t1.length - t0.length]);
  assert.deepEqual(lo.slots, fill.lucia.map(([, s]) => hex(s)));
  assert.equal(synth.sections(out)[M.SEC_STAT], synth.sections(b)[M.SEC_STAT]); // no stat changes
  T.same(assert, O.apply(out, { lucia: 'all', jason: 'all' }), out);           // the same edit again changes nothing
  assert.ok(O.apply(b, { lucia: 'all', jason: 'all' })[0].equals(out));
});

run('apply: modded', ({ outfits: O }) => {
  // the three community 'modded' outfits go into the first empty slot; 'add all' from empty fills 10 slots with the
  // bundled outfits, which come first in outfitdata's order, and leaves no room for the modded ones
  const b = T.save();
  const jm = O.BY_ID['j-e251a9c6-m'];
  assert.deepEqual([jm.who, jm.slot, jm.name, jm.src], ['jason', 'e251a9c6', null, 'modded']);
  assert.ok(jm.kits.every(([g]) => O._catalog(g, 'jason')));
  const [out, log] = O.apply(b, { jason: [jm.id] });
  const c = chars(O, out);
  assert.equal(c.jason.outfits.find((o) => o.id === 'j-e251a9c6-m').state, 'has');
  const t = sec(out, O.SEC);
  const [a, z] = span(O, t, 'jason', 0x563e915a);                              // the first outfit slot in the save's order
  assert.equal(t.slice(a, z), O.outfit_text(jm, 0x563e915a));
  assert.deepEqual(log.filter((x) => x.what === 'outfits').map((x) => x.outfits), [['j-e251a9c6-m']]);
  T.same(assert, O.apply(out, { jason: [jm.id] }), out);
  const out3 = O.apply(out, { jason: 'all' })[0];                               // 'add all' fills nine more, leaves this one
  const c3 = chars(O, out3);
  assert.equal(c3.jason.outfits.find((o) => o.id === 'j-e251a9c6-m').state, 'has');
  assert.deepEqual([c3.jason.free, c3.jason.inUse], [0, 10]);
  const [out2] = O.apply(b, { jason: 'all' });                                  // from empty: the bundled Nudist, not the modded one
  const c2 = chars(O, out2);
  assert.equal(c2.jason.outfits.find((o) => o.id === 'j-e251a9c6').state, 'has');
  assert.equal(c2.jason.outfits.find((o) => o.id === 'j-e251a9c6-m').state, 'slot_in_use');
  assert.deepEqual([c2.jason.free, c2.jason.inUse], [0, 10]);
});

run('apply: some', ({ outfits: O }) => {
  const b = base();
  const dirt = by('jason', 'Dirt Bike'), nudist = by('lucia', 'Nudist');        // her first Nudist: its slot holds her outfit
  const [out, log] = O.apply(b, { jason: [dirt.id], lucia: [nudist.id] });
  assert.deepEqual(log.map((x) => x.label), ['Saved outfits added (Lucia)', 'Saved outfits added (Jason)']);
  assert.deepEqual(log[0].slots, ['563e915a']);                                 // the first empty outfit slot, not her own
  const c = chars(O, out);
  assert.deepEqual(c.jason.outfits.filter((o) => o.state === 'has').map((o) => o.name), ['Dirt Bike']);
  const n = c.lucia.outfits.find((o) => o.id === nudist.id);
  assert.deepEqual([n.state, n.at], ['has', '563e915a']);
  const t0 = sec(b, O.SEC), t = sec(out, O.SEC);
  let [a, z] = span(O, t, 'lucia', 0x563e915a);
  assert.equal(t.slice(a, z), O.outfit_text(nudist, 0x563e915a));
  [a, z] = span(O, t, 'lucia', 0xe251a9c6);
  const [a0, z0] = span(O, t0, 'lucia', 0xe251a9c6);
  assert.equal(t.slice(a, z), t0.slice(a0, z0));                                // her own outfit as it was
  assert.equal(synth.sections(out)[M.SEC_INV], synth.sections(b)[M.SEC_INV]);   // no garment it can own: no item
  T.same(assert, O.apply(out, { lucia: [nudist.id] }), out);                    // in the save already: written nowhere else
  T.same(assert, O.apply(b, { lucia: [], jason: [] }), b);
  T.same(assert, O.apply(b, {}), b);
});

run('apply: owned already', ({ outfits: O }) => {
  const jumpsuit = by('lucia', 'Jumpsuit');
  const cat = jumpsuit.kits.map(([g]) => g).filter((g) => O._catalog(g, 'lucia'));
  assert.ok(cat.length);
  const b = T.save({ lucia_owned: cat });
  const [out, log] = O.apply(b, { lucia: [jumpsuit.id] });
  assert.deepEqual(log.map((x) => x.what), ['outfits']);
  assert.equal(synth.sections(out)[M.SEC_INV], synth.sections(b)[M.SEC_INV]);
});

run('apply: a broken inventory refuses only the outfits whose garments it must add', ({ outfits: O }) => {
  const b = base();
  const s = new fl.Save(b);
  const t = s.text(M.SEC_INV);
  const i = t.indexOf('"$data":[1,', t.indexOf(`"${M.K_ITEMS}":`));           // Lucia's first Items entry, now a row that doesn't exist
  s.set_text(M.SEC_INV, t.slice(0, i) + '"$data":[513,' + t.slice(i + '"$data":[1,'.length));
  const broken = s.build();
  assert.equal(T.code(() => O.apply(broken, { lucia: [by('lucia', 'Jumpsuit').id] })), 'inventory_damaged');
  const [, log] = O.apply(broken, { lucia: [by('lucia', 'Police').id] });       // costume pieces only
  assert.equal(log[0].label, 'Saved outfits added (Lucia)');
  assert.equal(chars(O, broken).lucia.itemsProblem, 'inventory_damaged');
});

run('apply: item limit', ({ outfits: O, items }, t) => {
  // save-garage sets items.ITEM_MAX / ITEM_HEADROOM for this test; an ES module's exports can't be assigned from outside,
  // so this goes through items._patch (as guns._patch does) when items has one
  if (typeof items._patch !== 'function') return t.todo('needs items._patch({ITEM_MAX, ITEM_HEADROOM}), as guns._patch');
  const b = base();
  const undo = items._patch({ ITEM_MAX: chars(O, b).jason.items, ITEM_HEADROOM: 0 });   // Jason's inventory full: room for no new row
  try {
    assert.equal(T.code(() => O.apply(b, { jason: [by('jason', 'Diver').id] })), 'item_limit');
    assert.equal(O.apply(b, { jason: [by('jason', 'SWAT').id] })[1][0].to, 1);  // nothing to own: fits
  } finally {
    undo();
  }
});

run('apply: refusals', ({ outfits: O }) => {
  const b = base();
  for (const bad of [{ lucia: 'some' }, { lucia: [11] }, { franklin: 'all' }, ['lucia'], { lucia: { a: 1 } }, 'all']) {
    assert.equal(T.code(() => O.apply(b, bad)), 'bad_request', JSON.stringify(bad));
  }
  assert.equal(T.code(() => O.apply(b, { lucia: [by('jason', 'SWAT').id] })), 'not_offered');
  assert.equal(T.code(() => O.apply(b, { jason: ['j-00000000'] })), 'not_offered');
  assert.throws(() => O.apply(b, { lucia: ['x'] }), M.SaveError);              // savedit.apply({'outfits': ...}): a SaveError
});

run('apply: layouts', ({ outfits: O }) => {
  // anything laid out otherwise is refused with nothing written
  const entry = (h, recs, change = {}) => {
    const e = { $key: `0x${hex(h)}`, '$0x05d6ce7c': recs, ...T.EMPTY_REST };
    for (const [k, v] of Object.entries(change)) { if (v === null) delete e[k]; else e[k] = v; }
    return e;
  };
  const recs = (over = new Map()) => O.SLOTS.map((s) => T.record(s, ...(over.get(s) ?? [[], 0, 0])));
  const J_ = 0x072b3ff4, L_ = 0xd058819f;
  const cases = {
    'swapped entries': [entry(L_, recs()), entry(J_, recs())],
    'one entry': [entry(J_, recs())],
    'a key missing': [entry(J_, recs(), { '$0x3d5b2169': null }), entry(L_, recs())],
    '30 records': [entry(J_, recs().slice(0, 30)), entry(L_, recs())],
    'records out of order': [entry(J_, [...recs().slice(1), ...recs().slice(0, 1)]), entry(L_, recs())],
    'a game slot named': [entry(J_, recs(new Map([[0x1116fccb, [[[1, 2]], OUTFIT, 0]]]))), entry(L_, recs())],
    "a game slot's empty record with a flag": [entry(J_, recs(new Map([[0x9d26590d, [[], 0, 1]]]))), entry(L_, recs())],
  };
  for (const [what, ents] of Object.entries(cases)) {
    const b = T.save({ app: T.appearance(null, null, ents) });
    assert.equal(T.code(() => O.apply(b, { jason: 'all' })), 'outfits_layout', what);
  }
  // a name without garments is a naked outfit the player saved: accepted, and its slot counts as in use
  const naked = T.save({ app: T.appearance(null, null, [entry(J_, recs(new Map([[0x563e915a, [[], OUTFIT, 0]]]))), entry(L_, recs())]) });
  const o = chars(O, naked).jason;
  assert.equal(o.problem, null);
  assert.equal(o.outfitSlots.find((x) => x.slot === '563e915a').empty, false);
  const b = T.save({ app: T.appearance(null, null, [entry(J_, recs()), entry(L_, recs())]) });
  let t = sec(b, O.SEC);
  let s = new fl.Save(b);                                                       // a record with one more key
  s.set_text(O.SEC, T.replace1(t, '"$0xd690d968":0}', '"$0xd690d968":0,"$0x00000001":0}'));
  assert.equal(T.code(() => O.apply(s.build(), { jason: 'all' })), 'outfits_layout');
  s.set_text(O.SEC, T.replace1(t, '"$0xd690d968":0}', '"$0xd690d968":2}'));    // a flag on a game slot's empty record (1116fccb)
  assert.equal(T.code(() => O.apply(s.build(), { jason: 'all' })), 'outfits_layout');
  // the flag is a small number: the game writes 2 and 3 on player-saved outfits
  const named = T.save({ app: T.appearance(null, null, [entry(J_, recs()), entry(L_, recs(new Map([
    [0x9c0b9d3b, [[[0x0dcfc490, 0x44e21c90]], OUTFIT, 2]], [0x9dc7a0b3, [[[0x41102f7b, 0x44e21c90]], OUTFIT, 3]]])))]) });
  assert.equal(chars(O, named).lucia.problem, null);
  // a named naked outfit with a number: what the game would write for a second naked "Outfit"
  const nn = T.save({ app: T.appearance(null, null, [entry(J_, recs(new Map([[0x563e915a, [[], OUTFIT, 2]]]))), entry(L_, recs())]) });
  assert.equal(chars(O, nn).jason.problem, null);
  t = sec(named, O.SEC);
  for (const bad of ['-1', '1.0', 'true', '"2"']) {
    s = new fl.Save(named);
    s.set_text(O.SEC, T.replace1(t, '"$0xd690d968":2}', `"$0xd690d968":${bad}}`));
    assert.equal(T.code(() => O.apply(s.build(), { jason: 'all' })), 'outfits_layout', bad);
  }
  s = new fl.Save(b);
  s.set_text(O.SEC, T.replace1(t, '{"$data":"0x00000000"}', '{"$data":"0X00000000"}'));
  assert.equal(T.code(() => O.apply(s.build(), { jason: 'all' })), 'outfits_layout');
});

// ---------------------------------------------------------------- ClearReplace
// Clearing an outfit slot (the empty record back) and replacing one (clear it, then add an outfit into it). Only the named
// slot's record is rewritten, clearing is idempotent, and an unexpected layout is refused.
const nud = () => by('lucia', 'Nudist');                                       // the bundled Nudist wants e251a9c6, her own outfit's slot

run('clear: empties the slot', ({ outfits: O }) => {
  const b = base();
  assert.equal(nud().slot, 'e251a9c6');
  const c0 = chars(O, b).lucia;
  assert.deepEqual([c0.free, c0.inUse], [9, 1]);
  assert.equal(c0.outfitSlots.find((s) => s.slot === 'e251a9c6').empty, false);
  const [out, log] = O.apply(b, { lucia: { clear: ['e251a9c6'] } });
  const c = chars(O, out).lucia;
  assert.deepEqual([c.free, c.empty, c.inUse], [10, 10, 0]);
  const slot = c.outfitSlots.find((s) => s.slot === 'e251a9c6');
  assert.deepEqual([slot.empty, slot.has], [true, null]);
  const t0 = sec(b, O.SEC), t1 = sec(out, O.SEC);
  const [a0, z0] = span(O, t0, 'lucia', 0xe251a9c6);
  const [a1, z1] = span(O, t1, 'lucia', 0xe251a9c6);
  assert.equal(t1.slice(a1, z1), O.empty_text(0xe251a9c6));
  assert.equal(t1, t0.slice(0, a0) + O.empty_text(0xe251a9c6) + t0.slice(z0)); // exactly that one record changed
  assert.equal(synth.sections(out)[M.SEC_INV], synth.sections(b)[M.SEC_INV]);
  assert.deepEqual(log.map((x) => [x.what, x.label, x.to, x.cleared]), [['outfits', 'Saved outfit slots cleared (Lucia)', 1, ['e251a9c6']]]);
});

run('clear: idempotent', ({ outfits: O }) => {
  const [once] = O.apply(base(), { lucia: { clear: ['e251a9c6'] } });
  T.same(assert, O.apply(once, { lucia: { clear: ['e251a9c6'] } }), once);      // clearing an empty slot writes nothing
  const fresh = T.save();
  T.same(assert, O.apply(fresh, { lucia: { clear: ['563e915a', 'fd375f91'] } }), fresh);
});

run('clear then add', ({ outfits: O }) => {
  // with every outfit slot in use an outfit can't be added; clearing one leaves 10 filled, still no room; once two are
  // cleared it goes into the first of them in the save's order (separate edits)
  const n = nud();
  const b = T.save({ lucia: full_outfits(), lucia_owned: OWN });
  const st = (x) => chars(O, x).lucia.outfits.find((o) => o.id === n.id).state;
  assert.equal(chars(O, b).lucia.free, 0);
  assert.equal(st(b), 'slot_in_use');
  T.same(assert, O.apply(b, { lucia: [n.id] }), b);
  const [one] = O.apply(b, { lucia: { clear: ['fd375f91'] } });
  assert.deepEqual([chars(O, one).lucia.free, chars(O, one).lucia.inUse], [0, 10]);
  assert.equal(st(one), 'slot_in_use');
  T.same(assert, O.apply(one, { lucia: [n.id] }), one);                         // 10 filled: an 11th is never written
  const [cleared] = O.apply(one, { lucia: { clear: [n.slot] } });
  assert.equal(st(cleared), 'add');
  const [done, log] = O.apply(cleared, { lucia: [n.id] });
  assert.equal(st(done), 'has');
  const t = sec(done, O.SEC);
  const [a, z] = span(O, t, 'lucia', 0xe251a9c6);                              // e251a9c6 comes before fd375f91 in the save
  assert.equal(t.slice(a, z), O.outfit_text(n));
  assert.deepEqual(log.filter((x) => x.what === 'outfits').map((x) => x.label), ['Saved outfits added (Lucia)']);
  assert.equal(chars(O, done).lucia.inUse, 10);
});

run('clear: never more than ten', ({ outfits: O }) => {
  // an add never fills an 11th slot: clearing three and adding three writes two
  const b = T.save({ lucia: full_outfits(), lucia_owned: OWN });
  const three = D.OUTFITS.filter((o) => o.who === 'lucia').slice(0, 3).map((o) => o.id);
  const [out, log] = O.apply(b, { lucia: { clear: ['563e915a', '6d89bedc', 'fd375f91'], add: three } });
  const c = chars(O, out).lucia;
  assert.deepEqual([c.inUse, c.free, c.over], [10, 0, false]);
  assert.deepEqual(log.find((x) => x.what === 'outfits' && 'outfits' in x).slots, ['563e915a', '6d89bedc']);
  assert.deepEqual(c.outfits.filter((o) => three.includes(o.id)).map((o) => o.state), ['has', 'has', 'slot_in_use']);
  T.same(assert, O.apply(out, { lucia: 'all' }), out);
});

run('clear: a replace with eleven filled', ({ outfits: O }) => {
  // a save that already has 11 filled keeps them: a replace fills no more slots, so it is written; an add on top is not
  const n = nud();
  const b = T.save({ lucia: full_outfits(), lucia_owned: OWN });
  const nud2 = O.BY_ID['l-fd375f91'];
  const [out, log] = O.apply(b, { lucia: { clear: ['563e915a'], add: [n.id, nud2.id], place: { [n.id]: '563e915a' } } });
  const c = chars(O, out).lucia;
  assert.deepEqual([c.inUse, c.over], [11, true]);
  assert.deepEqual(log.find((x) => 'outfits' in x).outfits, [n.id]);
  assert.deepEqual(Object.fromEntries(c.outfits.filter((o) => [n.id, nud2.id].includes(o.id)).map((o) => [o.id, o.state])),
    { [n.id]: 'has', [nud2.id]: 'slot_in_use' });
});

run('clear: a replace round-trips', ({ outfits: O }) => {
  // a replace (clear + add of an outfit placed into that slot, in one edit) equals clearing then adding it there in turn
  const b = base(), n = nud();
  const place = { [n.id]: n.slot };
  const [rep, log] = O.apply(b, { lucia: { clear: [n.slot], add: [n.id], place } });
  const c = chars(O, rep).lucia;
  assert.equal(c.outfits.find((o) => o.id === n.id).state, 'has');
  const slot = c.outfitSlots.find((s) => s.slot === n.slot);
  assert.deepEqual([slot.empty, slot.has], [false, n.id]);
  const t = sec(rep, O.SEC);
  const [a, z] = span(O, t, 'lucia', parseInt(n.slot, 16));
  assert.equal(t.slice(a, z), O.outfit_text(n));
  const [step1] = O.apply(b, { lucia: { clear: [n.slot] } });
  const [step2] = O.apply(step1, { lucia: { add: [n.id], place } });
  assert.ok(rep.equals(step2));
  assert.deepEqual(log.filter((x) => x.what === 'outfits').map((x) => x.label), ['Saved outfits added (Lucia)']);
  T.same(assert, O.apply(rep, { lucia: { clear: [n.slot], add: [n.id], place } }), rep);
});

run('clear: an unexpected layout is refused', ({ outfits: O }) => {
  const bad = T.save({ app: T.appearance(new Map([[0x1116fccb, [[[1, 2]], OUTFIT, 0]]])) });   // a game slot named
  for (const choice of [{ lucia: { clear: ['e251a9c6'] } }, { lucia: { clear: ['e251a9c6'], add: [nud().id] } }]) {
    assert.equal(T.code(() => O.apply(bad, choice)), 'outfits_layout', JSON.stringify(choice));
  }
  assert.throws(() => O.apply(bad, { lucia: { clear: ['e251a9c6'] } }), M.SaveError);
});

run('clear: refusals', ({ outfits: O }) => {
  const b = base();
  for (const bad of [{ lucia: { clear: 'e251a9c6' } }, { lucia: { clear: [123] } }, { lucia: { clear: ['zzzzzzzz'] } },
    { lucia: { bogus: [] } }, { lucia: { add: 'nope' } }]) {
    assert.equal(T.code(() => O.apply(b, bad)), 'bad_request', JSON.stringify(bad));
  }
  assert.equal(T.code(() => O.apply(b, { lucia: { clear: ['1116fccb'] } })), 'not_offered');   // a game slot
  assert.equal(T.code(() => O.apply(b, { lucia: { clear: ['00000000'] } })), 'not_offered');
});

// ---------------------------------------------------------------- Copy
const copyedits = await import('../../lib/sg/copyedits.mjs');
run('copy: copyedits keeps the outfits the other save can take', ({ outfits: O }) => {
  const dst = T.save({ lucia: own_outfit(), lucia_owned: OWN });
  const choice = { lucia: D.OUTFITS.filter((o) => o.who === 'lucia' && !o.story).map((o) => o.id), jason: [by('jason', 'SWAT').id] };
  let skipped = [];
  const out = copyedits._outfits(dst, choice, skipped);
  // her own outfit and nine more make the 10 the game lists: the first nine of hers; the rest find no room
  assert.deepEqual(out.lucia, O.ORDER.lucia.slice(0, 9));
  assert.deepEqual(out.jason, [by('jason', 'SWAT').id]);
  assert.deepEqual(skipped, [{ part: 'outfits', label: 'Saved outfits (Lucia)', why: 'slot_in_use', count: choice.lucia.length - 9 }]);
  assert.equal(copyedits.count({ outfits: out }), 10);
  const [done] = O.apply(dst, out);
  skipped = [];
  assert.deepEqual(copyedits._outfits(done, choice, skipped), {});               // what it has already is dropped
  assert.deepEqual(skipped, [{ part: 'outfits', label: 'Saved outfits (Lucia)', why: 'slot_in_use', count: choice.lucia.length - 9 }]);
  skipped = [];
  assert.deepEqual(copyedits._outfits(dst, { jason: 'all' }, skipped), { jason: O.ORDER.jason.slice(0, 10) });
  assert.ok(!O.ORDER.jason.slice(0, 20).some((i) => O.BY_ID[i].story));          // the story outfits come last
  const bad = T.save({ app: T.appearance(new Map([[0x1116fccb, [[[1, 2]], OUTFIT, 0]]])) });   // a game slot named
  skipped = [];
  assert.deepEqual(copyedits._outfits(bad, choice, skipped), {});
  assert.deepEqual(skipped, [{ part: 'outfits', label: 'Saved outfits', why: 'outfits_layout' }]);
  assert.ok(copyedits.PARTS.includes('outfits'));
});

// ---------------------------------------------------------------- GameOutfits
// 1.50.0: ready-made outfits built from the game's own wardrobe definition (tools/gen_gamewardrobe.py, src 'game')
const GAME = D.OUTFITS.filter((o) => o.src === 'game');

run('game outfits: the bunny pyjamas', () => {
  const o = GAME.find((x) => x.id === 'l-bunny-pyjamas-game');
  assert.deepEqual([o.who, o.gameOutfit, o.label, o.name, o.variant], ['lucia', 'fe59f3f4', 'e5de4b4d', 'Overnight Charges', 'bunny_pyjamas']);
  assert.deepEqual(o.kits, [['6539db49', '44e21c90'], ['4f4a1246', '44e21c90'], ['eb09bc87', '44e21c90'], ['12510f45', '44e21c90'], ['0db60faf', '44e21c90']]);
  assert.ok(!o.kits.some(([g]) => g === 'c3705dc9'));
});

run('game outfits: the police uniform pieces in the wardrobe', ({ items }) => {
  const got = Object.fromEntries([...items.ITEMS.values()].filter((e) => e.tg.includes('gamedata')).map((e) => [e.id, [e.c, e.s, e.cat, e.tg]]));
  assert.deepEqual(got, { c8d69f59: ['J', 'a037e99f', 'hats', ['gamedata']], ac6b0b9b: ['J', 'a037e99f', 'hats', ['gamedata']],
    '24323a74': ['J', 'f3c4b861', 'tops', ['gamedata']], '8c8642bf': ['J', 'f5da1b9e', 'bags', ['gamedata', 'story']] });
  assert.equal(items.ITEMS.get(0x9319f3ea).s, 'f3c4b861');
  assert.equal(items.ITEMS.get(0xc8d69f59).n, 'garment_hatuniform_mr1_002_002_001');
  const police = D.OUTFITS.find((o) => o.id === 'j-fd375f91');
  assert.deepEqual(police.kits.map(([g]) => g), ['c8d69f59', '03b49e0f', 'cf058940', 'e928138c', '24323a74', '7714ce5e']);
});

run('game outfits: only the three PS5 ones are said tested', () => {
  assert.ok(GAME.length);
  for (const o of GAME) {
    assert.equal(Boolean(o.tested), ['l-bunny-pyjamas-game', 'l-ch1-blue-crop-jeans-game', 'l-ch1-blue-crop-shorts-game'].includes(o.id), o.id);
    assert.ok(D.OUTFIT_SLOTS.includes(o.slot));
    assert.ok(o.notes.length);
  }
});
// (left out: test_the_ps5_results_are_said_on_the_page, save-garage's ui/app.js and i18n; and
// test_the_generator_gives_the_modules, which runs save-garage's tools/gen_gamewardrobe.py)

// ---------------------------------------------------------------- the real saves on this computer (read only)
const REAL = realSaves();
run('real saves: read works on every save, and an add or clear leaves the other sections as they were', ({ outfits: O }, t) => {
  if (!REAL.length) return t.skip('no real saves on this computer');
  for (const { slot, jsav } of REAL) {
    const r = O.read(jsav);
    assert.doesNotThrow(() => JSON.stringify(r), slot);
    assert.equal(r.characters.length, 2, slot);
    for (const c of r.characters) {
      if (c.problem) { assert.equal(c.problem, 'outfits_layout', slot); continue; }
      assert.equal(c.outfitSlots.length, 11, slot);
      assert.ok(c.inUse >= 0 && c.inUse <= 11, slot);
    }
    // a typical edit: the first outfit each character can take, or else clearing a slot that isn't worn
    const choice = {};
    for (const c of r.characters) {
      if (c.problem) continue;
      const o = c.outfits.find((x) => x.state === 'add' && !x.garments.some((g) => g.catalog && g.owned === false));
      if (o) choice[c.key] = [o.id];
      else {
        const s = c.outfitSlots.find((x) => !x.empty && !x.worn);
        if (s) choice[c.key] = { clear: [s.slot] };
      }
    }
    if (!Object.keys(choice).length) continue;
    const [out, log] = O.apply(jsav, choice);
    if (out === jsav) continue;
    assert.ok(log.length, slot);
    const s0 = new fl.Save(jsav), s1 = new fl.Save(out);
    for (const [k, v] of Object.entries(synth.sections(jsav))) {
      if (Number(k) === O.SEC) continue;
      assert.equal(synth.sections(out)[k], v, `${slot} section ${hex(Number(k))}`);
    }
    assert.doesNotThrow(() => JSON.parse(s1.text(O.SEC)), slot);
    assert.doesNotThrow(() => O._layout(s1.text(O.SEC)), slot);
    assert.ok(s0.text(O.SEC) !== s1.text(O.SEC), slot);
    // and the same edit again changes nothing
    T.same(assert, O.apply(out, choice), out, slot);
  }
});
