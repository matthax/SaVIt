// Port of NotHGM/save-garage engine/compendium.py (GPL-3.0, with the additional terms in NOTICE): mark animals, weapons
// and vehicles discovered. Section dbf71c51 = DiscoverableMemoryData[7], one entry per DiscoverableType 0..6:
// {DiscoverableType, NameHashes: int_array (unsigned decimal), Flags: int_array}, the two arrays parallel (0 people,
// 1 animals, 3 vehicles, 5 weapons and variants, 6 equipment). apply() appends the missing hashes (and as many flags) and
// moves the stats (owner story000) by the number added: studied.animals / studied.<4fa68fa3> (never past 232) /
// totalprogressmade.animalsdiscovered; studied.weapons / studied.<8dc8c123> / totalprogressmade.weaponsdiscovered;
// studied.vehicles / studied.<2b12592f> / totalprogressmade.vehiclesdiscovered (vehicles only with unverified_ok).
// The candidate lists come from gamelabels, gamenames, gunvariants, itemnames and statnames, loaded on first use:
// CANDIDATES and SEEN[T_WEAPONS] are computed when first read. CANDIDATES and _lists() results are objects keyed by type
// with Python-dict style get(k, dflt) / has(k) (so both x[T_WEAPONS] and x.get(T_WEAPONS, []) work).
import { createRequire } from 'node:module';
import * as fl from './featurelib.mjs';

const require = createRequire(import.meta.url);
const gamelabels = () => require('./gamelabels.mjs');
const gamenames = () => require('./gamenames.mjs');
const gunvariants = () => require('./gunvariants.mjs');
const itemnames = () => require('./itemnames.mjs');
const statnames = () => require('./statnames.mjs');

// a plain object keyed by type with Python's dict get / has, not enumerable
function pydict(o) {
  Object.defineProperties(o, {
    get: { value: (k, dflt) => (Object.hasOwn(o, String(k)) ? o[k] : dflt) },
    has: { value: (k) => Object.hasOwn(o, String(k)) },
  });
  return o;
}
const tget = (tbl, k) => {                  // a lookup in another module's table, whatever its JS shape
  if (!tbl) return undefined;
  if (typeof tbl === 'function') return tbl(k);
  if (typeof tbl.get === 'function') return tbl.get(k);
  return tbl[String(k)];
};

export const FEATURE = 'compendium';
export const SEC = 0xdbf71c51;
export const K_LIST = fl.key('DiscoverableMemoryData'), K_TYPE = fl.key('DiscoverableType');
export const K_NAMES = fl.key('NameHashes'), K_FLAGS = fl.key('Flags');
export const T_PEOPLE = 0, T_ANIMALS = 1, T_VEHICLES = 3, T_WEAPONS = 5, T_EQUIPMENT = 6;

export const STUDIED = 'studied';
export const C_ANIMALS = 'animals', C_ANIMALS2 = 0x4fa68fa3;
export const C_VEHICLES = 'vehicles', C_BASE = 0x2b12592f;
export const C_WEAPONS = 'weapons', C_STANDARD = 0x8dc8c123;
export const FOR_100 = { animals: 100, vehicles: 200, weapons: 50 };
export const ANIMAL_TABS = 232;   // HUNTING 61 + FISHING 35 + MAMMALS 18 + CATS & DOGS 34 + REPTILES 6 + BIRDS 60 + AQUATIC 18

