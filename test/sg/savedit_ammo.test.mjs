// savedit.py's ammo and featured-stats parts (lib/sg/savedit_ammo.mjs): the ammo part of NotHGM/save-garage
// tests/test_edit_order.py and the StatsMax part of tests/test_trophy_awards.py (GPL-3.0, with the additional terms in
// NOTICE), on synthetic saves only. savedit.apply's ammo and stats parts are savedit_ammo._apply_ammo and
// savedit._apply_stats on their section here; the edit-order checks that mix money and ammo wait for savedit.apply.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as savedit from '../../lib/sg/savedit.mjs';
import * as SA from '../../lib/sg/savedit_ammo.mjs';
import { dumps } from '../../lib/sg/py.mjs';
import * as synth from './synth.mjs';
import { gtest, needs, sapply } from './gunsave.mjs';

// ---- test_edit_order.py
// ---- test_edit_order.py's ammo edit (the money edits it orders against the ammo edit are Savit's lib/money.mjs and
// savedit.apply's, outside this port)
const AMMO = M.joaat('ammo_pistol'), SLOT_AMMO = M.joaat('slotid_ammo');
const col = (kind, vals) => ({ $content: kind, $data: [...vals] });

// Lucia: her cash, then her pistol ammo
function orderSave({ cash = 5000, ammo = 50 } = {}) {
  const J = M.joaat;
  const rows = [[100, 0, J('sp_player'), J('slotid_none'), 1], [202, 0, M.MONEY_CAT, M.CASH_SLOT, cash], [203, 0, AMMO, SLOT_AMMO, ammo]];
  const inv = { [M.K_MAIN]: { [M.K_GUID]: col('int64_array', rows.map((r) => r[0])), [M.K_PARENT]: col('int_array', rows.map((r) => r[1])),
    [M.K_ITEM]: col('int_array', rows.map((r) => r[2])), [M.K_SLOT]: col('int_array', rows.map((r) => r[3])),
    [M.K_QTY]: col('int64_array', rows.map((r) => r[4])), [M.K_FLAG]: rows.map(() => false) },
  [M.K_ITEMS]: col('int_array', rows.map((_, k) => (k << 4) | 1)), [M.K_PARENTS]: col('int64_array', [100]) };
  const inv_txt = dumps({ '$0x7a47cb05': { '$0xd3f59a5e': { '$0x789bdd41': [inv] } } });
  const stats = [[M.STAT_CASH, 1, cash]];
  const group = { '$0x92f37a48': col('int_array', stats.map((s) => s[0])), '$0x4d20ff5b': col('int_array', stats.map(() => 0)),
    '$0x46be9d78': col('int_array', stats.map((s) => s[1])), '$0x450ce2f0': col('int64_array', stats.map((s) => s[2])) };
  const st_txt = dumps({ '$0x7a47cb05': { '$0x0635cbd9': { '$0x97232209': group } } });
  return synth.container([[M.SEC_INV, inv_txt], [M.SEC_STAT, st_txt]]);
}
const ammoRows = (b) => SA.ammo(synth.sections(b)[M.SEC_INV]);
// savedit.apply's ammo part: _apply_ammo on the inventory section
function applyAmmo(b, changes) {
  const s = new fl.Save(b);
  const [t, log] = SA._apply_ammo(s.text(M.SEC_INV), changes);
  s.set_text(M.SEC_INV, t);
  return [s.build(), log];
}

test('ammo alone (edit order)', () => {
  const b = orderSave();
  const a = ammoRows(b)[0];
  assert.deepEqual([a.inv, a.type, a.value, a.full, a.max], [0, 'pistol', 50, SA.AMMO_FULL.pistol, SA.AMMO_FULL.pistol]);   // a full load is the most
  const [out, log] = applyAmmo(b, [{ inv: 0, idx: a.idx, value: a.value, newValue: 80 }]);
  assert.equal(ammoRows(out)[0].value, 80);
  assert.deepEqual(log.map((x) => x.what), ['ammo']);
  // every other byte as it was (the cash row too): only the quantity's digits
  const t0 = synth.sections(b)[M.SEC_INV], t1 = synth.sections(out)[M.SEC_INV];
  assert.equal(t1.replace(',80]', ',50]'), t0);
  assert.equal(synth.sections(out)[M.SEC_STAT], synth.sections(b)[M.SEC_STAT]);
});

test('ammo refusals: a stale row, a value out of range', () => {
  const b = orderSave();
  const a = ammoRows(b)[0];
  const err = (fn) => { try { fn(); } catch (e) { return e.code ?? e.message; } return null; };
  assert.equal(err(() => applyAmmo(b, [{ inv: 0, idx: a.idx, value: 49, newValue: 80 }])), 'stale_item');
  assert.equal(err(() => applyAmmo(b, [{ inv: 0, idx: a.idx, value: 50, newValue: SA.AMMO_MAX + 1 }])), 'out_of_range');
  assert.equal(err(() => applyAmmo(b, [{ inv: 0, idx: a.idx, value: 50, newValue: 'x' }])), 'bad_value');
});

