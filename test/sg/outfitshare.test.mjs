// Port of NotHGM/save-garage tests/test_outfit_share.py and tests/test_outfit_share_chat.py (GPL-3.0, with the
// additional terms in NOTICE): outfit share codes and files (outfitshare.mjs): round trips, a typo anywhere caught by
// the checksum, the limits, someone else's malicious input (huge, bad hashes, script tags, unknown fields), codes pasted
// from a chat with its formatting, fitting a code's flag and name to the slot it goes into, and an imported outfit going
// through the Outfit editor's own check (the synthetic saves; the real saves on this computer, read in memory, when there
// are any). Save Garage's checks of its own page script and translations (ui/outfitshare.js, app.js, i18n) have no
// counterpart: Savit's page reads codes and files through the server, with this module.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as items from '../../lib/sg/items.mjs';
import * as garmentdrops from '../../lib/sg/garmentdrops.mjs';
import * as X from '../../lib/sg/outfiteditor.mjs';
import * as S from '../../lib/sg/outfitshare.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';
import { realSaves } from './real.mjs';

const D = data('outfitdata');
const SPARE = 0x6d89bedc;                                          // an outfit slot (empty in the fixture)
const EMPTY_J = 0x563e915a;
const BASE = '44e21c90';
const GENERIC = 'cbe62f7c';
const hx = X._hex;

const code = (fn) => { try { fn(); } catch (e) { if (e instanceof fl.FeatureError) return e.code; throw e; } return null; };
const bundled = (who, name) => D.OUTFITS.find((o) => o.who === who && o.name === name);
const kitsOf = (o) => o.kits.map((k) => [...k]);
const u32 = (...v) => { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, 4 * i)); return b; };
const u16 = (v) => { const b = Buffer.alloc(2); b.writeUInt16BE(v); return b; };
const u8 = (...v) => Buffer.from(v);
const kit = (g, i) => Buffer.concat([u32(g), u8(i)]);
const head = (label, flag, ns) => Buffer.concat([u32(label), u16(flag), u8(ns)]);

// a code with a correct checksum around any bytes (what a crafted code looks like)
function raw_code(letter, body, version = 'SG1') {
  const c = crc32(Buffer.concat([Buffer.from(version + letter), body])) >>> 0;
  return `${version}-${letter}-${Buffer.concat([body, u32(c)]).toString('base64url')}`;
}

// n distinct random garments with random states, from a fixed seed
function rand_kits(n, seed = 1) {
  let s = seed >>> 0 || 1;
  const r32 = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s; };
  const out = [], seen = new Set();
  while (out.length < n) {
    const g = r32() || 1;
    if (seen.has(g)) continue;
    seen.add(g);
    out.push([hx(g), hx(r32() || 1)]);
  }
  return out;
}

// ---------------------------------------------------------------- the code
test('Code: every bundled outfit round-trips', () => {
  for (const o of D.OUTFITS) {
    const c = S.encode(o.who, o.kits, o.label, o.flag);
    assert.ok(c.startsWith(`SG1-${o.who === 'lucia' ? 'L' : 'J'}-`), o.name);
    assert.deepEqual(S.decode(c), { character: o.who, label: o.label, flag: o.flag, kits: kitsOf(o) }, o.name);
  }
});

test('Code: sixty garments fit a chat message', () => {
  const kits = rand_kits(60);                                      // every StateName different: the longest a code gets
  const c = S.encode('jason', kits, GENERIC, 999);
  assert.equal(c.length, 742);
  assert.ok(c.length < 2000);                                      // Discord's limit
  assert.deepEqual(S.decode(c).kits, kits);
  assert.equal(code(() => S.encode('jason', rand_kits(61), GENERIC)), 'share_bad_code');
});

test('Code: chat wrapping is ignored', () => {
  const c = S.encode('lucia', [['5d61ba5b', BASE]], GENERIC);
  for (const pasted of [`\`${c}\``, `\`\`\`\n${c}\n\`\`\``, `  ${c}\n`, `${c.slice(0, 20)}\n${c.slice(20)}`, `"${c}"`, c.slice(0, 6).toLowerCase() + c.slice(6)]) {
    assert.deepEqual(S.decode(pasted).kits, [['5d61ba5b', BASE]], pasted);
  }
});

