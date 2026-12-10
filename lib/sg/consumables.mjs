// Port of NotHGM/save-garage engine/consumables.py (GPL-3.0, with the additional terms in NOTICE): fill Lucia's and
// Jason's consumables to the most the game lets a character carry (the Ammo tab; GitHub issue #44).
//
// WHERE THEY ARE (inventory section d3f59a5e, inventories 0 and 1): a consumable a character carries is one main-list row
// at slotid_pocket under the character's own `character` row: ItemIds the item, Quantities how many, EquippedFlags
// false. Buying more raises that row's quantity in place; a used-up consumable has no row.
// THE MOST A CHARACTER CARRIES (CONSUMABLES): the highest the game wrote on any game-made row: Adrenaline 3, Zombix 5,
// Cigarettes 40, Macizo Cigar 3, Driip Vape 2, Joint 1, the two Manifesticks 5.
// WHAT IT CHANGES (the inventory section only): each chosen consumable below the most is set to the most, its row's
// quantity in place; a character without a row gets one as the game writes it (under the character's row at
// slotid_pocket, the most, not equipped, Items (row << 4) | 1, a GUID of the console's). At or above the most: left as
// it is, so applying again changes nothing.
// REFUSED (FeatureError): inventory_damaged, consumables_layout, item_limit, not_offered, bad_request, guid_overflow,
//   verify_failed.
import * as fl from './featurelib.mjs';
import { createRequire } from 'node:module';
import * as guns from './guns.mjs';
import * as itemnames from './itemnames.mjs';
import * as money from './money.mjs';
import { big } from './py.mjs';

const _req = createRequire(import.meta.url);
const items = () => _req('./items.mjs');           // the console's GUIDs and the row layout, as items.apply writes rows

export const FEATURE = 'consumables';
export const SEC = money.SEC_INV;
const J = money.joaat;
export const M32 = fl.M32;
const Q = money.K_QTY;
export const POCKET = J('slotid_pocket');
export const CHARACTERS = guns.CHARACTERS, NTH = guns.NTH, NAME = guns.NAME;
export let ITEM_LIMIT = money.ITEM_LIMIT, ITEM_MAX = money.ITEM_MAX, ITEM_HEADROOM = money.ITEM_HEADROOM;
// set ITEM_MAX / ITEM_HEADROOM as the Python tests do (consumables.ITEM_MAX = n); returns a function putting them back
export function _patch(vals) {
  const old = {};
  for (const [k, v] of Object.entries(vals)) {
    if (k === 'ITEM_MAX') { old[k] = ITEM_MAX; ITEM_MAX = v; }
    else if (k === 'ITEM_HEADROOM') { old[k] = ITEM_HEADROOM; ITEM_HEADROOM = v; }
    else throw new Error(`consumables._patch: ${k}`);
  }
  return () => { _patch(old); };
}
// [key, item, the most a character carries: the highest the game wrote on a game-made row]
export const CONSUMABLES = [['adrenaline', 'consumable_pocket_bullshark_001', 3],
  ['zombix', 'consumable_pocket_pills_001', 5],
  ['cigarettes', 'consumable_pocket_cigarettes_001', 40],
  ['cigar', 'consumable_pocket_cigars_001', 3],
  ['vape', 'consumable_pocket_vape_001', 2],
  ['joint', 'consumable_pocket_weed_420', 1],
  ['manifestick', 'consumable_pocket_manifestick_001', 5],
  ['manifestick_pure', 'consumable_pocket_manifestick_002', 5]];
export const ORDER = CONSUMABLES.map(([, name]) => J(name));
export const MOST = new Map(CONSUMABLES.map(([, name, most]) => [J(name), most]));
export const LABEL = new Map(CONSUMABLES.map(([, name]) => [J(name), itemnames.ITEM_LABELS.get(J(name), name)]));   // the game's names

// One character's inventory, checked with guns._view's rules, and the pocket rows of its consumables
// (.rows: Map item -> {pos, guid, qty}).
export class _State {
  constructor(inv, who) {
    try {
      this.view = guns._view(inv, who);
    } catch (e) {
      if (e instanceof fl.FeatureError) throw new fl.FeatureError(e.code === 'guns_layout' ? 'consumables_layout' : e.code);
      throw e;
    }
    const qty = guns._column(inv[money.K_MAIN][Q], false);
    this.rows = new Map();
    for (const r of this.view.rows) {
      if (!MOST.has(r.item) || r.slot !== POCKET) continue;     // other items, and a consumable kept elsewhere (the safehouse)
      if (r.list !== 1 || r.parent_guid !== this.view.root || this.rows.has(r.item) || qty[r.pos] < 1) throw new fl.FeatureError('consumables_layout');
      this.rows.set(r.item, { pos: r.pos, guid: r.guid, qty: qty[r.pos] });
    }
  }

