// Port of NotHGM/save-garage engine/tattoos.py (GPL-3.0, with the additional terms in NOTICE). Tattoos (Save Garage
// 1.55.0, the Wardrobe and gear section's Tattoos list): give Lucia or Jason any tattoo their tattoo parlours sell, or
// take one off, written the way the game writes a bought tattoo.
//
// How the game writes a tattoo (Save Garage's scan of 39 game-written saves):
//   1. The inventory: one main-list row under the character's wardrobe container, at slotid_tattoo, Quantities 1, plus
//      its Items entry. The main list and Items keep each container's children together, in the order they came, so a
//      tattoo bought last is the wardrobe's last main-list child and its Items entry the last of the wardrobe's
//      children. Exactly one tattoo row per character has EquippedFlags true: the last tattoo row.
//   2. PlayerAppearance: the tattoo as a kit {KitName: tattoo, StateName: BASE} at the END of the character's look
//      records that follow the tattoos (FOLLOW_RECORDS: those holding every tattoo the character has; the base look
//      always). Record 765d2dbe ("Significant Other") is a look of its own, left alone when adding.
// Owned and worn are one state in the game, so the row and the kit are always written, and taken out, together.
//
// apply(b, {add: [{owner, item}], remove: [{owner, item}]}): removals first, then additions; read back after both.
// Taking one off isn't limited to the character's own parlours: any tattoo the character has can go (a kit is only
// ever taken out for a tattoo, so no garment kit goes). Read back: the inventory value for value against the expected
// one, PlayerAppearance parses to the old one plus or minus exactly the planned kits, every other section the same,
// and read() shows each tattoo owned and worn (added) or neither (removed), or nothing is written.
//
// Refused (FeatureError, nothing written): not_offered (with a detail naming the tattoo), tattoo_layout (with a
// detail), item_limit, guid_overflow, bad_request, verify_failed.
//
// How many at once: no look record in Save Garage's saves holds more than 17 tattoo kits (SEEN_MOST) or more than 60
// kits in all (KITS_MOST); a report says all tattoos at once render none. Nothing is refused for it: read() gives
// 'seenMost', 'kitsMost' and each character's 'lookKits' so the page warns.
//
// Risk: not tested on a PS5. The 100 tattoos seen in game-written saves (SEEN) are written the game's own way; the
// others the same way, but the game has never been seen holding them. Taking a tattoo off is experimental for all.
import * as fl from './featurelib.mjs';
import * as guns from './guns.mjs';
import * as items from './items.mjs';
import * as money from './money.mjs';
import * as P from './player.mjs';
import * as TD from './tattoodata.mjs';
import { big, loads } from './py.mjs';

export const FEATURE = 'tattoos';
export const SLOT = 0x1e13e02c;                                    // slotid_tattoo
export const BASE = P.KIT_BASE;
export const LOOK_RECORDS = [0x13cbed55, 0x2750d0b2, 0x3db5f65a];  // the look records that carry tattoos
export const EXTRA_RECORD = 0xa714bf1a;                            // carries them too in some saves: only when it holds them already
export const FOLLOW_RECORDS = [...LOOK_RECORDS, EXTRA_RECORD];
export const BASE_RECORD = 0x3db5f65a;
const LOOKS = P.LOOKS, K_OUTFITS = P.K_OUTFITS, K_SAVED = P.K_SAVED, K_KITS = P.K_KITS, K_KIT = P.K_KIT, K_STATE = P.K_KIT_STATE;
const G = money.K_GUID, F = money.K_FLAG;
export const WHO = ['lucia', 'jason'];
const NAME = P.NAME;
export const RETIRED = new Set([0xf2fb1fc8, 0x444bc268, 0x331e200d]);   // the Wreath, in Jason's pool but on no parlour's list
export const SEEN_MOST = 17, KITS_MOST = 60;
// the tattoos seen owned and worn in game-written saves
export const SEEN = new Set(`00875c50 02a95f3b 0378e43c 06c55c6c 0b405a7c 125e4a37 1650852d 1681dc8f 16aa589b 1ae720c5 1b4b89d4 1d0ac77c
  1d164075 1f3c29c6 20989039 229a0ef7 24988d7d 26fbdecd 2d1479a3 2d1e7d52 2d36f97e 2e85dbf0 2ec820b7 2eec8a83
  3245c896 38379935 438efe82 4d17a931 4ea24b17 56583771 5c0ceafe 5c15b969 5c7ebe78 67215a51 6e086a46 6e3313db
  7090a260 748b7f50 75a2b66e 75ad0958 768488cf 7b5df603 7c24b4f3 7c3754ae 7d20ee66 7d5eaa53 862d8acd 8a9290c3
  8cd09e38 8ed2ddd0 90fb728b 93c4985e 940c1071 95ba96a9 95fdd20a 964e87c0 9744fa41 97baf5df 980baafb 98ac8891
  9c22f740 9c36603a 9f099a9c a38ee84f a490da55 a516645a a7470e81 a868059d ab3501b2 b28e41a5 b316b30f b56b616e
  b5b742a6 b7001402 bc077d0c bda7cd33 bf476e82 c34a93fd c62659dd c84d8134 d4d80399 d5bda4aa d9093af3 daf5130d
  dbbbc476 dc6cd1fc dfab263d e6cd04cd e77a393f eba8fa2b f07a91be f1ab0542 f2fb1fc8 f3187c1c f559ff05 f76b5ecd
  f776a66c f9297892 fb7850e1 0274b368`.split(/\s+/).filter(Boolean).map((x) => parseInt(x, 16)));
