// Port of NotHGM/save-garage tests/test_storyhair.py (GPL-3.0, with the additional terms in NOTICE): Lucia's story
// hairstyles (lib/sg/storyhair.mjs), on small synthetic saves shaped as the game writes the characters' SavedOutfits
// records. The edit swaps the style's KitName (and with colour 'story' the colour's) in every one of her game records,
// and nothing else. The real-save, page and 3D-preview cases of the Python suite aren't here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as P from '../../lib/sg/player.mjs';
import * as items from '../../lib/sg/items.mjs';
import * as gamenames from '../../lib/sg/gamenames.mjs';
import * as hairdata from '../../lib/sg/hairdata.mjs';
import * as H from '../../lib/sg/storyhair.mjs';
import * as A from '../../lib/sg/apply.mjs';
import * as synth from './synth.mjs';
import { loads } from '../../lib/sg/py.mjs';

const BASE = 0x44e21c90;
const SHIRT = M.joaat('garment_s01_tanktopcasual_fr1_000_028');
const STYLE = 0xae3555cf, COLOUR = 0x42a9a6b5, OTHER_STYLE = 0xdeea2f5c;
const J_STYLE = 0xcce8414e, J_COLOUR = 0xca00e972;
const WAVES = 0xa187dec1, BRAID = 0x6680f06e, PONYTAIL = 0xc3705dc9, STORY_COLOUR = 0xb9691420;
const OUTFIT_SLOT = 0x9dc7a0b3;
const GAME_RECORDS = [0x3db5f65a, 0x13cbed55, 0x2750d0b2, 0xa714bf1a];
const hx = (h) => (h >>> 0).toString(16).padStart(8, '0');

function record(slot, kits, label = 0, state = BASE) {
  return { $key: `0x${hx(slot)}`,
    [P.K_KITS]: kits.map((k) => ({ [P.K_KIT]: { $data: `0x${hx(k)}` }, [P.K_KIT_STATE]: { $data: `0x${hx([STYLE, COLOUR, OTHER_STYLE].includes(k) ? state : BASE)}` } })),
    '$0x890aca98': [], '$0xce95106e': { $data: `0x${hx(label)}` }, '$0xd690d968': 0 };
}
const entry = (who, records) => ({ $key: `0x${hx(P.OUTFIT_KEY[who])}`, [P.K_SAVED]: records, [P.K_ACTIVE]: { $data: '0x9d26590d' } });
function luciaRecords({ style = STYLE, colour = COLOUR, state = BASE, extra = null } = {}) {
  const recs = GAME_RECORDS.map((s) => record(s, [SHIRT, ...(colour ? [colour] : []), ...(style ? [style] : [])], 0, state));
  recs.push(record(0x1116fccb, [SHIRT]));
  recs.push(record(OUTFIT_SLOT, [SHIRT, PONYTAIL, STORY_COLOUR], 0x845ad609));
  for (const [i, kits] of Object.entries(extra || {})) recs[i] = record(GAME_RECORDS[i], kits, 0, state);
  return recs;
}
function save(lucia = null, jason = null) {
  jason = jason ?? GAME_RECORDS.slice(0, 3).map((s) => record(s, [J_COLOUR, J_STYLE]));
  const looks = synth.code_section(P.LOOKS, { [P.K_OUTFITS]: [entry('jason', jason), entry('lucia', lucia ?? luciaRecords())] });
  const other = synth.code_section(P.CHAR, { '$0x12345678': [1, 2, 3] });
  return synth.container([[P.CHAR, other], [P.LOOKS, looks]]);
}
function kitsOf(b, who) {
  const doc = loads(new fl.Save(b).text(P.LOOKS));
  const e = doc[fl.CODE][fl.key(P.LOOKS)][P.K_OUTFITS].find((x) => x.$key === `0x${hx(P.OUTFIT_KEY[who])}`);
  return new Map(e[P.K_SAVED].map((r) => [parseInt(r.$key, 16), r[P.K_KITS].map((k) => parseInt(k[P.K_KIT].$data, 16))]));
}
const kitTok = (h) => `{"$0x65121749":{"$data":"0x${hx(h)}"}`;
const replaceAll = (s, a, b) => s.split(a).join(b);
// the PS5-tested method, done by hand: each old KitName token replaced in Lucia's game records only
function tokenSwap(b, swaps) {
  const s = new fl.Save(b);
  const t = s.text(P.LOOKS);
  const at = t.indexOf(`"$key":"0x${hx(P.OUTFIT_KEY.lucia)}"`), stop = t.indexOf(`"$key":"0x${hx(OUTFIT_SLOT)}"`, at);
  let mid = t.slice(at, stop);
  for (const [o, n] of swaps) mid = replaceAll(mid, kitTok(o), kitTok(n));
  s.set_text(P.LOOKS, t.slice(0, at) + mid + t.slice(stop));
  return s.build();
}
function tokenSwapOnly(b, swaps, slots) {
  const s = new fl.Save(b);
  let t = s.text(P.LOOKS);
  const at = t.indexOf(`"$key":"0x${hx(P.OUTFIT_KEY.lucia)}"`);
  for (const sl of slots) {
    const a = t.indexOf(`"$key":"0x${hx(sl)}"`, at), z = t.indexOf('"$0xd690d968"', a);
    let mid = t.slice(a, z);
    for (const [o, n] of swaps) mid = replaceAll(mid, kitTok(o), kitTok(n));
    t = t.slice(0, a) + mid + t.slice(z);
  }
  s.set_text(P.LOOKS, t);
  return s.build();
}
const one = async (b) => (await H.read(b)).characters[0];
const rej = async (p) => { try { await p; } catch (e) { return [e.code, e.detail ?? null]; } return ['no error']; };
const pipe = async (b, edits) => A.apply(b, edits);

