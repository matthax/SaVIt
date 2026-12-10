// Port of NotHGM/save-garage engine/hoops.py (GPL-3.0, with the additional terms in NOTICE): basketball hoops.
// Each of the 100 hoops has stats rows hoopfound.basketballhoop<N> and hoopscored.basketballhoop<N> (bool, story000) and
// an entry in the UniqueCollectibles table of section e4fcc5fa (keys / timestampsSec / stateFlags; a scored hoop holds
// (1, 5)). apply() marks hoops found and scored, moves the all-locations and county counters, totalprogressmade
// .basketballhoopalllocations, the basketball page's shots / jump shots / best streak floors and the Eris flag, the
// overall figure, mirrored challenge trackers (activities2.mirror_trackers), the table entries, and completes the map
// category of every county whose hoops are all scored (discovery.complete_collectible).
import { createRequire } from 'node:module';
import * as challenges from './challenges.mjs';
import * as checklist from './checklist.mjs';
import * as discovery from './discovery.mjs';
import * as fl from './featurelib.mjs';

const require = createRequire(import.meta.url);

export const FEATURE = 'hoops';
export const SEC_TABLES = 0xe4fcc5fa;
export const N_HOOPS = 100;
export const FOR_100 = 90;
export const ALL = 'basketballhoopalllocations';
export const COUNTIES = [['basketballhoopsmarianacounty', 'Mariana'], ['basketballhoopsvicedalecounty', 'Vice-Dale'],
  ['basketballhoopslummoxcounty', 'Lummox'], ['basketballhoopskellycounty', 'Kelly'],
  ['basketballhoopsleonardcounty', 'Leonard']];
export const LABEL = Object.fromEntries(COUNTIES);
export const _BY_COUNTY = {
  basketballhoopsvicedalecounty: [0, 3, 8, 10, 14, 15, 16, 17, 18, 19, 20, 23, 25, 26, 27, 28, 29, 32, 34, 36, 42, 52, 54,
    55, 57, 58, 59, 62, 63, 64, 67, 69, 71, 72, 73, 74, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 94, 98],
  basketballhoopsmarianacounty: [1, 5, 6, 9, 11, 13, 33, 35, 37, 40, 41, 43, 44, 47, 48, 60, 95, 96],
  basketballhoopskellycounty: [4, 7, 22, 31, 45, 50, 53, 68, 75, 77, 90, 91, 92, 93],
  basketballhoopsleonardcounty: [12, 21, 30, 38, 46, 49, 51, 56, 61, 66, 70, 76, 78, 99],
  basketballhoopslummoxcounty: [2, 24, 39, 65, 97],
};
export const COUNTY_OF = new Map(Object.entries(_BY_COUNTY).flatMap(([q, ns]) => ns.map((n) => [n, q])));   // hoop -> county
// the county's map category in the Discovery section: basketball_<county>county, one bit per hoop (discovery.mjs)
export const MAP_CATEGORY = Object.fromEntries(Object.keys(_BY_COUNTY).map((q) => [q, fl.joaat('basketball_' + q.slice('basketballhoops'.length))]));
export const COUNTY_TOTALS = Object.fromEntries(Object.entries(_BY_COUNTY).map(([q, ns]) => [q, ns.length]));   // 49 / 18 / 14 / 14 / 5
export const GAME_WRITTEN_COUNTY = new Map([[42, 'basketballhoopsvicedalecounty'], [59, 'basketballhoopsvicedalecounty']]);   // A4 -> A5
export const KNOWN_COUNTY = COUNTY_OF;        // kept for callers of the old interface
export const SCORED_ENTRY = [1, 5];           // [timestampsSec, stateFlags] the game wrote for the scored hoop 59
export const SHOTS = ['timesscored', 'basketball'], JUMP_SHOTS = ['timesscored', 'basketballshot'];   // the page's Shots, Jump shots
export const LAYUPS = ['timesscored', 'basketballlayup'];                                          // Layups (never changed)
export const STREAK = ['streakbest', 'basketballscore'];
export const ERIS = ['challengescompleted', 'basketball'];   // bool: the basketball page's 'Eris challenge complete' (PS5-tested)
export const K_UNIQUE = fl.key('UniqueCollectibles'), K_KEYS = fl.key('keys'), K_TIME = fl.key('timestampsSec'), K_FLAGS = fl.key('stateFlags');

export const hoop_name = (n) => `basketballhoop${n}`;

