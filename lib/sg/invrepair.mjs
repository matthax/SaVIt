// Port of NotHGM/save-garage engine/invrepair.py (GPL-3.0, with the additional terms in NOTICE): fix the inventory,
// repairing a character's inventory that breaks one of the game's rules in a way that is provably safe to undo, and
// saying what is wrong when it isn't (the Wardrobe and gear section's "Fix the inventory"). EXPERIMENTAL.
//
// THE RULES (guns._view) AND WHAT IS DONE ABOUT EACH, in one character's inventory (section d3f59a5e):
//  * duplicate_rows (repaired): rows of one list the same in every column, GUID included. The first is kept, the later
//    copies go from every column; their Items entries go and the later positions are numbered down.
//  * items_listed_twice (repaired): an Items entry listed more often than its row. Later copies go.
//  * parent_dangling (repaired when the evidence settles it): rows whose ParentIndex is outside ParentGuids or at a GUID
//    no row has. (a) Re-parented when the game's rules name one container the save has (every wardrobe-list row under
//    the wardrobe container, every weapons-list row under the weapon container, every row at
//    slotid_vmod_<model>_base_<suffix> under a car of that model with nothing under it yet). (b) Taken out when the
//    container is gone: only main-list rows, none a story item or a parent, and only when the index is outside
//    ParentGuids. Otherwise nothing is guessed.
//  * guid_twice, parents_twice, items_missing, items_unknown, parent_unused: named by read(), never repaired.
// WHAT IT CHANGES ({characters: ['lucia' | 'jason', ...]}): only that character's inventory, in the section's own text;
// every other token stays the bytes the game wrote. CHECKED (FeatureError, nothing written): not_repairable,
// inventory_ok, items_layout, bad_request, verify_failed (the result must equal the old inventory with exactly the
// planned changes, keep all four rules, and every other byte of the save must be as it was).
// Row GUIDs may be BigInt (past 2^53) or Number: they are compared by their decimal text here.
import { isDeepStrictEqual } from 'node:util';
import * as fl from './featurelib.mjs';
import * as guns from './guns.mjs';
import * as money from './money.mjs';
import { dumps, u32 } from './py.mjs';
import { data } from './data.mjs';

export const FEATURE = 'invrepair';
export const SEC = money.SEC_INV;
export const NTH = { lucia: 0, jason: 1 };
export const NAME = { lucia: 'Lucia', jason: 'Jason' };
export const LISTS = guns.LISTS;
const G = money.K_GUID, P = money.K_PARENT, I = money.K_ITEM, S = money.K_SLOT;
export const FIXED = ['duplicate_rows', 'items_listed_twice', 'parent_dangling'];
export const UNFIXED = ['guid_twice', 'parents_twice', 'items_missing', 'items_unknown', 'parent_unused'];
// the <suffix> of a car part's slot, slotid_vmod_<model>_base_<suffix>
export const VMOD_SUFFIXES = [
  'aerial_mounts', 'aerials', 'body_kit', 'bonnet', 'bonnet_catches', 'boost', 'brakediscs', 'bullbars', 'bumper_f',
  'bumper_r', 'diffuser', 'engine', 'exhaust', 'exhaust_vfx', 'grill', 'intakes', 'interior_shifter_head', 'kits',
  'light_tint_front', 'lights_roof', 'livery', 'manufacturer_paint', 'manufacturer_paint_type',
  'manufacturer_window_tints', 'paynspray_paint', 'plaques', 'plate_base', 'plate_front_rear', 'plate_position',
  'respray_chs_frame', 'respray_eng_exh_tips', 'respray_ext_bedliner', 'respray_ext_bonnet', 'respray_ext_bumper_f',
  'respray_ext_bumper_r',
  'respray_ext_mirrors', 'respray_ext_roof', 'respray_ext_roof_colour', 'respray_ext_spoiler_body',
  'respray_ext_trim1', 'respray_int_stitching', 'respray_wheel_brake_caliper', 'restoration_bumper_f',
  'restoration_bumper_r', 'restoration_chassis', 'restoration_trim', 'rims', 'roof', 'roof_accessories',
  'roof_attachments', 'roof_spoiler', 'seats', 'skidplate', 'skirt_splitter', 'skirts', 'snorkel', 'splitter',
  'spoiler', 'steering', 'towing', 'tracker', 'transmission', 'truckbed_accessories', 'tyre_presets',
  'tyres_sidewall_sticker', 'wear_bodywork', 'wear_engine', 'wear_exhaust', 'wear_interior', 'wear_tires',
  'wear_wheels', 'wheel_rim_size', 'wing_mirrors', 'wings',
];
let _VMOD = null, _STORY = null;
const BUSY = Object.freeze(['busy']);                  // a container named but not free to take the rows
const gs = (g) => String(g);                           // a GUID's comparable text
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isInt = (x) => typeof x === 'bigint' || (typeof x === 'number' && Number.isInteger(x));
const rk = (li, pos) => `${li}:${pos}`;

