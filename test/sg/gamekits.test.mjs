// Port of NotHGM/save-garage tests/test_gamekits.py, the engine part of tests/test_guns_experimental_switch.py and the
// guns part of tests/test_not_offered.py (GPL-3.0, with the additional terms in NOTICE): the Hillinger M306 TMR's shop
// kit (lib/sg/gamekits.mjs), where added guns go (the car's trunk), and the guns refusal naming the weapon. Left out:
// the check against the owner's decoded item database, and the page's switch, line and translations (the UI's).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as gamekits from '../../lib/sg/gamekits.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import * as gunvariants from '../../lib/sg/gunvariants.mjs';
import { J as joaat, all_weapons, make_save } from './gunsave.mjs';

const J = (x) => (typeof x === 'string' ? joaat(x) : x) >>> 0;
const TMR = 'weaponspec_tacrifle_marksman_adv';

test('the names are the hashes', () => {
  assert.equal(J(TMR), 0xcf339c0d);
  for (const [name, h] of Object.entries(gamekits.HASHES)) assert.equal(J(name), h, name);
  const [, slot, parts] = gamekits.RECIPES[TMR];
  assert.equal(J(slot), gunvariants.KIT_SLOT[0xcf339c0d]);      // the kit slot every TMR kit sits in
  assert.equal(parts.length, 10);
  assert.equal(new Set(parts.map(([, s]) => J(s))).size, 10);   // one part per slot
});

test('it replaces the reward finish', () => {
  assert.deepEqual(guns.ALL_RECIPES[TMR], gamekits.RECIPES[TMR]);
  assert.ok(!gunvariants.VARIANTS[0xcf339c0d][1].includes(J(guns.ALL_RECIPES[TMR][0])));   // not the Black Eagle finish
  for (const who of ['lucia', 'jason']) {
    assert.ok(guns.EXPERIMENTAL[who].includes(TMR));
    assert.ok(!guns.OFFERED[who].includes(TMR));
  }
  assert.equal(guns.rows_of(TMR), 12);
});

test('the game\'s name', () => {
  const [label, kind] = guns._label(TMR);
  assert.equal(label, 'Hillinger M306 TMR');
  assert.ok(kind.startsWith('Marksman'));
});

test('the TMR is written like any gun', () => {
  const [out, log] = guns.apply(make_save({ comp_weapons: all_weapons() }), { experimental: { lucia: ['cf339c0d'] } });
  const entry = log.find((x) => x.what === 'guns');
  assert.deepEqual([entry.names, entry.rows], [['Hillinger M306 TMR'], 12]);
  const c = guns.read(out).characters.find((x) => x.key === 'lucia');
  assert.ok(c.experimentalOwned.map((g) => g.id).includes('cf339c0d'));
});

test('read says where added guns go', () => {
  const G = guns.read(make_save());
  assert.equal(G.addWorking, true);
  assert.equal(G.addedTo, 'trunk');
});

test('written stored, thrown weapons carried', () => {
  // a gun lands stored (Locations 0, no attach point), where the game keeps a bought one: the car's trunk; nothing is
  // written carried but the thrown weapons, which the game writes carried and which showed in the wheel
  const b = make_save();
  const c = Object.fromEntries(guns.read(b).characters.map((x) => [x.key, x]));
  const picks = Object.fromEntries(['lucia', 'jason'].map((who) => [who, c[who].offered.map((g) => g.id)]));
  const [out] = guns.apply(b, picks);
  const [, invs] = guns._inventories(new fl.Save(out).text(guns.SEC));
  let seen = 0;
  for (const [who, , nth] of guns.CHARACTERS) {
    const inv = invs[nth];
    const v = guns._view(inv, who);
    const col = (k) => guns._column(inv[guns.K_WEAPONS][k], false);
    for (const r of v.rows) {
      if (r.list !== 3) continue;
      seen += 1;
      const at = col(guns.ATTACH)[r.pos], loc = col(guns.LOCATIONS)[r.pos], src = col(guns.SOURCES)[r.pos];
      if (r.slot === guns.UNOWNED_SLOT) assert.deepEqual([at, loc, src], [0xffffffff, guns.INVENTORY_ID[who], 0]);
      else assert.deepEqual([at, loc, src], [0xffffffff, 0, guns.INVENTORY_ID[who]]);
    }
  }
  assert.ok(seen > 10);
});

test('the guns refusal names the weapon (test_not_offered)', () => {
  let err = null;
  try { guns._parse_specs(['0x12345678'], []); } catch (e) { err = e; }
  assert.ok(err instanceof fl.FeatureError);
  assert.deepEqual([err.code, err.detail], ['not_offered', 'Weapon 0x12345678 is not offered here']);
  assert.ok(guns._what(0xacbf3e81).includes("'Hillinger M306'"));
});
