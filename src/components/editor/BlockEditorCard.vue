<script setup>
import { computed } from 'vue'
import Icon from '../Icon.vue'
import StringListEditor from './StringListEditor.vue'
import { useWorkflowStore } from '../../stores/workflow'

const props = defineProps({
  block: { type: Object, required: true },
  index: { type: Number, default: 0 },
  total: { type: Number, default: 6 },
  commentCount: { type: Number, default: 0 },
  highlighted: { type: Boolean, default: false },
  locked: { type: Boolean, default: false }
})
const emit = defineEmits(['open-comments'])

const wf = useWorkflowStore()

const TYPE_META = {
  title: { name: '标题区', desc: '节气题名、主题句与署名', icon: 'spark' },
  intro: { name: '导语', desc: '当期养生主旨短文，手机端自然折行', icon: 'edit' },
  herbs: { name: '药材卡片区', desc: '从药材素材库分页挑选条目', icon: 'leaf' },
  formula: { name: '方剂说明', desc: '从方剂素材库选择经典方剂', icon: 'book' },
  lifestyle: { name: '起居宜忌', desc: '顺时起居的宜 / 忌清单', icon: 'sun' },
  food: { name: '节气食单', desc: '应季食疗餐单条目', icon: 'layers' }
}
const DENSITIES = [
  { id: 'compact', name: '紧凑' },
  { id: 'cozy', name: '适中' },
  { id: 'spacious', name: '疏朗' }
]

const meta = computed(() => TYPE_META[props.block.type] || TYPE_META.title)
const herbList = computed(() => (props.block.data.herbIds || []).map((id) => wf.cards.herbs[id]).filter(Boolean))
const formulaList = computed(() => (props.block.data.formulaIds || []).map((id) => wf.cards.formulas[id]).filter(Boolean))

function removeHerb(id) {
  wf.mutateBlock(props.block.id, (b) => { b.data.herbIds = (b.data.herbIds || []).filter((x) => x !== id) })
}
function removeFormula(id) {
  wf.mutateBlock(props.block.id, (b) => { b.data.formulaIds = (b.data.formulaIds || []).filter((x) => x !== id) })
}
function removeFood(uid) {
  wf.mutateBlock(props.block.id, (b) => { b.data.foods = (b.data.foods || []).filter((f) => f.uid !== uid) })
}
</script>

