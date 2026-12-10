// lib/sg/hoops.mjs: port of save-garage tests/test_hoops_shots.py (the scoring plan; its Apply-again cases use the
// owner's save and reapply, so they run here against the real saves of this computer instead), the full apply on a
// synthetic save, and read-only / in-memory checks on the real saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as H from '../../lib/sg/hoops.mjs';
import * as D from '../../lib/sg/discovery.mjs';
import * as checklist from '../../lib/sg/checklist.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as synth from './synth.mjs';
import { realSaves } from './real.mjs';

const ST = 'story000';
const has = (m) => fs.existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url));
const hx = (n) => '0x' + fl.hexid(n);
const PICK = { hoops: 'all', scored: true, county_counters: 'update' };     // the page's pick (reapply.PICKS)
const OLD = { ...PICK, shots: 'skip', eris: false };                         // what 1.48.0 wrote for it

class FakeStats {
  constructor({ shots = 0, jump = 0, layups = 0, streak = 0, eris = false } = {}) {
    this.v = new Map([[H.SHOTS.join('.'), shots], [H.JUMP_SHOTS.join('.'), jump], [H.LAYUPS.join('.'), layups], [H.STREAK.join('.'), streak], [H.ERIS.join('.'), eris]]);
  }
  value(base, q = 0, owner = null, dflt = null) { const k = `${base}.${q}`; return this.v.has(k) ? this.v.get(k) : dflt; }
}
const plan = (n, v = {}) => Object.fromEntries(H._scoring_plan(new FakeStats(v), n, 'floor', true).map(([k, nw]) => [k.join('.'), nw]));
const K = (x) => x.join('.');

// ---- test_hoops_shots.py, Plan
test("Plan: hotcrispy's page", () => {
  assert.deepEqual(plan(100, { shots: 8, jump: 8, layups: 0, streak: 6 }), { [K(H.SHOTS)]: 100, [K(H.JUMP_SHOTS)]: 100, [K(H.ERIS)]: true });
});
test('Plan: layups count towards the shots', () => {
  assert.deepEqual(plan(100, { shots: 30, jump: 10, layups: 20, streak: 4 }), { [K(H.SHOTS)]: 100, [K(H.JUMP_SHOTS)]: 80, [K(H.ERIS)]: true });
});
test("Plan: the player's own figures stay", () => {
  assert.deepEqual(plan(100, { shots: 360, jump: 240, layups: 120, streak: 25, eris: true }), {});
});
test('Plan: Eris only with every hoop', () => {
  assert.deepEqual(plan(90, { shots: 0, jump: 0 }), { [K(H.SHOTS)]: 90, [K(H.JUMP_SHOTS)]: 90, [K(H.STREAK)]: 1 });
});
test('Plan: switches', () => {
  assert.deepEqual(H._scoring_plan(new FakeStats(), 100, 'skip', false), []);
  assert.deepEqual(plan(0), {});
  assert.throws(() => H.apply(Buffer.alloc(0), { shots: 'max' }), fl.FeatureError);
});

