// node scripts/release.mjs <version> [--trailer "Key: value"]...   e.g. node scripts/release.mjs 0.5.0
// Prepares a release: checks that CHANGELOG.md has a "## <version>" section, sets the version in package.json, runs
// the tests, commits "Savit <version>" and tags v<version>. It doesn't push: it prints the command that does, and the
// tag's push starts .github/workflows/release.yml, which builds savit.exe and publishes the release.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let v = process.argv[2];
const trailers = [];   // --trailer "Co-Authored-By: ...": added to the release commit
for (let i = 3; i < process.argv.length; i += 2) {
  if (process.argv[i] !== '--trailer' || !/^[A-Za-z-]+: .+/.test(process.argv[i + 1] || '')) { v = ''; break; }
  trailers.push('--trailer', process.argv[i + 1]);
}
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/.test(v || '')) { console.error('usage: node scripts/release.mjs <x.y.z> [--trailer "Key: value"]...'); process.exit(2); }
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
if (git('status', '--porcelain')) { console.error('Commit or stash your changes first.'); process.exit(1); }
if (!new RegExp(`^## ${v.replace(/\./g, '\\.')}\\b`, 'm').test(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'))) {
  console.error(`Add a "## ${v}" section to CHANGELOG.md first.`); process.exit(1);
}
const pkgFile = path.join(root, 'package.json');
const pkg = fs.readFileSync(pkgFile, 'utf8');
fs.writeFileSync(pkgFile, pkg.replace(/"version": "[^"]+"/, `"version": "${v}"`));
const run = (args) => execFileSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
run(['--test', 'test/sg/*.test.mjs']);
run(['test/money.mjs']);
run(['server.mjs', '--selftest']);
git('add', 'package.json');
git('commit', '-m', `Savit ${v}`, ...trailers);
git('tag', '-a', `v${v}`, '-m', `Savit ${v}`);
console.log(`\nTagged v${v}. Publish it with:\n  git push origin main v${v}`);
