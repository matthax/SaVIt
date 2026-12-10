// Port of NotHGM/save-garage tests/test_lookrepair.py (GPL-3.0, with the additional terms in NOTICE): fix Lucia's look
// after a story hairstyle (lib/sg/lookrepair.mjs, through storyhair.mjs). Synthetic saves (the wardrobe synth's
// PlayerAppearance and inventories); the issue #116 save of the Python suite isn't here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as P from '../../lib/sg/player.mjs';
import * as items from '../../lib/sg/items.mjs';
import * as hairdata from '../../lib/sg/hairdata.mjs';
import * as L from '../../lib/sg/lookrepair.mjs';
import * as H from '../../lib/sg/storyhair.mjs';
import * as A from '../../lib/sg/apply.mjs';
import * as T from './wardrobesynth.mjs';
import { dumps, loads } from '../../lib/sg/py.mjs';

const BASE = 0x44e21c90;
const LOOK = 0x3db5f65a, LOOK2 = 0x2750d0b2;
const STYLE = 0xae3555cf, COLOUR = 0x42a9a6b5;
const PIER = [...items.ITEMS].filter(([, e]) => e.k === 'piercing' && e.c.includes('L') && e.l === 4).map(([h]) => h).sort((a, b) => a - b);
const STRAY = PIER[0], KEPT = PIER[1];
const OUTFIT = 0x9dc7a0b3, WORN = 0x9d26590d, OTHER = 0x5981c47e;
const HEAD = 0x9b098d4e, FACE = 0x13cbed55, ODD = 0xa714bf1a;
const hx = (h) => (h >>> 0).toString(16).padStart(8, '0');
const kitText = (h, s = BASE) => `{"$0x65121749":{"$data":"0x${hx(h)}"},"$0x3eaddcd7":{"$data":"0x${hx(s)}"}}`;
const swapped = (h) => `{"$0x3eaddcd7":{"$data":"0x44e21c90"},"$0x65121749":{"$data":"0x${hx(h)}"}}`;

function looks({ extra_style_state = null, worn_kits = [], extra = null } = {}) {
  const hair = [[STYLE, BASE], [COLOUR, BASE]];
  const rec = new Map([[LOOK, [[[0x239be3cc, BASE], [STRAY, BASE], ...hair], 0, 0]], [LOOK2, [[[STRAY, BASE], [KEPT, BASE], ...hair], 0, 0]],
    [OUTFIT, [[[STRAY, BASE], [0x239be3cc, BASE]], T.OUTFIT, 0]], [WORN, [worn_kits.length ? worn_kits : [[0x239be3cc, BASE]], 0, 0]]]);
  if (extra_style_state) rec.set(0x13cbed55, [[[0xa187dec1, extra_style_state], [COLOUR, BASE]], 0, 0]);
  for (const [k, v] of extra || []) rec.set(k, v);
  return T.appearance(rec, new Map([[LOOK, [[[STRAY, BASE], [0xcce8414e, BASE]], 0, 0]]]));
}

// the fixture: KEPT (and owned) owned by Lucia, flagged worn when listed in worn_flag; active: her ActiveOutfitSlot
function save({ worn_flag = [], owned = [], active = null, ...kw } = {}) {
  let b = T.save({ lucia_owned: [KEPT, ...owned].map(hx), app: looks(kw) });
  if (active !== null) b = withActive(b, active);
  if (worn_flag.length) {
    const s = new fl.Save(b);
    const doc = loads(s.text(M.SEC_INV));
    const lst = doc[fl.CODE][fl.key(M.SEC_INV)][P.K_INVENTORIES][0][M.K_SUBLISTS[2]];
    const ids = Array.isArray(lst[M.K_ITEM]) ? lst[M.K_ITEM] : lst[M.K_ITEM].$data;
    lst[M.K_FLAG] = ids.map((i) => worn_flag.includes(Number(BigInt.asUintN(32, BigInt(i)))));
    s.set_text(M.SEC_INV, dumps(doc));
    b = s.build();
  }
  return b;
}
function withActive(b, slot) {
  const s = new fl.Save(b);
  const t = s.text(P.LOOKS);
  const at = t.indexOf(`"$key":"0x${hx(P.OUTFIT_KEY.lucia)}"`);
  const old = `{"$data":"0x${hx(WORN)}"}`, nw = `{"$data":"0x${hx(slot)}"}`;
  let rest = t.slice(at);
  for (let k = 0; k < 2; k++) rest = rest.replace(old, nw);
  s.set_text(P.LOOKS, t.slice(0, at) + rest);
  return s.build();
}
function kits(b, who, slot) {
  const doc = loads(new fl.Save(b).text(P.LOOKS));
  const e = doc[fl.CODE][fl.key(P.LOOKS)][P.K_OUTFITS].find((x) => x.$key === `0x${hx(P.OUTFIT_KEY[who])}`);
  const r = e[P.K_SAVED].find((x) => parseInt(x.$key, 16) === slot);
  return r[P.K_KITS].map((k) => [parseInt(k[P.K_KIT].$data, 16), parseInt(k[P.K_KIT_STATE].$data, 16)]);
}
const sortRows = (rows) => rows.map((r) => JSON.stringify(r)).sort();
const otherSectionsSame = (b, out) => {
  const s0 = new fl.Save(b), s1 = new fl.Save(out);
  s0.secs.forEach((x, i) => { if (i !== s0.index(P.LOOKS)) assert.equal(x, s1.secs[i]); });
};
const code = (fn) => { try { fn(); } catch (e) { return [e.code, e.detail]; } return ['no error']; };

