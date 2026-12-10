// Port of NotHGM/save-garage tests/test_missables.py and test_nopaws.py (GPL-3.0, with the additional terms in NOTICE):
// every missable's state from the save, the 1010 post states, the bits-only write, Bad Driver! (detect only) and No
// Paws Clause's experimental re-offer (the five keys leave ScriptContentPersistent, the "over" tag leaves ContentTags,
// the done nodes leave ScriptFlow's done list and the waiting node is back in its active list; every other byte stays).
// Synthetic saves only: the real-save, page and wording cases of the Python suites aren't here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as S from '../../lib/sg/socialposts.mjs';
import * as A from '../../lib/sg/apply.mjs';
import * as synth from './synth.mjs';
import { loads } from '../../lib/sg/py.mjs';
import { COLLAB, EMPTY, KILL_ARTICLE, DONE_ARTICLE, KILL_POST, CLOSING_POST, BAD_DRIVER, sid, slot, social_with, tags_section,
  chapter_tags, news_section, completion_section, gp_section, flow_section } from './socialsynth.mjs';

const code = (fn) => { try { fn(); } catch (e) { return e.code; } return 'no error'; };
const same = (r, b) => { assert.equal(r[0], b); assert.deepEqual(r[1], []); };

// ---------------------------------------------------------------- test_missables
function msave({ slot89 = [COLLAB, 0], tags = null, articles = null, records = null, extra = [] } = {}) {
  const secs = [[S.SEC, social_with(slot89, extra)]];
  if (tags !== null) secs.push([S.SEC_TAGS, tags_section(tags)]);
  if (articles !== null) secs.push([S.SEC_NEWS, news_section(articles)]);
  if (records !== null) secs.push([S.SEC_COMPLETION, completion_section(records)]);
  return synth.container(secs);
}
const events = (b) => Object.fromEntries(S.read(b).events.map((e) => [e.key, e]));

