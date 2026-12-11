// Port of NotHGM/save-garage tests/test_reapply.py (GPL-3.0, with the additional terms in NOTICE): Apply again
// (lib/sg/reapply.mjs). A Completion line the save already reads as done is offered again only when the page's pick
// for it would still change bytes, and applying that pick twice is idempotent. Synthetic saves: the stunts line, from a
// stats section with every stunt done (as an older version wrote it, without the county rows), and the race challenge
// medals. The page's picks are checked against SaVIt's public/areas/completion.js (LINE_PICK), so the engine checks
// what the button sends. The real saves on this computer, in memory: completed this version's way, nothing is offered.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as A2 from '../../lib/sg/activities2.mjs';
import * as A from '../../lib/sg/apply.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as R from '../../lib/sg/reapply.mjs';
import * as savedit from '../../lib/sg/savedit.mjs';
import * as sm from '../../lib/sg/savedit_more.mjs';
import * as synth from './synth.mjs';
import * as stunts from './stuntsynth.mjs';
import { realSaves } from './real.mjs';

const UI = fs.readFileSync(new URL('../../public/areas/completion.js', import.meta.url), 'utf8');

// a save of one stats section with every stunt's rows, and the given stunt edits applied
function stats_save(edits = null) {
  const b = synth.container([[fl.STATS, stunts.stats()]]);
  if (!edits) return b;
  const s = new fl.Save(b); s.set_text(fl.STATS, savedit._apply_stats(s.text(fl.STATS), edits)[0]); return s.build();
}

test('Stunts: done without the county rows is offered', () => {
  const old = sm.stunt_edits(stunts.EMPTY, ['jumps', 'base', 'bridges']).filter((e) => !e.label.includes('county'));
  const [ids, n] = R.stunts_choice(stats_save(old));
  assert.deepEqual(ids, ['jumps', 'base', 'bridges']);
  assert.equal(n, 10);                       // five county rows for the jumps and five for the bridges
});
test('Stunts: applied once, it is not offered again', () => {
  const b = stats_save(sm.stunt_edits(stunts.EMPTY, ['jumps', 'base', 'bridges']));
  assert.deepEqual(R.stunts_choice(b), [['jumps', 'base', 'bridges'], 0]);
  assert.deepEqual(sm.stunt_edits(sm.section(b, fl.STATS), ['jumps', 'base', 'bridges']), []);
});
test('Stunts: nothing done, nothing offered', () => {
  assert.deepEqual(R.stunts_choice(stats_save()), [[], 0]);
});

