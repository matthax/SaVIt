// Port of NotHGM/save-garage engine/storyhair.py (GPL-3.0, with the additional terms in NOTICE): give Lucia one of her
// story hairstyles, and optionally her story hair colour (the Wardrobe and gear section's "Story hairstyles (Lucia)").
//
// WHERE HER HAIR IS (PlayerAppearance section 9653b39d): her PlayerSavedOutfits entry ($key joaat 'player_lucia')
// holds SavedOutfits, 31 records, each listing IncludedKits as {KitName, StateName}. Her hair is two of those kits: the
// hair STYLE (catalogue slot 68146fbf, a story style, or hairdata.STYLES) and the hair COLOUR (slot c428c925, the story
// colour b9691420, or hairdata.COLOURS), both at StateName BASE, in her base look 3db5f65a and the other records with
// hair. The 11 saved-outfit slots are never read or written here.
// WHAT IT CHANGES ({lucia: {style: '<hex>', colour: 'story' | 'keep', repair?: bool}}): in every one of her records
// with a hair-style kit, the 8 hex digits of that KitName become the chosen style; with colour 'story', the record's
// colour kit becomes b9691420 too. An 8-digit token for an 8-digit token; a record already holding the kits isn't
// rewritten. Read back: every differing byte inside a planned token, the section still parses, each record holds the
// chosen kits, or nothing is written (verify_failed). A look that can't be read safely is skipped and left as it was;
// a look in a StateName other than BASE gets the style with its state kept and its colour left alone. 'repair'
// (lookrepair.mjs) runs first.
// REFUSED: no_hair, hair_layout (detail: entry_missing, entry_twice, records_layout), not_offered, bad_request,
// verify_failed. RISK: Chapter 2 waves, Long braid, Curly side ponytail and Sleek high ponytail tested on a PS5; the
// other styles are the same swap, not yet loaded on a console.
import * as fl from './featurelib.mjs';
import * as gamenames from './gamenames.mjs';
import * as hairdata from './hairdata.mjs';
import * as items from './items.mjs';
import * as P from './player.mjs';
import { data } from './data.mjs';
import { loads } from './py.mjs';