test('repair: a stray piercing comes out of her hair looks', () => {
  const b = save();
  const r = L.read(b);
  assert.equal(r.problem, null);
  assert.deepEqual(sortRows(r.lucia.map((x) => [x.record, x.kit, x.action, x.where])),
    sortRows([[hx(LOOK), hx(STRAY), 'removed', 'look'], [hx(LOOK2), hx(STRAY), 'removed', 'look'], [hx(LOOK2), hx(KEPT), 'removed', 'look'], [hx(OUTFIT), hx(STRAY), 'removed', 'outfit']]));
  const [out, log] = L.apply(b);
  assert.deepEqual(kits(out, 'lucia', LOOK), [[0x239be3cc, BASE], [STYLE, BASE], [COLOUR, BASE]]);
  assert.deepEqual(kits(out, 'lucia', LOOK2), [[STYLE, BASE], [COLOUR, BASE]]);
  assert.deepEqual(kits(out, 'lucia', OUTFIT), [[0x239be3cc, BASE]]);
  assert.deepEqual(kits(out, 'jason', LOOK), kits(b, 'jason', LOOK));
  assert.deepEqual(log.map((x) => [x.label, x.from]), [['Piercings taken out of her looks (Lucia)', 3], ['Piercings taken out of her outfits (Lucia)', 1]]);
  const [again, l2] = L.apply(out);
  assert.equal(again, out); assert.deepEqual(l2, []);
  otherSectionsSame(b, out);
});

test('repair: what she wears stays', () => {
  const b = save({ worn_flag: [KEPT], owned: [STRAY], worn_kits: [[STRAY, BASE]] });
  assert.deepEqual(L.read(b).lucia, []);
  const [out, log] = L.apply(b);
  assert.equal(out, b); assert.deepEqual(log, []);
});

test('repair: a story style left in another state goes back to BASE', () => {
  const b = save({ worn_flag: [KEPT], owned: [STRAY], worn_kits: [[STRAY, BASE]], extra_style_state: OTHER });
  assert.deepEqual(L.read(b).lucia.map((x) => [x.kit, x.state, x.action]), [['a187dec1', '5981c47e', 'base']]);
  const [out, log] = L.apply(b);
  assert.deepEqual(kits(out, 'lucia', 0x13cbed55), [[0xa187dec1, BASE], [COLOUR, BASE]]);
  assert.equal(out.length, b.length);
  assert.ok(log[0].label.includes('base state'));
});

test('repair: through story hair and the edit pipeline', async () => {
  const b = save();
  const [p] = await A.apply(b, { storyHair: { lucia: { repair: true } } });
  assert.ok(p.equals(L.apply(b)[0]));
  const [out2, log2] = await H.apply(b, { lucia: { repair: true, style: 'a187dec1', colour: 'keep' } });
  assert.deepEqual(kits(out2, 'lucia', LOOK), [[0x239be3cc, BASE], [0xa187dec1, BASE], [COLOUR, BASE]]);
  assert.deepEqual(log2.map((x) => x.feature), ['lookrepair', 'lookrepair', 'storyhair']);
  await assert.rejects(H.apply(b, { lucia: { repair: 'yes' } }), (e) => e.code === 'bad_request');
  assert.ok('repair' in await H.read(b));
});

test('repair: unknown shapes are refused', () => {
  const b = save();
  let s = new fl.Save(b);
  const t = s.text(P.LOOKS);
  const kit = kitText(0x239be3cc);
  const at = t.indexOf(`"$key":"0x${hx(P.OUTFIT_KEY.lucia)}"`);
  const i = t.indexOf(kit, t.indexOf(`"0x${hx(LOOK)}"`, at));
  s.set_text(P.LOOKS, t.slice(0, i) + swapped(0x239be3cc) + t.slice(i + kit.length));
  const odd = s.build();
  assert.equal(L.read(odd).problem, 'look_layout');
  assert.deepEqual(code(() => L.apply(odd)), ['look_layout', hx(LOOK)]);
  s = new fl.Save(b);
  s.set_text(M.SEC_INV, '{"CodeSaveBlock":{}}');
  assert.equal(L.read(s.build()).problem, 'items_layout');
});

