// Port of NotHGM/save-garage tests/test_story_items.py (1.49.0): the garments the story gives are tagged 'story', so Add
// everything and Unlock all clothing for both leave them out by default (after every garment was added in Chapter 4, the
// first Chapter 5 mission, Bird in the Hand, got stuck at its wardrobe step); the luxury watches are tagged 'watch' and
// left out the same way. The Python checks the catalogue against save-garage's tool (tools/gen_storyitems.py: its
// build() and its STORY groups); that tool isn't run here, so the catalogue's own 'story'-tagged garments stand for
// G.wanted() (191: the count the tool's check gives) and the group sizes the Python reads from G.STORY are left out.
// The page check (save-garage's ui/app.js bulk buttons) is left out: SaVIt's page is its own. The edit goes through
// items.apply (savedit.apply, a later port, hands it the 'items' choice). Synthetic save only (test_outfits).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as GN from '../../lib/sg/garmentnames.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';

const IC = data('itemcatalog'), D = data('outfitdata');
const CAT = Object.fromEntries(IC.ITEMS.map((e) => [e.id, e]));
const BIRD = { lucia: ['5071bd4a', '572496a3', '86094201'],       // tactical trousers, combat boots, crewneck T-shirt
  jason: ['9e2ff786', 'a66d06e4'] };                                // tactical trousers, hiking boots
const CODE = { lucia: 'L', jason: 'J' };
const STORY = IC.ITEMS.filter((e) => e.tg.includes('story') && e.l === 4);
const story = (who) => new Set(STORY.filter((e) => e.c.includes(CODE[who])).map((e) => e.id));
const CREDIT = { ac5c6ab0: ['J', 'garment_s01_masksnovelty_mr1_053_001'], '7da2183b': ['L', 'garment_s01_masksnovelty_fr1_055_001'],
  '96ca337c': ['J', 'garment_s01_masksnovelty_mr1_027_001'], '295fd6ea': ['L', 'garment_s01_masksnovelty_fr1_027_001'] };
const MUD_STALL = { '6413ce09': 'L', '5871bdc2': 'J', '87421b52': 'J', '62ae0a73': 'J', '916767e5': 'J', a76cb8ab: 'L', '65540ede': 'L', e055d3ce: 'J' };
const MUD = { lucia: ['57091078', '6970846a'], jason: ['2ee206ee', '3a8aaeef', '9c4880c9', 'ac0c448a', 'aec558f3', 'f927f34a'] };
const hex = (x) => fl.hexid(x);
// clothing_ids(who, story, watches) and clothing_choice(who, story, watches): the Python's keywords, positional
const ids = (items, who, opts) => new Set(items.clothing_ids(who, ...opts).map((i) => (typeof i === 'string' ? i : hex(i))));
const L = await T.load('items');
const run = (name, fn, Lx = L) => test(name, { todo: Lx.todo || false }, () => (Lx.todo ? undefined : fn(Lx.mods)));

test('catalogue: the tagged garments', () => {
  assert.equal(STORY.length, 191);   // 133 + Credit Check's 4 + 8 around Thrillbillies and the Cellerica cap + Fresh Evidence's gloves + the Mud Club stall's 44
  for (const e of STORY) {
    assert.ok(e.sn && !e.sn.includes('—'), e.id);
    assert.equal(e.c.length, 1, e.id);
    assert.equal(e.k, 'clothing', e.id);
    assert.equal(e.tg[e.tg.length - 1], 'story', e.id);
    assert.ok(['game', 'edited', 'gamedata'].includes(e.tg[0]), e.id);   // gamedata: Jason Blue Surgeon Gloves (1.51.0)
    assert.match(e.sn, /Bird in the Hand|Chapter \d|Fresh Evidence|Credit Check|Mud Club|merch stall|Cellerichain/, e.id);
  }
  // 'sn' only on these, and the weapon kits keep their own 'story' tags (no note)
  assert.deepEqual(new Set(IC.ITEMS.filter((e) => 'sn' in e).map((e) => e.id)), new Set(STORY.map((e) => e.id)));
  assert.equal(IC.ITEMS.filter((e) => e.tg.includes('story') && e.k === 'weapon_kit').length, 47);
});

