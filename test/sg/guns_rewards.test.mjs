// Port of NotHGM/save-garage tests/test_guns_keep_rewards.py and tests/test_guns_finish_only.py (GPL-3.0, with the
// additional terms in NOTICE): the Guns tab keeps the reward weapons a character holds, offers the legendary kits, and
// gives the guns that came with only a finish the shop's standard kit, on synthetic saves only. Left out: the checks on
// the owner's 100% save, his PS5 test saves and decoded item database (paths on his machine), and the page and
// translation checks (the UI's). savedit.apply({guns: x}) waits for savedit.apply (todo); savedit.apply with items
// waits for items too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as gamekits from '../../lib/sg/gamekits.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import * as gunvariants from '../../lib/sg/gunvariants.mjs';
import { data } from '../../lib/sg/data.mjs';
import { loads } from '../../lib/sg/py.mjs';
import { CURSED, KNIFE, KNIFE_KS, LITTLE_FRIEND, MICRO, MICRO_KS, J as joaat, all_weapons, code, everything, gtest, hasRow, lib,
  make_save, needs, reward_save, sapply, rows_under, with_awards } from './gunsave.mjs';

const J = (x) => (typeof x === 'string' ? joaat(x) : x) >>> 0;
const hex = (x) => J(x).toString(16).padStart(8, '0');
const IC = () => data('itemcatalog');
const rowEq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const copyHeld = (h) => Object.fromEntries(Object.entries(h).map(([w, m]) => [w, new Map(m)]));
// guns.held_weapons as apply calls it, the second call (the check after the edit) changed by change(out)
function fakeHeld(change) {
  let calls = 0;
  return guns._patch({ held_weapons: (b) => { const out = guns.held_weapons(b); if (++calls === 2) change(out); return out; } });
}

// ---- KeepsRewards
test('Everything keeps the Little Friend and the Cursed Knife', () => {
  const b = reward_save();
  const before = guns.held_weapons(b);
  const [out, log] = guns.apply(b, everything(b));
  assert.ok(log.some((x) => x.label === 'Guns added (Lucia)'));
  const after = guns.held_weapons(out);
  for (const [who, rows] of Object.entries(before)) for (const [guid, row] of rows) assert.deepEqual(after[who].get(guid), row);
  const micro = rows_under(out, 'lucia', MICRO);
  assert.ok(hasRow(micro, [LITTLE_FRIEND, MICRO_KS, 1, false, []]));
  assert.ok(hasRow(micro, [0x71ce2f14, MICRO_KS, 1, true, []]));  // the kit in use stays the one in use
  assert.equal(micro.filter((r) => r[3]).length, 1);
  assert.ok(hasRow(rows_under(out, 'lucia', KNIFE), [CURSED, KNIFE_KS, 1, true, []]));
  const inv = fl.payload(new fl.Save(out).text(guns.SEC), guns.SEC)[guns.K_INVS][0];
  assert.equal(guns._view(inv, 'lucia').rows.filter((r) => r.list === 3 && r.item === J(MICRO)).length, 1);   // never a second micro SMG
});

gtest('Everything through savedit.apply', needs('savedit.apply'), async () => {
  const b = reward_save();
  const [out] = await sapply(b, { guns: everything(b) });
  assert.ok(hasRow(rows_under(out, 'lucia', MICRO), [LITTLE_FRIEND, MICRO_KS, 1, false, []]));
});

test('a lost kit is refused', () => {
  const before = guns.held_weapons(reward_save());
  const lost = copyHeld(before);
  const guid = [...lost.lucia].find(([, r]) => r[1] === LITTLE_FRIEND)[0];
  lost.lucia.delete(guid);
  let err = null;
  try { guns.check_kept(before, lost); } catch (e) { err = e; }
  assert.equal(err?.code, 'weapons_lost');
  assert.match(err.detail, /Little Friend/);
  const swapped = copyHeld(before);
  const g2 = [...swapped.lucia].find(([, r]) => r[1] === CURSED)[0];
  swapped.lucia.set(g2, [...swapped.lucia.get(g2).slice(0, 5), false]);   // unequipped: refused when strict
  assert.equal(code(() => guns.check_kept(before, swapped)), 'weapons_lost');
  guns.check_kept(before, swapped, false);
  assert.ok(code(() => guns.check_kept(before, {})));
});