// ---------------------------------------------------------------- read
test('read: current hair and the styles on offer', async () => {
  const r = await H.read(save());
  const [c] = r.characters;
  assert.deepEqual([c.key, c.style, c.colour, c.records, c.problem], ['lucia', hx(STYLE), hx(COLOUR), 4, null]);
  assert.deepEqual(r.styles.map((x) => x.id).slice(0, 11), ['a187dec1', '6680f06e', '15a16cb0', '45cbd48b', 'f7d5f3de', 'a1d959d6', 'afbc682d', '1b4a8b04', 'c3705dc9', '09ceab10', '44cb5cfa']);
  assert.equal(r.styles.length, 35);
  assert.deepEqual(r.styles.map((x) => x.tested), [...Array(4).fill(true), ...Array(31).fill(false)]);
  assert.equal(r.storyColour, 'b9691420');
});
test('read: a story style is named', async () => {
  const c = await one(save(luciaRecords({ style: WAVES, colour: STORY_COLOUR })));
  assert.deepEqual([c.styleName, c.colourName], ['Chapter 2 waves', 'Story dark']);
});
test('read: no hair is a problem, not an error', async () => {
  const c = await one(save(luciaRecords({ style: null, colour: null })));
  assert.deepEqual([c.problem, c.records], ['no_hair', 0]);
});

