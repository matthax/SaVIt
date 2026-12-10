// Port of NotHGM/save-garage tests/test_garment_queries.py (1.53.0): player-style clothes searches. The Python runs
// save-garage's page matcher (ui/garmentsearch.js, through node in a subprocess) over a corpus built from the engine's
// tables, and reads ui/app.js for the page's category words: both are save-garage's page code, not ported and never run
// (Savit's page is its own). What is ported is the engine side: the corpus each garment gives the search (corpus(),
// as the Python builds it) and, for each query the players typed, that the garment the page must rank first is there
// with the words that find it, and that the queries with no match (prison clothes, a rat mask, the removed waist bags'
// words) have no garment to find.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../../lib/sg/garmentfamilies.mjs';
import * as GN from '../../lib/sg/garmentnames.mjs';
import * as P from '../../lib/sg/tryonpieces.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';

const CAT = Object.fromEntries(data('itemcatalog').ITEMS.map((e) => [e.id, e.cat]));
// the page's search words for a catalogue category (ui/app.js GG3_CAT_WORD) and the category's name (GG3_CAT_LABEL,
// else WD_CATS' name), as the Python test reads them from ui/app.js
const CAT_WORD = { tops: 'top', bottoms: 'bottom', shoes: 'shoe', hats: 'hat', glasses: 'glasses', jewellery: 'jewellery',
  underwear: 'underwear', bags: 'glove', piercings: 'piercing' };
const CAT_LABEL = { tops: 'Tops', bottoms: 'Bottoms', shoes: 'Shoes', hats: 'Hats', glasses: 'Glasses', jewellery: 'Jewellery',
  underwear: 'Underwear', bags: 'Gloves', piercings: 'Piercings' };
const lazy = (mod, name) => (typeof mod[`${name}_`] === 'function' ? mod[`${name}_`]() : mod[name]);
const cap = (w) => (w ? w[0].toUpperCase() + w.slice(1) : '');

// [[item, family key, family who, texts]] for every garment the families table holds (every wardrobe item too)
function corpus(TYPES, TRY_ON) {
  const out = [];
  for (const h of Object.keys(F.VARIANTS).sort()) {
    const v = F.VARIANTS[h], f = F.FAMILIES[v[0]];
    const t = (/^[LJ]:([a-z]+)_/.exec(v[0]) || [null, ''])[1];
    const lab = Object.hasOwn(GN.LABELS, h) ? GN.LABELS[h] : null;
    const texts = [lab ? lab[0] : '', cap(v[1] || ''), v[5] || '', ...f[5], f[4] || '', cap(f[0]), t, TYPES[t] || '', h,
      lab && lab[4] === 'costume' ? 'costume' : '', CAT_WORD[CAT[h]] || '', CAT[h] in CAT_WORD ? CAT_LABEL[CAT[h]] : '',
      ...(TRY_ON[h]?.words || [])];
    out.push([h, v[0], f[0], texts.filter(Boolean)]);
  }
  return out;
}
const text = (d) => d[3].join(' ').toLowerCase();

// the targets the Python's queries must rank first: here, that each is in the corpus with the words that find it
const TARGETS = [
  ['1 hole pink ski mask with a smile', '9f80b78e', ['1 hole', 'ski mask', 'smile']],
  ['pink balaclava', '0876bfe0', ['pink', 'balaclava']],
  ['mermaid tail', '8a8f4553', ['mermaid', 'tail']],
  ['maid outfit', '38a6b07a', ['maid']],
  ['waist bag', 'bb95c020', ['waist bag']],
];
const NAMES = [                     // [query, a name the first result has]: some garment's name matches
  ['white fingerless gloves', /gloves/i], ['leopard pants', /leopard/i], ['cartel heist outfit', /cartel heist/i],
  ['gas mask', /gas mask|respirator/i], ['covid mask', /surgical mask/i], ['goggles', /goggles/i], ['nudist', /nudist/i],
  ['fishnets', /fishnet/i], ['werewolf mask', /^werewolf mask/i], ['neck gaiter', /neck gaiter/i], ['diving mask', /diving mask/i],
  ['hockey mask', /hockey mask/i], ['ski mask', /ski mask/i], ['bunny mask', /rabbit|bunny/i], ['firefighter', /firefighter/i],
  ['devil horns', /demon horns/i], ['backpack', /air tank/i], ['mascot outfit', /mascot|animal/i], ['onesie', /onesie|animal/i],
];
const NONE = [/\bprison\b/i, /\brat\b/i, /fanny/i, /bum bag/i];

test('the targets are named as the searches find them', () => {
  for (const [q, h, words] of TARGETS) {
    const all = [GN.LABELS[h][0], F.VARIANTS[h][1] || '', ...(P.try_on()[h]?.words || [])].join(' ').toLowerCase();
    for (const w of words) assert.ok(all.includes(w), `${q}: ${h} ${w}`);
  }
  assert.deepEqual(F.FAMILIES['L:glovestactical_fr1_000'][5], ['fingerless']);
  assert.equal(F.family('9f80b78e').who, 'lucia');
});

test('some garment has each name the first result must have', () => {
  const names = Object.keys(F.VARIANTS).map((h) => (Object.hasOwn(GN.LABELS, h) ? GN.LABELS[h][0] : ''));
  for (const [q, re] of NAMES) assert.ok(names.some((n) => re.test(n)), q);
});

const L = await T.load('items', 'garments');
test('corpus: every garment, its texts, the queries targets and no-matches', { todo: L.todo || false }, () => {
  if (L.todo) return;
  const { items, garments } = L.mods;
  const docs = corpus(garments._types(), lazy(items, 'TRY_ON'));
  assert.equal(docs.length, Object.keys(F.VARIANTS).length);
  const by = Object.fromEntries(docs.map((d) => [d[0], d]));
  for (const [q, h, words] of TARGETS) for (const w of words) assert.ok(text(by[h]).includes(w), `${q}: ${w}`);
  for (const re of NONE) assert.deepEqual(docs.filter((d) => re.test(d[3].join(' '))).map((d) => d[0]), [], String(re));
  // the catalogue's "bags" are gloves: a bag search lists none of them
  for (const d of docs) if (CAT[d[0]] === 'bags') assert.ok(!/\bbags?\b/i.test(d[3].join(' ')), d[0]);
  assert.ok(text(by['8a8f4553']).includes('furry'));                 // the try-on pieces' words
  assert.ok(docs.every((d) => d[3].length && d[3].every((x) => typeof x === 'string')));
});
