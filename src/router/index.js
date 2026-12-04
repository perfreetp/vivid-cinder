import { createRouter, createWebHistory } from 'vue-router'
import { useRoleStore } from '../stores/role'

const routes = [
  { path: '/', name: 'dashboard', component: () => import('../views/DashboardView.vue'), meta: { title: '选题总览' } },
  { path: '/editor/:termId?', name: 'editor', component: () => import('../views/EditorView.vue'), meta: { title: '内容编排' } },
  { path: '/review', name: 'review', component: () => import('../views/ReviewView.vue'), meta: { title: '审核台' } },
  { path: '/review/:termId', name: 'review-term', component: () => import('../views/ReviewView.vue'), meta: { title: '区块审核' } },
  { path: '/library', name: 'library', component: () => import('../views/LibraryView.vue'), meta: { title: '素材库' } },
  { path: '/published/:termId', name: 'published', component: () => import('../views/PublishedView.vue'), meta: { title: '已发布内容页' } },
  { path: '/:pathMatch(.*)*', redirect: '/' }
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior() { return { top: 0 } }
})

router.afterEach((to) => {
  document.title = `${to.meta.title || '节气养生'} · 中医药节气养生内容编排系统`
  // 进入工作台即同步对应角色视角，保证批注署名与接口身份一致
  const role = useRoleStore()
  if (to.name === 'editor') role.setRole('editor')
  else if (to.name === 'review' || to.name === 'review-term') role.setRole('reviewer')
})
