<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import Icon from '../components/Icon.vue'
import { api } from '../api/client'
import { useToastStore } from '../stores/toast'

const toast = useToastStore()

const TABS = [
  { id: 'herb', name: '药材', icon: 'leaf', pageSize: 10, hint: '36 味药食同源药材' },
  { id: 'formula', name: '方剂', icon: 'book', pageSize: 6, hint: '14 首经典方剂' },
  { id: 'food', name: '食单', icon: 'layers', pageSize: 9, hint: '28 道节气食单' }
]

const type = ref('herb')
const items = ref([])
const total = ref(0)
const page = ref(1)
const totalPages = ref(1)
const loading = ref(false)
const q = ref('')
const category = ref('')
const categories = ref([])
const queryTime = ref(0)
let timer = null

const tab = computed(() => TABS.find((t) => t.id === type.value))
const pageNumbers = computed(() => {
  const max = totalPages.value
  const cur = page.value
  const set = new Set([1, max, cur - 1, cur, cur + 1])
  return [...set].filter((n) => n >= 1 && n <= max).sort((a, b) => a - b)
})

async function load() {
  loading.value = true
  const started = performance.now()
  try {
    const data = await api.materials({ type: type.value, page: page.value, pageSize: tab.value.pageSize, q: q.value.trim(), category: category.value })
    items.value = data.items
    total.value = data.total
    totalPages.value = data.totalPages
    categories.value = data.categories || []
    queryTime.value = Math.round(performance.now() - started)
  } catch (e) {
    toast.error(`素材分页拉取失败：${e.message}`)
  } finally {
    loading.value = false
  }
}

