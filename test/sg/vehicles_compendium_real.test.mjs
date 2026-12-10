// vehicles_compendium against the real saves on this computer (read only: every edit stays in memory): read() works
// on each, and 'min' gives a save whose sections all parse, with only the compendium, the stats and the challenges
// (mirrored trackers) changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { realSaves } from './real.mjs';
import * as synth from './synth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as V from '../../lib/sg/vehicles_compendium.mjs';

const skip = !realSaves().length && 'no real saves on this computer';
const needsA2 = !fs.existsSync(new URL('../../lib/sg/activities2.mjs', import.meta.url)) && 'needs activities2';

test('read() works on every real save', { skip }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = V.read(jsav);
    assert.doesNotThrow(() => JSON.stringify(r), slot);
    assert.equal(r.pages.length, V.PAGES.length, slot);
    assert.equal(r.checklist.of, 200, slot);
  }
});

test("'min' changes only the compendium, the stats and the challenges", { skip, todo: needsA2 }, () => {
  let applied = 0;
  for (const { slot, jsav } of realSaves()) {
    const before = Buffer.from(jsav);
    const [out, log] = V.apply(jsav, { count: 'min' });
    assert.ok(jsav.equals(before), `${slot}: input untouched`);
    if (out === jsav) continue;
    applied++;
    const a = synth.sections(jsav), b = synth.sections(out);
    assert.deepEqual(Object.keys(b), Object.keys(a), slot);
    const may = new Set([V.SEC, fl.STATS, 0x3000010d]);
    for (const [h, txt] of Object.entries(b)) {
      assert.doesNotThrow(() => JSON.parse(txt), `${slot} ${h}`);
      if (!may.has(Number(h))) assert.equal(txt, a[h], `${slot} ${Number(h).toString(16)} unchanged`);
    }
    const r = V.read(out);
    assert.equal(r.checklist.value, Math.max(200, V.read(jsav).checklist.value), slot);
    assert.ok(log.some((x) => x.what === 'compendium_vehicles'), slot);
    assert.equal(V.apply(out, { count: 'min' })[0], out, `${slot}: applying again changes nothing`);
  }
  assert.ok(applied > 0, 'at least one real save takes the edit');
});
