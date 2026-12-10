// Port of NotHGM/save-garage engine/activities2.py (GPL-3.0, with the additional terms in NOTICE): the activity lines of
// the 100% checklist: races, race challenges, shooting ranges, video games, pool, mini golf, drone time trials and Bret's
// target decks (hoops are in hoops.mjs, vehicles in vehicles_compendium.mjs). Reads and writes stats rows (section
// 0635cbd9, owner story000 unless named), the game's own per-race / per-route / per-course records in ContentPools
// (ba7a26ca: contentPoolStates, pairs of ContentId and unlock appended at the end of a pool's list), the best-finish and
// medal ints in ScriptContentPersistent (c5c89169) and, at 'full', the activity entries of the unlock lists (state | 2,
// read with weaponunlocks._lists). Every apply() ends with checklist.refresh_overall() and the challenge tracker mirrors.
// ContentIds are BigInt (u64). weaponunlocks (another part of the port) is loaded on first use: without it read() reports
// the unlock lists' problem as 'unlock_layout' and a line's 'full' write leaves the lists alone, as Python does when the
// lists aren't as expected; the extra 'unlocks' is then refused (unlock_layout).
import { createRequire } from 'node:module';
import * as challenges from './challenges.mjs';
import * as checklist from './checklist.mjs';
import * as fl from './featurelib.mjs';
import * as money from './money.mjs';
import { loads, ValueError } from './py.mjs';

const require = createRequire(import.meta.url);

export const FEATURE = 'activities2';
export const ST = 'story000';
export const TP = 'totalprogressmade';
export const MEDALS = ['none', 'passed', 'bronze', 'silver', 'gold'];    // highestmedal 0..4 (THE MEDAL SCALE)
export const BRONZE = 2, SILVER = 3, GOLD = 4;

export const H = (x) => fl.h(x);

// ---------------------------------------------------------------------------------------------- tables
export const ARCADE = [['arcadegamesurvivor', 'Street Trash III Dezombifier (survivor)'], ['arcadegametenebrae', 'Tenebrae Lux'],
  ['arcadegamebangforyourbuck', 'Bang for Your Buck'], ['arcadegametimejackersrewind', 'Time Jackers Rewind']];
export const ARCADE_ANY = 'arcadegameany';
export const B_GAMES_PLAYED = 0x40af8eca;

export const RACES = [0x063f3aef, 0x138ed13e, 0x1545ad16, 0x1759b54c, 0x1cd960c4, 0x2c40df1a, 0x2df90ee6, 0x35dfe3cc, 0x3998e6ec,
  0x39ef7a77, 0x3a97b294, 0x3bc1fa0e, 0x3cb1207f, 0x40500734, 0x45ed32eb, 0x4849131c, 0x520f3da1, 0x62fc6d09,
  0x7a88f79b, 0x8a528867, 0x933828f9, 0x959544ac, 0x968b33a9, 0xa9710164, 0xaad55c3d, 0xb9dffa52, 0xba1e9b50,
  0xbc6ebba5, 0xbf54853b, 0xc84cb7ac, 0xc85c8052, 0xcd8a21a6, 0xd88ca927, 0xdc4de70d, 0xe2b74c00, 0xe9bf7da0,
  0xecd5c9f9, 0xf2f6f630, 0xf600aec8, 0xfc237a04, 0xff7f818a];
export const KNOWN_RACE_GROUP = new Map([[0xc85c8052, 'vcgroup'],      // A0 -> A1 (won once, 5 of vcgroup's 6 plays)
  [0xba1e9b50, 'vcgroup'],                                                // VC_RACES
  [0xff7f818a, 'thrillbillymudclubgroup']]);                              // the one race VIC and a player's save played with the Mud Club group
export const RACE_GROUPS = [['vcgroup', "Hit 'n' Run VC", 9, 'stats screen'], ['thrillbillymudclubgroup', 'Thrillbilly Mud Club', 8, 'guides'],
  ['gellhornracewaygroup', 'Gellhorn Raceway', 11, 'guides'], ['hamletboonespeedwaygroup', 'Boone Speedway', 2, 'guides'],
  ['ambrosiagroup', 'Ambrosia Raceway', 2, 'guides'], ['lcgroup', 'Animal Crackers (by elimination)', 8, 'guides']];
export const VC_RACES = [0x3cb1207f, 0xba1e9b50, 0xc85c8052, 0x62fc6d09, 0xc84cb7ac, 0x45ed32eb, 0xd88ca927, 0x1cd960c4, 0x35dfe3cc];
export const POOLS = 0xba7a26ca, SCRIPT_PERSISTENT = 0xc5c89169;
// ContentPools keys: contentPoolStates, contentUnlocks, ContentId and the unlock of a pair (THE GAME'S RACE RECORDS)
export const K_POOL_STATES = 0x86ed7191, K_CONTENT_UNLOCKS = 0xee18971a, K_CONTENT_ID = 0x7ba4461c, K_UNLOCK = 0x98bab591;
export const FINISHED = 0x5bf7f75e, FIRST = 0x6d65fff1, SECOND = 0x7437b693, THIRD = 0xafe8c284;   // joaat finished / first / second / third
export const PLACES = [FINISHED, FIRST, SECOND, THIRD];   // a won race holds all four; appended in this order (the PS5-tested VC write)
export const VC_POOL_ID = 0x84f50707, OFFROAD_POOL_ID = 0x9ec1083f, DRONE_POOL_ID = 0x49400941;
export const POOL_NAME = new Map([[VC_POOL_ID, 'streetracingvicecity'], [OFFROAD_POOL_ID, 'offroadracing'], [0x5817eb3f, 'ambrosiaracing'],
  [0x1db1d389, 'hamletracing'], [DRONE_POOL_ID, 'droneracing']]);
export const VC_CONTENT = [6334385001094751131n, 521774534752102351n, 3380810845478347079n, 373054022393986083n, 3450806930772571095n,
  2413104552787650522n, 5902656830207047447n];
export const VC_SEEN = [566092368577751366n, 5011198388505251623n, 6317117338289436623n];   // in the VC pool of all three playthroughs
export const VC_BEST = [0x7a5097fc, 0x46c130e2, 0xa798728b, 0x6ad2f905, 0x6fcc02f7, 0xb4c441aa, 0x13977f4f];
// 1.51.0, from a player's game-written save with 23 races won and all 42 drone routes flown (THE GAME'S RACE RECORDS)
export const MUD_CONTENT = [2039622518256011525n, 15059952780815541214n, 17599838790851741887n];
export const LC_POOL_ID = 0xbaa70621, GELLHORN_POOL_ID = 0xbfaffcf7;
POOL_NAME.set(LC_POOL_ID, '0xbaa70621').set(GELLHORN_POOL_ID, '0xbfaffcf7');          // names not cracked
export const LC_CONTENT = [1094681648421568734n, 4803756959253002185n, 6334154882373750684n, 8723286411736757189n, 12844785222174220682n,
  14923257305148517583n, 16619870802636057607n, 17826950485965497026n];
export const GELLHORN_CONTENT = [7660754032274180637n, 9957873496586276405n, 17261886506930777255n, 18147016645745410066n];
export const DRONE_CONTENT = [1163508459210147995n, 1716754331425774035n, 2422034266142862033n, 2502203678297271664n, 2987341891635613877n,
  3245623245424073210n, 3277325402823977906n, 3595074788698139672n, 4009222630886985300n, 4580398722567370551n,
  4737840142326228820n, 5617325072772617240n, 6122829808795586478n, 6658194552187445583n, 7316080123798719659n,
  7649157942506458373n, 7706702708421295624n, 7736622654800261119n, 7845405586914559530n, 8895265507416000122n,
  9931926537469542900n, 10083380418110073978n, 10263767394970594092n, 10345034225041862317n, 10431818572169476472n,
  11886166755551617415n, 12594597915876782517n, 13012666592099674708n, 13946561086815070901n, 14537737927332708980n,
  14538752662784227524n, 14565366614580968110n, 15479714731465648072n, 15819034633334701199n, 16096841646190469877n,
  16356955947128518407n, 16414351112416071311n, 16924352811930129004n, 17046565026509348994n, 17568704474716786733n,
  17804061271434865126n, 17844829280311175416n];
export const PASSED_BRONZE = 0x9d6d8fb4;                 // joaat passed_bronze: a drone route flown under its par time
export const DRONE_PLACES = [FINISHED, PASSED_BRONZE];   // what each of the 42 routes holds in that save
// the race pools whose ContentIds are known: [pool, name, label, ContentIds]; the line's 'full' write wins all of them
export const RACE_CONTENT = [[VC_POOL_ID, POOL_NAME.get(VC_POOL_ID), "Hit 'n' Run VC", [...VC_CONTENT, ...VC_SEEN]],
  [OFFROAD_POOL_ID, POOL_NAME.get(OFFROAD_POOL_ID), 'Thrillbilly Mud Club', MUD_CONTENT],
  [LC_POOL_ID, POOL_NAME.get(LC_POOL_ID), 'Animal Crackers', LC_CONTENT],
  [GELLHORN_POOL_ID, POOL_NAME.get(GELLHORN_POOL_ID), 'Gellhorn Raceway', GELLHORN_CONTENT]];
