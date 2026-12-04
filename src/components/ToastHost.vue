<script setup>
import { toastState, dismissToast } from '../lib/toast.js'
import AppIcon from './AppIcon.vue'
</script>

<template>
  <div class="toast-host">
    <div v-for="t in toastState.items" :key="t.id" class="toast" :class="t.type">
      <span class="t-ico">
        <AppIcon :name="t.type === 'success' ? 'check-circle' : t.type === 'error' ? 'x-circle' : t.type === 'warn' ? 'alert-circle' : 'cloud'" :size="19" />
      </span>
      <div class="t-msg">
        <div>{{ t.message }}</div>
        <button v-if="t.actionText" class="t-action" @click="t.onAction?.(); dismissToast(t.id)">{{ t.actionText }}</button>
      </div>
      <button class="btn-link" style="padding:0" @click="dismissToast(t.id)"><AppIcon name="x" :size="15" /></button>
    </div>
  </div>
</template>
