// activities2 against the real saves on this computer (read only: every edit stays in memory): read() works on each, and
// typical edits give a save whose sections all parse, with only the sections the edit may write changed, the input
// untouched, and a second apply changing nothing. Also the game-written half of test_activities2_medal_ints.py: only the
// race challenge medal ints the game made are raised, none added.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { realSaves } from './real.mjs';
import * as synth from './synth.mjs';
import * as A from '../../lib/sg/activities2.mjs';
import * as challenges from '../../lib/sg/challenges.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';

// Map int key -> value of a save's ScriptContentPersistent (as activities2_medal_ints.test.mjs reads it)
const ints = (b) => new Map([...new fl.Save(b).text(A.SCRIPT_PERSISTENT).matchAll(/"0x([0-9a-f]{8})"\},"\$0xf4e53011":(-?\d+)/g)].map((m) => [parseInt(m[1], 16), Number(m[2])]));

const skip = !realSaves().length && 'no real saves on this computer';
const LISTS = [0x6df5d2cf, 0x7f587594, 0x038b7dfc, 0x84ca8078];        // the unlock lists (THE UNLOCK LISTS)
const MAY = new Set([fl.STATS, challenges.SEC, A.POOLS, A.SCRIPT_PERSISTENT, ...LISTS]);

// apply choice to every real save: [slot, out, log] of those it changed, after the checks every edit must pass
function each(choice) {
  const done = [];
  for (const { slot, jsav } of realSaves()) {
    const before = Buffer.from(jsav);
    const [out, log] = A.apply(jsav, choice);
    assert.ok(jsav.equals(before), `${slot}: input untouched`);
    if (out === jsav) { assert.deepEqual(log, [], slot); continue; }
    const a = synth.sections(jsav), b = synth.sections(out);
    assert.deepEqual(Object.keys(b), Object.keys(a), slot);
    for (const [h, txt] of Object.entries(b)) {
      assert.doesNotThrow(() => JSON.parse(txt), `${slot} ${Number(h).toString(16)} parses`);
      if (!MAY.has(Number(h))) assert.equal(txt, a[h], `${slot} ${Number(h).toString(16)} unchanged`);
    }
    const again = A.apply(out, choice);
    assert.equal(again[0], out, `${slot}: applying again changes nothing`);
    done.push([slot, out, log]);
  }
  return done;
}

test('read() works on every real save', { skip }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = A.read(jsav);
    assert.doesNotThrow(() => JSON.stringify(r), slot);
    assert.deepEqual(r.lines.map((x) => x.key), A.LINES.map((x) => x[0]), slot);
    assert.equal(r.extras.length, 1, slot);
    assert.equal(typeof r.vc.available, 'boolean', slot);
    for (const key of ['races', 'drones', 'shootingranges']) {
      const ln = r.lines.find((x) => x.key === key);
      assert.ok(ln.records === null || Array.isArray(ln.records), `${slot} ${key}`);
    }
  }
});

test("'full' on the verified and tested lines", { skip }, () => {
  const lines = ['videogames', 'races', 'shootingranges', 'drones'];
  const done = each({ lines, level: 'full' });
  assert.ok(done.length > 0, 'at least one real save takes the edit');
  for (const [slot, out] of done) {
    const r = A.read(out);
    for (const key of lines) {
      const ln = r.lines.find((x) => x.key === key);
      assert.ok(ln.done_line, `${slot} ${key} done`);
      assert.ok(ln.consistent, `${slot} ${key} consistent`);
    }
  }
});

test("'counter' on every line", { skip }, () => {
  for (const [slot, out] of each({ lines: 'all', level: 'counter', unverified_ok: true })) {
    const r = A.read(out);
    assert.ok(r.lines.every((x) => x.done_line), slot);
  }
});

test("'full' on every line with the extra", { skip }, () => {
  for (const [slot, out, log] of each({ lines: 'all', level: 'full', unverified_ok: true, extras: ['unlocks'] })) {
    const r = A.read(out);
    assert.ok(r.lines.every((x) => x.done_line), slot);
    assert.equal(r.extras[0].locked.length, 0, slot);
    assert.ok(log.every((x) => typeof x.what === 'string'), slot);
  }
});

test('race challenge medal ints: raised to gold, none added', { skip }, () => {
  const PICK = { lines: ['racechallenges'], level: 'full', unverified_ok: true };
  for (const [slot, out] of each(PICK)) {
    const { jsav } = realSaves().find((x) => x.slot === slot);
    let have;
    try { have = ints(jsav); } catch { continue; }                 // no ScriptContentPersistent
    const after = ints(out);
    for (const k of A.RACE_MEDAL_INT.values()) if (have.has(k)) assert.ok(after.get(k) >= A.MEDAL_INT_GOLD || after.get(k) < 0, `${slot} ${k.toString(16)}`);
    assert.deepEqual([...after.keys()].filter((k) => !have.has(k)), [], `${slot}: no int added`);
  }
});
