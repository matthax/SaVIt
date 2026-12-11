// lib/sg/teleport.mjs: port of tests/test_teleport.py (a small synthetic save, the ground grid data/sg/ground.bin.gz,
// teleportdata), and a read-only check against the real saves. Left out: the save-garage page's own files (ui/map,
// teleport-map.js, the CSP, app.js), which SaVIt doesn't have; the savedit.apply routes wait for savedit.apply.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from '../../lib/sg/teleport.mjs';
import * as teleportdata from '../../lib/sg/teleportdata.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as synth from './synth.mjs';
import { loads, fmt6 } from '../../lib/sg/py.mjs';
import { realSaves } from './real.mjs';

const code = (fn) => { try { fn(); } catch (e) { if (e instanceof fl.FeatureError) return e.code; throw e; } return undefined; };
const LUCIA = fl.joaat('player_lucia'), JASON = fl.joaat('player_jason');
const signed = (h) => (h >= 2 ** 31 ? h - 2 ** 32 : h);
const P0 = [-3170.608154, -6655.684082, 3.280289];

function make({ pos = P0, last = P0, model = LUCIA, last_char = null } = {}) {
  const p = (v) => `{"$x":${fmt6(v[0])},"$y":${fmt6(v[1])},"$z":${fmt6(v[2])}}`;
  const ped = `{"$0x7a47cb05":{"$0xe528fe31":{"$0x4e97df33":${model},"$0x0c928991":${p(pos)},"$0x2b1468f0":true,"$0x0834e1d0":155.306183,`
    + '"$0x4802abf7":100.000000,"$0x1ab99a0d":772601983,"$0x1b02caf4":[]}}}';
  const spawn = `{"$0x24d043f2":{"$0xec2a7ce9":{"$0x45a134ec":{"$0xdee94c27":{"$0x2118c848":${p(last)},"$0x72f469e2":${signed(last_char === null ? model : last_char)},`
    + '"$0xf9c3b122":0,"$0x353ff1e9":0,"$0xebc4f380":0.000000,"$0x98775f68":1568021826,"$0x6bc7b5af":false,'
    + '"$0x5e5ae6ce":1795510198},"$0x9e1e8a1b":[{"$0x5f0b1a1e":0,"$0x0d9b8d5c":0}]}}}}';
  const other = synth.code_section(0x765fb4e3, { '$0xc8893d05': 9 });
  const persist = synth.code_section(0x5399d3f4, {});
  return synth.container([[0x765fb4e3, other], [0x5399d3f4, persist], [T.PED, ped], [T.SPAWN, spawn]]);
}
function positions(b) {
  const { ents, secs } = money._load(b);
  const ped = loads(secs[money._sec(ents, T.PED)])['$0x7a47cb05']['$0xe528fe31']['$0x0c928991'];
  const sp = loads(secs[money._sec(ents, T.SPAWN)])['$0x24d043f2']['$0xec2a7ce9']['$0x45a134ec']['$0xdee94c27']['$0x2118c848'];
  return [ped, sp].map((d) => [d.$x, d.$y, d.$z].map(Number));
}
function find(pred, step = 1) {
  const g = T.grid();
  for (let i = 0; i < g.w * g.h; i += step) {
    if (pred(g.street[i], g.down[i], g.up[i])) {
      const r = Math.floor(i / g.w), c = i % g.w;
      return [g.x_min + (c + 0.5) * g.cell, g.y_max - (r + 0.5) * g.cell];
    }
  }
  throw new Error('no such cell');
}
function codes(x, y) {
  const g = T.grid();
  const i = Math.floor((g.y_max - y) / g.cell) * g.w + Math.floor((x - g.x_min) / g.cell);
  return [g.street[i], g.down[i], g.up[i]];
}
const r1 = (v) => T.pyround(v, 1);

describe('teleport: read', () => {
  test('reads both copies and the character', () => {
    const r = T.read(make({ last: [-3171.0, -6656.0, 3.3] }));
    assert.equal(r.problem, null);
    assert.equal(r.character, 'lucia');
    assert.deepEqual(r.position, { x: -3171.0, y: -6656.0, z: 3.3 });
    assert.ok(Math.abs(r.apart - Math.hypot(P0[0] + 3171.0, P0[1] + 6656.0, P0[2] - 3.3)) < 0.005);
    assert.equal(r.area, 'Leonida Keys');
    assert.equal(r.spots.length, teleportdata.SPOTS.length);
    assert.ok('distance' in r.nearest);
    assert.equal(r.risk, 'experimental');
  });
  test('Jason', () => { assert.equal(T.read(make({ model: JASON })).character, 'jason'); });
  test('a zeroed ped is refused', () => {
    const b = make({ pos: [0, 0, 0], model: 0 });
    assert.equal(T.read(b).problem, 'teleport_no_player');
    assert.equal(code(() => T.apply(b, { spot: teleportdata.SPOTS[0][0] })), 'teleport_no_player');
  });
  test('the other character is refused', () => {
    const b = make({ model: LUCIA, last_char: JASON });
    assert.equal(T.read(b).problem, 'teleport_character');
    assert.equal(code(() => T.apply(b, { spot: teleportdata.SPOTS[0][0] })), 'teleport_character');
    assert.equal(T.read(make({ model: 12345 })).problem, 'teleport_character');
  });
});

