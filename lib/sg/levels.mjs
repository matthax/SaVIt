// Port of NotHGM/save-garage engine/levels.py (GPL-3.0, with the additional terms in NOTICE): Lucia's and Jason's
// strength, cardio and focus levels, their weight and the body value (the World tab). levels.py's docstring holds the
// evidence (WHY TWO PLACES, JASON'S STRENGTH STOPS AT 3, WEIGHT, THE BODY, BODY STUCK, THE LOOK, REPAIR); in short:
//   * ScriptCharacterPhysique, script section 46f14889 ($0x24d043f2 / $0x46f14889 / $0x45a134ec): one record per
//     character ($0x149f1b42 Lucia, $0x6e3c5198 Jason) with level/points pairs for strength ($0x2c4379f2 / $0x6d5fdcac),
//     cardio ($0x381bd0ae / $0xbbacaf36) and focus ($0xd3de8c6b / $0x168792d9), the weight ($0x1f03ac22 / $0x08afad69),
//     the body value $0x98a91935 = 4 x strength + weight, and the sessions counters ($0x9e5680ec strength, $0x62d12a89
//     cardio), set to 0 when a level moves, as at a game level-up.
//   * Stats: currentlevel.muscle / cardio / focus / weight for charlucia and charjason; numlevelups so that currentlevel =
//     numlevelups - numleveldowns for cardio, focus and weight.
//   * THE LOOK: PlayerCharacter's attribute slots 29 (muscle) and 14 (BodyWeight), which the game works out from the
//     body value, written with it.
// Levels count from 0 (the page shows them from 1); strength goes to 4 for Lucia and to 3 for Jason (a written 4 got him
// stuck in the game). Every strength or weight write writes the body as a game-written save holds it.
// REFUSED (FeatureError, nothing written): levels_layout, out_of_range, weight_withdrawn, bad_request, verify_failed.
// RISK: experimental. Not tested on a PS5 yet.
import * as fl from './featurelib.mjs';
import * as money from './money.mjs';
import * as growth from './growth.mjs';

export const FEATURE = 'levels';
export const SEC = 0x46f14889;                                   // ScriptCharacterPhysique
export const PATH = ['$0x24d043f2', fl.key(SEC), '$0x45a134ec'];  // ScriptSaveBlock / the section / the per-character records
export const RECORD = { lucia: '$0x149f1b42', jason: '$0x6e3c5198' };
export const OWNER = { lucia: 'charlucia', jason: 'charjason' };
export const NAME = { lucia: 'Lucia', jason: 'Jason' };
export const ATTRS = ['muscle', 'cardio', 'focus'];
export const LEVEL = { muscle: '$0x2c4379f2', cardio: '$0x381bd0ae', focus: '$0xd3de8c6b' };
export const POINTS = { muscle: '$0x6d5fdcac', cardio: '$0xbbacaf36', focus: '$0x168792d9' };
export const PROGRESS = '$0x98a91935';                           // the body value: 4 x strength + weight
export const LEVEL_MAX = { muscle: 4, cardio: 3, focus: 3 };     // counted from 0: five strength levels, four of cardio and focus
// what Save Garage writes, per character: Jason's strength stops at 3
export const CHAR_MAX = { lucia: { ...LEVEL_MAX }, jason: { ...LEVEL_MAX, muscle: 3 } };
export const LABEL = { muscle: 'Strength', cardio: 'Cardio', focus: 'Focus' };
export const KEEP_COUNTS = ['cardio', 'focus', 'weight'];        // currentlevel = numlevelups - numleveldowns
export const WEIGHT_LEVEL = '$0x1f03ac22', WEIGHT_POINTS = '$0x08afad69';   // the weight level and its points
export const WEIGHT_MAX = 3;                                     // the highest weight level a game-written save holds
export let WEIGHT_OFFERED = true;                                // 1.53.0: written with the body; false refuses it
export function _set_weight_offered(v) { WEIGHT_OFFERED = v; }   // (Python sets L.WEIGHT_OFFERED; a module binding needs this)
// the sessions done toward the next level (0 to 2), set back to 0 by the game at a level-up
export const METER = { muscle: '$0x9e5680ec', cardio: '$0x62d12a89' };
// THE LOOK (1.54.0): PlayerCharacter's attribute slots the game works out from the body value, written with it
export const SLOT_MUSCLE = 29, SLOT_WEIGHT = 14;                 // slot 14 is BodyWeight by the game's own name
export const MUSCLE_LOOK = { lucia: [40, 60, 80, 90, 100], jason: [40, 60, 80, 100] };   // by strength (body value // 4)
export const WEIGHT_LOOK = [40, 60, 80, 100];                    // by weight (body value % 4)
const _INT = /^-?(?:0|[1-9][0-9]*)$/;
const fdiv = (a, b) => Math.floor(a / b), pmod = (a, b) => ((a % b) + b) % b;
const isDict = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

