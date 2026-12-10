// Port of NotHGM/save-garage engine/challenges.py (GPL-3.0, with the additional terms in NOTICE): complete challenges.
// Section 3000010d Challenges holds savedChallengeSets[11]: the 8 menu categories (10 challenges each, a stats counter
// challengescompleted.<set>), the profile-wide awards (348d4be2, 54), per-save goals (e7c89bfd) and the 62 cheat
// trackers (d6d53427). apply() completes menu challenges (isComplete true, the empty pSaveParam) and moves
// challengescompleted.<set>, challengescompleted and totalprogressmade.challengescompleted (owner story000); incomplete
// trackers whose score mirrors a moved counter follow it. apply_cheats() completes cheat trackers and sets bit 2 of the
// cheat's state in the unlock lists (cheatdata, data/sg/cheatdata.json); apply_awards() completes profile awards.
// Exports used by other modules: _records, _scores, SEC, _typed, _INT and _BYTE (anchored RegExps: .test() is Python's
// fullmatch), K_UNLOCK_IDS, K_UNLOCK_STATES, _verify, EMPTY_PARAM.
import * as fl from './featurelib.mjs';
import { data } from './data.mjs';
import { loads } from './py.mjs';

export const FEATURE = 'challenges';
export const SEC = 0x3000010d;
export const FOR_100 = 70;
export const TOTAL = 80;
export const EMPTY_PARAM = '{"$type":"0x209f39e2"}';
export const K_SETS = fl.key('savedChallengeSets'), K_SETID = fl.key('challengeSetId'), K_LIST = fl.key('savedChallenges');
export const K_PARAM = fl.key('pSaveParam'), K_ID = fl.key('challengeId'), K_DONE = fl.key('isComplete');
export const K_SCORE = fl.key('score'), K_SRC = fl.key('sourceId'), K_SUB = fl.key('saveParams');
export const K_BASE = fl.key('BaseId'), K_ITEM = fl.key('ItemId'), K_SCOPE = fl.key('Scope');
export const B_COUNTER = fl.joaat('challengescompleted');
export const STORY = fl.joaat('story000');

export const CATEGORIES = [
  [0xf5d004cf, 'combat', 'Combat'],
  [0x073d2400, 'criminal', 'Criminal'],
  [0x8d42de3f, 'exploration', 'Exploration'],
  [0xb246908b, 'fitness', 'Fitness'],
  [0x10ee1f26, 'shopping', 'Shopping'],
  [0xc7cd04f0, 'sports', 'Sports'],
  [0xafab26e8, 'survival', 'Survival'],
  [0xfa3d2fd7, 'vehicle', 'Vehicle'],
];
export const CATEGORY_OF = new Map(CATEGORIES.map(([sid, k, label]) => [sid, [k, label]]));
export const OTHER_SETS = new Map([
  [0x348d4be2, ['profile_awards', 'Profile-wide awards (carried into new playthroughs; likely the trophy mirror)']],
  [0xe7c89bfd, ['goals', 'Per-save goals with per-character progress']],
  [0xd6d53427, ['reward_trackers', 'Per-save cheat unlock trackers (completed on their own: read_cheats, apply_cheats)']],
]);
// First challenge of each category, from the stats screens (title, description).
export const KNOWN = new Map([
  [0x624b005d, ['Speed Kills', 'Kill 3 enemies in under 30 seconds.']],
  [0x9cc2329b, ['Mugging', 'Rob 5 pedestrians.']],
  [0x8244cf1e, ['WAiNK Locations', 'Scan any 4 landmarks, curiosities, or sculptures with WAiNK.']],
  [0xd5dae49d, ['Gym Member', 'Become a member at any gym.']],
  [0xc58c59c7, ['Vehicle Modder', 'Make 5 modifications to your vehicle using a mod shop.']],
  [0xa3649639, ['Basketball Rookie', 'Score a basketball shot at 3 different hoops in a day.']],
  [0x2621d002, ['Alligator Kills', 'Kill 3 wild alligators.']],
  [0x450d7231, ['Vehicle Discovery', 'Examine or discover 6 different vehicles.']],
]);
export const REWARDS = {   // game text: 'Spawns a <vehicle>. To unlock: Complete 5 / all <category> challenges.'
  combat: ['Speeder 700 GT', 'Bravado Banshee'], criminal: ['Maibatsu Sanchez', 'Western Zombie Bobber'],
  exploration: ['Nagasaki Sea Sparrow', 'Nagasaki Carbon RS'], fitness: ['Tuff BMX', "'65 Vapid Dominator"],
  shopping: ['Maibatsu Boomazoom', 'Truffade Thrax'], sports: ['Vapid Stanier G2 Taxi', 'Brimstone Golfer'],
  survival: ['Airboat 09', 'Hauners Rhino Tank'], vehicle: ['Lapwing Mallard', 'Progen Emerus'],
  all: ['Hauners P-996 LAZER'],
};

