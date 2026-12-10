// lib/sg/challenges.mjs: menu challenges, cheats and profile awards on synthetic saves (the awards part is a port of
// save-garage tests/test_trophy_awards.py), and read-only / in-memory checks on the real saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as C from '../../lib/sg/challenges.mjs';
import * as cheatdata from '../../lib/sg/cheatdata.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as synth from './synth.mjs';
import { realSaves } from './real.mjs';

const ST = 'story000';
const SEC = C.SEC;
const has = (m) => fs.existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url));
const hx = (n) => '0x' + fl.hexid(n);
const EMPTY = { $type: '0x209f39e2' };
const src = (base, item, scope = fl.joaat(ST)) => ({ [fl.key('BaseId')]: { $data: hx(base) }, [fl.key('ItemId')]: { $data: hx(item) }, [fl.key('Scope')]: { $data: hx(scope) } });
const scoreParam = (score, base, item, scope) => ({ $type: 1108273321, [fl.key('score')]: score, [fl.key('sourceId')]: src(base, item, scope) });
const rec = (id, done, param) => ({ $type: 1423554252, [fl.key('pSaveParam')]: param, [fl.key('challengeId')]: { $data: hx(id) }, [fl.key('isComplete')]: done });
const set = (sid, recs) => ({ [fl.key('challengeSetId')]: { $data: hx(sid) }, [fl.key('savedChallenges')]: recs });
const chalSection = (sets) => synth.code_section(SEC, { [fl.key('savedChallengeSets')]: sets });
const B = C.B_COUNTER;

// The eight menu categories (10 each; `done` of each complete), the counters in step, and one cheat tracker on the
// combat counter, one on the total, and one whose score is not the counter.
function menuSave(done = 2, { trackerScores = null } = {}) {
  const sets = C.CATEGORIES.map(([sid], c) => set(sid, Array.from({ length: 10 }, (_, i) =>
    rec(0x100 * (c + 1) + i, i < done, i < done ? EMPTY : scoreParam(0, 0x1234, 0x5678)))));
  const ts = trackerScores ?? [done, 8 * done, 99];
  sets.push(set(C.CHEAT_SET, [
    rec(0xd40c07aa, false, scoreParam(ts[0], B, C.CATEGORIES[0][0])),
    rec(0xa976680f, false, { $type: 4011723164, [fl.key('saveParams')]: [scoreParam(ts[1], B, 0)] }),
    rec(0xc2737d73, false, scoreParam(ts[2], B, C.CATEGORIES[0][0])),
  ]));
  const rows = C.CATEGORIES.map(([sid]) => ['int32', 'challengescompleted', sid, ST, done]);
  rows.push(['int32', 'challengescompleted', 0, ST, 8 * done], ['float', 'totalprogressmade', 'challengescompleted', ST, fl.pct32(8 * done, 70)]);
  return synth.container([[fl.STATS, synth.stats_section(rows)], [SEC, chalSection(sets)]]);
}

test('read: the eight categories, counters and progress', () => {
  const r = C.read(menuSave(2));
  assert.equal(r.categories.length, 8);
  assert.deepEqual(r.categories.map((c) => c.key), ['combat', 'criminal', 'exploration', 'fitness', 'shopping', 'sports', 'survival', 'vehicle']);
  assert.deepEqual([r.done, r.of, r.counter.value, r.counter.consistent], [16, 80, 16, true]);
  const combat = r.categories[0];
  assert.deepEqual([combat.done, combat.of, combat.counter, combat.consistent], [2, 10, 2, true]);
  assert.equal(combat.challenges[2].title, 'Combat challenge 3');
  assert.deepEqual(combat.challenges[2].progress, { score: '0', stat: '00001234/00005678/' + fl.hexid(fl.joaat(ST)) });
  assert.equal(combat.challenges[0].progress, null);
  assert.equal(r.possible.length, 64);
  assert.deepEqual(r.otherSets.map((x) => [x.key, x.of, x.editable]), [['profile_awards', 0, false], ['goals', 0, false], ['reward_trackers', 3, true]]);
  assert.ok(Math.abs(r.percent - fl.pct32(16, 70)) < 1e-6);
  assert.doesNotThrow(() => JSON.stringify(r));
});

