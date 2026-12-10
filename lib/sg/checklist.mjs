// Port of NotHGM/save-garage engine/checklist.py (GPL-3.0, with the additional terms in NOTICE): the 100% checklist and
// the overall '100% COMPLETION' figure. read() gives every line of PROGRESS / STATS / GENERAL / 100% Completion in
// screen order (the cached percentage totalprogressmade.<category>/story000, its counter where known, the total, the
// weight in the overall figure, grade and module) and, with items, whether the item data behind each line agrees.
// apply() changes one stats row: totalprogressmade/story000 (no qualifier), recomputed from the 35 cached percentages:
// overall = sum over the lines in screen order of f32(weight / 100) * percentage, accumulated in float32.
// Every part module read() checks items with (collectibles2, gangs, savedit_more.stunts and this port's own parts) is
// loaded lazily, when read() checks items, and a part that can't be loaded or read just leaves its lines' itemsAgree
// null (as Python's ImportError inside the try does).
import { createRequire } from 'node:module';
import * as fl from './featurelib.mjs';

// the part modules are loaded on first use, as Python imports them inside the functions (tasks, activities, fencing,
// hoops, robberies and vehicles_compendium import this module)
const require = createRequire(import.meta.url);
const tasks = { percent_for: (n) => require('./tasks.mjs').percent_for(n), records: (s) => require('./tasks.mjs').records(s) };

export const FEATURE = 'checklist';
export const TP = 'totalprogressmade';
export const ST = 'story000';
export const OVERALL = [TP, 0];

export const S_STORY = 'STORY & TASKS', S_EXPLORE = 'EXPLORATION & ACTIVITIES', S_DISCOVERY = 'DISCOVERY';

const _l = (key, qual, label, section, of, weight, counter = null, grade = 'c', module = null, unit = 'count') =>
  ({ key, qual, label, section, of, weight, counter, grade, module, unit });

