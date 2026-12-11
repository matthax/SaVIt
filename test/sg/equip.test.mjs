// lib/sg/equip.mjs: port of save-garage tests/test_equip.py (equip by hash on the vest test's small synthetic save:
// hash parsing and resolution, compatibility, the unverified-slot refusal, equip / unequip / replacing a conflicting
// component, idempotence, and that nothing else in the two sections changes), plus a read-only check on the real saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as synth from './synth.mjs';
import * as T from './wardrobesynth.mjs';
import { V, load, code } from './wardrobesynth.mjs';
import { realSaves } from './real.mjs';
import { loads } from '../../lib/sg/py.mjs';

const { mods: { equip: E, player: P, items: I }, todo } = await load('equip', 'player', 'items');
const { todo: todoItems } = await load('equip', 'player', 'items', 'guns', 'weaponunlocks');
const J = M.joaat;
const GLOVES = 0xd63d6549, GLOVE_SLOT = J('slotid_wardrobe_gloves');
const LUCIA_GLOVES = 0x51a1206f;
const hx = fl.hexid;

// a Jason clothing slot where every garment seen worn is BASE (lower_layer_02 until 1.47.0)
let LEG_SLOT, LEG_A, LEG_B;
if (!todo) {
  const jClothing = [...I.ITEMS.values()].filter((e) => e.k === 'clothing' && e.c === 'J');
  LEG_SLOT = [...new Set(jClothing.map((e) => parseInt(e.s, 16)))].sort((a, b) => a - b).find((sl) => {
    const seen = Object.keys(E.STATES_SEEN_().get(sl) || {});
    return seen.length === 1 && seen[0] === hx(E.BASE) && jClothing.filter((e) => parseInt(e.s, 16) === sl).length >= 2;
  });
  [LEG_A, LEG_B] = jClothing.filter((e) => parseInt(e.s, 16) === LEG_SLOT).slice(0, 2).map((e) => parseInt(e.id, 16));
}
const ITEMS = () => [...I.ITEMS.values()];

const make = (jasonRows, jasonOutfit = [], luciaRows = []) => V.save(V.character('lucia'), V.character('jason', { outfit: jasonOutfit }), [...luciaRows], [...jasonRows]);
function parts(b) {
  const s = new fl.Save(b);
  return [s.text(V.P.LOOKS), s.text(M.SEC_INV)];
}
const vest_of = (b, who) => P.read(b).characters.find((c) => c.key === who).vest;
const same = (x, y) => assert.ok(Buffer.isBuffer(x) && Buffer.isBuffer(y) && x.equals(y));
// unittest's mock.patch.object(E, 'HIDES', {'jason': {}, 'lucia': {}}) for the Apply tests
function noHides(fn) {
  return () => {
    const keep = { ...E.HIDES };
    E.HIDES.jason = new Map(); E.HIDES.lucia = new Map();
    try { return fn(); } finally { Object.assign(E.HIDES, keep); }
  };
}
// noHides for a test that awaits (SaVIt's savedit.apply, lib/sg/apply.mjs, is async)
function noHidesA(fn) {
  return async () => {
    const keep = { ...E.HIDES };
    E.HIDES.jason = new Map(); E.HIDES.lucia = new Map();
    try { return await fn(); } finally { Object.assign(E.HIDES, keep); }
  };
}
const sapply = async (b, edits) => (await import('../../lib/sg/apply.mjs')).apply(b, edits);
const ROWS = () => [[GLOVES, GLOVE_SLOT, false], [LEG_A, LEG_SLOT, true], [LEG_B, LEG_SLOT, false]];
const kitsOf = (b) => E._kitsjson(loads(parts(b)[0]));

// ---------------------------------------------------------------- Resolve
test('hash parsing', { todo }, () => {
  for (const x of ['0xD63D6549', 'd63d6549', ' 0xd63d6549 ', GLOVES]) assert.equal(E.parse_hash(x), GLOVES);
  for (const bad of ['', '0x', 'xyz', '0x1FFFFFFFF', 0, -1, 2 ** 32, null, true, 1.5, '0xd63d65490']) assert.equal(code(() => E.parse_hash(bad)), 'bad_hash', String(bad));
});