describe('teleport: apply', () => {
  test('a spot sets both copies in place', () => {
    const b = make();
    const spot = teleportdata.SPOTS[3];
    const [out, log] = T.apply(b, { spot: spot[0] });
    const want = [spot[5], spot[6], spot[7]];
    assert.deepEqual(positions(out), [want, want]);
    assert.equal(log[0].label, 'Load-in position');
    const a = money._load(b), z = money._load(out);
    for (const h of [T.PED, T.SPAWN]) {
      const old = a.secs[money._sec(a.ents, h)], nw = z.secs[money._sec(z.ents, h)];
      for (const v of want) assert.ok(nw.includes(fmt6(v)));
      assert.equal(old.replace('-3170.608154', 'X').replace('-6655.684082', 'Y').replace('3.280289', 'Z'),
        nw.replace(fmt6(want[0]), 'X').replace(fmt6(want[1]), 'Y').replace(fmt6(want[2]), 'Z'));
    }
    assert.equal(a.secs[0], z.secs[0]);
  });
  test('a second run changes nothing', () => {
    const [out] = T.apply(make(), { spot: teleportdata.SPOTS[0][0] });
    const [again, log] = T.apply(out, { spot: teleportdata.SPOTS[0][0] });
    assert.equal(again, out);
    assert.deepEqual(log, []);
  });
  test('only one copy there is still written', () => {
    const s = teleportdata.SPOTS[0];
    const [out, log] = T.apply(make({ pos: [s[5], s[6], s[7]] }), { spot: s[0] });
    assert.equal(log.length, 1);
    assert.deepEqual(positions(out)[1], [s[5], s[6], s[7]]);
  });
  test('custom is lifted', () => {
    const [out, log] = T.apply(make(), { custom: { x: -1000, y: 250.5, z: 4.25 } });
    assert.deepEqual(positions(out), [[-1000.0, 250.5, 5.75], [-1000.0, 250.5, 5.75]]);
    assert.ok(log[0].to.includes('Custom position'));
  });
  test('custom limits', () => {
    const b = make(), B = T.bounds();
    assert.deepEqual(B, { x: [-9840, 2576], y: [-8184, 9712], z: [-100, 1000] });
    for (const bad of [{ x: B.x[0] - 0.5, y: 0, z: 1 }, { x: B.x[1] + 0.1, y: 0, z: 1 }, { x: -1000, y: B.y[0] - 1, z: 1 },
      { x: -1000, y: B.y[1] + 0.5, z: 1 }, { x: -1000, y: 0, z: -101 }, { x: -1000, y: 0, z: 1001 }]) {
      assert.equal(code(() => T.apply(b, { custom: bad })), 'out_of_range', JSON.stringify(bad));
    }
  });
  test('custom needs walkable ground and a height above it', () => {
    const b = make();
    const [x, y] = find((s, d, u) => s === T.WATER && u === 0);
    assert.equal(code(() => T.apply(b, { custom: { x, y, z: 5 } })), 'teleport_water');
    const floor = T.ground(-1000.0, 250.5, 'lowest').surface;
    assert.equal(code(() => T.apply(b, { custom: { x: -1000.0, y: 250.5, z: floor - T.BELOW_M - 0.1 } })), 'teleport_below_ground');
    const [out] = T.apply(b, { custom: { x: -1000.0, y: 250.5, z: floor - T.BELOW_M } });
    assert.ok(Math.abs(positions(out)[0][2] - (floor - T.BELOW_M + T.LIFT)) < 1e-5);
  });
  test('bad requests', () => {
    const b = make();
    for (const bad of [null, 'spot', {}, { spot: 'nowhere' }, { spot: 3 }, { spot: teleportdata.SPOTS[0][0], custom: {} },
      { custom: { x: 1, y: 2 } }, { custom: { x: 1, y: 2, z: '3' } }, { custom: { x: true, y: 2, z: 3 } },
      { custom: { x: NaN, y: 2, z: 3 } }, { custom: { x: 1, y: 2, z: 3, h: 0 } },
      { marker: null }, { marker: { x: 1 } }, { marker: { x: 1, y: 2, z: 3 } }, { marker: { x: '1', y: 2 } },
      { marker: { x: -1000, y: 0, level: 1 } }, { pin: { x: -1000, y: 0 } }]) {
      assert.equal(code(() => T.apply(b, bad)), 'bad_request', JSON.stringify(bad));
    }
  });
  // savedit.apply is SaVIt's lib/sg/apply.mjs (world.teleport); its errors carry the module's code as the message
  test('through savedit.apply', async () => {
    const { apply } = await import('../../lib/sg/apply.mjs');
    const spot = teleportdata.SPOTS.at(-1);
    let [out, log] = await apply(make(), { world: { teleport: { spot: spot[0] } } });
    assert.deepEqual(positions(out)[0], [spot[5], spot[6], spot[7]]);
    assert.ok(log.some((x) => x.label === 'Load-in position'));
    await assert.rejects(apply(make({ pos: [0, 0, 0], model: 0 }), { world: { teleport: { spot: spot[0] } } }), (e) => e.message === 'teleport_no_player');
    [out, log] = await apply(make(), { world: { teleport: { marker: { x: -1000.0, y: 250.5 } } } });
    assert.deepEqual(positions(out)[1], [-1000.0, 250.5, T.ground(-1000.0, 250.5).z]);
    assert.ok(log.some((x) => x.label === 'Load-in position'));
    const [wx, wy] = find((st, d, u) => st === T.WATER && u === 0);
    await assert.rejects(apply(make(), { world: { teleport: { marker: { x: wx, y: wy } } } }), (e) => e.message === 'teleport_water');
  });
});

