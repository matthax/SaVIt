// Port of NotHGM/save-garage engine/moddedlooks.py (GPL-3.0, with the additional terms in NOTICE). Tryhard and modded
// outfits (Save Garage 1.53.0, experimental): a curated list of ready-made looks for Lucia and Jason, the way GTA V
// players made "modded outfits" (pieces the in-game wardrobe won't put together) and "tryhard" looks (all black, masked,
// gloved, tactical), and the costume looks (1.54.0: furry, mascot and animal costumes and a few uniforms, most with
// other characters' pieces tried on).
//
// Nothing here writes a save. A look is a list of [garment, StateName] the page puts into a free outfit slot through the
// Outfit editor's own path, exactly as an imported share code: every check, refusal and allow switch of outfiteditor
// applies. A look that needs a costume piece outside its game outfit carries allowUnwritten (the editor's per-outfit
// switch), never more: the PS5-proven refusals (hides_outfit, garment_dropped) stay refused for every look.
//
// The anime mask: no wardrobe item, costume piece, 3D model or text of the game is an anime or doll face mask, so the
// screenshot's look uses the closest real piece, the Creepy Woman Mask, and says so.
//
// COMBOS, with the evidence for each: 'ps5' seen working on a PS5 in a saved outfit; 'game' the game's own outfit data
// or game-written saves hold the combination; 'untested' nothing shows it either way yet. A look is experimental when
// it uses a combination the in-game wardrobe doesn't offer ('blocked'), or a costume piece outside its game outfit.
//
// Tested on a PS5 by Save Garage's owner (6 Dec 2026): Lucia's All-black tryhard and Black bodysuit and doll mask were
// worn without their masks (Saved Outfits takes masks off: read() gives each look's trunkPieces so the page says so).
// Jason's All-black tryhard wasn't listed while its hoodie was in BASE, a state the game never gives a pullover hoodie,
// so it has the hood down. The costume looks are not tested on a PS5.
import * as O from './outfits.mjs';
import * as Sh from './outfitshare.mjs';
import { data } from './data.mjs';

const D = data('outfitdata');
export const FEATURE = 'modded_looks';
export const GENERIC = 'cbe62f7c';                              // the game's "Outfit", the name of an outfit a player saves
export const BASE = '44e21c90';
export const TUCK_LONG = '7374b376', TUCK_SHORT = 'cf0f312f';    // tucked_long_tshirt, tucked_short_tshirt (PS5, PS5_SEEN)
export const HOODUP = 'a03cdd16', LACED = '1e2f0834';           // hoodup; the footwear state the game gives these boots
export const HOODDOWN = '9ed83011';                             // how the game wears every pullover hoodie it doesn't put the hood up on

// the combinations, with what shows them. blocked: the in-game wardrobe doesn't put it together
export const COMBOS = {
  gloves_jason: { evidence: 'ps5', blocked: true, note: 'Gloves on Jason: his wardrobe has no gloves page, but a PS5 kept these gloves in a saved outfit.' },
  costume_mask: { evidence: 'ps5', blocked: true, note: 'The black surgical mask is a costume piece the wardrobe never offers. A PS5 showed it in a saved outfit.' },
  tucked: { evidence: 'ps5', blocked: true, note: 'The top is tucked in, a way of wearing it a PS5 showed in a saved outfit.' },
  costume_mix: { evidence: 'ps5', blocked: true, note: 'Costume pieces from different game outfits. A mix like this worked on Jason on a PS5, and a Lucia mix was hidden once.' },
  costume_plus: { evidence: 'ps5', blocked: true, note: 'A whole game outfit with pieces added. A player wore one like this on a PS5 (pyjamas with a belt and gloves).' },
  costume_piece: { evidence: 'untested', blocked: true, note: 'A costume piece away from its game outfit. The game may hide the whole outfit or drop the piece.' },
  mask_helmet: { evidence: 'untested', blocked: true, note: 'A mask under a helmet. Not tested on a PS5 yet: the game may hide the outfit.' },
  mask_hat: { evidence: 'untested', blocked: true, note: 'A mask with a hat. Not tested on a PS5 yet: the game may hide the outfit.' },
  hood_hat: { evidence: 'game', blocked: true, note: 'Hood up with a hat. One of the game’s own looks does this; not tested on a PS5 yet.' },
  try_on: { evidence: 'untested', blocked: true, note: 'Pieces only other characters wear in the game, tried on. The game may drop them or hide the outfit.' },
  mascot_head: { evidence: 'ps5', blocked: true, note: 'A mascot head came off for a player even when the outfit was worn from a car trunk.' },
};