export const RACE_POOL = new Map(RACE_CONTENT.map((x) => [x[0], x]));
// the drone routes' pool (the drones line's 'full' write): finished and passed_bronze for each route
export const DRONE_RECORDS = [DRONE_POOL_ID, POOL_NAME.get(DRONE_POOL_ID), 'Top Fun Drones', DRONE_CONTENT];
export const POOL_PLACES = new Map([[DRONE_POOL_ID, DRONE_PLACES]]);
// the shooting ranges' pools (SHOOTING RANGE RECORDS): one pool per range, one ContentId per course, each course at gold
// holding finished and the three cumulative medals. Pool names not cracked
export const PASSED_SILVER = 0xc9640383, PASSED_GOLD = 0x8e75a817;    // joaat passed_silver / passed_gold
export const RANGE_PLACES = [FINISHED, PASSED_BRONZE, PASSED_SILVER, PASSED_GOLD];
export const RANGE_CONTENT = new Map([
  [0x04568609, [1266998497607000677n, 6342875203752408810n, 7112492926169769459n, 17755525892020059654n]],
  [0x221f58b9, [2908334972579631325n, 4286371680943094641n, 16522880508720091561n]],
  [0x29599ac6, [6850977082086619714n, 9192273206800276847n, 13058373672855897417n, 18234754049824416322n]],
  [0x497a0275, [383217073626607894n, 4093830732807198962n, 9592705838641115843n, 12518284252023920304n]],
  [0x63acff42, [10557320226159751714n, 16150325733209210039n, 16602979514217345571n, 16888870782849082784n]],
  [0x757835cd, [1269590257762147020n, 2399550262736985747n, 10345690698236803592n]],
  [0x7dd2739b, [3955991114221052024n, 10223261383821064265n, 14598885440337317649n]],
  [0xb3583c6e, [3909298865207905063n, 9245209368774687383n, 10900087899059952685n, 12599801405407404151n]],
  [0xb4f50292, [1541248851683874159n, 4988272920934956961n, 5947786715749315982n]],
  [0xd18158f7, [8229224806223751813n, 10443663353677035379n, 12798492895183194883n]],
  [0xe4621753, [12372877472561642149n, 12717927685298038575n, 15480239481353023918n]],
  [0xeafc3832, [2885215567372060597n, 3255546525470252280n, 8243069277582074320n, 11545445617655797326n]],
]);
for (const p of RANGE_CONTENT.keys()) { POOL_NAME.set(p, '0x' + fl.hexid(p)); POOL_PLACES.set(p, RANGE_PLACES); }
export const RANGE_RECORDS = [...RANGE_CONTENT].sort((a, b) => a[0] - b[0]).map(([p, c]) => [p, POOL_NAME.get(p), 'Shooting range', c]);

// The unlocks a done content of the pool holds: PLACES for a race (a win), DRONE_PLACES for a drone route,
// RANGE_PLACES for a shooting-range course at gold.
export const _places = (pool) => POOL_PLACES.get(pool) ?? PLACES;

export const RACE_CHALLENGES = [[0x5f1c728d, null], [0x751cc590, null], [0x83bc934e, null], [0x9caae678, null],
  ['gellhornracewayambienttimetrial', 'Gellhorn Raceway time trial'],
  ['gellhornracewaydragstrip', 'Gellhorn Raceway drag strip'], ['mountkalagadownhillmtb', 'Mount Kalaga downhill MTB'],
  ['hamletbackyardbmx', 'Hamlet backyard BMX'], [0x5d16f293, null],
  ['mudclubairtime', 'Mud Club air time'], ['mudclubhillclimb', 'Mud Club hill climb'],
  ['mudclubswamprun', 'Mud Club swamp run'], ['mudclubdragstrip', 'Mud Club drag strip']];

// A race challenge's medal as the map shows it: the medal int in ScriptContentPersistent 0924889d, one below highestmedal
// (gold 4 -> 3). {challenge (a hash or its name): the medal int's key}; only raised where the game has made it.
export const RACE_MEDAL_INT = new Map([[0x5f1c728d, 0xe833ba3a], [0x9caae678, 0xe12a0d32], ['gellhornracewayambienttimetrial', 0x7cb93563],
  ['gellhornracewaydragstrip', 0xc346c9d9], ['mudclubairtime', 0xc36ba446], ['mudclubhillclimb', 0xb0084465],
  ['mudclubswamprun', 0x1374efb3], ['mudclubdragstrip', 0x6b2c8da5]]);
export const MEDAL_INT_GOLD = 3;

export const RANGE_TIERS = ['beginner', 'intermediate', 'advanced', 'master'];
export const RANGES = [['griffin', '3point', ['beginner', 'intermediate', 'advanced']], ['griffin', 'hook', ['beginner', 'intermediate', 'advanced']],
  ['griffin', 'loop', ['beginner', 'intermediate', 'advanced']], ['griffin', 'compound', ['intermediate', 'advanced', 'master']],
  ['griffin', 'maze', ['intermediate', 'advanced', 'master']], ['griffin', 'villa', ['intermediate', 'advanced', 'master']],
  ['rodgers', 'alien', RANGE_TIERS], ['rodgers', 'copsandrobbers', RANGE_TIERS], ['rodgers', 'hunting', RANGE_TIERS],
  ['rodgers', 'market', RANGE_TIERS], ['rodgers', 'saloon', RANGE_TIERS], ['rodgers', 'undead', RANGE_TIERS]];
export const VENUES = [['griffin', 'Griffin Shooting Range'], ['rodgers', 'Rodgers Ranch & Shooting Range']];
// each range's name in the game text; the undead range's is the text's Zombie Range
export const RANGE_LABELS = { '3point': '3-Point Range', hook: 'Hook Range', loop: 'Loop Range', compound: 'Compound Range', maze: 'Maze Range',
  villa: 'Villa Range', alien: 'Alien Range', copsandrobbers: 'Cops & Robbers Range', hunting: 'Hunting Range',
  market: 'Market Range', saloon: 'Saloon Range', undead: 'Zombie Range' };
export const MEDAL_BASES = [['shootingrangebronzemedals', BRONZE], ['shootingrangesilvermedals', SILVER], ['shootingrangegoldmedals', GOLD]];
export const TOTAL_MEDALS = 'shootingrangetotalmedals';

export const POOL_VENUES = ['pooldelights', 'poolkowaachobee', 'poolrustyanchor', 'poolskeetersbar', 'poolthethirstywolf', 'poolzoticos', 0x02ee1e5a];
export const B_POOL_FLAG = 0x68ea5b9f;

export const MINIGOLF = [['frontieradventuregolf', 'Frontier Adventure Golf'], ['kinggatoradventuregolf', 'King Gator Adventure Golf']];
export const HOLES18 = 'holes18';

export const DRONE_VENUES = ['ambrosia', 'balsero', 'buckskinswamp', 'capri', 'daltonisland', 'downtown', 'draperisland', 'hamlet',
  'millport', 'moreausawmill', 'portgellhorn', 'vicebeach', 'waningsands', 'watsonbay'];
export const DRONE_ROUTES = ['routea', 'routeb', 'routec'];
export const DRONE_DONE = 3;     // completionstate of a route flown under par (all 42 in a game-written save, 1.51.0)
export const DRONE_FLOWN = 1;    // the bit of a route flown (VIC's Watson Bay route A, flown 4 times, holds 1 alone)

export const B_DECKS = 0xa49f352b;
export const BRET = 'cs_bret_vogel';

// THE UNLOCK LISTS: [entry name, the line whose 'full' write raises it]
export const UNLOCKED = 2;                                   // the state bit of an unlocked or paid entry
export const ARCADE_UNLOCKS = ['bang_for_your_buck', 'survivor', 'tenebrae', 'time_jackers_rewind'];
export const RACE_SERIES = ['boone_speedway', 'gellhorn_raceyway', 'illegal_offroad_racing', 'illegal_street_racing',
  'thrillbilly'];                                            // 'raceyway' as the game spells it; not ambrosia / others
export const RACE_CHALLENGE_UNLOCKS = ['gir_drag_strip', 'gir_time_trial', 'kalaga_cycling_trial', 'tmc_air_time', 'tmc_drag_strip',
  'tmc_hillclimb_trial', 'tmc_mx_time_trials', 'tmc_oval_trials', 'tmc_swamp_run'];   // not hamlet_bmx_stunt_run / waning_sands_challenge
export const DRONE_FEES = ['ambrosia', 'balsero', 'buckskin_swamp', 'capri', 'dalton_island', 'downtown', 'draper_island', 'hamlet',
  'millport', 'moreau', 'port_gellhorn', 'vice_beach', 'waning_sands', 'watson_bay'];
export const UNLOCKS = [...ARCADE_UNLOCKS.map((x) => [`unlock_arcade_${x}_unlocked`, 'videogames']),
  ...RACE_SERIES.map((x) => [`unlock_racing_${x}`, 'races']),
  ...RACE_CHALLENGE_UNLOCKS.map((x) => [`unlock_race_challenge_${x}`, 'racechallenges']),
  ...DRONE_FEES.map((x) => [`unlock_story000_drone_racing_payment_${x}_paid`, 'drones'])];
export const UNLOCK_NAME = new Map(UNLOCKS.map(([n]) => [fl.h(n), n]));

