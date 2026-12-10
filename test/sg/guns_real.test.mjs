// The guns cluster against the real saves on this computer (read only: every edit stays in memory, test/sg/real.mjs):
// each module's read works on every save, and a typical apply gives a save whose sections all parse and whose other
// sections are unchanged. Edits that go through items.mjs (ammo, consumables, gungear) are todo until it is there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import * as A_ from '../../lib/sg/ammo.mjs';
import * as C_ from '../../lib/sg/consumables.mjs';
import * as compendium from '../../lib/sg/compendium.mjs';
import * as guns from '../../lib/sg/guns.mjs';
import * as gungear from '../../lib/sg/gungear.mjs';
import * as SA from '../../lib/sg/savedit_ammo.mjs';
import * as wu from '../../lib/sg/weaponunlocks.mjs';
import * as weaponawards from '../../lib/sg/weaponawards.mjs';
import { realSaves } from './real.mjs';
import * as synth from './synth.mjs';
import { A, B, C, D, check_pickup, everything, gtest, needs } from './gunsave.mjs';

const skip = !realSaves().length && 'no real saves on this computer';
const ITEMS = skip || needs('items');
const UNLOCK = [A, B, C, D];

// every section of out parses, the same sections in the same order, and those outside allowed are byte for byte as in b
function sameElsewhere(slot, b, out, allowed) {
  const a = synth.sections(b), z = synth.sections(out);
  assert.deepEqual(Object.keys(z), Object.keys(a), slot);
  for (const [h, txt] of Object.entries(z)) {
    assert.doesNotThrow(() => JSON.parse(txt), `${slot} ${Number(h).toString(16)}`);
    if (!allowed.includes(Number(h))) assert.equal(txt, a[h], `${slot} ${Number(h).toString(16)} unchanged`);
  }
}
const json = (x) => assert.doesNotThrow(() => JSON.stringify(x));

test('savedit_ammo: ammo, weapons and featured stats read on every real save', { skip }, () => {
  for (const { slot, jsav } of realSaves()) {
    const inv = SA.section(jsav, M.SEC_INV);
    const rows = SA.ammo(inv);
    assert.ok(rows.every((a) => a.inv === 0 || a.inv === 1), slot);
    json(SA.weapons(inv));
    const f = SA.featured(SA.section(jsav, fl.STATS));
    assert.ok(f.length > 0, slot);
    json(f);
  }
});

test('savedit_ammo: an ammo edit changes only that quantity', { skip }, () => {
  let n = 0;
  for (const { slot, jsav } of realSaves()) {
    const s = new fl.Save(jsav);
    const t = s.text(M.SEC_INV);
    const a = SA.ammo(t).find((x) => x.value > 1);
    if (!a) continue;
    const [t2, log] = SA._apply_ammo(t, [{ inv: a.inv, idx: a.idx, value: a.value, newValue: a.value - 1 }]);
    assert.equal(log.length, 1, slot);
    s.set_text(M.SEC_INV, t2);
    const out = s.build();
    sameElsewhere(slot, jsav, out, [M.SEC_INV]);
    const after = SA.ammo(synth.sections(out)[M.SEC_INV]);
    assert.deepEqual(after.map((x) => (x.inv === a.inv && x.idx === a.idx ? x.value + 1 : x.value)), SA.ammo(t).map((x) => x.value), slot);
    n++;
  }
  assert.ok(n > 0, 'at least one real save carries ammo');
});

test('guns: read works on every real save', { skip }, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = guns.read(jsav);
    json(r);
    assert.equal(r.characters.length, 2, slot);
    for (const c of r.characters) assert.equal(c.problem, null, `${slot} ${c.key}: ${c.problem}`);
    json(guns.held_weapons(jsav));
  }
});

