// Port of NotHGM/save-garage engine/gangs.py (GPL-3.0, with the additional terms in NOTICE): gang operations, the 100%
// checklist line 'GANG OPERATIONS CLEARED x / 39' and the PROGRESS / GANGS pages. read() maps every operation (what is
// done, what is left, which ones the clear offers). apply()'s counter_only only sets the counter and the percentage (an
// experiment, as the 100% saves show); clear_found is the experimental 'Clear gang operations already found' (pull
// request #128 by NexusRisen, tested on a PS5 by him): an operation the game has registered and the player has found,
// with nothing seen there left to take, cleared in all three places (stats, Enterprises dee848ca, the Discovery map
// flags 940e954d). See gangs.py for the evidence (WHERE IT LIVES, WHY NOT EDITABLE, THE SAFE SUBSET, WHICH 39 COUNT).
import { isDeepStrictEqual } from 'node:util';
import * as checklist from './checklist.mjs';
import * as collectibles2 from './collectibles2.mjs';
import * as fl from './featurelib.mjs';
import * as hideoutwatches from './hideoutwatches.mjs';
import { loads, u32 } from './py.mjs';

export const FEATURE = 'gangs';
export const SEC_ENTERPRISES = 0xdee848ca;
export const SEC_DISCOVERY = 0x940e954d;
export const OF = 39;
export const STORY = 'story000';
export const K_DATA = fl.key('Data'), K_GANGS = fl.key('GangsData'), K_ID = fl.key('Id'), K_STATUS = fl.key('Status');
export const K_TASKS = fl.key('Tasks'), K_TASK_RESOLVED = fl.key('IsResolved'), K_TASK_PROGRESS = fl.key('Progress'), K_TIP = fl.key('TipId');
export const K_KNOWN = fl.key('IsKnown');
export const K_DISCOVERED = fl.key('Discovered'), K_CATS = '$0x713b0597', K_NAME = fl.key('Name'), K_BITS = fl.key('Discovered');
export const K_FLAGSTATE = fl.key('FlagState'), K_STATEFLAGS = fl.key('StateFlags');
export const K_ROBBED = fl.key('RobbedTimestamp'), K_RECOVERY = fl.key('RecoveryTimestamp');

export const ST_TIP = 0x04, ST_DISCOVERED = 0x10, ST_HIT = 0x80, ST_CLEARED = 0x800;
export const FS_CLEARED = 0x80, FS_TIP = 0x100, FS_DISCOVERED = 0x200;

// key, stats qualifier, name on the GANGS page / in the game text, Discovery map category
export const GANGS = [
  ['kingfishers', fl.joaat('kingfishers'), 'Kingfishers', fl.joaat('kingfishers')],
  ['koltandassociates', fl.joaat('koltandassociates'), 'Kolt & Associates', fl.joaat('koltandassociates')],
  ['finalchapter', fl.joaat('finalchapter'), 'Final Chapter', fl.joaat('finalchapter')],
  ['san4san', fl.joaat('san4san'), 'San4San', fl.joaat('san4san')],
  ['guardiabrothers', fl.joaat('guardiabrothers'), 'Guardia Brothers', fl.joaat('guardiabrothers')],
  ['lapolillanegra', fl.joaat('lapolillanegra'), 'La Polilla Negra', fl.joaat('lapolillanegra')],
  ['m7', 0x9386ea4c, 'M7', 0x9386ea4c],
  ['ptty', 0x0f9c45d3, 'PTT Youngin$', 0x0f9c45d3],
  ['criminal', fl.joaat('criminal'), 'Other criminals', fl.joaat('othercriminals')],
];
export const FRONTS_CATEGORY = fl.joaat('fronts');
export const ALL = fl.joaat('allgangs');
// Map category sizes ($bits) seen in this console's saves, for saves where a category has no record yet
export const CATEGORY_SIZES = new Map([[fl.joaat('kingfishers'), 3], [fl.joaat('koltandassociates'), 5], [fl.joaat('finalchapter'), 4],
  [fl.joaat('san4san'), 4], [fl.joaat('guardiabrothers'), 3], [fl.joaat('lapolillanegra'), 2], [0x9386ea4c, 2],
  [0x0f9c45d3, 3], [fl.joaat('othercriminals'), 10], [FRONTS_CATEGORY, 5]]);

