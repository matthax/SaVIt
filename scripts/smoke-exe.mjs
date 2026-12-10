// node scripts/smoke-exe.mjs [path to savit.exe]: tests a built executable without a browser or a game. It checks
// --version, --selftest, then starts it on a spare port with an empty data folder and an empty saves folder, asks
// for the status and the page, and stops it through the API. Exit code 0 when all of that works.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exe = path.resolve(process.argv[2] || path.join(root, 'dist', process.platform === 'win32' ? 'savit.exe' : 'savit'));
// a .mjs path runs that script with this Node instead (to test the test against server.mjs)
const run = exe.endsWith('.mjs') ? [process.execPath, [exe]] : [exe, []];
const want = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
let fails = 0;
const ok = (c, what) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); if (!c) fails++; };

const version = execFileSync(run[0], [...run[1], '--version'], { encoding: 'utf8' }).trim();
ok(version === want, `--version prints ${version} (package.json says ${want})`);
try { execFileSync(run[0], [...run[1], '--selftest'], { stdio: 'inherit' }); ok(true, '--selftest'); } catch { ok(false, '--selftest'); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'savit-smoke-'));
const data = path.join(tmp, 'data'), saves = path.join(tmp, 'saves');
fs.mkdirSync(saves, { recursive: true });
const port = 5190 + Math.floor(Math.random() * 9);
const child = spawn(run[0], [...run[1], '--port', String(port), '--data', data, '--saves', saves], { stdio: ['ignore', 'pipe', 'pipe'] });
let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
const base = `http://127.0.0.1:${port}`;
let status = null;
for (let i = 0; i < 100 && !status; i++) {
  await new Promise((r) => setTimeout(r, 150));
  try { status = await (await fetch(`${base}/api/status`)).json(); } catch { /* not up yet */ }
}
ok(status && status.app === 'savit' && status.version === want, `serves /api/status (${status ? `${status.app} ${status.version}` : 'no answer'})`);
if (status) {
  const page = await fetch(`${base}/`).then((r) => r.text()).catch(() => '');
  ok(page.includes('<title>'), 'serves the page');
  const js = await fetch(`${base}/app.js`).then((r) => r.status).catch(() => 0);
  ok(js === 200, 'serves app.js');
  const map = await fetch(`${base}/sg-map/land.webp`).then((r) => r.ok && r.headers.get('content-type')).catch(() => '');
  ok(map === 'image/webp', 'serves the map picture');
  const plat = await fetch(`${base}/api/platform/inspect?name=x.txt`, { method: 'POST', headers: { 'x-vi': '1', 'content-type': 'application/octet-stream' }, body: 'not a save' })
    .then((r) => r.json()).catch(() => ({}));
  ok(plat.kind === 'unknown' && plat.supported === false, 'reads a file from another platform');
  await fetch(`${base}/api/quit`, { method: 'POST', headers: { 'x-vi': '1', 'content-type': 'application/json' }, body: '{}' }).catch(() => {});
}
const exited = await new Promise((r) => { const t = setTimeout(() => r(false), 8000); child.on('exit', () => { clearTimeout(t); r(true); }); });
ok(exited, 'stops through /api/quit');
if (!exited) child.kill();
ok(fs.existsSync(path.join(data, 'vault.db')), 'made its vault in the data folder');
if (fails) console.log(`--- output ---\n${out}`);
fs.rmSync(tmp, { recursive: true, force: true });
console.log(fails ? `${fails} failed` : 'the executable works');
process.exit(fails ? 1 : 0);
