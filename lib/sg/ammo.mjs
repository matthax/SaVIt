// Port of NotHGM/save-garage engine/ammo.py (GPL-3.0, with the additional terms in NOTICE): add missing ordinary ammo
// types for Lucia and Jason, built the way the game writes a character's ammo rows (the Ammo tab).
//
// WHERE AMMO LIVES (inventory section d3f59a5e, Lucia's inventory 0 and Jason's inventory 1): every ordinary ammo type a
// character carries is one main-list row at slotid_ammo under the character's own `character` row (list 5): ItemIds
// ammo_<type>, Quantities the round count, EquippedFlags false. A type never picked up or bought has no row.
// WHAT IS OFFERED: the ten ordinary types whose full loads are known (savedit_ammo.AMMO_FULL), and five special types
// (SPECIAL, 1.55.0), each at the most rounds a save holds of it. Grenades, sticky bombs, Molotovs and Flash Grenades come
// with their weapons (guns.mjs).
// WHAT IT CHANGES (the inventory section only): for each chosen type the character doesn't carry yet, one main-list row
// under the character's row at slotid_ammo holding a full load, not equipped, registered in Items as (row << 4) | 1, with
// a GUID of the console's (items.mjs's way). Types already carried are left alone, so applying again changes nothing.
// REFUSED (FeatureError): inventory_damaged, ammo_layout, item_limit, not_offered, bad_request, guid_overflow,
//   verify_failed.
import * as fl from './featurelib.mjs';
import { createRequire } from 'node:module';
import * as guns from './guns.mjs';
import * as money from './money.mjs';
import * as savedit from './savedit_ammo.mjs';
import { big } from './py.mjs';

const _req = createRequire(import.meta.url);
const items = () => _req('./items.mjs');           // the console's GUIDs and the row layout, as items.apply writes rows

export const FEATURE = 'missing_ammo';
export const SEC = money.SEC_INV;
const J = money.joaat;
export const M32 = fl.M32;
const Q = money.K_QTY;
export const SLOT_AMMO = guns.AMMO_SLOT;
export const CHARACTERS = guns.CHARACTERS, NTH = guns.NTH, NAME = guns.NAME;
export let ITEM_LIMIT = money.ITEM_LIMIT, ITEM_MAX = money.ITEM_MAX, ITEM_HEADROOM = money.ITEM_HEADROOM;
// set ITEM_MAX / ITEM_HEADROOM as the Python tests do (ammo.ITEM_MAX = n); returns a function putting them back
export function _patch(vals) {
  const old = {};
  for (const [k, v] of Object.entries(vals)) {
    if (k === 'ITEM_MAX') { old[k] = ITEM_MAX; ITEM_MAX = v; }
    else if (k === 'ITEM_HEADROOM') { old[k] = ITEM_HEADROOM; ITEM_HEADROOM = v; }
    else throw new Error(`ammo._patch: ${k}`);
  }
  return () => { _patch(old); };
}

// The ten ordinary ammo types with known full loads, in savedit AMMO_TYPES order.
export const STANDARD = savedit.AMMO_TYPES.filter((t) => t in savedit.AMMO_FULL);
// 1.55.0: special types and the rounds each is added with; their full loads aren't known
export const SPECIAL = { launched_grenade: 12, special_flare: 5, special_stun: 12, launched_rpg: 5, speargun: 10 };
export const AMOUNT = { ...Object.fromEntries(STANDARD.map((t) => [t, savedit.AMMO_FULL[t]])), ...SPECIAL };
export const ORDER = [...STANDARD, ...Object.keys(SPECIAL)].map((t) => savedit.AMMO_HASH[t]);
export const BY_HASH = new Map(Object.keys(AMOUNT).map((t) => [savedit.AMMO_HASH[t], t]));
export const FULL = new Map([...BY_HASH].map(([h, t]) => [h, AMOUNT[t]]));             // what a type is added with
export const LABEL = new Map([...BY_HASH].map(([h, t]) => [h, savedit.AMMO_LABELS[t]]));
export const ITEM_NAME = new Map([...BY_HASH].map(([h, t]) => [h, t === 'speargun' ? 'ammo_launched_spear' : 'ammo_' + t]));

