// Port of NotHGM/save-garage tests/test_tattoos.py (GPL-3.0, with the additional terms in NOTICE): Tattoos
// (tattoos.mjs). Data and Choice run as in Save Garage. Its GameSaves class reads the owner's private saves (SARC0000
// (2) with 17 and 16 tattoos, SARC0005 (1) with the Wreath, a rows-only "Add everything" save, a zip), which aren't on
// this machine: the same checks run here on synthetic saves built with wardrobesynth (a base look with a few garment
// kits, a garment in each wardrobe), and the round trip also on realSaves() when there are any.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import * as items from '../../lib/sg/items.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as P from '../../lib/sg/player.mjs';
import * as TD from '../../lib/sg/tattoodata.mjs';
import * as TT from '../../lib/sg/tattoos.mjs';
import * as A from '../../lib/sg/apply.mjs';
import { loads } from '../../lib/sg/py.mjs';
import * as T from './wardrobesynth.mjs';
import { realSaves, hasRealSaves } from './real.mjs';

const COLORED = 'f2fb1fc8', SHADED = '444bc268', OUTLINE = '331e200d', LABEL = '82b672d2';
const SO_LUCIA = '2d1479a3', SO_JASON = '125e4a37';   // "Significant Other", one per character
const VICE_WREATH = 'daf5130d';
const BASE = 0x44e21c90, BASE_LOOK = 0x3db5f65a;
const h = (x) => parseInt(x, 16);
const code = (fn) => { try { fn(); } catch (e) { if (e instanceof fl.FeatureError) return e.code; throw e; } return null; };
const detail = (fn) => { try { fn(); } catch (e) { if (e instanceof fl.FeatureError) return e.detail ?? null; throw e; } return null; };

// [[item, qty, flag]] of the character's main-list tattoo rows, in list order
function tattoo_rows(b, who = 'jason') {
  const [, invs] = guns._inventories(new fl.Save(b).text(money.SEC_INV));
  const L = invs[guns.NTH[who]][guns.LISTS[0]], col = (k) => items._column(L[k]);
  const it = col(money.K_ITEM), sl = col(money.K_SLOT), q = col(money.K_QTY), f = col(money.K_FLAG);
  return it.map((i, k) => [Number(i) >>> 0, Number(sl[k]) >>> 0, Number(q[k]), f[k]]).filter(([, s]) => s === TT.SLOT).map(([i, , qq, ff]) => [i, qq, ff]);
}
// Map(record -> [[kit, state]]) of the character's look records
function look_kits(b, who = 'jason') {
  const d = loads(new fl.Save(b).text(P.LOOKS));
  const kh = (x) => parseInt(x && typeof x === 'object' ? x.$data : x, 16);
  const e = d[fl.CODE][fl.key(P.LOOKS)][P.K_OUTFITS].find((x) => kh(x.$key) === P.OUTFIT_KEY[who]);
  return new Map(e[P.K_SAVED].map((r) => [kh(r.$key), r[P.K_KITS].map((k) => [kh(k[P.K_KIT]), kh(k[P.K_KIT_STATE])])]));
}
// the sections (8 hex) that differ outside `edited`
function sections_except(b0, b1, edited) {
  const s0 = new fl.Save(b0), s1 = new fl.Save(b1);
  return s0.ents.map((e, i) => [e[0] >>> 0, s0.secs[i], s1.secs[i]]).filter(([k, a, z]) => !edited.has(k) && a !== z).map(([k]) => fl.hexid(k));
}

// a garment in each wardrobe (so the wardrobe is a parent, as in every game save), and a base look with garment kits;
// Lucia's 2750d0b2 and 13cbed55 hold kits too, so a tattoo follows into them
const GARMENTS = { lucia: [[0x49b92d9f, BASE], [0xae5dbc02, BASE]], jason: [[0x00233eb5, BASE]] };
const synthSave = ({ lucia = null, jason = null } = {}) => T.save({ lucia_owned: T.OWN, jason_owned: ['00233eb5'],
  lucia: lucia ?? new Map([[BASE_LOOK, [GARMENTS.lucia, 0, 0]], [0x2750d0b2, [GARMENTS.lucia, 0, 0]], [0x13cbed55, [GARMENTS.lucia.slice(0, 1), 0, 0]]]),
  jason: jason ?? new Map([[BASE_LOOK, [GARMENTS.jason, 0, 0]]]) });