// owner name (stats), gang key or null, kind, label, hint from the game text (null when no description matched)
export const LOCATIONS = [
  ['compoundkingfishersbreedingcamp', 'kingfishers', 'compound', 'Breeding Camp', 'lakeside RV park (Sunrise RV Park) on Cottonmouth Lake'],
  ['compoundkingfishersfishingshacks', 'kingfishers', 'compound', 'Fishing Shacks', 'island shacks receiving cocaine by seaplane'],
  ['compoundkingfishersseedymotel', 'kingfishers', 'compound', 'Seedy Motel', 'dilapidated motel on the edge of the wildlife preserve (Pelican Valley)'],
  ['compoundkingfishersstilthouse', 'kingfishers', 'compound', 'Stilt House', null],
  ['compoundkoltabandonedhotel', 'koltandassociates', 'compound', 'Abandoned Hotel', 'derelict hotel in Port Gellhorn'],
  ['compoundkoltandassociatesdocks', 'koltandassociates', 'compound', 'Docks', 'docks in Port Gellhorn'],
  ['compoundkoltbowlingalley', 'koltandassociates', 'compound', 'Bowling Alley', 'abandoned Kingpin Bowling alley'],
  ['compoundkoltstashhouse', 'koltandassociates', 'compound', 'Stash House', 'small house in Port Gellhorn'],
  ['compoundkoltworkvangarage', 'koltandassociates', 'compound', 'Work Van Garage', 'June Warehouse, where the pill vans are kept (Port Gellhorn)'],
  [0xe6902700, null, 'compound', 'Unnamed location', null],
  ['compoundfinalchaptercarwash', 'finalchapter', 'compound', 'Car Wash', "Hog Stars garage behind Big Joe's Car Wash, Ambrosia"],
  ['compoundfinalchapterclubhouse', 'finalchapter', 'compound', 'Clubhouse', 'large compound beyond a vehicle graveyard'],
  ['compoundfinalchaptermethfacility', 'finalchapter', 'compound', 'Meth Facility', 'rural meth facility near Bellville'],
  ['frontfinalchapterbikerbar', 'finalchapter', 'front', 'Biker Bar (front)', 'biker bar near Ambrosia / Lake Leonida'],
  ['compoundsan4sandrughouse', 'san4san', 'compound', 'Drug House', 'house in La Perle'],
  ['compoundsan4sanimportgarage', 'san4san', 'compound', 'Import Garage', 'old auto body shop in La Perle'],
  ['compoundsan4sanrecordingstudio', 'san4san', 'compound', 'Recording Studio', 'run-down recording studio in Stockyard'],
  ['compoundsan4santowerblock', 'san4san', 'compound', 'Tower Block', 'apartment complex in Rockridge'],
  ['frontsan4sanrareshoes', 'san4san', 'front', 'Rare Shoes (front)', null],
  ['compoundguardiabrothersboatyard', 'guardiabrothers', 'compound', 'Boatyard', 'boatyard on Northbrook Drive, Little Cuba'],
  ['compoundguardiabrothersdistributioncenter', 'guardiabrothers', 'compound', 'Distribution Center', 'Saber Shipping yard / industrial facility in Balsero'],
  ['compoundguardiabrothersstagingpoint', 'guardiabrothers', 'compound', 'Staging Point', 'run-down building in Little Cuba'],
  ['compoundlapolillanegrafishwarehouse', 'lapolillanegra', 'compound', 'Fish Warehouse', null],
  ['compoundlapolillanegrasafehouse', 'lapolillanegra', 'compound', 'Safe House', 'secluded, heavily fortified compound'],
  ['compoundm7junkyard', 'm7', 'compound', 'Junkyard', 'Nova Auto junkyard on the edge of Hamlet'],
  ['compoundm7weedgrow', 'm7', 'compound', 'Weed Grow', 'hydroponic tents in the woods outside Millport'],
  ['compoundpttyabandonedcommunitycenter', 'ptty', 'compound', 'Abandoned Community Center', 'Kamar Devon community center, Southside'],
  ['compoundpttyhouselockup', 'ptty', 'compound', 'House Lockup', null],
  ['compoundpttyillegalgoodsstore', 'ptty', 'compound', 'Illegal Goods Store', null],
  ['compoundcriminalcartheftring', 'criminal', 'compound', 'Car Theft Ring', null],
  ['compoundcriminaldrugkingpin', 'criminal', 'compound', 'Drug Kingpin', null],
  ['compoundcriminalecstasygarage', 'criminal', 'compound', 'Ecstasy Garage', 'ecstasy lab behind a garage door in Ocean Beach'],
  ['compoundcriminalgraffitilab', 'criminal', 'compound', 'Graffiti Lab', null],
  ['compoundcriminalindustrialweedgrow', 'criminal', 'compound', 'Industrial Weed Grow', 'factory in North Mariana County'],
  ['compoundcriminalmushroomgrow', 'criminal', 'compound', 'Mushroom Grow', 'remote farm in Frogswater'],
  ['compoundcriminalnarcoboatrunner', 'criminal', 'compound', 'Narco Boat Runner', null],
  ['compoundcriminalvehiclechopshop', 'criminal', 'compound', 'Vehicle Chop Shop', 'chop shop in a towing lot in Salton'],
  ['compoundcriminalweaponsexport', 'criminal', 'compound', 'Weapons Export', 'secure storage compound in Balsero'],
  ['frontcriminalcigarimport', 'criminal', 'front', 'Cigar Import (front)', 'back room of a liquor store in La Perle'],
  ['frontcriminalexoticanimals', 'criminal', 'front', 'Exotic Animals (front)', 'liquor store in Key Lento'],
  ['frontcriminalgasstationmeth', 'criminal', 'front', 'Gas Station Meth (front)', 'gas station in Emerald Springs'],
  [0x7fc09fac, 'criminal', 'front', 'Barbershop Drugs (front)', 'the game text has a "Barbershop Weed Front"'],
  ['bankdruthers', null, 'bank', 'Bank (Druthers)', null],
  ['bankfleecavcia', null, 'bank', 'Bank (Fleeca VCIA)', null],
];
export const CRACKED = new Map([[0x7fc09fac, ['frontcriminalbarbershopdrugs', 'confirmed']]]);
// operations per gang on the GANGS pages (PowerPyx's 39; they sum to the checklist's 39)
export const TOTALS = { kingfishers: 3, koltandassociates: 5, m7: 2, lapolillanegra: 2, finalchapter: 4, san4san: 5, ptty: 2,
  guardiabrothers: 3, criminal: 13 };
