// node scripts/shots.mjs [SaVIt URL] [folder] [names...]: the README's screenshots (all, or the names given), taken
// from a running SaVIt with the Edge or Chrome already on this computer (scripts/browser.mjs). Point it at a SaVIt
// started on a copy of some saves, never your own folder: the review screenshot queues a change (it is never
// applied). Default: http://localhost:5177 into docs/screenshots, 1440 x 900 at twice the pixels. view3d needs 3D
// views turned on in that SaVIt's Settings.
import fs from 'node:fs';
import path from 'node:path';
import { openBrowser, sleep } from './browser.mjs';

const BASE = (process.argv[2] || 'http://localhost:5177').replace(/\/$/, '');
const OUT = path.resolve(process.argv[3] || 'docs/screenshots');
const W = 1440, H = 900, SCALE = 2;
const B = await openBrowser({ width: W, height: H, scale: SCALE });
const { page, js } = B;

let n = 0;
async function open(hash, wait = 2500) { await page('Page.navigate', { url: `${BASE}/?shot=${++n}${hash}` }); await sleep(wait); }
async function shot(name) {
  fs.writeFileSync(path.join(OUT, `${name}.png`), await B.png());
  console.log(`  ${name}.png`);
}
// a folded panel of a long Edit area, opened the way a click would (so the page remembers it for the run)
const unfold = (title) => js(`const p = [...document.querySelectorAll('#edArea details.panel')].find((x) => x.dataset.fold === ${JSON.stringify(title)});
  if (p && !p.open) p.querySelector('summary').click(); await new Promise((r) => setTimeout(r, 300)); return !!p;`);
const scrollTo = (sel, text) => js(`const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.textContent.trim().startsWith(${JSON.stringify(text)}));
  if (el) { el.scrollIntoView({ block: 'start' }); el.closest('.view')?.scrollBy(0, -12); } await new Promise((r) => setTimeout(r, 400)); return !!el;`);

fs.mkdirSync(OUT, { recursive: true });
console.log(`SaVIt at ${BASE}, into ${OUT}`);
// each picture and how to get to it; [names...] after the folder takes only those
const ONLY = new Set(process.argv.slice(4));
const STEPS = [
  // the newest save: the playthrough strip, money, criminal profile, where you stood
  ['overview', async () => { await open('#/save/SARC0015'); }],
  ['history', async () => { await open('#/history/SARC0015'); }],
  // the Edit tab: a change queued, then the review of what it will do (a dry run: nothing is written)
  ['review', async () => {
    await open('#/edit/SARC0015/money');
    await js(`const max = () => [...document.querySelectorAll('.ed-area button')].filter((b) => b.textContent.trim() === 'Max');
      max()[0]?.click(); await new Promise((r) => setTimeout(r, 400)); max()[2]?.click(); await new Promise((r) => setTimeout(r, 400));
      [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('Review and apply'))?.click(); await new Promise((r) => setTimeout(r, 2500));`);
  }, async () => { await js(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Cancel')?.click(); [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Clear all')?.click();`); }],
  ['completion', async () => { await open('#/edit/SARC0015/completion', 3500); }],
  ['weapons', async () => { await open('#/edit/SARC0015/weapons', 3500); }],
  ['garage', async () => { await open('#/edit/SARC0002/garage', 3500); }],
  ['wardrobe', async () => { await open('#/edit/SARC0002/wardrobe', 4000); await unfold('Outfit editor'); await scrollTo('.panel h3', 'Outfit editor'); }],
  // View in 3D on a car (needs 3D views on in that SaVIt's Settings): the turntable stopped, the model fully loaded
  ['view3d', async () => {
    await open('#/edit/SARC0002/garage', 2000);
    const ok = await js(`for (let i = 0; i < 120 && !document.querySelector('.m3d-btn'); i++) await new Promise((r) => setTimeout(r, 500));
      const b = document.querySelector('.m3d-btn'); if (!b) return false; b.click();
      for (let i = 0; i < 240; i++) { await new Promise((r) => setTimeout(r, 500)); if (document.querySelector('dialog.m3d .m3d-status')?.hidden && document.querySelector('dialog.m3d canvas')) break; }
      const t = document.querySelector('[data-m3d-act=spin]'); if (t?.getAttribute('aria-pressed') === 'true') t.click();
      document.querySelector('[data-m3d-act=reset]')?.click(); document.activeElement?.blur(); await new Promise((r) => setTimeout(r, 1500)); return true;`);
    if (!ok) throw new Error('view3d: no View in 3D button (is 3D views on in that SaVIt?)');
  }],
  // two autosaves a few minutes apart: what one stretch of play changed
  ['compare', async () => {
    await open('#/compare/SARC0015');
    await js(`const a = S.cps.filter((c) => c.slot === 'SARC0015').sort((x, y) => y.savedAt - x.savedAt); startCompare('cp:' + a[1].id, 'cp:' + a[0].id); await new Promise((r) => setTimeout(r, 3000));`);
  }],
  ['explorer', async () => { await open('#/explorer/SARC0015'); await js(`document.querySelector('[data-sec="stats"]')?.click(); await new Promise((r) => setTimeout(r, 2000));`); }],
];
try {
  for (const [name, go, after] of STEPS) {
    if (ONLY.size && !ONLY.has(name)) continue;
    await go(); await shot(name); await after?.();
  }
} finally {
  await B.close();
}
