import { createSignal } from 'solid-js'
import type {
  BackgroundLayer,
  FogLayer,
  JetLayer,
  LightLayer,
  ShowLayer,
  Toast,
} from './types'

let seq = 0
export const uid = (p = 'id') => `${p}_${Date.now().toString(36)}_${(seq++).toString(36)}`

/* ---------------- 图层数据 ---------------- */
const [layers, setLayers] = createSignal<ShowLayer[]>([])
const [selectedId, setSelectedId] = createSignal<string | null>(null)
const [toasts, setToasts] = createSignal<Toast[]>([])

/* ---------------- 时间轴状态 ---------------- */
const [totalBeats, setTotalBeats] = createSignal(16)
const [currentBeat, setCurrentBeat] = createSignal(0)
const [playing, setPlaying] = createSignal(false)
/** 每分钟节拍数,决定预览播放速度 */
const [bpm, setBpm] = createSignal(60)

/* ---------------- 提示消息 ---------------- */
export function pushToast(title: string, body: string | undefined, kind: Toast['kind'] = 'info', ttl = 6000) {
  const t: Toast = { id: uid('toast'), title, body, kind }
  setToasts(prev => [...prev, t])
  setTimeout(() => setToasts(prev => prev.filter(x => x.id !== t.id)), ttl)
}
export const dismissToast = (id: string) => setToasts(prev => prev.filter(x => x.id !== id))

/* ---------------- 图层增删改 ---------------- */
export function addBackground(img: HTMLImageElement, src: string): BackgroundLayer {
  const bg: BackgroundLayer = {
    id: uid('bg'),
    name: '现场实拍底片(背景·已锁定)',
    type: 'background',
    x: 0,
    y: 0,
    rotation: 0,
    opacity: 1,
    blend: 'source-over',
    keyframes: [],
    src,
    width: img.naturalWidth,
    height: img.naturalHeight,
    locked: true,
  }
  // 底片始终在最底,且全局只保留一张
  setLayers(prev => [bg, ...prev.filter(l => l.type !== 'background')])
  setSelectedId(bg.id)
  return bg
}

export function addJet(x: number, y: number): JetLayer {
  const l: JetLayer = {
    id: uid('jet'),
    name: `水柱 ${layers().filter(l => l.type === 'jet').length + 1}`,
    type: 'jet',
    x, y, rotation: 0,
    opacity: 0.95,
    blend: 'source-over',
    keyframes: [],
    range: 220,
    elevation: 60,
    thickness: 10,
    color: '#bfeaff',
    heightScale: 1,
  }
  setLayers(prev => [...prev, l])
  setSelectedId(l.id)
  return l
}

export function addFog(x: number, y: number): FogLayer {
  const l: FogLayer = {
    id: uid('fog'),
    name: `雾化 ${layers().filter(l => l.type === 'fog').length + 1}`,
    type: 'fog',
    x, y, rotation: 0,
    opacity: 0.55,
    blend: 'source-over',
    keyframes: [],
    width: 260,
    height: 110,
    particle: 40,
    density: 0.5,
    color: '#e8f4ff',
  }
  setLayers(prev => [...prev, l])
  setSelectedId(l.id)
  return l
}

export function addLight(x: number, y: number): LightLayer {
  const l: LightLayer = {
    id: uid('light'),
    name: `灯光光斑 ${layers().filter(l => l.type === 'light').length + 1}`,
    type: 'light',
    x, y, rotation: 0,
    opacity: 1,
    blend: 'lighter',
    keyframes: [],
    radius: 150,
    color: '#ffd9a0',
    brightness: 0.9,
    offsetX: 0,
    offsetY: 0,
  }
  setLayers(prev => [...prev, l])
  setSelectedId(l.id)
  return l
}

export function removeLayer(id: string) {
  setLayers(prev => prev.filter(l => l.id !== id))
  setSelectedId(cur => (cur === id ? null : cur))
}

