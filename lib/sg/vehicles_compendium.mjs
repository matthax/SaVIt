// Port of NotHGM/save-garage engine/vehicles_compendium.py (GPL-3.0, with the additional terms in NOTICE): BASE MODEL
// VEHICLES x / 200 on the 100% checklist. Reads studied.<2b12592f>/story000 (base models), studied.vehicles, the page
// counters studied.<page> and the compendium's vehicle list (section dbf71c51, DiscoverableType 3). apply() appends
// models' keys (joaat(gameName)) with flag 1 (or 3) and moves studied.vehicles, studied.<2b12592f>, each model's page
// counter (never past the 'all cars discovered' reference value, CAPS), totalprogressmade.vehiclesdiscovered and the
// overall figure; incomplete challenge trackers that mirror a moved counter follow it (activities2.mirror_trackers).
import { createRequire } from 'node:module';
import * as challenges from './challenges.mjs';
import * as checklist from './checklist.mjs';
import * as compendium from './compendium.mjs';
import * as fl from './featurelib.mjs';

const require = createRequire(import.meta.url);

export const FEATURE = 'vehicles_compendium';
export const SEC = compendium.SEC;
export const T_VEHICLES = compendium.T_VEHICLES;
export const STUDIED = 'studied';
export const C_VEHICLES = 'vehicles', C_BASE = 0x2b12592f;
export const FOR_100 = 200;
export const PCT = ['totalprogressmade', 'vehiclesdiscovered'];
export const FLAG = 1;

// model -> gameName where they differ (each joaat equals a key seen in a game-written compendium list)
export const GAME_NAMES = { airgator: 'airboat', bombora: 's23', willard: 'transient', digger: 'excavator',
  mobilityscooter: 'mobility', lurepredator: 'l35p', seashark: 'hydroblast', seaenchantress: 'seaenchantr',
  dominatorbuggy: 'dominatorbu', supervolito: 'svolito' };

// compendium key of a model: joaat(gameName)
export const key_of = (model) => fl.joaat(Object.hasOwn(GAME_NAMES, model) ? GAME_NAMES[model] : model);

