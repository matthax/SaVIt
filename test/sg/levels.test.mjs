// lib/sg/levels.mjs: ports of tests/test_levels_body.py, test_levels_jason_cap.py, test_levels_progress.py and
// test_levels_look.py (small synthetic saves shaped as the game writes the physique record, the stats and
// PlayerCharacter's attributes), and a read-only check against the real saves.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../../lib/sg/levels.mjs';
import * as growth from '../../lib/sg/growth.mjs';
import * as player from '../../lib/sg/player.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as synth from './synth.mjs';
import { realSaves } from './real.mjs';

const code = (fn) => { try { fn(); } catch (e) { if (e instanceof fl.FeatureError) return e.code; throw e; } return undefined; };
const same = (res, b) => { assert.equal(res[0], b); assert.deepEqual(res[1], []); };
const physSection = (recs) => JSON.stringify({ '$0x24d043f2': { [fl.key(L.SEC)]: { '$0x45a134ec': recs } } });

// ---------------------------------------------------------------- test_levels_body
function save({ strength = [0, 0], weight = [0, 0], progress = null, with_weight = true, stat_weight = null, ups = null,
  points = [0, 0], weight_points = [0, 0], stat_strength = null } = {}) {
  progress = progress || strength.map((s, i) => 4 * s + weight[i]);
  stat_weight = stat_weight || weight;
  stat_strength = stat_strength || strength;
  const recs = {};
  ['lucia', 'jason'].forEach((who, i) => {
    const r = { '$0xcd1245e5': 120274932, [L.PROGRESS]: progress[i] };
    if (with_weight) { r[L.WEIGHT_LEVEL] = weight[i]; r[L.WEIGHT_POINTS] = weight_points[i]; }
    Object.assign(r, { '$0xd8540c1f': -22.5, [L.LEVEL.muscle]: strength[i], [L.POINTS.muscle]: points[i],
      '$0x9e5680ec': 2, [L.LEVEL.cardio]: 1, [L.POINTS.cardio]: 38, '$0x62d12a89': 1,
      [L.LEVEL.focus]: 0, [L.POINTS.focus]: 0, '$0x119dc4e7': 1568049065 });
    recs[L.RECORD[who]] = r;
  });
  const rows = [];
  ['lucia', 'jason'].forEach((who, i) => {
    const o = L.OWNER[who];
    const attrs = [['muscle', stat_strength[i]], ['cardio', 1], ['focus', 0], ...(with_weight ? [['weight', stat_weight[i]]] : [])];
    for (const [a, v] of attrs) {
      const u = ups && ups[`${who},${a}`] !== undefined ? ups[`${who},${a}`] : v;
      rows.push(['int32', 'currentlevel', a, o, v], ['int32', 'numlevelups', a, o, u], ['int32', 'numleveldowns', a, o, u - v]);
    }
  });
  return synth.container([[L.SEC, physSection(recs)], [fl.STATS, synth.stats_section(rows)]]);
}
// [strength level, body value, record weight, stats weight, stats strength, ups - downs of the weight]
function state(b, who) {
  const s = new fl.Save(b);
  const ph = recordsOf(b), st = new fl.Stats(s.text(fl.STATS)), o = L.OWNER[who], r = ph[L.RECORD[who]];
  const w = L.WEIGHT_LEVEL in r && L.WEIGHT_POINTS in r;
  return [r[L.LEVEL.muscle], r[L.PROGRESS], w ? r[L.WEIGHT_LEVEL] : null, st.value('currentlevel', 'weight', o),
    st.value('currentlevel', 'muscle', o), w ? st.value('numlevelups', 'weight', o) - st.value('numleveldowns', 'weight', o) : null];
}
const body = (b, who = 'lucia') => L.read(b).characters.find((c) => c.key === who).body;
const recordsOf = (b) => JSON.parse(synth.sections(b)[L.SEC])['$0x24d043f2'][fl.key(L.SEC)]['$0x45a134ec'];
const record = (b, who) => recordsOf(b)[L.RECORD[who]];

