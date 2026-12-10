// Port of NotHGM/save-garage engine/outfiteditor.py (GPL-3.0, with the additional terms in NOTICE). The Custom Outfit
// Editor (the Wardrobe's "Outfit editor", experimental): read what each character wears and holds in its 11
// saved-outfit slots, and rewrite one or more of those slots with a chosen list of garments, a name label and the flag.
//
// Tested on a PS5 by one player (Save Garage 1.50.0): a police belt and gloves added to Lucia's bunny pyjamas were worn
// in the game. The checks added since aren't tested on a PS5. Still experimental.
//
// A saved outfit is one SavedOutfits record a slot: {"$key": slot, IncludedKits [{KitName, StateName}],
// KitPedDefinitions [], WardrobeName {label}, flag}. The editor only ever writes that exact shape (outfits.record_text),
// into one of the 11 outfit slots, never the game's 20 own slots, never the outfit being worn.
//
// What counts as evidence (Save Garage's rules, each refusal a FeatureError and nothing written):
//   * a garment the character can have: a catalogue wardrobe item for it, or one the game wrote into one of its 31
//     records in this save or a bundled outfit. Else 'unverified_garment'; the other character's catalogue item is
//     'not_compatible'. equip.HIDES (a PS5 showed it hiding a whole outfit) is 'hides_outfit'.
//   * one garment a wardrobe slot ('slot_clash': two lower-body pieces hid an outfit on a PS5).
//   * a StateName the garment has somewhere in that evidence, else equip.state_for's answer, the one state the other
//     colours of its model have (family_state), or a state the game's own outfit definitions give it (wearstates).
//     Otherwise 'unknown_state' ('untested_state' behind the character's allowUntested). A state no record, bundled
//     outfit or known word has is 'bad_state'.
//   * a name that is a label the character's records use, a bundled outfit's, or the generic "Outfit"; a mission's
//     title is 'unknown_label', anything else 'bad_label'. A record with garments needs a name ('unnamed_outfit').
//   * a flag only where the slot has it already or the whole record is the game's or a bundle's ('unverified_flag').
//   * a costume piece the character doesn't own and can't be given is 'unowned_garment' unless the record holds its
//     whole game outfit, or the slot held that piece already (KEPT PIECES).
//   A slot's allowUnwritten lets an unverified or unowned garment through as 'unwritten_garment' (never hides_outfit or
//   garment_dropped, but the 27 dropped masks tryonpieces offers). acknowledgeUnverified lets unknown_state and
//   unknown_label through.
//
// What it changes: catalogue wardrobe items the new records hold that the character lacks are added first
// (items.apply); then each changed record's text is replaced in place and the section is re-parsed and compared with
// the original with exactly those records replaced (outfits._verify). The same edit again changes nothing.
import * as equip from './equip.mjs';
import * as fl from './featurelib.mjs';
import * as gamelabels from './gamelabels.mjs';
import * as garmentdrops from './garmentdrops.mjs';
import * as garmentnames from './garmentnames.mjs';
import * as items from './items.mjs';
import * as money from './money.mjs';
import * as O from './outfits.mjs';
import * as tryonpieces from './tryonpieces.mjs';
import { data } from './data.mjs';
import { loads, textMemo } from './py.mjs';

