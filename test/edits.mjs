// node test/edits.mjs <slot version folder> [<PowerShell Set-GtaCash dry-run "0" for the same source>]
import fs from 'node:fs';
import * as C from '../lib/codec.mjs';
import * as J from '../lib/jsav.mjs';
import { applyEdits, summary } from '../lib/model.mjs';
import * as M from '../lib/money.mjs';
const [v, psOut] = process.argv.slice(2);
const raw = fs.readFileSync(`${v}/0`), d = C.decode(raw);
let fails = 0; const ok = (c, w) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${w}`); if (!c) fails++; };

const j0 = summary(d.jsav).characters.jason, hasWallet = j0.wallet !== null && !j0.walletEmpty, want = hasWallet ? j0.total - j0.wallet + 20000 : null;
const rowsOf = (jsav, who) => summary(jsav).characters[who].inventory.rows;
if (j0.walletEmpty) {   // PC: no cash, the wallet box is kept; cash goes back in as a new row
  const r = applyEdits(d.jsav, [{ type: 'cash', character: 'jason', amount: 5000 }]), j1 = summary(r.jsav).characters.jason;
  console.log('     ' + r.log.map((x) => x.what).join('; '));
  ok(j1.wallet === 5000 && !j1.walletEmpty && j1.cash === (j0.cash === 0 ? 5000 : j0.cash) && j1.total === j0.total + (j0.cash === 0 ? 5000 : 0), `empty wallet refilled: wallet ${j1.wallet}, cash stat ${j1.cash}, total ${j1.total}`);
  ok(rowsOf(r.jsav, 'jason') === rowsOf(d.jsav, 'jason') + 1, 'one money row added');
  ok(C.decode(C.encode(r.jsav, raw)).intact, 'refilled wallet encodes and verifies');
  const back = applyEdits(r.jsav, [{ type: 'cash', character: 'jason', amount: 0 }]), j2 = summary(back.jsav).characters.jason;
  ok(j2.wallet === 0 && j2.cash === j0.cash && j2.total === j0.total, 'and emptied again: back to the stats it started with');
}
if (hasWallet) {
  const cash = applyEdits(d.jsav, [{ type: 'cash', character: 'jason', amount: 20000 }]);
  console.log('     ' + cash.log.map((x) => x.what).join('; '));
  const enc = C.encode(cash.jsav, raw);
  if (psOut) {
    const ps = fs.readFileSync(psOut);
    ok(C.decode(ps).jsav.equals(cash.jsav), 'cash edit JSAV equals the PowerShell edit (the one confirmed in game)');
    ok(ps.equals(enc), 'encoded "0" is byte-identical to the PowerShell one');
  }
  const s1 = summary(cash.jsav).characters.jason;
  ok(s1.cash === 20000 && s1.wallet === 20000 && s1.total === want, `after cash edit: wallet ${s1.wallet}, cash stat ${s1.cash}, total ${s1.total} (want ${want})`);
}

// ---- the safehouse stash (shared; PC: the small slotid_currency rows under property_storage stay as they are) ----
const m0 = summary(d.jsav).money;
if (m0.stash) {
  const st0 = m0.stash.value, jStash0 = summary(d.jsav).characters.jason.stash, jTotal0 = summary(d.jsav).characters.jason.total;
  const to = Math.min(m0.stash.max, st0 + 30000);
  const r = applyEdits(d.jsav, [{ type: 'stash', amount: to }]), s1 = summary(r.jsav);
  console.log('     ' + r.log.map((x) => x.what).join('; '));
  ok(s1.money.stash.value === to, `stash ${st0} -> ${s1.money.stash.value}`);
  ok(jStash0 !== st0 || (s1.characters.jason.stash === to && s1.characters.jason.total === jTotal0 - st0 + to), `stash stat and money owned follow (${s1.characters.jason.stash}, ${s1.characters.jason.total})`);
  ok(C.decode(C.encode(r.jsav, raw)).intact, 'stash edit encodes and verifies');
  const zero = applyEdits(r.jsav, [{ type: 'stash', amount: 0 }]);
  ok(summary(zero.jsav).money.stash.value === 0, 'stash emptied');
  let threw = false; try { applyEdits(d.jsav, [{ type: 'stash', amount: m0.stash.max + 1 }]); } catch { threw = true; } ok(threw, `refuses a stash past ${m0.stash.max}`);
  const other = (jsav) => JSON.stringify(M.scan((id) => J.section(jsav, J.indexOf(jsav, id)).toString('latin1')).items.filter((x) => x.kind === 'other'));
  ok(other(r.jsav) === other(d.jsav), 'the small currency rows by the stash are untouched');
}
for (const kind of ['bank', 'savings']) if (!m0[kind]) {
  let threw = false; try { applyEdits(d.jsav, [{ type: kind, amount: 1000 }]); } catch (x) { threw = /no /.test(x.message); }
  ok(threw, `no ${kind} boxes in this save yet: refused`);
}

const prof = applyEdits(d.jsav, [{ type: 'profile', character: 'jason', score: 4 }]);
console.log('     ' + prof.log.map((x) => x.what).join('; '));
const e = J.entries(d.jsav), changed = e.map((_, i) => !J.section(d.jsav, i).equals(J.section(prof.jsav, i))).map((c, i) => c ? i : -1).filter((i) => i >= 0);
ok(changed.length === 1 && e[changed[0]].id === 0x22a87829, `profile edit changes only the PlayerCharacter section (${changed})`);
const a = J.section(d.jsav, changed[0]).toString('latin1'), b = J.section(prof.jsav, changed[0]).toString('latin1');
let s = 0; while (a[s] === b[s]) s++; let ea = a.length, eb = b.length; while (a[ea - 1] === b[eb - 1]) { ea--; eb--; }
console.log(`     text change: '${a.slice(s - 20, ea)}' -> '${b.slice(s - 20, eb)}'`);
const s2 = summary(prof.jsav).characters;
ok(s2.jason.profile === 4 && s2.lucia.profile === summary(d.jsav).characters.lucia.profile, `after profile edit: jason ${s2.jason.profile}, lucia ${s2.lucia.profile}`);
ok(C.decode(C.encode(prof.jsav, raw)).intact, 'profile edit encodes and verifies');

if (hasWallet) {
  const both = applyEdits(d.jsav, [{ type: 'cash', character: 'jason', amount: 1234 }, { type: 'profile', character: 'jason', score: -25 }, { type: 'cash', character: 'jason', amount: 20000 }]);
  const s3 = summary(both.jsav).characters.jason;
  ok(s3.wallet === 20000 && s3.total === want && s3.profile === -25, 'chained edits (cash twice + profile) land correctly');
}
for (const bad of [{ type: 'cash', character: 'jason', amount: 20001 }, { type: 'profile', character: 'jason', score: 5 }, { type: 'cash', character: 'bob', amount: 1 }]) {
  let threw = false; try { applyEdits(d.jsav, [bad]); } catch { threw = true; } ok(threw, `refuses ${JSON.stringify(bad)}`);
}

// ---- PlayerCharacter edits: relationship, override, breaking points, skills, meter ----
const CHAR = 0x22a87829;
const onlyChar = (out, what) => {
  const ch = e.map((_, i) => !J.section(d.jsav, i).equals(J.section(out, i))).map((c, i) => (c ? e[i].id : -1)).filter((x) => x >= 0);
  ok(ch.length === 1 && ch[0] === CHAR, `${what} changes only the PlayerCharacter section`);
  ok(C.decode(C.encode(out, raw)).intact, `${what} encodes and verifies`);
};
const s0 = summary(d.jsav), r0 = s0.relationship;
if (r0 && !r0.locked && !r0.disabled) {
  const target = r0.value === r0.cap ? r0.lowerCap : r0.cap;
  const rel = applyEdits(d.jsav, [{ type: 'relationship', value: target }]);
  console.log('     ' + rel.log.map((x) => x.what).join('; '));
  const r1 = summary(rel.jsav).relationship;
  ok(r1.value === target && r1.cap === r0.cap && r1.lowerCap === r0.lowerCap && r1.level === r0.level, `relationship ${r0.value} -> ${r1.value}, caps and level kept`);
  onlyChar(rel.jsav, 'relationship edit');
  for (const v of [r0.cap + 1, r0.lowerCap - 1, 1.5]) { let threw = false; try { applyEdits(d.jsav, [{ type: 'relationship', value: v }]); } catch { threw = true; } ok(threw, `refuses relationship ${v} (range ${r0.lowerCap}..${r0.cap})`); }
} else console.log(`     (relationship ${r0 ? 'locked or off' : 'missing'} in this save: value edit not tested)`);
if (r0) {
  const f = applyEdits(d.jsav, [{ type: 'relationshipForce' }]), rf = summary(f.jsav).relationship;
  console.log('     ' + f.log.map((x) => x.what).join('; '));
  ok(rf.value === r0.cap && rf.level === 4 && rf.locked === false && rf.disabled === false && rf.cap === r0.cap && rf.lowerCap === r0.lowerCap, 'override: value at the cap, level 4, unlocked, caps kept');
  onlyChar(f.jsav, 'override');
  let threw = false; try { applyEdits(d.jsav, [{ type: 'relationship', value: r0.cap }, { type: 'relationshipForce' }]); } catch { threw = true; } ok(threw, 'refuses a value and the override together');
}
const lv = applyEdits(d.jsav, [{ type: 'profileLevel', character: 'lucia', level: 2 }]), lv1 = summary(lv.jsav).characters;
ok(lv1.lucia.profileLevel === 2 && lv1.jason.profileLevel === s0.characters.jason.profileLevel, `breaking points: Lucia ${s0.characters.lucia.profileLevel} -> 2, Jason kept`);
onlyChar(lv.jsav, 'breaking-points edit');
const sk = s0.characters.jason.skills.find((x) => x.value < 99);
if (sk) {
  const se = applyEdits(d.jsav, [{ type: 'skill', character: 'jason', slot: sk.slot, value: 99 }, { type: 'meter', character: 'lucia', value: 100 }]);
  console.log('     ' + se.log.map((x) => x.what).join('; '));
  const c1 = summary(se.jsav).characters;
  ok(c1.jason.skills.find((x) => x.slot === sk.slot).value === 99 && c1.jason.skills.filter((x) => x.slot !== sk.slot).every((x, n) => x.value === s0.characters.jason.skills.filter((y) => y.slot !== sk.slot)[n].value), `Jason skill ${sk.slot} ${sk.value} -> 99, other skills kept`);
  ok(c1.lucia.meter === 100 && c1.jason.meter === s0.characters.jason.meter && JSON.stringify(c1.lucia.skills) === JSON.stringify(s0.characters.lucia.skills), 'Lucia meter -> 100, her skills and Jason meter kept');
  onlyChar(se.jsav, 'skill + meter edit');
  for (const bad of [{ type: 'skill', character: 'jason', slot: sk.slot, value: 100 }, { type: 'skill', character: 'jason', slot: 14, value: 60 }, { type: 'meter', character: 'jason', value: 101 },
    ...(sk.value > 0 ? [{ type: 'skill', character: 'jason', slot: sk.slot, value: sk.value - 1 }] : []), { type: 'profileLevel', character: 'jason', level: 4 }]) {
    let threw = false; try { applyEdits(d.jsav, [bad]); } catch { threw = true; } ok(threw, `refuses ${JSON.stringify(bad)}`);
  }
}
const all = applyEdits(d.jsav, [{ type: 'profile', character: 'lucia', score: 4 }, { type: 'profileLevel', character: 'lucia', level: 0 }, { type: 'meter', character: 'jason', value: 100 },
  { type: 'skill', character: 'lucia', slot: 35, value: 99 }, ...(r0 && !r0.locked && !r0.disabled ? [{ type: 'relationship', value: r0.cap }] : []), ...(hasWallet ? [{ type: 'cash', character: 'jason', amount: 20000 }] : [])]);
const a1 = summary(all.jsav);
ok(a1.characters.lucia.profile === 4 && a1.characters.lucia.profileLevel === 0 && a1.characters.jason.meter === 100 && a1.characters.lucia.skills.find((x) => x.slot === 35).value === 99
  && (!hasWallet || a1.characters.jason.wallet === 20000) && (!r0 || r0.locked || r0.disabled || a1.relationship.value === r0.cap), 'six chained edits over three sections all land');
ok(C.decode(C.encode(all.jsav, raw)).intact, 'chained edits encode and verify');

console.log(fails ? `\n${fails} FAILED` : '\nall passed'); process.exit(fails ? 1 : 0);
