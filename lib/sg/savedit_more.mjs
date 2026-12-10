// Port of the rest of NotHGM/save-garage engine/savedit.py (GPL-3.0, with the additional terms in NOTICE): the stats
// name tables, the featured stats and the full stats table for the editor, the stunts of the Completion tab, item_note
// and section(). The stats core is in savedit.mjs, ammo in savedit_ammo.mjs, and apply() with its helpers (the order the
// edits are made in) elsewhere; weapons() and weapon_label() (the weapons each character carries) belong with the guns.
//
// completiondata (the stunt hashes) and gamelabels belong to other parts of the port: they are loaded on first use.
// STUNT_GROUPS needs completiondata, so it is stunt_groups() here; STUNT_GROUP_IDS lists the ids without it.
import { createRequire } from 'node:module';
import * as money from './money.mjs';
import * as savedit from './savedit.mjs';
import * as statnames from './statnames.mjs';
import * as meanings from './meanings.mjs';
import * as hashnames from './hashnames.mjs';
import { pyround } from './teleport.mjs';

const _req = createRequire(import.meta.url);
const completiondata = () => _req('./completiondata.mjs');
const gamelabels = () => _req('./gamelabels.mjs');
const { joaat, stat_rows, money_bases, is_protected, _same, MONEY_GROUP, SaveError } = savedit;

const _BASE_NAMES = new Map(statnames.BASE_NAMES.map((n) => [joaat(n), n]));
const _QUAL_NAMES = new Map(statnames.QUALIFIER_NAMES.map((n) => [joaat(n), n]));
const _OWNER_NAMES = new Map(statnames.OWNER_NAMES.map((n) => [joaat(n), n]));

// Readable names for the three name tables (null where unknown) and which of them are inferred
export function table_names(tables) {
  const base = tables.base.map((h) => _BASE_NAMES.get(h) || statnames.INFERRED_BASE.get(h) || null);
  const qual = tables.qual.map((h) => _QUAL_NAMES.get(h) || statnames.INFERRED_QUALIFIER.get(h) || null);
  const owner = tables.owner.map((h, i) => statnames.OWNER_LABELS.get(i) || _OWNER_NAMES.get(h) || null);
  const inferred = {
    base: tables.base.map((h, i) => [h, i]).filter(([h]) => !_BASE_NAMES.has(h) && statnames.INFERRED_BASE.has(h)).map(([, i]) => i),
    qual: tables.qual.map((h, i) => [h, i]).filter(([h]) => !_QUAL_NAMES.has(h) && statnames.INFERRED_QUALIFIER.has(h)).map(([, i]) => i),
  };
  return { base, qual, owner, inferred };
}

// A log line per character whose inventory the edit took past money.ITEM_MAX and past what it had before (experimental).
// before, after: money.item_counts() of the save before and after.
export function item_note(before, after) {
  const out = [];
  [['lucia', 'Lucia'], ['jason', 'Jason']].forEach(([who, name], nth) => {
    const n0 = before[nth] ?? null, n1 = after[nth] ?? null;
    if (n0 !== null && n1 !== null && n1 > Math.max(n0, money.ITEM_MAX)) {
      out.push({ what: 'items', step: 'item_headroom', character: who, from: n0, to: n1, experimental: true,
        label: `Inventory slots (${name}), past the ${Math.max(n0, money.ITEM_MAX).toLocaleString('en-US')} a PS5 save is known to have loaded (experimental)` });
    }
  });
  return out;
}

// One section's text (latin1 string) of a save
export function section(b, secHash) {
  const { ents, secs } = money._load(b);
  return secs[money._sec(ents, secHash)];
}

