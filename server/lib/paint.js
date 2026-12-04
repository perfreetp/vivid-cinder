// 种子图片绘制：用 Canvas 原语生成品牌画册风格的占位图（渐变/山形/器物抽象）。
// 这些图同时用于真实的 DPI 校验演示：正常图按 300dpi 出像素，问题图显式低像素。

const INK = [34, 48, 42];
const TEA_DARK = [58, 92, 70];
const TEA = [111, 143, 106];
const MIST = [216, 224, 210];
const PAPER = [243, 236, 217];
const VERMILION = [184, 58, 42];
const GOLD = [201, 162, 95];
const CREAM = [247, 241, 225];

function mountainRange(ctx, w, h, baseY, height, color, alpha, peaks) {
  const pts = [[0, h], [0, baseY]];
  for (const [px, ph] of peaks) pts.push([px * w, baseY - ph * height]);
  pts.push([w, baseY], [w, h]);
  ctx.polygon(pts, color, alpha);
}

export function paintImage(kind, ctx, w, h) {
  switch (kind) {
    case 'cover': {
      ctx.gradientV([232, 226, 205], [120, 148, 128]);
      ctx.disc(w * 0.72, h * 0.24, w * 0.16, [240, 220, 170], 235); // 日出
      ctx.disc(w * 0.72, h * 0.24, w * 0.22, [240, 220, 170], 60);
      mountainRange(ctx, w, h, h * 0.52, h * 0.2, TEA, 255, [[0.1, 0.7], [0.28, 1], [0.45, 0.55], [0.62, 0.9], [0.8, 0.6], [1, 0.75]]);
      mountainRange(ctx, w, h, h * 0.66, h * 0.22, TEA_DARK, 255, [[0, 0.6], [0.2, 0.95], [0.4, 0.5], [0.58, 0.85], [0.78, 0.55], [1, 0.8]]);
      mountainRange(ctx, w, h, h * 0.82, h * 0.2, INK, 255, [[0, 0.5], [0.18, 0.8], [0.38, 0.45], [0.6, 0.9], [0.82, 0.5], [1, 0.7]]);
      // 茶垄弧线
      for (let i = 0; i < 9; i++) {
        const y = h * (0.86 + i * 0.018);
        ctx.rect(0, y, w, Math.max(2, h * 0.004), [40, 64, 50], 120);
      }
      ctx.rect(w * 0.08, h * 0.1, w * 0.02, h * 0.18, VERMILION, 255); // 远处旗
      break;
    }
    case 'story': {
      ctx.gradientV([226, 232, 220], [96, 128, 104]);
      ctx.disc(w * 0.2, h * 0.18, w * 0.12, CREAM, 200);
      mountainRange(ctx, w, h, h * 0.5, h * 0.26, TEA, 255, [[0, 0.6], [0.3, 1], [0.6, 0.5], [1, 0.85]]);
      mountainRange(ctx, w, h, h * 0.72, h * 0.24, TEA_DARK, 255, [[0, 0.8], [0.25, 0.5], [0.55, 1], [0.8, 0.6], [1, 0.9]]);
      // 近景茶叶
      for (let i = 0; i < 14; i++) {
        const cx = w * (0.1 + (i % 7) * 0.13);
        const cy = h * (0.82 + Math.floor(i / 7) * 0.1);
        ctx.disc(cx, cy, w * 0.05, [74, 110, 82], 255);
        ctx.disc(cx - w * 0.02, cy - h * 0.02, w * 0.035, [120, 156, 118], 230);
      }
      break;
    }
    case 'productA': {
      ctx.fill(PAPER);
      ctx.rect(0, 0, w, h * 0.18, [238, 231, 210], 255);
      // 茶罐
      const cx = w / 2, tw = w * 0.52, th = h * 0.56, top = h * 0.24;
      ctx.rect(cx - tw / 2, top, tw, th, TEA_DARK, 255);
      ctx.rect(cx - tw / 2, top, tw, th * 0.16, INK, 255);
      ctx.rect(cx - tw * 0.32, top + th * 0.3, tw * 0.64, th * 0.34, PAPER, 255);
      ctx.disc(cx, top + th * 0.47, tw * 0.13, VERMILION, 255);
      ctx.rect(cx - tw / 2 - w * 0.02, top + th - h * 0.02, tw + w * 0.04, h * 0.03, [0, 0, 0], 40);
      // 茶叶点缀
      for (let i = 0; i < 8; i++) ctx.disc(w * (0.12 + (i % 4) * 0.24), h * (0.86 + Math.floor(i / 4) * 0.05), w * 0.03, TEA, 200);
      break;
    }
    case 'productB': {
      ctx.fill([236, 230, 214]);
      // 礼盒
      const bx = w * 0.16, by = h * 0.26, bw = w * 0.68, bh = h * 0.5;
      ctx.rect(bx, by, bw, bh, [150, 60, 48], 255);
      ctx.rect(bx, by, bw, bh * 0.18, [120, 44, 36], 255);
      ctx.rect(bx + bw * 0.46, by, bw * 0.08, bh, GOLD, 255);
      ctx.rect(bx, by + bh * 0.42, bw, bh * 0.1, GOLD, 255);
      ctx.disc(bx + bw / 2, by + bh * 0.66, w * 0.1, GOLD, 255);
      ctx.disc(bx + bw / 2, by + bh * 0.66, w * 0.06, VERMILION, 255);
      // 投影
      ctx.rect(bx - w * 0.03, by + bh, bw + w * 0.06, h * 0.03, [0, 0, 0], 35);
      break;
    }
    case 'craft': {
      ctx.gradientV([214, 196, 168], [120, 92, 66]);
      // 灶台
      ctx.rect(0, h * 0.62, w, h * 0.38, [70, 58, 48], 255);
      ctx.disc(w * 0.5, h * 0.6, w * 0.3, [40, 34, 30], 255); // 锅
      ctx.disc(w * 0.5, h * 0.58, w * 0.26, [90, 78, 66], 255);
      // 茶叶在锅中
      for (let i = 0; i < 40; i++) {
        const a = (i * 2.399) % (Math.PI * 2);
        const r = (i % 10) / 10 * w * 0.22;
        ctx.disc(w * 0.5 + Math.cos(a) * r, h * 0.58 + Math.sin(a) * r * 0.5, w * 0.012, [74, 110, 82], 230);
      }
      // 蒸汽
      for (let i = 0; i < 5; i++) {
        const sx = w * (0.32 + i * 0.09);
        ctx.disc(sx, h * (0.3 - (i % 2) * 0.06), w * 0.05, CREAM, 70);
        ctx.disc(sx + w * 0.03, h * (0.22 - (i % 2) * 0.05), w * 0.07, CREAM, 50);
      }
      // 手部抽象
      ctx.disc(w * 0.82, h * 0.5, w * 0.1, [196, 158, 128], 255);
      ctx.rect(w * 0.78, h * 0.46, w * 0.16, h * 0.05, [196, 158, 128], 255);
      break;
    }
    case 'map': {
      // 故意画成低信息量、像素化的地图占位（文件本身仅 640×480）
      ctx.fill([228, 226, 214]);
      ctx.rect(0, 0, w, h, [222, 226, 214], 255);
      // 区块
      const blocks = [[0.05, 0.08, 0.28, 0.22], [0.4, 0.06, 0.22, 0.3], [0.68, 0.1, 0.27, 0.2], [0.08, 0.4, 0.24, 0.26], [0.38, 0.44, 0.3, 0.22], [0.72, 0.42, 0.22, 0.3]];
      for (const [x, y, bw, bh] of blocks) ctx.rect(x * w, y * h, bw * w, bh * h, [196, 206, 184], 255);
      // 道路
      ctx.rect(0, h * 0.52, w, h * 0.05, [240, 238, 230], 255);
      ctx.rect(w * 0.46, 0, w * 0.05, h, [240, 238, 230], 255);
      // 河流
      ctx.polygon([[0, h * 0.78], [w * 0.3, h * 0.7], [w * 0.6, h * 0.82], [w, h * 0.74], [w, h * 0.82], [w * 0.6, h * 0.9], [w * 0.3, h * 0.78], [0, h * 0.86]], [150, 180, 196], 255);
      // 产区标记
      ctx.disc(w * 0.52, h * 0.4, w * 0.045, VERMILION, 255);
      ctx.disc(w * 0.52, h * 0.4, w * 0.09, VERMILION, 60);
      break;
    }
    case 'tea': {
      ctx.gradientV([238, 232, 216], [196, 178, 146]);
      // 桌面
      ctx.rect(0, h * 0.66, w, h * 0.34, [120, 92, 66], 255);
      // 茶杯
      const cx = w * 0.42, cy = h * 0.6, cw = w * 0.34, ch = h * 0.26;
      ctx.rect(cx - cw / 2, cy - ch / 2, cw, ch, CREAM, 255);
      ctx.disc(cx, cy - ch / 2, cw * 0.5, [120, 150, 110], 255); // 茶汤
      ctx.disc(cx, cy - ch / 2, cw * 0.42, [150, 178, 130], 255);
      // 杯把
      ctx.disc(cx + cw * 0.55, cy, cw * 0.18, CREAM, 255);
      ctx.disc(cx + cw * 0.55, cy, cw * 0.1, [120, 92, 66], 255);
      // 蒸汽
      for (let i = 0; i < 3; i++) ctx.disc(cx - w * 0.08 + i * w * 0.08, h * 0.28 - i * h * 0.03, w * 0.05, CREAM, 80);
      // 散落茶叶
      for (let i = 0; i < 10; i++) ctx.disc(w * (0.15 + (i % 5) * 0.17), h * (0.78 + Math.floor(i / 5) * 0.08), w * 0.02, TEA_DARK, 230);
      break;
    }
    case 'portrait': {
      ctx.gradientV([228, 224, 210], [178, 188, 172]);
      // 背景窗框
      ctx.rect(w * 0.1, h * 0.08, w * 0.8, h * 0.84, [240, 236, 224], 180);
      ctx.rect(w * 0.48, h * 0.08, w * 0.02, h * 0.84, [120, 100, 76], 200);
      ctx.rect(w * 0.1, h * 0.46, w * 0.8, w * 0.02, [120, 100, 76], 200);
      // 人物抽象（肩 + 头）
      ctx.disc(w * 0.5, h * 0.4, w * 0.17, [206, 168, 138], 255);
      ctx.rect(w * 0.24, h * 0.58, w * 0.52, h * 0.34, TEA_DARK, 255);
      ctx.disc(w * 0.5, h * 0.3, w * 0.18, [52, 44, 38], 255); // 头发
      ctx.disc(w * 0.5, h * 0.42, w * 0.15, [206, 168, 138], 255);
      break;
    }
    case 'pack': {
      ctx.gradientV([232, 230, 222], [190, 196, 186]);
      // 传送带
      ctx.rect(0, h * 0.7, w, h * 0.12, [70, 72, 70], 255);
      for (let i = 0; i < 12; i++) ctx.disc(w * (0.04 + i * 0.083), h * 0.76, w * 0.02, [120, 124, 120], 255);
      // 纸箱
      const boxes = [[0.08, 0.42, 0.2, 0.28], [0.34, 0.36, 0.24, 0.34], [0.64, 0.44, 0.2, 0.26]];
      for (const [x, y, bw, bh] of boxes) {
        ctx.rect(x * w, y * h, bw * w, bh * h, [178, 140, 92], 255);
        ctx.rect(x * w, y * h, bw * w, h * 0.04, [150, 114, 72], 255);
        ctx.rect((x + bw / 2 - 0.015) * w, y * h, w * 0.03, bh * h, [214, 184, 138], 255);
      }
      // 机械臂抽象
      ctx.rect(w * 0.86, h * 0.1, w * 0.05, h * 0.5, [90, 100, 96], 255);
      ctx.rect(w * 0.7, h * 0.1, w * 0.2, h * 0.05, [90, 100, 96], 255);
      break;
    }
    case 'back': {
      ctx.gradientV([224, 218, 198], [70, 96, 78]);
      ctx.disc(w * 0.5, h * 0.3, w * 0.2, [236, 214, 168], 200);
      mountainRange(ctx, w, h, h * 0.58, h * 0.24, TEA_DARK, 255, [[0, 0.7], [0.3, 1], [0.6, 0.5], [1, 0.8]]);
      mountainRange(ctx, w, h, h * 0.78, h * 0.22, INK, 255, [[0, 0.5], [0.25, 0.9], [0.55, 0.6], [0.8, 1], [1, 0.7]]);
      break;
    }
    default: {
      ctx.fill(TEA);
    }
  }
}

/** 生成 PWA 图标（纯色底 + 白色画册/网格符号） */
export function paintIcon(ctx, w, h) {
  ctx.fill([184, 58, 42]);
  // 白色画册
  const pad = w * 0.22;
  ctx.rect(pad, pad * 0.9, w - pad * 2, h - pad * 1.8, [247, 241, 225], 255);
  // 书脊
  ctx.rect(pad, pad * 0.9, w * 0.06, h - pad * 1.8, [140, 40, 30], 255);
  // 栏线
  for (let i = 1; i <= 3; i++) {
    const x = pad + w * 0.12 + i * ((w - pad * 2 - w * 0.16) / 4);
    ctx.rect(x, pad * 1.25, Math.max(2, w * 0.012), h - pad * 2.5, [184, 58, 42], 255);
  }
}