// ---------------------------------------------------------------- cheats (set d6d53427)
export const CHEAT_SET = 0xd6d53427;
export const CHEAT_RECORDS = 62;
export const CHEAT_RECORD_KEYS = new Set(['$type', K_ID, K_DONE, K_PARAM]);
// tracker -> [the game's name for the cheat, or null for a vehicle spawn; what it does; how to unlock it], in the order
// the Completion tab lists them
export const CHEATS = new Map([
  [0xa976680f, [null, 'Spawns a Hauners P-996 LAZER.', 'Complete all challenges.']],
  [0x0c7d4ae2, ['Super Jump', 'Increases the height of your jump by 10x with no fall damage.', 'Jump a vehicle 15 meters or more over a drawbridge 50 times.']],
  [0x91a70a6b, ['No Fall Damage', 'You are immune to fall damage.', 'Survive a freefall from 12 meters 20 times.']],
  [0x1c461386, ['Unlimited Focus', 'Focus never runs out.', 'Get 100 headshot kills on enemies.']],
  [0x33ac72c7, ['Body Armor', 'Adds body armor to your loadout.', 'Complete 100 workouts.']],
  [0x731194da, ['Drunk', 'Instantly makes you and your partner drunk.', 'Spend $2,500 on alcohol.']],
  [0x93c167e8, ['$250,000', 'Instantly gives you $250,000.', 'Make $250,000 from fenced goods.']],
  [0xb47e7a74, ['Incendiary Ammo', 'All ammo is incendiary.', 'Burn 100 enemies with fire damage.']],
  [0x4d256389, ['Explosive Shotgun', 'Adds a Mason & Keen Shortstraw to your loadout that fires explosive shells.', 'Hit 100 enemies with explosive damage.']],
  [0x2185857e, ['Hauners H-AT', 'Adds a Hauners H-AT to your loadout.', 'Blow up 100 vehicles.']],
  [0x7251a43b, ['Attack Force', 'Bullets and melee attacks launch targets on impact.', 'Kill or knock out 100 enemies with melee attacks.']],
  [0x9b29a915, ['Vehicle Force', 'Vehicle collisions launch targets.', 'Kill 25 enemies with a vehicle.']],
  [0x357874b7, ['Exploding Balls', 'Sports balls explode on impact.', 'Hit 20 enemies with explosive damage.']],
  [0x25f5ca4f, ['Unlimited Nitrous', 'Nitrous and fuel never runs out on vehicles.', 'Complete 50 stunt jumps.']],
  [0xeb403ceb, ['Raise Heat Level', 'Raises your level of heat across the map.', 'Lose a 3-star wanted level 25 times.']],
  [0x6ea8045f, ['Raise Wanted Level', 'Raises your wanted level across the map.', 'Lose a 3-star wanted level 50 times.']],
  [0x95f34935, ['Golden Hour', 'Applies a golden filter with a widescreen aspect ratio.', 'Spend 4 hours holding hands.']],
  [0x38d30eda, ['Dollhouse', 'Applies a vivid filter with a narrow aspect ratio.', 'Spend 8 hours with your partner.']],
  [0xb0f97f25, ['Pinhole', 'Applies a pinhole camera filter.', 'Clear 25 gang operations with your partner.']],
  [0x6683ea3b, ['Videotape', 'Applies a videotape-style filter.', 'Complete 50 activities with your partner.']],
  [0x4664be1b, ['Faded Glory', 'Applies a color CRT TV filter.', 'Rob 50 stores with your partner.']],
  [0x303291b7, ['Fisheye', 'Applies a fisheye filter.', 'Catch 100 fish.']],
  [0x5ae6671e, ['Fast Forward', 'Applies a motion blur and accelerates cloud movements.', 'Complete 50 meditations.']],
  [0x0bfc4957, ['Hellscape', 'Turns the world red and orange with a heat haze.', 'Steal 100 cop vehicles.']],
  [0x5428c585, ['Dark Mirror', 'Flips the world upside down and turns it black.', 'Make $500,000 selling vehicles.']],
]);
// A menu category's two trackers (5 challenges, all 10) and their cheats; the save can't tell which tracker is which
// (cheatdata does).
export const CHEAT_PAIRS = {
  combat: [[0xd40c07aa, 0xc2737d73], [['Spawns a Speeder 700 GT.', 'Complete 5 combat challenges.'], ['Spawns a Bravado Banshee.', 'Complete all combat challenges.']]],
  criminal: [[0xd67c8051, 0x9896d0e2], [['Spawns a Maibatsu Sanchez.', 'Complete 5 criminal challenges.'], ['Spawns a Western Zombie Bobber.', 'Complete all criminal challenges.']]],
  exploration: [[0x73049a44, 0x6ca2e622], [['Spawns a Nagasaki Sea Sparrow.', 'Complete 5 exploration challenges.'], ['Spawns a Nagasaki Carbon RS.', 'Complete all exploration challenges.']]],
  fitness: [[0x69d73f42, 0x95e3faca], [['Spawns a Tuff BMX.', 'Complete 5 fitness challenges.'], ["Spawns a '65 Vapid Dominator.", 'Complete all fitness challenges.']]],
  shopping: [[0xfb6c7959, 0xe9902a97], [['Spawns a Maibatsu Boomazoom.', 'Complete 5 shopping challenges.'], ['Spawns a Truffade Thrax.', 'Complete all shopping challenges.']]],
  survival: [[0xf01756a3, 0xfbd6b7fe], [['Spawns an Airboat 09.', 'Complete 5 survival challenges.'], ['Spawns a Hauners Rhino Tank.', 'Complete all survival challenges.']]],
  vehicle: [[0x81b4c218, 0x71d02e27], [['Spawns a Lapwing Mallard.', 'Complete 5 vehicle challenges.'], ['Spawns a Progen Emerus.', 'Complete all vehicle challenges.']]],
};
// The 23 trackers that held no progress in any save, and the 23 cheats they are between them (in this order)
export const CHEATS_UNMATCHED_IDS = [
  0x45114a22, 0xab40ebc9, 0x69ea7515, 0xe7fb8d9d, 0x03ace5ed, 0xce2b3393, 0xcc6427bc, 0x869e9aa8, 0x5d5dc42e, 0xccda9645,
  0x3ad12871, 0xe29bc6d2, 0x9a79a2b4, 0x676be3fa, 0xd7c77713, 0x6ae016a0, 0xc77c2c46, 0x9f3bdbaa, 0x8194a05c, 0x7f9c9c6c,
  0x1bb8d4be, 0x54a75aa0, 0xfe29adb2];