test('apply refuses when its result loses a weapon', () => {
  const restore = fakeHeld((out) => { out.lucia = new Map([...out.lucia].filter(([, r]) => r[1] !== LITTLE_FRIEND)); });
  try {
    assert.equal(code(() => guns.apply(reward_save(), { variants: { lucia: 'all' } })), 'weapons_lost');
  } finally {
    restore();
  }
});

// ---- Legendary (1.53.1)
const chars = (b) => Object.fromEntries(guns.read(b).characters.map((c) => [c.key, c]));
const flags_changed = (before, after) => Object.fromEntries(Object.entries(before).map(([w, rows]) =>
  [w, [...rows].filter(([g, r]) => !after[w].get(g) || !rowEq(after[w].get(g), r)).map(([g, r]) => [g, r, after[w].get(g)])]));

test('legendary kits are on in this release', () => {
  assert.ok(guns.LEGENDARY_WORKING);
  assert.equal(guns.read(reward_save()).legendaryWorking, true);
  assert.deepEqual(guns.PS5_TESTED, new Map([[LITTLE_FRIEND, 'vyriith'], [0xb45b016e, 'vyriith']]));
});

test('legendary kits offered and owned', () => {
  const c = chars(reward_save());
  const lucia_owned = new Set(c.lucia.legendaryOwned.map((x) => x.id));
  assert.ok(lucia_owned.has('555e2464') && lucia_owned.has('b8c92e0f'));
  const jason = Object.fromEntries(c.jason.legendary.map((x) => [x.id, x]));
  assert.ok('555e2464' in jason);
  assert.ok(jason['555e2464'].withGun);                          // Jason has no micro SMG: it comes with one
  assert.ok(jason['555e2464'].rows > 1);
  assert.ok(jason.b8c92e0f.edition);
  assert.ok(!jason['555e2464'].edition);
  assert.ok(jason['555e2464'].ps5Tested);                        // tested on a PS5 by vyriith
  assert.ok(!jason['555e2464'].experimental);
  assert.ok(Object.entries(jason).filter(([k]) => k !== '555e2464' && k !== 'b45b016e').every(([, x]) => x.experimental && !x.ps5Tested));
});

test('a legendary kit is added equipped, with the gun', () => {
  const b = reward_save();
  const [out, log] = guns.apply(b, { legendary: { jason: ['555e2464', 'b8c92e0f'] } });
  const micro = rows_under(out, 'jason', MICRO);
  assert.ok(hasRow(micro, [LITTLE_FRIEND, MICRO_KS, 1, true, []]));   // in use: what makes it show on a PS5
  assert.equal(micro.filter((r) => r[3]).length, 1);              // the gun's own kit put away
  assert.ok(micro.length > 1);
  assert.ok(hasRow(rows_under(out, 'jason', KNIFE), [CURSED, KNIFE_KS, 1, true, []]));
  const entry = log.find((x) => x.legendary);
  assert.deepEqual([...entry.names].sort(), ['Cursed Knife', 'Little Friend W-10']);
  assert.ok(entry.equipped);
  const owned = new Set(chars(out).jason.legendaryOwned.map((x) => x.id));
  assert.ok(owned.has('555e2464') && owned.has('b8c92e0f'));
  const [again, log2] = guns.apply(out, { legendary: { jason: ['555e2464', 'b8c92e0f'] } });
  assert.equal(again, out);
  assert.deepEqual(log2.filter((x) => x.what === 'guns'), []);
});

