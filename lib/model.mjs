// What a story save says (money, criminal profile, skills, relationship, inventory) and the edits this app makes.
// Field map: NotHGM/save-garage engine/money.py and engine/player.py (GPL-3.0); money lives in money.mjs.
import { hashName, hex8, joaat } from './codec.mjs';
import { SaveError } from './errors.mjs';
import * as J from './jsav.mjs';
import * as M from './money.mjs';

// Field keys are joaat of the name exactly as written (case kept); values such as item names are lower-cased first.
const key = (name) => `$${hex8(joaat(Buffer.from(name, 'latin1')))}`;
// PED is 'PlayerPed': named by hash on this PC (8 Dec), like its fields Position, fHealth and fMaxHealth.
export const SEC = { INV: 0xd3f59a5e, STAT: 0x0635cbd9, CHAR: 0x22a87829, PED: 0xe528fe31 };
export const CHARS = { lucia: { inv: 0xC0000002, owner: 1, name: 'Lucia' }, jason: { inv: 0xC0000003, owner: 2, name: 'Jason' } };
const K = {
  invList: '$0x789bdd41', invId: '$0x3e226822', main: '$0xfc8f2620', item: '$0xbe8e255c', slot: '$0x12ae4287', qty: '$0xe3fead7a',
  parent: '$0xc5730137', guid: '$0xb4bfeab1', parents: '$0xd558e4da',
  statNames: '$0x50983a95', statGroup: '$0x97232209', statVals: '$0x450ce2f0', statIds: '$0x92f37a48', statOwners: '$0x46be9d78',
  sets: '$0xdad204f6', setName: '$0xacec22be', attrs: '$0x749dbb9e', profile: '$0x177caa16', profileLevel: '$0x5a5b3473',
  rel: '$0xab1347a3', relCap: '$0x41319109', relLow: '$0xe32a3fbf', relLevel: '$0x650b110b', relOff: '$0xa166f47a', relLocked: '$0x5a51aa09',
};
export const CASH_MAX = M.CASH_MAX;
export const PROFILE_MIN = -100, PROFILE_MAX = 4;
// Scores seen with the tier the game showed: +4 Professional and -24.2..-27 Hardened (save-garage, PS5 tests),
// -42 Psycho (this PC, 8 Dec). Where the tiers change in between isn't known.
export const PROFILE_MARKS = [{ score: 4, tier: 'Professional' }, { score: -25, tier: 'Hardened' }, { score: -42, tier: 'Psycho' }];
// Breaking points: an int 0..3 next to the score. Above 0 the game can hold the tier whatever the score says.
export const PROFILE_LEVEL_MAX = 3;
// Attribute slots (37 ints per character). Skills and the special meter as save-garage edits them; the game's own
// names for the slots aren't known. Slot 14 is the body-weight look and 29 the muscle look (save-garage levels.py).
export const SKILL_SLOTS = [9, 10, 13, 15, 19, 20, 35], METER_SLOT = 24, WEIGHT_LOOK_SLOT = 14, MUSCLE_LOOK_SLOT = 29;
export const SKILL_MAX = 99, METER_MAX = 100, ATTR_COUNT = 37;
// The relationship override sets the level to 4, the top level the game shows (save-garage player.py).
export const REL_FORCE_LEVEL = 4;
const data = (x) => (x && typeof x === 'object' && !Array.isArray(x) && '$data' in x ? x.$data : x);
const asHash = (x) => { x = data(x); return typeof x === 'string' ? parseInt(x, 16) >>> 0 : Number(x) >>> 0; };

function stats(j) {
  const sec = J.sectionJson(j, SEC.STAT), g = sec[K.statGroup];
  const tbl = data(sec[K.statNames]) || [], vals = data(g[K.statVals]), ids = data(g[K.statIds]), owners = data(g[K.statOwners]);
  const baseOf = (name) => { const h = hashName(name); const i = tbl.findIndex((x) => (x >>> 0) === h); return i < 0 ? null : i; };
  const rowsOf = (name, owner) => { const b = baseOf(name); if (b === null) return []; const r = []; for (let k = 0; k < ids.length; k++) if (ids[k] === b && owners[k] === owner) r.push(k); return r; };
  const value = (name, owner) => { const r = rowsOf(name, owner); return r.length === 1 ? vals[r[0]] : null; };
  return { tbl, vals, ids, owners, baseOf, rowsOf, value };
}

