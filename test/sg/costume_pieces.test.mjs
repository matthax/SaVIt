// Port of NotHGM/save-garage tests/test_costume_pieces.py: other characters' costume pieces to try on (1.54.0,
// tryonpieces, merged into items.TRY_ON) and the costume looks built with them (moddedlooks, group 'costume', a later
// port). Display data (names, families, notes, search words); never a catalogue item, so never added to a wardrobe; an
// outfit holding one is written only with the outfit's allowUnwritten, refused plainly without, and refused on the other
// character. The search and page checks (save-garage's ui/garmentsearch.js, ui/app.js, translations) are left out:
// Savit's page is its own. The edit checks need outfiteditor and the looks moddedlooks (later ports): todo until then.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as F from '../../lib/sg/garmentfamilies.mjs';
import * as GN from '../../lib/sg/garmentnames.mjs';
import * as P from '../../lib/sg/tryonpieces.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';

const GAME_ITEMS = new Set(data('gamewardrobeitems').GAME_ITEMS);
const DROPPED = new Set(data('garmentdrops').DROPPED.map((h) => parseInt(h, 16)));
const EMPTY = '563e915a';
const BODY = { jason: 'mr1', lucia: 'fr1' }, OTHER = { jason: 'lucia', lucia: 'jason' };
const run = (name, L, fn) => test(name, { todo: L.todo || false }, () => (L.todo ? undefined : fn(L.mods)));
const lazy = (mod, name) => (typeof mod[`${name}_`] === 'function' ? mod[`${name}_`]() : mod[name]);
const flat = (x) => [...(x instanceof Map ? x.values() : Object.values(x))].flatMap((v) => [...(v instanceof Map ? v.keys() : v)]);   // equip.HIDES' ids
const hex = (x) => fl.hexid(x);

function edit(who, kits, allow = null) {
  const target = { kits, label: 'cbe62f7c' };
  if (allow !== null) target.allowUnwritten = allow;
  return { outfitEditor: { [who]: { slots: { [EMPTY]: target } } } };
}
function refusal(fn) {
  try { fn(); } catch (e) { if (e.code !== undefined) return [e.code, e.detail ?? null]; throw e; }
  return null;
}

test('pieces: how many and whose', () => {
  assert.equal(P.PIECES.length, Object.keys(P.BY_ID).length);
  assert.ok(P.PIECES.filter((p) => p.who === 'jason').length >= 40);
  assert.ok(P.PIECES.filter((p) => p.who === 'lucia').length >= 15);
  for (const p of P.PIECES) {
    assert.ok(p.drawable.includes(`_${BODY[p.who]}_`), p.id);           // made for that character's body
    assert.ok((p.model + '_').includes(`_${BODY[p.who]}_`), p.id);
    assert.ok(['full', 'tops', 'bottoms', 'shoes', 'hats', 'glasses', 'under', 'other'].includes(p.cat), p.id);
    assert.ok([P.BASE, P.LACED].includes(p.state), p.id);
  }
  const t = P.try_on();
  for (const p of P.PIECES) assert.deepEqual(t[p.id], { who: p.who, cat: p.cat, words: p.words, ...(p.sub ? { sub: p.sub } : {}) });
});

run('pieces: in items.TRY_ON with the 1.53.1 suit', await T.load('items'), ({ items }) => {
  const TRY_ON = lazy(items, 'TRY_ON');
  for (const p of P.PIECES) assert.deepEqual(TRY_ON[p.id], { who: p.who, cat: p.cat, words: p.words, ...(p.sub ? { sub: p.sub } : {}) }, p.id);
  assert.ok('c98f25b5' in TRY_ON);
});

run('pieces: never a wardrobe item or a refused piece', await T.load('items', 'equip'), ({ items, equip }) => {
  const hides = new Set(flat(lazy(equip, 'HIDES')));
  for (const p of P.PIECES) {
    const i = parseInt(p.id, 16);
    assert.ok(!items.ITEMS.has(i), p.id);
    assert.ok(!GAME_ITEMS.has(p.id), p.id);                            // not in the game's item database either
    assert.equal(DROPPED.has(i), p.dropped, p.id);                     // 1.55.0: only the dropped masks
    assert.ok(!hides.has(i), p.id);
    assert.ok(!items.clothing_ids(p.who).includes(p.id), p.id);
  }
});

test('pieces: internal names match their ids', () => {
  const named = P.PIECES.filter((p) => p.internal);
  assert.ok(named.length >= 45);
  for (const p of named) {
    assert.equal(hex(fl.joaat(p.internal)), p.id, p.id);
    assert.ok(p.internal.startsWith('garment_'), p.id);
  }
  assert.equal(hex(fl.joaat('garment_costumeanimal_mr1_004_003_006')), '6df7e091');
  assert.equal(hex(fl.joaat('costumetail_mr1_000_compression_ws00_full')), '80051ac2');
});

test('pieces: names and families', () => {
  for (const p of P.PIECES) {
    assert.equal(GN.label(p.id), p.name, p.id);
    assert.equal(GN.LABELS[p.id][4], 'costume', p.id);
    const f = F.family(p.id);
    assert.deepEqual([f.who, f.model], [p.who, p.model], p.id);
    assert.ok(f.items.includes(p.id), p.id);
    for (const s of [P.note(p), p.name, ...p.words]) assert.ok(!s.includes('—'), p.id);
  }
  // the Mascot costume's other colours join its families
  assert.deepEqual(F.family('408405aa').items.slice(0, 1), ['6df7e091']);
  assert.equal(F.family('c69879c5').key, F.family('b6f2da7a').key);
});

