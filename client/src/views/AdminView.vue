<script setup>
import { onMounted, ref } from 'vue'
import { api } from '../api'
import { useMetaStore } from '../stores/meta'
import LazyRender from '../components/LazyRender.vue'

const meta = useMetaStore()
const date = ref('')
const cabins = ref([])
const remaining = ref([])
const summaries = ref([])
const loading = ref(true)
const error = ref('')

onMounted(async () => {
  await meta.load()
  date.value = meta.today
  await load()
})

async function load() {
  loading.value = true
  error.value = ''
  try {
    const data = await api.get(`/admin/overview?date=${date.value}`)
    cabins.value = data.cabins
    remaining.value = data.remaining
    summaries.value = data.summaries
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="page">
    <div class="row" style="margin-bottom: 14px; flex-wrap: wrap">
      <h2 style="margin: 0">运营总览</h2>
      <div class="grow" />
      <input v-model="date" type="date" @change="load" />
    </div>
    <p v-if="error" class="tag red">{{ error }}</p>

    <section class="card" style="margin-bottom: 16px">
      <h3>各治疗舱占用 ({{ date }})</h3>
      <template v-if="loading">
        <div v-for="i in 8" :key="i" class="skeleton skeleton-line" style="margin: 12px 0; height: 26px" />
      </template>
      <div v-else class="cabin-list">
        <div v-for="c in cabins" :key="c.id" class="cabin-occ">
          <span class="cabin-name">{{ c.name }}</span>
          <div class="bar-track">
            <div class="bar-fill" :class="{ hot: c.utilization > 85 }" :style="{ width: Math.min(100, c.utilization) + '%' }" />
          </div>
          <span class="occ-text">{{ c.occupied_min }}/{{ c.capacity_min }} 分钟 · {{ c.utilization }}% · {{ c.session_count }} 次</span>
        </div>
      </div>
    </section>

    <div class="admin-grid">
      <section class="card">
        <h3>患者疗程剩余次数</h3>
        <template v-if="loading">
          <div v-for="i in 8" :key="i" class="skeleton skeleton-line" style="margin: 10px 0" />
        </template>
        <div v-else class="remain-list">
          <LazyRender v-for="r in remaining" :key="r.course_id" :height="40">
            <div class="remain-row">
              <span class="p-name">{{ r.patient_name }}</span>
              <span class="muted">{{ r.body_part }}</span>
              <span class="muted">{{ r.doctor_name }}</span>
              <span class="grow" />
              <span class="tag" :class="r.remaining === 0 ? 'green' : r.remaining <= 3 ? 'amber' : ''">
                剩 {{ r.remaining }}/{{ r.total_sessions }} 次
              </span>
            </div>
          </LazyRender>
        </div>
      </section>

      <section class="card">
        <h3>当日汇总提交记录</h3>
        <template v-if="loading">
          <div v-for="i in 4" :key="i" class="skeleton skeleton-line" style="margin: 10px 0" />
        </template>
        <div v-else-if="!summaries.length" class="empty">暂无提交</div>
        <div v-else>
          <div v-for="s in summaries" :key="s.date" class="sum-row">
            <strong>{{ s.date }}</strong>
            <span class="muted">{{ s.submitted_by_name }} 提交</span>
            <span class="grow" />
            <span class="tag green">完成 {{ JSON.parse(s.stats).done }}/{{ JSON.parse(s.stats).total }}</span>
            <span v-if="JSON.parse(s.stats).unreviewed" class="tag amber">待复核 {{ JSON.parse(s.stats).unreviewed }}</span>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
h3 { margin: 0 0 12px; font-size: 15px; }
.cabin-list { display: flex; flex-direction: column; gap: 8px; }
.cabin-occ { display: grid; grid-template-columns: 90px 1fr 260px; align-items: center; gap: 12px; }
.cabin-name { font-weight: 600; font-size: 13px; }
.bar-track { height: 16px; background: #eef2f7; border-radius: 999px; overflow: hidden; }
.bar-fill { height: 100%; background: linear-gradient(90deg, #60a5fa, #2563eb); border-radius: 999px; transition: width .4s; }
.bar-fill.hot { background: linear-gradient(90deg, #f59e0b, #dc2626); }
.occ-text { font-size: 12px; color: var(--muted); }
.admin-grid { display: grid; grid-template-columns: 1.3fr 1fr; gap: 16px; align-items: start; }
@media (max-width: 960px) { .admin-grid { grid-template-columns: 1fr; } }
.remain-list { max-height: 560px; overflow-y: auto; }
.remain-row { display: flex; align-items: center; gap: 10px; padding: 8px 4px; border-bottom: 1px solid var(--border); font-size: 13px; }
.p-name { font-weight: 600; }
.sum-row { display: flex; align-items: center; gap: 10px; padding: 9px 4px; border-bottom: 1px solid var(--border); font-size: 13px; flex-wrap: wrap; }
</style>