export const CHEATS_UNMATCHED = [
  [null, 'Spawns a Vapid Stanier G2 Taxi.', 'Complete 5 sports challenges.'],
  [null, 'Spawns a Brimstone Golfer.', 'Complete all sports challenges.'],
  [null, 'Spawns an Interstate Ambulance.', 'Discover the Interstate Ambulance in the Progress menu.'],
  [null, 'Spawns an MTL Pumper.', 'Discover the MTL Pumper in the Progress menu.'],
  [null, 'Spawns an HVY Bulldozer.', 'Discover the HVY Bulldozer in the Progress menu.'],
  [null, 'Spawns an Inflatable Flamingo.', 'Destroy 50 cocaine flamingos.'],
  ['Parachute', 'Adds a parachute to your loadout.', 'Complete 50 skydives or base jumps from 91.5 meters or higher.'],
  ['All Explosive Weapons', 'Adds all explosive weapons to your loadout with full ammo.', 'Throw 100 grenades.'],
  ['Exploding Bottles', 'All bottles explode when damaged.', 'Throw 100 molotovs.'],
  ['Max Ammo', 'Fills all ammo to maximum.', 'Win 25 bronze medals or higher at shooting ranges.'],
  ['Infinite Ammo', 'Ammo never runs out.', 'Win 25 silver medals or higher at shooting ranges.'],
  ['No Reload', 'Ammo never runs out with no need to reload.', 'Win 25 gold medals at shooting ranges.'],
  ['Repair Vehicle', 'Fully repairs your current vehicle.', 'Get 1st place in 10 races at Gellhorn Raceway, Thrillbilly Mud Club, and Boone Speedway.'],
  ['Move Time Forward', 'Moves the time of day forward.', 'Find 10 collectible watches.'],
  ['Pause Time of Day', 'Pauses the current time of day.', 'Find 20 collectible watches.'],
  ['Cycle Weather', 'Adjusts the weather conditions.', 'Reveal the entire map.'],
  ['Pixel Art', 'Applies a pixelated filter.', 'Make $250,000 selling collectibles.'],
  ['Neon Jungle', 'Applies neon highlights to the world.', 'Discover all 16 Girlypop Vehicles.'],
  ['Yesteryear', 'Applies a black & white CRT TV filter.', 'Discover the Ridgway.'],
  ['Migraine', 'Applies a blurred, distorted filter.', 'Survive 6 minutes with a 6-star wanted level.'],
  ['Bubblegum', 'Turns the world purple and yellow with sparkling highlights.', 'Find all 24 collectible cards for the Vice City Flamingos.'],
  ['Powdered Sugar', 'Turns the world white with sparkling highlights.', 'Scan all space debris with WAiNK.'],
  ['Cataclysm', 'Fills the world with murky smoke.', "Discover Martha's Vamos in the Progress menu."],
];
export const CHEAT_IDS = new Set([...CHEATS.keys(), ...Object.values(CHEAT_PAIRS).flatMap(([ids]) => ids), ...CHEATS_UNMATCHED_IDS]);

// {key: [valueStart, valueEnd]} of the object at t[i]
const obj = (t, i) => new Map(fl.members(t, i).map(([k, a, z]) => [k, [a, z]]));
const need = (m, k) => { const v = m.get(k); if (v === undefined) throw new fl.FeatureError('layout_changed'); return v; };

// value of {"$data":"0x...."} at t[s:e]
export function _hexval(t, s, e) {
  for (const [k, a, z] of fl.members(t, s)) if (k === '$data') return parseInt(t.slice(a + 1, z - 1), 16) >>> 0;
  throw new fl.FeatureError('layout_changed');
}

// score spans inside a pSaveParam object: [[score_start, score_end, [base, item, scope]]]
export function _scores(t, ps, pe) {
  let out = [];
  if (t[ps] !== '{') return out;
  const mem = obj(t, ps);
  if (mem.has(K_SUB)) for (const [a, z] of fl.elements(t, mem.get(K_SUB)[0])) out = out.concat(_scores(t, a, z));
  if (mem.has(K_SCORE) && mem.has(K_SRC) && t[mem.get(K_SRC)[0]] === '{') {
    const src = obj(t, mem.get(K_SRC)[0]);
    if (src.has(K_BASE)) {
      const key = [K_BASE, K_ITEM, K_SCOPE].map((k) => _hexval(t, ...need(src, k)));
      out.push([mem.get(K_SCORE)[0], mem.get(K_SCORE)[1], key]);
    }
  }
  return out;
}

// [{set, index, id, done, rec, param, done_span}] in text order
export function _records(t) {
  const [s] = fl.walk(t, fl.CODE, fl.key(SEC), K_SETS);
  const out = [];
  for (const [a] of fl.elements(t, s)) {
    const mem = obj(t, a);
    const sid = _hexval(t, ...need(mem, K_SETID));
    fl.elements(t, need(mem, K_LIST)[0]).forEach(([ra, rz], i) => {
      const rm = obj(t, ra);
      const ds = need(rm, K_DONE);
      const done = t.slice(ds[0], ds[1]);
      if (done !== 'true' && done !== 'false') throw new fl.FeatureError('layout_changed');
      out.push({ set: sid, index: i, id: _hexval(t, ...need(rm, K_ID)), done: done === 'true', rec: [ra, rz],
        param: need(rm, K_PARAM), done_span: ds });
    });
  }
  return out;
}

export function _label(r) {
  if (KNOWN.has(r.id)) return KNOWN.get(r.id)[0];
  const cat = CATEGORY_OF.get(r.set);
  return cat ? `${cat[1]} challenge ${r.index + 1}` : `Challenge ${fl.hexid(r.id)}`;
}

