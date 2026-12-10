// Port of NotHGM/save-garage tests/test_cards_back_156.py (GPL-3.0, with the additional terms in NOTICE), minus the
// RealSaves class (the owner's saves): 1.56.0 (collectibles2 CARDS BACK, GitHub #121): on a save where a bulk edit marked
// the cards found, one player per chosen set goes back to never found, (0, 0, 0, 0), and its card item comes out of the
// pocket, so the player's own pickup completes the set again. Synthetic saves (base tables + a two-character inventory
// shaped as the game writes it, nothing from a real save).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as checklist from '../../lib/sg/checklist.mjs';
import * as K from '../../lib/sg/collectibles2.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import * as items from '../../lib/sg/items.mjs';
import * as M from '../../lib/sg/money.mjs';
import { dumps } from '../../lib/sg/py.mjs';
import * as synth from './synth.mjs';
import * as base from './c2synth.mjs';
import { pocket_inventory } from './gunsave.mjs';

const SWEEP = 1795833171;                              // one timestamp on many entries: a bulk edit's
const BULK = [SWEEP, K.DONE, 1, 0];
const OWN = 1795700000;                                // a pickup's own time
const BACK = { categories: [], repair: ['cards_back'], experimental: ['cardsback'] };
const J = M.joaat;
const code = (fn) => { try { fn(); } catch (e) { return e.code; } return 'no error'; };
const same = (r, b) => { assert.equal(r[0], b); assert.deepEqual(r[1], []); };

const back = (sets) => ({ ...BACK, card_sets: sets });
const player_keys = (team, player) => K.CARDS.filter((k) => K.CARD_TEAM.get(k) === team && K.CARD_PLAYER.get(k) === player);
const teamKeys = (...teams) => K.CARDS.filter((k) => teams.includes(K.CARD_TEAM.get(k)));

// Tables with every card at infinite.get(key, BULK); lucia/jason: card keys whose item that character holds in a pocket
// row (qty: Map key -> quantity for other quantities); the counters a sweep leaves
function card_save(infinite = new Map(), { lucia = [], jason = [], cards = 480, coll = 500, sets = 0, allsets = null, pct = 100.0, qty = new Map() } = {}) {
  const inf = new Map(K.CARDS.map((k) => [k, BULK]));
  for (const [k, v] of infinite) inf.set(k, v);
  const spawn = dumps({ [K.SCRIPT_BLOCK]: { $0xec2a7ce9: { $0x45a134ec: { $0xdee94c27: { $0xebeb1c7f: base.SAVE_TIME } } } } });
  let rows = [['collectiblesetscompleted', 0], ['sportcardsetscompleted', sets], ['allsets', allsets === null ? sets : allsets],
    ['collectiblecards', cards], ['collectibles', coll]].map(([q, v]) => ['int32', 'numcollected', q, base.ST, v]);
  rows = rows.concat(['soldsportscards', 'soldkentontreasures'].map((q) => ['int32', 'lifetimemoneyearned', q, base.ST, 0]));
  rows = rows.concat(checklist.LINES.map((ln) => ['float', 'totalprogressmade', ln.qual, base.ST, ln.key === 'cardsets' ? pct : 0.0]));
  rows.push(['float', 'totalprogressmade', 0, base.ST, 0.0]);
  const pocket = (keys) => keys.map((k) => [K.CARD_ITEM.get(k), qty.get(k) ?? 1]);
  const invs = [pocket_inventory('lucia', pocket(lucia)), pocket_inventory('jason', pocket(jason))];
  const inv_txt = synth.code_section(M.SEC_INV, { [guns.K_INVS]: invs, $0x3521b964: 1 });
  return synth.container([[K.SEC, synth.code_section(K.SEC, base.tables(null, inf))], [K.SPAWN, spawn],
    [fl.STATS, synth.stats_section(rows)], [M.SEC_INV, inv_txt]]);
}

