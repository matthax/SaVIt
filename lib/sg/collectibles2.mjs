// Port of NotHGM/save-garage engine/collectibles2.py (GPL-3.0, with the additional terms in NOTICE): collectibles of the
// 100% checklist, from the two keyed tables of section e4fcc5fa (UniqueCollectibles: keys / timestampsSec / stateFlags,
// 722 entries; InfiniteCollectibles: the same + foundCounts + turnedInCounts, 887 entries; unfound = all zero, found =
// stateFlags 5, a Kenton treasure returned = 7). read() counts every category; apply() marks entries found the way the
// game writes them:
//   proven: magazines (1, 5), cards (save time, 5, 1) with card_items 'skip' or 'give' (one pocket row per card),
//     luxury watches (save time, 5) with watch_items 'skip' (no garment added; a gang hideout's watch only once the
//     hideout's slot is taken, HIDEOUT WATCHES);
//   experimental (opt in by name): book swaps, magazine styles, flamingos, the 146-key scan family (held back until the
//     story is done and Wyman's five cars are collected), the unidentified keys, Kenton's treasures, extras (Ahol street
//     art, gold doubloons, meteorites, the Ahol map category);
//   repairs: card_items, and the experimental wyman_shells / hideout_watches (a bulk-stamped entry back to zero) and
//     cards_back (one player per card set back on the map, CARDS BACK).
// The stats rows follow (numcollected.*, totalprogressmade.* and the overall figure). See collectibles2.py for the
// evidence: THE TABLES, WHICH KEY IS WHICH, WHAT apply() WRITES, PICKUPS, CARD ITEMS, CARDS BACK, HIDEOUT WATCHES.
import * as carddata from './carddata.mjs';
import * as checklist from './checklist.mjs';
import * as discovery from './discovery.mjs';
import * as fl from './featurelib.mjs';
import * as gangs from './gangs.mjs';
import * as guns from './guns.mjs';
import * as items from './items.mjs';
import { pyround, u32 } from './py.mjs';

export const FEATURE = 'collectibles';
export const SEC = 0xe4fcc5fa;
export const SPAWN = 0xec2a7ce9, SCRIPT_BLOCK = '$0x24d043f2';            // ScriptInitialSpawn, ScriptSaveBlock
export const SPAWN_PATH = [SCRIPT_BLOCK, '$0xec2a7ce9', '$0x45a134ec', '$0xdee94c27', '$0xebeb1c7f'];   // real save time (Unix s)
export const K_U = fl.key('UniqueCollectibles'), K_I = fl.key('InfiniteCollectibles');
export const K_KEYS = fl.key('keys'), K_TIME = fl.key('timestampsSec'), K_FLAGS = fl.key('stateFlags'),
  K_COUNT = fl.key('foundCounts'), K_TURNED = fl.key('turnedInCounts');
export const COLS = { U: [K_KEYS, K_TIME, K_FLAGS], I: [K_KEYS, K_TIME, K_FLAGS, K_COUNT, K_TURNED] };
export const N_ENTRIES = { U: 722, I: 887 };
export const DONE = 5;
export const RETURNED = 7;                    // a Kenton treasure returned to him (owner's playthrough)
export const TP = 'totalprogressmade';
export const NC = 'numcollected';
const M32 = 0xffffffff;
const FOUND = [DONE, RETURNED];

// ---------------------------------------------------------------------------------------------- joaat state helpers
export function _step(h, c) {
  h = (h + c) >>> 0;
  h = (h + ((h << 10) >>> 0)) >>> 0;
  return (h ^ (h >>> 6)) >>> 0;
}
export function _fin(h) {
  h = (h + ((h << 3) >>> 0)) >>> 0;
  h = (h ^ (h >>> 11)) >>> 0;
  return (h + ((h << 15) >>> 0)) >>> 0;
}
// joaat of P + suffix given the internal joaat state of P (no finalisation)
export function _from_state(state, suffix) {
  let h = state;
  for (const c of Buffer.from(suffix, 'utf8')) h = _step(h, c);
  return _fin(h);
}
const pad = (n, w) => String(n).padStart(w, '0');
export const _family = (state, fmt, numbers) => numbers.map((n) => _from_state(state, fmt === '%03d' ? pad(n, 3) : String(n)));
const rng = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);

// ---------------------------------------------------------------------------------------------- key sets
export const HOOPS = rng(0, 100).map((n) => fl.joaat('basketballhoop' + n));
export const AHOL = rng(1, 113).map((n) => fl.joaat('streetartaholtrashloc' + pad(n, 3)));
export const FLAMINGO_SUFFIXES = (
  '001a 001b 001c 001d 002a 003a 004a 004b 004c 005a 006a 006b 007a 008a 009a 010a 011a 012a 013a 014a 015a 016a '
  + '017a 018a 019a 020a 020b 021a 021b 022a 022b 022c 022d 023a 024a 025a 026a 026b 027a 027b 028a 028b 029a 030a '
  + '031a 032a 033a 034a 035a 036a 037a 038a 039a 039b 040a 041a 041b 042a 043a 044a 045a 046a 047a 048a 049a 050a '
  + '050b 051a 052a 052b 053a 054a 055a 056a 057a 058a 059a 060a 061a 062a 063a 064a 065a 066a 067a 068a 069a 070a '
  + '071a 072a 073a 074a 075a 076a 077a 078a 079a 080a 081a 082a 083a 084a 085a 086a 087a 088a 089a 090a 091a 092a '
  + '093a 094a 095a 096a 097a 098a 099a 100a 101a 102a 103a 104a 105a 106a 107a').split(' ');
// name -> key maps keep their order as Maps (an object would move integer-like names first)
export const FLAMINGOS = new Map(FLAMINGO_SUFFIXES.map((s) => [s, fl.joaat('pinkflamingoslocation' + s)]));
// The game's document table lists exactly 11 '<Title> - Issue N' magazines; all 11 keys are collectiblemagazine<topic>
export const MAGAZINE_TOPICS = ['cars', 'conspiracy', 'fishing', 'fitness', 'guns', 'prepper', 'superrich', 'wealth',
  'maleporno', 'femaleporno', 'spanishgossip'];
export const MAGAZINES = new Map(MAGAZINE_TOPICS.map((t) => [t, fl.joaat('collectiblemagazine' + t)]));
export const MAGAZINE_UNNAMED = new Map([['bddb04f2', 0xbddb04f2]]);   // the A1 find that moved the line 1 -> 2: a book or comic
export const MAGAZINE_PROBABLE = [];                                     // all three earlier 'probable' keys are named magazines now
export const BOOKSWAPS = new Map(rng(1, 8).map((n) => [pad(n, 3), fl.joaat('collectiblelibrarybook' + pad(n, 3))]));
export const WATCH_BRANDS = [['blancgiroux', 12], ['crowex', 13], ['novak', 9]];
// plain object (no name is integer-like): gangs.mjs and hideoutwatches.mjs read it by name
export const WATCHES = Object.fromEntries(WATCH_BRANDS.flatMap(([b, k]) => rng(1, k + 1).map((n) => [b + pad(n, 3), fl.joaat('watch' + b + pad(n, 3))])));
export const MAGSTYLE_GROUPS = [['tattoo', 17, 'Magazine Tattoos'], ['makeup', 8, "Lucia's Magazine Styles"],
  ['hairstylefemale', 7, "Lucia's Magazine Styles"], ['hairstylemale', 7, "Jason's Magazine Styles"]];
export const MAGSTYLES = new Map(MAGSTYLE_GROUPS.flatMap(([g, k]) => rng(1, k + 1).map((n) => [g + pad(n, 3), fl.joaat('uniquelook' + g + pad(n, 3))])));
export const WYMAN = new Map(['kitcar', 'mamba', 'riata', 'transgressor', 'deviant'].map((c) => [c, fl.joaat(`wyman${c}vehicle`)]));
// shells of Wyman's cars among the unnamed unique keys, as far as game-written saves show them: read only, never written
export const WYMAN_SHELLS = { transgressor: [0x459290fb, 0x53c7ad65, 0xb02ce62e], mamba: [0xd2637ee8, 0x50c8c888] };
// 1.55.0 (GitHub #166, WYMAN'S SHELLS): all 15 shell keys. Never in 'unidentified' or 'everything'; reset only by the
// experimental sweep undo (wyman_shells)
export const WYMAN_SHELLS_ALL = [0x19bdda73, 0x572e80f9, 0x0860b7b9, 0x6c6cab75, 0xe821aa64, 0x459290fb, 0xf6181328, 0xd2637ee8,
  0xa0159a4d, 0x50c8c888, 0x33c441b0, 0xcefaf090, 0x53c7ad65, 0xb02ce62e, 0xabd9fea9];
