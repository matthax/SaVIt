// lib/sg/tasks.mjs: the optional-tasks report on a synthetic save, the counter-only apply (the tasks part of
// save-garage tests/test_completion_100.py CounterOnly), and read-only / in-memory checks on the real saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from '../../lib/sg/tasks.mjs';
import * as checklist from '../../lib/sg/checklist.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import { dumps } from '../../lib/sg/py.mjs';
import * as synth from './synth.mjs';
import { realSaves } from './real.mjs';

const ST = 'story000';
const has = (m) => fs.existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url));
const script = (sec, payload) => dumps({ [T.SCRIPT]: { [fl.key(sec)]: { [T.SCRIPT_INNER]: payload } } });
const MALL = 0x845ad609, PEACH = 0xd06a1205, STORY = 0x98c85f2a, SPIN = 0x11609837, OTHER = 0x0badf00d;

function stats_save({ sidetasks = 0, tasks_pct = 0.0, cleared = 0, gangs_pct = 0.0, overall = 0.0 } = {}) {
  const rows = [['int32', 'sidetaskscompleted', 0, ST, sidetasks], ['int32', 'ganglocationscleared', 'allgangs', ST, cleared]];
  for (const ln of checklist.LINES) rows.push(['float', 'totalprogressmade', ln.qual, ST, ln.key === 'optionaltasks' ? tasks_pct : ln.key === 'gangs' ? gangs_pct : 0.0]);
  rows.push(['float', 'totalprogressmade', 0, ST, overall]);
  return rows;
}

// stats plus the three sections read() needs: two optional records (one of them also story), one story record, the
// medal of an unplayed side mission and of a mission never passed
function fullSave({ counter = 2 } = {}) {
  const rows = stats_save({ sidetasks: counter, tasks_pct: T.percent_for(counter) });
  rows.push(['int32', 'highestmedal', 0, SPIN, 0], ['int32', 'highestmedal', 0, 'csc_drt_cnvy', 0], ['int32', 'highestmedal', 0, 'cti_mech_stfc', 0],
    ['int32', 'highestmedal', 0, 'csc_drt_mall', 2]);
  const recs = [[MALL, 2], [PEACH, 3], [STORY, 1]].map(([h, t]) => ({ [T.K_ID]: { $data: '0x' + fl.hexid(h) }, [T.K_TYPE]: t }));
  return synth.container([[fl.STATS, synth.stats_section(rows)],
    [T.SEC_COMPLETION, script(T.SEC_COMPLETION, { [T.K_RECORDS]: recs })],
    [T.SEC_DISCOVERY, synth.code_section(T.SEC_DISCOVERY, { [T.K_FLAGSTATE]: [{ [T.K_NAME]: { $data: '0x' + fl.hexid(SPIN) }, [T.K_STATEFLAGS]: 6 }] })],
    [T.SEC_AMBIENT, script(T.SEC_AMBIENT, { [T.K_AO]: [{ [T.K_AO_ID]: MALL | 0, [T.K_AO_FLAGS]: 0, [T.K_AO_STATE]: 3 },
      { [T.K_AO_ID]: { $data: '0x' + fl.hexid(OTHER) }, [T.K_AO_FLAGS]: 1, [T.K_AO_STATE]: 1 }] })]]);
}

test('percent_for and THRESHOLD', () => {
  assert.equal(T.THRESHOLD, 102);
  assert.equal(T.percent_for(100), 99.0);
  assert.equal(T.percent_for(102), 100.0);
  assert.equal(T.percent_for(0), 0.0);
});

