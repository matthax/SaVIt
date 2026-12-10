// Port of NotHGM/save-garage engine/garagetracker.py (GPL-3.0, with the additional terms in NOTICE): unlock tracker
// removal early, the game's removal of an advanced tracker, which lets a mod shop customise a car that has one (part of
// the Garage, called by garage.mjs). EXPERIMENTAL; PS5-tested (4 Dec 2026: on SARC0003 with exactly these edits a Toros
// Save Garage added could be modded).
// Randy's optional mission "¡Dale Mamba!" (task e3d0f7e5) unlocks it; the saves either side of it differ in: the unlock
// list in 6df5d2cf (74113c00 0 -> 15, 143011d4 0 -> 2), the ScriptAmbientObjective (86572177) 'showroomcontact' entry
// 7915dfdf gets the bit 0x40, and ScriptContentPersistent (c5c89169) gains the bools 1b81b212 and 247feca8, both true.
// apply() writes only those values, spliced into the game's own text; nothing when the mission is recorded.
// Errors: tracker_too_early (no showroomcontact entry yet), tracker_layout, verify_failed.
import * as fl from './featurelib.mjs';
import * as money from './money.mjs';
import { createRequire } from 'node:module';
import { loads, u32 } from './py.mjs';

// other agents' modules, loaded when first used (garage.mjs loads this module whether or not they are there yet)
const require_ = createRequire(import.meta.url);
let _tasks, _wu;
const tasks = () => (_tasks ??= require_('./tasks.mjs'));
const wu = () => (_wu ??= require_('./weaponunlocks.mjs'));

export const TASK = 0xe3d0f7e5;                         // "¡Dale Mamba!", Randy's optional mission (cti_show_links)
export const SCRIPT = '$0x24d043f2', DATA = '$0x45a134ec';
export const SEC_UNLOCK = 0x6df5d2cf;
export const UNLOCK_SET = new Map([[0x74113c00, 15]]);  // set to this state
export const UNLOCK_OR = new Map([[0x143011d4, 2]]);    // given this bit
export const SEC_AO = 0x86572177;
export const AO_LIST = '$0xf0bdb803', AO_ID = '$0xe30a73b2', AO_VAL = '$0x4b621302', AO_KEY = '0x7915dfdf', AO_BIT = 0x40;
export const SEC_SCP = 0xc5c89169;
export const SCP_LIST = '$0x7e28a2a9', SCP_ID = '$0x6098a50e', SCP_VAL = '$0xf4e53011';
export const SCP_BOOLS = ['0x1b81b212', '0x247feca8'];  // appended in this order, as the game wrote them

const _is_int = (x) => (typeof x === 'number' && Number.isInteger(x)) || typeof x === 'bigint';
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const getm = (x, k) => (x instanceof Map ? x.get(k) : x?.[k]);
const isLayout = (e) => e instanceof fl.FeatureError || e instanceof money.SaveError || e instanceof TypeError || e instanceof SyntaxError || e instanceof RangeError;
const hex8 = (x) => fl.hexid(x);

// Python == on parsed JSON: dicts compare without order, ints by value
export function pyEqual(a, b) {
  if (typeof a === 'bigint' || typeof b === 'bigint') return (typeof a === 'number' || typeof a === 'bigint') && (typeof b === 'number' || typeof b === 'bigint') && BigInt(a) === BigInt(b);
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => pyEqual(x, b[i]));
  if (isObj(a)) {
    if (!isObj(b)) return false;
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && pyEqual(a[k], b[k]));
  }
  return a === b;
}

function _mission_done(s) {
  try {
    return tasks().records(s).some(([h]) => u32(h) === TASK);
  } catch (e) {
    if (isLayout(e)) throw new fl.FeatureError('tracker_layout');
    throw e;
  }
}

