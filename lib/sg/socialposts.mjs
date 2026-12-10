// Port of NotHGM/save-garage engine/socialposts.py (GPL-3.0, with the additional terms in NOTICE).
// Experimental "Missed events": re-offer a missed, time-limited side activity. The 1010 x Grotti Collab comes back by
// marking its announcement post read in SocialMediaPostSaveData (tested in game: issues #29 and #68); No Paws Clause
// comes back by putting back what the save held before Chase was met (experimental, not tested on a PS5 yet); Bad
// Driver! is detected only. The Python module's notes say where each lives, what marks it and what is written.
// Credit: eversi1ver and the GTA forum post with the "entry 89, 0 -> 1" method, Kumima (issue #68), and dewrano for
// the PS5 test and the No Paws Clause captures.
import { isDeepStrictEqual } from 'node:util';
import * as fl from './featurelib.mjs';
import { loads, pint, u32 } from './py.mjs';

export const FEATURE = 'missedEvents';
export const SEC = 0x557e6aef;                                  // ScriptSocialMedia
export const SCRIPT = '$0x24d043f2';                            // ScriptSaveBlock wrapper
export const INNER = '$0x45a134ec';
export const K_POSTS = '$0x480afae2';                           // SocialMediaPostSaveData: the fixed post table
export const K_POSTID = '$0x08a36043';                          // PostId, written as {"$data":"0x........"}
export const K_PFLAGS = '$0x56350faf';                          // PostStateFlags, a plain integer

// mode -> the PostStateFlags value it writes. 'read' is the forum method; 'delivered' a game-written fallback.
export const MODES = { read: 1, delivered: 131075 };
export const DEFAULT_MODE = 'read';

export const EVENTS = [
  { key: 'collab1010', post: 0x5f5eeb7e, slot: 89, account: 0xed8520c2, name: '1010 x Grotti Collab', chapter: 3, status: 'tested', donePost: 0x7ee3eb93 },
];
export const BY_KEY = Object.fromEntries(EVENTS.map((e) => [e.key, e]));
export const SEEN = 0x10001;                                    // bit 0 (Lucia) / 16 (Jason): the post has been opened

export const NP_BOOLS = new Map([[0x170620f5, true], [0x2831d744, false], [0x2cd19999, true], [0xaa20df6a, true]]);   // written when Chase is killed
export const NOPAWS_REOFFER = true;
export const NP_MET = 0x222ce3c0;                               // Int: the encounter happened (either outcome)
export const NP_TAG = 0x289f15b1;                               // ContentTags: the encounter is over (both outcomes)
export const NP_RESCUED_TAG = 0x0308b043;                       // ContentTags: Chase was rescued (read only, never written)
export const NP_FLOW_DONE = [0x7393ef18, 0xed699cde];           // ScriptFlow done list: the encounter's node, its "killed" node
export const NP_FLOW_WAIT = 0xa3cc9723;                         // ScriptFlow active list: the node waiting for the encounter
export const NP_FLOW_WAIT_ROW = `{"$0xe30a73b2":${NP_FLOW_WAIT - 2 ** 32},"$0xfd24cf9c":1,"$0x7c27f103":0}`;   // as the game writes it
export const MISSABLES = [
  { key: 'noPawsClause', name: 'No Paws Clause', chapter: 3, kind: 'encounter', label: 0x4e808b50,
    missed: [['bools', NP_BOOLS], ['article', 0xed837404]],
    done: [['int', NP_MET], ['post', 0x43eb0f17]], doneGrade: 'confirmed', reoffer: 'experimental' },
  { key: 'badDriver', name: 'Bad Driver!', chapter: 4, kind: 'task', done: [['record', 0x0aabbf63]], closed: 4, doneGrade: 'confirmed' },
];
export const MISSABLE_KEYS = new Set(MISSABLES.map((m) => m.key));
export const REOFFER_MISSABLES = new Set(MISSABLES.filter((m) => m.reoffer).map((m) => m.key));