test('Code: every one-character typo is caught', () => {
  const p = bundled('lucia', 'Police');
  const c = S.encode('lucia', p.kits, p.label);
  const h = 'SG1-L-'.length;
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  for (let i = h; i < c.length; i++) {
    for (const ch of [alphabet[(alphabet.indexOf(c[i]) + 1) % 64], alphabet[(alphabet.indexOf(c[i]) + 37) % 64]]) {
      assert.equal(code(() => S.decode(c.slice(0, i) + ch + c.slice(i + 1))), 'share_checksum', `${i} ${ch}`);
    }
  }
  for (let i = h; i < c.length - 1; i++) {                         // a character left out, two swapped
    assert.equal(code(() => S.decode(c.slice(0, i) + c.slice(i + 1))), 'share_checksum');
    if (c[i] !== c[i + 1]) assert.equal(code(() => S.decode(c.slice(0, i) + c[i + 1] + c[i] + c.slice(i + 2))), 'share_checksum');
  }
  assert.equal(code(() => S.decode(c.slice(0, -1))), 'share_checksum');
  assert.equal(code(() => S.decode(`${c}A`)), 'share_checksum');
  const plus = c.slice(h).includes('A') ? c.slice(0, h) + c.slice(h).replace('A', '+') : `${c}+`;
  assert.equal(code(() => S.decode(plus)), 'share_checksum');
});

test('Code: the character is under the checksum', () => {
  const o = bundled('jason', 'Diver');
  const c = S.encode('jason', o.kits, o.label);
  assert.equal(code(() => S.decode(c.replace('SG1-J-', 'SG1-L-'))), 'share_checksum');
  assert.equal(code(() => S.decode(c.replace('SG1-J-', 'SG1-X-'))), 'share_bad_code');
});

test('Code: another version, and what is not a code', () => {
  const c = S.encode('lucia', [['5d61ba5b', BASE]], GENERIC);
  assert.equal(code(() => S.decode(c.replace('SG1-', 'SG2-'))), 'share_version');
  for (const [bad, want] of [['', 'share_empty'], ['   \n', 'share_empty'], [null, 'share_empty'], ['hello', 'share_not_code'],
    [`SG1L${c.slice(5)}`, 'share_not_code'], ['https://example.com/SG1-L-AAAA', 'share_not_code'],
    [`SG1-L-${'A'.repeat(2000)}`, 'share_too_long'], ['x'.repeat(10 ** 6), 'share_too_long']]) {
    assert.equal(code(() => S.decode(bad)), want, String(bad).slice(0, 40));
  }
});

test('Code: crafted codes with a good checksum', () => {
  const lab = Buffer.concat([head(0xcbe62f7c, 0, 1), u32(0x44e21c90)]);
  const ok = Buffer.concat([lab, u8(1), kit(0x5d61ba5b, 0)]);
  assert.deepEqual(S.decode(raw_code('L', ok)).kits, [['5d61ba5b', BASE]]);
  const cases = {
    'trailing bytes': Buffer.concat([ok, u8(0)]),
    short: ok.subarray(0, -2),
    'state index out of range': Buffer.concat([lab, u8(1), kit(0x5d61ba5b, 1)]),
    'zero garment': Buffer.concat([lab, u8(1), kit(0, 0)]),
    'zero state': Buffer.concat([head(0xcbe62f7c, 0, 1), u32(0), u8(1), kit(0x5d61ba5b, 0)]),
    'a garment twice': Buffer.concat([lab, u8(2), kit(0x5d61ba5b, 0), kit(0x5d61ba5b, 0)]),
    'too many garments': Buffer.concat([lab, u8(61), ...Array.from({ length: 61 }, (_, i) => kit(0x1000 + i, 0))]),
    'too many states': Buffer.concat([head(0xcbe62f7c, 0, 61), ...Array.from({ length: 61 }, () => u32(1)), u8(0)]),
    'flag over 999': Buffer.concat([head(0xcbe62f7c, 1000, 1), ok.subarray(7)]),
    'garments without a name': Buffer.concat([head(0, 0, 1), ok.subarray(7)]),
    'flag without garments': Buffer.concat([head(0xcbe62f7c, 1, 0), u8(0)]),
    empty: Buffer.alloc(0),
  };
  for (const [what, body] of Object.entries(cases)) assert.equal(code(() => S.decode(raw_code('L', body))), 'share_bad_code', what);
  assert.deepEqual(S.decode(raw_code('J', Buffer.concat([head(0, 0, 0), u8(0)]))), { character: 'jason', label: '00000000', flag: 0, kits: [] });
});

