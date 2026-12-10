// Port of NotHGM/save-garage engine/garments.py (GPL-3.0, with the additional terms in NOTICE): notes on garments, as
// data (GET /api/garments). READ ONLY: nothing here reads or writes a save, and nothing here is evidence for what the
// editors write. The names found by hashing (garmentdata.FOUND) and the notes below are for people to read; they are
// kept out of itemcatalog, outfitdata.NAMES, equip.EXTRA_NAMES and equip.NAMED_SLOT, which decide what may be written.
//
// A garment hash is joaat('garment_s01_<type>_<body>_<model>_<colour>'), body mr1 (Jason's rig) or fr1 (Lucia's).
// Each garment's 'nameFrom': catalogue (itemcatalog 'n'), outfits (outfitdata.NAMES), search (garmentdata.FOUND, grade
// 'family' or 'single'); 'grade' from EVIDENCE: confirmed, ps5 or candidate (a candidate is never shown as a match).
// garmentnames.label gives the readable name (display only). Costume pieces are listed with the outfits that hold them.
import * as equip from './equip.mjs';
import * as garmentnames from './garmentnames.mjs';
import * as tryonpieces from './tryonpieces.mjs';
import { data } from './data.mjs';
import { u32 } from './py.mjs';

export const FEATURE = 'garments';
export const GARMENT = /^garment_s01_([a-z]+)_((?:m|f)[a-z]?[0-9])_([0-9]{3})_([0-9]{3})$/;
export const WHO_CODE = { L: 'lucia', J: 'jason' };
export const BODY_WHO = { mr1: 'jason', fr1: 'lucia' };
const IC = () => data('itemcatalog'), D = () => data('outfitdata'), G = () => data('garmentdata');
const hex8 = (h) => u32(h).toString(16).padStart(8, '0');

// StateName words, {hex: word} (equip.STATES); other StateName hashes in the bundled outfits are unknown words. Lazy:
// built from equip's table.
let _STATES = null;
export const STATES_ = () => (_STATES ??= Object.fromEntries([...equip.STATES].map(([h, w]) => [hex8(h), w])));

// a type word's category where the catalogue has no garment of that type: the first prefix that matches
export const TYPE_RULES = [['piercing', 'piercings'], ['basebottoms', 'bottoms'], ['basetops', 'tops'], ['shoes', 'shoes'],
  ['boots', 'shoes'], ['socks', 'shoes'], ['hat', 'hats'], ['helmet', 'hats'], ['masks', 'hats'],
  ['wrap', 'hats'], ['bandana', 'hats'], ['headphones', 'hats'], ['shades', 'glasses'], ['specs', 'glasses'],
  ['goggles', 'glasses'], ['gloves', 'bags'], ['backpack', 'bags'], ['bag', 'bags'], ['belt', 'bags'],
  ['necklace', 'jewellery'], ['bracelet', 'jewellery'], ['watch', 'jewellery'], ['rings', 'jewellery'],
  ['undies', 'underwear'], ['bra', 'underwear'], ['swimsuit', 'underwear'], ['lingerie', 'underwear'],
  ['pants', 'bottoms'], ['shorts', 'bottoms'], ['skirt', 'bottoms'], ['dress', 'tops'], ['fullbody', 'tops'],
  ['bodice', 'tops'], ['jacket', 'tops'], ['shirt', 'tops'], ['tshirt', 'tops'], ['tanktop', 'tops'],
  ['hoodie', 'tops'], ['sweatshirt', 'tops'], ['gilet', 'tops'], ['armor', 'tops']];
export const CATEGORIES = ['tops', 'bottoms', 'shoes', 'hats', 'glasses', 'jewellery', 'underwear', 'bags', 'other', 'piercings', 'costume'];

