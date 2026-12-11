// Port of NotHGM/save-garage tests/test_wardrobecheck.py (lib/sg/wardrobecheck.mjs, 1.52.0): the clothes an earlier
// download's saved edit added are looked for in every save of a new download, and the page is told when no save has
// them ('missing') or another save does ('elsewhere'). On the small synthetic save of test_outfits (wardrobesynth), and
// read only on the real saves. The Python's App tests drive save-garage's app.py (its download folders): SaVIt's server
// is its own, so only their given() check is ported. The Python edits through savedit.apply (a later port), which hands
// the 'items' choice to items.apply: here items.apply directly.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './wardrobesynth.mjs';
import { realSaves } from './real.mjs';

const MANUAL = 'sdimg_SAVEDATASARC0009', AUTO = 'sdimg_sce_sdmemory';
const L = await T.load('items', 'wardrobecheck');
const run = (name, fn, opts = {}) => test(name, { todo: L.todo || false, ...opts }, () => (L.todo ? undefined : fn(L.mods)));

let fixture;
function setUp({ items, wardrobecheck: W }) {
  if (fixture) return fixture;
  const orig = T.save({ lucia: T.own_outfit(), lucia_owned: T.OWN });
  const choice = items.clothing_choice();
  const [edited] = items.apply(orig, choice);
  return (fixture = { orig, choice, edited, earlier: { file: MANUAL, download: '20261205-220000', garments: W.added({ items: choice }) } });
}

run('added is clothing only', (m) => {
  const { items, wardrobecheck: W } = m, { earlier } = setUp(m);
  const g = W.added({ items: { add: [{ owner: 'lucia', item: items.clothing_ids('lucia')[0] }, { owner: 'jason', item: 'zz' },
    { owner: 'nobody', item: '00000000' }] }, money: [] });
  assert.equal(W.total(g), 1);
  assert.equal(W.total(W.added(null)), 0);
  assert.equal(W.total(W.added({ items: 'all' })), 0);
  assert.ok(W.total(earlier.garments) > 1000);
});

run('missing', (m) => {             // the PS5 sent back only saves without the clothes: scaryie's case
  const { wardrobecheck: W } = m, { earlier, orig } = setUp(m);
  const r = W.check(earlier, [[MANUAL, orig], [AUTO, () => orig]]);
  assert.deepEqual([r.status, r.file, r.holding], ['missing', MANUAL, []]);
});

run('present', (m) => {
  const { wardrobecheck: W } = m, { earlier, orig, edited } = setUp(m);
  const r = W.check(earlier, [[MANUAL, edited], [AUTO, orig]]);
  assert.deepEqual([r.status, r.holding], ['present', [MANUAL]]);
});

run('elsewhere', (m) => {          // the edit is on the PS5, in another slot than the one edited
  const { wardrobecheck: W } = m, { earlier, orig, edited } = setUp(m);
  const r = W.check(earlier, [[MANUAL, orig], [AUTO, edited]]);
  assert.deepEqual([r.status, r.holding], ['elsewhere', [AUTO]]);
});

run('a few dropped still count', (m) => {
  const { wardrobecheck: W } = m, { earlier, edited } = setUp(m);
  const g = Object.fromEntries(Object.entries(earlier.garments).map(([w, v]) => [w, new Set(v)]));
  g.lucia.add(0x0badf00d);                                         // one the save never got: under 10 % of what was added
  assert.equal(W.check({ ...earlier, garments: g }, [[MANUAL, edited]]).status, 'present');
});

run('nothing to check', (m) => {
  const { wardrobecheck: W } = m, { earlier, orig } = setUp(m);
  assert.equal(W.check(null, [[MANUAL, orig]]).status, null);
  const few = { lucia: new Set([...earlier.garments.lucia].slice(0, W.MIN_GARMENTS - 1)), jason: new Set() };
  assert.equal(W.check({ ...earlier, garments: few }, [[MANUAL, orig]]).status, null);
});

run('an unreadable save makes a missing result inconclusive', (m) => {
  const { wardrobecheck: W } = m, { earlier } = setUp(m);
  assert.equal(W.check(earlier, [[MANUAL, Buffer.from('JSAV not a save', 'latin1')]]).status, 'unchecked');
  const gone = () => { const e = new Error('ENOENT: no such file'); e.errno = -2; e.code = 'ENOENT'; e.syscall = 'open'; throw e; };
  assert.equal(W.check(earlier, [[MANUAL, gone]]).status, 'unchecked');   // a save that can't be read from disk
});

run('a skipped save makes a missing result inconclusive', (m) => {
  const { wardrobecheck: W } = m, { earlier, orig, edited } = setUp(m);
  assert.equal(W.check(earlier, [[MANUAL, orig]], true).status, 'unchecked');
  assert.equal(W.check(earlier, [[MANUAL, edited]], true).status, 'present');
});

run('given is what the edited copy got', (m) => {
  // the edit's own copies say what it gave: not the two garments Lucia had already
  const { wardrobecheck: W } = m, { choice, orig, edited } = setUp(m);
  const edits = { items: choice };
  const asked = W.added(edits), got = W.given(edits, orig, edited);
  assert.equal(W.total(asked) - W.total(got), T.OWN.length);
  assert.deepEqual(W.given(edits, orig, null), asked);              // without both copies: what it asked for
  assert.deepEqual(W.given(edits, Buffer.from('JSAV', 'latin1'), edited), asked);
});

run('holds', ({ wardrobecheck: W }) => {
  const g = { lucia: new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), jason: new Set() };
  assert.equal(W.holds(null, g), false);
  assert.equal(W.holds({ lucia: 9, jason: 0 }, g), true);
  assert.equal(W.holds({ lucia: 8, jason: 0 }, g), false);
});

run('real saves: read only, every save readable, an edit found where it was made', ({ items, wardrobecheck: W }) => {
  for (const { slot, jsav } of realSaves()) {
    const have = W._have(jsav);
    assert.ok(have && have.lucia instanceof Set && have.jason instanceof Set, slot);
    const choice = { add: items.clothing_choice(null, false, false).add.slice(0, 40) };
    const [edited] = items.apply(jsav, choice);                       // in memory only
    const got = W.given({ items: choice }, jsav, edited);
    const earlier = { file: slot, download: 'real', garments: got };
    const r = W.check(earlier, [[slot, edited], ['orig', jsav]]);
    if (W.total(got) >= W.MIN_GARMENTS) assert.deepEqual([r.status, r.holding], ['present', [slot]], slot);
    else assert.equal(r.status, null, slot);
  }
}, { skip: !realSaves().length && 'no real saves on this computer' });
