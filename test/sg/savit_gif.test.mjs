// scripts/gif.mjs: PNG frames in, a GIF out that a separate decoder (below, written from the GIF89a spec) plays back
// pixel for pixel when the frames have no more colours than the palette holds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { decodePng, encodeGif } from '../../scripts/gif.mjs';

function png(width, height, pixel, { alpha = false, filter = 0 } = {}) {
  const ch = alpha ? 4 : 3, rows = Buffer.alloc((width * ch + 1) * height);
  for (let y = 0; y < height; y++) {
    const at = y * (width * ch + 1), line = Buffer.alloc(width * ch);
    for (let x = 0; x < width; x++) { const p = pixel(x, y); for (let c = 0; c < ch; c++) line[x * ch + c] = c < 3 ? p[c] : 255; }
    rows[at] = filter;
    for (let i = 0; i < line.length; i++) rows[at + 1 + i] = filter === 1 ? (line[i] - (i >= ch ? line[i - ch] : 0)) & 255 : line[i];
  }
  const chunk = (kind, body) => { const len = Buffer.alloc(4); len.writeUInt32BE(body.length); const kb = Buffer.concat([Buffer.from(kind, 'latin1'), body]); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(kb)); return Buffer.concat([len, kb, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = alpha ? 6 : 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

// a plain GIF player: returns each displayed frame as RGB, with its delay
function playGif(buf) {
  assert.equal(buf.toString('latin1', 0, 6), 'GIF89a');
  const W = buf.readUInt16LE(6), H = buf.readUInt16LE(8), packed = buf[10];
  let at = 13;
  const gct = packed & 0x80 ? buf.subarray(at, (at += 3 << ((packed & 7) + 1))) : null;
  const canvas = new Uint8Array(W * H * 3), frames = [];
  let delay = 0, transparent = -1, loops = null;
  const blocks = () => { const parts = []; while (buf[at]) { parts.push(buf.subarray(at + 1, at + 1 + buf[at])); at += buf[at] + 1; } at++; return Buffer.concat(parts); };
  for (;;) {
    const b = buf[at++];
    if (b === 0x3b) break;
    if (b === 0x21) {
      const label = buf[at++];
      if (label === 0xf9) { const d = blocks(); delay = d.readUInt16LE(1) * 10; transparent = d[0] & 1 ? d[3] : -1; }
      else if (label === 0xff) { const app = blocks(); if (app.toString('latin1', 0, 11) === 'NETSCAPE2.0') loops = app.readUInt16LE(12); }
      else blocks();
      continue;
    }
    assert.equal(b, 0x2c, 'an image descriptor');
    const x = buf.readUInt16LE(at), y = buf.readUInt16LE(at + 2), w = buf.readUInt16LE(at + 4), h = buf.readUInt16LE(at + 6);
    assert.equal(buf[at + 8] & 0x80, 0, 'no local palette'); at += 9;
    const min = buf[at++], data = blocks(), clear = 1 << min, eoi = clear + 1, px = [];
    let dict = [], size = min + 1, acc = 0, bits = 0, prev = null;
    const reset = () => { dict = Array.from({ length: clear }, (_, i) => [i]); dict.push(null, null); size = min + 1; prev = null; };
    reset();
    for (let i = 0; i < data.length || bits >= size; ) {
      while (bits < size && i < data.length) { acc |= data[i++] << bits; bits += 8; }
      if (bits < size) break;
      const code = acc & ((1 << size) - 1); acc >>>= size; bits -= size;
      if (code === clear) { reset(); continue; }
      if (code === eoi) break;
      const entry = code < dict.length ? dict[code] : [...prev, prev[0]];
      px.push(...entry);
      if (prev) dict.push([...prev, entry[0]]);
      prev = entry;
      if (dict.length === 1 << size && size < 12) size++;
    }
    assert.equal(px.length, w * h, 'every pixel of the frame');
    for (let j = 0; j < w * h; j++) {
      if (px[j] === transparent) continue;
      const c = ((y + Math.floor(j / w)) * W + x + (j % w)) * 3;
      canvas[c] = gct[px[j] * 3]; canvas[c + 1] = gct[px[j] * 3 + 1]; canvas[c + 2] = gct[px[j] * 3 + 2];
    }
    frames.push({ rgb: canvas.slice(), delay, rect: [x, y, w, h] });
  }
  return { W, H, frames, loops };
}

test('SavitGif_PngDecode', () => {
  const pix = (x, y) => [x * 9 & 255, y * 17 & 255, (x ^ y) * 5 & 255];
  for (const opts of [{}, { alpha: true }, { filter: 1 }]) {
    const { width, height, data } = decodePng(png(23, 11, pix, opts));
    assert.deepEqual([width, height], [23, 11]);
    for (let y = 0; y < 11; y++) for (let x = 0; x < 23; x++) assert.deepEqual([...data.subarray((y * 23 + x) * 4, (y * 23 + x) * 4 + 4)], [...pix(x, y), 255]);
  }
});

test('SavitGif_PlaysBackExactly', () => {
  // 200 colours (under the palette's 255) on a 64x40 picture, then a small change, an unchanged frame, and a big change
  const colour = (i) => [(i * 37) & 255, (i * 91 + 7) & 255, (i * 53 + 11) & 255];
  const base = (x, y) => colour((x + y * 64) % 200);
  const box = (x, y) => (x >= 10 && x < 20 && y >= 5 && y < 9 ? colour(3) : base(x, y));
  const flip = (x, y) => colour((x * 7 + y) % 200);
  const frames = [{ png: png(64, 40, base), delay: 500 }, { png: png(64, 40, box), delay: 120 }, { png: png(64, 40, box), delay: 300 }, { png: png(64, 40, flip), delay: 1000 }];
  const gif = playGif(encodeGif(frames));
  assert.deepEqual([gif.W, gif.H, gif.loops], [64, 40, 0]);
  assert.equal(gif.frames.length, 3, 'the unchanged frame lengthens the one before');
  assert.deepEqual(gif.frames.map((f) => f.delay), [500, 420, 1000]);
  assert.deepEqual(gif.frames[1].rect, [10, 5, 10, 4], 'only the rectangle that changed');
  const want = [base, box, flip];
  gif.frames.forEach((f, n) => {
    for (let y = 0; y < 40; y++) for (let x = 0; x < 64; x++) assert.deepEqual([...f.rgb.subarray((y * 64 + x) * 3, (y * 64 + x) * 3 + 3)], want[n](x, y), `frame ${n} at ${x},${y}`);
  });
});

test('SavitGif_ManyColoursStayClose', () => {
  // a smooth gradient with far more colours than a palette: each pixel comes back near what it was
  const grad = (x, y) => [x * 2, y * 2, 255 - x];
  const gif = playGif(encodeGif([{ png: png(128, 128, grad), delay: 100 }]));
  let worst = 0;
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const c = (y * 128 + x) * 3, g = grad(x, y);
    worst = Math.max(worst, ...[0, 1, 2].map((k) => Math.abs(gif.frames[0].rgb[c + k] - g[k])));
  }
  assert.ok(worst <= 24, `worst channel error ${worst}`);
});

test('SavitGif_LongFrameFillsTheTable', () => {
  // enough varied pixels that the LZW table fills and clears more than once
  let s = 1; const rnd = () => (s = (s * 1103515245 + 12345) >>> 0) >>> 24;
  const cells = Array.from({ length: 300 * 200 }, () => rnd() % 200);
  const colour = (i) => [(i * 37) & 255, (i * 91 + 7) & 255, (i * 53 + 11) & 255];
  const pic = (x, y) => colour(cells[y * 300 + x]);
  const gif = playGif(encodeGif([{ png: png(300, 200, pic), delay: 100 }]));
  for (let i = 0; i < cells.length; i++) assert.deepEqual([...gif.frames[0].rgb.subarray(i * 3, i * 3 + 3)], colour(cells[i]));
});
