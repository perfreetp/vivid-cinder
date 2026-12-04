<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { SITES, getSite, getUnit, STAGE_META } from '../../shared/domain.mjs'
import { useSessionStore } from '../stores/session.js'
import { useRecordsStore } from '../stores/records.js'
import { useSyncStore } from '../stores/sync.js'
import { api } from '../lib/api.js'
import { fmtDateTime, recordTitle } from '../lib/format.js'
import AppIcon from '../components/AppIcon.vue'

const router = useRouter()
const session = useSessionStore()
const records = useRecordsStore()
const sync = useSyncStore()

const overview = ref(null)
let timer = null

const mySite = computed(() => (session.siteId ? getSite(session.siteId) : null))
const myRecords = computed(() => records.records.filter((r) => r.siteId === session.siteId))
const myPending = computed(() => myRecords.value.filter((r) => ['local', 'pending', 'error', 'conflict'].includes(r.syncState)).length)
const myDrafts = computed(() => myRecords.value.filter((r) => r.status === 'draft').length)
const myReconcile = computed(() => myRecords.value.filter((r) => r.status === 'reconcile').length)
const myReturned = computed(() => myRecords.value.filter((r) => r.status === 'returned').length)
const recent = computed(() => myRecords.value.slice(0, 6))
const greeting = computed(() => {
  const h = new Date().getHours()
  return h < 12 ? '上午好' : h < 18 ? '下午好' : '晚上好'
})
const syncStateLabel = { local: '仅本地', pending: '待同步', syncing: '同步中', synced: '已同步', conflict: '冲突', error: '失败' }

async function loadOverview() {
  try { overview.value = await api.overview() } catch { /* 离线时保留上次/空 */ }
}
onMounted(async () => {
  if (!records.loaded) await records.load()
  loadOverview()
  timer = setInterval(loadOverview, 15000)
})
onBeforeUnmount(() => clearInterval(timer))

const quickNew = [
  { to: '/records/new/declaration', label: '机组申报单', desc: '24时段曲线 + 报价', icon: 'curve', tone: 'bg-blue tone-blue' },
  { to: '/records/new/deviation', label: '偏差说明单', desc: '原因/时段/电量', icon: 'deviation', tone: 'bg-amber tone-amber' },
  { to: '/records/new/application', label: '业务申请单', desc: '检修/停机/调整', icon: 'apply', tone: 'bg-purple tone-purple' }
]
</script>