// ---------------------------------------------------------------- other stores read for the states (read only)
export const SEC_TAGS = 0x8496351d;                             // ContentTags (code block)
export const CODE = '$0x7a47cb05';
export const K_ACTIVE_TAGS = '$0x87fcfc4b', K_TAG_ID = '$0x964561c1';
export const SEC_NEWS = 0x94038a79;                             // ScriptNewsApp (script block)
export const K_ARTICLES = '$0xfd98f03c', K_ARTICLE_ID = '$0x4e58752b';
export const SEC_COMPLETION = 0x5299e475;                       // ScriptGameCompletion (script block)
export const K_RECORDS = '$0x7ed0c5af', K_RECORD_ID = '$0xea0ddfb4';
// flowchapterN / flowchapterNcomplete, by joaat
export const CHAPTER_TAGS = new Map([[0x01612dbb, 1], [0x63f7f2eb, 2], [0x35c1167e, 3], [0x47b03a5c, 4], [0x98175b29, 5]]);
export const CHAPTER_DONE_TAGS = new Map([[0xb09393b7, 1], [0xb3156907, 2], [0xcc9b51b9, 3], [0x009dfbed, 4]]);
export const SEC_SCP = 0xc5c89169;                              // ScriptContentPersistent (script block)
export const K_GP_INTS = '$0x0924889d', K_GP_BOOLS = '$0x7e28a2a9';   // GlobalPersistentIntData / GlobalPersistentBoolData
export const K_GP_ID = '$0x6098a50e', K_GP_VAL = '$0xf4e53011';       // each entry: {key: {"$data": "0x........"}, value}
export const SEC_FLOW = 0xd9851844;                             // ScriptFlow (script block)
export const K_FLOW = '$0xb1c573d9';
export const K_FLOW_ACTIVE = '$0xaabfe8db', K_FLOW_DONE = '$0xe528edb8';   // active nodes {id, fd24cf9c, 7c27f103}; done nodes {id}
export const K_FLOW_ID = '$0xe30a73b2';                         // a signed 32-bit int; both lists are sorted by it

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isInt = (x) => (typeof x === 'number' && Number.isInteger(x)) || typeof x === 'bigint';
// Python ==, for the bool and int values these lists hold (True == 1)
const pyEq = (a, b) => a === b || ((typeof a === 'boolean' || typeof b === 'boolean') && isInt(a) !== isInt(b) && Number(a) === Number(b));
const falsy = (v) => !v || (Array.isArray(v) && !v.length) || (isObj(v) && !Object.keys(v).length);
const HEX = /^\s*(0x)?[0-9a-f]+\s*$/i;