function characterSets(j) {
  const pc = J.sectionJson(j, SEC.CHAR);
  const out = {};
  for (const [i, s] of (pc[K.sets] || []).entries()) {
    const h = asHash(s[K.setName]);
    const who = Object.keys(CHARS).find((c) => hashName(c) === h);
    if (who) out[who] = { order: i, set: s };
  }
  return { pc, sets: out };
}

function inventories(j) {
  const list = J.sectionJson(j, SEC.INV)[K.invList];
  const find = (invId) => { const i = list.findIndex((x) => (asHash(x[K.invId]) >>> 0) === invId >>> 0); return i; };
  return { list, find };
}

// Where the player stood when the game saved, from PlayerPed {Position:{$x,$y,$z}, fHealth, fMaxHealth, ...}.
// The section's other fields aren't named yet. Which character it is isn't stored here either.
export function player(j) {
  let p; try { p = J.sectionJson(j, SEC.PED); } catch { return null; }
  const pos = p?.[key('Position')];
  if (!pos || typeof pos.$x !== 'number') return null;
  const num = (k) => (typeof p[key(k)] === 'number' ? p[key(k)] : null);
  return { x: pos.$x, y: pos.$y, z: pos.$z, health: num('fHealth'), maxHealth: num('fMaxHealth') };
}

// latin1 text of a section of j, or null when j has no such section
function sectionText(j, id) { try { return J.section(j, J.indexOf(j, id)).toString('latin1'); } catch { return null; } }
function moneyOf(j) { try { return M.scan((id) => sectionText(j, id)); } catch { return null; } }
// The money the editor can change, for the page: a wallet per character, and the stash, checking and savings.
function editableMoney(m) {
  if (!m) return { wallet: {}, shared: {} };
  const pick = (x) => (x ? { value: x.value, max: x.max, empty: !!x.empty, experimental: !!x.experimental, ...(x.tier !== undefined ? { tier: x.tier, stuck: x.stuck } : {}) } : null);
  const wallet = {}; for (const who of Object.keys(CHARS)) wallet[who] = pick(m.items.find((x) => x.kind === 'cash' && x.character === who));
  const shared = {}; for (const kind of ['stash', 'bank', 'savings']) shared[kind] = pick(m.items.find((x) => x.kind === kind));
  return { wallet, shared };
}

export function summary(j) {
  const st = stats(j), { pc, sets } = characterSets(j), inv = inventories(j), money = editableMoney(moneyOf(j));
  const characters = {};
  for (const [who, c] of Object.entries(CHARS)) {
    const s = sets[who]?.set, attrs = s ? data(s[K.attrs]) : null;
    const n = inv.find(c.inv), main = n >= 0 ? inv.list[n][K.main] : null;
    const items = main ? data(main[K.item]).map((it, k) => ({ item: hex8(it), slot: hex8(data(main[K.slot])[k]), qty: data(main[K.qty])[k] })) : [];
    characters[who] = {
      name: c.name,
      cash: st.value('moneyownednowpocket', c.owner), checking: st.value('moneyownednowbank', c.owner),
      savings: st.value('moneyownednowsavings', c.owner), stash: st.value('moneyownednowstash', c.owner),
      total: st.value('moneyownednow', c.owner),
      wallet: money.wallet[who] ? money.wallet[who].value : null, walletEmpty: !!money.wallet[who]?.empty,
      profile: s ? Number(s[K.profile]) : null, profileLevel: s ? s[K.profileLevel] : null,
      skills: attrs ? SKILL_SLOTS.map((i) => ({ slot: i, value: attrs[i] })) : [], meter: attrs ? attrs[METER_SLOT] : null,
      bars: attrs ? attrs.slice(0, 4) : [],
      looks: attrs ? { weight: attrs[WEIGHT_LOOK_SLOT], muscle: attrs[MUSCLE_LOOK_SLOT] } : null,
      inventory: { rows: items.length, items },
    };
  }
  const relationship = pc[K.rel] === undefined ? null : {
    value: pc[K.rel], cap: pc[K.relCap], lowerCap: pc[K.relLow], level: pc[K.relLevel], locked: pc[K.relLocked], disabled: pc[K.relOff] };
  const limits = { cash: CASH_MAX, profile: [PROFILE_MIN, PROFILE_MAX], profileLevel: PROFILE_LEVEL_MAX, skill: SKILL_MAX, meter: METER_MAX, relForceLevel: REL_FORCE_LEVEL };
  return { characters, relationship, money: money.shared, player: player(j), profileMarks: PROFILE_MARKS, limits };
}

