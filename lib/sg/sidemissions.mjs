// Port of NotHGM/save-garage engine/sidemissions.py (GPL-3.0, with the additional terms in NOTICE). Optional tasks
// recorded as done: the tasks a save has on offer, written the way the game writes a finished one (EXPERIMENTAL; from
// Save Garage pull request #128 by NexusRisen, reworked there for 1.51.0).
//
// The 100% checklist line OPTIONAL TASKS COMPLETED counts the optional tasks the game has recorded (tasks.mjs), which
// explains why recording a task that wasn't played is not offered by default: its own state stays behind and its
// reward is not given. This module is the opt-in experiment, limited to what game-written saves show:
//
// WHICH TASKS (sidemissionsdata.mjs)
//   * Only ids the game itself recorded as optional tasks (ScriptGameCompletion CompletionType 2 or 3) in a
//     game-written save, with the type the game gave them. No id is guessed from a name list.
//   * Never: choice groups (an either-or set of objectives where one completes and the others are withdrawn in the
//     same second, such as the heist crew choices), the missables Missed events handles, or a story record (REFUSED).
//   * Only what this save has on offer, as the save itself says: an ambient objective task is offered when its
//     objective is there with State 1 or 2. State 0 means withdrawn (missed, or another option was taken) and no
//     objective means not offered yet: both are refused. A task without an objective (a side mission) is offered when
//     its map entry is there without the done bit (the pin the game shows); with none it is not offered yet. A record,
//     objective or map entry already marked done without the rest is a shape the game doesn't write: refused.
//
// WHAT IS WRITTEN PER TASK (the shape a finished task has in the game-written saves)
//   * ScriptGameCompletion: the record {id, CompletionType}, inserted in signed-int32 order. Nothing else there changes.
//   * ScriptAmbientObjective: the objective's State 3 and Flags | 0x41 (every finished objective in those saves has
//     both bits), its record removed from the active list 0x94a3467d (which holds exactly the State 2 objectives in
//     every game-written save). Its time field is left as it is.
//   * Discovery: the map entry's done bit (0x80) added, or a new entry {id, 128} where the game-written saves have one.
//   * Stats: highestmedal of the task's own owner row 0 -> 1 (passed) where the row exists; sidetaskscompleted raised
//     to the recount of type 2 and 3 records (never lowered, the game's rule), its percentage and the 100% figure.
//   ScriptFlow, ContentTags and every other section are left byte for byte.
//
// CHECKED AFTER WRITING (verify): the rebuilt save is read again; every section other than the four above must be
// identical, and the four must parse to exactly the expected result worked out on the parsed original. Any difference
// raises verify_failed and nothing is saved.
//
// TESTED: NexusRisen loaded a PS5 save with every task of his catalog recorded (Dec 2026): it loads and plays. Not
// tested: whether the game still offers a recorded task, gives its reward, or carries on a side-mission strand.
// Save Garage offers it on PS5 saves only, the only platform it was tried on, and only with {experimental: true}; SaVIt
// edits PC saves, so it reads this part and its server refuses the write the same way (lib/store.mjs).
import { isDeepStrictEqual } from 'node:util';
import * as checklist from './checklist.mjs';
import * as fl from './featurelib.mjs';
import * as SMD from './sidemissionsdata.mjs';
import * as socialposts from './socialposts.mjs';
import * as tasks from './tasks.mjs';
import { loads } from './py.mjs';

export const FEATURE = 'sidemissions';
export const { SEC_COMPLETION, SEC_DISCOVERY, SEC_AMBIENT } = tasks;
export const EDITED = [SEC_COMPLETION, SEC_DISCOVERY, SEC_AMBIENT, fl.STATS];
export const SCRIPT = tasks.SCRIPT, INNER = tasks.SCRIPT_INNER;
export const { K_RECORDS, K_ID, K_TYPE, K_FLAGSTATE, K_NAME, K_STATEFLAGS, K_AO, K_AO_ID, K_AO_FLAGS, K_AO_STATE } = tasks;
export const K_ACTIVE = '$0x94a3467d';   // the active objectives' list: {Id, 0xbf79dde4}, exactly the State 2 ones
export const DONE_STATE = 3, DONE_FLAGS = 0x41, MAP_DONE = 0x80;
const OFFERED_STATES = [1, 2];
const OPTIONAL_TYPES = [2, 3];
export const MAX_PICK = 400;
export const STATUS = 'experimental';
export const TESTED = 'NexusRisen, PS5, Dec 2026: the save loads and plays. Not tested: rewards, re-offers, side-mission strands.';