// EXTRAS: key, label, line pulled in at 'full', confidence (only 'unlocks' is written)
export const EXTRAS = [['unlocks', 'Activity menus unlocked', null, 'verified']];
export const EXTRA = new Map(EXTRAS.map((x) => [x[0], x]));

// key, checklist label, counter [base, qual, owner], percent qualifier, total for 100%, confidence
export const LINES = [
  ['videogames', 'VIDEO GAMES PLAYED', [B_GAMES_PLAYED, 0, ARCADE_ANY], ARCADE_ANY, 4, 'verified'],
  ['races', 'UNIQUE RACES WON', ['uniqueraceswon', 0, ST], 'uniqueraceswon', 30, 'tested'],
  ['racechallenges', 'RACE CHALLENGE GOLD MEDALS', ['numgoldmedals', 'racechallenges', ST], 'racechallenges', 10, 'inferred'],
  ['shootingranges', 'SHOOTING RANGE GOLD MEDALS', ['shootingrangegoldmedals', 0, ST], 'shootingrangegoldmedals', 42, 'verified'],
  ['pool', 'POOL OPPONENTS DEFEATED', ['opponentsdefeated', 'pool', ST], 'pool', 5, 'inferred'],
  ['minigolf', 'MINI GOLF LOCATIONS PLAYED', ['golfcoursescompleted', 0, ST], 'golfcoursescompleted', 2, 'inferred'],
  ['drones', 'DRONE TIME TRIALS COMPLETED', ['droneracesroutescompleted', 0, ST], 'droneracesroutescompleted', 42, 'tested'],
  ['bret', "BRET'S TARGET DECKS", [B_DECKS, BRET, ST], B_DECKS, 15, 'counter_only'],
];
export const LINE = Object.fromEntries(LINES.map((x) => [x[0], x]));
export const LEVELS = ['full', 'counter'];
// 'inferred' and 'experimental' (none now) lines need unverified_ok for 'full'
export const FULL_NEEDS_OK = ['inferred', 'experimental'];

export const _name = (x) => (typeof x === 'string' ? x : fl.hexid(x));
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s);       // Python's str.capitalize
const plus = (a, n) => (typeof a === 'bigint' ? a + BigInt(n) : a + n);
// the moved-row key: the stat row's (base, qual, owner) hashes as featurelib.Stats keys them, 'base,qual,owner' with
// u32 decimal numbers and 0 for no qualifier
export const _row_key = (base, qual, owner) => `${H(base)},${qual ? H(qual) : 0},${H(owner)}`;

// ---------------------------------------------------------------------------------------------- edit helpers
// Queues stat changes on a featurelib.Stats and remembers (row key -> [old, new, type]) for the tracker mirrors.
export class Edit {
  constructor(st) {
    this.st = st;
    this.moved = new Map();
  }
  get(base, qual = 0, owner = ST) {
    const v = this.st.value(base, qual, owner);
    if (v === null) throw new fl.FeatureError('layout_changed');
    return v;
  }
  put(base, qual, owner, nw, label) {
    const old = this.get(base, qual, owner);
    if (old === nw) return false;
    this.st.set(base, qual, nw, label, owner);
    const key = _row_key(base, qual, owner);
    const first = this.moved.has(key) ? this.moved.get(key)[0] : old;
    this.moved.set(key, [first, this.st.value(base, qual, owner), this.st.row(base, qual, owner).type]);
    return true;
  }
  add(base, qual, owner, n, label) {
    if (n) this.put(base, qual, owner, plus(this.get(base, qual, owner), n), label);
  }
}

export function _percent(ed, key, count) {
  const [, label, , q, total] = LINE[key];
  ed.put(TP, q, ST, fl.pct32(Number(count), total), cap(label) + ', part of 100% completion');
}

// Raise the line counter by n_new and set its percentage; returns the new counter.
export function _counter(ed, key, n_new, label = null) {
  const [, lab, [b, q, o]] = LINE[key];
  ed.add(b, q, o, n_new, label || cap(lab));
  const nw = ed.get(b, q, o);
  _percent(ed, key, nw);
  return nw;
}

// ---------------------------------------------------------------------------------------------- per-line readers
export function _read_videogames(st) {
  const games = ARCADE.map(([g, lab]) => ({ id: g, label: lab, started: Boolean(st.value('started', 0, g)), completed: Boolean(st.value('completed', 0, g)) }));
  const n = games.filter((g) => g.started).length;
  return { items: games, done: n, itemsTotal: games.length, consistent: n === st.value(B_GAMES_PLAYED, 0, ARCADE_ANY) };
}

const nz = (x) => x || 0;
const sumOf = (xs, f) => xs.reduce((s, x) => s + Number(f(x)), 0);

export function _read_races(st) {
  const races = RACES.map((r) => ({ id: fl.hexid(r), group: KNOWN_RACE_GROUP.get(r) ?? null, won: st.value('raceswon', r), played: st.value('racesplayed', r) }));
  const groups = RACE_GROUPS.map(([g, lab, n, src]) => ({ id: g, label: lab, size: n, sizeSource: src,
    uniqueWon: st.value('uniqueraceswon', g), uniquePlayed: st.value('uniqueracesplayed', g),
    won: st.value('raceswon', g), played: st.value('racesplayed', g), completed: st.value('racescompleted', g),
    lost: st.value('raceslost', g), cash: st.value('cashwon', g) }));
  const won = races.filter((r) => r.won).length;
  const gap = { uniqueWon: won - sumOf(groups, (g) => nz(g.uniqueWon)),
    won: sumOf(races, (r) => nz(r.won)) - sumOf(groups, (g) => nz(g.won)),
    played: sumOf(races, (r) => nz(r.played)) - sumOf(groups, (g) => nz(g.played)) };
  return { items: races, groups, done: won, itemsTotal: races.length,
    consistent: won === st.value('uniqueraceswon'),
    groupGap: gap,          // race rows minus group sums: 0 in every game save, 1 after 'all' (41 rows, 40 in the guides' groups)
    groupsConsistent: !Object.values(gap).some(Boolean) };
}

export const _medal_name = (m) => (typeof m === 'number' && Number.isInteger(m) && m >= 0 && m < MEDALS.length ? MEDALS[m] : null);

// {medals: {name: count}, belowGold: n} over a list of highestmedal values (null = no row)
export function _medal_summary(medals) {
  const names = {};
  for (const m of medals) {
    const k = _medal_name(m || 0) || 'other';
    names[k] = (names[k] || 0) + 1;
  }
  return { medals: names, belowGold: medals.filter((m) => (m || 0) < GOLD).length };
}

export function _read_racechallenges(st) {
  const items = RACE_CHALLENGES.map(([c, lab]) => ({ id: _name(c), label: lab, medal: st.value('highestmedal', c),
    medalName: _medal_name(st.value('highestmedal', c) || 0), gold: (st.value('highestmedal', c) || 0) >= GOLD }));
  const n = items.filter((x) => x.gold).length;
  return { ..._medal_summary(items.map((x) => x.medal)), items, done: n, itemsTotal: items.length,
    consistent: n === st.value('numgoldmedals', 'racechallenges') };
}

// [[venue, range owner, tier]] of the 42 courses
export function _courses() {
  const out = [];
  for (const [venue, rng, tiers] of RANGES) for (const tier of tiers) out.push([venue, `${venue}${rng}range`, tier]);
  return out;
}

// Medals a course at highestmedal m counts in the total: bronze, silver and gold are cumulative (m - 1, at most 3).
export const _medals_won = (m) => Math.max(0, Math.min(m, GOLD) - 1);

// a medal counter's key in _medal_counts: JSON of [base, qual, owner] (qual 0 or a tier)
export const _k3 = (base, qual, owner) => JSON.stringify([base, qual, owner]);

// Map _k3(base, qual, owner) -> count: the recount of every medal counter from Map course_id(range, tier) ->
// highestmedal. bronze / silver / gold = courses at >= 2 / 3 / 4, total = sum of highestmedal - 1 (VIC: 92 of 92 rows).
export function _medal_counts(medals) {
  const out = new Map();
  const bump = (k, v) => out.set(k, (out.get(k) || 0) + v);
  for (const [venue, rng, tier] of _courses()) {
    const m = medals.get(course_id(rng, tier));
    for (const [base, need] of MEDAL_BASES) {
      const hit = m >= need ? 1 : 0;
      for (const k of [[base, 0, rng], [base, tier, venue], [base, 0, venue], [base, 0, ST]]) bump(_k3(...k), hit);
    }
    for (const k of [[TOTAL_MEDALS, 0, rng], [TOTAL_MEDALS, tier, venue], [TOTAL_MEDALS, 0, venue], [TOTAL_MEDALS, 0, ST]]) bump(_k3(...k), _medals_won(m));
  }
  return out;
}

// A shooting-range course as choice.courses names it: '<range>/<tier>', e.g. 'rodgersalienrange/master'.
export const course_id = (rng, tier) => `${rng}/${tier}`;

