// Port of NotHGM/save-garage tests/test_robberies_checks.py: the vault default includes Fleeca - Tequesta (a small bank
// with a vault), a vault on its own is written as the game writes a vault job (0x80800), kiosks are read with the
// convenience stores' counter but never marked, and each checklist line is checked against its per-type counters.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as synth from './synth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as R from '../../lib/sg/robberies.mjs';

const ST = 'story000';
const QUALS = [...new Set([...Object.values(R.ALL_TYPES).map(([q]) => q), 'clothingstorerobberylocations', ...R.STICKUP_MAYBE,
  'bankrobbery', 'paydayloanrobbery', 'smashngrabsrobbery', 'holdupsrobbery'])].sort();
const TEQUESTA = 0x22c7ce5a, KIOSK = 0x4694facc, OCEAN_BEACH_SMALL = 0x2b180578;

// flags {location: StateFlags} (a Map); counters {85209c63 qualifier: value}; vaults {bank qualifier: robbedvaultsunique}
function save(flags = new Map(), counters = {}, vaults = {}) {
  const disc = synth.code_section(R.SEC_DISC, { [R.K_FLAGSTATE]: [...flags].map(([h, v]) => ({ [R.K_NAME]: { $data: '0x' + fl.hexid(h) }, [R.K_FLAGS]: v })) });
  const rows = [['int32', R.FULLYHIT, 0, ST, [...flags.values()].filter((v) => v & R.HIT).length]];
  for (const q of QUALS) rows.push(['int32', R.FULLYHIT, q, ST, counters[q] ?? 0]);
  const bankQ = R.BANK_TYPES.map((t) => R.TYPES[t][0]);
  for (const base of ['robbedvaultsunique', 'robbedvaults']) {
    rows.push(['int32', base, 0, ST, Object.values(vaults).reduce((a, b) => a + b, 0)]);
    for (const q of bankQ) rows.push(['int32', base, q, ST, vaults[q] ?? 0]);
  }
  // registers and safes: every game-written save has these rows, at 0 before the first one is taken
  const typeQ = [...new Set(Object.values(R.TYPES).map((x) => x[0]))].sort();
  for (const base of ['robbedtillsunique', 'robbedtills', 'robbedsafesunique', 'robbedsafes']) {
    rows.push(['int32', base, 0, ST, 0]);
    for (const q of typeQ) rows.push(['int32', base, q, ST, 0]);
  }
  for (const [, , , pq] of Object.values(R.LINES)) if (pq) rows.push(['float', 'totalprogressmade', pq, ST, 0.0]);
  rows.push(['float', 'totalprogressmade', 0, ST, 0.0]);
  return synth.container([[R.SEC_DISC, disc], [fl.STATS, synth.stats_section(rows)]]);
}
const lines = (b) => Object.fromEntries(R.read(b).lines.map((x) => [x.key, x]));
const flagsOf = (b) => Object.fromEntries(R.read(b).locations.map((x) => [x.id, x.flags]));
const code = (fn) => { try { fn(); } catch (e) { return e.code ?? e.message; } return null; };
const M = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));

test('vault default includes Tequesta', () => {
  assert.ok(R.VAULT_BANKS.includes(TEQUESTA));
  assert.ok(!R.BY_ID.get(TEQUESTA)[4].includes('large'));
  assert.equal(R.LIKELY_VAULTS.length, 13);
  assert.ok(R.VAULT_BANKS.every((h) => R.LIKELY_VAULTS.includes(h)) && R.LARGE_BANKS.every((h) => R.LIKELY_VAULTS.includes(h)));
  assert.deepEqual(R.targets({ lines: ['vaults'] })[1], [...R.LIKELY_VAULTS]);
  // what the UI sends: 'large' is the old name of the default
  assert.deepEqual(R.targets({ lines: ['vaults'], vaults: 'large' })[1], [...R.LIKELY_VAULTS]);
  assert.deepEqual(R.targets({ lines: ['vaults'], vaults: 'known' })[1], [...R.VAULT_BANKS]);
});

