// Port of NotHGM/save-garage engine/models3d.py (GPL-3.0, with the additional terms in NOTICE): where the page may
// reach for a 3D model, what a model file must be before it is shown, and the page's Content-Security-Policy.
//
// One source: Save Garage's own 3D models, exported from the game's files (manifest format "save-garage-web3d/1":
// characters, garments, whole looks, vehicles), hosted as static files with a manifest.json at
// https://savegarage.dev/assets3d/. The page reads those files itself (CORS *); the policy lets it connect to that one
// origin and no other. Nothing about the player or the save goes with a request, and the server fetches nothing.
//
// Savit: 3D is OFF until the player turns on "3D views" in Settings (settings.json models3d {on, assetsBase?}); off,
// the policy names no other origin at all, so the page can't reach anyone else's server.
//
// check_glb is the rule the page's viewer (public/viewer3d.js checkGlb) applies to every file before it parses it: a
// glTF 2.0 binary whose buffers and images are all inside the file (no URI), with no extension that needs a decoder,
// except EXT_meshopt_compression, which the Save Garage assets use and the page decodes with meshoptimizer's
// plain-JavaScript reference decoder (public/vendor/meshoptimizer; no WebAssembly).
import crypto from 'node:crypto';

export const FEATURE = 'models3d';
export const SETTING = 'models3d';
export const DEFAULT_ASSETS = 'https://savegarage.dev/assets3d/';
export const ASSETS_BASE = /^(?:https:\/\/[a-z0-9.-]{1,253}(?::[0-9]{1,5})?|http:\/\/(?:127\.0\.0\.1|localhost):[0-9]{2,5})\/(?:[A-Za-z0-9._~-]+\/){0,8}$/;

// extensions a model may use: three.js's GLTFLoader reads these without a decoder
export const OK_EXTENSIONS = new Set(['EXT_texture_webp', 'KHR_mesh_quantization', 'KHR_texture_transform', 'KHR_materials_emissive_strength',
  'KHR_materials_specular', 'KHR_materials_ior', 'KHR_materials_unlit', 'KHR_materials_clearcoat', 'KHR_materials_sheen',
  'KHR_materials_transmission', 'KHR_materials_volume', 'KHR_materials_iridescence', 'KHR_materials_anisotropy',
  'KHR_materials_dispersion', 'KHR_materials_diffuse_transmission', 'KHR_materials_variants']);
export const NEEDS_DECODER = new Set(['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression', 'KHR_texture_basisu', 'EXT_texture_avif']);
export const DECODED = new Set(['EXT_meshopt_compression']);   // the one decoder the page bundles

// a model file the page doesn't show
export class Bad extends Error { constructor(why) { super(why); this.name = 'Bad'; } }

// {assetsBase}: DEFAULT_ASSETS unless cfg.models3d names another valid address; '' (off) when it is "" or not valid
export function settings(cfg) {
  const m = cfg && typeof cfg === 'object' && cfg[SETTING] && typeof cfg[SETTING] === 'object' && !Array.isArray(cfg[SETTING]) ? cfg[SETTING] : {};
  const base = 'assetsBase' in m ? m.assetsBase : DEFAULT_ASSETS;
  return { assetsBase: typeof base === 'string' && ASSETS_BASE.test(base) ? base : '' };
}

// Savit: Savit's settings.json ({models3d: {on, assetsBase?}}) -> models3d.py's config: off unless on is true
export const savitConfig = (s) => (s?.models3d?.on === true ? { [SETTING]: { assetsBase: s.models3d.assetsBase ?? DEFAULT_ASSETS } } : { [SETTING]: { assetsBase: '' } });

// an assets address as typed: '' (off) or an https:// address (http:// only for this computer, for testing) ending in
// '/', with no query, fragment or user name; throws otherwise
export function clean_base(value) {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value !== 'string' || value.length > 300) throw new Error('assetsBase must be an address');
  let v = value.trim();
  if (!v.endsWith('/')) v += '/';
  if (!ASSETS_BASE.test(v)) throw new Error('assetsBase must be an https:// address ending in a folder, with no query');
  return v;
}