// owner -> [number in the game's menu order as PowerPyx lists it, name on the map], for the 39 that count
export const MAP_NAMES = new Map([
  ['compoundkingfishersfishingshacks', [1, 'Fishing Shacks']], ['compoundkingfishersbreedingcamp', [2, 'Sunrise RV Park']],
  ['compoundkingfishersseedymotel', [3, 'Manatee Motel']], ['compoundkoltbowlingalley', [4, 'Kingpin Bowling']],
  ['compoundkoltworkvangarage', [5, 'June Warehouse']], ['compoundkoltabandonedhotel', [6, 'La Cascara Motel']],
  ['compoundkoltandassociatesdocks', [7, 'Brooks Boatworks']], ['compoundkoltstashhouse', [8, 'Stash House']],
  ['compoundm7junkyard', [9, 'M7 Compound']], ['compoundm7weedgrow', [10, 'Weed Grow']],
  ['compoundlapolillanegrafishwarehouse', [11, 'Palmer Fishing Warehouse']], ['compoundlapolillanegrasafehouse', [12, 'Watson Bay Safehouse']],
  ['compoundfinalchaptermethfacility', [13, 'Farm Fix Meth Lab']], ['frontfinalchapterbikerbar', [14, 'Biker Hideout']],
  ['compoundfinalchaptercarwash', [15, 'Hog Stars Garage']], ['compoundfinalchapterclubhouse', [16, 'Irons Building Supply']],
  ['compoundsan4sanrecordingstudio', [17, 'Sound4Sound Studio']], ['compoundsan4sandrughouse', [18, 'La Perle Trap House']],
  ['frontsan4sanrareshoes', [19, 'Illegal Sneaker Trade']], ['compoundsan4sanimportgarage', [20, "JanJak's Garage"]],
  ['compoundsan4santowerblock', [21, 'Parlor Apartments']], ['compoundpttyhouselockup', [22, 'Southside Trap House']],
  ['compoundpttyabandonedcommunitycenter', [23, 'Kamar Devon Community Center']], ['compoundguardiabrothersboatyard', [24, 'Saber Shipping Yard']],
  ['compoundguardiabrothersstagingpoint', [25, 'Casa Guardia']], ['compoundguardiabrothersdistributioncenter', [26, 'Saber Shipping Facility']],
  ['frontcriminalexoticanimals', [27, 'Exotic Animals Front']], ['compoundcriminalgraffitilab', [28, 'Mill Station Radar Base']],
  ['compoundcriminalindustrialweedgrow', [29, 'Industrial Weed Grow']], ['compoundcriminalvehiclechopshop', [30, 'Slator Towing Inc']],
  ['compoundcriminalweaponsexport', [31, 'Leonida Carrier Warehouse']], ['frontcriminalcigarimport', [32, 'Cigar Import Front']],
  ['compoundcriminalcartheftring', [33, 'Chatfield Storage & Logistics']], ['compoundcriminalecstasygarage', [34, 'Ocean Beach Lab']],
  ['compoundcriminaldrugkingpin', [35, 'Vespucci Mansion']], ['frontcriminalgasstationmeth', [36, 'Gas Station Meth Front']],
  ['compoundcriminalmushroomgrow', [37, 'Walker Farm']], [0x7fc09fac, [38, 'Backroom Weed Front']],
  ['compoundcriminalnarcoboatrunner', [39, 'Carter Mining Boathouse']],
]);
// the five stats owners that are not among the 39: [name to show, why]
export const NOT_COUNTED = new Map([
  ['compoundkingfishersstilthouse', ['Kingfishers Stilt House', 'Not one of the 39: no description in the game text, probably cut.']],
  [0xe6902700, ['Unnamed location', 'Not one of the 39: no name in the game text.']],
  ['compoundpttyillegalgoodsstore', ['Illegal Goods Store', 'Not one of the 39: Ultimate Edition bonus, not needed for 100%.']],
  ['bankdruthers', ['Bank (Druthers)', 'Not a gang operation.']],
  ['bankfleecavcia', ['Bank (Fleeca VCIA)', 'Not a gang operation.']],
]);
export const _owner = (x) => (typeof x === 'number' ? x : fl.joaat(x));
export const _MAP = new Map([...MAP_NAMES].map(([k, v]) => [_owner(k), v]));
export const _NOT = new Map([...NOT_COUNTED].map(([k, v]) => [_owner(k), v]));

export const SLOTS = [0x1a4b1e08, 0x28c1baf5, 0x76fb5767, 0x8544f3fa];
export const B_SLOT_TAKEN = 0x0e3a164e, B_SLOT_ITEM = 0x6112a557;
export const ITEM_LABELS = new Map([[0x6a3946ae, 'Crowex Watch'], [0x0368ccbe, 'Crowex Watch'], [0x15c91700, 'Custom weapon'], [0x06986915, 'Custom vehicle'],
  [0xe5b9646b, 'Unique Variant'], [0xc8134591, 'Office Safe'], [0x3825210a, 'Safe'], [0x15475845, 'Safe'], [0x4397cd0d, 'Safe'],
  [0x83e256d7, 'Locked Safe'], [0x5a21ff87, 'Closet Safe'], [0x128d726e, 'Upstairs Safe'],
  // 1.50.0 (issue #116): the other labels the issue's save holds, from the game text (table 0898)
  [0xb0f0574a, 'Crowex Watch'], [0x9654ebf3, 'Crowex Watch'], [0xcf04c5b9, 'Blanc & Giroux Watch'], [0xb92fdddb, 'Novak Watch'],
  [0x39929752, 'Office Safe'], [0x691bceb2, 'Office Safe'], [0x81ea3213, 'Office Safe'], [0xf01ba75c, 'Office Safe'],
  [0x14992ded, 'Office Safe'], [0x6cec4ead, 'Office Safe'], [0xaf92fd7c, 'Dock Warehouse Safe'],
  [0xa39646d3, 'Lieutenant Room Safe'], [0x03e1b604, 'Warehouse Safe'], [0xb394172f, 'Garage Safe'],
  [0x4f219949, 'Locked Safe'], [0x216552c8, 'Locked Safe'], [0x214f74f7, 'Unique Truck'], [0xf9b9ccb4, 'Custom vehicle'],
  [0x883fe265, 'Unique Variant'],
  // 1.51.0 (issue #116): the other watch labels in the game text (table 0898), Watson Bay Safehouse's among them
  [0x415c4713, 'Blanc & Giroux Watch'], [0xee789964, 'Blanc & Giroux Watch'], [0xf68c21a0, 'Crowex Watch'],
  [0x7966aa6a, 'Novak Watch']]);
