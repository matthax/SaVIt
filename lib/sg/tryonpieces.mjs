// Port of NotHGM/save-garage engine/tryonpieces.py (GPL-3.0, with the additional terms in NOTICE): other characters'
// costume pieces the Outfit editor offers Lucia and Jason to try on (1.54.0, experimental, not tested on a PS5). Data
// only (written by hand in the Python): nothing here reads or writes a save. The pieces are display data for the
// Outfit editor's picker (items.TRY_ON); none is a catalogue item, so nothing adds one to a wardrobe. The module's
// docstring has the evidence (GTA VI Explorer ids, joaat-checked internal names, the PS5 tests of the bags and masks).
//
// data/sg/tryonpieces.json holds the Python's literal tables, and PIECES as PIECES_ARGS: each call of _p / _bag /
// _mask / _drop as [function, positional args, keyword args] (a mechanical rewrite of the calls, then pydata.mjs);
// PIECES is made from them here with the same functions.
//
// PIECES: one per item: id, who, cat (full, tops, bottoms, shoes, hats, glasses, under, other), name, model, drawable,
// internal (joaat-checked internal name or null), colour, rgb, fam ('<L|J>:<model>' unless given), worn, trunk (whether
// Saved Outfits takes it off, as any mask), state (BASE, or LACED for the novelty shoes), what, words, sub ('bags',
// 'masks' or null), dropped (a garmentdrops.DROPPED id the Outfit editor lets through as a try-on piece).
import { data } from './data.mjs';

const D = data('tryonpieces');
export const BASE = D.BASE, LACED = D.LACED;
export const _FURRY = D._FURRY, _ANIMAL = D._ANIMAL, _MASK = D._MASK, _MERMAN = D._MERMAN, _TANK = D._TANK;
// kind -> [name, model, drawable, what, words, trunk tip]
export const BAG_KINDS = D.BAG_KINDS;
export const MASK_TIP = D.MASK_TIP;
export const _SKI = D._SKI, _DIVE = D._DIVE, _TAC = D._TAC, _RESP = D._RESP, _HOCKEY = D._HOCKEY, _GAS = D._GAS, _ARMOUR = D._ARMOUR;
// kind -> [name, model, drawable, what, words, family key or null]
export const MASK_KINDS = D.MASK_KINDS;

export function _p(id, who, cat, name, model, drawable, what, words, { internal = null, colour = null, rgb = null, fam = null,
  worn = [], trunk = false, state = BASE, sub = null, dropped = false } = {}) {
  if (sub === null && cat === 'hats' && model.startsWith('masks')) sub = 'masks';   // 1.55.0: Hats & masks > Masks
  return { id, who, cat, name, model, drawable, internal, colour, rgb, fam: fam || `${who === 'jason' ? 'J' : 'L'}:${model}`,
    worn: [...worn], trunk, state, what, words: [...words], sub, dropped };
}

// A bag piece: kind is one of BAG_KINDS' keys; the name, model, drawable, words and note line come from it.
export function _bag(id, who, kind, colour, { rgb = null, worn = [], internal = null } = {}) {
  const [name, model, drawable, what, words, trunk] = BAG_KINDS[kind];
  return _p(id, who, 'other', colour ? `${name} (${colour})` : name, model, drawable, what,
    [...words, ...(colour && !words.includes(colour) ? [colour] : [])], { internal, colour, rgb, worn, trunk, sub: 'bags' });
}

// A mask piece: kind is one of MASK_KINDS' keys; the name (with the colour, or label), model, drawable, words, note line
// and family come from it. Always at Hats & masks > Masks, always with the car trunk tip.
export function _mask(id, who, kind, { colour = null, rgb = null, label = null, worn = [], internal = null, dropped = false } = {}) {
  const [name, model, drawable, what, words, fam] = MASK_KINDS[kind];
  const shown = label || colour;
  return _p(id, who, 'hats', shown ? `${name} (${shown})` : name, model, drawable, what,
    [...words, ...(colour && !words.includes(colour) ? [colour] : [])], { internal, colour, rgb, fam, worn, trunk: true, sub: 'masks', dropped });
}

// A mask the PS5 dropped (MASKS): its id is joaat('garment_s01_<model>_<colour>'), a colour no shop sells.
export function _drop(id, who, kind, n) {
  const model = MASK_KINDS[kind][1];
  return _mask(id, who, kind, { label: `shop colour ${n}`, internal: `garment_s01_${model}_${String(n).padStart(3, '0')}`, dropped: true });
}