// ---------------------------------------------------------------- featured stats for the editor UI
// Spec: {id, category, label, help, risk, unit, base, qual, owners}
const Spec = (id, category, label, help, risk, unit, base, qual, owners) => ({ id, category, label, help, risk, unit, base, qual, owners });
export const LUCIA_JASON = [0, 1, 2];
export const STARS = (n) => `${n} star${n === 1 ? '' : 's'}`;
export const TROPHY_NOTE = '';
export const OVERPOWERS = 0xdef0d42f, BUFFS = 0x53f5b035;    // shown in the game as OVERPOWERS and BUFFS (names not cracked yet)
const LJ = LUCIA_JASON;
const _FEATURED = [
  Spec('overall_pct', 'progress', '100% completion', 'Overall completion, shown in the game as 100% COMPLETION. Changing it does not unlock anything.', 'caution', 'percent', 'totalprogressmade', 0, [0]),
  Spec('story_pct', 'progress', 'Story completion', 'The story part of 100% completion. Changing it does not unlock or skip missions.', 'caution', 'percent', 'totalprogressmade', 'story', [0]),
  Spec('styles_pct', 'progress', 'Styles completion', 'The styles part of 100% completion.', 'caution', 'percent', 'totalprogressmade', 'styles', [0]),
  Spec('side_tasks', 'progress', 'Side tasks completed', 'Side tasks finished.', 'caution', 'count', 'sidetaskscompleted', 0, LJ),
  Spec('overpowers_health', 'skills', 'Health overpowers', 'Shown in the game as HEALTH OVERPOWERS. Tested on PS5: the game keeps an edited value.', 'tested', 'count', OVERPOWERS, 'health', LJ),
  Spec('overpowers_stamina', 'skills', 'Stamina overpowers', 'Shown in the game as STAMINA OVERPOWERS. Tested on PS5: the game keeps an edited value.', 'tested', 'count', OVERPOWERS, 'stamina', LJ),
  Spec('overpowers_focus', 'skills', 'Focus overpowers', 'Shown in the game as FOCUS OVERPOWERS.', 'caution', 'count', OVERPOWERS, 'focus', LJ),
  Spec('buffs_health', 'skills', 'Health buffs', 'Shown in the game as HEALTH BUFFS. Tested on PS5: the game keeps an edited value.', 'tested', 'count', BUFFS, 'health', LJ),
  Spec('buffs_stamina', 'skills', 'Stamina buffs', 'Shown in the game as STAMINA BUFFS. Tested on PS5: the game keeps an edited value.', 'tested', 'count', BUFFS, 'stamina', LJ),
  Spec('buffs_focus', 'skills', 'Focus buffs', 'Shown in the game as FOCUS BUFFS.', 'caution', 'count', BUFFS, 'focus', LJ),
  Spec('workouts', 'skills', 'Workouts completed', 'Gym workouts finished. Tested on PS5: the game keeps an edited value and counts on from it.', 'tested', 'count', 'numworkoutscompleted', 0, LJ),
  Spec('meditations', 'skills', 'Meditations', 'Meditation sessions. Tested on PS5: the game keeps an edited value.', 'tested', 'count', 'totalmeditations', 0, LJ),
  Spec('time_played', 'time', 'Time played', 'Shown in the game as TIME PLAYED. The total is Lucia plus Jason.', 'caution', 'ms', 'totalplayingtimems', 0, LJ),
  Spec('time_onfoot', 'time', 'Time on foot', 'Time spent out of vehicles.', 'caution', 'ms', 'time', 'travelledfoot', LJ),
  Spec('time_invehicle', 'time', 'Time in vehicles', 'Time spent in any vehicle.', 'caution', 'ms', 'time', 'invehicle', LJ),
  Spec('dist_total', 'time', 'Distance travelled', 'All distance, on foot and in vehicles. The game-wide figure includes vehicles; the per-character ones are on foot.', 'caution', 'distance', 'dist', 'travelled', LJ),
  Spec('dist_onfoot', 'time', 'Distance on foot', 'Distance covered out of vehicles.', 'caution', 'distance', 'dist', 'travelledfoot', LJ),
  Spec('dist_invehicle', 'time', 'Distance in vehicles', 'Distance covered in any vehicle.', 'caution', 'distance', 'dist', 'invehicle', LJ),
  ...[['walking', 'walking'], ['jogging', 'jogging'], ['running', 'running'], ['sprinting', 'sprinting'],
    ['swimming', 'swimming'], ['underwater', 'underwater'], ['aircraft', 'flying'], ['watercraft', 'on boats'],
    ['stealth', 'in stealth'], ['cover', 'in cover'], ['parachute', 'parachuting'], ['dancing', 'dancing']]
    .map(([q, label]) => Spec('time_' + q, 'time', 'Time spent ' + label, 'Recorded time for this activity.', 'caution', 'ms', 'time', q, LJ)),
  ...[['buckme', 'Earned through BuckMe'], ['tasks', 'Earned from tasks'], ['robberies', 'Earned from robberies'],
    ['safe', 'Taken from safes'], ['till', 'Taken from tills'], ['pickups', 'Picked up']]
    .map(([q, label]) => Spec('earned_' + q, 'earnings', label, 'A record of money earned. It does not add money: use the Money tab for that.', 'tested', 'money', 0xd5188146, q, LJ)),
  Spec('times_wanted', 'wanted', 'Times wanted', 'Shown in the game as TIMES WANTED.', 'caution', 'count', 'reachedwantedlevel', 'level1', LJ),
  Spec('stars_gained', 'wanted', 'Wanted stars gained', 'Shown in the game as TOTAL WANTED STARS GAINED.', 'caution', 'count', 'reachedwantedlevel', 'any', LJ),
  Spec('stars_lost', 'wanted', 'Wanted stars lost', 'Shown in the game as WANTED STARS LOST.', 'caution', 'count', 'evadedwantedlevel', 'any', LJ),
  ...[1, 2, 3, 4, 5, 6].map((n) => Spec(`evaded_l${n}`, 'wanted', `${n}-star wanted levels evaded`, 'How often you got away at this wanted level.', 'caution', 'count', 'evadedwantedlevel', `level${n}`, LJ)),
  Spec('wanted_time_any', 'wanted', 'Time wanted', 'Total time with a wanted level.', 'caution', 'ms', 'timeinwantedlevel', 'any', LJ),
  ...[1, 2, 3, 4, 5, 6].map((n) => Spec(`wanted_time_l${n}`, 'wanted', 'Time at ' + STARS(n), 'Total time spent at this wanted level.', 'caution', 'ms', 'timeinwantedlevel', `level${n}`, LJ)),
  Spec('weapon_kills', 'records', 'Weapon kills', 'Shown in the game as WEAPON KILLS.', 'caution', 'count', 'kills', 'armed', LJ),
  Spec('runover_kills', 'records', 'Hit and run kills', 'Shown in the game as HIT & RUN KILLS.', 'caution', 'count', 'kills', 'runover', LJ),
  Spec('driveby_kills', 'records', 'Drive-by kills', 'Shown in the game as DRIVE-BY KILLS.', 'caution', 'count', 'kills', 'driveby', LJ),
  Spec('vehicleweapon_kills', 'records', 'Weaponized vehicle kills', 'Shown in the game as WEAPONIZED VEHICLE KILLS.', 'caution', 'count', 'kills', 'vehicleweapon', LJ),
  Spec('kills', 'records', 'Kills, all kinds', 'Every kill together.', 'caution', 'count', 'kills', 0, LJ),
  Spec('headshots', 'records', 'Headshots', 'Combat record.', 'caution', 'count', 'headshots', 0, LJ),
  Spec('shots', 'records', 'Shots fired', 'Shown in the game as SHOTS FIRED.', 'caution', 'count', 'numused', 'ammo', LJ),
  Spec('deaths', 'records', 'Deaths', 'Shown in the game as TOTAL DEATHS.', 'caution', 'count', 'deaths', 0, LJ),
  Spec('busted', 'records', 'Times busted', 'How often you were arrested.', 'caution', 'count', 'busted', 0, LJ),
  Spec('stolen', 'records', 'Vehicles stolen', 'Shown in the game as VEHICLES STOLEN.', 'caution', 'count', 'stolen', 'vehicle', LJ),
  Spec('stolen_slimjim', 'records', 'Vehicles stolen with a slim jim', 'Shown in the game as VEHICLES STOLEN WITH SLIM JIM.', 'caution', 'count', 'stolenvehiclesbymethod', 'slimjim', LJ),
  Spec('stolen_window', 'records', 'Vehicles stolen by breaking in', 'Shown in the game as VEHICLES STOLEN BY BREAKING IN.', 'caution', 'count', 'stolenvehiclesbymethod', 'smashedwindow', LJ),
  Spec('carjackings', 'records', 'Carjackings', 'Vehicle record.', 'caution', 'count', 'carjackings', 0, LJ),
  Spec('holdups', 'records', 'Holdups', 'Store holdups.', 'caution', 'count', 'holdups', 0, LJ),
  Spec('fish', 'records', 'Fish caught', 'Shown in the game as FISH CAUGHT.', 'caution', 'count', 'totalcaught', 'fish', LJ),
  Spec('photo_animal', 'records', 'Animals photographed', 'Wildlife photos taken.', 'caution', 'count', 'photographed', 'animal', LJ),
  Spec('rentals', 'records', 'Vehicles rented', 'Shown in the game as VEHICLES RENTED.', 'caution', 'count', 'numpurchased', 'rentals', LJ),
  Spec('taxis', 'records', 'Taxi rides', 'Taxis paid for.', 'caution', 'count', 'numpurchased', 'taxis', LJ),
  Spec('masks', 'records', 'Masks equipped', 'Shown in the game as MASKS EQUIPPED.', 'caution', 'count', 'numtimesused', 'masks', LJ),
  Spec('armor', 'records', 'Armor equipped', 'Shown in the game as ARMOR EQUIPPED.', 'caution', 'count', 'numtimesused', 'armor', LJ),
  Spec('fenced_packages', 'records', 'Packages fenced', 'Items sold to fences.', 'caution', 'count', 'fenced', 'packages', LJ),
  Spec('fenced_doubloons', 'records', 'Doubloons fenced', 'Items sold to fences.', 'caution', 'count', 'fenced', 'doubloons', LJ),
  Spec('fenced_meteorites', 'records', 'Meteorites fenced', 'Items sold to fences.', 'caution', 'count', 'fenced', 'meteorites', LJ),
  Spec('stunts_total', 'trophies', 'Stunt completions, repeats included', 'Counts a stunt again each time you redo it. The game shows unique stunts, from the completion percentage.', 'danger', 'count', 'stuntscompleted', 'totalstunts', [0]),
  Spec('stunt_jumps', 'trophies', 'Stunt jumps', 'Stunt jumps completed.', 'danger', 'count', 'stuntscompleted', 'stuntjumps', [0]),
  Spec('base_jumps', 'trophies', 'Base jumps', 'Base jumps completed.', 'danger', 'count', 'stuntscompleted', 'basejumps', [0]),
  Spec('knife_flights', 'trophies', 'Knife flights', 'Knife flights completed.', 'danger', 'count', 'stuntscompleted', 'knifeflights', [0]),
  Spec('under_bridges', 'trophies', 'Under the bridge', 'Under-the-bridge flights completed.', 'danger', 'count', 'stuntscompleted', 'underthebridge', [0]),
  Spec('challenges', 'trophies', 'Challenges completed', 'All challenges together.', 'danger', 'count', 'challengescompleted', 0, [0]),
  Spec('discoverables', 'trophies', 'Discoverables found', 'Places and things discovered.', 'danger', 'count', 'discoverablesfound', 0, [0]),
  Spec('collectibles', 'trophies', 'Collectibles collected', 'The collectibles counter.', 'danger', 'count', 'numcollected', 'collectibles', [0]),
  Spec('collectible_cards', 'trophies', 'Collectible cards', 'Cards collected.', 'danger', 'count', 'numcollected', 'collectiblecards', [0]),
  Spec('collectible_sets', 'trophies', 'Complete collectible sets', 'Finished collectible sets.', 'danger', 'count', 'numcollected', 'allsets', [0]),
  Spec('vaults', 'trophies', 'Vaults robbed', 'Shown in the game as VAULTS ROBBED.', 'danger', 'count', 'robbedvaults', 0, [0]),
  ...[['metaldetector', 'Metal detector'], ['binoculars', 'Binoculars'], ['flashlight', 'Flashlight'], ['masks', 'Masks'], ['headphones', 'Headphones']]
    .map(([q, label]) => Spec('gadget_' + q, 'gadgets', label, 'Marks the gadget as obtained. It may not put the gadget in your inventory.',
      ['headphones', 'metaldetector', 'masks'].includes(q) ? 'tested' : 'caution', 'flag', 'acquired', q, [0, 1, 2])),
];