function switchType(t) { type.value = t; page.value = 1; category.value = ''; q.value = ''; load() }
function changePage(p) {
  if (p < 1 || p > totalPages.value || loading.value) return
  page.value = p; load()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
watch(q, () => { clearTimeout(timer); timer = setTimeout(() => { page.value = 1; load() }, 320) })
watch(category, () => { page.value = 1; load() })

onMounted(load)
</script>

<template>
  <div class="page library-page">
    <div class="view-head">
      <div>
        <h1>素材库</h1>
        <p>药材、方剂与节气食单均由本地模拟服务分页提供，编排工作台的素材选择器复用同一接口</p>
      </div>
      <div class="api-hint panel">
        <Icon name="cube" :size="16" />
        <code>GET /api/materials?type={{ type }}&page={{ page }}&pageSize={{ tab.pageSize }}</code>
        <span class="muted small" v-if="queryTime">· {{ queryTime }}ms</span>
      </div>
    </div>

    <div class="lib-toolbar panel">
      <div class="segmented lib-tabs">
        <button v-for="t in TABS" :key="t.id" :class="{ 'is-active': type === t.id }" @click="switchType(t.id)">
          <Icon :name="t.icon" :size="15" />{{ t.name }}
        </button>
      </div>
      <div class="lib-search">
        <Icon name="search" :size="16" class="lib-search__icon" />
        <input v-model="q" class="input" :placeholder="`搜索${tab.name}名称 / 拼音 / 功效…`" />
      </div>
    </div>

    <div class="lib-cats">
      <button class="cat-chip" :class="{ 'is-active': !category }" @click="category = ''">全部</button>
      <button v-for="c in categories" :key="c" class="cat-chip" :class="{ 'is-active': category === c }" @click="category = c">{{ c }}</button>
    </div>

    <div class="lib-meta row">
      <span class="muted small">共 {{ total }} 条 · 第 {{ page }} / {{ totalPages }} 页</span>
      <span v-if="loading" class="row muted small"><span class="spinner" style="width:13px;height:13px;border-width:2px"></span>正在分页拉取…</span>
    </div>

    <!-- 加载骨架 -->
    <div v-if="loading && !items.length" class="lib-grid" :class="`lib-grid--${type}`">
      <div v-for="n in tab.pageSize" :key="n" class="lib-skeleton panel">
        <div class="skeleton" style="height: 84px; border-radius: 14px 14px 0 0"></div>
        <div class="skeleton" style="height: 16px; margin: 14px 16px 8px; width: 55%"></div>
        <div class="skeleton" style="height: 12px; margin: 0 16px 8px; width: 92%"></div>
        <div class="skeleton" style="height: 12px; margin: 0 16px 18px; width: 72%"></div>
      </div>
    </div>

    <div v-else-if="items.length" class="lib-grid" :class="`lib-grid--${type}`">
      <!-- 药材 -->
      <article v-for="h in items" :key="h.id" class="lib-herb panel">
        <div class="lib-herb__visual">
          <span class="lib-herb__glyph">{{ h.name.slice(0, 1) }}</span>
          <span class="lib-herb__cat">{{ h.category }}</span>
        </div>
        <div class="lib-herb__body">
          <h3>{{ h.name }}<em>{{ h.pinyin }}</em></h3>
          <div class="lib-tags">
            <span class="lib-tag lib-tag--brand">{{ h.nature }}</span>
            <span class="lib-tag">{{ h.flavor }}</span>
            <span class="lib-tag">归 {{ h.meridian }}</span>
            <span class="lib-tag">{{ h.seasons.join(' / ') }}</span>
          </div>
          <p class="lib-eff">{{ h.efficacy }}</p>
          <p class="lib-desc">{{ h.desc }}</p>
          <p class="lib-caution">注意：{{ h.caution }}</p>
        </div>
      </article>

      <!-- 方剂 -->
      <article v-for="f in items" :key="f.id" class="lib-formula panel">
        <header>
          <div>
            <h3>{{ f.name }}<em>{{ f.pinyin }}</em></h3>
            <p class="lib-src">{{ f.source }} · {{ f.category }} · 宜 {{ f.seasons.join(' / ') }}</p>
          </div>
          <span class="lib-eff-badge">{{ f.efficacy }}</span>
        </header>
        <div class="lib-formula__cols">
          <div>
            <h4>组成</h4>
            <ul class="lib-compo">
              <li v-for="(c, i) in f.composition" :key="i">{{ c }}</li>
            </ul>
          </div>
          <div class="lib-formula__notes">
            <p><b>主治</b>{{ f.indication }}</p>
            <p><b>用法</b>{{ f.usage }}</p>
            <p class="lib-caution"><b>宜忌</b>{{ f.caution }}</p>
          </div>
        </div>
      </article>

      <!-- 食单 -->
      <article v-for="fd in items" :key="fd.id" class="lib-food panel">
        <span class="lib-food__kind">{{ fd.kind }}</span>
        <h3>{{ fd.name }}</h3>
        <p class="lib-food__ing">{{ fd.ingredients }}</p>
        <p class="lib-food__eff"><Icon name="leaf" :size="14" />{{ fd.effect }}</p>
        <p class="lib-food__season">适用季节：{{ fd.season }}</p>
      </article>
    </div>

    <div v-else class="empty-state panel">
      <Icon name="search" :size="40" />
      <p>没有匹配的素材</p>
    </div>

    <!-- 分页 -->
    <div v-if="totalPages > 1" class="lib-pager">
      <button class="btn btn--surface btn--sm" :disabled="page <= 1 || loading" @click="changePage(page - 1)">
        <Icon name="chevronLeft" :size="14" />上一页
      </button>
      <button v-for="n in pageNumbers" :key="n" class="page-num" :class="{ 'is-active': n === page }" @click="changePage(n)">{{ n }}</button>
      <button class="btn btn--surface btn--sm" :disabled="page >= totalPages || loading" @click="changePage(page + 1)">
        下一页<Icon name="chevronRight" :size="14" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.api-hint { display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; font-size: var(--fs-xs); color: var(--c-ink-2); }
.api-hint code { color: var(--c-brand); font-size: 12px; }
.lib-toolbar { display: flex; align-items: center; gap: 14px; padding: 12px 14px; flex-wrap: wrap; }
.lib-tabs { flex: none; }
.lib-search { position: relative; flex: 1; min-width: 240px; }
.lib-search__icon { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: var(--c-ink-3); }
.lib-search .input { padding-left: 38px; }
.lib-cats { display: flex; gap: 8px; flex-wrap: wrap; margin: 14px 0 10px; }
.cat-chip { border: var(--bw) solid var(--c-line); background: var(--c-surface); color: var(--c-ink-2); border-radius: var(--r-pill); padding: 5px 14px; font-size: var(--fs-xs); font-weight: 600; cursor: pointer; }
.cat-chip:hover { border-color: var(--c-brand); color: var(--c-brand); }
.cat-chip.is-active { background: var(--c-brand); border-color: var(--c-brand-deep); color: var(--c-on-brand); }
.lib-meta { margin-bottom: 12px; justify-content: space-between; }

.lib-grid { display: grid; gap: 14px; }
.lib-grid--herb { grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); }
.lib-grid--formula { grid-template-columns: 1fr; }
.lib-grid--food { grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); }
.lib-skeleton { overflow: hidden; }

