// Port of NotHGM/save-garage engine/fencing.py (GPL-3.0, with the additional terms in NOTICE): the four fencing lines
// of the 100% checklist (NARCOTICS / JEWELRY / MARKED BILLS / VEHICLES FENCED). apply() records one fence sale per
// unfinished line worth exactly what is missing, moving every earnings row a real drop-off moves:
// lifetimemoneyearned.<category> and .soldfence for story000, the character and the fence; lifetimemoneyearned and
// .buckme for story000 and the character; fenced.vehicle for vehicles; then totalprogressmade.<category>, the overall
// figure and challenge trackers that mirror a moved story000 row. No money is added and no goods leave the inventory.
import * as challenges from './challenges.mjs';
import * as checklist from './checklist.mjs';
import * as fl from './featurelib.mjs';

export const FEATURE = 'fencing';
export const LME = 'lifetimemoneyearned';
export const TP = 'totalprogressmade';
export const ST = 'story000';
export const CHARACTERS = { lucia: 'charlucia', jason: 'charjason' };
// key: [qualifier, total, label]
export const LINES = {
  narcotics: ['solddrugs', 100000, 'NARCOTICS FENCED'],
  jewelry: ['soldjewelry', 100000, 'JEWELRY FENCED'],
  markedbills: ['soldcash', 250000, 'MARKED BILLS FENCED'],
  vehicles: ['soldvehicles', 200000, 'VEHICLES FENCED'],
};
export const LINE_ORDER = ['narcotics', 'jewelry', 'markedbills', 'vehicles'];
export const FENCES = { brian: 'Brian', donnie: 'Donnie', dunk: 'Dunk', moses: 'Moses', pilotpete: 'Pilot Pete',
  randy: 'Randy', raul: 'Raul', tyrone: 'Tyrone', yasmani: 'Yasmani' };
// Contacts who buy each category: seen buying it in the saves, or named for it in the game text.
export const BUYERS = {
  narcotics: ['tyrone', 'yasmani', 'dunk', 'brian', 'donnie'],
  jewelry: ['yasmani', 'dunk', 'brian', 'donnie', 'tyrone'],       // Tyrone: $120 in the 100% save's genuine sales
  markedbills: ['yasmani', 'tyrone', 'brian', 'donnie'],
  vehicles: ['randy', 'moses'],
};
// Categories that can be sold outside the fence contacts, so the contacts add up to at most story000 (Pay 'n' Spray).
export const UNFENCED = new Set(['vehicles']);
export const STORY_H = fl.joaat(ST);

const pycap = (x) => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase();

// The contact who already bought the most of this category (ties and all-zero: first in BUYERS).
export function _default_fence(st, key) {
  const q = LINES[key][0];
  let best = null;
  for (const f of BUYERS[key]) {
    const v = st.value(LME, q, f) || 0;
    if (best === null || v > best[1]) best = [f, v];
  }
  return best[0];
}

// [[record, score_start, score_end, key]] of incomplete challenge scores fed by story000 rows in sources (a Map keyed
// `${base hash},${qualifier hash or 0}`)
export function _trackers(t, sources) {
  const out = [];
  for (const r of challenges._records(t)) {
    if (r.done) continue;
    for (const [a, z, [bb, ii, oo]] of challenges._scores(t, ...r.param)) {
      const k = `${bb},${ii}`;
      if (oo === STORY_H && sources.has(k)) out.push([r, a, z, k]);
    }
  }
  return out;
}

const skey = (base, qual) => `${fl.joaat(base)},${qual ? fl.joaat(qual) : 0}`;

// story000 rows a sale moves: Map `${base hash},${qualifier hash or 0}` -> readable name
export function _sources() {
  const src = new Map(Object.values(LINES).map(([q]) => [skey(LME, q), q]));
  src.set(skey(LME, 'soldfence'), 'soldfence');
  src.set(skey(LME, 0), 'lifetimemoneyearned');
  src.set(skey(LME, 'buckme'), 'buckme');
  src.set(skey('fenced', 'vehicle'), 'fenced.vehicle');
  return src;
}