export function _read_shootingranges(st) {
  const courses = _courses().map(([v, r, t]) => ({ id: course_id(r, t), venue: v, range: r, rangeLabel: RANGE_LABELS[r.slice(v.length, -'range'.length)] ?? null, tier: t,
    medal: st.value('highestmedal', t, r),
    medalName: _medal_name(st.value('highestmedal', t, r) || 0), unlocked: st.value('unlocked', t, r),
    bestScore: st.value('bestscore', t, r) }));
  const medals = new Map(courses.map((c) => [course_id(c.range, c.tier), c.medal || 0]));
  const rec = _medal_counts(medals);
  const mism = [];
  for (const [k, v] of rec) {
    const [b, q, o] = JSON.parse(k);
    if (st.value(b, q, o) !== v) mism.push(`${b}.${q}/${o}`);
  }
  mism.sort();
  const gold = courses.filter((c) => (c.medal || 0) >= GOLD).length;
  return { ..._medal_summary(courses.map((c) => c.medal)), items: courses, done: gold, itemsTotal: courses.length,
    consistent: !mism.length, counterMismatches: mism.slice(0, 20),
    venues: VENUES.map(([v, lab]) => ({ id: v, label: lab, medals: st.value(TOTAL_MEDALS, 0, v), rangesUnlocked: st.value('shootingrangecoursesunlocked', 0, v) })) };
}

export function _read_pool(st) {
  const items = POOL_VENUES.map((v) => ({ id: _name(v), flag: st.value(B_POOL_FLAG, v), gamesWon: st.value('gameswon', v) }));
  const n = items.filter((x) => x.flag).length;
  return { items, done: n, itemsTotal: items.length, consistent: n === st.value('opponentsdefeated', 'pool'),
    gamesStarted: st.value('gamesstarted', 'pool'), gamesWon: st.value('gameswon', 'pool') };
}

export function _read_minigolf(st) {
  const items = MINIGOLF.map(([o, lab]) => ({ id: o, label: lab, completed: st.value('coursecompleted', 0, o), games18: st.value('gamescompleted', HOLES18, o),
    games9: st.value('gamescompleted', 'holes09', o) }));
  const n = items.filter((x) => x.completed).length;
  return { items, done: n, itemsTotal: items.length, consistent: n === st.value('golfcoursescompleted') };
}

export function _read_drones(st) {
  const venues = [];
  for (const v of DRONE_VENUES) {
    const routes = DRONE_ROUTES.map((r) => ({ route: r, state: st.value('completionstate', r, v), attempts: st.value('attempts', r, v) }));
    venues.push({ id: v, found: st.value('found', 0, v), routesCompleted: st.value('routescompleted', 0, v), routes,
      consistent: st.value('routescompleted', 0, v) === routes.filter((r) => r.state).length });
  }
  const done = venues.reduce((n, x) => n + x.routes.filter((r) => r.state).length, 0);
  const found = venues.filter((x) => x.found).length;
  return { items: venues, done, itemsTotal: venues.length * DRONE_ROUTES.length, found,
    consistent: done === st.value('droneracesroutescompleted') && found === st.value('droneracesfound')
      && venues.every((x) => x.consistent) };
}

export function _read_bret(st) {
  return { items: [], done: st.value(B_DECKS, BRET), itemsTotal: 15, storyWide: st.value(B_DECKS),
    consistent: st.value(B_DECKS, BRET) === st.value(B_DECKS),
    speciesSold: st.value('uniquehuntinganimalssold'), animalsSold: st.value('huntinganimalssold', BRET) };
}

export const READERS = { videogames: _read_videogames, races: _read_races, racechallenges: _read_racechallenges,
  shootingranges: _read_shootingranges, pool: _read_pool, minigolf: _read_minigolf, drones: _read_drones, bret: _read_bret };

// weaponunlocks, or null when that part of the port isn't there
function _weaponunlocks() {
  try { return require('./weaponunlocks.mjs'); } catch (e) {
    if (e && (e.code === 'MODULE_NOT_FOUND' || e.code === 'ERR_MODULE_NOT_FOUND')) return null;
    throw e;
  }
}
const toMap = (x) => new Map((x instanceof Map ? [...x] : Object.entries(x || {})).map(([k, v]) => [Number(k), v]));
// weaponunlocks._lists(s) -> [Map id -> [section index, position, state], Map section index -> [span | null, tokens]]
// whatever container its port uses (Map or object; a pair or {found, lists}); FeatureError('unlock_layout') without it
export function _wu_lists(s) {
  const wu = _weaponunlocks();
  if (!wu) throw new fl.FeatureError('unlock_layout');
  const r = wu._lists(s);
  const [found, lists] = Array.isArray(r) ? r : [r.found, r.lists];
  return [toMap(found), toMap(lists)];
}

// [Map unlock id -> state for the UNLOCKS the save's unlock lists hold, null], or [empty Map, refusal code] when the
// lists aren't as weaponunlocks._lists expects them
export function _unlock_states(s) {
  let found;
  try { [found] = _wu_lists(s); } catch (e) {
    if (e instanceof fl.FeatureError) return [new Map(), e.code];
    throw e;
  }
  const out = new Map();
  for (const u of UNLOCK_NAME.keys()) if (found.has(u)) out.set(u, found.get(u)[2]);
  return [out, null];
}

// The UNLOCKS of one line (all of them for line null): unlocked of listed, the names still locked and unlisted.
export function _read_unlocks(states, line = null) {
  const ids = UNLOCKS.filter(([, ln]) => line === null || ln === line).map(([n]) => fl.h(n));
  const listed = ids.filter((u) => states.has(u));
  const locked = listed.filter((u) => !(states.get(u) & UNLOCKED)).map((u) => UNLOCK_NAME.get(u));
  return { done: listed.length - locked.length, of: listed.length, locked,
    unlisted: ids.filter((u) => !states.has(u)).map((u) => UNLOCK_NAME.get(u)) };
}

export const _read_extras = (states, problem) => EXTRAS.map(([key, label, line, conf]) => ({ ..._read_unlocks(states), key, label, line, confidence: conf, problem }));

export function read(b) {
  const s = new fl.Save(b);
  const st = new fl.Stats(s.text(fl.STATS));
  const [states, problem] = _unlock_states(s);
  const lines = [];
  for (const [key, label, [cb, cq, co], q, total, conf] of LINES) {
    const cnt = st.value(cb, cq, co);
    const pct = st.value(TP, q);
    const r = READERS[key](st);
    if (key === 'races') r.records = _read_records(s);                       // the game's own results per race pool
    if (key === 'drones') r.records = _read_records(s, [DRONE_RECORDS]);     // the routes' own results
    if (key === 'shootingranges') r.records = _read_records(s, RANGE_RECORDS);   // the courses' own medals
    if (UNLOCKS.some(([, ln]) => ln === key)) r.unlocks = _read_unlocks(states, key);
    lines.push({ ...r, key, label, counter: cnt, of: total, shown: cnt === null ? null : (cnt < total ? cnt : total),
      percent: pct, percentConsistent: cnt === null || pct === null ? null : Math.abs(fl.pct32(Number(cnt), total) - pct) <= 2e-6,
      confidence: conf, levels: key === 'bret' ? ['counter'] : [...LEVELS],
      done_line: Boolean(pct !== null && pct >= 100.0) });
  }
  return {
    feature: FEATURE, lines, vc: _read_vc(s, st), overall: st.value(...checklist.OVERALL),
    possible: lines.filter((x) => !x.done_line).map((x) => x.key), risk: 'medium',
    notes: ['Video games: the started flags and the games-played counter (verified in every save).',
      'Shooting ranges: highestmedal 0 none, 1 passed, 2 bronze, 3 silver, 4 gold, and the medal and unlock '
      + "counters, as a genuinely completed save holds them; 'full' writes gold, the unlocks and the counters, "
      + 'not the scores. Courses at 3 (what 1.36 wrote as gold) read as silver and can be raised to gold.',
    'Race challenges, pool and mini golf were never played in these saves: the counters are what '
      + "the 100% screen reads; 'full' also writes the per-item rows with inferred values (gold = 4 as on "
      + 'the shooting ranges) and needs unverified_ok.',
    "Races and drones (tested on a PS5, 4 Dec 2026: both trophies came): 'full' writes each race won "
      + "and each drone route flown the way game-written saves hold them, with the game's own race results "
      + '(ContentPools) for the races whose ids are known; best times are not written.',
    "Bret's target decks: only the counters; the deck progress is not in any save.",
    "Unlocks: the activity entries of the unlock lists (2 = unlocked or paid, as the game writes "
      + "them); 'full' on a line raises that line's entries, the extra 'unlocks' all of them. Entries "
      + 'the story may set are left alone: the flow entries (unlock_flow_story000_*), the Ambrosia and '
      + "'others' race series and the Hamlet BMX and Waning Sands race challenges.",
    "Extras: 'unlocks' raises all 32 of those entries, whatever lines are picked."],
    extras: _read_extras(states, problem),
  };
}

// ---------------------------------------------------------------------------------------------- per-line writers
export function _apply_videogames(ed, level) {
  let nw = 0;
  for (const [g, lab] of ARCADE) {
    if (!ed.get('started', 0, g)) {
      nw += 1;
      if (level === 'full') ed.put('started', 0, g, true, 'Video game started: ' + lab);
    }
  }
  if (level === 'full' && nw) ed.put('started', 0, ARCADE_ANY, true, 'Video games: any started');
  if (level === 'counter') {
    const [, , [b, q, o], , total] = LINE.videogames;
    nw = Math.max(0, total - Number(ed.get(b, q, o)));
  }
  return [_counter(ed, 'videogames', nw), nw];
}

