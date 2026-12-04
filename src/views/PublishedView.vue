<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, RouterLink } from 'vue-router'
import Icon from '../components/Icon.vue'
import ContentPage from '../components/content/ContentPage.vue'
import { useWorkflowStore } from '../stores/workflow'
import { api } from '../api/client'

const route = useRoute()
const wf = useWorkflowStore()
const loading = ref(true)

const termId = computed(() => route.params.termId)
const pkg = computed(() => wf.pkg)

async function load() {
  loading.value = true
  try {
    await wf.openTerm(termId.value)
  } finally {
    loading.value = false
  }
}
onMounted(load)
watch(termId, (id) => { if (id) load() })

const staticUrl = computed(() => pkg.value?.artifacts?.htmlUrl || api.artifactUrl(termId.value))
const dataUrl = computed(() => pkg.value?.artifacts?.dataUrl || api.artifactUrl(termId.value, 'package.json'))

function downloadData() {
  const a = document.createElement('a')
  a.href = dataUrl.value
  a.download = `package-${termId.value}.json`
  document.body.appendChild(a); a.click(); a.remove()
}
</script>

<template>
  <div class="published-page">
    <div class="published-bar">
      <RouterLink to="/" class="published-brand">
        <span class="brand__seal">节</span>
        <span>节气养生内容页 · 已发布</span>
      </RouterLink>
      <div class="published-bar__actions">
        <a class="btn btn--surface btn--sm" :href="staticUrl" target="_blank" rel="noopener">
          <Icon name="file" :size="14" />独立静态 HTML
        </a>
        <button class="btn btn--surface btn--sm" @click="downloadData">
          <Icon name="download" :size="14" />小程序数据包
        </button>
        <RouterLink class="btn btn--primary btn--sm" :to="`/editor/${termId}`">
          <Icon name="edit" :size="14" />回到编排
        </RouterLink>
      </div>
    </div>

    <div v-if="loading" class="published-loading">
      <div class="skeleton" style="height: 100vh; border-radius: 0"></div>
    </div>

    <template v-else-if="pkg">
      <div v-if="pkg.status !== 'published'" class="published-notice">
        <Icon name="clock" :size="15" />
        该节气内容当前状态为「{{ pkg.status }}」，尚未正式发布；以下为最新编排预览，正式产物在审核发布后生成。
      </div>
      <ContentPage :pkg="pkg" :cards="wf.cards" :builder="false" :show-pins="false" />
    </template>
  </div>
</template>

<style scoped>
.published-page { min-height: 100vh; background: var(--c-bg); }
.published-bar {
  position: sticky; top: 0; z-index: 40;
  display: flex; align-items: center; gap: 14px; flex-wrap: wrap;
  padding: 10px clamp(14px, 3vw, 32px);
  background: color-mix(in srgb, var(--c-surface) 90%, transparent);
  backdrop-filter: blur(12px);
  border-bottom: var(--bw) solid var(--c-line);
}
.published-brand { display: flex; align-items: center; gap: 10px; font-family: var(--font-serif); font-weight: 800; letter-spacing: .1em; font-size: var(--fs-base); }
.published-brand .brand__seal { width: 32px; height: 32px; font-size: 18px; }
.published-bar__actions { margin-left: auto; display: flex; gap: 8px; flex-wrap: wrap; }
.published-notice {
  margin: 16px auto 0; max-width: 1180px; padding: 10px 18px;
  display: flex; align-items: center; gap: 8px;
  border-radius: var(--r-md); font-size: var(--fs-sm);
  background: color-mix(in srgb, var(--c-warning) 12%, var(--c-surface));
  border: var(--bw) solid color-mix(in srgb, var(--c-warning) 35%, var(--c-line));
  color: var(--c-ink);
}
.published-loading { padding: 0; }
@media (max-width: 640px) {
  .published-bar__actions { width: 100%; }
}
</style>
