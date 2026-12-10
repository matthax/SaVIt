// Port of NotHGM/save-garage tests/test_garage_toros_201.py (GPL-3.0, with the additional terms in NOTICE): GitHub #201
// (hj-0909): adding the Charred Toros. The game's Charred Toros is the nameless San4San campaign preset
// toros_cmp_san4san_drug_house_preset1 (0x842a9a8f); its gold body and scorched rear are a mission-only modkit the game
// does not put on a car you own, so the add can only give the model's plain Toros. Pins what the add DOES write (the
// game's real Charred Toros configuration: model, base spec, item, V_PRESET and part list) and that the card carries the
// note pointing to the Lustrous Toros (0x5016bd80). Synthetic saves only. Nothing left out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as H from './e_garagehelp.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as standout from '../../lib/sg/standout.mjs';
import * as sd from '../../lib/sg/standoutdata.mjs';
import { tkey, u32 } from '../../lib/sg/py.mjs';

const TOROS = 0xba5334ac;
const CHARRED = 0x842a9a8f;               // toros_cmp_san4san_drug_house_preset1 (Save Garage's "Charred Toros")
const LUSTROUS = 0x5016bd80;              // toros_unique_leaflinks_golden_preset1 (the game's named gold Toros)
const TOROS_ITEM = 0x383e3797;
const TOROS_SPEC = 0x1acae664;            // joaat("toros_base_spec")

test("charred toros writes the game's real configuration", () => {
  const { base, spot } = H.standoutBase();
  const recipe = sd.RECIPES().get(tkey(TOROS, CHARRED));
  assert.equal(recipe.item, TOROS_ITEM);
  assert.equal(recipe.spec, TOROS_SPEC);
  assert.equal(recipe.saved_preset, CHARRED);
  assert.ok(recipe.parts.length);

  const pick = { model: fl.hexid(TOROS), standout: fl.hexid(CHARRED), spot };
  const [out, log] = garage.apply(base, { experimental: true, add: [pick] });
  const save = new fl.Save(out);
  const cars = garage._view(save.text(garage.SEC_INV)).vehicles;
  assert.equal(cars.length, 1);
  const [car] = cars;
  // the row names the Toros's own item and carries the Charred Toros preset in V_PRESET (not 0, not a stray value)
  assert.equal(car.item, TOROS_ITEM);
  assert.equal(u32(car.cols[garage.V_PRESET]), CHARRED);
  assert.equal(car.cols[garage.V_BITS], garage.PARKED_BITS);
  // the record is the game's real Charred Toros configuration: its base spec, model and the recipe's parts in order
  const recs = fl.payload(save.text(garage.SEC_VEH), garage.SEC_VEH)[garage.K_RECORDS];
  assert.equal(recs.length, 1);
  const [record] = recs;
  assert.equal(record[garage.K_REC_ID], u32(car.cols[garage.V_KEY]));
  const raw = garage._record_raw(record);
  assert.deepEqual([raw.readUInt32LE(16), raw.readUInt32LE(20)], [TOROS_SPEC, TOROS]);
  assert.deepEqual(garage.record_words(raw), recipe.parts);
  assert.ok(log.find((e) => e.step === 'vehicle').experimental);
  // idempotent
  const [again, againLog] = garage.apply(out, { experimental: true, add: [pick] });
  assert.equal(again, out);
  assert.deepEqual(againLog, []);
});

test('card carries the note and the gold toros is offered', () => {
  const { garage: r } = H.standoutBase();
  const charred = r.standouts.find((x) => x.model === fl.hexid(TOROS) && x.preset === fl.hexid(CHARRED));
  // a plain standout (not a look/game/called/mission) so the UI renders its note on the card
  assert.ok(!(charred.look || charred.game || charred.called || charred.mission));
  assert.notEqual(charred.note, null);
  assert.notEqual(charred.note, undefined);
  assert.ok(charred.note.includes('Lustrous Toros'));
  assert.ok(!charred.note.includes('—'));
  assert.equal(charred.note, standout.note(TOROS, CHARRED));
  // the game's gold Toros is a real, separate entry the note points to
  const gold = r.standouts.find((x) => x.model === fl.hexid(TOROS) && x.preset === fl.hexid(LUSTROUS)) ?? null;
  assert.notEqual(gold, null);
  assert.equal(gold.name, 'Lustrous Toros');
});
