// Port of NotHGM/save-garage engine/garage.py (GPL-3.0, with the additional terms in NOTICE). Thanks (as the Python
// says) to slaysohard on Discord for the mega save and the 100% save, which much of the catalogue comes from.
//
// Add vehicles to garages and give garages and properties, written the way the game writes them. Lucia's inventory 0 in
// section d3f59a5e holds every vehicle and property of both characters: properties (the property row, its garage
// containers and garage_0N rows), vehicle rows (list 2, 19 columns) with their child rows (wear, trunk, mods), and the
// vehicle records in the Vehicles section 7e56d644 ({id, version 1, crc, bytes}). Also: the unlock lists (property
// states), propertiesowned, the checking ledger entry for a Real Estate purchase, plates, upgrades, mods (EXPERIMENTAL),
// parts from other cars (EXPERIMENTAL), police looks and variants, lights and siren (EXPERIMENTAL), the police spec,
// owners (EXPERIMENTAL), moving cars (EXPERIMENTAL), removing and replacing cars, the red tag, trackers, shared cars
// (vehicleshare.mjs) and the "¡Dale Mamba!" tracker unlock (garagetracker.mjs). The full notes are garage.py's own.
//
// JS shapes: model, property and item hashes are u32 Numbers; row GUIDs are BigInt; a record's bytes are a Buffer; a
// plate's 8 bytes are a latin1 string; spots are [property, ambient, index] arrays (spotKey() for a Map key). Tables
// built from data are lazy functions (MODELS(), PROPERTIES(), ...), Maps keyed by hash.
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import * as fl from './featurelib.mjs';
import * as money from './money.mjs';
import * as savedit from './savedit.mjs';
import * as gd from './garagedata.mjs';
import * as gmods from './garagemods.mjs';
import * as gps from './garagepartswap.mjs';
import * as gp from './garagepolice.mjs';
import * as gpk from './garagepolicekit.mjs';
import * as gpl from './garageplates.mjs';
import * as gpv from './garagepolicevariants.mjs';
import * as gt from './garagetracker.mjs';
import * as gs from './garagestock.mjs';
import * as gvar from './garagevariants.mjs';
import * as garm from './garagearmed.mjs';
import * as standout from './standout.mjs';
import * as vn from './vehiclenames.mjs';
import * as g154 from './mm_gmods154.mjs';
import { pyEqual } from './garagetracker.mjs';
import { loads, u32, big, tkey } from './py.mjs';

// other agents' modules, loaded when first used (as garage.py imports them inside its functions)
const require_ = createRequire(import.meta.url);
const lazyMod = (p) => { let m; return () => (m ??= require_(p)); };
const gamenames = lazyMod('./gamenames.mjs');
const itemnames = lazyMod('./itemnames.mjs');
const vehicleshare = lazyMod('./vehicleshare.mjs');
const vehicles_compendium = lazyMod('./vehicles_compendium.mjs');
const checklist = lazyMod('./checklist.mjs');
const memo = gd.memo;

export const FEATURE = 'garage';
export const J = money.joaat;
export const M32 = 0xffffffff, M64 = (1n << 64n) - 1n;
export const SEC_INV = money.SEC_INV, SEC_VEH = 0x7e56d644, SEC_TRACK = 0x39f9d084, SEC_LEDGER = money.SEC_LEDGER;
export const SCRIPT = '$0x24d043f2';                     // the script save blocks' wrapper (ledger, vehicle tracking)
export const K_INVS = '$0x789bdd41', K_INV_ID = '$0x3e226822';
export const LUCIA = 0xc0000002;
export const LISTS = [money.K_MAIN, ...money.K_SUBLISTS]; // list numbers 1 to 5: main, vehicles, weapons, wardrobe, character
export const K_VEH = money.K_SUBLISTS[0];
export const G = money.K_GUID, P = money.K_PARENT, I = money.K_ITEM, S = money.K_SLOT, Q = money.K_QTY, F = money.K_FLAG;
export const MAIN_COLUMNS = [G, P, I, S, Q, F];
export const V_IMPOUND = '$0x3ac987de', V_PARK = '$0xc63eb2eb', V_SERIAL = '$0x851442d9', V_B3 = '$0xb3d46c50', V_A5 = '$0xa5a2cfed',
  V_KEY = '$0xd65b1f97', V_BITS = '$0x28ce0fff', V_OWNER = '$0xfb1eff6a', V_PROP = '$0xb4ca9f4d', V_REPAIR = '$0xa0481ea1',
  V_PRESET = '$0xcba9e511', V_X95 = '$0x953769aa', V_RADIO = '$0x6a775761';
export const VEH_COLUMNS = [...MAIN_COLUMNS, V_IMPOUND, V_PARK, V_SERIAL, V_B3, V_A5, V_KEY, V_BITS, V_OWNER, V_PROP, V_REPAIR, V_PRESET, V_X95, V_RADIO];
export const BOOL_COLUMNS = new Set([F, V_X95]);
// columns the game writes as signed 32-bit values (every save checked); ItemIds and SlotIds are written unsigned
export const SIGNED = new Set([V_IMPOUND, V_PARK, V_SERIAL, V_KEY, V_OWNER, V_PROP, V_PRESET, V_RADIO]);
export const K_RECORDS = '$0x74b31be3', K_REC_ID = '$0x1b60404d', K_REC_VER = '$0x68c27e33', K_REC_CRC = '$0x5405a4f4', K_REC_BYTES = '$0x08ccb621';
export const K_UNLOCK_IDS = fl.key('UnlockItemHashArray'), K_UNLOCK_STATES = fl.key('UnlockItemPackedDataArray');
export const K_LEDGER_LISTS = ['$0x92a8e532', money.LEDGER_CHECKING, money.LEDGER_SAVINGS];
export const REAL_ESTATE = 0xbde010d8, REAL_ESTATE_X706 = 6980245290434382473n;   // the label's fixed value in every save
export const LEDGER_CAP = 100;

export const PROPERTY_STORAGE = J('property_storage'), IMPOUND_STORAGE = J('property_storage_impound'), EXCLUSIVE = J('vehicle_storage_exclusive');
export const VEHICLE_STORAGE_PERSONAL = J('vehicle_storage_personal'), VEHICLE_STORAGE_POOL = 0xd74179c5;
export const OWNER_JASON = J('player_jason'), OWNER_LUCIA = J('player_lucia');
export const OWNER_MAP = { jason: OWNER_JASON, lucia: OWNER_LUCIA };
export const OWNER_LABEL = new Map([[0, 'Shared'], [OWNER_JASON, 'Jason'], [OWNER_LUCIA, 'Lucia']]);
// ScriptVehicleTracking (39f9d084): $0x45a134ec wraps five lists that name a vehicle by its SerialNumber ($0xfc9de891).
// DROP lists lose the entry (0e889caa, e2508dec), 464def97 drops it too unless it is the only one (then all zero);
// LAST_DRIVEN (7babc747) names no car with -1; ZEROED (dc7073fc) is all zero when it names none.
export const K_TRACK_WRAP = '$0x45a134ec', K_TRACK_SERIAL = '$0xfc9de891';
export const K_TRACK_PERSONAL = '$0x0e889caa', K_TRACK_IMPOUND = '$0x464def97', K_TRACK_ONE = '$0xdc7073fc', K_TRACK_LAST = '$0x7babc747', K_TRACK_WORLD = '$0xe2508dec';
export const S_PROPERTY = J('slotid_property'), S_AMBIENT = J('slotid_garage_container_ambient'), S_GARAGE = J('slotid_garage');
export const S_TRUNK = J('slotid_trunk'), S_REGISTRATION = J('slotid_registration');
export const GARAGES = new Map([[J('garage_01'), 1], [J('garage_02'), 2], [J('garage_03'), 3]]);   // garage_0N has N spots
export const SPOT = [0, 1, 2].map((k) => J(`slotid_vehicle_${k}`));
export const SPOT_INDEX = new Map(SPOT.map((h, k) => [h, k]));
export const SPOT_ORDER = new Map([['1,false', [0]], ['2,false', [1, 0]], ['3,false', [0, 1, 2]], ['1,true', [0]], ['2,true', [0, 1]], ['3,true', [0, 1, 2]]]);
export const TRUNK_ITEM = new Map([2, 4, 6].map((n) => [n, J(`vehicle_trunk_storage_${n}`)]));
// VehicleBitSets (RED TAG). PARKED_BITS: what the game writes for an owned car parked in a garage spot, and what an added
// car with a record gets. REGISTERED_BITS: what 1.42.2 to 1.44.1 wrote instead (kept only to recognise those cars).
// TAG_BIT (0x10): the likeliest save-side form of the red tag (INFERRED).
export const PARKED_BITS = 32;
export const REGISTERED_BITS = 48;
export const TAG_BIT = 0x10;
export const REGISTRATION_ITEM = 0x1b0f3a0e;              // item held in slotid_registration (eq=True) under the 3 edition cars
// Off: an added car gets the rows a game-made car of its kind has (no registration row). Kept as a switch, with the code.
export let ADD_REGISTRATION_ROW = false;
export const WEAR_ROWS = [                                 // base wear items held under four-wheeled owned road vehicles (eq=False)
  ['bodywork', 0x7521f812],
  ['engine', 0xf976a238],
  ['interior', 0xd43ad209],
  ['wheels', 0x9b13bceb],
  ['tires', 0x7e417c7c],
];
export const NO_REG_CLASSES = new Set(['Aircraft', 'Watercraft', 'Trains', 'Trailers']);
export const WEAR_CLASSES = new Set(['Coupes', 'Muscle Cars', 'Pickups', 'SUVs', 'Sedans', 'Sports', 'Supercars', 'Vans', 'Off-Road Vehicles']);
// TRACKERS: a car's tracker is a word in its record's parts and, on some cars, one row under the car.
export const ADVANCED_TRACKER = 0xbcd8a25f, INTEGRATED_TRACKER = 0x3a402c7e;          // advanced_tracker, integrated_tracker
export const TRACKER_WORDS = new Map([[ADVANCED_TRACKER, 'advanced'], [INTEGRATED_TRACKER, 'integrated']]);
// 1.54.0: the tracker words of aircraft and military vehicles (aircraft_tracker, military_tracker): read as trackers,
// and taken out by "untrack", only on a record of a CALLABLE model (REMOVE TRACKER: CALLED AIRCRAFT)
export const CALLED_TRACKER_WORDS = new Map([[0x499debec, 'aircraft'], [0x6cfddd3e, 'military']]);
export const TRACKER_ITEMS = new Map([[0x2650b00f, 'advanced'], [0x24532939, 'integrated']]);     // vehiclemod_<kind>_tracker
// 1.50.0: a car Save Garage adds or puts in as a replacement gets neither tracker. Kept as a switch (tests turn it on).
export let WRITE_TRACKERS = false;
export function _set_switches({ addRegistrationRow, writeTrackers, maxVehicles } = {}) {   // the tests' way to turn the switches
  if (addRegistrationRow !== undefined) ADD_REGISTRATION_ROW = addRegistrationRow;
  if (writeTrackers !== undefined) WRITE_TRACKERS = writeTrackers;
  if (maxVehicles !== undefined) MAX_VEHICLES = maxVehicles;   // mock.patch.object(garage, 'MAX_VEHICLES', n)
}
// The tests' stand-in for mock.patch.object(garage, name, fn) (an ES module's exports can't be patched): _patch(name, fn)
// puts fn in for the calls garage.mjs makes itself to _has_edition, _apply_specs, _apply_mods and _apply_sirens;
// _patch(name) takes it out.
const _patches = new Map();
export function _patch(name, fn = null) {
  if (fn) _patches.set(name, fn);
  else _patches.delete(name);
}
const _p = (name, fn) => _patches.get(name) || fn;
// parts no record Save Garage builds carries: the non-spawnable marker, and the tracker words (TRACKERS)
export const OMITTED_PARTS = new Set([0x41c9fac3, ...TRACKER_WORDS.keys()]);
// a police variant carries no tracker either
export const VARIANT_OMITTED = new Set([...OMITTED_PARTS, ...TRACKER_ITEMS.keys()]);
export const DEFAULT_FOOTER = 2;                          // fallback terminator footer when a save has no existing vehicle record
export let MAX_VEHICLES = 40;
// The Items budget, as guns.py and items.py keep it (money.item_cap).
export const ITEM_LIMIT = money.ITEM_LIMIT, ITEM_RESERVE = money.ITEM_RESERVE;
export const ITEM_MAX = money.ITEM_MAX ?? null;
export const ITEM_BUDGET = Number.isInteger(ITEM_MAX) ? ITEM_MAX : ITEM_LIMIT - ITEM_RESERVE;
export const ITEM_HEADROOM = money.ITEM_HEADROOM ?? 0;

// The most Items entries an edit may leave Lucia's inventory with when it has n now.
export const _item_cap = (n) => (money.item_cap ? money.item_cap(n, ITEM_BUDGET, ITEM_HEADROOM) : ITEM_BUDGET);
// item_limit (its detail saying how many Lucia has) when adding `add` Items entries to n passes _item_cap.
export function _item_check(n, add) {
  if (add > 0 && n + add > _item_cap(n)) {
    const detail = money.item_detail ? money.item_detail('lucia', n, add, ITEM_BUDGET, ITEM_HEADROOM) : undefined;
    throw new fl.FeatureError('item_limit', detail);
  }
}
export const GUID_GAP = 1000;                             // new GUIDs start this far above the save's highest
export const EXPERIMENTAL_KINDS = ['safehouse', 'story', 'impound', 'unavailable'];
// Experimental: special vehicles the game gives no story-mode way to own (military, emergency, service), offered as an
// opt-in set of their own: rhino (Rhino Tank, PS5-tested, issue #45), firetruk2 (Pumper), stockade ('99 Stockade);
// Brigade and '20 Marshall (PS5-confirmed in the ScooterBrothers app, too large to drive out of a garage); patriot3
// ('92 Patriot, PS5 Pro: called, delivered and working, kept its custom plate); ridgway (Hauners Ridgway, the game's
// configuration 0, not PS5-tested); pulsebike (the stunt/rocket bike, own native build, CRASH_WARN_MODELS, not
// PS5-confirmed). Aircraft do not work from a car garage. read() drops any that lose their donor.
export const SPECIAL_VEHICLES = [0x2ea68690, 0x65bca221, 0x6827cf72, 0x5a9ec131, 0x49863e9c, 0xd80f4a44, 0x45990315, 0x0535315e];
export const SPECIAL_PS5_TESTED = new Set([0x2ea68690, 0x5a9ec131, 0x49863e9c, 0xd80f4a44]);   // Rhino Tank, Brigade, '20 Marshall, '92 Patriot
// Models Save Garage no longer adds at all, not even with experimental (model_held_back), with the reason.
export const HELD_BACK = new Map([
  // crane (CR5013): Discord, 1.48.0: an added one crashed the game when first called, then every time after a restart
  [J('crane'), 'crashed the game when called on a PS5 (1.48.0)'],
]);
// Edition cars added only with "experimental": true (edition_not_delivered): the GTA+ Elegy (issue #85).
export const EDITION_EXPERIMENTAL = new Set([J('elegy')]);
// Edition cars whose edition garage is a one-spot garage for that car alone (the page asks before it removes one).
export const EDITION_GARAGE_ONLY = new Set([J('dominatorbuggy'), J('stanier55')]);

// True when the save shows the add-on named (an EDITIONS car of it, delivered or waiting, or its garage).
export function _has_edition(v, edition) {
  for (const [mh, e] of EDITIONS()) {
    if (e.edition === edition && (v.owned.has(e.garage) || v.vehicles.some((r) => r.item === MODELS().get(mh).item))) return true;
  }
  return false;
}
export const UPGRADE_KEYS = new Set(['upgrades', 'upgrade', 'engine', 'transmission', 'turbo', 'nitrous', 'boost', 'brakes', 'suspension',
  'armour', 'armor', 'stage', 'mods', 'kers']);
export const UPGRADE_KEYS_TOP = new Set([...UPGRADE_KEYS].filter((k) => k !== 'upgrades' && k !== 'mods'));   // 'mods': the mod editor
export const UPGRADE_KEYS_ADD = new Set([...UPGRADE_KEYS].filter((k) => k !== 'mods'));
// Upgrades whose inventory item and record word are identical across every vehicle class. Confirmed on a PS5.
export const UPGRADES = {
  turbo: { label: 'Turbo', slot: 'induction', category: 'Performance', detail: 'Forced induction for stronger acceleration', item: 0xd543d54b, word: 0x03b0dbd7 },
  transmission: { label: 'Transmission', slot: 'transmission', category: 'Performance', detail: 'Upgraded gearbox for quicker shifts', item: 0xd82793df, word: 0x20d4dd0a },
  nitrous: { label: 'Nitrous', slot: 'boost', category: 'Performance', detail: 'Nitrous oxide boost system', item: J('vehiclemod_nitrous_boost_basic'), word: J('nitrous_boost_basic') },
};
export const UPGRADE_ORDER = ['turbo', 'transmission', 'nitrous'];
// Known mod-shop slot suffixes surfaced read-only when a parked car already holds a child row for them.
export const INSTALLED_PART_SLOTS = [
  ['engine', 'Engine'], ['brakediscs', 'Brake discs'], ['exhaust', 'Exhaust'], ['intakes', 'Intakes'], ['body_kit', 'Body kit'],
  ['bumper_f', 'Front bumper'], ['bumper_r', 'Rear bumper'], ['bonnet', 'Hood'], ['bonnet_catches', 'Hood catches'],
  ['splitter', 'Splitter'], ['spoiler', 'Spoiler'], ['roof', 'Roof'], ['roof_attachments', 'Roof rack'], ['aerials', 'Aerial'],
  ['truckbed_accessories', 'Truck bed'], ['livery', 'Livery'], ['manufacturer_window_tints', 'Window tint'],
  ['light_tint_front', 'Headlight tint'], ['rims', 'Rims'], ['wheel_rim_size', 'Wheel size'], ['tyre_presets', 'Tyres'],
  ['tyres_sidewall_sticker', 'Tyre lettering'], ['seats', 'Seats'], ['steering', 'Steering wheel'],
  ['interior_shifter_head', 'Shifter'], ['plaques', 'Interior plaque'], ['paynspray_paint', 'Custom paint'],
  ['manufacturer_paint', 'Factory paint'],
];
const _HEX = /^(?:0x)?([0-9a-fA-F]{8})$/;
const _SPOT = /^(?:0x)?([0-9a-fA-F]{8})(?::(ambient))?(?::([0-9]))?$/;
const _GUID = /^guid:(?:0x)?([0-9a-fA-F]{16})$/;
export { _HEX, _SPOT, _GUID };

const MODEL_KEYS = ['name', 'hash', 'item', 'label', 'class', 'gameClass', 'tag', 'seen', 'trunk', 'edition', 'reason'];
// {model hash: model} from garagedata; a label that is only the model name becomes the game's own name (gamenames)
export const MODELS = memo(() => {
  const out = new Map();
  for (const m of gd.MODELS()) out.set(m[1], Object.fromEntries(MODEL_KEYS.map((k, i) => [k, m[i]])));
  for (const m of out.values()) {
    if (!m.label || m.label === m.name) { const g = gamenames().vehicle(m.hash); if (g) m.label = g; }
  }
  return out;
});
export const EDITIONS = memo(() => new Map(Object.entries(gd.EDITION_CARS()).map(([name, e]) => [J(name), { ...e, model: name }])));
// AIRCRAFT CALLED WITH SCOOTERBROTHERS: the Aircraft class and every plane and helicopter, with the P-996 LAZER
export const AIRCRAFT = memo(() => new Set([...MODELS()].filter(([mh, m]) => m.class === 'Aircraft' || m.gameClass === 'VC_PLANE' || m.gameClass === 'VC_HELICOPTER' || mh === 0xb39b0ae6).map(([mh]) => mh)));
// CALLABLE (1.53.1): the aircraft and the Military class (tested on a PS5 by vyriith); nothing else until tested
export const CALLABLE = memo(() => new Set([...MODELS()].filter(([mh, m]) => (AIRCRAFT().has(mh) || (m.tag === 'garage_unseen' && m.class === 'Military'))
  && !HELD_BACK.has(mh) && !EDITIONS().has(mh)).map(([mh]) => mh)));
export const SLOT_CARS = memo(() => new Set([...MODELS()].filter(([mh, m]) => m.tag === 'garage_seen' && m.class !== 'Bikes' && m.item
  && !HELD_BACK.has(mh) && !EDITIONS().has(mh)).map(([mh]) => mh)));
export const SLOT_DEFAULT = 0xc1e908d2;                   // the Banshee, the slot the PS5 test used
// CRASH-PRONE VEHICLES AND CALLS (1.56.0): the only effect is an in-app warning on the card.
export const CRASH_WARN_TEXT = 'Some players report this can crash the game when it is spawned or called in game. Keep a backup of '
  + 'your save before you load it.';
export const CRASH_WARN_MODELS = new Set([J('marshall'), J('pulsebike'), J('riot')]);
export const CRASH_WARN_POLICE_SPEC = new Set([J('sovereign107'), J('riot')]);
const PROPERTY_KEYS = ['id', 'kind', 'name', 'label', 'storage', 'containers', 'layout', 'section', 'state', 'counted', 'sold', 'storyGiven'];
export const PROPERTIES = memo(() => new Map(gd.PROPERTIES().map((p) => [p[0], Object.fromEntries(PROPERTY_KEYS.map((k, i) => [k, p[i]]))])));
export const UPGRADES_NOTE = 'Turbo, transmission and nitrous work on parked garage cars, confirmed on a PS5. Engine stages, '
  + 'transmission levels 1 and 2 and KERS are in the Mod shop: experimental, not tested on a PS5.';
// a record's plate: its tag-7 TLV, 8 bytes laid out as the game lays its plates out (PLATES)
export const PLATE_TAG = 7, PLATE_LEN = 8, PLATE_HALF = 3;
export const PLATE_GAP = PLATE_LEN - 2 * PLATE_HALF;
export const PLATE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
export const PLACEHOLDER = 'BOB  RU';
export const DONOR_PLATE = 'SAV  GAR';
const _PLATE_BYTES = /^[A-Z0-9 ]{8}$/;
const _PLATE_TEXT = /^([A-Z0-9]+)(?: +([A-Z0-9]+))?$/;
// the cars whose plate can be changed: why null (PS5-tested), or (1.51.0, not tested on a PS5) no_plate, street_record
export const PLATE_EDIT = [null, 'no_plate', 'street_record'];

// The most bytes an edited Autosave may have (savedit.AUTOSAVE_MAX, else 2,080,000).
export function autosave_max() {
  for (const mod of [savedit, money]) {
    const v = mod.AUTOSAVE_MAX;
    if (Number.isInteger(v)) return v;
  }
  return 2080000;
}
export const AUTOSAVE_MAX = autosave_max();

// ---------------------------------------------------------------- small helpers
const isInt = (x) => (typeof x === 'number' && Number.isInteger(x)) || typeof x === 'bigint';
const isDict = (x) => x !== null && typeof x === 'object' && !Array.isArray(x) && !(x instanceof Map) && !Buffer.isBuffer(x);
const hasOwn = (o, k) => isDict(o) && Object.hasOwn(o, k);
// dict.get(k, default): a missing key (or undefined) gives the default
const dget = (o, k, d = null) => (hasOwn(o, k) && o[k] !== undefined ? o[k] : d);
const u64 = (x) => BigInt.asUintN(64, big(x));
const hex = fl.hexid;
const keysEq = (o, arr) => { const k = Object.keys(o); return k.length === arr.length && k.every((x, i) => x === arr[i]); };
const setOf = (o) => new Set(Object.keys(o));
const setEq = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
const minus = (a, b) => [...a].filter((x) => !b.has(x));
const counts = (xs, key = (x) => x) => { const m = new Map(); for (const x of xs) { const k = key(x); m.set(k, (m.get(k) || 0) + 1); } return m; };
const countsEq = (a, b) => a.size === b.size && [...a].every(([k, n]) => b.get(k) === n);
const arrEq = (a, b) => a.length === b.length && a.every((x, i) => (typeof x === 'bigint' || typeof b[i] === 'bigint' ? big(x) === big(b[i]) : x === b[i]));
const cmpBig = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// Python's tuple ordering for [BigInt | number | string, ...]
const cmpTuple = (a, b) => { for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = cmpBig(a[i], b[i]); if (c) return c; } return a.length - b.length; };
const crc32 = (buf) => zlib.crc32(buf) >>> 0;
const hexToBuf = (h) => Buffer.from(h, 'hex');
const packWords = (words) => { const b = Buffer.alloc(4 * words.length); words.forEach((w, i) => b.writeUInt32LE(w >>> 0, 4 * i)); return b; };
export const spotKey = (spot) => spot.map((x) => (typeof x === 'boolean' ? (x ? 'true' : 'false') : String(x))).join(',');
const gKey = (pid, ambient) => `${pid},${ambient ? 'true' : 'false'}`;
const pct = (fmt, ...xs) => { let i = 0; return fmt.replace(/%[sd]/g, () => String(xs[i++])); };
const layoutErrors = (e) => e instanceof TypeError || e instanceof SyntaxError || e instanceof RangeError || e instanceof money.SaveError;
export { pyEqual };

export function _s32(v) {
  v = u32(v);
  return v & 0x80000000 ? v - 0x100000000 : v;
}
export function _s64(v) {
  return BigInt.asIntN(64, big(v));
}
export const _tok = (v) => (v === true ? 'true' : v === false ? 'false' : String(typeof v === 'bigint' ? v : Math.trunc(v)));

function _column(x, bools) {
  if (bools) {
    if (!Array.isArray(x) || !x.every((v) => typeof v === 'boolean')) throw new fl.FeatureError('garage_layout');
    return x;
  }
  if (!isDict(x) || Object.keys(x).some((k) => k !== '$content' && k !== '$data') || !Array.isArray(dget(x, '$data', []))) throw new fl.FeatureError('garage_layout');
  const vals = dget(x, '$data', []);
  if (!vals.every(isInt)) throw new fl.FeatureError('garage_layout');
  return vals;
}

export function model_label(mh) {
  const m = MODELS().get(mh);
  return m ? (m.label || m.name || hex(mh)) : hex(mh);
}

export function property_label(pid) {
  const p = PROPERTIES().get(pid);
  if (p && p.label) return p.label;
  try {
    const labs = itemnames().ITEM_LABELS;
    const lab = labs instanceof Map ? labs.get(pid) : labs?.[pid];
    if (lab) return lab;
  } catch { /* itemnames not there: as Python's except Exception */ }
  if (p && p.name) return p.name;
  return (p && (p.kind === 'garage' || p.kind === 'unavailable') ? 'Garage ' : 'Property ') + hex(pid);
}

// models by inventory item: the first of MODELS with it (next(...) in garage.py) and the last ({m['item']: m})
const FIRST_BY_ITEM = memo(() => { const out = new Map(); for (const m of MODELS().values()) if (!out.has(m.item)) out.set(m.item, m); return out; });
const BY_ITEM = memo(() => new Map([...MODELS().values()].map((m) => [m.item, m])));
export { FIRST_BY_ITEM, BY_ITEM };

// ---------------------------------------------------------------- reading and checking the save
// Every row of the five lists of one inventory, after checking their columns (types and equal lengths).
function _rows(inv) {
  const rows = [];
  LISTS.forEach((L, k) => {
    const li = k + 1;
    const obj = inv[L];
    if (!isDict(obj) || MAIN_COLUMNS.some((c) => !Object.hasOwn(obj, c))) throw new fl.FeatureError('garage_layout');
    const cols = {};
    for (const [c, x] of Object.entries(obj)) {
      if (MAIN_COLUMNS.includes(c) || li === 1 || li === 2) cols[c] = _column(x, BOOL_COLUMNS.has(c));
      else if (Array.isArray(x)) cols[c] = x;
      else if (isDict(x) && Array.isArray(dget(x, '$data', []))) cols[c] = dget(x, '$data', []);
      else throw new fl.FeatureError('garage_layout');
    }
    const n = cols[G].length;
    if (Object.values(cols).some((c) => c.length !== n)) throw new fl.FeatureError('garage_layout');
    for (let i = 0; i < n; i++) {
      const r = { list: li, pos: i, guid: big(cols[G][i]), parent: Number(cols[P][i]), item: u32(cols[I][i]), slot: u32(cols[S][i]) };
      if (li === 2) r.cols = Object.fromEntries(VEH_COLUMNS.map((c) => [c, cols[c][i]]));
      else { r.qty = cols[Q][i]; r.eq = cols[F][i]; }
      rows.push(r);
    }
  });
  return rows;
}

// Everything the edit needs from Lucia's inventory, after checking it the way the game keeps it. Throws FeatureError
// (garage_layout, inventory_damaged).
export function _view(t) {
  let p, invs;
  try {
    p = fl.payload(t, SEC_INV);
    invs = p[K_INVS];
  } catch (e) {
    if (layoutErrors(e)) throw new fl.FeatureError('garage_layout');
    throw e;
  }
  if (!Array.isArray(invs) || !invs.length || !isDict(invs[0])) throw new fl.FeatureError('garage_layout');
  const inv = invs[0];
  if ([K_INV_ID, ...LISTS, money.K_ITEMS, money.K_PARENTS].some((k) => !Object.hasOwn(inv, k))) throw new fl.FeatureError('garage_layout');
  if (!isInt(inv[K_INV_ID]) || u32(inv[K_INV_ID]) !== LUCIA) throw new fl.FeatureError('garage_layout');
  if (!isDict(inv[money.K_MAIN]) || !keysEq(inv[money.K_MAIN], MAIN_COLUMNS) || !isDict(inv[K_VEH]) || !keysEq(inv[K_VEH], VEH_COLUMNS)) throw new fl.FeatureError('garage_layout');
  const rows = _rows(inv);
  const items = _column(inv[money.K_ITEMS], false);
  const parents = _column(inv[money.K_PARENTS], false).map(big);
  if (!items.length || !parents.length || !rows.some((r) => r.list === 1)) throw new fl.FeatureError('garage_layout');   // money's appends need these
  const guids = rows.map((r) => r.guid);
  if (new Set(guids).size !== guids.length || new Set(parents).size !== parents.length) throw new fl.FeatureError('inventory_damaged');
  if (!countsEq(counts(items.map(Number)), counts(rows.map((r) => (r.pos << 4) | r.list)))) throw new fl.FeatureError('inventory_damaged');
  const known = new Set(guids);
  const used = new Set();
  for (const r of rows) {
    if (!(r.parent >= 0 && r.parent < parents.length) || !known.has(parents[r.parent])) throw new fl.FeatureError('inventory_damaged');
    used.add(r.parent);
    r.parent_guid = parents[r.parent];
  }
  if (used.size !== parents.length) throw new fl.FeatureError('inventory_damaged');   // a ParentGuids entry with nothing under it
  const by_guid = new Map(rows.map((r) => [r.guid, r]));
  const kids = new Map();
  for (const r of rows) { if (!kids.has(r.parent_guid)) kids.set(r.parent_guid, []); kids.get(r.parent_guid).push(r); }
  const one = (item) => {
    const x = rows.filter((r) => r.list === 1 && r.item === item);
    if (x.length !== 1) throw new fl.FeatureError('garage_layout');
    return x[0];
  };
  const storage = one(PROPERTY_STORAGE), impound = one(IMPOUND_STORAGE), exclusive = one(EXCLUSIVE);
  const owned = new Map();
  for (const r of rows) {
    if (r.list !== 1 || r.slot !== S_PROPERTY || (r.parent_guid !== storage.guid && r.parent_guid !== impound.guid)) continue;
    const conts = [];
    for (const c of [...(kids.get(r.guid) || [])].sort((a, b) => cmpBig(a.guid, b.guid))) {
      const gars = (kids.get(c.guid) || []).filter((g) => g.list === 1);
      conts.push({ row: c, garage: gars.length === 1 ? gars[0] : null, n_garages: gars.length });
    }
    const known_p = PROPERTIES().get(r.item);
    let shape_ok = known_p !== undefined && conts.length === known_p.containers.length
      && conts.every((c, i) => { const [a, b, , g] = known_p.containers[i]; return c.row.item === a && c.row.slot === b && (c.garage ? c.garage.item : null) === (g ?? null); });
    shape_ok = shape_ok && conts.every((c, i) => c.n_garages === (known_p.containers[i][3] !== null && known_p.containers[i][3] !== undefined ? 1 : 0));
    owned.set(r.item, { row: r, containers: conts, shape_ok });
  }
  const vehicles = rows.filter((r) => r.list === 2);
  return { inv, invs, payload: p, rows, items, parents, by_guid, kids, storage, impound, exclusive, owned, vehicles,
    own_hi: u64(storage.guid) >> 32n };
}

function _all_ints(x, out) {
  if (typeof x === 'boolean') return;
  if (isInt(x)) out.add(u32(x));
  else if (isDict(x)) for (const v of Object.values(x)) _all_ints(v, out);
  else if (Array.isArray(x)) for (const v of x) _all_ints(v, out);
}

// Non-zero SerialNumber values (u32) referenced in ScriptVehicleTracking (0x39f9d084).
export function _tracked_serials(doc) {
  const out = new Set();
  const walk = (x) => {
    if (isDict(x)) {
      const sv = x[K_TRACK_SERIAL];
      if (isInt(sv) && u32(sv)) out.add(u32(sv));
      for (const val of Object.values(x)) walk(val);
    } else if (Array.isArray(x)) for (const val of x) walk(val);
  };
  walk(doc);
  return out;
}

// What else the edit reads: every GUID, serial and record id in use, the vehicle records, the unlock states of the
// properties, the stats and the ledger.
export function _context(s, v) {
  const used_guids = new Set(), serials = new Set(), keys = new Set();
  const datOf = (o) => { const d = isDict(o) ? dget(o, '$data', []) : []; return Array.isArray(d) ? d : []; };
  for (const inv of v.invs) {
    if (!isDict(inv)) continue;
    for (const L of LISTS) {
      const obj = inv[L] || {};
      for (const x of datOf(obj[G])) if (isInt(x)) used_guids.add(u64(x));
      if (L === K_VEH) {
        for (const x of datOf(obj[V_SERIAL])) if (isInt(x)) serials.add(u32(x));
        for (const x of datOf(obj[V_KEY])) if (isInt(x)) keys.add(u32(x));
      }
    }
    for (const x of datOf(inv[money.K_PARENTS])) if (isInt(x)) used_guids.add(u64(x));
  }
  let recs, rec_by_id;
  try {
    recs = fl.payload(s.text(SEC_VEH), SEC_VEH)[K_RECORDS];
    if (!Array.isArray(recs)) throw new TypeError();
    rec_by_id = new Map();
    for (const r of recs) { if (!isDict(r) || !isInt(r[K_REC_ID])) throw new TypeError(); rec_by_id.set(u32(r[K_REC_ID]), r); }
  } catch (e) {
    if (layoutErrors(e)) throw new fl.FeatureError('garage_layout');
    throw e;
  }
  let tracked = new Set(), tracked_serials = new Set();
  try {
    const tdoc = loads(s.text(SEC_TRACK));
    _all_ints(tdoc, tracked);
    tracked_serials = _tracked_serials(tdoc);
  } catch (e) {
    if (!layoutErrors(e)) throw e;
  }
  const unlock = new Map();
  s.ents.forEach((e, n) => {
    const t = s.secs[n];
    if (!t.includes(K_UNLOCK_IDS)) return;
    let ids, st;
    try {
      const pl = loads(t)[fl.CODE][fl.key(e[0])];
      ids = dget(pl[K_UNLOCK_IDS], '$data', []).map(u32);
      st = dget(pl[K_UNLOCK_STATES], '$data', []);
      if (!Array.isArray(st)) throw new TypeError();
    } catch (err) {
      if (layoutErrors(err)) return;
      throw err;
    }
    if (ids.length !== st.length) return;
    ids.forEach((x, i) => {
      if (PROPERTIES().has(x)) { if (!unlock.has(x)) unlock.set(x, []); unlock.get(x).push([n, e[0], i, st[i]]); }
    });
  });
  return { guids: used_guids, serials, keys, records: rec_by_id, tracked, tracked_serials, unlock };
}

