<script setup>
import BlockHead from './BlockHead.vue'

const props = defineProps({
  block: { type: Object, required: true },
  cards: { type: Object, default: () => ({}) }
})

function formulas() {
  return (props.block.data.formulaIds || []).map((id) => props.cards[id]).filter(Boolean)
}
</script>

<template>
  <div>
    <BlockHead :title="block.data.title || '方剂说明'" :subtitle="block.data.subtitle" :index="3" />
    <div v-if="formulas().length" class="formula-list">
      <article v-for="f in formulas()" :key="f.id" class="formula-card">
        <header class="formula-card__head">
          <div class="formula-card__titlewrap">
            <h3 class="formula-card__name">{{ f.name }}<em>{{ f.pinyin }}</em></h3>
            <p class="formula-card__source">{{ f.source }} · {{ f.category }}</p>
          </div>
          <div class="formula-card__efficacy">
            <span class="formula-card__efficacy-label">功效</span>{{ f.efficacy }}
          </div>
        </header>
        <div class="formula-card__grid">
          <section class="formula-card__compo">
            <h4 class="formula-card__h">组成</h4>
            <ul class="compo-chips">
              <li v-for="(c, i) in f.composition" :key="i">{{ c }}</li>
            </ul>
          </section>
          <section class="formula-card__notes">
            <p class="formula-card__row"><b>主治</b><span>{{ f.indication }}</span></p>
            <p class="formula-card__row"><b>用法</b><span>{{ f.usage }}</span></p>
            <p class="formula-card__row formula-card__row--caution"><b>宜忌</b><span>{{ f.caution }}</span></p>
          </section>
        </div>
      </article>
    </div>
    <div v-else class="cp-block--builder-hidden" style="min-height: 96px">
      尚未选择方剂 —— 点击区块编辑器中的「添加方剂」从经典方剂库挑选
    </div>
  </div>
</template>