  value(h) {
    const row = this.rows.get(h);
    return row ? row.qty : 0;
  }
}

// ---------------------------------------------------------------- read
// Each character's consumables ('consumables'): {feature, characters: [{key, name, problem, items, itemsFree,
// consumables: [{id, key, name, label, value, max, state: 'add' | 'raise' | 'full' | 'over'}]}], itemLimit, itemMax,
// itemSeen, itemHeadroom, risk}.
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
    const c = { key: who, name, problem: null, items: null, itemsFree: null, consumables: [] };
    let st;
    try {
      if (invs === null) throw new fl.FeatureError('consumables_layout');
      st = new _State(invs[nth], who);
    } catch (e) {
      if (!(e instanceof fl.FeatureError)) throw e;
      c.problem = e.code;
      chars.push(c);
      continue;
    }
    c.items = st.view.items.length;
    c.itemsFree = money.item_cap(c.items, ITEM_MAX, ITEM_HEADROOM) - c.items;
    for (const [key, nm, most] of CONSUMABLES) {
      const h = J(nm);
      const v = st.value(h);
      const state = !st.rows.has(h) ? 'add' : v < most ? 'raise' : v === most ? 'full' : 'over';
      c.consumables.push({ id: fl.hexid(h), key, name: nm, label: LABEL.get(h), value: v, max: most, state });
    }
    chars.push(c);
  }
  return { feature: FEATURE, characters: chars, itemLimit: ITEM_LIMIT, itemMax: ITEM_MAX, itemSeen: money.ITEM_SEEN,
    itemHeadroom: ITEM_HEADROOM, risk: 'experimental' };
}

// ---------------------------------------------------------------- apply
// {who: [items, in CONSUMABLES' order]} from {lucia: [ids (8 hex digits)] | 'all', jason: ...}.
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
    if ([...ids].some((h) => !MOST.has(h))) throw new fl.FeatureError('not_offered');
    out[who] = ORDER.filter((h) => ids.has(h));
  }
  return out;
}

// The rows a character gets, in the form items._layout takes: one pocket row per consumable it has none of.
export class _NewRows {
  constructor(st, add) {
    this.rows = add.map((h) => ({ list: 1, item: h, slot: POCKET, parent: ['old', st.view.root], qty: MOST.get(h), eq: false, extra: {} }));
  }
}

// A function giving the next GUID of the console, as items.apply does: the console's high 32 bits (those of sp_player)
// and the low bits counting up from the highest of that console's GUIDs in any inventory, skipping any in use.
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

// Set Quantities of the nth inventory's main list in place: changes Map(row -> [old, new]), each old value checked.
export function _set_quantities(t, nth, changes) {
  const [s0] = fl.walk(t, fl.CODE, fl.key(SEC), guns.K_INVS);
  const [a] = fl.elements(t, s0)[nth];
  const [ms] = fl.member(t, a, money.K_MAIN);
  const [qs] = fl.member(t, ms, Q);
  const [span, toks] = fl.typed_values(t, qs);
  if (span === null) throw new fl.FeatureError('consumables_layout');
  for (const [pos, [old, nw]] of changes) {
    if (!(pos >= 0 && pos < toks.length) || toks[pos] !== String(old)) throw new fl.FeatureError('verify_failed');
    toks[pos] = String(nw);
  }
  return t.slice(0, span[0]) + toks.join(',') + t.slice(span[1]);
}

const keysEq = (a, b) => { const x = Object.keys(a), y = Object.keys(b); return x.length === y.length && x.every((k, i) => k === y[i]); };
// The inventory after the quantities are set: the old one with exactly those Quantities changed.
export function _only_quantities(old_inv, new_inv, changes) {
  if (!keysEq(new_inv, old_inv) || Object.keys(old_inv).some((k) => k !== money.K_MAIN && !guns._jsonEq(new_inv[k], old_inv[k]))) {
    throw new fl.FeatureError('verify_failed');
  }
  const om = old_inv[money.K_MAIN], nm = new_inv[money.K_MAIN];
  if (!keysEq(nm, om) || Object.keys(om).some((k) => k !== Q && !guns._jsonEq(nm[k], om[k])) || nm[Q].$content !== om[Q].$content) {
    throw new fl.FeatureError('verify_failed');
  }
  const ov = guns._column(om[Q], false), nv = guns._column(nm[Q], false);
  if (nv.length !== ov.length || ov.some((o, i) => !guns._jsonEq(nv[i], changes.has(i) ? changes.get(i)[1] : o))) throw new fl.FeatureError('verify_failed');
}

