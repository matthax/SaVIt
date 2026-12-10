// Port of NotHGM/save-garage engine/world.py (GPL-3.0, with the additional terms in NOTICE): time of day, health and
// armour (the World tab).
// Time of day lives in three places that the game always keeps equal: the clock in SimpleVariables, a copy of the clock
// in Persistence, and ScriptInitialSpawn's LastTimeOfDay (the in-game clock as seconds since 1970). Only the hour, minute
// and second change here; the date stays as it is, because moving it would leave the game's timers (cooldowns, expiries)
// in the wrong place.
// Health is PlayerPed's fHealth for the character the save was made as. The game writes values up to 250 while
// fMaxHealth stays 100 (overpowered health), so edits stay within 1..250. Armour is fArmour on each armour part of both
// characters' saved outfits, up to that part's fMaxArmour.
import * as je from './jsonedit.mjs';
import * as money from './money.mjs';
import { ValueError, pint } from './py.mjs';

export const CODE = '$0x7a47cb05', SCRIPT = '$0x24d043f2';
export const SIMPLE = 0x765fb4e3, PERSIST = 0x5399d3f4, SPAWN = 0xec2a7ce9, PED = 0xe528fe31, LOOKS = 0x9653b39d;
export const K = { hour: '$0xc8893d05', minute: '$0xfb8c5018', second: '$0xae65d6cb', day: '$0xdbcb068b', month: '$0xbb64a995',
  year: '$0x9ebbbabf' };
export const SPAWN_DATA = '$0xdee94c27', LAST_TIME = '$0x98775f68';
export const HEALTH = '$0x0834e1d0', MAX_HEALTH = '$0x4802abf7';
export const OUTFITS = '$0x32fe6867', ARMOUR_PARTS = '$0x5e8a4ee1', ARMOUR = '$0x45b925e3', MAX_ARMOUR = '$0x9f8e2fa0';
export const HEALTH_MAX = 250.0;

// refused with a short code (bad_time, out_of_range): savedit.apply turns it into a SaveError of the same code
export class WorldError extends Error {
  constructor(code) { super(code); this.code = code; }
}

const _code = (h) => [CODE, '$0x' + (h >>> 0).toString(16).padStart(8, '0')];
const _spawn = () => [SCRIPT, '$0x' + SPAWN.toString(16).padStart(8, '0'), '$0x45a134ec', SPAWN_DATA];
const _num = (raw) => (raw.includes('.') ? parseFloat(raw) : Number(raw));

// Python's int(x) for a value from the page: a number is truncated, a string parsed; anything else is a TypeError
function _int(v) {
  if (typeof v === 'boolean') return Number(v);
  if (typeof v === 'number') { if (!Number.isFinite(v)) throw new ValueError(`cannot convert ${v} to integer`); return Math.trunc(v); }
  if (typeof v === 'string') return Number(pint(v));
  throw new TypeError(`int() argument must be a string or a number, not ${v === null ? 'None' : typeof v}`);
}
function _float(v) {
  if (typeof v === 'boolean') return Number(v);
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && /^\s*[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?\s*$/.test(v)) return parseFloat(v);
  if (typeof v === 'string') throw new ValueError(`could not convert string to float: '${v}'`);
  throw new TypeError(`float() argument must be a string or a number, not ${v === null ? 'None' : typeof v}`);
}

// -> {clock: {hour, minute, second, day, month (1-12), year}, health, healthMax, armour, armourMax}
export function read(b) {
  const { ents, secs } = money._load(b);
  const sec = (h) => secs[money._sec(ents, h)];
  const clock = Object.fromEntries(Object.entries(K).map(([k, v]) => [k, _num(je.get(sec(SIMPLE), [..._code(SIMPLE), v]))]));
  clock.month += 1;                                    // the save counts months from 0
  const ped = sec(PED);
  const health = _num(je.get(ped, [..._code(PED), HEALTH]));
  const looks = sec(LOOKS);
  const parts = [];
  for (const [c] of je.members(looks, [..._code(LOOKS), OUTFITS])) {
    for (const [p] of je.members(looks, [..._code(LOOKS), OUTFITS, c, ARMOUR_PARTS])) {
      const base = [..._code(LOOKS), OUTFITS, c, ARMOUR_PARTS, p];
      parts.push({ character: c, part: p, armour: _num(je.get(looks, [...base, ARMOUR])), max: _num(je.get(looks, [...base, MAX_ARMOUR])) });
    }
  }
  return { clock, health, healthMax: HEALTH_MAX, armour: parts.reduce((x, p) => x + p.armour, 0), armourMax: parts.reduce((x, p) => x + p.max, 0) };
}

