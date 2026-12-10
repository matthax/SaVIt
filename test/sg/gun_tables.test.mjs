// The guns cluster's data tables as the other ports read them (itemnames, gamelabels, gundata): Python's dict.get and
// `in` on the hash-keyed tables (pydict), and the recipe tables' shapes. save-garage's own checks of these tables are in
// guns_copy, guns_variants, guns_155, gamekits and the wardrobe ports' names tests; this file covers the JS access only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../lib/sg/money.mjs';
import * as gamelabels from '../../lib/sg/gamelabels.mjs';
import * as gundata from '../../lib/sg/gundata.mjs';
import * as itemnames from '../../lib/sg/itemnames.mjs';

test('itemnames: names, and labels by hash', () => {
  assert.ok(itemnames.ITEM_NAMES.length > 900);
  assert.ok(itemnames.ITEM_NAMES.every((n) => n === n.toLowerCase()));
  assert.ok(itemnames.SLOT_NAMES.includes('slotid_ammo'));
  const [k, v] = Object.entries(itemnames.ITEM_LABELS)[0];
  assert.equal(itemnames.ITEM_LABELS.get(Number(k)), v);           // a number, as Python's int key
  assert.equal(itemnames.ITEM_LABELS[Number(k)], v);
  assert.ok(itemnames.ITEM_LABELS.has(Number(k)));
  assert.equal(itemnames.ITEM_LABELS.get(0x12345678, ''), '');     // dict.get's default
  assert.ok(!Object.keys(itemnames.ITEM_LABELS).includes('get'));  // get / has aren't entries
});

test('gamelabels: the (base, qualifier, owner) key', () => {
  const entries = Object.entries(gamelabels.GAME_LABELS);
  assert.ok(entries.length > 0);
  for (const [k, v] of entries.slice(0, 50)) {
    const t = JSON.parse(k);
    assert.equal(t.length, 3, k);
    assert.equal(gamelabels.GAME_LABELS.get(t), v);
    assert.ok(gamelabels.GAME_LABELS.has(t.map((x) => (x >= 2 ** 31 ? x - 2 ** 32 : x))));   // a signed hash is the same key
  }
  const [q, qv] = Object.entries(gamelabels.QUALIFIER_LABELS)[0];
  assert.equal(gamelabels.QUALIFIER_LABELS.get(Number(q)), qv);
  assert.equal(gamelabels.OWNER_LABELS.get(M.joaat('nobody_at_all')), undefined);
});

test('gundata: every verified gun has a recipe and evidence', () => {
  for (const who of ['LUCIA', 'JASON']) {
    for (const sp of gundata[who]) {
      assert.ok(sp in gundata.ALL_RECIPES, sp);
      assert.ok(gundata.EVIDENCE[sp], sp);
    }
  }
  for (const [sp, [ammo, n]] of Object.entries(gundata.THROWN)) {
    assert.ok(sp.startsWith('weaponspec_thrown_'), sp);
    assert.ok(ammo.startsWith('ammo_') && Number.isInteger(n) && n > 0, sp);
  }
  assert.deepEqual(Object.keys(gundata.THROWN_COLUMNS).filter((sp) => !(sp in gundata.THROWN)), []);
});
