// Port of NotHGM/save-garage tests/test_outfit_editor.py (GPL-3.0, with the additional terms in NOTICE): the Custom
// Outfit Editor (outfiteditor.mjs) on the saved-outfits test's synthetic save (nothing from a real save): reading the 11
// slots and the outfit being worn, setting / clearing / duplicating a slot, the evidence rules and their refusals,
// export and import, missing catalogue garments added first, the same edit again changing nothing, and only the edited
// records changing. Save Garage's checks of its own page's script and translations (app.js, i18n) have no counterpart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as O from '../../lib/sg/outfits.mjs';
import * as E from '../../lib/sg/equip.mjs';
import * as items from '../../lib/sg/items.mjs';
import * as gamelabels from '../../lib/sg/gamelabels.mjs';
import * as garmentdrops from '../../lib/sg/garmentdrops.mjs';
import * as X from '../../lib/sg/outfiteditor.mjs';
import * as A from '../../lib/sg/apply.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';

const D = data('outfitdata');
const GLOVES_J = 0xd63d6549;
const SHADES_J = 0x020ebcbf;                                      // a catalogue glasses item of Jason's (tag game)
const TEES_J = ['fbb41b17', 'f8511dd0'];                          // two of Jason's T-shirts: one wardrobe slot (025dd593)
const BASE = 0x44e21c90;
const EMPTY_J = 0x563e915a;                                       // an outfit slot (empty in the fixture)
const SPARE = 0x6d89bedc;                                         // another one
const WORN = 0x9d26590d;                                          // the game slot the characters wear (ActiveOutfitSlot)
const LABEL_TITLE = Object.keys(gamelabels.OWNER_LABELS).map(Number).find((h) => !X.BUNDLED_LABELS.has(h));   // a game title no outfit uses
const hx = X._hex;

const code = (fn) => { try { fn(); } catch (e) { if (e instanceof fl.FeatureError || e instanceof M.SaveError) return e.code; throw e; } return null; };
const acode = async (fn) => { try { await fn(); } catch (e) { if (e instanceof M.SaveError || e instanceof fl.FeatureError) return e.code; throw e; } return null; };
const chars = (b) => Object.fromEntries(X.read(b).characters.map((c) => [c.key, c]));
const slot_of = (b, who, slot) => chars(b)[who].slots.find((s) => s.slot === hx(slot));
const bundled = (who, name) => D.OUTFITS.find((o) => o.who === who && o.name === name);
const wearing = (kits) => T.appearance(null, new Map([[WORN, [kits, 0, 0]]]));   // Jason wears `kits` in the game slot
const fixture = () => T.save({ lucia: T.own_outfit(), lucia_owned: T.OWN });
const set_ = (b, who, slot, target, ack = false) => X.apply(b, { [who]: { slots: { [hx(slot)]: target }, acknowledgeUnverified: ack } });
const same = (r, b) => { assert.equal(r[0], b); assert.deepEqual(r[1], []); };

// ---------------------------------------------------------------- Read
test('read: the slots and the outfit being worn', () => {
  const c = chars(fixture());
  assert.deepEqual(c.lucia.slots.map((s) => s.slot), O.SLOTS.filter((s) => O.OUTFIT_SLOTS.has(s)).map(hx));
  const own = c.lucia.slots.find((s) => s.slot === 'e251a9c6');
  assert.deepEqual([own.empty, own.label, own.labelName, own.kits.length], [false, 'cbe62f7c', 'Outfit', 2]);
  assert.ok(own.kits.every((k) => k.owned));
  assert.ok(c.jason.slots.every((s) => s.empty));
  assert.equal(c.jason.current.slot, hx(WORN));
  assert.ok(c.jason.labels.some((l) => l.hash === 'cbe62f7c' && l.name === 'Outfit'));
  assert.equal(c.jason.problem, null);
});

test('read: a layout it can\'t edit says why', () => {
  const bad = T.save({ app: T.appearance(new Map([[0x1116fccb, [[[1, 2]], T.OUTFIT, 0]]])) });   // a game slot named
  const c = chars(bad).lucia;
  assert.equal(c.problem, 'outfits_layout');
  assert.match(c.problemDetail, /game slot 1116fccb is named/);
  assert.equal(code(() => X.apply(bad, { jason: { slots: { [hx(EMPTY_J)]: null } } })), 'outfits_layout');
});