const D = data('outfitdata');
export const FEATURE = 'outfit_editor';
export const SEC = O.SEC;
export const WHO = ['lucia', 'jason'];
export const GENERIC = 0xcbe62f7c;                               // the game's "Outfit": the name of an outfit a player saves
export const BASE = equip.BASE;
// the most garments one record may hold: 60 is within what the game writes in that list (records of 42 and 60 garments
// copied from the game's own slot were listed and worn on a PS5)
export const MAX_KITS = 60;
export const EXPORT_FORMAT = 'save-garage-outfit', EXPORT_VERSION = 1;
const ENTRY = Object.fromEntries(O.ENTRIES);
export const BUNDLED_LABELS = new Map();
for (const o of D.OUTFITS) if (o.name && !BUNDLED_LABELS.has(parseInt(o.label, 16))) BUNDLED_LABELS.set(parseInt(o.label, 16), o.name);
const BUNDLED = Object.fromEntries(WHO.map((w) => [w, D.OUTFITS.filter((o) => o.who === w && !o.story)]));
// the story outfits (the game's own looks): whole outfits and labels like the bundled ones, but their states are only
// evidence for those garments (story_states)
const STORY = Object.fromEntries(WHO.map((w) => [w, D.OUTFITS.filter((o) => o.who === w && o.story)]));
// "Remove all clothing": the game's own Nudist outfit for each character (flag 0), a whole bundled game outfit, so it
// goes through check() with nothing to acknowledge. {who: {kits: [[garment hex, state hex]], label: hex}}
export const BARE = {};
for (const o of D.OUTFITS) if (o.name === 'Nudist' && !o.flag && WHO.includes(o.who) && !BARE[o.who]) BARE[o.who] = { kits: o.kits.map(([g, s]) => [g, s]), label: o.label };
// every garment the game's Nudist outfits use (hex): a recent game update stopped bare looks showing, so the page warns
export const BARE_PIECES = [...new Set(D.OUTFITS.filter((o) => o.name === 'Nudist' && WHO.includes(o.who)).flatMap((o) => o.kits.map(([g]) => g)))].sort();
// garment and StateName pairs seen in a saved outfit on a PS5 that the bundled outfits don't have
export const PS5_SEEN = { jason: [[0xf8511dd0, 0x7374b376], [0xfbb41b17, 0xcf0f312f], [0x6fa0a94b, 0x44e21c90], [0x7b3dc03d, 0x44e21c90], [0xbe0ca13f, 0x44e21c90]], lucia: [] };
const ps5Has = (who, g, s) => PS5_SEEN[who].some(([x, y]) => x === g && y === s);
// pairs of wardrobe slots the game wears together in the bottoms area (the page's picker keeps both)
export const SLOT_LOWER = 0x7b3af719, SLOT_UNDER_LOWER = 0x75eb6957, SLOT_SOCKS = 0x74b680fb;
export const LAYERS = [[SLOT_LOWER, SLOT_UNDER_LOWER], [SLOT_LOWER, SLOT_SOCKS]];
export const ACK_CODES = ['unknown_state', 'unknown_label'];
export const ALLOWED_CODES = ['unwritten_garment', 'untested_state'];
export const HARD_CODES = ['not_compatible', 'hides_outfit', 'bad_state', 'unverified_garment', 'garment_dropped', 'unowned_garment'];
export const HIDES_ANY = new Set(Object.values(equip.HIDES).flatMap((m) => [...m.keys()]));
const WEAR = data('wearstates').GAME;                            // {who: {decimal id: [kind, [states]]}}
const wearOf = (who, g) => WEAR[who]?.[String(g)] ?? [null, []];

export const _hex = (v) => (Number(v) >>> 0).toString(16).padStart(8, '0');
const hexInt = (x) => parseInt(x && typeof x === 'object' ? x.$data : x, 16);

// A garment's model: its internal name less the colour number. Each colour of a model is an item of its own with the
// same mesh: the way the game wears one colour is the way it wears the others.
let _FAMILY = null;
export function _family(g) {
  if (_FAMILY === null) {
    const names = new Map();
    for (const [i, e] of items.ITEMS) if (e.n) names.set(i, e.n);
    for (const [h, v] of Object.entries(data('garmentdata').FOUND)) if (!names.has(parseInt(h, 16))) names.set(parseInt(h, 16), v[0]);
    const fam = new Map();
    for (const [i, n] of names) {
      const m = /^(garment_s01_[a-z0-9]+_[a-z0-9]+_\d+)_\d+$/.exec(n);
      if (m) { if (!fam.has(m[1])) fam.set(m[1], []); fam.get(m[1]).push(i); }
    }
    _FAMILY = new Map();
    for (const v of fam.values()) for (const i of v) _FAMILY.set(i, v);
  }
  return _FAMILY.get(g) || [];
}

export const _entry = (doc, who) => doc[fl.CODE][fl.key(SEC)][O.K_PLAYERS].find((e) => e.$key === `0x${_hex(ENTRY[who])}`);
// Map(slot -> [kits [[garment, state]], label, flag]) of an entry's 31 records
export function _recs(entry) {
  const out = new Map();
  for (const r of entry[O.K_OUTFITS]) {
    out.set(hexInt(r.$key), [r[equip.K_KITS].map((k) => [hexInt(k[equip.K_KIT]), hexInt(k[equip.K_STATE])]), hexInt(r['$0xce95106e']), Number(r['$0xd690d968'])]);
  }
  return out;
}
const kitsKey = (kits) => kits.map(([g, s]) => `${g}:${s}`).join(',');
const setKey = (gs) => [...new Set(gs)].sort((a, z) => a - z).join(',');

// the PlayerAppearance text parsed once for both characters and every step of a check (read only)
const _parsed = textMemo(loads, 3);