// Screen order. counter = [base, qualifier, owner]; qualifier 0 = none. Hex ints are names not yet cracked.
export const LINES = [
  _l('story', 'story', 'STORY COMPLETION', S_STORY, null, 50, null, 'c', null, 'percent'),
  _l('optionaltasks', 'optionaltasks', 'OPTIONAL TASKS COMPLETED', S_STORY, 100, 6, ['sidetaskscompleted', 0, ST]),
  _l('gangs', 'allgangs', 'GANG OPERATIONS CLEARED', S_STORY, 39, 3, ['ganglocationscleared', 'allgangs', ST], 'b'),
  _l('bankjobs', 'bankrobbery', 'BANK JOBS FULLY COMPLETED', S_STORY, 22, 2, [0x85209c63, 'bankrobbery', ST], 'a', 'robberies'),
  _l('paydayloans', 'paydayloanrobbery', 'PAYDAY LOAN JOBS FULLY COMPLETED', S_STORY, 7, 2, [0x85209c63, 'paydayloanrobbery', ST], 'a', 'robberies'),
  _l('smashngrabs', 'smashngrabsrobbery', "SMASH 'N' GRABS FULLY COMPLETED", S_STORY, 34, 2, [0x85209c63, 'smashngrabsrobbery', ST], 'a', 'robberies'),
  _l('stickups', 'holdupsrobbery', 'STICK UPS FULLY COMPLETED', S_STORY, 50, 2, [0x85209c63, 'holdupsrobbery', ST], 'a', 'robberies'),
  _l('narcotics', 'solddrugs', 'NARCOTICS FENCED', S_STORY, 100000, 2, ['lifetimemoneyearned', 'solddrugs', ST], 'a', 'fencing', 'dollars'),
  _l('jewelry', 'soldjewelry', 'JEWELRY FENCED', S_STORY, 100000, 2, ['lifetimemoneyearned', 'soldjewelry', ST], 'a', 'fencing', 'dollars'),
  _l('markedbills', 'soldcash', 'MARKED BILLS FENCED', S_STORY, 250000, 2, ['lifetimemoneyearned', 'soldcash', ST], 'a', 'fencing', 'dollars'),
  _l('vaults', 'bankvaultrobbed', 'VAULTS HIT', S_STORY, 8, 2, ['robbedvaultsunique', 0, ST], 'a', 'robberies'),
  _l('vehiclesfenced', 'soldvehicles', 'VEHICLES FENCED', S_STORY, 200000, 2, ['lifetimemoneyearned', 'soldvehicles', ST], 'a', 'fencing', 'dollars'),
  _l('kenton', 'soldkentontreasures', 'KENTON SETS COMPLETED', S_EXPLORE, 5, 1, ['numcollected', 'collectiblesetscompleted', ST], 'c', 'collectibles2'),
  _l('cardsets', 'soldsportscards', 'COLLECTIBLE CARD SETS FOUND', S_EXPLORE, 15, 1, null, 'a', 'collectibles2'),
  _l('waink', 'wainklocations', 'WAiNK LOCATIONS SCANNED', S_EXPLORE, 100, 1),
  _l('underwater', 0x3c1ff692, 'UNDERWATER DISCOVERIES FOUND', S_EXPLORE, 33, 1),
  _l('magazines', 'booksandmagazines', 'MAGAZINES, BOOKS & COMICS FOUND', S_EXPLORE, 30, 1, null, 'partial', 'collectibles2'),
  _l('meditation', 'uniquemeditations', 'MEDITATION SPOTS COMPLETED', S_EXPLORE, 15, 1, ['uniquemeditations', 0, ST], 'a', 'activities'),
  _l('flamingos_or_playlists_1', 0x66d7b9dd, 'COCAINE FLAMINGOS DESTROYED or UNIQUE PLAYLISTS COMPLETED', S_EXPLORE, null, 1),
  _l('flamingos_or_playlists_2', 0x69ed6abb, 'COCAINE FLAMINGOS DESTROYED or UNIQUE PLAYLISTS COMPLETED', S_EXPLORE, null, 1),
  _l('styles', 'styles', 'DISCOVERED STYLES', S_EXPLORE, 70, 1, null, 'partial', 'collectibles2'),
  _l('races', 'uniqueraceswon', 'UNIQUE RACES WON', S_EXPLORE, 30, 1, ['uniqueraceswon', 0, ST], 'a', 'activities2'),
  _l('racechallenges', 'racechallenges', 'RACE CHALLENGE GOLD MEDALS', S_EXPLORE, 10, 1, ['numgoldmedals', 'racechallenges', ST], 'a', 'activities2'),
  _l('shootingranges', 'shootingrangegoldmedals', 'SHOOTING RANGE GOLD MEDALS', S_EXPLORE, 42, 1, ['shootingrangegoldmedals', 0, ST], 'a', 'activities2'),
  _l('videogames', 'arcadegameany', 'VIDEO GAMES PLAYED', S_EXPLORE, 4, 1, [0x40af8eca, 0, 'arcadegameany'], 'a', 'activities2'),
  _l('pool', 'pool', 'POOL OPPONENTS DEFEATED', S_EXPLORE, 5, 1, ['opponentsdefeated', 'pool', ST], 'a', 'activities2'),
  _l('minigolf', 'golfcoursescompleted', 'MINI GOLF LOCATIONS PLAYED', S_EXPLORE, 2, 1, ['golfcoursescompleted', 0, ST], 'a', 'activities2'),
  _l('hoops', 'basketballhoopalllocations', 'BASKETBALL HOOPS', S_EXPLORE, 90, 1, ['hoopscored', 'basketballhoopalllocations', ST], 'a', 'hoops'),
  _l('drones', 'droneracesroutescompleted', 'DRONE TIME TRIALS COMPLETED', S_EXPLORE, 42, 1, ['droneracesroutescompleted', 0, ST], 'a', 'activities2'),
  _l('stunts', 'totalstunts', 'STUNTS COMPLETED', S_EXPLORE, 300, 1, ['uniquestuntscompleted', 'totalstunts', ST], 'done', 'savedit.stunt_edits'),
  _l('challenges', 'challengescompleted', 'CHALLENGES COMPLETED', S_EXPLORE, 70, 1, ['challengescompleted', 0, ST], 'done', 'challenges'),
  _l('bret', 0xa49f352b, "BRET'S TARGET DECKS", S_EXPLORE, 15, 1, [0xa49f352b, 'cs_bret_vogel', ST], 'a', 'activities2'),
  _l('vehicles', 'vehiclesdiscovered', 'BASE MODEL VEHICLES', S_DISCOVERY, 200, 1, ['studied', 0x2b12592f, ST], 'a', 'vehicles_compendium'),
  _l('weapons', 'weaponsdiscovered', 'STANDARD ISSUE WEAPONS', S_DISCOVERY, 50, 1, ['studied', 0x8dc8c123, ST], 'done', 'compendium'),
  _l('animals', 'animalsdiscovered', 'ANIMALS', S_DISCOVERY, 100, 1, ['studied', 'animals', ST], 'done', 'compendium'),
];
export const BY_KEY = Object.fromEntries(LINES.map((ln) => [ln.key, ln]));
export const WEIGHTS = Object.fromEntries(LINES.map((ln) => [ln.key, ln.weight]));

