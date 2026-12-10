// Port of NotHGM/save-garage tests/test_garage_police_variants.py (GPL-3.0, with the additional terms in NOTICE): police
// variants for the Garage (garage.mjs POLICE VARIANTS; 1.50.0): the game's own police standouts, its "Law & Order" set
// (research data by someasshole), and its police and emergency configurations, from the game's own vehicle data
// (garagepolicevariants): the Enforcer Coquette, the Valiant Tempesta, the Alpha Bison and the configurations, added the
// police look's way (the model's normal spec, item and class, V_PRESET 0), with no tracker word or tracker row. read()
// names them back from their parts. The whole-save adds (Adding) run on a real save on this computer with a free garage
// spot (in memory) in place of the owner's game-written A6a. Left out: the two gpv.__doc__ checks (the Python module's
// docstring text), the generator check (runs tools/gen_policevariants.py), the page and README/CREDITS checks (ThePage,
// TheWords: save-garage's own page and docs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from './garagesynth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as gamelabels from '../../lib/sg/gamelabels.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as gp from '../../lib/sg/garagepolice.mjs';
import * as gpv from '../../lib/sg/garagepolicevariants.mjs';
import * as gs from '../../lib/sg/garagestock.mjs';
import {
  J, hex8, COQUETTE4, TEMPESTA, BISON1800, BUFFALO6, ENFORCER, VALIANT, ALPHA, TRACKER_WORDS, MARKER, STANDOUTS, CONFIGS,
  sorted, variant, cars, new_car, game, NO_GAME,
} from './d_garagehelp.mjs';

const ROOF_BARS = new Set([J('cmn_siren_roofbar1_01'), J('cmn_siren_roofbar1_02'), J('cmn_siren_roofbar1_02_tinted_rb')]);
const pairs = (xs) => new Set(xs.map(([n, c]) => `${n},${c}`));
const pair = (v) => `${v.model_name},${v.config}`;
// the configurations offered (model, the game's configuration number), and the slicktops among them
const OFFERED = pairs([['tempesta', 22], ['bison1800', 18], ['bison1800', 21], ['stanierg2', 6], ['stanierg2', 16], ['stanierg2', 17],
  ['stanierg2', 18], ['buffalo6', 3], ['buffalo6', 7], ['buffalo6', 8], ['coquette4', 12], ['gauntlet4', 14],
  ['gauntlet4', 15], ['landstalker2', 4], ['buffalo', 3], ['stockade', 10], ['ambulance', 4], ['firetruk2', 0]]);
const SLICKTOPS = pairs([['tempesta', 22], ['bison1800', 21], ['buffalo6', 7], ['gauntlet4', 14], ['buffalo', 3]]);
// 1.54.0 (GAME VARIANTS): the configurations over a game data build (Granger, Police Riot, the second Ambulance, Blast) or
// the Lowline's street donor, the Police Montagne's own list (montagne_police) and the unmarked Montagne (13): each only
// with Experimental, untested on a PS5
const OFFERED_154 = pairs([...[2, 3, 5, 7, 9].map((n) => ['lowline', n]), ...[1, 2, 3, 4, 5, 6, 7].map((n) => ['riot', n]),
  ['granger', 2], ['ambulance2', 1], ['blast', 19], ['montagne', 13]]);
const LISTED_154 = pairs([0, 1, 2].map((n) => ['montagne', n]));
const SLICKTOPS_154 = pairs([['blast', 19], ['granger', 2], ['ambulance2', 1], ['montagne', 13], ...[1, 2, 5, 6].map((n) => ['riot', n])]);
const union = (...ss) => new Set(ss.flatMap((s) => [...s]));
const pack = (ws) => { const b = Buffer.alloc(4 * ws.length); ws.forEach((w, i) => b.writeUInt32LE(w >>> 0, 4 * i)); return b; };
const byNum = (a, b) => a - b;