export const PER_GANG = [['discovered', 'ganglocationsdiscovered'], ['cleared', 'ganglocationscleared'], ['goodsStolen', 'valuestolen'],
  ['encounters', 'uniqueencounters'], ['membersKilled', 'kills'], ['hits', 'successfulhits'],
  ['uniqueHits', 'uniquehits'], ['itemsFound', 'uniqueitemsfound']];

export const _hash = (v) => (v !== null && typeof v === 'object' ? parseInt(v.$data, 16) >>> 0 : u32(v));

const popcount = (w) => { let n = 0; for (let x = w >>> 0; x; x >>>= 1) n += x & 1; return n; };
export function _bits(rec) {
  const d = rec[K_BITS];
  const words = (d.$data || []).map((w) => parseInt(w, 16));
  return [words.reduce((s, w) => s + popcount(w), 0), d.$bits];
}

export function _state(cleared, looted, discovered, tipped, registered) {
  if (cleared) return 'cleared';
  if (looted) return 'partly looted, valuables left';
  if (discovered) return 'discovered';
  if (tipped) return 'tip on the map';
  if (registered) return 'registered by the game, not discovered';
  return 'not found yet';
}

// Whether an Enterprises record's hit bit (0x80) agrees with the location's successfulhits stat (a location cleared in
// all three places may have no hit counted; 1.55.0: an uncleared location the game robbed and set recovering drops the
// bit and keeps successfulhits, which is in step too)
export function hit_in_step(rec, hits, cleared) {
  return (rec.hit === !!hits || (rec.hit && rec.cleared && !!cleared)
    || (!!hits && !rec.hit && !rec.cleared && !cleared && !!rec.recovering));
}

export const CLEAR_TESTED = 'NexusRisen, PS5, Dec 2026 (pull request #128): the save loads, the three places stay in step, and a '
  + 'second write changes nothing. Not tested: the map icons, rewards and trophies.';
export const TS_DISCOVERED = 0x10, TS_CLEARED = 0x800;
export const ST_CLEAR_SET = 0x8ba;              // what every game-written cleared record holds besides its tip bit (0x8ba / 0x8be)
export const ST_TRANSIENT = 0x400;              // only in the save right after a change; settled saves never keep it on a clear
export const ST_UNSEEN_CLEARED = 0x200;         // never on a cleared record (only on #116's robbed and recovering one): dropped
export const FS_TRANSIENT = 0xc00;              // the same for the map flags (0x780 -> 0x380)
export const K_TASKS_UNLOCKED = fl.key('TasksUnlocked');
export const WATCH_LABELS = ['Crowex Watch', 'Blanc & Giroux Watch', 'Novak Watch'];

// Why 'Clear gang operations already found' can't clear this location, or null (THE SAFE SUBSET)
export function _clear_why(counted, cleared, discovered, rec, e, f, sync, slots) {
  if (cleared) return 'cleared';
  if (!counted) return 'not_counted';
  if (e == null) return 'no_record';
  if (!(discovered && rec.discovered && e[K_TASKS_UNLOCKED] === true && f != null && (f & FS_DISCOVERED))) return 'not_found';
  if (!sync) return 'out_of_step';
  if (slots.some((sl) => sl.item && !sl.taken)) return 'items_left';
  return null;
}

// The hideouts (stats owner names) whose luxury-watch collectible key (collectibles2 HIDEOUT_WATCHES) is marked found,
// or an empty set when that section can't be read
function _watch_keys_found_save(b) {
  const c2 = collectibles2;
  try {
    const tabs = c2._tables(new fl.Save(b).text(c2.SEC));
    const out = new Set();
    for (const [owner, w] of c2.HIDEOUT_WATCHES) {
      const ps = tabs.U.pos.get(u32(c2.WATCHES[w]));
      if (ps && [c2.DONE, c2.RETURNED].includes(c2._entry(tabs, 'U', ps[0])[1])) out.add(owner);
    }
    return out;
  } catch { return new Set(); }
}

// replaceable for tests, as unittest's mock.patch.object(G, '_watch_keys_found', ...): _patch returns the undo
export let _watch_keys_found = _watch_keys_found_save;
export function _patch(vals) {
  const old = {};
  for (const [k, v] of Object.entries(vals)) {
    if (k === '_watch_keys_found') { old[k] = _watch_keys_found; _watch_keys_found = v; } else throw new Error(`gangs._patch: ${k}`);
  }
  return () => { _patch(old); };
}

