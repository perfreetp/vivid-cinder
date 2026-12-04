// 极简 PNG 编码器 + 画布绘图助手（零依赖，仅供种子数据/图标生成使用）
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, crcInput, crc]);
}

/** 将 RGBA 像素 Buffer 编码为 PNG Buffer */
export function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function blend(dst, src, alpha) {
  // alpha 0..1 over existing opaque-ish dst
  return Math.round(src * alpha + dst * (1 - alpha));
}

/** 内存画布：坐标单位为像素 */
export function makeCanvas(w, h) {
  const buf = Buffer.alloc(w * h * 4, 0);
  const ctx = {
    w,
    h,
    buf,
    setPx(x, y, r, g, b, a = 255) {
      x = x | 0; y = y | 0;
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const i = (y * w + x) * 4;
      if (a >= 255 || buf[i + 3] === 0) {
        buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = 255;
      } else {
        const af = a / 255;
        buf[i] = blend(buf[i], r, af);
        buf[i + 1] = blend(buf[i + 1], g, af);
        buf[i + 2] = blend(buf[i + 2], b, af);
        buf[i + 3] = 255;
      }
    },
    fill([r, g, b]) {
      for (let i = 0; i < buf.length; i += 4) {
        buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = 255;
      }
    },
    gradientV(top, bottom) {
      for (let y = 0; y < h; y++) {
        const t = y / Math.max(1, h - 1);
        const r = Math.round(top[0] + (bottom[0] - top[0]) * t);
        const g = Math.round(top[1] + (bottom[1] - top[1]) * t);
        const b = Math.round(top[2] + (bottom[2] - top[2]) * t);
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = 255;
        }
      }
    },
    rect(x0, y0, rw, rh, [r, g, b], alpha = 255) {
      const x1 = Math.max(0, x0 | 0);
      const y1 = Math.max(0, y0 | 0);
      const x2 = Math.min(w, (x0 + rw) | 0);
      const y2 = Math.min(h, (y0 + rh) | 0);
      const af = alpha / 255;
      for (let y = y1; y < y2; y++) {
        for (let x = x1; x < x2; x++) {
          const i = (y * w + x) * 4;
          if (af >= 1) {
            buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = 255;
          } else {
            buf[i] = blend(buf[i], r, af);
            buf[i + 1] = blend(buf[i + 1], g, af);
            buf[i + 2] = blend(buf[i + 2], b, af);
            buf[i + 3] = 255;
          }
        }
      }
    },
    disc(cx, cy, rad, [r, g, b], alpha = 255) {
      const af = alpha / 255;
      const x0 = Math.max(0, (cx - rad) | 0), x1 = Math.min(w, (cx + rad) | 0);
      const y0 = Math.max(0, (cy - rad) | 0), y1 = Math.min(h, (cy + rad) | 0);
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const d = Math.hypot(x - cx, y - cy);
          if (d <= rad) {
            const edge = Math.min(1, (rad - d) / 1.5);
            const a = af * edge;
            const i = (y * w + x) * 4;
            buf[i] = blend(buf[i], r, a);
            buf[i + 1] = blend(buf[i + 1], g, a);
            buf[i + 2] = blend(buf[i + 2], b, a);
            buf[i + 3] = 255;
          }
        }
      }
    },
    polygon(points, [r, g, b], alpha = 255) {
      const af = alpha / 255;
      const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
      const x0 = Math.max(0, Math.floor(Math.min(...xs)));
      const x1 = Math.min(w, Math.ceil(Math.max(...xs)));
      const y0 = Math.max(0, Math.floor(Math.min(...ys)));
      const y1 = Math.min(h, Math.ceil(Math.max(...ys)));
      const inside = (x, y) => {
        let hit = false;
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const [xi, yi] = points[i], [xj, yj] = points[j];
          if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
        }
        return hit;
      };
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          if (inside(x + 0.5, y + 0.5)) {
            const i = (y * w + x) * 4;
            buf[i] = blend(buf[i], r, af);
            buf[i + 1] = blend(buf[i + 1], g, af);
            buf[i + 2] = blend(buf[i + 2], b, af);
            buf[i + 3] = 255;
          }
        }
      }
    },
    toPNG() {
      return encodePNG(w, h, buf);
    },
  };
  return ctx;
}

/** 按目标 DPI 与毫米尺寸计算像素宽高（向上取整并加少量余量，保证校验 ≥300dpi） */
export function pxForMm(mm, dpi = 300, padPx = 8) {
  return Math.ceil((mm / 25.4) * dpi) + padPx;
}
