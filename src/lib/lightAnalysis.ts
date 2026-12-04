import type { LightDirection } from '../types'

/**
 * 底片光向分析:把图压到 48×48 做 3×3 九宫格亮度统计,
 * 以亮度平方做权重求质心,得到最亮区域相对画面中心的方向。
 */
export function analyzeLightDirection(img: HTMLImageElement): LightDirection {
  const size = 48
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, size, size)
  const data = ctx.getImageData(0, 0, size, size).data

  const cell = size / 3
  const sums = [0, 0, 0, 0, 0, 0, 0, 0, 0]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      const gx = Math.min(2, Math.floor(x / cell))
      const gy = Math.min(2, Math.floor(y / cell))
      sums[gy * 3 + gx] += lum
    }
  }
  const cells = sums.map(v => v / (cell * cell))

  // 亮度平方加权,突出主光源所在格子
  let sx = 0
  let sy = 0
  let sw = 0
  cells.forEach((v, idx) => {
    const gx = idx % 3
    const gy = Math.floor(idx / 3)
    const w = v * v
    sx += (gx - 1) * w
    sy += (gy - 1) * w
    sw += w
  })
  const dx = sw ? sx / sw : 0
  const dy = sw ? sy / sw : 0

  const h = dx < -0.18 ? '左' : dx > 0.18 ? '右' : ''
  const v = dy < -0.18 ? '上' : dy > 0.18 ? '下' : ''
  const label = h || v ? `${h}${v}方` : '均匀漫射'

  return { dx, dy, label, strength: Math.max(...cells) }
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}