// Hashes seen in a game-written compendium list on this console (20 saves, two playthroughs).
const SEEN_1 = new Set([
  0x0ab89353, 0x0b5affda, 0x10ec6eed, 0x2cc8014b, 0x39f29f10, 0x4e4be138, 0x5974ddb3, 0x5bacfb3d, 0x61747f94,
  0x66deba3e, 0x83d91ead, 0x8491d7e5, 0x87c6b9bb, 0x951a7ccf, 0xbf2b065a, 0xdabd068c, 0xe9d5a97a,
]);
const SEEN_3 = new Set([
  0x015e402d, 0x04ce68ac, 0x05071b2d, 0x05cec17e, 0x067bc037, 0x08852855, 0x0aaa8b43, 0x0b6cd7a4, 0x0bba2261,
  0x0d4e5f4d, 0x1044926f, 0x16186345, 0x1677cbb9, 0x16c43d15, 0x17b17bf8, 0x17df5ec2, 0x194c4397, 0x1aba13b5,
  0x1b0b0c83, 0x1b8165d3, 0x23ca25f2, 0x258c9364, 0x28b67aca, 0x2a083060, 0x2bd3b846, 0x2d6d913b, 0x2ef89e46,
  0x33f2dea5, 0x345b8f37, 0x34cfa6fa, 0x34dd8aa1, 0x36f2d2cf, 0x3944d5a0, 0x39da2754, 0x39dd8bb8, 0x3a196cea,
  0x3adb9758, 0x3c7261b2, 0x3d961290, 0x3dee5eda, 0x3e3d1f59, 0x3f119114, 0x43779c54, 0x440851d8, 0x44623884,
  0x4543b74d, 0x45d56ada, 0x462fe277, 0x47bbcf2e, 0x4912da6a, 0x4b70d427, 0x4c1ed648, 0x4e4efe36, 0x4ec25b53,
  0x50a8bee2, 0x52db01e0, 0x56cdee7d, 0x56d42971, 0x57a536c6, 0x59e0fbf3, 0x5a82f9ae, 0x5a9ec131, 0x5c07a028,
  0x5d0aac8f, 0x5f677ec0, 0x615872f5, 0x63171d46, 0x6882fa73, 0x68a5d1ef, 0x69f61675, 0x6a8f503d, 0x7324e3d9,
  0x734c5e50, 0x7836ce2f, 0x78529595, 0x7b8ab45f, 0x7c0d5fbd, 0x7d7c88c0, 0x7eaac5f4, 0x7f7dc726, 0x7fc98542,
  0x81634188, 0x81e38f7f, 0x831a21d5, 0x836ba642, 0x84718d34, 0x865b7f60, 0x8777ee43, 0x881b4b5a, 0x898eccea,
  0x8a6354b8, 0x8a7c7ac3, 0x8c308d16, 0x8e6971d3, 0x8ef5e388, 0x91ca96ee, 0x9628879c, 0x97e55d11, 0x98f65a5e,
  0x9c46d824, 0x9d0450ca, 0xa42fc3a5, 0xa4a4e453, 0xa4d99b7d, 0xa5325278, 0xa63b5647, 0xa6a7128a, 0xa774b5a6,
  0xa7ede74d, 0xa91f52d1, 0xab092c04, 0xac33179c, 0xae2cc02a, 0xae679517, 0xafbb2ca4, 0xb12314e0, 0xb16e0de6,
  0xb39b0ae6, 0xb5d306a4, 0xb802dd46, 0xb822a1aa, 0xb8e2ae18, 0xb98738f8, 0xba1a380d, 0xba5334ac, 0xbb78956a,
  0xc1e908d2, 0xc29f8f4e, 0xc50e1fdc, 0xc5541dcf, 0xca495705, 0xcb84df29, 0xcc8a305c, 0xce0b9f22, 0xcf37bcc3,
  0xcfb3870c, 0xcff986eb, 0xd2389392, 0xd3d366b1, 0xd4ae63d9, 0xd7278283, 0xd757d97d, 0xd77e5276, 0xd7c5bf8c,
  0xd80f4a44, 0xddc0337e, 0xde08b098, 0xe0011fc7, 0xe1b7c320, 0xe2234987, 0xe3788bb1, 0xe54c8bcf, 0xe550775b,
  0xe593f7e3, 0xe5b3aca1, 0xe8ee6ce3, 0xe9805550, 0xea6a047f, 0xed7eada4, 0xedb3aebd, 0xedd516c6, 0xf0e46aee,
  0xf219af13, 0xf26ceff9, 0xf38c4245, 0xf3a5f200, 0xf4e1aa15, 0xf55d2f7a, 0xfbc312fd, 0xfc878c91, 0xfcfcb68b,
  0xfd128dfd, 0xfdc63d86, 0xfe77eae6, 0xfefd644f, 0xff2cd77b,
]);
const SEEN_5 = new Set([
  0x01b42dd9, 0x0cb1ac53, 0x13a8dc79, 0x1fef3cbd, 0x218cbd7d, 0x241c85a2, 0x25dcbacc, 0x25eae03c, 0x298d4e30,
  0x29e48687, 0x29eb8ae0, 0x2c65966e, 0x2d4b3165, 0x2e40179c, 0x2f824957, 0x362c337e, 0x3a7f4de1, 0x3b209582,
  0x3db03763, 0x40c2bfb8, 0x42a2194a, 0x4969611c, 0x5694b416, 0x5875b5dc, 0x599a84fe, 0x5dd5e66d, 0x5ddf8e20,
  0x5ea6e528, 0x63701876, 0x63900e61, 0x64572c77, 0x65761b58, 0x6b992eee, 0x6ee185ac, 0x7115d13a, 0x71500633,
  0x73c0e6bd, 0x77080f3e, 0x78f78bad, 0x796a1f2a, 0x817f229b, 0x818f19bc, 0x82ace2d4, 0x8af6ecb7, 0x8d6185fc,
  0x9a605b86, 0x9b775a81, 0x9b877501, 0x9c1bf672, 0x9fcad864, 0xa0bb0fa6, 0xa0f6d6a7, 0xa4c51aae, 0xa856495a,
  0xa96d4140, 0xacbf3e81, 0xb0942fb7, 0xb371b958, 0xbb98e9a9, 0xc24e18bf, 0xc487db86, 0xcf339c0d, 0xd1882243,
  0xd20c3144, 0xd6587a06, 0xd7979f08, 0xdd26fa33, 0xdfd9e0ba, 0xe685e32f, 0xe9578d10, 0xec26da4a, 0xedda1bf8,
  0xf238661c, 0xf2abae5d, 0xf2fb85f4, 0xf59f9d17, 0xf6a49c8c,
]);
const SEEN_6 = new Set([
  0xd17e2826,
]);
let seenWeapons = null;
export const SEEN = pydict({ [T_ANIMALS]: SEEN_1, [T_VEHICLES]: SEEN_3, [T_EQUIPMENT]: SEEN_6 });
// the weapons and finishes the 'all weapons discovered' and other saves list (gunvariants.DISCOVERED), added when first read
Object.defineProperty(SEEN, T_WEAPONS, {
  enumerable: true,
  get: () => (seenWeapons ??= new Set([...SEEN_5, ...[...gunvariants().DISCOVERED].map((x) => fl.h(x))])),
});

