<script setup>
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { BIZ_TYPES, validateForm } from '../config/bizTypes.js'
import { SITES, getSite, getUnit, STAGE_META, SYNC_META } from '../../shared/domain.mjs'
import { useSessionStore } from '../stores/session.js'
import { useRecordsStore } from '../stores/records.js'
import { useSyncStore } from '../stores/sync.js'
import { toast } from '../lib/toast.js'
import { fmtDateTime } from '../lib/format.js'
import SchemaForm from '../components/SchemaForm.vue'
import AppIcon from '../components/AppIcon.vue'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const records = useRecordsStore()
const sync = useSyncStore()

const record = ref(null)
// 新建路由 /records/new/:bizType；建草稿后 replace 到 /records/:id/edit?bizType=xx，
// 这样刷新页面仍定位同一条草稿
const bizType = computed(() => route.params.bizType || route.query.bizType || record.value?.bizType || 'declaration')
const editId = computed(() => route.params.id || null)
const isNew = computed(() => route.name === 'record-new')

const schema = computed(() => BIZ_TYPES[bizType.value])
const form = reactive({})
const showErrors = ref(false)
const saving = ref(false)
const submitting = ref(false)
const lastSavedAt = ref(null)
let saveTimer = null

const siteOptions = SITES
const siteId = computed({
  get: () => record.value?.siteId || session.siteId || 'S01',
  set: (v) => changeSite(v)
})
const unitId = computed({
  get: () => record.value?.unitId || '',
  set: (v) => changeUnit(v)
})
const currentSite = computed(() => getSite(siteId.value))
const unitOptions = computed(() => currentSite.value?.units || [])
const ctx = computed(() => ({
  unit: getUnit(siteId.value, unitId.value),
  site: currentSite.value,
  records: records.records,
  user: session.user
}))
const errors = computed(() => (schema.value ? validateForm(schema.value, form, ctx.value) : {}))
const errorCount = computed(() => Object.keys(errors.value).length)

onMounted(async () => {
  if (!schema.value) { toast('未知业务类型', 'error'); router.replace('/records'); return }
  if (isNew.value) {
    const sid = session.siteId || 'S01'
    const site = getSite(sid)
    const rec = await records.createDraft(bizType.value, session.user, sid, site.units[0]?.id || '')
    record.value = records.get(rec.id)
    Object.assign(form, JSON.parse(JSON.stringify(record.value.payload)))
    // 把草稿 id 写入地址栏（替换当前 new 路由，组件不重新挂载）
    await router.replace({ name: 'record-edit', params: { id: rec.id }, query: { bizType: bizType.value } })
  } else {
    const rec = records.get(editId.value)
    if (!rec) {
      // 可能刚从服务端来，尝试拉取
      try {
        const { api } = await import('../lib/api.js')
        const data = await api.record(editId.value)
        await records.adoptServer(data.record)
        record.value = records.get(editId.value)
      } catch {
        toast('记录不存在或尚未同步到本机', 'error')
        router.replace('/records')
        return
      }
    } else {
      record.value = rec
    }
    if (record.value && ['confirmed'].includes(record.value.status) && session.isTrader) {
      toast('已确认的记录不可直接编辑', 'warn')
      router.replace(`/records/${editId.value}`)
      return
    }
    Object.assign(form, JSON.parse(JSON.stringify(record.value.payload)))
  }
  lastSavedAt.value = record.value?.draftSavedAt || record.value?.updatedAt || null
  window.addEventListener('beforeunload', flushSave)
  document.addEventListener('visibilitychange', onVisibility)
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', flushSave)
  document.removeEventListener('visibilitychange', onVisibility)
  clearTimeout(saveTimer)
})

function onVisibility() {
  if (document.visibilityState === 'hidden') flushSave()
}

function changeSite(sid) {
  if (!record.value) return
  if (session.isTrader) return // 交易员站点锁定
  record.value.siteId = sid
  const site = getSite(sid)
  record.value.unitId = site.units[0]?.id || ''
  persistRecord()
}
function changeUnit(uidVal) {
  if (!record.value) return
  record.value.unitId = uidVal
  persistRecord()
}
async function persistRecord() {
  if (!record.value) return
  await records.upsert({ ...record.value })
}

// 输入即调度自动保存（防抖 450ms），写入 IndexedDB
watch(form, () => {
  if (!record.value) return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => { doSave(false).catch((e) => console.error('草稿自动保存失败', e)) }, 450)
}, { deep: true })

async function doSave(manual = true) {
  if (!record.value) return
  saving.value = true
  try {
    const payload = JSON.parse(JSON.stringify(form))
    const saved = await records.savePayload(record.value.id, payload)
    if (saved) {
      record.value = records.get(record.value.id)
      lastSavedAt.value = record.value.draftSavedAt
    }
    if (manual) toast('草稿已保存到本机（IndexedDB）', 'success', { ttl: 1800 })
  } finally {
    saving.value = false
  }
}

function flushSave() {
  if (!record.value) return
  clearTimeout(saveTimer)
  // 页面隐藏/关闭前的最后一次落库（不阻塞）
  const payload = JSON.parse(JSON.stringify(form))
  records.savePayload(record.value.id, payload).catch(() => {})
}

