// Port of NotHGM/save-garage tests/test_storyfixes.py (GPL-3.0, with the additional terms in NOTICE): "Raul won't call
// Lucia (Chapter 4)" moves flow step 0x377F9929 from FlowNodeSaveData back to FlowCommandSaveData {Id, ActivationCount
// 1, TriggeredResults 0}, only in Chapter 4 after Heavy Lifting, without Making Gainz, with that step a FlowNode. Every
// other section, flow record and byte of ScriptFlow outside the two lists stays. The real-save cases aren't here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as socialposts from '../../lib/sg/socialposts.mjs';
import * as F from '../../lib/sg/storyfixes.mjs';
import * as A from '../../lib/sg/apply.mjs';
import * as synth from './synth.mjs';
import { loads, u32 } from '../../lib/sg/py.mjs';
import { FLOW_CH, FLOW_DONE, sid as s32 } from './socialsynth.mjs';

const RAUL = 0x377f9929;                                         // 931109161
const HEAVY = F.HEAVY_LIFTING, PHOTO = F.PHOTO_SHOOT, GAINZ = F.MAKING_GAINZ;
const hx = fl.hexid;

function flow_section(cmds, nodes, flow_version = 4099) {
  const c = cmds.map(([i, a, r]) => [s32(i), a, r]).sort((x, y) => x[0] - y[0]).map(([i, a, r]) => `{"$0xe30a73b2":${i},"$0xfd24cf9c":${a},"$0x7c27f103":${r}}`).join(',');
  const n = nodes.map(s32).sort((x, y) => x - y).map((i) => `{"$0xe30a73b2":${i}}`).join(',');
  const state = `{"$0x53149a19":${flow_version},"$0xe30a73b2":1532948478,"$0xacec22be":0,"$0x8ef931f5":true,"$0x35500787":false,"$0x0b7eba0f":0}`;
  const rest = '"$0xab5cbcd4":[{"$0xa809de4f":0,"$0x0ecd6383":0,"$0x0ca56c64":0}],'
    + '"$0x7abacb52":[{"$0xa809de4f":0,"$0x0ecd6383":0,"$0x58b8514d":0,"$0x4c968e5e":false}],'
    + '"$0x93206268":[{"$0x7ba4461c":{"$data":"e9c8ff73-bac1-4ab1-9112-9bf353d531ab"}}]';
  return `{"$0x24d043f2":{"$0xd9851844":{"$0x45a134ec":{"$0xb1c573d9":{"$0x34a340f1":${state},"$0xaabfe8db":[${c}],"$0xe528edb8":[${n}],${rest}},"$0xd0b8cea6":[]}}}}`;
}
function tags_section(cur, done) {
  const tags = [...(cur ? [FLOW_CH.get(cur)] : []), ...Array.from({ length: done }, (_, i) => FLOW_DONE.get(i + 1)), 0x12345678];
  return `{"$0x7a47cb05":{"$0x8496351d":{"$0x87fcfc4b":[${tags.map((t) => `{"$0x964561c1":{"$data":"0x${hx(t)}"},"$0xc4a17a2d":0,"$0x75ccd129":0}`).join(',')}]}}}`;
}
const completion_section = (ids) => `{"$0x24d043f2":{"$0x5299e475":{"$0x45a134ec":{"$0x7ed0c5af":[${[...ids].sort((a, z) => s32(a) - s32(z)).map((i) => `{"$0xea0ddfb4":{"$data":"0x${hx(i)}"},"$0x56a4ee91":1}`).join(',')}]}}}}`;

