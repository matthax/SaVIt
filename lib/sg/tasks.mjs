// Port of NotHGM/save-garage engine/tasks.py (GPL-3.0, with the additional terms in NOTICE): optional tasks.
// Reads ScriptGameCompletion (5299e475: one record per completed story mission or optional task, CompletionType 1 story,
// 2 optional, 3 both), the Discovery FlagState and the ambient objectives, and the counter sidetaskscompleted/story000
// with its cached percentage totalprogressmade.optionaltasks (0.99 a task, so 102 give the full 6 points). read() is the
// optional-tasks report; apply({counter_only: true}) only raises the counter to THRESHOLD (no record is written).
import { createRequire } from 'node:module';
import * as fl from './featurelib.mjs';
import * as checklist from './checklist.mjs';
import { loads } from './py.mjs';

const require = createRequire(import.meta.url);

export const FEATURE = 'tasks';
export const SEC_COMPLETION = 0x5299e475;     // ScriptGameCompletion (script block)
export const SEC_DISCOVERY = 0x940e954d;      // Discovery (code block)
export const SEC_AMBIENT = 0x86572177;        // ScriptAmbientObjective (script block)
export const SCRIPT = '$0x24d043f2';          // ScriptSaveBlock wrapper
export const SCRIPT_INNER = '$0x45a134ec';
export const K_RECORDS = '$0x7ed0c5af', K_ID = '$0xea0ddfb4', K_TYPE = fl.key('CompletionType');
export const K_FLAGSTATE = fl.key('FlagState'), K_NAME = fl.key('Name'), K_STATEFLAGS = fl.key('StateFlags');
export const K_AO = fl.key('AmbientObjectiveSaveData'), K_AO_ID = fl.key('Id'), K_AO_FLAGS = fl.key('Flags'), K_AO_STATE = fl.key('State');
export const COUNTER = ['sidetaskscompleted', 0];
export const PCT = ['totalprogressmade', 'optionaltasks'];
export const FOR_100 = 100;
export const PROFILE_OWNERS = new Set(['story000', 'charlucia', 'charjason', 'withpartner', 'withpartnerfreeroam'].map(fl.joaat));
export const B_MEDAL = fl.joaat('highestmedal');
export const PER_TASK = 0.99;                 // each completion is worth 0.99 points of the row

// The row's cached percentage for a counter value: min(100, f32(f32(f32(n / 100) * 0.99) * 100)).
export function percent_for(n) {
  return Math.min(100.0, fl.f32(fl.f32(fl.f32(Number(n) / 100.0) * fl.f32(PER_TASK)) * 100.0));
}

export const THRESHOLD = (() => { for (let n = FOR_100; n < 2 * FOR_100; n++) if (percent_for(n) >= 100.0) return n; return null; })();   // 102