// Python's round(): half to even
const pyround = (x) => (Math.abs(x % 1) === 0.5 ? 2 * Math.round(x / 2) : Math.round(x));

// The cached percentage the game keeps for a line with the given counter value. Optional tasks: 0.99 a task, in the
// game's three float32 steps (tasks.percent_for).
export function percent_for(key, count) {
  const ln = BY_KEY[key];
  if (key === 'optionaltasks') return tasks.percent_for(Number(count));
  return fl.pct32(Number(count), ln.of);
}

// the overall figure from {line key: cached percentage}, as the game computes it (float32, screen order)
export function overall_of(pcts) {
  let acc = 0.0;
  for (const ln of LINES) acc = fl.f32(acc + fl.f32(fl.f32(ln.weight / 100.0) * fl.f32(Number(pcts[ln.key] || 0.0))));
  return acc;
}

// {line key: cached percentage} from a featurelib.Stats (pending changes included)
export const percents = (st) => Object.fromEntries(LINES.map((ln) => [ln.key, st.value(TP, ln.qual, fl.STORY, 0.0)]));
export const overall = (st) => overall_of(percents(st));

// Queue the recomputed overall figure in st. Returns [old, new] or null when the row is missing.
export function refresh_overall(st, label = '100% completion (overall figure)') {
  const old = st.value(...OVERALL);
  if (old === null) return null;
  const nw = overall(st);
  st.set(OVERALL[0], OVERALL[1], nw, label);
  return [old, nw];
}

function _counter(st, ln) {
  if (!ln.counter) return null;
  const [base, qual, owner] = ln.counter;
  return st.value(base, qual, owner);
}

// ------------------------------------------------------------------------------------------ items agree
// Each check reads one module part and the checklist line and returns [agree, detail]: true when the items behind the
// line support it, false when they contradict it, null when the part can't tell. A missing key (Python's KeyError)
// throws, and the line then stays unknown.
class KeyMissing extends TypeError {}
const g = (o, k) => {
  if (o === null || typeof o !== 'object' || !(k in o)) throw new KeyMissing(String(k));
  return o[k];
};
const next = (xs, f) => { const x = xs.find(f); if (x === undefined) throw new KeyMissing('StopIteration'); return x; };

// the module readers, loaded on first use (collectibles2, gangs and savedit_more may not be there yet)
export function _part_readers() {
  return {
    tasks: (b) => require('./tasks.mjs').read(b), gangs: (b) => require('./gangs.mjs').read(b),
    robberies: (b) => require('./robberies.mjs').read(b), fencing: (b) => require('./fencing.mjs').read(b),
    collectibles: (b) => require('./collectibles2.mjs').read(b), activities: (b) => require('./activities.mjs').read(b),
    activities2: (b) => require('./activities2.mjs').read(b), hoops: (b) => require('./hoops.mjs').read(b),
    challenges: (b) => require('./challenges.mjs').read(b), vehicles: (b) => require('./vehicles_compendium.mjs').read(b),
    compendium: (b) => require('./compendium.mjs').read(b),
    stunts: (b) => require('./savedit_more.mjs').stunts(new fl.Save(b).text(fl.STATS)),
  };
}