// id -> what the page shows and the rules use; way: 'game' (seen in a game-written save) or 'experimental'
export const OFFER = new Map(Object.entries(TD.TATTOOS).map(([i, [w, n, s, g, sh]]) => {
  const h = parseInt(i, 16);
  return [h, { id: i, who: w, name: n, style: s === null ? null : TD.STYLES[s], group: g, shelf: sh, retired: RETIRED.has(h), seen: SEEN.has(h), way: SEEN.has(h) ? 'game' : 'experimental' }];
}));
const hex8 = (n) => (Number(n) >>> 0).toString(16).padStart(8, '0');
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const _bad = (detail) => new fl.FeatureError('tattoo_layout', detail);
const whoAt = (i) => Object.keys(guns.NTH).find((w) => guns.NTH[w] === i) ?? null;
const withoutInvs = (top) => Object.fromEntries(Object.entries(top).filter(([k]) => k !== guns.K_INVS));

// 'Name (Style)' of an OFFER entry, for logs and refusals
export const label = (o) => { const n = o.name || `Tattoo with no name ${o.id}`; return o.style ? `${n} (${o.style})` : n; };
// label() of any tattoo id: an OFFER entry's, else the catalogue's or the game's name, else its hash
export function label_of(h) {
  const o = OFFER.get(h);
  if (o !== undefined) return label(o);
  return items._shop_name(h) || `Tattoo 0x${hex8(h).toUpperCase()}`;
}

// ---------------------------------------------------------------- the inventory
// [items._State, [tattoo rows of the main list, in list order]] of one character, or tattoo_layout
function _inventory(invs, who) {
  let st;
  try { st = new items._State(invs[guns.NTH[who]], who); } catch (e) {
    if (e instanceof fl.FeatureError || e instanceof TypeError) throw _bad(`${NAME[who]}'s inventory can't be read the way the game writes it (${e.code || e.message})`);
    throw e;
  }
  if (st.wardrobe === null) throw _bad(`${NAME[who]}'s wardrobe container isn't in the inventory`);
  const rows = st.view.rows.filter((r) => r.slot === SLOT).sort((a, z) => a.list - z.list || a.pos - z.pos);
  const inv = invs[guns.NTH[who]], qty = new Map();
  for (const L of guns.LISTS) {
    const cols = inv[L], gs = items._column(cols[G]), qs = items._column(cols[money.K_QTY]);
    for (let i = 0; i < Math.min(gs.length, qs.length); i++) qty.set(big(gs[i]), qs[i]);
  }
  for (const r of rows) {                                  // an owned tattoo as the game writes it, or nothing is touched
    if (r.list !== 1 || r.parent_guid !== st.wardrobe || st.kids.get(r.guid)?.length || Number(qty.get(r.guid)) !== 1) {
      throw _bad(`an owned tattoo of ${NAME[who]}'s (0x${hex8(r.item).toUpperCase()}) isn't stored as the game stores one`);
    }
  }
  return [st, rows];
}