// What this save (and the bundled outfits) show for one character: each garment's states, the labels in use, the
// records that exist, the wardrobe rows.
export class _Evidence {
  constructor(t, inv_txt, who) {
    this.who = who;
    this.t = t;
    this.entry = _entry(_parsed(t), who);
    if (!this.entry) throw new TypeError('no entry');
    this.recs = _recs(this.entry);
    this.states = new Map();                                     // garment -> Set of states
    this.whole = new Set();                                      // exact (kits, label, flag) records the game or a bundle has
    this.whole_kits = new Map();                                 // the same, garments only: setKey -> [garments]
    const addState = (m, g, s) => { if (!m.has(g)) m.set(g, new Set()); m.get(g).add(s); };
    const addWhole = (kits, label, flag) => { this.whole.add(`${kitsKey(kits)}|${label}|${flag}`); const gs = kits.map(([g]) => g); this.whole_kits.set(setKey(gs), [...new Set(gs)]); };
    // the outfit slots Save Garage doesn't know (outfits UNKNOWN SLOTS): no evidence, only a clear may be written there
    this.unknown = new Set([...this.recs].filter(([slot, [kits, label, flag]]) => O.OUTFIT_SLOTS.has(slot) && !label && (kits.length || flag)).map(([slot]) => slot));
    for (const [slot, [kits, label, flag]] of this.recs) {
      if (this.unknown.has(slot)) continue;
      for (const [g, s] of kits) addState(this.states, g, s);
      addWhole(kits, label, flag);
    }
    for (const o of BUNDLED[who]) {
      const kits = o.kits.map(([g, s]) => [parseInt(g, 16), parseInt(s, 16)]);
      for (const [g, s] of kits) addState(this.states, g, s);
      addWhole(kits, parseInt(o.label, 16), o.flag);
    }
    this.story_states = new Map();                               // the game's own looks
    for (const o of STORY[who]) {
      const kits = o.kits.map(([g, s]) => [parseInt(g, 16), parseInt(s, 16)]);
      for (const [g, s] of kits) addState(this.story_states, g, s);
      addWhole(kits, parseInt(o.label, 16), o.flag);
    }
    // every StateName the game is known to write; a state outside it is bad_state
    this.known_states = new Set([...equip.STATES.keys(), ...[...this.states.values()].flatMap((x) => [...x]), ...PS5_SEEN[who].map(([, s]) => s),
      ...Object.values(WEAR[who] || {}).flatMap(([, sts]) => sts), ...[...this.story_states.values()].flatMap((x) => [...x])]);
    this.labels = new Map([[GENERIC, 'Outfit']]);
    for (const [lab, name] of BUNDLED_LABELS) if (!this.labels.has(lab)) this.labels.set(lab, name);
    for (const [, [, label]] of this.recs) if (label && !this.labels.has(label)) this.labels.set(label, O.label_name(label));
    try {
      const w = equip._wardrobes(inv_txt);
      this.rows = (w[who] || [null, []])[1];
      this.inv_ok = who in w;
    } catch (e) {
      if (!(e instanceof fl.FeatureError)) throw e;
      this.rows = []; this.inv_ok = false;
    }
    this.rowmap = equip._row_slots(this.rows);
    this.owned = new Set(this.rows.map(([i]) => i));
    this.worn = new Set(this.rows.filter(([, , f]) => f).map(([i]) => i));
  }

  // 'mine' (a catalogue wardrobe item for this character), 'other' (for the other one) or null
  catalog(g) {
    const e = items.ITEMS.get(g);
    if (!e || e.l !== 4) return null;
    return e.c.includes(items.WHO_CODE[this.who]) ? 'mine' : 'other';
  }

  // whether the character has, or can be given, a wardrobe item for this garment (true when the wardrobe can't be read)
  ownable(g) { return !this.inv_ok || this.owned.has(g) || this.catalog(g) === 'mine'; }

  // [problem codes] for one garment in an outfit of this character. allow: the slot's allowUnwritten. whole: the garment
  // comes with a whole game outfit the record holds. untested: the character's allowUntested.
  garment(g, s, allow = false, whole = false, untested = false) {
    if (equip.HIDES[this.who]?.has(g)) return ['hides_outfit'];
    if (!this.known_states.has(s)) return ['bad_state'];
    if (ps5Has(this.who, g, s)) return [];
    const cat = this.catalog(g), seen = this.states.get(g), story = this.story_states.get(g) || new Set();
    if (cat === 'other' && !seen && !story.size) return ['not_compatible'];
    if ((items.TRY_ON_()[_hex(g)]?.who ?? this.who) !== this.who && !seen && !story.size) return ['not_compatible'];
    const out = [];
    if (cat === null && !seen && !story.size) {
      if (!allow) return ['unverified_garment'];
      if (HIDES_ANY.has(g)) return ['hides_outfit'];
      if (garmentdrops.DROPPED.has(g) && !tryonpieces.DROPPED_OK.has(g)) return ['garment_dropped'];
      return ['unwritten_garment'];
    }
    if (!whole && !this.ownable(g)) {                           // a costume piece in a mix of the player's own (UNOWNED)
      if (!allow) return ['unowned_garment'];
      out.push('unwritten_garment');
    }
    if (story.has(s)) {
      // a state the game's own look wears it in
    } else if (seen) {
      if (!seen.has(s) && !this.kind_states(g).includes(s)) out.push('unknown_state');
    } else {
      const slot = equip._kit_slot(g, this.rowmap);
      let st = null;
      if (slot !== null && slot !== undefined) [st] = equip.state_for(this.t, this.who, g, slot, this.rowmap);
      if (st !== s && this.family_state(g) !== s && !this.game_states(g).includes(s) && !this.kind_states(g).includes(s)) {
        out.push(untested && cat === 'mine' && (s === this.guess(g) || s === BASE) ? 'untested_state' : 'unknown_state');
      }
    }
    return out;
  }

