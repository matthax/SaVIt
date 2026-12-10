// node scripts/shots.mjs [Savit URL] [folder]: the README's screenshots, taken from a running Savit with the Edge or
// Chrome already on this computer, headless, in a throwaway profile (nothing is downloaded or installed). Point it at a
// Savit started on a copy of some saves, never your own folder: the review screenshot queues a change (it is never
// applied). Default: http://localhost:5177 into docs/screenshots, 1440 x 900 at twice the pixels.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = (process.argv[2] || 'http://localhost:5177').replace(/\/$/, '');
const OUT = path.resolve(process.argv[3] || 'docs/screenshots');
const W = 1440, H = 900, SCALE = 2;
const sleep = (n) => new Promise((r) => setTimeout(r, n));

const BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
const exe = process.env.SAVIT_BROWSER || BROWSERS.find((b) => fs.existsSync(b));
if (!exe) { console.error('No Edge or Chrome found; set SAVIT_BROWSER to one.'); process.exit(1); }

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'savit-shots-'));
const browser = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--hide-scrollbars',
  '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((ok, bad) => {
  let buf = '';
  browser.stderr.on('data', (c) => { buf += c; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) ok(m[1]); });
  browser.on('exit', (code) => bad(new Error(`the browser exited (${code})`)));
  setTimeout(() => bad(new Error('the browser did not start')), 20000);
});

// the DevTools protocol over the browser's WebSocket, one page attached
const ws = new WebSocket(wsUrl);
await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
let seq = 0; const waiting = new Map();
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data);
  if (d.id && waiting.has(d.id)) { const w = waiting.get(d.id); waiting.delete(d.id); if (d.error) w.bad(new Error(d.error.message)); else w.ok(d.result); }
});
const send = (method, params = {}, sessionId) => new Promise((ok, bad) => { const id = ++seq; waiting.set(id, { ok, bad }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const page = (m, p) => send(m, p, sessionId);
await page('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: SCALE, mobile: false });
await page('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: 'dark' }] });

let n = 0;
async function open(hash, wait = 2500) { await page('Page.navigate', { url: `${BASE}/?shot=${++n}${hash}` }); await sleep(wait); }
async function js(code) {
  const r = await page('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
}
async function shot(name) {
  const { data } = await page('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(data, 'base64'));
  console.log(`  ${name}.png`);
}
const scrollTo = (sel, text) => js(`const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.textContent.trim().startsWith(${JSON.stringify(text)}));
  if (el) { el.scrollIntoView({ block: 'start' }); el.closest('.view')?.scrollBy(0, -12); } await new Promise((r) => setTimeout(r, 400)); return !!el;`);

fs.mkdirSync(OUT, { recursive: true });
console.log(`Savit at ${BASE}, into ${OUT}`);
try {
  // the newest save: the playthrough strip, money, criminal profile, where you stood
  await open('#/save/SARC0015'); await shot('overview');
  await open('#/history/SARC0015'); await shot('history');
  // the Edit tab: a change queued, then the review of what it will do (a dry run: nothing is written)
  await open('#/edit/SARC0015/money');
  await js(`const max = () => [...document.querySelectorAll('.ed-area button')].filter((b) => b.textContent.trim() === 'Max');
    max()[0]?.click(); await new Promise((r) => setTimeout(r, 400)); max()[2]?.click(); await new Promise((r) => setTimeout(r, 400));
    [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('Review and apply'))?.click(); await new Promise((r) => setTimeout(r, 2500));`);
  await shot('review');
  await js(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Cancel')?.click(); [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Clear all')?.click();`);
  await open('#/edit/SARC0015/completion', 3500); await shot('completion');
  await open('#/edit/SARC0015/weapons', 3500); await shot('weapons');
  await open('#/edit/SARC0002/garage', 3500); await shot('garage');
  await open('#/edit/SARC0002/wardrobe', 4000); await scrollTo('.panel h3', 'Outfit editor'); await shot('wardrobe');
  // two autosaves a few minutes apart: what one stretch of play changed
  await open('#/compare/SARC0015');
  await js(`const a = S.cps.filter((c) => c.slot === 'SARC0015').sort((x, y) => y.savedAt - x.savedAt); startCompare('cp:' + a[1].id, 'cp:' + a[0].id); await new Promise((r) => setTimeout(r, 3000));`);
  await shot('compare');
  await open('#/explorer/SARC0015');
  await js(`document.querySelector('[data-sec="stats"]')?.click(); await new Promise((r) => setTimeout(r, 2000));`);
  await shot('explorer');
} finally {
  ws.close(); browser.kill();
  await sleep(500);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold it a moment */ }
}
