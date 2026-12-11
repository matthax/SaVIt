// node scripts/build-exe.mjs  ->  dist/savit.exe (dist/savit elsewhere): SaVIt as one executable, Node included.
//
// Uses Node's own single-executable support (node --build-sea, Node 26.9 or newer for the virtual file system): the
// app's files go in as they are, read-only, and import / fs.readFileSync find them inside the executable. Nothing is
// downloaded and nothing outside this repository goes in. The release workflow (.github/workflows/release.yml) runs
// this on Windows and tests the result with scripts/smoke-exe.mjs.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [maj, min] = process.versions.node.split('.').map(Number);
if (maj < 26 || (maj === 26 && min < 9)) {
  console.error(`Building savit.exe needs Node 26.9 or newer (node --build-sea with useVfs); this is ${process.version}.`);
  process.exit(1);
}
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const dist = path.join(root, 'dist');
fs.mkdirSync(dist, { recursive: true });

// what goes in: the app and its data, never tests, scripts, docs or the repository's own files
const include = ['server.mjs', 'package.json', 'LICENSE', 'NOTICE', 'CREDITS.md', 'CREDITS-save-garage.md', 'lib', 'public', 'data'];
const assets = {};
const add = (rel) => {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) return;
  if (fs.statSync(abs).isDirectory()) { for (const f of fs.readdirSync(abs)) add(path.join(rel, f)); return; }
  // no Markdown but the licences and credits (a vendored library's LICENSE.md ships with it, as its licence asks)
  if (/\.(md|map)$/i.test(rel) && !/^(LICENSE|NOTICE|CREDITS)/.test(path.basename(rel))) return;
  assets[rel.split(path.sep).join('/')] = abs;
};
for (const x of include) add(x);

const exe = path.join(dist, process.platform === 'win32' ? 'savit.exe' : 'savit');
const config = path.join(dist, 'sea-config.json');
fs.writeFileSync(config, JSON.stringify({
  main: path.join(root, 'server.mjs'),
  mainFormat: 'module',
  output: exe,
  useVfs: true,
  disableExperimentalSEAWarning: true,
  assets,
}, null, 2));
const bytes = Object.values(assets).reduce((s, f) => s + fs.statSync(f).size, 0);
console.log(`SaVIt ${pkg.version}: ${Object.keys(assets).length} files, ${(bytes / 1048576).toFixed(1)} MB, into ${path.relative(root, exe)}`);
fs.rmSync(exe, { force: true });
execFileSync(process.execPath, ['--build-sea', config], { stdio: 'inherit', cwd: root });
const sha = crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex');
console.log(`${path.basename(exe)}  ${(fs.statSync(exe).size / 1048576).toFixed(1)} MB  sha256 ${sha}`);
