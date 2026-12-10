// Port of NotHGM/save-garage engine/storyfixes.py (GPL-3.0, with the additional terms in NOTICE).
// Experimental "Story fixes": repair a known story softlock in the save's story flow. One fix so far:
// RAUL WON'T CALL LUCIA (Chapter 4, 'raulCall'). After Heavy Lifting the call never comes; the story flow holds step
// 0x377F9929 as a finished FlowNode where a working save has it as an active FlowCommand {Id, ActivationCount 1,
// TriggeredResults 0}. The fix moves it back, nothing else; the read-back checks both lists are the old ones with that
// one move, still sorted, and every other byte and section as the game wrote it. Reported working on a PS5 by two
// players; not tested by Save Garage's author. Credit: a fix shared on r/RockstarSupport.
import { isDeepStrictEqual } from 'node:util';
import * as fl from './featurelib.mjs';
import * as socialposts from './socialposts.mjs';
import { loads } from './py.mjs';

export const FEATURE = 'storyFixes';
export const SEC = 0xd9851844;                                   // ScriptFlow
export const SCRIPT = '$0x24d043f2', INNER = '$0x45a134ec';      // ScriptSaveBlock wrapper, its payload
export const K_FLOW = '$0xb1c573d9';                             // FlowSaveData
export const K_STATE = '$0x34a340f1';                            // FlowStateSaveData (never written)
export const K_CMDS = '$0xaabfe8db';                             // FlowCommandSaveData: active steps
export const K_NODES = '$0xe528edb8';                            // FlowNodeSaveData: finished steps
export const K_ID = '$0xe30a73b2';                               // Id
export const K_ACT = '$0xfd24cf9c';                              // ActivationCount
export const K_TRIG = '$0x7c27f103';                             // TriggeredResults
export const CMD_KEYS = [K_ID, K_ACT, K_TRIG];                   // the keys of every game-written FlowCommand record

// completion records (ScriptGameCompletion content ids = the mission's title text key)
export const HEAVY_LIFTING = 0xc78679a8;
export const PHOTO_SHOOT = 0xb8033a30;
export const MAKING_GAINZ = 0x5184743f;

export const FIXES = [
  { key: 'raulCall', name: 'Raul won’t call Lucia (Chapter 4)', flow: 0x377f9929, chapter: 4,
    after: HEAVY_LIFTING, until: MAKING_GAINZ, activationCount: 1, triggeredResults: 0, status: 'reported' },
];
export const BY_KEY = Object.fromEntries(FIXES.map((f) => [f.key, f]));

export const _s32 = (x) => (x | 0);
const sameKeys = (a, b) => isDeepStrictEqual([...a].sort(), [...b].sort());

// ---------------------------------------------------------------- reading the flow lists
// [commands array start, nodes array start, flow object start] in the ScriptFlow section text
export function _spans(t) {
  const [inner_s] = fl.walk(t, SCRIPT, fl.key(SEC), INNER);
  const [flow_s] = fl.member(t, inner_s, K_FLOW);
  const [cmds_s] = fl.member(t, flow_s, K_CMDS);
  const [nodes_s] = fl.member(t, flow_s, K_NODES);
  return [cmds_s, nodes_s, flow_s];
}
export function _int(t, vs, ve) {
  const tok = t.slice(vs, ve);
  if (!/^-?\d+$/.test(tok)) throw new fl.FeatureError('layout_changed');
  return Number(tok);
}
// [[id signed, activation, triggered, [start, end], [keys in order]]] of FlowCommandSaveData
export function _commands(t, cmds_s) {
  return fl.elements(t, cmds_s).map(([s, e]) => {
    const m = fl.members(t, s);
    const keys = m.map(([k]) => k);
    if (!sameKeys(keys, CMD_KEYS)) throw new fl.FeatureError('layout_changed');
    const v = Object.fromEntries(m.map(([k, vs, ve]) => [k, _int(t, vs, ve)]));
    return [v[K_ID], v[K_ACT], v[K_TRIG], [s, e], keys];
  });
}
// [[id signed, [start, end]]] of FlowNodeSaveData
export function _nodes(t, nodes_s) {
  return fl.elements(t, nodes_s).map(([s, e]) => {
    const m = fl.members(t, s);
    if (m.length !== 1 || m[0][0] !== K_ID) throw new fl.FeatureError('layout_changed');
    return [_int(t, m[0][1], m[0][2]), [s, e]];
  });
}
export function _lists(t) {
  const [cmds_s, nodes_s] = _spans(t);
  return [cmds_s, nodes_s, _commands(t, cmds_s), _nodes(t, nodes_s)];
}
// ['node' | 'command' | 'absent' | 'both', its command values when it is one] for the fix's flow Id
export function _flow_state(t, fix) {
  const [, , cmds, nodes] = _lists(t);
  const fid = _s32(fix.flow);
  const c = cmds.filter((x) => x[0] === fid), n = nodes.filter((x) => x[0] === fid);
  if (c.length > 1 || n.length > 1 || (c.length && n.length)) return ['both', null];
  if (c.length) return ['command', { activationCount: c[0][1], triggeredResults: c[0][2] }];
  return [n.length ? 'node' : 'absent', null];
}
// the fix's state from the chapter, the completion records and the flow Id's place
export function _state(ch, records, flow) {
  if (flow === 'both') return 'unknown';
  if (records !== null && records.has(MAKING_GAINZ)) return 'done';
  if (flow === 'command') return 'armed';
  if (ch === null || records === null) return 'unknown';
  const [cur, done] = ch;
  if (done >= 4 || (cur || 0) > 4) return 'unknown';               // past Chapter 4 without Making Gainz
  if ((cur || 0) < 4 || !records.has(HEAVY_LIFTING)) return 'not_reached';
  return flow === 'node' ? 'stuck' : 'no_sign';
}

