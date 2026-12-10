// Port of NotHGM/save-garage engine/removeclothes.py (GPL-3.0, with the additional terms in NOTICE): remove owned
// clothing (1.52.0, issue #129; the Wardrobe and gear section; EXPERIMENTAL, not tested on a PS5).
//
// A save that got every garment can leave a mission nothing to give or sell (Thrillbillies' "Buy a new outfit at the
// merch stall"). This takes picked garments, or all of them, back out of Lucia's or Jason's wardrobe.
// WHAT IT CHANGES: only wardrobe rows, through items.remove_garments (wardrobe list 4, under the wardrobe container,
// nothing under it, not worn; Items renumbered, every other token kept, checked value by value). The unlock lists stay.
// STORY GARMENTS (1.53.0): a story garment the story only sells (catalogue "shop": the Mud Club merch stall's 44) is
// removed like any other and listed under 'shop'; every other story garment stays.
// NEVER REMOVED (left out of status; a pick of one is refused, not_offered): a story garment the story gives, a garment
// worn, one a saved outfit holds, the armour vest and anything not clothing for that character, a row not laid out as
// the game writes a bought garment.
// choice: {remove: [{owner: 'lucia' | 'jason', item: '<8 hex>'}]} and/or {all: ['lucia', 'jason']}.
// REFUSED: bad_request, not_offered, items_layout, garment_worn, inventory_damaged, verify_failed.
import * as fl from './featurelib.mjs';
import * as guns from './guns.mjs';
import * as items from './items.mjs';
import * as money from './money.mjs';
import * as outfits from './outfits.mjs';
import { ValueError, big, u32 } from './py.mjs';

export const FEATURE = 'removeClothing';
export const KEPT_WHY = ['story', 'worn', 'outfit', 'other'];
const own = Object.prototype.hasOwnProperty;
const isDict = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
// the errors Python catches as (SaveError, ValueError, KeyError, TypeError, IndexError)
const _readErr = (e) => e instanceof money.SaveError || e instanceof ValueError || e instanceof TypeError || e instanceof RangeError
  || e instanceof SyntaxError;

// {who: Set of garment hashes its saved outfits hold}; {} when the outfits can't be read (then nothing is offered).
export function _outfit_garments(b) {
  let t, spans;
  try {
    t = new fl.Save(b).text(outfits.SEC);
    spans = outfits._layout(t);
  } catch (e) {
    if (_readErr(e)) return {};
    throw e;
  }
  const out = {};
  for (const who of ['lucia', 'jason']) {
    const recs = outfits._slots(t, spans[who]);
    out[who] = new Set([...recs.values()].flatMap((rec) => outfits._what(rec)[2].map(([g]) => parseInt(g, 16))));
  }
  return out;
}

// True for a garment tagged story that the story gives (kept); false for the story's 'shop' garments and the rest.
export function story_kept(item) {
  const e = items.ITEMS.get(item) || {};
  return (e.tg || []).includes('story') && !e.shop;
}

export function _clothing(item, who) {
  const c = items.ITEMS.get(item);
  return c !== undefined && c !== null && c.l === 4 && c.c.includes(items.WHO_CODE[who]) && !items.VEST_GARMENTS.has(item);
}

// [offered item hashes, {why: count} kept, kept item hashes] for one character's inventory.
export function _plan(inv, who, inOutfits) {
  const v = guns._view(inv, who);
  const wl = inv[items.K_WARDROBE];
  const cols = isDict(wl) ? Object.keys(wl) : null;
  if (!cols || cols.length !== items.WARDROBE_COLUMNS.length || cols.some((k, i) => k !== items.WARDROBE_COLUMNS[i])) throw new fl.FeatureError('items_layout');
  const flags = items._column(wl[items.F]);
  const parentsInUse = new Set(v.rows.filter((r) => big(r.parent_guid) !== big(r.guid)).map((r) => big(r.parent_guid)));
  const byGuid = new Map(v.rows.map((r) => [big(r.guid), r]));
  const offered = new Set(), kept = Object.fromEntries(KEPT_WHY.map((k) => [k, 0])), keptIds = new Set();
  for (const r of v.rows) {
    const item = u32(r.item);
    if (r.list !== 4 || !_clothing(item, who)) continue;
    const parent = byGuid.get(big(r.parent_guid));
    if (story_kept(item)) kept.story += 1;
    else if (r.pos >= flags.length || flags[r.pos] !== false) kept.worn += 1;
    else if (inOutfits.has(item)) kept.outfit += 1;
    else if (parentsInUse.has(big(r.guid)) || !parent || u32(parent.item) !== items.WARDROBE) kept.other += 1;
    else { offered.add(item); continue; }
    keptIds.add(item);
  }
  // an item twice (two rows of one garment) goes with both rows; one of them kept keeps it
  return [new Set([...offered].filter((x) => !keptIds.has(x))), kept, keptIds];
}