// ---------------------------------------------------------------- PlayerAppearance
// Map(record -> [[start, end] of its IncludedKits array, [[kit, state, [start, end]]] or null]) for every look record of
// `who`. A FOLLOW_RECORDS record not as the game writes it is tattoo_layout; any other record whose kits can't be read
// that way is null (left alone, unless it holds a tattoo being taken out).
export function _looks(t, who) {
  try {
    const [s] = fl.walk(t, fl.CODE, fl.key(LOOKS), K_OUTFITS);
    const found = [];
    for (const [es] of fl.elements(t, s)) {
      const m = P._spans(t, es);
      if ('$key' in m && P._hash_of(t, m.$key) === P.OUTFIT_KEY[who]) found.push(m);
    }
    if (found.length !== 1 || !(K_SAVED in found[0])) throw _bad(`${NAME[who]}'s look entry isn't in PlayerAppearance exactly once`);
    const out = new Map();
    for (const [rs] of fl.elements(t, found[0][K_SAVED][0])) {
      const r = P._spans(t, rs);
      const key = '$key' in r ? P._hash_of(t, r.$key) : null;
      const strict = FOLLOW_RECORDS.includes(key);
      if (key === null || !(K_KITS in r) || t[r[K_KITS][0]] !== '[') {
        if (strict) throw _bad(`${NAME[who]}'s look record ${hex8(key)} isn't laid out as the game writes it`);
        continue;
      }
      if (out.has(key)) throw _bad(`${NAME[who]}'s look record ${hex8(key)} is there twice`);
      let kits = [];
      for (const [ks, ke] of fl.elements(t, r[K_KITS][0])) {
        const km = t[ks] === '{' ? P._spans(t, ks) : {};
        const keys = Object.keys(km);
        const kh = keys.length === 2 && keys[0] === K_KIT && keys[1] === K_STATE ? P._hash_of(t, km[K_KIT]) : null;
        const sh = kh !== null ? P._hash_of(t, km[K_STATE]) : null;
        if (kh === null || sh === null) {
          if (strict) throw _bad(`a kit in ${NAME[who]}'s look record ${hex8(key)} isn't laid out as the game writes one`);
          kits = null; break;
        }
        kits.push([kh, sh, [ks, ke]]);
      }
      out.set(key, [r[K_KITS], kits]);
    }
    return out;
  } catch (e) {
    if (e instanceof fl.FeatureError) { if (e.code === 'tattoo_layout') throw e; throw _bad("PlayerAppearance isn't laid out as the game writes it"); }
    throw e;
  }
}

// the look records a new tattoo goes into (see FOLLOW), in record order
function _follow(recs, rows) {
  const owned = new Set(rows.map((r) => r.item));
  const kitted = new Map([...recs].filter(([, [, kits]]) => kits?.length).map(([k, [, kits]]) => [k, new Set(kits.map(([x]) => x))]));
  const worn = [...owned].filter((h) => [...kitted.values()].some((ks) => ks.has(h)));
  const out = worn.length ? FOLLOW_RECORDS.filter((k) => kitted.has(k) && worn.every((h) => kitted.get(k).has(h))) : LOOK_RECORDS.filter((k) => kitted.has(k));
  if (kitted.has(BASE_RECORD) && !out.includes(BASE_RECORD)) out.push(BASE_RECORD);
  return out;
}

export const _kit_token = (h) => `{"${K_KIT}":{"$data":"0x${hex8(h)}"},"${K_STATE}":{"$data":"0x${hex8(BASE)}"}}`;

// everything the read and the writes need about one character, or tattoo_layout
function _character(invs, lt, who) {
  const [st, rows] = _inventory(invs, who);
  const recs = _looks(lt, who);
  if (!recs.get(BASE_RECORD)?.[1]?.length) throw _bad(`${NAME[who]}'s base look (3db5f65a) has no kits yet, so the game hasn't written a look a tattoo can join`);
  return { st, rows, recs, follow: _follow(recs, rows) };
}

// ---------------------------------------------------------------- read
// the tattoos offered, in name order per character (the same for every save)
export function offer() {
  const k = (o) => [o.who, o.name === null ? 1 : 0, (o.name || '').toLowerCase(), o.style || '', o.id];
  const cmp = (a, z) => { const x = k(a), y = k(z); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1; return 0; };
  return [...OFFER.values()].map((o) => ({ ...o })).sort(cmp);
}

// a tattoo id: one in either character's stock, or a catalogue tattoo
export function _is_tattoo(h) {
  const e = items.ITEMS.get(h);
  return OFFER.has(h) || (e !== undefined && e.k === 'tattoo');
}