// The story fixes of this save: for each fix its state, canFix, the flow Id's place and the missions around it.
export function read(b) {
  const s = new fl.Save(b);
  let t;
  try {
    t = s.text(SEC);
    _lists(t);
  } catch {
    return { feature: FEATURE, fixes: [], problem: 'layout_changed', risk: 'experimental' };
  }
  const ch = socialposts.chapter(s);
  const records = socialposts._records(s);
  const fixes = FIXES.map((f) => {
    const [flow, cmd] = _flow_state(t, f);
    const state = _state(ch, records, flow);
    return { key: f.key, name: f.name, flowId: fl.hexid(f.flow), flow, command: cmd, state, canFix: state === 'stuck',
      status: f.status, chapterWindow: f.chapter,
      heavyLifting: records === null ? null : records.has(f.after),
      photoShoot: records === null ? null : records.has(PHOTO_SHOOT),
      makingGainz: records === null ? null : records.has(f.until) };
  });
  return { feature: FEATURE, fixes, risk: 'experimental', chapter: ch ? [...ch] : null };
}

// ---------------------------------------------------------------- writing
const sameSpan = (a, b) => a[0] === b[0] && a[1] === b[1];
// t with the element at span removed from the array starting at arr_s, with its separating comma
export function _array_without(t, arr_s, span) {
  const els = fl.elements(t, arr_s);
  const i = els.findIndex((x) => sameSpan(x, span));
  if (i < 0) throw new fl.FeatureError('layout_changed');
  if (els.length === 1) return fl.splice(t, span[0], span[1], '');
  if (i < els.length - 1) return fl.splice(t, span[0], els[i + 1][0], '');
  return fl.splice(t, els[i - 1][1], span[1], '');
}
// t with rec inserted as element number `at` of the array starting at arr_s
export function _array_insert(t, arr_s, at, rec) {
  const els = fl.elements(t, arr_s);
  if (!els.length) return fl.splice(t, arr_s + 1, arr_s + 1, rec);
  if (at < els.length) return fl.splice(t, els[at][0], els[at][0], rec + ',');
  return fl.splice(t, els.at(-1)[1], els.at(-1)[1], ',' + rec);
}
export function _record(keys, fix) {
  const vals = { [K_ID]: _s32(fix.flow), [K_ACT]: fix.activationCount, [K_TRIG]: fix.triggeredResults };
  return '{' + keys.map((k) => `"${k}":${vals[k]}`).join(',') + '}';
}
export const _sorted_unique = (ids) => ids.every((x, i) => i === 0 || ids[i - 1] < x);

