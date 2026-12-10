// Port of NotHGM/save-garage tests/test_gang_clear.py (GPL-3.0, with the additional terms in NOTICE), minus the
// RealSaves class (the owner's saves): Clear gang operations already found (gangs THE SAFE SUBSET; 1.51.0, from pull
// request #128's follow-up by NexusRisen, tested on a PS5 by him). Experimental. Only a location the game has a record
// of, found in all three places, one of the 39, in step, with every item seen there taken, is offered; it is cleared the
// way the game-written saves hold a cleared one. Issue #116: a hideout stuck on an owned luxury watch is offered and its
// watch slot taken. Synthetic saves. mock.patch.object becomes the modules' _patch (it returns the undo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as checklist from '../../lib/sg/checklist.mjs';
import * as K from '../../lib/sg/collectibles2.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as G from '../../lib/sg/gangs.mjs';
import * as HW from '../../lib/sg/hideoutwatches.mjs';
import * as items from '../../lib/sg/items.mjs';
import * as A from '../../lib/sg/apply.mjs';
import * as synth from './synth.mjs';
import * as C from './c2synth.mjs';

const ST = 'story000';
const EXP = { clear_found: 'all', experimental: true };
const FOUND = 'compoundkoltbowlingalley';          // found, every seen item taken: offered (tipped: 0x3e, map 0x300)
const UNTIPPED = 'compoundkoltstashhouse';         // found without a tip: offered (0x32, map 0x200)
const TIPPED = 'compoundkoltabandonedhotel';       // a tip only: refused (not_found)
const LOOT = 'compoundkoltandassociatesdocks';     // found, an item seen and not taken: refused (items_left)
const WATCH = 'compoundguardiabrothersstagingpoint';   // issue #116: only its Crowex watch left, owned
const WATSON = 'compoundlapolillanegrasafehouse';  // 1.52.1: only its Blanc & Giroux watch left, garment not mapped
const CLEARED = 'compoundkoltworkvangarage';       // cleared by the game
const STILT = 'compoundkingfishersstilthouse';     // not one of the 39: refused
const OTHER = 0x13572468;                          // an unrelated Discovery entry
const TRAP = 'compoundpttyhouselockup';            // 1.55.0 (#116, 7 Dec 2026): robbed, recovering, only its watch left
const SAFE = 0x3825210a, CROWEX = 0xb0f0574a, BG = 0x415c4713, BG_TRAP = 0xee789964;

const o = (n) => G._owner(n);
const code = (fn) => { try { fn(); } catch (e) { return e.code; } return 'no error'; };
const none = () => ({ lucia: new Set(), jason: new Set() });
const same = (r, b) => { assert.equal(r[0], b); assert.deepEqual(r[1], []); };
// with HW._owned replaced (and gangs._watch_keys_found), as unittest's mock.patch.object
function withOwned(owned, fn, keys = null) {
  const undo = [HW._patch({ _owned: typeof owned === 'function' ? owned : () => owned })];
  if (keys) undo.push(G._patch({ _watch_keys_found: () => keys }));
  try { return fn(); } finally { undo.reverse().forEach((u) => u()); }
}

