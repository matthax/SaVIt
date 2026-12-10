// Port of NotHGM/save-garage engine/fog.py (GPL-3.0, with the additional terms in NOTICE): reveal the map, clearing the
// fog of war from every map region Save Garage knows, or from all but one named region.
//
// WHAT IT CHANGES
//   * FogOfWar section 6ac593ca (code block): {dataVersion 9, regions: [{regionId $0xbf2c8a79, regionType $0x9e96c714}]}.
//     Each known region the save lacks is appended as {"$0xbf2c8a79":<id>,"$0x9e96c714":<type>}, the way the game
//     writes an entry. Entries already in the list are never changed, removed or moved.
//   * Stats section 0635cbd9: 'Region visited' (base 0x0f4a0603, bool, owner story000, qualifier joaat('region_<name>'))
//     goes to true for every named region revealed. Only true is ever written; a row the save lacks is left out.
//
// LEAVE ONE REGION ({leave: '<name>'}): everything as above except one named region the player hasn't visited and the
// map hasn't uncovered yet: its own map entry isn't added, its 'Region visited' stays false, and only the cells known
// not to be its own (CLEAR, from the 13 game-written map lists in fogleave.mjs) are added. The player then enters it in
// the game and the trophy (The Goodtime State) gets its in-game moment (PS5-tested in 1.49.0; keeping the region's fog,
// 1.50.0, is experimental). A region already on the map is refused (fog_leave_revealed): its fog can't be put back.
// read() gives per region how many cells would stay covered (keptCovered) and the default to leave (leaveDefault): the
// region keeping the fewest, then LEAVE_PREFER, never one of AVOID unless nothing else can be left.
//
// WHAT SAVE GARAGE KNOWS: all 889 regions of the map (fogdata.mjs): 52 named regions, type 2, joaat('region_<name>'),
// and 837 unnamed cells, type 1.
//
// REFUSED (FeatureError, nothing written): fog_version, fog_entry, fog_repeat, layout_changed, fog_leave_visited,
// fog_leave_revealed, bad_request, verify_failed. A region the save has that Save Garage doesn't know is kept as it is.
//
// RISK: tested for the map on a PS5 (30 Nov 2026); leaving a region tested on a PS5 (1.49.0); keeping its fog is not.
import * as fl from './featurelib.mjs';
import * as money from './money.mjs';
import * as fogdata from './fogdata.mjs';
import * as fogleave from './fogleave.mjs';
import { loads, M32 } from './py.mjs';

export const FEATURE = 'fog';
export const SEC = 0x6ac593ca;
export const VERSION = 9;
export const MAP_TOTAL = 889;                  // regions on the whole map: the game-written lists that reveal it all
export const K_VERSION = '$0x3521b964', K_LIST = '$0x31bfd061', K_ID = '$0xbf2c8a79', K_TYPE = '$0x9e96c714';
export const CELL = 1, NAMED = 2;
export const NAMED_IDS = fogdata.NAMED.map((n) => fl.joaat(n));
export const VISITED = 0x0f4a0603;             // the 'Region visited' stat, one bool row per named region (story000)
// the 52 named regions as the page shows them: the game's own spellings where its text has them
export const PLACE = {
  abismokey: 'Abismo Key', ambrosia: 'Ambrosia', belpoint: 'Bel Point', belville: 'Belville',
  bobcatkey: 'Bobcat Key', bonanza: 'Bonanza', buckskinswamp: 'Buckskin Swamp', capri: 'Capri',
  corsairkey: 'Corsair Key', crudeislands: 'Crude Islands', draperisland: 'Draper Island',
  eastlummoxcounty: 'East Lummox County', emeraldsprings: 'Emerald Springs',
  featherstoneislands: 'Featherstone Islands', framptonislands: 'Frampton Islands', frogswater: 'Frogswater',
  gellhorn: 'Gellhorn', grassrivers: 'Grassrivers', grayson: 'Grayson', hamlet: 'Hamlet',
  hydeisland: 'Hyde Island', kalaga: 'Kalaga', keylento: 'Key Lento',
  littlehardinisland: 'Little Hardin Island',
  manifestcanyon: 'Manifest Canyon', maroonkey: 'Maroon Key', milezeroairstation: 'Mile Zero Air Station',
  millport: 'Millport', moreau: 'Moreau', northkellycounty: 'North Kelly County',
  northleonardcounty: 'North Leonard County', northmarianacounty: 'North Mariana County',
  permitkeys: 'Permit Keys', portgellhorn: 'Port Gellhorn',
  richardbarebonenationalpark: 'Richard Barebone National Park', riquezaskeys: 'Riquezas Keys',
  saintattawayislands: 'Saint Attaway Islands', sandbars: 'Sandbars', shoelesskeys: 'Shoeless Keys',
  southkellycounty: 'South Kelly County', southleonardcounty: 'South Leonard County',
  southvicedalecounty: 'South Vice-Dale County', southwestlummoxcounty: 'Southwest Lummox County',
  southwind: 'Southwind', vcia: 'VCIA', vice_beach: 'Vice Beach', vicecity: 'Vice City',
  waningsands: 'Waning Sands', watsonbay: 'Watson Bay', westvicedalecounty: 'West Vice-Dale County',
  wildhogpoint: 'Wild Hog Point', zephyrislands: 'Zephyr Islands',
};
export const REGION_ID = Object.fromEntries(fogdata.NAMED.map((n) => [n.slice('region_'.length), fl.joaat(n)]));
// among the regions that keep the fewest cells covered, the default to leave
export const LEAVE_PREFER = ['saintattawayislands', 'maroonkey', 'abismokey', 'corsairkey', 'bobcatkey', 'millport', 'waningsands',
  'belville', 'emeraldsprings', 'hamlet'];