// choice: {fix key: true} -> [new Buffer, log]. Moves the fix's flow Id from FlowNodeSaveData to FlowCommandSaveData,
// only when read() says 'stuck'; 'armed' is left as it is. Refusals: unknown_fix, fix_not_applicable (detail: the
// state), layout_changed, verify_failed.
export function apply(b, choice) {
  choice = choice || {};
  if (choice === null || typeof choice !== 'object' || Array.isArray(choice)) throw new fl.FeatureError('bad_request');
  const wanted = [];
  for (const [key, val] of Object.entries(choice)) {
    if (!val || (typeof val === 'object' && !Object.keys(val).length)) continue;   // Python: an empty {} or [] is false too
    if (val !== true) throw new fl.FeatureError('bad_request');
    if (!Object.hasOwn(BY_KEY, key)) throw new fl.FeatureError('unknown_fix');
    wanted.push(BY_KEY[key]);
  }
  if (!wanted.length) return [b, []];
  const s = new fl.Save(b);
  const before = s.text(SEC);
  const ch = socialposts.chapter(s);
  const records = socialposts._records(s);
  let t = before;
  const log = [];
  for (const fix of wanted) {
    const [flow] = _flow_state(t, fix);
    const state = _state(ch, records, flow);
    if (state === 'armed') continue;
    if (state !== 'stuck') throw new fl.FeatureError('fix_not_applicable', state);
    const fid = _s32(fix.flow);
    const [cmds_s, nodes_s, cmds, nodes] = _lists(t);
    const orders = new Set(cmds.map((c) => JSON.stringify(c[4])));
    if (!orders.size) orders.add(JSON.stringify(CMD_KEYS));          // the save's own key order (the game's, if empty)
    if (orders.size !== 1) throw new fl.FeatureError('layout_changed');
    const keys = JSON.parse([...orders][0]);
    if (!_sorted_unique(cmds.map((c) => c[0])) || !_sorted_unique(nodes.map((n) => n[0]))) throw new fl.FeatureError('layout_changed');
    const node_span = nodes.find(([i]) => i === fid)[1];
    if (t.slice(node_span[0], node_span[1]) !== `{"${K_ID}":${fid}}`) throw new fl.FeatureError('layout_changed');
    const at = cmds.filter((c) => c[0] < fid).length;
    const old_cmds = cmds.map((c) => [c[0], c[1], c[2]]);
    const old_nodes = nodes.map((n) => n[0]);
    // the node list comes after the command list: remove the node first, so the command spans hold
    if (nodes_s < cmds_s) throw new fl.FeatureError('layout_changed');
    t = _array_without(t, nodes_s, node_span);
    t = _array_insert(t, cmds_s, at, _record(keys, fix));
    // read back: the two lists are the old ones with exactly this move, still sorted, and nothing else changed
    const [, , new_cmds, new_nodes] = _lists(t);
    const want_cmds = [...old_cmds.slice(0, at), [fid, fix.activationCount, fix.triggeredResults], ...old_cmds.slice(at)];
    if (!isDeepStrictEqual(new_cmds.map((c) => [c[0], c[1], c[2]]), want_cmds) || !isDeepStrictEqual(new_nodes.map((n) => n[0]), old_nodes.filter((n) => n !== fid))) throw new fl.FeatureError('verify_failed');
    if (new_cmds.some((c) => !isDeepStrictEqual(c[4], keys))) throw new fl.FeatureError('verify_failed');
    if (!_sorted_unique(new_cmds.map((c) => c[0])) || !_sorted_unique(new_nodes.map((n) => n[0]))) throw new fl.FeatureError('verify_failed');
    if (new_nodes.some((n) => n[0] === fid) || new_cmds.filter((c) => c[0] === fid).length !== 1) throw new fl.FeatureError('verify_failed');
    log.push({ what: 'story_fix', fix: fix.key, label: 'Story fix: ' + fix.name, name: fix.name, flowId: fl.hexid(fix.flow),
      from: 'FlowNode', to: 'FlowCommand', activationCount: fix.activationCount, triggeredResults: fix.triggeredResults });
  }
  if (!log.length) return [b, []];
  // every byte of the section outside the two lists is unchanged, and the parsed section equals the original with
  // only the two lists differing
  const [c0, n0] = _spans(before), [c1, n1] = _spans(t);
  if (before.slice(0, c0) !== t.slice(0, c1) || before.slice(fl.value_end(before, c0), n0) !== t.slice(fl.value_end(t, c1), n1)
      || before.slice(fl.value_end(before, n0)) !== t.slice(fl.value_end(t, n1))) throw new fl.FeatureError('verify_failed');
  const d0 = loads(before), d1 = loads(t);
  const f0 = d0[SCRIPT][fl.key(SEC)][INNER][K_FLOW], f1 = d1[SCRIPT][fl.key(SEC)][INNER][K_FLOW];
  for (const k of [K_CMDS, K_NODES]) { delete f0[k]; delete f1[k]; }
  if (!isDeepStrictEqual(d0, d1)) throw new fl.FeatureError('verify_failed');
  s.set_text(SEC, t);
  const out = s.build();
  // every other section is byte-for-byte the one the game wrote
  const s2 = new fl.Save(out), orig = new fl.Save(b);
  if (s2.secs.length !== s.secs.length || s2.ents.length !== orig.ents.length || s2.ents.some((e, i) => e[0] !== orig.ents[i][0])) throw new fl.FeatureError('verify_failed');
  const idx = orig.index(SEC);
  orig.secs.forEach((x, i) => {
    if (i === idx ? s2.secs[i] !== t : x !== s2.secs[i]) throw new fl.FeatureError('verify_failed');
  });
  return [out, log];
}