const sum = (xs) => xs.reduce((a, x) => a + x, 0);

export function read(b) {
  const s = new fl.Save(b);
  const st = new fl.Stats(s.text(fl.STATS));
  const lines = [];
  for (const key of LINE_ORDER) {
    const [q, total, label] = LINES[key];
    const v = st.value(LME, q);
    const chars = Object.fromEntries(Object.entries(CHARACTERS).map(([c, o]) => [c, st.value(LME, q, o)]));
    const fences = Object.fromEntries(Object.keys(FENCES).map((f) => [f, st.value(LME, q, f)]));
    const pct = st.value(TP, q);
    const byFence = Object.values(fences).includes(null) || v === null ? null : sum(Object.values(fences));
    let fencesOk;
    if (byFence === null) fencesOk = false;
    else if (UNFENCED.has(key)) fencesOk = byFence <= v;
    else fencesOk = byFence === v;
    lines.push({ key, label, value: v, of: total, missing: v === null ? null : Math.max(0, total - v),
      percent: pct, percentConsistent: pct === null || v === null ? null : Math.abs(pct - fl.pct32(v, total)) <= 2e-6,
      byCharacter: chars, byFence: Object.fromEntries(Object.entries(fences).filter(([, x]) => x)),
      charactersConsistent: !Object.values(chars).includes(null) && v === sum(Object.values(chars)),
      fencesConsistent: fencesOk,
      notByFence: byFence === null ? null : v - byFence,
      defaultFence: _default_fence(st, key), buyers: [...BUYERS[key]],
      done: v !== null && v >= total });
  }
  const fenceTotal = st.value(LME, 'soldfence');
  const t = s.text(challenges.SEC);
  const src = _sources();
  const trackers = _trackers(t, src).map(([r, a, z, k]) => ({ challenge: fl.hexid(r.id), set: fl.hexid(r.set), row: src.get(k), score: t.slice(a, z) }));
  return {
    feature: FEATURE, lines,
    soldfence: { value: fenceTotal, consistent: fenceTotal === sum(lines.map((x) => x.value || 0)) },
    earned: { total: st.value(LME, 0), lucia: st.value(LME, 0, 'charlucia'), jason: st.value(LME, 0, 'charjason'),
      buckme: st.value(LME, 'buckme'), buckmeLucia: st.value(LME, 'buckme', 'charlucia'),
      buckmeJason: st.value(LME, 'buckme', 'charjason') },
    vehiclesFencedCount: st.value('fenced', 'vehicle'), trackers,
    overall: st.value(...checklist.OVERALL),
    possible: lines.filter((x) => !x.done).map((x) => x.key),
    risk: 'medium-low',
    notes: ['Records one fence sale per unfinished line, worth exactly what is missing, with every earnings total that a real '
      + 'sale moves (category, Total Earned, Money Earned, BuckMe Earned, the fence and the character).',
    'No money is added and no goods leave the inventory; use the money editor if you want the proceeds.',
    'The fence defaults to the contact who already bought most of that category.'],
  };
}

// choice: {lines: 'all' | [keys], character: 'lucia' | 'jason', fences: {line key: contact}} -> [new Buffer, log].
// Each chosen line below its total gets one sale worth exactly what is missing; lines already complete are left alone.
export function apply(b, choice = null) {
  choice = choice || {};
  let keys = choice.lines ?? 'all';
  if (keys === 'all') keys = [...LINE_ORDER];
  else if (typeof keys === 'string' || keys === null || typeof keys[Symbol.iterator] !== 'function' || [...keys].some((k) => !LINE_ORDER.includes(k))) {
    throw new fl.FeatureError('unknown_line');
  }
  keys = [...keys];
  const char = choice.character ?? 'lucia';
  if (!Object.hasOwn(CHARACTERS, char)) throw new fl.FeatureError('bad_request');
  const fences = choice.fences || {};
  if (typeof fences !== 'object' || Array.isArray(fences) || Object.keys(fences).some((k) => !LINE_ORDER.includes(k))) throw new fl.FeatureError('bad_request');
  const st = new fl.Stats(new fl.Save(b).text(fl.STATS));
  const sales = [];
  for (const key of LINE_ORDER) {
    if (!keys.includes(key)) continue;
    const [q, total] = LINES[key];
    const cur = st.value(LME, q);
    if (cur === null) throw new fl.FeatureError('layout_changed');
    if (cur < total) sales.push([key, total - cur, char, fences[key] || _default_fence(st, key)]);
  }
  return apply_sales(b, sales);
}

