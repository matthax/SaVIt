// Port of NotHGM/save-garage engine/nails.py (GPL-3.0, with the additional terms in NOTICE). The nail salon (Save
// Garage 1.56.0, Wardrobe and gear): Lucia's manicure (fingernails) and pedicure (toenails), read from the save and
// changed the way the game's salon keeps them. Experimental: not tested on a PS5.
//
// Why: a game-written save keeps exactly ONE nail polish row per character at slotid_wardrobe_fingernails 0x908CE235
// (the manicure) and, where a pedicure was bought, one at slotid_wardrobe_toenails 0x6D815602, under the wardrobe
// container, and the salon swaps that one row when a new polish is bought. A save that never bought a manicure has NO
// row at the slot: natural nails. "Add everything" in older versions dropped every nail polish into the slot, all
// owned and none applied, which can stick the salon.
//
// apply(b, {lucia: {manicure: id | 'none', pedicure: id | 'none'}, jason: {...}}), any kind left out. It only ever
// takes nail polish rows out, through the Remove path (items.remove): it never makes a row, a GUID or an EquippedFlags
// value, and never writes the look records. Per character and kind:
//   a polish id (one the character owns at that slot) -> keep only that row, taking every other one at the slot out;
//   'none' -> take every nail polish row at the slot out, back to natural nails.
// The nails on offer are the ones the character already owns in this save: the catalogue has no game-written nail
// polish to add from, so a new one is bought at the salon in the game.
//
// Refused (FeatureError, nothing written): bad_request; not_offered (a polish the character doesn't own at that slot);
// whatever items.remove raises (items_layout, verify_failed). A save whose inventory can't be read reports a per
// character 'problem' in read() and refuses in apply().
import * as fl from './featurelib.mjs';
import * as guns from './guns.mjs';
import * as items from './items.mjs';
import * as money from './money.mjs';
import * as P from './player.mjs';

export const FEATURE = 'nails';
// the kind the player picks -> its wardrobe slot. Both are Lucia's in a game-written save; Jason has no nail polish
// rows, so his kinds read empty and a pick for him refuses not_offered.
export const KINDS = { manicure: 0x908ce235, pedicure: 0x6d815602 };
export const LABEL = { manicure: 'Fingernails', pedicure: 'Toenails' };
export const WHO = ['lucia', 'jason'];
const hex8 = (n) => (n >>> 0).toString(16).padStart(8, '0');
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

// one character's removable nail polish rows at a slot: main-list rows under the wardrobe the Remove path takes out
export const _rows = (v, slot) => v.rows.filter((r) => r.slot === slot && ['nail_polish', 'toenail_polish'].includes(items._shop_kind(r, v)));
const _view = (invs, who) => guns._view(invs[guns.NTH[who]], who);
function invsOf(b) {
  try { return guns._inventories(new fl.Save(b).text(money.SEC_INV))[1]; } catch (e) {
    if (e instanceof fl.FeatureError || e instanceof money.SaveError || e instanceof TypeError || e instanceof RangeError) return null;
    throw e;
  }
}

// {feature, risk, characters: {who: {key, name, problem, kinds: {kind: {slot, applied, count, rows: [{id, name, applied}]}}}}}.
// applied is the id of the one row the game marks worn (EquippedFlags true), or null when no row is flagged (as in an
// "Add everything" save, where many are owned and none applied).
export function read(b) {
  const out = { feature: FEATURE, risk: 'experimental', characters: {} };
  const invs = invsOf(b);
  for (const who of WHO) {
    const c = { key: who, name: P.NAME[who], problem: null, kinds: {} };
    out.characters[who] = c;
    if (invs === null) { c.problem = 'items_layout'; continue; }
    let st;
    try { st = new items._State(invs[guns.NTH[who]], who); } catch (e) {
      if (!(e instanceof fl.FeatureError)) throw e;
      c.problem = e.code; continue;
    }
    for (const [kind, slot] of Object.entries(KINDS)) {
      const rows = _rows(st.view, slot);
      let applied = null;
      const lst = rows.map((r) => {
        const eq = st.eq.get(r.guid) === true;
        const hx = hex8(r.item);
        if (eq && applied === null) applied = hx;
        return { id: hx, name: items._shop_name(r.item) || null, applied: eq };
      });
      c.kinds[kind] = { slot: hex8(slot), applied, count: rows.length, rows: lst };
    }
  }
  return out;
}

