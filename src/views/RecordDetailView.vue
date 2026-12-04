<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { BIZ_TYPES } from '../config/bizTypes.js'
import { getSite, getUnit, STAGE_META, SYNC_META } from '../../shared/domain.mjs'
import { useSessionStore } from '../stores/session.js'
import { useRecordsStore } from '../stores/records.js'
import { useSyncStore } from '../stores/sync.js'
import { api } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { fmtDateTime, recordTitle } from '../lib/format.js'
import SchemaForm from '../components/SchemaForm.vue'
import AppIcon from '../components/AppIcon.vue'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const records = useRecordsStore()
const sync = useSyncStore()

const rec = computed(() => records.get(route.params.id))
const schema = computed(() => (rec.value ? BIZ_TYPES[rec.value.bizType] : null))
const site = computed(() => (rec.value ? getSite(rec.value.siteId) : null))
const unit = computed(() => (rec.value ? getUnit(rec.value.siteId, rec.value.unitId) : null))
const ctx = computed(() => ({ records: records.records, site: site.value, unit: unit.value, user: session.user }))

const hqNote = ref('')
const returning = ref(false)
const confirming = ref(false)
const acting = ref(false)
const noteError = ref('')

onMounted(async () => {
  if (!rec.value) {
    try {
      const data = await api.record(route.params.id)
      await records.adoptServer(data.record)
    } catch {
      toast('记录不存在', 'error')
    }
  }
})

const returnEntry = computed(() => (rec.value?.timeline || []).filter((t) => t.action === 'return').slice(-1)[0] || null)

// 步骤条状态：draft=0 / reconcile=1 / confirmed=2；returned 时第 1 步红色
const stepState = computed(() => {
  const s = rec.value?.status
  return {
    draft: { s0: 'active', s1: '', s2: '' },
    reconcile: { s0: 'done', s1: 'active', s2: '' },
    confirmed: { s0: 'done', s1: 'done', s2: 'done' },
    returned: { s0: 'done', s1: 'returned', s2: '' }
  }[s] || { s0: 'active', s1: '', s2: '' }
})

const timelineIcon = (action) => ({
  create: 'database', submit: 'send', confirm: 'check-circle', return: 'x-circle',
  'conflict-resolve': 'git-merge', edit: 'edit'
}[action] || 'clock')
const timelineColor = (action) => ({
  create: 'slate', submit: 'blue', confirm: 'green', return: 'red',
  'conflict-resolve': 'purple', edit: 'amber'
}[action] || 'slate')
const timelineLabel = (action) => ({
  create: '现场录入', submit: '提交申报', confirm: '总部确认', return: '总部退回',
  'conflict-resolve': '冲突裁决', edit: '他人修改'
}[action] || '操作')

async function hqConfirm() {
  if (!rec.value || acting.value) return
  confirming.value = true
  try {
    const res = await api.transition(rec.value.id, { action: 'confirm', note: hqNote.value, user: { id: session.user.id, name: session.user.name } })
    await records.adoptServer(res.record)
    hqNote.value = ''
    toast('已确认，记录进入「已确认」并留痕', 'success')
  } catch (e) {
    toast('确认失败：' + e.message, 'error')
  } finally {
    confirming.value = false
  }
}

async function hqReturn() {
  noteError.value = ''
  if (!hqNote.value.trim()) { noteError.value = '退回必须填写退回原因（将展示给现场交易员）'; return }
  if (!rec.value || acting.value) return
  returning.value = true
  try {
    const res = await api.transition(rec.value.id, { action: 'return', note: hqNote.value.trim(), user: { id: session.user.id, name: session.user.name } })
    await records.adoptServer(res.record)
    hqNote.value = ''
    toast('已退回，现场端同步后可见退回原因', 'warn')
  } catch (e) {
    toast('退回失败：' + e.message, 'error')
  } finally {
    returning.value = false
  }
}

async function demoConflict() {
  await sync.demoConflict(rec.value.id)
}

async function mockOtherEdit() {
  try {
    const res = await api.concurrentEdit(rec.value.id)
    await records.adoptServer(res.record)
    toast(`已模拟 ${res.editor.name} 的并发修改（rev ${res.record.rev}）`, 'info')
  } catch (e) {
    toast('模拟修改失败：' + e.message, 'error')
  }
}
</script>

