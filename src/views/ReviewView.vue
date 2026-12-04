<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { useRoute, useRouter, RouterLink } from 'vue-router'
import Icon from '../components/Icon.vue'
import PreviewPane from '../components/preview/PreviewPane.vue'
import { useWorkflowStore } from '../stores/workflow'
import { useToastStore } from '../stores/toast'
import { formatTime } from '../utils/term'

const route = useRoute()
const router = useRouter()
const wf = useWorkflowStore()
const toast = useToastStore()

const BLOCK_NAMES = { title: '标题区', intro: '导语', herbs: '药材卡片区', formula: '方剂说明', lifestyle: '起居宜忌', food: '节气食单' }
const STATUS_TEXT = { draft: '草稿', pending: '待审核', returned: '已退回', approved: '审核通过', published: '已发布' }

const activeBlockId = ref('blk-herbs')
const commentText = ref('')
const sendingComment = ref(false)
const showReturnModal = ref(false)
const returnNote = ref('')
const returning = ref(false)
const publishing = ref(false)
const showPublishModal = ref(false)
const commentFilter = ref(null) // null = 全部

const pkg = computed(() => wf.pkg)
const queue = computed(() => wf.packageList)
const pendingQueue = computed(() => queue.value.filter((p) => p.status === 'pending'))
const activeBlock = computed(() => pkg.value?.blocks?.find((b) => b.id === activeBlockId.value))
const activeBlockName = computed(() => BLOCK_NAMES[activeBlock.value?.type] || '区块')

const commentsForView = computed(() => {
  const list = [...wf.comments].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
  return commentFilter.value ? list.filter((c) => c.blockId === commentFilter.value) : list
})
const activeCommentCount = computed(() => wf.comments.filter((c) => c.blockId === activeBlockId.value).length)

async function loadRoute() {
  if (!route.params.termId) {
    await wf.fetchPackages()
    const first = pendingQueue.value[0] || queue.value[0]
    if (first) router.replace(`/review/${first.termId}`)
    return
  }
  commentFilter.value = null
  await wf.openTerm(route.params.termId)
  const blocks = pkg.value?.blocks || []
  if (blocks.length && !blocks.some((b) => b.id === activeBlockId.value)) activeBlockId.value = blocks[2]?.id || blocks[0].id
}

onMounted(async () => { await wf.fetchPackages(); await loadRoute() })
watch(() => route.params.termId, (id, old) => { if (id && id !== old) loadRoute() })

function selectBlock(id) {
  activeBlockId.value = id
  commentFilter.value = id
}

function onPreviewPin(blockId) {
  selectBlock(blockId)
  nextTick(() => document.querySelector('.review-panel')?.scrollTo({ top: 0, behavior: 'smooth' }))
}

async function submitComment() {
  const text = commentText.value.trim()
  if (!text) { toast.warning('请填写批注内容'); return }
  if (pkg.value?.status !== 'pending') { toast.warning('该内容不在待审核状态'); return }
  sendingComment.value = true
  try {
    await wf.addComment(activeBlockId.value, text)
    commentText.value = ''
    commentFilter.value = activeBlockId.value
    toast.success(`已在「${activeBlockName.value}」留下批注`)
  } catch { /* store 已提示 */ } finally { sendingComment.value = false }
}