function entries(b, keys) {
  const tabs = K._tables(new fl.Save(b).text(K.SEC));
  return new Map(keys.map((k) => [k, K._entry(tabs, 'I', tabs.I.pos.get(k)[0])]));
}
const cards = (b) => K.read(b).categories.find((c) => c.key === 'cards');
const stat = (b, q, base_ = 'numcollected') => synth.stats_of(b).value(base_, q);
const held = (b) => items.held_items(b, K.CARD_ITEM.values());
const minus = (a, z) => new Set([...a].filter((x) => !z.has(x)));
const changed = (a, z) => new Set(Object.keys(a).filter((h) => a[h] !== z[h]).map(Number));

// ---------------------------------------------------------------- Evidence
test('Evidence: the set counter is cracked', () => {
  assert.equal(J('sportcardsetscompleted'), 0x3207163f);
  assert.deepEqual(K.CARD_SETS_DONE, ['numcollected', 'sportcardsetscompleted']);
  assert.equal(fl.h(K.CARD_SETS_TURNED_IN[1]), 0x3207163f);
});

test('Evidence: the card kinds', () => {
  const stamps = new Map([[SWEEP, 400], [OWN, 1]]);
  assert.equal(K._card_kind([0, 0, 0, 0], stamps), 'zero');
  assert.equal(K._card_kind(BULK, stamps), 'bulk');
  assert.equal(K._card_kind([1796121736, K.DONE, 2, 0], stamps), 'again');     // the #121 duplicate pickup
  for (const e of [[OWN, K.DONE, 1, 0], [OWN, K.RETURNED, 1, 1], [OWN, K.RETURNED, 2, 1], [SWEEP, K.DONE, 1, 1]]) {
    assert.equal(K._card_kind(e, stamps), 'own', String(e));
  }
});

// ---------------------------------------------------------------- Plan
test('Plan: a swept save has every set ready', () => {
  const sb = cards(card_save()).setsBack;
  assert.equal(sb.ready.length, 18);
  assert.equal(sb.teams.reduce((n, t) => n + t.keys.length, 0), 13 + 5 * 3);   // 13 one-card players, 5 three-colour
  for (const t of sb.teams) {
    assert.deepEqual(new Set(t.keys.map((k) => K.CARD_PLAYER.get(parseInt(k, 16)))), new Set([t.player]));
    assert.deepEqual(t.cards, t.keys.map((k) => K.CARD_LABEL.get(parseInt(k, 16))));
  }
  assert.deepEqual(K.read(card_save()).repairs.cardsBack.ready, K.CARD_TEAMS);
});

test('Plan: a player with a card of their own is never put back', () => {
  const own = new Map(player_keys('bywrestling', 'lukex').map((k, n) => [k, [OWN + n, K.DONE, 1, 0]]));
  const t = cards(card_save(own)).setsBack.teams.find((x) => x.team === 'bywrestling');
  assert.equal(t.status, 'ready');
  assert.notEqual(t.player, 'lukex');
});

test('Plan: a set completed in play is counted and never reopened', () => {
  const own = new Map(K.CARDS.map((k, n) => [k, n]).filter(([k]) => K.CARD_TEAM.get(k) === 'hooker').map(([k, n]) => [k, [OWN + n, K.DONE, 1, 1]]));
  own.set(K.CARDS.find((k) => K.CARD_TEAM.get(k) === 'hooker'), BULK);         // a colour the sweep added
  const src = card_save(own, { sets: 1 });
  const sb = cards(src).setsBack;
  assert.ok(sb.counted.includes('hooker'));
  assert.ok(!sb.ready.includes('hooker'));
  assert.equal(code(() => K.apply(src, back(['hooker']))), 'card_set_not_offered');
  const [out, log] = K.apply(src, back('all'));
  assert.equal(log.find((x) => x.what === 'card_sets_back').sets.length, 17);
  assert.equal(stat(out, 'sportcardsetscompleted'), 1);                         // never lowered
  assert.deepEqual(entries(out, [...own.keys()]), entries(src, [...own.keys()]));
});