// trap: null, or Southside Trap House as lulu1125088's 7 Dec 2026 save holds it (#116): robbed once, its one item (a
// Blanc & Giroux watch) not taken, the record's hit bit dropped while it recovers ({recovery: false} leaves
// RecoveryTimestamp out, status overrides 0x23e)
function build({ watch_owned = true, watson = false, trap = null, extra_rows = [], extra_sections = [] } = {}) {
  const st = new Map([[o(FOUND), [1, 0, 1, 1]], [o(UNTIPPED), [1, 0, 0, 0]], [o(TIPPED), [0, 0, 0, 0]], [o(LOOT), [1, 0, 0, 0]],
    [o(WATCH), [1, 0, 1, 3]], [o(CLEARED), [1, 1, 1, 1]], [o(STILT), [1, 0, 0, 0]]]);
  const slots = new Map([[o(FOUND), [[G.SLOTS[1], SAFE, true]]], [o(LOOT), [[G.SLOTS[0], SAFE, false]]],
    [o(WATCH), [[G.SLOTS[0], SAFE, true], [G.SLOTS[1], SAFE, true], [G.SLOTS[2], CROWEX, false], [G.SLOTS[3], SAFE, true]]],
    [o(CLEARED), [[G.SLOTS[1], SAFE, true]]]]);
  if (watson) {                                      // as lulu1125088's save holds it: 3 items taken, the watch left
    st.set(o(WATSON), [1, 0, 3, 3]);
    slots.set(o(WATSON), [[G.SLOTS[0], SAFE, true], [G.SLOTS[1], SAFE, true], [G.SLOTS[2], SAFE, true], [G.SLOTS[3], BG, false]]);
  }
  if (trap !== null) {
    st.set(o(TRAP), [1, 0, 1, 0]);
    slots.set(o(TRAP), [[G.SLOTS[1], BG_TRAP, false]]);
  }
  let rows = [];
  const sums = {};
  for (const [name, gang] of G.LOCATIONS) {
    const h = o(name);
    const [d, c, hits, its] = st.get(h) || [0, 0, 0, 0];
    rows.push(['bool', 'ganglocationdiscovered', 0, h, !!d], ['bool', 'ganglocationcleared', 0, h, !!c],
      ['int32', 'successfulhits', 0, h, hits], ['int32', 'uniqueitemsfound', 0, h, its]);
    for (const q of G.SLOTS) {
      const sl = (slots.get(h) || []).find((x) => x[0] === q) || null;
      rows.push(['bool', G.B_SLOT_TAKEN, q, h, !!(sl && sl[2])], ['u32', G.B_SLOT_ITEM, q, h, sl ? sl[1] : 0]);
    }
    if (gang) {
      const g = (sums[gang] ??= [0, 0, 0, 0, 0]);
      [d, c, hits, its, Number(!!hits)].forEach((v, i) => { g[i] += v; });
    }
  }
  const tot = [0, 1, 2, 3, 4].map((i) => Object.values(sums).reduce((n, g) => n + g[i], 0));
  const BASES = ['ganglocationsdiscovered', 'ganglocationscleared', 'successfulhits', 'uniqueitemsfound', 'uniquehits'];
  for (const [key, q] of G.GANGS) {
    const g = sums[key] || [0, 0, 0, 0, 0];
    rows.push(...BASES.map((b, i) => ['int32', b, q, ST, g[i]]));
  }
  rows.push(...BASES.map((b, i) => ['int32', b, 'allgangs', ST, tot[i]]));
  for (const base of ['valuestolen', 'uniqueencounters', 'kills']) {
    rows.push(...G.GANGS.map(([, q]) => ['int32', base, q, ST, 0]), ['int32', base, 'allgangs', ST, 0]);
  }
  rows.push(['int32', 'successfulhits', 'allgangs', 'withpartner', 0]);
  rows.push(...checklist.LINES.map((ln) => ['float', 'totalprogressmade', ln.qual, ST, ln.key === 'gangs' ? fl.pct32(tot[1], 39) : 0.0]));
  rows = [...rows, ['float', 'totalprogressmade', 0, ST, 0.0], ...extra_rows];

  const rec = (name, status, tasks, unlocked = true, tip = true) => {
    const r = { [G.K_ID]: o(name), [G.K_STATUS]: status, [fl.key('TasksUnlocked')]: unlocked,
      [G.K_TASKS]: tasks.map(([p, res], i) => ({ [G.K_ID]: 0x1000 + i, [G.K_TASK_PROGRESS]: p, [G.K_TASK_RESOLVED]: res })) };
    if (tip) r[G.K_TIP] = 0xc9e1fd05;
    return r;
  };
  const data = [rec(FOUND, 0x4be, [[1, true], [0, false]]), rec(UNTIPPED, 0x32, [], true, false),
    rec(TIPPED, 0x26, [], false), rec(LOOT, 0x3e, [[0, false]]),
    rec(WATCH, 0xbe, [[1, true], [1, true], [1, true], [0, false]]),
    rec(CLEARED, 0x8be, [[1, true]]), rec(STILT, 0x3e, [])];
  if (watson) data.push(rec(WATSON, 0xbe, [[1, true], [1, true], [1, true], [0, false]]));
  if (trap !== null) {
    data.push({ ...rec(TRAP, trap.status ?? 0x23e, [[0, false]]),
      [fl.key('EngagedTimestamp')]: 1574789982, [fl.key('AttackedTimestamp')]: 1574791302,
      [G.K_ROBBED]: 1574791303, [fl.key('CooldownTimestamp')]: 0, [fl.key('RestockTimestamp')]: 1574964103,
      ...(trap.recovery ?? true ? { [G.K_RECOVERY]: 1574964103 } : {}) });
  }
  const ent = { [G.K_DATA]: data, [G.K_GANGS]: G.GANGS.map(([, q]) => ({ [G.K_ID]: q, [G.K_KNOWN]: true })) };
  const fs = [[o(FOUND), 0x700], [o(UNTIPPED), 0x200], [o(TIPPED), 0x100], [o(LOOT), 0x300], [o(WATCH), 0x300],
    [o(CLEARED), 0x380], [o(STILT), 0x300], [OTHER, 0xc0], ...(watson ? [[o(WATSON), 0x300]] : []),
    ...(trap !== null ? [[o(TRAP), 0x300]] : [])];
  const dis = { [G.K_DISCOVERED]: [], [G.K_CATS]: [], [G.K_FLAGSTATE]: fs.map(([h, f]) => ({ [G.K_NAME]: { $data: '0x' + fl.hexid(h) }, [G.K_STATEFLAGS]: f })) };
  const b = synth.container([[fl.STATS, synth.stats_section(rows)], [G.SEC_ENTERPRISES, synth.code_section(G.SEC_ENTERPRISES, ent)],
    [G.SEC_DISCOVERY, synth.code_section(G.SEC_DISCOVERY, dis)], [0x3000010d, synth.empty_challenges()], ...extra_sections]);
  const owned = { lucia: watch_owned ? new Set([HW.J(HW.LOCATION_GARMENT[WATCH][1])]) : new Set(), jason: new Set() };
  return [b, owned];
}