// The stats table (int64 group): rows of {base, hash, owner, value}.
export function statRows(j) {
  const st = stats(j);
  return st.vals.map((v, k) => ({ base: st.ids[k], hash: st.tbl[st.ids[k]] === undefined ? null : hex8(st.tbl[st.ids[k]]), owner: st.owners[k], value: v }));
}

const latin = (b) => b.toString('latin1');
const unlatin = (s) => Buffer.from(s, 'latin1');
function sameExcept(origBuf, editedBuf, patch) {   // the edited section must be the original with exactly `patch` applied
  const a = J.parseBig(origBuf.toString("utf8")); patch(a);
  if (J.stringifyBig(a) !== J.stringifyBig(J.parseBig(editedBuf.toString("utf8")))) throw new SaveError('edit changed more than intended');
}

// Criminal profile score: one float per character, written with six decimals as the game writes it.
function setProfile(j, secs, who, score) {
  if (typeof score !== 'number' || !Number.isFinite(score) || score < PROFILE_MIN || score > PROFILE_MAX) throw new SaveError(`profile must be ${PROFILE_MIN}..${PROFILE_MAX}`);
  const c = CHARS[who]; if (!c) throw new SaveError('unknown character');
  const i = J.indexOf(j, SEC.CHAR), orig = secs[i];
  const pc = J.parseBig(orig.toString('utf8'))['$0x7a47cb05'][`$${hex8(SEC.CHAR)}`];
  const order = (pc[K.sets] || []).findIndex((s) => asHash(s[K.setName]) === hashName(who));
  if (order < 0) throw new SaveError(`no attribute set for ${who}`);
  let t = latin(orig);
  const spans = J.scalarSpans(t, K.profile);
  if (spans.length !== pc[K.sets].length) throw new SaveError(`expected ${pc[K.sets].length} profile values, found ${spans.length}`);
  const span = spans[order], oldTok = t.slice(span[0], span[1]), old = Number(pc[K.sets][order][K.profile]);
  if (parseFloat(oldTok) !== old) throw new SaveError('profile value not where expected');
  const tok = score.toFixed(6);
  if (oldTok === tok) return { what: `${c.name} profile already ${tok}` };
  t = J.replaceSpan(t, span, tok);
  const edited = unlatin(t);
  sameExcept(orig, edited, (o) => { o['$0x7a47cb05'][`$${hex8(SEC.CHAR)}`][K.sets][order][K.profile] = score; });
  secs[i] = edited;
  return { what: `${c.name} criminal profile ${oldTok} -> ${tok}` + (pc[K.sets][order][K.profileLevel] > 0 ? ` (level ${pc[K.sets][order][K.profileLevel]}: the game may hold it)` : '') };
}

// ---- PlayerCharacter edits: each replaces single tokens in the section text, then checks nothing else moved ----
const CHAR_ROOT = (o) => o['$0x7a47cb05'][`$${hex8(SEC.CHAR)}`];
function charSection(j, secs) {
  const i = J.indexOf(j, SEC.CHAR), orig = secs[i];
  return { i, orig, t: latin(orig), pc: CHAR_ROOT(J.parseBig(orig.toString('utf8'))) };
}
function setOne(t, k, oldTok, newTok) {   // the one scalar `k` in t, which must read oldTok now
  const spans = J.scalarSpans(t, k);
  if (spans.length !== 1) throw new SaveError(`expected one ${k}, found ${spans.length}`);
  if (t.slice(spans[0][0], spans[0][1]) !== oldTok) throw new SaveError(`${k} is not ${oldTok} in the text`);
  return J.replaceSpan(t, spans[0], newTok);
}
function setOrder(pc, who) {
  const c = CHARS[who]; if (!c) throw new SaveError('unknown character');
  const order = (pc[K.sets] || []).findIndex((s) => asHash(s[K.setName]) === hashName(who));
  if (order < 0) throw new SaveError(`no attribute set for ${who}`);
  return { c, order };
}
function relationshipOf(pc) {
  const r = { value: pc[K.rel], cap: pc[K.relCap], low: pc[K.relLow], level: pc[K.relLevel], disabled: pc[K.relOff], locked: pc[K.relLocked] };
  if (![r.value, r.cap, r.low, r.level].every(Number.isInteger) || typeof r.disabled !== 'boolean' || typeof r.locked !== 'boolean' || r.low > r.cap)
    throw new SaveError('the relationship fields are not laid out as expected');
  return r;
}

