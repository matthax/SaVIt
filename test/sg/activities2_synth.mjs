// Synthetic saves shared by the activities2 tests (ports of the helpers in save-garage's tests/test_activities2_medals.py
// and tests/test_activities2_race_records.py). Nothing here comes from a real save.
import * as synth from './synth.mjs';
import * as A from '../../lib/sg/activities2.mjs';
import * as challenges from '../../lib/sg/challenges.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import { dumps, loads } from '../../lib/sg/py.mjs';

export const ST = 'story000';
export const PAIRS_KEY = '$0xee18971a', INTS_KEY = '$0x0924889d';

// ---------------------------------------------------------------- shooting ranges and race challenges (medals)
export const RACE_COUNTER = ['numgoldmedals', 'racechallenges', ST];
export const ALL_GOLD = A._medal_counts(new Map(A._courses().map(([, r, t]) => [A.course_id(r, t), 4])));
export const NONE = new Map([...ALL_GOLD.keys()].map((k) => [k, 0]));
export const k3 = (b, q, o) => A._k3(b, q, o);

// counters: Map _k3 -> value
export function medalSave(courseMedal, counters, raceMedal = 0, raceCounter = 0) {
  let rows = [];
  for (const [, rng, tier] of A._courses()) {
    rows.push(['u8', 'highestmedal', tier, rng, courseMedal], ['bool', 'unlocked', tier, rng, courseMedal > 0],
      ['int32', 'timescompleted', tier, rng, courseMedal ? 1 : 0], ['int32', 'bestscore', tier, rng, 0]);
  }
  for (const [k, v] of counters) { const [b, q, o] = JSON.parse(k); rows.push(['int32', b, q, o, v]); }
  const owners = [...new Set(A._courses().map(([, rng]) => rng))].sort().concat(A.VENUES.map(([v]) => v));
  for (const o of owners) rows.push(['bool', 'unlocked', 0, o, false], ['int32', 'challengesunlocked', 0, o, 0], ['int32', 'uniquechallengescompleted', 0, o, 0]);
  rows = rows.concat(A.VENUES.map(([v]) => ['int32', 'shootingrangecoursesunlocked', 0, v, 0]));
  rows = rows.concat(['shootingrangelocationsunlocked', 'shootingrangecoursesunlocked', 'shootingrangechallengesunlocked'].map((b) => ['int32', b, 0, ST, 0]));
  rows = rows.concat(A.RACE_CHALLENGES.map(([c]) => ['u8', 'highestmedal', c, ST, raceMedal]));
  rows.push(['int32', ...RACE_COUNTER, raceCounter]);
  const gold = counters.get(k3('shootingrangegoldmedals', 0, ST));
  rows.push(['float', 'totalprogressmade', 'shootingrangegoldmedals', ST, fl.pct32(gold, 42)],
    ['float', 'totalprogressmade', 'racechallenges', ST, fl.pct32(raceCounter, 10)],
    ['float', 'totalprogressmade', 0, ST, 0.0]);
  return synth.container([[fl.STATS, synth.stats_section(rows)], [challenges.SEC, synth.empty_challenges()]]);
}

export const line = (b, key) => A.read(b).lines.find((x) => x.key === key);

// ---------------------------------------------------------------- races and drones (records)
export const MUD = 2039622518256011525n;
export const FOREIGN = [1234567890123456789n, A.FIRST];
export const RANGE_POOL = { $key: '0x04568609', '$0x9147ec30': [], [PAIRS_KEY]: [{ '$0x7ba4461c': 17755525892020059654n,
  '$0x98bab591': { $data: '0x8e75a817' } }] };

