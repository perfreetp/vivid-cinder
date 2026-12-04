import { createRouter, createWebHashHistory } from 'vue-router'
import { useSessionStore } from './stores/session.js'
import { useRecordsStore } from './stores/records.js'
import AppLayout from './components/AppLayout.vue'

export const router = createRouter({
  // hash 路由：本地静态托管 / 断网刷新都不会打到服务器路径
  history: createWebHashHistory(),
  routes: [
    { path: '/login', name: 'login', component: () => import('./views/LoginView.vue'), meta: { public: true, title: '登录' } },
    {
      path: '/',
      component: AppLayout,
      children: [
        { path: '', redirect: '/dashboard' },
        { path: 'dashboard', name: 'dashboard', component: () => import('./views/DashboardView.vue'), meta: { title: '工作台', icon: 'dashboard' } },
        { path: 'records', name: 'records', component: () => import('./views/RecordsView.vue'), meta: { title: '申报记录', icon: 'file-text' } },
        { path: 'records/new/:bizType', name: 'record-new', component: () => import('./views/RecordEditView.vue'), meta: { title: '现场抄录', icon: 'edit' } },
        { path: 'records/:id/edit', name: 'record-edit', component: () => import('./views/RecordEditView.vue'), meta: { title: '修改记录', icon: 'edit' } },
        { path: 'records/:id', name: 'record-detail', component: () => import('./views/RecordDetailView.vue'), meta: { title: '申报详情', icon: 'file-text' } },
        { path: 'board', name: 'board', component: () => import('./views/BoardView.vue'), meta: { title: '偏差考核看板', icon: 'bar-chart' } },
        { path: 'settlement', name: 'settlement', component: () => import('./views/SettlementListView.vue'), meta: { title: '结算对账', icon: 'receipt', roles: ['hq'] } },
        { path: 'settlement/:id', name: 'settlement-detail', component: () => import('./views/SettlementDetailView.vue'), meta: { title: '结算单核对', icon: 'receipt', roles: ['hq'] } },
        { path: 'sync', name: 'sync', component: () => import('./views/SyncCenterView.vue'), meta: { title: '同步中心', icon: 'sync' } },
        { path: 'conflicts', name: 'conflicts', component: () => import('./views/ConflictsView.vue'), meta: { title: '冲突处理', icon: 'git-merge' } }
      ]
    },
    { path: '/:pathMatch(.*)*', redirect: '/dashboard' }
  ],
  scrollBehavior() { return { top: 0 } }
})

router.beforeEach(async (to) => {
  const session = useSessionStore()
  if (!to.meta.public && !session.user) return { name: 'login' }
  if (to.name === 'login' && session.user) return { name: 'dashboard' }
  if (to.meta.roles && session.user && !to.meta.roles.includes(session.user.role)) return { name: 'dashboard' }
  if (session.user) {
    const records = useRecordsStore()
    if (!records.loaded) {
      try { await records.load() } catch (e) { console.error('IDB 加载失败', e) }
    }
  }
  return true
})
