// 独立模拟服务入口：npm run mock → http://127.0.0.1:8787
// 前端默认通过 Vite 插件访问同源 /api；如需独立服务，可将 vite.config 中 proxy 打开并指向本端口
import http from 'node:http'
import { handleRequest } from './mock-api.js'

const PORT = Number(process.env.MOCK_PORT || 8791)
const HOST = process.env.MOCK_HOST || '127.0.0.1'

const server = http.createServer((req, res) => {
  handleRequest(req, res)
    .then((handled) => {
      if (!handled && !res.writableEnded) {
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ error: `Not Found: ${req.method} ${req.url}` }))
      }
    })
    .catch((err) => {
      if (!res.writableEnded) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ error: err.message }))
      }
    })
})

server.listen(PORT, HOST, () => {
  console.log(`[tcm-mock] 模拟接口服务已启动: http://${HOST}:${PORT}/api/health`)
  console.log('[tcm-mock] 素材分页: GET /api/materials?type=herb&page=1&pageSize=8')
  console.log('[tcm-mock] 发布产物: http://127.0.0.1:8791/static/qiufen/index.html')
})
