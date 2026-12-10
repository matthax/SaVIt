// Shared by the group D ports of save-garage's police tests: the constants and helpers of
// tests/test_garage_police_variants.py (which test_garage_police_section.py imports), and the stand-in for its
// game-written save A6a and the free spot in it: a real save on this computer with a free garage spot (read only,
// every edit stays in memory).
import * as fl from '../../lib/sg/featurelib.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as gpv from '../../lib/sg/garagepolicevariants.mjs';
import { u32 } from '../../lib/sg/py.mjs';
import { realSaves } from './real.mjs';

export const M32 = 0xffffffff;
export const J = money.joaat;
export const hex8 = (x) => fl.hexid(u32(x));
export const COQUETTE4 = J('coquette4'), TEMPESTA = J('tempesta'), BISON1800 = J('bison1800'), BUFFALO6 = J('buffalo6');
export const ENFORCER = 0xa5088879, VALIANT = 0x1f500350, ALPHA = 0x2f56bea2;
export const TRACKER_WORDS = new Set([J('advanced_tracker'), J('integrated_tracker'), J('vehiclemod_advanced_tracker'),
  J('vehiclemod_integrated_tracker')]);
export const MARKER = 0x41c9fac3;
export const STANDOUTS = () => gpv.VARIANTS().filter((v) => v.preset !== null);
export const CONFIGS = () => gpv.VARIANTS().filter((v) => v.preset === null);

// Python's sorted() order for tuples of numbers, booleans and strings
export function cmp(a, b) {
  if (Array.isArray(a)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = cmp(a[i], b[i]); if (c) return c; }
    return a.length - b.length;
  }
  const x = typeof a === 'boolean' ? Number(a) : a, y = typeof b === 'boolean' ? Number(b) : b;
  return x < y ? -1 : x > y ? 1 : 0;
}
export const sorted = (xs) => [...xs].sort(cmp);

// variant(mh, preset, spot=FREE, exp=True, **kw): the add of a police variant (the spot is given: null or a free spot)
export function variant(mh, preset, { spot, exp = true, ...kw } = {}) {
  const a = { model: hex8(mh), spot, record: 'donor', police: true, variant: hex8(preset), ...kw };
  return { add: [a], ...(exp ? { experimental: true } : {}) };
}

export const cars = (b) => garage.read(b).vehicles;

// The one vehicle row the edit added, its child rows and its record's bytes.
export function new_car(before, after) {
  const s = new fl.Save(after);
  const v0 = garage._view(new fl.Save(before).text(money.SEC_INV)), v1 = garage._view(s.text(money.SEC_INV));
  const old = new Set(v0.vehicles.map((r) => r.guid));
  const rs = v1.vehicles.filter((r) => !old.has(r.guid));
  if (rs.length !== 1) throw new Error(`new_car: ${rs.length} new vehicle rows`);
  const r = rs[0];
  const recs = fl.payload(s.text(garage.SEC_VEH), garage.SEC_VEH)[garage.K_RECORDS];
  const raws = recs.filter((x) => u32(x[garage.K_REC_ID]) === u32(r.cols[garage.V_KEY])).map((x) => garage._record_raw(x));
  if (raws.length !== 1) throw new Error(`new_car: ${raws.length} records`);
  return [r, v1.kids.get(r.guid) || [], raws[0]];
}

// The stand-in for A6a and its free spot FREE ('72254fb4:0', a spot of the two-spot garage 72254fb4): {slot, b, free}
// for the first real save whose read() has no problem and that has room for a car, given that garage in memory when it
// doesn't own it yet (the saves on this computer are early in the story, with no garage of their own); or null (no
// real saves, as on CI). b is the base every whole-save test starts from.
export const FREE = '72254fb4:0';
let gameCache;
export function game() {
  if (gameCache !== undefined) return gameCache;
  gameCache = null;
  for (const { slot, jsav } of realSaves()) {
    let b = jsav, r = garage.read(b);
    if (r.problem || r.vehicles.length >= garage.MAX_VEHICLES) continue;
    if (!r.spots.some((x) => x.id === FREE)) {
      [b] = garage.apply(b, { properties: { give: ['72254fb4'] } });
      r = garage.read(b);
    }
    if (r.spots.some((x) => x.id === FREE && x.free && !x.experimental)) { gameCache = { slot, b, free: FREE }; break; }
  }
  return gameCache;
}
export const NO_GAME = 'no real save on this computer (one stands in for the game-written save A6a)';