test('Plan: a set with a player never found is open', () => {
  const zero = new Map(player_keys('swingers', 'king').map((k) => [k, [0, 0, 0, 0]]));
  const t = cards(card_save(zero)).setsBack.teams.find((x) => x.team === 'swingers');
  assert.deepEqual([t.status, t.player], ['open', 'king']);
  const src = card_save(zero, { pct: 0.0 });                                    // the 100% figure as the checklist works it out
  same(K.apply(src, back(['swingers'])), src);
});

test('Plan: a card in a row of another shape is left', () => {
  const keys = teamKeys('bywrestling');                                         // one colour per player
  const src = card_save(new Map(), { jason: keys, qty: new Map(keys.map((k) => [k, 2])) });
  assert.equal(cards(src).setsBack.teams.find((x) => x.team === 'bywrestling').status, 'stuck');
  assert.equal(code(() => K.apply(src, back(['bywrestling']))), 'card_set_not_offered');
  const src2 = card_save(new Map(), { jason: keys.slice(0, 11), qty: new Map(keys.slice(0, 11).map((k) => [k, 2])) });   // the twelfth is free
  const t2 = cards(src2).setsBack.teams.find((x) => x.team === 'bywrestling');
  assert.deepEqual([t2.status, t2.keys], ['ready', [fl.hexid(keys[11])]]);
});

// ---------------------------------------------------------------- Rules
test('Rules: needs the opt-in', () => {
  assert.equal(code(() => K.apply(card_save(), { categories: [], repair: ['cards_back'], card_sets: ['panic'] })), 'unproven_format');
});

test('Rules: needs the sets', () => {
  for (const sets of [null, [], 'panic', 7]) {
    assert.equal(code(() => K.apply(card_save(), { ...BACK, ...(sets === null ? {} : { card_sets: sets }) })), 'bad_request', String(sets));
  }
  assert.equal(code(() => K.apply(card_save(), back(['panic', 'nosuchteam']))), 'unknown_card_set');
});

test('Rules: not with marking cards found', () => {
  assert.equal(code(() => K.apply(card_save(), { ...back(['panic']), categories: ['cards'], card_items: 'skip' })), 'bad_request');
});

// ---------------------------------------------------------------- RoundTrip
const again = player_keys('amhero', 'flamer')[0];
const rtSrc = () => card_save(new Map([[again, [1796121736, K.DONE, 2, 0]]]),       // picked up again after the sweep
  { lucia: teamKeys('panic'), jason: teamKeys('amhero', 'swingers'), cards: 481, coll: 600 });