// Record explicit sales [[line key, dollars, 'lucia' | 'jason', contact]] the way the game records a drop-off (also
// used by the tests to replay the game's own sales) -> [new Buffer, log].
export function apply_sales(b, sales) {
  if (!sales || !sales.length) return [b, []];
  const s = new fl.Save(b);
  const st = new fl.Stats(s.text(fl.STATS));
  const delta = new Map(), log = [];          // JSON [base, qual, owner] -> [base, qual, owner, n]
  const add = (base, qual, own, n) => {
    const k = JSON.stringify([base, qual, own]);
    if (!delta.has(k)) delta.set(k, [base, qual, own, 0]);
    delta.get(k)[3] += n;
  };
  for (const [key, d, char, fence] of sales) {
    if (!Object.hasOwn(LINES, key) || !Object.hasOwn(CHARACTERS, char)) throw new fl.FeatureError('bad_request');
    if (!BUYERS[key].includes(fence)) throw new fl.FeatureError('unknown_fence');
    if (typeof d !== 'number' || !Number.isInteger(d) || d <= 0) throw new fl.FeatureError('bad_value');
    const [q, , label] = LINES[key];
    const owner = CHARACTERS[char];
    for (const own of [ST, owner, fence]) {
      add(LME, q, own, d);
      add(LME, 'soldfence', own, d);
    }
    for (const own of [ST, owner]) {
      add(LME, 0, own, d);
      add(LME, 'buckme', own, d);
    }
    if (key === 'vehicles') {
      add('fenced', 'vehicle', ST, 1);
      add('fenced', 'vehicle', fence, 1);
    }
    log.push({ what: 'sale', line: key, label, amount: d, fence, character: char });
  }
  const olds = new Map();
  for (const [k, [base, qual, own, n]] of delta) {
    const cur = st.value(base, qual, own);
    if (cur === null) throw new fl.FeatureError('layout_changed');
    olds.set(k, cur);
    st.set(base, qual, cur + n, `${base}.${qual || '-'}/${own}`, own);
  }
  for (const key of new Set(sales.map((x) => x[0]))) {
    const [q, total, label] = LINES[key];
    if (st.row(TP, q) === null) throw new fl.FeatureError('layout_changed');
    st.set(TP, q, fl.pct32(st.value(LME, q), total), `${pycap(label)}, part of 100% completion`);
  }
  checklist.refresh_overall(st);
  // tracker mirrors (story000 rows only), applied from the end of the text backwards
  let t = s.text(challenges.SEC);
  const src = _sources();
  const changed = new Map();
  for (const [k, [base, qual, own, n]] of delta) {
    if (own === ST) changed.set(skey(base, qual), [olds.get(k), olds.get(k) + n]);
  }
  const edits = [];
  for (const [r, a, z, k] of _trackers(t, src)) {
    if (!changed.has(k)) continue;
    const [old, nw] = changed.get(k);
    if (t.slice(a, z) !== String(old)) {
      log.push({ what: 'tracker_kept', challenge: fl.hexid(r.id), score: t.slice(a, z), counter: old });
      continue;
    }
    edits.push([a, z, String(nw)]);
    log.push({ what: 'tracker_score', challenge: fl.hexid(r.id), set: fl.hexid(r.set), row: src.get(k), from: old, to: nw });
  }
  if (edits.length) {
    for (const [a, z, tok] of edits.sort((x, y) => y[0] - x[0])) t = t.slice(0, a) + tok + t.slice(z);
    s.set_text(challenges.SEC, t);
  }
  const [txt, slog] = st.apply();
  s.set_text(fl.STATS, txt);
  return [s.build(), log.concat(slog)];
}
