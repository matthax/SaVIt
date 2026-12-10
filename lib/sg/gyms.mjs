// Port of NotHGM/save-garage engine/gyms.py (GPL-3.0, with the additional terms in NOTICE): gym memberships.
// Adds the membership document rows the game adds when you buy one (inventory 0, under sp_player, slotid_document,
// quantity 1) and raises gymmembershipowned (story000), the row behind 'GYM MEMBERSHIPS PURCHASED x / 8'.
// Confirmed: ajax, bayside (written by the game). Likely: the other six (named from the game text).
import * as fl from './featurelib.mjs';
import * as money from './money.mjs';
import { loads, u32 } from './py.mjs';

export const FEATURE = 'gyms';
export const SLOT_DOCUMENT = fl.joaat('slotid_document');
export const PLAYER_ROOT = fl.joaat('sp_player');
export const FOR_100 = 8;
export const COUNTER = ['gymmembershipowned', 0];
// [id used in the item name, gymused qualifier, gym, area, grade]
export const GYMS = [
  ['ajax', 'ajax', 'Ajax Gym', 'Catalan Bay', 'confirmed'],
  ['bayside', 'dynamix', 'Dynamix Fitness', 'Bayside', 'confirmed'],
  ['aichi', 'aichi', 'Aichi', 'Washington Beach', 'likely'],
  ['majestic_hotel', 'grandmajestic', 'Grand Majestic Gym (Majestic Hotel)', 'Tequesta', 'likely'],
  ['ocean_beach', 'venus', 'Venus Fitness', 'Ocean Beach', 'likely'],
  ['vice7', 'viceseven', 'Vice Seven Gym', 'Tequesta', 'likely'],
  ['zenith', 'zenith', 'Zenith', 'Downtown', 'likely'],
  ['zenith_y_hotel', 'yhotel', 'Zenith at the Y Hotel', 'Washington Beach', 'likely'],
];
export const ITEM = Object.fromEntries(GYMS.map((g) => [g[0], fl.joaat('document_membership_gym_' + g[0])]));
export const FREE_GYMS = ['musclesands'];

// {gym id: [inventory, row]} of membership rows in the two protagonists' main lists
function _owned(invTxt) {
  const byItem = new Map(Object.entries(ITEM).map(([k, v]) => [v, k]));
  const out = {};
  const nInv = loads(invTxt)[fl.CODE][fl.key(fl.INVENTORY)][fl.key('Inventories')].length;
  for (let n = 0; n < Math.min(2, nInv); n++) {
    const v = money._inventory(invTxt, n);
    v.item.forEach((it, r) => { const g = byItem.get(u32(it)); if (g && !(g in out)) out[g] = [n, r]; });
  }
  return out;
}

export function read(b) {
  const s = new fl.Save(b);
  const owned = _owned(s.text(fl.INVENTORY));
  const st = new fl.Stats(s.text(fl.STATS));
  const counter = st.value(...COUNTER);
  const gyms = GYMS.map(([gid, usedQ, label, area, grade]) => ({ id: gid, item: fl.hexid(ITEM[gid]), label, area, grade,
    owned: gid in owned, inventory: gid in owned ? owned[gid][0] : null, usedGym: Boolean(st.value('gymused', usedQ, fl.STORY, false)) }));
  return {
    feature: FEATURE, gyms, owned: Object.keys(owned).length,
    possible: gyms.filter((g) => !g.owned).map((g) => g.id),
    counter: { stat: 'gymmembershipowned', value: counter, of: FOR_100, label: 'GYM MEMBERSHIPS PURCHASED', consistent: counter === Object.keys(owned).length },
    freeGyms: FREE_GYMS.map((q) => ({ id: q, usedGym: Boolean(st.value('gymused', q, fl.STORY, false)) })),
    risk: 'medium',
    notes: ['Adds the membership document rows the game adds when you buy a membership.',
      'Only Ajax and Dynamix (Bayside) memberships have been seen in real saves; the other six are named from the game text.',
      "Does not complete the 'Gym Member' challenge; the challenges module can."],
  };
}

// choice: {gyms: 'all' | [gym ids]} -> [new Buffer, log]
export function apply(b, choice) {
  const want = choice && typeof choice === 'object' && !Array.isArray(choice) ? (choice.gyms ?? 'all') : choice;
  const ids = want === 'all' ? GYMS.map((g) => g[0]) : [...want];
  for (const gid of ids) if (!(gid in ITEM)) throw new fl.FeatureError('unknown_gym');
  const s = new fl.Save(b);
  let inv = s.text(fl.INVENTORY);
  const owned = _owned(inv);
  let v = money._inventory(inv, 0);
  if (!v.item.map(u32).includes(PLAYER_ROOT)) throw new fl.FeatureError('layout_changed');
  let log = [], added = 0;
  for (const gid of ids) {
    if (gid in owned) continue;
    v = money._inventory(inv, 0);
    const root = v.item.map(u32).indexOf(PLAYER_ROOT);
    let pidx, row;
    [inv, pidx] = money._parent_index(inv, 0, v.guid[root]);
    [inv, row] = money._add_row(inv, 0, money._inventory(inv, 0), pidx, ITEM[gid], SLOT_DOCUMENT, 1);
    added++;
    log.push({ what: 'gym_membership', gym: gid, row });
  }
  if (!added) return [b, log];
  s.set_text(fl.INVENTORY, inv);
  const st = new fl.Stats(s.text(fl.STATS));
  const cur = st.value(...COUNTER);
  if (cur === null) throw new fl.FeatureError('layout_changed');
  st.set(COUNTER[0], COUNTER[1], cur + added, 'Gym memberships purchased');
  const [txt, slog] = st.apply();
  s.set_text(fl.STATS, txt);
  log = log.concat(slog);
  return [s.build(), log];
}
