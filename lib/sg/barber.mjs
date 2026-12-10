// Port of NotHGM/save-garage engine/barber.py (GPL-3.0, with the additional terms in NOTICE). The Barber (Save Garage
// 1.55.0, Wardrobe and gear): Lucia's and Jason's hairstyle and hair colour, Jason's beard and beard colour, and Lucia's
// brows and lashes, from what the game's barbers sell them and from their own story looks. Experimental: not tested on
// a PS5.
//
// What the game writes when a character buys a style or a colour:
//   1. the inventory: the character keeps exactly ONE main-list row at each barber slot, under the wardrobe container
//      (hair style 68146fbf, hair colour c428c925; Jason also beard 1eeeb258, beard colour 104ddb0a). Buying another
//      one takes the old row out and puts a row for the new item in, with a new GUID from the console's counter.
//   2. PlayerAppearance (9653b39d): the worn kit, {KitName, StateName BASE}, in the character's look records. Hair style
//      and colour kits are the item ids themselves; Jason's beards and beard colours are worn as other kits
//      (BEARD_WORN, BEARD_COLOUR_WORN: only the ones game saves have shown are offered).
//
// apply(b, {lucia: {style, colour, brows, lashes}, jason: {style, colour, beard, beardColour}}), each an 8-hex id, any
// left out. A barber item: the row of its slot becomes the new item with a new GUID in the old row's place (no row: one
// is added under the wardrobe), and in each look record that holds hair the kit of that kind gets the new KitName in
// place, its StateName kept. A record with a hairstyle and no kit of the kind gets one after its hair kits. A story kit
// (storyhair's STYLES, JASON_STYLES, BEARDS, BROWS, LASHES, and Lucia's story colour): the kits only.
// Not byte for byte what the game writes (row and kit order, every look changed at once), so every option is labelled
// not tested on a PS5. Checked before writing: every changed record parses to the old one with exactly the planned
// kits, the inventory to the old one with exactly the planned rows, every other section byte for byte, and reading the
// result back shows the new hair. The same edit again changes nothing.
//
// Refused (FeatureError, nothing written): bad_request; not_offered; barber_layout; barber_no_hair; several_rows (more
// than one row at that slot, which only an edited save has); items_layout, item_limit, guid_overflow; verify_failed.
import * as BD from './barberdata.mjs';
import * as fl from './featurelib.mjs';
import * as guns from './guns.mjs';
import * as hairdata from './hairdata.mjs';
import * as items from './items.mjs';
import * as money from './money.mjs';
import * as P from './player.mjs';
import * as SH from './storyhair.mjs';
import { data } from './data.mjs';
import { loads, big } from './py.mjs';

export const FEATURE = 'barber';
const LOOKS = P.LOOKS, K_OUTFITS = P.K_OUTFITS, K_SAVED = P.K_SAVED, K_KITS = P.K_KITS, K_KIT = P.K_KIT, K_STATE = P.K_KIT_STATE;
export const BASE = P.KIT_BASE;
export const BASE_RECORD = 0x3db5f65a;
const OUTFIT_SLOTS = new Set(data('outfitdata').OUTFIT_SLOTS.map((x) => parseInt(x, 16)));
export const WHO = ['lucia', 'jason'];
export const KINDS = { lucia: ['style', 'colour', 'brows', 'lashes'], jason: ['style', 'colour', 'beard', 'beardColour'] };
export const SLOT = { style: 0x68146fbf, colour: 0xc428c925, beard: 0x1eeeb258, beardColour: 0x104ddb0a };
export const LABEL = { style: 'Hairstyle', colour: 'Hair colour', beard: 'Beard', beardColour: 'Beard colour', brows: 'Brows', lashes: 'Lashes' };
export const STORY_COLOUR = SH.STORY_COLOUR;
const hex8 = (n) => (Number(n) >>> 0).toString(16).padStart(8, '0');
const _i = (x) => parseInt(x, 16);
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

// a bought beard -> the kit the game wears for it (from game-written saves; beard models in GTA VI Explorer's data)
export const BEARD_WORN = { b5a160bd: 'a2793f3a', df1c327e: '7b5b5658', '8b570c29': 'd4d4a60c', d1259691: 'bd527351',
  '96d6a1f0': '6527af78', '43987b75': '6ce0ddaa' };
// a bought beard colour (the barber pool's id) -> [the item the game writes as the row and the kit, its four shade kits]
export const BEARD_COLOUR_WORN = {
  '0a583c2e': ['7e926c2d', ['30979494', 'fe27ba29', '5ac72b90', 'cc90b7fd']],     // Light Brown
  '0f893530': ['83aa2aea', ['1ca0b427', '95d358b0', 'd78b3d56', 'aa2d3930']],     // Dark Chestnut Brown
  '30808f68': ['458f434e', ['7f232e65', '5c4b22e5', '89976e69', '8d129233']],     // Intense Light Blonde
  '4c110104': ['922b201d', ['4f935c6b', 'ef637836', '515bc092', '3821c17d']],     // Intense Jet Black
  ff32a24a: ['60f85e8e', ['55df024b', '10a378ae', '17ac4f72', '11ab0a19']] };    // Blonde Ash
