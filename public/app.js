// SaVIt front end. Plain JS, no build step; talks to the local server, live updates over /api/events.
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => (n === null || n === undefined ? '—' : '$' + Math.round(Number(n)).toLocaleString());
const num = (n, d = 1) => (n === null || n === undefined ? '—' : Number(n).toFixed(d));
const pct = (n) => (n === null || n === undefined ? '—' : `${Number(n).toFixed(1)}%`);
const mb = (b) => (b >= 2 ** 30 ? `${(b / 2 ** 30).toFixed(2)} GB` : `${(b / 2 ** 20).toFixed(b < 10 * 2 ** 20 ? 1 : 0)} MB`);
const tm = (sec) => new Date(sec * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const day = (sec) => new Date(sec * 1000).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
const dayShort = (sec) => new Date(sec * 1000).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
const monthDay = (sec) => new Date(sec * 1000).toLocaleDateString([], { month: 'short', day: 'numeric' });
const isToday = (sec) => new Date(sec * 1000).toDateString() === new Date().toDateString();
const when = (sec) => (sec ? `${tm(sec)} on ${dayShort(sec)}` : '—');
const plural = (n, one, many) => `${Number(n).toLocaleString()} ${n === 1 ? one : many}`;
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
// keeps int64 values (row guids, some stats) exact instead of rounding them
const parseBig = (t) => JSON.parse(t, (k, v, ctx) => (typeof v === 'number' && !Number.isSafeInteger(v) && ctx?.source && /^-?\d+$/.test(ctx.source) ? BigInt(ctx.source) : v));

const OWNER = { 1: 'Lucia', 2: 'Jason' };
const PROFILE = { min: -100, max: 4 };
const NEAR = 75;                 // metres: a save this close to a named place is "at" it
const GAP = 40 * 60;             // seconds between saves that start a new play session
const ROW = 40;                  // history row height
const SOURCES = {
  auto: ['Auto', 'Copied automatically when the game saved'], manual: ['Yours', 'A checkpoint you took'],
  'before-edit': ['Before edit', 'Taken just before an edit'], edit: ['Edit', 'The save right after an edit'],
  'before-restore': ['Before restore', 'What a restore replaced'], restore: ['Restore', 'The save right after a restore'],
  import: ['Imported', 'Added from a folder'],
};
const srcChip = (s) => `<span class="chip src-${esc(s)}" title="${esc(SOURCES[s]?.[1] || s)}">${esc(SOURCES[s]?.[0] || s)}</span>`;
const GROUPS = { all: null, auto: ['auto'], manual: ['manual'], edits: ['edit', 'before-edit'], restores: ['restore', 'before-restore'], import: ['import'] };
const TICK = { auto: 'rgba(205,190,240,.62)', manual: '#ffb45e', edit: '#ff7a9a', 'before-edit': '#ff7a9a', restore: '#5fd4b0', 'before-restore': '#5fd4b0', import: '#8ab4ff' };
const SEC_NAMES = { '0xd3f59a5e': 'inventory', '0x0635cbd9': 'stats', '0x22a87829': 'PlayerCharacter', '0x9653b39d': 'PlayerAppearance', '0x6296c122': 'bank ledger', '0xe528fe31': 'PlayerPed' };
// What some still-unnamed keys mean (save-garage's research and this project); real names go in the names list.
const MEANING = { '0x177caa16': 'criminal profile score', '0x5a5b3473': 'criminal profile level (breaking points)', '0x7a47cb05': 'section wrapper',
  '0xfc8f2620': 'inventory rows', '0xbe8e255c': 'item', '0x12ae4287': 'slot', '0xe3fead7a': 'quantity', '0xc5730137': 'parent index', '0xb4bfeab1': 'row guid',
  '0xd558e4da': 'parent guids', '0x789bdd41': 'inventories', '0x97232209': 'int64 stats', '0x450ce2f0': 'values', '0x92f37a48': 'stat ids', '0x46be9d78': 'owners', '0x50983a95': 'stat name table' };

const S = {
  status: null, slots: [], cps: [], byId: new Map(), sessions: null, names: {}, namesText: '', bundledNames: 0, places: [],
  sel: null, detail: null, tab: 'save', busy: false, offline: false,
  hist: { q: '', slot: '', group: 'all', trash: false, focus: null, rows: null },
  ex: { src: null, sections: [], i: null, json: null, stats: null, q: '' },
  cmp: { a: null, b: null, res: null, q: '', statsB: null },
};

// ---- plumbing ----
async function api(method, url, body) {
  const opt = { method, headers: method === 'GET' ? {} : { 'content-type': 'application/json', 'x-vi': '1' } };
  if (body !== undefined) opt.body = JSON.stringify(body);
  const r = await fetch(url, opt), j = await r.json();
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}
function toast(msg, { err = false, undo = null } = {}) {
  const t = $('#toast');
  t.innerHTML = esc(msg) + (undo ? ' <button class="small" id="toastUndo">Undo</button>' : '');
  t.className = 'toast' + (err ? ' err' : ''); t.hidden = false;
  if (undo) $('#toastUndo').onclick = () => { t.hidden = true; undo(); };
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, err ? 9000 : undo ? 8000 : 4500);
}
// A tip: an (i) beside a title or a control, its text (HTML) shown on hover, on keyboard focus and on a tap, in one
// box that stays inside the window. Screen readers read the text as the button's description.
let tipN = 0;
function tip(html, label = 'More about this') {
  const id = `tip-${++tipN}`;
  return `<button type="button" class="tip" aria-label="${esc(label)}" aria-describedby="${id}" aria-expanded="false"><span class="tip-t" id="${id}">${html}</span></button>`;
}
// text longer than max as a tip, shorter as itself (in a small faint line, or the wrapper given)
const brief = (html, max = 90, wrap = (h) => `<small class="faint">${h}</small>`) => {
  if (!html) return '';
  const text = String(html).replace(/<[^>]*>/g, '');
  return text.length > max ? tip(html) : wrap(html);
};
const TIP = { el: null, at: null, pinned: false };
function tipShow(btn, pin = false) {
  if (!TIP.el) { TIP.el = document.createElement('div'); TIP.el.id = 'tipBox'; TIP.el.setAttribute('aria-hidden', 'true'); }
  const home = btn.closest('dialog[open]') || document.body;          // a modal dialog is drawn over the page: the box goes in it
  if (TIP.el.parentElement !== home) home.append(TIP.el);
  if (TIP.at && TIP.at !== btn) TIP.at.setAttribute('aria-expanded', 'false');
  TIP.at = btn; TIP.pinned = pin;
  btn.setAttribute('aria-expanded', 'true');
  TIP.el.innerHTML = btn.querySelector('.tip-t')?.innerHTML || '';
  TIP.el.hidden = false;
  const r = btn.getBoundingClientRect(), b = TIP.el.getBoundingClientRect(), m = 8;
  const below = r.bottom + 6 + b.height <= innerHeight - m;
  TIP.el.style.top = `${below ? r.bottom + 6 : Math.max(m, r.top - 6 - b.height)}px`;
  TIP.el.style.left = `${Math.min(Math.max(m, r.left + r.width / 2 - 24), innerWidth - b.width - m)}px`;
}
function tipHide() { if (TIP.at) TIP.at.setAttribute('aria-expanded', 'false'); TIP.at = null; TIP.pinned = false; if (TIP.el) TIP.el.hidden = true; }
document.addEventListener('pointerover', (e) => { const b = e.target.closest?.('.tip'); if (b && !TIP.pinned) tipShow(b); });
document.addEventListener('pointerout', (e) => { const b = e.target.closest?.('.tip'); if (b && TIP.at === b && !TIP.pinned && !b.contains(e.relatedTarget)) tipHide(); });
document.addEventListener('focusin', (e) => { if (e.target.classList?.contains('tip')) tipShow(e.target); });
document.addEventListener('focusout', (e) => { if (e.target === TIP.at) tipHide(); });
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('.tip');
  if (b) { e.preventDefault(); e.stopPropagation(); if (TIP.at === b && TIP.pinned) tipHide(); else tipShow(b, true); return; }
  if (TIP.pinned) tipHide();
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && TIP.at) tipHide(); });
document.addEventListener('scroll', () => { if (TIP.at) tipHide(); }, true);
addEventListener('resize', () => { if (TIP.at) tipHide(); });

// A dialog; resolves to the values of its named inputs, or null when cancelled.
function ask(title, html, ok = 'OK', danger = false) {
  return new Promise((res) => {
    const box = $('#modalBox'), modal = $('#modal'), prev = document.activeElement;
    box.innerHTML = `<h3>${esc(title)}</h3><form id="mForm"><div>${html}</div><div class="btns"><button type="button" id="mNo">Cancel</button><button type="submit" class="${danger ? 'danger' : 'primary'}">${esc(ok)}</button></div></form>`;
    modal.hidden = false;
    const done = (v) => { modal.hidden = true; document.removeEventListener('keydown', key); prev?.focus?.(); res(v); };
    const key = (e) => { if (e.key === 'Escape') done(null); };
    document.addEventListener('keydown', key);
    $('#mNo').onclick = () => done(null);
    $('#mForm').onsubmit = (e) => { e.preventDefault(); const v = {}; box.querySelectorAll('[name]').forEach((x) => { v[x.name] = x.type === 'checkbox' ? x.checked : x.value; }); done(v); };
    (box.querySelector('input:not([type=checkbox]), select') || box.querySelector('[type=submit]')).focus();
  });
}
async function run(label, fn) {
  if (S.busy) return; S.busy = true;
  try { return await fn(); } catch (e) { toast(`${label}: ${e.message}`, { err: true }); } finally { S.busy = false; }
}

// ---- names ----
const nameOf = (hex) => S.names[String(hex).toLowerCase()] || null;
function keyHtml(k) {
  const m = /^\$(0x[0-9a-f]{8})$/.exec(k);
  if (!m) return `<span class="k">${esc(k)}</span>`;
  const n = nameOf(m[1]), mean = MEANING[m[1]] ? ` <span class="faint">${esc(MEANING[m[1]])}</span>` : '';
  return (n ? `<span class="k known" title="${m[1]}">${esc(n)}</span>` : `<span class="k">${m[1]}</span>`) + mean;
}
function valHtml(v) {
  if (typeof v === 'bigint') return `<span class="v-num">${v}</span>`;
  if (typeof v === 'number') {
    const h = '0x' + (v >>> 0).toString(16).padStart(8, '0'), n = Number.isInteger(v) && Math.abs(v) > 0xffff ? nameOf(h) : null;
    return `<span class="v-num">${v}</span>${n ? ` <span class="k known">${esc(n)}</span>` : ''}`;
  }
  if (typeof v === 'string') { const n = /^0x[0-9a-f]{8}$/i.test(v) ? nameOf(v) : null; return `<span class="v-str">"${esc(v)}"</span>${n ? ` <span class="k known">${esc(n)}</span>` : ''}`; }
  if (typeof v === 'boolean' || v === null) return `<span class="v-bool">${v}</span>`;
  return esc(JSON.stringify(v));
}
const pathText = (p) => p.filter((x) => x !== '$data').map((x) => (typeof x === 'number' ? `[${x}]` : (/^\$(0x[0-9a-f]{8})$/.test(x) ? (nameOf(x.slice(1)) || x.slice(1)) : x))).join(' › ');

// ---- places (the save has coordinates; names for spots are yours) ----
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
function placeOf(pos) {
  if (!pos) return null;
  let best = null;
  for (const p of S.places) { const d = dist(pos, p); if (d <= NEAR && (!best || d < best.d)) best = { ...p, d }; }
  return best;
}
const where = (pos) => { const p = placeOf(pos); return p ? p.name : pos ? `${Math.round(pos.x)}, ${Math.round(pos.y)}` : ''; };