// One character's inventory, checked with guns._view's rules, and its existing ammo rows (.rows: Map item -> {pos, guid, qty}).
export class _State {
  constructor(inv, who) {
    try {
      this.view = guns._view(inv, who);
    } catch (e) {
      if (e instanceof fl.FeatureError) throw new fl.FeatureError(e.code === 'guns_layout' ? 'ammo_layout' : e.code);
      throw e;
    }
    const qty = guns._column(inv[money.K_MAIN][Q], false);
    this.rows = new Map();
    for (const r of this.view.rows) {
      if (!FULL.has(r.item) || r.slot !== SLOT_AMMO) continue;
      if (r.list !== 1 || r.parent_guid !== this.view.root || this.rows.has(r.item) || qty[r.pos] < 1) throw new fl.FeatureError('ammo_layout');
      this.rows.set(r.item, { pos: r.pos, guid: r.guid, qty: qty[r.pos] });
    }
  }
}

// ---------------------------------------------------------------- read
// Ordinary and special ammo types each character doesn't carry yet ('missingAmmo'), with what each is added with:
// {feature, characters: [{key, name, problem, items, itemsFree, missing: [{id, type, name, label, full, special}]}],
//  itemLimit, itemMax, itemSeen, itemHeadroom, risk}.
export function read(b) {
  const t = new fl.Save(b).text(SEC);
  let invs;
  try {
    [, invs] = guns._inventories(t);
  } catch (e) {
    if (!guns._readErr(e)) throw e;
    invs = null;
  }
  const chars = [];
  for (const [who, name, nth] of CHARACTERS) {
    const c = { key: who, name, problem: null, items: null, itemsFree: null, missing: [] };
    let st;
    try {
      if (invs === null) throw new fl.FeatureError('ammo_layout');
      st = new _State(invs[nth], who);
    } catch (e) {
      if (!(e instanceof fl.FeatureError)) throw e;
      c.problem = e.code;
      chars.push(c);
      continue;
    }
    c.items = st.view.items.length;
    c.itemsFree = money.item_cap(c.items, ITEM_MAX, ITEM_HEADROOM) - c.items;
    for (const h of ORDER) {
      const kind = BY_HASH.get(h);
      if (!st.rows.has(h)) {
        c.missing.push({ id: fl.hexid(h), type: kind, name: ITEM_NAME.get(h), label: LABEL.get(h), full: FULL.get(h), special: kind in SPECIAL });
      }
    }
    chars.push(c);
  }
  return { feature: FEATURE, characters: chars, itemLimit: ITEM_LIMIT, itemMax: ITEM_MAX, itemSeen: money.ITEM_SEEN,
    itemHeadroom: ITEM_HEADROOM, risk: 'experimental' };
}

// ---------------------------------------------------------------- apply
// {who: [items, in ORDER]} from {lucia: [ids (8 hex digits)] | 'all', jason: ...}.
export function _choice(choice) {
  if (choice === null || typeof choice !== 'object' || Array.isArray(choice) || Object.keys(choice).some((k) => !Object.hasOwn(NTH, k))) {
    throw new fl.FeatureError('bad_request');
  }
  const out = {};
  for (const who of Object.keys(NTH)) {
    const want = choice[who];
    if (want == null) continue;
    if (want === 'all') { out[who] = [...ORDER]; continue; }
    if (!Array.isArray(want)) throw new fl.FeatureError('bad_request');
    const ids = new Set(want.map((x) => items()._hex(x)));      // bad_request for anything but 8 hex digits
    if ([...ids].some((h) => !FULL.has(h))) throw new fl.FeatureError('not_offered');
    out[who] = ORDER.filter((h) => ids.has(h));
  }
  return out;
}

// The rows a character gets, in the form items._layout takes: one main-list ammo row per missing type.
export class _NewRows {
  constructor(st, add) {
    this.rows = add.map((h) => ({ list: 1, item: h, slot: SLOT_AMMO, parent: ['old', st.view.root], qty: FULL.get(h), eq: false, extra: {} }));
  }
}

