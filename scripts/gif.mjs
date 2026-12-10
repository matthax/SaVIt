// Animated GIFs from PNG frames, with nothing but node:zlib: the README's demos (scripts/demos.mjs) are made with it.
//
//   encodeGif([{ png, delay }, ...]) -> Buffer
//
// One palette for the whole animation (median cut over every frame's colours, 255 colours and a transparent one), so
// frames after the first carry only the rectangle that changed, with the pixels that didn't change left transparent.
// Frames that change nothing just lengthen the one before. Delays are in milliseconds (GIF keeps hundredths).
import zlib from 'node:zlib';

// ---- PNG: 8-bit greyscale, RGB or RGBA (with or without alpha), not interlaced; what browsers' screenshots are ----
export function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let at = 8, width = 0, height = 0, type = 0, depth = 0, interlace = 0;
  const idat = [];
  while (at < buf.length) {
    const len = buf.readUInt32BE(at), kind = buf.toString('latin1', at + 4, at + 8), body = buf.subarray(at + 8, at + 8 + len);
    if (kind === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]; type = body[9]; interlace = body[12]; }
    else if (kind === 'IDAT') idat.push(body);
    else if (kind === 'IEND') break;
    at += 12 + len;
  }
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[type];
  if (depth !== 8 || !channels || interlace) throw new Error(`PNG kind not handled (type ${type}, depth ${depth}, interlace ${interlace})`);
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = width * channels, rows = new Uint8Array(stride * height);
  for (let y = 0, src = 0; y < height; y++) {
    const filter = raw[src++], row = y * stride, up = row - stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? rows[row + x - channels] : 0, b = y ? rows[up + x] : 0, c = y && x >= channels ? rows[up + x - channels] : 0;
      let v = raw[src++];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      rows[row + x] = v;
    }
  }
  const data = new Uint8Array(width * height * 4);
  for (let i = 0, j = 0; i < width * height; i++, j += channels) {
    if (channels >= 3) { data[i * 4] = rows[j]; data[i * 4 + 1] = rows[j + 1]; data[i * 4 + 2] = rows[j + 2]; }
    else data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = rows[j];
    data[i * 4 + 3] = channels === 4 ? rows[j + 3] : channels === 2 ? rows[j + 1] : 255;
  }
  return { width, height, data };
}

// ---- palette: median cut over a 6-bits-a-channel histogram ----
const BIN = (r, g, b) => ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
const COLOURS = 255, CLEAR = 255;   // index 255 is the transparent one

function palette(hist, sums) {
  const bins = [];
  for (let i = 0; i < hist.length; i++) if (hist[i]) bins.push(i);
  const ch = (bin, c) => (bin >> (12 - 6 * c)) & 63;
  const box = (list) => {
    let n = 0; const lo = [63, 63, 63], hi = [0, 0, 0];
    for (const b of list) { n += hist[b]; for (let c = 0; c < 3; c++) { const v = ch(b, c); if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; } }
    const span = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    return { list, n, axis: [0, 1, 2].find((c) => hi[c] - lo[c] === span), score: list.length > 1 ? n * span : 0 };
  };
  const boxes = [box(bins)];
  while (boxes.length < COLOURS) {
    let k = 0;
    for (let i = 1; i < boxes.length; i++) if (boxes[i].score > boxes[k].score) k = i;
    const b = boxes[k];
    if (!b.score) break;
    b.list.sort((x, y) => ch(x, b.axis) - ch(y, b.axis));
    let half = b.n / 2, cut = 0;
    while (cut < b.list.length - 2 && (half -= hist[b.list[cut]]) > 0) cut++;
    boxes.splice(k, 1, box(b.list.slice(0, cut + 1)), box(b.list.slice(cut + 1)));
  }
  const out = new Uint8Array(256 * 3);
  boxes.forEach((b, i) => {
    let r = 0, g = 0, bl = 0;
    for (const x of b.list) { r += sums[x * 3]; g += sums[x * 3 + 1]; bl += sums[x * 3 + 2]; }
    out[i * 3] = Math.round(r / b.n); out[i * 3 + 1] = Math.round(g / b.n); out[i * 3 + 2] = Math.round(bl / b.n);
  });
  return { rgb: out, size: boxes.length };
}

// ---- LZW, the GIF way: 8-bit codes, 4,096 entries, a clear code when the table fills ----
class Bytes {
  constructor(n = 1 << 16) { this.b = new Uint8Array(n); this.n = 0; }
  push(v) { if (this.n === this.b.length) { const nb = new Uint8Array(this.b.length * 2); nb.set(this.b); this.b = nb; } this.b[this.n++] = v; }
  add(arr) { for (const v of arr) this.push(v); }
  u16(v) { this.push(v & 255); this.push(v >> 8); }
  out() { return this.b.subarray(0, this.n); }
}
const table = new Int32Array(4096 * 256);

