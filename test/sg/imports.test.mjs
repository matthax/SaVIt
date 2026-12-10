// Every lib/sg module loads when it is the first one imported. The modules import each other in cycles, and a cycle
// that touches a value at load time (class X extends other.SaveError) only fails for some import orders: savit.exe
// lists its files in another order than the disk does, which is how this showed up. One fresh process per module.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'lib', 'sg');
const mods = fs.readdirSync(dir).filter((f) => f.endsWith('.mjs')).sort();

const load = (f) => new Promise((res) => {
  const p = spawn(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(pathToFileURL(path.join(dir, f)).href)})`], { stdio: ['ignore', 'ignore', 'pipe'] });
  let err = ''; p.stderr.on('data', (d) => { err += d; });
  p.on('close', (code) => res({ code, err }));
});

test('each lib/sg module loads on its own', async () => {
  const bad = [];
  for (let i = 0; i < mods.length; i += 8) {
    const got = await Promise.all(mods.slice(i, i + 8).map(async (f) => [f, await load(f)]));
    for (const [f, r] of got) if (r.code !== 0) bad.push(`${f}: ${r.err.split('\n').find((l) => /Error/.test(l)) || r.err.slice(0, 200)}`);
  }
  assert.deepEqual(bad, []);
});