// a game outfit's kits (outfitdata, by id) and extra [garment, state] pairs after them
function _whole(oid, ...extra) {
  const o = D.OUTFITS.find((x) => x.id === oid);
  return [...o.kits.map((k) => [...k]), ...extra.map((k) => [...k])];
}

// Each look: id, who, title, kits, combos (COMBOS keys), base (the game outfit it is built on, or null), allowUnwritten
// (only where a costume piece leaves its game outfit), anime (the screenshot's look), group ('costume' for the costume
// looks; the others are Tryhard and modded)
const LOOKS_ = [
// ---- Lucia
    {id: 'l-md-anime', who: 'lucia', title: 'Black bodysuit and doll mask', anime: true, base: 'l-look-72bb1dbb',
     combos: ['costume_plus'],
     kits: _whole('l-look-72bb1dbb',  // the black wetsuit (Story look 10)
                    ['f4f941c2', LACED],  // Lightweight Tactical Boots (Black)
                    ['51a1206f', BASE],  // Mayhem Racing Gloves (Black Skull Print & Orange)
                    ['7b4ab8f2', BASE])},  // Creepy Woman Mask (Nude): the anime mask stand-in
    {id: 'l-md-anime-gloves', who: 'lucia', title: 'Black unitard, black gloves', anime: true, base: null,
     combos: ['costume_piece'], allowUnwritten: true,
     kits: [['60740e83', BASE],  // Eris Basics Unitard (Black)
              ['e91b96f1', BASE],  // black gloves (Colossus and Police costume piece)
              ['572496a3', BASE],  // Combat Boots (Black)
              ['295fd6ea', BASE]]},  // Creepy Woman Mask (Putty)
    {id: 'l-md-rider-mask', who: 'lucia', title: 'Masked rider', base: 'l-b8a05664-ps5',
     combos: ['costume_plus', 'mask_helmet'],
     kits: _whole('l-b8a05664-ps5', ['44f79a15', BASE])},  // The AudaCity (PS5) + 1 Hole Ski Mask (Black)
    {id: 'l-md-cartel-blackout', who: 'lucia', title: 'Cartel blackout', base: 'l-e251a9c6-ps5',
     combos: ['costume_plus'],
     kits: _whole('l-e251a9c6-ps5', ['e2473ae8', BASE])},  // The Cartel Heist (PS5) + Full Respirator (Black)
    {id: 'l-md-bird-ski', who: 'lucia', title: 'Black ops', base: 'l-fd375f91-ps5',
     combos: ['costume_plus'],
     kits: _whole('l-fd375f91-ps5', ['44f79a15', BASE])},  // Bird in the Hand (PS5) + 1 Hole Ski Mask
    {id: 'l-md-wetsuit-ops', who: 'lucia', title: 'Night diver', base: 'l-look-72bb1dbb',
     combos: ['costume_plus'],
     kits: _whole('l-look-72bb1dbb', ['e2473ae8', BASE], ['572496a3', BASE], ['51a1206f', BASE])},
    {id: 'l-md-police-hockey', who: 'lucia', title: 'Hockey mask cop', base: 'l-police-ps5',
     combos: ['costume_plus', 'mask_hat'],
     kits: _whole('l-police-ps5', ['99aad10d', BASE])},  // Police (PS5) + Hockey Mask (Cracked Earth)
    {id: 'l-md-prologue-beanie', who: 'lucia', title: 'Hood up, beanie on', base: 'l-880274e1-ps5',
     combos: ['costume_plus', 'hood_hat'],
     kits: _whole('l-880274e1-ps5', ['6091bfd3', BASE])},  // Prologue (PS5, hood up) + Rib Knit Beanie (Black)
    {id: 'l-md-pyjama-cop', who: 'lucia', title: 'Pyjama cop', base: 'l-bunny-pyjamas-game',
     combos: ['costume_plus'], allowUnwritten: true,  // PxrpXO's PS5 outfit (outfiteditor's docstring)
     kits: _whole('l-bunny-pyjamas-game', ['ccffceef', BASE], ['e91b96f1', BASE])},
    {id: 'l-md-moto-respirator', who: 'lucia', title: 'Biker with a respirator', base: null,
     combos: ['mask_helmet'],
     kits: [['431ebb22', BASE],  // Sport Motorcycle Helmet (Matte Black)
              ['78b5145f', BASE],  // Half Respirator (Black)
              ['315c9c28', BASE],  // Andy's Biker Jacket (Black Distressed Leather)
              ['2dfa5776', BASE],  // Laced Leather Pants (Black Distressed)
              ['572496a3', BASE],  // Combat Boots (Black)
              ['51a1206f', BASE]]},  // Mayhem Racing Gloves
    {id: 'l-md-all-black', who: 'lucia', title: 'All-black tryhard', base: null,
     combos: [],
     kits: [['ec27a5ec', BASE],  // Eris Elite Unitard (Black)
              ['8f23675e', BASE],  // Classic Biker Jacket (Black)
              ['f4f941c2', LACED],  // Lightweight Tactical Boots (Black)
              ['51a1206f', BASE],  // Mayhem Racing Gloves
              ['44f79a15', BASE]]},  // 1 Hole Ski Mask (Black Rib Knit)
    {id: 'l-md-wires', who: 'lucia', title: 'Wired mask, leather', base: null,
     combos: [],
     kits: [['c781ea51', BASE],  // Bigness Mask (Black & White Wires)
              ['ec90aa99', BASE],  // Sleeveless Turtleneck Bodysuit (Black)
              ['7d8094c9', BASE],  // High Waist Training Leggings (Black)
              ['315c9c28', BASE],  // Andy's Biker Jacket
              ['572496a3', BASE],  // Combat Boots (Black)
              ['51a1206f', BASE]]},  // Mayhem Racing Gloves
// ---- Jason
    {id: 'j-md-stealth', who: 'jason', title: 'Black tactical stealth', base: null,
     combos: ['gloves_jason', 'costume_mask', 'tucked'],
     kits: [['f8511dd0', TUCK_LONG],  // Long Sleeve Crew Neck (Black), tucked (PS5)
              ['7dcfb6c3', BASE],  // Slim Classic Cargos (Black Contrast Stitch)
              ['c906e1c8', BASE],  // Lightweight Tactical Boots (Black)
              ['7b3dc03d', BASE],  // black fingerless tactical gloves (PS5)
              ['6fa0a94b', BASE]]},  // black surgical mask (PS5)
    {id: 'j-md-bodysuit', who: 'jason', title: 'Black bodysuit and ski mask', base: null,
     combos: ['costume_piece', 'gloves_jason'], allowUnwritten: true,
     kits: [['40845b23', BASE],  // sports bodysuit, black (costume piece)
              ['be0ca13f', BASE],  // black sports gloves (PS5)
              ['c906e1c8', BASE],  // Lightweight Tactical Boots (Black)
              ['e05b6c78', BASE]]},  // 1 Hole Ski Mask (Black Rib Knit)
    {id: 'j-md-moto-respirator', who: 'jason', title: 'Biker with a respirator', base: null,
     combos: ['mask_helmet', 'gloves_jason'],
     kits: [['79485834', BASE],  // Sport Motorcycle Helmet (Matte Black)
              ['0703d646', BASE],  // Full Respirator (Black)
              ['89cf7151', BASE],  // Double Pocket Zip Jacket (Black)
              ['7dcfb6c3', BASE],  // Slim Classic Cargos
              ['c906e1c8', BASE],  // Lightweight Tactical Boots
              ['be0ca13f', BASE]]},  // black sports gloves (PS5)
    {id: 'j-md-soldier-ski', who: 'jason', title: 'Masked soldier', base: 'j-b8a05664-ps5',
     combos: ['costume_plus', 'mask_helmet'],
     kits: _whole('j-b8a05664-ps5', ['e05b6c78', BASE])},  // Soldier (PS5, helmet) + 1 Hole Ski Mask
    {id: 'j-md-hood-cap-ski', who: 'jason', title: 'Hood, cap and ski mask', base: 'j-look-425babcf',
     combos: ['costume_plus', 'hood_hat', 'mask_hat'],
     kits: _whole('j-look-425babcf', ['e05b6c78', BASE])},  // the game's hood-up-and-cap look + ski mask
    {id: 'j-md-police-spikes', who: 'jason', title: 'Hockey mask cop', base: 'j-ca6379ea-ps5',
     combos: ['costume_plus', 'mask_hat'],
     kits: _whole('j-ca6379ea-ps5', ['88c33563', BASE])},  // Police (PS5) + Hockey Mask (Black & White Spikes)
    {id: 'j-md-bird-surgical', who: 'jason', title: 'Black ops', base: 'j-fd375f91-ps5',
     combos: ['costume_plus', 'costume_mask'],
     kits: _whole('j-fd375f91-ps5', ['6fa0a94b', BASE])},  // Bird in the Hand (PS5) + black surgical mask
    {id: 'j-md-savage-hockey', who: 'jason', title: 'Masked commando', base: 'j-9dc7a0b3-ps5',
     combos: ['costume_plus', 'mask_hat'],
     kits: _whole('j-9dc7a0b3-ps5', ['a4e1df9b', BASE])},  // Operation Savage Glory (PS5) + Hockey Mask
    {id: 'j-md-riot-hero', who: 'jason', title: 'Riot hero', base: null,
     combos: ['costume_mix'], allowUnwritten: true,  // the mix tested on the owner's PS5 (outfit-notes)
     kits: [['c3cfb786', 'eb7ff01d'],  // SWAT top
              ['fffc9516', '3b218482'],  // SWAT trousers
              ['f6343f87', BASE],  // SWAT arm pads
              ['e49462f2', LACED],  // Officer XXX's tall lace-up boots
              ['03b49e0f', 'f4fa40f6'],  // Police duty belt
              ['bdfb6b05', BASE],  // the cape
              ['fc317d49', BASE]]},  // black gloves
    {id: 'j-md-tucked-tee', who: 'jason', title: 'Tucked tee, gloves and mask', base: null,
     combos: ['tucked', 'gloves_jason', 'costume_mask'],
     kits: [['fbb41b17', TUCK_SHORT],  // Vice City T-Shirt (Black), tucked (PS5)
              ['7dcfb6c3', BASE],  // Slim Classic Cargos
              ['c906e1c8', BASE],  // Lightweight Tactical Boots
              ['be0ca13f', BASE],  // black sports gloves (PS5)
              ['6fa0a94b', BASE],  // black surgical mask (PS5)
              ['aa0360d4', BASE]]},  // Dodos Rising Cap (Black)
    {id: 'j-md-all-black', who: 'jason', title: 'All-black tryhard', base: null,
     combos: [],
     kits: [['dab21d5b', HOODDOWN],  // Hoxxoh Hoodie (Black), hood down (BASE hid the outfit)
              ['7dcfb6c3', BASE],  // Slim Classic Cargos
              ['c906e1c8', BASE],  // Lightweight Tactical Boots
              ['88c33563', BASE]]},  // Hockey Mask (Black & White Spikes)
]

