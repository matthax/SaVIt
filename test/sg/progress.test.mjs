// lib/sg/heistprep.mjs, radio.mjs and phonecontacts.mjs: port of tests/test_monty_156.py (synthetic saves) and of
// test_progress_155.py, whose checks ran on the save-garage owner's own saves: here they run on synthetic saves built the
// same way and on the real saves of this computer (read only, in memory). The savedit.apply routes and save-garage's own
// page are left out (savedit.apply is not ported yet; the page is SaVIt's).
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import * as HP from '../../lib/sg/heistprep.mjs';
import * as RA from '../../lib/sg/radio.mjs';
import * as PC from '../../lib/sg/phonecontacts.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as synth from './synth.mjs';
import { realSaves } from './real.mjs';

const err = (fn) => { try { fn(); } catch (e) { if (e instanceof fl.FeatureError) return e; throw e; } return null; };
const code = (fn) => err(fn)?.code;
const noChange = (res, b) => { assert.equal(res[0], b); assert.deepEqual(res[1], []); };
const hx = (x) => '0x' + fl.hexid(x);
function secDiff(a, b) {
  const x = new fl.Save(a), y = new fl.Save(b);
  return new Set(x.ents.filter((e, i) => x.secs[i] !== y.secs[i]).map((e) => e[0]));
}

// ---------------------------------------------------------------- heist prep (test_monty_156)
const BANK = HP.BANK, ML = HP.MISSING_LINK, INTEL = HP.INTEL;
const BANK_UNLOCKS = [0x7835c38e, 0xa36b473f, 0x8cafa4ca, 0x82a7d7b1, 0x730dab74, 0xf452267f, ML, 0x18b477ff, 0x9005659c];
const TOWER_PAIRS = HP.TOWERS.flatMap((x) => [[0, x], [BANK, x]]);
const OTHER_SEC = 0x0635cbd9;
const NO_INTEL = [...BANK_UNLOCKS.map((u) => [BANK, u]), ...TOWER_PAIRS];

function heistText(recs, active = [BANK], keys = ['$0x6af8802a', '$0x7f8ac802']) {
  const rec = (h, u) => { const v = { '$0x6af8802a': h, '$0x7f8ac802': u }; return '{' + keys.map((k) => `"${k}":{"$data":"${hx(v[k])}"}`).join(',') + '}'; };
  const lst = recs.map(([h, u]) => rec(h, u)).join(',') || rec(0, 0);
  const act = active.map((a) => `{"$0xe30a73b2":{"$data":"${hx(a)}"}}`).join(',');
  return `{"$0x24d043f2":{"$0xe9bcf3c7":{"$0x45a134ec":{"$0x13d56f77":[${lst}],"$0xa68c48d1":[${act}],`
    + '"$0x0be2a3c2":[{"$0xe30a73b2":{"$data":"0x88a512ae"}}]}}}}';
}
const heistSave = (recs, opts = {}) => synth.container([[OTHER_SEC, synth.code_section(OTHER_SEC, { '$0x11111111': [1, 2, 3] })],
  [HP.SEC, heistText(recs, opts.active, opts.keys)]]);
const pairs = (b) => HP._records(new fl.Save(b).text(HP.SEC))[1].map(([h, u]) => [h, u]);
function dropRecs(b, pred) {             // a copy of b with the records pred picks taken out of ScriptHeist
  const s = new fl.Save(b);
  let t = s.text(HP.SEC);
  const [, recs] = HP._records(t);
  for (const [h, u, [a, z]] of [...recs].sort((x, y) => y[2][0] - x[2][0])) {
    if (!pred(h, u)) continue;
    t = t[z] === ',' ? t.slice(0, a) + t.slice(z + 1) : t.slice(0, a - 1) + t.slice(z);
  }
  s.set_text(HP.SEC, t);
  return s.build();
}

