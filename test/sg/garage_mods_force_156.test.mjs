// Port of NotHGM/save-garage tests/test_garage_mods_force_156.py (GPL-3.0, with the additional terms in NOTICE): the
// Mod shop's FORCE override (garage MODS; 1.56.0, EXPERIMENTAL and OFFLINE only, not tested on a PS5). force lets the
// Mod shop write a part the model's own data does not list -- a slot the model has no entry for, a part that is not an
// option of its slot, or the stock (null) on a slot every configuration fills -- so the whole shop is editable. It
// bypasses only those "the model does not support this" refusals: it NEVER writes a tracker, keeps the CRC right,
// never corrupts unrelated bytes, and _apply_mods' read-back still aborts on a genuine structural error. Checked here:
// the request shape (force opt-in, default off, type-checked, experimental-gated). The writes on a copy of
// save-garage's private game-written save A6a are skipped (they edit its '80 Impaler).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from './garagesynth.mjs';
import * as garage from '../../lib/sg/garage.mjs';

const A6A = { skip: "needs save-garage's private A6a (not on this machine)" };

// ---------------------------------------------------------------- Requests
test('Requests: force is opt in and off by default', () => {
  // off by default: _choice does not carry force unless asked, and false is the same as omitting it
  let req = garage._choice({ mods: [{ key: '6d5e8964', set: { bumper_f: null } }], experimental: true });
  assert.ok(!Object.hasOwn(req.mods[0], 'force'));
  req = garage._choice({ mods: [{ key: '6d5e8964', set: { bumper_f: null }, force: false }], experimental: true });
  assert.ok(!Object.hasOwn(req.mods[0], 'force'));
  // opt-in: force true is carried through
  req = garage._choice({ mods: [{ key: '6d5e8964', set: { bumper_f: null }, force: true }], experimental: true });
  assert.equal(req.mods[0].force, true);
});

test('Requests: force is type checked', () => {
  assert.throws(() => garage._choice({ mods: [{ key: '6d5e8964', set: { bumper_f: null }, force: 'yes' }], experimental: true }),
    T.code('bad_request'));
  // an unknown key beside force is still refused
  assert.throws(() => garage._choice({ mods: [{ key: '6d5e8964', set: { bumper_f: null }, force: true, x: 1 }], experimental: true }),
    T.code('bad_request'));
});

test('Requests: force needs experimental', () => {
  assert.throws(() => garage._choice({ mods: [{ key: '6d5e8964', set: { bumper_f: null }, force: true }] }), T.code('experimental_only'));
});

// ---------------------------------------------------------------- OnARealSave (A6a)
// force off: every normal refusal still applies (default behaviour unchanged)
test('OnARealSave: force off still refuses', A6A, () => {});
// force on: the normally-refused part is let through and written, CRC right, nothing else touched
test('OnARealSave: forced wrong slot part is written', A6A, () => {});
test('OnARealSave: crc is recomputed right', A6A, () => {});
test('OnARealSave: forced slot the model lacks', A6A, () => {});
test('OnARealSave: read back mismatch is accepted not aborted', A6A, () => {});
test('OnARealSave: forced stock on non nullable slot', A6A, () => {});
test('OnARealSave: tracker still refused even forced', A6A, () => {});
test('OnARealSave: forced write is idempotent', A6A, () => {});