// a timestamp shared by this many entries of the two tables is a bulk edit's (SWEPT)
export const SWEEP_MIN = 20;
// 1.55.0 (issues #116 and #138, HIDEOUT WATCHES): the gang hideouts whose loot includes one of the 34 luxury watches ->
// that watch's key (115 game-written saves: the key is found exactly when the hideout's watch slot is taken)
export const HIDEOUT_WATCHES = [['compoundkoltbowlingalley', 'crowex013'], ['compoundlapolillanegrafishwarehouse', 'crowex009'],
  ['compoundcriminalweaponsexport', 'crowex011'], ['compoundguardiabrothersdistributioncenter', 'blancgiroux011'],
  ['compoundguardiabrothersstagingpoint', 'crowex005'], ['compoundpttyabandonedcommunitycenter', 'novak006'],
  ['compoundpttyhouselockup', 'blancgiroux010'], ['compoundlapolillanegrasafehouse', 'blancgiroux012']];
export const SCAN146 = _family(0x73eb3813, '%03d', rng(1, 147));   // underwater discoveries + other scan targets (not split)
export const UNDERWATER_KNOWN = [0xe1551980];                       // #046, found at A0 two minutes before the Ocio doubloons
export const DOUBLOONS_OCIO = _family(0xf69a5e42, '%d', rng(0, 4));
export const GOLD_DOUBLOONS = rng(1, 100).map((n) => fl.joaat('golddoubloonlocation' + pad(n, 3)));
export const INF303 = _family(0xd693c97f, '%03d', rng(1, 304));
export const METEORITES = INF303;                                   // the 303 family are the meteorites (PICKUPS)
export const AHOL_MAP = 0x570bff9c;                                 // the Discovery category streetartahol (discovery.mjs)
// The treasures of Kenton's five other wrecks: the only entries ever in state 7
export const KENTON_TREASURES = [0x82c98b2b, 0x6582624d, 0xee45df9f, 0xd6057100, 0xdf7ca845, 0x97b48f8b, 0x691fe532, 0xc138c2c1,
  0x68e510ef, 0xad2576d1, 0xab4a4eeb, 0xa2f04a0d, 0x28b6d5cb, 0x52b83662, 0xcb19ec97, 0x74265e93,
  0x5e98f6be, 0x2b67b3f1, 0x52ca3266, 0x653a219b, 0x521b7e54, 0x0f8ac5dd, 0x6c8870a3, 0x2b02365a,
  0x4254a188, 0xa539f30a, 0x2708959b, 0x2e399177, 0x6dab17f2, 0xeed658e3];
export const KENTON_SETS = ['numcollected', 'collectiblesetscompleted'];   // dc34099e, story000: KENTON SETS COMPLETED
export const CARD_SETS_DONE = ['numcollected', 'sportcardsetscompleted'];  // 3207163f, cracked 1.56.0: card sets completed
export const CARD_SETS_TURNED_IN = CARD_SETS_DONE;                         // its 1.55.0 name (read as 'setsTurnedIn')
export const ALL_SETS = ['numcollected', 'allsets'];                       // Kenton's sets + the card sets
// the 480 InfiniteCollectibles keys with no numeric suffix, in collectibles2.py's order (carddata.CARDS has the same)
export const CARDS = carddata.CARDS.map((c) => c[0]);
// 1.55.0 (GitHub #121, CARD ITEMS): each card's item, team (its set), player and label
export const CARD_ITEM = new Map(carddata.CARDS.map(([k, i]) => [k, i]));
export const CARD_TEAM = new Map(carddata.CARDS.map(([k, , t]) => [k, t]));
export const CARD_PLAYER = new Map(carddata.CARDS.map(([k, , , p]) => [k, p]));
export const CARD_LABEL = new Map(carddata.CARDS.map(([k, , , , lb]) => [k, lb]));
export const CARD_TEAMS = [...new Set(carddata.CARDS.map(([, , t]) => t))];
export const CARD_CHARACTERS = ['lucia', 'jason'];

// category -> [checklist line key or null, state, refusal code or null]
export const CATEGORIES = [
  ['magazines', 'magazines', 'proven', null],
  ['bookswaps', 'magazines', 'experimental', 'unproven_format'],
  ['cards', 'cardsets', 'proven', null],
  ['watches', 'styles', 'proven', null],
  ['magazinestyles', 'styles', 'experimental', 'unproven_format'],
  ['flamingos', null, 'experimental', 'unproven_format'],
  ['scantargets', 'waink', 'experimental', 'unproven_format'],     // the 146-key family: underwater + WAiNK, not split
  ['unidentified', null, 'experimental', 'unproven_format'],       // the 97 unnamed unique keys (the 5 posters among them)
  ['kenton', 'kenton', 'experimental', 'unproven_format'],
  ['extras', null, 'experimental', 'unproven_format'],             // Ahol street art, gold doubloons, meteorites
  ['underwater', 'underwater', 'alias', null],
  ['waink', 'waink', 'alias', null],
  ['playlists', null, 'alias', null],
];
export const BY_CAT = Object.fromEntries(CATEGORIES.map((c) => [c[0], c]));
export const WRITABLE = ['magazines', 'cards', 'watches'];             // what 'all' means
export const EXPERIMENTAL = ['bookswaps', 'magazinestyles', 'flamingos', 'scantargets', 'unidentified', 'kenton', 'extras'];
// a name that stands for others ('everything' = every writable and experimental category)
export const ALIASES = { styles: ['watches', 'magazinestyles'], underwater: ['scantargets'], waink: ['scantargets'],
  playlists: ['unidentified'], flamingoplaylists: ['flamingos', 'unidentified'],
  everything: [...WRITABLE, ...EXPERIMENTAL] };
export const REASONS = {
  bookswaps: 'The 7 keys are cracked (collectiblelibrarybook001-007), but no book swap was ever read in these saves: '
    + 'the (1, 5) shape is taken from the magazines. Experimental opt-in only.',
  magazinestyles: 'The 39 keys are cracked (uniquelook<tattoo|makeup|hairstylefemale|hairstylemale>001-0NN), but no '
    + 'magazine style was ever scanned in these saves: the (time, 5) shape is taken from the watches, and '
    + 'whether the store unlock the game promises is kept anywhere else is unknown. Experimental opt-in only.',
  flamingos: 'The 125 keys are cracked, but no flamingo was ever destroyed in these saves: the timestamp convention '
    + '(1 or real time) and the percentage row (66d7b9dd or 69ed6abb) are unknown. Experimental opt-in only.',
  scantargets: 'The 146 keys of the numbered family (prefix state 73eb3813) hold the 33 underwater discoveries and the '
    + 'WAiNK locations; nothing in a save says which numbers are which, so every one of them is marked found '
    + '(the 100% saves have all 146) and both lines are set to 100. In two 100% saves all 146 were written '
    + 'by a bulk edit and the game kept them; no 146-key scan was ever played in the saves here. Their '
    + 'map category is probably 0xa452f0bf (discovery.py, unknown), which is left alone. The family also '
    + 'holds scans missions wait for (the wrecks of Wyman\'s Classic Car Collection), so it is only '
    + 'written once the story is complete and all five Wyman cars are collected. Experimental.',
  unidentified: 'The 97 unique keys no group names (the 5 playlist posters, 6 of Jason\'s styles and some magazines, '
    + 'books and comics are among them). Every one is found in both 100% saves. The 15 shells of Wyman\'s '
    + 'Classic Car Collection are never marked (WYMAN\'S SHELLS). Experimental.',
  kenton: 'The 30 treasures of the five other wrecks (stateFlags 7 once returned, as the game writes it) and the four '
    + 'N.S. del Ocio doubloon pickups (3 + 3 + 3 + 1 = 10), numcollected.collectiblesetscompleted = 6 and the line '
    + 'at 100. Kenton\'s payment (lifetimemoneyearned.soldkentontreasures) is not written: no money is made up. '
    + 'The sets show as completed; whether the game also wants them handed over is not known. Experimental.',
  extras: 'Collectibles with no checklist line: the 112 Ahol street-art spots, the 99 gold doubloon pickups and the 303 '
    + 'meteorites (the second listing of bb37d528 stays empty, as in the 100% saves), written as the game '
    + 'writes a pickup, with numcollected.collectibles and the Ahol map category (see PICKUPS); they are not '
    + 'put in the pockets. The five Ultimate Edition Wyman cars and the hoops (hoops.py) are left alone. '
    + 'Experimental.',
};
export const LINE_SETS = { magazines: ['magazines', 'bookswaps'], styles: ['watches', 'magazinestyles'] };
export const LINE_LABELS = { magazines: 'Magazines, books & comics, part of 100% completion',
  styles: 'Discovered styles, part of 100% completion' };