// Side missions whose content id is known before they are played: id = joaat(mission id) -> [title, mission id, strand].
export const SIDE_MISSIONS = new Map([
  [0x11609837, ['Spin on This', 'com_dlr_cook', 'Tyrone']],
  [0xe8e69f02, ['Mansion Thrax', 'com_show_ferry', 'Randy']],
  [0x69804b7d, ['Delivery Day', 'com_show_trailer', 'Randy']],
  [0x42c1fe07, ['Dodo, Rise!', 'csc_eco_finale', 'Dodos Rising']],
  [0x143ade4f, ['Twin Flames', 'csc_eco_frack', 'Dodos Rising']],
  [0xc14e510a, ['Bring Out the Chimp', 'csc_eco_monk', 'Dodos Rising']],
  [0xdfdfe85f, ['Sisters of the Sea', 'csc_eco_whale', 'Dodos Rising']],
  [0x5f4ae7b9, ['Climbing the Cellerichain (part 1)', 'csc_mlm_dlvr1', 'Andy (Cellerica)']],
  [0x4d084334, ['Climbing the Cellerichain (part 2)', 'csc_mlm_dlvr2', 'Andy (Cellerica)']],
  [0x0018a952, ['Climbing the Cellerichain (part 3)', 'csc_mlm_dlvr3', 'Andy (Cellerica)']],
  [0x1ad63200, ['See You Again', 'csc_srs_meet', 'Yago']],
  [0x45a85dea, ['The AudaCity', 'csc_stu_party', 'Papa Audacity']],
  [0x612225c1, ['Catching a Whale', 'csc_stu_plane', 'Papa Audacity']],
  [0x512baeb5, ['Quit Your Job, Sell Your House', 'csc_stu_stadm', 'Papa Audacity']],
  [0x8acced29, ['Maritime Disputes', 'csc_trh_plane', 'Kenton (treasure hunting)']],
  [0x8286bde8, ['Treasure Hunter - Rivals', 'csc_trh_rival', 'Kenton (treasure hunting)']],
  [0x82c3e446, ['Aerial Application', 'css_farmcd', 'Kyle']],
  [0x8037df2a, ['Hazardous Materials', 'css_farmcw', 'Kyle']],
  [0xd1d619dd, ['Buddy...?', 'css_farmtr', 'Kyle']],
  [0xcb69e1a3, ['Advanced Skunk Apeonomics', 'css_mmghh', 'Kirk']],
  [0xcc35fe30, ['Skunk Apeology 101', 'css_mmgmp', 'Kirk']],
  [0xd4f31cf4, ['The Final Flush', 'css_skymr', 'Dr. Merle (No Flushers)']],
]);
// Every content id recorded as an optional task (CompletionType 2 or 3) in the 15 game-written saves of this console:
// id -> [title from the game text or null, mission id from the stats owner names or null].
export const KNOWN_OPTIONAL = new Map([
  [0x822e57a2, [null, null]],
  [0x83598d66, [null, null]],
  [0x845ad609, ['Mall Rats', 'csc_drt_mall']],
  [0x8729196d, [null, null]],
  [0x873335fd, [null, null]],
  [0x8913a1db, [null, null]],
  [0x897e7590, [null, null]],
  [0x8b8f432d, [null, null]],
  [0x8bc5133b, [null, null]],
  [0x8c9379f4, ['Collect your Venturas BLVD Elegy', null]],
  [0x8cfa0575, ['Explore Capri Together', null]],
  [0x8d14cfe4, ['The Last Mile: Stormy Weather', null]],
  [0x8d988d0c, [null, null]],
  [0x8da04fdf, [null, null]],
  [0x900bf652, [null, null]],
  [0x94e786df, ['Twist Wrist, Smash, Grab', 'csc_drt_cnvy']],
  [0x9d73bcef, ['Save for the Future', null]],
  [0x9f66e473, [null, null]],
  [0xa3bc7019, ['Veteran Hunted', 'collehunttut']],
  [0xabd9a24f, [null, null]],
  [0xad8c8a22, [null, null]],
  [0xb16a68e5, ['Puff Puff Pass', 'csc_mlm_wrhs']],
  [0xb2ad7e36, ['Recover Stashed Cocaine', null]],
  [0xb9c704b2, [null, null]],
  [0xc1805a52, [null, null]],
  [0xc313872d, [null, null]],
  [0xc655f1b7, [null, null]],
  [0xc6a4785b, [null, null]],
  [0xc7a4a8c4, [null, null]],
  [0xcc55096c, [null, null]],
  [0xcd211559, [null, null]],
  [0xcef46b49, ['Read the Label', null]],
  [0xd06a1205, ['PEACH!', 'csc_mlm_initi']],
  [0xd6b633ab, [null, null]],
  [0xda9123e7, [null, null]],
  [0xdd3cb651, ['Go Home and Sleep', null]],
  [0xdfa27b73, [null, null]],
  [0xe3d0f7e5, ['¡Dale Mamba!', null]],
  [0xe77dd015, ['If the Clothes Fit', null]],
  [0xe9ced5a4, ['Save for the Future', null]],
  [0xee5fe964, ['The Last Mile: Hostile Takeover', null]],
  [0xf10c61e4, [null, null]],
  [0xf51ef13e, ['Flowers For a Lady', null]],
  [0xf618ee38, ['Save for the Future', null]],
  [0xf7806a93, [null, null]],
  [0xfe519aab, [null, null]],
  [0xff9d7107, ['It\'s a Date!', null]],
  [0x028f9e1c, ['Brother to Brother', 'csc_srs_bybst']],
  [0x03cdad54, ['Thrillbillies', 'mtl_mud']],
  [0x05e84bf3, [null, null]],
  [0x07d1d866, [null, null]],
  [0x0aabbf63, ['Bad Driver!', null]],
  [0x0d1f3bb2, [null, null]],
  [0x0ff67528, [null, null]],
  [0x174e9b2c, [null, null]],
  [0x1a132d06, [null, null]],
  [0x1a82f38d, [null, null]],
  [0x1bb53970, ['Save for the Future', null]],
  [0x1e92251a, [null, null]],
  [0x2007429b, ['Collect your \'55 Vapid Stanier', null]],
  [0x21069d86, [null, null]],
  [0x2590efe8, ['Collect your Dominator Buggy', null]],
  [0x30d513e9, ['Pick Up Groceries', null]],
  [0x33049e46, [null, null]],
  [0x381a4ecf, [null, null]],
  [0x3ab5a176, [null, null]],
  [0x3d8b5d44, ['Bumper to Bumper', 'csc_srs_ropes']],
  [0x408331e8, ['The Impaler', null]],
  [0x449725be, [null, null]],
  [0x47dc640a, ['Join a Street Race', null]],
  [0x480b310b, [null, null]],
  [0x4a4d3b03, [null, null]],
  [0x4ac3eb03, ['The Last Mile: Passing the Torch', 'com_smglr_rp']],
  [0x4d41c9ff, ['Collect Felipe\'s Gift', null]],
  [0x50c7efbc, [null, null]],
  [0x55224cae, ['Get the Chop', null]],
  [0x56fa677a, ['That\'s Where The Money Is...', null]],
  [0x57079dae, [null, null]],
  [0x57b4d816, [null, null]],
  [0x5dcd3cd3, ['Dre\'Quan\'s Gift', null]],
  [0x5e11feed, [null, null]],
  [0x5e14f15d, [null, null]],
  [0x5efd1f79, ['Hometown Heroes', 'csc_drt_final']],
  [0x63fbdba0, [null, null]],
  [0x64957eea, ['Keepsake', null]],
  [0x65531245, [null, null]],
  [0x666760c3, [null, null]],
  [0x6c1c74f9, [null, null]],
  [0x6f54bf34, [null, null]],
  [0x72acea45, [null, null]],
  [0x74ed2fe5, ['The Last Mile: Over and Out', null]],
  [0x779dd79b, [null, null]],
  [0x78bbbfa1, [null, null]],
  [0x795a52f3, [null, null]],
  [0x79e44764, ['Find the Lost Drugs', null]],
]);
// Where an optional id was seen when it is not in the 67.5% save.
export const SEEN_IN = new Map([
  [0xd6b633ab, 'playthrough B (B7as_b, B7b): type-2 record, ambient objective State 3, counted in the counter'],
]);
// Titles (game text) of story records whose id is not a stats owner (gamelabels.OWNER_LABELS lacks them).
export const STORY_TITLES = new Map([
  [0xcc9c15c2, 'Behind on Payments'],
  [0x489055b6, 'Blood Sweat and Gear'],
  [0x23bf8778, 'Checking Out'],
  [0xe5a812fe, 'Coming Home'],
  [0xd30cf4ae, 'Crosstown Traffic'],
  [0x0094c57a, 'Donnie\'s Drop'],
  [0xeab842ac, 'Donnie\'s Drop'],
  [0x3aa96629, 'Down to Earth'],
  [0x3ad0562c, 'Dubious Provenance'],
  [0xc90e04b5, 'Dubious Provenance'],
  [0xaf46f8c6, 'Fully Catered'],
  [0x5cb7db5c, 'Gear Up'],
  [0xd244cb70, 'Just a Scratch'],
  [0xe48c934a, 'Just a Scratch'],
  [0x98c85f2a, 'Prologue'],
  [0x9530ab91, 'The End of the Road'],
  [0x96f9a142, 'The End of the Road'],
  [0x9fd04b65, 'The End of the Road'],
  [0xbbbbebf6, 'Tourist Trap'],
  [0x360a9f27, 'VCIA Takedown'],
]);
export const TYPES = new Map([
  [1, 'story'],
  [2, 'optional'],
  [3, 'story and optional'],
]);
// The three Climbing the Cellerichain ids are weak: part 1 got its medal but no record was written under its id.
export const WEAK_IDS = new Set([0x5f4ae7b9, 0x4d084334, 0x0018a952]);
// Missions with stats rows that are main missions in the walkthroughs (no record under these ids in a 100%-story save).
export const STORY_MISSION_OWNERS = new Set(['cti_mech_stfc', 'cti_show_hath', 'cti_pil_rd_sh', 'com_kbos_plndate', 'air_cater',
  'air_final', 'air_trstp'].map(fl.joaat));