describe("heist prep: Monty's intel (test_monty_156)", () => {
  test('offered and added right after The Missing Link', () => {
    const b = heistSave(NO_INTEL);
    assert.deepEqual(HP.read(b).intel, { have: false, canAdd: true, why: null });
    const [out, log] = HP.apply(b, { intel: true });
    const want = [...NO_INTEL];
    want.splice(want.findIndex(([h, u]) => h === BANK && u === ML) + 1, 0, [BANK, INTEL]);
    assert.deepEqual(pairs(out), want);
    assert.deepEqual(log, [{ what: 'heist_intel', label: "Monty's intel (The Cartel Heist)", from: 'missing', to: 'recorded', added: ['fa0ce8b8'] }]);
    assert.deepEqual(HP.read(out).intel, { have: true, canAdd: false, why: 'has_intel' });
    const t0 = new fl.Save(b).text(HP.SEC), t1 = new fl.Save(out).text(HP.SEC);
    const ml = '{"$0x6af8802a":{"$data":"0xcab3254f"},"$0x7f8ac802":{"$data":"0xd27a069b"}}';
    const nw = ',{"$0x6af8802a":{"$data":"0xcab3254f"},"$0x7f8ac802":{"$data":"0xfa0ce8b8"}}';
    assert.equal(t1, t0.replace(ml, ml + nw));
    assert.deepEqual(secDiff(b, out), new Set([HP.SEC]));
    noChange(HP.apply(out, { intel: true }), out);
    assert.deepEqual(HP.read(out).towers, HP.read(b).towers);
    assert.deepEqual(HP.read(out).heists[0].steps, HP.read(b).heists[0].steps);
  });
  test("the save's key order is kept", () => {
    const [out] = HP.apply(heistSave(NO_INTEL, { keys: ['$0x7f8ac802', '$0x6af8802a'] }), { intel: true });
    assert.ok(new fl.Save(out).text(HP.SEC).includes('{"$0x7f8ac802":{"$data":"0xd27a069b"},"$0x6af8802a":{"$data":"0xcab3254f"}},'
      + '{"$0x7f8ac802":{"$data":"0xfa0ce8b8"},"$0x6af8802a":{"$data":"0xcab3254f"}}'));
  });
  test('with the towers in one edit', () => {
    const b = heistSave([...BANK_UNLOCKS.map((u) => [BANK, u]), [0, 0x57837023], [BANK, 0x57837023]]);
    const [out, log] = HP.apply(b, { intel: true, towers: 3 });
    assert.deepEqual(log.map((x) => x.what), ['heist_intel', 'heist_towers']);
    const r = HP.read(out);
    assert.deepEqual([r.intel.have, r.towers.count], [true, 3]);
    noChange(HP.apply(out, { intel: true, towers: 3 }), out);
  });
  test('only while the heist is under way after The Missing Link', () => {
    const cases = {
      heist_done: heistSave([...NO_INTEL, [BANK, 0x52635a90], [BANK, HP.COMPLETE]], { active: [0] }),
      not_active: heistSave(NO_INTEL, { active: [0] }),
      no_missing_link: heistSave([[BANK, 0x7835c38e], [BANK, 0x8cafa4ca], [BANK, 0x82a7d7b1]]),
      out_of_step: heistSave([...NO_INTEL, [0, INTEL]]),
    };
    for (const [why, b] of Object.entries(cases)) {
      assert.deepEqual(HP.read(b).intel, { have: false, canAdd: false, why }, why);
      const e = err(() => HP.apply(b, { intel: true }));
      assert.deepEqual([e.code, e.detail], ['intel_not_now', why]);
    }
    assert.equal(HP.read(heistSave(NO_INTEL, { active: [0xcd6c768e] })).intel.why, 'not_active');
  });
  test('a save with the intel is left as it is', () => {
    const have = [...NO_INTEL];
    have.splice(have.findIndex(([h, u]) => h === BANK && u === ML) + 1, 0, [BANK, INTEL]);
    for (const [active, extra] of [[[BANK], []], [[0], [[BANK, 0x52635a90], [BANK, HP.COMPLETE]]]]) {
      const b = heistSave([...have, ...extra], { active });
      assert.deepEqual(HP.read(b).intel, { have: true, canAdd: false, why: 'has_intel' });
      noChange(HP.apply(b, { intel: true }), b);
    }
    const b = heistSave(NO_INTEL);
    for (const c of [{ intel: false }, { intel: null }, {}]) noChange(HP.apply(b, c), b);
  });
  test('bad requests', () => {
    const b = heistSave(NO_INTEL);
    for (const c of [{ intel: 1 }, { intel: 'yes' }, { intel: [true] }, { monty: true }, { intel: true, towers: 9 }, []]) {
      assert.equal(code(() => HP.apply(b, c)), 'bad_request', JSON.stringify(c));
    }
  });
  test("a layout it doesn't know is refused", () => {
    assert.equal(code(() => HP.apply(heistSave([[BANK, ML], ...NO_INTEL.slice(1)]), { intel: true })), 'layout_changed');
  });
  test('the game-written order round-trips: the intel taken out and put back', () => {
    const want = [...NO_INTEL];
    want.splice(want.findIndex(([h, u]) => h === BANK && u === ML) + 1, 0, [BANK, INTEL]);
    const b = heistSave(want);
    const lacking = dropRecs(b, (h, u) => h === BANK && u === INTEL);
    const [out] = HP.apply(lacking, { intel: true });
    assert.equal(new fl.Save(out).text(HP.SEC), new fl.Save(b).text(HP.SEC));   // (the synthetic container's padding is not the game's)
  });
});