// ---------------------------------------------------------------------------------------------- table access
// {U|I: {cols: Map(column key -> [object start, [tokens]]), pos: Map(key -> [positions])}}; checks the layout
export function _tables(t) {
  const [root] = fl.walk(t, fl.CODE, fl.key(SEC));
  const mem = new Map(fl.members(t, root).map(([k, vs]) => [k, vs]));
  const out = {};
  for (const [name, tk] of [['U', K_U], ['I', K_I]]) {
    if (!mem.has(tk)) throw new fl.FeatureError('layout_changed');
    const cols = new Map();
    for (const [k, cs] of fl.members(t, mem.get(tk))) {
      if (COLS[name].includes(k)) cols.set(k, [cs, fl.typed_values(t, cs)[1]]);
    }
    const lens = new Set([...cols.values()].map((v) => v[1].length));
    if (cols.size !== COLS[name].length || lens.size !== 1 || !lens.has(N_ENTRIES[name])) throw new fl.FeatureError('layout_changed');
    const pos = new Map();
    cols.get(K_KEYS)[1].forEach((x, i) => {
      const k = u32(Number(x));
      if (!pos.has(k)) pos.set(k, []);
      pos.get(k).push(i);
    });
    out[name] = { cols, pos };
  }
  return out;
}

// [timestamp, flags(, foundCount, turnedInCount)] of entry i
export const _entry = (tabs, name, i) => COLS[name].slice(1).map((c) => Number(tabs[name].cols.get(c)[1][i]));
const anyOf = (e) => e.some((x) => x !== 0);

// [found, other, missing] over keys: found = stateFlags 5 (or 7), other = any other non-zero state
export function _found(tabs, name, keys) {
  let f = 0, o = 0, m = 0;
  for (const k of keys) {
    const ps = tabs[name].pos.get(u32(k));
    if (!ps || !ps.length) { m += 1; continue; }
    const e = _entry(tabs, name, ps[0]);
    if (FOUND.includes(e[1])) f += 1;           // 7 = returned to Kenton; a bulk-marked 100% save also has every entry at 7
    else if (anyOf(e)) o += 1;
  }
  return [f, o, m];
}

export function _save_time(s) {
  const t = s.text(SPAWN);
  const [a, e] = fl.walk(t, ...SPAWN_PATH);
  return Number(t.slice(a, e));
}

export function _line(st, key) {
  const ln = checklist.BY_KEY[key];
  const pct = st.value(TP, ln.qual);
  return { label: ln.label, percent: pct, value: pct === null ? null : pyround(pct * ln.of / 100.0, 0),
    of: ln.of, percentRow: 'totalprogressmade.' + (typeof ln.qual === 'string' ? ln.qual : fl.hexid(ln.qual)) };
}

export const GATED = ['scantargets', 'unidentified'];     // the categories scan_gate holds back

// Whether the 146-key scan family may be swept (THE SCAN FAMILY AND THE MISSIONS): {open, waitingFor (subset of
// ['story', 'wyman']), storyPercent, wymanCars: {car: collected}}
export function scan_gate(tabs, st) {
  const cars = {};
  for (const [c, k] of WYMAN) {
    const ps = tabs.U.pos.get(u32(k));
    cars[c] = !!(ps && ps.length) && FOUND.includes(_entry(tabs, 'U', ps[0])[1]);
  }
  const story = st.value(TP, 'story');
  const waiting = [...(story !== null && story >= 99.999 ? [] : ['story']), ...(Object.values(cars).every(Boolean) ? [] : ['wyman'])];
  return { open: !waiting.length, waitingFor: waiting, storyPercent: story, wymanCars: cars };
}

// How many entries of the two tables carry each non-zero timestamp (SWEEP_MIN): Map timestamp -> count
export function _stamps(tabs) {
  const n = new Map();
  for (const name of ['U', 'I']) {
    for (const v of tabs[name].cols.get(K_TIME)[1]) {
      const x = Number(v);
      if (x) n.set(x, (n.get(x) || 0) + 1);
    }
  }
  return n;
}

// True when key k's entry is found (5 or 7) with a timestamp a bulk edit shared (SWEEP_MIN)
export function _swept(tabs, name, k, stamps) {
  const ps = tabs[name].pos.get(u32(k));
  if (!ps || !ps.length) return false;
  const e = _entry(tabs, name, ps[0]);
  return FOUND.includes(e[1]) && (stamps.get(e[0]) || 0) >= SWEEP_MIN;
}

// The 15 Wyman shell keys: [{key, car (the pinned ones), entry, found, swept}]
export function _shells(tabs, stamps) {
  const car = new Map(Object.entries(WYMAN_SHELLS).flatMap(([c, ks]) => ks.map((k) => [k, c])));
  return WYMAN_SHELLS_ALL.map((k) => {
    const ps = tabs.U.pos.get(u32(k));
    const e = ps && ps.length ? _entry(tabs, 'U', ps[0]) : null;
    return { key: fl.hexid(k), car: car.get(k) ?? null, entry: e, found: !!e && FOUND.includes(e[1]), swept: _swept(tabs, 'U', k, stamps) };
  });
}

// True when the hideout's watch slot is taken (gangs.mjs: 0e3a164e under a slot whose 6112a557 label is a watch)
export function _hideout_watch_taken(st, owner) {
  const o = fl.joaat(owner);
  for (const q of gangs.SLOTS) {
    const item = st.value(gangs.B_SLOT_ITEM, q, o);
    if (item && gangs.WATCH_LABELS.includes(gangs.ITEM_LABELS.get(u32(item))) && st.value(gangs.B_SLOT_TAKEN, q, o)) return true;
  }
  return false;
}

// The 8 hideout watches: [{owner, name (the map's), watch, key, taken, found, swept}]
export function _hideout_watches(tabs, st, stamps) {
  return HIDEOUT_WATCHES.map(([owner, w]) => {
    const k = WATCHES[w];
    const ps = tabs.U.pos.get(u32(k));
    const e = ps && ps.length ? _entry(tabs, 'U', ps[0]) : [0, 0];
    return { owner, name: gangs.MAP_NAMES.get(owner)[1], watch: w, key: fl.hexid(k),
      taken: _hideout_watch_taken(st, owner), found: FOUND.includes(e[1]), swept: _swept(tabs, 'U', k, stamps) };
  });
}

// Watch names the watches pick leaves out: a hideout's watch whose slot the hideout hasn't had taken
export const _held_out_watches = (tabs, st) => new Set(_hideout_watches(tabs, st, new Map()).filter((h) => !h.taken).map((h) => h.watch));

// queued edits: Map 'table,column' -> {name, col, changes: Map(entry index -> token)}
const _q = (edits, name, col) => (edits.get(`${name},${col}`) || { changes: new Map() }).changes;
function _qset(edits, name, col, i, tok) {
  const k = `${name},${col}`;
  if (!edits.has(k)) edits.set(k, { name, col, changes: new Map() });
  edits.get(k).changes.set(i, tok);
}

// Map card key -> stateFlags of each card's entry, counting the edits queued
export function _card_flags(tabs, edits = null) {
  const q = edits ? _q(edits, 'I', K_FLAGS) : new Map();
  const out = new Map();
  for (const k of CARDS) {
    const i = tabs.I.pos.get(k)[0];
    out.set(k, q.has(i) ? Number(q.get(i)) : _entry(tabs, 'I', i)[1]);
  }
  return out;
}

const playersOf = (team) => {
  const players = new Map();
  for (const k of CARDS) {
    if (CARD_TEAM.get(k) !== team) continue;
    const p = CARD_PLAYER.get(k);
    if (!players.has(p)) players.set(p, []);
    players.get(p).push(k);
  }
  return players;
};
// min() keeps the first in order on a tie
const minBy = (xs, f) => xs.reduce((m, x) => (f(x) < f(m) ? x : m));

// 'Every card but one player per team' (CARD SETS): per team the player left on the map, one with no card of theirs
// found, sold or touched, the one with fewest cards first -> [{team, name, player, leftOut: [keys], mark: [keys]}]
export function _sets_plan(tabs) {
  const plan = [];
  for (const team of CARD_TEAMS) {
    const players = playersOf(team);
    const free = [...players].filter(([, ks]) => ks.every((k) => tabs.I.pos.get(k).slice(0, 1).every((i) => !anyOf(_entry(tabs, 'I', i)))))
      .map(([p]) => p);
    if (!free.length) {
      plan.push({ team, name: carddata.TEAM_NAMES[team], player: null, leftOut: [], mark: [] });
      continue;
    }
    const p = minBy(free, (x) => players.get(x).length);
    plan.push({ team, name: carddata.TEAM_NAMES[team], player: p, leftOut: players.get(p),
      mark: [...players].filter(([q]) => q !== p).flatMap(([, ks]) => ks) });
  }
  return plan;
}

// What a card's entry says about it (CARDS BACK): 'zero', 'bulk' ((t, 5, 1, 0) on a shared bulk timestamp), 'again'
// ((t, 5, 2+, 0): picked up again after a bulk edit marked it) or 'own' (picked up in play, sold or turned in)
export function _card_kind(e, stamps) {
  if (!anyOf(e)) return 'zero';
  if (e[1] === DONE && e[3] === 0 && e[2] === 1 && (stamps.get(e[0]) || 0) >= SWEEP_MIN) return 'bulk';
  if (e[1] === DONE && e[3] === 0 && e[2] >= 2) return 'again';
  return 'own';
}

