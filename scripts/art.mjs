// node scripts/art.mjs: draws the README's banner and badges into docs/img (plain SVG, no fonts or images to load,
// so GitHub shows them in light and dark themes). The colours are the app's (public/style.css); the banner is the
// app's striped sunset and its playthrough strip: checkpoints grouped by play session, completion stepping up.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'docs', 'img');
const C = { night: '#16131f', dusk: '#201b2d', haze: '#332b47', text: '#eee8f4', muted: '#a197b4', faint: '#776d8c',
  sodium: '#ffb45e', palm: '#5fd4b0', flamingo: '#ff7a9a', sky: '#8ab4ff', lilac: '#b9a6e6', deep: '#3a2a55' };
const FONT = "'Segoe UI Variable Display','Segoe UI',system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif";
const r1 = (x) => Math.round(x * 10) / 10;

// a small seeded random, so the strip is the same every run
let seed = 0x5a17;
const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return (seed >>> 8) / 0x1000000; };

function banner() {
  const W = 1280, H = 320;
  // the strip: sessions of checkpoints along the bottom, and completion stepping up across them
  const top = 236, base = 300, x0 = 48, x1 = W - 48, low = 279;   // bars below low, the line above it
  const bars = [], steps = [];
  let x = x0, done = 0.08;
  while (x < x1 - 20) {
    const n = 3 + Math.floor(rnd() * 9);
    for (let i = 0; i < n && x < x1; i++) {
      const h = 7 + rnd() * 12;
      bars.push(`<rect x="${r1(x)}" y="${r1(base - h)}" width="4" height="${r1(h)}" rx="1"/>`);
      x += 6 + rnd() * 3;
    }
    if (rnd() < 0.72) done = Math.min(1, done + 0.02 + rnd() * 0.05);
    steps.push([x, done]);
    x += 16 + rnd() * 22;
  }
  const yOf = (d) => r1(low - d * (low - top));
  let line = `M${x0} ${yOf(0.08)}`;
  for (const [sx, d] of steps) line += ` H${r1(sx)} V${yOf(d)}`;
  line += ` H${x1}`;
  // a few stars
  const stars = Array.from({ length: 26 }, () => `<circle cx="${r1(40 + rnd() * (W - 80))}" cy="${r1(14 + rnd() * 120)}" r="${r1(0.6 + rnd() * 1.1)}"/>`).join('');
  // the sun: the app icon's striped sunset, bars widening towards the horizon
  const sx = 196, sy = 150, sr = 92;
  const cuts = [[0.1, 5], [0.34, 7], [0.56, 9], [0.76, 12]].map(([f, h]) => `<rect x="${sx - sr}" y="${r1(sy + f * sr)}" width="${2 * sr}" height="${h}" fill="#000"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="SaVIt: keep every save, edit anything in it">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.night}"/><stop offset="1" stop-color="#231a36"/></linearGradient>
    <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.deep}"/><stop offset=".55" stop-color="${C.flamingo}"/><stop offset="1" stop-color="${C.sodium}"/></linearGradient>
    <radialGradient id="glow" cx="${sx}" cy="${sy}" r="220" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${C.flamingo}" stop-opacity=".22"/><stop offset="1" stop-color="${C.flamingo}" stop-opacity="0"/></radialGradient>
    <mask id="stripes"><rect width="${W}" height="${H}" fill="#fff"/>${cuts}</mask>
    <clipPath id="frame"><rect width="${W}" height="${H}" rx="18"/></clipPath>
  </defs>
  <g clip-path="url(#frame)">
    <rect width="${W}" height="${H}" fill="url(#bg)"/>
    <rect width="${W}" height="${H}" fill="url(#glow)"/>
    <g fill="${C.lilac}" opacity=".45">${stars}</g>
    <circle cx="${sx}" cy="${sy}" r="${sr}" fill="url(#sun)" mask="url(#stripes)"/>
    <text x="336" y="150" font-family="${FONT}" font-size="112" font-weight="700" letter-spacing="-2" fill="${C.text}">SaVIt</text>
    <text x="340" y="196" font-family="${FONT}" font-size="30" font-weight="600" fill="${C.text}" opacity=".92">Keep every save. Edit anything in it.</text>
    <text x="340" y="228" font-family="${FONT}" font-size="19" fill="${C.muted}">A save manager and editor for GTA VI story saves on PC</text>
    <line x1="${x0}" y1="${base + 0.5}" x2="${x1}" y2="${base + 0.5}" stroke="${C.haze}" stroke-width="1"/>
    <g fill="${C.lilac}" opacity=".62">${bars.join('')}</g>
    <path d="${line}" fill="none" stroke="${C.sodium}" stroke-width="2.4" stroke-dasharray="9 5" stroke-linejoin="round"/>
  </g>
</svg>
`;
}

// a two-part badge: label on dusk, value on a colour; textLength keeps the words inside whatever font draws them
function badge(label, value, colour) {
  const cw = 6.6, pad = 9, h = 22;
  const lw = Math.ceil(label.length * cw + 2 * pad), vw = Math.ceil(value.length * cw + 2 * pad), w = lw + vw;
  const t = (s, x, width, fill, weight) => `<text x="${x}" y="15" font-family="${FONT}" font-size="12" font-weight="${weight}" fill="${fill}" textLength="${width}" lengthAdjust="spacingAndGlyphs">${s}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}: ${value}">
  <clipPath id="r"><rect width="${w}" height="${h}" rx="6"/></clipPath>
  <g clip-path="url(#r)"><rect width="${lw}" height="${h}" fill="${C.dusk}"/><rect x="${lw}" width="${vw}" height="${h}" fill="${colour}"/></g>
  ${t(label, pad, lw - 2 * pad, C.muted, 500)}
  ${t(value, lw + pad, vw - 2 * pad, C.night, 700)}
</svg>
`;
}

const BADGES = [
  ['windows', 'Windows', 'savit.exe, no install', C.sodium],
  ['node', 'or Node', '22.15+, no dependencies', C.palm],
  ['saves', 'saves', 'GTA VI story, PC', C.flamingo],
  ['engine', 'editor', 'Save Garage, ported', C.sky],
  ['licence', 'licence', 'GPL-3.0', C.lilac],
];

fs.mkdirSync(path.join(out, 'badges'), { recursive: true });
fs.writeFileSync(path.join(out, 'banner.svg'), banner());
for (const [file, l, v, c] of BADGES) fs.writeFileSync(path.join(out, 'badges', `${file}.svg`), badge(l, v, c));
console.log(`banner.svg and ${BADGES.length} badges in ${path.relative(root, out)}`);
