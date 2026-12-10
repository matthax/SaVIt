// Port of NotHGM/save-garage tests/test_guns_copy_recipes.py (GPL-3.0, with the additional terms in NOTICE): guns'
// experimental recipes (game-written default parts) and copying a gun between Lucia and Jason, on synthetic saves only.
// savedit.apply({guns: x}) is guns.apply(b, x) here (savedit.apply comes later); the copyedits part waits for copyedits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as gundata from '../../lib/sg/gundata.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import * as savedit from '../../lib/sg/savedit_ammo.mjs';
import * as synth from './synth.mjs';
import { data } from '../../lib/sg/data.mjs';
import { J, TRUNK_SLOT, TOOL_SLOT, code, gtest, h, lib, make_save, needs } from './gunsave.mjs';

const hx = (sp) => fl.hexid(J(sp));

test('verified lists match the evidence strictly', () => {
  for (const sp of gundata.LUCIA) {
    const ev = gundata.EVIDENCE[sp];
    assert.ok(ev.startsWith('L ') || ev.includes('; L '), `${sp} in LUCIA without L evidence: ${ev}`);
  }
  for (const sp of gundata.JASON) {
    const ev = gundata.EVIDENCE[sp];
    assert.ok(ev.startsWith('J ') || ev.includes('; J '), `${sp} in JASON without J evidence: ${ev}`);
  }
  // cross-character verified guns appear in EXPERIMENTAL for the other character, never verified
  assert.ok(!gundata.LUCIA.includes('weaponspec_pistol_civilian_default'));
  assert.ok(gundata.EXPERIMENTAL.lucia.includes('weaponspec_pistol_civilian_default'));
  for (const thrown of ['weaponspec_thrown_grenade_default', 'weaponspec_thrown_bomb_default']) {
    assert.ok(!gundata.JASON.includes(thrown));
    assert.ok(gundata.EXPERIMENTAL.jason.includes(thrown));
  }
});

test('experimental recipes match the game catalogue only', () => {
  const itemcatalog = data('itemcatalog');
  assert.deepEqual(Object.keys(gundata.RECIPES).filter((k) => k in gundata.EXPERIMENTAL_RECIPES), []);
  assert.equal(Object.keys(gundata.EXPERIMENTAL_RECIPES).length, 23);
  for (const [sp, [kit, ks, mods]] of Object.entries(gundata.EXPERIMENTAL_RECIPES)) {
    const rec = itemcatalog.GUNS[fl.hexid(J(sp))];
    assert.equal(rec.src, 'game', sp);                              // never src == 'editor'
    assert.equal(h(kit), parseInt(rec.kit, 16), sp);
    assert.equal(h(ks), parseInt(rec.ks, 16), sp);
    assert.deepEqual(mods.map(([m, s]) => [h(m), h(s)]), rec.p.map(([p, s]) => [parseInt(p, 16), parseInt(s, 16)]), sp);
  }
});

const allComp = () => [...new Set([...Object.keys(gundata.ALL_RECIPES), ...Object.keys(gundata.THROWN)])].map(J);

test('a verified choice refuses experimental guns', () => {
  const b = make_save({ comp_weapons: allComp() });
  for (const bad of [{ lucia: [hx('weaponspec_autorifle_assault_default')] }, { lucia: [hx('weaponspec_pistol_civilian_default')] },
    { jason: [hx('weaponspec_thrown_grenade_default')] }]) {
    assert.equal(code(() => guns.apply(b, bad)), 'not_offered', JSON.stringify(bad));
  }
  // verified 'all' adds only verified guns
  const [out] = guns.apply(b, { lucia: 'all', jason: 'all' });
  const r = guns.read(out);
  assert.deepEqual(r.characters[0].offered, []);
  assert.deepEqual(r.characters[1].offered, []);
  assert.equal(r.characters[0].experimental.length, guns.EXPERIMENTAL.lucia.length);
  assert.equal(r.characters[1].experimental.length, guns.EXPERIMENTAL.jason.length);
});

test('experimental recipes apply, and again changes nothing', () => {
  const b = make_save({ comp_weapons: allComp() });
  const choice = { experimental: {
    lucia: [hx('weaponspec_autorifle_assault_default'), hx('weaponspec_pistol_civilian_default'), hx('weaponspec_pistol_fiftycal_default')],
    jason: [hx('weaponspec_thrown_grenade_default'), hx('weaponspec_tacrifle_sporting_default')] } };
  const [out, log] = guns.apply(b, choice);
  assert.deepEqual(log.map((x) => [x.character, x.to]), [['lucia', 3], ['jason', 2]]);
  // Jason received the grenade ammo row (5 grenades)
  const ammo = new Map(savedit.ammo(synth.sections(out)[M.SEC_INV]).map((a) => [`${a.inv},${a.type}`, a.value]));
  assert.equal(ammo.get('1,thrown_grenade'), 5);
  const [again, log2] = guns.apply(out, choice);
  assert.equal(again, out);
  assert.deepEqual(log2, []);
});