export function read(b) {
  const s = new fl.Save(b);
  const t = s.text(SEC);
  const st = new fl.Stats(s.text(fl.STATS));
  const recs = _records(t);
  const cats = [];
  for (const [sid, k, label] of CATEGORIES) {
    const rs = recs.filter((r) => r.set === sid);
    const items = rs.map((r) => {
      const sc = _scores(t, ...r.param);
      let prog = null;
      if (sc.length && !r.done) {
        const [a, z, [bb, ii, oo]] = sc[0];
        prog = { score: t.slice(a, z), stat: `${fl.hexid(bb)}/${fl.hexid(ii)}/${fl.hexid(oo)}` };
      }
      return { id: fl.hexid(r.id), n: r.index + 1, title: _label(r), description: KNOWN.has(r.id) ? KNOWN.get(r.id)[1] : null,
        done: r.done, progress: prog };
    });
    const done = rs.filter((r) => r.done).length;
    const counter = st.value(B_COUNTER, sid);
    cats.push({ id: fl.hexid(sid), key: k, label, done, of: rs.length, counter, consistent: counter === done,
      rewards: REWARDS[k] ?? null, challenges: items });
  }
  const total = st.value(B_COUNTER, 0);
  const other = [];
  for (const [sid, [k, label]] of OTHER_SETS) {
    const rs = recs.filter((r) => r.set === sid);
    other.push({ id: fl.hexid(sid), key: k, label, done: rs.filter((r) => r.done).length, of: rs.length, editable: sid === CHEAT_SET });
  }
  return {
    feature: FEATURE, categories: cats,
    done: cats.reduce((n, c) => n + c.done, 0), of: TOTAL,
    possible: cats.flatMap((c) => c.challenges.filter((i) => !i.done).map((i) => i.id)),
    counter: { value: total, consistent: total === cats.reduce((n, c) => n + (c.counter || 0), 0) },
    checklist: { label: 'CHALLENGES COMPLETED', value: total, of: FOR_100 },
    percent: st.value('totalprogressmade', 'challengescompleted'),
    otherSets: other, records: recs.length, risk: 'medium-high',
    notes: ['Completes menu challenges the way the game records them and keeps the counters and the 100% row in step.',
      'Category rewards (vehicle spawns) are granted by the game when it completes a challenge itself; they may not unlock.',
      'Only the eight menu categories are completed here; the cheat trackers are completed on their own (apply_cheats), and the profile awards and goals are read-only.'],
  };
}

const idOf = (x) => (typeof x === 'number' ? fl.h(x) : fl.h(x.startsWith('0x') ? x : '0x' + x));

// choice: {challenges: [hex ids]} or {categories: ['combat', ...] | 'all'} -> [new Buffer, log]
export function apply(b, choice) {
  choice = choice || {};
  const s = new fl.Save(b);
  let t = s.text(SEC);
  const recs = _records(t);
  const menu = recs.filter((r) => CATEGORY_OF.has(r.set));
  let targets;
  if ('challenges' in choice) {
    const want = new Set(choice.challenges.map(idOf));
    const known = new Set(recs.map((r) => r.id));
    if ([...want].some((x) => !known.has(x))) throw new fl.FeatureError('unknown_challenge');
    if (recs.some((r) => want.has(r.id) && !CATEGORY_OF.has(r.set))) throw new fl.FeatureError('not_editable');
    targets = menu.filter((r) => want.has(r.id));
  } else {
    const cats = choice.categories ?? 'all';
    const all = CATEGORIES.map((c) => c[1]);
    const keys = new Set(cats === 'all' ? all : cats);
    if ([...keys].some((k) => !all.includes(k))) throw new fl.FeatureError('unknown_category');
    targets = menu.filter((r) => keys.has(CATEGORY_OF.get(r.set)[0]));
  }
  targets = targets.filter((r) => !r.done);
  if (!targets.length) return [b, []];
  const st = new fl.Stats(s.text(fl.STATS));
  const perSet = new Map();
  for (const r of targets) perSet.set(r.set, (perSet.get(r.set) || 0) + 1);
  const newCounter = new Map(), log = [];
  for (const [sid, n] of perSet) {
    const cur = st.value(B_COUNTER, sid);
    if (cur === null) throw new fl.FeatureError('layout_changed');
    newCounter.set(sid, [cur, cur + n]);
    st.set(B_COUNTER, sid, cur + n, 'Challenges completed: ' + CATEGORY_OF.get(sid)[1]);
  }
  const cur = st.value(B_COUNTER, 0);
  newCounter.set(0, [cur, cur + targets.length]);
  st.set(B_COUNTER, 0, cur + targets.length, 'Challenges completed');
  st.set('totalprogressmade', 'challengescompleted', fl.pct32(cur + targets.length, FOR_100), 'Challenges, part of 100% completion');
  // text edits: completed records, then mirrored tracker scores; applied from the end of the text backwards
  const edits = [];
  const doneIds = new Set(targets.map((r) => r.id));
  for (const r of targets) {
    edits.push([r.done_span[0], r.done_span[1], 'true']);
    edits.push([r.param[0], r.param[1], EMPTY_PARAM]);
    log.push({ what: 'challenge', id: fl.hexid(r.id), category: CATEGORY_OF.get(r.set)[0], n: r.index + 1, title: _label(r) });
  }
  for (const r of recs) {
    if (r.done || doneIds.has(r.id)) continue;
    for (const [a, z, [bb, ii, oo]] of _scores(t, ...r.param)) {
      if (bb !== B_COUNTER || oo !== STORY || !newCounter.has(ii)) continue;
      const [old, nw] = newCounter.get(ii);
      const tok = t.slice(a, z);
      if (tok !== String(old)) {
        log.push({ what: 'tracker_kept', id: fl.hexid(r.id), score: tok, counter: old });
        continue;
      }
      edits.push([a, z, String(nw)]);
      log.push({ what: 'tracker_score', id: fl.hexid(r.id), set: fl.hexid(r.set), from: old, to: nw });
    }
  }
  edits.sort((x, y) => y[0] - x[0]);
  let last = t.length + 1;
  for (const [a, z, nw] of edits) {
    if (z > last) throw new fl.FeatureError('layout_changed');
    t = t.slice(0, a) + nw + t.slice(z);
    last = a;
  }
  s.set_text(SEC, t);
  const [txt, slog] = st.apply();
  s.set_text(fl.STATS, txt);
  return [s.build(), log.concat(slog)];
}

