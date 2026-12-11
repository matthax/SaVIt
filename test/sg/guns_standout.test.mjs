// Port of NotHGM/save-garage tests/test_guns_standout.py and tests/test_gil_kalinga_194.py (GPL-3.0, with the
// additional terms in NOTICE): standout weapons written exactly the way the game's pickup writes them (vyriith's Xbox
// saves from just before and just after picking up Lyle's H&L .38, save-garage #156), and Gil's Kalinga .50 as a story
// standout weapon (GitHub #194), on synthetic saves only. Left out: the owner's game-written saves and his game file for
// the award generator (paths on his machine; the real-save checks in guns_real.test.mjs read SaVIt's saves instead), the
// generator's source, and the page and translation checks (the UI's). savedit.apply({guns: x}) and copyedits wait (todo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import * as weaponawards from '../../lib/sg/weaponawards.mjs';
import { data } from '../../lib/sg/data.mjs';
import {
  A, B, BASE_KIT, C, D, J, JASON_KIT, KS, LYLE, LYLE_AWARD, OTHER_AWARDS, REVOLVER, RIDE_FREE, RIDE_FREE_AWARD,
  awards, check_pickup, code, gtest, inventories, kit_rows, lib, make_save, needs, pickup_save, player, unlock_section,
  unlock_states, with_award_lists,
  sapply,
} from './gunsave.mjs';

const refused = (b, choice, why, detail = null) => {
  let err = null;
  try { guns.apply(b, choice); } catch (e) { err = e; }
  assert.ok(err instanceof fl.FeatureError, `${JSON.stringify(choice)} not refused`);
  assert.equal(err.code, why);
  if (detail) assert.ok(err.detail.includes(detail), err.detail);
};
const M3 = (entries) => new Map(entries);

test('Lyle\'s award, from the game\'s catalogue', () => {
  assert.deepEqual(weaponawards.AWARDS[LYLE], [LYLE_AWARD, REVOLVER, KS]);
  assert.equal(guns.STANDOUT.get(LYLE)[0], 0x4d6ecbbf);
});

test('every standout weapon has its own award', () => {
  const all = Object.entries(weaponawards.AWARDS);
  assert.equal(all.length, 66);                                    // 65 reward and ex-con kits, and Gil's Kalinga .50 (1.56.0)
  const ids = all.map(([, [a]]) => a);
  assert.equal(new Set(ids).size, ids.length);
  // each kit's name (save-garage's comment beside it) is a reward or ex-con kit, or Gil's: the item catalogue's name here
  const names = new Map(data('itemcatalog').ITEMS.map((e) => [parseInt(e.id, 16), e.n]));
  for (const [k] of all) {
    const name = names.get(Number(k));
    if (!name) continue;
    assert.match(name, /^weaponkit_.*_(reward|excon)_|^weaponkit_pistol_fiftycal_character_gil_01$/, Number(k).toString(16));
    assert.equal(J(name), Number(k));
  }
  assert.equal(guns.STANDOUT.size, all.length);                    // guns.STANDOUT is the table (a Map here)
  for (const [k, v] of all) assert.deepEqual(guns.STANDOUT.get(Number(k)), v);
});

test('vyriith\'s diff', () => {
  const b = pickup_save();
  const st = guns.read(b).standout;
  assert.deepEqual([st.active, st.problem, st.owned], ['jason', null, 0]);
  const lyle = st.weapons.find((w) => w.id === 'b45b016e');
  assert.deepEqual([lyle.state, lyle.label, lyle.award, lyle.gun, lyle.rows], ['ready', "Lyle's H&L .38", '4d6ecbbf', 'b0942fb7', 2]);
  const [out, log] = guns.apply(b, { standout: ['b45b016e'] });
  check_pickup(b, out, LYLE, LYLE_AWARD, KS, 'jason');
  assert.deepEqual(kit_rows(out, 'jason'), M3([[BASE_KIT, [KS, 1, false]], [JASON_KIT, [KS, 1, false]], [LYLE, [KS, 1, true]]]));
  assert.deepEqual(kit_rows(out, 'lucia'), M3([[BASE_KIT, [KS, 1, true]], [LYLE, [KS, 1, false]]]));
  assert.deepEqual(awards(inventories(out)[0]), [[...OTHER_AWARDS, LYLE_AWARD], [1, 1, 1, 1]]);
  assert.deepEqual(awards(inventories(out)[1]), [[...OTHER_AWARDS.slice(0, 2), LYLE_AWARD], [1, 1, 1]]);
  assert.equal(unlock_states(out).get(LYLE), 15);
  assert.equal(unlock_states(out).get(RIDE_FREE), 0);
  const entries = Object.fromEntries(log.filter((x) => x.standout).map((x) => [x.character, x]));
  assert.deepEqual(new Set(Object.keys(entries)), new Set(['lucia', 'jason']));
  assert.ok(entries.jason.equipped);
  assert.ok(!entries.lucia.equipped);
  assert.deepEqual(entries.lucia.names, ["Lyle's H&L .38"]);
  assert.equal(guns.read(out).standout.owned, 1);
});

