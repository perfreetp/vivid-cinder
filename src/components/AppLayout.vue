<script setup>
import { ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSessionStore } from '../stores/session.js'
import { useSyncStore } from '../stores/sync.js'
import { useRecordsStore } from '../stores/records.js'
import { getSite } from '../../shared/domain.mjs'
import AppIcon from './AppIcon.vue'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const sync = useSyncStore()
const records = useRecordsStore()

const sidebarOpen = ref(false)
const userMenuOpen = ref(false)

const siteName = computed(() => (session.siteId ? getSite(session.siteId)?.name || session.siteId : '总部结算组'))
const conflictCount = computed(() => records.conflicts.length)

const navGroups = computed(() => {
  const groups = [
    {
      label: '现场作业',
      items: [
        { to: '/dashboard', label: '工作台', icon: 'dashboard' },
        { to: '/records', label: '申报记录', icon: 'file-text' },
        { to: '/records/new/declaration', label: '机组申报单', icon: 'curve', match: (p) => p.startsWith('/records/new/declaration') },
        { to: '/records/new/deviation', label: '偏差说明单', icon: 'deviation', match: (p) => p.startsWith('/records/new/deviation') },
        { to: '/records/new/application', label: '业务申请单', icon: 'apply', match: (p) => p.startsWith('/records/new/application') }
      ]
    },
    {
      label: '考核与结算',
      items: [
        { to: '/board', label: '偏差考核看板', icon: 'bar-chart' },
        ...(session.isHq ? [{ to: '/settlement', label: '结算对账', icon: 'receipt' }] : [])
      ]
    },
    {
      label: '同步与数据',
      items: [
        { to: '/sync', label: '同步中心', icon: 'sync' },
        { to: '/conflicts', label: '冲突处理', icon: 'git-merge', badge: conflictCount.value }
      ]
    }
  ]
  return groups
})

function isActive(item) {
  if (item.match) return item.match(route.path)
  if (item.to === '/records') return route.path.startsWith('/records') && !route.path.startsWith('/records/new')
  return route.path === item.to
}

async function manualSync() {
  if (!sync.online) {
    router.push('/sync')
    return
  }
  await sync.syncNow()
}

function logout() {
  userMenuOpen.value = false
  session.logout()
  router.push('/login')
}

function switchUser() {
  userMenuOpen.value = false
  session.logout()
  router.push('/login')
}

function closeSidebar() { sidebarOpen.value = false }
</script>