function _story(n, ln) {
  const exp = tasks.percent_for(n);
  const pct = g(ln, 'percent');
  return [pct === null ? null : Math.abs(exp - pct) <= 2e-6, { storyRecords: n, percentFromRecords: exp }];
}

function _optional(p, ln) {
  // the game recounts sidetaskscompleted from the records when a task completes, so it may lag behind them; a counter
  // above the records is what an edit leaves
  const c = g(p, 'counter');
  return [g(c, 'value') === null ? null : c.value <= g(c, 'records'), { counter: c.value, records: c.records }];
}

function _gangs(p, ln) {
  const match = g(g(p, 'allGangs'), 'countersMatchLocations') && g(p, 'gangs').every((x) => g(x, 'countersMatchLocations'));
  return [g(p, 'sectionsInSync') && match, { locationsInStep: p.sectionsInSync, countersMatchLocations: match,
    outOfStep: g(p, 'locations').filter((x) => !g(x, 'inSync')).length }];
}

const _robbery = (key) => (p, ln) => {
  const x = next(g(p, 'lines'), (y) => g(y, 'key') === key);
  return [g(x, 'itemsAgree'), { counter: g(x, 'value'), typesMin: g(x, 'typesMin'), typesMax: g(x, 'typesMax'),
    locationsConsistent: g(x, 'locationsConsistent') }];
};

const _fencing = (key) => (p, ln) => {
  const x = next(g(p, 'lines'), (y) => g(y, 'key') === key);
  return [g(x, 'charactersConsistent') && g(x, 'fencesConsistent'), { byCharacter: x.charactersConsistent,
    byFence: x.fencesConsistent, notByFence: x.notByFence ?? null }];
};

const _cat = (p, key) => next(g(p, 'categories'), (c) => g(c, 'key') === key);

function _kenton(p, ln) {
  const k = _cat(p, 'kenton');
  // a set needs its items: the Ocio doubloons (10) are one set, each of the other five wrecks has 6 treasures
  const backed = (g(g(k, 'doubloonPickupsOcio'), 'doubloons') >= 10 ? 1 : 0) + Math.floor(g(g(k, 'treasures'), 'found') / 6);
  const n = g(k, 'counter');
  return [n === null ? null : n <= backed, { counter: n, setsBackedByItems: backed }];
}

// lines without a counter: at least the identified items found (up to the total), at most those plus every found
// entry no category names
const _found_bound = (lineKey) => (p, ln) => {
  const found = g(g(g(p, 'lines'), lineKey), 'identifiedFound'), v = g(ln, 'value');
  const top = found + g(g(p, 'tables'), 'unidentifiedFound');
  return [v === null ? null : Math.min(found, ln.of) <= v && v <= top, { value: v, identifiedFound: found, atMost: top }];
};

function _underwater(p, ln) {
  const fam = g(_cat(p, 'underwater'), 'family146Found'), v = g(ln, 'value');
  return [v === null ? null : v <= fam, { value: v, scanFamilyFound: fam }];     // each discovery is one of the 146
}

function _meditation(p, ln) {
  const c = g(g(p, 'meditation'), 'counters');
  return [g(c, 'consistent'), { counter: g(c, 'unique'), spots: g(p.meditation, 'done') }];
}

const _act = (key) => (p, ln) => {
  const x = next(g(p, 'lines'), (y) => g(y, 'key') === key);
  return [g(x, 'consistent'), { counter: g(x, 'counter'), items: g(x, 'done') }];
};

function _bret(p, ln) {
  const x = next(g(p, 'lines'), (y) => g(y, 'key') === 'bret');
  const decks = g(x, 'done'), sold = g(x, 'animalsSold');
  return [decks === null || sold === null ? null : decks * 3 <= sold, { decks, animalsSoldToBret: sold }];
}