export const FEATURE = 'storyhair';
export const LOOKS = P.LOOKS, K_OUTFITS = P.K_OUTFITS, K_SAVED = P.K_SAVED, K_KITS = P.K_KITS;
export const BASE = P.KIT_BASE;                              // StateName BASE: the state every hair kit has
export const STYLE_SLOT = 0x68146fbf, COLOUR_SLOT = 0xc428c925;
export const BASE_RECORD = 0x3db5f65a;                       // her base look: the record whose hair is "current"
export const OUTFIT_SLOTS = new Set(data('outfitdata').OUTFIT_SLOTS.map((x) => parseInt(x, 16)));
export const WHO = ['lucia'];
// [id, name, the model the menu captures show, tested on a PS5]: the order the page lists them in
export const STYLES = [['a187dec1', 'Chapter 2 waves', 'hairlob_fr1_016_wavy_l07', true],
  ['6680f06e', 'Long braid', 'long French braid', true],
  ['15a16cb0', 'Curly side ponytail', 'hairponytail_fr1_014_wavy_l08', true],
  ['45cbd48b', 'Sleek high ponytail', 'hairponytail_fr1_012_straight_l08', true],
  ['f7d5f3de', 'Mid-length wavy ponytail', 'hairponytail_fr1_013_wavy_l08', false],
  ['a1d959d6', 'Curly low ponytail', 'player_story000_00_hairponytail_fr1_001_wavy_l08', false],
  ['afbc682d', 'Messy curly loose bun', 'hairbun_fr1_006_wavy_l06', false],
  ['1b4a8b04', 'Braided high bun', 'hairtopknot_fr1_008_wavy_l06', false],
  ['c3705dc9', 'Default ponytail', 'her default story ponytail', false],
  ['09ceab10', 'Disguise bob wig 1', 'wigsbob_fr1_000_straight_l05 (Tourist Trap)', false],
  ['44cb5cfa', 'Disguise bob wig 2', 'wigsbob_fr1_001_straight_l05 (Tourist Trap)', false],
  ['050c999f', 'Story bob', 'player_story000_00_hairbob_fr1_000_straight_l06', false],
  ['a5b42fb1', 'Straight bob', 'hairbob_fr1_002_straight_l05', false],
  ['4d8422af', 'Buzz cut', 'player_story000_00_hairbuzzcut_fr1_000_straight_l01', false],
  ['02b84ee7', 'Wavy story ponytail', 'player_story000_00_hairponytail_fr1_002_wavy_l08', false],
  ['ffcbd49f', 'Wavy story ponytail, pulled back', 'player_story000_00_hairponytail_fr1_002_wavy_l08 (p)', false],
  ['c7b76657', 'Default ponytail, loose', 'player_story000_00_hairponytail_fr1_000_wavy_l08', false],
  ['8833040c', 'Long straight ponytail', 'hairponytail_fr1_033_straight_l08', false],
  ['9ee358b2', 'Long wavy ponytail', 'hairponytail_fr1_041_wavy_l08', false],
  ['9bd7726a', 'Wavy top knot', "hairtopknot_fr1_000_wavy_l08 (Dealer's Choice)", false],
  ['df8014a3', 'Wavy top knot, tight', 'hairtopknot_fr1_000_wavy_l08', false],
  ['979f39ea', 'Straight top knot', 'hairtopknot_fr1_005_straight_l07', false],
  ['291da2db', 'Sleek low bun', 'hairbun_fr1_015_straight_l08', false],
  ['c1795585', 'Sleek bun', 'hairbun_fr1_016_straight_l08 (VCIA Takedown)', false],
  ['6e3c12fe', 'Wavy half bun', 'hairhalfbun_fr1_004_wavy_l05', false],
  ['c9a9a5c6', 'Long Dutch braids', 'hairdutchbraid_fr1_000_wavy_l09', false],
  ['07bac6e5', 'Dutch braid', 'hairdutchbraid_fr1_001_wavy_l08 (Bird in the Hand)', false],
  ['b28999cf', 'Braided Dutch braids', 'hairdutchbraid_fr1_002_braided_l08', false],
  ['c1b05a8b', 'Short Dutch braids', 'hairdutchbraid_fr1_003_wavy_l06', false],
  ['d3f83be7', 'Mid-length Dutch braids', 'hairdutchbraid_fr1_004_wavy_l07', false],
  ['334ba74a', 'Wavy Dutch braids', 'hairdutchbraid_fr1_005_wavy_l08', false],
  ['79c71a69', 'Braided cornrows', 'haircornrows_fr1_004_braided_l07 (Cooties)', false],
  ['1fb2996c', 'Long wavy lob', 'hairlob_fr1_035_wavy_l08', false],
  ['b8ac9d96', 'Straight lob', 'hairlob_fr1_020_straight_l07', false],
  ['50c92797', 'Wavy shoulder lob', 'cs_lori_heder_hairlob_fr1_000_wavy_l07', false]];
export const STYLE_IDS = new Set(STYLES.map(([i]) => parseInt(i, 16)));
// read and written by barber.mjs: Jason's story hairstyles and beards, Lucia's story brows and lashes
export const JASON_STYLES = [['8e45b3e6', 'Prison buzz cut', 'player_story000_01_hairbuzzcut_mr1_000_straight_l01', false],
  ['f9b3548c', 'Faux hawk', 'player_story000_01_hairfohawk_mr1_001_wavy_l03', false],
  ['d03f4354', 'Story mullet', 'player_story000_01_hairmullet_mr1_000_wavy_l05', false],
  ['84bd05a4', 'Wavy mullet', 'hairmullet_mr1_013_wavy_l05', false],
  ['ee6f675b', 'Short straight bob', 'hairbob_mr1_022_straight_l03', false]];
