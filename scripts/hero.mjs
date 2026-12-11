// node scripts/hero.mjs: the README's painted pictures, laid out as pages and captured with the Edge or Chrome on this
// computer (scripts/browser.mjs):
//   docs/img/hero.jpg      the banner: the name and the line over a striped sunset
//   docs/img/showcase.jpg  SaVIt's real overview screenshot in a window over a calm night coast
//   docs/img/social.jpg    the card GitHub shows where the repository is linked (1280 x 640)
// The backgrounds in docs/img/art are painted art, made with image generation from our own brief (no text, logos or
// anything from a game in them; see CREDITS.md). The UI is never painted: the window holds the real screenshot. The
// text is real text in the app's colours and fonts.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openBrowser, sleep } from './browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const art = (name) => path.join(root, 'docs', 'img', 'art', name);
const SHOT = path.join(root, 'docs', 'screenshots', 'overview.png');
const OUT = path.join(root, 'docs', 'img');
const url = (f) => { if (!fs.existsSync(f)) throw new Error(`missing ${f}`); return pathToFileURL(f).href; };

// the app's icon: the striped sunset (public/icon.svg), inline
const icon = fs.readFileSync(path.join(root, 'public', 'icon.svg'), 'utf8');

const css = `
  :root { --night: #16131f; --haze: #332b47; --haze2: #463b60; --text: #eee8f4; --muted: #a197b4; --sodium: #ffb45e;
    --display: "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif; --font: "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; }
  * { box-sizing: border-box; margin: 0; }
  html, body { width: 100%; height: 100%; background: var(--night); overflow: hidden; }
  .card { position: relative; width: 100%; height: 100%; overflow: hidden; color: var(--text); font-family: var(--font); }
  .mark { display: flex; align-items: center; }
  .mark svg { display: block; filter: drop-shadow(0 6px 18px rgba(0, 0, 0, .45)); }
  h1 { font: 600 1em/1 var(--display); letter-spacing: -0.02em; text-shadow: 0 4px 24px rgba(10, 6, 20, .6); }
  .tag { font-family: var(--display); font-weight: 500; text-shadow: 0 2px 16px rgba(10, 6, 20, .7); }
  .win { position: absolute; border: 1px solid var(--haze2); background: var(--night); overflow: hidden;
    box-shadow: 0 40px 120px rgba(5, 3, 10, .8), 0 0 0 1px rgba(255, 180, 94, .06), 0 0 180px rgba(255, 122, 154, .14); }
  .win .bar { display: flex; gap: 8px; align-items: center; padding: 0 16px; background: #1b1726; border-bottom: 1px solid var(--haze); }
  .win .bar i { width: 11px; height: 11px; border-radius: 50%; background: var(--haze2); }
  .win img { display: block; width: 100%; }
  .chips { display: flex; gap: 10px; flex-wrap: wrap; }
  .chips span { border: 1px solid var(--haze2); background: rgba(22, 19, 31, .72); border-radius: 999px; padding: .35em .9em; }
  .chips b { color: var(--sodium); font-weight: 600; }
`;

// the banner: the name and its line in the sky above the striped sun
const hero = `<div class="card" style="background: url('${url(art('dusk-sun.jpg'))}') center / cover no-repeat">
  <style>
    .top { position: absolute; left: 0; right: 0; top: 46px; display: grid; justify-items: center; gap: 18px; text-align: center; }
    .top .mark { gap: 22px; font-size: 92px; }
    .top .mark svg { width: 78px; height: 78px; }
    .top .tag { font-size: 36px; color: #f3ecfa; }
  </style>
  <div class="top"><div class="mark">${icon}<h1>SaVIt</h1></div><p class="tag">Keep every save. Edit anything in it.</p></div>
</div>`;

// the app in a window over the calm night coast: the art across the bottom, its sky carried up to the top
const showcase = `<div class="card" style="background: url('${url(art('dusk-night.jpg'))}') center bottom / 100% auto no-repeat, linear-gradient(#110920, #140a23)">
  <style>
    .win { left: 50%; transform: translateX(-50%); top: 56px; width: 1240px; border-radius: 14px; }
    .win .bar { height: 32px; }
  </style>
  <div class="win"><div class="bar"><i></i><i></i><i></i></div><img src="${url(SHOT)}" alt=""></div>
</div>`;

// the social card: the sun on the left, the name on the right
const social = `<div class="card" style="background: url('${url(art('dusk-social.jpg'))}') center / cover no-repeat">
  <style>
    .right { position: absolute; left: 650px; right: 56px; top: 0; bottom: 0; display: grid; align-content: center; gap: 20px; }
    .right .mark { gap: 18px; font-size: 104px; }
    .right .mark svg { width: 86px; height: 86px; }
    .right .tag { font-size: 36px; line-height: 1.2; color: #f3ecfa; }
    .right .sub { font-size: 22px; line-height: 1.4; color: #d6cde3; }
    .right .chips { font-size: 18px; margin-top: 6px; }
  </style>
  <div class="right">
    <div class="mark">${icon}<h1>SaVIt</h1></div>
    <p class="tag">Keep every save.<br>Edit anything in it.</p>
    <p class="sub">A save manager and editor for GTA VI story saves on PC.</p>
    <div class="chips"><span><b>Windows</b> one exe</span><span><b>Node</b> no dependencies</span><span><b>GPL-3.0</b></span></div>
  </div>
</div>`;

const JOBS = [
  // file, layout, CSS size, pixel scale, JPEG quality
  ['hero.jpg', hero, 1600, 533, 1.3575, 90],
  ['showcase.jpg', showcase, 1600, 960, 1.25, 88],
  ['social.jpg', social, 1280, 640, 1, 90],
];
const only = process.argv.slice(2);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'savit-hero-'));
try {
  for (const [name, body, w, h, scale, quality] of JOBS) {
    if (only.length && !only.includes(name.replace(/\.jpg$/, ''))) continue;
    const B = await openBrowser({ width: w, height: h, scale });
    try {
      const page = path.join(tmp, `${name}.html`);
      fs.writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>${css}</style>${body}`);
      await B.page('Page.enable');
      await B.page('Page.navigate', { url: pathToFileURL(page).href });
      await B.js(`for (let i = 0; i < 100 && (document.readyState !== 'complete' || ![...document.images].every((x) => x.complete)); i++) await new Promise((r) => setTimeout(r, 100));
        await document.fonts.ready; return true;`);
      await sleep(500);
      const { data } = await B.page('Page.captureScreenshot', { format: 'jpeg', quality });
      const file = path.join(OUT, name);
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
      console.log(`  ${path.relative(root, file)}: ${Math.round(w * scale)} x ${Math.round(h * scale)}, ${Math.round(fs.statSync(file).size / 1024)} KB`);
    } finally { await B.close(); }
  }
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
