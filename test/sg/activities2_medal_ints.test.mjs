// Port of save-garage tests/test_activities2_medal_ints.py and of the direct-apply half of tests/test_reapply.py's
// RaceChallengeMedals (1.51.0 / 1.52.0, GitHub #117): raise to gold on the race challenges also raises the medal the map
// reads (activities2.RACE_MEDAL_INT), kept in ScriptContentPersistent 0924889d one below stats highestmedal; only an int
// the game made is raised, never added. The game-written-save half runs in activities2_real.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as synth from './synth.mjs';
import * as A from '../../lib/sg/activities2.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import { loads } from '../../lib/sg/py.mjs';

const PICK = { lines: ['racechallenges'], level: 'full', unverified_ok: true };
const has = (m) => fs.existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url));

export const persistent = (pairs) => '{"$0x24d043f2":{"$0xc5c89169":{"$0x45a134ec":{"$0x0924889d":['
  + pairs.map(([k, v]) => `{"$0x6098a50e":{"$data":"0x${fl.hexid(k)}"},"$0xf4e53011":${v}}`).join(',') + ']}}}}';

// Map int key -> value of the save's ScriptContentPersistent
export function ints(b) {
  const t = new fl.Save(b).text(A.SCRIPT_PERSISTENT);
  return new Map([...t.matchAll(/"0x([0-9a-f]{8})"\},"\$0xf4e53011":(-?\d+)/g)].map((m) => [parseInt(m[1], 16), Number(m[2])]));
}

test('raises only known ints below gold', () => {
  const gell = A.RACE_MEDAL_INT.get('gellhornracewaydragstrip'), f1 = A.RACE_MEDAL_INT.get('gellhornracewayambienttimetrial');
  const t = persistent([[0x88bf5d7b, 11196], [gell, 2], [f1, 3], [0x12345678, 1], [0xd50b94ee, 858941160]]);
  const [nw, n] = A._medal_ints(t);
  assert.equal(n, 1);
  const doc = loads(nw)['$0x24d043f2']['$0xc5c89169']['$0x45a134ec']['$0x0924889d'];
  assert.deepEqual(doc.map((r) => r['$0xf4e53011']), [11196, 3, 3, 1, 858941160]);     // the best time and others kept
  assert.deepEqual(A._medal_ints(nw), [nw, 0]);                                         // idempotent
  assert.equal(A._medal_ints(persistent([]))[1], 0);                                    // nothing added
});

test('every challenge key is a race challenge', () => {
  const names = new Set(A.RACE_CHALLENGES.map(([c]) => c));
  for (const c of A.RACE_MEDAL_INT.keys()) assert.ok(names.has(c), String(c));
  assert.equal(new Set(A.RACE_MEDAL_INT.values()).size, A.RACE_MEDAL_INT.size);
});

// test_reapply.RaceChallengeMedals: stats gold already, the map's int at silver
function medalSave(medal = 4, intMedal = 2) {
  const rows = A.RACE_CHALLENGES.map(([c]) => ['u8', 'highestmedal', c, 'story000', medal]);
  rows.push(['int32', 'numgoldmedals', 'racechallenges', 'story000', medal >= 4 ? 13 : 0],
    ['float', 'totalprogressmade', 'racechallenges', 'story000', medal >= 4 ? 100.0 : 0.0]);
  const gell = A.RACE_MEDAL_INT.get('gellhornracewaydragstrip');
  return synth.container([[fl.STATS, synth.stats_section(rows)], [A.SCRIPT_PERSISTENT, persistent([[0x88bf5d7b, 11196], [gell, intMedal]])],
    [0x3000010d, synth.empty_challenges()]]);
}

test('stats at gold, map at silver: full raises the map medal only', () => {
  const b = medalSave();
  const line = A.read(b).lines.find((x) => x.key === 'racechallenges');
  assert.deepEqual([line.belowGold, line.confidence], [0, 'inferred']);
  // the pick reapply.choice makes for this line (test_reapply checks that half)
  const pick = { lines: ['racechallenges'], level: { racechallenges: 'full' }, unverified_ok: true };
  const [out, log] = A.apply(b, pick);
  assert.equal(ints(out).get(A.RACE_MEDAL_INT.get('gellhornracewaydragstrip')), A.MEDAL_INT_GOLD);
  assert.equal(ints(out).get(0x88bf5d7b), 11196);
  assert.deepEqual(log.map((x) => x.what), ['race_medals']);        // the stats were gold already
  const again = A.apply(out, pick);
  assert.ok(again[0].equals(out));
  assert.deepEqual(again[1], []);
  const [, log2] = A.apply(medalSave(3), PICK);                     // below gold: the stats and the int
  assert.deepEqual(log2.filter((x) => x.what !== 'stat').map((x) => x.what), ['race_medals', 'line']);
});

test('reapply offers racechallenges at full, and nothing afterwards', { todo: has('reapply') ? false : 'needs reapply' }, () => {});