test('face looks: a skipped face look loses only the piercing', async () => {
  const two = [[HEAD, BASE], [STYLE, BASE], [0xa187dec1, BASE], [COLOUR, BASE]];
  const b = save({ worn_flag: [KEPT], worn_kits: [[KEPT, BASE]], extra: [[FACE, [[[HEAD, BASE], [STRAY, BASE], [STYLE, BASE], [0xa187dec1, BASE], [COLOUR, BASE]], 0, 0]],
    [ODD, [[[STRAY, BASE], [STYLE, BASE], [0xa187dec1, BASE]], 0, 0]]] });
  assert.ok((await H.read(b)).characters[0].skipped.some((x) => x.record === hx(FACE) && x.reason === 'two_styles'));
  const r = L.read(b);
  assert.equal(r.problem, null);
  assert.ok(r.lucia.some((x) => x.record === hx(FACE) && x.kit === hx(STRAY) && x.action === 'removed'));
  assert.ok(!r.lucia.some((x) => x.record === hx(ODD)));
  const [out] = L.apply(b);
  assert.deepEqual(kits(out, 'lucia', FACE), two);
  assert.deepEqual(kits(out, 'lucia', ODD), kits(b, 'lucia', ODD));
  assert.deepEqual(kits(out, 'lucia', OUTFIT), [[0x239be3cc, BASE]]);
  assert.equal(L.apply(out)[0], out);
});

test('face looks: one with an odd kit is left as before', () => {
  const b = save({ worn_flag: [KEPT], worn_kits: [[KEPT, BASE]], extra: [[FACE, [[[HEAD, BASE], [STRAY, BASE], [STYLE, BASE], [0xa187dec1, BASE]], 0, 0]]] });
  const s = new fl.Save(b);
  const t = s.text(P.LOOKS);
  const kit = kitText(HEAD);
  const i = t.indexOf(kit, t.indexOf(`"0x${hx(FACE)}"`, t.indexOf(`"$key":"0x${hx(P.OUTFIT_KEY.lucia)}"`)));
  s.set_text(P.LOOKS, t.slice(0, i) + swapped(HEAD) + t.slice(i + kit.length));
  const odd = s.build();
  assert.ok(!L.read(odd).lucia.some((x) => x.record === hx(FACE)));
  const [out] = L.apply(odd);
  assert.deepEqual(kits(out, 'lucia', FACE), kits(odd, 'lucia', FACE));
});

// presidentsdaughter's 6: catalogue piercings she has no wardrobe row for
const SIX = [0x1f6e891f, 0xdbf362ab, 0x86c2d59b, 0x0e31cc9f, 0x695465d5, 0x1a6c4856];
const EAR = 0x4f4a1246;
const STORY_OUTFIT = [[0x16a1d0f0, BASE], [0xf92ec956, BASE], [0xc616dc84, BASE], [EAR, BASE], [0x6539db49, BASE]];
const OUTFIT2 = 0xe251a9c6;
function herSave(lookToo = false, owned = []) {
  const six = SIX.map((h) => [h, BASE]);
  const hair = [[HEAD, BASE], [STYLE, BASE], [COLOUR, BASE]];
  return save({ owned, active: OUTFIT, extra: [[LOOK, [[...hair, ...(lookToo ? six : [])], 0, 0]], [LOOK2, [hair, 0, 0]],
    [OUTFIT, [[...STORY_OUTFIT, ...six], T.OUTFIT, 0]], [OUTFIT2, [[[0x239be3cc, BASE], [KEPT, BASE], [EAR, BASE]], T.OUTFIT, 0]],
    [WORN, [[...STORY_OUTFIT.slice(0, 3), ...six.slice(0, 2)], 0, 0]]] });
}

test('outfit piercings: the six come out of the outfit she has on', () => {
  const b = herSave();
  const r = L.read(b);
  assert.equal(r.problem, null);
  assert.deepEqual(sortRows(r.lucia.map((x) => [x.record, x.kit, x.where, x.worn])),
    sortRows([...SIX.map((h) => [hx(OUTFIT), hx(h), 'outfit', true]), ...SIX.slice(0, 2).map((h) => [hx(WORN), hx(h), 'outfit', false])]));
  const [out, log] = L.apply(b);
  assert.deepEqual(kits(out, 'lucia', OUTFIT), STORY_OUTFIT);
  assert.deepEqual(kits(out, 'lucia', WORN), STORY_OUTFIT.slice(0, 3));
  for (const rec of [LOOK, LOOK2, OUTFIT2]) assert.deepEqual(kits(out, 'lucia', rec), kits(b, 'lucia', rec));
  assert.deepEqual(kits(out, 'jason', LOOK), kits(b, 'jason', LOOK));
  assert.deepEqual(log.map((x) => [x.label, x.from, x.records]), [['Piercings taken out of her outfits (Lucia)', 8, [hx(OUTFIT), hx(WORN)].sort()]]);
  assert.deepEqual(L.read(out).lucia, []);
  assert.equal(L.apply(out)[0], out);
  otherSectionsSame(b, out);
  assert.equal(new fl.Save(out).text(P.LOOKS).length, new fl.Save(b).text(P.LOOKS).length - 8 * `,${kitText(0)}`.length);
});