<template>
  <div class="app-shell">
    <div class="sidebar-mask" :class="{ show: sidebarOpen }" @click="closeSidebar"></div>
    <aside class="sidebar" :class="{ open: sidebarOpen }">
      <div class="sidebar-brand">
        <div class="brand-mark">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
            <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z" fill="#fff" opacity=".95"/>
          </svg>
        </div>
        <div class="brand-txt">
          <b>现货申报抄录系统</b>
          <span>Power Spot Field Terminal</span>
        </div>
      </div>

      <nav class="nav-scroll">
        <template v-for="g in navGroups" :key="g.label">
          <div class="nav-group-label">{{ g.label }}</div>
          <router-link
            v-for="item in g.items"
            :key="item.to"
            :to="item.to"
            class="nav-item"
            :class="{ 'router-link-active': isActive(item) }"
            @click="closeSidebar"
          >
            <span class="nav-ico"><AppIcon :name="item.icon" :size="19" /></span>
            <span class="nav-label">{{ item.label }}</span>
            <span v-if="item.badge" class="nav-badge">{{ item.badge }}</span>
          </router-link>
        </template>
      </nav>

      <div class="nav-foot">
        <div><span class="pwa-dot"></span>Workbox 离线壳已启用</div>
        <div>IndexedDB 本地库 · 模拟接口 :3100</div>
        <div style="margin-top:6px; opacity:.7">v1.0 · 现场 / 总部共用</div>
      </div>
    </aside>

    <div class="main-wrap">
      <header class="topbar">
        <button class="icon-btn menu-toggle" @click="sidebarOpen = true" aria-label="菜单">
          <AppIcon name="menu" :size="20" />
        </button>
        <div style="min-width:0">
          <div class="page-title">{{ route.meta.title || '电力现货申报' }}</div>
          <div class="page-sub">{{ siteName }} · {{ session.user?.title }}</div>
        </div>
        <div class="topbar-spacer"></div>

        <button
          class="online-pill"
          :class="sync.demoOffline ? 'demo' : sync.online ? 'online' : 'offline'"
          title="点击进入同步中心"
          @click="router.push('/sync')"
        >
          <span class="pulse"></span>
          <span class="pill-text">{{ sync.demoOffline ? '模拟断网' : sync.online ? '已联网' : '离线' }}</span>
        </button>

        <button class="icon-btn" :title="sync.syncing ? '同步中…' : '立即同步'" @click="manualSync">
          <AppIcon name="sync" :size="19" :class="{ spin: sync.syncing }" />
        </button>

        <button class="icon-btn" title="冲突处理" @click="router.push('/conflicts')">
          <AppIcon name="git-merge" :size="19" />
          <span v-if="conflictCount" class="dot-badge">{{ conflictCount }}</span>
        </button>

        <div style="position:relative">
          <button class="user-chip" @click="userMenuOpen = !userMenuOpen">
            <span class="avatar">{{ session.user?.name?.slice(0, 1) }}</span>
            <span class="u-meta">
              <span class="u-name">{{ session.user?.name }}</span><br />
              <span class="u-role">{{ session.isHq ? '总部结算组' : '现场交易员' }}</span>
            </span>
            <AppIcon name="chevron-down" :size="15" class="muted" />
          </button>
          <template v-if="userMenuOpen">
            <div style="position:fixed; inset:0; z-index:45" @click="userMenuOpen = false"></div>
            <div class="user-menu" style="position:absolute; right:0; top:calc(100% + 8px); z-index:46; width:210px">
              <div style="padding:12px 14px; border-bottom:1px solid var(--line)">
                <div style="font-weight:700">{{ session.user?.name }}</div>
                <div class="small muted">{{ session.user?.title }}</div>
              </div>
              <button class="um-item" @click="switchUser"><AppIcon name="user" :size="16" /> 切换身份</button>
              <button class="um-item danger" @click="logout"><AppIcon name="logout" :size="16" /> 退出登录</button>
            </div>
          </template>
        </div>
      </header>

      <div v-if="!sync.online" class="offline-bar">
        <AppIcon name="wifi-off" :size="17" />
        <span>
          {{ sync.demoOffline ? '当前为「模拟断网」模式：' : '网络不可用：' }}
          录入与草稿已实时写入本机 IndexedDB，恢复网络后将自动同步，刷新页面数据也不丢失。
        </span>
        <button v-if="sync.demoOffline" class="btn btn-sm btn-ghost" style="margin-left:auto" @click="sync.setDemoOffline(false)">恢复联网</button>
      </div>

      <main class="content">
        <router-view v-slot="{ Component }">
          <transition name="page" mode="out-in">
            <component :is="Component" />
          </transition>
        </router-view>
      </main>
    </div>
  </div>
</template>

<style scoped>
.user-menu {
  background: #fff; border: 1px solid var(--line); border-radius: 12px;
  box-shadow: var(--shadow-lg); overflow: hidden;
}
.um-item {
  width: 100%; display: flex; align-items: center; gap: 9px; padding: 11px 14px;
  background: none; border: none; cursor: pointer; font-size: 13.5px; color: var(--ink-2); text-align: left;
}
.um-item:hover { background: var(--brand-soft); color: var(--brand-dark); }
.um-item.danger:hover { background: var(--red-soft); color: var(--red); }
.offline-bar {
  display: flex; align-items: center; gap: 10px; margin: 14px 22px 0;
  padding: 10px 16px; border-radius: 10px; font-size: 13px;
  background: var(--amber-soft); border: 1px solid #f0d9b0; color: #8a5206;
}
.page-enter-active, .page-leave-active { transition: opacity .14s ease, transform .14s ease; }
.page-enter-from { opacity: 0; transform: translateY(6px); }
.page-leave-to { opacity: 0; }
@media (max-width: 900px) {
  .offline-bar { margin: 10px 14px 0; flex-wrap: wrap; }
}
</style>