// Lucia: a custom multi-kit rifle (reward kit not equipped, no parts + the _001 kit equipped with custom parts), the frag
// grenade, a tool flashlight (under the root, left out), unarmed (left out), an unnamed weapon (left out). Jason: the
// Combat MG (NOT_OFFERED) with its kit and 2 parts, and a shotgun in the trunk or locker slot.
const RIFLE = J('weaponspec_autorifle_assault_default'), COMBATMG = J('weaponspec_heavy_combatmg_default'),
  SHOTGUN = J('weaponspec_shotgun_combat_default'), GRENADE = J('weaponspec_thrown_grenade_default'),
  FLASHLIGHT = J('weaponspec_tool_flashlight_default'), UNNAMED = 0x1cdd313e;
function copySave() {
  const lucia_tree = [[-1, J('weaponkit_autorifle_assault_reward_lpn_01'), 0x055baf0c, 1, false],
    [-1, J('weaponkit_autorifle_assault_001'), 0x055baf0c, 1, true],
    [1, J('weaponmod_autorifle_assault_barrel_regular_01'), 0xfa402287, 1, true],
    [1, J('weaponmod_autorifle_assault_sight_regular_01'), 0x2015fc8a, 1, true],
    [1, 0x12345678, 0x87654321, 1, false]];                       // an extra unequipped custom mod or camo, kept
  const lucia_w = [[RIFLE, guns.OWNED_SLOT, 'container', 0, guns.INVENTORY_ID.lucia, lucia_tree],
    [GRENADE, guns.UNOWNED_SLOT, 'container', guns.INVENTORY_ID.lucia, 0, []],
    [FLASHLIGHT, TOOL_SLOT, 'root', guns.INVENTORY_ID.lucia, 0, []],
    [guns.UNARMED, guns.OWNED_SLOT, 'container', 0, guns.INVENTORY_ID.lucia, []],
    [UNNAMED, guns.OWNED_SLOT, 'container', 0, guns.INVENTORY_ID.lucia, []]];
  const jason_mg_tree = [[-1, J('weaponkit_heavy_combatmg_001'), 0x1783a519, 1, true],
    [0, J('weaponmod_heavy_combatmg_barrel_regular_01'), 0x893952cc, 1, true],
    [0, J('weaponmod_heavy_combatmg_mag_regular_01'), 0x5bf461bd, 1, true]];
  const jason_sg_tree = [[-1, J('weaponkit_shotgun_combat_001'), J('slotid_weaponkit_shotgun_combat'), 1, true],
    [0, J('weaponmod_shotgun_combat_barrel_regular_01'), J('slotid_weaponmod_shotgun_combat_barrel'), 1, true]];
  const jason_w = [[COMBATMG, guns.OWNED_SLOT, 'container', 0, guns.INVENTORY_ID.jason, jason_mg_tree],
    [SHOTGUN, TRUNK_SLOT, 'container', 0xc0000103, 0, jason_sg_tree]];
  return make_save({ lucia_w, jason_w, lucia_ammo: [[J('ammo_thrown_grenade'), 5]], comp_weapons: [RIFLE, COMBATMG, SHOTGUN, GRENADE] });
}

test('copyable leaves out tools, unarmed and unnamed weapons', () => {
  const r = guns.read(copySave());
  const l_copy = Object.fromEntries(r.characters[0].copyable.map((x) => [x.id, x]));
  const j_copy = Object.fromEntries(r.characters[1].copyable.map((x) => [x.id, x]));
  assert.deepEqual(new Set(Object.keys(l_copy)), new Set([fl.hexid(COMBATMG), fl.hexid(SHOTGUN)]));
  assert.deepEqual(new Set(Object.keys(j_copy)), new Set([fl.hexid(RIFLE), fl.hexid(GRENADE)]));
  assert.equal(j_copy[fl.hexid(RIFLE)].parts, 3);
  assert.equal(j_copy[fl.hexid(RIFLE)].rows, 6);                  // weapon + 2 kits + 3 mods
  assert.equal(j_copy[fl.hexid(RIFLE)].from, 'lucia');
  assert.ok(j_copy[fl.hexid(RIFLE)].experimental);
  assert.equal(l_copy[fl.hexid(COMBATMG)].from, 'jason');
});

