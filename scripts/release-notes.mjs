// node scripts/release-notes.mjs <version>: prints that version's section of CHANGELOG.md (for the GitHub release),
// followed by the download notes every release carries.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const v = process.argv[2];
const log = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
const m = log.match(new RegExp(`^## ${v.replace(/\./g, '\\.')}\\b.*$([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm'));
if (!m) { console.error(`CHANGELOG.md has no "## ${v}" section`); process.exit(1); }
process.stdout.write(`${m[1].trim()}

### Download

- **SaVIt-${v}-windows-x64.exe**: everything in one file, no Node needed. Download it, put it anywhere (a folder of
  its own is tidy) and double-click it: it starts in the background and opens in your browser. Windows SmartScreen may
  warn about an unrecognised app the first time, because the file isn't code-signed: More info, then Run anyway.
- **SaVIt-${v}-node.zip**: the same app for people who have [Node.js](https://nodejs.org) 22.15 or newer. Unzip and
  run \`start.cmd\`.
- **SHA256SUMS.txt**: checksums, to check a download (\`Get-FileHash <file>\` in PowerShell).

SaVIt is based on Save Garage by NotHGM (https://github.com/NotHGM/save-garage). It is a modified version, not the
official Save Garage, and NotHGM doesn't make, check or support it.
`);
