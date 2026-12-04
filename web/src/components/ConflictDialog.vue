<template>
  <el-dialog
    :model-value="modelValue"
    title="提交冲突：部分行已被其他校样员修改"
    width="920px"
    top="6vh"
    :close-on-click-modal="false"
    :close-on-press-escape="!loading"
    @update:model-value="(v) => emit('update:modelValue', v)"
  >
    <el-alert type="warning" :closable="false" show-icon style="margin-bottom: 14px">
      <template #title>
        检测到 <b>{{ conflicts.length }}</b> 行在你打开清单后被别的校样员提交过新版本。
        请逐行决定：<b>覆盖</b>（以你的暂存值为准）或 <b>保留</b>（采用服务器上同事的修改，放弃该行本地改动）。
        未裁决的行不会提交；你的全部暂存在裁决完成前原样保留。
      </template>
    </el-alert>

    <div style="max-height: 52vh; overflow-y: auto; padding-right: 6px">
      <div
        v-for="c in conflicts"
        :key="c.rowId"
        class="conflict-card"
        :class="{
          'cc-resolved-overwrite': choices[c.rowId] === 'overwrite',
          'cc-resolved-keep': choices[c.rowId] === 'keep'
        }"
      >
        <div class="conflict-head">
          <span class="conflict-name">《{{ c.name }}》</span>
          <span class="conflict-section">{{ c.section }}</span>
          <el-tag size="small" type="danger" effect="plain">
            版本 v{{ c.baseVersion }} → v{{ c.currentVersion }}
          </el-tag>
          <span v-if="c.serverEditor" class="conflict-editor">
            <el-icon><UserFilled /></el-icon>
            {{ c.serverEditor.name }}（{{ c.serverEditor.team }}）于 {{ c.serverUpdatedAtText }} 修改
          </span>
        </div>

        <table class="diff-table">
          <thead>
            <tr>
              <th style="width: 130px">字段</th>
              <th>你的暂存值（基于 v{{ c.baseVersion }}）</th>
              <th>服务器最新值（v{{ c.currentVersion }}）</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="d in c.proposedChanges" :key="d.field">
              <td class="field-label">{{ d.label }}</td>
              <td>
                <span class="diff-old">{{ d.old }}</span>
                <span style="margin: 0 8px; color: #999">→</span>
                <span class="diff-new-mine">{{ d.new }}</span>
              </td>
              <td>
                <span class="diff-new-server">{{ serverValue(c, d.field) }}</span>
              </td>
            </tr>
          </tbody>
        </table>

        <div class="conflict-choice">
          <el-radio-group v-model="choices[c.rowId]" :disabled="loading">
            <el-radio value="overwrite">
              <span style="font-weight: 700; color: var(--primary)">覆盖</span>
              ：以我的修改（{{ mineSummary(c) }}）为准
            </el-radio>
            <el-radio value="keep">
              <span style="font-weight: 700; color: var(--ink-2)">保留服务器版</span>
              ：采用 {{ c.serverEditor?.name || '同事' }} 的修改，放弃本行我的改动
            </el-radio>
          </el-radio-group>
        </div>
      </div>
    </div>

    <template #footer>
      <div style="display: flex; align-items: center; gap: 10px">
        <el-button size="small" :disabled="loading" @click="setAll('overwrite')">全部覆盖</el-button>
        <el-button size="small" :disabled="loading" @click="setAll('keep')">全部保留</el-button>
        <span style="flex: 1"></span>
        <el-button @click="emit('update:modelValue', false)" :disabled="loading">返回继续核对</el-button>
        <el-button type="primary" :loading="loading" @click="onConfirm">
          按裁决结果统一提交
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { reactive, watch } from 'vue';
import { UserFilled } from '@element-plus/icons-vue';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  conflicts: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false }
});
const emit = defineEmits(['update:modelValue', 'confirm']);

const choices = reactive({});

watch(
  () => props.conflicts,
  (list) => {
    for (const c of list) {
      if (!choices[c.rowId]) choices[c.rowId] = 'overwrite'; // 默认以本人修改为准
    }
  },
  { immediate: true }
);

function serverValue(c, field) {
  return c.server?.[field] ?? '—';
}
function mineSummary(c) {
  return c.proposedChanges.map((d) => `${d.label}=${d.new}`).join('，');
}
function setAll(decision) {
  for (const c of props.conflicts) choices[c.rowId] = decision;
}
function onConfirm() {
  const resolutions = {};
  for (const c of props.conflicts) resolutions[c.rowId] = choices[c.rowId] || 'overwrite';
  emit('confirm', resolutions);
}
</script>
