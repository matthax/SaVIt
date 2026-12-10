// Port of NotHGM/save-garage tests/test_sidemissions.py (GPL-3.0, with the additional terms in NOTICE): optional tasks
// recorded as done (lib/sg/sidemissions.mjs). Synthetic saves first: which tasks a save offers, the refusals (choice
// groups, missables, tasks not offered or withdrawn, the experimental switch), the exact shape written, and the
// read-back check catching a wrong write. Then the catalog against its rules, the PS5-only gate (Savit edits PC saves),
// and the real saves on this computer, read-only and in memory. The generator checks (tools/gen_sidemissions_manifest.py)
// are not ported: the catalog is data/sg/sidemissionsdata.json, converted from Save Garage's module.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../../lib/sg/apply.mjs';
import * as checklist from '../../lib/sg/checklist.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as SM from '../../lib/sg/sidemissions.mjs';
import * as SMD from '../../lib/sg/sidemissionsdata.mjs';
import * as tasks from '../../lib/sg/tasks.mjs';
import { dumps, loads } from '../../lib/sg/py.mjs';
import * as synth from './synth.mjs';
import { realSaves } from './real.mjs';

const OBJ = 0x02905077;          // an objective task with a map entry (type 2)
const OBJ2 = 0x03254783;         // another objective task
const OBJ_NOMAP = 0x03e164e7;    // an objective task, its map entry left out of the save to see one added
const MISSION = 0x028f9e1c;      // Brother to Brother: a side mission (no objective), map pin
const DUAL = 0x03cdad54;         // Thrillbillies: type 3
const CHOICE = 0xc313872d;       // a choice-group option
const BAD_DRIVER = 0x0aabbf63;   // a Missed events missable
const STORY = 0x0044803f;        // a story record
const TAGS = [0x35c1167e];       // Chapter 3 in progress
const OTHER = 0x12345601;        // an objective the catalog doesn't hold
const hx = (h) => `0x${(h >>> 0).toString(16).padStart(8, '0')}`;
const code = (fn) => { try { fn(); } catch (e) { return e.code; } return 'no error'; };

const script = (sec, inner) => dumps({ [SM.SCRIPT]: { [fl.key(sec)]: { [SM.INNER]: inner } } });
const rec = (h, t) => ({ [SM.K_ID]: { $data: hx(h) }, [SM.K_TYPE]: t });
const ao = (h, state, flags = 0, time = 1000) => ({ [SM.K_AO_ID]: { $data: hx(h) }, $0xa7840733: time, [SM.K_AO_FLAGS]: flags, [SM.K_AO_STATE]: state });
const pin = (h, flags) => ({ [SM.K_NAME]: { $data: hx(h) }, [SM.K_STATEFLAGS]: flags });

function build({ records = [], objectives = [], active = [], pins = [], counter = 1, medal_rows = [] } = {}) {
  const rows = [['int32', 'sidetaskscompleted', 0, 'story000', counter]];
  for (const ln of checklist.LINES) rows.push(['float', 'totalprogressmade', ln.qual, 'story000', ln.key === 'story' ? 100.0 : 0.0]);
  rows.push(['float', 'totalprogressmade', 0, 'story000', 50.0]);
  for (const h of medal_rows) rows.push(['u8', 'highestmedal', 0, h, 0]);
  const recs = [...records].sort((a, z) => SM._s32(a[0]) - SM._s32(z[0]));
  return synth.container([
    [fl.STATS, synth.stats_section(rows)],
    [SM.SEC_COMPLETION, script(SM.SEC_COMPLETION, { [SM.K_RECORDS]: recs.map(([h, t]) => rec(h, t)) })],
    [SM.SEC_AMBIENT, script(SM.SEC_AMBIENT, { $0xf0bdb803: 0, [SM.K_AO]: objectives.map((x) => ao(...x)),
      [SM.K_ACTIVE]: active.map((h) => ({ [SM.K_AO_ID]: { $data: hx(h) }, $0xbf79dde4: 0 })) })],
    [SM.SEC_DISCOVERY, synth.code_section(SM.SEC_DISCOVERY, { [SM.K_FLAGSTATE]: pins.map((x) => pin(...x)) })],
    [0x8496351d, `{"$0x7a47cb05":{"$0x8496351d":{"$0x87fcfc4b":[${TAGS.map((t) => `{"$0x964561c1":{"$data":"${hx(t)}"},"$0xc4a17a2d":0,"$0x75ccd129":0}`).join(',')}]}}}`],
    [0xd9851844, '{"$0x24d043f2":{"$0xd9851844":{"$0x45a134ec":{"$0xb1c573d9":"story flow, never touched"}}}}'],
  ]);
}

