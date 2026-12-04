<script setup>
import { CN_NUM } from '../../utils/term'

defineProps({
  title: { type: String, default: '' },
  subtitle: { type: String, default: '' },
  index: { type: Number, default: 0 }
})
</script>

<template>
  <div class="block-head">
    <span class="block-head__index">{{ CN_NUM[index] || index + 1 }}</span>
    <div class="block-head__text">
      <h2 class="block-head__title">{{ title }}</h2>
      <p v-if="subtitle" class="block-head__sub">{{ subtitle }}</p>
    </div>
    <span class="block-head__rule" aria-hidden="true"></span>
  </div>
</template>
