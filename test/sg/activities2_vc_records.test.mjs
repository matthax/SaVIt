// Port of save-garage tests/test_activities2_vc_records.py: the separate VC pick completes the known best finishes and only
// the nine VC races. The races line at 'counter' leaves the VC records alone; at 'full' (1.49.0) it writes them too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as synth from './synth.mjs';
import * as A from '../../lib/sg/activities2.mjs';
import * as challenges from '../../lib/sg/challenges.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as money from '../../lib/sg/money.mjs';
import { loads } from '../../lib/sg/py.mjs';
import { PAIRS_KEY, INTS_KEY, persistent, pairKey } from './activities2_synth.mjs';

const ST = 'story000';
const CODES = [A.FINISHED, A.FIRST, A.SECOND, A.THIRD];
const ALL_PAIRS = new Set([...A.VC_CONTENT, ...A.VC_SEEN].flatMap((c) => CODES.map((u) => pairKey([c, u]))));
const SEEN = [566092368577751366n, 5011198388505251623n, 6317117338289436623n];
const FOREIGN_PAIR = [1234567890123456789n, A.FIRST];
const FOREIGN_INT = [0x11223344, 7];
const VC_ONLY = { lines: ['vc'], level: 'full', unverified_ok: true };
const same = (x, y) => { assert.ok(x[0].equals(y[0])); assert.deepEqual(x[1], y[1]); };
const keys = (pairs) => new Set(pairs.map(pairKey));

// overrides: Map 'base|qual' -> value
function stats(won, overrides = new Map()) {
  const n = won ? 1 : 0;
  let rows = A.RACES.flatMap((r) => ['raceswon', 'racesplayed'].map((b) => ['u32', b, r, ST, n]));
  for (const [g, , size] of A.RACE_GROUPS) {
    const k = won ? size : 0;
    rows = rows.concat(['uniqueraceswon', 'uniqueracesplayed', 'raceswon', 'racesplayed', 'racescompleted', 'firstplacereached'].map((b) => ['u32', b, g, ST, k]));
  }
  rows.push(['u32', 'uniqueraceswon', 0, ST, A.RACES.length * n], ['float', 'totalprogressmade', 'uniqueraceswon', ST, 100.0 * n],
    ['float', 'totalprogressmade', 0, ST, 1.0 * n]);
  for (const [key, , [base, qual, owner], percent] of A.LINES) {
    if (key !== 'races') rows.push(['u32', base, qual, owner, 0], ['float', 'totalprogressmade', percent, ST, 0]);
  }
  rows.push(['u32', A.B_DECKS, 0, ST, 0]);
  for (const [game] of A.ARCADE) rows.push(['bool', 'started', 0, game, false]);
  return synth.stats_section(rows.map(([kind, b, q, o, v]) => [kind, b, q, o, overrides.has(`${b}|${q}`) ? overrides.get(`${b}|${q}`) : v]));
}

// ContentPools with an empty pool and the VC pool holding the [ContentId, unlock] pairs
function pool(pairs, array = true) {
  const vc = { $key: '0x84f50707', '$0x9147ec30': [{ $data: '0x03c08e80' }] };
  if (array) vc[PAIRS_KEY] = pairs.map(([c, u]) => ({ '$0x7ba4461c': BigInt(c), '$0x98bab591': { $data: '0x' + fl.hexid(u) } }));
  return synth.code_section(A.POOLS, { '$0x86ed7191': [{ $key: '0x1db1d389', '$0x9147ec30': [], [PAIRS_KEY]: [] }, vc] });
}

function save({ won = false, pairs = [], ints = [], pools = null, scripts = null, leaveOut = [], overrides } = {}) {
  const secs = [[fl.STATS, stats(won, overrides)], [challenges.SEC, synth.empty_challenges()], [A.POOLS, pools ?? pool(pairs)],
    [A.SCRIPT_PERSISTENT, scripts ?? persistent(ints)]];
  return synth.container(secs.filter(([h]) => !leaveOut.includes(h)));
}