// ---------------------------------------------------------------- reading the post table
// [posts-array start, [[slot start, slot end]]] of SocialMediaPostSaveData
export function _posts(t) {
  const [inner_s] = fl.walk(t, SCRIPT, fl.key(SEC), INNER);
  const [posts_s] = fl.member(t, inner_s, K_POSTS);
  return [posts_s, fl.elements(t, posts_s)];
}
// {key: [value start, value end]} of one post slot object
export function _fields(t, span) {
  return Object.fromEntries(fl.members(t, span[0]).map(([k, vs, ve]) => [k, [vs, ve]]));
}
// the PostId of a slot (a Number), from {"$data":"0x........"}
export function _post_id(t, span) {
  const f = _fields(t, span)[K_POSTID];
  if (!f) throw new fl.FeatureError('layout_changed');
  const d = fl.members(t, f[0]).find(([k]) => k === '$data');
  if (!d) throw new fl.FeatureError('layout_changed');
  const tok = t.slice(d[1] + 1, d[2] - 1);
  if (!HEX.test(tok)) throw new fl.FeatureError('layout_changed');
  return u32(parseInt(tok, 16));
}
export const _flags_span = (t, span) => {
  const f = _fields(t, span)[K_PFLAGS];
  if (!f) throw new fl.FeatureError('layout_changed');
  return f;
};
// index of the slot holding this post id, or null
export function _find(t, els, post) {
  const needle = `"$data":"0x${fl.hexid(post)}"`;
  for (let i = 0; i < els.length; i++) {
    const at = t.indexOf(needle, els[i][0]);
    if (at !== -1 && at + needle.length <= els[i][1]) return i;
  }
  return null;
}
// [index, [flags start, flags end], current flags] for an event's post, or [null, null, null] when it isn't there yet.
// The fixed slot is checked first (the forum method's entry number), then the whole table.
export function _state(t, els, ev) {
  let idx = ev.slot;
  if (!(idx >= 0 && idx < els.length) || _post_id(t, els[idx]) !== ev.post) {
    idx = _find(t, els, ev.post);
    if (idx === null) return [null, null, null];
  }
  const [fs, fe] = _flags_span(t, els[idx]);
  return [idx, [fs, fe], pint(t.slice(fs, fe))];
}
// an id written as {"$data":"0x........"} (or a plain int) -> unsigned Number, else null
export function _id(v) {
  if (isObj(v)) {
    v = v.$data;
    return typeof v === 'string' && HEX.test(v) ? u32(parseInt(v, 16)) : null;
  }
  return isInt(v) ? u32(v) : null;
}
// parsed payload of a section, or null when the save has no such section or another layout
export function _section_doc(save, sec, wrapper) {
  try {
    const d = loads(save.text(sec));
    return (wrapper === 'code' ? d[CODE][fl.key(sec)] : d[SCRIPT][fl.key(sec)][INNER]) ?? null;
  } catch { return null; }
}
// [chapter in progress or null, highest chapter completed] from the content tags, or null when unreadable
export function chapter(save) {
  const d = _section_doc(save, SEC_TAGS, 'code');
  if (!isObj(d) || !Array.isArray(d[K_ACTIVE_TAGS])) return null;
  const tags = new Set(d[K_ACTIVE_TAGS].filter(isObj).map((e) => _id(e[K_TAG_ID])));
  const cur = [...CHAPTER_TAGS].filter(([h]) => tags.has(h)).map(([, n]) => n);
  const done = [...CHAPTER_DONE_TAGS].filter(([h]) => tags.has(h)).map(([, n]) => n);
  if (!cur.length && !done.length) return null;
  return [cur.length ? Math.max(...cur) : null, done.length ? Math.max(...done) : 0];
}
function idSet(save, sec, list, k) {
  const d = _section_doc(save, sec, 'script');
  if (!isObj(d) || !Array.isArray(d[list])) return null;
  return new Set(d[list].filter(isObj).map((e) => _id(e[k])));
}
export const _articles = (save) => idSet(save, SEC_NEWS, K_ARTICLES, K_ARTICLE_ID);
export const _records = (save) => idSet(save, SEC_COMPLETION, K_RECORDS, K_RECORD_ID);
// true / false / null (unknown): has the save reached chapter n?
export function _reached(ch, n) {
  if (ch === null) return null;
  const [cur, done] = ch;
  return done >= n || (cur || 0) >= n;
}
// the collab post's state
export function _post_state(ch, present, flags, done = false) {
  if (!present) return 'not_reached';
  if (done) return 'done';
  if (flags & SEEN) return 'opened';
  return ch !== null && ch[1] >= 3 ? 'missed' : 'unopened';
}
// [Map of GlobalPersistentBoolData key -> [values], the same of GlobalPersistentIntData], or null
export function _globals(save) {
  const d = _section_doc(save, SEC_SCP, 'script');
  if (!isObj(d)) return null;
  const out = [];
  for (const k of [K_GP_BOOLS, K_GP_INTS]) {
    const lst = d[k];
    if (!Array.isArray(lst)) return null;
    const got = new Map();
    for (const e of lst) {
      const h = isObj(e) ? _id(e[K_GP_ID]) : null;
      if (h === null || !Object.hasOwn(e, K_GP_VAL)) return null;
      if (!got.has(h)) got.set(h, []);
      got.get(h).push(e[K_GP_VAL]);
    }
    out.push(got);
  }
  return out;
}
// true when every key of want is in the bool list once, with exactly that value
export function _bools_match(bools, want) {
  for (const [k, v] of want) { const got = bools.get(k); if (!got || got.length !== 1 || !pyEq(got[0], v)) return false; }
  return true;
}
// [state, evidence] of a missable: 'missed', 'done' ('done_likely'), 'open', 'not_reached' or 'unknown'. Missed first.
export function _missable_state(m, ch, articles, post_ids, records, gp = null) {
  const [bools, ints] = gp || [null, null];
  const stores = { article: articles, post: post_ids, record: records, int: ints };
  for (const [kind, x] of m.missed || []) {
    if (kind === 'bools') {
      if (bools !== null && _bools_match(bools, x)) return ['missed', ['bools', [...x.keys()].map(fl.hexid).join('/')]];
    } else if (stores[kind] !== null && stores[kind].has(x)) return ['missed', [kind, fl.hexid(x)]];
  }
  for (const [kind, x] of m.done || []) {
    if (stores[kind] !== null && stores[kind].has(x)) return [m.doneGrade === 'confirmed' ? 'done' : 'done_likely', [kind, fl.hexid(x)]];
  }
  const reached = _reached(ch, m.chapter);
  if ('closed' in m && ch !== null && ch[1] >= m.closed) {
    if (m.done.every(([k]) => stores[k] !== null)) return ['missed', ['chapter', String(m.closed)]];
    return ['unknown', null];
  }
  if (reached === null) return ['unknown', null];
  if (!reached) return ['not_reached', null];
  return ['closed' in m ? 'unknown' : 'open', null];
}

