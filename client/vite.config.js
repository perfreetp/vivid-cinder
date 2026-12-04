import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        runtimeCaching: [
          {
            // API 不走缓存：离线时由 IndexedDB 层接管，保证数据一致性
            urlPattern: /\/api\//,
            handler: 'NetworkOnly',
          },
          {
            // 已上传的媒体文件：缓存优先，离线也能回看照片/听语音
            urlPattern: /\/api\/media\//,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'herb-media', expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 } },
          },
        ],
      },
      manifest: {
        name: '普查采药记录',
        short_name: '采药记录',
        description: '中医药文化普查队离线优先药材采集与识药记录',
        theme_color: '#2f6b3f',
        background_color: '#f4f7f2',
        display: 'standalone',
        start_url: '/',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
  preview: {
    port: 5273,
    strictPort: true,
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
  test: {
    globals: true,
  },
});
