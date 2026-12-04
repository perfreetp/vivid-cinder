<script setup>
import { computed } from 'vue'
import CurveEditor from './CurveEditor.vue'
import CurveChart from './CurveChart.vue'
import AppIcon from './AppIcon.vue'
import { displayFieldValue } from '../lib/format.js'
import { HOUR_LABELS } from '../../shared/domain.mjs'

const props = defineProps({
  schema: { type: Object, required: true },
  form: { type: Object, required: true },
  ctx: { type: Object, default: () => ({}) },
  errors: { type: Object, default: () => ({}) },
  showErrors: { type: Boolean, default: false },
  readonly: { type: Boolean, default: false }
})
const emit = defineEmits(['change'])

function set(key, value) {
  props.form[key] = value
  emit('change', key)
}

function errorOf(key) {
  return props.showErrors ? props.errors[key] : ''
}

function isVisible(field) {
  if (typeof field.visibleWhen === 'function') return !!field.visibleWhen(props.form, props.ctx)
  return true
}

function isRequired(field) {
  return field.required || (typeof field.requiredWhen === 'function' && field.requiredWhen(props.form, props.ctx))
}

function optionsOf(field) {
  if (field.options) return field.options
  if (field.optionsFrom === 'declarations') {
    const recs = (props.ctx.records || []).filter((r) => r.bizType === 'declaration')
    return recs.map((r) => {
      const unit = props.ctx.site?.units?.find((u) => u.id === r.unitId)
      return {
        value: r.id,
        label: `${r.payload?.tradeDate || ''} · ${unit?.name || r.unitId} · ${r.id.replace(/^rec-?/, '').slice(-8)}${r.status === 'returned' ? '（退回）' : ''}`
      }
    })
  }
  return []
}

function computedText(field) {
  let v
  if (typeof field.compute === 'function') v = field.compute(props.form, props.ctx)
  else v = props.form[field.key]
  if (typeof v === 'number') return `${Number(v).toLocaleString('zh-CN', { maximumFractionDigits: 2 })}${field.unit ? ' ' + field.unit : ''}`
  return v ?? '—'
}

function selectLabel(field, value) {
  return displayFieldValue(field, value, props.ctx)
}
</script>

<template>
  <div class="form-grid">
    <template v-for="field in schema.fields" :key="field.key">
      <div v-if="isVisible(field)" class="form-field" :class="{ 'span-2': field.span === 2 || field.type === 'curve' }">
        <!-- 只读模式 -->
        <template v-if="readonly">
          <div class="form-label">{{ field.label }}</div>
          <!-- 曲线只读：大图 -->
          <div v-if="field.type === 'curve'" class="panel-pad" style="padding:12px 14px">
            <CurveChart
              :series="[{ name: '申报曲线', color: '#1769e0', points: form[field.key] || [] }]"
              :capacity="ctx.unit?.capacity || 0"
              :height="300"
            />
          </div>
          <div v-else-if="field.type === 'checkbox'" class="form-readonly">{{ form[field.key] ? '是' : '否' }}</div>
          <div v-else-if="field.type === 'computed'" class="form-readonly" style="font-weight:700; color:var(--brand-dark)">{{ computedText(field) }}</div>
          <div v-else class="form-readonly" :class="{ empty: form[field.key] === null || form[field.key] === undefined || form[field.key] === '' }">
            {{ selectLabel(field, form[field.key]) }}
          </div>
        </template>

        <!-- 编辑模式 -->
        <template v-else>
          <label class="form-label">
            <span v-if="isRequired(field)" class="req">*</span>{{ field.label }}
            <span v-if="field.help && !errorOf(field.key)" class="hint">{{ field.help }}</span>
          </label>

          <!-- 24 时段曲线编辑器 -->
          <CurveEditor
            v-if="field.type === 'curve'"
            :model-value="form[field.key] || Array(24).fill(0)"
            :capacity="ctx.unit?.capacity || 0"
            :unit-name="ctx.unit?.name || '机组'"
            @update:model-value="(v) => set(field.key, v)"
          />

          <!-- 多行文本 -->
          <textarea
            v-else-if="field.type === 'textarea'"
            class="form-control" :class="{ invalid: errorOf(field.key) }"
            :rows="field.rows || 3"
            :placeholder="field.placeholder"
            :value="form[field.key] ?? ''"
            @input="set(field.key, $event.target.value)"
          ></textarea>

          <!-- 下拉 -->
          <div v-else-if="field.type === 'select'" class="select-wrap">
            <select
              class="form-control" :class="{ invalid: errorOf(field.key) }"
              :value="form[field.key] ?? ''"
              @change="set(field.key, $event.target.value === '' ? '' : (typeof optionsOf(field)[0]?.value === 'number' ? Number($event.target.value) : $event.target.value))"
            >
              <option v-if="!isRequired(field)" value="">请选择</option>
              <option v-for="opt in optionsOf(field)" :key="String(opt.value)" :value="opt.value">{{ opt.label }}</option>
            </select>
          </div>

          <!-- 勾选 -->
          <label v-else-if="field.type === 'checkbox'" class="checkbox-row">
            <input type="checkbox" :checked="!!form[field.key]" @change="set(field.key, $event.target.checked)" />
            <span>{{ field.label }}</span>
          </label>

          <!-- 数字 -->
          <input
            v-else-if="field.type === 'number'"
            type="number" class="form-control" :class="{ invalid: errorOf(field.key) }"
            :min="field.min" :max="field.max" :step="field.step ?? 'any'"
            :placeholder="field.placeholder || (field.unit ? '单位：' + field.unit : '')"
            :value="form[field.key] ?? ''"
            @input="set(field.key, $event.target.value === '' ? null : Number($event.target.value))"
          />

          <!-- 日期 -->
          <input
            v-else-if="field.type === 'date'" type="date"
            class="form-control" :class="{ invalid: errorOf(field.key) }"
            :value="form[field.key] ?? ''"
            @input="set(field.key, $event.target.value)"
          />

          <!-- 普通文本 -->
          <input
            v-else
            type="text" class="form-control" :class="{ invalid: errorOf(field.key) }"
            :placeholder="field.placeholder"
            :value="form[field.key] ?? ''"
            @input="set(field.key, $event.target.value)"
          />

          <div v-if="errorOf(field.key)" class="field-error">
            <AppIcon name="alert-circle" :size="14" /> {{ errorOf(field.key) }}
          </div>
        </template>
      </div>
    </template>
  </div>
</template>