function _hoops(p, ln) {
  const c = g(g(p, 'counters'), 'scored');
  return [g(c, 'consistent'), { counter: g(c, 'all'), scored: g(p, 'scored') }];
}

function _stunts(p, ln) {
  const done = g(p, 'groups').reduce((n, x) => n + g(x, 'done'), 0);
  return [g(p, 'uniqueTotal') === done, { counter: p.uniqueTotal, completed: done }];
}

function _challenges(p, ln) {
  return [g(g(p, 'counter'), 'consistent') && g(p, 'categories').every((c) => g(c, 'consistent')),
    { counter: g(p.counter, 'value'), records: g(p, 'done') }];
}

function _vehicles(p, ln) {
  return [g(p, 'pagesConsistent'), { pagesOutOfStep: g(p, 'pages').filter((x) => !g(x, 'consistent')).map((x) => g(x, 'category')) }];
}

const _compendium = (group, name) => (p, ln) => {
  const c = g(g(p, 'counters'), group);
  return [g(c, 'consistent'), { counter: g(c, name), listedCounting: g(c, 'listedCounting'), listed: g(c, 'listed') }];
};

// line key -> [part, check]; a line not listed has no reader that can tell (cards, WAiNK, flamingos, playlists)
export const ITEM_CHECKS = {
  story: ['story', _story], optionaltasks: ['tasks', _optional], gangs: ['gangs', _gangs],
  bankjobs: ['robberies', _robbery('bankjobs')], paydayloans: ['robberies', _robbery('paydayloans')],
  smashngrabs: ['robberies', _robbery('smashngrabs')], stickups: ['robberies', _robbery('stickups')],
  vaults: ['robberies', _robbery('vaults')],
  narcotics: ['fencing', _fencing('narcotics')], jewelry: ['fencing', _fencing('jewelry')],
  markedbills: ['fencing', _fencing('markedbills')], vehiclesfenced: ['fencing', _fencing('vehicles')],
  kenton: ['collectibles', _kenton], underwater: ['collectibles', _underwater],
  magazines: ['collectibles', _found_bound('magazines')], styles: ['collectibles', _found_bound('styles')],
  meditation: ['activities', _meditation],
  races: ['activities2', _act('races')], racechallenges: ['activities2', _act('racechallenges')],
  shootingranges: ['activities2', _act('shootingranges')], videogames: ['activities2', _act('videogames')],
  pool: ['activities2', _act('pool')], minigolf: ['activities2', _act('minigolf')],
  drones: ['activities2', _act('drones')], bret: ['activities2', _bret],
  hoops: ['hoops', _hoops], stunts: ['stunts', _stunts], challenges: ['challenges', _challenges],
  vehicles: ['vehicles', _vehicles], weapons: ['compendium', _compendium('weapons', 'standard')],
  animals: ['compendium', _compendium('animals', 'studied')],
};

// Add itemsAgree / itemsSource / itemsDetail to every line; -> summary. parts: module results already read ({part:
// result or null}, an object or a Map); the others are read here (a part that fails gives null).
export function _items_agree(b, s, lines, parts) {
  const cache = new Map(parts instanceof Map ? parts : Object.entries(parts || {}));
  let readers = null;
  for (const ln of lines) {
    const spec = ITEM_CHECKS[ln.key];
    ln.itemsAgree = ln.itemsSource = ln.itemsDetail = null;
    if (!spec) continue;
    const [part, fn] = spec;
    if (!cache.has(part)) {
      try {
        if (part === 'story') cache.set(part, tasks.records(s).filter(([, t]) => t === 1 || t === 3).length);
        else {
          readers = readers || _part_readers();
          cache.set(part, readers[part](b));
        }
      } catch { cache.set(part, null); }      // a part an early save can't show: the line just can't be told
    }
    if (cache.get(part) === null || cache.get(part) === undefined) continue;
    let agree, detail;
    try { [agree, detail] = fn(cache.get(part), ln); } catch (e) {
      if (e instanceof TypeError || e instanceof RangeError) continue;
      throw e;
    }
    ln.itemsAgree = agree === null || agree === undefined ? null : Boolean(agree);
    ln.itemsSource = part === 'story' ? 'tasks' : part;
    ln.itemsDetail = detail;
  }
  return { agree: lines.filter((x) => x.itemsAgree === true).length, disagree: lines.filter((x) => x.itemsAgree === false).map((x) => x.key),
    unknown: lines.filter((x) => x.itemsAgree === null).map((x) => x.key) };
}

