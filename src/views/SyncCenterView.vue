<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useSyncStore } from '../stores/sync.js'
import { useRecordsStore } from '../stores/records.js'
import { useSessionStore } from '../stores/session.js'
import { api } from '../lib/api.js'
import { fmtDateTime } from '../lib/format.js'
import AppIcon from '../components/AppIcon.vue'

const router = useRouter()
const sync = useSyncStore()
const records = useRecordsStore()
const session = useSessionStore()

const health = ref(null)
const demoRecordId = ref('')
const resetting = ref(false)

const localCount = computed(() => records.records.length)
const pendingCount = computed(() => records.pendingRecords.length)
const conflictCount = computed(() => records.conflicts.length)
const syncedCount = computed(() => records.records.filter((r) => r.syncState === 'synced').length)
const declarationOptions = computed(() => records.records.filter((r) => r.bizType === 'declaration'))

onMounted(async () => {
  if (!records.loaded) await records.load()
  try { health.value = await api.health() } catch { health.value = null }
  if (!demoRecordId.value && declarationOptions.value.length) demoRecordId.value = declarationOptions.value[0].id
})

async function checkHealth() {
  try { health.value = await api.health() } catch (e) { health.value = { ok: false, error: e.message } }
}

async function runDemoConflict() {
  await sync.demoConflict(demoRecordId.value || undefined)
}

async function resetServer() {
  if (!window.confirm('将重置模拟接口服务的数据库为初始演示种子（不影响本机 IndexedDB），确定？')) return
  resetting.value = true
  try {
    await sync.resetServer()
    await sync.syncNow({ silent: true })
  } finally { resetting.value = false }
}