// ---- data ----
const slotOf = (slot) => S.slots.find((s) => s.slot === slot);
const label = (slot) => slotOf(slot)?.label || slot;
const canWrite = () => S.status && !(S.status.live && S.status.gameRunning);
function newestSlot() { const e = S.slots.filter((s) => s.exists); return e.length ? e.reduce((a, b) => (b.savedAt > a.savedAt ? b : a)).slot : null; }
async function loadStatus() { S.status = await api('GET', '/api/status'); renderTop(); }
async function loadSlots() {
  S.slots = await api('GET', '/api/slots');
  if (!S.sel) S.sel = { kind: 'slot', slot: newestSlot() || 'SARC0015' };
  renderSlots();
}
async function loadCps() {
  S.cps = await api('GET', '/api/checkpoints');
  S.byId = new Map(S.cps.map((c) => [c.id, c])); S.sessions = null; S.hist.rows = null;
  drawStrip();
}
async function loadNames() { const r = await api('GET', '/api/names'); S.names = r.map; S.namesText = r.text; S.bundledNames = r.bundled; }
async function loadPlaces() { S.places = await api('GET', '/api/places'); }
let detailToken = 0;
async function loadDetail() {
  const sel = S.sel, token = ++detailToken; let d;
  try {
    if (sel.kind === 'slot') {
      const r = await api('GET', `/api/slot?slot=${sel.slot}`);
      d = { kind: 'slot', slot: r.slot, title: r.header.title, savedAt: r.header.time, percent: r.header.percent, version: r.version, checks: r.checks, summary: r.summary, sha: r.sha };
    } else {
      const r = await api('GET', `/api/checkpoint?id=${sel.id}`);
      d = { kind: 'cp', id: r.id, slot: r.slot, title: r.title, savedAt: r.savedAt, percent: r.percent, summary: r.summary, cp: r };
    }
  } catch (e) { d = { error: e.message, slot: sel.slot }; }
  if (token === detailToken) S.detail = d;
}
function select(sel, tab) {
  S.sel = sel; S.detail = null;
  if (tab) S.tab = tab;
  renderSlots(); drawStrip(); setTabs();
  loadDetail().then(render);
  render();
}

// ---- top bar ----
function shortPath(dir) {
  const f = (S.status?.saveFolders || []).find((x) => x.dir.toLowerCase() === String(dir).toLowerCase());
  return f ? `${f.app} saves` : String(dir).split(/[\\/]/).slice(-2).join('\\');
}
function renderTop() {
  const s = S.status; if (!s) return;
  const v = s.vault, live = v.checkpoints - v.trashed;
  const game = S.offline && S.restarting ? '<span class="pill warn"><span class="dot"></span>Restarting…</span>'
    : S.offline ? '<span class="pill bad"><span class="dot"></span>Server stopped: start it again to see changes</span>'
    : !s.live ? '<span class="pill warn" title="Not one of the game\'s save folders, so writes are allowed while the game runs">A copy of the saves</span>'
    : s.gameRunning ? '<span class="pill warn" title="Edits and restores wait until you quit to the desktop"><span class="dot"></span>Game running</span>'
    : '<span class="pill ok"><span class="dot"></span>Game closed</span>';
  const cap = s.background ? '<span class="pill ok" title="Runs without a window and keeps every save">Capturing in the background</span>'
    : '<button class="pill warn" data-go="settings" title="Saves made while the server window is closed are not kept">Capture stops when the server window closes</button>';
  // the files on disk were updated under this server: the page is the new one, the server the old one
  const upd = s.onDisk && !S.offline ? `<button class="pill warn" data-restart title="The files on disk are SaVIt ${esc(s.onDisk)}, but the server still runs ${esc(s.version)}, so parts of this page won't work until it restarts">${S.restarting ? 'Restarting…' : `Updated to ${esc(s.onDisk)}: restart`}</button>` : '';
  $('#status').innerHTML = `${upd}${game}${cap}<button class="pill path" data-go="settings" title="${esc(s.savesDir)}">${esc(shortPath(s.savesDir))}</button>
    <button class="pill" data-go="history" title="${esc(v.file)}">${live.toLocaleString()} checkpoints in ${mb(v.fileBytes)}</button>`;
}

// ---- slots ----
function renderSlots() {
  const newest = newestSlot(), cur = S.sel?.kind === 'slot' ? S.sel.slot : null;
  $('#slots').innerHTML = S.slots.map((s) => {
    const on = s.slot === cur ? ' on' : '';
    if (!s.exists) return `<button class="slot empty${on}" data-slot="${s.slot}"><div class="l1"><span>${esc(s.label)}</span><span class="mono faint">${s.slot}</span></div><div class="l2">${s.error ? 'Unreadable' : 'Empty'}</div></button>`;
    const j = s.short?.jason || {};
    return `<button class="slot${on}" data-slot="${s.slot}">
      <div class="l1"><span>${esc(s.label)}${s.slot === newest ? ' <span class="continue" title="The game\'s Continue loads this one: it was saved last">Continue</span>' : ''}</span><span>${isToday(s.savedAt) ? tm(s.savedAt) : dayShort(s.savedAt)}</span></div>
      <div class="l2">${esc(s.title)}</div>
      <div class="l3"><span class="where">${esc(where(s.short?.pos))}</span><span>${money(j.cash)}</span></div></button>`;
  }).join('');
}
$('#slots').addEventListener('click', (e) => {
  const el = e.target.closest('.slot'); if (!el) return;
  if (S.tab === 'explorer') { S.ex.src = `slot:${el.dataset.slot}`; S.ex.i = null; S.ex.json = null; }
  select({ kind: 'slot', slot: el.dataset.slot }, ['explorer', 'compare', 'settings', 'edit', 'credits'].includes(S.tab) ? S.tab : 'save');
});

// ---- sessions + the playthrough strip ----
function sessions() {
  if (S.sessions) return S.sessions;
  const out = []; let cur = null;
  for (const c of S.cps.filter((x) => !x.trashed).sort((a, b) => a.savedAt - b.savedAt || a.id - b.id)) {
    if (!cur || c.savedAt - cur.end > GAP) { cur = { start: c.savedAt, end: c.savedAt, items: [] }; out.push(cur); }
    cur.items.push(c); cur.end = c.savedAt;
  }
  return (S.sessions = out);
}
const strip = { hits: [], hover: null, yOf: null };
function drawStrip() {
  const cv = $('#strip'), r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  const W = Math.max(1, r.width), H = Math.max(1, r.height);
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#17131f'); sky.addColorStop(0.5, '#251c36'); sky.addColorStop(0.82, '#43243f'); sky.addColorStop(1, '#6a3346');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  const ss = sessions(), empty = $('#stripEmpty');
  strip.hits = [];
  empty.hidden = ss.length > 0;
  if (!ss.length) { empty.textContent = 'No checkpoints yet. Every save the game writes shows up here as it happens.'; return; }

  const padX = 14, top = 26, base = H - 12, n = ss.length;
  const gap = Math.min(12, ((W - 2 * padX) * 0.25) / n);
  const dur = ss.map((s) => Math.max(s.end - s.start, 300)), total = dur.reduce((a, b) => a + b, 0);
  const usable = W - 2 * padX - gap * (n - 1);
  const ps = ss.flatMap((s) => s.items.map((c) => c.percent ?? 0)), pmin = Math.min(...ps), pspan = Math.max(Math.max(...ps) - pmin, 0.5);
  const yOf = (p) => base - 6 - (((p ?? pmin) - pmin) / pspan) * (base - top - 10);
  const slotSel = S.sel?.kind === 'slot' ? S.sel.slot : null, cpSel = S.sel?.kind === 'cp' ? S.sel.id : S.tab === 'history' ? S.hist.focus : null;
  g.fillStyle = 'rgba(255,180,94,.35)'; g.fillRect(0, base, W, 1);           // the horizon
  g.font = '12px "Segoe UI Variable Text", "Segoe UI", sans-serif'; g.textBaseline = 'alphabetic';
  let x = padX, labelEnd = -Infinity;
  for (let i = 0; i < n; i++) {
    const s = ss[i], w = Math.max(1, (usable * dur[i]) / total), len = Math.max(s.end - s.start, 1);
    g.fillStyle = 'rgba(238,232,244,.045)'; g.beginPath(); g.roundRect(x, 6, w, base - 6, Math.min(5, w / 2)); g.fill();
    // label every session that has room; with many short sessions, label one now and then so dates never overlap
    const text = w > 92 ? `${dayShort(s.start)}, ${tm(s.start)}` : x > labelEnd + 18 ? monthDay(s.start) : null;
    if (text) { g.fillStyle = 'rgba(238,232,244,.66)'; g.fillText(text, x + (w > 92 ? 7 : 2), 20); labelEnd = x + g.measureText(text).width + 6; }
    const xs = s.items.map((c) => (s.items.length === 1 ? x + w / 2 : x + 3 + ((w - 6) * (c.savedAt - s.start)) / len));
    s.items.forEach((c, k) => {
      const dim = slotSel && c.slot !== slotSel;
      g.globalAlpha = dim ? 0.3 : 1; g.fillStyle = TICK[c.source] || TICK.auto;
      const h = c.source === 'auto' ? 14 : 22;
      g.fillRect(Math.round(xs[k]), base - h, 1, h);
      strip.hits.push({ x: xs[k], c });
    });
    g.globalAlpha = 1; g.strokeStyle = '#ffb45e'; g.lineWidth = 1.5; g.lineJoin = 'round'; g.beginPath();
    s.items.forEach((c, k) => (k ? g.lineTo(xs[k], yOf(c.percent)) : g.moveTo(xs[k], yOf(c.percent)))); g.stroke();
    x += w + gap;
  }
  const mark = (id, color, wide) => {
    const h = strip.hits.find((t) => t.c.id === id); if (!h) return;
    g.fillStyle = color; g.fillRect(Math.round(h.x) - (wide ? 1 : 0), 6, wide ? 2 : 1, base - 6);
    g.beginPath(); g.arc(h.x, yOf(h.c.percent), wide ? 4.5 : 3.5, 0, Math.PI * 2); g.fill();
  };
  if (strip.hover && strip.hover.id !== cpSel) mark(strip.hover.id, 'rgba(238,232,244,.8)', false);
  if (cpSel) mark(cpSel, '#ffb45e', true);
}
function stripHit(e) {
  const r = $('#strip').getBoundingClientRect(), x = e.clientX - r.left;
  let best = null;
  for (const h of strip.hits) { const d = Math.abs(h.x - x); if (d < 9 && (!best || d < best.d || (d === best.d && h.c.savedAt > best.h.c.savedAt))) best = { h, d }; }
  return best?.h.c || null;
}
$('#strip').addEventListener('mousemove', (e) => {
  const c = stripHit(e), tip = $('#stripTip');
  if ((c?.id ?? null) !== (strip.hover?.id ?? null)) { strip.hover = c; drawStrip(); }
  if (!c) { tip.hidden = true; return; }
  const j = c.summary?.jason || {};
  tip.innerHTML = `<b>${esc(c.title)}</b>${esc(label(c.slot))}, ${esc(when(c.savedAt))}<br>${pct(c.percent)} complete, Jason ${money(j.cash)}${c.summary?.pos ? `, ${esc(where(c.summary.pos))}` : ''}${c.note ? `<br><span class="muted">${esc(c.note)}</span>` : ''}`;
  tip.hidden = false;
  const r = $('#strip').getBoundingClientRect();
  tip.style.left = `${Math.min(r.width - tip.offsetWidth - 8, Math.max(8, e.clientX - r.left + 14))}px`;
});
$('#strip').addEventListener('mouseleave', () => { strip.hover = null; $('#stripTip').hidden = true; drawStrip(); });
$('#strip').addEventListener('click', (e) => {
  const c = stripHit(e); if (!c) return;
  if (S.tab === 'history') { focusRow(c.id, true); return; }
  select({ kind: 'cp', id: c.id }, 'save');
});
new ResizeObserver(() => { drawStrip(); if (S.tab === 'history') paintRows(); }).observe($('#strip'));