test('the gloves', { todo }, () => {
  const r = E.resolve(GLOVES);
  assert.ok(r.known);
  assert.deepEqual([r.slot, r.slotName, r.who, r.cat], ['f5da1b9e', 'slotid_wardrobe_gloves', ['jason'], 'bags']);
  assert.ok(r.tags.includes('edited'));                          // only seen in edited saves
  assert.equal(r.name, 'garment_s01_glovessports_mr1_001_002');   // joaat(name) == the hash
  assert.equal(E.resolve(LUCIA_GLOVES).name, 'garment_s01_glovessports_fr1_001_001');
  assert.equal(r.verified, false);
  assert.deepEqual(E.resolve(LUCIA_GLOVES).who, ['lucia']);
});

test('unknown and vest', { todo }, () => {
  assert.equal(E.resolve(0x12345678).known, false);
  const v = E.resolve(P.VEST.jason);
  assert.ok(v.verified && v.who.length === 1 && v.who[0] === 'jason');
});

// ---------------------------------------------------------------- Inspect
test('inspect: status', { todo }, () => {
  const b = make([[GLOVES, GLOVE_SLOT, false]]);
  const r = E.inspect(b, 'jason', '0xD63D6549');
  assert.deepEqual([r.owned, r.status, r.compatible], [true, 'owned', true]);
  assert.equal(E.inspect(b, 'lucia', GLOVES).compatible, false);
  assert.equal(E.inspect(make([]), 'jason', GLOVES).status, 'not_owned');
  const half = make([[GLOVES, GLOVE_SLOT, false]], [GLOVES]);    // in the kits, row not flagged: one mark
  assert.equal(E.inspect(half, 'jason', GLOVES).status, 'half');
  // flagged with no kit: a slot the game keeps elsewhere (Lucia's hat and glasses, in $0xcabbe057): worn, refused
  const elsewhere = E.inspect(make([[GLOVES, GLOVE_SLOT, true]]), 'jason', GLOVES);
  assert.deepEqual([elsewhere.status, elsewhere.keptElsewhere], ['worn', true]);
});

test('inspect: a save it cannot read', { todo }, () => {
  const s = new fl.Save(make([]));
  s.set_text(M.SEC_INV, synth.code_section(M.SEC_INV, {}));
  assert.equal(code(() => E.inspect(s.build(), 'jason', GLOVES)), 'equip_layout');
});

// ---------------------------------------------------------------- HidesOutfit
test('a piece that hid an outfit on a PS5 is never equipped', { todo }, () => {
  const b = make([[GLOVES, GLOVE_SLOT, false]]);
  assert.equal(code(() => E.apply(b, { jason: { equip: [GLOVES], acknowledgeUnverified: true } })), 'hides_outfit');
  const on = make([[GLOVES, GLOVE_SLOT, true]], [GLOVES]);
  const [off] = E.apply(on, { jason: { unequip: [GLOVES] } });
  assert.equal(E.inspect(off, 'jason', GLOVES).status, 'owned');
  assert.deepEqual(new Set(Object.keys(E.HIDES)), new Set(['jason', 'lucia']));
});

// ---------------------------------------------------------------- Apply (HIDES emptied, as unittest's mock.patch)
test('unverified slot is refused by default', { todo }, noHides(() => {
  const b = make(ROWS());
  assert.equal(code(() => E.apply(b, { jason: { equip: [GLOVES] } })), 'unverified_slot');
  assert.equal(code(() => E.apply(b, { jason: { equip: [GLOVES], acknowledgeUnverified: false } })), 'unverified_slot');
}));

test('refusals', { todo }, noHides(() => {
  const b = make(ROWS());
  const ack = { acknowledgeUnverified: true };
  assert.equal(code(() => E.apply(b, { lucia: { equip: [GLOVES], ...ack } })), 'not_compatible');
  assert.equal(code(() => E.apply(b, { jason: { equip: [0x12345678], ...ack } })), 'unknown_item');
  assert.equal(code(() => E.apply(b, { jason: { equip: ['zz'], ...ack } })), 'bad_hash');
  assert.equal(code(() => E.apply(make([]), { jason: { equip: [GLOVES], ...ack } })), 'not_owned');
  assert.equal(code(() => E.apply(b, { jason: { equip: [GLOVES], unequip: [GLOVES], ...ack } })), 'bad_request');
  assert.equal(code(() => E.apply(b, { bob: {} })), 'bad_request');
  assert.equal(code(() => E.apply(b, { jason: { equip: GLOVES } })), 'bad_request');
}));