// ---------------------------------------------------------------- the file
const outfit = (who = 'lucia', name = 'Police') => {
  const o = bundled(who, name);
  return { character: who, label: o.label, flag: o.flag, kits: kitsOf(o), name, pieces: { [o.kits[0][0]]: 'A piece' } };
};

test('File: round trip and a pack', () => {
  const pack = [outfit(), outfit('jason', 'Diver')];
  const text = S.build_file(pack);
  assert.equal(JSON.parse(text).format, 'save-garage-outfits');
  assert.deepEqual(S.parse_file(text), pack);
  assert.deepEqual(S.parse_file(Buffer.from(text, 'utf8')), pack);
  assert.deepEqual(S.read({ file: text }).outfits, pack);
});

test('File: the Outfit editor’s single-outfit export is read', () => {
  const d = bundled('jason', 'Diver');
  const [b] = X.apply(T.save(), { jason: { slots: { [hx(EMPTY_J)]: { kits: d.kits, label: d.label } } } });
  const ex = X.export(b, 'jason', hx(EMPTY_J));
  const [o] = S.parse_file(JSON.stringify(ex));
  assert.deepEqual([o.character, o.kits, o.name], ['jason', kitsOf(d), 'Diver']);
});

test('File: strict reading', () => {
  const good = { format: 'save-garage-outfits', version: 1, outfits: [outfit()] };
  const with_ = (fn) => { const x = JSON.parse(JSON.stringify(good)); fn(x); return JSON.stringify(x); };
  const o = (x) => x.outfits[0];
  const cases = {
    share_bad_file: [
      'not json', '[]', '{}', JSON.stringify({ ...good, format: 'other' }), JSON.stringify({ ...good, extra: 1 }),
      with_((x) => { o(x).extra = 1; }), with_((x) => { o(x).character = 'bob'; }),
      with_((x) => { o(x).character = '__proto__'; }), with_((x) => { delete o(x).kits; }),
      with_((x) => { o(x).label = '0xcbe62f7c'; }), with_((x) => { o(x).label = 'cbe62f7'; }),
      with_((x) => { o(x).label = 'zzzzzzzz'; }), with_((x) => { o(x).label = 'cbe62f7c0'; }),
      with_((x) => { o(x).kits.push(['1234567g', BASE]); }), with_((x) => { o(x).kits.push([12345678, BASE]); }),
      with_((x) => { o(x).kits.push(['12345678', 'abc']); }), with_((x) => { o(x).kits.push(['12345678']); }),
      with_((x) => { o(x).kits.push(['00000000', BASE]); }), with_((x) => { o(x).kits.push(o(x).kits[0]); }),
      with_((x) => { o(x).kits = rand_kits(61); }), with_((x) => { o(x).flag = 1000; }),
      with_((x) => { o(x).flag = true; }), with_((x) => { o(x).flag = 1.5; }),
      with_((x) => { o(x).name = '<script>alert(1)</script>'; }), with_((x) => { o(x).name = '<img src=x onerror=alert(1)>'; }),
      with_((x) => { o(x).name = 'x'.repeat(101); }), with_((x) => { o(x).name = 'a\u0000b'; }),
      with_((x) => { o(x).pieces = { '5d61ba5b': '<b>' }; }), with_((x) => { o(x).pieces = { '0badf00d': 'not in it' }; }),
      with_((x) => { o(x).pieces = ['x']; }), with_((x) => { x.outfits = []; }), with_((x) => { x.outfits = {}; }),
      '{"format": "save-garage-outfits", "version": 1, "outfits": ['.repeat(2000), '{"a": NaN}',
      JSON.stringify(good).replace('{', '{"__proto__": {"x": 1}, '),
    ],
    share_version: [JSON.stringify({ ...good, version: 2 }), JSON.stringify({ ...good, version: '1' })],
    share_too_big: [JSON.stringify({ ...good, outfits: Array(51).fill(outfit()) }), ' '.repeat(S.MAX_FILE + 1) + JSON.stringify(good)],
  };
  for (const [want, texts] of Object.entries(cases)) for (const t of texts) assert.equal(code(() => S.parse_file(t)), want, t.slice(0, 60));
  assert.equal(S.parse_file(JSON.stringify({ ...good, outfits: Array(50).fill(outfit()) })).length, 50);
  assert.equal(code(() => S.parse_file(Buffer.from([0xff, 0xfe]))), 'share_bad_file');
  assert.equal(code(() => S.read({ nothing: 1 })), 'share_empty');
});