describe('teleport: data', () => {
  test('spots', () => {
    const ids = teleportdata.SPOTS.map((s) => s[0]);
    assert.equal(ids.length, new Set(ids).size);
    assert.ok(teleportdata.SPOTS.filter((s) => s[4] === 'save').length > 20);
    assert.ok(teleportdata.SPOTS.filter((s) => s[4] === 'ground').length > 60);
    const names = new Set(), B = T.bounds();
    for (const [sid, area, what, n, kind, x, y, z] of teleportdata.SPOTS) {
      assert.ok(['save', 'ground'].includes(kind));
      assert.equal(area, teleportdata.area_of(x, y));
      assert.ok(B.x[0] < x && x < B.x[1] && B.y[0] < y && y < B.y[1] && 0 < z && z < 200, sid);
      if (kind === 'ground') assert.ok(what && z >= 1.5 && z <= 31, sid);
      const l = `${area}|${T.label([sid, area, what, n, kind])}`;
      assert.ok(!names.has(l));
      names.add(l);
    }
  });
  test('labels', () => {
    assert.equal(T.label(['a', 'Vice City', 'Hidden Charges', 0, 'save']), 'Save spot: Hidden Charges');
    assert.equal(T.label(['a', 'Vice City', '', 2, 'save']), 'Save spot 2');
    assert.equal(T.label(['a', 'Vice City', 'Bank', 3, 'ground']), 'Bank 3');
  });
  test("Python's '%.1f' and round()", () => {
    assert.deepEqual([0.25, 0.75, 1.25, -0.04, 2.675, 30.9, -0.0].map((v) => T.pyfixed(v, 1)), ['0.2', '0.8', '1.2', '-0.0', '2.7', '30.9', '-0.0']);
    assert.deepEqual([T.pyround(2.675, 2), T.pyround(0.125, 2), T.pyround(29.4 + 1.5, 2)], [2.67, 0.12, 30.9]);
  });
});

