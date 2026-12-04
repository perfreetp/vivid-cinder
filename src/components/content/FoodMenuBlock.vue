<script setup>
import BlockHead from './BlockHead.vue'

defineProps({ block: { type: Object, required: true } })
</script>

<template>
  <div>
    <BlockHead :title="block.data.title || '节气食单'" :subtitle="block.data.subtitle" :index="5" />
    <div v-if="(block.data.foods || []).length" class="food-grid">
      <article v-for="f in block.data.foods" :key="f.uid || f.id || f.name" class="food-card">
        <span class="food-card__kind">{{ f.kind || '食单' }}</span>
        <h3 class="food-card__name">{{ f.name }}</h3>
        <p class="food-card__ing">{{ f.ingredients }}</p>
        <p class="food-card__effect">{{ f.effect }}</p>
      </article>
    </div>
    <div v-else class="cp-block--builder-hidden" style="min-height: 96px">
      食单为空 —— 可在区块编辑器中添加食单条目
    </div>
  </div>
</template>
