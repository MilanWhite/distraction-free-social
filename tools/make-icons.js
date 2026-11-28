// Draws the two app icons (1024x1024 PNG) into Targets/<App>/Assets.xcassets.
// Run: node tools/make-icons.js
// iOS rounds the corners itself, so these are plain opaque squares.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const N = 1024;
const SS = 4; // 4x4 samples per pixel for smooth edges

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// Signed distance to a rounded rectangle centred at (cx, cy).
const roundRect = (x, y, cx, cy, w, h, r) => {
  const qx = Math.abs(x - cx) - (w / 2 - r), qy = Math.abs(y - cy) - (h / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const inTriangle = (x, y, [ax, ay], [bx, by], [cx, cy]) => {
  const s = (px, py, qx, qy, rx, ry) => (px - rx) * (qy - ry) - (qx - rx) * (py - ry);
  const d1 = s(x, y, ax, ay, bx, by), d2 = s(x, y, bx, by, cx, cy), d3 = s(x, y, cx, cy, ax, ay);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
};

function render(colorAt) {
  const raw = Buffer.alloc((N * 3 + 1) * N);
  for (let y = 0; y < N; y++) {
    raw[y * (N * 3 + 1)] = 0;
    for (let x = 0; x < N; x++) {
      let acc = [0, 0, 0];
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const c = colorAt((x + (sx + 0.5) / SS) / N, (y + (sy + 0.5) / SS) / N);
        acc = acc.map((v, i) => v + c[i]);
      }
      const o = y * (N * 3 + 1) + 1 + x * 3;
      for (let i = 0; i < 3; i++) raw[o + i] = Math.round(acc[i] / (SS * SS));
    }
  }
  return png(raw);
}

function png(raw) {
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const v of b) c = table[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// YouTube: white background, red rounded "play button", white triangle.
const RED = hex('#FF0033'), WHITE = [255, 255, 255];
const youtube = (x, y) => {
  if (inTriangle(x, y, [0.435, 0.405], [0.435, 0.595], [0.600, 0.500])) return WHITE;
  if (roundRect(x, y, 0.5, 0.5, 0.68, 0.48, 0.135) < 0) return RED;
  return WHITE;
};

// Instagram: warm radial gradient from the bottom-left, purple-blue wash at the
// top-left, white camera glyph (rounded square, lens ring, flash dot).
const STOPS = [[0, hex('#FFDD55')], [0.1, hex('#FFDD55')], [0.5, hex('#FF543E')], [1, hex('#C837AB')]];
const BLUE = hex('#3771C8');
const instagram = (x, y) => {
  const t = Math.min(1, Math.hypot(x - 0.27, y - 1.07) / 1.30);
  let i = 0; while (i < STOPS.length - 2 && t > STOPS[i + 1][0]) i++;
  const [t0, c0] = STOPS[i], [t1, c1] = STOPS[i + 1];
  let c = mix(c0, c1, (t - t0) / (t1 - t0));
  const wash = Math.max(0, 1 - Math.hypot(x - 0.05, y + 0.05) / 0.55) ** 1.6 * 0.85;
  c = mix(c, BLUE, wash);
  const stroke = 0.062;
  const square = Math.abs(roundRect(x, y, 0.5, 0.5, 0.60, 0.60, 0.175)) < stroke / 2;
  const lens = Math.abs(Math.hypot(x - 0.5, y - 0.5) - 0.133) < stroke / 2;
  const dot = Math.hypot(x - 0.665, y - 0.335) < 0.038;
  return square || lens || dot ? WHITE : c;
};

for (const [app, draw] of [['YouTube', youtube], ['Instagram', instagram]]) {
  const dir = path.join(__dirname, '..', 'Targets', app, 'Assets.xcassets', 'AppIcon.appiconset');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'icon.png'), render(draw));
  fs.writeFileSync(path.join(dir, 'Contents.json'), JSON.stringify({
    images: [{ filename: 'icon.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }],
    info: { author: 'xcode', version: 1 },
  }, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, '..', 'Contents.json'), JSON.stringify({ info: { author: 'xcode', version: 1 } }, null, 2) + '\n');
  console.log('wrote', path.relative(path.join(__dirname, '..'), dir));
}