test('outfit piercings: before the first repair they leave her look and the outfit', () => {
  const [out] = L.apply(herSave(true));
  assert.deepEqual(kits(out, 'lucia', LOOK), [[HEAD, BASE], [STYLE, BASE], [COLOUR, BASE]]);
  assert.deepEqual(kits(out, 'lucia', OUTFIT), STORY_OUTFIT);
});

test('outfit piercings: owned, worn and story piercings stay', () => {
  const b0 = herSave(true, SIX.slice(0, 3));
  const [out] = L.apply(b0);
  assert.deepEqual(kits(out, 'lucia', OUTFIT), [...STORY_OUTFIT, ...SIX.slice(0, 3).map((h) => [h, BASE])]);
  assert.deepEqual(kits(out, 'lucia', LOOK), [[HEAD, BASE], [STYLE, BASE], [COLOUR, BASE], ...SIX.slice(0, 3).map((h) => [h, BASE])]);
  assert.deepEqual(kits(out, 'lucia', OUTFIT2), kits(b0, 'lucia', OUTFIT2));
  const b = save({ worn_flag: [SIX[0]], owned: [SIX[0]], extra: [[OUTFIT, [[[SIX[0], BASE], [0x239be3cc, BASE]], T.OUTFIT, 0]]] });
  assert.ok(!L.read(b).lucia.some((x) => x.record === hx(OUTFIT)));
  const sp = L.story_piercings('lucia');
  for (const h of L.STORY_PIERCINGS.lucia) assert.ok(sp.has(h));
  assert.ok(sp.has(EAR));
  assert.ok(!SIX.some((h) => sp.has(h)));
  assert.equal(L.story_piercings('jason').size, 0);
});

test("outfit piercings: Jason's outfits, and a record in another layout", () => {
  const b = herSave();
  const s = new fl.Save(b);
  const t = s.text(P.LOOKS);
  const kit = kitText(0x16a1d0f0);
  const i = t.indexOf(kit, t.indexOf(`"0x${hx(OUTFIT)}"`, t.indexOf(`"$key":"0x${hx(P.OUTFIT_KEY.lucia)}"`)));
  s.set_text(P.LOOKS, t.slice(0, i) + swapped(0x16a1d0f0) + t.slice(i + kit.length));
  const odd = s.build();
  assert.deepEqual([L.read(odd).problem, L.read(odd).detail], ['look_layout', hx(OUTFIT)]);
  assert.equal(code(() => L.apply(odd))[0], 'look_layout');
  const bj = T.save({ app: T.appearance(new Map(), new Map([[OUTFIT, [[[SIX[0], BASE], [0x239be3cc, BASE]], T.OUTFIT, 0]]])) });
  assert.equal(L.apply(bj)[0], bj);
});

test('outfit piercings: through the edit pipeline', async () => {
  const b = herSave();
  const [out] = await A.apply(b, { storyHair: { lucia: { repair: true } } });
  assert.ok(out.equals(L.apply(b)[0]));
  assert.deepEqual((await H.read(out)).repair.lucia, []);
});

test('guard: the story-hair write touches only hair kits', async () => {
  for (const h of PIER.slice(0, 20)) assert.ok(!(H.is_style(h) || H.is_colour(h)));
  assert.ok(!H.is_colour(0x83aa2aea));                     // Jason's beard colour, named like a hair colour
  hairdata.STYLES.add(STRAY);                              // a table listing a piercing by mistake changes nothing
  try {
    assert.ok(!H.is_style(STRAY));
    const [out] = await H.apply(save(), { lucia: { style: 'a187dec1', colour: 'keep' } });
    assert.ok(kits(out, 'lucia', LOOK).some(([h, s]) => h === STRAY && s === BASE));
  } finally { hairdata.STYLES.delete(STRAY); }
});

test('guard: verify refuses a non-hair token', () => {
  const t = new fl.Save(save()).text(P.LOOKS);
  const pos = t.indexOf(hx(STRAY));
  assert.throws(() => H._verify(t, t.slice(0, pos) + 'a187dec1' + t.slice(pos + 8), [[pos, STRAY, 0xa187dec1]], 'lucia', 0xa187dec1, 'keep'), fl.FeatureError);
});
