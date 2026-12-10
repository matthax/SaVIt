// lib/sg/savebrowse.mjs: port of tests/test_savebrowse_attributes.py and of the Save data browser parts of
// test_criminal_profile.py and test_profile_force.py (synthetic saves), small checks of the rest, and a read-only check
// against the real saves.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import * as SB from '../../lib/sg/savebrowse.mjs';
import * as growth from '../../lib/sg/growth.mjs';
import * as player from '../../lib/sg/player.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as synth from './synth.mjs';
import { dumps } from '../../lib/sg/py.mjs';
import { realSaves } from './real.mjs';

const code = (fn) => { try { fn(); } catch (e) { if (e instanceof SB.BrowseError) return e.code; throw e; } return undefined; };

// ---------------------------------------------------------------- test_savebrowse_attributes (test_growth's save)
function growthSave() {
  const attrs = Array(37).fill(50);
  const players = ['lucia', 'jason'].map((name) => ({ '$0xacec22be': { $data: '0x' + fl.hexid(fl.h(name)) }, '$0x749dbb9e': { $content: 'int_array', $data: [...attrs] } }));
  const character = { '$0x7a47cb05': { '$0x22a87829': { '$0xdad204f6': players } } };
  const qualHashes = [0, ...Object.keys(growth.CAPACITY).map((q) => fl.h(q))];
  const base = [], qr = [], owner = [], values = [];
  for (const o of [1, 2]) for (let qi = 1; qi < qualHashes.length; qi++) for (const bb of [0, 1]) { base.push(bb); qr.push(qi); owner.push(o); values.push(50); }
  const stats = { '$0x7a47cb05': { '$0x0635cbd9': { '$0x085ee24c': { '$0x92f37a48': base, '$0x4d20ff5b': qr, '$0x46be9d78': owner, '$0x450ce2f0': values },
    '$0x50983a95': [fl.h('points'), fl.h('rank')], '$0x592f1d24': qualHashes, '$0xe93457ea': [0, fl.h('charlucia'), fl.h('charjason')] } } };
  return synth.container([[growth.SEC, JSON.stringify(character)], [fl.STATS, JSON.stringify(stats)]]);
}
const ATTRS = ['$0x7a47cb05', '$0x22a87829', '$0xdad204f6', 0, '$0x749dbb9e', '$data'];
const items = (b) => Object.fromEntries(SB.node(b, player.CHAR, ATTRS).items.map((x) => [x.key, x]));
const edit = (b, slot, nw) => SB.apply(b, [{ section: fl.hexid(player.CHAR), path: [...ATTRS, slot], value: items(b)[slot].raw, newValue: nw }]);

describe("savebrowse: a character's attributes", () => {
  const b = growthSave();
  test('what the browser shows', () => {
    const got = items(b);
    assert.equal(Object.keys(got).length, 37);
    const caps = Object.values(growth.CAPACITY);
    const capacity = [...[...caps].sort((x, y) => x - y), ...[...caps].sort((x, y) => x - y).map((i) => i + 30)];
    for (const slot of capacity) assert.equal(got[slot].readOnly, 'use the World tab', String(slot));
    for (const slot of [17, 23]) assert.equal(got[slot].readOnly, 'the game updates this as you play');
    assert.deepEqual([got[24].min, got[24].max], [0, player.METER_FULL]);
    for (const slot of player.SKILL_SLOTS) assert.deepEqual([got[slot].min, got[slot].max, got[slot].readOnly], [0, player.SKILL_MAX, undefined]);
    for (const slot of [14, 29]) assert.equal(got[slot].readOnly, 'use the World tab');
    const special = new Set([...capacity, 14, 17, 23, 24, 29, ...player.SKILL_SLOTS]);
    for (let slot = 0; slot < 37; slot++) {
      if (!special.has(slot)) assert.ok(!['readOnly', 'min', 'max'].some((k) => k in got[slot]), String(slot));
    }
  });
  test('a capacity or a meter is refused', () => {
    for (const slot of [0, 3, 30, 33, 17, 23]) assert.equal(code(() => edit(b, slot, 60)), 'read_only', String(slot));
  });
  test('the special meter and a skill still change', () => {
    let [out, log] = edit(b, 24, 100);
    assert.deepEqual([items(out)[24].raw, log[0].to], ['100', '100']);
    [out] = edit(out, 9, 99);
    assert.equal(items(out)[9].raw, '99');
    assert.throws(() => edit(out, 9, 100), SB.BrowseError);
  });
  test('the World tab still sets the bars', () => {
    const [out] = growth.apply(b, { lucia: { healthmax: 100 } });
    assert.deepEqual([items(out)[0].raw, items(out)[30].raw], ['100', '100']);
  });
});

