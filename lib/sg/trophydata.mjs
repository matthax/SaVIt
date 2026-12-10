// Port of NotHGM/save-garage engine/trophydata.py (GPL-3.0, with the additional terms in NOTICE): the GTA VI story-mode
// trophy list, and the save progress each one depends on.
//
// The Trophies tab lets a player set the in-save progress values that count toward a trophy to their done state, with
// edits that already exist (Completion checklist lines, the stunt counters, the map reveal). It does NOT unlock the PSN
// trophy and never touches trophy or PSN system data. A trophy that can't be set that way is listed with a short reason.
//
// back is how the trophy's progress is read and set:
//   ['line', key, need, unit]  one Completion checklist line (checklist.LINES); need is the trophy's own threshold for
//                              the progress readout (null = the whole line)
//   ['stunts', need]           mark every stunt group done (savedit_more.stunt_edits)
//   ['levels', attr, level]    both characters' level to the top (levels.mjs). Unused since 1.49.0: Personal Best is
//                              'gym', because levels.mjs stops Jason's strength at 3.
//   ['fog']                    reveal the whole map and mark every named region visited (fog.mjs)
//   null                       not settable here; reason holds why (REASONS)
// The 54 profile-wide awards (challenges.apply_awards) are set together, never per trophy; read() reports them in 'awards'.
import { createRequire } from 'node:module';
import { data } from './data.mjs';
import * as money from './money.mjs';

const _req = createRequire(import.meta.url);
const D = data('trophydata');
export const { PLATINUM, GOLD, SILVER, BRONZE } = D;
// Reasons a trophy can't be set from the save (the text for each lives in the UI)
export const REASONS = Object.freeze([...D.REASONS]);
export const GRADE_ORDER = Object.freeze({ ...D.GRADE_ORDER });

// A trophy: {id, name, grade, hidden, req, back, reason}
const Trophy = (id, name, grade, hidden, req, back, reason) => Object.freeze({ id, name, grade, hidden, req, back: back && Object.freeze(back), reason });
const _s = (id, name, grade, req, back, hidden = false) => Trophy(id, name, grade, hidden, req, back, null);   // settable
const _n = (id, name, grade, req, reason, hidden = false) => Trophy(id, name, grade, hidden, req, null, reason); // not settable
const H = true;

