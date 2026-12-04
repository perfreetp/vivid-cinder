<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { SITES, getUnit } from '../../shared/domain.mjs'
import { assessCurve } from '../../shared/deviation.mjs'
import { useSessionStore } from '../stores/session.js'
import { useRecordsStore } from '../stores/records.js'
import { api } from '../lib/api.js'
import { fmtNum, fmtMoney, shortId } from '../lib/format.js'
import CurveChart from '../components/CurveChart.vue'
import AppIcon from '../components/AppIcon.vue'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const records = useRecordsStore()

const siteId = ref(session.isTrader ? session.siteId : (route.query.site || 'S01'))
const unitId = ref(route.query.unit || 'U1')
const date = ref('2026-11-15')
const loading = ref(false)
const loadError = ref('')
const curves = ref(null)

const site = computed(() => SITES.find((s) => s.id === siteId.value))
const unit = computed(() => getUnit(siteId.value, unitId.value))

// 演示快捷场景（与服务端曲线事件对齐）
const scenarios = [
  { label: '临江1号 · 11-15 设备故障', site: 'S01', unit: 'U1', date: '2026-11-15' },
  { label: '临江2号 · 12-04 退回曲线', site: 'S01', unit: 'U2', date: '2026-12-04' },
  { label: '青山1号 · 11-25 燃料波动', site: 'S02', unit: 'U1', date: '2026-11-25' },
  { label: '北岸1号 · 11-20 调峰', site: 'S03', unit: 'U1', date: '2026-11-20' }
]

// 找到该机组/日期对应的申报记录（取最近更新的一条）
const declaration = computed(() => {
  const list = records.records
    .filter((r) => r.bizType === 'declaration' && r.siteId === siteId.value && r.unitId === unitId.value && r.payload?.tradeDate === date.value)
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
  return list[0] || null
})
const declaredCurve = computed(() => declaration.value?.payload?.curve || null)

const contractAssess = computed(() => {
  if (!curves.value || !unit.value) return null
  return assessCurve({ reference: curves.value.contract, actual: curves.value.actual, capacity: unit.value.capacity })
})
const declaredAssess = computed(() => {
  if (!curves.value || !unit.value || !declaredCurve.value) return null
  return assessCurve({ reference: declaredCurve.value, actual: curves.value.actual, capacity: unit.value.capacity })
})

const overPeriods = computed(() => contractAssess.value?.periods.filter((p) => p.over) || [])

const chartSeries = computed(() => {
  if (!curves.value) return []
  const s = [
    { name: '合同曲线', color: '#64748b', points: curves.value.contract, width: 2.2, dashed: true },
    { name: '实际曲线', color: '#1769e0', points: curves.value.actual, width: 2.8 }
  ]
  if (declaredCurve.value) s.push({ name: '申报曲线', color: '#15a05a', points: declaredCurve.value, width: 2.2 })
  return s
})
const overMask = computed(() => contractAssess.value?.periods.map((p) => p.over) || null)
// 实际曲线在系列中的下标（合同0、实际1、申报2）
const actualSeriesIndex = computed(() => 1)

async function loadCurves() {
  if (!siteId.value || !unitId.value || !date.value) return
  loading.value = true
  loadError.value = ''
  try {
    curves.value = await api.curves(siteId.value, unitId.value, date.value)
  } catch (e) {
    curves.value = null
    loadError.value = '曲线数据加载失败：' + e.message + '（考核曲线由本地模拟接口提供，可到同步中心确认服务已启动）'
  } finally {
    loading.value = false
  }
}

function applyScenario(sc) {
  siteId.value = sc.site; unitId.value = sc.unit; date.value = sc.date
}