test('take off: the also-worn items equip takes off with takeOffKept, and only those', () => {
  const hat = [...items.ITEMS.values()].find((e) => e.k === 'clothing' && e.s === hx(M.joaat('slotid_wardrobe_headwear_02')) && e.c.includes('J')).id;
  let b = T.save({ jason_owned: [hat, hx(SHADES_J), TEES_J[0]], app: wearing([[parseInt(TEES_J[0], 16), BASE]]) });
  const s = new fl.Save(b);
  let it = s.text(M.SEC_INV);
  const [nth, rows] = E._wardrobes(it).jason;
  for (let i = 0; i < rows.length; i++) it = E.je.put(it, E._items_path(nth, i), 'true');   // all three worn
  s.set_text(M.SEC_INV, it);
  b = s.build();
  const cur = chars(b).jason.current;
  assert.deepEqual([...cur.wornElsewhere].sort(), [hat, hx(SHADES_J)].sort());
  assert.deepEqual([...cur.takeOff].sort(), [...cur.wornElsewhere].sort());
  assert.deepEqual(chars(b).lucia.current.takeOff, []);
  const [out, log] = E.apply(b, { jason: { unequip: cur.takeOff, takeOffKept: true } });
  assert.equal(log.length, 2);
  assert.deepEqual(chars(out).jason.current.wornElsewhere, []);
  assert.equal(new fl.Save(out).text(O.SEC), new fl.Save(b).text(O.SEC));            // no outfit record changes
  assert.deepEqual(E._wardrobes(new fl.Save(out).text(M.SEC_INV)).jason[1].map(([, , f]) => f), [false, false, true]);
});

// ---------------------------------------------------------------- Apply
test('apply: sixty garments fit one outfit', () => {
  const game = O.SLOTS.find((sl) => !O.OUTFIT_SLOTS.has(sl) && sl !== WORN);
  const kits = Array.from({ length: X.MAX_KITS }, (_, i) => [0x1000 + i, BASE]);
  const b = T.save({ app: T.appearance(null, new Map([[game, [kits, 0, 0]]])) });
  const [out, log] = set_(b, 'jason', EMPTY_J, { kits: kits.map(([g, s]) => [hx(g), hx(s)]), label: hx(X.GENERIC) });
  assert.equal(X.MAX_KITS, 60);
  assert.equal(slot_of(out, 'jason', EMPTY_J).kits.length, 60);
  assert.equal(log[log.length - 1].garments, 60);
});

test('apply: an outfit from the one being worn plus shades, the shades added to his wardrobe', () => {
  const b = T.save({ app: wearing([[0x5de8bb60, BASE]]) });                          // the bundled Nudist garment (seen, BASE)
  const cur = chars(b).jason.current;
  const target = { kits: [...cur.kits.map((k) => [k.id, k.state]), [hx(SHADES_J), '44e21c90']], label: hx(X.GENERIC) };
  const [out, log] = set_(b, 'jason', EMPTY_J, target);
  const s = slot_of(out, 'jason', EMPTY_J);
  assert.deepEqual(s.kits.map((k) => k.id), ['5de8bb60', hx(SHADES_J)]);
  assert.ok(s.kits.find((k) => k.id === hx(SHADES_J)).owned);
  assert.deepEqual(log.map((x) => x.what), ['items', 'outfits']);
  same(set_(out, 'jason', EMPTY_J, target), out);                                   // the same edit again: nothing
});

test('apply: only the edited record changes', () => {
  const b = fixture(), o = bundled('jason', 'Diver');
  const [out] = set_(b, 'jason', EMPTY_J, { kits: o.kits, label: o.label, flag: o.flag });
  const t0 = new fl.Save(b).text(O.SEC), t1 = new fl.Save(out).text(O.SEC);
  const [a, z] = O._layout(t0).jason.get(EMPTY_J);
  const rec = O.record_text(EMPTY_J, o.kits.map(([g, s]) => [parseInt(g, 16), parseInt(s, 16)]), parseInt(o.label, 16), o.flag);
  assert.equal(t1, t0.slice(0, a) + rec + t0.slice(z));                              // byte for byte, one record
  assert.equal(new fl.Save(b).text(M.SEC_STAT), new fl.Save(out).text(M.SEC_STAT));
});