// [[who, kind, keep id or null for 'none']] from the edit, after checking each against what the save holds
function _norm(b, edit) {
  if (!isObj(edit)) throw new fl.FeatureError('bad_request');
  const invs = invsOf(b);
  if (invs === null) throw new fl.FeatureError('items_layout', "the inventory can't be read");
  const out = [];
  for (const [who, v] of Object.entries(edit)) {
    if (!WHO.includes(who) || !isObj(v)) throw new fl.FeatureError('bad_request');
    let view;
    try { view = _view(invs, who); } catch (e) {
      if (e instanceof fl.FeatureError) throw new fl.FeatureError(e.code === 'guns_layout' ? 'items_layout' : e.code);
      throw e;
    }
    for (const [kind, pick] of Object.entries(v)) {
      if (!(kind in KINDS)) throw new fl.FeatureError('bad_request');
      if (pick === null || pick === undefined) continue;
      const owned = new Set(_rows(view, KINDS[kind]).map((r) => hex8(r.item)));
      if (pick === 'none') { out.push([who, kind, null]); continue; }
      if (typeof pick !== 'string') throw new fl.FeatureError('bad_request');
      const hx = pick.slice(0, 2).toLowerCase() === '0x' ? pick.slice(2).toLowerCase() : pick.toLowerCase();
      if (!/^[0-9a-f]{8}$/.test(hx)) throw new fl.FeatureError('bad_request');
      if (!owned.has(hx)) {
        throw new fl.FeatureError('not_offered', `${hx} isn't a nail polish ${P.NAME[who]} owns in this save, so it can't be kept. Buy it at the salon in the game first.`);
      }
      out.push([who, kind, hx]);
    }
  }
  return out;
}

// keeps the one nail polish picked (taking the others out) or takes them all out ('none'), through items.remove
export function apply(b, edit) {
  const picks = _norm(b, edit);
  if (!picks.length) return [b, []];
  const invs = invsOf(b);
  const drop = new Map();                                    // who -> Set of item hex
  const summary = [];                                        // [who, kind, keep, how many taken out]
  for (const [who, kind, keep] of picks) {
    const ids = _rows(_view(invs, who), KINDS[kind]).map((r) => hex8(r.item));
    const gone = ids.filter((h) => h !== keep);
    if (gone.length) { if (!drop.has(who)) drop.set(who, new Set()); for (const h of gone) drop.get(who).add(h); }
    summary.push([who, kind, keep, new Set(gone).size]);
  }
  const remove = [...drop.keys()].sort().flatMap((who) => [...drop.get(who)].sort().map((h) => ({ owner: who, item: h })));
  if (!remove.length) return [b, []];
  const [out, rlog] = items.remove(b, { remove });
  if (out === b || out.equals(b)) return [b, []];
  for (const x of rlog) delete x.bytes;
  const log = [];
  for (const [who, kind, keep, n] of summary) {
    if (!n) continue;
    const kept = keep ? items._shop_name(parseInt(keep, 16)) : null;
    log.push({ what: FEATURE, feature: FEATURE, character: who, kind, label: `${LABEL[kind]} (${P.NAME[who]})`,
      to: keep ? kept || `Polish ${keep}` : 'Natural (no polish)', kept: keep, removed: n, experimental: true });
  }
  log.push(...rlog);
  if (log.length) log[0].bytes = out.length - b.length;
  return [out, log];
}