// Next GUID of the console, as items.apply does: sp_player's high 32 bits, low 32 bits counting up above every GUID of
// that console in any inventory, skipping any value already in use.
export function _guids(invs) {
  const it = items();
  const [high, used, low] = it._console(invs);
  let at = big(low);
  return () => {
    for (;;) {
      at += 1n;
      if (at > BigInt(M32)) throw new fl.FeatureError('guid_overflow');
      const u = (big(high) << 32n) | at;
      if (!used.has(u)) {
        used.add(u);
        return it._signed(u);
      }
    }
  };
}

// choice: {lucia: [ammo ids] | 'all', jason: [...] | 'all'} -> [new Buffer, log]. Each chosen ammo type a character
// doesn't carry yet is added under the character's row at a full load; types already carried are skipped.
export function apply(b, choice) {
  const want = _choice(choice);
  if (!Object.values(want).some((x) => x.length)) return [b, []];
  const s = new fl.Save(b);
  const t = s.text(SEC);
  const [top, invs] = guns._inventories(t);
  const plans = new Map();
  for (const [who, wanted] of Object.entries(want)) {
    const st = new _State(invs[NTH[who]], who);               // a damaged inventory or another layout: refused, nothing written
    const add = wanted.filter((h) => !st.rows.has(h));
    if (add.length) {
      if (money.item_over(st.view.items.length, add.length, ITEM_MAX, ITEM_HEADROOM)) {
        throw new fl.FeatureError('item_limit', money.item_detail(who, st.view.items.length, add.length, ITEM_MAX, ITEM_HEADROOM));
      }
      plans.set(who, [st, add]);
    }
  }
  if (!plans.size) return [b, []];
  const it = items();
  const laid = new Map();
  let t1 = t;
  try {
    const next_guid = _guids(invs);
    for (const who of [...plans.keys()].sort((a, c) => NTH[a] - NTH[c])) {   // Lucia's GUIDs first, then Jason's
      const [st, add] = plans.get(who);
      laid.set(who, it._layout(new _NewRows(st, add), invs[NTH[who]], next_guid));
    }
    for (const who of [...laid.keys()].sort((a, c) => NTH[c] - NTH[a])) {   // Jason's inventory comes later in the text: it goes first
      const [values, new_parents, new_items] = laid.get(who);
      t1 = it._edit(t1, NTH[who], invs[NTH[who]], values, new_parents, new_items, []);
    }
  } catch (e) {
    if (e instanceof fl.FeatureError) throw new fl.FeatureError(e.code === 'items_layout' ? 'ammo_layout' : e.code);
    throw e;
  }
  const [top1, invs1] = guns._inventories(t1);
  const rest = (x) => { const c = { ...x }; delete c[guns.K_INVS]; return c; };
  if (invs1.length !== invs.length || !guns._jsonEq(rest(top1), rest(top))) throw new fl.FeatureError('verify_failed');
  const log = [];
  for (let i = 0; i < Math.min(invs.length, invs1.length); i++) {
    const a = invs[i], z = invs1[i];
    const who = [...plans.keys()].find((w) => NTH[w] === i) ?? null;
    if (who === null) {
      if (!guns._jsonEq(a, z)) throw new fl.FeatureError('verify_failed');
      continue;
    }
    const [st, add] = plans.get(who);
    const [values, new_parents, new_items] = laid.get(who);
    it._verify(a, z, who, values, new_parents, new_items, [], null);
    const after = new _State(z, who);
    for (const h of add) if (!after.rows.has(h) || after.rows.get(h).qty !== FULL.get(h)) throw new fl.FeatureError('verify_failed');
    const n_items = st.view.items.length;
    for (const h of add) {
      log.push({ what: 'missing_ammo', label: `${LABEL.get(h)} (${NAME[who]})`, from: 0, to: FULL.get(h), character: who,
        type: BY_HASH.get(h), item: fl.hexid(h), items: [n_items, n_items + add.length] });
    }
  }
  s.set_text(SEC, t1);
  return [s.build(), log];
}