const pickOf = (who, n, skip = []) => TT.offer().filter((o) => o.who === who && o.name && !skip.includes(o.id)).slice(0, n).map((o) => o.id);
const addOf = (who, ids) => ids.map((item) => ({ owner: who, item }));
const EDITED = new Set([money.SEC_INV >>> 0, P.LOOKS >>> 0]);

// ---------------------------------------------------------------- Data
test('Data: the pools are the parlours\' and never shared', () => {
  const by = Object.fromEntries(TT.WHO.map((w) => [w, Object.entries(TD.TATTOOS).filter(([, t]) => t[0] === w).map(([i]) => i)]));
  assert.deepEqual([by.lucia.length, by.jason.length], [380, 392]);
  assert.ok(!by.lucia.some((i) => by.jason.includes(i)));
  assert.equal(TT.OFFER.size, 772);
  assert.deepEqual(TD.UNNAMED, { lucia: 42, jason: 43 });
});

test('Data: names and styles', () => {
  const o = TT.OFFER;
  assert.deepEqual([COLORED, SHADED, OUTLINE].map((x) => TT.label(o.get(h(x)))), ['Wreath (Colored)', 'Wreath (Shaded)', 'Wreath (Outline)']);
  assert.deepEqual([o.get(h(SO_LUCIA)).who, o.get(h(SO_JASON)).who], ['lucia', 'jason']);
  assert.equal(o.get(h(SO_LUCIA)).name, 'Significant Other');
  assert.equal(o.get(h(VICE_WREATH)).name, 'Vice Wreath');               // another design, still sold
  assert.ok([...o.values()].every((x) => x.style === null || TD.STYLES.includes(x.style)));
});

test('Data: the Wreath is Jason\'s and retired', () => {
  for (const x of [COLORED, SHADED, OUTLINE]) {
    const t = TT.OFFER.get(h(x));
    assert.equal(t.who, 'jason');
    assert.ok(t.retired);
    assert.ok(!t.shelf);
  }
});

test('Data: SEEN is a subset and marks the game way', () => {
  assert.equal(TT.SEEN.size, 100);
  assert.ok([...TT.SEEN].every((x) => TT.OFFER.has(x)));
  const ways = (seen) => new Set([...TT.OFFER.values()].filter((o) => o.seen === seen).map((o) => o.way));
  assert.deepEqual(ways(true), new Set(['game']));
  assert.deepEqual(ways(false), new Set(['experimental']));
  assert.equal(TT.OFFER.get(h(COLORED)).way, 'game');
  assert.equal(TT.OFFER.get(h(SHADED)).way, 'experimental');
});

test('Data: the catalogue tattoos are in the pools', () => {
  const cat = [...items.ITEMS].filter(([, e]) => e.k === 'tattoo').map(([x]) => x);
  assert.equal(cat.length, 35);
  assert.ok(cat.every((x) => TT.OFFER.has(x)));
});

// ---------------------------------------------------------------- Choice
test('Choice: each character gets their own pool', () => {
  assert.deepEqual(TT._choice({ add: [{ owner: 'jason', item: COLORED }, { owner: 'lucia', item: SO_LUCIA }] }), [[['jason', 0xf2fb1fc8], ['lucia', 0x2d1479a3]], []]);
  assert.deepEqual(TT._choice({ remove: [{ owner: 'jason', item: SO_JASON }] }), [[], [['jason', 0x125e4a37]]]);
});

