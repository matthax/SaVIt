// robberies against the real saves on this computer (read only: every edit stays in memory): read() works on each, and
// the default apply gives a save whose sections all parse, with only Discovery and the stats changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { realSaves } from './real.mjs';
import * as synth from './synth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as R from '../../lib/sg/robberies.mjs';

const skip = !realSaves().length && 'no real saves on this computer';

test('read() works on every real save', { skip }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = R.read(jsav);
    assert.doesNotThrow(() => JSON.stringify(r), slot);
    assert.equal(r.lines.length, R.LINE_ORDER.length, slot);
    assert.equal(r.locations.length, R.LOCATIONS.length, slot);
  }
});

test('the default apply changes only Discovery and the stats', { skip }, () => {
  let applied = 0;
  for (const { slot, jsav } of realSaves()) {
    const before = Buffer.from(jsav);
    let out;
    try { [out] = R.apply(jsav, {}); } catch (e) {
      assert.ok(e instanceof fl.FeatureError, `${slot}: ${e.stack}`);
      continue;                                             // a save without the rows the edit moves
    }
    assert.ok(jsav.equals(before), `${slot}: input untouched`);
    applied++;
    const a = synth.sections(jsav), b = synth.sections(out);
    assert.deepEqual(Object.keys(b), Object.keys(a), slot);
    for (const [h, txt] of Object.entries(b)) {
      assert.doesNotThrow(() => JSON.parse(txt), `${slot} ${h}`);
      if (Number(h) !== R.SEC_DISC && Number(h) !== fl.STATS) assert.equal(txt, a[h], `${slot} ${Number(h).toString(16)} unchanged`);
    }
    const r = R.read(out);
    assert.equal(r.itemsAgree === false && R.read(jsav).itemsAgree !== false, false, `${slot}: the edit keeps the lines in step`);
    const [again, log] = R.apply(out, {});
    assert.equal(again, out, `${slot}: applying again changes nothing (${JSON.stringify(log.slice(0, 2))})`);
  }
  assert.ok(applied > 0, 'at least one real save takes the edit');
});