// [{id: [section index, position, state]}, lists] of the two unlock ids, from 6df5d2cf, with weaponunlocks' lists.
function _unlocks(s) {
  let found, lists;
  try {
    [found, lists] = wu()._lists(s);
  } catch (e) {
    if (e instanceof fl.FeatureError) throw new fl.FeatureError('tracker_layout');
    throw e;
  }
  const out = new Map();
  for (const k of [...UNLOCK_SET.keys(), ...UNLOCK_OR.keys()]) {
    const hit = getm(found, k);
    if (hit === undefined || hit === null || s.ents[hit[0]][0] !== SEC_UNLOCK || getm(lists, hit[0])[0] === null) throw new fl.FeatureError('tracker_layout');
    out.set(k, hit);
  }
  return [out, lists];
}

function _ao_doc(s) {
  let doc, lst;
  try {
    doc = loads(s.text(SEC_AO));
    const d = doc[SCRIPT][fl.key(SEC_AO)][DATA];
    if (!isObj(d)) throw new TypeError();
    lst = Object.hasOwn(d, AO_LIST) ? d[AO_LIST] : null;
  } catch (e) {
    if (isLayout(e)) throw new fl.FeatureError('tracker_layout');
    throw e;
  }
  return [doc, lst];
}

// The showroomcontact entry 7915dfdf, or null when the list or the entry isn't there yet.
function _ao_entry(lst) {
  if (lst === null || lst === undefined) return null;
  if (!Array.isArray(lst)) throw new fl.FeatureError('tracker_layout');
  let hits;
  try {
    hits = lst.filter((e) => { const d = e[AO_ID]; if (!isObj(d) || !Object.hasOwn(d, '$data')) throw new TypeError(); return d.$data === AO_KEY; });
  } catch { throw new fl.FeatureError('tracker_layout'); }
  if (hits.length > 1 || (hits.length && !_is_int(hits[0][AO_VAL]))) throw new fl.FeatureError('tracker_layout');
  return hits.length ? hits[0] : null;
}

function _scp_list(doc) {
  let lst, names;
  try {
    lst = doc[SCRIPT][fl.key(SEC_SCP)][DATA][SCP_LIST];
    if (!Array.isArray(lst)) throw new TypeError();
    names = lst.map((x) => { const d = x[SCP_ID]; if (!isObj(d) || !Object.hasOwn(d, '$data')) throw new TypeError(); return d.$data; });
  } catch { throw new fl.FeatureError('tracker_layout'); }
  for (const h of SCP_BOOLS) {
    if (names.filter((n) => n === h).length > 1) throw new fl.FeatureError('tracker_layout');
    if (names.includes(h) && typeof lst[names.indexOf(h)][SCP_VAL] !== 'boolean') throw new fl.FeatureError('tracker_layout');
  }
  return [lst, names];
}

// [state, what is missing]: 'done' (the mission unlocked it), 'unlocked' (every value as the game leaves it),
// 'available' or 'too_early', with the parts still to write.
function _state(s) {
  if (_mission_done(s)) return ['done', []];
  const [un] = _unlocks(s);
  const missing = [];
  for (const [k, want] of UNLOCK_SET) if (un.get(k)[2] !== want) missing.push(`unlock:${hex8(k)}`);
  for (const [k, bit] of UNLOCK_OR) if ((un.get(k)[2] & bit) !== bit) missing.push(`unlock:${hex8(k)}`);
  const [, lst] = _ao_doc(s);
  const e = _ao_entry(lst);
  if (e === null) return ['too_early', ['ambientObjective']];
  if ((Number(e[AO_VAL]) & AO_BIT) !== AO_BIT) missing.push('ambientObjective');
  let scp, names;
  try {
    [scp, names] = _scp_list(loads(s.text(SEC_SCP)));
  } catch (e2) {
    if (e2 instanceof SyntaxError || e2 instanceof money.SaveError) throw new fl.FeatureError('tracker_layout');
    throw e2;
  }
  for (const h of SCP_BOOLS) if (!names.includes(h) || scp[names.indexOf(h)][SCP_VAL] !== true) missing.push(`bool:${h.slice(2)}`);
  return [missing.length ? 'available' : 'unlocked', missing];
}

