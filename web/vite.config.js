import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// 墨册采编前端：React + Workbox（vite-plugin-pwa 封装）+ IndexedDB
// 开发模式：5173 端口，/api 与 /uploads 代理到 Node 服务 8787
// 生产模式：npm run build 后由 Node 服务（server/server.js）直接托管 web/dist
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png'],
      manifest: {
        name: '墨册 · 品牌画册外勤采编系统',
        short_name: '墨册采编',
        description: '印厂/客户现场离线录入开本、纸张、图片、文案与批注，回网自动同步',
        lang: 'zh-CN',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#f4f0e6',
        theme_color: '#1f2a24',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest,woff2}'],
        cleanupOutdatedCaches: true,
        navigateFallback: '/index.html',
        runtimeCaching: [
          {
            // 线上引导数据：网络优先，超时/离线时回退缓存（编辑本身走 IndexedDB，不依赖此缓存）
            urlPattern: /^\/api\/(bootstrap|health|export)/,
            handler: 'NetworkFirst',
            method: 'GET',
            options: {
              cacheName: 'moceshu-api-get',
              networkTimeoutSeconds: 3,
              expiration: { maxEntries: 40, maxAgeSeconds: 60 * 60 * 6 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // 版面图片： stale-while-revalidate，离线可看已加载过的图
            urlPattern: /\/uploads\//,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'moceshu-uploads',
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: {
        enabled: true,
        type: 'module',
      },
    }),
  ],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8791', changeOrigin: true },
      '/uploads': { target: 'http://127.0.0.1:8791', changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
  },
});