export const _spot_id = (pid, ambient, k) => `${hex(pid)}:${ambient ? 'ambient:' : ''}${k}`;

// Every garage the save owns (or will own after the planned gives): [{pid, kind, ambient, capacity, row: the garage_0N
// row, or null for a planned one, item}], in the save's order, planned ones last. Impound lots and properties whose
// rows don't match their layout are left out.
export function _garages(v, planned = []) {
  const out = [];
  for (const [pid, o] of v.owned) {
    const p = PROPERTIES().get(pid);
    if (p === undefined || !o.shape_ok || p.kind === 'impound') continue;
    for (const c of o.containers) {
      const g = c.garage;
      if (g === null || !GARAGES.has(g.item)) continue;
      out.push({ pid, kind: p.kind, ambient: c.row.slot === S_AMBIENT, capacity: GARAGES.get(g.item), row: g, item: g.item });
    }
  }
  for (const pid of planned) {
    const p = PROPERTIES().get(pid);
    if (p.kind === 'impound') continue;
    for (const [, cslot, , gitem, goff] of p.containers) {
      if (GARAGES.has(gitem)) out.push({ pid, kind: p.kind, ambient: cslot === S_AMBIENT, capacity: GARAGES.get(gitem), row: null, item: gitem, goff });
    }
  }
  return out;
}

// Set of spotKey([property, ambient, spot]) taken now: a vehicle under that garage on that spot, or a vehicle outside
// the garages (an edition car) naming the property and spot, which counts for each garage of the property.
export function _taken(v) {
  const taken = new Set();
  for (const r of v.vehicles) {
    const par = v.by_guid.get(r.parent_guid);
    const c = r.cols;
    if (par !== undefined && par.slot === S_GARAGE) {
      const cont = v.by_guid.get(par.parent_guid);
      const prop = cont ? v.by_guid.get(cont.parent_guid) : undefined;
      if (prop !== undefined && SPOT_INDEX.has(r.slot)) taken.add(spotKey([prop.item, cont.slot === S_AMBIENT, SPOT_INDEX.get(r.slot)]));
    } else if (c[V_PROP] && SPOT_INDEX.has(u32(c[V_PARK]))) {
      const k = SPOT_INDEX.get(u32(c[V_PARK]));
      taken.add(spotKey([u32(c[V_PROP]), false, k]));
      taken.add(spotKey([u32(c[V_PROP]), true, k]));
    }
  }
  return taken;
}

// ---------------------------------------------------------------- plates
// [[tag, offset of its data, length, flag]] of a vehicle record in the layout every game-written record has: u32
// length = the record's size, then 0, 10 and 1; the u16 word count at 38 and the words from 42; then TLVs {u32 tag 1-9,
// u32 length, u32 flag, data} up to the end marker {0xffffffff, u32, u32 0}, which ends the record exactly. null else.
export function record_tlvs(raw) {
  if (raw.length < 54 || raw.readUInt32LE(0) !== raw.length || raw.readUInt32LE(4) !== 0 || raw.readUInt32LE(8) !== 10 || raw.readUInt32LE(12) !== 1) return null;
  let pos = 42 + 4 * raw.readUInt16LE(38);
  const out = [];
  while (pos + 12 <= raw.length) {
    const tag = raw.readUInt32LE(pos), n = raw.readUInt32LE(pos + 4), flag = raw.readUInt32LE(pos + 8);
    if (tag === M32) return pos + 12 === raw.length && flag === 0 ? out : null;
    if (!(tag >= 1 && tag <= 9) || pos + 12 + n > raw.length - 12) return null;
    out.push([tag, pos + 12, n, flag]);
    pos += 12 + n;
  }
  return null;
}

// [form, offset, the 8 bytes] of a record's plate: form 'garage' when the plate TLV is the record's only TLV (the form
// the game writes for a parked car), 'street' when there are others; null when the record isn't in the known layout or
// hasn't exactly one 8-byte plate TLV with flag 0.
export function record_plate(raw) {
  const tlvs = record_tlvs(raw);
  if (tlvs === null) return null;
  const plate = tlvs.filter((x) => x[0] === PLATE_TAG);
  if (plate.length !== 1 || plate[0][2] !== PLATE_LEN || plate[0][3] !== 0) return null;
  const off = plate[0][1];
  return [tlvs.length === 1 ? 'garage' : 'street', off, raw.toString('latin1', off, off + PLATE_LEN)];
}

// The u32 mod words in the record's tag-1 TLV (at offset 26: tag 1, len 4*wc+4, flag 0, u32 wc, words), or null.
export function record_words(raw) {
  if (record_tlvs(raw) === null) return null;
  const tag = raw.readUInt32LE(26), n = raw.readUInt32LE(30), flag = raw.readUInt32LE(34), wc = raw.readUInt32LE(38);
  if (tag !== 1 || flag !== 0 || n !== 4 * wc + 4 || 42 + 4 * wc > raw.length - 12) return null;
  const out = [];
  for (let k = 0; k < wc; k++) out.push(raw.readUInt32LE(42 + 4 * k));
  return out;
}

const sameTlvs = (raw, res, tlvs, t2, shift) => t2 !== null && t2.length === tlvs.length && tlvs.every((a, i) => {
  const b = t2[i];
  return a[0] === b[0] && a[2] === b[2] && a[3] === b[3] && raw.subarray(a[1], a[1] + a[2]).equals(res.subarray(b[1], b[1] + b[2])) && b[1] === a[1] + shift;
});

// Append missing u32 words to a record's tag-1 word list and update total length, TLV-1 length, word count and CRC.
export function record_add_words(raw, add_words) {
  const words = record_words(raw);
  const plate0 = record_plate(raw);
  if (words === null || plate0 === null) throw new fl.FeatureError('verify_failed');
  const have = new Set(words);
  const extra = add_words.map(u32).filter((w) => !have.has(w));
  if (!extra.length) return [raw, crc32(raw)];
  const wc = words.length, wc2 = wc + extra.length;
  if (wc2 > 0xffff) throw new fl.FeatureError('verify_failed');
  const cut = 42 + 4 * wc;
  const out = Buffer.concat([raw.subarray(0, cut), packWords(extra), raw.subarray(cut)]);
  out.writeUInt32LE(out.length, 0);
  out.writeUInt32LE(4 * wc2 + 4, 30);
  out.writeUInt32LE(wc2, 38);
  const p2 = record_plate(out), w2 = record_words(out);
  if (p2 === null || w2 === null || !arrEq(w2, [...words, ...extra]) || p2[0] !== plate0[0] || p2[2] !== plate0[2] || p2[1] !== plate0[1] + 4 * extra.length) throw new fl.FeatureError('verify_failed');
  return [out, crc32(out)];
}

// The record without the u32 words in `drop` (a Set or Map) in its tag-1 word list (the inverse of record_add_words),
// the lengths, the word count and the CRC-32 worked out again: every other byte as it was. [raw, crc] as it was when no
// such word is there. verify_failed for a record not in the known layout or a result that doesn't read back so.
export function record_drop_words(raw, drop) {
  const words = record_words(raw), tlvs = record_tlvs(raw);
  if (words === null || tlvs === null) throw new fl.FeatureError('verify_failed');
  const keep = words.filter((w) => !drop.has(w));
  if (keep.length === words.length) return [raw, crc32(raw)];
  const cut = 4 * (words.length - keep.length);
  const out = Buffer.concat([raw.subarray(0, 42), packWords(keep), raw.subarray(42 + 4 * words.length)]);
  out.writeUInt32LE(out.length, 0);
  out.writeUInt32LE(4 * keep.length + 4, 30);
  out.writeUInt32LE(keep.length, 38);
  const w2 = record_words(out);
  if (w2 === null || !arrEq(w2, keep) || !out.subarray(4, 26).equals(raw.subarray(4, 26)) || !sameTlvs(raw, out, tlvs, record_tlvs(out), -cut)
    || !out.subarray(out.length - 12).equals(raw.subarray(raw.length - 12))) throw new fl.FeatureError('verify_failed');
  return [out, crc32(out)];
}

// The record with its tag-1 word list replaced by `words` (MODS), the lengths, the word count and the CRC-32 worked
// out again: every other byte as it was. [raw, crc] as it was when the list is the same.
export function record_set_words(raw, words) {
  const old = record_words(raw), tlvs = record_tlvs(raw);
  words = words.map(u32);
  if (old === null || tlvs === null || words.length > 0xffff) throw new fl.FeatureError('verify_failed');
  if (arrEq(words, old)) return [raw, crc32(raw)];
  const shift = 4 * (words.length - old.length);
  const out = Buffer.concat([raw.subarray(0, 42), packWords(words), raw.subarray(42 + 4 * old.length)]);
  out.writeUInt32LE(out.length, 0);
  out.writeUInt32LE(4 * words.length + 4, 30);
  out.writeUInt32LE(words.length, 38);
  const w2 = record_words(out);
  if (w2 === null || !arrEq(w2, words) || !out.subarray(4, 26).equals(raw.subarray(4, 26)) || !sameTlvs(raw, out, tlvs, record_tlvs(out), shift)
    || !out.subarray(out.length - 12).equals(raw.subarray(raw.length - 12))) throw new fl.FeatureError('verify_failed');
  return [out, crc32(out)];
}

const rstrip = (s, chars) => { let e = s.length; while (e > 0 && chars.includes(s[e - 1])) e--; return s.slice(0, e); };

// A plate's 8 bytes (a latin1 string) as the game shows them (the padding off), or null for the placeholder and for
// bytes no plate has. Trailing NULs are padding, as the placeholder's is ("BOB  RU\0").
export function plate_text(b8) {
  if (rstrip(b8, ' \0') === PLACEHOLDER) return null;
  b8 = rstrip(b8, '\0').padEnd(PLATE_LEN, ' ');
  if (!_PLATE_BYTES.test(b8)) return null;
  return rstrip(b8, ' ') || null;
}

// 'set' for a plate the record holds, 'placeholder' for the game's "BOB  RU", null for bytes no plate has.
export function plate_state(b8) {
  if (b8 === null || b8 === undefined) return null;
  return rstrip(b8, ' \0') === PLACEHOLDER ? 'placeholder' : plate_text(b8) ? 'set' : null;
}

// [left, right]: a plate the player wrote, in the two parts plate_layout lays out. Refused: plate_characters,
// plate_too_long, bad_plate (see garage.py).
export function plate_halves(text) {
  if (typeof text !== 'string') throw new fl.FeatureError('bad_plate');
  if ([...text].some((c) => !PLATE_CHARS.includes(c) && c !== ' ')) throw new fl.FeatureError('plate_characters');
  if (text.length === PLATE_LEN && text[0] === ' ' && !text.slice(1).includes(' ')) text = text.slice(1);   // a block of 7 as read() shows it
  const m = _PLATE_TEXT.exec(text);
  if (!m) throw new fl.FeatureError('bad_plate');            // empty, a space at the start or the end, or a third group
  let left = m[1], right = m[2] ?? null;
  if (right === null) {
    const s = left;
    if (s.length > PLATE_LEN) throw new fl.FeatureError('plate_too_long');
    if (s.length > 2 * PLATE_HALF) return [s.slice(0, PLATE_HALF), s.slice(PLATE_HALF)];   // PLATE BLOCK: 7 or 8 across the emblem
    left = s.slice(0, Math.max(0, s.length - PLATE_HALF)); right = s.slice(Math.max(0, s.length - PLATE_HALF));
  }
  if (left.length > PLATE_HALF || right.length > PLATE_HALF) throw new fl.FeatureError('plate_too_long');
  if (!left || (left === 'BOB' && right === 'RU')) throw new fl.FeatureError('bad_plate');
  return [left, right];
}

// The 8 bytes of a plate's two parts as the game lays them out: the left half from position 1, padded to the emblem,
// the two positions under the emblem blank, the right half ending at position 8; a right part longer than 3 makes one
// block of the two, ending at position 8.
export function plate_layout(left, right) {
  if (right.length > PLATE_HALF) return (left + right).padStart(PLATE_LEN, ' ');
  return left.padEnd(PLATE_HALF, ' ') + ' '.repeat(PLATE_GAP) + right.padStart(PLATE_HALF, ' ');
}

// The 8 bytes of a plate the player wrote, in the game's layout (bad_plate for the placeholder).
export function plate_bytes(text) {
  const b8 = plate_layout(...plate_halves(text));
  if (rstrip(b8, ' \0') === PLACEHOLDER) throw new fl.FeatureError('bad_plate');
  return b8;
}

export const DONOR_BYTES = plate_bytes(DONOR_PLATE);

// A record's bytes (a Buffer) when it is {id, version 1, crc, bytes} as the game writes it, with a right CRC-32; else null.
export function _record_raw(rec) {
  if (!isDict(rec) || !setEq(setOf(rec), new Set([K_REC_ID, K_REC_VER, K_REC_CRC, K_REC_BYTES])) || !(rec[K_REC_VER] === 1 || rec[K_REC_VER] === true)) return null;
  if (![K_REC_ID, K_REC_CRC].every((k) => isInt(rec[k]))) return null;
  const x = rec[K_REC_BYTES];
  if (!isDict(x) || x.$content !== 'char_array' || !Array.isArray(x.$data) || !x.$data.every((c) => typeof c === 'number' && Number.isInteger(c) && c >= 0 && c <= 255)) return null;
  const raw = Buffer.from(x.$data);
  return crc32(raw) === u32(rec[K_REC_CRC]) ? raw : null;
}

// The u32 model hash at offset 20 of a valid vehicle record, or null.
export function _record_model(raw) {
  if (raw === null || raw === undefined || raw.length < 24 || raw.readUInt32LE(0) !== raw.length || raw.readUInt32LE(4) !== 0 || raw.readUInt32LE(8) !== 10 || raw.readUInt32LE(12) !== 1) return null;
  return raw.readUInt32LE(20);
}

// [display model hash or null, is_modded, slot_model_label or null]. When a modded vehicle stores a different catalogue
// model inside its record than its inventory spec item (an aircraft in a civilian car slot), the record's model.
// rec_by_id: Map {record id: [indexes]}.
export function _display_model(row, recs, rec_by_id) {
  const mi = FIRST_BY_ITEM().get(row.item);
  const mh_inv = mi ? mi.hash : null;
  const key = u32(row.cols[V_KEY]);
  let mh_rec = null;
  if (key) {
    const hits = rec_by_id.get(key) || [];
    if (hits.length === 1) mh_rec = _record_model(_record_raw(recs[hits[0]]));
  }
  if (mh_rec !== null && MODELS().has(mh_rec) && mh_rec !== mh_inv) return [mh_rec, true, mh_inv !== null ? model_label(mh_inv) : null];
  return [mh_inv, false, null];
}

// The record's plate_text word as 8 hex (PLATE WORD), or null when it has none.
export function _plate_word(raw) {
  const w = (record_words(raw) || []).find((x) => gpl.PLATE_TEXT_WORDS().has(x));
  return w === undefined ? null : hex(w);
}

// [raw, crc] of a record without its plate_text words: the plate the player chose is the one the game must show.
export const _drop_plate_words = (raw) => record_drop_words(raw, gpl.PLATE_TEXT_WORDS());

const _rec_index = (recs) => {
  const by_id = new Map();
  recs.forEach((rec, i) => { if (isDict(rec) && isInt(rec[K_REC_ID])) { const k = u32(rec[K_REC_ID]); if (!by_id.has(k)) by_id.set(k, []); by_id.get(k).push(i); } });
  return by_id;
};
export { _rec_index };

// Map {row GUID: {key, index, plate, why, offset, old, reverts, state, tested, word}} for every vehicle of inventory 0:
// the plate the save holds and why it can't be changed (why: null when it can; no_record, not_parked, shared, layout,
// street_record or no_plate). state: 'set', 'placeholder' or 'none'. A plate can be changed (PLATE_EDIT) when why is
// null (PS5-tested) or no_plate or street_record (1.51.0, not tested on a PS5 yet: tested false).
export function _plates(v, recs) {
  const by_id = _rec_index(recs);
  const refs = new Map();
  for (const inv of v.invs) {
    const obj = isDict(inv) ? (inv[K_VEH] || {}) : {};
    const d = isDict(obj[V_KEY]) ? dget(obj[V_KEY], '$data', []) : [];
    for (const x of d) if (isInt(x) && u32(x)) refs.set(u32(x), (refs.get(u32(x)) || 0) + 1);
  }
  const out = new Map();
  for (const r of v.vehicles) {
    const key = u32(r.cols[V_KEY]);
    const car = { key: key ? hex(key) : null, index: null, plate: null, why: null, offset: null, old: null,
      reverts: false, state: 'none', tested: true, word: null };
    out.set(r.guid, car);
    const par = v.by_guid.get(r.parent_guid);
    const cont = par !== undefined && par.slot === S_GARAGE ? v.by_guid.get(par.parent_guid) : undefined;
    const prop = cont !== undefined ? v.by_guid.get(cont.parent_guid) : undefined;
    if (!key) { car.why = 'no_record'; continue; }
    const ids = by_id.get(key) || [];
    if (prop === undefined || cont.slot === S_AMBIENT || !SPOT_INDEX.has(r.slot) || PROPERTIES().get(prop.item)?.kind === 'impound') {
      car.why = 'not_parked';
      // read-only display plate for cars outside a garage (phone/personal cars), without enabling edits
      if ((refs.get(key) || 0) === 1 && ids.length === 1) {
        const raw = _record_raw(recs[ids[0]]);
        const p = raw !== null ? record_plate(raw) : null;
        if (p !== null) { car.plate = plate_text(p[2]); car.state = plate_state(p[2]) || 'none'; car.word = _plate_word(raw); }
      }
      continue;
    }
    if (ids.length === 1) {                                   // shown even when it can't be changed
      const raw0 = _record_raw(recs[ids[0]]) || Buffer.alloc(0);
      const p = record_plate(raw0);
      if (p !== null) { car.plate = plate_text(p[2]); car.state = plate_state(p[2]) || 'none'; car.word = _plate_word(raw0); }
    }
    if ((refs.get(key) || 0) !== 1 || ids.length !== 1) { car.why = 'shared'; continue; }
    const i = car.index = ids[0];
    const raw = _record_raw(recs[i]);
    const m = FIRST_BY_ITEM().get(r.item);
    const p = raw !== null ? record_plate(raw) : null;
    if (p === null || m === undefined || !m.name || raw.readUInt32LE(16) !== J(m.name + '_base_spec')) { car.why = 'layout'; continue; }
    const form = p[0];
    car.offset = p[1]; car.old = p[2];
    car.plate = plate_text(car.old);
    car.why = form !== 'garage' ? 'street_record' : car.plate === null ? 'no_plate' : null;
    car.tested = car.why === null;
    // a plate whose last position is blank: the game reads that as "no plate" and keeps the car's registered plate
    car.reverts = car.why === null && (car.old[PLATE_LEN - 1] === ' ' || car.old[PLATE_LEN - 1] === '\0');
  }
  return out;
}

// The Vehicles section with each planned record's 8 plate bytes and its CRC-32 changed in place. A CRC the save writes
// signed stays signed.
export function _write_plates(t, recs, plan) {
  const [a] = fl.walk(t, fl.CODE, fl.key(SEC_VEH), K_RECORDS);
  const els = fl.elements(t, a);
  if (els.length !== recs.length) throw new fl.FeatureError('verify_failed');
  const edits = [];
  for (const p of plan) {
    const [ea] = els[p.index];
    const mem = new Map(fl.members(t, ea).map(([k, s, e]) => [k, [s, e]]));
    const old = recs[p.index];
    const raw = Buffer.from(old[K_REC_BYTES].$data);
    if (raw.toString('latin1', p.offset, p.offset + PLATE_LEN) !== p.old) throw new fl.FeatureError('verify_failed');
    raw.write(p.new, p.offset, PLATE_LEN, 'latin1');
    const crc = crc32(raw);
    const [span, toks] = fl.typed_values(t, mem.get(K_REC_BYTES)[0]);
    if (span === null || !arrEq(toks.map(Number), old[K_REC_BYTES].$data)) throw new fl.FeatureError('verify_failed');
    const toks2 = [...toks];
    for (let k = 0; k < PLATE_LEN; k++) toks2[p.offset + k] = String(raw[p.offset + k]);
    edits.push([span, toks2.join(',')]);
    const [cs, ce] = mem.get(K_REC_CRC);
    if (Number(t.slice(cs, ce)) !== Number(old[K_REC_CRC])) throw new fl.FeatureError('verify_failed');
    edits.push([[cs, ce], String(old[K_REC_CRC] < 0 ? _s32(crc) : crc)]);
    p.crc = crc;
    p.raw = raw;
  }
  for (const [[s, e], nw] of edits.sort((x, y) => y[0][0] - x[0][0])) t = t.slice(0, s) + nw + t.slice(e);
  return t;
}

// Plain-English labels of other mod-shop slots already populated under a vehicle row (read-only).
export function _installed_parts(model_name, kids) {
  if (!model_name || !kids || !kids.length) return [];
  const slots = new Set(kids.map((c) => c.slot));
  return INSTALLED_PART_SLOTS.filter(([suffix]) => slots.has(J(`slotid_vmod_${model_name}_base_${suffix}`))).map(([, label]) => label);
}

// Per-vehicle upgrade state for parked cars with a garage-form record and valid tag-1 word stream.
export function _upgrades(v, recs, cars) {
  const kids_by = new Map();
  for (const r of v.rows) { if (!kids_by.has(r.parent_guid)) kids_by.set(r.parent_guid, []); kids_by.get(r.parent_guid).push(r); }
  const by_item = BY_ITEM();
  const out = new Map();
  for (const r of v.vehicles) {
    const car = cars.get(r.guid) || { key: null, index: null, why: 'layout' };
    const why = car.why === null || car.why === 'no_plate' ? null : car.why;
    const m = by_item.get(r.item);
    const entry = { key: car.key, index: car.index, model: m ? m.name : null, why, installed: [], canAdd: [], blocked: [], slots: {} };
    out.set(r.guid, entry);
    if (why !== null) continue;
    const raw = _record_raw(recs[car.index]);
    const words = raw !== null ? record_words(raw) : null;
    if (words === null || m === undefined || !m.name) { entry.why = 'layout'; continue; }
    const wset = new Set(words);
    const kids = kids_by.get(r.guid) || [];
    for (const uid of UPGRADE_ORDER) {
      const u = UPGRADES[uid];
      const slot_h = J(`slotid_vmod_${m.name}_base_${u.slot}`);
      const items = kids.filter((c) => c.slot === slot_h).map((c) => c.item);
      const has_item = items.includes(u.item);
      const other = items.some((it) => it !== u.item);
      const has_word = wset.has(u.word);
      entry.slots[uid] = [slot_h, has_item, has_word];
      if (other) entry.blocked.push(uid);
      else if (has_word) entry.installed.push(uid);
      else entry.canAdd.push(uid);
    }
  }
  return out;
}

// ---------------------------------------------------------------- mods (MODS; EXPERIMENTAL)
export const MODS_NOTE = 'Experimental, not tested on a PS5: changes the visible parts of a parked car (or of a car you add) the '
  + "way the game writes a mod-shop purchase (the part in the car's record, the shop's item under the car). "
  + 'Back up your save first.';
export const MODS_NEW_NOTE = 'These slots are new in this version: experimental and not tested on a PS5. They are written the way '
  + 'the game writes a shop purchase.';

// [[slot suffix, part word or null]] of a "set" (MODS): {slot: part} or [[slot, part], ...]; a slot by its suffix or
// its hash, a part as 8 hex digits (or an int), null for the model's stock. mod_unknown_slot, mod_slot_twice,
// mod_unknown_part, bad_request.
export function _mod_set(raw) {
  let pairs;
  if (isDict(raw)) pairs = Object.entries(raw);
  else if (Array.isArray(raw) && raw.every((x) => Array.isArray(x) && x.length === 2)) pairs = raw.map((x) => [x[0], x[1]]);
  else throw new fl.FeatureError('bad_request');
  if (!pairs.length) throw new fl.FeatureError('bad_request');
  const labels = gmods.LABELS();
  const by_hash = new Map(Object.keys(labels).map((sl) => [hex(J(sl)), sl]));
  const out = [], seen = new Set();
  for (const [slot, part] of pairs) {
    if (typeof slot !== 'string') throw new fl.FeatureError('mod_unknown_slot');
    let low = slot.toLowerCase();
    low = low.startsWith('0x') ? low.slice(2) : low;
    const name = Object.hasOwn(labels, low) ? low : (by_hash.get(low) ?? null);
    if (name === null) throw new fl.FeatureError('mod_unknown_slot');
    if (seen.has(name)) throw new fl.FeatureError('mod_slot_twice');
    seen.add(name);
    out.push([name, part === null || part === undefined ? null : _hexid(part, 'mod_unknown_part')]);
  }
  return out;
}

const isTrackerPart = (part) => TRACKER_WORDS.has(part) || TRACKER_ITEMS.has(part) || OMITTED_PARTS.has(part);

// Refuse a set that the model can't take (MODS): mod_wrong_slot, mod_tracker, mod_unknown_part, mod_no_stock. Returns
// Map {slot: [word or null, item or 0]}. force (the Mod shop's experimental FORCE override, OFFLINE only) bypasses
// exactly mod_wrong_slot, mod_unknown_part and mod_no_stock; mod_tracker is still raised under force.
export function _check_mods(mh, pairs, force = false) {
  const sl = gmods.slots(mh);
  const ITEM = gmods.ITEM();
  const out = new Map();
  for (const [slot, part] of pairs) {
    if (!sl.has(slot)) {
      if (!force) throw new fl.FeatureError('mod_wrong_slot');
      if (part === null) { out.set(slot, [null, 0]); continue; }   // the stock on a slot the model lacks: nothing to write
      if (isTrackerPart(part) || TRACKER_ITEMS.has(ITEM.get(part) ?? 0)) throw new fl.FeatureError('mod_tracker');   // never, not even forced
      out.set(slot, [part, ITEM.get(part) ?? 0]);
      continue;
    }
    const d = sl.get(slot);
    if (part === null) {
      if (!d.nullable && !force) throw new fl.FeatureError('mod_no_stock');
      out.set(slot, [null, 0]);
      continue;
    }
    if (isTrackerPart(part)) throw new fl.FeatureError('mod_tracker');
    if (!d.options.includes(part)) {
      if (!force) {
        if ([...sl.values()].some((x) => x.options.includes(part)) || (gmods.LOOSE_SLOT().get(part) ?? slot) !== slot) throw new fl.FeatureError('mod_wrong_slot');
        throw new fl.FeatureError('mod_unknown_part');
      }
      if (TRACKER_ITEMS.has(ITEM.get(part) ?? 0)) throw new fl.FeatureError('mod_tracker');   // never, not even forced
      out.set(slot, [part, ITEM.get(part) ?? 0]);
      continue;
    }
    const item = ITEM.get(part) ?? 0;
    if (TRACKER_WORDS.has(part) || TRACKER_ITEMS.has(item)) throw new Error('assertion failed: tracker in a mod');
    out.set(slot, [part, item]);
  }
  return out;
}

// Map {slot: [the record's words in that slot]} for a model's mod slots (its options, a shared shop part of the slot,
// or a part of that slot of another model: PARTS FROM OTHER CARS).
export function _slot_words(mh, words) {
  const out = new Map();
  const other = _swap_slot_of();
  const LOOSE_SLOT = gmods.LOOSE_SLOT();
  for (const [slot, d] of gmods.slots(mh)) {
    const opts = new Set(d.options);
    out.set(slot, words.filter((w) => opts.has(w) || LOOSE_SLOT.get(w) === slot || other.get(w) === slot));
  }
  return out;
}

// Map {vehicle row GUID: state} of every vehicle's mods (MODS). state: key, index, model, why (null when the mods can
// be changed, else not_parked, no_record, shared, layout or no_slots), words, slots: Map {slot: {word, words, rows,
// slot, locked}}.
export function _car_mods(v, recs, cars = null) {
  cars = cars === null ? _plates(v, recs) : cars;
  const by_item = BY_ITEM();
  const out = new Map();
  for (const r of v.vehicles) {
    const car = cars.get(r.guid) || { key: null, index: null, why: 'layout' };
    const m = by_item.get(r.item);
    const why = car.why === null || car.why === 'no_plate' || car.why === 'street_record' ? null : car.why;   // MY MODS: street_record editable
    const st = { key: car.key, index: car.index, model: m ? m.hash : null, why, words: null, slots: new Map() };
    out.set(r.guid, st);
    if (why !== null) continue;
    const raw = _record_raw(recs[car.index]);
    const words = raw !== null ? record_words(raw) : null;
    if (words === null || m === undefined || !m.name || _record_model(raw) !== m.hash) { st.why = 'layout'; continue; }
    if (!gmods.slots(m.hash).size) { st.why = 'no_slots'; continue; }
    st.words = [...words];
    const kids = v.kids.get(r.guid) || [];
    for (const [slot, ws] of _slot_words(m.hash, words)) {
      const sh = J(`slotid_vmod_${m.name}_base_${slot}`);
      const rows = kids.filter((k) => k.slot === sh);
      const locked = ws.length > 1 || rows.length > 1 || rows.some((k) => k.list !== 1 || (v.kids.get(k.guid) || []).length);
      st.slots.set(slot, { word: ws.length === 1 ? ws[0] : null, words: ws, rows, slot: sh, locked });
    }
  }
  return out;
}

const trackerAdded = (words, before) => { const b = new Set(before); return words.some((w) => TRACKER_WORDS.has(w) && !b.has(w)); };

// What setting `want` (Map {slot: [word or null, item or 0]}) on a car of state st changes: [the record's new word
// list, rows to take out, rows to add as [item, slot id], [[slot, old word, new word]]]. mod_slot_locked.
export function _mod_changes(st, want) {
  const words = [...st.words];
  const remove = [], add = [], changes = [];
  for (const [slot, [nw, item]] of want) {
    const ss = st.slots.get(slot);
    if (ss.locked) throw new fl.FeatureError('mod_slot_locked');
    const old = ss.word;
    const want_item = nw !== null ? item : 0;
    const have = ss.rows.length ? ss.rows[0] : null;
    const rows_ok = (have === null && !want_item) || (have !== null && have.item === want_item);
    if (old === nw && rows_ok) continue;
    if (old !== nw) {
      if (old === null) words.push(nw);
      else if (nw === null) words.splice(words.indexOf(old), 1);
      else words[words.indexOf(old)] = nw;
    }
    if (!rows_ok) {
      if (have !== null) remove.push(have);
      if (want_item) add.push([want_item, ss.slot]);
    }
    changes.push([slot, old, nw]);
  }
  if (trackerAdded(words, st.words) || add.some(([i]) => TRACKER_ITEMS.has(i))) throw new fl.FeatureError('verify_failed');   // TRACKERS
  return [words, remove, add, changes];
}

// MY MODS: PART SWAP. Parts of any car put on a parked car (EXPERIMENTAL, NOT TESTED ON A PS5).
export const SWAP_MAX = 400;
export const SWAP_ROW_SLOTS = ['engine', 'brakediscs'];   // MY MODS: performance rows a swap may replace

export function _swap_spec(raw) {
  if (!isDict(raw) || Object.keys(raw).some((k) => !['put', 'drop', 'rows'].includes(k))) throw new fl.FeatureError('bad_request');
  let put = raw.put || [];
  let drop = raw.drop || [];
  let rows = raw.rows || [];                            // MY MODS: performance rows [{item: hex, slot: 'engine'|'brakediscs'}]
  if (!Array.isArray(rows) || rows.length > 4 || rows.some((x) => !isDict(x) || !setEq(setOf(x), new Set(['item', 'slot'])) || !SWAP_ROW_SLOTS.includes(x.slot))) throw new fl.FeatureError('bad_request');
  rows = rows.map((x) => ({ item: _hexid(x.item, 'mod_unknown_part'), slot: x.slot }));
  if (rows.some((x) => !x.item || TRACKER_ITEMS.has(x.item)) || new Set(rows.map((x) => x.slot)).size !== rows.length) throw new fl.FeatureError('mod_unknown_part');
  if (!Array.isArray(put) || !Array.isArray(drop) || !(put.length || drop.length || rows.length) || put.length + drop.length > SWAP_MAX) throw new fl.FeatureError('bad_request');
  put = put.map((w) => _hexid(w, 'mod_unknown_part'));
  drop = drop.map((w) => _hexid(w, 'mod_unknown_part'));
  if ([...put, ...drop].some((w) => !w)) throw new fl.FeatureError('mod_unknown_part');
  if (put.some(isTrackerPart)) throw new fl.FeatureError('mod_tracker');
  return { put: [...new Set(put)], drop: [...new Set(drop.filter((w) => !put.includes(w)))], rows };
}

// [new words, rows to take out] for a PART SWAP on a car of state st (_car_mods).
export function _swap_changes(st, sw) {
  const words = [...st.words];
  const slot_of = new Map();
  for (const [slot, ss] of st.slots) for (const w of ss.words) slot_of.set(w, slot);
  const opts = new Map([...g154.slots(st.model)].map(([slot, d]) => [slot, new Set(d.options)]));   // MY MODS: 1.54's slot data
  const L154 = g154.LOOSE_SLOT();
  const drop = new Set(sw.drop);
  const put = [], taken = new Set();
  for (const w of sw.put) {                            // a shop part of one of the model's slots: that slot's old word out
    const slots = [...opts].filter(([slot, o]) => o.has(w) || L154.get(w) === slot).map(([slot]) => slot);
    if (slots.some((sl) => taken.has(sl))) continue;   // one part per slot: the first put for a slot wins
    for (const sl of slots) taken.add(sl);
    put.push(w);
    for (const slot of slots) for (const x of st.slots.get(slot)?.words || []) if (x !== w) drop.add(x);
  }
  sw = { ...sw, put };
  for (const w of TRACKER_WORDS.keys()) drop.delete(w);
  let remove = [];
  const gone_slots = new Set();
  for (const w of drop) {
    const sl = slot_of.get(w);
    if (sl && opts.has(sl) && !gone_slots.has(sl)) {   // MY MODS: only slots 1.54 knew
      const ss = st.slots.get(sl);
      if (ss.rows.some((k) => k.list !== 1)) throw new fl.FeatureError('mod_slot_locked');
      remove = remove.concat(ss.rows);
      gone_slots.add(sl);
    }
  }
  let at = words.findIndex((w) => drop.has(w));
  const kept = words.filter((w) => !drop.has(w));
  if (at >= 0) at = words.slice(0, at).filter((w) => !drop.has(w)).length;
  const nw = sw.put.filter((w) => !kept.includes(w));
  kept.splice(at >= 0 ? at : kept.length, 0, ...nw);
  if (trackerAdded(kept, st.words)) throw new fl.FeatureError('verify_failed');
  return [kept, remove];
}