// ---------------------------------------------------------------- No Paws Clause re-offer (experimental)
export const NP_EMPTY = { ints: [], bools: [], tags: [], flowDone: [], flowWait: false };
// an unsigned 32-bit id as the signed int ScriptFlow writes
export const _signed = (h) => (h & 0x80000000 ? h - 2 ** 32 : h);
// [active ids, done ids, Map id -> [active entries]] of ScriptFlow, ids unsigned, or null
export function _flow(save) {
  const d = _section_doc(save, SEC_FLOW, 'script');
  try {
    const f = d[K_FLOW];
    const act = f[K_FLOW_ACTIVE], done = f[K_FLOW_DONE];
    const id = (e) => { const v = e[K_FLOW_ID]; if (!isInt(v)) throw new TypeError('flow id'); return u32(v); };
    const rows = new Map();
    for (const e of act) { const i = id(e); if (!rows.has(i)) rows.set(i, []); rows.get(i).push(e); }
    return [act.map(id), done.map(id), rows];
  } catch { return null; }
}
// [tag id] of ActiveContentTags as the save lists them, or null
export function _tag_ids(save) {
  const d = _section_doc(save, SEC_TAGS, 'code');
  if (!isObj(d) || !Array.isArray(d[K_ACTIVE_TAGS])) return null;
  return d[K_ACTIVE_TAGS].map((e) => (isObj(e) ? _id(e[K_TAG_ID]) : null));
}
// what the re-offer changes in this parsed save, only what is there to change; event_layout when any of it isn't as
// the game writes it
export function _nopaws_plan(s) {
  const gp = _globals(s);
  if (gp === null) throw new fl.FeatureError('event_layout');
  const [bools, ints] = gp;
  const have = [...NP_BOOLS.keys()].filter((k) => bools.has(k));
  if (have.length && !_bools_match(bools, NP_BOOLS)) throw new fl.FeatureError('event_layout');
  const met = ints.get(NP_MET);
  if (met !== undefined && (met.length !== 1 || !isInt(met[0]))) throw new fl.FeatureError('event_layout');
  const tags = _tag_ids(s), flow = _flow(s);
  if (tags === null || tags.includes(null) || flow === null || tags.filter((x) => x === NP_TAG).length > 1) throw new fl.FeatureError('event_layout');
  const [, done, rows] = flow;
  if (NP_FLOW_DONE.some((h) => done.filter((x) => x === h).length > 1) || (rows.get(NP_FLOW_WAIT) || []).length > 1) throw new fl.FeatureError('event_layout');
  const wait = rows.get(NP_FLOW_WAIT);
  if (wait && !isDeepStrictEqual(wait[0], { [K_FLOW_ID]: _signed(NP_FLOW_WAIT), '$0xfd24cf9c': 1, '$0x7c27f103': 0 })) throw new fl.FeatureError('event_layout');
  return { ints: met !== undefined ? [NP_MET] : [], bools: have, tags: tags.includes(NP_TAG) ? [NP_TAG] : [],
    flowDone: NP_FLOW_DONE.filter((h) => done.includes(h)), flowWait: !wait };
}
// [ids the re-offer removes, ids it puts back] as hex strings
export const _plan_keys = (plan) => [[...plan.ints, ...plan.bools, ...plan.tags, ...plan.flowDone].map(fl.hexid), plan.flowWait ? [fl.hexid(NP_FLOW_WAIT)] : []];
// read()'s re-offer fields for No Paws Clause
export function _nopaws_info(s, state) {
  if (state !== 'missed') return { canReoffer: false, alreadyOn: false, reason: 'not_missed', remove: [], restore: [] };
  let keys, back;
  try { [keys, back] = _plan_keys(_nopaws_plan(s)); } catch (e) {
    if (!(e instanceof fl.FeatureError)) throw e;
    return { canReoffer: false, alreadyOn: false, reason: 'layout', remove: [], restore: [] };
  }
  const todo = Boolean(keys.length || back.length);
  if (!NOPAWS_REOFFER) return { canReoffer: false, alreadyOn: !todo, reason: 'not_working', remove: keys, restore: back };
  return { canReoffer: todo, alreadyOn: !todo, reason: todo ? null : 'nothing_to_remove', remove: keys, restore: back };
}