watch([siteId, unitId, date], () => {
  // 切换站点时若机组不属于该站，重置为第一台
  if (!site.value?.units.some((u) => u.id === unitId.value)) unitId.value = site.value?.units[0]?.id || ''
  loadCurves()
})
onMounted(async () => {
  if (!records.loaded) await records.load()
  loadCurves()
})
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h2>偏差考核看板</h2>
        <div class="ph-sub">按机组与时段对比合同曲线、实际曲线与申报曲线，超出容忍带的时段自动标红</div>
      </div>
    </div>

    <!-- 筛选 -->
    <div class="panel panel-pad mb-16">
      <div class="toolbar" style="margin-bottom:12px">
        <div class="form-field" style="min-width:170px">
          <label class="form-label">电厂站点</label>
          <div class="select-wrap">
            <select v-model="siteId" class="form-control" :disabled="session.isTrader">
              <option v-for="s in SITES" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
          </div>
        </div>
        <div class="form-field" style="min-width:170px">
          <label class="form-label">机组</label>
          <div class="select-wrap">
            <select v-model="unitId" class="form-control">
              <option v-for="u in site?.units || []" :key="u.id" :value="u.id">{{ u.name }}（{{ u.capacity }}MW）</option>
            </select>
          </div>
        </div>
        <div class="form-field" style="min-width:160px">
          <label class="form-label">考核日期</label>
          <input type="date" v-model="date" class="form-control" />
        </div>
        <span class="spacer"></span>
        <button class="btn btn-primary" :disabled="loading" @click="loadCurves">
          <AppIcon name="search" :size="15" :class="{ spin: loading }" /> 刷新曲线
        </button>
      </div>
      <div class="flex gap-8 flex-wrap">
        <span class="small muted" style="align-self:center">演示场景：</span>
        <button v-for="sc in scenarios" :key="sc.label" class="btn btn-sm"
          :class="siteId===sc.site && unitId===sc.unit && date===sc.date ? 'btn-primary' : 'btn-ghost'"
          @click="applyScenario(sc)">{{ sc.label }}</button>
      </div>
    </div>

    <div v-if="loadError" class="alert red"><AppIcon name="alert-circle" :size="18" /><span>{{ loadError }}</span></div>

    <!-- 指标卡 -->
    <div class="grid grid-4 mb-16" v-if="contractAssess">
      <div class="panel stat-card">
        <div class="sc-ico bg-red tone-red"><AppIcon name="alert-triangle" :size="22" /></div>
        <div class="sc-label">超限时段（合同 vs 实际）</div>
        <div class="sc-value tone-red">{{ contractAssess.summary.overCount }}<span class="sc-unit">/ 24 段</span></div>
        <div class="sc-foot">容忍带 ±{{ contractAssess.summary.tolerance }}MW（容量 5%）</div>
      </div>
      <div class="panel stat-card">
        <div class="sc-ico bg-amber tone-amber"><AppIcon name="bar-chart" :size="22" /></div>
        <div class="sc-label">最大时段偏差</div>
        <div class="sc-value tone-amber">{{ fmtNum(contractAssess.summary.maxAbsDev) }}<span class="sc-unit">MW</span></div>
        <div class="sc-foot">偏差电量合计 {{ fmtNum(contractAssess.summary.totalDevEnergy) }} MWh</div>
      </div>
      <div class="panel stat-card">
        <div class="sc-ico bg-purple tone-purple"><AppIcon name="zap" :size="22" /></div>
        <div class="sc-label">超容忍带电量</div>
        <div class="sc-value tone-purple">{{ fmtNum(contractAssess.summary.excessEnergy, 2) }}<span class="sc-unit">MWh</span></div>
        <div class="sc-foot">超出部分参与考核扣款</div>
      </div>
      <div class="panel stat-card">
        <div class="sc-ico bg-blue tone-blue"><AppIcon name="receipt" :size="22" /></div>
        <div class="sc-label">按合同曲线模拟考核额</div>
        <div class="sc-value tone-blue" style="font-size:24px;padding-top:6px">{{ fmtMoney(contractAssess.summary.deduction) }}</div>
        <div class="sc-foot">单价 260 元/MWh · 结算扣款以申报版本为准</div>
      </div>
    </div>

    <!-- 主图 -->
    <div class="panel mb-16">
      <div class="panel-head">
        <h3><AppIcon name="curve" :size="17" class="tone-blue" /> 24 时段曲线对比（{{ site?.short }} · {{ unit?.name }} · {{ date }}）</h3>
        <span class="spacer"></span>
        <span v-if="declaration" class="chip green">
          已关联申报 {{ shortId(declaration.id) }} · {{ declaration.status === 'confirmed' ? '已确认' : declaration.status === 'returned' ? '已退回' : '待对账' }}
          <router-link :to="`/records/${declaration.id}`" style="color:inherit;margin-left:4px">查看 →</router-link>
        </span>
        <span v-else class="chip slate">该日期暂无本机申报曲线</span>
      </div>
      <div class="panel-pad">
        <div v-if="loading" class="empty"><AppIcon name="sync" :size="28" class="spin" /><p style="margin-top:10px">曲线加载中…</p></div>
        <CurveChart
          v-else-if="curves"
          :series="chartSeries"
          :capacity="unit?.capacity || 0"
          :tolerance="contractAssess?.summary.tolerance || 0"
          :band-points="curves.contract"
          :over-mask="overMask"
          :mark-series-index="actualSeriesIndex"
          :height="380"
        />
      </div>
    </div>

    <div class="grid grid-2-1">
      <!-- 超限时段明细 -->
      <div class="panel">
        <div class="panel-head">
          <h3><AppIcon name="alert-triangle" :size="17" class="tone-red" /> 超限时段清单</h3>
          <span class="spacer"></span>
          <span class="chip red">{{ overPeriods.length }} 段超限</span>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>时段</th><th class="num">合同 MW</th><th class="num">实际 MW</th><th class="num">偏差 MW</th><th class="num">容忍 MW</th><th class="num">超限电量 MWh</th></tr>
            </thead>
            <tbody>
              <tr v-for="p in overPeriods" :key="p.h" style="background:#fff8f8">
                <td class="cell-main nowrap over-flag">{{ p.label }}</td>
                <td class="num">{{ fmtNum(p.ref) }}</td>
                <td class="num">{{ fmtNum(p.actual) }}</td>
                <td class="num" :class="p.dev > 0 ? 'tone-red' : 'tone-amber'" style="font-weight:700">{{ p.dev > 0 ? '+' : '' }}{{ fmtNum(p.dev) }}</td>
                <td class="num muted">±{{ fmtNum(p.tolerance) }}</td>
                <td class="num over-flag">{{ fmtNum(p.excessEnergy, 2) }}</td>
              </tr>
              <tr v-if="!overPeriods.length">
                <td colspan="6"><div class="empty"><AppIcon name="check-circle" :size="30" class="tone-green" /><h4 style="margin-top:10px">所有时段均在容忍带内</h4></div></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- 申报版本偏差结论 -->
      <div class="grid" style="gap:16px; align-content:start">
        <div class="panel panel-pad">
          <h3 style="font-size:15px;margin-bottom:12px"><AppIcon name="clipboard-check" :size="16" class="tone-green" /> 对应申报版本考核</h3>
          <template v-if="declaredAssess && declaration">
            <div class="kv-grid" style="grid-template-columns:1fr 1fr">
              <div class="kv-item"><div class="kv-k">申报记录</div><div class="kv-v mono small">{{ declaration.id }}</div></div>
              <div class="kv-item"><div class="kv-k">版本 rev</div><div class="kv-v">v{{ declaration.syncRev || declaration.rev || '—' }}</div></div>
              <div class="kv-item"><div class="kv-k">申报 vs 实际超限段</div><div class="kv-v tone-red">{{ declaredAssess.summary.overCount }} 段</div></div>
              <div class="kv-item"><div class="kv-k">偏差扣款（估算）</div><div class="kv-v tone-blue">{{ fmtMoney(declaredAssess.summary.deduction) }}</div></div>
            </div>
            <div class="divider"></div>
            <p class="small muted" style="line-height:1.8">
              结算组在结算单核对端将按该申报版本逐时段计算扣款明细；合同曲线对比用于现场偏差考核看板。
            </p>
            <router-link v-if="session.isHq" class="btn btn-primary btn-sm mt-12" :to="`/settlement/ST-${date.slice(0,7)}-${siteId}`">
              <AppIcon name="receipt" :size="14" /> 打开对应结算单
            </router-link>
            <router-link class="btn btn-ghost btn-sm mt-12" :to="`/records/${declaration.id}`"><AppIcon name="eye" :size="14" /> 查看申报详情</router-link>
          </template>
          <div v-else class="empty" style="padding:26px 10px">
            <AppIcon name="file-text" :size="28" />
            <p style="margin-top:8px">该机组/日期没有已同步的申报曲线</p>
            <router-link class="btn btn-soft btn-sm mt-12" :to="`/records/new/declaration`">去录入</router-link>
          </div>
        </div>

        <div class="panel panel-pad">
          <h3 style="font-size:15px;margin-bottom:10px"><AppIcon name="zap" :size="16" class="tone-amber" /> 考核规则（模拟）</h3>
          <ul class="small muted" style="margin:0; padding-left:18px; line-height:2">
            <li>时段粒度：24 时段（每段 1 小时，功率 MW ≈ 电量 MWh）</li>
            <li>允许偏差带：机组容量 × 5%（如 600MW 机组 ±30MW）</li>
            <li>超限电量：|实际 − 参考| − 容忍带，逐段累加</li>
            <li>扣款单价：260 元/MWh（超出容忍带部分）</li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</template>