describe('levels: the body', () => {
  test('read a game-written body', () => {
    const r = L.read(save({ strength: [2, 1], weight: [3, 2] }));
    assert.equal(r.weightOffered, true);
    assert.equal(r.weightMax, 3);
    assert.equal(r.repair, null);
    const [lb, jb] = r.characters.map((c) => c.body);
    assert.deepEqual([lb.value, lb.weight, lb.pick, lb.expected, lb.problems], [11, 3, 2, 11, []]);
    assert.deepEqual([jb.value, jb.expected, jb.needsRepair], [6, 6, false]);
    assert.equal(r.characters[0].weight.outOfRange, false);
  });

  test('a strength level-up as the game writes it', () => {
    const b = save({ strength: [1, 0], weight: [3, 0] });
    const [out, log] = L.apply(b, { lucia: { muscle: 2 } });
    assert.deepEqual(state(out, 'lucia'), [2, 11, 3, 3, 2, 3]);
    const before = record(b, 'lucia'), after = record(out, 'lucia');
    assert.deepEqual(new Set(Object.keys(before).filter((k) => before[k] !== after[k])), new Set([L.LEVEL.muscle, L.PROGRESS, L.METER.muscle]));
    assert.equal(after[L.METER.muscle], 0);
    assert.deepEqual(record(out, 'jason'), record(b, 'jason'));
    const st0 = new fl.Stats(synth.sections(b)[fl.STATS]), st1 = new fl.Stats(synth.sections(out)[fl.STATS]);
    for (const base of ['numlevelups', 'numleveldowns']) assert.equal(st1.value(base, 'muscle', 'charlucia'), st0.value(base, 'muscle', 'charlucia'));
    assert.deepEqual(log.map((x) => x.label), ['Strength level (Lucia)']);
    same(L.apply(out, { lucia: { muscle: 2 } }), out);
  });

  test('cardio moves its own counter', () => {
    const [out] = L.apply(save(), { jason: { cardio: 2 } });
    assert.deepEqual([record(out, 'jason')[L.METER.cardio], record(out, 'jason')[L.METER.muscle]], [0, 2]);
  });

  test('choose the weight', () => {
    const b = save({ strength: [1, 3] });
    const [out, log] = L.apply(b, { jason: { weight: 2 } });
    assert.deepEqual(state(out, 'jason'), [3, 14, 2, 2, 3, 2]);
    assert.deepEqual(state(out, 'lucia'), state(b, 'lucia'));
    assert.deepEqual(log.map((x) => x.label), ['Weight level (Jason)']);
    same(L.apply(out, { jason: { weight: 2 } }), out);
    const [out2] = L.apply(b, { lucia: { muscle: 3, weight: 3 } });
    assert.deepEqual(state(out2, 'lucia'), [3, 15, 3, 3, 3, 3]);
    assert.equal(code(() => L.apply(b, { lucia: { weight: 4 } })), 'out_of_range');
    assert.equal(code(() => L.apply(b, { lucia: { weight: true } })), 'bad_request');
  });

  test('withdrawn switch', () => {
    L._set_weight_offered(false);
    try {
      assert.equal(code(() => L.apply(save(), { lucia: { weight: 1 } })), 'weight_withdrawn');
    } finally {
      L._set_weight_offered(true);
    }
  });

  test('the stuck save', () => {
    const b = save({ strength: [4, 3], weight: [3, 0], progress: [0, 12] });
    assert.deepEqual(body(b).problems, ['body_value']);
    assert.deepEqual(L.read(b).repair, { lucia: { body: 4 } });
    const [out] = L.repair(b);
    assert.deepEqual(state(out, 'lucia'), [4, 19, 3, 3, 4, 3]);
    assert.deepEqual(state(out, 'jason'), state(b, 'jason'));
    assert.equal(L.read(out).repair, null);
    same(L.repair(out), out);
    const [low] = L.apply(b, { lucia: { body: 2 } });
    assert.deepEqual(state(low, 'lucia'), [2, 11, 3, 3, 2, 3]);
  });

  test('the 1.52.0 weight edit on a stuck body', () => {
    const [out] = L.apply(save({ strength: [4, 0], weight: [3, 0], progress: [0, 0] }), { lucia: { weight: 1 } });
    assert.deepEqual(state(out, 'lucia'), [4, 17, 1, 1, 4, 1]);
  });

  test('an older strength edit', () => {
    const b = save({ strength: [4, 0], weight: [2, 0], progress: [16, 0] });
    assert.deepEqual(body(b).problems, ['body_value']);
    const [out, log] = L.repair(b);
    assert.deepEqual(state(out, 'lucia'), [4, 18, 2, 2, 4, 2]);
    assert.deepEqual(log.map((x) => [x.label, x.from, x.to]), [['Weight level (Lucia)', 3, 3]]);
  });

  test('a 1.52.1 strength edit', () => {
    const b = save({ strength: [4, 2], weight: [3, 0], progress: [17, 8] });
    assert.deepEqual(body(b).problems, ['body_value']);
    const [out] = L.repair(b);
    assert.deepEqual(state(out, 'lucia'), [4, 19, 3, 3, 4, 3]);
  });

  test('a weight no game writes', () => {
    const b = save({ strength: [1, 0], weight: [5, 0], progress: [9, 0] });
    assert.deepEqual(body(b).problems, ['weight_range']);
    const [out, log] = L.repair(b);
    assert.deepEqual(state(out, 'lucia'), [1, 7, 3, 3, 1, 3]);
    assert.ok(log.some((x) => x.label === 'Weight level (Lucia)' && x.from === 6 && x.to === 4));
  });

  test('repair at a lower strength', () => {
    const b = save({ strength: [4, 0], weight: [1, 0], progress: [16, 0] });
    const [out] = L.apply(b, { lucia: { body: 2 } });
    assert.deepEqual(state(out, 'lucia'), [2, 9, 1, 1, 2, 1]);
    same(L.apply(out, { lucia: { body: 2 } }), out);
    assert.deepEqual(L.apply(b, { lucia: { body: 2, muscle: 2 } })[0], out);
    assert.equal(code(() => L.apply(b, { lucia: { body: 2, muscle: 3 } })), 'bad_request');
    assert.equal(code(() => L.apply(b, { jason: { body: 4 } })), 'out_of_range');
  });

  test('Jason above his top', () => {
    const b = save({ strength: [0, 4], progress: [0, 16] });
    assert.deepEqual(body(b, 'jason').problems, ['above_top']);
    assert.deepEqual(L.read(b).repair, { jason: { body: 3 } });
    const [out] = L.repair(b);
    assert.deepEqual(state(out, 'jason'), [3, 12, 0, 0, 3, 0]);
  });

  test('weight copies and points', () => {
    const b = save({ strength: [2, 1], weight: [0, 0], stat_weight: [1, 0], points: [0, 5], weight_points: [3, 0], ups: { 'lucia,weight': 2 } });
    assert.deepEqual(body(b).problems, ['weight_copies', 'points']);
    assert.deepEqual(body(b, 'jason').problems, ['points']);
    const [out] = L.repair(b);
    assert.deepEqual(state(out, 'lucia'), [2, 8, 0, 0, 2, 0]);
    assert.deepEqual([record(out, 'lucia')[L.WEIGHT_POINTS], record(out, 'jason')[L.POINTS.muscle]], [0, 0]);
    assert.equal(L.read(out).repair, null);
  });

  test('stats strength copy', () => {
    const b = save({ strength: [1, 0], stat_strength: [3, 0] });
    assert.equal(body(b).needsRepair, false);
    const [out] = L.apply(b, { lucia: { body: 1 } });
    assert.equal(state(out, 'lucia')[4], 1);
  });

  test('nothing to repair', () => {
    for (const b of [save(), save({ strength: [4, 3], weight: [1, 1] }), save({ strength: [2, 1], weight: [3, 2] })]) {
      same(L.repair(b), b);
      same(L.apply(b, { lucia: { body: body(b).pick } }), b);
    }
  });

  test('a save without the weight', () => {
    const b = save({ with_weight: false, progress: [1, 0] });
    assert.equal(body(b), null);
    assert.equal(code(() => L.apply(b, { lucia: { body: 1 } })), 'levels_layout');
    assert.equal(code(() => L.apply(b, { lucia: { weight: 1 } })), 'levels_layout');
    const [out] = L.apply(b, { lucia: { muscle: 2 } });
    assert.deepEqual(state(out, 'lucia').slice(0, 2), [2, 8]);
    same(L.apply(b, { lucia: { muscle: 0 } }), b);
  });
});