// race and drone rows, nothing won or flown; route: [venue, route, besttime, attempts] flown for real, as VIC's;
// droneState: every route's completionstate (an older version's 'full' wrote 1), with an attempt, venues found
export function raceStats(counter = 0, drones = 0, route = null, droneState = 0) {
  let rows = [];
  for (const r of A.RACES) for (const b of ['raceswon', 'racesplayed']) rows.push(['u32', b, r, ST, 0]);
  for (const [g] of A.RACE_GROUPS) {
    for (const b of ['uniqueraceswon', 'uniqueracesplayed', 'raceswon', 'racesplayed', 'racescompleted', 'firstplacereached']) rows.push(['u32', b, g, ST, 0]);
  }
  rows.push(['u32', 'uniqueraceswon', 0, ST, counter], ['int32', 'droneracesroutescompleted', 0, ST, drones],
    ['u8', 'droneracesfound', 0, ST, droneState ? 14 : 0], ['float', 'totalprogressmade', 0, ST, 0.0],
    ['float', 'totalprogressmade', 'uniqueraceswon', ST, fl.pct32(counter, 30)],
    ['float', 'totalprogressmade', 'droneracesroutescompleted', ST, fl.pct32(drones, 42)]);
  for (const v of A.DRONE_VENUES) {
    const mine = Boolean(route && route[0] === v);
    rows.push(['bool', 'found', 0, v, mine || Boolean(droneState)], ['u8', 'routescompleted', 0, v, droneState ? 3 : mine ? 1 : 0],
      ['int64', 'besttime', 0, v, mine ? route[2] : 0]);
    for (const r of A.DRONE_ROUTES) {
      const flown = mine && route[1] === r;
      rows.push(['u8', 'completionstate', r, v, flown ? 1 : droneState], ['int64', 'besttime', r, v, flown ? route[2] : 0],
        ['u32', 'attempts', r, v, flown ? route[3] : droneState ? 1 : 0]);
    }
  }
  return synth.stats_section(rows);
}

const poolObj = (key, pairs, own = [{ $data: '0x03c08e80' }]) => ({ $key: key, '$0x9147ec30': own,
  [PAIRS_KEY]: pairs.map(([c, u]) => ({ '$0x7ba4461c': BigInt(c), '$0x98bab591': { $data: '0x' + fl.hexid(u) } })) });

// ContentPools: hamletracing (empty), a shooting range, Animal Crackers (empty), the VC pool with the pairs vc, the Mud
// Club pool with the pairs mud (null: the game hasn't created it), the drone pool (empty); extra: more pool objects
export function racePools(vc = [], mud = null, foreign = true, extra = []) {
  const states = [{ $key: '0x1db1d389', '$0x9147ec30': [], [PAIRS_KEY]: [] }, RANGE_POOL,
    { $key: '0xbaa70621', '$0x9147ec30': [], [PAIRS_KEY]: [] },
    poolObj('0x84f50707', [...vc, ...(foreign ? [FOREIGN] : [])])];
  if (mud !== null) states.push(poolObj('0x9ec1083f', mud));
  states.push({ $key: '0x49400941', '$0x9147ec30': [], [PAIRS_KEY]: [] }, ...extra);
  return synth.code_section(A.POOLS, { '$0x86ed7191': states });
}

export function persistent(ints = [], array = true) {
  const rows = ints.map(([k, v]) => ({ '$0x6098a50e': { $data: '0x' + fl.hexid(k) }, '$0xf4e53011': v }));
  return dumps({ '$0x24d043f2': { '$0xc5c89169': { '$0x45a134ec': array ? { [INTS_KEY]: rows } : {} } } });
}

export function raceSave({ counter = 0, drones = 0, route = null, vc = [], mud = [], leaveOut = [], droneState = 0, pools = null } = {}) {
  const secs = [[fl.STATS, raceStats(counter, drones, route, droneState)], [challenges.SEC, synth.empty_challenges()],
    [A.POOLS, pools ?? racePools(vc, mud)], [A.SCRIPT_PERSISTENT, persistent()]];
  return synth.container(secs.filter(([h]) => !leaveOut.includes(h)));
}

// {pool key: [[ContentId (BigInt), unlock]]} in file order
export function poolPairs(b) {
  const states = loads(synth.sections(b)[A.POOLS])[fl.CODE][fl.key(A.POOLS)]['$0x86ed7191'];
  return Object.fromEntries(states.map((x) => [x.$key, x[PAIRS_KEY].map((p) => [BigInt(p['$0x7ba4461c']), parseInt(p['$0x98bab591'].$data, 16)])]));
}

export const won = (contents) => contents.flatMap((c) => A.PLACES.map((u) => [BigInt(c), u]));
export const pairKey = ([c, u]) => `${BigInt(c)}|${u}`;
export const pairSet = (pairs) => new Set(pairs.map(pairKey));