// A Chapter 3 save: OBJ and OBJ_NOMAP offered (State 2, in the active list), OBJ2 withdrawn (State 0), CHOICE offered
// but a choice-group option, MISSION with its map pin up, DUAL with no pin (not offered), a story record.
const sample = () => build({ records: [[STORY, 1], [0x11111111, 2]],
  objectives: [[OBJ, 2, 0], [OBJ_NOMAP, 2, 896, 2222], [OBJ2, 0, 0], [CHOICE, 2, 0], [OTHER, 2, 0]],
  active: [OBJ, OBJ_NOMAP, CHOICE, OTHER], pins: [[OBJ, 0x40], [MISSION, 0x40], [0x22222222, 0x80]], medal_rows: [MISSION] });
const states = (b) => new Map(SM.read(b).tasks.map((x) => [parseInt(x.id, 16) >>> 0, x.state]));

// ---- offered
test('Offered: states come from the save', () => {
  const st = states(sample());
  assert.equal(st.get(OBJ), 'offered');
  assert.equal(st.get(OBJ_NOMAP), 'offered');
  assert.equal(st.get(OBJ2), 'withdrawn');
  assert.equal(st.get(MISSION), 'offered');           // its map pin is up
  assert.equal(st.get(DUAL), 'not_offered');          // no pin, no objective
  assert.ok(!st.has(CHOICE));                          // never in the catalog
  assert.ok(!st.has(BAD_DRIVER));
});
test('Offered: done and odd shapes', () => {
  const st = states(build({ records: [[OBJ, 2]], objectives: [[OBJ2, 3, 65]], pins: [[MISSION, 0xc0]] }));
  assert.equal(st.get(OBJ), 'done');
  assert.equal(st.get(OBJ2), 'refused');               // objective done with no record: not the game's shape
  assert.equal(st.get(MISSION), 'refused');            // map done with no record
});
test('Offered: read counts', () => {
  const r = SM.read(sample());
  assert.equal(r.count.offered, 3);
  assert.equal(r.records, 1);                          // the type-2 record only
  assert.equal(r.status, 'experimental');
  assert.equal(r.chapter, 3);
});

// ---- refusals
test('Refusals: the experimental switch is required', () => {
  for (const choice of [{ tasks: 'offered' }, { tasks: 'offered', experimental: 'yes' }]) assert.equal(code(() => SM.apply(sample(), choice)), 'experimental_off');
});
test('Refusals: refused ids', () => {
  for (const [h, c] of [[CHOICE, 'task_refused'], [BAD_DRIVER, 'task_refused'], [OBJ2, 'task_withdrawn'], [DUAL, 'task_not_offered'], [OTHER, 'task_unknown'], [STORY, 'task_unknown']]) {
    assert.equal(code(() => SM.apply(sample(), { experimental: true, tasks: [hx(h)] })), c, hx(h));
  }
});
test('Refusals: bad requests', () => {
  for (const v of [null, 'all', [], ['zz'], [true], Array(SM.MAX_PICK + 1).fill(hx(OBJ)), { a: 1 }]) {
    assert.throws(() => SM.apply(sample(), { experimental: true, tasks: v }), fl.FeatureError, JSON.stringify(v)?.slice(0, 40));
  }
  assert.throws(() => SM.apply(sample(), [hx(OBJ)]), fl.FeatureError);
});
test('Refusals: nothing left', () => {
  const b = build({ records: [[OBJ, 2]] });
  const [out, log] = SM.apply(b, { experimental: true, tasks: [hx(OBJ)] });
  assert.equal(out, b);
  assert.deepEqual(log, []);
});