test('in place of the kit in use, and nothing else', () => {
  // Lucia: the Chromium W-10 (0x38065d83) goes on in place of Tyrone's; only Tyrone's equipped flag changes of what she held
  const b = reward_save();
  const before = guns.held_weapons(b);
  const [out] = guns.apply(b, { legendary: { lucia: ['38065d83'] } });
  const micro = rows_under(out, 'lucia', MICRO);
  assert.ok(hasRow(micro, [0x38065d83, MICRO_KS, 1, true, []]));
  assert.ok(hasRow(micro, [0x71ce2f14, MICRO_KS, 1, false, []]));
  assert.ok(hasRow(micro, [LITTLE_FRIEND, MICRO_KS, 1, false, []]));
  assert.equal(micro.filter((r) => r[3]).length, 1);
  const changed = flags_changed(before, guns.held_weapons(out));
  assert.deepEqual(changed.jason, []);
  assert.equal(changed.lucia.length, 1);
  const [[, old, now]] = changed.lucia;
  assert.deepEqual([old[1], old[5], now[5]], [0x71ce2f14, true, false]);
  assert.deepEqual(old.slice(0, 5), now.slice(0, 5));
  assert.ok(hasRow(rows_under(out, 'lucia', KNIFE), [CURSED, KNIFE_KS, 1, true, []]));   // another gun's kit untouched
});

test('several for one gun: the last is in use', () => {
  const b = reward_save();
  let [out] = guns.apply(b, { legendary: { lucia: ['38065d83', '555e2464'] } });   // the Little Friend she has
  assert.ok(hasRow(rows_under(out, 'lucia', MICRO), [0x38065d83, MICRO_KS, 1, true, []]));
  [out] = guns.apply(b, { legendary: { jason: 'all' } });
  for (const gun of [MICRO, KNIFE]) assert.equal(rows_under(out, 'jason', gun).filter((r) => r[3]).length, 1, gun);
});

test('check_kept still refuses any other change', () => {
  const restore = fakeHeld((out) => {                             // the check after the edit sees the Cursed Knife put away as well
    const g = [...out.lucia].find(([, r]) => r[1] === CURSED)[0];
    out.lucia.set(g, [...out.lucia.get(g).slice(0, 5), false]);
  });
  try {
    assert.equal(code(() => guns.apply(reward_save(), { legendary: { lucia: ['38065d83'] } })), 'weapons_lost');
  } finally {
    restore();
  }
});

test('the award id where the save has AwardIds', () => {
  const b = with_awards(reward_save(), [0x11111111]);
  const [out] = guns.apply(b, { legendary: { jason: ['555e2464'] } });
  const invs = loads(new fl.Save(out).text(M.SEC_INV))[fl.CODE][fl.key(M.SEC_INV)][guns.K_INVS];
  const award = guns.STANDOUT.get(LITTLE_FRIEND)[0];
  assert.deepEqual(guns._award_ids(invs[1]), [[0x11111111, award], [1, 1]]);   // Jason's, once
  assert.deepEqual(guns._award_ids(invs[0]), [[0x11111111], [1]]);             // not Lucia's
  const [again] = guns.apply(out, { legendary: { jason: ['555e2464'] } });
  assert.equal(again, out);
  // a save without AwardIds: the kit is written, the award left out (not needed on a PS5)
  const [out2] = guns.apply(reward_save(), { legendary: { jason: ['555e2464'] } });
  assert.ok(hasRow(rows_under(out2, 'jason', MICRO), [LITTLE_FRIEND, MICRO_KS, 1, true, []]));
});

test('legendary: all, and refusals', () => {
  const b = reward_save();
  const [out] = guns.apply(b, { legendary: { lucia: 'all' } });
  assert.deepEqual(chars(out).lucia.legendary, []);
  assert.equal(code(() => guns.apply(b, { legendary: { lucia: ['12345678'] } })), 'not_offered');
  assert.ok(code(() => guns.apply(b, { legendary: { lucia: 'some' } })));
  assert.equal(code(() => guns.apply(b, { legendary: { jason: ['6e8770ba'] } })), 'not_offered');   // the award catalogue's gun disagrees
});

gtest('legendary through savedit.apply', needs('savedit.apply'), async () => {
  const [out] = await sapply(reward_save(), { guns: { legendary: { jason: ['555e2464'] } } });
  assert.ok(hasRow(rows_under(out, 'jason', MICRO), [LITTLE_FRIEND, MICRO_KS, 1, true, []]));
});

test('every legendary kit is a reward or ex-con kit in its gun\'s slot', () => {
  const L = guns.LEGENDARY_();
  assert.ok(L.has(LITTLE_FRIEND));
  assert.ok(L.has(CURSED));
  assert.ok(!L.has(0x6e8770ba));                                  // Soldier's Combat Knife: another gun's
  for (const [k, e] of L) {
    assert.equal(e.slot, gunvariants.KIT_SLOT[e.gun]);
    assert.ok(e.label);
    if (guns.STANDOUT.has(k)) assert.deepEqual(guns.STANDOUT.get(k).slice(1), [e.gun, e.slot]);
  }
});

