<template>
  <router-view v-if="route.meta.public" />
  <div v-else class="app-shell">
    <aside class="sidebar">
      <div class="sidebar-brand">
        <div class="seal">鉴</div>
        <div class="brand-text">
          <div class="brand-title">滨江年鉴</div>
          <div class="brand-sub">版面校样核对系统</div>
        </div>
      </div>

      <nav class="sidebar-nav">
        <router-link v-if="auth.user?.role === 'proofreader'" to="/workbench" class="nav-item">
          <el-icon><EditPen /></el-icon>
          <span class="nav-label">校样核对工作台</span>
          <span v-if="stagedCount > 0" class="nav-badge">{{ stagedCount }}</span>
        </router-link>
        <router-link v-if="auth.user?.role === 'chief'" to="/dashboard" class="nav-item">
          <el-icon><DataAnalysis /></el-icon>
          <span class="nav-label">终审汇总</span>
        </router-link>
        <router-link to="/history" class="nav-item">
          <el-icon><Tickets /></el-icon>
          <span class="nav-label">提交与修改记录</span>
        </router-link>
      </nav>

      <div class="sidebar-user">
        <div class="user-avatar">{{ auth.user?.name?.slice(0, 1) || '?' }}</div>
        <div class="u-meta">
          <div class="u-name">{{ auth.user?.name }}
            <el-tag size="small" :type="auth.user?.role === 'chief' ? 'danger' : 'primary'" effect="dark" round style="transform: scale(0.85); transform-origin: left center;">
              {{ auth.user?.role === 'chief' ? '主编' : '校对员' }}
            </el-tag>
          </div>
          <div class="u-role">{{ auth.user?.title }} · {{ auth.user?.team }}</div>
        </div>
        <el-tooltip content="退出登录" placement="top">
          <el-icon class="logout-btn" @click="onLogout"><SwitchButton /></el-icon>
        </el-tooltip>
      </div>
    </aside>

    <main class="main-area">
      <header class="topbar">
        <div class="page-title">{{ route.meta.title || '版面校样核对' }}</div>
        <span class="env-pill"><span class="env-dot"></span>本地模拟服务 · Node + SQLite</span>
        <div class="topbar-spacer"></div>
        <div class="top-user">
          <el-icon><User /></el-icon>
          {{ auth.user?.name }}（{{ auth.user?.username }}）
        </div>
      </header>
      <section class="content">
        <router-view v-slot="{ Component }">
          <component :is="Component" class="page-enter" />
        </router-view>
      </section>
    </main>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessageBox, ElMessage } from 'element-plus';
import { auth, clearAuth } from './auth.js';
import { api } from './api.js';
import { stagingBus } from './staging-bus.js';

const route = useRoute();
const router = useRouter();
const stagedCount = ref(0);

onMounted(() => {
  // 工作台的暂存行数通过事件总线同步到侧边栏徽标
  stagingBus.on('count', (n) => { stagedCount.value = n; });
  stagedCount.value = stagingBus.count || 0;
});

async function onLogout() {
  try {
    await ElMessageBox.confirm('确定退出当前账号吗？本地未提交的暂存仍保留在本浏览器中。', '退出登录', {
      confirmButtonText: '退出', cancelButtonText: '取消', type: 'warning'
    });
  } catch { return; }
  await api.logout();
  clearAuth();
  ElMessage.success('已退出登录');
  router.push('/login');
}
</script>