// ---------------------------------------------------------------- test_levels_jason_cap
function capSave({ jason = [0, 0, 0], lucia = [0, 0, 0], downs = 2 } = {}) {
  const recs = {};
  for (const [who, [lvl, , prog]] of [['lucia', lucia], ['jason', jason]]) {
    recs[L.RECORD[who]] = { '$0xcd1245e5': 120274932, [L.PROGRESS]: prog, '$0x1f03ac22': 0, '$0xd8540c1f': -22.5,
      [L.LEVEL.muscle]: lvl, [L.POINTS.muscle]: 0, '$0x9e5680ec': 0, [L.LEVEL.cardio]: 1, [L.POINTS.cardio]: 38, '$0x62d12a89': 2,
      [L.LEVEL.focus]: 2, [L.POINTS.focus]: 8, '$0x119dc4e7': 1568049065 };
  }
  const rows = [];
  for (const [who, [, stat]] of [['lucia', lucia], ['jason', jason]]) {
    const o = L.OWNER[who];
    for (const [a, v] of [['muscle', stat], ['cardio', 1], ['focus', 2]]) {
      rows.push(['int32', 'currentlevel', a, o, v], ['int32', 'numlevelups', a, o, a !== 'muscle' ? v : 0],
        ['int32', 'numleveldowns', a, o, a === 'muscle' ? downs : 0]);
    }
  }
  return synth.container([[L.SEC, physSection(recs)], [fl.STATS, synth.stats_section(rows)]]);
}
const strengthOf = (b, who = 'jason') => { const x = L.read(b).characters.find((c) => c.key === who).levels.muscle; return [x.value, x.stat, x.progress]; };

