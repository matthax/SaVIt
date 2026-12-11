// Port of NotHGM/save-garage engine/copyedits.py (GPL-3.0, with the additional terms in NOTICE). Copy the edits made
// on one save to other saves (Save Garage GitHub issue #27).
//
// An edit names a place in its own save: an ammo row, a stat's row and table indices. The same thing sits somewhere
// else in another save, so each edit is matched by what it is, not where it was:
//   * money (SaVIt's shape, {kind, character, to}): the same account or wallet, set to the same amount, at most what
//     that save allows; an account that save hasn't got is left out.
//   * ammo: the same ammo type for the same character, at most its full load in that save. A type the character
//     doesn't carry there is left out.
//   * missingAmmo: ordinary ammo types that save's characters don't carry yet; types already carried there are
//     dropped, and a character whose inventory that save can't change is left out with the reason.
//   * stats: the same stat (its base, qualifier and owner hashes), set to the same value.
//   * World and Completion choices ("12:00", "full", "all", a level), SaVIt's own character edits (savit: skills, the
//     special meter, the relationship) and guns the other save can still take (by id) are copied as they are; a part
//     that save can't take is left out.
//   * items: the entries that save can still take; what its character has already is dropped, and an entry it refuses
//     is left out with the reason.
//   * consumables: the consumables that save's characters have fewer of than the most; the ones they carry in full
//     there are dropped.
//   * outfits: as many outfits as that save has empty outfit slots, placed as outfits.mjs places them; one it has
//     already is dropped, one left without an empty slot there is left out (slot_in_use).
//   * garage: the cars, edition cars and properties, never a spot: a spot belongs to one save's garages, so each car
//     goes to the first free spot of the other save's garages. A property or an edition car that save has, and a car
//     whose model it has, are dropped. Plate changes, moves, mods, untrack and untag name one save's own cars, so they
//     aren't copied.
//   * Save data browser edits (raw) and the edits that repair or remove one save's own things (Fix, removals, looks)
//     are not copied: they name one save's own structure.
// Before returning, each save's edits are applied to a copy of it (the edit pipeline, nothing written), and for the
// Autosave the result must stay within AUTOSAVE_MAX (autosave_too_big). If that fails, every part is tried on its own
// and the parts that fail are left out, each with the reason.
import * as ammo_add from './ammo.mjs';
import * as consumables from './consumables.mjs';
import * as fl from './featurelib.mjs';
import * as garage from './garage.mjs';
import * as gpv from './garagepolicevariants.mjs';
import * as guns from './guns.mjs';
import * as items from './items.mjs';
import * as money from './money.mjs';
import * as outfits from './outfits.mjs';
import * as savedit from './savedit.mjs';
import * as savedit_ammo from './savedit_ammo.mjs';
import * as M from '../money.mjs';

export const PARTS = ['money', 'ammo', 'stats', 'world', 'completion', 'savit', 'guns', 'items', 'consumables', 'missingAmmo', 'outfits', 'garage'];
// the edits keys that name one save's own things, left out with this reason
export const NOT_COPIED = { raw: 'raw', fixInventory: 'own_save', gunGear: 'own_save', removeItems: 'own_save', removeClothing: 'own_save',
  fixVariants: 'own_save', nails: 'own_save', storyHair: 'own_save', barber: 'own_save', tattoos: 'own_save', lookRepair: 'own_save', storyFixes: 'own_save',
  outfitEditor: 'outfit_slots' };   // a slot's outfit: Save to a file and Load from a file in the other save's Outfit editor
const NOT_COPIED_LABEL = { raw: 'Save data', fixInventory: 'Inventory repair', gunGear: 'Weapon gear', removeItems: 'Items removed', removeClothing: 'Clothes removed',
  fixVariants: 'Weapon unlock repair', nails: 'Nails', storyHair: 'Story hair', barber: 'Barber', tattoos: 'Tattoos', lookRepair: 'Look repair', storyFixes: 'Story fixes', outfitEditor: 'Outfit editor' };

