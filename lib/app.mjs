// The local web app: settings, the vault, the save watcher, the HTTP API, live updates and background mode.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import zlib from 'node:zlib';
import * as C from './codec.mjs';
import * as J from './jsav.mjs';
import { SaveError } from './errors.mjs';
import { statRows, brief } from './model.mjs';
import { openVault } from './vault.mjs';
import { createStore, SLOTS, slotLabel } from './store.mjs';
import { outfitArt, MAX as ART_MAX } from './outfitart.mjs';
import * as P from './platforms.mjs';
import * as M3D from './sg/models3d.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = 'savit', OLD_APP = 'vi-save-manager';
export const VERSION = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
// Inside savit.exe (a Node single executable) the app's files are read-only inside the executable: it starts itself
// with its own path and no script, and runs from the folder the .exe is in.
export const SEA = (() => { try { return createRequire(import.meta.url)('node:sea').isSea(); } catch { return false; } })();
const SELF = SEA ? [] : [path.join(root, 'server.mjs')];
const RUN_DIR = SEA ? path.dirname(process.execPath) : root;
// Run from a copy of the repository, the files can be updated under a running server: the page then comes from the new
// files while the server is still the old one, and asks it for things it doesn't have. This is the version on disk when
// it differs from the one running (never in the exe, whose files are inside it).
export function versionOnDisk() {
  if (SEA) return null;
  try { const v = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version; return v && v !== VERSION ? v : null; } catch { return null; }
}
const LOCAL = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '.', 'AppData', 'Local');
const STARTUP_LNK = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'SaVIt.lnk');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webp': 'image/webp', '.mjs': 'text/javascript; charset=utf-8', '.md': 'text/plain; charset=utf-8' };