test('copying both ways keeps the custom tree and moves a stored gun to the owned slot', () => {
  const b = copySave();
  const [out, log] = guns.apply(b, { copy: { lucia: 'all', jason: 'all' } });
  assert.deepEqual(log.map((x) => [x.label, x.from, x.to]), [['Guns copied to Lucia', 'Jason', 2], ['Guns copied to Jason', 'Lucia', 2]]);
  const r = guns.read(out);
  assert.deepEqual(r.characters[0].copyable, []);
  assert.deepEqual(r.characters[1].copyable, []);
  // Jason's copied rifle kept both kits (the reward kit not equipped, the _001 kit equipped) and the unequipped custom mod
  const [, invs] = guns._inventories(synth.sections(out)[M.SEC_INV]);
  const jv = guns._view(invs[1], 'jason');
  const lv = guns._view(invs[0], 'lucia');
  const j_rifle = jv.rows.find((x) => x.list === 3 && x.item === RIFLE);
  assert.equal(j_rifle.slot, guns.OWNED_SLOT);
  const j_kits = jv.rows.filter((x) => x.parent_guid === j_rifle.guid);
  assert.equal(j_kits.length, 2);
  const m_flag = invs[1][M.K_MAIN][M.K_FLAG];
  assert.deepEqual(new Map(j_kits.map((x) => [x.item, m_flag[x.pos]])),
    new Map([[J('weaponkit_autorifle_assault_reward_lpn_01'), false], [J('weaponkit_autorifle_assault_001'), true]]));
  const std_kit = j_kits.find((x) => x.item === J('weaponkit_autorifle_assault_001'));
  const j_mods = jv.rows.filter((x) => x.parent_guid === std_kit.guid);
  assert.deepEqual(new Map(j_mods.map((x) => [x.item, m_flag[x.pos]])),
    new Map([[J('weaponmod_autorifle_assault_barrel_regular_01'), true], [J('weaponmod_autorifle_assault_sight_regular_01'), true], [0x12345678, false]]));
  // Lucia's copied locker shotgun is in the owned slot under her weapon container
  assert.equal(lv.rows.find((x) => x.list === 3 && x.item === SHOTGUN).slot, guns.OWNED_SLOT);
  const [again, log2] = guns.apply(out, { copy: { lucia: 'all', jason: 'all' } });
  assert.equal(again, out);
  assert.deepEqual(log2, []);
});

test('refusals: not carried, named twice, unknown key, item limit', () => {
  const b = copySave();
  // copying a gun the other character doesn't carry
  assert.equal(code(() => guns.apply(b, { copy: { jason: [hx('weaponspec_pistol_service_default')] } })), 'not_offered');
  // the same gun named in both copy and experimental for the same character
  assert.equal(code(() => guns.apply(b, { experimental: { jason: [fl.hexid(RIFLE)] }, copy: { jason: [fl.hexid(RIFLE)] } })), 'bad_request');
  assert.equal(code(() => guns.apply(b, { bogus: {} })), 'bad_request');
  const restore = guns._patch({ ITEM_MAX: guns.read(b).characters[1].items + 1, ITEM_HEADROOM: 0 });
  try {
    assert.equal(code(() => guns.apply(b, { copy: { jason: [fl.hexid(RIFLE)] } })), 'item_limit');
  } finally {
    restore();
  }
});

gtest('copyedits translates verified, experimental and copy picks between saves', needs('copyedits'), async () => {
  const copyedits = lib('copyedits');
  const b = copySave();
  const dst = make_save({ comp_weapons: [RIFLE, COMBATMG, SHOTGUN, GRENADE] });
  const edits = { guns: { lucia: [hx('weaponspec_pistol_service_default')], experimental: { jason: [fl.hexid(RIFLE)] },
    copy: { jason: [fl.hexid(RIFLE)] } } };                         // dst Lucia lacks the rifle: skipped, not_in_save
  const [copied, skipped] = await copyedits.translate(b, dst, edits);
  assert.deepEqual(copied.guns.lucia, [hx('weaponspec_pistol_service_default')]);
  assert.deepEqual(copied.guns.experimental.jason, [fl.hexid(RIFLE)]);
  assert.ok(!('copy' in copied.guns));
  assert.equal(skipped[0].why, 'not_in_save');
  assert.equal(copyedits.count(copied), 2);
  const [copied2, skipped2] = await copyedits.translate(b, b, { guns: { copy: { jason: 'all' }, experimental: { jason: 'all' } } });
  assert.deepEqual(skipped2, []);
  assert.deepEqual(copied2.guns.copy.jason.filter((x) => copied2.guns.experimental.jason.includes(x)), []);
});