test('chapter: read from the tags, unknown without them', () => {
  assert.deepEqual(S.chapter(new fl.Save(msave({ tags: chapter_tags(3, 2) }))), [3, 2]);
  assert.deepEqual(S.chapter(new fl.Save(msave({ tags: chapter_tags(5, 4) }))), [5, 4]);
  assert.deepEqual(S.read(msave({ tags: chapter_tags(4, 3) })).chapter, [4, 3]);
  assert.equal(S.chapter(new fl.Save(msave())), null);
  assert.equal(S.chapter(new fl.Save(msave({ tags: [0x12345678] }))), null);
  assert.equal(S.read(msave()).chapter, null);
});
test('collab: missed, unopened, opened, done, not reached', () => {
  let ev = events(msave({ tags: chapter_tags(4, 3) })).collab1010;
  assert.deepEqual([ev.state, ev.canReoffer, ev.status], ['missed', true, 'tested']);
  for (const tags of [chapter_tags(3, 2), null]) {
    ev = events(msave({ tags })).collab1010;
    assert.deepEqual([ev.state, ev.canReoffer], ['unopened', true]);
  }
  for (const flags of [1, 0x10000, 131075, 21]) {
    ev = events(msave({ slot89: [COLLAB, flags], tags: chapter_tags(5, 4) })).collab1010;
    assert.deepEqual([ev.state, ev.canReoffer], ['opened', false], String(flags));
  }
  ev = events(msave({ slot89: [COLLAB, 131074], tags: chapter_tags(5, 4) })).collab1010;
  assert.deepEqual([ev.state, ev.canReoffer, ev.alreadyOn], ['missed', true, false]);
  ev = events(msave({ tags: chapter_tags(3, 2), extra: [[95, CLOSING_POST, 131090]] })).collab1010;
  assert.deepEqual([ev.state, ev.canReoffer], ['done', false]);
  ev = events(msave({ slot89: [EMPTY, 0], tags: chapter_tags(2, 1) })).collab1010;
  assert.deepEqual([ev.state, ev.canReoffer, ev.present], ['not_reached', false, false]);
});
test("collab: the write adds bits and keeps the game's", () => {
  assert.deepEqual(slot(S.apply(msave({ tags: chapter_tags(5, 4) }), { collab1010: 'read' })[0]), [COLLAB, 1]);
  assert.deepEqual(slot(S.apply(msave(), { collab1010: 'delivered' })[0]), [COLLAB, 131075]);
  const [nb, log] = S.apply(msave({ slot89: [COLLAB, 131074] }), { collab1010: 'read' });
  assert.deepEqual(slot(nb), [COLLAB, 131075]);
  assert.deepEqual([log[0].from, log[0].to], [131074, 131075]);
  const [n1] = S.apply(msave({ tags: chapter_tags(5, 4) }), { collab1010: 'read' });
  same(S.apply(n1, { collab1010: 'read' }), n1);
  assert.equal(events(n1).collab1010.state, 'opened');
});
function npState(kw) {
  const ev = events(msave(kw)).noPawsClause;
  assert.equal(ev.canReoffer, false);
  assert.deepEqual([ev.kind, ev.name, ev.label], ['encounter', 'No Paws Clause', '4e808b50']);
  return [ev.state, ev.evidence];
}
test('No Paws Clause: detection without ScriptContentPersistent', () => {
  assert.deepEqual(npState({ tags: chapter_tags(4, 3), articles: [KILL_ARTICLE, 0x11111111] }), ['missed', ['article', 'ed837404']]);
  assert.deepEqual(npState({ tags: chapter_tags(4, 3), articles: [], extra: [[150, KILL_POST, 0]] }), ['done', ['post', '43eb0f17']]);
  assert.deepEqual(npState({ tags: chapter_tags(4, 3), articles: [KILL_ARTICLE], extra: [[150, KILL_POST, 0]] }), ['missed', ['article', 'ed837404']]);
  assert.deepEqual(npState({ tags: chapter_tags(5, 4), articles: [DONE_ARTICLE] }), ['open', null]);
  assert.deepEqual(npState({ tags: chapter_tags(5, 4), articles: [DONE_ARTICLE, KILL_ARTICLE] }), ['missed', ['article', 'ed837404']]);
  assert.ok(!S.MISSABLES.some((m) => ['missed', 'done'].some((r) => (m[r] || []).some(([, x]) => x === DONE_ARTICLE))));
  assert.deepEqual(npState({ tags: chapter_tags(3, 2), articles: [] }), ['open', null]);
  assert.deepEqual(npState({ tags: chapter_tags(5, 4), articles: [] }), ['open', null]);
  assert.deepEqual(npState({ tags: chapter_tags(2, 1), articles: [] }), ['not_reached', null]);
  assert.deepEqual(npState({ articles: [] }), ['unknown', null]);
  assert.deepEqual(npState({}), ['unknown', null]);
});
test('Bad Driver!: done, missed, unknown, never written', () => {
  const st = (kw) => { const ev = events(msave(kw)).badDriver; assert.equal(ev.canReoffer, false); return ev.state; };
  assert.equal(st({ tags: chapter_tags(5, 4), records: [BAD_DRIVER] }), 'done');
  assert.equal(st({ tags: chapter_tags(4, 3), records: [BAD_DRIVER] }), 'done');
  assert.equal(st({ tags: chapter_tags(5, 4), records: [0x22222222] }), 'missed');
  assert.equal(st({ tags: chapter_tags(4, 3), records: [] }), 'unknown');
  assert.equal(st({ tags: chapter_tags(5, 4) }), 'unknown');
  assert.equal(st({ tags: chapter_tags(3, 2), records: [] }), 'not_reached');
  const b = msave({ tags: chapter_tags(5, 4), articles: [KILL_ARTICLE], records: [] });
  assert.equal(code(() => S.apply(b, { badDriver: true })), 'not_reofferable');
  same(S.apply(b, {}), b);
  for (const ev of S.read(msave({ tags: chapter_tags(5, 4), articles: [], records: [] })).events) {
    assert.ok(ev.key && ev.name && ev.state && ev.chapterWindow);
    assert.ok(['missed', 'unopened', 'opened', 'done', 'done_likely', 'open', 'not_reached', 'unknown'].includes(ev.state));
  }
});
test('Bad Driver!: refused through the pipeline too', async () => {
  const b = msave({ tags: chapter_tags(5, 4), articles: [KILL_ARTICLE], records: [] });
  await assert.rejects(A.apply(b, { completion: { missedEvents: { badDriver: 'read' } } }), (e) => e.code === 'not_reofferable');
});

