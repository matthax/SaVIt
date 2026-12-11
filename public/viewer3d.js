// Port of NotHGM/save-garage ui/viewer3d.js (GPL-3.0, with the additional terms in NOTICE): the 3D viewer behind View
// in 3D. The page imports it only when a 3D view first opens, and only while "3D views" is on in Settings. It uses
// three.js 0.170.0 (public/vendor/three, MIT, unmodified) through the page's import map, and meshoptimizer's reference
// decoder (public/vendor/meshoptimizer, MIT, unmodified: plain JavaScript, no WASM and no worker) for the Save Garage
// assets' EXT_meshopt_compression.
//
// SOURCES. A model is {url, size, meshopt}. Only files under the Save Garage assets address are ever fetched (the
// page's Content-Security-Policy allows that one origin, and only while 3D is on). Every file is checked before it is
// parsed (checkGlb, the same check as lib/sg/models3d.mjs check_glb): a glTF 2.0 binary with all its buffers and
// images inside it. The loader's URL modifier refuses any other address on top, so a model can't make the page load
// anything from anywhere else. Pictures inside a model are read as <img> from blob: URLs, never fetched.
//
// LOOK. Physically based materials as the files have them, image-based lighting from three.js's RoomEnvironment (made
// here, nothing downloaded), ACES tone mapping, sRGB output, a soft shadow on a floor, studio lights (key, fill, rim).
//
// API: new Viewer(host, {view, quality, spin}) and show(src, {tint}) for one model on its own (a garment);
// new Showroom(host, {quality}) and loadAssembly({files, hidden, paint}) for a car (garage3d.js assemble); setPaint,
// setSpin, reset, rotate, zoom, resize, dispose. Save Garage's outfit editor on a skinned body, its game-room
// backdrops, light bars and Mod shop aren't ported.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { MeshoptDecoder } from './vendor/meshoptimizer/meshopt_decoder_reference.js';

export const MAX_BYTES = 64 << 20;
const OK_REQUIRED = new Set(['EXT_texture_webp', 'KHR_mesh_quantization', 'KHR_texture_transform', 'KHR_materials_emissive_strength',
  'KHR_materials_specular', 'KHR_materials_ior', 'KHR_materials_unlit', 'KHR_materials_clearcoat', 'KHR_materials_sheen',
  'KHR_materials_transmission', 'KHR_materials_volume', 'KHR_materials_iridescence', 'KHR_materials_anisotropy',
  'KHR_materials_dispersion', 'KHR_materials_diffuse_transmission', 'KHR_materials_variants']);
const NEEDS_DECODER = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression', 'KHR_texture_basisu', 'EXT_texture_avif'];
const DECODED = new Set(['EXT_meshopt_compression']);

export class ModelError extends Error { constructor(code, detail) { super(detail || code); this.code = code; } }

// a glTF binary the page may show: throws ModelError('bad') if not. meshopt: lets EXT_meshopt_compression through, for
// the Save Garage assets (the web3d export is meshopt-compressed; the decoder is bundled)
export function checkGlb(buf, { meshopt = false } = {}) {
  const bad = (why) => { throw new ModelError('bad', why); };
  if (!(buf instanceof ArrayBuffer) || buf.byteLength < 28) bad('too short');
  const v = new DataView(buf);
  if (v.getUint32(0, true) !== 0x46546c67 || v.getUint32(4, true) !== 2 || v.getUint32(8, true) !== buf.byteLength) bad('not glTF 2.0');
  const len = v.getUint32(12, true);
  if (v.getUint32(16, true) !== 0x4e4f534a || 20 + len > buf.byteLength) bad('no JSON chunk');
  let j;
  try { j = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(buf, 20, len))); } catch { bad('JSON chunk'); }
  if (!j || typeof j !== 'object' || !String(j.asset?.version || '').startsWith('2.')) bad('asset version');
  const used = new Set([...(j.extensionsUsed || []), ...(j.extensionsRequired || [])]);
  const decoded = (x) => meshopt && DECODED.has(x);
  if (NEEDS_DECODER.some((x) => used.has(x) && !decoded(x))) bad('needs a decoder');
  if ((j.extensionsRequired || []).some((x) => !OK_REQUIRED.has(x) && !decoded(x))) bad('required extension');
  for (const k of ['buffers', 'images']) for (const x of j[k] || []) if (!x || typeof x !== 'object' || 'uri' in x) bad(`${k} with a URI`);
  for (const x of j.images || []) if (!('bufferView' in x)) bad('image outside the file');
  return true;
}

