<script setup>
import { computed, ref } from 'vue'

const props = defineProps({
  session: { type: Object, required: true },
  pxPerMin: { type: Number, required: true },
  rowH: { type: Number, required: true },
  cabins: { type: Array, required: true },
  dayStart: { type: Number, required: true },
  dayEnd: { type: Number, required: true },
  boardDate: { type: String, required: true },
  preview: { type: Object, default: null },
  conflict: { type: Boolean, default: false },
})
const emit = defineEmits(['preview', 'commit', 'edit'])

const SNAP = 5
const dayLen = computed(() => props.dayEnd - props.dayStart)

// 拖拽中的本地状态: 直接驱动 transform,不经过全局状态,保证跟手
const drag = ref(null) // { mode, dx, dy, snapped }
const root = ref(null)

const baseLeft = computed(() => (props.session.start_min - props.dayStart) * props.pxPerMin)
const baseWidth = computed(() => props.session.duration_min * props.pxPerMin)

const style = computed(() => {
  const s = {
    left: baseLeft.value + 'px',
    width: (drag.value?.mode === 'resize' ? drag.value.snapped.duration_min : props.session.duration_min) * props.pxPerMin + 'px',
    height: props.rowH - 10 + 'px',
  }
  if (drag.value) {
    s.transform = `translate(${drag.value.dx}px, ${drag.value.dy}px)`
    s.zIndex = 20
  }
  return s
})

const classes = computed(() => ({
  done: props.session.status === 'done',
  flagged: props.session.reaction_flag && !props.session.reviewed,
  carried: !!props.session.carried,
  conflict: props.conflict,
  dragging: !!drag.value,
}))

function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d) + n * 86400000).toISOString().slice(0, 10)
}
const snap = (v) => Math.round(v / SNAP) * SNAP
const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

function computeSnap(dx, dy) {
  const s = props.session
  const rawStart = s.start_min + dx / props.pxPerMin
  let snappedRaw = snap(rawStart)
  // 拖出左右边界 -> 换到前/后一天
  let dayOffset = Math.floor((snappedRaw - props.dayStart) / dayLen.value)
  dayOffset = Math.max(-1, Math.min(1, dayOffset))
  let startMin = snappedRaw - dayOffset * dayLen.value
  startMin = Math.max(props.dayStart, Math.min(props.dayEnd - s.duration_min, startMin))
  const cabinIdx = props.cabins.findIndex((c) => c.id === s.cabin_id)
  const targetIdx = Math.max(0, Math.min(props.cabins.length - 1, cabinIdx + Math.round(dy / props.rowH)))
  return {
    start_min: startMin,
    duration_min: s.duration_min,
    cabin_id: props.cabins[targetIdx].id,
    date: addDays(props.boardDate, dayOffset),
    dayOffset,
  }
}

function onPointerDown(e, mode) {
  if (e.button !== 0) return
  e.stopPropagation()
  e.preventDefault()
  const startX = e.clientX
  const startY = e.clientY
  drag.value = { mode, dx: 0, dy: 0, moved: false, snapped: null }

  const onMove = (ev) => {
    if (!drag.value) return
    const dx = ev.clientX - startX
    const dy = ev.clientY - startY
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.value.moved = true
    if (drag.value.mode === 'resize') {
      const dur = Math.max(SNAP, Math.min(props.dayEnd - props.session.start_min, snap(props.session.duration_min + dx / props.pxPerMin)))
      drag.value.dx = dx
      drag.value.dy = 0
      drag.value.snapped = { start_min: props.session.start_min, duration_min: dur, cabin_id: props.session.cabin_id, date: props.boardDate, dayOffset: 0 }
    } else {
      drag.value.dx = dx
      drag.value.dy = dy
      drag.value.snapped = computeSnap(dx, dy)
    }
    emit('preview', props.session.id, drag.value.snapped)
  }
  const onUp = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    const d = drag.value
    drag.value = null
    emit('preview', props.session.id, null)
    if (!d) return
    if (!d.moved) {
      emit('edit', props.session.id)
      return
    }
    const sn = d.snapped
    if (!sn) return
    const s = props.session
    const patch = {}
    if (sn.start_min !== s.start_min) patch.start_min = sn.start_min
    if (sn.duration_min !== s.duration_min) patch.duration_min = sn.duration_min
    if (sn.cabin_id !== s.cabin_id) patch.cabin_id = sn.cabin_id
    if (sn.date !== props.boardDate) patch.date = sn.date
    if (Object.keys(patch).length) emit('commit', props.session.id, patch)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}

const hint = computed(() => {
  const sn = drag.value?.snapped
  if (!sn) return ''
  const cabin = props.cabins.find((c) => c.id === sn.cabin_id)
  const day = sn.dayOffset === -1 ? '前一天 ' : sn.dayOffset === 1 ? '后一天 ' : ''
  return `${day}${fmt(sn.start_min)}~${fmt(sn.start_min + sn.duration_min)} · ${cabin?.name ?? ''}`
})
</script>

<template>
  <div
    ref="root"
    class="session-block"
    :class="classes"
    :style="style"
    @pointerdown="onPointerDown($event, 'move')"
  >
    <div class="sb-line1">
      <span class="sb-name">{{ session.patient_name }}</span>
      <span class="sb-seq">{{ session.seq }}/{{ session.total_sessions }}</span>
    </div>
    <div class="sb-line2">{{ session.body_part }} · {{ fmt(session.start_min) }}</div>
    <div class="resize-handle" @pointerdown="onPointerDown($event, 'resize')" />
    <div v-if="drag && drag.moved" class="drag-hint">{{ hint }}</div>
  </div>
</template>

<style scoped>
.session-block {
  position: absolute;
  top: 5px;
  border-radius: 7px;
  background: #dbeafe;
  border: 1px solid #93c5fd;
  color: #1e3a8a;
  padding: 3px 8px;
  font-size: 11px;
  line-height: 1.35;
  cursor: grab;
  user-select: none;
  touch-action: none;
  overflow: visible;
  will-change: transform;
}
.session-block.done { background: #dcfce7; border-color: #86efac; color: #14532d; }
.session-block.flagged { background: var(--amber-bg); border-color: #f59e0b; color: #78350f; }
.session-block.carried { border-style: dashed; border-color: #a78bfa; }
.session-block.conflict {
  border: 2px solid var(--red);
  box-shadow: 0 0 0 2px rgba(220, 38, 38, .25);
}
.session-block.dragging { cursor: grabbing; opacity: .92; box-shadow: 0 6px 18px rgba(15, 23, 42, .25); }
.sb-line1 { display: flex; justify-content: space-between; gap: 6px; white-space: nowrap; }
.sb-name { font-weight: 700; overflow: hidden; text-overflow: ellipsis; }
.sb-seq { color: inherit; opacity: .7; flex: none; }
.sb-line2 { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; opacity: .8; }
.resize-handle {
  position: absolute;
  right: -3px;
  top: 0;
  bottom: 0;
  width: 9px;
  cursor: ew-resize;
  border-radius: 4px;
}
.resize-handle:hover { background: rgba(37, 99, 235, .25); }
.drag-hint {
  position: absolute;
  bottom: calc(100% + 6px);
  left: 0;
  background: #0f172a;
  color: #fff;
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 11px;
  white-space: nowrap;
  pointer-events: none;
  z-index: 30;
}
</style>