export function _apply_races(ed, level) {
  if (level === 'counter') {
    const nw = Math.max(0, LINE.races[4] - Number(ed.get('uniqueraceswon')));
    return [_counter(ed, 'races', nw), nw];
  }
  let newRows = 0;
  for (const r of RACES) {
    if (!ed.get('raceswon', r)) {
      newRows += 1;
      ed.put('raceswon', r, ST, 1, `Race ${fl.hexid(r)} won`);
      ed.add('racesplayed', r, ST, 1, `Race ${fl.hexid(r)} played`);
    }
  }
  for (const [g, lab, size] of RACE_GROUPS) {
    const k = size - Number(ed.get('uniqueraceswon', g));
    if (k <= 0) continue;
    ed.put('uniqueraceswon', g, ST, size, lab + ': unique races won');
    if (ed.get('uniqueracesplayed', g) < size) ed.put('uniqueracesplayed', g, ST, size, lab + ': unique races entered');
    for (const [base, what] of [['raceswon', 'races won'], ['racesplayed', 'races entered'], ['racescompleted', 'races completed'],
      ['firstplacereached', 'first places']]) ed.add(base, g, ST, k, `${lab}: ${what}`);
  }
  return [_recount(ed, 'races', RACES.filter((r) => ed.get('raceswon', r)).length), newRows];
}

// Raise the line counter to n, the items the save now holds done (the game's rule: the counter is a recount), never
// lowering it, and set its percentage; returns the counter.
export function _recount(ed, key, n) {
  const [, lab, [b, q, o]] = LINE[key];
  _raise_to(ed, b, q, o, n, cap(lab));
  const cnt = ed.get(b, q, o);
  _percent(ed, key, cnt);
  return cnt;
}

// Wins the nine VC races and updates the VC group and the story counter.
export function _apply_vc(ed) {
  let nw = 0;
  for (const r of VC_RACES) {
    if (!ed.get('raceswon', r)) {
      nw += 1;
      ed.put('raceswon', r, ST, 1, `Race ${fl.hexid(r)} won`);
      ed.add('racesplayed', r, ST, 1, `Race ${fl.hexid(r)} played`);
    }
  }
  const lab = "Hit 'n' Run VC";
  const total = VC_RACES.length;
  const groupNew = Math.max(0, total - Number(ed.get('uniqueraceswon', 'vcgroup')));
  _raise_to(ed, 'uniqueracesplayed', 'vcgroup', ST, total, lab + ': unique races entered');
  for (const [base, what] of [['uniqueraceswon', 'unique races won'], ['raceswon', 'races won'], ['racesplayed', 'races entered'],
    ['racescompleted', 'races completed'], ['firstplacereached', 'first places']]) ed.add(base, 'vcgroup', ST, groupNew, `${lab}: ${what}`);
  if (nw) _counter(ed, 'races', nw);      // adds the new wins, as the PS5 experiment of the VC pick had it (30 -> 37)
  return nw;
}

// t with the JSON items added at the end of the array that starts at arr
export function _append(t, arr, items) {
  const rows = fl.elements(t, arr);
  const end = rows.length ? rows[rows.length - 1][1] : arr + 1;
  return t.slice(0, end) + (rows.length ? ',' : '') + items.join(',') + t.slice(end);
}

const hexOf = (x) => {
  if (typeof x !== 'string' || !/^(0x)?[0-9a-fA-F]+$/.test(x)) throw new ValueError('invalid literal for int() with base 16');
  return parseInt(x, 16);
};

// Map pool hash -> start of its contentPoolStates object, of a ContentPools text; layout_changed when the list isn't there
export function _pool_states(t) {
  const [states] = fl.walk(t, fl.CODE, fl.key(POOLS), fl.key(K_POOL_STATES));
  const out = new Map();
  for (const [a] of fl.elements(t, states)) out.set(hexOf(JSON.parse(t.slice(...fl.member(t, a, '$key')))), a);
  return out;
}

// [the [ContentId (BigInt), unlock] pairs of the pool object at a, in file order, the start of its array]
export function _pool_pairs(t, a) {
  const [arr] = fl.member(t, a, fl.key(K_CONTENT_UNLOCKS));
  const pairs = [];
  for (const [x] of fl.elements(t, arr)) {
    const content = BigInt(t.slice(...fl.member(t, x, fl.key(K_CONTENT_ID))));
    const unlock = JSON.parse(t.slice(...fl.member(t, x, fl.key(K_UNLOCK))));
    if (!unlock || typeof unlock !== 'object' || !Object.hasOwn(unlock, '$data')) throw new fl.FeatureError('layout_changed');   // Python's KeyError
    pairs.push([content, hexOf(unlock.$data)]);
  }
  return [pairs, arr];
}

export const _pair_json = (c, u) => `{"$0x7ba4461c":${BigInt(c)},"$0x98bab591":{"$data":"0x${fl.hexid(u)}"}}`;
const pk = (c, u) => `${BigInt(c)}|${u >>> 0}`;

// ContentPools text with every _places unlock of the pools' known ContentIds that the save lacks appended at the end of
// that pool's list, as the game appends a result. pools: RACE_CONTENT rows. -> [text, Map pool -> [pairs added], [pools
// not in the save]]. A pool the game hasn't created (or without its list) is skipped, or layout_changed when it is in
// strict (a Set: the pools that must be there, the VC pick's).
export function _race_content(t, pools, strict) {
  let have = _pool_states(t);
  const added = new Map(), missing = [];
  for (const [pool, , , contents] of pools) {
    let pairs, arr;
    try {
      if (!have.has(pool)) throw new fl.FeatureError('layout_changed');
      [pairs, arr] = _pool_pairs(t, have.get(pool));
    } catch (e) {
      if (!(e instanceof fl.FeatureError)) throw e;
      if (strict.has(pool)) throw new fl.FeatureError('layout_changed');
      missing.push(pool);
      continue;
    }
    const held = new Set(pairs.map(([c, u]) => pk(c, u)));
    const nw = [];
    for (const c of contents) for (const u of _places(pool)) if (!held.has(pk(c, u))) nw.push([c, u]);
    if (nw.length) {
      t = _append(t, arr, nw.map(([c, u]) => _pair_json(c, u)));
      added.set(pool, nw);
      have = _pool_states(t);
    }
  }
  return [t, added, missing];
}

const PERSISTENT_PATH = [fl.key(0x24d043f2), fl.key(SCRIPT_PERSISTENT), fl.key(0x45a134ec), fl.key(0x0924889d)];
const intKey = (t, x) => {
  const v = JSON.parse(t.slice(...fl.member(t, x, fl.key(0x6098a50e))));
  if (!v || typeof v !== 'object' || !Object.hasOwn(v, '$data')) throw new TypeError('no $data');
  return hexOf(v.$data);
};
const u32tok = (tok) => Number(BigInt.asUintN(32, BigInt(tok)));

// ScriptContentPersistent text with the VC races' best-finish ints raised to first, and the missing ones added.
export function _vc_best(t) {
  const [arr] = fl.walk(t, ...PERSISTENT_PATH);
  const found = new Set(), lower = [];
  for (const [x] of fl.elements(t, arr)) {
    const key = intKey(t, x);
    if (VC_BEST.includes(key)) {
      found.add(key);
      const [vs, ve] = fl.member(t, x, fl.key(0xf4e53011));
      if ([FINISHED, SECOND, THIRD].includes(u32tok(t.slice(vs, ve)))) lower.push([vs, ve]);
    }
  }
  const nw = VC_BEST.filter((k) => !found.has(k)).map((k) => `{"$0x6098a50e":{"$data":"0x${fl.hexid(k)}"},"$0xf4e53011":${FIRST}}`);
  if (nw.length) t = _append(t, arr, nw);
  for (const [vs, ve] of lower.reverse()) t = t.slice(0, vs) + String(FIRST) + t.slice(ve);
  return t;
}

// ScriptContentPersistent text with every known race challenge medal int (RACE_MEDAL_INT) below gold raised to gold,
// the rest as it was; -> [text, how many]. Ints the game hasn't made are left out.
export function _medal_ints(t) {
  const [arr] = fl.walk(t, ...PERSISTENT_PATH);
  const keys = new Set(RACE_MEDAL_INT.values()), lower = [];
  for (const [x] of fl.elements(t, arr)) {
    const key = intKey(t, x);
    if (keys.has(key)) {
      const [vs, ve] = fl.member(t, x, fl.key(0xf4e53011));
      const v = Number(BigInt(t.slice(vs, ve)));
      if (v >= 0 && v < MEDAL_INT_GOLD) lower.push([vs, ve]);
    }
  }
  for (const [vs, ve] of [...lower].reverse()) t = t.slice(0, vs) + String(MEDAL_INT_GOLD) + t.slice(ve);
  return [t, lower.length];
}

// The parsed ContentPools section the edit must give: the old one with the added pairs at the end of each pool's list
// (worked out on the parsed JSON, apart from the text edit, for the check after writing).
export function _expect_pools(t, added) {
  const doc = loads(t);
  for (const state of doc[fl.CODE][fl.key(POOLS)][fl.key(K_POOL_STATES)]) {
    for (const [c, u] of added.get(hexOf(state.$key)) || []) {
      state[fl.key(K_CONTENT_UNLOCKS)].push({ [fl.key(K_CONTENT_ID)]: BigInt(c), [fl.key(K_UNLOCK)]: { $data: '0x' + fl.hexid(u) } });
    }
  }
  return doc;
}

