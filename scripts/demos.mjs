// node scripts/demos.mjs [Savit URL] [folder] [scene...]: the README's GIFs, recorded from a running Savit with the
// Edge or Chrome already on this computer (scripts/browser.mjs) and encoded by scripts/gif.mjs.
//
// Point it at a Savit started on a copy of some saves, never your own folder: the "edit" scene applies a money edit
// and then undoes it, which writes two new versions of the slot. The scenes expect a playthrough like the demo copy's
// (an autosave in SARC0015 and cars and saved outfits in SARC0002). Default: http://localhost:5177 into docs/demos,
// every scene, 1280 x 800. SAVIT_FRAMES=<folder> also keeps every frame as a PNG.
import fs from 'node:fs';
import path from 'node:path';
import { openBrowser, sleep } from './browser.mjs';
import { encodeGif } from './gif.mjs';

const BASE = (process.argv[2] || 'http://localhost:5177').replace(/\/$/, '');
const OUT = path.resolve(process.argv[3] || 'docs/demos');
const ONLY = process.argv.slice(4);
const W = 1280, H = 800;

const B = await openBrowser({ width: W, height: H });
const { page, js } = B;
let frames = [], cur = { x: W * 0.62, y: H * 0.56 }, n = 0;

// a drawn cursor (headless screenshots have none), and a ring where it clicks
const CURSOR = `(() => {
  if (document.getElementById('demo-cursor')) return;
  const c = document.createElement('div'); c.id = 'demo-cursor';
  c.innerHTML = '<svg width="22" height="28" viewBox="0 0 22 28"><path d="M2 2 L2 22 L7.4 17 L11 25.5 L14.6 24 L11 15.8 L18.5 15.8 Z" fill="#fff" stroke="#16131f" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  c.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:22px;height:28px;margin:-2px 0 0 -2px';
  const r = document.createElement('div'); r.id = 'demo-ring';
  r.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;width:30px;height:30px;margin:-15px 0 0 -15px;border-radius:50%;border:3px solid #ffb45e;display:none';
  document.body.append(c, r);
})()`;
const place = (x, y, ring) => js(`${CURSOR}; const c = document.getElementById('demo-cursor'); c.style.transform = 'translate(${x}px, ${y}px)';
  const r = document.getElementById('demo-ring'); r.style.display = ${ring ? "'block'" : "'none'"}; r.style.left = '${x}px'; r.style.top = '${y}px';`);