// ---------------------------------------------------------------- cheats
const _HEX8 = /^(?:0x)?([0-9a-fA-F]{8})$/;
// The unlock lists (UNLOCKING, cheatdata): ids and their states, one each per entry.
export const K_UNLOCK_IDS = fl.key('UnlockItemHashArray'), K_UNLOCK_STATES = fl.key('UnlockItemPackedDataArray');   // c17a88eb, d681b464
export const _UNLOCK_KEYS = [K_UNLOCK_IDS, K_UNLOCK_STATES].map((k) => `"${k}"`);
export const _INT = /^-?[0-9]+$/, _BYTE = /^[0-9]{1,3}$/;     // Python's _INT / _BYTE with fullmatch: use .test()
const cheatdata = data('cheatdata');      // [name, unlock id, tracker id, buttons] rows of the 62 cheats (cheatdata.py)
export const MARKER = cheatdata.STORY_MARKER, UNLOCKED = cheatdata.UNLOCKED;
export const BY_UNLOCK = new Map(cheatdata.CHEATS.map((c) => [c[1], c]));      // unlock id -> (name, unlock id, tracker id, buttons)
export const BY_TRACKER = new Map(cheatdata.CHEATS.map((c) => [c[2], c]));

// {tracker id: [what it does, how to unlock it]} for the 62 cheats: CHEATS by its tracker, else the text of the cheat's
// pair or of the unmatched that has the cheat's name or spawns its vehicle
function _cheat_texts() {
  const out = new Map();
  const unmatched = new Set(CHEATS_UNMATCHED_IDS);
  for (const [name, , tr] of cheatdata.CHEATS) {
    const spawns = [`Spawns a ${name}.`, `Spawns an ${name}.`];
    let found;
    if (CHEATS.has(tr)) found = [CHEATS.get(tr).slice(1)];
    else {
      found = Object.values(CHEAT_PAIRS).filter(([ids]) => ids.includes(tr)).flatMap(([, texts]) => texts.filter(([e]) => spawns.includes(e)).map(([e, u]) => [e, u]));
      found = found.concat(CHEATS_UNMATCHED.filter(([n, e]) => unmatched.has(tr) && (n === name || spawns.includes(e))).map(([, e, u]) => [e, u]));
    }
    if (found.length === 1) out.set(tr, found[0]);
  }
  return out;
}
export const CHEAT_TEXT = _cheat_texts();

// {tracker id: record} of the 62 cheat trackers, after checking the set; throws FeatureError('cheats_layout')
export function _cheat_records(t) {
  let recs;
  try { recs = _records(t).filter((r) => r.set === CHEAT_SET); } catch { throw new fl.FeatureError('cheats_layout'); }
  const ids = new Set(recs.map((r) => r.id));
  if (recs.length !== CHEAT_RECORDS || ids.size !== CHEAT_IDS.size || [...ids].some((i) => !CHEAT_IDS.has(i))) throw new fl.FeatureError('cheats_layout');
  for (const r of recs) {
    const keys = fl.members(t, r.rec[0]).map(([k]) => k);
    const ks = new Set(keys);
    if (ks.size !== CHEAT_RECORD_KEYS.size || [...ks].some((k) => !CHEAT_RECORD_KEYS.has(k)) || t[r.param[0]] !== '{') {
      throw new fl.FeatureError('cheats_layout');
    }
  }
  return new Map(recs.map((r) => [r.id, r]));
}

// [span of the inside of "$data" or null, [tokens]] of the typed array object at t[i], which must be a "$content" of
// this kind with nothing but its "$data"
export function _typed(t, i, content) {
  const mem = obj(t, i);
  if ([...mem.keys()].some((k) => k !== '$content' && k !== '$data') || !mem.has('$content') || t.slice(...mem.get('$content')) !== `"${content}"`) {
    throw new fl.FeatureError('cheats_layout');
  }
  return fl.typed_values(t, i);
}

const countOf = (t, sub) => { let n = 0, i = 0; for (;;) { i = t.indexOf(sub, i); if (i < 0) return n; n++; i += sub.length; } };

// Where the 62 cheats and the story marker sit in the unlock lists, after checking the lists:
// [Map id -> [section index, position, state], Map section index -> [span of the states' "$data" inside, [state tokens]]]
export function _unlock_lists(s) {
  const want = new Set([...BY_UNLOCK.keys(), MARKER]);
  const found = new Map(), lists = new Map();
  try {
    s.ents.forEach((e, n) => {
      const t = s.secs[n];
      if (!_UNLOCK_KEYS.some((k) => t.includes(k))) return;
      if (_UNLOCK_KEYS.some((k) => countOf(t, k) !== 1)) throw new fl.FeatureError('cheats_layout');
      const mem = new Map(fl.members(t, fl.walk(t, fl.CODE, fl.key(e[0]))[0]).map(([k, a]) => [k, a]));
      if (!mem.has(K_UNLOCK_IDS) || !mem.has(K_UNLOCK_STATES)) throw new fl.FeatureError('cheats_layout');
      const [, ids] = _typed(t, mem.get(K_UNLOCK_IDS), 'int_array');
      const [span, states] = _typed(t, mem.get(K_UNLOCK_STATES), 'char_array');
      if (ids.length !== states.length) throw new fl.FeatureError('cheats_layout');
      ids.forEach((tok, i) => {
        if (!_INT.test(tok) || !(-0x80000000 <= Number(tok) && Number(tok) <= fl.M32)) throw new fl.FeatureError('cheats_layout');
        const u = Number(tok) >>> 0;                  // the ids as unsigned 32-bit values
        if (want.has(u)) {
          if (found.has(u) || !_BYTE.test(states[i]) || Number(states[i]) > 255) throw new fl.FeatureError('cheats_layout');
          found.set(u, [n, i, Number(states[i])]);
        }
      });
      lists.set(n, [span, states]);
    });
  } catch { throw new fl.FeatureError('cheats_layout'); }
  if (found.size !== want.size) throw new fl.FeatureError('cheats_layout');
  return [found, lists];
}