// 'https://host[:port]' of a valid assets address, for the page's policy; '' when off
export function origin_of(base) {
  if (!base || !ASSETS_BASE.test(base)) return '';
  const u = new URL(base);
  return `${u.protocol}//${u.host}`;
}

// GET /api/models3d: where the Save Garage 3D models are ('' when off)
export function index(cfg) {
  return { feature: FEATURE, assets: { base: settings(cfg).assetsBase, default: DEFAULT_ASSETS },
    source: 'Save Garage 3D models, exported from the game files, hosted at savegarage.dev' };
}

// whether bytes are a self-contained glTF 2.0 binary the page may show (meshopt: a Save Garage assets file, whose
// EXT_meshopt_compression the page decodes); throws Bad if not
export function check_glb(data, meshopt = true) {
  const b = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const bad = (why) => { throw new Bad(why); };
  if (b.length < 28 || b.toString('latin1', 0, 4) !== 'glTF') bad('not a glTF binary');
  const version = b.readUInt32LE(4), length = b.readUInt32LE(8);
  if (version !== 2 || length !== b.length) bad('glTF version or length');
  const clen = b.readUInt32LE(12), ctype = b.readUInt32LE(16);
  if (ctype !== 0x4E4F534A || 20 + clen > b.length) bad('no JSON chunk');
  let j;
  try { j = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(20, 20 + clen))); } catch { bad('JSON chunk'); }
  if (!j || typeof j !== 'object' || Array.isArray(j) || !String(j.asset?.version ?? '').startsWith('2.')) bad('asset version');
  const ok = meshopt ? DECODED : new Set();
  const used = new Set([...(j.extensionsUsed || []), ...(j.extensionsRequired || [])]);
  const undecoded = [...used].filter((x) => NEEDS_DECODER.has(x) && !ok.has(x)).sort();
  if (undecoded.length) bad(`needs a decoder: ${undecoded.join(', ')}`);
  if ((j.extensionsRequired || []).some((x) => !OK_EXTENSIONS.has(x) && !ok.has(x))) bad('required extension');
  for (const kind of ['buffers', 'images']) {
    for (const x of j[kind] || []) if (!x || typeof x !== 'object' || Array.isArray(x) || 'uri' in x) bad(`${kind} with a URI`);
  }
  for (const x of j.images || []) if (!('bufferView' in x)) bad('image outside the file');
  return true;
}

const IMPORTMAP = /<script type="importmap">([\s\S]*?)<\/script>/g;

// The page's one Content-Security-Policy, sent with every .html. Scripts: the page's own files (three.js under
// public/vendor and the meshopt decoder among them) and the page's import map by its hash; no other inline script, no
// eval, no WebAssembly. Connections: this server and blob: (the viewer reads a model's own pictures as blobs), plus the
// Save Garage assets origin while 3D is on. Styles allow inline style attributes (the page sets them); pictures may be
// data: or blob: URLs, or the assets origin's. No workers, plugins, frames or other base. Savit: no discord.com (Save
// Garage's Join Discord check); html is a string or bytes.
export function page_csp(html, cfg) {
  const text = Buffer.isBuffer(html) ? html.toString('utf8') : String(html);
  const hashes = [...text.matchAll(IMPORTMAP)].map((m) => `'sha256-${crypto.createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
  const connect = ["'self'", 'blob:'], img = ["'self'", 'data:', 'blob:'];
  const o = origin_of(settings(cfg).assetsBase);
  if (o) { connect.push(o); img.push(o); }
  return ["default-src 'self'", `script-src ${["'self'", ...hashes].join(' ')}`, "style-src 'self' 'unsafe-inline'", `img-src ${img.join(' ')}`,
    "font-src 'self'", `connect-src ${connect.join(' ')}`, "media-src 'self'", "worker-src 'none'", "object-src 'none'", "base-uri 'none'",
    "form-action 'self'", "frame-ancestors 'none'"].join('; ');
}
