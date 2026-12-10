// Port of NotHGM/save-garage tests/test_barber.py (GPL-3.0, with the additional terms in NOTICE): the Barber
// (barber.mjs). Offer, Choice and the swatches run as in Save Garage. Their RealSave and LikeTheGame classes read the
// owner's private saves (SARC0009, dec.zip, SARC0000 (2), a before-and-after backup pair), which aren't on this machine:
// the same checks run here on synthetic saves built with wardrobesynth (looks with hair, no barber rows), and the round
// trip also on realSaves() when there are any.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import * as items from '../../lib/sg/items.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as P from '../../lib/sg/player.mjs';
import * as B from '../../lib/sg/barber.mjs';
import * as BD from '../../lib/sg/barberdata.mjs';
import * as SH from '../../lib/sg/storyhair.mjs';
import * as A from '../../lib/sg/apply.mjs';
import { loads } from '../../lib/sg/py.mjs';
import * as T from './wardrobesynth.mjs';
import { realSaves, hasRealSaves } from './real.mjs';

const BASE = 0x44e21c90, BASE_LOOK = 0x3db5f65a;
const HAIR_SLOTS = [0x68146fbf, 0xc428c925, 0x1eeeb258, 0x104ddb0a];
const code = (fn) => { try { fn(); } catch (e) { if (e instanceof fl.FeatureError) return e.code; throw e; } return null; };

// {slot: [[item, guid]]} of the character's main-list rows at the barber slots
function rows(b, who) {
  const [, invs] = guns._inventories(new fl.Save(b).text(money.SEC_INV));
  const out = {};
  for (const r of guns._view(invs[guns.NTH[who]], who).rows) if (r.list === 1 && HAIR_SLOTS.includes(r.slot)) (out[r.slot] ||= []).push([r.item, r.guid]);
  return out;
}
// Map(record -> [[kit, state]]) of the character's look records
function looks(b, who) {
  const d = loads(new fl.Save(b).text(P.LOOKS));
  const e = d[fl.CODE][fl.key(P.LOOKS)][P.K_OUTFITS].find((x) => x.$key === `0x${fl.hexid(P.OUTFIT_KEY[who])}`);
  return new Map(e[P.K_SAVED].map((r) => [parseInt(r.$key, 16), (r[P.K_KITS] || []).map((k) => [parseInt(k[P.K_KIT].$data, 16), parseInt(k[P.K_KIT_STATE].$data, 16)])]));
}
const ids = (kits) => kits.map(([k]) => k);
const isHair = (kits) => kits.some(([k]) => SH.is_style(k) || BD.ALL_STYLES.has(fl.hexid(k)));

// Lucia: her story ponytail, her colour and brows in the base look, and a second look with the style only. Jason: a
// barber style, colour and his story stubble.
const synthSave = ({ lucia = null, jason = null } = {}) => T.save({ lucia_owned: T.OWN,
  lucia: lucia ?? new Map([[BASE_LOOK, [[[0xa1d959d6, BASE], [0xafa8b4c2, BASE], [0x2e50b2e8, BASE]], 0, 0]], [0x2750d0b2, [[[0xa1d959d6, BASE]], 0, 0]]]),
  jason: jason ?? new Map([[BASE_LOOK, [[[0xe2e1e38b, BASE], [0xca00e972, BASE], [0x6bfbdc1a, BASE]], 0, 0]]]) });
const EDIT = { lucia: { style: '0099fbbc', colour: '42a9a6b5', brows: 'ed030e9a' }, jason: { style: '0666cda6', beard: 'b5a160bd', beardColour: '30808f68' } };

