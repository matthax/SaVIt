// lib/sg/fog.mjs: ports of tests/test_fog_full.py and test_fog_leave.py (small synthetic saves), and the real-save
// checks of test_fog_leave.py run on the real saves of this computer (read only, in memory).
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as fog from '../../lib/sg/fog.mjs';
import * as fogdata from '../../lib/sg/fogdata.mjs';
import * as fogleave from '../../lib/sg/fogleave.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as synth from './synth.mjs';
import { realSaves } from './real.mjs';

const code = (fn) => { try { fn(); } catch (e) { if (e instanceof fl.FeatureError) return e.code; throw e; } return undefined; };
const NAMES = fogdata.NAMED.map((n) => n.slice('region_'.length));
const fogSec = (entries) => synth.code_section(fog.SEC, { [fog.K_VERSION]: fog.VERSION,
  [fog.K_LIST]: entries.map(([i, t]) => ({ [fog.K_ID]: i, [fog.K_TYPE]: t })) });
const regions = (b) => fog._regions(synth.sections(b)[fog.SEC])[1];
const listed = (b) => new Set(regions(b).map(([i]) => i));
const noChange = (res, b) => { assert.equal(res[0], b); assert.deepEqual(res[1], []); };

function save(entries, { visited = ['keylento', 'shoelesskeys'], rows = true } = {}) {
  const sec = [[fog.SEC, fogSec(entries)]];
  if (rows) {
    const st = NAMES.map((n) => ['bool', fog.VISITED, 'region_' + n, fl.STORY, visited.includes(n)]);
    st.push(['int32', 'numworkouts', 0, 'charjason', 7]);
    sec.push([fl.STATS, synth.stats_section(st)]);
  }
  return synth.container(sec);
}
const start = () => save([[fog.REGION_ID.keylento, 2], [fogdata.CELLS[5], 1], [fog.REGION_ID.shoelesskeys, 2], [fog.REGION_ID.maroonkey, 2]]);
function visited(b) {
  const st = new fl.Stats(synth.sections(b)[fl.STATS]);
  return Object.fromEntries(NAMES.map((n) => [n, st.value(fog.VISITED, fog.REGION_ID[n], fl.STORY)]));
}

describe('fog: the full map (test_fog_full)', () => {
  test('tables', () => {
    assert.deepEqual([fogdata.NAMED.length, fogdata.CELLS.length], [52, 837]);
    assert.deepEqual(fogdata.CELLS, [...new Set(fogdata.CELLS)].sort((a, b) => a - b));
    assert.equal(fog.KNOWN.size, fog.MAP_TOTAL);
    assert.ok(!fog.NAMED_IDS.some((i) => fogdata.CELLS.includes(i)));
  });
  test('reveal appends in order', () => {
    const have = [[fogdata.CELLS[500], 1], [fog.NAMED_IDS[3], 2], [fogdata.CELLS[7], 1]];
    const b = save(have, { rows: false });
    const [out, log] = fog.apply(b, 'known');
    const after = regions(out);
    assert.deepEqual(after.slice(0, 3), have);
    const ids = new Set(have.map(([i]) => i));
    assert.deepEqual(after.slice(3), fog.ORDER.filter((i) => !ids.has(i)).map((i) => [i, fog.KNOWN.get(i)]));
    assert.equal(after.length, 889);
    assert.equal(fog.read(out).missing, 0);
    assert.deepEqual(log, [{ what: 'world', label: 'Map regions revealed', from: 3, to: 889 }]);
    noChange(fog.apply(out, 'known'), out);
  });
  test('a full map has nothing to add', () => {
    const b = save([...fog.ORDER].reverse().map((i) => [i, fog.KNOWN.get(i)]), { rows: false });
    noChange(fog.apply(b, 'known'), b);
    const r = fog.read(b);
    assert.deepEqual([r.regions, r.unknown, r.missing], [889, 0, 0]);
  });
  test('refused layouts', () => {
    const bad = (t) => synth.container([[fog.SEC, t]]);
    const top = (v, list) => `{"${fl.CODE}":{"${fl.key(fog.SEC)}":{"${fog.K_VERSION}":${v},"${fog.K_LIST}":${list}}}}`;
    assert.equal(fog.read(bad(top(8, '[]'))).problem, 'fog_version');
    assert.equal(fog.read(bad(top(9, `[{"${fog.K_ID}":5,"${fog.K_TYPE}":3}]`))).problem, 'fog_entry');
    assert.equal(fog.read(bad(top(9, `[{"${fog.K_ID}":5,"${fog.K_TYPE}":1},{"${fog.K_ID}":5,"${fog.K_TYPE}":1}]`))).problem, 'fog_repeat');
    assert.equal(fog.read(bad(top(9, `[{"${fog.K_ID}":${fog.NAMED_IDS[0]},"${fog.K_TYPE}":1}]`))).problem, 'fog_entry');
    assert.equal(code(() => fog.apply(bad(top(9, '{}')), 'known')), 'layout_changed');
  });
});

