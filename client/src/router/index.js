import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth'

// 各模块拆包懒加载
const routes = [
  { path: '/login', name: 'login', component: () => import('../views/LoginView.vue'), meta: { public: true } },
  { path: '/schedule', name: 'schedule', component: () => import('../views/ScheduleView.vue'), meta: { roles: ['tech', 'admin'] } },
  { path: '/doctor', name: 'doctor', component: () => import('../views/DoctorView.vue'), meta: { roles: ['doctor'] } },
  { path: '/admin', name: 'admin', component: () => import('../views/AdminView.vue'), meta: { roles: ['admin'] } },
  { path: '/photos', name: 'photos', component: () => import('../views/PhotosView.vue'), meta: { roles: ['tech', 'doctor', 'admin'] } },
  { path: '/:pathMatch(.*)*', redirect: '/' },
  { path: '/', redirect: () => '/schedule' },
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
})

router.beforeEach((to) => {
  const auth = useAuthStore()
  if (to.meta.public) return true
  if (!auth.currentUser) return { name: 'login', query: { redirect: to.fullPath } }
  if (to.meta.roles && !to.meta.roles.includes(auth.currentUser.role)) {
    // 回到自己角色的首页
    return { path: auth.homePath }
  }
  return true
})
