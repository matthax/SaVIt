// Port of NotHGM/save-garage engine/gungear.py (GPL-3.0, with the additional terms in NOTICE): what a save holds for
// each gun, item by item, with a Remove per item, "Put back in use" and "Reset to the standard kit" (1.56.0, GitHub
// #199; the Wardrobe and gear section's Weapon parts; EXPERIMENTAL, not tested on a console).
//
// WHAT THE GAME WRITES (the owner's game-written saves): a gun row has 0 to 3 kits under it, exactly one equipped when it
// has any; under a kit every slot that holds rows has exactly one row fitted; the camo slot (06ff21b4) holds one row,
// fitted; at most 34 parts under one kit. read() marks a gun holding another shape 'odd'.
// WHAT IT CHANGES (inventory section d3f59a5e, inventories 0 and 1; main-list rows under the gun's row only):
//   * Remove one item: its rows (a kit under the gun, or a part, camo or finish under the standard kit) with any rows
//     under them; a fitted row taken out has another row of its slot fitted (the factory part first); a kit in use taken
//     out puts the standard kit in use.
//   * Reset: every kit but the standard kit goes (but a kit the game recorded as found: its award id is in AwardIds),
//     every non-factory row under the standard kit goes, the standard kit and its factory parts are put in use.
//   * Use: a kit put in use (every other kit of the gun not), or a part fitted (every other row of its slot not).
//   Rows are cut out of the text the game wrote (items._drop_edit), the EquippedFlags turned on or off are the only values
//   changed, and the result is checked value by value (items._drop_verify).
// NEVER REMOVED (refused not_offered): the gun and its standard kit, the standard kit's factory parts, an award kit, the
// kit in use on a gun with no standard kit, a gun's last kit, a part under another kit than the standard kit.
// REFUSED (FeatureError): not_offered, gun_not_owned, bad_request, items_layout, inventory_damaged, verify_failed.
import * as fl from './featurelib.mjs';
import { createRequire } from 'node:module';
import * as guns from './guns.mjs';
import * as itemnames from './itemnames.mjs';
import * as money from './money.mjs';
import * as weaponawards from './weaponawards.mjs';

const _req = createRequire(import.meta.url);
const items = () => _req('./items.mjs');

export const FEATURE = 'gungear';
export const SEC = money.SEC_INV;
export const M32 = fl.M32;
export const NTH = guns.NTH, NAME = guns.NAME, CHARACTERS = guns.CHARACTERS;
const F = money.K_FLAG;
export const CAMO_SLOT = 0x06ff21b4;
// what the game itself writes for one gun (WHAT THE GAME WRITES): past these read() marks the gun 'odd'
export const GAME_MAX_KITS = 3, GAME_MAX_PARTS = 34, GAME_MAX_PER_SLOT = 5;

// items.mjs tables and _State fields, read whether they are Maps or Python-style objects
const _get = (x, k) => (x == null ? undefined : x instanceof Map || typeof x.get === 'function' ? x.get(k) : x[k]);
const _table = (name) => { const m = items(), x = m[name] ?? m[`${name}_`]; return typeof x === 'function' ? x() : x; };
const _kidsOf = (st, g) => _get(st.kids, g) || [];
const _eqOf = (st, g) => _get(st.eq, g);
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const pyFalsy = (x) => x == null || x === false || x === 0 || x === '' || (Array.isArray(x) && !x.length) || (isObj(x) && !Object.keys(x).length);
const hex8U = (h) => (h >>> 0).toString(16).toUpperCase().padStart(8, '0');

let _INTERNAL = null;
const _internal = () => (_INTERNAL ??= new Map(itemnames.ITEM_NAMES.map((n) => [money.joaat(n), n])));

// An item's name for the page (display only): the catalogue's game text or the game's text (items._gun_name, which knows
// any item), else its internal name, else its hash.
export function _name(h) {
  const n = items()._gun_name(h);
  return n === `0x${hex8U(h)}` ? _internal().get(h) ?? n : n;
}

// Every weapons-list row of weapon w the character holds, in the order of the list: a character can hold two rows of
// one gun, each with its own kits.
export const _gun_rows = (st, w) => st.view.rows.filter((r) => r.list === 3 && r.item === w).sort((a, b) => a.pos - b.pos);

