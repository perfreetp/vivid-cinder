<script setup>
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from './stores/auth'
import { useMetaStore } from './stores/meta'

const auth = useAuthStore()
const meta = useMetaStore()
const router = useRouter()

onMounted(() => meta.load())

const navItems = computed(() => {
  const role = auth.currentUser?.role
  const items = []
  if (role === 'tech' || role === 'admin') items.push({ to: '/schedule', label: '排程看板' })
  if (role === 'doctor') items.push({ to: '/doctor', label: '我的患者' })
  if (role === 'admin') items.push({ to: '/admin', label: '运营总览' })
  items.push({ to: '/photos', label: '皮损照片' })
  return items
})

const roleName = computed(() => ({ tech: '技师', doctor: '医生', admin: '管理员' }[auth.currentUser?.role] || ''))

function logout() {
  auth.logout()
  router.push('/login')
}
</script>

<template>
  <header class="topbar">
    <div class="brand">光疗中心 · 疗程排程</div>
    <nav v-if="auth.currentUser" class="nav">
      <router-link v-for="item in navItems" :key="item.to" :to="item.to" class="nav-link">
        {{ item.label }}
      </router-link>
    </nav>
    <div class="grow" />
    <template v-if="auth.currentUser">
      <span class="tag">{{ roleName }}</span>
      <span class="user-name">{{ auth.currentUser.name }}</span>
      <button @click="logout">切换账号</button>
    </template>
  </header>
  <router-view v-slot="{ Component }">
    <component :is="Component" />
  </router-view>
</template>

<style scoped>
.topbar {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 0 20px;
  height: 52px;
  background: var(--panel);
  border-bottom: 1px solid var(--border);
  position: sticky;
  top: 0;
  z-index: 50;
}
.brand { font-weight: 700; font-size: 15px; color: var(--primary-dark); white-space: nowrap; }
.nav { display: flex; gap: 4px; }
.nav-link {
  padding: 6px 12px;
  border-radius: 8px;
  text-decoration: none;
  color: var(--muted);
  font-size: 14px;
}
.nav-link:hover { background: #f1f5f9; color: var(--text); }
.nav-link.router-link-active { background: #eff6ff; color: var(--primary); font-weight: 600; }
.user-name { font-weight: 600; }
</style>