test('catalogue: Bird in the Hand', () => {
  for (const [who, list] of Object.entries(BIRD)) {
    for (const i of list) {
      assert.ok(CAT[i].tg.includes('story'), i);
      assert.ok(CAT[i].sn.includes('Bird in the Hand'), i);
    }
    // the bundled Bird in the Hand outfit (the mission's label, coa_helis) holds exactly these catalogue garments
    const o = D.OUTFITS.find((x) => x.who === who && x.label === '5f04e6e1');
    assert.deepEqual(new Set(o.kits.map(([k]) => k).filter((k) => CAT[k]?.l === 4)), new Set(list));
  }
});

test('Mud Club stall: named pieces', () => {
  const stall = STORY.filter((e) => e.sn.includes('merch stall'));
  assert.equal(stall.length, 44);                                   // the tool's 23 for Lucia and 21 for Jason
  assert.deepEqual([stall.filter((e) => e.c === 'L').length, stall.filter((e) => e.c === 'J').length], [23, 21]);
  assert.ok(stall.some((e) => e.sn.includes('Thrillbillies')));
  for (const [h, who] of Object.entries(MUD_STALL)) {
    assert.ok(CAT[h].tg.includes('story'), h);
    assert.ok(CAT[h].sn.includes('merch stall'), h);
    assert.ok(CAT[h].c.includes(who), h);
  }
});
run('Mud Club stall: left out of unlock all clothing by default', (m) => {
  const stall = new Set(STORY.filter((e) => e.sn.includes('merch stall')).map((e) => e.id));
  for (const who of ['lucia', 'jason']) {
    assert.ok(![...ids(m.items, who, [false])].some((h) => stall.has(h)), who);
    assert.ok([...ids(m.items, who, [true])].some((h) => stall.has(h)), who);
  }
});

test('Credit Check masks: tagged story with the mission', () => {
  for (const [h, [who, name]] of Object.entries(CREDIT)) {
    const e = CAT[h];
    assert.equal(hex(fl.joaat(e.n)), h);
    assert.deepEqual([e.n, e.c, e.s, e.cat, e.tg], [name, who, '31ef8d0c', 'hats', ['game', 'story']]);
    assert.ok(e.sn.includes('Credit Check'), h);
  }
});
run('Credit Check masks: Add everything leaves them out', (m) => {
  for (const who of ['lucia', 'jason']) {
    const mine = Object.entries(CREDIT).filter(([, [w]]) => w === CODE[who]).map(([h]) => h);
    const without = ids(m.items, who, [false]), all = ids(m.items, who, []);
    assert.ok(!mine.some((h) => without.has(h)), who);
    assert.ok(mine.every((h) => all.has(h)), who);
  }
});

test('luxury watches: every watch is tagged', () => {
  const watches = new Set(IC.ITEMS.filter((e) => e.l === 4 && (e.n || '').startsWith('garment_s01_watch')).map((e) => e.id));
  assert.equal(watches.size, 26);
  assert.deepEqual(new Set(IC.ITEMS.filter((e) => e.tg.includes('watch')).map((e) => e.id)), watches);
  assert.ok('watch' in IC.TAGS);
});
run('luxury watches: left out unless included', (m) => {
  const { items } = m;
  for (const who of ['lucia', 'jason']) {
    const all = ids(items, who, []), noWatch = ids(items, who, [true, false]);
    const watch = new Set([...all].filter((i) => CAT[i].tg.includes('watch')));
    assert.equal(watch.size, { lucia: 14, jason: 12 }[who]);
    assert.deepEqual(noWatch, new Set([...all].filter((i) => !watch.has(i))));
    const both = ids(items, who, [false, false]);
    assert.ok(![...both].some((i) => watch.has(i)));
    assert.ok(![...both].some((i) => CAT[i].tg.includes('story')));
  }
  const added = items.clothing_choice(null, true, false).add.map((a) => (typeof a.item === 'string' ? a.item : hex(a.item)));
  assert.ok(!added.some((i) => CAT[i].tg.includes('watch')));
});

