// 1.53.1 LAYERS (outfiteditor's LAYERS): the bottoms the game wears together. Port of save-garage
// tests/test_outfit_layers.py: LAYERS against the game's own outfits, each allowed pair through the Outfit editor's check
// and apply (and what apply wrote passes the same check again), two pieces at one slot still refused, the page's pairs.
// Every test needs lib/sg/outfiteditor.mjs (todo until it exists). Its Page class (ui/app.js and the translations) is not
// ported: Savit's page is not save-garage's.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';
import { load, code } from './wardrobesynth.mjs';

const { mods: { equip, outfiteditor: X }, todo } = await load('equip', 'outfiteditor', 'items');
const D = data('outfitdata');
const SPARE = 0x6d89bedc;                                         // one of Lucia's outfit slots (empty in the fixture)
const FISHNETS = '5d61ba5b';                                      // Fishnet Tights, undergarments_lower (Cooties)
const SKIRT = '3421f55b';                                         // Cargo Mini Skirt, lower_layer_02 (a story look)
const ROMPER = '3c1b1f99';                                        // the Cooties romper, lower_layer_02
const SHORTS = 'f5f852dd';                                        // cargo shorts, lower_layer_02
const THONG = '5dda37fc';                                         // a thong, undergarments_lower
const SOCKS = '12510f45';                                         // Lucia's sports socks, footwear_01
const PAIRS = { 'skirt over fishnets': [SKIRT, FISHNETS], 'romper over fishnets (Cooties)': [ROMPER, FISHNETS],
  'cargo shorts over a thong': [SHORTS, THONG], 'skirt with sports socks': [SKIRT, SOCKS] };
const hx = fl.hexid;

// test_outfit_editor's helpers
const chars = (b) => Object.fromEntries(X.read(b).characters.map((c) => [c.key, c]));
const slot_of = (b, who, slot) => chars(b)[who].slots.find((s) => s.slot === (typeof slot === 'number' ? hx(slot) : slot));

// The state a game outfit wears the garment in (the evidence the check reads).
function state(h) {
  for (const o of D.OUTFITS) for (const [g, st] of o.kits) if (g === h) return st;
  const w = data('wearstates').GAME.lucia[String(parseInt(h, 16))];   // the game's outfit definitions, else BASE
  return hx(w ? w[1][0] : 0x44e21c90);
}
const slot = (h) => equip._slot_of_kit(parseInt(h, 16));
const pairKey = (p) => [...p].map(Number).sort((a, z) => a - z).join(',');

test("each pair is one the game wears", { todo }, () => {
  const worn = new Set();
  const layered = [X.SLOT_LOWER, X.SLOT_UNDER_LOWER, X.SLOT_SOCKS];
  for (const o of D.OUTFITS) {
    const sl = o.kits.map(([g]) => slot(g)).filter((x) => layered.includes(x));
    assert.equal(sl.length, new Set(sl).size, o.id);
    for (const a of sl) for (const z of sl) if (a !== z) worn.add(pairKey([a, z]));
  }
  const layers = [...X.LAYERS].map(pairKey);
  for (const p of layers) assert.ok(worn.has(p), p);
  assert.deepEqual(new Set(layers), new Set([pairKey([X.SLOT_LOWER, X.SLOT_UNDER_LOWER]), pairKey([X.SLOT_LOWER, X.SLOT_SOCKS])]));
});

test('the test pieces sit where the docstring says', { todo }, () => {
  for (const [g, want] of [[FISHNETS, X.SLOT_UNDER_LOWER], [THONG, X.SLOT_UNDER_LOWER], [SKIRT, X.SLOT_LOWER], [ROMPER, X.SLOT_LOWER],
    [SHORTS, X.SLOT_LOWER], [SOCKS, X.SLOT_SOCKS]]) assert.equal(slot(g), want, g);
});

const base = () => T.save({ lucia: T.own_outfit(), lucia_owned: T.OWN });
const edit = (kits) => ({ lucia: { slots: { [hx(SPARE)]: { kits: kits.map((g) => [g, state(g)]), label: X._hex(X.GENERIC) } } } });

test('allowed pairs are written and pass their own check', { todo }, () => {
  const b = base();
  for (const [name, kits] of Object.entries(PAIRS)) {
    const e = edit(kits);
    assert.deepEqual(X.check(b, e), { lucia: { [hx(SPARE)]: [] } }, name);
    const [out, log] = X.apply(b, e);
    assert.deepEqual(slot_of(out, 'lucia', SPARE).kits.map((k) => k.id), kits, name);
    assert.deepEqual(log.at(-1).unverified, [], name);
    // what apply wrote, read back as the page would send it, passes the same check, and writes nothing again
    const back = slot_of(out, 'lucia', SPARE);
    const e2 = { lucia: { slots: { [hx(SPARE)]: { kits: back.kits.map((k) => [k.id, k.state]), label: back.label } } } };
    assert.deepEqual(X.check(out, e2), { lucia: { [hx(SPARE)]: [] } }, name);
    assert.deepEqual(X.check_pieces(out, e2), { lucia: { [hx(SPARE)]: Object.fromEntries(kits.map((g) => [g, []])) } }, name);
    const [again, log2] = X.apply(out, e2);
    assert.ok(again.equals(out), name);
    assert.deepEqual(log2, [], name);
  }
});

test('skirt and fishnets with a top and shoes', { todo }, () => {
  const b = base();
  const own = slot_of(b, 'lucia', 0xe251a9c6);                    // the whole look pxrpxo wore
  const kits = [...own.kits.map((k) => k.id).filter((id) => ![X.SLOT_LOWER, X.SLOT_UNDER_LOWER].includes(slot(id))), SKIRT, FISHNETS];
  const [out] = X.apply(b, edit(kits));
  assert.deepEqual(new Set(slot_of(out, 'lucia', SPARE).kits.map((k) => k.id)), new Set(kits));
});

test('two pieces at one slot stay refused', { todo }, () => {
  const b = base();
  for (const [name, kits] of Object.entries({ 'fishnets with a thong': [FISHNETS, THONG], 'skirt with shorts': [SKIRT, SHORTS] })) {
    assert.equal(code(() => X.apply(b, edit(kits))), 'slot_clash', name);
  }
});

test('the page gets the pairs', { todo }, () => {
  const b = base();
  const r = X.read(b);
  assert.deepEqual(r.layers.map((p) => [...p].sort()).sort(), [['74b680fb', '7b3af719'], ['75eb6957', '7b3af719']]);
  assert.ok('lucia' in chars(b));
});

test('page: picker, add piece by code, translations', { skip: "reads save-garage's ui/app.js and ui/i18n: not Savit's page" }, () => {});
