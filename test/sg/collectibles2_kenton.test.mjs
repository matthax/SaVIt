// Port of NotHGM/save-garage tests/test_collectibles2_kenton.py (GPL-3.0, with the additional terms in NOTICE):
// collectibles2 reads Kenton's counter (numcollected.collectiblesetscompleted) and his 30 treasures (stateFlags 7 once
// returned), the KENTON line has its counter in the checklist, and turnedInCounts (the fifth column) is read and never
// written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as checklist from '../../lib/sg/checklist.mjs';
import * as K from '../../lib/sg/collectibles2.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import { save, cat, RETURNED, OCIO, SAVE_TIME } from './c2synth.mjs';

const code = (fn) => { try { fn(); } catch (e) { return e.code; } return 'no error'; };

test('Kenton: counter name', () => {
  assert.equal(fl.joaat('collectiblesetscompleted'), 0xdc34099e);
  assert.equal(fl.joaat('turnedInCounts'), 0x9607f9af);
  assert.equal(new Set(K.KENTON_TREASURES).size, 30);
});

test('Kenton: completed sets read', () => {
  const b = save({ sets: 6, kenton_pct: 100.0, unique: RETURNED, infinite: OCIO });
  const k = cat(b, 'kenton');
  assert.deepEqual([k.counter, k.counterMatches], [6, true]);
  assert.deepEqual(k.treasures, { entries: 30, found: 30, returned: 30 });
  assert.equal(k.doubloonPickupsOcio.doubloons, 10);
  assert.deepEqual([k.found, k.entries, k.state], [34, 34, 'experimental']);
  const ln = checklist.read(b).lines.find((x) => x.key === 'kenton');
  assert.deepEqual([ln.source, ln.value, ln.shown, ln.counterMatchesPercent], ['counter', 6, 5, true]);
});

test('Kenton: a percentage without sets does not match', () => {
  const b = save({ sets: 0, kenton_pct: 100.0 });
  assert.equal(cat(b, 'kenton').counterMatches, false);
  assert.equal(checklist.read(b).lines.find((x) => x.key === 'kenton').counterMatchesPercent, false);
});

test('Kenton: needs the experimental opt-in', () => {
  assert.equal(code(() => K.apply(save(), { categories: ['kenton'] })), 'unproven_format');
});

test('Kenton: the treasures are identified', () => {
  assert.ok(K.KENTON_TREASURES.every((k) => K._known_sets()[0].has(k)));
});

const turned = new Map(K.CARDS.slice(0, 39).map((k, n) => [k, [1795500000 + n, 5, 1, 1]]));

test('TurnedIn: read', () => {
  const b = save({ infinite: turned });
  const c = cat(b, 'cards');
  assert.deepEqual([c.found, c.turnedIn, c.turnedInSum], [39, 39, 39]);
  assert.equal(K.read(b).tables.turnedIn, 39);
});

test('TurnedIn: apply keeps turned-in entries and never writes the column', () => {
  const b = save({ infinite: turned });
  const [out, log] = K.apply(b, { categories: ['cards'], card_items: 'skip' });
  const tabs = K._tables(new fl.Save(out).text(K.SEC));
  for (const k of K.CARDS.slice(0, 39)) assert.deepEqual(K._entry(tabs, 'I', tabs.I.pos.get(k)[0]), turned.get(k));
  for (const k of K.CARDS.slice(39)) assert.deepEqual(K._entry(tabs, 'I', tabs.I.pos.get(k)[0]), [SAVE_TIME, 5, 1, 0]);
  const before = K._tables(new fl.Save(b).text(K.SEC));
  assert.deepEqual(before.I.cols.get(K.K_TURNED)[1], tabs.I.cols.get(K.K_TURNED)[1]);
  assert.equal(log.find((x) => x.what === 'cards').marked, 480 - 39);
});
