// Ports of NotHGM/save-garage tests/test_remove_items.py and tests/test_items_no_base_kit.py (the synthetic parts; the
// game-written saves of the save-garage owner aren't here). savedit.apply is SaVIt's apply.mjs apply (async).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import * as items from '../../lib/sg/items.mjs';
import * as M from '../../lib/sg/money.mjs';
import { apply as savedit } from '../../lib/sg/apply.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as synth from './synth.mjs';
import * as T from './wardrobesynth.mjs';
import { reward_save, everything } from './gunsave.mjs';

const CAT = data('itemcatalog');
const kindIds = (kind, code, n) => CAT.ITEMS.filter((e) => e.k === kind && e.c.includes(code)).slice(0, n).map((e) => e.id);
const code = (fn) => { try { fn(); } catch (e) { if (e instanceof fl.FeatureError) return e.code; throw e; } return null; };

// ---------------------------------------------------------------- removing shop cosmetics (test_remove_items.py)
const base = T.save({ lucia_owned: T.OWN });               // Lucia owns some garments: her wardrobe keeps rows after
const hair = kindIds('hair', 'L', 3), makeup = kindIds('makeup', 'L', 1), added = [...hair, ...makeup];
const [withCos] = await savedit(base, { items: { add: added.map((i) => ({ owner: 'lucia', item: i })) } });

test('remove: removable_status lists only shop cosmetics', () => {
  const st = items.removable_status(withCos);
  assert.equal(st.lucia.count, added.length);
  assert.deepEqual(new Set(st.lucia.items), new Set(added));
  assert.deepEqual(st.lucia.byKind, { hair: 3, makeup: 1 });
  for (const i of st.lucia.items) assert.ok(items.REMOVABLE_KINDS.has(items.ITEMS.get(parseInt(i, 16)).k));
});

test('remove: add then remove restores the inventory byte for byte', async () => {
  const [out, log] = await savedit(withCos, { removeItems: items.remove_choice(withCos) });
  assert.ok(log.some((l) => l.what === 'items' && l.removed));
  assert.equal(synth.sections(out)[M.SEC_INV], synth.sections(base)[M.SEC_INV]);
  assert.equal(items.removable_status(out).lucia.count, 0);
  guns._view(guns._inventories(new fl.Save(out).text(items.SEC))[1][0], 'lucia');   // layout still valid
});

test('remove: removing nothing changes nothing', async () => {
  const [out, log] = await savedit(base, { removeItems: items.remove_choice(base) });
  assert.equal(out, base);
  assert.deepEqual(log, []);
});

test('remove: a second removal is a no-op', async () => {
  const [out] = await savedit(withCos, { removeItems: items.remove_choice(withCos) });
  const [again, log] = await savedit(out, { removeItems: items.remove_choice(out) });
  assert.equal(again, out);
  assert.deepEqual(log, []);
});

test('remove: a removal that would orphan the container is refused', async () => {
  // Jason owns no garments: his added hair are the only rows under his wardrobe container
  const jhair = kindIds('hair', 'J', 2);
  const [bj] = await savedit(base, { items: { add: jhair.map((i) => ({ owner: 'jason', item: i })) } });
  assert.equal(code(() => items.remove(bj, { remove: jhair.map((i) => ({ owner: 'jason', item: i })) })), 'items_layout');
});

test('remove: only shop cosmetics can be removed', () => {
  const garment = items.clothing_ids('lucia')[0];
  assert.equal(code(() => items.remove(withCos, { remove: [{ owner: 'lucia', item: garment }] })), 'not_offered');
  assert.equal(code(() => items.remove(withCos, { remove: [{ owner: 'nobody', item: hair[0] }] })), 'bad_request');
  assert.equal(code(() => items.remove(withCos, { wrong: [] })), 'bad_request');
});

// ---------------------------------------------------------------- no standard kit (test_items_no_base_kit.py)
const MICRO = '241c85a2', MICRO_PART = '1878be48', KOZLOV = '62315124', KOZLOV_PART = '0e4e3ca1';
const OTHER_GUN = Object.keys(CAT.GUNS).sort().find((w) => CAT.GUNS[w].kit && !CAT.GUNS[w].u && w !== MICRO && w !== KOZLOV
  && CAT.ITEMS.find((e) => e.id === w).c.includes('J'));

function partsUnder(b, who, gun) {
  const [, invs] = guns._inventories(new fl.Save(b).text(M.SEC_INV));
  const st = new items._State(invs[guns.NTH[who]], who);
  const out = new Set();
  for (const r of st.view.rows) {
    if (r.list === 3 && r.item === parseInt(gun, 16)) {
      for (const k of st.kids.get(r.guid) || []) for (const c of st.kids.get(k.guid) || []) out.add(c.item);
    }
  }
  return out;
}

const rb = reward_save();