  // the states the game's own outfit definitions give this garment ('item') or the other colours of its model ('model')
  game_states(g) {
    const [k, sts] = wearOf(this.who, g);
    return k === 'item' ? sts : k === 'model' ? sts.slice(0, 1) : [];
  }

  // the states the game gives every garment of g's kind, when it never wears that kind in BASE (a pullover hoodie)
  kind_states(g) { return equip.no_base(this.who, g) ? equip.kind_states(this.who, g) : []; }

  // the state the page writes for an untested piece: the one most used by the other colours of its model, else BASE
  guess(g) {
    const c = new Map();
    const [k, sts] = wearOf(this.who, g);
    if (k) sts.forEach((st, i) => c.set(st, (c.get(st) || 0) + sts.length - i));
    for (const x of _family(g)) if (x !== g) for (const st of this.states.get(x) || []) c.set(st, (c.get(st) || 0) + 1);
    for (const st of [...c.keys()]) if (!this.known_states.has(st)) c.delete(st);
    if (!c.size && this.kind_states(g).length) return this.kind_states(g)[0];
    if (!c.size) return BASE;
    let best = null;                                             // max over sorted keys by (count, is BASE): the first best wins
    for (const st of [...c.keys()].sort((a, z) => a - z)) {
      if (best === null || c.get(st) > c.get(best) || (c.get(st) === c.get(best) && st === BASE && best !== BASE)) best = st;
    }
    return best;
  }

  // the catalogue wardrobe items of this character that garment() would mark 'unknown_state' in any state the page can
  // pick for them (hex): the page says "Not tested yet" on them
  untested() {
    const recs = equip._records(this.t, this.who);
    const by_slot = new Map();
    for (const [k, st] of recs) { const sl = equip._kit_slot(k, this.rowmap) ?? null; if (!by_slot.has(sl)) by_slot.set(sl, new Set()); by_slot.get(sl).add(st); }
    const code = items.WHO_CODE[this.who], ps5 = new Set(PS5_SEEN[this.who].map(([x]) => x));
    const seenBy = equip.STATES_SEEN_BY_()[this.who] || new Map();
    const out = [];
    for (const [g, e] of items.ITEMS) {
      if (e.l !== 4 || !e.c.includes(code) || this.states.has(g) || ps5.has(g)) continue;
      const slot = equip._kit_slot(g, this.rowmap);
      if (slot !== null && slot !== undefined) {
        const seen = new Set([...(by_slot.get(slot) || []), ...Object.keys(seenBy.get(slot) || {}).map((x) => parseInt(x, 16))]);
        if ([...seen].every((x) => x === BASE)) continue;
      }
      if (this.family_state(g) === null && !this.game_states(g).length && !this.kind_states(g).length) out.push(_hex(g));
    }
    return out.sort();
  }

  // {garment: StateName}, hex, for each untested() piece: what the page writes when allowUntested is on
  guesses() { return Object.fromEntries(this.untested().map((h) => [h, _hex(this.guess(parseInt(h, 16)))])); }

  // {garment: StateName}, hex, for this character's catalogue items never worn here whose state is known another way
  model_states() {
    const code = items.WHO_CODE[this.who], out = {};
    for (const [g, e] of items.ITEMS) {
      if (e.l === 4 && e.c.includes(code) && !this.states.has(g)) {
        let st = this.family_state(g);
        if (st === null && this.game_states(g).length) st = this.game_states(g)[0];
        if (st === null && this.kind_states(g).length) st = this.kind_states(g)[0];
        if (st !== null) out[_hex(g)] = _hex(st);
      }
    }
    return out;
  }

  // the one StateName the other colours of g's model have in the evidence, else null
  family_state(g) {
    const fam = _family(g), sts = new Set();
    for (const x of fam) if (x !== g) for (const st of this.states.get(x) || []) sts.add(st);
    for (const [x, st] of PS5_SEEN[this.who]) if (x !== g && fam.includes(x)) sts.add(st);
    return sts.size === 1 ? [...sts][0] : null;
  }