test('File: upper-case hashes become lower case', () => {
  const x = outfit();
  x.kits = x.kits.map(([g, s]) => [g.toUpperCase(), s.toUpperCase()]);
  const [o] = S.parse_file(JSON.stringify({ format: 'save-garage-outfits', version: 1, outfits: [{ ...x, pieces: {} }] }));
  assert.deepEqual(o.kits, kitsOf(bundled('lucia', 'Police')));
});

test('File: what build_file writes it reads back', () => {
  const pack = [{ character: 'lucia', label: GENERIC, flag: 0, kits: [['5d61ba5b', BASE]], name: 'Bunny night out', pieces: { '5d61ba5b': 'Fishnet Tights (Black)' } },
    { character: 'jason', label: GENERIC, flag: 1, kits: rand_kits(60, 3), name: 'x'.repeat(100) }];
  assert.deepEqual(S.parse_file(S.build_file(pack)), pack);
  assert.equal(code(() => S.build_file([{ ...pack[0], name: '<b>' }])), 'share_bad_file');   // never a file it wouldn't read
});

// ---------------------------------------------------------------- through the Outfit editor's check
const fixture = () => T.save({ lucia: T.own_outfit(), lucia_owned: T.OWN });
const put = (b, who, slot, o, allow = false) => X.apply(b, { [who]: { slots: { [hx(slot)]: S.target(o, allow) } } });

test('Editor: shared from one save into another', () => {
  const o = bundled('jason', 'Diver');
  const [src] = X.apply(fixture(), { jason: { slots: { [hx(EMPTY_J)]: { kits: o.kits, label: o.label } } } });
  const ex = X.export(src, 'jason', hx(EMPTY_J));
  const c = S.encode('jason', ex.kits, ex.label, ex.flag);
  const [out] = put(T.save(), 'jason', EMPTY_J, S.decode(c));     // another save
  assert.deepEqual(X.export(out, 'jason', hx(EMPTY_J)), ex);
  const [f] = S.parse_file(S.build_file([S.decode(c)]));
  const again = put(out, 'jason', EMPTY_J, f);                      // the same outfit again: nothing to write
  assert.equal(again[0], out);
  assert.deepEqual(again[1], []);
});

test('Editor: catalogue pieces she lacks are added to the wardrobe', () => {
  const o = S.decode(S.encode('lucia', [['5d61ba5b', BASE], ['eb28698f', BASE], ['94a5a47a', BASE]], GENERIC));
  const [, log] = X.apply(fixture(), { lucia: { slots: { [hx(SPARE)]: S.target(o) }, acknowledgeUnverified: true } });
  assert.deepEqual(log.map((x) => x.what), ['items', 'outfits']);
});

