// Port of NotHGM/save-garage tests/test_story_outfits.py (GPL-3.0, with the additional terms in NOTICE): Story outfits
// (1.53.0), ready-made saved outfits built from the game's own looks of Lucia and Jason (outfitdata rows with 'story'):
// every generated outfit on the synthetic save of outfits.test.mjs, written by Saved outfits into free slots and read
// back as the same whole outfit.
//
// Left out: the Writer tests, which run save-garage's tools/gen_gamewardrobe.py (story_rows, read_missions, lit); the one
// that checks how its row is written is kept below on a row of the same shape built here. X.equip.HIDES is equip.HIDES.
// The Outfit editor's check (outfiteditor) is a later port: those parts are todo until it is there.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';

const L = await T.load('outfits', 'items', 'equip');
const LX = await T.load('outfits', 'items', 'outfiteditor');
const run = (name, fn, todo = L.todo) => test(name, { todo: todo || false }, (t) => (todo ? undefined : fn(L.mods, t)));
const runX = (name, fn) => test(name, { todo: LX.todo || false }, (t) => (LX.todo ? undefined : fn(LX.mods, t)));

const D = data('outfitdata');
const OWNER = data('gamelabels').OWNER_LABELS;
const BASE = '44e21c90';
const STORY = D.OUTFITS.filter((o) => o.story);
const GAME_ORIGINALS = ['l-bunny-pyjamas-game', 'l-ch1-blue-crop-jeans-game', 'l-ch1-blue-crop-shorts-game'];
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('writer: story_rows and read_missions', { skip: "runs save-garage's tools/gen_gamewardrobe.py" }, () => {});

run('writer: written as the game writes its own outfit', ({ outfits: O }) => {
  // the row story_rows gives for the first made-up look of save-garage's test: three garments, one in another state
  const r = { kits: [['0000a001', BASE], ['0000a002', '7374b376'], ['0000a003', BASE]], label: 'cbe62f7c', flag: 0, slot: '563e915a' };
  const rec = O.outfit_text(r, 0x563e915a);
  assert.equal(rec, '{"$key":"0x563e915a","$0xfb5bb20d":[{"$0x65121749":{"$data":"0x0000a001"},"$0x3eaddcd7":{"$data":"0x44e21c90"}},'
    + '{"$0x65121749":{"$data":"0x0000a002"},"$0x3eaddcd7":{"$data":"0x7374b376"}},'
    + '{"$0x65121749":{"$data":"0x0000a003"},"$0x3eaddcd7":{"$data":"0x44e21c90"}}],'
    + '"$0x890aca98":[],"$0xce95106e":{"$data":"0xcbe62f7c"},"$0xd690d968":0}');
  assert.ok(O.RECORD.test(rec));
});

run('data: counts and fields', ({ equip }) => {
  const by = { lucia: STORY.filter((o) => o.who === 'lucia'), jason: STORY.filter((o) => o.who === 'jason') };
  assert.ok(by.lucia.length > 150);
  assert.ok(by.jason.length > 120);
  assert.equal(new Set(STORY.map((o) => o.gameOutfit)).size, STORY.length);
  const originals = new Set(D.OUTFITS.filter((o) => GAME_ORIGINALS.includes(o.id)).map((o) => o.gameOutfit));
  assert.ok(!STORY.some((o) => originals.has(o.gameOutfit)));                   // the three PS5-tested ones once
  for (const o of STORY) {
    assert.equal(o.src, 'game', o.id);
    assert.ok(!o.tested, o.id);
    assert.ok(o.title && !o.title.includes('—'), o.id);
    assert.equal(o.id, `${o.who[0]}-look-${o.gameOutfit}`);
    assert.ok(D.OUTFIT_SLOTS.includes(o.slot), o.id);
    assert.ok(o.group, o.id);
    assert.ok(o.notes.length && o.notes[0] === 'Built from the game’s own outfit, without the hair', o.id);
    const kitIds = new Set(o.kits.map(([g]) => g));
    assert.ok(o.descIds.every((g) => kitIds.has(g)), o.id);
    assert.equal(o.descIds.length, o.descWords.length, o.id);
    assert.ok(o.label === 'cbe62f7c' || String(parseInt(o.label, 16)) in OWNER || o.label in D.SHOWN_LABELS, o.id);
    if (o.mission) assert.match(o.title, new RegExp(`^${escape(o.mission)}( \\d{2,3})?$`), o.id);
    else assert.match(o.title, /^(Chapter \d+|Story) look \d{2,3}: /, o.id);
    for (const [g] of o.kits) assert.ok(!equip.HIDES[o.who].has(parseInt(g, 16)), `${o.id} ${g}`);   // never a piece that hid an outfit
  }
  for (const w of ['lucia', 'jason']) {                                         // no two the same, nor a bundled one
    const kits = D.OUTFITS.filter((o) => o.who === w).map((o) => JSON.stringify([...new Set(o.kits.map((k) => k.join(':')))].sort()));
    assert.equal(new Set(kits).size, kits.length, w);
  }
});

