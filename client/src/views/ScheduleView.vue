<script setup>
import { computed, onMounted, ref } from 'vue'
import { useScheduleStore } from '../stores/schedule'
import { useMetaStore } from '../stores/meta'
import { useAuthStore } from '../stores/auth'
import ScheduleBoard from '../components/ScheduleBoard.vue'
import SkeletonBoard from '../components/SkeletonBoard.vue'
import SessionEditor from '../components/SessionEditor.vue'
import SummaryDialog from '../components/SummaryDialog.vue'

const store = useScheduleStore()
const meta = useMetaStore()
const auth = useAuthStore()

const editingId = ref(null)
const summaryResult = ref(null)
const submitting = ref(false)
const confirmSubmit = ref(false)

onMounted(async () => {
  await meta.load()
  if (!store.date) store.load(meta.today)
})

function shiftDate(n) {
  const [y, m, d] = store.date.split('-').map(Number)
  const nd = new Date(Date.UTC(y, m - 1, d) + n * 86400000).toISOString().slice(0, 10)
  store.load(nd)
}
function onDateInput(e) {
  if (e.target.value) store.load(e.target.value)
}

async function submitSummary() {
  submitting.value = true
  try {
    const res = await store.submitSummary(auth.currentUser.id)
    summaryResult.value = res
  } catch (e) {
    alert(e.message)
  } finally {
    submitting.value = false
    confirmSubmit.value = false
  }
}

const carriedText = computed(() =>
  store.carriedNotice > 0 ? `本月已自动结转 ${store.carriedNotice} 个跨月未完成疗次` : ''
)
</script>

<template>
  <div class="page">
    <div class="toolbar card">
      <h2>排程看板</h2>
      <div class="row">
        <button @click="shiftDate(-1)">← 前一天</button>
        <input type="date" :value="store.date" @change="onDateInput" />
        <button @click="shiftDate(1)">后一天 →</button>
        <button v-if="store.date !== meta.today" @click="store.load(meta.today)">回到今天</button>
      </div>
      <div class="grow" />
      <span class="muted">共 {{ store.sessions.length }} 项 · 已完成 {{ store.doneCount }}</span>
      <span v-if="store.flaggedCount" class="tag amber">{{ store.flaggedCount }} 项待复核</span>
      <span v-if="store.conflictSet.size" class="tag red">{{ store.conflictSet.size }} 项时间重叠</span>
      <template v-if="auth.currentUser?.role !== 'doctor'">
        <span v-if="store.summary" class="tag green">当日汇总已提交</span>
        <button v-else class="primary" :disabled="submitting || store.loading" @click="confirmSubmit = true">
          提交当日汇总
        </button>
      </template>
    </div>

    <p v-if="carriedText" class="carry-notice">🔁 {{ carriedText }}</p>
    <p v-if="store.error" class="error-banner">{{ store.error }}</p>

    <SkeletonBoard v-if="store.loading && !store.sessions.length" />
    <ScheduleBoard v-else @edit="editingId = $event" />

    <SessionEditor :session-id="editingId" @close="editingId = null" />

    <div v-if="confirmSubmit" class="modal-mask" @click.self="confirmSubmit = false">
      <div class="card confirm-box">
        <h3>提交 {{ store.date }} 的当日汇总?</h3>
        <p class="muted">将统计当天各治疗舱执行量、完成数与反应超阈值记录,提交后管理员可见。</p>
        <div class="row" style="justify-content: flex-end">
          <button @click="confirmSubmit = false">取消</button>
          <button class="primary" :disabled="submitting" @click="submitSummary">确认提交</button>
        </div>
      </div>
    </div>

    <SummaryDialog
      v-if="summaryResult"
      :stats="summaryResult.stats"
      :submitted-by="summaryResult.submitted_by"
      @close="summaryResult = null"
    />
  </div>
</template>

<style scoped>
.toolbar { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 12px 16px; margin-bottom: 14px; }
.toolbar h2 { margin: 0; }
.carry-notice {
  background: #ede9fe;
  color: var(--purple);
  border: 1px solid #c4b5fd;
  padding: 8px 14px;
  border-radius: 8px;
  margin: 0 0 12px;
}
.error-banner {
  background: #fee2e2;
  color: var(--red);
  padding: 8px 14px;
  border-radius: 8px;
  margin: 0 0 12px;
}
.modal-mask { position: fixed; inset: 0; background: rgba(15,23,42,.35); z-index: 110; display: flex; align-items: center; justify-content: center; }
.confirm-box { width: 420px; max-width: 92vw; }
</style>