const loc = (r, name) => r.locations.find((x) => x.id === fl.hexid(o(name)));
const entOf = (b) => new Map(fl.payload(new fl.Save(b).text(G.SEC_ENTERPRISES), G.SEC_ENTERPRISES)[G.K_DATA].map((e) => [e[G.K_ID], e]));
const sortS = (xs) => [...xs].sort();

// ---------------------------------------------------------------- GangClear (HW._owned patched to the build's)
const gc = (name, fn) => test('GangClear: ' + name, () => {
  const [b, owned] = build();
  withOwned([owned, none()], () => fn(b));
});

gc('what is offered', (b) => {
  const r = G.read(b);
  const why = Object.fromEntries([FOUND, UNTIPPED, TIPPED, LOOT, WATCH, CLEARED, STILT].map((n) => [n, loc(r, n).clearWhy]));
  assert.deepEqual(why, { [FOUND]: null, [UNTIPPED]: null, [TIPPED]: 'not_found', [LOOT]: 'items_left', [WATCH]: null,
    [CLEARED]: 'cleared', [STILT]: 'not_counted' });
  assert.deepEqual(loc(r, WATCH).watch116, [fl.hexid(G.SLOTS[2])]);
  assert.deepEqual(sortS(r.clearFound.offered), sortS([FOUND, UNTIPPED, WATCH].map((n) => fl.hexid(o(n)))));
  const listed = new Set([FOUND, UNTIPPED, TIPPED, LOOT, WATCH, CLEARED].map(o));
  assert.ok(r.locations.filter((x) => x.counted && !listed.has(o(x.owner))).every((x) => x.clearWhy === 'no_record'));
});