// ---- test_guns_finish_only.py: guns that came with only a finish (1.53.0)
const SEVEN = {
  weaponspec_shotgun_auto_default: 'Kozlov KVGA-12',
  weaponspec_autorifle_bullpup_default: 'Hillinger Heathen',
  weaponspec_pistol_military_burst: 'Girardi ES18',
  weaponspec_revolver_heavy_default: 'Scorpio Akulus',
  weaponspec_shotgun_assault_default: 'Goodwin Comshot 12',
  weaponspec_sniper_heavy_default: 'Fairview FF-50',
  weaponspec_sniper_hunter_adv: 'Shrewsbury SMS-01',
};
const KOZLOV = 'weaponspec_shotgun_auto_default';
const cmp = (a, b) => (a[0] - b[0]) || (Number(a[1]) - Number(b[1]));

// [[kit, equipped, [[part, equipped]] sorted]] under the character's rows of that gun
function tree(b, who, spec) {
  const [, invs] = guns._inventories(new fl.Save(b).text(M.SEC_INV));
  const inv = invs[guns.NTH[who]];
  const v = guns._view(inv, who);
  const eq = guns._column(inv[M.K_MAIN][M.K_FLAG], true);
  const kids = (g) => v.rows.filter((r) => r.parent_guid === g);
  const out = [];
  for (const r of v.rows) {
    if (r.list === 3 && r.item === J(spec)) for (const k of kids(r.guid)) out.push([k.item, eq[k.pos], kids(k.guid).map((p) => [p.item, eq[p.pos]]).sort(cmp)]);
  }
  return out;
}
// Jason holding the Kozlov the way 1.40 to 1.53.0 added it: the Final Chapter kit equipped, nothing else
function old_shape_save() {
  const kozlov = [[-1, gamekits.FINISH_ONLY_BEFORE[J(KOZLOV)], gunvariants.KIT_SLOT[J(KOZLOV)], 1, true]];
  return make_save({ jason_w: [[J(KOZLOV), guns.OWNED_SLOT, 'container', 0, guns.INVENTORY_ID.jason, kozlov]], comp_weapons: all_weapons() });
}

test('the seven have the shop\'s kit', () => {
  for (const [spec, name] of Object.entries(SEVEN)) {
    const [kit, slot, parts] = guns.ALL_RECIPES[spec];
    assert.deepEqual([kit, slot, parts], gamekits.RECIPES[spec]);
    assert.equal(slot, gunvariants.KIT_SLOT[J(spec)], spec);      // the slot every kit of that gun sits in
    const cat = IC().ITEMS.find((e) => e.id === hex(kit));
    assert.equal(cat.b, 1, spec);                                  // the catalogue's base kit of that gun
    assert.ok(cat.g.includes(hex(spec)));
    assert.ok(!gunvariants.VARIANTS[J(spec)][1].includes(kit));   // not one of its finishes
    assert.ok(parts.length >= 5);
    assert.equal(new Set(parts.map(([, s]) => s)).size, parts.length);   // one part per slot
    assert.equal(gamekits.LABELS[J(spec)], name);
    assert.equal(guns._label(spec)[0], name);
    assert.equal(guns.rows_of(spec), 2 + parts.length);
    for (const who of ['lucia', 'jason']) assert.ok(guns.EXPERIMENTAL[who].includes(spec));
  }
});

test('the old recipe was the finish', () => {
  for (const spec of Object.keys(SEVEN)) {
    const old = gunvariants.RECIPES[spec];
    assert.deepEqual([J(old[0]), old[2]], [gamekits.FINISH_ONLY_BEFORE[J(spec)], []]);
  }
});

