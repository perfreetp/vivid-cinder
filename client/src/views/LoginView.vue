<script setup>
import { onMounted, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()

onMounted(() => auth.fetchUsers())

const groups = computed(() => {
  const order = [['tech', '光疗技师'], ['doctor', '医生'], ['admin', '管理员']]
  return order.map(([role, label]) => ({
    role,
    label,
    users: auth.users.filter((u) => u.role === role),
  }))
})

function choose(user) {
  auth.login(user)
  router.push(route.query.redirect || auth.homePath)
}
</script>

<template>
  <div class="login-page">
    <div class="card login-card">
      <h2>选择身份登录</h2>
      <p class="muted">本地演示环境,点击任意账号即可进入对应角色工作台。</p>
      <div v-for="g in groups" :key="g.role" class="group">
        <div class="group-label">{{ g.label }}</div>
        <div class="user-list">
          <button v-for="u in g.users" :key="u.id" class="user-btn" @click="choose(u)">{{ u.name }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.login-page { display: flex; justify-content: center; padding: 60px 16px; }
.login-card { width: 520px; max-width: 100%; }
.group { margin-top: 16px; }
.group-label { font-size: 13px; color: var(--muted); margin-bottom: 8px; }
.user-list { display: flex; flex-wrap: wrap; gap: 8px; }
.user-btn { padding: 8px 18px; }
</style>
