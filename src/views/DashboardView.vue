<script setup>
import { ref, computed, onMounted } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import Icon from '../components/Icon.vue'
import { api } from '../api/client'
import { useWorkflowStore } from '../stores/workflow'
import { useToastStore } from '../stores/toast'
import { getCurrentTermId } from '../utils/term'

const wf = useWorkflowStore()
const toast = useToastStore()
const router = useRouter()

const terms = ref([])
const materialCounts = ref({ herb: 0, formula: 0, food: 0 })
const resetting = ref(false)

const currentId = getCurrentTermId()
const currentTerm = computed(() => terms.value.find((t) => t.id === currentId))
const statusMap = computed(() => Object.fromEntries(wf.packageList.map((p) => [p.termId, p])))
const counts = computed(() => ({
  pending: wf.packageList.filter((p) => p.status === 'pending').length,
  returned: wf.packageList.filter((p) => p.status === 'returned').length,
  published: wf.packageList.filter((p) => p.status === 'published').length
}))

const seasonColor = { 春: '#4C7A57', 夏: '#B23A30', 秋: '#B07A2B', 冬: '#34507A' }

const steps = [
  { no: '01', icon: 'calendar', title: '选当期节气', desc: '按二十四节气确定主题，系统生成六区块默认编排', to: '/editor', cta: '去选题' },
  { no: '02', icon: 'layers', title: '拼素材排区块', desc: '从药材 / 方剂分页素材库挑条目，调顺序、密度与显隐，三断点实时预览', to: '/editor', cta: '开始编排' },
  { no: '03', icon: 'chat', title: '提交与审核批注', desc: '提交进入待审核；审核人按区块留批注并可退回，编辑定位修改后重提', to: '/review', cta: '进入审核台' },
  { no: '04', icon: 'cube', title: '发布生成产物', desc: '审核通过即生成静态内容页与小程序结构化数据包（顺序 / 卡片 / 主题）', to: '/review', cta: '查看发布' }
]

onMounted(async () => {
  await wf.fetchPackages()
  try {
    const [t, h, f, fd] = await Promise.all([
      api.terms(),
      api.materials({ type: 'herb', page: 1, pageSize: 1 }),
      api.materials({ type: 'formula', page: 1, pageSize: 1 }),
      api.materials({ type: 'food', page: 1, pageSize: 1 })
    ])
    terms.value = t.terms
    materialCounts.value = { herb: h.total, formula: f.total, food: fd.total }
  } catch (e) {
    toast.error(`基础数据加载失败：${e.message}（请确认模拟接口已随 dev 服务启动）`)
  }
})

async function resetDemo() {
  if (!window.confirm('确定重置演示数据？将清空所有编排、批注与发布产物，并恢复内置示例。')) return
  resetting.value = true
  try {
    await wf.resetDemo()
    toast.success('演示数据已重置：含待审核的「冬至」与已发布的「秋分」示例')
  } finally { resetting.value = false }
}

function openTerm(id) { router.push(`/editor/${id}`) }

function termCardClass(t) {
  const st = statusMap.value[t.id]?.status || 'none'
  return { 'is-current': t.id === currentId, [`is-${st}`]: true }
}
</script>