// ---------------------------------------------------------------- apply
test('apply: style and colour swapped in every record', async () => {
  const [out, log] = await H.apply(save(), { lucia: { style: 'a187dec1', colour: 'story' } });
  const k = kitsOf(out, 'lucia');
  for (const s of GAME_RECORDS) assert.deepEqual(k.get(s), [SHIRT, STORY_COLOUR, WAVES], hx(s));
  assert.deepEqual(log.map((x) => x.label), ['Story hairstyle (Lucia)', 'Story hair colour (Lucia)']);
  assert.deepEqual([log[0].from, log[0].to, log[0].records], ['Cecilia Chop', 'Chapter 2 waves', 4]);
  assert.equal(log[1].from, 'Intense Blonde Balayage');
});
test('apply: only those tokens change', async () => {
  const b = save();
  const [out] = await H.apply(b, { lucia: { style: 'a187dec1', colour: 'story' } });
  assert.ok(out.equals(tokenSwap(b, [[STYLE, WAVES], [COLOUR, STORY_COLOUR]])));
  assert.equal(out.length, b.length);
  let diff = 0; for (let i = 0; i < b.length; i++) if (b[i] !== out[i]) diff++;
  assert.ok(diff > 0 && diff <= 8 * 2 * GAME_RECORDS.length);
  assert.equal(new fl.Save(out).text(P.CHAR), new fl.Save(b).text(P.CHAR));
  assert.deepEqual(kitsOf(out, 'jason'), kitsOf(b, 'jason'));
  assert.deepEqual(kitsOf(out, 'lucia').get(OUTFIT_SLOT), [SHIRT, PONYTAIL, STORY_COLOUR]);
  assert.deepEqual(kitsOf(out, 'lucia').get(0x1116fccb), [SHIRT]);
});
test('apply: keep the colour, and keep is the default', async () => {
  const [out, log] = await H.apply(save(), { lucia: { style: '6680f06e', colour: 'keep' } });
  for (const s of GAME_RECORDS) assert.deepEqual(kitsOf(out, 'lucia').get(s), [SHIRT, COLOUR, BRAID]);
  assert.equal(log.length, 1);
  const [a] = await H.apply(save(), { lucia: { style: '6680f06e' } });
  assert.ok(a.equals(out));
});
test('apply: found by slot, whatever the old kit', async () => {
  const b = save(luciaRecords({ extra: { 1: [SHIRT, COLOUR, OTHER_STYLE], 2: [WAVES, SHIRT, STORY_COLOUR] } }));
  const [out, log] = await H.apply(b, { lucia: { style: '45cbd48b', colour: 'story' } });
  const k = kitsOf(out, 'lucia');
  assert.deepEqual(k.get(GAME_RECORDS[1]), [SHIRT, STORY_COLOUR, 0x45cbd48b]);
  assert.deepEqual(k.get(GAME_RECORDS[2]), [0x45cbd48b, SHIRT, STORY_COLOUR]);
  assert.equal(log[0].from, 'Cecilia Chop; Chapter 2 waves; Straight Bob');
});
test('apply: the same edit again changes nothing', async () => {
  const edit = { lucia: { style: 'a187dec1', colour: 'story' } };
  const [once] = await H.apply(save(), edit);
  const [twice, log] = await H.apply(once, edit);
  assert.equal(twice, once); assert.deepEqual(log, []);
});
test('apply: the menu-captured styles, and back to the default ponytail', async () => {
  for (const h of [0xf7d5f3de, 0xa1d959d6, 0xafbc682d, 0x1b4a8b04]) {
    const b = save();
    const [out] = await H.apply(b, { lucia: { style: hx(h), colour: 'keep' } });
    assert.ok(out.equals(tokenSwap(b, [[STYLE, h]])), hx(h));
  }
  const [out] = await H.apply(save(luciaRecords({ style: WAVES, colour: STORY_COLOUR })), { lucia: { style: 'c3705dc9', colour: 'keep' } });
  for (const s of GAME_RECORDS) assert.deepEqual(kitsOf(out, 'lucia').get(s), [SHIRT, STORY_COLOUR, PONYTAIL]);
});
test('apply: through the edit pipeline', async () => {
  const b = save();
  const [out, log] = await pipe(b, { storyHair: { lucia: { style: '15a16cb0', colour: 'story' } } });
  assert.ok(out.equals(tokenSwap(b, [[STYLE, 0x15a16cb0], [COLOUR, STORY_COLOUR]])));
  assert.deepEqual([...new Set(log.map((x) => x.what))], ['storyhair']);
});

