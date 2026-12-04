<script setup>
defineProps({ block: { type: Object, required: true } })
</script>

<template>
  <header class="cp-title">
    <div class="cp-title__eyebrow">
      <span class="cp-title__seal">{{ block.data.sealText || '养' }}</span>
      <span class="cp-title__eyebrow-text">{{ block.data.eyebrow }}</span>
    </div>
    <h1 class="cp-title__main">{{ block.data.title }}</h1>
    <p v-if="block.data.themeLine" class="cp-title__theme">{{ block.data.themeLine }}</p>
    <p v-if="block.data.subtitle" class="cp-title__meta">{{ block.data.subtitle }}</p>
    <div class="cp-title__ornament" aria-hidden="true"><span></span><i>❖</i><span></span></div>
  </header>
</template>
