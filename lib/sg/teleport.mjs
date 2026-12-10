// Port of NotHGM/save-garage engine/teleport.py (GPL-3.0, with the additional terms in NOTICE): choose where the player
// loads in (experimental; the Teleport tab).
//
// WHERE THE GAME KEEPS THE PLAYER'S POSITION: twice, as x/y/z floats written '%.6f', with no heading: PlayerPed section
// e528fe31 (code block) {$0x4e97df33: ped model (joaat 'player_lucia' or 'player_jason', unsigned), Position {$x,$y,$z},
// ...}, and ScriptInitialSpawn section ec2a7ce9 (script block) $0x45a134ec / InitialSpawnSaveData / LastSavePosition,
// next to LastPlayerCharacter (the same model hash, signed). Only the character the save was made as has a position.
// Positions are world metres, x east, y north, z up; a saved z is the player's root, about 1 m above the floor.
//
// WHAT IT CHANGES: both positions set to the same x/y/z, each number replaced in place ('%.6f'), nothing else. A save
// already at that spot is left as it is. Three ways to choose:
//   * {marker: {x, y[, level]}}: a point on the map; its height from the ground grid (ground()): the walkable surface
//     at street level in its 8 m cell ('street', the default), the lowest ('lowest') or the highest ('upper'), + LIFT.
//   * {spot: id}: one of teleportdata.SPOTS, written as it is.
//   * {custom: {x, y, z}}: x and y must have walkable ground, z is the user's own + LIFT, and at most BELOW_M under the
//     cell's lowest walkable surface.
//
// THE GROUND GRID (data/sg/ground.bin.gz, save-garage's ui/map/ground.bin.gz): 'SGGR', <HHHHii version 2, cell, w, h,
// x_min, y_max, then three u16 arrays (street, down, up), each stored as two byte planes; 8 m cells, row-major, north
// row first. A code v is z = (v - 4000) / 10; 0 no walkable surface, 1 water; UP's ROAD_BIT marks a motorway or a main
// road through the cell (an upper surface there is probably a road deck: 'deck').
//
// REFUSED (FeatureError, nothing written): teleport_water, teleport_no_ground, out_of_range, teleport_below_ground,
// teleport_no_player (PlayerPed zeroed), teleport_character (model isn't Lucia or Jason, or isn't LastPlayerCharacter),
// bad_request, layout_changed, verify_failed.
//
// RISK: experimental. A wrong height can drop the player or put them under the map; only the active character moves.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import * as fl from './featurelib.mjs';
import * as je from './jsonedit.mjs';
import * as teleportdata from './teleportdata.mjs';
import { loads, M32, pyfixed, pyround } from './py.mjs';

export const FEATURE = 'teleport';
export const PED = 0xe528fe31, SPAWN = 0xec2a7ce9;
export const SCRIPT = '$0x24d043f2';
export const K_MODEL = '$0x4e97df33', K_POS = '$0x0c928991';
export const K_SPAWN_DATA = '$0xdee94c27', K_LAST_POS = '$0x2118c848', K_LAST_CHAR = '$0x72f469e2';
export const AXES = ['$x', '$y', '$z'];
export const CHARACTERS = new Map([[fl.joaat('player_lucia'), 'lucia'], [fl.joaat('player_jason'), 'jason']]);
export const GRID_FILE = 'data/sg/ground.bin.gz';
export const LIFT = 1.5;                     // added to the surface (a marker) or to a custom z
export const HIGH = 30.0;                    // a save spot this high up is likely inside a building
export const SHORE_Z = 1.0;                  // walkable ground at most this high near a water cell is 'shore'
export const SHORE_CELLS = 2;                // ... within this many cells (16 m)
export const BELOW_M = 3.0;                  // a custom z may be at most this far under the cell's lowest walkable surface
export const Z_RANGE = [-100.0, 1000.0];     // a custom z
export const LEVELS = ['street', 'lowest', 'upper'];
export const NONE = 0, WATER = 1;            // grid codes; any other code v is z = (v - 4000) / 10
export const ROAD_BIT = 0x8000;              // in the grid's UP: a motorway or a main road runs through the cell
export const SPOTS = new Map(teleportdata.SPOTS.map((s) => [s[0], s]));
let _GRID = null;

export { pyfixed, pyround };   // Python's '%.*f' and round(x, n), half to even (py.mjs)