test("Picks: each pick is the one the page's lines send (LINE_PICK)", () => {
  const body = UI.match(/const LINE_PICK = \{([\s\S]*?)\};/)[1];
  const page = Object.fromEntries([...body.matchAll(/(\w+): \[([^\]]*)\]/g)].map(([, k, v]) => [k, v.replace(/'/g, '').replace(/ /g, '').split(',')]));
  const part = { rob: null, coll: 'collectibles', feat: null, comp: 'compendium', act: 'activities2' };
  for (const [key, [p, choice]] of Object.entries(R.PICKS)) {
    const [kind, ...rest] = page[key];
    assert.equal(p, part[kind] ?? rest[0], key);
    const inner = rest.at(-1);
    if (kind === 'rob') assert.deepEqual(choice.lines, [inner], key);
    else if (kind === 'coll') assert.deepEqual(choice.categories, [inner], key);
    else if (kind === 'comp') assert.deepEqual(choice.groups, [inner], key);
  }
  for (const key of R.ACTIVITY_LINES) assert.deepEqual(page[key], ['act', key]);
  assert.ok(UI.includes("{ hoops: ids ? ids.map(Number) : 'all', scored: true, county_counters: 'update' }"));
  assert.deepEqual(R.PICKS.hoops[1], { hoops: 'all', scored: true, county_counters: 'update' });
});
test('Picks: the activity level follows the page', () => {
  assert.deepEqual(R.activity_choice({ key: 'videogames', confidence: 'verified' }).level, { videogames: 'full' });
  assert.deepEqual(R.activity_choice({ key: 'pool', confidence: 'inferred' }).level, { pool: 'counter' });
  assert.deepEqual(R.activity_choice({ key: 'races', confidence: 'experimental' }), { lines: ['races'], level: { races: 'full' }, unverified_ok: true });
  assert.deepEqual(R.activity_choice({ key: 'races', confidence: 'tested' }), { lines: ['races'], level: { races: 'full' }, unverified_ok: false });
  const raise = { key: 'shootingranges', confidence: 'verified', belowGold: 3, counter: 42, of: 42 };
  assert.equal(R.choice('shootingranges', [raise]), null);      // the page offers Raise to gold instead
  assert.equal(R.choice('story'), null);
  assert.equal(R.choice('bret', [{ key: 'bret', confidence: 'counter_only' }]), null);
});

// 1.52.0, Save Garage issue #117: race challenges all gold in the stats while the map's medal ints still read silver
// are offered Apply again at 'full', which raises those ints; afterwards nothing is offered
const persistent = (pairs) => '{"$0x24d043f2":{"$0xc5c89169":{"$0x45a134ec":{"$0x0924889d":['
  + pairs.map(([k, v]) => `{"$0x6098a50e":{"$data":"0x${fl.hexid(k)}"},"$0xf4e53011":${v}}`).join(',') + ']}}}}';
const ints = (b) => new Map([...new fl.Save(b).text(A2.SCRIPT_PERSISTENT).matchAll(/"0x([0-9a-f]{8})"\},"\$0xf4e53011":(-?\d+)/g)].map((m) => [parseInt(m[1], 16), Number(m[2])]));
function medalSave(medal = 4, intMedal = 2) {
  const rows = A2.RACE_CHALLENGES.map(([c]) => ['u8', 'highestmedal', c, 'story000', medal]);
  rows.push(['int32', 'numgoldmedals', 'racechallenges', 'story000', medal >= 4 ? 13 : 0], ['float', 'totalprogressmade', 'racechallenges', 'story000', medal >= 4 ? 100.0 : 0.0]);
  return synth.container([[fl.STATS, synth.stats_section(rows)], [A2.SCRIPT_PERSISTENT, persistent([[0x88bf5d7b, 11196], [A2.RACE_MEDAL_INT.get('gellhornracewaydragstrip'), intMedal]])],
    [0x3000010d, synth.empty_challenges()]]);
}
const raceLine = (b) => A2.read(b).lines.find((x) => x.key === 'racechallenges');
test('RaceChallengeMedals: offered at full, and it raises the map medal', () => {
  const b = medalSave(), line = raceLine(b);
  assert.deepEqual([line.belowGold, line.confidence], [0, 'inferred']);
  const [part, pick] = R.choice('racechallenges', [line]);
  assert.deepEqual([part, pick], ['activities2', { lines: ['racechallenges'], level: { racechallenges: 'full' }, unverified_ok: true }]);
  const [out, log] = A2.apply(b, pick);
  assert.equal(ints(out).get(A2.RACE_MEDAL_INT.get('gellhornracewaydragstrip')), A2.MEDAL_INT_GOLD);
  assert.deepEqual(log.map((x) => x.what), ['race_medals']);                     // the stats were gold already
  assert.equal(R.choice('racechallenges', [raceLine(out)]) && R.check(out).racechallenges, undefined);
});
test('RaceChallengeMedals: below gold keeps Raise to gold and the counter pick', () => {
  const c = R.choice('racechallenges', [raceLine(medalSave(3))]);
  assert.ok(c === null || c[1].level.racechallenges === 'counter');
});
test('check: offered lines carry their part, pick and changes, and applying them leaves nothing', () => {
  const b = medalSave();
  const found = R.check(b);
  assert.deepEqual(Object.keys(found), ['racechallenges']);
  assert.deepEqual(found.racechallenges, { part: 'activities2', choice: { lines: ['racechallenges'], level: { racechallenges: 'full' }, unverified_ok: true }, changes: 1 });
  const [once] = A2.apply(b, found.racechallenges.choice);        // the part alone, as check runs it
  assert.deepEqual(R.check(once), {});
  const [twice] = A2.apply(once, found.racechallenges.choice);
  assert.ok(twice.equals(once));                                                // the same pick a second time: same bytes
});

// the real saves, in memory: whatever check offers, applied, leaves nothing to offer
const skip = !realSaves().length && 'no real saves on this computer';
test('real saves: applying what check offers leaves nothing to offer', { skip }, async () => {
  for (const { slot, jsav } of realSaves()) {
    const found = R.check(jsav);
    if (!Object.keys(found).length) continue;
    const comp = {};
    for (const x of Object.values(found)) if (x.part !== 'stunts') comp[x.part] = x.choice;
    const [once] = await A.apply(jsav, { completion: comp });
    assert.deepEqual(Object.keys(R.check(once)).filter((k) => found[k]?.part !== 'stunts'), [], slot);
  }
});
