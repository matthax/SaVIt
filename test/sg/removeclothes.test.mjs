// Port of NotHGM/save-garage tests/test_remove_clothing.py (GPL-3.0, with the additional terms in NOTICE): remove owned
// clothing (1.52.0, issue #129, removeclothes, edit 'removeClothing'): on the small synthetic save of outfits.test.mjs,
// picked garments or all of them come out of the wardrobe; story garments, worn ones and ones a saved outfit holds are
// never offered and a pick of one is refused with nothing written; a second run changes nothing. 1.53.0: the Mud Club
// merch stall's 44 story garments (catalogue "shop") are offered and removed, every other story garment is still kept
// with a plain reason. Plus a read-only check on the real saves on this computer (test/sg/real.mjs).
//
// savedit.apply({'removeClothing': X}) is removeclothes.apply(X), the one step savedit.apply runs for it. Left out: Wiring,
// which reads or runs save-garage's own app.py and ui/app.js; SaVIt's page and server are its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as synth from './synth.mjs';
import * as T from './wardrobesynth.mjs';
import { realSaves } from './real.mjs';

const L = await T.load('removeclothes', 'outfits', 'items', 'guns');
const run = (name, fn, todo = L.todo) => test(name, { todo: todo || false }, (t) => (todo ? undefined : fn(L.mods, t)));
const CATALOG = data('itemcatalog').ITEMS;
const hex = (x) => fl.hexid(x);

function lucia_garments(items, n, story = false) {
  return CATALOG.filter((e) => e.l === 4 && e.c.includes('L') && e.tg.includes('story') === story && !items.VEST_GARMENTS.has(parseInt(e.id, 16)))
    .slice(0, n).map((e) => e.id);
}
// The Mud Club stall's garments the catalogue offers this character.
function stall(items, who, n = null) {
  const out = CATALOG.filter((e) => e.shop === 'mudstall' && e.c.includes(items.WHO_CODE[who])).map((e) => e.id);
  return n === null ? out : out.slice(0, n);
}
// Story garments the story gives (not sold), for this character.
function given_story(items, who, n) {
  return CATALOG.filter((e) => e.l === 4 && e.c.includes(items.WHO_CODE[who]) && e.tg.includes('story') && !e.shop
    && !items.VEST_GARMENTS.has(parseInt(e.id, 16))).slice(0, n).map((e) => e.id);
}
// b with the character's wardrobe row of item worn (its EquippedFlags entry true).
function wear({ items, guns }, b, who, item) {
  const s = new fl.Save(b);
  const t = s.text(M.SEC_INV);
  const [, invs] = guns._inventories(t);
  const nth = items.NTH[who];
  const v = guns._view(invs[nth], who);
  const row = v.rows.find((r) => r.list === 4 && hex(r.item) === item);
  const flags = items._column(invs[nth][items.K_WARDROBE][items.F]).map(() => false);
  flags[row.pos] = true;
  const old = `"${items.F}":[${flags.map(() => 'false').join(',')}]`;
  const nw = `"${items.F}":[${flags.map((f) => (f ? 'true' : 'false')).join(',')}]`;
  let start = 0;
  for (let k = 0; k <= nth; k++) start = t.indexOf(items.K_WARDROBE, start) + 1;   // the nth character's wardrobe list
  const i = t.indexOf(old, start - 1);
  s.set_text(M.SEC_INV, t.slice(0, i) + nw + t.slice(i + old.length));
  return s.build();
}
function owned({ items, guns }, b, who) {
  const [, invs] = guns._inventories(new fl.Save(b).text(M.SEC_INV));
  const v = guns._view(invs[items.NTH[who]], who);
  return new Set(v.rows.filter((r) => r.list === 4).map((r) => hex(r.item)));
}
const set = (...xs) => new Set(xs.flat());
const err = (fn) => T.code(fn);

// ---------------------------------------------------------------- RemoveClothing
function plainSave(mods) {
  const plain = lucia_garments(mods.items, 4), story = lucia_garments(mods.items, 1, true);
  return [plain, story, T.save({ lucia: T.own_outfit(), lucia_owned: [...T.OWN, ...plain, ...story] })];
}

run('status offers only plain garments', (mods) => {
  const { removeclothes: R } = mods;
  const [plain, , b] = plainSave(mods);
  const st = R.status(b).lucia;
  assert.deepEqual(new Set(st.items), new Set(plain));
  assert.equal(st.kept.story, 1);
  assert.equal(st.kept.outfit, 2);                                               // T.OWN: in Lucia's own saved outfit
  assert.equal(R.status(b).jason.count, 0);
  assert.ok(!('keptItems' in st));
});

