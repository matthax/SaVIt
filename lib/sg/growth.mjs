// Port of NotHGM/save-garage engine/growth.py (GPL-3.0, with the additional terms in NOTICE): Lucia's and Jason's
// health, stamina, melee-stamina and focus capacity (the World tab).
// The four capacities are the length of the bars, as opposed to the levels in levels.mjs. Each is kept in four places:
// two copies in PlayerCharacter's 37-value attributeSet (slots 0-3, repeated at 30-33) and the points and rank rows in
// the stats. The game writes them alike in game-written saves; the four are set together here.
// Evidence: the two attribute copies and the stats points and rank agree in every readable save; values run 0 to 100
// (the game kept four capacities at 100 on a PS5); the copies are not always equal in game saves (Jason's health 65 in
// the attributes but 95 in the stats once), and setting all four alike kept the save working. A capacity is offered
// whenever all four are known ints in range.
// REFUSED (FeatureError, nothing written): growth_layout, bad_request, out_of_range, verify_failed.
// RISK: tested on a PS5 by ShujiJaeger (value 100 stayed after the game saved).
import * as fl from './featurelib.mjs';
import * as money from './money.mjs';

export const FEATURE = 'growth';
export const SEC = 0x22a87829;                                     // PlayerCharacter
export const CODE = fl.CODE;
export const PATH = [CODE, fl.key(SEC), fl.key('attributeSet')];
export const K_NAME = '$0xacec22be', K_ATTRS = '$0x749dbb9e';
export const NAMES = { lucia: 'Lucia', jason: 'Jason' };
export const OWNER = Object.fromEntries(Object.keys(NAMES).map((who) => [who, fl.h('char' + who)]));
export const CAPACITY = { healthmax: 0, staminamax: 1, meleestaminamax: 2, specialabilitymax: 3 };
export const LABEL = { healthmax: 'Health capacity', staminamax: 'Stamina capacity',
  meleestaminamax: 'Melee stamina capacity', specialabilitymax: 'Focus capacity' };
export const MAX = 100;                                            // the game's highest written value
const _HASH = /^"0x([0-9a-fA-F]{8})"$/;
const _INT = /^-?(?:0|[1-9][0-9]*)$/;

// The typed name hash at t[s:e] as an int, or null for anything else.
export function _hash(t, s, e) {
  if (t.slice(s, s + 1) === '{') {
    const m = new Map(fl.members(t, s).map(([k, vs, ve]) => [k, [vs, ve]]));
    if (m.size !== 1 || !m.has('$data')) return null;
    [s, e] = m.get('$data');
  }
  const g = _HASH.exec(t.slice(s, e));
  return g ? parseInt(g[1], 16) : null;
}

// a stats value that is a Python int (not a bool, not a float), else null
function _intValue(st, base, qual, owner) {
  const r = st.row(base, qual, owner);
  if (!r || r.type === 'bool' || r.type === 'float') return null;
  return typeof r.value === 'bigint' ? Number(r.value) : r.value;
}
const _isInt = (x) => typeof x === 'number' && Number.isInteger(x);

// [Save, {who: {capacities: {...}}}, Stats], or growth_layout
function _inspect(b) {
  const s = new fl.Save(b);
  let chars, st;
  try {
    const t = s.text(SEC);
    st = new fl.Stats(s.text(fl.STATS));
    const [start] = fl.walk(t, ...PATH);
    chars = {};
    for (const [es] of fl.elements(t, start)) {
      const name = _hash(t, ...fl.member(t, es, K_NAME));
      const who = Object.keys(NAMES).find((w) => fl.h(w) === name);
      if (who === undefined) continue;
      const [attrsS] = fl.member(t, es, K_ATTRS);
      const [data, tokens] = fl.typed_values(t, attrsS);
      if (data === null || tokens.length < 34) throw new fl.FeatureError('growth_layout');
      const values = [], spans = []; let at = data[0];
      for (const tok of tokens) {
        if (!_INT.test(tok)) throw new fl.FeatureError('growth_layout');
        values.push(Number(tok));
        spans.push([at, at + tok.length]);
        at += tok.length + 1;
      }
      const caps = {};
      for (const [qual, index] of Object.entries(CAPACITY)) {
        const value = values[index], mirror = values[index + 30];
        const points = _intValue(st, 'points', qual, OWNER[who]);
        const rank = _intValue(st, 'rank', qual, OWNER[who]);
        // Game saves don't always keep the four copies equal: Jason's health was 65 in the attributes but 95 in the
        // stats in one save. All four are still known ints, and setting them alike was kept by the PS5.
        if (![value, mirror, points, rank].every((x) => _isInt(x) && x >= 0 && x <= MAX)) continue;   // an unfamiliar save
        caps[qual] = { value, label: LABEL[qual], max: MAX, spans: [spans[index], spans[index + 30]],
          mirror, points, rank, consistent: value === mirror && mirror === points && points === rank };
      }
      chars[who] = { capacities: caps };
    }
    const got = Object.keys(chars);
    if (got.length !== Object.keys(NAMES).length || !Object.keys(NAMES).every((w) => w in chars)) throw new fl.FeatureError('growth_layout');
  } catch (e) {
    if (e instanceof money.SaveError) throw e;
    throw new fl.FeatureError('growth_layout');
  }
  return [s, chars, st];
}