test('Editor: the same refusals as building it by hand', () => {
  const b = fixture();
  const gaiter = S.decode(S.encode('lucia', [['796bab68', BASE], ['5d61ba5b', BASE]], GENERIC));   // a costume piece she can't own
  const e = { lucia: { slots: { [hx(SPARE)]: S.target(gaiter) }, acknowledgeUnverified: true } };
  assert.equal(code(() => X.apply(b, e)), 'unowned_garment');
  assert.ok(X.check_pieces(b, e).lucia[hx(SPARE)]['796bab68'].includes('unowned_garment'));
  e.lucia.slots[hx(SPARE)] = S.target(gaiter, true);               // the outfit's own allow switch, as in the editor
  assert.ok(X.check(b, e).lucia[hx(SPARE)].includes('unwritten_garment'));
  for (const [g, want] of [['e54125f5', 'hides_outfit'], [hx(Math.min(...garmentdrops.DROPPED)), 'garment_dropped']]) {
    const o = S.decode(S.encode('lucia', [[g, BASE]], GENERIC));
    assert.equal(code(() => put(b, 'lucia', SPARE, o, true)), want);   // PS5-proven refusals stay, even allowed
    assert.notEqual(code(() => put(b, 'lucia', SPARE, o)), null);
  }
  assert.equal(code(() => put(b, 'lucia', SPARE, S.decode(S.encode('lucia', [['5d61ba5b', '12345678']], GENERIC)))), 'bad_state');
  assert.equal(code(() => put(b, 'lucia', SPARE, S.decode(S.encode('lucia', [['5d61ba5b', BASE]], '12345678')))), 'bad_label');
});

test('Editor: Jason’s outfit can’t go on Lucia', () => {
  const o = S.decode(S.encode('jason', [['f8511dd0', '7374b376']], GENERIC));   // one of Jason's catalogue T-shirts
  assert.equal(o.character, 'jason');
  assert.equal(code(() => put(fixture(), 'lucia', SPARE, o)), 'not_compatible');
});

test('Editor: the worn slot is never a target', () => {
  const b = fixture();
  const o = S.decode(S.encode('lucia', [['5d61ba5b', BASE]], GENERIC));
  const worn = X.read(b).characters[0].current.slot;
  assert.equal(code(() => X.apply(b, { lucia: { slots: { [worn]: S.target(o) } } })), 'not_offered');
});

// ---------------------------------------------------------------- pasted from a chat
// the ten codes a player posted in Save Garage's Discord (6-7 Dec 2026), as posted: name, then "Code: ..."
const PXRP = [
  ["Tactical PJ's", 'SG1-L-y-YvfAACA0TiHJACZZTNHi8INAfpG5bxAMz_zu8ADbYPrwDrCbyHABJRD0UAXfeMbgECwEmsAgNdYWs'],
  ['Cooties V2', 'SG1-L-WiO10AACAh4vCDRE4hyQB2Ap3-0AzP_O7wF5a6toAekblvEBEaG9zwFdYbpbATwbH5kBhKefNw'],
  ['Pink Powerranger type shi', 'SG1-L-6YFtdwAAAUTiHJAHJbrAiwBoquDSABAvLS4AzP_O7wDpG5bxAPu3h5oAqp3s7wAT4aYE'],
  ['White Cooties', 'SG1-L-5d5LTQAAA0TiHJDr_Vm1Hi8INAldYbpbABGhvc8AE3dOXgBGFfhsACbG8-UAzP_O7wAK4ll7AHlrq2gBbet7cAJTWjTq'],
  ['Mall Rats V2', 'SG1-L-hFrWCQAAAkTiHJAeLwg0Bk9KEkYAd9pf-wBGFfhsAG3re3ABeWuraADM_87vALM67gg'],
  ['Night Ops', 'SG1-L-bXkg-AAABETiHJAeLwg0yGGZVfioA0YK6RuW8QDM_87vAOV4PxABQzZyDAC2bbYeAEbDiAECpuRaxgAsHPsBABlvWk8AhglCAQMSmqwa'],
  ['Biker Reimagined', 'SG1-L-y-YvfAABA0TiHJBMKB9yHi8INAdlOdtJAO4VbX4BvG_sZABt63twAsz_zu8AVL9fLAA2Z1K8AFeMrKE'],
  ['Dump Him (Black)', 'SG1-L-y-YvfAAAAkTiHJAeLwg0CHlrq2gAutNmFAARob3PAEYV-GwAKSjGlABdYbpbAGOTtnQAbet7cAHBqAGq'],
  ['White Cooties (fixed fishnets)', 'SG1-L-5d5LTQAAA0TiHJDr_Vm1Hi8INAoRob3PAEYV-GwAJsbz5QDM_87vAAriWXsAeWuraAFt63twApP3V5AAXWG6WwBIN61bAH55NsY'],
  ['Long awaited **Twitter** outfit', 'SG1-L-BQ9uNwAAAkTiHJDr_Vm1CRGhvc8AX7xbnwDM_87vAF1hulsAs0jFYgCqnezvAD7zLn0A6RuW8QB5a6toAfBZMb0'],
];