describe('heist prep: the cell towers (test_progress_155)', () => {
  const full = heistSave([...BANK_UNLOCKS.map((u) => [BANK, u]).slice(0, 6), ...TOWER_PAIRS, ...BANK_UNLOCKS.slice(6).map((u) => [BANK, u])]);
  test('the board readout', () => {
    const r = HP.read(full);
    const st = Object.fromEntries(r.heists.map((h) => [h.key, h]));
    assert.deepEqual([st.bank.state, st.airport.state], ['active', 'not_started']);
    assert.deepEqual([r.towers.count, r.towers.why], [3, 'all_towers']);
    assert.deepEqual(r.heists.map((h) => h.unknownUnlocks), [[], []]);
    assert.deepEqual(st.bank.steps.map((x) => x.done), [true, true, true, true]);
    const done = HP.read(heistSave([[BANK, 0x7835c38e], [BANK, HP.COMPLETE], [0xcd6c768e, 0x6fcbf3cf], [0xcd6c768e, 0x4b58f3fb], [0xcd6c768e, 0x4da1b2a6]], { active: [0] }));
    const ds = Object.fromEntries(done.heists.map((h) => [h.key, h]));
    assert.deepEqual([ds.bank.state, ds.airport.state, ds.airport.finaleReady], ['done', 'started', true]);
    assert.equal(done.towers.why, 'heist_done');
  });
  test('towers raised from one and from two', () => {
    for (const [gone, start] of [[[0x69d514c6, 0x7bac3874], 1], [[0x7bac3874], 2]]) {
      const one = dropRecs(full, (h, u) => gone.includes(u));
      const r = HP.read(one).towers;
      assert.deepEqual([r.count, r.canRaise], [start, true]);
      for (let n = start + 1; n < 4; n++) {
        const [out, log] = HP.apply(one, { towers: n });
        assert.equal(log[0].to, n);
        assert.equal(HP.read(out).towers.count, n);
        assert.deepEqual(secDiff(one, out), new Set([HP.SEC]));
        noChange(HP.apply(out, { towers: n }), out);
      }
      if (start === 1) assert.equal(new fl.Save(HP.apply(one, { towers: 3 })[0]).text(HP.SEC), new fl.Save(full).text(HP.SEC));
    }
  });
  test('offered only before the finale with one or two towers', () => {
    noChange(HP.apply(full, { towers: 3 }), full);
    const done = heistSave([...NO_INTEL.filter(([, u]) => u !== 0x7bac3874), [BANK, HP.COMPLETE]], { active: [0] });
    assert.deepEqual([code(() => HP.apply(done, { towers: 3 })), err(() => HP.apply(done, { towers: 3 })).detail], ['towers_not_now', 'heist_done']);
    assert.equal(err(() => HP.apply(heistSave(BANK_UNLOCKS.map((u) => [BANK, u])), { towers: 3 })).detail, 'no_towers');
  });
  test('bad requests', () => {
    for (const c of [{ towers: 0 }, { towers: 4 }, { towers: true }, { towers: '3' }, { other: 1 }, []]) {
      assert.ok(code(() => HP.apply(full, c)), JSON.stringify(c));
    }
  });
});