export const _id = (v) => (v !== null && typeof v === 'object' ? parseInt(v.$data, 16) >>> 0 : Number(BigInt.asUintN(32, BigInt(v))));
export const _s32 = (x) => x | 0;
const hex = (h) => `0x${(h >>> 0).toString(16).padStart(8, '0')}`;

function _hexid(v) {
  if (Number.isInteger(v)) return v >>> 0;
  if (typeof v === 'string') {
    let s = v.trim().toLowerCase();
    if (s.startsWith('0x')) s = s.slice(2);
    if (s.length >= 1 && s.length <= 8 && /^[0-9a-f]+$/.test(s)) return parseInt(s, 16) >>> 0;
  }
  throw new fl.FeatureError('bad_request', `not a content id: ${JSON.stringify(v)}`);
}

// parsed [records list, objectives payload, Discovery payload] of the save
export function _docs(s) {
  const recs = tasks.script_payload(s.text(SEC_COMPLETION), SEC_COMPLETION)[K_RECORDS];
  const ao = tasks.script_payload(s.text(SEC_AMBIENT), SEC_AMBIENT);
  const disc = fl.payload(s.text(SEC_DISCOVERY), SEC_DISCOVERY);
  return [recs, ao, disc];
}

// [state, why] of one catalog task in this save
function _state(h, info, recs, objectives, pins) {
  if (OPTIONAL_TYPES.includes(recs.get(h))) return ['done', null];
  if (recs.has(h)) return ['refused', 'story_record'];
  const ao = objectives.get(h);
  if (ao !== undefined) {
    if (OFFERED_STATES.includes(ao)) return ['offered', null];
    if (ao === 0) return ['withdrawn', null];          // missed, or another option was taken
    return ['refused', 'objective_state'];             // State 3 with no record: not a shape the game writes
  }
  if (info.objective) return ['not_offered', null];    // its objective isn't there yet
  const flags = pins.get(h);
  if (flags !== undefined && flags & MAP_DONE) return ['refused', 'map_state'];   // marked done on the map with no record
  if (flags !== undefined && info.map) return ['offered', null];                  // a side mission with its map pin up
  return ['not_offered', null];
}

function _chapter(s) {
  const ch = socialposts.chapter(s);
  return ch ? (ch[0] || ch[1]) : null;
}

function _scan(b) {
  const s = new fl.Save(b);
  const [recs_l, ao, disc] = _docs(s);
  const recs = new Map(recs_l.map((e) => [_id(e[K_ID]), Number(e[K_TYPE])]));
  const objectives = new Map((ao[K_AO] || []).map((e) => [_id(e[K_AO_ID]), Number(e[K_AO_STATE])]));
  const pins = new Map((disc[K_FLAGSTATE] || []).map((e) => [_id(e[K_NAME]), Number(e[K_STATEFLAGS])]));
  const chapter = _chapter(s);
  const states = new Map([...SMD.TASKS].map(([h, info]) => [h, _state(h, info, recs, objectives, pins)]));
  return [s, recs, chapter, states];
}

// The catalog's tasks with their state in this save: done, offered (can be recorded), withdrawn, not_offered or
// refused; and the optional-tasks counter.
export function read(b) {
  const [s, recs, chapter, states] = _scan(b);
  const st = new fl.Stats(s.text(fl.STATS));
  const rows = [];
  for (const [h, info] of SMD.TASKS) {
    const [state, why] = states.get(h);
    rows.push({ id: fl.hexid(h), title: info.title, kind: info.objective ? 'objective' : 'mission',
      chapter: info.chapter, players: info.players, state, why });
  }
  const count = {};
  for (const r of rows) count[r.state] = (count[r.state] || 0) + 1;
  return { feature: FEATURE, status: STATUS, tested: TESTED, chapter, tasks: rows, count,
    records: [...recs.values()].filter((t) => OPTIONAL_TYPES.includes(t)).length,
    counter: st.value(...tasks.COUNTER), of: SMD.TASKS.size };
}

