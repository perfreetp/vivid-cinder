/**
 * 内置示例底片:黄昏广场(1280×720)。
 * 主光源(夕照)刻意放在左上方,供光向分析识别并驱动光斑偏移。
 */
export function buildSamplePlate(): string {
  const W = 1280
  const H = 720
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!

  // —— 天空:顶部深蓝紫到地平线暖橙 ——
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.62)
  sky.addColorStop(0, '#141a33')
  sky.addColorStop(0.45, '#3b3b5e')
  sky.addColorStop(0.78, '#9c5b52')
  sky.addColorStop(1, '#e89a63')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, W, H * 0.62)

  // —— 左上夕照辉光(主光源) ——
  const sun = ctx.createRadialGradient(W * 0.18, H * 0.14, 10, W * 0.18, H * 0.14, W * 0.42)
  sun.addColorStop(0, 'rgba(255,236,190,0.95)')
  sun.addColorStop(0.25, 'rgba(255,196,130,0.55)')
  sun.addColorStop(1, 'rgba(255,170,110,0)')
  ctx.fillStyle = sun
  ctx.fillRect(0, 0, W, H * 0.7)
  ctx.beginPath()
  ctx.arc(W * 0.18, H * 0.14, 34, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255,244,214,0.95)'
  ctx.fill()

  // —— 远处建筑剪影 ——
  ctx.fillStyle = '#23243a'
  const buildings: Array<[number, number, number]> = [
    [0, 150, 120], [130, 200, 90], [260, 120, 70], [980, 170, 110],
    [1100, 130, 80], [1190, 210, 90], [880, 220, 70],
  ]
  for (const [bx, bw, bh] of buildings) {
    ctx.fillRect(bx, H * 0.62 - bh, bw, bh)
    // 零星窗光
    ctx.fillStyle = 'rgba(255,205,140,0.5)'
    for (let wy = H * 0.62 - bh + 18; wy < H * 0.62 - 12; wy += 26) {
      for (let wx = bx + 12; wx < bx + bw - 12; wx += 24) {
        if ((wx + wy) % 3 === 0) ctx.fillRect(wx, wy, 7, 9)
      }
    }
    ctx.fillStyle = '#23243a'
  }

  // —— 地面广场:透视铺装 ——
  const ground = ctx.createLinearGradient(0, H * 0.62, 0, H)
  ground.addColorStop(0, '#4a3f42')
  ground.addColorStop(1, '#1d1a20')
  ctx.fillStyle = ground
  ctx.fillRect(0, H * 0.62, W, H * 0.38)

  // 透视纵线
  ctx.strokeStyle = 'rgba(255,210,170,0.16)'
  ctx.lineWidth = 1.5
  const vpX = W * 0.5
  const vpY = H * 0.62
  for (let i = -8; i <= 8; i++) {
    ctx.beginPath()
    ctx.moveTo(vpX + i * 60, vpY)
    ctx.lineTo(vpX + i * 260, H)
    ctx.stroke()
  }
  // 横向铺装线
  for (let i = 1; i <= 6; i++) {
    const t = i / 6
    const y = vpY + (H - vpY) * t * t
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(W, y)
    ctx.stroke()
  }

  // —— 中央喷泉水池(水柱的落点参考) ——
  const poolY = H * 0.8
  ctx.beginPath()
  ctx.ellipse(W / 2, poolY, 250, 46, 0, 0, Math.PI * 2)
  const pool = ctx.createRadialGradient(W / 2, poolY, 20, W / 2, poolY, 250)
  pool.addColorStop(0, '#2c4a5e')
  pool.addColorStop(0.8, '#16283a')
  pool.addColorStop(1, '#0d1826')
  ctx.fillStyle = pool
  ctx.fill()
  ctx.strokeStyle = 'rgba(180,220,255,0.35)'
  ctx.lineWidth = 3
  ctx.stroke()
  // 水面夕照反光
  const refl = ctx.createLinearGradient(W * 0.3, poolY, W * 0.7, poolY)
  refl.addColorStop(0, 'rgba(255,190,130,0)')
  refl.addColorStop(0.5, 'rgba(255,200,150,0.28)')
  refl.addColorStop(1, 'rgba(255,190,130,0)')
  ctx.fillStyle = refl
  ctx.beginPath()
  ctx.ellipse(W / 2, poolY - 4, 150, 16, 0, 0, Math.PI * 2)
  ctx.fill()

  // —— 两侧路灯剪影 ——
  for (const lx of [W * 0.12, W * 0.88]) {
    ctx.strokeStyle = '#151420'
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.moveTo(lx, H * 0.62)
    ctx.lineTo(lx, H * 0.46)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(lx, H * 0.45, 9, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(255,214,150,0.85)'
    ctx.fill()
  }

  return c.toDataURL('image/jpeg', 0.9)
}