// {feature, risk, offer, seenMost, kitsMost, characters: {who: {problem, detail, lookKits, have: {id: {owned, worn,
// flag}}, other: [ids], otherHave: {id: {owned, worn, flag, name}}, looks: [records a new tattoo goes into]}}, problem,
// detail}. Read only. worn: the kit is in the base look; lookKits: how many kits the base look holds now.
export function read(b) {
  const out = { feature: FEATURE, risk: 'experimental', offer: offer(), characters: {}, problem: null, detail: null, seenMost: SEEN_MOST, kitsMost: KITS_MOST };
  let invs, lt;
  try {
    const s = new fl.Save(b);
    invs = guns._inventories(s.text(money.SEC_INV))[1];
    lt = s.text(LOOKS);
  } catch (e) {
    if (e instanceof fl.FeatureError) { out.problem = 'tattoo_layout'; out.detail = e.detail || e.code; return out; }
    if (e instanceof money.SaveError || e instanceof TypeError || e instanceof RangeError || e instanceof SyntaxError) { out.problem = 'tattoo_layout'; out.detail = String(e.message).slice(0, 200); return out; }
    throw e;
  }
  for (const who of WHO) {
    const c = out.characters[who] = { problem: null, detail: null, have: {}, other: [], otherHave: {}, looks: [] };
    let ch;
    try { ch = _character(invs, lt, who); } catch (e) {
      if (e instanceof fl.FeatureError) { c.problem = e.code; c.detail = e.detail ?? null; continue; }
      if (e instanceof TypeError || e instanceof RangeError) { c.problem = 'tattoo_layout'; c.detail = String(e.message).slice(0, 200); continue; }
      throw e;
    }
    const base = new Set(ch.recs.get(BASE_RECORD)[1].map(([k]) => k));
    const flagged = new Set(ch.rows.filter((r) => ch.st.eq.get(r.guid) === true).map((r) => r.item));
    const kitted = new Set();
    for (const [, kits] of ch.recs.values()) for (const [k] of kits || []) kitted.add(k);
    const ids = new Set([...ch.rows.map((r) => r.item), ...[...kitted].filter((h) => OFFER.has(h) || _is_tattoo(h))]);
    for (const h of [...ids].sort((a, z) => a - z)) {
      const o = OFFER.get(h);
      const hv = { owned: ch.rows.some((r) => r.item === h), worn: base.has(h), flag: flagged.has(h) };
      if (o === undefined || o.who !== who) {
        c.other.push(hex8(h));
        c.otherHave[hex8(h)] = { ...hv, name: o !== undefined || items._shop_name(h) ? label_of(h) : null };
        continue;
      }
      c.have[hex8(h)] = hv;
    }
    c.looks = ch.follow.map(hex8);
    c.lookKits = ch.recs.get(BASE_RECORD)[1].length;
  }
  return out;
}

// ---------------------------------------------------------------- the choice
function _pick(e, verb) {
  if (!isObj(e) || Object.keys(e).length !== 2 || !('owner' in e) || !('item' in e) || !WHO.includes(e.owner)) throw new fl.FeatureError('bad_request');
  const h = items._hex(e.item), who = e.owner, o = OFFER.get(h);
  if (verb === 'taken off' && h !== 0x82b672d2) return [who, h];   // any tattoo the character has: _remove checks it is one
  if (o === undefined) {
    if (h === 0x82b672d2) throw new fl.FeatureError('not_offered', '0x82B672D2 is the text label of the Wreath, not a tattoo: pick one of its three styles instead');
    throw new fl.FeatureError('not_offered', `0x${hex8(h).toUpperCase()} isn't a tattoo the tattoo parlours sell, so it isn't ${verb}`);
  }
  if (o.who !== who) throw new fl.FeatureError('not_offered', `${label(o)} is one of ${NAME[o.who]}'s tattoos: ${NAME[who]}'s tattoo parlours don't sell it, so it isn't ${verb}`);
  return [who, h];
}

// [[[who, item]] to add, [[who, item]] to remove], each once, from {add: [...], remove: [...]}
export function _choice(choice) {
  if (!isObj(choice) || Object.keys(choice).some((k) => k !== 'add' && k !== 'remove')) throw new fl.FeatureError('bad_request');
  const adds = [], removes = [];
  for (const [k, verb, out] of [['add', 'added', adds], ['remove', 'taken off', removes]]) {
    const v = choice[k] ?? [];
    if (!Array.isArray(v)) throw new fl.FeatureError('bad_request');
    for (const e of v) {
      const p = _pick(e, verb);
      if (!out.some(([w, h]) => w === p[0] && h === p[1])) out.push(p);
    }
  }
  if (adds.some(([w, h]) => removes.some(([w2, h2]) => w === w2 && h === h2))) throw new fl.FeatureError('bad_request', 'a tattoo is both added and taken off in one edit');
  return [adds, removes];
}

// ---------------------------------------------------------------- shared helpers
// set EquippedFlags of main-list rows (setf: Map(row position -> bool)) in the nth inventory's text, token for token
function _list1_flags(t, nth, inv, setf) {
  if (!setf.size) return t;
  const [s] = fl.walk(t, fl.CODE, fl.key(money.SEC_INV), guns.K_INVS);
  const [a] = fl.elements(t, s)[nth];
  const mem = fl.members(t, a);
  const ik = Object.keys(inv);
  if (mem.length !== ik.length || mem.some(([k], i) => k !== ik[i])) throw new fl.FeatureError('items_layout');
  const vs = mem.find(([k]) => k === guns.LISTS[0])[1];
  const fvs = fl.members(t, vs).find(([k]) => k === F)[1];
  const toks = items._array_tokens(t, fvs);
  for (const [pos, v] of setf) {
    if (toks[pos] !== 'true' && toks[pos] !== 'false') throw new fl.FeatureError('items_layout');
    toks[pos] = v ? 'true' : 'false';
  }
  return items._rewrite_array(t, fvs, toks);
}