const logIcon = (lvl) => ({ success: 'check-circle', error: 'x-circle', warn: 'alert-circle', info: 'cloud' }[lvl] || 'clock')
const logColor = (lvl) => ({ success: 'green', error: 'red', warn: 'amber', info: 'blue' }[lvl] || 'slate')
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h2>同步中心</h2>
        <div class="ph-sub">IndexedDB 本地队列 ⇄ 模拟接口服务 · 推送基于 rev 乐观锁，冲突逐条裁决</div>
      </div>
      <span class="spacer"></span>
      <button class="btn btn-primary" :disabled="sync.syncing" @click="sync.syncNow()">
        <AppIcon name="sync" :size="16" :class="{ spin: sync.syncing }" /> {{ sync.syncing ? '同步中…' : '立即同步' }}
      </button>
    </div>

    <div class="grid grid-4 mb-16">
      <div class="panel stat-card">
        <div class="sc-ico bg-slate" style="color:#5b6b85"><AppIcon name="database" :size="22" /></div>
        <div class="sc-label">本机记录总数</div>
        <div class="sc-value">{{ localCount }}<span class="sc-unit">条</span></div>
        <div class="sc-foot">IndexedDB 持久化</div>
      </div>
      <div class="panel stat-card">
        <div class="sc-ico bg-amber tone-amber"><AppIcon name="sync" :size="22" /></div>
        <div class="sc-label">待同步</div>
        <div class="sc-value tone-amber">{{ pendingCount }}<span class="sc-unit">条</span></div>
        <div class="sc-foot">local / pending / error / conflict</div>
      </div>
      <div class="panel stat-card">
        <div class="sc-ico bg-green tone-green"><AppIcon name="check-circle" :size="22" /></div>
        <div class="sc-label">已同步</div>
        <div class="sc-value tone-green">{{ syncedCount }}<span class="sc-unit">条</span></div>
        <div class="sc-foot">与服务端 rev 一致</div>
      </div>
      <div class="panel stat-card" style="cursor:pointer" @click="router.push('/conflicts')">
        <div class="sc-ico bg-red tone-red"><AppIcon name="git-merge" :size="22" /></div>
        <div class="sc-label">冲突待裁决</div>
        <div class="sc-value tone-red">{{ conflictCount }}<span class="sc-unit">条</span></div>
        <div class="sc-foot">点击进入逐条处理 →</div>
      </div>
    </div>

    <div class="grid grid-2">
      <!-- 连接与模式 -->
      <div class="panel">
        <div class="panel-head"><h3><AppIcon name="terminal" :size="17" class="tone-blue" /> 连接与离线模式</h3></div>
        <div class="panel-pad">
          <div class="kv-grid" style="grid-template-columns:1fr 1fr">
            <div class="kv-item">
              <div class="kv-k">浏览器网络</div>
              <div class="kv-v">
                <span class="online-pill" :class="sync.realOnline ? 'online' : 'offline'"><span class="pulse"></span>{{ sync.realOnline ? 'online' : 'offline' }}</span>
              </div>
            </div>
            <div class="kv-item">
              <div class="kv-k">接口服务</div>
              <div class="kv-v">
                <span v-if="health?.ok" class="chip green">已连接 · {{ health.records }} 条服务端记录</span>
                <span v-else class="chip red">未连接</span>
              </div>
            </div>
            <div class="kv-item"><div class="kv-k">上次同步完成</div><div class="kv-v small">{{ sync.lastSyncAt ? fmtDateTime(sync.lastSyncAt) : '—' }}</div></div>
            <div class="kv-item"><div class="kv-k">终端标识</div><div class="kv-v mono small">{{ sync.clientId || '初始化中…' }}</div></div>
          </div>
          <div v-if="sync.lastError" class="alert red mt-12 mb-0"><AppIcon name="alert-circle" :size="16" /><span>{{ sync.lastError }}</span></div>
          <div class="divider"></div>
          <label class="checkbox-row">
            <input type="checkbox" :checked="sync.demoOffline" @change="sync.setDemoOffline($event.target.checked)" />
            <span>
              <b>模拟断网</b>
              <span class="small muted" style="display:block">开启后同步请求被跳过，可验证现场离线抄录与草稿持久化；关闭后自动补同步</span>
            </span>
          </label>
          <div class="flex gap-8 mt-12 flex-wrap">
            <button class="btn btn-ghost btn-sm" @click="checkHealth"><AppIcon name="cloud" :size="15" /> 健康检查</button>
            <button class="btn btn-ghost btn-sm" :disabled="resetting" @click="resetServer"><AppIcon name="reset" :size="15" /> 重置服务端种子数据</button>
          </div>
        </div>
      </div>

      <!-- 冲突演练 -->
      <div class="panel">
        <div class="panel-head"><h3><AppIcon name="git-merge" :size="17" class="tone-red" /> 并发冲突演练</h3></div>
        <div class="panel-pad">
          <p class="small muted" style="line-height:1.9">
            选择一条申报记录，系统会同时执行：① 在本机修改一处曲线/备注（产生待推送版本）；
            ② 调用模拟接口以“另一个人”的身份修改服务端同一记录并推进 rev。随后自动同步，
            推送时 <code>baseRev ≠ 服务端 rev</code> 即返回冲突，弹出逐条裁决。
          </p>
          <div class="form-field mt-12">
            <label class="form-label">选择演练记录</label>
            <div class="select-wrap">
              <select v-model="demoRecordId" class="form-control">
                <option v-for="r in declarationOptions" :key="r.id" :value="r.id">
                  {{ r.payload?.tradeDate }} · {{ r.siteId }}/{{ r.unitId }} · {{ r.id }}（{{ r.syncState }}）
                </option>
              </select>
            </div>
          </div>
          <button class="btn btn-danger mt-12" :disabled="sync.syncing || !declarationOptions.length" @click="runDemoConflict">
            <AppIcon name="git-merge" :size="16" /> 一键制造并发冲突并同步
          </button>
          <div v-if="conflictCount" class="alert amber mt-12 mb-0">
            <AppIcon name="alert-triangle" :size="17" />
            <span>当前有 {{ conflictCount }} 条冲突待处理。</span>
            <button class="btn btn-primary btn-sm" style="margin-left:auto" @click="sync.conflictModalOpen = true">打开裁决弹窗</button>
          </div>
        </div>
      </div>
    </div>

    <!-- 同步日志 -->
    <div class="panel mt-16">
      <div class="panel-head"><h3><AppIcon name="clock" :size="17" class="tone-blue" /> 同步活动日志</h3><span class="head-sub">保存在本机 IndexedDB</span></div>
      <div class="panel-pad">
        <div v-if="!sync.logs.length" class="empty"><AppIcon name="clock" :size="30" /><p style="margin-top:8px">暂无日志，执行一次同步后出现</p></div>
        <div v-else class="timeline">
          <div v-for="l in sync.logs" :key="l.id" class="tl-item">
            <span class="tl-dot" :class="logColor(l.level)"><AppIcon :name="logIcon(l.level)" :size="10" :stroke-width="2.6" /></span>
            <div class="tl-title">{{ l.title }}</div>
            <div class="tl-meta">{{ fmtDateTime(l.at) }}</div>
            <div v-if="l.detail" class="tl-note">{{ l.detail }}</div>
          </div>
        </div>
      </div>
    </div>

    <!-- 协议说明 -->
    <div class="panel panel-pad mt-16">
      <h3 style="font-size:15px;margin-bottom:10px"><AppIcon name="layers" :size="16" class="tone-blue" /> 同步与冲突检测协议（本地模拟服务）</h3>
      <div class="grid grid-3" style="gap:14px">
        <div class="proto-step"><b>1. 心跳与队列</b><p class="small muted">现场终端 POST /api/site-heartbeat 上报本站待同步条数，总部总览只汇总计数。</p></div>
        <div class="proto-step"><b>2. 推送 + 乐观锁</b><p class="small muted">POST /api/sync/push 携带每条记录的 baseRev；服务端 rev 一致才接受并 rev+1，否则返回 conflict 与双方文档。</p></div>
        <div class="proto-step"><b>3. 拉取与裁决</b><p class="small muted">GET /api/sync/pull 拉取本站/全部记录；冲突进入队列，逐条选择保留本地（/sync/resolve force）或远端（采用服务端）。</p></div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.proto-step { background: #f7f9fd; border: 1px solid var(--line); border-radius: 10px; padding: 13px 15px; }
.proto-step b { font-size: 13.5px; display: block; margin-bottom: 5px; }
.proto-step p { line-height: 1.7; }
code { background: #eef2f7; padding: 1px 5px; border-radius: 4px; font-size: 12px; }
</style>
