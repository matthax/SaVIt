// Port of save-garage tests/test_activity_unlocks.py (pull request #97, Flailes): the 32 activity entries of the unlock
// lists. 'full' on video games, races, race challenges or drones raises that line's entries to state | 2 (the game's
// unlocked / paid value), the extra 'unlocks' all 32; entries the story may set (unlock_flow_story000_*, two race series,
// two race challenges) are never written; the PR's inferred and invented extras are not offered. The edits read the lists
// with weaponunlocks._lists: those tests are todo until lib/sg/weaponunlocks.mjs is there. The list helpers are ported from
// tests/test_variant_unlock_states.py.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as synth from './synth.mjs';
import * as act from '../../lib/sg/activities2.mjs';
import * as challenges from '../../lib/sg/challenges.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import { loads } from '../../lib/sg/py.mjs';

const WU = fs.existsSync(new URL('../../lib/sg/weaponunlocks.mjs', import.meta.url));
const NEEDS_WU = WU ? false : 'needs weaponunlocks';
const ST = 'story000';
const [A, B, C, D] = [0x6df5d2cf, 0x7f587594, 0x038b7dfc, 0x84ca8078];
const BLOCK = '$0x56585b94';
const FLOW = fl.joaat('unlock_flow_story000_streetart_1010');
const STORY_RACE = fl.joaat('unlock_racing_ambrosia');
const ARCADE = act.ARCADE_UNLOCKS.map((g) => fl.joaat(`unlock_arcade_${g}_unlocked`));
const ALL = act.UNLOCKS.map(([n]) => fl.h(n));

const signed = (x) => (x & 0x80000000 ? x - 2 ** 32 : x);
const col = (kind, vs) => (vs.length ? { $content: kind, $data: vs } : { $content: kind });
const unlockSection = (sec, block, pairs) => synth.code_section(sec, { [challenges.K_UNLOCK_IDS]: col('int_array', pairs.map(([i]) => signed(i))),
  [challenges.K_UNLOCK_STATES]: col('char_array', pairs.map(([, s]) => s)), [BLOCK]: block });

// Map id -> state over the four lists
function states(b) {
  const s = new fl.Save(b), out = new Map();
  s.ents.forEach((e, n) => {
    if (![A, B, C, D].includes(e[0])) return;
    const pl = loads(s.secs[n])[fl.CODE][fl.key(e[0])];
    const ids = pl[challenges.K_UNLOCK_IDS].$data || [], sts = pl[challenges.K_UNLOCK_STATES].$data || [];
    ids.forEach((x, i) => out.set(Number(x) >>> 0, Number(sts[i])));
  });
  return out;
}

function save(pairsA, pairsB = []) {
  const b = synth.container([[fl.STATS, synth.stats_section([['int32', 'totalprogressmade', 0, ST, 0]])], [A, unlockSection(A, 0, pairsA)],
    [B, unlockSection(B, 1, pairsB)], [C, unlockSection(C, 2, [])], [D, unlockSection(D, 3, [])]]);
  return new fl.Save(b).build();       // the container's tail as Save.build writes it, which the edit's check compares
}

const EXTRA = { lines: [], extras: ['unlocks'] };

test('names', () => {
  assert.equal(act.UNLOCKS.length, 32);
  assert.ok(!ALL.includes(STORY_RACE));
  assert.ok(!ALL.includes(FLOW));
  assert.equal(new Set(ALL).size, 32);
  assert.deepEqual(new Set(act.UNLOCKS.map(([, l]) => l)), new Set(['videogames', 'races', 'racechallenges', 'drones']));
});

test('extra unlocks: all and nothing else', { todo: NEEDS_WU }, () => {
  const half = ALL.length / 2;
  const b = save([...ALL.slice(0, half).map((u) => [u, 0]), [FLOW, 0], [STORY_RACE, 0]], ALL.slice(half).map((u) => [u, 0]));
  const [out, log] = act.apply(b, EXTRA);
  const st = states(out);
  assert.deepEqual(new Set(ALL.map((u) => st.get(u))), new Set([2]));
  assert.deepEqual([st.get(FLOW), st.get(STORY_RACE)], [0, 0]);
  assert.deepEqual(log.map((x) => x.what), ['unlocks']);
  const again = act.apply(out, EXTRA);
  assert.ok(again[0].equals(out));
  assert.deepEqual(again[1], []);
  assert.equal(act.read(out).extras[0].done, 32);
});

test('extra unlocks: higher bits kept', { todo: NEEDS_WU }, () => {
  const [out] = act.apply(save([[ARCADE[0], 1], [ARCADE[1], 2]]), EXTRA);
  assert.deepEqual([states(out).get(ARCADE[0]), states(out).get(ARCADE[1])], [3, 2]);
});

test('extra unlocks: an unlisted entry is left out', { todo: NEEDS_WU }, () => {
  const [out, log] = act.apply(save([[ARCADE[0], 0]]), EXTRA);
  assert.deepEqual([...states(out).keys()], [ARCADE[0]]);       // nothing added to the lists
  assert.equal(log[0].unlisted.length, 31);
});

test('left-out extras are refused', () => {
  const b = save([]);                    // refused before the save is read: no weaponunlocks needed
  for (const x of ['gamecompletion', 'pooltables', 'golfchallenges', 'eris', 'gamestats']) {
    assert.throws(() => act.apply(b, { lines: [], extras: [x], unverified_ok: true }), (e) => e instanceof fl.FeatureError && e.message === 'bad_request', x);
  }
  assert.throws(() => act.apply(b, { lines: [], extras: 'unlocks' }), fl.FeatureError);
});

// what this port does while weaponunlocks.mjs isn't there (Python's behaviour on lists not as weaponunlocks expects them)
test('without weaponunlocks: read reports the lists, the extra is refused, a line still writes', { skip: WU ? 'weaponunlocks is there' : false }, () => {
  const b = save(ALL.map((u) => [u, 0]));
  const r = act.read(b);
  assert.deepEqual([r.extras[0].problem, r.extras[0].of, r.extras[0].unlisted.length], ['unlock_layout', 0, 32]);
  assert.throws(() => act.apply(b, EXTRA), (e) => e instanceof fl.FeatureError && e.code === 'unlock_layout');
});
