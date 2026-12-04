<script setup>
import BlockHead from './BlockHead.vue'

defineProps({ block: { type: Object, required: true } })
</script>

<template>
  <div>
    <BlockHead :title="block.data.title || '起居宜忌'" :subtitle="block.data.subtitle" :index="4" />
    <div class="life-grid">
      <section class="life-col life-col--do">
        <h3 class="life-col__title"><span class="life-col__dot"></span>宜 · 顺时调养</h3>
        <ul class="life-list">
          <li v-for="(item, i) in block.data.dos || []" :key="`do-${i}`" class="life-item life-item--do">
            <span class="life-item__mark">宜</span><span>{{ item }}</span>
          </li>
        </ul>
      </section>
      <section class="life-col life-col--dont">
        <h3 class="life-col__title"><span class="life-col__dot"></span>忌 · 避伤正气</h3>
        <ul class="life-list">
          <li v-for="(item, i) in block.data.donts || []" :key="`dont-${i}`" class="life-item life-item--dont">
            <span class="life-item__mark">忌</span><span>{{ item }}</span>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>