// ---- tabs + views ----
function setTabs() { document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === S.tab))); }
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { S.tab = b.dataset.tab; setTabs(); drawStrip(); render(); } });
document.addEventListener('click', (e) => { const g = e.target.closest('[data-go]'); if (g) { S.tab = g.dataset.go; setTabs(); render(); } });
// restart into the version on disk; the page reloads when the new server answers (es.onopen)
document.addEventListener('click', async (e) => {
  if (!e.target.closest('[data-restart]') || S.restarting) return;
  S.restarting = true; renderTop();
  try { await api('POST', '/api/restart'); } catch (err) { S.restarting = false; renderTop(); toast(err.message, { err: true }); }
});
// a dropdown's whole choice on hover, as a long one ends in "…" (a title the page gave it, such as why it's off, stays)
document.addEventListener('pointerover', (e) => {
  const s = e.target.closest?.('select');
  if (s && (!s.title || s.dataset.autoTitle)) { s.title = s.selectedOptions[0]?.text || ''; s.dataset.autoTitle = '1'; }
});
$('#home').addEventListener('click', (e) => { e.preventDefault(); select({ kind: 'slot', slot: newestSlot() || 'SARC0015' }, 'save'); });

// ---- the address: #/<tab>/<slot or cp:checkpoint>[/<Edit area>], kept in step with the page so a reload keeps your
// place and a link opens a view. Replaced, not pushed: moving around doesn't fill the back button's history.
const TABS = ['save', 'edit', 'history', 'explorer', 'compare', 'settings', 'credits'];
function readHash() {
  const [tab, where = '', area] = location.hash.replace(/^#\/?/, '').split('/').map((x) => { try { return decodeURIComponent(x); } catch { return ''; } });
  if (TABS.includes(tab)) S.tab = tab;
  if (/^SARC\d{4}$/.test(where)) S.sel = { kind: 'slot', slot: where };
  else if (/^cp:\d+$/.test(where)) S.sel = { kind: 'cp', id: Number(where.slice(3)) };
  S.area0 = area;                                                   // edit.js isn't loaded yet at startup: it picks this up
  if (area && typeof ED !== 'undefined' && AREAS.some((a) => a.id === area)) ED.area = area;
}
function writeHash() {
  const where = !S.sel ? '' : S.sel.kind === 'slot' ? S.sel.slot : `cp:${S.sel.id}`;
  const h = `#/${S.tab}${where ? `/${where}` : ''}${S.tab === 'edit' && typeof ED !== 'undefined' ? `/${ED.area}` : ''}`;
  if (location.hash !== h) history.replaceState(null, '', h);
}
window.addEventListener('hashchange', () => { readHash(); setTabs(); if (S.sel) select(S.sel); });

async function render() {
  writeHash();
  const v = $('#view');
  v.classList.toggle('flush', S.tab === 'history');
  v.classList.toggle('has-bar', S.tab === 'edit');
  if (S.tab === 'save') v.innerHTML = viewSave();
  if (S.tab === 'history') { v.innerHTML = viewHistory(); bindHistory(); }
  if (S.tab === 'explorer') { v.innerHTML = await viewExplorer(); bindExplorer(); }
  if (S.tab === 'compare') { v.innerHTML = viewCompare(); bindCompare(); }
  if (S.tab === 'settings') v.innerHTML = viewSettings();
  if (S.tab === 'edit') { v.innerHTML = viewEdit(); bindEdit(); }
  if (S.tab === 'credits') v.innerHTML = viewCredits();
}

// ---- save view ----
function scale(score) {
  const at = (x) => ((Math.max(PROFILE.min, Math.min(PROFILE.max, x)) - PROFILE.min) / (PROFILE.max - PROFILE.min)) * 100;
  const marks = (S.detail.summary.profileMarks || []).map((m) => `<div class="mark${at(m.score) > 90 ? ' end' : ''}" style="left:${at(m.score)}%"><i>${esc(m.tier)} ${m.score > 0 ? '+' : ''}${m.score}</i></div>`).join('');
  return `<div class="scale" role="img" aria-label="Criminal profile ${score ?? 'unknown'} on a scale from -100 to +4"><div class="bar"></div>${marks}${score === null ? '' : `<div class="you" style="left:${at(score)}%"></div>`}</div>`;
}
function charPanel(c) {
  const inv = c.inventory.items.map((it) => `<tr><td class="mono">${valHtml(it.item)}</td><td class="mono">${valHtml(it.slot)}</td><td>${it.qty}</td></tr>`).join('');
  return `<div class="panel"><h3>${esc(c.name)}<small>money owned ${money(c.total)}</small></h3>
    <div class="figs">
      <div class="fig money"><span>Wallet</span><b>${money(c.wallet)}</b></div><div class="fig money"><span>Stash</span><b>${money(c.stash)}</b></div>
      <div class="fig money"><span>Bank</span><b>${money(c.checking)}</b></div><div class="fig money"><span>Savings</span><b>${money(c.savings)}</b></div></div>
    <h3 style="margin:16px 0 0">Criminal profile<small>${c.profile === null ? 'not set' : `score ${c.profile.toFixed(1)}`}${c.profileLevel > 0 ? `, breaking points level ${c.profileLevel}` : ''}</small></h3>
    ${scale(c.profile)}
    <details style="margin-top:12px"><summary>Skills and meters</summary><div class="skills">${c.skills.map((s) => `<span>skill ${s.slot}: <b>${s.value}</b></span>`).join('')}<span>special meter: <b>${c.meter ?? '—'}</b></span><span>bars 0–3: ${c.bars.join(', ')}</span>${c.looks ? `<span>weight look: ${c.looks.weight}</span><span>muscle look: ${c.looks.muscle}</span>` : ''}</div>
      <p class="faint" style="margin:8px 0 0">Numbered by their slot in the save: the game's own names for the skills aren't known yet.</p></details>
    <details style="margin-top:8px"><summary>Inventory, ${c.inventory.rows} rows</summary><table><tr><th>Item</th><th>Slot</th><th>Qty</th></tr>${inv}</table></details>
  </div>`;
}
function mapSvg(current) {
  const saves = S.slots.filter((s) => s.exists && s.short?.pos).map((s) => ({ ...s.short.pos, label: s.label, on: s.slot === current?.slot && !current.pos, kind: 'save' }));
  if (current?.pos) saves.push({ ...current.pos, label: current.label, on: true, kind: 'save' });
  const places = S.places.map((p) => ({ ...p, label: p.name, kind: 'place' })), all = saves.concat(places);
  if (!all.length) return '';
  const W = 640, H = 220, pad = 36, xs = all.map((p) => p.x), ys = all.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const k = Math.min((W - 2 * pad) / Math.max(Math.max(...xs) - Math.min(...xs), 1), (H - 2 * pad) / Math.max(Math.max(...ys) - Math.min(...ys), 1), (W - 2 * pad) / 200);
  const X = (x) => W / 2 + (x - cx) * k, Y = (y) => H / 2 - (y - cy) * k;
  const groups = [];
  for (const s of saves) {
    const g = groups.find((q) => Math.hypot(X(q.x) - X(s.x), Y(q.y) - Y(s.y)) < 10);
    if (g) { if (!g.labels.includes(s.label)) g.labels.push(s.label); g.on ||= s.on; } else groups.push({ ...s, labels: [s.label] });
  }
  const bar = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000].find((m) => m * k > 60) || 5000;
  // labels: right and above, then below, then on the left, whichever doesn't cover one already placed
  const taken = [], spot = (x, y, t, below = false) => {
    const w = t.length * 6.4 + 4, tries = [[x + 9, y - 6], [x + 9, y + 15], [x - 9 - w, y - 6], [x - 9 - w, y + 15]];
    if (below) tries.unshift(tries.splice(1, 1)[0]);
    const box = ([lx, ly]) => [lx, ly - 11, lx + w, ly + 3];
    const free = tries.find((c) => { const b = box(c); return b[0] >= 0 && b[2] <= W && !taken.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]); }) || tries[0];
    taken.push(box(free)); return free;
  };
  const ordered = [...groups].sort((a, b) => Number(b.on) - Number(a.on));   // the save on screen gets the best spot
  const dots = ordered.map((p) => { const t = p.labels.join(', '), [lx, ly] = spot(X(p.x), Y(p.y), t);
    return `<g class="sv${p.on ? ' on' : ''}"><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${p.on ? 6 : 4.5}"/><text x="${lx}" y="${ly}">${esc(t)}</text></g>`; })
    .concat(places.map((p) => { const [lx, ly] = spot(X(p.x), Y(p.y), p.label, true);
      return `<g class="pl"><rect x="${X(p.x) - 4}" y="${Y(p.y) - 4}" width="8" height="8" transform="rotate(45 ${X(p.x)} ${Y(p.y)})"/><text x="${lx}" y="${ly}">${esc(p.label)}</text></g>`; })).join('');
  return `<svg class="map" viewBox="0 0 ${W} ${H}" role="img" aria-label="Where each slot was saved, north up"><text x="${W - 26}" y="20">N</text>
    <g class="bar"><line x1="16" y1="${H - 14}" x2="${16 + bar * k}" y2="${H - 14}"/><text x="16" y="${H - 20}">${bar} m</text></g>${dots}</svg>`;
}
function locationPanel(d) {
  const p = d.summary.player;
  if (!p) return '<div class="panel"><h3>Location</h3><p class="muted">This save has no PlayerPed position.</p></div>';
  const at = placeOf(p);
  return `<div class="panel"><h3>Location<small>where you stood when the game saved</small></h3>
    <div class="figs">
      <div class="fig"><span>Place</span><b>${at ? esc(at.name) : '<span class="muted">Unnamed spot</span>'}</b>${at ? `<i>${Math.round(at.d)} m from the named spot</i>` : ''}</div>
      <div class="fig wide"><span>Position x, y, z</span><b>${num(p.x)}, ${num(p.y)}, ${num(p.z)}</b></div>
      <div class="fig"><span>Health</span><b>${num(p.health, 0)}</b><i>max field ${num(p.maxHealth, 0)}</i></div></div>
    <form class="row" id="placeForm" style="margin-top:12px"><input id="placeName" maxlength="60" placeholder="${at ? 'New name for this place' : 'Name this spot, like Safehouse'}" style="width:260px">
      <button type="submit">${at ? 'Rename' : 'Save name'}</button>${at ? '<button type="button" class="quiet" id="placeDel">Forget name</button>' : ''}</form>
    ${mapSvg(d.kind === 'cp' ? { pos: p, label: `#${d.id}` } : { slot: d.slot })}
    <p class="faint" style="margin:8px 0 0">The save stores coordinates, not place names. Saves within ${NEAR} m of a spot you named show its name.</p></div>`;
}
function editPanel(d) {
  const ch = d.summary.characters, r = d.summary.relationship, L = d.summary.limits || { skill: 99, meter: 100, profileLevel: 3 };
  const prof = (cur) => [['keep', `Keep (${cur === null ? '—' : cur.toFixed(1)})`], ['4', 'Professional, +4'], ['-25', 'Hardened, −25'], ['-42', 'Psycho, −42'], ['-100', 'Lowest, −100'], ['custom', 'Custom…']]
    .map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  const lvl = (cur) => `<option value="keep">Keep (${cur ?? '—'})</option>` + [0, 1, 2, 3].filter((n) => n <= L.profileLevel).map((n) => `<option value="${n}">${n}${n === 0 ? ', no hold' : ''}</option>`).join('');
  const who = (k) => {
    const c = ch[k], noWallet = c.wallet === null, maxed = c.skills.every((s) => s.value >= L.skill);
    return `<fieldset class="who"><legend>${esc(c.name)}</legend>
      <div class="row"><label class="row">Wallet <input type="number" id="cash-${k}" min="0" max="20000" step="1" value="${c.wallet ?? ''}" ${noWallet ? `disabled title="${esc(c.name)} has no wallet in this save"` : ''}></label>
        <button type="button" class="small" data-max="${k}" ${noWallet ? 'disabled' : ''}>Max</button>${c.walletEmpty ? '<span class="faint" title="The game removes the cash entry when a character carries nothing. This adds it back to the wallet.">empty: adding cash is experimental</span>' : ''}</div>
      <div class="row"><label class="row">Criminal profile <select id="prof-${k}">${prof(c.profile)}</select></label><input type="number" id="profc-${k}" hidden min="-100" max="4" step="0.1" value="${c.profile ?? ''}"></div>
      <div class="row"><label class="row">Breaking points <select id="lvl-${k}">${lvl(c.profileLevel)}</select></label></div>
      <div class="row"><label class="check"><input type="checkbox" id="skills-${k}" ${maxed ? 'disabled' : ''}> Raise every skill to ${L.skill}</label>
        <label class="check"><input type="checkbox" id="meter-${k}" ${c.meter >= L.meter ? 'disabled' : ''}> Fill the special meter</label></div>
      <details><summary>Set skills one by one</summary><div class="skill-inputs">${c.skills.map((s) => `<label>Skill ${s.slot}<input type="number" data-skill="${k}:${s.slot}" min="${s.value}" max="${L.skill}" step="1" value="${s.value}"></label>`).join('')}</div>
        <p class="faint">Skills only go up, as in save-garage.</p></details></fieldset>`;
  };
  const relBlock = !r ? '' : r.disabled || r.locked
    ? `<fieldset class="who"><legend>Relationship</legend><p class="muted">${r.locked ? 'The story has locked the relationship at this point' : 'The relationship is switched off at this point in the story'} (value ${r.value}).</p>
        <label class="check"><input type="checkbox" id="relForce"> Override (experimental): unlock it, set it to ${r.cap} and level ${L.relForceLevel || 4}</label></fieldset>`
    : `<fieldset class="who"><legend>Relationship</legend><div class="row"><label class="row">Value <input type="number" id="rel" min="${r.lowerCap}" max="${r.cap}" step="1" value="${r.value}"></label>
        <button type="button" class="small" id="relMax">Max</button><span class="faint">${r.lowerCap} to ${r.cap} at this point in the story</span></div>
        <label class="check"><input type="checkbox" id="relForce"> Override (experimental): set ${r.cap} and level ${L.relForceLevel || 4}. The game may reset it on load.</label></fieldset>`;
  const mon = d.summary.money || {};
  const acct = (kind, name, none) => {
    const m = mon[kind];
    if (!m) return `<div class="row"><span class="muted">${name}: ${none}</span></div>`;
    return `<div class="row"><label class="row">${name} <input type="number" id="m-${kind}" min="0" max="${m.max}" step="1" value="${m.value}"></label>
      <button type="button" class="small" data-mmax="${kind}">Max</button><span class="faint">up to ${money(m.max)}${m.experimental ? ', experimental' : ''}${m.tier ? `, BuckMe ${esc(m.tier)}` : ''}</span></div>`;
  };
  const moneyBlock = `<fieldset class="who"><legend>Money</legend>
      ${acct('stash', 'Stash', 'no stash boxes in this save')}
      ${acct('bank', 'Checking', 'no account boxes yet; the game adds them as the story goes on')}
      ${acct('savings', 'Savings', 'nothing saved yet; the game opens it later in the story')}</fieldset>`;
  return `<div class="panel"><h3>Edit this save<small>wallet holds up to $20,000</small></h3>
    <div class="note-box warn" id="gameNote" ${canWrite() ? 'hidden' : ''}>The game is running. Save, quit to the desktop, then apply: the game would overwrite the change.</div>
    <div class="edit-who">${who('jason')}${who('lucia')}${moneyBlock}${relBlock}</div>
    <div class="row" style="margin-top:14px"><button class="primary" id="applyEdit" ${canWrite() ? '' : 'disabled'}>Apply edits…</button>
      <span class="faint">The current save is checkpointed first, so you can always go back.</span></div></div>`;
}
function viewSave() {
  const d = S.detail;
  if (!d) return '<p class="muted">Loading…</p>';
  if (d.error) {
    const empty = /is empty/.test(d.error);
    return `<div class="head"><div><h1>${esc(label(d.slot) || 'Save')}</h1><div class="sub">${esc(d.slot || '')}</div></div></div>
      <div class="note-box ${empty ? '' : 'bad'}">${empty ? 'This slot is empty. To fill it, open a checkpoint in History and restore it into this slot.' : esc(d.error)}</div>`;
  }
  const newest = newestSlot();
  let sub, acts, chips = '';
  if (d.kind === 'slot') {
    const failed = Object.entries(d.checks).filter(([, v]) => !v).map(([k]) => k);
    sub = `${esc(label(d.slot))} (<span class="mono">${d.slot}</span>), saved ${esc(when(d.savedAt))}, ${pct(d.percent)} complete. Version v${d.version} on disk.`;
    chips = failed.length ? `<span class="chip bad-text">Checks failed: ${esc(failed.join(', '))}</span>` : '<span class="chip ok-text" title="Header checksum, integrity tag, padding, sizes and companion file all check out">Verified</span>';
    acts = `<button id="cpNow">Checkpoint now</button><button data-export="slot:${d.slot}">Export…</button>`;
  } else {
    const c = d.cp;
    sub = `Checkpoint #${c.id} of ${esc(label(c.slot))}, saved in game ${esc(when(c.savedAt))}, ${pct(c.percent)} complete.${Math.abs(c.takenAt / 1000 - c.savedAt) > 180 ? ` Copied into the vault ${esc(when(c.takenAt / 1000))}.` : ''}`;
    chips = `${srcChip(c.source)}${c.trashed ? ' <span class="chip bad-text">In the trash</span>' : ''}`;
    acts = `<button class="primary" data-restore="${c.id}" ${canWrite() ? '' : 'disabled title="Quit the game to the desktop first"'}>Restore…</button>
      <button data-cmp="${c.id}">Compare with ${esc(label(c.slot))} now</button><button data-explore="cp:${c.id}">Explore</button><button data-export="cp:${c.id}">Export…</button>
      <button data-note="${c.id}">${c.note ? 'Edit note' : 'Add note'}</button>${c.trashed ? `<button data-untrash="${c.id}">Take out of trash</button>` : `<button class="danger" data-trash="${c.id}">Move to trash</button>`}`;
  }
  const r = d.summary.relationship, ch = d.summary.characters;
  return `<div class="head"><div><h1>${esc(d.title)}</h1><div class="sub">${sub}</div><div class="row" style="margin-top:8px">${chips}</div></div><div class="row">${acts}</div></div>
    ${d.kind === 'cp' && d.cp.note ? `<div class="note-box">${esc(d.cp.note)}</div>` : ''}
    ${d.kind === 'slot' && newest && newest !== d.slot ? `<div class="note-box warn">Continue in the game loads ${esc(label(newest))}, which was saved later. Load this one from the game's Load menu, or restore it as the newest save.</div>` : ''}
    <div class="cols">${charPanel(ch.jason)}${charPanel(ch.lucia)}</div>
    <div class="cols">${locationPanel(d)}<div class="stack">
      ${r ? `<div class="panel"><h3>Relationship<small>Jason and Lucia</small></h3><div class="figs"><div class="fig"><span>Value</span><b>${r.value}</b></div><div class="fig"><span>Range now</span><b>${r.lowerCap} to ${r.cap}</b></div><div class="fig"><span>Level</span><b>${r.level}</b></div><div class="fig"><span>Locked</span><b>${r.locked ? 'Yes' : 'No'}</b></div></div></div>` : ''}
      ${d.kind === 'slot' ? `<div class="panel"><h3>Edit this save</h3><p class="muted" style="margin:0 0 10px">Money, the characters, weapons, the wardrobe, the garage, completion and the world: every change queued, then applied in one go with a checkpoint first.</p><button class="primary" data-go="edit">Open the editor</button></div>` : ''}</div></div>`;
}
document.addEventListener('change', (e) => {
  const m = /^prof-(\w+)$/.exec(e.target.id); if (m) $(`#profc-${m[1]}`).hidden = e.target.value !== 'custom';
});
document.addEventListener('submit', (e) => { if (e.target.id === 'placeForm') { e.preventDefault(); savePlace(false); } });
document.addEventListener('click', (e) => {
  const t = e.target.closest('button'); if (!t) return;
  const d = t.dataset;
  if (d.max) { $(`#cash-${d.max}`).value = 20000; return; }
  if (t.id === 'relMax') { $('#rel').value = S.detail.summary.relationship.cap; return; }
  if (d.mmax) { $(`#m-${d.mmax}`).value = S.detail.summary.money[d.mmax].max; return; }
  if (t.id === 'cpNow') return checkpointNow();
  if (t.id === 'applyEdit') return applyEdit();
  if (t.id === 'placeDel') return savePlace(true);
  if (d.restore) return restoreCp(Number(d.restore));
  if (d.note) return editNote(Number(d.note));
  if (d.trash) return trashCps([Number(d.trash)]);
  if (d.untrash) return untrashCps([Number(d.untrash)]);
  if (d.open) return select({ kind: 'cp', id: Number(d.open) }, 'save');
  if (d.cmp) { const c = S.byId.get(Number(d.cmp)); return startCompare(`cp:${d.cmp}`, `slot:${c.slot}`); }
  if (d.cmpPrev) { const c = S.byId.get(Number(d.cmpPrev)), prev = previousOf(c); return prev ? startCompare(`cp:${prev.id}`, `cp:${c.id}`) : toast('This is the first checkpoint of its slot'); }
  if (d.explore) { S.ex.src = d.explore; S.ex.i = null; S.ex.json = null; S.tab = 'explorer'; setTabs(); return render(); }
  if (d.export) return exportSave(d.export);
});
const previousOf = (c) => S.cps.filter((x) => x.slot === c.slot && !x.trashed && (x.savedAt < c.savedAt || (x.savedAt === c.savedAt && x.id < c.id))).sort((a, b) => b.savedAt - a.savedAt || b.id - a.id)[0];

