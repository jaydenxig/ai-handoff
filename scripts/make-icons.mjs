// 生成插件图标（PNG），不依赖任何第三方库。用法：node scripts/make-icons.mjs
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'extension', 'icons');
const ACCENT = [200, 85, 61];

// 在 64×64 的坐标系里描述图形（和 core/web/icon.svg 一致）
function inRoundRect(x, y, rx, ry, w, h, r) {
  if (x < rx || y < ry || x > rx + w || y > ry + h) return false;
  const cx = Math.min(Math.max(x, rx + r), rx + w - r);
  const cy = Math.min(Math.max(y, ry + r), ry + h - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
function inStroke(x, y, rx, ry, w, h, r, sw) {
  return inRoundRect(x, y, rx - sw / 2, ry - sw / 2, w + sw, h + sw, r + sw / 2) && !inRoundRect(x, y, rx + sw / 2, ry + sw / 2, w - sw, h - sw, Math.max(0, r - sw / 2));
}
function inLine(x, y, x1, x2, yy, sw) {
  const cx = Math.min(Math.max(x, x1), x2);
  return (x - cx) ** 2 + (y - yy) ** 2 <= (sw / 2) ** 2;
}

function pixel(x, y) {
  // 返回 [r,g,b,a]
  if (!inRoundRect(x, y, 4, 4, 56, 56, 14)) return [0, 0, 0, 0];
  let c = [...ACCENT, 255];
  if (inStroke(x, y, 14, 17, 22, 28, 4, 4)) c = blend(c, [255, 255, 255], 0.55);
  if (inRoundRect(x, y, 28, 21, 22, 28, 4)) c = [255, 255, 255, 255];
  if (inLine(x, y, 33, 45, 31, 3.5) || inLine(x, y, 33, 41, 38, 3.5)) c = [...ACCENT, 255];
  return c;
}
function blend(base, top, a) {
  return [0, 1, 2].map((i) => Math.round(base[i] * (1 - a) + top[i] * a)).concat(255);
}

function render(size) {
  const ss = 4;
  const rows = [];
  for (let py = 0; py < size; py++) {
    const row = Buffer.alloc(1 + size * 4);
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) {
          const x = ((px + (sx + 0.5) / ss) / size) * 64;
          const y = ((py + (sy + 0.5) / ss) / size) * 64;
          const c = pixel(x, y);
          r += c[0] * c[3];
          g += c[1] * c[3];
          b += c[2] * c[3];
          a += c[3];
        }
      const o = 1 + px * 4;
      row[o] = a ? Math.round(r / a) : 0;
      row[o + 1] = a ? Math.round(g / a) : 0;
      row[o + 2] = a ? Math.round(b / a) : 0;
      row[o + 3] = Math.round(a / (ss * ss));
    }
    rows.push(row);
  }
  return png(size, size, Buffer.concat(rows));
}

const CRC = Array.from({ length: 256 }, (_, k) => {
  let c = k;
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const x of buf) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

fs.mkdirSync(OUT, { recursive: true });
for (const s of [16, 32, 48, 128]) {
  fs.writeFileSync(path.join(OUT, `icon${s}.png`), render(s));
  console.log(`icon${s}.png`);
}