// Seen hashes with no known name, with the game's text and what the counters showed they are.
export const UNNAMED = new Map([
  [0x39f29f10, ['Whitetail Doe', 'uncounted']],
  [0xdabd068c, ['Cheddar Biscuit', 'uncounted']],
  [0xbf2b065a, ['Peaches', 'uncounted']],
  [0xf59f9d17, ['Claw Hammer', 'uncounted']],
  [0x4969611c, ['Combat Knife', 'uncounted']],
  [0xd17e2826, ['Metal Detector', 'equipment']],
  [0xba1a380d, ['L35P', 'base']],
  [0x865b7f60, [null, 'base']],
  [0xb16e0de6, ['Boomazoom', 'base']],
  [0x7f7dc726, [null, 'standout']],
  [0xfdc63d86, ['Venturas BLVD Elegy', 'standout']],
  [0xd7c5bf8c, ['Cellerica Caddy', 'standout']],
  [0x7fc98542, ['Police Lowline', 'uncounted']],
  [0x6a8f503d, ['Shining Sea Squalo', 'base or standout']],
  [0x345b8f37, ['Hydroblast', 'base or standout']],
  [0xe54c8bcf, ['Airboat 09', 'base or standout']],
  [0x7d7c88c0, ['Sea Enchantress', 'base or standout']],
  [0xfe77eae6, ['Transient', 'base or standout']],
  [0x1b0b0c83, ['S23 CCS', 'base or standout']],
  [0xc5541dcf, [null, 'base or standout']],
  [0x4c1ed648, [null, 'base or standout']],
  [0xa63b5647, ['B3000 Excavator', 'base or standout']],
  [0x836ba642, [null, 'base or standout']],
  [0x881b4b5a, ['SuperVolito', 'base or standout']],
  [0xde08b098, [null, 'base or standout']],
  [0x05cec17e, [null, 'base or standout']],
  [0xfbc312fd, ['Vapid Dominator Buggy', 'base or standout']],
  [0xe0011fc7, ["'67 Dominator Buggy", 'base or standout']],
  [0x5c07a028, [null, 'base or standout']],
]);
export const WEAPON_NOT_STANDARD = new Set(['weaponspec_melee_bat_metal', 'weaponspec_melee_knife_diver',
  'weaponspec_melee_knife_edc', 'weaponspec_melee_knife_fixed', 'weaponspec_launched_rpg_homing'].map(fl.joaat));
