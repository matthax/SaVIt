// Port of NotHGM/save-garage tests/test_garage_saved_draft.py (GPL-3.0, with the additional terms in NOTICE): saved
// garage edits stay in the same save's draft when the editor reopens. Left out, all three: each runs pieces of
// save-garage's own page (ui/app.js: seedDraft, gaDraft, gaTidy, gaLooseId) under node; SaVIt's page is its own and
// has no such functions. Kept as skipped tests so the file lists what the Python checks.
import { test } from 'node:test';

const PAGE = { skip: "left out: checks save-garage's own page (ui/app.js), not lib/sg" };

test('SavedGarageDraft: reopen keeps edits local to the original save', PAGE, () => {});
test('SavedGarageDraft: gaTidy drops per car edits on spot remove and shared replace', PAGE, () => {});
test('SavedGarageDraft: gaTidy drops per car edits of a loose car removed by its guid', PAGE, () => {});