// CARDS BACK: per team, the player whose cards would go back on the map. rows: items.pocket_rows of the card items
// (Map item -> [[who, ok]]). -> [{team, name, status ('open' | 'counted' | 'ready' | 'stuck'), player, keys, pockets}]
export function _back_plan(tabs, stamps, rows) {
  const out = [];
  for (const team of CARD_TEAMS) {
    const players = playersOf(team);
    const kind = new Map();
    for (const ks of players.values()) for (const k of ks) kind.set(k, _card_kind(_entry(tabs, 'I', tabs.I.pos.get(k)[0]), stamps));
    const d = { team, name: carddata.TEAM_NAMES[team], status: null, player: null, keys: [], pockets: {} };
    const zero = [...players].filter(([, ks]) => ks.every((k) => kind.get(k) === 'zero')).map(([p]) => p);
    if (zero.length) {
      const p = minBy(zero, (x) => players.get(x).length);
      Object.assign(d, { status: 'open', player: p, keys: [...players.get(p)] });
      out.push(d);
      continue;
    }
    if ([...players.values()].every((ks) => ks.some((k) => kind.get(k) === 'own'))) {
      d.status = 'counted';
      out.push(d);
      continue;
    }
    const cands = [];
    for (const [p, ks] of players) {
      if (ks.some((k) => kind.get(k) === 'own')) continue;
      const back = ks.filter((k) => ['bulk', 'again'].includes(kind.get(k)));
      const held = back.flatMap((k) => rows.get(CARD_ITEM.get(k)) || []);
      if (back.length && held.every(([, ok]) => ok)) cands.push([back.length, ks.length, p, back, held]);
    }
    if (!cands.length) {
      d.status = 'stuck';
      out.push(d);
      continue;
    }
    const [, , p, back, held] = cands.reduce((m, c) => (c[0] < m[0] || (c[0] === m[0] && c[1] < m[1]) ? c : m));
    const pockets = {};
    for (const [who] of held) pockets[who] = (pockets[who] || 0) + 1;
    Object.assign(d, { status: 'ready', player: p, keys: back, pockets });
    out.push(d);
  }
  return out;
}

// items.pocket_rows of the 480 card items, or null when the inventory can't be read at all
export function _back_rows(b) {
  try { return items.pocket_rows(b, CARD_ITEM.values()); } catch { return null; }
}

// {held, missing, sold} of the card items, or null when the inventory can't be read: held = cards found (5) whose item
// some inventory holds, missing = found without it (the #121 case), sold = cards at 7
export function _card_items(b, tabs) {
  let held;
  try { held = items.held_items(b, CARD_ITEM.values()); } catch { return null; }
  const flags = _card_flags(tabs);
  const found = CARDS.filter((k) => flags.get(k) === DONE);
  const miss = found.filter((k) => !held.has(CARD_ITEM.get(k)));
  return { held: found.length - miss.length, missing: miss.length, sold: CARDS.filter((k) => flags.get(k) === RETURNED).length };
}

export const _unnamed_pct = (st) => ({ '66d7b9dd': st.value(TP, 0x66d7b9dd), '69ed6abb': st.value(TP, 0x69ed6abb) });

// 'complete' | 'not_started' | [bits set, bits] of the Ahol map category, or null when the save has no Discovery section
export function _ahol_map(s) {
  if (!s.ents.some((e) => e[0] === discovery.SEC)) return null;
  const [names, recs] = discovery._state(s.text(discovery.SEC));
  if (names.includes(AHOL_MAP)) return 'complete';
  return recs.has(AHOL_MAP) ? [recs.get(AHOL_MAP).found, recs.get(AHOL_MAP).bits] : 'not_started';
}

// ---------------------------------------------------------------------------------------------- read
let _KNOWN = null;
export function _known_sets() {
  return (_KNOWN ??= [
    new Set([...HOOPS, ...AHOL, ...FLAMINGOS.values(), ...MAGAZINES.values(), ...MAGAZINE_UNNAMED.values(),
      ...MAGAZINE_PROBABLE, ...BOOKSWAPS.values(), ...Object.values(WATCHES), ...MAGSTYLES.values(),
      ...WYMAN.values(), ...SCAN146, ...KENTON_TREASURES, ...WYMAN_SHELLS_ALL]),
    new Set([...CARDS, ...DOUBLOONS_OCIO, ...GOLD_DOUBLOONS, ...INF303])]);
}

// The unique keys no group names (97 in every save; the 15 Wyman shells are named since 1.55.0)
export function _unnamed_unique(tabs) {
  const known = _known_sets()[0];
  return [...tabs.U.pos.keys()].filter((k) => !known.has(k));
}

// Raw records for each flamingo; unknown or ambiguous records are not all-zero entries
export function _flamingo_items(tabs) {
  const out = [];
  for (const [suffix, k] of FLAMINGOS) {
    const records = (tabs.U.pos.get(u32(k)) || []).map((i) => {
      const [timestamp, flags] = _entry(tabs, 'U', i);
      return { index: i, timestamp, flags };
    });
    let state;
    if (!records.length) state = 'missing';
    else if (records.length > 1) state = 'duplicate';
    else if (FOUND.includes(records[0].flags)) state = 'recorded_found';
    else if (records[0].timestamp === 0 && records[0].flags === 0) state = 'zero';
    else state = 'unknown';
    out.push({ suffix, name: 'pinkflamingoslocation' + suffix, hash: fl.hexid(k), state, records });
  }
  return out;
}

// Map label -> key of the keys a category writes (the single-table ones; kenton and extras: see _jobs)
export function _universe(cat, tabs = null) {
  if (cat === 'scantargets') return new Map(SCAN146.map((k, n) => [pad(n + 1, 3), k]));
  if (cat === 'unidentified') {
    if (tabs === null) throw new fl.FeatureError('layout_changed');
    return new Map(_unnamed_unique(tabs).map((k) => [fl.hexid(k), k]));
  }
  if (cat === 'magazines') return new Map([...MAGAZINES, ...MAGAZINE_UNNAMED]);
  if (cat === 'bookswaps') return new Map(BOOKSWAPS);
  if (cat === 'cards') return new Map(CARDS.map((k) => [fl.hexid(k), k]));
  if (cat === 'watches') return new Map(Object.entries(WATCHES));
  if (cat === 'magazinestyles') return new Map(MAGSTYLES);
  if (cat === 'flamingos') return new Map(FLAMINGOS);
  throw new fl.FeatureError('unknown_category');
}

