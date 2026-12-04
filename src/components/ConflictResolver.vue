<script setup>
import { ref, computed } from 'vue'
import { useRecordsStore } from '../stores/records.js'
import { useSyncStore } from '../stores/sync.js'
import { BIZ_TYPES } from '../config/bizTypes.js'
import { getSite, getUnit, STAGE_META } from '../../shared/domain.mjs'
import { displayFieldValue, fmtDateTime, shortId } from '../lib/format.js'
import CurveChart from './CurveChart.vue'
import AppIcon from './AppIcon.vue'

const records = useRecordsStore()
const sync = useSyncStore()
const index = ref(0)
const resolving = ref(false)

const queue = computed(() => records.conflicts)
const idx = computed(() => Math.min(index.value, Math.max(0, queue.value.length - 1)))
const current = computed(() => queue.value[idx.value] || null)

const schema = computed(() => (current.value ? BIZ_TYPES[current.value.bizType] : null))
const site = computed(() => (current.value ? getSite(current.value.siteId) : null))
const unit = computed(() => (current.value ? getUnit(current.value.siteId, current.value.unitId) : null))
const ctx = computed(() => ({ records: records.records, site: site.value, unit: unit.value }))

const localDoc = computed(() => current.value)
const remoteDoc = computed(() => current.value?.conflictServer || null)

const diffRows = computed(() => {
  if (!schema.value || !localDoc.value || !remoteDoc.value) return []
  return schema.value.fields
    .filter((f) => f.type !== 'curve')
    .map((f) => {
      const lv = localDoc.value.payload?.[f.key]
      const rv = remoteDoc.value.payload?.[f.key]
      const changed = JSON.stringify(lv ?? null) !== JSON.stringify(rv ?? null)
      return {
        key: f.key,
        label: f.label.replace(/（.*?）/g, ''),
        localText: displayFieldValue(f, lv, ctx.value),
        remoteText: displayFieldValue(f, rv, ctx.value),
        changed
      }
    })
    .filter((r) => r.changed || r.key !== 'remark') // 有差异的字段 + 备注始终展示
})

const curveField = computed(() => schema.value?.fields.find((f) => f.type === 'curve') || null)
const localCurve = computed(() => localDoc.value?.payload?.curve || [])
const remoteCurve = computed(() => remoteDoc.value?.payload?.curve || [])
const curveChanged = computed(() => JSON.stringify(localCurve.value) !== JSON.stringify(remoteCurve.value))

const metaRows = computed(() => {
  if (!localDoc.value || !remoteDoc.value) return []
  const l = localDoc.value, r = remoteDoc.value
  return [
    {
      label: '记录状态',
      local: STAGE_META[l.status]?.label || l.status,
      remote: STAGE_META[r.status]?.label || r.status,
      changed: l.status !== r.status
    },
    {
      label: '服务端版本',
      local: `基于 rev ${l.syncBaseRev || 0}（本地编辑 ${l.syncState}）`,
      remote: `rev ${r.rev}（${r.updatedBy?.name || '他人'} 于 ${fmtDateTime(r.updatedAt)} 修改）`,
      changed: true
    },
    {
      label: '最近操作人',
      local: `${l.updatedBy?.name || '—'} · ${fmtDateTime(l.updatedAt)}`,
      remote: `${r.updatedBy?.name || '—'} · ${fmtDateTime(r.updatedAt)}`,
      changed: (l.updatedBy?.id || '') !== (r.updatedBy?.id || '') || l.updatedAt !== r.updatedAt
    }
  ]
})

async function choose(choice) {
  if (!current.value || resolving.value) return
  resolving.value = true
  try {
    await sync.resolveConflict(current.value.id, choice)
    // 队列实时缩短；index 保持指向“下一条”
  } finally {
    resolving.value = false
  }
}
</script>