// a call as the Python writes it: positional args (by the function's parameter names) and keyword args
const PARAMS = {
  _p: ['id', 'who', 'cat', 'name', 'model', 'drawable', 'what', 'words', 'internal', 'colour', 'rgb', 'fam', 'worn', 'trunk', 'state', 'sub', 'dropped'],
  _bag: ['id', 'who', 'kind', 'colour', 'rgb', 'worn', 'internal'],
  _mask: ['id', 'who', 'kind', 'colour', 'rgb', 'label', 'worn', 'internal', 'dropped'],
  _drop: ['id', 'who', 'kind', 'n'],
};
const REQUIRED = { _p: 8, _bag: 4, _mask: 3, _drop: 4 };
const FN = { _p, _bag, _mask, _drop };
function call([fn, pos, kw]) {
  const names = PARAMS[fn], args = { ...kw };
  pos.forEach((v, i) => { if (names[i] in args) throw new TypeError(`${fn}: ${names[i]} given twice`); args[names[i]] = v; });
  for (const k of Object.keys(args)) if (!names.includes(k)) throw new TypeError(`${fn}: unexpected ${k}`);
  const req = names.slice(0, REQUIRED[fn]);
  if (req.some((k) => !(k in args))) throw new TypeError(`${fn}: missing argument`);
  const opt = Object.fromEntries(Object.entries(args).filter(([k]) => !req.includes(k)));
  return FN[fn](...req.map((k) => args[k]), opt);
}

export const PIECES = D.PIECES_ARGS.map(call);
export const BY_ID = Object.fromEntries(PIECES.map((p) => [p.id, p]));
export const TRUNK = new Set(PIECES.filter((p) => p.trunk).map((p) => parseInt(p.id, 16)));
export const DROPPED_OK = new Set(PIECES.filter((p) => p.dropped).map((p) => parseInt(p.id, 16)));   // MASKS: the PS5's dropped masks
export const _WHO = { jason: 'Jason', lucia: 'Lucia' };

// {id: {who, cat, words}}, and 'sub' for a piece with one: the Outfit editor's try-on entries (items.TRY_ON's shape).
export function try_on() {
  return Object.fromEntries(PIECES.map((p) => [p.id, { who: p.who, cat: p.cat, words: p.words, ...(p.sub ? { sub: p.sub } : {}) }]));
}

// {id: [name, null, null, null, 'costume']}: the readable names table's rows.
export function labels() {
  return Object.fromEntries(PIECES.map((p) => [p.id, [p.name, null, null, null, 'costume']]));
}

// [{family key: [who, model, type, null, null, [], [ids]]}, {id: [key, colour, 'derived' or null, rgb, 'preset' or null,
// colour]}]: the garment family rows (a key the generated table has already gets the ids appended).
export function family_rows() {
  const fams = {}, variants = {};
  for (const p of PIECES) {
    const f = (fams[p.fam] ??= [p.who, p.model, p.model.split('_')[0], null, null, [], []]);
    f[6].push(p.id);
    variants[p.id] = [p.fam, p.colour, p.colour ? 'derived' : null, p.rgb, p.rgb ? 'preset' : null, p.colour];
  }
  return [fams, variants];
}

// The piece's note: what it is, its model and name, who wears it, where its id comes from, and the risk.
export function note(p) {
  const who = _WHO[p.who];
  const out = [p.what + '.', `Model ${p.drawable} (${who}’s body).`];
  if (p.internal) out.push(`Internal name ${p.internal}.`);
  if (p.worn.length) {
    const w = p.worn.length > 1 ? [p.worn.slice(0, -1).join(', '), p.worn[p.worn.length - 1]] : p.worn;
    out.push(`Worn in the game by ${w.join(' and ')}.`);
  }
  if (p.dropped) {
    out.push(`Item id found by its internal name, a colour no shop sells; a PS5 dropped it from ${who}’s wardrobe after `
      + 'loading a save that gave it, so it may not stay on. Not tested in an outfit on a PS5.');
  } else {
    out.push(`Item id from GTA VI Explorer, which lists it for other characters only, none in ${who}’s wardrobe; the game `
      + 'drops ids from other characters’ wardrobes, so it may not stay on. Not tested on a PS5.');
  }
  if (p.cat === 'hats' && !p.trunk && p.words.includes('mascot head')) out.push('A mascot costume’s head came off even from a car trunk.');
  if (p.sub === 'bags') out.push('For looks only: it holds nothing, as no garment is an inventory item.');
  else if (p.trunk) out.push(MASK_TIP);
  return out.join(' ');
}

// {id: {label, who, note, models}}: the garment notes' rows (garments.EVIDENCE's shape).
export function evidence() {
  return Object.fromEntries(PIECES.map((p) => [p.id, { label: p.name, who: p.who, note: note(p), models: [p.model] }]));
}
