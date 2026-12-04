<script setup>
import { computed } from 'vue'
import CurveChart from './CurveChart.vue'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  modelValue: { type: Array, required: true },
  capacity: { type: Number, default: 0 },
  unitName: { type: String, default: '机组' },
  disabled: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue'])

// 典型日形状（与服务端 domain.DAILY_SHAPE 同构），用于一键填充演示
const SHAPE = [
  0.56, 0.53, 0.51, 0.49, 0.48, 0.50, 0.56, 0.63,
  0.72, 0.80, 0.85, 0.88, 0.90, 0.88, 0.86, 0.85,
  0.88, 0.92, 0.97, 1.00, 0.96, 0.90, 0.80, 0.68
]

function setPoint(h, raw) {
  const next = [...props.modelValue]
  const v = raw === '' ? 0 : Number(raw)
  next[h] = Number.isFinite(v) ? v : 0
  emit('update:modelValue', next)
}
function fillTypical() {
  const cap = props.capacity || 600
  emit('update:modelValue', SHAPE.map((s) => Math.round(cap * s * 0.95 * 10) / 10))
}
function clearAll() {
  emit('update:modelValue', Array(24).fill(0))
}

const overMask = computed(() => props.modelValue.map((v) => props.capacity > 0 && Number(v) > props.capacity + 1e-6))
const overCount = computed(() => overMask.value.filter(Boolean).length)
const totalEnergy = computed(() => Math.round(props.modelValue.reduce((s, v) => s + (Number(v) || 0), 0) * 10) / 10)
const peak = computed(() => Math.max(0, ...props.modelValue.map((v) => Number(v) || 0)))
const series = computed(() => [{ name: '申报出力曲线', color: '#1769e0', points: props.modelValue }])
</script>

<template>
  <div class="curve-editor" :class="{ disabled }">
    <div class="curve-editor-toolbar">
      <div class="flex gap-8 flex-wrap">
        <span class="chip" :class="overCount ? 'red' : 'blue'">超限时段 {{ overCount }} 段</span>
        <span class="chip slate no-dot">合计 {{ totalEnergy }} MWh</span>
        <span class="chip slate no-dot">峰值 {{ peak }} MW</span>
        <span v-if="capacity" class="chip slate no-dot">容量 {{ capacity }} MW（{{ unitName }}）</span>
      </div>
      <div class="flex gap-6">
        <button type="button" class="btn btn-sm btn-ghost" :disabled="disabled" @click="fillTypical">
          <AppIcon name="zap" :size="14" /> 填充典型曲线
        </button>
        <button type="button" class="btn btn-sm btn-ghost" :disabled="disabled" @click="clearAll">
          <AppIcon name="reset" :size="14" /> 清零
        </button>
      </div>
    </div>

    <CurveChart :series="series" :capacity="capacity" :over-mask="overMask" :mark-series-index="0" :height="230" />

    <div class="curve-editor-grid mt-12">
      <div v-for="(v, h) in modelValue" :key="h" class="curve-cell">
        <label>{{ String(h).padStart(2, '0') }}:00</label>
        <input
          type="number" min="0" step="0.1"
          :class="{ 'over-cap': overMask[h] }"
          :value="v" :disabled="disabled"
          @input="setPoint(h, $event.target.value)"
        />
      </div>
    </div>
    <div v-if="overCount" class="alert red mt-12 mb-0">
      <AppIcon name="alert-circle" :size="17" />
      <span>有 {{ overCount }} 个时段申报出力超过机组容量 {{ capacity }}MW，提交时将被拦截；请下调标红时段数值。</span>
    </div>
  </div>
</template>

<style scoped>
.curve-editor-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 6px; }
.curve-editor.disabled { opacity: .85; }
</style>