describe("levels: Jason's strength stops at 3", () => {
  test('tops', () => {
    const r = L.read(capSave());
    const by = Object.fromEntries(r.characters.map((c) => [c.key, c.levels]));
    assert.deepEqual([by.lucia.muscle.max, by.jason.muscle.max], [4, 3]);
    assert.equal(by.jason.cardio.max, 3);
    assert.deepEqual(r.max, L.LEVEL_MAX);
    assert.equal(r.repair, null);
  });

  test('Jason 4 is refused, Lucia 4 is not', () => {
    const b = capSave();
    assert.equal(code(() => L.apply(b, { jason: { muscle: 4 } })), 'out_of_range');
    const [out] = L.apply(b, { lucia: { muscle: 4 }, jason: { muscle: 3 } });
    assert.deepEqual(strengthOf(out, 'lucia'), [4, 4, 16]);
    assert.deepEqual(strengthOf(out, 'jason'), [3, 3, 12]);
  });

  function checkRepaired(b) {
    assert.deepEqual(L.read(b).repair, { jason: { muscle: 3 } });
    assert.ok(L.read(b).characters.find((c) => c.key === 'jason').levels.muscle.stuck);
    const [out, log] = L.repair(b);
    assert.deepEqual(strengthOf(out), [3, 3, 12]);
    assert.deepEqual(log, [{ what: 'world', label: 'Strength level (Jason)', from: strengthOf(b)[0] + 1, to: 4 }]);
    const r = L.read(out);
    assert.equal(r.repair, null);
    assert.ok(!r.characters.some((c) => Object.values(c.levels).some((x) => x.stuck)));
    same(L.repair(out), out);
    return out;
  }

  test('Save Garage strength 4', () => {
    const b = capSave({ jason: [4, 4, 16] });
    const out = checkRepaired(b);
    const before = recordsOf(b), after = recordsOf(out);
    assert.deepEqual(after[L.RECORD.lucia], before[L.RECORD.lucia]);
    const bj = before[L.RECORD.jason], aj = after[L.RECORD.jason];
    assert.deepEqual(new Set(Object.keys(bj).filter((k) => bj[k] !== aj[k])), new Set([L.LEVEL.muscle, L.PROGRESS]));
    const st0 = new fl.Stats(synth.sections(b)[fl.STATS]), st1 = new fl.Stats(synth.sections(out)[fl.STATS]);
    for (const base of ['numlevelups', 'numleveldowns']) assert.equal(st1.value(base, 'muscle', 'charjason'), st0.value(base, 'muscle', 'charjason'));
  });
  test("other editors' strength 4", () => { checkRepaired(capSave({ jason: [4, 4, 12] })); });
  test('one copy stuck', () => { checkRepaired(capSave({ jason: [3, 4, 12] })); checkRepaired(capSave({ jason: [3, 3, 16] })); });
  test('nothing to repair', () => {
    for (const b of [capSave(), capSave({ jason: [3, 3, 12], lucia: [4, 4, 16] }), capSave({ jason: [1, 3, 4] })]) same(L.repair(b), b);
  });
});