test('a vault alone is a vault job', () => {
  const [out] = R.apply(save(), { lines: ['vaults'] });
  const f = flagsOf(out);
  assert.deepEqual(new Set(R.LIKELY_VAULTS.map((h) => f[fl.hexid(h)])), new Set(['0x80800']));   // hit + vault, not fully hit
  assert.equal(synth.stats_of(out).value('robbedvaultsunique'), 13);
  assert.equal(lines(out).vaults.itemsAgree, true);
});

test("a fully hit bank gets the game's vault value", () => {
  const [out] = R.apply(save(new Map([[OCEAN_BEACH_SMALL, 0x80680]]), { fleecabanklocations: 1, bankrobbery: 1 }),
    { lines: ['vaults'], vaults: [fl.hexid(OCEAN_BEACH_SMALL)] });
  assert.equal(flagsOf(out)[fl.hexid(OCEAN_BEACH_SMALL)], '0x80e80');
});

test('a kiosk counts with the convenience counter', () => {
  const b = save(new Map([[KIOSK, 0x80080]]), { conveniencestorerobberylocations: 1, holdupsrobbery: 1 });
  const r = R.read(b);
  const conv = r.types.find((t) => t.type === 'convenience');
  assert.deepEqual([conv.fullyHit, conv.kiosksFullyHit, conv.consistent], [0, 1, true]);
  assert.equal(r.itemsAgree, true);
  const loc = r.locations.find((x) => x.id === fl.hexid(KIOSK));
  assert.deepEqual([loc.type, loc.writable], ['kiosk', false]);
});

test('a kiosk is never marked', () => {
  assert.equal(code(() => R.apply(save(), { locations: [fl.hexid(KIOSK)] })), 'not_offered');
  const [out] = R.apply(save(), { lines: ['convenience', 'stickups'] });
  assert.equal(flagsOf(out)[fl.hexid(KIOSK)], null);
  assert.equal(synth.stats_of(out).value(R.FULLYHIT, 'conveniencestorerobberylocations'), 71);     // the 71 table stores only
});

test('the five new locations', () => {
  const nw = { 0xb489bb73: 'ammunation', 0x685c3489: 'ammunation', 0x9da91dea: 'deli', 0x155acc78: 'deli', [KIOSK]: 'kiosk' };
  for (const [h, typ] of M(nw)) {
    assert.equal(R.BY_ID.get(h)[1], typ);
    assert.equal(fl.joaat(R.BY_ID.get(h)[3]), h);         // the cracked name is the location's hash
    assert.ok(!R.WRITABLE_IDS.has(h));
  }
});

test('a game-consistent save agrees', () => {
  const b = save(new Map([[0x63149819, 0x80080], [0x7ce0aade, 0x80280]]),   // a convenience and a liquor store, fully hit
    { conveniencestorerobberylocations: 1, liquorstorerobberylocations: 1, clothingstorerobberylocations: 1,
      fastfoodjointrobberylocations: 1, holdupsrobbery: 3 });
  const ln = lines(b);
  assert.deepEqual([ln.stickups.typesMin, ln.stickups.typesMax], [3, 3]);
  assert.ok(Object.values(ln).every((x) => x.itemsAgree));
});

test('lines set without locations disagree', () => {
  // the 100% save's pattern: 22 / 7 / 34 / 50 and 8 vaults over a handful of real locations
  const b = save(new Map([[0x2b180578, 0x80680]]), { fleecabanklocations: 1, bankrobbery: 22, paydayloanrobbery: 7,
    smashngrabsrobbery: 34, holdupsrobbery: 50 });
  const ln = lines(b);
  for (const k of ['bankjobs', 'paydayloans', 'smashngrabs', 'stickups']) {
    assert.equal(ln[k].typesConsistent, false, k);
    assert.equal(ln[k].itemsAgree, false, k);
  }
  assert.deepEqual([ln.bankjobs.typesMin, ln.bankjobs.value], [1, 22]);
  assert.equal(R.read(b).itemsAgree, false);
});

test('a counter above its flags disagrees', () => {
  const ln = lines(save(new Map(), { jewelrystorerobberylocations: 2, smashngrabsrobbery: 2 }));
  assert.equal(ln.smashngrabs.typesConsistent, true);
  assert.equal(ln.smashngrabs.locationsConsistent, false);
  assert.equal(ln.smashngrabs.itemsAgree, false);
});