// the ways players paste a code from Discord
const pasted = (c) => ({
  'the whole message': `Tactical PJ's\nCode: ${c}`,
  bold: `**${c}**`, underline: `__${c}__`, spoiler: `||${c}||`, strike: `~~${c}~~`,
  quote: `> ${c}`, 'code block': `\`\`\`\n${c}\n\`\`\``, quoted: `“${c}”`,
  'a full stop after it': `Code: ${c}.`, 'no space after Code:': `Code:${c}`,
  'wrapped mid-code': `${c.slice(0, 25)}\n${c.slice(25)}`, 'wrapped, then a comment': `${c.slice(0, 40)}\n${c.slice(40)}\nlmk if it works`,
  'a comment on the next line': `${c}\nnice fit`, 'a zero-width space': `${c.slice(0, 12)}​${c.slice(12)}`,
  'a phone’s dashes': c.replaceAll('-', '‐'), 'lower-case prefix': `sg1-l-${c.slice(6)}`, 'spaced prefix': `SG1 - L - ${c.slice(6)}`,
  'a non-breaking space': `${c.slice(0, 30)} ${c.slice(30)}`,
});

test('Chat: every posted code, and the whole message copied', () => {
  for (const [name, c] of PXRP) {
    const o = S.decode(c);
    assert.equal(o.character, 'lucia', name);
    assert.deepEqual(S.decode(`${name}\nCode: ${c}`), o, name);
  }
});

test('Chat: formatting is tolerated', () => {
  const c = PXRP[0][1], want = S.decode(c);
  for (const [what, text] of Object.entries(pasted(c))) assert.deepEqual(S.decode(text), want, what);
});

test('Chat: a broken code is still caught', () => {
  const c = PXRP[0][1];
  assert.equal(code(() => S.decode(`${c.slice(0, -1)}.`)), 'share_checksum');               // a character lost
  assert.equal(code(() => S.decode(`Code: ${c.slice(0, 30)}x${c.slice(31)}`)), 'share_checksum');
  assert.equal(code(() => S.decode(`see https://example.com/${c}`)), 'share_not_code');      // inside a link
  assert.equal(code(() => S.decode('xSG1-L-AAAA')), 'share_not_code');                     // inside a word
  assert.equal(code(() => S.decode(`Code: ${c.replace('SG1', 'SG2')}`)), 'share_version');
  assert.equal(code(() => S.decode(`Code: ${c.replace('SG1-L', 'SG1-X')}`)), 'share_bad_code');
  assert.equal(code(() => S.decode(`Code: SG1-L-${'A'.repeat(2000)}`)), 'share_too_long');
  assert.equal(code(() => S.decode('just words')), 'share_not_code');
  assert.deepEqual(S.candidates(`a\n${c}\nb c`).slice(0, 3), [c, `${c}b`, `${c}bc`]);       // what follows: tried piece by piece
});

