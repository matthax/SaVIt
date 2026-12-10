// lib/sg/growth.mjs on a small synthetic save (port of tests/test_growth.py) and on the real saves (when there are any).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as growth from '../../lib/sg/growth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as synth from './synth.mjs';
import { realSaves } from './real.mjs';

// Two characters, each with the 37 attribute values and the eight stats rows growth.mjs writes.
function save_bytes({ cap = 50, who = 'jason', qual = 'healthmax', array_value = null, rank_value = null } = {}) {
  const attrs = Array(37).fill(50);
  for (const i of Object.values(growth.CAPACITY)) attrs[i] = attrs[i + 30] = 50;
  if (array_value !== null) attrs[growth.CAPACITY[qual]] = array_value;
  const players = [];
  for (const name of ['lucia', 'jason']) {
    const a = [...attrs];
    if (name !== who) for (const i of Object.values(growth.CAPACITY)) a[i] = a[i + 30] = cap;
    players.push({ '$0xacec22be': { $data: '0x' + fl.hexid(fl.h(name)) }, '$0x749dbb9e': { $content: 'int_array', $data: a } });
  }
  const character = { '$0x7a47cb05': { '$0x22a87829': { '$0xdad204f6': players } } };
  const qualHashes = [0, ...Object.keys(growth.CAPACITY).map((q) => fl.h(q))];
  const base = [], qr = [], owner = [], values = [];
  for (const o of [1, 2]) {
    for (let qi = 1; qi < qualHashes.length; qi++) {
      for (const bb of [0, 1]) {
        base.push(bb); qr.push(qi); owner.push(o);
        let v = o === 1 || who !== 'jason' ? cap : 50;
        if (o === 2 && growth.CAPACITY[qual] === qi - 1 && bb === 1 && rank_value !== null) v = rank_value;
        values.push(v);
      }
    }
  }
  const stats = { '$0x7a47cb05': { '$0x0635cbd9': {
    '$0x085ee24c': { '$0x92f37a48': base, '$0x4d20ff5b': qr, '$0x46be9d78': owner, '$0x450ce2f0': values },
    '$0x50983a95': [fl.h('points'), fl.h('rank')], '$0x592f1d24': qualHashes,
    '$0xe93457ea': [0, fl.h('charlucia'), fl.h('charjason')] } } };
  return synth.container([[growth.SEC, JSON.stringify(character)], [fl.STATS, JSON.stringify(stats)]]);
}

test('read and max', () => {
  const b = save_bytes();
  const r = growth.read(b);
  assert.equal(r.problem, null);
  assert.equal(r.max, 100);
  for (const c of r.characters) {
    assert.deepEqual(new Set(Object.keys(c.capacities)), new Set(Object.keys(growth.CAPACITY)));
    assert.ok(Object.values(c.capacities).every((x) => x.value === 50 && x.consistent));
  }
  const choice = Object.fromEntries(r.characters.map((c) => [c.key, Object.fromEntries(Object.keys(growth.CAPACITY).map((q) => [q, 100]))]));
  const [out, log] = growth.apply(b, choice);
  assert.equal(log.length, 8);
  assert.equal(growth.read(out).problem, null);
  for (const c of growth.read(out).characters) {
    assert.deepEqual(Object.values(c.capacities).map((x) => x.value), [100, 100, 100, 100]);
    assert.ok(Object.values(c.capacities).every((x) => x.consistent));
  }
  const [again, log2] = growth.apply(out, choice);
  assert.equal(again, out);
  assert.deepEqual(log2, []);
});

test('disagreeing copies are set alike', () => {
  const b = save_bytes({ array_value: 65, rank_value: 95 });
  const jason = growth.read(b).characters.find((c) => c.key === 'jason');
  const h = jason.capacities.healthmax;
  assert.deepEqual([h.value, h.consistent], [65, false]);
  const [out] = growth.apply(b, { jason: { healthmax: 100 } });
  const after = growth.read(out).characters.find((c) => c.key === 'jason');
  assert.ok(after.capacities.healthmax.consistent);
  assert.equal(after.capacities.healthmax.value, 100);
});

test('refusals', () => {
  const b = save_bytes();
  assert.throws(() => growth.apply(b, { jason: { healthmax: 101 } }), (e) => e.code === 'out_of_range');
  assert.throws(() => growth.apply(b, { jason: { meter: 100 } }), (e) => e.code === 'bad_request');
  assert.throws(() => growth.apply(b, { nobody: { healthmax: 100 } }), (e) => e.code === 'bad_request');
  assert.throws(() => growth.apply(b, { jason: { healthmax: true } }), (e) => e.code === 'out_of_range');
});

test('real saves: read, max every capacity, only PlayerCharacter and stats change', { skip: !realSaves().length && 'no real saves on this computer' }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = growth.read(jsav);
    if (r.problem) continue;
    const choice = Object.fromEntries(r.characters.map((c) => [c.key, Object.fromEntries(Object.keys(c.capacities).map((q) => [q, 100]))]));
    const [b] = growth.apply(jsav, choice);
    const r2 = growth.read(b);
    for (const c of r2.characters) for (const x of Object.values(c.capacities)) assert.ok(x.value === 100 && x.consistent, slot);
    const s0 = synth.sections(jsav), s1 = synth.sections(b);
    for (const h of Object.keys(s0)) if (Number(h) !== growth.SEC && Number(h) !== fl.STATS) assert.equal(s1[h], s0[h], `${slot} ${Number(h).toString(16)}`);
    for (const h of [growth.SEC, fl.STATS]) JSON.parse(s1[h]);
  }
});