<template>
  <!-- ================= 现场交易员工作台 ================= -->
  <div v-if="session.isTrader">
    <div class="page-head">
      <div>
        <h2>{{ session.user.name }}，{{ greeting }} — {{ mySite?.name }} {{ mySite?.units.map(u=>u.name).join(' / ') }}</h2>
        <div class="ph-sub">现场抄录数据先存本机，联网后自动同步总部；冲突逐条裁决</div>
      </div>
      <span class="spacer"></span>
      <button class="btn btn-primary" @click="router.push('/records/new/declaration')"><AppIcon name="plus" :size="16" /> 立即抄录申报</button>
    </div>

    <div class="grid grid-4 mb-16">
      <div class="panel stat-card" @click="router.push('/records?syncState=pending')" style="cursor:pointer">
        <div class="sc-ico bg-amber tone-amber"><AppIcon name="sync" :size="22" /></div>
        <div class="sc-label">本站待同步</div>
        <div class="sc-value tone-amber">{{ myPending }}<span class="sc-unit">条</span></div>
        <div class="sc-foot">含未推送与冲突记录</div>
      </div>
      <div class="panel stat-card" @click="router.push('/records?status=draft')" style="cursor:pointer">
        <div class="sc-ico bg-slate" style="color:#5b6b85"><AppIcon name="database" :size="22" /></div>
        <div class="sc-label">现场草稿</div>
        <div class="sc-value">{{ myDrafts }}<span class="sc-unit">条</span></div>
        <div class="sc-foot">自动保存于 IndexedDB</div>
      </div>
      <div class="panel stat-card" @click="router.push('/records?status=reconcile')" style="cursor:pointer">
        <div class="sc-ico bg-blue tone-blue"><AppIcon name="clipboard-check" :size="22" /></div>
        <div class="sc-label">待总部对账</div>
        <div class="sc-value tone-blue">{{ myReconcile }}<span class="sc-unit">条</span></div>
        <div class="sc-foot">等待结算组确认/退回</div>
      </div>
      <div class="panel stat-card" @click="router.push('/records?status=returned')" style="cursor:pointer">
        <div class="sc-ico bg-red tone-red"><AppIcon name="x-circle" :size="22" /></div>
        <div class="sc-label">被退回</div>
        <div class="sc-value tone-red">{{ myReturned }}<span class="sc-unit">条</span></div>
        <div class="sc-foot">需按意见修改重提</div>
      </div>
    </div>

    <div class="grid grid-2-1">
      <div class="panel">
        <div class="panel-head">
          <h3><AppIcon name="file-text" :size="17" class="tone-blue" /> 本站最近记录</h3>
          <span class="spacer"></span>
          <router-link class="btn btn-link btn-sm" to="/records">全部记录 <AppIcon name="chevron-right" :size="14" /></router-link>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>记录</th><th>状态</th><th>同步</th><th>更新时间</th></tr></thead>
            <tbody>
              <tr v-for="r in recent" :key="r.id" style="cursor:pointer" @click="router.push(`/records/${r.id}`)">
                <td>
                  <div class="cell-main">{{ recordTitle(r) }}</div>
                  <div class="cell-sub mono">{{ r.id }}</div>
                </td>
                <td><span class="chip" :class="STAGE_META[r.status]?.color">{{ STAGE_META[r.status]?.label }}</span></td>
                <td><span class="chip" :class="{ slate:r.syncState==='local', amber:['pending','error'].includes(r.syncState), green:r.syncState==='synced', red:r.syncState==='conflict', blue:r.syncState==='syncing' }">{{ syncStateLabel[r.syncState] }}</span></td>
                <td class="nowrap small muted">{{ fmtDateTime(r.updatedAt) }}</td>
              </tr>
              <tr v-if="!recent.length"><td colspan="4"><div class="empty"><h4>暂无记录</h4><p>从右上角开始第一条现场抄录</p></div></td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="grid" style="gap:16px; align-content:start">
        <div class="panel panel-pad">
          <h3 style="font-size:15px;margin-bottom:12px"><AppIcon name="cloud" :size="16" class="tone-blue" /> 同步状态</h3>
          <div class="flex gap-8" style="margin-bottom:10px">
            <span class="online-pill" :class="sync.demoOffline?'demo':sync.online?'online':'offline'">
              <span class="pulse"></span><span class="pill-text">{{ sync.demoOffline ? '模拟断网' : sync.online ? '网络已连接' : '离线' }}</span>
            </span>
          </div>
          <div class="small muted" style="line-height:1.9">
            上次同步：{{ sync.lastSyncAt ? fmtDateTime(sync.lastSyncAt) : '尚未同步' }}<br />
            本机终端号：<span class="mono">{{ sync.clientId || '初始化中…' }}</span>
          </div>
          <div class="flex gap-8 mt-12 flex-wrap">
            <button class="btn btn-primary btn-sm" :disabled="sync.syncing" @click="sync.syncNow()">
              <AppIcon name="sync" :size="15" :class="{ spin: sync.syncing }" /> 立即同步
            </button>
            <button class="btn btn-ghost btn-sm" @click="router.push('/sync')">同步中心</button>
            <button v-if="records.conflicts.length" class="btn btn-danger btn-sm" @click="sync.conflictModalOpen=true">
              <AppIcon name="git-merge" :size="15" /> 处理 {{ records.conflicts.length }} 条冲突
            </button>
          </div>
        </div>

        <div class="panel panel-pad">
          <h3 style="font-size:15px;margin-bottom:12px">快速录入</h3>
          <div class="grid" style="gap:10px">
            <button v-for="q in quickNew" :key="q.to" class="quick-new" @click="router.push(q.to)">
              <span class="sc-ico" :class="q.tone" style="position:static;width:38px;height:38px"><AppIcon :name="q.icon" :size="20" /></span>
              <span style="text-align:left;flex:1">
                <b style="display:block;font-size:14px">{{ q.label }}</b>
                <span class="small muted">{{ q.desc }}</span>
              </span>
              <AppIcon name="chevron-right" :size="17" class="muted" />
            </button>
          </div>
        </div>

        <div class="panel panel-pad" style="background:linear-gradient(135deg,#0b2a5b,#123a7a); border:none">
          <div class="flex gap-12" style="color:#fff">
            <AppIcon name="hard-drive" :size="30" style="color:#7db4ff" />
            <div class="small" style="color:#cdd9ef;line-height:1.8">
              <b style="color:#fff;font-size:14px">断网也能继续录</b><br />
              所有输入实时写入 IndexedDB，Workbox 已预缓存应用壳；恢复网络后自动推送并做版本冲突检测。
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- ================= 总部结算组总览 ================= -->
  <div v-else>
    <div class="page-head">
      <div>
        <h2>总部调度结算总览</h2>
        <div class="ph-sub">按电厂站点汇总各终端待同步条数与流转状态 · 只汇总计数，不跨站串数据</div>
      </div>
      <span class="spacer"></span>
      <button class="btn btn-ghost" @click="loadOverview"><AppIcon name="reset" :size="15" /> 刷新汇总</button>
      <router-link class="btn btn-primary" to="/settlement"><AppIcon name="receipt" :size="16" /> 结算对账</router-link>
    </div>

    <div class="grid grid-4 mb-16">
      <div class="panel stat-card">
        <div class="sc-ico bg-amber tone-amber"><AppIcon name="sync" :size="22" /></div>
        <div class="sc-label">各站点待同步合计</div>
        <div class="sc-value tone-amber">{{ overview?.totals.pendingSync ?? '—' }}<span class="sc-unit">条</span></div>
        <div class="sc-foot">来自各现场终端心跳计数</div>
      </div>
      <div class="panel stat-card">
        <div class="sc-ico bg-blue tone-blue"><AppIcon name="clipboard-check" :size="22" /></div>
        <div class="sc-label">待对账</div>
        <div class="sc-value tone-blue">{{ overview?.totals.reconcile ?? '—' }}<span class="sc-unit">条</span></div>
        <div class="sc-foot">等待结算组核对</div>
      </div>
      <div class="panel stat-card">
        <div class="sc-ico bg-green tone-green"><AppIcon name="check-circle" :size="22" /></div>
        <div class="sc-label">已确认</div>
        <div class="sc-value tone-green">{{ overview?.totals.confirmed ?? '—' }}<span class="sc-unit">条</span></div>
        <div class="sc-foot">可进入结算单</div>
      </div>
      <div class="panel stat-card">
        <div class="sc-ico bg-red tone-red"><AppIcon name="x-circle" :size="22" /></div>
        <div class="sc-label">退回</div>
        <div class="sc-value tone-red">{{ overview?.totals.returned ?? '—' }}<span class="sc-unit">条</span></div>
        <div class="sc-foot">现场修改后重提</div>
      </div>
    </div>

    <div class="grid grid-3">
      <div v-for="s in overview?.sites || SITES.map(x=>({site:x, devices:[], pendingSync:0, draftLocal:0, lastHeartbeat:null, serverCounts:{total:0,draft:0,reconcile:0,confirmed:0,returned:0}, latestUpdate:null}))" :key="s.site.id" class="panel site-card">
        <div class="panel-head" style="padding:15px 18px">
          <span class="avatar" style="width:40px;height:40px;flex-basis:40px"><AppIcon name="map-pin" :size="19" /></span>
          <div style="min-width:0">
            <h3 style="font-size:15px">{{ s.site.name }}</h3>
            <div class="head-sub">{{ s.site.region }} · {{ s.site.units.map(u=>`${u.name}(${u.capacity}MW)`).join('、') }}</div>
          </div>
        </div>
        <div class="panel-pad" style="padding-top:14px">
          <div class="site-pending">
            <div>
              <div class="small muted">现场待同步条数</div>
              <div class="sp-value" :class="s.pendingSync > 0 ? 'tone-amber' : 'tone-green'">{{ s.pendingSync }} <span class="sc-unit">条</span></div>
            </div>
            <div style="text-align:right">
              <div class="small muted">本机草稿</div>
              <div class="sp-value" style="font-size:22px">{{ s.draftLocal }} <span class="sc-unit">条</span></div>
            </div>
          </div>

          <div class="site-count-row">
            <span class="chip slate">录入 {{ s.serverCounts.draft }}</span>
            <span class="chip blue">待对账 {{ s.serverCounts.reconcile }}</span>
            <span class="chip green">已确认 {{ s.serverCounts.confirmed }}</span>
            <span class="chip red">退回 {{ s.serverCounts.returned }}</span>
          </div>

          <div class="small muted mt-8" style="line-height:1.8">
            终端心跳：
            <template v-if="s.devices.length">
              <span v-for="d in s.devices" :key="d.clientId" style="display:inline-block;margin-right:10px">
                <AppIcon name="hard-drive" :size="12" /> {{ d.deviceLabel }} · 待同步 {{ d.pendingCount }} · {{ fmtDateTime(d.at) }}
              </span>
            </template>
            <span v-else>暂无终端心跳</span>
          </div>

          <div class="flex gap-8 mt-12">
            <router-link class="btn btn-soft btn-sm" :to="`/records?site=${s.site.id}`"><AppIcon name="file-text" :size="14" /> 查看本站记录</router-link>
            <router-link class="btn btn-ghost btn-sm" :to="`/board?site=${s.site.id}&unit=${s.site.units[0].id}`"><AppIcon name="bar-chart" :size="14" /> 考核看板</router-link>
          </div>
        </div>
      </div>
    </div>

    <div class="panel panel-pad mt-16">
      <h3 style="font-size:15px;margin-bottom:10px"><AppIcon name="sync" :size="16" class="tone-blue" /> 本机同步活动</h3>
      <div class="small muted" v-if="!sync.logs.length">暂无同步日志（登录后自动同步一次）</div>
      <div v-else class="timeline">
        <div v-for="l in sync.logs.slice(0,8)" :key="l.id" class="tl-item">
          <span class="tl-dot" :class="{ green:l.level==='success', red:l.level==='error', amber:l.level==='warn', blue:l.level==='info' }"></span>
          <div class="tl-title" style="font-size:13px">{{ l.title }}</div>
          <div class="tl-meta">{{ fmtDateTime(l.at) }}<span v-if="l.detail"> · {{ l.detail }}</span></div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.quick-new { display: flex; align-items: center; gap: 12px; padding: 11px 13px; border: 1px solid var(--line); border-radius: 10px; background: #fff; cursor: pointer; transition: .15s; }
.quick-new:hover { border-color: var(--brand); box-shadow: var(--shadow-sm); transform: translateY(-1px); }
.site-card { transition: box-shadow .15s, transform .15s; }
.site-card:hover { box-shadow: var(--shadow-md); }
.site-pending { display: flex; align-items: center; justify-content: space-between; background: #f7f9fd; border: 1px solid var(--line); border-radius: 10px; padding: 12px 16px; margin-bottom: 12px; }
.sp-value { font-size: 30px; font-weight: 800; line-height: 1.1; font-variant-numeric: tabular-nums; }
.site-count-row { display: flex; gap: 6px; flex-wrap: wrap; }
</style>