<template>
  <div class="page dashboard">
    <!-- 当期节气主卡 -->
    <section class="hero panel" v-if="currentTerm">
      <div class="hero__bg" aria-hidden="true">
        <span class="hero__big-char">{{ currentTerm.name.slice(0, 1) }}</span>
      </div>
      <div class="hero__content">
        <p class="hero__kicker"><Icon name="calendar" :size="15" /> 今日所处节气 · 第 {{ currentTerm.index }} 候 · {{ currentTerm.season }}季 · {{ currentTerm.range }}</p>
        <h1 class="hero__title">{{ currentTerm.name }}<span class="hero__theme">{{ currentTerm.theme }}</span></h1>
        <p class="hero__lead">{{ currentTerm.lead }}</p>
        <div class="hero__actions">
          <RouterLink class="btn btn--primary" :to="`/editor/${currentTerm.id}`">
            <Icon name="edit" :size="16" />编排「{{ currentTerm.name }}」当期内容
          </RouterLink>
          <RouterLink class="btn btn--surface" to="/review">
            <Icon name="chat" :size="16" />审核台
            <span v-if="counts.pending" class="btn-count">{{ counts.pending }}</span>
          </RouterLink>
          <RouterLink class="btn btn--ghost" to="/library"><Icon name="book" :size="16" />浏览素材库</RouterLink>
        </div>
      </div>
      <div class="hero__seal" aria-hidden="true">
        <span>节气</span><span>养生</span>
      </div>
    </section>

    <!-- 统计 -->
    <section class="stat-row">
      <div class="stat-card panel"><Icon name="calendar" :size="20" /><div><strong>24</strong><span>二十四节气主题</span></div></div>
      <div class="stat-card panel"><Icon name="leaf" :size="20" /><div><strong>{{ materialCounts.herb }}</strong><span>药材素材</span></div></div>
      <div class="stat-card panel"><Icon name="book" :size="20" /><div><strong>{{ materialCounts.formula }}</strong><span>经典方剂</span></div></div>
      <div class="stat-card panel"><Icon name="layers" :size="20" /><div><strong>{{ materialCounts.food }}</strong><span>节气食单</span></div></div>
      <div class="stat-card panel stat-card--warn"><Icon name="clock" :size="20" /><div><strong>{{ counts.pending }}</strong><span>待审核内容</span></div></div>
      <div class="stat-card panel stat-card--ok"><Icon name="checkCircle" :size="20" /><div><strong>{{ counts.published }}</strong><span>已发布内容</span></div></div>
    </section>

    <!-- 流程指引 -->
    <section class="flow-section">
      <div class="section-head">
        <h2>编排到发布 · 四步闭环</h2>
        <p>编辑与审核人分工协作，批注精确到区块，发布即产出双端产物</p>
      </div>
      <div class="flow-grid">
        <RouterLink v-for="s in steps" :key="s.no" :to="s.to" class="flow-card panel">
          <span class="flow-card__no">{{ s.no }}</span>
          <span class="flow-card__icon"><Icon :name="s.icon" :size="22" /></span>
          <h3>{{ s.title }}</h3>
          <p>{{ s.desc }}</p>
          <span class="flow-card__cta">{{ s.cta }}<Icon name="arrowRight" :size="14" /></span>
        </RouterLink>
      </div>
    </section>

    <!-- 二十四节气网格 -->
    <section class="term-section">
      <div class="section-head">
        <h2>二十四节气选题</h2>
        <p>点击任意节气进入编排；圆点 / 徽章表示该节气内容的工作流状态</p>
        <button class="btn btn--ghost btn--sm" style="margin-left: auto" :disabled="resetting" @click="resetDemo">
          <Icon name="reset" :size="14" />{{ resetting ? '重置中…' : '重置演示数据' }}
        </button>
      </div>
      <div class="term-grid">
        <button v-for="t in terms" :key="t.id" class="term-card panel"
          :class="termCardClass(t)"
          @click="openTerm(t.id)">
          <div class="term-card__top">
            <span class="term-card__season" :style="{ color: seasonColor[t.season], borderColor: seasonColor[t.season] }">{{ t.season }}</span>
            <span v-if="t.id === currentId" class="term-card__now">当期</span>
            <span v-else-if="statusMap[t.id]" class="status-badge" :class="`status--${statusMap[t.id].status}`">
              {{ { draft: '草稿', pending: '待审', returned: '退回', published: '已发' }[statusMap[t.id].status] }}
            </span>
          </div>
          <h3 class="term-card__name">{{ t.name }}</h3>
          <p class="term-card__pinyin">{{ t.pinyin }} · {{ t.range }}</p>
          <p class="term-card__theme">{{ t.theme }}</p>
          <div class="term-card__foot">
            <span>{{ statusMap[t.id] ? `第 ${statusMap[t.id].round} 轮` : '尚未创建编排' }}</span>
            <Icon name="arrowRight" :size="15" />
          </div>
        </button>
      </div>
    </section>

    <footer class="dashboard-foot">
      <p>本系统为宣教内容编排演示：接口层由本地模拟服务提供（素材分页、保存、提交、批注、退回、发布均走 <code>/api</code>）。</p>
      <p>养生内容依据传统中医理论辑录，仅供中医馆与博物馆宣教参考，不构成诊疗建议。</p>
    </footer>
  </div>
</template>

<style scoped>
.dashboard { display: flex; flex-direction: column; gap: 26px; }

.hero { position: relative; overflow: hidden; padding: 34px 38px; display: flex; gap: 24px; align-items: center; background: linear-gradient(135deg, var(--c-surface), var(--c-surface-2)); }
.hero__bg { position: absolute; right: 120px; top: -30px; pointer-events: none; opacity: .08; }
.hero__big-char { font-family: var(--font-serif); font-size: 260px; font-weight: 800; color: var(--c-brand); line-height: 1; }
.hero__content { position: relative; z-index: 1; max-width: 760px; }
.hero__kicker { display: inline-flex; align-items: center; gap: 8px; margin: 0 0 12px; font-size: var(--fs-sm); color: var(--c-ink-2); letter-spacing: .12em; }
.hero__title { margin: 0 0 12px; font-size: clamp(34px, 4vw, 52px); letter-spacing: .14em; display: flex; align-items: baseline; gap: 18px; flex-wrap: wrap; }
.hero__theme { font-size: var(--fs-lg); color: var(--c-brand); font-weight: 600; letter-spacing: .2em; }
.hero__lead { margin: 0 0 22px; font-family: var(--font-serif); font-size: var(--fs-md); line-height: 2; color: var(--c-ink-2); max-width: 680px; }
.hero__actions { display: flex; gap: 12px; flex-wrap: wrap; }
.btn-count { min-width: 18px; height: 18px; padding: 0 5px; border-radius: var(--r-pill); background: var(--c-brand); color: var(--c-on-brand); font-size: 11px; font-weight: 700; display: inline-grid; place-items: center; }
.hero__seal {
  position: relative; z-index: 1; margin-left: auto; flex: none;
  width: 96px; height: 96px; border: 3px solid var(--c-brand); border-radius: 12px;
  display: grid; grid-template-rows: 1fr 1fr; place-items: center;
  color: var(--c-brand); font-family: var(--font-serif); font-weight: 800; font-size: 26px; letter-spacing: .1em;
  transform: rotate(6deg); opacity: .9;
}
.hero__seal span { line-height: 1; }