// the ids to record: choice.tasks is 'offered' (every offered one) or a list of ids, each of which must be offered
function _picked(choice, states) {
  const want = choice.tasks;
  if (want === 'offered') return [...states].filter(([, [st]]) => st === 'offered').map(([h]) => h);
  if (!Array.isArray(want) || !want.length || want.length > MAX_PICK) {
    throw new fl.FeatureError('bad_request', `tasks must be "offered" or a list of 1 to ${MAX_PICK} ids`);
  }
  const out = [];
  for (const v of want) {
    const h = _hexid(v);
    if (SMD.REFUSED.has(h)) throw new fl.FeatureError('task_refused', `${fl.hexid(h)}: ${SMD.REFUSED.get(h)}`);
    if (!SMD.TASKS.has(h)) throw new fl.FeatureError('task_unknown', fl.hexid(h));
    const state = states.get(h)[0];
    if (state === 'done') continue;
    if (state !== 'offered') throw new fl.FeatureError(`task_${state}`, fl.hexid(h));
    if (!out.includes(h)) out.push(h);
  }
  return out;
}

// an objective element with State 3 and the flags, the rest of its text (key order, time) as it was
function _ao_entry(t, start, end, flags) {
  let raw = t.slice(start, end);
  const [fs, fe] = fl.member(raw, 0, K_AO_FLAGS);
  const [ss, se] = fl.member(raw, 0, K_AO_STATE);
  const parts = [[fs, fe, String(flags)], [ss, se, String(DONE_STATE)]].sort((a, z) => z[0] - a[0]);
  for (const [a, z, v] of parts) raw = raw.slice(0, a) + v + raw.slice(z);
  return raw;
}