// [category, page counter studied.<q>, every base model of the page]; order = 'min' order
export const PAGES = [
  ['Coupes', 0xee17db65, ['akane', 'arcturus', 'blista2', 'cypher', 'drafter', 'elegy', 'fr36', 'futo', 'hustler', 'lasso',
    'paragon', 'penumbra', 'penumbraff', 'ruiner', 'schutzen', 'vectre', 'windsor2', 'zion2']],
  ['SUVs', 0x97f2e8d3, ['aleutian', 'allander', 'astron', 'baller2', 'baller8', 'cavalcade3', 'crawler', 'dorado', 'dubsta',
    'granger', 'granger3600lx', 'gresleyxt', 'hellion', 'jubilee', 'kamacho', 'landstalker2', 'mesa',
    'montagne', 'montagnexl', 'reblagts', 'riataclassic', 'toros', 'xls']],
  ['Pickups', 0xc82e2dbe, ['bison', 'bison1800', 'bison3800', 'bison900', 'bobcatxl', 'caracara4x4', 'contender', 'montagnepu',
    'rancher', 'rebel', 'reclaimer', 'reclaimerclassic', 'riata', 'sandking_4dr', 'sandkingxt', 'walton',
    'yosemite1500']],
  ['Sports', 0x9ef3195e, ['banshee', 'carbonizzare', 'comet7', 'cometretro', 'coquette', 'coquette4', 'growler', 'mambagt',
    'neon', 'schafter3', 'sentinelclassic2', 'sultan', 'wymankitcar']],
  ['Supercars', 0x37a38f02, ['cheetah2', 'emerus', 'furia', 'infernus2', 'italirsx', 'tempesta', 'thrax', 'vitello', 'zorrusso']],
  ['Vans', 0x5f3ef66d, ['boxville', 'burrito', 'journey', 'minivan', 'moocher', 'rumpo', 'shifter', 'shuttle', 'speedo',
    'spritz', 'trotter', 'vivanite', 'youga2', 'yougaxl']],
  ['Utility', 0x7fe14bbb, ['airtug', 'caddy', 'caddy2', 'forklift', 'golfcarthotrod', 'ripley', 'taco', 'telehandler',
    'towtruck']],
  ['Muscle Cars', 0x797cf81e, ['buccaneer', 'chino', 'coquette2', 'declasse500', 'devanity', 'deviant', 'dominator', 'dominator7',
    'dominator9', 'dominatorclassic', 'ganado', 'gauntlet4', 'gauntlet5', 'hermes', 'manana', 'phoenix',
    'picador', 'slamvan', 'stallion', 'stanier55', 'transgressor', 'tulip', 'tulip2', 'vamos',
    'vigero3', 'yosemite']],
  ['Sedans', 0xb34a29b2, ['animus', 'asterope2', 'bogan', 'buffalo', 'buffalo6', 'chavosxs', 'emperor', 'feroci', 'greta',
    'grouse', 'impaler5', 'impaler6', 'intruder', 'jugular', 'lowline', 'meritlx', 'parkland', 'pmp700',
    'primo', 'raiden', 'schafters', 'stanier', 'stanierg2', 'sugoi', 'sungrazer', 'tailgater2', 'vstr',
    'willard', 'woodland']],
  ['Bikes', 0x8e0937f5, ['alvinov1', 'aphid', 'avarus', 'blazer4', 'bmx', 'carbonrs', 'cliffhanger', 'cruiser', 'crusher',
    'double', 'eboost', 'enduro', 'erode', 'esskey', 'fcr', 'lectro', 'lombike', 'manchez',
    'mobilityscooter', 'nightblade2', 'nimbe', 'ragno', 'sanchez', 'scorcher', 'sfb1000', 'sovereign107',
    'tribike', 'verus', 'zombieb']],
  ['Watercraft', 0x1022c6ab, ['airgator', 'azure', 'blade500', 'bombora', 'calder', 'clarion', 'cretacean', 'dibnah', 'dinghy',
    'flatdeck', 'fortune', 'hemming', 'kayak', 'lurepredator', 'marquis', 'nepa', 'pontoon', 'rhode',
    'seaenchantress', 'seashark', 'sedna', 'shasa', 'skivvy', 'speeder700gt', 'squalo', 'tao', 'torlan',
    'yakuruna']],
  ['Aircraft', 0x436bbda1, ['216cstreamer', 'crake', 'dodo', 'duster', 'duster2', 'jet', 'jet2', 'mallard', 'mammatus',
    'maverick', 'nimbus', 'seasparrow', 'shamal', 'supervolito', 'swift', 'volatus']],
];
// page members that are never added, with the reason
export const NOT_OFFERED = Object.fromEntries([
  ...['216cstreamer', 'calder', 'swift'].map((m) => [m, 'key weak: no name key for the model, or several game-text keys carry its display name']),
  ...['deviant', 'riataclassic', 'transgressor', 'wymankitcar'].map((m) => [m, 'Ultimate Edition vehicle']),
  ['stanier55', 'pack vehicle (Vintage Vice City)']]);
// offered models whose key is inferred from the game text alone (the rest are confirmed)
export const LIKELY = new Set(['aleutian', 'azure', 'esskey', 'shamal', 'taco', 'woodland']);
// confirmed by the game's own vehicle data rather than a save list (gameName = model name, so the key is joaat(model))
export const VEHICLE_DATA = new Set([
  'aphid', 'arcturus', 'blazer4', 'bobcatxl', 'buccaneer', 'caddy2', 'carbonrs', 'chino', 'cliffhanger', 'cometretro',
  'coquette2', 'crake', 'cretacean', 'crusher', 'declasse500', 'devanity', 'dibnah', 'dominator7', 'double', 'drafter',
  'duster', 'emerus', 'fcr', 'flatdeck', 'forklift', 'fortune', 'fr36', 'gauntlet5', 'golfcarthotrod', 'gresleyxt',
  'growler', 'hermes', 'journey', 'kamacho', 'lectro', 'mallard', 'marquis', 'mesa', 'montagnepu', 'moocher', 'nimbus',
  'penumbraff', 'pmp700', 'pontoon', 'primo', 'reclaimerclassic', 'ripley', 'sandkingxt', 'sedna', 'shuttle', 'skivvy',
  'slamvan', 'spritz', 'sungrazer', 'tao', 'telehandler', 'torlan', 'tribike', 'trotter', 'tulip2', 'verus', 'vigero3',
  'volatus', 'walton', 'windsor2', 'yosemite', 'youga2', 'yougaxl', 'zombieb']);
// the other page counters identified by series (not used for adding; documented and tested)
export const OTHER_PAGES = { Emergency: [0x32f90aa2], Military: [0x0085e736], Trucks: [0xadeae663, 0xea384fd4],
  'Transport Vehicles': [0x8b30431d, 0x704b9a5f], Industrial: [0xbd646822, 0x8bd2aa53],
  'Off-Road Vehicles': [0xacc5c529, 0x7ac90154],
  'base model 865b7f60 (name unknown) and one more entry': [0x127d7901] };