export const _h = (x) => (typeof x === 'string' ? joaat(x) : x);

// Stats a PS5 kept after loading an edited save (24-25 Nov 2026)
export const TESTED_ON_PS5 = new Set([
  'overall_pct', 'side_tasks', 'overpowers_health', 'overpowers_stamina', 'overpowers_focus', 'buffs_health', 'buffs_stamina',
  'buffs_focus', 'workouts', 'meditations', 'time_played', 'earned_buckme', 'earned_pickups', 'earned_robberies', 'earned_safe',
  'earned_till', 'times_wanted', 'stars_gained', 'stars_lost', 'evaded_l1', 'evaded_l2', 'evaded_l3', 'evaded_l4', 'evaded_l5',
  'evaded_l6', 'weapon_kills', 'runover_kills', 'driveby_kills', 'vehicleweapon_kills', 'kills', 'headshots', 'shots', 'deaths',
  'busted', 'stolen', 'stolen_slimjim', 'stolen_window', 'carjackings', 'holdups', 'fish', 'photo_animal', 'rentals', 'taxis',
  'masks', 'armor', 'fenced_packages', 'fenced_doubloons', 'fenced_meteorites', 'stunts_total', 'stunt_jumps', 'base_jumps',
  'knife_flights', 'under_bridges', 'challenges', 'discoverables', 'collectibles', 'collectible_cards', 'collectible_sets', 'vaults',
  'gadget_metaldetector', 'gadget_masks', 'gadget_headphones',
  'buffs_focus', 'overpowers_focus', 'earned_tasks', 'wanted_time_l6']);