test('Fit: the flag and name fitted to the slot', () => {
  const o = S.decode(PXRP[1][1]);                                  // Cooties V2: flag 2, the name 5a23b5d0
  assert.deepEqual([o.flag, o.label], [2, '5a23b5d0']);
  let [x, notes] = S.fit(o, [GENERIC, 'e9816d77'], 0);
  assert.deepEqual([x.flag, x.label, x.kits], [0, GENERIC, o.kits]);
  assert.deepEqual(notes, [{ what: 'flag', from: 2, to: 0 }, { what: 'label', from: '5a23b5d0', to: GENERIC }]);
  [x, notes] = S.fit(o, ['5A23B5D0'], 2);                          // the slot's own flag, a name the save has: kept
  assert.deepEqual([x.flag, x.label, notes], [2, '5a23b5d0', []]);
  assert.deepEqual(S.fit({ character: 'lucia', label: '00000000', flag: 0, kits: [] }, [], 0)[1], []);
  assert.equal(o.flag, 2);                                         // the read outfit itself is left alone
});

test('Fit: through the Outfit editor’s check', () => {
  const b = fixture();
  const o = { character: 'lucia', label: '5a23b5d0', flag: 2, kits: [['ccffceef', BASE], ['5d61ba5b', BASE]] };
  const e = (t) => ({ lucia: { slots: { [hx(SPARE)]: t }, acknowledgeUnverified: true } });
  assert.equal(code(() => X.check(b, e(S.target(o)))), 'unowned_garment');      // the police duty belt
  assert.equal(code(() => X.check(b, e(S.target(o, true)))), 'bad_label');      // the sharer's name
  const names = X.read(b).characters.find((c) => c.key === 'lucia').labels.map((l) => l.hash);
  const [x] = S.fit(o, names, 0);
  assert.equal(code(() => X.check(b, e({ ...S.target(o, true), label: x.label }))), 'unverified_flag');
  assert.deepEqual(X.check(b, e(S.target(x, true))).lucia[hx(SPARE)], ['unwritten_garment']);
});

// the game-written saves on this computer, read in memory: each posted code, fitted and with its allow switch on,
// passes the check; without the switch each is refused for a piece Lucia can't be given
test('Chat: the posted codes in the real saves on this computer', (t) => {
  const saves = realSaves();
  if (!saves.length) { t.skip('no real saves here'); return; }
  for (const { slot: name, jsav: b } of saves) {
    const lucia = X.read(b).characters.find((c) => c.key === 'lucia');
    const free = lucia.slots.find((s) => s.empty && s.listed && s.slot !== lucia.current?.slot);
    if (!free) continue;
    const names = lucia.labels.map((l) => l.hash);
    for (const [title, c] of PXRP) {
      const [x] = S.fit(S.decode(c), names, free.flag);
      const pieces = X.check_pieces(b, { lucia: { slots: { [free.slot]: S.target(x) } } }).lucia[free.slot];
      assert.ok(Object.values(pieces).some((v) => v.includes('unowned_garment') || v.includes('unverified_garment')), `${name} ${title}`);
      assert.notEqual(code(() => X.check(b, { lucia: { slots: { [free.slot]: S.target(x) }, acknowledgeUnverified: true } })), null, `${name} ${title}`);
      const probs = X.check(b, { lucia: { slots: { [free.slot]: S.target(x, true) }, acknowledgeUnverified: true } }).lucia[free.slot];
      assert.ok(probs.includes('unwritten_garment'), `${name} ${title}`);
      assert.ok(probs.every((p) => ['unwritten_garment', 'unknown_state', 'unknown_label', 'untested_state'].includes(p)), `${name} ${title}: ${probs}`);
    }
  }
});

test('Catalogue: costume pieces with no item database row say where they come from', () => {
  for (const h of ['410a292f', 'c92ee3d2']) {                      // the Cartel Heist bodysuits
    assert.ok(!items.ITEMS.has(parseInt(h, 16)));
    assert.deepEqual(items.ONLY_IN_()[h], { in: ['The Cartel Heist'], db: null });
  }
  const ids = new Set([...items.ITEMS.keys()].map(hx));
  assert.ok(!Object.keys(items.ONLY_IN_()).some((h) => ids.has(h)));
  assert.ok(!Object.keys(items.ONLY_IN_()).some((h) => Object.hasOwn(items.TRY_ON_(), h)));
});
