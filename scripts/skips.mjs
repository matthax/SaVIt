#!/usr/bin/env node
// Lists the engine tests that skip, by why, and writes docs/SKIPPED-TESTS.md (or only prints it with --print).
//   node scripts/skips.mjs [--print]
// Which tests skip depends on the saves on this computer: the real-save tests run on whatever saves it finds.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'docs', 'SKIPPED-TESTS.md');
const r = spawnSync(process.execPath, ['--test', '--test-reporter=./scripts/skip-reporter.mjs', 'test/sg/*.test.mjs'],
  { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 });
const lines = r.stdout.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const totals = lines.find((l) => l.totals)?.totals;
if (!totals) { process.stderr.write(r.stderr || r.stdout); process.exit(1); }
const skips = lines.filter((l) => !l.totals);

// Why, in the order checked: a reason can mention Save Garage's private save and still be about the state of yours.
const KINDS = [
  ['later', 'A save further into the game than the ones here',
    'Checks on real saves that need something the saves on this computer don\'t have yet: a free spot in a bought garage, parked cars with records, an edition car. They run, read only, on any saves Savit finds that have it.',
    (w) => /^no (real )?(save|parked)/i.test(w)],
  ['game', 'Data exported from the game',
    'Checks that the data tables match the game\'s own files, which Save Garage exports on its machine. Savit ships the tables, not the game files.',
    (w) => /game data|game's vehicle data/i.test(w)],
  ['page', 'Save Garage\'s own page and tools',
    'Checks of Save Garage\'s page (ui/app.js, its translations), its server or its build tools. Savit\'s page and server are its own; Savit never runs Save Garage\'s code.',
    (w) => /ui\/app|own page|app\.py|i18n|tools\/|Savit's page/i.test(w)],
  ['private', 'Save Garage\'s private saves',
    'Checks Save Garage runs on saves its owner and testers sent in: they aren\'t published, so Savit can\'t run them. The same code is checked on synthetic saves in the same files.',
    (w) => /save-garage|private|owner's/i.test(w)],
  ['other', 'Cases Savit doesn\'t have', 'Checks for a build without a module Savit includes.', () => true],
];
const groups = new Map(KINDS.map(([k]) => [k, []]));
for (const s of skips) groups.get(KINDS.find((k) => k[3](s.reason))[0]).push(s);

const rel = (f) => path.relative(root, f.startsWith('file:') ? fileURLToPath(f) : f).replace(/\\/g, '/');
const md = [`[Savit](../README.md) › [Docs](README.md) › Skipped tests`, '', '# Skipped tests', '',
  `\`npm test\` runs ${totals.pass + totals.fail + totals.skipped} engine tests; on the computer this list was made on, ${totals.pass} passed, ${totals.fail} failed and ${totals.skipped} were skipped. Each skipped test says why. \`node scripts/skips.mjs\` makes this list again from the saves on your computer, so it can be shorter there.`, '',
  '| Why | Tests |', '|---|---|',
  ...KINDS.filter(([k]) => groups.get(k).length).map(([k, t]) => `| [${t}](#${t.toLowerCase().replace(/[^\w\s-]/g, '').replace(/\s+/g, '-')}) | ${groups.get(k).length} |`), ''];
for (const [k, title, about] of KINDS) {
  const g = groups.get(k); if (!g.length) continue;
  md.push(`## ${title}`, '', about, '');
  const byFile = new Map();
  for (const s of g) { const f = rel(s.file); if (!byFile.has(f)) byFile.set(f, []); byFile.get(f).push(s); }
  for (const [f, list] of [...byFile].sort((a, b) => a[0].localeCompare(b[0]))) {
    md.push(`- [${path.basename(f)}](../${f})`);
    for (const s of list) md.push(`  - ${s.name.replace(/[|<>]/g, ' ').trim()}${s.reason ? `: ${s.reason.replace(/[<>]/g, ' ')}` : ''}`);
  }
  md.push('');
}
const text = md.join('\n');
if (process.argv.includes('--print')) process.stdout.write(text);
else { fs.writeFileSync(out, text); console.log(`${path.relative(root, out)}: ${totals.skipped} skipped of ${totals.pass + totals.fail + totals.skipped}`); }
for (const [k, t] of KINDS) if (groups.get(k).length) console.log(`  ${String(groups.get(k).length).padStart(3)}  ${t}`);
process.exit(totals.fail ? 1 : 0);