// The parked cars whose mods to change: [{guid, row, state, words, remove, add, changes, want, swap, force}].
export function _plan_mods(req, v, state) {
  const plan = [];
  for (const e of req.mods) {
    const hits = v.vehicles.filter((r) => u32(r.cols[V_KEY]) === e.key);
    if (!hits.length) throw new fl.FeatureError('stale_item');
    if (hits.length !== 1) throw new fl.FeatureError('record_shared');
    const r = hits[0];
    let st = state.get(r.guid);
    if (st.why !== null) throw new fl.FeatureError('read_only');
    if (e.mmswap !== undefined) {                       // MY MODS: PART SWAP (Merge Cars)
      let [words, remove] = _swap_changes(st, e.mmswap);
      const add = [];
      const name = MODELS().get(st.model)?.name ?? null;
      for (const x of e.mmswap.rows || []) {           // MY MODS: a performance row (engine, brake discs) put in place
        if (!name) throw new fl.FeatureError('read_only');
        const sh = J(`slotid_vmod_${name}_base_${x.slot}`);
        const old = (v.kids.get(r.guid) || []).filter((k) => k.slot === sh);
        if (old.some((k) => k.list !== 1 || (v.kids.get(k.guid) || []).length)) throw new fl.FeatureError('mod_slot_locked');
        if (old.length === 1 && old[0].item === x.item) continue;
        remove = remove.concat(old.filter((k) => !remove.includes(k)));
        add.push([x.item, sh]);
      }
      if (!arrEq(words, st.words) || remove.length || add.length) {
        plan.push({ guid: r.guid, row: r, state: st, words, remove, add, changes: [], want: new Map(), swap: new Set(), mmswap: e.mmswap });
      }
      continue;
    }
    const force = Boolean(e.force);
    const want = _check_mods(st.model, e.set, force);
    const swap = e.swap && e.swap.length ? _check_partswap(st.model, e.swap) : new Map();
    for (const [k, x] of swap) want.set(k, x);
    if (force) st = _forced_slots(st, r, v, want);     // FORCE: a slot state for a forced slot the model has no entry for
    const [words, remove, add, changes] = _mod_changes(st, want);
    if (changes.length) plan.push({ guid: r.guid, row: r, state: st, words, remove, add, changes, want, swap: new Set(swap.keys()), force });
  }
  return plan;
}

// st (a _car_mods state) adjusted for a forced write (FORCE): a slot the model has no entry for gets a synthetic
// state, and a forced word already in the record (but not attributed to the slot) counts as held there already, so a
// forced write is idempotent. Applied only under force.
export function _forced_slots(st, r, v, want) {
  const name = MODELS().get(st.model).name;
  const kids = v.kids.get(r.guid) || [];
  st = { ...st, slots: new Map(st.slots) };
  for (const [slot, [nw]] of want) {
    let ss = st.slots.get(slot);
    if (ss === undefined) {
      const sh = J(`slotid_vmod_${name}_base_${slot}`);
      const rows = kids.filter((k) => k.slot === sh);
      const locked = rows.length > 1 || rows.some((k) => k.list !== 1 || (v.kids.get(k.guid) || []).length);
      ss = { word: null, words: [], rows, slot: sh, locked };
      st.slots.set(slot, ss);
    }
    if (nw !== null && !ss.words.includes(nw) && st.words.includes(nw)) st.slots.set(slot, { ...ss, word: nw, words: [nw] });
  }
  return st;
}

// Records changed in place (sets, specs, ...) checked against what they must be: only those records, each with the new
// bytes and CRC, the rest of the section as it was.
function _check_record_edits(whole, whole2, old, edited, indexes) {
  const expect = [...old];
  for (const [idx, [raw_bytes, crc]] of edited) {
    expect[idx] = { ...old[idx], [K_REC_CRC]: old[idx][K_REC_CRC] < 0 ? _s32(crc) : crc, [K_REC_BYTES]: { $content: 'char_array', $data: [...raw_bytes] } };
  }
  const rest = (w) => Object.fromEntries(Object.entries(w).filter(([k]) => k !== K_RECORDS));
  if (!pyEqual(whole2[K_RECORDS], expect) || !setEq(new Set(edited.keys()), new Set(indexes)) || !pyEqual(rest(whole2), rest(whole))) throw new fl.FeatureError('verify_failed');
}

const _veh_records = (vt) => {
  let whole, old;
  try {
    whole = fl.payload(vt, SEC_VEH);
    old = whole[K_RECORDS];
    if (!Array.isArray(old)) throw new TypeError();
  } catch (e) {
    if (layoutErrors(e)) throw new fl.FeatureError('garage_layout');
    throw e;
  }
  return [whole, old];
};

// Change the mods of each parked car req.mods names (MODS; EXPERIMENTAL): the rows of the changed slots taken out, the
// new rows added under the car, and the record's word list set. Checked and read back. Returns [new Buffer, log].
export function _apply_mods(b, req) {
  const s = new fl.Save(b);
  let t = s.text(SEC_INV);
  let v = _view(t);
  const [, recs] = _veh_records(s.text(SEC_VEH));
  const plan = _plan_mods(req, v, _car_mods(v, recs));
  if (!plan.length) return [b, []];
  const v0 = v;
  const removed = plan.flatMap((p) => p.remove);
  if (removed.length) {
    const lay = _remove_layout(v, removed);
    const t2 = _remove_inventory(t, v, lay);
    _verify_inventory(t2, v, _expected_after_remove(v, lay));
    s.set_text(SEC_INV, t2);
    t = t2; v = _view(t2);
  }
  const new_rows = plan.flatMap((p) => p.add.map(([item, slot]) => [p.guid, item, slot]));
  if (new_rows.length) {
    _item_check(v.items.length, new_rows.length);
    const guids = new _Guids(_context(s, v).guids, v.own_hi);
    const block = guids.block(new_rows.length);
    const rows = block.map((g, i) => _main_row(g, new_rows[i][0], new_rows[i][1], new_rows[i][2]));
    const [t2, new_parents, items, main, veh] = _write_inventory(t, v, rows);
    _verify_inventory(t2, v, _expected_inventory(v, main, veh, new_parents, items));
    s.set_text(SEC_INV, t2);
  }
  const vt = s.text(SEC_VEH);
  const whole = fl.payload(vt, SEC_VEH);
  const old = whole[K_RECORDS];
  const sets = plan.filter((p) => !arrEq(p.words, p.state.words)).map((p) => ({ index: p.state.index, words: p.words }));
  if (sets.length) {
    const [vt2, edited] = _write_record_edits(vt, old, [], [], [], sets);
    _check_record_edits(whole, fl.payload(vt2, SEC_VEH), old, edited, sets.map((x) => x.index));
    s.set_text(SEC_VEH, vt2);
  }
  const out = s.build();
  // Read back. Structural integrity is always enforced (even forced); the per-slot read-back is relaxed under force
  // (a forced part the model's data does not list is logged as 'forcedNotRead', an accepted risk).
  const s2 = new fl.Save(out);
  const v2 = _view(s2.text(SEC_INV));
  const recs2 = fl.payload(s2.text(SEC_VEH), SEC_VEH)[K_RECORDS];
  const after = _car_mods(v2, recs2);
  const noP = (c) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== P));
  const rowT = (k) => [k.guid, k.item, k.slot];
  const rk = (x) => x.join(',');
  for (const p of plan) {
    const r = p.row, st = p.state, force = p.force;
    const r2 = v2.by_guid.get(r.guid), st2 = after.get(r.guid);
    const gone = new Set(p.remove.map((k) => k.guid));
    const changed_slots = new Set(p.changes.map((x) => x[0]));
    if (r2 === undefined || st2 === undefined || st2.why !== null || !arrEq(st2.words, p.words) || !pyEqual(noP(r2.cols), noP(r.cols)) || r2.parent_guid !== r.parent_guid) throw new fl.FeatureError('verify_failed');
    const before_rows = (v0.kids.get(r.guid) || []).filter((k) => !gone.has(k.guid)).map(rowT).sort(cmpTuple);
    const after_rows = (v2.kids.get(r.guid) || []).map(rowT).sort(cmpTuple);
    const bset = new Set(before_rows.map(rk));
    const added = after_rows.filter((x) => !bset.has(rk(x)));
    const aset = new Set(added.map(rk));
    const addedPairs = added.map(([, i, sl]) => [i, sl]).sort(cmpTuple), planned = p.add.map((x) => [...x]).sort(cmpTuple);
    if (addedPairs.length !== planned.length || addedPairs.some((x, i) => rk(x) !== rk(planned[i])) || rk(after_rows.filter((x) => !aset.has(rk(x))).map(rk)) !== rk(before_rows.map(rk))
      || added.some(([, i]) => TRACKER_ITEMS.has(i))) throw new fl.FeatureError('verify_failed');
    const forced_not_read = [];
    for (const [slot, [word, item]] of p.want) {
      const ss = st2.slots.get(slot);
      const ok = ss !== undefined && ss.word === word && !(changed_slots.has(slot)
        && rk(ss.rows.map((k) => k.item)) !== rk(word !== null && item ? [item] : []));
      if (!ok) {
        if (!force) throw new fl.FeatureError('verify_failed');
        forced_not_read.push(slot);                    // the model does not list this part: written, but not read back
      }
    }
    if (trackerAdded(st2.words, st.words)) throw new fl.FeatureError('verify_failed');
    p.forcedNotRead = forced_not_read;
  }
  const log = [];
  const LABELS = gmods.LABELS();
  for (const p of plan) {
    const r = p.row;
    const cont = v0.by_guid.get(v0.by_guid.get(r.parent_guid).parent_guid);
    const mh = p.state.model;
    const where = `${model_label(mh)} (${property_label(v0.by_guid.get(cont.parent_guid).item)}, spot ${SPOT_INDEX.get(r.slot) + 1})`;
    if (p.mmswap !== undefined) {                       // MY MODS: PART SWAP (Merge Cars)
      const ws = new Set(p.words), os = new Set(p.state.words);
      log.push({ what: 'garage', step: 'mods', model: hex(mh), key: p.state.key,
        label: `Parts from other cars (experimental): ${where}`,
        from: `${[...os].filter((w) => !ws.has(w)).length} parts out`, to: `${[...ws].filter((w) => !os.has(w)).length} parts in`,
        rows: { added: 0, removed: p.remove.length }, experimental: true, tested: false });
      continue;
    }
    const swapped = p.changes.filter(([sl]) => p.swap.has(sl)).map(([sl]) => sl);
    const entry = { what: 'garage', step: 'mods', model: hex(mh), key: p.state.key,
      label: `${swapped.length ? 'Mods and parts from other cars' : 'Mods'} (experimental): ${where}`,
      from: p.changes.map(([sl, o]) => `${LABELS[sl]} ${o !== null ? hex(o) : 'stock'}`).join(', '),
      to: p.changes.map(([sl, , n]) => `${LABELS[sl]} ${n !== null ? hex(n) : 'stock'}`).join(', '),
      mods: Object.fromEntries(p.changes.map(([sl, , n]) => [sl, n !== null ? hex(n) : null])),
      rows: { added: p.add.length, removed: p.remove.length }, experimental: true, tested: false };
    if (p.force) { entry.forced = true; entry.forcedNotRead = (p.forcedNotRead || []).map((sl) => LABELS[sl] ?? sl); }
    log.push(entry);
    if (swapped.length) {                               // PARTS FROM OTHER CARS: each part's grade, as the page showed it
      entry.partSwaps = Object.fromEntries(swapped.map((sl) => [sl, { part: hex(p.want.get(sl)[0]), grade: partswap_grade(mh, p.want.get(sl)[0])[0] }]));
    }
  }
  return [out, log];
}

// read()'s view of a car's mods: {words: the record's words less tracker words, slots: {slot: {part, item, locked}}};
// null when they can't be changed.
export function _mods_view(st) {
  if (!st || st.why !== null) return null;
  const own = gmods.slots(st.model);
  const out = { words: st.words.filter((w) => !TRACKER_WORDS.has(w)).map(hex), slots: {} };
  for (const [sl, ss] of st.slots) {
    out.slots[sl] = { part: ss.word !== null ? hex(ss.word) : null, item: ss.rows.length === 1 ? hex(ss.rows[0].item) : null, locked: ss.locked };
  }
  for (const [sl, ss] of st.slots) {                    // PARTS FROM OTHER CARS: a part of another model there
    if (ss.word !== null && !own.get(sl).options.includes(ss.word) && _swap_slot_of().has(ss.word)) {
      out.slots[sl].other = hex(_swap_index()[1].get(ss.word) ?? st.model);   // the first model with it
    }
  }
  return out;
}

// read()'s mod slots of a model (MODS): [{slot, hash, label, stock, options, nullable, new, model3d}] in the editor's
// order. new: a 1.55.0 slot (not tested on a PS5); model3d: false for a slot with no 3D part of its own.
export function _mod_catalogue(mh) {
  const LABELS = gmods.LABELS();
  return [...gmods.slots(mh)].map(([sl, d]) => ({ slot: sl, hash: hex(J(sl)), label: LABELS[sl], stock: d.stock.map(hex),
    options: d.options.map(hex), nullable: d.nullable, new: gmods.NEW().has(sl), model3d: !gmods.NOT_3D().has(sl) }));
}

// The mod editor's catalogue (MODS; EXPERIMENTAL) for some models (hashes or hex): {experimental, tested, note,
// newNote, slots, models: {model hex: _mod_catalogue}, names: {part hex: the game's name}, groups: {rim hex: wheel type}}.
export function mod_catalogue(models) {
  const out = {}, names = {}, groups = {};
  const NAME = gmods.NAME(), GROUP = gmods.GROUP();
  for (const x of models) {
    let mh;
    try { mh = _hexid(x, 'bad_request'); } catch (e) { if (e instanceof fl.FeatureError) continue; throw e; }
    if (gmods.slots(mh).size) {
      out[hex(mh)] = _mod_catalogue(mh);
      for (const d of gmods.slots(mh).values()) {
        for (const w of d.options) {
          if (NAME.has(w)) names[hex(w)] = NAME.get(w);
          if (GROUP.has(w)) groups[hex(w)] = GROUP.get(w);
        }
      }
    }
  }
  return { experimental: true, tested: false, note: MODS_NOTE, newNote: MODS_NEW_NOTE,
    slots: gmods.SLOTS().map(([sl, lab]) => ({ slot: sl, hash: hex(J(sl)), label: lab, new: gmods.NEW().has(sl) })),
    models: out, names, groups };
}

// The part words of a build: a garagestock entry (or a police look), a standout or configuration look, or a donor record.
export function _build_words(d) {
  if (d.kind === 'stock') {
    if (d.parts !== undefined && d.parts !== null) return d.parts.map(u32);
    const b = hexToBuf(d.parts_hex);
    const out = [];
    for (let k = 0; k + 4 <= b.length; k += 4) out.push(b.readUInt32LE(k));
    return out;
  }
  return [...(record_words(hexToBuf(d.hex)) || [])];
}

// A build with the mods of an add set (MODS): [d2, rows [item, slot id, false] the game keeps for the bought parts].
// [d, []] without mods. mod_slot_locked: the build holds a slot twice.
export function _mods_for_build(mh, d, pairs) {
  if (!pairs || !pairs.length) return [d, []];
  const want = _check_mods(mh, pairs);
  const name = MODELS().get(mh).name;
  const words = _build_words(d);
  const st = { words, slots: new Map() };
  for (const [slot, ws] of _slot_words(mh, words)) {
    st.slots.set(slot, { word: ws.length === 1 ? ws[0] : null, words: ws, rows: [], slot: J(`slotid_vmod_${name}_base_${slot}`), locked: ws.length > 1 });
  }
  const [nw, , add] = _mod_changes(st, want);
  if (nw.some((w) => TRACKER_WORDS.has(w))) throw new fl.FeatureError('verify_failed');   // TRACKERS: never written
  let d2;
  if (d.kind === 'stock') d2 = { ...d, parts_hex: packWords(nw).toString('hex'), words: nw.length, bytes: d.bytes + 4 * (nw.length - words.length) };
  else {
    const [raw, crc] = record_set_words(hexToBuf(d.hex), nw);
    d2 = { ...d, hex: raw.toString('hex'), crc, words: nw.length, bytes: raw.length };
  }
  return [d2, add.map(([item, slot]) => [item, slot, false])];
}

// ---------------------------------------------------------------- parts from other cars (PARTS FROM OTHER CARS; EXPERIMENTAL)
export const PARTSWAP_NOTE = 'Experimental, not tested on a PS5: fits a part of another model on a parked car, written the way the '
  + 'game writes a mod. Whether the game shows or keeps a part of another model is not known. Keep a backup '
  + 'of your save.';
export const PARTSWAP_NEVER = new Set([...TRACKER_WORDS.keys(), ...TRACKER_ITEMS.keys(), ...CALLED_TRACKER_WORDS.keys(), ...OMITTED_PARTS]);

// [Map {part word: slot}, Map {part word: the first model with it among its options}] over every model's own parts in
// gps.SLOTS: not the shop's shared parts nor a tracker word.
export const _swap_index = memo(() => {
  const slot_of = new Map(), donor = new Map();
  const LOOSE_SLOT = gmods.LOOSE_SLOT(), SLOTS = gps.SLOT_SET();
  for (const mh of [...gmods.MODS().keys()].sort((a, b) => a - b)) {
    for (const [slot, d] of gmods.slots(mh)) {
      if (!SLOTS.has(slot)) continue;
      for (const w of d.options) {
        if (!PARTSWAP_NEVER.has(w) && !LOOSE_SLOT.has(w)) {
          slot_of.set(w, slot);
          if (!donor.has(w)) donor.set(w, mh);
        }
      }
    }
  }
  return [slot_of, donor];
});
export const _swap_slot_of = () => _swap_index()[0];

// [grade, why] of fitting part on model mh: ['own', null], ['fits', null], ['mayNotShow', 'mount_unknown' |
// 'mount_missing'], ['unsupported', 'no_slot' | 'not_a_part'].
export function partswap_grade(mh, part) {
  const slot = _swap_slot_of().get(part);
  if (slot === undefined) return ['unsupported', 'not_a_part'];
  const sl = gmods.slots(mh).get(slot);
  if (sl === undefined) return ['unsupported', 'no_slot'];
  if (sl.options.includes(part)) return ['own', null];
  const mount = gps.MOUNT().get(part), known = gps.known(mh);
  if (!mount || !mount.size || !known.size) return ['mayNotShow', 'mount_unknown'];
  return [...mount].every((x) => known.has(x)) ? ['fits', null] : ['mayNotShow', 'mount_missing'];
}

// Refuse a PARTS FROM OTHER CARS set that model mh can't take: mod_tracker, mod_wrong_slot, mod_unknown_part,
// partswap_unsupported. Returns Map {slot: [word, item or 0]}.
export function _check_partswap(mh, pairs) {
  const sl = gmods.slots(mh), slot_of = _swap_slot_of();
  const out = new Map();
  for (const [slot, part] of pairs) {
    if (PARTSWAP_NEVER.has(part)) throw new fl.FeatureError('mod_tracker');
    if (!gps.SLOT_SET().has(slot)) throw new fl.FeatureError('mod_wrong_slot');
    if (slot_of.get(part) !== slot) {
      throw new fl.FeatureError(slot_of.has(part) || (gmods.LOOSE_SLOT().get(part) ?? slot) !== slot ? 'mod_wrong_slot' : 'mod_unknown_part');
    }
    const [grade] = partswap_grade(mh, part);
    if (grade === 'unsupported') throw new fl.FeatureError('partswap_unsupported');
    const item = grade === 'own' ? (gmods.ITEM().get(part) ?? 0) : 0;
    if (TRACKER_ITEMS.has(item)) throw new fl.FeatureError('mod_tracker');
    if (!sl.has(slot) || TRACKER_WORDS.has(part)) throw new Error('assertion failed: part swap slot');
    out.set(slot, [part, item]);
  }
  return out;
}

const _donorsCache = new Map();
// [[donor, parts, fits], ...]: each other model with own parts for model mh's slots of gps.SLOTS.
export function _partswap_donors(mh) {
  if (_donorsCache.has(mh)) return _donorsCache.get(mh);
  const sl = gmods.slots(mh);
  const out = [];
  for (const d of [...gmods.MODS().keys()].sort((a, b) => a - b)) {
    if (d === mh) continue;
    let n = 0, fits = 0;
    for (const [s, x] of gmods.slots(d)) {
      if (sl.has(s) && gps.SLOT_SET().has(s)) {
        for (const w of x.options) {
          if (!sl.get(s).options.includes(w) && _swap_slot_of().has(w)) {
            n += 1;
            fits += partswap_grade(mh, w)[0] === 'fits' ? 1 : 0;
          }
        }
      }
    }
    if (n) out.push([d, n, fits]);
  }
  if (_donorsCache.size >= 64) _donorsCache.delete(_donorsCache.keys().next().value);
  _donorsCache.set(mh, out);
  return out;
}

// The Mod shop's parts from other cars for a model (PARTS FROM OTHER CARS, EXPERIMENTAL): {experimental, tested, note,
// model, slots, donors: [{model, label, parts, fits}], and with donor: donor, parts: [{slot, part, name, grade, why}],
// unsupported}. bad_request for a model without such slots.
export function partswap_catalogue(model, donor = null) {
  const mh = _hexid(model, 'bad_request');
  const sl = mh ? [...gmods.slots(mh)].filter(([s]) => gps.SLOT_SET().has(s)) : [];
  if (!sl.length) throw new fl.FeatureError('bad_request');
  const dh = donor !== null && donor !== undefined ? _hexid(donor, 'bad_request') : null;
  const LABELS = gmods.LABELS();
  const out = { experimental: true, tested: false, note: PARTSWAP_NOTE, model: hex(mh),
    slots: sl.map(([s]) => ({ slot: s, label: LABELS[s] })),
    donors: _partswap_donors(mh).map(([d, n, f]) => ({ model: hex(d), label: model_label(d), parts: n, fits: f })) };
  if (dh !== null) {
    if (dh === mh || !gmods.MODS().has(dh)) throw new fl.FeatureError('bad_request');
    const parts = [];
    let unsupported = 0;
    for (const [s, x] of gmods.slots(dh)) {
      if (!gps.SLOT_SET().has(s)) continue;
      for (const w of x.options) {
        if (!_swap_slot_of().has(w)) continue;         // the shop's shared parts: MODS', where the model takes them
        const [grade, why] = partswap_grade(mh, w);
        if (grade === 'own') continue;
        if (grade === 'unsupported') unsupported += 1;
        parts.push({ slot: s, part: hex(w), name: gmods.NAME().get(w) ?? null, grade, why });
      }
    }
    Object.assign(out, { donor: hex(dh), parts, unsupported });
  }
  return out;
}

// A character registration for "owner" (OWNERS): 'jason', 'lucia', or null/'' for shared (0).
export function _owner_val(raw) {
  if (raw === null || raw === undefined || raw === '') return 0;
  if (typeof raw === 'string' && Object.hasOwn(OWNER_MAP, raw.toLowerCase())) return OWNER_MAP[raw.toLowerCase()];
  throw new fl.FeatureError('bad_request');
}

// The cars whose V_OWNER (character registration: Jason, Lucia, or Shared 0) to update: [[row, old, new]].
export function _plan_owners(req, v) {
  if (!req.owners.length) return [];
  const plan = [];
  for (const e of req.owners) {
    let r;
    if (e.kind === 'guid') {
      r = v.by_guid.get(e.val);
      if (r === undefined || r.list !== 2) throw new fl.FeatureError('stale_item');
    } else {
      const hits = v.vehicles.filter((x) => u32(x.cols[V_KEY]) === e.val);
      if (!hits.length) throw new fl.FeatureError('stale_item');
      if (hits.length !== 1) throw new fl.FeatureError('record_shared');
      r = hits[0];
    }
    // OWNERS: only a car parked in a garage spot, and only from a value the game writes there (0, Jason, Lucia)
    if (!r.cols[V_PROP] || !SPOT_INDEX.has(u32(r.cols[V_PARK])) || r.cols[V_IMPOUND] || !OWNER_LABEL.has(u32(r.cols[V_OWNER]))) throw new fl.FeatureError('read_only');
    const old = r.cols[V_OWNER];
    const nw = _s32(e.owner);
    if (old !== nw) plan.push([r, old, nw]);
  }
  return plan;
}

// Update V_OWNER in place for each planned vehicle row, verifying every other row and column is unchanged.
export function _write_owners(t, v, plan) {
  const k = `"${K_VEH}":`;
  for (const [r, old, nw] of plan) {
    const vs = t.indexOf(k, money._main(t, 0)) + k.length;
    if (vs < k.length) throw new fl.FeatureError('garage_layout');
    const cols = new Map(fl.members(t, vs).map(([kk, a]) => [kk, a]));
    if (!arrEq([...cols.keys()], VEH_COLUMNS)) throw new fl.FeatureError('garage_layout');
    t = fl.typed_set(t, cols.get(V_OWNER), r.pos, _tok(old), _tok(nw));
  }
  const v2 = _view(t);
  const want = new Map(plan.map(([r, , nw]) => [r.guid, nw]));
  if (v2.rows.length !== v.rows.length) throw new fl.FeatureError('verify_failed');
  v.rows.forEach((a, i) => {
    const b = v2.rows[i];
    if (a.list !== b.list || a.guid !== b.guid || a.parent_guid !== b.parent_guid || a.item !== b.item || a.slot !== b.slot) throw new fl.FeatureError('verify_failed');
    if (a.list === 2) {
      const exp = { ...a.cols, ...(want.has(a.guid) ? { [V_OWNER]: want.get(a.guid) } : {}) };
      if (!pyEqual(b.cols, exp)) throw new fl.FeatureError('verify_failed');
    } else if (!pyEqual([a.qty, a.eq], [b.qty, b.eq])) throw new fl.FeatureError('verify_failed');
  });
  if (!arrEq(v2.items, v.items) || !arrEq(v2.parents, v.parents)) throw new fl.FeatureError('verify_failed');
  return [t, v2];
}

export const MOVE_OUT_BITS = 0x400 | 0x800 | 0x1000;     // a car out of its garage or at a shop (RED TAG: transient bits)

// Why a vehicle row can't be moved to another garage spot (MOVING CARS), or null: not_parked, story_parking, car_out,
// called_car, one_spot.
export function _move_why(v, r, main_garage, recs, rec_by_id) {
  const [where, spot] = _locate_vehicle(v, r, main_garage);
  if (where !== 'garage' || spot === null || r.cols[V_IMPOUND]) return 'not_parked';
  if (spot[1]) return 'story_parking';
  if (Number(r.cols[V_BITS]) & MOVE_OUT_BITS) return 'car_out';
  const [mh, modded] = _display_model(r, recs, rec_by_id);
  if (modded || CALLABLE().has(mh) || AIRCRAFT().has(mh)) return 'called_car';
  const par = v.by_guid.get(r.parent_guid);
  if ((GARAGES.get(par ? par.item : null) ?? 0) < 2) return 'one_spot';   // a car moves within its own garage only
  return null;
}

// GitHub #186: a standout's bad_spot names the garage and why it can't take one, as the refusal's detail
export const STANDOUT_SPOT_WHY = { edition: "it's an edition garage", safehouse: "it's a story safehouse",
  unavailable: "it's a garage the game never sells", story: "it's a story property" };

// bad_spot's detail for a standout (STANDOUT VEHICLES): the garage's name and why that spot can't take one.
export function _standout_spot_why(pid, ambient = false, given = false) {
  const p = PROPERTIES().get(pid);
  let name = property_label(pid);
  if (p && p.kind === 'edition') name = name.split(' (')[0];   // "Crosstown Garage (GTA+: ...)": the name the page shows
  const why = ambient ? "it's a spot in the parking outside, not inside the garage"
    : given ? "it's given in this edit, and a standout goes only in a garage the save already owns"
      : (STANDOUT_SPOT_WHY[p ? p.kind : ''] ?? "it isn't a standard garage");
  return `${name} can't take a standout: ${why}. A standout goes only in an indoor spot of a standard garage you own.`;
}

// A standout look goes in an indoor spot of a standard garage only, as an add of one does (STANDOUT VEHICLES).
export const _move_spot_ok = (r, g) => !standout.BY_PRESET().has(u32(r.cols[V_PRESET])) || (g.kind === 'garage' && !g.ambient);

// MOVING CARS: [[row, old spot, new spot, new garage]] for each parked car whose spot the moves change, in the vehicle
// list's order. A car standing in the target spot goes to the moved car's spot (a swap).
export function _plan_moves(req, v, recs) {
  if (!req.moves.length) return [];
  const main_garage = new Set(_garages(v).map((g) => gKey(g.pid, g.ambient)));
  const rec_by_id = _rec_index(recs);
  const garages = new Map(_garages(v).map((g) => [gKey(g.pid, g.ambient), g]));
  const at = new Map(), where = new Map();             // spot -> row, row GUID -> spot (as the moves leave them)
  const held = new Set();                              // spots an edition car holds: never a move's
  for (const r of v.vehicles) {
    const [loc, spot] = _locate_vehicle(v, r, main_garage);
    if (loc === 'garage' && spot !== null) {
      if (!at.has(spotKey(spot))) at.set(spotKey(spot), r);
      where.set(r.guid, spot);
    } else if (loc === 'exclusive' && spot !== null) {
      held.add(spotKey([spot[0], false, spot[2]])); held.add(spotKey([spot[0], true, spot[2]]));
    }
  }
  const orig = new Map(where);
  for (const mv of req.moves) {
    let r;
    if (mv.kind === 'guid') {
      r = v.by_guid.get(mv.val);
      if (r === undefined || r.list !== 2) throw new fl.FeatureError('stale_item');
    } else {
      const hits = v.vehicles.filter((x) => u32(x.cols[V_KEY]) === mv.val);
      if (!hits.length) throw new fl.FeatureError('stale_item');
      if (hits.length !== 1) throw new fl.FeatureError('record_shared');
      r = hits[0];
    }
    if (where.has(r.guid) && spotKey(where.get(r.guid)) === spotKey(mv.to)) continue;   // there already
    if (_move_why(v, r, main_garage, recs, rec_by_id) !== null) throw new fl.FeatureError('read_only');
    const [pid, ambient, k] = mv.to;
    if (!PROPERTIES().has(pid) || PROPERTIES().get(pid).kind === 'impound' || ambient) throw new fl.FeatureError('bad_spot');
    if (!v.owned.has(pid)) throw new fl.FeatureError('not_owned');
    if (!v.owned.get(pid).shape_ok) throw new fl.FeatureError('garage_layout');
    const g = garages.get(gKey(pid, ambient));
    if (g === undefined || !(k >= 0 && k < g.capacity)) throw new fl.FeatureError('bad_spot');
    const to = [pid, ambient, k], cur = where.get(r.guid);
    if (to[0] !== cur[0] || to[1] !== cur[1]) throw new fl.FeatureError('other_garage');   // within its own garage only
    if (held.has(spotKey(to))) throw new fl.FeatureError('spot_taken');   // an edition car's spot
    const other = at.get(spotKey(to));
    if (!_move_spot_ok(r, g)) throw new fl.FeatureError('bad_spot', _standout_spot_why(pid, ambient));
    if (other !== undefined) {                         // a swap: the car there takes the moved car's spot
      if (_move_why(v, other, main_garage, recs, rec_by_id) !== null) throw new fl.FeatureError('spot_taken');
      if (!_move_spot_ok(other, garages.get(gKey(cur[0], cur[1])))) throw new fl.FeatureError('bad_spot');
      at.set(spotKey(cur), other); where.set(other.guid, cur);
    } else at.delete(spotKey(cur));
    at.set(spotKey(to), r); where.set(r.guid, to);
  }
  return v.vehicles.filter((r) => where.has(r.guid) && spotKey(where.get(r.guid)) !== spotKey(orig.get(r.guid)))
    .map((r) => [r, orig.get(r.guid), where.get(r.guid), garages.get(gKey(where.get(r.guid)[0], where.get(r.guid)[1]))]);
}

// MOVING CARS: each moved car's vehicle row under its new garage_0N, at its new spot and property, ParentGuids kept as
// the game keeps them, every list's parent indices re-numbered to match. Checked against an expected inventory.
export function _write_moves(t, v, plan) {
  const new_pg = new Map(plan.map(([r, , , g]) => [r.guid, g.row.guid]));
  const pg = (r) => (new_pg.has(r.guid) ? new_pg.get(r.guid) : r.parent_guid);
  const used = new Set(v.rows.map(pg));
  const new_parents = v.parents.filter((x) => used.has(x));
  for (const [r] of plan) if (!new_parents.includes(new_pg.get(r.guid))) new_parents.push(new_pg.get(r.guid));
  const index = new Map(new_parents.map((x, i) => [x, i]));
  const moved = new Map(plan.map(([r, , nw]) => [r.pos, [u32(SPOT[nw[2]]), _s32(SPOT[nw[2]]), _s32(nw[0])]]));
  const vcols = new Map([[S, 0], [V_PARK, 1], [V_PROP, 2]]);
  // the expected inventory, from the parsed values
  const exp = structuredClone(v.inv);
  const rows_of = new Map(LISTS.map((_, k) => [k + 1, v.rows.filter((r) => r.list === k + 1)]));
  const p_changed = new Map([...rows_of].map(([li, rows]) => [li, rows.some((r) => index.get(pg(r)) !== r.parent)]));
  LISTS.forEach((L, k) => { if (p_changed.get(k + 1)) _col_set(exp[L], P, rows_of.get(k + 1).map((r) => index.get(pg(r)))); });
  for (const [key, n] of vcols) {
    const cur = exp[K_VEH][key];
    const vals = [...(Array.isArray(cur) ? cur : cur.$data)];
    for (const [pos, nw] of moved) vals[pos] = nw[n];
    _col_set(exp[K_VEH], key, vals);
  }
  _col_set(exp, money.K_PARENTS, new_parents);
  // the text, in place
  const [a_invs] = fl.walk(t, fl.CODE, fl.key(SEC_INV), K_INVS);
  const inv0 = fl.elements(t, a_invs)[0][0];
  const mem = new Map(fl.members(t, inv0).map(([k, vs, ve]) => [k, [vs, ve]]));
  const edits = [];
  LISTS.forEach((L, k) => {
    const li = k + 1;
    for (const [key, cvs, cve] of fl.members(t, mem.get(L)[0])) {
      if (key === P && p_changed.get(li)) {
        const [[s0, s1]] = _col_span(t, cvs, cve);
        edits.push([s0, s1, rows_of.get(li).map((r) => String(index.get(pg(r)))).join(',')]);
      } else if (li === 2 && vcols.has(key)) {
        const [[s0, s1], toks] = _col_span(t, cvs, cve);
        for (const [pos, nw] of moved) toks[pos] = _tok(nw[vcols.get(key)]);
        edits.push([s0, s1, toks.join(',')]);
      }
    }
  });
  const [[ps0, ps1], ptoks] = _col_span(t, ...mem.get(money.K_PARENTS));
  const kept = v.parents.map((x, i) => [x, ptoks[i]]).filter(([x]) => used.has(x)).map(([, tok]) => tok);   // the game's own tokens
  edits.push([ps0, ps1, [...kept, ...new_parents.slice(kept.length).map(String)].join(',')]);
  for (const [s0, s1, nw] of edits.sort((x, y) => y[0] - x[0])) t = t.slice(0, s0) + nw + t.slice(s1);
  _verify_inventory(t, v, exp);
  // read back: each moved car stands in its new spot, and no spot holds a second car it didn't hold before
  const v2 = _view(t);
  const mg2 = new Set(_garages(v2).map((g) => gKey(g.pid, g.ambient)));
  const want = new Map(plan.map(([r, , nw]) => [r.guid, nw]));
  for (const r of v2.vehicles) {
    if (want.has(r.guid)) {
      const [loc, spot] = _locate_vehicle(v2, r, mg2);
      if (loc !== 'garage' || spot === null || spotKey(spot) !== spotKey(want.get(r.guid))) throw new fl.FeatureError('verify_failed');
    }
  }
  const before = _spot_counts(v), after = _spot_counts(v2);
  for (const [spot, n] of after) if (n > 1 && n > (before.get(spot) || 0)) throw new fl.FeatureError('verify_failed');
  return [t, v2];
}

