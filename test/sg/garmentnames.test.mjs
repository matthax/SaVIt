// Port of NotHGM/save-garage tests/test_garmentnames.py: the readable names table (lib/sg/garmentnames.mjs): every
// wardrobe item and bundled outfit piece has a name, the nail polish f3452faa has its right catalogue name, the names
// reach the page (items.catalog, the Outfit editor's garments, equip.resolve), and the table is DISPLAY ONLY: no check or
// apply code reads it, and an empty or wrong table changes no edit. items.ITEMS lookups read the catalogue table itself
// (wardrobesynth.catalog: the same entries).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as GN from '../../lib/sg/garmentnames.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';

const IC = data('itemcatalog'), D = data('outfitdata');
const GEAR = ['weapon', 'weapon_kit', 'attachment', 'camo', 'finish'];
const WARDROBE = IC.ITEMS.filter((e) => !GEAR.includes(e.k));
const PIECES = [...new Set(D.OUTFITS.filter((o) => !o.story).flatMap((o) => o.kits.map(([g]) => g)))].sort();
const SRC = ['game', 'model', 'colour', 'described', 'tested', 'shop', 'name', 'costume', 'search', 'kind'];
// the only places that may read the table, all of them views for the page
const READERS = { 'items.mjs': ['catalog'], 'equip.mjs': ['resolve'], 'outfiteditor.mjs': ['component', 'piece_name'], 'garments.mjs': ['build'],
  'hideoutwatches.mjs': ['read'], 'garmentnames_i18n.mjs': ['names', 'coverage'] };
const run = (name, L, fn) => test(name, { todo: L.todo || false }, () => (L.todo ? undefined : fn(L.mods)));
const hex = (x) => fl.hexid(x);

test('every wardrobe item and outfit piece has a name', () => {
  for (const h of [...WARDROBE.map((e) => e.id), ...PIECES]) {
    const p = GN.parts(h);
    assert.ok(p, h);
    assert.equal(p.length, 5, h);
    assert.ok(SRC.includes(p[4]), h);
    assert.ok(p[0] && p[0].trim() === p[0], h);
    assert.doesNotMatch(GN.label(h), /^(0x)?[0-9a-fA-F]{8}$/, h);              // never a bare hash
    assert.ok(!GN.label(h).includes('—'), h);                                // no em dash
  }
});

test('how many have more than a kind word', () => {
  const kind = WARDROBE.filter((e) => GN.parts(e.id)[4] === 'kind').map((e) => e.id);
  assert.ok(kind.length <= 110);
  assert.ok(WARDROBE.length - kind.length >= 4490);
  assert.deepEqual(PIECES.filter((g) => GN.parts(g)[4] === 'kind'), []);    // every outfit piece has a real name
});

test('the story outfits pieces have names', () => {
  const story = [...new Set(D.OUTFITS.filter((o) => o.story).flatMap((o) => o.kits.map(([g]) => g)))].sort();
  assert.ok(story.length > 600);
  assert.ok(story.every((g) => GN.parts(g)));
  assert.ok(story.filter((g) => GN.parts(g)[4] === 'kind').length <= 2);
});

test('the game text and tested labels win', () => {
  for (const e of WARDROBE) if (e.t) assert.deepEqual([GN.parts(e.id)[0], GN.parts(e.id)[4]], [e.t, 'game'], e.id);
  assert.equal(GN.label('5d61ba5b'), 'Fishnet Tights (Black), style 2, colour 1');
  assert.equal(GN.parts('5d61ba5b')[4], 'game');
  assert.equal(GN.parts('3ca00518')[0], "Crowex Octane 'Bobby Ambrose' (Gold & Green)");
  assert.equal(GN.parts('3ca00518')[4], 'game');
  assert.equal(GN.parts('ac5c6ab0')[0], 'Old Person Mask (Weathered Red, old man)');
});

test('an internal name reads as words and numbers', () => {
  const e = WARDROBE.find((x) => x.n === 'garment_s01_tshirtcrewneck_fr1_031_034');
  assert.equal(GN.label(e.id), 'Crewneck T-shirt, style 31, colour 34');
  assert.equal(GN.label(parseInt(e.id, 16)), GN.label(e.id));              // int or hex
  assert.equal(GN.label(0x12345678), null);
  assert.equal(GN.parts('constructor'), null);                            // not an object's own key
});

test('shop names keep the colour number, not the shops colour words', () => {
  const shop = WARDROBE.filter((e) => GN.parts(e.id)[4] === 'shop').map((e) => e.id);
  assert.ok(shop.length <= 10);
  for (const h of shop) assert.ok(!GN.parts(h)[0].includes('('), h);
});

test('costume pieces say which outfit', () => {
  assert.equal(GN.label('6df7e091'), 'Animal suit (Mascot costume)');
});