test('Mud Club: the garments around Thrillbillies, and the Cellerica cap', () => {
  for (const [who, list] of Object.entries(MUD)) {
    for (const i of list) {
      const e = CAT[i];
      assert.deepEqual([e.l, e.c, e.tg], [4, CODE[who], ['game', 'story']], i);
      assert.ok(e.sn.includes('Mud Club'), i);
    }
  }
  const e = CAT['8d2fbcf5'];
  assert.deepEqual([e.n, e.l, e.c, e.tg], ['garment_s01_hatcapcasual_fr1_009_003', 4, 'L', ['game', 'story']]);
  assert.ok(e.sn.includes('Climbing the Cellerichain'));
});
run('Mud Club: left out without story items', (m) => {
  for (const [who, list] of Object.entries(MUD)) {
    const without = ids(m.items, who, [false]), all = ids(m.items, who, []);
    assert.ok(!list.some((i) => without.has(i)), who);
    assert.ok(list.every((i) => all.has(i)), who);
  }
  assert.ok(!ids(m.items, 'lucia', [false]).has('8d2fbcf5'));
});

run('engine: clothing_ids', (m) => {
  const { items } = m;
  for (const who of ['lucia', 'jason']) {
    const all = ids(items, who, []), noStory = ids(items, who, [false]);
    const st = new Set([...all].filter((i) => CAT[i].tg.includes('story')));
    assert.deepEqual(noStory, new Set([...all].filter((i) => !st.has(i))));
    assert.ok(BIRD[who].every((h) => st.has(h)));
    assert.deepEqual(st, story(who));                                // every story garment of theirs, and only those
  }
  assert.deepEqual(items.clothing_choice(), items.clothing_choice(null, true));   // the default is unchanged
});

run('engine: unlock without story', (m) => {
  const { items, wardrobecheck: W } = m;
  const b = T.save({ lucia: T.own_outfit(), lucia_owned: T.OWN });
  const [out] = items.apply(b, items.clothing_choice(null, false));
  const have = W._have(out);
  for (const who of ['lucia', 'jason']) {
    const st = new Set([...story(who)].map((h) => parseInt(h, 16)));
    assert.ok(![...have[who]].some((i) => st.has(i)), who);           // no story garment was given
    assert.ok([...ids(items, who, [false])].every((h) => have[who].has(parseInt(h, 16))), who);
  }
  assert.equal(items.clothing_status(out).lucia.missing, story('lucia').size);
}, await T.load('items', 'wardrobecheck'));

test('Fresh Evidence gloves: in the catalogue, named', () => {
  const e = CAT['8c8642bf'];
  assert.deepEqual([e.k, e.l, e.c, e.s, e.cat, e.tg], ['clothing', 4, 'J', 'f5da1b9e', 'bags', ['gamedata', 'story']]);
  assert.ok(e.sn.includes('Fresh Evidence'));
  assert.ok(e.sn.includes('Not tested on a PS5'));
  assert.equal(GN.label(0x8c8642bf), 'Jason Blue Surgeon Gloves');
});
run('Fresh Evidence gloves: found', (m) => {
  assert.ok(ids(m.items, 'jason', []).has('8c8642bf'));
  assert.ok(!ids(m.items, 'lucia', []).has('8c8642bf'));
  assert.equal(m.equip.SLOT_NAME.get(0xf5da1b9e), 'slotid_wardrobe_gloves');
}, await T.load('items', 'equip'));
