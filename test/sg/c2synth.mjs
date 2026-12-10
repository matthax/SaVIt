// Synthetic saves for the collectibles2 tests: the two keyed tables of section e4fcc5fa with every key the module
// reads, the save-time section and the stats rows. Port of NotHGM/save-garage tests/test_collectibles2_kenton.py
// (tables, save) and the helpers of tests/test_collectibles_155.py. Nothing here comes from a real save.
import * as checklist from '../../lib/sg/checklist.mjs';
import * as K from '../../lib/sg/collectibles2.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as gangs from '../../lib/sg/gangs.mjs';
import { dumps } from '../../lib/sg/py.mjs';
import * as synth from './synth.mjs';

export const ST = 'story000';
export const SAVE_TIME = 1796000000;

const getE = (m, k, dflt) => (m instanceof Map ? (m.has(k) ? m.get(k) : dflt) : (m && k in m ? m[k] : dflt));

// The two tables with every key the module reads; unique/infinite: Map key -> entry to set
export function tables(unique = null, infinite = null) {
  const u = [...K.HOOPS, ...K.FLAMINGOS.values(), ...K.AHOL, ...K.MAGAZINES.values(), ...K.MAGAZINE_UNNAMED.values(),
    ...K.BOOKSWAPS.values(), ...Object.values(K.WATCHES), ...K.MAGSTYLES.values(), ...K.WYMAN.values(),
    ...K.SCAN146, ...K.KENTON_TREASURES, ...K.WYMAN_SHELLS_ALL];
  for (let i = 0, n = K.N_ENTRIES.U - u.length; i < n; i++) u.push(0x10000000 + i);
  const i = [...K.CARDS, ...K.DOUBLOONS_OCIO, ...K.GOLD_DOUBLOONS, ...K.INF303];
  while (i.length < K.N_ENTRIES.I) i.push(K.INF303[268]);              // the game lists one key twice
  const ue = u.map((k) => getE(unique, k, [0, 0]));
  const ie = i.map((k) => getE(infinite, k, [0, 0, 0, 0]));
  const col = (kind, vals) => ({ $content: kind, $data: vals });
  return { [K.K_U]: { [K.K_KEYS]: col('int_array', u), [K.K_TIME]: col('int64_array', ue.map((e) => e[0])),
    [K.K_FLAGS]: col('char_array', ue.map((e) => e[1])) },
  [K.K_I]: { [K.K_KEYS]: col('int_array', i), [K.K_TIME]: col('int64_array', ie.map((e) => e[0])),
    [K.K_FLAGS]: col('char_array', ie.map((e) => e[1])), [K.K_COUNT]: col('int_array', ie.map((e) => e[2])),
    [K.K_TURNED]: col('int_array', ie.map((e) => e[3])) } };
}

export function save({ sets = 0, kenton_pct = 0.0, unique = null, infinite = null, story_pct = 0.0, extra_rows = [] } = {}) {
  const spawn = dumps({ [K.SCRIPT_BLOCK]: { $0xec2a7ce9: { $0x45a134ec: { $0xdee94c27: { $0xebeb1c7f: SAVE_TIME } } } } });
  let rows = [['collectiblesetscompleted', sets], [0x3207163f, 0], ['collectiblecards', 0], ['collectibles', 0]]
    .map(([q, v]) => ['int32', 'numcollected', q, ST, v]);
  rows = rows.concat(['soldsportscards', 'soldkentontreasures'].map((q) => ['int32', 'lifetimemoneyearned', q, ST, 0]));
  rows = rows.concat(checklist.LINES.map((ln) => ['float', 'totalprogressmade', ln.qual, ST,
    ln.key === 'kenton' ? kenton_pct : ln.key === 'story' ? story_pct : 0.0]));
  rows = rows.concat([['float', 'totalprogressmade', 0, ST, 0.0]], extra_rows);
  return synth.container([[K.SEC, synth.code_section(K.SEC, tables(unique, infinite))], [K.SPAWN, spawn],
    [fl.STATS, synth.stats_section(rows)]]);
}

export const cat = (b, key) => K.read(b).categories.find((c) => c.key === key);

export const RETURNED = new Map(K.KENTON_TREASURES.map((k, n) => [k, [1795601973 + n, K.RETURNED]]));
export const OCIO = new Map(K.DOUBLOONS_OCIO.map((k, n) => [k, n < 3 ? [1795600000, 5, 3, 0] : [1795600100, 5, 1, 0]]));

// ---- test_collectibles_155 helpers
export const SWEEP = 1795833171;                       // one timestamp on many entries: a bulk edit's
export const GIVE = { categories: ['cards'], card_items: 'give', card_character: 'lucia' };

export function entries(b, table, keys) {
  const tabs = K._tables(new fl.Save(b).text(K.SEC));
  return keys.map((k) => K._entry(tabs, table, tabs[table].pos.get(k)[0]));
}
export const stat = (b, base, qual) => synth.stats_of(b).value(base, qual);

// Stats rows of a hideout whose watch slot is taken (gangs: 0e3a164e under a slot labelled with a watch)
export const taken_rows = (owners) => [
  ...owners.map((o) => ['bool', gangs.B_SLOT_TAKEN, gangs.SLOTS[0], o, true]),
  ...owners.map((o) => ['int32', gangs.B_SLOT_ITEM, gangs.SLOTS[0], o, 0x6a3946ae])];

// keys found with a timestamp a bulk edit shared (padded with flamingos so SWEEP_MIN is passed)
export function swept(keys, extra = 40) {
  const pad = [...K.FLAMINGOS.values()].slice(0, extra);
  return new Map([...keys, ...pad].map((k) => [k, [SWEEP, K.DONE]]));
}
export const merge = (...ms) => new Map(ms.flatMap((m) => [...m]));
