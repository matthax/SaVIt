// Port of NotHGM/save-garage engine/phonecontacts.py (GPL-3.0, with the additional terms in NOTICE): phone contacts (the
// World tab): put a contact the story took off the phones back on them, or add a contact this save doesn't have yet.
// Experimental, not tested on a PS5.
//
// WHERE IT LIVES
//   ScriptCellphoneSim (ScriptSaveBlock 24d043f2 / 96f1a1c3 / 45a134ec): SimStateSaveData 30aa3b16 (one row per phone,
//   SimId dba48883 = simidjason 87435872, simidlucia 1786051b, simidnate 26a2b782); ContactSaveData 3c6eac0e:
//   [{ContactId d9cd190c (joaat of the contact's lower-case name, signed), TargetSimIds 6c35465f
//   ([{"$data":"0x<sim>"}]), IsSuggestedContact 26ca8c5c}].
//   Section e576e2f2 (CodeSaveBlock): b75e2e50 [{$key "0x%08x", flags 67d26872, owner 8c060170}], sorted by key.
//
// WHAT IT WRITES ({restore: [contact ids], add: [contact ids]}, ids as 8 hex digits)
//   restore: a contact whose row is there with no phone gets the phones game-written saves show it on, in place.
//   add: a contact this save has no row for gets one at the end of ContactSaveData, {ContactId, TargetSimIds,
//   IsSuggestedContact false} in the save's own key order, and, when game-written saves give it one, an e576e2f2 row
//   {$key, flags 1, owner 2} at its sorted place. Only contacts in CONTACTS. Read back (both lists, every other byte and
//   section unchanged).
//
// RISK: experimental, not tested on a PS5.
import * as fl from './featurelib.mjs';
import * as heistprep from './heistprep.mjs';
import { loads, M32 } from './py.mjs';

export const FEATURE = 'contacts';
export const SEC = 0x96f1a1c3;                         // ScriptCellphoneSim
export const SEC_E = 0xe576e2f2;                       // the contact and place list
export const SCRIPT = '$0x24d043f2', INNER = '$0x45a134ec';
export const K_SIMS = '$0x30aa3b16', K_CONTACTS = '$0x3c6eac0e';
export const K_SIMID = '$0xdba48883';
export const K_CID = '$0xd9cd190c', K_TARGETS = '$0x6c35465f', K_SUGGESTED = '$0x26ca8c5c';
export const K_E = '$0xb75e2e50';
export const K_EKEY = '$key', K_FLAGS = '$0x67d26872', K_OWNER = '$0x8c060170';
export const SIMS = { j: 0x87435872, l: 0x1786051b, n: 0x26a2b782 };
export const PHONE = new Map([[0x87435872, 'jason'], [0x1786051b, 'lucia'], [0x26a2b782, 'nate']]);
// contact id: [name, phones in the order game-written saves list them, e576e2f2 row in game-written saves]
export const CONTACTS = new Map([
  [0x86199a43, ['Andrea', 'jl', true]], [0x7deb89e3, ['Andres', 'jl', true]], [0x3389fae9, ['Andy', 'lj', false]],
  [0x961db1f5, ['Annabelle', 'lj', false]], [0x2068e5a2, ['Baelux', 'lj', true]], [0x6f1bac7b, ['Bailey', 'l', false]],
  [0x518c336e, ['Beau Carson', 'jl', false]], [0x6daf447e, ['Billy', 'jl', false]], [0xe72af09f, ['Boobie', 'lj', true]],
  [0x2913c629, ['Brian', 'jl', true]], [0x90f35b2f, ['Busybody neighbour', 'j', false]], [0xf7550e55, ['Cal', 'jl', true]],
  [0x71075c50, ['Cesar Navarro', 'jl', false]], [0x3207d50c, ['Chester Fuller', 'jl', false]], [0xc0ba40ae, ['Dardan', 'jl', true]],
  [0x715d2c95, ['Donnie', 'j', true]], [0xfdae3c8a, ['Dook', 'lj', false]], [0x1fef187b, ['Drequan', 'jl', true]],
  [0x7031448e, ['Dunk', 'lj', true]], [0xfe9b1ce8, ['Felipe', 'jl', false]], [0xf2280a84, ['Fleeca bank manager', 'j', false]],
  [0x95087e36, ['Floyd Martin', 'jl', false]], [0x5e956827, ['Freddie', 'jl', false]], [0x0f450ed3, ['Giorgio', 'jl', true]],
  [0x5adb2543, ['Gun store clerk', 'j', false]], [0xcf27ffc6, ['Gustavo Herrera', 'jl', false]], [0xdfa7f6e3, ['Joey', 'j', false]],
  [0xdb158746, ['Karim', 'lj', true]], [0x1a9a4962, ['Kat', 'jl', true]], [0x77619651, ['Kenton', 'j', true]],
  [0x246b6400, ['Kirk', 'jl', false]], [0x2b393413, ['Linda', 'jl', true]], [0x95fb24e0, ['Liz', 'lj', false]],
  [0x4dc02cf9, ['Lucretia Law Group', 'lj', false]], [0x03a885e6, ['Mandy', 'j', false]], [0xb9c89aac, ['Mattia', 'jl', true]],
  [0x0c5b75fb, ['Nate', 'l', true]], [0xd3d89735, ['Nicole', 'jl', false]], [0x7e6cb4b2, ['Petra Navarro', 'jl', false]],
  [0xc43a13c2, ['RB Shaw', 'lj', true]], [0x24fb352a, ['Raina', 'n', true]], [0xc71dbe0e, ['Randy', 'lj', true]],
  [0x8576521b, ['Raul', 'lj', true]], [0x4840ca37, ['Roxy', 'jl', true]], [0xdbb4d5e2, ['Santino', 'jl', false]],
  [0x6953fe3c, ['Smoke shop clerk', 'lj', false]], [0xf41887f3, ['Sparky', 'jl', false]], [0x909572cc, ['Tyrone', 'lj', true]],
  [0x58197a18, ['Valentina', 'lj', true]], [0xe71c90bb, ['Vicki', 'lj', true]], [0x82e5b023, ['Wade Howard', 'jl', false]],
  [0x01d27a98, ['Wyman', 'jl', true]], [0x3ef528fe, ['Yolanda', 'l', false]],
]);

