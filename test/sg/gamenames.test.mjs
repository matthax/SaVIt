// Port of NotHGM/save-garage tests/test_gamenames.py (GPL-3.0, with the additional terms in NOTICE): the game's own names
// (lib/sg/gamenames.mjs), the names reaching the page, and the table staying DISPLAY ONLY. Left out: the checks against
// the owner's game files and his generator (tools/gen_gamenames.py); tests/test_oe_code_placeholder.py checks the page's
// placeholder (the UI's).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as GA from '../../lib/sg/gamenames.mjs';
import { data } from '../../lib/sg/data.mjs';
import { gtest, lib, needs } from './gunsave.mjs';

const IC = () => data('itemcatalog');

test('the table\'s shape', () => {
  const entries = Object.entries(GA.ITEMS);
  assert.ok(entries.length > 5000);
  for (const [h, [name, variant]] of entries) {
    assert.match(h, /^[0-9a-f]{8}$/);
    assert.ok(name && name.trim() === name, h);
    assert.notEqual(variant, name, h);
    for (const t of [name, variant || '']) {
      assert.ok(!t.includes('—'), h);                         // no em dash
      assert.ok(!t.includes('~'), h);                              // the game's markup is applied
    }
  }
  assert.deepEqual(Object.entries(GA.VEHICLES), [['ac0ebe9c', 'Bus']]);   // bus2_frag, whose Garage label was its model name
});

test('the link gives the catalogue\'s own game text', () => {
  const both = IC().ITEMS.filter((e) => e.t && GA.ITEMS.has(e.id));
  assert.ok(both.length > 300);
  for (const e of both) assert.equal(GA.text(e.id), e.t, e.id);
});

test('some names', () => {
  assert.deepEqual(GA.ITEMS['0db60faf'], ['Pajama T-Shirt', 'Cream Bunny Print']);   // Lucia's bunny pyjamas top
  assert.equal(GA.text(0x0db60faf), 'Pajama T-Shirt (Cream Bunny Print)');
  assert.equal(GA.text('57df654f'), 'Shovel');                    // weaponspec_melee_shovel_02a
  assert.equal(GA.text('5ddf8e20'), 'Hauners H-AT');              // weaponspec_launched_rpg_homing
  assert.equal(GA.text('03ce65e0'), 'Open Casket 10s Sport Rims'); // "10~case_lower~s~case_end~"
  assert.equal(GA.text(0x12345678), null);
  assert.equal(GA.vehicle(0xac0ebe9c), 'Bus');
});

gtest('garments carry the game\'s names', needs('items', 'garmentnames'), () => {
  const items = lib('items'), GN = lib('garmentnames');
  const gear = items.GEAR_KINDS instanceof Set ? items.GEAR_KINDS : new Set(items.GEAR_KINDS);
  const game = IC().ITEMS.filter((e) => !gear.has(e.k) && GN.parts(e.id)[4] === 'game');
  assert.ok(game.length > 4400);
  assert.equal(GN.label('0db60faf'), 'Pajama T-Shirt (Cream Bunny Print), style 35, colour 24');
  for (const e of game) {
    if (!e.t && GA.text(e.id)) {
      const p = GN.parts(e.id)[0], t = GA.text(e.id);
      assert.ok(p === t || p.startsWith(`${t.slice(0, -1)}, `), e.id);   // or a tested note added
    }
  }
});

gtest('the compendium, hash names and the garage', needs('hashnames', 'garage'), () => {
  const compendium = lib('compendium'), hashnames = lib('hashnames'), garage = lib('garage');
  const weapons = new Map(compendium.CANDIDATES[compendium.T_WEAPONS].map((c) => [c.hash, c]));
  assert.equal(weapons.get(0xed6e6008).label, 'Machete');         // weaponspec_melee_machete_default
  assert.equal(weapons.get(0x1cdd313e).label, 'Hillinger Heathen');
  const cars = new Map(compendium.CANDIDATES[compendium.T_VEHICLES].map((c) => [c.hash, c]));
  assert.equal(cars.get(fl.joaat('bus2_frag')).label, 'Bus');
  assert.equal(hashnames.lookup(0x03ce65e0).text, 'Open Casket 10s Sport Rims (vehiclemod_rim_uni_10_sports_006)');
  assert.equal(garage.model_label(fl.joaat('bus2_frag')), 'Bus');
});

test('only page views read the table', () => {
  // save-garage's readers (items, compendium, hashnames, garage, storyhair: name() only); the ports read it the same way
  const READERS = new Set(['items.mjs', 'compendium.mjs', 'hashnames.mjs', 'garage.mjs', 'storyhair.mjs']);
  const dir = new URL('../../lib/sg/', import.meta.url);
  const readers = fs.readdirSync(dir).filter((f) => f.endsWith('.mjs') && f !== 'gamenames.mjs')
    .filter((f) => /['"]\.\/gamenames\.mjs['"]|_mod\(\s*'gamenames'\s*\)/.test(fs.readFileSync(new URL(f, dir), 'utf8')));
  for (const f of readers) assert.ok(READERS.has(f), f);
  assert.doesNotMatch(fs.readFileSync(new URL('guns.mjs', dir), 'utf8'), /\bgamenames\b(?!\.py)/);
});