test('equip gloves writes both marks and nothing else', { todo }, noHides(() => {
  const b = make(ROWS());
  const [out, log] = E.apply(b, { jason: { equip: ['0xD63D6549'], acknowledgeUnverified: true } });
  assert.equal(log.length, 1);
  assert.equal(log[0].verified, false);
  const r = E.inspect(out, 'jason', GLOVES);
  assert.deepEqual([r.status, r.equipped, r.inOutfit], ['worn', true, true]);
  const [lt0, it0] = parts(b), [lt, it] = parts(out);
  assert.equal(new fl.Save(out).text(V.P.CHAR), new fl.Save(b).text(V.P.CHAR));   // the other sections byte for byte
  const a = loads(it0), z = loads(it);
  const fa = E._flags(a).jason, fz = E._flags(z).jason;
  assert.deepEqual(fa.map(([i, s]) => [i, s]), fz.map(([i, s]) => [i, s]));
  assert.deepEqual(fa.filter(([, , f], k) => f !== fz[k][2]).map(([i]) => i), [GLOVES]);   // only the gloves' flag
  assert.deepEqual(E._flags(a).lucia, E._flags(z).lucia);
  assert.equal(fz[1][2], true);
  const ka = E._kitsjson(loads(lt0)), kz = E._kitsjson(loads(lt));
  assert.deepEqual(kz.jason, [...ka.jason, [GLOVES, `0x${hx(E.BASE)}`]]);   // appended with the BASE state
  assert.deepEqual(kz.lucia, ka.lucia);
  const [again, log2] = E.apply(out, { jason: { equip: [GLOVES], acknowledgeUnverified: true } });
  same(again, out);
  assert.deepEqual(log2, []);
}));

test('equip replaces a conflicting component', { todo }, noHides(() => {
  const b = make(ROWS(), [LEG_A]);
  assert.deepEqual(E.inspect(b, 'jason', LEG_B).conflicts, { rows: [hx(LEG_A)], kits: [hx(LEG_A)] });
  const [out, log] = E.apply(b, { jason: { equip: [LEG_B], acknowledgeUnverified: true } });
  assert.deepEqual(log[0].replaced, [hx(LEG_A)]);
  assert.equal(E.inspect(out, 'jason', LEG_B).status, 'worn');
  assert.equal(E.inspect(out, 'jason', LEG_A).status, 'owned');
  assert.deepEqual(kitsOf(out).jason.map(([k]) => k), [V.SHIRT.jason, LEG_B]);
}));

test('costume kits are never removed', { todo }, noHides(() => {
  const b = make(ROWS(), [0x0badf00d]);                           // a kit the catalogue doesn't know
  const [out] = E.apply(b, { jason: { equip: [GLOVES], acknowledgeUnverified: true } });
  assert.deepEqual(kitsOf(out).jason.map(([k]) => k), [V.SHIRT.jason, 0x0badf00d, GLOVES]);
}));

test('unequip and round trip', { todo }, noHides(() => {
  const b = make(ROWS());
  const [on] = E.apply(b, { jason: { equip: [GLOVES], acknowledgeUnverified: true } });
  const [off, log] = E.apply(on, { jason: { unequip: [GLOVES] } });
  assert.equal(log[0].to, 'off');
  assert.deepEqual(parts(off), parts(b));                         // undo is exact: both sections byte for byte
  const [same2, log2] = E.apply(b, { jason: { unequip: [GLOVES] } });
  same(same2, b);
  assert.deepEqual(log2, []);
}));

test("the verified vest is player's wear the vest", { todo }, noHides(() => {
  const rows = [[P.VEST.jason, P.VEST_SLOT, false]];
  const b = V.save(V.character('lucia'), V.character('jason', V.WORN), [], rows);
  const [out] = E.apply(b, { jason: { equip: [P.VEST.jason] } });
  assert.equal(vest_of(out, 'jason').state, 'worn');
  same(out, P.apply(b, { jason: { wearVest: true } })[0]);        // byte for byte what player writes
  const [again, log] = E.apply(out, { jason: { equip: [P.VEST.jason] } });
  same(again, out);
  assert.deepEqual(log, []);
}));

test('a bare vest gets its armour record', { todo }, noHides(() => {
  const rows = [[P.VEST.jason, P.VEST_SLOT, false]];
  const b = V.save(V.character('lucia'), V.character('jason'), [], rows);   // no armour record yet
  const [out] = E.apply(b, { jason: { equip: [P.VEST.jason] } });
  assert.equal(vest_of(out, 'jason').state, 'worn');
  assert.equal(vest_of(out, 'jason').armour, 150.0);
}));