export const BEARDS = [['8580b9d6', 'Prologue stubble', 'player_story000_01_beardstubble_mr1_000_straight_l02', false],
  ['1f9f4954', 'Short stubble', 'beardstubble_mr1_003_straight_l01', false],
  ['6bfbdc1a', 'Story stubble', 'cs_jason_beardstubble_mr1_000_straight_l02', false],
  ['aa650a4e', 'Grown-out story stubble', 'cs_jason_beardstubble_mr1_000_straight_l04', false],
  ['f96ef537', 'Medium stubble', 'beardstubble_mr1_005_straight_l03', false],
  ['61eede34', 'Heavy stubble', 'beardstubble_mr1_006_straight_l04', false],
  ['a5d7a767', 'Goatee', 'beardgoatee_mr1_003_straight_l05', false],
  ['dd236196', 'Full beard', 'beardfull_mr1_008_straight_l05', false]];
export const BROWS = [['2e50b2e8', 'Her own brows', 'player_story000_00_browsangle_fr1_000_medium', false],
  ['ed030e9a', 'Angled brows', 'browsangle_fr1_000_medium', false],
  ['20eaffa6', 'Rounded long brows', 'browsround_fr1_002_long', false]];
export const LASHES = [['5305781b', 'Her own lashes', 'player_story000_00_lashesnatural_fr1_000', false],
  ['dc8c5595', 'Natural lashes', 'lashesnatural_fr1_000', false],
  ['da4d2c04', 'Cat-eye lashes', 'lashescat_fr1_000', false],
  ['6fc9c623', 'Open lashes', 'lashesopen_fr1_002', false]];
export const STORY_STYLE_IDS = new Set([...STYLE_IDS, ...JASON_STYLES.map(([i]) => parseInt(i, 16))]);
export const STORY_COLOUR = 0xb9691420;
export const BARBER_COLOUR = 0xafa8b4c2;                     // "Brown Dark 001", the barber's nearest to the story colour
export const COLOUR_NAMES = new Map([[STORY_COLOUR, 'Story dark'], [BARBER_COLOUR, 'Brown Dark 001']]);
export const COLOURS = ['story', 'keep'];
export const KIT = /^\{"\$0x65121749":\{"\$data":"0x([0-9a-f]{8})"\},"\$0x3eaddcd7":\{"\$data":"0x([0-9a-f]{8})"\}\}$/;
export const TOKEN_AT = '{"$0x65121749":{"$data":"0x'.length;   // where a kit's 8 KitName digits start in its text
const hex8 = (h) => (h >>> 0).toString(16).padStart(8, '0');
const ALL_NAMED = [...STYLES, ...JASON_STYLES, ...BEARDS, ...BROWS, ...LASHES];

// The catalogue slot of a hair item (items kind 'hair'), else null.
export function _catalogue_slot(h) {
  const e = items.ITEMS.get(h);
  return e && e.k === 'hair' ? parseInt(e.s, 16) : null;
}

// A kit that is never hair, whatever table lists it: an item-catalogue item of another kind, a catalogue hair item at
// another slot, or a garment whose internal name the hash search found (garmentdata.FOUND).
export function _never_hair(h, slot) {
  const e = items.ITEMS.get(h);
  if (e) return e.k !== 'hair' || parseInt(e.s, 16) !== slot;
  return Object.hasOwn(data('garmentdata').FOUND, hex8(h));
}

export const is_style = (h) => (STORY_STYLE_IDS.has(h) || hairdata.STYLES.has(h) || _catalogue_slot(h) === STYLE_SLOT) && !_never_hair(h, STYLE_SLOT);
export const is_colour = (h) => (h === STORY_COLOUR || hairdata.COLOURS.has(h) || _catalogue_slot(h) === COLOUR_SLOT) && !_never_hair(h, COLOUR_SLOT);