  // a garment as the page shows it
  component(g, s) {
    const e = items.ITEMS.get(g) || null, slot = equip._kit_slot(g, this.rowmap);
    return { id: _hex(g), state: _hex(s), name: e?.t || e?.n || D.NAMES[_hex(g)] || equip.EXTRA_NAMES.get(g) || null,
      label: garmentnames.label(g), labelParts: garmentnames.parts(g),
      slot: slot ? _hex(slot) : null, slotName: slot ? equip.SLOT_NAME.get(slot) ?? null : null,
      cat: e ? e.cat : null, catalog: this.catalog(g), owned: this.inv_ok ? this.owned.has(g) : null,
      worn: this.inv_ok ? this.worn.has(g) : null, seen: this.states.has(g) };
  }

  // {garment: [the StateNames it has somewhere in the evidence]}, hex
  shown() {
    const out = new Map([...this.states].map(([g, s]) => [g, new Set(s)]));
    for (const [g, s] of PS5_SEEN[this.who]) { if (!out.has(g)) out.set(g, new Set()); out.get(g).add(s); }
    return Object.fromEntries([...out].sort(([a], [z]) => a - z).map(([g, s]) => [_hex(g), [...s].map(_hex).sort()]));
  }
}

// ---------------------------------------------------------------- read
// the also-worn items (hex) equip.apply takes off with takeOffKept: catalogue clothing for this character, not the
// vest, whose wardrobe row at its own catalogue slot is flagged worn while the outfit worn doesn't hold it
function _take_off(t, ev, who, worn_elsewhere) {
  let in_kits;
  try { in_kits = new Set(equip._active(t, who)[1].map(([k]) => k)); } catch (e) { if (e instanceof fl.FeatureError) return []; throw e; }
  const out = [];
  for (const x of worn_elsewhere) {
    const h = parseInt(x, 16), r = equip.resolve(h);
    if (!r.known || r.kind === 'vest' || !r.who.includes(who) || in_kits.has(h)) continue;
    const slot = parseInt(r.slot, 16);
    if (ev.rows.some(([i, sl, f]) => i === h && sl === slot && f)) out.push(x);
  }
  return out;
}

// a garment's name (int or hex) as the page shows it, or null: the game's words for it first, then the catalogue's
export function piece_name(g) {
  const n = typeof g === 'string' ? parseInt(g, 16) : g, e = items.ITEMS.get(n);
  return garmentnames.parts(n)?.[0] || e?.t || e?.n || D.NAMES[_hex(n)] || equip.EXTRA_NAMES.get(n) || null;
}

// For the page: per character the outfit it has on, its 11 outfit slots in the game's order, the labels and states it
// may use, the evidence the page shows per piece, and the problem when PlayerSavedOutfits can't be edited at all.
export function read(b) {
  const s = new fl.Save(b);
  let t = null;
  try { t = s.text(SEC); } catch (e) { if (!(e instanceof money.SaveError)) throw e; }
  const inv = s.text(money.SEC_INV);
  let problem = null, detail = null;
  try {
    if (t === null) throw O._bad('the PlayerAppearance section (9653b39d) is missing from this save');
    O._layout(t);
  } catch (e) {
    if (!(e instanceof fl.FeatureError)) throw e;
    problem = 'outfits_layout'; detail = e.detail ?? null;
  }
  const chars = [];
  for (const who of WHO) {
    const c = { key: who, problem, problemDetail: detail, current: null, slots: [], labels: [], states: [], shown: {} };
    if (t === null) { chars.push(c); continue; }
    let ev;
    try { ev = new _Evidence(t, inv, who); } catch (e) {
      if (e instanceof TypeError || e instanceof RangeError || e instanceof SyntaxError) { c.problem ||= 'outfits_layout'; chars.push(c); continue; }
      throw e;
    }
    const act = hexInt(ev.entry[equip.K_ACTIVE]), pref = hexInt(ev.entry['$0x8272bc03']);
    const kits = (ev.recs.get(act) || [[], 0, 0])[0], inKits = new Set(kits.map(([g]) => g));
    c.current = { slot: _hex(act), preferred: _hex(pref), kits: kits.map(([g, st]) => ev.component(g, st)),
      wornElsewhere: ev.rows.filter(([i, , f]) => f && !inKits.has(i)).map(([i]) => _hex(i)) };
    c.current.takeOff = _take_off(t, ev, who, c.current.wornElsewhere);
    for (const slot of O.SLOTS) {
      if (!O.OUTFIT_SLOTS.has(slot)) continue;
      const [k, label, flag] = ev.recs.get(slot);
      c.slots.push({ slot: _hex(slot), empty: !k.length && !label && !flag, leftover: !k.length && label !== 0 && label !== GENERIC,
        unknown: ev.unknown.has(slot), pieces: k.length, label: _hex(label), labelName: label ? ev.labels.get(label) ?? null : null, flag,
        kits: k.map(([g, st]) => ev.component(g, st)), listed: slot !== O.HIDDEN });
    }
    c.unknownSlots = O.SLOTS.filter((x) => O.OUTFIT_SLOTS.has(x)).map((sl, i) => [sl, i + 1]).filter(([sl]) => ev.unknown.has(sl))
      .map(([sl, n]) => ({ slot: _hex(sl), number: n, pieces: ev.recs.get(sl)[0].length }));
    c.labels = [...ev.labels].sort(([ha, na], [hz, nz]) => (na === null) - (nz === null) || ((na || '') < (nz || '') ? -1 : (na || '') > (nz || '') ? 1 : 0) || ha - hz)
      .map(([h, n]) => ({ hash: _hex(h), name: n }));
    const seen = new Set([...[...ev.states.values()].flatMap((x) => [...x]), ...equip.STATES.keys()]);
    const sk = (st) => [st !== BASE ? 1 : 0, equip.STATES.get(st) ?? '~', st];
    c.states = [...seen].sort((a, z) => { const x = sk(a), y = sk(z); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1; return 0; })
      .map((st) => ({ hash: _hex(st), name: equip.STATES.get(st) ?? null }));
    c.shown = ev.shown();
    c.owned = ev.inv_ok ? [...ev.owned].map(_hex).sort() : null;
    c.wholeOutfits = [...ev.whole_kits.values()].filter((w) => w.length).map((w) => w.map(_hex).sort()).sort((a, z) => (a.join() < z.join() ? -1 : 1));
    c.untested = ev.untested();
    c.modelStates = ev.model_states();
    c.guessStates = ev.guesses();
    c.barePreset = BARE[who] ?? null;
    chars.push(c);
  }
  return { feature: FEATURE, characters: chars, maxKits: MAX_KITS, generic: _hex(GENERIC), trunkPieces: O.trunk_ids(), maskPieces: O.mask_ids(),
    armourPieces: O.armour_ids(), barePieces: [...BARE_PIECES], layers: LAYERS.map((p) => p.map(_hex).sort()), risk: 'experimental' };
}