// [[key, kind, tracker ids, cheats]] in the order the Completion tab lists them
export function _cheat_entries() {
  const cheat = (n, e, u) => ({ name: n, effect: e, unlock: u });
  const out = Object.entries(CHEAT_PAIRS).map(([k, [ids, texts]]) => [k, 'pair', ids, texts.map(([e, u]) => cheat(null, e, u))]);
  for (const [i, c] of CHEATS) out.push([fl.hexid(i), 'single', [i], [cheat(...c)]]);
  out.push(['unmatched', 'unmatched', CHEATS_UNMATCHED_IDS, CHEATS_UNMATCHED.map((c) => cheat(...c))]);
  return out;
}

// what a tracker unlocks, for the log: the cheat's name (or what it does), or null
export function _cheat_of(i) {
  if (BY_TRACKER.has(i)) return BY_TRACKER.get(i)[0];
  return CHEATS.has(i) ? (CHEATS.get(i)[0] || CHEATS.get(i)[1]) : null;
}

export function read_cheats(b) {
  const s = new fl.Save(b);
  const t = s.text(SEC);
  let recs, found, problem;
  try {
    recs = _cheat_records(t); problem = null;
    [found] = _unlock_lists(s);
  } catch (e) {
    if (!(e instanceof fl.FeatureError)) throw e;
    recs = new Map(); found = new Map(); problem = e.code;
  }
  const entries = [], cheats = [];
  if (!problem) {
    for (const [key, kind, ids, cs] of _cheat_entries()) {
      entries.push({ key, kind, ids: ids.map(fl.hexid), of: ids.length, done: ids.filter((i) => recs.get(i).done).length, cheats: cs });
    }
    for (const [name, u, tr, buttons] of cheatdata.CHEATS) {
      const state = found.get(u)[2];
      const [effect, how] = CHEAT_TEXT.get(tr) || [null, null];
      cheats.push({ name, id: fl.hexid(u), tracker: fl.hexid(tr), buttons: [...buttons], effect, condition: how, state,
        unlocked: Boolean(state & UNLOCKED), trackerDone: recs.get(tr).done });
    }
  }
  const marker = found.get(MARKER);
  return {
    feature: 'cheats', set: fl.hexid(CHEAT_SET), records: recs.size, of: CHEAT_RECORDS,
    done: [...recs.values()].filter((r) => r.done).length, entries, problem,
    matched: CHEATS.size + 2 * Object.keys(CHEAT_PAIRS).length, risk: 'tested',
    cheats, unlocked: cheats.filter((c) => c.unlocked).length,
    storyFlag: marker === undefined ? null : { id: fl.hexid(MARKER), state: marker[2], set: Boolean(marker[2] & UNLOCKED) },
  };
}

// [the challenges section's text with these tracker records completed the way the game completes one, the parsed
// section it must then be]; setId: the set they are in
function _complete_set(t, targets, setId) {
  const edits = [];
  for (const r of targets) edits.push([r.done_span[0], r.done_span[1], 'true'], [r.param[0], r.param[1], EMPTY_PARAM]);
  let nw = t;
  for (const [a, z, rep] of edits.sort((x, y) => y[0] - x[0])) nw = nw.slice(0, a) + rep + nw.slice(z);   // from the end
  const expect = loads(t), done = new Set(targets.map((r) => r.id));
  for (const st of expect[fl.CODE][fl.key(SEC)][K_SETS]) {
    if ((parseInt(st[K_SETID].$data, 16) >>> 0) !== setId) continue;
    for (const rec of st[K_LIST]) {
      if (done.has(parseInt(rec[K_ID].$data, 16) >>> 0)) { rec[K_DONE] = true; rec[K_PARAM] = loads(EMPTY_PARAM); }
    }
  }
  return [nw, expect];
}
export const _complete_trackers = (t, targets) => _complete_set(t, targets, CHEAT_SET);

// deep equality of parsed JSON (BigInt and Number compared by value, object key order ignored), Python's ==
export function _same_json(a, b) {
  if (typeof a === 'bigint' || typeof b === 'bigint') return (typeof a === 'number' || typeof a === 'bigint') && (typeof b === 'number' || typeof b === 'bigint') && BigInt(a) === BigInt(b);
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => _same_json(x, b[i]));
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && _same_json(a[k], b[k]));
}

// The rebuilt save must be the same container with every section byte for byte as it was, except the sections in
// expect (Map or object: section index -> parsed section), which must parse to exactly that.
export function _verify(b, out, expect) {
  if (!(expect instanceof Map)) expect = new Map(Object.entries(expect || {}).map(([k, v]) => [Number(k), v]));
  const o = new fl.Save(b), n = new fl.Save(out);
  const table = 16 + 20 * o.ents.length;
  if (o.ents.length !== n.ents.length || o.ents.some((x, i) => x.slice(0, 3).some((v, k) => v !== n.ents[i][k])) || o.gaps.length !== n.gaps.length
    || o.gaps.some((g, i) => g !== n.gaps[i]) || o.tail !== n.tail || o.head.slice(0, 16) !== n.head.slice(0, 16) || o.head.slice(table) !== n.head.slice(table)) {
    throw new fl.FeatureError('verify_failed');
  }
  o.secs.forEach((x, i) => {
    const y = n.secs[i];
    if (expect.has(i) ? !_same_json(loads(y), expect.get(i)) : x !== y) throw new fl.FeatureError('verify_failed');
  });
}

