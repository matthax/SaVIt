// Port of NotHGM/save-garage tests/test_collectibles_155.py (GPL-3.0, with the additional terms in NOTICE), minus the
// RealSaves class (the owner's saves): 1.55.0 collectibles (collectibles2 CARD ITEMS, CARD SETS, WYMAN'S SHELLS, HIDEOUT
// WATCHES): the 480 cards' items, every card but one player per set (experimental), the 15 Wyman shell keys never swept
// and an experimental undo of a sweep (#166), and the 8 gang hideout watch keys kept out of the watches pick, with an
// experimental repair (#116, #138). Synthetic saves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as carddata from '../../lib/sg/carddata.mjs';
import * as checklist from '../../lib/sg/checklist.mjs';
import * as K from '../../lib/sg/collectibles2.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as gangs from '../../lib/sg/gangs.mjs';
import * as synth from './synth.mjs';
import * as base from './c2synth.mjs';
import { SWEEP, GIVE, entries, stat, taken_rows, swept, merge, cat } from './c2synth.mjs';

const code = (fn) => { try { fn(); } catch (e) { return e.code; } return 'no error'; };
const zero2 = (e) => e[0] === 0 && e[1] === 0;

// ---------------------------------------------------------------- CardData
test('CardData: every card has one item, team, player and label', () => {
  assert.deepEqual(carddata.CARDS.map((r) => r[0]), K.CARDS);
  assert.equal(new Set(carddata.CARDS.map((r) => r[1])).size, 480);
  const teams = new Map();
  for (const [, , team, player, label] of carddata.CARDS) {
    if (!teams.has(team)) teams.set(team, new Set());
    teams.get(team).add(player);
    assert.ok(label && !label.includes('—'));
  }
  assert.equal(teams.size, 18);
  assert.deepEqual(Object.fromEntries([...teams].filter(([, p]) => p.size !== 12).map(([t, p]) => [t, p.size])), { delights: 18 });
  assert.deepEqual(new Set(Object.keys(carddata.TEAM_NAMES)), new Set(teams.keys()));
});

test('CardData: the pairs the game wrote on a pickup', () => {
  for (const [k, i] of [[0xdacfae14, 0xaed8c9f4], [0xe33a6d7a, 0xdc2dcd96], [0x351ae1d5, 0x6eab07b0], [0x31934269, 0x78830409]]) {
    assert.equal(K.CARD_ITEM.get(k), i);
  }
  assert.equal(K.CARD_LABEL.get(0xdacfae14), 'Duke King (Silver)');
});

test('CardData: key pattern', () => {
  assert.equal(fl.joaat('collectiblecardsswingerskingsilver'), 0xdacfae14);
  assert.equal(fl.joaat('collectiblecardsedunisurgeonpink'), 0xe33a6d7a);
  assert.deepEqual([K.CARD_TEAM.get(0xdacfae14), K.CARD_PLAYER.get(0xdacfae14)], ['swingers', 'king']);
});

// ---------------------------------------------------------------- CardRules
test('CardRules: give needs a character', () => {
  for (const who of [null, 'nobody']) {
    assert.equal(code(() => K.apply(base.save(), { categories: ['cards'], card_items: 'give', ...(who ? { card_character: who } : {}) })), 'bad_request');
  }
});

test('CardRules: card_items is still required', () => {
  assert.equal(code(() => K.apply(base.save(), { categories: ['cards'] })), 'card_items_unknown');
});

test('CardRules: sets need the opt-in and give', () => {
  assert.equal(code(() => K.apply(base.save(), { ...GIVE, cards: 'sets_but_one' })), 'unproven_format');
  assert.equal(code(() => K.apply(base.save(), { categories: ['cards'], card_items: 'skip', cards: 'sets_but_one', experimental: ['cardsets'] })), 'bad_request');
});

test('CardRules: repairs need their opt-in', () => {
  for (const [r, x] of [['wyman_shells', 'wymanshells'], ['hideout_watches', 'hideoutwatches']]) {
    assert.equal(code(() => K.apply(base.save(), { categories: [], repair: [r] })), 'unproven_format', r);
    K.apply(base.save(), { categories: [], repair: [r], experimental: [x] });
  }
  assert.throws(() => K.apply(base.save(), { categories: [], repair: ['everything'] }), fl.FeatureError);
});

test('CardRules: a save without an inventory is refused, not damaged', () => {
  assert.throws(() => K.apply(base.save(), GIVE));
  assert.equal(cat(base.save(), 'cards').items, null);
});