// ---------------------------------------------------------------- export / import
// one outfit slot as this editor's JSON export (import takes it back, here or in another save)
export function exportSlot(b, who, slot) {
  if (!WHO.includes(who)) throw new fl.FeatureError('bad_request');
  const si = equip.parse_hash(slot);
  if (!O.OUTFIT_SLOTS.has(si)) throw new fl.FeatureError('not_offered');
  const t = new fl.Save(b).text(SEC);
  O._layout(t);
  const [kits, label, flag] = _recs(_entry(loads(t), who)).get(si);
  return { format: EXPORT_FORMAT, version: EXPORT_VERSION, character: who, slot: _hex(si), label: _hex(label),
    labelName: BUNDLED_LABELS.get(label) || O.label_name(label), flag, kits: kits.map(([g, s]) => [_hex(g), _hex(s)]) };
}
export { exportSlot as export };

// an export -> [character, slot hex, target], bad_export when it isn't one. The target still goes through every check
export function from_export(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || obj.format !== EXPORT_FORMAT || obj.version !== EXPORT_VERSION) throw new fl.FeatureError('bad_export');
  const who = obj.character, slot = obj.slot, kits = obj.kits;
  if (!WHO.includes(who) || typeof slot !== 'string' || !Array.isArray(kits)) throw new fl.FeatureError('bad_export');
  let target, si;
  try {
    target = _target({ kits, label: obj.label, flag: obj.flag ?? 0 });
    si = equip.parse_hash(slot);
  } catch (e) { if (e instanceof fl.FeatureError) throw new fl.FeatureError('bad_export'); throw e; }
  return [who, _hex(si), { kits: target[0].map(([g, s]) => [_hex(g), _hex(s)]), label: _hex(target[1]), flag: target[2] }];
}

// ---------------------------------------------------------------- apply
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
// a slot's target {kits: [[garment, state]], label: hex, flag: 0-999, allowUnwritten: bool} | null -> [kits, label, flag]
export function _target(x) {
  if (x === null || x === undefined) return [[], 0, 0];
  if (!isObj(x) || Object.keys(x).some((k) => !['kits', 'label', 'flag', 'allowUnwritten'].includes(k))) throw new fl.FeatureError('bad_request');
  if (typeof (x.allowUnwritten ?? false) !== 'boolean') throw new fl.FeatureError('bad_request');
  const kits = x.kits ?? [];
  if (!Array.isArray(kits)) throw new fl.FeatureError('bad_request');
  if (kits.length > MAX_KITS) throw new fl.FeatureError('too_many_kits');
  const out = [];
  for (const k of kits) {
    if (!Array.isArray(k) || k.length !== 2) throw new fl.FeatureError('bad_request');
    out.push([equip.parse_hash(k[0]), equip.parse_hash(k[1])]);
  }
  if (new Set(out.map(([g]) => g)).size !== out.length) throw new fl.FeatureError('bad_request');   // one garment once
  let label = x.label ?? '0';
  label = [0, '0', '00000000', '0x00000000', null].includes(label) ? 0 : equip.parse_hash(label);
  const flag = x.flag ?? 0;
  if (!Number.isInteger(flag) || flag < 0 || flag > 999) throw new fl.FeatureError('bad_request');
  if (out.length && !label) throw new fl.FeatureError('unnamed_outfit');
  if (!out.length && flag) throw new fl.FeatureError('bad_request');   // a record without garments never has the flag
  return [out, label, flag];
}