// What is known of particular garments beyond their name (docs/outfit-notes.md). 'label' replaces the type words on the
// page; 'models' are candidate 3D models (type_body_number), never shown as the garment's own. 'candidate' only where
// the label is a guess; a costume piece nobody has a reading for has a note only. The try-on pieces' rows
// (tryonpieces.evidence) are added in EVIDENCE_().
const EVIDENCE_OWN = {
  '8c8642bf': { label: 'Jason Blue Surgeon Gloves', grade: 'confirmed',
    note: 'Jason’s blue disposable gloves (model glovesdisposable_mr1_000, colour tag blue in the game’s outfit '
      + 'data), worn in two of his game outfits (a zipped hoodie with cargo trousers). Named by .pedro22 on '
      + 'Discord, from Fresh Evidence (1.51.0). In no save checked; not tested on a PS5.' },
  '5d61ba5b': { label: 'Fishnet stockings', grade: 'confirmed',
    note: 'Lucia’s fishnets. Name found by hashing (garment_s01_basebottomstights_fr1_002_001); its model’s 3D file is '
      + 'basebottomstights_fr1_002_stockings. The game’s own outfit list for Lucia has an outfit of exactly the '
      + 'Cooties look (romper, these stockings, sneakers 4df03376, bandana ba4d4518), and it was seen '
      + 'on a PS5.' },
  '4df03376': { grade: 'confirmed', note: 'Sneakers of the Cooties mission outfit: the name has 12 sibling colours in the '
    + 'catalogue, and the game’s outfit for that look has this model.' },
  ba4d4518: { label: 'Bandana', grade: 'confirmed',
    note: 'A bandana over the face, worn “down” in the Cooties mission outfit (the game’s outfit for that look '
      + 'has this model). Its state pairs with “raised”, as masks do; no wardrobe row, so not in the catalogue.' },
  d63d6549: { label: 'Sports gloves', note: 'Jason’s gloves (slotid_wardrobe_gloves). In two PS5 tests (2026-12-02) every saved '
    + 'outfit holding them was missing from his wardrobe, and in a third, '
    + 'with them in the worn outfit, they didn’t show.' },
  '51a1206f': { label: 'Sports gloves', note: 'Lucia’s gloves (slotid_wardrobe_gloves).' },
  bb95c020: { label: 'Yellow waist bag', grade: 'ps5',
    note: 'Costume piece. On the PS5, removing it from Jason’s outfit removed his yellow waist bag. Held by '
      + 'Jason’s Costume Party and Lucia’s Colossus. Which waist-bag model it uses isn’t known.',
    models: ['beltattachmentfannypack_mr1_000', 'beltattachmentfannypack_mr1_002', 'beltattachmentfannypack_fr1_001',
      'beltattachmentfannypack_fr1_002', 'beltattachmentfannypack_fr1_004'] },
  bdfb6b05: { label: 'Cape', grade: 'ps5',
    note: 'Costume piece shared by Jason’s Costume Party and Lucia’s Colossus. Lucia kept the cape with it and without e91b96f1 (PS5 test, 2026-12-02).' },
  fc317d49: { label: 'Black gloves', grade: 'ps5',
    note: 'Costume piece, Jason only (Costume Party). Black gloves showed with it, and no cape (PS5 test, 2026-12-02).' },
  e91b96f1: { label: 'Black gloves', grade: 'ps5',
    note: 'Costume piece, Lucia only (Colossus). Without it she had the cape but no gloves (PS5 test, 2026-12-02).' },
  '5fbc5b9f': { label: 'Thigh-high boots', grade: 'ps5',
    note: 'Costume piece, Lucia only: in both Stripper and Colossus, which share only these boots (PS5 test, 2026-12-02).' },
  '9845448e': { label: 'Motocross goggles', grade: 'ps5', note: 'Part of Jason’s Dirt Bike (PS5 test, 2026-12-02).' },
  '8c81e84d': { label: 'Motocross chest armour', grade: 'ps5', note: 'Part of Jason’s Dirt Bike (PS5 test, 2026-12-02).' },
  '7a223a03': { label: 'Motocross arm guards', grade: 'ps5', note: 'Part of Jason’s Dirt Bike (PS5 test, 2026-12-02).' },
  ec51037d: { label: 'Motocross long-sleeved top', grade: 'ps5', note: 'Part of Jason’s Dirt Bike (PS5 test, 2026-12-02).' },
  '53a416ea': { label: 'Motocross gloves, white and dark', grade: 'ps5', note: 'Part of Jason’s Dirt Bike (PS5 test, 2026-12-02).' },
  '49cb59be': { label: 'Motocross trousers', grade: 'ps5', note: 'Part of Jason’s Dirt Bike (PS5 test, 2026-12-02).' },
  '870b4320': { label: 'Motocross boots', grade: 'ps5', note: 'Part of Jason’s Dirt Bike (PS5 test, 2026-12-02).' },
  c3cfb786: { label: 'SWAT top', grade: 'ps5',
    note: 'Part of Jason’s SWAT. Its state cuts away what the vest and pads cover (PS5 test, 2026-12-02).' },
  e49462f2: { label: 'Tall lace-up boots', grade: 'ps5', note: 'Jason’s Officer XXX (PS5 test, 2026-12-02).' },
  e928138c: { label: 'Dark trousers', grade: 'ps5',
    note: 'Part of Jason’s Police; they replaced the SWAT trousers (PS5 test, 2026-12-02).' },
  fffc9516: { label: 'SWAT trousers (likely)', grade: 'candidate',
    note: 'Part of Jason’s SWAT. Its state cuts away what the pads cover; read from the PS5 test, not shown alone.' },
  '4efa7dce': { label: 'SWAT boots (likely)', grade: 'candidate',
    note: 'Part of Jason’s SWAT; read from the PS5 test, not shown alone.' },
  '5599fb5b': { label: 'SWAT vest (likely)', grade: 'candidate',
    note: 'Part of Jason’s SWAT; the one piece left for the vest in the PS5 test.' },
  '03b49e0f': { label: 'Police duty belt', grade: 'ps5',
    note: 'Part of Jason’s Police: holster, handcuffs and radio, shown without a shirt (PS5 test, 2026-12-02).' },
  '83cab552': { label: 'Motocross goggles', grade: 'ps5', note: 'Part of Lucia’s Dirt Bike (PS5 test, 2026-12-02).' },
  '1b3f8f56': { label: 'Motocross chest armour', grade: 'ps5', note: 'Part of Lucia’s Dirt Bike (PS5 test, 2026-12-02).' },
  '57083a58': { label: 'Motocross arm guards', grade: 'ps5', note: 'Part of Lucia’s Dirt Bike (PS5 test, 2026-12-02).' },
  '18b2f3a2': { label: 'Motocross top', grade: 'ps5', note: 'Part of Lucia’s Dirt Bike (PS5 test, 2026-12-02).' },
  d047460f: { label: 'Motocross gloves, white and dark', grade: 'ps5', note: 'Part of Lucia’s Dirt Bike (PS5 test, 2026-12-02).' },
  '7e7b7381': { label: 'Motocross trousers', grade: 'ps5', note: 'Part of Lucia’s Dirt Bike (PS5 test, 2026-12-02).' },
  ea8316ae: { label: 'Motocross boots', grade: 'ps5', note: 'Part of Lucia’s Dirt Bike (PS5 test, 2026-12-02).' },
  '72e81543': { label: 'Peaked cap', grade: 'ps5', note: 'Part of Lucia’s Police (PS5 test, 2026-12-02).' },
  a1f3e038: { label: 'Police shirt', grade: 'ps5', note: 'Part of Lucia’s Police (PS5 test, 2026-12-02).' },
  '24fa27f3': { label: 'Police vest', grade: 'ps5', note: 'Part of Lucia’s Police (PS5 test, 2026-12-02).' },
  bc6fec64: { label: 'Ripped black jeans', grade: 'ps5', note: 'Part of Lucia’s Police (PS5 test, 2026-12-02).' },
  '013863ac': { label: 'Lace-up boots', grade: 'ps5', note: 'Part of Lucia’s Police (PS5 test, 2026-12-02).' },
  bc3515b9: { label: 'Sunglasses', grade: 'ps5', note: 'Part of Lucia’s Police (PS5 test, 2026-12-02).' },
  ccffceef: { label: 'Police duty belt', grade: 'ps5', note: 'Part of Lucia’s Police (PS5 test, 2026-12-02).' },
  // 1.56.0: pieces players asked for by name (night vision goggles, the Headliners "SECURITY" T-shirt)
  '94cb20e2': { label: 'Bird in the Hand night vision goggles (costume)', grade: 'confirmed',
    note: 'A night vision headset with two green lenses (model gogglestactical_mr1_001; Save Garage’s 3D picture of it), '
      + 'worn in Jason’s Bird in the Hand story look. Players asked for night vision goggles (1.56.0). '
      + 'No item in the game’s item database, so it is no wardrobe item: it comes with the Bird in the '
      + 'Hand outfit, and the Outfit editor can put it in another outfit (Allow pieces the game hasn’t '
      + 'given). For looks only.' },
  a6e45ac6: { label: 'Bird in the Hand night vision goggles (costume)', grade: 'confirmed',
    note: 'A night vision headset with two green lenses (model gogglestactical_fr1_001; Save Garage’s 3D picture of it), '
      + 'worn in Lucia’s Bird in the Hand story look. Players asked for night vision goggles (1.56.0). '
      + 'No item in the game’s item database, so it is no wardrobe item: it comes with the Bird in the '
      + 'Hand outfit, and the Outfit editor can put it in another outfit (Allow pieces the game hasn’t '
      + 'given). For looks only.' },
  '0ba2a683': { label: 'Headliners security T-shirt (black)', grade: 'confirmed',
    note: 'Lucia’s black crewneck T-shirt (tshirtcrewneck_fr1_005) of her Headliners story look, worn with an '
      + 'earpiece: the "SECURITY" T-shirt players asked for (1.56.0). The print isn’t in Save Garage’s 3D '
      + 'pictures (no shop T-shirt’s print is), so the word on it isn’t checked here. No item in the game’s '
      + 'item database, so it is no wardrobe item: it comes with the Headliners outfit, and the Outfit '
      + 'editor can put it in another outfit (Allow pieces the game hasn’t given).' },
  '37291f24': { label: 'Headliners security T-shirt (black)', grade: 'confirmed',
    note: 'Jason’s black crewneck T-shirt (tshirtcrewneck_mr1_012) of his Headliners story look, worn with an '
      + 'earpiece: the "SECURITY" T-shirt players asked for (1.56.0). The print isn’t in Save Garage’s 3D '
      + 'pictures (no shop T-shirt’s print is), so the word on it isn’t checked here. No item in the game’s '
      + 'item database, so it is no wardrobe item: it comes with the Headliners outfit, and the Outfit '
      + 'editor can put it in another outfit (Allow pieces the game hasn’t given).' },
  '8175868d': { note: 'Costume piece shared by Costume Party and Colossus, worn with a state whose word '
    + 'isn’t known (9a169951).' },
  '72909e34': { note: 'Costume piece shared by Costume Party and Colossus.' },
  b01fda7c: { note: 'Costume piece shared by Costume Party and Colossus.' },
  e8b80b13: { note: 'Costume piece, Jason only (Costume Party).' },
  '5981b546': { label: 'Choker', grade: 'ps5',
    note: 'Part of Lucia’s Stripper; shown without the corset in her own outfit (PS5 test, 2026-12-02).' },
  f00d49e6: { label: 'Underbust corset', grade: 'ps5', note: 'Part of Lucia’s Stripper (PS5 test, 2026-12-02).' },
  f8511dd0: { label: 'Black crew-neck top, long sleeves', grade: 'ps5',
    note: 'Plain black. Tucked in with the state 7374b376 (tucked_long_tshirt) (PS5 test, 2026-12-03).' },
  fbb41b17: { label: 'Black T-shirt with a print', grade: 'ps5',
    note: 'Tucked in with the state cf0f312f (tucked_short_tshirt) (PS5 test, 2026-12-03).' },
  '6fa0a94b': { label: 'Black surgical mask', grade: 'ps5', who: 'jason',
    note: 'Costume piece, the model of the blue mask a5897208. The game wrote it into one of Jason’s records itself. Works '
      + 'in a saved outfit and on the equipment wheel, and stays on the wheel after a save and load. Not an item: '
      + 'the game drops an inventory row for it, so the wardrobe can’t list it (PS5 tests, 2026-12-03).',
    models: ['maskssurgical_mr1_000'] },
  '7b3dc03d': { label: 'Black tactical gloves, fingerless', grade: 'ps5', who: 'jason',
    note: 'Costume piece. Works in a saved outfit; the game drops an inventory row for it (PS5 tests, 2026-12-03).',
    models: ['glovestactical_mr1_000'] },
  be0ca13f: { label: 'Black sports gloves', grade: 'ps5', who: 'jason',
    note: 'Costume piece. Works in a saved outfit; the game drops an inventory row for it (PS5 tests, 2026-12-03).',
    models: ['glovessports_mr1_001'] },
  fe941ccf: { note: 'Costume piece of Lucia’s Stripper outfit.' },
  '11a1bdcf': { label: 'Fishnet sleeves', grade: 'ps5', note: 'Part of Lucia’s Stripper (PS5 test, 2026-12-02).' },
  '3ca00518': { label: "Crowex Octane 'Bobby Ambrose'", who: 'jason',
    note: 'Jason’s watch from the Halifax mission (garment_s01_watchcrowex_mr1_002_001), confirmed in the game by '
      + 'ricothebold.' },
  '19755ec5': { label: 'Senator mask', who: 'jason',
    note: 'Jason’s Senator mask (garment_masksnovelty_mr1_063_002_001), its hash from .pedro22. on Discord. '
      + 'GTA VI Explorer lists it as a colourway of the mask model masksnovelty_mr1_063, which only has a Jason '
      + 'version. In the item catalogue as edited: not tested on a PS5 yet.',
    models: ['masksnovelty_mr1_063'] },
  // Credit Check's mask choice (1.49.0): the game gives the pair picked in the planning room, one mask each
  ac5c6ab0: { label: 'Old Person Mask (old man)', who: 'jason',
    note: 'Jason’s mask of the "Old People" pair in Credit Check’s planning room: a latex old man’s head with grey '
      + 'hair (garment_s01_masksnovelty_mr1_053_001). The game’s name for it is "Old Person Mask". Game-written in '
      + 'the 100% save.',
    models: ['masksnovelty_mr1_053'] },
  '7da2183b': { label: 'Old Person Mask (old woman)', who: 'lucia',
    note: 'Lucia’s mask of the "Old People" pair in Credit Check’s planning room: a latex old woman’s head with '
      + 'short messy hair (garment_s01_masksnovelty_fr1_055_001). The game’s name for it is "Old Person Mask". '
      + 'Game-written in the 100% save.',
    models: ['masksnovelty_fr1_055'] },
  '96ca337c': { label: 'Caricature Mask (smiling face)', who: 'jason',
    note: 'Jason’s mask of the "Caricature" pair in Credit Check’s planning room: a pale smiling face '
      + '(garment_s01_masksnovelty_mr1_027_001). The game’s name for it is "Caricature Mask". Game-written in the '
      + 'owner’s saves from Credit Check on.',
    models: ['masksnovelty_mr1_027'] },
  '295fd6ea': { label: 'Caricature Mask (smiling face)', who: 'lucia',
    note: 'Lucia’s mask of the "Caricature" pair in Credit Check’s planning room: a pale smiling face '
      + '(garment_s01_masksnovelty_fr1_027_001). The game’s name for it is "Caricature Mask". Game-written in the '
      + 'owner’s saves from Credit Check on.',
    models: ['masksnovelty_fr1_027'] },
  // 1.53.1: another character's piece the Outfit editor offers to try on (items.TRY_ON, experimental)
  c98f25b5: { label: 'Bondage suit (costume)', who: 'jason',
    note: 'The game’s “Costume Bondage”: a black one-piece suit covering the head (eye and mouth openings), '
      + 'hands and feet (model costumebondage_mr1_000_compression_ws00_full). Item id and colour from GTA VI '
      + 'Explorer, which lists it for other characters only, none in Jason’s wardrobe; the game '
      + 'drops ids from other characters’ wardrobes, so it may not stay on. Not tested on a PS5.',
    models: ['costumebondage_mr1_000'] },
};
// EVIDENCE: the table above plus the other try-on pieces (1.54.0, tryonpieces.evidence, experimental). Lazy: it reads
// tryonpieces.
let _EVIDENCE = null;
export const EVIDENCE_ = () => (_EVIDENCE ??= { ...EVIDENCE_OWN, ...tryonpieces.evidence() });