// Map {spotKey: how many cars stand in it}: a garage car in its own spot, an edition car in its property's spot in both
// lists (as _taken counts them).
export function _spot_counts(v) {
  const mg = new Set(_garages(v).map((g) => gKey(g.pid, g.ambient)));
  const n = new Map();
  const inc = (k) => n.set(k, (n.get(k) || 0) + 1);
  for (const r of v.vehicles) {
    const [loc, spot] = _locate_vehicle(v, r, mg);
    if (spot !== null && loc === 'garage') inc(spotKey(spot));
    else if (spot !== null && loc === 'exclusive') { inc(spotKey([spot[0], false, spot[2]])); inc(spotKey([spot[0], true, spot[2]])); }
  }
  return n;
}

export const SIREN_KEYS = ['bar', 'livery', 'lights', 'sound'];

// A LIGHTS AND SIREN choice, any of: bar (one of gp.ROOF_BARS as 8 hex, or null for no bar), livery (a police livery
// part), lights (a light set part), sound (true). At least one.
export function _siren_spec(raw) {
  if (!isDict(raw) || !Object.keys(raw).length || Object.keys(raw).some((k) => !SIREN_KEYS.includes(k))) throw new fl.FeatureError('bad_request');
  const out = {};
  if (Object.hasOwn(raw, 'bar')) {
    const b = raw.bar;
    if (b === null || b === undefined || b === '') out.bar = null;
    else {
      const bh = _hexid(b, 'bad_request');
      if (!gp.ROOF_BAR_BY_HASH.has(bh)) throw new fl.FeatureError('bad_request');
      out.bar = bh;
    }
  }
  for (const [k, allowed] of [['livery', gpk.ALL_LIVERIES()], ['lights', gpk.ALL_LIGHTS()]]) {
    if (Object.hasOwn(raw, k)) {
      const h = _hexid(raw[k], 'bad_request');
      if (!allowed.has(h)) throw new fl.FeatureError('bad_request');
      out[k] = h;
    }
  }
  if (Object.hasOwn(raw, 'sound')) {
    if (raw.sound !== true) throw new fl.FeatureError('bad_request');
    out.sound = true;
  }
  return out;
}

// The game's police liveries, light sets and siren sound part of a model (gpk.MODELS), or an empty kit.
export const _police_kit = (mh) => gpk.MODELS().get(mh) || { sound: [], liveries: [], lights: [] };

// Every word that fills a model's livery slot: its police liveries and the mod editor's livery options.
export function _livery_words(mh) {
  const out = new Set(_police_kit(mh).liveries.map(([w]) => w));
  const e = (gmods.MODS().get(mh) || {}).livery;
  if (e) { for (const w of gmods.words(e[0])) out.add(w); for (const w of gmods.words(e[1])) out.add(w); }
  for (const w of gmods.words(gmods.LOOSE().livery ?? '')) out.add(w);
  return out;
}

// True when a record may have its roof light bar changed (LIGHTS AND SIREN): a model with a police spec whose record
// is already a patrol car's (both POLICE_MARKERS, or a roof light bar part, a light set or a police livery).
export function _siren_ok(mh, words) {
  const w = new Set(words || []);
  const kit = _police_kit(mh);
  return gp.POLICE_MODEL_HASHES().has(mh) && (gp.POLICE_MARKERS.every((x) => w.has(x)) || [...w].some((x) => gp.ROOF_BAR_BY_HASH.has(x))
    || kit.lights.some((x) => w.has(x[0])) || kit.liveries.some(([x]) => w.has(x)));
}

// words with every word of slot_words (a Set or Map) taken out and new_word (null: none) in the first one's place, else
// at the end.
export function _slot_swap(words, slot_words, new_word) {
  let nw = [...words];
  const i = nw.findIndex((w) => slot_words.has(w));
  const idx = i >= 0 ? i : null;
  nw = nw.filter((w) => !slot_words.has(w));
  if (new_word !== null) nw.splice(idx !== null && idx <= nw.length ? idx : nw.length, 0, new_word);
  return nw;
}

// A record's part words with LIGHTS AND SIREN applied, each in the old part's place, else at the end; never a tracker
// word more. police_kit_none when the model has no such part.
export function _siren_words(words, spec, mh) {
  const kit = _police_kit(mh);
  let nw = [...words];
  if (Object.hasOwn(spec, 'bar')) nw = _slot_swap(nw, gp.ROOF_BAR_BY_HASH, spec.bar);
  if (Object.hasOwn(spec, 'livery')) {
    if (!kit.liveries.some(([w]) => w === spec.livery)) throw new fl.FeatureError('police_kit_none');
    nw = _slot_swap(nw, new Set([..._livery_words(mh), spec.livery]), spec.livery);
  }
  if (Object.hasOwn(spec, 'lights')) {
    if (!kit.lights.some((x) => x[0] === spec.lights)) throw new fl.FeatureError('police_kit_none');
    nw = _slot_swap(nw, gpk.ALL_LIGHTS(), spec.lights);
  }
  if (spec.sound && !nw.some((w) => gpk.SIREN_SOUNDS().has(w))) {
    if (!kit.sound.length) throw new fl.FeatureError('police_kit_none');
    nw.push(kit.sound[0]);
  }
  if (trackerAdded(nw, words)) throw new fl.FeatureError('verify_failed');
  return nw;
}

export const _dept_names = (keys) => keys.map((k) => gpk.DEPARTMENTS()[k]).join(', ') || 'a police configuration';

// The log's words for a LIGHTS AND SIREN change: what was set, by the game's names.
export function _siren_what(spec, mh) {
  const kit = _police_kit(mh);
  const out = [];
  if (Object.hasOwn(spec, 'bar')) out.push(`roof light bar ${spec.bar !== null ? gp.ROOF_BAR_BY_HASH.get(spec.bar) : 'none'}`);
  if (Object.hasOwn(spec, 'livery')) out.push(`livery ${_dept_names(new Map(kit.liveries).get(spec.livery) ?? [])}`);
  if (Object.hasOwn(spec, 'lights')) {
    const x = kit.lights.find((y) => y[0] === spec.lights);
    out.push(`light pattern set ${hex(spec.lights)} (${x ? _dept_names(x[3]) : '?'})`);
  }
  if (spec.sound) out.push('siren sound part');
  return 'Lights and siren: ' + out.join('; ');
}

// An added car's build (a police look or variant) with its roof light bar changed (LIGHTS AND SIREN).
export function _siren_for_build(d, spec, mh) {
  if (!spec || !Object.keys(spec).length) return d;
  const words = _build_words(d);
  if (!_siren_ok(mh, words)) throw new fl.FeatureError('bad_request');
  const nw = _siren_words(words, spec, mh);
  if (arrEq(nw, words)) return d;
  if (nw.some((w) => TRACKER_WORDS.has(w))) throw new fl.FeatureError('verify_failed');
  if (d.kind === 'stock') return { ...d, parts_hex: packWords(nw).toString('hex'), words: nw.length, bytes: d.bytes + 4 * (nw.length - words.length) };
  const [raw, crc] = record_set_words(hexToBuf(d.hex), nw);
  return { ...d, hex: raw.toString('hex'), crc, words: nw.length, bytes: raw.length };
}

// Map {vehicle row GUID: state} for changing the roof light bar of a parked police car (LIGHTS AND SIREN;
// EXPERIMENTAL): why is null when it can be changed ('not_police' for any other car).
export function _car_sirens(v, recs, cars = null) {
  cars = cars === null ? _plates(v, recs) : cars;
  const by_item = BY_ITEM();
  const out = new Map();
  for (const r of v.vehicles) {
    const car = cars.get(r.guid) || { key: null, index: null, why: 'layout' };
    const m = by_item.get(r.item);
    const why = car.why === null || car.why === 'no_plate' ? null : car.why;
    const st = { key: car.key, index: car.index, model: m ? m.hash : null, why, words: null, bar: null, livery: null, lights: null, sound: null };
    out.set(r.guid, st);
    if (why !== null) continue;
    const raw = _record_raw(recs[car.index]);
    const words = raw !== null ? record_words(raw) : null;
    if (words === null) { st.why = 'layout'; continue; }
    st.words = [...words];
    if (!_siren_ok(st.model, words) || !SPOT_INDEX.has(u32(r.cols[V_PARK])) || !r.cols[V_PROP]) { st.why = 'not_police'; continue; }
    const lw = _livery_words(st.model);
    st.bar = words.find((w) => gp.ROOF_BAR_BY_HASH.has(w)) ?? null;
    st.livery = words.find((w) => lw.has(w)) ?? null;
    st.lights = words.find((w) => gpk.ALL_LIGHTS().has(w)) ?? null;
    st.sound = words.find((w) => gpk.SIREN_SOUNDS().has(w)) ?? null;
  }
  return out;
}

// read()'s view of a parked police car's roof light bar, or null when it can't be changed.
export function _siren_view(st) {
  if (!st || st.why !== null) return null;
  const bar = st.bar;
  const hx = (w) => (w !== null && w !== undefined ? hex(w) : null);
  return { bar: hx(bar), barName: bar !== null ? gp.ROOF_BAR_BY_HASH.get(bar) : null, livery: hx(st.livery), lights: hx(st.lights), sound: hx(st.sound) };
}

// Change the roof light bar of parked police cars in place (LIGHTS AND SIREN; EXPERIMENTAL), checked as MODS is.
export function _apply_sirens(b, req) {
  const s = new fl.Save(b);
  const v = _view(s.text(SEC_INV));
  const vt = s.text(SEC_VEH);
  const [whole, old] = _veh_records(vt);
  const state = _car_sirens(v, old);
  const plan = [];
  for (const e of req.sirens) {
    const hits = v.vehicles.filter((r) => u32(r.cols[V_KEY]) === e.key);
    if (!hits.length) throw new fl.FeatureError('stale_item');
    if (hits.length !== 1) throw new fl.FeatureError('record_shared');
    const r = hits[0];
    const st = state.get(r.guid);
    if (st.why !== null) throw new fl.FeatureError('read_only');
    const new_words = _siren_words(st.words, e.spec, st.model);
    if (!arrEq(new_words, st.words)) plan.push({ guid: r.guid, row: r, state: st, words: new_words, spec: e.spec });
  }
  if (!plan.length) return [b, []];
  const sets = plan.map((p) => ({ index: p.state.index, words: p.words }));
  const [vt2, edited] = _write_record_edits(vt, old, [], [], [], sets);
  _check_record_edits(whole, fl.payload(vt2, SEC_VEH), old, edited, sets.map((x) => x.index));
  s.set_text(SEC_VEH, vt2);
  const out = s.build();
  const s2 = new fl.Save(out);
  const v2 = _view(s2.text(SEC_INV));
  const recs2 = fl.payload(s2.text(SEC_VEH), SEC_VEH)[K_RECORDS];
  const after = _car_sirens(v2, recs2);
  for (const p of plan) {
    const st2 = after.get(p.guid);
    if (st2 === undefined || st2.words === null || !arrEq(st2.words, p.words)) throw new fl.FeatureError('verify_failed');
  }
  const log = [];
  for (const p of plan) {
    const r = p.row, st = p.state;
    const cont = v.by_guid.get(v.by_guid.get(r.parent_guid).parent_guid);
    const mh = st.model;
    const old_bar = gp.ROOF_BAR_BY_HASH.has(st.bar) ? gp.ROOF_BAR_BY_HASH.get(st.bar) : 'none';
    const new_bar_h = p.words.find((w) => gp.ROOF_BAR_BY_HASH.has(w));
    const new_bar = new_bar_h !== undefined ? gp.ROOF_BAR_BY_HASH.get(new_bar_h) : 'none';
    const changedSpec = Object.fromEntries(Object.entries(p.spec).filter(([k, x]) => st[k] !== x && (k !== 'sound' || st.sound === null)));
    log.push({ what: 'garage', step: 'sirens', model: mh !== null ? hex(mh) : null, key: st.key, experimental: true, tested: false,
      label: `${_siren_what(Object.keys(changedSpec).length ? changedSpec : p.spec, mh)} (experimental): ${mh !== null ? model_label(mh) : st.key} (${property_label(v.by_guid.get(cont.parent_guid).item)}, spot ${SPOT_INDEX.get(r.slot) + 1})`,
      from: old_bar, to: new_bar });
  }
  return [out, log];
}

// POLICE SPEC (GitHub #155, ALT-F4-sudo; 1.54.0): the record's spec word (bytes 16-19) set to <model>_police_spec on a
// car whose model has one, the CRC-32 worked out again, nothing else. PS5: a Bison 1800 so changed made traffic yield to
// its siren, and survives a restart and a delivery. Caveat: such a car takes no fuel and no mods while on the police spec.
export const POLICE_SPEC = () => gvar.POLICE_SPEC();
export const POLICE_SPEC_PS5 = new Set([J('bison1800')]);   // tested on a PS5 (#155); every other model only with experimental

// A build with its record's spec set to spec: the same parts and bytes, the spec word and (for a donor) the CRC-32.
export function _with_spec(d, spec) {
  if (d.kind === 'stock') return { ...d, spec, note: `${d.note ?? ''}, police spec` };
  const raw = hexToBuf(d.hex);
  raw.writeUInt32LE(u32(spec), 16);
  return { ...d, hex: raw.toString('hex'), crc: crc32(raw), note: `${d.note ?? ''}, police spec` };
}

// Map {vehicle row GUID: state} for the police spec edit of a parked car (POLICE SPEC): key, index, model, police, why.
export function _car_specs(v, recs, cars = null) {
  cars = cars === null ? _plates(v, recs) : cars;
  const by_item = BY_ITEM();
  const PS = POLICE_SPEC();
  const out = new Map();
  for (const r of v.vehicles) {
    const car = cars.get(r.guid) || { key: null, index: null, why: 'layout' };
    const m = by_item.get(r.item);
    const st = { key: car.key, index: car.index, model: m ? m.hash : null, police: false,
      why: ['no_record', 'not_parked', 'shared'].includes(car.why) || car.index === null ? car.why : null };
    out.set(r.guid, st);
    if (st.why !== null) continue;
    if (m === undefined || !PS.has(m.hash) || !m.name) { st.why = 'no_police_spec'; continue; }
    const raw = _record_raw(recs[car.index]);
    if (raw === null || raw.length < 24 || !SPOT_INDEX.has(u32(r.cols[V_PARK])) || !r.cols[V_PROP]) { st.why = 'layout'; continue; }
    const spec = raw.readUInt32LE(16), model = raw.readUInt32LE(20);
    if (model !== m.hash || (spec !== J(m.name + '_base_spec') && spec !== PS.get(m.hash))) { st.why = 'layout'; continue; }
    st.police = spec === PS.get(m.hash);
    st.spec = spec;
  }
  return out;
}

// read()'s view of a parked car's police spec, or null when it can't be switched.
export function _spec_view(st) {
  if (!st || st.why !== null) return null;
  return { police: st.police, tested: POLICE_SPEC_PS5.has(st.model), spec: hex(POLICE_SPEC().get(st.model)) };
}

// Switch parked cars between their model's base spec and its police spec in place (POLICE SPEC), checked as MODS is.
export function _apply_specs(b, req) {
  const s = new fl.Save(b);
  const v = _view(s.text(SEC_INV));
  const vt = s.text(SEC_VEH);
  const [whole, old] = _veh_records(vt);
  const state = _car_specs(v, old);
  const plan = [];
  for (const e of req.specs) {
    const hits = v.vehicles.filter((r) => u32(r.cols[V_KEY]) === e.key);
    if (!hits.length) throw new fl.FeatureError('stale_item');
    if (hits.length !== 1) throw new fl.FeatureError('record_shared');
    const r = hits[0];
    const st = state.get(r.guid);
    if (st.why !== null) throw new fl.FeatureError(st.why === 'no_police_spec' ? 'no_police_spec' : 'read_only');
    if (e.police && !POLICE_SPEC_PS5.has(st.model) && !req.experimental) throw new fl.FeatureError('experimental_only');
    if (st.police === e.police) continue;              // already so: applying again changes nothing
    const name = MODELS().get(st.model).name;
    const nw = e.police ? POLICE_SPEC().get(st.model) : J(name + '_base_spec');
    plan.push({ guid: r.guid, row: r, state: st, old: st.spec, new: nw, police: e.police });
  }
  if (!plan.length) return [b, []];
  const specs = plan.map((p) => ({ index: p.state.index, old: p.old, new: p.new }));
  const [vt2, edited] = _write_record_edits(vt, old, [], [], [], [], specs);
  _check_record_edits(whole, fl.payload(vt2, SEC_VEH), old, edited, specs.map((x) => x.index));
  for (const p of plan) {                              // nothing but the spec word differs
    const a_ = Buffer.from(old[p.state.index][K_REC_BYTES].$data), [b_, c_] = edited.get(p.state.index);
    if (a_.length !== b_.length || !a_.subarray(0, 16).equals(b_.subarray(0, 16)) || !a_.subarray(20).equals(b_.subarray(20)) || crc32(b_) !== c_) throw new fl.FeatureError('verify_failed');
  }
  s.set_text(SEC_VEH, vt2);
  const out = s.build();
  const s2 = new fl.Save(out);
  const v2 = _view(s2.text(SEC_INV));
  const recs2 = fl.payload(s2.text(SEC_VEH), SEC_VEH)[K_RECORDS];
  const after = _car_specs(v2, recs2);
  for (const p of plan) {
    const st2 = after.get(p.guid);
    if (st2 === undefined || st2.why !== null || st2.police !== p.police) throw new fl.FeatureError('verify_failed');
  }
  const log = [];
  for (const p of plan) {
    const r = p.row, st = p.state;
    const cont = v.by_guid.get(v.by_guid.get(r.parent_guid).parent_guid);
    const mh = st.model;
    log.push({ what: 'garage', step: 'police_spec', model: hex(mh), key: st.key, experimental: !POLICE_SPEC_PS5.has(mh), tested: POLICE_SPEC_PS5.has(mh),
      label: `Police spec: ${model_label(mh)} (${property_label(v.by_guid.get(cont.parent_guid).item)}, spot ${SPOT_INDEX.get(r.slot) + 1})`,
      from: st.police ? 'police spec' : 'normal spec', to: p.police ? 'police spec' : 'normal spec' });
  }
  return [out, log];
}

// Apply plate changes, upgrade word appends, tracker word removals (drops: {index, words}), whole word lists (sets:
// {index, words}) and/or the record's spec (specs: {index, old, new}) in place to existing records. -> [text, Map {index:
// [raw, crc]}]
export function _write_record_edits(t, recs, plates, upgrades, drops = [], sets = [], specs = []) {
  const [a] = fl.walk(t, fl.CODE, fl.key(SEC_VEH), K_RECORDS);
  const els = fl.elements(t, a);
  if (els.length !== recs.length) throw new fl.FeatureError('verify_failed');
  const by_idx = new Map();
  const put = (i, k, x) => { if (!by_idx.has(i)) by_idx.set(i, {}); by_idx.get(i)[k] = x; };
  for (const p of plates) put(p.index, 'plate', p);
  for (const u of upgrades) if (u.words && u.words.length) put(u.index, 'upgrade', u);
  for (const d of drops) put(d.index, 'drop', d);
  for (const d of sets) put(d.index, 'set', d);
  for (const d of specs) put(d.index, 'spec', d);
  const edits = [], results = new Map();
  for (const [idx, todo] of by_idx) {
    const [ea] = els[idx];
    const mem = new Map(fl.members(t, ea).map(([k, s, e]) => [k, [s, e]]));
    const old = recs[idx];
    const raw = Buffer.from(old[K_REC_BYTES].$data);
    const sp = todo.spec;
    if (sp !== undefined) {
      if (raw.length < 24 || raw.readUInt32LE(16) !== sp.old) throw new fl.FeatureError('verify_failed');
      raw.writeUInt32LE(u32(sp.new), 16);
    }
    const p = todo.plate;
    if (p !== undefined) {
      if (raw.toString('latin1', p.offset, p.offset + PLATE_LEN) !== p.old) throw new fl.FeatureError('verify_failed');
      raw.write(p.new, p.offset, PLATE_LEN, 'latin1');
    }
    let raw_bytes = raw, crc;
    if (p !== undefined) {
      p.word = _plate_word(raw_bytes);
      [raw_bytes] = _drop_plate_words(raw_bytes);      // PLATE WORD: the word would override the new plate
    }
    const u = todo.upgrade;
    if (u !== undefined) [raw_bytes, crc] = record_add_words(raw_bytes, u.words);
    else crc = crc32(raw_bytes);
    const dr = todo.drop;
    if (dr !== undefined) [raw_bytes, crc] = record_drop_words(raw_bytes, new Set(dr.words));
    const se = todo.set;
    if (se !== undefined) [raw_bytes, crc] = record_set_words(raw_bytes, se.words);
    const [span, toks] = fl.typed_values(t, mem.get(K_REC_BYTES)[0]);
    if (span === null || !arrEq(toks.map(Number), old[K_REC_BYTES].$data)) throw new fl.FeatureError('verify_failed');
    edits.push([span, [...raw_bytes].join(',')]);
    const [cs, ce] = mem.get(K_REC_CRC);
    if (Number(t.slice(cs, ce)) !== Number(old[K_REC_CRC])) throw new fl.FeatureError('verify_failed');
    edits.push([[cs, ce], String(old[K_REC_CRC] < 0 ? _s32(crc) : crc)]);
    results.set(idx, [raw_bytes, crc]);
    if (p !== undefined) { p.raw = raw_bytes; p.crc = crc; }
    if (u !== undefined) { u.raw = raw_bytes; u.crc = crc; }
  }
  for (const [[s, e], nw] of edits.sort((x, y) => y[0][0] - x[0][0])) t = t.slice(0, s) + nw + t.slice(e);
  return [t, results];
}

// ---------------------------------------------------------------- the request
export function _hexid(x, code) {
  if (typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= M32) return x;
  const m = typeof x === 'string' ? _HEX.exec(x) : null;
  if (!m) throw new fl.FeatureError(code);
  return parseInt(m[1], 16);
}

const parseSpot = (str) => { const m = _SPOT.exec(str); return m ? [parseInt(m[1], 16), Boolean(m[2]), m[3] === undefined ? null : Number(m[3])] : null; };
const parseGuid = (str) => { const m = typeof str === 'string' ? _GUID.exec(str) : null; return m ? BigInt('0x' + m[1]) : null; };

// How a 'remove'/'replace' names the car to take out: a record id (8 hex or an int), a spot id ("<property>:<spot>"
// or "<property>:ambient:<spot>"), or a row GUID ("guid:<16 hex>"). -> ['key', id] | ['spot', [property, ambient,
// index]] | ['guid', BigInt]; bad_request for anything else.
export function _remove_ident(x) {
  if (typeof x === 'string') {
    const g = parseGuid(x);
    if (g !== null) {
      if (!g) throw new fl.FeatureError('bad_request');
      return ['guid', g];
    }
    if (x.includes(':')) {
      const sp = parseSpot(x);
      if (!sp || sp[2] === null) throw new fl.FeatureError('bad_request');   // a spot id names its index
      return ['spot', sp];
    }
  }
  const key = _hexid(x, 'bad_request');
  if (!key) throw new fl.FeatureError('bad_request');   // SaveKey 0 is "no record": name such a car by its spot or guid
  return ['key', key];
}

// A canonical string for a remove/replace target, so the same car named twice is one target.
export function _target_id(kind, val) {
  if (kind === 'spot') return _spot_id(...val);
  if (kind === 'guid') return `guid:${u64(val).toString(16).padStart(16, '0')}`;
  return hex(val);
}

const CHOICE_KEYS = new Set(['add', 'properties', 'plates', 'upgrades', 'remove', 'replace', 'untag', 'untrack', 'tracker', 'experimental',
  'autosave', 'mods', 'partSwaps', 'mmSwaps', 'sirens', 'owners', 'shared', 'moves', 'specs']);
const ADD_KEYS = new Set(['model', 'spot', 'record', 'edition', 'trunk', 'plate', 'police', 'variant', 'standout', 'mods', 'siren', 'owner', 'slotModel', 'policeSpec', 'armed']);

