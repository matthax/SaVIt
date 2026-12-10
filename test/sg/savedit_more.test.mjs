// lib/sg/savedit_more.mjs and hashnames.mjs: port of tests/test_stunt_counties.py (needs completiondata), the stats-name
// parts of test_names_150.py and test_gamenames.py, the stats_table checks of test_money_cash.py, and small synthetic
// checks of featured(), table_names() and item_note(); plus a read-only check against the real saves.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as SM from '../../lib/sg/savedit_more.mjs';
import * as savedit from '../../lib/sg/savedit.mjs';
import * as hashnames from '../../lib/sg/hashnames.mjs';
import * as statnames from '../../lib/sg/statnames.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as synth from './synth.mjs';
import { realSaves } from './real.mjs';

const has = (m) => existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url));
const J = money.joaat;
const ST = 'story000';

describe('names (test_names_150)', () => {
  test('some new names', () => {
    assert.equal(J('brokefourthwall'), 0x09198816);
    assert.ok(statnames.BASE_NAMES.includes('brokefourthwall'));
    assert.equal(J('frontcriminalbarbershopdrugs'), 0x7fc09fac);
    assert.ok(statnames.OWNER_NAMES.includes('frontcriminalbarbershopdrugs'));
  });
  test('all lower case and unique', () => {
    for (const names of [statnames.BASE_NAMES, statnames.QUALIFIER_NAMES, statnames.OWNER_NAMES]) {
      assert.equal(names.length, new Set(names).size);
      assert.ok(names.every((n) => n === n.toLowerCase()));
    }
  });
  test('the item names', { todo: !has('itemnames') && 'needs itemnames' }, async () => {
    const itemnames = await import('../../lib/sg/itemnames.mjs');
    assert.equal(J('vehiclemod_nitrous_boost_basic'), 0x0e238755);
    assert.ok(itemnames.ITEM_NAMES.includes('vehiclemod_nitrous_boost_basic'));
    assert.equal(itemnames.ITEM_NAMES.length, new Set(itemnames.ITEM_NAMES).size);
  });
});

describe('hashnames', () => {
  test('lookup', () => {
    assert.equal(hashnames.lookup(5), null);
    assert.equal(hashnames.lookup(-5), null);
    assert.equal(hashnames.lookup(true), null);
    assert.equal(hashnames.lookup(1.5), null);
    assert.equal(hashnames.lookup(2 ** 32), null);
    assert.deepEqual(hashnames.lookup(J('totalprogressmade')), { kind: 'Stat', text: 'totalprogressmade' });
    const s = J('charlucia');
    assert.deepEqual(hashnames.lookup(s >= 2 ** 31 ? s - 2 ** 32 : s), hashnames.lookup(s));   // a signed copy of the same id
    assert.deepEqual(hashnames.lookup(BigInt(s)), hashnames.lookup(s));
  });
  test("the catalogue's own game text (test_gamenames)", { todo: !(has('itemnames') && has('gamenames')) && 'needs itemnames and gamenames' }, () => {
    assert.equal(hashnames.lookup(0x03ce65e0).text, 'Open Casket 10s Sport Rims (vehiclemod_rim_uni_10_sports_006)');
  });
  test('every module it reads is there', { todo: ['tasks', 'gangs', 'collectibles2', 'robberies'].filter((m) => !has(m)).map((m) => 'needs ' + m).join(', ') || false }, () => {
    hashnames._table();
    assert.deepEqual(hashnames._missing, []);
  });
});