const clone = (x) => structuredClone(x);
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const label = (ch, fallback) => (isObj(ch) && ch.label) || fallback;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const hexid = (x) => (Number.isInteger(x) ? fl.hexid(x) : String(x).toLowerCase().replace('0x', ''));
const counter = (xs) => { const m = new Map(); for (const x of xs) m.set(x, (m.get(x) || 0) + 1); return [...m].sort((a, z) => (a[0] < z[0] ? -1 : a[0] > z[0] ? 1 : 0)); };

function _stat_index(b) {
  const [groups, tables] = savedit.stat_rows(new fl.Save(b).text(fl.STATS));
  const where = new Map();
  for (const [g, G] of Object.entries(groups)) {
    for (let r = 0; r < G.value.length; r++) where.set(`${g}|${tables.base[G.base[r]]}|${tables.qual[G.qual[r]]}|${tables.owner[G.owner[r]]}`, r);
  }
  return [groups, tables, where];
}

// money: SaVIt's own edits ({kind, character, to}, lib/sg/apply.mjs moneyApply) name the account, not its place
export function _money(src, dst, changes, skipped) {
  const s = new fl.Save(dst), text = (id) => (s.has(id) ? s.text(id) : null);
  const d_items = M.scan(text).items.filter((x) => x.kind !== 'other');
  const out = [];
  for (const ch of changes || []) {
    const name = label(ch, ch?.kind === 'cash' ? `${cap(String(ch.character || ''))}'s wallet` : cap(String(ch?.kind || 'money')));
    const dt = d_items.find((x) => x.kind === ch?.kind && (ch.kind !== 'cash' || x.character === ch.character));
    if (!dt) { skipped.push({ part: 'money', label: name, why: 'not_in_save' }); continue; }
    let to = Math.round(Number(ch.to));
    const nc = { ...ch };
    delete nc.stacks; delete nc.repair;
    if (ch.stacks && (dt.maxStacks ?? 0) > (dt.max ?? 0)) nc.stacks = true;   // only where that save's account can take them
    if (ch.repair && dt.foreignBoxes) nc.repair = true;
    const lim = nc.stacks ? dt.maxStacks : dt.max;
    if (lim !== undefined && lim !== null) to = Math.min(to, lim);
    if (to === dt.value && !nc.repair && !dt.stuck) continue;       // that save already has this amount
    out.push({ ...nc, to });
  }
  return out;
}

export function _ammo(src, dst, changes, skipped) {
  const s_rows = savedit_ammo.ammo(new fl.Save(src).text(money.SEC_INV));
  const d_rows = savedit_ammo.ammo(new fl.Save(dst).text(money.SEC_INV));
  const out = [];
  for (const ch of changes || []) {
    const a = s_rows.find((x) => x.inv === ch?.inv && x.idx === ch?.idx);
    const d = a && d_rows.find((x) => x.inv === a.inv && x.type === a.type);
    if (!d) { skipped.push({ part: 'ammo', label: label(ch, 'Ammo'), why: 'not_carried' }); continue; }
    const nv = Math.min(Math.round(Number(ch.newValue)), d.max);
    if (nv === d.value) continue;
    out.push({ inv: d.inv, idx: d.idx, value: d.value, newValue: nv, label: label(ch, d.label) });
  }
  return out;
}

export function _stats(src, dst, changes, skipped) {
  if (!changes?.length) return [];
  const [sg, st] = _stat_index(src);
  const [dg, dt, dw] = _stat_index(dst);
  const prot = savedit.money_bases(dt.base);          // the money stats are found by name, as money.mjs finds them
  const out = [];
  for (const ch of changes) {
    const g = ch?.group, r = Number.isInteger(ch?.row) ? ch.row : parseInt(ch?.row ?? -1, 10);
    const G = sg[g];
    if (!G || !(r >= 0 && r < G.value.length)) { skipped.push({ part: 'stats', label: label(ch, 'Stat'), why: 'not_found' }); continue; }
    const dr = dw.get(`${g}|${st.base[G.base[r]]}|${st.qual[G.qual[r]]}|${st.owner[G.owner[r]]}`);
    if (dr === undefined) { skipped.push({ part: 'stats', label: label(ch, 'Stat'), why: 'not_in_save' }); continue; }
    const D = dg[g];
    if (savedit.is_protected(g, D.base[dr], prot)) continue;
    if (savedit._same(D.type, D.value[dr], savedit.coerce(D.type, ch.newValue))) continue;
    out.push({ group: g, row: dr, base: D.base[dr], qual: D.qual[dr], owner: D.owner[dr], value: D.value[dr], newValue: ch.newValue, label: label(ch, '') });
  }
  return out;
}