const pad2 = (n) => String(Math.trunc(n)).padStart(2, '0');

// edit: {time: {hour, minute[, second]}, health: value, armour: 'full'}; any key may be missing -> [new Buffer, log]
export function apply(b, edit) {
  const { ents, secs, gaps, head, tail } = money._load(b);
  const log = [];
  const iSimple = money._sec(ents, SIMPLE), iPersist = money._sec(ents, PERSIST), iSpawn = money._sec(ents, SPAWN);
  if (edit.time) {
    const time = edit.time;
    const get = (k, dflt) => (Object.hasOwn(time, k) ? time[k] : dflt);   // dict.get: a key given as null stays null
    const h = _int(get('hour', -1)), m = _int(get('minute', -1));
    const s = _int(get('second', 0));
    if (!(h >= 0 && h <= 23 && m >= 0 && m <= 59 && s >= 0 && s <= 59)) throw new WorldError('bad_time');
    const now = Object.fromEntries(Object.entries(K).map(([k, v]) => [k, _num(je.get(secs[iSimple], [..._code(SIMPLE), v]))]));
    for (const [i, hSec] of [[iSimple, SIMPLE], [iPersist, PERSIST]]) {
      let t = secs[i];
      for (const [k, v] of [['hour', h], ['minute', m], ['second', s]]) t = je.put(t, [..._code(hSec), K[k]], je.fmt_int(v));
      secs[i] = t;
    }
    const epoch = Date.UTC(now.year, now.month, now.day, h, m, s) / 1000;   // calendar.timegm, the month counted from 0
    secs[iSpawn] = je.put(secs[iSpawn], [..._spawn(), LAST_TIME], je.fmt_int(epoch));
    log.push({ what: 'world', label: 'Time of day', from: `${pad2(now.hour)}:${pad2(now.minute)}`, to: `${pad2(h)}:${pad2(m)}` });
  }
  if (edit.health !== null && edit.health !== undefined) {
    const v = _float(edit.health);
    if (!(v >= 1 && v <= HEALTH_MAX)) throw new WorldError('out_of_range');
    const i = money._sec(ents, PED);
    const old = _num(je.get(secs[i], [..._code(PED), HEALTH]));
    secs[i] = je.put(secs[i], [..._code(PED), HEALTH], je.fmt_float(v));
    log.push({ what: 'world', label: 'Health', from: old, to: v });
  }
  if (edit.armour === 'full') {
    const i = money._sec(ents, LOOKS);
    let t = secs[i];
    let before = 0.0, after = 0.0;
    for (const [c] of je.members(t, [..._code(LOOKS), OUTFITS])) {
      for (const [p] of je.members(t, [..._code(LOOKS), OUTFITS, c, ARMOUR_PARTS])) {
        const base = [..._code(LOOKS), OUTFITS, c, ARMOUR_PARTS, p];
        const cur = _num(je.get(t, [...base, ARMOUR])), mx = _num(je.get(t, [...base, MAX_ARMOUR]));
        before += cur; after += Math.max(cur, mx);
        if (mx > cur) t = je.put(t, [...base, ARMOUR], je.fmt_float(mx));
      }
    }
    secs[i] = t;
    log.push({ what: 'world', label: 'Armour', from: before, to: after });
  }
  if (!log.length) return [b, log];
  return [money._rebuild(head, ents, secs, gaps, tail, b.length), log];
}