// The 55 launch trophies, in the game's list order. Settable ones (12) map to an existing edit; the rest give a reason.
export const TROPHIES = Object.freeze([
  _n('vice_got_a_price', 'Vice Got a Price!', PLATINUM, 'Earn every other trophy in the game.', 'platinum'),
  _n('just_like_paradise', 'Just Like Paradise', BRONZE, 'Finish the opening mission, Gone Fishing.', 'story', H),
  _n('paradise_lost', 'Paradise Lost', BRONZE, 'Finish Chapter 1 of the story.', 'story', H),
  _n('tits_ass_drug_money', 'T**s Ass Drug Money', BRONZE, 'Finish Chapter 2 of the story.', 'story', H),
  _n('vice_city_baby', 'Vice City, Baby!', BRONZE, 'Finish Chapter 3 of the story.', 'story', H),
  _n('top_of_the_world_ma', 'Top Of The World, Ma', BRONZE, 'Finish Chapter 4 of the story.', 'story', H),
  _n('you_gotta_know', 'You Gotta Know When to Get Off', GOLD, 'Finish the final story mission.', 'story', H),
  _n('trust', 'Trust', BRONZE, 'Finish the mission Breakfast Run.', 'story', H),
  _n('break_the_bank', 'Break the Bank', BRONZE, 'Finish The Cartel Heist.', 'story', H),
  _n('family_matters', 'Family Matters', BRONZE, "Finish the mission Child's Play.", 'story', H),
  _n('dwnfall', 'DWNFALL', BRONZE, 'Finish the mission Headliners.', 'story', H),
  _n('hi_jacked', 'Hi-Jacked', BRONZE, 'Finish the mission VCIA Takedown.', 'story', H),
  _n('snow_storm', 'Snow Storm', BRONZE, 'Finish the mission Operation Savage Glory.', 'story', H),
  _n('a_long_road', 'A Long Road', GOLD, 'Reach 100% completion.', 'hundred'),
  _s('cunning_stunts', 'Cunning Stunts', SILVER, 'Complete 250 unique stunts across Leonida.', ['stunts', 250]),
  _n('master_of_none', 'Master of None', BRONZE, 'Play one round of every activity type on the map.', 'oneoff'),
  _s('the_shootist', 'The Shootist', SILVER, 'Earn a gold medal at every shooting-range challenge.', ['line', 'shootingranges', null, 'count']),
  _s('top_fun', 'Top Fun', BRONZE, 'Win a drone race at each Top Fun venue.', ['line', 'drones', null, 'count']),
  _s('earn_cash_not_kudos', 'Earn Cash, Not Kudos', BRONZE, 'Win 20 different races.', ['line', 'races', 20, 'count']),
  _n('baited_my_tackle', 'Baited My Tackle', BRONZE, 'Beat Cal in his fishing challenge.', 'oneoff', H),
  _s('stick_fiddler', 'Stick Fiddler', BRONZE, 'Finish any one arcade game.', ['line', 'videogames', 1, 'count']),
  _n('road_to_rehabilitation', 'Road to Rehabilitation', BRONZE, "Finish Andy's last mission.", 'story', H),
  _n('this_was_no_boat_accident', 'This Was No Boat Accident', BRONZE, "Finish Kenton's last mission.", 'story', H),
  _n('the_lone_rider', 'The Lone Rider', BRONZE, "Finish Billy's last mission.", 'story', H),
  _n('strangers_and_freaks', 'Strangers & Freaks', SILVER, 'Finish eight stranger mission strands.', 'story'),
  _n('supply_and_demand', 'Supply & Demand', BRONZE, "Finish Randy's last mission.", 'story', H),
  _n('spin_on_this', 'Spin On This!', BRONZE, "Finish Tyrone's last mission.", 'story', H),
  _s('positive_mental_attitude', 'Positive Mental Attitude', BRONZE, 'Meditate at every meditation spot.', ['line', 'meditation', null, 'count']),
  _s('fair_game', 'Fair Game', BRONZE, 'Hunt a unique animal for Bret.', ['line', 'bret', 1, 'count']),
  // not 'line cardsets' since 1.50.0 (GitHub #121): the game counts a set only when a pickup completes it
  _n('dont_touch_my_deck', "Don't Touch My Deck", SILVER, 'Collect and complete three full card sets.', 'cards'),
  _n('you_wainker', 'You WAiNKer!', SILVER, 'Use the WAiNK app at 100 different spots.', 'waink'),
  _s('one_last_thing', 'One Last Thing', BRONZE, "Complete 50 of the map's challenges.", ['line', 'challenges', 50, 'count']),
  _n('hot_together', 'Hot Together', BRONZE, 'Reach 4 stars with your partner, then lose the cops together.', 'oneoff'),
  _n('retail_therapy', 'Retail Therapy', BRONZE, 'Chain three shop robberies without the wanted level dropping.', 'oneoff'),
  _s('whip_it_good', 'Whip It Good', BRONZE, 'Get in or scan 100 different vehicles.', ['line', 'vehicles', 100, 'count']),
  _n('gunslinger', 'Gunslinger', BRONZE, 'Line up five kills inside one Combat Focus.', 'oneoff'),
  _n('catch_me_if_you_can', 'Catch Me If You Can', BRONZE, 'Steal a departing passenger jet at the airport.', 'oneoff', H),
  _n('challenging_tank', 'Challenging Tank', BRONZE, 'Steal a Rhino tank and use it in combat.', 'oneoff', H),
  _n('sneakthief', 'Sneakthief', BRONZE, 'Clear a jewelry store with no alarms or witnesses.', 'oneoff'),
  _s('maximum_withdrawal', 'Maximum Withdrawal', SILVER, 'Crack five bank vaults and get away each time.', ['line', 'vaults', 5, 'count']),
  _n('a_classic_blitz_play', 'A Classic Blitz Play', BRONZE, 'Hit an armored truck and lose the pursuit.', 'oneoff'),
  _s('the_goodtime_state', 'The Goodtime State', BRONZE, 'Reveal every region of the map.', ['fog']),
  _n('pest_control', 'Pest Control', BRONZE, 'Hit one illegal operation for every gang.', 'gangs'),
  _n('in_the_beginning', 'In The Beginning…', BRONZE, 'Order a cocktail overlooking Ocean Beach.', 'oneoff', H),
  _n('capital_offense', 'Capital Offense', BRONZE, 'Drive a car through a showroom window.', 'oneoff', H),
  _n('lets_go_bowling', "Let's Go Bowling", BRONZE, 'Rob the Kolt & Associates bowling alley and escape.', 'oneoff', H),
  _n('personal_best', 'Personal Best', BRONZE, 'Max out Strength for both Jason and Lucia.', 'gym', H),
  _n('actions_speak_louder', 'Actions Speak Louder', BRONZE, 'Reach 500 actions that change your Criminal Profile.', 'mirror', H),
  _n('bad_luck_i_guess', 'Bad Luck, I Guess', BRONZE, 'Succeed at something on a second attempt.', 'oneoff', H),
  _n('the_truth_is_out_there', 'The Truth Is Out There', BRONZE, 'Find a strange event in Leonida.', 'oneoff', H),
  _n('ten_pin', 'Ten Pin', BRONZE, 'Take out a target with a melee drive-by.', 'oneoff', H),
  _s('dime_on_the_dollar', 'Dime on the Dollar', BRONZE, 'Launder $250,000 in Marked Bills through your contacts.', ['line', 'markedbills', 250000, 'dollars']),
  _n('treat_yo_self', 'Treat Yo Self', BRONZE, 'Spend $100,000 across the shops in the game.', 'money'),
  _n('little_boxes', 'Little Boxes', BRONZE, 'Buy every garage property on the map.', 'money'),
  _n('on_the_spot', 'On the Spot', BRONZE, 'Register ten vehicles through Scooter Bros.', 'oneoff'),
]);