test('standout: again changes nothing', () => {
  const [out] = guns.apply(pickup_save(), { standout: ['b45b016e'] });
  let [again, log] = guns.apply(out, { standout: ['b45b016e'] });
  assert.equal(again, out);
  assert.deepEqual(log, []);
  const [every] = guns.apply(out, { standout: 'all' });            // the other H&L .38 finishes
  [again, log] = guns.apply(every, { standout: 'all' });
  assert.equal(again, every);
  assert.deepEqual(log, []);
});

test('a save made as Lucia', () => {
  const b = pickup_save({ active: 'lucia' });
  const [out] = guns.apply(b, { standout: ['b45b016e'] });
  check_pickup(b, out, LYLE, LYLE_AWARD, KS, 'lucia');
  assert.deepEqual(kit_rows(out, 'lucia'), M3([[BASE_KIT, [KS, 1, false]], [LYLE, [KS, 1, true]]]));
  assert.deepEqual(kit_rows(out, 'jason').get(JASON_KIT), [KS, 1, true]);   // Jason's finish in use stays
  assert.deepEqual(kit_rows(out, 'jason').get(LYLE), [KS, 1, false]);
});

gtest('standout through savedit.apply', needs('savedit.apply'), async () => {
  const b = pickup_save();
  const [out] = await sapply(b, { guns: { standout: ['b45b016e'] } });
  check_pickup(b, out, LYLE, LYLE_AWARD, KS, 'jason');
});

test('an award is never written twice', () => {
  // Lucia already has the award (but not the kit): the row is added, the award isn't written again
  const b = pickup_save({ lucia_awards: [...OTHER_AWARDS, LYLE_AWARD] });
  const [out, log] = guns.apply(b, { standout: ['b45b016e'] });
  check_pickup(b, out, LYLE, LYLE_AWARD, KS, 'jason');
  assert.deepEqual(awards(inventories(out)[0]), [[...OTHER_AWARDS, LYLE_AWARD], [1, 1, 1, 1]]);
  assert.deepEqual(Object.fromEntries(log.filter((x) => x.standout).map((x) => [x.character, x.awards])), { lucia: 0, jason: 1 });
});

test('one character already has it', () => {
  // Lucia has the kit and the award: only Jason gets the row and the award
  const b = pickup_save({ lucia_awards: [LYLE_AWARD], lucia_kits: [[-1, LYLE, KS, 1, false]] });
  const [out, log] = guns.apply(b, { standout: ['b45b016e'] });
  check_pickup(b, out, LYLE, LYLE_AWARD, KS, 'jason');
  assert.deepEqual(new Set(log.filter((x) => x.standout).map((x) => x.character)), new Set(['jason']));
});

test('an empty award list', () => {
  const [out] = guns.apply(pickup_save({ jason_awards: [] }), { standout: ['b45b016e'] });
  assert.deepEqual(awards(inventories(out)[1]), [[LYLE_AWARD], [1]]);
});

test('two for one gun: the last is in use', () => {
  const [out] = guns.apply(pickup_save(), { standout: ['dd6a1fb3', 'b45b016e'] });
  const jason = kit_rows(out, 'jason');
  assert.equal([...jason.values()].filter((r) => r[2]).length, 1);
  assert.ok(jason.get(LYLE)[2]);                                  // picked up in turn: the last one is in use
  assert.ok(![...kit_rows(out, 'lucia')].some(([k, r]) => (k === LYLE || k === RIDE_FREE) && r[2]));
  for (const inv of inventories(out).slice(0, 2)) assert.deepEqual(awards(inv)[0].slice(-2), [RIDE_FREE_AWARD, LYLE_AWARD]);
  const [again] = guns.apply(out, { standout: ['b45b016e', 'dd6a1fb3'] });
  assert.equal(again, out);
});