// A hair kit's readable name (display only), or null.
export function name(h) {
  const hair = Object.hasOwn(hairdata.NAMES, hex8(h)) || _catalogue_slot(h) !== null || COLOUR_NAMES.has(h);
  return ALL_NAMED.find(([i]) => parseInt(i, 16) === h)?.[1] || (hair ? gamenames.text(h) : null)
    || COLOUR_NAMES.get(h) || hairdata.NAMES[hex8(h)] || null;
}
const _named = (hs) => [...new Set([...hs].map((h) => name(h) || hex8(h)))].sort().join('; ');

// ---------------------------------------------------------------- finding the kits
export const REASONS = ['entry_missing', 'entry_twice', 'records_layout', 'record_layout', 'kit_layout', 'two_styles', 'two_colours'];
const KIT_NAME = /"\$0x65121749":\{"\$data":"0x([0-9a-f]{8})"\}/g;
const KIT_STATE = /"\$0x3eaddcd7":\{"\$data":"0x([0-9a-f]{8})"\}/g;
const NAME_AT = '"$0x65121749":{"$data":"0x'.length;

// hair_layout, with what is different as its detail (one of REASONS)
export const _layout = (reason = null) => new fl.FeatureError('hair_layout', reason);

// [KitName, StateName, start of the KitName's 8 digits in t] of one kit, or null when it isn't a hair kit.
export function _kit(t, ka, kz) {
  const s = t.slice(ka, kz);
  const k = KIT.exec(s);
  if (k) return [parseInt(k[1], 16), parseInt(k[2], 16), ka + TOKEN_AT];
  let o = null, name_ = null;
  try { o = loads(s); name_ = parseInt(o[P.K_KIT].$data, 16); if (Number.isNaN(name_) || typeof o[P.K_KIT].$data !== 'string') throw 0; } catch { o = null; name_ = null; }
  if (name_ !== null && !(is_style(name_) || is_colour(name_))) return null;   // not hair: left alone, whatever its shape
  const names = [...s.matchAll(KIT_NAME)], states = [...s.matchAll(KIT_STATE)];
  if (o === null || names.length !== 1 || states.length !== 1 || parseInt(names[0][1], 16) !== name_) throw _layout('kit_layout');
  return [name_, parseInt(states[0][1], 16), ka + names[0].index + NAME_AT];
}

// One look of hers -> [slot, style kit, colour kit, [KitName, StateName] of a hair kit not at BASE or null], null for a
// saved outfit; a look that can't be read safely throws hair_layout with its reason and the slot as e.slot.
export function _record(t, ra) {
  const bad = (reason, slot = null) => { const e = _layout(reason); e.slot = slot; return e; };
  if (t[ra] !== '{') throw bad('record_layout');
  const rm = new Map(fl.members(t, ra).map(([k, vs, ve]) => [k, [vs, ve]]));
  const kspan = rm.get('$key');
  const key = kspan ? /^"0x([0-9a-f]{8})"$/.exec(t.slice(...kspan)) : null;
  if (!key) throw bad('record_layout');
  const slot = parseInt(key[1], 16);
  if (OUTFIT_SLOTS.has(slot)) return null;                    // a saved outfit: not hers to change here
  if (!rm.has(K_KITS) || t[rm.get(K_KITS)[0]] !== '[') throw bad('record_layout', slot);
  let style = null, colour = null, other = null;
  for (const [ka, kz] of fl.elements(t, rm.get(K_KITS)[0])) {
    let k;
    try { k = _kit(t, ka, kz); } catch (e) { if (e instanceof fl.FeatureError) throw bad('kit_layout', slot); throw e; }
    if (k === null) continue;
    const [h, state, at] = k;
    const kind = is_style(h) ? 'style' : is_colour(h) ? 'colour' : null;
    if (kind === null) continue;
    if ((kind === 'style' ? style : colour) !== null) throw bad(kind === 'style' ? 'two_styles' : 'two_colours', slot);
    if (state !== BASE && other === null) other = [h, state];
    if (kind === 'style') style = [h, at]; else colour = [h, at];
  }
  return [slot, style, colour, other];
}

