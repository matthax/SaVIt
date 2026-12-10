// 1.51.0: the Jason police badges and duty belt asked for on Discord. Port of save-garage tests/test_police_badges.py:
// the hashes given are model names, not item ids; the belt's model is the item 03b49e0f (named, PS5-tested, in Jason's
// bundled Police outfit); the badges have no item id. The game-file part (the owner's copy of the game data) is not
// ported: that data is not on this machine.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import { data } from '../../lib/sg/data.mjs';
import { load } from './wardrobesynth.mjs';

const { mods: { garmentnames, garments }, todo } = await load('garmentnames', 'garments');
const BADGES = { ca4d6caf: 'badgehighwaypatrolsheriff_mr1_000_shirt_ws00_full',
  fdc89d8e: 'badgepoliceofficer_mr1_003_shirt_ws00_full',
  '6b884fd5': 'badgepoliceofficer_mr1_001_shirt_ws02_full' };
const BELT_MODEL = ['4f4f8767', 'beltattachmentpolice_mr1_000_regular_ws00_full'];
const BELT = '03b49e0f';

test('the hashes are model names', () => {
  for (const [h, name] of [...Object.entries(BADGES), BELT_MODEL]) assert.equal(fl.hexid(fl.joaat(name)), h);
  assert.equal(fl.hexid(fl.joaat('garment_beltattachmentpolice_mr1_000_002_001')), BELT);
});

test("the belt is already Jason's", { todo }, () => {
  assert.equal(garmentnames.parts(BELT)[0], 'Police duty belt');   // garmentnames.LABELS[BELT][0]
  assert.equal(garments.EVIDENCE_()[BELT].grade, 'ps5');
  const police = data('outfitdata').OUTFITS.filter((o) => o.id === 'j-fd375f91');
  assert.equal(police.length, 1);
  assert.equal(police[0].who, 'jason');
  assert.ok(police[0].kits.map(([k]) => k).includes(BELT));
});

test('no model hash is offered as an item', { todo }, () => {
  for (const h of [...Object.keys(BADGES), BELT_MODEL[0]]) assert.equal(garmentnames.parts(h), null, h);   // not in LABELS
});

test('the game data (badges have no item id)', { skip: 'the game data is not on this machine' }, () => {});
