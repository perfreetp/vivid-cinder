import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { mockApiPlugin } from './server/mock-api.js'

// 开发与预览均启用本地模拟接口（/api/*）；也可单独 `npm run mock` 启动独立模拟服务
export default defineConfig({
  plugins: [vue(), mockApiPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: false,
    // 运行时数据与发布产物由模拟服务写入，不应触发前端 HMR 整页重载
    watch: {
      ignored: ['**/server/runtime/**', '**/server/output/**', '**/ui-shots/**', '**/npm-install.log']
    },
    proxy: {
      // 若使用独立 mock 服务（npm run mock，端口 8791），可取消下面注释走代理
      // '/api': { target: 'http://127.0.0.1:8791', changeOrigin: true }
    }
  },
  preview: {
    host: '0.0.0.0',
    port: 4173
  }
})