export const _values = (x) => (Array.isArray(x) ? x : (x || {}).$data ?? []);

// json.dumps(x, sort_keys=True): a value's text with every object's keys sorted, BigInt as digits
function skey(x) {
  const sort = (v) => (Array.isArray(v) ? v.map(sort) : isObj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort(v[k])])) : v);
  return dumps(sort(x));
}

// [{list, pos, guid, parent, item, slot, key}] of every row, key being all its column values (in the list's column
// order). items_layout when the lists aren't columns of equal length.
export function _rows(inv) {
  const rows = [];
  LISTS.forEach((L, i0) => {
    const li = i0 + 1;
    const obj = isObj(inv) ? inv[L] : null;
    if (!isObj(obj) || [G, P, I, S].some((k) => !(k in obj))) throw new fl.FeatureError('items_layout');
    const cols = Object.entries(obj).map(([k, v]) => [k, _values(v)]);
    if (cols.some(([, v]) => !Array.isArray(v)) || new Set(cols.map(([, v]) => v.length)).size !== 1) throw new fl.FeatureError('items_layout');
    const n = cols[0][1].length;
    const cg = _values(obj[G]), cp = _values(obj[P]);
    const [ci, cs] = [I, S].map((k) => _values(obj[k]).map((x) => (isInt(x) ? u32(x) : x)));
    for (let i = 0; i < n; i++) {
      rows.push({ list: li, pos: i, guid: cg[i], parent: cp[i], item: ci[i], slot: cs[i], key: cols.map(([, v]) => skey(v[i])) });
    }
  });
  return rows;
}

// Map(slot hash -> vehicle item hash): slotid_vmod_<model>_base_<suffix> for every model the Garage knows.
export async function _vmod_slots() {
  if (_VMOD === null) {
    const garage = await import('./garage.mjs');
    const J = money.joaat;
    _VMOD = new Map();
    for (const m of garage.MODELS().values()) {
      if (m.name) for (const suf of VMOD_SUFFIXES) { const k = J(`slotid_vmod_${m.name}_base_${suf}`); if (!_VMOD.has(k)) _VMOD.set(k, u32(m.item)); }
    }
  }
  return _VMOD;
}

function _story_items() {
  if (_STORY === null) _STORY = new Set(data('itemcatalog').ITEMS.filter((e) => (e.tg || []).includes('story')).map((e) => parseInt(e.id, 16)));
  return _STORY;
}

