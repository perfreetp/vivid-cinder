<script setup>
import { computed } from 'vue'
import Icon from '../Icon.vue'
import TitleBlock from './TitleBlock.vue'
import IntroBlock from './IntroBlock.vue'
import HerbCardsBlock from './HerbCardsBlock.vue'
import FormulaBlock from './FormulaBlock.vue'
import LifestyleBlock from './LifestyleBlock.vue'
import FoodMenuBlock from './FoodMenuBlock.vue'

const props = defineProps({
  pkg: { type: Object, required: true },
  cards: { type: Object, default: () => ({ herbs: {}, formulas: {} }) },
  builder: { type: Boolean, default: false },       // 编排视图：隐藏区块显示占位
  showPins: { type: Boolean, default: false },      // 显示区块批注入口/计数
  commentCounts: { type: Object, default: () => ({}) },
  highlightBlockId: { type: String, default: null }
})

const emit = defineEmits(['pin-click'])

const RENDERERS = {
  title: TitleBlock,
  intro: IntroBlock,
  herbs: HerbCardsBlock,
  formula: FormulaBlock,
  lifestyle: LifestyleBlock,
  food: FoodMenuBlock
}

const visibleBlocks = computed(() => props.pkg.blocks || [])
</script>

<template>
  <div class="content-page" :data-theme-mode="pkg.theme?.mode || 'light'" :data-brand="pkg.theme?.brand || 'cinnabar'">
    <div class="cp-inner">
      <template v-for="b in visibleBlocks" :key="b.id">
        <!-- 编排模式下被隐藏的区块：显示占位，提示不可见 -->
        <section
          v-if="!b.enabled && builder"
          class="cp-block cp-block--builder-hidden-wrap"
          :data-block-id="b.id"
        >
          <div class="cp-block--builder-hidden">
            <Icon name="eyeOff" :size="18" />
            <span>「{{ b.type }}」区块已设为不显示 —— 读者视图与发布产物中将隐藏</span>
          </div>
        </section>

        <section
          v-else-if="b.enabled !== false"
          class="cp-block"
          :class="[`cp-block--${b.type}`, `cp-density--${b.density || 'cozy'}`, { 'is-highlight': highlightBlockId === b.id }]"
          :data-block-id="b.id"
          :data-density="b.density || 'cozy'"
        >
          <div v-if="showPins" class="cp-block__pin">
            <button type="button" class="cp-pin-btn" @click="emit('pin-click', b.id)">
              <Icon name="chat" :size="13" />
              <template v-if="commentCounts[b.id]">
                批注<span class="cp-pin-count">{{ commentCounts[b.id] }}</span>
              </template>
              <template v-else>加批注</template>
            </button>
          </div>
          <!-- cards 为 resolveCards 包装对象 { herbs: Map, formulas: Map, foods }，按区块取对应映射 -->
          <component
            :is="RENDERERS[b.type]"
            :block="b"
            :cards="b.type === 'herbs' ? cards.herbs : b.type === 'formula' ? cards.formulas : cards"
          />
        </section>
      </template>

      <footer class="cp-footer">
        <span class="cp-footer__seal">中医馆 · 博物馆宣教</span>
        <p>《{{ pkg.termName }}》节气养生内容 · 由中医药节气养生内容编排系统生成</p>
        <p>养生建议仅供宣教参考，不能替代专业诊疗</p>
      </footer>
    </div>
  </div>
</template>
