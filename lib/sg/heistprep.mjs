// Port of NotHGM/save-garage engine/heistprep.py (GPL-3.0, with the additional terms in NOTICE): heist prep, shown in
// the Completion tab's Experiments: a read-only readout of the bank and airport heist boards, and two experimental
// writes: the number of cell towers rigged in Hidden Charges (issue #123), and a Story fix, Monty's intel from The
// Missing Link (issue #13).
//
// WHERE IT LIVES (ScriptSaveBlock 24d043f2 / ScriptHeist e9bcf3c7 / 45a134ec)
//   HeistUnlockEntrySaveData 13d56f77: [{HeistId 6af8802a, UnlockId 7f8ac802}], both as {"$data":"0x%08x"}.
//   ActiveHeistEntrySaveData a68c48d1: [{Id e30a73b2}], the heist under way ({0} when none).
//   HeistIds: heists_bank cab3254f, heists_airport cd6c768e. UnlockId 4367d27f ('complete') when the finale is done.
//
// THE CELL TOWERS (#123): each tower rigged in Hidden Charges is one unlock, written twice: {0, X} and {cab3254f, X};
// the game reads the number of towers, not which ones. Each tower added is one {0,X},{cab3254f,X} pair, inserted right
// after the last tower record already there, the save's own key order and hex style kept. Offered ('towers.canRaise')
// when the bank heist is active, not complete, and one or two towers are recorded; otherwise towers_not_now (detail:
// out_of_step, heist_done, not_active, no_towers, all_towers).
//
// MONTY'S INTEL (#13): one {cab3254f, fa0ce8b8} record right after The Missing Link's {cab3254f, d27a069b}. Offered
// ('intel.canAdd') when the bank heist is active, not complete, d27a069b is recorded and fa0ce8b8 isn't; otherwise
// intel_not_now (detail: has_intel, heist_done, not_active, no_missing_link, out_of_step).
//
// WHAT IT WRITES: the ScriptHeist section only, read back (the list is the old one with exactly the new records
// inserted, every byte outside the list unchanged, every other section unchanged).
//
// RISK: experimental (PS5 round-trip of the intel record confirmed; the finale effects are not).
import * as fl from './featurelib.mjs';
import { loads } from './py.mjs';

export const FEATURE = 'heistPrep';
export const SEC = 0xe9bcf3c7;                         // ScriptHeist
export const SCRIPT = '$0x24d043f2', INNER = '$0x45a134ec';
export const K_UNLOCKS = '$0x13d56f77';                // HeistUnlockEntrySaveData
export const K_ACTIVE = '$0xa68c48d1';                 // ActiveHeistEntrySaveData
export const K_HEIST = '$0x6af8802a', K_UNLOCK = '$0x7f8ac802';   // HeistId, UnlockId
export const K_ID = '$0xe30a73b2';
export const BANK = 0xcab3254f, AIRPORT = 0xcd6c768e;
export const COMPLETE = 0x4367d27f;
export const TOWERS = [0x57837023, 0x69d514c6, 0x7bac3874];        // the board's level order; any one counts as one tower
export const CHARGES = [0x8cafa4ca, 0xa36b473f, 0xe16f897c];       // read only
export const MISSING_LINK = 0xd27a069b, INTEL = 0xfa0ce8b8;         // The Missing Link's unlock, and Monty's intel after it

// [key, unlock, required] in board order; 'towers' is the three-level item
export const HEISTS = [
  { key: 'bank', id: BANK, name: 'The Cartel Heist (bank)',
    steps: [['plan1', 0x7835c38e, true], ['towers', null, true], ['plan3', 0x82a7d7b1, false], ['plan4', 0xf452267f, false]],
    finale: [0x18b477ff, 0x52635a90],
    all: [0x7835c38e, 0x57837023, 0x69d514c6, 0x7bac3874, 0x82a7d7b1, 0x730dab74, 0xf452267f, 0x18b477ff, 0x9005659c,
      0xd27a069b, 0xfa0ce8b8, 0x8cafa4ca, 0xa36b473f, 0xe16f897c, 0x52635a90, 0x946f6da1, 0x3ca70c7d] },
  { key: 'airport', id: AIRPORT, name: 'The airport heist',
    steps: [['plan1', 0x6fcbf3cf, true], ['plan2', 0x5aeb2b8c, true], ['plan3', 0xfea3d954, true], ['plan4', 0x38892a36, false]],
    finale: [0x4b58f3fb, 0x4da1b2a6],
    all: [0x6fcbf3cf, 0x4b58f3fb, 0x4da1b2a6, 0x5aeb2b8c, 0xfea3d954, 0x38892a36, 0xa26d8f2a, 0x2ba56e04, 0x958f8412] },
];