test('apply: clear, duplicate and a named naked outfit', () => {
  const b = fixture(), own = slot_of(b, 'lucia', 0xe251a9c6);
  const dup = { kits: own.kits.map((k) => [k.id, k.state]), label: own.label, flag: own.flag };
  const [out] = set_(b, 'lucia', SPARE, dup);
  assert.deepEqual(slot_of(out, 'lucia', SPARE).kits.map((k) => k.id), own.kits.map((k) => k.id));
  const [out2] = set_(out, 'lucia', 0xe251a9c6, null);
  assert.ok(slot_of(out2, 'lucia', 0xe251a9c6).empty);
  const [naked] = set_(b, 'jason', EMPTY_J, { kits: [], label: 'cbe62f7c' });
  const s = slot_of(naked, 'jason', EMPTY_J);
  assert.deepEqual([s.empty, s.label], [false, 'cbe62f7c']);
  same(set_(b, 'jason', EMPTY_J, null), b);                                          // clearing an empty slot: nothing
});

test('apply: the evidence rules', () => {
  const b = fixture();
  const lucia_top = [...items.ITEMS.values()].find((e) => e.l === 4 && e.c === 'L').id;
  const cases = {
    not_compatible: { kits: [[lucia_top, '44e21c90']], label: 'cbe62f7c' },
    unverified_garment: { kits: [['0badf00d', '44e21c90']], label: 'cbe62f7c' },
    bad_state: { kits: [['5de8bb60', '12345678']], label: 'cbe62f7c' },
    unknown_state: { kits: [['5de8bb60', 'cf0f312f']], label: 'cbe62f7c' },        // a known word, not on it
    bad_label: { kits: [['5de8bb60', '44e21c90']], label: '12345678' },
    unknown_label: { kits: [['5de8bb60', '44e21c90']], label: hx(LABEL_TITLE) },
    unverified_flag: { kits: [['5de8bb60', '44e21c90']], label: 'cbe62f7c', flag: 1 },
    hides_outfit: { kits: [[hx(GLOVES_J), '44e21c90']], label: 'cbe62f7c' },
    slot_clash: { kits: [[TEES_J[0], 'cf0f312f'], [TEES_J[1], '7374b376']], label: 'cbe62f7c' },
    unnamed_outfit: { kits: [['5de8bb60', '44e21c90']], label: '0' },
    too_many_kits: { kits: Array.from({ length: 61 }, (_, i) => [hx(0x1000 + i), '44e21c90']), label: 'cbe62f7c' },
    bad_hash: { kits: [['xyz', '44e21c90']], label: 'cbe62f7c' },
    bad_request: { kits: [['5de8bb60', '44e21c90'], ['5de8bb60', '44e21c90']], label: 'cbe62f7c' },
  };
  for (const [want, target] of Object.entries(cases)) assert.equal(code(() => set_(b, 'jason', EMPTY_J, target)), want, want);
  // the acknowledgement lets a known state or a game title through, never a value the game hasn't written
  for (const want of X.ACK_CODES) {
    const [, log] = set_(b, 'jason', EMPTY_J, cases[want], true);
    assert.ok(log[log.length - 1].unverified.includes(want), want);
  }
  for (const want of ['not_compatible', 'unverified_garment', 'bad_state', 'bad_label', 'unverified_flag', 'hides_outfit', 'slot_clash']) {
    assert.equal(code(() => set_(b, 'jason', EMPTY_J, cases[want], true)), want, `ack never ${want}`);
  }
  for (const g of ['39fc8baa', 'e54125f5']) {                                       // Lucia's two pieces that hid an outfit on a PS5
    assert.equal(code(() => set_(b, 'lucia', SPARE, { kits: [['51a1206f', '44e21c90'], [g, '44e21c90']], label: 'cbe62f7c' }, true)), 'hides_outfit', g);
  }
  assert.equal(code(() => set_(b, 'jason', WORN, null)), 'not_offered');            // never a game slot
  assert.equal(code(() => set_(b, 'jason', EMPTY_J, { kits: [], label: 'cbe62f7c', flag: 1 })), 'bad_request');
  for (const flag of [-1, 1000, 1.5, true, '1']) assert.equal(code(() => set_(b, 'jason', EMPTY_J, { kits: [], label: 'cbe62f7c', flag })), 'bad_request', String(flag));
  // an exact copy of a bundled record with the flag is evidence for the flag
  const o = D.OUTFITS.find((x) => x.who === 'jason' && x.flag === 1);
  const [out] = set_(b, 'jason', EMPTY_J, { kits: o.kits, label: o.label, flag: 1 });
  assert.equal(slot_of(out, 'jason', EMPTY_J).flag, 1);
});