async function onSubmit() {
  showErrors.value = true
  if (!unitId.value) {
    toast('请先选择机组', 'error')
    return
  }
  if (errorCount.value > 0) {
    toast(`表单有 ${errorCount.value} 项校验未通过，已拦截提交`, 'error', { ttl: 5000 })
    await nextTickScroll()
    return
  }
  submitting.value = true
  try {
    await doSave(false)
    await records.submitRecord(record.value.id, session.user)
    toast('提交成功，记录进入「待对账」', 'success')
    // 在线则立即推送；离线则留在本地队列，恢复后自动同步
    if (sync.online) {
      await sync.syncNow({ silent: true })
      if (records.get(record.value.id)?.syncState === 'conflict') {
        sync.conflictModalOpen = true
      }
    } else {
      toast('当前离线：已存入本地待同步队列，联网后自动上报', 'warn', { ttl: 5000 })
    }
    router.replace(`/records/${record.value.id}`)
  } finally {
    submitting.value = false
  }
}

function nextTickScroll() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      const el = document.querySelector('.form-control.invalid, .curve-cell input.over-cap')
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setTimeout(resolve, 350)
    })
  })
}
</script>

<template>
  <div v-if="schema && record">
    <div class="page-head">
      <button class="btn btn-ghost btn-sm" @click="router.back()"><AppIcon name="chevron-right" :size="15" style="transform:rotate(180deg)" /> 返回</button>
      <div>
        <h2>
          <span class="type-tag" :class="schema.color"><AppIcon :name="schema.icon" :size="14" /> {{ schema.label }}</span>
          <span style="margin-left:8px">{{ isNew ? '现场抄录' : '修改记录' }}</span>
        </h2>
        <div class="ph-sub">{{ schema.description }}</div>
      </div>
      <span class="spacer"></span>
      <span class="chip" :class="STAGE_META[record.status]?.color">{{ STAGE_META[record.status]?.label }}</span>
      <span class="chip" :class="SYNC_META[record.syncState]?.color">{{ SYNC_META[record.syncState]?.label }}</span>
    </div>

    <!-- 归属（站点/机组） -->
    <div class="panel panel-pad mb-16">
      <div class="grid" style="grid-template-columns: repeat(4, minmax(0,1fr)); gap:14px; align-items:end">
        <div class="form-field">
          <label class="form-label"><span class="req">*</span>电厂站点</label>
          <div class="select-wrap">
            <select v-model="siteId" class="form-control" :disabled="session.isTrader">
              <option v-for="s in siteOptions" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
          </div>
        </div>
        <div class="form-field">
          <label class="form-label"><span class="req">*</span>机组</label>
          <div class="select-wrap">
            <select v-model="unitId" class="form-control">
              <option v-for="u in unitOptions" :key="u.id" :value="u.id">{{ u.name }}（容量 {{ u.capacity }}MW）</option>
            </select>
          </div>
        </div>
        <div class="form-field" style="grid-column: span 2">
          <label class="form-label">草稿状态</label>
          <div class="flex gap-8" style="min-height:38px; align-items:center">
            <AppIcon name="database" :size="16" class="tone-green" />
            <span class="small">
              <span v-if="saving" class="tone-amber">正在自动保存…</span>
              <span v-else-if="lastSavedAt">草稿已于 {{ fmtDateTime(lastSavedAt) }} 自动保存到本机</span>
              <span v-else>输入过程中将自动保存草稿</span>
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- 退回提示 -->
    <div v-if="record.status === 'returned'" class="alert red">
      <AppIcon name="x-circle" :size="19" />
      <div>
        <b>该记录已被总部退回，请按退回意见修改后重新提交。</b>
        <div v-for="t in [...record.timeline].reverse().filter(t=>t.action==='return').slice(0,1)" :key="t.at" style="margin-top:4px">
          退回人 {{ t.by.name }} · {{ fmtDateTime(t.at) }}：{{ t.note }}
        </div>
      </div>
    </div>

    <!-- 校验错误汇总 -->
    <div v-if="showErrors && errorCount > 0" class="alert red">
      <AppIcon name="alert-circle" :size="19" />
      <div>
        <b>跨字段校验未通过，共 {{ errorCount }} 项，已阻止提交：</b>
        <ul style="margin:6px 0 0; padding-left:20px">
          <li v-for="(msg, key) in errors" :key="key">{{ msg }}</li>
        </ul>
      </div>
    </div>

    <div class="panel panel-pad">
      <SchemaForm :schema="schema" :form="form" :ctx="ctx" :errors="errors" :show-errors="showErrors" @change="() => {}" />
    </div>

    <div class="edit-foot-bar">
      <div class="small muted flex gap-8">
        <AppIcon name="hard-drive" :size="15" />
        草稿实时写入浏览器 IndexedDB；断网、刷新、关闭页面均不丢失
      </div>
      <div class="flex gap-12">
        <button class="btn btn-ghost" :disabled="saving || submitting" @click="doSave(true)">
          <AppIcon name="check" :size="16" /> 保存草稿
        </button>
        <button class="btn btn-primary" :disabled="saving || submitting" @click="onSubmit">
          <AppIcon :name="submitting ? 'sync' : 'send'" :size="16" :class="{ spin: submitting }" />
          {{ submitting ? '提交中…' : '校验并提交（进入待对账）' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.edit-foot-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
  margin-top: 18px; padding: 14px 18px; background: #fff; border: 1px solid var(--line);
  border-radius: var(--radius); box-shadow: var(--shadow-sm); position: sticky; bottom: 12px; z-index: 10;
}
@media (max-width: 900px) {
  .edit-foot-bar { flex-direction: column; align-items: stretch; }
  .edit-foot-bar .flex { justify-content: stretch; }
  .edit-foot-bar .btn { flex: 1; }
  .panel .grid { grid-template-columns: 1fr !important; }
}
</style>