// the files read lately, newest last, up to CACHE_BYTES (the bytes only: every use parses its own copy)
const CACHE_BYTES = 48 << 20, cache = new Map();
let cached = 0;
function remember(key, buf) {
  if (buf.byteLength > CACHE_BYTES / 4) return;
  if (cache.has(key)) { cached -= cache.get(key).byteLength; cache.delete(key); }
  cache.set(key, buf); cached += buf.byteLength;
  for (const [k, b] of cache) { if (cached <= CACHE_BYTES) break; cache.delete(k); cached -= b.byteLength; }
}
export function forget() { cache.clear(); cached = 0; }

// the bytes of a model, with progress (got, total); no cookies, no referrer
export async function fetchModel(src, opts = {}) {
  if (src instanceof ArrayBuffer) return src;
  const key = new URL(src.url, location.href).href, hit = cache.get(key);
  if (hit) { cache.delete(key); cache.set(key, hit); opts.onProgress?.(hit.byteLength, hit.byteLength); return hit; }
  const buf = await download(src, opts);
  remember(key, buf);
  return buf;
}
async function download(src, { onProgress, signal } = {}) {
  const url = new URL(src.url, location.href);
  let r;
  try { r = await fetch(url.href, { credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'cors', signal }); } catch (e) {
    if (e?.name === 'AbortError') throw e;
    throw new ModelError('offline', String(e?.message || e));
  }
  if (!r.ok) throw new ModelError(r.status === 404 ? 'none' : 'offline', `HTTP ${r.status}`);
  const total = Number(r.headers.get('Content-Length')) || src.size || 0;
  if (total > MAX_BYTES) throw new ModelError('large');
  if (!r.body || !onProgress) return r.arrayBuffer();
  const reader = r.body.getReader(), parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    got += value.byteLength;
    if (got > MAX_BYTES) { reader.cancel(); throw new ModelError('large'); }
    parts.push(value);
    onProgress(got, total);
  }
  const out = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.byteLength; }
  return out.buffer;
}

const disposeTree = (root) => root?.traverse((o) => {
  if (o.geometry && !o.geometry.userData?.sgCached) o.geometry.dispose();
  for (const m of [].concat(o.material || [])) {
    for (const v of Object.values(m)) if (v && v.isTexture && !v.userData?.sgCached) v.dispose();
    m.dispose();
  }
});
// a car part file is read once: the ready model is kept and each new load gets a copy that shares its shapes and
// pictures (own materials)
const sceneCache = new Map(), SCENE_MAX = 160;
function keepScene(key, obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.userData.sgCached = true;
    for (const m of [].concat(o.material || [])) for (const v of Object.values(m)) if (v && v.isTexture) v.userData.sgCached = true;
  });
  sceneCache.set(key, obj);
  while (sceneCache.size > SCENE_MAX) {
    const [k, old] = sceneCache.entries().next().value;
    sceneCache.delete(k);
    old.traverse((o) => {
      if (o.geometry) { delete o.geometry.userData.sgCached; o.geometry.dispose(); }
      for (const m of [].concat(o.material || [])) for (const v of Object.values(m)) if (v && v.isTexture) { delete v.userData.sgCached; v.dispose(); }
    });
  }
}
function copyScene(obj) {
  const c = obj.clone(true);
  c.traverse((o) => { if (o.material) o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone(); });
  return c;
}
const meshesOf = (root) => { const out = []; root?.traverse((o) => { if (o.isMesh) out.push(o); }); return out; };
const matName = (m) => String(m?.name || '');
// each mesh its own materials, so a tint never reaches another piece that shared one
function ownMaterials(root) {
  for (const o of meshesOf(root)) {
    if (o.userData.sgOwn) continue;
    o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
    for (const m of [].concat(o.material)) if (m.color) m.userData.sgBase = m.color.clone();
    o.userData.sgOwn = true;
  }
}
// a garment's colourway: the file's neutral fabric multiplied by the preset's colour ([r, g, b] sRGB 0..255)
function tintTree(root, rgb) {
  const c = colourOf(rgb);
  ownMaterials(root);
  for (const o of meshesOf(root)) for (const m of [].concat(o.material)) {
    if (!m.color) continue;
    m.color.copy(c || m.userData.sgBase || new THREE.Color(1, 1, 1));
    m.needsUpdate = true;
  }
}
function colourOf(rgb) {
  if (rgb == null || rgb === '') return null;
  const c = new THREE.Color();
  if (Array.isArray(rgb)) c.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
  else if (/^#[0-9a-f]{6}$/i.test(String(rgb))) c.set(String(rgb));
  else throw new ModelError('bad', 'colour');
  return c;
}

// a phone, a small screen or a connection the browser says is slow or metered: the light settings
export function lowEnd() {
  const c = typeof navigator !== 'undefined' ? navigator.connection : null;
  return !!(c && (c.saveData || /(?:^|-)(?:2g|3g)$/.test(String(c.effectiveType || ''))))
    || (typeof matchMedia === 'function' && matchMedia('(max-width: 720px), (pointer: coarse)').matches);
}

// How far back along dir (from target) the camera must sit for every corner of box to fall inside fill of the view:
// a perspective fit, so a long car seen from three quarters gets the room its nearest corner needs.
function fitDistance(camera, box, target, dir, fill) {
  const z = dir.clone().normalize();
  let x = new THREE.Vector3(0, 1, 0).cross(z);
  if (x.lengthSq() < 1e-8) x = new THREE.Vector3(1, 0, 0); else x.normalize();
  const y = z.clone().cross(x);
  const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * fill, th = tv * camera.aspect;
  const p = new THREE.Vector3();
  let d = 0;
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(target);
    const depth = p.dot(z);
    d = Math.max(d, depth + Math.abs(p.dot(x)) / th, depth + Math.abs(p.dot(y)) / tv);
  }
  return d;
}

