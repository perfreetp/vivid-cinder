<script setup>
import { computed, reactive } from 'vue'
import { useScheduleStore } from '../stores/schedule'
import { useMetaStore } from '../stores/meta'
import SessionBlock from './SessionBlock.vue'

const props = defineProps({
  pxPerMin: { type: Number, default: 2 },
})

const emit = defineEmits(['edit'])

const store = useScheduleStore()
const meta = useMetaStore()

const ROW_H = 64
const dayLen = computed(() => meta.dayEnd - meta.dayStart)
const boardWidth = computed(() => dayLen.value * props.pxPerMin)

// 顶部时间刻度: 每小时一个主刻度
const ticks = computed(() => {
  const list = []
  for (let m = meta.dayStart; m <= meta.dayEnd; m += 30) {
    list.push({
      min: m,
      left: (m - meta.dayStart) * props.pxPerMin,
      hour: m % 60 === 0,
      label: m % 60 === 0 ? `${String(m / 60).padStart(2, '0')}:00` : '',
    })
  }
  return list
})

// 拖拽预览存这里(浅响应,避免深层追踪几百个对象)
const previews = reactive({})

function onPreview(id, preview) {
  if (preview) previews[id] = preview
  else delete previews[id]
}

function onCommit(id, patch) {
  delete previews[id]
  store.moveSession(id, patch).catch(() => {})
}

// 实时重叠检测: 以预览值覆盖原始值后,按舱扫描
const liveConflicts = computed(() => {
  const byCabin = new Map()
  for (const s of store.sessions) {
    const p = previews[s.id]
    const cabin = p?.cabin_id ?? s.cabin_id
    const start = p?.start_min ?? s.start_min
    const dur = p?.duration_min ?? s.duration_min
    const date = p?.date ?? s.date
    if (date !== store.date) continue // 被拖出当天的不再参与
    if (!byCabin.has(cabin)) byCabin.set(cabin, [])
    byCabin.get(cabin).push({ id: s.id, start, end: start + dur })
  }
  const ids = new Set()
  for (const list of byCabin.values()) {
    list.sort((a, b) => a.start - b.start)
    let maxEnd = -1
    let maxId = -1
    for (const it of list) {
      if (it.start < maxEnd) {
        ids.add(it.id)
        if (maxId !== -1) ids.add(maxId)
      }
      if (it.end > maxEnd) { maxEnd = it.end; maxId = it.id }
    }
  }
  return ids
})

const conflictSet = computed(() => {
  // 无拖拽时直接用服务端结果;拖拽时用本地实时结果
  return Object.keys(previews).length ? liveConflicts.value : store.conflictSet
})

function sessionsOf(cabinId) {
  return store.sessions.filter((s) => s.cabin_id === cabinId)
}

function fmtMin(m) {
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}
</script>

<template>
  <div class="board-wrap card">
    <div class="board-scroll">
      <div class="board-inner" :style="{ width: boardWidth + 96 + 'px' }">
        <!-- 时间刻度行 -->
        <div class="ruler-row">
          <div class="cabin-head ruler-corner">治疗舱</div>
          <div class="ruler" :style="{ width: boardWidth + 'px' }">
            <div
              v-for="t in ticks"
              :key="t.min"
              class="tick"
              :class="{ hour: t.hour }"
              :style="{ left: t.left + 'px' }"
            >
              <span v-if="t.label" class="tick-label">{{ t.label }}</span>
            </div>
          </div>
        </div>
        <!-- 每个治疗舱一行 -->
        <div v-for="cabin in meta.cabins" :key="cabin.id" class="cabin-row">
          <div class="cabin-head">{{ cabin.name }}</div>
          <div class="lane" :style="{ width: boardWidth + 'px' }">
            <div
              v-for="t in ticks"
              :key="t.min"
              class="gridline"
              :class="{ hour: t.hour }"
              :style="{ left: t.left + 'px' }"
            />
            <SessionBlock
              v-for="s in sessionsOf(cabin.id)"
              :key="s.id"
              :session="s"
              :px-per-min="pxPerMin"
              :row-h="ROW_H"
              :cabins="meta.cabins"
              :day-start="meta.dayStart"
              :day-end="meta.dayEnd"
              :board-date="store.date"
              :preview="previews[s.id]"
              :conflict="conflictSet.has(s.id)"
              @preview="onPreview"
              @commit="onCommit"
              @edit="emit('edit', $event)"
            />
          </div>
        </div>
      </div>
    </div>
    <div class="legend row">
      <span><i class="dot pending" />待执行</span>
      <span><i class="dot done" />已完成</span>
      <span><i class="dot flagged" />反应超阈值待复核</span>
      <span><i class="dot carried" />跨月结转</span>
      <span><i class="dot conflict" />时间重叠</span>
      <span class="muted">拖动改时间(拖出左右边界可换日,后续疗次自动顺延);上下拖动换舱;拖右缘改时长</span>
    </div>
  </div>
</template>

<style scoped>
.board-wrap { padding: 0; overflow: hidden; }
.board-scroll { overflow-x: auto; }
.board-inner { min-width: 100%; }
.ruler-row { display: flex; border-bottom: 1px solid var(--border); position: sticky; top: 0; background: var(--panel); z-index: 5; }
.cabin-head {
  width: 96px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 600;
  color: var(--muted);
  border-right: 1px solid var(--border);
  background: #f8fafc;
  position: sticky;
  left: 0;
  z-index: 4;
}
.ruler-corner { height: 34px; }
.ruler { position: relative; height: 34px; }
.tick { position: absolute; top: 0; bottom: 0; border-left: 1px solid #eef2f7; }
.tick.hour { border-left-color: var(--border); }
.tick-label { position: absolute; top: 8px; left: 4px; font-size: 11px; color: var(--muted); white-space: nowrap; }
.cabin-row { display: flex; border-bottom: 1px solid var(--border); }
.cabin-row:last-of-type { border-bottom: none; }
.cabin-row .cabin-head { height: 64px; }
.lane { position: relative; height: 64px; }
.gridline { position: absolute; top: 0; bottom: 0; border-left: 1px solid #f4f7fa; pointer-events: none; }
.gridline.hour { border-left-color: #edf1f6; }
.legend { padding: 10px 16px; gap: 16px; flex-wrap: wrap; font-size: 12px; color: var(--muted); border-top: 1px solid var(--border); }
.legend .dot { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 5px; vertical-align: -1px; }
.dot.pending { background: #3b82f6; }
.dot.done { background: #22c55e; }
.dot.flagged { background: #f59e0b; }
.dot.carried { background: #a78bfa; }
.dot.conflict { background: transparent; border: 2px solid var(--red); width: 7px; height: 7px; }
</style>