const _s32 = (x) => (x & 0x80000000 ? x - 2 ** 32 : x);

// parsed payload of a script-block section (wrapper and inner wrapper removed)
export const script_payload = (secTxt, secHash) => loads(secTxt)[SCRIPT][fl.key(secHash)][SCRIPT_INNER];

const _hash = (v) => (v !== null && typeof v === 'object' ? parseInt(v.$data, 16) >>> 0 : Number(BigInt.asUintN(32, BigInt(v))));

// [[content id, CompletionType]] of ScriptGameCompletion, in file order
export function records(s) {
  return script_payload(s.text(SEC_COMPLETION), SEC_COMPLETION)[K_RECORDS].map((e) => [_hash(e[K_ID]), e[K_TYPE]]);
}

function _flagstates(s) {
  return new Map(fl.payload(s.text(SEC_DISCOVERY), SEC_DISCOVERY)[K_FLAGSTATE].map((e) => [_hash(e[K_NAME]), e[K_STATEFLAGS]]));
}

function _objectives(s) {
  return new Map(script_payload(s.text(SEC_AMBIENT), SEC_AMBIENT)[K_AO].map((e) => [_hash(e[K_AO_ID]), { state: e[K_AO_STATE], flags: e[K_AO_FLAGS] }]));
}

// entries of another module's int-keyed table, whatever its JS shape (Map, or an object keyed by decimal strings)
const entriesOf = (tbl) => (tbl instanceof Map ? [...tbl] : Object.entries(tbl || {}).map(([k, v]) => [Number(k), v]));