// every beard kit Jason may wear: the story ones, the worn ones above, and GTA VI Explorer's mr1 beard kits
const EXPLORER_BEARDS = `
    006072ef 03f525d9 04575e64 04837a05 06633054 0721e081 0ac765dd 0ca83c85 0d89aa50 0e44a60a 1071ee71 119d2204
    121e4c56 1283fab9 1adac792 1f3d58e4 1f9f4954 282cf3df 29cc4614 350d3a44 36e0cee5 3abdf0e7 3b5f82c5 3da96383
    42597cf3 505e2cdc 5397e557 545616ca 54c2f03c 5feee44b 61eede34 63c9746f 6527af78 6ce0ddaa 71fbad18 77eba192
    7c1cedde 8196da4d 860f28c2 890c09a6 89c1f325 8b391746 8c39328b 9690ea0f 97901d39 98b6310a 9aa1c6e6 9ce0fb76
    9d63a2c2 a2793f3a a48ea7d8 a5d7a767 a82b6467 a9fd96f8 aa650a4e ad47cbfb aea95cf0 bb2786a7 bd527351 bfa22839
    c768ba2d c845a4df ca49803a ce2f0e77 d151e3d2 d4d4a60c d504f07a dd236196 e2732b43 e7500cbd ec5416fc ec60a18c
    f201ec08 f3b1c4c8 f3f5a5a6 f5c74a48 f62e4ddb f6da3b55 f79c3c72 f7ca2b30 f9130397 f96ef537 ff9e767f`.split(/\s+/).filter(Boolean).map(_i);
export const BEARD_KITS = new Set([...EXPLORER_BEARDS, ...SH.BEARDS.map(([i]) => _i(i)), ...Object.values(BEARD_WORN).map(_i), ...[...BD.ALL_BEARDS].map(_i)]);
export const BC_ITEMS = new Map(Object.values(BEARD_COLOUR_WORN).map(([w, subs]) => [_i(w), subs.map(_i)]));
export const BC_SUBS = new Map(Object.values(BEARD_COLOUR_WORN).flatMap(([w, subs]) => subs.map((s) => [_i(s), _i(w)])));
const BROW_IDS = new Set(SH.BROWS.map(([i]) => _i(i)));
const LASH_IDS = new Set(SH.LASHES.map(([i]) => _i(i)));
const ALL_STYLES = new Set([...BD.ALL_STYLES].map(_i));
const ALL_COLOURS = new Set([...BD.ALL_COLOURS].map(_i));
export const NAMES = { ...BD.NAMES, ...Object.fromEntries([...SH.STYLES, ...SH.JASON_STYLES, ...SH.BEARDS, ...SH.BROWS, ...SH.LASHES].map(([i, n]) => [i, n])),
  [hex8(STORY_COLOUR)]: 'Story dark' };
for (const [shop, [worn]] of Object.entries(BEARD_COLOUR_WORN)) NAMES[worn] = BD.NAMES[shop] ?? NAMES[worn];   // the worn beard colour reads as the barber's name
for (const [shop, worn] of Object.entries(BEARD_WORN)) NAMES[worn] = BD.NAMES[shop] ?? NAMES[worn];

// a kit or item's readable name: the game's (barberdata), a story kit's own, else hairdata's, else null
export function name(h) {
  const x = typeof h === 'string' ? h : hex8(h);
  return NAMES[x] || hairdata.NAMES[x] || null;
}

// ---------------------------------------------------------------- what is on offer
// {who: {kind: [{id, name, source: 'barber'|'story', row, model, wears}]}}: a barber item first in the catalogue's
// order, then the story kits. 'wears' is the kit written into the looks, 'model' the id of its 3D model.
function _offer() {
  const out = {};
  for (const who of WHO) {
    const o = Object.fromEntries(KINDS[who].map((k) => [k, []]));
    for (const [i, n] of BD.STYLES[who]) o.style.push({ id: i, name: n, source: 'barber', row: true, model: i, wears: i });
    const story = who === 'lucia' ? SH.STYLES : SH.JASON_STYLES;
    const have = new Set(o.style.map((x) => x.id));
    for (const [i, n, , tested] of story) if (!have.has(i)) o.style.push({ id: i, name: n, source: 'story', row: false, model: i, wears: i, tested });
    for (const [i, n] of BD.COLOURS[who]) o.colour.push({ id: i, name: n, source: 'barber', row: true, model: null, wears: i });
    if (who === 'lucia') {
      o.colour.push({ id: hex8(STORY_COLOUR), name: 'Story dark', source: 'story', row: false, model: null, wears: hex8(STORY_COLOUR), tested: true });
      for (const [kind, rows] of [['brows', SH.BROWS], ['lashes', SH.LASHES]]) {
        o[kind] = rows.map(([i, n]) => ({ id: i, name: n, source: 'story', row: false, model: i, wears: i }));
      }
    } else {
      for (const [i, n] of BD.BEARDS) if (i in BEARD_WORN) o.beard.push({ id: i, name: n, source: 'barber', row: true, model: i, wears: BEARD_WORN[i] });
      for (const [i, n] of SH.BEARDS) o.beard.push({ id: i, name: n, source: 'story', row: false, model: i, wears: i });
      for (const [i, n] of BD.BEARD_COLOURS) {
        const [w, subs] = BEARD_COLOUR_WORN[i];
        o.beardColour.push({ id: i, name: n, source: 'barber', row: true, model: null, wears: w, rowItem: w, shades: [...subs] });
      }
    }
    out[who] = o;
  }
  return out;
}
export const OFFER = _offer();
export const BY_ID = Object.fromEntries(Object.entries(OFFER).map(([who, o]) => [who, Object.fromEntries(Object.entries(o).map(([k, v]) => [k, new Map(v.map((x) => [x.id, x]))]))]));