// Relationship: only the value, and only inside the range the story allows right now (lower cap..cap).
function setRelationship(j, secs, value) {
  const { i, orig, t, pc } = charSection(j, secs), r = relationshipOf(pc);
  if (r.disabled) throw new SaveError('the relationship is switched off at this point in the story');
  if (r.locked) throw new SaveError('the story has locked the relationship at this point');
  if (!Number.isInteger(value) || value < r.low || value > r.cap) throw new SaveError(`relationship must be ${r.low}..${r.cap} here`);
  if (value === r.value) return { what: `relationship already ${value}` };
  const edited = unlatin(setOne(t, K.rel, String(r.value), String(value)));
  sameExcept(orig, edited, (o) => { CHAR_ROOT(o)[K.rel] = value; });
  secs[i] = edited;
  return { what: `relationship ${r.value} -> ${value}` };
}
// Override (experimental, as in save-garage): unlock, switch on, value to the cap, level to 4. The caps stay.
function forceRelationship(j, secs) {
  const { i, orig, t: t0, pc } = charSection(j, secs), r = relationshipOf(pc);
  let t = t0;
  t = setOne(t, K.relLocked, String(r.locked), 'false');
  t = setOne(t, K.relOff, String(r.disabled), 'false');
  t = setOne(t, K.rel, String(r.value), String(r.cap));
  t = setOne(t, K.relLevel, String(r.level), String(REL_FORCE_LEVEL));
  const edited = unlatin(t);
  if (edited.equals(orig)) return { what: 'relationship already at its override values' };
  sameExcept(orig, edited, (o) => { const p = CHAR_ROOT(o); p[K.relLocked] = false; p[K.relOff] = false; p[K.rel] = r.cap; p[K.relLevel] = REL_FORCE_LEVEL; });
  secs[i] = edited;
  return { what: `relationship override: ${r.value} -> ${r.cap}, level ${r.level} -> ${REL_FORCE_LEVEL}${r.locked ? ', unlocked' : ''}${r.disabled ? ', switched on' : ''}` };
}
// Breaking-points level (0..3) of one character's criminal profile.
function setProfileLevel(j, secs, who, level) {
  if (!Number.isInteger(level) || level < 0 || level > PROFILE_LEVEL_MAX) throw new SaveError(`breaking-points level must be 0..${PROFILE_LEVEL_MAX}`);
  const { i, orig, t, pc } = charSection(j, secs), { c, order } = setOrder(pc, who);
  const spans = J.scalarSpans(t, K.profileLevel);
  if (spans.length !== pc[K.sets].length) throw new SaveError(`expected ${pc[K.sets].length} breaking-points levels, found ${spans.length}`);
  const old = pc[K.sets][order][K.profileLevel];
  if (!Number.isInteger(old) || t.slice(spans[order][0], spans[order][1]) !== String(old)) throw new SaveError('breaking-points level not where expected');
  if (old === level) return { what: `${c.name} breaking-points level already ${level}` };
  const edited = unlatin(J.replaceSpan(t, spans[order], String(level)));
  sameExcept(orig, edited, (o) => { CHAR_ROOT(o)[K.sets][order][K.profileLevel] = level; });
  secs[i] = edited;
  return { what: `${c.name} breaking-points level ${old} -> ${level}` };
}
// One attribute slot: a skill (raised only, up to 99, as save-garage does) or the special meter (0..100).
function setAttr(j, secs, who, slot, value) {
  const isSkill = SKILL_SLOTS.includes(slot);
  if (!isSkill && slot !== METER_SLOT) throw new SaveError(`attribute slot ${slot} isn't editable`);
  const max = isSkill ? SKILL_MAX : METER_MAX;
  if (!Number.isInteger(value) || value < 0 || value > max) throw new SaveError(`${isSkill ? 'skills' : 'the meter'} must be 0..${max}`);
  const { i, orig, t, pc } = charSection(j, secs), { c, order } = setOrder(pc, who);
  const attrs = data(pc[K.sets][order][K.attrs]);
  if (!Array.isArray(attrs) || attrs.length !== ATTR_COUNT) throw new SaveError(`expected ${ATTR_COUNT} attribute slots for ${who}`);
  const old = attrs[slot];
  if (isSkill && value < old) throw new SaveError(`${c.name}'s skill ${slot} is ${old}: skills are only raised`);
  if (old === value) return { what: `${c.name} slot ${slot} already ${value}` };
  let p = -1; for (let n = 0; n <= order; n++) { p = t.indexOf(`"${K.attrs}":`, p + 1); if (p < 0) throw new SaveError('attribute list not found'); }
  const edited = unlatin(J.setArrayItem(t, J.arraySpan(t, p, K.attrs), slot, old, value));
  sameExcept(orig, edited, (o) => { CHAR_ROOT(o)[K.sets][order][K.attrs].$data[slot] = value; });
  secs[i] = edited;
  return { what: `${c.name} ${isSkill ? `skill ${slot}` : 'special meter'} ${old} -> ${value}` };
}

