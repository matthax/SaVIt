// savit --selftest: loads every module and data table the app ships with and runs a few quick checks, so a build
// (savit.exe above all) can be tested without a browser or saves. Exit code 0 when everything loads.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function selfcheck(log = console.log) {
  const fails = [];
  const check = async (what, fn) => { try { await fn(); log(`ok    ${what}`); } catch (e) { fails.push(what); log(`FAIL  ${what}: ${e.stack || e.message}`); } };
  await check('zstd and SQLite', async () => {
    if (typeof zlib.zstdCompressSync !== 'function') throw new Error('no zstd in this Node');
    await import('node:sqlite');
  });
  // sorted: the exe's file system lists files in another order than the disk, and the order modules load in matters
  // to cycles (test/sg/imports.test.mjs loads each one first)
  const mods = [...fs.readdirSync(path.join(root, 'lib')).filter((f) => f.endsWith('.mjs')).sort().map((f) => `lib/${f}`),
    ...(fs.existsSync(path.join(root, 'lib', 'sg')) ? fs.readdirSync(path.join(root, 'lib', 'sg')).filter((f) => f.endsWith('.mjs')).sort().map((f) => `lib/sg/${f}`) : [])];
  for (const m of mods) await check(`load ${m}`, () => import(pathToFileURL(path.join(root, m)).href));
  const dataDir = path.join(root, 'data', 'sg');
  if (fs.existsSync(dataDir)) {
    const { data } = await import('./sg/data.mjs');
    for (const f of fs.readdirSync(dataDir).filter((x) => x.endsWith('.json'))) await check(`data ${f}`, () => data(f.slice(0, -5)));
  }
  await check('public files', () => { for (const f of ['index.html', 'app.js', 'style.css', 'm3d.js', 'viewer3d.js', 'garage3d.js', 'vendor/three/build/three.module.min.js', 'vendor/three/LICENSE', 'vendor/meshoptimizer/meshopt_decoder_reference.js', 'vendor/meshoptimizer/LICENSE.md']) fs.accessSync(path.join(root, 'public', f)); });
  await check('codec round trip', async () => {
    const C = await import('./codec.mjs');
    if (C.hashName('Lucia') !== C.joaat(Buffer.from('lucia'))) throw new Error('joaat');
  });
  log(fails.length ? `${fails.length} failed` : `all ${mods.length} modules loaded`);
  return fails.length === 0;
}
