// Port of the ammo, weapons and featured-stats parts of NotHGM/save-garage engine/savedit.py (GPL-3.0, with the
// additional terms in NOTICE). The stats core is in savedit.mjs; names, the stats table, stunts and the section browser
// in savedit_more.mjs.
//
// Ammo: every ammo type a character carries is one main-list row of the inventory section (d3f59a5e) at slotid_ammo,
// ItemIds ammo_<type>, Quantities the round count. ammo(secTxt) lists them for inventory 0 (Lucia) and 1 (Jason);
// _apply_ammo(secTxt, changes) sets quantities in place, each checked against the value it replaces.
// weapons(secTxt): each protagonist's weapons list (read only). featured(statsTxt): the featured stats with the exact
// rows to edit, as the Stats tab shows them.
import * as fl from './featurelib.mjs';     // first: featurelib -> money -> savedit is the order the cycle allows
import * as itemnames from './itemnames.mjs';
import * as money from './money.mjs';
import * as savedit from './savedit.mjs';
import { loads, pint, u32 } from './py.mjs';

const M32 = savedit.M32;
const joaat = money.joaat;
const SaveError = savedit.SaveError;
const _arr = money._data;

// ---------------------------------------------------------------- ammo
export const AMMO_TYPES = ['pistol', 'revolver', 'smg', 'rifle', 'shotgun', 'sniper', 'marksman', 'mg', 'minigun', 'sporting',
  'thrown_grenade', 'thrown_bomb', 'launched_rpg',
  // 1.55.0: the grenade launcher, flare gun and Coil Shocker, and the Molotov and Flash Grenade (their ids are ammo_<type>,
  // the item database's names; game-written saves hold each at slotid_ammo under the character)
  'launched_grenade', 'special_flare', 'special_stun', 'molotov', 'thrown_flashbang'];
// item hash -> ammo type (keyed by the decimal hash: AMMO_ITEMS[h], .get(h), .has(h))
export const AMMO_ITEMS = itemnames.pydict(Object.fromEntries(AMMO_TYPES.map((t) => [joaat('ammo_' + t), t])));
AMMO_ITEMS[0x785b097b] = 'speargun';          // ammo_launched_spear (the item database's name); 'speargun' since 1.4x
// ammo type -> item hash
export const AMMO_HASH = Object.fromEntries(Object.entries(AMMO_ITEMS).map(([h, t]) => [t, Number(h)]));
// the game's text for the ammo types itemnames has no label for (the item database's name labels)
export const _AMMO_TEXT = { launched_grenade: 'Grenade launcher ammo', special_flare: 'Flare gun ammo', special_stun: 'Coil Shocker charge',
  molotov: 'Molotov', thrown_flashbang: 'Flash grenade' };

const isUpper = (s) => s !== s.toLowerCase() && s === s.toUpperCase();
const isLower = (s) => s !== s.toUpperCase() && s === s.toLowerCase();
// 'Assault Rifle Ammo' -> 'Assault rifle ammo'. Words in capitals, such as SMG, stay as they are.
export function _sentence(text) {
  const words = text.split(' ');
  return [...words.slice(0, 1), ...words.slice(1).map((w) => (isUpper(w.slice(0, 1)) && isLower(w.slice(1)) ? w.toLowerCase() : w))].join(' ');
}
const capitalize = (s) => s.slice(0, 1).toUpperCase() + s.slice(1).toLowerCase();

// What the game calls each ammo type, from its text.
export const AMMO_LABELS = Object.fromEntries(Object.entries(AMMO_ITEMS).map(([h, t]) =>
  [t, _AMMO_TEXT[t] || _sentence(itemnames.ITEM_LABELS.get(Number(h), capitalize(t) + ' ammo'))]));
export const SLOT_AMMO = joaat('slotid_ammo');
// A full load of each ammo type: the game won't sell or refill past these, and nothing in it raises them. Pistol,
// shotgun, tactical rifle, assault rifle and sniper are published figures; the rest are what a full refill of every
// standard type leaves in a real save. The full amount of grenades, sticky bombs, RPG and speargun ammo isn't known.
export const AMMO_FULL = { pistol: 100, shotgun: 100, marksman: 120, rifle: 300, sniper: 80,
  revolver: 100, smg: 300, mg: 200, minigun: 300, sporting: 200 };