run("data: 'all' leaves them out", ({ outfits: O }) => {
  const [adds] = O._choice({ lucia: 'all', jason: 'all' });
  assert.ok(!Object.values(adds).some((ids) => ids.some((i) => O.BY_ID[i].story)));
  assert.ok(GAME_ORIGINALS.every((i) => adds.lucia.includes(i)));
});

// ---------------------------------------------------------------- every outfit
runX("every outfit: the Outfit editor's check accepts every one", ({ outfiteditor: X }) => {
  const b = T.save();
  for (const o of STORY) {
    const edit = { [o.who]: { slots: { '563e915a': { kits: o.kits, label: o.label, flag: 0 } } } };
    assert.deepEqual(X.check(b, edit), { [o.who]: { '563e915a': [] } }, o.id);
  }
});

// Saved outfits writes them ten at a time into the empty listed slots, and the record read back is the outfit; with the
// Outfit editor there (check), the check accepts it again in the slot it went into and sees nothing to change.
function every(O, X) {
  for (const who of ['lucia', 'jason']) {
    const mine = STORY.filter((o) => o.who === who);
    for (let k = 0; k < mine.length; k += 10) {
      const batch = mine.slice(k, k + 10);
      const b = T.save();
      const [out, log] = O.apply(b, { [who]: batch.map((o) => o.id) });
      assert.deepEqual(log.at(-1).outfits, [...batch].sort((x, y) => O.ORDER[who].indexOf(x.id) - O.ORDER[who].indexOf(y.id)).map((o) => o.id));
      const c = O.read(out).characters.find((x) => x.key === who);
      const ids = new Set(batch.map((o) => o.id));
      const at = Object.fromEntries(c.outfits.filter((x) => ids.has(x.id)).map((x) => [x.id, x.at]));
      assert.ok(Object.values(at).every(Boolean), JSON.stringify(at));
      const t = new fl.Save(out).text(O.SEC);
      const recs = O._slots(t, O._layout(t)[who]);
      const edit = { [who]: { slots: {} } };
      for (const o of batch) {
        assert.equal(recs.get(parseInt(at[o.id], 16)), O.outfit_text(o, parseInt(at[o.id], 16)), o.id);
        edit[who].slots[at[o.id]] = { kits: o.kits, label: o.label, flag: 0 };
      }
      if (!X) continue;
      assert.deepEqual(X.check(out, edit), { [who]: Object.fromEntries(Object.keys(edit[who].slots).map((s) => [s, []])) });
      T.same(assert, X.apply(out, edit), out);                                  // the editor sees nothing to change
    }
  }
}
run('every outfit: written by Saved outfits and read back', ({ outfits: O }) => every(O, null));
runX('every outfit: read back and accepted by the Outfit editor', ({ outfits: O, outfiteditor: X }) => every(O, X));