// ---------------------------------------------------------------- swatches (display only)
// The game's colours carry no RGB the files say plainly, so the swatch is an approximate colour from the shade's family
// in the game's wardrobe text table; a colour with highlights, a balayage, an ombre or two named colours gets a second.
const TONES = { 'Black Jet': ['1c1714', null], 'Black Ombre': ['1a1512', 'd8bf8c'], 'Blonde Ash': ['b7a687', null],
  'Blonde Balayage': ['6b4f36', 'dcc293'], 'Blonde Bleach': ['e6d8b8', null], 'Blonde Copper': ['c88a54', null],
  'Blonde Dark': ['8d6b44', null], 'Blonde Light': ['d6bd8a', null], 'Blonde Ombre': ['d6bd8a', 'e2a2b6'],
  'Blonde Peach': ['e7b79c', null], Blue: ['6f9bd6', null], 'Brown Ash': ['5a4a3e', null],
  'Brown Balayage': ['3b2a1e', '9a7650'], 'Brown Copper': ['7d3f22', null], 'Brown Dark': ['3a2a20', null],
  'Brown Highlights': ['3e2b20', '8c6642'], 'Brown Light': ['6b4a33', null], Green: ['5fae6a', null],
  Lilac: ['b49bd6', null], Magenta: ['171214', 'c2307a'], Orange: ['c8703f', null],
  'Pastel Blue': ['c9d3dc', '9fb9d8'], Pink: ['e06a9c', null], Platinum: ['e8e3d8', null],
  'Platinum Rose': ['e5c8c4', null], 'Platinum Warm': ['e7dbc2', null], Red: ['a42c22', null],
  Rose: ['d8a08a', null], Yellow: ['d6b25a', null] };
const NAME_TONES = { 'Black-Blonde': ['1a1512', 'd8bf8c'], 'Blonde-Brown': ['d6bd8a', '6b4a33'], 'Brown-Blonde': ['6b4a33', 'd6bd8a'],
  'Platinum-Brown': ['e8e3d8', '4a3426'], 'Pink-Blonde': ['e2a2b6', 'd6bd8a'], 'Dark Blonde-Brown': ['8d6b44', '3a2a20'],
  'Dusty Pink & Brown': ['c88f99', '5a3e30'], 'Magenta & Black': ['c2307a', '171214'],
  'Brown with Blonde Highlights': ['5a3e2a', 'd6bd8a'], 'Dark Blonde Ombré': ['8d6b44', 'd6bd8a'] };

// ['#rrggbb', '#rrggbb' or null] for a hair or beard colour, approximate; null when nothing says its shade
export function swatch(h) {
  const x = typeof h === 'string' ? h : hex8(h);
  const shop = Object.entries(BEARD_COLOUR_WORN).find(([, [w]]) => w === x)?.[0] ?? null;
  const gname = BD.NAMES[x] || '';
  const label = hairdata.NAMES[x] || (x in BEARD_COLOUR_WORN ? hairdata.NAMES[BEARD_COLOUR_WORN[x][0]] : null)
    || (shop ? hairdata.NAMES[BEARD_COLOUR_WORN[shop][0]] : null);
  if (x === hex8(STORY_COLOUR)) return ['#2a1d16', null];
  for (const [k, [a, b]] of Object.entries(NAME_TONES)) if (gname.startsWith(k) || gname === k) return [`#${a}`, `#${b}`];
  if (label) {
    const fam = label.replace(/ \d{3}$/, '');
    if (fam in TONES) { const [a, b] = TONES[fam]; return [`#${a}`, b ? `#${b}` : null]; }
  }
  return null;
}

// ---------------------------------------------------------------- the looks
const KIT = SH.KIT, TOKEN_AT = SH.TOKEN_AT;
const _bad = (reason) => new fl.FeatureError('barber_layout', reason);
class Skip extends Error {}                                   // a record left as it is, with its reason

// the character's PlayerSavedOutfits entry -> [members Map, its records' element spans]
function _entry(t, who) {
  let entries;
  try {
    const [s] = fl.walk(t, fl.CODE, fl.key(LOOKS), K_OUTFITS);
    entries = fl.elements(t, s);
  } catch { throw _bad('entry_missing'); }
  const mine = [];
  for (const [a] of entries) {
    if (t[a] !== '{') continue;
    const m = new Map(fl.members(t, a).map(([k, vs, ve]) => [k, [vs, ve]]));
    if (m.has('$key') && t.slice(...m.get('$key')) === `"0x${hex8(P.OUTFIT_KEY[who])}"`) mine.push(m);
  }
  if (!mine.length) throw _bad('entry_missing');
  if (mine.length > 1) throw _bad('entry_twice');
  if (!mine[0].has(K_SAVED) || t[mine[0].get(K_SAVED)[0]] !== '[') throw _bad('records_layout');
  return [mine[0], fl.elements(t, mine[0].get(K_SAVED)[0])];
}