// n u16 values stored as two byte planes (all low bytes, then all high bytes) from offset at
function _planes(raw, at, n) {
  if (raw.length < at + 2 * n) throw new fl.FeatureError('layout_changed');
  const a = new Uint16Array(n);
  for (let i = 0; i < n; i++) a[i] = raw[at + i] | (raw[at + n + i] << 8);
  return a;
}

function _gridBytes() {
  let sea = null;
  try { sea = createRequire(import.meta.url)('node:sea'); if (!sea.isSea()) sea = null; } catch { sea = null; }
  if (sea) return Buffer.from(sea.getAsset(GRID_FILE));
  return fs.readFileSync(new URL(`../../${GRID_FILE}`, import.meta.url));
}

// The ground grid, read once: {cell, w, h, x_min, y_max, street, down, up} (row-major, north row first)
export function grid() {
  if (!_GRID) {
    const raw = zlib.gunzipSync(_gridBytes());
    if (raw.toString('latin1', 0, 4) !== 'SGGR') throw new fl.FeatureError('layout_changed');
    const ver = raw.readUInt16LE(4), cell = raw.readUInt16LE(6), w = raw.readUInt16LE(8), h = raw.readUInt16LE(10);
    const x_min = raw.readInt32LE(12), y_max = raw.readInt32LE(16);
    const n = w * h;
    if (ver !== 2 || raw.length !== 20 + 6 * n) throw new fl.FeatureError('layout_changed');
    const [street, down, up] = [0, 1, 2].map((k) => _planes(raw, 20 + 2 * n * k, n));
    _GRID = { cell, w, h, x_min, y_max, street, down, up };
  }
  return _GRID;
}

// The part of the map a marker or a custom x/y can be: the grid's box (and Z_RANGE for a custom z)
export function bounds() {
  const g = grid();
  return { x: [g.x_min, g.x_min + g.w * g.cell], y: [g.y_max - g.h * g.cell, g.y_max], z: [...Z_RANGE] };
}