function lzw(px, out) {
  const MIN = 8, clear = 1 << MIN, eoi = clear + 1;
  const codes = new Bytes(px.length >> 1 || 16);
  let acc = 0, bits = 0, size = MIN + 1, next = eoi + 1;
  const emit = (code) => { acc |= code << bits; bits += size; while (bits >= 8) { codes.push(acc & 255); acc >>>= 8; bits -= 8; } };
  table.fill(-1);
  emit(clear);
  let cur = px[0];
  for (let i = 1; i < px.length; i++) {
    const k = px[i], key = (cur << 8) | k, hit = table[key];
    if (hit >= 0) { cur = hit; continue; }
    emit(cur);
    if (next === 4096) { emit(clear); table.fill(-1); next = eoi + 1; size = MIN + 1; }
    else { if (next >= 1 << size) size++; table[key] = next++; }
    cur = k;
  }
  emit(cur); emit(eoi);
  if (bits > 0) codes.push(acc & 255);
  out.push(MIN);
  const data = codes.out();
  for (let i = 0; i < data.length; i += 255) { const part = data.subarray(i, i + 255); out.push(part.length); out.add(part); }
  out.push(0);
}

export function encodeGif(frames, { loop = 0 } = {}) {
  if (!frames.length) throw new Error('no frames');
  const first = decodePng(frames[0].png), W = first.width, H = first.height;
  // pass 1: every colour of every frame
  const hist = new Uint32Array(1 << 18), sums = new Float64Array(3 << 18);
  for (let f = 0; f < frames.length; f++) {
    const { data, width, height } = f ? decodePng(frames[f].png) : first;
    if (width !== W || height !== H) throw new Error(`frame ${f} is ${width}x${height}, not ${W}x${H}`);
    for (let i = 0; i < data.length; i += 4) { const b = BIN(data[i], data[i + 1], data[i + 2]); hist[b]++; sums[b * 3] += data[i]; sums[b * 3 + 1] += data[i + 1]; sums[b * 3 + 2] += data[i + 2]; }
  }
  const pal = palette(hist, sums);
  const near = new Int16Array(1 << 18).fill(-1);
  const index = (r, g, b) => {
    const bin = BIN(r, g, b);
    if (near[bin] < 0) {
      const cr = sums[bin * 3] / hist[bin], cg = sums[bin * 3 + 1] / hist[bin], cb = sums[bin * 3 + 2] / hist[bin];
      let best = 0, bd = Infinity;
      for (let p = 0; p < pal.size; p++) {
        const dr = pal.rgb[p * 3] - cr, dg = pal.rgb[p * 3 + 1] - cg, db = pal.rgb[p * 3 + 2] - cb, d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
        if (d < bd) { bd = d; best = p; }
      }
      near[bin] = best;
    }
    return near[bin];
  };

  const out = new Bytes(1 << 20);
  out.add(Buffer.from('GIF89a', 'latin1')); out.u16(W); out.u16(H); out.push(0xf7); out.push(0); out.push(0); out.add(pal.rgb);
  out.add([0x21, 0xff, 11]); out.add(Buffer.from('NETSCAPE2.0', 'latin1')); out.add([3, 1]); out.u16(loop); out.push(0);

  // pass 2: each frame as palette indices, written as the rectangle that differs from the one shown before
  let shown = null, pending = null;
  const flush = () => {
    if (!pending) return;
    const { x, y, w, h, px, delay } = pending;
    out.add([0x21, 0xf9, 4, (1 << 2) | 1]); out.u16(Math.max(2, Math.round(delay / 10))); out.push(CLEAR); out.push(0);
    out.push(0x2c); out.u16(x); out.u16(y); out.u16(w); out.u16(h); out.push(0);
    lzw(px, out);
  };
  for (let f = 0; f < frames.length; f++) {
    const { data } = f ? decodePng(frames[f].png) : first;
    const idx = new Uint8Array(W * H);
    for (let i = 0, j = 0; i < idx.length; i++, j += 4) idx[i] = index(data[j], data[j + 1], data[j + 2]);
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    if (!shown) { x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1; }
    else for (let y = 0; y < H; y++) for (let x = 0, i = y * W; x < W; x++, i++) if (idx[i] !== shown[i]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const delay = frames[f].delay ?? 100;
    if (x1 < 0) { pending.delay += delay; continue; }   // nothing changed: the frame before stays up longer
    flush();
    const w = x1 - x0 + 1, h = y1 - y0 + 1, px = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y + y0) * W + x + x0;
      px[y * w + x] = shown && idx[i] === shown[i] ? CLEAR : idx[i];
    }
    pending = { x: x0, y: y0, w, h, px, delay };
    shown = idx;
  }
  flush();
  out.push(0x3b);
  return Buffer.from(out.out());
}