describe('teleport: the ground grid', () => {
  test('the grid', () => {
    const g = T.grid();
    assert.deepEqual([g.cell, g.w, g.h, g.x_min, g.y_max], [8, 1552, 2237, -9840, 9712]);
    assert.equal(g.street.length, g.w * g.h);
    let land = 0, water = 0, downOk = true;
    for (let i = 0; i < g.street.length; i++) {
      const v = g.street[i];
      if (v > T.WATER) land++; else if (v === T.WATER) water++;
      if (v <= T.WATER && g.down[i] !== 0) downOk = false;
    }
    assert.ok(land > 1000000);
    assert.ok(water > 2000000);
    assert.ok(downOk);
    assert.ok(fs.statSync(new URL(`../../${T.GRID_FILE}`, import.meta.url)).size < 2000000);
  });
  test('street level plus the lift', () => {
    const [x, y] = find((s, d, u) => s > 1 && d === 0 && u >= 100 && u < T.ROAD_BIT);
    const [s, , u] = codes(x, y);
    const r = T.ground(x, y);
    const street = r1((s - 4000) / 10), high = r1((s + u - 4000) / 10);
    assert.deepEqual([r.x, r.y, r.level, r.street, r.low, r.high, r.surface, r.z, r.same],
      [x, y, 'street', street, null, high, street, T.pyround(street + 1.5, 2), false]);
    assert.ok(['ground', 'shore'].includes(r.confidence));
    const u2 = T.ground(x, y, 'upper');
    assert.deepEqual([u2.surface, u2.z, u2.confidence, u2.same], [high, T.pyround(high + 1.5, 2), 'upper', false]);
    const lo = T.ground(x, y, 'lowest');
    assert.deepEqual([lo.surface, lo.same, ['ground', 'shore'].includes(lo.confidence)], [street, true, true]);
    assert.equal(T.LIFT, 1.5);
  });
  test('road decks', () => {
    const u = T.ground(-1048.0, -552.0, 'upper');
    assert.deepEqual([u.surface, u.z, u.confidence, u.deck, u.street], [29.4, 30.9, 'deck', true, 1.7]);
    const st = T.ground(-1048.0, -552.0);
    assert.deepEqual([st.confidence, st.deck, st.z], ['ground', true, 3.2]);
    const street = T.ground(-1107.0, 223.0);
    assert.deepEqual([street.confidence, street.z], ['ground', 3.3]);
    const [, log] = T.apply(make(), { marker: { x: -1048.0, y: -552.0, level: 'upper' } });
    assert.ok(log[0].to.includes('road deck'));
    const g = T.grid();
    let flagged = 0, bare = false;
    for (let i = 0; i < g.up.length; i++) {
      if (g.up[i] & T.ROAD_BIT) flagged++;
      if (i < 300000 && g.up[i] === T.ROAD_BIT && g.street[i] !== undefined) bare = true;
    }
    assert.ok(flagged > 40000 && flagged < 100000, String(flagged));
    assert.ok(!bare);
  });
  test('a lower level under the street', () => {
    const [x, y] = find((s, d) => s > 1 && d >= 30);
    const [s, d] = codes(x, y);
    const r = T.ground(x, y), lo = T.ground(x, y, 'lowest');
    assert.equal(r.surface, r1((s - 4000) / 10));
    assert.deepEqual([lo.surface, lo.confidence, lo.same], [r1((s - d - 4000) / 10), 'lower', false]);
    assert.ok(lo.z < r.z - 2.9);
  });
  test('water and piers', () => {
    let [x, y] = find((s, d, u) => s === T.WATER && u === 0);
    for (const level of T.LEVELS) assert.equal(code(() => T.ground(x, y, level)), 'teleport_water');
    [x, y] = find((s, d, u) => s === T.WATER && u > 1);
    for (const level of ['street', 'lowest']) assert.equal(code(() => T.ground(x, y, level)), 'teleport_water');
    const u = T.ground(x, y, 'upper');
    assert.deepEqual([u.confidence, u.street, u.low], ['upper', null, null]);
    assert.ok(u.surface > 1.5);
  });
  test('shore', () => {
    const g = T.grid();
    const seen = {};
    for (let i = 0; i < g.w * g.h; i += 23) {
      if (g.street[i] >= 2 && g.street[i] <= 4010) {
        const r = Math.floor(i / g.w), c = i % g.w;
        const k = T.ground(g.x_min + (c + 0.5) * 8, g.y_max - (r + 0.5) * 8).confidence;
        seen[k] = (seen[k] || 0) + 1;
        assert.equal(k, T._near_water(g, c, r) ? 'shore' : 'ground');
      }
    }
    assert.ok((seen.shore || 0) > 1000);
  });
  test('refusals', () => {
    const [x, y] = find((s) => s === 0);
    assert.equal(code(() => T.ground(x, y)), 'teleport_no_ground');
    const B = T.bounds();
    for (const [px, py, c] of [[B.x[0] - 0.1, 0.0, 'out_of_range'], [B.x[1], 0.0, 'out_of_range'], [-1000.0, B.y[0], 'out_of_range'],
      [-1000.0, B.y[1] + 0.1, 'out_of_range'], [NaN, 0.0, 'bad_request'], [true, 0.0, 'bad_request'], ['1', 0.0, 'bad_request'],
      [Infinity, 0.0, 'bad_request']]) {
      assert.equal(code(() => T.ground(px, py)), c, `${px} ${py}`);
    }
    for (const level of [true, 'roof', null]) assert.equal(code(() => T.ground(-1000.0, 0.0, level)), 'bad_request');
  });
  test('real places', () => {
    const saves = [], water = [];
    for (const [sid, , , , kind, x, y, z] of teleportdata.SPOTS) {
      let g;
      try { g = T.ground(x, y); } catch (e) { if (!(e instanceof fl.FeatureError)) throw e; water.push(`${sid} ${e.code}`); continue; }
      if (kind === 'save') saves.push(z - g.z);
    }
    assert.equal(saves.length, 26);
    assert.ok(saves.filter((e) => Math.abs(e) <= 1).length >= 19);
    assert.ok(saves.every((e) => e > -1.5));
    assert.ok(saves.filter((e) => e > 0.1).length <= 6);
    const sorted = [...saves].sort((a, b) => a - b), mid = sorted.length / 2;
    const median = (sorted[mid - 1] + sorted[mid]) / 2;
    assert.ok(median > -0.6 && median < 0);
    assert.ok(water.includes('s-6237_5785 teleport_water'));
    assert.equal(T.ground(-1000.0, 250.5).confidence, 'ground');
  });
  test('a marker writes both copies', () => {
    const r = T.ground(-1000.0, 250.5);
    const [out, log] = T.apply(make(), { marker: { x: -1000.0, y: 250.5 } });
    const want = [-1000.0, 250.5, r.z];
    assert.deepEqual(positions(out), [want, want]);
    assert.ok(log[0].to.includes('Map marker at street level'));
    const [again, log2] = T.apply(out, { marker: { x: -1000.0, y: 250.5, level: 'street' } });
    assert.equal(again, out);
    assert.deepEqual(log2, []);
    const [up, log3] = T.apply(make(), { marker: { x: -1000.0, y: 250.5, level: 'upper' } });
    assert.deepEqual(positions(up)[0], [-1000.0, 250.5, r.high + T.LIFT]);
    assert.ok(log3[0].to.includes(T.MARKER_LABEL[T.ground(-1000.0, 250.5, 'upper').confidence]));
  });
  test('marker refusals write nothing', () => {
    const b = make();
    const [wx, wy] = find((s, d, u) => s === T.WATER && u === 0);
    for (const [m, c] of [[{ x: wx, y: wy }, 'teleport_water'], [{ x: 3000.0, y: 0.0 }, 'out_of_range'],
      [{ x: 1.0 }, 'bad_request'], [{ x: 1.0, y: 2.0, z: 3.0 }, 'bad_request'], [null, 'bad_request'],
      [{ x: -1000.0, y: 250.5, level: 'roof' }, 'bad_request'], [{ x: -1000.0, y: 250.5, upper: true }, 'bad_request']]) {
      assert.equal(code(() => T.apply(b, { marker: m })), c, JSON.stringify(m));
    }
    assert.equal(code(() => T.apply(make({ pos: [0, 0, 0], model: 0 }), { marker: { x: -1000.0, y: 250.5 } })), 'teleport_no_player');
  });
  test('read', () => {
    const r = T.read(make());
    assert.deepEqual(r.bounds, T.bounds());
    assert.deepEqual([r.lift, r.belowM, r.shoreZ, r.cell], [1.5, T.BELOW_M, T.SHORE_Z, 8]);
  });
});

test('real saves: read, a marker in Vice City, only the two position sections change', { skip: !realSaves().length && 'no real saves on this computer' }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = T.read(jsav);
    if (r.problem) { assert.ok(['teleport_no_player'].includes(r.problem), `${slot} ${r.problem}`); continue; }
    assert.ok(['lucia', 'jason'].includes(r.character), slot);
    assert.ok(r.apart < 5, slot);
    const [b, log] = T.apply(jsav, { marker: { x: -1000.0, y: 250.5 } });
    assert.equal(log.length, 1, slot);
    const z = T.ground(-1000.0, 250.5).z;
    assert.deepEqual(positions(b), [[-1000.0, 250.5, z], [-1000.0, 250.5, z]], slot);
    const s0 = synth.sections(jsav), s1 = synth.sections(b);
    for (const h of Object.keys(s0)) if (![T.PED, T.SPAWN].includes(Number(h))) assert.equal(s1[h], s0[h], `${slot} ${Number(h).toString(16)}`);
    for (const h of [T.PED, T.SPAWN]) JSON.parse(s1[h]);
    assert.equal(T.read(b).character, r.character, slot);
  }
});
