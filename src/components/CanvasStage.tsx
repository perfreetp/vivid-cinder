import { createEffect, onCleanup, onMount } from 'solid-js'
import Konva from 'konva'
import type { FogLayer, JetLayer, LightLayer, ShowLayer } from '../types'
import { store, updateLayer } from '../store'

export const STAGE_W = 1280
export const STAGE_H = 720

/* ---------------- 颜色工具 ---------------- */
function hexRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`
}

/** 由 id 生成稳定伪随机数(关键帧动画时水滴位置不抖动) */
function seeded(id: string) {
  let s = 0
  for (let i = 0; i < id.length; i++) s = (s * 31 + id.charCodeAt(i)) >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/* ---------------- 水柱:抛物线 + 水滴 + 喷头底座 ---------------- */
function jetScene(ctx: CanvasRenderingContext2D, d: JetLayer) {
  const R = d.range
  const ang = Math.min(88, Math.max(5, d.elevation)) * Math.PI / 180
  const h = Math.max(24, (R * Math.tan(ang)) / 4 * d.heightScale)
  const T = d.thickness
  const col = d.color

  const drawArc = (width: number, style: string) => {
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.quadraticCurveTo(R * 0.5, -h, R * 0.92, 0)
    ctx.lineWidth = width
    ctx.strokeStyle = style
    ctx.lineCap = 'round'
    ctx.stroke()
  }

  // 外发光 → 中层水色 → 白色亮芯
  drawArc(T * 2.6, hexRgba(col, 0.22))
  drawArc(T * 1.3, hexRgba(col, 0.55))
  drawArc(T * 0.55, 'rgba(255,255,255,0.85)')

  // 抛物线沿线的散碎水滴
  const rnd = seeded(d.id)
  ctx.fillStyle = hexRgba('#dff4ff', 0.55)
  for (let i = 0; i < 26; i++) {
    const t = rnd()
    // 水滴沿抛物线散布,并在弧线附近随机散开
    const x = R * 0.92 * t + (rnd() - 0.5) * T * 1.6
    const y = -4 * h * t * (1 - t) - rnd() * 14
    const r = 1 + rnd() * T * 0.45
    ctx.globalAlpha = 0.25 + rnd() * 0.5
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  // 落点水花
  ctx.beginPath()
  ctx.ellipse(R * 0.92, 2, T * 2.2, T * 0.9, 0, 0, Math.PI * 2)
  ctx.fillStyle = hexRgba('#eaf8ff', 0.4)
  ctx.fill()

  // 喷头底座
  ctx.beginPath()
  ctx.ellipse(0, 3, T * 1.7, T * 0.8, 0, 0, Math.PI * 2)
  ctx.fillStyle = '#2b3540'
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(0, 1, T * 1.1, T * 0.45, 0, 0, Math.PI * 2)
  ctx.fillStyle = hexRgba('#bfeaff', 0.7)
  ctx.fill()
}

/* ---------------- 雾化:多个半透明椭圆叠加,粒径控软化、浓度控强度 ---------------- */
function fogScene(ctx: CanvasRenderingContext2D, d: FogLayer) {
  const rnd = seeded(d.id)
  const blobs = 6
  // Konva 的 Context 包装器不透传 filter 属性,直接操作原生 context
  const native: CanvasRenderingContext2D = (ctx as unknown as { _context?: CanvasRenderingContext2D })._context ?? ctx
  try {
    native.filter = `blur(${Math.min(28, d.particle * 0.5)}px)`
  } catch {
    /* 老浏览器忽略 filter,靠渐变软化兜底 */
  }
  for (let i = 0; i < blobs; i++) {
    const bx = (rnd() - 0.5) * d.width * 0.55
    const by = (rnd() - 0.5) * d.height * 0.5
    const brx = d.width * (0.28 + rnd() * 0.22)
    const bry = d.height * (0.3 + rnd() * 0.25)
    // 粒径越大,渐变过渡越软
    const inner = Math.max(0.05, 0.35 - d.particle / 220)
    const g = ctx.createRadialGradient(bx, by, 4, bx, by, Math.max(brx, bry))
    const a = 0.22 * d.density
    g.addColorStop(0, hexRgba(d.color, a))
    g.addColorStop(inner, hexRgba(d.color, a * 0.7))
    g.addColorStop(1, hexRgba(d.color, 0))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.ellipse(bx, by, brx, bry, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.filter = 'none'
}

/* ---------------- 灯光:径向渐变圆,中心可偏移匹配光向 ---------------- */
function lightScene(ctx: CanvasRenderingContext2D, d: LightLayer) {
  const r = d.radius
  const cx = d.offsetX * r
  const cy = d.offsetY * r
  const b = d.brightness

  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
  g.addColorStop(0, hexRgba(d.color, Math.min(1, 0.95 * b)))
  g.addColorStop(0.25, hexRgba(d.color, 0.55 * b))
  g.addColorStop(0.6, hexRgba(d.color, 0.18 * b))
  g.addColorStop(1, hexRgba(d.color, 0))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fill()

  // 高光热芯
  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.18)
  core.addColorStop(0, `rgba(255,255,255,${Math.min(0.85, 0.7 * b)})`)
  core.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = core
  ctx.beginPath()
  ctx.arc(cx, cy, r * 0.18, 0, Math.PI * 2)
  ctx.fill()
}

/* ---------------- 选中框尺寸 ---------------- */
function boundsOf(l: ShowLayer): { x: number; y: number; w: number; h: number } {
  if (l.type === 'jet') {
    const ang = Math.min(88, Math.max(5, l.elevation)) * Math.PI / 180
    const h = Math.max(24, (l.range * Math.tan(ang)) / 4 * l.heightScale)
    return { x: l.x - 14, y: l.y - h - 14, w: l.range + 28, h: h + 30 }
  }
  if (l.type === 'fog') {
    return { x: l.x - l.width / 2 - 8, y: l.y - l.height / 2 - 8, w: l.width + 16, h: l.height + 16 }
  }
  if (l.type === 'light') {
    return { x: l.x - l.radius - 6, y: l.y - l.radius - 6, w: l.radius * 2 + 12, h: l.radius * 2 + 12 }
  }
  return { x: l.x, y: l.y, w: 0, h: 0 }
}

export default function CanvasStage(props: { onDropKind: (kind: string, x: number, y: number) => void }) {
  let container: HTMLDivElement
  let stage: Konva.Stage
  let layer: Konva.Layer
  const nodeMap = new Map<string, Konva.Node>()
  const dataMap = new WeakMap<Konva.Shape, ShowLayer>()
  let bgImage: HTMLImageElement | null = null
  let selRect: Konva.Rect
  let selLabel: Konva.Text

  const fit = () => {
    const rect = container.getBoundingClientRect()
    const scale = Math.min(rect.width / STAGE_W, rect.height / STAGE_H)
    stage.width(rect.width)
    stage.height(rect.height)
    stage.scale({ x: scale, y: scale })
    stage.position({ x: (rect.width - STAGE_W * scale) / 2, y: (rect.height - STAGE_H * scale) / 2 })
    layer.batchDraw()
  }

  const makeShape = (l: ShowLayer): Konva.Shape => {
    const scene =
      l.type === 'jet' ? jetScene : l.type === 'fog' ? fogScene : lightScene
    const node = new Konva.Shape({
      x: l.x,
      y: l.y,
      rotation: l.rotation,
      opacity: l.opacity,
      globalCompositeOperation: l.blend,
      draggable: l.type !== 'background',
      sceneFunc(ctx) {
        scene(ctx as unknown as CanvasRenderingContext2D, dataMap.get(node) as never)
      },
    })
    dataMap.set(node, l)
    node.on('click tap', () => store.setSelectedId(l.id))
    node.on('dragmove', () => {
      updateLayer(l.id, { x: node.x(), y: node.y() })
    })
    return node
  }

  const reconcile = () => {
    const list = store.layers()
    const seen = new Set<string>()

    for (const l of list) {
      seen.add(l.id)
      if (l.type === 'background') {
        let bgNode = nodeMap.get(l.id) as Konva.Image | undefined
        if (!bgNode) {
          bgNode = new Konva.Image({ image: bgImage ?? undefined, listening: false })
          nodeMap.set(l.id, bgNode)
          layer.add(bgNode)
        }
        if (bgImage) {
          // cover 适配 1280×720
          const ir = bgImage.naturalWidth / bgImage.naturalHeight
          const sr = STAGE_W / STAGE_H
          let sw = bgImage.naturalWidth
          let sh = bgImage.naturalHeight
          let sx = 0
          let sy = 0
          if (ir > sr) {
            sw = bgImage.naturalHeight * sr
            sx = (bgImage.naturalWidth - sw) / 2
          } else {
            sh = bgImage.naturalWidth / sr
            sy = (bgImage.naturalHeight - sh) / 2
          }
          bgNode.setAttrs({ image: bgImage, crop: { x: sx, y: sy, width: sw, height: sh }, width: STAGE_W, height: STAGE_H })
        }
        bgNode.opacity(l.opacity)
        continue
      }

      let node = nodeMap.get(l.id) as Konva.Shape | undefined
      if (!node) {
        node = makeShape(l)
        nodeMap.set(l.id, node)
        layer.add(node)
      }
      dataMap.set(node, l)
      node.setAttrs({ x: l.x, y: l.y, rotation: l.rotation, opacity: l.opacity, globalCompositeOperation: l.blend })
    }

    // 删除已移除图层
    for (const [id, node] of nodeMap) {
      if (!seen.has(id)) {
        node.destroy()
        nodeMap.delete(id)
      }
    }

    // 选中框始终在最上层
    const sel = list.find(l => l.id === store.selectedId())
    if (sel && sel.type !== 'background') {
      const b = boundsOf(sel)
      selRect.visible(true).setAttrs(b)
      selLabel.visible(true).text(sel.name).x(b.x).y(b.y - 20)
    } else {
      selRect.visible(false)
      selLabel.visible(false)
    }
    selRect.moveToTop()
    selLabel.moveToTop()
    layer.batchDraw()
  }

  onMount(() => {
    stage = new Konva.Stage({ container, width: container.clientWidth, height: container.clientHeight })
    layer = new Konva.Layer()
    stage.add(layer)
    stage.on('click tap', e => {
      if (e.target === stage) store.setSelectedId(null)
    })

    selRect = new Konva.Rect({
      visible: false, listening: false, dash: [6, 4], stroke: '#46d6ff', strokeWidth: 1.5,
    })
    selLabel = new Konva.Text({
      visible: false, listening: false, fill: '#46d6ff', fontSize: 13, fontFamily: 'system-ui',
    })
    layer.add(selRect)
    layer.add(selLabel)

    const ro = new ResizeObserver(fit)
    ro.observe(container)
    fit()

    createEffect(() => {
      const list = store.layers()
      const bg = list.find(l => l.type === 'background') as { src: string } | undefined
      if (bg) {
        const img = new Image()
        img.onload = () => {
          bgImage = img
          reconcile()
        }
        img.src = bg.src
      } else {
        bgImage = null
        reconcile()
      }
    })
    createEffect(reconcile)

    onCleanup(() => {
      ro.disconnect()
      stage.destroy()
    })
  })

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    const kind = e.dataTransfer?.getData('application/x-show-layer')
    if (!kind) return
    const rect = container.getBoundingClientRect()
    const scale = Math.min(rect.width / STAGE_W, rect.height / STAGE_H)
    const ox = (rect.width - STAGE_W * scale) / 2
    const oy = (rect.height - STAGE_H * scale) / 2
    const x = (e.clientX - rect.left - ox) / scale
    const y = (e.clientY - rect.top - oy) / scale
    props.onDropKind(kind, x, y)
  }

  return (
    <div
      ref={container!}
      class="canvas-wrap"
      onDragOver={e => e.preventDefault()}
      onDrop={onDrop}
    />
  )
}