// Locations held back only by a luxury watch seen and not taken whose garment the character already owns (issue #116;
// 1.52.1 an unmapped one whose brand both characters own; 1.55.0 one whose watch key is already marked found):
// offered, and the clear takes the watch the way the pickup records it. Map owner -> [[slot], basis].
export function _watch116(b, locations) {
  const stuck = locations.filter((x) => x.clearWhy === 'items_left'
    && x.items.filter((sl) => sl.item).every((sl) => sl.taken || WATCH_LABELS.includes(sl.item)));
  if (!stuck.length) return new Map();
  const hw = hideoutwatches;
  let owned;
  try { [owned] = hw._owned(b); } catch { owned = null; }
  const keys = _watch_keys_found(b);
  const out = new Map();
  for (const x of stuck) {
    const left = x.items.filter((sl) => sl.item && !sl.taken);
    const slots = left.map((sl) => sl.slot);
    if (!left.length) continue;
    if (owned !== null && hw.LOCATION_GARMENT[x.owner]) {
      const [who, name] = hw.LOCATION_GARMENT[x.owner];
      if ((owned[who] || new Set()).has(hw.J(name))) { out.set(x.owner, [slots, 'known']); continue; }
    }
    const brands = new Set(left.map((sl) => hw.BRANDS[sl.item] ?? null));
    if (owned !== null && !hw.LOCATION_GARMENT[x.owner] && !brands.has(null) && [...brands].every((br) => hw.brand_owned(owned, br))) {
      out.set(x.owner, [slots, 'brand']);
    } else if (left.length === 1 && keys.has(x.owner)) {
      out.set(x.owner, [slots, 'key']);
    }
  }
  return out;
}

const truthy = (v) => !!v && v !== 0n;