// Text edits of the three sections -> expected parsed [records, objectives payload, Discovery payload]
export function _write(s, picked) {
  const pick = new Set(picked);
  const [recs_l, ao, disc] = _docs(s);
  const exp_recs = structuredClone(recs_l), exp_ao = structuredClone(ao), exp_disc = structuredClone(disc);

  // ScriptGameCompletion: new records in signed-int32 order, the others' text untouched
  let t = s.text(SEC_COMPLETION);
  let [arr_s, arr_e] = fl.walk(t, SCRIPT, fl.key(SEC_COMPLETION), INNER, K_RECORDS);
  const items = fl.elements(t, arr_s).map(([a, z]) => [_id(loads(t.slice(a, z))[K_ID]), t.slice(a, z)]);
  const have = new Set(items.map(([h]) => h));
  for (const h of picked) {
    if (have.has(h)) throw new fl.FeatureError('verify_failed', `record ${fl.hexid(h)} already there`);
    const type = SMD.TASKS.get(h).type;
    items.push([h, `{"${K_ID}":{"$data":"${hex(h)}"},"${K_TYPE}":${type}}`]);
    exp_recs.push({ [K_ID]: { $data: hex(h) }, [K_TYPE]: type });
  }
  items.sort((a, z) => _s32(a[0]) - _s32(z[0]));
  exp_recs.sort((a, z) => _s32(_id(a[K_ID])) - _s32(_id(z[K_ID])));
  s.set_text(SEC_COMPLETION, fl.splice(t, arr_s, arr_e, `[${items.map(([, raw]) => raw).join(',')}]`));

  // ScriptAmbientObjective: State 3 + Flags | 0x41 in place, the records out of the active list
  t = s.text(SEC_AMBIENT);
  [arr_s, arr_e] = fl.walk(t, SCRIPT, fl.key(SEC_AMBIENT), INNER, K_AO);
  const out = [], changed = new Set();
  for (const [a, z] of fl.elements(t, arr_s)) {
    const e = loads(t.slice(a, z)), h = _id(e[K_AO_ID]);
    if (pick.has(h)) { out.push(_ao_entry(t, a, z, Number(e[K_AO_FLAGS]) | DONE_FLAGS)); changed.add(h); } else out.push(t.slice(a, z));
  }
  if (changed.size) {
    t = fl.splice(t, arr_s, arr_e, `[${out.join(',')}]`);
    for (const e of exp_ao[K_AO]) {
      if (changed.has(_id(e[K_AO_ID]))) { e[K_AO_STATE] = DONE_STATE; e[K_AO_FLAGS] = Number(e[K_AO_FLAGS]) | DONE_FLAGS; }
    }
  }
  let act = null;
  try { act = fl.walk(t, SCRIPT, fl.key(SEC_AMBIENT), INNER, K_ACTIVE); } catch (e) { if (!(e instanceof fl.FeatureError)) throw e; }
  if (act) {
    const all = fl.elements(t, act[0]);
    const keep = all.filter(([a, z]) => !pick.has(_id(loads(t.slice(a, z))[K_AO_ID]))).map(([a, z]) => t.slice(a, z));
    if (keep.length !== all.length) {
      t = fl.splice(t, act[0], act[1], `[${keep.join(',')}]`);
      exp_ao[K_ACTIVE] = exp_ao[K_ACTIVE].filter((e) => !pick.has(_id(e[K_AO_ID])));
    }
  }
  s.set_text(SEC_AMBIENT, t);

  // Discovery: the done bit on the task's map entry, or a new entry where the game-written saves have one
  t = s.text(SEC_DISCOVERY);
  [arr_s, arr_e] = fl.walk(t, fl.CODE, fl.key(SEC_DISCOVERY), K_FLAGSTATE);
  const pins = [], seen = new Set();
  for (const [a, z] of fl.elements(t, arr_s)) {
    let raw = t.slice(a, z);
    const e = loads(raw), h = _id(e[K_NAME]), f = Number(e[K_STATEFLAGS]);
    seen.add(h);
    if (pick.has(h) && !(f & MAP_DONE)) {
      const [vs, ve] = fl.member(raw, 0, K_STATEFLAGS);
      raw = raw.slice(0, vs) + String(f | MAP_DONE) + raw.slice(ve);
    }
    pins.push(raw);
  }
  for (const e of exp_disc[K_FLAGSTATE]) if (pick.has(_id(e[K_NAME]))) e[K_STATEFLAGS] = Number(e[K_STATEFLAGS]) | MAP_DONE;
  for (const h of picked) {
    if (!seen.has(h) && SMD.TASKS.get(h).map) {
      pins.push(`{"${K_NAME}":{"$data":"${hex(h)}"},"${K_STATEFLAGS}":${MAP_DONE}}`);
      exp_disc[K_FLAGSTATE].push({ [K_NAME]: { $data: hex(h) }, [K_STATEFLAGS]: MAP_DONE });
    }
  }
  s.set_text(SEC_DISCOVERY, fl.splice(t, arr_s, arr_e, `[${pins.join(',')}]`));
  return [exp_recs, exp_ao, exp_disc];
}

// parsed JSON with every {"$data": hex} id lower-cased and every integer a Number, for comparing
function _norm(v) {
  if (typeof v === 'bigint') return Number(v);
  if (Array.isArray(v)) return v.map(_norm);
  if (v !== null && typeof v === 'object') {
    const ks = Object.keys(v);
    if (ks.length === 1 && ks[0] === '$data' && typeof v.$data === 'string') return { $data: v.$data.toLowerCase() };
    return Object.fromEntries(ks.map((k) => [k, _norm(v[k])]));
  }
  return v;
}

// a stats row's key in verify's stat_changes: `${base},${qual},${owner}` hashes, as fl.Stats indexes its rows
export const stat_key = (base, qual, owner) => `${fl.h(base)},${qual ? fl.h(qual) : 0},${fl.h(owner)}`;
function _stat_rows(txt) {
  const st = new fl.Stats(txt), out = new Map();
  for (const [k, [g, r]] of st.where) out.set(k, st.groups[g].value[r]);
  return out;
}