// what a look kit of this character is to the Barber: 'style', 'colour', 'beard', 'beardColour' (an item kit), 'shade'
// (one of a beard colour's four), 'brows', 'lashes', 'otherColour' (a hair-colour-like kit of Jason's that is no known
// beard colour), or null
export function _kind(who, h) {
  if (who === 'jason') {
    if (BC_ITEMS.has(h)) return 'beardColour';
    if (BC_SUBS.has(h)) return 'shade';
    if (BEARD_KITS.has(h)) return 'beard';
  } else {
    if (BROW_IDS.has(h)) return 'brows';
    if (LASH_IDS.has(h)) return 'lashes';
  }
  if (SH.is_style(h) || ALL_STYLES.has(h)) return 'style';
  if (ALL_COLOURS.has(h) || h === STORY_COLOUR || (who === 'lucia' && SH.is_colour(h))) return 'colour';
  if (who === 'jason' && (hairdata.COLOURS.has(h) || BD.ALL_BEARD_COLOURS.has(hex8(h)))) return 'otherColour';
  return null;
}

// [{slot, at: [start, end] of IncludedKits, kits: [[kit, state, [start, end], digits] | null], by: {kind: [index]},
// odd: reason or null}] of the character's look records (saved outfits left out), in the save's order
export function _records(t, who) {
  const [, recs] = _entry(t, who);
  const out = [];
  for (const [ra] of recs) {
    if (t[ra] !== '{') { out.push({ slot: null, odd: 'record_layout', kits: [], by: {}, at: null }); continue; }
    const rm = new Map(fl.members(t, ra).map(([k, vs, ve]) => [k, [vs, ve]]));
    const key = /^"0x([0-9a-f]{8})"$/.exec(rm.has('$key') ? t.slice(...rm.get('$key')) : '');
    if (!key) { out.push({ slot: null, odd: 'record_layout', kits: [], by: {}, at: null }); continue; }
    const slot = _i(key[1]);
    if (OUTFIT_SLOTS.has(slot)) continue;
    if (!rm.has(K_KITS) || t[rm.get(K_KITS)[0]] !== '[') { out.push({ slot, odd: 'record_layout', kits: [], by: {}, at: null }); continue; }
    const kits = [], by = {};
    let odd = null;
    fl.elements(t, rm.get(K_KITS)[0]).forEach(([ka, kz], n) => {
      const k = KIT.exec(t.slice(ka, kz));
      if (!k) { kits.push(null); odd ||= 'kit_layout'; return; }
      const h = _i(k[1]), st = _i(k[2]);
      kits.push([h, st, [ka, kz], ka + TOKEN_AT]);
      const kd = _kind(who, h);
      if (kd) (by[kd] ||= []).push(n);
    });
    out.push({ slot, odd, kits, by, at: rm.get(K_KITS) });
  }
  return out;
}

const _has_hair = (r) => Boolean(r.by.style?.length);

// the kit of a kind the base look holds, else the first record's that holds one, else null
function _current(recs, kind) {
  const sorted = [...recs].sort((a, z) => (a.slot !== BASE_RECORD) - (z.slot !== BASE_RECORD));
  for (const r of sorted) {
    const ix = r.by[kind] || [];
    if (ix.length && r.kits[ix[0]]) return r.kits[ix[0]][0];
  }
  return null;
}

// ---------------------------------------------------------------- the inventory
// the character's main-list rows at a barber slot under the wardrobe
const _rows = (st, slot) => st.view.rows.filter((r) => r.slot === slot && r.list === 1 && r.parent_guid === st.wardrobe);

function _state(invs, who) {
  let st;
  try { st = new items._State(invs[guns.NTH[who]], who); } catch (e) {
    if (e instanceof fl.FeatureError || e instanceof TypeError) throw new fl.FeatureError('items_layout', `${P.NAME[who]}'s inventory can't be read (${e.code || e.message})`);
    throw e;
  }
  if (st.wardrobe === null) throw new fl.FeatureError('items_layout', `${P.NAME[who]}'s wardrobe container isn't in the inventory`);
  return st;
}