export function _guns(dst, choice, skipped) {
  if (!isObj(choice)) return {};
  const rd = guns.read(dst);
  const chars = Object.fromEntries((rd.characters || []).map((c) => [c.key, c]));
  const out = {}, seen = { lucia: new Set(), jason: new Set() };
  const bucket = (src_map, field, fmt, why) => {
    const res = {};
    for (const who of ['lucia', 'jason']) {
      const want = (src_map || {})[who];
      if (!want || (Array.isArray(want) && !want.length)) continue;
      const avail = ((chars[who] || {})[field] || []).map((g) => g.id).filter((i) => !seen[who].has(i));
      const avail_set = new Set(avail);
      if (want === 'all') { if (avail.length) { res[who] = avail; for (const i of avail) seen[who].add(i); } continue; }
      const ids = Array.isArray(want) ? want : [];
      const keep = [];
      for (const i of ids) if (avail_set.has(i) && !seen[who].has(i)) { keep.push(i); seen[who].add(i); }
      const dropped = ids.filter((i) => !seen[who].has(i)).length;
      if (dropped) skipped.push({ part: 'guns', label: fmt(cap(who)), why, count: dropped });
      if (keep.length) res[who] = keep;
    }
    return res;
  };
  // copy first (preserves the other character's customized gun), then verified, then experimental recipes
  const copied = bucket(choice.copy, 'copyable', (w) => `Copied guns (${w})`, 'not_in_save');
  const verified = bucket(choice, 'offered', (w) => `Guns (${w})`, 'not_offered');
  const exp = bucket(choice.experimental, 'experimental', (w) => `Experimental guns (${w})`, 'not_offered');
  const legend = bucket(choice.legendary, 'legendary', (w) => `Legendary weapons (${w})`, 'not_offered');
  Object.assign(out, verified);
  if (Object.keys(legend).length) out.legendary = legend;
  if (Object.keys(exp).length) out.experimental = exp;
  if (Object.keys(copied).length) out.copy = copied;
  const so = choice.standout;                           // standout weapons, for both characters: the ones ready there
  if (so && !(Array.isArray(so) && !so.length)) {
    const ready = ((rd.standout || {}).weapons || []).filter((w) => w.state === 'ready').map((w) => w.id);
    const keep = so === 'all' ? ready : Array.isArray(so) ? so.filter((i) => ready.includes(i)) : [];
    const dropped = so === 'all' ? 0 : Array.isArray(so) ? so.length - keep.length : 0;
    if (dropped) skipped.push({ part: 'guns', label: 'Standout weapons', why: 'not_offered', count: dropped });
    if (keep.length) out.standout = keep;
  }
  return out;
}

// the entries of an items choice that save can still take
export function _items(dst, choice, skipped) {
  if (!choice || (isObj(choice) && !Object.keys(choice).length)) return {};
  let entries, res;
  try { [entries, res] = items.classify(dst, choice); } catch (e) {
    if (!(e instanceof money.SaveError)) throw e;
    skipped.push({ part: 'items', label: 'Items', why: e.code || e.message || 'refused' }); return {};
  }
  const keep = entries.map((e, k) => [e, res[k]]).filter(([, r]) => r === 'add')
    .map(([[w, i, g]]) => ({ owner: w, item: fl.hexid(i), ...(g !== null && g !== undefined ? { gun: fl.hexid(g) } : {}) }));
  for (const [why, n] of counter(res.filter((r) => r !== 'add' && r !== 'has'))) skipped.push({ part: 'items', label: 'Items', why, count: n });
  return keep.length ? { add: keep } : {};
}

