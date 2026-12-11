// copyedits: copy one save's queued edits to other saves (Save Garage's engine/copyedits.py, GitHub issue #27). The
// per-part translations are also tested where their parts are: ammo.test.mjs (missingAmmo), guns_copy.test.mjs and
// guns_standout.test.mjs (guns), outfits.test.mjs and outfits_place.test.mjs (outfits), and the garage_*.test.mjs files
// (garage). Here: SaVIt's own shapes (money by account, savit edits), what is never copied, the Autosave size limit
// and count().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../lib/sg/copyedits.mjs';
import * as A from '../../lib/sg/apply.mjs';
import { J, ammo_save } from './gunsave.mjs';
import { realSaves, hasRealSaves } from './real.mjs';

const realSkip = !hasRealSaves() && 'no real saves on this computer';
const gunSave = () => ammo_save([[J('ammo_pistol'), 40]], [[J('ammo_rifle'), 10]]);

test('what names one save\'s own things is left out, with the reason', async () => {
  const b = gunSave();
  const [out, skipped] = await C.translate(b, b, { raw: [{ label: 'Row 5' }, {}], fixInventory: { lucia: true }, storyHair: { lucia: 'x' },
    removeItems: [], money: [{ kind: 'cash', character: 'jason', to: 1 }] });
  assert.deepEqual(out, { money: [], ammo: [], stats: [] });
  assert.deepEqual(skipped, [
    { part: 'money', label: "Jason's wallet", why: 'not_in_save' },              // this save has no wallets
    { part: 'raw', label: 'Row 5', why: 'raw' }, { part: 'raw', label: 'Save data', why: 'raw' },
    { part: 'fixInventory', label: 'Inventory repair', why: 'own_save' },
    { part: 'storyHair', label: 'Story hair', why: 'own_save' }]);                // an empty removeItems is nothing to say
});

test('a part the other save refuses is left out, the rest still copied', async () => {
  // the gun save has no world, completion or character sections: each part is tried on its own and left out
  const b = gunSave();
  const edits = { world: { time: '12:00' }, completion: { hoops: { hoops: 'all' } }, savit: [{ type: 'meter', character: 'lucia', value: 3 }],
    missingAmmo: { lucia: 'all' } };
  const [out, skipped] = await C.translate(b, b, edits);
  assert.ok(out.missingAmmo.lucia.length > 0);
  assert.ok(!('world' in out) && !('completion' in out) && !('savit' in out));
  assert.deepEqual(skipped.map((x) => [x.part, x.label]), [['completion', 'hoops'], ['savit', 'savit'], ['world', 'time']]);
  assert.ok(skipped.every((x) => x.why));
});

test('Autosave size: a part that would make it too big is left out', async () => {
  const b = gunSave();
  const edits = { missingAmmo: { lucia: 'all' } };
  const [full] = await C.translate(b, b, edits);
  assert.ok(full.missingAmmo.lucia.length > 0);
  const [out, skipped] = await C.translate(b, b, edits, b.length);  // room for the save as it is, not a byte more
  assert.ok(!('missingAmmo' in out));
  assert.deepEqual(skipped, [{ part: 'missingAmmo', label: 'missingAmmo', why: 'autosave_too_big' }]);
  await assert.rejects(C.translate(b, b, edits, 10), (e) => e.code === 'copy_failed' || e.message === 'copy_failed');
});

test('count: the changes an edits object holds, as the page counts them', () => {
  assert.equal(C.count({}), 0);
  assert.equal(C.count({
    money: [{}, {}], ammo: [{}], stats: [{}, {}, {}], savit: [{}],
    world: { time: '12:00', levels: { lucia: { a: 1, b: 2 }, jason: { c: 3 } }, lucia: { x: 1, y: 2 } },
    completion: { hoops: {}, stunts: {} },
    guns: { lucia: ['a'], jason: ['b', 'c'], experimental: { jason: ['d'] }, copy: { lucia: ['e'] }, legendary: { jason: ['f'] }, standout: ['g', 'h'] },
    items: { add: [{}, {}] }, consumables: { lucia: ['a'], jason: 'all' }, missingAmmo: { jason: ['a', 'b'] },
    outfits: { lucia: ['a', 'b'], jason: { add: ['c'], clear: ['d', 'e'] } },
    garage: { add: [{}], properties: { give: ['a', 'b'] }, plates: [{}], tracker: true, upgrades: [{ add: ['a', 'b'] }], mods: [{ set: { a: 1 } }],
      sirens: [{}], owners: [{}], moves: [{}], specs: [{}] },
  }), 2 + 1 + 3 + 1 + (1 + 3 + 2) + 2 + (1 + 2 + 1 + 1 + 1 + 2) + 2 + 1 + 2 + (2 + 3) + (1 + 2 + 1 + 1 + 2 + 1 + 1 + 1 + 1 + 1));
  assert.ok(C.PARTS.includes('savit') && C.PARTS.includes('garage'));
});

test('real saves: money by account, completion as is, and the copy applies', { skip: realSkip }, async (t) => {
  const R = realSaves();
  if (R.length < 2) return t.skip('needs two real saves');
  const [a, b] = R;
  const wallet = (await A.read(b.jsav, ['money'])).money.items.find((x) => x.kind === 'cash');
  if (!wallet) return t.skip(`${b.slot} has no wallet`);
  const to = wallet.value === 1234 ? 4321 : 1234;
  const edits = { money: [{ kind: 'cash', character: wallet.character, to }], completion: { hoops: { hoops: 'all', scored: true, county_counters: 'update' } } };
  const [out, skipped] = await C.translate(a.jsav, b.jsav, edits);
  assert.deepEqual(skipped, []);
  assert.deepEqual(out.money, edits.money);
  assert.deepEqual(out.completion, edits.completion);
  assert.notEqual(out.completion, edits.completion);                             // a copy, not the same object
  const [done] = await A.apply(b.jsav, out);
  assert.notEqual(done, b.jsav);
  assert.deepEqual((await C.translate(a.jsav, done, { money: edits.money }))[0].money, []);   // that save has this amount now
  const [capped] = await C.translate(a.jsav, b.jsav, { money: [{ kind: 'cash', character: wallet.character, to: wallet.max + 1e6 }] });
  assert.deepEqual(capped.money, wallet.value === wallet.max ? [] : [{ kind: 'cash', character: wallet.character, to: wallet.max }]);
});
