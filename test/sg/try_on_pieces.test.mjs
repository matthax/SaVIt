// Port of NotHGM/save-garage tests/test_try_on_pieces.py: other characters' pieces offered to try on in the Outfit editor
// (1.53.1, items.TRY_ON, experimental): the Costume Bondage suit c98f25b5, Jason only. Display data (name, family,
// category, search words) for the page; never a catalogue item, so never added to a wardrobe; an outfit holding it is
// written only through the outfit's allowUnwritten, refused plainly without, and refused on Lucia. The search checks
// (save-garage's ui/garmentsearch.js) and the page's words in every language are save-garage's page, not ported. The edit
// checks need the Outfit editor (outfiteditor, a later port): todo until then; they call outfiteditor.apply with the
// outfitEditor part of the choice, as savedit.apply (a later port) hands it over.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as F from '../../lib/sg/garmentfamilies.mjs';
import * as GN from '../../lib/sg/garmentnames.mjs';
import * as T from './wardrobesynth.mjs';

const SUIT = 'c98f25b5';
const EMPTY = '563e915a';                                          // an outfit slot, empty in the fixture
const run = (name, L, fn) => test(name, { todo: L.todo || false }, () => (L.todo ? undefined : fn(L.mods)));
const lazy = (mod, name) => (typeof mod[`${name}_`] === 'function' ? mod[`${name}_`]() : mod[name]);
const LI = await T.load('items'), LG = await T.load('items', 'garments');

function edit(who, allow = null) {
  const target = { kits: [[SUIT, '44e21c90']], label: 'cbe62f7c' };
  if (allow !== null) target.allowUnwritten = allow;
  return { outfitEditor: { [who]: { slots: { [EMPTY]: target } } } };
}
function refusal(fn) {
  try { fn(); } catch (e) { if (e.code !== undefined) return [e.code, e.detail ?? null]; throw e; }
  return null;
}

run('the entry', LI, ({ items }) => {
  const t = lazy(items, 'TRY_ON')[SUIT];
  assert.deepEqual([t.who, t.cat], ['jason', 'full']);
  assert.deepEqual(items.catalog().tryOn[SUIT], t);
  assert.ok(!items.ITEMS.has(parseInt(SUIT, 16)));                // never a wardrobe item
  assert.ok(!items.clothing_ids('jason').includes(SUIT));
  assert.equal(fl.joaat('costumebondage_mr1_000_compression_ws00_full'), 0xa47dda01);   // its drawable, mr1
});

test('name and family', () => {
  assert.equal(GN.label(SUIT), 'Bondage suit (costume)');
  const f = F.family(SUIT);
  assert.deepEqual([f.who, f.model, f.items], ['jason', 'costumebondage_mr1_000', [SUIT]]);
  assert.deepEqual(F.VARIANTS[SUIT].slice(1, 4), ['black', 'derived', '#0b0b0b']);
});

run('name, family and notes on the page', LG, ({ items, garments }) => {
  assert.equal(items.catalog().labels[SUIT][4], 'costume');
  const g = garments.info(SUIT);
  assert.deepEqual([g.label, g.who, g.cat, g.inCatalogue], ['Bondage suit (costume)', ['jason'], 'costume', false]);
  assert.ok(g.note.includes('may not stay on'));
  for (const s of [g.note, GN.label(SUIT)]) assert.ok(!s.includes('—'));
});

const LX = await T.load('outfiteditor');
run('edit: refused plainly without experimental', LX, ({ outfiteditor: X }) => {
  const b = T.save();
  for (const allow of [null, false]) assert.deepEqual(refusal(() => X.apply(b, edit('jason', allow).outfitEditor)), ['unverified_garment', SUIT]);
});
run('edit: applies with the outfits allow', LX, ({ outfiteditor: X }) => {
  const b = T.save();
  const [out, log] = X.apply(b, edit('jason', true).outfitEditor);
  const c = X.read(out).characters.find((x) => x.key === 'jason');
  const kits = c.slots.find((s) => s.slot === EMPTY).kits;
  assert.deepEqual(kits.map((k) => [k.id, k.state, k.label]), [[SUIT, '44e21c90', 'Bondage suit (costume)']]);
  const oe = log.filter((x) => x.what === 'outfits');
  assert.deepEqual(oe[oe.length - 1].unverified, ['unwritten_garment']);
  assert.deepEqual(log.filter((x) => x.what === 'items'), []);
  assert.equal(X.apply(out, edit('jason', true).outfitEditor)[0], out);
});
run('edit: never on Lucia', LX, ({ outfiteditor: X }) => {
  const b = T.save();
  for (const allow of [null, true]) assert.deepEqual(refusal(() => X.apply(b, edit('lucia', allow).outfitEditor)), ['not_compatible', SUIT]);
});
run('edit: piece status for the page', LX, ({ outfiteditor: X }) => {
  const b = T.save();
  const pieces = (allow) => X.check_pieces(b, edit('jason', allow).outfitEditor).jason[EMPTY][SUIT];
  assert.deepEqual(pieces(null), ['unverified_garment']);
  assert.deepEqual(pieces(true), ['unwritten_garment']);
});