// The page's name for the i-th row of weapon w: its 8 hex digits, then '#2', '#3', ... for further rows.
export const _gun_key = (w, i) => fl.hexid(w) + (i ? `#${i + 1}` : '');

// [weapon hash, row index] from _gun_key's form; FeatureError bad_request otherwise.
export function _parse_gun(x) {
  if (typeof x !== 'string' || !/^(?:0x)?[0-9a-fA-F]{8}(?:#[1-9][0-9]?)?$/.test(x)) throw new fl.FeatureError('bad_request');
  const at = x.indexOf('#');
  const h = at < 0 ? x : x.slice(0, at), n = at < 0 ? '' : x.slice(at + 1);
  return [items()._hex(h), n ? parseInt(n, 10) - 1 : 0];
}

export function _kind(h) {
  const e = _get(_table('ITEMS'), h) || {};
  const kinds = _table('PART_KINDS');
  const isKind = kinds instanceof Set ? kinds.has(e.k) : (kinds || []).includes(e.k);
  return isKind ? e.k : 'part';
}

// The kits this character's AwardIds say the game gave (a found or story weapon): Set of kit hashes.
export function _award_kits(inv) {
  const aw = guns._award_ids(inv, true);
  const have = new Set(aw ? aw[0] : []);
  return new Set([...guns.STANDOUT].filter(([, [award]]) => have.has(award)).map(([k]) => k));
}

// One gun of one character as items._State reads it: its row, kits, the standard kit and the rows under them.
export class _Gun {
  constructor(st, w, awards, row) {
    this.st = st;
    this.w = w;
    this.row = row;
    this.kits = _kidsOf(st, row.guid).filter((k) => k.list === 1).sort((a, b) => a.pos - b.pos);
    const rec = _get(_table('GUNS'), w) || {};
    this.std_item = rec.kit ? parseInt(rec.kit, 16) : null;
    this.factory = new Map((rec.p || []).map(([p, s]) => [parseInt(p, 16), parseInt(s, 16)]));
    this.std = this.kits.find((k) => k.item === this.std_item) ?? null;
    this.award = new Set(this.kits.filter((k) => awards.has(k.item) && k !== this.std).map((k) => k.guid));
    this._factory = null;
  }

  kids(guid) {
    return [..._kidsOf(this.st, guid)].sort((a, b) => a.list - b.list || a.pos - b.pos);
  }

  // r and every row under it
  tree(r) {
    const out = [], todo = [r];
    while (todo.length) {
      const x = todo.pop();
      out.push(x);
      todo.push(..._kidsOf(this.st, x.guid));
    }
    return out;
  }

  // the first row of each factory part under the standard kit: Set of guids
  factory_rows() {
    if (this._factory === null) {
      const seen = new Set();
      this._factory = new Set();
      for (const c of this.std ? this.kids(this.std.guid) : []) {
        if (this.factory.has(c.item) && !seen.has(c.item)) {
          seen.add(c.item);
          this._factory.add(c.guid);
        }
      }
    }
    return this._factory;
  }

  why_not_kit(k) {
    if (k === this.std) return 'standard_kit';
    if (this.award.has(k.guid)) return 'award';
    if (this.kits.length === 1) return 'last_kit';
    if (_eqOf(this.st, k.guid) === true && this.std === null) return 'no_standard_kit';
    return null;
  }

  why_not_part(k, c) {
    if (k !== this.std) return 'with_kit';
    if (this.factory_rows().has(c.guid)) return 'factory';
    return null;
  }
}

// [drop: Map(guid -> row), flags: Map(guid -> new EquippedFlags)] for one gun: removes and uses are [[kit or null, item]],
// reset a bool. FeatureError not_offered for a pick that can't be taken out (NEVER REMOVED), or put in use when it is
// taken out in the same edit.
export function _plan(gun, removes, reset, uses = []) {
  const st = gun.st;
  const eq = new Map();
  for (const k of gun.kits) for (const r of gun.tree(k)) eq.set(r.guid, _eqOf(st, r.guid));
  const drop = new Map(), touched = new Set();       // touched: kit guids whose rows changed (each slot refitted)
  let in_use_gone = false;
  const take = (r) => {
    for (const x of gun.tree(r)) drop.set(x.guid, x);
    if (r.parent_guid === gun.row.guid && eq.get(r.guid) === true) in_use_gone = true;
    touched.add(r.parent_guid);
  };
  const it = items();
  const label = it._what(gun.w);
  if (reset) {
    if (gun.std === null) throw new fl.FeatureError('not_offered', `${label}: no standard kit to reset to`);
    for (const k of gun.kits) if (k !== gun.std && !gun.award.has(k.guid)) take(k);
    const keep = gun.factory_rows();
    for (const c of gun.kids(gun.std.guid)) if (!keep.has(c.guid)) take(c);
    touched.add(gun.std.guid);
  }
  for (const [kit, item] of removes) {
    if (kit === null) {
      const rows = gun.kits.filter((k) => k.item === item);
      if (!rows.length) continue;                    // not there (any more): nothing to do, as a remove of what's gone
      for (const k of rows) {
        const why = gun.why_not_kit(k);
        if (why && !(reset && drop.has(k.guid))) throw new fl.FeatureError('not_offered', `${it._what(item)} on ${label} can't be removed (${why})`);
        take(k);
      }
      if (drop.size && gun.kits.every((k) => drop.has(k.guid))) throw new fl.FeatureError('not_offered', `${label} would be left with no kit`);
    } else {
      for (const k of gun.kits.filter((x) => x.item === kit)) {
        for (const c of gun.kids(k.guid)) {
          if (c.item !== item || drop.has(c.guid)) continue;
          const why = gun.why_not_part(k, c);
          if (why) throw new fl.FeatureError('not_offered', `${it._what(item)} on ${label} can't be removed (${why})`);
          take(c);
        }
      }
    }
  }
  const flags = new Map();
  const kept_kits = gun.kits.filter((k) => !drop.has(k.guid));
  if ((reset || in_use_gone) && gun.std !== null) {  // the standard kit in use, every other kit not
    for (const k of kept_kits) flags.set(k.guid, k === gun.std);
  }
  if (reset) for (const g of gun.factory_rows()) flags.set(g, true);
  // PUT BACK IN USE: a kit put in use (every other kit not), or a part fitted (every other row of its slot under that kit
  // not), after the removals and the reset, so a pick here wins
  for (const [kit, item] of uses) {
    if (kit === null) {
      const rows = kept_kits.filter((k) => k.item === item);
      if (!rows.length && gun.kits.some((k) => k.item === item)) {
        throw new fl.FeatureError('not_offered', `${it._what(item)} on ${label} is taken out in this edit, so it can't be put in use`);
      }
      if (rows.length) for (const k of kept_kits) flags.set(k.guid, k === rows[0]);
      continue;
    }
    for (const k of kept_kits.filter((x) => x.item === kit)) {
      const kids = gun.kids(k.guid).filter((c) => !drop.has(c.guid));
      const cand = kids.filter((c) => c.item === item);
      if (!cand.length) {
        if (gun.kids(k.guid).some((c) => c.item === item)) {
          throw new fl.FeatureError('not_offered', `${it._what(item)} on ${label} is taken out in this edit, so it can't be fitted`);
        }
        continue;
      }
      for (const c of kids) if (c.slot === cand[0].slot) flags.set(c.guid, c === cand[0]);
      touched.add(k.guid);
    }
  }
  // ONE FITTED PER SLOT: under each kit whose rows changed, a slot with rows and none fitted gets one (the standard kit's
  // factory part first, then the first row), and a slot with two fitted keeps the first
  for (const kg of touched) {
    if (drop.has(kg) || kg === gun.row.guid) continue;
    const per = new Map();
    for (const c of gun.kids(kg)) {
      if (drop.has(c.guid)) continue;
      if (!per.has(c.slot)) per.set(c.slot, []);
      per.get(c.slot).push(c);
    }
    for (const [slot, rows] of per) {
      const on = rows.filter((c) => (flags.has(c.guid) ? flags.get(c.guid) : eq.get(c.guid)) === true);
      if (on.length === 1) continue;
      const pick = on.length ? on[0] : rows.find((c) => gun.factory.has(c.item) && gun.factory.get(c.item) === slot) ?? rows[0];
      for (const c of rows) flags.set(c.guid, c === pick);
    }
  }
  return [drop, new Map([...flags].filter(([g, v]) => !drop.has(g) && eq.get(g) !== v))];
}

// The shapes this gun holds that no game-written save has (WHAT THE GAME WRITES), as codes for the page.
export function _odd(gun) {
  const st = gun.st, out = new Set();
  if (gun.kits.length > GAME_MAX_KITS) out.add('many_kits');
  if (gun.kits.filter((k) => _eqOf(st, k.guid) === true).length > 1) out.add('two_kits_in_use');
  for (const k of gun.kits) {
    const kids = gun.kids(k.guid);
    if (kids.length > GAME_MAX_PARTS) out.add('many_parts');
    const per = new Map();
    for (const c of kids) {
      if (!per.has(c.slot)) per.set(c.slot, []);
      per.get(c.slot).push(_eqOf(st, c.guid) === true);
    }
    for (const [slot, fl_] of per) {
      const n = fl_.filter((x) => x).length;
      if (n === 0) out.add('nothing_fitted');
      else if (n > 1) out.add('two_fitted');
      if (slot === CAMO_SLOT && fl_.length > 1) out.add('many_camos');
      else if (fl_.length > GAME_MAX_PER_SLOT) out.add('many_in_slot');
    }
  }
  return [...out].sort();
}

// [section text, payload, inventories, {who: [inventory, items._State, award kits] or a problem code}]
export function _states(b) {
  const t = new fl.Save(b).text(SEC);
  const [top, invs] = guns._inventories(t);
  const it = items();
  const out = {};
  for (const [who, , nth] of CHARACTERS) {
    try {
      const st = new it._State(invs[nth], who);
      out[who] = [invs[nth], st, _award_kits(invs[nth])];
    } catch (e) {
      if (e instanceof fl.FeatureError) out[who] = e.code;
      else if (guns._readErr(e)) out[who] = 'items_layout';
      else throw e;
    }
  }
  return [t, top, invs, out];
}

// What each character holds under each gun: {who: {guns: {gun key: {weapon, row, standard, kits: [{item, name,
// equipped, standard, award, remove, parts: [{item, name, slot, kind, equipped, factory, remove}]}], reset: {ok, why,
// rows, flags}, odd}}} or {who: {problem}}; the key is the gun's hex, with '#2', '#3' for further rows of one gun.
// Guns with no kit row are left out. Read only.
export function read(b) {
  let states;
  try {
    [, , , states] = _states(b);
  } catch (e) {
    if (e instanceof fl.FeatureError || guns._readErr(e)) return Object.fromEntries(CHARACTERS.map(([w]) => [w, { problem: 'items_layout' }]));
    throw e;
  }
  const out = {};
  for (const [who] of CHARACTERS) {
    const s = states[who];
    if (typeof s === 'string') { out[who] = { problem: s }; continue; }
    const [, st, awards] = s;
    const gl = {};
    for (const w of [...(st.guns instanceof Map ? st.guns.keys() : Object.keys(st.guns).map(Number))].sort((a, b2) => a - b2)) {
      _gun_rows(st, w).forEach((row, i) => {
        const gun = new _Gun(st, w, awards, row);
        if (!gun.kits.length) return;
        const factory = gun.factory_rows();
        const kits = gun.kits.map((k) => ({
          item: fl.hexid(k.item), name: _name(k.item), equipped: _eqOf(st, k.guid) === true, standard: k === gun.std,
          award: gun.award.has(k.guid), remove: gun.why_not_kit(k),
          parts: gun.kids(k.guid).map((c) => ({ item: fl.hexid(c.item), name: _name(c.item), slot: fl.hexid(c.slot),
            kind: c.slot === CAMO_SLOT ? 'camo' : _kind(c.item), equipped: _eqOf(st, c.guid) === true,
            factory: factory.has(c.guid), remove: gun.why_not_part(k, c) })) }));
        let reset;
        if (gun.std === null) reset = { ok: false, why: 'no_standard_kit', rows: 0, flags: 0 };
        else {
          const [drop, flags] = _plan(gun, [], true);
          const any = drop.size > 0 || flags.size > 0;
          reset = { ok: any, why: any ? null : 'done', rows: drop.size, flags: flags.size };
        }
        gl[_gun_key(w, i)] = { weapon: fl.hexid(w), row: i, standard: gun.std_item ? fl.hexid(gun.std_item) : null, kits, reset, odd: _odd(gun) };
      });
    }
    out[who] = { guns: gl };
  }
  return out;
}

// {who: Map('w,i' -> {w, i, reset, remove: [[kit or null, item]], use: [...]})} from {remove: [{owner, gun, item,
// kit?}], use: [the same], reset: [{owner, gun}]}.
export function _choice(choice) {
  if (!isObj(choice) || Object.keys(choice).some((k) => k !== 'remove' && k !== 'reset' && k !== 'use')) throw new fl.FeatureError('bad_request');
  const lst = (k) => (pyFalsy(choice[k]) ? [] : choice[k]);
  if (!['remove', 'reset', 'use'].every((k) => Array.isArray(lst(k)))) throw new fl.FeatureError('bad_request');
  const out = {};
  const slot = (owner, [w, i]) => {
    const per = (out[owner] ??= new Map());
    const key = `${w},${i}`;
    if (!per.has(key)) per.set(key, { w, i, reset: false, remove: [], use: [] });
    return per.get(key);
  };
  for (const e of lst('reset')) {
    if (!isObj(e) || Object.keys(e).length !== 2 || !Object.hasOwn(e, 'owner') || !Object.hasOwn(e, 'gun') || !Object.hasOwn(NTH, e.owner)) {
      throw new fl.FeatureError('bad_request');
    }
    slot(e.owner, _parse_gun(e.gun)).reset = true;
  }
  for (const key of ['remove', 'use']) {
    for (const e of lst(key)) {
      if (!isObj(e) || !['owner', 'gun', 'item'].every((k) => Object.hasOwn(e, k))
        || Object.keys(e).some((k) => !['owner', 'gun', 'item', 'kit'].includes(k)) || !Object.hasOwn(NTH, e.owner)) {
        throw new fl.FeatureError('bad_request');
      }
      const kit = e.kit != null ? items()._hex(e.kit) : null;
      const pick = [kit, items()._hex(e.item)];
      const g = slot(e.owner, _parse_gun(e.gun));
      if (!g[key].some(([a, z]) => a === pick[0] && z === pick[1])) g[key].push(pick);
    }
  }
  return out;
}

// Turn the main list's EquippedFlags at the given positions (Map pos -> value) in the nth inventory's text.
export function _flag_edit(t, nth, flags_by_pos, old_flags) {
  for (const [pos, v] of [...flags_by_pos].sort((a, b) => a[0] - b[0])) {
    t = money._set(t, guns._flag_span(t, nth), pos, old_flags[pos] ? 'true' : 'false', v ? 'true' : 'false');
  }
  return t;
}

// choice: {remove: [{owner: 'lucia' | 'jason', gun: hex, item: hex, kit: hex (a part's kit; left out for a kit)}], use:
// [the same: put in use or fitted], reset: [{owner, gun}]} -> [new Buffer, log]. An item no longer there is skipped; a
// gun the character doesn't have is refused (gun_not_owned); NEVER REMOVED picks are refused (not_offered).
export function apply(b, choice) {
  const want = _choice(choice);
  if (!Object.keys(want).length) return [b, []];
  const it = items();
  const s = new fl.Save(b);
  const [t, top, invs, states] = _states(b);
  const plans = new Map();
  for (const [who, per_gun] of Object.entries(want)) {
    const st_ = states[who];
    if (typeof st_ === 'string') throw new fl.FeatureError(st_);
    const [inv, st, awards] = st_;
    const drop = new Map(), flags = new Map(), done = { reset: 0, removed: 0, used: 0, guns: [] }, kits = new Set();
    for (const { w, i, reset, remove, use } of per_gun.values()) {
      const rows = _gun_rows(st, w);
      if (i >= rows.length) throw new fl.FeatureError('gun_not_owned', `${it._what(w)} (${NAME[who]})`);
      const gun = new _Gun(st, w, awards, rows[i]);
      const [d, f] = _plan(gun, remove, reset, use);
      for (const k of gun.kits) kits.add(k.guid);
      if (d.size || f.size) {
        for (const [g, r] of d) drop.set(g, r);
        for (const [g, v] of f) flags.set(g, v);
        if (!done.guns.includes(w)) done.guns.push(w);
        done.reset += reset ? 1 : 0;
        done.removed += d.size;
        done.used += use.length;
      }
    }
    if (drop.size || flags.size) {
      if ([...drop.values()].some((r) => r.list !== 1)) throw new fl.FeatureError('items_layout');
      plans.set(who, [inv, st, drop, flags, done, kits]);
    }
  }
  if (!plans.size) return [b, []];
  let t2 = t;
  const expected = new Map();
  for (const who of [...plans.keys()].sort((a, c) => NTH[c] - NTH[a])) {   // Jason's inventory comes later in the text: it goes first
    const [inv, st, drop, flags, , kits] = plans.get(who);
    const nth = NTH[who];
    const old_flags = it._column(inv[money.K_MAIN][F]);
    const by_guid = st.view.by_guid;
    if ([...flags.keys()].some((g) => _get(by_guid, g).list !== 1)) throw new fl.FeatureError('items_layout');
    const by_pos = new Map([...flags].map(([g, v]) => [_get(by_guid, g).pos, v]));
    t2 = _flag_edit(t2, nth, by_pos, old_flags);
    const flagged = structuredClone(inv);           // the old inventory with only the flags changed
    const nf = [...old_flags];
    for (const [pos, v] of by_pos) nf[pos] = v;
    if (Array.isArray(flagged[money.K_MAIN][F])) flagged[money.K_MAIN][F] = nf;
    else flagged[money.K_MAIN][F].$data = nf;
    const pos = new Set([...drop.values()].map((r) => r.pos));
    const dropped = new Set(drop.keys());
    const parents = st.view.parents;
    const kept = st.view.rows.filter((r) => !dropped.has(r.guid));
    const still = new Set(kept.map((r) => r.parent));
    if (kept.some((r) => dropped.has(r.parent_guid))) throw new fl.FeatureError('verify_failed');   // a kept row under a removed one: never written
    const parent_drop = new Set(parents.map((_, i) => i).filter((i) => !still.has(i)));
    if ([...parent_drop].some((i) => !dropped.has(parents[i]) && !kits.has(parents[i]))) throw new fl.FeatureError('items_layout');   // only a removed row's entry, or a kit's left empty, may go
    const drop_map = pos.size ? new Map([[1, pos]]) : new Map();
    if (drop_map.size) t2 = it._drop_edit(t2, nth, flagged, drop_map, parent_drop);
    expected.set(who, [flagged, drop_map, parent_drop]);
  }
  const [top2, invs2] = guns._inventories(t2);
  const rest = (x) => { const c = { ...x }; delete c[guns.K_INVS]; return c; };
  if (invs2.length !== invs.length || !guns._jsonEq(rest(top2), rest(top))) throw new fl.FeatureError('verify_failed');
  const log = [];
  for (let i = 0; i < Math.min(invs.length, invs2.length); i++) {
    const a = invs[i], z = invs2[i];
    const who = Object.keys(NTH).find((w) => NTH[w] === i) ?? null;
    if (!plans.has(who)) {
      if (!guns._jsonEq(a, z)) throw new fl.FeatureError('verify_failed');
      continue;
    }
    const [flagged, drop_map, parent_drop] = expected.get(who);
    it._drop_verify(flagged, z, who, drop_map, parent_drop);
    const [, , drop, flags, done] = plans.get(who);
    const n_old = it._column(a[money.K_ITEMS]).length;
    const names = [...new Set(done.guns.map((w) => it._gun_name(w)))].sort((x, y) => (x.toLowerCase() < y.toLowerCase() ? -1 : x.toLowerCase() > y.toLowerCase() ? 1 : 0));
    if (done.reset) {
      log.push({ what: 'items', label: `Guns reset to the standard kit (${NAME[who]})`, from: '', to: done.reset, character: who, step: 'gun_reset', names });
    }
    if (done.used) {
      log.push({ what: 'items', label: `Gun items put back in use (${NAME[who]})`, from: '', to: done.used, character: who, step: 'gun_use', names });
    }
    if (drop.size) {
      log.push({ what: 'items', label: `Gun items removed (${NAME[who]})`, from: '', to: drop.size, character: who, step: 'gun_items',
        removed: drop.size, refitted: flags.size, guns: [...done.guns].sort((x, y) => x - y).map(fl.hexid), names,
        rows: drop.size, items: [n_old, n_old - drop.size] });
    }
  }
  s.set_text(SEC, t2);
  const out = s.build();
  log[0].bytes = out.length - b.length;
  return [out, log];
}