test('five match the catalogue', () => {
  // the catalogue took the same kit and parts from saves for five; for the ES18 and the SMS-01 it has an editor's rows
  for (const spec of Object.keys(SEVEN)) {
    const [kit, slot, parts] = gamekits.RECIPES[spec];
    const g = IC().GUNS[hex(spec)];
    assert.deepEqual([g.kit, g.ks], [hex(kit), hex(slot)]);
    const key = (xs) => xs.map((x) => x.join()).sort().join(';');
    const same = key(g.p) === key(parts.map(([a, s]) => [hex(a), hex(s)]));
    assert.equal(same, !['weaponspec_pistol_military_burst', 'weaponspec_sniper_hunter_adv'].includes(spec), spec);
  }
});

test('added like a bought gun', () => {
  const [out] = guns.apply(make_save({ comp_weapons: all_weapons() }), { experimental: { jason: Object.keys(SEVEN).map(hex) } });
  for (const spec of Object.keys(SEVEN)) {
    const [kit, , parts] = gamekits.RECIPES[spec];
    assert.deepEqual(tree(out, 'jason', spec), [[kit, true, parts.map(([p]) => [p, true]).sort(cmp)]], spec);
  }
  const c = guns.read(out).characters.find((x) => x.key === 'jason');
  assert.deepEqual(c.finishOnly, []);
  const owned = new Set(c.experimentalOwned.map((g) => g.id));
  for (const s of Object.keys(SEVEN)) assert.ok(owned.has(hex(s)), s);
});

test('every finish goes beside it, not in use', () => {
  const b = make_save({ comp_weapons: all_weapons() });
  const [out] = guns.apply(b, everything(b));                     // savedit.apply({guns}) is guns.apply here
  for (const who of ['lucia', 'jason']) {
    for (const spec of Object.keys(SEVEN)) {
      const kit = gamekits.RECIPES[spec][0];
      const t = tree(out, who, spec);
      assert.deepEqual(t.filter(([, on]) => on).map(([k]) => k), [kit], `${who} ${spec}`);   // the shop's kit is the one in use
      assert.ok(hasRow(t, [gamekits.FINISH_ONLY_BEFORE[J(spec)], false, []]), `${who} ${spec}`);
    }
  }
});

gtest('their parts fit now', needs('items', 'savedit.apply'), async () => {
  const b = make_save({ comp_weapons: all_weapons() });
  const add = [];
  for (const who of ['lucia', 'jason']) {
    for (const spec of Object.keys(SEVEN)) {
      const g = hex(spec);
      const factory = new Set(IC().GUNS[g].p.map((p) => p[0]));
      add.push(...IC().ITEMS.filter((e) => (e.g || []).includes(g) && ['attachment', 'camo', 'finish'].includes(e.k) && !factory.has(e.id)
        && e.c.includes(who === 'lucia' ? 'L' : 'J')).map((e) => ({ owner: who, item: e.id, gun: g })));
    }
  }
  assert.ok(add.length > 100);
  const [out, log] = await sapply(b, { guns: everything(b), items: { add } });
  assert.deepEqual(log.filter((x) => x.step === 'no_base_kit'), []);
  for (const x of add.slice(0, 20)) {
    const spec = Object.keys(SEVEN).find((s) => hex(s) === x.gun);
    const under = new Set(tree(out, x.owner, spec).filter(([, on]) => on).flatMap(([, , ps]) => ps.map(([p]) => p)));
    assert.ok(under.has(parseInt(x.item, 16)), JSON.stringify(x));
  }
});

test('a gun held the old way is named', () => {
  const b = old_shape_save();
  const c = guns.read(b).characters.find((x) => x.key === 'jason');
  assert.deepEqual(c.finishOnly.map((g) => [g.id, g.label, g.finish]), [['62315124', 'Kozlov KVGA-12', '79e5735b']]);
  assert.ok(!c.experimental.map((g) => g.id).includes('62315124'));   // held, so not offered again
  assert.ok(c.experimentalOwned.map((g) => g.id).includes('62315124'));
  assert.deepEqual(guns.read(b).characters.find((x) => x.key === 'lucia').finishOnly, []);
});

test('Everything leaves a gun held the old way as it is', () => {
  const b = old_shape_save();
  const before = guns.held_weapons(b);
  const [out] = guns.apply(b, everything(b));
  guns.check_kept(before, guns.held_weapons(out));               // strict: the row and its finish unchanged
  assert.deepEqual(tree(out, 'jason', KOZLOV), tree(b, 'jason', KOZLOV));
});