test('apply: pairs seen on a PS5 need no acknowledgement', () => {
  const b = fixture();
  for (const [g, st] of [...X.PS5_SEEN.jason].sort((x, y) => x[0] - y[0] || x[1] - y[1])) {
    const kits = [[hx(g), hx(st)]];
    const [out, log] = set_(b, 'jason', EMPTY_J, { kits, label: 'cbe62f7c' });
    assert.deepEqual(slot_of(out, 'jason', EMPTY_J).kits.map((k) => [k.id, k.state]), kits);
    assert.deepEqual(log[log.length - 1].unverified, []);
  }
  const tees = [...X.PS5_SEEN.jason].sort((x, y) => x[0] - y[0]).filter(([g]) => TEES_J.includes(hx(g))).map(([g, st]) => [hx(g), hx(st)]);
  assert.equal(code(() => set_(b, 'jason', EMPTY_J, { kits: tees, label: 'cbe62f7c' })), 'slot_clash');
  assert.equal(code(() => set_(b, 'jason', EMPTY_J, { kits: [['be0ca13f', 'cf0f312f']], label: 'cbe62f7c' })), 'unowned_garment');
  assert.equal(code(() => set_(b, 'jason', EMPTY_J, { kits: [['6fa0a94b', 'cf0f312f']], label: 'cbe62f7c' })), 'unowned_garment');
  assert.equal(code(() => set_(b, 'jason', EMPTY_J, { kits: [['6fa0a94b', 'cf0f312f']], label: 'cbe62f7c', allowUnwritten: true })), 'unknown_state');
  assert.equal(code(() => set_(b, 'lucia', EMPTY_J, { kits: [['6fa0a94b', '44e21c90']], label: 'cbe62f7c' })), 'unverified_garment');
  assert.equal(code(() => set_(b, 'lucia', EMPTY_J, { kits: [['f8511dd0', '7374b376']], label: 'cbe62f7c' })), 'not_compatible');
});

test('read: the states for the page', () => {
  const c = chars(fixture()).jason;
  assert.deepEqual(c.states[0], { hash: '44e21c90', name: 'base' });
  assert.ok(c.states.some((s) => s.hash === 'cf0f312f' && s.name === 'tucked_short_tshirt'));
  for (const s of c.states) if (s.name) assert.equal(hx(fl.joaat(s.name)), s.hash);
  assert.deepEqual(c.shown.f8511dd0, ['7374b376']);
  for (const k of [...c.current.kits, ...c.slots.flatMap((s) => s.kits)]) assert.ok(c.shown[k.id].includes(k.state));
});

test('apply: game-written flag values are kept', () => {
  const b = T.save({ app: T.appearance(new Map([[0x9c0b9d3b, [[[parseInt(T.OWN[0], 16), BASE]], T.OUTFIT, 2]]])), lucia_owned: T.OWN });
  const s = slot_of(b, 'lucia', 0x9c0b9d3b);
  assert.deepEqual([s.flag, chars(b).lucia.problem], [2, null]);
  const more = { kits: [...s.kits.map((k) => [k.id, k.state]), ['51a1206f', '44e21c90']], label: s.label, flag: 2 };
  const [out, log] = X.apply(b, { lucia: { slots: { '9c0b9d3b': more } } });
  assert.deepEqual([slot_of(out, 'lucia', 0x9c0b9d3b).flag, log[log.length - 1].unverified], [2, []]);
  assert.equal(code(() => X.apply(b, { lucia: { slots: { [hx(SPARE)]: { ...more, flag: 3 } } } })), 'unverified_flag');
});

test('export and import between saves', () => {
  const b = fixture(), o = bundled('jason', 'Diver');
  const [src] = set_(b, 'jason', EMPTY_J, { kits: o.kits, label: o.label });
  let ex = X.export(src, 'jason', hx(EMPTY_J));
  assert.deepEqual([ex.format, ex.labelName, ex.kits.length], ['save-garage-outfit', 'Diver', o.kits.length]);
  ex = JSON.parse(JSON.stringify(ex));                                              // through a file
  const [who, slot, target] = X.from_export(ex);
  const [out] = X.apply(T.save(), { [who]: { slots: { [slot]: target } } });         // another save
  assert.deepEqual(X.export(out, 'jason', slot), X.export(src, 'jason', slot));
  for (const bad of [{}, { ...ex, format: 'x' }, { ...ex, version: 2 }, { ...ex, character: 'bob' }, { ...ex, kits: [['zz', '1']] }]) {
    assert.equal(code(() => X.from_export(bad)), 'bad_export');
  }
});