const isDict = (x) => x !== null && typeof x === 'object' && !Array.isArray(x) && !Buffer.isBuffer(x);
// Python == on parsed JSON (dict order ignored, 1 == 1.0, BigInt and Number by value); radio and phonecontacts use it too
export function _json_eq(a, b) {
  if (a === b) return true;
  if ((typeof a === 'number' || typeof a === 'bigint') && (typeof b === 'number' || typeof b === 'bigint')) {
    if (typeof a === 'bigint' || typeof b === 'bigint') return Number.isInteger(Number(a)) && Number.isInteger(Number(b)) && BigInt(a) === BigInt(b);
    return a === b;
  }
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => _json_eq(x, b[i]));
  if (isDict(a) && isDict(b)) {
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && _json_eq(a[k], b[k]));
  }
  return false;
}
const sortedEq = (a, b) => a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);
export const _pairKey = (h, u) => `${h},${u}`;

// The int of a {"$data":"0x%08x"} value at vs
export function _id(t, vs) {
  const m = fl.members(t, vs);
  if (m.length !== 1 || m[0][0] !== '$data') throw new fl.FeatureError('layout_changed');
  const tok = t.slice(m[0][1], m[0][2]);
  if (tok.length !== 12 || tok.slice(0, 3) !== '"0x' || tok.at(-1) !== '"') throw new fl.FeatureError('layout_changed');
  const hex = tok.slice(3, -1);
  if (!/^[0-9a-fA-F_]+$/.test(hex) || /^_|_$|__/.test(hex)) throw new fl.FeatureError('layout_changed');
  return parseInt(hex.replaceAll('_', ''), 16);
}

// [list start, [[heist, unlock, [start, end], [keys]]], [active heist ids]]
export function _records(t) {
  const [inner] = fl.walk(t, SCRIPT, fl.key(SEC), INNER);
  const [lst] = fl.member(t, inner, K_UNLOCKS);
  const recs = [];
  for (const [s, e] of fl.elements(t, lst)) {
    const m = fl.members(t, s);
    const keys = m.map(([k]) => k);
    if (!sortedEq(keys, [K_HEIST, K_UNLOCK])) throw new fl.FeatureError('layout_changed');
    const v = {};
    for (const [k, vs] of m) v[k] = _id(t, vs);
    recs.push([v[K_HEIST], v[K_UNLOCK], [s, e], keys]);
  }
  const [act] = fl.member(t, inner, K_ACTIVE);
  const active = [];
  for (const [s] of fl.elements(t, act)) {
    const m = fl.members(t, s);
    if (m.length !== 1 || m[0][0] !== K_ID) throw new fl.FeatureError('layout_changed');
    active.push(_id(t, m[0][1]));
  }
  return [lst, recs, active];
}

const _have = (recs) => new Set(recs.map(([h, u]) => _pairKey(h, u)));

// The towers recorded: ids with both their {0,X} and {bank,X} records
export function _towers(recs) {
  const have = _have(recs);
  return TOWERS.filter((x) => have.has(_pairKey(0, x)) && have.has(_pairKey(BANK, x)));
}

// [can raise, reason] for the tower write
export function _tower_state(recs, active) {
  const have = _have(recs);
  const n = _towers(recs).length;
  if (TOWERS.some((x) => have.has(_pairKey(0, x)) !== have.has(_pairKey(BANK, x)))) return [false, 'out_of_step'];
  if (have.has(_pairKey(BANK, COMPLETE))) return [false, 'heist_done'];
  if (!active.includes(BANK)) return [false, 'not_active'];
  if (n === 0) return [false, 'no_towers'];
  if (n >= TOWERS.length) return [false, 'all_towers'];
  return [true, null];
}

// [can add, reason] for Monty's intel
export function _intel_state(recs, active) {
  const have = _have(recs);
  if (have.has(_pairKey(0, INTEL))) return [false, 'out_of_step'];
  if (have.has(_pairKey(BANK, INTEL))) return [false, 'has_intel'];
  if (have.has(_pairKey(BANK, COMPLETE))) return [false, 'heist_done'];
  if (!active.includes(BANK)) return [false, 'not_active'];
  if (!have.has(_pairKey(BANK, MISSING_LINK))) return [false, 'no_missing_link'];
  return [true, null];
}