// ---- writes
let W;
const writes = () => {
  if (!W) { const b = sample(); const [out, log] = SM.apply(b, { experimental: true, tasks: 'offered' }); W = { b, out, log, s0: new fl.Save(b), s1: new fl.Save(out) }; }
  return W;
};
test('Writes: records', () => {
  const { s1, log } = writes();
  const got = SM._docs(s1)[0].map((e) => [SM._id(e[SM.K_ID]), Number(e[SM.K_TYPE])]);
  const want = [[STORY, 1], [0x11111111, 2], [OBJ, 2], [OBJ_NOMAP, 2], [MISSION, 2]].sort((a, z) => SM._s32(a[0]) - SM._s32(z[0]));
  assert.deepEqual(got, want);
  assert.equal(log[0].from, 1);
  assert.equal(log[0].to, 4);
});
test('Writes: objectives', () => {
  const { s1 } = writes();
  const a = SM._docs(s1)[1];
  const objs = new Map(a[SM.K_AO].map((e) => [SM._id(e[SM.K_AO_ID]), e]));
  assert.deepEqual([objs.get(OBJ)[SM.K_AO_STATE], objs.get(OBJ)[SM.K_AO_FLAGS]], [3, 0x41]);
  assert.deepEqual([objs.get(OBJ_NOMAP)[SM.K_AO_STATE], objs.get(OBJ_NOMAP)[SM.K_AO_FLAGS], objs.get(OBJ_NOMAP).$0xa7840733], [3, 896 | 0x41, 2222]);
  assert.equal(objs.get(OBJ2)[SM.K_AO_STATE], 0);                   // withdrawn stays withdrawn
  assert.equal(objs.get(CHOICE)[SM.K_AO_STATE], 2);                 // a choice option is never touched
  assert.deepEqual(a[SM.K_ACTIVE].map((e) => SM._id(e[SM.K_AO_ID])), [CHOICE, OTHER]);
  // the element keeps its key order and text, only the two values change
  assert.ok(s1.text(SM.SEC_AMBIENT).includes(`{"${SM.K_AO_ID}":{"$data":"${hx(OBJ_NOMAP)}"},"$0xa7840733":2222,"${SM.K_AO_FLAGS}":${896 | 0x41},"${SM.K_AO_STATE}":3}`));
});
test('Writes: map', () => {
  const { s1 } = writes();
  const pins = new Map(SM._docs(s1)[2][SM.K_FLAGSTATE].map((e) => [SM._id(e[SM.K_NAME]), e[SM.K_STATEFLAGS]]));
  assert.equal(pins.get(OBJ), 0xc0);
  assert.equal(pins.get(MISSION), 0xc0);
  assert.equal(pins.get(OBJ_NOMAP), 0x80);                          // added: the game-written saves have one
  assert.equal(pins.get(0x22222222), 0x80);
});
test('Writes: stats', () => {
  const { s1 } = writes();
  const st = new fl.Stats(s1.text(fl.STATS));
  assert.equal(st.value(...tasks.COUNTER), 4);                      // the recount of type 2 and 3 records
  assert.ok(Math.abs(st.value(...tasks.PCT) - tasks.percent_for(4)) < 5e-5);
  assert.equal(st.value('highestmedal', 0, MISSION), 1);
});
test('Writes: other sections untouched', () => {
  const { s0, s1 } = writes();
  for (const sec of [0x8496351d, 0xd9851844]) assert.equal(s0.text(sec), s1.text(sec));
});
test('Writes: again changes nothing', () => {
  const { out } = writes();
  const [again, log] = SM.apply(out, { experimental: true, tasks: 'offered' });
  assert.equal(again, out);
  assert.deepEqual(log, []);
});
test('Writes: the counter is never lowered', () => {
  const [out] = SM.apply(build({ objectives: [[OBJ, 2]], active: [OBJ], pins: [[OBJ, 0x40]], counter: 150 }), { experimental: true, tasks: 'offered' });
  assert.equal(new fl.Stats(new fl.Save(out).text(fl.STATS)).value(...tasks.COUNTER), 150);
});
test('Writes: through the edit pipeline', async () => {
  const { b } = writes();
  const [out, log] = await A.apply(b, { completion: { sidemissions: { experimental: true, tasks: [hx(OBJ)] } } });
  assert.equal(states(out).get(OBJ), 'done');
  assert.equal(states(out).get(MISSION), 'offered');
  assert.ok(log.some((x) => x.step === 'optional_tasks'));
});