test('apply: a category, its counters, the 100% row and the mirrored trackers', () => {
  const b = menuSave(2);
  const [out, log] = C.apply(b, { categories: ['combat'] });
  const r = C.read(out);
  assert.deepEqual([r.categories[0].done, r.categories[0].counter, r.counter.value, r.counter.consistent], [10, 10, 24, true]);
  const st = synth.stats_of(out);
  assert.ok(Math.abs(st.value('totalprogressmade', 'challengescompleted') - fl.pct32(24, 70)) <= 2e-6);    // written with 6 decimals
  assert.equal(log.filter((x) => x.what === 'challenge').length, 8);
  const t = new fl.Save(out).text(SEC);
  for (const x of C._records(t).filter((y) => y.set === C.CATEGORIES[0][0])) {
    assert.equal(x.done, true);
    assert.equal(t.slice(...x.param), C.EMPTY_PARAM);
  }
  const tr = Object.fromEntries(C._records(t).filter((y) => y.set === C.CHEAT_SET).map((y) => [fl.hexid(y.id), C._scores(t, ...y.param)[0]]));
  assert.equal(t.slice(tr.d40c07aa[0], tr.d40c07aa[1]), '10');           // the combat counter 2 -> 10
  assert.equal(t.slice(tr.a976680f[0], tr.a976680f[1]), '24');           // the total 16 -> 24, inside saveParams
  assert.equal(t.slice(tr.c2737d73[0], tr.c2737d73[1]), '99');           // not the counter: kept
  assert.deepEqual(log.filter((x) => x.what === 'tracker_kept').map((x) => x.id), ['c2737d73']);
  assert.equal(log.filter((x) => x.what === 'tracker_score').length, 2);
  assert.ok(C._records(t).filter((y) => y.set === C.CHEAT_SET).every((y) => !y.done));   // trackers are never completed here
  const [again, log2] = C.apply(out, { categories: ['combat'] });
  assert.equal(again, out);
  assert.deepEqual(log2, []);
});

test('apply: chosen ids, all categories, refusals', () => {
  const b = menuSave(0);
  const [out, log] = C.apply(b, { challenges: ['00000100', '0x00000201'] });
  assert.equal(log.filter((x) => x.what === 'challenge').length, 2);
  assert.equal(C.read(out).done, 2);
  const [all] = C.apply(b, {});
  assert.equal(C.read(all).done, 80);
  assert.equal(synth.stats_of(all).value('totalprogressmade', 'challengescompleted'), 100.0);
  assert.throws(() => C.apply(b, { challenges: ['0000ffff'] }), (e) => e.code === 'unknown_challenge');
  assert.throws(() => C.apply(b, { challenges: ['d40c07aa'] }), (e) => e.code === 'not_editable');
  assert.throws(() => C.apply(b, { categories: ['cooking'] }), (e) => e.code === 'unknown_category');
});

test('tables: the cheat lists add up to the 62 trackers, and every cheat has its text', () => {
  assert.deepEqual([cheatdata.CHEATS.length, cheatdata.UNLOCKED, cheatdata.STORY_MARKER, C.MARKER], [62, 2, 0xca39875f, 0xca39875f]);
  assert.deepEqual(cheatdata.CHEATS.find((x) => x[0] === 'Super Jump').slice(1, 3), [0x5469bc9c, 0x0c7d4ae2]);
  assert.equal(C.CHEAT_IDS.size, C.CHEAT_RECORDS);
  assert.equal(C.CHEATS.size + 2 * Object.keys(C.CHEAT_PAIRS).length + C.CHEATS_UNMATCHED_IDS.length, 62);
  assert.equal(C.CHEATS_UNMATCHED.length, C.CHEATS_UNMATCHED_IDS.length);
  assert.equal(C.BY_UNLOCK.size, 62);
  assert.ok([...C.BY_TRACKER.keys()].every((i) => C.CHEAT_IDS.has(i)));
  assert.equal(C.CHEAT_TEXT.size, 62);
  assert.equal(fl.hexid([...C.CHEATS.keys()][0]), 'a976680f');           // the Completion tab's order
  assert.equal(C._cheat_entries().length, 7 + 25 + 1);
  assert.equal(C._cheat_of(0x0c7d4ae2), 'Super Jump');
  assert.ok(C._INT.test('-123') && !C._INT.test('12a') && C._BYTE.test('255') && !C._BYTE.test('1000'));
});