// never the default to leave (still offered): on the map in 14 of the owner's saves and visited in none
export const AVOID = ['watsonbay', 'vice_beach', 'permitkeys'];
export const ORDER = [...NAMED_IDS, ...fogdata.CELLS];      // the order new entries are appended in
export const KNOWN = new Map([...NAMED_IDS.map((i) => [i, NAMED]), ...fogdata.CELLS.map((i) => [i, CELL])]);
const _UINT = /^(?:0|[1-9][0-9]{0,9})$/;
const byPlace = (a, b) => (PLACE[a] < PLACE[b] ? -1 : PLACE[a] > PLACE[b] ? 1 : 0);
const PLACE_KEYS = Object.keys(PLACE).sort(byPlace);         // sorted(PLACE, key=PLACE.get)

// {region name: Set of the cells known not to be that region's}: the cells of every snapshot whose list lacks it
function _clear() {
  const snaps = fogleave.SNAPSHOTS.map(([, nb, cb]) => {
    const n = BigInt('0x' + nb), c = BigInt('0x' + cb);
    return [new Set(fogdata.NAMED.filter((_, k) => (n >> BigInt(k)) & 1n).map((x) => x.slice('region_'.length))),
      fogdata.CELLS.filter((_, k) => (c >> BigInt(k)) & 1n)];
  });
  const out = {};
  for (const n of Object.keys(REGION_ID)) {
    const s = new Set();
    for (const [names, cells] of snaps) if (!names.has(n)) for (const x of cells) s.add(x);
    out[n] = s;
  }
  return out;
}
export const CLEAR = _clear();

function _uint(tok) {
  if (!_UINT.test(tok)) return null;
  const v = Number(tok);
  return v <= M32 ? v : null;
}