export class Viewer {
  // host: the element the canvas goes in. view: the direction the camera looks from, [x, y, z]. quality: 'hd' or
  // 'web'. spin: turn slowly on its own (a turntable; never with reduced motion)
  constructor(host, { onChange, view = [0.55, 0.28, 1], quality, spin = false, floor = true } = {}) {
    this.host = host;
    this.view = new THREE.Vector3(...view).normalize();
    this.onChange = onChange || (() => {});
    this.quality = quality === 'web' || (quality !== 'hd' && lowEnd()) ? 'web' : 'hd';
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: this.quality === 'hd' ? 'default' : 'low-power' }); } catch (e) { throw new ModelError('webgl', String(e?.message || e)); }
    if (!renderer.getContext()) throw new ModelError('webgl');
    // the context taken away (graphics memory ran out): stop drawing and tell the page ('savit-3d-lost', bubbling)
    this.lost = false;
    this.onLost = (e) => {
      e.preventDefault();
      if (this.disposing || this.lost) return;
      this.lost = true;
      cancelAnimationFrame(this.raf); this.raf = 0;
      try { host.dispatchEvent(new CustomEvent('savit-3d-lost', { bubbles: true })); } catch { /* no DOM events */ }
    };
    renderer.domElement.addEventListener('webglcontextlost', this.onLost);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality === 'hd' && !lowEnd() ? 2 : 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = floor;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.setAttribute('aria-hidden', 'true');
    renderer.domElement.tabIndex = -1;
    host.append(renderer.domElement);
    this.renderer = renderer;
    this.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy?.() || 1, this.quality === 'hd' ? 8 : 4);
    this.scene = new THREE.Scene();
    // image-based light: three.js's room, made here (no picture downloaded), prefiltered once per viewer
    const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
    this.envMap = pmrem.fromScene(room, 0.04).texture;
    room.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
    pmrem.dispose();
    this.scene.environment = this.envMap;
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.01, 1000);
    // three-point studio lights; the key casts the floor's shadow
    this.lights = new THREE.Group();
    this.key = new THREE.DirectionalLight(0xfff4e8, 2.2);
    this.key.position.set(2.2, 4.2, 3.2);
    this.key.castShadow = floor;
    const sm = this.quality === 'hd' ? 2048 : 1024;
    this.key.shadow.mapSize.set(sm, sm);
    this.key.shadow.bias = -0.0004; this.key.shadow.normalBias = 0.02; this.key.shadow.radius = 4;
    this.fill = new THREE.DirectionalLight(0xdfe8ff, 0.7); this.fill.position.set(-3.5, 1.6, 2);
    this.rim = new THREE.DirectionalLight(0xc8d6ff, 1.4); this.rim.position.set(-1.5, 3, -4);
    this.lights.add(this.key, this.key.target, this.fill, this.rim);
    this.scene.add(this.lights);
    this.scene.environmentIntensity = 0.7;
    this.ground = null;
    if (floor) {
      this.ground = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.ShadowMaterial({ opacity: 0.32 }));
      this.ground.rotation.x = -Math.PI / 2; this.ground.receiveShadow = true; this.ground.visible = false;
      this.scene.add(this.ground);
    }
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls.enableDamping = false;
    this.controls.enablePan = false;
    this.controls.autoRotateSpeed = 1.6;
    this.controls.addEventListener('change', () => this.render());
    this.controls.addEventListener('start', () => { if (this.controls.autoRotate) this.setSpin(false); });   // a drag stops the turntable
    // a model's file holds every resource; anything else it might name is refused here as well
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((u) => (/^(blob|data):/.test(u) ? u : 'data:,'));
    this.loader = new GLTFLoader(manager);
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    // pictures as <img> (img-src blob:) rather than fetch() + createImageBitmap, which needs connect-src blob:
    this.loader.register((parser) => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'savit_img' }; });
    this.vehicle = null;
    this.home = null;
    this.raf = 0;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    if (spin) this.setSpin(true);
  }

  // ---- loading. meshopt: the file is one of the Save Garage assets, so a meshopt-compressed one is decoded
  async parse(buf, { meshopt = false } = {}) {
    checkGlb(buf, { meshopt });
    const gltf = await new Promise((res, rej) => this.loader.parse(buf, '', res, (e) => rej(new ModelError('bad', String(e?.message || e)))));
    return this.prepare(gltf.scene);
  }
  async open(src, opts) { return this.parse(await fetchModel(src, opts), { meshopt: !!src?.meshopt }); }
  async openKept(src, opts = {}) {
    if (src instanceof ArrayBuffer || !src?.url) return this.open(src, opts);
    const key = new URL(src.url, location.href).href + (src.meshopt ? '#m' : '');
    let t = sceneCache.get(key);
    if (t) { sceneCache.delete(key); sceneCache.set(key, t); opts.onProgress?.(src.size || 1, src.size || 1); } else {
      let p = this.pending?.get(key);
      if (!p) (this.pending ||= new Map()).set(key, (p = this.open(src, opts).finally(() => this.pending.delete(key))));
      t = await p;
      if (!sceneCache.has(key)) keepScene(key, t);
      t = sceneCache.get(key) || t;
    }
    return copyScene(t);
  }
  // shadows, sharper textures at an angle, and the room's light on every material. Strand hair (line segments, one
  // pixel wide in WebGL) becomes strands of a real width, with the file's own colours
  prepare(obj) {
    const lines = [];
    obj.traverse((o) => { if ((o.isLineSegments || o.isLine) && !o.isLineSegments2) lines.push(o); });
    for (const o of lines) {
      const g = o.geometry, pos = g.getAttribute('position'), col = g.getAttribute('color');
      if (!pos) continue;
      const idx = g.index ? g.index.array : null, n = idx ? idx.length : pos.count;
      const seg = o.isLineSegments ? n - (n % 2) : Math.max(0, (n - 1) * 2);
      const at = (k) => (idx ? idx[k] : k), order = (i) => (o.isLineSegments ? at(i) : at((i >> 1) + (i & 1)));
      const P = new Float32Array(seg * 3), C = new Float32Array(seg * 3);
      for (let i = 0; i < seg; i++) {
        const v = order(i);
        P[i * 3] = pos.getX(v); P[i * 3 + 1] = pos.getY(v); P[i * 3 + 2] = pos.getZ(v);
        if (col) { C[i * 3] = col.getX(v); C[i * 3 + 1] = col.getY(v); C[i * 3 + 2] = col.getZ(v); }
      }
      let len = 0;
      for (let i = 0; i + 1 < seg; i += 2) len += Math.hypot(P[i * 3 + 3] - P[i * 3], P[i * 3 + 4] - P[i * 3 + 1], P[i * 3 + 5] - P[i * 3 + 2]);
      len /= Math.max(1, seg / 2);
      const lg = new LineSegmentsGeometry();
      lg.setPositions(P);
      if (col) lg.setColors(C);
      const mat = new LineMaterial({ color: col ? 0xffffff : 0x2a1a10, vertexColors: !!col, worldUnits: true,
        linewidth: /lash/i.test(o.name) ? 0.00025 : /brow/i.test(o.name) ? 0.0004 : Math.max(0.00025, Math.min(this.quality === 'hd' ? 0.0011 : 0.0016, len * 0.12)), alphaToCoverage: false });
      mat.resolution.set(Math.max(1, this.host.clientWidth), Math.max(1, this.host.clientHeight));
      const ribbon = new LineSegments2(lg, mat);
      ribbon.name = o.name;
      ribbon.position.copy(o.position); ribbon.quaternion.copy(o.quaternion); ribbon.scale.copy(o.scale);
      o.parent.add(ribbon);
      o.parent.remove(o);
      g.dispose(); [].concat(o.material || []).forEach((m) => m.dispose());
    }
    obj.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      for (const m of [].concat(o.material || [])) {
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'specularIntensityMap', 'specularColorMap']) if (m[k]) m[k].anisotropy = this.anisotropy;
        if ('envMapIntensity' in m) m.envMapIntensity = 1;
      }
    });
    return obj;
  }
  clear() {
    for (const c of [...this.root.children]) { this.root.remove(c); disposeTree(c); }
    this.vehicle = null;
  }
  // one model on its own (a garment), framed. tint: the garment's colourway ([r, g, b] sRGB) for a file whose fabric
  // is neutral
  async show(src, { tint = null, ...opts } = {}) {
    const obj = await this.open(src, opts);
    if (tint) tintTree(obj, tint);
    this.clear();
    this.root.add(obj);
    this.frame();
    return obj;
  }

  // ---- view
  // the turntable (the page starts it only when the system doesn't ask for reduced motion); onSpin(on) tells the page
  setSpin(on) {
    this.controls.autoRotate = !!on;
    this.onSpin?.(!!on);
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (!on) return;
    let last = performance.now();
    const tick = (now) => {
      if (!this.renderer || !this.controls.autoRotate || this.lost) return;
      this.controls.update((now - last) / 1000);
      last = now;
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
  frame() {
    this.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.root, true);
    if (box.isEmpty()) { this.render(); return; }
    const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
    const r = Math.max(size.length() / 2, 0.05), fov = THREE.MathUtils.degToRad(this.camera.fov);
    // a standing figure: its height and width fit the view with a margin; anything else its bounding sphere
    const tall = size.y > Math.max(size.x, size.z) * 1.2, t = Math.tan(fov / 2);
    const dist = tall ? Math.max((size.y * 0.64) / t, (size.x * 0.64) / (t * this.camera.aspect)) + size.z / 2 : Math.max(fitDistance(this.camera, box, centre, this.view, 0.78), r * 1.2);
    this.controls.target.copy(centre);
    this.camera.near = Math.max(dist / 200, 0.005);
    this.camera.far = dist * 20;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(centre).addScaledVector(this.view, dist);
    this.controls.minDistance = dist * 0.12;
    this.controls.maxDistance = dist * 4;
    this.controls.update();
    this.home = { target: centre.clone(), position: this.camera.position.clone() };
    if (this.ground) {
      this.ground.position.set(centre.x, box.min.y - 0.002, centre.z);
      this.ground.scale.setScalar(Math.max(size.x, size.z) * 1.6 + 0.4);
      this.ground.visible = true;
      const k = this.key, sc = k.shadow.camera, ext = Math.max(size.x, size.y, size.z) * 0.75;
      k.target.position.copy(centre);
      k.position.copy(centre).add(new THREE.Vector3(2.2, 4.2, 3.2).normalize().multiplyScalar(ext * 4));
      sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.near = ext * 0.5; sc.far = ext * 8;
      sc.updateProjectionMatrix();
    }
    this.render();
  }
  reset() {
    if (!this.home) return;
    this.controls.target.copy(this.home.target);
    this.camera.position.copy(this.home.position);
    this.controls.update();
  }
  // turn around the target: dx left/right, dy up/down, in radians (the arrow keys)
  rotate(dx, dy = 0) {
    const off = this.camera.position.clone().sub(this.controls.target), s = new THREE.Spherical().setFromVector3(off);
    s.theta -= dx;
    s.phi = THREE.MathUtils.clamp(s.phi - dy, 0.05, Math.PI - 0.05);
    off.setFromSpherical(s);
    this.camera.position.copy(this.controls.target).add(off);
    this.controls.update();
  }
  // f < 1 comes closer, f > 1 moves away, within the distances frame() set
  zoom(f) {
    const off = this.camera.position.clone().sub(this.controls.target);
    const d = THREE.MathUtils.clamp(off.length() * f, this.controls.minDistance, this.controls.maxDistance);
    this.camera.position.copy(this.controls.target).add(off.setLength(d));
    this.controls.update();
  }
  resize() {
    if (!this.renderer) return;
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.root.traverse((o) => { if (o.isLineSegments2) o.material.resolution.set(w, h); });
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.render();
  }
  render() {
    if (!this.renderer || this.lost) return;
    this.renderer.render(this.scene, this.camera);
    this.onChange();
  }
  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.controls?.dispose();
    this.clear();
    this.envMap?.dispose();
    if (this.ground) { this.ground.geometry.dispose(); this.ground.material.dispose(); }
    this.key?.shadow?.map?.dispose();
    if (this.renderer) {
      this.disposing = true;
      this.renderer.domElement.removeEventListener('webglcontextlost', this.onLost);
      this.renderer.dispose();
      if (!this.lost) this.renderer.forceContextLoss();
      this.renderer.domElement.remove();
    }
    this.renderer = null;
  }
}