.stat-row { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px; }
.stat-card { display: flex; align-items: center; gap: 12px; padding: 16px; }
.stat-card .icon { color: var(--c-brand); }
.stat-card--warn .icon { color: var(--c-warning); }
.stat-card--ok .icon { color: var(--c-success); }
.stat-card strong { display: block; font-family: var(--font-serif); font-size: 26px; line-height: 1.1; }
.stat-card span { font-size: var(--fs-xs); color: var(--c-ink-3); }

.section-head { display: flex; align-items: baseline; gap: 14px; flex-wrap: wrap; margin-bottom: 16px; }
.section-head h2 { margin: 0; font-size: var(--fs-xl); letter-spacing: .1em; }
.section-head p { margin: 0; font-size: var(--fs-sm); color: var(--c-ink-3); }

.flow-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
.flow-card { position: relative; padding: 22px 20px; display: flex; flex-direction: column; gap: 8px; color: inherit; transition: transform .2s var(--ease-out), border-color .2s, box-shadow .2s; }
.flow-card:hover { transform: translateY(-4px); border-color: var(--c-brand); box-shadow: var(--shadow-pop); }
.flow-card__no { position: absolute; top: 12px; right: 16px; font-family: var(--font-serif); font-size: 30px; font-weight: 800; color: var(--c-line-strong); }
.flow-card__icon { width: 46px; height: 46px; border-radius: var(--r-md); display: grid; place-items: center; background: var(--c-brand-soft); color: var(--c-brand); margin-bottom: 4px; }
.flow-card h3 { margin: 0; font-size: var(--fs-lg); letter-spacing: .06em; }
.flow-card p { margin: 0; font-size: var(--fs-sm); line-height: 1.8; color: var(--c-ink-2); flex: 1; }
.flow-card__cta { display: inline-flex; align-items: center; gap: 6px; color: var(--c-brand); font-size: var(--fs-sm); font-weight: 700; }

.term-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px; }
.term-card { text-align: left; padding: 14px; cursor: pointer; color: inherit; display: flex; flex-direction: column; gap: 5px; transition: transform .18s var(--ease-out), border-color .18s, box-shadow .18s; }
.term-card:hover { transform: translateY(-3px); border-color: var(--c-brand); box-shadow: var(--shadow-card); }
.term-card.is-current { border-color: var(--c-brand); box-shadow: 0 0 0 2px var(--c-brand-soft); }
.term-card__top { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-height: 22px; }
.term-card__season { font-size: 11px; font-weight: 800; border: 1px solid; border-radius: var(--r-pill); padding: 1px 8px; }
.term-card__now { font-size: 10px; font-weight: 800; color: var(--c-on-brand); background: var(--c-brand); border-radius: var(--r-pill); padding: 1px 8px; }
.term-card__top .status-badge { font-size: 10px; padding: 1px 8px; }
.term-card__top .status-badge::before { display: none; }
.term-card__name { margin: 4px 0 0; font-size: 22px; letter-spacing: .12em; }
.term-card__pinyin { margin: 0; font-size: 11px; color: var(--c-ink-3); }
.term-card__theme { margin: 2px 0 6px; font-size: 12px; color: var(--c-ink-2); line-height: 1.5; min-height: 36px; }
.term-card__foot { margin-top: auto; display: flex; align-items: center; justify-content: space-between; font-size: 11px; color: var(--c-ink-3); border-top: 1px dashed var(--c-line); padding-top: 8px; }
.term-card__foot .icon { color: var(--c-brand); }

.dashboard-foot { text-align: center; color: var(--c-ink-3); font-size: var(--fs-xs); line-height: 2; padding-top: 10px; }
.dashboard-foot code { background: var(--c-surface-2); border: 1px solid var(--c-line); border-radius: 4px; padding: 1px 6px; }

@media (max-width: 1280px) {
  .stat-row { grid-template-columns: repeat(3, 1fr); }
  .term-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .flow-grid { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 760px) {
  .hero { padding: 24px 20px; }
  .hero__seal { display: none; }
  .hero__bg { right: -40px; }
  .hero__big-char { font-size: 180px; }
  .stat-row { grid-template-columns: repeat(2, 1fr); }
  .term-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .flow-grid { grid-template-columns: 1fr; }
}
</style>