test('records and read: the optional tasks done, known missing, side missions and missions never passed', () => {
  const b = fullSave();
  assert.deepEqual(T.records(new fl.Save(b)), [[MALL, 2], [PEACH, 3], [STORY, 1]]);
  const r = T.read(b);
  assert.deepEqual(r.records, { story: 1, optional: 1, 'story and optional': 1 });
  assert.deepEqual([r.counter.value, r.counter.records, r.counter.consistent], [2, 2, true]);
  assert.equal(r.checklist.percentConsistent, true);
  assert.equal(r.checklist.weight, 6);
  assert.deepEqual(r.done.map((x) => [x.id, x.title, x.mission, x.type, x.ambientObjective]),
    [[fl.hexid(MALL), 'Mall Rats', 'csc_drt_mall', 'optional', true], [fl.hexid(PEACH), 'PEACH!', 'csc_mlm_initi', 'story and optional', false]]);
  assert.equal(r.missing, 98);
  assert.equal(r.left, 100);
  assert.equal(r.knownMissing.length, T.KNOWN_OPTIONAL.size - 2);
  assert.ok(r.knownMissing.every((x, i, a) => i === 0 || ((parseInt(a[i - 1].id, 16) | 0) < (parseInt(x.id, 16) | 0))));   // signed order
  const spin = r.sideMissions.find((x) => x.mission === 'com_dlr_cook');
  assert.deepEqual([spin.state, spin.mapFlags, spin.grade, spin.contact], ['not done', '0x6', 'likely', 'Tyrone']);
  assert.equal(r.sideMissions.length, T.SIDE_MISSIONS.size);
  assert.equal(r.sideMissions[0].title, 'Spin on This');
  const np = Object.fromEntries(r.notPassed.map((x) => [x.id, x]));
  assert.ok(!(fl.hexid(fl.joaat('csc_drt_mall')) in np));                                  // has a record
  assert.ok(np[fl.hexid(SPIN)].countsAs.startsWith('optional task (likely'));
  assert.equal(np[fl.hexid(fl.joaat('cti_mech_stfc'))].countsAs, 'story mission');
  if (has('statnames')) {
    const cnvy = np[fl.hexid(fl.joaat('csc_drt_cnvy'))];
    assert.deepEqual([cnvy.mission, cnvy.title, cnvy.strandDone], ['csc_drt_cnvy', 'Twist Wrist, Smash, Grab', ['optional']]);
  }
  assert.equal(r.editable, false);
  assert.doesNotThrow(() => JSON.stringify(r));
});

// ---- test_completion_100.py, CounterOnly (the tasks part)
const sb = (o) => synth.container([[fl.STATS, synth.stats_section(stats_save(o))]]);

test('CounterOnly: tasks need the flag', () => {
  for (const choice of [null, {}, { counter_only: 1 }, { counter_only: false }]) {
    assert.throws(() => T.apply(sb(), choice), (e) => e.code === 'counter_only_required', JSON.stringify(choice));
  }
});

test('CounterOnly: tasks reach 100', () => {
  const [out, log] = T.apply(sb({ sidetasks: 94, tasks_pct: 93.06 }), { counter_only: true });
  const st = synth.stats_of(out);
  assert.equal(st.value(...T.COUNTER), T.THRESHOLD);
  assert.equal(st.value(...T.PCT), 100.0);
  assert.ok(Math.abs(st.value(...checklist.OVERALL) - checklist.overall(st)) <= 2e-6);
  assert.ok(log.some((x) => x.what === 'counter_only'));
  const [again, log2] = T.apply(out, { counter_only: true });
  assert.equal(again, out);
  assert.deepEqual(log2, []);
});

test('CounterOnly: tasks never lower a higher counter', () => {
  const [out] = T.apply(sb({ sidetasks: 205, tasks_pct: 100.0 }), { counter_only: true });
  assert.equal(synth.stats_of(out).value(...T.COUNTER), 205);
});

test('CounterOnly: missing rows are refused', () => {
  const b = synth.container([[fl.STATS, synth.stats_section([['float', 'totalprogressmade', 0, ST, 0.0]])]]);
  assert.throws(() => T.apply(b, { counter_only: true }), fl.FeatureError);
});