// ---- saves from other platforms (lib/platforms.mjs, experimental) ----
const PLAT = { ps5: 'PS5', xbox: 'Xbox Series', victory: 'VIctory', whiplash: 'Whiplash', pcport: 'a PC port' };
const PLAT_KIND = { jsav: 'a decrypted PS5 save', asav: 'a save file', slayer: 'a GarlicSaves chives.dat', 'xbox-zip': 'Xbox saves', profile: 'a VIctory export',
  backup: 'a backup of the 7952987A folder', 'ps5-zip': 'a PS5 save folder', files: 'save files' };
const slotName = (s) => (s === 'SARC0015' ? 'Autosave' : /^SARC\d{4}$/.test(s || '') ? `Manual ${Number(s.slice(4)) + 1}` : s || '?');
function platList() {
  const P = S.plat; if (!P) return '';
  const i = P.info, head = `<p style="margin:10px 0 6px"><b>${esc(P.name)}</b>: ${esc(PLAT_KIND[i.kind] || 'not a save SaVIt knows')}${i.platform ? ` from ${esc(PLAT[i.platform] || i.platform)}` : ''}${i.saves.length ? `, ${plural(i.saves.length, 'save', 'saves')}` : ''}.</p>`;
  if (!i.saves.length) return `${head}<p class="bad-text">${esc(i.whyText || 'No GTA VI story saves in it.')}</p>`;
  const rows = i.saves.map((s) => {
    const cp = P.added[s.id], act = cp ? `<button class="small" data-open="${cp}">Open checkpoint #${cp}</button>`
      : s.supported ? `<button class="small primary" data-plat-add="${s.id}">Add to the vault</button>` : `<span class="bad-text">${esc(s.whyText || "Can't be opened")}</span>`;
    return `<tr><td>${esc(slotName(s.slot))} <span class="faint mono">${esc(s.slot || '')}</span></td><td>${esc(s.title || '—')}</td><td>${s.time ? esc(when(s.time)) : '—'}</td><td>${s.percent == null ? '—' : pct(s.percent)}</td><td>${act}</td></tr>`;
  }).join('');
  return `${head}<table class="plat-saves"><thead><tr><th>Slot there</th><th>Title</th><th>Saved</th><th>Complete</th><th></th></tr></thead><tbody>${rows}</tbody></table>`;
}
document.addEventListener('change', (e) => {
  if (e.target.id !== 'platFile' || !e.target.files[0]) return;
  const f = e.target.files[0];
  run('Open', async () => {
    const buf = await f.arrayBuffer(), r = await fetch(`/api/platform/inspect?name=${encodeURIComponent(f.name)}`, { method: 'POST', headers: { 'x-vi': '1', 'content-type': 'application/octet-stream' }, body: buf });
    const info = await r.json(); if (!r.ok) throw new Error(info.error || r.statusText);
    S.plat = { name: f.name, buf, info, added: {} };
    $('#platOut').innerHTML = platList();
  });
});
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-plat-add]'); if (!t || !S.plat) return;
  const P = S.plat, id = Number(t.dataset.platAdd);
  run('Add to the vault', async () => {
    const r = await fetch(`/api/platform/import?name=${encodeURIComponent(P.name)}&id=${id}`, { method: 'POST', headers: { 'x-vi': '1', 'content-type': 'application/octet-stream' }, body: P.buf });
    const j = await r.json(); if (!r.ok) throw new Error(j.error || r.statusText);
    P.added[id] = j.checkpoint.id;
    $('#platOut').innerHTML = platList();
    toast(j.checkpoint.existing ? `Already in the vault as checkpoint #${j.checkpoint.id}` : `Added to the vault as checkpoint #${j.checkpoint.id}${j.made ? ', with a header made for it' : ''}. Restore puts it into a slot.`);
  });
});
// A save written for another platform: made here and downloaded, nothing sent anywhere.
const PLAT_TARGETS = [
  ['ps5', 'PS5, for Garlic Manager', 'The file a PS5 keeps in its save image (SARC0003, or memory.dat for the Autosave), encrypted the way the game writes it, to put in place with Garlic Manager on a jailbroken PS5.'],
  ['ps5-file', 'PS5, decrypted', 'The save itself, for tools that encrypt it for a PS5 again, such as GarlicSaves or Save Garage.'],
  ['xbox', 'Xbox Series', 'The Save Game Data and Save Game Header the Xbox build keeps, in a zip.'],
  ['pc-folder', 'VIctory, Whiplash or another PC port', 'The slot\'s folder with a newer version, in a zip: with the game closed, copy its 7952987A folder into the game\'s data folder.'],
];
function exportSave(src) {
  const slot = src.startsWith('slot:') ? src.slice(5) : S.byId.get(Number(src.slice(3)))?.slot, what = src.startsWith('slot:') ? label(slot) : `checkpoint #${src.slice(3)}`;
  return run('Export', async () => {
    const opts = PLAT_TARGETS.map(([v, t, d], i) => `<label class="folder"><input type="radio" name="to" value="${v}" ${i ? '' : 'checked'}><span><b>${esc(t)}</b><small>${esc(d)}</small></span></label>`).join('');
    const slots = Array.from({ length: 16 }, (_, i) => `SARC${String(i).padStart(4, '0')}`).map((s) => `<option value="${s}" ${s === slot ? 'selected' : ''}>${esc(slotName(s))} (${s})</option>`).join('');
    const v = await ask(`Export ${what} for another platform`, `<p class="muted" style="margin-top:0"><span class="pill-exp">Experimental</span> Made on this computer as a file to download; nothing is sent anywhere. SaVIt hasn't tested these on the platforms themselves: keep a copy of the save it replaces there.</p>${opts}
      <label class="folder"><span><b>The slot it goes to there</b><select name="slot" style="margin-top:4px">${slots}</select></span></label>`, 'Download');
    if (!v) return;
    const r = await fetch(`/api/platform/export?src=${encodeURIComponent(src)}&to=${encodeURIComponent(v.to)}&slot=${encodeURIComponent(v.slot)}`);
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || r.statusText); }
    const name = (/filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '') || [])[1] || 'save', url = URL.createObjectURL(await r.blob());
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast(`Made ${name}`);
  });
}

