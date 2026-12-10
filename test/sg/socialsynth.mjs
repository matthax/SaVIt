// Synthetic sections for the Missed events and Story fixes tests, ported from NotHGM/save-garage tests/test_socialposts.py,
// test_missables.py and test_nopaws.py (GPL-3.0, with the additional terms in NOTICE). Shapes as the game writes them;
// nothing here comes from a real save.
import * as fl from '../../lib/sg/featurelib.mjs';
import * as S from '../../lib/sg/socialposts.mjs';
import { pint } from '../../lib/sg/py.mjs';

export const COLLAB = 0x5f5eeb7e, EMPTY = 0;
export const KILL_ARTICLE = 0xed837404, DONE_ARTICLE = 0x91a0570c, KILL_POST = 0x43eb0f17, CLOSING_POST = 0x7ee3eb93;
export const BAD_DRIVER = 0x0aabbf63;
const hx = fl.hexid;
export const sid = (h) => (h & 0x80000000 ? h - 2 ** 32 : h);

// ScriptSocialMedia with n post slots, [PostId, PostStateFlags] at slot 89, and a sibling key on each side of the table
export function social_section(slot89 = [COLLAB, 0], n = 200) {
  const posts = [];
  for (let i = 0; i < n; i++) {
    let pid, flags;
    if (i === 89) [pid, flags] = slot89;
    else if (i === 87 || i === 88) [pid, flags] = [i === 87 ? 0x2cb5862c : 0xf3c01442, 2097184];
    else [pid, flags] = [i < 80 ? 0x1000 + i : 0, i < 5 ? 131074 : 0];
    posts.push(`{"$0x08a36043":{"$data":"0x${hx(pid)}"},"$0x56350faf":${flags}}`);
  }
  const inner = `{"$0x009680f7":{"$0xbd63ec24":0},"$0x480afae2":[${posts.join(',')}],"$0x362c6e84":[{"$0x4353468b":{"$data":"0xdeadbeef"}}]}`;
  return `{"$0x24d043f2":{"$0x557e6aef":{"$0x45a134ec":${inner}}}}`;
}
// the post table with extra [slot, PostId, flags] rows written in
export function social_with(slot89 = [COLLAB, 0], extra = []) {
  let t = social_section(slot89);
  for (const [idx, pid, flags] of extra) {
    const [, els] = S._posts(t);
    const [s0, s1] = els[idx];
    t = t.slice(0, s0) + `{"$0x08a36043":{"$data":"0x${hx(pid)}"},"$0x56350faf":${flags}}` + t.slice(s1);
  }
  return t;
}
// [PostId, flags] of a slot
export function slot(b, idx = 89) {
  const t = new fl.Save(b).text(S.SEC);
  const [, els] = S._posts(t);
  const [fs, fe] = S._flags_span(t, els[idx]);
  return [S._post_id(t, els[idx]), pint(t.slice(fs, fe))];
}
export const FLOW_CH = new Map([...S.CHAPTER_TAGS].map(([h, n]) => [n, h]));
export const FLOW_DONE = new Map([...S.CHAPTER_DONE_TAGS].map(([h, n]) => [n, h]));
// ContentTags 8496351d with these active tag ids
export const tags_section = (tags) => `{"$0x7a47cb05":{"$0x8496351d":{"$0x87fcfc4b":[${tags.map((t) => `{"$0x964561c1":{"$data":"0x${hx(t)}"},"$0xc4a17a2d":0,"$0x75ccd129":0}`).join(',')}]}}}`;
export const chapter_tags = (cur = null, done = 0) => [...(cur ? [FLOW_CH.get(cur)] : []), ...Array.from({ length: done }, (_, i) => FLOW_DONE.get(i + 1)), 0x12345678];
export const news_section = (articles) => `{"$0x24d043f2":{"$0x94038a79":{"$0x45a134ec":{"$0xfd98f03c":[${articles.map((a) => `{"$0x4e58752b":{"$data":"0x${hx(a)}"},"$0x6fe7bcc4":0}`).join(',')}],"$0x0acab837":{"$0x4e58752b":{"$data":"0x00000000"},"$0x6fe7bcc4":0}}}}}`;
export const completion_section = (ids) => `{"$0x24d043f2":{"$0x5299e475":{"$0x45a134ec":{"$0x7ed0c5af":[${ids.map((i) => `{"$0xea0ddfb4":{"$data":"0x${hx(i)}"},"$0x56a4ee91":2}`).join(',')}]}}}}`;

// ScriptContentPersistent c5c89169 as the game writes it; with filler, unrelated entries around the given ones
export function gp_section(bools = [], ints = [], filler = true) {
  const row = ([h, v]) => `{"$0x6098a50e":{"$data":"0x${hx(h)}"},"$0xf4e53011":${JSON.stringify(v)}}`;
  const is = [...(filler ? [[0x158f035c, 8], [0x3eeac45c, -1]] : []), ...ints, ...(filler ? [[0x73b48f89, 19]] : [])];
  const bs = [...(filler ? [[0x68ff6a35, false], [0x1b81b212, true]] : []), ...bools, ...(filler ? [[0x247feca8, true]] : [])];
  const inner = `{"$0xa9539d28":[],"$0xe9cc961a":[],"$0x0dc96cf9":[],"$0x0924889d":[${is.map(row).join(',')}],`
    + '"$0x0b11582f":[{"$0x6098a50e":{"$data":"0x00000000"},"$0xf4e53011":0}],'
    + `"$0xd2542122":[{"$0x6098a50e":{"$data":"0x00000000"},"$0xf4e53011":0.0}],"$0x7e28a2a9":[${bs.map(row).join(',')}],`
    + '"$0xa4618110":[{"$0x6098a50e":{"$data":"0xe48e6e21"},"$0xf4e53011":{"$x":3.0,"$y":0.0,"$z":0.0}}],'
    + '"$0xd67c4a3d":[{"$0x6098a50e":{"$data":"0x00000000"},"$0xf4e53011":{"$data":"00000000-0000-0000-0000-000000000000"}}]}';
  return `{"$0x24d043f2":{"$0xc5c89169":{"$0x45a134ec":${inner}}}}`;
}
// ScriptFlow d9851844 as the game writes it: active [[id, fd24cf9c]] and done [id], both sorted by the signed id
export function flow_section(active = [], done = [], filler = true, extraActive = []) {
  const act = [...active.map(([h, v]) => [sid(h), v, 0]), ...extraActive, ...(filler ? [[-2143856861, 1, 0], [-1551637291, 1, 0], [-1524018932, 2, 0], [98038178 + 1, 1, 0]] : [])].sort((a, z) => a[0] - z[0]);
  const dn = [...done.map(sid), ...(filler ? [-2000000000, 1939074840 - 1, 1939074840 + 1, 2000000000] : [])].sort((a, z) => a - z);
  return '{"$0x24d043f2":{"$0xd9851844":{"$0x45a134ec":{"$0xb1c573d9":{"$0x34a340f1":{"$0x53149a19":4101,'
    + '"$0xe30a73b2":1532948478,"$0xacec22be":0,"$0x8ef931f5":true,"$0x35500787":true,"$0x0b7eba0f":4101},'
    + `"$0xaabfe8db":[${act.map(([i, a, r]) => `{"$0xe30a73b2":${i},"$0xfd24cf9c":${a},"$0x7c27f103":${r}}`).join(',')}],`
    + `"$0xe528edb8":[${dn.map((x) => `{"$0xe30a73b2":${x}}`).join(',')}],"$0xab5cbcd4":1,"$0x7abacb52":1,"$0x93206268":58}}}}}`;
}
