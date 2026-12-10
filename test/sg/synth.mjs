// Small synthetic saves for the lib/sg tests: a JSAV container and a stats section built from rows. Port of
// NotHGM/save-garage tests/synth.py. Nothing here comes from a real save.
import * as fl from '../../lib/sg/featurelib.mjs';
import * as savedit from '../../lib/sg/savedit.mjs';
import { dumps, fmt6 } from '../../lib/sg/py.mjs';

export const GROUP_KEYS = { int32: '$0x085ee24c', float: '$0x0d49085d', bool: '$0x77096582', u8: '$0x456ae73c',
  int16: '$0xa17a2c2b', u32: '$0x40ee3695', int64: '$0x97232209' };

// JSAV Buffer from [[section hash, section text (latin1 string)]], in that order, padded to 16 bytes
export function container(sections) {
  const head = Buffer.alloc(16 + 20 * sections.length);
  head.write('JSAV', 0, 'latin1'); head.writeUInt32LE(3, 4); head.writeUInt32LE(sections.length, 8); head.writeUInt32LE(0, 12);
  const parts = [head]; let len = head.length;
  sections.forEach(([h, text], i) => {
    const b = Buffer.from(text, 'latin1');
    [h >>> 0, 1, 0, len, b.length].forEach((x, k) => head.writeUInt32LE(x >>> 0, 16 + 20 * i + 4 * k));
    parts.push(b); len += b.length;
  });
  parts.push(Buffer.alloc(((-len % 16) + 16) % 16));
  return Buffer.concat(parts);
}
// a code-block section {"$0x7a47cb05": {"$0x<hash>": payload}} as compact JSON
export const code_section = (secHash, payload) => dumps({ [fl.CODE]: { [fl.key(secHash)]: payload } });

const tok = (kind, v) => (kind === 'bool' ? (v ? 'true' : 'false') : kind === 'float' ? fmt6(v) : String(v));
// Stats section 0635cbd9 from [[kind, base, qualifier or 0, owner, value]]; names or hashes as in featurelib
export function stats_section(rows) {
  const tables = { bases: [], quals: [0], owners: [] }, idx = new Map([['quals|0', 0]]);
  const index = (t, x) => { const h = x ? fl.h(x) : 0, k = `${t}|${h}`; if (!idx.has(k)) { idx.set(k, tables[t].length); tables[t].push(h); } return idx.get(k); };
  const groups = new Map();
  for (const [kind, base, qual, owner, value] of rows) {
    if (!groups.has(kind)) groups.set(kind, [[], [], [], []]);
    const g = groups.get(kind);
    g[0].push(index('bases', base)); g[1].push(index('quals', qual)); g[2].push(index('owners', owner)); g[3].push(tok(kind, value));
  }
  const parts = [];
  for (const [kind, [b, q, o, v]] of groups) parts.push(`"${GROUP_KEYS[kind]}":{"$0x92f37a48":[${b}],"$0x4d20ff5b":[${q}],"$0x46be9d78":[${o}],"$0x450ce2f0":[${v.join(',')}]}`);
  parts.push(`"$0x50983a95":[${tables.bases}]`, `"$0x592f1d24":[${tables.quals}]`, `"$0xe93457ea":[${tables.owners}]`);
  return `{"${fl.CODE}":{"$0x0635cbd9":{${parts.join(',')}}}}`;
}
// Challenges section 3000010d with no challenge sets
export const empty_challenges = () => code_section(0x3000010d, { [fl.key('savedChallengeSets')]: [] });
export const stats_of = (b) => new fl.Stats(new fl.Save(b).text(fl.STATS));
// a stats section with every group's value list emptied: unchanged by an edit that only moves values
export function stats_skeleton(txt) {
  const [groups] = savedit.stat_rows(txt);
  const spans = Object.entries(groups).filter(([, G]) => G.value.length).map(([g, G]) => savedit._val_span(txt, g, G.value.length)).sort((a, b) => b[0] - a[0]);
  for (const [s, e] of spans) txt = txt.slice(0, s) + txt.slice(e);
  return txt;
}
// {section hash: text} of a container
export function sections(b) {
  const s = new fl.Save(b), out = {};
  s.ents.forEach((e, i) => { out[e[0]] = s.secs[i]; });
  return out;
}
// typed column {"$content": kind, "$data": vals}, without $data when empty (as the game writes it)
export const col = (kind, vals) => (vals.length ? { $content: kind, $data: vals } : { $content: kind });