// ---------------------------------------------------------------- radio
const VCRR = RA.VCRR, FLASH = 0x89290e4e, VROCK = 0xc93a6878;
function radioSave(rows) {
  const r = rows.map(([st, tr, on]) => `{"${RA.K_STATION}":{"$data":"${hx(st)}"},"${RA.K_TRACK}":{"$data":"${hx(tr)}"},"${RA.K_ON}":${on}}`);
  const t = `{"${RA.SCRIPT}":{"${fl.key(RA.SEC)}":{"${RA.INNER}":{"${RA.K_TRACKS}":[${r.join(',')}],"$0x9628c93b":[]}}}}`;
  return synth.container([[OTHER_SEC, synth.code_section(OTHER_SEC, { '$0x11111111': 1 })], [RA.SEC, t]]);
}
describe('radio', () => {
  const b = radioSave([[FLASH, 0x111, true], [VCRR, 0x222, false], [VROCK, 0x333, false], [FLASH, 0x444, false], [0x12345678, 0x555, true]]);
  test('read', () => {
    const r = RA.read(b);
    assert.deepEqual([r.rows, r.lockedMusic, r.lockedTalk], [5, 2, 1]);
    assert.deepEqual(r.stations.map((x) => [x.name, x.rows, x.locked]), [['Flash FM', 2, 1], ['V-Rock', 1, 1], [null, 1, 0], ['VCRR', 1, 1]]);
    assert.equal(RA.read(synth.container([[OTHER_SEC, '{}']])).problem, 'layout_changed');
  });
  test('music, then all', () => {
    const [out, log] = RA.apply(b, { unlock: 'music' });
    const r2 = RA.read(out);
    assert.deepEqual([r2.lockedMusic, r2.lockedTalk, r2.rows], [0, 1, 5]);
    assert.deepEqual(log, [{ what: 'radio', label: 'Locked radio tracks', from: 3, to: 1, unlocked: 2, talk: 0 }]);
    const [, rows] = RA._rows(new fl.Save(b).text(RA.SEC)), [, rows2] = RA._rows(new fl.Save(out).text(RA.SEC));
    assert.deepEqual(rows2.map((x) => x.slice(0, 2)), rows.map((x) => x.slice(0, 2)));
    assert.deepEqual(secDiff(b, out), new Set([RA.SEC]));
    noChange(RA.apply(out, { unlock: 'music' }), out);
    const [every, l2] = RA.apply(b, { unlock: 'all' });
    assert.equal(RA.read(every).lockedTalk, 0);
    assert.equal(l2[0].talk, 1);
    assert.equal(new fl.Save(every).text(RA.SEC), new fl.Save(b).text(RA.SEC).replaceAll(':false', ':true'));
  });
  test('refusals', () => {
    for (const c of [{ unlock: 'everything' }, { x: 1 }, null, 'music']) assert.equal(code(() => RA.apply(b, c)), 'bad_request', JSON.stringify(c));
    noChange(RA.apply(b, {}), b);
  });
});

// ---------------------------------------------------------------- phone contacts
const J = PC.SIMS.j, L = PC.SIMS.l, N = PC.SIMS.n;
const NICOLE = 0xd3d89735, GIORGIO = 0x0f450ed3, WYMAN = 0x01d27a98, ANDY = 0x3389fae9;
function contactsSave(rows, erows) {
  const keys = [PC.K_CID, PC.K_TARGETS, PC.K_SUGGESTED];
  const c = rows.map(([cid, sims, sug]) => '{' + keys.map((k) => `"${k}":${k === PC.K_CID ? PC._s32(cid) : k === PC.K_TARGETS
    ? '[' + sims.map((s) => `{"$data":"${hx(s)}"}`).join(',') + ']' : sug}`).join(',') + '}');
  const sims = [J, L, N].map((s) => `{"${PC.K_SIMID}":{"$data":"${hx(s)}"},"$0x00000001":0}`);
  const t = `{"${PC.SCRIPT}":{"${fl.key(PC.SEC)}":{"${PC.INNER}":{"${PC.K_SIMS}":[${sims.join(',')}],"${PC.K_CONTACTS}":[${c.join(',')}]}}}}`;
  const e = `{"${fl.CODE}":{"${fl.key(PC.SEC_E)}":{"${PC.K_E}":[${erows.map(([k, f, o]) => `{"$key":"${hx(k)}","${PC.K_FLAGS}":${f},"${PC.K_OWNER}":${o}}`).join(',')}],"$0x2":1}}}`;
  return synth.container([[OTHER_SEC, synth.code_section(OTHER_SEC, { '$0x11111111': 1 })], [PC.SEC, t], [PC.SEC_E, e]]);
}
describe('phone contacts', () => {
  const b = contactsSave([[WYMAN, [J, L], false], [NICOLE, [], false], [0x0c5b75fb, [L], true]],
    [[0x00000010, 0, 1], [WYMAN, 0, 2], [0x0c5b75fb, 1, 2], [0xffff0000, 1, 1]]);
  test('restore and add', () => {
    const r = PC.read(b);
    assert.deepEqual(r.restore.map((x) => x.name), ['Nicole']);
    assert.ok(r.add.some((x) => x.name === 'Giorgio'));
    assert.ok(!r.add.some((x) => x.name === 'Wyman'));
    const [out, log] = PC.apply(b, { restore: ['d3d89735'], add: ['0f450ed3', '3389fae9'] });
    const r2 = PC.read(out);
    assert.deepEqual(r2.restore, []);
    assert.equal(r2.contacts, 5);
    assert.deepEqual(secDiff(b, out), new Set([PC.SEC, PC.SEC_E]));
    const [, rows] = PC._contacts(new fl.Save(out).text(PC.SEC));
    const by = new Map(rows.map((x) => [x[0], x]));
    assert.deepEqual(by.get(NICOLE)[1], [J, L]);
    assert.deepEqual(by.get(GIORGIO).slice(1, 3), [[J, L], false]);
    assert.deepEqual(by.get(ANDY)[1], [L, J]);
    const [, er] = PC._e_rows(new fl.Save(out).text(PC.SEC_E));
    assert.deepEqual(er.map((x) => x[0]), [...er.map((x) => x[0])].sort((x, y) => x - y));
    assert.deepEqual(er.find((x) => x[0] === GIORGIO).slice(1, 3), [1, 2]);
    assert.ok(!er.some((x) => x[0] === ANDY));                 // no e576e2f2 row for Andy in game-written saves
    assert.deepEqual(log.map((x) => [x.label, x.from, x.to]), [['Phone contact: Nicole', 'no phone', 'Jason, Lucia'],
      ['Phone contact: Giorgio', 'not in this save', 'Jason, Lucia'], ['Phone contact: Andy', 'not in this save', 'Lucia, Jason']]);
    noChange(PC.apply(out, {}), out);
    assert.equal(code(() => PC.apply(out, { add: ['0f450ed3'] })), 'contact_not_offered');
  });
  test('refusals', () => {
    for (const [c, want] of [[{ add: ['12345678'] }, 'unknown_contact'], [{ add: ['not hex'] }, 'bad_request'],
      [{ add: ['01d27a98'] }, 'contact_not_offered'], [{ restore: ['01d27a98'] }, 'contact_not_offered'],
      [{ add: ['0f450ed3', '0f450ed3'] }, 'bad_request'], [{ x: [] }, 'bad_request'], [{ add: ['0f450ed3'], restore: ['0f450ed3'] }, 'bad_request']]) {
      assert.equal(code(() => PC.apply(b, c)), want, JSON.stringify(c));
    }
  });
  test('never offers the players', () => {
    assert.ok(!PC.CONTACTS.has(0x072b3ff4));
    assert.ok(!PC.CONTACTS.has(0xd058819f));
    for (const [, [name, c]] of PC.CONTACTS) assert.ok(c && [...c].every((x) => x in PC.SIMS), name);
  });
});