const BASE_CMDS = [[0x80c53aad, 1, 0], [0x377f0001, 3, 0], [0x37800000, 1, 136], [0x7fff0000, 1, 8]];
const BASE_NODES = [0x80000001, 0x00000005, 0x377f9000, 0x37a79549, 0x7ffffff0];
function save({ cmds = BASE_CMDS, nodes = [...BASE_NODES, RAUL], ch = [4, 3], records = [HEAVY, PHOTO, 0x0aabbf63] } = {}) {
  return synth.container([[fl.STATS, synth.stats_section([['int32', 'numworkoutscompleted', 0, 'story000', 3]])],
    [socialposts.SEC_TAGS, tags_section(...ch)], [F.SEC, flow_section(cmds, nodes)], [socialposts.SEC_COMPLETION, completion_section(records)]]);
}
function lists(b) {
  const d = loads(new fl.Save(b).text(F.SEC))[F.SCRIPT][fl.key(F.SEC)][F.INNER][F.K_FLOW];
  return [d[F.K_CMDS].map((e) => [u32(e[F.K_ID]), e[F.K_ACT], e[F.K_TRIG]]), d[F.K_NODES].map((e) => u32(e[F.K_ID]))];
}
const fix = (b) => F.read(b).fixes[0];
const bySigned = (a, z) => s32(a[0]) - s32(z[0]);
const err = (fn) => { try { fn(); } catch (e) { return [e.code, e.detail ?? null]; } return ['no error']; };