// The most Save Garage writes where the full load isn't known. Where it is, the full load is the limit: tested on a PS5,
// the game cut 9,999 rounds back to a full load when it loaded the save.
export const AMMO_MAX = 9999;

// Ammo rows the two protagonists currently carry: [{inv, idx, type, label, value, full, max}]. inv 0 = Lucia, 1 = Jason.
export function ammo(secTxt) {
  const root = loads(secTxt)['$0x7a47cb05']['$0xd3f59a5e']['$0x789bdd41'];
  const out = [];
  for (let n = 0; n < Math.min(2, root.length); n++) {
    const v = money._inventory(secTxt, n);
    v.item.forEach((item, r) => {
      if (AMMO_ITEMS.has(u32(item)) && u32(v.slot[r]) === SLOT_AMMO) {
        const t = AMMO_ITEMS[u32(item)];
        out.push({ inv: n, idx: r, type: t, label: AMMO_LABELS[t], value: v.qty[r], full: AMMO_FULL[t] ?? null, max: AMMO_FULL[t] || AMMO_MAX });
      }
    });
  }
  return out;
}

// changes: [{inv, idx, value (the old one), newValue}] -> [new section text, log]
export function _apply_ammo(txt, changes) {
  const current = new Map(ammo(txt).map((a) => [`${a.inv},${a.idx}`, a]));
  const log = [];
  for (const ch of changes) {
    const a = current.get(`${Math.trunc(Number(ch.inv))},${Math.trunc(Number(ch.idx))}`);
    if (!a || !(typeof ch.value === 'number' || typeof ch.value === 'bigint') || Number(a.value) !== Number(ch.value)) throw new SaveError('stale_item');
    const nv = ch.newValue;
    if (typeof nv !== 'number' || !Number.isInteger(nv)) throw new SaveError('bad_value');
    if (!(nv >= 1 && nv <= a.max)) throw new SaveError('out_of_range');
    if (nv === Number(a.value)) continue;
    txt = money._set(txt, money._qty_span(txt, a.inv), a.idx, a.value, nv);
    log.push({ what: 'ammo', inv: a.inv, type: a.type, label: a.label, from: a.value, to: nv });
  }
  return [txt, log];
}

// One section's text of a save (savedit.section, which the featured-stats callers use with it).
export function section(b, secHash) {
  const { ents, secs } = money._load(b);
  return secs[money._sec(ents, secHash)];
}

