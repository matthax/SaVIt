// Tryhard and modded outfits (moddedlooks, 1.53.0): port of save-garage tests/test_modded_looks.py. Every look, put into
// a free outfit slot of the saved-outfits test's synthetic save (nothing from a real save), passes the Outfit editor's own
// check without acknowledgeUnverified or allowUntested; only the looks that say so need allowUnwritten; none holds a
// piece a PS5 showed hiding an outfit or dropped; apply writes it and the record read back is the look; its share code
// reads back as the look. Needs lib/sg/moddedlooks.mjs, outfiteditor.mjs, outfitshare.mjs and garmentdrops.mjs (todo
// until they exist). Its Page class (ui/app.js and the translations) is not ported: SaVIt's page is not save-garage's.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import { data } from '../../lib/sg/data.mjs';
import { loads } from '../../lib/sg/py.mjs';
import * as T from './wardrobesynth.mjs';
import { load, code } from './wardrobesynth.mjs';

const { mods: { equip, garmentdrops, moddedlooks: M, outfiteditor: X, outfits: O, outfitshare: S }, todo } =
  await load('equip', 'garmentdrops', 'moddedlooks', 'outfiteditor', 'outfits', 'outfitshare', 'items');
const FREE = '563e915a';                                          // an outfit slot, empty in the fixture
const has = (c, x) => (c instanceof Set || c instanceof Map ? c.has(x) : Array.isArray(c) ? c.includes(x) : Object.hasOwn(c, x));

function edit(lk, slot = FREE, allow = null) {
  const t = M.target(lk);
  if (allow === false) delete t.allowUnwritten;
  return { [lk.who]: { slots: { [slot]: t } } };
}

test('how many', { todo }, () => {
  for (const who of ['lucia', 'jason']) {
    const n = M.LOOKS.filter((lk) => lk.who === who && lk.group !== 'costume').length;
    assert.ok(n >= 10 && n <= 20, `${who} ${n}`);
    const co = M.LOOKS.filter((lk) => lk.who === who && lk.group === 'costume').length;
    assert.ok(co >= 5 && co <= 20, `${who} ${co}`);               // 1.54.0: the costume looks
  }
  assert.equal(new Set(M.LOOKS.map((lk) => lk.id)).size, M.LOOKS.length);
  assert.deepEqual(new Set(M.LOOKS.map((lk) => lk.group ?? null)), new Set([null, 'costume']));
});

test("every look passes the outfit editor's check", { todo }, () => {
  const b = T.save({});
  for (const lk of M.LOOKS) {
    const got = X.check(b, edit(lk))[lk.who][FREE];
    // nothing to acknowledge; only the allow switch's own code, and only where the look sets it
    assert.deepEqual(got.filter((c) => !has(X.ALLOWED_CODES, c)), [], lk.id);
    assert.ok(!got.includes('untested_state'), lk.id);
    if (got.length) assert.ok(lk.allowUnwritten, lk.id);
  }
});

test('allowUnwritten only where it is needed', { todo }, () => {
  const b = T.save({});
  for (const lk of M.LOOKS) {
    const refused = code(() => X.check(b, edit(lk, FREE, false)));
    if (lk.allowUnwritten) {
      assert.ok(['unowned_garment', 'unverified_garment'].includes(refused), lk.id);
      assert.ok(['costume_piece', 'costume_mix', 'costume_plus', 'try_on'].some((c) => lk.combos.includes(c)), lk.id);
    } else assert.equal(refused, null, lk.id);
  }
});

test('never a PS5-proven refusal', { todo }, () => {
  const by = Object.fromEntries(data('outfitdata').OUTFITS.map((o) => [o.id, o]));
  for (const lk of M.LOOKS) {
    const own = new Set(lk.base ? by[lk.base].kits.map(([g]) => g) : []);
    for (const [g] of lk.kits) {
      const h = parseInt(g, 16);
      assert.ok(!has(X.HIDES_ANY, h), `${lk.id} ${g}`);
      assert.ok(!equip.HIDES[lk.who].has(h), `${lk.id} ${g}`);
      if (!own.has(g)) {                                          // a game outfit's own pieces are as the game wrote them
        assert.ok(!has(garmentdrops.DROPPED, h), `${lk.id} ${g}`);
        assert.notEqual(g, 'a66d06e4', lk.id);                    // in each of Jason's outfits that went missing
      }
    }
    assert.equal(new Set(lk.kits.map(([g]) => g)).size, lk.kits.length, lk.id);
  }
});

test('written and read back', { todo }, () => {
  for (const lk of M.LOOKS) {
    const b = T.save({});
    const [out, log] = X.apply(b, edit(lk));
    assert.equal(log.at(-1).what, 'outfits', lk.id);
    const t = new fl.Save(out).text(O.SEC);
    const recs = X._recs(X._entry(loads(t), lk.who));
    const [kits, label, flag] = recs instanceof Map ? recs.get(parseInt(FREE, 16)) : recs[parseInt(FREE, 16)];
    assert.deepEqual(kits.map(([g, s]) => [X._hex(g), X._hex(s)]), lk.kits, lk.id);
    assert.deepEqual([X._hex(label), Number(flag)], [M.GENERIC, 0], lk.id);
    const [again, log2] = X.apply(out, edit(lk));                 // the same again changes nothing
    assert.ok(again.equals(out), lk.id);
    assert.deepEqual(log2, [], lk.id);
  }
});

test('share codes', { todo }, () => {
  const r = M.read();
  for (const [who, looks] of Object.entries(r.looks)) {
    for (const x of looks) {
      const d = S.decode(x.code);
      assert.deepEqual([d.character, d.label, d.flag, d.kits], [who, M.GENERIC, 0, x.target.kits], x.id);
    }
  }
});

test('experimental and evidence', { todo }, () => {
  for (const lk of M.LOOKS) {
    assert.ok(lk.combos.every((c) => Object.hasOwn(M.COMBOS, c)), lk.id);
    assert.equal(M.experimental(lk), Boolean(lk.allowUnwritten) || lk.combos.length > 0, lk.id);
  }
  for (const [k, c] of Object.entries(M.COMBOS)) {
    assert.ok(['ps5', 'game', 'untested'].includes(c.evidence), k);
    assert.ok(c.note && !c.note.includes('—') && c.note.length < 160, k);
  }
  assert.ok(M.LOOKS.some((lk) => !M.experimental(lk)));
  assert.deepEqual(new Set(M.LOOKS.filter((lk) => lk.anime).map((lk) => lk.who)), new Set(['lucia']));
});

test('built on whole game outfits', { todo }, () => {
  const by = Object.fromEntries(data('outfitdata').OUTFITS.map((o) => [o.id, o]));
  for (const lk of M.LOOKS) {
    if (!lk.base) continue;
    const o = by[lk.base];
    assert.equal(o.who, lk.who, lk.id);
    assert.deepEqual(lk.kits.slice(0, o.kits.length), o.kits.map((k) => [...k]), lk.id);
  }
});

test('page: the group, its path, translations', { skip: "reads save-garage's ui/app.js and ui/i18n: not SaVIt's page" }, () => {});