describe('fog: read the named regions', () => {
  test('named regions', () => {
    const r = fog.read(start());
    assert.deepEqual([r.visited, r.visitedMissing], [2, 50]);
    assert.equal(r.namedRegions.length, 52);
    const by = Object.fromEntries(r.namedRegions.map((x) => [x.key, x]));
    const clearMaroon = new Set(fog.CLEAR.maroonkey); clearMaroon.delete(fogdata.CELLS[5]);
    assert.deepEqual(by.maroonkey, { key: 'maroonkey', name: 'Maroon Key', revealed: true, visited: false, keptCovered: 836 - clearMaroon.size });
    assert.equal(by.keylento.visited, true);
    assert.equal(by.saintattawayislands.keptCovered, by.zephyrislands.keptCovered);
    assert.equal(Math.min(...r.namedRegions.map((x) => x.keptCovered)), by.saintattawayislands.keptCovered);
    assert.equal(r.leaveDefault, 'saintattawayislands');
    assert.deepEqual(new Set(Object.keys(fog.PLACE)), new Set(NAMES));
  });
  test('default when Maroon Key is visited', () => {
    assert.equal(fog.read(save([], { visited: ['maroonkey'] })).leaveDefault, 'saintattawayislands');
    const r = fog.read(save([], { visited: ['saintattawayislands', 'framptonislands', 'zephyrislands'] }));
    assert.ok(![...fog.AVOID, 'saintattawayislands'].includes(r.leaveDefault));
    const everything = fog.read(save([], { visited: NAMES }));
    assert.equal(everything.leaveDefault, null);
    assert.equal(everything.visitedMissing, 0);
  });
  test('no stats', () => {
    const r = fog.read(save([], { rows: false }));
    assert.deepEqual([r.visited, r.visitedMissing, r.leaveDefault], [null, 0, null]);
  });
});

describe('fog: reveal', () => {
  test('known marks every region visited', () => {
    const [out, log] = fog.apply(start(), 'known');
    assert.equal(listed(out).size, 889);
    assert.ok(Object.values(visited(out)).every((v) => v));
    assert.deepEqual(log, [{ what: 'world', label: 'Map regions revealed', from: 4, to: 889 },
      { what: 'world', label: 'Map regions visited', from: 2, to: 52 }]);
    assert.equal(new fl.Stats(synth.sections(out)[fl.STATS]).value('numworkouts', 0, 'charjason'), 7);
    noChange(fog.apply(out, 'known'), out);
  });
  test('a full map still gets its flags', () => {
    const b = save(fog.ORDER.map((i) => [i, fog.KNOWN.get(i)]));
    assert.equal(fog.read(b).missing, 0);
    const [out, log] = fog.apply(b, 'known');
    assert.deepEqual(log, [{ what: 'world', label: 'Map regions visited', from: 2, to: 52 }]);
    assert.equal(synth.sections(out)[fog.SEC], synth.sections(b)[fog.SEC]);
  });
  test('without stats the map alone', () => {
    const [out, log] = fog.apply(save([], { rows: false }), 'known');
    assert.equal(listed(out).size, 889);
    assert.equal(log.length, 1);
  });
});

describe('fog: leave one region', () => {
  test('leave a covered region', () => {
    const b = start();
    const before = listed(b);
    const [out, log] = fog.apply(b, { leave: 'hamlet' });
    const ids = listed(out);
    assert.ok(!ids.has(fog.REGION_ID.hamlet));
    assert.ok(fog.NAMED_IDS.filter((i) => i !== fog.REGION_ID.hamlet).every((i) => ids.has(i)));
    const cells = new Set(fogdata.CELLS);
    const want = new Set([...[...before].filter((i) => cells.has(i)), ...fog.CLEAR.hamlet]);
    assert.deepEqual(new Set([...ids].filter((i) => cells.has(i))), want);
    assert.ok(ids.size < 889);
    const v = visited(out);
    assert.equal(v.hamlet, false);
    assert.ok(Object.entries(v).every(([n, x]) => n === 'hamlet' || x));
    assert.deepEqual(log.at(-1), { what: 'world', label: 'Map regions visited', from: 2, to: 51 });
    const r = fog.read(out);
    assert.deepEqual([r.missing, r.visitedMissing, r.leaveDefault], [889 - ids.size, 1, 'hamlet']);
    const kept = fog.read(b).namedRegions.find((x) => x.key === 'hamlet').keptCovered;
    assert.equal(r.missing, 1 + kept);
    noChange(fog.apply(out, { leave: 'hamlet' }), out);
    const [full] = fog.apply(out, 'known');
    assert.deepEqual([listed(full).size, Object.values(visited(full)).every((x) => x)], [889, true]);
  });
  test('a region already on the map is refused', () => {
    assert.equal(code(() => fog.apply(start(), { leave: 'maroonkey' })), 'fog_leave_revealed');
  });
  test('a map with every named region has none to leave', () => {
    const b = save(fog.ORDER.filter((i) => fog.KNOWN.get(i) === fog.NAMED).map((i) => [i, fog.KNOWN.get(i)]));
    const r = fog.read(b);
    assert.equal(r.leaveDefault, null);
    assert.ok(r.namedRegions.every((x) => x.revealed));
    assert.equal(r.visitedMissing, 50);
    for (const n of ['abismokey', 'hamlet']) assert.equal(code(() => fog.apply(b, { leave: n })), 'fog_leave_revealed');
    const [out] = fog.apply(b, 'known');
    assert.ok(Object.values(visited(out)).every((x) => x));
  });
  test('refusals', () => {
    const b = start();
    assert.equal(code(() => fog.apply(b, { leave: 'keylento' })), 'fog_leave_visited');
    assert.equal(code(() => fog.apply(save([], { rows: false }), { leave: 'hamlet' })), 'fog_leave_visited');
    for (const bad of [{ leave: 'nowhere' }, { leave: 'hamlet', x: 1 }, 'all', null, { leave: ['hamlet'] }]) {
      assert.equal(code(() => fog.apply(b, bad)), 'bad_request', JSON.stringify(bad));
    }
  });
});

