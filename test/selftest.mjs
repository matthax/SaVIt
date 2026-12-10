// Self-test against real saves (read only): node test/selftest.mjs <saves folder> [<PowerShell-decoded .jsav> <slot>]
// Checks decode, the "1" blob and manifest the game wrote, a no-change JSAV rebuild, encode round trip, a no-change
// reseal, and (optionally) that the JSAV equals what save-tools/GtaSave.ps1 decoded.
import fs from 'node:fs';
import path from 'node:path';
import * as C from '../lib/codec.mjs';
import * as J from '../lib/jsav.mjs';
import { summary } from '../lib/model.mjs';

const [root, psJsav, psSlot] = process.argv.slice(2);
if (!root) { console.error('usage: node test/selftest.mjs <saves folder> [<ps.jsav> <slot>]'); process.exit(2); }
let fails = 0;
const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) fails++; };

ok(C.containerFolder('SARC0015') === 'SARC0015~f3ad35e1a05a7da0', 'container folder name (FNV-1a) for SARC0015');
ok(C.hashName('lucia') === 0x2fe5af54 && C.hashName('jason') === 0x257e5bac, 'joaat names lucia/jason');

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? [path.join(d, e.name), ...walk(path.join(d, e.name))] : []);
const versions = walk(root).filter((d) => /^SARC\d{4}~/.test(path.basename(path.dirname(d))) && /^v\d+$/.test(path.basename(d)));
for (const v of versions) {
  const tag = path.relative(root, v).split(path.sep).slice(-2).join('\\');
  const raw = fs.readFileSync(path.join(v, '0')), one = fs.readFileSync(path.join(v, '1')), man = fs.readFileSync(path.join(v, 'manifest'));
  const t0 = Date.now(); const d = C.decode(raw);
  ok(d.intact, `${tag}: decodes and verifies ('${d.header.title}', ${d.jsav.length} bytes, ${Date.now() - t0} ms)`);
  ok(C.companion(raw).equals(one), `${tag}: "1" rebuilt byte for byte`);
  ok(C.manifest(d.header.slot).equals(man), `${tag}: manifest rebuilt byte for byte`);
  ok(path.basename(path.dirname(v)) === C.containerFolder(d.header.slot), `${tag}: folder name matches the slot`);
  const e = J.entries(d.jsav);
  ok(J.rebuild(d.jsav, e.map((_, i) => J.section(d.jsav, i))).equals(d.jsav), `${tag}: unchanged rebuild is identical (${e.length} sections)`);
  ok(e.every((_, i) => { try { JSON.parse(J.section(d.jsav, i).toString('utf8')); return true; } catch { return false; } }), `${tag}: every section parses as JSON`);
  const t1 = Date.now(); const enc = C.encode(d.jsav, raw);
  ok(C.decode(enc).jsav.equals(d.jsav), `${tag}: encode round trip (${enc.length} vs game ${raw.length} bytes, ${Date.now() - t1} ms)`);
  // Game-written saves rebuild exactly from header + JSAV, which is what lets the vault store them as small deltas.
  // Saves written by other tools (older editors) don't; the vault keeps those files as they are.
  if (C.rebuild(raw.subarray(0, C.HDR), d.jsav).equals(raw)) console.log(`ok   ${tag}: rebuilt from header + JSAV byte for byte`);
  else console.log(`note ${tag}: not compressed the way the game does it (written by another tool); the vault stores the file itself`);
  ok(C.reseal(raw).equals(raw), `${tag}: reseal with no changes is identical`);
  const moved = C.reseal(raw, { slot: 'SARC0007', index: 7, autosave: 0 });
  const md = C.decode(moved);
  ok(md.intact && md.header.slot === 'SARC0007' && md.jsav.equals(d.jsav), `${tag}: reseal into another slot verifies, body unchanged`);
  const s = summary(d.jsav);
  console.log(`     jason: cash ${s.characters.jason.cash} stash ${s.characters.jason.stash} profile ${s.characters.jason.profile} level ${s.characters.jason.profileLevel}` +
    ` | lucia: cash ${s.characters.lucia.cash} profile ${s.characters.lucia.profile}`);
  if (psJsav && d.header.slot === psSlot) ok(fs.readFileSync(psJsav).equals(d.jsav), `${tag}: equals the PowerShell decoder's JSAV`);
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