export function read(b) {
  const s = new fl.Save(b);
  const st = new fl.Stats(s.text(fl.STATS));
  const ent = fl.payload(s.text(SEC_ENTERPRISES), SEC_ENTERPRISES);
  const data = new Map(ent[K_DATA].map((e) => [u32(e[K_ID]), e]));
  const known = new Map(ent[K_GANGS].map((e) => [u32(e[K_ID]), !!e[K_KNOWN]]));
  const dis = fl.payload(s.text(SEC_DISCOVERY), SEC_DISCOVERY);
  const done_cats = new Set(dis[K_DISCOVERED].map(_hash));
  const cats = new Map(dis[K_CATS].map((r) => [_hash(r[K_NAME]), r]));
  const flags = new Map(dis[K_FLAGSTATE].map((e) => [_hash(e[K_NAME]), e[K_STATEFLAGS]]));
  const stat = (base, qual = 0, owner = STORY) => st.value(base, qual, owner);

  const locations = [], sums = {};
  let in_sync = true;
  for (let [name, gang, kind, label, hint] of LOCATIONS) {
    const o = _owner(name);
    const own = typeof name === 'string' ? name : (CRACKED.has(o) ? CRACKED.get(o)[0] : fl.hexid(o));
    const counted = _MAP.has(o);
    let order, map_name, why;
    if (counted) {
      [order, map_name] = _MAP.get(o);
      why = null;
    } else {
      order = null;
      [map_name, why] = _NOT.get(o);
      hint = why + (hint ? ' ' + hint : '');
    }
    const discovered = stat('ganglocationdiscovered', 0, o), cleared = stat('ganglocationcleared', 0, o);
    const hits = stat('successfulhits', 0, o), items = stat('uniqueitemsfound', 0, o);
    if (discovered === null || cleared === null) throw new fl.FeatureError('layout_changed');
    const slots = [];
    for (const q of SLOTS) {
      const taken = stat(B_SLOT_TAKEN, q, o), item = stat(B_SLOT_ITEM, q, o);
      if (taken || item) slots.push({ slot: fl.hexid(q), item: item ? (ITEM_LABELS.get(u32(item)) ?? fl.hexid(item)) : null, taken: !!taken });
    }
    const e = data.get(o) ?? null;
    const f = flags.has(o) ? flags.get(o) : null;
    const status = e ? e[K_STATUS] : null;
    const tipped = !!((status || 0) & ST_TIP) || !!((f || 0) & FS_TIP);
    let rec = null;
    if (e) {
      const tasks = e[K_TASKS] || [];
      rec = { status, discovered: !!(status & ST_DISCOVERED), hit: !!(status & ST_HIT),
        cleared: !!(status & ST_CLEARED), tip: !!(status & ST_TIP),
        recovering: truthy(e[K_ROBBED]) && truthy(e[K_RECOVERY]),
        tasks: { resolved: tasks.filter((t) => t[K_TASK_RESOLVED]).length, of: tasks.length } };
    }
    let sync = (rec === null && !(discovered || cleared || hits)) || (
      rec !== null && rec.discovered === !!discovered && rec.cleared === !!cleared && hit_in_step(rec, hits, cleared));
    if (f !== null) sync = sync && !!(f & FS_DISCOVERED) === !!discovered && !!(f & FS_CLEARED) === !!cleared;
    in_sync = in_sync && sync;
    const why_not = _clear_why(counted, cleared, discovered, rec, e, f, sync, slots);
    locations.push({ id: fl.hexid(o), owner: own,
      nameConfidence: CRACKED.has(o) ? CRACKED.get(o)[1] : (typeof name === 'string' ? 'known' : 'unknown'),
      gang, kind, label: map_name, mapName: counted ? map_name : null,
      operation: label, counted, countedWhy: why, menuOrder: order, hint,
      state: _state(cleared, hits || items, discovered, tipped, e !== null),
      discovered: !!discovered, cleared: !!cleared, hits, itemsFound: items,
      items: slots, enterprise: rec, mapFlags: f === null ? null : '0x' + f.toString(16), inSync: sync,
      canClear: why_not === null, clearWhy: why_not });
    if (gang) {
      const g = (sums[gang] ??= { discovered: 0, cleared: 0, hits: 0, itemsFound: 0, uniqueHits: 0 });
      g.discovered += Number(!!discovered);
      g.cleared += Number(!!cleared);
      g.hits += hits;
      g.itemsFound += items;
      g.uniqueHits += Number(!!hits);
    }
  }

  for (const [o, [slots_left, basis]] of _watch116(b, locations)) {
    const x = locations.find((y) => y.owner === o);
    Object.assign(x, { canClear: true, clearWhy: null, watch116: slots_left, watch116Basis: basis });
  }
  const gangs = [];
  for (const [key, q, display, cat] of GANGS) {
    const counters = Object.fromEntries(PER_GANG.map(([k, base]) => [k, stat(base, q)]));
    let category;
    if (cats.has(cat)) {
      const [n, size] = _bits(cats.get(cat));
      category = { known: n, size, complete: false };
    } else if (done_cats.has(cat)) {
      category = { known: null, size: null, complete: true };
    } else {
      category = { known: 0, size: null, complete: false };
    }
    const mine = locations.filter((x) => x.gang === key);
    const sm = sums[key] || {};
    if (category.size === null) category.sizeSeenElsewhere = CATEGORY_SIZES.get(cat) ?? null;
    gangs.push({ key, name: display, qualifier: fl.hexid(q), known: known.has(q) ? known.get(q) : null,
      counters, mapCategory: category,
      page: { 'OPERATIONS DISCOVERED': counters.discovered, 'OPERATIONS CLEARED': counters.cleared,
        of: TOTALS[key], ofSource: "the guide's 39 (PowerPyx; Kingfishers 3 seen on screen)",
        'OPERATION GOODS STOLEN': counters.goodsStolen,
        ENCOUNTERS: counters.encounters, 'MEMBERS KILLED': counters.membersKilled },
      countersMatchLocations: ['discovered', 'cleared', 'hits', 'itemsFound', 'uniqueHits'].every((k) => counters[k] === (sm[k] ?? 0)),
      locations: mine.filter((x) => x.counted).map((x) => x.owner),
      notCounted: mine.filter((x) => !x.counted).map((x) => x.owner),
      left: mine.filter((x) => x.counted && !x.cleared).map((x) => ({ label: x.label, state: x.state, hint: x.hint })) });
  }
  const fronts = { known: 0, size: CATEGORY_SIZES.get(FRONTS_CATEGORY), complete: done_cats.has(FRONTS_CATEGORY) };
  if (cats.has(FRONTS_CATEGORY)) [fronts.known, fronts.size] = _bits(cats.get(FRONTS_CATEGORY));

  const total = Object.fromEntries(PER_GANG.map(([k, base]) => [k, stat(base, ALL)]));
  const all_sum = Object.fromEntries(['discovered', 'cleared', 'hits', 'itemsFound', 'uniqueHits']
    .map((k) => [k, Object.values(sums).reduce((n, g) => n + (g[k] ?? 0), 0)]));
  const cleared = total.cleared;
  const pct = stat('totalprogressmade', 'allgangs');
  const expected = fl.pct32(cleared || 0, OF);
  const sorted = [...locations].sort((a, z) => (Number(!a.counted) - Number(!z.counted)) || ((a.menuOrder || 0) - (z.menuOrder || 0)));
  return { feature: FEATURE,
    checklist: { label: 'GANG OPERATIONS CLEARED', value: cleared, of: OF, shown: Math.min(cleared || 0, OF),
      percent: pct, percentExpected: expected,
      percentConsistent: pct !== null && Math.abs(pct - expected) <= Math.max(2e-6, Math.abs(pct) * 2e-7), weight: 3 },
    allGangs: { ...total, hitTogether: stat('successfulhits', ALL, 'withpartner'),
      countersMatchLocations: Object.keys(all_sum).every((k) => total[k] === all_sum[k]) },
    gangs,
    frontsCategory: fronts,
    locations: sorted,
    counted: { operations: locations.filter((x) => x.counted).length,
      cleared: locations.filter((x) => x.counted && x.cleared).length,
      notCounted: locations.filter((x) => !x.counted).map((x) => ({ id: x.id, label: x.label, why: x.countedWhy, cleared: x.cleared })) },
    sectionsInSync: in_sync,
    left: OF - Math.min(cleared || 0, OF),
    editable: false,
    risk: 'not offered',
    clearFound: { risk: 'experimental', tested: CLEAR_TESTED,
      offered: locations.filter((x) => x.canClear).map((x) => x.id) },
    why: ['A clear is written in three places (stats, Enterprises, the map), and they agree in every game-written save.',
      '23 of 44 locations have no Enterprises record; their tip, tasks and unique items are not in the save.',
      'The unique items (custom weapons, vehicles, watches, safe cash) would never be given, and a later real '
      + 'clear would count the location again.'],
    notes: ['Each gang page reads its stats counters; the "of" total is the gang\'s number of operations among the 39 '
      + '(PowerPyx: Kingfishers 3, Kolt 5, M7 2, La Polilla Negra 2, Final Chapter 4, San4San 5, PTT 2, Guardia 3, '
      + 'Other criminals 13). Kingfishers 3 is on screen at 67.5%.',
    'Locations are listed in the game\'s menu order under their map names; the five stats owners that are '
      + 'not among the 39 come last, with the reason in their hint.',
    'Hints are from the game\'s own descriptions, matched by place words; check them in game.'] };
}

