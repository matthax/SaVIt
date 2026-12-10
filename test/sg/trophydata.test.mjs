// lib/sg/trophydata.mjs: port of tests/test_trophies.py and of the Trophies and StatsMax parts of
// test_trophy_awards.py (the Awards part tests challenges.mjs). The checks against save-garage's ui/app.js (LINE_PICK,
// TROPHY_REASON) are left out: that UI isn't part of Savit. Plus a read-only check against the real saves.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as TD from '../../lib/sg/trophydata.mjs';
import * as checklist from '../../lib/sg/checklist.mjs';
import * as levels from '../../lib/sg/levels.mjs';
import * as SM from '../../lib/sg/savedit_more.mjs';
import * as savedit from '../../lib/sg/savedit.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as synth from './synth.mjs';
import { realSaves } from './real.mjs';

const has = (m) => existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url));
const ST = 'story000';
const by = (out) => Object.fromEntries(out.trophies.map((r) => [r.id, r]));

// A stats-only save with every checklist line's cached percentage and counter, plus the stunt totals
function synthSave({ counters = {}, stunts = null } = {}) {
  const rows = checklist.LINES.map((ln) => ['float', 'totalprogressmade', ln.qual, ST, 0.0]);
  rows.push(['float', 'totalprogressmade', 0, ST, 0.0]);
  const done = new Set();
  for (const ln of checklist.LINES) {
    if (ln.counter && !done.has(JSON.stringify(ln.counter))) {
      done.add(JSON.stringify(ln.counter));
      const [b, q, o] = ln.counter;
      rows.push(['int32', b, q, o, counters[ln.key] ?? 0]);
    }
  }
  if (stunts !== null) {
    rows.push(['int32', 'uniquestuntscompleted', 'totalstunts', ST, stunts], ['float', 'totalprogressmade', 'totalstunts', ST, 0.0]);
  }
  return synth.container([[fl.STATS, synth.stats_section(rows)]]);
}

