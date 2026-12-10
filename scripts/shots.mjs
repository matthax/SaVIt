// node scripts/shots.mjs [Savit URL] [folder]: the README's screenshots, taken from a running Savit with the Edge or
// Chrome already on this computer (scripts/browser.mjs). Point it at a Savit started on a copy of some saves, never
// your own folder: the review screenshot queues a change (it is never applied). Default: http://localhost:5177 into
// docs/screenshots, 1440 x 900 at twice the pixels.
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
  await B.close();
}