export function _titles() {
  const out = new Map();
  try {
    for (const [h, t] of entriesOf(require('./gamelabels.mjs').OWNER_LABELS)) out.set(h >>> 0, t);
  } catch (e) {
    if (e.code !== 'MODULE_NOT_FOUND' && e.code !== 'ERR_MODULE_NOT_FOUND') throw e;
  }
  for (const [h, t] of STORY_TITLES) out.set(h, t);
  for (const [h, [t]] of KNOWN_OPTIONAL) if (t) out.set(h, t);
  return out;
}

export function _owner_names() {
  try {
    return new Map(require('./statnames.mjs').OWNER_NAMES.map((n) => [fl.joaat(n), n]));
  } catch (e) {
    if (e.code !== 'MODULE_NOT_FOUND' && e.code !== 'ERR_MODULE_NOT_FOUND') throw e;
    return new Map();
  }
}

const typeName = (t) => (TYPES.has(t) ? TYPES.get(t) : String(t));

function _entry(hh, ctype = null) {
  const [title, mission] = KNOWN_OPTIONAL.get(hh) || [null, null];
  const out = { id: fl.hexid(hh), title, mission };
  if (ctype !== null) out.type = typeName(ctype);
  return out;
}

const rsplit1 = (n) => n.slice(0, n.lastIndexOf('_'));
const count_ = (n) => n.split('_').length - 1;
const pycmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Missions with stats rows (highestmedal, no qualifier) that were never passed: medal 0, no completion record with that
// id, and no completed record with the same title (multi-part missions record other ids).
export function _not_passed(st, recs, titles, names) {
  const doneTitles = new Set([...recs.keys()].map((h) => titles.get(h)).filter((x) => x !== undefined && x !== null));
  const byStrand = new Map();
  for (const [h, t] of recs) {
    const n = names.get(h);
    if (n && count_(n) >= 2) {
      const k = rsplit1(n);
      if (!byStrand.has(k)) byStrand.set(k, []);
      byStrand.get(k).push(typeName(t));
    }
  }
  const out = [];
  const rows = [...st.where].map(([k, gr]) => [k.split(',').map(Number), gr]);
  const sortKey = ([[, , o]]) => names.get(o) || 'zz' + fl.hexid(o);
  rows.sort((x, y) => pycmp(sortKey(x), sortKey(y)));
  for (const [[b, q, o], [g, r]] of rows) {
    if (b !== B_MEDAL || q !== 0 || PROFILE_OWNERS.has(o) || recs.has(o)) continue;
    const v = st.groups[g].value[r];
    if (v && v !== 0n) continue;
    const title = titles.get(o);
    if (title && doneTitles.has(title)) continue;
    const name = names.get(o);
    const strand = name && count_(name) >= 2 ? rsplit1(name) : null;
    const side = SIDE_MISSIONS.get(o);
    out.push({ id: fl.hexid(o), mission: name ?? null, title: title || (side ? side[0] : null),
      strandDone: strand ? [...(byStrand.get(strand) || [])].sort(pycmp) : [],
      contact: side ? side[2] : null,
      countsAs: side ? `optional task (${WEAK_IDS.has(o) ? 'weak' : 'likely'}: the guides count every side mission)`
        : STORY_MISSION_OWNERS.has(o) ? 'story mission'
          : name && name.startsWith('ao_') ? 'strand: each car or lab in it is its own optional task' : null });
  }
  return out;
}