// ---------------------------------------------------------------- TheData: what the generated module holds
test('TheData: the three land cars of the law set', () => {
  const S = STANDOUTS();
  assert.deepEqual(Object.fromEntries(S.map((v) => [v.label, v.preset])),
    { 'Enforcer Coquette': ENFORCER, 'Valiant Tempesta': VALIANT, 'Alpha Bison': ALPHA });
  assert.deepEqual(new Map(S.map((v) => [v.preset, v.model])), new Map([[ENFORCER, COQUETTE4], [VALIANT, TEMPESTA], [ALPHA, BISON1800]]));
  // each is one of the game's configurations of its model, part for part
  assert.deepEqual(Object.fromEntries(S.map((v) => [v.label, v.config])), { 'Enforcer Coquette': 1, 'Valiant Tempesta': 3, 'Alpha Bison': 31 });
  assert.deepEqual(new Set(gpv.BY_PRESET().keys()), new Set([ENFORCER, VALIANT, ALPHA]));
});

test('TheData: the configurations', () => {
  const C = CONFIGS();
  assert.deepEqual(new Set(C.filter((v) => !v.list).map(pair)), union(OFFERED, OFFERED_154));
  assert.deepEqual(new Set(C.filter((v) => v.list).map(pair)), LISTED_154);
  assert.deepEqual(new Set(C.filter((v) => v.slicktop).map(pair)), union(SLICKTOPS, SLICKTOPS_154));
  assert.deepEqual(new Set(C.filter((v) => v.experimental).map(pair)), union(OFFERED_154, LISTED_154));
  assert.deepEqual(new Set(C.filter((v) => v.unmarked).map(pair)), pairs([['montagne', 13]]));
  for (const v of C) {
    assert.equal(v.key, J(v.list ? `${v.model_name}_police_emergency_config_${v.config}` : `${v.model_name}_emergency_config_${v.config}`));
    assert.equal(v.model, J(v.model_name));
    assert.ok(garage.MODELS().has(v.model));
    assert.equal(v.preset_name, null);
    assert.ok(v.label.endsWith(`(${v.list ? 'police ' : ''}config ${v.config})`), v.label);
    assert.equal(v.label.includes('slicktop'), v.slicktop && !v.unmarked);
    assert.equal(v.label.startsWith('Police ') || v.label.startsWith('Unmarked '), v.kind === 'police');
    assert.equal(new Set(v.parts).size, v.parts.length);
    assert.ok(v.signature.every((p) => v.parts.includes(p)) && v.signature.length >= 4);
    assert.equal(gpv.BY_KEY().get(v.key), v);
    assert.ok(!gpv.BY_PRESET().has(v.key));
  }
  assert.deepEqual(new Set(C.map((v) => v.kind)), new Set(['police', 'ambulance', 'fire']));
  assert.equal(gpv.BY_KEY().size, gpv.VARIANTS().length);
  // no two offer the same list, and none is a model's plain stock build
  const lists = gpv.VARIANTS().map((v) => v.parts.join(','));
  assert.equal(new Set(lists).size, lists.length);
  for (const v of C) {
    const s = gs.STOCK().get(v.model);
    if (s) assert.ok(!Buffer.from(s.parts_hex, 'hex').equals(pack(v.parts)), v.label);
  }
});

test('TheData: every value is checked', () => {
  for (const v of STANDOUTS()) {
    assert.equal(v.preset, J(v.preset_name));
    assert.equal(v.model, J(v.model_name));
    assert.ok(garage.MODELS().has(v.model));
    assert.equal(v.police_spec, J(v.model_name + '_police_spec'));
    assert.equal(gamelabels.QUALIFIER_LABELS.get(J('vehiclepreset_' + v.preset_name)), v.label);
    assert.ok(v.parts.includes(v.standout_part));
    assert.equal(new Set(v.parts).size, v.parts.length);
    assert.ok(v.signature.every((p) => v.parts.includes(p)) && v.signature.length >= 4);
    assert.equal(gpv.BY_PRESET().get(v.preset), v);
    assert.equal(gpv.BY_KEY().get(v.key), v);
    assert.equal(v.key, v.preset);
  }
});