test('all writes only the ready ones', () => {
  const b = pickup_save();
  const st = guns.read(b).standout;
  const ready = st.weapons.filter((w) => w.state === 'ready').map((w) => w.id).sort();
  assert.ok(ready.includes('b45b016e'));
  assert.ok(!ready.includes('555e2464'));                         // no W-10 for either
  const lf = st.weapons.find((w) => w.id === '555e2464');
  assert.deepEqual([lf.state, lf.needs], ['needs_gun', ['Lucia', 'Jason']]);
  const [out] = guns.apply(b, { standout: 'all' });
  assert.deepEqual(guns.read(out).standout.weapons.filter((w) => w.state === 'ready'), []);
  assert.equal(guns.read(out).standout.owned, ready.length);
  for (const inv of inventories(out).slice(0, 2)) {
    const [ids, cnt] = awards(inv);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids.length, cnt.length);
  }
});

test('refused: not a standout weapon, bad requests', () => {
  refused(pickup_save(), { standout: ['12345678'] }, 'not_offered');
  refused(pickup_save(), { standout: [fl.hexid(BASE_KIT)] }, 'not_offered');
  for (const bad of ['some', ['xyz'], [1], { jason: ['b45b016e'] }, 'b45b016e']) refused(pickup_save(), { standout: bad }, 'bad_request');
});

test('refused: the gun missing', () => {
  const b = pickup_save({ lucia_gun: false });
  const lyle = guns.read(b).standout.weapons.find((w) => w.id === 'b45b016e');
  assert.deepEqual([lyle.state, lyle.needs], ['needs_gun', ['Lucia']]);
  refused(b, { standout: ['b45b016e'] }, 'not_offered', 'Lucia');
  refused(pickup_save(), { standout: ['555e2464'] }, 'not_offered', 'W-10');
  const [out] = guns.apply(b, { standout: 'all' });               // nothing ready: nothing written
  assert.equal(out, b);
});

test('refused: no character in the save', () => {
  const b = pickup_save({ with_player: false });
  const st = guns.read(b).standout;
  assert.deepEqual([st.active, st.problem], [null, 'standout_character']);
  refused(b, { standout: ['b45b016e'] }, 'standout_character');
});

test('refused: a gun row with something else under it', () => {
  const b = pickup_save({ lucia_kits: [[-1, 0x12121212, 0x34343434, 1, false]] });
  assert.equal(guns.read(b).standout.weapons.find((w) => w.id === 'b45b016e').state, 'layout');
  refused(b, { standout: ['b45b016e'] }, 'not_offered');
});

test('refused: AwardIds not as the game writes them', () => {
  const s = new fl.Save(pickup_save());
  const t0 = s.text(M.SEC_INV);
  const t = t0.replace('"$0x1085b437":{"$content":"int_array","$data":[1,1]}', '"$0x1085b437":{"$content":"int_array","$data":[1]}');
  assert.notEqual(t, t0);
  s.set_text(M.SEC_INV, t);
  const bad = s.build();
  assert.equal(guns.read(bad).standout.problem, 'guns_layout');
  refused(bad, { standout: ['b45b016e'] }, 'guns_layout');
});

gtest('copyedits copies where ready', needs('copyedits'), () => {
  const copyedits = lib('copyedits');
  const skipped = [];
  assert.deepEqual(copyedits._guns(pickup_save(), { standout: ['b45b016e', '555e2464'] }, skipped), { standout: ['b45b016e'] });
  assert.deepEqual(skipped, [{ part: 'guns', label: 'Standout weapons', why: 'not_offered', count: 1 }]);
  assert.equal(copyedits.count({ guns: { standout: ['b45b016e', 'dd6a1fb3'] } }), 2);
});

