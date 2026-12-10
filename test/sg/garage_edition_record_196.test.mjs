// Port of NotHGM/save-garage tests/test_garage_edition_record_196.py (GPL-3.0, with the additional terms in NOTICE):
// GitHub #196 (1.55.0, an Xbox save): an edition's car added from Add a car (the Ultimate Edition's '72 Deviant, '70
// Riata, '67 Transgressor, the Vintage Vice City '55 Stanier) was refused with "This needs Experimental turned on" while
// Experimental was on: the page sent it "Without a car record" though garage's auto gives it its record. Now a car that
// has a record and is asked for without one is no_record_asked, and (EDITION ADD-ON CARS) an add-on's car goes into a
// save that shows no sign of that add-on only with Experimental on, as edition_not_owned (detail: the add-on), and read()
// marks those rows editionMissing. Left out: the Page class (save-garage's ui/app.js run under Node, and its
// ui/i18n/*.json strings): Savit's page is its own. test_copies_keep_the_opt_in needs copyedits (not ported): todo. The
// owner's first save A0 runs on realSaves() instead, on the saves that show the add-ons (A0 has the Ultimate Edition's
// Dominator Buggy and the Vintage Vice City Pack's garage), skipping when none does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from './garagesynth.mjs';
import { realSaves, hasRealSaves } from './real.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as garage from '../../lib/sg/garage.mjs';

const exists = (m) => fs.existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url));
const needsCopy = !exists('copyedits') && 'needs copyedits';

// the edition's cars the catalogue lists (garagedata MODELS tag 'edition'); the Kit Car has no record anywhere
const EDITION_ROWS = { deviant: 'Ultimate Edition', riataclassic: 'Ultimate Edition', transgressor: 'Ultimate Edition',
  stanier55: 'Vintage Vice City Pack' };
const KITCAR = garage.J('wymankitcar');

const save = () => T._make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001 }]);     // two spots free
const hexm = (name) => T.hex8(garage.J(name));
// garage._plan on a save (no write): [gives, adds].
function plan(b, choice) {
  const s = new fl.Save(b);
  const v = garage._view(s.text(money.SEC_INV));
  return garage._plan(garage._choice(choice), v, garage._context(s, v));
}
const realSkip = !hasRealSaves() && 'no real saves on this computer';
const viewOf = (b) => garage._view(new fl.Save(b).text(money.SEC_INV));

// ---------------------------------------------------------------- Engine
// The record, on a save that has the add-on (the synthetic save has no edition rows: _has_edition stands in).
const hasEdition = (t) => {                              // mock.patch.object(garage, '_has_edition', return_value=True)
  garage._patch('_has_edition', () => true);
  t.after(() => garage._patch('_has_edition'));
};

test('Engine: the cars have a record and go in with it without experimental', (t) => {
  hasEdition(t);
  const b = save();
  for (const [name, ed] of Object.entries(EDITION_ROWS)) {
    const mh = garage.J(name);
    assert.deepEqual([garage.MODELS().get(mh).tag, garage.MODELS().get(mh).edition], ['edition', ed], name);
    assert.equal(garage._record_mode({ model: mh, edition: false, record: 'auto' }), 'donor', name);
    for (const rec of ['auto', 'donor']) {
      const [, adds] = plan(b, { add: [{ model: hexm(name), record: rec }] });
      assert.equal(adds[0].mode, 'donor', name);
    }
  }
});

test('Engine: asked without its record says so', (t) => {
  hasEdition(t);
  const b = save();
  // what 1.55.0's page sent: no_parts_record ("no save has a record") was wrong for these cars
  for (const name of Object.keys(EDITION_ROWS)) {
    assert.throws(() => plan(b, { add: [{ model: hexm(name), record: 'none' }] }), T.code('no_record_asked'), name);
    const [, adds] = plan(b, { add: [{ model: hexm(name), record: 'none' }], experimental: true });
    assert.equal(adds[0].mode, 'none', name);              // as asked, with it
  }
});