test('the default edit keeps every line in agreement', () => {
  const [out] = R.apply(save(), {});
  assert.equal(R.read(out).itemsAgree, true);
  const f = flagsOf(out);
  assert.deepEqual(new Set(R.LIKELY_VAULTS.map((h) => f[fl.hexid(h)])), new Set(['0x80e80']));    // registers and safe taken too
});

const LIQUOR = R.LOCATIONS.filter((x) => x[1] === 'liquor').map((x) => x[0]);

test('Dutch Courage is a liquor store', () => {
  assert.equal(R.BY_ID.get(R.DUTCH_COURAGE)[1], 'liquor');
  assert.equal(LIQUOR.length, 14);
  assert.equal(R.LOCATIONS.filter((x) => x[1] === 'convenience').length, 71);
});

test('the miscount is moved back', () => {
  // as an older Save Garage left it: all 14 flagged, Dutch Courage counted on the convenience stores
  const b = save(new Map(LIQUOR.map((h) => [h, 0x80080])), { liquorstorerobberylocations: 13,
    conveniencestorerobberylocations: 1, holdupsrobbery: 14 });
  const liq = R.read(b).types.find((t) => t.type === 'liquor');
  assert.deepEqual([liq.dutchCourageOnConvenience, liq.consistent], [true, false]);
  const [out, log] = R.apply(b, { lines: ['liquor'] });
  const st = synth.stats_of(out);
  assert.deepEqual([st.value(R.FULLYHIT, 'liquorstorerobberylocations'), st.value(R.FULLYHIT, 'conveniencestorerobberylocations'),
    st.value(R.FULLYHIT, 'holdupsrobbery')], [14, 0, 14]);
  assert.deepEqual(log.filter((x) => x.what !== 'stat').map((x) => x.what), ['counter']);    // no location changes
  assert.equal(lines(out).liquor.itemsAgree, true);
  const [again, log2] = R.apply(out, { lines: ['liquor'] });
  assert.equal(again, out);
  assert.deepEqual(log2, []);
});

test('a game-counted liquor store is left alone', () => {
  const b = save(new Map(LIQUOR.map((h) => [h, 0x80080])), { liquorstorerobberylocations: 14,
    conveniencestorerobberylocations: 0, holdupsrobbery: 14 });
  assert.equal(R.read(b).types.find((t) => t.type === 'liquor').dutchCourageOnConvenience, false);
  const [out, log] = R.apply(b, { lines: ['liquor'] });
  assert.equal(out, b);
  assert.deepEqual(log, []);
});

test('fast food is read only', () => {
  const joint = R.LOCATIONS.find((x) => x[1] === 'fastfood')[0];
  assert.ok(!R.WRITABLE_IDS.has(joint));
  assert.equal(code(() => R.apply(save(), { locations: [fl.hexid(joint)] })), 'not_offered');
  for (const [choice, c] of [[{ lines: ['fastfood'] }, 'unknown_line'], [{ lines: ['stickups'], stickups: 'all' }, 'bad_request']]) {
    assert.equal(code(() => R.apply(save(), choice)), c);
  }
  const [out] = R.apply(save(), {});
  const f = flagsOf(out);
  assert.ok(R.LOCATIONS.filter((x) => x[1] === 'fastfood').every((x) => f[fl.hexid(x[0])] === null));
});

test("Hank's Waffles alone is consistent", () => {
  const b = save(new Map(), { fastfoodjointrobberylocations: 1, holdupsrobbery: 1 });
  const ff = R.read(b).types.find((t) => t.type === 'fastfood');
  assert.deepEqual([ff.montage, ff.consistent, ff.writable], ["Hank's Waffles", true, false]);
  assert.equal(lines(b).stickups.itemsAgree, true);
});

test('read() is JSON-safe and apply is idempotent', () => {
  const [out] = R.apply(save(), {});
  assert.doesNotThrow(() => JSON.stringify(R.read(out)));
  const [again, log] = R.apply(out, {});
  assert.equal(again, out);
  assert.deepEqual(log, []);
});