const hexflags = (v) => '0x' + v.toString(16);

export function read(b) {
  const s = new fl.Save(b);
  const st = new fl.Stats(s.text(fl.STATS));
  const recsList = records(s);
  const recs = new Map(recsList);
  const counter = st.value(...COUNTER);
  const pct = st.value(...PCT);
  const optional = recsList.filter(([, t]) => t === 2 || t === 3);
  const flags = _flagstates(s);
  const objectives = _objectives(s);
  const titles = _titles(), names = _owner_names();

  const done = [];
  for (const [h, t] of [...optional].sort((x, y) => _s32(x[0]) - _s32(y[0]))) {
    const e = _entry(h, t);
    if (!e.title) e.title = titles.get(h) ?? null;
    if (!e.mission) e.mission = names.get(h) ?? null;
    e.ambientObjective = objectives.has(h);
    done.push(e);
  }
  const missing = Math.max(0, FOR_100 - (counter || 0));
  const knownMissing = [];
  for (const h of [...KNOWN_OPTIONAL.keys()].sort((x, y) => _s32(x) - _s32(y))) {
    if (recs.has(h) && (recs.get(h) === 2 || recs.get(h) === 3)) continue;
    const e = _entry(h);
    e.seenIn = SEEN_IN.get(h) ?? 'playthrough A of this console';
    e.ambientObjective = objectives.get(h) ?? null;
    e.mapFlags = flags.has(h) ? hexflags(flags.get(h)) : null;
    e.recordedAs = recs.has(h) ? (TYPES.get(recs.get(h)) ?? null) : null;
    knownMissing.push(e);
  }
  const expected = percent_for(counter || 0);
  const byType = Object.fromEntries([...TYPES].map(([k, name]) => [name, [...recs.values()].filter((t) => t === k).length]));
  const side = [];
  for (const [h, [title, mission, contact]] of SIDE_MISSIONS) {
    const t = recs.has(h) ? recs.get(h) : null;
    const medal = st.value(B_MEDAL, 0, h);
    const state = t !== null ? `done (${typeName(t)})` : medal ? `passed (medal ${medal}), no record under this id` : 'not done';
    side.push({ id: fl.hexid(h), title, mission, contact, grade: WEAK_IDS.has(h) ? 'weak' : 'likely', state, medal,
      mapFlags: flags.has(h) ? hexflags(flags.get(h)) : null });
  }
  return {
    feature: FEATURE,
    checklist: { label: 'OPTIONAL TASKS COMPLETED', value: counter, of: FOR_100, shown: Math.min(counter || 0, FOR_100),
      percent: pct, percentExpected: expected,
      percentConsistent: pct !== null && Math.abs(pct - expected) <= Math.max(2e-6, Math.abs(pct) * 2e-7),
      weight: checklist.WEIGHTS.optionaltasks },
    counter: { row: 'sidetaskscompleted/story000', value: counter, records: optional.length, consistent: counter === optional.length },
    records: byType,
    done,
    missing,
    threshold: { shownOf: FOR_100, fullPercent: THRESHOLD, perTask: PER_TASK,
      percentAt: Object.fromEntries([FOR_100, FOR_100 + 1, THRESHOLD].map((n) => [String(n), percent_for(n)])),
      formula: 'min(100, f32(f32(f32(n / 100) * 0.99) * 100))',
      note: `100 tasks show 100 / 100 but give 99%; ${THRESHOLD} give the full 6 points of the 100% figure.` },
    left: Math.max(0, THRESHOLD - (counter || 0)),
    leftToShow100: missing,
    pool: 'a few hundred optional tasks (guides: 200-300); any of them count, so the tasks still needed are not specific ones',
    knownMissing,
    unidentified: Math.max(0, missing - knownMissing.length),
    sideMissions: side,
    notPassed: _not_passed(st, recs, titles, names),
    editable: false,
    risk: 'not offered',
    why: ['Unplayed tasks have no record, and most of their ids are not in the save: tasks are recorded only once done.',
      'Recording a task that was not played leaves its own state behind (the ambient objective is still offered, '
        + 'mission flow and rewards are not given).',
      'The game resets sidetaskscompleted to the number of records when the next task completes, so a counter-only '
        + 'edit would not last.'],
    notes: ['The screen reads sidetaskscompleted; the percentage (0.99 per task, capped at 100) is rebuilt from it when '
      + 'the game saves.',
    `left: tasks still needed for the full 6 points (${THRESHOLD} in all); leftToShow100 (= missing): for the line to `
      + 'read 100 / 100. Any optional tasks count.',
    'knownMissing: tasks recorded as optional in another save of this console but not done here.',
    'sideMissions: side missions whose content id is known before they are played (likely).',
    'notPassed: missions with stats rows that were never passed; countsAs says what the guides make of them. '
      + 'strandDone gives the types of the missions already done in the same strand.'],
  };
}