// What the UI applies for a settable trophy -> {lines, stunts, fog, levels}, or null for one that can't be set
export function _plan(back) {
  if (!back) return null;
  if (back[0] === 'line') return { lines: [back[1]], stunts: false, fog: false, levels: null };
  if (back[0] === 'stunts') return { lines: [], stunts: true, fog: false, levels: null };
  if (back[0] === 'fog') return { lines: [], stunts: false, fog: true, levels: null };
  if (back[0] === 'levels') return { lines: [], stunts: false, fog: false, levels: { lucia: { [back[1]]: back[2] }, jason: { [back[1]]: back[2] } } };
  throw new Error(`unknown backing ${JSON.stringify(back)}`);
}

export const plan_for = (trophy) => _plan(trophy.back);

// Every checklist line key a settable trophy relies on
export function settable_line_keys() {
  return [...new Set(TROPHIES.filter((t) => t.back && t.back[0] === 'line').map((t) => t.back[1]))].sort();
}

// ---------------------------------------------------------------- reading a save's current state
const _num = (v) => typeof v === 'number' || typeof v === 'bigint' || typeof v === 'boolean';   // Python's isinstance(v, (int, float))
const _truthy = (v) => Boolean(v) && v !== 0n;

// [state, detail] for a line-backed trophy from a checklist line, or ['unknown', null] if the line is missing. need is
// the trophy's own threshold (null = the whole line). state: done / partial / none.
export function _line_state(ln, need) {
  if (!ln) return ['unknown', null];
  const value = ln.value ?? null, of = ln.of ?? null, pct = ln.percent ?? null;
  const full = need === null ? of : need;
  let done;
  if (need !== null && _num(value)) done = value >= need;
  else done = Boolean(ln.done) || (pct !== null && pct >= 100.0) || (_num(value) && _truthy(of) && value >= of);
  const started = (_num(value) && value > 0) || (pct !== null && pct > 0);
  const state = done ? 'done' : started ? 'partial' : 'none';
  return [state, { value: _num(value) ? value : null, of: full }];
}