// [[start, end] of the region list, [[id, type]] in save order], after every check; throws FeatureError
export function _regions(t) {
  const [s] = fl.walk(t, fl.CODE, fl.key(SEC));
  const top = fl.members(t, s);
  const spans = Object.create(null);
  for (const [k, vs, ve] of top) spans[k] = [vs, ve];
  const keys = Object.keys(spans);
  if (top.length !== 2 || keys.length !== 2 || !(K_VERSION in spans) || !(K_LIST in spans)) throw new fl.FeatureError('layout_changed');
  const [vs, ve] = spans[K_VERSION];
  if (t.slice(vs, ve) !== String(VERSION)) throw new fl.FeatureError('fog_version');
  const [ls, le] = spans[K_LIST];
  if (t[ls] !== '[') throw new fl.FeatureError('layout_changed');
  const out = [], seen = new Set();
  for (const [es] of fl.elements(t, ls)) {
    if (t[es] !== '{') throw new fl.FeatureError('fog_entry');
    const em = fl.members(t, es);
    const val = Object.create(null);
    for (const [k, a, z] of em) val[k] = t.slice(a, z);
    const vk = Object.keys(val);
    if (em.length !== 2 || vk.length !== 2 || !(K_ID in val) || !(K_TYPE in val)) throw new fl.FeatureError('fog_entry');
    const rid = _uint(val[K_ID]), rtype = val[K_TYPE];
    if (rid === null || !['1', '2'].includes(rtype) || (KNOWN.has(rid) ? KNOWN.get(rid) : Number(rtype)) !== Number(rtype)) {
      throw new fl.FeatureError('fog_entry');
    }
    if (seen.has(rid)) throw new fl.FeatureError('fog_repeat');
    seen.add(rid);
    out.push([rid, Number(rtype)]);
  }
  // the same list as a JSON parser sees it (no repeated keys hiding a different value)
  const p = loads(t)[fl.CODE][fl.key(SEC)];
  const list = Array.isArray(p[K_LIST]) ? p[K_LIST] : [];
  const num = (x) => (typeof x === 'bigint' ? Number(x) : x);
  if (num(p[K_VERSION]) !== VERSION || list.length !== out.length
      || list.some((e, i) => num(e[K_ID]) !== out[i][0] || num(e[K_TYPE]) !== out[i][1])) {
    throw new fl.FeatureError('layout_changed');
  }
  return [[ls, le], out];
}

// [Stats, {region name: visited}] for the named regions the stats hold a 'Region visited' row for; [null, {}] for a save
// without a stats section
export function _visited(s) {
  let st;
  try {
    st = new fl.Stats(s.text(fl.STATS));
  } catch (e) {
    if (e instanceof money.SaveError) return [null, {}];
    throw e;
  }
  const out = {};
  for (const [name, rid] of Object.entries(REGION_ID)) {
    const v = st.value(VISITED, rid, fl.STORY);
    if (v !== null && v !== undefined) out[name] = Boolean(v) && v !== 'false' && v !== '0';
  }
  return [st, out];
}

// how many known cells stay covered when name is left: those not on the map yet that may be its own
export function _kept(name, ids) {
  let n = 0;
  for (const c of fogdata.CELLS) if (!ids.has(c) && !CLEAR[name].has(c)) n++;
  return n;
}

// the region the page offers to leave, of those that can be left (not visited, not on the map list yet): the one that
// keeps the fewest cells covered, then LEAVE_PREFER's order, then by name; AVOID only when nothing else can be left
export function _leave_default(visited, ids) {
  const open = PLACE_KEYS.filter((n) => visited[n] === false && !ids.has(REGION_ID[n]));
  const notAvoid = open.filter((n) => !AVOID.includes(n));
  const pick = notAvoid.length ? notAvoid : open;
  if (!pick.length) return null;
  const rank = (n) => (LEAVE_PREFER.includes(n) ? LEAVE_PREFER.indexOf(n) : LEAVE_PREFER.length);
  let best = null, bk = null;
  for (const n of pick) {
    const k = [_kept(n, ids), rank(n)];
    if (best === null || k[0] < bk[0] || (k[0] === bk[0] && k[1] < bk[1])) { best = n; bk = k; }
  }
  return best;
}