const persistentRows = (d) => d['$0x24d043f2'][fl.key(SCRIPT_PERSISTENT)]['$0x45a134ec']['$0x0924889d'];

export function _expect_best(t) {
  const doc = loads(t);
  const rows = persistentRows(doc);
  const seen = new Set();
  for (const r of rows) {
    const k = hexOf(r['$0x6098a50e'].$data);
    if (VC_BEST.includes(k)) {
      seen.add(k);
      if ([FINISHED, SECOND, THIRD].includes(u32tok(r['$0xf4e53011']))) r['$0xf4e53011'] = FIRST;
    }
  }
  for (const k of VC_BEST) if (!seen.has(k)) rows.push({ '$0x6098a50e': { $data: '0x' + fl.hexid(k) }, '$0xf4e53011': FIRST });
  return doc;
}

// the errors Python catches as (money.SaveError, KeyError, TypeError, ValueError)
const soft = (e) => e instanceof money.SaveError || e instanceof TypeError || e instanceof RangeError || e instanceof SyntaxError || e instanceof ValueError;

// The race records to write (THE GAME'S RACE RECORDS): [Map section -> new text, Map section -> parsed section expected,
// {added: {pool name: pairs}, ints: n, skipped: [pool names]}]. pools: RACE_CONTENT rows; the VC pool also brings its
// best-finish ints. strict (a Set): the pools that must be there (the VC pick's), whose missing pool or ints list is
// layout_changed; anything else the save doesn't have is skipped.
export function _race_records(s, pools, strict) {
  const changed = new Map(), expect = new Map();
  let t, nw, added, missing;
  try {
    t = s.text(POOLS);
    [nw, added, missing] = _race_content(t, pools, strict);
  } catch (e) {
    if (!soft(e)) throw e;
    if (strict.size) throw new fl.FeatureError('layout_changed');
    return [new Map(), new Map(), { added: {}, ints: 0, skipped: pools.map((p) => POOL_NAME.get(p[0])) }];   // ContentPools unread
  }
  if (nw !== t) { changed.set(POOLS, nw); expect.set(POOLS, _expect_pools(t, added)); }
  let ints = 0;
  if (pools.some((p) => p[0] === VC_POOL_ID) && !missing.includes(VC_POOL_ID)) {
    try {
      t = s.text(SCRIPT_PERSISTENT);
      nw = _vc_best(t);
    } catch (e) {
      if (!soft(e)) throw e;
      if (strict.has(VC_POOL_ID)) throw new fl.FeatureError('layout_changed');
      t = nw = null;                              // no ints list in this save: the pairs are still written
    }
    if (nw !== t) {
      changed.set(SCRIPT_PERSISTENT, nw);
      expect.set(SCRIPT_PERSISTENT, _expect_best(t));
      const old = persistentRows(loads(t));
      ints = persistentRows(expect.get(SCRIPT_PERSISTENT)).filter((r, i) => i >= old.length || !challenges._same_json(r, old[i])).length;
    }
  }
  return [changed, expect, { added: Object.fromEntries([...added].map(([p, v]) => [POOL_NAME.get(p), v.length])), ints,
    skipped: missing.map((p) => POOL_NAME.get(p)) }];
}

// After writing: each section the records changed parses to exactly what was expected, and every known pair of the pools
// present is in the save. FeatureError('verify_failed') otherwise.
export function _verify_records(out, expect, pools) {
  const s = new fl.Save(out);
  for (const [sec, doc] of expect) if (!challenges._same_json(loads(s.text(sec)), doc)) throw new fl.FeatureError('verify_failed');
  const t = s.text(POOLS);
  const have = _pool_states(t);
  for (const [pool, , , contents] of pools) {
    if (!have.has(pool)) continue;
    const pairs = new Set(_pool_pairs(t, have.get(pool))[0].map(([c, u]) => pk(c, u)));
    if (contents.some((c) => _places(pool).some((u) => !pairs.has(pk(c, u))))) throw new fl.FeatureError('verify_failed');
  }
}

// The sections with VC best finishes to write (the VC pick). The pool must already exist.
export const _vc_records = (s) => _race_records(s, [RACE_POOL.get(VC_POOL_ID)], new Set([VC_POOL_ID]))[0];

// Per race pool (rows: RACE_CONTENT, or the drone routes' or ranges' pools): whether the game has created it, its known
// ContentIds and how many of them read done (all of the pool's _places); null when ContentPools can't be read.
export function _read_records(s, rows = RACE_CONTENT) {
  try {
    const t = s.text(POOLS);
    const have = _pool_states(t);
    return rows.map(([pool, name, label, contents]) => {
      const pairs = have.has(pool) ? _pool_pairs(t, have.get(pool))[0] : [];
      const held = new Set(pairs.map(([c, u]) => pk(c, u)));
      return { pool: name, label, present: have.has(pool), known: contents.length,
        won: contents.filter((c) => _places(pool).every((u) => held.has(pk(c, u)))).length,
        contents: new Set(pairs.map(([c]) => String(c))).size };
    });
  } catch (e) {
    if (soft(e)) return null;
    throw e;
  }
}

// The VC race count and whether the known records can be completed.
export function _read_vc(s, st) {
  const won = VC_RACES.filter((r) => st.value('raceswon', r)).length;
  const total = VC_RACES.length;
  let records;
  try { records = _vc_records(s); } catch (e) {
    if (!(e instanceof money.SaveError)) throw e;
    records = null;
  }
  const groupReady = ['uniqueraceswon', 'uniqueracesplayed'].every((base) => (st.value(base, 'vcgroup') || 0) >= total);
  return { label: "Hit 'n' Run VC", reward: 'Front & Rear Underglow', counter: won, of: total,
    available: records !== null, done_line: records !== null && records.size === 0 && won === total && groupReady };
}

// Raise a counter to target, never lowering it; returns how much it moved.
export function _raise_to(ed, base, qual, owner, target, label) {
  const cur = ed.get(base, qual, owner);
  if (target > cur) {
    ed.put(base, qual, owner, target, label);
    return Number(target) - Number(cur);
  }
  return 0;
}

export function _apply_racechallenges(ed, level) {
  if (level === 'counter') {
    const nw = Math.max(0, LINE.racechallenges[4] - Number(ed.get('numgoldmedals', 'racechallenges')));
    return [_counter(ed, 'racechallenges', nw), nw];
  }
  let nw = 0;
  for (const [c, lab] of RACE_CHALLENGES) {
    if (ed.get('highestmedal', c) < GOLD) {
      nw += 1;
      ed.put('highestmedal', c, ST, GOLD, `Race challenge ${lab || _name(c)}: gold medal`);
    }
  }
  if (!nw) return [ed.get('numgoldmedals', 'racechallenges'), 0];
  // the counter is the number of challenges at gold: raised to that recount, so rows an older version left at 3
  // (silver) while counting them gold are not counted twice
  const [, lab, [b, q, o]] = LINE.racechallenges;
  _raise_to(ed, b, q, o, RACE_CHALLENGES.length, cap(lab));
  const cnt = ed.get(b, q, o);
  _percent(ed, 'racechallenges', cnt);
  return [cnt, nw];
}

// Python's str() of a medal counter key, the order the counters are written in
const pystr3 = ([b, q, o]) => `('${b}', ${typeof q === 'string' ? `'${q}'` : q}, '${o}')`;

