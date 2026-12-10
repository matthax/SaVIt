// The real saves on this computer, for the lib/sg tests that check a module against what the game wrote. SAVIT_SAVES
// names the folder (the default is the larp loader's data folder under %LOCALAPPDATA%). Without saves (CI) the tests
// that need them are skipped. Nothing is ever written to these files: every edit stays in memory.
import fs from 'node:fs';
import path from 'node:path';
import * as C from '../../lib/codec.mjs';

const LOCAL = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '.', 'AppData', 'Local');
const ROOT = process.env.SAVIT_SAVES || path.join(LOCAL, 'CNF-Larp-Community', 'data');

function* slotDirs(dir, depth = 0) {
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    if (!e.isDirectory()) continue;
    const p = path.join(dir, e.name);
    if (/^SARC\d{4}~/i.test(e.name)) yield p;
    else if (depth < 6) yield* slotDirs(p, depth + 1);
  }
}
let cache;
// [{slot: 'SARC0015', jsav: Buffer, raw: Buffer}] for the newest version of every slot found
export function realSaves() {
  if (cache) return cache;
  cache = [];
  for (const d of slotDirs(ROOT)) {
    const vs = fs.readdirSync(d).filter((x) => /^v\d+$/.test(x) || /^\d+$/.test(x)).sort((a, b) => Number(a.replace(/\D/g, '')) - Number(b.replace(/\D/g, '')));
    for (const v of vs.reverse()) {
      const f = path.join(d, v, '0');
      if (!fs.existsSync(f)) continue;
      try { const raw = fs.readFileSync(f), dec = C.decode(raw); cache.push({ slot: path.basename(d).split('~')[0], jsav: dec.jsav, raw }); } catch { /* not a story save */ }
      break;
    }
  }
  return cache;
}
export const hasRealSaves = () => realSaves().length > 0;
