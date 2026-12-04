<script setup>
import BlockHead from './BlockHead.vue'

const props = defineProps({
  block: { type: Object, required: true },
  cards: { type: Object, default: () => ({}) }
})

function herbs() {
  return (props.block.data.herbIds || []).map((id) => props.cards[id]).filter(Boolean)
}
</script>

<template>
  <div>
    <BlockHead :title="block.data.title || '药材卡片'" :subtitle="block.data.subtitle" :index="2" />
    <div v-if="herbs().length" class="herb-grid">
      <article v-for="h in herbs()" :key="h.id" class="herb-card">
        <div class="herb-card__visual">
          <span class="herb-card__glyph">{{ h.name.slice(0, 1) }}</span>
          <span class="herb-card__cat">{{ h.category }}</span>
        </div>
        <div class="herb-card__body">
          <h3 class="herb-card__name">{{ h.name }}<em>{{ h.pinyin }}</em></h3>
          <div class="herb-card__meta">
            <span class="tag tag--nature">{{ h.nature }}</span>
            <span class="tag">{{ h.flavor }}</span>
            <span class="tag tag--meridian">归经 {{ h.meridian }}</span>
          </div>
          <p class="herb-card__efficacy">{{ h.efficacy }}</p>
          <p class="herb-card__desc">{{ h.desc }}</p>
          <p class="herb-card__caution">注意：{{ h.caution }}</p>
        </div>
      </article>
    </div>
    <div v-else class="cp-block--builder-hidden" style="min-height: 96px">
      尚未选择药材 —— 点击区块编辑器中的「添加药材」从素材库分页挑选
    </div>
  </div>
</template>