test('Choice: another character\'s tattoo is refused plainly', () => {
  let f = () => TT._choice({ add: [{ owner: 'lucia', item: SO_JASON }] });
  assert.equal(code(f), 'not_offered');
  assert.equal(detail(f), "Significant Other is one of Jason's tattoos: Lucia's tattoo parlours don't sell it, so it isn't added");
  f = () => TT._choice({ add: [{ owner: 'lucia', item: COLORED }] });
  assert.match(detail(f), /Wreath \(Colored\) is one of Jason's tattoos/);
  // taking one off isn't limited to the character's own pool (an old "Add everything" gave Jason Lucia's tattoos)
  assert.deepEqual(TT._choice({ remove: [{ owner: 'jason', item: SO_LUCIA }] }), [[], [['jason', 0x2d1479a3]]]);
  assert.equal(code(() => TT._choice({ remove: [{ owner: 'jason', item: LABEL }] })), 'not_offered');
});

test('Choice: not a tattoo', () => {
  assert.equal(code(() => TT._choice({ add: [{ owner: 'jason', item: '12345678' }] })), 'not_offered');
  assert.equal(code(() => TT._choice({ add: [{ owner: 'jason', item: LABEL }] })), 'not_offered');
  assert.match(detail(() => TT._choice({ add: [{ owner: 'jason', item: LABEL }] })), /text label of the Wreath/);
  assert.ok(!TT.OFFER.has(0x82b672d2));
});

test('Choice: bad requests', () => {
  for (const c of [[], { add: {} }, { wear: [] }, { add: [{ owner: 'jason' }] }, { add: [{ owner: 'nobody', item: COLORED }] },
    { add: [{ owner: 'jason', item: 'zz' }] }, { add: [{ owner: 'jason', item: COLORED, x: 1 }] },
    { add: [{ owner: 'jason', item: COLORED }], remove: [{ owner: 'jason', item: COLORED }] }]) {
    assert.equal(code(() => TT._choice(c)), 'bad_request', JSON.stringify(c));
  }
});

test('Choice: once each', () => {
  const e = { owner: 'jason', item: COLORED };
  assert.deepEqual(TT._choice({ add: [e, e] }), [[['jason', 0xf2fb1fc8]], []]);
});

// ---------------------------------------------------------------- synthetic saves
test('read: no tattoos yet, the looks a new one goes into', () => {
  const r = TT.read(synthSave());
  assert.equal(r.problem, null);
  assert.equal(r.offer.length, 772);
  assert.deepEqual([r.seenMost, r.kitsMost], [17, 60]);
  assert.deepEqual(r.characters.lucia, { problem: null, detail: null, have: {}, other: [], otherHave: {}, looks: ['13cbed55', '2750d0b2', '3db5f65a'], lookKits: 2 });
  assert.deepEqual(r.characters.jason.looks, ['3db5f65a']);
});

test('round trip: two per character, read back, the flag on the last, then taken off again', () => {
  const b = synthSave();
  const new_ = { lucia: [pickOf('lucia', 1)[0], SO_LUCIA], jason: [COLORED, SO_JASON] };
  const choice = { add: [...addOf('lucia', new_.lucia), ...addOf('jason', new_.jason)] };
  const [out, log] = TT.apply(b, choice);
  assert.deepEqual(log.map((x) => x.item), [...new_.lucia, ...new_.jason]);
  assert.ok(log.every((x) => x.experimental && x.row));
  assert.deepEqual(sections_except(b, out, EDITED), []);
  const r = TT.read(out);
  for (const who of TT.WHO) {
    const c = r.characters[who], nw = new_[who];
    for (const x of nw) assert.deepEqual(c.have[x], { owned: true, worn: true, flag: x === nw[nw.length - 1] }, `${who} ${x}`);
    const rows = tattoo_rows(out, who);
    assert.deepEqual(rows.map(([i]) => i), nw.map(h));
    assert.deepEqual(rows.map(([, q, f]) => [q, f]), [[1, false], [1, true]]);
    const kits = look_kits(out, who);
    for (const rec of c.looks.map(h)) assert.deepEqual(kits.get(rec).slice(-2), nw.map((x) => [h(x), BASE]), `${who} ${fl.hexid(rec)}`);
    assert.deepEqual(kits.get(0xa714bf1a), []);                                    // not a look that held them already
  }
  assert.deepEqual(look_kits(out, 'lucia').get(0x13cbed55).slice(0, 1), GARMENTS.lucia.slice(0, 1));   // the garment kits stay first
  assert.equal(TT.apply(out, choice)[0], out);                                       // again: nothing to do
  assert.deepEqual(TT.apply(out, choice)[1], []);
  const [back, log2] = TT.apply(out, { remove: choice.add });
  assert.equal(log2.length, 4);
  assert.ok(log2.every((x) => x.way === 'experimental' && x.row));
  assert.deepEqual(sections_except(b, back, new Set()), []);                       // the sections are the old ones again, byte for byte
});

test('the game\'s own way: taken out and added back gives the same save', () => {
  const [one] = TT.apply(synthSave(), { add: addOf('jason', [SO_JASON, COLORED]) });
  const [before] = TT._remove(one, [['jason', h(COLORED)]], TT.FOLLOW_RECORDS);
  assert.deepEqual(tattoo_rows(before).map(([i]) => i), [h(SO_JASON)]);
  assert.deepEqual(tattoo_rows(before).map(([, , f]) => f), [true]);                // the flag went back to the one left
  const [after, log] = TT.apply(before, { add: addOf('jason', [COLORED]) });
  assert.equal(log[0].way, 'game');
  assert.deepEqual(sections_except(one, after, new Set()), []);
});

test('a later tattoo goes after the last one, the flag moves to it', () => {
  const [one] = TT.apply(synthSave(), { add: addOf('lucia', pickOf('lucia', 2)) });
  const third = pickOf('lucia', 1, pickOf('lucia', 2))[0];
  const [two] = TT.apply(one, { add: addOf('lucia', [third]) });
  assert.deepEqual(tattoo_rows(two, 'lucia').map(([i, , f]) => [i, f]), [...pickOf('lucia', 2).map((x) => [h(x), false]), [h(third), true]]);
  const kits = look_kits(two, 'lucia').get(BASE_LOOK);
  assert.deepEqual(kits.map(([k]) => k), [...GARMENTS.lucia.map(([g]) => g), ...pickOf('lucia', 2).map(h), h(third)]);
  // the Items entries of the wardrobe's children stay together: the new ones right after the garment's
  const [, invs] = guns._inventories(new fl.Save(two).text(money.SEC_INV));
  const ents = items._column(invs[guns.NTH.lucia][money.K_ITEMS]).map(Number);
  assert.deepEqual(ents.slice(3), [(0 << 4) | 4, (1 << 4) | 4, (3 << 4) | 1, (4 << 4) | 1, (5 << 4) | 1, 5]);
});

// a tattoo row with no kit, as Save Garage's old "Add everything" left them
function addRow(b, who, item) {
  const sv = new fl.Save(b), t = sv.text(money.SEC_INV), [, invs] = guns._inventories(t), nth = guns.NTH[who];
  const st = new items._State(invs[nth], who), plan = new items._Plan(who, st);
  plan.add(1, item, TT.SLOT, ['old', st.wardrobe]);
  let [high, used, low] = items._console(invs);
  const next = () => { for (;;) { low += 1n; const u = (high << 32n) | low; if (!used.has(u)) { used.add(u); return items._signed(u); } } };
  const [values, np, ni] = items._layout(plan, invs[nth], next);
  sv.set_text(money.SEC_INV, items._edit(t, nth, invs[nth], values, np, ni, []));
  return sv.build();
}

test('rows without kits get their kits, no row added', () => {
  const pick = pickOf('jason', 2);
  const b = addRow(addRow(synthSave(), 'jason', h(pick[0])), 'jason', h(pick[1]));
  const c = TT.read(b).characters.jason;
  assert.deepEqual(pick.map((x) => c.have[x]), [{ owned: true, worn: false, flag: false }, { owned: true, worn: false, flag: false }]);
  const [out, log] = TT.apply(b, { add: addOf('jason', pick) });
  assert.deepEqual(log.map((x) => x.row), [false, false]);
  assert.deepEqual(tattoo_rows(out), tattoo_rows(b));                                // no row added, no flag moved
  const c2 = TT.read(out).characters.jason;
  assert.ok(pick.every((x) => c2.have[x].worn));
});

test('taking one off moves the flag back', () => {
  const ids = pickOf('lucia', 3);
  const [b] = TT.apply(synthSave(), { add: addOf('lucia', ids) });
  const [out, log] = TT.apply(b, { remove: addOf('lucia', [ids[2]]) });
  assert.equal(log[0].way, 'experimental');
  assert.deepEqual(log[0].looks, ['13cbed55', '2750d0b2', '3db5f65a']);
  assert.deepEqual(tattoo_rows(out, 'lucia').map(([i, , f]) => [i, f]), [[h(ids[0]), false], [h(ids[1]), true]]);
  for (const kits of look_kits(out, 'lucia').values()) assert.ok(!kits.some(([k]) => k === h(ids[2])));
  assert.deepEqual(tattoo_rows(out, 'jason'), tattoo_rows(b, 'jason'));
  assert.equal(TT.apply(out, { remove: addOf('lucia', [ids[2]]) })[0], out);
});

test('taking all off: none left, the garment kits and the other character untouched', () => {
  const ids = pickOf('jason', 5);
  const [b] = TT.apply(synthSave(), { add: [...addOf('jason', ids), ...addOf('lucia', [SO_LUCIA])] });
  const [out, log] = TT.apply(b, { remove: addOf('jason', ids) });
  assert.equal(log.length, 5);
  assert.deepEqual(tattoo_rows(out), []);
  assert.deepEqual(TT.read(out).characters.jason.have, {});
  assert.deepEqual(look_kits(out).get(BASE_LOOK), GARMENTS.jason);
  assert.deepEqual(tattoo_rows(out, 'lucia'), tattoo_rows(b, 'lucia'));
  assert.deepEqual(look_kits(out, 'lucia'), look_kits(b, 'lucia'));
});

test('taking off: a garment is never taken out, another character\'s tattoo is', () => {
  const b = synthSave();
  assert.equal(code(() => TT.apply(b, { remove: [{ owner: 'jason', item: '00233eb5' }] })), 'not_offered');
  assert.deepEqual(TT.apply(b, { remove: addOf('jason', [SO_LUCIA]) }), [b, []]);    // a tattoo he doesn't have: nothing to do
  const [x] = TT.apply(b, { add: addOf('lucia', [SO_LUCIA]) });
  const lucia = look_kits(x, 'lucia');
  const r = TT.read(x);
  assert.deepEqual(r.characters.lucia.other, []);
  assert.deepEqual(lucia.get(BASE_LOOK).slice(-1), [[h(SO_LUCIA), BASE]]);
});

test('refused: the base look has no kits yet, the wardrobe holds nothing', () => {
  const early = synthSave({ jason: new Map() });
  const r = TT.read(early);
  assert.equal(r.characters.jason.problem, 'tattoo_layout');
  assert.match(r.characters.jason.detail, /base look \(3db5f65a\) has no kits yet/);
  assert.equal(r.characters.lucia.problem, null);
  assert.equal(code(() => TT.apply(early, { add: addOf('jason', [COLORED]) })), 'tattoo_layout');
  const bare = T.save({ lucia: new Map([[BASE_LOOK, [GARMENTS.lucia, 0, 0]]]) });
  assert.match(detail(() => TT.apply(bare, { add: addOf('lucia', [SO_LUCIA]) })), /wardrobe holds nothing yet/);
});

test('items.remove takes a catalogue tattoo out through here, row and kits together', () => {
  const cat = '4ea24b17';                                                            // Blooming Floral, Lucia's, in the catalogue
  assert.equal(items.ITEMS.get(h(cat)).k, 'tattoo');
  const [b] = TT.apply(synthSave(), { add: addOf('lucia', [cat]) });
  const [out, log] = items.remove(b, { remove: addOf('lucia', [cat]) });
  assert.ok(log.some((x) => x.step === 'tattoos'));
  assert.deepEqual(tattoo_rows(out, 'lucia'), []);
  assert.ok(![...look_kits(out, 'lucia').values()].some((k) => k.some(([x]) => x === h(cat))));
});

test('the edit pipeline takes it (edits.tattoos)', async () => {
  const b = synthSave();
  const [out, log] = await A.apply(b, { tattoos: { add: addOf('jason', [SHADED]) } });
  assert.equal(log.filter((x) => x.step === 'tattoos').length, 1);
  assert.ok(TT.read(out).characters.jason.have[SHADED].worn);
});

// ---------------------------------------------------------------- real saves, read in memory
test('real saves: read, a round trip on both characters, and the same edit again', { skip: !hasRealSaves() && 'no real saves on this computer' }, () => {
  for (const { slot, jsav: b } of realSaves()) {
    const r = TT.read(b);
    if (r.problem || r.characters.lucia.problem || r.characters.jason.problem) continue;
    const add = { add: [...addOf('lucia', pickOf('lucia', 2, Object.keys(r.characters.lucia.have))), ...addOf('jason', pickOf('jason', 2, Object.keys(r.characters.jason.have)))] };
    const [out, log] = TT.apply(b, add);
    assert.equal(log.length, 4, slot);
    assert.deepEqual(sections_except(b, out, EDITED), [], slot);
    assert.equal(TT.apply(out, add)[0], out, slot);
    const [back] = TT.apply(out, { remove: add.add });
    assert.deepEqual(sections_except(b, back, new Set()), [], slot);
  }
});