async function frame(delay) { frames.push({ png: await B.png(), delay }); }
async function hold(ms, settle = 250) { await sleep(settle); await frame(ms); }
async function open(hash, wait = 2500) {
  await page('Page.navigate', { url: `${BASE}/?demo=${++n}${hash}` }); await sleep(wait);
  await place(cur.x, cur.y);
}
const mouse = (type, x, y, extra = {}) => page('Input.dispatchMouseEvent', { type, x, y, button: 'none', ...extra });
async function move(x, y, steps = 9) {
  const from = { ...cur };
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;   // ease in and out
    cur = { x: Math.round(from.x + (x - from.x) * e), y: Math.round(from.y + (y - from.y) * e) };
    await mouse('mouseMoved', cur.x, cur.y); await place(cur.x, cur.y); await frame(40);
  }
}
// the middle of the first visible element matching the selector (and starting with the text, if given)
async function where(sel, text = null, { scroll = true } = {}) {
  const r = await js(`const ok = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
    const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => ok(x) && (${JSON.stringify(text)} === null || x.textContent.trim().startsWith(${JSON.stringify(text)})));
    if (!el) return null;
    if (${scroll}) { const b = el.getBoundingClientRect(); if (b.top < 60 || b.bottom > innerHeight - 60) { el.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 300)); } }
    const b = el.getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) };`);
  if (!r) throw new Error(`nothing on the page matches ${sel}${text ? ` "${text}"` : ''}`);
  return r;
}
async function click(sel, text = null, { settle = 600, steps } = {}) {
  const p = await where(sel, text);
  await move(p.x, p.y, steps);
  await mouse('mousePressed', p.x, p.y, { button: 'left', clickCount: 1 });
  await place(p.x, p.y, true); await frame(140);
  await mouse('mouseReleased', p.x, p.y, { button: 'left', clickCount: 1 });
  await place(p.x, p.y, false); await sleep(settle);
}
async function type(text, every = 2) {
  for (let i = 0; i < text.length; i++) {
    await page('Input.insertText', { text: text[i] });
    if (i % every === every - 1 || i === text.length - 1) await frame(70);
  }
}
const enter = async () => {
  await page('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: String.fromCharCode(13) });
  await page('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await js('document.activeElement?.blur()');   // so the click that follows doesn't blur it and redraw what it clicks
};
// marks the element a JS expression finds, for click(): returns its selector
let tags = 0;
async function tag(expr) {
  const id = `t${++tags}`;
  if (!(await js(`const el = ${expr}; if (!el) return false; el.dataset.demo = '${id}'; return true;`))) throw new Error(`nothing on the page for ${expr.slice(0, 90)}`);
  return `[data-demo="${id}"]`;
}
// scrolls what a JS expression finds to the top of the view, with no frames in between
const top = (expr) => js(`const el = ${expr}; if (!el) throw new Error('nothing to scroll to');
  el.scrollIntoView({ block: 'start' }); el.closest('.view')?.scrollBy(0, -12); await new Promise((r) => setTimeout(r, 300));`);

const SCENES = {
  // the playthrough strip, a checkpoint opened from it, History searched, and a restore offered (cancelled)
  async timeline() {
    await open('#/save/SARC0015');
    await hold(1200);
    const s = await js(`const b = document.querySelector('#strip').getBoundingClientRect(); return { l: b.left, r: b.right, y: b.top + b.height * 0.72 };`);
    await move(Math.round(s.l + (s.r - s.l) * 0.18), Math.round(s.y));
    for (const f of [0.26, 0.34, 0.47]) { await move(Math.round(s.l + (s.r - s.l) * f), Math.round(s.y), 6); await hold(700, 150); }
    await mouse('mousePressed', cur.x, cur.y, { button: 'left', clickCount: 1 }); await place(cur.x, cur.y, true); await frame(140);
    await mouse('mouseReleased', cur.x, cur.y, { button: 'left', clickCount: 1 }); await place(cur.x, cur.y, false);
    await sleep(1500); await mouse('mouseMoved', cur.x, cur.y + 160); cur.y += 160; await place(cur.x, cur.y); await hold(2200);
    await click('[role=tab]', 'History', { settle: 1500 }); await hold(1600);
    await click('#hq'); await type('fishing'); await hold(1400, 700);
    await click('#vlist .vrow'); await hold(1400, 800);
    await click('button[data-restore]', 'Restore'); await hold(2600, 600);
    await click('#modalBox button', 'Cancel'); await hold(900);
  },
  // two money changes queued, reviewed, applied with a checkpoint first, and undone
  async edit() {
    await open('#/edit/SARC0015/money', 3000);
    await hold(1200);
    // Max on the first card that isn't Lucia's wallet (the wallet is typed into next)
    await click('button[data-money-act="max"]:not([data-key="money:cash:lucia"])'); await hold(900);
    const wallet = 'input[data-money="money:cash:lucia"]';
    await click(wallet); await js(`document.querySelector('${wallet}').select();`);
    await type('12500'); await enter(); await hold(1200, 500);
    await click('button', 'Review and apply', { settle: 2200 }); await hold(3200);
    await click('#modalBox button', 'Apply', { settle: 2500 }); await hold(2600);
    await click('#toastUndo', null, { settle: 2500 }); await hold(2200);
  },
  // an empty outfit slot started from what Lucia wears, a piece added from the catalog, and the review (cancelled)
  async wardrobe() {
    await open('#/edit/SARC0002/wardrobe', 4000);
    await js(`const p = [...document.querySelectorAll('#edArea details.panel')].find((x) => x.dataset.fold === 'Outfit editor'); if (p && !p.open) p.querySelector('summary').click();`);
    await top(`[...document.querySelectorAll('.panel h3')].find((x) => x.textContent.trim().startsWith('Outfit editor'))`);
    await hold(1400, 400);
    await click(await tag(`[...document.querySelectorAll('.oe-chip')].find((x) => x.textContent.includes('empty'))`)); await hold(900);
    await click('[data-act="wear"]', null, { settle: 1000 }); await hold(1400);
    await click('[data-find]'); await type('shades'); await hold(1300, 700);
    await click('.oe-found button', null, { settle: 900 }); await hold(1500);
    await click('button', 'Review and apply', { settle: 2200 }); await hold(3000);
    await click('#modalBox button', 'Cancel'); await hold(700);
  },
  // a new plate, then Merge Cars: another car's part put on in place of this one's, and the review (cancelled)
  async garage() {
    await open('#/edit/SARC0002/garage', 4000);
    // a parked car with a plate to change and Merge Cars, found by its id (the car is redrawn as folds open)
    const id = await js(`const c = [...document.querySelectorAll('.gr-car')].find((c) => c.querySelector('[data-ctl="gr-plate"]') && c.querySelector('details[data-fold^="mm:"]'));
      return c && c.querySelector('[data-ctl="gr-plate"]').dataset.car;`);
    if (!id) throw new Error('no parked car with Merge Cars');
    const q = (sel) => `${sel}[data-car="${id}"]`, fold = `details[data-fold="mm:${id}"] summary`;
    await top(`document.querySelector('${q('[data-ctl="gr-plate"]')}').closest('.gr-car')`);
    await hold(1400, 400);
    await click(q('[data-ctl="gr-plate"]')); await js(`document.querySelector('${q('[data-ctl="gr-plate"]')}').select();`);
    await type('MIA 86'); await enter(); await hold(1100, 500);
    await click(fold, null, { settle: 1500 }); await hold(1500);
    // another car to take parts from (a car, not a bike: the '20 Impaler if it's there), and its part that takes the
    // place of one of this car's, a spoiler if it has one
    const from = q('select[data-ctl="gr-mm"][data-from]');
    await click(from);
    const ok = await js(`const s = document.querySelector('${from}'); s.blur();
      const fits = [...s.options].filter((x) => /\\(\\d+ parts, [1-9]\\d* for slots/.test(x.text));
      const o = fits.find((x) => x.text.startsWith("'20 Impaler")) || fits.find((x) => !/bike|double-t|sanchez|faggio|bf400|bati|akuma/i.test(x.text)) || fits[0];
      if (!o) return false; s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); return true;`);
    if (!ok) throw new Error('no car to take parts from');
    await sleep(2000); await hold(1400);
    const part = await tag(`(() => { const all = [...document.querySelectorAll('${q('input[data-put]')}')].filter((i) => i.closest('label').textContent.includes('takes the place of'));
      return all.find((i) => /ducktail|spoiler|wing/i.test(i.closest('label').textContent)) || all[0]; })()`);
    await click(part, null, { settle: 800 }); await hold(1800);
    await click('button', 'Review and apply', { settle: 2200 }); await hold(3000);
    await click('#modalBox button', 'Cancel'); await hold(700);
  },
};

fs.mkdirSync(OUT, { recursive: true });
console.log(`Savit at ${BASE}, into ${OUT}`);
try {
  for (const [name, scene] of Object.entries(SCENES)) {
    if (ONLY.length && !ONLY.includes(name)) continue;
    frames = []; cur = { x: W * 0.62, y: H * 0.56 };
    const keep = () => {
      if (!process.env.SAVIT_FRAMES) return;
      const dir = path.join(process.env.SAVIT_FRAMES, name); fs.mkdirSync(dir, { recursive: true });
      frames.forEach((f, i) => fs.writeFileSync(path.join(dir, `${String(i).padStart(3, '0')}.png`), f.png));
    };
    try { await scene(); } catch (e) { await frame(100); keep(); throw new Error(`${name}: ${e.message}`); }
    keep();
    await js(`document.querySelector('#mNo')?.click(); document.querySelector('#edClear')?.click();`);   // leave nothing queued
    const gif = encodeGif(frames);
    fs.writeFileSync(path.join(OUT, `${name}.gif`), gif);
    console.log(`  ${name}.gif: ${frames.length} frames, ${(frames.reduce((a, f) => a + f.delay, 0) / 1000).toFixed(1)} s, ${(gif.length / 1024).toFixed(0)} KB`);
  }
} finally {
  await B.close();
}