// The plan for rows whose ParentIndex dangles, one group per dangling index: {remove: Map(list -> Set(pos)), reparent:
// Map('list:pos' -> new index), parents: new ParentGuids or null, ok, removed, reparented}.
export function _orphans(kept, parents, dangling, vmod) {
  const J = money.joaat;
  const by = (li, item, slot) => kept.filter((r) => r.list === li && r.item === item && r.slot === slot);
  const wardrobe = by(1, J('wardrobe'), J('slotid_wardrobe')), weapons = by(1, guns.CONTAINER, guns.CONTAINER_SLOT);
  const hasKids = new Set(parents.map(gs));
  const story = _story_items();
  const groups = new Map();
  for (const r of dangling) { if (!groups.has(r.parent)) groups.set(r.parent, []); groups.get(r.parent).push(r); }
  const plan = { remove: new Map(), reparent: new Map(), parents: null, ok: true, removed: 0, reparented: 0 };
  const newParents = [...parents], claimed = new Set();
  for (const idx of [...groups.keys()].sort((a, b) => Number(a) - Number(b))) {
    const rows = groups.get(idx);
    const inside = Number(idx) >= 0 && Number(idx) < parents.length;
    const kinds = new Map();                         // the containers the rows' list or slot name: key -> targets
    const add = (k, targets) => kinds.set(`${k}|${targets === BUSY ? 'busy' : targets.map(gs).join(',')}`, targets);
    for (const r of rows) {
      if (r.list === 4) add('wardrobe', wardrobe.map((c) => c.guid));
      else if (r.list === 3) add('weapons', weapons.map((c) => c.guid));
      else if (r.list === 1 && vmod.has(r.slot)) {
        const model = vmod.get(r.slot);
        const cars = kept.filter((c) => c.list === 2 && c.item === model).map((c) => c.guid);
        // a car that already has rows under it has its own parts: putting a second set there would be a guess
        add(`car:${model}`, cars.some((c) => hasKids.has(gs(c))) ? BUSY : cars);
      }
    }
    if (kinds.size > 1) { plan.ok = false; continue; }
    const targets = kinds.size ? [...kinds.values()][0] : [];
    if (targets !== BUSY && targets.length === 1) {   // (a) the one container the game keeps these rows under
      const g = targets[0];
      if (claimed.has(gs(g))) { plan.ok = false; continue; }
      claimed.add(gs(g));
      const at = newParents.findIndex((x) => gs(x) === gs(g));
      let to;
      if (at >= 0) {
        if (inside) { plan.ok = false; continue; }    // the dangling entry would be left with nothing under it
        to = at;
      } else if (inside) { newParents[Number(idx)] = g; to = Number(idx); }
      else { newParents.push(g); to = newParents.length - 1; }
      for (const r of rows) plan.reparent.set(rk(r.list, r.pos), to);
      plan.reparented += rows.length;
      continue;
    }
    if (targets === BUSY || targets.length) { plan.ok = false; continue; }   // two cars it could be, or one with parts
    // (b) the container is gone from the save: take the rows out, only if nothing is lost with them
    if (inside || rows.some((r) => r.list !== 1 || hasKids.has(gs(r.guid)) || story.has(r.item))) { plan.ok = false; continue; }
    for (const r of rows) { if (!plan.remove.has(r.list)) plan.remove.set(r.list, new Set()); plan.remove.get(r.list).add(r.pos); }
    plan.removed += rows.length;
  }
  if (newParents.length !== parents.length || newParents.some((x, i) => gs(x) !== gs(parents[i]))) plan.parents = newParents;
  return plan;
}