// ---- cheats: the 62 trackers and the unlock lists in two other sections (ids as signed ints)
const s32 = (u) => (u | 0);
function cheatSave({ doneTrackers = [], states = {}, marker = 0, records = 62 } = {}) {
  const trackers = [...C.CHEAT_IDS].slice(0, records).map((i) => rec(i, doneTrackers.includes(i), doneTrackers.includes(i) ? EMPTY : scoreParam(0, 0x99, 0)));
  const chal = chalSection([set(C.CATEGORIES[0][0], [rec(0x100, false, EMPTY)]), set(C.CHEAT_SET, trackers)]);
  const rows = C.BY_UNLOCK;
  const ids = [...rows.keys(), C.MARKER];
  const half = 30;
  const list = (us) => ({ [C.K_UNLOCK_IDS]: synth.col('int_array', [0x11111111, ...us].map(s32)),
    [C.K_UNLOCK_STATES]: synth.col('char_array', [7, ...us.map((u) => (u === C.MARKER ? marker : states[u] ?? 0))]) });
  return synth.container([[fl.STATS, synth.stats_section([['int32', 'challengescompleted', 0, ST, 0]])], [SEC, chal],
    [0x6df5d2cf, synth.code_section(0x6df5d2cf, list(ids.slice(0, half)))], [0x7f587594, synth.code_section(0x7f587594, list(ids.slice(half)))]]);
}

test('read_cheats: the 62 cheats, their trackers and unlock states', () => {
  const super_ = C.BY_TRACKER.get(0x0c7d4ae2);
  const r = C.read_cheats(cheatSave({ doneTrackers: [0x0c7d4ae2], states: { [super_[1]]: 2 }, marker: 0 }));
  assert.equal(r.problem, null);
  assert.deepEqual([r.records, r.of, r.done, r.unlocked, r.cheats.length, r.entries.length], [62, 62, 1, 1, 62, 33]);
  const sj = r.cheats.find((x) => x.name === 'Super Jump');
  assert.deepEqual([sj.unlocked, sj.trackerDone, sj.state, sj.tracker], [true, true, 2, '0c7d4ae2']);
  assert.ok(sj.effect && sj.condition && sj.buttons.length);
  assert.deepEqual(r.storyFlag, { id: 'ca39875f', state: 0, set: false });
  assert.doesNotThrow(() => JSON.stringify(r));
  const bad = C.read_cheats(cheatSave({ records: 61 }));
  assert.deepEqual([bad.problem, bad.records, bad.cheats], ['cheats_layout', 0, []]);
});

test('apply_cheats: all cheats unlocked and their trackers completed, the marker only when asked', () => {
  const b = cheatSave({ marker: 0 });
  const [out, log] = C.apply_cheats(b, { cheats: 'all' });
  const r = C.read_cheats(out);
  assert.deepEqual([r.unlocked, r.done, r.storyFlag.set], [62, 62, false]);
  assert.equal(log.filter((x) => x.what === 'cheat').length, 62);
  const a = synth.sections(b), o = synth.sections(out);
  assert.equal(o[fl.STATS], a[fl.STATS]);
  const [again, log2] = C.apply_cheats(out, { cheats: 'all' });
  assert.equal(again, out);
  assert.deepEqual(log2, []);
  const [flagged, flog] = C.apply_cheats(out, { cheats: [], story_flag: true });
  assert.deepEqual(C.read_cheats(flagged).storyFlag, { id: 'ca39875f', state: 2, set: true });
  assert.equal(C.read_cheats(C.apply_cheats(cheatSave({ marker: 15 }), { cheats: [], story_flag: true })[0]).storyFlag.state, 15);   // bit 2 already set
  assert.deepEqual(flog.map((x) => x.what), ['story_flag']);
});

test('apply_cheats: chosen cheats by unlock or tracker id; a state that changes width', () => {
  const sj = C.BY_TRACKER.get(0x0c7d4ae2);
  const b = cheatSave({ states: { [sj[1]]: 9 } });
  const [out, log] = C.apply_cheats(b, { cheats: ['0c7d4ae2'] });
  assert.equal(log.length, 1);
  assert.deepEqual(log[0].state, [9, 11]);
  const r = C.read_cheats(out);
  assert.equal(r.cheats.find((x) => x.name === 'Super Jump').state, 11);
  assert.equal(r.unlocked, 1);
  const name = r.cheats.find((x) => x.name !== 'Super Jump').name;
  const unlockId = r.cheats.find((x) => x.name === name).id;
  const [out2] = C.apply_cheats(out, { cheats: ['0x' + unlockId] });
  assert.equal(C.read_cheats(out2).unlocked, 2);
});