// the cheatdata rows a 'cheats' choice names ('all', or a list of unlock or tracker ids), in cheatdata's order
export function _chosen_cheats(want, t) {
  if (want === 'all') return [...cheatdata.CHEATS];
  if (!Array.isArray(want) || !want.every((x) => typeof x === 'string')) throw new fl.FeatureError('bad_request');
  const pick = new Set();
  let others = null;
  for (const x of want) {
    const m = _HEX8.exec(x);
    if (!m) throw new fl.FeatureError('bad_request');
    const i = parseInt(m[1], 16) >>> 0;
    const c = BY_UNLOCK.get(i) || BY_TRACKER.get(i);
    if (!c) {                                   // a menu challenge or an award: not one of the 62
      others = others || new Set(_records(t).map((r) => r.id));
      throw new fl.FeatureError(others.has(i) ? 'not_editable' : 'unknown_challenge');
    }
    pick.add(c[1]);
  }
  return cheatdata.CHEATS.filter((c) => pick.has(c[1]));
}

// choice: {cheats: 'all' | [unlock or tracker ids], story_flag: bool} -> [new Buffer, log]. Each chosen cheat gets bit 2
// of its unlock state and its tracker completed; with story_flag the story marker gets bit 2 too. The older
// {trackers: 'all' | [tracker ids]} completes the chosen trackers only.
export function apply_cheats(b, choice) {
  if (!choice || typeof choice !== 'object' || Array.isArray(choice)) throw new fl.FeatureError('bad_request');
  const keys = Object.keys(choice);
  if (keys.length === 1 && keys[0] === 'trackers') return _apply_trackers(b, choice.trackers);
  const flag = choice.story_flag ?? false;
  if (!('cheats' in choice) || keys.some((k) => k !== 'cheats' && k !== 'story_flag') || typeof flag !== 'boolean') throw new fl.FeatureError('bad_request');
  const s = new fl.Save(b);
  const t = s.text(SEC);
  const recs = _cheat_records(t);
  const [found, lists] = _unlock_lists(s);
  if (lists.has(s.index(SEC))) throw new fl.FeatureError('cheats_layout');
  const chosen = _chosen_cheats(choice.cheats, t);
  const states = new Map();
  for (const [, u] of chosen) if (!(found.get(u)[2] & UNLOCKED)) states.set(u, [found.get(u)[2], found.get(u)[2] | UNLOCKED]);
  if (flag && !(found.get(MARKER)[2] & UNLOCKED)) states.set(MARKER, [found.get(MARKER)[2], found.get(MARKER)[2] | UNLOCKED]);
  const trackers = chosen.map(([, , tr]) => recs.get(tr)).filter((r) => !r.done).sort((x, y) => x.rec[0] - y.rec[0]);
  if (!states.size && !trackers.length) return [b, []];
  const expect = new Map();                       // section index -> the parsed section it must become
  if (trackers.length) {
    const i = s.index(SEC);
    const [nw, exp] = _complete_trackers(t, trackers);
    s.secs[i] = nw; expect.set(i, exp);
  }
  const per = new Map();
  for (const [u, [old, nw]] of states) {
    const [n, pos] = found.get(u);
    if (!per.has(n)) per.set(n, []);
    per.get(n).push([pos, old, nw]);
  }
  for (const [n, edits] of per) {                 // each list's states re-joined, so a token may change width
    const txt = s.secs[n];
    const [span, toks0] = lists.get(n);
    const toks = [...toks0];
    const doc = loads(txt);
    const dat = doc[fl.CODE][fl.key(s.ents[n][0])][K_UNLOCK_STATES].$data;
    for (const [pos, old, nw] of edits) {
      if (toks[pos] !== String(old) || dat[pos] !== old) throw new fl.FeatureError('verify_failed');
      toks[pos] = String(nw); dat[pos] = nw;
    }
    s.secs[n] = txt.slice(0, span[0]) + toks.join(',') + txt.slice(span[1]);
    expect.set(n, doc);
  }
  const out = s.build();
  _verify(b, out, expect);
  const s2 = new fl.Save(out);                    // read back: the chosen cheats unlocked and complete, the marker as asked
  const recs2 = _cheat_records(s2.text(SEC)), [found2] = _unlock_lists(s2);
  if (chosen.some(([, u, tr]) => !(found2.get(u)[2] & UNLOCKED) || !recs2.get(tr).done)
    || Boolean(found2.get(MARKER)[2] & UNLOCKED) !== Boolean(flag || found.get(MARKER)[2] & UNLOCKED)) throw new fl.FeatureError('verify_failed');
  const log = [], completed = new Set(trackers.map((r) => r.id));
  for (const [name, u, tr] of chosen) {
    const st = states.get(u);
    if (st || completed.has(tr)) {
      log.push({ what: 'cheat', id: fl.hexid(u), tracker: fl.hexid(tr), cheat: name,
        label: (st ? 'Cheat unlocked: ' : 'Cheat tracker completed: ') + name, state: st ? [...st] : null, trackerCompleted: completed.has(tr) });
    }
  }
  if (states.has(MARKER)) log.push({ what: 'story_flag', id: fl.hexid(MARKER), label: 'Cheats usable before the story ends', state: [...states.get(MARKER)] });
  return [out, log];
}

