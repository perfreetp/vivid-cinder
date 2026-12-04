<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { useRoute, useRouter, RouterLink } from 'vue-router'
import Icon from '../components/Icon.vue'
import TermPicker from '../components/TermPicker.vue'
import BlockEditorCard from '../components/editor/BlockEditorCard.vue'
import PreviewPane from '../components/preview/PreviewPane.vue'
import MaterialPicker from '../components/MaterialPicker.vue'
import CommentsDrawer from '../components/CommentsDrawer.vue'
import { useWorkflowStore } from '../stores/workflow'
import { useRoleStore } from '../stores/role'
import { useToastStore } from '../stores/toast'
import { getCurrentTermId, formatTime } from '../utils/term'

const route = useRoute()
const router = useRouter()
const wf = useWorkflowStore()
const roleStore = useRoleStore()
const toast = useToastStore()

const blockPanelRef = ref(null)
const submitting = ref(false)

const termId = computed(() => route.params.termId || '')
const pkg = computed(() => wf.pkg)
const locked = computed(() => ['pending', 'published'].includes(pkg.value?.status))
const unresolvedCount = computed(() => wf.comments.filter((c) => !c.resolved).length)

const STATUS_TEXT = { draft: '草稿', pending: '待审核', returned: '已退回', approved: '审核通过', published: '已发布' }

async function load() {
  if (!route.params.termId) {
    router.replace(`/editor/${getCurrentTermId()}`)
    return
  }
  await wf.openTerm(route.params.termId)
}

onMounted(async () => {
  await wf.fetchPackages()
  await load()
})
watch(() => route.params.termId, (id, old) => { if (id && id !== old) load() })

// 直接在表单中修改区块数据时，防抖自动保存（结构操作已在 store 内触发保存）
watch(() => wf.pkg?.blocks, () => {
  if (wf.pkg && !['pending', 'published'].includes(wf.pkg.status)) {
    // 刚切换节气、服务端数据刚载入时不触发回存
    if (Date.now() - (wf.loadedAt || 0) < 1200) return
    wf.scheduleSave()
  }
}, { deep: true })

function onTermSelect(id) { router.push(`/editor/${id}`) }

function openComments(blockId = null) {
  wf.commentFilterBlock = blockId
  wf.commentDrawerOpen = true
}

function onPreviewPin(blockId) {
  // 预览区的批注按钮：编辑视角下打开批注抽屉并筛选该区块
  openComments(blockId)
}

