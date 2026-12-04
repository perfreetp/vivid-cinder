<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import Icon from './Icon.vue'
import { api } from '../api/client'
import { useWorkflowStore } from '../stores/workflow'
import { useToastStore } from '../stores/toast'

const wf = useWorkflowStore()
const toast = useToastStore()

const TYPE_META = {
  herb: { title: '药材素材库', noun: '药材', pageSize: 8 },
  formula: { title: '方剂素材库', noun: '方剂', pageSize: 6 },
  food: { title: '节气食单库', noun: '食单', pageSize: 8 }
}

const items = ref([])
const total = ref(0)
const page = ref(1)
const totalPages = ref(1)
const hasMore = ref(false)
const loading = ref(false)
const q = ref('')
const category = ref('')
const categories = ref([])
let searchTimer = null

const meta = computed(() => TYPE_META[wf.picker.type] || TYPE_META.herb)
const block = computed(() => (wf.picker.blockId ? wf.getBlock(wf.picker.blockId) : null))

const selectedIds = computed(() => {
  const b = block.value
  if (!b) return []
  if (wf.picker.type === 'herb') return b.data.herbIds || []
  if (wf.picker.type === 'formula') return b.data.formulaIds || []
  return (b.data.foods || []).map((f) => f.id)
})

function isSelected(item) { return selectedIds.value.includes(item.id) }

async function load() {
  if (!wf.picker.open) return
  loading.value = true
  try {
    const data = await api.materials({
      type: wf.picker.type,
      page: page.value,
      pageSize: meta.value.pageSize,
      q: q.value.trim(),
      category: category.value
    })
    items.value = data.items
    total.value = data.total
    totalPages.value = data.totalPages
    hasMore.value = data.hasMore
    categories.value = data.categories || []
  } catch (e) {
    toast.error(`素材拉取失败：${e.message}`)
  } finally {
    loading.value = false
  }
}

function resetAndLoad() { page.value = 1; load() }

watch(() => wf.picker.open, (open) => {
  if (open) {
    q.value = ''; category.value = ''; page.value = 1
    load()
  }
})
watch(q, () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(resetAndLoad, 320)
})
watch(category, resetAndLoad)

function changePage(p) {
  if (p < 1 || p > totalPages.value || loading.value) return
  page.value = p
  load()
}

function toggle(item) {
  const b = block.value
  if (!b) return
  if (wf.picker.type === 'herb') {
    wf.mutateBlock(b.id, (blk) => {
      const ids = blk.data.herbIds || (blk.data.herbIds = [])
      const i = ids.indexOf(item.id)
      if (i >= 0) ids.splice(i, 1); else ids.push(item.id)
    })
  } else if (wf.picker.type === 'formula') {
    wf.mutateBlock(b.id, (blk) => {
      const ids = blk.data.formulaIds || (blk.data.formulaIds = [])
      const i = ids.indexOf(item.id)
      if (i >= 0) ids.splice(i, 1); else ids.push(item.id)
    })
  } else {
    wf.mutateBlock(b.id, (blk) => {
      const foods = blk.data.foods || (blk.data.foods = [])
      const i = foods.findIndex((f) => f.id === item.id)
      if (i >= 0) foods.splice(i, 1)
      else foods.push({ ...item, uid: `food-${item.id}` })
    })
  }
}

function close() { wf.closePicker() }

const pageNumbers = computed(() => {
  const max = totalPages.value
  const cur = page.value
  const set = new Set([1, max, cur - 1, cur, cur + 1])
  return [...set].filter((n) => n >= 1 && n <= max).sort((a, b) => a - b)
})

onMounted(load)
</script>