// ---------------------------------------------------------------- test_levels_progress
function progSave({ strength = [0, 0], progress = [0, 0], cardio = [0, 0] } = {}) {
  const recs = {};
  ['lucia', 'jason'].forEach((who, i) => {
    recs[L.RECORD[who]] = { [L.LEVEL.muscle]: strength[i], [L.POINTS.muscle]: 0, [L.LEVEL.cardio]: cardio[i],
      [L.POINTS.cardio]: 7, [L.LEVEL.focus]: 0, [L.POINTS.focus]: 0, [L.PROGRESS]: progress[i], '$0x00000001': 1.5 };
  });
  const rows = [];
  ['lucia', 'jason'].forEach((who, i) => {
    const o = L.OWNER[who];
    for (const [a, v] of [['muscle', strength[i]], ['cardio', cardio[i]], ['focus', 0]]) {
      rows.push(['int32', 'currentlevel', a, o, v], ['int32', 'numlevelups', a, o, v], ['int32', 'numleveldowns', a, o, 0]);
    }
  });
  return synth.container([[L.SEC, physSection(recs)], [fl.STATS, synth.stats_section(rows)]]);
}
const strengthProg = (b, who) => { const r = record(b, who); return [r[L.LEVEL.muscle], r[L.PROGRESS]]; };

describe('levels: strength progress', () => {
  test('written as the start of the level', () => {
    for (let v = 0; v < 5; v++) {
      const [out] = L.apply(progSave(), { lucia: { muscle: v } });
      assert.deepEqual(strengthProg(out, 'lucia'), [v, 4 * v]);
      assert.deepEqual(strengthProg(out, 'jason'), [0, 0]);
      assert.ok(L.read(out).characters[0].levels.muscle.progressConsistent);
    }
  });
  test('only the tokens change', () => {
    const b = progSave();
    const [out] = L.apply(b, { lucia: { muscle: 3 } });
    const t0 = synth.sections(b)[L.SEC], t1 = synth.sections(out)[L.SEC];
    assert.equal(t1, t0.replace(`"${L.LEVEL.muscle}":0,`, `"${L.LEVEL.muscle}":3,`).replace(`"${L.PROGRESS}":0,`, `"${L.PROGRESS}":12,`));
  });
  test('progress inside the level is kept', () => {
    const b = progSave({ progress: [1, 0] });
    same(L.apply(b, { lucia: { muscle: 0 } }), b);
  });
  test('an older edit is repaired', () => {
    const b = progSave({ strength: [4, 0], progress: [0, 0] });
    assert.equal(L.read(b).characters[0].levels.muscle.progressConsistent, false);
    const [out, log] = L.apply(b, { lucia: { muscle: 4 } });
    assert.deepEqual(strengthProg(out, 'lucia'), [4, 16]);
    assert.equal(log.length, 1);
    same(L.apply(out, { lucia: { muscle: 4 } }), out);
  });
  test('cardio alone leaves progress', () => {
    const [out] = L.apply(progSave({ progress: [5, 0], strength: [1, 0] }), { lucia: { cardio: 3 } });
    assert.deepEqual(strengthProg(out, 'lucia'), [1, 5]);
  });
});

