import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

// 前端开发服务器 5173，/api 代理到本地模拟接口服务 3100。
// 生产演示时由 server/server.js 同时托管 dist 与 /api（单端口 3100）。
export default defineConfig({
  plugins: [
    vue(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'favicon.svg'],
      devOptions: { enabled: false },
      manifest: {
        name: '电力现货申报现场抄录系统',
        short_name: '现货申报',
        description: '电厂现场离线抄录机组申报曲线与偏差说明，联网自动同步总部',
        lang: 'zh-CN',
        theme_color: '#0b2a5b',
        background_color: '#f2f5fa',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon-maskable.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' }
        ]
      },
      workbox: {
        // 应用壳全部预缓存，断网可打开
        globPatterns: ['**/*.{js,css,html,svg,ico,png,woff,woff2,webmanifest}'],
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            // 只读的基础数据 / 看板曲线 / 结算单：网络优先，失败用缓存，保证弱网可看
            urlPattern: /\/api\/(sites|site-status|overview|users|curves|settlement|assessment)/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'pes-api-read',
              networkTimeoutSeconds: 4,
              expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 7 },
              cacheableResponse: { statuses: [0, 200] }
            }
          },
          {
            urlPattern: /\.(?:svg|png|ico|woff2?)$/,
            handler: 'CacheFirst',
            options: { cacheName: 'pes-assets', expiration: { maxEntries: 60 } }
          }
        ]
      }
    })
  ],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3100',
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1200
  }
})