export function read(b) {
  let chars, problem;
  try {
    [, chars] = _inspect(b);
    problem = null;
  } catch (e) {
    if (!(e instanceof fl.FeatureError)) throw e;
    chars = {}; problem = e.code;
  }
  return {
    max: MAX,
    characters: Object.keys(NAMES).filter((who) => who in chars).map((who) => ({ key: who, name: NAMES[who],
      capacities: Object.fromEntries(Object.entries(chars[who].capacities).map(([q, c]) => [q,
        Object.fromEntries(Object.entries(c).filter(([k]) => !['spans', 'mirror', 'points', 'rank'].includes(k)))])) })),
    problem,
  };
}

const isDict = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const pyInt = (v) => typeof v === 'number' && Number.isInteger(v);       // type(v) is int (a bool is not)

function _checked(choice) {
  if (!isDict(choice) || Object.keys(choice).some((k) => !(k in NAMES))) throw new fl.FeatureError('bad_request');
  const out = {};
  for (const [who, caps] of Object.entries(choice)) {
    if (!isDict(caps) || Object.keys(caps).some((k) => !(k in CAPACITY))) throw new fl.FeatureError('bad_request');
    for (const v of Object.values(caps)) if (!pyInt(v) || !(v >= 0 && v <= MAX)) throw new fl.FeatureError('out_of_range');
    out[who] = caps;
  }
  return out;
}

// choice: {who: {capacity: value}}. All four copies of each chosen capacity are set to the same value -> [Buffer, log]
export function apply(b, choice) {
  const want = _checked(choice);
  const [s, chars, st] = _inspect(b);
  const edits = [], log = [];
  for (const [who, caps] of Object.entries(want)) {
    for (const [qual, v] of Object.entries(caps)) {
      const c = chars[who].capacities[qual];
      if (c === undefined) throw new fl.FeatureError('growth_layout');
      const old = c.value;
      const label = `${LABEL[qual]} (${NAMES[who]})`;
      // each copy that differs from the chosen value is written, so a value the first slot already holds still brings a
      // mirror or stats copy that disagrees in line with it
      [c.value, c.mirror].forEach((now, k) => { if (now !== v) edits.push([c.spans[k], v]); });
      if ([c.value, c.mirror, c.points, c.rank].some((x) => x !== v)) log.push({ what: 'world', label, from: old, to: v });
      st.set('points', qual, v, label, OWNER[who]);
      st.set('rank', qual, v, label, OWNER[who]);
    }
  }
  if (!log.length) return [b, []];
  let t = s.text(SEC);
  edits.sort((x, y) => y[0][0] - x[0][0] || y[0][1] - x[0][1] || y[1] - x[1]);   // from the end, so earlier spans stay valid
  for (const [[vs, ve], v] of edits) t = fl.splice(t, vs, ve, String(v));
  JSON.parse(t);
  s.set_text(SEC, t);
  s.set_text(fl.STATS, st.apply()[0]);
  const out = s.build();
  const [, afterChars, afterSt] = _inspect(out);
  for (const [who, caps] of Object.entries(want)) {
    for (const [qual, v] of Object.entries(caps)) {
      const c = afterChars[who].capacities[qual];
      if (c === undefined || !(c.value === v && c.mirror === v && afterSt.value('points', qual, OWNER[who]) === v
        && afterSt.value('rank', qual, OWNER[who]) === v)) throw new fl.FeatureError('verify_failed');
    }
  }
  return [out, log];
}