// per character, the consumables it has fewer of than the most there ('all' as those ids)
export function _consumables(dst, choice, skipped) {
  if (!choice) return {};
  if (!isObj(choice)) { skipped.push({ part: 'consumables', label: 'Consumables', why: 'bad_request' }); return {}; }
  const out = {};
  for (const c of consumables.read(dst).characters) {
    const want = choice[c.key];
    if (!want || (Array.isArray(want) && !want.length)) continue;
    if (c.problem) { skipped.push({ part: 'consumables', label: `Consumables (${c.name})`, why: c.problem }); continue; }
    const ids = want === 'all' ? null : Array.isArray(want) ? new Set(want.map((x) => String(x).toLowerCase().replace('0x', ''))) : new Set();
    const keep = c.consumables.filter((x) => ['add', 'raise'].includes(x.state) && (ids === null || ids.has(x.id))).map((x) => x.id);
    if (keep.length) out[c.key] = keep;
  }
  return out;
}

// per character, the ordinary ammo types it doesn't carry yet ('all' as those ids)
export function _missing_ammo(dst, choice, skipped) {
  if (!choice) return {};
  if (!isObj(choice)) { skipped.push({ part: 'missingAmmo', label: 'Missing ammo', why: 'bad_request' }); return {}; }
  const out = {};
  for (const c of ammo_add.read(dst).characters) {
    const want = choice[c.key];
    if (!want || (Array.isArray(want) && !want.length)) continue;
    if (c.problem) { skipped.push({ part: 'missingAmmo', label: `Missing ammo (${c.name})`, why: c.problem }); continue; }
    const ids = want === 'all' ? null : Array.isArray(want) ? new Set(want.map((x) => String(x).toLowerCase().replace('0x', ''))) : new Set();
    const keep = c.missing.filter((x) => ids === null || ids.has(x.id)).map((x) => x.id);
    if (keep.length) out[c.key] = keep;
  }
  return out;
}

// per character, the outfits that find an empty outfit slot there ('all' as those ids)
export function _outfits(dst, choice, skipped) {
  if (!choice || (isObj(choice) && !Object.keys(choice).length)) return {};
  let entries, res;
  try { [entries, res] = outfits.classify(dst, choice); } catch (e) {
    if (!(e instanceof money.SaveError)) throw e;
    skipped.push({ part: 'outfits', label: 'Saved outfits', why: e.code || e.message || 'refused' }); return {};
  }
  const out = {};
  entries.forEach(([who, oid], k) => { if (res[k] === 'add') (out[who] ||= []).push(oid); });
  const left = entries.map(([who], k) => [who, res[k]]).filter(([, r]) => r !== 'add' && r !== 'has');
  for (const [wr, n] of counter(left.map(([w, r]) => `${w}\u0000${r}`))) {
    const [who, why] = wr.split('\u0000');
    skipped.push({ part: 'outfits', label: `Saved outfits (${cap(who)})`, why, count: n });
  }
  return out;
}

// a garage choice as that save can take it: every add without its spot, and without what that save has already
export function _garage(dst, choice, skipped) {
  if (!choice) return {};
  if (!isObj(choice)) { skipped.push({ part: 'garage', label: 'Garage', why: 'bad_request' }); return {}; }
  const r = garage.read(dst);
  if (r.problem) { skipped.push({ part: 'garage', label: 'Garage', why: r.problem }); return {}; }
  const have_props = new Set(r.properties.filter((p) => p.owned).map((p) => p.id));
  const exp_props = new Set(r.properties.filter((p) => p.experimental).map((p) => p.id));
  const have_models = new Set(r.catalogue.filter((c) => c.owned).map((c) => c.model));
  const have_editions = new Set(r.editionCars.filter((e) => e.owned).map((e) => e.model));
  const exp_editions = new Set(r.editionCars.filter((e) => e.experimental).map((e) => e.model));
  const give = [];
  for (const x of (choice.properties || {}).give || []) { const pid = hexid(x); if (!have_props.has(pid) && !give.includes(pid)) give.push(pid); }
  const adds = [];
  for (let a of choice.add || []) {
    if (!isObj(a) || !('model' in a)) continue;
    if ('standout' in a) { skipped.push({ part: 'garage', label: 'Standout vehicles', why: 'standout_needs_spot' }); continue; }
    a = Object.fromEntries(Object.entries(a).filter(([k]) => k !== 'spot'));
    const m = hexid(a.model);
    if (!a.slotModel && !a.police && (a.edition ? have_editions : have_models).has(m)) continue;   // that save has it
    // a police look or variant goes to the engine, which tells a police Tempesta from the plain one
    adds.push(a);
  }
  const out = {};
  if (adds.length) out.add = adds;
  if (give.length) out.properties = { ...(choice.properties || {}), give };
  // the tracker removal goes to a save it can still be written to; untag, untrack, mods, moves and plates name one
  // save's own cars by record id, so they are not copied
  if (choice.tracker === true) {
    if ((r.tracker || {}).state === 'available') out.tracker = true;
    else skipped.push({ part: 'garage', label: 'Tracker removal', why: `tracker_${(r.tracker || {}).state}` });
  }
  if (Object.keys(out).length && give.some((p) => exp_props.has(p))) out.experimental = true;
  // keep the opt-in for experimental edition cars and added-car customizations that survive the copy
  if (choice.experimental === true && adds.some((a) => (a.edition && exp_editions.has(hexid(a.model))) || a.mods || a.siren || a.owner)) out.experimental = true;
  // a car with only a game data record, a new police look and the police spec of a model no PS5 has shown it on keep
  // the opt-in they were made with
  if (choice.experimental === true && adds.some((a) => _garage_exp_add(garage, a))) out.experimental = true;
  return out;
}