run('remove some', (mods) => {
  const { removeclothes: R } = mods;
  const [plain, story, b] = plainSave(mods);
  const [b2, log] = R.apply(b, { remove: [{ owner: 'lucia', item: plain[0] }, { owner: 'lucia', item: plain[1] }] });
  assert.deepEqual(owned(mods, b2, 'lucia'), set(T.OWN, plain.slice(2), story));
  assert.equal(log[0].to, 2);
  assert.deepEqual([log[0].label, log[0].removed, log[0].rows, log[0].bytes], ['Clothing removed (Lucia)', { clothing: 2 }, 2, b2.length - b.length]);
  T.same(assert, R.apply(b2, { remove: [{ owner: 'lucia', item: plain[0] }] }), b2);   // gone already
});

run('remove all keeps story and outfit garments', (mods) => {
  const { removeclothes: R } = mods;
  const [, story, b] = plainSave(mods);
  const [b2] = R.apply(b, { all: ['lucia'] });
  assert.deepEqual(owned(mods, b2, 'lucia'), set(T.OWN, story));
  assert.equal(R.status(b2).lucia.count, 0);
  T.same(assert, R.apply(b2, { all: ['lucia'] }), b2);                          // a second run changes nothing
});

run('refusals write nothing', (mods) => {
  const { removeclothes: R } = mods;
  const [, story, b] = plainSave(mods);
  for (const item of [...story, ...T.OWN]) assert.equal(err(() => R.apply(b, { remove: [{ owner: 'lucia', item }] })), 'not_offered', item);
  for (const bad of [{}, { remove: 'x' }, { all: ['bob'] }, { remove: [{ owner: 'lucia' }] }, { other: 1 }, { remove: [{ owner: 'lucia', item: 'zz' }] }]) {
    assert.equal(err(() => R.apply(b, bad)), 'bad_request', JSON.stringify(bad));
  }
});

run('a worn garment is kept', (mods) => {
  const { removeclothes: R } = mods;
  const [plain, , b0] = plainSave(mods);
  const b = wear(mods, b0, 'lucia', plain[0]);                                  // put the first plain garment on
  const st = R.status(b).lucia;
  assert.ok(!st.items.includes(plain[0]));
  assert.equal(st.kept.worn, 1);
  assert.equal(err(() => R.apply(b, { remove: [{ owner: 'lucia', item: plain[0] }] })), 'not_offered');
  const [b2] = R.apply(b, { all: ['lucia'] });
  assert.ok(owned(mods, b2, 'lucia').has(plain[0]));
});

run('through the edit, and back with the Wardrobe add', (mods) => {
  const { removeclothes: R, items } = mods;
  const [plain, story, b] = plainSave(mods);
  const [b2, log] = R.apply(b, { all: ['lucia'] });                             // savedit.apply({'removeClothing': ...})
  assert.deepEqual(owned(mods, b2, 'lucia'), set(T.OWN, story));
  assert.ok(log.some((e) => e.label === 'Clothing removed (Lucia)'));
  // the removed garments can be added again
  const [b3] = items.apply(b2, { add: plain.map((i) => ({ owner: 'lucia', item: i })) });
  assert.deepEqual(owned(mods, b3, 'lucia'), set(T.OWN, plain, story));
});

// ---------------------------------------------------------------- MudStall
// 1.53.0, issue #129: in 1.52.0 every garment tagged story was kept, the Mud Club stall's 44 among them. They are story
// garments the story only sells: removable now.
run('the catalogue marks the stall and only it', (mods) => {
  const { removeclothes: R, items } = mods;
  const shop = CATALOG.filter((e) => e.shop);
  assert.equal(shop.length, 44);
  assert.deepEqual([stall(items, 'lucia').length, stall(items, 'jason').length], [23, 21]);
  for (const e of shop) {
    assert.equal(e.shop, 'mudstall');
    assert.ok(e.tg.includes('story'));
    assert.ok(e.sn.includes('Mud Club merch stall'));
    assert.equal(R.story_kept(parseInt(e.id, 16)), false);
  }
  const given = CATALOG.filter((e) => 'sn' in e && !e.shop);
  assert.equal(given.length, 191 - 44);
  assert.ok(given.every((e) => R.story_kept(parseInt(e.id, 16))));
  assert.ok(R.story_kept(parseInt(given_story(items, 'lucia', 1)[0], 16)));
  assert.equal(R.story_kept(parseInt(lucia_garments(items, 1)[0], 16)), false); // not story at all
});

function mudSave({ items }) {
  const mud = { lucia: stall(items, 'lucia'), jason: stall(items, 'jason') };
  const given = { lucia: given_story(items, 'lucia', 2), jason: given_story(items, 'jason', 2) };
  const b = T.save({ lucia: T.own_outfit(), lucia_owned: [...T.OWN, ...mud.lucia, ...given.lucia], jason_owned: [...mud.jason, ...given.jason] });
  return [mud, given, b];
}

run('status offers the stall and keeps given story', (mods) => {
  const [mud, , b] = mudSave(mods);
  const st = mods.removeclothes.status(b);
  for (const who of ['lucia', 'jason']) {
    assert.deepEqual(new Set(st[who].items), new Set(mud[who]), who);
    assert.deepEqual(st[who].shop, { mudstall: [...mud[who]].sort() }, who);
    assert.equal(st[who].kept.story, 2, who);
  }
  assert.equal(st.lucia.kept.outfit, 2);
});

