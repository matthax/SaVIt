// node scripts/check_links.mjs: every relative link and picture in the repo's Markdown files points at a file that
// exists, and a #heading in another Markdown file (or the same one) is a heading there, slugged as GitHub does.
// Web links are not fetched. Exits 1 and lists what's broken.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['node_modules', '.git', 'dist', 'stage', 'out', 'data']);
// Save Garage's own credits, kept word for word: its links point into Save Garage's repository
const VERBATIM = new Set(['CREDITS-save-garage.md']);
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p); else if (e.name.toLowerCase().endsWith('.md') && !VERBATIM.has(e.name)) files.push(p);
  }
})(root);

// GitHub's heading anchors: lower-cased, punctuation dropped (but not - or _), spaces to -, repeats numbered
function anchors(file) {
  const seen = new Map(), out = new Set();
  let fence = false;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
    const m = !fence && /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (!m) continue;
    const text = m[1].replace(/`([^`]*)`/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '');
    const base = text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
    const n = seen.get(base) || 0;
    seen.set(base, n + 1);
    out.add(n ? `${base}-${n}` : base);
  }
  return out;
}

const cache = new Map();
const bad = [];
let count = 0;
for (const f of files) {
  const text = fs.readFileSync(f, 'utf8').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  const targets = [...text.matchAll(/!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g), ...text.matchAll(/<(?:img|a)\b[^>]*?\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  for (const t of targets) {
    if (/^(https?:|mailto:|data:)/i.test(t)) continue;
    count += 1;
    const [p, hash] = t.split('#');
    const target = p ? path.resolve(path.dirname(f), decodeURIComponent(p)) : f;
    if (!fs.existsSync(target)) { bad.push(`${path.relative(root, f)}: ${t} (no such file)`); continue; }
    if (hash && target.toLowerCase().endsWith('.md')) {
      if (!cache.has(target)) cache.set(target, anchors(target));
      if (!cache.get(target).has(hash.toLowerCase())) bad.push(`${path.relative(root, f)}: ${t} (no such heading)`);
    }
  }
}
if (bad.length) { console.error(`${bad.length} broken of ${count} links:\n  ${bad.join('\n  ')}`); process.exit(1); }
console.log(`links: ${count} relative links in ${files.length} Markdown files, all there`);