<template>
  <Teleport to="body">
    <template v-if="wf.picker.open">
      <div class="mask" @click="close"></div>
      <aside class="drawer drawer--wide picker-drawer" role="dialog" aria-label="素材选择">
        <div class="drawer__head">
          <Icon name="leaf" :size="20" style="color: var(--c-brand)" />
          <h3>{{ meta.title }}</h3>
          <span class="muted small">分页接口 · 共 {{ total }} 条</span>
          <button class="btn btn--icon" style="margin-left: auto" @click="close"><Icon name="x" /></button>
        </div>

        <div class="picker-filters">
          <div class="picker-search">
            <Icon name="search" :size="16" class="picker-search__icon" />
            <input v-model="q" class="input" :placeholder="`搜索${meta.noun}名称 / 拼音 / 功效…`" />
          </div>
          <div class="picker-cats">
            <button class="cat-chip" :class="{ 'is-active': !category }" @click="category = ''">全部</button>
            <button v-for="c in categories" :key="c" class="cat-chip"
              :class="{ 'is-active': category === c }" @click="category = c">{{ c }}</button>
          </div>
        </div>

        <div class="drawer__body picker-body">
          <div v-if="loading" class="picker-grid">
            <div v-for="n in 8" :key="n" class="picker-skeleton">
              <div class="skeleton" style="height: 72px; border-radius: 10px 10px 0 0"></div>
              <div class="skeleton" style="height: 16px; margin: 12px; width: 60%"></div>
              <div class="skeleton" style="height: 12px; margin: 0 12px 8px; width: 90%"></div>
              <div class="skeleton" style="height: 12px; margin: 0 12px 16px; width: 70%"></div>
            </div>
          </div>

          <div v-else-if="items.length" class="picker-grid" :class="`picker-grid--${wf.picker.type}`">
            <!-- 药材 -->
            <button v-for="item in items" :key="item.id" type="button"
              class="picker-card" :class="{ 'is-selected': isSelected(item) }"
              @click="toggle(item)">
              <span class="picker-check"><Icon name="check" :size="13" /></span>
              <template v-if="wf.picker.type === 'herb'">
                <div class="picker-herb__visual">
                  <span>{{ item.name.slice(0, 1) }}</span>
                  <em>{{ item.category }}</em>
                </div>
                <div class="picker-card__body">
                  <h4>{{ item.name }}<small>{{ item.pinyin }}</small></h4>
                  <p class="picker-card__eff">{{ item.efficacy }}</p>
                  <p class="picker-card__meta">{{ item.nature }} · {{ item.flavor }} · 归{{ item.meridian }}</p>
                </div>
              </template>

              <template v-else-if="wf.picker.type === 'formula'">
                <div class="picker-card__body">
                  <h4>{{ item.name }}<small>{{ item.pinyin }}</small></h4>
                  <p class="picker-card__src">{{ item.source }} · {{ item.category }}</p>
                  <p class="picker-card__eff">{{ item.efficacy }}</p>
                  <p class="picker-card__meta">{{ item.indication }}</p>
                </div>
              </template>

              <template v-else>
                <div class="picker-card__body">
                  <div class="row-wrap">
                    <h4>{{ item.name }}</h4>
                    <span class="food-kind-tag">{{ item.kind }}</span>
                  </div>
                  <p class="picker-card__src">{{ item.ingredients }}</p>
                  <p class="picker-card__eff">{{ item.effect }}</p>
                </div>
              </template>
            </button>
          </div>

          <div v-else class="empty-state">
            <Icon name="search" :size="36" />
            <p>没有匹配的素材，换个关键词或分类试试</p>
          </div>
        </div>

        <div class="picker-pager">
          <span class="muted small">第 {{ page }} / {{ totalPages }} 页</span>
          <div class="pager-btns">
            <button class="btn btn--surface btn--sm" :disabled="page <= 1 || loading" @click="changePage(page - 1)">
              <Icon name="chevronLeft" :size="14" />上一页
            </button>
            <button v-for="n in pageNumbers" :key="n" class="page-num"
              :class="{ 'is-active': n === page }" @click="changePage(n)">{{ n }}</button>
            <button class="btn btn--surface btn--sm" :disabled="!hasMore || loading" @click="changePage(page + 1)">
              下一页<Icon name="chevronRight" :size="14" />
            </button>
          </div>
          <button class="btn btn--primary btn--sm" @click="close">完成（已选 {{ selectedIds.length }}）</button>
        </div>
      </aside>
    </template>
  </Teleport>
</template>