test('names from the hash database (1.49)', () => {
  assert.equal(GN.label('05040263'), 'Racer jacket (Blacked-out biker costume), style 0, colour 2, variant 1');
  assert.equal(GN.parts('05040263')[4], 'costume');
  assert.deepEqual([GN.parts('c8d69f59')[0], GN.parts('c8d69f59')[4]], ['Uniform cap', 'name']);
  assert.equal(GN.parts('46c38801')[0], 'Earpiece');
  assert.equal(GN.label('4f4a1246'), 'Large Hoop Earrings (Gold), style 1, colour 4, variant 822');
  assert.equal(GN.label('c04b24aa'), 'Gill Joy Baggy Board Shorts (Cyan Tiki Skull), style 3, colour 2, variant 244');
  for (const h of ['4f4a1246', 'c04b24aa']) assert.equal(GN.parts(h)[4], 'game', h);
  for (const h of ['05040263', '4f4a1246', 'c04b24aa', '6324c736', 'fe941ccf']) assert.equal(hex(fl.joaat(D.NAMES[h])), h);
});

test('Senator mask: in the catalogue like its family, and its name', () => {
  const e = T.catalog(0x19755ec5), fam = T.catalog(0x88da602e);
  assert.equal(e.n, 'garment_masksnovelty_mr1_063_002_001');
  assert.equal(fl.joaat(e.n), 0x19755ec5);
  assert.deepEqual([e.k, e.c, e.s, e.cat], [fam.k, fam.c, fam.s, fam.cat]);
  assert.deepEqual([e.c, e.tg], ['J', ['edited']]);
  assert.equal(GN.parts('19755ec5')[0], 'Senator Mask');
});

test('Credit Check masks', () => {
  assert.equal(GN.parts('ac5c6ab0')[0], 'Old Person Mask (Weathered Red, old man)');
  assert.equal(GN.parts('7da2183b')[0], 'Old Person Mask (Weathered Red, old woman)');
  assert.equal(GN.parts('96ca337c')[0], 'Caricature Mask (Putty, smiling face)');
  assert.equal(GN.label('295fd6ea'), 'Creepy Woman Mask (Putty), style 27, colour 1');
  for (const h of ['ac5c6ab0', '7da2183b', '96ca337c', '295fd6ea']) {
    assert.equal(GN.parts(h)[4], 'game', h);
    assert.equal(hex(fl.joaat(T.catalog(h).n)), h);
    assert.ok(!GN.label(h).includes('—'));
  }
});

test('f3452faa: the catalogue name is the nail polish, and its readable name', () => {
  const e = T.catalog(0xf3452faa);
  assert.equal(e.k, 'nail_polish');
  assert.equal(e.n, 'garment_s01_fingernailsnatural_fr1_000_short_851_002');
  assert.equal(fl.joaat(e.n), 0xf3452faa);
  assert.ok(!JSON.stringify(IC.ITEMS).includes('slod'));
  assert.equal(GN.label('f3452faa'), 'Sky Ombré & Gold Flecks, style 0, colour 851, variant 2');
});

test('every catalogue garment name matches its hash', () => {
  for (const e of WARDROBE) if (e.n) assert.equal(hex(fl.joaat(e.n)), e.id, e.n);
});

// DisplayOnly: the Python test walks the engine's syntax trees; here each lib/sg module's source: a module that doesn't
// import garmentnames never names it outside comments, and one that does is a page view (READERS) using it only inside
// those functions, never at the top level. The enclosing function is found from the indentation (2 spaces per level).
function strip(src) {
  return src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g,
    (m) => (m.startsWith('/') ? m.replace(/[^\n]/g, ' ') : m[0] + ' '.repeat(Math.max(0, m.length - 2)).replace(/[^\n]/g, ' ') + m[m.length - 1]));
}
const DECL = /^\s*(?:export\s+)?(?:async\s+)?function\*?\s+(\w+)|^\s*(?:static\s+)?(?!(?:for|if|while|switch|catch|with)\b)(\w+)\s*\([^)]*\)\s*\{\s*$|^\s*(?:export\s+)?(?:const|let)\s+(\w+)\s*=/;
function uses(src, alias) {
  const lines = strip(src).split('\n'), out = [];
  const ind = (l) => l.length - l.trimStart().length;
  lines.forEach((line, i) => {
    if (!new RegExp(`\\b${alias}\\.`).test(line) || /^\s*import\b/.test(line)) return;
    let n = ind(line), name = null;
    if (n === 0) { out.push([null, i + 1]); return; }
    for (let j = i - 1; j >= 0; j--) {
      const l = lines[j];
      if (!l.trim() || ind(l) >= n) continue;
      const m = DECL.exec(l);
      n = ind(l);
      if (m) { name = m[1] || m[2] || m[3]; break; }
      if (n === 0) break;
    }
    out.push([name, i + 1]);
  });
  return out;
}
test('only the page views read the table', () => {
  const dir = new URL('../../lib/sg/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.mjs')).sort()) {
    if (f === 'garmentnames.mjs') continue;
    const src = fs.readFileSync(new URL(f, dir), 'utf8');
    const imp = /import\s+\*\s+as\s+(\w+)\s+from\s+'\.\/garmentnames\.mjs'/.exec(src);
    if (!imp) {
      assert.doesNotMatch(strip(src), /garmentnames(?!_i18n)/, f);
      continue;
    }
    assert.ok(f in READERS, `${f} imports garmentnames`);
    const u = uses(src, imp[1]);
    assert.ok(u.length, f);
    for (const [name, line] of u) assert.ok(READERS[f].includes(name), `${f}:${line} uses garmentnames in ${name ?? 'the top level'}`);
  }
});