// ---- a synthetic save: stats, the UniqueCollectibles table, the Discovery section and the challenges section
function save({ scored = [], found = scored, entries = {}, streak = 0, shots = 0, records = [[0x7cb6fc16, 49]] } = {}) {
  const rows = [];
  for (let n = 0; n < H.N_HOOPS; n++) rows.push(['bool', 'hoopfound', H.hoop_name(n), ST, found.includes(n)], ['bool', 'hoopscored', H.hoop_name(n), ST, scored.includes(n)]);
  for (const kind of ['hoopfound', 'hoopscored']) {
    const set = kind === 'hoopfound' ? found : scored;
    rows.push(['int32', kind, H.ALL, ST, set.length]);
    for (const [q] of H.COUNTIES) rows.push(['int32', kind, q, ST, set.filter((n) => H.COUNTY_OF.get(n) === q).length]);
  }
  rows.push(['float', 'totalprogressmade', H.ALL, ST, fl.pct32(scored.length, 90)], ['float', 'totalprogressmade', 0, ST, 0.0],
    ['int32', ...H.SHOTS, ST, shots], ['int32', ...H.JUMP_SHOTS, ST, shots], ['int32', ...H.LAYUPS, ST, 0], ['int32', ...H.STREAK, ST, streak],
    ['bool', ...H.ERIS, ST, false]);
  // the table: every hoop (reversed, so the index isn't the number) and one other collectible
  const keys = [fl.joaat('kentontreasure1'), ...Array.from({ length: H.N_HOOPS }, (_, i) => fl.joaat(H.hoop_name(H.N_HOOPS - 1 - i)))];
  const ent = (k, i) => (i === 0 ? [123, 7] : entries[H.N_HOOPS - i] ?? (scored.includes(H.N_HOOPS - i) ? H.SCORED_ENTRY : [0, 0]));
  const table = synth.code_section(H.SEC_TABLES, { [H.K_UNIQUE]: { [H.K_KEYS]: synth.col('int_array', keys.map((k) => k | 0)),
    [H.K_TIME]: synth.col('int_array', keys.map((k, i) => ent(k, i)[0])), [H.K_FLAGS]: synth.col('int_array', keys.map((k, i) => ent(k, i)[1])) } });
  const disc = synth.code_section(D.SEC, { [D.K_DISCOVERED]: [], [D.K_RECORDS]: records.map(([h, bits]) => ({ [D.K_NAME]: { $data: hx(h) }, [D.K_HASH]: 0,
    [D.K_BITS]: { $bits: bits, $content: 'int_array', $data: Array.from({ length: Math.ceil(bits / 32) }, (_, i) => (i ? '0x00000000' : '0x00000001')) } })) });
  const tracker = { $type: 1423554252, [fl.key('challengeId')]: { $data: hx(0xa3649639) }, [fl.key('isComplete')]: false,
    [fl.key('pSaveParam')]: { $type: 1, [fl.key('score')]: scored.length, [fl.key('sourceId')]: { [fl.key('BaseId')]: { $data: hx(fl.joaat('hoopscored')) },
      [fl.key('ItemId')]: { $data: hx(fl.joaat(H.ALL)) }, [fl.key('Scope')]: { $data: hx(fl.joaat(ST)) } } } };
  const chal = synth.code_section(0x3000010d, { [fl.key('savedChallengeSets')]: [{ [fl.key('challengeSetId')]: { $data: hx(0xc7cd04f0) }, [fl.key('savedChallenges')]: [tracker] }] });
  return synth.container([[fl.STATS, synth.stats_section(rows)], [H.SEC_TABLES, table], [D.SEC, disc], [0x3000010d, chal]]);
}

test('tables: 100 hoops in five counties, and their map categories', () => {
  assert.equal(H.COUNTY_OF.size, 100);
  assert.deepEqual(Object.values(H.COUNTY_TOTALS), [49, 18, 14, 14, 5]);
  assert.equal(H.MAP_CATEGORY.basketballhoopsvicedalecounty, 0x7cb6fc16);
  assert.equal(H.LABEL.basketballhoopsvicedalecounty, 'Vice-Dale');
});

test('read: the hoops, the counters, the table entries and the map', () => {
  const r = H.read(save({ scored: [59] }));
  assert.deepEqual([r.found, r.scored, r.total], [1, 1, 100]);
  assert.deepEqual(r.hoops[59], { n: 59, name: 'basketballhoop59', found: true, scored: true, table: [1, 5], county: 'Vice-Dale' });
  assert.deepEqual(r.hoops[0].table, [0, 0]);
  assert.deepEqual([r.counters.scored.all, r.counters.scored.consistent, r.counters.scored.countiesMatchMap], [1, true, true]);
  assert.deepEqual(r.map['Vice-Dale'], { category: '7cb6fc16', state: 'partial', bits: [1, 49], confirmed: true });
  assert.deepEqual(r.map.Kelly, { category: '007b0d05', state: 'not_started', bits: null, confirmed: false });
  assert.equal(r.mapToComplete, 0);
  assert.equal(r.possible.length, 99);
  assert.doesNotThrow(() => JSON.stringify(r));
});

test('apply: every hoop, the counters, the table, the page stats, the tracker and the whole counties\' map', () => {
  const b = save({ scored: [59], entries: { 3: [9, 9] } });
  const [out, log] = H.apply(b, {});
  const r = H.read(out);
  assert.deepEqual([r.found, r.scored, r.counters.found.consistent, r.counters.scored.consistent, r.counters.scored.countiesMatchMap], [100, 100, true, true, true]);
  assert.deepEqual(r.hoops[3].table, [9, 9]);                                     // an entry the game wrote otherwise is kept
  assert.ok(log.some((x) => x.what === 'table_entry_kept' && x.hoop === 3));
  assert.ok(r.hoops.filter((x) => x.n !== 3).every((x) => x.table[0] === 1 && x.table[1] === 5));
  const st = synth.stats_of(out);
  assert.equal(st.value('totalprogressmade', H.ALL), 100.0);
  assert.deepEqual([r.shots.shots, r.shots.jumpShots, r.shots.streak, r.eris], [100, 100, 1, true]);
  assert.ok(Math.abs(st.value(...checklist.OVERALL) - checklist.overall(st)) <= 2e-6);
  assert.deepEqual([r.map['Vice-Dale'].state, r.map.Mariana.state, r.map.Kelly.state], ['complete', 'complete', 'not_started']);
  assert.ok(log.some((x) => x.what === 'discovery_move') && log.some((x) => x.what === 'discovery_add'));
  const t = new fl.Save(out).text(0x3000010d);
  assert.ok(t.includes(`"${fl.key('score')}":100`));                               // the tracker followed hoopscored 1 -> 100
  const kept = { ...synth.sections(b) }, now = synth.sections(out);
  assert.equal(now[H.SEC_TABLES].length, kept[H.SEC_TABLES].length);             // 0 -> 1 and 0 -> 5 for 98 hoops: same width
  assert.notEqual(now[H.SEC_TABLES], kept[H.SEC_TABLES]);
  const [again, log2] = H.apply(out, {});
  assert.equal(again, out);
  assert.deepEqual(log2, []);
});