// ---------------------------------------------------------------- refused
async function refused(code, b, edit) {
  assert.equal((await rej(H.apply(b, edit)))[0], code);
  assert.equal((await rej(pipe(b, { storyHair: edit })))[0], code);
}
test('refused: no hair kit, story colour without one, only a saved outfit', async () => {
  await refused('no_hair', save(luciaRecords({ style: null, colour: null })), { lucia: { style: 'a187dec1', colour: 'keep' } });
  await refused('no_hair', save(luciaRecords({ colour: null })), { lucia: { style: 'a187dec1', colour: 'story' } });
  await refused('no_hair', save(luciaRecords({ style: null, colour: null })), { lucia: { style: 'a187dec1' } });
});
test('refused: two style kits in one record skip that look only', async () => {
  const b = save(luciaRecords({ extra: { 0: [SHIRT, COLOUR, STYLE, OTHER_STYLE] } }));
  const [out, log] = await H.apply(b, { lucia: { style: 'a187dec1' } });
  const k = kitsOf(out, 'lucia');
  assert.deepEqual(k.get(GAME_RECORDS[0]), [SHIRT, COLOUR, STYLE, OTHER_STYLE]);
  for (const sl of GAME_RECORDS.slice(1)) assert.deepEqual(k.get(sl), [SHIRT, COLOUR, WAVES]);
  assert.deepEqual(log[0].skipped, [`${hx(GAME_RECORDS[0])} two_styles`]);
  const only = save([record(GAME_RECORDS[0], [SHIRT, COLOUR, STYLE, OTHER_STYLE])]);
  assert.deepEqual(await rej(H.apply(only, { lucia: { style: 'a187dec1' } })), ['no_hair', `two_styles (record ${hx(GAME_RECORDS[0])})`]);
  const c = await one(only);
  assert.deepEqual([c.problem, c.problemReason, c.problemRecord], ['no_hair', 'two_styles', hx(GAME_RECORDS[0])]);
});
test('refused: a hair kit not at BASE gets the style, its state and colour kept', async () => {
  const b = save(luciaRecords({ state: 0x1e2f0834 }));
  const c = await one(b);
  assert.deepEqual([c.problem, c.records, c.otherState.length], [null, 4, 4]);
  const [out, log] = await H.apply(b, { lucia: { style: 'a187dec1', colour: 'story' } });
  const doc = loads(new fl.Save(out).text(P.LOOKS));
  const e = doc[fl.CODE][fl.key(P.LOOKS)][P.K_OUTFITS].find((x) => x.$key === `0x${hx(P.OUTFIT_KEY.lucia)}`);
  const r0 = e[P.K_SAVED].find((r) => r.$key === `0x${hx(GAME_RECORDS[0])}`);
  assert.deepEqual(r0[P.K_KITS].map((k) => [k[P.K_KIT].$data, k[P.K_KIT_STATE].$data]), [[`0x${hx(SHIRT)}`, '0x44e21c90'], [`0x${hx(COLOUR)}`, '0x1e2f0834'], [`0x${hx(WAVES)}`, '0x1e2f0834']]);
  assert.equal(log.length, 1);
  assert.equal(log[0].otherState.length, 4);
  assert.equal((await H.apply(out, { lucia: { style: 'a187dec1', colour: 'story' } }))[0], out);
});
test('refused: not a story style, Jason, bad requests', async () => {
  await refused('not_offered', save(), { lucia: { style: 'deea2f5c' } });
  await refused('not_offered', save(), { jason: { style: 'a187dec1' } });
  for (const edit of [{ lucia: { style: 'a187dec1', colour: 'pink' } }, { lucia: 'a187dec1' }, { lucia: { style: 5 } }, ['lucia']]) {
    assert.equal((await rej(H.apply(save(), edit)))[0], 'bad_request', JSON.stringify(edit));
  }
});