export const EXTRA_HELP = {
  overall_pct: 'The game shows the value you set; it is not counted again on load.',
  challenges: 'It also changes CHALLENGES COMPLETED on the 100% checklist.',
  stunts_total: 'The 100% checklist reads a separate count of unique stunts, so this does not change it.',
  stunt_jumps: 'The 100% checklist reads a separate count of unique stunts, so this does not change it.',
};
export const FEATURED = _FEATURED.map((s) => (!TESTED_ON_PS5.has(s.id) ? s : { ...s, risk: 'tested',
  help: [s.help.includes('Tested on PS5') ? s.help : s.help + ' Tested on PS5: the game keeps an edited value.', EXTRA_HELP[s.id] || '']
    .filter((x) => x).join(' ') }));

// The most each featured stat should be set to. Raw units: milliseconds, metres, dollars or a count.
export const HOUR = 3600000, KM = 1000;
export const DEFAULT_MAX = { percent: 100, ms: 596 * HOUR, distance: 99999 * KM, money: 99999999, count: 99999 };
export const SPEC_MAX = {
  side_tasks: [100, 'the number of optional tasks in the game'],
  overpowers_health: [999, ''], overpowers_stamina: [999, ''], overpowers_focus: [999, ''],
  buffs_health: [9999, ''], buffs_stamina: [9999, ''], buffs_focus: [9999, ''],
  workouts: [9999, ''], meditations: [999, ''],
  shots: [9999999, ''], deaths: [9999, ''], busted: [9999, ''],
  carjackings: [9999, ''], holdups: [9999, ''], fish: [9999, ''], photo_animal: [9999, ''], rentals: [9999, ''],
  taxis: [9999, ''], masks: [9999, ''], armor: [9999, ''],
  fenced_packages: [999, ''], fenced_doubloons: [999, ''], fenced_meteorites: [999, ''],
  stunts_total: [397, 'the number of stunts in the game'],
  stunt_jumps: [130, 'the number of stunt jumps in the game'],
  base_jumps: [25, 'the number of base jumps in the game'],
  knife_flights: [40, 'the number of knife flights in the game'],
  under_bridges: [202, 'the number of under-the-bridge flights in the game'],
  challenges: [80, 'the number of challenges in the game'],
  discoverables: [999, ''], collectibles: [999, ''],
  collectible_cards: [480, 'the number of cards in the game'],
  collectible_sets: [18, 'the number of card sets in the game'],
  vaults: [8, 'the number of bank vaults in the game'],
};

