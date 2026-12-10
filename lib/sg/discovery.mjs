// Port of NotHGM/save-garage engine/discovery.py (GPL-3.0, with the additional terms in NOTICE): discover every location
// of a map category. Section 940e954d Discovery = {Discovered: [names], 0x713b0597: [records], ...}; a record is {Name,
// Hash, Discovered: {"$bits": N, "$content": "int_array", "$data": ["0x........", ...]}}, one bit per location.
// 'move' (the default, what the game does) removes the category's record and appends its Name to Discovered; 'bits'
// sets the record's bits and keeps it. Stunt and gang categories are never edited; collectible ones (hoops, Ahol street
// art) only through complete_collectible (hoops.mjs, collectibles2.mjs); unnamed ones need allow_unknown.
import * as fl from './featurelib.mjs';

export const FEATURE = 'discovery';
export const SEC = 0x940e954d;
export const K_DISCOVERED = fl.key('Discovered'), K_RECORDS = '$0x713b0597';
export const K_NAME = fl.key('Name'), K_HASH = fl.key('Hash'), K_BITS = fl.key('Discovered');

// name hash: [name or null, $bits, label or null, kind]. Sizes from records seen in this console's saves.
export const CATEGORIES = new Map([
  [0x2cddda1c, [null, 287, null, 'unknown']],
  [0x0f25b442, [null, 202, 'Under the bridge', 'stunt']],
  [0xc5c374dc, [null, 188, null, 'unknown']],
  [0xfab2dbe2, [null, 168, null, 'unknown']],
  [0x07b59c95, [null, 130, 'Stunt jumps', 'stunt']],
  [0x5a5d0eac, [null, 127, null, 'unknown']],
  [0xa452f0bf, [null, 122, 'WAiNK scans and underwater discoveries? (likely, unconfirmed)', 'unknown']],
  [0x570bff9c, ['streetartahol', 112, 'Ahol street art', 'collectible']],
  [0x200384af, [null, 99, null, 'unknown']],
  [0x359a0e32, ['deli', 79, 'Delis', 'place']],
  [0xfcc7049b, ['kiosk', 78, 'Kiosks', 'place']],
  [0xe4c5d48d, [null, 75, 'Ambient bars? (barambient, unconfirmed)', 'unknown']],
  [0x0a1d2e2d, ['convenience', 70, 'Convenience stores', 'place']],
  [0x6a0bf12f, ['gasstation', 57, 'Gas stations', 'place']],
  [0x7cb6fc16, ['basketball_vicedalecounty', 49, 'Basketball hoops: Vice-Dale County', 'collectible']],
  [0x71e580f6, [null, 48, null, 'unknown']],
  [0x96ea6837, [null, 46, null, 'unknown']],
  [0xaa91f7c1, ['foodtruck', 45, 'Food trucks', 'place']],
  [0xc8c1866f, [null, 40, 'Knife flights', 'stunt']],
  [0x19b39fbd, ['counter', 37, 'Food counters', 'place']],
  [0x80409109, ['bar', 37, 'Bars', 'place']],
  [0x55862f48, [null, 35, null, 'unknown']],
  [0x453c1e7c, [null, 25, null, 'unknown']],
  [0xec841e35, [null, 25, 'Base jumps', 'stunt']],
  [0x3a15db98, ['bank', 22, 'Banks', 'place']],
  [0xd85c6e4d, ['jewelry', 20, 'Jewelry stores', 'place']],
  [0x3da6786c, ['payandspray', 19, "Pay 'n' Spray", 'place']],
  [0x3b81b871, ['basketball_marianacounty', 18, 'Basketball hoops: Mariana County', 'collectible']],
  [0xb68e74bd, ['shoe', 17, 'Shoe stores', 'place']],
  [0xc2286f01, ['clothing', 17, 'Clothing stores', 'place']],
  [0x8c1a765c, ['drivethru', 16, 'Drive-thrus', 'place']],
  [0xe69efb52, ['fastfooddrivethru', 16, 'Fast food drive-thrus', 'place']],
  [0x007b0d05, ['basketball_kellycounty', 14, 'Basketball hoops: Kelly County', 'collectible']],
  [0x049177fe, ['electronics', 14, 'Electronics stores', 'place']],
  [0xd6327067, ['basketball_leonardcounty', 14, 'Basketball hoops: Leonard County', 'collectible']],
  [0xf2d189b2, ['liquor', 14, 'Liquor stores', 'place']],
  [0x6ddc7642, ['souvenir', 13, 'Souvenir shops', 'place']],
  [0xae8a0040, ['pawn', 13, 'Pawn shops', 'place']],
  [0x43d760cb, ['tattoo', 11, 'Tattoo parlors', 'place']],
  [0x10710633, ['othercriminals', 10, 'Other criminals', 'gang']],
  [0x286fa610, [null, 10, null, 'unknown']],
  [0x047430ea, ['gym', 9, 'Gyms', 'place']],
  [0xbe77c0fd, [null, 9, null, 'unknown']],
  [0x49729722, [null, 8, null, 'unknown']],
  [0xb8650d01, ['loan', 7, 'Loan stores', 'place']],
  [0x48d6f312, [null, 6, null, 'unknown']],
  [0x51029d88, ['pawnweapon', 6, 'Pawn shops (weapons)', 'place']],
  [0x78f795d4, [null, 6, null, 'unknown']],
  [0x83444fce, [null, 6, null, 'unknown']],
  [0x9978380b, ['carwash', 6, 'Car washes', 'place']],
  [0x08957af2, ['basketball_lummoxcounty', 5, 'Basketball hoops: Lummox County', 'collectible']],
  [0x15ec0179, ['koltandassociates', 5, 'Kolt & Associates', 'gang']],
  [0x908033a2, [null, 5, 'Barbers and makeup? (barbermakeup, unconfirmed)', 'unknown']],
  [0x973f529a, ['barber', 5, 'Barbers', 'place']],
  [0xa3855b81, ['fastfood', 5, 'Fast food restaurants', 'place']],
  [0xd3044985, ['fronts', 5, 'Fronts', 'gang']],
  [0xdd94c23e, [null, 5, null, 'unknown']],
  [0x018c64b6, [null, 4, null, 'unknown']],
  [0x20cee0c9, [null, 4, 'Faux shops? (fauxshops, unconfirmed)', 'unknown']],
  [0x3a6b47cb, ['finalchapter', 4, 'Final Chapter', 'gang']],
  [0x4bb8431d, ['san4san', 4, 'San4San', 'gang']],
  [0x809630e3, [null, 4, null, 'unknown']],
  [0xf2011a8f, [null, 4, null, 'unknown']],
  [0x0f9c45d3, [null, 3, 'Gang 0f9c45d3', 'gang']],
  [0x7f850cc4, ['kingfishers', 3, 'Kingfishers', 'gang']],
  [0x0869eb84, ['lapolillanegra', 2, 'La Polilla Negra', 'gang']],
  [0x741cf5a0, [null, 2, null, 'unknown']],
  [0x8515596a, ['nightclub', 2, 'Nightclubs', 'place']],
  [0x9386ea4c, [null, 2, 'Gang 9386ea4c', 'gang']],
  [0x96da0717, [null, 2, null, 'unknown']],
  [0xc5a7de66, [null, 2, null, 'unknown']],
  [0xce2c423e, ['bargainstore', 2, 'Bargain stores', 'place']],
  [0xff992f08, ['shootingrange', 2, 'Shooting ranges', 'place']],
]);
export const BLOCKED = { stunt: 'linked to the per-stunt stats; use the stunts feature', gang: 'gang operations are not edited',
  collectible: 'follows the collectibles; use the hoops or collectibles feature' };