// a copy of the parsed inventory with those main-list EquippedFlags set (what _list1_flags must give)
function _with_flags(inv, setf) {
  const exp = structuredClone(inv), col = exp[guns.LISTS[0]][F];
  const vals = Array.isArray(col) ? col : col.$data;
  for (const [pos, v] of setf) vals[pos] = v;
  return exp;
}

// Map(position -> bool) so that `last` (a row position, or null for none) is the only flagged tattoo row
function _flag_plan(st, rows, last) {
  const out = new Map();
  for (const r of rows) {
    const want = r.pos === last;
    if ((st.eq.get(r.guid) === true) !== want) out.set(r.pos, want);
  }
  return out;
}

function _same_outside(s0, s1, edited) {
  s0.ents.forEach((e, i) => { if (!edited.has(e[0] >>> 0) && s0.secs[i] !== s1.secs[i]) throw new fl.FeatureError('verify_failed'); });
}

// the new PlayerAppearance section parses to the old one with exactly the planned kit changes. want: Map(`${who}|${record}`
// -> [kits added at the end, Set of kit positions taken out])
function _verify_looks(lt, lt2, want) {
  let exp, nw;
  try { exp = loads(lt); nw = loads(lt2); } catch { throw new fl.FeatureError('verify_failed'); }
  const kh = (x) => parseInt(isObj(x) ? x.$data : x, 16);
  for (const [wk, [adds, drops]] of want) {
    const [who, k] = wk.split('|'), rec = Number(k);
    const e = exp[fl.CODE][fl.key(LOOKS)][K_OUTFITS].find((x) => kh(x.$key) === P.OUTFIT_KEY[who]);
    const r = e[K_SAVED].find((x) => '$key' in x && kh(x.$key) === rec);
    r[K_KITS] = r[K_KITS].filter((_, i) => !drops.has(i));
    for (const h of adds) r[K_KITS].push({ [K_KIT]: { $data: `0x${hex8(h)}` }, [K_STATE]: { $data: `0x${hex8(BASE)}` } });
  }
  if (!guns._jsonEq(exp, nw)) throw new fl.FeatureError('verify_failed');
}