test('CardRules: the sets plan leaves one untouched player per team', () => {
  const tabs = K._tables(new fl.Save(base.save()).text(K.SEC));
  const plan = K._sets_plan(tabs);
  assert.equal(plan.length, 18);
  for (const p of plan) {
    assert.ok(p.player);
    const team = K.CARDS.filter((k) => K.CARD_TEAM.get(k) === p.team);
    assert.deepEqual([...p.leftOut, ...p.mark].sort((a, b) => a - b), [...team].sort((a, b) => a - b));
    assert.deepEqual(new Set(p.leftOut.map((k) => K.CARD_PLAYER.get(k))), new Set([p.player]));
  }
  assert.equal(plan.reduce((n, p) => n + p.leftOut.length, 0), 13 + 5 * 3);   // 13 one-card players, 5 three-colour ones
});

test('CardRules: a player with a card found is never left out', () => {
  const found = new Map(K.CARDS.filter((k) => K.CARD_TEAM.get(k) === 'bywrestling' && K.CARD_PLAYER.get(k) !== 'shovel')
    .map((k) => [k, [1796000000, K.DONE, 1, 0]]));
  let tabs = K._tables(new fl.Save(base.save({ infinite: found })).text(K.SEC));
  assert.equal(K._sets_plan(tabs).find((p) => p.team === 'bywrestling').player, 'shovel');
  const every = new Map(K.CARDS.filter((k) => K.CARD_TEAM.get(k) === 'bywrestling').map((k) => [k, [1796000000, K.DONE, 1, 0]]));
  tabs = K._tables(new fl.Save(base.save({ infinite: every })).text(K.SEC));
  assert.equal(K._sets_plan(tabs).find((p) => p.team === 'bywrestling').player, null);
});

// ---------------------------------------------------------------- Shells
test('Shells: fifteen keys with the known cars', () => {
  assert.equal(new Set(K.WYMAN_SHELLS_ALL).size, 15);
  for (const ks of Object.values(K.WYMAN_SHELLS)) assert.ok(ks.every((k) => K.WYMAN_SHELLS_ALL.includes(k)));
  assert.deepEqual(K.WYMAN_SHELLS.mamba, [0xd2637ee8, 0x50c8c888]);
  assert.ok(!K.WYMAN_SHELLS_ALL.some((k) => K.SCAN146.includes(k)));
});

test('Shells: never in unidentified or everything', () => {
  const src = base.save({ unique: new Map([...K.WYMAN.values()].map((k) => [k, [1795833664, K.DONE]])), story_pct: 100.0 });   // gate open
  const tabs = K._tables(new fl.Save(src).text(K.SEC));
  assert.ok(!K._unnamed_unique(tabs).some((k) => K.WYMAN_SHELLS_ALL.includes(k)));
  const known = K._known_sets()[0];
  assert.equal(cat(src, 'unidentified').entries, K.N_ENTRIES.U - [...tabs.U.pos.keys()].filter((k) => known.has(k)).length);
  let [out] = K.apply(src, { categories: ['everything'], card_items: 'skip', watch_items: 'skip' });
  assert.ok(entries(out, 'U', K.WYMAN_SHELLS_ALL).every(zero2));
  [out] = K.apply(src, { categories: ['unidentified'], experimental: ['unidentified'] });
  assert.ok(entries(out, 'U', K.WYMAN_SHELLS_ALL).every(zero2));
  assert.equal(code(() => K.apply(src, { categories: ['unidentified'], unidentified: [fl.hexid(K.WYMAN_SHELLS_ALL[0])], experimental: ['unidentified'] })),
    'unknown_collectible');
});

test('Shells: the undo resets only the swept shells', () => {
  const own = new Map([[K.WYMAN_SHELLS.transgressor[0], [1795732743, K.DONE]]]);        // scanned in play
  const src = base.save({ unique: merge(swept(K.WYMAN_SHELLS_ALL.slice(0, 10)), own) });
  const r = K.read(src);
  assert.equal(r.other.wymanShells.swept, 10 - Number(K.WYMAN_SHELLS_ALL.slice(0, 10).includes(K.WYMAN_SHELLS.transgressor[0])));
  const [out, log] = K.apply(src, { categories: [], repair: ['wyman_shells'], experimental: ['wymanshells'] });
  const after = entries(out, 'U', K.WYMAN_SHELLS_ALL);
  K.WYMAN_SHELLS_ALL.forEach((k, n) => assert.deepEqual(after[n], own.get(k) || [0, 0], fl.hexid(k)));
  const undo = log.find((x) => x.what === 'wyman_shells_reset');
  assert.deepEqual(undo.kept, [...own.keys()].map(fl.hexid));
  // nothing else moves: the flamingos sharing the stamp stay, and no counter changes
  assert.ok(entries(out, 'U', [...K.FLAMINGOS.values()].slice(0, 40)).every((e) => e[0] === SWEEP && e[1] === K.DONE));
  assert.equal(stat(out, 'numcollected', 'collectibles'), stat(src, 'numcollected', 'collectibles'));
  const [again, log2] = K.apply(out, { categories: [], repair: ['wyman_shells'], experimental: ['wymanshells'] });
  assert.equal(again, out);
  assert.deepEqual(log2, []);
});

