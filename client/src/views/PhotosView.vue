<script setup>
import { computed, onMounted, ref } from 'vue'
import { api } from '../api'
import { useAuthStore } from '../stores/auth'
import LazyRender from '../components/LazyRender.vue'

const auth = useAuthStore()
const patients = ref([])
const loading = ref(true)
const error = ref('')
const keyword = ref('')

const selected = ref(null)
const photos = ref([])
const photosLoading = ref(false)

onMounted(async () => {
  try {
    const doctorId = auth.currentUser?.role === 'doctor' ? auth.currentUser.id : ''
    patients.value = await api.get(`/patients${doctorId ? `?doctor_id=${doctorId}` : ''}`)
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
})

const filtered = computed(() => {
  const k = keyword.value.trim()
  if (!k) return patients.value
  return patients.value.filter((p) => p.name.includes(k))
})

async function openPatient(p) {
  selected.value = p
  photos.value = []
  photosLoading.value = true
  try {
    const data = await api.get(`/patients/${p.id}/photos`)
    photos.value = data.photos
  } catch (e) {
    error.value = e.message
  } finally {
    photosLoading.value = false
  }
}
</script>

<template>
  <div class="page">
    <div class="row" style="margin-bottom: 14px; flex-wrap: wrap">
      <h2 style="margin: 0">患者皮损照片</h2>
      <div class="grow" />
      <input v-model="keyword" placeholder="搜索患者姓名…" style="width: 200px" />
    </div>
    <p v-if="error" class="tag red">{{ error }}</p>

    <div class="photos-layout">
      <section class="card patient-panel">
        <h3>患者列表 ({{ filtered.length }})</h3>
        <template v-if="loading">
          <div v-for="i in 10" :key="i" class="skeleton skeleton-line" style="margin: 10px 0" />
        </template>
        <div v-else class="patient-list">
          <LazyRender v-for="p in filtered" :key="p.id" :height="44">
            <button
              class="patient-item"
              :class="{ active: selected?.id === p.id }"
              @click="openPatient(p)"
            >
              <span class="p-name">{{ p.name }}</span>
              <span class="muted">{{ p.gender }} · {{ p.age }}岁</span>
              <span class="grow" />
              <span class="muted">{{ p.doctor_name }}</span>
            </button>
          </LazyRender>
        </div>
      </section>

      <section class="card">
        <h3 v-if="selected">{{ selected.name }} 的皮损照片</h3>
        <h3 v-else>请选择左侧患者</h3>
        <div v-if="photosLoading" class="photo-grid">
          <div v-for="i in 6" :key="i" class="skeleton photo-box" />
        </div>
        <div v-else-if="selected && photos.length" class="photo-grid">
          <figure v-for="ph in photos" :key="ph.id" class="photo-item">
            <!-- 进入视口才加载,占位框固定宽高比不跳动 -->
            <div class="photo-box">
              <img v-lazy-img="`/api/photos/${ph.id}.svg`" :alt="`${selected.name} ${ph.body_part} 皮损照`" />
            </div>
            <figcaption>{{ ph.body_part }} · {{ ph.taken_at }}</figcaption>
          </figure>
        </div>
        <div v-else-if="selected" class="empty">该患者暂无照片</div>
        <div v-else class="empty">照片进入视口后才会加载</div>
      </section>
    </div>
  </div>
</template>

<style scoped>
h3 { margin: 0 0 12px; font-size: 15px; }
.photos-layout { display: grid; grid-template-columns: 340px 1fr; gap: 16px; align-items: start; }
@media (max-width: 900px) { .photos-layout { grid-template-columns: 1fr; } }
.patient-list { max-height: 70vh; overflow-y: auto; display: flex; flex-direction: column; }
.patient-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  border: none;
  border-bottom: 1px solid var(--border);
  border-radius: 0;
  background: transparent;
  padding: 10px 6px;
  text-align: left;
}
.patient-item:hover { background: #f1f5f9; color: var(--text); }
.patient-item.active { background: #eff6ff; }
.p-name { font-weight: 600; }
.photo-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 14px; }
.photo-item { margin: 0; }
.photo-box {
  aspect-ratio: 4 / 3;
  width: 100%;
  border-radius: 8px;
  overflow: hidden;
  background: #e8edf3;
}
.photo-box img { width: 100%; height: 100%; }
figcaption { font-size: 12px; color: var(--muted); margin-top: 5px; }
</style>