// Every trophy with its current state in this save. Read only. The state of settable trophies comes from the Completion
// checklist, the stunt counter and the map (each read on its own, so one that can't be read leaves its trophies
// 'unknown'). -> {trophies: [{id, name, grade, hidden, req, settable, plan, reason, state, detail, tested}],
// summary: {total, settable, settableDone, byGrade}, overall, awards}
export function read(b) {
  let lines = {}, stunts = null, fogState = null, overall = null, lv = null, awards = null;
  try {
    const ck = _req('./checklist.mjs').read(b, null, false);
    lines = Object.fromEntries(ck.lines.map((l) => [l.key, l]));
    overall = ck.overall ?? null;
  } catch { /* the checklist can't be read: its trophies stay unknown */ }
  try {
    const sm = _req('./savedit_more.mjs');
    stunts = sm.stunts(sm.section(b, money.SEC_STAT));
  } catch { stunts = null; }
  try { fogState = _req('./fog.mjs').read(b); } catch { fogState = null; }
  try {
    lv = _req('./levels.mjs').read(b);
    if (lv.problem) lv = null;
  } catch { lv = null; }
  try { awards = _req('./challenges.mjs').read_awards(b); } catch { awards = null; }

  const out = [];
  for (const t of TROPHIES) {
    const row = { id: t.id, name: t.name, grade: t.grade, hidden: t.hidden, req: t.req, settable: t.back !== null,
      plan: _plan(t.back), reason: t.reason, state: null, detail: null, tested: t.back !== null && t.back[0] !== 'levels' };
    const kind = t.back ? t.back[0] : null;
    if (kind === 'line') {
      const [, key, need, unit] = t.back;
      [row.state, row.detail] = _line_state(lines[key], need);
      if (row.detail) row.detail.unit = unit;
    } else if (kind === 'stunts') {
      const need = t.back[1];
      if (stunts === null || stunts.uniqueTotal === null || stunts.uniqueTotal === undefined) {
        row.state = 'unknown';
      } else {
        const u = stunts.uniqueTotal;
        row.state = u >= need ? 'done' : u > 0 ? 'partial' : 'none';
        row.detail = { value: u, of: need, unit: 'count' };
      }
    } else if (kind === 'levels') {
      const [, attr, top] = t.back;
      const vals = lv ? lv.characters.map((c) => c.levels[attr].value) : [];
      if (vals.length !== 2) {
        row.state = 'unknown';
      } else {
        const got = vals.reduce((a, v) => a + Math.min(v, top), 0);
        row.state = Math.min(...vals) >= top ? 'done' : got > 0 ? 'partial' : 'none';
        row.detail = { value: got, of: 2 * top, unit: 'count' };
      }
    } else if (kind === 'fog') {
      if (!fogState) {
        row.state = 'unknown';
      } else {
        const regions = fogState.regions ?? null, total = fogState.mapTotal ?? null;
        // a whole map, as the game writes it, also has every named region marked visited (fog.mjs)
        const whole = regions !== null && Boolean(total) && regions >= total && !fogState.visitedMissing;
        row.state = whole ? 'done' : regions ? 'partial' : 'none';
        row.detail = { value: regions, of: total, unit: 'count' };
      }
    } else if (t.id === 'a_long_road' && overall !== null) {      // not settable, but show the figure the game reads
      const now = overall.stored ?? overall.computed ?? null;
      if (now !== null) {
        row.state = now >= 100.0 ? 'done' : now > 0 ? 'partial' : 'none';
        row.detail = { value: now, of: 100, unit: 'percent' };
      }
    }
    out.push(row);
  }
  const settable = out.filter((r) => r.settable);
  const byGrade = {};
  for (const g of [PLATINUM, GOLD, SILVER, BRONZE]) byGrade[g] = TROPHIES.filter((t) => t.grade === g).length;
  const summary = { total: out.length, settable: settable.length, settableDone: settable.filter((r) => r.state === 'done').length, byGrade };
  return { trophies: out, summary, overall, awards };
}
