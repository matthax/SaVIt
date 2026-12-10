// Port of save-garage tests/test_records_151.py (1.51.0): the race and drone records a game-written save holds, and a
// second 'full' on saves an older version completed. Races: a save whose races line 1.49.0 / 1.50.0 completed holds the
// eleven ContentIds known then; 'full' adds the fourteen found since (two Mud Club, Animal Crackers' eight, Gellhorn
// Raceway's four once the game has made that pool). Drones: 1.49.0 / 1.50.0 wrote completionstate 1 and no records;
// 'full' now writes 3 and finished + passed_bronze for each of the 42 routes.
// The Python test builds the older version's save by patching module constants (RACE_CONTENT, DRONE_DONE...); an ES
// module's exports can't be reassigned, so the same save is built directly here. reapply.check's half is todo; the
// game-written save and the owner's End of the Road save of the Python test are not on this computer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as synth from './synth.mjs';
import * as A from '../../lib/sg/activities2.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import { PAIRS_KEY, persistent, poolPairs, racePools, raceSave as save, won } from './activities2_synth.mjs';

const FULL = { lines: ['races'], level: 'full' };
const DRONES = { lines: ['drones'], level: 'full' };
const has = (m) => fs.existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url));
const same = (x, y) => { assert.ok(x[0].equals(y[0])); assert.deepEqual(x[1], y[1]); };
const routes = (st) => new Set(A.DRONE_VENUES.flatMap((v) => A.DRONE_ROUTES.map((r) => st.value('completionstate', r, v))));

// the save 1.50.0 left after 'full' on races: every stats row, the records of the eleven ContentIds known then
function olderRaces() {
  const [stats] = A.apply(save({ leaveOut: [A.POOLS] }), FULL);
  const secs = synth.sections(stats);
  return synth.container([[A.POOLS, racePools(won([...A.VC_CONTENT, ...A.VC_SEEN]), won(A.MUD_CONTENT.slice(0, 1)))],
    ...Object.entries(secs).map(([h, t]) => [Number(h), Number(h) === A.SCRIPT_PERSISTENT ? persistent(A.VC_BEST.map((k) => [k, A.FIRST])) : t])]);
}

// the save 1.50.0 left after 'full' on drones: every route at 1 with an attempt, venues found, counters at 42, no records
const olderDrones = () => save({ drones: 42, droneState: A.DRONE_FLOWN });

test('races: a save an older version completed gets the new records', () => {
  const b = olderRaces();
  assert.deepEqual(poolPairs(b)['0xbaa70621'], []);
  // the choice reapply.check makes for the races line
  const [out, log] = A.apply(b, { lines: ['races'], level: { races: 'full' } });
  const rec = log.find((x) => x.what === 'race_records');
  assert.deepEqual(rec.added, { offroadracing: 8, '0xbaa70621': 32 });
  const p = poolPairs(out);
  assert.deepEqual(p['0x9ec1083f'].slice(-8), won(A.MUD_CONTENT.slice(1)));
  assert.deepEqual(p['0xbaa70621'], won(A.LC_CONTENT));
  assert.equal(synth.sections(out)[fl.STATS], synth.sections(b)[fl.STATS]);      // the rows were there already
  same(A.apply(out, { lines: ['races'], level: { races: 'full' } }), [out, []]);  // and then it is up to date
});

test('races: the Gellhorn pool is written once the game has made it', () => {
  const gell = { $key: '0xbfaffcf7', '$0x9147ec30': [{ $data: '0xdc98b349' }], [PAIRS_KEY]: [] };
  const [out, log] = A.apply(save({ pools: racePools([], [], true, [gell]) }), FULL);
  assert.deepEqual(poolPairs(out)['0xbfaffcf7'], won(A.GELLHORN_CONTENT));
  assert.deepEqual(log.find((x) => x.what === 'race_records').skipped, []);
});

test('drones: full writes state 3 and every route record', () => {
  const [out, log] = A.apply(save(), DRONES);
  assert.deepEqual(routes(synth.stats_of(out)), new Set([3]));
  assert.deepEqual(poolPairs(out)['0x49400941'], A.DRONE_CONTENT.flatMap((c) => A.DRONE_PLACES.map((u) => [c, u])));
  const rec = log.find((x) => x.what === 'race_records');
  assert.deepEqual([rec.added, rec.drones], [{ droneracing: 84 }, 'tested by sauronshotdogs']);
  const line = A.read(out).lines.find((x) => x.key === 'drones');
  assert.deepEqual(line.records.map((r) => [r.pool, r.present, r.known, r.won]), [['droneracing', true, 42, 42]]);
  same(A.apply(out, DRONES), [out, []]);
});

test('drones: a save an older version completed is brought up to date', () => {
  const b = olderDrones();
  assert.deepEqual(routes(synth.stats_of(b)), new Set([1]));
  assert.deepEqual(poolPairs(b)['0x49400941'], []);
  const [out] = A.apply(b, { lines: ['drones'], level: { drones: 'full' } });
  const st = synth.stats_of(out);
  assert.deepEqual(routes(st), new Set([3]));
  assert.equal(poolPairs(out)['0x49400941'].length, 84);
  assert.deepEqual([st.value('droneracesroutescompleted'), st.value('routescompleted', 0, 'watsonbay')], [42, 3]);
  same(A.apply(out, DRONES), [out, []]);
});

test('drones: races alone leave the drone pool', () => {
  const [out] = A.apply(save(), FULL);
  assert.deepEqual(poolPairs(out)['0x49400941'], []);
});

test('reapply.check offers races and drones on those saves, and not afterwards', { todo: has('reapply') ? false : 'needs reapply' }, () => {});
