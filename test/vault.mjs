// Vault test on copies (never touches the game folder): node test/vault.mjs <folder with saves>
// Adds every story save it finds to a throwaway vault, then checks dedupe, exact restore, notes, trash, thin and GC.
process.removeAllListeners('warning');
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
const C = await import('../lib/codec.mjs');
const { brief } = await import('../lib/model.mjs');
const { openVault } = await import('../lib/vault.mjs');

const src = process.argv[2];
if (!src) { console.error('usage: node test/vault.mjs <folder with saves>'); process.exit(2); }
let fails = 0;
const ok = (c, w) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${w}`); if (!c) fails++; };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

const files = [];
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name === '0') files.push(p); } };
walk(src);
const saves = files.map((f) => fs.readFileSync(f)).filter((r) => r.length > C.HDR && r.readUInt32LE(8) === 1);
ok(saves.length > 0, `found ${saves.length} story saves under ${src}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vi-vault-test-'));
const file = path.join(dir, 'vault.db');
try {
  let v = openVault(file, { summarize: brief });
  const t0 = performance.now(), ids = saves.map((r, i) => v.add(r, { source: 'import', version: i + 1 }).id);
  const addMs = performance.now() - t0;
  const unique = new Set(saves.map(sha)).size;
  ok(new Set(ids).size === unique, `${unique} unique saves stored (${(addMs / saves.length).toFixed(1)} ms each)`);
  ok(v.add(saves[0], { source: 'auto' }).existing, 'adding the same save again is skipped');

  v.close(); v = openVault(file, { summarize: brief });                         // survives a reopen
  let exact = 0;
  const t1 = performance.now();
  for (let i = 0; i < saves.length; i++) if (v.files(ids[i]).raw.equals(saves[i])) exact++;
  ok(exact === saves.length, `every checkpoint restores byte for byte (${exact}/${saves.length}, ${((performance.now() - t1) / saves.length).toFixed(1)} ms each)`);
  const f0 = v.files(ids[0]);
  ok(f0.one.equals(C.companion(saves[0])) && f0.manifest.equals(C.manifest(C.parseHeader(saves[0]).slot)), 'companion "1" and manifest come back too');

  const list = v.list();
  ok(list.length === unique && list.every((c) => c.summary && 'jason' in c.summary), 'list has a summary for every checkpoint without decoding');
  v.setNote(ids[0], 'keep me');
  ok(v.get(ids[0]).note === 'keep me', 'notes are saved');

  const s0 = v.stats();
  ok(s0.storedBytes < s0.originalBytes, `stored ${(s0.storedBytes / 1024).toFixed(0)} KB for ${(s0.originalBytes / 1024).toFixed(0)} KB of game files`);
  const last = ids[ids.length - 1];
  v.trash([last]);
  ok(v.get(last).trashed, 'trash marks a checkpoint');
  v.untrash([last]);
  ok(!v.get(last).trashed, 'untrash brings it back');
  v.trash([last]);
  const gone = v.emptyTrash();
  ok(gone === 1 && !v.get(last), 'empty trash deletes it for good');
  const still = ids.filter((id) => id !== last);
  ok(still.every((id, i) => v.files(id).raw.equals(saves[ids.indexOf(id)])), 'the others still restore byte for byte after garbage collection');
  v.close();
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