// the Outfit editor (outfiteditor.mjs) is a later port: these run once it is there
const LX = await T.load('items', 'equip', 'outfiteditor');
run('a wrong or empty table changes no edit', LX, ({ equip, outfiteditor: X }) => {
  // test_outfit_editor's EMPTY_J; its SHADES_J edit (a third one) belongs with outfiteditor's own test fixture
  const TE = { EMPTY_J: 0x563e915a };
  const b = T.save({ lucia: T.own_outfit(), lucia_owned: T.OWN });
  const diver = D.OUTFITS.find((o) => o.who === 'jason' && o.name === 'Diver');
  const edits = [
    { jason: { slots: { [hex(TE.EMPTY_J)]: { kits: diver.kits, label: diver.label, flag: diver.flag } } } },
    { jason: { slots: { [hex(TE.EMPTY_J)]: { kits: [['0badf00d', '44e21c90']], label: 'cbe62f7c' } } } },
  ];
  const strip2 = (s) => s.replace(/"(label|labelParts)":(null|"[^"]*"|\[[^\]]*\])/g, '');
  const runAll = () => {
    const out = [];
    for (const edit of edits) {
      out.push(T.code(() => X.check(b, edit)) ?? JSON.stringify(X.check(b, edit), (k, v) => (typeof v === 'bigint' ? String(v) : v)));
      out.push(T.code(() => X.apply(b, edit)) ?? X.apply(b, edit)[0]);
    }
    out.push(JSON.stringify(equip.inspect(b, 'jason', '0badf00d'), (k, v) => (typeof v === 'bigint' ? String(v) : v)));
    return out;
  };
  const want = runAll();
  const saved = { ...GN.LABELS };
  const wrong = Object.fromEntries(Object.keys(saved).map((h) => [h, ['Something else', 1, 2, 3, 'name']]));
  try {
    for (const table of [{}, wrong]) {
      for (const k of Object.keys(GN.LABELS)) delete GN.LABELS[k];
      Object.assign(GN.LABELS, table);
      const got = runAll();
      want.forEach((a, i) => (Buffer.isBuffer(a) ? assert.ok(a.equals(got[i])) : assert.equal(strip2(a), strip2(got[i]))));
    }
  } finally {
    for (const k of Object.keys(GN.LABELS)) delete GN.LABELS[k];
    Object.assign(GN.LABELS, saved);
  }
});

const LI = await T.load('items');
run('catalog carries the labels', LI, ({ items }) => {
  const c = items.catalog();
  assert.equal(c.labels, GN.LABELS);
  assert.equal(c.labels.f3452faa[0], 'Sky Ombré & Gold Flecks');
});

const LE = await T.load('equip');
run('resolve has a label', LE, ({ equip }) => {
  const r = equip.resolve(0xd63d6549);
  assert.equal(r.label, 'Mayhem Racing Gloves (Black Skull Print & Orange), style 1, colour 2');
  assert.equal(r.name, 'garment_s01_glovessports_mr1_001_002');
  assert.equal(equip.resolve(0x12345678).label, null);
  assert.equal(equip.resolve(0x6df7e091).label, 'Animal suit (Mascot costume)');
  assert.equal(equip.resolve(0x6df7e091).known, false);
});

const LO = await T.load('items', 'outfiteditor');
run('component has a label and uses outfitdata names', LO, ({ outfiteditor: X }) => {
  const b = T.save({ lucia: T.own_outfit(), lucia_owned: T.OWN });
  const s = new fl.Save(b);
  const ev = new X._Evidence(s.text(X.SEC), s.text(0xd3f59a5e), 'jason');
  const mask = ev.component(0x3ca5f7b6, 0x44e21c90);
  assert.ok(!('n' in T.catalog(0x3ca5f7b6)));
  assert.equal(mask.name, D.NAMES['3ca5f7b6']);
  assert.equal(mask.label, GN.label(0x3ca5f7b6));
  assert.deepEqual(mask.labelParts, GN.parts(0x3ca5f7b6));
  assert.equal(ev.component(0x0badf00d, 0x44e21c90).label, null);
});