// ---------------------------------------------------------------- remove
// take the tattoos out. only: the look records to take the kits out of (tests rebuild a save from before a tattoo with
// it); null, every record that holds one.
export function _remove(b, removes, only = null) {
  const s = new fl.Save(b);
  const it = s.text(money.SEC_INV), lt = s.text(LOOKS);
  const [top, invs] = guns._inventories(it);
  const log = [], plans = {}, kit_drops = new Map();          // `${who}|${record}` -> [positions]
  for (const who of WHO) {
    const want = removes.filter(([w]) => w === who).map(([, h]) => h);
    if (!want.length) continue;
    const ch = _character(invs, lt, who), { st, rows } = ch;
    for (const h of want) {                                   // a kit is only taken out for a tattoo, never for a garment
      if (!_is_tattoo(h) && !rows.some((r) => r.item === h)) throw new fl.FeatureError('not_offered', `0x${hex8(h).toUpperCase()} isn't a tattoo ${NAME[who]} has, so it isn't taken off`);
    }
    const drop = rows.filter((r) => want.includes(r.item));
    for (const [k, [span, kits]] of ch.recs) {
      if (only !== null && !only.includes(k)) continue;
      if (kits === null) {
        if (want.some((h) => lt.slice(span[0], span[1]).includes(`0x${hex8(h)}`))) throw _bad(`${NAME[who]}'s look record ${hex8(k)} holds the tattoo but isn't laid out as the game writes it`);
        continue;
      }
      const pos = kits.map(([x], i) => (want.includes(x) ? i : -1)).filter((i) => i >= 0);
      if (pos.length) kit_drops.set(`${who}|${k}`, pos);
    }
    if (drop.length) {
      if (drop.some((r) => st.kids.has(r.guid))) throw _bad(`a tattoo row of ${NAME[who]}'s has a row under it`);
      const left = rows.filter((r) => !drop.includes(r));
      const was = drop.some((r) => st.eq.get(r.guid) === true);
      const setf = was && left.length ? _flag_plan(st, left, left[left.length - 1].pos) : new Map();
      plans[who] = [drop.map((r) => r.pos).sort((a, z) => a - z), setf];
    }
    for (const h of want) {
      const row = drop.some((r) => r.item === h);
      const looks = [...kit_drops].filter(([wk, pos]) => wk.startsWith(`${who}|`) && pos.some((i) => ch.recs.get(Number(wk.split('|')[1]))[1][i][0] === h)).map(([wk]) => hex8(Number(wk.split('|')[1])));
      if (row || looks.length) {
        log.push({ what: 'items', step: FEATURE, label: `Tattoo taken off (${NAME[who]}): ${label_of(h)}`, from: 1, to: 0, character: who, item: hex8(h), row, looks, way: 'experimental', experimental: true });
      }
    }
  }
  if (!log.length) return [b, []];
  let it2 = it;
  for (const who of Object.keys(plans).sort((a, z) => guns.NTH[z] - guns.NTH[a])) {
    const nth = guns.NTH[who], [pos, setf] = plans[who];
    const t1 = _list1_flags(it2, nth, invs[nth], setf);
    it2 = items._drop_edit(t1, nth, invs[nth], { 1: new Set(pos) });
  }
  if (Object.keys(plans).length) {
    const [top2, invs2] = guns._inventories(it2);
    if (invs2.length !== invs.length || !guns._jsonEq(withoutInvs(top2), withoutInvs(top))) throw new fl.FeatureError('verify_failed');
    invs.forEach((a, i) => {
      const z = invs2[i], who = whoAt(i);
      if (!(who in plans)) { if (!guns._jsonEq(a, z)) throw new fl.FeatureError('verify_failed'); return; }
      const [pos, setf] = plans[who];
      items._drop_verify(_with_flags(a, setf), z, who, { 1: new Set(pos) });
    });
  }
  let lt2 = lt;
  const rewrites = [];                                      // each record's kit array, written again without the kits
  for (const [wk, pos] of kit_drops) {
    const [who, k] = wk.split('|');
    const [[a, z], kits] = _looks(lt, who).get(Number(k));
    const kept = kits.filter((_, i) => !pos.includes(i)).map(([, , [ks, ke]]) => lt.slice(ks, ke));
    rewrites.push([a, z, `[${kept.join(',')}]`]);
  }
  for (const [a, z, tok] of rewrites.sort((x, y) => y[0] - x[0])) lt2 = lt2.slice(0, a) + tok + lt2.slice(z);
  _verify_looks(lt, lt2, new Map([...kit_drops].map(([k, v]) => [k, [[], new Set(v)]])));
  const s0 = new fl.Save(b);
  if (it2 !== it) s.set_text(money.SEC_INV, it2);
  s.set_text(LOOKS, lt2);
  const out = s.build();
  _same_outside(s0, new fl.Save(out), new Set([money.SEC_INV >>> 0, LOOKS >>> 0]));
  _flag_check(out, Object.keys(plans).filter((w) => plans[w][1].size));
  return [out, log];
}

// ---------------------------------------------------------------- add
// [the main-list position a new wardrobe row goes to, the Items index its entry goes to], as the game places a bought
// tattoo: right after the wardrobe's last main-list child, and its entry right after the last Items entry of any of the
// wardrobe's children
function _places(inv, st) {
  const pg = items._column(inv[money.K_PARENTS]);
  const wi = pg.findIndex((x) => big(x) === st.wardrobe);
  if (wi < 0) throw _bad("the wardrobe holds nothing yet, so the game hasn't laid out a place for a bought tattoo");   // Save Garage: an uncaught ValueError
  const par = Object.fromEntries(guns.LISTS.map((L, i) => [i + 1, items._column(inv[L][money.K_PARENT]).map(Number)]));
  const kids1 = par[1].map((x, i) => (x === wi ? i : -1)).filter((i) => i >= 0);
  const row_at = kids1.length ? kids1[kids1.length - 1] + 1
    : items._column(inv[guns.LISTS[0]][G]).findIndex((x) => big(x) === st.wardrobe) + 1;   // no main-list child yet: after the wardrobe row
  const arr = items._column(inv[money.K_ITEMS]).map(Number);
  const kid_entries = arr.map((e, i) => (par[e & 15]?.[e >> 4] === wi ? i : -1)).filter((i) => i >= 0);
  return [row_at, kid_entries.length ? kid_entries[kid_entries.length - 1] + 1 : arr.length];
}

// the new rows [item, flag] laid out the game's way -> [row_at, item_at, {column: [values]}, new Items entries, the
// whole new Items array]
function _insert_plan(inv, st, nw, next_guid) {
  const [row_at, item_at] = _places(inv, st);
  const wi = items._column(inv[money.K_PARENTS]).findIndex((x) => big(x) === st.wardrobe);
  const vals = { [G]: [], [money.K_PARENT]: [], [money.K_ITEM]: [], [money.K_SLOT]: [], [money.K_QTY]: [], [F]: [] };
  for (const [h, eq] of nw) {
    for (const [k, v] of [[G, next_guid()], [money.K_PARENT, wi], [money.K_ITEM, h], [money.K_SLOT, SLOT], [money.K_QTY, 1], [F, eq]]) vals[k].push(v);
  }
  const n = nw.length;
  const moved = items._column(inv[money.K_ITEMS]).map(Number).map((e) => ((e & 15) === 1 && e >> 4 >= row_at ? (((e >> 4) + n) << 4) | 1 : e));
  const entries = Array.from({ length: n }, (_, k) => ((row_at + k) << 4) | 1);
  return [row_at, item_at, vals, entries, [...moved.slice(0, item_at), ...entries, ...moved.slice(item_at)]];
}