test('Shells: a shell stamp shared by few entries is kept', () => {
  const src = base.save({ unique: new Map([[K.WYMAN_SHELLS_ALL[0], [1795700000, K.DONE]], [K.WYMAN_SHELLS_ALL[1], [1795700000, K.DONE]]]) });
  const [out] = K.apply(src, { categories: [], repair: ['wyman_shells'], experimental: ['wymanshells'] });
  assert.equal(out, src);
});

// ---------------------------------------------------------------- HideoutWatches
const OWNERS = K.HIDEOUT_WATCHES.map(([o]) => o);
const KEYS = K.HIDEOUT_WATCHES.map(([, w]) => K.WATCHES[w]);

test('HideoutWatches: the eight pairs', () => {
  assert.equal(K.HIDEOUT_WATCHES.length, 8);
  for (const [o, w] of K.HIDEOUT_WATCHES) {
    assert.ok(gangs.MAP_NAMES.has(o));
    assert.ok(w in K.WATCHES);
  }
  assert.equal(Object.fromEntries(K.HIDEOUT_WATCHES).compoundlapolillanegrasafehouse, 'blancgiroux012');   // Watson Bay
});

test('HideoutWatches: the watches pick leaves an unlooted hideout out', () => {
  const src = base.save({ extra_rows: taken_rows(OWNERS.slice(0, 3)) });
  assert.equal(cat(src, 'watches').hideoutHeld, 5);
  const [out, log] = K.apply(src, { categories: ['watches'], watch_items: 'skip' });
  const got = entries(out, 'U', KEYS);
  KEYS.forEach((k, n) => assert.equal(got[n][1], n < 3 ? K.DONE : 0));
  const left = log.find((x) => x.what === 'hideout_watches_left_out');
  assert.deepEqual([...left.watches].sort(), K.HIDEOUT_WATCHES.slice(3).map(([, w]) => w).sort());
  assert.equal(log.find((x) => x.what === 'watches').marked, 34 - 5);
  assert.equal(stat(out, 'numcollected', 'collectibles'), 29);
  // named one by one: left out too
  const [out2] = K.apply(src, { categories: ['watches'], watch_items: 'skip', watches: [K.HIDEOUT_WATCHES[5][1]] });
  assert.equal(out2, src);
});

test('HideoutWatches: the repair resets a bulk-stamped key of an unlooted hideout', () => {
  const keys = new Map(Object.values(K.WATCHES).map((k) => [k, [SWEEP, K.DONE]]));      // all 34 by one edit
  const rows = [...taken_rows(OWNERS.slice(0, 2)), ['int32', 'numcollected', 'collectibles', base.ST, 50]];
  let src = base.save({ unique: merge(swept([]), keys), extra_rows: rows });
  const st = synth.stats_of(src);
  st.set('totalprogressmade', 'styles', fl.pct32(34, 70), 'styles');
  const [txt] = st.apply();
  const s = new fl.Save(src);
  s.set_text(fl.STATS, txt);
  src = s.build();
  const stuck = K.read(src).repairs.hideoutWatches.stuck;
  assert.deepEqual(stuck.map((x) => x.owner), OWNERS.slice(2));
  const [out, log] = K.apply(src, { categories: [], repair: ['hideout_watches'], experimental: ['hideoutwatches'] });
  const got = entries(out, 'U', KEYS);
  KEYS.forEach((k, n) => assert.deepEqual(got[n], n < 2 ? [SWEEP, K.DONE] : [0, 0]));
  const others = Object.values(K.WATCHES).filter((v) => !KEYS.includes(v));
  assert.ok(entries(out, 'U', others).every((e) => e[0] === SWEEP && e[1] === K.DONE));
  assert.equal(stat(out, 'numcollected', 'collectibles') - stat(src, 'numcollected', 'collectibles'), -6);
  const line = checklist.read(out).lines.find((x) => x.key === 'styles');
  assert.ok(Math.abs(stat(out, 'totalprogressmade', 'styles') - fl.pct32(34 - 6, 70)) < 5e-5);
  assert.equal(log.find((x) => x.what === 'hideout_watches_reset').hideouts.length, 6);
  assert.ok(line);
  assert.deepEqual(K.read(out).repairs.hideoutWatches.stuck, []);
});

test('HideoutWatches: a watch picked up in play is kept', () => {
  const own = new Map([[KEYS[0], [1795527291, K.DONE]]]);                              // its own time
  const src = base.save({ unique: merge(swept([]), own) });
  const [out] = K.apply(src, { categories: [], repair: ['hideout_watches'], experimental: ['hideoutwatches'] });
  assert.equal(out, src);
});