// Read the rebuilt save again and compare it with what was meant (expect: parsed records, objectives payload,
// Discovery payload; stat_changes: Map stat_key -> new value). FeatureError('verify_failed').
export function verify(orig, out, expect, stat_changes = new Map()) {
  const s0 = new fl.Save(orig), s1 = new fl.Save(out);
  if (s0.secs.length !== s1.secs.length) throw new fl.FeatureError('verify_failed', 'section count');
  const edited = new Set(EDITED.map((x) => s0.index(x)));
  for (let i = 0; i < s0.secs.length; i++) {
    if (!edited.has(i) && s0.secs[i] !== s1.secs[i]) throw new fl.FeatureError('verify_failed', `section ${i} changed`);
  }
  const [recs, ao, disc] = _docs(s1);
  for (const [name, got, want] of [['records', recs, expect[0]], ['objectives', ao, expect[1]], ['map', disc, expect[2]]]) {
    if (!isDeepStrictEqual(_norm(got), _norm(want))) throw new fl.FeatureError('verify_failed', name);
  }
  const ids = recs.map((e) => _id(e[K_ID]));
  const sorted = [...ids].sort((a, z) => _s32(a) - _s32(z));
  if (ids.some((x, i) => x !== sorted[i]) || ids.length !== new Set(ids).size) throw new fl.FeatureError('verify_failed', 'record order');
  const before = _stat_rows(s0.text(fl.STATS)), after = _stat_rows(s1.text(fl.STATS));
  if (before.size !== after.size || [...after.keys()].some((k) => !before.has(k))) throw new fl.FeatureError('verify_failed', 'stats rows');
  for (const [k, v] of after) {
    const want = stat_changes.has(k) ? stat_changes.get(k) : before.get(k);
    const fv = typeof v === 'number' && !Number.isInteger(v), fw = typeof want === 'number' && !Number.isInteger(want);
    if (fv || fw ? fl.f32(Number(v)) !== fl.f32(Number(want)) : Number(v) !== Number(want)) throw new fl.FeatureError('verify_failed', `stat ${k}`);
  }
}

// choice: {experimental: true, tasks: 'offered' | [content ids]} -> [new bytes, log]. Every id must be offered in this
// save (read: state 'offered'); 'offered' takes them all. Refused: choice-group options, missables, ids not in the
// catalog, and any pick without experimental true.
export function apply(b, choice = null) {
  if (choice === null || typeof choice !== 'object' || Array.isArray(choice)) throw new fl.FeatureError('bad_request');
  if (choice.experimental !== true) throw new fl.FeatureError('experimental_off', 'recording optional tasks is experimental');
  const [s, recs, , states] = _scan(b);
  const picked = _picked(choice, states);
  if (!picked.length) return [b, []];                 // everything picked is already done
  const expect = _write(s, picked);

  const st = new fl.Stats(s.text(fl.STATS));
  let medals = 0;
  for (const h of picked) {
    if (st.value('highestmedal', 0, h) === 0) { st.set('highestmedal', 0, 1, `Optional task ${fl.hexid(h)} passed`, h); medals++; }
  }
  const before = [...recs.values()].filter((t) => OPTIONAL_TYPES.includes(t)).length;
  const count = before + picked.length;
  const cur = st.value(...tasks.COUNTER);
  if (cur !== null && count > cur) st.set(tasks.COUNTER[0], tasks.COUNTER[1], count, 'Optional tasks completed');
  const new_cnt = Math.max(cur || 0, count);
  if (st.value(...tasks.PCT) !== null) st.set(tasks.PCT[0], tasks.PCT[1], tasks.percent_for(new_cnt), 'Optional tasks, part of 100% completion');
  checklist.refresh_overall(st);
  const { base: A, qual: Q, owner: O } = st.tables;
  const stat_changes = new Map([...st.changes.values()].map((c) => [`${A[c.base]},${Q[c.qual]},${O[c.owner]}`, c.newValue]));
  const [txt, slog] = st.apply();
  if (slog.length) s.set_text(fl.STATS, txt);
  const out = s.build();
  verify(b, out, expect, stat_changes);
  const log = [{ what: 'optional_tasks', label: 'Optional tasks recorded as done', from: before, to: count,
    ids: picked.map((h) => fl.hexid(h)), medals, confidence: STATUS }, ...slog];
  return [out, log];
}