// ---- read-back: verify() compares the rebuilt save with what was meant, worked out apart from the text edit
function plan(picked) {
  const b = sample(), s = new fl.Save(b);
  return [b, s, SM._write(s, picked)];
}
test('ReadBack: a good write passes', () => {
  const [b, s, expect] = plan([OBJ]);
  SM.verify(b, s.build(), expect, new Map());
});
test('ReadBack: wrong writes fail', () => {
  const [b, s, expect] = plan([OBJ]);
  const good = s.build(), cases = [];
  let e = structuredClone(expect); e[0].push(rec(0x33333333, 2)); cases.push([good, e, new Map()]);                  // a record missing
  e = structuredClone(expect); e[1][SM.K_ACTIVE] = []; cases.push([good, e, new Map()]);                            // active list differs
  e = structuredClone(expect); e[2][SM.K_FLAGSTATE][0][SM.K_STATEFLAGS] = 0x40; cases.push([good, e, new Map()]);
  cases.push([good, expect, new Map([[SM.stat_key('sidetaskscompleted', 0, 'story000'), 9]])]);                  // a stat not written
  const flow = new fl.Save(good);
  flow.set_text(0xd9851844, flow.text(0xd9851844).replace('never', 'NEVER'));
  cases.push([flow.build(), expect, new Map()]);                                                                 // another section changed
  for (const [out, ex, stats] of cases) assert.equal(code(() => SM.verify(b, out, ex, stats)), 'verify_failed');
});
test('ReadBack: unsorted records fail', () => {
  const [b, s, expect] = plan([OBJ]);
  const doc = loads(s.text(SM.SEC_COMPLETION));
  doc[SM.SCRIPT][fl.key(SM.SEC_COMPLETION)][SM.INNER][SM.K_RECORDS].reverse();
  s.set_text(SM.SEC_COMPLETION, dumps(doc));
  const e = structuredClone(expect); e[0].reverse();
  assert.throws(() => SM.verify(b, s.build(), e, new Map()), fl.FeatureError);
});

// ---- the catalog and the gate
test('Catalog: rules', () => {
  assert.ok(SMD.TASKS.size);
  for (const [h, t] of SMD.TASKS) {
    assert.ok(!SMD.REFUSED.has(h), hx(h));
    assert.ok([2, 3].includes(t.type), hx(h));
    assert.ok(t.players >= 1, hx(h));
  }
  for (const h of [CHOICE, BAD_DRIVER, 0x4e808b50, 0x9e67a8e8, 0x1e92251a, 0xda61120c]) assert.ok(SMD.REFUSED.has(h), hx(h));
  assert.equal(SMD.TASKS.size, 264);
  assert.equal(SMD.REFUSED.size, 37);
});
test('Gate: PS5 only, so Savit refuses it on PC saves before writing', () => {
  assert.deepEqual(A.ps5Only({ completion: { sidemissions: { experimental: true, tasks: 'offered' } } })[0], 'completion.sidemissions');
  assert.equal(A.ps5Only({ completion: { gangs: { counter_only: true } } }), null);
  assert.equal(A.ps5Only({}), null);
});

// ---- the real saves on this computer, read-only and in memory: only the intended records may change
const skip = !realSaves().length && 'no real saves on this computer';
test('real saves: only the offered tasks are added', { skip }, () => {
  for (const { slot, jsav } of realSaves()) {
    const before = SM.read(jsav);
    const offered = new Set(before.tasks.filter((x) => x.state === 'offered').map((x) => parseInt(x.id, 16) >>> 0));
    const [out] = SM.apply(jsav, { experimental: true, tasks: 'offered' });
    if (!offered.size) { assert.equal(out, jsav, slot); continue; }
    const s0 = new fl.Save(jsav), s1 = new fl.Save(out);
    const edited = new Set(SM.EDITED.map((x) => s0.index(x)));
    s0.secs.forEach((x, i) => { if (!edited.has(i)) assert.equal(s1.secs[i], x, `${slot} section ${i}`); });
    const old = new Map(SM._docs(s0)[0].map((e) => [SM._id(e[SM.K_ID]), Number(e[SM.K_TYPE])]));
    const nw = new Map(SM._docs(s1)[0].map((e) => [SM._id(e[SM.K_ID]), Number(e[SM.K_TYPE])]));
    for (const [h, t] of old) assert.equal(nw.get(h), t, slot);
    assert.deepEqual(new Set([...nw.keys()].filter((h) => !old.has(h))), offered, slot);
    assert.equal(SM.read(out).count.offered || 0, 0, slot);
  }
});
