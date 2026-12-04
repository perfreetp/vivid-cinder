<script setup>
import { computed, ref, watch } from 'vue'
import { useScheduleStore } from '../stores/schedule'
import { useMetaStore } from '../stores/meta'

const props = defineProps({
  sessionId: { type: Number, default: null },
})
const emit = defineEmits(['close'])

const store = useScheduleStore()
const meta = useMetaStore()

const detail = ref(null)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const warn = ref('')

// 执行记录表单
const dose = ref('')
const grade = ref(0)
const note = ref('')
const reviewed = ref(false)

// 排程调整表单
const editDate = ref('')
const editCabin = ref(0)
const editTime = ref('')
const editDuration = ref(10)

const needReview = computed(() => Number(grade.value) >= meta.reactionThreshold)

watch(() => props.sessionId, async (id) => {
  if (!id) { detail.value = null; return }
  loading.value = true
  error.value = ''
  warn.value = ''
  try {
    const d = await store.fetchSession(id)
    detail.value = d
    dose.value = d.dose ?? d.default_dose
    grade.value = d.reaction_grade ?? 0
    note.value = d.note || ''
    reviewed.value = !!d.reviewed
    editDate.value = d.date
    editCabin.value = d.cabin_id
    editTime.value = `${String(Math.floor(d.start_min / 60)).padStart(2, '0')}:${String(d.start_min % 60).padStart(2, '0')}`
    editDuration.value = d.duration_min
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}, { immediate: true })

async function saveRecord() {
  saving.value = true
  error.value = ''
  warn.value = ''
  try {
    const res = await store.recordSession(props.sessionId, {
      dose: Number(dose.value),
      reaction_grade: Number(grade.value),
      note: note.value,
      reviewed: reviewed.value,
    })
    if (res.warn) {
      warn.value = res.warn
      detail.value = res.session
    } else {
      emit('close')
    }
  } catch (e) {
    error.value = e.message
  } finally {
    saving.value = false
  }
}

async function saveSchedule() {
  const [h, m] = editTime.value.split(':').map(Number)
  saving.value = true
  error.value = ''
  try {
    await store.moveSession(props.sessionId, {
      date: editDate.value,
      cabin_id: Number(editCabin.value),
      start_min: h * 60 + m,
      duration_min: Number(editDuration.value),
    })
    detail.value = await store.fetchSession(props.sessionId)
  } catch (e) {
    error.value = e.message
  } finally {
    saving.value = false
  }
}

const GRADES = [
  { v: 0, label: '0级 无反应' },
  { v: 1, label: '1级 轻度红斑' },
  { v: 2, label: '2级 中度红斑' },
  { v: 3, label: '3级 重度红斑/水肿' },
  { v: 4, label: '4级 水疱/灼痛' },
]
</script>

<template>
  <div v-if="sessionId" class="drawer-mask" @click.self="emit('close')">
    <aside class="drawer">
      <div v-if="loading" class="drawer-body">
        <div class="skeleton skeleton-line" style="width: 60%; height: 18px" />
        <div class="skeleton skeleton-line" style="width: 90%; margin-top: 14px" />
        <div class="skeleton skeleton-line" style="width: 75%; margin-top: 10px" />
        <div class="skeleton skeleton-line" style="width: 80%; margin-top: 10px" />
      </div>
      <template v-else-if="detail">
        <header class="drawer-head">
          <div>
            <strong>{{ detail.patient_name }}</strong>
            <span class="tag" style="margin-left: 8px">{{ detail.body_part }}</span>
            <span v-if="detail.carried" class="tag purple" style="margin-left: 6px">跨月结转</span>
          </div>
          <button @click="emit('close')">关闭</button>
        </header>
        <div class="drawer-body">
          <div class="meta-grid">
            <span class="muted">疗程进度</span><span>第 {{ detail.seq }} / {{ detail.total_sessions }} 次</span>
            <span class="muted">主治医生</span><span>{{ detail.doctor_name }}</span>
            <span class="muted">当前排程</span>
            <span>{{ detail.date }} {{ editTime }} · {{ detail.cabin_name }} · {{ detail.duration_min }}分钟</span>
            <span class="muted">状态</span>
            <span>
              <span v-if="detail.status === 'done'" class="tag green">已完成</span>
              <span v-else class="tag">待执行</span>
              <span v-if="detail.reaction_flag && !detail.reviewed" class="tag amber" style="margin-left: 6px">反应超阈值待复核</span>
            </span>
          </div>

          <h3>调整排程</h3>
          <div class="form-grid">
            <label>日期</label>
            <input v-model="editDate" type="date" />
            <label>治疗舱</label>
            <select v-model="editCabin">
              <option v-for="c in meta.cabins" :key="c.id" :value="c.id">{{ c.name }}</option>
            </select>
            <label>开始时间</label>
            <input v-model="editTime" type="time" step="300" />
            <label>时长(分钟)</label>
            <input v-model.number="editDuration" type="number" min="5" max="120" step="5" />
          </div>
          <p class="muted hint-text">改期后,该疗程的后续疗次将按天差自动顺延。</p>
          <button :disabled="saving" @click="saveSchedule">保存排程调整</button>

          <h3>本次执行记录</h3>
          <div class="form-grid">
            <label>照射剂量 (J/cm²)</label>
            <input v-model="dose" type="number" min="0.1" max="20" step="0.1" />
            <label>皮肤反应分级</label>
            <div class="grade-list">
              <label v-for="g in GRADES" :key="g.v" class="grade-item" :class="{ active: Number(grade) === g.v, danger: g.v >= meta.reactionThreshold }">
                <input v-model="grade" type="radio" name="grade" :value="g.v" />
                {{ g.label }}
              </label>
            </div>
            <label>备注</label>
            <textarea v-model="note" rows="2" placeholder="皮肤表现、处理措施…" />
          </div>

          <div v-if="needReview" class="review-box">
            <strong>⚠ 反应已达 {{ meta.reactionThreshold }} 级阈值</strong>
            <p>该档反应需要技师复核确认。复核前疗次将保持黄色标记。</p>
            <label class="row" style="gap: 6px">
              <input v-model="reviewed" type="checkbox" />
              我已复核本次反应记录
            </label>
          </div>

          <p v-if="warn" class="warn-text">{{ warn }}</p>
          <p v-if="error" class="error-text">{{ error }}</p>
          <div class="row" style="margin-top: 12px">
            <button class="primary" :disabled="saving" @click="saveRecord">
              {{ detail.status === 'done' ? '更新记录' : '完成本次照射并保存' }}
            </button>
            <span v-if="saving" class="muted">保存中…</span>
          </div>
        </div>
      </template>
    </aside>
  </div>
</template>

<style scoped>
.drawer-mask {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, .35);
  z-index: 100;
  display: flex;
  justify-content: flex-end;
}
.drawer {
  width: 420px;
  max-width: 94vw;
  background: var(--panel);
  height: 100%;
  overflow-y: auto;
  box-shadow: -8px 0 30px rgba(15, 23, 42, .2);
}
.drawer-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border);
  position: sticky;
  top: 0;
  background: var(--panel);
  z-index: 2;
}
.drawer-body { padding: 16px 18px 30px; }
h3 { font-size: 14px; margin: 22px 0 10px; border-top: 1px solid var(--border); padding-top: 16px; }
.meta-grid {
  display: grid;
  grid-template-columns: 80px 1fr;
  gap: 7px 12px;
  font-size: 13px;
}
.form-grid {
  display: grid;
  grid-template-columns: 110px 1fr;
  gap: 10px 12px;
  align-items: center;
}
.grade-list { display: flex; flex-direction: column; gap: 4px; }
.grade-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid transparent;
  cursor: pointer;
}
.grade-item.active { border-color: var(--primary); background: #eff6ff; }
.grade-item.danger.active { border-color: var(--amber); background: var(--amber-bg); }
.review-box {
  margin-top: 14px;
  padding: 12px;
  border: 1px solid #f59e0b;
  background: var(--amber-bg);
  border-radius: 8px;
  color: #78350f;
}
.review-box p { margin: 6px 0 10px; font-size: 13px; }
.hint-text { font-size: 12px; margin: 8px 0; }
.warn-text { color: var(--amber); font-weight: 600; margin-top: 12px; }
.error-text { color: var(--red); margin-top: 12px; }
</style>
