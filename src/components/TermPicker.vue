<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import Icon from './Icon.vue'
import { api } from '../api/client'
import { useWorkflowStore } from '../stores/workflow'

const props = defineProps({ modelValue: { type: String, required: true } })
const emit = defineEmits(['select'])

const wf = useWorkflowStore()
const open = ref(false)
const terms = ref([])
const rootRef = ref(null)

const current = computed(() => terms.value.find((t) => t.id === props.modelValue))
const seasons = ['春', '夏', '秋', '冬']
const grouped = computed(() => seasons.map((s) => ({ season: s, list: terms.value.filter((t) => t.season === s) })))

const statusMap = computed(() => {
  const m = {}
  for (const p of wf.packageList) m[p.termId] = p.status
  return m
})
const STATUS_DOT = { draft: 'var(--c-ink-3)', pending: 'var(--c-warning)', returned: 'var(--c-danger)', published: 'var(--c-success)', approved: 'var(--c-info)' }

function toggle() { open.value = !open.value }
function pick(id) { open.value = false; emit('select', id) }
function onDocClick(e) { if (rootRef.value && !rootRef.value.contains(e.target)) open.value = false }

onMounted(async () => {
  document.addEventListener('click', onDocClick)
  try { const data = await api.terms(); terms.value = data.terms } catch { /* 路由页有错误提示 */ }
})
onBeforeUnmount(() => document.removeEventListener('click', onDocClick))
</script>

<template>
  <div ref="rootRef" class="term-picker">
    <button type="button" class="term-picker__trigger" @click="toggle">
      <span class="term-picker__seal">{{ current?.name?.slice(0, 1) || '节' }}</span>
      <span class="term-picker__current">
        <strong>{{ current?.name || '选择节气' }}</strong>
        <small>{{ current?.range }} · {{ current?.theme }}</small>
      </span>
      <Icon name="down" :size="16" class="term-picker__caret" :class="{ 'is-open': open }" />
    </button>

    <Transition name="drop">
      <div v-if="open" class="term-picker__pop panel">
        <div class="term-picker__pop-head">
          <Icon name="calendar" :size="15" />
          <span>按二十四节气选择当期主题（圆点表示内容状态）</span>
        </div>
        <div v-for="g in grouped" :key="g.season" class="term-group">
          <p class="term-group__season">{{ g.season }}</p>
          <div class="term-group__grid">
            <button v-for="t in g.list" :key="t.id" type="button" class="term-item"
              :class="{ 'is-active': t.id === modelValue }" @click="pick(t.id)">
              <span class="term-item__name">{{ t.name }}</span>
              <span class="term-item__date">{{ t.range.replace('日', '') }}</span>
              <span class="term-item__dot" :style="{ background: STATUS_DOT[statusMap[t.id]] || 'transparent' }"
                :title="statusMap[t.id] || '未创建'"></span>
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.term-picker { position: relative; }
.term-picker__trigger {
  display: flex; align-items: center; gap: 12px;
  background: var(--c-surface); border: var(--bw) solid var(--c-line-strong);
  border-radius: var(--r-md); padding: 8px 14px 8px 10px; cursor: pointer;
  min-width: 280px; text-align: left; color: inherit;
  transition: border-color var(--dur-fast), box-shadow var(--dur-fast);
}
.term-picker__trigger:hover { border-color: var(--c-brand); }
.term-picker__trigger:focus-visible { outline: none; box-shadow: var(--shadow-focus); }
.term-picker__seal {
  width: 40px; height: 40px; flex: none; display: grid; place-items: center;
  font-family: var(--font-serif); font-size: 22px; font-weight: 700;
  color: var(--c-on-brand); background: linear-gradient(145deg, var(--c-brand), var(--c-brand-deep));
  border-radius: var(--r-xs); transform: rotate(-3deg);
}
.term-picker__current { display: flex; flex-direction: column; min-width: 0; line-height: 1.35; }
.term-picker__current strong { font-family: var(--font-serif); font-size: var(--fs-lg); letter-spacing: .1em; }
.term-picker__current small { font-size: 11px; color: var(--c-ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 220px; }
.term-picker__caret { margin-left: auto; color: var(--c-ink-3); transition: transform var(--dur-mid); }
.term-picker__caret.is-open { transform: rotate(180deg); }
.term-picker__pop {
  position: absolute; top: calc(100% + 8px); left: 0; z-index: 60;
  width: min(640px, 92vw); max-height: min(70vh, 620px); overflow-y: auto;
  padding: 14px 16px; border-radius: var(--r-lg);
}
.term-picker__pop-head { display: flex; align-items: center; gap: 8px; font-size: var(--fs-xs); color: var(--c-ink-3); margin-bottom: 10px; }
.term-group { margin-bottom: 12px; }
.term-group__season {
  margin: 0 0 8px; font-family: var(--font-serif); font-weight: 800; font-size: var(--fs-sm);
  color: var(--c-brand); letter-spacing: .3em; border-left: 3px solid var(--c-brand); padding-left: 8px;
}
.term-group__grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; }
.term-item {
  position: relative; display: flex; flex-direction: column; align-items: center; gap: 2px;
  padding: 8px 4px; border-radius: var(--r-sm); border: var(--bw) solid var(--c-line);
  background: var(--c-surface); cursor: pointer; color: var(--c-ink);
  transition: border-color var(--dur-fast), background var(--dur-fast), transform var(--dur-fast);
}
.term-item:hover { border-color: var(--c-brand); transform: translateY(-2px); }
.term-item.is-active { border-color: var(--c-brand); background: var(--c-brand-soft); box-shadow: var(--shadow-focus); }
.term-item__name { font-family: var(--font-serif); font-size: var(--fs-base); font-weight: 700; letter-spacing: .08em; }
.term-item__date { font-size: 10px; color: var(--c-ink-3); }
.term-item__dot { position: absolute; top: 5px; right: 6px; width: 7px; height: 7px; border-radius: 50%; }
.drop-enter-active, .drop-leave-active { transition: all .18s var(--ease-out); }
.drop-enter-from, .drop-leave-to { opacity: 0; transform: translateY(-6px); }
@media (max-width: 640px) {
  .term-picker__trigger { min-width: 0; width: 100%; }
  .term-picker__current small { max-width: 150px; }
  .term-group__grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
</style>