// positions and values of the UniqueCollectibles columns: Map col -> [obj_start, tokens]
export function _table(t) {
  const [s] = fl.walk(t, fl.CODE, fl.key(SEC_TABLES), K_UNIQUE);
  const cols = new Map();
  for (const [k, vs] of fl.members(t, s)) if (k === K_KEYS || k === K_TIME || k === K_FLAGS) cols.set(k, [vs, fl.typed_values(t, vs)[1]]);
  if (cols.size !== 3 || new Set([...cols.values()].map((v) => v[1].length)).size !== 1) throw new fl.FeatureError('layout_changed');
  return cols;
}

// hoop number -> its index in the table, or null
export function _hoop_index(cols) {
  const pos = new Map();
  // Python's {k: i for i, k in enumerate(keys)} keeps the last index of a repeated key
  cols.get(K_KEYS)[1].forEach((x, i) => pos.set(Number(BigInt.asUintN(32, BigInt(x))), i));
  const out = new Map();
  for (let n = 0; n < N_HOOPS; n++) out.set(n, pos.has(fl.joaat(hoop_name(n))) ? pos.get(fl.joaat(hoop_name(n))) : null);
  return out;
}

// {county qualifier: 'complete' | 'not_started' | [bits set, bits]} of the counties' map categories, or null when the
// save has no Discovery section
export function _map(s) {
  if (!s.ents.some((e) => e[0] === discovery.SEC)) return null;
  const [names, recs] = discovery._state(s.text(discovery.SEC));
  const done = new Set(names);
  return Object.fromEntries(Object.entries(MAP_CATEGORY).map(([q, h]) => [q,
    done.has(h) ? 'complete' : recs.has(h) ? [recs.get(h).found, recs.get(h).bits] : 'not_started']));
}

// the map categories of the counties whose hoops are all scored and whose category isn't complete yet, and that may be
// written (discovery.writable_collectible: an unconfirmed name only once the game made its record)
export function _map_to_complete(state, scored) {
  if (state === null) return [];
  return Object.entries(_BY_COUNTY).filter(([q, ns]) => discovery.writable_collectible(state[q], MAP_CATEGORY[q]) && ns.every((n) => scored.has(n)))
    .map(([q]) => MAP_CATEGORY[q]);
}

const flagOf = (st, kind, n) => Boolean(st.value(kind, hoop_name(n), fl.STORY, false));

export function read(b) {
  const s = new fl.Save(b);
  const st = new fl.Stats(s.text(fl.STATS));
  const t = s.text(SEC_TABLES);
  const cols = _table(t);
  const idx = _hoop_index(cols);
  const hoops = [];
  for (let n = 0; n < N_HOOPS; n++) {
    const i = idx.get(n);
    const entry = i === null ? null : [Number(cols.get(K_TIME)[1][i]), Number(cols.get(K_FLAGS)[1][i])];
    hoops.push({ n, name: hoop_name(n), found: flagOf(st, 'hoopfound', n), scored: flagOf(st, 'hoopscored', n), table: entry,
      county: LABEL[COUNTY_OF.get(n)] });
  }
  const counters = {};
  for (const kind of ['hoopfound', 'hoopscored']) {
    const flag = kind === 'hoopfound' ? 'found' : 'scored';
    const c = { all: st.value(kind, ALL) };
    const per = {};
    for (const [q, label] of COUNTIES) {
      c[label] = st.value(kind, q);
      per[label] = hoops.filter((x) => x[flag] && COUNTY_OF.get(x.n) === q).length;
    }
    const nTrue = hoops.filter((x) => x[flag]).length;
    c.consistent = c.all === nTrue && c.all === COUNTIES.reduce((a, [, label]) => a + (c[label] || 0), 0);
    c.countiesMatchMap = COUNTIES.every(([, label]) => c[label] === per[label]);
    counters[flag] = c;
  }
  const scored = counters.scored.all;
  const mp = _map(s);
  const todo = _map_to_complete(mp, new Set(hoops.filter((x) => x.scored).map((x) => x.n)));
  return {
    feature: FEATURE, hoops,
    found: hoops.filter((x) => x.found).length, scored: hoops.filter((x) => x.scored).length, total: N_HOOPS,
    possible: hoops.filter((x) => !(x.found && x.scored)).map((x) => x.n),
    counters, countyTotals: Object.fromEntries(Object.entries(COUNTY_TOTALS).map(([q, n]) => [LABEL[q], n])),
    checklist: { label: 'BASKETBALL HOOPS', value: scored, of: FOR_100 },
    percent: st.value('totalprogressmade', ALL),
    countyKnown: [...COUNTY_OF.keys()].sort((a, c) => a - c), countySource: 'public hoop maps (likely); 42 and 59 checked against the save',
    map: mp === null ? null : Object.fromEntries(Object.entries(mp).map(([q, v]) => [LABEL[q], {
      category: fl.hexid(MAP_CATEGORY[q]), state: typeof v === 'string' ? v : 'partial',
      bits: typeof v === 'string' ? null : [...v],
      confirmed: !discovery.UNCONFIRMED.has(MAP_CATEGORY[q]) || typeof v !== 'string' }])),
    mapToComplete: todo.length,
    shots: { shots: st.value(...SHOTS), jumpShots: st.value(...JUMP_SHOTS), layups: st.value(...LAYUPS),
      streak: st.value(...STREAK), floor: hoops.filter((x) => x.scored).length },
    eris: st.value(...ERIS),
    risk: 'medium',
    notes: ['Scoring every hoop gives the 100% checklist row (90 needed), the all-hoops total and every county total.',
      "Each hoop's county comes from public hoop maps (they agree with each other and with the two hoops the "
        + 'game recorded); the county totals 49/18/14/14/5 are confirmed by an independent guide.',
      'A county whose hoops are all scored gets its map category completed (the hoop markers '
        + 'stayed on the map without it). Kelly, Leonard and Lummox only once the game has made theirs.'],
  };
}