export const _s32 = (x) => { x = Number(BigInt(x) & BigInt(M32)); return x >= 0x80000000 ? x - 2 ** 32 : x; };

function _int(t, vs, ve) {
  const tok = t.slice(vs, ve);
  if (!tok || !/^-*[0-9]+$/.test(tok)) throw new fl.FeatureError('layout_changed');   // tok.lstrip(b'-').isdigit()
  if (/^--/.test(tok)) throw new fl.FeatureError('layout_changed');                     // int() refuses what isdigit let by
  return BigInt(tok);
}
const sortedEq = (a, b) => a.length === b.length && [...a].sort().join('\0') === [...b].sort().join('\0');
const listEq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// [list start, [[contact id u32, [sims], suggested, [start, end], targets array start, [keys]]], Set of sim ids]
export function _contacts(t) {
  const [inner] = fl.walk(t, SCRIPT, fl.key(SEC), INNER);
  const [lst] = fl.member(t, inner, K_CONTACTS);
  const out = [];
  for (const [s, e] of fl.elements(t, lst)) {
    const m = fl.members(t, s);
    const keys = m.map(([k]) => k);
    if (!sortedEq(keys, [K_CID, K_TARGETS, K_SUGGESTED])) throw new fl.FeatureError('layout_changed');
    const v = {};
    for (const [k, vs, ve] of m) v[k] = [vs, ve];
    const sims = fl.elements(t, v[K_TARGETS][0]).map(([a]) => heistprep._id(t, a));
    const sug = t.slice(...v[K_SUGGESTED]);
    if (sug !== 'true' && sug !== 'false') throw new fl.FeatureError('layout_changed');
    out.push([Number(_int(t, ...v[K_CID]) & BigInt(M32)), sims, sug === 'true', [s, e], v[K_TARGETS][0], keys]);
  }
  const [simsS] = fl.member(t, inner, K_SIMS);
  const phones = new Set();
  for (const [s] of fl.elements(t, simsS)) phones.add(heistprep._id(t, fl.member(t, s, K_SIMID)[0]));
  return [lst, out, phones];
}

// [list start, [[key u32, flags, owner, [start, end], [keys]]]]
export function _e_rows(t) {
  const [lst] = fl.walk(t, fl.CODE, fl.key(SEC_E), K_E);
  const out = [];
  for (const [s, e] of fl.elements(t, lst)) {
    const m = fl.members(t, s);
    const keys = m.map(([k]) => k);
    if (!sortedEq(keys, [K_EKEY, K_FLAGS, K_OWNER])) throw new fl.FeatureError('layout_changed');
    const v = {};
    for (const [k, vs, ve] of m) v[k] = [vs, ve];
    const tok = t.slice(...v[K_EKEY]);
    if (tok.length !== 12 || tok.slice(0, 3) !== '"0x') throw new fl.FeatureError('layout_changed');
    const hex = tok.slice(3, -1);
    if (!/^[0-9a-fA-F]+$/.test(hex)) throw new Error(`invalid literal for int() with base 16: '${hex}'`);   // ValueError
    out.push([parseInt(hex, 16), Number(_int(t, ...v[K_FLAGS])), Number(_int(t, ...v[K_OWNER])), [s, e], keys]);
  }
  return [lst, out];
}