// ---------------------------------------------------------------- late in the story: hair the catalogue doesn't list
const LATE_STYLE = 0xa6beb8f3, LATE_COLOUR = 0xfc48b3fd, LATE_BODY = 0x4f23a9d1, LATE_NAILS = 0xe2c5d158;
const BOB = 0x9ab945d0, LILAC = 0x0e566bda;
function lateRecords() {
  const recs = GAME_RECORDS.slice(0, 2).map((s) => record(s, [SHIRT, LATE_NAILS, LATE_COLOUR, LATE_BODY, LATE_STYLE]));
  recs.push(record(0x1116fccb, [SHIRT]));
  recs.push(record(OUTFIT_SLOT, [SHIRT, PONYTAIL, STORY_COLOUR], 0x845ad609));
  return recs;
}
test('late story: hair is found and named', async () => {
  let c = await one(save(lateRecords()));
  assert.deepEqual([c.style, c.colour, c.records, c.problem], ['a6beb8f3', 'fc48b3fd', 2, null]);
  assert.deepEqual([c.styleName, c.colourName], ['Wavy Ponytail', 'Light Brown']);
  assert.deepEqual(c.names, { a6beb8f3: 'Wavy Ponytail', fc48b3fd: 'Light Brown' });
  c = await one(save(luciaRecords({ extra: { 0: [SHIRT, LILAC, BOB] } })));
  assert.deepEqual([c.styleName, c.colourName], ['Undercut Curly Bob', 'Lilac']);
});
test('late story: the swap', async () => {
  const b = save(lateRecords());
  const [out, log] = await H.apply(b, { lucia: { style: '6680f06e', colour: 'story' } });
  const k = kitsOf(out, 'lucia');
  for (const s of GAME_RECORDS.slice(0, 2)) assert.deepEqual(k.get(s), [SHIRT, LATE_NAILS, STORY_COLOUR, LATE_BODY, BRAID]);
  assert.ok(out.equals(tokenSwap(b, [[LATE_STYLE, BRAID], [LATE_COLOUR, STORY_COLOUR]])));
  assert.deepEqual([log[0].from, log[1].from], ['Wavy Ponytail', 'Light Brown']);
  assert.equal((await H.apply(out, { lucia: { style: '6680f06e', colour: 'story' } }))[0], out);
});
test("late story: base-record hair the catalogue doesn't know", async () => {
  const b = save(luciaRecords({ extra: { 0: [SHIRT, LILAC, BOB] } }));
  const c = await one(b);
  assert.deepEqual([c.style, c.colour, c.records], ['9ab945d0', '0e566bda', 4]);
  const [out] = await H.apply(b, { lucia: { style: 'a187dec1', colour: 'story' } });
  for (const s of GAME_RECORDS) assert.deepEqual(kitsOf(out, 'lucia').get(s).slice(-2), [STORY_COLOUR, WAVES], hx(s));
});
test('late story: two colours in one record skip that look', async () => {
  const b = save(luciaRecords({ extra: { 0: [SHIRT, COLOUR, LATE_COLOUR, STYLE] } }));
  const [out] = await H.apply(b, { lucia: { style: 'a187dec1', colour: 'story' } });
  assert.deepEqual(kitsOf(out, 'lucia').get(GAME_RECORDS[0]), [SHIRT, COLOUR, LATE_COLOUR, STYLE]);
  assert.deepEqual(kitsOf(out, 'lucia').get(GAME_RECORDS[1]), [SHIRT, STORY_COLOUR, WAVES]);
});