// ---------------------------------------------------------------- test_nopaws
const KILLED = [[0x2831d744, false], [0x2cd19999, true], [0x170620f5, true], [0xaa20df6a, true]];   // the game's order
const MET = 0x222ce3c0;
const FIVE = ['222ce3c0', '170620f5', '2831d744', '2cd19999', 'aa20df6a'];
const TAG = 0x289f15b1, RESCUED_TAG = 0x0308b043;
const DONE_NODE = 0x7393ef18, KILLED_NODE = 0xed699cde, WAIT = 0xa3cc9723;
const OVER = ['289f15b1', '7393ef18', 'ed699cde'];
const ALL = [...FIVE, ...OVER];

function save({ bools = [], ints = [], articles = [], posts = [], ch = [5, 4], records = null, filler = true, gp = true, collab = 0,
  tags = [], done = [], wait = true, flow = true } = {}) {
  const ct = chapter_tags(...ch);
  const secs = [[S.SEC, social_with([COLLAB, collab], posts.map((p, i) => [150 + i, p, 0]))],
    [S.SEC_TAGS, tags_section([...ct.slice(0, 1), ...tags, ...ct.slice(1)])], [S.SEC_NEWS, news_section(articles)]];
  if (gp) secs.push([S.SEC_SCP, gp_section(bools, ints, filler)]);
  if (flow) secs.push([S.SEC_FLOW, flow_section(wait ? [[WAIT, 1]] : [], done)]);
  if (records !== null) secs.push([S.SEC_COMPLETION, completion_section(records)]);
  return synth.container(secs);
}
const np = (b) => events(b).noPawsClause;
const killed = (kw = {}) => save({ articles: [DONE_ARTICLE, KILL_ARTICLE], tags: [TAG], done: [DONE_NODE, KILLED_NODE], wait: false, ...kw, bools: KILLED, ints: [[MET, 0]], posts: [KILL_POST] });
const EDITED = [S.SEC_SCP, S.SEC_TAGS, S.SEC_FLOW];
const others = (b) => { const s = new fl.Save(b); return Object.fromEntries(s.ents.flatMap((e, i) => (EDITED.includes(e[0]) ? [] : [[e[0], s.secs[i]]]))); };
const section = (b, sec) => new fl.Save(b).text(sec);
const flowOf = (b) => loads(section(b, S.SEC_FLOW)).$0x24d043f2.$0xd9851844.$0x45a134ec.$0xb1c573d9;
// Buffer.replace for the latin1 text of a synthetic save (the sections are plain ASCII)
const swap = (b, a, z) => Buffer.from(b.toString('latin1').replace(a, z), 'latin1');