.lib-herb { overflow: hidden; display: flex; flex-direction: column; }
.lib-herb__visual { position: relative; height: 96px; display: grid; place-items: center; background: linear-gradient(160deg, var(--c-brand-soft), var(--c-surface-2)); border-bottom: var(--bw) solid var(--c-line); }
.lib-herb__glyph { font-family: var(--font-serif); font-size: 48px; font-weight: 700; color: var(--c-brand); line-height: 1; }
.lib-herb__cat { position: absolute; top: 10px; left: 10px; font-size: 11px; padding: 2px 9px; border-radius: var(--r-pill); background: var(--c-surface); border: var(--bw) solid var(--c-line); color: var(--c-ink-2); }
.lib-herb__body { padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 8px; }
.lib-herb h3 { margin: 0; font-size: var(--fs-lg); display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.lib-herb h3 em { font-style: normal; font-family: var(--font-sans); font-size: var(--fs-xs); color: var(--c-ink-3); font-weight: 400; }
.lib-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.lib-tag { font-size: 11px; padding: 1px 8px; border-radius: var(--r-pill); border: var(--bw) solid var(--c-line); background: var(--c-surface-2); color: var(--c-ink-2); }
.lib-tag--brand { color: var(--c-brand); background: var(--c-brand-soft); border-color: color-mix(in srgb, var(--c-brand) 35%, var(--c-line)); font-weight: 700; }
.lib-eff { margin: 0; font-size: var(--fs-sm); font-weight: 700; }
.lib-desc { margin: 0; font-size: var(--fs-sm); line-height: 1.8; color: var(--c-ink-2); }
.lib-caution { margin: 0; font-size: var(--fs-xs); color: var(--c-ink-3); line-height: 1.7; border-top: 1px dashed var(--c-line); padding-top: 8px; }

.lib-formula { padding: 20px 22px; }
.lib-formula header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; padding-bottom: 14px; border-bottom: var(--bw) solid var(--c-line); margin-bottom: 14px; }
.lib-formula h3 { margin: 0; font-size: var(--fs-xl); display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.lib-formula h3 em { font-style: normal; font-size: var(--fs-sm); color: var(--c-ink-3); font-family: var(--font-sans); }
.lib-src { margin: 5px 0 0; font-size: var(--fs-sm); color: var(--c-ink-3); }
.lib-eff-badge { flex: none; font-size: var(--fs-sm); font-weight: 700; color: var(--c-brand); background: var(--c-brand-soft); border: var(--bw) solid color-mix(in srgb, var(--c-brand) 30%, var(--c-line)); border-radius: var(--r-pill); padding: 6px 14px; }
.lib-formula__cols { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 22px; }
.lib-formula h4 { margin: 0 0 10px; font-size: var(--fs-sm); letter-spacing: .2em; color: var(--c-brand-deep); }
.lib-compo { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 8px; }
.lib-compo li { font-size: var(--fs-sm); padding: 5px 12px; border-radius: var(--r-pill); background: var(--c-surface-2); border: var(--bw) solid var(--c-line); color: var(--c-ink-2); }
.lib-formula__notes p { margin: 0 0 10px; display: flex; gap: 10px; font-size: var(--fs-sm); line-height: 1.9; color: var(--c-ink-2); }
.lib-formula__notes b { flex: none; width: 40px; color: var(--c-brand); }
.lib-formula__notes .lib-caution { background: var(--c-surface-2); border-left: 3px solid var(--c-danger); border-radius: 0 var(--r-xs) var(--r-xs) 0; padding: 10px 14px; }
.lib-formula__notes .lib-caution b { color: var(--c-danger); }

.lib-food { padding: 18px; display: flex; flex-direction: column; gap: 8px; }
.lib-food__kind { align-self: flex-start; font-size: 11px; color: var(--c-brand); background: var(--c-brand-soft); border-radius: var(--r-pill); padding: 2px 10px; letter-spacing: .1em; }
.lib-food h3 { margin: 0; font-size: var(--fs-lg); }
.lib-food__ing { margin: 0; font-size: var(--fs-sm); color: var(--c-ink-3); }
.lib-food__eff { margin: 0; display: flex; align-items: center; gap: 6px; font-size: var(--fs-sm); font-weight: 700; color: var(--c-brand-deep); }
.lib-food__season { margin: auto 0 0; font-size: var(--fs-xs); color: var(--c-ink-3); }

.lib-pager { display: flex; align-items: center; justify-content: center; gap: 8px; margin-top: 26px; flex-wrap: wrap; }
.page-num { min-width: 32px; height: 32px; padding: 0 8px; border-radius: var(--r-xs); border: var(--bw) solid var(--c-line); background: var(--c-surface); color: var(--c-ink-2); font-size: var(--fs-xs); font-weight: 700; cursor: pointer; }
.page-num.is-active { background: var(--c-brand); border-color: var(--c-brand-deep); color: var(--c-on-brand); }

@media (max-width: 900px) {
  .lib-formula__cols { grid-template-columns: 1fr; }
}
</style>