// -> {feature, regions, named, cells, unknown, known, knownNamed, knownCells, mapTotal, missing, visited, visitedMissing,
//     namedRegions: [{key, name, revealed, visited, keptCovered}], leaveDefault, problem, risk}
export function read(b) {
  const s = new fl.Save(b);
  const t = s.text(SEC);
  let have, problem;
  try {
    [, have] = _regions(t);
    problem = null;
  } catch (e) {
    if (!(e instanceof fl.FeatureError)) throw e;
    have = []; problem = e.code;
  }
  const ids = new Set(have.map(([i]) => i));
  const [, visited] = _visited(s);
  const vals = Object.values(visited);
  const named = PLACE_KEYS.map((n) => ({ key: n, name: PLACE[n], revealed: ids.has(REGION_ID[n]),
    visited: n in visited ? visited[n] : null, keptCovered: problem ? null : _kept(n, ids) }));
  return { feature: FEATURE, regions: have.length, named: have.filter(([, k]) => k === NAMED).length,
    cells: have.filter(([, k]) => k === CELL).length, unknown: [...ids].filter((i) => !KNOWN.has(i)).length,
    known: KNOWN.size, knownNamed: NAMED_IDS.length, knownCells: fogdata.CELLS.length, mapTotal: MAP_TOTAL,
    missing: problem ? 0 : ORDER.filter((i) => !ids.has(i)).length,
    visited: vals.length ? vals.filter((v) => v).length : null,
    visitedMissing: vals.filter((v) => !v).length, namedRegions: named,
    leaveDefault: problem ? null : _leave_default(visited, ids), problem, risk: 'tested' };
}

const isDict = (x) => x !== null && typeof x === 'object' && !Array.isArray(x) && !Buffer.isBuffer(x);

// 'known' -> null; {leave: '<region name>'} -> the name; anything else is bad_request
export function _choice(choice) {
  if (choice === 'known') return null;
  const leave = isDict(choice) && Object.keys(choice).length === 1 && 'leave' in choice ? choice.leave : null;
  if (typeof leave === 'string' && Object.hasOwn(PLACE, leave)) return leave;
  throw new fl.FeatureError('bad_request');
}

// choice: 'known' (every region Save Garage knows) or {leave: '<region name>'} -> [new Buffer, log]. A second run finds
// nothing to add.
export function apply(b, choice) {
  const leave = _choice(choice);
  const s = new fl.Save(b);
  const t = s.text(SEC);
  const [[, le], have] = _regions(t);
  const [st, visited] = _visited(s);
  const ids = new Set(have.map(([i]) => i));
  if (leave !== null && visited[leave] !== false) throw new fl.FeatureError('fog_leave_visited');
  const skip = leave ? REGION_ID[leave] : null;
  if (skip !== null && ids.has(skip)) throw new fl.FeatureError('fog_leave_revealed');
  const add = ORDER.filter((i) => !ids.has(i) && i !== skip && (skip === null || KNOWN.get(i) === NAMED || CLEAR[leave].has(i)));
  const flags = Object.entries(visited).filter(([n, v]) => !v && n !== leave).map(([n]) => n);
  if (!add.length && !flags.length) return [b, []];
  const log = [];
  if (add.length) {
    const nw = add.map((i) => `{"${K_ID}":${i},"${K_TYPE}":${KNOWN.get(i)}}`).join(',');
    const t2 = t.slice(0, le - 1) + (have.length ? ',' : '') + nw + t.slice(le - 1);
    const [, after] = _regions(t2);              // read back: every old entry as it was, in place, then the new ones
    const want = [...have, ...add.map((i) => [i, KNOWN.get(i)])];
    if (after.length !== want.length || after.some(([i, k], n) => i !== want[n][0] || k !== want[n][1])) {
      throw new fl.FeatureError('verify_failed');
    }
    s.set_text(SEC, t2);
    log.push({ what: 'world', label: 'Map regions revealed', from: have.length, to: after.length });
  }
  if (flags.length) {
    for (const n of flags) st.set(VISITED, REGION_ID[n], true, `Region visited (${PLACE[n]})`, fl.STORY);
    const [txt] = st.apply();
    s.set_text(fl.STATS, txt);
    const now = Object.values(visited).filter((v) => v).length;
    log.push({ what: 'world', label: 'Map regions visited', from: now, to: now + flags.length });
  }
  const out = s.build();
  const r = read(out);                           // read back: nothing left to add but the region left for the game
  const [, vis] = _visited(new fl.Save(out));
  const kept = leave ? _kept(leave, ids) : 0;    // the left region's possible cells: none added, none taken out
  if (r.problem || r.missing !== (leave ? 1 + kept : 0)
      || Object.entries(vis).some(([n, v]) => n !== leave && !v) || (leave && vis[leave] !== false)) {
    throw new fl.FeatureError('verify_failed');
  }
  return [out, log];
}
