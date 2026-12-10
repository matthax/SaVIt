// Slots on disk (larp's XGameSave layout) and safe writes; checkpoints live in the vault.
//   <saves>\<user>\<config>\SARC0000~<fnv64>\v<N>\{0,1,manifest}
// larp loads the highest complete v<N> and deletes the older ones once it has. So every write here is a new v<N+1>
// (written to v<N+1>.new, then one rename, as larp commits), what it replaces is checkpointed first, and the
// autosave the game writes next replaces the current one for good unless it was checkpointed: hence capture().
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import * as C from './codec.mjs';
import * as J from './jsav.mjs';
import { SaveError } from './errors.mjs';
import { summary, applyEdits, brief } from './model.mjs';
import * as P from './platforms.mjs';

export const SLOTS = Array.from({ length: 16 }, (_, i) => `SARC${String(i).padStart(4, '0')}`);
export const AUTOSAVE = 'SARC0015';
export const slotLabel = (s) => (s === AUTOSAVE ? 'Autosave' : `Manual ${Number(s.slice(4)) + 1}`);
const AUTOSAVE_MARK = 0x10000;              // header 0x150 on the Autosave (save-garage); checked against real saves
const SETTLE_MS = 1500;                     // a version folder this fresh may still be being written
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

export function createStore({ savesDir, vault, gameProcesses = ['larp.exe'], live = true }) {
  // ---- the game ----
  let running = { at: 0, value: false };
  function gameRunning() {
    if (Date.now() - running.at < 2000) return Promise.resolve(running.value);
    return new Promise((res) => execFile('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true, maxBuffer: 8 << 20 }, (err, out) => {
      const names = new Set(err ? [] : out.split(/\r?\n/).map((l) => l.split('","')[0].replace(/^"/, '').toLowerCase()));
      running = { at: Date.now(), value: gameProcesses.some((p) => names.has(p.toLowerCase())) };
      res(running.value);
    }));
  }
  async function guardWrite() {
    if (live && await gameRunning()) throw new SaveError('The game is running. Save, quit to the desktop, then try again: the game would overwrite the change.');
  }

  // ---- folders ----
  // The folder holding the containers (Player~…, SARC…~…): the most recently used one if there are several.
  let providerCache = { at: 0, dir: null };
  function provider() {
    if (providerCache.dir && Date.now() - providerCache.at < 10000) return providerCache.dir;
    const found = [], stack = [[savesDir, 0]];
    while (stack.length) {
      const [d, depth] = stack.pop();
      let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
      if (ents.some((e) => e.isDirectory() && /^SARC\d{4}~[0-9a-f]{16}$/.test(e.name))) { found.push(d); continue; }
      if (depth < 4) for (const e of ents) if (e.isDirectory()) stack.push([path.join(d, e.name), depth + 1]);
    }
    if (!found.length) throw new SaveError(`no story saves under ${savesDir}`);
    const newest = (d) => Math.max(0, ...SLOTS.map((s) => { try { return fs.statSync(path.join(d, C.containerFolder(s))).mtimeMs; } catch { return 0; } }));
    providerCache = { at: Date.now(), dir: found.sort((a, b) => newest(b) - newest(a))[0] };
    return providerCache.dir;
  }
  const containerDir = (slot) => path.join(provider(), C.containerFolder(slot));
  function versions(dir) {
    let names; try { names = fs.readdirSync(dir); } catch { return { highest: 0, list: [] }; }
    const nums = names.map((n) => /^v([1-9]\d*)$/.exec(n)).filter(Boolean).map((m) => Number(m[1])).sort((a, b) => b - a);
    return { highest: nums[0] || 0, list: nums };
  }
  function latest(slot) {
    const dir = containerDir(slot), { highest, list } = versions(dir);
    for (const n of list) {
      const v = path.join(dir, `v${n}`);
      if (['0', '1', 'manifest'].every((f) => fs.existsSync(path.join(v, f)))) return { dir: v, n, highest };
    }
    return null;
  }
  const readVersion = (v) => ({ raw: fs.readFileSync(path.join(v, '0')), one: fs.readFileSync(path.join(v, '1')), man: fs.readFileSync(path.join(v, 'manifest')) });

  // decoded slot files, by path + mtime + size
  const cache = new Map();
  function decodeAt(dir) {
    const file = path.join(dir, '0'), st = fs.statSync(file), key = `${file}|${st.mtimeMs}|${st.size}`;
    if (cache.has(key)) return cache.get(key);
    const raw = fs.readFileSync(file), d = C.decode(raw);
    let short = null; try { short = brief(d.jsav); } catch { /* shown without numbers */ }
    const v = { raw, ...d, sha: sha256(raw), short, mtimeMs: st.mtimeMs, key };
    cache.set(key, v); if (cache.size > 40) cache.delete(cache.keys().next().value);
    return v;
  }

  function slotList() {
    return SLOTS.map((slot) => {
      const out = { slot, label: slotLabel(slot), exists: false };
      try {
        const l = latest(slot); if (!l) return out;
        const d = decodeAt(l.dir);
        Object.assign(out, { exists: true, version: l.n, title: d.header.title, savedAt: d.header.time, percent: d.header.percent,
          intact: d.intact, size: d.raw.length, short: d.short, sha: d.sha });
      } catch (e) { out.error = e.message; }
      return out;
    });
  }
  function slotDetail(slot) {
    if (!SLOTS.includes(slot)) throw new SaveError('unknown slot');
    const l = latest(slot); if (!l) throw new SaveError(`${slot} is empty`);
    const d = decodeAt(l.dir), { one, man } = readVersion(l.dir);
    return {
      slot, label: slotLabel(slot), version: l.n, dir: l.dir, header: d.header, sha: d.sha,
      checks: { header: d.headerOk, tag: d.tagOk, padding: d.padOk, sizes: d.sizesOk, companion: C.companion(d.raw).equals(one), manifest: C.manifest(slot).equals(man) },
      summary: summary(d.jsav),
    };
  }

  // ---- checkpoints ----
  function capture(slot, source, note = '') {
    const l = latest(slot); if (!l) throw new SaveError(`${slot} is empty`);
    const { raw, one, man } = readVersion(l.dir);
    return vault.add(raw, { source, note, version: l.n, one, manifest: man });
  }
  // Checkpoints every slot version not seen yet. Cheap when nothing changed (a few stat calls).
  const seen = new Map();
  function scan() {
    const made = [];
    for (const slot of SLOTS) {
      try {
        const l = latest(slot); if (!l) continue;
        const st = fs.statSync(path.join(l.dir, '0')), key = `${l.dir}|${st.mtimeMs}|${st.size}`;
        if (seen.get(slot) === key) continue;
        if (Date.now() - Math.max(st.mtimeMs, fs.statSync(l.dir).mtimeMs) < SETTLE_MS) continue;   // look again on the next event
        const cp = capture(slot, 'auto'); seen.set(slot, key);
        if (!cp.existing) made.push(cp);
      } catch { /* missing or half-written: next scan */ }
    }
    return made;
  }

  // Every story save under a folder (any layout: larp folders, backups, loose "0" files) goes into the vault.
  function importDir(dir) {
    const out = { added: 0, existing: 0, skipped: 0, errors: [] }, stack = [[dir, 0]];
    while (stack.length) {
      const [d, depth] = stack.pop();
      let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { out.errors.push(`${d}: ${e.message}`); continue; }
      for (const e of ents) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) { if (depth < 10 && e.name !== '_trash') stack.push([p, depth + 1]); continue; }
        if (e.name !== '0') continue;
        try {
          const raw = fs.readFileSync(p);
          if (raw.length < C.HDR || raw.toString('latin1', 0, 4) !== 'ASAV' || raw.readUInt32LE(8) !== 1) { out.skipped++; continue; }   // not a story save
          const sib = (f) => { try { return fs.readFileSync(path.join(d, f)); } catch { return null; } };
          const v = /^v(\d+)$/.exec(path.basename(d));
          const cp = vault.add(raw, { source: 'import', version: v ? Number(v[1]) : null, one: sib('1'), manifest: sib('manifest'), takenAt: Math.round(fs.statSync(p).mtimeMs) });
          cp.existing ? out.existing++ : out.added++;
        } catch (err) { out.errors.push(`${p}: ${err.message}`); }
      }
    }
    return out;
  }

  // ---- writes ----
  async function commit(slot, files) {
    await guardWrite();
    const cdir = containerDir(slot); fs.mkdirSync(cdir, { recursive: true });
    const n = versions(cdir).highest + 1, final = path.join(cdir, `v${n}`), tmp = `${final}.new`;
    if (fs.existsSync(final) || fs.existsSync(tmp)) throw new SaveError(`${final} exists already`);
    fs.mkdirSync(tmp);
    for (const [f, b] of Object.entries(files)) fs.writeFileSync(path.join(tmp, f), b);
    await guardWrite();
    fs.renameSync(tmp, final);
    const back = readVersion(final), d = C.decode(back.raw);
    if (!d.intact || !back.raw.equals(files['0']) || !C.companion(back.raw).equals(back.one)) throw new SaveError(`written ${final} does not read back`);
    return { slot, version: n, dir: final };
  }
  // A checkpoint back into a slot (its own or another), optionally as the newest save so Continue loads it.
  async function restore(id, target, { makeNewest = true } = {}) {
    if (!SLOTS.includes(target)) throw new SaveError('unknown slot');
    await guardWrite();
    const cp = vault.files(id), h = C.parseHeader(cp.raw), patch = {};
    if (target !== h.slot) {
      Object.assign(patch, { slot: target, index: Number(target.slice(4)), autosave: target === AUTOSAVE ? AUTOSAVE_MARK : 0 });
      const prefix = '(Autosave) ';
      if (target === AUTOSAVE && !h.title.startsWith(prefix)) patch.title = prefix + h.title;
      if (target !== AUTOSAVE && h.title.startsWith(prefix)) patch.title = h.title.slice(prefix.length);
    }
    if (makeNewest) patch.time = Math.floor(Date.now() / 1000);
    const raw = Object.keys(patch).length ? C.reseal(cp.raw, patch) : cp.raw;
    const files = { '0': raw, '1': Object.keys(patch).length ? C.companion(raw) : cp.one, manifest: C.manifest(target) };
    let before = null; try { if (latest(target)) before = capture(target, 'before-restore', `before restoring #${id}`); } catch (e) { throw new SaveError(`could not checkpoint ${target} first: ${e.message}`); }
    const res = await commit(target, files);
    const after = capture(target, 'restore', `from #${id}`);
    return { ...res, from: Number(id), resealed: Object.keys(patch), before: before?.id ?? null, after: after.id };
  }
  async function edit(slot, edits) {
    if (!SLOTS.includes(slot)) throw new SaveError('unknown slot');
    if (!Array.isArray(edits) || !edits.length) throw new SaveError('no edits');
    await guardWrite();
    const l = latest(slot); if (!l) throw new SaveError(`${slot} is empty`);
    const { raw, man } = readVersion(l.dir), d = C.decode(raw);
    if (!d.intact) throw new SaveError(`${slot} v${l.n} does not verify`);
    if (!C.manifest(slot).equals(man)) throw new SaveError('unexpected manifest');
    const { jsav, log } = applyEdits(d.jsav, edits);
    if (jsav.equals(d.jsav)) return { slot, unchanged: true, log };
    const raw2 = C.encode(jsav, raw);
    const what = log.map((x) => x.what).join('; ');
    const before = capture(slot, 'before-edit', what);
    const res = await commit(slot, { '0': raw2, '1': C.companion(raw2), manifest: man });
    const after = capture(slot, 'edit', what);
    return { ...res, log, before: before.id, after: after.id };
  }

  // ---- the Edit tab (lib/sg): reads of the areas, cached per save version, and every queued edit in one go ----
  const sgCache = new Map();   // `${sha}|${part}` -> read result
  async function sgRead(src, parts) {
    const d = source(src), sha = d.sha || `cp:${src}`, want = parts.filter((p) => !sgCache.has(`${sha}|${p}`));
    if (want.length) {
      const { read } = await import('./sg/apply.mjs');
      const got = await read(d.jsav, want);
      for (const [p, v] of Object.entries(got)) { if (!v?.error) sgCache.set(`${sha}|${p}`, v); else sgCache.delete(`${sha}|${p}`); got[p] = v; }
      while (sgCache.size > 200) sgCache.delete(sgCache.keys().next().value);
      return { sha, parts: Object.fromEntries(parts.map((p) => [p, sgCache.get(`${sha}|${p}`) ?? got[p]])) };
    }
    return { sha, parts: Object.fromEntries(parts.map((p) => [p, sgCache.get(`${sha}|${p}`)])) };
  }
  // the Outfit editor's check of an edit on src, nothing written: {pieces: {who: {slot: {garment: [codes]}}} | null,
  // problems: {who: {slot: [codes]}} | null, error: {code, detail, field} | null} (outfiteditor check_pieces and check)
  async function sgOutfitCheck(src, edit) {
    const d = source(src), X = await import('./sg/outfiteditor.mjs');
    const fail = (e) => { if (!e?.code) throw e; return { code: e.code, detail: e.detail ?? null, field: e.field ?? null }; };
    let pieces = null, problems = null, error = null;
    try { pieces = X.check_pieces(d.jsav, edit); } catch (e) { error = fail(e); }
    if (!error) try { problems = X.check(d.jsav, edit); } catch (e) { error = fail(e); }
    return { pieces, problems, error };
  }
  // the Wardrobe's Wear by hash: what Savit knows of one garment for who in src (equip.inspect: its slot, whether it is
  // owned and worn, how it's worn, what wearing it would take off), and with mode 'equip' or 'unequip' what doing so
  // would change (equip.preview) or the code it is refused with. Nothing is written: a change goes into the edit queue.
  async function sgEquip(src, { who, hash, mode, add, ack }) {
    const d = source(src), E = await import('./sg/equip.mjs');
    const out = { item: E.inspect(d.jsav, who, hash) };
    if (mode === 'equip' || mode === 'unequip') {
      try { out.preview = await nameParts(E.preview(d.jsav, { [who]: { [mode]: [hash], addIfMissing: !!add, acknowledgeUnverified: !!ack } })); }
      catch (e) { if (!e?.code) throw e; out.refused = e.code; }
    }
    return out;
  }
  // a shared outfit (a code, or an outfit file's text: outfitshare.read) read for src's Outfit editor: per outfit the
  // slots it can go into (options: the first empty one, and the slot picked in the editor when it holds an outfit),
  // each with the outfit fitted to it (outfitshare.fit: the sharer's flag and a name this save doesn't use put right)
  // and the outfit's allow switch on when pieces need it (allowFor: pieces the character can't be given, or the game
  // hasn't been seen writing for them), and names for its pieces. who, slot: the character and slot picked in the
  // editor. Nothing is written: a picked option goes into the edit queue and through the editor's check.
  async function sgOutfitImport(src, body) {
    const d = source(src), [X, Sh] = await Promise.all([import('./sg/outfiteditor.mjs'), import('./sg/outfitshare.mjs')]);
    const { outfits } = Sh.read(body), chars = X.read(d.jsav).characters;
    return { outfits: outfits.map((o) => {
      const c = chars.find((x) => x.key === o.character);
      const names = Object.fromEntries(o.kits.map(([g]) => [g, o.pieces?.[g] || X.piece_name(g) || null]));
      const base = { character: o.character, name: o.name || null, count: o.kits.length, names };
      if (!c || c.problem) return { ...base, options: [], problem: c?.problem || 'not_found' };
      const open = (x) => x && x.listed && !x.unknown && x.slot !== c.current?.slot;
      const picked = o.character === body.who ? c.slots.find((x) => x.slot === body.slot && open(x)) : null;
      const free = picked?.empty ? picked : c.slots.find((x) => open(x) && x.empty);
      const slots = [free, picked && !picked.empty ? picked : null].filter(Boolean);
      return { ...base, options: slots.map((sl) => {
        const [x, notes] = Sh.fit(o, c.labels.map((l) => l.hash), sl.flag ?? 0);
        let target = Sh.target(x), allowFor = [];
        if (target.kits.length) {
          try {
            const ps = X.check_pieces(d.jsav, { [o.character]: { slots: { [sl.slot]: target } } })[o.character][sl.slot];
            allowFor = Object.entries(ps).filter(([, v]) => v.includes('unowned_garment') || v.includes('unverified_garment')).map(([g]) => g);
          } catch { /* the editor's own check says what is wrong once it is queued */ }
          if (allowFor.length) target = Sh.target(x, true);
        }
        return { slot: sl.slot, n: c.slots.indexOf(sl) + 1, replaces: !sl.empty, target, notes, allowFor };
      }) };
    }) };
  }
  // a parked car of src as a vehicle share code and a one-car .sgvehicle.json file (vehicleshare.exportCar, build_file)
  async function sgVehicleExport(src, key) {
    const d = source(src), V = await import('./sg/vehicleshare.mjs');
    const r = V.exportCar(d.jsav, key);
    const label = [r.label, r.appName ? `"${r.appName}"` : ''].filter(Boolean).join(' ');
    return { code: r.code, file: V.build_file([{ ...r.car, label }]), label: r.label, plate: r.plate, appName: r.appName, length: r.length, dropped: r.dropped || null };
  }
  // shared cars (a code, or a .sgvehicle.json file's text: vehicleshare.read) held against src (vehicleshare.preview):
  // per car what it is, its summary (plate, app name, parts, upgrades, trunk) and why this save refuses it, if it does.
  // Nothing is written: a car the player puts in goes into the Garage edit (garage.shared) and its checks.
  async function sgVehicleImport(src, body) {
    const d = source(src), V = await import('./sg/vehicleshare.mjs');
    // a code pasted with the chat message around it: the first SGV<n>- token (Save Garage takes the bare code only)
    if (typeof body?.code === 'string' && !/^\s*[`'"<>]*\s*SGV\d/i.test(body.code)) {
      const m = /SGV\d{1,3}-[A-Za-z0-9_-]{4,}/i.exec(body.code);
      if (m) body = { ...body, code: m[0] };
    }
    return { cars: V.read(body).map((car) => {
      const p = V.preview(d.jsav, car);
      return { car: p.car, code: p.code, summary: p.summary, check: p.check, refused: p.refused, detail: p.detail, label: car.label || null, note: car.note || null };
    }) };
  }
  // the Stats area's filter: the stat rows of src whose value differs between the slots, a sign the game uses them (Save
  // Garage's varying_keys), as {group: [rows]}. The set of varying keys is cached per set of slot versions.
  let varies = null;
  async function sgVaries(src) {
    const [fl, sv] = await Promise.all([import('./sg/featurelib.mjs'), import('./sg/savedit.mjs')]);
    const rows = (jsav) => sv.stat_rows(new fl.Save(jsav).text(fl.STATS))[0];
    const all = SLOTS.filter((s) => latest(s)).map((s) => { try { return source(`slot:${s}`); } catch { return null; } }).filter((x) => x?.intact);
    const key = all.map((x) => x.sha).join(',');
    if (varies?.key !== key) {
      const seen = new Map();
      for (const x of all) {
        let gs; try { gs = rows(x.jsav); } catch { continue; }
        for (const [g, G] of Object.entries(gs)) for (let r = 0; r < G.value.length; r++) {
          const k = `${g}|${G.base[r]}|${G.qual[r]}|${G.owner[r]}`;
          let s = seen.get(k); if (!s) seen.set(k, (s = new Set())); s.add(String(G.value[r]));
        }
      }
      varies = { key, keys: new Set([...seen].filter(([, s]) => s.size > 1).map(([k]) => k)), slots: all.length };
    }
    const gs = rows(source(src).jsav);
    return { slots: varies.slots, groups: Object.fromEntries(Object.entries(gs).map(([g, G]) => [g, G.value.map((_, r) => r).filter((r) => varies.keys.has(`${g}|${G.base[r]}|${G.qual[r]}|${G.owner[r]}`))])) };
  }
  // Copy the queued edits of one save to others (Save Garage's copyedits): each edit matched by what it is in that save,
  // what that save can't take left out with the reason. Writes nothing: the page applies each target's edits through
  // sgEdit, with that target's sha, so every write keeps its checks and its before and after checkpoints. PC saves are
  // plain files, so there is no Autosave size cap (Save Garage's AUTOSAVE_MAX is the PS5 container's).
  async function sgCopy(from, targets, edits, sha = null) {
    if (!SLOTS.includes(from)) throw new SaveError('unknown slot');
    if (!edits || typeof edits !== 'object' || !Object.keys(edits).length) throw new SaveError('no edits');
    if (!Array.isArray(targets) || !targets.length) throw new SaveError('no saves to copy to');
    const src = source(`slot:${from}`);
    if (!src.intact) throw new SaveError(`${from} does not verify`);
    if (sha && src.sha !== sha) throw new SaveError('stale: the game wrote this save after you opened it. Your edits are still queued; look them over and copy again.');
    const { translate, count } = await import('./sg/copyedits.mjs');
    const out = [];
    for (const slot of [...new Set(targets)]) {
      if (!SLOTS.includes(slot)) throw new SaveError(`unknown slot ${slot}`);
      if (slot === from) continue;
      const one = { slot, label: slotLabel(slot) };
      try {
        if (!latest(slot)) throw new SaveError('empty');
        const d = source(`slot:${slot}`);
        if (!d.intact) throw new SaveError('does not verify');
        const [e, skipped] = await translate(src.jsav, d.jsav, edits);
        Object.assign(one, { sha: d.sha, edits: e, skipped, count: count(e) });
      } catch (e) { one.error = e.code || e.message; }
      out.push(one);
    }
    return { from, count: count(edits), targets: out };
  }
  // the Save data area: one level of a section (savebrowse.node), up to 200 members from offset
  async function sgNode(src, section, path, offset = 0) {
    if (!/^(0x)?[0-9a-f]{8}$/i.test(section || '')) throw new SaveError('bad section');
    if (!Array.isArray(path) || !(Number.isInteger(offset) && offset >= 0)) throw new SaveError('bad path or offset');
    const d = source(src), sb = await import('./sg/savebrowse.mjs');
    return { sha: d.sha || null, ...sb.node(d.jsav, parseInt(section.replace(/^0x/i, ''), 16), path, offset) };
  }
  // the garage's mod lines with the parts' names: the engine logs part words (Save Garage's page names them itself), and
  // a part from another car says so, as two models' parts can share a name
  async function nameParts(log) {
    const mods = log.some((x) => x.what === 'garage' && x.step === 'mods'), eq = log.some((x) => x.what === 'equip' && x.hash);
    const oe = log.some((x) => x.what === 'outfits' && x.slot && /^Outfit slot [0-9a-f]{8} /.test(x.label || ''));
    if (oe) {                                  // the Outfit editor's "Outfit slot 563e915a set": the slot's number, as the page shows it
      const O = await import('./sg/outfits.mjs');
      const num = new Map(O.SLOTS.filter((s) => O.OUTFIT_SLOTS.has(s)).map((s, i) => [s.toString(16).padStart(8, '0'), i + 1]));
      const pcs = (n) => (typeof n === 'number' ? `${n} ${n === 1 ? 'piece' : 'pieces'}` : n);
      log = log.map((x) => (x.what === 'outfits' && num.has(x.slot) && /^Outfit slot [0-9a-f]{8} /.test(x.label || '')
        ? { ...x, label: x.label.replace(/^Outfit slot [0-9a-f]{8}/, `Outfit slot ${num.get(x.slot)}`), from: pcs(x.from), to: pcs(x.to) } : x));
    }
    if (!mods && !eq) return log;
    const NAME = mods ? (await import('./sg/garagemods.mjs')).NAME() : null;
    const GN = eq ? await import('./sg/garmentnames.mjs') : null;
    return log.map((x) => {
      if (eq && x.what === 'equip' && x.hash && typeof x.label === 'string') {   // "Garment put on (Lucia): <its readable name>"
        const nm = GN.label(parseInt(x.hash, 16)), at = x.label.lastIndexOf(': ');
        return nm && at > 0 ? { ...x, label: `${x.label.slice(0, at)}: ${nm}` } : x;
      }
      if (x.what !== 'garage' || x.step !== 'mods') return x;
      if (!x.mods && /^\d+ parts out$/.test(x.from || '') && /^\d+ parts in$/.test(x.to || '')) {   // a Merge Cars swap: counts only
        const on = parseInt(x.to, 10), off = parseInt(x.from, 10), n = (k, w) => (k ? `${k} ${k === 1 ? 'part' : 'parts'} ${w}` : '');
        return { ...x, label: x.label.replace(/^Parts from other cars \(experimental\)/, 'Merge Cars (experimental)'), from: '', to: [n(on, 'put on'), n(off, 'taken off')].filter(Boolean).join(', ') };
      }
      const other = new Set(Object.values(x.partSwaps || {}).map((p) => p.part));
      const nm = (t) => (typeof t === 'string' ? t.replace(/\b[0-9a-f]{8}\b/g, (h) => (NAME.has(parseInt(h, 16)) ? NAME.get(parseInt(h, 16)) : h) + (other.has(h) ? ' (another car’s part)' : '')) : t);
      return { ...x, from: nm(x.from), to: nm(x.to) };
    });
  }
  // edits: lib/sg/apply.mjs's shape. sha: the version the page read; a save the game wrote since is refused (stale).
  async function sgEdit(slot, edits, { sha = null, dryRun = false, preview = false } = {}) {
    if (!SLOTS.includes(slot)) throw new SaveError('unknown slot');
    if (!edits || typeof edits !== 'object' || !Object.keys(edits).length) throw new SaveError('no edits');
    if (!dryRun) await guardWrite();
    const l = latest(slot); if (!l) throw new SaveError(`${slot} is empty`);
    const { raw, man } = readVersion(l.dir), d = C.decode(raw);
    if (!d.intact) throw new SaveError(`${slot} v${l.n} does not verify`);
    if (sha && sha256(raw) !== sha) throw new SaveError('stale: the game wrote this save after you opened it. Your edits are still queued; look them over and apply again.');
    if (!C.manifest(slot).equals(man)) throw new SaveError('unexpected manifest');
    const { apply, ps5Only, summarize: fold } = await import('./sg/apply.mjs');
    const ps5 = ps5Only(edits);
    if (ps5) { const err = new SaveError(`${ps5[0]}: ${ps5[1]}`); err.part = ps5[0]; throw err; }
    let jsav, log;
    try { [jsav, log] = await apply(d.jsav, edits); } catch (e) { const err = new SaveError(`${e.part ? `${e.part}: ` : ''}${e.message}${e.detail ? ` (${e.detail})` : ''}`); err.part = e.part; throw err; }
    log = fold(await nameParts(log));                // as the page lists it: the overall figure once, bulk stat lines counted
    const sections = sectionChanges(d.jsav, jsav);
    if (jsav.equals(d.jsav)) return { slot, unchanged: true, log, sections };
    const raw2 = C.encode(jsav, raw);
    if (!C.decode(raw2).intact) throw new SaveError('the edited save did not verify; nothing was written');
    if (dryRun) {
      // preview: the 100% checklist the edited save would show (Save Garage's /api/preview)
      let checklist;
      if (preview) {
        try { const r = (await import('./sg/checklist.mjs')).read(jsav); checklist = { overall: r.overall, complete: r.complete, of: r.of, lines: r.lines.map((x) => ({ key: x.key, value: x.value, of: x.of, percent: x.percent, done: x.done })) }; } catch { /* left out */ }
      }
      return { slot, dryRun: true, log, sections, bytes: { before: raw.length, after: raw2.length }, checklist };
    }
    const what = summarize(log);
    const before = capture(slot, 'before-edit', what);
    const res = await commit(slot, { '0': raw2, '1': C.companion(raw2), manifest: man });
    const after = capture(slot, 'edit', what);
    return { ...res, log, sections, before: before.id, after: after.id };
  }
  function sectionChanges(a, b) {
    const ea = J.entries(a), eb = J.entries(b), out = [];
    ea.forEach((e, i) => {
      const x = a.subarray(e.off, e.off + e.len), y = b.subarray(eb[i].off, eb[i].off + eb[i].len);
      if (!x.equals(y)) out.push({ id: C.hex8(e.id), before: x.length, after: y.length });
    });
    return out;
  }
  const summarize = (log) => {
    const parts = [...new Set(log.map((x) => x.label || x.what).filter(Boolean))];
    return parts.length > 4 ? `${parts.slice(0, 4).join('; ')} and ${parts.length - 4} more` : parts.join('; ');
  };

  // ---- data for the explorer and compare: "slot:SARC0015" or "cp:<id>" ----
  function source(src) {
    const m = /^(slot|cp):(\w+)$/.exec(src || ''); if (!m) throw new SaveError('bad source');
    if (m[1] === 'cp') { const d = vault.data(m[2]); return { header: d.header, jsav: d.jsav }; }
    if (!SLOTS.includes(m[2])) throw new SaveError('unknown slot');
    const l = latest(m[2]); if (!l) throw new SaveError('empty slot');
    const d = decodeAt(l.dir); return { header: d.header, jsav: d.jsav, raw: d.raw, intact: d.intact, sha: d.sha };
  }
  // ---- saves from other platforms (lib/platforms.mjs, experimental): files in, files out; nothing goes online ----
  // VIctory, Whiplash and other PC ports keep one layout, so a zip's platform is a guess: say only what's sure
  const PLATFORM_NAMES = { ps5: 'a PS5', xbox: 'an Xbox', victory: 'a PC port', whiplash: 'a PC port', pcport: 'a PC port' };
  // One save of a file from another platform, as a checkpoint: the game's own encrypted bytes kept when it came in its
  // container (only the version, the checksum and the trailer change), else packed under a header made for its slot.
  // Restore puts it into any slot, as for any checkpoint.
  async function platformImport(name, buf, id) {
    const ex = P.extract(name, buf, Number(id));
    let asav;
    if (ex.container) asav = P.fitSlot(ex.container, ex.slot, ex.jsav);
    else {
      let percent = 0;
      try { const o = (await import('./sg/checklist.mjs')).read(ex.jsav, null, false).overall; percent = Number(o.stored ?? o.computed) || 0; } catch { /* 0 */ }
      asav = P.makeAsav(ex.jsav, ex.slot, { version: P.XBOX, title: ex.title || null, percent });
    }
    const cp = vault.add(asav, { source: 'import', note: `From ${PLATFORM_NAMES[ex.platform] || 'another platform'}: ${ex.name}${ex.container ? '' : ', a header made for it'}` });
    return { checkpoint: cp, platform: ex.platform, slot: ex.slot, made: !ex.container };
  }
  const README = {
    xbox: (what, slot) => `GTA VI story save in the Xbox Series format, made by Savit: ${what}.\n\nEXPERIMENTAL: NOT TESTED ON AN XBOX.\n\n${slot}/Save Game Data      the save: the game's ASAV container, version 2 (Xbox)\n${slot}/Save Game Header    the 296-byte header the game keeps next to it\n\nOn an Xbox the game keeps these two blobs in a connected-storage container named ${slot}. There is no known way yet\nto copy a save to or from a retail Xbox Series console, so this is for tools that can, now or later.\n`,
    folder: (what, folder, n) => `GTA VI story save, made by Savit: ${what}.\n\nEXPERIMENTAL: NOT TESTED ON VICTORY, WHIPLASH OR OTHER PC PORTS. Keep a copy of your saves folder first.\n\nThe zip holds one slot's folder, ${folder}, with a newer version (v${n}) than the\none you have. With the game closed, copy the 7952987A folder in this zip into the game's data folder (the one that\nholds 7952987A), and let it merge with the folders there or replace that slot's folder. The game reads the newest\nversion. Savit dates the save with the time you made it, so it is the newest save the game lists.\n`,
  };
  // A save (a slot's newest file or a checkpoint) written for another platform: {name, data}. to: 'ps5' (the encrypted
  // file a PS5 keeps in its save image, for Garlic Manager on a jailbroken PS5), 'ps5-file' (the decrypted save, for
  // tools that encrypt it again), 'xbox' (the Save Game Data and Save Game Header blobs) or 'pc-folder' (the slot's
  // folder for VIctory, Whiplash or another PC port). slot: the slot it goes to there (its own by default).
  async function platformExport(src, to, slot) {
    const [{ repad }, { AUTOSAVE_MAX: SG_AUTOSAVE_MAX }] = await Promise.all([import('./sg/money.mjs'), import('./sg/savedit.mjs')]);
    const m = /^(slot|cp):(\w+)$/.exec(src || ''); if (!m) throw new SaveError('bad source');
    let raw;
    if (m[1] === 'cp') raw = vault.files(m[2]).raw;
    else { const s = source(src); if (!s.intact) throw new SaveError('this slot\'s save doesn\'t verify; export a checkpoint instead'); raw = s.raw; }
    raw = raw.subarray(0, P.parseHeader(raw).end);
    const [jsav, h] = P.decode(raw), dest = slot || h.slot;
    if (!P.STORY_RE.test(dest)) throw new SaveError('not a story slot');
    const what = `${dest}, "${h.title}"`, xbox = () => P.makeAsav(jsav, dest, { version: P.XBOX, container: raw, original: jsav });
    if (to === 'ps5') {
      if (dest === P.AUTOSAVE_SLOT && jsav.length > SG_AUTOSAVE_MAX) throw new SaveError(`too big for the Autosave on a PS5 (${jsav.length} bytes, at most ${SG_AUTOSAVE_MAX})`);
      return { name: P.nameFor(dest), data: P.ps5Container(P.makeAsav(jsav, dest, { version: P.PS5, container: raw, original: jsav }), jsav)[0] };
    }
    if (to === 'ps5-file') return { name: P.nameFor(dest), data: repad(jsav) };
    if (to === 'xbox') return { name: `${dest}-xbox.zip`, data: P.xboxZip(xbox(), dest, jsav, README.xbox(what, dest))[0] };
    if (to === 'pc-folder') {
      const folder = `${P.TITLE_ID}/${P.SAVES}${P.containerFolder(dest)}`;
      return { name: `Savit - ${dest} folder.zip`, data: P.slotFolderZip(P.newest(xbox(), jsav), dest, jsav, null, README.folder(what, folder, P.MERGE_VERSION))[0] };
    }
    throw new SaveError('unknown platform');
  }

  function checkpointDetail(id) {
    const d = vault.data(id);
    return { ...d.meta, header: d.header, summary: summary(d.jsav) };
  }

  return { live, gameRunning, provider, slotList, slotDetail, capture, scan, importDir, platformImport, platformExport, restore, edit, sgRead, sgNode, sgVaries, sgEdit, sgCopy, sgOutfitCheck, sgOutfitImport, sgEquip, sgVehicleExport, sgVehicleImport, source, checkpointDetail };
}