export function _types() {
  return { ...IC().TYPES, ...D().TYPES, ...G().TYPES };
}

export function _type_cat() {
  const out = {};
  for (const e of IC().ITEMS) {
    const m = GARMENT.exec(e.n ?? '');
    if (m && !Object.hasOwn(out, m[1])) out[m[1]] = e.cat;
  }
  return out;
}

export function _cat_for(t, cats) {
  if (Object.hasOwn(cats, t)) return cats[t];
  return TYPE_RULES.find(([p]) => t.startsWith(p))?.[1] ?? 'other';
}

const empty = (v) => v === null || v === undefined || v === false || (Array.isArray(v) && v.length === 0);

// Every garment the app knows (the catalogue's wardrobe garments and piercings, the bundled outfits' garments and the
// garments only a name search found), the bundled outfits, the StateName words and the categories, for the page:
// {feature, garments: [{id, label, readable, name, nameFrom, grade, type, body, model, colour, cat, kind, who, slot, tags,
// inCatalogue, outfits, states, note, hidesOutfit}] (empty fields left out but who and inCatalogue), outfits: [{id, who,
// name, slot, kits}], states: {hex: word}, categories, slots: {hex: slotid name}, sources}.
export function build() {
  const types = _types(), cats = _type_cat();
  const EVIDENCE = EVIDENCE_();
  const cat = Object.fromEntries(IC().ITEMS.filter((e) => e.k === 'clothing' || e.k === 'piercing').map((e) => [e.id, e]));
  const inOutfits = {}, states = {};
  const bundled = D().OUTFITS.filter((o) => !o.story);              // the story outfits (1.53.0) are Saved outfits' own list
  for (const o of bundled) {
    for (const [g, s] of o.kits) {
      (inOutfits[g] ??= []).push(o.id);
      const st = (states[g] ??= []);
      if (!st.includes(s)) st.push(s);
    }
  }
  const extra = Object.fromEntries([...equip.EXTRA_NAMES].map(([h, n]) => [hex8(h), n]));
  const hides = {};
  for (const x of Object.values(equip.HIDES)) {
    for (const g of x.keys()) hides[hex8(g)] = ['lucia', 'jason'].filter((w) => equip.HIDES[w]?.has(g));
  }
  const NAMES = D().NAMES, FOUND = G().FOUND;
  const ids = [...new Set([...Object.keys(cat), ...Object.keys(inOutfits), ...Object.keys(FOUND), ...Object.keys(EVIDENCE), ...Object.keys(hides)])].sort();
  const whoOf = Object.fromEntries(bundled.map((o) => [o.id, o.who]));
  const out = [];
  for (const h of ids) {
    const e = cat[h];
    let name = null, src = null, grade = null;
    if (e && e.n) [name, src] = [e.n, 'catalogue'];
    else if (Object.hasOwn(NAMES, h)) [name, src] = [NAMES[h], 'outfits'];
    else if (Object.hasOwn(extra, h)) [name, src, grade] = [extra[h], 'search', 'family'];
    else if (Object.hasOwn(FOUND, h)) [name, src, grade] = [FOUND[h][0], 'search', FOUND[h][1]];
    const m = GARMENT.exec(name || '');
    const [t, body, model, colour] = m ? m.slice(1) : [null, null, null, null];
    const ev = EVIDENCE[h] || {};
    grade = ev.grade || grade;
    let who;
    if (e) who = ['L', 'J'].filter((c) => e.c.includes(c)).map((c) => WHO_CODE[c]);
    else if (Object.hasOwn(inOutfits, h)) who = [...new Set(inOutfits[h].map((o) => whoOf[o]))].sort((a, z) => ['lucia', 'jason'].indexOf(a) - ['lucia', 'jason'].indexOf(z));
    else who = ev.who ? [ev.who] : Object.hasOwn(BODY_WHO, body) ? [BODY_WHO[body]] : (hides[h] || []);
    let category;
    if (e) category = e.cat;
    else if (t) category = _cat_for(t, cats);
    else category = 'costume';
    let label = ev.label || (t ? ((Object.hasOwn(types, t) && types[t]) || t) : null);
    if (!label) label = e ? (e.k === 'piercing' ? 'Unnamed piercing' : 'Unnamed garment') : 'Costume piece';
    const g = { id: h, label, readable: garmentnames.label(h), name, nameFrom: src, grade, type: t, body, model,
      colour, cat: category, kind: e ? e.k : (name ? 'clothing' : 'costume'), who,
      slot: e ? e.s : null,
      tags: e ? [...(e.tg ?? [])] : [], inCatalogue: Boolean(e), outfits: inOutfits[h] || [],
      states: states[h] || [], note: ev.note ?? null,
      hidesOutfit: hides[h] || [] };                                  // equip.HIDES: never written by the editors
    out.push(Object.fromEntries(Object.entries(g).filter(([k, v]) => !empty(v) || k === 'who' || k === 'inCatalogue')));
  }
  const outfits = bundled.map((o) => ({ id: o.id, who: o.who, name: o.name, slot: o.slot, kits: o.kits }));
  const slots = [...new Set(out.filter((g) => g.slot).map((g) => g.slot))].sort();
  return { feature: FEATURE, garments: out, outfits, states: STATES_(), categories: [...CATEGORIES],
    slots: Object.fromEntries(slots.map((s) => [s, equip.SLOT_NAME.get(parseInt(s, 16)) ?? null])),
    sources: { names: 'NotHGM/gta6-hash-database (MIT): the game’s 3D model file names the search tries' } };
}

// One garment as build() lists it, or null (h: int or hex).
export function info(h) {
  const hx = hex8(typeof h === 'number' && Number.isInteger(h) ? h : equip.parse_hash(h));
  return build().garments.find((g) => g.id === hx) ?? null;
}
