<script setup>
import { ref } from 'vue'
import Icon from '../Icon.vue'

const props = defineProps({
  items: { type: Array, required: true },
  variant: { type: String, default: 'do' }, // do | dont
  placeholder: { type: String, default: '添加一条…' },
  disabled: { type: Boolean, default: false }
})

const draft = ref('')

function add() {
  const v = draft.value.trim()
  if (!v || props.disabled) return
  props.items.push(v)
  draft.value = ''
}
function remove(i) {
  if (props.disabled) return
  props.items.splice(i, 1)
}
</script>

<template>
  <div class="string-list" :class="`string-list--${variant}`">
    <div v-for="(item, i) in items" :key="i" class="string-list__row">
      <span class="string-list__mark">{{ variant === 'do' ? '宜' : '忌' }}</span>
      <input v-model="items[i]" class="input string-list__input" :disabled="disabled" />
      <button type="button" class="btn btn--icon btn--xs" :disabled="disabled" title="删除" @click="remove(i)">
        <Icon name="trash" :size="14" />
      </button>
    </div>
    <div class="string-list__add">
      <input v-model="draft" class="input" :placeholder="placeholder" :disabled="disabled"
        @keydown.enter.prevent="add" />
      <button type="button" class="btn btn--surface btn--sm" :disabled="disabled || !draft.trim()" @click="add">
        <Icon name="plus" :size="14" />添加
      </button>
    </div>
  </div>
</template>

<style scoped>
.string-list { display: flex; flex-direction: column; gap: 8px; }
.string-list__row { display: flex; align-items: center; gap: 8px; }
.string-list__mark {
  flex: none; width: 24px; height: 24px; display: grid; place-items: center;
  font-family: var(--font-serif); font-size: 12px; font-weight: 700;
  border-radius: var(--r-xs); border: 1px solid currentColor;
}
.string-list--do .string-list__mark { color: var(--c-success); background: color-mix(in srgb, var(--c-success) 10%, transparent); }
.string-list--dont .string-list__mark { color: var(--c-danger); background: color-mix(in srgb, var(--c-danger) 10%, transparent); }
.string-list__input { padding: 7px 10px; font-size: var(--fs-sm); }
.string-list__add { display: flex; gap: 8px; }
.string-list__add .input { padding: 7px 10px; font-size: var(--fs-sm); }
</style>
