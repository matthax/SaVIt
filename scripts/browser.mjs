// The Edge or Chrome already on this computer, headless, in a throwaway profile (nothing is downloaded or installed),
// driven over the DevTools protocol: scripts/shots.mjs takes the README's screenshots with it and scripts/demos.mjs
// records its GIFs. SAVIT_BROWSER picks the browser.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const sleep = (n) => new Promise((r) => setTimeout(r, n));

const BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];

// { page(method, params), js(code), png(), close() } on one page of the given size, dark and without motion
export async function openBrowser({ width, height, scale = 1, reducedMotion = true }) {
  const exe = process.env.SAVIT_BROWSER || BROWSERS.find((b) => fs.existsSync(b));
  if (!exe) throw new Error('No Edge or Chrome found; set SAVIT_BROWSER to one.');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'savit-browser-'));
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
  await page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  await page('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reducedMotion ? 'reduce' : 'no-preference' }, { name: 'prefers-color-scheme', value: 'dark' }] });

  return {
    page,
    async js(code) {
      const r = await page('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result?.value;
    },
    async png() { const { data } = await page('Page.captureScreenshot', { format: 'png' }); return Buffer.from(data, 'base64'); },
    async close() {
      ws.close(); browser.kill();
      await sleep(500);
      try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold it a moment */ }
    },
  };
}
