import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// 后端接口地址：默认本地 3001；若端口被占用可用 YYB_API_PORT 指定
const apiPort = process.env.YYB_API_PORT || '3001';

export default defineConfig({
  plugins: [vue()],
  server: {
    host: '127.0.0.1',
    port: Number(process.env.YYB_WEB_PORT || 5173),
    strictPort: false,
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${apiPort}`,
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 1500
  }
});