// ---------------------------------------------------------------- test_levels_look
function attrsSection(slots) {
  const players = ['lucia', 'jason'].map((who) => {
    const a = Array(37).fill(50);
    a[0] = a[30] = 80;
    [a[L.SLOT_MUSCLE], a[L.SLOT_WEIGHT]] = slots[who];
    return { '$0xacec22be': { $data: '0x' + fl.hexid(fl.h(who)) }, '$0x749dbb9e': { $content: 'int_array', $data: a } };
  });
  return JSON.stringify({ [fl.CODE]: { [fl.key(growth.SEC)]: { '$0xdad204f6': players } } });
}
function lookSave({ slots = null, ...kw } = {}) {
  const secs = synth.sections(save(kw));
  if (slots === null) {
    const ph = JSON.parse(secs[L.SEC])['$0x24d043f2'][fl.key(L.SEC)]['$0x45a134ec'];
    slots = {};
    for (const who of ['lucia', 'jason']) {
      const prog = ph[L.RECORD[who]][L.PROGRESS];
      slots[who] = [L.MUSCLE_LOOK[who][Math.min(Math.floor(prog / 4), L.MUSCLE_LOOK[who].length - 1)], L.WEIGHT_LOOK[Math.min(prog % 4, 3)]];
    }
  }
  return synth.container([[L.SEC, secs[L.SEC]], [fl.STATS, secs[fl.STATS]], [growth.SEC, attrsSection(slots)]]);
}
function attrs(b, who) {
  for (const p of JSON.parse(synth.sections(b)[growth.SEC])[fl.CODE][fl.key(growth.SEC)]['$0xdad204f6']) {
    if (p['$0xacec22be'].$data === '0x' + fl.hexid(fl.h(who))) return p['$0x749dbb9e'].$data;
  }
  return null;
}
const slotsOf = (b, who = 'lucia') => { const a = attrs(b, who); return [a[L.SLOT_MUSCLE], a[L.SLOT_WEIGHT]]; };

describe('levels: the look', () => {
  test('a game-written save reads clean', () => {
    const b = lookSave({ strength: [2, 1], weight: [3, 2] });
    assert.deepEqual([slotsOf(b), slotsOf(b, 'jason')], [[80, 100], [60, 80]]);
    const r = L.read(b);
    assert.equal(r.repair, null);
    const lb = r.characters[0].body;
    assert.deepEqual([lb.look, lb.problems], [{ muscle: 80, weight: 100 }, []]);
  });
  test('the weight writes the fat slot', () => {
    const b = lookSave({ strength: [1, 3], weight: [0, 0] });
    const [out, log] = L.apply(b, { lucia: { weight: 3 } });
    assert.deepEqual(state(out, 'lucia'), [1, 7, 3, 3, 1, 3]);
    assert.deepEqual(slotsOf(out), [60, 100]);
    assert.deepEqual(slotsOf(out, 'jason'), slotsOf(b, 'jason'));
    const before = attrs(b, 'lucia'), after = attrs(out, 'lucia');
    assert.deepEqual([...Array(37).keys()].filter((i) => before[i] !== after[i]), [L.SLOT_WEIGHT]);
    assert.deepEqual(log.map((x) => x.label), ['Weight level (Lucia)']);
    same(L.apply(out, { lucia: { weight: 3 } }), out);
    L.WEIGHT_LOOK.forEach((fat, w) => assert.deepEqual(slotsOf(L.apply(b, { jason: { weight: w } })[0], 'jason'), [100, fat]));
  });
  test('strength writes the muscle slot', () => {
    const b = lookSave({ strength: [0, 0], weight: [2, 1] });
    L.MUSCLE_LOOK.lucia.forEach((muscle, lvl) => assert.deepEqual(slotsOf(L.apply(b, { lucia: { muscle: lvl } })[0]), [muscle, 80]));
    L.MUSCLE_LOOK.jason.forEach((muscle, lvl) => assert.deepEqual(slotsOf(L.apply(b, { jason: { muscle: lvl } })[0], 'jason'), [muscle, 60]));
  });
  test('cardio leaves the look', () => {
    const b = lookSave({ strength: [2, 1], weight: [3, 2], slots: { lucia: [40, 40], jason: [60, 80] } });
    const [out] = L.apply(b, { lucia: { cardio: 3 } });
    assert.deepEqual(slotsOf(out), [40, 40]);
  });
  test('everything low after an older edit', () => {
    const b = lookSave({ strength: [3, 0], weight: [3, 0], progress: [15, 0], slots: { lucia: [40, 40], jason: [40, 40] } });
    const lb = L.read(b).characters[0].body;
    assert.deepEqual([lb.problems, lb.look], [['look'], { muscle: 40, weight: 40 }]);
    assert.deepEqual(L.read(b).repair, { lucia: { body: 3 } });
    const [out, log] = L.repair(b);
    assert.deepEqual(slotsOf(out), [90, 100]);
    assert.deepEqual(state(out, 'lucia'), state(b, 'lucia'));
    assert.deepEqual(log.map((x) => [x.label, x.from, x.to]), [['Strength level (Lucia)', 4, 4], ['Weight level (Lucia)', 4, 4]]);
    assert.equal(L.read(out).repair, null);
    same(L.repair(out), out);
    const [out2] = L.apply(b, { lucia: { weight: 3 } });
    assert.deepEqual(slotsOf(out2), [90, 100]);
  });
  test('the stuck save', () => {
    const b = lookSave({ strength: [4, 3], weight: [3, 0], progress: [0, 12], slots: { lucia: [40, 40], jason: [100, 40] } });
    assert.deepEqual(body(b).problems, ['body_value', 'look']);
    const [out] = L.apply(b, { lucia: { body: 3 } });
    assert.deepEqual([state(out, 'lucia').slice(0, 3), slotsOf(out)], [[3, 15, 3], [90, 100]]);
    assert.deepEqual(slotsOf(out, 'jason'), [100, 40]);
  });
  test('skills at 99 in BodyWeight', () => {
    const b = lookSave({ strength: [2, 0], weight: [0, 0], slots: { lucia: [80, 99], jason: [40, 99] } });
    assert.deepEqual(L.read(b).repair, { lucia: { body: 2 }, jason: { body: 0 } });
    const [out] = L.repair(b);
    assert.deepEqual([slotsOf(out), slotsOf(out, 'jason')], [[80, 40], [40, 40]]);
  });
  test('Jason above his top', () => {
    const b = lookSave({ strength: [0, 4], progress: [0, 16], slots: { lucia: [40, 40], jason: [40, 40] } });
    const [out] = L.repair(b);
    assert.deepEqual([state(out, 'jason').slice(0, 2), slotsOf(out, 'jason')], [[3, 12], [100, 40]]);
  });
  test('without the attributes', () => {
    const b = save({ strength: [1, 0], weight: [0, 0] });
    assert.equal(body(b).look, null);
    const [out] = L.apply(b, { lucia: { weight: 2 } });
    assert.deepEqual(state(out, 'lucia').slice(0, 3), [1, 6, 2]);
  });
  test('BodyWeight is not a skill', () => {
    assert.ok(!player.SKILL_SLOTS.includes(L.SLOT_WEIGHT));
    assert.ok(!player.SKILL_SLOTS.includes(L.SLOT_MUSCLE));
    for (const slot of [L.SLOT_WEIGHT, L.SLOT_MUSCLE]) assert.equal(player.attribute_rule('', ['$data', slot]), player.CAPACITY_SET);
  });
  test("the page's text (save-garage's ui/app.js and i18n)", { skip: "save-garage's own page; Savit's page is the lead's" }, () => {});
});

