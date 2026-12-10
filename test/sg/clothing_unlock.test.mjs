// Port of NotHGM/save-garage tests/test_clothing_unlock.py (GPL-3.0, with the additional terms in NOTICE): unlocking every
// garment and every outfit for Lucia and Jason (items.clothing_ids / clothing_choice / clothing_status with outfits'
// 'all'), on the small synthetic save of outfits.test.mjs (nothing from a real save): a garment is owned exactly when the
// character has a wardrobe-list row for it, one edit gives both characters every catalogue garment, the outfits'
// garments come with them, the same edit again changes nothing, and a character whose inventory can't be read is refused.
//
// savedit.apply({'items': X}) is items.apply(X); savedit.apply({'items': X, 'outfits': Y}) is items.apply then
// outfits.apply, the order savedit.apply runs them in.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';

const L = await T.load('items', 'outfits');
const run = (name, fn, todo = L.todo) => test(name, { todo: todo || false }, (t) => (todo ? undefined : fn(L.mods, t)));
const D = data('outfitdata');
const CATALOG = data('itemcatalog').ITEMS;

// savedit.apply's items step, then its outfits step
function both({ items, outfits: O }, b, edits) {
  let log = [];
  if (edits.items) { const r = items.apply(b, edits.items); b = r[0]; log = log.concat(r[1]); }
  if (edits.outfits) { const r = O.apply(b, edits.outfits); b = r[0]; log = log.concat(r[1]); }
  return [b, log];
}

// ---------------------------------------------------------------- Data
run('data: ids', ({ items }) => {
  for (const [who, code] of [['lucia', 'L'], ['jason', 'J']]) {
    const ids = items.clothing_ids(who);
    assert.equal(ids.length, new Set(ids).size);
    assert.ok(ids.length > 1300);
    for (const i of ids) {
      const e = items.ITEMS.get(parseInt(i, 16));
      assert.equal(e.l, 4);                                                     // the wardrobe list only
      assert.ok(e.c.includes(code));                                            // never the other character's garment
      assert.ok(e.k === 'clothing' || e.k === 'piercing');
    }
    assert.equal(ids.length, CATALOG.filter((e) => e.l === 4 && e.c.includes(code) && !e.tg.includes('itemdb')).length);   // 1.52.0
  }
});

run("data: the outfits' garments are covered", ({ items, outfits: O }) => {
  // every catalogue garment an outfit holds is among the garments one unlock gives (not the story outfits', which hold
  // items the item database alone has: Saved outfits adds those with the outfit)
  for (const who of ['lucia', 'jason']) {
    const ids = new Set(items.clothing_ids(who));
    for (const o of D.OUTFITS) {
      if (o.who !== who || o.story) continue;
      for (const [g] of o.kits) {
        if (O._catalog(g, who) && items.ITEMS.get(parseInt(g, 16)).l === 4) assert.ok(ids.has(g), `${o.id} ${g}`);
      }
    }
  }
});

run('data: choice', ({ items }) => {
  const all = items.clothing_choice().add;
  assert.equal(all.length, items.clothing_ids('lucia').length + items.clothing_ids('jason').length);
  assert.deepEqual(new Set(all.map((a) => a.owner)), new Set(['lucia', 'jason']));
  assert.deepEqual(new Set(items.clothing_choice('jason').add.map((a) => a.owner)), new Set(['jason']));
});

// ---------------------------------------------------------------- Unlock
const base = () => T.save({ lucia: T.own_outfit(), lucia_owned: T.OWN });

run('status before and after', ({ items }) => {
  const b = base();
  let st = items.clothing_status(b);
  assert.deepEqual([st.lucia.owned, st.jason.owned], [2, 0]);
  assert.equal(st.lucia.missing, st.lucia.total - 2);
  const [out, log] = items.apply(b, items.clothing_choice());
  st = items.clothing_status(out);
  for (const who of ['lucia', 'jason']) {
    assert.equal(st[who].missing, 0);
    assert.equal(st[who].owned, st[who].total);
  }
  assert.deepEqual(new Set(log.filter((x) => x.what === 'items').map((x) => x.character)), new Set(['lucia', 'jason']));
  T.same(assert, items.apply(out, items.clothing_choice()), out);               // nothing is added twice
});

run('one character', ({ items }) => {
  const [out] = items.apply(base(), items.clothing_choice('jason'));
  const st = items.clothing_status(out);
  assert.equal(st.jason.missing, 0);
  assert.equal(st.lucia.owned, 2);                                              // Lucia untouched
});

run('clothing and outfits together', (mods) => {
  const { items, outfits: O } = mods;
  const edits = { items: items.clothing_choice(), outfits: { lucia: 'all', jason: 'all' } };
  const [out] = both(mods, base(), edits);
  const c = T.chars(O, out);
  assert.deepEqual([c.lucia.free, c.jason.free], [0, 0]);
  for (const who of ['lucia', 'jason']) {
    for (const o of c[who].outfits) {
      if (o.story) continue;                                                    // the story outfits: 'all' leaves them out
      for (const g of o.garments) if (g.catalog) assert.ok(g.owned, `${o.id} ${g.id}`);
    }
  }
  assert.equal(items.clothing_status(out).lucia.missing, 0);
  T.same(assert, both(mods, out, edits), out);
  assert.ok(new fl.Save(out).text(O.SEC));                                      // still parses, container rebuilt
});

run('a refused inventory', ({ items }) => {
  const s = new fl.Save(T.save({ lucia_owned: T.OWN }));
  s.set_text(items.SEC, T.replace1(s.text(items.SEC), '"$0xd3f59a5e"', '"$0xd3f59a5f"'));
  const broken = s.build();
  assert.deepEqual(Object.fromEntries(Object.entries(items.clothing_status(broken)).map(([w, v]) => [w, v.problem ?? null])),
    { lucia: 'items_layout', jason: 'items_layout' });
});
