<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '../lib/api.js'
import { fmtDateTime } from '../lib/format.js'
import AppIcon from '../components/AppIcon.vue'

const router = useRouter()
const period = ref('2026-12')
const orders = ref([])
const loading = ref(false)

const periods = [
  { value: '2026-12', label: '2026年12月（核对中）' },
  { value: '2026-11', label: '2026年11月（已出账）' }
]

async function load() {
  loading.value = true
  try {
    const data = await api.settlementList(period.value)
    orders.value = data.orders || []
  } catch (e) {
    orders.value = []
  } finally {
    loading.value = false
  }
}
onMounted(load)
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h2>结算对账</h2>
        <div class="ph-sub">总部结算组按站点 + 结算周期打开结算单，核对申报版本与偏差扣款明细，导出对账清单</div>
      </div>
      <span class="spacer"></span>
      <select v-model="period" class="filter-select" @change="load">
        <option v-for="p in periods" :key="p.value" :value="p.value">{{ p.label }}</option>
      </select>
      <button class="btn btn-ghost" @click="load"><AppIcon name="reset" :size="15" /> 刷新</button>
    </div>

    <div v-if="loading" class="panel empty"><AppIcon name="sync" :size="28" class="spin" /><p style="margin-top:10px">结算单加载中…</p></div>

    <div class="grid grid-3">
      <div v-for="o in orders" :key="o.id" class="panel settlement-card" @click="router.push(`/settlement/${o.id}`)">
        <div class="flex" style="align-items:flex-start">
          <span class="sc-ico bg-blue tone-blue" style="position:static;width:46px;height:46px;flex:0 0 46px"><AppIcon name="receipt" :size="24" /></span>
          <div style="flex:1;min-width:0">
            <div class="flex gap-8" style="justify-content:space-between">
              <h3 style="font-size:16px">{{ o.siteName }}</h3>
              <span class="chip" :class="o.status === 'issued' ? 'green' : 'amber'">{{ o.statusLabel }}</span>
            </div>
            <div class="small muted mono" style="margin-top:3px">{{ o.id }} · {{ o.periodLabel }}</div>
          </div>
        </div>
        <div class="divider"></div>
        <div class="flex gap-12" style="justify-content:space-between">
          <div>
            <div class="small muted">纳入申报版本</div>
            <div style="font-size:22px;font-weight:800">{{ o.recordCount }} <span class="sc-unit">条</span></div>
          </div>
          <div style="text-align:right">
            <div class="small muted">建单时间</div>
            <div class="small">{{ fmtDateTime(o.createdAt) }}</div>
          </div>
        </div>
        <div class="flex gap-8 mt-12">
          <button class="btn btn-primary btn-sm btn-block"><AppIcon name="clipboard-check" :size="15" /> 打开核对端</button>
        </div>
      </div>
    </div>

    <div v-if="!loading && !orders.length" class="panel empty">
      <div class="e-ico"><AppIcon name="receipt" :size="32" /></div>
      <h4>该周期暂无结算单</h4>
      <p>结算单由已确认 / 待对账的机组申报自动归集，切换到其他周期试试。</p>
    </div>
  </div>
</template>

<style scoped>
.settlement-card { padding: 18px 20px; cursor: pointer; transition: .15s; }
.settlement-card:hover { box-shadow: var(--shadow-md); transform: translateY(-2px); border-color: #b9d2f7; }
</style>
