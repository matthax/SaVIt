// Port of NotHGM/save-garage tests/test_garage_standout_where_186.py (GPL-3.0, with the additional terms in NOTICE):
// GitHub #186 again (PMTEA42, 1.55.0, PS5): Edition & Special said "No free spot in a standard garage you own" while
// Port Gellhorn Station Garage (an edition garage) and the Billionaire penthouse's parking had room. The refusal was
// right (a standout goes only in an indoor spot of a standard garage); the engine's half: a standout's bad_spot names
// the garage and the reason as its detail (an edition garage, parking, a garage given in the same edit), on a synthetic
// save. Left out: the Page class (save-garage's ui/app.js run under Node, and its gaGarages source): Savit's page is its
// own. test_backup_with_the_reporters_layout is skipped: it needs save-garage's private backup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from './garagesynth.mjs';
import * as H from './e_garagehelp.mjs';
import * as garage from '../../lib/sg/garage.mjs';

const GOLD = [0x1044926f, 0x6a3806d9];             // the Gold Rush Tempesta (test_garage_standout.py)

// the bad_spot refusal's detail
function refusal(save, choice) {
  const e = T.raises(() => garage.apply(save, choice));
  assert.ok(e, 'no refusal');
  T.code('bad_spot')(e);
  return e.detail ?? '';
}

test('Engine: edition garage named', () => {
  const { base } = H.standoutBase();
  const opts = { experimental: true };
  const [owned] = garage.apply(base, { ...opts, properties: { give: ['6b73f22b'] } });
  assert.equal(refusal(owned, { ...opts, add: [{ ...H.pick(...GOLD), spot: '6b73f22b:0' }] }),
    "Port Gellhorn Station Garage can't take a standout: it's an edition garage. "
    + 'A standout goes only in an indoor spot of a standard garage you own.');
});

test('Engine: given in the same edit named', () => {
  const { base, garage: r } = H.standoutBase();
  const ordinary = r.properties.find((p) => p.kind === 'garage' && !p.owned && p.label === 'Ocean Beach garage');
  const detail = refusal(base, { experimental: true, properties: { give: [ordinary.id] },
    add: [{ ...H.pick(...GOLD), spot: ordinary.id + ':0' }] });
  assert.ok(detail.startsWith("Ocean Beach garage can't take a standout: it's given in this edit"), detail);
});

test('Engine: parking named', () => {
  const { base } = H.standoutBase();
  const detail = refusal(base, { experimental: true, add: [{ ...H.pick(...GOLD), spot: '82398b06:ambient:0' }] });
  assert.ok(detail.startsWith("Shore Court Garage can't take a standout: it's a spot in the parking outside"), detail);
});

test("Engine: backup with the reporter's layout", { skip: "needs save-garage's private 24 Nov 2026 backup (not on this machine)" }, () => {});
