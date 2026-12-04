<script setup>
import { computed } from 'vue'
import Icon from './Icon.vue'
import { useWorkflowStore } from '../stores/workflow'
import { formatTime } from '../utils/term'

const emit = defineEmits(['locate'])
const wf = useWorkflowStore()

const BLOCK_NAMES = {
  title: '标题区', intro: '导语', herbs: '药材卡片区', formula: '方剂说明',
  lifestyle: '起居宜忌', food: '节气食单'
}

const allComments = computed(() => [...wf.comments].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)))
const shown = computed(() => wf.commentFilterBlock
  ? allComments.value.filter((c) => c.blockId === wf.commentFilterBlock)
  : allComments.value)
const unresolvedCount = computed(() => wf.comments.filter((c) => !c.resolved).length)

function blockName(blockId) {
  const b = wf.getBlock(blockId)
  return BLOCK_NAMES[b?.type] || '区块'
}
function locate(blockId) {
  emit('locate', blockId)
}
function close() { wf.commentDrawerOpen = false }
function clearFilter() { wf.commentFilterBlock = null }
</script>

<template>
  <Teleport to="body">
    <template v-if="wf.commentDrawerOpen">
    <div class="mask" @click="close"></div>
    <aside class="drawer comments-drawer" role="dialog" aria-label="审核批注">
      <div class="drawer__head">
        <Icon name="chat" :size="19" style="color: var(--c-brand)" />
        <h3>审核批注</h3>
        <span class="status-badge status--returned" v-if="unresolvedCount">{{ unresolvedCount }} 条待处理</span>
        <button class="btn btn--icon" style="margin-left: auto" @click="close"><Icon name="x" /></button>
      </div>

      <div class="comment-filter-bar">
        <button v-if="wf.commentFilterBlock" class="filter-chip is-active" @click="clearFilter">
          仅看「{{ blockName(wf.commentFilterBlock) }}」<Icon name="x" :size="12" />
        </button>
        <span v-else class="muted small">点击批注上的「定位区块」可跳转并高亮对应编排卡片</span>
      </div>

      <div class="drawer__body comment-body">
        <div v-if="!shown.length" class="empty-state">
          <Icon name="checkCircle" :size="38" />
          <p>暂无批注<br />提交审核后，审核人可就任意区块留下批注</p>
        </div>

        <article v-for="c in shown" :key="c.id" class="comment-card" :class="{ 'is-resolved': c.resolved }">
          <header class="comment-card__head">
            <span class="comment-avatar">{{ c.author.slice(-2) }}</span>
            <div class="comment-card__meta">
              <strong>{{ c.author }}</strong>
              <span>{{ formatTime(c.createdAt) }}<template v-if="c.kind === 'return-note'"> · 退回说明</template></span>
            </div>
            <span class="comment-resolved-tag" v-if="c.resolved"><Icon name="check" :size="12" />已处理</span>
          </header>
          <p class="comment-card__text">{{ c.text }}</p>
          <footer class="comment-card__foot">
            <button class="btn btn--surface btn--xs" @click="locate(c.blockId)">
              <Icon name="flag" :size="13" />定位到「{{ blockName(c.blockId) }}」
            </button>
            <button class="btn btn--ghost btn--xs" @click="wf.resolveComment(c.id, !c.resolved)">
              <Icon name="check" :size="13" />{{ c.resolved ? '重新打开' : '标记已处理' }}
            </button>
          </footer>
        </article>
      </div>

      <div class="drawer__foot">
        <span class="muted small" style="margin-right: auto">修改完成后请重新提交审核</span>
        <button class="btn btn--primary" @click="close">我知道了</button>
      </div>
    </aside>
    </template>
  </Teleport>
</template>

<style scoped>
.comments-drawer { z-index: 72; }
.comment-filter-bar { padding: 12px 20px 0; }
.filter-chip {
  display: inline-flex; align-items: center; gap: 6px;
  border: var(--bw) solid var(--c-brand); color: var(--c-brand); background: var(--c-brand-soft);
  border-radius: var(--r-pill); padding: 4px 12px; font-size: var(--fs-xs); font-weight: 700; cursor: pointer;
}
.comment-body { display: flex; flex-direction: column; gap: 14px; }
.comment-card {
  border: var(--bw) solid var(--c-line); border-radius: var(--r-md);
  background: var(--c-surface); padding: 14px; display: flex; flex-direction: column; gap: 10px;
  box-shadow: var(--shadow-card);
}
.comment-card.is-resolved { opacity: .62; }
.comment-card__head { display: flex; align-items: center; gap: 10px; }
.comment-avatar {
  width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center;
  font-size: 12px; font-weight: 700; color: var(--c-on-brand);
  background: linear-gradient(145deg, var(--c-brand), var(--c-brand-deep)); flex: none;
}
.comment-card__meta { display: flex; flex-direction: column; line-height: 1.4; min-width: 0; }
.comment-card__meta strong { font-size: var(--fs-sm); }
.comment-card__meta span { font-size: var(--fs-xs); color: var(--c-ink-3); }
.comment-resolved-tag {
  margin-left: auto; display: inline-flex; align-items: center; gap: 4px;
  font-size: var(--fs-xs); font-weight: 700; color: var(--c-success);
}
.comment-card__text { margin: 0; font-size: var(--fs-sm); line-height: 1.85; color: var(--c-ink); white-space: pre-wrap; }
.comment-card__foot { display: flex; gap: 8px; flex-wrap: wrap; }
</style>
