// Port of NotHGM/save-garage tests/test_garage_story_given.py (GPL-3.0, with the additional terms in NOTICE): Vanessa's
// garage (Del Rio Boulevard Garage, 03a8c82a) and the 1010 quest's Southside Storage (6a1e2fa5) are given by a quest,
// not sold (garagedata PROPERTIES, 1.49.0). Giving one wrote a $0 Real Estate purchase the game never writes for a
// garage the story gives; a save without it now gets it the way the story leaves it: the property's rows, its state and
// propertiesowned + 1, no ledger entry. Left out: nothing. The owner's 24 Nov 2026 backup (SARC0005) runs on
// realSaves() instead, on the saves that don't own the garage given (and, for the sold garage's purchase, whose checking
// ledger has an entry of Lucia's, as SARC0005's has); GameWritten is skipped: it reads one given save (ricothebold's
// Chapter 3 save, which owns both).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { realSaves, hasRealSaves } from './real.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import { hex8 } from './garagesynth.mjs';

const DEL_RIO = 0x03a8c82a, SOUTHSIDE = 0x6a1e2fa5, PERSISTENCE = 0x846ae545;

function ledger_entries(b) {
  const book = garage._ledger(new fl.Save(b).text(garage.SEC_LEDGER));
  return garage.K_LEDGER_LISTS.flatMap((L) => book[L] || []).filter((e) => e !== null && typeof e === 'object' && !Array.isArray(e));
}
const prop = (r, pid) => r.properties.find((p) => p.id === hex8(pid));
const realSkip = !hasRealSaves() && 'no real saves on this computer';

// ---------------------------------------------------------------- Data
test('Data: given by the story not sold', () => {
  for (const pid of [DEL_RIO, SOUTHSIDE]) {
    const p = garage.PROPERTIES().get(pid);
    assert.deepEqual([p.kind, p.sold, p.storyGiven, p.counted, p.layout], ['garage', false, true, true, 'game']);
  }
  assert.ok(garage.PROPERTIES().get(PERSISTENCE).sold);
});

// ---------------------------------------------------------------- Give
test('Give: given the way the story gives it', { skip: realSkip }, (t) => {
  let ran = 0;
  for (const { slot, jsav: b } of realSaves()) {
    const r0 = garage.read(b);
    if (prop(r0, DEL_RIO).owned) continue;               // SARC0005: not owned
    ran++;
    assert.ok(!prop(r0, DEL_RIO).owned, slot);
    const [out, log] = garage.apply(b, { properties: { give: [hex8(DEL_RIO)] } });
    const r = garage.read(out);
    const p = prop(r, DEL_RIO);
    assert.deepEqual([p.owned, p.layoutOk, p.storyGiven, p.sold], [true, true, true, false], slot);
    assert.deepEqual(ledger_entries(out), ledger_entries(b), slot);          // no Real Estate purchase
    assert.equal(r.propertiesOwned.value, r0.propertiesOwned.value + 1, slot);
    const entry = log.find((x) => x.step === 'property');
    assert.equal(entry.ledger, null, slot);
    const [again] = garage.apply(out, { properties: { give: [hex8(DEL_RIO)] } });
    assert.equal(again, out, slot);
  }
  if (!ran) t.skip('every real save owns the Del Rio Boulevard Garage');
});

test('Give: a sold garage still gets its purchase', { skip: realSkip }, (t) => {
  let ran = 0;
  for (const { slot, jsav: b } of realSaves()) {
    if (prop(garage.read(b), PERSISTENCE).owned) continue;
    // SARC0005's checking ledger has Lucia's entries; with none yet the purchase is skipped (as garage.py does)
    const checking = garage._ledger(new fl.Save(b).text(garage.SEC_LEDGER))[money.LEDGER_CHECKING] || [];
    if (!checking.some((e) => [garage.LUCIA, garage.LUCIA + 1].includes(Number(e[money.K_OWNER])))) continue;
    ran++;
    const [out] = garage.apply(b, { properties: { give: [hex8(PERSISTENCE)] } });
    assert.notDeepEqual(ledger_entries(out), ledger_entries(b), slot);       // the $0 Real Estate purchase
  }
  if (!ran) t.skip('no real save without the Persistence garage has a ledger entry of Lucia\'s');
});

// ---------------------------------------------------------------- GameWritten
test('GameWritten: owned in the game written save', { skip: "needs save-garage's private LATE_SAVE (not on this machine): ricothebold's Chapter 3 save, which owns both" }, () => {});