const _add = (a, b) => (typeof a === 'bigint' || typeof b === 'bigint' ? BigInt(a) + BigInt(b) : a + b);

// Featured stats present in this save, with the exact rows to edit -> [{id, category, label, help, risk, unit,
// autoTotal, entries: [{owner, group, row, base, qual, type, value}], max, maxWhy}]
export function featured(secTxt) {
  const [groups, tables] = stat_rows(secTxt);
  const prot = money_bases(tables.base);
  const bidx = new Map(), qidx = new Map();
  tables.base.forEach((h, i) => bidx.set(h, i));          // the last index of a hash, as Python's dict comprehension
  tables.qual.forEach((h, i) => qidx.set(h, i));
  const where = new Map();
  for (const [g, G] of Object.entries(groups)) {
    for (let r = 0; r < G.value.length; r++) where.set(`${G.base[r]},${G.qual[r]},${G.owner[r]}`, [g, r]);
  }
  const out = [];
  for (const spec of FEATURED) {
    const b = bidx.get(_h(spec.base)), q = qidx.get(_h(spec.qual));
    if (b === undefined || q === undefined) continue;
    const entries = [];
    for (const o of spec.owners) {
      const loc = where.get(`${b},${q},${o}`);
      if (!loc) continue;
      const [g, r] = loc, G = groups[g];
      if (is_protected(g, b, prot)) continue;
      entries.push({ owner: o, group: g, row: r, base: b, qual: q, type: G.type, value: G.value[r] });
    }
    if (!entries.length) continue;
    const vals = new Map(entries.map((e) => [e.owner, e.value]));
    const auto = entries[0].type !== 'bool' && [0, 1, 2].every((o) => vals.has(o))
      && _same(entries[0].type, vals.get(0), _add(vals.get(1), vals.get(2)));
    const [cap, why] = SPEC_MAX[spec.id] || [DEFAULT_MAX[spec.unit] ?? null, ''];
    out.push({ id: spec.id, category: spec.category, label: spec.label, help: spec.help, risk: spec.risk,
      unit: spec.unit, autoTotal: Boolean(auto), entries, max: cap, maxWhy: why });
  }
  return out;
}

