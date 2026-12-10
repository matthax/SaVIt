// Port of NotHGM/save-garage engine/reapply.py (GPL-3.0, with the additional terms in NOTICE). Apply again: the
// Completion lines a save already reads as done where the same pick would still change the save. Nothing here writes
// a save.
//
// WHY
//   A save completed by an older version misses what later versions write for the same pick: the hoop map categories,
//   the activity menu unlocks and the stunt county counters, for example. The line's counter already reads full, so
//   the page showed it as done, with nothing to click to write the rest.
//
// HOW IT DECIDES
//   Not from the counter. For every checklist line that reads done (done, or 100 percent) and that the page can pick,
//   the pick the page sends for that line (choice()) goes through the part's own apply on the save as it is, alone.
//   The line is offered again only when that changes bytes; 'changes' is the number of log entries that apply wrote.
//   The 100% figure (checklist.apply, which the edit pipeline runs after any Completion part) is left out of the
//   check: a figure an older version stored a little differently would otherwise mark every line. A pick the part
//   refuses (a layout it doesn't know, for example) is left out: the page's own pick would be refused the same way.
//
//   The stunts line has no part of its own: its pick is the stat edits of stunt_edits for every stunt type already
//   fully done, plus those types' map categories (STUNT_DISCOVERY, discovery.apply with allow_stunt), as the page
//   sends them ('stuntDiscovery'). It counts as a change when either would change the save.
//
//   The race challenges, once every challenge reads gold in the stats, are picked at 'full' (with unverified_ok, as
//   the page sends an inferred line's 'full'): that only raises the medal the map reads. The shooting ranges' 'full'
//   (a verified line) writes each course's own medals in every range pool the game has made, so a save played on
//   since, with more pools, is offered it again.
//
//   Left out: lines with no pick on the page (the story, the experiments: Bret's decks, the scan targets, Kenton's
//   sets, the flamingos and playlists, optional tasks and gang operations) and a medal line below gold, which the page
//   already offers as "Raise to gold".
//
// WHAT IT RETURNS
//   check(b) -> {line key: {part: the Completion part (or 'stunts'), choice: the pick, changes: n}} for each line that
//   applying again would change. Applying a pick and checking again offers it no more: every part's apply is
//   idempotent.
import * as activities from './activities.mjs';
import * as activities2 from './activities2.mjs';
import * as challenges from './challenges.mjs';
import * as checklist from './checklist.mjs';
import * as collectibles from './collectibles2.mjs';
import * as compendium from './compendium.mjs';
import * as discovery from './discovery.mjs';
import * as fencing from './fencing.mjs';
import * as fl from './featurelib.mjs';
import * as gyms from './gyms.mjs';
import * as hoops from './hoops.mjs';
import * as money from './money.mjs';
import * as robberies from './robberies.mjs';
import * as savedit from './savedit_more.mjs';
import * as vehicles_compendium from './vehicles_compendium.mjs';

export const FEATURE = 'reapply';

// each checklist line the page picks, as the page picks it: [part, choice]
export const PICKS = {
  bankjobs: ['robberies', { lines: ['bankjobs'], vaults: 'large' }],
  paydayloans: ['robberies', { lines: ['paydayloans'], vaults: 'large' }],
  smashngrabs: ['robberies', { lines: ['smashngrabs'], vaults: 'large' }],
  stickups: ['robberies', { lines: ['stickups'], vaults: 'large' }],
  vaults: ['robberies', { lines: ['vaults'], vaults: 'large' }],
  narcotics: ['fencing', { lines: ['narcotics'], character: 'lucia' }],
  jewelry: ['fencing', { lines: ['jewelry'], character: 'lucia' }],
  markedbills: ['fencing', { lines: ['markedbills'], character: 'lucia' }],
  vehiclesfenced: ['fencing', { lines: ['vehicles'], character: 'lucia' }],
  cardsets: ['collectibles', { categories: ['cards'], card_items: 'skip', watch_items: 'skip' }],
  magazines: ['collectibles', { categories: ['magazines'], card_items: 'skip', watch_items: 'skip' }],
  styles: ['collectibles', { categories: ['watches'], card_items: 'skip', watch_items: 'skip' }],
  meditation: ['activities', { spots: 'all', character: 'lucia' }],
  hoops: ['hoops', { hoops: 'all', scored: true, county_counters: 'update' }],
  vehicles: ['vehicles', { count: 'min' }],
  challenges: ['challenges', { categories: 'all' }],
  animals: ['compendium', { groups: ['animals'] }],
  weapons: ['compendium', { groups: ['weapons'] }],
};
// the race challenges are an 'inferred' line, so the page's pick for them is the counter, which never raises the map's
// medal ints; once every challenge is gold in the stats, Apply again picks 'full' for them
export const MEDAL_INT_LINES = ['racechallenges'];
export const ACTIVITY_LINES = ['races', 'racechallenges', 'shootingranges', 'videogames', 'pool', 'minigolf', 'drones'];
// the part's apply, looked up when called (the modules import each other in cycles)
const APPLY = {
  compendium: (b, c) => compendium.apply(b, c), discovery: (b, c) => discovery.apply(b, c), challenges: (b, c) => challenges.apply(b, c),
  gyms: (b, c) => gyms.apply(b, c), activities: (b, c) => activities.apply(b, c), robberies: (b, c) => robberies.apply(b, c),
  fencing: (b, c) => fencing.apply(b, c), activities2: (b, c) => activities2.apply(b, c), hoops: (b, c) => hoops.apply(b, c),
  vehicles: (b, c) => vehicles_compendium.apply(b, c), collectibles: (b, c) => collectibles.apply(b, c),
};

