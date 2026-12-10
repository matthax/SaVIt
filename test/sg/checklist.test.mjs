// lib/sg/checklist.mjs: ports of save-garage tests/test_checklist_items.py and test_checklist_optional.py, the checklist
// parts of test_trophies.py, apply() on a synthetic save, and a read-only check on the real saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as checklist from '../../lib/sg/checklist.mjs';
import * as tasks from '../../lib/sg/tasks.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as synth from './synth.mjs';
import { realSaves } from './real.mjs';

const ST = 'story000';
const has = (m) => fs.existsSync(new URL(`../../lib/sg/${m}.mjs`, import.meta.url));

function save(pct = {}, counters = {}, extra = []) {
  const rows = checklist.LINES.map((ln) => ['float', 'totalprogressmade', ln.qual, ST, pct[ln.key] ?? 0.0]);
  rows.push(['float', 'totalprogressmade', 0, ST, 0.0]);
  const done = new Set();
  for (const ln of checklist.LINES) {
    if (ln.counter && !done.has(JSON.stringify(ln.counter))) {
      done.add(JSON.stringify(ln.counter));
      const [b, q, o] = ln.counter;
      rows.push(['int32', b, q, o, counters[ln.key] ?? 0]);
    }
  }
  return synth.container([[fl.STATS, synth.stats_section(rows.concat(extra))]]);
}

// module results as the readers return them (only the fields the checks read), all in agreement
function parts(over = {}) {
  const rob = ['bankjobs', 'paydayloans', 'smashngrabs', 'stickups', 'vaults', 'convenience']
    .map((key) => ({ key, value: 0, typesMin: 0, typesMax: 0, locationsConsistent: true, itemsAgree: true }));
  const act = ['videogames', 'races', 'racechallenges', 'shootingranges', 'pool', 'minigolf', 'drones']
    .map((key) => ({ key, counter: 0, done: 0, consistent: true }));
  act.push({ key: 'bret', counter: 0, done: 0, animalsSold: 0, consistent: true });
  return {
    story: 0,
    tasks: { counter: { value: 0, records: 0, consistent: true } },
    gangs: { sectionsInSync: true, allGangs: { countersMatchLocations: true }, gangs: [{ countersMatchLocations: true }], locations: [] },
    robberies: { lines: rob },
    fencing: { lines: ['narcotics', 'jewelry', 'markedbills', 'vehicles'].map((key) => ({ key, charactersConsistent: true, fencesConsistent: true })) },
    collectibles: { categories: [{ key: 'kenton', counter: 0, treasures: { found: 0, returned: 0 }, doubloonPickupsOcio: { doubloons: 0 } },
      { key: 'underwater', family146Found: 0 }],
    lines: { magazines: { identifiedFound: 0 }, styles: { identifiedFound: 0 } }, tables: { unidentifiedFound: 0 } },
    activities: { meditation: { done: 0, counters: { unique: 0, consistent: true } } },
    activities2: { lines: act },
    hoops: { scored: 0, counters: { scored: { all: 0, consistent: true } } },
    stunts: { uniqueTotal: 0, groups: [{ done: 0 }] },
    challenges: { done: 0, counter: { value: 0, consistent: true }, categories: [{ consistent: true }] },
    vehicles: { pagesConsistent: true, pages: [] },
    compendium: { counters: Object.fromEntries(['animals', 'weapons'].map((g) => [g, { studied: 0, standard: 0, listedCounting: 0, listed: 0, consistent: true }])) },
    ...over,
  };
}
const lines = (r) => Object.fromEntries(r.lines.map((x) => [x.key, x]));

// ---- test_checklist_items.py
test('ItemsAgree: everything in step', () => {
  const r = checklist.read(save(), parts());
  const ln = lines(r);
  const noReader = ['cardsets', 'waink', 'flamingos_or_playlists_1', 'flamingos_or_playlists_2'];
  assert.deepEqual(new Set(r.items.unknown), new Set(noReader));
  assert.deepEqual(r.items.disagree, []);
  assert.equal(r.items.agree, checklist.LINES.length - noReader.length);
  assert.deepEqual([ln.bankjobs.itemsAgree, ln.bankjobs.itemsSource], [true, 'robberies']);
  assert.equal(ln.story.itemsSource, 'tasks');
  assert.equal(ln.cardsets.itemsAgree, null);
});

test('ItemsAgree: lines set without their items', () => {
  const p = parts();
  Object.assign(p.robberies.lines[0], { value: 22, typesMin: 2, typesMax: 2, itemsAgree: false });
  p.stunts = { uniqueTotal: 397, groups: [{ done: 34 }] };
  Object.assign(p.activities2.lines.find((x) => x.key === 'bret'), { done: 15, animalsSold: 7 });   // 15 decks need 45 animals sold to Bret
  Object.assign(p.collectibles.categories[0], { counter: 6 });                                       // 6 Kenton sets with no treasure found
  const r = checklist.read(save({ underwater: 100.0 }), p);                                          // 33 / 33 with no discovery found
  assert.deepEqual([...r.items.disagree].sort(), ['bankjobs', 'bret', 'kenton', 'stunts', 'underwater']);
  const ln = lines(r);
  assert.equal(ln.bankjobs.itemsDetail.typesMin, 2);
  assert.deepEqual(ln.stunts.itemsDetail, { counter: 397, completed: 34 });
});

