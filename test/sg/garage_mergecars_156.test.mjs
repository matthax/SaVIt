// Port of NotHGM/save-garage tests/test_garage_mergecars_156.py (GPL-3.0, with the additional terms in NOTICE): Merge
// Cars / My Mods (garage PART SWAP; EXPERIMENTAL, largely not tested on a PS5), a feature by expcodes
// (github.com/expcodes/save-garage) ported into Save Garage with permission under the GPL-3.0. Checked here: the
// part-swap spec (_swap_spec: hex words only, put/drop deduped, a word in both kept only as put, a tracker/marker/omitted
// word refused as mod_tracker, a non-hex word as mod_unknown_part, a bad shape as bad_request); the request parse
// (_choice reads mmSwaps, rejects a duplicate key, needs no Experimental); the frozen 1.54 slot data (mm_gmods154:
// SLOTS/MODS/slots()/words()/LOOSE_SLOT, and that no slot option is a tracker word). Left out: ThePage (save-garage's
// ui/app.js, viewer3d.js and garage3d.js): Savit's page is its own. OnARealSave is skipped: it works on one given car (the
// Comet S2, record f01edcde) of save-garage's private game-written save A6a.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from './garagesynth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as g154 from '../../lib/sg/mm_gmods154.mjs';

const COMET = 0xf01edcde;                       // its record id in A6a
const MARKER = '41c9fac3';                      // the My Mods / editor marker word, never written
const ADV_TRACKER = 'bcd8a25f';                 // the advanced tracker word, never written
const first = (s) => s.keys().next().value;     // next(iter(s)) of a Map or Set

// ---------------------------------------------------------------- Spec
test('Spec: hex only and dedup', () => {
  // put deduped; a word in both put and drop is kept as a put only (never dropped after it is put)
  const spec = garage._swap_spec({ put: ['7d32466e', '7d32466e'], drop: ['0a5f577b', '7d32466e'] });
  assert.deepEqual(spec.put, [parseInt('7d32466e', 16)]);
  assert.deepEqual(spec.drop, [parseInt('0a5f577b', 16)]);
  assert.deepEqual(spec.rows, []);
});

test('Spec: tracker marker omitted refused', () => {
  for (const w of [MARKER, ADV_TRACKER]) {
    assert.throws(() => garage._swap_spec({ put: [w] }), T.code('mod_tracker'), w);
  }
  // one word from each guarded set is refused the same way
  for (const s of [garage.TRACKER_WORDS, garage.TRACKER_ITEMS, garage.OMITTED_PARTS]) {
    if (!s.size) continue;
    const w = fl.hexid(first(s));
    assert.throws(() => garage._swap_spec({ put: [w] }), T.code('mod_tracker'), w);
  }
});

test('Spec: bad requests', () => {
  assert.throws(() => garage._swap_spec({ put: ['zzzzzzzz'] }), T.code('mod_unknown_part'));
  for (const bad of [['x'], { put: [], drop: [], extra: 1 }, { put: [], drop: [] }]) {
    assert.throws(() => garage._swap_spec(bad), T.code('bad_request'), JSON.stringify(bad));
  }
});

test('Spec: choice parse', () => {
  // mmSwaps is parsed into the request without needing Experimental (the page gates writing, not the engine)
  const req = garage._choice({ mmSwaps: [{ key: fl.hexid(COMET), put: ['7d32466e'], drop: ['0a5f577b'] }] });
  assert.equal(req.mmSwaps.length, 1);
  assert.equal(req.mmSwaps[0].key, COMET);
  assert.deepEqual(req.mmSwaps[0].mmswap.put, [parseInt('7d32466e', 16)]);
  assert.throws(() => garage._choice({ mmSwaps: [{ key: fl.hexid(COMET), put: ['7d32466e'] },
    { key: fl.hexid(COMET), put: ['0a5f577b'] }] }), T.code('bad_request'));
});

// ---------------------------------------------------------------- FrozenSlotData
// mm_gmods154: the 1.54 slot tables the swap uses, and that they never offer a tracker word.
test('FrozenSlotData: shape', () => {
  assert.ok(g154.MODS().size > 200);
  assert.ok(new Map(g154.SLOTS()).has('bumper_f'));
  assert.ok(new Map(g154.SLOTS()).has('livery'));
  assert.deepEqual(g154.words('7d32466e9514316c'), [parseInt('7d32466e', 16), parseInt('9514316c', 16)]);
  assert.ok(g154.LOOSE_SLOT() instanceof Map);
  assert.equal(g154.slots(0x12345678).size, 0);
  const some = first(g154.MODS());
  const sl = g154.slots(some);
  assert.ok([...sl.values()].every((d) => {
    const ks = Object.keys(d);
    return ks.length === 3 && ['options', 'stock', 'nullable'].every((k) => ks.includes(k));
  }));
});

test('FrozenSlotData: no tracker in options', () => {
  const guarded = new Set([...garage.TRACKER_WORDS.keys(), ...garage.TRACKER_ITEMS.keys(), ...garage.OMITTED_PARTS,
    parseInt(MARKER, 16), parseInt(ADV_TRACKER, 16)]);
  for (const [mh, slots] of g154.MODS()) {
    for (const [suffix, [opts]] of Object.entries(slots)) {
      assert.ok(!g154.words(opts).some((w) => guarded.has(w)), `0x${mh.toString(16)} ${suffix}`);
    }
  }
});

// ---------------------------------------------------------------- OnARealSave
const noA6a = "needs save-garage's private A6a (not on this machine): the parked Comet S2, record f01edcde";
test('OnARealSave: round trip and crc', { skip: noA6a }, () => {});
test('OnARealSave: reapply is a no op', { skip: noA6a }, () => {});
test('OnARealSave: tracker word refused', { skip: noA6a }, () => {});
test('OnARealSave: no experimental needed', { skip: noA6a }, () => {});
test('OnARealSave: a car not parked is left alone', { skip: noA6a }, () => {});