// the page's canRaise: a medal line that reads done with courses below gold (offered as "Raise to gold")
function _can_raise(line) {
  const old_silver = (line.medals?.silver || 0) > 0 && (line.counter || 0) > (line.done || 0);
  return (line.belowGold || 0) > 0 && (line.counter || 0) >= (line.of || 0) && (line.confidence === 'verified' || old_silver);
}

// the page's pick for one activity line: 'full' on a verified, tested or experimental line (the experimental ones with
// unverified_ok, as the page sends them), else the counter
export function activity_choice(line) {
  const conf = line.confidence, full = ['verified', 'tested', 'experimental'].includes(conf);
  return { lines: [line.key], level: { [line.key]: full ? 'full' : 'counter' }, unverified_ok: conf === 'experimental' };
}

// [part, pick] for a checklist line the page picks, or null. act_lines: activities2.read().lines
export function choice(key, act_lines = null) {
  if (Object.prototype.hasOwnProperty.call(PICKS, key)) { const [part, c] = PICKS[key]; return [part, structuredClone(c)]; }
  if (ACTIVITY_LINES.includes(key)) {
    const line = (act_lines || []).find((x) => x.key === key);
    if (!line || _can_raise(line)) return null;
    if (MEDAL_INT_LINES.includes(key) && line.belowGold === 0 && (line.counter || 0) >= (line.of || 0)) {
      // every challenge at gold in the stats: 'full' then writes only what the stats don't hold, the medal the map reads
      return ['activities2', { lines: [key], level: { [key]: 'full' }, unverified_ok: true }];
    }
    return ['activities2', activity_choice(line)];
  }
  return null;
}

// how many log entries the part's apply writes on b, 0 when it changes nothing or refuses
function _changes(b, part, pick) {
  let nb, log;
  try { [nb, log] = APPLY[part](b, pick); } catch (e) {
    if (e instanceof money.SaveError || e instanceof TypeError || e instanceof RangeError) return 0;   // refused: the page's pick would be too
    throw e;
  }
  return nb !== b && !nb.equals(b) ? (log.length || 1) : 0;
}

// The stunt types fully done in this save, the page's pick for the stunts line, and how much applying it again changes:
// [[group ids], changes]. stunts: savedit_more.stunts() of this save, if read already.
export function stunts_choice(b, stunts = null) {
  const sec = savedit.section(b, fl.STATS);
  const groups = (stunts || savedit.stunts(sec)).groups;
  const ids = groups.filter((g) => g.count && g.done >= g.count).map((g) => g.id);
  if (!ids.length) return [[], 0];
  let n = savedit.stunt_edits(sec, ids).length;
  const cats = ids.flatMap((g) => (savedit.STUNT_DISCOVERY_IDS[g] || []).map((i) => savedit.STUNT_DISCOVERY[i]));
  n += _changes(b, 'discovery', { categories: cats, allow_stunt: true });
  return [ids, n];
}

// {line key: {part, choice, changes}}: the done checklist lines a pick would still change. parts: what was read for this
// save already ({checklist, activities2, stunts}), if at hand.
export function check(b, parts = null) {
  parts = parts || {};
  const ck = parts.checklist || checklist.read(b, null, false);
  let act = parts.activities2 ?? null;
  const out = {};
  for (const line of ck.lines || []) {
    const key = line.key;
    if (!(line.done || (line.percent || 0) >= 100)) continue;
    if (key === 'stunts') {
      const [ids, n] = stunts_choice(b, parts.stunts || null);
      if (n) out[key] = { part: 'stunts', choice: { groups: ids }, changes: n };
      continue;
    }
    if (ACTIVITY_LINES.includes(key) && act === null) {
      try { act = activities2.read(b); } catch { act = { lines: [] }; }   // a save whose activities can't be read: the page can't pick them either
    }
    const c = choice(key, act?.lines);
    if (!c) continue;
    const n = _changes(b, ...c);
    if (n) out[key] = { part: c[0], choice: c[1], changes: n };
  }
  return out;
}
