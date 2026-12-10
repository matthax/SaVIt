// Port of NotHGM/save-garage engine/hashnames.py (GPL-3.0, with the additional terms in NOTICE): what a number in the
// save stands for, when it is the ID of something the app already has a name for.
//
// Many values in the save are joaat hashes used as IDs: inventory items and slots, stat names, locations, vehicles,
// missions. The Save data tab shows the name next to such a value. A large number matches a known ID by chance about
// once in a million values, so only numbers of 65,536 or more (or negative) are looked up.
//
// The table is built on first use from other modules' tables (itemnames, gamenames, gamelabels, statnames, textlabels,
// savekeys, and the Completion modules tasks, robberies, gangs and collectibles2). Those of other parts of the port are
// loaded then, with require (they may not exist yet): a module that isn't there is left out of the table and named in
// _missing.
import { createRequire } from 'node:module';
import * as money from './money.mjs';
import * as savekeys from './savekeys.mjs';
import * as statnames from './statnames.mjs';
import * as textlabels from './textlabels.mjs';

const _req = createRequire(import.meta.url);
export const M32 = 0xffffffff;
let _D = null;
export const _missing = [];                  // modules left out of the table (not ported yet)
export const KIND_WORDS = { item: 'Item', slot: 'Inventory slot', stat: 'Stat', name: 'Name', mission: 'Mission or task', place: 'Place',
  text: 'Game text', post: 'Social media post', article: 'News article', account: 'Social media account', collectible: 'Collectible',
  key: 'Save data key', section: 'Section' };

// a module of another part of the port, or null when it isn't there yet
function _mod(name) {
  try {
    return _req(`./${name}.mjs`);
  } catch (e) {
    if (e && e.code === 'MODULE_NOT_FOUND' && String(e.message).includes(`${name}.mjs`)) {
      if (!_missing.includes(name)) _missing.push(name);
      return null;
    }
    throw e;
  }
}
// the [key, value] pairs of a Python dict as another module ports it: a Map, or an object keyed by the decimal int
const _num = (k) => (typeof k === 'number' ? k : typeof k === 'bigint' ? Number(k) : /^-?\d+$/.test(k) ? Number(k) : k);
function _items(x) {
  if (!x) return [];
  if (x instanceof Map) return [...x.entries()].map(([k, v]) => [_num(k), v]);
  return Object.entries(x).map(([k, v]) => [_num(k), v]);
}
const _values = (x) => (!x ? [] : x instanceof Map ? [...x.values()] : Array.isArray(x) || x instanceof Set ? [...x] : Object.values(x));