// ---------------------------------------------------------------- the criminal profile (test_criminal_profile, test_profile_force)
const LEVEL = '$0x5a5b3473';
function profileSave({ lucia = -25.0, jason = -60.0, lucia_level = 0, jason_level = 3 } = {}) {
  const players = [['lucia', lucia, lucia_level], ['jason', jason, jason_level]].map(([name, v, lv]) => ({
    '$0xacec22be': { $data: '0x' + fl.hexid(fl.h(name)) }, '$0x749dbb9e': { $content: 'int_array', $data: Array(37).fill(50) },
    '$0x177caa16': '@' + v.toFixed(6), [LEVEL]: lv }));
  const char = { '$0x7a47cb05': { '$0x22a87829': { '$0xdad204f6': players, '$0xab1347a3': 85, '$0x41319109': 100, '$0xe32a3fbf': 0,
    '$0x650b110b': 2, '$0x5a51aa09': false, '$0xa166f47a': false } } };
  const t = dumps(char).replace(/"@(-?[0-9]+\.[0-9]+)"/g, '$1');
  return synth.container([[player.CHAR, t], [player.LOOKS, '{"$0x7a47cb05":{"$0x9653b39d":{}}}'], [M.SEC_INV, '{}']]);
}
describe('savebrowse: the criminal profile and the relationship', () => {
  test('the level is read-only, the score within its range', () => {
    const b = profileSave();
    const path = ['$0x7a47cb05', '$0x22a87829', '$0xdad204f6', 1, LEVEL];
    assert.equal(code(() => SB.apply(b, [{ section: '22a87829', path, value: '3', newValue: 0 }])), 'read_only');
    const [out] = SB.apply(b, [{ section: '22a87829', path: [...path.slice(0, -1), '$0x177caa16'], value: '-60.000000', newValue: 4 }]);
    assert.equal(player.read(out).characters.find((c) => c.key === 'jason').profile, 4.0);
    assert.equal(code(() => SB.apply(b, [{ section: '22a87829', path: [...path.slice(0, -1), '$0x177caa16'], value: '-60.000000', newValue: 5 }])), 'out_of_range');
    const b3 = profileSave({ lucia_level: 3 });
    assert.equal(code(() => SB.apply(b3, [{ section: '22a87829', path: ['$0x7a47cb05', '$0x22a87829', '$0xdad204f6', 0, LEVEL], value: '3', newValue: 0 }])), 'read_only');
  });
  test('the relationship: read-only while locked, within the caps when not', () => {
    const b = profileSave();
    const path = ['$0x7a47cb05', '$0x22a87829', '$0xab1347a3'];
    const node = Object.fromEntries(SB.node(b, player.CHAR, path.slice(0, -1)).items.map((x) => [x.key, x]));
    assert.deepEqual([node.$0xab1347a3.min, node.$0xab1347a3.max], [0, 100]);
    assert.equal(node.$0x41319109.readOnly, player.STORY_LIMIT);
    const [out, log] = SB.apply(b, [{ section: '22a87829', path, value: '85', newValue: 90 }]);
    assert.deepEqual(log, [{ what: 'raw', label: '$0x22a87829/$0xab1347a3'.replace('$0x22a87829', SB.label('$0x22a87829')).replace('$0xab1347a3', SB.label('$0xab1347a3')), from: '85', to: '90' }]);
    assert.equal(player.read(out).relationship.value, 90);
    assert.equal(code(() => SB.apply(b, [{ section: '22a87829', path, value: '85', newValue: 101 }])), 'out_of_range');
    assert.equal(code(() => SB.apply(b, [{ section: '22a87829', path, value: '84', newValue: 90 }])), 'stale_item');
  });
});

describe('savebrowse: the rest', () => {
  const b = profileSave();
  test('sections and read-only sections', () => {
    const s = SB.sections(b);
    assert.deepEqual(s.map((x) => x.hash), ['22a87829', '9653b39d', 'd3f59a5e']);
    assert.equal(s[0].risky, true);
    assert.equal(s[2].readOnly, 'use the Money and Ammo tabs');
    assert.equal(code(() => SB.apply(b, [{ section: 'd3f59a5e', path: [], value: '{}', newValue: 1 }])), 'read_only');
  });
  test('tokens', () => {
    assert.equal(SB._token('12', 3.0), '3');
    assert.equal(SB._token('1.500000', 2), '2.000000');
    assert.equal(SB._token('true', false), 'false');
    for (const [raw, v, c] of [['12', 1.5, 'bad_value'], ['12', true, 'bad_value'], ['12', 2 ** 64, 'out_of_range'], ['1.5', '2', 'bad_value'],
      ['1.5', 1e13, 'bad_value'], ['true', 1, 'bad_value'], ['"x"', 1, 'not_editable'], ['null', 1, 'not_editable']]) {
      assert.equal(code(() => SB._token(raw, v)), c, `${raw} ${v}`);
    }
  });
  test('labels and kinds', () => {
    assert.equal(SB.label('plain'), 'plain');
    assert.equal(SB.label(3), 3);
    assert.deepEqual(['{}', '[1]', '"a"', 'true', 'null', '1.5', '1e5', '-3'].map(SB._kind), ['object', 'array', 'text', 'bool', 'null', 'float', 'float', 'int']);
  });
});

test('real saves: every section browses, a field with a rule and one without', { skip: !realSaves().length && 'no real saves on this computer' }, () => {
  for (const { slot, jsav } of realSaves()) {
    const secs = SB.sections(jsav);
    assert.ok(secs.length > 50, slot);
    for (const s of secs) {
      const n = SB.node(jsav, parseInt(s.hash, 16), []);
      assert.equal(n.section, s.hash, slot);
      JSON.stringify(n);
    }
    // the special meter of Lucia's attributes, within its range, then back
    const idx = player.read(jsav).characters[0];
    const path = ['$0x7a47cb05', '$0x22a87829', '$0xdad204f6'];
    const list = SB.node(jsav, player.CHAR, path).items;
    const nth = list.findIndex((x) => SB.node(jsav, player.CHAR, [...path, x.key, '$0xacec22be']).items[0].raw === `"0x${fl.hexid(fl.h('lucia'))}"`);
    const ap = [...path, nth, '$0x749dbb9e', '$data', player.METER_SLOT];
    const cur = String(idx.meter);
    const [out, log] = SB.apply(jsav, [{ section: '22a87829', path: ap, value: cur, newValue: cur === '100' ? 99 : 100 }]);
    assert.equal(log.length, 1, slot);
    assert.equal(player.read(out).characters[0].meter, cur === '100' ? 99 : 100, slot);
    const s0 = synth.sections(jsav), s1 = synth.sections(out);
    for (const h of Object.keys(s0)) if (Number(h) !== player.CHAR) assert.equal(s1[h], s0[h], slot);
  }
});
