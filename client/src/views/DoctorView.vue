<script setup>
import { computed, onMounted, ref } from 'vue'
import { api } from '../api'
import { useAuthStore } from '../stores/auth'
import { useMetaStore } from '../stores/meta'
import LazyRender from '../components/LazyRender.vue'

const auth = useAuthStore()
const meta = useMetaStore()

const date = ref('')
const schedule = ref([])
const reactions = ref([])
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
    const data = await api.get(`/doctor/today?doctor_id=${auth.currentUser.id}&date=${date.value}`)
    schedule.value = data.schedule
    reactions.value = data.reactions
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

const byPatient = computed(() => {
  const map = new Map()
  for (const s of schedule.value) {
    if (!map.has(s.patient_id)) map.set(s.patient_id, { name: s.patient_name, items: [] })
    map.get(s.patient_id).items.push(s)
  }
  return [...map.values()]
})

const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
</script>

<template>
  <div class="page">
    <div class="row" style="margin-bottom: 14px; flex-wrap: wrap">
      <h2 style="margin: 0">我的患者 · 当日排程与反应记录</h2>
      <div class="grow" />
      <input v-model="date" type="date" @change="load" />
    </div>
    <p v-if="error" class="tag red">{{ error }}</p>

    <div class="doctor-grid">
      <section class="card">
        <h3>{{ date }} 排程</h3>
        <template v-if="loading">
          <div v-for="i in 4" :key="i" class="skeleton skeleton-line" style="margin: 12px 0; height: 40px" />
        </template>
        <div v-else-if="!byPatient.length" class="empty">当天没有排程</div>
        <template v-else>
          <LazyRender v-for="p in byPatient" :key="p.name" :height="72">
            <div class="patient-block">
              <strong>{{ p.name }}</strong>
              <div v-for="s in p.items" :key="s.id" class="session-line">
                <span class="time">{{ fmt(s.start_min) }}</span>
                <span>{{ s.cabin_name }}</span>
                <span>{{ s.body_part }}</span>
                <span class="muted">第 {{ s.seq }}/{{ s.total_sessions }} 次</span>
                <span v-if="s.status === 'done'" class="tag green">已完成</span>
                <span v-else class="tag">待执行</span>
                <span v-if="s.reaction_flag && !s.reviewed" class="tag amber">待复核</span>
              </div>
            </div>
          </LazyRender>
        </template>
      </section>

      <section class="card">
        <h3>最近皮肤反应记录</h3>
        <template v-if="loading">
          <div v-for="i in 5" :key="i" class="skeleton skeleton-line" style="margin: 10px 0" />
        </template>
        <div v-else-if="!reactions.length" class="empty">暂无记录</div>
        <table v-else class="tbl">
          <thead>
            <tr><th>患者</th><th>日期</th><th>部位</th><th>剂量</th><th>反应</th><th>状态</th></tr>
          </thead>
          <tbody>
            <tr v-for="r in reactions" :key="r.id" :class="{ 'flagged-row': r.reaction_flag && !r.reviewed }">
              <td>{{ r.patient_name }}</td>
              <td>{{ r.date }}</td>
              <td>{{ r.body_part }}</td>
              <td>{{ r.dose }} J/cm²</td>
              <td>{{ r.reaction_grade }} 级</td>
              <td>
                <span v-if="r.reaction_flag && !r.reviewed" class="tag amber">待复核</span>
                <span v-else-if="r.reaction_flag" class="tag purple">已复核</span>
                <span v-else class="muted">正常</span>
              </td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  </div>
</template>

<style scoped>
.doctor-grid { display: grid; grid-template-columns: 1fr 1.2fr; gap: 16px; align-items: start; }
@media (max-width: 960px) { .doctor-grid { grid-template-columns: 1fr; } }
h3 { margin: 0 0 10px; font-size: 15px; }
.patient-block { padding: 8px 0; border-bottom: 1px solid var(--border); }
.session-line { display: flex; gap: 10px; align-items: center; padding: 5px 0 5px 10px; font-size: 13px; flex-wrap: wrap; }
.time { font-weight: 700; color: var(--primary-dark); }
.tbl { width: 100%; border-collapse: collapse; font-size: 13px; }
.tbl th, .tbl td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--border); }
.tbl th { color: var(--muted); font-weight: 600; }
.flagged-row { background: var(--amber-bg); }
</style>