const isInt = (x) => (typeof x === 'number' && Number.isInteger(x)) || typeof x === 'bigint';
const plus = (a, n) => (typeof a === 'bigint' ? a + BigInt(n) : a + n);
const rowKey = (base, q) => `${fl.joaat(base)},${fl.joaat(q)},${fl.joaat('story000')}`;   // as activities2.mirror_trackers takes it

// choice: {hoops: 'all' | [N...], scored: true, county_counters: 'update' | 'skip', map: 'complete' | 'skip',
// shots: 'floor' | 'skip', eris: true | false} -> [new Buffer, log]. scored false marks hoops found only; 'skip' leaves
// the county counters unchanged (logged); map 'complete' (default) completes the map category of every county whose
// hoops are all scored; shots and eris: the scoring stats and the Eris flag.
export function apply(b, choice) {
  choice = choice || {};
  const want = choice.hoops ?? 'all';
  if (want !== 'all' && (typeof want === 'string' || want === null || typeof want[Symbol.iterator] !== 'function')) throw new fl.FeatureError('bad_request');
  const nums = want === 'all' ? [...Array(N_HOOPS).keys()] : [...new Set([...want].map((x) => Math.trunc(Number(x))))].sort((a, c) => a - c);
  if (nums.some((n) => !(n >= 0 && n < N_HOOPS))) throw new fl.FeatureError('unknown_hoop');
  const mode = choice.county_counters ?? 'update';
  if (mode !== 'update' && mode !== 'skip') throw new fl.FeatureError('bad_request');
  const mapMode = choice.map ?? 'complete';
  if (mapMode !== 'complete' && mapMode !== 'skip') throw new fl.FeatureError('bad_request');
  const doScore = choice.scored ?? true;
  const shotsMode = choice.shots ?? 'floor';
  const eris = choice.eris ?? true;
  if ((shotsMode !== 'floor' && shotsMode !== 'skip') || typeof eris !== 'boolean') throw new fl.FeatureError('bad_request');
  const s = new fl.Save(b);
  const st = new fl.Stats(s.text(fl.STATS));
  const newFound = nums.filter((n) => !st.value('hoopfound', hoop_name(n), fl.STORY, false));
  const newScored = nums.filter((n) => doScore && !st.value('hoopscored', hoop_name(n), fl.STORY, false));
  const scored = new Set([...Array(N_HOOPS).keys()].filter((n) => st.value('hoopscored', hoop_name(n), fl.STORY, false)).concat(newScored));
  const extras = _scoring_plan(st, scored.size, shotsMode, eris);
  if (!newFound.length && !newScored.length && !extras.length) return _complete_map(b, scored, mapMode, []);
  let log = [];
  const moved = new Map();
  const put = (kind, q, nw, label) => {
    const old = st.value(kind, q);
    st.set(kind, q, nw, label);
    moved.set(rowKey(kind, q), [old, nw]);
  };
  for (const [kind, nw] of [['hoopfound', newFound], ['hoopscored', newScored]]) {
    for (const n of nw) if (!st.set(kind, hoop_name(n), true, `${kind} ${n}`)) throw new fl.FeatureError('layout_changed');
    if (!nw.length) continue;
    put(kind, ALL, plus(st.value(kind, ALL), nw.length), kind + ': all locations');
    if (mode === 'skip') {
      log.push({ what: 'county_counters_skipped', kind, hoops: nw.length });
      continue;
    }
    const byCounty = new Map();
    for (const n of nw) byCounty.set(COUNTY_OF.get(n), (byCounty.get(COUNTY_OF.get(n)) || 0) + 1);
    for (const [q, add] of [...byCounty].sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0))) {
      put(kind, q, plus(st.value(kind, q), add), `${kind}: ${LABEL[q]} hoops`);
    }
  }
  if (newScored.length) st.set('totalprogressmade', ALL, fl.pct32(Number(st.value('hoopscored', ALL)), FOR_100), 'Basketball hoops, part of 100% completion');
  for (const [[base, q], nw, label, exp] of extras) {
    const old = st.value(base, q);
    if (!st.set(base, q, nw, label)) throw new fl.FeatureError('layout_changed');
    moved.set(rowKey(base, q), [old, nw]);
    if (exp) log.push({ what: 'hoops_experimental', stat: `${base}.${q}`, from: old, to: nw, experimental: true });
  }
  checklist.refresh_overall(st);
  // incomplete challenge trackers on the moved counters (activities2 rule)
  const ct = s.text(challenges.SEC);
  const [ct2, tlog] = require('./activities2.mjs').mirror_trackers(ct, moved);
  if (ct2 !== ct) s.set_text(challenges.SEC, ct2);
  log = log.concat(tlog);
  const [txt, slog] = st.apply();
  s.set_text(fl.STATS, txt);
  log = log.concat(slog);
  // the e4fcc5fa entry of every newly scored hoop: both columns rewritten once, old tokens checked
  let t = s.text(SEC_TABLES);
  const cols = _table(t);
  const idx = _hoop_index(cols);
  const times = [...cols.get(K_TIME)[1]], flags = [...cols.get(K_FLAGS)[1]];
  let changed = false;
  for (const n of newScored) {
    const i = idx.get(n);
    if (i === null) {
      log.push({ what: 'table_entry_missing', hoop: n });
      continue;
    }
    const cur = [Number(times[i]), Number(flags[i])];
    if (cur[0] === SCORED_ENTRY[0] && cur[1] === SCORED_ENTRY[1]) continue;
    if (cur[0] !== 0 || cur[1] !== 0) {
      log.push({ what: 'table_entry_kept', hoop: n, value: cur });
      continue;
    }
    times[i] = String(SCORED_ENTRY[0]); flags[i] = String(SCORED_ENTRY[1]);
    changed = true;
    log.push({ what: 'table_entry', hoop: n, to: [...SCORED_ENTRY] });
  }
  if (changed) {
    const spans = [];
    for (const [k, toks] of [[K_TIME, times], [K_FLAGS, flags]]) {
      const [span, old] = fl.typed_values(t, cols.get(k)[0]);
      if (span === null || old.length !== toks.length) throw new fl.FeatureError('verify_failed');
      spans.push([span, toks]);
    }
    for (const [[a, e], toks] of spans.sort((x, y) => y[0][0] - x[0][0])) t = t.slice(0, a) + toks.join(',') + t.slice(e);   // later span first
    s.set_text(SEC_TABLES, t);
  }
  return _complete_map(s.build(), scored, mapMode, log);
}

