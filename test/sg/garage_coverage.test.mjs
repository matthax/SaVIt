// Port of NotHGM/save-garage tests/test_garage_coverage.py (GPL-3.0, with the additional terms in NOTICE): Garage
// coverage (1.51.0): no vehicle of the game is missed by the garage editor or Add a car. Every vehicle model of the game
// is either one Add a car adds as it is (a record to write: a garagedata donor, a garagestock build, a special vehicle
// or an edition car) or one with a documented reason it isn't: held back, a garage_unseen model (Experimental only), a
// garage_seen model with no record anywhere (Experimental only: since 1.54.0 a build of the game's configuration,
// GAME_BUILD below; the Kit Car still without one, NO_RECORD), the GTA+ Elegy (Experimental only) or a game model that
// isn't in the catalogue at all (NOT_IN_CATALOGUE below). And nothing Add a car writes carries a tracker: no tracker
// word or the marker 0x41c9fac3 in a record, no vehiclemod_*_tracker row under a car. The Esskey's build is the Thicc
// Esskey standout confirmed on a PS5. Skipped: GameList's check of the game's vehicles.json (save-garage's copy of the
// game data, not on this machine). Left out: test_garagestock_matches_its_generator (runs save-garage's
// tools/gen_garagestock_ps5.py).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from './garagesynth.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as gd from '../../lib/sg/garagedata.mjs';
import * as gs from '../../lib/sg/garagestock.mjs';

const J = garage.J;
const NOT_ROAD = new Set(['Aircraft', 'Watercraft', 'Trains', 'Trailers']);
const MARKER = 0x41c9fac3;
const hex8 = (x) => (x >>> 0).toString(16).padStart(8, '0');

// garage_seen (and edition) models no game-written save and no PS5-tested build has a record for: Add a car takes them
// only with Experimental (no_parts_record), as without a record they spawn on their brake discs (CARS WITHOUT A RECORD
// in garage). The game's vehicle data has configurations for every one of them (untested on a PS5).
const NO_RECORD = {
  wymankitcar: 'Kit Car',
};
// 1.54.0 (GAME VARIANTS): the garage_seen models that had no record now take a build of the game's own configuration
// (garagevariants.GAME_STOCK), Experimental only (experimental_only), untested on a PS5. The Kit Car (Ultimate Edition
// content) stays without one.
const GAME_BUILD = {
  asterope2: 'Asterope GZ', blazer4: 'Street Blazer', eboost: 'FAN-E', emperor: "'85 Emperor",
  journey: "'78 Journey", jugular: 'Jugular', minivan: 'Sojourn', nimbe: 'Nimbe', ragno: 'Ragno',
  rancher: "'86 Rancher", reclaimerclassic: "'70 Reclaimer", ruiner: "'82 Ruiner", willard: 'Transient',
};
// vehicles.json model hashes that are no catalogue model: [name where joaat(name) is the hash, or the family its parts
// name, why it isn't offered]. None of them is a model a player can own in story mode.
const NOT_IN_CATALOGUE = new Map([
  [0x00000000, [null, 'empty entry of the export: no model']],
  [0x0d84c659, ['bison3800_mission', 'mission variant of the Bison 3800']],
  [0x85e85c24, ['bison3800_tow', 'tow variant of the Bison 3800']],
  [0x42bd8f69, ['mobilityscooter_race', 'race variant of the Boomazoom ("Speedy Boomazoom")']],
  [0x74b7bc25, ['reclaimerclassiccargo', "cargo variant of the '70 Reclaimer"]],
  [0xee6d0531, ['reclaimerflatbed', "flatbed variant of the '70 Reclaimer"]],
  [0x9370b19f, ['mb210_delivery', 'delivery variant of the MB2-10']],
  [0xb460ae42, ['mule_delivery', 'delivery variant of the Mule']],
  [0xdd9ae4f2, ['brigade_finale', 'story finale variant of the Brigade']],
  [0x9260426b, ['enclosedtrailer', 'trailer']],
  [0x88093e1b, [null, "the GTA+ Elegy's variant model, which the game delivers itself (an edition car)"]],
  [0x5b653ef6, [null, 'Sugoi variant (its parts are sugoi_*); name unknown']],
  [0x88790415, [null, 'SUV variant with siren light patterns; name unknown']],
  [0xb0fa08f4, [null, 'van variant (parts closest to the Taco Van); name unknown']],
]);

let catCache = null;
// {model hash: read()'s catalogue row} (a Map)
function _catalogue() {
  if (catCache) return catCache;
  const b = T._make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001 }]);
  catCache = new Map(garage.read(b).catalogue.map((c) => [parseInt(c.model, 16), c]));
  return catCache;
}

// null when Add a car adds the model as it is, else the reason it doesn't (c: its read() catalogue row or undefined)
function why_not(mh, c) {
  if (garage.HELD_BACK.has(mh)) return 'held_back';
  if (c === undefined || c === null) return 'not_in_catalogue';
  if (garage.EDITIONS().has(mh) && garage.EDITION_EXPERIMENTAL.has(mh)) return !c.noRecord ? null : 'edition_experimental';
  if (c.tag === 'garage_unseen' && !c.special) return 'garage_unseen';
  if (c.noRecord) return 'no_record';
  if (c.gameBuild && !c.special) return 'game_build';   // a game-config build (GAME VARIANTS): experimental-only
  return null;                                          // a curated special keeps its own opt-in path (the Ridgway)
}

// The part words of a build as Save Garage writes it.
function _words(entry) {
  let raw;
  if (entry.kind === 'stock' || Object.hasOwn(entry, 'parts_hex')) [raw] = garage._stock_record_raw(entry);
  else raw = Buffer.from(entry.hex, 'hex');
  return [...(garage.record_words(raw) || [])];
}

