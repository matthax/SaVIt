// lib/sg/discovery.mjs: port of save-garage tests/test_collectible_map.py, the move / bits / add modes on a synthetic
// Discovery section, and read-only / in-memory checks on the real saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../../lib/sg/discovery.mjs';
import * as hoops from '../../lib/sg/hoops.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as synth from './synth.mjs';
import { realSaves } from './real.mjs';

const VICEDALE = 0x7cb6fc16, MARIANA = 0x3b81b871, KELLY = 0x007b0d05, AHOL = 0x570bff9c;
const DELI = 0x359a0e32, BAR = 0x80409109, STUNTS = 0x07b59c95, UNNAMED = 0x2cddda1c;

function record(hh, bits, found = 1) {
  const words = Array.from({ length: Math.floor((bits + 31) / 32) }, (_, i) => '0x' + (i === 0 ? (2 ** found - 1) : 0).toString(16).toUpperCase().padStart(8, '0'));
  return { [D.K_NAME]: { $data: '0x' + fl.hexid(hh) }, [D.K_HASH]: 0, [D.K_BITS]: { $bits: bits, $content: 'int_array', $data: words } };
}
// a Discovery section with these records ([[hash, bits, found]]) and Discovered names
function save(records = [], names = []) {
  const disc = synth.code_section(D.SEC, { [D.K_DISCOVERED]: names.map((h) => ({ $data: '0x' + fl.hexid(h) })),
    [D.K_RECORDS]: records.map(([h, n, f]) => record(h, n, f ?? 1)) });
  return synth.container([[D.SEC, disc]]);
}
const state = (b, hh) => D.collectible_state(b, hh);

// ---- test_collectible_map.py
test('CollectibleMap: names hash to ids', () => {
  for (const hh of [VICEDALE, MARIANA, KELLY, AHOL, 0xd6327067, 0x08957af2]) {
    assert.equal(fl.joaat(D.CATEGORIES.get(hh)[0]), hh);
    assert.equal(D.CATEGORIES.get(hh)[3], 'collectible');
  }
  assert.equal(Object.values(hoops.MAP_CATEGORY).reduce((n, h) => n + D.CATEGORIES.get(h)[1], 0), 100);
});

test('CollectibleMap: the Discovery part never touches them', () => {
  const b = save([[VICEDALE, 49]]);
  assert.throws(() => D.apply(b, { categories: [fl.hexid(VICEDALE)] }), (e) => e.code === 'blocked_collectible');
  const [out] = D.apply(b, { categories: 'all' });
  assert.deepEqual(state(out, VICEDALE), [1, 49]);
});

test('CollectibleMap: move and add', () => {
  const [out, log] = D.complete_collectible(save([[VICEDALE, 49]]), [VICEDALE, MARIANA]);
  assert.deepEqual([state(out, VICEDALE), state(out, MARIANA)], ['complete', 'complete']);
  assert.deepEqual(log.map((x) => x.what).sort(), ['discovery_add', 'discovery_move']);
  const [again, log2] = D.complete_collectible(out, [VICEDALE, MARIANA]);
  assert.equal(again, out);
  assert.deepEqual(log2, []);
});

test('CollectibleMap: an unconfirmed name needs the game\'s record', () => {
  assert.throws(() => D.complete_collectible(save(), [KELLY]), (e) => e.code === 'not_offered');
  assert.equal(D.writable_collectible('not_started', KELLY), false);
  assert.equal(D.writable_collectible('not_started', VICEDALE), true);
  const [out] = D.complete_collectible(save([[KELLY, 14]]), [KELLY]);      // the game made it: the name is proven
  assert.equal(state(out, KELLY), 'complete');
  assert.throws(() => D.complete_collectible(save(), [DELI]), (e) => e.code === 'bad_request');
});

test('CollectibleMap: hoops only complete whole counties', () => {
  const everything = new Set(Array.from({ length: hoops.N_HOOPS }, (_, i) => i));
  const mp = Object.fromEntries(Object.keys(hoops.MAP_CATEGORY).map((q) => [q, 'not_started']));
  assert.deepEqual(new Set(hoops._map_to_complete(mp, everything)), new Set([VICEDALE, MARIANA]));     // Kelly, Leonard, Lummox: no record
  mp[Object.entries(hoops.MAP_CATEGORY).find(([, h]) => h === KELLY)[0]] = [1, 14];
  assert.ok(hoops._map_to_complete(mp, everything).includes(KELLY));
  const oneShort = new Set([...everything].filter((n) => n !== hoops._BY_COUNTY.basketballhoopsmarianacounty[0]));
  assert.ok(!hoops._map_to_complete(mp, oneShort).includes(MARIANA));
});