// The heist boards of this save -> {feature, heists: [{key, name, state (not_started | started | active | done), steps:
// [{key, n, required, done, unlock | count, of}], finaleReady, unlocks, unlocksKnown, unknownUnlocks}], risk,
// towers: {count, of, ids, canRaise, why}, intel: {have, canAdd, why}, charges}; {feature, heists: [], problem} when the
// section isn't laid out as above
export function read(b) {
  let recs, active;
  try {
    const t = new fl.Save(b).text(SEC);
    [, recs, active] = _records(t);
  } catch (e) {
    if (!(e instanceof Error)) throw e;
    return { feature: FEATURE, heists: [], problem: 'layout_changed', risk: 'experimental' };
  }
  const have = _have(recs);
  const towers = _towers(recs);
  const out = [];
  for (const H of HEISTS) {
    const hid = H.id;
    const mine = recs.filter(([h]) => h === hid).map(([, u]) => u);
    const done = have.has(_pairKey(hid, COMPLETE));
    const state = done ? 'done' : active.includes(hid) ? 'active' : mine.length ? 'started' : 'not_started';
    const steps = H.steps.map(([key, unlock, req], i) => (key === 'towers'
      ? { key, n: i + 1, required: req, done: towers.length > 0 || done, count: towers.length, of: TOWERS.length }
      : { key, n: i + 1, required: req, done: have.has(_pairKey(hid, unlock)), unlock: fl.hexid(unlock) }));
    const known = new Set([...H.all, COMPLETE]);
    out.push({ key: H.key, name: H.name, state, steps, finaleReady: H.finale.every((u) => have.has(_pairKey(hid, u))),
      unlocks: new Set(mine.filter((u) => u !== COMPLETE)).size, unlocksKnown: H.all.length,
      unknownUnlocks: [...new Set(mine)].filter((u) => !known.has(u)).map((u) => fl.hexid(u)) });
  }
  const [can, why] = _tower_state(recs, active);
  const [ican, iwhy] = _intel_state(recs, active);
  return { feature: FEATURE, heists: out, risk: 'experimental',
    towers: { count: towers.length, of: TOWERS.length, ids: towers.map((x) => fl.hexid(x)), canRaise: can, why },
    intel: { have: have.has(_pairKey(BANK, INTEL)), canAdd: ican, why: iwhy },
    charges: CHARGES.filter((x) => have.has(_pairKey(BANK, x))).map((x) => fl.hexid(x)) };
}

export function _rec(keys, heist, unlock) {
  const vals = { [K_HEIST]: heist, [K_UNLOCK]: unlock };
  return '{' + keys.map((k) => `"${k}":{"$data":"0x${fl.hexid(vals[k])}"}`).join(',') + '}';
}

// choice: {towers: 2 | 3, intel: true}, either or both -> [new Buffer, log]. A save that already has what is asked for
// is left as it is. Refusals: bad_request, towers_not_now / intel_not_now (detail: why), layout_changed, verify_failed.
export function apply(b, choice) {
  if (!isDict(choice) || Object.keys(choice).some((k) => k !== 'towers' && k !== 'intel')) throw new fl.FeatureError('bad_request');
  const intel = choice.intel ?? null;
  if (intel !== null && typeof intel !== 'boolean') throw new fl.FeatureError('bad_request');
  let log = [];
  if (intel) [b, log] = _add_intel(b);
  let tlog;
  [b, tlog] = _raise_towers(b, choice.towers ?? null);
  return [b, [...log, ...tlog]];
}

const pairsOf = (recs) => recs.map(([h, u]) => _pairKey(h, u));
const listEq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
function _sameOutside(before, t, at, len) {
  return before.slice(0, at) === t.slice(0, at) && before.slice(at) === t.slice(at + len);
}
function _restSame(before, t) {
  const d0 = loads(before), d1 = loads(t);
  delete d0[SCRIPT][fl.key(SEC)][INNER][K_UNLOCKS];
  delete d1[SCRIPT][fl.key(SEC)][INNER][K_UNLOCKS];
  return _json_eq(d0, d1);
}
function _oneOrder(recs) {
  const orders = new Set(recs.map((r) => JSON.stringify(r[3])));
  if (orders.size !== 1) throw new fl.FeatureError('layout_changed');
  return JSON.parse([...orders][0]);
}