// [VC pool pairs, [[int key, value]]] in file order
function records(b) {
  const secs = synth.sections(b);
  const states = loads(secs[A.POOLS])[fl.CODE][fl.key(A.POOLS)]['$0x86ed7191'];
  const pairs = states[1][PAIRS_KEY].map((x) => [BigInt(x['$0x7ba4461c']), parseInt(x['$0x98bab591'].$data, 16)]);
  const rows = loads(secs[A.SCRIPT_PERSISTENT])['$0x24d043f2']['$0xc5c89169']['$0x45a134ec'][INTS_KEY];
  return [pairs, rows.map((r) => [parseInt(r['$0x6098a50e'].$data, 16), Number(r['$0xf4e53011'])])];
}

test('records: an empty save gets every pair and int', () => {
  const [out, log] = A.apply(save({ pairs: [FOREIGN_PAIR], ints: [FOREIGN_INT] }), VC_ONLY);
  const [pairs, ints] = records(out);
  assert.equal(pairs.length, keys(pairs).size);
  assert.deepEqual(keys(pairs), new Set([...ALL_PAIRS, pairKey(FOREIGN_PAIR)]));
  assert.deepEqual(new Map(ints), new Map([FOREIGN_INT, ...A.VC_BEST.map((k) => [k, A.FIRST])]));
  assert.ok(log.map((x) => x.what).includes('race_records'));
});

test('records: a partial save only gets what is missing', () => {
  const have = [...CODES.map((u) => [A.VC_CONTENT[0], u]), [A.VC_CONTENT[1], A.FINISHED], [A.VC_CONTENT[1], A.THIRD]];
  const [kThird, kSecond, kFirst] = A.VC_BEST;
  const ints = [[kThird, A.THIRD - 2 ** 32], [kSecond, A.SECOND], [kFirst, A.FIRST]];
  const [out] = A.apply(save({ pairs: have, ints }), VC_ONLY);
  const [pairs, now] = records(out);
  assert.deepEqual(pairs.slice(0, have.length), have);                // what was there stays where it was
  assert.deepEqual(keys(pairs), ALL_PAIRS);
  assert.equal(pairs.length, ALL_PAIRS.size);
  assert.deepEqual(now.slice(0, 3), [kThird, kSecond, kFirst].map((k) => [k, A.FIRST]));
  assert.deepEqual(new Set(now.map(([k]) => k)), new Set(A.VC_BEST));
});

test('records: a complete save is left as it is', () => {
  const all = [...ALL_PAIRS].sort().map((k) => { const [c, u] = k.split('|'); return [BigInt(c), Number(u)]; });
  const b = save({ won: true, pairs: all, ints: A.VC_BEST.map((k) => [k, A.FIRST]) });
  const r = A.apply(b, VC_ONLY);
  assert.equal(r[0], b);
  assert.deepEqual(r[1], []);
});

test('records: a second run changes nothing', () => {
  const [out] = A.apply(save(), VC_ONLY);
  same(A.apply(out, VC_ONLY), [out, []]);
});

test('records: only the records missing still writes', () => {
  const [out, log] = A.apply(save({ won: true }), VC_ONLY);
  assert.ok(!out.equals(save({ won: true })));
  assert.deepEqual(log.map((x) => x.what), ['race_records']);
});

test('records: only the two sections change', () => {
  const b = save({ won: true, ints: [FOREIGN_INT] });
  const before = synth.sections(b), after = synth.sections(A.apply(b, VC_ONLY)[0]);
  assert.equal(before[fl.STATS], after[fl.STATS]);
  assert.notEqual(before[A.POOLS], after[A.POOLS]);
  assert.notEqual(before[A.SCRIPT_PERSISTENT], after[A.SCRIPT_PERSISTENT]);
});

test('records: an unknown int value is kept', () => {
  const [out] = A.apply(save({ ints: [[A.VC_BEST[0], 42]] }), VC_ONLY);
  assert.equal(new Map(records(out)[1]).get(A.VC_BEST[0]), 42);
});