// ---------------------------------------------------------------- the save shapes seen
function rawSave(luciaText) {
  const s = new fl.Save(save());
  const t = s.text(P.LOOKS);
  const at = t.indexOf(`"$key":"0x${hx(P.OUTFIT_KEY.lucia)}"`);
  const a = t.indexOf(`"${P.K_SAVED}":`, at) + P.K_SAVED.length + 3;
  let depth = 0, i = a;
  for (;;) { depth += { '[': 1, ']': -1 }[t[i]] || 0; i++; if (depth === 0) break; }
  s.set_text(P.LOOKS, t.slice(0, a) + luciaText + t.slice(i));
  return s.build();
}
test('variants: a mission look in another state', async () => {
  const recs = luciaRecords();
  recs[3] = record(GAME_RECORDS[3], [SHIRT, STORY_COLOUR, LATE_STYLE], 0, 0x5981c47e);
  recs[3][P.K_KITS][2][P.K_KIT_STATE].$data = '0x5981c47e';
  const b = save(recs);
  const c = await one(b);
  assert.deepEqual([c.problem, c.records, c.style], [null, 4, hx(STYLE)]);
  assert.deepEqual(c.otherState, [{ record: hx(GAME_RECORDS[3]), kit: hx(LATE_STYLE), state: '5981c47e' }]);
  const [out, log] = await H.apply(b, { lucia: { style: 'a187dec1', colour: 'story' } });
  const k = kitsOf(out, 'lucia');
  for (const sl of GAME_RECORDS) assert.deepEqual(k.get(sl), [SHIRT, STORY_COLOUR, WAVES]);
  assert.ok(new fl.Save(out).text(P.LOOKS).includes(`"$0x65121749":{"$data":"0x${hx(WAVES)}"},"$0x3eaddcd7":{"$data":"0x5981c47e"}`));
  assert.ok(out.equals(tokenSwapOnly(tokenSwapOnly(b, [[STYLE, WAVES], [COLOUR, STORY_COLOUR]], GAME_RECORDS.slice(0, 3)), [[LATE_STYLE, WAVES]], GAME_RECORDS.slice(3))));
  assert.equal(log[0].records, 4);
});
test('variants: one look only', async () => {
  const b = save([record(GAME_RECORDS[0], [SHIRT, COLOUR, STYLE]), record(OUTFIT_SLOT, [SHIRT, PONYTAIL, STORY_COLOUR], 0x845ad609)]);
  const [out] = await H.apply(b, { lucia: { style: '1b4a8b04', colour: 'keep' } });
  assert.deepEqual(kitsOf(out, 'lucia').get(GAME_RECORDS[0]), [SHIRT, COLOUR, 0x1b4a8b04]);
  assert.deepEqual(kitsOf(out, 'lucia').get(OUTFIT_SLOT), [SHIRT, PONYTAIL, STORY_COLOUR]);
});
test('variants: other kit layouts', async () => {
  const kit = (h, extra = '') => `{"$0x3eaddcd7":{"$data":"0x44e21c90"}${extra},"$0x65121749":{"$data":"0x${hx(h)}"}}`;
  const recs = GAME_RECORDS.map((sl) => `{"$key":"0x${hx(sl)}","${P.K_KITS}":[${kit(SHIRT, ',"$0x11111111":1')},${kit(COLOUR)},${kit(STYLE)}],"$0x890aca98":[],"$0xce95106e":{"$data":"0x00000000"},"$0xd690d968":0}`).join(',');
  const b = rawSave(`[${recs}]`);
  const c = await one(b);
  assert.deepEqual([c.problem, c.style, c.colour, c.records], [null, hx(STYLE), hx(COLOUR), 4]);
  const [out] = await H.apply(b, { lucia: { style: '6680f06e', colour: 'story' } });
  assert.deepEqual(kitsOf(out, 'lucia').get(GAME_RECORDS[0]), [SHIRT, STORY_COLOUR, BRAID]);
  assert.equal(out.length, b.length);
  const bad = rawSave(`[{"$key":"0x${hx(GAME_RECORDS[0])}","${P.K_KITS}":[{"$0x65121749":{"$data":"0x${hx(STYLE).toUpperCase()}"},"$0x3eaddcd7":{"$data":"0x44e21c90"}}],"$0x890aca98":[],"$0xce95106e":{"$data":"0x00000000"},"$0xd690d968":0}]`);
  const c2 = await one(bad);
  assert.deepEqual([c2.problem, c2.problemReason, c2.problemRecord], ['no_hair', 'kit_layout', hx(GAME_RECORDS[0])]);
});
test('variants: each reason', async () => {
  const two = save(luciaRecords({ extra: { 0: [SHIRT, COLOUR, STYLE, OTHER_STYLE] } }));
  assert.deepEqual((await one(two)).skipped, [{ record: hx(GAME_RECORDS[0]), reason: 'two_styles' }]);
  const cols = save(luciaRecords({ extra: { 0: [SHIRT, COLOUR, LATE_COLOUR, STYLE] } }));
  assert.deepEqual((await one(cols)).skipped, [{ record: hx(GAME_RECORDS[0]), reason: 'two_colours' }]);
  const rec = luciaRecords(); delete rec[1][P.K_KITS];
  const c = await one(save(rec));
  assert.deepEqual([c.problem, c.records, c.skipped], [null, 3, [{ record: hx(GAME_RECORDS[1]), reason: 'record_layout' }]]);
  const none = save(luciaRecords({ style: null }));
  const cn = await one(none);
  assert.deepEqual([cn.problem, cn.problemReason], ['no_hair', 'style_unknown']);
  assert.deepEqual(await rej(H.apply(none, { lucia: { style: 'a187dec1' } })), ['no_hair', 'style_unknown']);
});
test('variants: a piercing is never hair', async () => {
  const pier = [...items.ITEMS].filter(([, e]) => e.k === 'piercing').map(([h]) => h);
  assert.ok(pier.length);
  assert.deepEqual(pier.filter((h) => H.is_style(h) || H.is_colour(h)), []);
  const b = save(luciaRecords({ extra: { 0: [SHIRT, pier[0], COLOUR, STYLE] } }));
  const [out] = await H.apply(b, { lucia: { style: 'a187dec1', colour: 'story' } });
  assert.deepEqual(kitsOf(out, 'lucia').get(GAME_RECORDS[0]), [SHIRT, pier[0], STORY_COLOUR, WAVES]);
});
test('variants: her entry missing or twice', async () => {
  const looks = (entries) => synth.container([[P.LOOKS, synth.code_section(P.LOOKS, { [P.K_OUTFITS]: entries })]]);
  const jason = entry('jason', [record(GAME_RECORDS[0], [J_COLOUR, J_STYLE])]);
  const missing = looks([jason]), twice = looks([jason, entry('lucia', luciaRecords()), entry('lucia', luciaRecords())]);
  assert.equal((await one(missing)).problemReason, 'entry_missing');
  assert.equal((await one(twice)).problemReason, 'entry_twice');
  for (const [b, why] of [[missing, 'entry_missing'], [twice, 'entry_twice']]) assert.deepEqual(await rej(H.apply(b, { lucia: { style: 'a187dec1' } })), ['hair_layout', why]);
});

