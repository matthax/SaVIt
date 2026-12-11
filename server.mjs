#!/usr/bin/env node
// SaVIt, a save manager and editor for GTA VI. No dependencies: needs Node 22.15 or newer (built-in SQLite and
// zstd), or none at all as savit.exe.
//
//   node server.mjs               run here, print the address (Ctrl+C stops it)
//   node server.mjs --open        same, and open it in the browser
//   node server.mjs --daemon      start in the background (no window) unless it already runs; add --open to open it
//   node server.mjs --version     print the version
//   node server.mjs --selftest    load every module and data table, then exit (0 when all is well)
//   options: --port <n>  --data <dir> (vault, settings; default %LOCALAPPDATA%\savit)  --saves <dir>
//
// savit.exe takes the same options; started with none (a double-click) it runs as --daemon --open.
//
// Node marks its SQLite and zstd modules experimental and says so on every start; that notice is dropped here,
// other warnings still print.
process.removeAllListeners('warning');
process.on('warning', (w) => { if (w.name !== 'ExperimentalWarning') console.warn(`${w.name}: ${w.message}`); });

const [major, minor] = process.versions.node.split('.').map(Number);
const zlib = await import('node:zlib');
if (major < 22 || (major === 22 && minor < 15) || typeof zlib.zstdCompressSync !== 'function') {
  console.error(`SaVIt needs Node 22.15 or newer (this is ${process.version}). Get it from https://nodejs.org`);
  process.exit(1);
}
const { main, VERSION, SEA } = await import('./lib/app.mjs');
let args = process.argv.slice(2);
if (args.includes('--version')) { console.log(VERSION); process.exit(0); }
if (args.includes('--selftest')) {
  const { selfcheck } = await import('./lib/selfcheck.mjs');
  process.exit((await selfcheck()) ? 0 : 1);
}
if (SEA && !args.length) args = ['--daemon', '--open'];
await main(args);