// hash -> [kind, label or null, name or null]
export function _table() {
  if (_D !== null) return _D;
  const J = money.joaat;
  const d = new Map();
  const put = (h, kind, label = null, name = null) => {
    h = Number(BigInt.asUintN(32, BigInt(h)));
    const [k, l, n] = d.get(h) || [kind, null, null];
    d.set(h, [k, l || label || null, n || name || null]);
  };
  const itemnames = _mod('itemnames'), gamenames = _mod('gamenames'), gamelabels = _mod('gamelabels');
  if (itemnames) {
    for (const n of itemnames.ITEM_NAMES) put(J(n), 'item', null, n);
    for (const [h, l] of _items(itemnames.ITEM_LABELS)) put(h, 'item', l);
  }
  if (gamenames) for (const h of Object.keys(gamenames.ITEMS)) put(parseInt(h, 16), 'item', gamenames.text(h));
  if (itemnames) for (const n of itemnames.SLOT_NAMES) put(J(n), 'slot', null, n);
  for (const n of statnames.BASE_NAMES) put(J(n), 'stat', null, n);
  for (const n of [...statnames.QUALIFIER_NAMES, ...statnames.OWNER_NAMES]) put(J(n), 'name', null, n);
  if (gamelabels) for (const [h, l] of [..._items(gamelabels.QUALIFIER_LABELS), ..._items(gamelabels.OWNER_LABELS)]) put(h, 'name', l);
  const gangs = _mod('gangs'), robberies = _mod('robberies'), tasks = _mod('tasks');   // titles and places of the Completion modules
  if (tasks) {
    for (const [h, [title, mission]] of _items(tasks.KNOWN_OPTIONAL)) if (title || mission) put(h, 'mission', title, mission);
    for (const [h, title] of _items(tasks.STORY_TITLES)) put(h, 'mission', title);
  }
  if (robberies) for (const x of _values(robberies.LOCATIONS)) if (x[2]) put(x[0], 'place', x[2]);
  if (gangs) for (const [h, l] of _items(gangs.ITEM_LABELS)) put(h, 'item', l);
  for (const [h, t] of textlabels.TEXT) put(h, 'text', t);                 // IDs that are the key of their own on-screen text
  for (const [h, [kind, t]] of textlabels.SUFFIX_TEXT) put(h, kind, t);    // posts, articles and accounts
  const c2 = _mod('collectibles2');           // the keyed collectible tables: hoops, flamingos, magazines, watches, ...
  if (c2) {
    _values(c2.HOOPS).forEach((h, i) => put(h, 'collectible', null, `basketballhoop${i}`));
    _values(c2.AHOL).forEach((h, i) => put(h, 'collectible', null, `streetartaholtrashloc${String(i + 1).padStart(3, '0')}`));
    _values(c2.GOLD_DOUBLOONS).forEach((h, i) => put(h, 'collectible', null, `golddoubloonlocation${String(i + 1).padStart(3, '0')}`));
    for (const [prefix, table] of [['pinkflamingoslocation', c2.FLAMINGOS], ['collectiblemagazine', c2.MAGAZINES],
      ['collectiblelibrarybook', c2.BOOKSWAPS], ['watch', c2.WATCHES], ['uniquelook', c2.MAGSTYLES]]) {
      for (const [suffix, h] of (table instanceof Map ? [...table.entries()] : Object.entries(table || {}))) put(h, 'collectible', null, prefix + suffix);
    }
    for (const [car, h] of (c2.WYMAN instanceof Map ? [...c2.WYMAN.entries()] : Object.entries(c2.WYMAN || {}))) put(h, 'collectible', null, `wyman${car}vehicle`);
    for (const h of _values(c2.KENTON_TREASURES)) put(h, 'collectible', 'Kenton treasure');
    for (const h of _values(c2.WYMAN_SHELLS_ALL)) put(h, 'collectible', "Wyman's car shell");
    const labels = new Map(_items(c2.CARD_LABEL));
    for (const [h, label] of labels) put(h, 'collectible', 'Collectible card: ' + label);
    for (const [h, item] of _items(c2.CARD_ITEM)) put(item, 'item', 'Collectible card: ' + labels.get(h));
  }
  for (const [h, n] of savekeys.KEY_NAMES) put(h, 'key', null, n);
  for (const [h, n] of savekeys.SECTION_NAMES) put(h, 'section', null, n);
  _D = d;
  return d;
}

// -> {kind: word, text: name} for an integer that is a known ID, else null. v: a number (an integer) or a BigInt.
export function lookup(v) {
  if (typeof v === 'number') {
    if (!Number.isInteger(v)) return null;
  } else if (typeof v !== 'bigint') {
    return null;
  }
  const n = Number(v);
  if (!(n >= -(2 ** 31) && n < 2 ** 32) || (n > -65536 && n < 65536)) return null;
  const e = _table().get(Number(BigInt.asUintN(32, BigInt(v))));
  if (!e) return null;
  const [kind, label, name] = e;
  const text = label && name && label.toLowerCase() !== name.toLowerCase() ? `${label} (${name})` : (label || name);
  return { kind: KIND_WORDS[kind] || 'Name', text };
}