// ---- 1.54.0: costume looks (COSTUME LOOKS above). Pieces marked (try on) are tryonpieces.py's; (costume) a game
// outfit's own piece away from its outfit
const _TRY = {combos: ['try_on'], allowUnwritten: true, base: null, group: 'costume'}
const _MASCOT = {combos: ['try_on', 'mascot_head'], allowUnwritten: true, base: null, group: 'costume'}
const COSTUME_LOOKS = [
// ---- Jason: furry, mascot and animal
    { ..._MASCOT, id: 'j-co-mascot-orange', who: 'jason', title: 'Orange mascot',
         kits: [['408405aa', BASE],  // Animal suit, orange (try on)
               ['31e1a092', BASE],  // Novelty gloves, colour 7 (try on)
               ['37d14207', LACED],  // Novelty shoes, colour 7 (costume, the Mascot's)
               ['7fe398da', BASE],  // Tail, colour 7 (try on)
               ['c69879c5', BASE]] },  // Mascot head, orange (try on)
    { ..._MASCOT, id: 'j-co-mascot-cat', who: 'jason', title: 'Pink cat mascot',
         kits: [['6515cecd', BASE],  // Animal suit, pink (try on)
               ['23a0040f', BASE],  // Novelty gloves, colour 6 (try on)
               ['8c896b7a', LACED],  // Novelty shoes, colour 6 (try on)
               ['918a3c27', BASE],  // the Mascot's tail (costume)
               ['f253ef95', BASE]] },  // Cat mascot head (try on)
    { ..._MASCOT, id: 'j-co-mascot-eagle', who: 'jason', title: 'Eagle mascot',
         kits: [['6df7e091', BASE],  // the Mascot's animal suit (costume)
               ['ecd49679', BASE],  // the Mascot's gloves (costume)
               ['37d14207', LACED],  // the Mascot's shoes (costume)
               ['764295ab', BASE]] },  // Eagle mascot head (try on)
    { ..._TRY, id: 'j-co-bunny', who: 'jason', title: 'Bunny onesie',
         kits: [['ae55c064', BASE],  // Animal onesie (try on)
               ['04912531', BASE],  // Rabbit mask (try on)
               ['5424b945', BASE],  // Tail, tan (try on)
               ['07e75ff4', LACED]] },  // Novelty shoes, colour 1 (try on)
    { ..._TRY, id: 'j-co-werewolf', who: 'jason', title: 'Werewolf',
         kits: [['b93f835c', BASE],  // Werewolf mask (try on)
               ['bc12dbd9', BASE],  // Big cartoon gloves (try on)
               ['5424b945', BASE],  // Tail, tan (try on)
               ['dab21d5b', HOODDOWN],  // Hoxxoh Hoodie (Black), hood down
               ['7dcfb6c3', BASE],  // Slim Classic Cargos
               ['c906e1c8', BASE]] },  // Lightweight Tactical Boots
    { ..._TRY, id: 'j-co-reindeer', who: 'jason', title: 'Reindeer onesie',
         kits: [['83350801', BASE],  // Animal onesie, colour 2 (try on)
               ['5275975e', BASE],  // Antlers (try on)
               ['6d5688a9', BASE],  // Cartoon gloves (try on)
               ['a839d1ac', LACED]] },  // Novelty shoes, model 3 (try on)
    { ..._TRY, id: 'j-co-merman', who: 'jason', title: 'Merman',
         kits: [['8a8f4553', BASE],  // Mermaid tail (try on, the Merman's)
               ['13275913', BASE]] },  // Shell pasties (try on, the Merman's)
// ---- Jason: other costumes
    { ..._TRY, id: 'j-co-firefighter', who: 'jason', title: 'Firefighter',
         kits: [['5622698a', BASE],  // Firefighter coat (try on)
               ['dc93521c', BASE],  // Firefighter trousers (try on)
               ['fd2bb3ed', BASE],  // Firefighter helmet (try on)
               ['c906e1c8', BASE]] },  // Lightweight Tactical Boots
    { ..._TRY, id: 'j-co-pilot', who: 'jason', title: 'Pilot',
         kits: [['f2b22559', BASE],  // Flight suit, green (try on)
               ['585bd111', BASE],  // Uniform cap (try on)
               ['c906e1c8', BASE]] },  // Lightweight Tactical Boots
    { ..._TRY, id: 'j-co-doctor', who: 'jason', title: 'Doctor',
         kits: [['65af7810', BASE],  // Lab coat (try on)
               ['f70c339b', BASE],  // Scrubs top, blue (try on)
               ['32d06f51', BASE],  // scrubs trousers (costume, Jumpsuit)
               ['abfc95ad', BASE],  // Shoe covers (try on)
               ['a5897208', BASE]] },  // Surgical Mask (Light Blue)
    { ..._TRY, id: 'j-co-demon', who: 'jason', title: 'Demon',
         kits: [['566c6919', BASE],  // Demon horns (try on)
               ['9851d678', BASE],  // Wooden demon mask (try on)
               ['dab21d5b', HOODDOWN],  // Hoxxoh Hoodie (Black), hood down
               ['7dcfb6c3', BASE],  // Slim Classic Cargos
               ['c906e1c8', BASE]] },  // Lightweight Tactical Boots
// ---- Lucia: animal looks on her own onesie, and other costumes
    { ..._TRY, id: 'l-co-bunny', who: 'lucia', title: 'Bunny onesie',
         kits: [['ad37e894', BASE],  // Peewees x Mr Enigma Onesie (her own)
               ['7f442986', BASE]] },  // Bunny masquerade mask (try on)
    { ..._TRY, id: 'l-co-party-animal', who: 'lucia', title: 'Party animal',
         kits: [['ad37e894', BASE],  // Peewees x Mr Enigma Onesie
               ['33c11108', BASE]] },  // Star shades, yellow (try on)
    { id: 'l-co-onesie-shades', who: 'lucia', title: 'Onesie and fun shades', base: null, group: 'costume', combos: [],
         kits: [['ad37e894', BASE],  // Peewees x Mr Enigma Onesie
               ['90335981', BASE]] },  // Fun Cat Eye Shades (Orange & Blue)
    { ..._TRY, id: 'l-co-bunny-girl', who: 'lucia', title: 'Masquerade bunny',
         kits: [['6e835cda', BASE],  // Lingerie teddy, red (try on)
               ['5d61ba5b', BASE],  // Fishnet Tights (Black)
               ['fa01d66f', BASE],  // Ankle Strap Stilettos (Black Leather)
               ['7f442986', BASE]] },  // Bunny masquerade mask (try on)
    { ..._TRY, id: 'l-co-devil', who: 'lucia', title: 'Little devil',
         kits: [['356158ca', BASE],  // Demon strap top (try on)
               ['7d8094c9', BASE],  // High Waist Training Leggings (Black)
               ['572496a3', BASE],  // Combat Boots (Black)
               ['759d771d', BASE],  // Demon horns (try on)
               ['b44fbbd1', BASE]] },  // Demon claws (try on)
    { ..._TRY, id: 'l-co-maid', who: 'lucia', title: 'Maid',
         kits: [['38a6b07a', BASE],  // Maid dress (try on, Emelda's)
               ['5d61ba5b', BASE],  // Fishnet Tights (Black)
               ['fa01d66f', BASE]] },  // Ankle Strap Stilettos (Black Leather)
    { ..._TRY, id: 'l-co-firefighter', who: 'lucia', title: 'Firefighter',
         kits: [['80c79f84', BASE],  // Firefighter coat (try on)
               ['2e37a72a', BASE],  // Firefighter trousers (try on)
               ['c0ef1b4e', BASE],  // Firefighter helmet (try on)
               ['572496a3', BASE]] },  // Combat Boots (Black)
    { ..._TRY, id: 'l-co-doctor', who: 'lucia', title: 'Doctor',
         kits: [['8d087f6a', BASE],  // Lab coat (try on)
               ['44e14540', BASE],  // Scrubs top, blue (try on)
               ['375af2f1', BASE],  // scrubs trousers (costume, Jumpsuit)
               ['760b7e9d', BASE],  // Shoe covers, blue (try on)
               ['4746ac23', BASE]] },  // Surgical Mask (Light Blue)
]