// insert the new main-list values at row_at in every main-list column and write the new Items array, token for token
function _insert_edit(t, nth, inv, row_at, vals, items_new) {
  const [s] = fl.walk(t, fl.CODE, fl.key(money.SEC_INV), guns.K_INVS);
  const [a] = fl.elements(t, s)[nth];
  const mem = fl.members(t, a), ik = Object.keys(inv);
  if (mem.length !== ik.length || mem.some(([k], i) => k !== ik[i])) throw new fl.FeatureError('items_layout');
  for (const [k, vs] of [...mem].reverse()) {
    if (k === money.K_ITEMS) {
      const olds = new Map(items._array_tokens(t, vs).map((x) => [parseInt(x, 10), x]));
      t = items._rewrite_array(t, vs, items_new.map((e) => olds.get(e) ?? String(e)));
    } else if (k === guns.LISTS[0]) {
      const cm = fl.members(t, vs);
      const want = Object.keys(vals);
      if (cm.length !== want.length || !cm.every(([c]) => want.includes(c))) throw new fl.FeatureError('items_layout');
      for (const [ck, cvs] of [...cm].reverse()) {
        const toks = items._array_tokens(t, cvs);
        toks.splice(row_at, 0, ...vals[ck].map(items._token));
        t = items._rewrite_array(t, cvs, toks);
      }
    }
  }
  return t;
}

function _expected_insert(old_inv, row_at, vals, items_new) {
  const exp = structuredClone(old_inv);
  for (const [ck, v] of Object.entries(exp[guns.LISTS[0]])) {
    const col = Array.isArray(v) ? v : (v.$data ||= []);
    col.splice(row_at, 0, ...vals[ck]);
  }
  const col = exp[money.K_ITEMS];
  if (Array.isArray(col)) exp[money.K_ITEMS] = [...items_new]; else col.$data = [...items_new];
  return exp;
}