test('ItemsAgree: completed Kenton sets are backed by their items', () => {
  const p = parts();
  Object.assign(p.collectibles.categories[0], { counter: 6, treasures: { found: 30, returned: 30 }, doubloonPickupsOcio: { doubloons: 10 } });
  assert.equal(lines(checklist.read(save(), p)).kenton.itemsAgree, true);
});

test('ItemsAgree: the optional counter may lag but not lead', () => {
  const lag = parts({ tasks: { counter: { value: 0, records: 1, consistent: false } } });   // the game recounts later
  assert.equal(lines(checklist.read(save(), lag)).optionaltasks.itemsAgree, true);
  const lead = parts({ tasks: { counter: { value: 97, records: 94, consistent: false } } });
  assert.equal(lines(checklist.read(save(), lead)).optionaltasks.itemsAgree, false);
});

test('ItemsAgree: the story percentage from the records', () => {
  assert.equal(lines(checklist.read(save({ story: 17.82 }), parts({ story: 18 }))).story.itemsAgree, true);
  assert.equal(lines(checklist.read(save({ story: 100.0 }), parts({ story: 18 }))).story.itemsAgree, false);
});

test('ItemsAgree: a part that failed cannot tell', () => {
  const ln = lines(checklist.read(save(), parts({ gangs: null, robberies: null })));
  for (const k of ['gangs', 'bankjobs', 'vaults']) assert.equal(ln[k].itemsAgree, null, k);
});

test('ItemsAgree: a part result missing a field leaves the line unknown', () => {
  const ln = lines(checklist.read(save(), parts({ hoops: { scored: 0 } })));
  assert.equal(ln.hoops.itemsAgree, null);
  assert.equal(ln.hoops.itemsSource, null);
});

test('ItemsAgree: items off', () => {
  const r = checklist.read(save(), null, false);
  assert.ok(!('items' in r));
  assert.ok(!('itemsAgree' in r.lines[0]));
});

test('ItemsAgree: parts it reads itself on a stats-only save leave lines unknown', () => {
  const r = checklist.read(save());          // the parts that need other sections fail: their lines can't be told
  const ln = lines(r);
  for (const k of ['story', 'optionaltasks', 'bankjobs', 'meditation', 'hoops', 'challenges', 'weapons']) assert.equal(ln[k].itemsAgree, null, k);
});

// ---- test_checklist_optional.py
const bits = (x) => { const b = Buffer.alloc(4); b.writeFloatLE(x); return b.readUInt32LE(); };

test('OptionalTasks: the values the game wrote', () => {
  for (const [n, stored] of [[22, 21.780001], [56, 55.440002], [58, 57.419998], [75, 74.25], [91, 90.090004], [94, 93.059998]]) {
    assert.equal(bits(checklist.percent_for('optionaltasks', n)), bits(stored), String(n));
  }
  assert.notEqual(bits(fl.f32(58 * fl.f32(0.99))), bits(57.419998));
});

test('OptionalTasks: the same as the tasks line', () => {
  for (let n = 0; n < 400; n++) assert.equal(checklist.percent_for('optionaltasks', n), tasks.percent_for(n), String(n));
});

test('OptionalTasks: a hundred needs 102', () => {
  assert.equal(checklist.percent_for('optionaltasks', 100), 99.0);
  assert.equal(bits(checklist.percent_for('optionaltasks', 101)), bits(99.99));     // not rounded up to 100
  assert.equal(checklist.percent_for('optionaltasks', 102), 100.0);
  assert.equal(checklist.percent_for('optionaltasks', 205), 100.0);
});

test('OptionalTasks: other lines as before', () => {
  assert.equal(checklist.percent_for('challenges', 13), fl.pct32(13, 70));
});

// ---- read / apply
test('read: 35 lines in screen order with value, shown cap and rows', () => {
  assert.equal(checklist.LINES.length, 35);
  assert.equal(checklist.LINES.reduce((n, ln) => n + ln.weight, 0), 100);
  const r = checklist.read(save({ weapons: 100.0, challenges: fl.pct32(13, 70) }, { weapons: 54, challenges: 13 }), null, false);
  const ln = lines(r);
  assert.deepEqual([ln.weapons.value, ln.weapons.shown, ln.weapons.of, ln.weapons.done], [54, 50, 50, true]);
  assert.equal(ln.weapons.counterRow, 'studied.8dc8c123/story000');
  assert.equal(ln.challenges.percentRow, 'totalprogressmade.challengescompleted/story000');
  assert.equal(ln.challenges.counterRow, 'challengescompleted.-/story000');
  assert.equal(ln.challenges.counterMatchesPercent, true);
  assert.equal(ln.underwater.source, 'percent');
  assert.equal(ln.underwater.percentRow, 'totalprogressmade.3c1ff692/story000');
  assert.equal(r.overall.stored, 0);
  assert.equal(r.overall.consistent, false);
  assert.ok(r.possible.includes('hoops') && !r.possible.includes('weapons'));
  assert.doesNotThrow(() => JSON.stringify(r));
});