describe('trophydata (test_trophies)', () => {
  test('count and grades', () => {
    assert.equal(TD.TROPHIES.length, 55);
    const grades = {};
    for (const t of TD.TROPHIES) grades[t.grade] = (grades[t.grade] || 0) + 1;
    assert.deepEqual(grades, { platinum: 1, gold: 2, silver: 6, bronze: 46 });
  });
  test('ids unique', () => assert.equal(new Set(TD.TROPHIES.map((t) => t.id)).size, 55));
  test('settable split', () => {
    assert.equal(TD.TROPHIES.filter((t) => t.back).length, 12);
    assert.equal(TD.TROPHIES.filter((t) => !t.back).length, 43);
  });
  test('every settable trophy uses an existing primitive', () => {
    for (const t of TD.TROPHIES) {
      if (!t.back) continue;
      const kind = t.back[0];
      assert.ok(['line', 'stunts', 'fog', 'levels'].includes(kind), t.id);
      if (kind === 'line') {
        const ln = checklist.BY_KEY[t.back[1]];
        assert.ok(ln, t.id);
        assert.ok(['a', 'done', 'partial'].includes(ln.grade), `${t.id} ${ln.grade}`);
        assert.ok(ln.module, t.id);
      } else if (kind === 'stunts') {
        assert.equal(typeof SM.stunt_edits, 'function');
        assert.equal(SM.STUNT_GROUP_IDS.length, 3);
        if (has('completiondata')) assert.equal(SM.stunt_groups().length, 3);
      } else if (kind === 'levels') {
        assert.ok(t.back[1] in levels.LEVEL_MAX);
        assert.ok(t.back[2] <= levels.LEVEL_MAX[t.back[1]]);
      }
    }
    assert.deepEqual(TD.settable_line_keys(), ['bret', 'challenges', 'drones', 'markedbills', 'meditation', 'races', 'shootingranges', 'vaults', 'vehicles', 'videogames']);
  });
  test('plan vocabulary: one lever each', () => {
    for (const t of TD.TROPHIES) {
      const plan = TD.plan_for(t);
      if (!t.back) { assert.equal(plan, null, t.id); continue; }
      assert.deepEqual(Object.keys(plan).sort(), ['fog', 'levels', 'lines', 'stunts'], t.id);
      assert.equal(Number(plan.lines.length > 0) + Number(plan.stunts) + Number(plan.fog) + Number(Boolean(plan.levels)), 1, t.id);
      if (plan.lines.length) assert.equal(plan.lines.length, 1, t.id);
    }
    assert.deepEqual(TD._plan(['levels', 'muscle', 4]).levels, { lucia: { muscle: 4 }, jason: { muscle: 4 } });
    assert.throws(() => TD._plan(['nope']));
  });
  test('reasons are known kinds', () => {
    for (const t of TD.TROPHIES) {
      if (t.back) assert.equal(t.reason, null, t.id);
      else assert.ok(TD.REASONS.includes(t.reason), t.id);
    }
    assert.deepEqual(new Set(TD.TROPHIES.map((t) => t.reason).filter((x) => x)), new Set(TD.REASONS));
  });
  test('no write helpers', () => {
    for (const name of ['apply', 'patch', 'write', 'build', 'edit', 'set']) assert.ok(!(name in TD), name);
  });
  test('read shape on a synthetic save', () => {
    const out = TD.read(synthSave());
    assert.equal(out.summary.total, 55);
    assert.equal(out.summary.settable, 12);
    assert.deepEqual(out.summary.byGrade, { platinum: 1, gold: 2, silver: 6, bronze: 46 });
    assert.equal(out.trophies.length, 55);
    for (const r of out.trophies) {
      assert.ok('name' in r && 'req' in r);
      assert.equal(r.settable, r.plan !== null);
      if (r.settable) assert.ok(['done', 'partial', 'none', 'unknown'].includes(r.state), r.id);
    }
    JSON.stringify(out);
  });
  test('a line state tracks the counter', () => {
    assert.equal(by(TD.read(synthSave())).one_last_thing.state, 'none');
    const hi = by(TD.read(synthSave({ counters: { challenges: 99, vaults: 8 } })));
    assert.equal(hi.one_last_thing.state, 'done');
    assert.equal(hi.maximum_withdrawal.state, 'done');
    assert.deepEqual(hi.maximum_withdrawal.detail, { value: 8, of: 5, unit: 'count' });
  });
  test('the stunt trophy reads the unique counter', { todo: !has('completiondata') && 'needs completiondata' }, () => {
    assert.equal(by(TD.read(synthSave({ stunts: 120 }))).cunning_stunts.state, 'partial');
    assert.equal(by(TD.read(synthSave({ stunts: 250 }))).cunning_stunts.state, 'done');
  });
  test('card sets are not offered', () => {
    const r = by(TD.read(synthSave())).dont_touch_my_deck;
    assert.deepEqual([r.settable, r.plan, r.reason], [false, null, 'cards']);
    assert.ok(!TD.TROPHIES.some((t) => t.back && t.back[0] === 'line' && t.back[1] === 'cardsets'));
  });
  test('not settable trophies have no plan', () => {
    const out = by(TD.read(synthSave()));
    assert.deepEqual([out.paradise_lost.plan, out.paradise_lost.reason], [null, 'story']);
    assert.deepEqual([out.vice_got_a_price.plan, out.vice_got_a_price.reason], [null, 'platinum']);
  });
  test('_line_state', () => {
    assert.deepEqual(TD._line_state(null, 5), ['unknown', null]);
    assert.deepEqual(TD._line_state({ value: 3, of: 10, percent: 30 }, null), ['partial', { value: 3, of: 10 }]);
    assert.deepEqual(TD._line_state({ value: 10, of: 10, percent: 0 }, null), ['done', { value: 10, of: 10 }]);
    assert.deepEqual(TD._line_state({ value: null, of: 10, percent: 100 }, 4), ['done', { value: null, of: 4 }]);
    assert.deepEqual(TD._line_state({ value: 0, of: 0, percent: null }, null), ['none', { value: 0, of: 0 }]);
  });
});