test('TheData: no tracker and no marker', () => {
  for (const v of gpv.VARIANTS()) {
    assert.ok(!v.parts.some((p) => TRACKER_WORDS.has(p) || p === MARKER), v.label);
    assert.equal(v.parts.length + v.stripped.length, v.source_parts);
  }
  assert.ok(CONFIGS().some((v) => v.stripped.some(([n]) => n !== 'marker')));
  const stripped = Object.fromEntries(STANDOUTS().map((v) => [v.label, v.stripped.map(([n]) => n).sort()]));
  assert.deepEqual(stripped, { 'Enforcer Coquette': ['advanced_tracker', 'marker'], 'Valiant Tempesta': ['marker'],
    'Alpha Bison': ['integrated_tracker', 'marker'] });
});

test('TheData: ps5 evidence is said as it is', () => {
  // 'savegarage': added by Save Garage and tested on the owner's PS5 (5 Dec 2026), delivered and working
  assert.deepEqual(Object.fromEntries(STANDOUTS().map((v) => [v.label, v.ps5])),
    { 'Enforcer Coquette': 'savegarage', 'Valiant Tempesta': 'savegarage', 'Alpha Bison': null });
  assert.deepEqual(Object.fromEntries(CONFIGS().filter((v) => v.ps5).map((v) => [v.label, v.ps5])),
    { "Police '19 Buffalo slicktop (config 7)": 'savegarage' });
  // and none is one of the PS5-tested police looks (the patrol Tempesta's and '19 Buffalo's lists)
  const tested = [gp.police_parts(TEMPESTA), gp.police_parts(BUFFALO6)].map((t) => new Set(t.filter((p) => !garage.OMITTED_PARTS.has(p))));
  const setEq = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
  for (const v of CONFIGS()) assert.ok(!tested.some((t) => setEq(new Set(v.parts), t)), v.label);
});

test('TheData: the slicktops', () => {
  // a slicktop is a police car without a roof light bar; every other police list has exactly one bar
  const bars = (parts) => parts.filter((p) => ROOF_BARS.has(p) || p === J('cmn_siren_roofbar1_03'));
  for (const parts of [gp.police_parts(TEMPESTA), gp.police_parts(BUFFALO6)]) assert.equal(bars(parts).length, 1);
  for (const v of gpv.VARIANTS()) {
    if (v.kind === 'police') assert.equal(v.roof_bar.length, v.slicktop ? 0 : 1, v.label);
    else assert.ok(!v.slicktop);                       // only a police car is called a slicktop
    const named = new Set(v.roof_bar.map((n) => J(n)));
    assert.equal(v.roof_bar.length > 0, v.parts.some((p) => named.has(p)));
    if (v.slicktop) assert.deepEqual(bars(v.parts), [], v.label);
  }
});

test('TheData: the valiant tempesta is the patrol tempesta with its own markings', () => {
  const v = gpv.BY_PRESET().get(VALIANT);
  const patrol = new Set(gp.police_parts(TEMPESTA).filter((p) => p !== 0xbcd8a25f));
  const own = new Set(v.parts);
  assert.equal([...own].filter((p) => patrol.has(p)).length, 122);
  assert.deepEqual([...own].filter((p) => !patrol.has(p)).sort(byNum), [...v.signature].sort(byNum));
});

test('TheData: no preset is offered twice', async () => {
  // where a standout picker (pull request #92) meets this: any engine table keyed by preset hash must not offer
  // one of these again, and no stock build carries one of these presets as its configuration
  for (const s of gs.STOCK().values()) {
    assert.ok(!gpv.BY_PRESET().has(s.config));
    assert.ok(!gpv.BY_PRESET().has(s.preset));
  }
  const dir = new URL('../../lib/sg/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.mjs')).sort()) {
    if (f === 'garagepolicevariants.mjs' || !fs.readFileSync(new URL(f, dir), 'utf8').includes('BY_PRESET')) continue;
    const mod = await import(new URL(f, dir));
    let other = mod.BY_PRESET;
    if (typeof other === 'function' && other.length === 0) other = other();
    if (other instanceof Map) assert.ok(![...other.keys()].some((k) => gpv.BY_PRESET().has(k)), f);
  }
});