// only: the course ids to write (choice.courses, a Set), or null for all 42. Every other course keeps its values; the
// medal and unlock counters are recounted from all the courses and never lowered.
export function _apply_shootingranges(ed, level, only = null) {
  if (level === 'counter') {
    const nw = Math.max(0, LINE.shootingranges[4] - Number(ed.get('shootingrangegoldmedals')));
    return [_counter(ed, 'shootingranges', nw), nw];
  }
  const before = new Map(_courses().map(([, r, t]) => [course_id(r, t), ed.get('highestmedal', t, r)]));
  const after = new Map(before);
  for (const [, rng, tier] of _courses()) {
    const cid = course_id(rng, tier);
    if (only !== null && !only.has(cid)) continue;
    after.set(cid, Math.max(before.get(cid), GOLD));
    if (before.get(cid) < GOLD) ed.put('highestmedal', tier, rng, GOLD, `${rng} ${tier}: gold medal`);
    if (!ed.get('unlocked', tier, rng)) ed.put('unlocked', tier, rng, true, `${rng} ${tier}: unlocked`);
    if (ed.get('timescompleted', tier, rng) < 1) ed.put('timescompleted', tier, rng, 1, `${rng} ${tier}: times completed`);
  }
  // every medal counter is raised to its recount and never lowered: a game-written save holds the recount already
  // (so this adds what changed), and one an older version wrote with gold = 3 is not counted twice
  const r0 = _medal_counts(before), r1 = _medal_counts(after);
  const goldKey = _k3('shootingrangegoldmedals', 0, ST);
  const goldNew = r1.get(goldKey) - r0.get(goldKey);
  const ks = [...r1.keys()].map((k) => [k, JSON.parse(k)]).sort((a, b) => { const x = pystr3(a[1]), y = pystr3(b[1]); return x < y ? -1 : x > y ? 1 : 0; });
  for (const [k, [b0, q0, o0]] of ks) {
    if (k === goldKey) continue;
    _raise_to(ed, b0, q0, o0, r1.get(k), `${b0} ${!q0 ? o0 : `${q0}/${o0}`}`);
  }
  // unlocks, recounted from the courses (unlocked, completed once) and never lowered
  const unl = new Map(), done = new Map();
  for (const [venue, rng, tier] of _courses()) {
    const u = Boolean(ed.get('unlocked', tier, rng)) ? 1 : 0, c = ed.get('timescompleted', tier, rng) >= 1 ? 1 : 0;
    for (const owner of [rng, venue]) {
      unl.set(owner, (unl.get(owner) || 0) + u);
      done.set(owner, (done.get(owner) || 0) + c);
    }
  }
  for (const owner of unl.keys()) {
    if (unl.get(owner) && !ed.get('unlocked', 0, owner)) ed.put('unlocked', 0, owner, true, owner + ': unlocked');
    _raise_to(ed, 'challengesunlocked', 0, owner, unl.get(owner), `${owner}: challengesunlocked`);
    _raise_to(ed, 'uniquechallengescompleted', 0, owner, done.get(owner), `${owner}: uniquechallengescompleted`);
  }
  const ranges = new Map(VENUES.map(([venue]) => [venue, RANGES.filter(([v, r]) => v === venue && ed.get('unlocked', 0, `${v}${r}range`)).length]));
  for (const [venue, n] of ranges) _raise_to(ed, 'shootingrangecoursesunlocked', 0, venue, n, venue + ': ranges unlocked');
  for (const [base, n] of [['shootingrangelocationsunlocked', VENUES.filter(([v]) => ed.get('unlocked', 0, v)).length],
    ['shootingrangecoursesunlocked', [...ranges.values()].reduce((x, y) => x + y, 0)],
    ['shootingrangechallengesunlocked', VENUES.reduce((x, [v]) => x + unl.get(v), 0)]]) {
    _raise_to(ed, base, 0, ST, n, 'Shooting ranges: ' + base);
  }
  const [, lab, [b, q, o]] = LINE.shootingranges;
  _raise_to(ed, b, q, o, r1.get(_k3(b, q, o)), cap(lab));
  const cnt = ed.get(b, q, o);
  _percent(ed, 'shootingranges', cnt);
  return [cnt, goldNew];
}

export function _apply_pool(ed, level) {
  if (level === 'counter') {
    const nw = Math.max(0, LINE.pool[4] - Number(ed.get('opponentsdefeated', 'pool')));
    return [_counter(ed, 'pool', nw), nw];
  }
  let nw = 0;
  for (const v of POOL_VENUES) {
    if (!ed.get(B_POOL_FLAG, v)) {
      nw += 1;
      ed.put(B_POOL_FLAG, v, ST, true, `Pool opponent defeated: ${_name(v)}`);
      ed.add('gameswon', v, ST, 1, `Pool games won: ${_name(v)}`);
    }
  }
  ed.add('gameswon', 'pool', ST, nw, 'Pool games won');
  ed.add('gamesstarted', 'pool', ST, nw, 'Pool games started');
  return [_counter(ed, 'pool', nw), nw];
}

export function _apply_minigolf(ed, level) {
  if (level === 'counter') {
    const nw = Math.max(0, LINE.minigolf[4] - Number(ed.get('golfcoursescompleted')));
    return [_counter(ed, 'minigolf', nw), nw];
  }
  let nw = 0;
  for (const [o, lab] of MINIGOLF) {
    if (!ed.get('coursecompleted', 0, o)) {
      nw += 1;
      ed.put('coursecompleted', 0, o, true, lab + ': course completed');
      ed.add('gamescompleted', HOLES18, o, 1, lab + ': 18-hole games completed');
    }
  }
  ed.add('gamescompleted', HOLES18, ST, nw, 'Mini golf: 18-hole games completed');
  ed.add('gamesstarted', HOLES18, ST, nw, 'Mini golf: 18-hole games started');
  return [_counter(ed, 'minigolf', nw), nw];
}

export function _apply_drones(ed, level) {
  if (level === 'counter') {
    const nw = Math.max(0, LINE.drones[4] - Number(ed.get('droneracesroutescompleted')));
    return [_counter(ed, 'drones', nw), nw];
  }
  let newRoutes = 0;
  for (const v of DRONE_VENUES) {
    if (!ed.get('found', 0, v)) ed.put('found', 0, v, true, `Top Fun Drones ${v}: unlocked`);
    for (const r of DRONE_ROUTES) {
      const cur = ed.get('completionstate', r, v);
      if (!cur) newRoutes += 1;
      // 3, as a save with all 42 routes flown under par holds them; a route the game left at 1 gets the bit too
      if ((cur | DRONE_DONE) !== cur) ed.put('completionstate', r, v, cur | DRONE_DONE, `Drone time trial ${v} ${r}: completed`);
      if (ed.get('attempts', r, v) < 1) ed.put('attempts', r, v, 1, `Drone time trial ${v} ${r}: attempts`);
    }
    // the venue's count of its completed routes, raised to the recount, never lowered
    _raise_to(ed, 'routescompleted', 0, v, DRONE_ROUTES.filter((r) => ed.get('completionstate', r, v)).length,
      `Top Fun Drones ${v}: routes completed`);
  }
  _raise_to(ed, 'droneracesfound', 0, ST, DRONE_VENUES.filter((v) => ed.get('found', 0, v)).length, 'Top Fun Drones unlocked');
  const done = DRONE_VENUES.reduce((n, v) => n + DRONE_ROUTES.filter((r) => ed.get('completionstate', r, v)).length, 0);
  return [_recount(ed, 'drones', done), newRoutes];
}

export function _apply_bret(ed, level) {
  const cur = ed.get(B_DECKS, BRET);
  const story = ed.get(B_DECKS);
  const nw = Math.max(0, LINE.bret[4] - Number(cur));
  _counter(ed, 'bret', nw, "Bret's target decks completed");
  if (story === cur) ed.add(B_DECKS, 0, ST, nw, 'Target decks completed (all contacts)');
  return [ed.get(B_DECKS, BRET), nw];
}

export const COURSE_IDS = new Set(_courses().map(([, r, t]) => course_id(r, t)));
export const WRITERS = { videogames: _apply_videogames, races: _apply_races, racechallenges: _apply_racechallenges,
  shootingranges: _apply_shootingranges, pool: _apply_pool, minigolf: _apply_minigolf, drones: _apply_drones, bret: _apply_bret };

// ---------------------------------------------------------------------------------------------- extras
// [new Buffer, log]: each of ids (unlock ids) the lists hold gets state | UNLOCKED where that bit is clear, as the game
// marks an activity it unlocks or a fee paid (THE UNLOCK LISTS). Only those state tokens change; checked as
// weaponunlocks.apply checks its edit (challenges._verify, then read back). Throws FeatureError('unlock_layout').
export function _raise_unlocks(b, ids) {
  const s = new fl.Save(b);
  const [found, lists] = _wu_lists(s);
  const kStates = challenges.K_UNLOCK_STATES;              // weaponunlocks.K_STATES is this key
  const todo = new Map();
  for (const u of ids) if (found.has(u) && !(found.get(u)[2] & UNLOCKED)) todo.set(u, found.get(u));
  if (!todo.size) return [b, []];
  const per = new Map();
  for (const [, [n, pos, old]] of todo) {
    if (!per.has(n)) per.set(n, []);
    per.get(n).push([pos, old]);
  }
  const expect = new Map();
  for (const [n, edits] of per) {
    const txt = s.secs[n];
    const [span, toks0] = lists.get(n);
    if (span === null || span === undefined) throw new fl.FeatureError('verify_failed');
    const toks = [...toks0];
    const doc = loads(txt);
    const dat = doc[fl.CODE][fl.key(s.ents[n][0])][kStates].$data;
    for (const [pos, old] of edits) {
      if (String(toks[pos]) !== String(old) || dat[pos] !== old) throw new fl.FeatureError('verify_failed');
      toks[pos] = String(old | UNLOCKED);
      dat[pos] = old | UNLOCKED;
    }
    s.secs[n] = txt.slice(0, span[0]) + toks.join(',') + txt.slice(span[1]);
    expect.set(n, doc);
  }
  const out = s.build();
  challenges._verify(b, out, expect);
  const [found2] = _wu_lists(new fl.Save(out));
  for (const [u, [, , old]] of todo) if (!found2.has(u) || found2.get(u)[2] !== (old | UNLOCKED)) throw new fl.FeatureError('verify_failed');
  return [out, [{ what: 'unlocks', label: 'Activity menus unlocked', from: '', to: todo.size,
    ids: Object.fromEntries([...todo.keys()].map((u) => [fl.hexid(u), UNLOCK_NAME.get(u)])),
    states: Object.fromEntries([...todo].map(([u, [, , old]]) => [fl.hexid(u), [old, old | UNLOCKED]])),
    unlisted: ids.filter((u) => !found.has(u)).map((u) => UNLOCK_NAME.get(u)) }]];
}

// ---------------------------------------------------------------------------------------------- mirrors
// moved as a Map keyed 'base,qual,owner' (_row_key: u32 decimal hashes, 0 for no qualifier); a Map keyed by
// [base, qual, owner] arrays or a plain object with 'base,qual,owner' keys is taken too
function _moved_map(moved) {
  const out = new Map();
  for (const [k, v] of moved instanceof Map ? moved : Object.entries(moved || {})) {
    out.set(Array.isArray(k) ? k.map((x) => (x ? H(x) : 0)).join(',') : String(k), v);
  }
  return out;
}