// ---------------------------------------------------------------- Coverage
test('Coverage: every model is addable or has a reason', () => {
  const cat = _catalogue();
  for (const [mh, m] of garage.MODELS()) {
    const reason = why_not(mh, cat.get(mh));
    const label = `${m.name || m.label} ${hex8(mh)}`;
    if (reason === null) assert.ok(garage._donor(mh, false) || garage.EDITIONS().has(mh), label);
    else if (reason === 'held_back') {
      assert.ok(garage.HELD_BACK.get(mh), label);
      assert.ok(!cat.has(mh), label);
    } else if (reason === 'garage_unseen') assert.ok(m.reason, label);        // the catalogue's note says why
    else if (reason === 'no_record') {
      assert.equal(NO_RECORD[m.name], m.label, label);
      assert.equal(garage._donor(mh, false), null, label);
    } else if (reason === 'game_build') {
      assert.equal(GAME_BUILD[m.name], m.label, label);
      assert.equal(garage._donor(mh, false).source, 'gamedata', label);
    } else assert.fail(`${label}: ${reason}`);
  }
});

// A road vehicle (not an aircraft, boat, train or trailer) that Add a car doesn't take as it is: garage_unseen with its
// reason, one of NO_RECORD, or held back.
test('Coverage: road vehicles', () => {
  const cat = _catalogue();
  for (const [mh, m] of garage.MODELS()) {
    if (NOT_ROAD.has(m.class)) continue;
    const reason = why_not(mh, cat.get(mh));
    assert.ok([null, 'garage_unseen', 'no_record', 'game_build', 'held_back'].includes(reason), `${m.name || m.label}: ${reason}`);
  }
});

test('Coverage: no record list is exact', () => {
  const cat = _catalogue();
  const flagged = new Set([...cat].filter(([mh, c]) => why_not(mh, c) === 'no_record').map(([, c]) => c.name));
  assert.deepEqual(flagged, new Set(Object.keys(NO_RECORD)));
  const built = new Set([...cat].filter(([mh, c]) => why_not(mh, c) === 'game_build').map(([, c]) => c.name));
  assert.deepEqual(built, new Set(Object.keys(GAME_BUILD)));
});

test('Coverage: esskey has the ps5 tested build', () => {
  const e = gs.STOCK().get(J('esskey'));
  assert.equal(e.source, 'ps5standout');
  assert.deepEqual([e.spec, e.preset, e.upgrades], [J('esskey_base_spec'), 0, []]);
  assert.equal(why_not(J('esskey'), _catalogue().get(J('esskey'))), null);
  assert.equal(garage._record_mode({ model: J('esskey'), edition: false, record: 'auto' }), 'donor');
});

test('Coverage: ps5 builds only fill gaps', () => {
  for (const [mh, e] of gs.STOCK()) {
    if (e.source !== 'ps5standout') continue;
    assert.equal(garage.MODELS().get(mh).tag, 'garage_seen');
    assert.ok(!gd.DONORS().has(mh));
    assert.ok(!garage.SPECIAL_VEHICLES.includes(mh));
  }
});

test('Coverage: not in catalogue names', () => {
  for (const [h, [name, why]] of NOT_IN_CATALOGUE) {
    assert.ok(!garage.MODELS().has(h), hex8(h));
    assert.ok(why);
    if (name) assert.equal(J(name), h, name);
  }
});

// ---------------------------------------------------------------- NoTracker
// Nothing Add a car writes carries a tracker word, a tracker item or the marker.
const BAD_WORDS = new Set([...garage.OMITTED_PARTS, ...garage.TRACKER_WORDS.keys(), ...garage.TRACKER_ITEMS.keys(), MARKER]);
const bad = (words) => words.filter((w) => BAD_WORDS.has(w));

test('NoTracker: the tracker constants', () => {
  assert.ok(garage.OMITTED_PARTS.has(MARKER));
  assert.ok([...garage.TRACKER_WORDS.keys()].every((w) => garage.OMITTED_PARTS.has(w)));
});

test('NoTracker: every model record and rows', () => {
  for (const [mh, m] of garage.MODELS()) {
    if (garage.HELD_BACK.has(mh)) continue;
    const d = garage._donor(mh, false);
    if (d !== null) assert.deepEqual(bad(_words(d)), [], m.name || hex8(mh));
    const items = garage._written_child_rows(mh).map((r) => r[0]);
    assert.ok(!items.some((i) => garage.TRACKER_ITEMS.has(i)), m.name || hex8(mh));
  }
});

test('NoTracker: edition records', () => {
  for (const [mh, e] of garage.EDITIONS()) {
    const d = garage._donor(mh, true);
    if (d !== null) assert.deepEqual(bad(_words(d)), [], e.model);
  }
});

test('NoTracker: ps5 builds hold no tracker as stored', () => {
  for (const [mh, e] of gs.STOCK()) {
    if (e.source !== 'ps5standout') continue;
    const buf = Buffer.from(e.parts_hex, 'hex');
    const words = [];
    for (let k = 0; k < Math.floor(e.parts_hex.length / 8); k++) words.push(buf.readUInt32LE(4 * k));
    assert.deepEqual(bad(words), [], garage.MODELS().get(mh).name);
  }
});

test('NoTracker: police looks', () => {
  for (const mh of garage.police_models()) {
    const b = garage._police_build(mh);
    if (b !== null) assert.deepEqual(bad(_words(b)), [], garage.MODELS().get(mh).name);
  }
});

// ---------------------------------------------------------------- GameList
test('GameList: every game model is catalogued or documented',
  { skip: "needs the game's vehicle data save-garage reads (vehicles.json, not on this machine)" }, () => {});
