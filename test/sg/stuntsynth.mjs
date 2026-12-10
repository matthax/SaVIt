// A stats section with every stunt's rows, for the stunt tests (from NotHGM/save-garage tests/test_stunt_counties.py,
// GPL-3.0, with the additional terms in NOTICE). Nothing here comes from a real save.
import * as cd from '../../lib/sg/completiondata.mjs';
import * as synth from './synth.mjs';

export const ST = 'story000';
export const COUNTIES = ['vicedale', 'mariana', 'leonard', 'lummox', 'kelly'];
export const BEST_RUN = ['farthestdist', 'fastestspeed', 'maxairtime', 'mostheightgained', 'activity_distance_in'];

// the stats section text with every stunt's rows (the first jumps_done jumps done) and the stunt counters at 0
export function stats(jumps_done = 0) {
  const rows = [], base = new Set(cd.BASE_JUMPS);
  [...cd.STUNT_JUMPS, ...cd.BASE_JUMPS, ...cd.BRIDGES_AND_KNIFE_FLIGHTS].forEach((h, i) => {
    const done = i < jumps_done;
    rows.push(['bool', 'found', h, ST, done], ['int32', 'completionstate', h, ST, done ? 1 : 0], ['int32', 'numtimescompleted', h, ST, done ? 1 : 0]);
    for (const f of BEST_RUN) rows.push(['float', f, h, ST, 0.0]);
    if (base.has(h)) rows.push(['bool', 'partimecompleted', h, ST, false]);
  });
  for (const q of ['stuntjumps', 'basejumps', 'underthebridge', 'knifeflights', 'totalstunts']) {
    rows.push(['int32', 'uniquestuntscompleted', q, ST, 0], ['int32', 'numfound', q, ST, 0], ['int32', 'stuntscompleted', q, ST, 0]);
  }
  rows.push(['int32', 'stuntjumpchallengescompleted', 'stuntjumps', ST, 0], ['int32', 'partimescompleted', 'basejumps', ST, 0],
    ['float', 'totalprogressmade', 'totalstunts', ST, 0.0]);
  for (const c of COUNTIES) {
    rows.push(['int32', 'uniquestuntscompleted', `stuntjump${c}countylocations`, ST, 0], ['int32', 'stuntjumpchallengescompleted', `stuntjump${c}countylocations`, ST, 0],
      ['int32', 'uniquestuntscompleted', `underthebridge${c}countylocations`, ST, 0]);
  }
  return synth.stats_section(rows);
}
export const EMPTY = stats();
