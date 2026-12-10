// lib/sg/world.mjs (time of day, health, armour) on a small synthetic save and on the real saves. save-garage has no test
// file of its own for world.py (test_mixed_edit.py drives it through savedit.apply); these follow its docstring.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../../lib/sg/world.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as synth from './synth.mjs';
import { realSaves } from './real.mjs';

const clock = (h, m, s) => `{"${fl.CODE}":{"${fl.key(0x765fb4e3)}":{"${W.K.hour}":${h},"${W.K.minute}":${m},"${W.K.second}":${s},"${W.K.day}":9,"${W.K.month}":11,"${W.K.year}":2026,"$0x00000001":true}}}`;
function make() {
  const persist = clock(7, 30, 0).replace(fl.key(0x765fb4e3), fl.key(W.PERSIST));
  const spawn = `{"${W.SCRIPT}":{"${fl.key(W.SPAWN)}":{"$0x45a134ec":{"${W.SPAWN_DATA}":{"${W.LAST_TIME}":${Date.UTC(2026, 11, 9, 7, 30, 0) / 1000},"$0x72f469e2":-1}}}}}`;
  const ped = `{"${fl.CODE}":{"${fl.key(W.PED)}":{"${W.HEALTH}":120.500000,"${W.MAX_HEALTH}":100.000000}}}`;
  const part = (a, m) => `{"${W.ARMOUR}":${a},"${W.MAX_ARMOUR}":${m},"$0x8034969a":false}`;
  const parts = (p1) => `[${part('0.000000', '0.000000')},${p1},${[0, 0, 0, 0].map(() => part('0.000000', '0.000000')).join(',')}]`;
  const looks = `{"${fl.CODE}":{"${fl.key(W.LOOKS)}":{"${W.OUTFITS}":[{"$key":"0x1","${W.ARMOUR_PARTS}":${parts(part('40.000000', '150.000000'))}},{"$key":"0x2","${W.ARMOUR_PARTS}":${parts(part('0.000000', '0.000000'))}}]}}}`;
  return synth.container([[W.SIMPLE, clock(7, 30, 0)], [W.PERSIST, persist], [W.SPAWN, spawn], [W.PED, ped], [W.LOOKS, looks]]);
}

test('read', () => {
  const r = W.read(make());
  assert.deepEqual(r.clock, { hour: 7, minute: 30, second: 0, day: 9, month: 12, year: 2026 });
  assert.equal(r.health, 120.5);
  assert.equal(r.healthMax, 250);
  assert.deepEqual([r.armour, r.armourMax], [40, 150]);
});

test('time of day in all three places, the date kept', () => {
  const b = make();
  const [out, log] = W.apply(b, { time: { hour: 22, minute: 5 } });
  assert.deepEqual(log, [{ what: 'world', label: 'Time of day', from: '07:30', to: '22:05' }]);
  const r = W.read(out);
  assert.deepEqual(r.clock, { hour: 22, minute: 5, second: 0, day: 9, month: 12, year: 2026 });
  const s = synth.sections(out);
  assert.ok(s[W.PERSIST].includes(`"${W.K.hour}":22,"${W.K.minute}":5,"${W.K.second}":0`));
  assert.ok(s[W.SPAWN].includes(`"${W.LAST_TIME}":${Date.UTC(2026, 11, 9, 22, 5, 0) / 1000},`));
  assert.equal(s[W.PED], synth.sections(b)[W.PED]);
  assert.throws(() => W.apply(b, { time: { hour: 24, minute: 0 } }), (e) => e instanceof W.WorldError && e.code === 'bad_time');
  assert.throws(() => W.apply(b, { time: { hour: 3 } }), (e) => e.code === 'bad_time');
  assert.throws(() => W.apply(b, { time: { hour: null, minute: 1 } }), TypeError);
});

test('health and armour', () => {
  const b = make();
  const [out, log] = W.apply(b, { health: 250, armour: 'full' });
  assert.deepEqual(log.map((x) => [x.label, x.from, x.to]), [['Health', 120.5, 250], ['Armour', 40, 150]]);
  const s = synth.sections(out);
  assert.ok(s[W.PED].includes(`"${W.HEALTH}":250.000000,`));
  assert.ok(s[W.LOOKS].includes(`"${W.ARMOUR}":150.000000,"${W.MAX_ARMOUR}":150.000000`));
  assert.throws(() => W.apply(b, { health: 0.5 }), (e) => e.code === 'out_of_range');
  assert.throws(() => W.apply(b, { health: 251 }), (e) => e.code === 'out_of_range');
  const [same, l2] = W.apply(b, {});
  assert.equal(same, b);
  assert.deepEqual(l2, []);
});

test('real saves: read, set the time, only the three clock sections change', { skip: !realSaves().length && 'no real saves on this computer' }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = W.read(jsav);
    assert.ok(r.clock.month >= 1 && r.clock.month <= 12, slot);
    const [b] = W.apply(jsav, { time: { hour: (r.clock.hour + 1) % 24, minute: 15 } });
    const r2 = W.read(b);
    assert.deepEqual([r2.clock.hour, r2.clock.minute, r2.clock.day, r2.clock.month, r2.clock.year],
      [(r.clock.hour + 1) % 24, 15, r.clock.day, r.clock.month, r.clock.year], slot);
    const s0 = synth.sections(jsav), s1 = synth.sections(b);
    for (const h of Object.keys(s0)) if (![W.SIMPLE, W.PERSIST, W.SPAWN].includes(Number(h))) assert.equal(s1[h], s0[h], `${slot} ${Number(h).toString(16)}`);
    for (const h of [W.SIMPLE, W.PERSIST, W.SPAWN]) JSON.parse(s1[h]);
  }
});