// ---- actions ----
function checkpointNow() {
  return run('Checkpoint', async () => {
    const v = await ask(`Checkpoint ${label(S.sel.slot)}`, '<p class="muted">Keeps a copy of this slot as it is now. A note also protects the checkpoint from Thin out.</p><input name="note" maxlength="200" placeholder="Note (optional), like before the bank job" style="width:100%">', 'Take checkpoint');
    if (!v) return;
    const c = await api('POST', '/api/checkpoints', { slot: S.sel.slot, note: v.note });
    toast(c.existing ? `This save was already checkpointed as #${c.id}` : `Checkpoint #${c.id} taken`);
  });
}
async function applyEdit() {
  const ch = S.detail.summary.characters, edits = [], lines = [];
  for (const k of ['jason', 'lucia']) {
    const cash = $(`#cash-${k}`).value;
    if (cash !== '' && !$(`#cash-${k}`).disabled && Number(cash) !== ch[k].wallet) { edits.push({ type: 'cash', character: k, amount: Number(cash) }); lines.push(`${ch[k].name}'s wallet: ${money(ch[k].wallet)} to ${money(Number(cash))}`); }
    const p = $(`#prof-${k}`).value;
    if (p !== 'keep') {
      const score = p === 'custom' ? Number($(`#profc-${k}`).value) : Number(p);
      if (score !== ch[k].profile) { edits.push({ type: 'profile', character: k, score }); lines.push(`${ch[k].name}'s criminal profile: ${ch[k].profile} to ${score}`); }
    }
    const lv = $(`#lvl-${k}`).value;
    if (lv !== 'keep' && Number(lv) !== ch[k].profileLevel) { edits.push({ type: 'profileLevel', character: k, level: Number(lv) }); lines.push(`${ch[k].name}'s breaking points: ${ch[k].profileLevel} to ${lv}`); }
    const maxAll = $(`#skills-${k}`).checked, top = S.detail.summary.limits?.skill ?? 99;
    const raised = [];
    for (const s of ch[k].skills) {
      const want = maxAll ? top : Number(document.querySelector(`[data-skill="${k}:${s.slot}"]`).value);
      if (Number.isInteger(want) && want > s.value) { edits.push({ type: 'skill', character: k, slot: s.slot, value: want }); raised.push(`${s.slot} (${s.value} to ${want})`); }
    }
    if (raised.length) lines.push(maxAll ? `${ch[k].name}'s skills: ${raised.length} raised to ${top}` : `${ch[k].name}'s skill${raised.length > 1 ? 's' : ''} ${raised.join(', ')}`);
    if ($(`#meter-${k}`).checked) { const m = S.detail.summary.limits?.meter ?? 100; edits.push({ type: 'meter', character: k, value: m }); lines.push(`${ch[k].name}'s special meter: ${ch[k].meter} to ${m}`); }
  }
  const mon = S.detail.summary.money || {};
  for (const [kind, name] of [['stash', 'Stash'], ['bank', 'Checking'], ['savings', 'Savings']]) {
    const el = $(`#m-${kind}`); if (!el || !mon[kind]) continue;
    const v = Number(el.value);
    if (el.value !== '' && v !== mon[kind].value) { edits.push({ type: kind, amount: v }); lines.push(`${name}: ${money(mon[kind].value)} to ${money(v)}${mon[kind].experimental ? ' (experimental)' : ''}`); }
  }
  const r = S.detail.summary.relationship;
  if (r && $('#relForce')?.checked) { edits.push({ type: 'relationshipForce' }); lines.push(`Relationship override (experimental): ${r.value} to ${r.cap}, level ${r.level} to ${S.detail.summary.limits?.relForceLevel ?? 4}${r.locked ? ', unlocked' : ''}`); }
  else if (r && $('#rel') && Number($('#rel').value) !== r.value) { const v = Number($('#rel').value); edits.push({ type: 'relationship', value: v }); lines.push(`Relationship: ${r.value} to ${v}`); }
  if (!edits.length) return toast('Nothing to change: the values match the save');
  const newest = newestSlot();
  const ok = await ask('Apply these edits?', `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
    <p class="muted">${esc(label(S.sel.slot))} gets a new version on disk. The current one is checkpointed first.</p>
    ${newest !== S.sel.slot ? `<div class="note-box warn">Continue loads ${esc(label(newest))}, not this slot: load this save from the game's Load menu.</div>` : ''}`, 'Apply edits');
  if (!ok) return;
  await run('Edit', async () => {
    const r = await api('POST', '/api/edit', { slot: S.sel.slot, edits });
    toast(r.unchanged ? 'No change needed' : `Edits applied as v${r.version}. Checkpoint #${r.before} has the save from before.`);
    await loadSlots(); await loadDetail(); render();
  });
}
async function restoreCp(id) {
  const c = S.byId.get(id) || S.detail?.cp; if (!c) return;
  const opts = S.slots.map((s) => `<option value="${s.slot}" ${s.slot === c.slot ? 'selected' : ''}>${esc(s.label)}${s.exists ? `, now ${esc(s.title)}` : ', empty'}</option>`).join('');
  const v = await ask(`Restore checkpoint #${id}`, `<p><b>${esc(c.title)}</b>, saved in game ${esc(when(c.savedAt))}</p>
    <label class="row">Into <select name="target">${opts}</select></label>
    <label class="row" style="margin-top:10px"><input type="checkbox" name="makeNewest" checked> Make it the newest save, so Continue loads it</label>
    <p class="muted">The slot's current save is checkpointed first. Restoring into another slot, or as the newest, updates the save's header (slot, time) and seals it again. The game data is copied exactly.</p>`, 'Restore');
  if (!v) return;
  await run('Restore', async () => {
    const r = await api('POST', '/api/restore', { id, target: v.target, makeNewest: v.makeNewest });
    toast(`Restored into ${label(r.slot)} as v${r.version}${r.before ? `. What was there is checkpoint #${r.before}.` : ''}`);
    await loadSlots(); select({ kind: 'slot', slot: r.slot }, 'save');
  });
}
async function editNote(id) {
  const c = S.byId.get(id); if (!c) return;
  const v = await ask(`Note for #${id}`, `<p class="muted">A note also protects an auto checkpoint from Thin out.</p><input name="note" maxlength="200" value="${esc(c.note)}" style="width:100%">`, 'Save note');
  if (!v) return;
  await run('Note', async () => { await api('PUT', '/api/checkpoints', { id, note: v.note }); toast(v.note ? 'Note saved' : 'Note removed'); });
}
function trashCps(ids) {
  return run('Trash', async () => {
    await api('POST', '/api/trash', { ids });
    toast(ids.length === 1 ? `Moved #${ids[0]} to the trash` : `Moved ${ids.length} checkpoints to the trash`, { undo: () => untrashCps(ids) });
    if (S.sel?.kind === 'cp' && ids.includes(S.sel.id)) await loadDetail();
  });
}
function untrashCps(ids) { return run('Trash', async () => { await api('POST', '/api/untrash', { ids }); toast('Taken out of the trash'); if (S.sel?.kind === 'cp') await loadDetail(); }); }
function thinOut() {
  return run('Thin out', async () => {
    const autos = S.cps.filter((c) => c.source === 'auto' && !c.note && !c.trashed).length;
    const v = await ask('Thin out auto checkpoints', `<p class="muted">You have ${autos.toLocaleString()} auto checkpoints without a note. They are small (a few KB each), so this is only for tidying up.</p>
      <label class="row">Keep the newest <input name="keep" type="number" min="1" max="100000" value="200" style="width:96px"> of each slot</label>
      <p class="muted">The rest go to the trash, where you can take them back out. Checkpoints you took, edits, restores, imports and anything with a note are never touched.</p>`, 'Move to trash');
    if (!v) return;
    const r = await api('POST', '/api/thin', { keep: Number(v.keep) });
    toast(r.trashed ? `Moved ${r.trashed} auto checkpoints to the trash` : 'Nothing to move');
  });
}
function emptyTrash() {
  return run('Empty trash', async () => {
    const n = S.cps.filter((c) => c.trashed).length;
    if (!n) return toast('The trash is empty');
    const v = await ask('Empty the trash?', `<p>This permanently deletes ${n.toLocaleString()} checkpoint${n === 1 ? '' : 's'} and the data only they use. It can't be undone.</p>`, `Delete ${n} for good`, true);
    if (!v) return;
    const r = await api('POST', '/api/empty-trash');
    toast(`Deleted ${r.deleted} checkpoints. The vault is ${mb(r.vault.fileBytes)} now.`);
  });
}
async function savePlace(remove) {
  const p = S.detail?.summary?.player; if (!p) return;
  const at = placeOf(p), name = $('#placeName')?.value.trim();
  if (!remove && !name) return toast('Type a name first');
  const list = S.places.filter((x) => !(at && x.name === at.name && x.x === at.x && x.y === at.y));
  if (!remove) list.push(at ? { name, x: at.x, y: at.y, z: at.z } : { name, x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, z: Math.round(p.z * 10) / 10 });
  await run('Places', async () => { S.places = await api('PUT', '/api/places', { places: list }); renderSlots(); render(); toast(remove ? 'Name removed' : `Saved the name ${name}`); });
}

// ---- history (virtual list, grouped by play session) ----
function histRows() {
  if (S.hist.rows) return S.hist.rows;
  const h = S.hist, q = h.q.toLowerCase(), group = GROUPS[h.group];
  const list = S.cps.filter((c) => c.trashed === h.trash && (!h.slot || c.slot === h.slot) && (!group || group.includes(c.source))
    && (!q || `#${c.id} ${c.title} ${c.note} ${label(c.slot)} ${where(c.summary?.pos)}`.toLowerCase().includes(q)));
  const rows = []; let sess = null;
  for (const c of list) {                                     // newest first
    if (!sess || sess.start - c.savedAt > GAP) { sess = { type: 's', start: c.savedAt, end: c.savedAt, n: 0, pmin: Infinity, pmax: -Infinity }; rows.push(sess); }
    sess.start = c.savedAt; sess.n++; sess.pmin = Math.min(sess.pmin, c.percent ?? Infinity); sess.pmax = Math.max(sess.pmax, c.percent ?? -Infinity);
    rows.push({ type: 'c', c });
  }
  return (S.hist.rows = rows);
}
function viewHistory() {
  const h = S.hist, trashN = S.cps.filter((c) => c.trashed).length;
  const seg = Object.entries({ all: 'All', auto: 'Auto', manual: 'Yours', edits: 'Edits', restores: 'Restores', import: 'Imported' })
    .map(([k, t]) => `<button data-group="${k}" aria-pressed="${h.group === k}">${t}</button>`).join('');
  return `<div class="hist">
    <div class="hist-bar">
      <input type="search" id="hq" placeholder="Search titles, notes, places, #id" value="${esc(h.q)}" aria-label="Search checkpoints">
      <select id="hslot" aria-label="Slot"><option value="">All slots</option>${S.slots.map((s) => `<option value="${s.slot}" ${h.slot === s.slot ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select>
      <div class="seg" id="hgroup" role="group" aria-label="Kind">${seg}</div>
      <span class="grow"></span>
      <button id="hTrash" class="quiet" aria-pressed="${h.trash}">${h.trash ? 'Back to checkpoints' : `Trash (${trashN})`}</button>
      ${h.trash ? '<button class="danger" id="hEmpty">Empty trash…</button>' : '<button class="quiet" id="hThin">Thin out…</button>'}
    </div>
    <div class="vlist" id="vlist" tabindex="0" aria-label="Checkpoints, newest first. Arrow keys move, Enter opens."><div class="pad" id="vpad"></div></div>
  </div><aside class="side" id="side"></aside>`;
}
function bindHistory() {
  const h = S.hist, reset = () => { h.rows = null; $('#vlist').scrollTop = 0; paintRows(); paintSide(); };
  $('#hq').addEventListener('input', debounce((e) => { h.q = e.target.value; reset(); }, 120));
  $('#hslot').onchange = (e) => { h.slot = e.target.value; reset(); };
  $('#hgroup').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; h.group = b.dataset.group; document.querySelectorAll('#hgroup button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); reset(); };
  $('#hTrash').onclick = () => { h.trash = !h.trash; h.rows = null; h.focus = null; render(); };
  $('#hThin')?.addEventListener('click', thinOut);
  $('#hEmpty')?.addEventListener('click', emptyTrash);
  const vl = $('#vlist');
  vl.addEventListener('scroll', () => requestAnimationFrame(paintRows));
  vl.addEventListener('click', (e) => { const r = e.target.closest('.vrow'); if (r) focusRow(Number(r.dataset.id)); });
  vl.addEventListener('dblclick', (e) => { const r = e.target.closest('.vrow'); if (r) select({ kind: 'cp', id: Number(r.dataset.id) }, 'save'); });
  vl.addEventListener('keydown', (e) => {
    const cs = histRows().filter((r) => r.type === 'c'), i = cs.findIndex((r) => r.c.id === h.focus);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = cs[Math.max(0, Math.min(cs.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]; if (n) focusRow(n.c.id, true); }
    if (e.key === 'Enter' && h.focus) select({ kind: 'cp', id: h.focus }, 'save');
    if (e.key === 'Delete' && h.focus) (h.trash ? untrashCps : trashCps)([h.focus]);
  });
  if (!h.focus) { const first = histRows().find((r) => r.type === 'c'); if (first) h.focus = first.c.id; }
  paintRows(); paintSide();
}
function paintRows() {
  const vl = $('#vlist'), pad = $('#vpad'); if (!vl || !pad) return;
  const rows = histRows();
  pad.style.height = `${rows.length * ROW}px`;
  if (!rows.length) {
    pad.innerHTML = `<div class="empty-note">${S.hist.trash ? 'The trash is empty.' : S.cps.length ? 'No checkpoints match. Clear the search or pick All.' : 'No checkpoints yet. Leave this app running while you play and every save the game writes shows up here, newest first.'}</div>`;
    return;
  }
  const from = Math.max(0, Math.floor(vl.scrollTop / ROW) - 10), to = Math.min(rows.length, Math.ceil((vl.scrollTop + vl.clientHeight) / ROW) + 10);
  let html = '';
  for (let i = from; i < to; i++) {
    const r = rows[i], top = i * ROW;
    if (r.type === 's') {
      const span = r.pmin === Infinity ? '' : r.pmin === r.pmax ? `, ${pct(r.pmax)} complete` : `, ${pct(r.pmin)} to ${pct(r.pmax)} complete`;
      html += `<div class="vsess" style="top:${top}px"><b>${esc(day(r.start))}</b><span>${tm(r.start)} to ${tm(r.end)}, ${r.n} save${r.n === 1 ? '' : 's'}${span}</span></div>`;
      continue;
    }
    const c = r.c, j = c.summary?.jason || {};
    html += `<div class="vrow${c.id === S.hist.focus ? ' on' : ''}${c.trashed ? ' trashed' : ''}" style="top:${top}px;--src:${c.source === 'auto' ? 'transparent' : TICK[c.source] || 'transparent'}" data-id="${c.id}">
      <span class="t">${tm(c.savedAt)}</span><span class="slotc muted">${esc(label(c.slot))}</span><span class="ti">${esc(c.title)}</span>
      <span class="where">${esc(where(c.summary?.pos))}</span><span class="cash">${money(j.cash)}</span><span class="pct">${pct(c.percent)}</span>
      <span class="src">${srcChip(c.source)}</span><span class="nt" title="${esc(c.note)}">${c.note ? '✎' : ''}</span></div>`;
  }
  pad.innerHTML = html;
}
function focusRow(id, scroll) {
  S.hist.focus = id;
  if (scroll) {
    const i = histRows().findIndex((r) => r.type === 'c' && r.c.id === id), vl = $('#vlist');
    if (i < 0) { S.hist.q = ''; S.hist.slot = ''; S.hist.group = 'all'; S.hist.trash = !!S.byId.get(id)?.trashed; S.hist.rows = null; render(); return focusRow(id, true); }
    if (vl && (i * ROW < vl.scrollTop || (i + 1) * ROW > vl.scrollTop + vl.clientHeight)) vl.scrollTop = i * ROW - vl.clientHeight / 2;
  }
  paintRows(); paintSide(); drawStrip();
}
function paintSide() {
  const side = $('#side'); if (!side) return;
  const c = S.byId.get(S.hist.focus);
  if (!c) { side.innerHTML = '<p class="muted">Pick a checkpoint to see what it holds and restore it.</p>'; return; }
  const s = c.summary || {}, j = s.jason || {}, l = s.lucia || {}, prev = previousOf(c);
  side.innerHTML = `<h2>${esc(c.title)}</h2>
    <p class="muted" style="margin:4px 0 8px">#${c.id}, ${esc(label(c.slot))}, saved in game ${esc(when(c.savedAt))}</p>
    <div class="row">${srcChip(c.source)}<span class="faint" title="How the vault stores it">${c.kind === 'delta' ? 'Stored as a small change' : c.kind === 'keyframe' ? 'Stored in full (a keyframe)' : 'Stored as the original file'}</span></div>
    ${c.note ? `<div class="note-box">${esc(c.note)}</div>` : ''}
    <div class="acts">
      ${c.trashed ? `<button class="primary" data-untrash="${c.id}">Take out of trash</button>` : `<button class="primary" data-restore="${c.id}" ${canWrite() ? '' : 'disabled title="Quit the game to the desktop first"'}>Restore…</button>`}
      <button data-open="${c.id}">Open</button><button data-cmp-prev="${c.id}" ${prev ? '' : 'disabled'}>What changed</button>
      <button data-explore="cp:${c.id}">Explore</button><button data-export="cp:${c.id}">Export…</button><button data-note="${c.id}">${c.note ? 'Edit note' : 'Add note'}</button>
      ${c.trashed ? '' : `<button class="danger" data-trash="${c.id}">Trash</button>`}</div>
    <div class="figs" style="margin-top:6px">
      <div class="fig money"><span>Jason's wallet</span><b>${money(j.cash)}</b></div><div class="fig money"><span>Lucia's wallet</span><b>${money(l.cash)}</b></div>
      <div class="fig"><span>Complete</span><b>${pct(c.percent)}</b></div><div class="fig"><span>Jason's profile</span><b>${j.profile == null ? '—' : num(j.profile)}</b></div>
      <div class="fig"><span>Place</span><b>${esc(where(s.pos) || '—')}</b></div><div class="fig"><span>Health</span><b>${num(s.pos?.health, 0)}</b></div></div>
    <p class="faint" style="margin-top:14px">Double-click a row or press Enter to open it in full. Delete moves it to the trash.</p>`;
}

// ---- explorer ----
function sourceOptions(sel) {
  const cur = S.slots.filter((s) => s.exists).map((s) => `<option value="slot:${s.slot}" ${sel === `slot:${s.slot}` ? 'selected' : ''}>${esc(s.label)} as it is now: ${esc(s.title)}</option>`);
  const recent = S.cps.filter((c) => !c.trashed).slice(0, 300);
  const pick = /^cp:(\d+)$/.exec(sel || ''); if (pick && !recent.some((c) => c.id === Number(pick[1])) && S.byId.get(Number(pick[1]))) recent.unshift(S.byId.get(Number(pick[1])));
  const cps = recent.map((c) => `<option value="cp:${c.id}" ${sel === `cp:${c.id}` ? 'selected' : ''}>#${c.id} ${esc(label(c.slot))}, ${esc(when(c.savedAt))}: ${esc(c.title)}</option>`);
  return `<optgroup label="Slots">${cur.join('')}</optgroup>${cps.length ? `<optgroup label="Checkpoints, newest first">${cps.join('')}</optgroup>` : ''}`;
}
async function viewExplorer() {
  if (!S.ex.src) S.ex.src = S.sel?.kind === 'cp' ? `cp:${S.sel.id}` : `slot:${S.sel?.slot}`;
  try { S.ex.sections = await api('GET', `/api/sections?src=${encodeURIComponent(S.ex.src)}`); } catch (e) { return `<div class="note-box bad">${esc(e.message)}</div>`; }
  const list = [`<div class="sec ${S.ex.i === 'stats' ? 'on' : ''}" data-sec="stats"><span class="nm">Stats table</span><span class="faint">named</span></div>`]
    .concat(S.ex.sections.map((s) => `<div class="sec ${S.ex.i === s.i ? 'on' : ''}" data-sec="${s.i}"><span>${s.id}${SEC_NAMES[s.id] || nameOf(s.id) ? ` <span class="nm">${esc(SEC_NAMES[s.id] || nameOf(s.id))}</span>` : ''}</span><span class="faint">${(s.len / 1024).toFixed(1)}k</span></div>`));
  return `<div class="head"><div><h1>Explorer</h1><div class="sub">Everything in a save, section by section. Keys show a name when a guess in the names list matches their hash.</div></div></div>
    <div class="row"><select id="exSrc" style="max-width:560px" aria-label="Save to explore">${sourceOptions(S.ex.src)}</select>
      <input type="search" id="exQ" placeholder="Search keys, names and values" value="${esc(S.ex.q)}" style="width:260px"><button id="exGo">Search</button></div>
    <div class="explorer"><div class="panel seclist">${list.join('')}</div><div class="panel" id="exBody"><p class="muted">Pick a section on the left.</p></div></div>
    <details class="panel" style="margin-top:14px"><summary>Names list: ${Object.keys(S.names).length.toLocaleString()} hashes resolve (${S.bundledNames} bundled names plus yours)</summary>
      <p class="muted">Add guesses, one per line. Field names are hashed exactly as written; names used as values (items, stats, people) are hashed in lower case. Both are tried.</p>
      <textarea id="namesText" aria-label="Your names">${esc(S.namesText)}</textarea><div class="row" style="margin-top:8px"><button id="namesSave" class="primary">Save names</button></div></details>`;
}
function bindExplorer() {
  const src = $('#exSrc'); if (!src) return;
  src.onchange = () => { S.ex.src = src.value; S.ex.i = null; S.ex.json = null; render(); };
  document.querySelectorAll('.sec').forEach((el) => { el.onclick = () => openSection(el.dataset.sec === 'stats' ? 'stats' : Number(el.dataset.sec)); });
  $('#exGo').onclick = () => { S.ex.q = $('#exQ').value.trim(); showSection(); };
  $('#exQ').onkeydown = (e) => { if (e.key === 'Enter') $('#exGo').click(); };
  $('#namesSave').onclick = () => run('Names', async () => { const r = await api('PUT', '/api/names', { text: $('#namesText').value }); S.names = r.map; S.namesText = $('#namesText').value; toast(`${Object.keys(r.map).length.toLocaleString()} hashes resolve`); render(); });
  if (S.ex.i !== null) showSection();
}
async function openSection(i) {
  S.ex.i = i; document.querySelectorAll('.sec').forEach((el) => el.classList.toggle('on', String(el.dataset.sec) === String(i)));
  $('#exBody').innerHTML = '<p class="muted">Loading…</p>';
  await run('Section', async () => {
    if (i === 'stats') S.ex.stats = await api('GET', `/api/stats?src=${encodeURIComponent(S.ex.src)}`);
    else { const r = await api('GET', `/api/section?src=${encodeURIComponent(S.ex.src)}&i=${i}`); S.ex.json = unwrap(parseBig(r.text)); }
  });
  showSection();
}
// A section is {"$0x7a47cb05":{"$0x<id>":{ ...fields }}}: show its fields.
function unwrap(o) { for (let i = 0; i < 2 && o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length === 1; i++) o = Object.values(o)[0]; return o; }
function showSection() {
  const body = $('#exBody'); if (!body || S.ex.i === null) return;
  const q = S.ex.q.toLowerCase();
  if (S.ex.i === 'stats') {
    const rows = (S.ex.stats || []).map((r, k) => ({ ...r, k, name: r.hash ? nameOf(r.hash) : null }))
      .filter((r) => !q || (r.name || '').includes(q) || String(r.value) === q || (r.hash || '').includes(q));
    body.innerHTML = `<p class="muted" style="margin:0 0 6px">${rows.length.toLocaleString()} rows${rows.length > 1000 ? ', the first 1,000 shown' : ''}</p>
      <div class="tree"><table><tr><th>Row</th><th>Stat</th><th>Owner</th><th>Value</th></tr>${rows.slice(0, 1000).map((r) => `<tr><td class="faint">${r.k}</td><td>${r.name ? `<span class="k known">${esc(r.name)}</span>` : `<span class="k">${r.hash ?? r.base}</span>`}</td><td>${OWNER[r.owner] || r.owner}</td><td class="v-num">${r.value}</td></tr>`).join('')}</table></div>`;
    return;
  }
  const root = S.ex.json;
  if (q) {
    const hits = [];
    const walk = (v, p) => {
      if (hits.length >= 300) return;
      if (v && typeof v === 'object') {
        for (const [k, x] of Object.entries(v)) {
          const key = Array.isArray(v) ? Number(k) : k, kn = (/^\$(0x[0-9a-f]{8})$/.test(k) ? (nameOf(k.slice(1)) || '') : '').toLowerCase();
          if (k.toLowerCase().includes(q) || kn.includes(q)) hits.push([[...p, key], x]);
          walk(x, [...p, key]);
        }
        return;
      }
      const vn = typeof v === 'number' ? (nameOf('0x' + (v >>> 0).toString(16).padStart(8, '0')) || '') : typeof v === 'string' ? (nameOf(v) || '') : '';
      if (String(v).toLowerCase() === q || (typeof v === 'string' && v.toLowerCase().includes(q)) || vn.toLowerCase().includes(q)) hits.push([p, v]);
    };
    walk(root, []);
    body.innerHTML = `<p class="muted" style="margin:0 0 6px">${hits.length}${hits.length >= 300 ? '+' : ''} matches for “${esc(S.ex.q)}”</p><div class="tree">`
      + hits.map(([p, v]) => `<div class="leaf" style="margin-left:0"><span class="muted">${esc(pathText(p))}</span> = ${typeof v === 'object' && v ? `<span class="muted">${Array.isArray(v) ? `[${v.length}]` : '{…}'}</span>` : valHtml(v)}</div>`).join('') + '</div>';
    return;
  }
  body.innerHTML = `<div class="tree" id="tree">${children(root, [])}</div>`;
  $('#tree').addEventListener('toggle', (e) => {
    const d = e.target; if (!d.open || d.dataset.done) return;
    d.dataset.done = '1';
    const p = JSON.parse(d.dataset.path), [a, b] = d.dataset.range ? JSON.parse(d.dataset.range) : [null, null];
    d.insertAdjacentHTML('beforeend', children(p.reduce((o, k) => o[k], S.ex.json), p, a, b));
  }, true);
}
function children(v, path, from = null, to = null) {
  const entries = Array.isArray(v) ? v.map((x, i) => [i, x]) : Object.entries(v);
  if (Array.isArray(v) && from === null && v.length > 100) {
    let out = ''; for (let a = 0; a < v.length; a += 100) { const b = Math.min(v.length, a + 100); out += `<details data-path='${esc(JSON.stringify(path))}' data-range='[${a},${b}]'><summary class="muted">[${a}…${b - 1}]</summary></details>`; }
    return out;
  }
  return entries.slice(from ?? 0, to ?? entries.length).map(([k, x]) => {
    const kh = typeof k === 'number' ? `<span class="muted">[${k}]</span>` : keyHtml(k);
    if (x && typeof x === 'object') {
      const typed = !Array.isArray(x) && x.$content && Array.isArray(x.$data) ? ` <span class="muted">${esc(x.$content)}[${x.$data.length}]</span>` : '';
      return `<details data-path='${esc(JSON.stringify([...path, k]))}'><summary>${kh} <span class="muted">${Array.isArray(x) ? `[${x.length}]` : `{${Object.keys(x).length}}`}</span>${typed}</summary></details>`;
    }
    return `<div class="leaf">${kh}: ${valHtml(x)}</div>`;
  }).join('');
}

// ---- compare ----
function startCompare(a, b) { S.cmp = { ...S.cmp, a, b, res: null, statsB: null }; S.tab = 'compare'; setTabs(); render().then(() => $('#cmpGo')?.click()); }
function viewCompare() {
  if (!S.cmp.b) S.cmp.b = S.sel?.kind === 'cp' ? `cp:${S.sel.id}` : `slot:${S.sel?.slot}`;
  if (!S.cmp.a) { const c = S.cps.find((x) => !x.trashed && `cp:${x.id}` !== S.cmp.b); S.cmp.a = c ? `cp:${c.id}` : S.cmp.b; }
  const res = S.cmp.res, q = S.cmp.q.toLowerCase();
  let body = '<p class="muted">Pick two saves and compare them. To find where something lives: take a checkpoint, do one thing in the game, save, and compare the two.</p>';
  if (res) {
    const blocks = res.sections.map((s) => {
      const nm = SEC_NAMES[s.id] || nameOf(s.id) || '';
      if (s.onlyIn) return `<div class="panel" style="margin-top:10px"><b class="mono">${s.id}</b> ${esc(nm)} <span class="muted">only in ${s.onlyIn.toUpperCase()}</span></div>`;
      const rows = s.changes.map((c) => {
        let ann = '';
        if (s.id === '0x0635cbd9' && S.cmp.statsB && typeof c.path[c.path.length - 1] === 'number' && c.path.includes('$0x450ce2f0')) {
          const r = S.cmp.statsB[c.path[c.path.length - 1]]; if (r) ann = `${nameOf(r.hash) || r.hash} (${OWNER[r.owner] || r.owner})`;
        }
        const p = pathText(c.path);
        if (q && !(p.toLowerCase().includes(q) || ann.toLowerCase().includes(q) || String(c.a).includes(q) || String(c.b).includes(q))) return '';
        const show = (x) => (x === undefined ? '<span class="muted">—</span>' : x && typeof x === 'object' ? esc(JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? `${v}` : v)).slice(0, 120)) : valHtml(x));
        return `<tr><td class="path">${esc(p)}${ann ? ` <span class="ann">${esc(ann)}</span>` : ''}</td><td class="a">${show(c.a)}</td><td class="b">${show(c.b)}</td></tr>`;
      }).join('');
      return rows ? `<div class="panel" style="margin-top:10px;padding:10px 0 0"><div style="padding:0 14px 6px"><b class="mono">${s.id}</b> <span class="k known">${esc(nm)}</span> <span class="muted">${plural(s.changes.length, 'change', 'changes')}</span></div><table class="diff"><colgroup><col><col class="v"><col class="v"></colgroup><tr><th>Path</th><th>A</th><th>B</th></tr>${rows}</table></div>` : '';
    }).join('');
    body = `<p class="muted diff-head">${res.total.toLocaleString()} differences in ${res.sections.length} sections${res.truncated ? ' (stopped at 20,000)' : ''}</p>${blocks || '<p class="muted">The game data is identical.</p>'}`;
  }
  return `<div class="head"><div><h1>Compare</h1><div class="sub">What changed between two saves, field by field. Stats are named where the names list knows them.</div></div></div>
    <div class="row"><label class="row pick"><b>A</b><select id="cmpA" aria-label="Save A">${sourceOptions(S.cmp.a)}</select></label><label class="row pick"><b>B</b><select id="cmpB" aria-label="Save B">${sourceOptions(S.cmp.b)}</select></label>
      <button id="cmpGo" class="primary">Compare</button><input type="search" id="cmpQ" placeholder="Filter the results" value="${esc(S.cmp.q)}" style="width:200px"></div>
    <div class="diff">${body}</div>`;
}
function bindCompare() {
  const a = $('#cmpA'), b = $('#cmpB'); if (!a) return;
  a.onchange = () => { S.cmp.a = a.value; }; b.onchange = () => { S.cmp.b = b.value; };
  $('#cmpQ').onkeydown = (e) => { if (e.key === 'Enter') { S.cmp.q = $('#cmpQ').value; render(); } };
  $('#cmpGo').onclick = () => run('Compare', async () => {
    S.cmp.a = a.value; S.cmp.b = b.value; S.cmp.q = $('#cmpQ').value;
    $('#cmpGo').textContent = 'Comparing…';
    const [res, stats] = await Promise.all([api('GET', `/api/diff?a=${encodeURIComponent(S.cmp.a)}&b=${encodeURIComponent(S.cmp.b)}`), api('GET', `/api/stats?src=${encodeURIComponent(S.cmp.b)}`)]);
    S.cmp.res = res; S.cmp.statsB = stats; render();
  });
}

// ---- settings ----
function viewSettings() {
  const s = S.status; if (!s) return '<p class="muted">Loading…</p>';
  const v = s.vault, saved = v.originalBytes ? Math.round(100 - (100 * v.fileBytes) / v.originalBytes) : 0;
  const folders = s.saveFolders.map((f) => `<label class="folder"><input type="radio" name="savesDir" value="${esc(f.dir)}" ${f.dir.toLowerCase() === s.savesDir.toLowerCase() ? 'checked' : ''}>
      <span><b>${esc(f.app)}</b><small>${esc(f.dir)}</small><small>${f.slots} slots, last saved ${esc(when(f.lastSaved / 1000))}</small></span></label>`).join('');
  const other = !s.saveFolders.some((f) => f.dir.toLowerCase() === s.savesDir.toLowerCase());
  return `<div class="settings">
    <div class="head"><div><h1>Settings</h1><div class="sub">Version ${esc(s.version)}. Your vault and settings are in <span class="mono">${esc(s.dataDir)}</span>.</div></div></div>
    <div class="panel"><h3>Capture</h3>
      <p>larp keeps only the newest version of each slot: when the game writes a new autosave, the one before it is deleted. This app copies every version into the vault as soon as it appears, so it has to be running while you play.</p>
      <label class="switch"><input type="checkbox" id="autostart" ${s.autostart ? 'checked' : ''}><span><b>Start when I sign in to Windows</b><br><span class="muted">Runs without a window and keeps every save. Uses a shortcut in your Startup folder; turn this off to remove it.</span></span></label>
      <p style="margin-top:12px">${s.background ? 'Running in the background now.' : 'Running in a server window now: saves made after you close it are not kept.'}</p>
      <div class="row"><button id="quitApp" class="danger">Stop the app</button></div></div>
    <div class="panel"><h3>Saves folder</h3>
      <p>Where the game keeps its saves. The most recently used folder is picked automatically.</p>
      <form id="savesForm">${folders || '<p class="muted">No game save folders found under %LOCALAPPDATA%.</p>'}
        <label class="folder"><input type="radio" name="savesDir" value="__other" ${other ? 'checked' : ''}><span><b>Another folder</b><input id="otherDir" style="width:520px;margin-top:4px" value="${other ? esc(s.savesDir) : ''}" placeholder="C:\\path\\to\\saves"></span></label>
        <div class="row" style="margin-top:8px"><button type="submit" class="primary">Use this folder</button><button type="button" id="rescan">Look for folders again</button></div></form></div>
    <div class="panel"><h3>Vault</h3>
      <div class="figs">
        <div class="fig"><span>Checkpoints</span><b>${(v.checkpoints - v.trashed).toLocaleString()}</b>${v.trashed ? `<i>and ${v.trashed} in the trash</i>` : ''}</div>
        <div class="fig money"><span>Vault size</span><b>${mb(v.fileBytes)}</b></div>
        <div class="fig"><span>As game files</span><b>${mb(v.originalBytes)}</b><i>${saved > 0 ? `${saved}% smaller in the vault` : ''}</i></div>
        <div class="fig"><span>Stored as changes</span><b>${(v.blobs.delta?.count || 0).toLocaleString()}</b><i>${plural(v.blobs.keyframe?.count || 0, 'full copy', 'full copies')}${v.blobs.file?.count ? `, ${plural(v.blobs.file.count, 'original file', 'original files')}` : ''}</i></div></div>
      <p style="margin-top:12px">Each checkpoint keeps the save's data compressed against a recent full copy, and restores the game's file byte for byte. The file is <span class="mono">${esc(v.file)}</span>.</p>
      <div class="row"><button id="sThin">Thin out…</button><button class="danger" id="sEmpty">Empty trash…</button></div></div>
    <div class="panel"><h3>Import saves</h3>
      <p>Adds every story save under a folder: old backups, another loader's saves, or loose files. Saves already in the vault are skipped.</p>
      <form class="row" id="importForm"><input id="importDir" style="width:520px" placeholder="C:\\path\\to\\backups"><button type="submit" class="primary">Import</button></form></div>
    <div class="panel" id="platPanel"><h3>Saves from other platforms <span class="pill-exp" title="Save Garage marks it experimental, and SaVIt hasn't tested it on those platforms: keep the original">Experimental</span></h3>
      <p>Open a save from a PS5, an Xbox, VIctory, Whiplash or another PC port: a decrypted PS5 save (SARC0003, memory.dat), a PS5 save file from Garlic Manager, a GarlicSaves chives.dat, an Xbox Save Game Data or a cloud-save download, or a VIctory export or 7952987A backup, zipped or not. Its saves go into the vault as checkpoints, and Restore puts one into any slot. To send a save the other way, use Export… on a slot or a checkpoint.</p>
      <p class="muted">The file is read by SaVIt on this computer and goes nowhere else.</p>
      <div class="row"><input type="file" id="platFile" aria-label="A save file or zip from another platform"></div>
      <div id="platOut">${platList()}</div></div>
    <div class="panel"><h3>3D views</h3>
      <p>Adds View in 3D to the cars in the Garage and the garments in the Wardrobe, with Save Garage's models of them: turn them around, try the game's paints on a car. NotHGM exports the models from the game's files and hosts them at savegarage.dev; SaVIt doesn't include them. A 3D view is a preview and never changes the save.</p>
      <label class="switch"><input type="checkbox" id="models3d" ${s.models3d?.on ? 'checked' : ''}><span><b>Load 3D models from savegarage.dev</b><br><span class="muted">Off: SaVIt asks no other server for anything. On: when you open the Garage or the Wardrobe, the page downloads the list of models from savegarage.dev (about 23 MB), and a model when you open a 3D view. The requests carry nothing about you or your saves, and the models stay in the browser's cache only.</span></span></label></div>
    <div class="panel"><h3>About</h3>
      <p>SaVIt ${esc(s.version)}. Based on Save Garage by NotHGM (<a href="https://github.com/NotHGM/save-garage" target="_blank" rel="noopener">https://github.com/NotHGM/save-garage</a>): a modified version, not made or supported by NotHGM.</p>
      <div class="row"><button data-go="credits">Credits</button><a href="https://github.com/matthax/SaVIt" target="_blank" rel="noopener">github.com/matthax/SaVIt</a></div></div>
  </div>`;
}
// the 3D switch: the page's policy names savegarage.dev only while it is on, so the page loads again to take it up
document.addEventListener('change', (e) => {
  if (e.target.id !== 'models3d') return;
  const on = e.target.checked;
  run('3D views', async () => {
    S.status = await api('PUT', '/api/settings', { models3d: { on } });
    toast(on ? '3D views are on' : '3D views are off: SaVIt asks no other server for anything');
    setTimeout(() => location.reload(), 600);
  }).finally(() => { if (S.status) e.target.checked = !!S.status.models3d?.on; });
});
document.addEventListener('change', (e) => {
  if (e.target.id !== 'autostart') return;
  const on = e.target.checked;
  run('Start at sign-in', async () => { S.status = await api('PUT', '/api/settings', { autostart: on }); renderTop(); toast(on ? 'It will start when you sign in to Windows' : 'It won\'t start at sign-in any more'); })
    .finally(() => { if (S.status) e.target.checked = S.status.autostart; });
});
document.addEventListener('submit', (e) => {
  if (e.target.id === 'savesForm') {
    e.preventDefault();
    const pickd = new FormData(e.target).get('savesDir'), dir = pickd === '__other' ? $('#otherDir').value.trim() : pickd;
    run('Saves folder', async () => { S.status = await api('PUT', '/api/settings', { savesDir: dir }); S.sel = null; await loadSlots(); await loadDetail(); renderTop(); render(); toast('Using that folder now'); });
  }
  if (e.target.id === 'importForm') {
    e.preventDefault();
    const dir = $('#importDir').value.trim(); if (!dir) return toast('Type a folder path first');
    run('Import', async () => { const r = await api('POST', '/api/import', { dir }); toast(`Imported ${r.added} saves${r.existing ? `, ${r.existing} were already in the vault` : ''}${r.errors.length ? `, ${r.errors.length} couldn't be read` : ''}`, { err: !!r.errors.length }); });
  }
});
document.addEventListener('click', (e) => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.id === 'sThin') thinOut();
  if (t.id === 'sEmpty') emptyTrash();
  if (t.id === 'rescan') run('Rescan', async () => { S.status = await api('POST', '/api/rescan'); render(); });
  if (t.id === 'quitApp') run('Stop', async () => {
    const v = await ask('Stop the app?', '<p>Saves the game writes after this are not kept until you start it again (start.cmd, or sign in to Windows if that is turned on).</p>', 'Stop the app', true);
    if (v) { await api('POST', '/api/quit'); S.offline = true; renderTop(); }
  });
});

// ---- live updates ----
async function refreshAll() { await Promise.all([loadStatus(), loadSlots(), loadCps()]); await loadDetail(); render(); }
function connect() {
  const es = new EventSource('/api/events');
  const onCps = debounce(async () => {
    await Promise.all([loadCps(), loadStatus()]);
    if (S.tab === 'history') { paintRows(); paintSide(); }
    if (S.tab === 'settings') render();
    if (S.tab === 'save' && S.sel?.kind === 'cp') { await loadDetail(); render(); }
  }, 150);
  const onSlots = debounce(async () => {
    await loadSlots();
    if (S.tab === 'save' && S.sel?.kind === 'slot' && !document.activeElement?.closest?.('.panel')) { await loadDetail(); render(); }
    if (S.tab === 'edit' && S.sel?.kind === 'slot') { await loadDetail(); if (!document.activeElement?.closest?.('.ed-area')) paintArea(); paintBar(); }
  }, 300);
  const onStatus = debounce(async () => {
    await loadStatus();
    const ap = $('#applyEdit'); if (ap) { ap.disabled = !canWrite(); $('#gameNote').hidden = canWrite(); }
    if ($('#edGame')) { $('#edGame').hidden = canWrite(); paintBar(); }
    document.querySelectorAll('[data-restore]').forEach((b) => { b.disabled = !canWrite(); });
  }, 100);
  es.addEventListener('checkpoints', onCps);
  es.addEventListener('slots', onSlots);
  es.addEventListener('status', onStatus);
  es.onopen = () => { if (S.restarting && S.offline) return location.reload(); if (S.offline) { S.offline = false; refreshAll(); } };
  es.onerror = () => { if (!S.offline) { S.offline = true; renderTop(); } };
}

(async () => {
  readHash();                                                       // a link or a reload: open that view
  setTabs();
  try { await Promise.all([loadNames(), loadPlaces()]); await refreshAll(); } catch (e) { $('#view').innerHTML = `<div class="note-box bad">${esc(e.message)}</div>`; }
  connect();
})();