test('apply_cheats and the older trackers choice: refusals', () => {
  const b = cheatSave();
  for (const bad of [null, [], 'all', {}, { cheats: 'all', x: 1 }, { cheats: 'all', story_flag: 1 }, { cheats: 3 }, { cheats: ['zz'] }]) {
    assert.throws(() => C.apply_cheats(b, bad), (e) => e.code === 'bad_request', JSON.stringify(bad));
  }
  assert.throws(() => C.apply_cheats(b, { cheats: ['00000100'] }), (e) => e.code === 'not_editable');
  assert.throws(() => C.apply_cheats(b, { cheats: ['0000ffff'] }), (e) => e.code === 'unknown_challenge');
  assert.throws(() => C.apply_cheats(cheatSave({ records: 61 }), { cheats: 'all' }), (e) => e.code === 'cheats_layout');
  const [out, log] = C.apply_cheats(b, { trackers: ['d40c07aa'] });
  assert.equal(log.length, 1);
  assert.equal(C.read_cheats(out).done, 1);
  assert.equal(C.read_cheats(out).unlocked, 0);                           // the unlock lists aren't touched
  const [all] = C.apply_cheats(b, { trackers: 'all' });
  assert.equal(C.read_cheats(all).done, 62);
  assert.equal(C.apply_cheats(all, { trackers: 'all' })[0], all);
  assert.throws(() => C.apply_cheats(b, { trackers: ['00000100'] }), (e) => e.code === 'not_editable');
});

// ---- profile awards: port of test_trophy_awards.py (Awards)
const COND = { $type: 3423802967, '$0x7f35e4f5': 1,
  '$0x371c022c': { '$0xf489d8ba': { $data: '0x25e86353' }, '$0xf50c1b43': { $data: '0x00000000' }, '$0x24d122e8': { $data: '0x00000000' } } };
const MULTI = { $type: 4011723164, '$0xa0f018c6': ['0x5d5f4749', '0x88e9723e'].map((h) => ({ $type: 1108273321, '$0x7f35e4f5': true,
  '$0x371c022c': { '$0xf489d8ba': { $data: h }, '$0xf50c1b43': { $data: '0x00000000' }, '$0x24d122e8': { $data: '0x00000000' } } })) };
const arec = (i, done, param) => rec(0x1000 + i, done, param);

function awardsSave({ done = 2, n = 54, condAt = [53], multiAt = [] } = {}) {
  const param = (i) => (i < done ? EMPTY : multiAt.includes(i) ? MULTI : condAt.includes(i) ? COND : EMPTY);
  const recs = Array.from({ length: n }, (_, i) => arec(i, i < done, param(i)));
  const other = [0, 1, 2].map((i) => arec(500 + i, false, EMPTY));
  const chal = chalSection([set(C.AWARD_SET, recs), set(C.CHEAT_SET, other)]);
  const rows = [0, 1, 2].map((o) => ['int32', 'numworkoutscompleted', 0, o, 0]);
  return synth.container([[fl.STATS, synth.stats_section(rows)], [SEC, chal]]);
}
const awardsOnly = (recs) => synth.container([[SEC, chalSection([set(C.AWARD_SET, recs)])]]);

test('Awards: read', () => {
  const r = C.read_awards(awardsSave({ done: 5 }));
  assert.deepEqual([r.done, r.of, r.problem], [5, 54, null]);
  assert.equal(r.awards.length, 54);
});

test('Awards: read refuses other layouts', () => {
  assert.notEqual(C.read_awards(awardsSave({ n: 53 })).problem, null);
  assert.equal(C.read_awards(awardsSave({ n: 53 })).done, null);
});

test('Awards: apply all', () => {
  const [out, log] = C.apply_awards(awardsSave({ done: 2 }), { awards: 'all' });
  assert.equal(log.length, 52);
  const r = C.read_awards(out);
  assert.deepEqual([r.done, r.problem], [54, null]);
  const t = new fl.Save(out).text(SEC);
  for (const x of C._records(t)) if (x.set === C.AWARD_SET) assert.equal(t.slice(...x.param), C.EMPTY_PARAM);
});