run('remove the stall, both characters', (mods) => {
  const { removeclothes: R } = mods;
  const [mud, given, b] = mudSave(mods);
  const picks = ['lucia', 'jason'].flatMap((w) => mud[w].map((i) => ({ owner: w, item: i })));
  const [b2, log] = R.apply(b, { remove: picks });
  assert.deepEqual(owned(mods, b2, 'lucia'), set(T.OWN, given.lucia));
  assert.deepEqual(owned(mods, b2, 'jason'), set(given.jason));
  assert.deepEqual(Object.fromEntries(log.map((e) => [e.character, e.to])), { lucia: 23, jason: 21 });
  assert.deepEqual(log.map((e) => e.character), ['jason', 'lucia']);           // sorted by character, as save-garage logs them
  assert.deepEqual(R.status(b2).lucia.shop, {});
  T.same(assert, R.apply(b2, { remove: picks }), b2);                           // gone already: nothing to do
});

run('remove all takes the stall, not given story', (mods) => {
  const [, given, b] = mudSave(mods);
  const [b2] = mods.removeclothes.apply(b, { all: ['lucia', 'jason'] });
  assert.deepEqual(owned(mods, b2, 'lucia'), set(T.OWN, given.lucia));
  assert.deepEqual(owned(mods, b2, 'jason'), set(given.jason));
});

run('given story is refused with the reason', (mods) => {
  const { removeclothes: R } = mods;
  const [mud, given, b] = mudSave(mods);
  for (const who of ['lucia', 'jason']) {
    const r = T.refusal(() => R.apply(b, { remove: [{ owner: who, item: given[who][0] }] }));
    assert.ok(r, 'a story garment the story gives was removed');
    assert.equal(r[0], 'not_offered');
    assert.ok(r[1].includes('the story gives it'), r[1]);
  }
  // one refused pick in a list writes nothing, the stall's picks with it
  assert.equal(err(() => R.apply(b, { remove: [{ owner: 'lucia', item: mud.lucia[0] }, { owner: 'lucia', item: given.lucia[0] }] })), 'not_offered');
});

run('a worn stall garment is still kept', (mods) => {
  const { removeclothes: R } = mods;
  const [mud, , b0] = mudSave(mods);
  const b = wear(mods, b0, 'jason', mud.jason[0]);
  const st = R.status(b).jason;
  assert.ok(!st.items.includes(mud.jason[0]));
  assert.ok(!st.shop.mudstall.includes(mud.jason[0]));
  assert.equal(st.kept.worn, 1);
  assert.equal(err(() => R.apply(b, { remove: [{ owner: 'jason', item: mud.jason[0] }] })), 'not_offered');
});

run('the stall through the edit and back', (mods) => {
  const { removeclothes: R, items } = mods;
  const [mud, , b] = mudSave(mods);
  const [b2, log] = R.apply(b, { remove: mud.lucia.map((i) => ({ owner: 'lucia', item: i })) });
  assert.ok(log.some((e) => e.label === 'Clothing removed (Lucia)'));
  assert.equal([...owned(mods, b2, 'lucia')].filter((x) => mud.lucia.includes(x)).length, 0);
  const [b3] = items.apply(b2, { add: mud.lucia.map((i) => ({ owner: 'lucia', item: i })) });
  assert.deepEqual(owned(mods, b3, 'lucia'), owned(mods, b, 'lucia'));
});

test("wiring: the API and the page", { skip: "save-garage's app.py and ui/app.js; SaVIt's server and page are their own" }, () => {});

// ---------------------------------------------------------------- the real saves on this computer (read only)
run('real saves: status works on every save, and removing leaves only the inventory changed', ({ removeclothes: R }, t) => {
  const saves = realSaves();
  if (!saves.length) return t.skip('no real saves on this computer');
  for (const { slot, jsav } of saves) {
    const st = R.status(jsav);
    assert.doesNotThrow(() => JSON.stringify(st), slot);
    assert.deepEqual(Object.keys(st).sort(), ['jason', 'lucia'], slot);
    const who = ['lucia', 'jason'].filter((w) => !st[w].problem && st[w].count > 0);
    if (!who.length) continue;
    const [out, log] = R.apply(jsav, { all: who });
    assert.ok(log.length, slot);
    const s0 = synth.sections(jsav), s1 = synth.sections(out);
    for (const [k, v] of Object.entries(s0)) if (Number(k) !== M.SEC_INV) assert.equal(s1[k], v, `${slot} section ${hex(Number(k))}`);
    assert.doesNotThrow(() => JSON.parse(new fl.Save(out).text(M.SEC_INV)), slot);
    for (const w of who) assert.equal(R.status(out)[w].count, 0, `${slot} ${w}`);
    T.same(assert, R.apply(out, { all: who }), out, slot);
  }
});
