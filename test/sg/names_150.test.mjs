// 1.50.0 names: port of save-garage tests/test_names_150.py. Names from someasshole's TwistIt research in the save's
// stat and item tables (statnames, itemnames), and four StateName words (equip.STATE_WORDS). Every one is a joaat match
// of the hash it names; nothing here comes from a save.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as money from '../../lib/sg/money.mjs';
import { load } from './wardrobesynth.mjs';

const J = money.joaat;
const NEW = { base: { 0x09198816: 'brokefourthwall' }, owner: { 0x7fc09fac: 'frontcriminalbarbershopdrugs' },
  items: { 0x0e238755: 'vehiclemod_nitrous_boost_basic' } };
const { mods: { statnames, itemnames }, todo: todoNames } = await load('statnames', 'itemnames');
const { mods: { gangs }, todo: todoGangs } = await load('gangs');
const { mods: { equip }, todo: todoEquip } = await load('equip');

test('some new names', { todo: todoNames }, () => {
  for (const [table, names] of [['base', statnames.BASE_NAMES], ['owner', statnames.OWNER_NAMES], ['items', itemnames.ITEM_NAMES]]) {
    for (const [h, n] of Object.entries(NEW[table])) {
      assert.equal(J(n), Number(h), n);
      assert.ok(names.includes(n), n);
    }
  }
});

test('gangs.CRACKED has the barbershop front', { todo: todoGangs }, () => {
  const c = gangs.CRACKED;
  const got = c instanceof Map ? c.get(0x7fc09fac) : c[0x7fc09fac];
  assert.deepEqual([...got], ['frontcriminalbarbershopdrugs', 'confirmed']);
});

test('all lower case and unique', { todo: todoNames }, () => {
  for (const names of [statnames.BASE_NAMES, statnames.QUALIFIER_NAMES, statnames.OWNER_NAMES, itemnames.ITEM_NAMES]) {
    assert.equal(names.length, new Set(names).size);
    assert.ok(names.every((n) => n === n.toLowerCase()));
  }
});

test('state words', { todo: todoEquip }, () => {
  for (const [w, h] of [['var_002', 0x07b2e66b], ['state_002', 0xe5b8a1a9], ['var_007', 0xcc446f8f], ['up_helmet', 0xb84fc004]]) {
    assert.equal(J(w), h);
    assert.equal(equip.STATES.get(h), w);
  }
});