// Incomplete challenge trackers whose score points at a moved stat row and equals its old value get the new value.
// t: the challenges section text (latin1 string). moved: Map 'base,qual,owner' (u32 decimal hashes as featurelib.Stats
// keys rows, qual 0 for none; see _moved_map for the other shapes taken) -> [old, new] or [old, new, stat type].
// -> [new text, log]. Bool and float rows are never mirrored.
export function mirror_trackers(t, moved) {
  moved = _moved_map(moved);
  const edits = [], log = [];
  for (const r of challenges._records(t)) {
    if (r.done) continue;
    for (const [a, z, key] of challenges._scores(t, ...r.param)) {
      const k = key.join(',');
      if (!moved.has(k)) continue;
      const [old, nw, type] = moved.get(k);
      const tok = t.slice(a, z).replace(/^-+/, '');
      if (typeof old === 'boolean' || type === 'float' || (typeof old === 'number' && !Number.isInteger(old)) || !/^[0-9]+$/.test(tok)) {
        continue;                         // bool sub-conditions ('true', e.g. SPORTS 9f75f7b8 per county) and floats
      }
      if (t.slice(a, z) !== String(old)) {
        log.push({ what: 'tracker_kept', challenge: fl.hexid(r.id), score: t.slice(a, z), counter: old });
        continue;
      }
      edits.push([a, z, String(nw)]);
      log.push({ what: 'tracker_score', challenge: fl.hexid(r.id), set: fl.hexid(r.set), from: old, to: nw });
    }
  }
  for (const [a, z, tok] of edits.sort((x, y) => y[0] - x[0])) t = t.slice(0, a) + tok + t.slice(z);
  return [t, log];
}

// Recompute the overall figure, mirror trackers, write both sections; -> [Buffer, log]. keep: other sections of s were
// changed (the race records), so it is built even when the stats and trackers stay as they were.
export function finish(s, st, moved, log, keep = false) {
  checklist.refresh_overall(st);
  const t = s.text(challenges.SEC);
  const [t2, tlog] = mirror_trackers(t, moved);
  if (t2 !== t) s.set_text(challenges.SEC, t2);
  const [txt, slog] = st.apply();
  if (!slog.length && t2 === t && !keep) return [s.orig, log.concat(tlog)];
  if (slog.length) s.set_text(fl.STATS, txt);
  return [s.build(), log.concat(tlog, slog)];
}

// ---------------------------------------------------------------------------------------------- apply
// choice: {lines: 'all' | [line keys], level: 'full' | 'counter' | {line: level}, unverified_ok: false,
// courses: [course ids] (optional), extras: [extra keys] (optional)} -> [new Buffer, log]. 'full' on an inferred line,
// and bret at any level, need unverified_ok. 'courses' limits the shooting ranges' full write to those courses
// ('<range>/<tier>', as read() names them). The separate 'vc' pick takes 'full' and requires unverified_ok and the
// game's VC pool. 'full' on a line also raises that line's entries in the unlock lists. 'extras' is a list, today only
// 'unlocks' (all 32 entries); an unknown extra is bad_request. With 'extras' and no 'lines', no line is written.
export function apply(b, choice = null) {
  choice = choice || {};
  let extras = choice.extras ?? [];
  if (!Array.isArray(extras) || extras.some((x) => typeof x !== 'string' || !EXTRA.has(x))) throw new fl.FeatureError('bad_request');
  extras = [...new Set(extras)];
  const want = 'lines' in choice ? choice.lines : (extras.length ? [] : 'all');
  let keys = want === 'all' ? LINES.map((x) => x[0]) : want;
  if (!Array.isArray(keys)) throw new fl.FeatureError('bad_request');
  keys = [...new Set(keys)];
  if (keys.some((k) => !Object.hasOwn(LINE, k) && k !== 'vc')) throw new fl.FeatureError('unknown_line');
  const lv = choice.level ?? 'full';
  const isDict = lv !== null && typeof lv === 'object' && !Array.isArray(lv);
  const levels = new Map(keys.map((k) => [k, isDict ? (Object.hasOwn(lv, k) ? lv[k] : 'full') : lv]));
  if ([...levels.values()].some((v) => !LEVELS.includes(v)) || (levels.has('vc') && levels.get('vc') !== 'full')) throw new fl.FeatureError('bad_request');
  const vc = levels.has('vc');
  if (vc) keys.splice(keys.indexOf('vc'), 1);    // apply VC first so its wins count toward a simultaneous races counter pick
  levels.set('bret', levels.has('bret') ? 'counter' : null);
  let only = choice.courses ?? null;
  if (only !== null) {
    if (!Array.isArray(only) || !only.every((c) => typeof c === 'string') || !only.every((c) => COURSE_IDS.has(c))
      || !keys.includes('shootingranges') || levels.get('shootingranges') !== 'full') throw new fl.FeatureError('bad_request');
    only = new Set(only);
  }
  const unverified = Boolean(choice.unverified_ok);
  const blocked = keys.filter((k) => (FULL_NEEDS_OK.includes(LINE[k][5]) && levels.get(k) === 'full') || LINE[k][5] === 'counter_only');
  if ((blocked.length || vc) && !unverified) throw new fl.FeatureError('unverified');
  const s = new fl.Save(b);
  const st = new fl.Stats(s.text(fl.STATS));
  const ed = new Edit(st);
  let log = [];
  // the game's own race records: the VC pick's pool, every known pool with the races line
  const pools = levels.get('races') === 'full' ? [...RACE_CONTENT] : vc ? [RACE_POOL.get(VC_POOL_ID)] : [];
  if (levels.get('drones') === 'full') pools.push(DRONE_RECORDS);       // every route's own result
  // every course's own medals, when the whole line is written: a course-by-course pick writes the stats only
  const ranges = levels.get('shootingranges') === 'full' && (only === null || [...COURSE_IDS].every((c) => only.has(c)));
  if (ranges) pools.push(...RANGE_RECORDS);
  const [records, expect, rinfo] = pools.length ? _race_records(s, pools, vc ? new Set([VC_POOL_ID]) : new Set()) : [new Map(), new Map(), null];
  if (vc) {
    const nw = _apply_vc(ed);
    if (ed.moved.size) log.push({ what: 'line', line: 'vc', level: 'full', added: nw, counter: VC_RACES.length, of: VC_RACES.length, confidence: 'experimental' });
  }
  for (const [sec, text] of records) s.set_text(sec, text);
  if (records.size) {
    log.push({ ...rinfo, what: 'race_records', confidence: levels.get('races') === 'full' ? 'tested' : 'experimental' });
    if (POOL_NAME.get(DRONE_POOL_ID) in rinfo.added) log[log.length - 1].drones = 'tested by sauronshotdogs';
    if ([...RANGE_CONTENT.keys()].some((p) => POOL_NAME.get(p) in rinfo.added)) log[log.length - 1].ranges = 'tested by NexusRisen';
  }
  let medals = 0;
  if (levels.get('racechallenges') === 'full' && !records.has(SCRIPT_PERSISTENT)) {   // the map's medal (RACE_MEDAL_INT)
    let nt;
    try { [nt, medals] = _medal_ints(s.text(SCRIPT_PERSISTENT)); } catch (e) {
      if (!soft(e)) throw e;
      medals = 0;                                   // no ints list in this save: the stats are still written
    }
    if (medals) {
      s.set_text(SCRIPT_PERSISTENT, nt);
      log.push({ what: 'race_medals', ints: medals, confidence: 'experimental' });
    }
  } else if (levels.get('racechallenges') === 'full') {
    let nt;
    [nt, medals] = _medal_ints(records.get(SCRIPT_PERSISTENT));
    if (medals) {
      records.set(SCRIPT_PERSISTENT, nt);
      s.set_text(SCRIPT_PERSISTENT, nt);
      expect.set(SCRIPT_PERSISTENT, loads(nt));
      log.push({ what: 'race_medals', ints: medals, confidence: 'experimental' });
    }
  }
  for (const k of keys) {
    const [value, nw] = k === 'shootingranges' ? _apply_shootingranges(ed, levels.get(k), only) : WRITERS[k](ed, levels.get(k));
    if (nw) log.push({ what: 'line', line: k, level: levels.get(k), added: nw, counter: value, of: LINE[k][4], confidence: LINE[k][5] });
  }
  let out = b;
  if (log.length || ed.moved.size) [out, log] = finish(s, st, ed.moved, log, Boolean(records.size) || Boolean(medals));
  if (records.size) _verify_records(out, expect, pools);
  const ids = UNLOCKS.filter(([, line]) => extras.includes('unlocks') || (keys.includes(line) && levels.get(line) === 'full')).map(([n]) => fl.h(n));
  if (ids.length) {
    let ulog;
    try { [out, ulog] = _raise_unlocks(out, ids); } catch (e) {
      if (!(e instanceof fl.FeatureError) || e.code !== 'unlock_layout' || extras.includes('unlocks')) throw e;
      ulog = [];                    // a line's own write stands; read() reports the lists' problem
    }
    log = log.concat(ulog);
  }
  return log.length ? [out, log] : [b, []];
}