const splice = (t, edits) => {
  for (const [a, z, tok] of [...edits].sort((x, y) => y[0] - x[0])) t = t.slice(0, a) + tok + t.slice(z);
  return t;
};

// 'Clear gang operations already found' (THE SAFE SUBSET): -> [new bytes, log]
export function _clear_found(b, want) {
  const r = read(b);
  const offered = new Map(r.locations.filter((x) => x.canClear).map((x) => [x.id, x]));
  let ids;
  if (want === 'all') {
    ids = [...offered.keys()].sort();
  } else {
    if (!Array.isArray(want) || !want.every((x) => typeof x === 'string')) throw new fl.FeatureError('bad_request');
    ids = [...new Set(want.map((x) => { x = x.toLowerCase(); return x.startsWith('0x') ? x.slice(2) : x; }))];
    const known = new Map(r.locations.map((x) => [x.id, x]));
    for (const i of ids) {
      if (!offered.has(i)) {
        const x = known.get(i);
        if (x !== undefined && x.cleared) continue;                    // cleared meanwhile: nothing to do
        throw new fl.FeatureError('gang_not_offered', (x ? x.label : i) + (x ? ': ' + x.clearWhy : ''));
      }
    }
    ids = ids.filter((i) => offered.has(i));
  }
  if (!ids.length) return [b, []];
  const todo = new Map(ids.map((i) => [parseInt(i, 16), offered.get(i)]));
  const s = new fl.Save(b);

  // Enterprises: Status | 0x8ba without 0x400 (tip bit kept), every Task resolved with Progress 1
  let et = s.text(SEC_ENTERPRISES);
  const exp_ent = loads(et);
  let arr = fl.walk(et, fl.CODE, fl.key(SEC_ENTERPRISES), K_DATA)[0];
  let edits = [];
  const recs = exp_ent[fl.CODE][fl.key(SEC_ENTERPRISES)][K_DATA];
  fl.elements(et, arr).forEach(([x], n) => {
    const rec = recs[n];
    if (!todo.has(u32(rec[K_ID]))) return;
    const new_st = (rec[K_STATUS] & ~(ST_TRANSIENT | ST_UNSEEN_CLEARED)) | ST_CLEAR_SET;
    if (new_st !== rec[K_STATUS]) {
      edits.push([...fl.member(et, x, K_STATUS), String(new_st)]);
      rec[K_STATUS] = new_st;
    }
    const tasks = rec[K_TASKS] || [];
    if (tasks.length) {
      const tarr = fl.member(et, x, K_TASKS)[0];
      fl.elements(et, tarr).forEach(([y], m) => {
        const t = tasks[m];
        if (t[K_TASK_RESOLVED] !== true) {
          edits.push([...fl.member(et, y, K_TASK_RESOLVED), 'true']);
          t[K_TASK_RESOLVED] = true;
        }
        if (!(K_TASK_PROGRESS in t)) throw new fl.FeatureError('layout_changed');
        if (t[K_TASK_PROGRESS] < 1) {
          edits.push([...fl.member(et, y, K_TASK_PROGRESS), '1']);
          t[K_TASK_PROGRESS] = 1;
        }
      });
    }
  });
  et = splice(et, edits);

  // Discovery: the location's map flags 0x200 (| 0x100 tipped) -> | 0x80, without 0x400 / 0x800
  let dt = s.text(SEC_DISCOVERY);
  const exp_dis = loads(dt);
  arr = fl.walk(dt, fl.CODE, fl.key(SEC_DISCOVERY), K_FLAGSTATE)[0];
  edits = [];
  const fls = exp_dis[fl.CODE][fl.key(SEC_DISCOVERY)][K_FLAGSTATE];
  fl.elements(dt, arr).forEach(([x], n) => {
    const e = fls[n];
    if (todo.has(_hash(e[K_NAME]))) {
      const new_f = (e[K_STATEFLAGS] & ~FS_TRANSIENT) | FS_CLEARED;
      if (new_f !== e[K_STATEFLAGS]) {
        edits.push([...fl.member(dt, x, K_STATEFLAGS), String(new_f)]);
        e[K_STATEFLAGS] = new_f;
      }
    }
  });
  dt = splice(dt, edits);

  // Stats: cleared, one successful hit, the #116 watch taken and counted; per-gang and allgangs counters recounted
  const st = new fl.Stats(s.text(fl.STATS));
  for (const [o, x] of todo) {
    const lab = x.label;
    if (!st.set('ganglocationcleared', 0, true, lab + ': cleared', o)) throw new fl.FeatureError('layout_changed');
    if ((st.value('successfulhits', 0, o) || 0) < 1) st.set('successfulhits', 0, 1, lab + ': successful hits', o);
    for (const slot of x.watch116 || []) {
      const q = parseInt(slot, 16);
      if (!st.set(B_SLOT_TAKEN, q, true, lab + ': watch picked up', o)) throw new fl.FeatureError('layout_changed');
      st.set('uniqueitemsfound', 0, (st.value('uniqueitemsfound', 0, o) || 0) + 1, lab + ': items found', o);
    }
  }
  const sums = {};
  for (const [name, gang] of LOCATIONS) {
    if (gang === null) continue;
    const o = _owner(name);
    const g = (sums[gang] ??= { ganglocationsdiscovered: 0, ganglocationscleared: 0, successfulhits: 0, uniquehits: 0, uniqueitemsfound: 0 });
    const hits = st.value('successfulhits', 0, o) || 0;
    g.ganglocationsdiscovered += Number(!!st.value('ganglocationdiscovered', 0, o));
    g.ganglocationscleared += Number(!!st.value('ganglocationcleared', 0, o));
    g.successfulhits += hits;
    g.uniquehits += Number(!!hits);
    g.uniqueitemsfound += st.value('uniqueitemsfound', 0, o) || 0;
  }
  const total = {};
  for (const [key, q, display] of GANGS) {
    for (const [base, n] of Object.entries(sums[key] || {})) {
      total[base] = (total[base] || 0) + n;
      const cur = st.value(base, q);
      if (cur !== null && cur < n) st.set(base, q, n, `${display}: ${base}`);   // raised to the recount, never lowered
    }
  }
  for (const [base, n] of Object.entries(total)) {
    const cur = st.value(base, ALL);
    if (cur !== null && cur < n) st.set(base, ALL, n, 'All gangs: ' + base);
  }
  st.set('totalprogressmade', ALL, fl.pct32(st.value('ganglocationscleared', ALL) || 0, OF),
    'Gang operations, part of 100% completion');
  if (checklist.refresh_overall(st) === null) throw new fl.FeatureError('layout_changed');
  const [stxt, slog] = st.apply();

  s.set_text(SEC_ENTERPRISES, et);
  s.set_text(SEC_DISCOVERY, dt);
  s.set_text(fl.STATS, stxt);
  const out = s.build();

  // checked: only the three sections changed, the two JSON ones exactly as worked out on the parsed original, and
  // every location cleared reads cleared and in step in all three places
  const s0 = new fl.Save(b), s1 = new fl.Save(out);
  for (let sec = 0; sec < s0.secs.length; sec++) {
    if (![SEC_ENTERPRISES, SEC_DISCOVERY, fl.STATS].includes(s0.ents[sec][0]) && s0.secs[sec] !== s1.secs[sec]) {
      throw new fl.FeatureError('verify_failed');
    }
  }
  if (!isDeepStrictEqual(loads(s1.text(SEC_ENTERPRISES)), exp_ent) || !isDeepStrictEqual(loads(s1.text(SEC_DISCOVERY)), exp_dis)) {
    throw new fl.FeatureError('verify_failed');
  }
  const after = new Map(read(out).locations.map((x) => [x.id, x]));
  for (const i of ids) {
    const x = after.get(i);
    if (!(x.cleared && x.discovered && x.inSync && x.enterprise.cleared
          && x.enterprise.tasks.resolved === x.enterprise.tasks.of
          && !x.items.some((sl) => sl.item && !sl.taken))) throw new fl.FeatureError('verify_failed');
  }
  const log = ids.map((i) => {
    const x = todo.get(parseInt(i, 16));
    return { what: 'gang_clear', label: 'Gang operation cleared: ' + x.label, from: '', to: 'cleared',
      id: i, watch116: !!(x.watch116 && x.watch116.length), confidence: 'experimental' };
  });
  return [out, [...log, ...slog]];
}

