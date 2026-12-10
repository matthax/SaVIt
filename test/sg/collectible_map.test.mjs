// Port of NotHGM/save-garage tests/test_collectible_map.py (GPL-3.0, with the additional terms in NOTICE): discovery /
// hoops / collectibles2 (pull request #96, Flailes): the hoop and Ahol map categories are completed the way the game
// ends a category once all their items are done, are never touched by the Discovery part, and a county category whose
// name no save has shown (Kelly, Leonard, Lummox) is only completed once the game has made its record.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../../lib/sg/discovery.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as hoops from '../../lib/sg/hoops.mjs';
import * as synth from './synth.mjs';

const VICEDALE = 0x7cb6fc16, MARIANA = 0x3b81b871, KELLY = 0x007b0d05, AHOL = 0x570bff9c;
const code = (fn) => { try { fn(); } catch (e) { return e.code; } return 'no error'; };
const hex8U = (x) => '0x' + fl.hexid(x).toUpperCase();

function record(hh, bits, found = 1) {
  const words = Array.from({ length: Math.ceil(bits / 32) }, (_, i) => hex8U(i === 0 ? (2 ** found - 1) : 0));
  return { [D.K_NAME]: { $data: '0x' + fl.hexid(hh) }, [D.K_HASH]: 0,
    [D.K_BITS]: { $bits: bits, $content: 'int_array', $data: words } };
}
// A Discovery section with these records ([[hash, bits]]) and Discovered names
function save(records = [], names = []) {
  const disc = synth.code_section(D.SEC, { [D.K_DISCOVERED]: names.map((h) => ({ $data: '0x' + fl.hexid(h) })),
    [D.K_RECORDS]: records.map(([h, n]) => record(h, n)) });
  return synth.container([[D.SEC, disc]]);
}
const state = (b, hh) => D.collectible_state(b, hh);

test('CollectibleMap: names hash to ids', () => {
  for (const hh of [VICEDALE, MARIANA, KELLY, AHOL, 0xd6327067, 0x08957af2]) {
    assert.equal(fl.joaat(D.CATEGORIES.get(hh)[0]), hh);
    assert.equal(D.CATEGORIES.get(hh)[3], 'collectible');
  }
  assert.equal(Object.values(hoops.MAP_CATEGORY).reduce((n, h) => n + D.CATEGORIES.get(h)[1], 0), 100);
});

test('CollectibleMap: the Discovery part never touches them', () => {
  const b = save([[VICEDALE, 49]]);
  assert.equal(code(() => D.apply(b, { categories: [fl.hexid(VICEDALE)] })), 'blocked_collectible');
  const [out] = D.apply(b, { categories: 'all' });
  assert.deepEqual(state(out, VICEDALE), [1, 49]);
});

test('CollectibleMap: move and add', () => {
  const [out, log] = D.complete_collectible(save([[VICEDALE, 49]]), [VICEDALE, MARIANA]);
  assert.deepEqual([state(out, VICEDALE), state(out, MARIANA)], ['complete', 'complete']);
  assert.deepEqual(log.map((x) => x.what).sort(), ['discovery_add', 'discovery_move']);
  const again = D.complete_collectible(out, [VICEDALE, MARIANA]);
  assert.equal(again[0], out);
  assert.deepEqual(again[1], []);
});

test("CollectibleMap: an unconfirmed name needs the game's record", () => {
  assert.equal(code(() => D.complete_collectible(save(), [KELLY])), 'not_offered');
  assert.equal(D.writable_collectible('not_started', KELLY), false);
  assert.equal(D.writable_collectible('not_started', VICEDALE), true);
  const [out] = D.complete_collectible(save([[KELLY, 14]]), [KELLY]);   // the game made it: the name is proven
  assert.equal(state(out, KELLY), 'complete');
});

test('CollectibleMap: hoops only complete whole counties', () => {
  const everything = new Set(Array.from({ length: hoops.N_HOOPS }, (_, i) => i));
  const mp = Object.fromEntries(Object.keys(hoops.MAP_CATEGORY).map((q) => [q, 'not_started']));
  const todo = hoops._map_to_complete(mp, everything);
  assert.deepEqual(new Set(todo), new Set([VICEDALE, MARIANA]));        // Kelly, Leonard, Lummox: no record
  mp[Object.entries(hoops.MAP_CATEGORY).find(([, h]) => h === KELLY)[0]] = [1, 14];
  assert.ok(hoops._map_to_complete(mp, everything).includes(KELLY));
  const one_short = new Set([...everything].filter((n) => n !== hoops._BY_COUNTY.basketballhoopsmarianacounty[0]));
  assert.ok(!hoops._map_to_complete(mp, one_short).includes(MARIANA));
});