test('Awards: only awards change', () => {
  const b = awardsSave({ done: 2 });
  const [out] = C.apply_awards(b, { awards: 'all' });
  const a = synth.sections(b), o = synth.sections(out);
  assert.equal(a[fl.STATS], o[fl.STATS]);                                 // no stat counts the awards
  const sets = (x) => JSON.parse(x[SEC])[fl.CODE][fl.key(SEC)][fl.key('savedChallengeSets')];
  assert.deepEqual(sets(a)[1], sets(o)[1]);                               // the cheat trackers stay as they were
  const ids = (x) => sets(x)[0][fl.key('savedChallenges')].map((r) => r[fl.key('challengeId')]);
  assert.deepEqual(ids(a), ids(o));
});

test('Awards: idempotent', () => {
  const [out] = C.apply_awards(awardsSave(), { awards: 'all' });
  const [again, log] = C.apply_awards(out, { awards: 'all' });
  assert.equal(again, out);
  assert.deepEqual(log, []);
});

test('Awards: chosen ids only', () => {
  const [out, log] = C.apply_awards(awardsSave({ done: 0 }), { awards: ['0x00001005', '00001006'] });
  assert.equal(log.length, 2);
  assert.equal(C.read_awards(out).done, 2);
});

test('Awards: a condition record is completed with the empty parameter', () => {
  for (const opts of [{ done: 0, condAt: [10] }, { done: 0, condAt: [], multiAt: [10] }]) {
    const [out] = C.apply_awards(awardsSave(opts), { awards: ['0000100a'] });
    const t = new fl.Save(out).text(SEC);
    const r = C._records(t).find((x) => x.id === 0x1000 + 10);
    assert.equal(r.done, true);
    assert.equal(t.slice(...r.param), C.EMPTY_PARAM);
  }
});

test('Awards: the real played save layout with the compound condition', () => {
  const b = awardsSave({ done: 23, condAt: [46, 53], multiAt: [30] });
  const r = C.read_awards(b);
  assert.deepEqual([r.done, r.of, r.problem], [23, 54, null]);
  const [out, log] = C.apply_awards(b, { awards: 'all' });
  assert.equal(log.length, 54 - 23);
  assert.equal(C.read_awards(out).done, 54);
  const t = new fl.Save(out).text(SEC);
  for (const x of C._records(t)) {
    if (x.set !== C.AWARD_SET) continue;
    assert.equal(x.done, true);
    assert.equal(t.slice(...x.param), C.EMPTY_PARAM);
  }
  assert.equal(C.apply_awards(out, { awards: 'all' })[0], out);
});

test('Awards: a completed award with a leftover condition is refused', () => {
  const b = awardsOnly(Array.from({ length: 54 }, (_, i) => arec(i, true, i === 0 ? COND : EMPTY)));
  assert.throws(() => C.apply_awards(b, { awards: 'all' }), (e) => e.code === 'layout_changed');
});

test('Awards: refusals', () => {
  const b = awardsSave();
  for (const bad of [null, {}, { awards: 3 }, { awards: ['zz'] }, { awards: 'all', x: 1 }, 'all']) {
    assert.throws(() => C.apply_awards(b, bad), fl.FeatureError, JSON.stringify(bad));
  }
  assert.throws(() => C.apply_awards(b, { awards: ['0x0000ffff'] }), fl.FeatureError);       // not an award
  assert.throws(() => C.apply_awards(b, { awards: ['0x000011f4'] }), fl.FeatureError);       // a cheat tracker, not an award
  assert.throws(() => C.apply_awards(awardsSave({ n: 53 }), { awards: 'all' }), fl.FeatureError);
});

test('Awards: an unknown parameter shape is left alone', () => {
  const b = awardsOnly(Array.from({ length: 54 }, (_, i) => arec(i, false, i === 3 ? { $type: 7, x: 1 } : EMPTY)));
  assert.throws(() => C.apply_awards(b, { awards: 'all' }), (e) => e.code === 'award_condition');
  assert.equal(C.read_awards(b).problem, 'award_condition');
});

