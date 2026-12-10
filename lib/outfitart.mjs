// Your own photo of a saved outfit (Save Garage's outfit-art): one image per key, such as "lucia-6d89bedc" (a
// character and an outfit slot), kept in <data folder>/outfit-art/<key>.<ext>. Nothing is sent anywhere and no save is
// touched. An image is taken only when its first bytes are a PNG, JPEG or WebP (the name the page gives it never
// decides), up to 16 MB, written to a temporary file and renamed into place; another image under the same key goes.
import fs from 'node:fs';
import path from 'node:path';
import { SaveError } from './errors.mjs';

export const MAX = 16 * 1024 * 1024;
export const TYPES = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
const KEY = /^[a-z0-9][a-z0-9-]{0,63}$/;
const NAME = /^([a-z0-9][a-z0-9-]{0,63})\.(webp|png|jpg)$/;

// the image kind from its first bytes, or null
export function sniff(b) {
  if (!b || b.length < 12) return null;
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return '.png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return '.jpg';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return '.webp';
  return null;
}

const head = (f) => {
  let fd; try { fd = fs.openSync(f, 'r'); const b = Buffer.alloc(12); fs.readSync(fd, b, 0, 12, 0); return sniff(b); } catch { return null; } finally { if (fd !== undefined) fs.closeSync(fd); }
};

export function outfitArt(dir) {
  const key = (k) => { const c = String(k || '').trim().toLowerCase(); if (!KEY.test(c)) throw new SaveError('bad_key'); return c; };
  const inside = (f) => path.dirname(path.resolve(f)) === path.resolve(dir);
  // {items: {key: URL}}: the URL changes when the image does, so the page never shows an old one
  function manifest() {
    const items = {};
    let names = [];
    try { names = fs.readdirSync(dir); } catch { return { items }; }
    for (const n of names.sort()) {
      const m = NAME.exec(n); if (!m || items[m[1]]) continue;
      let st; try { st = fs.statSync(path.join(dir, n)); } catch { continue; }
      if (!st.isFile() || st.size <= 0 || st.size > MAX || head(path.join(dir, n)) !== `.${m[2]}`) continue;   // its bytes agree with its name
      items[m[1]] = `/api/outfit-art/file/${n}?m=${Math.round(st.mtimeMs)}`;
    }
    return { items };
  }
  function save(k, buf) {
    const c = key(k);
    if (!Buffer.isBuffer(buf) || !buf.length || buf.length > MAX) throw new SaveError('bad_image');
    const ext = sniff(buf); if (!ext) throw new SaveError('bad_image');
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, c + ext), tmp = path.join(dir, `.tmp-${process.pid}-${Date.now()}`);
    if (!inside(target)) throw new SaveError('bad_key');
    try { fs.writeFileSync(tmp, buf); fs.renameSync(tmp, target); } catch (e) { try { fs.unlinkSync(tmp); } catch { /* gone */ } throw e; }
    for (const e of Object.keys(TYPES)) if (e !== ext) { try { fs.unlinkSync(path.join(dir, c + e)); } catch { /* none */ } }
    return manifest();
  }
  function remove(k) {
    const c = key(k);
    for (const e of Object.keys(TYPES)) { try { fs.unlinkSync(path.join(dir, c + e)); } catch { /* none */ } }
    return manifest();
  }
  // one stored image: {type, buf}, or null
  function file(name) {
    const m = NAME.exec(String(name || '')); if (!m) return null;
    const f = path.join(dir, name);
    if (!inside(f)) return null;
    let buf; try { buf = fs.readFileSync(f); } catch { return null; }
    const ext = sniff(buf);
    return ext && `.${m[2]}` === ext && buf.length <= MAX ? { type: TYPES[ext], buf } : null;
  }
  return { manifest, save, remove, file, dir };
}