test('GangClear: an unmapped hideout with its brand owned', () => {
  // 1.52.1 (lulu1125088 on #116, #138): Watson Bay Safehouse's watch garment isn't known; offered once both characters
  // own every Blanc & Giroux watch a game-written save has shown, else left as it was
  const [b, owned] = build({ watson: true });
  const full = Object.fromEntries(Object.entries(owned).map(([w, s]) => [w, new Set([...s, ...HW._watches(w, 'blancgiroux').keys()])]));
  withOwned([full, none()], () => {
    const x = loc(G.read(b), WATSON);
    assert.deepEqual([x.clearWhy, x.watch116, x.watch116Basis], [null, [fl.hexid(G.SLOTS[3])], 'brand']);
    assert.equal(loc(G.read(b), WATCH).watch116Basis, 'known');
    const [out, log] = G.apply(b, EXP);
    assert.ok(log.filter((y) => y.what === 'gang_clear').map((y) => y.id).includes(fl.hexid(o(WATSON))));
    const after = loc(G.read(out), WATSON);
    assert.ok(after.cleared && after.inSync);
    assert.ok(after.items.every((sl) => sl.taken));
    same(G.apply(out, EXP), out);
  });
  const game = [...HW._watches('jason', 'blancgiroux').keys()].filter((h) => items.ITEMS.get(h).tg.includes('game')).sort((a, z) => a - z);
  const short = { ...full, jason: new Set([...full.jason].filter((h) => h !== game[0])) };   // Jason lacks one he could still be given
  withOwned([short, none()], () => assert.equal(loc(G.read(b), WATSON).clearWhy, 'items_left'));
  withOwned([owned, none()], () => assert.equal(loc(G.read(b), WATSON).clearWhy, 'items_left'));
});

test('GangClear: a watch not owned is refused', () => {
  const [b, owned] = build({ watch_owned: false });
  withOwned([owned, none()], () => assert.equal(loc(G.read(b), WATCH).clearWhy, 'items_left'));
});

gc('clear all', (b) => {
  const [out, log] = G.apply(b, EXP);
  assert.deepEqual(sortS(log.filter((x) => x.what === 'gang_clear').map((x) => x.id)), sortS([FOUND, UNTIPPED, WATCH].map((n) => fl.hexid(o(n)))));
  const ent = entOf(out), ent0 = entOf(b);
  assert.equal(ent.get(o(FOUND))[G.K_STATUS], 0x8be);                   // 0x4be: 0x400 gone, tip kept
  assert.equal(ent.get(o(UNTIPPED))[G.K_STATUS], 0x8ba);                // 0x32: the game's untipped clear
  assert.equal(ent.get(o(WATCH))[G.K_STATUS], 0x8be);
  assert.deepEqual(ent.get(o(FOUND))[G.K_TASKS].map((t) => [t[G.K_TASK_PROGRESS], t[G.K_TASK_RESOLVED]]), [[1, true], [1, true]]);
  for (const n of [TIPPED, LOOT, CLEARED, STILT]) assert.deepEqual(ent.get(o(n)), ent0.get(o(n)));   // left as they were
  const dis = fl.payload(new fl.Save(out).text(G.SEC_DISCOVERY), G.SEC_DISCOVERY);
  const fs = new Map(dis[G.K_FLAGSTATE].map((e) => [G._hash(e[G.K_NAME]), e[G.K_STATEFLAGS]]));
  assert.equal(dis[G.K_FLAGSTATE].length, 8);                           // nothing appended
  assert.deepEqual([fs.get(o(FOUND)), fs.get(o(UNTIPPED)), fs.get(o(WATCH))], [0x380, 0x280, 0x380]);
  assert.deepEqual([fs.get(o(TIPPED)), fs.get(o(LOOT)), fs.get(OTHER)], [0x100, 0x300, 0xc0]);
  const st = synth.stats_of(out);
  for (const n of [FOUND, UNTIPPED, WATCH]) {
    assert.ok(st.value('ganglocationcleared', 0, o(n)));
    assert.ok(st.value('successfulhits', 0, o(n)) >= 1);
  }
  assert.ok(st.value(G.B_SLOT_TAKEN, G.SLOTS[2], o(WATCH)));             // issue #116: the watch taken
  assert.equal(st.value('uniqueitemsfound', 0, o(WATCH)), 4);
  assert.ok(!st.value(G.B_SLOT_TAKEN, G.SLOTS[0], o(LOOT)));
  const r = G.read(out);
  assert.equal(r.checklist.value, 4);
  assert.ok(r.checklist.percentConsistent && r.sectionsInSync && r.allGangs.countersMatchLocations);
  assert.ok(r.gangs.every((g) => g.countersMatchLocations));
  same(G.apply(out, EXP), out);                                          // written twice: nothing changes
  assert.equal(new fl.Save(b).text(0x3000010d), new fl.Save(out).text(0x3000010d));
});