// ---- the showroom: View in 3D for a car. A Viewer with a studio look: soft key light, a contact shadow under the car,
// on the high-detail setting a real shadow on a dark floor, clear-coated paint, see-through glass, chrome, matte
// tyres, and decals (the stickers a livery part puts on the car). What the export's files need (Save Garage's notes):
// * every material is double-sided in the files, and a car's panels are overlapping shells: opaque materials are drawn
//   front-side only; only cut-out ones (grilles, mesh) stay two-sided.
// * COLOR_0 holds baked part colours in RGB and a game mask in alpha, which three.js would multiply in: only RGB is kept.
// * the body's own primary paint shader is the one to repaint; other '#paint' materials keep the colour they have.
const GLASS = /glass|window|windscreen|screen_[fr]/i;
const LAMP = /#lamp|#siren/;
const shaderOf = (n) => (/shader\d+_([0-9a-f]{8})/.exec(n) || [])[1] || '';
function radial(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, col] of stops) r.addColorStop(at, col);
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
const contactShadow = () => Object.assign(radial([[0, 'rgba(0,0,0,0.78)'], [0.5, 'rgba(0,0,0,0.42)'], [1, 'rgba(0,0,0,0)']]), { colorSpace: THREE.SRGBColorSpace });
const floorFade = () => radial([[0, '#fff'], [0.45, '#fff'], [1, '#000']]);
function rgbOnly(geo) {
  const a = geo?.attributes?.color;
  if (!a || a.itemSize !== 4) return;
  const out = new a.array.constructor(a.count * 3);
  for (let i = 0; i < a.count; i++) { out[i * 3] = a.array[i * 4]; out[i * 3 + 1] = a.array[i * 4 + 1]; out[i * 3 + 2] = a.array[i * 4 + 2]; }
  geo.setAttribute('color', new THREE.BufferAttribute(out, 3, a.normalized));
}
// the pieces of an assembled car that don't touch its body at all (a switch piece whose mount bone the file lacks comes
// out at the skeleton's rest pose, floating beside the car). Wheels and decals are left to their own checks.
export function unattached(car, margin = 0.15) {
  car.updateMatrixWorld(true);
  const body = new THREE.Box3(), out = [];
  for (const o of car.children) if (o.userData.sgRole === 'body') body.union(new THREE.Box3().setFromObject(o, true));
  if (body.isEmpty()) return out;
  body.expandByScalar(margin);
  for (const o of car.children) {
    if (['body', 'wheel', 'decal'].includes(o.userData.sgRole)) continue;
    const b = new THREE.Box3().setFromObject(o, true);
    if (!b.isEmpty() && !b.intersectsBox(body)) out.push(o);
  }
  return out;
}