// The pages the 'all cars discovered' reference saves settle: [category, counter, cap (the counter in the reference
// save), models]. Transport Vehicles is left out (no counter is known to be its own).
export const EXTRA_PAGES = [
  ['Emergency', 0x32f90aa2, 7, ['ambulance', 'ambulance2', 'brigade', 'coastguard', 'firetruk2', 'riot', 'stockade']],
  ['Military', 0x0085e736, 8, ['apc', 'buzzard', 'cargobob', 'lazer', 'patriot3', 'rhino', 'ridgway', 'valkyrie']],
  ['Trucks', 0xadeae663, 11, ['benson', 'biff', 'guardiantx2', 'hauler', 'iota', 'mb210', 'mule', 'packer', 'phantom3',
    'rubble', 'tiptruck']],
  ['Industrial', 0xbd646822, 6, ['bulldozer', 'crane', 'digger', 'dump', 'furrowtc2350', 'tractor2']],
  ['Off-Road Vehicles', 0xacc5c529, 7, ['bandito', 'bfinjection4', 'blast', 'dominatorbuggy', 'marshall', 'outlaw', 'swamp',
    'wastelander']],
];
// models of a page the reference save lists but whose page this tool cannot name (no counter moves for them)
export const UNCOUNTED_PAGES = { 'Transport Vehicles': ['airbus', 'bus2', 'coach', 'rentalbus', 'seacab'] };
// listed in the reference save, counted by no page: the Police Lowline (model hash 7fc98542, no model name known)
export const UNCOUNTED_KEYS = [0x7fc98542];
// every page counter's value in the reference save (the most it is ever raised to)
export const CAPS = new Map([
  [0xee17db65, 18], [0x97f2e8d3, 23], [0xc82e2dbe, 17], [0x9ef3195e, 13], [0x37a38f02, 9], [0x5f3ef66d, 14], [0x7fe14bbb, 9],
  [0x797cf81e, 25], [0xb34a29b2, 29], [0x8e0937f5, 29], [0x1022c6ab, 27], [0x436bbda1, 15],
  ...EXTRA_PAGES.map(([, q, cap]) => [q, cap]),
]);
// model -> [category, page counter]
export const PAGE_OF = Object.fromEntries([
  ...PAGES.flatMap(([cat, q, models]) => models.map((m) => [m, [cat, q]])),
  ...EXTRA_PAGES.flatMap(([cat, q, , models]) => models.map((m) => [m, [cat, q]])),
]);
export const EXTRA_MODELS = EXTRA_PAGES.flatMap(([, , , models]) => models);
export const ORDER = [...PAGES.flatMap(([, , models]) => models.filter((m) => !Object.hasOwn(NOT_OFFERED, m))), ...EXTRA_MODELS];
export const HELD_ORDER = PAGES.flatMap(([, , models]) => models.filter((m) => Object.hasOwn(NOT_OFFERED, m)));  // only with held: true
export const FLAGS = [1, 3];        // 1 discovered (the default); 3 is what 388 of the reference's 389 hold

const offered = (m) => !Object.hasOwn(NOT_OFFERED, m);

export function grade(model) {
  if (!offered(model)) return 'held back';
  return LIKELY.has(model) ? 'likely' : 'confirmed';
}

// Set of the vehicle keys the compendium lists
export function _listed(t) {
  const lists = compendium._lists(t);
  const v = typeof lists.get === 'function' ? lists.get(T_VEHICLES, []) : (lists[T_VEHICLES] || []);
  return new Set(v.map(([h]) => h));
}

// Map page qualifier -> value of every studied.<q>/story000 row that is not one of the six totals
export function _studied_pages(st) {
  const tot = new Set([fl.joaat('vehicles'), fl.joaat('animals'), fl.joaat('weapons'), 0x2b12592f, 0x8dc8c123, 0x4fa68fa3]);
  const out = new Map();
  const B = fl.joaat(STUDIED), O = fl.joaat('story000');
  for (const k of st.where.keys()) {
    const [b, q, o] = String(k).split(',').map(Number);
    if (b === B && o === O && !tot.has(q)) out.set(q, st.value(b, q));
  }
  return out;
}

const sum = (xs) => xs.reduce((a, b) => a + (b || 0), 0);