// The request, checked in full before anything is written (see apply() for its shape).
export function _choice(choice) {
  if (!isDict(choice)) throw new fl.FeatureError('bad_request');
  const ks = Object.keys(choice);
  if (ks.some((k) => UPGRADE_KEYS_TOP.has(k))) throw new fl.FeatureError('not_supported_yet');
  if (ks.some((k) => !CHOICE_KEYS.has(k))) throw new fl.FeatureError('bad_request');
  const list = (k) => { const x = dget(choice, k); return x === null ? [] : x; };
  // untrack: the record ids of parked cars whose tracker to take out (REMOVE TRACKER)
  const untrack_raw = list('untrack');
  if (!Array.isArray(untrack_raw)) throw new fl.FeatureError('bad_request');
  const untrack = [];
  for (const x of untrack_raw) {
    const key = _hexid(x, 'bad_request');
    if (!key) throw new fl.FeatureError('bad_request');
    if (!untrack.includes(key)) untrack.push(key);
  }
  const tracker = Object.hasOwn(choice, 'tracker') ? choice.tracker : false;   // TRACKER REMOVAL (garagetracker)
  if (typeof tracker !== 'boolean') throw new fl.FeatureError('bad_request');
  // untag: "all", or the record ids of cars added by an editor whose VehicleBitSets carry TAG_BIT
  const untag_raw = dget(choice, 'untag');
  let untag;
  if (untag_raw === null) untag = [];
  else if (untag_raw === 'all') untag = 'all';
  else if (Array.isArray(untag_raw)) {
    untag = [];
    for (const x of untag_raw) {
      const key = _hexid(x, 'bad_request');
      if (!key) throw new fl.FeatureError('bad_request');
      if (!untag.includes(key)) untag.push(key);
    }
  } else throw new fl.FeatureError('bad_request');
  const plates = list('plates');
  if (!Array.isArray(plates)) throw new fl.FeatureError('bad_request');
  const edits = [];
  for (const x of plates) {
    if (!isDict(x) || !setEq(setOf(x), new Set(['key', 'from', 'to'])) || typeof x.from !== 'string') throw new fl.FeatureError('bad_request');
    const key = _hexid(x.key, 'bad_request');
    if (!key || edits.some((e) => e.key === key)) throw new fl.FeatureError('bad_request');
    const nw = plate_bytes(x.to);
    edits.push({ key, from: x.from, to: plate_text(nw), new: nw });   // to: the plate as read() will show it
  }
  const up_raw = list('upgrades');
  if (!Array.isArray(up_raw)) throw new fl.FeatureError('bad_request');
  const upgrades = [];
  for (const x of up_raw) {
    if (!isDict(x) || !setEq(setOf(x), new Set(['key', 'add'])) || !Array.isArray(x.add) || !x.add.length) throw new fl.FeatureError('bad_request');
    const key = _hexid(x.key, 'bad_request');
    if (!key || upgrades.some((u) => u.key === key)) throw new fl.FeatureError('bad_request');
    const want = [];
    for (const name of x.add) {
      if (typeof name !== 'string') throw new fl.FeatureError('bad_request');
      const low = name.toLowerCase();
      if (Object.hasOwn(UPGRADES, low)) { if (!want.includes(low)) want.push(low); }
      else if (UPGRADE_KEYS.has(low)) throw new fl.FeatureError('not_supported_yet');
      else throw new fl.FeatureError('bad_request');
    }
    upgrades.push({ key, add: want });
  }
  const exp = Object.hasOwn(choice, 'experimental') ? choice.experimental : false;
  const autosave = dget(choice, 'autosave');
  if (typeof exp !== 'boolean' || !(autosave === null || typeof autosave === 'boolean')) throw new fl.FeatureError('bad_request');
  // mods: the visible mods of parked cars (MODS), EXPERIMENTAL only
  const mods_raw = list('mods');
  if (!Array.isArray(mods_raw)) throw new fl.FeatureError('bad_request');
  const mods = [];
  for (const x of mods_raw) {
    // force (FORCE override, EXPERIMENTAL and OFFLINE only, default off): write parts the model's data does not list
    if (!isDict(x) || !Object.hasOwn(x, 'key') || !Object.hasOwn(x, 'set') || Object.keys(x).some((k) => !['key', 'set', 'force'].includes(k))) throw new fl.FeatureError('bad_request');
    const force = Object.hasOwn(x, 'force') ? x.force : false;
    if (typeof force !== 'boolean') throw new fl.FeatureError('bad_request');
    const key = _hexid(x.key, 'bad_request');
    if (!key || mods.some((e) => e.key === key)) throw new fl.FeatureError('bad_request');
    mods.push({ key, set: _mod_set(x.set), ...(force ? { force: true } : {}) });
  }
  // partSwaps: parts of other models on parked cars (PARTS FROM OTHER CARS), EXPERIMENTAL only
  let sw_raw = list('partSwaps');
  if (!Array.isArray(sw_raw)) throw new fl.FeatureError('bad_request');
  const mm_legacy = sw_raw.filter((x) => isDict(x) && (Object.hasOwn(x, 'put') || Object.hasOwn(x, 'drop')));   // MY MODS: older edits
  for (const x of sw_raw) {
    if (mm_legacy.includes(x)) continue;
    if (!isDict(x) || !setEq(setOf(x), new Set(['key', 'set']))) throw new fl.FeatureError('bad_request');
    const key = _hexid(x.key, 'bad_request');
    const pairs = _mod_set(x.set);
    if (!key || pairs.some(([, p]) => p === null)) throw new fl.FeatureError('bad_request');   // the stock (null) is a MODS edit
    let e = mods.find((m) => m.key === key);
    if (e === undefined) { e = { key, set: [] }; mods.push(e); }
    if (e.swap !== undefined) throw new fl.FeatureError('bad_request');
    const inSet = new Set(e.set.map(([sl]) => sl));
    if (pairs.some(([sl]) => inSet.has(sl))) throw new fl.FeatureError('mod_slot_twice');
    e.swap = pairs;
  }
  if (mods.length && !exp) throw new fl.FeatureError('experimental_only');
  // MY MODS: PART SWAP (Merge Cars), "mmSwaps": [{key, put: [part hex], drop: [part hex]}]
  sw_raw = list('mmSwaps');
  if (!Array.isArray(sw_raw)) throw new fl.FeatureError('bad_request');
  sw_raw = [...sw_raw, ...mm_legacy];
  const swaps = [];
  for (const x of sw_raw) {
    if (!isDict(x) || !Object.hasOwn(x, 'key') || Object.keys(x).some((k) => !['key', 'put', 'drop', 'rows'].includes(k))) throw new fl.FeatureError('bad_request');
    const key = _hexid(x.key, 'bad_request');
    if (!key || swaps.some((e) => e.key === key)) throw new fl.FeatureError('bad_request');
    swaps.push({ key, mmswap: _swap_spec(Object.fromEntries(['put', 'drop', 'rows'].filter((k) => Object.hasOwn(x, k)).map((k) => [k, x[k]]))) });
  }
  // MY MODS: forced, part swaps no longer need Experimental
  // sirens: the roof light bar of parked police cars (LIGHTS AND SIREN), EXPERIMENTAL only
  const sirens_raw = list('sirens');
  if (!Array.isArray(sirens_raw)) throw new fl.FeatureError('bad_request');
  const sirens = [];
  for (const x of sirens_raw) {
    if (!isDict(x) || !Object.hasOwn(x, 'key') || Object.keys(x).length < 2 || Object.keys(x).some((k) => k !== 'key' && !SIREN_KEYS.includes(k))) throw new fl.FeatureError('bad_request');
    const key = _hexid(x.key, 'bad_request');
    if (!key || sirens.some((e) => e.key === key)) throw new fl.FeatureError('bad_request');
    sirens.push({ key, spec: _siren_spec(Object.fromEntries(SIREN_KEYS.filter((k) => Object.hasOwn(x, k)).map((k) => [k, x[k]]))) });
  }
  if (sirens.length && !exp) throw new fl.FeatureError('experimental_only');
  // owners: the character a parked car is registered to (OWNERS), EXPERIMENTAL only
  const owners_raw = list('owners');
  if (!Array.isArray(owners_raw)) throw new fl.FeatureError('bad_request');
  const owners = [], owner_seen = new Set();
  for (const x of owners_raw) {
    if (!isDict(x) || !setEq(setOf(x), new Set(['key', 'owner']))) throw new fl.FeatureError('bad_request');
    const raw_k = x.key;
    let kind, val, tid;
    const g = parseGuid(raw_k);
    if (g !== null) {
      kind = 'guid'; val = g;
      if (!val) throw new fl.FeatureError('bad_request');
      tid = _target_id('guid', val);
    } else {
      kind = 'key'; val = _hexid(raw_k, 'bad_request');
      if (!val) throw new fl.FeatureError('bad_request');
      tid = hex(val);
    }
    if (owner_seen.has(tid)) throw new fl.FeatureError('bad_request');
    owner_seen.add(tid);
    owners.push({ kind, val, owner: _owner_val(x.owner) });
  }
  if (owners.length && !exp) throw new fl.FeatureError('experimental_only');
  // specs: parked cars switched between their model's base spec and its police spec (POLICE SPEC, #155)
  const specs_raw = list('specs');
  if (!Array.isArray(specs_raw)) throw new fl.FeatureError('bad_request');
  const specs = [];
  for (const x of specs_raw) {
    if (!isDict(x) || !setEq(setOf(x), new Set(['key', 'police'])) || typeof x.police !== 'boolean') throw new fl.FeatureError('bad_request');
    const key = _hexid(x.key, 'bad_request');
    if (!key || specs.some((e) => e.key === key)) throw new fl.FeatureError('bad_request');
    specs.push({ key, police: x.police });
  }
  const adds = list('add');
  const props = dget(choice, 'properties') ?? {};
  if (!Array.isArray(adds) || !isDict(props) || Object.keys(props).some((k) => k !== 'give' && k !== 'ledger')) throw new fl.FeatureError('bad_request');
  const give = dget(props, 'give') ?? [];
  const ledger = Object.hasOwn(props, 'ledger') ? props.ledger : true;
  if (!Array.isArray(give) || typeof ledger !== 'boolean') throw new fl.FeatureError('bad_request');
  const gives = [];
  for (const x of give) {
    const pid = _hexid(x, 'bad_request');
    if (!PROPERTIES().has(pid)) throw new fl.FeatureError('unknown_property');
    if (EXPERIMENTAL_KINDS.includes(PROPERTIES().get(pid).kind) && !exp) throw new fl.FeatureError('experimental_only');
    if (!gives.includes(pid)) gives.push(pid);
  }
  const out = [];
  for (const a of adds) {
    if (!isDict(a)) throw new fl.FeatureError('bad_request');
    if (Object.keys(a).some((k) => UPGRADE_KEYS_ADD.has(k))) throw new fl.FeatureError('not_supported_yet');
    if (!Object.hasOwn(a, 'model') || Object.keys(a).some((k) => !ADD_KEYS.has(k))) throw new fl.FeatureError('bad_request');
    const mh = _hexid(a.model, 'bad_request');
    if (!MODELS().has(mh)) throw new fl.FeatureError('unknown_model');
    if (HELD_BACK.has(mh)) throw new fl.FeatureError('model_held_back');   // crashed the game on a PS5, even with experimental
    const edition = Object.hasOwn(a, 'edition') ? a.edition : false;
    const record = Object.hasOwn(a, 'record') ? a.record : 'auto';
    let spot = dget(a, 'spot');
    const trunk = dget(a, 'trunk');
    const plate = dget(a, 'plate') !== null ? plate_bytes(a.plate) : null;
    if (typeof edition !== 'boolean' || !['auto', 'donor', 'none'].includes(record) || !(spot === null || typeof spot === 'string')) throw new fl.FeatureError('bad_request');
    if (trunk !== null && (typeof trunk === 'boolean' || !Number.isInteger(trunk))) throw new fl.FeatureError('bad_request');
    const police = Object.hasOwn(a, 'police') ? a.police : false;
    if (typeof police !== 'boolean') throw new fl.FeatureError('bad_request');
    const aowner = _owner_val(dget(a, 'owner'));
    if (aowner) {
      // OWNERS: a character's registration on an added car, EXPERIMENTAL only, not on an edition car
      if (!exp) throw new fl.FeatureError('experimental_only');
      if (edition) throw new fl.FeatureError('bad_request');
    }
    const variant = _variant_of(a, mh, police, exp);
    if (police) {
      // the police look (POLICE LOOK): a patrol car's parts on the normal car, Neon Tide's method (PS5-tested, 1.48.0)
      if (edition || record === 'none') throw new fl.FeatureError('bad_request');
      if (variant === null && _police_build(mh) === null) throw new fl.FeatureError('no_police_build');
    }
    let own;
    if (edition) {
      if (!EDITIONS().has(mh)) throw new fl.FeatureError('no_edition_car');
      if (spot !== null) throw new fl.FeatureError('bad_spot');   // an edition car takes spot 0 of its own garage
      own = EDITIONS().get(mh).trunk;
    } else own = MODELS().get(mh).trunk || null;
    if (trunk !== null && trunk !== own) throw new fl.FeatureError('not_supported_yet');   // a trunk size the game never gave the model
    if (!edition && MODELS().get(mh).tag === 'garage_unseen' && !SPECIAL_VEHICLES.includes(mh) && !exp && !police && !a.policeSpec) {
      throw new fl.FeatureError('model_not_garageable');   // no story-mode way to own one: experimental only
    }
    if (spot !== null) {
      spot = parseSpot(spot);
      if (!spot) throw new fl.FeatureError('bad_spot');
      if (spot[1] && !exp) throw new fl.FeatureError('experimental_only');
    }
    const amods = dget(a, 'mods') !== null ? _mod_set(a.mods) : [];
    if (amods.length) {
      // the mods of an added car (MODS): EXPERIMENTAL, and only on a car that gets a record
      if (!exp) throw new fl.FeatureError('experimental_only');
      if (edition || record === 'none' || Object.hasOwn(a, 'standout')) throw new fl.FeatureError('bad_request');
      _check_mods(mh, amods);
    }
    const asiren = dget(a, 'siren') !== null ? _siren_spec(a.siren) : null;
    if (asiren && Object.keys(asiren).length) {
      // LIGHTS AND SIREN on an added car: EXPERIMENTAL, and only on a police look or variant
      if (!exp) throw new fl.FeatureError('experimental_only');
      if (!police || edition || record === 'none' || Object.hasOwn(a, 'standout')) throw new fl.FeatureError('bad_request');
    }
    const pick = { model: mh, edition, record, spot, plate, police, variant, mods: amods, siren: asiren, owner: aowner };
    const pspec = Object.hasOwn(a, 'policeSpec') ? a.policeSpec : false;
    if (typeof pspec !== 'boolean') throw new fl.FeatureError('bad_request');
    if (pspec) {
      // POLICE SPEC on an added car: with a record, not on an edition car, a standout or a car called as another;
      // EXPERIMENTAL except on a PS5-tested model
      if (!POLICE_SPEC().has(mh)) throw new fl.FeatureError('no_police_spec');
      if (edition || record === 'none' || Object.hasOwn(a, 'standout') || dget(a, 'slotModel') !== null) throw new fl.FeatureError('bad_request');
      if (!POLICE_SPEC_PS5.has(mh) && !exp) throw new fl.FeatureError('experimental_only');
      pick.police_spec = true;
    }
    if (dget(a, 'slotModel') !== null) {
      // AIRCRAFT CALLED WITH SCOOTERBROTHERS: an aircraft (or another CALLABLE model) on a road car's inventory slot,
      // EXPERIMENTAL, with its record
      const slot_mh = _hexid(a.slotModel, 'bad_slot_model');
      if (!exp) throw new fl.FeatureError('experimental_only');
      if (record === 'none') throw new fl.FeatureError('bad_request');   // the record is what spawns the aircraft
      if (Object.hasOwn(a, 'standout') && standout.recipe(mh, _hexid(a.standout, 'bad_request')) === null) throw new fl.FeatureError('unknown_standout');
      if (!SLOT_CARS().has(slot_mh) || !CALLABLE().has(mh) || edition || police || variant !== null
        || (Object.hasOwn(a, 'standout') && !standout.called(mh, _hexid(a.standout, 'bad_request')))) throw new fl.FeatureError('bad_slot_model');
      Object.assign(pick, { record: 'donor', slot_model: slot_mh });
    } else if (Object.hasOwn(a, 'standout') && standout.called(mh, _hexid(a.standout, 'bad_request'))) {
      throw new fl.FeatureError('standout_call_only');   // an aircraft standout goes in only as a call
    }
    const armed = Object.hasOwn(a, 'armed') ? a.armed : false;
    if (typeof armed !== 'boolean' || (armed && dget(a, 'slotModel') === null) || (armed && Object.hasOwn(a, 'standout'))) throw new fl.FeatureError('bad_request');
    if (armed) {
      // ARMED BUILDS: the game's configuration with its weapon mounts, for a call only (EXPERIMENTAL, checked above)
      if (!garm.ARMED().has(mh)) throw new fl.FeatureError('no_armed_build');
      if ((dget(a, 'mods') !== null && (Array.isArray(a.mods) ? a.mods.length : Object.keys(a.mods).length)) || pspec) throw new fl.FeatureError('bad_request');
      pick.armed = true;
    }
    if (Object.hasOwn(a, 'standout')) {
      // a Standout Vehicle or a game configuration look: its generated recipe, checked here, before anything is written
      if (!exp) throw new fl.FeatureError('experimental_only');
      if (edition || police || variant !== null || record === 'none' || trunk !== null) throw new fl.FeatureError('bad_request');
      if (spot === null || spot[2] === null) throw new fl.FeatureError('bad_spot', 'a standout needs a spot named as "<property>:<n>"');
      if (spot[1]) throw new fl.FeatureError('bad_spot', _standout_spot_why(spot[0], true));
      const preset = _hexid(a.standout, 'bad_request');
      const recipe = standout.recipe(mh, preset);
      if (recipe === null) throw new fl.FeatureError('unknown_standout');
      Object.assign(pick, { standout: _standout_build(mh, preset, recipe), record: 'donor' });
      if (plate === null && Object.hasOwn(standout.PLATES, tkey(mh, preset))) pick.plate = plate_bytes(standout.PLATES[tkey(mh, preset)]);
    }
    out.push(pick);
  }
  // remove: cars to take out of the save (a record id or a spot id each). replace: a car to take out and a model to
  // put in the freed spot (the add path fills it). A car named more than once, by remove or replace, is one target.
  const remove_raw = list('remove');
  const replace_raw = list('replace');
  if (!Array.isArray(remove_raw) || !Array.isArray(replace_raw)) throw new fl.FeatureError('bad_request');
  const remove = [], replace = [], tids = new Set();
  for (const x of remove_raw) {
    const [kind, val] = _remove_ident(x);
    const tid = _target_id(kind, val);
    if (tids.has(tid)) continue;
    tids.add(tid);
    remove.push({ tid, kind, val });
  }
  for (const x of replace_raw) {
    if (!isDict(x) || !Object.hasOwn(x, 'key') || !Object.hasOwn(x, 'model') || Object.keys(x).some((k) => !['key', 'model', 'record', 'plate', 'police', 'variant', 'standout'].includes(k))) throw new fl.FeatureError('bad_request');
    const [kind, val] = _remove_ident(x.key);
    const tid = _target_id(kind, val);
    if (tids.has(tid)) throw new fl.FeatureError('bad_request');   // the same car removed and replaced, or replaced twice
    tids.add(tid);
    const mh = _hexid(x.model, 'bad_request');
    if (!MODELS().has(mh)) throw new fl.FeatureError('unknown_model');
    if (HELD_BACK.has(mh)) throw new fl.FeatureError('model_held_back');
    let plate = dget(x, 'plate') !== null ? plate_bytes(x.plate) : null;
    if (Object.hasOwn(x, 'standout')) {
      // a Standout Vehicle or game configuration look as the replacement, with the add's checks
      if (Object.keys(x).some((k) => !['key', 'model', 'plate', 'standout'].includes(k))) throw new fl.FeatureError('bad_request');
      if (!exp) throw new fl.FeatureError('experimental_only');
      const preset = _hexid(x.standout, 'bad_request');
      const recipe = standout.recipe(mh, preset);
      if (recipe === null) throw new fl.FeatureError('unknown_standout');
      if (standout.called(mh, preset)) throw new fl.FeatureError('standout_call_only');
      const build = _standout_build(mh, preset, recipe);   // checked in full here: invalid_standout before anything is written
      if (plate === null && Object.hasOwn(standout.PLATES, tkey(mh, preset))) plate = plate_bytes(standout.PLATES[tkey(mh, preset)]);
      replace.push({ tid, target: { kind, val }, model: mh, record: 'donor', plate, police: false, variant: null, standout: build });
      continue;
    }
    const rec = Object.hasOwn(x, 'record') ? x.record : 'auto';
    const police = Object.hasOwn(x, 'police') ? x.police : false;
    if (!['auto', 'donor', 'none'].includes(rec) || typeof police !== 'boolean' || (police && rec === 'none')) throw new fl.FeatureError('bad_request');
    // the replacement goes through the add path, with the add's checks
    const variant = _variant_of(x, mh, police, exp);
    if (police && variant === null && _police_build(mh) === null) throw new fl.FeatureError('no_police_build');
    if (MODELS().get(mh).tag === 'garage_unseen' && !SPECIAL_VEHICLES.includes(mh) && !exp && !police) throw new fl.FeatureError('model_not_garageable');
    replace.push({ tid, target: { kind, val }, model: mh, record: rec, plate, police, variant });
  }
  // shared: cars from vehicle share codes or files (SHARED CARS; vehicleshare), EXPERIMENTAL only
  const shared_raw = list('shared');
  if (!Array.isArray(shared_raw) || shared_raw.length > MAX_VEHICLES) throw new fl.FeatureError('bad_request');
  if (shared_raw.length) {
    if (!exp) throw new fl.FeatureError('experimental_only');
    for (const x of shared_raw) {
      const sh = vehicleshare().prepare(x);
      const [kind, val] = sh.target;
      if (kind === 'replace') {
        const [rk, rv] = _remove_ident(val);
        const tid = _target_id(rk, rv);
        if (tids.has(tid)) throw new fl.FeatureError('bad_request');
        tids.add(tid);
        replace.push({ tid, target: { kind: rk, val: rv }, model: sh.model, record: 'shared', plate: sh.plate, shared: sh });
        continue;
      }
      let spot = null;
      if (kind === 'spot') {
        spot = parseSpot(val);
        if (!spot) throw new fl.FeatureError('bad_spot');
      }
      out.push({ model: sh.model, edition: false, record: 'auto', spot, plate: sh.plate, police: false, variant: null, mods: [], siren: null, owner: 0, shared: sh });
    }
  }
  // moves: parked cars into other spots of the garages the save owns (MOVING CARS), EXPERIMENTAL
  const moves_raw = list('moves');
  if (!Array.isArray(moves_raw)) throw new fl.FeatureError('bad_request');
  const moves = [], move_seen = new Set();
  for (const x of moves_raw) {
    if (!isDict(x) || !setEq(setOf(x), new Set(['key', 'to'])) || typeof x.to !== 'string') throw new fl.FeatureError('bad_request');
    let kind, val, tid;
    const g = parseGuid(x.key);
    if (g !== null) { kind = 'guid'; val = g; tid = _target_id('guid', g); }
    else { kind = 'key'; val = _hexid(x.key, 'bad_request'); tid = hex(val); }
    if (!val || move_seen.has(tid)) throw new fl.FeatureError('bad_request');
    move_seen.add(tid);
    const to = parseSpot(x.to);
    if (!to || to[2] === null) throw new fl.FeatureError('bad_spot');
    moves.push({ kind, val, to });
  }
  if (moves.length && !exp) throw new fl.FeatureError('experimental_only');
  return { add: out, give: gives, ledger, experimental: exp, autosave, plates: edits, upgrades, remove, replace, untag, untrack, tracker,
    mods, mmSwaps: swaps, sirens, owners, moves, specs };
}

// The police variant an add or replacement asks for (POLICE VARIANTS), as its key, or null. It goes with "police":
// true, names one of that model's variants; the looks new in 1.54.0 (gpv 'experimental') need "experimental": true.
export function _variant_of(a, mh, police, exp) {
  if (!Object.hasOwn(a, 'variant')) return null;
  const vh = _hexid(a.variant, 'bad_request');
  if (!vh || police !== true) throw new fl.FeatureError('bad_request');
  if (_police_build(mh, vh) === null) throw new fl.FeatureError('no_police_variant');
  if (gpv.BY_KEY().get(vh).experimental && !exp) throw new fl.FeatureError('experimental_only');
  return vh;
}

// ---------------------------------------------------------------- GUIDs, serials and record ids
// New GUIDs under the save's own prefix (the high 32 bits every game-made row of a playthrough shares), from GUID_GAP
// above the highest low part in use (the game's 32-bit counter can wrap without touching the prefix, so a block that
// would pass 2^32 goes into the first gap that fits instead), never one in use in any inventory.
export class _Guids {
  constructor(used, hi) {
    this.hi = big(hi);
    const lows = new Set();
    for (const g of used) { const x = u64(g); if (x >> 32n === this.hi) lows.add(Number(x & 0xffffffffn)); }
    this.lows = [...lows].sort((a, b) => a - b);
    this.taken = new Set(this.lows);
    this.next = (this.lows.length ? this.lows[this.lows.length - 1] : 0) + GUID_GAP;
  }

  block(n) {
    let lo = this.next;
    let clash = lo + n - 1 > M32;
    for (let x = lo; !clash && x < lo + n; x++) clash = this.taken.has(x);
    if (clash) {
      lo = null;
      const edges = [-1, ...[...this.taken].sort((a, b) => a - b), M32 + 1];   // every value in use, the blocks given out so far too
      for (let i = 0; i + 1 < edges.length; i++) {
        if (edges[i + 1] - edges[i] - 1 >= n + 2 * GUID_GAP) { lo = edges[i] + 1 + GUID_GAP; break; }
      }
      if (lo === null) throw new fl.FeatureError('guid_overflow');
    }
    const out = [];
    for (let x = lo; x < lo + n; x++) { this.taken.add(x); out.push(_s64((this.hi << 32n) | BigInt(x))); }
    this.next = lo + n;
    return out;
  }
}

// A new nonzero 32-bit value (a serial or a record id) that nothing in the save uses; derived from seed, so the same
// edit of the same save always writes the same value.
export function _fresh32(seed, taken) {
  for (let k = 0; ; k++) {
    const x = J(`${seed}:${k}`);
    if (!taken.has(x) && x !== 0 && x !== M32) { taken.add(x); return x; }
  }
}

// Child rows [item, slot, eq] a newly added non-edition garage vehicle carries under its vehicle row: a police look's
// game-made rows (garagepolice.mod_rows); else the five base wear rows for four-wheeled civilian road vehicles and the
// model's own trunk row. No registration row (ADD_REGISTRATION_ROW is off). A police variant gets the police look's rows
// (or the plain car's) less any tracker row. These are the rows a game-made car has; _written_child_rows gives the rows
// actually written.
export function _vehicle_child_rows(mh, police = false, variant = null) {
  if (variant !== null && variant !== undefined) {
    const tslot = J(`slotid_vmod_${MODELS().get(mh).name}_base_tracker`);
    const ti = new Set(gpv.TRACKER_ITEMS);
    return _vehicle_child_rows(mh, true).filter((r) => !ti.has(r[0]) && r[1] !== tslot);
  }
  const mr = police ? gp.mod_rows(mh) : null;
  if (mr && mr.length) return mr.map((r) => [...r]);
  const m = MODELS().get(mh);
  const rows = [];
  if (!NO_REG_CLASSES.has(m.class) && m.gameClass !== 'VC_CYCLE') {
    if (ADD_REGISTRATION_ROW) rows.push([REGISTRATION_ITEM, S_REGISTRATION, true]);
    if (WEAR_CLASSES.has(m.class) && m.name) {
      for (const [kind, item] of WEAR_ROWS) rows.push([item, J(`slotid_vmod_${m.name}_base_wear_${kind}`), false]);
    }
  }
  const trunk = m.trunk || null;
  if (trunk) rows.push([TRUNK_ITEM.get(trunk), S_TRUNK, false]);
  return rows;
}

// The child rows _build writes under an added car: _vehicle_child_rows less any tracker row (TRACKERS).
export const _written_child_rows = (mh, police = false, variant = null) => _vehicle_child_rows(mh, police, variant).filter((r) => WRITE_TRACKERS || !TRACKER_ITEMS.has(r[0]));

const empty = (x) => !x || ((Array.isArray(x) || typeof x === 'string') && !x.length) || (isDict(x) && !Object.keys(x).length);

// The record source of a model (or of its edition car): a garagedata donor or a garagestock stock build, or null,
// without its tracker words (_tracker_free; TRACKERS).
export const _donor = (mh, edition) => _tracker_free(_donor_source(mh, edition));

// The record source of a plain add: ARMED BUILDS' build for a call with "armed": true, else _donor().
export function _armed_or_donor(mh, a) {
  if (a.armed) return _tracker_free(garm.ARMED().get(mh) ?? null);
  return _donor(mh, dget(a, 'edition', false));
}

// _donor() before the tracker words are taken out: edition cars and SPECIAL_VEHICLES keep their garagedata donor; for
// the rest a clean native stock build, then a clean garagedata donor, then a stock build, then an upgraded donor, then
// the game's own configuration (GAME VARIANTS, source 'gamedata', experimental).
export function _donor_source(mh, edition) {
  if (edition) return EDITIONS().get(mh).donor ?? null;
  if (SPECIAL_VEHICLES.includes(mh)) return gd.DONORS().get(mh) || gs.STOCK().get(mh) || gvar.GAME_STOCK().get(mh) || null;
  const stock = gs.STOCK().get(mh) ?? null;
  const donor = gd.DONORS().get(mh) ?? null;
  if (stock !== null && stock.source === 'native') return stock;
  if (donor !== null && empty(donor.upgrades)) return donor;
  if (stock !== null) return stock;
  return donor !== null ? donor : (gvar.GAME_STOCK().get(mh) ?? null);
}

// True when a record is only the game's own configuration (source 'gamedata', GAME VARIANTS) and so is offered
// experimental-only; the curated SPECIAL_VEHICLES are the exception.
export const _gamebuild_gated = (mh, d) => Boolean(d) && d.source === 'gamedata' && !SPECIAL_VEHICLES.includes(mh);

const _TRACKER_FREE = new WeakMap();
// A build as Save Garage writes it (TRACKERS): without the tracker words, every other part, byte and field as it was,
// 'words' and 'bytes' (and a donor's CRC) worked out again. The entry itself when it has none, or with WRITE_TRACKERS.
export function _tracker_free(d) {
  if (d === null || d === undefined || WRITE_TRACKERS) return d ?? null;
  const hit = _TRACKER_FREE.get(d);
  if (hit !== undefined) return hit;
  let out;
  if (d.kind === 'stock') {
    const b = hexToBuf(d.parts_hex);
    const words = [];
    for (let k = 0; k + 4 <= b.length; k += 4) words.push(b.readUInt32LE(k));
    const keep = words.filter((w) => !TRACKER_WORDS.has(w));
    out = keep.length === words.length ? d : { ...d, parts_hex: packWords(keep).toString('hex'), words: keep.length, bytes: d.bytes - 4 * (words.length - keep.length) };
  } else {
    const raw = hexToBuf(d.hex);
    const [nw, crc] = record_drop_words(raw, TRACKER_WORDS);
    out = nw.equals(raw) ? d : { ...d, hex: nw.toString('hex'), crc, words: record_words(nw).length, bytes: nw.length };
  }
  _TRACKER_FREE.set(d, out);
  return out;
}

// The police look of a model as a build _stock_record_raw takes (POLICE LOOK): the model's NORMAL spec and the patrol
// car's part list (garagepolice), less OMITTED_PARTS; null for a model without a police list or a known normal spec.
// With a variant (POLICE VARIANTS): that variant's parts, less VARIANT_OMITTED; a variant of the model's own police
// list (<model>_police) goes on the police spec. null when the variant isn't the model's.
export function _police_build(mh, variant = null) {
  const v = variant !== null && variant !== undefined ? (gpv.BY_KEY().get(variant) ?? null) : null;
  if (variant !== null && variant !== undefined && (v === null || v.model !== mh)) return null;
  const parts = v ? v.parts : gp.police_parts(mh);
  const m = MODELS().get(mh);
  if (!parts || !parts.length || !m || !m.name) return null;
  const src = gs.STOCK().get(mh) || gd.DONORS().get(mh) || gvar.GAME_STOCK().get(mh) || null;
  let spec = J(m.name + '_base_spec');
  const pol_spec = J(m.name + '_police_spec');
  if (src === null || (u32(src.spec) !== spec && u32(src.spec) !== pol_spec)) return null;
  if (u32(src.spec) === pol_spec && m.item !== J(`vehiclespec_${m.name}_base_spec_item`)) return null;
  // with WRITE_TRACKERS on, what 1.49.0 left out of a police look: the marker and the advanced tracker; a variant never
  // carries one
  const omit = v ? VARIANT_OMITTED : WRITE_TRACKERS ? new Set([0x41c9fac3, ADVANCED_TRACKER]) : OMITTED_PARTS;
  const words = parts.filter((p) => !omit.has(p));
  if (v && v.list) spec = pol_spec;
  return { kind: 'stock', model: mh, spec, config: 0, preset: 0, source: v ? 'police_variant' : 'police',
    words: words.length, bytes: 42 + 4 * words.length + 12 + PLATE_LEN + 12, upgrades: [],
    note: v ? `police look: the game's ${v.label} on the normal car (${v.preset !== null && v.preset !== undefined ? "someasshole's data" : "the game's vehicle data"})`
      : `police look: a patrol car's parts on the normal car (${u32(src.spec) === pol_spec ? 'street donor' : 'Neon Tide'})`,
    parts_hex: packWords(words).toString('hex') };
}

// The police variant a vehicle row's record is (POLICE VARIANTS: 80% of the variant's own parts, under the model's own
// item), or null.
export function _police_variant(row, recs, rec_by_id) {
  const key = u32(row.cols[V_KEY]);
  const hits = key ? (rec_by_id.get(key) || []) : [];
  if (hits.length !== 1) return null;
  const raw = _record_raw(recs[hits[0]]);
  const mh = _record_model(raw);
  if (mh === null || !gpv.of_model(mh).length || MODELS().get(mh)?.item !== row.item) return null;
  return gpv.named(mh, record_words(raw) || []);
}

// The models the Garage adds with a police look: those _police_build can build, in catalogue order.
export const police_models = () => [...MODELS().keys()].filter((mh) => _police_build(mh) !== null);

// POLICE AND EMERGENCY SECTION (1.51.0): the page's "Police & emergency" tab, in groups.
export const POLICE_GROUPS = ['police', 'sheriff_highway', 'slicktop', 'police_spec', 'fire_ems', 'other'];
export const SHERIFF_HIGHWAY = new Set();                // variant keys known to be a sheriff's or highway patrol look (none yet)
// the police looks tested on a PS5: Police Tempesta, Police '19 Buffalo (the owner's, 1.48.0 and 1.50.0; the Tempesta
// also MartinXJason's, #202, 1.55.0: it does NOT show on the map as a personal vehicle) and the Police Lowline
// (NexusRisen's, #132)
export const POLICE_LOOK_PS5 = new Set([0x1044926f, 0x36f2d2cf, 0x57a536c6]);

export function _police_group(kind, slicktop, key = null) {
  if (kind === 'ambulance' || kind === 'fire') return 'fire_ems';
  if (kind !== 'police') return 'other';
  if (slicktop || (key !== null && gpv.BY_KEY().get(key)?.unmarked)) return 'slicktop';
  return SHERIFF_HIGHWAY.has(key) ? 'sheriff_highway' : 'police';
}

// Python's round(x, 3), ties to even
const round3 = (x) => { const y = x * 1000, f = Math.floor(y), d = y - f; return (d > 0.5 ? f + 1 : d < 0.5 ? f : (f % 2 === 0 ? f : f + 1)) / 1000; };

// The game configuration a police look matches best, by the share of parts it has with each police variant of the
// model: [config, share] or [null, 0].
export function _closest_config(mh) {
  const have = new Set(gp.police_parts(mh) || []);
  let best = [null, 0.0];
  for (const v of gpv.of_model(mh)) {
    const p = new Set(v.parts);
    const both = [...have].filter((x) => p.has(x)).length;
    const share = both / Math.max(1, new Set([...have, ...p]).size);
    if (share > best[1]) best = [v.config, round3(share)];
  }
  return best;
}

// {livery, lights, sound}: the police livery, light set and siren sound part a part list holds (8 hex or null).
export function _kit_state(mh, words) {
  const w = [...(words || [])];
  const hx = (x) => (x !== undefined && x !== null ? hex(x) : null);
  const lw = _livery_words(mh);
  return { livery: hx(w.find((x) => lw.has(x))), lights: hx(w.find((x) => gpk.ALL_LIGHTS().has(x))), sound: hx(w.find((x) => gpk.SIREN_SOUNDS().has(x))) };
}

// The cards of the Police & emergency section: every look the Garage adds with "police": true, in groups.
export function police_looks() {
  const out = [];
  const bars = new Map();
  for (const v of gpv.VARIANTS()) for (const n of v.roof_bar) bars.set(gp._joaat(n), n);
  for (const mh of police_models()) {
    const [cfg, share] = _closest_config(mh);
    const roof = gp.police_parts(mh).filter((p) => bars.has(p)).map((p) => bars.get(p));
    out.push({ id: hex(mh), model: hex(mh), variant: null, label: `Police ${model_label(mh)}`, modelLabel: model_label(mh),
      modelName: MODELS().get(mh).name, config: cfg, configExact: false, configShare: share, kind: 'police',
      group: _police_group('police', !roof.length), slicktop: !roof.length, roofBar: roof, tested: POLICE_LOOK_PS5.has(mh),
      experimental: false, standout: false, unmarked: false, policeSpec: false, kit: _kit_state(mh, gp.police_parts(mh)) });
  }
  for (const v of gpv.VARIANTS()) {
    const mh = v.model;
    if (HELD_BACK.has(mh) || _police_build(mh, v.key) === null) continue;
    out.push({ id: hex(v.key), model: hex(mh), variant: hex(v.key), label: v.label, modelLabel: model_label(mh),
      modelName: v.model_name, config: v.config, configExact: true, configShare: 1.0, kind: v.kind,
      group: _police_group(v.kind, v.slicktop, v.key), slicktop: v.slicktop, roofBar: [...v.roof_bar],
      tested: v.ps5 !== null && v.ps5 !== undefined, experimental: Boolean(v.experimental),
      standout: v.preset !== null && v.preset !== undefined, unmarked: Boolean(v.unmarked), policeSpec: false, kit: _kit_state(mh, v.parts),
      // the 3D assets' entry its configuration number belongs to: the model's, or its own police list's
      model3d: v.list ? hex(J(v.list)) : null });
  }
  // POLICE SPEC (#155): the plain car with its record on the model's police spec, an unmarked police car
  for (const mh of POLICE_SPEC().keys()) {
    const d = !HELD_BACK.has(mh) && MODELS().has(mh) ? _donor(mh, false) : null;
    if (d === null) continue;
    out.push({ id: 'spec:' + hex(mh), model: hex(mh), variant: null, label: `${model_label(mh)} (police spec)`,
      modelLabel: model_label(mh), modelName: MODELS().get(mh).name, config: d.configNumber ?? null,
      configExact: false, configShare: 0.0, kind: 'police', group: 'police_spec', slicktop: true,
      roofBar: [], tested: POLICE_SPEC_PS5.has(mh), experimental: !POLICE_SPEC_PS5.has(mh),
      standout: false, unmarked: true, policeSpec: true });
  }
  return out;
}

// True when a vehicle row's record is a police look (POLICE LOOK): it names a model with a police list here, under that
// model's own spec item, and its parts hold every one of gp.POLICE_MARKERS, which no civilian build has.
export function _is_police_look(row, recs, rec_by_id) {
  const key = u32(row.cols[V_KEY]);
  const hits = key ? (rec_by_id.get(key) || []) : [];
  if (hits.length !== 1) return false;
  const raw = _record_raw(recs[hits[0]]);
  const mh = _record_model(raw);
  if (mh === null || !gp.police_parts(mh) || MODELS().get(mh)?.item !== row.item) return false;
  const words = new Set(record_words(raw) || []);
  return gp.POLICE_MARKERS.every((p) => words.has(p));
}

// 'donor' or 'none' for one add (CARS WITHOUT A RECORD): an explicit 'donor' or 'none' as asked; for 'auto' an edition
// car gets none, a garage_seen model 'donor' whenever a build exists, others 'donor' for a native or clean build.
export function _record_mode(a) {
  if (a.police || a.standout || a.shared) return 'donor';   // these builds supply their own record
  const d = _donor(a.model, a.edition);
  if (a.record === 'donor') {
    if (d === null) throw new fl.FeatureError('no_donor');
    return 'donor';
  }
  if (a.record === 'none') return 'none';
  if (a.edition) return 'none';
  if (MODELS().get(a.model).tag === 'garage_seen') return d !== null ? 'donor' : 'none';
  return d !== null && (d.source === 'native' || empty(d.upgrades)) ? 'donor' : 'none';
}

// [the properties to give, the adds with their mode, kind, garage and spot].
export function _plan(req, v, ctx) {
  const owned = v.owned;
  const gives = req.give.filter((pid) => !owned.has(pid));
  const adds = [];
  // edition cars first: one each, at spot 0 of their own garage
  const have_slots = new Set(v.vehicles.filter((r) => v.by_guid.get(r.parent_guid) === v.exclusive).map((r) => r.slot));
  const taken = _taken(v);
  const extra_gives = [];
  for (const a of req.add) {
    if (!a.edition) continue;
    const e = EDITIONS().get(a.model);
    if (have_slots.has(e.slot)) continue;               // the save has this edition car already
    if (EDITION_EXPERIMENTAL.has(a.model) && !req.experimental) throw new fl.FeatureError('edition_not_delivered');   // the GTA+ Elegy (#85)
    const mode = _record_mode(a);
    if (a.plate !== null && mode !== 'donor') throw new fl.FeatureError('bad_request');   // a plate goes in a record
    const gpid = e.garage;
    if (taken.has(spotKey([gpid, false, 0])) || taken.has(spotKey([gpid, true, 0]))) throw new fl.FeatureError('spot_taken');
    if (mode === 'donor' && !owned.has(gpid) && !gives.includes(gpid) && !extra_gives.includes(gpid)) extra_gives.push(gpid);   // delivered with its garage
    have_slots.add(e.slot);
    taken.add(spotKey([gpid, false, 0])); taken.add(spotKey([gpid, true, 0]));
    adds.push({ ...a, mode, kind: 'edition' });
  }
  gives.push(...extra_gives);
  const garages = _garages(v, gives);
  const look_recs = [...ctx.records.values()];
  const look_ids = new Map();
  look_recs.forEach((r, i) => { if (isDict(r) && isInt(r[K_REC_ID])) look_ids.set(u32(r[K_REC_ID]), [i]); });
  // 1.56.0: the same car is the same model with the same look: the police variant asked, else the police look or not
  const same_car = (r, a) => {
    if (r.item !== MODELS().get(a.model).item) return false;
    const pv = _police_variant(r, look_recs, look_ids);
    if (a.variant !== null && a.variant !== undefined) return pv !== null && pv.key === a.variant;
    return pv === null && _is_police_look(r, look_recs, look_ids) === Boolean(a.police);
  };
  const prio = { garage: 0, unavailable: 0, safehouse: 1, story: 1, edition: 2 };
  for (const a of req.add) {
    if (a.edition) continue;
    const mode = _record_mode(a);
    if (a.plate !== null && mode !== 'donor') throw new fl.FeatureError('bad_request');
    const sh = a.shared ?? null;
    if (sh && MODELS().get(a.model).tag === 'edition') {
      // SHARED CARS: an edition's car only into a save with the edition
      if (!vehicleshare().has_edition(v, MODELS().get(a.model).edition)) throw new fl.FeatureError('share_edition_missing');
    }
    const spot = a.spot;
    let pick = null;
    if (spot === null) {
      if (!sh && !a.slot_model && v.vehicles.some((r) => same_car(r, a))) continue;   // owned already: applying again changes nothing
      const order = [...garages].sort((x, y) => (Number(x.ambient) - Number(y.ambient)) || ((prio[x.kind] ?? 3) - (prio[y.kind] ?? 3)));
      for (const g of order) {
        if (g.ambient && !req.experimental) continue;
        for (const k of SPOT_ORDER.get(gKey(g.capacity, g.ambient))) {
          if (!taken.has(spotKey([g.pid, g.ambient, k]))) { pick = [g, k]; break; }
        }
        if (pick) break;
      }
      if (pick === null) {
        // free spots left only in a story safehouse's parking, which takes a car only with experimental: say so
        if (garages.some((g) => g.ambient && SPOT_ORDER.get(gKey(g.capacity, true)).some((k) => !taken.has(spotKey([g.pid, true, k]))))) throw new fl.FeatureError('parking_only');
        throw new fl.FeatureError('no_free_spot');
      }
    } else {
      const [pid, ambient] = spot;
      let k = spot[2];
      if (!PROPERTIES().has(pid)) throw new fl.FeatureError('bad_spot');
      if (PROPERTIES().get(pid).kind === 'impound') throw new fl.FeatureError('bad_spot');   // impound lots hold impounded cars only
      if (!owned.has(pid) && !gives.includes(pid)) throw new fl.FeatureError('not_owned');
      if (owned.has(pid) && !owned.get(pid).shape_ok) throw new fl.FeatureError('garage_layout');
      const gs_ = garages.filter((g) => g.pid === pid && g.ambient === ambient);
      if (!gs_.length) throw new fl.FeatureError('bad_spot');
      const g = gs_[0];
      if (a.standout && (g.kind !== 'garage' || g.row === null)) throw new fl.FeatureError('bad_spot', _standout_spot_why(pid, false, g.kind === 'garage'));
      if (k === null) {
        if (!sh && !a.slot_model && g.row !== null && v.vehicles.some((r) => r.parent_guid === g.row.guid && same_car(r, a))) continue;   // that garage holds it already
        k = SPOT_ORDER.get(gKey(g.capacity, ambient)).find((x) => !taken.has(spotKey([pid, ambient, x]))) ?? null;
        if (k === null) throw new fl.FeatureError('spot_taken');
      }
      if (k >= g.capacity) throw new fl.FeatureError('bad_spot');
      if (taken.has(spotKey([pid, ambient, k]))) {
        const here = v.vehicles.filter((r) => g.row !== null && r.parent_guid === g.row.guid && r.slot === SPOT[k]);
        if (sh) {
          if (here.length && _same_shared(v, ctx, here[0], sh)) continue;   // the spot holds this shared car already
          throw new fl.FeatureError('spot_taken');
        }
        if (here.length && a.slot_model) {
          // AIRCRAFT CALLED WITH SCOOTERBROTHERS: the same one is the road car's ItemId over this aircraft's record
          const entry = ctx.records.get(u32(here[0].cols[V_KEY]));
          const so = a.standout ?? null;
          const eraw = entry ? _record_raw(entry) : null;
          if (here[0].item === MODELS().get(a.slot_model).item && entry && _record_model(eraw) === a.model
            && (so === null || (u32(here[0].cols[V_PRESET]) === so.preset && arrEq(record_words(eraw) || [], so.parts)))) continue;
          throw new fl.FeatureError('spot_taken');
        }
        if (here.length && here[0].item === MODELS().get(a.model).item) {
          const so = a.standout ?? null;
          if (so === null) {
            if (same_car(here[0], a)) continue;        // the ordinary add treats the model, with its look, as the identity
            throw new fl.FeatureError('spot_taken');   // 1.56.0: the plain car in a police look's spot, or the reverse
          }
          // a Standout Vehicle is the same one only with the same preset, spec and parts in their order
          const cols = here[0].cols;
          const entry = ctx.records.get(u32(cols[V_KEY]));
          const raw = entry ? _record_raw(entry) : null;
          if (u32(cols[V_PRESET]) === so.preset && raw && arrEq(record_words(raw) || [], so.parts)
            && raw.readUInt32LE(16) === so.spec && raw.readUInt32LE(20) === so.model) continue;
        }
        throw new fl.FeatureError('spot_taken');
      }
      pick = [g, k];
    }
    const m = MODELS().get(a.model);
    const m_ed = m.tag === 'edition' ? m.edition : '';
    // EDITION ADD-ON CARS: an add-on's car into a save that shows no sign of the add-on, untested (#196)
    if (m_ed && !sh && !req.experimental && !_p('_has_edition', _has_edition)(v, m_ed)) throw new fl.FeatureError('edition_not_owned', m_ed);
    if (mode === 'donor' && !req.experimental && !a.police && !a.standout && !sh && _gamebuild_gated(a.model, _donor(a.model, false))) {
      throw new fl.FeatureError('experimental_only');   // GAME VARIANTS: a build from the game's configuration, untested
    }
    if (mode === 'none' && !req.experimental) {
      // no record (SaveKey 0): spawns on its brake discs with no wheels, so only on request (CARS WITHOUT A RECORD)
      throw new fl.FeatureError(a.record === 'none' && _donor(a.model, false) !== null ? 'no_record_asked' : 'no_parts_record');
    }
    const [g, k] = pick;
    taken.add(spotKey([g.pid, g.ambient, k]));
    adds.push({ ...a, mode, kind: 'garage', garage: g, k });
  }
  return [gives, adds];
}

