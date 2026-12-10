// lib/sg/fencing.mjs: port of save-garage tests/test_fencing_unfenced.py, the sales apply on a synthetic save, and
// read-only / in-memory checks on the real saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../../lib/sg/fencing.mjs';
import * as checklist from '../../lib/sg/checklist.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as synth from './synth.mjs';
import { realSaves } from './real.mjs';

const ST = 'story000', LME = 'lifetimemoneyearned';
const hx = (n) => '0x' + fl.hexid(n);

// sold: {category qualifier: {owner: dollars}}; every other owner row is 0. trackers: [[id, score, base, qual]]
function save(sold = {}, trackers = [], fence = {}) {
  const owners = [ST, 'charlucia', 'charjason', ...Object.keys(F.FENCES)];
  let rows = [];
  for (const [q] of Object.values(F.LINES)) {
    rows = rows.concat(owners.map((o) => ['int64', LME, q, o, sold[q]?.[o] ?? 0]));
    rows.push(['float', 'totalprogressmade', q, ST, 0.0]);
  }
  rows = rows.concat(owners.map((o) => ['int64', LME, 'soldfence', o, fence[o] ?? 0]));
  rows = rows.concat([ST, 'charlucia', 'charjason'].map((o) => ['int64', LME, 0, o, 0]));
  rows = rows.concat([ST, 'charlucia', 'charjason'].map((o) => ['int64', LME, 'buckme', o, 0]));
  rows = rows.concat([ST, ...Object.keys(F.FENCES)].map((o) => ['int32', 'fenced', 'vehicle', o, 0]));
  rows.push(['float', 'totalprogressmade', 0, ST, 0.0]);
  const recs = trackers.map(([id, score, base, qual]) => ({ $type: 1423554252, [fl.key('challengeId')]: { $data: hx(id) }, [fl.key('isComplete')]: false,
    [fl.key('pSaveParam')]: { $type: 1, [fl.key('score')]: score, [fl.key('sourceId')]: { [fl.key('BaseId')]: { $data: hx(fl.joaat(base)) },
      [fl.key('ItemId')]: { $data: hx(qual ? fl.joaat(qual) : 0) }, [fl.key('Scope')]: { $data: hx(fl.joaat(ST)) } } } }));
  const chal = recs.length ? synth.code_section(0x3000010d, { [fl.key('savedChallengeSets')]: [{ [fl.key('challengeSetId')]: { $data: hx(0xd6d53427) }, [fl.key('savedChallenges')]: recs }] })
    : synth.empty_challenges();
  return synth.container([[fl.STATS, synth.stats_section(rows)], [0x3000010d, chal]]);
}
const line = (b, key) => F.read(b).lines.find((x) => x.key === key);

// ---- test_fencing_unfenced.py: issue #112's unedited autosave, 9 cars / $78,775 sold at Pay 'n' Spray
const PNS = { soldvehicles: { [ST]: 287010, charlucia: 154240, charjason: 132770, randy: 178195, moses: 30040 } };

test("PayNSpray: vehicles sold outside the fences agree", () => {
  const x = line(save(PNS), 'vehicles');
  assert.equal(x.charactersConsistent, true);
  assert.equal(x.fencesConsistent, true);
  assert.equal(x.notByFence, 78775);
});

test('PayNSpray: the checklist line is not flagged', () => {
  const b = save(PNS);
  const r = checklist.read(b, { fencing: F.read(b) });
  const ln = r.lines.find((x) => x.key === 'vehiclesfenced');
  assert.equal(ln.itemsAgree, true);
  assert.ok(!r.items.disagree.includes('vehiclesfenced'));
  assert.deepEqual(ln.itemsDetail, { byCharacter: true, byFence: true, notByFence: 78775 });
});

test('PayNSpray: fences above the total still disagree', () => {
  assert.equal(line(save({ soldvehicles: { ...PNS.soldvehicles, randy: 300000 } }), 'vehicles').fencesConsistent, false);
});

test('PayNSpray: other categories still need every dollar at a fence', () => {
  const drugs = { solddrugs: { [ST]: 70180, charlucia: 43460, charjason: 26720, tyrone: 46800 } };
  const x = line(save(drugs), 'narcotics');
  assert.equal(x.fencesConsistent, false);
  assert.equal(x.notByFence, 23380);
  drugs.solddrugs.yasmani = 23380;
  assert.equal(line(save(drugs), 'narcotics').fencesConsistent, true);
});

test('PayNSpray: a counter-only edit still disagrees', () => {
  assert.equal(line(save({ soldvehicles: { [ST]: 200000 } }), 'vehicles').charactersConsistent, false);   // story000 set, no character behind it
});