function _add(b, adds) {
  const s = new fl.Save(b);
  const it = s.text(money.SEC_INV), lt = s.text(LOOKS);
  const [top, invs] = guns._inventories(it);
  const nw = {}, flags = {}, kits_add = new Map(), log = [], states = {};
  for (const who of WHO) {
    const want = adds.filter(([w]) => w === who).map(([, h]) => h);
    if (!want.length) continue;
    const ch = _character(invs, lt, who), { st, rows, recs } = ch;
    const have = new Set(rows.map((r) => r.item));
    const new_rows = want.filter((h) => !have.has(h));
    for (const h of want) {
      const row = new_rows.includes(h);
      const add_to = ch.follow.filter((k) => !recs.get(k)[1].some(([x]) => x === h));
      for (const k of add_to) { const wk = `${who}|${k}`; if (!kits_add.has(wk)) kits_add.set(wk, []); kits_add.get(wk).push(h); }
      if (row || add_to.length) {
        const o = OFFER.get(h);
        log.push({ what: 'items', step: FEATURE, label: `Tattoo added (${NAME[who]}): ${label(o)}`, from: '', to: 1, character: who, item: o.id, row,
          looks: add_to.map(hex8), way: o.way, experimental: true });
      }
    }
    if (new_rows.length) {
      const n_items = items._column(invs[guns.NTH[who]][money.K_ITEMS]).length;
      if (items.item_over(n_items, new_rows.length)) throw items.item_limit(who, n_items, new_rows.length);
      nw[who] = new_rows.map((h) => [h, h === new_rows[new_rows.length - 1]]);   // the last new row takes the flag
      flags[who] = _flag_plan(st, rows, null);                                   // from the row that had it
      states[who] = st;
    }
  }
  if (!log.length) return [b, []];
  // 1. the flag moves, then the rows where the game puts a bought tattoo
  let it2 = it;
  if (Object.keys(nw).length) {
    for (const who of Object.keys(nw).sort((a, z) => guns.NTH[z] - guns.NTH[a])) it2 = _list1_flags(it2, guns.NTH[who], invs[guns.NTH[who]], flags[who]);
    const [, invs1] = guns._inventories(it2);
    let [high, used, low] = items._console(invs1);
    const next_guid = () => {
      for (;;) {
        low += 1n;
        if (low > BigInt(fl.M32)) throw new fl.FeatureError('guid_overflow');
        const u = (high << 32n) | low;
        if (!used.has(u)) { used.add(u); return items._signed(u); }
      }
    };
    const laid = {};
    for (const who of Object.keys(nw).sort((a, z) => guns.NTH[a] - guns.NTH[z])) laid[who] = _insert_plan(invs1[guns.NTH[who]], states[who], nw[who], next_guid);
    for (const who of Object.keys(nw).sort((a, z) => guns.NTH[z] - guns.NTH[a])) {
      const [row_at, , vals, , items_new] = laid[who];
      it2 = _insert_edit(it2, guns.NTH[who], invs1[guns.NTH[who]], row_at, vals, items_new);
    }
    const [top2, invs2] = guns._inventories(it2);
    if (invs2.length !== invs.length || !guns._jsonEq(withoutInvs(top2), withoutInvs(top))) throw new fl.FeatureError('verify_failed');
    invs.forEach((a, i) => {
      const z = invs2[i], who = whoAt(i);
      if (!(who in nw)) { if (!guns._jsonEq(a, z)) throw new fl.FeatureError('verify_failed'); return; }
      if (!guns._jsonEq(_with_flags(a, flags[who]), invs1[i])) throw new fl.FeatureError('verify_failed');
      const [row_at, , vals, , items_new] = laid[who];
      const ka = Object.keys(a), kz = Object.keys(z);
      if (!guns._jsonEq(z, _expected_insert(invs1[i], row_at, vals, items_new)) || ka.length !== kz.length || ka.some((k, j) => k !== kz[j])) throw new fl.FeatureError('verify_failed');
      try { guns._view(z, who); } catch (e) { if (e instanceof fl.FeatureError) throw new fl.FeatureError('verify_failed'); throw e; }
    });
  }
  // 2. the kits, at the end of each record, from the end of the section back so every span found stays put
  let lt2 = lt;
  const inserts = [];
  for (const [wk, hs] of kits_add) {
    const [who, k] = wk.split('|');
    const [[, ke], kits] = _looks(lt, who).get(Number(k));
    inserts.push([ke - 1, (kits.length ? ',' : '') + hs.map(_kit_token).join(',')]);
  }
  for (const [at, tok] of inserts.sort((x, y) => y[0] - x[0])) lt2 = lt2.slice(0, at) + tok + lt2.slice(at);
  _verify_looks(lt, lt2, new Map([...kits_add].map(([k, v]) => [k, [v, new Set()]])));
  const s0 = new fl.Save(b);
  if (it2 !== it) s.set_text(money.SEC_INV, it2);
  s.set_text(LOOKS, lt2);
  const out = s.build();
  _same_outside(s0, new fl.Save(out), new Set([money.SEC_INV >>> 0, LOOKS >>> 0]));
  _flag_check(out, Object.keys(nw));
  return [out, log];
}

// ---------------------------------------------------------------- apply
// choice: {add: [{owner: 'lucia' | 'jason', item: '<8 hex>'}], remove: [...]} -> [new Buffer, log]. The removals go
// first, then the additions; read back after both.
export function apply(b, choice) {
  const [adds, removes] = _choice(choice);
  if (!adds.length && !removes.length) return [b, []];
  let out = b, log = [];
  if (removes.length) { const [o, l1] = _remove(out, removes); out = o; log = log.concat(l1); }
  if (adds.length) { const [o, l2] = _add(out, adds); out = o; log = log.concat(l2); }
  if (!log.length) return [b, []];
  const after = read(out);                                   // read back: each one owned and worn, or neither
  if (after.problem) throw new fl.FeatureError('verify_failed');
  for (const [want, lst] of [[true, adds], [false, removes]]) {
    for (const [who, h] of lst) {
      const c = after.characters[who];
      if (c.problem) throw new fl.FeatureError('verify_failed');
      const hv = c.have[hex8(h)] || c.otherHave[hex8(h)] || { owned: false, worn: false };
      if (hv.owned !== want || hv.worn !== want) throw new fl.FeatureError('verify_failed');
    }
  }
  log[0].bytes = out.length - b.length;
  return [out, log];
}

// after a write that moved the flag: each of those characters' only flagged tattoo row is the last one
function _flag_check(b, whos) {
  const [, invs] = guns._inventories(new fl.Save(b).text(money.SEC_INV));
  for (const who of whos) {
    const [st, rows] = _inventory(invs, who);
    if (rows.length) {
      const flagged = rows.filter((r) => st.eq.get(r.guid) === true).map((r) => r.pos);
      if (flagged.length !== 1 || flagged[0] !== rows[rows.length - 1].pos) throw new fl.FeatureError('verify_failed');
    }
  }
}