// choice: {lucia: [consumable ids] | 'all', jason: [...] | 'all'} -> [new Buffer, log]. Each chosen consumable a
// character has fewer of than the most is set to the most (a row is added where it has none); the rest is left as it is.
export function apply(b, choice) {
  const want = _choice(choice);
  if (!Object.values(want).some((x) => x.length)) return [b, []];
  const s = new fl.Save(b);
  const t = s.text(SEC);
  const [top, invs] = guns._inventories(t);
  const plans = new Map();
  for (const [who, wanted] of Object.entries(want)) {
    const st = new _State(invs[NTH[who]], who);               // a damaged inventory or another layout: refused, nothing written
    const raise_ = new Map(), add = [];
    for (const h of wanted) {
      if (!st.rows.has(h)) add.push(h);
      else if (st.rows.get(h).qty < MOST.get(h)) raise_.set(st.rows.get(h).pos, [st.rows.get(h).qty, MOST.get(h)]);
    }
    if (raise_.size || add.length) {
      if (money.item_over(st.view.items.length, add.length, ITEM_MAX, ITEM_HEADROOM)) {
        throw new fl.FeatureError('item_limit', money.item_detail(who, st.view.items.length, add.length, ITEM_MAX, ITEM_HEADROOM));
      }
      plans.set(who, [st, raise_, add]);
    }
  }
  if (!plans.size) return [b, []];
  const rest = (x) => { const c = { ...x }; delete c[guns.K_INVS]; return c; };
  const whoAt = (i) => [...plans.keys()].find((w) => NTH[w] === i) ?? null;
  // 1. the quantities of the rows the characters have, in place
  let t1 = t;
  for (const [who, [, raise_]] of plans) if (raise_.size) t1 = _set_quantities(t1, NTH[who], raise_);
  const [top1, invs1] = guns._inventories(t1);
  if (invs1.length !== invs.length || !guns._jsonEq(rest(top1), rest(top))) throw new fl.FeatureError('verify_failed');
  for (let i = 0; i < Math.min(invs.length, invs1.length); i++) {
    const who = whoAt(i);
    if (who === null) {
      if (!guns._jsonEq(invs[i], invs1[i])) throw new fl.FeatureError('verify_failed');
    } else _only_quantities(invs[i], invs1[i], plans.get(who)[1]);
  }
  // 2. the new rows, appended column by column as items.mjs appends its rows (Lucia's GUIDs first, then Jason's)
  const laid = new Map();
  let t2 = t1;
  const it = items();
  try {
    const next_guid = _guids(invs1);
    for (const who of [...plans.keys()].sort((a, c) => NTH[a] - NTH[c])) {
      const [st, , add] = plans.get(who);
      if (add.length) laid.set(who, it._layout(new _NewRows(st, add), invs1[NTH[who]], next_guid));
    }
    for (const who of [...laid.keys()].sort((a, c) => NTH[c] - NTH[a])) {   // Jason's inventory comes later in the text: it goes first
      const [values, new_parents, new_items] = laid.get(who);
      t2 = it._edit(t2, NTH[who], invs1[NTH[who]], values, new_parents, new_items, []);
    }
  } catch (e) {
    if (e instanceof fl.FeatureError) throw new fl.FeatureError(e.code === 'items_layout' ? 'consumables_layout' : e.code);
    throw e;
  }
  // 3. read back: every inventory but the edited ones as it was, those exactly as planned, the rest of the section too
  const [top2, invs2] = guns._inventories(t2);
  if (invs2.length !== invs.length || !guns._jsonEq(rest(top2), rest(top))) throw new fl.FeatureError('verify_failed');
  const log = [];
  for (let i = 0; i < Math.min(invs1.length, invs2.length); i++) {
    const a = invs1[i], z = invs2[i];
    const who = whoAt(i);
    if (who === null) {
      if (!guns._jsonEq(a, z) || !guns._jsonEq(invs[i], z)) throw new fl.FeatureError('verify_failed');
      continue;
    }
    const [st, , add] = plans.get(who);
    if (laid.has(who)) {
      const [values, new_parents, new_items] = laid.get(who);
      items()._verify(a, z, who, values, new_parents, new_items, [], null);
    } else if (!guns._jsonEq(a, z)) throw new fl.FeatureError('verify_failed');
    const after = new _State(z, who);
    for (const h of want[who]) {                              // each chosen consumable at the most now, or as it was above it
      if (after.value(h) !== Math.max(st.value(h), MOST.get(h))) throw new fl.FeatureError('verify_failed');
    }
    const n_items = st.view.items.length;
    for (const h of want[who]) {
      if (st.value(h) < MOST.get(h)) {
        log.push({ what: 'consumables', label: `${LABEL.get(h)} (${NAME[who]})`, from: st.value(h), to: MOST.get(h), character: who,
          item: fl.hexid(h), added: add.includes(h), items: [n_items, n_items + add.length] });
      }
    }
  }
  s.set_text(SEC, t2);
  return [s.build(), log];
}