// {who: {slots: {slot hex: target | null}, acknowledgeUnverified, allowUntested}} -> {who: [Map(slot -> target), ack, untested]}
export function _norm(edit) {
  if (!isObj(edit) || Object.keys(edit).some((k) => !WHO.includes(k))) throw new fl.FeatureError('bad_request');
  const out = {};
  for (const who of WHO) {
    const c = edit[who];
    if (c === null || c === undefined) continue;
    if (!isObj(c) || Object.keys(c).some((k) => !['slots', 'acknowledgeUnverified', 'allowUntested'].includes(k)) || !isObj(c.slots ?? {})) throw new fl.FeatureError('bad_request');
    const ack = c.acknowledgeUnverified ?? false, unt = c.allowUntested ?? false;
    if (typeof ack !== 'boolean' || typeof unt !== 'boolean') throw new fl.FeatureError('bad_request');
    const slots = new Map();
    for (const [sk, x] of Object.entries(c.slots ?? {})) {
      const si = equip.parse_hash(sk);
      if (!O.OUTFIT_SLOTS.has(si)) throw new fl.FeatureError('not_offered');
      slots.set(si, _target(x));
    }
    if (slots.size) out[who] = [slots, ack, unt];
  }
  return out;
}

// {who: Set of slots} whose target has allowUnwritten: true (after _norm has checked the shapes)
function _allowed(edit) {
  const out = {};
  for (const [who, c] of Object.entries(edit || {})) {
    for (const [sk, x] of Object.entries(c?.slots || {})) {
      if (isObj(x) && x.allowUnwritten === true && (x.kits || []).length) (out[who] ||= new Set()).add(equip.parse_hash(sk));
    }
  }
  return out;
}

// the garments of a slot's new kits the not-owned rule leaves alone: those of each whole game outfit the record holds,
// and those the slot's own record holds already in this save (KEPT PIECES)
function _whole(ev, si, kits) {
  const have = new Set(kits.map(([g]) => g)), out = new Set();
  for (const w of ev.whole_kits.values()) if (w.length && w.every((g) => have.has(g))) for (const g of w) out.add(g);
  for (const [g] of (ev.recs.get(si) || [[], 0, 0])[0]) if (have.has(g)) out.add(g);
  return out;
}

// a refusal of one slot, saying which: .part 'outfitEditor' and .field '<who>:<slot hex>'
function _where(e, who, si) { e.part = 'outfitEditor'; e.field = `${who}:${_hex(si)}`; return e; }

// every slot's problems, nothing written: {who: {slot hex: [codes]}}. Raises for what can never be written; only
// ACK_CODES, and ALLOWED_CODES in a slot that allows them, are ever left in the lists.
export function check(b, edit) {
  const plan = _norm(edit), allowed = _allowed(edit);
  const s = new fl.Save(b), t = s.text(SEC);
  O._layout(t);
  const inv = s.text(money.SEC_INV), out = {};
  for (const [who, [slots, , unt]] of Object.entries(plan)) {
    const ev = new _Evidence(t, inv, who);
    const worn = equip.parse_hash(ev.entry[O.ENTRY_KEYS[2]].$data);   // ActiveOutfitSlot
    const res = {};
    for (const [si, [kits, label, flag]] of slots) {
      if (si === worn) throw _where(new fl.FeatureError('slot_worn'), who, si);
      if (ev.unknown.has(si) && (kits.length || label || flag)) throw _where(new fl.FeatureError('slot_unknown'), who, si);
      const probs = [], whole = _whole(ev, si, kits);
      for (const [g, st] of kits) {
        const p = ev.garment(g, st, allowed[who]?.has(si) ?? false, whole.has(g), unt);
        for (const hard of HARD_CODES) if (p.includes(hard)) throw _where(new fl.FeatureError(hard, _hex(g)), who, si);
        for (const x of p) if (!probs.includes(x)) probs.push(x);
      }
      const at = kits.map(([g]) => equip._kit_slot(g, ev.rowmap)).filter((x) => x !== null && x !== undefined);   // one garment a wardrobe slot
      if (at.length !== new Set(at).size) throw _where(new fl.FeatureError('slot_clash'), who, si);
      if (label && !ev.labels.has(label)) {
        if (!gamelabels.OWNER_LABELS.has(label)) throw _where(new fl.FeatureError('bad_label'), who, si);
        probs.push('unknown_label');
      }
      if (flag && ev.recs.get(si)[2] !== flag && !ev.whole.has(`${kitsKey(kits)}|${label}|${flag}`)) throw _where(new fl.FeatureError('unverified_flag'), who, si);
      res[_hex(si)] = probs;
    }
    out[who] = res;
  }
  return out;
}