function _token(t, who, k) {
  let s, e;
  try {
    [s, e] = fl.walk(t, ...PATH, RECORD[who], k);
  } catch (err) {
    if (err instanceof fl.FeatureError || err instanceof RangeError || err instanceof TypeError) throw new fl.FeatureError('levels_layout');
    throw err;
  }
  if (!_INT.test(t.slice(s, e))) throw new fl.FeatureError('levels_layout');
  return [[s, e], Number(t.slice(s, e))];
}

// {character: {attribute: {level: [span, value], points: [span, value]}}}, strength also with progress, or levels_layout.
function _physique(t) {
  const out = {};
  for (const who of Object.keys(RECORD)) {
    out[who] = {};
    for (const a of ATTRS) out[who][a] = { level: _token(t, who, LEVEL[a]), points: _token(t, who, POINTS[a]) };
  }
  for (const who of Object.keys(RECORD)) {
    out[who].muscle.progress = _token(t, who, PROGRESS);
    for (const [a, k] of Object.entries(METER)) {    // optional: a record without it keeps the rest
      try { out[who][a].meter = _token(t, who, k); } catch (e) {
        if (!(e instanceof fl.FeatureError)) throw e;
        out[who][a].meter = null;
      }
    }
    try {                                             // the weight: optional, a save without it keeps the rest
      out[who].weight = { level: _token(t, who, WEIGHT_LEVEL), points: _token(t, who, WEIGHT_POINTS) };
    } catch (e) {
      if (!(e instanceof fl.FeatureError)) throw e;
      out[who].weight = null;
    }
  }
  return out;
}

// a stats value Python would see as an int (not a float), else null
function _int(st, base, qual, owner) {
  const r = st.row(base, qual, owner);
  if (!r || r.type === 'float') return null;
  return typeof r.value === 'boolean' ? Number(r.value) : typeof r.value === 'bigint' ? Number(r.value) : r.value;
}

// [Save, physique tokens, Stats] or levels_layout.
function _load(b) {
  const s = new fl.Save(b);
  let t;
  try { t = s.text(SEC); } catch (e) {
    if (e instanceof money.SaveError) throw new fl.FeatureError('levels_layout');   // no ScriptCharacterPhysique section
    throw e;
  }
  const ph = _physique(t);
  const st = new fl.Stats(s.text(fl.STATS));
  if (ATTRS.some((a) => Object.values(OWNER).some((o) => st.row('currentlevel', a, o) === null))) throw new fl.FeatureError('levels_layout');
  for (const who of Object.keys(RECORD)) {            // the weight only where the record and all three stats hold it
    if (ph[who].weight !== null && ['currentlevel', 'numlevelups', 'numleveldowns'].some((k) => _int(st, k, 'weight', OWNER[who]) === null)) {
      ph[who].weight = null;                          // any whole number is read: past WEIGHT_MAX it is out of range (repairable)
    }
  }
  return [s, ph, st];
}

// {character: Map(slot -> [span, value])} for the two attribute slots of THE LOOK in PlayerCharacter, for each character
// whose attributes are where and what growth.mjs expects; others are left out (written as before, without them).
function _looks(s) {
  const out = {};
  try {
    const t = s.text(growth.SEC);
    const [start] = fl.walk(t, ...growth.PATH);
    for (const [es] of fl.elements(t, start)) {
      const name = growth._hash(t, ...fl.member(t, es, growth.K_NAME));
      const who = Object.keys(RECORD).find((w) => fl.h(w) === name);
      if (who === undefined || who in out) continue;
      const [data, tokens] = fl.typed_values(t, fl.member(t, es, growth.K_ATTRS)[0]);
      if (data === null || tokens.length <= Math.max(SLOT_MUSCLE, SLOT_WEIGHT)) continue;
      const spans = []; let at = data[0];
      for (const tok of tokens) { spans.push([at, at + tok.length]); at += tok.length + 1; }
      if ([SLOT_MUSCLE, SLOT_WEIGHT].every((i) => _INT.test(tokens[i]))) {
        out[who] = new Map([SLOT_MUSCLE, SLOT_WEIGHT].map((i) => [i, [spans[i], Number(tokens[i])]]));
      }
    }
  } catch {
    return {};
  }
  return out;
}