// The missed events of this save: the post events (present, slot, flags, alreadyOn, state, canReoffer) and the other
// missables (state, evidence; No Paws Clause also canReoffer, alreadyOn, remove, restore).
export function read(b) {
  const s = new fl.Save(b);
  const t = s.text(SEC);
  let els;
  try { [, els] = _posts(t); } catch { return { feature: FEATURE, events: [], problem: 'layout_changed', risk: 'tested' }; }
  const ch = chapter(s);
  let post_ids;
  try { post_ids = new Set(els.map((span) => _post_id(t, span))); } catch { post_ids = null; }
  const events = [];
  for (const ev of EVENTS) {
    const [idx, , flags] = _state(t, els, ev);
    const present = idx !== null;
    const state = _post_state(ch, present, flags || 0, Boolean(post_ids && post_ids.size && post_ids.has(ev.donePost)));
    events.push({ key: ev.key, name: ev.name, kind: 'post', post: fl.hexid(ev.post), account: fl.hexid(ev.account),
      slot: present ? idx : ev.slot, present, flags: present ? flags : null,
      alreadyOn: Boolean(present && Object.values(MODES).includes(flags)), state,
      canReoffer: state === 'missed' || state === 'unopened', status: ev.status, chapterWindow: ev.chapter });
  }
  const articles = _articles(s), records = _records(s), gp = _globals(s);
  for (const m of MISSABLES) {
    const [state, evidence] = _missable_state(m, ch, articles, post_ids, records, gp);
    let ev = { key: m.key, name: m.name, kind: m.kind, state, evidence: evidence ? [...evidence] : null, canReoffer: false,
      status: null, reason: 'edit_unknown', chapterWindow: m.chapter };
    if (m.label != null) ev.label = fl.hexid(m.label);
    if (m.reoffer) ev = { ...ev, ..._nopaws_info(s, state), status: m.reoffer };
    events.push(ev);
  }
  return { feature: FEATURE, events, values: { ...MODES }, default: DEFAULT_MODE, risk: 'tested', chapter: ch ? [...ch] : null };
}

// ---------------------------------------------------------------- writing
// [[post id, flags]] of every slot: proves an edit changed only the slots it meant to
export function _pairs(t) {
  const [, els] = _posts(t);
  return els.map((s) => { const [fs, fe] = _flags_span(t, s); return [_post_id(t, s), pint(t.slice(fs, fe))]; });
}

// choice: {event key: true | 'read' | 'delivered'}; for 'noPawsClause': true (or 'remove'). -> [new Buffer, log]
export function apply(b, choice) {
  choice = choice || {};
  if (!isObj(choice)) throw new fl.FeatureError('bad_request');
  const wanted = new Map();
  let nopaws = false;
  for (const [key, val] of Object.entries(choice)) {
    if (falsy(val)) continue;
    if (REOFFER_MISSABLES.has(key)) {
      if (val !== true && val !== 'remove') throw new fl.FeatureError('bad_request');
      nopaws = true;
      continue;
    }
    if (MISSABLE_KEYS.has(key)) throw new fl.FeatureError('not_reofferable');     // detected only
    if (!Object.hasOwn(BY_KEY, key)) throw new fl.FeatureError('unknown_event');
    const mode = val === true ? DEFAULT_MODE : val;
    if (typeof mode !== 'string' || !Object.hasOwn(MODES, mode)) throw new fl.FeatureError('bad_request');
    wanted.set(key, mode);
  }
  let log = [];
  if (wanted.size) [b, log] = _apply_posts(b, wanted);
  if (nopaws) {
    let more;
    [b, more] = _apply_nopaws(b);
    log = [...log, ...more];
  }
  return [b, log];
}