test('apply: set then restore is byte exact', () => {
  const b = fixture(), own = slot_of(b, 'lucia', 0xe251a9c6);
  const orig = { kits: own.kits.map((k) => [k.id, k.state]), label: own.label, flag: own.flag };
  const [edited] = set_(b, 'lucia', 0xe251a9c6, { kits: orig.kits.slice(0, 1), label: orig.label });
  const [back, log] = set_(edited, 'lucia', 0xe251a9c6, orig);
  assert.equal(log[log.length - 1].to, orig.kits.length);
  for (const sec of [O.SEC, M.SEC_INV, M.SEC_STAT]) assert.equal(new fl.Save(b).text(sec), new fl.Save(back).text(sec));
  assert.ok(new fl.Save(back).build().equals(back));                                 // rebuilding is stable
});

test('apply: the slot being worn is refused', () => {
  const b0 = fixture(), s = new fl.Save(b0), t = s.text(O.SEC);
  s.set_text(O.SEC, t.replace(`"$0x6a7e136d":{"$data":"0x${hx(WORN)}"}`, `"$0x6a7e136d":{"$data":"0x${hx(EMPTY_J)}"}`));   // the first: Jason's
  const b = s.build();
  assert.equal(code(() => set_(b, 'jason', EMPTY_J, null)), 'slot_worn');
  same(set_(b, 'jason', SPARE, null), b);                                           // another slot: fine
});

test('the pipeline: with Saved outfits in one edit', async () => {
  const b = fixture(), o = bundled('jason', 'Diver'), slot = o.slot, mine = { kits: [], label: 'cbe62f7c' };
  // the editor's slot is in use when the Saved outfits copy runs: the copy goes elsewhere, the editor's record stays
  let [out] = await A.apply(b, { outfitEditor: { jason: { slots: { [slot]: mine } } }, outfits: { jason: [o.id] } });
  let s = slot_of(out, 'jason', parseInt(slot, 16));
  assert.deepEqual([s.kits, s.label], [[], 'cbe62f7c']);
  // a slot the editor empties is free for a copy (a copy goes into the first free outfit slot in the save's order)
  const [first, second] = O.OUTFIT_ORDER;
  const other = D.OUTFITS.find((x) => x.who === 'jason' && !x.story && x.id !== o.id);
  const [one] = await A.apply(b, { outfits: { jason: [o.id] } });
  assert.ok(!slot_of(one, 'jason', first).empty);
  [out] = await A.apply(one, { outfitEditor: { jason: { slots: { [hx(first)]: null } } }, outfits: { jason: [o.id, other.id] } });
  assert.ok(!slot_of(out, 'jason', first).empty);
  assert.ok(!slot_of(out, 'jason', second).empty);
  // the same slot set by the editor and cleared by Saved outfits: two answers, refused
  const both = { outfitEditor: { jason: { slots: { [slot]: mine } } }, outfits: { jason: { add: [], clear: [slot] } } };
  assert.equal(await acode(() => A.apply(b, both)), 'outfit_slot_twice');
  both.outfits = { jason: { add: [o.id], clear: [slot], place: { [o.id]: slot } } };
  assert.equal(await acode(() => A.apply(b, both)), 'outfit_slot_twice');
  [out] = await A.apply(b, { outfitEditor: { jason: { slots: { [hx(EMPTY_J)]: { kits: [], label: 'cbe62f7c' } } } } });
  assert.ok(!slot_of(out, 'jason', EMPTY_J).empty);
});

test('apply: bad requests', () => {
  const b = fixture();
  for (const edit of [[], { bob: {} }, { jason: { slots: [] } }, { jason: { slots: {}, acknowledgeUnverified: 'yes' } }, { jason: { other: 1 } },
    { jason: { slots: { [hx(EMPTY_J)]: { kits: [], label: 'cbe62f7c', x: 1 } } } }]) {
    assert.equal(code(() => X.apply(b, edit)), 'bad_request', JSON.stringify(edit));
  }
});

// ---------------------------------------------------------------- AllowUnwritten: a per-outfit override
const UNKNOWN = '0badf00d';                                       // no catalogue item, never written for either
const unwr = (kits, allow = true, { slot = null, who = 'lucia', ack = false } = {}) => {
  const t = { kits, label: 'cbe62f7c' };
  if (allow !== null) t.allowUnwritten = allow;
  return { [who]: { slots: { [hx(slot || (who === 'lucia' ? SPARE : EMPTY_J))]: t }, acknowledgeUnverified: ack } };
};

