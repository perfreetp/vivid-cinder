<script setup>
// 排程看板骨架屏: 行高与真实看板一致,加载完成不跳动
import { useMetaStore } from '../stores/meta'
const meta = useMetaStore()
const ROWS = 8
// 固定的伪随机占位块,保证每次渲染一致
const blocks = (row) => {
  const list = []
  let x = (row * 53) % 120
  for (let i = 0; i < 6; i++) {
    const w = 46 + ((row * 31 + i * 47) % 60)
    list.push({ left: x, width: w })
    x += w + 34 + ((row * 17 + i * 29) % 50)
  }
  return list
}
</script>

<template>
  <div class="card sk-board">
    <div class="sk-ruler skeleton" />
    <div v-for="r in ROWS" :key="r" class="sk-row">
      <div class="sk-label skeleton" />
      <div class="sk-lane">
        <div v-for="(b, i) in blocks(r)" :key="i" class="skeleton sk-block" :style="{ left: b.left + 'px', width: b.width + 'px' }" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.sk-board { padding: 0; overflow: hidden; }
.sk-ruler { height: 34px; border-radius: 0; }
.sk-row { display: flex; border-bottom: 1px solid var(--border); height: 64px; }
.sk-label { width: 96px; flex: none; margin: 22px 12px; height: 18px; }
.sk-lane { position: relative; flex: 1; }
.sk-block { position: absolute; top: 8px; height: 48px; }
</style>