// ---- apply
test('apply: one sale per line worth what is missing, every earnings row, trackers and the 100% rows', () => {
  const b = save({ solddrugs: { [ST]: 1000, charlucia: 1000, dunk: 600, tyrone: 400 } },
    [[0x93c167e8, 1000, LME, 'soldfence'], [0x5428c585, 0, LME, 'soldvehicles'], [0x3333, 7, LME, 'soldjewelry']],
    { [ST]: 1000, charlucia: 1000, dunk: 600, tyrone: 400 });
  const [out, log] = F.apply(b, { character: 'jason', fences: { vehicles: 'moses' } });
  const sales = log.filter((x) => x.what === 'sale');
  assert.deepEqual(sales.map((x) => [x.line, x.amount, x.fence, x.character]),
    [['narcotics', 99000, 'dunk', 'jason'], ['jewelry', 100000, 'yasmani', 'jason'], ['markedbills', 250000, 'yasmani', 'jason'], ['vehicles', 200000, 'moses', 'jason']]);
  const r = F.read(out);
  assert.ok(r.lines.every((x) => x.done && x.charactersConsistent && x.fencesConsistent && x.percentConsistent));
  assert.deepEqual([r.soldfence.value, r.soldfence.consistent], [650000, true]);
  assert.deepEqual([r.earned.total, r.earned.jason, r.earned.buckme, r.earned.buckmeJason], [649000, 649000, 649000, 649000]);
  assert.equal(r.vehiclesFencedCount, 1);
  const st = synth.stats_of(out);
  assert.deepEqual([st.value('fenced', 'vehicle', 'moses'), st.value(LME, 'soldfence', 'yasmani'), st.value(LME, 'soldfence', 'charjason')], [1, 350000, 649000]);
  assert.ok(Math.abs(st.value(...checklist.OVERALL) - checklist.overall(st)) <= 2e-6);
  assert.deepEqual(r.trackers.map((x) => [x.challenge, x.row, x.score]),
    [['93c167e8', 'soldfence', '650000'], ['5428c585', 'soldvehicles', '200000'], ['00003333', 'soldjewelry', '7']]);
  assert.deepEqual(log.filter((x) => x.what === 'tracker_kept').map((x) => x.challenge), ['00003333']);
  const [again, log2] = F.apply(out, {});
  assert.equal(again, out);
  assert.deepEqual(log2, []);
});

test('apply: the default fence is the best buyer so far; refusals', () => {
  const st = synth.stats_of(save({ soldjewelry: { tyrone: 5, brian: 9 } }));
  assert.equal(F._default_fence(st, 'jewelry'), 'brian');
  assert.equal(F._default_fence(st, 'narcotics'), 'tyrone');
  const b = save();
  assert.throws(() => F.apply(b, { lines: ['coins'] }), (e) => e.code === 'unknown_line');
  assert.throws(() => F.apply(b, { lines: 'narcotics' }), (e) => e.code === 'unknown_line');
  assert.throws(() => F.apply(b, { character: 'pete' }), (e) => e.code === 'bad_request');
  assert.throws(() => F.apply(b, { fences: { coins: 'dunk' } }), (e) => e.code === 'bad_request');
  assert.throws(() => F.apply(b, { fences: { vehicles: 'dunk' } }), (e) => e.code === 'unknown_fence');
  assert.throws(() => F.apply_sales(b, [['narcotics', 1.5, 'lucia', 'dunk']]), (e) => e.code === 'bad_value');
  assert.throws(() => F.apply_sales(b, [['narcotics', 10, 'pete', 'dunk']]), (e) => e.code === 'bad_request');
  assert.deepEqual(F.apply_sales(b, []), [b, []]);
  const [one] = F.apply(b, { lines: ['jewelry'] });
  assert.deepEqual(F.read(one).possible, ['narcotics', 'markedbills', 'vehicles']);
});

// ---- real saves, in memory
const skip = !realSaves().length && 'no real saves on this computer';
test('real saves: read agrees, and apply changes only the stats and challenges sections', { skip }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = F.read(jsav);
    for (const x of r.lines) assert.ok(x.charactersConsistent && x.fencesConsistent, `${slot} ${x.key}`);
    assert.doesNotThrow(() => JSON.stringify(r), slot);
    const [out, log] = F.apply(jsav, {});
    const a = synth.sections(jsav), o = synth.sections(out);
    for (const k of Object.keys(a)) {
      JSON.parse(o[k]);
      if (![fl.STATS, 0x3000010d].includes(Number(k))) assert.equal(o[k], a[k], `${slot} ${k}`);
    }
    assert.equal(synth.stats_skeleton(o[fl.STATS]), synth.stats_skeleton(a[fl.STATS]), slot);
    const r2 = F.read(out);
    assert.ok(r2.lines.every((x) => x.done && x.charactersConsistent && x.fencesConsistent), slot);
    assert.ok(log.some((x) => x.what === 'sale'), slot);
    assert.equal(F.apply(out, {})[0], out, slot);
  }
});