// COUNTER-ONLY, EXPERIMENTAL: choice = {counter_only: true} raises sidetaskscompleted/story000 to THRESHOLD (102) and
// totalprogressmade.optionaltasks to 100, then recomputes the overall figure -> [new Buffer, log]. No record is written.
// Without counter_only: FeatureError('counter_only_required'). A counter already at THRESHOLD or above is left alone.
export function apply(b, choice = null) {
  choice = choice || {};
  if (choice.counter_only !== true) throw new fl.FeatureError('counter_only_required');
  const s = new fl.Save(b);
  const st = new fl.Stats(s.text(fl.STATS));
  const cur = st.value(...COUNTER);
  if (cur === null || st.value(...PCT) === null) throw new fl.FeatureError('layout_changed');
  if (cur < THRESHOLD) st.set(COUNTER[0], COUNTER[1], THRESHOLD, 'Optional tasks completed (counter only)');
  st.set(PCT[0], PCT[1], percent_for(Math.max(Number(cur), THRESHOLD)), 'Optional tasks, part of 100% completion');
  if (checklist.refresh_overall(st) === null) throw new fl.FeatureError('layout_changed');
  const [txt, log] = st.apply();
  if (!log.length) return [b, []];
  s.set_text(fl.STATS, txt);
  return [s.build(), log.concat([{ what: 'counter_only', note: 'no task record written; the game resets the counter to the number '
    + 'of records when the next task completes' }])];
}