test('records: races counter leaves the records alone, full writes them', () => {
  const b = save();
  for (const [level, story, won] of [['counter', 30, 0], ['full', A.RACES.length, 1]]) {
    const [out] = A.apply(b, { lines: ['races'], level, unverified_ok: true });
    if (level === 'counter') assert.deepEqual(records(out), records(b));
    else {
      assert.deepEqual(keys(records(out)[0]), ALL_PAIRS);
      assert.deepEqual(new Set(records(out)[1].filter(([, v]) => v === A.FIRST).map(([k]) => k)), new Set(A.VC_BEST));
    }
    const st = synth.stats_of(out);
    assert.equal(st.value('uniqueraceswon'), story, level);
    assert.ok(A.RACES.every((r) => st.value('raceswon', r) === won), level);
  }
});

test('records: complete all at counter leaves the records alone', () => {
  const b = save();
  const [out] = A.apply(b, { lines: 'all', level: 'counter', unverified_ok: true });
  assert.deepEqual(records(out), records(b));
  assert.equal(synth.stats_of(out).value('uniqueraceswon'), 30);
});

test('records: vc requires full and explicit consent', () => {
  const b = save();
  assert.throws(() => A.apply(b, { lines: ['vc'] }), (e) => e instanceof fl.FeatureError && e.code === 'unverified');
  assert.throws(() => A.apply(b, { ...VC_ONLY, level: 'counter' }), (e) => e instanceof fl.FeatureError && e.code === 'bad_request');
});

test("records: the pool's older content is won too and kept where it was", () => {
  const [out] = A.apply(save(), VC_ONLY);
  assert.deepEqual(keys(records(out)[0].filter(([c]) => SEEN.includes(c))), new Set(SEEN.flatMap((c) => CODES.map((u) => pairKey([c, u])))));
  const kept = SEEN.flatMap((c) => [A.FIRST, A.THIRD].map((u) => [c, u]));
  const [pairs] = records(A.apply(save({ pairs: kept }), VC_ONLY)[0]);
  assert.deepEqual(pairs.slice(0, kept.length), kept);
  const keptK = keys(kept);
  assert.deepEqual(pairs.filter(([c]) => SEEN.includes(c)).slice(kept.length),
    SEEN.flatMap((c) => CODES.map((u) => [c, u])).filter((p) => !keptK.has(pairKey(p))));
});

test('records: a repeated key is raised everywhere and not added again', () => {
  const key = A.VC_BEST[0];
  const [out] = A.apply(save({ ints: [[key, A.THIRD - 2 ** 32], FOREIGN_INT, [key, A.SECOND]] }), VC_ONLY);
  const ints = records(out)[1];
  assert.deepEqual(ints.filter(([k]) => k === key).map(([, v]) => v), [A.FIRST, A.FIRST]);
  assert.deepEqual(ints[1], FOREIGN_INT);
});

const NO_VC_POOL = synth.code_section(A.POOLS, { '$0x86ed7191': [{ $key: '0x1db1d389', '$0x9147ec30': [], [PAIRS_KEY]: [] }] });
const CASES = { 'no VC pool': { pools: NO_VC_POOL }, 'no ContentPools': { leaveOut: [A.POOLS] },
  'no ScriptContentPersistent': { leaveOut: [A.SCRIPT_PERSISTENT] }, 'no pairs array': { pools: pool([], false) },
  'no ints array': { scripts: persistent([], false) },
  'invalid unlock': { pools: pool([FOREIGN_PAIR]).replace('"$data":"0x6d65fff1"', '"$other":0') } };

test('without the records: unsupported saves cannot pick vc', () => {
  for (const [name, c] of Object.entries(CASES)) {
    const b = save(c);
    assert.equal(A.read(b).vc.available, false, name);
    assert.throws(() => A.apply(b, VC_ONLY), (e) => e instanceof money.SaveError && e.code === 'layout_changed', name);
    const [out] = A.apply(b, { lines: ['races'], level: 'counter' });
    assert.equal(synth.stats_of(out).value('uniqueraceswon'), 30, name);
  }
});