async function locateBlock(blockId) {
  wf.locateBlock(blockId)
  await nextTick()
  const card = blockPanelRef.value?.querySelector(`.block-edit-card[data-block-id="${blockId}"]`)
  card?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  const previewBlock = document.querySelector(`.preview-col .cp-block[data-block-id="${blockId}"]`)
  previewBlock?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

async function onSubmit() {
  if (!pkg.value) return
  submitting.value = true
  try {
    await wf.submit()
    toast.success('已进入待审核状态，可切换到「审核人」视角处理')
  } catch { /* store 已提示 */ } finally {
    submitting.value = false
  }
}

async function openStatic() {
  if (pkg.value?.artifacts?.htmlUrl) {
    window.open(pkg.value.artifacts.htmlUrl, '_blank')
  } else {
    toast.warning('尚未发布，暂无静态预览；审核通过并发布后生成')
  }
}

function downloadPacket() {
  if (!pkg.value?.artifacts?.dataUrl) { toast.warning('尚未发布，暂无数据包'); return }
  const a = document.createElement('a')
  a.href = pkg.value.artifacts.dataUrl
  a.download = `package-${pkg.value.termId}.json`
  document.body.appendChild(a); a.click(); a.remove()
}
</script>

<template>
  <div class="editor-page">
    <!-- 顶部工具条 -->
    <div class="editor-topbar panel">
      <TermPicker :model-value="termId" @select="onTermSelect" />
      <div class="editor-topbar__meta">
        <span v-if="pkg" class="status-badge"
          :class="[`status--${pkg.status}`, { 'is-pulsing': pkg.status === 'pending' }]">{{ STATUS_TEXT[pkg.status] }}</span>
        <span class="save-state" :class="{ 'is-error': wf.saveError }">
          <span v-if="wf.saving" class="spinner" style="width:13px;height:13px;border-width:2px"></span>
          <Icon v-else-if="wf.saveError" name="x" :size="14" />
          <Icon v-else name="checkCircle" :size="14" />
          {{ wf.saving ? '保存中…' : wf.saveError ? '保存失败' : wf.lastSavedAt ? `已自动保存 ${formatTime(wf.lastSavedAt)}` : '编辑后自动保存' }}
        </span>
      </div>
      <div class="editor-topbar__actions">
        <button class="btn btn--surface" @click="openComments()">
          <Icon name="chat" :size="15" />批注
          <span v-if="unresolvedCount" class="btn-count">{{ unresolvedCount }}</span>
        </button>
        <RouterLink v-if="pkg?.status === 'published'" class="btn btn--ghost" :to="`/published/${pkg.termId}`">
          <Icon name="external" :size="15" />发布页
        </RouterLink>
        <button v-if="pkg?.status === 'published'" class="btn btn--surface" @click="openStatic">
          <Icon name="file" :size="15" />静态预览
        </button>
        <button v-if="pkg?.status === 'published'" class="btn btn--surface" @click="downloadPacket">
          <Icon name="download" :size="15" />数据包
        </button>
        <button v-if="pkg && ['draft', 'returned'].includes(pkg.status)" class="btn btn--primary"
          :disabled="submitting || wf.saving" @click="onSubmit">
          <span v-if="submitting" class="spinner" style="border-top-color: var(--c-on-brand)"></span>
          <Icon v-else name="send" :size="15" />
          {{ pkg.status === 'returned' ? '按批注改完 · 重新提交' : '提交审核' }}
        </button>
        <span v-else-if="pkg?.status === 'pending'" class="locked-hint"><Icon name="lock" :size="14" />审核中，内容已锁定</span>
      </div>
    </div>

    <!-- 流程状态条 -->
    <div v-if="pkg?.status === 'returned'" class="flow-banner flow-banner--returned">
      <Icon name="flag" :size="18" />
      <div>
        <strong>审核退回：</strong>审核人留下了区块批注，请点击「定位」逐条修改对应区块，处理完成后重新提交。
        <button class="banner-link" @click="openComments()">查看 {{ unresolvedCount || wf.comments.length }} 条批注 →</button>
      </div>
    </div>
    <div v-else-if="pkg?.status === 'pending'" class="flow-banner flow-banner--pending">
      <Icon name="clock" :size="18" />
      <div>
        <strong>待审核：</strong>内容已提交（第 {{ pkg.round }} 轮）。切换右上角角色为「审核人」，即可在审核台按区块留批注、退回或发布。
        <RouterLink class="banner-link" :to="`/review/${pkg.termId}`">前往审核台 →</RouterLink>
      </div>
    </div>
    <div v-else-if="pkg?.status === 'published'" class="flow-banner flow-banner--published">
      <Icon name="checkCircle" :size="18" />
      <div>
        <strong>已发布：</strong>已生成当期静态内容页与小程序结构化数据包（含区块顺序、卡片数据、主题配置）。
        <button class="banner-link" @click="openStatic">打开静态预览 →</button>
        <button class="banner-link" @click="downloadPacket">下载 package.json →</button>
      </div>
    </div>

    <!-- 主工作区：左编排 / 右预览 -->
    <div class="editor-layout">
      <aside ref="blockPanelRef" class="block-panel">
        <div class="block-panel__head">
          <h2>区块编排</h2>
          <span>六个区块 · 上下调序 · 密度三档 · 显隐开关</span>
        </div>
        <div v-if="wf.loadingCurrent" class="block-panel__loading">
          <div class="skeleton" v-for="n in 6" :key="n" style="height: 150px; border-radius: 14px; margin-bottom: 12px"></div>
        </div>
        <BlockEditorCard
          v-for="(b, i) in pkg?.blocks || []"
          :key="b.id"
          :block="b"
          :index="i"
          :total="pkg.blocks.length"
          :comment-count="wf.commentCountByBlock[b.id] || 0"
          :highlighted="wf.highlightBlockId === b.id"
          :locked="locked"
          @open-comments="openComments"
        />
      </aside>

      <main class="preview-col">
        <PreviewPane builder :persist-theme="true" @pin-click="onPreviewPin" />
      </main>
    </div>

    <CommentsDrawer @locate="locateBlock" />
    <MaterialPicker />
  </div>
</template>

<style scoped>
.editor-page {
  height: calc(100vh - 64px);
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px clamp(12px, 2vw, 22px) 16px;
  max-width: 1680px;
  margin: 0 auto;
  width: 100%;
}
.editor-topbar {
  flex: none;
  display: flex; align-items: center; gap: 14px; flex-wrap: wrap;
  padding: 10px 14px;
  border-radius: var(--r-lg);
}
.editor-topbar__meta { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.save-state { display: inline-flex; align-items: center; gap: 6px; font-size: var(--fs-xs); color: var(--c-ink-3); }
.save-state.is-error { color: var(--c-danger); }
.editor-topbar__actions { margin-left: auto; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.btn-count {
  min-width: 18px; height: 18px; padding: 0 5px; border-radius: var(--r-pill);
  background: var(--c-brand); color: var(--c-on-brand); font-size: 11px; font-weight: 700;
  display: inline-grid; place-items: center;
}
.locked-hint { display: inline-flex; align-items: center; gap: 6px; font-size: var(--fs-xs); color: var(--c-ink-3); font-weight: 700; }

.flow-banner {
  flex: none; display: flex; align-items: center; gap: 12px;
  padding: 10px 16px; border-radius: var(--r-md); font-size: var(--fs-sm); line-height: 1.7;
  border: var(--bw) solid;
}
.flow-banner--returned { background: color-mix(in srgb, var(--c-danger) 9%, var(--c-surface)); border-color: color-mix(in srgb, var(--c-danger) 35%, var(--c-line)); color: var(--c-ink); }
.flow-banner--pending { background: color-mix(in srgb, var(--c-warning) 10%, var(--c-surface)); border-color: color-mix(in srgb, var(--c-warning) 35%, var(--c-line)); }
.flow-banner--published { background: color-mix(in srgb, var(--c-success) 10%, var(--c-surface)); border-color: color-mix(in srgb, var(--c-success) 35%, var(--c-line)); }
.banner-link {
  background: none; border: none; padding: 0; margin-left: 10px;
  color: var(--c-brand); font-weight: 700; font-size: var(--fs-sm); cursor: pointer; text-decoration: underline; text-underline-offset: 3px;
}

.editor-layout { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(380px, 470px) minmax(0, 1fr); gap: 14px; }
.block-panel { overflow-y: auto; padding-right: 4px; display: flex; flex-direction: column; gap: 12px; min-height: 0; }
.block-panel__head { position: sticky; top: 0; z-index: 4; display: flex; align-items: baseline; gap: 10px; padding: 4px 2px 8px; background: var(--c-bg); }
.block-panel__head h2 { margin: 0; font-size: var(--fs-lg); letter-spacing: .1em; }
.block-panel__head span { font-size: var(--fs-xs); color: var(--c-ink-3); }
.block-panel__loading { display: flex; flex-direction: column; }
.preview-col { min-height: 0; min-width: 0; }

@media (max-width: 1180px) {
  .editor-page { height: auto; }
  .editor-layout { grid-template-columns: minmax(0, 1fr); }
  .block-panel { overflow: visible; }
  .preview-col { height: 900px; }
}
@media (max-width: 640px) {
  .editor-topbar__actions { margin-left: 0; width: 100%; }
  .preview-col { height: 760px; }
  .term-picker { width: 100%; }
}
</style>