export function read(b) {
  const s = new fl.Save(b);
  const tabs = _tables(s.text(SEC));
  const st = new fl.Stats(s.text(fl.STATS));
  const U = 'U', I = 'I';
  const cats = [];
  const cat = (key, label, entries, found, line, extra = null) => {
    const state = BY_CAT[key][2];
    cats.push({ key, label, entries, found: found[0], otherState: found[1], missing: found[2],
      line, state, reason: state !== 'proven' ? (REASONS[key] ?? null) : null, ...(extra || {}) });
  };
  const entryOf = (name, k) => _entry(tabs, name, tabs[name].pos.get(k)[0]);

  const mags = [...MAGAZINES.values(), ...MAGAZINE_UNNAMED.values()];
  const fm = _found(tabs, U, mags);
  const fb = _found(tabs, U, BOOKSWAPS.values());
  cat('magazines', 'MAGAZINES, BOOKS & COMICS FOUND', mags.length, fm, _line(st, 'magazines'),
    { named: Object.fromEntries([...MAGAZINES].map(([n, k]) => [n, fl.hexid(k)])), unnamed: [...MAGAZINE_UNNAMED.keys()].sort(),
      probable: MAGAZINE_PROBABLE.map(fl.hexid), probableFound: _found(tabs, U, MAGAZINE_PROBABLE)[0],
      gameTotal: 34, needed: 30, identified: mags.length + BOOKSWAPS.size });
  cat('bookswaps', 'MAGAZINES, BOOKS & COMICS FOUND (book swaps)', BOOKSWAPS.size, fb, _line(st, 'magazines'),
    { names: 'collectiblelibrarybook001..007', gameTotal: 7 });
  const stamps = _stamps(tabs);
  const cf = _found(tabs, I, CARDS);
  const card_e = CARDS.filter((k) => tabs[I].pos.has(k)).map((k) => entryOf(I, k));
  const card_items = _card_items(b, tabs);
  const plan = _sets_plan(tabs);
  const back_rows = _back_rows(b);
  const back = back_rows === null ? null : _back_plan(tabs, stamps, back_rows);
  const back_read = back === null ? null : {
    teams: back.map((x) => ({ team: x.team, name: x.name, status: x.status, player: x.player,
      cards: x.keys.map((k) => CARD_LABEL.get(k)), keys: x.keys.map(fl.hexid), pockets: x.pockets })),
    ready: back.filter((x) => x.status === 'ready').map((x) => x.team),
    open: back.filter((x) => x.status === 'open').map((x) => x.team),
    counted: back.filter((x) => x.status === 'counted').map((x) => x.team) };
  let active;
  try { active = guns._active_character(b); } catch { active = null; }   // a save without a player section: no default
  const untouched = (k) => !anyOf(entryOf(I, k));
  cat('cards', 'COLLECTIBLE CARD SETS FOUND', CARDS.length, cf, _line(st, 'cardsets'),
    { foundCountSum: card_e.reduce((n, e) => n + e[2], 0), counter: st.value(NC, 'collectiblecards'),
      counterMatches: st.value(NC, 'collectiblecards') === cf[0], sets: 18, needed: 15,
      turnedIn: card_e.filter((e) => e[3]).length, turnedInSum: card_e.reduce((n, e) => n + e[3], 0),
      setsTurnedIn: st.value(...CARD_SETS_TURNED_IN),
      soldDollars: st.value('lifetimemoneyearned', 'soldsportscards'),
      needs: "choice['card_items'] = 'skip' or 'give' (with card_character: one pocket row per card found)",
      items: card_items, activeCharacter: active,
      setsButOne: { teams: plan.map((p) => ({ team: p.team, name: p.name, player: p.player,
        leftOut: p.leftOut.map((k) => CARD_LABEL.get(k)), toMark: p.mark.filter(untouched).length })),
      open: plan.filter((p) => p.player).length,
      toMark: plan.reduce((n, p) => n + p.mark.filter(untouched).length, 0) },
      setsCompleted: st.value(...CARD_SETS_DONE), allSets: st.value(...ALL_SETS),
      setsBack: back_read });
  const fw = _found(tabs, U, Object.values(WATCHES));
  const hideouts = _hideout_watches(tabs, st, stamps);
  cat('watches', 'DISCOVERED STYLES (luxury watches)', Object.keys(WATCHES).length, fw, _line(st, 'styles'),
    { brands: Object.fromEntries(WATCH_BRANDS.map(([br]) => [br, _found(tabs, U, Object.entries(WATCHES).filter(([n]) => n.slice(0, -3) === br).map(([, v]) => v))[0]])),
      gameTotal: 34, needs: "choice['watch_items'] = 'skip' (watch garments are not added to the wardrobe)",
      hideouts, hideoutHeld: hideouts.filter((h) => !h.taken && !h.found).length });
  const fs = _found(tabs, U, MAGSTYLES.values());
  cat('magazinestyles', 'DISCOVERED STYLES (magazine styles)', MAGSTYLES.size, fs, _line(st, 'styles'),
    { groups: Object.fromEntries(MAGSTYLE_GROUPS.map(([g]) => [g, _found(tabs, U, [...MAGSTYLES].filter(([n]) => n.slice(0, -3) === g).map(([, v]) => v))[0]])),
      gameTotal: 45, unidentified: 6, stylesLineNeeded: 70, stylesIdentified: Object.keys(WATCHES).length + MAGSTYLES.size });
  cat('flamingos', 'COCAINE FLAMINGOS DESTROYED', FLAMINGOS.size, _found(tabs, U, FLAMINGOS.values()),
    { label: 'COCAINE FLAMINGOS DESTROYED', of: 100, percentRowCandidates: _unnamed_pct(st) },
    { names: 'pinkflamingoslocation<NNN><a-d>', needed: 100, items: _flamingo_items(tabs) });
  const gate = scan_gate(tabs, st);
  const held = { scanGate: gate, blocked: gate.open ? null : 'mission_scans' };
  cat('scantargets', 'UNDERWATER DISCOVERIES + WAiNK LOCATIONS (the 146-key family)', SCAN146.length, _found(tabs, U, SCAN146), _line(st, 'waink'),
    { ...held, underwaterLine: _line(st, 'underwater'), needs: 'both lines are set to 100 when all 146 are found' });
  const unk_keys = _unnamed_unique(tabs);
  cat('unidentified', 'UNIDENTIFIED COLLECTIBLES (97 unnamed unique keys, the playlist posters among them)', unk_keys.length,
    _found(tabs, U, unk_keys), { label: 'UNIQUE PLAYLISTS COMPLETED', of: 2, percentRowCandidates: _unnamed_pct(st) },
    { ...held, wymanShells: Object.fromEntries(Object.entries(WYMAN_SHELLS).map(([c, ks]) => [c, _found(tabs, U, ks)[0]])),
      wymanShellsLeftOut: WYMAN_SHELLS_ALL.length });
  const ex_u = [...AHOL], ex_i = [...GOLD_DOUBLOONS, ...INF303];
  const fx_u = _found(tabs, U, ex_u), fx_i = _found(tabs, I, ex_i);
  cat('extras', 'EXTRA COLLECTIBLES (Ahol street art, gold doubloons, meteorites)', ex_u.length + new Set(ex_i).size,
    [fx_u[0] + fx_i[0], fx_u[1] + fx_i[1], fx_u[2] + fx_i[2]], null,
    { ahol: fx_u[0], goldDoubloons: _found(tabs, I, GOLD_DOUBLOONS)[0],
      meteorites: _found(tabs, I, [...new Set(METEORITES)])[0], aholMap: _ahol_map(s) });
  cat('underwater', 'UNDERWATER DISCOVERIES FOUND', 33, _found(tabs, U, UNDERWATER_KNOWN), _line(st, 'underwater'),
    { ...held, identified: UNDERWATER_KNOWN.length, family146Found: _found(tabs, U, SCAN146)[0] });
  cat('waink', 'WAiNK LOCATIONS SCANNED', 108, [0, 0, 0], _line(st, 'waink'), { ...held, identified: 0, needed: 100 });
  cat('playlists', 'UNIQUE PLAYLISTS COMPLETED', 5, [0, 0, 0],
    { label: 'UNIQUE PLAYLISTS COMPLETED', of: 2, percentRowCandidates: _unnamed_pct(st) },
    { ...held, identified: 0, posters: { 'The Sniper of La Perle': 4, 'The Vault Radio': 1 } });
  const dbl = DOUBLOONS_OCIO.map((k) => entryOf(I, k));
  const tre = KENTON_TREASURES.filter((k) => tabs[U].pos.has(k)).map((k) => entryOf(U, k));
  const kl = _line(st, 'kenton'), sets = st.value(...KENTON_SETS);
  const t_found = tre.filter((e) => FOUND.includes(e[1])).length + dbl.filter((e) => e[1] === DONE).length;
  const t_other = tre.filter((e) => ![0, DONE, RETURNED].includes(e[1])).length + dbl.filter((e) => ![0, DONE].includes(e[1])).length;
  cat('kenton', 'KENTON SETS COMPLETED', KENTON_TREASURES.length + DOUBLOONS_OCIO.length,
    [t_found, t_other, KENTON_TREASURES.length - tre.length], kl,
    { counter: sets, counterRow: 'numcollected.collectiblesetscompleted',
      counterMatches: sets === null || kl.percent === null ? null : Math.abs(fl.pct32(sets, kl.of) - kl.percent) <= 2e-6,
      treasures: { entries: KENTON_TREASURES.length, found: tre.filter((e) => FOUND.includes(e[1])).length,
        returned: tre.filter((e) => e[1] === RETURNED).length },
      doubloonPickupsOcio: { entries: 4, found: dbl.filter((e) => e[1] === DONE).length,
        doubloons: dbl.reduce((n, e) => n + e[2], 0), of: 10 },
      soldDollars: st.value('lifetimemoneyearned', 'soldkentontreasures'), sets: 6, needed: 5 });
  const gd = GOLD_DOUBLOONS.map((k) => entryOf(I, k));
  const shells = _shells(tabs, stamps);
  const other = {
    hoops: { entries: 100, found: _found(tabs, U, HOOPS)[0], module: 'hoops' },
    aholStreetArt: { entries: 112, found: _found(tabs, U, AHOL)[0], checklistLine: null },
    wymanCars: { entries: 5, found: _found(tabs, U, WYMAN.values())[0], checklistLine: null },
    scanFamily146: { entries: 146, found: _found(tabs, U, SCAN146)[0],
      foundNumbers: SCAN146.map((k, n) => [n + 1, k]).filter(([, k]) => entryOf(U, k)[1] === DONE).map(([n]) => n) },
    goldDoubloons: { entries: 99, found: gd.filter((e) => e[1] === DONE).length, doubloons: gd.reduce((n, e) => n + e[2], 0),
      foundNumbers: gd.map((e, n) => [n + 1, e]).filter(([, e]) => e[1] === DONE).map(([n]) => n) },   // golddoubloonlocation%03d
    infinite303: { entries: 303, found: _found(tabs, I, INF303)[0], listedTwice: 'bb37d528', what: 'meteorites' },
    wymanShells: { entries: WYMAN_SHELLS_ALL.length, shells,
      found: shells.filter((x) => x.found).length, swept: shells.filter((x) => x.swept).length },
  };
  const repairs = { cardItems: card_items === null ? null : { missing: card_items.missing, held: card_items.held },
    cardsBack: back_read === null ? null : { ready: back_read.ready, experimental: true },
    wymanShells: { swept: shells.filter((x) => x.swept).map((x) => x.key), experimental: true },
    hideoutWatches: { stuck: hideouts.filter((h) => h.swept && !h.taken).map((h) => ({ owner: h.owner, name: h.name, watch: h.watch })),
      experimental: true } };
  const [known_u, known_i] = _known_sets();
  const unk_u = [...tabs[U].pos.keys()].filter((k) => !known_u.has(k));
  const unk_i = [...tabs[I].pos.keys()].filter((k) => !known_i.has(k));
  const found_unk_keys = [...unk_u.filter((k) => { const e = entryOf(U, k); return e[0] !== 0 || e[1] !== 0; }).map(fl.hexid),
    ...unk_i.filter((k) => anyOf(entryOf(I, k))).map(fl.hexid)];
  const styles_found = fw[0] + fs[0];
  let turnedIn = 0;
  for (let i = 0; i < N_ENTRIES.I; i++) if (_entry(tabs, I, i)[3]) turnedIn++;
  return { feature: FEATURE, saveTime: _save_time(s), categories: cats, other, repairs,
    lines: { magazines: { identifiedFound: fm[0] + fb[0], line: _line(st, 'magazines') },
      styles: { identifiedFound: styles_found, line: _line(st, 'styles') } },
    tables: { unique: N_ENTRIES.U, infinite: N_ENTRIES.I, infiniteKeys: tabs[I].pos.size,
      unidentifiedUnique: unk_u.length, unidentifiedInfinite: unk_i.length, unidentifiedFound: found_unk_keys.length,
      unidentifiedFoundKeys: found_unk_keys, turnedIn },
    possible: cats.filter((c) => c.state === 'proven' && c.found < c.entries).map((c) => c.key),
    risk: 'medium',
    notes: ['Proven: magazines (9 of 34), cards (480), luxury watches (34; garments not added). Experimental: '
      + 'book swaps (7), magazine styles (39), flamingos (125). Refused: underwater, WAiNK, playlists, Kenton.',
    'Kenton is read only: its counter (collectible sets completed), the 30 treasures and the doubloons.',
    'Cards a player turned in (turnedIn) are reported; the card-set percentage may follow sets '
      + 'turned in rather than cards found, which no save settles.',
    'DISCOVERED STYLES reaches 70 / 70 only with the watches and the experimental magazine styles (73 keys).',
    'Extras (experimental) write gold doubloons and meteorites the way the game writes a pickup '
      + '(with numcollected.collectibles, not in the pockets) and complete the Ahol map category.',
    'Marking pickups found may stop them spawning in the world; keep the backup.'] };
}