test('reading: vc stays available after race completion', () => {
  const b = save({ won: true });
  const a = A.read(b);
  const races = a.lines.find((l) => l.key === 'races');
  assert.ok(races.done_line);
  assert.ok(!a.possible.includes('races'));
  assert.deepEqual(a.vc, { label: "Hit 'n' Run VC", reward: 'Front & Rear Underglow', counter: 9, of: 9, available: true, done_line: false });
  assert.ok(A.read(A.apply(b, VC_ONLY)[0]).vc.done_line);
});

// The Python test goes through savedit.apply({'completion': {'activities2': ...}}): the same edit through A.apply here, and
// through Savit's savedit.apply (lib/sg/apply.mjs) below, which must come out the same.
test('stats: vc updates only its races and its part of the checklist (A.apply)', () => {
  const b = save();
  const [out] = A.apply(b, VC_ONLY);
  const st = synth.stats_of(out);
  for (const r of A.RACES) {
    const n = A.VC_RACES.includes(r) ? 1 : 0;
    assert.deepEqual([st.value('raceswon', r), st.value('racesplayed', r)], [n, n]);
  }
  for (const [g] of A.RACE_GROUPS) {
    for (const base of ['uniqueraceswon', 'uniqueracesplayed', 'raceswon', 'racesplayed', 'racescompleted', 'firstplacereached']) {
      assert.equal(st.value(base, g), g === 'vcgroup' ? 9 : 0, `${base}/${g}`);
    }
  }
  assert.equal(st.value('uniqueraceswon'), 9);
  assert.ok(Math.abs(st.value('totalprogressmade', 'uniqueraceswon') - fl.pct32(9, 30)) < 1e-6);
  assert.equal(synth.sections(b)[challenges.SEC], synth.sections(out)[challenges.SEC]);
});

test('stats: through savedit.apply', async () => {
  const { apply } = await import('../../lib/sg/apply.mjs');
  const b = save();
  const [out] = await apply(b, { completion: { activities2: VC_ONLY } });
  assert.ok(out.equals(A.apply(b, VC_ONLY)[0]));
  assert.equal(synth.stats_of(out).value('uniqueraceswon'), 9);
  assert.equal(synth.sections(b)[challenges.SEC], synth.sections(out)[challenges.SEC]);
});

test('stats: partial vc race counters follow the PS5 experiment', () => {
  const ov = new Map([['uniqueraceswon|0', 30], ['uniqueraceswon|vcgroup', 2], ['uniqueracesplayed|vcgroup', 4], ['raceswon|vcgroup', 2],
    ['racesplayed|vcgroup', 5], ['racescompleted|vcgroup', 5], ['firstplacereached|vcgroup', 2]]);
  for (const race of [0xba1e9b50, 0xc85c8052]) { ov.set(`raceswon|${race}`, 1); ov.set(`racesplayed|${race}`, 1); }
  const st = synth.stats_of(A.apply(save({ overrides: ov }), VC_ONLY)[0]);
  assert.equal(st.value('uniqueraceswon'), 37);
  for (const [base, want] of [['uniqueraceswon', 9], ['uniqueracesplayed', 9], ['raceswon', 9], ['racesplayed', 12],
    ['racescompleted', 12], ['firstplacereached', 9]]) assert.equal(st.value(base, 'vcgroup'), want, base);
});

test('stats: picking both options does not add nine to the checklist target', () => {
  const [out] = A.apply(save(), { ...VC_ONLY, lines: ['races', 'vc'], level: { races: 'counter', vc: 'full' } });
  assert.equal(synth.stats_of(out).value('uniqueraceswon'), 30);
  assert.deepEqual(keys(records(out)[0]), ALL_PAIRS);
});
