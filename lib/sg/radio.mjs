// Port of NotHGM/save-garage engine/radio.py (GPL-3.0, with the additional terms in NOTICE): radio track unlocks (the
// World tab): turn on the story-gated radio tracks a save already lists as locked. Experimental, not tested on a PS5.
//
// WHERE IT LIVES (ScriptSaveBlock 24d043f2 / ScriptRadioFlow 1ed95b5e / 45a134ec)
//   UnlockedRadioTrackListSaveData bc15b440: [{StationId 3a1b32bb, TrackId 30712217 (both {"$data":"0x%08x"}),
//   Unlocked fc48fc80 (true / false)}]. Ordinary songs have no row; only the story-gated tracks the save lists can be
//   turned on. VCRR's talk episodes (station a7e557a1) go from true back to false after they air.
//
// WHAT IT WRITES ({unlock: 'music' | 'all'}): 'music': every row at false whose station isn't VCRR gets true, in place;
// 'all': VCRR's talk episodes too. Only the word false of those rows changes; read back (the list is the old one with
// exactly those rows changed, every other section unchanged). A second run changes nothing.
import * as fl from './featurelib.mjs';
import * as heistprep from './heistprep.mjs';
import { loads } from './py.mjs';

export const FEATURE = 'radio';
export const SEC = 0x1ed95b5e;                         // ScriptRadioFlow
export const SCRIPT = '$0x24d043f2', INNER = '$0x45a134ec';
export const K_TRACKS = '$0xbc15b440';                 // UnlockedRadioTrackListSaveData
export const K_STATION = '$0x3a1b32bb', K_TRACK = '$0x30712217', K_ON = '$0xfc48fc80';
export const VCRR = 0xa7e557a1;
// station names from the game text (RADIO_*) and the hash database's station keys
export const STATIONS = new Map([[0x48548c26, 'Media Player'], [0x89290e4e, 'Flash FM'], [0xa7e557a1, 'VCRR'], [0xc93a6878, 'V-Rock'],
  [0xf7aa5da0, 'Vice City FM'], [0xbd4f1e73, 'Honey FM'], [0xa9a65866, 'Cocoteo FM'], [0x5869fb39, 'The Chamber 106.6'],
  [0xcbecb4f9, 'Stockyard FM'], [0xef31c3e4, 'Kaleidoscope FM'], [0xf3992334, 'AfroBank FM'], [0xbd3ee99f, 'Gloriana Blues Radio'],
  [0x6c585bec, 'Emotion 98.3'], [0x52d5c2c4, 'Symphony FM'], [0x1e46dd6f, 'Radio La Ola'], [0xf2082835, 'Back Country Radio'],
  [0xcbc02b72, 'Dirty South Classics'], [0x914c61b6, 'The Vault Radio']]);

const sortedEq = (a, b) => a.length === b.length && [...a].sort().join('\0') === [...b].sort().join('\0');

// [list start, [[station, track, unlocked, [start, end] of Unlocked's value]]]
export function _rows(t) {
  const [inner] = fl.walk(t, SCRIPT, fl.key(SEC), INNER);
  const [lst] = fl.member(t, inner, K_TRACKS);
  const out = [];
  for (const [s] of fl.elements(t, lst)) {
    const m = fl.members(t, s);
    if (!sortedEq(m.map(([k]) => k), [K_STATION, K_TRACK, K_ON])) throw new fl.FeatureError('layout_changed');
    const v = {};
    for (const [k, vs, ve] of m) {
      if (k === K_ON) {
        const tok = t.slice(vs, ve);
        if (tok !== 'true' && tok !== 'false') throw new fl.FeatureError('layout_changed');
        v[k] = [tok === 'true', [vs, ve]];
      } else {
        v[k] = heistprep._id(t, vs);
      }
    }
    out.push([v[K_STATION], v[K_TRACK], v[K_ON][0], v[K_ON][1]]);
  }
  return [lst, out];
}

// -> {feature, stations: [{id, name, rows, locked, talk}], rows, lockedMusic, lockedTalk, risk}; {feature, stations: [],
// problem: 'layout_changed'} when the section isn't laid out as above
export function read(b) {
  let rows;
  try {
    [, rows] = _rows(new fl.Save(b).text(SEC));
  } catch (e) {
    if (!(e instanceof Error)) throw e;
    return { feature: FEATURE, stations: [], problem: 'layout_changed', risk: 'experimental' };
  }
  const by = new Map();
  for (const [st, , on] of rows) {
    if (!by.has(st)) by.set(st, { id: fl.hexid(st), name: STATIONS.get(st) ?? null, rows: 0, locked: 0, talk: st === VCRR });
    const x = by.get(st);
    x.rows += 1;
    x.locked += on ? 0 : 1;
  }
  const key = (x) => [x.talk ? 1 : 0, x.name === null ? 1 : 0, x.name || '', x.id];
  const cmp = (a, b) => { const ka = key(a), kb = key(b); for (let i = 0; i < 4; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1; return 0; };
  const stations = [...by.values()].sort(cmp);
  const music = stations.filter((x) => !x.talk).reduce((n, x) => n + x.locked, 0);
  const talk = stations.filter((x) => x.talk).reduce((n, x) => n + x.locked, 0);
  return { feature: FEATURE, stations, rows: rows.length, lockedMusic: music, lockedTalk: talk, risk: 'experimental' };
}

const isDict = (x) => x !== null && typeof x === 'object' && !Array.isArray(x) && !Buffer.isBuffer(x);

// choice: {unlock: 'music' | 'all'} -> [new Buffer, log]. Refusals: bad_request, layout_changed, verify_failed.
export function apply(b, choice) {
  if (!isDict(choice) || Object.keys(choice).some((k) => k !== 'unlock') || ![undefined, null, 'music', 'all'].includes(choice.unlock)) {
    throw new fl.FeatureError('bad_request');
  }
  if (!choice.unlock) return [b, []];
  const talk = choice.unlock === 'all';
  const s = new fl.Save(b);
  const before = s.text(SEC);
  const [, rows] = _rows(before);
  const pick = rows.map((r, i) => [r, i]).filter(([[st, , on]]) => !on && (talk || st !== VCRR)).map(([, i]) => i);
  if (!pick.length) return [b, []];
  let t = before;
  for (const i of [...pick].reverse()) {         // from the end, so the earlier spans hold
    const [vs, ve] = rows[i][3];
    t = t.slice(0, vs) + 'true' + t.slice(ve);
  }
  const [, rows2] = _rows(t);
  const picked = new Set(pick);
  const ok = rows2.length === rows.length && rows.every(([st, tr, on], i) => rows2[i][0] === st && rows2[i][1] === tr
    && rows2[i][2] === (on || picked.has(i)));
  if (!ok || t.length !== before.length - pick.length) throw new fl.FeatureError('verify_failed');
  const d0 = loads(before), d1 = loads(t);
  for (const d of [d0, d1]) for (const r of d[SCRIPT][fl.key(SEC)][INNER][K_TRACKS]) r[K_ON] = null;
  if (!heistprep._json_eq(d0, d1)) throw new fl.FeatureError('verify_failed');
  s.set_text(SEC, t);
  const out = s.build();
  heistprep._others_unchanged(b, out, SEC, t);
  const nTalk = pick.filter((i) => rows[i][0] === VCRR).length;
  return [out, [{ what: 'radio', label: 'Locked radio tracks', from: rows.filter((r) => !r[2]).length,
    to: rows2.filter((r) => !r[2]).length, unlocked: pick.length - nTalk, talk: nTalk }]];
}