// The attribute slots a game-written save holds for that strength and weight (THE LOOK).
export const _look_of = (who, strength, weight) => new Map([[SLOT_MUSCLE, MUSCLE_LOOK[who][strength]], [SLOT_WEIGHT, WEIGHT_LOOK[weight]]]);
export const _in_range = (v) => Math.min(Math.max(v, 0), WEIGHT_MAX);

// The body of a character whose record and stats hold the weight, or null: value, level, weight, pick, expected, look
// ({muscle, weight} slots, null where they can't be read), problems and needsRepair.
function _body(ph, st, who, look = null) {
  const w = ph[who].weight;
  if (w === null) return null;
  const o = OWNER[who];
  const lvl = ph[who].muscle.level[1], prog = ph[who].muscle.progress[1], raw = w.level[1];
  const [stat, ups, downs] = ['currentlevel', 'numlevelups', 'numleveldowns'].map((k) => _int(st, k, 'weight', o));
  const top = CHAR_MAX[who].muscle;
  const problems = [];
  if (lvl > top || (st.value('currentlevel', 'muscle', o) || 0) > top || fdiv(prog, 4) > top) problems.push('above_top');
  if (prog !== 4 * lvl + raw) problems.push('body_value');      // the body value doesn't hold the record's strength and weight
  if (!(raw >= 0 && raw <= WEIGHT_MAX) || !(stat >= 0 && stat <= WEIGHT_MAX)) problems.push('weight_range');
  if (stat !== raw || ups - downs !== stat) problems.push('weight_copies');   // the stats' weight differs from the record's
  if (ph[who].muscle.points[1] || w.points[1]) problems.push('points');        // 0 in every game-written save
  const pick = Math.min(lvl, top), weight = _in_range(raw);
  let shown = null;
  if (look) {
    shown = { muscle: look.get(SLOT_MUSCLE)[1], weight: look.get(SLOT_WEIGHT)[1] };
    const want = _look_of(who, pick, weight);
    if ([...want].some(([i, v]) => look.get(i)[1] !== v)) problems.push('look');   // the fat and muscle slots differ (THE LOOK)
  }
  return { value: prog, level: lvl, weight, pick, expected: 4 * pick + weight, look: shown, problems, needsRepair: problems.length > 0 };
}

// -> {feature, characters: [{key, name, levels: {muscle|cardio|focus: {value, stat, max, stuck, (muscle:) progress,
// progressConsistent}}, weight: {value, raw, stat, max, outOfRange, inShape, consistent, bodyShape} | null,
// body: {value, level, weight, pick, expected, look, problems, needsRepair} | null}], max, charMax, weightMax,
// weightOffered, problem, repair: the choice repair() applies | null, risk}
export function read(b) {
  let sv, ph, st, looks, problem;
  try {
    [sv, ph, st] = _load(b);
    looks = _looks(sv); problem = null;
  } catch (e) {
    if (!(e instanceof fl.FeatureError)) throw e;
    ph = null; st = null; looks = {}; problem = e.code;
  }
  const chars = [];
  for (const who of Object.keys(RECORD)) {
    const lv = {};
    let prog;
    if (!problem) {
      for (const a of ATTRS) lv[a] = { value: ph[who][a].level[1], stat: st.value('currentlevel', a, OWNER[who]), max: CHAR_MAX[who][a] };
      prog = ph[who].muscle.progress[1];
      Object.assign(lv.muscle, { progress: prog, progressConsistent: fdiv(prog, 4) === lv.muscle.value });
      for (const a of ATTRS) {                         // past what Save Garage writes: the repair takes it back
        const top = CHAR_MAX[who][a], x = lv[a];
        x.stuck = x.value > top || (x.stat || 0) > top || (a === 'muscle' && fdiv(prog, 4) > top);
      }
    }
    let weight = null, body = null;
    if (!problem && ph[who].weight !== null) {
      const wv = ph[who].weight.level[1];
      const stat = st.value('currentlevel', 'weight', OWNER[who]);
      const out = [wv, stat, pmod(prog, 4)].some((x) => !(x >= 0 && x <= WEIGHT_MAX));
      weight = { value: _in_range(wv), raw: wv, stat, max: WEIGHT_MAX, outOfRange: out,
        inShape: pmod(prog, 4), consistent: pmod(prog, 4) === wv, bodyShape: prog };
      body = _body(ph, st, who, looks[who] || null);
    }
    chars.push({ key: who, name: NAME[who], levels: lv, weight, body });
  }
  return { feature: FEATURE, characters: chars, max: LEVEL_MAX, charMax: CHAR_MAX, weightMax: WEIGHT_MAX,
    weightOffered: WEIGHT_OFFERED, problem, repair: _repair_choice(chars), risk: 'experimental' };
}

