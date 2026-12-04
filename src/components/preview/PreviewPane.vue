<script setup>
import { ref, computed, watch } from 'vue'
import Icon from '../Icon.vue'
import DeviceFrame from './DeviceFrame.vue'
import ContentPage from '../content/ContentPage.vue'
import { DEVICES, THEME_PRESETS, BRANDS } from '../../config/theme'
import { useWorkflowStore } from '../../stores/workflow'

const props = defineProps({
  builder: { type: Boolean, default: true },
  showPins: { type: Boolean, default: true },
  persistTheme: { type: Boolean, default: true }
})
const emit = defineEmits(['pin-click'])

const wf = useWorkflowStore()

const localTheme = ref({ mode: 'light', brand: 'cinnabar', preset: 'paper-cinnabar' })

// 内容包加载 / 切换节气时，同步预览主题
watch(() => wf.pkg?.theme, (t) => {
  if (t) localTheme.value = { mode: t.mode || 'light', brand: t.brand || 'cinnabar', preset: t.preset || 'custom' }
}, { immediate: true, deep: true })

const deviceConf = computed(() => DEVICES.find((d) => d.id === wf.device) || DEVICES[0])
const displayPkg = computed(() => (wf.pkg ? { ...wf.pkg, theme: localTheme.value } : null))
const counts = computed(() => wf.commentCountByBlock)

function applyTheme(patch) {
  localTheme.value = { ...localTheme.value, ...patch }
  if (props.persistTheme && wf.pkg) wf.setTheme({ ...localTheme.value })
}
function pickPreset(p) {
  applyTheme({ mode: p.mode, brand: p.brand, preset: p.id })
}
function setMode(mode) {
  applyTheme({ mode, preset: 'custom' })
}
function setBrand(brand) {
  applyTheme({ brand, preset: 'custom' })
}
</script>

<template>
  <section class="preview-pane panel">
    <div class="preview-toolbar">
      <div class="preview-toolbar__row">
        <div class="segmented" role="group" aria-label="预览断点">
          <button v-for="d in DEVICES" :key="d.id" :class="{ 'is-active': wf.device === d.id }"
            :title="`${d.name} ${d.width}px（${d.label}）`" @click="wf.setDevice(d.id)">
            <Icon :name="d.id" :size="15" />
            <span class="seg-label">{{ d.name }}</span>
          </button>
        </div>

        <div class="theme-presets" role="group" aria-label="预览主题">
          <button v-for="p in THEME_PRESETS" :key="p.id" class="theme-preset-btn"
            :class="{ 'is-active': localTheme.preset === p.id }" :title="`${p.name}（${p.mode === 'dark' ? '暗色' : '亮色'} · ${p.brand}）`"
            @click="pickPreset(p)">
            <span class="theme-preset-btn__dot" :style="{ background: p.swatch }"></span>{{ p.name }}
          </button>
        </div>
      </div>

      <div class="preview-toolbar__row preview-toolbar__theme">
        <div class="segmented" role="group" aria-label="明暗模式">
          <button :class="{ 'is-active': localTheme.mode === 'light' }" @click="setMode('light')">
            <Icon name="sun" :size="14" />亮色
          </button>
          <button :class="{ 'is-active': localTheme.mode === 'dark' }" @click="setMode('dark')">
            <Icon name="moon" :size="14" />暗色
          </button>
        </div>
        <span class="toolbar-label">品牌主色</span>
        <div class="brand-swatches" role="group" aria-label="品牌主色">
          <button v-for="b in BRANDS" :key="b.id" class="brand-swatch"
            :class="{ 'is-active': localTheme.brand === b.id }" :style="{ background: b.color }"
            :title="b.name" :aria-label="`品牌主色 ${b.name}`" @click="setBrand(b)"></button>
        </div>
        <span class="preview-device-hint">{{ deviceConf.width }}px · {{ deviceConf.label }}</span>
      </div>
    </div>

    <DeviceFrame :width="deviceConf.width" :device="wf.device">
      <div v-if="wf.loadingCurrent || !displayPkg" class="preview-loading">
        <div class="skeleton" style="height: 120px; margin: 16px; border-radius: 14px"></div>
        <div class="skeleton" style="height: 220px; margin: 16px; border-radius: 14px"></div>
        <div class="skeleton" style="height: 300px; margin: 16px; border-radius: 14px"></div>
      </div>
      <ContentPage
        v-else
        :pkg="displayPkg"
        :cards="wf.cards"
        :builder="builder"
        :show-pins="showPins"
        :comment-counts="counts"
        :highlight-block-id="wf.highlightBlockId"
        @pin-click="(id) => emit('pin-click', id)"
      />
    </DeviceFrame>
  </section>
</template>

<style scoped>
.preview-pane {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
  overflow: hidden;
  border-radius: var(--r-lg);
}
.preview-toolbar {
  flex: none;
  padding: 12px 14px;
  border-bottom: var(--bw) solid var(--c-line);
  background: var(--c-surface);
  display: flex;
  flex-direction: column;
  gap: 10px;
  z-index: 5;
}
.preview-toolbar__row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.theme-presets { display: flex; gap: 8px; flex-wrap: wrap; margin-left: auto; }
.preview-toolbar__theme { border-top: 1px dashed var(--c-line); padding-top: 10px; }
.toolbar-label { font-size: var(--fs-xs); font-weight: 700; color: var(--c-ink-3); letter-spacing: .12em; }
.preview-device-hint { margin-left: auto; font-size: var(--fs-xs); color: var(--c-ink-3); }
.seg-label { display: inline; }
.preview-loading { padding: 8px 0; }
@media (max-width: 720px) {
  .seg-label { display: none; }
  .theme-presets { margin-left: 0; width: 100%; }
  .preview-device-hint { display: none; }
}
</style>