// {problems: {code: count}, drop: Map(list -> Set(pos)), items: new Items list or null, parent: Map('list:pos' -> new
// ParentIndex), parents: new ParentGuids or null, orphans: {removed, reparented}, fixable} for one inventory.
export function diagnose(inv, vmod) {
  const rows = _rows(inv);
  const items = _values(inv[money.K_ITEMS]), parents = _values(inv[money.K_PARENTS]);
  if (![...items, ...parents].every((x) => isInt(x))) throw new fl.FeatureError('items_layout');
  const probs = {};
  const inc = (k, n = 1) => { probs[k] = (probs[k] || 0) + n; };
  // exact copies of a row (same list, every column): later ones dropped
  const first = new Set(), dups = new Map();
  for (const r of rows) {
    const k = `${r.list}\u0000${r.key.join('\u0001')}`;
    if (first.has(k)) { if (!dups.has(r.list)) dups.set(r.list, new Set()); dups.get(r.list).add(r.pos); inc('duplicate_rows'); }
    else first.add(k);
  }
  const kept = rows.filter((r) => !dups.get(r.list)?.has(r.pos));
  // a GUID on two rows that differ
  const gc = new Map(); for (const r of kept) gc.set(gs(r.guid), (gc.get(gs(r.guid)) || 0) + 1);
  probs.guid_twice = [...gc.values()].filter((n) => n > 1).length;
  probs.parents_twice = parents.length - new Set(parents.map(gs)).size;
  // a parent index outside ParentGuids or at a GUID no row has
  const known = new Set(kept.map((r) => gs(r.guid)));
  const dangling = kept.filter((r) => !(Number(r.parent) >= 0 && Number(r.parent) < parents.length) || !known.has(gs(parents[Number(r.parent)])));
  probs.parent_dangling = dangling.length;
  const plan = dangling.length ? _orphans(kept, parents, dangling, vmod) : { remove: new Map(), reparent: new Map(), parents: null, ok: true, removed: 0, reparented: 0 };
  const drop = new Map();
  for (const li of new Set([...dups.keys(), ...plan.remove.keys()])) drop.set(li, new Set([...(dups.get(li) || []), ...(plan.remove.get(li) || [])]));
  // Items: later copies of an entry dropped, the dropped rows' entries dropped, positions numbered down
  const exists = new Set(rows.map((r) => r.pos * 16 + r.list));
  const want = new Map(); for (const r of kept) { const it = r.pos * 16 + r.list; want.set(it, (want.get(it) || 0) + 1); }
  const newPos = (li, p) => p - [...(drop.get(li) || [])].filter((x) => x < p).length;
  const seen = new Map(), newItems = [];
  for (const it0 of items) {
    const it = Number(it0), li = it & 0xf, pos = Math.floor(it / 16);
    if (!exists.has(it)) { inc('items_unknown'); newItems.push(it0); continue; }
    if (dups.get(li)?.has(pos)) continue;            // the entry of a dropped copy of a row
    seen.set(it, (seen.get(it) || 0) + 1);
    if (seen.get(it) > (want.get(it) || 0)) { inc('items_listed_twice'); continue; }
    if (plan.remove.get(li)?.has(pos)) continue;      // the entry of an orphan row taken out
    newItems.push(newPos(li, pos) * 16 + li);
  }
  probs.items_missing = [...want].reduce((n, [it, w]) => n + Math.max(0, w - (seen.get(it) || 0)), 0);
  // ParentGuids entries with nothing under them, after the plan
  const finalParents = plan.parents || parents;
  const used = new Set(kept.filter((r) => !plan.remove.get(r.list)?.has(r.pos)).map((r) => Number(plan.reparent.get(rk(r.list, r.pos)) ?? r.parent)));
  probs.parent_unused = dangling.length && !plan.ok ? 0 : finalParents.filter((_, i) => !used.has(i)).length;
  for (const k of Object.keys(probs)) if (!probs[k]) delete probs[k];
  const changedItems = newItems.length !== items.length || newItems.some((x, i) => String(x) !== String(items[i]));
  return { problems: probs, drop, items: changedItems ? newItems : null, parent: plan.reparent, parents: plan.parents,
    orphans: { removed: plan.removed, reparented: plan.reparented },
    fixable: Object.keys(probs).length > 0 && !UNFIXED.some((k) => k in probs) && plan.ok };
}

function _inventories(t) {
  try {
    return guns._inventories(t)[1];
  } catch (e) {
    if (e instanceof fl.FeatureError || e instanceof SyntaxError || e instanceof TypeError) throw new fl.FeatureError('items_layout');
    throw e;
  }
}

// ---------------------------------------------------------------- read
// Per character: state 'ok', 'repairable', 'damaged' or 'layout'; problems {code: count}; changes {rows, items,
// orphans, reparented}.
export async function read(b) {
  const vmod = await _vmod_slots();
  let invs;
  try { invs = _inventories(new fl.Save(b).text(SEC)); } catch (e) { if (!(e instanceof fl.FeatureError) && !(e instanceof money.SaveError)) throw e; invs = null; }
  const out = [];
  for (const [who, nth] of Object.entries(NTH)) {
    const c = { key: who, name: NAME[who], state: 'layout', problems: {}, changes: null };
    let d;
    try {
      if (invs === null || invs.length <= nth) throw new fl.FeatureError('items_layout');
      d = diagnose(invs[nth], vmod);
    } catch (e) {
      if (!(e instanceof fl.FeatureError)) throw e;
      out.push(c); continue;
    }
    c.problems = d.problems;
    const any = Object.keys(d.problems).length > 0;
    c.state = !any ? 'ok' : d.fixable ? 'repairable' : 'damaged';
    if (any) c.changes = { rows: d.problems.duplicate_rows || 0, items: d.problems.items_listed_twice || 0, orphans: d.orphans.removed, reparented: d.orphans.reparented };
    out.push(c);
  }
  return { feature: FEATURE, characters: out, risk: 'experimental', fixed: [...FIXED], unfixed: [...UNFIXED] };
}

