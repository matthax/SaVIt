// Port of NotHGM/save-garage engine/activities.py (GPL-3.0, with the additional terms in NOTICE): meditation spots.
// Each of the 18 spots is a stats row a74bee3d.<spot>/story000 (bool). apply() marks spots done, raises
// uniquemeditations, totalmeditations and the character's totalmeditations by the number marked, sets
// totalprogressmade.uniquemeditations (n / 15) and the overall figure, and moves incomplete challenge trackers whose
// score mirrors one of the two story counters (section 3000010d).
import * as challenges from './challenges.mjs';
import * as checklist from './checklist.mjs';
import * as fl from './featurelib.mjs';

export const FEATURE = 'activities';
export const SPOT_BASE = 0xa74bee3d;
export const SPOTS = [0x2eeb9ddd, 0x4e7cb866, 0x555feac5, 0x64a7f37a, 0x67c08f86, 0x7c6a1448, 0x8335543e, 0x8c9bb4ab, 0x9132e266,
  0xa0cfdd13, 0xa3088621, 0xaaacf0cd, 0xb448a8a1, 0xba2d8fce, 0xc37fa272, 0xc7a54f5a, 0xe7db6b29, 0xea10142f];
export const FOR_100 = 15;
export const UNIQUE = ['uniquemeditations', 0];
export const TOTAL = 'totalmeditations';
export const PCT = ['totalprogressmade', 'uniquemeditations'];
export const CHARACTERS = { lucia: 'charlucia', jason: 'charjason' };
export const ST = fl.joaat('story000');
export const MIRRORED = new Map([[fl.joaat(TOTAL), TOTAL], [fl.joaat(UNIQUE[0]), UNIQUE[0]]]);   // tracker sources (base, no qualifier, story000)

// [[record, score_start, score_end, counter name]] of incomplete challenge trackers fed by the meditation counters
export function _trackers(t) {
  const out = [];
  for (const r of challenges._records(t)) {
    if (r.done) continue;
    for (const [a, z, [bb, ii, oo]] of challenges._scores(t, ...r.param)) {
      if (MIRRORED.has(bb) && ii === 0 && oo === ST) out.push([r, a, z, MIRRORED.get(bb)]);
    }
  }
  return out;
}

export function read(b) {
  const s = new fl.Save(b);
  const st = new fl.Stats(s.text(fl.STATS));
  const spots = SPOTS.map((hh, i) => {
    const row = st.row(SPOT_BASE, hh);
    return { id: fl.hexid(hh), n: i + 1, label: `Meditation spot ${i + 1}`, present: row !== null, done: Boolean(row && row.value) };
  });
  const done = spots.filter((x) => x.done).length;
  const unique = st.value(...UNIQUE);
  const t = s.text(challenges.SEC);
  const trackers = _trackers(t).map(([r, a, z, name]) => ({ challenge: fl.hexid(r.id), set: fl.hexid(r.set), counter: name, score: t.slice(a, z) }));
  const counters = { unique, total: st.value(TOTAL), lucia: st.value(TOTAL, 0, 'charlucia'),
    jason: st.value(TOTAL, 0, 'charjason'), withPartner: st.value(TOTAL, 0, 'withpartner') };
  counters.consistent = unique === done;
  const pct = st.value(...PCT);
  return {
    feature: FEATURE,
    meditation: { spots, done, total: SPOTS.length, for100: FOR_100, counters,
      percent: pct, percentConsistent: pct !== null && unique !== null && Math.abs(pct - fl.pct32(unique, FOR_100)) <= 2e-6, trackers },
    checklist: { label: 'MEDITATION SPOTS COMPLETED', value: unique, of: FOR_100 },
    overall: st.value(...checklist.OVERALL),
    possible: spots.filter((x) => x.present && !x.done).map((x) => x.id),
    risk: 'low-medium',
    notes: ['Marks meditation spots completed the way the game records a meditation, with the spot count, the meditation '
      + 'counters, the 100% row and the overall figure in step.',
    '18 spots exist and 15 are needed; all 18 are marked by default.',
    'Meditation rewards (focus training) are not given.'],
  };
}

const idOf = (x) => (typeof x === 'number' ? fl.h(x) : fl.h(x.toLowerCase().startsWith('0x') ? '0x' + x.slice(2) : '0x' + x));
const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase();

// choice: {spots: 'all' | [hex ids], character: 'lucia' | 'jason'} -> [new Buffer, log]
export function apply(b, choice = null) {
  choice = choice || {};
  const want = choice.spots ?? 'all';
  let ids;
  if (want === 'all') ids = [...SPOTS];
  else {
    if (typeof want === 'string' || want === null || typeof want[Symbol.iterator] !== 'function') throw new fl.FeatureError('bad_request');
    ids = [];
    for (const x of want) {
      const hh = idOf(x);
      if (!SPOTS.includes(hh)) throw new fl.FeatureError('unknown_spot');
      ids.push(hh);
    }
  }
  const char = choice.character ?? 'lucia';
  if (!Object.hasOwn(CHARACTERS, char)) throw new fl.FeatureError('bad_request');
  const s = new fl.Save(b);
  const st = new fl.Stats(s.text(fl.STATS));
  const nw = [];
  for (const hh of new Set(ids)) {
    const row = st.row(SPOT_BASE, hh);
    if (row === null) throw new fl.FeatureError('layout_changed');
    if (!row.value) nw.push(hh);
  }
  if (!nw.length) return [b, []];
  const n = nw.length;
  for (const hh of nw) st.set(SPOT_BASE, hh, true, `Meditation spot ${fl.hexid(hh)} completed`);
  const olds = {};
  const labels = { unique: 'Meditation spots completed', total: 'Meditations', character: `Solo meditations (${cap(char)})` };
  for (const [name, [base, qual, owner]] of [['unique', [...UNIQUE, 'story000']], ['total', [TOTAL, 0, 'story000']],
    ['character', [TOTAL, 0, CHARACTERS[char]]]]) {
    const cur = st.value(base, qual, owner);
    if (cur === null) throw new fl.FeatureError('layout_changed');
    olds[name] = cur;
    st.set(base, qual, cur + n, labels[name], owner);
  }
  st.set(PCT[0], PCT[1], fl.pct32(olds.unique + n, FOR_100), 'Meditation spots, part of 100% completion');
  checklist.refresh_overall(st);
  const log = nw.map((hh) => ({ what: 'meditation_spot', spot: fl.hexid(hh) }));
  // tracker mirrors in the challenges section (scores equal to the old counter follow it)
  let t = s.text(challenges.SEC);
  const newval = { [TOTAL]: [olds.total, olds.total + n], [UNIQUE[0]]: [olds.unique, olds.unique + n] };
  const edits = [];
  for (const [r, a, z, name] of _trackers(t)) {
    const [old, nv] = newval[name];
    if (t.slice(a, z) !== String(old)) {
      log.push({ what: 'tracker_kept', challenge: fl.hexid(r.id), score: t.slice(a, z), counter: old });
      continue;
    }
    edits.push([a, z, String(nv)]);
    log.push({ what: 'tracker_score', challenge: fl.hexid(r.id), set: fl.hexid(r.set), from: old, to: nv });
  }
  if (edits.length) {
    for (const [a, z, tok] of edits.sort((x, y) => y[0] - x[0])) t = t.slice(0, a) + tok + t.slice(z);
    s.set_text(challenges.SEC, t);
  }
  const [txt, slog] = st.apply();
  s.set_text(fl.STATS, txt);
  return [s.build(), log.concat(slog)];
}
