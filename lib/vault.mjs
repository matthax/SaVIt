// The vault: every checkpoint in one SQLite file.
//
// A checkpoint is a save's 0x170-byte header plus its decoded data (JSAV). The data is stored zstd-compressed, either
// whole (a keyframe, ~150 KB) or as a delta: zstd with a keyframe's data as the dictionary (usually 0.3-25 KB, against
// ~300 KB for the game's file). Deltas only ever point at a keyframe, never at another delta, so reading any
// checkpoint is at most two decompressions.
//
// The game's file is rebuilt from header + data byte for byte (its LZ4, encryption and tag are deterministic), and
// that is checked against the file's SHA-256 before a checkpoint is committed. A save that doesn't rebuild exactly
// (written by another tool) is stored as the file itself.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import * as C from './codec.mjs';
import { SaveError } from './errors.mjs';

const KEY = 0, DELTA = 1, FILE = 2;
const KIND = ['keyframe', 'delta', 'file'];
const NEW_KEYFRAME = 0.25;          // a delta bigger than this share of its keyframe starts a new keyframe
const SCHEMA = 1;
const zc = zlib.constants;
const zstd = (buf, level, dictionary) => zlib.zstdCompressSync(buf, {
  params: { [zc.ZSTD_c_compressionLevel]: level, [zc.ZSTD_c_windowLog]: 23, [zc.ZSTD_c_checksumFlag]: 1 },
  ...(dictionary ? { dictionary } : {}),
});
const unzstd = (buf, dictionary) => zlib.zstdDecompressSync(buf, dictionary ? { dictionary } : {});
const sha256 = (b) => crypto.createHash('sha256').update(b).digest();
const asBuf = (u) => (u ? Buffer.from(u.buffer, u.byteOffset, u.byteLength) : null);

export const SOURCES = ['auto', 'manual', 'before-edit', 'edit', 'before-restore', 'restore', 'import'];