// true for an add only garage.mjs's experimental lets in (ScooterBrothers calls, no-record adds, unseen models, game
// data builds, new police looks, police specs, an add-on's car where the save has no sign of the add-on)
export function _garage_exp_add(G, a) {
  if (a.slotModel || a.armed || a.record === 'none') return true;
  const p = (x) => { const s = String(x).toLowerCase().replace('0x', ''); return /^[0-9a-f]+$/.test(s) ? parseInt(s, 16) >>> 0 : NaN; };
  const mh = p(a.model), v = a.variant ? p(a.variant) : null;
  if (Number.isNaN(mh) || Number.isNaN(v)) return false;
  if (a.policeSpec && !G.POLICE_SPEC_PS5.has(mh)) return true;
  const model = G.MODELS().get(mh) || {};
  if (!a.edition && model.tag === 'edition') return true;   // an add-on's car: experimental where the save has no sign of it
  if (v !== null && gpv.BY_KEY().get(v)?.experimental) return true;
  if (!a.edition && !a.police && !a.policeSpec && model.tag === 'garage_unseen' && !G.SPECIAL_VEHICLES.includes(mh)) return true;
  return !a.police && !a.edition && (G._donor(mh, false) || {}).source === 'gamedata';
}

// null when the edit pipeline takes these edits on that save (and the result stays within `limit` bytes), else the
// refusal's code
async function _try(dst, edits, limit) {
  try {
    const { apply } = await import('./apply.mjs');
    const [out] = await apply(dst, edits);
    if (limit !== null && limit !== undefined && out.length > limit) return 'autosave_too_big';
    return null;
  } catch (e) {
    if (e instanceof money.SaveError) return e.code || e.message || 'refused';
    return e?.name || 'Error';                           // anything else: the part is left out, never the save broken
  }
}