// test_edit_order.py's test_ammo_alone, and its cash-and-ammo order with Savit's own money edit ({kind, character, to})
gtest('ammo alone through savedit.apply leaves the cash', needs('savedit.apply'), async () => {
  const b = orderSave();
  const a = ammoRows(b)[0];
  const [out, log] = await sapply(b, { ammo: [{ inv: 0, idx: a.idx, value: a.value, newValue: 80 }] });
  assert.equal(ammoRows(out)[0].value, 80);
  assert.deepEqual(log.map((e) => e.what), ['ammo']);
  const { scan } = await import('../../lib/money.mjs');
  const s = new fl.Save(out), cash = scan((id) => (s.has(id) ? s.text(id) : null)).items.find((x) => x.kind === 'cash');
  assert.equal(cash.value, 5000);
});
gtest('cash and ammo in one edit: money first, then ammo', needs('savedit.apply'), async () => {
  const b = orderSave();
  const a = ammoRows(b)[0];
  const { scan } = await import('../../lib/money.mjs');
  const s0 = new fl.Save(b), wallet = scan((id) => (s0.has(id) ? s0.text(id) : null)).items.find((x) => x.kind === 'cash');
  assert.equal(wallet.value, 5000);
  const [out, log] = await sapply(b, { money: [{ kind: 'cash', character: wallet.character, to: 6000 }], ammo: [{ inv: 0, idx: a.idx, value: a.value, newValue: 80 }] });
  assert.equal(ammoRows(out)[0].value, 80);
  const s = new fl.Save(out), cash = scan((id) => (s.has(id) ? s.text(id) : null)).items.find((x) => x.kind === 'cash');
  assert.equal(cash.value, 6000);
  const order = log.map((e) => e.what).filter((w) => w === 'money' || w === 'ammo');
  assert.deepEqual([...new Set(order)], ['money', 'ammo']);
});

// ---- test_trophy_awards.py StatsMax: the Stats tab's Max all, through the ordinary stats edit
function plan(b) {
  const out = [];
  for (const f of SA.featured(SA.section(b, fl.STATS))) {
    if (f.category === 'progress' || f.max === null) continue;
    for (const e of f.entries) {
      if (e.type === 'bool' || (e.owner === 0 && f.entries.some((y) => y.owner !== 0)) || e.value >= f.max) continue;
      out.push({ group: e.group, row: e.row, base: e.base, qual: e.qual, owner: e.owner, value: e.value, newValue: f.max, label: f.label });
    }
  }
  return out;
}
// savedit.apply's stats part: _apply_stats on the stats section
function applyStats(b, changes) {
  const s = new fl.Save(b);
  const [t, log] = savedit._apply_stats(s.text(fl.STATS), changes);
  s.set_text(fl.STATS, t);
  return [s.build(), log];
}

test('Max all raises to the limit and keeps totals in step', () => {
  const b = synth.container([[fl.STATS, synth.stats_section([0, 1, 2].map((o) => ['int32', 'numworkoutscompleted', 0, o, 0]))]]);
  const before = Object.fromEntries(SA.featured(SA.section(b, fl.STATS)).map((f) => [f.id, f]));
  assert.ok('workouts' in before);
  const ch = plan(b);
  assert.deepEqual(new Set(ch.map((c) => c.label)), new Set(['Workouts completed']));
  assert.deepEqual(ch.map((c) => c.owner).sort(), [1, 2]);       // the total follows by itself
  const [out] = applyStats(b, ch);
  const after = SA.featured(SA.section(out, fl.STATS)).find((f) => f.id === 'workouts');
  const vals = Object.fromEntries(after.entries.map((e) => [e.owner, e.value]));
  assert.deepEqual(vals, { 0: 2 * after.max, 1: after.max, 2: after.max });
  assert.deepEqual(plan(out), []);                                // nothing left to raise
});

test('Max all never lowers', () => {
  const b = synth.container([[fl.STATS, synth.stats_section([['int32', 'numworkoutscompleted', 0, 0, 3000000],
    ['int32', 'numworkoutscompleted', 0, 1, 1000000], ['int32', 'numworkoutscompleted', 0, 2, 2000000]])]]);
  assert.deepEqual(plan(b), []);
});

test('the limits fit their type', () => {
  for (const spec of SA.FEATURED) {
    const [cap] = SA.SPEC_MAX[spec.id] ?? [SA.DEFAULT_MAX[spec.unit] ?? null, ''];
    if (cap === null) continue;
    for (const t of ['int32', 'u32', 'int64', 'float']) {         // int16 / u8: only counters under 127 / 32767, checked on real saves
      assert.ok(cap <= savedit.TYPE_RANGE[t][1], `${spec.id} ${t}`);
    }
  }
});

test('the featured stats: 91, one id each', () => {
  assert.equal(SA.FEATURED.length, 91);
  assert.equal(new Set(SA.FEATURED.map((s) => s.id)).size, SA.FEATURED.length);
});