test('Engine: a car with no record is still no parts record', (t) => {
  hasEdition(t);
  const b = save();
  assert.equal(garage._donor(KITCAR, false), null);
  assert.throws(() => plan(b, { add: [{ model: T.hex8(KITCAR) }] }), T.code('no_parts_record'));
});

test('Engine: the whole edit on a game written save', { skip: realSkip }, (t) => {
  // no patch: a save with the Ultimate Edition (A0 has its Dominator Buggy) is the real check. The save #196 was
  // reproduced on (Experimental on, the '72 Deviant from Add a car, Save): 1.55.0's edit, refused, and the page's edit
  // now, written with the car's record
  let ran = 0;
  for (const { slot, jsav: b } of realSaves()) {
    if (!garage._has_edition(viewOf(b), 'Ultimate Edition')) continue;
    const r = garage.read(b);
    const spot = (r.spots.find((s) => s.free && !s.experimental) || {}).id;
    if (!spot || r.vehicles.length >= r.maxVehicles || r.vehicles.some((v) => v.model === hexm('deviant'))) continue;
    ran++;
    assert.throws(() => garage.apply(b, { add: [{ model: hexm('deviant'), spot, record: 'none' }] }), T.code('no_record_asked'), slot);
    const [out] = garage.apply(b, { add: [{ model: hexm('deviant'), spot, record: 'donor' }] });
    const nw = garage.read(out).vehicles.filter((v) => v.model === hexm('deviant'));
    assert.equal(nw.length, 1, slot);
    assert.ok(nw[0].record && nw[0].key, slot);
  }
  if (!ran) t.skip('no real save has the Ultimate Edition and a free garage spot');
});

// ---------------------------------------------------------------- AddOnNotInTheSave
// edition_not_owned: an add-on's car into a save with none of that add-on's edition cars and not its garage.
test('AddOnNotInTheSave: refused without experimental added with it', () => {
  const b = save();
  for (const [name, ed] of Object.entries(EDITION_ROWS)) {
    const e = T.raises(() => plan(b, { add: [{ model: hexm(name) }] }));
    assert.ok(e instanceof fl.FeatureError, name);
    assert.deepEqual([e.message, e.detail], ['edition_not_owned', ed], name);
    const [, adds] = plan(b, { add: [{ model: hexm(name) }], experimental: true });
    assert.equal(adds[0].mode, 'donor', name);             // with its record
  }
});

test('AddOnNotInTheSave: read marks the rows', () => {
  const cat = new Map(garage.read(save()).catalogue.map((c) => [c.model, c]));
  assert.deepEqual(new Set(Object.keys(EDITION_ROWS).filter((n) => cat.get(hexm(n)).editionMissing)), new Set(Object.keys(EDITION_ROWS)));
  assert.ok(cat.get(T.hex8(KITCAR)).editionMissing);
  assert.ok(![...cat.values()].some((c) => c.editionMissing && c.tag !== 'edition'));
});

test('AddOnNotInTheSave: a save with the add on', { skip: realSkip }, (t) => {
  // A0: the Ultimate Edition's Dominator Buggy and the Vintage Vice City Pack's garage are in it
  let ran = 0;
  for (const { slot, jsav: b } of realSaves()) {
    const v = viewOf(b);
    if (![...new Set(Object.values(EDITION_ROWS))].every((ed) => garage._has_edition(v, ed))) continue;
    ran++;
    const cat = new Map(garage.read(b).catalogue.map((c) => [c.model, c]));
    assert.ok(!Object.keys(EDITION_ROWS).some((n) => cat.get(hexm(n)).editionMissing), slot);
  }
  if (!ran) t.skip('no real save shows the Ultimate Edition and the Vintage Vice City Pack');
});

test('AddOnNotInTheSave: copies keep the opt in', { todo: needsCopy }, async () => {
  const copyedits = await import('../../lib/sg/copyedits.mjs');
  assert.ok(copyedits._garage_exp_add(garage, { model: hexm('deviant') }));
  assert.ok(!copyedits._garage_exp_add(garage, { model: hexm('stanier55'), edition: true }));
});