// ---------------------------------------------------------------------------------------------- apply
// 'all' or a list of names/hex ids -> [[label, key]] in a fixed order
export function _select(sel, universe, code) {
  if (sel === 'all') return [...universe];
  if (!Array.isArray(sel)) throw new fl.FeatureError('bad_request');
  const by_hex = new Map([...universe].map(([n, k]) => [fl.hexid(k), [n, k]]));
  const out = [], seen = new Set();
  for (let x of sel) {
    x = String(x).toLowerCase();
    let pick;
    if (universe.has(x)) pick = [x, universe.get(x)];
    else if (by_hex.has(x.replaceAll('0x', ''))) pick = by_hex.get(x.replaceAll('0x', ''));
    else throw new fl.FeatureError(code);
    const id = `${pick[0]},${pick[1]}`;
    if (!seen.has(id)) { seen.add(id); out.push(pick); }
  }
  return out;
}

// Entries of keys that are still all-zero get the column values in nw ([[column, int]]); returns how many
export function _mark(tabs, name, keys, nw, edits, log, what) {
  let n = 0;
  for (const [, k] of keys) {
    const ps = tabs[name].pos.get(u32(k));
    if (!ps || !ps.length) throw new fl.FeatureError('layout_changed');
    const i = ps[0];                                   // a key the game lists twice (bb37d528): only the first entry
    const cur = _entry(tabs, name, i);
    if (FOUND.includes(cur[1])) continue;
    if (anyOf(cur)) {
      log.push({ what: 'entry_kept', category: what, key: fl.hexid(k), value: cur });
      continue;
    }
    if (_q(edits, name, K_FLAGS).has(i)) continue;
    for (const [col, v] of nw) _qset(edits, name, col, i, String(v));
    n += 1;
  }
  return n;
}

// How many of keys this edit marks (their first entry is among the queued edits)
export function _newly(tabs, edits, name, keys) {
  const queued = _q(edits, name, K_FLAGS);
  return [...new Set(keys)].filter((k) => queued.has((tabs[name].pos.get(u32(k)) || [null])[0])).length;
}

export function _write(t, tabs, edits) {
  const spans = [];
  for (const { name, col, changes } of edits.values()) {
    const [span, cur] = fl.typed_values(t, tabs[name].cols.get(col)[0]);
    if (span === null || cur.length !== N_ENTRIES[name]) throw new fl.FeatureError('verify_failed');
    const toks = [...cur];
    for (const [i, tok] of changes) toks[i] = tok;
    spans.push([span, toks]);
  }
  for (const [[a, e], toks] of spans.sort((x, y) => y[0][0] - x[0][0])) t = t.slice(0, a) + toks.join(',') + t.slice(e);   // later spans first
  return t;
}

export function _categories(choice) {
  let cats = choice.categories ?? 'all';
  if (cats === 'all') cats = [...WRITABLE];
  if (!Array.isArray(cats)) throw new fl.FeatureError('bad_request');
  return [...new Set(cats.flatMap((c) => ALIASES[c] || [c]))];
}

export const NO_SELECT = ['kenton', 'extras'];               // categories with a fixed set of keys (no selection)
export const SEL_CODES = { magazines: 'unknown_magazine', bookswaps: 'unknown_bookswap', cards: 'unknown_card',
  watches: 'unknown_watch', magazinestyles: 'unknown_style', flamingos: 'unknown_flamingo',
  scantargets: 'unknown_scan', unidentified: 'unknown_collectible', kenton: 'unknown_kenton', extras: 'unknown_extra' };
export const SHAPES = { magazines: ['U', 'one'], bookswaps: ['U', 'one'], cards: ['I', 'card'], watches: ['U', 'now'],
  magazinestyles: ['U', 'now'], flamingos: ['U', 'now'], scantargets: ['U', 'now'], unidentified: ['U', 'now'] };
export const OCIO_COUNTS = [3, 3, 3, 1];      // foundCounts of the four N.S. del Ocio pickups in both 100% saves (10 doubloons)
export const EXTRA_INFINITE = [...new Set([...GOLD_DOUBLOONS, ...INF303])];   // the 303 family lists one key twice

// [[table, [[label, key]], [[column, value]]]] for one category
export function _jobs(c, sel, tabs, now) {
  if (c === 'kenton') {
    const treasures = KENTON_TREASURES.map((k, n) => [pad(n + 1, 2), k]);
    return [['U', treasures, [[K_TIME, now], [K_FLAGS, RETURNED]]],
      ...DOUBLOONS_OCIO.map((k, j) => ['I', [[fl.hexid(k), k]], [[K_TIME, now], [K_FLAGS, DONE], [K_COUNT, OCIO_COUNTS[j]]]])];
  }
  if (c === 'extras') {
    return [['U', AHOL.map((k) => [fl.hexid(k), k]), [[K_TIME, now], [K_FLAGS, DONE]]],
      ['I', EXTRA_INFINITE.map((k) => [fl.hexid(k), k]), [[K_TIME, now], [K_FLAGS, DONE], [K_COUNT, 1]]]];
  }
  const [table, shape] = SHAPES[c];
  const nw = shape === 'one' ? [[K_TIME, 1], [K_FLAGS, DONE]]
    : shape === 'now' ? [[K_TIME, now], [K_FLAGS, DONE]]
      : [[K_TIME, now], [K_FLAGS, DONE], [K_COUNT, 1]];
  return [[table, sel, nw]];
}

// True when every key's first entry is found (flags 5 or 7), counting the edits queued
export function _all_found(tabs, edits, name, keys) {
  const q = _q(edits, name, K_FLAGS);
  for (const k of keys) {
    const ps = tabs[name].pos.get(u32(k));
    if (!ps || !ps.length) return false;
    const i = ps[0];
    const flag = q.has(i) ? Number(q.get(i)) : _entry(tabs, name, i)[1];
    if (!FOUND.includes(flag)) return false;
  }
  return true;
}

export const REPAIRS = ['card_items', 'wyman_shells', 'hideout_watches', 'cards_back'];
export const REPAIR_EXP = { wyman_shells: 'wymanshells', hideout_watches: 'hideoutwatches', cards_back: 'cardsback' };

// Queue entry i back to all zero (the sweep undo and the hideout watch repair)
export function _reset(tabs, name, i, edits) {
  for (const col of COLS[name].slice(1)) _qset(edits, name, col, i, '0');
}