export const _phones = (code) => [...code].map((c) => SIMS[c]);

// -> {feature, contacts, onPhones, restore: [{id, name, phones}], add: [{id, name, phones}], listRows, risk};
// {feature, restore: [], add: [], problem: 'layout_changed'} when the sections aren't laid out as above
export function read(b) {
  const s = new fl.Save(b);
  let rows, phones, erows;
  try {
    [, rows, phones] = _contacts(s.text(SEC));
    [, erows] = _e_rows(s.text(SEC_E));
  } catch (e) {
    if (!(e instanceof Error)) throw e;
    return { feature: FEATURE, restore: [], add: [], problem: 'layout_changed', risk: 'experimental' };
  }
  const have = new Map(rows.map((r) => [r[0], r]));
  const restore = [], add = [];
  const byName = [...CONTACTS.entries()].sort((a, b) => (a[1][0] < b[1][0] ? -1 : a[1][0] > b[1][0] ? 1 : 0));
  for (const [cid, [name, code]] of byName) {
    const ph = _phones(code);
    const x = { id: fl.hexid(cid), name, phones: ph.map((p) => PHONE.get(p)) };
    if (!ph.every((p) => phones.has(p))) continue;
    if (have.has(cid)) {
      if (!have.get(cid)[1].length) restore.push(x);
    } else {
      add.push(x);
    }
  }
  return { feature: FEATURE, contacts: rows.length, onPhones: rows.filter((r) => r[1].length).length, restore, add,
    listRows: erows.length, risk: 'experimental' };
}

function _ids(v) {
  if (v === null || v === undefined) return [];
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) throw new fl.FeatureError('bad_request');
  const out = v.map((x) => {
    const s = x.trim().replace(/^0[xX]/, '');
    if (!/^[0-9a-fA-F]+(?:_[0-9a-fA-F]+)*$/.test(s)) throw new fl.FeatureError('bad_request');
    return parseInt(s.replaceAll('_', ''), 16);
  });
  if (new Set(out).size !== out.length) throw new fl.FeatureError('bad_request');
  return out;
}