// ---------------------------------------------------------------- the real saves
test('real saves: read, a cardio choice, only the physique and stats sections change', { skip: !realSaves().length && 'no real saves on this computer' }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = L.read(jsav);
    assert.equal(r.problem, null, slot);
    for (const c of r.characters) for (const a of L.ATTRS) assert.ok(Number.isInteger(c.levels[a].value), slot);
    const lucia = r.characters[0].levels;
    const v = lucia.cardio.value === 3 ? 2 : lucia.cardio.value + 1;
    const [b, log] = L.apply(jsav, { lucia: { cardio: v } });
    assert.ok(log.length >= 1, slot);
    const r2 = L.read(b);
    assert.equal(r2.characters[0].levels.cardio.value, v, slot);
    assert.equal(r2.characters[0].levels.cardio.stat, v, slot);
    const s0 = synth.sections(jsav), s1 = synth.sections(b);
    for (const h of Object.keys(s0)) if (![L.SEC, fl.STATS].includes(Number(h))) assert.equal(s1[h], s0[h], `${slot} ${Number(h).toString(16)}`);
    for (const h of [L.SEC, fl.STATS]) JSON.parse(s1[h]);
    if (r.repair) {                                    // the repair, where one is offered, reads back clean
      const [b2] = L.repair(jsav);
      assert.equal(L.read(b2).repair, null, slot);
    }
  }
});