gc('one by one, and refusals', (b) => {
  const [out, log] = G.apply(b, { clear_found: [fl.hexid(o(UNTIPPED))], experimental: true });
  assert.deepEqual(log.filter((x) => x.what === 'gang_clear').map((x) => x.id), [fl.hexid(o(UNTIPPED))]);
  assert.ok(!loc(G.read(out), FOUND).cleared);
  for (const n of [TIPPED, LOOT, STILT]) assert.equal(code(() => G.apply(b, { clear_found: [fl.hexid(o(n))], experimental: true })), 'gang_not_offered');
  same(G.apply(b, { clear_found: [fl.hexid(o(CLEARED))], experimental: true }), b);
  assert.equal(code(() => G.apply(b, { clear_found: 'all' })), 'gang_experimental_off');
  for (const bad of [{ clear_found: 'all', experimental: true, x: 1 }, { clear_found: 3, experimental: true }]) {
    assert.equal(code(() => G.apply(b, bad)), 'bad_request');
  }
});

gc('with the counter pick', (b) => {
  const [out] = G.apply(b, { ...EXP, counter_only: true });
  assert.equal(synth.stats_of(out).value('ganglocationscleared', 'allgangs'), 39);
  assert.ok(loc(G.read(out), FOUND).cleared);
});

gc('the hideout watch repair has nothing left', (b) => {
  const [out] = G.apply(b, EXP);
  assert.ok(loc(G.read(out), WATCH).items.every((sl) => sl.taken));
});

// ---------------------------------------------------------------- TrapHouse116
// lulu1125088's Southside Trap House (#116, 7 Dec 2026, Save Garage 1.54.0), reproduced: the game dropped the hit bit
// while the robbed hideout recovers (Status 0x23e, successfulhits 1); its watch key is marked found by a bulk edit
const NONE = [none(), none()];
const brand = () => [Object.fromEntries(['lucia', 'jason'].map((w) => [w, new Set(HW._watches(w, 'blancgiroux').keys())])), none()];

test('TrapHouse116: robbed and recovering is in step', () => {
  const [b] = build({ trap: {} });
  withOwned(NONE, () => {
    const x = loc(G.read(b), TRAP);
    assert.ok(x.inSync && x.enterprise.recovering);
    assert.deepEqual([x.hits, x.enterprise.hit, x.clearWhy], [1, false, 'items_left']);
    assert.ok(G.read(b).sectionsInSync);
    const [b2] = build({ trap: { recovery: false } });                  // no recovery: out of step as before
    assert.equal(loc(G.read(b2), TRAP).clearWhy, 'out_of_step');
    const [b3] = build({ trap: { status: 0xbe } });                     // the bit kept: in step either way
    assert.ok(loc(G.read(b3), TRAP).inSync);
  });
  const rec = { hit: false, cleared: false, recovering: true };
  assert.ok(G.hit_in_step(rec, 1, false));
  assert.ok(!G.hit_in_step(rec, 1, true));                              // the stats say cleared, the record doesn't
  assert.ok(!G.hit_in_step({ ...rec, recovering: false }, 1, false));
  assert.ok(!G.hit_in_step({ hit: false, cleared: true, recovering: true }, 1, true));
});