const _ped_path = () => [fl.CODE, fl.key(PED)];
const _spawn_path = () => [SCRIPT, fl.key(SPAWN), '$0x45a134ec', K_SPAWN_DATA];
const _FLOAT = /^\s*[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?\s*$/;
const _SPECIAL = /^\s*[-+]?(?:inf|infinity|nan)\s*$/i;

function _num(tok) {
  if (_FLOAT.test(tok)) return parseFloat(tok);
  if (_SPECIAL.test(tok)) return /nan/i.test(tok) ? NaN : (tok.includes('-') ? -Infinity : Infinity);
  throw new fl.FeatureError('layout_changed');
}

// [[x, y, z] floats, their raw tokens] at path (an object {$x, $y, $z})
function _pos(t, path) {
  let toks;
  try {
    const keys = new Set(je.members(t, path).map(([k]) => k));
    if (keys.size !== 3 || !AXES.every((a) => keys.has(a))) throw new fl.FeatureError('layout_changed');
    toks = AXES.map((a) => je.get(t, [...path, a]));
  } catch (e) {
    if (e instanceof je.PathError) throw new fl.FeatureError('layout_changed');
    throw e;
  }
  return [toks.map(_num), toks];
}

const _int = (tok) => {                      // Python int() of a token, as an unsigned 32-bit value
  if (!/^\s*[-+]?\d+\s*$/.test(tok)) throw new fl.FeatureError('layout_changed');
  return Number(BigInt(tok.trim()) & BigInt(M32));
};

// both positions and the character, after the checks under REFUSED; throws FeatureError
export function _state(s) {
  const ped = s.text(PED), spawn = s.text(SPAWN);
  let model, last;
  try {
    model = _int(je.get(ped, [..._ped_path(), K_MODEL]));
    last = _int(je.get(spawn, [..._spawn_path(), K_LAST_CHAR]));
  } catch (e) {
    if (e instanceof je.PathError) throw new fl.FeatureError('layout_changed');
    throw e;
  }
  const [pos, ptok] = _pos(ped, [..._ped_path(), K_POS]);
  const [sp, stok] = _pos(spawn, [..._spawn_path(), K_LAST_POS]);
  if (!model || !pos.some((v) => v !== 0)) throw new fl.FeatureError('teleport_no_player');   // NaN counts as set, as in Python
  if (!CHARACTERS.has(model) || model !== last) throw new fl.FeatureError('teleport_character');
  return { character: CHARACTERS.get(model), ped: pos, spawn: sp, tokens: [ptok, stok] };
}

// A spot's English name: 'Save spot: <mission> 2', 'Bank 3'
export function label(spot) {
  const [, , what, n, kind] = spot;
  const name = kind === 'save' ? (what ? 'Save spot: ' + what : 'Save spot') : what;
  return n ? `${name} ${n}` : name;
}

export function _spot_dict(x) {
  const [sid, area, what, n, kind, px, py, pz] = x;
  return { id: sid, area, what, n, kind, label: label(x), x: px, y: py, z: pz, high: kind === 'save' && pz > HIGH };
}

// [spot, metres on the map] of the offered spot nearest to x, y
export function nearest(x, y) {
  let best = null, bd = Infinity;
  for (const p of teleportdata.SPOTS) {
    const d = Math.hypot(p[5] - x, p[6] - y);
    if (d < bd) { best = p; bd = d; }
  }
  return [best, bd];
}

const _number = (v) => typeof v === 'number' && Number.isFinite(v);
const _z = (v) => pyround((v - 4000) / 10.0, 1);

// Where a marker at x, y puts the player -> {x, y, level, surface, z (with the lift), street, low, high, deck,
// confidence: 'ground' | 'shore' | 'lower' | 'upper' | 'deck', same}. Throws FeatureError bad_request, out_of_range,
// teleport_water or teleport_no_ground.
export function ground(x, y, level = 'street') {
  if (!(_number(x) && _number(y)) || !LEVELS.includes(level)) throw new fl.FeatureError('bad_request');
  const g = grid(), B = bounds();
  if (!(B.x[0] <= x && x < B.x[1] && B.y[0] < y && y <= B.y[1])) throw new fl.FeatureError('out_of_range');
  const c = Math.floor((x - g.x_min) / g.cell), r = Math.floor((g.y_max - y) / g.cell);
  const i = r * g.w + c;
  const s = g.street[i], d = g.down[i];
  let u = g.up[i];
  const deck = Boolean(u & ROAD_BIT);
  u &= ~ROAD_BIT;
  let street, low, high;
  if (s === WATER) {
    if (level !== 'upper' || !u) throw new fl.FeatureError('teleport_water');
    [street, low, high] = [null, null, _z(u)];
  } else if (s === NONE) {
    throw new fl.FeatureError('teleport_no_ground');
  } else {
    [street, low, high] = [_z(s), d ? _z(s - d) : null, u ? _z(s + u) : null];
  }
  const want = { street, lowest: low, upper: high }[level];
  const same = want === null;
  const surface = same ? street : want;
  let conf;
  if (level === 'upper' && !same) conf = deck ? 'deck' : 'upper';
  else if (level === 'lowest' && !same) conf = 'lower';
  else if (surface <= SHORE_Z && _near_water(g, c, r)) conf = 'shore';
  else conf = 'ground';
  return { x, y, level, surface, z: pyround(surface + LIFT, 2), street, low, high, deck: deck && high !== null,
    confidence: conf, same };
}

export function _near_water(g, c, r) {
  const k = SHORE_CELLS;
  for (let rr = Math.max(0, r - k); rr < Math.min(g.h, r + k + 1); rr++) {
    for (let cc = Math.max(0, c - k); cc < Math.min(g.w, c + k + 1); cc++) if (g.street[rr * g.w + cc] === WATER) return true;
  }
  return false;
}

// -> {feature, risk, spots: [{id, area, what, n, kind, label, x, y, z, high}], areas, bounds, lift, belowM, shoreZ, cell,
//     problem, and with a player: character, position {x, y, z}, ped {x, y, z}, apart, area, nearest {...spot, distance}}
export function read(b) {
  const out = { feature: FEATURE, risk: 'experimental', spots: teleportdata.SPOTS.map(_spot_dict),
    areas: [...teleportdata.AREA_ORDER], bounds: bounds(), lift: LIFT, belowM: BELOW_M, shoreZ: SHORE_Z,
    cell: grid().cell, problem: null };
  let st;
  try {
    st = _state(new fl.Save(b));
  } catch (e) {
    if (!(e instanceof fl.FeatureError)) throw e;
    out.problem = e.code;
    return out;
  }
  const [x, y, z] = st.spawn;
  const [spot, dist] = nearest(x, y);
  const [px, py, pz] = st.ped;
  Object.assign(out, { character: st.character, position: { x, y, z }, ped: { x: px, y: py, z: pz },
    apart: pyround(Math.hypot(px - x, py - y, pz - z), 2), area: teleportdata.area_of(x, y),
    nearest: { ..._spot_dict(spot), distance: pyround(dist, 1) } });
  return out;
}

export const MARKER_LABEL = { ground: 'Map marker at street level', shore: "Map marker at the water's edge",
  lower: 'Map marker on the lowest level', upper: 'Map marker on an upper floor or roof',
  deck: 'Map marker on a road deck (bridge or overpass)' };

const isDict = (x) => x !== null && typeof x === 'object' && !Array.isArray(x) && !Buffer.isBuffer(x);

// [[x, y, z], label] for a choice; throws FeatureError
export function _target(choice) {
  if (!isDict(choice) || Object.keys(choice).length !== 1) throw new fl.FeatureError('bad_request');
  if ('marker' in choice) {
    const c = choice.marker;
    if (!isDict(c) || !('x' in c) || !('y' in c) || Object.keys(c).some((k) => !['x', 'y', 'level'].includes(k))) {
      throw new fl.FeatureError('bad_request');
    }
    const g = ground(c.x, c.y, 'level' in c ? c.level : 'street');
    return [[g.x, g.y, g.z], MARKER_LABEL[g.confidence]];
  }
  if ('spot' in choice) {
    const x = typeof choice.spot === 'string' ? SPOTS.get(choice.spot) : null;
    if (!x) throw new fl.FeatureError('bad_request');
    return [[x[5], x[6], x[7]], `${x[1]}, ${label(x)}`];
  }
  const c = choice.custom;
  const ck = isDict(c) ? Object.keys(c) : [];
  if (!isDict(c) || ck.length !== 3 || !['x', 'y', 'z'].every((a) => ck.includes(a))) throw new fl.FeatureError('bad_request');
  if (!['x', 'y', 'z'].every((a) => _number(c[a]))) throw new fl.FeatureError('bad_request');
  const { x, y, z } = c;
  if (!(Z_RANGE[0] <= z && z <= Z_RANGE[1])) throw new fl.FeatureError('out_of_range');
  const g = ground(x, y, 'lowest');           // out_of_range, teleport_water, teleport_no_ground
  if (z < g.surface - BELOW_M) throw new fl.FeatureError('teleport_below_ground');
  return [[x, y, z + LIFT], 'Custom position'];
}

const sameToks = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// choice: {marker: {x, y[, level]}}, {spot: id} or {custom: {x, y, z}} -> [new Buffer, log]. A second run finds both
// positions there already and changes nothing.
export function apply(b, choice) {
  const [target, lbl] = _target(choice);
  const s = new fl.Save(b);
  const st = _state(s);
  const toks = target.map((v) => je.fmt_float(v + 0));
  if (sameToks(st.tokens[0], toks) && sameToks(st.tokens[1], toks)) return [b, []];
  for (const [h, path] of [[PED, [..._ped_path(), K_POS]], [SPAWN, [..._spawn_path(), K_LAST_POS]]]) {
    let t = s.text(h);
    AXES.forEach((a, k) => { t = je.put(t, [...path, a], toks[k]); });
    s.set_text(h, t);
  }
  const out = s.build();
  const after = _state(new fl.Save(out));     // read back: both copies at the spot, the character as it was
  const want = toks.map(Number);
  const eq = (p) => p.every((v, i) => v === want[i]);
  if (!eq(after.ped) || !eq(after.spawn) || after.character !== st.character) throw new fl.FeatureError('verify_failed');
  const p = loads(new fl.Save(out).text(PED))[fl.CODE][fl.key(PED)][K_POS];
  if (!eq([p.$x, p.$y, p.$z].map(Number))) throw new fl.FeatureError('verify_failed');
  const fmt = (v) => v.map((x) => pyfixed(x, 1)).join(', ');
  return [out, [{ what: 'world', label: 'Load-in position', from: fmt(st.spawn), to: `${lbl} (${fmt(want)})` }]];
}