test('a locker copy is not a wardrobe row', { todo }, noHides(() => {
  const b = V.save(V.character('lucia'), V.character('jason', V.WORN), [], [[P.VEST.jason, V.LOCKER, false]]);
  assert.equal(code(() => E.apply(b, { jason: { equip: [P.VEST.jason] } })), 'no_wardrobe_row');
  const odd = make([[GLOVES, J('slotid_locker_armor_01'), false]]);   // owned at another slot only: no row to flag
  assert.equal(E.inspect(odd, 'jason', GLOVES).wearable, false);
  assert.equal(code(() => E.apply(odd, { jason: { equip: [GLOVES], acknowledgeUnverified: true } })), 'no_wardrobe_row');
  assert.equal(code(() => E.apply(make([[P.VEST.jason, P.VEST_SLOT, true]]), { jason: { unequip: [P.VEST.jason] } })), 'unverified_slot');
}));

test('through the save pipeline', { todo }, noHidesA(async () => {
  const b = make(ROWS());
  const [out, log] = await sapply(b, { equip: { jason: { equip: ['0xD63D6549'], acknowledgeUnverified: true } } });
  assert.equal(E.inspect(out, 'jason', GLOVES).status, 'worn');
  assert.equal(log[0].what, 'equip');
  const e = await sapply(b, { equip: { jason: { equip: [GLOVES] } } }).then(() => null, (x) => x);
  assert.equal(e?.code ?? e?.message, 'unverified_slot');
}));

test('addIfMissing adds the catalogue item, then wears it', { todo: todoItems }, noHides(() => {
  const b = T.save({ lucia: T.own_outfit(), lucia_owned: T.OWN });   // a full inventory: the Wardrobe's add path needs one
  assert.equal(E.inspect(b, 'jason', GLOVES).status, 'not_owned');
  const [out, log] = E.apply(b, { jason: { equip: [GLOVES], addIfMissing: true, acknowledgeUnverified: true } });
  assert.deepEqual(log.map((x) => x.what), ['items', 'equip']);
  assert.equal(E.inspect(out, 'jason', GLOVES).status, 'worn');
  assert.equal(E.inspect(out, 'lucia', LUCIA_GLOVES).status, 'not_owned');   // the other character untouched
  const [again, log2] = E.apply(out, { jason: { equip: [GLOVES], addIfMissing: true, acknowledgeUnverified: true } });
  same(again, out);
  assert.deepEqual(log2, []);
}));

test('the StateName comes from evidence', { todo }, noHides(() => {
  const shoeSlot = J('slotid_wardrobe_footwear_02');
  const shoe = parseInt(ITEMS().find((e) => e.k === 'clothing' && parseInt(e.s, 16) === shoeSlot && e.c === 'J').id, 16);
  assert.ok('1e2f0834' in E.STATES_SEEN_().get(shoeSlot));         // shoes are worn in another state than BASE
  let b = make([[shoe, shoeSlot, false]]);
  assert.equal(E.inspect(b, 'jason', shoe).state, null);
  assert.equal(code(() => E.apply(b, { jason: { equip: [shoe], acknowledgeUnverified: true } })), 'unknown_state');
  // the gloves: the bundled Jumpsuit outfits (game-written) wear chemical gloves in BASE, so BASE on evidence
  assert.deepEqual(E.STATES_SEEN_().get(GLOVE_SLOT), { '44e21c90': 2 });
  const g = E.inspect(make(ROWS()), 'jason', GLOVES);
  assert.equal(g.state, hx(E.BASE));
  assert.ok(g.stateWhy.includes('every garment seen'));
  // a slot nobody has seen worn: BASE, and the page says it is a guess
  const lone = J('slotid_wardrobe_upper_layer_07');
  const item = parseInt(ITEMS().find((e) => e.k === 'clothing' && parseInt(e.s, 16) === lone).id, 16);
  assert.equal(E.STATES_SEEN_().has(lone), false);
  assert.ok(E.inspect(make([[item, lone, false]]), 'jason', item).stateWhy.includes('guess'));
  // the garment's own state when another of the character's outfits holds it (here the other saved outfit)
  b = V.save(V.character('lucia'), V.character('jason', { other: [shoe] }), [], [[shoe, shoeSlot, false]]);
  const t = new fl.Save(b).text(V.P.LOOKS).replaceAll(`"0x${hx(shoe)}"},"$0x3eaddcd7":{"$data":"0x${hx(E.BASE)}"`,
    `"0x${hx(shoe)}"},"$0x3eaddcd7":{"$data":"0x1e2f0834"`);
  const s2 = new fl.Save(b);
  s2.set_text(V.P.LOOKS, t);
  b = s2.build();
  assert.equal(E.inspect(b, 'jason', shoe).state, '1e2f0834');
  const [out] = E.apply(b, { jason: { equip: [shoe], acknowledgeUnverified: true } });
  assert.ok(kitsOf(out).jason.some(([k, st]) => k === shoe && st === '0x1e2f0834'));
}));

