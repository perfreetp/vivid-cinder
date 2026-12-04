<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { SITES, STAGE_META, SYNC_META, getUnit } from '../../shared/domain.mjs'
import { BIZ_TYPES, BIZ_TYPE_LIST } from '../config/bizTypes.js'
import { useSessionStore } from '../stores/session.js'
import { useRecordsStore } from '../stores/records.js'
import { useSyncStore } from '../stores/sync.js'
import { fmtDateTime, recordTitle } from '../lib/format.js'
import AppIcon from '../components/AppIcon.vue'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const records = useRecordsStore()
const sync = useSyncStore()

const keyword = ref('')
const bizType = ref(route.query.bizType || '')
const status = ref(route.query.status || '')
const siteId = ref(session.isTrader ? session.siteId : (route.query.site || ''))
const syncState = ref('')

onMounted(async () => {
  if (!records.loaded) await records.load()
  if (sync.clientId) { /* 同步引擎已在启动时运行 */ }
})
watch(() => route.query, (q) => {
  if (q.status) status.value = q.status
  if (q.bizType) bizType.value = q.bizType
  if (q.site) siteId.value = q.site
})

// 交易员只看本站点；总部可按站点筛选（只汇总不串数据的权限边界）
const scoped = computed(() => {
  let list = records.records
  if (session.isTrader) list = list.filter((r) => r.siteId === session.siteId)
  if (siteId.value) list = list.filter((r) => r.siteId === siteId.value)
  if (bizType.value) list = list.filter((r) => r.bizType === bizType.value)
  if (status.value) list = list.filter((r) => r.status === status.value)
  if (syncState.value) list = list.filter((r) => r.syncState === syncState.value)
  const kw = keyword.value.trim().toLowerCase()
  if (kw) {
    list = list.filter((r) => {
      const unit = getUnit(r.siteId, r.unitId)
      const hay = [r.id, recordTitle(r), r.payload?.remark, r.updatedBy?.name, unit?.name, r.payload?.tradeDate].join(' ').toLowerCase()
      return hay.includes(kw)
    })
  }
  return list
})

const counts = computed(() => {
  const base = session.isTrader ? records.records.filter((r) => r.siteId === session.siteId) : records.records
  return {
    all: base.length,
    draft: base.filter((r) => r.status === 'draft').length,
    reconcile: base.filter((r) => r.status === 'reconcile').length,
    confirmed: base.filter((r) => r.status === 'confirmed').length,
    returned: base.filter((r) => r.status === 'returned').length
  }
})