const flag = (args, name) => args.includes(`--${name}`);
const opt = (args, name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const openBrowser = (url) => execFile('explorer.exe', [url], { windowsHide: true }, () => {});

// Story save folders larp-style loaders keep under %LOCALAPPDATA%: <app>\data\<id>\saves\...\SARC0000~<hash>.
export function findSaveFolders() {
  const out = [];
  let apps; try { apps = fs.readdirSync(LOCAL, { withFileTypes: true }); } catch { return out; }
  for (const a of apps) {
    if (!a.isDirectory()) continue;
    const data = path.join(LOCAL, a.name, 'data');
    let ids; try { ids = fs.readdirSync(data, { withFileTypes: true }); } catch { continue; }
    for (const id of ids) {
      const saves = path.join(data, id.name, 'saves');
      if (!id.isDirectory() || !fs.existsSync(saves)) continue;
      let newest = 0, slots = 0;
      const walk = (d, depth) => {
        let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
        for (const e of ents) {
          if (!e.isDirectory()) continue;
          if (/^SARC\d{4}~[0-9a-f]{16}$/.test(e.name)) { slots++; try { newest = Math.max(newest, fs.statSync(path.join(d, e.name)).mtimeMs); } catch { /* gone */ } }
          else if (depth < 4) walk(path.join(d, e.name), depth + 1);
        }
      };
      walk(saves, 0);
      if (slots) out.push({ dir: saves, app: a.name, slots, lastSaved: Math.round(newest) });
    }
  }
  return out.sort((a, b) => b.lastSaved - a.lastSaved);
}

async function ping(port) {
  try { const r = await fetch(`http://127.0.0.1:${port}/api/status`, { signal: AbortSignal.timeout(800) }); const j = await r.json(); return j.app === APP || j.app === OLD_APP ? j : null; } catch { return null; }
}
// A different version (or the app from before the rename) is running: ask it to stop so this one takes over.
async function stopOther(port, running) {
  if (!running || (running.app === APP && running.version === VERSION)) return running;
  try { await fetch(`http://127.0.0.1:${port}/api/quit`, { method: 'POST', headers: { 'x-vi': '1', 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(1500) }); } catch { /* it may drop the connection as it exits */ }
  for (let i = 0; i < 50 && (await ping(port)); i++) await new Promise((r) => setTimeout(r, 100));
  return ping(port);
}
// Before 0.3.0 (the rename to SaVIt) the data folder was %LOCALAPPDATA%\vi-save-manager. It moves once nothing has it open.
const NEW_DATA = path.join(LOCAL, APP), OLD_DATA = path.join(LOCAL, OLD_APP);
const defaultDataDir = () => (!fs.existsSync(NEW_DATA) && fs.existsSync(OLD_DATA) ? OLD_DATA : NEW_DATA);
function moveOldData(dir) {
  if (dir !== OLD_DATA || fs.existsSync(NEW_DATA)) return dir;
  try { fs.renameSync(OLD_DATA, NEW_DATA); return NEW_DATA; } catch { return OLD_DATA; }
}

export async function main(args) {
  const chosen = opt(args, 'data') || process.env.VI_DATA;
  let dataDir = path.resolve(chosen || defaultDataDir());
  fs.mkdirSync(dataDir, { recursive: true });
  let settingsFile = path.join(dataDir, 'settings.json');
  const readSettings = () => { try { return JSON.parse(fs.readFileSync(settingsFile, 'utf8')); } catch { return {}; } };
  let settings = readSettings();
  const port = Number(opt(args, 'port') || process.env.PORT || settings.port || 5177);
  const url = `http://localhost:${port}/`;

  // --daemon: make sure one runs in the background, then leave
  if (flag(args, 'daemon')) {
    if (!(await stopOther(port, await ping(port)))) {
      const child = spawn(process.execPath, [...SELF, '--background', ...args.filter((a) => a !== '--daemon' && a !== '--open')],
        { detached: true, stdio: 'ignore', windowsHide: true, cwd: RUN_DIR });
      child.unref();
      for (let i = 0; i < 50 && !(await ping(port)); i++) await new Promise((r) => setTimeout(r, 100));
      if (!(await ping(port))) { console.error(`It did not start; see ${path.join(dataDir, 'log.txt')}`); process.exit(1); }
    }
    if (flag(args, 'open')) openBrowser(url);
    return;
  }
  if (await stopOther(port, await ping(port))) {
    console.log(`Already running on ${url}`);
    if (flag(args, 'open')) openBrowser(url);
    return;
  }
  if (!chosen) { dataDir = moveOldData(dataDir); settingsFile = path.join(dataDir, 'settings.json'); }

  const background = flag(args, 'background');
  const logFile = path.join(dataDir, 'log.txt');
  const log = (...m) => {
    const line = `${new Date().toISOString()} ${m.join(' ')}`;
    if (!background) console.log(line);
    else { try { if (fs.existsSync(logFile) && fs.statSync(logFile).size > 1 << 20) fs.renameSync(logFile, `${logFile}.1`); fs.appendFileSync(logFile, line + '\r\n'); } catch { /* no log */ } }
  };

  // ---- the saves folder, the vault, the store ----
  let folders = findSaveFolders();
  const pickSaves = () => opt(args, 'saves') || process.env.VI_SAVES || settings.savesDir || folders[0]?.dir || path.join(LOCAL, 'CNF-Larp-Community', 'data');
  const vault = openVault(path.join(dataDir, 'vault.db'), { summarize: brief });
  let savesDir, store;
  const setSaves = (dir) => {
    savesDir = path.resolve(dir);
    const live = folders.some((f) => path.resolve(f.dir).toLowerCase() === savesDir.toLowerCase());
    store = createStore({ savesDir, vault, live, gameProcesses: settings.gameProcesses || ['larp.exe'] });
  };
  setSaves(pickSaves());
  const art = outfitArt(path.join(dataDir, 'outfit-art'));       // your own outfit photos (the Outfit editor)

  // ---- names (bundled + yours) and places ----
  const bundledNames = path.join(root, 'data', 'names.txt'), userNames = path.join(dataDir, 'names.txt'), placesFile = path.join(dataDir, 'places.json');
  const readText = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
  function namesMap() {
    const map = {};
    for (const line of (readText(userNames) + '\n' + readText(bundledNames)).split(/\r?\n/)) {
      const s = line.trim(); if (!s || s.startsWith('#')) continue;
      map[C.hex8(C.joaat(Buffer.from(s, 'latin1')))] ??= s;           // field names: hashed as written
      map[C.hex8(C.hashName(s))] ??= s;                                // names used as values: lower case
    }
    return map;
  }
  const readPlaces = () => { try { return JSON.parse(fs.readFileSync(placesFile, 'utf8')); } catch { return []; } };
  function writePlaces(list) {
    if (!Array.isArray(list) || list.length > 5000) throw new SaveError('places must be a list');
    const ok = list.map((p) => ({ name: String(p?.name ?? '').trim().slice(0, 60), x: Number(p?.x), y: Number(p?.y), z: Number(p?.z) }))
      .filter((p) => p.name && [p.x, p.y, p.z].every(Number.isFinite));
    fs.writeFileSync(placesFile, JSON.stringify(ok, null, 2)); return ok;
  }

  // ---- start at sign-in (a shortcut in the Startup folder that runs --daemon) ----
  const autostart = () => fs.existsSync(STARTUP_LNK);
  function setAutostart(on) {
    if (!on) { fs.rmSync(STARTUP_LNK, { force: true }); return Promise.resolve(false); }
    const ps = '$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:VI_LNK); $s.TargetPath = $env:VI_NODE; $s.Arguments = $env:VI_ARGS; '
      + '$s.WorkingDirectory = $env:VI_DIR; $s.WindowStyle = 7; $s.Description = \'SaVIt: checkpoints GTA VI saves in the background\'; $s.Save()';
    const extra = opt(args, 'data') ? ` --data "${dataDir}"` : '';
    return new Promise((ok, bad) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      windowsHide: true, env: { ...process.env, VI_LNK: STARTUP_LNK, VI_NODE: process.execPath, VI_ARGS: `${SEA ? '' : `"${SELF[0]}" `}--daemon${extra}`, VI_DIR: RUN_DIR },
    }, (err, _o, e) => (err ? bad(new SaveError(`could not create the startup shortcut: ${e || err.message}`)) : ok(true))));
  }

  // ---- live updates (server-sent events) ----
  const clients = new Set();
  const emit = (type, data = {}) => { const m = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`; for (const c of clients) c.write(m); };
  setInterval(() => { for (const c of clients) c.write(': ping\n\n'); }, 25000).unref();
  let lastRunning = null;
  setInterval(async () => {
    if (!clients.size) return;
    const r = await store.gameRunning();
    if (r !== lastRunning) { lastRunning = r; emit('status', { gameRunning: r }); }
  }, 3000).unref();

  // ---- watching the saves folder ----
  let watcher = null, scanTimer = null;
  function scanNow() {
    try {
      const made = store.scan();
      if (made.length) { log(`checkpointed ${made.map((c) => `#${c.id} ${c.slot} "${c.title}" (${c.kind})`).join(', ')}`); emit('checkpoints', { added: made.map((c) => c.id) }); }
    } catch (e) { log('scan:', e.message); }
  }
  const kick = () => { clearTimeout(scanTimer); scanTimer = setTimeout(() => { emit('slots'); scanNow(); }, 2000); };
  function watch() {
    watcher?.close(); watcher = null;
    try { watcher = fs.watch(savesDir, { recursive: true }, kick); watcher.on('error', () => { watcher = null; }); } catch { /* not there yet: the timer below retries */ }
  }
  watch(); scanNow();
  setInterval(() => { if (!watcher) watch(); scanNow(); }, 30000).unref();

  // ---- API ----
  const status = async () => ({
    app: APP, version: VERSION, savesDir, live: store.live, gameRunning: await store.gameRunning(), dataDir, background, autostart: autostart(),
    vault: vault.stats(), saveFolders: folders, port,
    models3d: models3d(), onDisk: versionOnDisk(),
  });
  // the 3D views (lib/sg/models3d.mjs): off until the player turns them on; on, where the page reads Save Garage's models
  const models3d = () => ({ on: settings.models3d?.on === true, base: M3D.settings(M3D.savitConfig(settings)).assetsBase });
  const routes = {
    'GET /api/status': status,
    'GET /api/models3d': () => M3D.index(M3D.savitConfig(settings)),
    'GET /api/slots': () => store.slotList(),
    'GET /api/slot': (q) => store.slotDetail(q.get('slot')),
    'GET /api/checkpoints': () => vault.list(),
    'GET /api/checkpoint': (q) => store.checkpointDetail(q.get('id')),
    'POST /api/checkpoints': (q, b) => { const c = store.capture(b.slot, 'manual', String(b.note || '')); if (b.note && c.existing && !c.note) vault.setNote(c.id, b.note); emit('checkpoints', { added: [c.id] }); return c; },
    'PUT /api/checkpoints': (q, b) => { const c = vault.setNote(b.id, b.note); emit('checkpoints', {}); return c; },
    'POST /api/trash': (q, b) => { const n = vault.trash(ids(b)); emit('checkpoints', {}); return { trashed: n }; },
    'POST /api/untrash': (q, b) => { const n = vault.untrash(ids(b)); emit('checkpoints', {}); return { restored: n }; },
    'POST /api/empty-trash': () => { const n = vault.emptyTrash(); emit('checkpoints', {}); return { deleted: n, vault: vault.stats() }; },
    'POST /api/thin': (q, b) => { if (b.slot && !SLOTS.includes(b.slot)) throw new SaveError('unknown slot'); const r = vault.thin(b.keep, b.slot || null); emit('checkpoints', {}); return r; },
    'POST /api/restore': async (q, b) => { const r = await store.restore(b.id, b.target, { makeNewest: b.makeNewest !== false }); emit('slots'); emit('checkpoints', {}); return r; },
    'POST /api/edit': async (q, b) => { const r = await store.edit(b.slot, b.edits); emit('slots'); emit('checkpoints', {}); return r; },
    // the Edit tab: GET /api/sg/read?src=slot:SARC0002&parts=money,guns  ->  {sha, parts: {money: {...}, guns: {...}}}
    'GET /api/sg/read': (q) => store.sgRead(q.get('src'), String(q.get('parts') || '').split(',').filter(Boolean)),
    // the Wardrobe area's garments, the same for every save
    'GET /api/outfit-art': () => art.manifest(),
    'POST /api/outfit-art/remove': (q, b) => art.remove(b.key),
    'GET /api/sg/wardrobe': async () => (await import('./sg/apply.mjs')).wardrobeCatalog(),
    // the Mod shop's parts from other cars for a model, and with donor that car's parts graded (garage.partswap_catalogue)
    'GET /api/sg/equip': (q) => store.sgEquip(q.get('src'), { who: q.get('who'), hash: q.get('hash'), mode: q.get('mode'), add: q.get('add') === '1', ack: q.get('ack') === '1' }),
    'GET /api/sg/partswap': async (q) => (await import('./sg/garage.mjs')).partswap_catalogue(q.get('model'), q.get('donor') || null),
    // Merge Cars (Save Garage's My Mods): every model's parts for a car, a donor's parts, and the car's own parts named
    'GET /api/sg/mergecars': async (q) => {
      const MC = await import('./mergecars.mjs'), out = MC.catalogue(q.get('model'), q.get('donor') || null);
      if (q.get('words') !== null) out.onCar = MC.describe(q.get('model'), q.get('words').split(',').filter(Boolean));
      return out;
    },
    // the Stats area: GET /api/sg/varies?src=slot:SARC0002  ->  {slots, groups: {group: [rows whose value differs between the slots]}}
    'GET /api/sg/varies': (q) => store.sgVaries(q.get('src')),
    // the Save data area: GET /api/sg/node?src=slot:SARC0002&section=0x0635cbd9&path=["$data"]&offset=0
    'GET /api/sg/node': (q) => { let p; try { p = JSON.parse(q.get('path') || '[]'); } catch { throw new SaveError('bad path'); } return store.sgNode(q.get('src'), q.get('section'), p, Number(q.get('offset') || 0)); },
    // {slot, sha, edits, dryRun}: dryRun answers the log and the sections it would change, writing nothing
    'POST /api/sg/apply': async (q, b) => {
      const r = await store.sgEdit(b.slot, b.edits, { sha: b.sha || null, dryRun: Boolean(b.dryRun), preview: Boolean(b.preview) });
      if (!b.dryRun && !r.unchanged) { emit('slots'); emit('checkpoints', {}); }
      return r;
    },
    // {from, sha, edits, to: [slots]}  ->  {count, targets: [{slot, label, sha, edits, skipped, count} | {slot, label, error}]}: writes nothing
    // the Outfit editor: {src, edit} -> each piece's status and the edit's problems, writing nothing
    'POST /api/sg/outfit-check': (q, b) => store.sgOutfitCheck(b.src, b.edit),
    // an outfit file (Save Garage's export format) -> {who, slot, target}, bad_export when it isn't one
    'POST /api/sg/outfit-import': (q, b) => store.sgOutfitImport(b.src, b),
    'POST /api/sg/vehicle-export': (q, b) => store.sgVehicleExport(b.src, b.key),
    'POST /api/sg/vehicle-import': (q, b) => store.sgVehicleImport(b.src, b),
    // one outfit -> its share code, or outfits -> an outfit file's text (outfitshare.encode, build_file)
    'POST /api/sg/outfit-share': async (q, b) => {
      const Sh = await import('./sg/outfitshare.mjs'), os = Array.isArray(b?.outfits) ? b.outfits : [];
      if (b?.as === 'code' && os.length === 1) return { code: Sh.encode(os[0].character, os[0].kits, os[0].label, os[0].flag ?? 0) };
      if (b?.as === 'file' && os.length) return { file: Sh.build_file(os) };
      throw new Error('bad_request');
    },
    'POST /api/sg/copy': (q, b) => store.sgCopy(b.from, b.to, b.edits, b.sha || null),
    'POST /api/import': (q, b) => { if (!b.dir || !fs.existsSync(b.dir)) throw new SaveError('no such folder'); const r = store.importDir(path.resolve(b.dir)); emit('checkpoints', {}); return r; },
    'GET /api/sections': (q) => { const d = store.source(q.get('src')); return J.entries(d.jsav).map((e, i) => ({ i, id: C.hex8(e.id), len: e.len })); },
    'GET /api/section': (q) => { const d = store.source(q.get('src')); return { text: J.section(d.jsav, Number(q.get('i'))).toString('utf8') }; },
    'GET /api/stats': (q) => statRows(store.source(q.get('src')).jsav),
    'GET /api/diff': (q) => diff(store.source(q.get('a')).jsav, store.source(q.get('b')).jsav),
    'GET /api/names': () => ({ text: readText(userNames), bundled: readText(bundledNames).split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).length, map: namesMap() }),
    'PUT /api/names': (q, b) => { if (typeof b.text !== 'string') throw new SaveError('text missing'); fs.writeFileSync(userNames, b.text.replace(/\r?\n/g, '\r\n')); return { map: namesMap() }; },
    'GET /api/places': () => readPlaces(),
    'PUT /api/places': (q, b) => writePlaces(b.places),
    'PUT /api/settings': async (q, b) => {
      if (b.savesDir !== undefined) {
        const dir = String(b.savesDir || '');
        if (dir && !fs.existsSync(dir)) throw new SaveError('no such folder');
        settings = { ...readSettings(), savesDir: dir || undefined }; fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2));
        folders = findSaveFolders(); setSaves(pickSaves()); watch(); scanNow(); emit('slots');
      }
      if (b.autostart !== undefined) await setAutostart(!!b.autostart);
      if (b.models3d !== undefined) {           // {on}: the 3D views, which read Save Garage's models from savegarage.dev
        if (typeof b.models3d?.on !== 'boolean') throw new SaveError('models3d.on must be true or false');
        const cur = readSettings();
        settings = { ...cur, models3d: { ...(cur.models3d || {}), on: b.models3d.on } }; fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2));
      }
      emit('status'); return status();
    },
    'POST /api/rescan': () => { folders = findSaveFolders(); scanNow(); emit('slots'); return status(); },
    'POST /api/quit': () => { setTimeout(() => process.exit(0), 200); return { bye: true }; },
    // after an update on disk: a new start from the files, which asks this older one to quit and takes over in the
    // background with the same options (its version differs, so it doesn't mistake this one for itself)
    'POST /api/restart': () => {
      const v = versionOnDisk();
      if (!v) throw new SaveError('already up to date: nothing to restart into');
      spawn(process.execPath, [...SELF, '--daemon', ...args.filter((a) => !['--background', '--daemon', '--open'].includes(a))],
        { detached: true, stdio: 'ignore', windowsHide: true, cwd: RUN_DIR }).unref();
      log(`restarting into ${v}`);
      return { restarting: v };
    },
  };
  const ids = (b) => { const l = Array.isArray(b.ids) ? b.ids.map(Number).filter(Number.isInteger) : []; if (!l.length) throw new SaveError('no checkpoints given'); return l; };
  function diff(a, b) {
    const ea = J.entries(a), eb = J.entries(b), out = [], max = 20000; let total = 0;
    const byId = new Map(eb.map((e, i) => [e.id, i]));
    for (const [i, e] of ea.entries()) {
      const k = byId.get(e.id);
      if (k === undefined) { out.push({ i, id: C.hex8(e.id), onlyIn: 'a', changes: [] }); continue; }
      const sa = J.section(a, i), sb = J.section(b, k);
      if (sa.equals(sb)) continue;
      const ch = J.diff(J.parseBig(sa.toString('utf8')), J.parseBig(sb.toString('utf8')), [], [], max - total);
      total += ch.length; out.push({ i, id: C.hex8(e.id), changes: ch });
      if (total >= max) break;
    }
    for (const e of eb) if (!ea.some((x) => x.id === e.id)) out.push({ id: C.hex8(e.id), onlyIn: 'b', changes: [] });
    return { sections: out, total, truncated: total >= max };
  }

  const json = (res, code, body) => {
    let out = Buffer.from(JSON.stringify(body, (k, v) => (typeof v === 'bigint' ? v.toString() : v)));
    const head = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
    // the checkpoint list grows with the playthrough: gzip keeps thousands of entries quick to send
    if (out.length > 32768 && /\bgzip\b/.test(res.req?.headers['accept-encoding'] || '')) { out = zlib.gzipSync(out, { level: 4 }); head['content-encoding'] = 'gzip'; head.vary = 'accept-encoding'; }
    res.writeHead(code, head);
    res.end(out);
  };
  const readBody = (req) => new Promise((ok, bad) => {
    let b = ''; req.on('data', (c) => { b += c; if (b.length > 4e6) bad(new SaveError('body too large')); });
    req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch { bad(new SaveError('bad JSON')); } });
  });
  // a binary body (an image), refused past max bytes
  const readRaw = (req, max, tooBig = 'bad_image') => new Promise((ok, bad) => {
    const parts = []; let n = 0, over = false;
    req.on('data', (c) => { if (over) return; n += c.length; if (n > max) { over = true; bad(new SaveError(tooBig)); req.resume(); } else parts.push(c); });
    req.on('end', () => { if (!over) ok(Buffer.concat(parts)); });
    req.on('error', bad);
  });
  const server = http.createServer(async (req, res) => {
    try {
      const host = (req.headers.host || '').replace(/:\d+$/, '');
      if (!['127.0.0.1', 'localhost'].includes(host)) return json(res, 403, { error: 'local only' });     // no DNS rebinding
      const u = new URL(req.url, 'http://localhost');
      if (u.pathname === '/api/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
        res.write('retry: 2000\n\n'); clients.add(res); req.on('close', () => clients.delete(res));
        return;
      }
      if (u.pathname.startsWith('/api/')) {
        if (req.method !== 'GET' && req.headers['x-vi'] !== '1') return json(res, 403, { error: 'missing x-vi header' });   // no cross-site writes
        if (req.method === 'POST' && u.pathname === '/api/outfit-art') return json(res, 200, art.save(u.searchParams.get('key'), await readRaw(req, ART_MAX)));
        // saves from other platforms (lib/platforms.mjs): the file comes up as the body, and nothing leaves this computer
        if (req.method === 'POST' && (u.pathname === '/api/platform/inspect' || u.pathname === '/api/platform/import')) {
          const name = String(u.searchParams.get('name') || '').slice(0, 260), buf = await readRaw(req, P.MAX_UPLOAD, 'that file is too big for a save (64 MB at most)');
          if (u.pathname === '/api/platform/inspect') return json(res, 200, P.inspect(name, buf));
          const r = await store.platformImport(name, buf, u.searchParams.get('id')); emit('checkpoints', {}); return json(res, 200, r);
        }
        if (req.method === 'GET' && u.pathname === '/api/platform/export') {
          const f = await store.platformExport(u.searchParams.get('src'), u.searchParams.get('to'), u.searchParams.get('slot') || null);
          res.writeHead(200, { 'content-type': f.name.endsWith('.zip') ? 'application/zip' : 'application/octet-stream', 'content-length': f.data.length,
            'content-disposition': `attachment; filename="${f.name.replace(/[^\w .-]/g, '_')}"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
          return res.end(f.data);
        }
        if (req.method === 'GET' && u.pathname.startsWith('/api/outfit-art/file/')) {     // a stored photo, checked by its bytes
          const f = art.file(decodeURIComponent(u.pathname.slice('/api/outfit-art/file/'.length)));
          if (!f) return json(res, 404, { error: 'no such photo' });
          res.writeHead(200, { 'content-type': f.type, 'content-length': f.buf.length, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' });
          return res.end(f.buf);
        }
        const fn = routes[`${req.method} ${u.pathname}`]; if (!fn) return json(res, 404, { error: 'no such route' });
        const b = req.method === 'GET' ? {} : await readBody(req);
        return json(res, 200, await fn(u.searchParams, b));
      }
      // the page's files, and the map from Save Garage's data (/sg-map/: data/sg/map, the World area's picture of Leonida)
      const map = u.pathname.startsWith('/sg-map/'), base = path.resolve(root, map ? 'data/sg/map' : 'public');
      const rel = u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname.slice(map ? '/sg-map/'.length : 1));
      const file = path.resolve(base, rel);
      if (!file.startsWith(base + path.sep) || !fs.existsSync(file)) { res.writeHead(404); return res.end('not found'); }
      const st = fs.statSync(file), etag = `"${VERSION}-${st.size}-${Math.round(st.mtimeMs)}"`;
      if (req.headers['if-none-match'] === etag) { res.writeHead(304); return res.end(); }
      if (path.extname(file) === '.html') {     // the page's policy: it changes with the 3D switch, so no etag
        const html = fs.readFileSync(file);
        res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-store', 'content-security-policy': M3D.page_csp(html, M3D.savitConfig(settings)),
          'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
        return res.end(html);
      }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', etag, 'cache-control': 'no-cache' });
      if (SEA) res.end(fs.readFileSync(file)); else fs.createReadStream(file).pipe(res);
    } catch (e) {
      if (!(e instanceof SaveError) && !(e instanceof C.SaveError)) log('error:', e.stack || e.message);
      json(res, 400, { error: e.message });
    }
  });
  server.on('error', (e) => { log(e.code === 'EADDRINUSE' ? `port ${port} is taken by another program; start with --port <n>` : e.message); process.exit(1); });
  server.listen(port, '127.0.0.1', () => {
    const s = vault.stats();
    log(`SaVIt ${VERSION} on ${url}${background ? ' (background)' : ''}`);
    log(`  saves: ${savesDir}${store.live ? '' : ' (not a game folder: writes allowed while the game runs)'}`);
    log(`  vault: ${s.file} (${s.checkpoints} checkpoints)`);
    if (flag(args, 'open')) openBrowser(url);
  });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { vault.close(); process.exit(0); });
}

export { slotLabel };