// ---------------------------------------------------------------- names (display only)
test('names: every kit is named, as the game labels them', () => {
  const ids = new Set([...hairdata.STYLES, ...hairdata.COLOURS].map(hx));
  assert.deepEqual(new Set(Object.keys(hairdata.NAMES)), ids);
  for (const [x, n] of Object.entries(hairdata.NAMES)) assert.ok(typeof n === 'string' && n === n.trim() && !n.includes('0x') && !n.includes('—'), x);
  const rx = /^[A-Z][a-z]+( [a-z]+)?, (straight|wavy|curly|braided|twisted) \((shaved|very short|short|ear length|chin length|shoulder length|collarbone length|long|very long)\), style \d+(, fringe \d)?(, variant \d+)?( \([^)]+\))?/;
  const story = new Set(H.STYLES.map(([i]) => i));
  for (const h of hairdata.STYLES) if (!story.has(hx(h))) assert.match(hairdata.NAMES[hx(h)], rx);
  assert.equal(hairdata.NAMES.ae3555cf, 'Bob, wavy (shoulder length), style 6');
  assert.equal(hairdata.NAMES['79c71a69'], 'Cornrows, braided (collarbone length), style 4 (Cooties)');
  for (const h of hairdata.COLOURS) assert.match(hairdata.NAMES[hx(h)], /^[A-Z][a-z]+( [A-Z][a-z]+)? \d{3}$/);
});
test("names: the order, the game's own first", () => {
  assert.equal(H.name(WAVES), 'Chapter 2 waves');
  assert.equal(H.name(STORY_COLOUR), 'Story dark');
  assert.equal(H.name(LATE_STYLE), 'Wavy Ponytail');
  assert.equal(H.name(SHIRT), null);
  assert.equal(H.name(0xafa8b4c2), 'Intense Dark Brown');
  assert.equal(H.name(0x04978c49), 'Long Straight Ponytail');
});
test('names decide nothing: with none, the same kits and bytes', async () => {
  const b = save(lateRecords());
  const edit = { lucia: { style: '6680f06e', colour: 'story' } };
  const [want] = await H.apply(b, edit);
  const names = { ...hairdata.NAMES }, game = { ...gamenames.ITEMS };   // gamenames.ITEMS: a plain object with get/has
  try {
    for (const k of Object.keys(hairdata.NAMES)) delete hairdata.NAMES[k];
    for (const k of Object.keys(gamenames.ITEMS)) delete gamenames.ITEMS[k];
    const c = await one(b);
    assert.deepEqual([c.style, c.colour, c.styleName, c.names], ['a6beb8f3', 'fc48b3fd', null, {}]);
    const [out, log] = await H.apply(b, edit);
    assert.ok(out.equals(want));
    assert.deepEqual([log[0].from, log[1].from], ['a6beb8f3', 'fc48b3fd']);
  } finally {
    Object.assign(hairdata.NAMES, names);
    Object.assign(gamenames.ITEMS, game);
  }
});