// The card items of every card found (stateFlags 5, counting this edit) that no inventory holds yet, one pocket row each
// under who (CARD ITEMS). -> [new bytes, log]. Sold cards (7) and cards already held are skipped.
export function _give_cards(b, tabs, edits, who) {
  const flags = _card_flags(tabs, edits);
  const found = CARDS.filter((k) => flags.get(k) === DONE);
  const held = items.held_items(b, CARD_ITEM.values());
  const give = found.filter((k) => !held.has(CARD_ITEM.get(k)));
  if (!give.length) return [b, []];
  const [out, n] = items.add_pocket_rows(b, who, give.map((k) => CARD_ITEM.get(k)));
  const after = items.held_items(out, CARD_ITEM.values());
  const added = new Set([...after].filter((x) => !held.has(x)));
  const want = new Set(give.map((k) => CARD_ITEM.get(k)));
  if (n !== give.length || found.some((k) => !after.has(CARD_ITEM.get(k)))
      || added.size !== want.size || [...want].some((x) => !added.has(x))) throw new fl.FeatureError('verify_failed');
  return [out, [{ what: 'card_items', label: `Collectible card items given (${who[0].toUpperCase()}${who.slice(1)})`,
    from: found.length - give.length, to: found.length, character: who, items: n, cards: give.map(fl.hexid) }]];
}

