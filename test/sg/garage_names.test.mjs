// Port of NotHGM/save-garage tests/test_garage_names.py (GPL-3.0, with the additional terms in NOTICE): garage names
// and edition garages (garagedata PROPERTIES and EDITION_CARS; 1.48.0). The names come from ricothebold's checks in the
// game. Del Rio Boulevard Garage (03a8c82a) and Southside Storage (6a1e2fa5) are in his game-written save, so they are
// no longer "edited saves only" (layout "game"). The '55 Stanier's edition garage stays 6b73f22b (Port Gellhorn Station
// Garage): every game-written save of the owner's with the car parked names it until the player parked it elsewhere.
// The Dominator Buggy and the '55 Stanier are flagged garageOnly: their one-spot garage goes with them. Left out:
// nothing; test_edition_cars_read reads save-garage's private 24 Nov 2026 backup (a given save with the Stanier
// parked) and is skipped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as garage from '../../lib/sg/garage.mjs';

const NAMES = new Map([[0x03a8c82a, 'Del Rio Boulevard Garage'], [0x6a1e2fa5, 'Southside Storage'], [0x82398b06, 'Shore Court Garage'],
  [0x846ae545, 'Persistence Road Garage'], [0x25797657, 'Atlantic Court Garage'], [0x7223969a, 'Wyatt Motors'],
  [0x4035403b, 'Vela Rota Drive Garage'], [0x3ce76600, 'Mitchel Auto Center'], [0x1d2920c4, 'Bonita Court Garage'],
  [0xd11302f8, '7th Ave Garage'], [0x6b73f22b, 'Port Gellhorn Station Garage']]);

test('names', () => {
  for (const [pid, name] of NAMES) {
    assert.equal(garage.property_label(pid), name, pid.toString(16));
    assert.equal(garage.PROPERTIES().get(pid).label, name, pid.toString(16));
  }
});

test('seen in a game save', () => {
  for (const pid of [0x03a8c82a, 0x6a1e2fa5]) {
    assert.equal(garage.PROPERTIES().get(pid).layout, 'game');
    assert.equal(garage.PROPERTIES().get(pid).kind, 'garage');
  }
});

test('stanier keeps its edition garage', () => {
  assert.equal(garage.EDITIONS().get(garage.J('stanier55')).garage, 0x6b73f22b);
  assert.equal(garage.PROPERTIES().get(0x6b73f22b).kind, 'edition');
});

test('edition cars read', { skip: "needs save-garage's private 24 Nov 2026 backup (SARC0005, not on this machine)" }, () => {});