// Map event key -> mode => [new Buffer, log]: the post events' bits, added to what the slot holds
export function _apply_posts(b, wanted) {
  const s = new fl.Save(b);
  let t = s.text(SEC);
  const [posts_s, els] = _posts(t);
  const plans = [];                                             // [event, index, [flags start, end], old, new, mode]
  for (const [key, mode] of wanted) {
    const ev = BY_KEY[key];
    const [idx, span, old] = _state(t, els, ev);
    if (idx === null) throw new fl.FeatureError('post_missing');
    const nw = old | MODES[mode];
    if (old !== nw) plans.push([ev, idx, span, old, nw, mode]);
  }
  if (!plans.length) return [b, []];
  const before = t;
  const posts_end = fl.value_end(before, posts_s);
  for (const [, , [fs, fe], old, nw] of [...plans].sort((p, q) => q[2][0] - p[2][0])) {
    if (pint(t.slice(fs, fe)) !== old) throw new fl.FeatureError('verify_failed');
    t = fl.splice(t, fs, fe, String(nw));
  }
  // read back: the same table size, only the planned slots changed, by exactly the planned value
  const [new_posts_s, new_els] = _posts(t);
  if (new_posts_s !== posts_s || new_els.length !== els.length) throw new fl.FeatureError('verify_failed');
  if (before.slice(0, posts_s) !== t.slice(0, posts_s) || before.slice(posts_end) !== t.slice(fl.value_end(t, posts_s))) throw new fl.FeatureError('verify_failed');
  const want = new Map(plans.map((p) => [p[1], p[4]]));
  const bp = _pairs(before), ap = _pairs(t);
  for (let i = 0; i < Math.min(bp.length, ap.length); i++) {
    const exp = want.has(i) ? [bp[i][0], want.get(i)] : bp[i];
    if (ap[i][0] !== exp[0] || ap[i][1] !== exp[1]) throw new fl.FeatureError('verify_failed');
  }
  s.set_text(SEC, t);
  const log = plans.map(([ev, idx, , old, nw, mode]) => ({ what: 'missed_event', event: ev.key, label: 'Re-offer: ' + ev.name, name: ev.name,
    mode, slot: idx, post: fl.hexid(ev.post), from: old, to: nw }));
  return [s.build(), log];
}