// {state: 'available' | 'unlocked' | 'done' | 'too_early' | 'layout', missing, experimental: true, tested: true,
// task: 'e3d0f7e5'} for the Garage's switch.
export function read(b) {
  const out = { task: fl.hexid(TASK), experimental: true, tested: true, missing: [] };
  try {
    [out.state, out.missing] = _state(new fl.Save(b));
  } catch (e) {
    if (e instanceof fl.FeatureError || e instanceof money.SaveError) out.state = 'layout';
    else throw e;
  }
  return out;
}

// b -> [new Buffer, log]. Writes the values "¡Dale Mamba!" leaves that the save lacks; nothing when the mission is
// recorded or every value is in already. Throws tracker_too_early, tracker_layout or verify_failed, writing nothing.
export function apply(b) {
  const s = new fl.Save(b);
  const [state] = _state(s);
  if (state === 'done') {
    return [b, [{ what: 'garage', step: 'tracker', label: 'Tracker removal: unlocked by the game already',
      from: 'unlocked', to: 'unlocked', skipped: 'mission_done', experimental: true }]];
  }
  if (state === 'unlocked') return [b, []];
  if (state === 'too_early') throw new fl.FeatureError('tracker_too_early');
  const beforeKeys = [SEC_UNLOCK, SEC_AO, SEC_SCP];
  const before = new Map(beforeKeys.map((h) => [h, s.text(h)]));
  const others = new Map();
  s.ents.forEach((e, i) => { if (!before.has(e[0])) others.set(e[0], s.secs[i]); });
  const changed = [];
  // (1) the unlock list states, in place
  const [un, lists] = _unlocks(s);
  const n = un.get(UNLOCK_SET.keys().next().value)[0];
  const [span, toks0] = getm(lists, n);
  const toks = [...toks0];
  for (const [k, [, pos, old]] of un) {
    const nw = UNLOCK_SET.has(k) ? UNLOCK_SET.get(k) : (old | UNLOCK_OR.get(k));
    if (nw !== old) {
      if (String(toks[pos]) !== String(old)) throw new fl.FeatureError('tracker_layout');
      toks[pos] = String(nw);
      changed.push({ what: 'garage', step: 'tracker', part: 'unlock', section: fl.hexid(SEC_UNLOCK), id: fl.hexid(k), from: old, to: nw,
        experimental: true, label: `Tracker removal: unlock ${fl.hexid(k)}` });
    }
  }
  if (changed.some((c) => c.part === 'unlock')) s.secs[n] = s.secs[n].slice(0, span[0]) + toks.join(',') + s.secs[n].slice(span[1]);
  // (2) the showroomcontact entry's bit
  let t = s.text(SEC_AO);
  let [ls] = fl.walk(t, SCRIPT, fl.key(SEC_AO), DATA, AO_LIST);
  const hit = [];
  for (const [es] of fl.elements(t, ls)) {
    const mem = new Map(fl.members(t, es).map(([k, a, z]) => [k, [a, z]]));
    if (mem.has(AO_ID)) {
      const idv = loads(t.slice(...mem.get(AO_ID)));
      if (isObj(idv) && idv.$data === AO_KEY) hit.push(mem.get(AO_VAL) ?? null);
    }
  }
  if (hit.length !== 1 || hit[0] === null) throw new fl.FeatureError('tracker_layout');
  const [a, z] = hit[0];
  const old = loads(t.slice(a, z));
  if (!_is_int(old)) throw new fl.FeatureError('tracker_layout');
  if ((Number(old) & AO_BIT) !== AO_BIT) {
    s.set_text(SEC_AO, fl.splice(t, a, z, String(Number(old) | AO_BIT)));
    changed.push({ what: 'garage', step: 'tracker', part: 'ambientObjective', section: fl.hexid(SEC_AO), id: AO_KEY.slice(2),
      from: old, to: Number(old) | AO_BIT, experimental: true, label: 'Tracker removal: showroom contact' });
  }
  // (3) the two bools: set true in place, or appended at the end of the list as the game appends them
  t = s.text(SEC_SCP);
  let le;
  [ls, le] = fl.walk(t, SCRIPT, fl.key(SEC_SCP), DATA, SCP_LIST);
  if (t[ls] !== '[' || t[le - 1] !== ']') throw new fl.FeatureError('tracker_layout');
  const els = fl.elements(t, ls);
  const names = els.map(([x, y]) => loads(t.slice(x, y))[SCP_ID].$data);
  const edits = [], add = [];
  for (const h of SCP_BOOLS) {
    if (names.includes(h)) {
      const [x] = els[names.indexOf(h)];
      const [va, vz] = fl.member(t, x, SCP_VAL);
      if (t.slice(va, vz) !== 'true') {
        if (t.slice(va, vz) !== 'false') throw new fl.FeatureError('tracker_layout');
        edits.push([va, vz]);
        changed.push({ what: 'garage', step: 'tracker', part: 'bool', section: fl.hexid(SEC_SCP), id: h.slice(2),
          from: false, to: true, experimental: true, label: `Tracker removal: flag ${h.slice(2)}` });
      }
    } else {
      add.push(h);
      changed.push({ what: 'garage', step: 'tracker', part: 'bool', section: fl.hexid(SEC_SCP), id: h.slice(2),
        from: null, to: true, experimental: true, appended: true, label: `Tracker removal: flag ${h.slice(2)}` });
    }
  }
  if (add.length) {
    const nw = add.map((h) => `{"${SCP_ID}":{"$data":"${h}"},"${SCP_VAL}":true}`).join(',');
    t = t.slice(0, le - 1) + (els.length ? ',' : '') + nw + t.slice(le - 1);
  }
  for (const [va, vz] of edits.sort((p, q) => q[0] - p[0])) t = fl.splice(t, va, vz, 'true');   // before the append's point
  if (add.length || edits.length) s.set_text(SEC_SCP, t);
  const out = s.build();
  _verify(b, out, before, others);
  return [out, changed];
}

