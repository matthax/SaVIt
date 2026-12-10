#!/usr/bin/env node
// VI Save Manager. No dependencies: needs Node 22.15 or newer (built-in SQLite and zstd).
//
//   node server.mjs               run here, print the address (Ctrl+C stops it)
//   node server.mjs --open        same, and open it in the browser
//   node server.mjs --daemon      start in the background (no window) unless it already runs; add --open to open it
//   options: --port <n>  --data <dir> (vault, settings; default %LOCALAPPDATA%\vi-save-manager)  --saves <dir>
//
// Node marks its SQLite and zstd modules experimental and says so on every start; that notice is dropped here,
// other warnings still print.
process.removeAllListeners('warning');
process.on('warning', (w) => { if (w.name !== 'ExperimentalWarning') console.warn(`${w.name}: ${w.message}`); });

const [major, minor] = process.versions.node.split('.').map(Number);
const zlib = await import('node:zlib');
if (major < 22 || (major === 22 && minor < 15) || typeof zlib.zstdCompressSync !== 'function') {
  console.error(`VI Save Manager needs Node 22.15 or newer (this is ${process.version}). Get it from https://nodejs.org`);
  process.exit(1);
}
const { main } = await import('./lib/app.mjs');
await main(process.argv.slice(2));