test('apply: found only, chosen hoops, skips and refusals', () => {
  const b = save();
  const [f, flog] = H.apply(b, { hoops: [1, 2, '3'], scored: false });
  const r = H.read(f);
  assert.deepEqual([r.found, r.scored], [3, 0]);
  assert.ok(!flog.some((x) => x.what === 'table_entry'));
  const [s, slog] = H.apply(b, { hoops: [5], county_counters: 'skip', map: 'skip', shots: 'skip' });
  assert.deepEqual(slog.filter((x) => x.what === 'county_counters_skipped').map((x) => x.kind), ['hoopfound', 'hoopscored']);
  assert.equal(H.read(s).counters.scored.Mariana, 0);
  assert.equal(H.read(s).shots.shots, 0);
  assert.throws(() => H.apply(b, { hoops: [100] }), (e) => e.code === 'unknown_hoop');
  assert.throws(() => H.apply(b, { hoops: 'some' }), (e) => e.code === 'bad_request');
  assert.throws(() => H.apply(b, { county_counters: 'x' }), (e) => e.code === 'bad_request');
  assert.throws(() => H.apply(b, { map: 'x' }), (e) => e.code === 'bad_request');
  assert.throws(() => H.apply(b, { eris: 1 }), (e) => e.code === 'bad_request');
});

test('apply: a save already scored gets the page stats and the map on Apply again', () => {
  const all = Array.from({ length: 100 }, (_, i) => i);
  const [out, log] = H.apply(save({ scored: all, shots: 3, streak: 3 }), PICK);
  assert.deepEqual(log.filter((x) => x.what !== 'discovery_move' && x.what !== 'discovery_add' && x.what !== 'tracker_kept').map((x) => x.label).filter(Boolean).sort(),
    ['100% completion (overall figure)', 'Basketball: Eris challenge complete', 'Basketball: jump shots', 'Basketball: shots'].sort());
  const r = H.read(out);
  assert.deepEqual([r.shots.shots, r.shots.streak, r.eris, r.map['Vice-Dale'].state], [100, 3, true, 'complete']);
  const [old] = H.apply(save({ scored: all, shots: 3, streak: 3 }), { ...OLD, map: 'skip' });
  assert.deepEqual([H.read(old).shots.shots, H.read(old).eris], [3, false]);
});

test('ApplyAgain: the owner\'s save through reapply and savedit.apply', { todo: !has('reapply') && 'needs reapply and savedit.apply' }, () => {});

// ---- real saves, in memory
const skip = !realSaves().length && 'no real saves on this computer';
test('real saves: read, and apply changes only the stats, table, Discovery and challenges sections', { skip }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = H.read(jsav);
    assert.equal(r.hoops.length, 100, slot);
    assert.ok(r.hoops.every((x) => x.table !== null), slot);
    assert.equal(r.counters.scored.consistent, true, slot);
    assert.doesNotThrow(() => JSON.stringify(r), slot);
    const [out, log] = H.apply(jsav, PICK);
    const a = synth.sections(jsav), o = synth.sections(out);
    for (const k of Object.keys(a)) {
      JSON.parse(o[k]);
      if (![fl.STATS, H.SEC_TABLES, D.SEC, 0x3000010d].includes(Number(k))) assert.equal(o[k], a[k], `${slot} ${k}`);
    }
    assert.equal(synth.stats_skeleton(o[fl.STATS]), synth.stats_skeleton(a[fl.STATS]), slot);
    assert.equal(log.filter((x) => x.what === 'hoops_experimental' || x.experimental).length, 0, slot);
    const r2 = H.read(out);
    assert.deepEqual([r2.scored, r2.counters.scored.consistent, r2.eris], [100, true, true], slot);
    assert.equal(r2.map['Vice-Dale'].state, 'complete', slot);
    assert.equal(H.apply(out, PICK)[0], out, slot);
    const [skipOut] = H.apply(jsav, OLD);
    const b0 = H.read(jsav).shots, b1 = H.read(skipOut).shots;
    assert.deepEqual([b1.shots, b1.jumpShots, b1.layups, b1.streak], [b0.shots, b0.jumpShots, b0.layups, b0.streak], slot);   // skip keeps the old behaviour
  }
});