// choice = {counter_only: true} and/or {clear_found: 'all' | [location ids], experimental: true} -> [new bytes, log].
// clear_found runs first, so a counter-only pick in the same choice adds nothing a clear already counted.
// counter_only (COUNTER-ONLY, EXPERIMENTAL) sets ganglocationscleared.allgangs/story000 to 39 and
// totalprogressmade.allgangs to 100, then recomputes the overall figure; nothing else changes.
export function apply(b, choice = null) {
  choice = choice || {};
  if (typeof choice !== 'object' || Array.isArray(choice)
      || Object.keys(choice).some((k) => !['counter_only', 'clear_found', 'experimental'].includes(k))) {
    throw new fl.FeatureError('bad_request');
  }
  let log = [];
  if (choice.clear_found != null) {
    if (choice.experimental !== true) throw new fl.FeatureError('gang_experimental_off', 'clearing gang operations is experimental');
    [b, log] = _clear_found(b, choice.clear_found);
    if (choice.counter_only !== true) return [b, log];
  }
  if (choice.counter_only !== true) throw new fl.FeatureError('counter_only_required');
  const s = new fl.Save(b);
  const st = new fl.Stats(s.text(fl.STATS));
  const cur = st.value('ganglocationscleared', 'allgangs', STORY);
  if (cur === null || st.value('totalprogressmade', 'allgangs') === null) throw new fl.FeatureError('layout_changed');
  if (cur < OF) st.set('ganglocationscleared', 'allgangs', OF, 'Gang operations cleared (counter only)');
  st.set('totalprogressmade', 'allgangs', fl.pct32(OF, OF), 'Gang operations, part of 100% completion');
  if (checklist.refresh_overall(st) === null) throw new fl.FeatureError('layout_changed');
  const [txt, clog] = st.apply();
  if (!clog.length) return [b, log];
  s.set_text(fl.STATS, txt);
  return [s.build(), [...log, ...clog, { what: 'counter_only', note: 'no location was cleared; only the counter and the percentage' }]];
}