// {who: {items: [<8 hex>], count, kept: {story, worn, outfit, other}, shop: {group: [<8 hex>]}} | {problem: code}}.
export function status(b) {
  return Object.fromEntries(Object.entries(_status(b)).map(([w, p]) => [w, Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'keptItems'))]));
}

// status() with each character's kept item hashes too ('keptItems', a Set).
export function _status(b) {
  let invs;
  try {
    [, invs] = guns._inventories(new fl.Save(b).text(money.SEC_INV));
  } catch (e) {
    if (_readErr(e)) {
      return Object.fromEntries(items.CHARACTERS.map(([w]) => [w, { problem: 'items_layout' }]));
    }
    throw e;
  }
  const wornIn = _outfit_garments(b);
  const out = {};
  for (const [who, , nth] of items.CHARACTERS) {
    if (!own.call(wornIn, who)) { out[who] = { problem: 'outfits_layout' }; continue; }
    let offered, kept, keptIds;
    try {
      [offered, kept, keptIds] = _plan(invs[nth], who, wornIn[who]);
    } catch (e) {
      if (e instanceof fl.FeatureError) { out[who] = { problem: e.code }; continue; }
      if (e instanceof ValueError || e instanceof TypeError || e instanceof RangeError) { out[who] = { problem: 'items_layout' }; continue; }
      throw e;
    }
    const shop = {};
    for (const h of offered) {
      const g = items.ITEMS.get(h).shop;
      if (g && items.ITEMS.get(h).tg.includes('story')) (shop[g] ??= []).push(fl.hexid(h));
    }
    out[who] = { items: [...offered].map(fl.hexid).sort(), count: offered.size, kept,
      shop: Object.fromEntries(Object.entries(shop).map(([g, v]) => [g, v.sort()])), keptItems: keptIds };
  }
  return out;
}

// Take the picked garments out (see the header) -> [new Buffer, log].
export function apply(b, choice) {
  if (!isDict(choice) || !Object.keys(choice).length || Object.keys(choice).some((k) => k !== 'remove' && k !== 'all')) throw new fl.FeatureError('bad_request');
  const picks = own.call(choice, 'remove') ? choice.remove : [], every = own.call(choice, 'all') ? choice.all : [];
  if (!Array.isArray(picks) || !Array.isArray(every) || every.some((w) => !own.call(items.NTH, w))) throw new fl.FeatureError('bad_request');
  const want = {};
  for (const e of picks) {
    if (!isDict(e) || Object.keys(e).length !== 2 || !own.call(e, 'owner') || !own.call(e, 'item') || !own.call(items.NTH, e.owner)) {
      throw new fl.FeatureError('bad_request');
    }
    (want[e.owner] ??= new Set()).add(items._hex(e.item));
  }
  if (!Object.keys(want).length && !every.length) return [b, []];
  const st = _status(b);
  const targets = {};
  for (const who of new Set([...Object.keys(want), ...every])) {
    const info = st[who] || {};
    if ('problem' in info) throw new fl.FeatureError(info.problem === 'outfits_layout' ? 'items_layout' : info.problem);
    const offered = new Set(info.items.map((h) => parseInt(h, 16)));
    for (const h of want[who] || []) {
      if (offered.has(h)) continue;
      if (!_clothing(h, who)) throw new fl.FeatureError('not_offered', `${items._what(h)} is not clothing ${items.NAME[who]} can have: only clothing is removed`);
      if (story_kept(h)) {
        throw new fl.FeatureError('not_offered', `${items._what(h)} is kept: the story gives it, and the game won't give it again, `
          + 'so a mission that needs it could stop');
      }
      if (info.keptItems.has(h)) {
        throw new fl.FeatureError('not_offered', `${items._what(h)} is kept: it is being worn, in a saved outfit, or not stored the `
          + 'way the game stores a bought garment');
      }
      // else: not owned (gone already, or never had it): nothing to do
    }
    targets[who] = new Set([...(every.includes(who) ? offered : []), ...[...(want[who] || [])].filter((h) => offered.has(h))]);
  }
  for (const w of Object.keys(targets)) if (!targets[w].size) delete targets[w];
  if (!Object.keys(targets).length) return [b, []];
  const s = new fl.Save(b);
  const [t2, removed] = items.remove_garments(s.text(money.SEC_INV), targets);
  if (!Object.keys(removed).length) return [b, []];
  s.set_text(money.SEC_INV, t2);
  const out = s.build();
  const log = Object.entries(removed).sort((a, c) => (a[0] < c[0] ? -1 : a[0] > c[0] ? 1 : 0)).map(([w, hs]) => ({ what: 'items',
    label: `Clothing removed (${items.NAME[w]})`, from: '', to: new Set(hs).size, character: w, removed: { clothing: new Set(hs).size }, rows: hs.length }));
  log[0].bytes = out.length - b.length;
  return [out, log];
}