// the older choice {trackers: 'all' | [tracker ids]}: each chosen tracker that isn't complete gets isComplete true and
// the empty parameter; the unlock lists aren't touched
export function _apply_trackers(b, want) {
  const s = new fl.Save(b);
  const t = s.text(SEC);
  const recs = _cheat_records(t);
  let ids;
  if (want === 'all') ids = new Set(CHEAT_IDS);
  else {
    if (!Array.isArray(want) || !want.every((x) => typeof x === 'string')) throw new fl.FeatureError('bad_request');
    ids = new Set();
    let others = null;
    for (const x of want) {
      const m = _HEX8.exec(x);
      if (!m) throw new fl.FeatureError('bad_request');
      const i = parseInt(m[1], 16) >>> 0;
      if (!CHEAT_IDS.has(i)) {
        others = others || new Set(_records(t).map((r) => r.id));
        throw new fl.FeatureError(others.has(i) ? 'not_editable' : 'unknown_challenge');
      }
      ids.add(i);
    }
  }
  const targets = [...ids].map((i) => recs.get(i)).filter((r) => !r.done).sort((x, y) => x.rec[0] - y.rec[0]);
  if (!targets.length) return [b, []];
  const [nw, expect] = _complete_trackers(t, targets);
  // read back: the chosen trackers complete with the empty parameter, everything else exactly as it was
  const done = new Set(targets.map((r) => r.id));
  const after = new Set([...(_cheat_records(nw))].filter(([, r]) => r.done).map(([i]) => i));
  const want2 = new Set([...[...recs].filter(([, r]) => r.done).map(([i]) => i), ...done]);
  if (!_same_json(loads(nw), expect) || after.size !== want2.size || [...after].some((i) => !want2.has(i))) throw new fl.FeatureError('verify_failed');
  s.set_text(SEC, nw);
  const log = targets.map((r) => ({ what: 'cheat', id: fl.hexid(r.id), label: 'Cheat tracker completed', cheat: _cheat_of(r.id) }));
  return [s.build(), log];
}

// ---------------------------------------------------------------- profile awards (the Trophies tab)
export const AWARD_SET = 0x348d4be2;
export const AWARD_COUNT = 54;            // every game-written save holds exactly these 54, one per trophy but the Platinum
// An incomplete award holds the empty parameter or an unmet progress condition in one of the two shapes the game writes
// (a single stat threshold, or an all-of list of them); anything else is refused (award_condition).
const _CONDITIONS = ['{"$type":3423802967,', '{"$type":4011723164,'];

// the profile-award records in text order; layout_changed when the set isn't the 54 unique records or a complete award
// isn't empty, award_condition when an incomplete award carries a condition of an unknown shape
export function _awards(t) {
  const aw = _records(t).filter((r) => r.set === AWARD_SET);
  if (aw.length !== AWARD_COUNT || new Set(aw.map((r) => r.id)).size !== AWARD_COUNT) throw new fl.FeatureError('layout_changed');
  for (const r of aw) {
    const p = t.slice(r.param[0], r.param[1]);
    if (p === EMPTY_PARAM) continue;
    if (r.done) throw new fl.FeatureError('layout_changed');            // a complete award always holds the empty parameter
    if (!_CONDITIONS.some((c) => p.startsWith(c))) throw new fl.FeatureError('award_condition');
  }
  return aw;
}

// {done, of, awards: [{id, done}], problem}: the 54 profile-wide awards. Read only.
export function read_awards(b) {
  let aw;
  try { aw = _awards(new fl.Save(b).text(SEC)); } catch (e) {
    return { done: null, of: AWARD_COUNT, awards: [], problem: e instanceof fl.FeatureError ? e.code : String(e.message || e) };
  }
  return { done: aw.filter((r) => r.done).length, of: AWARD_COUNT, awards: aw.map((r) => ({ id: fl.hexid(r.id), done: r.done })), problem: null };
}

// choice: {awards: 'all' | [hex ids]} -> [new Buffer, log]. Each chosen award that isn't complete gets isComplete true
// and the empty parameter; nothing else changes, and the result is checked section by section.
export function apply_awards(b, choice) {
  if (!choice || typeof choice !== 'object' || Array.isArray(choice) || Object.keys(choice).length !== 1 || !('awards' in choice)) throw new fl.FeatureError('bad_request');
  const want = choice.awards;
  const s = new fl.Save(b);
  const t = s.text(SEC);
  const aw = _awards(t);
  let ids;
  if (want === 'all') ids = new Set(aw.map((r) => r.id));
  else {
    if (!Array.isArray(want) || !want.every((x) => typeof x === 'string')) throw new fl.FeatureError('bad_request');
    ids = new Set();
    for (const x of want) {
      const m = _HEX8.exec(x);
      if (!m) throw new fl.FeatureError('bad_request');
      ids.add(parseInt(m[1], 16) >>> 0);
    }
    const have = new Set(aw.map((r) => r.id));
    if ([...ids].some((i) => !have.has(i))) throw new fl.FeatureError('unknown_challenge');
  }
  const targets = aw.filter((r) => ids.has(r.id) && !r.done).sort((x, y) => x.rec[0] - y.rec[0]);
  if (!targets.length) return [b, []];
  const [nw, expect] = _complete_set(t, targets, AWARD_SET);
  const done = new Set(targets.map((r) => r.id));
  s.set_text(SEC, nw);
  const out = s.build();
  _verify(b, out, new Map([[s.index(SEC), expect]]));
  const after = _awards(new fl.Save(out).text(SEC));     // read back: the chosen ones complete, the others as they were
  const was = new Map(aw.map((r) => [r.id, r.done]));
  if (after.length !== aw.length || after.some((r, i) => r.id !== aw[i].id) || after.some((r) => r.done !== (was.get(r.id) || done.has(r.id)))) {
    throw new fl.FeatureError('verify_failed');
  }
  return [out, targets.map((r) => ({ what: 'award', id: fl.hexid(r.id), label: 'Profile award completed' }))];
}
