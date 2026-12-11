// Port of NotHGM/save-garage ui/garage3d.js (GPL-3.0, with the additional terms in NOTICE): what to load for a car of
// the Save Garage 3D assets, read from their manifest.json (format "save-garage-web3d/1", made by the web3d export from
// the game's own files). No three.js here: the page reads the manifest with readGarage() and hands assemble()'s answer
// to the Showroom (viewer3d.js), which loads the files. Savit shows a car as it is (its configuration, its mods and its
// paint); Save Garage's Mod shop and its parts from other cars aren't here.
//
// THE FORMAT (vehicles, keyed by the model hash):
//   body: [{file, bytes}]          the car's body, always shown
//   pieces: {key: {file, bytes, role, part}}   wheels, brakes, switchable parts; role is part, switch, wheel or brake
//   palettes: [[#rrggbb, ...]]     the game's colour lists for the model
//   configurations: {n: {colour_rgb, paint_linear, pieces: [key], body_hidden: [node], parts, slots, implied, hd}}
//   mods: {part: {slot, pieces: [key], hides: [node]}}  every mod part of the model
//   decals: {part: {file, bytes, hd, slot}}  the stickers a part puts on the car (a livery), as decal meshes
// COLOURS: the game stores a car's colours as linear RGB; this hands the Showroom sRGB.

export const HEX = /^[0-9a-f]{8}$/;
const FILE = /^(?!.*\.\.)[A-Za-z0-9_-][A-Za-z0-9_./@-]{0,200}\.glb$/;
const RGB = /^#[0-9a-fA-F]{6}$/;
const KEY = /^[0-9a-z_@-]{1,60}$/i;
const MAX_CONFIGS = 200, MAX_PIECES = 2000, MAX_MODS = 600;

// a file of the manifest as a model source under the assets address, or null: no other address is ever made
export function srcOf(x, base) {
  if (!x || typeof x.file !== 'string' || !FILE.test(x.file)) return null;
  const url = new URL(x.file, base).href;
  if (!url.startsWith(base)) return null;
  const n = Number.isFinite(x.bytes) ? x.bytes : x.size;
  return { url, size: Number.isFinite(n) && n > 0 ? n : 0, meshopt: true };
}
const hexList = (a, max = 400) => (Array.isArray(a) ? a : []).filter((k) => typeof k === 'string' && HEX.test(k.toLowerCase())).map((k) => k.toLowerCase()).slice(0, max);
function tierOf(t, base) {
  if (!t || typeof t !== 'object') return null;
  const body = (Array.isArray(t.body) ? t.body : []).map((b) => srcOf(b, base)).filter(Boolean).slice(0, 8);
  if (!body.length) return null;
  const pieces = {};
  for (const [k, p] of Object.entries(t.pieces || {}).slice(0, MAX_PIECES)) {
    const s = srcOf(p, base);
    if (s && KEY.test(k)) pieces[k] = { src: s, hd: srcOf(p.hd, base), role: typeof p.role === 'string' ? p.role.slice(0, 20) : '', part: typeof p.part === 'string' && HEX.test(p.part) ? p.part : null };
  }
  return { body, pieces };
}