test("a kit the catalogue lacks is replaced by its wardrobe row's slot", { todo }, noHides(() => {
  const hatSlot = J('slotid_wardrobe_headwear_02');
  const odd = 0x0badf00d;                                          // not in the catalogue, but its row says gloves
  const b = make([...ROWS(), [odd, GLOVE_SLOT, true]], [odd]);
  assert.deepEqual(E.inspect(b, 'jason', GLOVES).conflicts.kits, [hx(odd)]);
  const [out, log] = E.apply(b, { jason: { equip: [GLOVES], acknowledgeUnverified: true } });
  assert.deepEqual(log[0].replaced, [hx(odd)]);
  assert.ok(!kitsOf(out).jason.some(([k]) => k === odd));
  assert.notEqual(hatSlot, GLOVE_SLOT);
}));

test('preview writes nothing and matches apply', { todo }, noHides(() => {
  const b = make(ROWS());
  const edit = { jason: { equip: ['d63d6549'], acknowledgeUnverified: true } };
  const before = Buffer.from(b);
  assert.deepEqual(E.preview(b, edit), E.apply(b, edit)[1]);
  same(b, before);
  assert.equal(code(() => E.preview(b, { jason: { equip: ['d63d6549'] } })), 'unverified_slot');
}));

const hats = (n) => {
  const hatSlot = J('slotid_wardrobe_headwear_02');
  return [hatSlot, ITEMS().filter((e) => e.k === 'clothing' && parseInt(e.s, 16) === hatSlot && e.c.includes('J')).slice(0, n).map((e) => parseInt(e.id, 16))];
};

test('a slot the game keeps elsewhere is refused', { todo }, noHides(() => {
  const [hatSlot, hs] = hats(2);
  const b = make([[hs[0], hatSlot, true], [hs[1], hatSlot, false], [GLOVES, GLOVE_SLOT, false]]);   // hat 0 worn, not in the kits
  const ack = { acknowledgeUnverified: true };
  for (const edit of [{ equip: [hs[1]] }, { equip: [hs[0]] }, { unequip: [hs[0]] }]) {
    assert.equal(code(() => E.apply(b, { jason: { ...edit, ...ack } })), 'kept_elsewhere', JSON.stringify(edit));
  }
  const [out] = E.apply(b, { jason: { equip: [GLOVES], ...ack } });   // another slot is fine
  assert.equal(E.inspect(out, 'jason', GLOVES).status, 'worn');
}));

test('a slot the game keeps elsewhere can be taken off', { todo }, noHides(() => {
  const [hatSlot, hs] = hats(2);
  const b = make([[hs[0], hatSlot, true], [hs[1], hatSlot, false], [GLOVES, GLOVE_SLOT, false]]);
  const [out, log] = E.apply(b, { jason: { unequip: [hs[0]], takeOffKept: true } });   // the Outfit editor's "Take off"
  assert.equal(E.inspect(out, 'jason', hs[0]).equipped, false);
  assert.equal(log[0].hash, hx(hs[0]));
  // the flag only lets an unequip through: equipping the same row is still refused
  assert.equal(code(() => E.apply(b, { jason: { equip: [hs[0]], takeOffKept: true } })), 'kept_elsewhere');
}));

