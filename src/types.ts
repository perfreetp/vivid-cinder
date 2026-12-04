// 全局类型定义 —— 水舞秀效果预演

export type LayerType = 'background' | 'jet' | 'fog' | 'light'

/** 与 Canvas globalCompositeOperation 对齐的混合模式 */
export type BlendMode = 'source-over' | 'lighter' | 'screen' | 'multiply' | 'overlay'

export const BLEND_LABELS: Record<BlendMode, string> = {
  'source-over': '正常',
  lighter: '加色(变亮)',
  screen: '滤色',
  multiply: '正片叠底',
  overlay: '叠加',
}

export const BLEND_OPTIONS: BlendMode[] = [
  'source-over',
  'lighter',
  'screen',
  'multiply',
  'overlay',
]

/** 关键帧:挂在某个图层上,记录某一拍时的动画值 */
export interface Keyframe {
  id: string
  beat: number
  /** 水柱:高度倍率;灯光:亮度;雾化:浓度倍率;其它图层:仅透明度 */
  value: number
}

interface BaseLayer {
  id: string
  name: string
  type: LayerType
  x: number
  y: number
  opacity: number // 0..1
  blend: BlendMode
  rotation: number
  keyframes: Keyframe[]
}

export interface BackgroundLayer extends BaseLayer {
  type: 'background'
  src: string
  width: number
  height: number
  locked: true
}

export interface JetLayer extends BaseLayer {
  type: 'jet'
  /** 射程(画布 px),决定抛物线水平跨度 */
  range: number
  /** 仰角(度),决定抛物线高度 */
  elevation: number
  /** 水柱粗细 px */
  thickness: number
  color: string
  /** 关键帧驱动:当前高度倍率 0..1.4(基础值 1) */
  heightScale: number
}

export interface FogLayer extends BaseLayer {
  type: 'fog'
  width: number
  height: number
  /** 粒径 px —— 体现在径向渐变软化半径与模糊 */
  particle: number
  /** 浓度 0..1 —— 体现在不透明度 */
  density: number
  color: string
}

export interface LightLayer extends BaseLayer {
  type: 'light'
  radius: number
  color: string
  /** 亮度 0..1.5 —— 决定径向渐变整体强度 */
  brightness: number
  /** 渐变中心偏移(相对圆心,-0.5..0.5),用于匹配底片光向 */
  offsetX: number
  offsetY: number
}

export type ShowLayer = BackgroundLayer | JetLayer | FogLayer | LightLayer

export interface LightDirection {
  /** 九宫格加权得到的方向向量,分量 -1..1 */
  dx: number
  dy: number
  /** 中文方位,如 "左上方" */
  label: string
  /** 最亮区域亮度 0..255 */
  strength: number
}

export interface Toast {
  id: string
  title: string
  body?: string
  kind: 'info' | 'suggest'
}
