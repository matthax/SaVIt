// Port of NotHGM/save-garage tests/test_garage_crashwarn_156.py (GPL-3.0, with the additional terms in NOTICE):
// crash-prone vehicle warnings (1.56.0). Several added vehicles and ScooterBrothers calls are reported to crash the game
// when spawned or called (the '20 Marshall, the police Lamborghini / Sovereign 107 and the Police Riot on police spec, the
// Police Riot on its own, the Pulsebike, and the aircraft / APC / helicopters called with ScooterBrothers). Save Garage
// writes exactly what it wrote before; the only change is one calm in-app warning (CRASH_WARN_TEXT) on those cards. These
// tests check the warning is carried for each listed vehicle / call and not for an unaffected one. Left out: Wiring and
// Strings (save-garage's ui/app.js and ui/i18n/*.json): Savit's page is its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from './garagesynth.mjs';
import * as synth from './synth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as g from '../../lib/sg/garage.mjs';

const MARSHALL = 0x49863e9c;
const PULSEBIKE = 0x0535315e;
const RIOT = 0xb822a1aa;
const SOVEREIGN = 0x0aaa8b43;
const ALLANDER = 0xe8ee6ce3;        // an ordinary garage car: unaffected
const BISON1800 = 0x17b17bf8;       // has a police spec, but is NOT reported crash-prone (PS5-tested, #155)
const BUZZARD = 0x2f03547b;
const LAZER = 0xb39b0ae6;
const APC = 0x2189d250;

function _read() {
  const garage = new fl.Save(T._make_garage_save([]));
  const compendium = new fl.Save(T.veh_save());
  const base = synth.container([g.SEC_INV, g.SEC_VEH].map((h) => [h, garage.text(h)])
    .concat(compendium.ents.map((entry, i) => [entry[0], compendium.secs[i]])));
  return g.read(base);
}

// ---------------------------------------------------------------- Table
test('Table: tables hold exactly the curated entries', () => {
  // one clearly-named place, easy to extend as reports are confirmed or cleared
  assert.deepEqual(g.CRASH_WARN_MODELS, new Set([MARSHALL, PULSEBIKE, RIOT]));
  assert.deepEqual(g.CRASH_WARN_POLICE_SPEC, new Set([SOVEREIGN, RIOT]));
});

test('Table: warning text is calm and keeps a backup line', () => {
  assert.ok(g.CRASH_WARN_TEXT.toLowerCase().includes('crash'));
  assert.ok(g.CRASH_WARN_TEXT.toLowerCase().includes('backup'));
  assert.ok(!g.CRASH_WARN_TEXT.includes('—'));
});

// ---------------------------------------------------------------- Payload
let cached;
const payload = () => {
  if (!cached) { const out = _read(); cached = { out, byid: new Map(out.catalogue.map((c) => [c.model, c])) }; }
  return cached;
};
const entry = (mh) => payload().byid.get(T.hex8(mh));
const hex = (mh) => '0x' + mh.toString(16);

test('Payload: page carries the warning text', () => {
  assert.equal(payload().out.crashWarnText, g.CRASH_WARN_TEXT);
});

test('Payload: spawn crash models flagged', () => {
  for (const mh of [MARSHALL, PULSEBIKE, RIOT]) assert.ok(entry(mh).crashWarn, hex(mh));
});

test('Payload: police spec crash models flagged', () => {
  for (const mh of [SOVEREIGN, RIOT]) assert.ok(entry(mh).crashWarnSpec, hex(mh));
  // Police Riot's police spec carries the warning only through crashWarnSpec, its plain add through crashWarn
  assert.ok(entry(RIOT).crashWarn && entry(RIOT).crashWarnSpec);
});

test('Payload: scooterbrothers aircraft and apc are callable', () => {
  // the call warning rides the "callable" flag (the whole aircraft/military call category is reported crash-prone)
  for (const mh of [BUZZARD, LAZER, APC]) assert.ok(entry(mh).callable, hex(mh));
});

test('Payload: called aircraft standouts flagged', () => {
  const called = payload().out.standouts.filter((s) => s.called);
  assert.ok(called.length);
  assert.ok(called.every((s) => s.crashWarn));
});

test('Payload: unaffected vehicles not flagged', () => {
  const a = entry(ALLANDER);
  assert.ok(!(a.crashWarn || a.crashWarnSpec || a.callable));
  // a police-spec car that is not reported crash-prone must not carry the spec warning
  assert.ok(!entry(BISON1800).crashWarnSpec);
  assert.ok(g.POLICE_SPEC().has(BISON1800));            // it does offer police spec, it is just not crash-prone
  // a standout that is driven out, not called, carries no crash warning
  const driven = payload().out.standouts.filter((s) => !s.called);
  assert.ok(driven.length);
  assert.ok(driven.every((s) => !s.crashWarn));
});