function siteName(id) { return SITES.find((s) => s.id === id)?.short || id }
function canEdit(r) { return session.isTrader && ['draft', 'returned'].includes(r.status) }
async function refresh() { await sync.syncNow() }
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h2>申报记录</h2>
        <div class="ph-sub">现场录入 → 待对账 → 已确认 / 退回，每一步均记录操作人与时间</div>
      </div>
      <span class="spacer"></span>
      <button class="btn btn-ghost" @click="refresh"><AppIcon name="sync" :size="16" :class="{ spin: sync.syncing }" /> 同步刷新</button>
      <div class="flex gap-8">
        <router-link v-for="t in BIZ_TYPE_LIST" :key="t.key" :to="`/records/new/${t.key}`" class="btn btn-primary">
          <AppIcon name="plus" :size="15" /> 新建{{ t.short }}
        </router-link>
      </div>
    </div>

    <!-- 状态计数条 -->
    <div class="flex gap-8 flex-wrap mb-16">
      <button class="chip outline" :class="{ 'chip blue': status==='' }" @click="status=''">全部 {{ counts.all }}</button>
      <button class="chip slate" :class="{ 'chip blue': status==='draft' }" @click="status=status==='draft'?'':'draft'">现场录入 {{ counts.draft }}</button>
      <button class="chip blue" :class="{ 'chip blue': status==='reconcile' }" @click="status=status==='reconcile'?'':'reconcile'">待对账 {{ counts.reconcile }}</button>
      <button class="chip green" :class="{ 'chip green': status==='confirmed' }" @click="status=status==='confirmed'?'':'confirmed'">已确认 {{ counts.confirmed }}</button>
      <button class="chip red" :class="{ 'chip red': status==='returned' }" @click="status=status==='returned'?'':'returned'">退回 {{ counts.returned }}</button>
    </div>

    <div class="toolbar">
      <div class="search-box">
        <span class="s-ico"><AppIcon name="search" :size="16" /></span>
        <input v-model="keyword" placeholder="搜索记录号 / 机组 / 日期 / 操作人 / 备注" />
      </div>
      <select v-model="bizType" class="filter-select">
        <option value="">全部业务类型</option>
        <option v-for="t in BIZ_TYPE_LIST" :key="t.key" :value="t.key">{{ t.label }}</option>
      </select>
      <select v-if="session.isHq" v-model="siteId" class="filter-select">
        <option value="">全部电厂站点</option>
        <option v-for="s in SITES" :key="s.id" :value="s.id">{{ s.name }}</option>
      </select>
      <select v-model="syncState" class="filter-select">
        <option value="">全部同步状态</option>
        <option value="local">仅本地</option>
        <option value="pending">待同步</option>
        <option value="synced">已同步</option>
        <option value="conflict">有冲突</option>
        <option value="error">同步失败</option>
      </select>
      <span class="spacer"></span>
      <span class="small muted">共 {{ scoped.length }} 条</span>
    </div>

    <div class="panel table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>记录</th>
            <th>站点 / 机组</th>
            <th>业务日期</th>
            <th>流程状态</th>
            <th>同步</th>
            <th>最近更新</th>
            <th style="text-align:right">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in scoped" :key="r.id" style="cursor:pointer" @click="router.push(`/records/${r.id}`)">
            <td>
              <div class="flex gap-8">
                <span class="type-tag" :class="BIZ_TYPES[r.bizType]?.color">{{ BIZ_TYPES[r.bizType]?.short || r.bizType }}</span>
                <div>
                  <div class="cell-main">{{ recordTitle(r) }}</div>
                  <div class="cell-sub mono">{{ r.id }}</div>
                </div>
              </div>
            </td>
            <td>
              <div class="cell-main">{{ siteName(r.siteId) }}</div>
              <div class="cell-sub">{{ getUnit(r.siteId, r.unitId)?.name || '未选机组' }}</div>
            </td>
            <td class="nowrap">{{ r.payload?.tradeDate || r.payload?.startDate || '—' }}</td>
            <td><span class="chip" :class="STAGE_META[r.status]?.color">{{ STAGE_META[r.status]?.label }}</span></td>
            <td><span class="chip" :class="SYNC_META[r.syncState]?.color">{{ SYNC_META[r.syncState]?.label }}</span></td>
            <td>
              <div class="nowrap">{{ fmtDateTime(r.updatedAt) }}</div>
              <div class="cell-sub">{{ r.updatedBy?.name }}</div>
            </td>
            <td>
              <div class="row-actions" @click.stop>
                <button class="btn btn-link btn-sm" @click="router.push(`/records/${r.id}`)"><AppIcon name="eye" :size="14" /> 查看</button>
                <button v-if="canEdit(r)" class="btn btn-link btn-sm" @click="router.push(`/records/${r.id}/edit`)"><AppIcon name="edit" :size="14" /> 编辑</button>
              </div>
            </td>
          </tr>
          <tr v-if="!scoped.length">
            <td colspan="7">
              <div class="empty">
                <div class="e-ico"><AppIcon name="file-text" :size="32" /></div>
                <h4>没有符合条件的记录</h4>
                <p v-if="session.isTrader">点击右上角「新建机组申报单」开始现场抄录，草稿会自动保存在本机。</p>
                <p v-else>可点击「同步刷新」从接口服务拉取各站点记录。</p>
                <div class="flex gap-8" style="justify-content:center;margin-top:16px">
                  <router-link v-for="t in BIZ_TYPE_LIST" :key="t.key" :to="`/records/new/${t.key}`" class="btn btn-primary btn-sm">
                    <AppIcon name="plus" :size="14" /> 新建{{ t.short }}
                  </router-link>
                </div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
