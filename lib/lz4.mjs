// LZ4 block format, compressor and decompressor.
//
// The compressor is a port of lz4.c LZ4_compress_default() as the game builds it: a 4096-entry table (LZ4_HASHLOG
// 12) hashed on 4-byte reads, acceleration 1, no dictionary. With these settings it gives byte-for-byte the block
// the game writes, so a save can be rebuilt exactly from its decoded data (checked on every save in the vault).
import { SaveError } from './errors.mjs';

const MINMATCH = 4, MFLIMIT = 12, LASTLITERALS = 5, MAX_DISTANCE = 65535, SKIP_TRIGGER = 6, HASH_LOG = 12;

export function compress(src) {
  const n = src.length;
  const out = Buffer.allocUnsafe(n + ((n / 255) | 0) + 16);
  let op = 0;
  const lastLiterals = (anchor) => {
    const run = n - anchor;
    if (run >= 15) { let acc = run - 15; out[op++] = 0xf0; for (; acc >= 255; acc -= 255) out[op++] = 255; out[op++] = acc; } else out[op++] = run << 4;
    src.copy(out, op, anchor, n); op += run;
    return Buffer.from(out.subarray(0, op));
  };
  if (n < MFLIMIT + 1) return lastLiterals(0);

  const table = new Uint32Array(1 << HASH_LOG);   // zeroed, like a fresh LZ4 state
  const read32 = (p) => src[p] | (src[p + 1] << 8) | (src[p + 2] << 16) | (src[p + 3] << 24);
  const hash = (p) => Math.imul(read32(p), 2654435761) >>> (32 - HASH_LOG);
  const mflimitPlusOne = n - MFLIMIT + 1, matchLimit = n - LASTLITERALS;

  let anchor = 0, ip = 0, match = 0, token = 0;
  table[hash(0)] = 0;
  let forwardH = hash(++ip);

  for (;;) {
    // find a match, skipping faster the longer nothing is found
    let forwardIp = ip, step = 1, searchMatchNb = 1 << SKIP_TRIGGER;
    for (;;) {
      const h = forwardH, current = forwardIp, matchIndex = table[h];
      ip = forwardIp; forwardIp += step; step = searchMatchNb++ >>> SKIP_TRIGGER;
      if (forwardIp > mflimitPlusOne) return lastLiterals(anchor);
      match = matchIndex;
      forwardH = hash(forwardIp); table[h] = current;
      if (matchIndex + MAX_DISTANCE < current) continue;
      if (read32(match) === read32(ip)) break;
    }
    // catch up backwards
    while (ip > anchor && match > 0 && src[ip - 1] === src[match - 1]) { ip--; match--; }
    // literals
    const lit = ip - anchor;
    token = op++;
    if (lit >= 15) { let len = lit - 15; out[token] = 0xf0; for (; len >= 255; len -= 255) out[op++] = 255; out[op++] = len; } else out[token] = lit << 4;
    src.copy(out, op, anchor, ip); op += lit;

    for (;;) {
      out[op++] = (ip - match) & 255; out[op++] = (ip - match) >>> 8;
      let a = ip + MINMATCH, b = match + MINMATCH;
      while (a < matchLimit && src[a] === src[b]) { a++; b++; }
      let ml = a - ip - MINMATCH; ip = a;
      if (ml >= 15) { out[token] += 15; ml -= 15; for (; ml >= 255; ml -= 255) out[op++] = 255; out[op++] = ml; } else out[token] += ml;
      anchor = ip;
      if (ip >= mflimitPlusOne) return lastLiterals(anchor);
      table[hash(ip - 2)] = ip - 2;
      // a match right here continues without literals
      const h = hash(ip), matchIndex = table[h];
      table[h] = ip; match = matchIndex;
      if (matchIndex + MAX_DISTANCE >= ip && read32(match) === read32(ip)) { token = op++; out[token] = 0; continue; }
      break;
    }
    forwardH = hash(++ip);
  }
}

export function decompress(s, size) {
  const d = Buffer.allocUnsafe(size);
  let si = 0, di = 0;
  const end = s.length;
  while (si < end) {
    const tok = s[si++];
    let lit = tok >>> 4;
    if (lit === 15) { let b; do { b = s[si++]; lit += b; } while (b === 255); }
    if (di + lit > size || si + lit > end) throw new SaveError('LZ4 literals overrun');
    s.copy(d, di, si, si + lit); si += lit; di += lit;
    if (si >= end) break;
    const off = s[si] | (s[si + 1] << 8); si += 2;
    let ml = tok & 15;
    if (ml === 15) { let b; do { b = s[si++]; ml += b; } while (b === 255); }
    ml += MINMATCH;
    const from = di - off;
    if (off === 0 || from < 0 || di + ml > size) throw new SaveError('bad LZ4 match');
    if (off >= ml) { d.copyWithin(di, from, from + ml); di += ml; } else for (let i = 0; i < ml; i++) d[di++] = d[from + i];
  }
  if (di !== size) throw new SaveError(`LZ4 size ${di} != ${size}`);
  return d;
}