export class Showroom extends Viewer {
  constructor(host, { quality = 'web', ...o } = {}) {
    super(host, { view: [-0.62, 0.28, -1], ...o, quality, floor: false });
    this.key.intensity = 1.1; this.fill.intensity = 0.3; this.rim.intensity = 0.55;
    this.scene.environmentIntensity = 0.9;
    this.floor = new THREE.Group();
    this.scene.add(this.floor);
    this.shadowTex = contactShadow();
    this.fadeTex = floorFade();
    this.controls.autoRotateSpeed = 1.2;
    this.renderer.shadowMap.enabled = this.quality === 'hd';
    this.key.castShadow = this.quality === 'hd';
    this.key.shadow.bias = -0.0003; this.key.shadow.radius = 6;
  }
  // a car from several files: files [{src, role}] (the body first; role 'body', 'part', 'wheel' or 'decal'), hidden:
  // body nodes this configuration or a mod leaves out, paint: '#rrggbb' (sRGB). Files are fetched four at a time; the
  // previous car is disposed of only once the new one is ready.
  async loadAssembly({ files = [], hidden = [], paint = null } = {}, { onProgress, signal } = {}) {
    if (!files.length) throw new ModelError('none');
    const got = new Array(files.length).fill(0), total = files.reduce((a, f) => a + (f.src.size || 0), 0);
    const prog = () => onProgress?.(got.reduce((a, b) => a + b, 0), total);
    const objs = new Array(files.length);
    let next = 0;
    const worker = async () => {
      while (next < files.length) {
        const i = next++;
        objs[i] = await this.openKept(files[i].src, { signal, onProgress: (g) => { got[i] = g; prog(); } });
        if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
      }
    };
    try { await Promise.all(Array.from({ length: Math.min(4, files.length) }, worker)); } catch (e) { for (const o of objs) if (o) disposeTree(o); throw e; }
    const car = new THREE.Group();
    car.name = 'vehicle';
    objs.forEach((o, i) => { o.userData.sgRole = files[i].role || (i ? 'part' : 'body'); car.add(o); });
    // body geometry this configuration leaves out (three.js names a node without [ ] . : /)
    const hide = new Set(hidden.map((n) => THREE.PropertyBinding.sanitizeNodeName(String(n))));
    if (hide.size) car.traverse((o) => { if (hide.has(o.name)) o.visible = false; });
    for (const o of unattached(car)) o.visible = false;
    const old = [...this.root.children];
    for (const c of old) this.root.remove(c);
    this.clear();
    this.root.add(car);
    this.vehicle = { root: car, colour: null };
    this.dress(car);
    if (paint != null) this.setPaint(paint, false);
    this.frame();
    this.stage();
    for (const c of old) disposeTree(c);
    return car;
  }
  // a car fills more of a wide stage than a garment does: frame on its box
  frame() {
    super.frame();
    const box = new THREE.Box3().setFromObject(this.root, true);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3()), t = this.controls.target;
    t.y -= size.y * 0.08;   // the car sits a touch above the middle, clear of the footer
    const dir = this.camera.position.clone().sub(t).normalize();
    const d = fitDistance(this.camera, box, t, dir, 0.86);
    this.camera.position.copy(t).addScaledVector(dir, d);
    this.camera.near = Math.max(d / 200, 0.005); this.camera.far = d * 20; this.camera.updateProjectionMatrix();
    this.controls.minDistance = d * 0.25; this.controls.maxDistance = d * 3;
    this.controls.update();
    this.home = { target: t.clone(), position: this.camera.position.clone() };
    this.render();
  }
  // the showroom materials: every mesh its own; clear-coated paint on the body's primary paint shader, see-through
  // glass, polished chrome, matte tyres, decals drawn over the paint
  dress(root) {
    const roleOf = (o) => { let role = ''; for (let p = o; p && !role; p = p.parent) role = p.userData.sgRole || ''; return role; };
    const count = {};
    root.traverse((o) => {
      if (!o.isMesh || roleOf(o) !== 'body') return;
      for (const m of [].concat(o.material)) if (matName(m).endsWith('#paint')) count[shaderOf(matName(m))] = (count[shaderOf(matName(m))] || 0) + 1;
    });
    const top = Math.max(0, ...Object.values(count)), primary = new Set(Object.keys(count).filter((k) => count[k] === top));
    for (const o of meshesOf(root)) {
      const role = roleOf(o);
      rgbOnly(o.geometry);
      const glassy = GLASS.test(o.name);
      const swap = (m) => {
        if (!m || !m.isMeshStandardMaterial) return m;
        const n = matName(m), cut = m.alphaTest > 0 && !m.transparent;
        if (n.endsWith('#paint') && role !== 'decal' && (!primary.size || primary.has(shaderOf(n)) || !shaderOf(n))) {
          const p = new THREE.MeshPhysicalMaterial();
          THREE.MeshStandardMaterial.prototype.copy.call(p, m);
          Object.assign(p, { metalness: 0.3, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1, side: THREE.FrontSide });
          // a colour strip bound as the paint's picture (the game's trim palette) darkens panels: the paint is the colour
          const im = p.map?.image;
          if (im && Math.min(im.width || 0, im.height || 0) <= 32 && Math.max(im.width || 0, im.height || 0) >= 128) p.map = null;
          p.userData.sgPaint = true;
          m.dispose();
          return p;
        }
        const c = m.clone();
        c.side = cut ? THREE.DoubleSide : THREE.FrontSide;
        if (role === 'decal') {
          Object.assign(c, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.FrontSide });
        } else if ((m.transparent && !LAMP.test(n)) || glassy) {
          Object.assign(c, { transparent: true, opacity: Math.min(c.opacity, 0.35), roughness: 0.02, metalness: 0, envMapIntensity: 1.2, depthWrite: false });
          if (!c.map) c.color.set(0x20262c);
        } else if (m.transparent) {
          Object.assign(c, { opacity: Math.min(c.opacity, 0.7), roughness: 0.05, depthWrite: false });   // lamp lenses
        } else if (c.metalness >= 0.75) {
          Object.assign(c, { metalness: 1, roughness: Math.min(c.roughness, 0.15), envMapIntensity: 1.1 });   // chrome
        } else if (role === 'wheel' && c.roughness >= 0.7) {
          Object.assign(c, { metalness: 0, roughness: 0.92, envMapIntensity: 0.4 });   // tyre rubber
        } else c.envMapIntensity = 0.9;
        m.dispose();
        return c;
      };
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
      for (const m of [].concat(o.material)) if (m.color) m.userData.sgBase = m.color.clone();
      o.castShadow = role !== 'decal';
      o.receiveShadow = false;
      if (role === 'decal') o.renderOrder = 2;
    }
  }
  // the floor: a contact shadow always; on the high-detail setting a dark floor that takes the shadow
  stage() {
    for (const c of [...this.floor.children]) { this.floor.remove(c); c.geometry?.dispose(); c.material?.dispose(); }
    const car = this.vehicle?.root;
    if (!car) { this.render(); return; }
    car.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(car, true);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3()), y = box.min.y;
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(size.x * 1.35, size.z * 1.18), new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, toneMapped: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.set(c.x, y + 0.004, c.z); blob.renderOrder = 1;
    this.floor.add(blob);
    this.key.position.set(c.x + size.z * 0.5, y + size.z * 1.8, c.z + size.z * 0.8);
    this.key.target.position.copy(c);
    this.key.target.updateMatrixWorld();
    const r = Math.max(size.x, size.z) * 1.6;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(r, 64), new THREE.MeshBasicMaterial({ color: 0x0c0a12, transparent: true, opacity: 0.88, alphaMap: this.fadeTex, depthWrite: false, toneMapped: false }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(c.x, y, c.z);
    this.floor.add(floor);
    if (this.quality === 'hd') {
      const shade = new THREE.Mesh(new THREE.CircleGeometry(r, 64), new THREE.ShadowMaterial({ opacity: 0.45, depthWrite: false }));
      shade.rotation.x = -Math.PI / 2; shade.position.set(c.x, y + 0.002, c.z); shade.receiveShadow = true; shade.renderOrder = 1;
      this.floor.add(shade);
      const s = this.key.shadow.camera, e = Math.max(size.x, size.z) * 0.9;
      Object.assign(s, { left: -e, right: e, top: e, bottom: -e, near: 0.1, far: size.z * 6 });
      s.updateProjectionMatrix();
    }
    this.render();
  }
  // the body paint: the materials dress() marked as the primary paint ('#rrggbb' sRGB, null for the file's own)
  setPaint(rgb, draw = true) {
    if (!this.vehicle) return false;
    const c = colourOf(rgb);
    let n = 0;
    this.vehicle.root.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) if (m.userData.sgPaint) { m.color.copy(c || m.userData.sgBase || new THREE.Color(1, 1, 1)); n++; }
    });
    this.vehicle.colour = rgb ?? null;
    if (draw) this.render();
    return n > 0;
  }
  dispose() {
    for (const c of [...this.floor.children]) { this.floor.remove(c); c.geometry?.dispose(); c.material?.dispose(); }
    this.shadowTex?.dispose(); this.fadeTex?.dispose();
    super.dispose();
  }
}
