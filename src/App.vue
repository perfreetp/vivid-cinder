<script setup>
import { computed } from 'vue'
import { useRoute, useRouter, RouterView, RouterLink } from 'vue-router'
import Icon from './components/Icon.vue'
import { useThemeStore } from './stores/theme'
import { useRoleStore } from './stores/role'
import { useToastStore } from './stores/toast'

const theme = useThemeStore()
const roleStore = useRoleStore()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()

const navItems = [
  { to: '/', name: '选题总览', icon: 'calendar', match: (p) => p === '/' },
  { to: '/editor', name: '编排工作台', icon: 'edit', match: (p) => p.startsWith('/editor') },
  { to: '/review', name: '审核台', icon: 'chat', match: (p) => p.startsWith('/review') },
  { to: '/library', name: '素材库', icon: 'book', match: (p) => p.startsWith('/library') }
]

const role = computed({
  get: () => roleStore.role,
  set: (v) => roleStore.setRole(v)
})

function switchRole(v) {
  roleStore.setRole(v)
  toast.push(`已切换为${v === 'reviewer' ? '审核人 · 沈砚' : '编辑 · 林晚'}视角`, 'info', 1800)
  if (v === 'reviewer' && route.path.startsWith('/editor')) router.push('/review')
  if (v === 'editor' && route.path.startsWith('/review')) router.push('/editor')
}
</script>

<template>
  <header class="app-header">
    <RouterLink to="/" class="brand">
      <span class="brand__seal">节</span>
      <span class="brand__text">
        <span class="brand__name">节气养生编排系统</span>
        <span class="brand__sub">中医馆 · 博物馆宣教平台</span>
      </span>
    </RouterLink>

    <nav class="app-nav">
      <RouterLink v-for="item in navItems" :key="item.to" :to="item.to"
        :class="{ 'router-link-active': item.match(route.path) }">
        <Icon :name="item.icon" :size="15" style="margin-right: 6px; vertical-align: -2px" />{{ item.name }}
      </RouterLink>
    </nav>

    <div class="header-actions">
      <div class="segmented role-switch" role="group" aria-label="角色切换">
        <button :class="{ 'is-active': role === 'editor' }" @click="switchRole('editor')">
          <Icon name="edit" :size="14" />编辑
        </button>
        <button :class="{ 'is-active': role === 'reviewer' }" @click="switchRole('reviewer')">
          <Icon name="chat" :size="14" />审核人
        </button>
      </div>

      <button class="btn btn--icon" :title="theme.mode === 'light' ? '切换暗色工作台' : '切换亮色工作台'"
        @click="theme.toggleMode()">
        <Icon :name="theme.mode === 'light' ? 'moon' : 'sun'" :size="17" />
      </button>
    </div>
  </header>

  <RouterView />

  <div class="toast-host">
    <TransitionGroup name="toast">
      <div v-for="t in toast.items" :key="t.id" class="toast" :class="`toast--${t.type}`">
        <Icon :name="t.type === 'success' ? 'checkCircle' : t.type === 'error' ? 'x' : 'spark'" :size="16" />
        <span>{{ t.message }}</span>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.role-switch button { padding-inline: 10px; }
.toast-enter-active, .toast-leave-active { transition: all .28s var(--ease-out); }
.toast-enter-from { opacity: 0; transform: translateY(14px); }
.toast-leave-to { opacity: 0; transform: translateY(8px); }
@media (max-width: 640px) {
  .role-switch button { padding-inline: 8px; }
  .role-switch button .icon { display: none; }
}
</style>