// Money: the wallet of one character, or the stash, checking or savings (shared; found in whichever inventory holds it).
function setMoney(j, secs, kind, who, amount) {
  if (who && !CHARS[who]) throw new SaveError('unknown character');
  const idx = { inv: J.indexOf(j, M.SEC_INV), stat: J.indexOf(j, M.SEC_STAT), ledger: (() => { try { return J.indexOf(j, M.SEC_LEDGER); } catch { return -1; } })() };
  const texts = { inv: latin(secs[idx.inv]), stat: latin(secs[idx.stat]), ledger: idx.ledger >= 0 ? latin(secs[idx.ledger]) : null };
  const info = M.scan((id) => (id === M.SEC_INV ? texts.inv : id === M.SEC_STAT ? texts.stat : texts.ledger));
  const it = info.items.find((x) => x.kind === kind && (!who || x.character === who));
  if (!it) throw new SaveError(kind === 'cash' ? `${CHARS[who].name} has no wallet in this save` : `this save has no ${kind === 'bank' ? 'checking account boxes' : kind} yet`);
  if (it.value === amount) return { what: `${who ? `${CHARS[who].name} ` : ''}${kind === 'cash' ? 'wallet' : kind} already ${amount}` };
  const log = M.patch(texts, [{ inv: it.inv, kind, value: it.value, to: amount }]);
  for (const k of ['inv', 'stat', 'ledger']) if (idx[k] >= 0) secs[idx[k]] = unlatin(texts[k]);
  return { what: log.map((x) => x.what).join(', ') + (it.experimental ? ' (experimental)' : '') };
}

const EDITS = {
  cash: (j, s, e) => setMoney(j, s, 'cash', e.character, e.amount),
  stash: (j, s, e) => setMoney(j, s, 'stash', null, e.amount),
  bank: (j, s, e) => setMoney(j, s, 'bank', null, e.amount),
  savings: (j, s, e) => setMoney(j, s, 'savings', null, e.amount),
  profile: (j, s, e) => setProfile(j, s, e.character, e.score),
  profileLevel: (j, s, e) => setProfileLevel(j, s, e.character, e.level),
  relationship: (j, s, e) => setRelationship(j, s, e.value),
  relationshipForce: (j, s) => forceRelationship(j, s),
  skill: (j, s, e) => setAttr(j, s, e.character, e.slot, e.value),
  meter: (j, s, e) => setAttr(j, s, e.character, METER_SLOT, e.value),
};

// edits: [{type:'cash', character, amount} | {type:'profile', character, score} | {type:'profileLevel', character, level}
//   | {type:'relationship', value} | {type:'relationshipForce'} | {type:'skill', character, slot, value} | {type:'meter', character, value}]
//   -> { jsav, log }
export function applyEdits(j, edits) {
  const e = J.entries(j), secs = e.map((_, i) => Buffer.from(J.section(j, i)));
  const log = [];
  if (edits.some((x) => x?.type === 'relationship') && edits.some((x) => x?.type === 'relationshipForce')) throw new SaveError('set the relationship or override it, not both');
  for (const ed of edits) {
    const f = EDITS[ed?.type]; if (!f) throw new SaveError(`unknown edit ${ed?.type}`);
    log.push(f(j, secs, ed));
  }
  const out = J.rebuild(j, secs);
  const e2 = J.entries(out);
  if (e2.length !== e.length || e2.some((x, i) => x.id !== e[i].id)) throw new SaveError('section table changed');
  return { jsav: out, log };
}

// The few numbers lists show (stored with every checkpoint, so lists never decode a save).
export function brief(j) {
  const s = summary(j), r1 = (v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : null), p = s.player;
  const pick = (c) => ({ cash: c.cash, wallet: c.wallet, stash: c.stash, checking: c.checking, savings: c.savings, total: c.total, profile: c.profile });
  return { jason: pick(s.characters.jason), lucia: pick(s.characters.lucia), pos: p ? { x: r1(p.x), y: r1(p.y), z: r1(p.z), health: r1(p.health) } : null };
}