test('no kit: a part alone is left out with a note', () => {
  const [out, log] = items.apply(rb, { add: [{ owner: 'lucia', item: MICRO_PART, gun: MICRO }] });
  assert.equal(out, rb);                                     // nothing the game can't hold is written
  assert.equal(log.length, 1);
  assert.equal(log[0].step, 'no_base_kit');
  assert.equal(log[0].leftOut, 1);
  assert.deepEqual(log[0].parts, [{ item: MICRO_PART, gun: MICRO }]);
  assert.ok(log[0].label.includes('Gun parts left out (Lucia), no standard kit to fit them on: '));
});

test('no kit: the rest of the edit is written', async () => {
  const choice = { add: [{ owner: 'lucia', item: MICRO_PART, gun: MICRO }, { owner: 'jason', item: OTHER_GUN }] };
  const [out, log] = await savedit(rb, { items: choice });
  const [want] = await savedit(rb, { items: { add: [{ owner: 'jason', item: OTHER_GUN }] } });
  assert.notEqual(out, rb);
  assert.ok(out.equals(want));                               // exactly the other gun, the part left out
  assert.ok(log.some((x) => x.step === 'no_base_kit'));
  assert.deepEqual(guns.held_weapons(out).lucia, guns.held_weapons(rb).lucia);
  assert.ok(!partsUnder(out, 'lucia', MICRO).has(parseInt(MICRO_PART, 16)));
});

test('no kit: with the standard kit picked the part fits', () => {
  const kit = CAT.GUNS[MICRO].kit;
  const [out, log] = items.apply(rb, { add: [{ owner: 'lucia', item: MICRO_PART, gun: MICRO }, { owner: 'lucia', item: kit, gun: MICRO }] });
  assert.ok(!log.some((x) => x.step === 'no_base_kit'));
  assert.ok(partsUnder(out, 'lucia', MICRO).has(parseInt(MICRO_PART, 16)));
  guns.check_kept(guns.held_weapons(rb), guns.held_weapons(out), false);
});

test('no kit: classify still names it', () => {
  assert.deepEqual(items.classify(rb, { add: [{ owner: 'lucia', item: MICRO_PART, gun: MICRO }] })[1], ['no_base_kit']);
});

test('no kit: a More guns pick with its parts', async () => {
  const c = guns.read(rb).characters.find((x) => x.key === 'jason');
  assert.ok(c.experimental.map((g) => g.id).includes(KOZLOV));
  const [out, log] = await savedit(rb, { guns: { experimental: { jason: [KOZLOV] } }, items: { add: [{ owner: 'jason', item: KOZLOV_PART, gun: KOZLOV }] } });
  assert.deepEqual(log.filter((x) => x.step === 'no_base_kit'), []);
  assert.ok(partsUnder(out, 'jason', KOZLOV).has(parseInt(KOZLOV_PART, 16)));
});

test('no kit: everything and every part saves', async () => {
  const add = [{ owner: 'lucia', item: MICRO_PART, gun: MICRO }, { owner: 'jason', item: KOZLOV_PART, gun: KOZLOV }];
  const before = guns.held_weapons(rb);
  const [out, log] = await savedit(rb, { guns: everything(rb), items: { add } });
  guns.check_kept(before, guns.held_weapons(out));          // strict: nothing held is changed
  assert.equal(log.filter((x) => x.step === 'no_base_kit').reduce((s, x) => s + x.leftOut, 0), 1);
  assert.ok(partsUnder(out, 'jason', KOZLOV).has(parseInt(KOZLOV_PART, 16)));
});

// ---------------------------------------------------------------- the rest of the module's surface
test('items read: per character, JSON-safe', () => {
  const r = items.read(withCos);
  assert.equal(r.feature, 'items');
  const l = r.characters.find((c) => c.key === 'lucia');
  assert.equal(l.problem, null);
  for (const i of added) assert.ok(l.have.includes(i));
  assert.doesNotThrow(() => JSON.stringify(r));
  assert.ok(r.guidDigits > 0);
});

test('items: applying the same add again changes nothing', async () => {
  const [again, log] = items.apply(withCos, { add: added.map((i) => ({ owner: 'lucia', item: i })) });
  assert.equal(again, withCos);
  assert.ok(log.length === 0 || log.every((x) => !x.rows));
});

test('items: refusals', () => {
  assert.equal(code(() => items.apply(base, { add: [{ owner: 'lucia', item: 'zz' }] })), 'bad_request');
  assert.equal(code(() => items.apply(base, { add: [{ owner: 'lucia', item: 'ffffffff' }] })), 'not_offered');
  assert.equal(code(() => items.apply(base, { add: null })), 'bad_request');
  assert.equal(code(() => items.apply(base, { more: [] })), 'bad_request');
});

test('clothing status counts what each character owns', () => {
  const st = items.clothing_status(base);
  assert.equal(st.lucia.owned, T.OWN.filter((g) => items.clothing_ids('lucia').includes(g)).length);
  assert.equal(st.lucia.total, items.clothing_ids('lucia').length);
});
