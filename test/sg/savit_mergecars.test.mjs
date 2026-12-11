// SaVIt's Merge Cars (lib/mergecars.mjs over garage.mmSwaps, Save Garage's My Mods by expcodes): the parts catalogue
// the page lists, and merges on a car added in memory to a free spot (a synthetic garage save, and each real save on
// this computer with a free spot). Save Garage's own checks of mmSwaps are in garage_mergecars_156.test.mjs; its
// real-save ones need its private A6a. These stand in for them. Nothing is written to disk.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as H from './c_garagehelp.mjs';
import * as T from './garagesynth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as g154 from '../../lib/sg/mm_gmods154.mjs';
import * as MC from '../../lib/mergecars.mjs';

const NEVER = new Set([...garage.TRACKER_WORDS.keys(), ...garage.TRACKER_ITEMS.keys(), ...garage.OMITTED_PARTS].map((w) => fl.hexid(w)));
const BUFFALO = () => fl.hexid(H.model_of('buffalo6'));

test('Catalogue: every other model, no tracker, none of the car’s own options', () => {
  const m = BUFFALO(), cat = MC.catalogue(m), own = g154.slots(parseInt(m, 16));
  assert.equal(cat.experimental, true);
  assert.ok(cat.donors.length > 200);
  assert.ok(!cat.donors.some((d) => d.model === m));
  assert.deepEqual(cat.donors.map((d) => d.label), [...cat.donors.map((d) => d.label)].sort((a, b) => a.localeCompare(b)));
  for (const d of cat.donors.slice(0, 40)) {
    const dc = MC.catalogue(m, d.model);
    assert.equal(dc.parts.length, d.parts, d.label);
    assert.equal(dc.parts.filter((p) => p.fit === 'slot').length, d.inSlots, d.label);
    for (const p of dc.parts) {
      assert.match(p.part, /^[0-9a-f]{8}$/);
      assert.ok(!NEVER.has(p.part), `${d.label} ${p.part}`);
      assert.ok(!own.get(p.slot)?.options.includes(parseInt(p.part, 16)), `${d.label} ${p.part}`);
      assert.equal(p.fit, own.has(p.slot) ? 'slot' : 'extra');
    }
  }
});

test('Catalogue: bad requests', () => {
  const m = BUFFALO();
  for (const [a, b] of [['zz', null], ['', null], [m, m], [m, 'ffffffff'], ['ffffffff', null]]) {
    assert.throws(() => MC.catalogue(a, b), T.code('bad_request'), `${a} ${b}`);
  }
});

// the page's request for parts p (from catalogue) on car c: each takes the place of what the car has in its slot
function request(m, c, parts, drop = []) {
  const on = MC.describe(m, c.mods.words);
  const put = parts.map((p) => p.part);
  const out = new Set(drop);
  for (const p of parts) for (const x of on) if (x.slot === p.slot && x.part !== p.part) out.add(x.part);
  return { mmSwaps: [{ key: c.key, put, drop: [...out].filter((w) => !put.includes(w)) }] };
}

test('OnAnAddedCar: merge, read back, reapply, take off, refusals', () => {
  let n = 0;
  for (const { slot, b, spot } of H.freeSpotSaves()) {
    const m = BUFFALO();
    const [base] = garage.apply(b, { add: [{ model: m, spot }], experimental: true });
    const c = garage.read(base).vehicles.find((x) => x.spotId === spot);
    assert.ok(c.modEdit, slot);
    const on0 = MC.describe(m, c.mods.words);
    assert.ok(!on0.some((x) => x.from), `${slot}: a plain car has no part of another car`);
    const donor = MC.catalogue(m).donors.find((d) => d.inSlots && d.parts > d.inSlots);
    const dc = MC.catalogue(m, donor.model);
    // a part for a slot the car has and holds a part in, and one for a slot it doesn't have
    const held = new Set(on0.filter((x) => x.slot).map((x) => x.slot));
    // (not a shared shop part such as a rim: any model may hold those, so they aren't another car's)
    const own1 = (p) => !g154.LOOSE_SLOT().has(parseInt(p.part, 16));
    const inSlot = dc.parts.find((p) => p.fit === 'slot' && held.has(p.slot) && own1(p)) || dc.parts.find((p) => p.fit === 'slot' && own1(p));
    const extra = dc.parts.find((p) => p.fit === 'extra' && own1(p));
    const req = request(m, c, [inSlot, extra]);
    const replaced = req.mmSwaps[0].drop;
    const [out, log] = garage.apply(base, req);
    assert.equal(log.length, 1, slot);
    assert.equal(log[0].experimental, true);
    const c1 = garage.read(out).vehicles.find((x) => x.key === c.key);
    assert.ok(c1.mods.words.includes(inSlot.part) && c1.mods.words.includes(extra.part), slot);
    for (const w of replaced) assert.ok(!c1.mods.words.includes(w), `${slot}: ${w} taken off`);
    const on1 = MC.describe(m, c1.mods.words);
    assert.deepEqual(on1.filter((x) => x.from).map((x) => [x.part, x.from]).sort(), [[inSlot.part, donor.model], [extra.part, donor.model]].sort(), slot);
    // the car's record changes (and the inventory, where a part taken off had the shop's row); again changes nothing
    const ch = H.changed_sections(base, out);
    assert.ok(ch.has(garage.SEC_VEH), slot);
    assert.ok([...ch].every((s) => s === garage.SEC_VEH || s === garage.SEC_INV), `${slot}: ${[...ch].map((s) => s.toString(16))}`);
    const [again, log2] = garage.apply(out, request(m, c1, [inSlot, extra]));
    assert.equal(log2.length, 0, slot);
    assert.equal(Buffer.compare(again, out), 0, slot);
    // take the extra part off again
    const [off] = garage.apply(out, { mmSwaps: [{ key: c.key, put: [], drop: [extra.part] }] });
    assert.ok(!garage.read(off).vehicles.find((x) => x.key === c.key).mods.words.includes(extra.part), slot);
    // refusals: a tracker, a car that isn't there
    assert.throws(() => garage.apply(out, { mmSwaps: [{ key: c.key, put: ['3a402c7e'] }] }), T.code('mod_tracker'), slot);
    assert.throws(() => garage.apply(out, { mmSwaps: [{ key: '00000001', put: [inSlot.part] }] }), T.code('stale_item'), slot);
    n += 1;
  }
  assert.ok(n >= 1, 'at least the synthetic save');
});