// ---------------------------------------------------------------- apply
function _norm(choice) {
  const who = isObj(choice) ? choice.characters : null;
  if (!Array.isArray(who) || !who.length || who.some((w) => !Object.hasOwn(NTH, w))) throw new fl.FeatureError('bad_request');
  return [...new Set(who)].sort((a, b) => NTH[a] - NTH[b]);
}

// The parsed inventory the splice must give: the planned parent indices, the dropped positions out of each column,
// ParentGuids and Items as planned.
export function _expected(inv, d) {
  const exp = structuredClone(inv);
  LISTS.forEach((L, i0) => {
    const li = i0 + 1, dropped = d.drop.get(li) || new Set();
    const moved = new Map([...d.parent].filter(([k]) => Number(k.split(':')[0]) === li).map(([k, to]) => [Number(k.split(':')[1]), to]));
    if (!dropped.size && !moved.size) return;
    for (const [k, v] of Object.entries(exp[L])) {
      let vals = _values(v);
      if (k === P) vals = vals.map((x, i) => (moved.has(i) ? moved.get(i) : x));
      vals = vals.filter((_, i) => !dropped.has(i));
      if (Array.isArray(v)) exp[L][k] = vals; else v.$data = vals;
    }
  });
  if (d.items !== null) exp[money.K_ITEMS].$data = d.items;
  if (d.parents !== null) exp[money.K_PARENTS].$data = d.parents;
  return exp;
}

// The section text with one character's inventory repaired: tokens removed, parent indices, ParentGuids and Items
// written again; nothing else.
export async function _splice(t, nth, d) {
  const garage = await import('./garage.mjs');
  const [aInvs] = fl.walk(t, fl.CODE, fl.key(SEC), guns.K_INVS);
  const invAt = fl.elements(t, aInvs)[nth][0];
  const mem = new Map(fl.members(t, invAt).map(([k, vs, ve]) => [k, [vs, ve]]));
  const edits = [];
  LISTS.forEach((L, i0) => {
    const li = i0 + 1, dropped = d.drop.get(li) || new Set();
    const moved = new Map([...d.parent].filter(([k]) => Number(k.split(':')[0]) === li).map(([k, to]) => [Number(k.split(':')[1]), to]));
    if (!dropped.size && !moved.size) return;
    for (const [k, cvs, cve] of fl.members(t, mem.get(L)[0])) {
      if (!dropped.size && k !== P) continue;
      let [[s0, s1], toks] = garage._col_span(t, cvs, cve);
      if (k === P) toks = toks.map((tok, i) => (moved.has(i) ? String(moved.get(i)) : tok));
      edits.push([s0, s1, toks.filter((_, i) => !dropped.has(i)).join(',')]);
    }
  });
  if (d.items !== null) {
    const [[s0, s1]] = garage._col_span(t, ...mem.get(money.K_ITEMS));
    edits.push([s0, s1, d.items.map(String).join(',')]);
  }
  if (d.parents !== null) {
    const [[s0, s1], toks] = garage._col_span(t, ...mem.get(money.K_PARENTS));
    const old = _values(fl.payload(t, SEC)[guns.K_INVS][nth][money.K_PARENTS]);
    edits.push([s0, s1, d.parents.map((g, i) => (i < old.length && gs(old[i]) === gs(g) ? toks[i] : gs(g))).join(',')]);
  }
  for (const [s0, s1, nw] of edits.sort((x, y) => y[0] - x[0])) t = t.slice(0, s0) + nw + t.slice(s1);
  return t;
}

