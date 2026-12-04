<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'

const props = defineProps({
  width: { type: Number, required: true },
  device: { type: String, default: 'desktop' }
})

const stageRef = ref(null)
const canvasRef = ref(null)
const stageW = ref(0)
const contentH = ref(0)
let ro = null

const scale = computed(() => Math.min(1, Math.max(0.18, stageW.value / props.width)))
const sizerW = computed(() => props.width * scale.value)
const sizerH = computed(() => contentH.value * scale.value)

function measure() {
  if (stageRef.value) stageW.value = stageRef.value.clientWidth
  if (canvasRef.value) contentH.value = canvasRef.value.offsetHeight
}

onMounted(() => {
  ro = new ResizeObserver(() => measure())
  if (stageRef.value) ro.observe(stageRef.value)
  if (canvasRef.value) ro.observe(canvasRef.value)
  measure()
  nextTick(measure)
})

onBeforeUnmount(() => ro?.disconnect())
watch(() => props.width, () => nextTick(measure))
</script>

<template>
  <div ref="stageRef" class="device-stage">
    <div class="device-sizer" :style="{ width: `${sizerW}px`, height: `${sizerH}px` }">
      <div
        ref="canvasRef"
        class="device-canvas"
        :class="`device-canvas--${device}`"
        :style="{ width: `${width}px`, transform: `scale(${scale})` }"
      >
        <slot />
      </div>
    </div>
  </div>
</template>

<style scoped>
.device-stage {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 30px 18px 72px;
  background:
    radial-gradient(900px 420px at 50% -10%, color-mix(in srgb, var(--c-brand) 7%, transparent), transparent 70%),
    var(--c-bg-deep);
}
.device-sizer { position: relative; margin: 0 auto; }
.device-canvas {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: top left;
  border-radius: 16px;
  overflow: hidden;
  box-shadow: var(--shadow-pop);
  border: var(--bw) solid var(--c-line);
  background: var(--c-bg);
}
.device-canvas--tablet { border-radius: 22px; }
.device-canvas--phone { border-radius: 30px; border-width: 6px; }
</style>
