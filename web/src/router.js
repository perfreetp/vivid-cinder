import { createRouter, createWebHashHistory } from 'vue-router';
import { auth, homeRoute } from './auth.js';

// 使用 hash 路由：Express 静态托管与任意刷新都不需要服务端 fallback 配置
const routes = [
  { path: '/login', name: 'login', component: () => import('./views/Login.vue'), meta: { public: true, title: '登录' } },
  { path: '/workbench', name: 'workbench', component: () => import('./views/Workbench.vue'), meta: { roles: ['proofreader'], title: '校样核对工作台' } },
  { path: '/dashboard', name: 'dashboard', component: () => import('./views/Dashboard.vue'), meta: { roles: ['chief'], title: '主编终审汇总' } },
  { path: '/history', name: 'history', component: () => import('./views/History.vue'), meta: { title: '提交与修改记录' } },
  { path: '/', redirect: () => homeRoute() },
  { path: '/:pathMatch(.*)*', redirect: () => homeRoute() }
];

const router = createRouter({
  history: createWebHashHistory(),
  routes
});

router.beforeEach((to) => {
  if (to.meta.public) {
    if (auth.token && to.name === 'login') return homeRoute();
    return true;
  }
  if (!auth.token) return { name: 'login', query: { redirect: to.fullPath } };
  if (to.meta.roles && !to.meta.roles.includes(auth.user?.role)) {
    return homeRoute();
  }
  return true;
});

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · 滨江年鉴校样系统` : '《滨江年鉴》版面校样核对系统';
});

export default router;