export function openVault(file, { summarize = () => null } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA auto_vacuum = INCREMENTAL');           // only takes effect on a new file
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000');
  const version = db.prepare('PRAGMA user_version').get().user_version;
  if (version > SCHEMA) throw new SaveError(`${file} was made by a newer version of this app`);
  if (version < 1) {
    db.exec(`
      CREATE TABLE blobs (
        id    INTEGER PRIMARY KEY,
        kind  INTEGER NOT NULL,                 -- 0 keyframe, 1 delta, 2 whole file
        base  INTEGER REFERENCES blobs(id),     -- the keyframe a delta was made against
        size  INTEGER NOT NULL,                 -- bytes once decompressed
        data  BLOB NOT NULL
      );
      CREATE TABLE checkpoints (
        id        INTEGER PRIMARY KEY,
        sha256    BLOB NOT NULL UNIQUE,         -- of the game's file "0"
        slot      TEXT NOT NULL,
        title     TEXT NOT NULL,
        saved_at  INTEGER NOT NULL,             -- the save's own time (unix seconds)
        percent   REAL,
        taken_at  INTEGER NOT NULL,             -- when the checkpoint was taken (unix ms)
        source    TEXT NOT NULL,
        note      TEXT NOT NULL DEFAULT '',
        version   INTEGER,                      -- the v<N> folder it came from
        size      INTEGER NOT NULL,             -- bytes of "0"
        header    BLOB NOT NULL,
        blob      INTEGER NOT NULL REFERENCES blobs(id),
        one       BLOB,                         -- "1" and manifest, only when they aren't the ones the app derives
        manifest  BLOB,
        summary   TEXT,                         -- JSON: money, criminal profile, position (for lists, no decoding)
        trashed_at INTEGER
      );
      CREATE INDEX checkpoints_slot ON checkpoints(slot, saved_at);
      CREATE INDEX checkpoints_taken ON checkpoints(taken_at);
      CREATE INDEX blobs_base ON blobs(base);
      PRAGMA user_version = ${SCHEMA};`);
  }

  const q = {
    bySha: db.prepare('SELECT id FROM checkpoints WHERE sha256 = ?'),
    row: db.prepare('SELECT * FROM checkpoints WHERE id = ?'),
    blob: db.prepare('SELECT id, kind, base, size, data FROM blobs WHERE id = ?'),
    blobLen: db.prepare('SELECT length(data) AS len FROM blobs WHERE id = ?'),
    lastKeySlot: db.prepare(`SELECT CASE b.kind WHEN 0 THEN b.id ELSE b.base END AS key FROM checkpoints c JOIN blobs b ON b.id = c.blob
                              WHERE c.slot = ? AND b.kind != 2 ORDER BY c.id DESC LIMIT 1`),
    lastKey: db.prepare('SELECT id FROM blobs WHERE kind = 0 ORDER BY id DESC LIMIT 1'),
    addBlob: db.prepare('INSERT INTO blobs (kind, base, size, data) VALUES (?, ?, ?, ?)'),
    delBlob: db.prepare('DELETE FROM blobs WHERE id = ?'),
    add: db.prepare(`INSERT INTO checkpoints (sha256, slot, title, saved_at, percent, taken_at, source, note, version, size, header, blob, one, manifest, summary)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    list: db.prepare(`SELECT id, slot, title, saved_at, percent, taken_at, source, note, version, size, summary, trashed_at,
                             (SELECT kind FROM blobs WHERE id = blob) AS kind FROM checkpoints ORDER BY saved_at DESC, id DESC`),
    note: db.prepare('UPDATE checkpoints SET note = ? WHERE id = ?'),
    trash: db.prepare('UPDATE checkpoints SET trashed_at = ? WHERE id = ? AND trashed_at IS NULL'),
    untrash: db.prepare('UPDATE checkpoints SET trashed_at = NULL WHERE id = ?'),
  };

  // decoded keyframes, most recently used last
  const keyCache = new Map();
  function keyData(id) {
    if (keyCache.has(id)) { const v = keyCache.get(id); keyCache.delete(id); keyCache.set(id, v); return v; }
    const b = q.blob.get(id); if (!b || b.kind !== KEY) throw new SaveError(`vault: keyframe ${id} missing`);
    const v = unzstd(asBuf(b.data));
    keyCache.set(id, v); if (keyCache.size > 6) keyCache.delete(keyCache.keys().next().value);
    return v;
  }
  // what a blob holds: {jsav} for keyframes and deltas, {raw} for whole files
  function openBlob(id) {
    const b = q.blob.get(id); if (!b) throw new SaveError(`vault: data ${id} missing`);
    if (b.kind === KEY) return { jsav: keyData(id) };
    if (b.kind === DELTA) return { jsav: unzstd(asBuf(b.data), keyData(b.base)) };
    return { raw: unzstd(asBuf(b.data)) };
  }
  const tx = (fn) => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

  // Store data for a new checkpoint: a delta against the best recent keyframe, or a new keyframe.
  function storeData(jsav, slot) {
    const keys = [...new Set([q.lastKeySlot.get(slot)?.key, q.lastKey.get()?.id].filter((k) => k != null))];
    let best = null;
    for (const k of keys) {
      const d = zstd(jsav, 9, keyData(k));
      if (!best || d.length < best.data.length) best = { base: k, data: d };
    }
    if (best && best.data.length <= NEW_KEYFRAME * q.blobLen.get(best.base).len) return Number(q.addBlob.run(DELTA, best.base, jsav.length, best.data).lastInsertRowid);
    const id = Number(q.addBlob.run(KEY, null, jsav.length, zstd(jsav, 19)).lastInsertRowid);
    return id;
  }

  // Add a save file. Returns the checkpoint (and existing: true when the same file is already in the vault).
  function add(raw, { source, note = '', version = null, one = null, manifest = null, takenAt = Date.now() }) {
    if (!SOURCES.includes(source)) throw new SaveError(`unknown source ${source}`);
    const sha = sha256(raw);
    const have = q.bySha.get(sha);
    if (have) return { ...get(have.id), existing: true };
    const d = C.decode(raw);
    if (!d.intact) throw new SaveError('the save does not verify (damaged?); not added');
    const h = d.header, header = Buffer.from(raw.subarray(0, C.HDR));
    const derivedOne = C.companion(raw), derivedMan = C.manifest(h.slot);
    let summary = null; try { summary = JSON.stringify(summarize(d.jsav)); } catch { /* still keep the save */ }
    const id = tx(() => {
      // Store the data, read it back and rebuild the file. If that isn't the same file (another tool wrote it),
      // keep the file itself instead.
      let blob = storeData(d.jsav, h.slot), back = openBlob(blob);
      if (!sha256(C.rebuild(header, back.jsav)).equals(sha)) {
        q.delBlob.run(blob); keyCache.delete(blob);
        blob = Number(q.addBlob.run(FILE, null, raw.length, zstd(raw, 3)).lastInsertRowid);
        back = openBlob(blob);
        if (!sha256(back.raw).equals(sha)) throw new SaveError('vault: stored data does not read back; nothing was added');
      }
      return Number(q.add.run(sha, h.slot, h.title, h.time, h.percent, takenAt, source, String(note).slice(0, 200), version, raw.length, header, blob,
        one && !Buffer.from(one).equals(derivedOne) ? one : null, manifest && !Buffer.from(manifest).equals(derivedMan) ? manifest : null, summary).lastInsertRowid);
    });
    return get(id);
  }

  const shape = (r) => r && ({
    id: r.id, slot: r.slot, title: r.title, savedAt: r.saved_at, percent: r.percent, takenAt: r.taken_at, source: r.source, note: r.note,
    version: r.version, size: r.size, kind: KIND[r.kind] ?? undefined, trashed: r.trashed_at != null, trashedAt: r.trashed_at ?? undefined,
    summary: r.summary ? JSON.parse(r.summary) : null,
  });
  function get(id) {
    const r = q.row.get(Number(id)); if (!r) return null;
    return shape({ ...r, kind: q.blob.get(r.blob)?.kind });
  }
  const list = () => q.list.all().map(shape);

  // The save files of a checkpoint, rebuilt and checked.
  function files(id) {
    const r = q.row.get(Number(id)); if (!r) throw new SaveError('no such checkpoint');
    const b = openBlob(r.blob), header = asBuf(r.header);
    const raw = b.raw ?? C.rebuild(header, b.jsav);
    if (!sha256(raw).equals(asBuf(r.sha256))) throw new SaveError(`checkpoint ${id} does not rebuild exactly; the vault may be damaged`);
    return { raw, one: asBuf(r.one) ?? C.companion(raw), manifest: asBuf(r.manifest) ?? C.manifest(r.slot), meta: shape(r) };
  }
  // Decoded data only (for summaries, the explorer, compare): no rebuild needed.
  function data(id) {
    const r = q.row.get(Number(id)); if (!r) throw new SaveError('no such checkpoint');
    const b = openBlob(r.blob);
    return { header: C.parseHeader(asBuf(r.header)), jsav: b.jsav ?? C.decode(b.raw).jsav, meta: shape(r) };
  }

  const setNote = (id, note) => { q.note.run(String(note ?? '').slice(0, 200), Number(id)); return get(id); };
  const trash = (ids) => tx(() => ids.reduce((n, id) => n + Number(q.trash.run(Date.now(), Number(id)).changes), 0));
  const untrash = (ids) => tx(() => ids.reduce((n, id) => n + Number(q.untrash.run(Number(id)).changes), 0));
  // Permanently removes trashed checkpoints and the data only they used.
  function emptyTrash() {
    const n = tx(() => {
      const gone = Number(db.prepare('DELETE FROM checkpoints WHERE trashed_at IS NOT NULL').run().changes);
      db.exec('DELETE FROM blobs WHERE kind != 0 AND id NOT IN (SELECT blob FROM checkpoints)');
      db.exec('DELETE FROM blobs WHERE kind = 0 AND id NOT IN (SELECT blob FROM checkpoints) AND id NOT IN (SELECT base FROM blobs WHERE base IS NOT NULL)');
      return gone;
    });
    keyCache.clear();
    db.exec('PRAGMA incremental_vacuum'); db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    return n;
  }
  // Auto checkpoints past the newest `keep` of each slot go to the trash; pinned (noted) and other sources stay.
  function thin(keep, slot) {
    keep = Math.max(1, Math.floor(Number(keep)) || 1);
    const ids = [];
    const rows = db.prepare(`SELECT id, slot FROM checkpoints WHERE source = 'auto' AND note = '' AND trashed_at IS NULL ${slot ? 'AND slot = ?' : ''}
                             ORDER BY slot, saved_at DESC, id DESC`).all(...(slot ? [slot] : []));
    const per = {};
    for (const r of rows) if ((per[r.slot] = (per[r.slot] || 0) + 1) > keep) ids.push(r.id);
    return { trashed: trash(ids), keep };
  }
  function stats() {
    const c = db.prepare(`SELECT count(*) AS n, coalesce(sum(size), 0) AS original, sum(trashed_at IS NOT NULL) AS trashed FROM checkpoints`).get();
    const b = db.prepare('SELECT kind, count(*) AS n, coalesce(sum(length(data)), 0) AS bytes FROM blobs GROUP BY kind').all();
    const by = Object.fromEntries(b.map((x) => [KIND[x.kind], { count: x.n, bytes: x.bytes }]));
    let fileBytes = 0; for (const f of [file, `${file}-wal`]) { try { fileBytes += fs.statSync(f).size; } catch { /* none */ } }
    return { checkpoints: c.n, trashed: c.trashed ?? 0, originalBytes: c.original, storedBytes: b.reduce((a, x) => a + x.bytes, 0), fileBytes, blobs: by, file };
  }

  return { add, get, list, files, data, setNote, trash, untrash, emptyTrash, thin, stats, close: () => db.close(), file };
}