test('Awards: through savedit.apply', async () => {
  const A = await import('../../lib/sg/apply.mjs');
  assert.ok(A.COMPLETION_ORDER.includes('awards'));
  assert.ok(!A.COMPLETION_PARTS.includes('awards'));                                  // no 100% line: no overall recompute
  const [out, log] = await A.apply(awardsSave(), { completion: { awards: { awards: 'all' } } });
  assert.equal(C.read_awards(out).done, 54);
  assert.equal(log.filter((x) => x.step === 'award').length, 52, JSON.stringify(log.slice(0, 2)));
  assert.ok((await A.apply(out, { completion: { awards: { awards: 'all' } } }))[0].equals(out));
});
test('Trophies: personal best comes from the gym; read reports awards', { todo: !has('trophydata') && 'needs trophydata' }, async () => {
  const trophydata = await import('../../lib/sg/trophydata.mjs');
  const levels = await import('../../lib/sg/levels.mjs');
  const t = trophydata.TROPHIES.find((x) => x.id === 'personal_best');
  assert.equal(t.back, null);
  assert.equal(t.reason, 'gym');
  assert.equal(trophydata.plan_for(t), null);
  assert.equal(levels.LEVEL_MAX.muscle, 4);
  const out = trophydata.read(awardsSave({ done: 7 }));
  assert.equal(out.awards.done, 7);
  assert.equal(out.summary.settable, 12);
});

// ---- real saves, in memory
const skip = !realSaves().length && 'no real saves on this computer';
const changed = (a, b) => Object.keys(a).filter((k) => a[k] !== b[k]).map(Number);
const parses = (b) => Object.values(synth.sections(b)).forEach((x) => JSON.parse(x));

test('real saves: read, read_cheats and read_awards', { skip }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = C.read(jsav);
    assert.equal(r.categories.length, 8, slot);
    assert.equal(r.records, 212, slot);
    assert.ok(r.categories.every((c) => c.of === 10 && c.consistent), slot);
    assert.equal(r.counter.consistent, true, slot);
    const c = C.read_cheats(jsav);
    assert.equal(c.problem, null, slot);
    assert.equal(c.cheats.length, 62, slot);
    assert.ok(c.cheats.every((x) => x.unlocked === x.trackerDone), slot);
    const a = C.read_awards(jsav);
    assert.equal(a.problem, null, slot);
    assert.doesNotThrow(() => JSON.stringify([r, c, a]), slot);
  }
});

test('real saves: apply all categories changes only the challenges and stats sections', { skip }, () => {
  for (const { slot, jsav } of realSaves()) {
    const [out, log] = C.apply(jsav, { categories: 'all' });
    parses(out);
    assert.deepEqual(changed(synth.sections(jsav), synth.sections(out)).sort(), [fl.STATS, SEC].sort(), slot);
    assert.equal(synth.stats_skeleton(synth.sections(out)[fl.STATS]), synth.stats_skeleton(synth.sections(jsav)[fl.STATS]), slot);
    const r = C.read(out);
    assert.deepEqual([r.done, r.counter.consistent, r.categories.every((x) => x.consistent)], [80, true, true], slot);
    assert.ok(log.some((x) => x.what === 'challenge'), slot);
    assert.equal(C.apply(out, { categories: 'all' })[0], out, slot);
  }
});

test('real saves: apply_cheats all and apply_awards all touch only their sections', { skip }, () => {
  for (const { slot, jsav } of realSaves()) {
    const s = new fl.Save(jsav);
    const lists = new Set([...C._unlock_lists(s)[1].keys()].map((i) => s.ents[i][0]));
    const [out] = C.apply_cheats(jsav, { cheats: 'all' });
    parses(out);
    for (const k of changed(synth.sections(jsav), synth.sections(out))) assert.ok(k === SEC || lists.has(k), `${slot} ${fl.hexid(k)}`);
    const r = C.read_cheats(out);
    assert.deepEqual([r.unlocked, r.done], [62, 62], slot);
    assert.equal(C.apply_cheats(out, { cheats: 'all' })[0], out, slot);
    const [aw] = C.apply_awards(jsav, { awards: 'all' });
    assert.deepEqual(changed(synth.sections(jsav), synth.sections(aw)).filter((k) => k !== SEC), [], slot);
    assert.equal(C.read_awards(aw).done, 54, slot);
    assert.equal(C.apply_awards(aw, { awards: 'all' })[0], aw, slot);
  }
});