export function _raise_towers(b, want) {
  if (want === null || want === undefined) return [b, []];
  if (typeof want !== 'number' || !Number.isInteger(want) || want < 1 || want > TOWERS.length) throw new fl.FeatureError('bad_request');
  const s = new fl.Save(b);
  const before = s.text(SEC);
  const [, recs, active] = _records(before);
  const have = _towers(recs);
  if (want <= have.length) return [b, []];
  const [can, why] = _tower_state(recs, active);
  if (!can) throw new fl.FeatureError('towers_not_now', why);
  const keys = _oneOrder(recs);
  // the new records, right after the last tower record already there
  let last = -1;
  recs.forEach((r, i) => { if (TOWERS.includes(r[1])) last = i; });
  const add = TOWERS.filter((x) => !have.includes(x)).slice(0, want - have.length);
  const nw = add.map((x) => ',' + _rec(keys, 0, x) + ',' + _rec(keys, BANK, x)).join('');
  const at = recs[last][2][1];
  const t = before.slice(0, at) + nw + before.slice(at);
  // read back
  const [, recs2, active2] = _records(t);
  const wantRecs = [...pairsOf(recs.slice(0, last + 1)), ...add.flatMap((x) => [_pairKey(0, x), _pairKey(BANK, x)]),
    ...pairsOf(recs.slice(last + 1))];
  if (!listEq(pairsOf(recs2), wantRecs) || !listEq(active2, active) || _towers(recs2).length !== have.length + add.length) {
    throw new fl.FeatureError('verify_failed');
  }
  if (recs2.some((r) => !listEq(r[3], keys))) throw new fl.FeatureError('verify_failed');
  if (!_sameOutside(before, t, at, nw.length)) throw new fl.FeatureError('verify_failed');
  if (!_restSame(before, t)) throw new fl.FeatureError('verify_failed');
  s.set_text(SEC, t);
  const out = s.build();
  _others_unchanged(b, out, SEC, t);
  return [out, [{ what: 'heist_towers', label: 'Cell towers rigged (The Cartel Heist)', from: have.length,
    to: have.length + add.length, added: add.map((x) => fl.hexid(x)) }]];
}

// Monty's intel: one {cab3254f, fa0ce8b8} record right after The Missing Link's {cab3254f, d27a069b}, the save's own key
// order kept. Read back like the tower write.
export function _add_intel(b) {
  const s = new fl.Save(b);
  const before = s.text(SEC);
  const [lst, recs, active] = _records(before);
  const [can, why] = _intel_state(recs, active);
  if (why === 'has_intel') return [b, []];
  if (!can) throw new fl.FeatureError('intel_not_now', why);
  const keys = _oneOrder(recs);
  const after = recs.map((r, i) => [r, i]).filter(([r]) => r[0] === BANK && r[1] === MISSING_LINK).map(([, i]) => i);
  if (after.length !== 1) throw new fl.FeatureError('layout_changed');
  const i = after[0];
  const nw = ',' + _rec(keys, BANK, INTEL);
  const at = recs[i][2][1];
  const t = before.slice(0, at) + nw + before.slice(at);
  // read back
  const [lst2, recs2, active2] = _records(t);
  const wantRecs = [...pairsOf(recs.slice(0, i + 1)), _pairKey(BANK, INTEL), ...pairsOf(recs.slice(i + 1))];
  if (!listEq(pairsOf(recs2), wantRecs) || !listEq(active2, active) || lst2 !== lst) throw new fl.FeatureError('verify_failed');
  const st2 = _intel_state(recs2, active2);
  if (recs2.some((r) => !listEq(r[3], keys)) || st2[0] !== false || st2[1] !== 'has_intel') throw new fl.FeatureError('verify_failed');
  if (!_sameOutside(before, t, at, nw.length)) throw new fl.FeatureError('verify_failed');
  if (!_restSame(before, t)) throw new fl.FeatureError('verify_failed');
  s.set_text(SEC, t);
  const out = s.build();
  _others_unchanged(b, out, SEC, t);
  return [out, [{ what: 'heist_intel', label: "Monty's intel (The Cartel Heist)", from: 'missing', to: 'recorded',
    added: [fl.hexid(INTEL)] }]];
}

// Every section but sec is byte for byte the original, and sec is t
export function _others_unchanged(b, out, sec, t) {
  const orig = new fl.Save(b), s2 = new fl.Save(out);
  if (!listEq(s2.ents.map((e) => e[0]), orig.ents.map((e) => e[0])) || s2.secs.length !== orig.secs.length) {
    throw new fl.FeatureError('verify_failed');
  }
  const idx = orig.index(sec);
  orig.secs.forEach((x, i) => {
    const y = s2.secs[i];
    if (i === idx ? y !== t : x !== y) throw new fl.FeatureError('verify_failed');
  });
}
