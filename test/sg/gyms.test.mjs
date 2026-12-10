// lib/sg/gyms.mjs on a small synthetic save and on the real saves (when there are any).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../../lib/sg/gyms.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as synth from './synth.mjs';
import { realSaves } from './real.mjs';

const J = money.joaat, HIGH = 0x5eed0001n, SP = (HIGH << 32n) | 1n;

function inventory(n, extra = []) {   // sp_player, the character row, then extra [item, slot, qty] rows under sp_player
  const root = (HIGH << 32n) | BigInt(10 + n);
  const rows = [[SP, 0, J('sp_player'), J('slotid_none'), 1], [root, 0, J('character'), J(`slotid_character_${n}`), 1]];
  extra.forEach(([item, slot, qty], k) => rows.push([(HIGH << 32n) | BigInt(100 + 50 * n + k), 0, item, slot, qty]));
  return {
    [money.K_MAIN]: { [money.K_GUID]: synth.col('int64_array', rows.map((r) => r[0])), [money.K_PARENT]: synth.col('int_array', rows.map((r) => r[1])),
      [money.K_ITEM]: synth.col('int_array', rows.map((r) => r[2])), [money.K_SLOT]: synth.col('int_array', rows.map((r) => r[3])),
      [money.K_QTY]: synth.col('int64_array', rows.map((r) => r[4])), [money.K_FLAG]: rows.map(() => false) },
    [money.K_ITEMS]: synth.col('int_array', rows.map((_, r) => (r << 4) | 1)), [money.K_PARENTS]: synth.col('int64_array', [SP]),
  };
}
function save(owned = [], counter = owned.length) {
  const inv = synth.code_section(fl.INVENTORY, { '$0x789bdd41': [inventory(0, owned.map((g) => [G.ITEM[g], G.SLOT_DOCUMENT, 1])), inventory(1)] });
  const st = synth.stats_section([['u8', 'gymmembershipowned', 0, 'story000', counter], ['bool', 'gymused', 'ajax', 'story000', owned.includes('ajax')]]);
  return synth.container([[fl.INVENTORY, inv], [fl.STATS, st]]);
}

test('reads owned memberships and the counter', () => {
  const r = G.read(save(['ajax']));
  assert.equal(r.owned, 1);
  assert.equal(r.counter.value, 1);
  assert.ok(r.counter.consistent);
  assert.deepEqual(r.possible, G.GYMS.slice(1).map((g) => g[0]));
  assert.equal(r.gyms[0].usedGym, true);
});

test('adds every missing membership under sp_player and raises the counter', () => {
  const [b, log] = G.apply(save(['ajax']), { gyms: 'all' });
  assert.equal(log.filter((x) => x.what === 'gym_membership').length, 7);
  const r = G.read(b);
  assert.equal(r.owned, 8);
  assert.equal(r.counter.value, 8);
  const v = money._inventory(new fl.Save(b).text(fl.INVENTORY), 0);
  const added = v.item.map((x) => x >>> 0).filter((x) => Object.values(G.ITEM).includes(x));
  assert.equal(added.length, 8);
  for (let r2 = 0; r2 < v.guid.length; r2++) if (Object.values(G.ITEM).includes(v.item[r2] >>> 0)) assert.equal(v.parents[v.parent[r2]], v.guid[0]);
  assert.equal(new Set(v.guid.map(String)).size, v.guid.length);
});

test('nothing to add leaves the save as it was', () => {
  const b = save(G.GYMS.map((g) => g[0]));
  const [out, log] = G.apply(b, { gyms: 'all' });
  assert.equal(out, b);
  assert.deepEqual(log, []);
});

test('unknown gym refused', () => {
  assert.throws(() => G.apply(save(), { gyms: ['nope'] }), (e) => e.code === 'unknown_gym');
});

test('real saves: read, add all, read again', { skip: !realSaves().length && 'no real saves on this computer' }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = G.read(jsav);
    const [b] = G.apply(jsav, { gyms: 'all' });
    const r2 = G.read(b);
    assert.equal(r2.owned, 8, slot);
    assert.equal(r2.counter.value, r.counter.value + (8 - r.owned), slot);
    // only the inventory and stats sections changed
    const s0 = synth.sections(jsav), s1 = synth.sections(b);
    for (const h of Object.keys(s0)) if (Number(h) !== fl.INVENTORY && Number(h) !== fl.STATS) assert.equal(s1[h], s0[h], `${slot} section ${Number(h).toString(16)}`);
  }
});