// linear RGB (0..1) as sRGB '#rrggbb'
export function linToHex(r, g, b) {
  const s = (v) => { v = Math.min(1, Math.max(0, v)); return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); };
  return '#' + [r, g, b].map((v) => s(v).toString(16).padStart(2, '0')).join('');
}
// a colour the game stores ('#rrggbb' read as linear) as sRGB
export function gameColour(hex) {
  if (!RGB.test(hex || '')) return null;
  const n = parseInt(hex.slice(1), 16);
  return linToHex(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

// the vehicles of a web3d manifest, checked: {hash: {name, make, tiers: {web, hd?}, palettes, configs, mods, decals}}
export function readGarage(j, base) {
  const out = {};
  if (!j || typeof j !== 'object' || !String(j.format || '').startsWith('save-garage-web3d/')) return out;
  for (const [h, x] of Object.entries(j.vehicles || {})) {
    if (!HEX.test(h) || !x || typeof x !== 'object') continue;
    const web = tierOf(x, base);
    if (!web) continue;
    const hd = tierOf(x.tiers?.hd || x.hd, base);
    const mods = {};
    for (const [p, m] of Object.entries(x.mods || {}).slice(0, MAX_MODS)) {
      if (!HEX.test(p) || !m || typeof m !== 'object' || !HEX.test(m.slot || '')) continue;
      mods[p] = { slot: m.slot, pieces: (Array.isArray(m.pieces) ? m.pieces : []).filter((k) => typeof k === 'string' && web.pieces[k]).slice(0, 60),
        hides: (Array.isArray(m.hides) ? m.hides : []).filter((k) => typeof k === 'string').map((k) => k.slice(0, 120)).slice(0, 60) };
    }
    for (const [k, p] of Object.entries(web.pieces)) if (p.part && mods[p.part] && !mods[p.part].pieces.includes(k) && !x.mods?.[p.part]?.pieces) mods[p.part].pieces.push(k);
    const decals = {};
    for (const [p, d] of Object.entries(x.decals || {}).slice(0, MAX_MODS)) {
      const s = HEX.test(p) && srcOf(d, base);
      if (!s) continue;
      decals[p] = { src: s, hd: srcOf(d.hd, base) };
      if (!mods[p] && HEX.test(d.slot || '')) mods[p] = { slot: d.slot, pieces: [], hides: [] };   // a livery that is only stickers
    }
    const configs = {};
    for (const [n, c] of Object.entries(x.configurations || {}).slice(0, MAX_CONFIGS)) {
      if (!/^\d{1,3}$/.test(n) || !c || typeof c !== 'object') continue;
      const lin = Array.isArray(c.paint_linear) && c.paint_linear.length === 3 && c.paint_linear.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) ? c.paint_linear : null;
      const slots = {};
      for (const [sl, p] of Object.entries(c.slots || {})) if (HEX.test(sl) && HEX.test(p || '')) slots[sl] = p;
      const parts = hexList(c.parts, 600), implied = hexList(c.implied, 60).filter((p) => !parts.includes(p));
      for (const p of [...parts, ...implied]) if (mods[p] && !slots[mods[p].slot]) slots[mods[p].slot] = p;
      configs[n] = { pieces: (Array.isArray(c.pieces) ? c.pieces : []).filter((k) => typeof k === 'string' && (web.pieces[k] || hd?.pieces[k])).slice(0, MAX_PIECES),
        hidden: (Array.isArray(c.body_hidden) ? c.body_hidden : []).filter((k) => typeof k === 'string').map((k) => k.slice(0, 120)).slice(0, 400),
        paint: lin ? linToHex(...lin) : gameColour(c.colour_rgb), parts, implied, slots, hd: srcOf(c.hd, base), emergency: c.emergency === true, exact: c.exact !== false };
    }
    const palettes = (Array.isArray(x.palettes) ? x.palettes : []).slice(0, 8)
      .map((p) => (Array.isArray(p) ? p : []).filter((c) => RGB.test(c)).map((c) => gameColour(c.toLowerCase())).slice(0, 160));
    out[h] = { name: typeof x.display_name === 'string' ? x.display_name.slice(0, 60) : '', make: typeof x.make === 'string' ? x.make.slice(0, 40) : '',
      tiers: hd ? { web, hd } : { web }, palettes, configs, mods, decals };
  }
  return out;
}

// the pieces of a part: the mods table's, else every piece the manifest marks with the part
function piecesOf(v, part) {
  const m = v.mods?.[part];
  if (m?.pieces?.length) return m.pieces;
  return Object.entries(v.tiers.web.pieces).filter(([, p]) => p.part === part).map(([k]) => k);
}

// the part in each slot for configuration n with mods on top: {slot: part}
export function fitted(v, n, mods = {}) {
  const c = v?.configs?.[String(n)];
  if (!c) return {};
  const out = { ...c.slots };
  for (const [sl, p] of Object.entries(mods || {})) if (HEX.test(sl) && p && v.mods?.[p]?.slot === sl) out[sl] = p;
  return out;
}

// what the Showroom loads for configuration n at a tier with mods ({slot: part}): {files: [{src, role}], hidden, paint,
// tier, bytes, exact, missing}, or null when the configuration isn't in the manifest. missing: the mod parts with no 3D
// model in the assets (the car is shown without them)
export function assemble(v, n, tier = 'web', { mods = {} } = {}) {
  const c = v?.configs?.[String(n)];
  if (!c) return null;
  const W = v.tiers.web, T = v.tiers.hd || W;
  const now = fitted(v, n, mods), drop = new Set(), add = [], parts = new Set([...c.parts, ...(c.implied || [])]), missing = [];
  let hidden = [...c.hidden];
  for (const [sl, p] of Object.entries(now)) {
    const was = c.slots[sl];
    if (p === was) continue;
    if (was) { for (const k of piecesOf(v, was)) drop.add(k); parts.delete(was); const h = new Set(v.mods[was]?.hides || []); hidden = hidden.filter((x) => !h.has(x)); }
    parts.add(p);
    const ks = piecesOf(v, p);
    if (!ks.length && !v.decals[p]) missing.push(p);
    add.push(...ks);
    hidden.push(...(v.mods[p]?.hides || []));
  }
  const changed = drop.size > 0 || add.length > 0, files = [], hdTier = tier === 'hd';
  // high detail: the configuration's own whole-car file while nothing is changed, else each piece's high-detail file
  if (hdTier && !changed && c.hd) { files.push({ src: c.hd, role: 'body' }); hidden = []; }
  else {
    for (const src of (hdTier && v.tiers.hd ? T : W).body) files.push({ src, role: 'body' });
    for (const k of new Set([...c.pieces.filter((x) => !drop.has(x)), ...add])) {
      const p = (hdTier && v.tiers.hd?.pieces[k]) || W.pieces[k];
      if (p) files.push({ src: hdTier && p.hd ? p.hd : p.src, role: p.role === 'wheel' || p.role === 'brake' ? 'wheel' : 'part' });
    }
  }
  for (const p of parts) { const d = v.decals[p]; if (d) files.push({ src: hdTier && d.hd ? d.hd : d.src, role: 'decal' }); }
  return { files, hidden, paint: c.paint, tier: hdTier ? 'hd' : 'web', exact: c.exact, changed, missing, bytes: files.reduce((a, f) => a + (f.src.size || 0), 0) };
}

// the configuration closest to a car's record (its part words, hex): most words shared, fewest left over
export function closestConfig(v, words) {
  const w = new Set(hexList(words, 2000));
  let best = null, score = -1;
  for (const [n, c] of Object.entries(v?.configs || {})) {
    if (!c.parts.length) continue;
    let both = 0;
    for (const p of c.parts) if (w.has(p)) both++;
    const s = both / (c.parts.length + w.size - both || 1);
    if (s > score) { score = s; best = n; }
  }
  return best ?? Object.keys(v?.configs || {})[0] ?? null;
}

// a car's mods as read from its record words: {slot: part} for every slot where the record's part isn't the
// configuration's own
export function modsFromWords(v, n, words) {
  const c = v?.configs?.[String(n)], out = {};
  if (!c) return out;
  for (const p of hexList(words, 2000)) { const sl = v.mods?.[p]?.slot; if (sl && c.slots[sl] !== p) out[sl] = p; }
  return out;
}

// the colours a car can be painted, from the game's palettes for the model: the configuration's own first, no repeats
export function swatches(v, n, max = 24) {
  const out = [], seen = new Set();
  const add = (c) => { if (c && !seen.has(c)) { seen.add(c); out.push(c); } };
  add(v?.configs?.[String(n)]?.paint);
  for (const p of v?.palettes || []) for (const c of p) { if (out.length >= max) break; add(c); }
  return out;
}