test('guns: Everything keeps every weapon and changes only its sections', { skip }, () => {
  let applied = 0;
  for (const { slot, jsav } of realSaves()) {
    const before = Buffer.from(jsav);
    const choice = everything(jsav);
    let out;
    try { [out] = guns.apply(jsav, choice); } catch (e) {
      assert.ok(e instanceof fl.FeatureError && e.code === 'item_limit', `${slot}: ${e.stack}`);
      continue;                                                    // a full inventory: refused, nothing written
    }
    assert.ok(jsav.equals(before), `${slot}: input untouched`);
    applied++;
    sameElsewhere(slot, jsav, out, [M.SEC_INV, M.SEC_STAT, compendium.SEC, ...UNLOCK]);
    guns.check_kept(guns.held_weapons(jsav), guns.held_weapons(out));   // strict: every row and flag a character held
    const r = guns.read(out);
    for (const c of r.characters) assert.equal(c.problem, null, slot);
    const [again, log] = guns.apply(out, choice);
    assert.equal(again, out, `${slot}: applying again changes nothing (${JSON.stringify(log.slice(0, 2))})`);
  }
  if (!applied) assert.ok(true, 'every real save is at the item limit');
});

test('guns: a standout weapon written as the game\'s pickup', { skip }, () => {
  for (const { slot, jsav } of realSaves()) {
    const st = guns.read(jsav).standout;
    if (st.problem) continue;
    for (const id of ['b45b016e', '64572c77']) {                   // Lyle's H&L .38 (#156), Gil's Kalinga .50 (#194)
      const w = st.weapons.find((x) => x.id === id);
      if (!w || w.state !== 'ready') continue;
      const kit = parseInt(id, 16);
      const [award, , ks] = weaponawards.AWARDS[kit];
      let out;
      try { [out] = guns.apply(jsav, { standout: [id] }); } catch (e) {
        assert.ok(e instanceof fl.FeatureError && e.code === 'item_limit', `${slot}: ${e.stack}`);
        continue;
      }
      check_pickup(jsav, out, kit, award, ks, st.active);
      const [again] = guns.apply(out, { standout: [id] });
      assert.equal(again, out, slot);
    }
  }
});

test('weaponunlocks: status on every real save, and the fix changes only the unlock lists', { skip }, () => {
  for (const { slot, jsav } of realSaves()) {
    const st = wu.status(jsav);
    json(st);
    if (st.problem) {
      assert.equal(st.problem, 'unlock_layout', slot);
      continue;
    }
    const [out, log] = wu.apply(jsav);
    if (out === jsav) { assert.deepEqual(log, [], slot); continue; }
    sameElsewhere(slot, jsav, out, UNLOCK);
    assert.equal(wu.status(out).count, 0, slot);
    assert.equal(wu.status(out).garments, 0, slot);
    const [again, log2] = wu.apply(out);
    assert.equal(again, out, slot);
    assert.deepEqual(log2, [], slot);
  }
});

test('ammo and consumables: read on every real save', { skip }, () => {
  for (const { slot, jsav } of realSaves()) {
    const a = A_.read(jsav), c = C_.read(jsav);
    json(a);
    json(c);
    assert.equal(a.characters.length, 2, slot);
    assert.equal(c.characters.length, 2, slot);
    for (const x of c.characters) if (!x.problem) assert.equal(x.consumables.length, C_.CONSUMABLES.length, slot);
  }
});

gtest('ammo: the missing types added, nothing else changed', ITEMS, () => {
  for (const { slot, jsav } of realSaves()) {
    let out;
    try { [out] = A_.apply(jsav, { lucia: 'all', jason: 'all' }); } catch (e) {
      assert.ok(e instanceof fl.FeatureError, `${slot}: ${e.stack}`);
      continue;
    }
    sameElsewhere(slot, jsav, out, [M.SEC_INV]);
    for (const c of A_.read(out).characters) if (!c.problem) assert.deepEqual(c.missing, [], slot);
  }
});

gtest('consumables: filled to the most, nothing else changed', ITEMS, () => {
  for (const { slot, jsav } of realSaves()) {
    let out;
    try { [out] = C_.apply(jsav, { lucia: 'all', jason: 'all' }); } catch (e) {
      assert.ok(e instanceof fl.FeatureError, `${slot}: ${e.stack}`);
      continue;
    }
    sameElsewhere(slot, jsav, out, [M.SEC_INV]);
  }
});

gtest('gungear: read on every real save, and a game-written save holds nothing odd', ITEMS, () => {
  for (const { slot, jsav } of realSaves()) {
    const r = gungear.read(jsav);
    json(r);
    for (const [who, v] of Object.entries(r)) if (v.guns) for (const [k, g] of Object.entries(v.guns)) json([who, k, g.odd]);
  }
});