// ---------------------------------------------------------------- read
// {characters: [{key, name, current: {kind: {id, name}}, rows: {kind: [ids]}, records, skipped, problem, detail}],
// offer: {who: {kind: [...]}}, risk, swatches, beardsSold, beardsOffered}. Read only.
export function read(b) {
  const s = new fl.Save(b);
  const out = { feature: FEATURE, characters: [], offer: OFFER, risk: 'experimental',
    swatches: Object.fromEntries(Object.values(OFFER).flatMap((o) => ['colour', 'beardColour'].flatMap((k) => (o[k] || []).map((x) => [x.id, swatch(x.id)])))),
    beardsSold: BD.BEARDS.length, beardsOffered: BD.BEARDS.filter(([i]) => i in BEARD_WORN).length };
  let lt = null, err = null;
  try { lt = s.text(LOOKS); } catch (e) { err = e; }
  let invs = null;
  try { invs = guns._inventories(s.text(money.SEC_INV))[1]; } catch (e) {
    if (!(e instanceof fl.FeatureError || e instanceof money.SaveError || e instanceof TypeError || e instanceof RangeError || e instanceof SyntaxError)) throw e;
  }
  for (const who of WHO) {
    const c = { key: who, name: P.NAME[who], current: {}, rows: {}, records: 0, skipped: [], problem: null, detail: null };
    out.characters.push(c);
    if (lt === null) { c.problem = 'barber_layout'; c.detail = String(err?.message || err).slice(0, 120); continue; }
    let recs;
    try { recs = _records(lt, who); } catch (e) {
      if (!(e instanceof fl.FeatureError)) throw e;
      c.problem = e.code; c.detail = e.detail ?? null; continue;
    }
    const hair = recs.filter((r) => _has_hair(r) && !r.odd);
    c.records = hair.length;
    c.skipped = recs.filter((r) => r.odd).map((r) => ({ record: r.slot !== null ? hex8(r.slot) : null, reason: r.odd }));
    for (const kind of KINDS[who]) {
      let h = _current(hair, kind);
      if (kind === 'beardColour' && h === null) {
        const sub = _current(hair, 'shade');
        h = sub !== null ? BC_SUBS.get(sub) ?? null : null;
      }
      if (h !== null) c.current[kind] = { id: hex8(h), name: name(h) };
    }
    if (!hair.length) c.problem = 'barber_no_hair';
    if (invs !== null) {
      try {
        const st = _state(invs, who);
        for (const kind of KINDS[who]) if (kind in SLOT) c.rows[kind] = _rows(st, SLOT[kind]).map((r) => hex8(r.item));
      } catch (e) {
        if (!(e instanceof fl.FeatureError)) throw e;
        c.rowsProblem = e.code;
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- the request
// [[who, kind, offer entry]] from {who: {kind: id}}; bad_request or not_offered
export function _norm(edit) {
  if (!isObj(edit)) throw new fl.FeatureError('bad_request');
  const out = [];
  for (const [who, v] of Object.entries(edit)) {
    if (!WHO.includes(who) || !isObj(v)) throw new fl.FeatureError('bad_request');
    for (const [kind, x] of Object.entries(v)) {
      if (!KINDS[who].includes(kind)) {
        if (kind in LABEL) throw new fl.FeatureError('not_offered', `${LABEL[kind]} isn't something the Barber changes for ${P.NAME[who]}`);
        throw new fl.FeatureError('bad_request');
      }
      if (x === null || x === undefined) continue;
      const g = typeof x === 'string' ? /^(?:0x)?([0-9a-fA-F]{8})$/.exec(x) : null;
      if (!g) throw new fl.FeatureError('bad_request');
      const h = g[1].toLowerCase();
      const o = BY_ID[who][kind].get(h);
      if (o === undefined) {
        const other = WHO.find((w) => w !== who && BY_ID[w][kind]?.has(h));
        if (other) throw new fl.FeatureError('not_offered', `That ${LABEL[kind].toLowerCase()} is ${P.NAME[other]}'s: the barber sells it to ${P.NAME[other]}, not ${P.NAME[who]}`);
        if (kind === 'beard' && BD.BEARDS.some(([i]) => i === h)) throw new fl.FeatureError('not_offered', "The look piece the game wears for this beard isn't known yet, so it isn't offered");
        throw new fl.FeatureError('not_offered', `${LABEL[kind]} ${h} isn't one this version offers for ${P.NAME[who]}`);
      }
      out.push([who, kind, o]);
    }
  }
  return out;
}

// ---------------------------------------------------------------- planning the looks
export const _kit_token = (h, state = BASE) => `{"${K_KIT}":{"$data":"0x${hex8(h)}"},"${K_STATE}":{"$data":"0x${hex8(state)}"}}`;
const lastOr = (xs, d = -1) => (xs?.length ? xs[xs.length - 1] : d);

// [swaps [[digits offset, old, new]], inserts [[after kit index, [kits]]], expected kit list [[kit, state]]] for one
// record, or throws Skip(reason)
function _plan_record(who, r, picks) {
  const kits = r.kits.map((k) => [k[0], k[1]]);
  const swaps = [], inserts = [], by = r.by, exp = [...kits];
  const after_hair = Math.max(lastOr(by.style), lastOr(by.colour));
  for (const [kind, o] of picks) {
    const nw = _i(o.wears);
    if (kind === 'beardColour') {
      if (by.otherColour?.length) throw new Skip('beard_colour_unknown');
      const item_ix = by.beardColour || [], shade_ix = by.shade || [];
      if (item_ix.length > 1) throw new Skip('two_beardColours');
      const shades = o.shades.map(_i);
      if (shade_ix.length) {
        const olds = shade_ix.map((i) => kits[i][0]);
        const owner = BC_ITEMS.get(BC_SUBS.get(olds[0]));
        if (shade_ix.length !== 4 || new Set(olds.map((h) => BC_SUBS.get(h))).size !== 1 || !owner || !olds.every((h, n) => h === owner[n])) throw new Skip('beard_colour_unknown');
        shade_ix.forEach((i, n) => {
          const h = shades[n];
          if (kits[i][0] !== h) { swaps.push([r.kits[i][3], kits[i][0], h]); exp[i] = [h, kits[i][1]]; }
        });
      }
      if (item_ix.length) {
        const i = item_ix[0];
        if (kits[i][0] !== nw) { swaps.push([r.kits[i][3], kits[i][0], nw]); exp[i] = [nw, kits[i][1]]; }
      }
      if (!item_ix.length && !shade_ix.length) inserts.push([Math.max(after_hair, lastOr(by.beard)), [nw, ...shades]]);
      continue;
    }
    const ix = by[kind] || [];
    if (ix.length > 1) throw new Skip(`two_${kind}`);
    if (ix.length) {
      const i = ix[0];
      if (kits[i][0] !== nw) { swaps.push([r.kits[i][3], kits[i][0], nw]); exp[i] = [nw, kits[i][1]]; }
    } else if (kind === 'colour' || kind === 'beard') {
      inserts.push([kind === 'colour' ? lastOr(by.style) : after_hair, [nw]]);
    }
    // a record without brows or lashes, or (for a style) without hair, is left as it is
  }
  // the expected list with the inserts, from the last anchor back
  for (const [anchor, nw] of [...inserts].sort((a, z) => z[0] - a[0])) exp.splice(anchor + 1, 0, ...nw.map((h) => [h, BASE]));
  return [swaps, inserts, exp];
}

// {swaps, inserts, expected: Map(slot -> kits), skipped, changed, records} for one character, or barber_no_hair
export function _plan_looks(t, who, picks) {
  const recs = _records(t, who);
  const hair = recs.filter(_has_hair);
  if (!hair.length) {
    const odd = recs.find((r) => r.odd);
    throw new fl.FeatureError('barber_no_hair', odd ? `${odd.odd} (record ${odd.slot !== null ? hex8(odd.slot) : '?'})` : null);
  }
  const plan = { swaps: [], inserts: [], expected: new Map(), skipped: [], changed: [], records: hair.length };
  for (const r of recs) {
    if (r.odd) { if (_has_hair(r)) plan.skipped.push([r.slot, r.odd]); continue; }
    if (!_has_hair(r)) continue;
    const mine = picks.filter(([k]) => ['style', 'colour', 'beard', 'beardColour'].includes(k) || r.by[k]);
    let swaps, inserts, exp;
    try {
      for (const kind of ['style', 'colour', 'beard', 'brows', 'lashes']) {
        if ((r.by[kind] || []).length > 1 && mine.some(([k]) => k === kind)) throw new Skip(`two_${kind}${kind.endsWith('s') ? '' : 's'}`);
      }
      [swaps, inserts, exp] = _plan_record(who, r, mine);
    } catch (e) {
      if (!(e instanceof Skip)) throw e;
      plan.skipped.push([r.slot, e.message]); continue;
    }
    if (swaps.length || inserts.length) {
      plan.swaps.push(...swaps);
      if (inserts.some(([a]) => a < 0)) { plan.skipped.push([r.slot, 'record_layout']); continue; }   // never expected
      plan.inserts.push(...inserts.map(([a, nw]) => [r.kits[a][2][1], nw]));
      plan.expected.set(r.slot, exp);
      plan.changed.push(r.slot);
    }
  }
  if (!plan.changed.length && plan.skipped.length && plan.skipped.length === hair.length) {
    const [sl, why] = plan.skipped[0];                       // every look with hair skipped: nothing can be changed safely
    throw new fl.FeatureError('barber_layout', `${why} (record ${sl !== null ? hex8(sl) : '?'})`);
  }
  return plan;
}

// every character's swaps (8-digit tokens) and inserts (',{kit}' after a kit), from the end of the section back
function _write_looks(t, plans) {
  const ops = [];
  for (const p of Object.values(plans)) {
    for (const [at, old, nw] of p.swaps) ops.push([at, 'swap', old, nw]);
    for (const [at, nw] of p.inserts) ops.push([at, 'insert', nw, null]);
  }
  ops.sort((a, z) => z[0] - a[0]);
  for (const [at, op, a, z] of ops) {
    if (op === 'swap') {
      if (t.slice(at, at + 8) !== hex8(a)) throw new fl.FeatureError('verify_failed');
      t = t.slice(0, at) + hex8(z) + t.slice(at + 8);
    } else {
      t = t.slice(0, at) + a.map((h) => `,${_kit_token(h)}`).join('') + t.slice(at);
    }
  }
  return t;
}

// the new section parses to the old one with each changed record's kits exactly as planned, nothing else
function _verify_looks(t0, t, plans) {
  let old, nw;
  try { old = loads(t0); nw = loads(t); } catch { throw new fl.FeatureError('verify_failed'); }
  const exp = structuredClone(old);
  for (const [who, p] of Object.entries(plans)) {
    const e = exp[fl.CODE][fl.key(LOOKS)][K_OUTFITS].find((x) => x.$key === `0x${hex8(P.OUTFIT_KEY[who])}`);
    for (const r of e[K_SAVED]) {
      const k = r.$key, slot = typeof k === 'string' ? _i(k) : null;
      if (p.expected.has(slot)) r[K_KITS] = p.expected.get(slot).map(([h, st]) => ({ [K_KIT]: { $data: `0x${hex8(h)}` }, [K_STATE]: { $data: `0x${hex8(st)}` } }));
    }
  }
  if (!guns._jsonEq(exp, nw)) throw new fl.FeatureError('verify_failed');
}

// ---------------------------------------------------------------- planning the inventory
const withoutInvs = (top) => Object.fromEntries(Object.entries(top).filter(([k]) => k !== guns.K_INVS));
const whoAt = (i) => Object.keys(guns.NTH).find((w) => guns.NTH[w] === i) ?? null;

// row_picks: {who: [[slot, new item]]}. Each slot's one row becomes the new item with a new GUID; a slot with no row
// gets one added (items' writer) -> [new text, log notes]. several_rows when a slot has more than one row.
function _write_rows(it, invs, row_picks) {
  const swaps = {}, adds = {};
  for (const [who, picks] of Object.entries(row_picks)) {
    const st = _state(invs, who);
    for (const [slot, h] of picks) {
      const rows = _rows(st, slot);
      if (rows.length > 1) {
        throw new fl.FeatureError('several_rows', `${P.NAME[who]} has ${rows.length} rows for the ${items.SLOT_NAMES.get(slot) || 'slot'}, where the game keeps one. Take them out with Wardrobe's Take things out first.`);
      }
      if (rows.length && rows[0].item === h) continue;
      if (rows.length) {
        if (st.kids.get(rows[0].guid)?.length) throw new fl.FeatureError('items_layout', `a ${items.SLOT_NAMES.get(slot) || 'hair'} row has rows under it`);
        (swaps[who] ||= []).push([rows[0].pos, rows[0].guid, h]);
      } else (adds[who] ||= []).push([slot, h]);
    }
  }
  if (!Object.keys(swaps).length && !Object.keys(adds).length) return [it, []];
  let [high, used, low] = items._console(invs);
  const next_guid = () => {
    for (;;) {
      low += 1n;
      if (low > BigInt(fl.M32)) throw new fl.FeatureError('guid_overflow');
      const u = (high << 32n) | low;
      if (!used.has(u)) { used.add(u); return items._signed(u); }
    }
  };
  let t = it;
  const parents = Object.fromEntries(Object.keys(swaps).map((who) => [who, new Set(items._column(invs[guns.NTH[who]][money.K_PARENTS]).map(big))]));
  const new_vals = {};
  for (const who of Object.keys(swaps).sort((a, z) => guns.NTH[z] - guns.NTH[a])) {   // the later inventory first: spans stay put
    const nth = guns.NTH[who];
    const [s] = fl.walk(t, fl.CODE, fl.key(items.SEC), items.K_INVS);
    const [a] = fl.elements(t, s)[nth];
    const mem = new Map(fl.members(t, a).map(([k, vs, ve]) => [k, [vs, ve]]));
    const main = mem.get(guns.LISTS[0]);
    const cols = fl.members(t, main[0]);
    const vals = swaps[who].map(([pos, old_guid, h]) => {
      if (parents[who].has(big(old_guid))) throw new fl.FeatureError('items_layout');
      return [pos, next_guid(), h];
    });
    new_vals[who] = vals;
    for (const [ck, cvs] of [...cols].reverse()) {
      if (ck !== items.G && ck !== items.I) continue;
      const toks = items._array_tokens(t, cvs);
      for (const [pos, g, h] of vals) toks[pos] = String(ck === items.G ? g : h);
      t = items._rewrite_array(t, cvs, toks);
    }
  }
  // check: each swapped inventory is the old one with exactly those two values changed at each row
  const [top0] = guns._inventories(it);
  const [top1, invs1] = guns._inventories(t);
  if (!guns._jsonEq(withoutInvs(top0), withoutInvs(top1)) || invs1.length !== invs.length) throw new fl.FeatureError('verify_failed');
  invs.forEach((o, i) => {
    const n = invs1[i], who = whoAt(i);
    const exp = structuredClone(o);
    for (const [pos, g, h] of new_vals[who] || []) {
      const L = exp[guns.LISTS[0]];
      items._column(L[items.G])[pos] = g;
      items._column(L[items.I])[pos] = h;
    }
    if (!guns._jsonEq(exp, n)) throw new fl.FeatureError('verify_failed');
    if (who in new_vals) {
      try { guns._view(n, who); } catch (e) { if (e instanceof fl.FeatureError) throw new fl.FeatureError('verify_failed'); throw e; }
    }
  });
  const notes = Object.entries(new_vals).flatMap(([who, v]) => v.map(([, , h]) => [who, 'replaced', h]));
  // the slots with no row: added as items adds a main-list row under the wardrobe
  if (Object.keys(adds).length) {
    const [top, invs2] = guns._inventories(t);
    const plans = {}, laid = {};
    for (const [who, picks] of Object.entries(adds)) {
      const st = _state(invs2, who);
      const p = new items._Plan(who, st);
      for (const [slot, h] of picks) p.add(1, h, slot, ['old', st.wardrobe]);
      plans[who] = p;
    }
    [high, used, low] = items._console(invs2);
    for (const who of Object.keys(plans).sort((a, z) => guns.NTH[a] - guns.NTH[z])) {
      const nth = guns.NTH[who];
      const n_items = items._column(invs2[nth][money.K_ITEMS]).length;
      if (items.item_over(n_items, plans[who].rows.length)) throw items.item_limit(who, n_items, plans[who].rows.length);
      laid[who] = items._layout(plans[who], invs2[nth], next_guid);
    }
    let t2 = t;
    for (const who of Object.keys(plans).sort((a, z) => guns.NTH[z] - guns.NTH[a])) {
      const [values, new_parents, new_items] = laid[who];
      t2 = items._edit(t2, guns.NTH[who], invs2[guns.NTH[who]], values, new_parents, new_items, []);
    }
    const [top3, invs3] = guns._inventories(t2);
    if (!guns._jsonEq(withoutInvs(top3), withoutInvs(top))) throw new fl.FeatureError('verify_failed');
    invs2.forEach((a, i) => {
      const z = invs3[i], who = whoAt(i);
      if (!(who in plans)) { if (!guns._jsonEq(a, z)) throw new fl.FeatureError('verify_failed'); return; }
      const [values, new_parents, new_items] = laid[who];
      items._verify(a, z, who, values, new_parents, new_items, [], plans[who]);
    });
    t = t2;
    notes.push(...Object.entries(adds).flatMap(([who, v]) => v.map(([, h]) => [who, 'added', h])));
  }
  return [t, notes];
}

// ---------------------------------------------------------------- apply
// whether a look of the character holds the four shade kits of this worn beard colour (and not the item kit)
function _shades_worn(t, who, item) {
  const subs = BC_ITEMS.get(item) || [];
  return _records(t, who).some((r) => { const got = (r.by.shade || []).map((i) => r.kits[i][0]); return got.length === subs.length && got.every((h, n) => h === subs[n]); });
}

// what apply would change, nothing written: {who: {kind: {from, to, row}}}
export function preview(b, edit) {
  const r = read(b), out = {};
  for (const [who, kind, o] of _norm(edit)) {
    const c = r.characters.find((x) => x.key === who);
    (out[who] ||= {})[kind] = { from: c.current[kind]?.name ?? null, to: o.name, row: o.row };
  }
  return out;
}

// {lucia: {style: hex, ...}, jason: {...}} -> [Buffer, log]
export function apply(b, edit) {
  const picks = _norm(edit);
  if (!picks.length) return [b, []];
  const s = new fl.Save(b);
  const lt0 = s.text(LOOKS), it0 = s.text(money.SEC_INV);
  const by_who = {};
  for (const [who, kind, o] of picks) (by_who[who] ||= []).push([kind, o]);
  // 1. the looks
  const plans = {};
  for (const [who, ps] of Object.entries(by_who)) plans[who] = _plan_looks(lt0, who, ps);
  const lt = _write_looks(lt0, plans);
  _verify_looks(lt0, lt, plans);
  // 2. the inventory rows of the barber items
  const rows = {};
  for (const [who, ps] of Object.entries(by_who)) for (const [kind, o] of ps) if (o.row) (rows[who] ||= []).push([SLOT[kind], _i(o.rowItem || o.id)]);
  let it = it0;
  if (Object.keys(rows).length) [it] = _write_rows(it0, guns._inventories(it0)[1], rows);
  if (lt === lt0 && it === it0) return [b, []];
  if (lt !== lt0) s.set_text(LOOKS, lt);
  if (it !== it0) s.set_text(money.SEC_INV, it);
  const out = s.build();
  const s2 = new fl.Save(out), s0 = new fl.Save(b);         // every other section byte for byte
  const keep = new Set([s0.index(LOOKS), s0.index(money.SEC_INV)]);
  if (s2.secs.length !== s0.secs.length || s0.secs.some((x, i) => !keep.has(i) && x !== s2.secs[i])) throw new fl.FeatureError('verify_failed');
  const after = read(out);                                  // read back: the rows, and the new kit in the looks planned
  const lt2 = new fl.Save(out).text(LOOKS);
  for (const [who, kind, o] of picks) {
    const c = after.characters.find((x) => x.key === who);
    const want = _i(o.wears), changed = plans[who].changed;
    const worn = new Set(_records(lt2, who).filter((r) => changed.includes(r.slot) || !changed.length)
      .flatMap((r) => (r.by[kind] || []).filter((i) => r.kits[i]).map((i) => r.kits[i][0])));
    if (changed.length && !worn.has(want) && !(kind === 'beardColour' && _shades_worn(lt2, who, want))) throw new fl.FeatureError('verify_failed');
    const rowsNow = c.rows[kind];
    if (o.row && !(rowsNow?.length === 1 && rowsNow[0] === (o.rowItem || o.id))) throw new fl.FeatureError('verify_failed');
  }
  const before = read(b);
  const log = [];
  for (const [who, ps] of Object.entries(by_who)) {
    const cur = before.characters.find((x) => x.key === who).current, p = plans[who];
    for (const [kind, o] of ps) {
      log.push({ what: FEATURE, feature: FEATURE, character: who, kind, label: `${LABEL[kind]} (${P.NAME[who]})`,
        from: cur[kind]?.name || cur[kind]?.id || '', to: o.name, item: o.id, source: o.source, row: o.row, records: p.changed.length,
        skipped: p.skipped.map(([sl, why]) => `${sl !== null ? hex8(sl) : '?'} ${why}`), experimental: true });
    }
  }
  if (log.length) log[0].bytes = out.length - b.length;
  return [out, log];
}