const _targets = (code) => '[' + _phones(code).map((p) => `{"$data":"0x${fl.hexid(p)}"}`).join(',') + ']';
const isDict = (x) => x !== null && typeof x === 'object' && !Array.isArray(x) && !Buffer.isBuffer(x);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// choice: {restore: [ids], add: [ids]} -> [new Buffer, log]. Refusals: bad_request, unknown_contact (detail: the id),
// contact_not_offered (detail: the id), layout_changed, verify_failed.
export function apply(b, choice) {
  if (!isDict(choice) || Object.keys(choice).some((k) => k !== 'restore' && k !== 'add')) throw new fl.FeatureError('bad_request');
  const restore = _ids(choice.restore), add = _ids(choice.add);
  if (restore.some((c) => add.includes(c))) throw new fl.FeatureError('bad_request');
  for (const cid of [...restore, ...add]) if (!CONTACTS.has(cid)) throw new fl.FeatureError('unknown_contact', fl.hexid(cid));
  if (!restore.length && !add.length) return [b, []];
  const s = new fl.Save(b);
  const t0 = s.text(SEC), e0 = s.text(SEC_E);
  const [lst, rows] = _contacts(t0);
  const have = new Map(rows.map((r) => [r[0], r]));
  const offered = read(b);
  const okRestore = new Set(offered.restore.map((x) => parseInt(x.id, 16)));
  const okAdd = new Set(offered.add.map((x) => parseInt(x.id, 16)));
  for (const cid of restore) if (!okRestore.has(cid)) throw new fl.FeatureError('contact_not_offered', fl.hexid(cid));
  for (const cid of add) if (!okAdd.has(cid)) throw new fl.FeatureError('contact_not_offered', fl.hexid(cid));
  const orders = new Set(rows.map((r) => JSON.stringify(r[5])));
  if (orders.size !== 1) throw new fl.FeatureError('layout_changed');
  const keys = JSON.parse([...orders][0]);
  const log = [];
  // ContactSaveData: the new rows at the end first (after every restored row), then the restores from the end back
  let t = t0;
  if (add.length) {
    const recs = add.map((cid) => {
      const vals = { [K_CID]: String(_s32(cid)), [K_TARGETS]: _targets(CONTACTS.get(cid)[1]), [K_SUGGESTED]: 'false' };
      return '{' + keys.map((k) => `"${k}":${vals[k]}`).join(',') + '}';
    });
    const end = rows.length ? rows.at(-1)[3][1] : lst + 1;
    t = t.slice(0, end) + (rows.length ? ',' : '') + recs.join(',') + t.slice(end);
  }
  for (const cid of [...restore].sort((x, y) => have.get(y)[4] - have.get(x)[4])) {
    const a = have.get(cid)[4];
    const z = fl.value_end(t, a);
    if (t.slice(a, z) !== '[]') throw new fl.FeatureError('layout_changed');
    t = t.slice(0, a) + _targets(CONTACTS.get(cid)[1]) + t.slice(z);
  }
  // e576e2f2: a row for each added contact that has one in game-written saves, at its sorted place
  let e = e0;
  const [elst, erows] = _e_rows(e0);
  const ekeys = erows.map((r) => r[0]);
  if (!listEq(ekeys, [...ekeys].sort((x, y) => x - y)) || new Set(ekeys).size !== ekeys.length) throw new fl.FeatureError('layout_changed');
  const eorders = new Set(erows.map((r) => JSON.stringify(r[4])));
  if (eorders.size > 1) throw new fl.FeatureError('layout_changed');
  const ekorder = eorders.size ? JSON.parse([...eorders][0]) : [K_EKEY, K_FLAGS, K_OWNER];
  const ekSet = new Set(ekeys);
  const newE = add.filter((c) => CONTACTS.get(c)[2] && !ekSet.has(c)).sort((x, y) => x - y);
  for (const cid of [...newE].reverse()) {       // from the highest key down, so the earlier spans hold
    const ev = { [K_EKEY]: `"0x${fl.hexid(cid)}"`, [K_FLAGS]: '1', [K_OWNER]: '2' };
    const rec = '{' + ekorder.map((k) => `"${k}":${ev[k]}`).join(',') + '}';
    const at = ekeys.filter((k) => k < cid).length;
    if (!erows.length) {
      e = e.slice(0, elst + 1) + rec + e.slice(elst + 1);
    } else if (at < erows.length) {
      const p = erows[at][3][0];
      e = e.slice(0, p) + rec + ',' + e.slice(p);
    } else {
      const p = erows.at(-1)[3][1];
      e = e.slice(0, p) + ',' + rec + e.slice(p);
    }
  }
  // read back
  const [, rows2] = _contacts(t);
  const want = [...rows.map((r) => [r[0], restore.includes(r[0]) ? _phones(CONTACTS.get(r[0])[1]) : r[1], r[2]]),
    ...add.map((c) => [c, _phones(CONTACTS.get(c)[1]), false])];
  const rowEq = (r, w) => r[0] === w[0] && listEq(r[1], w[1]) && r[2] === w[2];
  if (rows2.length !== want.length || rows2.some((r, i) => !rowEq(r, want[i])) || rows2.some((r) => !listEq(r[5], keys))) {
    throw new fl.FeatureError('verify_failed');
  }
  const [, erows2] = _e_rows(e);
  const ewant = [...erows.map((r) => [r[0], r[1], r[2]]), ...newE.map((c) => [c, 1, 2])]
    .sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
  if (erows2.length !== ewant.length || erows2.some((r, i) => !listEq([r[0], r[1], r[2]], ewant[i]))) throw new fl.FeatureError('verify_failed');
  const d0 = loads(t0), d1 = loads(t);
  delete d0[SCRIPT][fl.key(SEC)][INNER][K_CONTACTS]; delete d1[SCRIPT][fl.key(SEC)][INNER][K_CONTACTS];
  const f0 = loads(e0), f1 = loads(e);
  delete f0[fl.CODE][fl.key(SEC_E)][K_E]; delete f1[fl.CODE][fl.key(SEC_E)][K_E];
  if (!heistprep._json_eq(d0, d1) || !heistprep._json_eq(f0, f1)) throw new fl.FeatureError('verify_failed');
  s.set_text(SEC, t);
  s.set_text(SEC_E, e);
  const out = s.build();
  const orig = new fl.Save(b), s2 = new fl.Save(out);
  if (!listEq(s2.ents.map((x) => x[0]), orig.ents.map((x) => x[0]))) throw new fl.FeatureError('verify_failed');
  const i1 = orig.index(SEC), i2 = orig.index(SEC_E);
  orig.secs.forEach((x, i) => {
    const y = s2.secs[i];
    if (i === i1 ? y !== t : i === i2 ? y !== e : x !== y) throw new fl.FeatureError('verify_failed');
  });
  const phonesText = (cid) => _phones(CONTACTS.get(cid)[1]).map((p) => cap(PHONE.get(p))).join(', ');
  for (const cid of restore) {
    log.push({ what: 'contact', label: 'Phone contact: ' + CONTACTS.get(cid)[0], from: 'no phone', to: phonesText(cid), contact: fl.hexid(cid) });
  }
  for (const cid of add) {
    log.push({ what: 'contact', label: 'Phone contact: ' + CONTACTS.get(cid)[0], from: 'not in this save', to: phonesText(cid), contact: fl.hexid(cid) });
  }
  return [out, log];
}