// ---------------------------------------------------------------- the real saves (read only, in memory)
test('real saves: heist prep, radio and contacts read; each write changes only its sections and runs once', { skip: !realSaves().length && 'no real saves on this computer' }, () => {
  for (const { slot, jsav } of realSaves()) {
    const h = HP.read(jsav);
    assert.equal(h.problem, undefined, slot);
    assert.deepEqual(h.heists.map((x) => x.unknownUnlocks), [[], []], slot);
    if (h.towers.canRaise) {
      const [out] = HP.apply(jsav, { towers: 3 });
      assert.equal(HP.read(out).towers.count, 3, slot);
      assert.deepEqual(secDiff(jsav, out), new Set([HP.SEC]), slot);
    }
    if (h.intel.have && h.heists[0].state === 'active') {     // take the intel out and put it back: the game's own file
      const lacking = dropRecs(jsav, (hh, u) => hh === BANK && u === INTEL);
      assert.deepEqual(HP.apply(lacking, { intel: true })[0], jsav, slot);
    }
    const r = RA.read(jsav);
    assert.equal(r.problem, undefined, slot);
    const [music] = RA.apply(jsav, { unlock: 'music' });
    assert.equal(RA.read(music).lockedMusic, 0, slot);
    assert.deepEqual(secDiff(jsav, music), new Set(r.lockedMusic ? [RA.SEC] : []), slot);
    noChange(RA.apply(music, { unlock: 'music' }), music);
    const [every] = RA.apply(jsav, { unlock: 'all' });
    assert.equal(RA.read(every).lockedTalk, 0, slot);
    const c = PC.read(jsav);
    assert.equal(c.problem, undefined, slot);
    const [ks] = [PC._e_rows(new fl.Save(jsav).text(PC.SEC_E))[1].map((x) => x[0])];
    assert.deepEqual(ks, [...ks].sort((x, y) => x - y), slot);
    const pick = { restore: c.restore.map((x) => x.id), add: c.add.map((x) => x.id) };
    const [out] = PC.apply(jsav, pick);
    const c2 = PC.read(out);
    assert.deepEqual([c2.restore, c2.add, c2.contacts], [[], [], c.contacts + pick.add.length], slot);
    if (pick.restore.length || pick.add.length) assert.ok([...secDiff(jsav, out)].every((x) => [PC.SEC, PC.SEC_E].includes(x)), slot);
  }
});