// ---------------------------------------------------------------- featured stats for the editor UI
// Spec(id, category, label, help, risk, unit, base, qual, owners): a featured stat
export const Spec = (id, category, label, help, risk, unit, base, qual, owners) => ({ id, category, label, help, risk, unit, base, qual, owners });
export const LUCIA_JASON = [0, 1, 2];
export const STARS = (n) => `${n} star${n === 1 ? '' : 's'}`;
export const TROPHY_NOTE = '';          // the shared warning for trophy counters is shown once, in the UI's section intro
export const OVERPOWERS = 0xdef0d42f, BUFFS = 0x53f5b035;          // shown in the game as OVERPOWERS and BUFFS (names not cracked yet)
const range1 = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
// Labels and rows below follow the game's own stats screens, matched value for value against a real save.
const FEATURED0 = [
  Spec('overall_pct', 'progress', '100% completion', 'Overall completion, shown in the game as 100% COMPLETION. Changing it does not unlock anything.', 'caution', 'percent', 'totalprogressmade', 0, [0]),
  Spec('story_pct', 'progress', 'Story completion', 'The story part of 100% completion. Changing it does not unlock or skip missions.', 'caution', 'percent', 'totalprogressmade', 'story', [0]),
  Spec('styles_pct', 'progress', 'Styles completion', 'The styles part of 100% completion.', 'caution', 'percent', 'totalprogressmade', 'styles', [0]),
  Spec('side_tasks', 'progress', 'Side tasks completed', 'Side tasks finished.', 'caution', 'count', 'sidetaskscompleted', 0, LUCIA_JASON),
  Spec('overpowers_health', 'skills', 'Health overpowers', 'Shown in the game as HEALTH OVERPOWERS. Tested on PS5: the game keeps an edited value.', 'tested', 'count', OVERPOWERS, 'health', LUCIA_JASON),
  Spec('overpowers_stamina', 'skills', 'Stamina overpowers', 'Shown in the game as STAMINA OVERPOWERS. Tested on PS5: the game keeps an edited value.', 'tested', 'count', OVERPOWERS, 'stamina', LUCIA_JASON),
  Spec('overpowers_focus', 'skills', 'Focus overpowers', 'Shown in the game as FOCUS OVERPOWERS.', 'caution', 'count', OVERPOWERS, 'focus', LUCIA_JASON),
  Spec('buffs_health', 'skills', 'Health buffs', 'Shown in the game as HEALTH BUFFS. Tested on PS5: the game keeps an edited value.', 'tested', 'count', BUFFS, 'health', LUCIA_JASON),
  Spec('buffs_stamina', 'skills', 'Stamina buffs', 'Shown in the game as STAMINA BUFFS. Tested on PS5: the game keeps an edited value.', 'tested', 'count', BUFFS, 'stamina', LUCIA_JASON),
  Spec('buffs_focus', 'skills', 'Focus buffs', 'Shown in the game as FOCUS BUFFS.', 'caution', 'count', BUFFS, 'focus', LUCIA_JASON),
  Spec('workouts', 'skills', 'Workouts completed', 'Gym workouts finished. Tested on PS5: the game keeps an edited value and counts on from it.', 'tested', 'count', 'numworkoutscompleted', 0, LUCIA_JASON),
  Spec('meditations', 'skills', 'Meditations', 'Meditation sessions. Tested on PS5: the game keeps an edited value.', 'tested', 'count', 'totalmeditations', 0, LUCIA_JASON),
  Spec('time_played', 'time', 'Time played', 'Shown in the game as TIME PLAYED. The total is Lucia plus Jason.', 'caution', 'ms', 'totalplayingtimems', 0, LUCIA_JASON),
  Spec('time_onfoot', 'time', 'Time on foot', 'Time spent out of vehicles.', 'caution', 'ms', 'time', 'travelledfoot', LUCIA_JASON),
  Spec('time_invehicle', 'time', 'Time in vehicles', 'Time spent in any vehicle.', 'caution', 'ms', 'time', 'invehicle', LUCIA_JASON),
  Spec('dist_total', 'time', 'Distance travelled', 'All distance, on foot and in vehicles. The game-wide figure includes vehicles; the per-character ones are on foot.', 'caution', 'distance', 'dist', 'travelled', LUCIA_JASON),
  Spec('dist_onfoot', 'time', 'Distance on foot', 'Distance covered out of vehicles.', 'caution', 'distance', 'dist', 'travelledfoot', LUCIA_JASON),
  Spec('dist_invehicle', 'time', 'Distance in vehicles', 'Distance covered in any vehicle.', 'caution', 'distance', 'dist', 'invehicle', LUCIA_JASON),
  ...[['walking', 'walking'], ['jogging', 'jogging'], ['running', 'running'], ['sprinting', 'sprinting'],
    ['swimming', 'swimming'], ['underwater', 'underwater'], ['aircraft', 'flying'], ['watercraft', 'on boats'],
    ['stealth', 'in stealth'], ['cover', 'in cover'], ['parachute', 'parachuting'], ['dancing', 'dancing']]
    .map(([q, label]) => Spec('time_' + q, 'time', 'Time spent ' + label, 'Recorded time for this activity.', 'caution', 'ms', 'time', q, LUCIA_JASON)),
  ...[['buckme', 'Earned through BuckMe'], ['tasks', 'Earned from tasks'], ['robberies', 'Earned from robberies'],
    ['safe', 'Taken from safes'], ['till', 'Taken from tills'], ['pickups', 'Picked up']]
    .map(([q, label]) => Spec('earned_' + q, 'earnings', label, 'A record of money earned. It does not add money: use the Money tab for that.', 'tested', 'money', 0xd5188146, q, LUCIA_JASON)),
  Spec('times_wanted', 'wanted', 'Times wanted', 'Shown in the game as TIMES WANTED.', 'caution', 'count', 'reachedwantedlevel', 'level1', LUCIA_JASON),
  Spec('stars_gained', 'wanted', 'Wanted stars gained', 'Shown in the game as TOTAL WANTED STARS GAINED.', 'caution', 'count', 'reachedwantedlevel', 'any', LUCIA_JASON),
  Spec('stars_lost', 'wanted', 'Wanted stars lost', 'Shown in the game as WANTED STARS LOST.', 'caution', 'count', 'evadedwantedlevel', 'any', LUCIA_JASON),
  ...range1(1, 7).map((n) => Spec(`evaded_l${n}`, 'wanted', `${n}-star wanted levels evaded`, 'How often you got away at this wanted level.', 'caution', 'count', 'evadedwantedlevel', `level${n}`, LUCIA_JASON)),
  Spec('wanted_time_any', 'wanted', 'Time wanted', 'Total time with a wanted level.', 'caution', 'ms', 'timeinwantedlevel', 'any', LUCIA_JASON),
  ...range1(1, 7).map((n) => Spec(`wanted_time_l${n}`, 'wanted', 'Time at ' + STARS(n), 'Total time spent at this wanted level.', 'caution', 'ms', 'timeinwantedlevel', `level${n}`, LUCIA_JASON)),
  Spec('weapon_kills', 'records', 'Weapon kills', 'Shown in the game as WEAPON KILLS.', 'caution', 'count', 'kills', 'armed', LUCIA_JASON),
  Spec('runover_kills', 'records', 'Hit and run kills', 'Shown in the game as HIT & RUN KILLS.', 'caution', 'count', 'kills', 'runover', LUCIA_JASON),
  Spec('driveby_kills', 'records', 'Drive-by kills', 'Shown in the game as DRIVE-BY KILLS.', 'caution', 'count', 'kills', 'driveby', LUCIA_JASON),
  Spec('vehicleweapon_kills', 'records', 'Weaponized vehicle kills', 'Shown in the game as WEAPONIZED VEHICLE KILLS.', 'caution', 'count', 'kills', 'vehicleweapon', LUCIA_JASON),
  Spec('kills', 'records', 'Kills, all kinds', 'Every kill together.', 'caution', 'count', 'kills', 0, LUCIA_JASON),
  Spec('headshots', 'records', 'Headshots', 'Combat record.', 'caution', 'count', 'headshots', 0, LUCIA_JASON),
  Spec('shots', 'records', 'Shots fired', 'Shown in the game as SHOTS FIRED.', 'caution', 'count', 'numused', 'ammo', LUCIA_JASON),
  Spec('deaths', 'records', 'Deaths', 'Shown in the game as TOTAL DEATHS.', 'caution', 'count', 'deaths', 0, LUCIA_JASON),
  Spec('busted', 'records', 'Times busted', 'How often you were arrested.', 'caution', 'count', 'busted', 0, LUCIA_JASON),
  Spec('stolen', 'records', 'Vehicles stolen', 'Shown in the game as VEHICLES STOLEN.', 'caution', 'count', 'stolen', 'vehicle', LUCIA_JASON),
  Spec('stolen_slimjim', 'records', 'Vehicles stolen with a slim jim', 'Shown in the game as VEHICLES STOLEN WITH SLIM JIM.', 'caution', 'count', 'stolenvehiclesbymethod', 'slimjim', LUCIA_JASON),
  Spec('stolen_window', 'records', 'Vehicles stolen by breaking in', 'Shown in the game as VEHICLES STOLEN BY BREAKING IN.', 'caution', 'count', 'stolenvehiclesbymethod', 'smashedwindow', LUCIA_JASON),
  Spec('carjackings', 'records', 'Carjackings', 'Vehicle record.', 'caution', 'count', 'carjackings', 0, LUCIA_JASON),
  Spec('holdups', 'records', 'Holdups', 'Store holdups.', 'caution', 'count', 'holdups', 0, LUCIA_JASON),
  Spec('fish', 'records', 'Fish caught', 'Shown in the game as FISH CAUGHT.', 'caution', 'count', 'totalcaught', 'fish', LUCIA_JASON),
  Spec('photo_animal', 'records', 'Animals photographed', 'Wildlife photos taken.', 'caution', 'count', 'photographed', 'animal', LUCIA_JASON),
  Spec('rentals', 'records', 'Vehicles rented', 'Shown in the game as VEHICLES RENTED.', 'caution', 'count', 'numpurchased', 'rentals', LUCIA_JASON),
  Spec('taxis', 'records', 'Taxi rides', 'Taxis paid for.', 'caution', 'count', 'numpurchased', 'taxis', LUCIA_JASON),
  Spec('masks', 'records', 'Masks equipped', 'Shown in the game as MASKS EQUIPPED.', 'caution', 'count', 'numtimesused', 'masks', LUCIA_JASON),
  Spec('armor', 'records', 'Armor equipped', 'Shown in the game as ARMOR EQUIPPED.', 'caution', 'count', 'numtimesused', 'armor', LUCIA_JASON),
  Spec('fenced_packages', 'records', 'Packages fenced', 'Items sold to fences.', 'caution', 'count', 'fenced', 'packages', LUCIA_JASON),
  Spec('fenced_doubloons', 'records', 'Doubloons fenced', 'Items sold to fences.', 'caution', 'count', 'fenced', 'doubloons', LUCIA_JASON),
  Spec('fenced_meteorites', 'records', 'Meteorites fenced', 'Items sold to fences.', 'caution', 'count', 'fenced', 'meteorites', LUCIA_JASON),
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

// ---------------------------------------------------------------- weapons each character carries (read only)
const _ITEMS = new Map(itemnames.ITEM_NAMES.map((n) => [joaat(n), n]));
export const _WEAPON_GROUP = { pistol: 'pistol', revolver: 'revolver', smg: 'SMG', autorifle: 'rifle', tacrifle: 'tactical rifle', shotgun: 'shotgun',
  sniper: 'sniper rifle', launched: 'launcher' };
export const _WEAPON_WORD = { fiftycal: '.50', combatpdw: 'combat PDW', combatmg: 'combat MG', pumpaction: 'pump-action', sbs: 'short-barrel', gpmg: 'GPMG',
  hunter: 'hunting', unarmed: 'fists', rpg: 'RPG', flashbang: 'flash grenade' };

// weaponspec_autorifle_assault_default -> 'Assault rifle'.
export function weapon_label(name) {
  const parts = name.split('_');
  if (parts.length < 3 || parts[0] !== 'weaponspec') return name;
  const group = parts[1], word = parts.length > 3 || parts[1] !== 'unarmed' ? parts[2] : 'unarmed';
  const variant = parts.length > 3 ? parts[3] : 'default';
  let text = [_WEAPON_WORD[word] ?? word, _WEAPON_GROUP[group] ?? ''].filter((x) => x).join(' ');
  if (variant !== 'default' && variant !== group && !text.includes(variant)) text += ` (${variant})`;
  return text.slice(0, 1).toUpperCase() + text.slice(1);
}

// Weapons in each protagonist's weapon list: [{inv, id, name, label, kind}]. inv 0 = Lucia, 1 = Jason. label is what the
// game calls the weapon; kind is the type of weapon when the label doesn't say it.
export function weapons(secTxt) {
  const root = loads(secTxt)['$0x7a47cb05']['$0xd3f59a5e']['$0x789bdd41'];
  const out = [];
  for (let n = 0; n < Math.min(2, root.length); n++) {
    const seen = new Set();
    for (const it of _arr((root[n]['$0xc500ddf4'] || {})['$0xbe8e255c'])) {
      const h = u32(it);
      if (seen.has(h)) continue;
      seen.add(h);
      const name = _ITEMS.get(h) ?? null;
      if (name === 'weaponspec_unarmed_default') continue;
      let kind = name ? weapon_label(name) : '';
      let label = itemnames.ITEM_LABELS.get(h);
      if (!label) [label, kind] = [kind, ''];                 // '' when the weapon isn't known yet
      else if (label.toLowerCase().replaceAll(' ', '').includes(kind.split(' ')[0].toLowerCase())) kind = '';
      out.push({ inv: n, id: h.toString(16).padStart(8, '0'), name, label, kind });
    }
  }
  return out;
}

export const _h = (x) => (typeof x === 'string' ? joaat(x) : x);

// Stats a PS5 kept after loading an edited save, shown on its stats screens and written back on its next save (24-25 Nov
// 2026). Tested values ran from 10 to 2,222,222, including counters set above the game's own totals, and the game kept
// counting on from them.
export const TESTED_ON_PS5 = new Set([
  'overall_pct', 'side_tasks', 'overpowers_health', 'overpowers_stamina', 'overpowers_focus', 'buffs_health', 'buffs_stamina',
  'buffs_focus', 'workouts', 'meditations', 'time_played', 'earned_buckme', 'earned_pickups', 'earned_robberies', 'earned_safe',
  'earned_till', 'times_wanted', 'stars_gained', 'stars_lost', 'evaded_l1', 'evaded_l2', 'evaded_l3', 'evaded_l4', 'evaded_l5',
  'evaded_l6', 'weapon_kills', 'runover_kills', 'driveby_kills', 'vehicleweapon_kills', 'kills', 'headshots', 'shots', 'deaths',
  'busted', 'stolen', 'stolen_slimjim', 'stolen_window', 'carjackings', 'holdups', 'fish', 'photo_animal', 'rentals', 'taxis',
  'masks', 'armor', 'fenced_packages', 'fenced_doubloons', 'fenced_meteorites', 'stunts_total', 'stunt_jumps', 'base_jumps',
  'knife_flights', 'under_bridges', 'challenges', 'discoverables', 'collectibles', 'collectible_cards', 'collectible_sets', 'vaults',
  'gadget_metaldetector', 'gadget_masks', 'gadget_headphones',
  // seen on the stats screens of a fresh save with every edit (25 Nov): the focus totals, task rewards, time at 6 stars
  'buffs_focus', 'overpowers_focus', 'earned_tasks', 'wanted_time_l6']);
export const EXTRA_HELP = {
  overall_pct: 'The game shows the value you set; it is not counted again on load.',
  challenges: 'It also changes CHALLENGES COMPLETED on the 100% checklist.',
  stunts_total: 'The 100% checklist reads a separate count of unique stunts, so this does not change it.',
  stunt_jumps: 'The 100% checklist reads a separate count of unique stunts, so this does not change it.',
};
export const FEATURED = FEATURED0.map((s) => (!TESTED_ON_PS5.has(s.id) ? s : {
  ...s, risk: 'tested',
  help: [s.help.includes('Tested on PS5') ? s.help : s.help + ' Tested on PS5: the game keeps an edited value.', EXTRA_HELP[s.id] || ''].filter((x) => x).join(' '),
}));

// The most each featured stat should be set to: the game's own total where it has one (from its stats screens and 100%
// checklist), otherwise a limit far above what a long playthrough reaches and far below where a counter could overflow as
// the game keeps adding to it. Raw units: milliseconds, metres, dollars or a count.
export const HOUR = 3600000, KM = 1000;
// Time is the exception: the game counts it in 32-bit milliseconds, which wraps past 1,193 hours (9,999 hours came back
// from a PS5 as 454:37:42). Each character gets at most 596 hours, so the game-wide total, Lucia's plus Jason's, still fits.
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

const num = (v) => (typeof v === 'bigint' ? Number(v) : v);     // a read goes to the page as JSON
// Featured stats present in this save, with the exact rows to edit: [{id, category, label, help, risk, unit, autoTotal,
// entries: [{owner, group, row, base, qual, type, value}], max, maxWhy}].
export function featured(secTxt) {
  const [groups, tables] = savedit.stat_rows(secTxt);
  const prot = savedit.money_bases(tables.base);
  const bidx = new Map(), qidx = new Map();
  tables.base.forEach((h, i) => bidx.set(h, i));
  tables.qual.forEach((h, i) => qidx.set(h, i));
  const where = new Map();
  for (const [g, G] of Object.entries(groups)) for (let r = 0; r < G.value.length; r++) where.set(`${G.base[r]},${G.qual[r]},${G.owner[r]}`, [g, r]);
  const out = [];
  for (const spec of FEATURED) {
    const b = bidx.get(u32(_h(spec.base))), q = qidx.get(u32(_h(spec.qual)));
    if (b === undefined || q === undefined) continue;
    const entries = [];
    for (const o of spec.owners) {
      const loc = where.get(`${b},${q},${o}`);
      if (!loc) continue;
      const [g, r] = loc, G = groups[g];
      if (savedit.is_protected(g, b, prot)) continue;
      entries.push({ owner: o, group: g, row: r, base: b, qual: q, type: G.type, value: num(G.value[r]) });
    }
    if (!entries.length) continue;
    const vals = new Map(entries.map((e) => [e.owner, e.value]));
    const auto = entries[0].type !== 'bool' && [0, 1, 2].every((o) => vals.has(o)) && savedit._same(entries[0].type, vals.get(0), vals.get(1) + vals.get(2));
    const [cap, why] = SPEC_MAX[spec.id] ?? [DEFAULT_MAX[spec.unit] ?? null, ''];
    out.push({ id: spec.id, category: spec.category, label: spec.label, help: spec.help, risk: spec.risk,
      unit: spec.unit, autoTotal: Boolean(auto), entries, max: cap, maxWhy: why });
  }
  return out;
}
export { M32 };
