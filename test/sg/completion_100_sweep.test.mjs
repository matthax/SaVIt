// Port of the Everything and Members classes of NotHGM/save-garage tests/test_completion_100.py (GPL-3.0, with the
// additional terms in NOTICE); its CounterOnly class is in tasks.test.mjs. The bulk collectible sweep (collectibles2
// 'everything' and its members), from the shapes two 100% reference saves show (every entry found, the Kenton treasures
// at stateFlags 7, the four Ocio doubloon pickups at 3 + 3 + 3 + 1, the second listing of bb37d528 empty, the two unnamed
// percentage rows both 100). Synthetic saves only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as checklist from '../../lib/sg/checklist.mjs';
import * as K from '../../lib/sg/collectibles2.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as gangs from '../../lib/sg/gangs.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as synth from './synth.mjs';
import * as base from './c2synth.mjs';

const ARGS = { categories: ['everything'], card_items: 'skip', watch_items: 'skip' };
// the scan family is only swept once the story is complete and Wyman's five cars are collected: the shape of the 100%
// reference saves
const WYMAN_DONE = new Map([...K.WYMAN.values()].map((k) => [k, [1795833664, K.DONE]]));
const done_save = ({ unique = new Map(), ...kw } = {}) => base.save({ unique: base.merge(WYMAN_DONE, unique), story_pct: 100.0, ...kw });
const entries = base.entries;
const pct = (b, line) => synth.stats_of(b).value('totalprogressmade', checklist.BY_KEY[line].qual);
const code = (fn) => { try { fn(); } catch (e) { return e.code; } return 'no error'; };
const zero2 = (e) => e[0] === 0 && e[1] === 0;

let SRC, OUT, LOG;
const sweep = () => { if (!SRC) { SRC = done_save(); [OUT, LOG] = K.apply(SRC, ARGS); } return [SRC, OUT, LOG]; };

test('Everything: every collectible is found', () => {
  const [, out] = sweep();
  // 1.55.0: but the 8 hideout watches (their hideouts not looted here: HIDEOUT WATCHES) and Wyman's 15 shells
  const held = K.HIDEOUT_WATCHES.length;
  for (const c of K.read(out).categories) {
    if (c.state !== 'alias') assert.deepEqual([c.found, c.otherState], [c.entries - (c.key === 'watches' ? held : 0), 0], c.key);
  }
  const tabs = K._tables(new fl.Save(out).text(K.SEC));
  const flags = tabs.U.cols.get(K.K_FLAGS)[1].map(Number);
  assert.equal(flags.filter((f) => f === 0).length, K.HOOPS.length + held + K.WYMAN_SHELLS_ALL.length);
  assert.ok(entries(out, 'U', K.WYMAN_SHELLS_ALL).every(zero2));
});

test("Everything: Wyman's cars and the hoops are left alone", () => {
  const [, out] = sweep();
  assert.deepEqual(entries(out, 'U', [...K.WYMAN.values()]), [...WYMAN_DONE.values()]);   // never written
  assert.ok(entries(out, 'U', K.HOOPS).every(zero2));
  const [out2] = K.apply(base.save(), ARGS);
  assert.ok(entries(out2, 'U', [...K.WYMAN.values()]).every(zero2), 'Ultimate Edition content is never written');
});

test('Everything: the Kenton shape matches the reference saves', () => {
  const [, out] = sweep();
  for (const e of entries(out, 'U', K.KENTON_TREASURES)) assert.equal(e[1], K.RETURNED);
  assert.deepEqual(entries(out, 'I', K.DOUBLOONS_OCIO).map((e) => e.slice(1)), [[5, 3, 0], [5, 3, 0], [5, 3, 0], [5, 1, 0]]);
  assert.equal(synth.stats_of(out).value(...K.KENTON_SETS), 6);
  assert.equal(pct(out, 'kenton'), 100.0);
});

test('Everything: the second listing of the doubled key stays empty', () => {
  const [, out] = sweep();
  const tabs = K._tables(new fl.Save(out).text(K.SEC));
  const [first, second] = tabs.I.pos.get(K.INF303[268]).slice(0, 2);
  assert.equal(K._entry(tabs, 'I', first)[1], K.DONE);
  assert.deepEqual(K._entry(tabs, 'I', second), [0, 0, 0, 0]);
});

test('Everything: the lines without a counter read 100', () => {
  const [, out] = sweep();
  for (const line of ['waink', 'underwater', 'magazines', 'cardsets', 'kenton', 'flamingos_or_playlists_1', 'flamingos_or_playlists_2']) {
    assert.equal(pct(out, line), 100.0, line);
  }
  // DISCOVERED STYLES: 26 watches and 39 magazine styles, the hideout watches still to pick up in their hideouts
  assert.ok(Math.abs(pct(out, 'styles') - fl.pct32(26 + 39, 70)) < 5e-5);
});