describe('fog: what CLEAR holds', () => {
  test('the snapshots', () => {
    assert.equal(fogleave.SNAPSHOTS.length, 13);
    const held = new Set();
    for (const [, nb, cb] of fogleave.SNAPSHOTS) {
      assert.ok(BigInt('0x' + nb) < 1n << BigInt(fogdata.NAMED.length));
      assert.ok(BigInt('0x' + cb) < 1n << BigInt(fogdata.CELLS.length));
      const c = BigInt('0x' + cb);
      fogdata.CELLS.forEach((x, k) => { if ((c >> BigInt(k)) & 1n) held.add(x); });
    }
    assert.deepEqual(new Set(Object.keys(fog.CLEAR)), new Set(Object.keys(fog.REGION_ID)));
    for (const n of ['keylento', 'shoelesskeys', 'maroonkey', 'grassrivers']) assert.equal(fog.CLEAR[n].size, 0, n);
    for (const n of ['saintattawayislands', 'framptonislands', 'zephyrislands']) assert.deepEqual(fog.CLEAR[n], held, n);
    const cells = new Set(fogdata.CELLS);
    assert.ok(Object.values(fog.CLEAR).every((s) => [...s].every((c) => cells.has(c))));
  });
});

const hasTrophydata = existsSync(new URL('../../lib/sg/trophydata.mjs', import.meta.url));
test('The Goodtime State is done only with the flags too', { todo: !hasTrophydata && 'needs trophydata' }, async () => {
  const trophydata = await import('../../lib/sg/trophydata.mjs');
  const state = (b) => trophydata.read(b).trophies.find((r) => r.id === 'the_goodtime_state').state;
  const whole = save(fog.ORDER.map((i) => [i, fog.KNOWN.get(i)]));
  assert.equal(state(whole), 'partial');
  assert.equal(state(fog.apply(whole, 'known')[0]), 'done');
});

// ---------------------------------------------------------------- the real saves (read only, in memory)
test('real saves: read, leave every open region, reveal all; only the map and stats sections change', { skip: !realSaves().length && 'no real saves on this computer' }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = fog.read(jsav);
    assert.equal(r.problem, null, slot);
    assert.equal(r.unknown, 0, slot);
    const have = regions(jsav);
    const ids = new Set(have.map(([i]) => i));
    const open = r.namedRegions.filter((x) => x.visited === false && !x.revealed).map((x) => x.key);
    for (const n of open) {
      const [out] = fog.apply(jsav, { leave: n });
      const after = regions(out);
      assert.deepEqual(after.slice(0, have.length), have, `${slot} ${n}`);
      const nw = after.slice(have.length).map(([i]) => i);
      assert.ok(!nw.some((i) => fog.KNOWN.get(i) === fog.CELL && !fog.CLEAR[n].has(i)), `${slot} ${n}`);
      assert.ok(!nw.includes(fog.REGION_ID[n]), `${slot} ${n}`);
      const [, vis] = fog._visited(new fl.Save(out));
      assert.deepEqual(Object.entries(vis).filter(([, v]) => !v).map(([k]) => k), [n], `${slot} ${n}`);
      const kept = r.namedRegions.find((x) => x.key === n).keptCovered;
      assert.equal(nw.filter((i) => fog.KNOWN.get(i) === fog.CELL).length + kept,
        r.missing - r.namedRegions.filter((x) => !x.revealed).length, `${slot} ${n}`);
    }
    const [out] = fog.apply(jsav, 'known');
    const r2 = fog.read(out);
    assert.deepEqual([r2.missing, r2.visitedMissing], [0, 0], slot);
    assert.ok([...ids].every((i) => listed(out).has(i)), slot);
    const s0 = synth.sections(jsav), s1 = synth.sections(out);
    for (const h of Object.keys(s0)) if (![fog.SEC, fl.STATS].includes(Number(h))) assert.equal(s1[h], s0[h], `${slot} ${Number(h).toString(16)}`);
    for (const h of [fog.SEC, fl.STATS]) JSON.parse(s1[h]);
  }
});