// Every stat row (compact columns) with readable names, for the full stats browser -> {groups: [{key, type, base, qual,
// owner, value}], names: {base, qual, owner, inferred, qual_labels, owner_labels, base_meanings, meaning}, labels:
// {'group:row': text}, means: {'group:row': {kind, text}}, protected: {group: [base indexes]}}
export function stats_table(secTxt) {
  const [groups, tables] = stat_rows(secTxt);
  const A = tables.base, Q = tables.qual, O = tables.owner;
  const GL = gamelabels();
  const labels = {};
  for (const [g, G] of Object.entries(groups)) {
    for (let r = 0; r < G.value.length; r++) {
      const lab = GL.GAME_LABELS.get([A[G.base[r]], Q[G.qual[r]], O[G.owner[r]]]);
      if (lab) labels[`${g}:${r}`] = lab;
    }
  }
  const names = table_names(tables);
  names.qual_labels = {};
  Q.forEach((h, i) => { if (GL.QUALIFIER_LABELS.has(h)) names.qual_labels[i] = GL.QUALIFIER_LABELS.get(h); });
  names.owner_labels = {};
  O.forEach((h, i) => { if (i > 2 && GL.OWNER_LABELS.has(h)) names.owner_labels[i] = GL.OWNER_LABELS.get(h); });
  // keys whose real name is unknown: what they hold, worked out from the saves (the UI marks these as descriptions)
  names.base_meanings = {};
  A.forEach((h, i) => { if (names.base[i] === null && meanings.BASE.has(h)) names.base_meanings[i] = meanings.BASE.get(h); });
  const qm = {}, om = {};
  Q.forEach((h, i) => { if (names.qual[i] === null && !(i in names.qual_labels) && meanings.QUALIFIER.has(h)) qm[i] = meanings.QUALIFIER.get(h); });
  O.forEach((h, i) => { if (names.owner[i] === null && !(i in names.owner_labels) && meanings.OWNER.has(h)) om[i] = meanings.OWNER.get(h); });
  Object.assign(names.qual_labels, qm);
  Object.assign(names.owner_labels, om);
  const ints = (o) => Object.keys(o).map(Number).sort((a, b) => a - b);
  names.meaning = { base: ints(names.base_meanings), qual: ints(qm), owner: ints(om) };
  // values that are IDs of something with a known name (favourite vehicle or station, gang item, biggest fish, ...)
  const means = {};
  for (const [g, G] of Object.entries(groups)) {
    if (!['u32', 'int32', 'int64'].includes(G.type)) continue;
    G.value.forEach((v, r) => { const m = hashnames.lookup(v); if (m) means[`${g}:${r}`] = m; });
  }
  return { groups: Object.entries(groups).filter(([, G]) => G.value.length)
    .map(([g, G]) => ({ key: g, type: G.type, base: G.base, qual: G.qual, owner: G.owner, value: G.value })),
  names, labels, means, protected: { [MONEY_GROUP]: [...money_bases(A)] } };
}

// ---------------------------------------------------------------- stunts (Completion tab)
// [id, label, stunt hashes, unique-counter qualifiers with the game's total for each, game total]
export const STUNT_GROUP_IDS = ['jumps', 'base', 'bridges'];
let _STUNT_GROUPS = null;
const _list = (x) => (x instanceof Map ? [...x.keys()] : Array.isArray(x) || x instanceof Set ? [...x] : Object.keys(x).map(Number));
export function stunt_groups() {
  if (!_STUNT_GROUPS) {
    const cd = completiondata();
    _STUNT_GROUPS = [
      ['jumps', 'Stunt jumps', _list(cd.STUNT_JUMPS), [['stuntjumps', 130]], 130],
      ['base', 'Base jumps', _list(cd.BASE_JUMPS), [['basejumps', 25]], 25],
      ['bridges', 'Under the bridge and knife flights', _list(cd.BRIDGES_AND_KNIFE_FLIGHTS), [['underthebridge', 202], ['knifeflights', 40]], 242],
    ];
  }
  return _STUNT_GROUPS;
}
export const STUNTS_FOR_100 = 300;            // the 100% checklist asks for any 300 of the game's 397 stunts
export const COMPLETION_PARTS = ['compendium', 'discovery', 'challenges', 'gyms', 'activities', 'robberies', 'fencing', 'activities2', 'hoops',
  'vehicles', 'collectibles', 'tasks', 'gangs', 'sidemissions'];