test('allowUnwritten: off by default, writes the piece per outfit, never a proven one', () => {
  const b = fixture();
  for (const allow of [null, false]) assert.equal(code(() => X.apply(b, unwr([[UNKNOWN, '44e21c90']], allow))), 'unverified_garment');
  const e = unwr([['51a1206f', '44e21c90'], [UNKNOWN, '44e21c90']]);
  assert.deepEqual(X.check(b, e), { lucia: { [hx(SPARE)]: ['unwritten_garment'] } });
  const [out, log] = X.apply(b, e);                                                 // no acknowledgeUnverified needed
  assert.deepEqual(log[log.length - 1].unverified, ['unwritten_garment']);
  assert.deepEqual(slot_of(out, 'lucia', SPARE).kits.map((k) => k.id), ['51a1206f', UNKNOWN]);
  same(X.apply(out, e), out);
  const per = unwr([[UNKNOWN, '44e21c90']]);
  per.lucia.slots[hx(EMPTY_J)] = { kits: [['0badf00e', '44e21c90']], label: 'cbe62f7c' };
  assert.equal(code(() => X.apply(b, per)), 'unverified_garment');                 // per outfit
  assert.equal(code(() => X.apply(b, unwr([[UNKNOWN, '12345678']]))), 'bad_state');
  assert.equal(code(() => X.apply(b, unwr([[UNKNOWN, '44e21c90']], 'yes'))), 'bad_request');
  const dropped = [...garmentdrops.DROPPED].sort((x, y) => x - y)[0];
  assert.ok(!items.ITEMS.has(dropped));
  const cases = { garment_dropped: [hx(dropped), 'lucia'], hides_outfit: ['e54125f5', 'jason'], not_compatible: ['f8511dd0', 'lucia'] };
  for (const [want, [g, who]] of Object.entries(cases)) assert.equal(code(() => X.apply(b, unwr([[g, '44e21c90']], true, { who, ack: true }))), want, want);
  for (const g of ['39fc8baa', 'e54125f5']) assert.equal(code(() => X.apply(b, unwr([[g, '44e21c90']], true, { ack: true }))), 'hides_outfit');
  assert.equal(garmentdrops.DROPPED.size, 934);
  for (const g of ['eaba8bc0', '82677fe6', '010dc4ee']) assert.ok(garmentdrops.DROPPED.has(parseInt(g, 16)));
});

test('allowUnwritten: through the pipeline', async () => {
  const [out] = await A.apply(fixture(), { outfitEditor: unwr([[UNKNOWN, '44e21c90']]) });
  assert.ok(slot_of(out, 'lucia', SPARE).kits.some((k) => k.id === UNKNOWN));
});

// ---------------------------------------------------------------- unowned pieces
const P7 = { GAITER: '796bab68', SLEEVES: '11a1bdcf', TIGHTS: '5d61ba5b', GLOVES: 'e91b96f1', BELT: 'ccffceef', CROP: 'eb28698f', SKIRT: '94a5a47a' };
const own7 = (kits, allow = null) => {
  const t = { kits: kits.map((g) => [g, '44e21c90']), label: 'cbe62f7c' };
  if (allow !== null) t.allowUnwritten = allow;
  return { lucia: { slots: { [hx(SPARE)]: t }, acknowledgeUnverified: true } };
};

test('unowned: her seven pieces, refused until the costume pieces go, the catalogue ones added first', () => {
  const b = fixture();
  for (const g of [P7.GAITER, P7.GLOVES, P7.BELT]) assert.ok(!items.ITEMS.has(parseInt(g, 16)));
  let err = null;
  try { X.apply(b, own7(Object.values(P7))); } catch (e) { err = e; }
  assert.equal(err?.code, 'unowned_garment');
  assert.ok([P7.GAITER, P7.SLEEVES, P7.GLOVES, P7.BELT].includes(err.detail));
  const mine = [P7.TIGHTS, P7.CROP, P7.SKIRT];
  const [out, log] = X.apply(b, own7(mine));
  const s = slot_of(out, 'lucia', SPARE);
  assert.deepEqual(s.kits.map((k) => k.id), mine);
  assert.ok(s.kits.every((k) => k.owned));
  assert.deepEqual(log.map((x) => x.what), ['items', 'outfits']);
});