<style scoped>
.picker-drawer { z-index: 72; }
.picker-filters { padding: 14px 20px 0; display: flex; flex-direction: column; gap: 10px; }
.picker-search { position: relative; }
.picker-search__icon { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: var(--c-ink-3); }
.picker-search .input { padding-left: 38px; }
.picker-cats { display: flex; gap: 8px; flex-wrap: wrap; }
.cat-chip {
  border: var(--bw) solid var(--c-line); background: var(--c-surface); color: var(--c-ink-2);
  border-radius: var(--r-pill); padding: 4px 13px; font-size: var(--fs-xs); font-weight: 600; cursor: pointer;
  transition: all var(--dur-fast);
}
.cat-chip:hover { border-color: var(--c-brand); color: var(--c-brand); }
.cat-chip.is-active { background: var(--c-brand); border-color: var(--c-brand-deep); color: var(--c-on-brand); }
.picker-body { padding-top: 16px; }
.picker-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.picker-grid--formula, .picker-grid--food { grid-template-columns: 1fr; }
.picker-skeleton { border: var(--bw) solid var(--c-line); border-radius: var(--r-md); overflow: hidden; background: var(--c-surface); }
.picker-card {
  position: relative; text-align: left; width: 100%;
  display: flex; gap: 12px; padding: 0; overflow: hidden;
  background: var(--c-surface); border: var(--bw) solid var(--c-line); border-radius: var(--r-md);
  cursor: pointer; color: inherit;
  transition: border-color var(--dur-fast), box-shadow var(--dur-fast), transform var(--dur-fast);
}
.picker-card:hover { border-color: var(--c-brand); transform: translateY(-2px); box-shadow: var(--shadow-card); }
.picker-card.is-selected { border-color: var(--c-brand); box-shadow: 0 0 0 2px var(--c-brand-soft); }
.picker-check {
  position: absolute; top: 8px; right: 8px; z-index: 2;
  width: 22px; height: 22px; border-radius: 50%;
  display: grid; place-items: center;
  background: var(--c-surface); border: var(--bw) solid var(--c-line-strong); color: transparent;
}
.picker-card.is-selected .picker-check { background: var(--c-brand); border-color: var(--c-brand); color: var(--c-on-brand); }
.picker-herb__visual {
  flex: none; width: 84px; align-self: stretch;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
  background: linear-gradient(160deg, var(--c-brand-soft), var(--c-surface-2));
  border-right: var(--bw) solid var(--c-line);
}
.picker-herb__visual span { font-family: var(--font-serif); font-size: 38px; font-weight: 700; color: var(--c-brand); line-height: 1; }
.picker-herb__visual em { font-style: normal; font-size: 11px; color: var(--c-ink-3); }
.picker-card__body { padding: 12px 34px 12px 14px; min-width: 0; flex: 1; }
.picker-card__body h4 { margin: 0 0 4px; font-size: var(--fs-md); display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.picker-card__body h4 small { font-family: var(--font-sans); font-size: 11px; font-weight: 400; color: var(--c-ink-3); }
.picker-card__src { margin: 0 0 4px; font-size: var(--fs-xs); color: var(--c-ink-3); }
.picker-card__eff { margin: 0 0 4px; font-size: var(--fs-sm); font-weight: 600; color: var(--c-ink); }
.picker-card__meta { margin: 0; font-size: var(--fs-xs); color: var(--c-ink-3); line-height: 1.6; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.food-kind-tag { font-size: 11px; color: var(--c-brand); background: var(--c-brand-soft); border-radius: var(--r-pill); padding: 1px 9px; }
.picker-pager {
  flex: none; display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
  padding: 12px 20px; border-top: var(--bw) solid var(--c-line); background: var(--c-surface);
}
.pager-btns { display: flex; align-items: center; gap: 6px; }
.page-num {
  min-width: 30px; height: 30px; padding: 0 6px;
  border-radius: var(--r-xs); border: var(--bw) solid var(--c-line);
  background: var(--c-surface); color: var(--c-ink-2); font-size: var(--fs-xs); font-weight: 700; cursor: pointer;
}
.page-num.is-active { background: var(--c-brand); border-color: var(--c-brand-deep); color: var(--c-on-brand); }
@media (max-width: 760px) {
  .picker-grid { grid-template-columns: 1fr; }
  .picker-pager .muted { width: 100%; }
}
</style>