// Her entry in the looks section: Map(member -> [start, end]); hair_layout entry_missing / entry_twice.
export function _entry(t, who) {
  let entries;
  try {
    const [s] = fl.walk(t, fl.CODE, fl.key(LOOKS), K_OUTFITS);
    entries = fl.elements(t, s);
  } catch { throw _layout('entry_missing'); }
  const mine = [];
  for (const [a] of entries) {
    if (t[a] !== '{') continue;
    const m = new Map(fl.members(t, a).map(([k, vs, ve]) => [k, [vs, ve]]));
    if (m.has('$key') && t.slice(...m.get('$key')) === `"0x${hex8(P.OUTFIT_KEY[who])}"`) mine.push(m);
  }
  if (!mine.length) throw _layout('entry_missing');
  if (mine.length > 1) throw _layout('entry_twice');
  return mine[0];
}

// [[record slot, style kit, colour kit]] of one character's records that hold a hair kit, in the save's order; a kit is
// [KitName, start of its 8 digits] or null. notes.other / notes.skipped as storyhair.py's.
export function _hair(t, who, notes = null) {
  const m = _entry(t, who);
  if (!m.has(K_SAVED) || t[m.get(K_SAVED)[0]] !== '[') throw _layout('records_layout');
  const out = [];
  for (const [ra] of fl.elements(t, m.get(K_SAVED)[0])) {
    let rec;
    try { rec = _record(t, ra); } catch (e) {
      if (!(e instanceof fl.FeatureError)) throw e;
      if (notes) (notes.skipped ??= []).push([e.slot ?? null, e.detail ?? null]);
      continue;
    }
    if (rec === null) continue;
    const [slot, style, colour, other] = rec;
    if (other && notes) (notes.other ??= []).push([slot, ...other]);
    if (style || colour) out.push([slot, style, other ? null : colour]);
  }
  return out;
}

// The kit (style i=1, colour i=2) her base look record holds, else the first record's that has one, else null.
export function _current(recs, i) {
  const sorted = [...recs].sort((a, b) => Number(a[0] !== BASE_RECORD) - Number(b[0] !== BASE_RECORD));
  for (const r of sorted) if (r[i]) return r[i][0];
  return null;
}

// ---------------------------------------------------------------- read
export async function read(b) {
  const t = new fl.Save(b).text(LOOKS);
  const chars = [];
  for (const who of WHO) {
    const c = { key: who, name: P.NAME[who], style: null, colour: null, records: 0, styles: [], colours: [],
      problem: null, problemReason: null, problemRecord: null, otherState: [], skipped: [] };
    const notes = {};
    let recs;
    try { recs = _hair(t, who, notes); } catch (e) {
      if (!(e instanceof fl.FeatureError)) throw e;
      c.problem = e.code; c.problemReason = e.detail ?? null; chars.push(c); continue;
    }
    const other = notes.other || [], skipped = notes.skipped || [];
    const styles = recs.filter((r) => r[1]).map((r) => r[1][0]), colours = recs.filter((r) => r[2]).map((r) => r[2][0]);
    const st = _current(recs, 1), co = _current(recs, 2);
    const names = {};
    for (const h of new Set([...styles, ...colours, ...other.map((x) => x[1])])) { const n = name(h); if (n) names[hex8(h)] = n; }
    Object.assign(c, { style: st !== null ? hex8(st) : null, colour: co !== null ? hex8(co) : null,
      styleName: st !== null ? name(st) : null, colourName: co !== null ? name(co) : null,
      records: styles.length, styles: [...new Set(styles.map(hex8))].sort(), colours: [...new Set(colours.map(hex8))].sort(), names,
      problem: styles.length ? null : 'no_hair',
      otherState: other.map(([sl, h, stt]) => ({ record: hex8(sl), kit: hex8(h), state: hex8(stt) })),
      skipped: skipped.map(([sl, why]) => ({ record: sl !== null ? hex8(sl) : null, reason: why })) });
    if (!styles.length) {
      c.problemReason = skipped.length ? skipped[0][1] : colours.length ? 'style_unknown' : null;
      c.problemRecord = skipped.length && skipped[0][0] !== null ? hex8(skipped[0][0]) : null;
    }
    chars.push(c);
  }
  let repair;
  try {
    repair = (await import('./lookrepair.mjs')).read(b);
  } catch (e) {
    if (!(e instanceof fl.FeatureError) && !(e instanceof TypeError) && !(e instanceof SyntaxError) && !(e instanceof RangeError)) throw e;
    repair = { problem: 'look_layout', detail: null, lucia: [] };
  }
  return { characters: chars, repair, storyColour: hex8(STORY_COLOUR), barberColour: hex8(BARBER_COLOUR),
    styles: STYLES.map(([id, n, model, tested]) => ({ id, name: n, model, tested })) };
}