// ---------------------------------------------------------------- featured, the stats table, the names
function statsSave() {
  const rows = [['float', 'totalprogressmade', 0, ST, 42.5], ['int32', 'numworkoutscompleted', 0, ST, 7],
    ['int32', 'numworkoutscompleted', 0, 'charlucia', 3], ['int32', 'numworkoutscompleted', 0, 'charjason', 4],
    ['int32', 'deaths', 0, ST, 9], ['int32', 'deaths', 0, 'charlucia', 1], ['int32', 'deaths', 0, 'charjason', 2],
    ['bool', 'acquired', 'headphones', ST, true], ['int32', 0x12345678, 'nosuchqualifier', ST, J('totalprogressmade')]];
  return synth.stats_section(rows);
}
describe('featured, stats_table and table_names', () => {
  test('featured', () => {
    const f = Object.fromEntries(SM.featured(statsSave()).map((x) => [x.id, x]));
    assert.deepEqual(Object.keys(f).sort(), ['deaths', 'gadget_headphones', 'overall_pct', 'workouts']);
    assert.equal(f.workouts.autoTotal, true);
    assert.equal(f.deaths.autoTotal, false);
    assert.deepEqual([f.workouts.max, f.deaths.max, f.overall_pct.max], [9999, 9999, 100]);
    assert.equal(f.overall_pct.risk, 'tested');
    assert.ok(f.overall_pct.help.endsWith('Tested on PS5: the game keeps an edited value. The game shows the value you set; it is not counted again on load.'));
    assert.deepEqual(f.workouts.entries.map((e) => [e.owner, e.value]), [[0, 7], [1, 3], [2, 4]]);
    assert.equal(f.gadget_headphones.entries[0].type, 'bool');
    assert.equal(SM.FEATURED.length, 91);
    assert.equal(new Set(SM.FEATURED.map((s) => s.id)).size, 91);
  });
  test('table_names', () => {
    const [, tables] = savedit.stat_rows(statsSave());
    const n = SM.table_names(tables);
    assert.deepEqual(n.base.slice(0, 3), ['totalprogressmade', 'numworkoutscompleted', 'deaths']);
    assert.equal(n.base.at(-1), null);
    assert.equal(n.qual[0], null);
    assert.equal(n.qual.includes('headphones'), true);
  });
  test('stats_table', { todo: !has('gamelabels') && 'needs gamelabels' }, () => {
    const t = SM.stats_table(statsSave());
    assert.deepEqual(t.groups.map((g) => g.type).sort(), ['bool', 'float', 'int32']);
    const i32 = t.groups.find((g) => g.type === 'int32');
    assert.deepEqual(t.means[`${i32.key}:${i32.value.length - 1}`], { kind: 'Stat', text: 'totalprogressmade' });
    assert.deepEqual(Object.keys(t.protected), [savedit.MONEY_GROUP]);
    JSON.stringify(t);
  });
  test('item_note', () => {
    assert.deepEqual(SM.item_note({ 0: 100, 1: 200 }, { 0: 150, 1: 200 }), []);
    const n = SM.item_note({ 0: 5000 }, { 0: money.ITEM_MAX + 1 });
    assert.equal(n.length, 1);
    assert.deepEqual([n[0].character, n[0].from, n[0].to, n[0].experimental], ['lucia', 5000, money.ITEM_MAX + 1, true]);
    assert.equal(n[0].label, `Inventory slots (Lucia), past the ${money.ITEM_MAX.toLocaleString('en-US')} a PS5 save is known to have loaded (experimental)`);
  });
  test('section', () => {
    const b = synth.container([[fl.STATS, statsSave()]]);
    assert.equal(SM.section(b, fl.STATS), statsSave());
  });
});

