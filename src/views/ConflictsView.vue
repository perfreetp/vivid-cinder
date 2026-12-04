<script setup>
import { computed } from 'vue'
import { useSyncStore } from '../stores/sync.js'
import { useRecordsStore } from '../stores/records.js'
import ConflictResolver from '../components/ConflictResolver.vue'
import AppIcon from '../components/AppIcon.vue'

const sync = useSyncStore()
const records = useRecordsStore()

const conflictCount = computed(() => records.conflicts.length)
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h2>冲突处理</h2>
        <div class="ph-sub">同一条申报记录被不同终端或人员修改时，逐条弹出左右差异，由你选择保留哪边</div>
      </div>
      <span class="spacer"></span>
      <button class="btn btn-ghost" @click="sync.syncNow()"><AppIcon name="sync" :size="16" :class="{ spin: sync.syncing }" /> 重新同步检测</button>
      <router-link class="btn btn-primary" to="/sync"><AppIcon name="git-merge" :size="16" /> 冲突演练 / 同步中心</router-link>
    </div>

    <div v-if="!conflictCount" class="panel">
      <div class="empty" style="padding:70px 20px">
        <div class="e-ico" style="width:72px;height:72px"><AppIcon name="check-circle" :size="38" class="tone-green" /></div>
        <h4 style="font-size:17px">当前没有冲突</h4>
        <p style="max-width:520px;margin:8px auto 0;line-height:1.9">
          当现场与总部（或另一终端）基于同一版本各自修改同一条记录时，同步会检测到版本冲突并在此逐条列出。
          你可以到「同步中心」使用「一键制造并发冲突」体验完整裁决流程。
        </p>
        <div class="flex gap-8" style="justify-content:center;margin-top:20px">
          <router-link class="btn btn-primary" to="/sync"><AppIcon name="terminal" :size="16" /> 前往同步中心演练</router-link>
          <router-link class="btn btn-ghost" to="/records"><AppIcon name="file-text" :size="16" /> 查看申报记录</router-link>
        </div>
      </div>
    </div>

    <div v-else class="panel panel-pad">
      <ConflictResolver />
    </div>
  </div>
</template>
