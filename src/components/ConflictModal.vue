<script setup>
import { useSyncStore } from '../stores/sync.js'
import ConflictResolver from './ConflictResolver.vue'
import AppIcon from './AppIcon.vue'

const sync = useSyncStore()
</script>

<template>
  <div v-if="sync.conflictModalOpen" class="modal-mask" @click.self="sync.conflictModalOpen = false">
    <div class="modal" style="width:min(1080px,100%)">
      <div class="modal-head">
        <span class="tone-red"><AppIcon name="git-merge" :size="22" /></span>
        <div>
          <h3>同步冲突 · 逐条裁决</h3>
          <div class="small muted">同一条申报记录别人也改过，请选择保留哪边；处理完自动进入下一条</div>
        </div>
        <button class="icon-btn modal-close" title="稍后处理" @click="sync.conflictModalOpen = false">
          <AppIcon name="x" :size="18" />
        </button>
      </div>
      <div class="modal-body">
        <ConflictResolver />
      </div>
      <div class="modal-foot">
        <span class="small muted">冲突记录仍保存在本地，可随时在「冲突处理」页继续裁决</span>
        <span class="spacer"></span>
        <button class="btn btn-ghost btn-sm" @click="sync.conflictModalOpen = false">稍后处理</button>
      </div>
    </div>
  </div>
</template>