// [[[base, qualifier], new value, label, experimental]] for the basketball page's scoring stats and the Eris flag, only
// the rows that change; rows the save lacks are left out
export function _scoring_plan(st, nScored, shotsMode, eris) {
  const out = [];
  const shots = st.value(...SHOTS), jump = st.value(...JUMP_SHOTS), streak = st.value(...STREAK);
  if (shotsMode === 'floor' && nScored && isInt(shots) && isInt(jump) && shots < nScored) {
    const add = Number(nScored) - Number(shots);
    out.push([SHOTS, plus(shots, add), 'Basketball: shots', false]);
    out.push([JUMP_SHOTS, plus(jump, add), 'Basketball: jump shots', false]);
  }
  if (shotsMode === 'floor' && nScored && isInt(streak) && streak < 1) out.push([STREAK, 1, 'Basketball: best streak', false]);
  if (eris && nScored >= N_HOOPS && st.value(...ERIS) === false) out.push([ERIS, true, 'Basketball: Eris challenge complete', false]);   // PS5-tested
  return out;
}

// [Buffer, log] with the map category of every county whose hoops are all scored completed (discovery 'move')
export function _complete_map(b, scored, mode, log) {
  if (mode === 'skip') return [b, log];
  const todo = _map_to_complete(_map(new fl.Save(b)), scored);
  if (!todo.length) return [b, log];
  const [out, dlog] = discovery.complete_collectible(b, todo);
  return [out, log.concat(dlog)];
}