// Collectible categories whose name is the pattern's guess, never seen in a save: completed only once the game has
// made their record.
export const UNCONFIRMED = new Set([0x007b0d05, 0xd6327067, 0x08957af2]);       // basketball_kelly / leonard / lummox county

const META0 = [null, 0, null, 'unknown'];

function _label(hh, n) {
  const meta = CATEGORIES.get(hh);
  if (meta && meta[2]) return meta[2];
  return n ? `Category ${fl.hexid(hh)} (${n} locations)` : `Category ${fl.hexid(hh)}`;
}

export function full_words(bits) {
  const words = Array(Math.floor(bits / 32)).fill('0xFFFFFFFF');
  if (bits % 32) words.push('0x' + (2 ** (bits % 32) - 1).toString(16).toUpperCase().padStart(8, '0'));
  return words;
}

const popcount = (x) => { let n = 0; x >>>= 0; while (x) { n += x & 1; x >>>= 1; } return n; };
const obj = (t, i) => new Map(fl.members(t, i).map(([k, a, z]) => [k, [a, z]]));
const need = (m, k) => { const v = m.get(k); if (v === undefined) throw new fl.FeatureError('layout_changed'); return v; };

// -> [discovered names in order, Map name -> record info {index, bits, words, found, span, bits_obj}]
export function _state(t) {
  const [root] = fl.walk(t, fl.CODE, fl.key(SEC));
  const mem = obj(t, root);
  const [ds] = need(mem, K_DISCOVERED);
  const names = [];
  for (const [s] of fl.elements(t, ds)) {
    const [vs, ve] = need(obj(t, s), '$data');
    names.push(parseInt(t.slice(vs + 1, ve - 1), 16) >>> 0);
  }
  const [rs] = need(mem, K_RECORDS);
  const recs = new Map();
  fl.elements(t, rs).forEach(([s, e], i) => {
    const o = obj(t, s);
    const [vs] = need(o, K_NAME);
    const [a, z] = need(obj(t, vs), '$data');
    const hh = parseInt(t.slice(a + 1, z - 1), 16) >>> 0;
    const [bs] = need(o, K_BITS);
    const bobj = obj(t, bs);
    const bb = need(bobj, '$bits');
    const n = Number(t.slice(bb[0], bb[1]));
    const [, words] = fl.typed_values(t, bs);
    const w = words.map((x) => parseInt(x.replace(/"/g, ''), 16) >>> 0);
    recs.set(hh, { index: i, bits: n, words: w, found: w.reduce((c, x) => c + popcount(x), 0), span: [s, e], bits_obj: bs });
  });
  return [names, recs];
}

export function read(b) {
  const t = new fl.Save(b).text(SEC);
  const [names, recs] = _state(t);
  const done = new Set(names);
  const cats = [], seen = new Set();
  for (const [hh, r] of [...recs].sort((x, y) => y[1].bits - x[1].bits)) {
    const meta = CATEGORIES.get(hh) || [null, r.bits, null, 'unknown'];
    cats.push({ id: fl.hexid(hh), name: meta[0], label: _label(hh, r.bits), kind: meta[3], locations: r.bits,
      found: r.found, state: 'partial', editable: meta[3] === 'place' || meta[3] === 'unknown',
      blocked: BLOCKED[meta[3]] ?? null, padOk: r.words.length === Math.floor((r.bits + 31) / 32)
        && (r.bits % 32 === 0 || (r.words[r.words.length - 1] >>> (r.bits % 32)) === 0) });
    seen.add(hh);
  }
  for (const [hh, meta] of [...CATEGORIES].sort((x, y) => y[1][1] - x[1][1])) {
    if (seen.has(hh)) continue;
    const state = done.has(hh) ? 'complete' : 'not_started';
    cats.push({ id: fl.hexid(hh), name: meta[0], label: _label(hh, meta[1]), kind: meta[3], locations: meta[1],
      found: state === 'complete' ? meta[1] : 0, state, editable: meta[3] === 'place' || meta[3] === 'unknown',
      blocked: BLOCKED[meta[3]] ?? null });
  }
  const other = names.filter((n) => !CATEGORIES.has(n));
  return {
    feature: FEATURE, categories: cats,
    counts: { complete: cats.filter((c) => c.state === 'complete').length, partial: cats.filter((c) => c.state === 'partial').length,
      notStarted: cats.filter((c) => c.state === 'not_started').length },
    possible: cats.filter((c) => c.state !== 'complete' && c.kind === 'place').map((c) => c.id),
    otherDiscovered: other.length, risk: 'medium',
    notes: ['Completing a category marks all of its map locations discovered, the way the game records a finished category.',
      'Stunt and gang categories are shown but never edited.',
      'Hoop and Ahol street-art categories are completed by the hoops and collectibles features.',
      'Unnamed categories need allow_unknown.'],
  };
}

export function _resolve(c) {
  if (typeof c === 'number') return c >>> 0;
  if (typeof c === 'string') {
    for (const [hh, meta] of CATEGORIES) if (meta[0] === c) return hh;
    const hexdigits = c.toLowerCase().startsWith('0x') ? c.slice(2) : c;
    if ((c.toLowerCase().startsWith('0x') || c.length === 8) && hexdigits && /^[0-9a-f]+$/.test(hexdigits.toLowerCase())) return parseInt(hexdigits, 16) >>> 0;
    return fl.joaat(c);
  }
  throw new fl.FeatureError('bad_request');
}

// choice: {categories: 'all' | [name / hex id / int], mode: 'move' | 'bits', allow_unknown: false,
// include_not_started: true} -> [new Buffer, log]. 'all' means every 'place' category (plus 'unknown' ones with
// allow_unknown). 'allow_stunt' and 'allow_collectible' are for the features those categories follow.
export function apply(b, choice) {
  choice = choice || {};
  const mode = choice.mode ?? 'move';
  if (mode !== 'move' && mode !== 'bits') throw new fl.FeatureError('bad_request');
  const allowUnknown = Boolean(choice.allow_unknown);
  const s = new fl.Save(b);
  let t = s.text(SEC);
  const [names, recs] = _state(t);
  const want = choice.categories ?? 'all';
  let ids;
  if (want === 'all') {
    ids = [...CATEGORIES].filter(([, meta]) => meta[3] === 'place' || (allowUnknown && meta[3] === 'unknown')).map(([hh]) => hh);
    ids = ids.concat([...recs.keys()].filter((hh) => !CATEGORIES.has(hh) && allowUnknown));
  } else {
    ids = [];
    for (const c of want) {
      const hh = _resolve(c);
      const kind = (CATEGORIES.get(hh) || META0)[3];
      if (kind in BLOCKED && !(kind === 'stunt' && choice.allow_stunt) && !(kind === 'collectible' && choice.allow_collectible)) {
        throw new fl.FeatureError('blocked_' + kind);
      }
      if (kind === 'unknown' && !allowUnknown) throw new fl.FeatureError('unknown_category');
      ids.push(hh);
    }
  }
  const includeNew = choice.include_not_started ?? true;
  const done = new Set(names);
  const log = [], toMove = [], toFill = [], toAdd = [];
  for (const hh of new Set(ids)) {
    if (done.has(hh)) continue;
    if (recs.has(hh)) {
      if (mode === 'move') toMove.push(hh);
      else if (recs.get(hh).found < recs.get(hh).bits) toFill.push(hh);
    } else if (includeNew && CATEGORIES.has(hh)) toAdd.push(hh);
  }
  if (!(toMove.length || toFill.length || toAdd.length)) return [b, log];
  // 1) fill bitsets (same-length tokens per word count, so do them one by one from the end of the text)
  for (const hh of [...toFill].sort((x, y) => recs.get(y).span[0] - recs.get(x).span[0])) {
    const r = recs.get(hh);
    const [span, words] = fl.typed_values(t, r.bits_obj);
    const nw = full_words(r.bits);
    if (nw.length !== words.length || span === null) throw new fl.FeatureError('layout_changed');
    t = t.slice(0, span[0]) + nw.map((w) => `"${w}"`).join(',') + t.slice(span[1]);
    log.push({ what: 'discovery_bits', category: fl.hexid(hh), label: _label(hh, r.bits), from: r.found, to: r.bits });
  }
  // 2) remove moved records
  if (toMove.length) {
    const [root] = fl.walk(t, fl.CODE, fl.key(SEC));
    const [rs, re] = fl.member(t, root, K_RECORDS);
    const els = fl.elements(t, rs);
    const drop = new Set(toMove.map((hh) => recs.get(hh).index));
    const keep = els.map((_, i) => i).filter((i) => !drop.has(i));
    const newList = '[' + keep.map((i) => t.slice(els[i][0], els[i][1])).join(',') + ']';
    t = t.slice(0, rs) + newList + t.slice(re);
    for (const hh of toMove) {
      log.push({ what: 'discovery_move', category: fl.hexid(hh), label: _label(hh, recs.get(hh).bits), from: recs.get(hh).found, to: recs.get(hh).bits });
    }
  }
  // 3) append names to Discovered
  const add = toMove.concat(toAdd);
  if (add.length) {
    const [root] = fl.walk(t, fl.CODE, fl.key(SEC));
    const [ds, de] = fl.member(t, root, K_DISCOVERED);
    const toks = add.map((hh) => `{"$data":"0x${fl.hexid(hh)}"}`).join(',');
    t = t.slice(0, de - 1) + (de - ds > 2 ? ',' : '') + toks + t.slice(de - 1);
    for (const hh of toAdd) log.push({ what: 'discovery_add', category: fl.hexid(hh), label: _label(hh, CATEGORIES.get(hh)[1]), to: CATEGORIES.get(hh)[1] });
  }
  s.set_text(SEC, t);
  return [s.build(), log];
}

// 'complete' | 'not_started' | [bits set, bits] of one category, or null when the save has no Discovery section
export function collectible_state(b, hh) {
  const s = new fl.Save(b);
  if (!s.ents.some((e) => e[0] === SEC)) return null;
  const [names, recs] = _state(s.text(SEC));
  if (names.includes(hh)) return 'complete';
  return recs.has(hh) ? [recs.get(hh).found, recs.get(hh).bits] : 'not_started';
}

// whether complete_collectible may complete category hh in a save where it is in state (collectible_state): any
// confirmed one, and an UNCONFIRMED one only once the game has made its record (the record proves the name)
export function writable_collectible(state, hh) {
  return state !== null && state !== 'complete' && (!UNCONFIRMED.has(hh) || typeof state !== 'string');
}

// [new Buffer, log]: the 'collectible' categories ids (hashes) completed the way the game ends a category ('move'). For
// hoops.mjs and collectibles2.mjs, once every item of a category is done. An UNCONFIRMED category with no record yet is
// refused (not_offered).
export function complete_collectible(b, ids) {
  if (ids.some((hh) => (CATEGORIES.get(hh) || [null, 0, null, null])[3] !== 'collectible')) throw new fl.FeatureError('bad_request');
  for (const hh of ids) if (UNCONFIRMED.has(hh) && !Array.isArray(collectible_state(b, hh))) throw new fl.FeatureError('not_offered');
  return apply(b, { categories: [...ids], mode: 'move', allow_collectible: true });
}