// ---------------------------------------------------------------- apply
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

// {who: [style int, colour 'story'|'keep']} from the request, or bad_request / not_offered.
export function _norm(edit) {
  if (!isObj(edit)) throw new fl.FeatureError('bad_request');
  const out = {};
  for (const [who, v] of Object.entries(edit)) {
    if (!WHO.includes(who)) throw new fl.FeatureError('not_offered', `Story hairstyles are for Lucia only, not ${who}`);
    if (!isObj(v) || typeof v.style !== 'string') throw new fl.FeatureError('bad_request');
    const colour = Object.hasOwn(v, 'colour') ? v.colour : 'keep';
    if (!COLOURS.includes(colour)) throw new fl.FeatureError('bad_request');
    const g = /^(?:0x)?([0-9a-fA-F]{8})$/.exec(v.style);
    if (!g || !STYLE_IDS.has(parseInt(g[1], 16))) throw new fl.FeatureError('not_offered', `Story hairstyle ${v.style} is not one this version offers`);
    out[who] = [parseInt(g[1], 16), colour];
  }
  return out;
}

// [[start of a KitName's digits, old kit, new kit]] for one character, only the tokens that change.
export function _plan(t, who, style, colour) {
  const notes = {};
  const recs = _hair(t, who, notes);
  if (!recs.some((r) => r[1])) {
    const sk = notes.skipped;
    throw new fl.FeatureError('no_hair', sk ? `${sk[0][1]} (record ${sk[0][0] !== null ? hex8(sk[0][0]) : '?'})` : recs.some((r) => r[2]) ? 'style_unknown' : null);
  }
  if (colour === 'story' && !recs.some((r) => r[1] && r[2]) && !notes.other) throw new fl.FeatureError('no_hair');
  const out = [];
  for (const [, st, co] of recs) {
    if (!st) continue;
    if (st[0] !== style) out.push([st[1], st[0], style]);
    if (colour === 'story' && co && co[0] !== STORY_COLOUR) out.push([co[1], co[0], STORY_COLOUR]);
  }
  return out;
}

export function _verify(t0, t, plan, who, style, colour) {
  if (t.length !== t0.length) throw new fl.FeatureError('verify_failed');
  for (const [, old, nw] of plan) if (!((is_style(old) && is_style(nw)) || (is_colour(old) && is_colour(nw)))) throw new fl.FeatureError('verify_failed');
  let at = 0;
  for (const p of [...plan.map(([p0]) => p0).sort((a, b) => a - b), t.length]) {
    if (t0.slice(at, p) !== t.slice(at, p)) throw new fl.FeatureError('verify_failed');
    at = p + 8;
  }
  let recs;
  try { loads(t); recs = _hair(t, who); } catch { throw new fl.FeatureError('verify_failed'); }
  for (const [, st, co] of recs) {
    if (st && st[0] !== style) throw new fl.FeatureError('verify_failed');
    if (st && co && colour === 'story' && co[0] !== STORY_COLOUR) throw new fl.FeatureError('verify_failed');
  }
}