const nm = (x) => (typeof x === 'string' ? x : fl.hexid(x));

// The checklist, line by line. items: also check each line against the item data behind it (itemsAgree), reading the
// module parts it needs or taking them from parts ({part: result}).
export function read(b, parts = null, items = true) {
  const s = new fl.Save(b);
  const st = new fl.Stats(s.text(fl.STATS));
  const lines = [];
  for (const ln of LINES) {
    const pct = st.value(TP, ln.qual);
    const cnt = _counter(st, ln);
    let value, source;
    if (cnt !== null && typeof cnt !== 'boolean') { value = cnt; source = 'counter'; }
    else if (pct !== null && ln.of) { value = pyround(pct * ln.of / 100.0); source = 'percent'; }
    else { value = pct; source = 'percent'; }
    let consistent = null;
    if (source === 'counter' && pct !== null && ln.of) {
      const exp = percent_for(ln.key, cnt);
      consistent = Math.abs(exp - pct) <= Math.max(2e-6, Math.abs(pct) * 2e-7);
    }
    const [base, qual, owner] = ln.counter || [null, null, null];
    const shown = source === 'counter' && ln.of ? (value < ln.of ? value : ln.of) : value;   // the screen caps (54 weapons show 50 / 50)
    lines.push({ key: ln.key, label: ln.label, section: ln.section, value, shown, of: ln.of,
      unit: ln.unit, percent: pct, weight: ln.weight, source,
      percentRow: `totalprogressmade.${nm(ln.qual)}/story000`,
      counterRow: base === null ? null : `${nm(base)}.${qual ? nm(qual) : '-'}/${owner}`,
      counterMatchesPercent: consistent, grade: ln.grade, module: ln.module,
      done: Boolean(pct !== null && pct >= 100.0) });
  }
  const stored = st.value(...OVERALL);
  const computed = overall(st);
  const out = {
    feature: FEATURE, lines,
    overall: { label: '100% COMPLETION', stored, computed, consistent: stored !== null && Math.abs(stored - computed) <= 2e-6 },
    complete: lines.filter((x) => x.done).length, of: lines.length,
    possible: lines.filter((x) => x.grade === 'a' && !x.done).map((x) => x.key),
    risk: 'low',
    notes: ['The overall figure is a weighted sum of the cached line percentages (story 50%, optional tasks 6%, gangs 3%, '
      + 'robberies, fencing and vaults 2% each, the rest 1% each); the game recomputes it when it saves.',
    'Grades: a = a module completes it, b = possible but risky, c = not possible from the save, done = existing module.',
    'Two percentages (66d7b9dd, 69ed6abb) belong to COCAINE FLAMINGOS and UNIQUE PLAYLISTS; which is which is unknown.',
    'itemsAgree: whether the item data behind a line (records, map flags, per-item rows, lists) supports its '
      + 'counter or percentage; false means the line was set without them, null that no reader can tell.'],
  };
  if (items) out.items = _items_agree(b, s, lines, parts);
  return out;
}

// choice: {overall: 'recompute'} (the default) -> [new Buffer, log]. The same Buffer when already in step.
export function apply(b, choice = null) {
  choice = choice || { overall: 'recompute' };
  if ((choice.overall ?? 'recompute') !== 'recompute') throw new fl.FeatureError('bad_request');
  const s = new fl.Save(b);
  const st = new fl.Stats(s.text(fl.STATS));
  if (refresh_overall(st) === null) throw new fl.FeatureError('layout_changed');
  const [txt, log] = st.apply();
  if (!log.length) return [b, []];
  s.set_text(fl.STATS, txt);
  return [s.build(), log];
}