// ---------------------------------------------------------------- test_trophy_awards: Trophies and StatsMax
function awardsSave(done = 2) {
  const EMPTY = { $type: '0x209f39e2' };
  const recs = Array.from({ length: 54 }, (_, i) => ({ $type: 1423554252, [fl.key('pSaveParam')]: EMPTY,
    [fl.key('challengeId')]: { $data: '0x' + fl.hexid(0x1000 + i) }, [fl.key('isComplete')]: i < done }));
  const sets = [{ [fl.key('challengeSetId')]: { $data: '0x' + fl.hexid(0x348d4be2) }, [fl.key('savedChallenges')]: recs }];
  const chal = synth.code_section(0x3000010d, { [fl.key('savedChallengeSets')]: sets });
  const rows = [0, 1, 2].map((o) => ['int32', 'numworkoutscompleted', 0, o, 0]);
  return synth.container([[fl.STATS, synth.stats_section(rows)], [0x3000010d, chal]]);
}
describe('trophies and stats max (test_trophy_awards)', () => {
  test('Personal Best comes from the gym', () => {
    const t = TD.TROPHIES.find((x) => x.id === 'personal_best');
    assert.deepEqual([t.back, t.reason, TD.plan_for(t)], [null, 'gym', null]);
    assert.equal(levels.LEVEL_MAX.muscle, 4);
    assert.deepEqual([levels.CHAR_MAX.lucia.muscle, levels.CHAR_MAX.jason.muscle], [4, 3]);
  });
  test('read reports the awards and the untested levels', { todo: !has('challenges') && 'needs challenges' }, () => {
    const out = TD.read(awardsSave(7));
    assert.equal(out.awards.done, 7);
    const b = by(out);
    assert.deepEqual([b.personal_best.tested, b.personal_best.settable, b.personal_best.reason], [false, false, 'gym']);
    assert.equal(b.cunning_stunts.tested, true);
    assert.equal(out.summary.settable, 12);
  });

  // Max all stats: the Stats tab's boostPlan, through the ordinary stats edit (savedit._apply_stats)
  const plan = (b) => {
    const out = [];
    for (const f of SM.featured(SM.section(b, fl.STATS))) {
      if (f.category === 'progress' || f.max === null) continue;
      for (const e of f.entries) {
        if (e.type === 'bool' || (e.owner === 0 && f.entries.some((x) => x.owner !== 0)) || e.value >= f.max) continue;
        out.push({ group: e.group, row: e.row, base: e.base, qual: e.qual, owner: e.owner, value: e.value, newValue: f.max, label: f.label });
      }
    }
    return out;
  };
  const applyStats = (b, ch) => {
    const s = new fl.Save(b);
    const [txt, log] = savedit._apply_stats(s.text(fl.STATS), ch);
    if (!log.length) return b;
    s.set_text(fl.STATS, txt);
    return s.build();
  };
  test('raises to the limit and keeps the totals in step', () => {
    const b = awardsSave();
    const ch = plan(b);
    assert.deepEqual(new Set(ch.map((c) => c.label)), new Set(['Workouts completed']));
    assert.deepEqual(ch.map((c) => c.owner).sort(), [1, 2]);
    const out = applyStats(b, ch);
    const after = SM.featured(SM.section(out, fl.STATS)).find((f) => f.id === 'workouts');
    assert.deepEqual(Object.fromEntries(after.entries.map((e) => [e.owner, e.value])), { 0: 2 * after.max, 1: after.max, 2: after.max });
    assert.deepEqual(plan(out), []);
  });
  test('never lowers', () => {
    const b = synth.container([[fl.STATS, synth.stats_section([['int32', 'numworkoutscompleted', 0, 0, 3000000],
      ['int32', 'numworkoutscompleted', 0, 1, 1000000], ['int32', 'numworkoutscompleted', 0, 2, 2000000]])]]);
    assert.deepEqual(plan(b), []);
  });
  test('limits fit their type', () => {
    for (const spec of SM.FEATURED) {
      const [cap] = SM.SPEC_MAX[spec.id] || [SM.DEFAULT_MAX[spec.unit] ?? null, ''];
      if (cap === null) continue;
      for (const t of ['int32', 'u32', 'int64', 'float']) assert.ok(cap <= savedit.TYPE_RANGE[t][1], `${spec.id} ${t}`);
    }
  });
});

// ---------------------------------------------------------------- the real saves (read only, in memory)
test('real saves: the trophies read, and max all stats', { skip: !realSaves().length && 'no real saves on this computer' }, () => {
  for (const { slot, jsav } of realSaves()) {
    const out = TD.read(jsav);
    assert.equal(out.summary.total, 55, slot);
    assert.equal(out.summary.settable, 12, slot);
    const b = by(out);
    assert.ok(['none', 'partial', 'done'].includes(b.the_goodtime_state.state), slot);
    assert.notEqual(b.the_goodtime_state.detail, null, slot);
    if (has('completiondata')) assert.ok(['none', 'partial', 'done'].includes(b.cunning_stunts.state), slot);
    if (has('challenges')) assert.equal(typeof out.awards.of, 'number', slot);
    for (const t of TD.TROPHIES) if (t.back && t.back[0] === 'line') assert.notEqual(b[t.id].state, 'unknown', `${slot} ${t.id}`);
    JSON.stringify(out);
  }
});