// edits (lib/sg/apply.mjs's shape) made on the save src (bytes) -> [the same edits for the save dst, skipped].
// skipped: [{part, label, why}] for each edit or part left out. limit: the most bytes the result may have (the
// Autosave's AUTOSAVE_MAX), or null.
export async function translate(src, dst, edits, limit = null) {
  const skipped = [];
  const out = { money: _money(src, dst, edits.money, skipped), ammo: _ammo(src, dst, edits.ammo, skipped), stats: _stats(src, dst, edits.stats, skipped) };
  for (const k of ['world', 'completion']) if (isObj(edits[k]) && Object.keys(edits[k]).length) out[k] = clone(edits[k]);
  if (edits.savit?.length) out.savit = clone(edits.savit);
  const parts = [['guns', _guns], ['items', _items], ['consumables', _consumables], ['missingAmmo', _missing_ammo], ['outfits', _outfits], ['garage', _garage]];
  for (const [k, f] of parts) { const v = f(dst, edits[k], skipped); if (Object.keys(v).length) out[k] = v; }
  for (const [k, why] of Object.entries(NOT_COPIED)) {
    const v = edits[k];
    if (!v || (Array.isArray(v) && !v.length) || (isObj(v) && !Object.keys(v).length)) continue;
    if (k === 'raw') for (const c of v) skipped.push({ part: 'raw', label: label(c, 'Save data'), why });
    else skipped.push({ part: k, label: NOT_COPIED_LABEL[k], why });
  }
  if ((await _try(dst, out, limit)) === null) return [out, skipped];
  // something doesn't fit that save: try each part on its own and leave out the ones it refuses
  const pieces = [...out.money.map((_, i) => ['money', i]), ...out.ammo.map((_, i) => ['ammo', i])];
  if (out.stats.length) pieces.push(['stats', null]);
  for (const k of ['world', 'completion']) for (const kk of Object.keys(out[k] || {})) pieces.push([k, kk]);
  for (const k of ['savit', 'guns', 'items', 'consumables', 'missingAmmo', 'outfits', 'garage']) if (out[k]) pieces.push([k, null]);
  const bad = [];
  for (const [part, k] of pieces) {
    const one = part === 'money' || part === 'ammo' ? { [part]: [out[part][k]] } : part === 'world' || part === 'completion' ? { [part]: { [k]: out[part][k] } } : { [part]: out[part] };
    const why = await _try(dst, one, limit);
    if (why) bad.push([part, k, why]);
  }
  bad.sort((a, z) => (a[0] < z[0] ? -1 : a[0] > z[0] ? 1 : (Number.isInteger(z[1]) ? z[1] : 0) - (Number.isInteger(a[1]) ? a[1] : 0)));
  for (const [part, k, why] of bad) {
    if (part === 'money' || part === 'ammo') { const [ch] = out[part].splice(k, 1); skipped.push({ part, label: label(ch, cap(part)), why }); }
    else if (part === 'world' || part === 'completion') { delete out[part][k]; skipped.push({ part, label: k, why }); }
    else { if (part === 'stats') out.stats = []; else delete out[part]; skipped.push({ part, label: part, why }); }
  }
  for (const k of ['world', 'completion']) if (out[k] && !Object.keys(out[k]).length) delete out[k];
  if ((await _try(dst, out, limit)) !== null) throw new money.SaveError('copy_failed');
  return [out, skipped];
}

// how many changes an edits object holds, counted the way the page counts them
export function count(edits) {
  const len = (x) => (Array.isArray(x) ? x.length : 0);
  let n = len(edits.money) + len(edits.ammo) + len(edits.stats) + len(edits.savit);
  for (const [k, v] of Object.entries(edits.world || {})) {
    n += (k === 'levels' || k === 'growth') && isObj(v) ? Object.values(v).reduce((t, c) => t + Object.keys(c || {}).length, 0)
      : (k === 'lucia' || k === 'jason') && isObj(v) ? Object.keys(v || {}).length : 1;
  }
  n += Object.keys(edits.completion || {}).length;
  const g = edits.guns || {};
  n += ['lucia', 'jason'].reduce((t, w) => t + len(g[w]), 0);
  for (const sub of ['experimental', 'copy', 'legendary']) n += Object.values(g[sub] || {}).reduce((t, v) => t + len(v), 0);
  n += len(g.standout);
  n += len((edits.items || {}).add);
  n += Object.values(edits.consumables || {}).reduce((t, v) => t + len(v), 0);
  n += Object.values(edits.missingAmmo || {}).reduce((t, v) => t + len(v), 0);
  n += Object.values(edits.outfits || {}).reduce((t, v) => t + (Array.isArray(v) ? v.length : isObj(v) ? len(v.add) + len(v.clear) : 0), 0);
  const ga = edits.garage || {};
  n += len(ga.add) + len((ga.properties || {}).give) + len(ga.plates) + (ga.tracker === true ? 1 : 0);
  n += (ga.upgrades || []).reduce((t, u) => t + (isObj(u) ? len(u.add) : 0), 0);
  n += (ga.mods || []).reduce((t, m) => t + (isObj(m) ? Object.keys(m.set || {}).length : 0), 0);
  n += len(ga.sirens) + len(ga.owners) + len(ga.moves) + len(ga.specs);
  return n;
}