test('CounterOnly: gangs need the flag and reach 100', { todo: !has('gangs') && 'needs gangs' }, async () => {
  const gangs = await import('../../lib/sg/gangs.mjs');
  assert.throws(() => gangs.apply(sb(), {}), (e) => e.code === 'counter_only_required');
  const [out] = gangs.apply(sb({ cleared: 4, gangs_pct: 10.256411 }), { counter_only: true });
  assert.equal(synth.stats_of(out).value('ganglocationscleared', 'allgangs'), 39);
});
// savedit.apply is SaVIt's lib/sg/apply.mjs; app.summarize is its summarize (the log as the page lists it)
test('CounterOnly: the savedit wiring', async () => {
  const A = await import('../../lib/sg/apply.mjs');
  const [out] = await A.apply(sb({ sidetasks: 10, cleared: 2 }), { completion: { tasks: { counter_only: true }, gangs: { counter_only: true } } });
  const st = synth.stats_of(out);
  assert.deepEqual([st.value(...T.COUNTER), st.value('ganglocationscleared', 'allgangs')], [102, 39]);
  assert.ok(A.COMPLETION_ORDER.includes('tasks'));
  assert.ok(A.COMPLETION_PARTS.includes('gangs'));
});
test('Summary: the saved overall after two features is one line', async () => {
  const A = await import('../../lib/sg/apply.mjs');
  const [out, log] = await A.apply(sb({ sidetasks: 10, cleared: 2 }), { completion: { tasks: { counter_only: true }, gangs: { counter_only: true } } });
  const label = '100% completion (overall figure)';
  const writes = log.filter((x) => x.label === label);
  assert.equal(writes.length, 2);
  const saved = synth.stats_of(out).value(...checklist.OVERALL);
  assert.notEqual(writes[0].to, saved);
  const lines = A.summarize(log).filter((x) => x.label === label);
  assert.equal(lines.length, 1);
  assert.deepEqual([lines[0].from, lines[0].to], [0.0, saved]);
});
test('Summary: the checklist refresh continues the same line', async () => {
  const A = await import('../../lib/sg/apply.mjs');
  const log = [{ what: 'completion', step: 'stat', label: '100% completion (overall figure)', from: 20, to: 30 },
    { what: 'completion', step: 'stat', label: '100% completion', from: 30, to: 35 }];
  const out = A.summarize(log);
  assert.equal(out.length, 1);
  assert.deepEqual([out[0].label, out[0].from, out[0].to], [log[0].label, 20, 35]);
  assert.deepEqual(log[0].to, 30);                                    // the log itself is left as it was
});
test('Summary: distinct stats with a shared label still count', async () => {
  const A = await import('../../lib/sg/apply.mjs');
  const log = [{ what: 'completion', step: 'stat', label: 'Progress', row: 1, from: 20, to: 30 },
    { what: 'completion', step: 'stat', label: 'Progress', row: 2, from: 30, to: 35 }];
  const out = A.summarize(log);
  assert.equal(out.length, 1);
  assert.deepEqual([out[0].label, out[0].from, out[0].to, out[0].count], ['Progress', 20, 30, 2]);
});
// Everything / Members (the collectibles2 sweep): completion_100_sweep.test.mjs

// ---- real saves, in memory
const skip = !realSaves().length && 'no real saves on this computer';
test('real saves: read, and the counter-only apply changes only the stats section', { skip }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = T.read(jsav);
    assert.equal(r.counter.value, r.checklist.value, slot);
    assert.equal(r.counter.records, r.done.length, slot);
    assert.doesNotThrow(() => JSON.stringify(r), slot);
    const [out, log] = T.apply(jsav, { counter_only: true });
    const a = synth.sections(jsav), o = synth.sections(out);
    for (const k of Object.keys(a)) {
      JSON.parse(o[k]);
      if (Number(k) !== fl.STATS) assert.equal(o[k], a[k], `${slot} ${k}`);
    }
    assert.equal(synth.stats_skeleton(o[fl.STATS]), synth.stats_skeleton(a[fl.STATS]), slot);
    assert.ok(log.length, slot);
    assert.equal(T.read(out).counter.value, Math.max(T.THRESHOLD, r.counter.value), slot);
    assert.equal(T.apply(out, { counter_only: true })[0], out, slot);
  }
});
