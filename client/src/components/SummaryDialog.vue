<script setup>
defineProps({
  stats: { type: Object, required: true },
  submittedBy: { type: String, default: '' },
  cabins: { type: Array, default: () => [] },
})
const emit = defineEmits(['close'])
function cabinName(id) {
  return `光疗舱 ${id}`
}
</script>

<template>
  <div class="modal-mask" @click.self="emit('close')">
    <div class="card modal">
      <h3>当日排程汇总已提交</h3>
      <p class="muted">{{ stats.date }} · 提交人: {{ submittedBy }}</p>
      <div class="stat-grid">
        <div class="stat"><div class="num">{{ stats.total }}</div><div class="lbl">疗次总数</div></div>
        <div class="stat"><div class="num ok">{{ stats.done }}</div><div class="lbl">已完成</div></div>
        <div class="stat"><div class="num">{{ stats.pending }}</div><div class="lbl">未执行</div></div>
        <div class="stat"><div class="num warn">{{ stats.flagged }}</div><div class="lbl">反应超阈值</div></div>
        <div class="stat"><div class="num warn">{{ stats.unreviewed }}</div><div class="lbl">待复核</div></div>
      </div>
      <h4>各治疗舱执行量</h4>
      <table class="tbl">
        <thead><tr><th>治疗舱</th><th>疗次数</th><th>占用分钟</th></tr></thead>
        <tbody>
          <tr v-for="(v, k) in stats.perCabin" :key="k">
            <td>{{ cabinName(k) }}</td><td>{{ v.count }}</td><td>{{ v.minutes }}</td>
          </tr>
        </tbody>
      </table>
      <div class="row" style="justify-content: flex-end; margin-top: 14px">
        <button class="primary" @click="emit('close')">知道了</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-mask { position: fixed; inset: 0; background: rgba(15,23,42,.35); z-index: 120; display: flex; align-items: center; justify-content: center; }
.modal { width: 480px; max-width: 94vw; max-height: 86vh; overflow-y: auto; }
.stat-grid { display: flex; gap: 10px; margin: 14px 0; flex-wrap: wrap; }
.stat { flex: 1; min-width: 72px; background: #f8fafc; border-radius: 8px; padding: 10px; text-align: center; }
.num { font-size: 22px; font-weight: 700; }
.num.ok { color: var(--green); }
.num.warn { color: var(--amber); }
.lbl { font-size: 12px; color: var(--muted); margin-top: 2px; }
.tbl { width: 100%; border-collapse: collapse; font-size: 13px; }
.tbl th, .tbl td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--border); }
.tbl th { color: var(--muted); font-weight: 600; }
</style>
