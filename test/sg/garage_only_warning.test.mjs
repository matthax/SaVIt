// Port of NotHGM/save-garage tests/test_garage_only_warning.py (GPL-3.0, with the additional terms in NOTICE): 1.51.0
// check of the 1.48.0 promise: removing the Vintage Vice City '55 Stanier or the Ultimate Edition Dominator Buggy also
// drops its one-car edition garage, so the page asks first. The engine flags both (garageOnly). Left out:
// test_page_asks_on_both_remove_paths and test_translated (save-garage's own ui/app.js, ui/garage3d.js and
// ui/i18n/*.json; Savit's page is its own). test_a_real_save_reads_them_as_garage_only reads save-garage's private
// SARC0005 (a given save with both edition cars parked) and is skipped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as garage from '../../lib/sg/garage.mjs';

test('engine flags both', () => {
  assert.deepEqual(garage.EDITION_GARAGE_ONLY, new Set([fl.joaat('dominatorbuggy'), fl.joaat('stanier55')]));
});

test('a real save reads them as garage only', { skip: "needs save-garage's private SARC0005 (both edition cars parked; not on this machine)" }, () => {});
