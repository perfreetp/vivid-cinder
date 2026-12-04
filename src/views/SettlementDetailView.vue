<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '../lib/api.js'
import { toCsv, downloadTextFile } from '../../shared/deviation.mjs'
import { fmtDateTime, fmtNum, fmtMoney, shortId } from '../lib/format.js'
import AppIcon from '../components/AppIcon.vue'

const route = useRoute()
const router = useRouter()
const detail = ref(null)
const loading = ref(true)
const error = ref('')
const onlyOver = ref(true)
const exporting = ref(false)

async function load() {
  loading.value = true
  error.value = ''
  try {
    detail.value = await api.settlementDetail(route.params.id)
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}
onMounted(load)

function periodsOf(item) {
  const ps = item.deduction.periods
  return onlyOver.value ? ps.filter((p) => p.over) : ps
}

function exportCsv() {
  if (!detail.value) return
  exporting.value = true
  try {
    const { order, items, totals } = detail.value
    const rows = []
    rows.push(['电力现货申报 · 结算对账清单'])
    rows.push(['结算单号', order.id, '电厂', order.siteName, '结算周期', order.periodLabel, '单据状态', order.statusLabel, '导出时间', new Date().toLocaleString('zh-CN', { hour12: false })])
    rows.push([])
    rows.push(['一、申报版本汇总（每条记录对应一个申报版本）'])
    rows.push(['记录ID', '机组', '交易日期', '服务端版本', '流程状态', '申报电量(MWh)', '实际电量(MWh)', '超限时段数', '超容忍电量(MWh)', '偏差扣款(元)', '提交人', '提交时间', '确认人', '确认时间'])
    for (const it of items) {
      rows.push([
        it.recordId, it.unitName, it.tradeDate, `rev${it.rev}`, it.statusLabel,
        it.declaredEnergy, it.actualEnergy, it.deduction.summary.overCount,
        it.deduction.summary.excessEnergy, it.deduction.summary.deduction,
        it.submitBy?.name || '', it.submitAt ? fmtDateTime(it.submitAt) : '',
        it.confirmBy?.name || '', it.confirmAt ? fmtDateTime(it.confirmAt) : ''
      ])
    }
    rows.push(['合计', '', '', '', '', totals.declaredEnergy, totals.actualEnergy, totals.overPeriods, totals.excessEnergy, totals.deductionAmount, '', '', '', ''])
    rows.push([])
    rows.push(['二、偏差扣款逐时段明细（申报曲线 vs 实际曲线；允许偏差=机组容量×5%；超出部分 260 元/MWh）'])
    rows.push(['记录ID', '机组', '日期', '时段', '申报出力(MW)', '实际出力(MW)', '偏差(MW)', '允许偏差(MW)', '是否超限', '超限出力(MW)', '超限电量(MWh)', '扣款金额(元)'])
    for (const it of items) {
      for (const p of it.deduction.periods) {
        rows.push([
          it.recordId, it.unitName, it.tradeDate, p.label, p.ref, p.actual, p.dev, p.tolerance,
          p.over ? '超限' : '正常', p.excessMw, p.excessEnergy, p.amount
        ])
      }
    }
    const csv = toCsv(rows)
    downloadTextFile(`对账清单_${order.id}_${order.period}.csv`, csv)
  } finally {
    setTimeout(() => { exporting.value = false }, 600)
  }
}
</script>

<template>
  <div>
    <div class="page-head">
      <button class="btn btn-ghost btn-sm" @click="router.push('/settlement')"><AppIcon name="chevron-right" :size="15" style="transform:rotate(180deg)" /> 结算单列表</button>
      <div style="min-width:0">
        <h2 v-if="detail">{{ detail.order.siteName }} · {{ detail.order.periodLabel }}结算单核对端</h2>
        <div class="ph-sub" v-if="detail">{{ detail.order.id }} · 规则：容忍带 容量×{{ detail.rules.tolerancePct*100 }}% · 扣款单价 {{ detail.rules.penaltyPrice }} 元/MWh</div>
      </div>
      <span class="spacer"></span>
      <button class="btn btn-primary" :disabled="!detail || exporting" @click="exportCsv">
        <AppIcon name="download" :size="16" :class="{ spin: exporting }" /> 导出对账清单（CSV）
      </button>
    </div>

    <div v-if="loading" class="panel empty"><AppIcon name="sync" :size="28" class="spin" /><p style="margin-top:10px">结算单核对数据加载中…</p></div>
    <div v-else-if="error" class="alert red"><AppIcon name="alert-circle" :size="18" /><span>加载失败：{{ error }}（请确认本地模拟接口服务已启动）</span></div>

    <template v-else-if="detail">
      <!-- 单据头 + 合计 -->
      <div class="panel panel-pad mb-16">
        <div class="flex gap-12 flex-wrap">
          <span class="chip" :class="detail.order.status === 'issued' ? 'green' : 'amber'">{{ detail.order.statusLabel }}</span>
          <span class="chip slate no-dot mono">{{ detail.order.id }}</span>
          <span class="small muted">归集范围：{{ detail.order.siteName }} 在 {{ detail.order.periodLabel }} 的申报版本（待对账/已确认）</span>
        </div>
        <div class="grid grid-4 mt-16">
          <div class="stat-card" style="box-shadow:none;border:1px solid var(--line)">
            <div class="sc-label">申报版本数</div>
            <div class="sc-value" style="font-size:26px">{{ detail.items.length }}<span class="sc-unit">个</span></div>
          </div>
          <div class="stat-card" style="box-shadow:none;border:1px solid var(--line)">
            <div class="sc-label">申报电量合计</div>
            <div class="sc-value tone-blue" style="font-size:26px">{{ fmtNum(detail.totals.declaredEnergy) }}<span class="sc-unit">MWh</span></div>
          </div>
          <div class="stat-card" style="box-shadow:none;border:1px solid var(--line)">
            <div class="sc-label">超限时段合计</div>
            <div class="sc-value tone-red" style="font-size:26px">{{ detail.totals.overPeriods }}<span class="sc-unit">段</span></div>
          </div>
          <div class="stat-card" style="box-shadow:none;border:1px solid var(--line)">
            <div class="sc-label">偏差扣款合计</div>
            <div class="sc-value tone-amber" style="font-size:26px">{{ fmtMoney(detail.totals.deductionAmount) }}</div>
          </div>
        </div>
      </div>

      <div class="flex gap-8 mb-12" style="align-items:center">
        <label class="checkbox-row" style="padding:0"><input type="checkbox" v-model="onlyOver" /> 明细表仅显示超限时段</label>
        <span class="spacer"></span>
        <span class="small muted">每个申报版本对应一条现场申报记录，可点击记录号查看完整留痕</span>
      </div>

      <!-- 每个申报版本的扣款明细 -->
      <div v-for="it in detail.items" :key="it.recordId" class="panel mb-16">
        <div class="panel-head">
          <span class="type-tag declaration"><AppIcon name="curve" :size="14" /> 申报版本</span>
          <router-link :to="`/records/${it.recordId}`" class="mono small" style="color:var(--brand)">{{ it.recordId }}</router-link>
          <span class="chip" :class="it.status === 'confirmed' ? 'green' : 'blue'">{{ it.statusLabel }} · rev{{ it.rev }}</span>
          <span class="chip slate no-dot">{{ it.unitName }}（容量 {{ it.capacity }}MW）· {{ it.tradeDate }}</span>
          <span class="spacer"></span>
          <div class="flex gap-8 small muted">
            <span><AppIcon name="send" :size="13" /> {{ it.submitBy?.name }} {{ fmtDateTime(it.submitAt) }}</span>
            <span v-if="it.confirmBy"><AppIcon name="check-circle" :size="13" class="tone-green" /> {{ it.confirmBy.name }} {{ fmtDateTime(it.confirmAt) }}</span>
          </div>
        </div>
        <div class="panel-pad" style="padding-top:14px">
          <div class="flex gap-12 flex-wrap mb-12">
            <span class="chip blue no-dot">申报电量 {{ fmtNum(it.declaredEnergy) }} MWh</span>
            <span class="chip slate no-dot">实际电量 {{ fmtNum(it.actualEnergy) }} MWh</span>
            <span class="chip red">超限 {{ it.deduction.summary.overCount }} 段</span>
            <span class="chip amber no-dot">超容忍电量 {{ fmtNum(it.deduction.summary.excessEnergy, 2) }} MWh</span>
            <span class="chip purple no-dot">扣款 {{ fmtMoney(it.deduction.summary.deduction) }}</span>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>时段</th><th class="num">申报 MW</th><th class="num">实际 MW</th><th class="num">偏差 MW</th>
                  <th class="num">容忍带 ±MW</th><th class="num">超限 MW</th><th class="num">超限电量 MWh</th><th class="num">扣款金额</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="p in periodsOf(it)" :key="p.h" :style="p.over ? { background: '#fff8f8' } : {}">
                  <td class="cell-main nowrap" :class="{ 'over-flag': p.over }">{{ p.label }}</td>
                  <td class="num">{{ fmtNum(p.ref) }}</td>
                  <td class="num">{{ fmtNum(p.actual) }}</td>
                  <td class="num" :style="{ fontWeight: p.over ? 700 : 400, color: p.over ? 'var(--red)' : 'var(--ink-2)' }">{{ p.dev > 0 ? '+' : '' }}{{ fmtNum(p.dev) }}</td>
                  <td class="num muted">{{ fmtNum(p.tolerance) }}</td>
                  <td class="num" :class="{ 'over-flag': p.over }">{{ p.over ? fmtNum(p.excessMw, 1) : '—' }}</td>
                  <td class="num" :class="{ 'over-flag': p.over }">{{ p.over ? fmtNum(p.excessEnergy, 2) : '—' }}</td>
                  <td class="num" :class="{ 'tone-red': p.over }" style="font-weight:700">{{ p.over ? fmtMoney(p.amount) : '—' }}</td>
                </tr>
                <tr v-if="!periodsOf(it).length">
                  <td colspan="8"><div class="empty" style="padding:26px"><AppIcon name="check-circle" :size="28" class="tone-green" /><p style="margin-top:8px">该申报版本无超限时段，扣款为 0</p></div></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-if="it.remark" class="small muted mt-8">备注：{{ it.remark }}</div>
        </div>
      </div>
    </template>
  </div>
</template>