<template>
  <article class="block-edit-card panel" :class="{ 'is-highlighted': highlighted, 'is-hidden': !block.enabled }"
    :data-block-id="block.id">
    <header class="bec-head">
      <span class="bec-order" :title="`第 ${index + 1} 个区块`">{{ String(index + 1).padStart(2, '0') }}</span>
      <span class="bec-type-icon"><Icon :name="meta.icon" :size="17" /></span>
      <div class="bec-titles">
        <h4>{{ meta.name }}</h4>
        <p>{{ meta.desc }}</p>
      </div>
      <button v-if="commentCount" class="bec-comment" :title="`查看 ${commentCount} 条区块批注`"
        @click="emit('open-comments', block.id)">
        <Icon name="chat" :size="13" />{{ commentCount }}
      </button>
      <div class="bec-head-actions">
        <button class="btn btn--icon btn--xs" :disabled="index === 0 || locked" title="上移区块"
          @click="wf.moveBlock(index, -1)"><Icon name="up" :size="15" /></button>
        <button class="btn btn--icon btn--xs" :disabled="index === total - 1 || locked" title="下移区块"
          @click="wf.moveBlock(index, 1)"><Icon name="down" :size="15" /></button>
        <button class="switch" :class="{ 'is-on': block.enabled }" role="switch"
          :aria-checked="block.enabled" :disabled="locked"
          :title="block.enabled ? '点击隐藏（读者不可见）' : '点击显示'"
          @click="wf.setBlockEnabled(block.id, !block.enabled)"></button>
      </div>
    </header>

    <div class="bec-body">
      <div class="bec-density-row">
        <span class="field__label">排布密度</span>
        <div class="segmented">
          <button v-for="d in DENSITIES" :key="d.id"
            :class="{ 'is-active': block.density === d.id }" :disabled="locked"
            @click="wf.setBlockDensity(block.id, d.id)">{{ d.name }}</button>
        </div>
        <span class="bec-visibility" :class="{ 'is-off': !block.enabled }">
          <Icon :name="block.enabled ? 'eye' : 'eyeOff'" :size="13" />
          {{ block.enabled ? '显示中' : '已隐藏' }}
        </span>
      </div>

      <!-- 标题区 -->
      <div v-if="block.type === 'title'" class="bec-fields">
        <label class="field">
          <span class="field__label">眉题（节气归属）</span>
          <input class="input" v-model="block.data.eyebrow" :disabled="locked" />
        </label>
        <label class="field">
          <span class="field__label">主标题</span>
          <input class="input" v-model="block.data.title" :disabled="locked" />
        </label>
        <label class="field">
          <span class="field__label">主题句</span>
          <input class="input" v-model="block.data.themeLine" :disabled="locked" />
        </label>
        <div class="bec-two">
          <label class="field">
            <span class="field__label">日期 / 拼音副行</span>
            <input class="input" v-model="block.data.subtitle" :disabled="locked" />
          </label>
          <label class="field bec-seal-field">
            <span class="field__label">印章字</span>
            <input class="input bec-seal-input" maxlength="2" v-model="block.data.sealText" :disabled="locked" />
          </label>
        </div>
      </div>

      <!-- 导语 -->
      <div v-else-if="block.type === 'intro'" class="bec-fields">
        <label class="field">
          <span class="field__label">导语正文（手机端自动折行、不断字溢出）</span>
          <textarea class="textarea" rows="7" v-model="block.data.text" :disabled="locked"></textarea>
        </label>
        <label class="field">
          <span class="field__label">出处署名</span>
          <input class="input" v-model="block.data.source" :disabled="locked" />
        </label>
      </div>

      <!-- 药材 -->
      <div v-else-if="block.type === 'herbs'" class="bec-fields">
        <label class="field">
          <span class="field__label">区块标题 / 副标题</span>
          <input class="input" v-model="block.data.title" :disabled="locked" />
        </label>
        <label class="field">
          <span class="field__label">副标题</span>
          <input class="input" v-model="block.data.subtitle" :disabled="locked" />
        </label>
        <div class="pick-list">
          <div v-for="h in herbList" :key="h.id" class="pick-chip">
            <span class="pick-chip__glyph">{{ h.name.slice(0, 1) }}</span>
            <span class="pick-chip__name">{{ h.name }}</span>
            <span class="pick-chip__meta">{{ h.category }} · {{ h.nature }}</span>
            <button class="pick-chip__remove" :disabled="locked" title="移除" @click="removeHerb(h.id)"><Icon name="x" :size="13" /></button>
          </div>
          <p v-if="!herbList.length" class="muted small">尚未选择药材，桌面端将呈现空态提示。</p>
        </div>
        <button class="btn btn--primary btn--sm" :disabled="locked" @click="wf.openPicker('herb', block.id)">
          <Icon name="plus" :size="14" />添加药材（分页素材库）
        </button>
      </div>

      <!-- 方剂 -->
      <div v-else-if="block.type === 'formula'" class="bec-fields">
        <label class="field">
          <span class="field__label">区块标题 / 副标题</span>
          <input class="input" v-model="block.data.title" :disabled="locked" />
        </label>
        <label class="field">
          <span class="field__label">副标题</span>
          <input class="input" v-model="block.data.subtitle" :disabled="locked" />
        </label>
        <div class="pick-list">
          <div v-for="f in formulaList" :key="f.id" class="pick-chip pick-chip--formula">
            <Icon name="book" :size="15" style="color: var(--c-brand)" />
            <span class="pick-chip__name">{{ f.name }}</span>
            <span class="pick-chip__meta">{{ f.source }}</span>
            <button class="pick-chip__remove" :disabled="locked" title="移除" @click="removeFormula(f.id)"><Icon name="x" :size="13" /></button>
          </div>
          <p v-if="!formulaList.length" class="muted small">尚未选择方剂。</p>
        </div>
        <button class="btn btn--primary btn--sm" :disabled="locked" @click="wf.openPicker('formula', block.id)">
          <Icon name="plus" :size="14" />添加方剂（分页素材库）
        </button>
      </div>

      <!-- 起居宜忌 -->
      <div v-else-if="block.type === 'lifestyle'" class="bec-fields">
        <label class="field">
          <span class="field__label">区块标题 / 副标题</span>
          <input class="input" v-model="block.data.title" :disabled="locked" />
        </label>
        <label class="field">
          <span class="field__label">副标题</span>
          <input class="input" v-model="block.data.subtitle" :disabled="locked" />
        </label>
        <div class="list-edit-grid">
          <div class="list-edit-col">
            <p class="list-edit-title list-edit-title--do">宜做（{{ block.data.dos?.length || 0 }}）</p>
            <StringListEditor :items="block.data.dos" variant="do" placeholder="如：早卧早起，广步于庭" :disabled="locked" />
          </div>
          <div class="list-edit-col">
            <p class="list-edit-title list-edit-title--dont">禁忌（{{ block.data.donts?.length || 0 }}）</p>
            <StringListEditor :items="block.data.donts" variant="dont" placeholder="如：忌贪食生冷" :disabled="locked" />
          </div>
        </div>
      </div>

      <!-- 节气食单 -->
      <div v-else-if="block.type === 'food'" class="bec-fields">
        <label class="field">
          <span class="field__label">区块标题 / 副标题</span>
          <input class="input" v-model="block.data.title" :disabled="locked" />
        </label>
        <label class="field">
          <span class="field__label">副标题</span>
          <input class="input" v-model="block.data.subtitle" :disabled="locked" />
        </label>
        <div class="pick-list">
          <div v-for="f in block.data.foods || []" :key="f.uid || f.id" class="pick-chip pick-chip--food">
            <span class="food-kind-tag">{{ f.kind }}</span>
            <span class="pick-chip__name">{{ f.name }}</span>
            <span class="pick-chip__meta">{{ f.effect }}</span>
            <button class="pick-chip__remove" :disabled="locked" title="移除" @click="removeFood(f.uid || f.id)"><Icon name="x" :size="13" /></button>
          </div>
          <p v-if="!(block.data.foods || []).length" class="muted small">食单为空，请从食单素材库添加。</p>
        </div>
        <button class="btn btn--primary btn--sm" :disabled="locked" @click="wf.openPicker('food', block.id)">
          <Icon name="plus" :size="14" />添加食单条目
        </button>
      </div>
    </div>
  </article>