test('Everything: styles reach 100 once the hideouts are looted', () => {
  const rows = [...K.HIDEOUT_WATCHES.map(([o]) => ['bool', gangs.B_SLOT_TAKEN, gangs.SLOTS[0], o, true]),
    ...K.HIDEOUT_WATCHES.map(([o]) => ['int32', gangs.B_SLOT_ITEM, gangs.SLOTS[0], o, 0x6a3946ae])];   // 'Crowex Watch'
  const [out] = K.apply(done_save({ extra_rows: rows }), ARGS);
  assert.equal(pct(out, 'styles'), 100.0);
});

test('Everything: a second run changes nothing', () => {
  const [, out] = sweep();
  const [again, log] = K.apply(out, ARGS);
  assert.equal(again, out);
  assert.deepEqual(log, []);
});

test('Everything: the turned-in column is never written', () => {
  const [src, out] = sweep();
  assert.deepEqual(K._tables(new fl.Save(out).text(K.SEC)).I.cols.get(K.K_TURNED)[1], K._tables(new fl.Save(src).text(K.SEC)).I.cols.get(K.K_TURNED)[1]);
});

test('Everything: the overall figure follows', () => {
  const [, out] = sweep();
  const st = synth.stats_of(out);
  assert.ok(Math.abs(st.value(...checklist.OVERALL) - checklist.overall(st)) < 5e-5);
  assert.ok(st.value(...checklist.OVERALL) > 0);
});

test('Members: experiments need the opt-in', () => {
  for (const c of ['scantargets', 'unidentified', 'kenton', 'extras', 'underwater', 'waink', 'playlists']) {
    assert.equal(code(() => K.apply(base.save(), { categories: [c] })), 'unproven_format', c);
  }
});

test('Members: the scan family sets both lines', () => {
  const [out] = K.apply(done_save(), { categories: ['waink'], experimental: ['waink'] });
  assert.ok(entries(out, 'U', K.SCAN146).every((e) => e[0] === base.SAVE_TIME && e[1] === K.DONE));
  assert.deepEqual([pct(out, 'waink'), pct(out, 'underwater')], [100.0, 100.0]);
  assert.equal(pct(out, 'kenton'), 0.0);
});

test('Members: a partial family leaves the lines', () => {
  const done = new Map(K.SCAN146.slice(0, 10).map((k) => [k, [1795000000, K.DONE]]));
  const [out] = K.apply(done_save({ unique: done }), { categories: ['scantargets'], experimental: ['scantargets'] });
  assert.deepEqual(entries(out, 'U', K.SCAN146.slice(0, 10))[0], [1795000000, K.DONE]);    // a found entry keeps its time
  assert.equal(pct(out, 'waink'), 100.0);                                                  // the rest were marked
});

test('Members: flamingos alone wait for the unnamed keys', () => {
  const [out, log] = K.apply(base.save(), { categories: ['flamingos'], experimental: ['flamingos'] });
  assert.deepEqual([pct(out, 'flamingos_or_playlists_1'), pct(out, 'flamingos_or_playlists_2')], [0.0, 0.0]);
  assert.ok(log.some((x) => x.what === 'flamingo_percent_not_written'));
});

test('Members: the flamingoplaylists alias sets both unnamed rows', () => {
  const [out, log] = K.apply(done_save(), { categories: ['flamingoplaylists'], experimental: ['flamingoplaylists'] });
  assert.deepEqual([pct(out, 'flamingos_or_playlists_1'), pct(out, 'flamingos_or_playlists_2')], [100.0, 100.0]);
  assert.ok(!log.some((x) => x.what === 'flamingo_percent_not_written'));
});

test('Members: Kenton keeps a returned treasure and never writes money', () => {
  const have = new Map([[K.KENTON_TREASURES[0], [1795601973, K.RETURNED]]]);
  const [out, log] = K.apply(base.save({ unique: have }), { categories: ['kenton'], experimental: ['kenton'] });
  assert.deepEqual(entries(out, 'U', K.KENTON_TREASURES.slice(0, 1)), [[1795601973, K.RETURNED]]);
  assert.equal(log.find((x) => x.what === 'kenton').marked, 29 + 4);
  assert.equal(synth.stats_of(out).value('lifetimemoneyearned', 'soldkentontreasures'), 0);
});

test('Members: an odd layout is refused', () => {
  assert.throws(() => K.apply(Buffer.from('not a save'), ARGS), money.SaveError);
  const stats_only = synth.container([[fl.STATS, synth.stats_section([['float', 'totalprogressmade', 0, 'story000', 0.0]])]]);
  assert.throws(() => K.apply(stats_only, ARGS));                // a save with no collectibles section: nothing is guessed
});