export function read(b) {
  const s = new fl.Save(b);
  const st = new fl.Stats(s.text(fl.STATS));
  const listed = _listed(s.text(SEC));
  const base = st.value(STUDIED, C_BASE);
  const pool = ORDER.filter((m) => !listed.has(key_of(m)));
  const need = Math.max(0, FOR_100 - (base || 0));
  const take = pool.slice(0, need);
  const pages = [];
  for (const [cat, q, models] of PAGES) {
    const have = models.filter((m) => listed.has(key_of(m)));
    const missing = models.filter((m) => !listed.has(key_of(m)) && offered(m));
    pages.push({ category: cat, counter: fl.hexid(q), value: st.value(STUDIED, q), models: models.length,
      listed: have.length, consistent: st.value(STUDIED, q) === have.length, missing,
      candidates: missing.map((m) => ({ model: m, key: fl.hexid(key_of(m)), grade: grade(m) })),
      heldBack: models.filter((m) => !listed.has(key_of(m)) && !offered(m)).map((m) => ({ model: m, why: NOT_OFFERED[m] })),
      minAdds: take.filter((m) => PAGE_OF[m][0] === cat).length });
  }
  const extra = EXTRA_PAGES.map(([cat, q, cap, models]) => ({ category: cat, counter: fl.hexid(q), value: st.value(STUDIED, q), cap,
    models: models.length, listed: models.filter((m) => listed.has(key_of(m))).length,
    missing: models.filter((m) => !listed.has(key_of(m))) }));
  const heldPool = HELD_ORDER.filter((m) => !listed.has(key_of(m)));
  const allpages = _studied_pages(st);
  const lists = compendium._lists(s.text(SEC));
  const tools = (typeof lists.get === 'function' ? lists.get(compendium.T_EQUIPMENT, []) : (lists[compendium.T_EQUIPMENT] || [])).length;
  const pageSum = sum([...allpages.values()]);
  return {
    feature: FEATURE, checklist: { label: 'BASE MODEL VEHICLES', value: base, of: FOR_100 },
    percent: st.value(...PCT), studiedVehicles: st.value(STUDIED, C_VEHICLES), listed: listed.size,
    pages, extraPages: extra, candidates: pool.length, needed: need,
    all: { adds: pool.length + UNCOUNTED_KEYS.filter((k) => !listed.has(k)).length, held: heldPool,
      uncountedPages: Object.fromEntries(Object.entries(UNCOUNTED_PAGES).map(([c, ms]) => [c, ms.filter((m) => !listed.has(key_of(m)))])),
      flag: FLAG, flags: [...FLAGS] },
    min: { adds: take.length, reaches: (base || 0) + take.length, short: need - take.length,
      likelyKeys: take.filter((m) => LIKELY.has(m)).length,
      byPage: Object.fromEntries(pages.filter((p) => p.minAdds).map((p) => [p.category, p.minAdds])) },
    pageSum: { pages: pageSum, vehicles: st.value(STUDIED, C_VEHICLES), tools,
      excess: pageSum - (st.value(STUDIED, C_VEHICLES) || 0) - tools },
    pagesConsistent: pages.every((p) => p.consistent),
    possible: pool, risk: 'medium',
    notes: ['Adds base models from twelve pages whose page counters match the saves exactly, with their page counters, so '
      + "'COUPES 13 / 18' and the other pages stay right. Boats, aircraft, bikes and sedans are included since round 16. "
      + 'With count all it also adds the Emergency, Military, Trucks, Industrial and Off-Road pages, which the all-cars-discovered '
      + 'reference saves settled, and no counter is raised past that reference value.',
    'Keys are joaat(gameName): seen in a save (confirmed) or inferred from the game text (likely). Transport Vehicles '
      + '(two possible counters) is left out, and so are the weak-key and Ultimate Edition / pack vehicles unless held is set.',
    'The models show as discovered but never driven. The game lists the standout vehicles (unique presets) too: 60 of them are in the reference save and are not added.'],
  };
}

const iterable = (x) => x !== null && x !== undefined && typeof x !== 'string' && !Buffer.isBuffer(x) && typeof x[Symbol.iterator] === 'function';