// ---------------------------------------------------------------- Refusals
test('Refusals: refused', () => {
  const base = T._make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001 }]);
  const code = (choice, c) => assert.throws(() => garage.apply(base, choice), T.code(c), JSON.stringify(choice));
  const add = (kw = {}) => ({ add: [{ model: hex8(COQUETTE4), record: 'donor', police: true, variant: hex8(ENFORCER), ...kw }], experimental: true });
  code(variant(TEMPESTA, ENFORCER, { spot: null }), 'no_police_variant');      // not the model's
  code(variant(COQUETTE4, 0x12345678, { spot: null }), 'no_police_variant');
  code(add({ police: false }), 'bad_request');                                 // a variant is a police look
  code({ add: [{ model: hex8(COQUETTE4), variant: hex8(ENFORCER) }], experimental: true }, 'bad_request');
  code(add({ record: 'none' }), 'bad_request');
  code(add({ variant: 'nothex' }), 'bad_request');
  code(add({ variant: 0 }), 'bad_request');
  // the plain police look still needs a patrol list: the Coquette D10 has none
  code({ add: [{ model: hex8(COQUETTE4), record: 'donor', police: true }] }, 'no_police_build');
  // a replacement takes the same checks
  code({ replace: [{ key: '00001001', model: hex8(COQUETTE4), police: true, variant: hex8(ALPHA) }] }, 'no_police_variant');
});

// ---------------------------------------------------------------- ReadBack: read() names a record by its own parts
test('ReadBack: synthetic', () => {
  let b = T._make_garage_save([
    { model: 'tempesta', spot: 0, key: 0x1001, words: gpv.BY_PRESET().get(VALIANT).parts },
    { model: 'tempesta', spot: 1, key: 0x1002, words: gp.police_parts(TEMPESTA) },
    { model: 'coquette4', spot: 2, key: 0x1003, words: gpv.BY_PRESET().get(ENFORCER).parts.slice(0, -4) },
  ]);
  const got = Object.fromEntries(cars(b).map((v) => [v.key, [v.policeVariant, v.policeVariantLabel, v.policeLook]]));
  assert.deepEqual(got, { '00001001': [hex8(VALIANT), 'Valiant Tempesta', true],
    '00001002': [null, null, true],
    '00001003': [hex8(ENFORCER), 'Enforcer Coquette', true] });   // most of its own parts will do
  const sig = gpv.BY_PRESET().get(ENFORCER).signature;
  const few = sig.slice(0, Math.floor(sig.length / 2));
  b = T._make_garage_save([{ model: 'coquette4', spot: 0, key: 0x1001, words: few },
    { model: 'chavosxs', spot: 1, key: 0x1002, words: gpv.BY_PRESET().get(ENFORCER).parts }]);
  assert.deepEqual(cars(b).map((v) => [v.policeVariant, v.policeLook]), [[null, false], [null, false]]);
});

test('ReadBack: the tested police cars are no variant', { skip: "needs save-garage's private saves after the PS5 test (REPLAYED, not on this machine)" }, () => {});
test("ReadBack: the game's patrol tempesta", { skip: "needs save-garage's private PATROL save (a patrol Tempesta on the street, not on this machine)" }, () => {});

// ---------------------------------------------------------------- Adding (a real save in place of A6a)
const G = game();
const adding = { skip: !G && NO_GAME };

