// Port of NotHGM/save-garage tests/test_garage_aircraft_call.py (GPL-3.0, with the additional terms in NOTICE): an
// aircraft called with ScooterBrothers from a road car's inventory slot (garage.mjs AIRCRAFT CALLED WITH
// SCOOTERBROTHERS; PS5-tested by a community tester, 6 Dec 2026: a P-996 LAZER in a Banshee's slot showed as "Banshee"
// and came as a flyable LAZER). Only the row's ItemId is the road car's; the record keeps the aircraft's model and
// build. Since 1.53.1 every plain vehicle the garage refuses as not garageable (CALLABLE: helicopters, planes, military
// vehicles and the Rhino Tank, ...) takes the same route; the round trips here also run a tank and a helicopter.
// Left out: test_ui_text_translated and the Page class (save-garage's own ui/app.js and ui/i18n). The RealSave round
// trips (save-garage's private real save) run, read-only, on the first real save of this computer with a free garage
// spot; skipped when there is none.
import { test } from 'node:test';
import * as H from './f_garagehelp.mjs';
import { realSaves } from './real.mjs';
import * as g from '../../lib/sg/garage.mjs';

// ---------------------------------------------------------------- Synthetic (the P-996 LAZER)

test('Synthetic: round trip', () => H.test_round_trip(new H.Synthetic(H.LAZER)));
test('Synthetic: without a spot not skipped as owned', () => H.test_without_a_spot_not_skipped_as_owned(new H.Synthetic(H.LAZER)));
test('Synthetic: refusals', () => H.test_refusals(new H.Synthetic(H.LAZER)));
test('Synthetic: catalogue', () => H.test_catalogue(new H.Synthetic(H.LAZER)));

// ---------------------------------------------------------------- SyntheticTank, SyntheticHelicopter (round trip only)

// The Rhino Tank (military, a Special vehicle with its garagedata record) in a Banshee's slot (1.53.1).
test('SyntheticTank: round trip', () => H.test_round_trip(new H.Synthetic(H.RHINO)));
// The Maverick (a helicopter) in a Banshee's slot.
test('SyntheticHelicopter: round trip', () => H.test_round_trip(new H.Synthetic(H.MAVERICK)));

// ---------------------------------------------------------------- RealSave (a game-written save)

let _real;
function real() {
  if (_real !== undefined) return _real;
  _real = null;
  for (const { jsav } of realSaves()) {
    const free = g.read(jsav).spots.find((o) => o.free && !o.experimental);
    if (free) { _real = { base: jsav, spot: free.id }; break; }
  }
  return _real;
}
class RealSave extends H.Mixin {
  constructor(model) {
    super();
    this.model = model;
    Object.assign(this, real());
  }
}
const noReal = () => !real() && "no real save here has a free garage spot (save-garage uses its private real save)";

test('RealSave: round trip', { skip: noReal() }, () => new RealSave(H.LAZER).check_round_trip());
test('RealSaveTank: round trip', { skip: noReal() }, () => new RealSave(H.RHINO).check_round_trip());
test('RealSaveHelicopter: round trip', { skip: noReal() }, () => new RealSave(H.MAVERICK).check_round_trip());