// each garment's own problem codes, nothing raised for them (the page's status of each piece): {who: {slot hex:
// {garment hex: [codes]}}}. Shapes and layout still raise as in check.
export function check_pieces(b, edit) {
  const plan = _norm(edit), allowed = _allowed(edit);
  const s = new fl.Save(b), t = s.text(SEC);
  O._layout(t);
  const inv = s.text(money.SEC_INV), out = {};
  for (const [who, [slots, , unt]] of Object.entries(plan)) {
    const ev = new _Evidence(t, inv, who), res = (out[who] ||= {});
    for (const [si, [kits]] of slots) {
      const whole = _whole(ev, si, kits);
      res[_hex(si)] = Object.fromEntries(kits.map(([g, st]) => [_hex(g), ev.garment(g, st, allowed[who]?.has(si) ?? false, whole.has(g), unt)]));
    }
  }
  return out;
}

// -> [new Buffer, log]. Clears and edits alike are "set this slot to this record".
export function apply(b, edit) {
  const plan = _norm(edit);
  if (!Object.keys(plan).length) return [b, []];
  const problems = check(b, edit);
  for (const [who, [, ack]] of Object.entries(plan)) {
    for (const [sk, probs] of Object.entries(problems[who])) {
      const acks = probs.filter((p) => !ALLOWED_CODES.includes(p));
      if (acks.length && !ack) throw _where(new fl.FeatureError(acks[0]), who, parseInt(sk, 16));
    }
  }
  const s0 = new fl.Save(b), t0 = s0.text(SEC), spans0 = O._layout(t0);
  const writes = {};
  for (const [who, [slots]] of Object.entries(plan)) {
    for (const [si, [kits, label, flag]] of slots) {
      const rec = O.record_text(si, kits, label, flag), [a, z] = spans0[who].get(si);
      if (t0.slice(a, z) !== rec) (writes[who] ||= new Map()).set(si, rec);
    }
  }
  if (!Object.keys(writes).length) return [b, []];
  // 1. catalogue wardrobe items the new records hold that the character lacks, through the Wardrobe's own add path
  let log = [], b1 = b;
  const add = [], inv = s0.text(money.SEC_INV);
  for (const who of WHO) {
    if (!writes[who]) continue;
    const ev = new _Evidence(t0, inv, who), want = [];
    for (const si of writes[who].keys()) for (const [g] of plan[who][0].get(si)[0]) if (ev.catalog(g) === 'mine' && !want.includes(g)) want.push(g);
    if (want.length && !ev.inv_ok) throw new fl.FeatureError('items_layout');
    for (const g of want) if (!ev.owned.has(g)) add.push({ owner: who, item: _hex(g) });
  }
  if (add.length) {
    const [nb, ilog] = items.apply(b, { add });
    b1 = nb;
    for (const x of ilog) if (x.what === 'items' && x.character in O.NAME) x.label = `Items added for edited outfits (${O.NAME[x.character]})`;
    log = log.concat(ilog);
  }
  // 2. the records, last first, then re-parsed and compared with the original
  const s = new fl.Save(b1), t = s.text(SEC);
  if (t !== t0) throw new fl.FeatureError('verify_failed');
  const spans = O._layout(t);
  let t2 = t;
  const reps = Object.entries(writes).flatMap(([who, w]) => [...w].map(([si, rec]) => [...spans[who].get(si), rec])).sort((x, y) => y[0] - x[0]);
  for (const [a, z, rec] of reps) t2 = t2.slice(0, a) + rec + t2.slice(z);
  O._verify(t, t2, writes);
  s.set_text(SEC, t2);
  const out = s.build();
  const doc = loads(t), old = Object.fromEntries(Object.keys(writes).map((who) => [who, _recs(_entry(doc, who))]));
  for (const who of WHO) {
    for (const si of [...(writes[who]?.keys() || [])].sort((a, z) => a - z)) {
      const [k, label] = plan[who][0].get(si), [ok, olabel] = old[who].get(si);
      const what = !k.length && !label ? 'cleared' : !ok.length && !olabel ? 'set' : 'edited';
      log.push({ what: 'outfits', label: `Outfit slot ${_hex(si)} ${what} (${O.NAME[who]})`, from: ok.length, to: k.length, character: who,
        slot: _hex(si), garments: k.length, unverified: problems[who][_hex(si)] });
    }
  }
  return [out, log];
}