// The new save parses; its three sections are the old ones with exactly the planned values; every other section keeps
// its bytes; and the values now read as the game leaves them.
function _verify(b, out, before, others) {
  const s2 = new fl.Save(out);
  const now = new Map();
  s2.ents.forEach((e, i) => { if (!before.has(e[0])) now.set(e[0], s2.secs[i]); });
  if (now.size !== others.size || [...others].some(([k, v]) => now.get(k) !== v)) throw new fl.FeatureError('verify_failed');
  try {
    let exp = loads(before.get(SEC_UNLOCK));
    const blk = exp[fl.CODE][fl.key(SEC_UNLOCK)];
    const ids = blk[wu().K_IDS].$data.map(u32);
    for (const [k, v] of UNLOCK_SET) { const i = ids.indexOf(k); if (i < 0) throw new RangeError(); blk[wu().K_STATES].$data[i] = v; }
    for (const [k, bit] of UNLOCK_OR) { const i = ids.indexOf(k); if (i < 0) throw new RangeError(); blk[wu().K_STATES].$data[i] |= bit; }
    if (!pyEqual(loads(s2.text(SEC_UNLOCK)), exp)) throw new fl.FeatureError('verify_failed');
    exp = loads(before.get(SEC_AO));
    const e = _ao_entry(exp[SCRIPT][fl.key(SEC_AO)][DATA][AO_LIST]);
    e[AO_VAL] = Number(e[AO_VAL]) | AO_BIT;
    if (!pyEqual(loads(s2.text(SEC_AO)), exp)) throw new fl.FeatureError('verify_failed');
    exp = loads(before.get(SEC_SCP));
    const [lst, names] = _scp_list(exp);
    for (const h of SCP_BOOLS) {
      if (names.includes(h)) lst[names.indexOf(h)][SCP_VAL] = true;
      else lst.push({ [SCP_ID]: { $data: h }, [SCP_VAL]: true });
    }
    if (!pyEqual(loads(s2.text(SEC_SCP)), exp)) throw new fl.FeatureError('verify_failed');
  } catch (e) {
    if (e instanceof fl.FeatureError) throw e;
    if (e instanceof TypeError || e instanceof SyntaxError || e instanceof RangeError) throw new fl.FeatureError('verify_failed');
    throw e;
  }
  if (_state(s2)[0] !== 'unlocked') throw new fl.FeatureError('verify_failed');
}