function check_cleared(out, log) {
  assert.deepEqual(log.filter((x) => x.what === 'gang_clear').map((x) => x.id), [fl.hexid(o(TRAP))]);
  const ent = entOf(out);
  assert.equal(ent.get(o(TRAP))[G.K_STATUS], 0x8be);                    // 0x200 dropped: the settled cleared record
  assert.deepEqual(ent.get(o(TRAP))[G.K_TASKS].map((t) => [t[G.K_TASK_PROGRESS], t[G.K_TASK_RESOLVED]]), [[1, true]]);
  const x = loc(G.read(out), TRAP);
  assert.ok(x.cleared && x.inSync && x.enterprise.cleared);
  assert.deepEqual([x.items, x.itemsFound, x.mapFlags], [[{ slot: fl.hexid(G.SLOTS[1]), item: 'Blanc & Giroux Watch', taken: true }], 1, '0x380']);
  const r = G.read(out);
  assert.ok(r.sectionsInSync && r.gangs.every((g) => g.countersMatchLocations));
  assert.equal(r.gangs.find((g) => g.key === 'ptty').counters.cleared, 1);
  same(G.apply(out, { clear_found: [fl.hexid(o(TRAP))], experimental: true }), out);
}

test('TrapHouse116: cleared on the brand rule before the watches go', () => {
  const [b] = build({ trap: {} });
  withOwned(brand(), () => {
    const x = loc(G.read(b), TRAP);
    assert.deepEqual([x.clearWhy, x.watch116, x.watch116Basis], [null, [fl.hexid(G.SLOTS[1])], 'brand']);
    const [out, log] = G.apply(b, { clear_found: [fl.hexid(o(TRAP))], experimental: true });
    check_cleared(out, log);
  });
});

test('TrapHouse116: cleared on the marked key after the watches go', () => {
  const [b] = build({ trap: {} });
  withOwned(NONE, () => {
    assert.equal(loc(G.read(b), TRAP).clearWhy, 'items_left');           // no key marked: pick it up
  });
  withOwned(NONE, () => {
    const x = loc(G.read(b), TRAP);
    assert.deepEqual([x.clearWhy, x.watch116Basis], [null, 'key']);
    const [out, log] = G.apply(b, { clear_found: [fl.hexid(o(TRAP))], experimental: true });
    check_cleared(out, log);
  }, new Set([TRAP]));
  withOwned(() => { throw new Error('no inventory'); }, () => {
    assert.equal(loc(G.read(b), TRAP).watch116Basis, 'key');              // the wardrobe unreadable: the key alone
  }, new Set([TRAP]));
});

test('TrapHouse116: the key read, and a save edit with the key repair', async () => {
  // the collectibles section as collectibles2 reads it: the trap house's key (blancgiroux010) found with a bulk edit's
  // stamp. The key repair and the clear in one edit: the clear runs first, so the key stays found next to the slot taken
  const key = K.WATCHES[Object.fromEntries(K.HIDEOUT_WATCHES)[TRAP]];
  const coll = C.save({ unique: C.swept([key]) });
  const rows = [...['collectiblesetscompleted', 0x3207163f, 'collectiblecards'].map((q) => ['int32', 'numcollected', q, ST, 0]),
    ['int32', 'numcollected', 'collectibles', ST, 41]];
  const [b] = build({ trap: {}, extra_rows: rows,
    extra_sections: [[K.SEC, new fl.Save(coll).text(K.SEC)], [K.SPAWN, new fl.Save(coll).text(K.SPAWN)]] });
  assert.deepEqual(G._watch_keys_found(b), new Set([TRAP]));
  assert.deepEqual(K.read(b).repairs.hideoutWatches.stuck.map((x) => x.owner), [TRAP]);
  const rep = { categories: [], repair: ['hideout_watches'], experimental: ['hideoutwatches'] };
  const undo = HW._patch({ _owned: () => NONE });
  try {
    assert.equal(loc(G.read(b), TRAP).watch116Basis, 'key');
    const [out] = await A.apply(b, { completion: { gangs: { clear_found: [fl.hexid(o(TRAP))], experimental: true }, collectibles: rep } });
    assert.ok(loc(G.read(out), TRAP).cleared);
    assert.deepEqual(C.entries(out, 'U', [key]), [[C.SWEEP, K.DONE]]);    // left found
    assert.deepEqual(K.read(out).repairs.hideoutWatches.stuck, []);
    const [alone] = await A.apply(b, { completion: { collectibles: rep } });   // the key repair alone (1.55.0)
    assert.deepEqual(C.entries(alone, 'U', [key]), [[0, 0]]);
    assert.equal(loc(G.read(alone), TRAP).clearWhy, 'items_left');
  } finally { undo(); }
});