// ---------------------------------------------------------------- test_stunt_counties
const COUNTIES = ['vicedale', 'mariana', 'leonard', 'lummox', 'kelly'];
const BEST_RUN = ['farthestdist', 'fastestspeed', 'maxairtime', 'mostheightgained', 'activity_distance_in'];
describe('stunts (test_stunt_counties)', { todo: !has('completiondata') && 'needs completiondata' }, async () => {
  if (!has('completiondata')) return;
  const cd = await import('../../lib/sg/completiondata.mjs');
  const list = (x) => [...x];
  const JUMPS = list(cd.STUNT_JUMPS), BASE = list(cd.BASE_JUMPS), BRIDGES = list(cd.BRIDGES_AND_KNIFE_FLIGHTS);
  function stats(jumpsDone = 0) {
    const rows = [];
    [...JUMPS, ...BASE, ...BRIDGES].forEach((h, i) => {
      const done = i < jumpsDone;
      rows.push(['bool', 'found', h, ST, done], ['int32', 'completionstate', h, ST, done ? 1 : 0], ['int32', 'numtimescompleted', h, ST, done ? 1 : 0]);
      for (const f of BEST_RUN) rows.push(['float', f, h, ST, 0.0]);
      if (BASE.includes(h)) rows.push(['bool', 'partimecompleted', h, ST, false]);
    });
    for (const q of ['stuntjumps', 'basejumps', 'underthebridge', 'knifeflights', 'totalstunts']) {
      rows.push(['int32', 'uniquestuntscompleted', q, ST, 0], ['int32', 'numfound', q, ST, 0], ['int32', 'stuntscompleted', q, ST, 0]);
    }
    rows.push(['int32', 'stuntjumpchallengescompleted', 'stuntjumps', ST, 0], ['int32', 'partimescompleted', 'basejumps', ST, 0],
      ['float', 'totalprogressmade', 'totalstunts', ST, 0.0]);
    for (const c of COUNTIES) {
      rows.push(['int32', 'uniquestuntscompleted', `stuntjump${c}countylocations`, ST, 0],
        ['int32', 'stuntjumpchallengescompleted', `stuntjump${c}countylocations`, ST, 0],
        ['int32', 'uniquestuntscompleted', `underthebridge${c}countylocations`, ST, 0]);
    }
    return synth.stats_section(rows);
  }
  const EMPTY = stats();
  const [, T] = savedit.stat_rows(EMPTY);
  const after = (edits) => new Map(edits.map((e) => [`${T.base[e.base]},${T.qual[e.qual]}`, e.newValue]));
  const k = (b, q) => `${fl.h(b)},${fl.h(q)}`;

  test('130 jumps', () => {
    assert.equal(JUMPS.length, 130);
    assert.equal(new Set(JUMPS).size, 130);
    assert.ok(JUMPS.includes(0x60b335d5));
    assert.deepEqual(JUMPS, [...JUMPS].sort((a, b) => a - b));
    assert.ok(!JUMPS.some((h) => BASE.includes(h) || BRIDGES.includes(h)));
  });
  test('counties when all done', () => {
    const v = after(SM.stunt_edits(EMPTY, ['jumps', 'bridges']));
    assert.deepEqual(COUNTIES.map((c) => v.get(k('uniquestuntscompleted', `stuntjump${c}countylocations`))), [55, 17, 13, 16, 29]);
    assert.deepEqual(COUNTIES.map((c) => v.get(k('uniquestuntscompleted', `underthebridge${c}countylocations`))), [67, 35, 32, 17, 51]);
    assert.equal(v.get(k('uniquestuntscompleted', 'stuntjumps')), 130);
    assert.ok(![...v.keys()].some((x) => x.startsWith(`${fl.h('stuntjumpchallengescompleted')},`)));
    assert.ok(![...v.entries()].some(([x, n]) => x.startsWith(`${fl.h('completionstate')},`) && n !== 1));
  });
  test('no best run is written', () => {
    const v = after(SM.stunt_edits(EMPTY, ['jumps', 'base', 'bridges'], { challenges: true, basePar: true }));
    const best = new Set(BEST_RUN.map((f) => String(fl.h(f))));
    assert.ok(![...v.keys()].some((x) => best.has(x.split(',')[0])));
  });
  test('challenges and par', () => {
    const v = after(SM.stunt_edits(EMPTY, ['jumps', 'base'], { challenges: true, basePar: true }));
    const states = [...v.entries()].filter(([x]) => x.startsWith(`${fl.h('completionstate')},`)).map(([, n]) => n);
    assert.deepEqual(new Set(states), new Set([3]));
    assert.equal(states.length, 130 + 25);
    assert.equal(v.get(k('stuntjumpchallengescompleted', 'stuntjumps')), 130);
    assert.deepEqual(COUNTIES.map((c) => v.get(k('stuntjumpchallengescompleted', `stuntjump${c}countylocations`))), [55, 17, 13, 16, 29]);
    assert.equal(v.get(k('partimescompleted', 'basejumps')), 25);
  });
  test('already complete gives nothing more', () => {
    const [txt] = savedit._apply_stats(EMPTY, SM.stunt_edits(EMPTY, ['jumps']));
    assert.deepEqual(SM.stunt_edits(txt, ['jumps']), []);
  });
  test('bad options', () => {
    for (const o of [{ derivedValues: true }, { challenge: true }, { challenges: 1 }, ['challenges']]) {
      assert.throws(() => SM.stunt_edits(EMPTY, ['jumps'], o), savedit.SaveError);
    }
  });
  test('done extra', () => {
    const g = Object.fromEntries(SM.stunts(EMPTY).groups.map((x) => [x.id, x]));
    assert.deepEqual([g.jumps.count, g.jumps.doneExtra], [130, 0]);
  });
});

// ---------------------------------------------------------------- the real saves (read only, in memory)
test('real saves: featured, stats_table and the stunts read', { skip: !realSaves().length && 'no real saves on this computer' }, () => {
  for (const { slot, jsav } of realSaves()) {
    const sec = SM.section(jsav, fl.STATS);
    const f = SM.featured(sec);
    assert.ok(f.length > 50, slot);
    for (const x of f) for (const e of x.entries) assert.ok(!savedit.is_protected(e.group, e.base, savedit.money_bases(savedit.stat_rows(sec)[1].base)), slot);
    if (has('gamelabels')) {
      const t = SM.stats_table(sec);
      assert.ok(t.groups.length > 3, slot);
      assert.ok(Object.keys(t.labels).length > 10, slot);
      assert.ok(t.protected[savedit.MONEY_GROUP].length >= 4, slot);
      JSON.stringify(t, (k2, v) => (typeof v === 'bigint' ? String(v) : v));
    }
    if (has('completiondata')) {
      const s = SM.stunts(sec);
      assert.equal(s.groups.length, 3, slot);
      const edits = SM.stunt_edits(sec, ['jumps', 'base', 'bridges']);
      const [txt] = savedit._apply_stats(sec, edits);
      assert.deepEqual(SM.stunt_edits(txt, ['jumps', 'base', 'bridges']), [], slot);
    }
  }
});
