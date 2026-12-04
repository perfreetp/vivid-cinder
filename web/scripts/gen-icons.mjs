// 生成 PWA 图标到 web/public/icons（与 server/seed.js 使用同一套绘图）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeCanvas } from '../../server/lib/png.js';
import { paintIcon } from '../../server/lib/paint.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, '..', 'public', 'icons');
fs.mkdirSync(outDir, { recursive: true });
for (const size of [192, 512]) {
  const c = makeCanvas(size, size);
  paintIcon(c, size, size);
  fs.writeFileSync(path.join(outDir, `icon-${size}.png`), c.toPNG());
  console.log(`written icon-${size}.png`);
}
const mask = makeCanvas(512, 512);
paintIcon(mask, 512, 512);
fs.writeFileSync(path.join(outDir, 'icon-maskable-512.png'), mask.toPNG());
console.log('written icon-maskable-512.png');