export const _WEAPON_EXCLUDE = ['_arcade_', 'weaponspec_sports_', 'weaponkit_sports_', 'weaponspec_tool_', 'weaponkit_tool_',
  'weaponspec_unarmed', 'weaponspec_thrown_item_default'];

export function _labels(hh) {
  return tget(gamelabels().QUALIFIER_LABELS, hh) || tget(itemnames().ITEM_LABELS, hh) || (UNNAMED.get(hh) || [null])[0]
    || gamenames().text(hh) || null;
}

const pysorted = (xs) => [...xs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

// {type: [{hash, name, label, grade, counts}]}; counts = counters the entry moves
export function _candidates() {
  const out = pydict({ [T_ANIMALS]: [], [T_VEHICLES]: [], [T_WEAPONS]: [] });
  const qnames = pysorted(statnames().QUALIFIER_NAMES);
  const seen = SEEN;
  for (const n of qnames) {
    if (n.startsWith('discoverable_name_')) {
      const hh = fl.joaat(n);
      out[T_ANIMALS].push({ hash: hh, name: n, label: _labels(hh), grade: seen[T_ANIMALS].has(hh) ? 'seen' : 'named', counts: ['animals'] });
    }
  }
  for (const n of qnames) {
    if (n.endsWith('_base_spec')) {
      const model = n.slice(0, -'_base_spec'.length);
      const hh = fl.joaat(model);
      out[T_VEHICLES].push({ hash: hh, name: model, label: tget(gamelabels().QUALIFIER_LABELS, fl.joaat(n)) || gamenames().vehicle(hh) || null,
        grade: seen[T_VEHICLES].has(hh) ? 'seen' : 'named', counts: ['vehicles', 'base'] });
    }
  }
  for (const [hh, [label, role]] of UNNAMED) {
    if (seen[T_VEHICLES].has(hh) && role === 'base') out[T_VEHICLES].push({ hash: hh, name: null, label, grade: 'seen', counts: ['vehicles', 'base'] });
  }
  const names = pysorted(new Set([...itemnames().ITEM_NAMES, ...statnames().QUALIFIER_NAMES]
    .filter((n) => typeof n === 'string' && (n.startsWith('weaponspec_') || n.startsWith('weaponkit_')))));
  const sw = seen[T_WEAPONS];
  for (const n of names) {
    const hh = fl.joaat(n);
    const isSeen = sw.has(hh);
    if (!isSeen && (_WEAPON_EXCLUDE.some((x) => n.includes(x)) || (n.startsWith('weaponkit_') && n.endsWith('_001')))) continue;
    let counts;
    if (n.startsWith('weaponkit_')) counts = ['weapons'];
    else if (WEAPON_NOT_STANDARD.has(hh) || (!isSeen && n.startsWith('weaponspec_melee_') && !n.endsWith('_default'))) counts = [];
    else counts = ['weapons', 'standard'];
    out[T_WEAPONS].push({ hash: hh, name: n, label: _labels(hh), grade: isSeen ? 'seen' : 'named', counts });
  }
  for (const [hh, [label]] of UNNAMED) {
    if (sw.has(hh)) out[T_WEAPONS].push({ hash: hh, name: null, label, grade: 'seen', counts: [] });
  }
  const have = new Set(out[T_WEAPONS].map((c) => c.hash));
  for (const hh of [...sw].filter((x) => !have.has(x)).sort((a, b) => a - b)) {   // listed by the game, no name known: counted nowhere
    out[T_WEAPONS].push({ hash: hh, name: null, label: _labels(hh), grade: 'seen', counts: [] });
  }
  return out;
}

// CANDIDATES: computed on first read of any type
let cands = null;
const candidates = () => (cands ??= _candidates());
export const CANDIDATES = pydict({});
for (const t of [T_ANIMALS, T_VEHICLES, T_WEAPONS]) Object.defineProperty(CANDIDATES, t, { enumerable: true, get: () => candidates()[t] });
export const GROUPS = { animals: T_ANIMALS, vehicles: T_VEHICLES, weapons: T_WEAPONS };

// {type: [[hash, flag]]} from the section
export function _lists(secTxt) {
  const out = pydict({});
  for (const e of fl.payload(secTxt, SEC)[K_LIST]) {
    const names = (((e[K_NAMES] || {}).$data) || []).map((x) => Number(BigInt.asUintN(32, BigInt(x))));
    const flags = ((e[K_FLAGS] || {}).$data) || [];
    if (names.length !== flags.length) throw new fl.FeatureError('layout_changed');
    out[e[K_TYPE]] = names.map((x, i) => [x, flags[i]]);
  }
  return out;
}

const RISK = { animals: 'medium', weapons: 'medium', vehicles: 'high' };

export function read(b) {
  const s = new fl.Save(b);
  const lists = _lists(s.text(SEC));
  const st = new fl.Stats(s.text(fl.STATS));
  const types = [];
  for (const [gname, t] of Object.entries(GROUPS)) {
    const present = new Map(lists.get(t, []));
    const entries = CANDIDATES[t].map((c) => ({ id: fl.hexid(c.hash), name: c.name, label: c.label, grade: c.grade, counts: [...c.counts],
      discovered: present.has(c.hash), flag: present.has(c.hash) ? present.get(c.hash) : null }));
    const cand = new Set(CANDIDATES[t].map((c) => c.hash));
    const extra = lists.get(t, []).filter(([hh]) => !cand.has(hh))
      .map(([hh, f]) => ({ id: fl.hexid(hh), label: _labels(hh), flag: f, role: (UNNAMED.get(hh) || [null, null])[1] }));
    const flags = {};
    for (const [, f] of lists.get(t, [])) flags[String(f)] = (flags[String(f)] || 0) + 1;
    types.push({ group: gname, type: t, listed: present.size, flags,
      candidates: entries.length, discovered: entries.filter((e) => e.discovered).length,
      seenCandidates: entries.filter((e) => e.grade === 'seen').length,
      missingSeen: entries.filter((e) => e.grade === 'seen' && !e.discovered).length,
      missingNamed: entries.filter((e) => e.grade === 'named' && !e.discovered).length,
      entries, otherListed: extra, risk: RISK[gname] });
  }
  const counters = {
    animals: { studied: st.value(STUDIED, C_ANIMALS), studied2: st.value(STUDIED, C_ANIMALS2), tabs: ANIMAL_TABS,
      percent: st.value('totalprogressmade', 'animalsdiscovered'), for100: FOR_100.animals },
    vehicles: { studied: st.value(STUDIED, C_VEHICLES), base: st.value(STUDIED, C_BASE),
      percent: st.value('totalprogressmade', 'vehiclesdiscovered'), for100: FOR_100.vehicles },
    weapons: { studied: st.value(STUDIED, C_WEAPONS), standard: st.value(STUDIED, C_STANDARD),
      percent: st.value('totalprogressmade', 'weaponsdiscovered'), for100: FOR_100.weapons },
  };
  // the line counters against the list: at least the listed entries known to count, at most every listed entry
  // (not for vehicles: the base_spec candidates are not the compendium's own pages; vehicles_compendium checks them)
  const byGroup = Object.fromEntries(types.map((x) => [x.group, x]));
  for (const [gname, cname, role] of [['animals', 'studied', 'animals'], ['weapons', 'standard', 'standard']]) {
    const g = byGroup[gname];
    const low = g.entries.filter((e) => e.discovered && e.counts.includes(role)).length;
    const v = counters[gname][cname];
    counters[gname].listedCounting = low;
    counters[gname].listed = g.listed;
    counters[gname].consistent = v === null ? null : low <= v && v <= g.listed;
  }
  const checklist = [{ label: 'ANIMALS', value: counters.animals.studied, of: 100 },
    { label: 'BASE MODEL VEHICLES', value: counters.vehicles.base, of: 200 },
    { label: 'STANDARD ISSUE WEAPONS', value: Math.min(counters.weapons.standard || 0, 50), of: 50 }];
  return {
    feature: FEATURE, types, counters, checklist,
    people: lists.get(T_PEOPLE, []).length,
    equipment: lists.get(T_EQUIPMENT, []).map(([hh, f]) => ({ id: fl.hexid(hh), label: _labels(hh), flag: f })),
    flagMeaning: { 1: 'discovered', 3: 'discovered and examined up close (likely)' },
    risk: 'medium',
    notes: ['Animals: adds every discoverable animal (245); the game shows 232 on its tabs, so a few may stay hidden.',
      'Weapons: adds weapons and variants seen in real saves; others need unverified_ok.',
      "Vehicles: experimental; the per-page counters ('COUPES 13 / 18' and so on) can't be kept in step."],
  };
}

// the section text with hashes (and as many flags) appended to the lists of type typ
export function _append(t, typ, hashes, flag) {
  const [s] = fl.walk(t, fl.CODE, fl.key(SEC), K_LIST);
  for (const [a] of fl.elements(t, s)) {
    const mem = new Map(fl.members(t, a).map(([k, x, y]) => [k, [x, y]]));
    if (!mem.has(K_TYPE) || !mem.has(K_NAMES) || !mem.has(K_FLAGS)) throw new fl.FeatureError('layout_changed');
    if (Number(t.slice(...mem.get(K_TYPE))) !== typ) continue;
    if (!(mem.get(K_NAMES)[0] < mem.get(K_FLAGS)[0])) throw new fl.FeatureError('layout_changed');
    const names = fl.typed_values(t, mem.get(K_NAMES)[0])[1];
    const flags = fl.typed_values(t, mem.get(K_FLAGS)[0])[1];
    if (names.length !== flags.length) throw new fl.FeatureError('layout_changed');
    t = fl.typed_append(t, mem.get(K_FLAGS)[0], hashes.map(() => String(flag)));     // Flags come later in the text
    return fl.typed_append(t, mem.get(K_NAMES)[0], hashes.map((x) => String(x >>> 0)));
  }
  throw new fl.FeatureError('layout_changed');
}

const idOf = (x) => (typeof x === 'number' ? fl.h(x) : fl.h(x.startsWith('0x') ? x : '0x' + x));

// choice: {groups: ['animals', 'weapons', 'vehicles'], ids: [hex ids] (optional filter), flag: 1 | 3,
// unverified_ok: false} -> [new Buffer, log]. flag applies to animals and vehicles; weapons always get 1. Without
// unverified_ok: animals (all 245) and weapons seen in real saves; vehicles and never-seen weapons need it.
export function apply(b, choice) {
  choice = choice || {};
  const groups = choice.groups ?? ['animals', 'weapons'];
  if ([...groups].some((g) => !Object.hasOwn(GROUPS, g))) throw new fl.FeatureError('unknown_group');
  const unverified = Boolean(choice.unverified_ok);
  if (groups.includes('vehicles') && !unverified) throw new fl.FeatureError('vehicles_unverified');
  const flag = Math.trunc(Number(choice.flag ?? 1));
  if (flag !== 1 && flag !== 3) throw new fl.FeatureError('bad_value');
  let only = null;
  if (choice.ids && choice.ids.length) only = new Set(choice.ids.map(idOf));
  const s = new fl.Save(b);
  let t = s.text(SEC);
  const lists = _lists(t);
  const st = new fl.Stats(s.text(fl.STATS));
  const log = [];
  const need = (base, qual) => {
    const v = st.value(base, qual);
    if (v === null) throw new fl.FeatureError('layout_changed');
    return v;
  };
  for (const gname of groups) {
    const typ = GROUPS[gname];
    const gflag = typ === T_WEAPONS ? 1 : flag;        // weapons only ever use 1 in real saves
    const present = new Set(lists.get(typ, []).map(([hh]) => hh));
    const add = [];
    for (const c of CANDIDATES[typ]) {
      if (present.has(c.hash) || (only !== null && !only.has(c.hash))) continue;
      if (c.grade !== 'seen' && gname === 'weapons' && !unverified) continue;
      add.push(c);
      present.add(c.hash);
    }
    if (!add.length) continue;
    t = _append(t, typ, add.map((c) => c.hash), gflag);
    const n = Object.fromEntries(['animals', 'vehicles', 'base', 'weapons', 'standard'].map((k) => [k, add.filter((c) => c.counts.includes(k)).length]));
    log.push({ what: 'compendium', group: gname, added: add.length, flag: gflag,
      grades: Object.fromEntries(['seen', 'named'].map((g) => [g, add.filter((c) => c.grade === g).length])) });
    if (gname === 'animals') {
      const cur = need(STUDIED, C_ANIMALS);
      st.set(STUDIED, C_ANIMALS, cur + n.animals, 'Animals discovered');
      const cur2 = need(STUDIED, C_ANIMALS2);              // the tabs' count: at most 232, as in a complete save
      st.set(STUDIED, C_ANIMALS2, Math.max(cur2, Math.min(cur2 + n.animals, ANIMAL_TABS)), 'Animals discovered (second counter)');
      st.set('totalprogressmade', 'animalsdiscovered', fl.pct32(cur + n.animals, 100), 'Animals, part of 100% completion');
    } else if (gname === 'weapons') {
      st.set(STUDIED, C_WEAPONS, need(STUDIED, C_WEAPONS) + n.weapons, 'Weapons discovered');
      const cur = need(STUDIED, C_STANDARD);
      st.set(STUDIED, C_STANDARD, cur + n.standard, 'Standard issue weapons discovered');
      st.set('totalprogressmade', 'weaponsdiscovered', fl.pct32(cur + n.standard, 50), 'Weapons, part of 100% completion');
    } else {
      st.set(STUDIED, C_VEHICLES, need(STUDIED, C_VEHICLES) + n.vehicles, 'Vehicles discovered');
      const cur = need(STUDIED, C_BASE);
      st.set(STUDIED, C_BASE, cur + n.base, 'Base model vehicles discovered');
      st.set('totalprogressmade', 'vehiclesdiscovered', fl.pct32(cur + n.base, 200), 'Vehicles, part of 100% completion');
      log.push({ what: 'category_counters_not_updated', group: 'vehicles', added: add.length,
        note: 'per-page studied.<category> counters no longer sum to studied.vehicles' });
    }
  }
  if (!log.some((x) => x.what === 'compendium')) return [b, log];
  s.set_text(SEC, t);
  const [txt, slog] = st.apply();
  s.set_text(fl.STATS, txt);
  return [s.build(), log.concat(slog)];
}