test("take off writes only that row's flag", { todo }, noHides(() => {
  const [hatSlot, hs] = hats(2);
  const b = make([[hs[0], hatSlot, true], [hs[1], hatSlot, false], [GLOVES, GLOVE_SLOT, true]], [GLOVES]);
  const [out, log] = E.apply(b, { jason: { unequip: [hs[0]], takeOffKept: true } });
  const [l0, i0] = parts(b), [l1, i1] = parts(out);
  assert.equal(l0, l1);                                            // PlayerAppearance (and $0xcabbe057) untouched
  assert.deepEqual(E._flags(loads(i1)).jason, [[hs[0], hatSlot, false], [hs[1], hatSlot, false], [GLOVES, GLOVE_SLOT, true]]);
  assert.deepEqual(E._flags(loads(i0)).lucia, E._flags(loads(i1)).lucia);
  const [nth] = E._wardrobes(i0).jason;
  assert.equal(i1, E.je.put(i0, E._items_path(nth, 0), 'false'));   // the inventory: that one flag, nothing else
  assert.deepEqual(log.map((x) => x.savedOutfit), [false]);
  same(E.apply(out, { jason: { unequip: [hs[0]], takeOffKept: true } })[0], out);   // again: nothing
}));

test('take off is only for the also-worn item itself', { todo }, noHides(() => {
  const [hatSlot, hs] = hats(3);
  // hat 0 worn and kept elsewhere; hat 1 in the outfit's kits, hat 2 owned and not worn: the slot is kept elsewhere
  const b = make([[hs[0], hatSlot, true], [hs[1], hatSlot, true], [hs[2], hatSlot, false]], [hs[1]]);
  assert.ok(E.inspect(b, 'jason', hs[1]).keptElsewhere);
  for (const h of [hs[1], hs[2]]) assert.equal(code(() => E.apply(b, { jason: { unequip: [h], takeOffKept: true } })), 'kept_elsewhere', hx(h));
  assert.equal(code(() => E.apply(b, { jason: { equip: [hs[2]], takeOffKept: true, acknowledgeUnverified: true } })), 'kept_elsewhere');
  const [out] = E.apply(b, { jason: { unequip: [hs[0]], takeOffKept: true } });
  assert.equal(parts(out)[0], parts(b)[0]);                        // the outfit's kits (hat 1 among them) untouched
}));

test('the take-off flag must be a bool and never takes the vest off', { todo }, noHides(() => {
  const [hatSlot, [hat]] = hats(1);
  const b = make([[hat, hatSlot, true], V.vest_row('jason', true)]);
  for (const bad of ['yes', 1, null, []]) assert.equal(code(() => E.apply(b, { jason: { unequip: [hat], takeOffKept: bad } })), 'bad_request', String(bad));
  assert.equal(code(() => E.apply(b, { jason: { unequip: [P.VEST.jason], takeOffKept: true } })), 'unverified_slot');
}));

test('two items at one slot are refused', { todo }, noHides(() => {
  const b = make(ROWS());
  assert.equal(code(() => E.apply(b, { jason: { equip: [LEG_A, LEG_B], acknowledgeUnverified: true } })), 'same_slot');
  assert.equal(code(() => E.apply(b, { jason: { equip: [GLOVES, GLOVES], acknowledgeUnverified: true } })), 'bad_request');
}));

test('a saved-outfit slot worn directly (without a name) is refused', { todo }, noHides(() => {
  const s = new fl.Save(make(ROWS()));
  s.set_text(V.P.LOOKS, s.text(V.P.LOOKS).replaceAll(`0x${hx(V.OUTFIT)}`, '0x563e915a'));   // Jason wears outfit slot 563e915a
  const bad = s.build();
  assert.equal(code(() => E.inspect(bad, 'jason', GLOVES)), 'equip_layout');
  assert.equal(code(() => E.apply(bad, { jason: { equip: [GLOVES], acknowledgeUnverified: true } })), 'equip_layout');
}));

test("the other character's missing outfit is a refusal, not a crash", { todo }, noHides(() => {
  const b = V.save(V.character('lucia', { active: 0x12345678 }), V.character('jason'), [], ROWS());
  assert.equal(code(() => E.apply(b, { jason: { equip: [GLOVES], acknowledgeUnverified: true } })), 'equip_layout');
}));