test('unowned: allowed per outfit; a whole game outfit keeps its costume pieces', () => {
  const b = fixture();
  const kits = [P7.GAITER, P7.TIGHTS, P7.GLOVES, P7.BELT, P7.CROP, P7.SKIRT];
  const e = own7(kits, true);
  assert.ok(X.check(b, e).lucia[hx(SPARE)].includes('unwritten_garment'));
  assert.deepEqual(slot_of(X.apply(b, e)[0], 'lucia', SPARE).kits.map((k) => k.id), kits);
  const o = bundled('lucia', 'Police'), target = { kits: o.kits, label: o.label };
  let [out] = X.apply(b, { lucia: { slots: { [hx(SPARE)]: target } } });
  assert.deepEqual(slot_of(out, 'lucia', SPARE).kits.map((k) => k.id), o.kits.map(([g]) => g));
  [out] = X.apply(b, { lucia: { slots: { [hx(SPARE)]: { ...target, kits: [...o.kits, [P7.SKIRT, '44e21c90']] } } } });
  assert.ok(out);
  assert.equal(code(() => X.apply(b, { lucia: { slots: { [hx(SPARE)]: { ...target, kits: o.kits.slice(1) } } } })), 'unowned_garment');
});

// ---------------------------------------------------------------- model colours and untested pieces
test('model colours: another colour takes the model\'s state; the page knows what is untested', () => {
  const b = fixture();
  assert.ok(X._family(0xdc09f658).includes(0x02c049ac));
  const ed = (st) => ({ lucia: { slots: { [hx(SPARE)]: { kits: [['02c049ac', st]], label: 'cbe62f7c' } } } });
  assert.deepEqual(X.check(b, ed('1e2f0834')), { lucia: { [hx(SPARE)]: [] } });
  assert.deepEqual(X.check(b, ed('44e21c90')), { lucia: { [hx(SPARE)]: ['unknown_state'] } });
  assert.deepEqual(X.check_pieces(b, ed('44e21c90')), { lucia: { [hx(SPARE)]: { '02c049ac': ['unknown_state'] } } });
  const c = chars(b).lucia;
  assert.ok(c.untested.length && Array.isArray(c.owned) && c.wholeOutfits.length);
  assert.ok(!c.untested.includes('02c049ac'));
  assert.equal(c.modelStates['02c049ac'], '1e2f0834');
  for (const h of c.untested.slice(0, 40)) {
    const e = { lucia: { slots: { [hx(SPARE)]: { kits: [[h, '44e21c90']], label: 'cbe62f7c' } } } };
    assert.ok(X.check(b, e).lucia[hx(SPARE)].includes('unknown_state'), h);
  }
});

const untEdit = (kits, untested = null, ack = false) => {
  const c = { slots: { [hx(SPARE)]: { kits, label: 'cbe62f7c' } }, acknowledgeUnverified: ack };
  if (untested !== null) c.allowUntested = untested;
  return { lucia: c };
};

test('untested: the game\'s own outfit data is evidence, and every untested piece has a guess', () => {
  const b = fixture(), c = chars(b).lucia, W = data('wearstates').GAME.lucia;
  let n = 0;
  for (const [k, [kind, sts]] of Object.entries(W).sort(([a], [z]) => a - z)) {
    const h = Number(k), x = hx(h);
    if (kind === 'mixed' || x in c.shown || X._family(h).some((y) => hx(y) in c.shown)) continue;
    assert.ok(!c.untested.includes(x), x);
    assert.equal(c.modelStates[x], hx(sts[0]), x);
    if (n++ < 60) assert.deepEqual(X.check(b, untEdit([[x, hx(sts[0])]])).lucia[hx(SPARE)], [], x);
  }
  assert.equal(W[String(0x0ded0891)][0], 'item');                                   // a zipped hoodie the game itself wears
  assert.deepEqual(Object.keys(c.guessStates).sort(), c.untested);
  const known = new Set([...c.states.map((s) => s.hash), ...Object.values(W).flatMap(([, v]) => v.map(hx))]);
  assert.ok(Object.values(c.guessStates).every((v) => known.has(v)));
});