// The choice that takes every level past what Save Garage writes back to its top and repairs every body whose copies
// differ from a game-written save's (at the record's strength, at most the top), or null.
function _repair_choice(chars) {
  const out = {};
  for (const ch of chars) {
    const body = ch.body;
    for (const [a, x] of Object.entries(ch.levels)) {
      if (x.stuck && !(a === 'muscle' && body)) (out[ch.key] ??= {})[a] = CHAR_MAX[ch.key][a];
    }
    if (body && body.needsRepair) (out[ch.key] ??= {}).body = body.pick;
  }
  return Object.keys(out).length ? out : null;
}

// choice: {lucia: {muscle: 0-4, cardio: 0-3, focus: 0-3, body: 0-4, weight: 0-3}, jason: {muscle: 0-3, ...}}; any part
// may be left out. 'body' is the repair at that strength; with 'muscle' too, both must be the same level.
function _checked(choice) {
  if (!isDict(choice) || !Object.keys(choice).length || Object.keys(choice).some((k) => !(k in RECORD))) throw new fl.FeatureError('bad_request');
  const out = {};
  for (const [who, c] of Object.entries(choice)) {
    if (!isDict(c) || Object.keys(c).some((k) => !ATTRS.includes(k) && k !== 'weight' && k !== 'body')) throw new fl.FeatureError('bad_request');
    for (const [a, v] of Object.entries(c)) {
      if (typeof v !== 'number' || !Number.isInteger(v)) throw new fl.FeatureError('bad_request');
      if (a === 'weight' && !WEIGHT_OFFERED) throw new fl.FeatureError('weight_withdrawn');
      const top = a === 'weight' ? WEIGHT_MAX : CHAR_MAX[who][a === 'body' ? 'muscle' : a];
      if (!(v >= 0 && v <= top)) throw new fl.FeatureError('out_of_range');
      (out[who] ??= {})[a] = v;
    }
    if ('body' in c && 'muscle' in c && c.body !== c.muscle) throw new fl.FeatureError('bad_request');
  }
  return out;
}

