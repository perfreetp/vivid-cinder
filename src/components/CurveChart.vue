<script setup>
import { computed } from 'vue'
import { HOUR_LABELS } from '../../shared/domain.mjs'

// 通用 24 时段 SVG 曲线对比图：多系列 + 容量线 + 容忍带 + 超限时段底纹/红点
const props = defineProps({
  series: { type: Array, default: () => [] }, // [{name,color,points,width?,dash?}]
  capacity: { type: Number, default: 0 },
  tolerance: { type: Number, default: 0 },
  bandPoints: { type: Array, default: null }, // 容忍带参考曲线（通常为合同曲线）
  overMask: { type: Array, default: null },  // boolean[24]
  markSeriesIndex: { type: Number, default: -1 }, // 在该系列上标超限红点
  height: { type: Number, default: 340 },
  yMax: { type: Number, default: 0 },
  unit: { type: String, default: 'MW' },
  showXLabels: { type: Boolean, default: true }
})

const W = 980
const PAD = { l: 58, r: 20, t: 18, b: 36 }
const H = props.height
const plotW = W - PAD.l - PAD.r
const plotH = H - PAD.t - PAD.b
const slotW = plotW / 24

const allValues = computed(() => {
  const vals = []
  for (const s of props.series) for (const p of s.points || []) vals.push(Number(p) || 0)
  if (props.bandPoints) for (const p of props.bandPoints) vals.push(Number(p) || 0)
  if (props.capacity) vals.push(props.capacity)
  return vals
})

const yMax = computed(() => {
  if (props.yMax > 0) return props.yMax
  const m = Math.max(1, ...allValues.value)
  return Math.ceil((m * 1.12) / 50) * 50
})
const yMin = 0

function x(h) { return PAD.l + slotW * (h + 0.5) }
function y(v) { return PAD.t + plotH - ((Number(v) || 0) - yMin) / (yMax.value - yMin) * plotH }

const gridLines = computed(() => {
  const n = 5
  const arr = []
  for (let i = 0; i <= n; i++) {
    const v = yMin + (yMax.value - yMin) * (i / n)
    arr.push({ v, y: y(v), label: Math.round(v) })
  }
  return arr
})

function pathOf(points) {
  if (!points || !points.length) return ''
  return points.map((p, h) => `${h === 0 ? 'M' : 'L'}${x(h).toFixed(1)},${y(p).toFixed(1)}`).join(' ')
}

const bandPath = computed(() => {
  if (!props.bandPoints || !props.tolerance) return null
  const upper = props.bandPoints.map((p, h) => `${h === 0 ? 'M' : 'L'}${x(h).toFixed(1)},${y(Number(p) + props.tolerance).toFixed(1)}`).join(' ')
  const lower = [...props.bandPoints].reverse().map((p, i) => {
    const h = 23 - i
    return `L${x(h).toFixed(1)},${y(Math.max(0, Number(p) - props.tolerance)).toFixed(1)}`
  }).join(' ')
  return upper + ' ' + lower + ' Z'
})

const overRects = computed(() => {
  if (!props.overMask) return []
  return props.overMask.map((over, h) => over ? { h, x: PAD.l + slotW * h, w: slotW } : null).filter(Boolean)
})

const overDots = computed(() => {
  if (!props.overMask || props.markSeriesIndex < 0) return []
  const s = props.series[props.markSeriesIndex]
  if (!s) return []
  return props.overMask.map((over, h) => over ? { h, cx: x(h), cy: y(s.points[h]), v: s.points[h] } : null).filter(Boolean)
})

const xLabels = computed(() => HOUR_LABELS.map((label, h) => ({ h, label, x: x(h), show: h % 3 === 0 })))
</script>

<template>
  <div class="curve-wrap">
    <svg class="curve-svg" :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="xMidYMid meet" role="img">
      <!-- 超限时段底纹 -->
      <rect v-for="r in overRects" :key="'ov'+r.h" :x="r.x" :y="PAD.t" :width="r.w" :height="plotH" fill="#dc2f2f" opacity="0.07" />

      <!-- 容忍带 -->
      <path v-if="bandPath" :d="bandPath" fill="#f59e0b" opacity="0.12" />

      <!-- 网格与 Y 轴 -->
      <g>
        <line v-for="g in gridLines" :key="'g'+g.v" :x1="PAD.l" :x2="W-PAD.r" :y1="g.y" :y2="g.y" stroke="#e6ecf5" stroke-width="1" />
        <text v-for="g in gridLines" :key="'gl'+g.v" :x="PAD.l-9" :y="g.y+4" text-anchor="end" font-size="11" fill="#7a8aa3">{{ g.label }}</text>
      </g>

      <!-- X 轴 -->
      <line :x1="PAD.l" :x2="W-PAD.r" :y1="PAD.t+plotH" :y2="PAD.t+plotH" stroke="#ccd6e6" stroke-width="1.2" />
      <text v-if="showXLabels" v-for="l in xLabels" :key="'x'+l.h" v-show="l.show" :x="l.x" :y="H-12" text-anchor="middle" font-size="11" fill="#7a8aa3">{{ l.label.slice(0,2) }}</text>
      <text :x="PAD.l" :y="12" font-size="11" fill="#7a8aa3">{{ unit }}</text>

      <!-- 容量线 -->
      <g v-if="capacity > 0">
        <line :x1="PAD.l" :x2="W-PAD.r" :y1="y(capacity)" :y2="y(capacity)" stroke="#dc2f2f" stroke-width="1.6" stroke-dasharray="7 5" />
        <text :x="W-PAD.r-4" :y="y(capacity)-6" text-anchor="end" font-size="11.5" font-weight="700" fill="#dc2f2f">机组容量 {{ capacity }}MW</text>
      </g>

      <!-- 曲线系列 -->
      <g v-for="(s, i) in series" :key="'s'+i">
        <path :d="pathOf(s.points)" fill="none" :stroke="s.color" :stroke-width="s.width || 2.4"
              :stroke-dasharray="s.dash || (s.dashed ? '6 5' : null)" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
        <circle v-for="(p, h) in (s.points || [])" :key="'pt'+i+'-'+h" :cx="x(h)" :cy="y(p)" r="0" fill="transparent">
          <title>{{ s.name }} {{ HOUR_LABELS[h] }}：{{ p }} {{ unit }}</title>
        </circle>
      </g>

      <!-- 超限红点 -->
      <g v-for="d in overDots" :key="'dot'+d.h">
        <circle :cx="d.cx" :cy="d.cy" r="5.5" fill="#dc2f2f" stroke="#fff" stroke-width="2" />
        <title>超限时段 {{ HOUR_LABELS[d.h] }}：{{ d.v }} {{ unit }}</title>
      </g>
    </svg>

    <div v-if="series.length" class="curve-legend">
      <span v-for="(s, i) in series" :key="'lg'+i" class="legend-item">
        <span class="legend-line" :style="{ background: s.color, height: s.dashed ? '0' : '4px', borderTop: s.dashed ? `3px dashed ${s.color}` : 'none' }"></span>
        {{ s.name }}
      </span>
      <span v-if="bandPoints && tolerance" class="legend-item">
        <span class="legend-swatch" style="background: rgba(245,158,11,.25); border:1px solid #f59e0b"></span>
        考核容忍带 ±{{ tolerance }}MW
      </span>
      <span v-if="overMask && overMask.some(Boolean)" class="legend-item over-flag">
        <span class="legend-swatch" style="background: rgba(220,47,47,.25); border:1px solid #dc2f2f"></span>
        超限时段（共 {{ overMask.filter(Boolean).length }} 段）
      </span>
    </div>
  </div>
</template>