// ---------------------------------------------------------------- Offer
test('Offer: each character\'s own barber and story kits', () => {
  const o = B.OFFER;
  assert.equal(o.lucia.style.filter((x) => x.source === 'barber').length, BD.STYLES.lucia.length);
  assert.equal(o.jason.style.filter((x) => x.source === 'barber').length, BD.STYLES.jason.length);
  assert.ok(BD.STYLES.lucia.length >= 90 && BD.STYLES.jason.length >= 120);
  const jasonStyles = new Set(o.jason.style.map((x) => x.id));
  assert.ok(!o.lucia.style.some((x) => x.source === 'barber' && jasonStyles.has(x.id)));
  const luciaStory = new Set(o.lucia.style.filter((x) => x.source === 'story').map((x) => x.id));
  for (const i of ['09ceab10', '44cb5cfa', 'a187dec1', '334ba74a']) assert.ok(luciaStory.has(i), i);   // the Tourist Trap wigs among them
  const jasonStory = new Set(o.jason.style.filter((x) => x.source === 'story').map((x) => x.id));
  for (const i of ['8e45b3e6', 'f9b3548c', 'd03f4354']) assert.ok(jasonStory.has(i), i);              // prison buzz cut, faux hawk, mullet
  assert.ok(o.jason.beard.some((x) => x.id === '1f9f4954'));                                            // his story stubble
  assert.equal(o.jason.beardColour.length, 5);
  assert.deepEqual(new Set(o.jason.beard.filter((x) => x.row).map((x) => x.id)), new Set(Object.keys(B.BEARD_WORN)));
  assert.deepEqual(o.lucia.brows.map((x) => x.id), ['2e50b2e8', 'ed030e9a', '20eaffa6']);
  assert.equal(o.lucia.lashes.length, 4);
  for (const who of B.WHO) {
    for (const [kind, xs] of Object.entries(o[who])) {
      assert.equal(new Set(xs.map((x) => x.id)).size, xs.length, `${who} ${kind}`);
      for (const x of xs) assert.ok(x.name && !x.name.includes('—'), JSON.stringify(x));
    }
  }
});