test('untested: allowUntested writes the guess or BASE, nothing else', () => {
  const b = fixture(), c = chars(b).lucia;
  const h = c.untested[0], guess = c.untested.find((x) => c.guessStates[x] !== '44e21c90');
  assert.equal(code(() => X.apply(b, untEdit([[h, '44e21c90']]))), 'unknown_state');
  assert.equal(code(() => X.apply(b, untEdit([[h, '44e21c90']], false))), 'unknown_state');
  for (const [g, st] of [[h, '44e21c90'], [guess, c.guessStates[guess]], [guess, '44e21c90']]) {
    const e = untEdit([[g, st]], true);
    assert.deepEqual(X.check(b, e).lucia[hx(SPARE)], ['untested_state']);
    assert.deepEqual(X.check_pieces(b, e).lucia[hx(SPARE)], { [g]: ['untested_state'] });
    const [out, log] = X.apply(b, e);
    assert.deepEqual(slot_of(out, 'lucia', SPARE).kits.map((k) => [k.id, k.state]), [[g, st]]);
    assert.deepEqual(log[log.length - 1].unverified, ['untested_state']);
  }
  const hb = c.untested.find((x) => c.guessStates[x] === '44e21c90');
  const e = untEdit([[hb, '9c783318']], true);                                      // 'open': a known word, not its guess
  assert.deepEqual(X.check(b, e).lucia[hx(SPARE)], ['unknown_state']);
  assert.equal(code(() => X.apply(b, e)), 'unknown_state');
  for (const g of E.HIDES.lucia.keys()) assert.equal(code(() => X.apply(b, untEdit([[hx(g), '44e21c90']], true))), 'hides_outfit');
  const j = { jason: { slots: { [hx(EMPTY_J)]: { kits: [[hx(GLOVES_J), '44e21c90']], label: 'cbe62f7c' } }, allowUntested: true } };
  assert.equal(code(() => X.apply(b, j)), 'hides_outfit');
  assert.equal(code(() => X.apply(b, untEdit([], 'yes'))), 'bad_request');
});

// ---------------------------------------------------------------- "Remove all clothing"
const bareEdit = (who, slot) => ({ [who]: { slots: { [hx(slot)]: { kits: X.BARE[who].kits, label: X.BARE[who].label, flag: 0 } } } });

test('bare: the preset is the game\'s flag-0 Nudist look, read gives it, and it writes cleanly', async () => {
  assert.deepEqual(X.BARE.jason, { kits: [['5de8bb60', '44e21c90']], label: 'e4cdbfa1' });
  assert.deepEqual(X.BARE.lucia, { kits: [['c0c41438', '44e21c90'], ['cea5ad51', '44e21c90']], label: 'e4cdbfa1' });
  for (const who of X.WHO) {
    const o = D.OUTFITS.find((x) => x.who === who && x.name === 'Nudist' && !x.flag);
    assert.deepEqual(X.BARE[who], { kits: o.kits, label: o.label });
  }
  const b = fixture(), c = chars(b);
  assert.deepEqual([c.lucia.barePreset, c.jason.barePreset], [X.BARE.lucia, X.BARE.jason]);
  for (const who of X.WHO) {
    const [out, log] = X.apply(b, bareEdit(who, EMPTY_J));
    const s = slot_of(out, who, EMPTY_J);
    assert.deepEqual(s.kits.map((k) => [k.id, k.state]), X.BARE[who].kits);
    assert.deepEqual([s.empty, s.label, s.labelName], [false, X.BARE[who].label, 'Nudist']);
    assert.deepEqual(log[log.length - 1].unverified, []);
    assert.deepEqual(X.check(b, bareEdit(who, EMPTY_J))[who][hx(EMPTY_J)], []);
    same(X.apply(out, bareEdit(who, EMPTY_J)), out);
  }
  const [bare] = X.apply(b, bareEdit('lucia', EMPTY_J));
  const [dressed] = X.apply(bare, { lucia: { slots: { [hx(EMPTY_J)]: { kits: T.OWN.map((g) => [g, '44e21c90']), label: 'cbe62f7c', flag: 0 } } } });
  assert.deepEqual(slot_of(dressed, 'lucia', EMPTY_J).kits.map((k) => k.id), T.OWN);
  const [viaPipe, log] = await A.apply(b, { outfitEditor: bareEdit('jason', EMPTY_J) });
  assert.deepEqual(slot_of(viaPipe, 'jason', EMPTY_J).kits.map((k) => k.id), ['5de8bb60']);
  assert.ok(log.some((x) => x.what === 'outfits'));
});

test('bare: read lists every bare garment, none of an ordinary outfit\'s', () => {
  assert.deepEqual(X.BARE_PIECES, ['5de8bb60', 'c0c41438', 'cea5ad51', 'de83cfed']);
  assert.deepEqual(X.read(fixture()).barePieces, X.BARE_PIECES);
  for (const who of X.WHO) for (const [g] of X.BARE[who].kits) assert.ok(X.BARE_PIECES.includes(g));
  assert.ok(!T.OWN.some((g) => X.BARE_PIECES.includes(g)));
});
