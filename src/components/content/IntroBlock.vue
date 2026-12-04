<script setup>
defineProps({ block: { type: Object, required: true } })
</script>

<template>
  <div class="cp-intro">
    <span class="cp-intro__quote" aria-hidden="true">“</span>
    <p class="cp-intro__text">{{ block.data.text }}</p>
    <p v-if="block.data.source" class="cp-intro__source">—— {{ block.data.source }}</p>
  </div>
</template>