<template>
  <div class="conflict-resolver" v-if="current">
    <!-- 进度 -->
    <div class="cr-progress">
      <div class="flex gap-8 flex-wrap" style="align-items:center">
        <span class="chip red"><AppIcon name="git-merge" :size="13" /> 冲突 {{ idx + 1 }} / {{ queue.length }} 条</span>
        <span class="small muted">同一条记录被不同终端/人员修改，需逐条选择保留哪边</span>
      </div>
      <div class="cr-dots">
        <span v-for="(c, i) in queue" :key="c.id" class="cr-dot" :class="{ active: i === idx }" :title="c.id">{{ i + 1 }}</span>
      </div>
    </div>

    <div class="cr-title-row">
      <span class="type-tag" :class="schema.color">
        <AppIcon :name="schema.icon" :size="14" /> {{ schema.label }}
      </span>
      <strong>{{ site?.name }} · {{ unit?.name || current.unitId }}</strong>
      <span class="mono small muted">{{ current.id }}</span>
      <span class="spacer"></span>
      <span class="chip" :class="current.status === 'returned' ? 'red' : 'blue'">{{ STAGE_META[current.status]?.label }}</span>
    </div>

    <div class="alert amber">
      <AppIcon name="alert-triangle" :size="18" />
      <span>
        推送时检测到版本冲突：你的本地修改基于 <b>rev {{ current.syncBaseRev || 0 }}</b>，
        而总部/其他终端已将该记录推进到 <b>rev {{ remoteDoc.rev }}</b>（{{ remoteDoc.updatedBy?.name }}，{{ fmtDateTime(remoteDoc.updatedAt) }}）。
        请逐字段核对下方差异，选择保留哪一边；处理完自动进入下一条。
      </span>
    </div>

    <!-- 元信息差异 -->
    <div class="diff-grid">
      <div class="diff-col local">
        <div class="diff-col-head"><AppIcon name="hard-drive" :size="16" /> 本地版本（本机现场录入）</div>
        <div v-for="m in metaRows" :key="'lm'+m.label" class="diff-row" :class="{ changed: m.changed }">
          <div class="d-k">{{ m.label }}</div>
          <div class="d-v">{{ m.local }}</div>
        </div>
      </div>
      <div class="diff-col remote">
        <div class="diff-col-head"><AppIcon name="cloud" :size="16" /> 远端版本（总部/其他终端）</div>
        <div v-for="m in metaRows" :key="'rm'+m.label" class="diff-row" :class="{ changed: m.changed }">
          <div class="d-k">{{ m.label }}</div>
          <div class="d-v">{{ m.remote }}</div>
        </div>
      </div>
    </div>

    <!-- 字段差异 -->
    <div v-if="diffRows.length" class="diff-grid mt-12">
      <div class="diff-col local">
        <div class="diff-col-head"><AppIcon name="edit" :size="16" /> 本地字段值</div>
        <div v-for="r in diffRows" :key="'lf'+r.key" class="diff-row" :class="{ changed: r.changed }">
          <div class="d-k">{{ r.label }}</div>
          <div class="d-v">{{ r.localText }}</div>
        </div>
      </div>
      <div class="diff-col remote">
        <div class="diff-col-head"><AppIcon name="database" :size="16" /> 远端字段值</div>
        <div v-for="r in diffRows" :key="'rf'+r.key" class="diff-row" :class="{ changed: r.changed }">
          <div class="d-k">{{ r.label }}</div>
          <div class="d-v">{{ r.remoteText }}</div>
        </div>
      </div>
    </div>

    <!-- 曲线差异 -->
    <div v-if="curveField" class="mt-16">
      <div class="flex gap-8 mb-8">
        <strong style="font-size:14px">申报曲线对比</strong>
        <span v-if="curveChanged" class="chip amber">曲线 24 时段存在差异</span>
        <span v-else class="chip green">曲线一致</span>
      </div>
      <div class="diff-grid curve-diff-grid">
        <div class="diff-col local">
          <div class="diff-col-head">本地曲线（蓝）</div>
          <div class="diff-curve">
            <CurveChart :series="[{ name: '本地申报', color: '#1769e0', points: localCurve }]" :capacity="unit?.capacity || 0" :height="210" />
          </div>
        </div>
        <div class="diff-col remote">
          <div class="diff-col-head">远端曲线（橙）</div>
          <div class="diff-curve">
            <CurveChart :series="[{ name: '远端申报', color: '#d97706', points: remoteCurve }]" :capacity="unit?.capacity || 0" :height="210" />
          </div>
        </div>
      </div>
    </div>

    <!-- 裁决操作 -->
    <div class="cr-actions">
      <button class="btn btn-ghost" :disabled="resolving" @click="choose('server')">
        <AppIcon name="check" :size="16" /> 保留远端版本（采用总部/他人修改，放弃本地改动）
      </button>
      <button class="btn btn-primary" :disabled="resolving" @click="choose('local')">
        <AppIcon name="send" :size="16" /> 保留本地版本（覆盖远端并同步）
      </button>
    </div>
  </div>

  <div v-else class="empty">
    <div class="e-ico"><AppIcon name="check-circle" :size="34" /></div>
    <h4>没有待处理的冲突</h4>
    <p>所有记录均已与总部版本一致。可在同步中心一键制造并发冲突场景进行演练。</p>
  </div>
</template>

<style scoped>
.cr-progress { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
.cr-dots { display: flex; gap: 6px; }
.cr-dot { width: 26px; height: 26px; border-radius: 8px; background: var(--slate-soft); color: var(--ink-3); font-size: 12px; font-weight: 700; display: grid; place-items: center; }
.cr-dot.active { background: var(--red); color: #fff; box-shadow: 0 3px 8px rgba(220,47,47,.35); }
.cr-title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
.diff-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.curve-diff-grid { align-items: stretch; }
.cr-actions { display: flex; gap: 12px; justify-content: flex-end; flex-wrap: wrap; margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--line); }
@media (max-width: 900px) {
  .diff-grid { grid-template-columns: 1fr; }
  .cr-actions .btn { width: 100%; }
}
</style>