// choice: {count: 'min' | 'all' | int, models: [model names] (optional filter), held: bool (also the models held
// back), flag: 1 | 3} -> [new Buffer, log]. 'all' adds every offered model, the extra pages' models and the Police
// Lowline. moved stat rows are passed to activities2.mirror_trackers as a Map keyed `${base},${qual},${owner}` (u32s).
export function apply(b, choice = null) {
  choice = choice || {};
  const count = 'count' in choice ? choice.count : 'min';
  const want = 'models' in choice && choice.models !== null && choice.models !== undefined ? choice.models : null;
  const held = 'held' in choice ? choice.held : false;
  const flag = 'flag' in choice ? choice.flag : FLAG;
  if (typeof held !== 'boolean' || typeof flag !== 'number' || !FLAGS.includes(flag)) throw new fl.FeatureError('bad_request');
  let wantSet = null;
  if (want !== null) {
    if (!iterable(want)) throw new fl.FeatureError('unknown_model');
    wantSet = new Set(want);
    if ([...wantSet].some((m) => typeof m !== 'string' || !Object.hasOwn(PAGE_OF, m))) throw new fl.FeatureError('unknown_model');
    if ([...wantSet].some((m) => !offered(m)) && !held) throw new fl.FeatureError('not_offered');
  }
  if (!(count === 'min' || count === 'all' || (Number.isInteger(count) && count >= 0))) throw new fl.FeatureError('bad_request');
  const s = new fl.Save(b);
  let t = s.text(SEC);
  const listed = _listed(t);
  const st = new fl.Stats(s.text(fl.STATS));
  const base = st.value(STUDIED, C_BASE);
  if (base === null) throw new fl.FeatureError('layout_changed');
  const order = held ? [...ORDER, ...HELD_ORDER] : ORDER;
  const pool = order.filter((m) => !listed.has(key_of(m)) && (wantSet === null || wantSet.has(m)));
  const n = count === 'all' ? pool.length : count === 'min' ? Math.max(0, FOR_100 - base) : count;
  const add = pool.slice(0, n);
  const keys = add.map(key_of);
  if (count === 'all' && wantSet === null) keys.push(...UNCOUNTED_KEYS.filter((k) => !listed.has(k)));
  const log = [];
  if (count === 'min' && add.length < FOR_100 - base) log.push({ what: 'short_of_target', base, added: add.length, needed: FOR_100 - base });
  if (!keys.length) return [b, log];
  t = compendium._append(t, T_VEHICLES, keys, flag);
  s.set_text(SEC, t);
  const moved = new Map();
  const bump = (q, k, label) => {
    const old = st.value(STUDIED, q);
    if (old === null) throw new fl.FeatureError('layout_changed');
    if (k) {
      st.set(STUDIED, q, old + k, label);
      moved.set(`${fl.joaat(STUDIED)},${fl.h(q)},${fl.joaat('story000')}`, [old, old + k]);
    }
    return old;
  };
  const per = new Map();                                    // `${cat}|${q}` -> [cat, q, models added]
  for (const m of add) {
    const [cat, q] = PAGE_OF[m];
    const k = `${cat}|${q}`;
    if (!per.has(k)) per.set(k, [cat, q, 0]);
    per.get(k)[2] += 1;
  }
  const counted = [];                                       // [cat, q, counted]
  for (const [cat, q, k] of per.values()) {
    const old = st.value(STUDIED, q);
    if (old === null) throw new fl.FeatureError('layout_changed');
    counted.push([cat, q, Math.max(0, Math.min(k, (CAPS.has(q) ? CAPS.get(q) : old + k) - old))]);   // never past the reference
  }
  const total = sum(counted.map((x) => x[2]));
  bump(C_VEHICLES, total, 'Vehicles discovered');
  bump(C_BASE, total, 'Base model vehicles discovered');
  for (const [cat, q, k] of counted) bump(q, k, 'Vehicle compendium page: ' + cat);
  st.set(PCT[0], PCT[1], fl.pct32(base + total, FOR_100), 'Vehicles, part of 100% completion');
  checklist.refresh_overall(st);
  log.push({ what: 'compendium_vehicles', added: keys.length, flag, models: add, counted: total,
    uncounted: keys.length - total, likelyKeys: add.filter((m) => LIKELY.has(m)),
    pages: Object.fromEntries(counted.map(([cat, , k]) => [cat, k])) });
  const activities2 = require('./activities2.mjs');
  const ct = s.text(challenges.SEC);
  const [ct2, tlog] = activities2.mirror_trackers(ct, moved);
  if (ct2 !== ct) s.set_text(challenges.SEC, ct2);
  const [txt, slog] = st.apply();
  s.set_text(fl.STATS, txt);
  return [s.build(), log.concat(tlog, slog)];
}