test('read: stuck', () => {
  const r = F.read(save());
  assert.deepEqual([r.feature, r.risk, r.chapter], ['storyFixes', 'experimental', [4, 3]]);
  const f = r.fixes[0];
  assert.deepEqual([f.key, f.flowId, f.flow, f.state, f.canFix, f.status], ['raulCall', '377f9929', 'node', 'stuck', true, 'reported']);
  assert.deepEqual([f.heavyLifting, f.photoShoot, f.makingGainz], [true, true, false]);
});
test('read: every state', () => {
  const cases = [
    [{ records: [HEAVY, PHOTO, GAINZ] }, 'done'],
    [{ nodes: BASE_NODES, cmds: [...BASE_CMDS, [RAUL, 1, 0]] }, 'armed'],
    [{ nodes: BASE_NODES }, 'no_sign'],
    [{ ch: [3, 2], nodes: BASE_NODES, records: [] }, 'not_reached'],
    [{ ch: [4, 3], records: [PHOTO] }, 'not_reached'],
    [{ ch: [5, 4] }, 'unknown'],
    [{ ch: [null, 0] }, 'unknown'],
    [{ cmds: [...BASE_CMDS, [RAUL, 1, 0]] }, 'unknown'],
  ];
  for (const [kw, want] of cases) {
    const f = fix(save(kw));
    assert.equal(f.state, want, JSON.stringify(kw));
    assert.equal(f.canFix, want === 'stuck');
  }
  const f = fix(save({ records: [HEAVY] }));
  assert.deepEqual([f.state, f.photoShoot], ['stuck', false]);
  const b = synth.container([[fl.STATS, synth.stats_section([['int32', 'numworkoutscompleted', 0, 'story000', 3]])]]);
  assert.equal(F.read(b).problem, 'layout_changed');
});
test('apply: moves the node to a command and nothing else', () => {
  const b = save();
  const [nb, log] = F.apply(b, { raulCall: true });
  assert.equal(log.length, 1);
  assert.deepEqual([log[0].fix, log[0].flowId, log[0].from, log[0].to, log[0].activationCount, log[0].triggeredResults], ['raulCall', '377f9929', 'FlowNode', 'FlowCommand', 1, 0]);
  const [cmds, nodes] = lists(nb);
  assert.deepEqual(cmds, [...BASE_CMDS, [RAUL, 1, 0]].sort(bySigned).map(([i, a, r]) => [u32(i), a, r]));
  assert.deepEqual(nodes, [...BASE_NODES].sort((a, z) => s32(a) - s32(z)));
  const old = new fl.Save(b).text(F.SEC), nw = new fl.Save(nb).text(F.SEC);
  const want = old.replace('{"$0xe30a73b2":931109161},', '').replace('{"$0xe30a73b2":931069953,"$0xfd24cf9c":3,"$0x7c27f103":0},',
    '{"$0xe30a73b2":931069953,"$0xfd24cf9c":3,"$0x7c27f103":0},{"$0xe30a73b2":931109161,"$0xfd24cf9c":1,"$0x7c27f103":0},');
  assert.notEqual(want, old);
  assert.equal(nw, want);
  const fa = new fl.Save(b), fz = new fl.Save(nb);
  assert.deepEqual(fa.ents.map((e) => e[0]), fz.ents.map((e) => e[0]));
  fa.ents.forEach((e, i) => { if (e[0] !== F.SEC) assert.equal(fa.secs[i], fz.secs[i]); });
  assert.equal(fix(nb).state, 'armed');
  const [again, l2] = F.apply(nb, { raulCall: true });
  assert.equal(again, nb); assert.deepEqual(l2, []);
});
test('apply: the node and the command at the ends of their lists', () => {
  for (const cmds of [[[0x40000000, 1, 0]], [[0x10000000, 1, 0]], []]) {
    const [nb] = F.apply(save({ cmds, nodes: [1, RAUL] }), { raulCall: true });
    const [c, n] = lists(nb);
    assert.deepEqual(n, [1]);
    assert.deepEqual(c, [...cmds, [RAUL, 1, 0]].sort(bySigned));
    loads(new fl.Save(nb).text(F.SEC));
  }
  const [nb] = F.apply(save({ nodes: [RAUL] }), { raulCall: true });
  assert.deepEqual(lists(nb)[1], []);
  assert.ok(new fl.Save(nb).text(F.SEC).includes('"$0xe528edb8":[]'));
});
test('apply: through the edit pipeline, no 100% recompute', async () => {
  const b = save();
  const [nb, log] = await A.apply(b, { completion: { storyFixes: { raulCall: true } } });
  assert.equal(fix(nb).state, 'armed');
  assert.ok(log.some((x) => x.step === 'story_fix'));
  assert.ok(!A.COMPLETION_PARTS.includes('storyFixes'));
  assert.equal(new fl.Save(nb).text(fl.STATS), new fl.Save(b).text(fl.STATS));
});
test('apply: refusals', () => {
  for (const [kw, state] of [[{ records: [HEAVY, PHOTO, GAINZ] }, 'done'], [{ nodes: BASE_NODES }, 'no_sign'], [{ ch: [3, 2], records: [] }, 'not_reached'],
    [{ ch: [5, 4] }, 'unknown'], [{ cmds: [...BASE_CMDS, [RAUL, 1, 0]] }, 'unknown']]) {
    assert.deepEqual(err(() => F.apply(save(kw), { raulCall: true })), ['fix_not_applicable', state], JSON.stringify(kw));
  }
  for (const [choice, code] of [[{ nope: true }, 'unknown_fix'], [{ raulCall: 'yes' }, 'bad_request'], [['raulCall'], 'bad_request']]) {
    assert.equal(err(() => F.apply(save(), choice))[0], code);
  }
  for (const c of [{}, { raulCall: false }]) { const b = save(); const [o, l] = F.apply(b, c); assert.equal(o, b); assert.deepEqual(l, []); }
});
test('apply: unexpected records are refused', () => {
  const b = save();
  let s = new fl.Save(b);
  s.set_text(F.SEC, s.text(F.SEC).replace('{"$0xe30a73b2":931109161}', '{"$0xe30a73b2":931109161,"$0x12345678":1}'));
  assert.equal(err(() => F.apply(s.build(), { raulCall: true }))[0], 'layout_changed');
  s = new fl.Save(b);
  const first = s32(0x80c53aad);
  const t = s.text(F.SEC).replace(`{"$0xe30a73b2":${first},"$0xfd24cf9c":1,"$0x7c27f103":0}`, `{"$0xfd24cf9c":1,"$0xe30a73b2":${first},"$0x7c27f103":0}`);
  assert.notEqual(t, s.text(F.SEC));
  s.set_text(F.SEC, t);
  assert.equal(err(() => F.apply(s.build(), { raulCall: true }))[0], 'layout_changed');
});