run('pieces: names, families and notes on the page', await T.load('items', 'garments'), ({ items, garments }) => {
  const labels = items.catalog().labels;
  for (const p of P.PIECES) {
    assert.equal(labels[p.id][4], 'costume', p.id);
    const g = garments.info(p.id);
    assert.deepEqual([g.label, g.who, g.inCatalogue], [p.name, [p.who], false], p.id);
    assert.ok(g.note.includes('may not stay on'), p.id);
    assert.ok(g.note.includes(p.dropped ? 'a PS5 dropped it' : 'other characters only'), p.id);
    assert.ok(!g.note.includes('—'), p.id);
  }
  assert.ok(garments.info('764295ab').note.includes('came off even from a car trunk'));
});

run('pieces: trunk tip for masks, not mascot heads', await T.load('outfits'), ({ outfits: O }) => {
  assert.ok(O.trunk_piece('04912531'));                                // rabbit mask
  assert.ok(O.trunk_piece('7f442986'));                                // Lucia's bunny masquerade mask
  for (const g of ['c69879c5', '764295ab', 'f253ef95', 'b6f2da7a', '5275975e']) assert.ok(!O.trunk_piece(g), g);
  const ids = new Set(O.trunk_ids());
  assert.ok(ids.has('04912531') && ids.has('c961c1de'));
});

const LX = await T.load('outfiteditor');
run('edit: each piece only with the outfits allow and only on its character', LX, ({ outfiteditor: X }) => {
  const b = T.save();
  for (const p of P.PIECES) {
    const kits = [[p.id, p.state]];
    const pieces = (who, allow) => X.check_pieces(b, edit(who, kits, allow).outfitEditor)[who][EMPTY][p.id];
    assert.deepEqual(pieces(p.who, null), ['unverified_garment'], p.id);
    assert.deepEqual(pieces(p.who, true), ['unwritten_garment'], p.id);
    assert.deepEqual(pieces(OTHER[p.who], true), ['not_compatible'], p.id);
  }
});
run('edit: written with the allow and refused without', LX, ({ outfiteditor: X }) => {
  const b = T.save();
  for (const pid of ['8a8f4553', '7f442986']) {                         // the mermaid tail, Lucia's bunny mask
    const p = P.BY_ID[pid], kits = [[pid, p.state]];
    assert.deepEqual(refusal(() => X.apply(b, edit(p.who, kits).outfitEditor)), ['unverified_garment', pid]);
    assert.deepEqual(refusal(() => X.apply(b, edit(OTHER[p.who], kits, true).outfitEditor)), ['not_compatible', pid]);
    const [out, log] = X.apply(b, edit(p.who, kits, true).outfitEditor);   // savedit.apply's outfitEditor part
    const c = X.read(out).characters.find((x) => x.key === p.who);
    assert.deepEqual(c.slots.find((s) => s.slot === EMPTY).kits.map((k) => [k.id, k.label]), [[pid, p.name]]);
    assert.deepEqual(log.filter((x) => x.what === 'items'), []);
  }
});

const LM = await T.load('items', 'moddedlooks', 'outfiteditor');
const costume = (M) => M.LOOKS.filter((lk) => lk.group === 'costume');
run('looks: furry and other costume looks for both', LM, ({ items, moddedlooks: M }) => {
  const TRY_ON = lazy(items, 'TRY_ON'), furry = { jason: 0, lucia: 0 };
  for (const lk of costume(M)) {
    if (lk.kits.some(([g]) => (TRY_ON[g]?.words || []).includes('furry') || ['ad37e894', '6df7e091'].includes(g))) furry[lk.who] += 1;
  }
  assert.ok(furry.jason >= 5);
  assert.ok(furry.lucia >= 3);
  for (const who of ['jason', 'lucia']) assert.ok(costume(M).filter((lk) => lk.who === who).length >= 8);
});
run('looks: try-on looks are experimental and say why', LM, ({ items, moddedlooks: M }) => {
  const TRY_ON = lazy(items, 'TRY_ON');
  for (const lk of costume(M)) {
    const uses = lk.kits.map(([g]) => g).filter((g) => g in TRY_ON);
    if (uses.length) {
      assert.ok(lk.allowUnwritten, lk.id);
      assert.ok(lk.combos.includes('try_on'), lk.id);
      assert.ok(M.experimental(lk), lk.id);
      for (const g of uses) assert.equal(TRY_ON[g].who, lk.who, lk.id);
    }
    const heads = uses.filter((g) => TRY_ON[g].words.includes('mascot head'));
    assert.equal(Boolean(heads.length), lk.combos.includes('mascot_head'), lk.id);
  }
});
run('looks: pass the check with the allow only', LM, ({ moddedlooks: M, outfiteditor: X }) => {
  const b = T.save();
  for (const lk of costume(M)) {
    const got = X.check(b, { [lk.who]: { slots: { [EMPTY]: M.target(lk) } } })[lk.who][EMPTY];
    assert.deepEqual([...got].filter((c) => !X.ALLOWED_CODES.includes(c)), [], lk.id);
    assert.ok(!got.includes('untested_state'), lk.id);
  }
});
run('looks: trunk tip on masked looks', LM, ({ moddedlooks: M }) => {
  const r = Object.fromEntries(Object.values(M.read().looks).flat().map((lk) => [lk.id, lk]));
  assert.deepEqual(r['j-co-bunny'].trunkPieces, ['04912531']);
  assert.deepEqual(r['l-co-bunny'].trunkPieces, ['7f442986']);
  assert.deepEqual(r['j-co-mascot-orange'].trunkPieces, []);
  assert.deepEqual(r['j-co-doctor'].trunkPieces, ['a5897208']);
  assert.deepEqual(new Set(Object.values(r).map((lk) => lk.group)), new Set(['modded', 'costume']));
});