test('read: a percentage line without a counter rounds half to even', () => {
  // 22 of 30 magazines: 73.333336 -> 22; 2.5 of 5 (50%) -> round(2.5) = 2 as Python's round
  const ln = lines(checklist.read(save({ magazines: fl.pct32(22, 30), styles: 50.0 }), null, false));
  assert.equal(ln.magazines.value, 22);
  assert.equal(ln.styles.value, 35);
});

test('overall: weighted float32 sum in screen order', () => {
  const all = Object.fromEntries(checklist.LINES.map((ln) => [ln.key, 100.0]));
  assert.ok(Math.abs(checklist.overall_of(all) - 100.0) < 1e-3);
  assert.equal(checklist.overall_of({ story: 100.0 }), 50.0);
  assert.equal(checklist.overall_of({ optionaltasks: 99.0 }), fl.f32(fl.f32(0.06) * 99.0));
});

test('apply: recomputes the overall figure, and a second run changes nothing', () => {
  const b = save({ story: 100.0, gangs: 100.0 });
  const [out, log] = checklist.apply(b);
  assert.equal(log.length, 1);
  const st = synth.stats_of(out);
  assert.equal(st.value(...checklist.OVERALL), checklist.overall(st));
  assert.equal(st.value(...checklist.OVERALL), fl.f32(50 + fl.f32(fl.f32(0.03) * 100)));
  const [again, log2] = checklist.apply(out, { overall: 'recompute' });
  assert.equal(again, out);
  assert.deepEqual(log2, []);
  assert.throws(() => checklist.apply(b, { overall: 'set' }), (e) => e.code === 'bad_request');
  const none = synth.container([[fl.STATS, synth.stats_section([['int32', 'sidetaskscompleted', 0, ST, 0]])]]);
  assert.throws(() => checklist.apply(none), (e) => e.code === 'layout_changed');
});

test('refresh_overall: null when the row is missing, [old, new] otherwise', () => {
  const st = synth.stats_of(save({ story: 50.0 }));
  assert.deepEqual(checklist.refresh_overall(st), [0, 25.0]);
  const none = synth.stats_of(synth.container([[fl.STATS, synth.stats_section([['int32', 'sidetaskscompleted', 0, ST, 0]])]]));
  assert.equal(checklist.refresh_overall(none), null);
});

// ---- the checklist parts of test_trophies.py (trophydata is agent D's)
test('Trophies: every settable line trophy maps to a completable checklist line', { todo: !has('trophydata') && 'needs trophydata' }, async () => {
  const trophydata = await import('../../lib/sg/trophydata.mjs');
  for (const t of trophydata.TROPHIES) {
    if (!t.back || t.back[0] !== 'line') continue;
    const key = t.back[1];
    assert.ok(key in checklist.BY_KEY, t.id);
    assert.ok(['a', 'done', 'partial'].includes(checklist.BY_KEY[key].grade), `${t.id} ${key}`);
    assert.ok(checklist.BY_KEY[key].module, t.id);
    assert.notEqual(key, 'cardsets', t.id);
  }
});

test('Trophies: line state tracks the counter', { todo: !has('trophydata') && 'needs trophydata' }, async () => {
  const trophydata = await import('../../lib/sg/trophydata.mjs');
  const by = (r) => Object.fromEntries(r.trophies.map((x) => [x.id, x]));
  assert.equal(by(trophydata.read(save()))['one_last_thing'].state, 'none');                 // 50 challenges, counter 0
  const hi = by(trophydata.read(save({}, { challenges: 99, vaults: 8 })));
  assert.equal(hi['one_last_thing'].state, 'done');
  assert.equal(hi['maximum_withdrawal'].state, 'done');                                     // 5 vaults, counter 8
});

// ---- real saves: read only, and apply in memory
test('real saves: read, and apply changes only the overall row', { skip: !realSaves().length && 'no real saves on this computer' }, () => {
  for (const { slot, jsav: raw } of realSaves()) {
    const r = checklist.read(raw);
    assert.equal(r.lines.length, 35, slot);
    assert.doesNotThrow(() => JSON.stringify(r), slot);
    assert.equal(r.items.agree + r.items.disagree.length + r.items.unknown.length, 35, slot);
    const [out, log] = checklist.apply(raw);
    const a = synth.sections(raw), o = synth.sections(out);
    for (const k of Object.keys(a)) {
      JSON.parse(o[k]);
      if (Number(k) !== fl.STATS) assert.equal(o[k], a[k], `${slot} ${k}`);
    }
    if (log.length) {
      assert.equal(log.length, 1, slot);
      assert.equal(synth.stats_skeleton(o[fl.STATS]), synth.stats_skeleton(a[fl.STATS]), slot);
    } else assert.equal(out, raw, slot);
    const st = synth.stats_of(out);
    assert.ok(Math.abs(st.value(...checklist.OVERALL) - checklist.overall(st)) <= 2e-6, slot);     // written with 6 decimals
    assert.equal(checklist.apply(out)[0], out, slot);
  }
});