// The Vehicles section's records, or garage_layout.
function _recs_of(s) {
  try {
    const recs = fl.payload(s.text(SEC_VEH), SEC_VEH)[K_RECORDS];
    if (!Array.isArray(recs)) throw new TypeError();
    return recs;
  } catch (e) {
    if (layoutErrors(e)) throw new fl.FeatureError('garage_layout');
    throw e;
  }
}

// The plate edits to make (PLATES): a car whose record holds the new plate already is skipped; stale_item, read_only.
export function _plan_plates(req, s, v) {
  if (!req.plates.length) return [];
  const recs = _recs_of(s);
  const cars = _plates(v, recs);
  const plan = [];
  for (const e of req.plates) {
    const hits = [...cars].filter(([, c]) => c.key === hex(e.key));
    if (!hits.length) throw new fl.FeatureError('stale_item');
    const [g, car] = hits[0];
    if (hits.length !== 1 || !PLATE_EDIT.includes(car.why)) throw new fl.FeatureError('read_only');
    if (car.old === e.new) continue;                    // that plate already: applying again changes nothing
    if ((car.plate || '') !== e.from) throw new fl.FeatureError('stale_item');   // the placeholder: read() shows no plate, so from is ''
    const r = v.by_guid.get(g);
    const cont = v.by_guid.get(v.by_guid.get(r.parent_guid).parent_guid);
    plan.push({ guid: g, key: e.key, index: car.index, offset: car.offset, old: car.old, new: e.new, from: car.plate, to: e.to,
      property: v.by_guid.get(cont.parent_guid).item, spot: SPOT_INDEX.get(r.slot) });
  }
  return plan;
}

// Plan parked-car upgrade edits: upgrades already in the record are skipped; a slot holding another mod, slot_in_use.
export function _plan_upgrades(req, s, v) {
  if (!req.upgrades.length) return [];
  const recs = _recs_of(s);
  const cars = _plates(v, recs);
  const ups = _upgrades(v, recs, cars);
  const plan = [];
  for (const e of req.upgrades) {
    const hk = hex(e.key);
    const hits = [...ups].filter(([, u]) => u.key === hk);
    if (!hits.length) throw new fl.FeatureError('stale_item');
    const [g, up] = hits[0];
    if (hits.length !== 1 || up.why) throw new fl.FeatureError('read_only');
    const add = [], rows_spec = [], words = [];
    for (const uid of e.add) {
      if (up.blocked.includes(uid)) throw new fl.FeatureError('slot_in_use');
      if (up.installed.includes(uid)) continue;
      const [slot_h, has_item, has_word] = up.slots[uid];
      const spec = UPGRADES[uid];
      add.push(uid);
      if (!has_item) rows_spec.push([spec.item, slot_h]);
      if (!has_word) words.push(spec.word);
    }
    if (!add.length) continue;
    const r = v.by_guid.get(g);
    const cont = v.by_guid.get(v.by_guid.get(r.parent_guid).parent_guid);
    plan.push({ guid: g, key: e.key, index: up.index, model: up.model, property: v.by_guid.get(cont.parent_guid).item,
      spot: SPOT_INDEX.get(r.slot), add, rows_spec, words });
  }
  return plan;
}

// Map {record id: the number in its bytes 24-25} of every vehicle record of the save that is in the known layout.
export function _record_numbers(s) {
  let recs;
  try {
    recs = fl.payload(s.text(SEC_VEH), SEC_VEH)[K_RECORDS];
  } catch (e) {
    if (layoutErrors(e)) return new Map();
    throw e;
  }
  const out = new Map();
  for (const rec of Array.isArray(recs) ? recs : []) {
    const raw = _record_raw(rec);
    if (raw !== null && record_tlvs(raw) !== null) out.set(u32(rec[K_REC_ID]), raw.readUInt16LE(24));
  }
  return out;
}

// Map {vehicle row GUID: null (its tag can be cleared) or why not} for every vehicle row that carries TAG_BIT (RED TAG):
// only a car an editor added (a registration row under a non-edition car, or a record whose bytes 24-25 are 0); 'game'
// for a car the game itself marked, else 'edition', 'no_record', 'not_parked'.
export function _untag_state(v, nums) {
  const out = new Map();
  for (const r of v.vehicles) {
    if (!(Number(r.cols[V_BITS]) & TAG_BIT)) continue;
    const par = v.by_guid.get(r.parent_guid);
    const key = u32(r.cols[V_KEY]);
    const kids = v.kids.get(r.guid) || [];
    if (par === v.exclusive) out.set(r.guid, 'edition');
    else if (!key) out.set(r.guid, 'no_record');
    else if (par === undefined || par.slot !== S_GARAGE || !SPOT_INDEX.has(r.slot)) out.set(r.guid, 'not_parked');
    else if (kids.some((k) => k.slot === S_REGISTRATION) || nums.get(key) === 0) out.set(r.guid, null);
    else out.set(r.guid, 'game');
  }
  return out;
}

// The cars whose TAG_BIT to clear: [[row, old bits, new bits]]. "all" takes every car _untag_state offers; a list names
// cars by record id (stale_item, record_shared, read_only). A named car without the bit is skipped.
export function _plan_untag(req, s, v) {
  if (!req.untag || (Array.isArray(req.untag) && !req.untag.length)) return [];
  const state = _untag_state(v, _record_numbers(s));
  let rows;
  if (req.untag === 'all') rows = v.vehicles.filter((r) => state.has(r.guid) && state.get(r.guid) === null);
  else {
    rows = [];
    for (const key of req.untag) {
      const hits = v.vehicles.filter((r) => u32(r.cols[V_KEY]) === key);
      if (!hits.length) throw new fl.FeatureError('stale_item');
      if (hits.length !== 1) throw new fl.FeatureError('record_shared');
      const r = hits[0];
      if (!state.has(r.guid)) continue;                 // no tag bit: nothing to clear
      if (state.get(r.guid) !== null) throw new fl.FeatureError('read_only');
      if (!rows.includes(r)) rows.push(r);
    }
  }
  return rows.map((r) => [r, r.cols[V_BITS], Number(r.cols[V_BITS]) & ~TAG_BIT]);
}

// Clear TAG_BIT in the VehicleBitSets cell of each planned car, in place, and check that the inventory reads back as
// before with exactly those cells changed.
export function _write_untag(t, v, plan) {
  const k = `"${K_VEH}":`;
  for (const [r, old, nw] of plan) {
    const at = t.indexOf(k, money._main(t, 0));
    if (at < 0) throw new fl.FeatureError('garage_layout');
    const cols = new Map(fl.members(t, at + k.length).map(([kk, a]) => [kk, a]));
    if (!arrEq([...cols.keys()], VEH_COLUMNS)) throw new fl.FeatureError('garage_layout');
    t = fl.typed_set(t, cols.get(V_BITS), r.pos, _tok(old), _tok(nw));
  }
  const v2 = _view(t);
  const want = new Map(plan.map(([r, , nw]) => [r.guid, nw]));
  if (v2.rows.length !== v.rows.length) throw new fl.FeatureError('verify_failed');
  v.rows.forEach((a, i) => {
    const b = v2.rows[i];
    if (a.list !== b.list || a.guid !== b.guid || a.parent_guid !== b.parent_guid || a.item !== b.item || a.slot !== b.slot) throw new fl.FeatureError('verify_failed');
    if (a.list === 2) {
      const exp = { ...a.cols, ...(want.has(a.guid) ? { [V_BITS]: want.get(a.guid) } : {}) };
      if (!pyEqual(b.cols, exp)) throw new fl.FeatureError('verify_failed');
    } else if (!pyEqual([a.qty, a.eq], [b.qty, b.eq])) throw new fl.FeatureError('verify_failed');
  });
  if (!pyEqual(v2.items, v.items) || !arrEq(v2.parents, v.parents)) throw new fl.FeatureError('verify_failed');
  return [t, v2];
}

// ---------------------------------------------------------------- removing a tracker (REMOVE TRACKER)
const SLOT_ITEMS = memo(() => new Set([...SLOT_CARS()].map((x) => MODELS().get(x).item)));

// Map {vehicle row GUID: state} for every vehicle of inventory 0 with a tracker (TRACKERS): a tracker word in its
// record's parts or a tracker row under it. state: key, index, kind ('advanced', 'integrated', 'military' or
// 'aircraft'), words, rows and why: null when "untrack" can take it out, else impound, not_parked, no_record, shared,
// layout, or parking (a safehouse's parking: only with "experimental", 1.56.0, #196).
export function _car_trackers(v, recs) {
  const by_id = _rec_index(recs);
  const refs = new Map();
  for (const inv of v.invs) {
    const obj = isDict(inv) ? (inv[K_VEH] || {}) : {};
    const d = isDict(obj[V_KEY]) ? dget(obj[V_KEY], '$data', []) : [];
    for (const x of d) if (isInt(x) && u32(x)) refs.set(u32(x), (refs.get(u32(x)) || 0) + 1);
  }
  const by_item = BY_ITEM();
  const out = new Map();
  for (const r of v.vehicles) {
    const key = u32(r.cols[V_KEY]);
    const hits = key ? (by_id.get(key) || []) : [];
    const raw = hits.length === 1 ? _record_raw(recs[hits[0]]) : null;
    const words = raw !== null ? record_words(raw) : null;
    const rmodel = raw !== null ? _record_model(raw) : null;
    const called = rmodel !== null && CALLABLE().has(rmodel);   // an aircraft or military vehicle: its own tracker words too
    const tw = (words || []).filter((w) => TRACKER_WORDS.has(w) || (called && CALLED_TRACKER_WORDS.has(w)));
    const trows = (v.kids.get(r.guid) || []).filter((k) => TRACKER_ITEMS.has(k.item));
    if (!tw.length && !trows.length) continue;
    const kinds = new Set([...tw.map((w) => TRACKER_WORDS.get(w) || CALLED_TRACKER_WORDS.get(w)), ...trows.map((k) => TRACKER_ITEMS.get(k.item))]);
    let m = by_item.get(r.item);
    if (called && m !== undefined && m.hash !== rmodel && SLOT_ITEMS().has(r.item)) m = MODELS().get(rmodel);   // a road car's item, its own record
    const par = v.by_guid.get(r.parent_guid);
    const cont = par !== undefined && par.slot === S_GARAGE ? v.by_guid.get(par.parent_guid) : undefined;
    const prop = cont !== undefined ? v.by_guid.get(cont.parent_guid) : undefined;
    let why;
    if ((prop !== undefined && PROPERTIES().get(prop.item)?.kind === 'impound') || (prop === undefined && r.cols[V_IMPOUND])) why = 'impound';
    else if (prop === undefined || !SPOT_INDEX.has(r.slot)) why = 'not_parked';
    else if (!key) why = 'no_record';
    else if ((refs.get(key) || 0) !== 1 || hits.length !== 1) why = 'shared';
    else if (words === null || m === undefined || !m.name || _record_model(raw) !== m.hash || trows.length > 1
      || trows.some((k) => k.list !== 1 || k.slot !== J(`slotid_vmod_${m.name}_base_tracker`) || (v.kids.get(k.guid) || []).length)) why = 'layout';
    else if (cont.slot === S_AMBIENT) why = 'parking';
    else why = null;
    out.set(r.guid, { key: key ? hex(key) : null, index: hits.length === 1 ? hits[0] : null,
      kind: kinds.has('advanced') ? 'advanced' : kinds.has('integrated') ? 'integrated' : kinds.has('military') ? 'military' : 'aircraft',
      words: tw, rows: trows, why });
  }
  return out;
}

// The cars whose tracker to take out: [[row, state]] (stale_item, record_shared, read_only, experimental_only for a car
// in a safehouse's parking). A named car without a tracker is skipped.
export function _plan_untrack(req, v, state) {
  const plan = [];
  for (const key of req.untrack) {
    const hits = v.vehicles.filter((r) => u32(r.cols[V_KEY]) === key);
    if (!hits.length) throw new fl.FeatureError('stale_item');
    if (hits.length !== 1) throw new fl.FeatureError('record_shared');
    const st = state.get(hits[0].guid);
    if (st === undefined) continue;                     // no tracker: nothing to take out
    if (st.why === 'parking' && !req.experimental) throw new fl.FeatureError('experimental_only');
    if (st.why !== null && st.why !== 'parking') throw new fl.FeatureError('read_only');
    plan.push([hits[0], st]);
  }
  return plan;
}

// Take the tracker out of each car req.untrack names (REMOVE TRACKER): its tracker row and the tracker word of its
// record, nothing else; checked and read back. Returns [new Buffer, log].
export function _apply_untrack(b, req) {
  const s = new fl.Save(b);
  const t = s.text(SEC_INV);
  const v = _view(t);
  const recs = _recs_of(s);
  const plan = _plan_untrack(req, v, _car_trackers(v, recs));
  if (!plan.length) return [b, []];
  const removed = plan.flatMap(([, st]) => st.rows);
  if (removed.length) {
    const lay = _remove_layout(v, removed);
    const t2 = _remove_inventory(t, v, lay);
    _verify_inventory(t2, v, _expected_after_remove(v, lay));
    s.set_text(SEC_INV, t2);
  }
  const drops = plan.filter(([, st]) => st.words.length).map(([, st]) => ({ index: st.index, words: st.words }));
  const want_words = new Map();
  if (drops.length) {
    const vt = s.text(SEC_VEH);
    const whole = fl.payload(vt, SEC_VEH);
    const old = whole[K_RECORDS];
    const [vt2, edited] = _write_record_edits(vt, old, [], [], drops);
    _check_record_edits(whole, fl.payload(vt2, SEC_VEH), old, edited, drops.map((d) => d.index));
    s.set_text(SEC_VEH, vt2);
    for (const d of drops) want_words.set(d.index, record_words(_record_raw(old[d.index])).filter((w) => !d.words.includes(w)));
  }
  const out = s.build();
  // read back: each car where it stood, with its record and every other row and part, and no tracker left
  const s2 = new fl.Save(out);
  const v2 = _view(s2.text(SEC_INV));
  const recs2 = fl.payload(s2.text(SEC_VEH), SEC_VEH)[K_RECORDS];
  const left = _car_trackers(v2, recs2);
  const noP = (c) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== P));
  const rowsOf = (vv, g, gone) => (vv.kids.get(g) || []).filter((k) => !gone.has(k.guid)).map((k) => [k.guid, k.item, k.slot]).sort(cmpTuple);
  for (const [r, st] of plan) {
    const r2 = v2.by_guid.get(r.guid);
    const gone = new Set(st.rows.map((k) => k.guid));
    if (r2 === undefined || !pyEqual(noP(r2.cols), noP(r.cols)) || r2.parent_guid !== r.parent_guid || left.has(r.guid)
      || !pyEqual(rowsOf(v2, r.guid, new Set()), rowsOf(v, r.guid, gone))) throw new fl.FeatureError('verify_failed');
    if (st.index !== null && want_words.has(st.index)) {
      const raw2 = _record_raw(recs2[st.index]);
      if (raw2 === null || !arrEq(record_words(raw2), want_words.get(st.index))) throw new fl.FeatureError('verify_failed');
    }
  }
  const log = [];
  for (const [r, st] of plan) {
    const par = v.by_guid.get(r.parent_guid);
    const cont = v.by_guid.get(par.parent_guid);
    let mh = st.index !== null ? _record_model(_record_raw(recs[st.index])) : null;
    if (!MODELS().has(mh)) mh = FIRST_BY_ITEM().get(r.item)?.hash ?? null;
    log.push({ what: 'garage', step: 'untrack', model: mh !== null ? hex(mh) : null, key: st.key,
      label: `Tracker removed: ${mh !== null ? model_label(mh) : hex(r.item)} (${property_label(v.by_guid.get(cont.parent_guid).item)}, spot ${SPOT_INDEX.get(r.slot) + 1})`,
      from: st.kind + ' tracker', to: 'removed', words: st.words.length, rows: st.rows.length, experimental: true });
  }
  return [out, log];
}

// ---------------------------------------------------------------- building the rows
export function _main_row(guid, parent_guid, item, slot, qty = 1, eq = false) {
  return { list: 1, guid, parent_guid, [G]: guid, [I]: u32(item), [S]: u32(slot), [Q]: qty, [F]: eq };
}

export function _vehicle_row(guid, parent_guid, item, slot, park, serial, key, bits, prop, preset, owner = 0) {
  return { list: 2, guid, parent_guid, [G]: guid, [I]: u32(item), [S]: u32(slot), [Q]: 1, [F]: false,
    [V_IMPOUND]: 0, [V_PARK]: _s32(park), [V_SERIAL]: _s32(serial), [V_B3]: 0, [V_A5]: 0, [V_KEY]: _s32(key), [V_BITS]: bits,
    [V_OWNER]: _s32(owner), [V_PROP]: _s32(prop), [V_REPAIR]: 0, [V_PRESET]: _s32(preset), [V_X95]: true, [V_RADIO]: 0 };
}

const lo32 = (g) => Number(BigInt.asUintN(32, big(g)));
const hex8 = (x) => (x >>> 0).toString(16).padStart(8, '0');

// The new rows (in writing order), records [[key, build, plate]] and the plan per object, with GUIDs, serials and
// record ids.
export function _build(v, ctx, gives, adds, upgrades = []) {
  const guids = new _Guids(ctx.guids, v.own_hi);
  const serial_taken = new Set([...ctx.serials, ...ctx.tracked, ...[...EDITIONS().values()].map((e) => e.serial), ...[...EDITIONS().values()].map((e) => e.kit)]);
  const key_taken = new Set([...ctx.records.keys(), ...ctx.keys, ...ctx.tracked]);
  const rows = [], records = [], objects = [];
  const garage_guid = new Map();                        // gKey(pid, ambient) -> the garage GUID of a planned property
  for (const pid of gives) {
    const p = PROPERTIES().get(pid);
    const size = 1 + Math.max(...p.containers.map((c) => c[2]), ...p.containers.filter((c) => c[4] !== null && c[4] !== undefined).map((c) => c[4]), 0);
    const block = guids.block(size);
    const parent = p.storage === PROPERTY_STORAGE ? v.storage : v.impound;
    const first = rows.length;
    rows.push(_main_row(block[0], parent.guid, pid, S_PROPERTY));
    for (const [cont, cslot, coff, gitem, goff] of p.containers) {
      rows.push(_main_row(block[coff], block[0], cont, cslot));
      if (gitem !== null && gitem !== undefined) {
        rows.push(_main_row(block[goff], block[coff], gitem, S_GARAGE));
        garage_guid.set(gKey(pid, cslot === S_AMBIENT), block[goff]);
      }
    }
    objects.push({ what: 'property', pid, rows: rows.slice(first) });
  }
  for (const a of adds) {
    const mh = a.model;
    const first = rows.length;
    if (a.kind === 'edition') {
      const e = EDITIONS().get(mh);
      const block = guids.block(4);
      let key = 0;
      if (a.mode === 'donor') {
        key = _fresh32(`sgarage/record/${hex8(mh)}/${lo32(block[0])}`, key_taken);
        records.push([key, _donor(mh, true), a.plate]);
      }
      rows.push(_vehicle_row(block[0], v.exclusive.guid, MODELS().get(mh).item, e.slot, SPOT[0], e.serial, key,
        key ? e.delivered_bits : 0, e.garage, key ? e.delivered_preset : 0));
      rows.push(_main_row(block[1], block[0], e.kit, J(`slotid_vmod_${e.model}_base_kits`), 1, true));
      rows.push(_main_row(block[2], block[0], e.registration, S_REGISTRATION, 1, true));
      rows.push(_main_row(block[3], block[0], TRUNK_ITEM.get(e.trunk), S_TRUNK, 1, true));
      objects.push({ what: 'edition_car', add: a, rows: rows.slice(first), key });
      continue;
    }
    const g = a.garage, k = a.k;
    const so = a.standout ?? null;                     // a Standout Vehicle's checked build (_standout_build), or null
    const police = Boolean(a.police);
    const variant = a.variant ?? null;
    const sh = a.shared ?? null;                        // SHARED CARS: the code's build and rows
    let child_specs, rec_src;
    if (sh) { child_specs = []; rec_src = sh.build; }
    else {
      child_specs = so ? so.children.map((c) => [...c]) : _vehicle_child_rows(mh, police, variant);
      rec_src = a.mode === 'donor' ? (so || (police ? _police_build(mh, variant) : _armed_or_donor(mh, a))) : null;
    }
    let mod_rows = [];
    if (a.mods && a.mods.length) {                       // MODS on an added car (EXPERIMENTAL): its build's words and rows
      if (!rec_src) throw new fl.FeatureError('mod_no_record');
      [rec_src, mod_rows] = _mods_for_build(mh, rec_src, a.mods);
    }
    if (a.siren && Object.keys(a.siren).length) {        // LIGHTS AND SIREN on an added police car (EXPERIMENTAL)
      if (!rec_src) throw new fl.FeatureError('mod_no_record');
      rec_src = _siren_for_build(rec_src, a.siren, mh);
    }
    if (a.police_spec) {                                 // POLICE SPEC on an added car (#155)
      if (!rec_src) throw new fl.FeatureError('no_donor');
      rec_src = _with_spec(rec_src, POLICE_SPEC().get(mh));
    }
    const block = guids.block(sh ? 1 + sh.rows.length : 1 + child_specs.length + mod_rows.length);
    const gguid = g.row !== null ? g.row.guid : garage_guid.get(gKey(g.pid, g.ambient));
    // a serial of its own, never the build's configuration hash (RED TAG)
    const serial = _fresh32(`sgarage/serial/${hex8(mh)}/${lo32(block[0])}`, serial_taken);
    const preset = rec_src ? (rec_src.preset ?? 0) : 0;
    let key = 0;
    if (a.mode === 'donor') {
      key = _fresh32(`sgarage/record/${hex8(mh)}/${lo32(block[0])}`, key_taken);
      records.push([key, rec_src, a.plate]);
    }
    if (sh) {
      const root = _vehicle_row(block[0], gguid, MODELS().get(mh).item, SPOT[k], SPOT[k], serial, key, PARKED_BITS, g.pid, preset);
      root[V_B3] = _s32(sh.n1); root[V_A5] = _s32(sh.n2);
      rows.push(root);
      sh.rows.forEach(([item, slot_h, eq, qty], i) => rows.push(_main_row(block[i + 1], block[0], item, slot_h, qty, eq)));
    } else {
      // AIRCRAFT CALLED WITH SCOOTERBROTHERS: the road car's ItemId on the row, everything else the aircraft's own
      const inv_mh = a.slot_model || mh;
      rows.push(_vehicle_row(block[0], gguid, MODELS().get(inv_mh).item, SPOT[k], SPOT[k], serial, key,
        key ? PARKED_BITS : 0, g.pid, preset, a.owner || 0));
    }
    child_specs.forEach(([item, slot_h, eq], i) => {
      // TRACKERS: never written; its GUID stays unused, so the car's other rows keep the GUIDs 1.49.0 gave them
      if (TRACKER_ITEMS.has(item) && !WRITE_TRACKERS) return;
      rows.push(_main_row(block[i + 1], block[0], item, slot_h, 1, eq));
    });
    mod_rows.forEach(([item, slot_h, eq], i) => rows.push(_main_row(block[1 + child_specs.length + i], block[0], item, slot_h, 1, eq)));
    objects.push({ what: 'vehicle', add: a, rows: rows.slice(first), key, spot: _spot_id(g.pid, g.ambient, k) });
  }
  for (const u of upgrades) {
    if (!u.rows_spec.length) continue;
    const block = guids.block(u.rows_spec.length);
    u.rows_spec.forEach(([item, slot_h], i) => rows.push(_main_row(block[i], u.guid, item, slot_h)));
  }
  return [rows, records, objects];
}

// ---------------------------------------------------------------- writing in place
// Append the rows to Lucia's main and vehicles lists, their Items entries and the new ParentGuids, in place. Returns
// [text, the new ParentGuids, the new Items entries, the new main-list rows, the new vehicle rows], each row with its
// parent index set.
export function _write_inventory(t, v, rows) {
  const parents = [...v.parents];
  const index = new Map(parents.map((g, i) => [g, i]));
  const new_parents = [], items = [];
  const n_main = v.rows.filter((r) => r.list === 1).length;
  const n_veh = v.rows.filter((r) => r.list === 2).length;
  const main = [], veh = [];
  for (const r of rows) {
    const pg = big(r.parent_guid);
    if (!index.has(pg)) { index.set(pg, parents.length); parents.push(pg); new_parents.push(pg); }
    r[P] = index.get(pg);
    if (r.list === 1) { items.push(((n_main + main.length) << 4) | 1); main.push(r); }
    else { items.push(((n_veh + veh.length) << 4) | 2); veh.push(r); }
  }
  // each append finds its own array again in the current text (money's way), so the order doesn't matter
  if (new_parents.length) t = money._append(t, 0, money.K_PARENTS, new_parents.map(String).join(','));
  t = money._append(t, 0, money.K_ITEMS, items.join(','));
  if (veh.length) {
    const k = `"${K_VEH}":`;
    const at = t.indexOf(k, money._main(t, 0));
    if (at < 0) throw new fl.FeatureError('garage_layout');
    const mem = fl.members(t, at + k.length);
    if (!arrEq(mem.map((x) => x[0]), VEH_COLUMNS)) throw new fl.FeatureError('garage_layout');
    for (const [key, a, z] of [...mem].reverse()) {
      const toks = veh.map((r) => _tok(r[key]));
      if (t[a] === '[') t = t.slice(0, z - 1) + (z - a > 2 ? ',' : '') + toks.join(',') + t.slice(z - 1);   // a bare true/false list
      else t = fl.typed_append(t, a, toks);
    }
  }
  if (main.length) {
    for (const key of [...MAIN_COLUMNS].reverse()) t = money._append(t, 0, key, main.map((r) => _tok(r[key])).join(','));
  }
  return [t, new_parents, items, main, veh];
}

// The terminator footer word of an existing valid vehicle record in the save (the format verified on a PS5), else
// DEFAULT_FOOTER.
export function _record_footer(recs) {
  for (const rec of [...recs].reverse()) {
    const raw = _record_raw(rec);
    if (raw !== null && record_tlvs(raw) !== null) return raw.readUInt32LE(raw.length - 8);
  }
  return DEFAULT_FOOTER;
}

// The 16-bit number a record Save Garage builds carries in its bytes 24-25: the two halves of its record id XORed
// together (never 0); aligning with the game, not a proven cure (RED TAG).
export const _record_number = (key) => ((((key >>> 16) ^ key) & 0xffff) || 1);

// A garage-form packed vehicle record (header, tag-1 parts, tag-7 plate, terminator) from a stock, police look or
// Standout build: [Buffer, CRC-32]. With the record id (key) bytes 24-25 get _record_number(key); without, 0.
export function _stock_record_raw(d, plate = null, footer = DEFAULT_FOOTER, key = null) {
  plate = plate === null || plate === undefined ? DONOR_BYTES : plate;
  if (typeof plate !== 'string' || plate.length !== PLATE_LEN) throw new fl.FeatureError('verify_failed');
  const parts = d.parts;
  const parts_bytes = parts !== undefined && parts !== null ? packWords(parts) : hexToBuf(d.parts_hex);
  if (!parts_bytes.length || parts_bytes.length % 4 !== 0) throw new fl.FeatureError('verify_failed');
  const wc = parts_bytes.length / 4;
  if (wc > 0xffff) throw new fl.FeatureError('verify_failed');
  const total = 42 + parts_bytes.length + 12 + PLATE_LEN + 12;
  const out = Buffer.alloc(total);
  [total, 0, 10, 1, u32(d.spec), u32(d.model)].forEach((x, i) => out.writeUInt32LE(x, 4 * i));
  out.writeUInt16LE(key ? _record_number(u32(key)) : 0, 24);
  [1, 4 * wc + 4, 0, wc].forEach((x, i) => out.writeUInt32LE(x, 26 + 4 * i));
  parts_bytes.copy(out, 42);
  const p_at = 42 + parts_bytes.length;
  [PLATE_TAG, PLATE_LEN, 0].forEach((x, i) => out.writeUInt32LE(x, p_at + 4 * i));
  out.write(plate, p_at + 12, PLATE_LEN, 'latin1');
  [M32, u32(footer), 0].forEach((x, i) => out.writeUInt32LE(x, p_at + 12 + PLATE_LEN + 4 * i));
  const p = record_plate(out);
  if (p === null || p[0] !== 'garage' || p[2] !== plate || (record_words(out) || []).length !== wc) throw new fl.FeatureError('verify_failed');
  return [out, crc32(out)];
}

// [Buffer, CRC-32] of a donor record as it is written: the 8 plate bytes given, or DONOR_BYTES, in its plate TLV.
export function _donor_raw(d, plate = null) {
  let raw = hexToBuf(d.hex);
  if (crc32(raw) !== u32(d.crc) || raw.readUInt32LE(0) !== raw.length) throw new fl.FeatureError('verify_failed');
  plate = plate === null || plate === undefined ? DONOR_BYTES : plate;
  const p = record_plate(raw);
  if (p === null || p[0] !== 'garage' || typeof plate !== 'string' || plate.length !== PLATE_LEN) throw new fl.FeatureError('verify_failed');
  raw = Buffer.from(raw);
  raw.write(plate, p[1], PLATE_LEN, 'latin1');
  return [raw, crc32(raw)];
}

// [Buffer, CRC-32] for a stock build (or a police look) or a donor record; a donor keeps the number the game gave it.
export function _record_raw_bytes(d, plate = null, footer = DEFAULT_FOOTER, key = null) {
  let [raw, crc] = d.kind === 'stock' ? _stock_record_raw(d, plate, footer, key) : _donor_raw(d, plate);
  if (plate !== null && plate !== undefined && !d.keep_plate_words) {
    [raw, crc] = _drop_plate_words(raw);                // PLATE WORD: the word would override the plate the player chose
    const p = record_plate(raw);
    if (p === null || p[0] !== 'garage' || p[2] !== plate || (record_words(raw) || []).some((w) => gpl.PLATE_TEXT_WORDS().has(w))) throw new fl.FeatureError('verify_failed');
  }
  if (!WRITE_TRACKERS && (record_words(raw) || []).some((w) => TRACKER_WORDS.has(w))) throw new fl.FeatureError('verify_failed');   // TRACKERS
  return [raw, crc];
}

// Standout models whose game-made cars carry a size-6 trunk row (issue #136): every standout recipe of these gets it.
export const STANDOUT_TRUNK_6 = new Set([J('kamacho'), J('caracara4x4')]);

const RECIPE_KEYS = new Set(['name', 'source', 'item', 'spec', 'saved_preset', 'parts', 'children', 'checksum']);
const pyInt = (x) => typeof x === 'number' && Number.isInteger(x);

// A Standout Vehicle's generated recipe as a build _stock_record_raw takes, after checking every field of it (STANDOUT
// VEHICLES); invalid_standout when anything is off. A police standout belongs to the Police & emergency section.
export function _standout_build(mh, preset, recipe) {
  const hash32 = (x) => pyInt(x) && x > 0 && x < M32;
  if (!isDict(recipe) || !setEq(setOf(recipe), RECIPE_KEYS)) throw new fl.FeatureError('invalid_standout');
  const m = MODELS().get(mh);
  if (!hash32(mh) || !hash32(preset) || !m || !m.name || gpv.BY_PRESET().has(preset) || gpv.BY_KEY().has(preset)
    || HELD_BACK.has(mh) || !hash32(recipe.item) || recipe.item !== m.item
    || !hash32(recipe.spec) || recipe.spec !== J(m.name + '_base_spec')
    || !pyInt(recipe.saved_preset) || (recipe.saved_preset !== 0 && recipe.saved_preset !== preset)
    || ['name', 'source'].some((k) => typeof recipe[k] !== 'string' || !recipe[k].trim())) throw new fl.FeatureError('invalid_standout');
  const parts = recipe.parts;
  let children = recipe.children;
  // TRACKERS: no tracker word, no non-spawnable marker (OMITTED_PARTS), as for every car Save Garage adds
  if (!Array.isArray(parts) || !(parts.length > 0 && parts.length <= 0xffff)
    || parts.some((w) => !hash32(w) || OMITTED_PARTS.has(w) || standout.TRACKER_PARTS.has(w))
    || !Array.isArray(children) || children.length > ITEM_BUDGET) throw new fl.FeatureError('invalid_standout');
  const slots = new Set([S_PROPERTY, S_AMBIENT, S_GARAGE, ...SPOT, standout.tracker_slot(m.name)]);
  const trunks = new Set(TRUNK_ITEM.values());
  for (const child of children) {
    if (!Array.isArray(child) || child.length !== 3) throw new fl.FeatureError('invalid_standout');
    const [item, slot, eq] = child;
    // TRACKERS: no vehiclemod_*_tracker row and nothing at the model's tracker slot
    if (!hash32(item) || !hash32(slot) || typeof eq !== 'boolean' || slots.has(slot)
      || TRACKER_ITEMS.has(item) || standout.TRACKER_ITEMS.has(item)
      || (slot === S_REGISTRATION && (item !== REGISTRATION_ITEM || !eq))
      || (slot === S_TRUNK && (!trunks.has(item) || eq))) throw new fl.FeatureError('invalid_standout');
    slots.add(slot);
  }
  if (!pyInt(recipe.checksum) || recipe.checksum !== standout.checksum(mh, preset, recipe)) throw new fl.FeatureError('invalid_standout');
  if (STANDOUT_TRUNK_6.has(mh) && !children.some(([, slot]) => slot === S_TRUNK)) children = [...children, [TRUNK_ITEM.get(6), S_TRUNK, false]];
  return { kind: 'stock', key: preset, model: mh, preset: recipe.saved_preset, spec: recipe.spec, config: 0, parts, children,
    name: recipe.name, source: recipe.source, words: parts.length, bytes: 42 + 4 * parts.length + 12 + PLATE_LEN + 12,
    upgrades: Object.entries(UPGRADES).filter(([, u]) => parts.includes(u.word)).map(([k]) => k), note: `Standout Vehicle: ${recipe.name}` };
}