</template>

<style scoped>
.block-edit-card {
  padding: 0;
  overflow: hidden;
  transition: box-shadow var(--dur-mid), border-color var(--dur-mid), opacity var(--dur-mid);
  scroll-margin-top: 84px;
}
.block-edit-card.is-highlighted {
  border-color: var(--c-brand);
  box-shadow: 0 0 0 3px var(--c-brand-soft), var(--shadow-pop);
  animation: card-flash 1.1s var(--ease-out) 2;
}
.block-edit-card.is-hidden { opacity: 0.72; }
@keyframes card-flash {
  0%, 100% { box-shadow: 0 0 0 3px var(--c-brand-soft), var(--shadow-card); }
  50% { box-shadow: 0 0 0 6px var(--c-brand-soft), var(--shadow-pop); }
}
.bec-head {
  display: flex; align-items: center; gap: 10px;
  padding: 12px 14px;
  border-bottom: var(--bw) solid var(--c-line);
  background: var(--c-surface-2);
}
.bec-order {
  font-family: var(--font-serif); font-size: 13px; font-weight: 700;
  color: var(--c-brand); background: var(--c-brand-soft);
  border-radius: var(--r-xs); padding: 3px 7px; flex: none;
}
.bec-type-icon { color: var(--c-brand); display: grid; place-items: center; flex: none; }
.bec-titles { min-width: 0; flex: 1; }
.bec-titles h4 { margin: 0; font-size: var(--fs-base); letter-spacing: .06em; }
.bec-titles p { margin: 1px 0 0; font-size: 11px; color: var(--c-ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bec-comment {
  flex: none; display: inline-flex; align-items: center; gap: 4px;
  border: var(--bw) solid var(--c-brand); color: var(--c-brand); background: var(--c-surface);
  border-radius: var(--r-pill); font-size: var(--fs-xs); font-weight: 700;
  padding: 3px 9px; cursor: pointer;
}
.bec-comment:hover { background: var(--c-brand-soft); }
.bec-head-actions { display: flex; align-items: center; gap: 6px; flex: none; }
.bec-body { padding: 14px; display: flex; flex-direction: column; gap: 14px; }
.bec-density-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.bec-density-row .field__label { margin: 0; }
.bec-visibility { margin-left: auto; display: inline-flex; align-items: center; gap: 5px; font-size: var(--fs-xs); color: var(--c-success); font-weight: 700; }
.bec-visibility.is-off { color: var(--c-ink-3); }
.bec-fields { display: flex; flex-direction: column; gap: 2px; }
.bec-two { display: grid; grid-template-columns: minmax(0, 1fr) 96px; gap: 12px; }
.bec-seal-input { text-align: center; font-family: var(--font-serif); font-size: 20px; font-weight: 700; }
.pick-list { display: flex; flex-direction: column; gap: 8px; margin-bottom: 10px; }
.pick-chip {
  display: flex; align-items: center; gap: 10px;
  padding: 8px 10px; border: var(--bw) solid var(--c-line); border-radius: var(--r-sm);
  background: var(--c-surface); font-size: var(--fs-sm); min-width: 0;
}
.pick-chip__glyph {
  flex: none; width: 30px; height: 30px; display: grid; place-items: center;
  font-family: var(--font-serif); font-size: 17px; font-weight: 700; color: var(--c-brand);
  background: var(--c-brand-soft); border-radius: var(--r-xs);
}
.pick-chip__name { font-weight: 700; flex: none; }
.pick-chip__meta { color: var(--c-ink-3); font-size: var(--fs-xs); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pick-chip--formula .pick-chip__meta { flex: 1; }
.pick-chip--food .pick-chip__meta { flex: 1; }
.food-kind-tag { flex: none; font-size: 11px; color: var(--c-brand); background: var(--c-brand-soft); border-radius: var(--r-pill); padding: 1px 9px; }
.pick-chip__remove {
  margin-left: auto; flex: none; width: 24px; height: 24px; display: grid; place-items: center;
  border: none; background: transparent; color: var(--c-ink-3); border-radius: var(--r-xs); cursor: pointer;
}
.pick-chip__remove:hover:not(:disabled) { color: var(--c-danger); background: color-mix(in srgb, var(--c-danger) 10%, transparent); }
.list-edit-grid { display: grid; grid-template-columns: 1fr; gap: 14px; }
.list-edit-title { margin: 0 0 8px; font-size: var(--fs-xs); font-weight: 700; letter-spacing: .14em; }
.list-edit-title--do { color: var(--c-success); }
.list-edit-title--dont { color: var(--c-danger); }
@media (min-width: 1280px) {
  .list-edit-grid { grid-template-columns: 1fr; }
}
</style>
