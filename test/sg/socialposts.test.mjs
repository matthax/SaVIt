// Port of NotHGM/save-garage tests/test_socialposts.py (GPL-3.0, with the additional terms in NOTICE): re-offering the
// 1010 x Grotti Collab sets exactly entry 89's PostStateFlags and nothing else. 'read' writes 1 (the forum method),
// 'delivered' 131075. A save that predates the post is refused, re-applying changes nothing, and every other slot, the
// section's other keys and the save's other sections are left byte for byte as they were.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as S from '../../lib/sg/socialposts.mjs';
import * as A from '../../lib/sg/apply.mjs';
import * as synth from './synth.mjs';

import { COLLAB, EMPTY, social_section, slot } from './socialsynth.mjs';

function save(slot89 = [COLLAB, 0], with_stats = true) {
  const secs = [[S.SEC, social_section(slot89)]];
  if (with_stats) secs.unshift([fl.STATS, synth.stats_section([['int32', 'numworkoutscompleted', 0, 'story000', 3]])]);
  return synth.container(secs);
}
const code = (fn) => { try { fn(); } catch (e) { return e.code; } return 'no error'; };

test('read: the collab post is there', () => {
  const r = S.read(save());
  assert.equal(r.feature, 'missedEvents');
  assert.equal(r.risk, 'tested');
  assert.deepEqual(r.values, { read: 1, delivered: 131075 });
  const ev = r.events[0];
  assert.deepEqual([ev.key, ev.present, ev.slot, ev.flags, ev.alreadyOn], ['collab1010', true, 89, 0, false]);
  assert.equal(ev.post, '5f5eeb7e');
});
test('read: already on when the flags are a target value', () => {
  assert.equal(S.read(save([COLLAB, 1])).events[0].alreadyOn, true);
  assert.equal(S.read(save([COLLAB, 131075])).events[0].alreadyOn, true);
  assert.equal(S.read(save([COLLAB, 2097184])).events[0].alreadyOn, false);
});
test('read: not there before the post is registered', () => {
  const ev = S.read(save([EMPTY, 0])).events[0];
  assert.equal(ev.present, false);
  assert.equal(ev.flags, null);
});

test('apply: read mode writes 1, delivered the game value, true the default', () => {
  const [nb, log] = S.apply(save(), { collab1010: 'read' });
  assert.deepEqual(slot(nb), [COLLAB, 1]);
  assert.equal(log.length, 1);
  assert.deepEqual([log[0].from, log[0].to, log[0].slot, log[0].mode], [0, 1, 89, 'read']);
  assert.deepEqual(slot(S.apply(save(), { collab1010: 'delivered' })[0]), [COLLAB, 131075]);
  assert.deepEqual(slot(S.apply(save(), { collab1010: true })[0]), [COLLAB, 1]);
});
test('apply: changes exactly slot 89 and nothing else', () => {
  const b = save();
  const [nb] = S.apply(b, { collab1010: 'read' });
  const to = new fl.Save(b).text(S.SEC), tn = new fl.Save(nb).text(S.SEC);
  const before = S._pairs(to), after = S._pairs(tn);
  assert.equal(before.length, after.length);
  assert.deepEqual(before.flatMap((x, i) => (x[0] !== after[i][0] || x[1] !== after[i][1] ? [i] : [])), [89]);
  assert.deepEqual(after[89], [COLLAB, 1]);
  const fa = new fl.Save(b), fz = new fl.Save(nb);
  fa.ents.forEach((e, i) => { if (e[0] !== S.SEC) assert.equal(fa.secs[i], fz.secs[i]); });
  assert.equal(to.length, tn.length);
  let d = 0; for (let i = 0; i < to.length; i++) if (to[i] !== tn[i]) d++;
  assert.equal(d, 1);
});
test('apply: round trip, and the same choice again changes nothing', () => {
  const [nb] = S.apply(save(), { collab1010: 'read' });
  const [nb2, log2] = S.apply(nb, { collab1010: 'read' });
  assert.equal(nb2, nb); assert.deepEqual(log2, []);
  const d = save([COLLAB, 131075]);
  const [d2, l] = S.apply(d, { collab1010: 'delivered' });
  assert.equal(d2, d); assert.deepEqual(l, []);
});
test('apply: an empty request changes nothing', () => {
  const b = save();
  for (const c of [{}, { collab1010: false }]) { const [o, l] = S.apply(b, c); assert.equal(o, b); assert.deepEqual(l, []); }
});
test('apply: refused when the post is not in the save, a bad mode or an unknown event', () => {
  assert.equal(code(() => S.apply(save([EMPTY, 0]), { collab1010: 'read' })), 'post_missing');
  for (const bad of [{ collab1010: 'nope' }, { collab1010: 'seen' }, { collab1010: ['read'] }]) assert.equal(code(() => S.apply(save(), bad)), 'bad_request');
  assert.equal(code(() => S.apply(save(), { mysteryevent: 'read' })), 'unknown_event');
  assert.equal(code(() => S.apply(save(), { badDriver: true })), 'not_reofferable');
});
test('through the edit pipeline: only the post flag, no 100% recompute', async () => {
  const b = save();
  const [nb, log] = await A.apply(b, { completion: { missedEvents: { collab1010: 'read' } } });
  assert.deepEqual(slot(nb), [COLLAB, 1]);
  const entry = log.find((x) => x.step === 'missed_event');
  assert.equal(entry.what, 'completion');
  assert.equal(entry.label, 'Re-offer: 1010 x Grotti Collab');
  assert.equal(new fl.Save(nb).text(fl.STATS), new fl.Save(b).text(fl.STATS));
  assert.ok(!A.COMPLETION_PARTS.includes('missedEvents'));
});