export const COMPLETION_KEYS = [...COMPLETION_PARTS, 'stuntDiscovery', 'cheats', 'missedEvents', 'awards', 'storyFixes', 'hideoutWatches', 'heistPrep'];
// Discovery section categories for each stunt type (their found bits mirror numfound.<type> in every game save)
export const STUNT_DISCOVERY = { jumps: 0x07b59c95, base: 0xec841e35, bridges: 0x0f25b442, knife: 0xc8c1866f };
export const STUNT_DISCOVERY_IDS = { jumps: ['jumps'], base: ['base'], bridges: ['bridges', 'knife'] };
// Progress > Stunts per county: uniquestuntscompleted.<kind><county>countylocations (and, for stunt jumps,
// stuntjumpchallengescompleted.<same>), set only when every stunt of the kind is done
export const STUNT_COUNTIES = {
  stuntjumps: ['stuntjump', { vicedale: 55, mariana: 17, leonard: 13, lummox: 16, kelly: 29 }],
  underthebridge: ['underthebridge', { vicedale: 67, mariana: 35, leonard: 32, lummox: 17, kelly: 51 }],
};
// stunt_edits options, each off unless asked for (true): challenges (the stunt jumps done with their challenge,
// completionstate 3), basePar (the base jumps done under par time; experimental)
export const STUNT_OPTIONS = ['challenges', 'basePar'];
export const STUNT_EXTRA_OPTION = { jumps: 'challenges', base: 'basePar' };

export function _stunt_index(secTxt) {
  const [groups, tables] = stat_rows(secTxt);
  const A = tables.base, Q = tables.qual, O = tables.owner;
  const where = new Map();
  for (const [g, G] of Object.entries(groups)) {
    for (let r = 0; r < G.value.length; r++) {
      where.set(`${A[G.base[r]]},${Q[G.qual[r]]},${O[G.owner[r]]}`, { group: g, row: r, base: G.base[r], qual: G.qual[r],
        owner: G.owner[r], type: G.type, value: G.value[r] });
    }
  }
  const o0 = O[0];
  return (base, qual) => where.get(`${_h(base)},${_h(qual)},${o0}`) || null;
}

const hex8 = (h) => (h >>> 0).toString(16).padStart(8, '0');

// How many stunts of each type are done -> {groups: [{id, label, count, gameTotal, done, doneExtra, doneKeys}],
// uniqueTotal, pct, for100}
export function stunts(secTxt) {
  const ref = _stunt_index(secTxt);
  const out = [];
  for (const [gid, label, hashes, , gameTotal] of stunt_groups()) {
    const rows = hashes.map((h) => [h, ref('completionstate', h)]);
    const states = rows.map(([, s]) => s).filter((s) => s);
    out.push({ id: gid, label, count: states.length, gameTotal,
      done: states.filter((s) => s.value).length,
      doneExtra: states.filter((s) => Number(s.value) & 2).length,
      doneKeys: rows.filter(([, s]) => s && s.value).map(([h]) => hex8(h)) });
  }
  const pct = ref('totalprogressmade', 'totalstunts');
  const unique = ref('uniquestuntscompleted', 'totalstunts');
  return { groups: out, uniqueTotal: unique ? unique.value : null, pct: pct ? pct.value : null, for100: STUNTS_FOR_100 };
}

// Share n done stunts between counters in proportion to the game's totals
export function _split(n, totals) {
  if (totals.length === 1) return [n];
  const whole = totals.reduce((a, b) => a + b, 0);
  if (n === whole) return [...totals];
  const parts = totals.map((t) => Math.floor((n * t) / whole));
  parts[0] += n - parts.reduce((a, b) => a + b, 0);
  return parts;
}