// What apply would change, nothing written: {who: {records, changes: [[old hex, new hex]]}}.
export function preview(b, edit) {
  const t = new fl.Save(b).text(LOOKS);
  return Object.fromEntries(Object.entries(_norm(edit)).map(([who, [style, colour]]) => [who, {
    records: _hair(t, who).filter((r) => r[1]).length,
    changes: _plan(t, who, style, colour).map(([, o, n]) => [hex8(o), hex8(n)]) }]));
}

// {lucia: {style, colour, repair}} -> [Buffer, log]. 'repair' (lookrepair) runs first; a request may hold it alone.
export async function apply(b, edit) {
  if (!isObj(edit)) throw new fl.FeatureError('bad_request');
  const styles = {};
  let log = [];
  for (const [who, v] of Object.entries(edit)) {
    if (!WHO.includes(who)) throw new fl.FeatureError('not_offered', `Story hairstyles are for Lucia only, not ${who}`);
    if (!isObj(v) || typeof (v.repair ?? false) !== 'boolean') throw new fl.FeatureError('bad_request');
    if (v.repair) {
      const lookrepair = await import('./lookrepair.mjs');
      const [b2, rlog] = lookrepair.apply(b, who);
      b = b2; log = log.concat(rlog);
    }
    const rest = Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'repair'));
    if (Object.keys(rest).length || !v.repair) styles[who] = rest;
  }
  if (!Object.keys(styles).length) return [b, log];
  const [out, slog] = _apply_style(b, styles);
  return [out, log.concat(slog)];
}

export function _apply_style(b, edit) {
  const plans = _norm(edit);
  const s = new fl.Save(b);
  const t0 = s.text(LOOKS);
  let t = t0;
  const log = [];
  for (const [who, [style, colour]] of Object.entries(plans)) {
    const before = t;
    const plan = _plan(before, who, style, colour);
    for (const [pos, old, nw] of plan) {
      if (t.slice(pos, pos + 8) !== hex8(old)) throw new fl.FeatureError('verify_failed');
      t = t.slice(0, pos) + hex8(nw) + t.slice(pos + 8);
    }
    _verify(before, t, plan, who, style, colour);
    const to = name(style);
    const notes = {};
    const recs = _hair(t, who, notes).filter((r) => r[1]).length;
    const olds = new Set(plan.filter(([, , n]) => n === style).map(([, o]) => o));
    if (olds.size) {
      log.push({ what: FEATURE, feature: FEATURE, character: who, label: `Story hairstyle (${P.NAME[who]})`, from: _named(olds), to, records: recs,
        otherState: (notes.other || []).map((x) => hex8(x[0])),
        skipped: (notes.skipped || []).map(([sl, why]) => `${sl !== null ? hex8(sl) : '?'} ${why}`) });
    }
    const cols = new Set(plan.filter(([, , n]) => n === STORY_COLOUR).map(([, o]) => o));
    if (cols.size) log.push({ what: FEATURE, feature: FEATURE, character: who, label: `Story hair colour (${P.NAME[who]})`, from: _named(cols), to: COLOUR_NAMES.get(STORY_COLOUR), records: recs });
  }
  if (t === t0) return [b, log];
  s.set_text(LOOKS, t);
  const out = s.build();
  const s2 = new fl.Save(out), s0 = new fl.Save(b);
  if (s2.secs.length !== s0.secs.length || s0.secs.some((x, i) => i !== s0.index(LOOKS) && x !== s2.secs[i]) || s2.text(LOOKS) !== t) throw new fl.FeatureError('verify_failed');
  return [out, log];
}