function locateComment(blockId) {
  wf.locateBlock(blockId)
  const el = document.querySelector(`.review-preview .cp-block[data-block-id="${blockId}"]`)
  el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

function openReturnModal() { returnNote.value = ''; showReturnModal.value = true }

async function confirmReturn() {
  returning.value = true
  try {
    await wf.returnPackage({ note: returnNote.value.trim() || `已就 ${wf.comments.length} 条区块批注退回，请编辑逐条修改` })
    showReturnModal.value = false
    toast.success('已退回编辑，编辑侧可看到全部批注与定位')
  } catch { /* */ } finally { returning.value = false }
}

async function confirmPublish() {
  publishing.value = true
  try {
    await wf.publish()
    showPublishModal.value = true
  } catch { /* */ } finally { publishing.value = false }
}

function openArtifact(url) { if (url) window.open(url, '_blank') }
function downloadData() {
  const url = wf.publishResult?.dataUrl || pkg.value?.artifacts?.dataUrl
  if (!url) return
  const a = document.createElement('a')
  a.href = url; a.download = `package-${pkg.value?.termId}.json`
  document.body.appendChild(a); a.click(); a.remove()
}
</script>

<template>
  <div class="review-page">
    <!-- 左侧审核队列 -->
    <aside class="review-queue panel">
      <div class="review-queue__head">
        <h2><Icon name="chat" :size="17" />审核队列</h2>
        <RouterLink to="/" class="queue-back">返回总览</RouterLink>
      </div>
      <div class="review-queue__list">
        <RouterLink v-for="p in queue" :key="p.id" :to="`/review/${p.termId}`"
          class="queue-item" :class="{ 'is-active': p.termId === route.params.termId }">
          <div class="queue-item__top">
            <span class="queue-item__term">{{ p.termName }}</span>
            <span class="status-badge" :class="`status--${p.status}`">{{ STATUS_TEXT[p.status] }}</span>
          </div>
          <p class="queue-item__meta">第 {{ p.termIndex }} 节气 · {{ p.season }}季 · 第 {{ p.round }} 轮</p>
          <div class="queue-item__foot">
            <span v-if="p.commentCount" class="queue-comments"><Icon name="chat" :size="12" />{{ p.commentCount }} 条未处理批注</span>
            <span v-else class="muted small">无批注</span>
            <Icon name="chevronRight" :size="15" />
          </div>
        </RouterLink>
        <div v-if="!queue.length" class="empty-state"><Icon name="clock" :size="32" /><p>暂无内容包</p></div>
      </div>
    </aside>

    <!-- 中间预览 -->
    <section class="review-main">
      <div class="review-actionbar panel">
        <div class="review-actionbar__title">
          <h1>{{ pkg ? `${pkg.termName} · 内容审核` : '审核台' }}</h1>
          <div class="row-wrap" v-if="pkg">
            <span class="status-badge" :class="[`status--${pkg.status}`, { 'is-pulsing': pkg.status === 'pending' }]">{{ STATUS_TEXT[pkg.status] }}</span>
            <span class="muted small">编辑：{{ pkg.editor }} · 审核：{{ pkg.reviewer }}</span>
          </div>
        </div>
        <div class="review-actionbar__btns" v-if="pkg">
          <button class="btn btn--danger-soft" :disabled="pkg.status !== 'pending'" @click="openReturnModal">
            <Icon name="flag" :size="15" />退回修改
          </button>
          <button class="btn btn--success" :disabled="pkg.status !== 'pending' || publishing" @click="confirmPublish">
            <span v-if="publishing" class="spinner" style="border-top-color:#fff"></span>
            <Icon v-else name="checkCircle" :size="16" />审核通过并发布
          </button>
        </div>
      </div>

      <div class="review-preview">
        <PreviewPane :builder="false" :show-pins="true" :persist-theme="false" @pin-click="onPreviewPin" />
      </div>

      <div v-if="pkg?.status === 'returned'" class="review-state-banner review-state--returned">
        <Icon name="flag" :size="16" />该内容已退回编辑，等待编辑按批注修改后重新提交。
        <RouterLink class="banner-link" :to="`/editor/${pkg.termId}`">去编辑台处理 →</RouterLink>
      </div>
      <div v-else-if="pkg?.status === 'published'" class="review-state-banner review-state--published">
        <Icon name="checkCircle" :size="16" />该内容已发布，产物已生成。
        <button class="banner-link" @click="showPublishModal = true">查看发布产物 →</button>
      </div>
    </section>

    <!-- 右侧批注面板 -->
    <aside class="review-panel panel">
      <div class="review-panel__head">
        <h2>区块批注</h2>
        <span class="muted small">点击预览区块上的「加批注」可快速定位</span>
      </div>

      <div class="block-outline">
        <button v-for="b in pkg?.blocks || []" :key="b.id" class="outline-item"
          :class="{ 'is-active': activeBlockId === b.id }" @click="selectBlock(b.id)">
          <span class="outline-item__name">{{ BLOCK_NAMES[b.type] }}</span>
          <span v-if="wf.commentCountByBlock[b.id]" class="outline-item__count">{{ wf.commentCountByBlock[b.id] }}</span>
          <Icon v-if="!b.enabled" name="eyeOff" :size="13" class="muted" />
        </button>
      </div>

      <div class="composer" v-if="pkg?.status === 'pending'">
        <p class="composer__anchor">批注区块：<strong>「{{ activeBlockName }}」</strong>（{{ activeBlockId }}）</p>
        <textarea v-model="commentText" class="textarea" rows="4"
          :placeholder="`针对「${activeBlockName}」填写修改意见，例如：药材卡片顺序建议把黄芪放第一位，用量说明需补充…`"></textarea>
        <button class="btn btn--primary btn--block" :disabled="sendingComment || !commentText.trim()" @click="submitComment">
          <span v-if="sendingComment" class="spinner" style="border-top-color: var(--c-on-brand)"></span>
          <Icon v-else name="send" :size="14" />提交区块批注
        </button>
      </div>
      <div v-else class="composer composer--locked">
        <Icon name="lock" :size="15" />
        <span>{{ pkg?.status === 'published' ? '内容已发布，批注通道关闭' : '当前状态不可新增批注' }}</span>
      </div>

      <div class="comment-tabs">
        <button :class="{ 'is-active': commentFilter === null }" @click="commentFilter = null">全部 {{ wf.comments.length }}</button>
        <button :class="{ 'is-active': commentFilter === activeBlockId }" @click="commentFilter = activeBlockId">
          本区块 {{ activeCommentCount }}
        </button>
      </div>

      <div class="review-comments">
        <div v-if="!commentsForView.length" class="empty-state" style="padding: 30px 10px">
          <Icon name="chat" :size="30" />
          <p>该范围暂无批注</p>
        </div>
        <article v-for="c in commentsForView" :key="c.id" class="rcard" :class="{ 'is-resolved': c.resolved }">
          <header>
            <span class="rcard__avatar">{{ c.author.slice(-2) }}</span>
            <div>
              <strong>{{ c.author }}</strong>
              <span>{{ formatTime(c.createdAt) }}</span>
            </div>
            <button class="rcard__locate" @click="locateComment(c.blockId)" title="在预览中定位">
              <Icon name="flag" :size="13" />{{ BLOCK_NAMES[wf.getBlock(c.blockId)?.type] || '区块' }}
            </button>
          </header>
          <p>{{ c.text }}</p>
          <span v-if="c.resolved" class="rcard__done"><Icon name="check" :size="12" />编辑已标记处理</span>
        </article>
      </div>
    </aside>

    <!-- 退回确认弹窗 -->
    <Teleport to="body">
      <div v-if="showReturnModal" class="modal-wrap" @click.self="showReturnModal = false">
        <div class="modal">
          <div class="modal__head">
            <Icon name="flag" :size="19" style="color: var(--c-danger)" />
            <h3>退回给编辑修改</h3>
            <button class="btn btn--icon" style="margin-left: auto" @click="showReturnModal = false"><Icon name="x" /></button>
          </div>
          <div class="modal__body">
            <p class="muted" style="margin-top:0">
              将把《{{ pkg?.termName }}》内容退回编辑台。已添加的 <strong>{{ wf.comments.length }}</strong> 条区块批注会全部保留，
              编辑可在批注抽屉中按区块定位并逐条处理。
            </p>
            <label class="field">
              <span class="field__label">退回说明（可选）</span>
              <textarea v-model="returnNote" class="textarea" rows="3" placeholder="例如：药材与方剂的季节性需再核对，导语请压缩到 120 字以内…"></textarea>
            </label>
          </div>
          <div class="modal__foot">
            <button class="btn btn--ghost" @click="showReturnModal = false">取消</button>
            <button class="btn btn--danger" :disabled="returning" @click="confirmReturn">
              <span v-if="returning" class="spinner" style="border-top-color: var(--c-bg)"></span>
              确认退回
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- 发布结果弹窗 -->
    <Teleport to="body">
      <div v-if="showPublishModal && wf.publishResult" class="modal-wrap" @click.self="showPublishModal = false">
        <div class="modal modal--wide">
          <div class="modal__head">
            <Icon name="checkCircle" :size="22" style="color: var(--c-success)" />
            <h3>发布成功 · {{ pkg?.termName }} 当期内容已生成</h3>
            <button class="btn btn--icon" style="margin-left: auto" @click="showPublishModal = false"><Icon name="x" /></button>
          </div>
          <div class="modal__body publish-result">
            <div class="artifact-card">
              <span class="artifact-card__icon"><Icon name="file" :size="22" /></span>
              <div>
                <strong>静态内容页 preview.html</strong>
                <p>自包含 HTML（内联主题变量与全部区块样式），可直接部署或归档至馆方宣教渠道。</p>
                <button class="btn btn--surface btn--sm" @click="openArtifact(wf.publishResult.htmlUrl)">
                  <Icon name="external" :size="14" />打开静态预览
                </button>
              </div>
            </div>
            <div class="artifact-card">
              <span class="artifact-card__icon"><Icon name="cube" :size="22" /></span>
              <div>
                <strong>小程序结构化数据包 package.json</strong>
                <p>含区块顺序、六区块配置、药材/方剂/食单卡片数据与主题配置（mode / brand / 预设）。</p>
                <button class="btn btn--surface btn--sm" @click="downloadData">
                  <Icon name="download" :size="14" />下载数据包
                </button>
              </div>
            </div>
            <div class="artifact-card">
              <span class="artifact-card__icon"><Icon name="desktop" :size="22" /></span>
              <div>
                <strong>系统内发布页</strong>
                <p>以发布时主题配置渲染的在线内容页，可在浏览器中按三档断点复核。</p>
                <RouterLink class="btn btn--primary btn--sm" :to="`/published/${pkg?.termId}`" @click="showPublishModal = false">
                  <Icon name="arrowRight" :size="14" />查看发布页
                </RouterLink>
              </div>
            </div>
          </div>
          <div class="modal__foot">
            <RouterLink class="btn btn--ghost" :to="`/editor/${pkg?.termId}`" @click="showPublishModal = false">回到编辑台</RouterLink>
            <button class="btn btn--primary" @click="showPublishModal = false">完成</button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.review-page {
  height: calc(100vh - 64px);
  display: grid;
  grid-template-columns: 272px minmax(0, 1fr) 380px;
  gap: 12px;
  padding: 14px clamp(12px, 1.6vw, 20px) 16px;
  max-width: 1760px; margin: 0 auto; width: 100%;
}
.review-queue { display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
.review-queue__head { display: flex; align-items: center; gap: 8px; padding: 14px 16px; border-bottom: var(--bw) solid var(--c-line); }
.review-queue__head h2 { margin: 0; font-size: var(--fs-md); display: flex; align-items: center; gap: 8px; }
.queue-back { margin-left: auto; font-size: var(--fs-xs); color: var(--c-brand); font-weight: 700; }
.review-queue__list { overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 8px; }
.queue-item { display: block; padding: 12px; border-radius: var(--r-md); border: var(--bw) solid var(--c-line); background: var(--c-surface); transition: border-color .15s, box-shadow .15s; }
.queue-item:hover { border-color: var(--c-brand); }
.queue-item.is-active { border-color: var(--c-brand); box-shadow: 0 0 0 2px var(--c-brand-soft); background: var(--c-brand-soft); }
.queue-item__top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.queue-item__term { font-family: var(--font-serif); font-size: var(--fs-lg); font-weight: 800; letter-spacing: .1em; }
.queue-item__meta { margin: 4px 0 8px; font-size: var(--fs-xs); color: var(--c-ink-3); }
.queue-item__foot { display: flex; align-items: center; gap: 6px; font-size: var(--fs-xs); color: var(--c-ink-2); }
.queue-item__foot .icon { margin-left: auto; color: var(--c-ink-3); }
.queue-comments { display: inline-flex; align-items: center; gap: 4px; color: var(--c-danger); font-weight: 700; }

.review-main { display: flex; flex-direction: column; gap: 10px; min-height: 0; min-width: 0; }
.review-actionbar { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 12px 16px; border-radius: var(--r-lg); flex: none; }
.review-actionbar__title h1 { margin: 0 0 4px; font-size: var(--fs-xl); letter-spacing: .08em; }
.review-actionbar__btns { margin-left: auto; display: flex; gap: 10px; flex-wrap: wrap; }
.review-preview { flex: 1; min-height: 0; display: flex; }
.review-state-banner { flex: none; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 9px 16px; border-radius: var(--r-md); font-size: var(--fs-sm); border: var(--bw) solid; }
.review-state--returned { background: color-mix(in srgb, var(--c-danger) 9%, var(--c-surface)); border-color: color-mix(in srgb, var(--c-danger) 32%, var(--c-line)); }
.review-state--published { background: color-mix(in srgb, var(--c-success) 10%, var(--c-surface)); border-color: color-mix(in srgb, var(--c-success) 32%, var(--c-line)); }
.banner-link { background: none; border: none; color: var(--c-brand); font-weight: 700; font-size: var(--fs-sm); cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }

.review-panel { display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
.review-panel__head { padding: 14px 16px 10px; }
.review-panel__head h2 { margin: 0 0 2px; font-size: var(--fs-md); letter-spacing: .08em; }
.block-outline { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; padding: 0 16px 12px; border-bottom: var(--bw) solid var(--c-line); }
.outline-item {
  display: flex; align-items: center; gap: 6px; padding: 7px 10px;
  border: var(--bw) solid var(--c-line); border-radius: var(--r-sm);
  background: var(--c-surface); font-size: var(--fs-xs); font-weight: 600; color: var(--c-ink-2); cursor: pointer;
}
.outline-item:hover { border-color: var(--c-brand); color: var(--c-brand); }
.outline-item.is-active { background: var(--c-brand); border-color: var(--c-brand-deep); color: var(--c-on-brand); }
.outline-item__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.outline-item__count { margin-left: auto; min-width: 18px; height: 18px; padding: 0 5px; border-radius: var(--r-pill); display: grid; place-items: center; font-size: 11px; background: var(--c-danger); color: #fff; }
.outline-item.is-active .outline-item__count { background: var(--c-on-brand); color: var(--c-brand); }
.composer { padding: 14px 16px; border-bottom: var(--bw) solid var(--c-line); display: flex; flex-direction: column; gap: 8px; }
.composer__anchor { margin: 0; font-size: var(--fs-xs); color: var(--c-ink-2); }
.composer--locked { flex-direction: row; align-items: center; justify-content: center; color: var(--c-ink-3); font-size: var(--fs-xs); }
.comment-tabs { display: flex; gap: 6px; padding: 10px 16px 0; }
.comment-tabs button { border: none; background: var(--c-surface-2); color: var(--c-ink-2); border-radius: var(--r-pill); padding: 5px 12px; font-size: var(--fs-xs); font-weight: 700; cursor: pointer; }
.comment-tabs button.is-active { background: var(--c-brand); color: var(--c-on-brand); }
.review-comments { flex: 1; overflow-y: auto; padding: 12px 16px 18px; display: flex; flex-direction: column; gap: 10px; }
.rcard { border: var(--bw) solid var(--c-line); border-radius: var(--r-md); padding: 12px; background: var(--c-surface); }
.rcard.is-resolved { opacity: .6; }
.rcard header { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.rcard__avatar { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 700; color: var(--c-on-brand); background: linear-gradient(145deg, var(--c-brand), var(--c-brand-deep)); }
.rcard header > div { display: flex; flex-direction: column; line-height: 1.3; }
.rcard header strong { font-size: var(--fs-xs); }
.rcard header span { font-size: 10px; color: var(--c-ink-3); }
.rcard__locate { margin-left: auto; display: inline-flex; align-items: center; gap: 4px; border: var(--bw) solid var(--c-line); background: var(--c-surface); color: var(--c-brand); border-radius: var(--r-pill); font-size: 11px; font-weight: 700; padding: 4px 9px; cursor: pointer; }
.rcard__locate:hover { border-color: var(--c-brand); background: var(--c-brand-soft); }
.rcard p { margin: 0 0 6px; font-size: var(--fs-sm); line-height: 1.8; white-space: pre-wrap; }
.rcard__done { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: var(--c-success); font-weight: 700; }

.publish-result { display: flex; flex-direction: column; gap: 14px; }
.artifact-card { display: flex; gap: 14px; padding: 16px; border: var(--bw) solid var(--c-line); border-radius: var(--r-md); background: var(--c-surface-2); }
.artifact-card__icon { flex: none; width: 44px; height: 44px; display: grid; place-items: center; border-radius: var(--r-sm); background: var(--c-brand-soft); color: var(--c-brand); }
.artifact-card strong { font-size: var(--fs-md); }
.artifact-card p { margin: 4px 0 10px; font-size: var(--fs-sm); color: var(--c-ink-2); line-height: 1.7; }

@media (max-width: 1400px) {
  .review-page { grid-template-columns: 240px minmax(0, 1fr) 340px; }
}
@media (max-width: 1180px) {
  .review-page { height: auto; grid-template-columns: minmax(0, 1fr); }
  .review-queue { max-height: 320px; }
  .review-preview { height: 860px; }
  .review-panel { max-height: none; }
  .review-comments { max-height: 420px; }
}
</style>