// choice as _checked takes it -> [new Buffer, log]. Both copies of each chosen level are set; a level that already holds
// the chosen value in both is left alone, so applying the same choice again changes nothing. In a save whose record and
// stats hold the weight, strength ('muscle' or 'body') and the weight are written together, as a game-written save holds
// them: both strength copies, the weight in the record and the stats, the body value 4 x strength + weight, the points
// 0, and the slots of THE LOOK. A level that moves also has its sessions counter set to 0.
export function apply(b, choice) {
  const want = _checked(choice);
  const [s, ph, st] = _load(b);
  if (Object.entries(want).some(([who, c]) => ('body' in c || 'weight' in c) && ph[who].weight === null)) {
    throw new fl.FeatureError('levels_layout', "this save doesn't hold the weight where the game keeps it");
  }
  let t = s.text(SEC);
  const looks = _looks(s);
  const edits = [], log = [], lookEdits = [];
  const meter = (who, a) => {                         // a level moved: its sessions toward the next level start again
    const m = ph[who][a].meter;
    if (m !== null && m !== undefined && m[1]) edits.push([m[0], 0]);
  };
  for (const [who, c0] of Object.entries(want)) {
    const o = OWNER[who];
    const c = { ...c0 };
    if ('body' in c) { const v = c.body; delete c.body; c.muscle = v; }
    const w = ph[who].weight;
    if (w !== null && ('weight' in c || 'muscle' in c)) {
      // the body: every copy as a game-written save holds it
      const [span, now] = ph[who].muscle.level, [pspan, points] = ph[who].muscle.points;
      const [wspan, raw] = w.level, [wpspan, wpoints] = w.points;
      const [progSpan, prog] = ph[who].muscle.progress;
      const sv = 'muscle' in c ? c.muscle : Math.min(now, CHAR_MAX[who].muscle);
      const wv = 'weight' in c ? c.weight : _in_range(raw);
      const label = `Strength level (${NAME[who]})`, wlabel = `Weight level (${NAME[who]})`;
      const statNow = st.value('currentlevel', 'muscle', o), wstat = st.value('currentlevel', 'weight', o);
      const ups = _int(st, 'numlevelups', 'weight', o), downs = _int(st, 'numleveldowns', 'weight', o);
      if (now !== sv) { edits.push([span, sv]); meter(who, 'muscle'); }
      if (points) edits.push([pspan, 0]);
      if (raw !== wv) edits.push([wspan, wv]);
      if (wpoints) edits.push([wpspan, 0]);
      if (prog !== 4 * sv + wv) edits.push([progSpan, 4 * sv + wv]);
      st.set('currentlevel', 'muscle', sv, label, o);
      st.set('currentlevel', 'weight', wv, wlabel, o);
      if (ups - downs !== wv) st.set('numlevelups', 'weight', wv + downs, wlabel, o);
      // THE LOOK: the muscle and fat slots the game works out from the body value, as it holds them
      const moved = new Set();
      if (who in looks) {
        for (const [i, v] of _look_of(who, sv, wv)) {
          if (looks[who].get(i)[1] !== v) { lookEdits.push([looks[who].get(i)[0], v]); moved.add(i); }
        }
      }
      // each entry when its copies or its part of the body value move
      if (now !== sv || statNow !== sv || fdiv(prog, 4) !== sv || points || moved.has(SLOT_MUSCLE)) {
        log.push({ what: 'world', label, from: now + 1, to: sv + 1 });
      }
      if (raw !== wv || wstat !== wv || ups - downs !== wv || wpoints || pmod(prog, 4) !== wv || moved.has(SLOT_WEIGHT)) {
        log.push({ what: 'world', label: wlabel, from: raw + 1, to: wv + 1 });
      }
      delete c.muscle; delete c.weight;
    }
    for (const [a, v] of Object.entries(c)) {          // cardio, focus, and strength in a save without the weight
      const [span, now] = ph[who][a].level, [pspan, points] = ph[who][a].points;
      const label = `${LABEL[a]} level (${NAME[who]})`;
      const statNow = st.value('currentlevel', a, o);
      if (now !== v) {
        edits.push([span, v]);
        meter(who, a);
        if (points) edits.push([pspan, 0]);
      }
      let moved = false;
      if (a === 'muscle') {                            // no weight in this save: 4 x the level, as before
        const [progSpan, prog] = ph[who][a].progress;
        if (fdiv(prog, 4) !== v || pmod(prog, 4) > WEIGHT_MAX) { edits.push([progSpan, 4 * v]); moved = true; }
      }
      st.set('currentlevel', a, v, label, o);
      if (KEEP_COUNTS.includes(a)) {
        const ups = st.value('numlevelups', a, o), downs = st.value('numleveldowns', a, o);
        if (ups !== null && downs !== null && ups - downs !== v) st.set('numlevelups', a, v + downs, label, o);
      }
      if (now !== v || statNow !== v || moved) log.push({ what: 'world', label, from: now + 1, to: v + 1 });
    }
  }
  if (!log.length) return [b, []];
  const desc = (x, y) => y[0][0] - x[0][0] || y[0][1] - x[0][1] || y[1] - x[1];
  for (const [[vs, ve], v] of [...edits].sort(desc)) t = fl.splice(t, vs, ve, String(v));   // from the end
  JSON.parse(t);
  s.set_text(SEC, t);
  if (lookEdits.length) {
    let at = s.text(growth.SEC);
    for (const [[vs, ve], v] of [...lookEdits].sort(desc)) at = fl.splice(at, vs, ve, String(v));
    JSON.parse(at);
    s.set_text(growth.SEC, at);
  }
  const [txt] = st.apply();
  s.set_text(fl.STATS, txt);
  const out = s.build();
  const after = read(out);                            // read back: both copies hold the chosen levels, the body agrees
  if (after.problem) throw new fl.FeatureError('verify_failed');
  for (const ch of after.characters) {
    const c = { ...(want[ch.key] || {}) };
    if ('body' in c) { const v = c.body; delete c.body; c.muscle = v; }
    for (const [a, v] of Object.entries(c)) {
      if (a === 'weight') {
        if (!ch.weight || ch.weight.raw !== v || ch.weight.stat !== v) throw new fl.FeatureError('verify_failed');
        continue;
      }
      if (ch.levels[a].value !== v || ch.levels[a].stat !== v) throw new fl.FeatureError('verify_failed');
      if (a === 'muscle' && !ch.levels[a].progressConsistent) throw new fl.FeatureError('verify_failed');
    }
    if (('muscle' in c || 'weight' in c) && ch.body !== null) {
      const body = ch.body;
      if (body.needsRepair || body.value !== 4 * ch.levels.muscle.value + ch.weight.raw) throw new fl.FeatureError('verify_failed');
    }
  }
  return [out, log];
}

// -> [new Buffer, log]: read(b).repair applied. A save with nothing to repair comes back as it was, with an empty log.
export function repair(b) {
  const choice = read(b);
  if (choice.problem) throw new fl.FeatureError(choice.problem);
  return choice.repair ? apply(b, choice.repair) : [b, []];
}