test('Adding: each variant', adding, () => {
  const base = G.b, FREE = G.free;
  const cat = new Map(garage.read(base).catalogue.map((m) => [m.model, m]));
  for (const v of gpv.VARIANTS()) {
    const mh = v.model, L = v.label;
    // since 1.51.0 (the owner's decision) every police and emergency look goes in with Experimental off;
    // 1.54.0: the ones new in 1.54.0 only with it (untested on a PS5)
    const exp = v.experimental;
    if (exp) assert.throws(() => garage.apply(base, variant(mh, v.key, { spot: FREE, exp: false })), T.code('experimental_only'), L);
    const [out, log] = garage.apply(base, variant(mh, v.key, { spot: FREE, exp }));
    const [r, kids, raw] = new_car(base, out);
    const m = garage.MODELS().get(mh);
    // the police look's way: the model's own item, normal spec and model, a fresh number, V_PRESET 0, bits 32
    // (a configuration of the model's own police list, the Police Montagne's, on the police spec)
    assert.equal(r.item, m.item, L);
    assert.deepEqual([raw.readUInt32LE(16), raw.readUInt32LE(20)], [J(m.name + (v.list ? '_police_spec' : '_base_spec')), mh], L);
    assert.equal(r.cols[garage.V_PRESET], 0, L);
    assert.equal(r.cols[garage.V_BITS], garage.PARKED_BITS, L);
    assert.notEqual(raw.readUInt16LE(24), 0, L);
    assert.deepEqual(garage.record_words(raw), [...v.parts], L);
    // no tracker anywhere: no word, no vehiclemod row, no tracker slot
    const words = new Set(garage.record_words(raw));
    assert.ok(![...TRACKER_WORDS, MARKER].some((w) => words.has(w)), L);
    const tslot = J(`slotid_vmod_${m.name}_base_tracker`);
    assert.deepEqual(kids.filter((k) => gpv.TRACKER_ITEMS.includes(k.item) || k.slot === tslot), [], L);
    // what the catalogue told the page
    const pv = cat.get(hex8(mh)).policeVariants.filter((x) => x.id === hex8(v.key))[0];
    assert.deepEqual([pv.slicktop, pv.config, pv.kind, pv.standout], [v.slicktop, v.config, v.kind, v.preset !== null], L);
    assert.deepEqual([pv.rows, pv.bytes, pv.ps5, pv.experimental], [kids.length, raw.length, v.ps5, exp], L);
    const entries = log.filter((x) => x.step === 'vehicle');
    assert.equal(entries.length, 1, L);
    const entry = entries[0];
    assert.deepEqual([entry.variant, entry.police, entry.donor.source], [hex8(v.key), true, 'police_variant'], L);
    assert.ok(entry.label.includes(`(${v.label}, police look)`), entry.label);
    const at = cars(out).filter((c) => c.spotId === FREE);
    assert.equal(at.length, 1, L);
    assert.deepEqual([at[0].policeVariant, at[0].policeVariantLabel, at[0].policeLook], [hex8(v.key), v.label, true], L);
    const [again] = garage.apply(out, variant(mh, v.key, { spot: FREE, exp }));
    assert.ok(again.equals(out), L);                    // applying it again changes nothing
  }
});

test('Adding: the valiant tempesta keeps the game made rows but the tracker', adding, () => {
  const [out] = garage.apply(G.b, variant(TEMPESTA, VALIANT, { spot: G.free }));
  const [, kids] = new_car(G.b, out);
  const want = gp.mod_rows(TEMPESTA).filter(([i]) => !gpv.TRACKER_ITEMS.includes(i));
  assert.deepEqual(sorted(kids.map((k) => [k.item, k.slot, k.eq])), sorted(want));
  assert.equal(want.length, gp.mod_rows(TEMPESTA).length - 1);
});

test('Adding: the plain police look is as it was', adding, () => {
  // as it was less its tracker row since 1.50.0 (garage.mjs TRACKERS; test_garage_trackers.py)
  const [pol] = garage.apply(G.b, { add: [{ model: hex8(TEMPESTA), spot: G.free, record: 'donor', police: true }] });
  const [, kids, raw] = new_car(G.b, pol);
  assert.equal(kids.length, gp.mod_rows(TEMPESTA).length - 1);
  assert.ok(!kids.some((k) => garage.TRACKER_ITEMS.has(k.item)));
  assert.deepEqual(garage.record_words(raw), gp.police_parts(TEMPESTA).filter((p) => !garage.OMITTED_PARTS.has(p)));
});

test('Adding: replace with a variant', adding, () => {
  const [base] = garage.apply(G.b, { add: [{ model: hex8(J('chavosxs')), spot: G.free, record: 'donor' }] });
  const [out] = garage.apply(base, { replace: [{ key: G.free, model: hex8(BISON1800), police: true, variant: hex8(ALPHA) }] });
  const at = cars(out).filter((c) => c.spotId === G.free);
  assert.equal(at.length, 1);
  assert.deepEqual([at[0].model, at[0].policeVariant], [hex8(BISON1800), hex8(ALPHA)]);
});