<template>
  <div v-if="rec && schema">
    <div class="page-head">
      <button class="btn btn-ghost btn-sm" @click="router.push('/records')"><AppIcon name="chevron-right" :size="15" style="transform:rotate(180deg)" /> 列表</button>
      <div style="min-width:0">
        <h2 style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <span class="type-tag" :class="schema.color"><AppIcon :name="schema.icon" :size="14" /> {{ schema.label }}</span>
          {{ recordTitle(rec) }}
        </h2>
        <div class="ph-sub mono">{{ rec.id }} · 服务端 rev {{ rec.syncRev || rec.rev || '-' }} · 创建 {{ fmtDateTime(rec.createdAt) }}</div>
      </div>
      <span class="spacer"></span>
      <span class="chip" :class="STAGE_META[rec.status]?.color">{{ STAGE_META[rec.status]?.label }}</span>
      <span class="chip" :class="SYNC_META[rec.syncState]?.color">{{ SYNC_META[rec.syncState]?.label }}</span>
    </div>

    <!-- 退回原因横幅 -->
    <div v-if="rec.status === 'returned' && returnEntry" class="alert red">
      <AppIcon name="x-circle" :size="20" />
      <div>
        <b>总部退回意见（{{ returnEntry.by.name }} · {{ fmtDateTime(returnEntry.at) }}）</b>
        <div style="margin-top:4px">{{ returnEntry.note }}</div>
        <button v-if="session.isTrader" class="btn btn-danger btn-sm mt-8" @click="router.push(`/records/${rec.id}/edit`)">
          <AppIcon name="edit" :size="14" /> 按意见修改并重新提交
        </button>
      </div>
    </div>

    <!-- 冲突横幅 -->
    <div v-if="rec.syncState === 'conflict'" class="alert amber">
      <AppIcon name="git-merge" :size="20" />
      <div style="flex:1">
        <b>该记录存在未解决的同步冲突：本地与远端版本均被修改。</b>
        <div class="small" style="margin-top:2px">请逐条核对差异并选择保留哪边。</div>
      </div>
      <button class="btn btn-primary btn-sm" @click="sync.conflictModalOpen = true"><AppIcon name="git-merge" :size="14" /> 立即裁决</button>
    </div>

    <div class="grid grid-2-1">
      <!-- 左：业务内容（只读配置渲染） -->
      <div class="panel">
        <div class="panel-head">
          <h3><AppIcon :name="schema.icon" :size="17" class="tone-blue" /> 申报内容（配置化字段只读视图）</h3>
          <span class="spacer"></span>
          <button v-if="session.isTrader && ['draft','returned'].includes(rec.status)" class="btn btn-primary btn-sm" @click="router.push(`/records/${rec.id}/edit`)">
            <AppIcon name="edit" :size="14" /> 编辑
          </button>
        </div>
        <div class="panel-pad">
          <SchemaForm :schema="schema" :form="rec.payload" :ctx="ctx" readonly />
        </div>
      </div>

      <!-- 右：流程 / 时间线 / 操作 -->
      <div class="grid" style="gap:16px; align-content:start">
        <!-- 流程步骤 -->
        <div class="panel panel-pad">
          <h3 style="font-size:15px;margin-bottom:14px"><AppIcon name="layers" :size="16" class="tone-blue" /> 流转状态</h3>
          <div class="stepper">
            <div class="step" :class="stepState.s0">
              <span class="step-dot"><AppIcon v-if="stepState.s0==='done'" name="check" :size="15" /><span v-else>1</span></span>
              <span class="step-label">现场录入</span>
            </div>
            <span class="step-line" :class="{ done: stepState.s0==='done' }"></span>
            <div class="step" :class="stepState.s1">
              <span class="step-dot"><AppIcon v-if="stepState.s1==='done'" name="check" :size="15" /><span v-else>2</span></span>
              <span class="step-label">待对账</span>
            </div>
            <span class="step-line" :class="{ done: stepState.s1==='done' }"></span>
            <div class="step" :class="stepState.s2">
              <span class="step-dot"><AppIcon v-if="stepState.s2==='done'" name="check" :size="15" /><span v-else>3</span></span>
              <span class="step-label">已确认</span>
            </div>
          </div>
          <div v-if="rec.status==='returned'" class="alert red mt-12 mb-0" style="padding:9px 12px">
            <AppIcon name="x-circle" :size="16" /> 流程在「待对账」环节被退回，修改后重新提交即回到待对账
          </div>
        </div>

        <!-- 总部操作 -->
        <div v-if="session.isHq && rec.status==='reconcile'" class="panel panel-pad">
          <h3 style="font-size:15px;margin-bottom:10px"><AppIcon name="clipboard-check" :size="16" class="tone-green" /> 结算组核对操作</h3>
          <textarea v-model="hqNote" class="form-control" rows="3" placeholder="核对意见 / 退回原因（退回时必填，会留痕并展示给现场）"></textarea>
          <div v-if="noteError" class="field-error mt-8"><AppIcon name="alert-circle" :size="14" /> {{ noteError }}</div>
          <div class="flex gap-8 mt-12" style="justify-content:flex-end">
            <button class="btn btn-danger" :disabled="returning || confirming" @click="hqReturn">
              <AppIcon :name="returning ? 'sync' : 'x-circle'" :size="16" :class="{ spin: returning }" /> 退回现场
            </button>
            <button class="btn btn-success" :disabled="returning || confirming" @click="hqConfirm">
              <AppIcon :name="confirming ? 'sync' : 'check-circle'" :size="16" :class="{ spin: confirming }" /> 确认入账
            </button>
          </div>
        </div>

        <!-- 时间线 -->
        <div class="panel panel-pad">
          <h3 style="font-size:15px;margin-bottom:16px"><AppIcon name="clock" :size="16" class="tone-blue" /> 操作留痕</h3>
          <div class="timeline">
            <div v-for="(t, i) in [...(rec.timeline||[])].reverse()" :key="i" class="tl-item">
              <span class="tl-dot" :class="timelineColor(t.action)">
                <AppIcon :name="timelineIcon(t.action)" :size="10" :stroke-width="2.6" />
              </span>
              <div class="tl-title">{{ timelineLabel(t.action) }}</div>
              <div class="tl-meta">{{ t.by?.name || '未知' }} · {{ t.by?.role === 'hq' ? '总部结算组' : '现场交易员' }} · {{ fmtDateTime(t.at) }}</div>
              <div v-if="t.note" class="tl-note">{{ t.note }}</div>
            </div>
          </div>
        </div>

        <!-- 同步信息 / 演示工具 -->
        <div class="panel panel-pad">
          <h3 style="font-size:15px;margin-bottom:10px"><AppIcon name="sync" :size="16" class="tone-blue" /> 同步与版本</h3>
          <div class="kv-grid" style="grid-template-columns:1fr 1fr; gap:10px">
            <div class="kv-item"><div class="kv-k">同步状态</div><div class="kv-v"><span class="chip" :class="SYNC_META[rec.syncState]?.color">{{ SYNC_META[rec.syncState]?.label }}</span></div></div>
            <div class="kv-item"><div class="kv-k">服务端版本</div><div class="kv-v mono">rev {{ rec.syncRev || rec.rev || 0 }}</div></div>
            <div class="kv-item"><div class="kv-k">本机基准</div><div class="kv-v mono">base {{ rec.syncBaseRev || 0 }}</div></div>
            <div class="kv-item"><div class="kv-k">最近同步</div><div class="kv-v small">{{ sync.lastSyncAt ? fmtDateTime(sync.lastSyncAt) : '—' }}</div></div>
          </div>
          <div class="divider"></div>
          <div class="small muted" style="margin-bottom:8px">演示工具：模拟并发修改以触发冲突检测</div>
          <div class="flex gap-8 flex-wrap">
            <button class="btn btn-soft btn-sm" @click="mockOtherEdit"><AppIcon name="edit" :size="14" /> 模拟他人改此记录</button>
            <button class="btn btn-ghost btn-sm" @click="demoConflict"><AppIcon name="git-merge" :size="14" /> 一键制造冲突</button>
          </div>
        </div>
      </div>
    </div>
  </div>

  <div v-else class="panel empty">
    <div class="e-ico"><AppIcon name="file-text" :size="32" /></div>
    <h4>记录加载中或不存在</h4>
    <p>若刚在其他终端创建，请先到同步中心执行同步。</p>
    <button class="btn btn-primary mt-16" @click="router.push('/records')">返回记录列表</button>
  </div>
</template>
