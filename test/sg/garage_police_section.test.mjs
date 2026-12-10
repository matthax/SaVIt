// Port of NotHGM/save-garage tests/test_garage_police_section.py (GPL-3.0, with the additional terms in NOTICE): the
// Garage's Police & emergency section (1.51.0), engine side: garage.police_looks() (read()'s policeLooks) lists every
// look the Garage adds with "police": true, in groups, and the add each card sends is exactly the one Add a car's rows
// sent: the engine's rules and refusals don't change. The whole-save checks run on a real save on this computer (in
// memory, given the garage of A6a's free spot) in place of the owner's game-written A6a. Left out: the page, its 3D
// editor, the showroom and the vendored meshopt decoder, the page policy (models3d.page_csp over ui/index.html), the
// languages and the README (ThePolicy, Vendored, TheEditor, ThePage: save-garage's own page, files and docs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from './garagesynth.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as gpv from '../../lib/sg/garagepolicevariants.mjs';
import { realSaves, hasRealSaves } from './real.mjs';
import { game, NO_GAME } from './d_garagehelp.mjs';

const TESTED = new Set(["Police '19 Buffalo", 'Police Tempesta', 'Police Lowline', 'Enforcer Coquette', 'Valiant Tempesta',
  "Police '19 Buffalo slicktop (config 7)",
  'Bison 1800 (police spec)']);        // 1.54.0: the police spec on a Bison 1800, ALT-F4-sudo's PS5 (#155)
const looks = () => garage.police_looks();
const spec_cards = (L) => L.filter((x) => x.policeSpec);

// ---------------------------------------------------------------- Looks
test('Looks: every look once', () => {
  const L = looks();
  const ids = L.map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
  const offered = new Set(L.filter((x) => x.variant).map((x) => gpv.BY_KEY().get(parseInt(x.variant, 16)).key));
  assert.deepEqual(offered, new Set(gpv.VARIANTS().filter((v) => garage._police_build(v.model, v.key) !== null).map((v) => v.key)));
  const plain = new Set(L.filter((x) => !x.variant && !x.policeSpec).map((x) => parseInt(x.model, 16)));
  assert.deepEqual(plain, new Set(garage.police_models()));
  // 1.54.0: the police spec cards (POLICE SPEC, #155), one per model with a police spec and a record
  const spec = new Set(L.filter((x) => x.policeSpec).map((x) => parseInt(x.model, 16)));
  assert.deepEqual(spec, new Set([...garage.POLICE_SPEC().keys()].filter((mh) => garage._donor(mh, false) !== null)));
  assert.equal(L.length, offered.size + plain.size + spec.size);
});

test('Looks: groups tested and experimental', () => {
  const L = looks();
  for (const x of L) {
    assert.ok(garage.POLICE_GROUPS.includes(x.group), x.group);
    // every look without Experimental since 1.51.0, except the ones new in 1.54.0 (untested on a PS5) and the
    // police spec of every model but the PS5-tested Bison 1800
    const v = x.variant ? gpv.BY_KEY().get(parseInt(x.variant, 16)) : null;
    assert.equal(x.experimental, Boolean(v && v.experimental) || (x.policeSpec && !x.tested), x.label);
    if (x.policeSpec) assert.deepEqual([x.group, x.roofBar, x.variant], ['police_spec', [], null]);
    else if (['ambulance', 'fire'].includes(x.kind)) assert.equal(x.group, 'fire_ems');
    else if (x.slicktop || x.unmarked) assert.deepEqual([x.group, x.roofBar], ['slicktop', []]);
    else assert.ok(x.roofBar.length > 0, x.label);
  }
  assert.deepEqual(new Set(L.filter((x) => x.tested).map((x) => x.label)), TESTED);
  assert.deepEqual(new Set(L.filter((x) => x.group === 'slicktop').map((x) => x.label)),
    new Set(gpv.VARIANTS().filter((v) => v.slicktop || v.unmarked).map((v) => v.label)));
});

test('Looks: configs', () => {
  const L = looks();
  const by = Object.fromEntries(L.map((x) => [x.label, x]));
  assert.deepEqual([by['Valiant Tempesta'].config, by['Valiant Tempesta'].configExact], [3, true]);
  // the plain police looks (Neon Tide's patrol lists) are matched to the closest game configuration
  assert.deepEqual([by['Police Tempesta'].config, by['Police Tempesta'].configExact], [3, false]);
  assert.deepEqual(by['Police Tempesta'].roofBar, ['cmn_siren_roofbar1_01']);
  assert.deepEqual(by["Police '19 Buffalo"].roofBar, ['cmn_siren_roofbar1_02']);
  assert.deepEqual(by['Police Lowline'].roofBar, ['cmn_siren_roofbar1_02']);
  assert.deepEqual([by['Police Lowline'].model, by['Police Lowline'].group, by['Police Lowline'].tested],
    ['57a536c6', 'police', true]);             // NexusRisen's PS5 (pull request #132)
  assert.equal(L.length, 24 + 19 + spec_cards(L).length);   // 1.54.0: 19 configurations, the spec cards
  // the Police Montagne: its own police list (montagne_police), written on the police spec
  const pm = by['Police Montagne (police config 1)'];
  assert.deepEqual([pm.model, pm.config, pm.experimental, pm.tested], ['e1b7c320', 1, true, false]);
  assert.equal(garage._police_build(0xe1b7c320, parseInt(pm.variant, 16)).spec, garage.J('montagne_police_spec'));
  const um = by['Unmarked Montagne (config 13)'];
  assert.deepEqual([um.group, um.unmarked, um.roofBar], ['slicktop', true, []]);
  assert.equal(garage._police_build(0xe1b7c320, parseInt(um.variant, 16)).spec, garage.J('montagne_base_spec'));
});

test('Looks: read has them', { skip: !hasRealSaves() && 'no real saves on this computer' }, () => {
  const L = looks();
  for (const { slot, jsav } of realSaves()) assert.deepEqual(garage.read(jsav).policeLooks, L, slot);
});

// ---------------------------------------------------------------- TheAddsAreTheSame (a real save in place of A6a)
// Each card's Add sends what gaAdd sends: {model, spot, record donor, police true[, variant]}, with experimental for a
// variant. Refused without it exactly as before.
const G = game();
test('TheAddsAreTheSame: each card', { skip: !G && NO_GAME }, () => {
  const base = G.b, spot = G.free;
  const add = (x, exp) => {
    if (x.policeSpec) {                             // POLICE SPEC (#155): the plain car on its police spec
      return { add: [{ model: x.model, spot, record: 'donor', policeSpec: true }], ...(exp ? { experimental: true } : {}) };
    }
    const a = { model: x.model, spot, record: 'donor', police: true };
    if (x.variant) a.variant = x.variant;
    return { add: [a], ...(exp ? { experimental: true } : {}) };
  };
  for (const x of garage.police_looks()) {
    const [out] = garage.apply(base, add(x, x.experimental));
    const at = garage.read(out).vehicles.filter((c) => c.spotId === spot);
    assert.equal(at.length, 1, x.label);
    assert.ok(x.policeSpec ? at[0].policeSpec : at[0].policeLook, x.label);
    if (x.experimental) assert.throws(() => garage.apply(base, add(x, false)), T.code('experimental_only'), x.label);
  }
});
