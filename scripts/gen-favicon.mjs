// 生成 public/favicon.ico：32x32 品牌红印章风格（内嵌 PNG，ICO 容器）
// 运行：node scripts/gen-favicon.mjs
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const out = path.join(__dirname, '..', 'public', 'favicon.ico')
const S = 32

const RED = [0xb2, 0x3a, 0x30]
const CREAM = [0xff, 0xf8, 0xee]

function crc32(buf) {
  let c = ~0
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return ~c >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

// 像素：红色底 + 米色内框（印章感）
const px = Buffer.alloc(S * S * 4)
const setPx = (x, y, [r, g, b], a = 255) => {
  const i = (y * S + x) * 4
  px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = a
}
for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) setPx(x, y, RED)
for (let i = 4; i <= 27; i++) { setPx(i, 4, CREAM); setPx(i, 27, CREAM); setPx(4, i, CREAM); setPx(27, i, CREAM) }
// 中央一个简化的“节”字意象：竖画 + 上下横（用米色像素块）
for (let y = 9; y <= 23; y++) { setPx(15, y, CREAM); setPx(16, y, CREAM) }
for (let x = 10; x <= 22; x++) { setPx(x, 11, CREAM); setPx(x, 21, CREAM) }
for (let y = 13; y <= 19; y++) { setPx(12, y, CREAM); setPx(19, y, CREAM) }

const raw = Buffer.alloc(S * (1 + S * 4))
for (let y = 0; y < S; y++) {
  raw[y * (1 + S * 4)] = 0
  px.copy(raw, y * (1 + S * 4) + 1, y * S * 4, (y + 1) * S * 4)
}
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', (() => { const b = Buffer.alloc(13); b.writeUInt32BE(S, 0); b.writeUInt32BE(S, 4); b[8] = 8; b[9] = 6; return b })()),
  chunk('IDAT', zlib.deflateSync(raw)),
  chunk('IEND', Buffer.alloc(0))
])

const ico = Buffer.alloc(22)
ico.writeUInt16LE(0, 0); ico.writeUInt16LE(1, 2); ico.writeUInt16LE(1, 4)
ico[6] = S; ico[7] = S; ico[8] = 0; ico[9] = 0
ico.writeUInt16LE(1, 10); ico.writeUInt16LE(32, 12)
ico.writeUInt32LE(png.length, 14); ico.writeUInt32LE(22, 18)

fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, Buffer.concat([ico, png]))
console.log('wrote', out, (ico.length + png.length), 'bytes')