export const LOOKS = [...LOOKS_, ...COSTUME_LOOKS];

// a look relies on a combination the in-game wardrobe doesn't offer, or a costume piece outside its game outfit
export const experimental = (look) => Boolean(look.allowUnwritten) || look.combos.some((c) => COMBOS[c].blocked);

// the Outfit editor's target for a look
export function target(look) {
  const t = { kits: look.kits.map((k) => [...k]), label: GENERIC, flag: 0 };
  if (look.allowUnwritten) t.allowUnwritten = true;
  return t;
}

// for the page: the looks per character, each with its target, share code, combos (with their evidence and notes),
// whether it is experimental, and trunkPieces (the pieces Saved Outfits takes off, which a car trunk keeps). Nothing
// about any save.
export function read() {
  const out = { lucia: [], jason: [] };
  for (const lk of LOOKS) {
    const t = target(lk);
    out[lk.who].push({ id: lk.id, title: lk.title, base: lk.base ?? null, anime: Boolean(lk.anime), group: lk.group || 'modded',
      target: t, experimental: experimental(lk), code: Sh.encode(lk.who, t.kits, GENERIC, 0),
      trunkPieces: O.trunk_pieces(t.kits), combos: lk.combos.map((c) => ({ id: c, ...COMBOS[c] })) });
  }
  return { feature: FEATURE, looks: out, risk: 'experimental' };
}