export function _write_records(t, records, footer = DEFAULT_FOOTER) {
  const [a, z] = fl.walk(t, fl.CODE, fl.key(SEC_VEH), K_RECORDS);
  const toks = [];
  for (const [key, d, plate] of records) {
    const [raw, crc] = _record_raw_bytes(d, plate, footer, key);
    toks.push(`{"${K_REC_ID}":${key},"${K_REC_VER}":1,"${K_REC_CRC}":${crc},"${K_REC_BYTES}":{"$content":"char_array","$data":[${[...raw].join(',')}]}}`);
  }
  return t.slice(0, z - 1) + (z - a > 2 ? ',' : '') + toks.join(',') + t.slice(z - 1);
}

// changes: Map {section index: [[position, old, new]]} -> the states spliced into each section's list.
export function _write_unlock(s, changes) {
  for (const [n, edits] of changes) {
    const t = s.secs[n];
    const mem = new Map(fl.members(t, fl.walk(t, fl.CODE, fl.key(s.ents[n][0]))[0]).map(([k, a]) => [k, a]));
    const [span, toks0] = fl.typed_values(t, mem.get(K_UNLOCK_STATES));
    if (span === null) throw new fl.FeatureError('verify_failed');
    const toks = [...toks0];
    for (const [pos, old, nw] of edits) {
      if (toks[pos] !== String(old)) throw new fl.FeatureError('verify_failed');
      toks[pos] = String(nw);
    }
    s.secs[n] = t.slice(0, span[0]) + toks.join(',') + t.slice(span[1]);
  }
}

export const _ledger = (t) => loads(t)[SCRIPT][fl.key(SEC_LEDGER)]['$0x45a134ec'];

export function _write_ledger(t, entries, drop) {
  const [a, z] = fl.walk(t, SCRIPT, fl.key(SEC_LEDGER), '$0x45a134ec', money.LEDGER_CHECKING);
  const els = fl.elements(t, a);
  const keep = els.slice(drop).map(([x, y]) => t.slice(x, y));
  return t.slice(0, a + 1) + [...keep, ...entries].join(',') + t.slice(z - 1);
}

export const _ledger_entry = (entry_id, balance) => `{"$0x9d8e7980":${entry_id},"$0x6d0bd92f":${LUCIA},"$0xf0e40798":{"$data":"0x00000000"},`
  + `"$0x37f7ebed":{"$data":"0x00000000"},"$0xd876c338":{"$data":"0x${hex8(REAL_ESTATE)}"},"$0xcfcdc72c":0,"$0x706a1287":${REAL_ESTATE_X706},`
  + `"$0xa662d8be":0,"$0x818f6f6d":${balance}}`;

// ---------------------------------------------------------------- checking the result
export function _expected_inventory(v, main, veh, new_parents, items) {
  const exp = structuredClone(v.inv);
  const push = (obj, key, vals) => {
    if (!vals.length) return;
    const x = obj[key];
    if (Array.isArray(x)) x.push(...vals);
    else { if (!Array.isArray(x.$data)) x.$data = []; x.$data.push(...vals); }
  };
  for (const key of MAIN_COLUMNS) push(exp[money.K_MAIN], key, main.map((r) => r[key]));
  for (const key of VEH_COLUMNS) push(exp[K_VEH], key, veh.map((r) => r[key]));
  push(exp, money.K_ITEMS, items);
  push(exp, money.K_PARENTS, new_parents);
  return exp;
}

export function _verify_inventory(t_new, v, exp) {
  const p2 = fl.payload(t_new, SEC_INV);
  const invs2 = p2[K_INVS];
  if (!Array.isArray(invs2) || invs2.length !== v.invs.length || !pyEqual(invs2[0], exp) || !pyEqual(invs2.slice(1), v.invs.slice(1))) throw new fl.FeatureError('verify_failed');
  const rest = (p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== K_INVS));
  if (!pyEqual(rest(p2), rest(v.payload))) throw new fl.FeatureError('verify_failed');
  _view(t_new);                                         // every rule the game keeps still holds
}

// ---------------------------------------------------------------- removing a vehicle (the exact inverse of add)
// [where, spot] of one vehicle row. where: 'garage' | 'exclusive' | 'impound' | 'storage'. spot: [property, ambient,
// index] when the car stands in a spot, the same spot read() shows for it, else null.
export function _locate_vehicle(v, r, main_garage) {
  const par = v.by_guid.get(r.parent_guid);
  const c = r.cols;
  if (par !== undefined && par.slot === S_GARAGE) {
    const cont = v.by_guid.get(par.parent_guid);
    const prop = cont ? v.by_guid.get(cont.parent_guid) : undefined;
    if (prop !== undefined && PROPERTIES().get(prop.item)?.kind === 'impound') return ['impound', null];
    if (prop !== undefined && SPOT_INDEX.has(r.slot)) return ['garage', [prop.item, cont.slot === S_AMBIENT, SPOT_INDEX.get(r.slot)]];
    return ['garage', null];
  }
  if (par === v.exclusive) {
    if (c[V_PROP] && SPOT_INDEX.has(u32(c[V_PARK]))) {
      const pid = u32(c[V_PROP]);
      return ['exclusive', [pid, !main_garage.has(gKey(pid, false)) && main_garage.has(gKey(pid, true)), SPOT_INDEX.get(u32(c[V_PARK]))]];
    }
    return ['exclusive', null];
  }
  return [c[V_IMPOUND] ? 'impound' : 'storage', null];
}

// The vehicle row at guid and all its parts (every descendant): the rows remove takes out.
export function _subtree(v, guid) {
  const rows = [v.by_guid.get(guid)], seen = new Set([guid]), stack = [guid];
  while (stack.length) {
    const g = stack.pop();
    for (const c of v.kids.get(g) || []) {
      if (!seen.has(c.guid)) { seen.add(c.guid); rows.push(c); stack.push(c.guid); }
    }
  }
  return rows;
}

// [inner data span, [tokens], is a bare true/false list] of one inventory column's value at t[cvs:cve].
export function _col_span(t, cvs, cve) {
  if (t[cvs] === '[') {                                 // a bare true/false list (the equipped flags)
    const inner = t.slice(cvs + 1, cve - 1);
    return [[cvs + 1, cve - 1], inner ? inner.split(',') : [], true];
  }
  const [span, toks] = fl.typed_values(t, cvs);
  if (span === null) throw new fl.FeatureError('verify_failed');   // a typed array with no $data: only an empty column
  return [span, [...toks], false];
}

// The bookkeeping the splice and the expected post-state both use: per list the dropped positions and the kept rows,
// the ParentGuids kept with their new indices, and the new Items array.
export function _remove_layout(v, removed) {
  const drop_pos = new Map();
  for (const r of removed) { if (!drop_pos.has(r.list)) drop_pos.set(r.list, new Set()); drop_pos.get(r.list).add(r.pos); }
  const kept_rows = new Map();
  for (let li = 1; li <= LISTS.length; li++) {
    const d = drop_pos.get(li) || new Set();
    kept_rows.set(li, v.rows.filter((r) => r.list === li && !d.has(r.pos)));
  }
  const sorted = new Map([...drop_pos].map(([li, s]) => [li, [...s].sort((a, b) => a - b)]));
  const new_pos = (li, p) => { let n = 0; for (const x of sorted.get(li) || []) { if (x < p) n++; else break; } return p - n; };
  const kept_guids = new Set();
  for (const rows of kept_rows.values()) for (const r of rows) kept_guids.add(r.parent_guid);
  const new_parents = v.parents.filter((g) => kept_guids.has(g));
  const new_parent_index = new Map(new_parents.map((g, i) => [g, i]));
  const new_items = v.items.map(Number).filter((it) => !(drop_pos.get(it & 0xf) || new Set()).has(it >> 4))
    .map((it) => (new_pos(it & 0xf, it >> 4) << 4) | (it & 0xf));
  return { drop_pos, kept_rows, new_parents, new_parent_index, new_items };
}

// Put a new value list into one column of a parsed inventory list (a bare list, or a typed array's $data).
export function _col_set(obj, key, newlist) {
  const x = obj[key];
  if (Array.isArray(x)) obj[key] = newlist;
  else x.$data = newlist;
}

export const _p_changed = (v, lay, li) => lay.kept_rows.get(li).some((r) => lay.new_parent_index.get(r.parent_guid) !== r.parent);

// The parsed Lucia inventory the splice must produce, built from the parsed values (independent of the splice).
export function _expected_after_remove(v, lay) {
  const exp = structuredClone(v.inv);
  LISTS.forEach((L, k) => {
    const li = k + 1;
    const dropped = lay.drop_pos.get(li), kept = lay.kept_rows.get(li);
    if (!(dropped && dropped.size) && !_p_changed(v, lay, li)) return;
    const obj = exp[L];
    for (const key of Object.keys(obj)) {
      const cur = obj[key];
      const vals = Array.isArray(cur) ? cur : cur.$data;
      if (key === P) _col_set(obj, key, kept.map((r) => lay.new_parent_index.get(r.parent_guid)));
      else if (dropped && dropped.size) _col_set(obj, key, kept.map((r) => vals[r.pos]));
    }
  });
  _col_set(exp, money.K_ITEMS, lay.new_items);
  _col_set(exp, money.K_PARENTS, lay.new_parents);
  return exp;
}

// Lucia's inventory with the dropped rows spliced out, their Items entries and the freed ParentGuids gone, and the
// parent indices and Items re-numbered: every kept value stays the exact bytes the game wrote.
export function _remove_inventory(t, v, lay) {
  const [a_invs] = fl.walk(t, fl.CODE, fl.key(SEC_INV), K_INVS);
  const inv0 = fl.elements(t, a_invs)[0][0];
  const mem = new Map(fl.members(t, inv0).map(([k, vs, ve]) => [k, [vs, ve]]));
  const edits = [];
  LISTS.forEach((L, k) => {
    const li = k + 1;
    const dropped = lay.drop_pos.get(li), kept = lay.kept_rows.get(li);
    if (!(dropped && dropped.size) && !_p_changed(v, lay, li)) return;
    for (const [key, cvs, cve] of fl.members(t, mem.get(L)[0])) {
      const [[s0, s1], toks] = _col_span(t, cvs, cve);
      let newtoks;
      if (key === P) newtoks = kept.map((r) => String(lay.new_parent_index.get(r.parent_guid)));
      else if (dropped && dropped.size) newtoks = kept.map((r) => toks[r.pos]);
      else continue;                                    // only the parent index moved on this list
      edits.push([s0, s1, newtoks.join(',')]);
    }
  });
  const [[is0, is1]] = _col_span(t, ...mem.get(money.K_ITEMS));
  edits.push([is0, is1, lay.new_items.join(',')]);
  const [[ps0, ps1], ptoks] = _col_span(t, ...mem.get(money.K_PARENTS));
  const keep = new Set(lay.new_parents);
  edits.push([ps0, ps1, v.parents.map((g, i) => [g, ptoks[i]]).filter(([g]) => keep.has(g)).map(([, tok]) => tok).join(',')]);
  for (const [s0, s1, nw] of edits.sort((x, y) => y[0] - x[0])) t = t.slice(0, s0) + nw + t.slice(s1);   // from the end
  return t;
}

// The Vehicles section with the records at the indices in drop spliced out: the kept records stay the exact bytes.
export function _remove_records(t, recs, drop) {
  const [a, z] = fl.walk(t, fl.CODE, fl.key(SEC_VEH), K_RECORDS);
  const els = fl.elements(t, a);
  if (els.length !== recs.length) throw new fl.FeatureError('verify_failed');
  const kept = els.filter((_, i) => !drop.has(i)).map(([s, e]) => t.slice(s, e));
  return t.slice(0, a + 1) + kept.join(',') + t.slice(z - 1);
}

// The element t[s0:s1] (one object of a tracking list) with every value as the game writes it in an entry that names no
// vehicle: integers 0, booleans false, a 64-bit {"$data": "0x..."} all zeros; anything else verify_failed.
export function _zeroed(t, s0, s1) {
  const out = [];
  let last = s0;
  for (const [, vs, ve] of fl.members(t, s0)) {
    const raw = t.slice(vs, ve);
    let nw;
    if (/^-?[0-9]+$/.test(raw)) nw = '0';
    else if (raw === 'true' || raw === 'false') nw = 'false';
    else if (/^\{"\$data":"0x[0-9a-fA-F]{16}"\}$/.test(raw)) nw = '{"$data":"0x0000000000000000"}';
    else throw new fl.FeatureError('verify_failed');
    out.push(t.slice(last, vs), nw);
    last = ve;
  }
  return out.join('') + t.slice(last, s1);
}