// an Outfit editor slot written with an unverified state in the same patch is not evidence for equip
test('the state evidence is the save before the patch', { todo }, noHidesA(async () => {
  const b = T.save({ lucia: T.own_outfit(), lucia_owned: T.OWN, jason_owned: ['d63d6549'] });
  const odd = 'cb0c56d7';
  const patch = { outfitEditor: { jason: { slots: { '563e915a': { kits: [['d63d6549', odd]], label: 'cbe62f7c' } }, acknowledgeUnverified: true } },
    equip: { jason: { equip: ['d63d6549'], acknowledgeUnverified: true } } };
  const [out] = await sapply(b, patch);
  const worn = new Map(E._kitsjson(loads(new fl.Save(out).text(V.P.LOOKS))).jason);
  assert.equal(worn.get(GLOVES), `0x${hx(E.BASE)}`);                                   // the preview's state, not cb0c56d7
  assert.equal(E.inspect(b, 'jason', GLOVES).state, hx(E.BASE));
}));

test('no active outfit record is refused', { todo }, noHides(() => {
  const b = V.save(V.character('lucia'), V.character('jason', { active: 0x12345678 }), [], ROWS());
  assert.equal(code(() => E.apply(b, { jason: { equip: [GLOVES], acknowledgeUnverified: true } })), 'equip_layout');
}));

// ---------------------------------------------------------------- 1.50.0 StateName words (test_names_150.py's equip part)
test('state words: joaat matches and equip.STATES', { todo }, () => {
  for (const [w, h] of [['var_002', 0x07b2e66b], ['state_002', 0xe5b8a1a9], ['var_007', 0xcc446f8f], ['up_helmet', 0xb84fc004]]) {
    assert.equal(J(w), h);
    assert.equal(E.STATES.get(h), w);
  }
});

// ---------------------------------------------------------------- the real saves (read only, nothing written to disk)
test('real saves: inspect every character, equip one owned garment, only the two sections change', { todo, skip: !realSaves().length && 'no real saves on this computer' }, () => {
  let edited = 0;
  for (const { slot, jsav } of realSaves()) {
    const s0 = synth.sections(jsav);
    const it = new fl.Save(jsav).text(M.SEC_INV);
    const wds = E._wardrobes(it);
    for (const who of E.WHO) {
      assert.ok(wds[who], `${slot} ${who}: wardrobe read`);
      // inspect each owned catalogue garment once: no crash, only the module's own refusals
      const owned = [...new Set(wds[who][1].map(([i]) => i))].filter((i) => E.resolve(i).known);
      for (const i of owned.slice(0, 40)) {
        try { E.inspect(jsav, who, i); } catch (e) { assert.ok(['equip_layout'].includes(e.code), `${slot} ${who} ${hx(i)}: ${e.message}`); }
      }
      // a typical edit: put on an owned garment at its own slot, not worn, at a slot with a known state
      for (const i of owned) {
        let r;
        try { r = E.inspect(jsav, who, i); } catch { break; }
        if (!r.compatible || r.equipped || !r.wearable || r.keptElsewhere || r.state === null || E.HIDES[who].has(i)) continue;
        const [out, log] = E.apply(jsav, { [who]: { equip: [i], acknowledgeUnverified: true } });
        assert.ok(log.length >= 1, `${slot} ${who} ${hx(i)}`);
        const s1 = synth.sections(out);
        for (const h of Object.keys(s0)) {
          JSON.parse(s1[h]);
          if (Number(h) !== M.SEC_INV && Number(h) !== V.P.LOOKS) assert.equal(s1[h], s0[h], `${slot} section ${Number(h).toString(16)}`);
        }
        assert.equal(E.inspect(out, who, i).status, 'worn', `${slot} ${who} ${hx(i)}`);
        edited++;
        break;
      }
    }
  }
  assert.ok(edited > 0, 'no real save had a garment to put on');
});

// SaVIt: the Wardrobe's Wear by hash (public/areas/wardrobe.js EQ_WHY) has words for every refusal equip.mjs gives
// (bad_request is a malformed edit, which the page never builds)
test("SaVIt's Wear by hash has words for every refusal", async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../../lib/sg/equip.mjs', import.meta.url), 'utf8');
  const codes = new Set([...src.matchAll(/FeatureError\('([a-z_]+)'/g)].map((m) => m[1]));
  const page = fs.readFileSync(new URL('../../public/areas/wardrobe.js', import.meta.url), 'utf8');
  const block = page.slice(page.indexOf('const EQ_WHY'), page.indexOf('const eqWhy'));
  assert.ok(codes.size > 10 && block.length > 100);
  for (const c of codes) if (c !== 'bad_request') assert.ok(block.includes(`${c}:`), c);
});