// Every row the plan doesn't take out is in the new inventory, in its order, the same in every column, but for the
// planned ParentIndex of a re-parented row; and no other row is there.
export function _rows_kept(old, nw, d) {
  const pcol = new Map(LISTS.map((L, i0) => [i0 + 1, Object.keys(old[L]).indexOf(P)]));
  const a = _rows(old).filter((r) => !d.drop.get(r.list)?.has(r.pos)), b = _rows(nw);
  if (a.length !== b.length || a.some((r, i) => r.list !== b[i].list)) return false;
  return a.every((x, i) => {
    const to = d.parent.get(rk(x.list, x.pos));
    const want = to === undefined ? x.key : x.key.map((v, j) => (j === pcol.get(x.list) ? dumps(to) : v));
    return want.length === b[i].key.length && want.every((v, j) => v === b[i].key[j]);
  });
}

// Deep equality where a Number and a BigInt of one value are equal (Python ints are one type).
const norm = (x) => (typeof x === 'bigint' ? `#${x}` : typeof x === 'number' && Number.isInteger(x) ? `#${x}` : Array.isArray(x) ? x.map(norm) : isObj(x) ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, norm(v)])) : x);
const same = (a, b) => isDeepStrictEqual(norm(a), norm(b));

// {characters: ['lucia', ...]} -> [Buffer, log]: each named character's inventory repaired, or FeatureError with nothing
// written.
export async function apply(b, choice) {
  const whoList = _norm(choice);
  const vmod = await _vmod_slots();
  const s = new fl.Save(b);
  let t = s.text(SEC);
  const log = [];
  for (const who of whoList) {
    const nth = NTH[who];
    const invs = _inventories(t);
    const d = diagnose(invs[nth], vmod);
    if (!Object.keys(d.problems).length) throw new fl.FeatureError('inventory_ok');
    if (!d.fixable) throw new fl.FeatureError('not_repairable');
    const exp = _expected(invs[nth], d);
    const t2 = await _splice(t, nth, d);
    let invs2;
    try { invs2 = _inventories(t2); } catch { throw new fl.FeatureError('verify_failed'); }
    if (!same(invs2[nth], exp) || invs2.length !== invs.length || invs.some((x, i) => i !== nth && !same(x, invs2[i])) || !_rows_kept(invs[nth], invs2[nth], d)) {
      throw new fl.FeatureError('verify_failed');
    }
    try {
      guns._view(invs2[nth], who);                  // all four rules kept now
    } catch (e) {
      if (!(e instanceof fl.FeatureError)) throw e;
      throw new fl.FeatureError(e.code === 'inventory_damaged' || e.message === 'inventory_damaged' ? 'not_repairable' : 'verify_failed');
    }
    if (Object.keys(diagnose(invs2[nth], vmod).problems).length) throw new fl.FeatureError('verify_failed');
    const nRows = d.problems.duplicate_rows || 0, nItems = d.problems.items_listed_twice || 0, o = d.orphans;
    const said = [...(nRows ? [`${nRows} copied rows`] : []), ...(nItems ? [`${nItems} repeated Items entries`] : []), ...(o.removed ? [`${o.removed} rows whose container is gone`] : [])];
    const to = [...(said.length ? [`${said.join(' and ')} taken out`] : []), ...(o.reparented ? [`${o.reparented} rows put back under their container`] : [])].join('; ');
    log.push({ what: 'items', feature: FEATURE, character: who, label: `Inventory fixed (${NAME[who]})`, from: '', to, rows: nRows, items: nItems,
      orphans: o.removed, reparented: o.reparented, experimental: true });
    t = t2;
  }
  s.set_text(SEC, t);
  const out = s.build();
  const s2 = new fl.Save(out), s0 = new fl.Save(b);      // every other section byte for byte as it was
  if (s2.secs.length !== s0.secs.length || s0.secs.some((x, i) => i !== s0.index(SEC) && x !== s2.secs[i]) || s2.text(SEC) !== t) throw new fl.FeatureError('verify_failed');
  return [out, log];
}