// ---- the modes
test('read: records, complete and not started categories', () => {
  const r = D.read(save([[DELI, 79, 5], [UNNAMED, 287, 3], [STUNTS, 130, 7]], [BAR, 0x12345678]));
  const by = Object.fromEntries(r.categories.map((c) => [c.id, c]));
  assert.deepEqual([by[fl.hexid(DELI)].state, by[fl.hexid(DELI)].found, by[fl.hexid(DELI)].padOk, by[fl.hexid(DELI)].editable], ['partial', 5, true, true]);
  assert.deepEqual([by[fl.hexid(BAR)].state, by[fl.hexid(BAR)].found], ['complete', 37]);
  assert.equal(by[fl.hexid(STUNTS)].blocked, D.BLOCKED.stunt);
  assert.equal(by[fl.hexid(UNNAMED)].label, 'Category 2cddda1c (287 locations)');
  assert.equal(r.categories[0].id, fl.hexid(UNNAMED));                  // records first, by size
  assert.equal(r.otherDiscovered, 1);
  assert.equal(r.counts.partial, 3);
  assert.ok(!r.possible.includes(fl.hexid(BAR)) && r.possible.includes(fl.hexid(DELI)));
  assert.doesNotThrow(() => JSON.stringify(r));
});

test('apply move: records removed, names appended, not-started places added', () => {
  const b = save([[DELI, 79, 5], [UNNAMED, 287, 3], [STUNTS, 130, 7]], [BAR]);
  const [out, log] = D.apply(b, {});
  const [names, recs] = D._state(new fl.Save(out).text(D.SEC));
  assert.ok(names.includes(DELI) && !recs.has(DELI));
  assert.ok(recs.has(UNNAMED) && recs.has(STUNTS));                    // unknown and stunt categories stay
  const places = [...D.CATEGORIES].filter(([, m]) => m[3] === 'place').map(([h]) => h);
  assert.ok(places.every((h) => names.includes(h)));
  assert.equal(names.filter((h) => h === BAR).length, 1);
  assert.equal(log.filter((x) => x.what === 'discovery_move').length, 1);
  assert.equal(log.filter((x) => x.what === 'discovery_add').length, places.length - 2);
  const [again, log2] = D.apply(out, {});
  assert.equal(again, out);
  assert.deepEqual(log2, []);
});

test('apply bits: the record stays, full words with the last one masked', () => {
  const [out, log] = D.apply(save([[DELI, 79, 5]]), { categories: ['deli'], mode: 'bits' });
  const [names, recs] = D._state(new fl.Save(out).text(D.SEC));
  assert.ok(!names.includes(DELI));
  assert.deepEqual(recs.get(DELI).words, [0xffffffff, 0xffffffff, 0x7fff]);
  assert.equal(recs.get(DELI).found, 79);
  assert.deepEqual(D.full_words(79), ['0xFFFFFFFF', '0xFFFFFFFF', '0x00007FFF']);
  assert.deepEqual(log.map((x) => [x.what, x.from, x.to]), [['discovery_bits', 5, 79]]);
  assert.ok(new fl.Save(out).text(D.SEC).includes('"0x00007FFF"'));
});

test('apply: unknown categories need allow_unknown; stunts and gangs are blocked; names and ids resolve', () => {
  const b = save([[UNNAMED, 287, 3]]);
  assert.throws(() => D.apply(b, { categories: [fl.hexid(UNNAMED)] }), (e) => e.code === 'unknown_category');
  const [out] = D.apply(b, { categories: [UNNAMED], allow_unknown: true });
  assert.equal(state(out, UNNAMED), 'complete');
  assert.throws(() => D.apply(b, { categories: [STUNTS] }), (e) => e.code === 'blocked_stunt');
  assert.throws(() => D.apply(b, { categories: ['kingfishers'] }), (e) => e.code === 'blocked_gang');
  assert.throws(() => D.apply(b, { mode: 'all' }), (e) => e.code === 'bad_request');
  assert.equal(D._resolve('deli'), DELI);
  assert.equal(D._resolve('0x359A0E32'), DELI);
  assert.equal(D._resolve('359a0e32'), DELI);
  assert.equal(D._resolve('somewhere'), fl.joaat('somewhere'));
  const [n] = D.apply(save(), { categories: ['deli'], include_not_started: false });
  assert.deepEqual(D._state(new fl.Save(n).text(D.SEC))[0], []);
});

// ---- real saves, in memory
const skip = !realSaves().length && 'no real saves on this computer';
test('real saves: read, and apply move changes only the Discovery section', { skip }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = D.read(jsav);
    assert.ok(r.categories.length >= D.CATEGORIES.size, slot);
    assert.ok(r.categories.filter((c) => c.state === 'partial').every((c) => c.padOk), slot);
    assert.doesNotThrow(() => JSON.stringify(r), slot);
    const [out, log] = D.apply(jsav, { categories: 'all' });
    const a = synth.sections(jsav), o = synth.sections(out);
    for (const k of Object.keys(a)) {
      JSON.parse(o[k]);
      if (Number(k) !== D.SEC) assert.equal(o[k], a[k], `${slot} ${k}`);
    }
    assert.ok(log.length, slot);
    assert.ok(D.read(out).categories.filter((c) => c.kind === 'place').every((c) => c.state === 'complete'), slot);
    assert.equal(D.apply(out, { categories: 'all' })[0], out, slot);
    for (const [hh] of D.CATEGORIES) if (D.CATEGORIES.get(hh)[3] === 'collectible') assert.notEqual(state(jsav, hh), null, slot);
  }
});