// choice: {categories: 'all' | [category, ...] ('all' = magazines + cards + watches; 'styles' = watches +
//          magazinestyles; [] for the repairs alone), card_items: 'skip' | 'give' (required for cards),
//          card_character: 'lucia' | 'jason', cards: 'all' | [name | hex, ...] | 'sets_but_one' (experimental
//          'cardsets', with 'give'), watch_items: 'skip' (required for watches),
//          repair: ['card_items' | 'wyman_shells' | 'hideout_watches' | 'cards_back', ...] (the last three experimental),
//          card_sets: 'all' | [team, ...] (with cards_back), experimental: [...], <category>: 'all' | [name | hex, ...]}
// -> [new bytes, log]
export function apply(b, choice = null) {
  choice = choice || {};
  const cats = _categories(choice);
  const raw = choice.categories ?? 'all';
  const exp = new Set(choice.experimental || []);
  for (const name of [...exp, ...(Array.isArray(raw) ? raw : []).filter((x) => x === 'everything')]) {
    for (const m of ALIASES[name] || []) exp.add(m);   // opting in to an alias (or asking for everything) opts in to its members
  }
  for (const c of cats) {
    if (!Object.prototype.hasOwnProperty.call(BY_CAT, c)) throw new fl.FeatureError('unknown_category');
    if (BY_CAT[c][2] === 'refused') throw new fl.FeatureError(BY_CAT[c][3]);
    if (BY_CAT[c][2] === 'experimental' && !exp.has(c)) throw new fl.FeatureError('unproven_format');
  }
  const repairs = choice.repair || [];
  if (!Array.isArray(repairs) || repairs.some((r) => !REPAIRS.includes(r))) throw new fl.FeatureError('bad_request');
  for (const r of repairs) if (REPAIR_EXP[r] && !exp.has(REPAIR_EXP[r])) throw new fl.FeatureError('unproven_format');
  const card_items = choice.card_items;
  if (cats.includes('cards') && !['skip', 'give'].includes(card_items)) throw new fl.FeatureError('card_items_unknown');
  if (cats.includes('watches') && choice.watch_items !== 'skip') throw new fl.FeatureError('watch_items_unknown');
  const give = (cats.includes('cards') && card_items === 'give') || repairs.includes('card_items');
  const who = choice.card_character;
  if (give && !CARD_CHARACTERS.includes(who)) throw new fl.FeatureError('bad_request');
  const sets_pick = cats.includes('cards') && choice.cards === 'sets_but_one';
  if (sets_pick && (!exp.has('cardsets') || card_items !== 'give')) throw new fl.FeatureError(!exp.has('cardsets') ? 'unproven_format' : 'bad_request');
  let back_sets = null;
  if (repairs.includes('cards_back')) {
    if (cats.includes('cards')) throw new fl.FeatureError('bad_request');   // marking cards found and putting them back are opposite edits
    back_sets = choice.card_sets;
    if (back_sets !== 'all') {
      if (!Array.isArray(back_sets) || !back_sets.length) throw new fl.FeatureError('bad_request');
      if (back_sets.some((x) => !CARD_TEAMS.includes(x))) throw new fl.FeatureError('unknown_card_set');
      back_sets = [...new Set(back_sets)];
    }
  }

  const s = new fl.Save(b);
  const t = s.text(SEC);
  const tabs = _tables(t);
  const now = _save_time(s);
  const st = new fl.Stats(s.text(fl.STATS));
  const stamps = _stamps(tabs);
  const gate_log = [];
  const names = (Array.isArray(raw) ? raw : []).filter((x) => x !== 'everything');
  for (const held_cat of GATED) {
    if (!cats.includes(held_cat)) continue;
    const gate = scan_gate(tabs, st);
    if (gate.open) continue;
    if (names.some((x) => (ALIASES[x] || [x]).includes(held_cat))) throw new fl.FeatureError('mission_scans');
    cats.splice(cats.indexOf(held_cat), 1);           // 'everything': left out (THE SCAN FAMILY AND THE MISSIONS)
    gate_log.push({ what: held_cat + '_left_out', code: 'mission_scans', waitingFor: gate.waitingFor });
  }
  const sels = {};
  let plan = null;
  for (const c of cats) {
    if (NO_SELECT.includes(c)) sels[c] = null;
    else if (c === 'cards' && sets_pick) {
      plan = _sets_plan(tabs);
      sels[c] = plan.flatMap((p) => p.mark.map((k) => [fl.hexid(k), k]));
    } else sels[c] = _select(choice[c] ?? 'all', _universe(c, tabs), SEL_CODES[c]);
  }
  if (sels.watches) {                                  // HIDEOUT WATCHES: a hideout's watch only once its slot is taken
    const held_out = _held_out_watches(tabs, st);
    const left = sels.watches.filter(([n]) => held_out.has(n)).map(([n]) => n);
    sels.watches = sels.watches.filter(([n]) => !held_out.has(n));
    if (left.length) gate_log.push({ what: 'hideout_watches_left_out', watches: left.sort() });
  }
  const edits = new Map();
  let log = [...gate_log];
  const marked = {};
  for (const c of cats) {
    marked[c] = 0;
    for (const [table, keys, nw] of _jobs(c, sels[c], tabs, now)) marked[c] += _mark(tabs, table, keys, nw, edits, log, c);
    // turnedInCounts is never written: only untouched (all-zero) entries are marked, so it stays the 0 it was
    const item = { what: c, marked: marked[c] };
    if (BY_CAT[c][2] === 'experimental') item.experimental = true;
    if (!NO_SELECT.includes(c)) {
      const [table, shape] = SHAPES[c];
      item.entry = [shape === 'one' ? 1 : now, DONE, ...(table === 'I' ? [1, 0] : [])];
    }
    log.push(item);
  }
  if (plan !== null) {
    log.push({ what: 'card_sets_left_open', experimental: true,
      teams: plan.map((p) => ({ team: p.team, name: p.name, player: p.player, leftOut: p.leftOut.map((k) => CARD_LABEL.get(k)) })) });
  }

  // the repairs: entries back to (0, 0)
  const unmarked = { styles: 0, collectibles: 0 };
  if (repairs.includes('wyman_shells')) {
    const reset = WYMAN_SHELLS_ALL.filter((k) => _swept(tabs, 'U', k, stamps));
    for (const k of reset) _reset(tabs, 'U', tabs.U.pos.get(k)[0], edits);
    log.push({ what: 'wyman_shells_reset', experimental: true, reset: reset.map(fl.hexid),
      kept: WYMAN_SHELLS_ALL.filter((k) => !reset.includes(k) && _found(tabs, 'U', [k])[0]).map(fl.hexid) });
  }
  if (repairs.includes('hideout_watches')) {
    const fixed = _hideout_watches(tabs, st, stamps).filter((h) => h.swept && !h.taken);
    for (const h of fixed) _reset(tabs, 'U', tabs.U.pos.get(u32(WATCHES[h.watch]))[0], edits);
    unmarked.styles = unmarked.collectibles = fixed.length;
    log.push({ what: 'hideout_watches_reset', experimental: true,
      hideouts: fixed.map((h) => ({ owner: h.owner, name: h.name, watch: h.watch })) });
  }

  let back_log = null, back_items = [];
  if (back_sets !== null) {                            // CARDS BACK: one player per set back to never found
    const rows = _back_rows(b);
    if (rows === null) throw new fl.FeatureError('items_layout');
    const bplan = Object.fromEntries(_back_plan(tabs, stamps, rows).map((x) => [x.team, x]));
    const want = back_sets === 'all' ? CARD_TEAMS.filter((x) => bplan[x].status === 'ready') : back_sets;
    for (const team of want) {
      if (['counted', 'stuck'].includes(bplan[team].status)) {
        throw new fl.FeatureError('card_set_not_offered', `${bplan[team].name}: ${bplan[team].status}`);
      }
    }
    const done = want.filter((x) => bplan[x].status === 'ready').map((x) => bplan[x]);   // 'open': incomplete already, nothing to do
    const reset = done.flatMap((x) => x.keys);
    if (reset.length) {
      const gone = reset.reduce((n, k) => n + _entry(tabs, 'I', tabs.I.pos.get(k)[0])[2], 0);
      for (const k of reset) _reset(tabs, 'I', tabs.I.pos.get(k)[0], edits);
      // the counters a pickup raises, lowered by the foundCounts that go, never below what the cards still found and
      // not bulk-marked add up to
      const resetSet = new Set(reset);
      let kept = 0;
      for (const k of CARDS) {
        if (resetSet.has(k)) continue;
        const e = _entry(tabs, 'I', tabs.I.pos.get(k)[0]);
        if (_card_kind(e, stamps) !== 'bulk') kept += e[2];
      }
      const cur = st.value(NC, 'collectiblecards');
      if (cur === null || st.value(NC, 'collectibles') === null) throw new fl.FeatureError('layout_changed');
      const nw = Math.min(cur, Math.max(kept, cur - gone));
      const back_cards = cur - nw;
      if (back_cards) {
        st.set(NC, 'collectiblecards', nw, 'numcollected.collectiblecards');
        st.set(NC, 'collectibles', Math.max(0, st.value(NC, 'collectibles') - back_cards), 'numcollected.collectibles');
      }
      back_items = reset.map((k) => CARD_ITEM.get(k)).filter((i) => rows.has(i));
      back_log = { what: 'card_sets_back', experimental: true, label: 'Collectible cards put back on the map',
        from: reset.length, to: 0, reset: reset.length,
        sets: done.map((x) => ({ team: x.team, name: x.name, player: x.player, cards: x.keys.map((k) => CARD_LABEL.get(k)), pockets: x.pockets })),
        counterLowered: back_cards, setsCompleted: st.value(...CARD_SETS_DONE),
        cardSetPercent: st.value(TP, 'soldsportscards') };
      log.push(back_log);
    }
  }

  // stats: the two lines that have no counter follow the number of entries newly found (or reset)
  for (const [line, members] of Object.entries(LINE_SETS)) {
    const n = members.reduce((x, c) => x + (marked[c] || 0), 0) - (unmarked[line] || 0);
    if (n) {
      const ln = _line(st, line);
      if (ln.percent === null) throw new fl.FeatureError('layout_changed');
      st.set(TP, checklist.BY_KEY[line].qual, fl.pct32(Math.max(0, ln.value + n), ln.of), LINE_LABELS[line]);
    }
  }
  // extras: the pickups as the game counts them on numcollected.collectibles (PICKUPS); Ahol has no counter
  let picked = {};
  if (cats.includes('extras')) {
    picked = { doubloons: _newly(tabs, edits, 'I', GOLD_DOUBLOONS), meteorites: _newly(tabs, edits, 'I', METEORITES) };
    Object.assign(log.find((x) => x.what === 'extras'), { ahol: _newly(tabs, edits, 'U', AHOL), ...picked });
  }
  const n_coll = (marked.cards || 0) + (marked.watches || 0) + (marked.magazinestyles || 0)
    + Object.values(picked).reduce((x, y) => x + y, 0) - unmarked.collectibles;
  if (n_coll) {
    const cur = st.value(NC, 'collectibles');
    if (cur === null) throw new fl.FeatureError('layout_changed');
    st.set(NC, 'collectibles', Math.max(0, cur + n_coll), 'numcollected.collectibles');
  }
  if (marked.cards) {
    const cur = st.value(NC, 'collectiblecards');
    if (cur === null) throw new fl.FeatureError('layout_changed');
    st.set(NC, 'collectiblecards', cur + marked.cards, 'numcollected.collectiblecards');
    const qf = _q(edits, 'I', K_FLAGS);
    const left = CARDS.flatMap((k) => tabs.I.pos.get(k)).filter((i) => !FOUND.includes(_entry(tabs, 'I', i)[1]) && !qf.has(i));
    if (!left.length) st.set(TP, 'soldsportscards', fl.pct32(15, 15), 'Collectible card sets, part of 100% completion');
    else log.push({ what: 'card_set_percent_unchanged', cardsStillUnfound: left.length });
    if (!give) log.push({ what: 'card_items_not_added', cards: marked.cards });
  }
  if (cats.includes('cards') && !marked.cards && _all_found(tabs, edits, 'I', CARDS)) {
    st.set(TP, 'soldsportscards', fl.pct32(15, 15), 'Collectible card sets, part of 100% completion');   // all found already
  }
  if (marked.watches) log.push({ what: 'watch_items_not_added', watches: marked.watches });
  if (marked.magazinestyles) log.push({ what: 'store_unlocks_not_verified', styles: marked.magazinestyles });
  if (marked.flamingos !== undefined) log.push({ what: 'flamingo_percent_not_written', note: 'percentage rows 66d7b9dd/69ed6abb not identified' });

  // the experimental sweeps: lines with no counter follow the state of the tables, as in the 100% saves
  const put = (base, qual, v, label) => { if (!st.set(base, qual, v, label)) throw new fl.FeatureError('layout_changed'); };
  if (cats.includes('scantargets') && _all_found(tabs, edits, 'U', SCAN146)) {
    for (const line of ['waink', 'underwater']) put(TP, checklist.BY_KEY[line].qual, 100.0, 'WAiNK and underwater, part of 100% completion');
  }
  const unnamed = _unnamed_unique(tabs);
  if (cats.includes('unidentified') && _all_found(tabs, edits, 'U', unnamed)) {
    // the magazines, books and comics and the styles that no key names are among the unnamed keys: with the named ones
    // all found, both lines are complete
    if (_all_found(tabs, edits, 'U', [...MAGAZINES.values(), ...MAGAZINE_UNNAMED.values(), ...BOOKSWAPS.values()])) {
      put(TP, 'booksandmagazines', 100.0, LINE_LABELS.magazines);
    }
    if (_all_found(tabs, edits, 'U', [...Object.values(WATCHES), ...MAGSTYLES.values()])) put(TP, 'styles', 100.0, LINE_LABELS.styles);
  }
  if ((cats.includes('flamingos') || cats.includes('unidentified')) && _all_found(tabs, edits, 'U', [...FLAMINGOS.values()])
      && _all_found(tabs, edits, 'U', unnamed)) {
    for (const row of [0x66d7b9dd, 0x69ed6abb]) put(TP, row, 100.0, 'Cocaine flamingos / unique playlists, part of 100% completion');
    log = log.filter((x) => x.what !== 'flamingo_percent_not_written');
  }
  if (cats.includes('kenton') && _all_found(tabs, edits, 'U', KENTON_TREASURES) && _all_found(tabs, edits, 'I', DOUBLOONS_OCIO)) {
    if ((st.value(...KENTON_SETS) || 0) < 6) put(KENTON_SETS[0], KENTON_SETS[1], 6, 'Kenton sets completed');
    put(TP, 'soldkentontreasures', 100.0, 'Kenton sets, part of 100% completion');
    log.push({ what: 'kenton_payment_not_written', note: 'lifetimemoneyearned.soldkentontreasures stays as it is' });
  }

  if (edits.size) s.set_text(SEC, _write(t, tabs, edits));
  if (checklist.refresh_overall(st) === null) throw new fl.FeatureError('layout_changed');
  const [txt, slog] = st.apply();
  let out;
  if (edits.size || slog.length) {
    s.set_text(fl.STATS, txt);
    out = s.build();
    log = [...log, ...slog];
  } else {
    out = b;
    log = [];
  }
  // the Ahol map category follows the table after the edit, also when no piece was new
  if (cats.includes('extras') && _all_found(tabs, edits, 'U', AHOL)
      && discovery.writable_collectible(discovery.collectible_state(out, AHOL_MAP), AHOL_MAP)) {
    let mlog;
    [out, mlog] = discovery.complete_collectible(out, [AHOL_MAP]);
    log = [...log, ...mlog];
  }
  if (back_items.length) {                             // CARDS BACK: the cards' pocket rows out, then none may be left
    let gone_rows;
    [out, gone_rows] = items.drop_pocket_rows(out, back_items);
    if (items.held_items(out, back_items).size) throw new fl.FeatureError('verify_failed');
    back_log.itemsTakenOut = Object.fromEntries(Object.entries(gone_rows).map(([w, v]) => [w, v.length]));
  }
  if (give) {                                          // CARD ITEMS: last, on the save as written above
    let glog;
    [out, glog] = _give_cards(out, tabs, edits, who);
    log = [...log, ...glog];
  }
  return [out, log];
}
