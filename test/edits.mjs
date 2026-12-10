// node test/edits.mjs <slot version folder> [<PowerShell Set-GtaCash dry-run "0" for the same source>]
import fs from 'node:fs';
import * as C from '../lib/codec.mjs';
import * as J from '../lib/jsav.mjs';
import { applyEdits, summary } from '../lib/model.mjs';
const [v, psOut] = process.argv.slice(2);
const raw = fs.readFileSync(`${v}/0`), d = C.decode(raw);
let fails = 0; const ok = (c, w) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${w}`); if (!c) fails++; };

const cash = applyEdits(d.jsav, [{ type: 'cash', character: 'jason', amount: 20000 }]);
console.log('     ' + cash.log.map((x) => x.what).join('; '));
const enc = C.encode(cash.jsav, raw);
if (psOut) {
  const ps = fs.readFileSync(psOut);
  ok(C.decode(ps).jsav.equals(cash.jsav), 'cash edit JSAV equals the PowerShell edit (the one confirmed in game)');
  ok(ps.equals(enc), 'encoded "0" is byte-identical to the PowerShell one');
}
const s1 = summary(cash.jsav).characters.jason;
ok(s1.cash === 20000 && s1.wallet === 20000 && s1.total === 22480, `after cash edit: wallet ${s1.wallet}, cash stat ${s1.cash}, total ${s1.total}`);

const prof = applyEdits(d.jsav, [{ type: 'profile', character: 'jason', score: 4 }]);
console.log('     ' + prof.log.map((x) => x.what).join('; '));
const e = J.entries(d.jsav), changed = e.map((_, i) => !J.section(d.jsav, i).equals(J.section(prof.jsav, i))).map((c, i) => c ? i : -1).filter((i) => i >= 0);
ok(changed.length === 1 && e[changed[0]].id === 0x22a87829, `profile edit changes only the PlayerCharacter section (${changed})`);
const a = J.section(d.jsav, changed[0]).toString('latin1'), b = J.section(prof.jsav, changed[0]).toString('latin1');
let s = 0; while (a[s] === b[s]) s++; let ea = a.length, eb = b.length; while (a[ea - 1] === b[eb - 1]) { ea--; eb--; }
console.log(`     text change: '${a.slice(s - 20, ea)}' -> '${b.slice(s - 20, eb)}'`);
const s2 = summary(prof.jsav).characters;
ok(s2.jason.profile === 4 && s2.lucia.profile === -25, `after profile edit: jason ${s2.jason.profile}, lucia ${s2.lucia.profile}`);
ok(C.decode(C.encode(prof.jsav, raw)).intact, 'profile edit encodes and verifies');

const both = applyEdits(d.jsav, [{ type: 'cash', character: 'jason', amount: 1234 }, { type: 'profile', character: 'jason', score: -25 }, { type: 'cash', character: 'jason', amount: 20000 }]);
const s3 = summary(both.jsav).characters.jason;
ok(s3.wallet === 20000 && s3.total === 22480 && s3.profile === -25, 'chained edits (cash twice + profile) land correctly');
for (const bad of [{ type: 'cash', character: 'jason', amount: 20001 }, { type: 'profile', character: 'jason', score: 5 }, { type: 'cash', character: 'bob', amount: 1 }]) {
  let threw = false; try { applyEdits(d.jsav, [bad]); } catch { threw = true; } ok(threw, `refuses ${JSON.stringify(bad)}`);
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed'); process.exit(fails ? 1 : 0);