// [state, evidence] of No Paws Clause in a parsed save, read exactly as read() reads it
export function _nopaws_state(s) {
  const m = MISSABLES.find((x) => x.key === 'noPawsClause');
  let post_ids;
  try {
    const t = s.text(SEC);
    post_ids = new Set(_posts(t)[1].map((span) => _post_id(t, span)));
  } catch { post_ids = null; }
  return _missable_state(m, chapter(s), _articles(s), post_ids, _records(s), _globals(s));
}
// true when the array at span is written compactly, element after element, as the game writes it
export const _compact = (t, span, els) => t.slice(span[0], span[1]) === '[' + els.map(([x, y]) => t.slice(x, y)).join(',') + ']';
// section text with each list span replaced by '[' + its chunks + ']'; every byte outside the lists checked unchanged
export function _rewrite(before, edits) {
  let t = before;
  for (const [[ls, le], chunks] of [...edits].sort((a, z) => z[0][0] - a[0][0])) t = fl.splice(t, ls, le, '[' + chunks.join(',') + ']');
  let pos_b = 0, pos_a = 0;
  for (const [[ls, le], chunks] of [...edits].sort((a, z) => a[0][0] - z[0][0])) {
    const n = ('[' + chunks.join(',') + ']').length;
    if (before.slice(pos_b, ls) !== t.slice(pos_a, pos_a + ls - pos_b)) throw new fl.FeatureError('verify_failed');
    pos_a += ls - pos_b + n;
    pos_b = le;
  }
  if (before.slice(pos_b) !== t.slice(pos_a)) throw new fl.FeatureError('verify_failed');
  return t;
}
// {list key: [[start, end], [[element start, end]], [key id]]} of the two global persistent lists
export function _gp_lists(t) {
  try {
    const [inner_s] = fl.walk(t, SCRIPT, fl.key(SEC_SCP), INNER);
    const out = {};
    for (const k of [K_GP_INTS, K_GP_BOOLS]) {
      const [ls, le] = fl.member(t, inner_s, k);
      const els = fl.elements(t, ls);
      if (!_compact(t, [ls, le], els)) throw new fl.FeatureError('event_layout');
      const ids = els.map(([x]) => {
        const [vs] = fl.member(t, x, K_GP_ID);
        const [ds, de] = fl.member(t, vs, '$data');
        const tok = t.slice(ds + 1, de - 1);
        if (!HEX.test(tok)) throw new fl.FeatureError('event_layout');
        return u32(parseInt(tok, 16));
      });
      out[k] = [[ls, le], els, ids];
    }
    return out;
  } catch { throw new fl.FeatureError('event_layout'); }
}
// ScriptContentPersistent text without the planned int and bool entries; a list is never left empty
export function _np_scp(before, plan) {
  const lists = _gp_lists(before);
  const remove = { [K_GP_INTS]: new Set(plan.ints), [K_GP_BOOLS]: new Set(plan.bools) };
  const edits = [];
  for (const [k, [[ls, le], els, ids]] of Object.entries(lists)) {
    const hit = new Set(ids.flatMap((h, i) => (remove[k].has(h) ? [i] : [])));
    if (hit.size !== remove[k].size) throw new fl.FeatureError('event_layout');
    const keep = els.filter((_, i) => !hit.has(i)).map(([x, y]) => before.slice(x, y));
    if (!keep.length) throw new fl.FeatureError('event_layout');
    edits.push([[ls, le], keep]);
  }
  const t = _rewrite(before, edits);
  const exp = loads(before);
  const inner = exp[SCRIPT][fl.key(SEC_SCP)][INNER];
  for (const k of [K_GP_INTS, K_GP_BOOLS]) inner[k] = inner[k].filter((e) => !remove[k].has(_id(e[K_GP_ID])));
  if (!isDeepStrictEqual(loads(t), exp)) throw new fl.FeatureError('verify_failed');
  return t;
}
// ContentTags text without the NP_TAG entry of ActiveContentTags
export function _np_tags(before) {
  let ls, le, els, ids;
  try {
    [ls, le] = fl.walk(before, CODE, fl.key(SEC_TAGS), K_ACTIVE_TAGS);
    els = fl.elements(before, ls);
    ids = els.map(([x, y]) => { const e = loads(before.slice(x, y)); if (!isObj(e)) throw new TypeError('tag'); return _id(e[K_TAG_ID]); });
  } catch { throw new fl.FeatureError('event_layout'); }
  const hit = ids.flatMap((h, i) => (h === NP_TAG ? [i] : []));
  if (!_compact(before, [ls, le], els) || hit.length !== 1 || els.length < 2) throw new fl.FeatureError('event_layout');
  const t = _rewrite(before, [[[ls, le], els.filter((_, i) => i !== hit[0]).map(([x, y]) => before.slice(x, y))]]);
  const exp = loads(before);
  const c = exp[CODE][fl.key(SEC_TAGS)];
  c[K_ACTIVE_TAGS] = c[K_ACTIVE_TAGS].filter((e) => _id(e[K_TAG_ID]) !== NP_TAG);
  if (!isDeepStrictEqual(loads(t), exp)) throw new fl.FeatureError('verify_failed');
  return t;
}
// ScriptFlow text with the planned done nodes out and, when planned, the waiting node back at its sorted place
export function _np_flow(before, plan) {
  const lists = {};
  try {
    const [obj] = fl.walk(before, SCRIPT, fl.key(SEC_FLOW), INNER, K_FLOW);
    for (const k of [K_FLOW_ACTIVE, K_FLOW_DONE]) {
      const span = fl.member(before, obj, k);
      const els = fl.elements(before, span[0]);
      const ids = els.map(([x, y]) => loads(before.slice(x, y))[K_FLOW_ID]);
      if (!_compact(before, span, els) || ids.some((i) => typeof i !== 'number' || !Number.isInteger(i)) || ids.some((i, n) => n && ids[n - 1] >= i)) throw new fl.FeatureError('event_layout');
      lists[k] = [span, els, ids];
    }
  } catch { throw new fl.FeatureError('event_layout'); }
  const edits = [];
  const rm = new Set(plan.flowDone.map(_signed));
  if (rm.size) {
    const [span, els, ids] = lists[K_FLOW_DONE];
    const keep = els.filter((_, n) => !rm.has(ids[n])).map(([x, y]) => before.slice(x, y));
    if (keep.length !== els.length - rm.size || !keep.length) throw new fl.FeatureError('event_layout');
    edits.push([span, keep]);
  }
  const wait = _signed(NP_FLOW_WAIT);
  if (plan.flowWait) {
    const [span, els, ids] = lists[K_FLOW_ACTIVE];
    if (ids.includes(wait)) throw new fl.FeatureError('event_layout');
    const at = ids.filter((i) => i < wait).length;
    const chunks = els.map(([x, y]) => before.slice(x, y));
    edits.push([span, [...chunks.slice(0, at), NP_FLOW_WAIT_ROW, ...chunks.slice(at)]]);
  }
  const t = _rewrite(before, edits);
  const exp = loads(before);
  const f = exp[SCRIPT][fl.key(SEC_FLOW)][INNER][K_FLOW];
  f[K_FLOW_DONE] = f[K_FLOW_DONE].filter((e) => !rm.has(e[K_FLOW_ID]));
  if (plan.flowWait) {
    const act = f[K_FLOW_ACTIVE];
    const at = act.filter((e) => e[K_FLOW_ID] < wait).length;
    f[K_FLOW_ACTIVE] = [...act.slice(0, at), { [K_FLOW_ID]: wait, '$0xfd24cf9c': 1, '$0x7c27f103': 0 }, ...act.slice(at)];
  }
  if (!isDeepStrictEqual(loads(t), exp)) throw new fl.FeatureError('verify_failed');
  return t;
}
// Re-offer No Paws Clause (experimental): on a 'missed' save, put back what the save held before Chase was met, only
// where it differs. -> [new Buffer, log]
export function _apply_nopaws(b) {
  const s = new fl.Save(b);
  const [state] = _nopaws_state(s);
  if (state !== 'missed' || !NOPAWS_REOFFER) throw new fl.FeatureError('event_not_missed');
  const plan = _nopaws_plan(s);
  if (isDeepStrictEqual(plan, NP_EMPTY)) return [b, []];
  const nw = new Map();
  if (plan.ints.length || plan.bools.length) nw.set(SEC_SCP, _np_scp(s.text(SEC_SCP), plan));
  if (plan.tags.length) nw.set(SEC_TAGS, _np_tags(s.text(SEC_TAGS)));
  if (plan.flowDone.length || plan.flowWait) nw.set(SEC_FLOW, _np_flow(s.text(SEC_FLOW), plan));
  for (const [sec, t] of nw) s.set_text(sec, t);
  const out = s.build();
  const s2 = new fl.Save(out), s0 = new fl.Save(b);
  if (s2.ents.length !== s0.ents.length || s2.ents.some((e, i) => e[0] !== s0.ents[i][0])
      || s2.ents.some((e, i) => s2.secs[i] !== (nw.has(e[0]) ? nw.get(e[0]) : s0.secs[i]))) throw new fl.FeatureError('verify_failed');
  let left;
  try { left = _nopaws_plan(s2); } catch { throw new fl.FeatureError('verify_failed'); }
  if (!isDeepStrictEqual(left, NP_EMPTY)) throw new fl.FeatureError('verify_failed');
  const [keys, back] = _plan_keys(plan);
  return [out, [{ what: 'missed_event', event: 'noPawsClause', label: 'Re-offer: No Paws Clause', name: 'No Paws Clause', mode: 'remove',
    sections: [...nw.keys()].map(fl.hexid), removed: keys, restored: back, experimental: true }]];
}