test('No Paws Clause: the killed signature reads missed, not probably done', () => {
  const ev = np(killed());
  assert.deepEqual([ev.state, ev.evidence], ['missed', ['bools', '170620f5/2831d744/2cd19999/aa20df6a']]);
  assert.deepEqual([ev.canReoffer, ev.alreadyOn, ev.status, ev.remove, ev.restore], [true, false, 'experimental', ALL, ['a3cc9723']]);
});
test('No Paws Clause: the over markers alone do not make it missed', () => {
  const ev = np(save({ ch: [3, 2], tags: [TAG], done: [DONE_NODE, KILLED_NODE], wait: false }));
  assert.deepEqual([ev.state, ev.canReoffer, ev.remove], ['open', false, []]);
});
test('No Paws Clause: each sign alone reads missed; the bools only with the killed values', () => {
  assert.equal(np(save({ bools: KILLED, ints: [[MET, 0]] })).evidence[0], 'bools');
  assert.deepEqual(np(save({ ints: [[MET, 0]], articles: [KILL_ARTICLE] })).evidence, ['article', 'ed837404']);
  for (const b of [save({ bools: KILLED }), save({ ints: [[MET, 0]], articles: [KILL_ARTICLE] })]) assert.deepEqual([np(b).state, np(b).canReoffer], ['missed', true]);
  assert.equal(np(save({ bools: KILLED.slice(0, 3), ints: [[MET, 0]] })).state, 'done');
  assert.equal(np(save({ bools: [[0x2831d744, true], ...KILLED.slice(1)], ints: [[MET, 0]] })).state, 'done');
});
test('No Paws Clause: met but not killed, and rescued, read done', () => {
  for (const v of [0, -862726045]) {
    const ev = np(save({ ints: [[MET, v]], articles: [DONE_ARTICLE] }));
    assert.deepEqual([ev.state, ev.evidence, ev.canReoffer, ev.reason], ['done', ['int', '222ce3c0'], false, 'not_missed']);
  }
  const b = save({ ints: [[MET, 0]], posts: [KILL_POST] });
  const ev = np(b);
  assert.deepEqual([ev.state, ev.evidence, ev.canReoffer, ev.alreadyOn, ev.remove], ['done', ['int', '222ce3c0'], false, false, []]);
  assert.deepEqual(np(save({ posts: [KILL_POST] })).evidence, ['post', '43eb0f17']);
  for (const x of [b, save({ posts: [KILL_POST] })]) assert.equal(code(() => S.apply(x, { noPawsClause: true })), 'event_not_missed');
});
test('No Paws Clause: never met; missed without the section is not offered', () => {
  assert.deepEqual([np(save()).state, np(save()).canReoffer], ['open', false]);
  assert.equal(np(save({ ch: [3, 2] })).state, 'open');
  assert.equal(np(save({ ch: [2, 1] })).state, 'not_reached');
  assert.equal(np(save({ articles: [DONE_ARTICLE] })).state, 'open');
  const ev = np(save({ articles: [KILL_ARTICLE], gp: false }));
  assert.deepEqual([ev.state, ev.canReoffer, ev.reason], ['missed', false, 'layout']);
});
test('re-offer: exactly the planned entries change', () => {
  const b = killed({ records: [0x0aabbf63] });
  const [nb, log] = S.apply(b, { noPawsClause: true });
  assert.deepEqual(others(nb), others(b));
  let want = section(b, S.SEC_SCP);
  for (const [h, v] of [[MET, 0], ...KILLED]) {
    const row = `,{"$0x6098a50e":{"$data":"0x${fl.hexid(h)}"},"$0xf4e53011":${JSON.stringify(v)}}`;
    assert.equal(want.split(row).length - 1, 1);
    want = want.replace(row, '');
  }
  assert.equal(section(nb, S.SEC_SCP), want);
  const row = ',{"$0x964561c1":{"$data":"0x289f15b1"},"$0xc4a17a2d":0,"$0x75ccd129":0}';
  assert.equal(section(b, S.SEC_TAGS).split(row).length - 1, 1);
  assert.equal(section(nb, S.SEC_TAGS), section(b, S.SEC_TAGS).replace(row, ''));
  assert.equal(section(nb, S.SEC_FLOW), flow_section([[WAIT, 1]], []));
  assert.deepEqual([log[0].event, log[0].removed, log[0].restored, log[0].sections, log[0].experimental], ['noPawsClause', ALL, ['a3cc9723'], ['c5c89169', '8496351d', 'd9851844'], true]);
});
test('re-offer: the result has the before shape, the waiting node at its sorted place', () => {
  const [nb] = S.apply(killed(), { noPawsClause: true });
  const before = save({ articles: [DONE_ARTICLE, KILL_ARTICLE], posts: [KILL_POST] });
  for (const sec of EDITED) assert.deepEqual(loads(section(nb, sec)), loads(section(before, sec)), fl.hexid(sec));
  const ids = flowOf(nb).$0xaabfe8db.map((e) => e.$0xe30a73b2);
  assert.deepEqual(ids, [...ids].sort((a, z) => a - z));
  assert.equal(ids.indexOf(sid(WAIT)), 2);
  assert.ok(section(nb, S.SEC_FLOW).includes(S.NP_FLOW_WAIT_ROW));
});
test('re-offer: a killed save that kept its waiting node; one re-offered by 1.50 gets the rest', () => {
  let [nb, log] = S.apply(killed({ wait: true }), { noPawsClause: true });
  assert.deepEqual([log[0].removed, log[0].restored], [ALL, []]);
  assert.equal(section(nb, S.SEC_FLOW), flow_section([[WAIT, 1]], []));
  const b = save({ articles: [KILL_ARTICLE], posts: [KILL_POST], tags: [TAG], done: [DONE_NODE, KILLED_NODE], wait: false });
  const ev = np(b);
  assert.deepEqual([ev.state, ev.canReoffer, ev.remove, ev.restore], ['missed', true, OVER, ['a3cc9723']]);
  [nb, log] = S.apply(b, { noPawsClause: true });
  assert.deepEqual(log[0].sections, ['8496351d', 'd9851844']);
  assert.equal(section(nb, S.SEC_SCP), section(b, S.SEC_SCP));
});
test('re-offer: leaves the article, the post, 3eeac45c and the rescue tag', () => {
  const [nb] = S.apply(killed({ tags: [TAG, RESCUED_TAG] }), { noPawsClause: 'remove' });
  const s = new fl.Save(nb);
  assert.deepEqual(S._articles(s), new Set([DONE_ARTICLE, KILL_ARTICLE]));
  const t = s.text(S.SEC);
  assert.ok(S._posts(t)[1].some((x) => S._post_id(t, x) === KILL_POST));
  const [bools, ints] = S._globals(s);
  assert.deepEqual(ints.get(0x3eeac45c), [-1]);
  assert.ok(![...S.NP_BOOLS.keys()].some((k) => bools.has(k)) && !ints.has(MET));
  assert.equal(bools.size, 3);
  assert.deepEqual(S._tag_ids(s).filter((x) => x === TAG || x === RESCUED_TAG), [RESCUED_TAG]);
});
test('re-offer: the first entry of a list can go; only what is there is removed', () => {
  const b = save({ bools: [...KILLED, [0x11111111, true]], ints: [[MET, 0], [0x22222222, 5]], articles: [KILL_ARTICLE], filler: false });
  const [nb] = S.apply(b, { noPawsClause: true });
  const d = loads(new fl.Save(nb).text(S.SEC_SCP)).$0x24d043f2.$0xc5c89169.$0x45a134ec;
  assert.deepEqual(d.$0x7e28a2a9, [{ $0x6098a50e: { $data: '0x11111111' }, $0xf4e53011: true }]);
  assert.deepEqual(d.$0x0924889d, [{ $0x6098a50e: { $data: '0x22222222' }, $0xf4e53011: 5 }]);
  let [, log] = S.apply(save({ bools: KILLED, articles: [KILL_ARTICLE] }), { noPawsClause: true });
  assert.deepEqual([log[0].removed, log[0].sections], [FIVE.slice(1), ['c5c89169']]);
  [, log] = S.apply(save({ ints: [[MET, 7]], articles: [KILL_ARTICLE], posts: [KILL_POST], done: [DONE_NODE] }), { noPawsClause: true });
  assert.deepEqual(log[0].removed, ['222ce3c0', '7393ef18']);
});
test('re-offer: read back, idempotent, and off changes nothing', () => {
  const [nb] = S.apply(killed(), { noPawsClause: true });
  const ev = np(nb);
  assert.deepEqual([ev.state, ev.evidence, ev.canReoffer, ev.alreadyOn, ev.remove, ev.restore], ['missed', ['article', 'ed837404'], false, true, [], []]);
  same(S.apply(nb, { noPawsClause: true }), nb);
  const b = killed();
  same(S.apply(b, { noPawsClause: false }), b);
});
test('re-offer: with the 1010 collab in one go, and through the pipeline', async () => {
  const b = killed();
  const [nb, log] = S.apply(b, { collab1010: 'read', noPawsClause: true });
  assert.deepEqual(slot(nb), [COLLAB, 1]);
  assert.deepEqual(log.map((x) => x.event), ['collab1010', 'noPawsClause']);
  const [nb2] = await A.apply(b, { completion: { missedEvents: { noPawsClause: true } } });
  const [alone] = S.apply(b, { noPawsClause: true });
  for (const sec of EDITED) assert.equal(section(nb2, sec), section(alone, sec));
  await assert.rejects(A.apply(save({ ints: [[MET, 0]] }), { completion: { missedEvents: { noPawsClause: true } } }));
});
test('refused: any state but missed', () => {
  for (const b of [save({ ints: [[MET, 0]], articles: [DONE_ARTICLE] }), save({ ints: [[MET, 0]], posts: [KILL_POST] }), save(), save({ ch: [2, 1] }),
    save({ bools: KILLED.slice(0, 3), ints: [[MET, 0]] })]) assert.equal(code(() => S.apply(b, { noPawsClause: true })), 'event_not_missed');
});
test('refused: shapes no save has', () => {
  const r = (b) => assert.equal(code(() => S.apply(b, { noPawsClause: true })), 'event_layout');
  r(save({ bools: KILLED.slice(0, 3), ints: [[MET, 0]], articles: [KILL_ARTICLE] }));
  r(save({ bools: [[0x2831d744, true], ...KILLED.slice(1)], articles: [KILL_ARTICLE] }));
  r(save({ bools: KILLED, ints: [[MET, 0], [MET, 1]] }));
  r(save({ bools: KILLED, ints: [[MET, 'x']] }));
  r(save({ bools: KILLED, ints: [[MET, 0]], filler: false }));
  r(save({ articles: [KILL_ARTICLE], gp: false }));
  r(killed({ flow: false }));
  r(killed({ tags: [TAG, TAG] }));
  r(killed({ done: [DONE_NODE, DONE_NODE, KILLED_NODE] }));
  r(swap(killed({ wait: true, done: [DONE_NODE] }), `{"$0xe30a73b2":${sid(WAIT)},"$0xfd24cf9c":1,`, `{"$0xe30a73b2":${sid(WAIT)},"$0xfd24cf9c":4,`));
  const x = '{"$0xe30a73b2":-2143856861,"$0xfd24cf9c":1,"$0x7c27f103":0}', y = '{"$0xe30a73b2":-1551637291,"$0xfd24cf9c":1,"$0x7c27f103":0}';
  const b = killed();
  assert.equal(b.toString('latin1').split(x + ',' + y).length - 1, 1);
  r(swap(b, x + ',' + y, y + ',' + x));
});
test('refused: bad values', () => {
  for (const val of ['read', 'delivered', 1, [true]]) assert.equal(code(() => S.apply(killed(), { noPawsClause: val })), 'bad_request', JSON.stringify(val));
});