// Stat edits that mark every stunt of the given types (ids) found and completed, with the game's counters to match.
// options: any of STUNT_OPTIONS set to true. Another key, or a value that isn't a boolean, is bad_request.
// -> [{group, row, base, qual, owner, value, newValue, label}]
export function stunt_edits(secTxt, ids, options = null) {
  const opts = options === null || options === undefined ? {} : options;
  if (!opts || typeof opts !== 'object' || Array.isArray(opts) || Object.keys(opts).some((k) => !STUNT_OPTIONS.includes(k))
      || Object.values(opts).some((v) => typeof v !== 'boolean')) {
    throw new SaveError('bad_request');
  }
  const want = new Set(ids);
  const ref = _stunt_index(secTxt);
  const edits = new Map();
  const put = (r, nv, label) => {
    if (r && !_same(r.type, r.value, nv)) {
      edits.set(`${r.group},${r.row}`, { group: r.group, row: r.row, base: r.base, qual: r.qual, owner: r.owner, value: r.value, newValue: nv, label });
    }
  };
  const now = (r) => {                             // a row's value with the edits so far
    const e = r ? edits.get(`${r.group},${r.row}`) : null;
    return e ? e.newValue : r ? r.value : null;
  };
  const uniqueNow = {};
  for (const [gid, label, hashes, counters] of stunt_groups()) {
    const rows = hashes.map((h) => [h, ref('found', h), ref('completionstate', h), ref('numtimescompleted', h)]).filter((x) => x[2]);
    if (want.has(gid)) {
      const extra = opts[STUNT_EXTRA_OPTION[gid]] === true;
      for (const [h, found, state, times] of rows) {
        put(found, true, label + ': found');
        if (extra) {
          put(state, Number(state.value) | 3, label + (gid === 'jumps' ? ': completed with its challenge' : ': completed under par time'));
          if (gid === 'base') put(ref('partimecompleted', h), true, label + ': par time beaten');
        } else if (!state.value) {
          put(state, 1, label + ': completed');
        }
        if (times && !times.value) put(times, 1, label + ': times completed');
      }
      const share = _split(rows.length, counters.map(([, t]) => t));
      counters.forEach(([q], i) => { uniqueNow[q] = share[i]; });
      if (gid === 'jumps' && extra) {
        const done = rows.filter(([, , state]) => Number(now(state)) & 2).length;
        put(ref('stuntjumpchallengescompleted', 'stuntjumps'), done, 'Stunt jump challenges completed');
        if (done === counters[0][1]) {
          const [kind, totals] = STUNT_COUNTIES.stuntjumps;
          for (const [c, n] of Object.entries(totals)) {
            put(ref('stuntjumpchallengescompleted', `${kind}${c}countylocations`), n, `Stunt jump challenges completed: ${c} county`);
          }
        }
      }
      if (gid === 'base' && extra) {
        const par = rows.filter(([h]) => now(ref('partimecompleted', h)) === true).length;
        put(ref('partimescompleted', 'basejumps'), par, 'Base jumps under par time');
      }
    } else {
      for (const [q] of counters) {
        const r = ref('uniquestuntscompleted', q);
        uniqueNow[q] = r ? r.value : 0;
      }
    }
  }
  for (const [gid, , , counters] of stunt_groups()) {
    if (!want.has(gid)) continue;
    for (const [q, total] of counters) {
      put(ref('uniquestuntscompleted', q), uniqueNow[q], 'Unique stunts completed: ' + q);
      put(ref('numfound', q), uniqueNow[q], 'Stunts discovered: ' + q);
      const r = ref('stuntscompleted', q);
      if (r) put(r, Math.max(Number(r.value), uniqueNow[q]), 'Stunts completed, repeats included: ' + q);
      if (q in STUNT_COUNTIES && uniqueNow[q] === total) {
        const [kind, totals] = STUNT_COUNTIES[q];
        for (const [c, n] of Object.entries(totals)) {
          put(ref('uniquestuntscompleted', `${kind}${c}countylocations`), n, `Unique stunts completed: ${q}, ${c} county`);
        }
      }
    }
  }
  const totalUnique = Object.values(uniqueNow).reduce((a, b) => a + Number(b), 0);
  put(ref('uniquestuntscompleted', 'totalstunts'), totalUnique, 'Unique stunts completed');
  const r = ref('stuntscompleted', 'totalstunts');
  if (r) put(r, Math.max(Number(r.value), totalUnique), 'Stunts completed, repeats included');
  const pct = ref('totalprogressmade', 'totalstunts');
  if (pct) put(pct, pyround(Math.min(100.0, (totalUnique * 100.0) / STUNTS_FOR_100), 6), 'Stunts, part of 100% completion');
  return [...edits.values()];
}

export const BAD = 'bad_request';
