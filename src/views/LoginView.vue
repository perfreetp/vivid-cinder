<script setup>
import { useRouter } from 'vue-router'
import { USERS } from '../../shared/domain.mjs'
import { useSessionStore } from '../stores/session.js'
import { useSyncStore } from '../stores/sync.js'
import AppIcon from '../components/AppIcon.vue'

const router = useRouter()
const session = useSessionStore()
const sync = useSyncStore()

function pick(u) {
  session.login(u)
  sync.init()
  router.push('/dashboard')
}

const feats = [
  { icon: 'hard-drive', title: '现场离线抄录', desc: '无网时曲线与偏差原因写入 IndexedDB，草稿自动保存、刷新不丢' },
  { icon: 'sync', title: '联网自动同步', desc: 'Workbox 离线壳 + 增量推送/拉取，基于版本号检测并发冲突' },
  { icon: 'git-merge', title: '冲突逐条裁决', desc: '同一条记录被别人改过，逐条弹出左右差异，选择保留哪边' },
  { icon: 'receipt', title: '考核与结算核对', desc: '曲线超限时段标注、偏差扣款明细、结算单一键导出对账清单' }
]
</script>

<template>
  <div class="login-page">
    <div class="login-hero">
      <div class="flex" style="align-items:center;gap:12px;position:relative;z-index:1">
        <div class="brand-mark" style="width:44px;height:44px;flex-basis:44px">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none"><path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z" fill="#fff"/></svg>
        </div>
        <div>
          <div style="color:#fff;font-size:17px;font-weight:800;letter-spacing:1px">电力现货申报现场抄录系统</div>
          <div style="color:#8fa6cf;font-size:12px;margin-top:2px">Power Spot Declaration · Field & HQ Shared</div>
        </div>
      </div>
      <h1>电厂现场没网也能录，<br />回到总部网络自动对账。</h1>
      <p>现场交易员按机组抄录 24 时段申报曲线与偏差原因，字段由业务配置驱动、容量超限即时拦截；总部结算组按站点汇总待同步条数，核对申报版本与偏差扣款。</p>
      <div class="login-feats">
        <div v-for="f in feats" :key="f.title" class="login-feat">
          <span class="lf-ico"><AppIcon :name="f.icon" :size="18" /></span>
          <div><b>{{ f.title }}</b><span>{{ f.desc }}</span></div>
        </div>
      </div>
    </div>

    <div class="login-panel">
      <div class="login-card">
        <h2>选择身份进入</h2>
        <div class="lc-sub">演示环境为模拟登录：现场交易员仅见本站点数据，总部结算组可见全部站点</div>

        <button v-for="u in USERS" :key="u.id" class="user-option" @click="pick(u)">
          <span class="avatar">{{ u.name.slice(0, 1) }}</span>
          <span>
            <span class="uo-name">{{ u.name }}</span><br />
            <span class="uo-title">{{ u.title }}</span>
          </span>
          <span class="uo-role">
            <span class="chip" :class="u.role === 'hq' ? 'purple' : 'blue'">{{ u.role === 'hq' ? '总部' : '现场' }}</span>
          </span>
        </button>

        <div class="login-note">
          前端：Vue 3 + Pinia + Vue Router + Workbox(vite-plugin-pwa) + IndexedDB<br />
          本地接口：<code>node server/server.js</code>（同步 / 冲突检测 / 结算）
        </div>
      </div>
    </div>
  </div>
</template>