test('Offer: colours have a swatch', () => {
  for (const who of B.WHO) {
    for (const x of [...B.OFFER[who].colour, ...(B.OFFER[who].beardColour || [])]) {
      const sw = B.swatch(x.id);
      assert.ok(sw, JSON.stringify(x));
      assert.match(sw[0], /^#[0-9a-f]{6}$/);
    }
  }
  assert.ok(B.swatch('42a9a6b5')[1]);                    // 'Intense Blonde Balayage': a base and a highlight
  assert.equal(B.swatch('ca00e972')[1], null);           // 'Dark Brown': one tone
});

test('Offer: story rows in storyhair', () => {
  const sids = SH.STYLES.map(([i]) => i);
  assert.equal(new Set(sids).size, sids.length);
  assert.ok(sids.includes('09ceab10') && sids.includes('44cb5cfa'));
  assert.ok([...SH.STYLES, ...SH.JASON_STYLES].every(([i]) => SH.is_style(parseInt(i, 16))));
  assert.equal(SH.name(0x09ceab10), 'Disguise bob wig 1');
});

// ---------------------------------------------------------------- Choice
test('Choice: refusals in plain words', () => {
  const jasonOnly = BD.STYLES.jason[0][0];
  try { B._norm({ lucia: { style: jasonOnly } }); assert.fail('not refused'); } catch (e) {
    assert.equal(e.code, 'not_offered');
    assert.ok(e.detail.includes("Jason's"));
  }
  assert.equal(code(() => B._norm({ lucia: { beard: '1f9f4954' } })), 'not_offered');
  const unknown = BD.BEARDS.find(([i]) => !(i in B.BEARD_WORN))[0];
  assert.equal(code(() => B._norm({ jason: { beard: unknown } })), 'not_offered');
  assert.equal(code(() => B._norm({ jason: { style: 'zz' } })), 'bad_request');
  assert.equal(code(() => B._norm({ bob: { style: '0099fbbc' } })), 'bad_request');
  assert.equal(code(() => B._norm([])), 'bad_request');
  assert.equal(B._norm({ lucia: { style: '0x0099FBBC' } })[0][2].id, '0099fbbc');
});

// ---------------------------------------------------------------- a save (synthetic: RealSave's checks)
test('round trip, both characters: rows, looks, nothing else', async () => {
  const b = synthSave();
  const [out, log] = B.apply(b, EDIT);
  assert.equal(log.length, 6);
  assert.ok(log.every((x) => x.experimental));
  // the inventory: one row per slot, the new item (no row before: one added under the wardrobe)
  const r1 = { lucia: rows(out, 'lucia'), jason: rows(out, 'jason') };
  for (const [who, slot, want] of [['lucia', 0x68146fbf, 0x0099fbbc], ['lucia', 0xc428c925, 0x42a9a6b5], ['jason', 0x68146fbf, 0x0666cda6],
    ['jason', 0x1eeeb258, 0xb5a160bd], ['jason', 0x104ddb0a, 0x458f434e]]) {
    assert.equal(r1[who][slot]?.length, 1, `${who} ${slot.toString(16)}`);
    assert.equal(r1[who][slot][0][0], want);
  }
  assert.ok(!(0xc428c925 in r1.jason));                     // not picked: no row added
  // the looks: every look with hair wears the picks, the beard colour as the game writes it
  for (const who of B.WHO) {
    const old = looks(b, who);
    for (const [rec, kits] of looks(out, who)) {
      const o = old.get(rec);
      if (!isHair(o)) { assert.deepEqual(kits, o); continue; }
      const k = ids(kits);
      if (who === 'lucia') {
        for (const want of [0x0099fbbc, 0x42a9a6b5]) assert.ok(k.includes(want), `${rec.toString(16)} ${want.toString(16)}`);
        assert.ok(!k.includes(0x2e50b2e8));
        if (rec === BASE_LOOK) assert.ok(k.includes(0xed030e9a));
        assert.equal(k.indexOf(0x42a9a6b5), k.indexOf(0x0099fbbc) + 1);              // a colour goes after the style
      } else {
        assert.ok(k.includes(0x0666cda6) && k.includes(0xa2793f3a) && !k.includes(0x6bfbdc1a));
        const i = k.indexOf(0x458f434e);
        assert.deepEqual(k.slice(i + 1, i + 5), [0x7f232e65, 0x5c4b22e5, 0x89976e69, 0x8d129233]);
        assert.equal(kits.length - o.length, 5);                                         // his beard colour's 5 kits
      }
      assert.ok(kits.every(([, st]) => st === BASE));
    }
  }
  // every other section byte for byte
  const s0 = new fl.Save(b), s1 = new fl.Save(out), keep = new Set([s0.index(P.LOOKS), s0.index(money.SEC_INV)]);
  assert.ok(s0.secs.every((x, i) => keep.has(i) || x === s1.secs[i]));
  // read back, and the same edit again changes nothing
  const rd = Object.fromEntries(B.read(out).characters.map((c) => [c.key, c]));
  assert.equal(rd.lucia.current.style.id, '0099fbbc');
  assert.equal(rd.jason.current.beard.name, 'Patchy Chevron & Goatee');
  assert.equal(rd.jason.current.beardColour.id, '458f434e');
  const [again, log2] = B.apply(out, EDIT);
  assert.equal(again, out);
  assert.deepEqual(log2, []);
  // and through the edit pipeline
  const [out2] = await A.apply(b, { barber: EDIT });
  for (const who of B.WHO) assert.deepEqual(ids(looks(out2, who).get(BASE_LOOK)), ids(looks(out, who).get(BASE_LOOK)));
});

test('a row already there is swapped in its place, with a new GUID', () => {
  const [b] = B.apply(synthSave(), { lucia: { style: '04978c49' } });                  // she now has a style row
  const before = rows(b, 'lucia')[0x68146fbf];
  const [out] = B.apply(b, { lucia: { style: '0099fbbc' } });
  const after = rows(out, 'lucia')[0x68146fbf];
  assert.equal(after.length, 1);
  assert.equal(after[0][0], 0x0099fbbc);
  assert.notEqual(after[0][1], before[0][1]);
  const pos = (x) => guns._view(guns._inventories(new fl.Save(x).text(money.SEC_INV))[1][guns.NTH.lucia], 'lucia').rows.findIndex((r) => r.slot === 0x68146fbf && r.list === 1);
  assert.equal(pos(out), pos(b));                                                       // the old row's place
});

test('a story style changes only the looks', () => {
  const b = synthSave();
  const [out, log] = B.apply(b, { lucia: { style: '09ceab10' } });                      // the Tourist Trap bob wig
  assert.equal(log[0].source, 'story');
  assert.equal(new fl.Save(out).text(money.SEC_INV), new fl.Save(b).text(money.SEC_INV));
  for (const kits of looks(out, 'lucia').values()) if (kits.some(([k]) => SH.is_style(k))) assert.ok(ids(kits).includes(0x09ceab10));
  assert.deepEqual(looks(out, 'jason'), looks(b, 'jason'));
});

test('a beard colour held as its four shades: the shades swapped, no item kit added', () => {
  const jet = [0x4f935c6b, 0xef637836, 0x515bc092, 0x3821c17d];                         // Intense Jet Black's four
  const b = synthSave({ jason: new Map([[BASE_LOOK, [[[0xe2e1e38b, BASE], [0xca00e972, BASE], [0x6bfbdc1a, BASE], ...jet.map((h) => [h, BASE])], 0, 0]]]) });
  assert.equal(Object.fromEntries(B.read(b).characters.map((c) => [c.key, c])).jason.current.beardColour.id, '922b201d');
  const [out] = B.apply(b, { jason: { beardColour: 'ff32a24a' } });                     // Blonde Ash
  const k = ids(looks(out, 'jason').get(BASE_LOOK));
  const i = k.indexOf(0x55df024b);
  assert.deepEqual(k.slice(i, i + 4), [0x55df024b, 0x10a378ae, 0x17ac4f72, 0x11ab0a19]);
  assert.ok(!k.includes(0x4f935c6b));
  assert.equal(k.length, looks(b, 'jason').get(BASE_LOOK).length);
  assert.equal(rows(out, 'jason')[0x104ddb0a][0][0], 0x60f85e8e);
});

test('a look that can\'t be read safely is skipped, the others changed', () => {
  const b = synthSave({ lucia: new Map([[BASE_LOOK, [[[0xa1d959d6, BASE], [0xafa8b4c2, BASE]], 0, 0]], [0x2750d0b2, [[[0xa1d959d6, BASE], [0x04978c49, BASE]], 0, 0]]]) });
  const [out, log] = B.apply(b, { lucia: { style: '0099fbbc' } });
  assert.deepEqual(log[0].skipped, ['2750d0b2 two_styles']);
  assert.equal(log[0].records, 1);
  assert.deepEqual(looks(out, 'lucia').get(0x2750d0b2), looks(b, 'lucia').get(0x2750d0b2));
  // every look with hair skipped: refused
  const both = synthSave({ lucia: new Map([[BASE_LOOK, [[[0xa1d959d6, BASE], [0x04978c49, BASE]], 0, 0]]]) });
  assert.equal(code(() => B.apply(both, { lucia: { style: '0099fbbc' } })), 'barber_layout');
});

test('no look with hair: barber_no_hair', () => {
  const b = synthSave({ lucia: new Map() });
  assert.equal(Object.fromEntries(B.read(b).characters.map((c) => [c.key, c])).lucia.problem, 'barber_no_hair');
  assert.equal(code(() => B.apply(b, { lucia: { style: '0099fbbc' } })), 'barber_no_hair');
});

// a main-list row under the wardrobe, written by items' own writer (the barber's add path)
function addRow(b, who, slot, item) {
  const sv = new fl.Save(b), t = sv.text(money.SEC_INV), [, invs] = guns._inventories(t), nth = guns.NTH[who];
  const st = new items._State(invs[nth], who), plan = new items._Plan(who, st);
  plan.add(1, item, slot, ['old', st.wardrobe]);
  let [high, used, low] = items._console(invs);
  const next = () => { for (;;) { low += 1n; const u = (high << 32n) | low; if (!used.has(u)) { used.add(u); return items._signed(u); } } };
  const [values, np, ni] = items._layout(plan, invs[nth], next);
  sv.set_text(money.SEC_INV, items._edit(t, nth, invs[nth], values, np, ni, []));
  return sv.build();
}

test('several rows at a slot (an edited save) are refused', () => {
  const [one] = B.apply(synthSave(), { lucia: { style: '04978c49' } });
  const two = addRow(one, 'lucia', 0x68146fbf, 0x0099fbbc);                           // a second style row, as "Add everything" left them
  assert.equal(rows(two, 'lucia')[0x68146fbf].length, 2);
  assert.equal(code(() => B.apply(two, { lucia: { style: '254bc70b' } })), 'several_rows');
  assert.equal(B.apply(two, { lucia: { style: '09ceab10' } })[1].length, 1);             // a story style needs no row: still fine
});

// ---------------------------------------------------------------- real saves, read in memory
test('real saves: read, a round trip on both characters, and the same edit again', { skip: !hasRealSaves() && 'no real saves on this computer' }, () => {
  for (const { slot, jsav: b } of realSaves()) {
    const r = Object.fromEntries(B.read(b).characters.map((c) => [c.key, c]));
    if (r.lucia.problem || r.jason.problem) continue;
    const edit = { lucia: { style: '0099fbbc', colour: '42a9a6b5' }, jason: { style: '0666cda6', beard: 'b5a160bd' } };
    const [out, log] = B.apply(b, edit);
    assert.equal(log.length, 4, slot);
    const rd = Object.fromEntries(B.read(out).characters.map((c) => [c.key, c]));
    assert.equal(rd.lucia.current.style.id, '0099fbbc', slot);
    assert.deepEqual(rd.lucia.rows.style, ['0099fbbc'], slot);
    assert.equal(rd.jason.current.beard.id, 'a2793f3a', slot);
    assert.equal(B.apply(out, edit)[0], out, slot);
  }
});