export function duplicateLayer(id: string) {
  const src = layers().find(l => l.id === id)
  if (!src || src.type === 'background') return
  const copy = { ...structuredClone(src), id: uid(src.type), name: src.name + ' 副本' }
  copy.keyframes = src.keyframes.map(k => ({ ...k, id: uid('kf') }))
  setLayers(prev => {
    const i = prev.findIndex(l => l.id === id)
    const next = [...prev]
    next.splice(i + 1, 0, copy)
    return next
  })
  setSelectedId(copy.id)
}

/** 通用属性更新(强类型在各面板里保证) */
export function updateLayer(id: string, patch: Partial<ShowLayer>) {
  setLayers(prev => prev.map(l => (l.id === id ? ({ ...l, ...patch } as ShowLayer) : l)))
}

export function moveLayer(id: string, dir: -1 | 1) {
  setLayers(prev => {
    const i = prev.findIndex(l => l.id === id)
    const j = i + dir
    // 背景层固定在最底,不允许跨越
    if (i < 0 || j < 0 || j >= prev.length) return prev
    if (prev[i].type === 'background' || prev[j].type === 'background') return prev
    const next = [...prev]
    ;[next[i], next[j]] = [next[j], next[i]]
    return next
  })
}

/* ---------------- 关键帧 ---------------- */
export function addKeyframe(layerId: string, beat: number, value: number) {
  setLayers(prev =>
    prev.map(l => {
      if (l.id !== layerId) return l
      const exist = l.keyframes.find(k => k.beat === beat)
      const keyframes = exist
        ? l.keyframes.map(k => (k.beat === beat ? { ...k, value } : k))
        : [...l.keyframes, { id: uid('kf'), beat, value }].sort((a, b) => a.beat - b.beat)
      return { ...l, keyframes } as ShowLayer
    }),
  )
}

export function removeKeyframe(layerId: string, kfId: string) {
  setLayers(prev =>
    prev.map(l =>
      l.id === layerId ? ({ ...l, keyframes: l.keyframes.filter(k => k.id !== kfId) } as ShowLayer) : l,
    ),
  )
}

/** 线性插值取某一拍的动画值;无关键帧时返回 null */
export function valueAtBeat(l: ShowLayer, beat: number): number | null {
  const kfs = l.keyframes
  if (!kfs.length) return null
  if (beat <= kfs[0].beat) return kfs[0].value
  const last = kfs[kfs.length - 1]
  if (beat >= last.beat) return last.value
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i]
    const b = kfs[i + 1]
    if (beat >= a.beat && beat <= b.beat) {
      const t = (beat - a.beat) / (b.beat - a.beat)
      return a.value + (b.value - a.value) * t
    }
  }
  return last.value
}

/* ---------------- 播放循环 ---------------- */
let timer: ReturnType<typeof setTimeout> | null = null
function applyBeat(beat: number) {
  setCurrentBeat(beat)
  setLayers(prev =>
    prev.map(l => {
      const v = valueAtBeat(l, beat)
      if (v === null) return l
      if (l.type === 'jet') return { ...l, heightScale: v } as ShowLayer
      if (l.type === 'light') return { ...l, brightness: v } as ShowLayer
      if (l.type === 'fog') return { ...l, density: v } as ShowLayer
      return { ...l, opacity: v } as ShowLayer
    }),
  )
}

export function togglePlay() {
  if (playing()) {
    setPlaying(false)
    if (timer) clearTimeout(timer)
    timer = null
    return
  }
  setPlaying(true)
  // 每次按当前 BPM 重新调度,BPM 调整即时生效
  const tick = () => {
    const next = (currentBeat() + 1) % (totalBeats() + 1)
    applyBeat(next)
    if (playing()) timer = setTimeout(tick, (60 / bpm()) * 1000)
  }
  timer = setTimeout(tick, (60 / bpm()) * 1000)
}

export function scrubTo(beat: number) {
  applyBeat(Math.max(0, Math.min(totalBeats(), beat)))
}

/* ---------------- 导出 ---------------- */
export const store = {
  layers,
  selectedId,
  setSelectedId,
  toasts,
  totalBeats,
  setTotalBeats,
  currentBeat,
  playing,
  bpm,
  setBpm,
}