// ScriptVehicleTracking (39f9d084) without the removed cars' serials (pull request #86, NexusRisen): a car named in the
// personal-vehicle, impound or world-position lists loses its entry (the impound list's only entry becomes the game's
// all-zero one), a character's last driven car becomes -1, and the one-entry list dc7073fc becomes all zero. Returns
// [new text, changed]. vehicle_active when the car is the only personal vehicle or its removal would leave the world
// positions empty; verify_failed when the section isn't so shaped or the result is off.
export function _clean_tracking(t, drop_serials) {
  if (!drop_serials.size) return [t, false];
  let doc, wrap;
  try {
    doc = loads(t);
    wrap = doc[SCRIPT][fl.key(SEC_TRACK)][K_TRACK_WRAP];
  } catch (e) {
    if (e instanceof TypeError || e instanceof SyntaxError || e instanceof RangeError) return [t, false];
    throw e;
  }
  if (!isDict(wrap)) return [t, false];
  const sec_k = fl.key(SEC_TRACK);
  const exp = structuredClone(doc);
  const exp_wrap = exp[SCRIPT][sec_k][K_TRACK_WRAP];
  const hit = (x) => { const sv = isDict(x) ? x[K_TRACK_SERIAL] : undefined; return isInt(sv) && drop_serials.has(u32(sv)); };
  const edits = [];
  for (const lk of [K_TRACK_PERSONAL, K_TRACK_IMPOUND, K_TRACK_ONE, K_TRACK_LAST, K_TRACK_WORLD]) {
    const arr = wrap[lk];
    if (!Array.isArray(arr)) continue;
    const idx = arr.map((x, i) => (hit(x) ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) continue;
    const [a, z] = fl.walk(t, SCRIPT, sec_k, K_TRACK_WRAP, lk);
    const els = fl.elements(t, a);
    if (els.length !== arr.length) throw new fl.FeatureError('verify_failed');
    if (lk === K_TRACK_LAST) {                          // one entry per character: -1 names no car
      for (const i of idx) {
        const mem = new Map(fl.members(t, els[i][0]).map(([k, vs, ve]) => [k, [vs, ve]]));
        if (!mem.has(K_TRACK_SERIAL)) throw new fl.FeatureError('verify_failed');
        edits.push([...mem.get(K_TRACK_SERIAL), '-1']);
        exp_wrap[lk][i][K_TRACK_SERIAL] = -1;
      }
    } else if (lk === K_TRACK_ONE || (lk === K_TRACK_IMPOUND && idx.length === arr.length)) {
      // dc7073fc is always one entry; an impound list emptied of more than one: unseen
      if (arr.length !== 1) throw new fl.FeatureError(lk === K_TRACK_ONE ? 'verify_failed' : 'vehicle_active');
      const nw = _zeroed(t, ...els[0]);
      edits.push([...els[0], nw]);
      exp_wrap[lk][0] = loads(nw);
    } else {                                            // the personal vehicles, the impound list, the world positions
      if (idx.length === arr.length) throw new fl.FeatureError('vehicle_active');
      const kept = els.filter((_, i) => !idx.includes(i)).map(([s0, s1]) => t.slice(s0, s1));
      edits.push([a + 1, z - 1, kept.join(',')]);
      exp_wrap[lk] = exp_wrap[lk].filter((_, i) => !idx.includes(i));
    }
  }
  if (!edits.length) return [t, false];
  for (const [s0, s1, nw] of edits.sort((x, y) => y[0] - x[0])) t = t.slice(0, s0) + nw + t.slice(s1);
  if (!pyEqual(loads(t), exp)) throw new fl.FeatureError('verify_failed');
  return [t, true];
}

const guidHex = (g) => u64(g).toString(16).padStart(16, '0');

// Take out every car req.remove names and the car each req.replace names, in one inventory and one Vehicles-section
// write. Returns [new Buffer, log, freed] where freed (a Map by target id) holds ['ok', spot] for a car taken out of a
// garage spot, ['ok', null] for one taken from elsewhere, ['absent', null] when no car matched (a clean no-op). Refuses
// with record_shared, remove_unsupported, bad_spot (a replace whose car isn't in a garage spot), bad_request or
// vehicle_active (_clean_tracking).
export function _apply_removes(b, req) {
  const s = new fl.Save(b);
  const t = s.text(SEC_INV);
  const v = _view(t);
  const main_garage = new Set(_garages(v).map((g) => gKey(g.pid, g.ambient)));
  const recs = _recs_of(s);
  const refs = new Map();                               // how many vehicle rows (any inventory) use each SaveKey
  for (const inv of v.invs) {
    const obj = isDict(inv) ? (inv[K_VEH] || {}) : {};
    const d = isDict(obj[V_KEY]) ? dget(obj[V_KEY], '$data', []) : [];
    for (const x of d) if (isInt(x) && u32(x)) refs.set(u32(x), (refs.get(u32(x)) || 0) + 1);
  }
  const rec_by_id = _rec_index(recs);
  const descs = [...req.remove.map((d) => ({ ...d, need_spot: false })), ...req.replace.map((rep) => ({ ...rep.target, tid: rep.tid, need_spot: true }))];
  const freed = new Map(), chosen = [], picked = new Set(), remove_guids = new Set(), replace_guids = new Set();
  for (const d of descs) {
    let row = null;
    for (const r of v.vehicles) {
      if (d.kind === 'key') { if (u32(r.cols[V_KEY]) === d.val) { row = r; break; } }
      else if (d.kind === 'guid') { if (u64(r.guid) === u64(d.val)) { row = r; break; } }
      else {
        const sp = _locate_vehicle(v, r, main_garage)[1];
        if (sp !== null && spotKey(sp) === spotKey(d.val)) { row = r; break; }
      }
    }
    if (row === null) { freed.set(d.tid, ['absent', null]); continue; }
    const [where, spot] = _locate_vehicle(v, row, main_garage);
    if (d.need_spot) {
      if (where !== 'garage' || spot === null) throw new fl.FeatureError('bad_spot');   // replace puts a car in a garage spot
      if (remove_guids.has(row.guid) || replace_guids.has(row.guid)) throw new fl.FeatureError('bad_request');   // the same car twice
      replace_guids.add(row.guid);
    } else remove_guids.add(row.guid);
    freed.set(d.tid, ['ok', spot]);
    if (!picked.has(row.guid)) { picked.add(row.guid); chosen.push([row, spot, where]); }
  }
  if (!chosen.length) return [b, [], freed];
  const removed = [], drop_recs = new Set(), log = [], seen = new Set(), removed_serials = new Set();
  for (const [row, spot, where] of chosen) {
    for (const r of _subtree(v, row.guid)) {
      if (r.list !== 1 && r.list !== 2) throw new fl.FeatureError('remove_unsupported');
      if (!seen.has(r)) { seen.add(r); removed.push(r); }
    }
    const key = u32(row.cols[V_KEY]);
    const ser = u32(row.cols[V_SERIAL]);
    if (ser) removed_serials.add(ser);
    const hits = key ? (rec_by_id.get(key) || []) : [];
    if (key) {
      if ((refs.get(key) || 0) !== 1 || hits.length > 1) throw new fl.FeatureError('record_shared');
      if (hits.length) drop_recs.add(hits[0]);
    }
    const [mh] = _display_model(row, recs, rec_by_id);
    const par = v.by_guid.get(row.parent_guid);
    const loc = spot ? `${property_label(spot[0])}, spot ${spot[2] + 1}`
      : where === 'storage' && par !== undefined && par.item === VEHICLE_STORAGE_POOL ? 'phone list'
        : where === 'storage' ? 'personal vehicle' : where === 'impound' ? 'impounded' : where === 'exclusive' ? 'edition car' : where;
    log.push({ what: 'garage', step: 'remove', model: mh !== null ? hex(mh) : null, guid: guidHex(row.guid),
      key: key ? hex(key) : null, record: hits.length > 0,
      label: `Vehicle removed: ${mh !== null ? model_label(mh) : hex(row.item)} (${loc})`,
      from: spot ? 'parked' : where, to: 'removed', spot: spot ? _spot_id(...spot) : null, rows: _subtree(v, row.guid).length });
  }
  const lay = _remove_layout(v, removed);
  const t2 = _remove_inventory(t, v, lay);
  _verify_inventory(t2, v, _expected_after_remove(v, lay));
  s.set_text(SEC_INV, t2);
  if (drop_recs.size) {
    const vt = s.text(SEC_VEH);
    const whole = fl.payload(vt, SEC_VEH);
    const old = whole[K_RECORDS];
    const vt2 = _remove_records(vt, old, drop_recs);
    const whole2 = fl.payload(vt2, SEC_VEH);
    const rest = (w) => Object.fromEntries(Object.entries(w).filter(([k]) => k !== K_RECORDS));
    if (!pyEqual(whole2[K_RECORDS], old.filter((_, i) => !drop_recs.has(i))) || !pyEqual(rest(whole2), rest(whole))) throw new fl.FeatureError('verify_failed');
    s.set_text(SEC_VEH, vt2);
  }
  const kept_serials = new Set(lay.kept_rows.get(2).map((r) => u32(r.cols[V_SERIAL])).filter(Boolean));
  const drop_serials = new Set([...removed_serials].filter((x) => !kept_serials.has(x)));
  if (drop_serials.size) {
    let tt = null;
    try { tt = s.text(SEC_TRACK); } catch (e) { if (!(e instanceof money.SaveError)) throw e; }
    if (tt !== null && tt !== undefined) {
      const [tt2, changed] = _clean_tracking(tt, drop_serials);
      if (changed) s.set_text(SEC_TRACK, tt2);
    }
  }
  return [s.build(), log, freed];
}

// The add the chosen replacement model becomes, in the freed spot, in the internal shape _plan takes.
export function _replace_add(rep, spot, experimental) {
  if (rep.standout) {                                   // STANDOUT VEHICLES / GAME CONFIGURATION LOOKS in the freed spot
    if (spot[1]) throw new fl.FeatureError('bad_spot', _standout_spot_why(spot[0], true));   // never in a parking
    return { model: rep.model, edition: false, record: 'donor', spot, plate: rep.plate, police: false, variant: null, standout: rep.standout };
  }
  if (spot[1] && !experimental) throw new fl.FeatureError('experimental_only');   // a safehouse parking spot stays experimental
  if (rep.shared) {                                     // SHARED CARS: the shared car in the freed spot
    return { model: rep.model, edition: false, record: 'auto', spot, plate: rep.plate, police: false, variant: null, mods: [], siren: null, owner: 0, shared: rep.shared };
  }
  return { model: rep.model, edition: false, record: rep.record, spot, plate: rep.plate, police: rep.police ?? false, variant: rep.variant ?? null };
}

// ---------------------------------------------------------------- apply
// choice: {add: [{model, spot?, record: 'auto'|'donor'|'none', edition, trunk?, plate?, police?, variant?, standout?,
// mods?, siren?, owner?, slotModel?, policeSpec?, armed?}], tracker?: bool (TRACKER REMOVAL), untag?: 'all' | [record
// id], untrack?: [record id] (REMOVE TRACKER), properties: {give: [property ids], ledger: bool}, plates: [{key, from, to}],
// upgrades: [{key, add: ['turbo'|'transmission'|'nitrous']}], mods: [{key, set: {slot: part|null}, force?}]
// (experimental), partSwaps: [{key, set}], mmSwaps: [{key, put, drop, rows}], sirens: [{key, bar?, livery?, lights?,
// sound?}] (experimental), owners: [{key, owner}] (experimental), moves: [{key, to}] (experimental), specs: [{key,
// police}], remove: [car], replace: [{key: car, model, record?, plate?, police?, variant?, standout?}], shared: [{code |
// car, spot | replace?, plate?, name?}] (experimental), experimental: bool, autosave?: bool} -> [new Buffer, log].
//
// remove and replace name a car by its record id, by its spot id ("<property>:<spot>") or by its row GUID
// ("guid:<16 hex>"). They run first, so an added or replaced car can reuse the freed spot. Removing a car is the exact
// inverse of adding one (its whole subtree and its record, nothing else). Properties owned, edition cars there, cars
// whose model is there, plates and upgrades already there are skipped, so applying the result again changes nothing.
// The tracker removal goes last (garagetracker.apply).
export function apply(b, choice) {
  const req = _choice(choice);
  let [out, log] = _apply(b, req);
  if (req.tracker) {
    const [o2, tlog] = gt.apply(out);
    out = o2;
    log = [...log, ...tlog];
    if (req.autosave && out.length > AUTOSAVE_MAX) throw new fl.FeatureError('autosave_too_big');
  }
  return [out, log];
}

const inMap = (o, k) => (o instanceof Map || o instanceof Set ? o.has(k) : isDict(o) && Object.hasOwn(o, k));

// apply() less the tracker removal, on the checked request.
export function _apply(b, req) {
  let log = [];
  if (req.remove.length || req.replace.length) {
    let freed;
    [b, log, freed] = _apply_removes(b, req);
    for (const rep of req.replace) {
      const [status, spot] = freed.get(rep.tid) || ['absent', null];
      if (status === 'ok') req.add.push(_replace_add(rep, spot, req.experimental));   // fill the freed spot
    }
  }
  if (req.untrack.length) {                             // trackers out of parked cars (REMOVE TRACKER), in place
    let ulog;
    [b, ulog] = _apply_untrack(b, req);
    log.push(...ulog);
  }
  const specs_off = (req.specs || []).filter((x) => !x.police);
  const specs_on = (req.specs || []).filter((x) => x.police);
  if (specs_off.length) {                               // back to base spec before mods/sirens/plates/upgrades
    let plog;
    [b, plog] = _p('_apply_specs', _apply_specs)(b, { ...req, specs: specs_off });
    log.push(...plog);
  }
  if (req.mods.length) {                                // the mods of parked cars (MODS; EXPERIMENTAL), in place
    let mlog;
    [b, mlog] = _p('_apply_mods', _apply_mods)(b, req);
    log.push(...mlog);
  }
  if (req.mmSwaps && req.mmSwaps.length) {              // MY MODS: Merge Cars, parts of other cars on parked cars
    let wlog;
    [b, wlog] = _p('_apply_mods', _apply_mods)(b, { mods: req.mmSwaps });
    log.push(...wlog);
  }
  if (req.sirens.length) {                              // the roof light bar of parked police cars (EXPERIMENTAL)
    let slog;
    [b, slog] = _p('_apply_sirens', _apply_sirens)(b, req);
    log.push(...slog);
  }
  const untagAsked = req.untag === 'all' || (Array.isArray(req.untag) && req.untag.length > 0);
  if (!req.add.length && !req.give.length && !req.plates.length && !req.upgrades.length && !untagAsked && !req.owners.length && !req.moves.length) {
    if (specs_on.length) {                              // police spec after mods/sirens/plates/upgrades
      let plog;
      [b, plog] = _p('_apply_specs', _apply_specs)(b, { ...req, specs: specs_on });
      log.push(...plog);
    }
    if (req.autosave && b.length > AUTOSAVE_MAX) throw new fl.FeatureError('autosave_too_big');
    return [b, log];
  }
  const s = new fl.Save(b);
  let t = s.text(SEC_INV);
  let v = _view(t);
  let moves_plan = [], recs_m = null;
  if (req.moves.length) {                               // parked cars into other spots (MOVING CARS; EXPERIMENTAL)
    recs_m = _recs_of(s);
    moves_plan = _plan_moves(req, v, recs_m);
  }
  if (moves_plan.length) {
    [t, v] = _write_moves(t, v, moves_plan);
    s.set_text(SEC_INV, t);
    const rec_by_id = _rec_index(recs_m);
    for (const [r, old, nw] of moves_plan) {
      const [mh] = _display_model(r, recs_m, rec_by_id);
      const key = u32(r.cols[V_KEY]);
      log.push({ what: 'garage', step: 'move', model: mh !== null ? hex(mh) : null, key: key ? hex(key) : null, guid: guidHex(r.guid),
        from: _spot_id(...old), to: _spot_id(...nw), experimental: true, tested: false,
        label: `Vehicle moved (experimental): ${mh !== null ? model_label(mh) : hex(r.item)} (${property_label(old[0])}, spot ${old[2] + 1} to ${property_label(nw[0])}, spot ${nw[2] + 1})` });
    }
  }
  // the red tag of cars an editor added: one bit of their VehicleBitSets, cleared first, in place (RED TAG)
  const untag = _plan_untag(req, s, v);
  if (untag.length) {
    [t, v] = _write_untag(t, v, untag);
    s.set_text(SEC_INV, t);
    for (const [r, old, nw] of untag) {
      const par = v.by_guid.get(r.parent_guid);
      const cont = v.by_guid.get(par.parent_guid);
      const mh = FIRST_BY_ITEM().get(r.item)?.hash ?? null;
      log.push({ what: 'garage', step: 'untag', model: mh !== null ? hex(mh) : null, key: hex(r.cols[V_KEY]), from: old, to: nw, experimental: true,
        label: `Red tag cleared: ${mh !== null ? model_label(mh) : hex(r.item)} (${property_label(v.by_guid.get(cont.parent_guid).item)}, spot ${SPOT_INDEX.get(r.slot) + 1})` });
    }
  }
  const owners_plan = _plan_owners(req, v);
  if (owners_plan.length) {
    [t, v] = _write_owners(t, v, owners_plan);
    s.set_text(SEC_INV, t);
    for (const [r, old, nw] of owners_plan) {
      const mh = FIRST_BY_ITEM().get(r.item)?.hash ?? null;
      log.push({ what: 'garage', step: 'owner', model: mh !== null ? hex(mh) : null,
        key: r.cols[V_KEY] ? hex(r.cols[V_KEY]) : `guid:${guidHex(r.guid)}`,
        from: OWNER_LABEL.get(u32(old)) ?? hex(old), to: OWNER_LABEL.get(u32(nw)) ?? hex(nw),
        label: `Registered character: ${mh !== null ? model_label(mh) : hex(r.item)}` });
    }
  }
  const ctx = _context(s, v);
  const [gives, adds] = _plan(req, v, ctx);
  const plates = _plan_plates(req, s, v);
  const upgrades = _plan_upgrades(req, s, v);
  if (!gives.length && !adds.length && !plates.length && !upgrades.length) {
    let out = untag.length || owners_plan.length || moves_plan.length ? s.build() : b;
    if (specs_on.length) {                              // police spec last, after moves/owners/plates/upgrades
      let plog;
      [out, plog] = _p('_apply_specs', _apply_specs)(out, { ...req, specs: specs_on });
      log.push(...plog);
    }
    if (req.autosave && out.length > AUTOSAVE_MAX) throw new fl.FeatureError('autosave_too_big');
    return [out, log];
  }
  const [rows, records, objects] = _build(v, ctx, gives, adds, upgrades);
  _item_check(v.items.length, rows.length);
  if (v.vehicles.length + rows.filter((r) => r.list === 2).length > MAX_VEHICLES && rows.length) throw new fl.FeatureError('vehicle_limit');
  // inventory
  if (rows.length) {
    const [t2, new_parents, items, main, veh] = _write_inventory(t, v, rows);
    _verify_inventory(t2, v, _expected_inventory(v, main, veh, new_parents, items));
    s.set_text(SEC_INV, t2);
  }
  // vehicle records: plate and upgrade edits in place, then new donor records
  if (records.length || plates.length || upgrades.length) {
    const vt = s.text(SEC_VEH);
    const whole = fl.payload(vt, SEC_VEH);
    const old = whole[K_RECORDS];
    const footer = _record_footer(old);
    let [vt2, edited] = plates.length || upgrades.length ? _write_record_edits(vt, old, plates, upgrades) : [vt, new Map()];
    if (records.length) vt2 = _write_records(vt2, records, footer);
    const whole2 = fl.payload(vt2, SEC_VEH);
    const nw = whole2[K_RECORDS];
    const expect = [...old];
    for (const [idx, [raw_bytes, crc]] of edited) {
      expect[idx] = { ...old[idx], [K_REC_CRC]: old[idx][K_REC_CRC] < 0 ? _s32(crc) : crc, [K_REC_BYTES]: { $content: 'char_array', $data: [...raw_bytes] } };
    }
    const want = records.map(([key, d, plate]) => {
      const [raw, crc] = _record_raw_bytes(d, plate, footer, key);
      return { [K_REC_ID]: key, [K_REC_VER]: 1, [K_REC_CRC]: crc, [K_REC_BYTES]: { $content: 'char_array', $data: [...raw] } };
    });
    const recBuf = (r) => Buffer.from(r[K_REC_BYTES].$data);
    const changed = [...[...edited.keys()].map((idx) => nw[idx]), ...nw.slice(old.length)];
    const rest = (w) => Object.fromEntries(Object.entries(w).filter(([k]) => k !== K_RECORDS));
    if (!pyEqual(nw, [...expect, ...want]) || !pyEqual(rest(whole2), rest(whole))
      || changed.some((r) => crc32(recBuf(r)) !== u32(r[K_REC_CRC]))
      || plates.some((p) => record_plate(recBuf(nw[p.index]))?.[2] !== p.new)
      || plates.some((p) => (record_words(recBuf(nw[p.index])) || []).some((w) => gpl.PLATE_TEXT_WORDS().has(w)))
      || upgrades.some((u) => { const ws = new Set(record_words(recBuf(nw[u.index])) || []); return !u.words.every((w) => ws.has(w)); })) {
      throw new fl.FeatureError('verify_failed');
    }
    // an added car's mods (MODS): each slot asked holds exactly the part asked (or none for the stock), no tracker
    const by_key = new Map(nw.slice(old.length).map((r) => [u32(r[K_REC_ID]), r]));
    for (const o of objects) {
      const a = o.add;
      if (!a || !(a.mods && a.mods.length) || !o.key) continue;
      const got = record_words(recBuf(by_key.get(o.key))) || [];
      const sw = _slot_words(a.model, got);
      const wantMods = _check_mods(a.model, a.mods);
      if ([...wantMods].some(([sl, [w]]) => !arrEq(sw.get(sl) ?? [], w !== null ? [w] : [])) || got.some((w) => TRACKER_WORDS.has(w))) throw new fl.FeatureError('verify_failed');
    }
    s.set_text(SEC_VEH, vt2);
    for (const p of plates) {
      const r = v.by_guid.get(p.guid);
      const mh = FIRST_BY_ITEM().get(r.item)?.hash ?? null;
      log.push({ what: 'garage', step: 'plate', model: mh !== null ? hex(mh) : null, key: hex(p.key),
        label: `Plate: ${mh !== null ? model_label(mh) : hex(r.item)} (${property_label(p.property)}, spot ${p.spot + 1})`,
        from: p.from, to: p.to, plateWordDropped: p.word });
    }
    for (const u of upgrades) {
      const r = v.by_guid.get(u.guid);
      const mh = FIRST_BY_ITEM().get(r.item)?.hash ?? null;
      log.push({ what: 'garage', step: 'upgrade', model: mh !== null ? hex(mh) : null, key: hex(u.key),
        label: `Upgrades: ${mh !== null ? model_label(mh) : hex(r.item)} (${property_label(u.property)}, spot ${u.spot + 1})`,
        from: '', to: u.add.map((k) => UPGRADES[k].label).join(', '), upgrades: [...u.add], experimental: true });
    }
  }
  // unlock lists, stats, ledger for the properties
  const changes = new Map();
  const prop_log = new Map();
  for (const pid of gives) {
    const p = PROPERTIES().get(pid);
    const entry = { what: 'garage', step: 'property', property: hex(pid), kind: p.kind,
      label: 'Property given: ' + property_label(pid), from: '', to: 'owned',
      experimental: EXPERIMENTAL_KINDS.includes(p.kind), counted: p.counted, catalog: null, ledger: null,
      rows: objects.find((o) => o.what === 'property' && o.pid === pid).rows.length };
    const hits = ctx.unlock.get(pid) || [];
    if (p.state !== null && p.state !== undefined && hits.length === 1) {
      const [n, sec, pos, old] = hits[0];
      if (old !== p.state) {
        if (!changes.has(n)) changes.set(n, []);
        changes.get(n).push([pos, old, p.state]);
        entry.catalog = { section: hex(sec), from: old, to: p.state };
      }
    }
    prop_log.set(pid, entry);
  }
  if (changes.size) {
    const before = new Map([...changes.keys()].map((n) => [n, loads(s.secs[n])]));
    _write_unlock(s, changes);
    for (const [n, edits] of changes) {
      const doc = before.get(n);
      const dat = doc[fl.CODE][fl.key(s.ents[n][0])][K_UNLOCK_STATES].$data;
      for (const [pos, , nwv] of edits) dat[pos] = nwv;
      if (!pyEqual(loads(s.secs[n]), doc)) throw new fl.FeatureError('verify_failed');
    }
  }
  const st = new fl.Stats(s.text(fl.STATS));
  const counted = gives.filter((pid) => PROPERTIES().get(pid).counted).length;
  if (counted) {
    const old = st.value('propertiesowned');
    if (old !== null && old !== undefined) st.set('propertiesowned', 0, old + counted, 'Properties owned');
  }
  for (const o of objects) {
    if (o.what === 'vehicle' || o.what === 'edition_car') {
      const name = MODELS().get(o.add.model).name;
      const row = name ? st.row('ownednow', name + '_base_spec') : null;
      if (row !== null && row.type === 'bool' && row.value === false) st.set('ownednow', name + '_base_spec', true, `${model_label(o.add.model)} owned now`);
    }
  }
  const sold = req.ledger ? gives.filter((pid) => PROPERTIES().get(pid).sold) : [];
  if (sold.length) {
    const lt = s.text(SEC_LEDGER);
    const book = _ledger(lt);
    const checking = book[money.LEDGER_CHECKING];
    const real = checking.filter((e) => isDict(e) && (Number(e[money.K_OWNER]) === LUCIA || Number(e[money.K_OWNER]) === LUCIA + 1));
    if (real.length) {
      const last = real.reduce((a, e) => (Number(e[money.K_ENTRY]) > Number(a[money.K_ENTRY]) ? e : a));
      let top = -Infinity;
      for (const L of K_LEDGER_LISTS) for (const e of book[L] || []) if (isDict(e)) top = Math.max(top, Number(e[money.K_ENTRY]));
      const next_id = top + 1;
      const entries = sold.map((_, i) => _ledger_entry(next_id + i, last[money.K_BALANCE]));
      const drop = Math.max(0, checking.length + entries.length - LEDGER_CAP);
      const lt2 = _write_ledger(lt, entries, drop);
      const book2 = _ledger(lt2);
      const wantL = [...checking.slice(drop), ...entries.map((x) => loads(x))];
      const restL = (bk) => Object.fromEntries(Object.entries(bk).filter(([k]) => k !== money.LEDGER_CHECKING));
      if (!pyEqual(book2[money.LEDGER_CHECKING], wantL) || !pyEqual(restL(book2), restL(book))) throw new fl.FeatureError('verify_failed');
      s.set_text(SEC_LEDGER, lt2);
      sold.forEach((pid, i) => {
        prop_log.get(pid).ledger = { entry: next_id + i, amount: 0, balance: last[money.K_BALANCE], dropped: i < drop ? checking[i][money.K_ENTRY] : null };
      });
    } else for (const pid of sold) prop_log.get(pid).ledger = 'skipped: the ledger has no entry yet';
  }
  for (const pid of gives) log.push(prop_log.get(pid));
  for (const o of objects) {
    const a = o.add;
    if (!a) continue;
    const mh = a.model;
    const m = MODELS().get(mh);
    const sh = a.shared ?? null;
    if (sh) {                                           // SHARED CARS
      const g = a.garage;
      const name = vn.text(sh.n1, sh.n2);
      const plate = plate_text(sh.plate);
      log.push({ what: 'garage', step: 'shared', model: hex(mh), key: hex(o.key),
        label: `Shared car added: ${model_label(mh)}${name ? ` "${name}"` : ''} (${property_label(g.pid)}${g.ambient ? ', parking' : ''}, spot ${a.k + 1} of ${g.capacity}), plate ${plate || 'picked by the game'}`,
        from: '', to: 'added', spot: o.spot, property: hex(g.pid), record: 'shared', plate, appName: name,
        words: sh.build.parts.length, rows: o.rows.length, experimental: true, tested: true });
      continue;
    }
    const so = a.standout ?? null;
    const d = a.mode === 'donor' ? (so || (a.police ? _police_build(mh, a.variant ?? null) : _armed_or_donor(mh, a))) : null;
    const rec = d ? { source: d.source, words: d.words, bytes: d.bytes, upgrades: [...(d.upgrades || [])], note: d.note } : null;
    const plate = d ? plate_text(a.plate || DONOR_BYTES) : null;
    // PLATE WORD: the build's plate_text word, taken out when the add names a plate
    const pw = d && a.plate !== null && a.plate !== undefined ? _build_words(d).find((w) => gpl.PLATE_TEXT_WORDS().has(w)) : undefined;
    const word = pw !== undefined ? hex(pw) : null;
    if (o.what === 'edition_car') {
      const e = EDITIONS().get(mh);
      log.push({ what: 'garage', step: 'edition_car', model: hex(mh), name: m.name, tag: 'edition', edition: e.edition,
        label: `Edition car added: ${model_label(mh)} (${e.edition})`, from: '',
        to: o.key ? 'delivered' : 'waiting for delivery', garage: hex(e.garage),
        record: a.mode, donor: rec, plate, plateWordDropped: word, trunk: e.trunk, rows: o.rows.length });
    } else {
      const g = a.garage;
      const look = (a.variant ? ` (${gpv.BY_KEY().get(a.variant).label}, police look)` : a.police ? ' (police look)'
        : a.slot_model ? ` (called with ScooterBrothers as ${model_label(a.slot_model)}${a.armed ? ', armed' : ''})` : '')
        + (a.police_spec ? ' (police spec)' : '');
      log.push({ what: 'garage', step: 'vehicle', model: hex(mh), name: m.name, tag: m.tag,
        label: `Vehicle added: ${so ? so.name : model_label(mh)}${look} (${property_label(g.pid)}${g.ambient ? ', parking' : ''}, spot ${a.k + 1} of ${g.capacity})`,
        from: '', to: 'added', spot: o.spot, property: hex(g.pid), record: a.mode,
        donor: rec, plate, plateWordDropped: word, trunk: m.trunk || null,
        rows: o.rows.length, police: Boolean(a.police),
        variant: a.variant ? hex(a.variant) : null,
        mods: a.mods && a.mods.length ? Object.fromEntries(a.mods.map(([sl, w]) => [sl, w !== null ? hex(w) : null])) : null,
        standout: so ? hex(so.key) : null,
        slotModel: a.slot_model ? hex(a.slot_model) : null,
        armed: Boolean(a.armed),
        policeSpec: Boolean(a.police_spec),
        experimental: Boolean(so) || Boolean(a.slot_model) || g.ambient || EXPERIMENTAL_KINDS.includes(PROPERTIES().get(g.pid).kind)
          || Boolean(a.police_spec && !POLICE_SPEC_PS5.has(mh)) || _gamebuild_gated(mh, d)
          || Boolean(a.variant && gpv.BY_KEY().get(a.variant).experimental) });
    }
  }
  const [txt, slog] = st.apply();
  if (slog.length) s.set_text(fl.STATS, txt);
  log.push(...slog);
  let out = s.build();
  // the compendium: every owned model is discovered in game-written saves; add the ones it lacks, with their counters
  if (objects.some((o) => o.add)) {
    const vc = vehicles_compendium();
    const listed = vc._listed(new fl.Save(out).text(vc.SEC));
    const names = [];
    for (const o of objects) {
      if (!o.add) continue;
      const n = MODELS().get(o.add.model).name;
      if (inMap(vc.PAGE_OF, n) && !inMap(vc.NOT_OFFERED, n) && !listed.has(vc.key_of(n)) && !names.includes(n)) names.push(n);
    }
    if (names.length) {
      const ck = checklist();
      let clog, klog;
      [out, clog] = vc.apply(out, { count: 'all', models: names });
      if (!clog.some((x) => x.what === 'compendium_vehicles' && x.added === names.length)) throw new fl.FeatureError('verify_failed');
      log.push(...clog.map((x) => (x.what === 'compendium_vehicles' ? { ...x, what: 'completion', step: x.what } : x)));
      [out, klog] = ck.apply(out, { overall: 'recompute' });
      log.push(...klog.map((x) => ({ ...x, what: 'completion', step: x.what, label: '100% completion' })));
    }
  }
  const shared = objects.filter((o) => o.add && o.add.shared);
  if (shared.length) _verify_shared(out, shared);
  if (specs_on.length) {                                // police spec last, after plates and upgrades
    let plog;
    [out, plog] = _p('_apply_specs', _apply_specs)(out, { ...req, specs: specs_on });
    log.push(...plog);
  }
  // app.py checks every Autosave edit by its slot; a caller that has no slot says "autosave": true for the same check
  if (req.autosave && out.length > AUTOSAVE_MAX) throw new fl.FeatureError('autosave_too_big');
  return [out, log];
}

// ---------------------------------------------------------------- shared cars (SHARED CARS; vehicleshare.mjs)
// [[item, slot, equipped, quantity]] of the rows directly under a vehicle row, in GUID order, as a share has them.
export function _shared_rows(v, r) {
  return [...(v.kids.get(r.guid) || [])].sort((a, b) => cmpBig(a.guid, b.guid)).filter((c) => c.list === 1)
    .map((c) => [u32(c.item), u32(c.slot), Boolean(c.eq), c.qty]);
}

// True when a parked vehicle row is the shared car already (so applying the same edit again changes nothing).
export function _same_shared(v, ctx, row, sh) {
  const c = row.cols;
  if (row.item !== MODELS().get(sh.model).item || u32(c[V_PRESET]) !== u32(sh.build.preset) || u32(c[V_B3]) !== u32(sh.n1)
    || u32(c[V_A5]) !== u32(sh.n2) || !pyEqual(_shared_rows(v, row), sh.rows.map((x) => [...x]))) return false;
  const entry = ctx.records.get(u32(c[V_KEY]));
  const raw = entry ? _record_raw(entry) : null;
  const p = raw ? record_plate(raw) : null;
  return Boolean(p) && p[2] === sh.plate && arrEq(record_words(raw) || [], sh.build.parts);
}

// Every shared car reads back from the written save as the share asked (its row, rows under it and record).
export function _verify_shared(out, objects) {
  const s = new fl.Save(out);
  const v = _view(s.text(SEC_INV));
  const recs = fl.payload(s.text(SEC_VEH), SEC_VEH)[K_RECORDS];
  for (const o of objects) {
    const a = o.add, key = o.key;
    const sh = a.shared, mh = a.model;
    const rows = v.vehicles.filter((r) => u32(r.cols[V_KEY]) === key);
    const hits = recs.filter((x) => isDict(x) && isInt(x[K_REC_ID]) && u32(x[K_REC_ID]) === key);
    if (rows.length !== 1 || hits.length !== 1) throw new fl.FeatureError('verify_failed');
    const r = rows[0], c = r.cols;
    const raw = _record_raw(hits[0]);
    const p = raw ? record_plate(raw) : null;
    const kids = [...(v.kids.get(r.guid) || [])].sort((x, y) => cmpBig(x.guid, y.guid));
    if (r.item !== MODELS().get(mh).item || r.slot !== SPOT[a.k] || u32(c[V_PARK]) !== SPOT[a.k]
      || u32(c[V_PROP]) !== a.garage.pid || Number(c[V_BITS]) !== PARKED_BITS || Number(c[V_OWNER]) !== 0
      || u32(c[V_PRESET]) !== u32(sh.build.preset) || u32(c[V_B3]) !== u32(sh.n1) || u32(c[V_A5]) !== u32(sh.n2)
      || kids.some((k) => k.list !== 1 || (v.kids.get(k.guid) || []).length) || !pyEqual(_shared_rows(v, r), sh.rows.map((x) => [...x]))
      || p === null || p[0] !== 'garage' || p[2] !== sh.plate
      || !arrEq(record_words(raw) || [], sh.build.parts)
      || raw.readUInt32LE(16) !== u32(sh.build.spec) || raw.readUInt32LE(20) !== mh) throw new fl.FeatureError('verify_failed');
  }
}

// ---------------------------------------------------------------- read
// What the Garage part can do with a save: its vehicles, its garages and their spots, every property with its kind and
// whether the save owns it, the catalogue with each model's tag and donor, the edition cars, the budgets.
export function read(b) {
  const s = new fl.Save(b);
  const out = { feature: FEATURE, problem: null, risk: 'experimental', size: b.length, autosaveMax: AUTOSAVE_MAX,
    itemLimit: ITEM_LIMIT, itemReserve: ITEM_RESERVE, itemMax: ITEM_BUDGET, itemHeadroom: ITEM_HEADROOM,
    itemSeen: money.ITEM_SEEN ?? ITEM_BUDGET, maxVehicles: MAX_VEHICLES,
    upgrades: { supported: [...UPGRADE_ORDER],
      items: UPGRADE_ORDER.map((k) => ({ id: k, label: UPGRADES[k].label, category: UPGRADES[k].category, detail: UPGRADES[k].detail })),
      experimental: true, tested: true, why: UPGRADES_NOTE },
    trunks: { supported: "the model's own size only", why: 'No game-written row gives a model another trunk size.' },
    plates: { length: PLATE_LEN, half: PLATE_HALF, gap: PLATE_GAP, chars: PLATE_CHARS, donor: plate_text(DONOR_BYTES) },
    // the phone app's name words (vehiclenames), in the game's order: the app name of a shared car is picked here
    appNames: vn.NAMES().map(([label, h, en]) => ({ hash: hex(h), text: en, list: label.startsWith('VEH_NAME_') ? 'first' : 'last' })),
    share: { experimental: true, tested: true },
    // the warning the page puts on a crash-prone card (CRASH_WARN_MODELS / CRASH_WARN_POLICE_SPEC and the calls)
    crashWarnText: CRASH_WARN_TEXT };
  out.standouts = [];
  for (const [[mh, preset], recipe] of standout.offered()) {
    let row;
    try { row = _standout_build(mh, preset, recipe); } catch (e) { if (e instanceof fl.FeatureError) continue; throw e; }
    const k = tkey(mh, preset);
    const mi = standout.mission(mh, preset);
    out.standouts.push({ model: hex(mh), preset: hex(preset), name: row.name, bytes: row.bytes, children: row.children.length,
      registered: row.children.length > 0 && row.children[0][1] === S_REGISTRATION,
      plate: standout.PLATES[k] ?? null, image: standout.picture(mh, preset),
      // look: a game configuration look (GAME CONFIGURATION LOOKS), config its configuration number for the 3D view
      look: standout.CONFIG_LOOKS().has(k), config: standout.config(mh, preset),
      // GAME VARIANTS (1.54.0): a standout from the game's data, not tested on a PS5; its note; oversized: called
      game: standout.GAME().has(k), note: standout.note(mh, preset), oversized: gvar.OVERSIZED().has(k),
      mmParts: (recipe.parts || []).filter((w) => pyInt(w)).map((w) => hex(w)).join(''),
      // 1.55.0: an aircraft standout, added only called with ScooterBrothers; a mission version's look
      called: standout.called(mh, preset),
      // CRASH-PRONE: a called aircraft standout is in the call category players report can crash on call
      crashWarn: standout.called(mh, preset),
      ...(mi ? { mission: hex(mi[0]), dropped: mi[1] } : { mission: null, dropped: 0 }) });
  }
  let v = null, ctx = null;
  try {
    v = _view(s.text(SEC_INV));
    ctx = _context(s, v);
  } catch (e) {
    if (!(e instanceof fl.FeatureError)) throw e;
    out.problem = e.message;
    v = ctx = null;
  }
  const owned_models = new Set();
  const mod_models = new Set();
  if (v !== null) {
    const taken = _taken(v);
    out.items = v.items.length;
    out.itemsFree = Math.max(0, _item_cap(v.items.length) - v.items.length);
    const vehicles = [];
    const main_garage = new Set(_garages(v).map((g) => gKey(g.pid, g.ambient)));
    let recs_list, cars, ups, trackers, car_mods, car_sirens, car_specs;
    try {
      const recs = fl.payload(s.text(SEC_VEH), SEC_VEH)[K_RECORDS];
      recs_list = Array.isArray(recs) ? recs : [];
      cars = _plates(v, recs_list);
      ups = _upgrades(v, recs_list, cars);
      trackers = _car_trackers(v, recs_list);
      car_mods = _car_mods(v, recs_list, cars);
      car_sirens = _car_sirens(v, recs_list, cars);
      car_specs = _car_specs(v, recs_list, cars);
    } catch (e) {
      if (!layoutErrors(e)) throw e;
      recs_list = []; cars = new Map(); ups = new Map(); trackers = new Map(); car_mods = new Map(); car_sirens = new Map(); car_specs = new Map();
    }
    const rec_by_id = _rec_index(recs_list);
    const tags = _untag_state(v, _record_numbers(s));
    for (const r of v.vehicles) {
      const par = v.by_guid.get(r.parent_guid);
      const mh_inv = FIRST_BY_ITEM().get(r.item)?.hash ?? null;
      owned_models.add(mh_inv);
      const [mh, modded, slot_model] = _display_model(r, recs_list, rec_by_id);
      // a police car the game parked under its police spec item: named after its model, "(police)"
      const police_of = mh_inv === null && gp.POLICE_ITEMS().has(r.item) ? J(gp.POLICE_ITEMS().get(r.item)) : null;
      let where = par !== undefined && par.slot === S_GARAGE ? 'garage' : par === v.exclusive ? 'exclusive' : r.cols[V_IMPOUND] ? 'impound' : 'storage';
      // the spot it stands in: a garage car's own garage_0N (an impound lot's is no spot), an edition car's property and
      // spot (the garage's, else the parking's: the car takes that spot in both, see _taken)
      let spot_id = null;
      if (where === 'garage') {
        const cont = v.by_guid.get(par.parent_guid);
        const prop = cont ? v.by_guid.get(cont.parent_guid) : undefined;
        if (prop !== undefined && PROPERTIES().get(prop.item)?.kind === 'impound') where = 'impound';   // in an impound lot's garage
        else if (prop !== undefined && SPOT_INDEX.has(r.slot)) spot_id = _spot_id(prop.item, cont.slot === S_AMBIENT, SPOT_INDEX.get(r.slot));
      } else if (r.cols[V_PROP] && SPOT_INDEX.has(u32(r.cols[V_PARK]))) {
        const pid = u32(r.cols[V_PROP]);
        spot_id = _spot_id(pid, !main_garage.has(gKey(pid, false)) && main_garage.has(gKey(pid, true)), SPOT_INDEX.get(u32(r.cols[V_PARK])));
      }
      let storage = null;
      if (where === 'storage') {
        const pitem = par !== undefined ? par.item : null;
        storage = pitem === VEHICLE_STORAGE_PERSONAL ? 'personal' : pitem === VEHICLE_STORAGE_POOL ? 'pool' : 'other';
      }
      const serial = u32(r.cols[V_SERIAL]);
      const tracked = Boolean(serial && ctx.tracked_serials.has(serial));
      const ow = u32(r.cols[V_OWNER]);
      const owner = ow === OWNER_JASON ? 'jason' : ow === OWNER_LUCIA ? 'lucia' : null;
      const up = ups.get(r.guid);
      const m_info = mh_inv !== null ? MODELS().get(mh_inv) : null;
      const installed_parts = _installed_parts(m_info ? m_info.name : null, v.kids.get(r.guid) || []);
      const label = police_of !== null ? (MODELS().has(police_of) ? model_label(police_of) : gp.POLICE_ITEMS().get(r.item)) + ' (police)'
        : mh !== null ? model_label(mh) : hex(r.item);
      const pvar = _police_variant(r, recs_list, rec_by_id);
      const move_why = _move_why(v, r, main_garage, recs_list, rec_by_id);
      const car = cars.get(r.guid);
      const trk = trackers.get(r.guid);
      const cm = car_mods.get(r.guid), cs = car_sirens.get(r.guid), csp = car_specs.get(r.guid);
      // SHARED CARS: why a car can't be shared (vehicleshare.export refuses the same), null when it can
      const share_why = where !== 'garage' || spot_id === null ? 'share_not_parked'
        : spot_id.includes(':ambient') || modded ? 'read_only' : tracked ? 'vehicle_active'
          : !(car && car.key) ? 'share_no_record' : HELD_BACK.has(mh_inv) ? 'model_held_back' : EDITIONS().has(mh_inv) ? 'share_edition_car' : null;
      vehicles.push({ model: mh !== null ? hex(mh) : null, item: hex(r.item), label, where, storage, guid: guidHex(r.guid), tracked,
        modded, slotModel: slot_model, owner, policeOf: police_of !== null ? hex(police_of) : null,
        // a police look (Police Tempesta, Police '19 Buffalo, or a police variant; POLICE LOOK)
        policeLook: pvar !== null || _is_police_look(r, recs_list, rec_by_id),
        // a police variant (POLICE VARIANTS): its key and its name
        policeVariant: pvar ? hex(pvar.key) : null, policeVariantLabel: pvar ? pvar.label : null,
        // its tracker (TRACKERS), and whether "untrack" can take it out or why not (REMOVE TRACKER)
        trackerKind: trk ? trk.kind : null, trackerEdit: trk !== undefined && trk.why === null, trackerWhy: trk ? trk.why : null,
        // 1.56.0 (#196): a car in a safehouse's parking whose tracker "untrack" takes out with "experimental"
        trackerExp: trk !== undefined && trk.why === 'parking',
        // a model Save Garage no longer adds (HELD BACK)
        heldBack: HELD_BACK.get(mh_inv) ?? null,
        // the red tag (RED TAG): TAG_BIT in its VehicleBitSets, and whether Save Garage may clear it or why not
        tagged: tags.has(r.guid), untagEdit: tags.has(r.guid) && tags.get(r.guid) === null, untagWhy: tags.has(r.guid) ? tags.get(r.guid) : null,
        property: r.cols[V_PROP] ? hex(r.cols[V_PROP]) : null,
        spot: SPOT_INDEX.get(u32(r.cols[V_PARK])) ?? null, spotId: spot_id, record: Boolean(r.cols[V_KEY]),
        key: car ? car.key : null, plate: car ? car.plate : null,
        // the plate_text word its record holds, if any (PLATE WORD)
        plateWord: car ? car.word : null,
        plateEdit: Boolean(car) && PLATE_EDIT.includes(car.why), plateWhy: car ? car.why : 'layout',
        // 'set', 'placeholder' (the game's BOB  RU) or 'none'
        plateState: car ? car.state : 'none', plateTested: car ? car.tested : true, plateReverts: car ? car.reverts : false,
        upgradeEdit: Boolean(up) && !up.why, upgradeWhy: up ? up.why : 'layout',
        upgrades: up && !up.why ? { installed: up.installed, canAdd: up.canAdd, blocked: up.blocked } : null,
        installedParts: installed_parts,
        // its visible mods (MODS; EXPERIMENTAL): whether the mod editor can change them, why not, and the parts
        modEdit: cm !== undefined && cm.why === null, modWhy: cm ? cm.why : 'layout', mods: _mods_view(cm),
        sirenEdit: cs !== undefined && cs.why === null, sirenWhy: cs ? cs.why : 'layout', siren: _siren_view(cs),
        // POLICE SPEC (#155): on the model's police spec, can be switched, PS5-tested for the model
        policeSpec: Boolean(csp && csp.police), specEdit: (csp ? csp.why : 'layout') === null, specWhy: csp ? csp.why : 'layout',
        specTested: Boolean(csp) && POLICE_SPEC_PS5.has(csp.model),
        // OWNERS: a car in a garage spot whose registration is one the game writes there
        ownerEdit: Boolean(r.cols[V_PROP]) && SPOT_INDEX.has(u32(r.cols[V_PARK])) && !r.cols[V_IMPOUND] && OWNER_LABEL.has(ow),
        // MOVING CARS: whether "moves" can put this car in another spot, or why not
        moveEdit: move_why === null, moveWhy: move_why,
        // a standout look: moved only within the indoor spots of standard garages (_move_spot_ok)
        moveStandard: standout.BY_PRESET().has(u32(r.cols[V_PRESET])),
        // the phone app's name (NameOptions1/2, vehiclenames): the text and the two words
        appName: vn.text(r.cols[V_B3], r.cols[V_A5]),
        nameWords: [hex(r.cols[V_B3]), hex(r.cols[V_A5])],
        shareable: share_why === null, shareWhy: share_why });
      if (mh !== null) mod_models.add(mh);
    }
    out.vehicles = vehicles;
    out.untag = { count: [...tags.values()].filter((x) => x === null).length, experimental: true, tested: false };
    const spots = [];
    for (const g of _garages(v)) {
      for (let k = 0; k < g.capacity; k++) {
        spots.push({ id: _spot_id(g.pid, g.ambient, k), property: hex(g.pid), label: property_label(g.pid),
          garage: `garage_0${g.capacity}`, ambient: g.ambient, index: k, free: !taken.has(spotKey([g.pid, g.ambient, k])), experimental: g.ambient });
      }
    }
    out.spots = spots;
    out.freeSpots = spots.filter((x) => x.free && !x.experimental).length;
    const st = new fl.Stats(s.text(fl.STATS));
    const po = st.value('propertiesowned');
    const rule = [...v.owned.keys()].filter((pid) => PROPERTIES().has(pid) && PROPERTIES().get(pid).counted).length;
    out.propertiesOwned = { value: po, rule, consistent: po === rule };
  }
  const props = [];
  for (const [pid, p] of PROPERTIES()) {
    const o = v ? v.owned.get(pid) : undefined;
    const st_ = ctx ? ((ctx.unlock.get(pid) || [null])[0]) : null;
    props.push({ id: hex(pid), kind: p.kind, label: property_label(pid), name: p.name,
      owned: o !== undefined, layoutOk: o ? o.shape_ok : null,
      experimental: EXPERIMENTAL_KINDS.includes(p.kind), layout: p.layout,
      garages: p.containers.filter((c) => GARAGES.has(c[3])).map((c) => ({ garage: `garage_0${GARAGES.get(c[3])}`, ambient: c[1] === S_AMBIENT })),
      catalog: st_ ? st_[3] : null, counted: p.counted, sold: p.sold, storyGiven: p.storyGiven });
  }
  out.properties = props;
  const cat = [];
  const police = new Set(police_models());
  for (const [mh, m] of MODELS()) {
    if (HELD_BACK.has(mh)) continue;                    // not offered at all (HELD BACK)
    const d = _donor(mh, false);
    const child_rows = _vehicle_child_rows(mh);
    const pb = police.has(mh) ? _police_build(mh) : null;
    cat.push({ model: hex(mh), name: m.name, label: m.label, class: m.class, tag: m.tag,
      seen: m.seen, trunk: m.trunk, edition: m.edition || null, reason: m.reason,
      // an add-on's car whose add-on this save shows no sign of: added only with experimental (edition_not_owned)
      editionMissing: Boolean(m.tag === 'edition' && m.edition && v !== null && !_p('_has_edition', _has_edition)(v, m.edition)),
      owned: owned_models.has(mh), special: SPECIAL_VEHICLES.includes(mh) && d !== null,
      // added on its own (record 'auto') it would go in without a record: refused unless experimental (no_parts_record)
      noRecord: _record_mode({ model: mh, edition: false, record: 'auto' }) === 'none',
      childRows: child_rows.length,
      // the police look (POLICE LOOK): added with "police": true; the rows and record bytes it writes
      policeLook: police.has(mh),
      policeRows: police.has(mh) ? _written_child_rows(mh, true).length : null,
      policeBytes: pb ? pb.bytes : null,
      // the police variants of the model (POLICE VARIANTS), added without experimental since 1.51.0
      policeVariants: gpv.of_model(mh).filter((x) => _police_build(mh, x.key) !== null).map((x) => ({ id: hex(x.key), label: x.label, ps5: x.ps5,
        rows: _written_child_rows(mh, true, x.key).length, bytes: _police_build(mh, x.key).bytes,
        stripped: x.stripped.map(([n]) => n).filter((n) => n !== 'marker'),
        roofBar: [...x.roof_bar], slicktop: x.slicktop, kind: x.kind, config: x.config, standout: x.preset !== null && x.preset !== undefined,
        unmarked: Boolean(x.unmarked), experimental: Boolean(x.experimental) })),
      registered: child_rows.some(([, slot]) => slot === S_REGISTRATION),
      // POLICE SPEC (#155): the model has a <model>_police_spec an add can put its record on
      policeSpec: POLICE_SPEC().has(mh) && d !== null, policeSpecTested: POLICE_SPEC_PS5.has(mh),
      // GAME VARIANTS: its record is the game's own configuration (no save held one), EXPERIMENTAL
      gameBuild: Boolean(d && d.source === 'gamedata'),
      gameBuildConfig: d && d.source === 'gamedata' ? (d.configNumber ?? null) : null,
      donor: d ? { source: d.source, words: d.words, bytes: d.bytes, upgrades: [...(d.upgrades || [])], note: d.note } : null,
      editionCar: EDITIONS().has(mh) ? EDITIONS().get(mh).edition : null,
      // AIRCRAFT CALLED WITH SCOOTERBROTHERS: an aircraft or other CALLABLE model that can take a road car's slot, and a
      // road car that can lend its slot
      callable: CALLABLE().has(mh) && d !== null, slotCar: SLOT_CARS().has(mh),
      // CRASH-PRONE (CRASH_WARN_MODELS / CRASH_WARN_POLICE_SPEC): a warning only
      crashWarn: CRASH_WARN_MODELS.has(mh), crashWarnSpec: CRASH_WARN_POLICE_SPEC.has(mh),
      // ARMED BUILDS: the configuration "armed": true writes on a call, with its weapon-mount parts
      armed: garm.ARMED().has(mh) && CALLABLE().has(mh) && d !== null
        ? { config: garm.ARMED().get(mh).configNumber, weapons: garm.ARMED().get(mh).weapons.map((w) => hex(w)) } : null });
  }
  out.catalogue = cat;
  out.slotDefault = hex(SLOT_DEFAULT);
  // the mod editor's slots and options (MODS; EXPERIMENTAL): for the models of the save's cars, and which models Add a
  // car can add with a record (their slots come from mod_catalogue, to keep this payload small)
  out.mods = { ...mod_catalogue([...mod_models].sort((a, b) => a - b)),
    addModels: cat.filter((c) => !c.noRecord && !c.edition && gmods.slots(parseInt(c.model, 16)).size).map((c) => c.model) };
  out.sirens = { experimental: true, tested: false,
    options: gp.ROOF_BARS.map(([h, name]) => ({ hash: hex(h), name })),
    // LIGHTS AND SIREN (1.54.0): per police model the game's liveries, light pattern sets and siren sound part
    departments: { ...gpk.DEPARTMENTS() },
    kits: Object.fromEntries([...gpk.MODELS()].map(([mh, k]) => [hex(mh), {
      sound: k.sound.length ? hex(k.sound[0]) : null,
      liveries: k.liveries.map(([w, ds]) => ({ hash: hex(w), departments: [...ds] })),
      lights: k.lights.map(([w, col, n, ds]) => ({ hash: hex(w), colours: col, patterns: n, departments: [...ds] })) }])) };
  out.policeLooks = police_looks();                     // the Police & emergency section
  // the Experimental special-vehicle set, in a fixed curated order: only the ones that still have a donor record
  out.special = SPECIAL_VEHICLES.filter((mh) => _donor(mh, false) !== null).map((mh) => ({ model: hex(mh), tested: SPECIAL_PS5_TESTED.has(mh) }));
  const eds = [];
  for (const [mh, e] of EDITIONS()) {
    const have = v !== null && v.vehicles.some((r) => r.slot === e.slot && v.by_guid.get(r.parent_guid) === v.exclusive);
    eds.push({ model: hex(mh), name: e.model, label: model_label(mh), edition: e.edition,
      garage: hex(e.garage), garageLabel: property_label(e.garage), owned: have, donor: Boolean(e.donor),
      // added only with experimental (edition_not_delivered): the GTA+ Elegy, issue #85
      experimental: EDITION_EXPERIMENTAL.has(mh),
      // its edition garage holds only this car (EDITION_GARAGE_ONLY): the page warns before removing it
      garageOnly: EDITION_GARAGE_ONLY.has(mh) });
  }
  out.editionCars = eds;
  out.tags = Object.fromEntries(counts([...MODELS().values()].map((m) => m.tag)));
  out.tracker = gt.read(b);                             // TRACKER REMOVAL: 'available', 'unlocked', 'done', 'too_early' or 'layout'
  return out;
}

// The "own every vehicle" request the game can hold: {add: [{model: hex}], left, room, withRecord, owned} for apply(),
// the catalogue's models the save doesn't own, up to the free garage spots and the phone's 40-vehicle limit. Models
// with a clean donor record first, then an upgraded donor, then (unseen) the rest. Nothing is written.
export function fill_plan(b, models = null, unseen = false) {
  const r = read(b);
  if (r.problem) throw new fl.FeatureError(r.problem);
  const want = models === null || models === undefined ? null : new Set(models.map((x) => _hexid(x, 'bad_request')));
  const owned = new Set(r.catalogue.filter((c) => c.owned).map((c) => c.model));
  const room = Math.min(r.freeSpots, MAX_VEHICLES - r.vehicles.length);
  const ranked = [];
  for (const c of r.catalogue) {
    const mh = parseInt(c.model, 16);
    if (c.owned || c.special || c.tag === 'edition' || (want !== null && !want.has(mh))) continue;
    // experimental only: never in a game garage, no record to add, or only the game's configuration (GAME VARIANTS)
    if ((c.tag === 'garage_unseen' || c.noRecord || c.gameBuild) && !unseen) continue;
    ranked.push([c.donor && (c.donor.source === 'native' || !c.donor.upgrades.length) ? 0 : c.donor ? 1 : 2, c.label, c.model]);
  }
  ranked.sort(cmpTuple);
  const picks = ranked.slice(0, Math.max(0, room));
  return { add: picks.map(([, , m]) => ({ model: m })), left: ranked.length - picks.length, room: Math.max(0, room),
    withRecord: picks.filter(([k]) => k < 2).length, owned: owned.size };
}
