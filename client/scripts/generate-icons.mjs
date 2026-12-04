// 生成 PWA 所需 PNG 图标（192/512/maskable），仅用 Node 内置 zlib，无第三方依赖。
// 运行：node scripts/generate-icons.mjs
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, '..', 'public', 'icons');
fs.mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// 画一个深蓝底 + 白色盾牌 + 中心点
function draw(size, { maskable = false } = {}) {
  const buf = Buffer.alloc(size * size * 4);
  const bg = maskable ? [31, 95, 153, 255] : [15, 31, 51, 0]; // 非 maskable 透明底
  const blue = [31, 95, 153, 255];
  const white = [255, 255, 255, 255];
  const margin = maskable ? size * 0.12 : size * 0.08;
  const scale = (size - margin * 2) / 64;
  const px = (x, y, color) => {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi < 0 || yi < 0 || xi >= size || yi >= size) return;
    const i = (yi * size + xi) * 4;
    buf[i] = color[0];
    buf[i + 1] = color[1];
    buf[i + 2] = color[2];
    buf[i + 3] = color[3];
  };

  // 背景
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      buf[i] = bg[0];
      buf[i + 1] = bg[1];
      buf[i + 2] = bg[2];
      buf[i + 3] = bg[3];
    }
  }

  const toX = (x) => margin + x * scale;
  const toY = (y) => margin + y * scale;

  // 圆角底板（非 maskable 也铺一块圆角蓝底）
  if (!maskable) {
    const r = size * 0.18;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const cx = Math.max(r - x, 0, x - (size - r));
        const cy = Math.max(r - y, 0, y - (size - r));
        if (cx * cx + cy * cy <= r * r) {
          const i = (y * size + x) * 4;
          buf[i] = blue[0];
          buf[i + 1] = blue[1];
          buf[i + 2] = blue[2];
          buf[i + 3] = blue[3];
        }
      }
    }
  }

  // 盾牌多边形（来自 favicon 路径的简化几何）
  const shield = [
    [32, 10], [50, 18], [50, 32], [42, 46], [32, 56], [22, 46], [14, 32], [14, 18],
  ].map(([x, y]) => [toX(x), toY(y)]);

  const insidePoly = (x, y) => {
    let inside = false;
    for (let i = 0, j = shield.length - 1; i < shield.length; j = i++) {
      const [xi, yi] = shield[i];
      const [xj, yj] = shield[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (insidePoly(x, y)) px(x, y, blue[3] ? [255, 255, 255, 255] : white);
    }
  }

  // 盾牌中心挖蓝点 + 竖条
  const cx = toX(32);
  const cy = toY(30);
  const dotR = scale * 6;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= dotR * dotR) px(x, y, blue);
    }
  }
  const barW = Math.max(2, scale * 6);
  const barX = cx - barW / 2;
  const barY0 = cy + dotR * 0.4;
  const barY1 = toY(42);
  for (let y = barY0; y <= barY1; y++) {
    for (let x = barX; x <= barX + barW; x++) px(x, y, blue);
  }

  return encodePng(size, size, buf);
}

const targets = [
  { name: 'icon-192.png', size: 192, maskable: false },
  { name: 'icon-512.png', size: 512, maskable: false },
  { name: 'maskable-512.png', size: 512, maskable: true },
];

for (const t of targets) {
  const png = draw(t.size, { maskable: t.maskable });
  fs.writeFileSync(path.join(outDir, t.name), png);
  console.log(`生成 ${t.name} (${png.length} 字节)`);
}