// ---- test_gil_kalinga_194.py
const GIL = 0x64572c77, GIL_AWARD = 0xf02040be, KALINGA = 0x29eb8ae0, GKS = 0xe21f83c8;
const GIL_BASE = J('weaponkit_pistol_fiftycal_001');              // 0xf953c2db, the shop's kit (gundata)

// both characters with the Kalinga .50 and its shop kit in use, AwardIds with other awards, the unlock lists with Gil's
// kit at 0, and PlayerPed naming the character the save was made as
function kalinga_save({ active = 'lucia', lucia_gun = true, jason_gun = true } = {}) {
  const w = (who) => [[KALINGA, guns.OWNED_SLOT, 'container', 0, guns.INVENTORY_ID[who], [[-1, GIL_BASE, GKS, 1, true]]]];
  const b = make_save({ lucia_w: lucia_gun ? w('lucia') : [], jason_w: jason_gun ? w('jason') : [],
    comp_weapons: [J('weaponspec_pistol_fiftycal_default'), GIL_BASE] });
  return with_award_lists(b, [OTHER_AWARDS, OTHER_AWARDS.slice(0, 2)], [[A, unlock_section(A, 0, [[0x11111111, 15], [GIL, 0]])],
    [B, unlock_section(B, 1, [[0x33333333, 9]])], [C, unlock_section(C, 2, [])], [D, unlock_section(D, 3, [])], ...player(fl.joaat(`player_${active}`))]);
}

test('Gil\'s award, from the game\'s catalogue', () => {
  assert.deepEqual(weaponawards.AWARDS[GIL], [GIL_AWARD, KALINGA, GKS]);
  assert.deepEqual(guns.STORY_STANDOUT, new Set([GIL]));
  assert.ok([...guns.STORY_STANDOUT].every((k) => weaponawards.AWARDS.has(k)));
  assert.equal(J('weaponkit_pistol_fiftycal_character_gil_01'), GIL);
  assert.ok(!guns.LEGENDARY_().has(GIL));                         // the per-character legendary list stays the reward/ex-con ones
});

test('read lists Gil\'s Kalinga as a story weapon', () => {
  const st = guns.read(kalinga_save()).standout;
  assert.deepEqual([st.active, st.problem], ['lucia', null]);
  const g = st.weapons.find((w) => w.id === '64572c77');
  assert.deepEqual([g.state, g.label, g.award, g.gun, g.story, g.rows], ['ready', "Gil's Kalinga .50", 'f02040be', '29eb8ae0', true, 2]);
  assert.ok(!st.weapons.some((w) => w.story && w.id !== '64572c77'));
});

test('Gil\'s Kalinga written as a pickup for both', () => {
  const b = kalinga_save({ active: 'lucia' });
  const [out] = guns.apply(b, { standout: ['64572c77'] });
  check_pickup(b, out, GIL, GIL_AWARD, GKS, 'lucia');
  assert.deepEqual(kit_rows(out, 'lucia', KALINGA), M3([[GIL_BASE, [GKS, 1, false]], [GIL, [GKS, 1, true]]]));
  assert.deepEqual(kit_rows(out, 'jason', KALINGA), M3([[GIL_BASE, [GKS, 1, true]], [GIL, [GKS, 1, false]]]));
  assert.deepEqual(awards(inventories(out)[0]), [[...OTHER_AWARDS, GIL_AWARD], [1, 1, 1, 1]]);
  assert.deepEqual(awards(inventories(out)[1]), [[...OTHER_AWARDS.slice(0, 2), GIL_AWARD], [1, 1, 1]]);
  assert.equal(unlock_states(out).get(GIL), 15);
  const st = guns.read(out).standout;
  assert.equal(st.owned, 1);
  assert.ok(!st.weapons.map((w) => w.id).includes('64572c77'));
  const [again] = guns.apply(out, { standout: ['64572c77'] });
  assert.equal(again, out);                                        // owned: nothing written twice
});

test('Gil\'s Kalinga needs the gun first', () => {
  const g = guns.read(kalinga_save({ lucia_gun: false })).standout.weapons.find((w) => w.id === '64572c77');
  assert.deepEqual([g.state, g.needs], ['needs_gun', ['Lucia']]);
  assert.equal(code(() => guns.apply(kalinga_save({ lucia_gun: false }), { standout: ['64572c77'] })), 'not_offered');
});