test('RoundTrip: put back, and again', () => {
  const src = rtSrc();
  const sb = Object.fromEntries(cards(src).setsBack.teams.map((t) => [t.team, t]));
  const want = ['panic', 'amhero', 'swingers'];
  const reset = want.flatMap((t) => sb[t].keys.map((k) => parseInt(k, 16)));
  assert.equal(sb.amhero.player, 'flamer');                                     // three colours, fewest first
  const [out, log] = K.apply(src, back(want));
  const done = log.find((x) => x.what === 'card_sets_back');
  assert.ok(done.experimental);
  assert.deepEqual(done.sets.map((x) => x.team), want);
  assert.deepEqual(done.sets[1].pockets, { jason: 3 });
  assert.deepEqual(done.itemsTakenOut, { lucia: 1, jason: 4 });
  // the entries: exactly the reset ones go to (0, 0, 0, 0)
  const before = entries(src, K.CARDS), after = entries(out, K.CARDS);
  for (const k of K.CARDS) assert.deepEqual(after.get(k), reset.includes(k) ? [0, 0, 0, 0] : before.get(k), fl.hexid(k));
  // the items: exactly theirs come out of the pockets
  assert.deepEqual(minus(held(src), held(out)), new Set(reset.map((k) => K.CARD_ITEM.get(k))));
  // the counters a pickup raises go down by the foundCounts that went (Flamer's again entry counts 2)
  const gone = reset.reduce((n, k) => n + before.get(k)[2], 0);
  assert.equal(gone, reset.length + 1);
  assert.equal(stat(src, 'collectiblecards') - stat(out, 'collectiblecards'), gone);
  assert.equal(stat(src, 'collectibles') - stat(out, 'collectibles'), gone);
  for (const q of ['sportcardsetscompleted', 'allsets', 'collectiblesetscompleted']) assert.equal(stat(out, q), stat(src, q), q);
  assert.equal(stat(out, 'soldsportscards', 'totalprogressmade'), 100.0);       // left as it is
  // only the three sections the repair owns change, and the inventories stay readable by the game's rules
  assert.deepEqual(changed(synth.sections(src), synth.sections(out)), new Set([K.SEC, fl.STATS, M.SEC_INV]));
  const [, invs] = guns._inventories(new fl.Save(out).text(M.SEC_INV));
  for (const [who, , n] of guns.CHARACTERS) guns._view(invs[n], who);
  // the sets read open now, the others still ready; the same edit again changes nothing
  const sb2 = cards(out).setsBack;
  assert.deepEqual([...sb2.open].sort(), [...want].sort());
  assert.equal(sb2.ready.length, 15);
  same(K.apply(out, back(want)), out);
  // giving the missing cards afterwards leaves the reopened ones on the map
  const [given] = K.apply(out, { categories: [], repair: ['card_items'], card_character: 'lucia' });
  const h = held(given);
  assert.ok(!reset.some((k) => h.has(K.CARD_ITEM.get(k))));
});

test('RoundTrip: all', () => {
  const [out, log] = K.apply(rtSrc(), back('all'));
  assert.equal(log.find((x) => x.what === 'card_sets_back').sets.length, 18);
  assert.deepEqual(cards(out).setsBack.ready, []);
  same(K.apply(out, back('all')), out);
});

test('RoundTrip: the counters never go below the cards found in play', () => {
  const own = new Map([...player_keys('delights', 'fvicki'), ...player_keys('eduni', 'surgeon')].map((k, n) => [k, [OWN + n, K.DONE, 1, 0]]));
  const src = card_save(own, { cards: 4, coll: 16 });                           // a tool that raised neither
  const [out, log] = K.apply(src, back('all'));
  assert.equal(log.find((x) => x.what === 'card_sets_back').counterLowered, 0);
  assert.deepEqual([stat(out, 'collectiblecards'), stat(out, 'collectibles')], [4, 16]);
});

test('RoundTrip: drop_pocket_rows takes only those rows', () => {
  const src = rtSrc();
  const ids = teamKeys('swingers').map((k) => K.CARD_ITEM.get(k)).slice(0, 2);
  const [out, gone] = items.drop_pocket_rows(src, ids);
  assert.deepEqual(gone, { jason: ids });
  assert.deepEqual(minus(held(src), held(out)), new Set(ids));
  assert.deepEqual(changed(synth.sections(src), synth.sections(out)), new Set([M.SEC_INV]));
  const [, i0] = guns._inventories(new fl.Save(src).text(M.SEC_INV));
  const [, i1] = guns._inventories(new fl.Save(out).text(M.SEC_INV));
  assert.deepEqual(i0[0], i1[0]);                                               // Lucia's untouched
  const again2 = items.drop_pocket_rows(out, ids);
  assert.equal(again2[0], out);
  assert.deepEqual(again2[1], {});
  assert.equal(code(() => items.drop_pocket_rows(card_save(new Map(), { lucia: [K.CARDS[0]], qty: new Map([[K.CARDS[0], 3]]) }), [K.CARD_ITEM.get(K.CARDS[0])])),
    'items_layout');
});
