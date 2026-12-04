// 端到端冒烟：对本地模拟服务走一遍完整工作流
// 用法：
//   npm run smoke                 —— 进程内自动挂载 mock 处理器（随机端口，无需另起服务）
//   MOCK_URL=http://127.0.0.1:8791 npm run smoke   —— 对独立 mock 服务（npm run mock）运行
//   MOCK_URL=http://127.0.0.1:5173 npm run smoke   —— 对 Vite dev 服务（含 mock 插件）运行
import http from 'node:http'
import { handleRequest } from '../server/mock-api.js'

let BASE = process.env.MOCK_URL || ''
let embeddedServer = null

if (!BASE) {
  await new Promise((resolve, reject) => {
    embeddedServer = http.createServer((req, res) => {
      handleRequest(req, res)
        .then((handled) => {
          if (!handled && !res.writableEnded) {
            res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' })
            res.end(JSON.stringify({ error: `Not Found: ${req.method} ${req.url}` }))
          }
        })
        .catch((err) => { if (!res.writableEnded) { res.writeHead(500); res.end(String(err)) } })
    })
    embeddedServer.on('error', reject)
    embeddedServer.listen(0, '127.0.0.1', () => {
      BASE = `http://127.0.0.1:${embeddedServer.address().port}`
      resolve()
    })
  })
}
console.log(`[smoke] target: ${BASE}`)

let pass = 0
let fail = 0
function assert(cond, msg) {
  if (cond) { pass++; console.log(`  ✓ ${msg}`) }
  else { fail++; console.error(`  ✗ ${msg}`) }
}
async function j(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-User-Role': 'reviewer', 'X-User-Name': 'smoke-tester' },
    body: body ? JSON.stringify(body) : undefined
  })
  const text = await res.text()
  let data
  try { data = JSON.parse(text) } catch { data = text }
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 300)}`)
  return data
}

const run = async () => {
  console.log('1) 健康检查与基础数据')
  const health = await j('GET', '/api/health')
  assert(health.ok === true, 'mock 服务健康')
  const terms = await j('GET', '/api/terms')
  assert(terms.terms.length === 24, `二十四节气数量=24（实际 ${terms.terms.length}）`)

  console.log('2) 素材分页拉取')
  const herbs = await j('GET', '/api/materials?type=herb&page=1&pageSize=8')
  assert(herbs.total === 36, `药材总数=36（实际 ${herbs.total}）`)
  assert(herbs.items.length === 8, `首页 8 条（实际 ${herbs.items.length}）`)
  assert(herbs.totalPages === 5, `总页数=5（实际 ${herbs.totalPages}）`)
  assert(Array.isArray(herbs.categories) && herbs.categories.length >= 5, `返回分类筛选项（${herbs.categories.length} 个）`)
  const herbsLast = await j('GET', '/api/materials?type=herb&page=5&pageSize=8')
  assert(herbsLast.items.length === 4, `末页 4 条（实际 ${herbsLast.items.length}）`)
  const search = await j('GET', '/api/materials?type=herb&q=当归')
  assert(search.items.some((h) => h.name === '当归'), '搜索「当归」命中')
  const formulas = await j('GET', '/api/materials?type=formula&page=1&pageSize=6')
  assert(formulas.total === 14 && formulas.items.length === 6, `方剂分页 14 条/首页 6（实际 ${formulas.total}/${formulas.items.length}）`)
  const foods = await j('GET', '/api/materials?type=food&page=1&pageSize=9')
  assert(foods.total === 28, `食单总数=28（实际 ${foods.total}）`)

  console.log('3) 内容包获取（按节气自动生成六区块）')
  const got = await j('GET', '/api/packages/by-term/xiaoxue')
  const pkg = got.package
  assert(pkg.blocks.length === 6, `六个区块（实际 ${pkg.blocks.length}）`)
  assert(pkg.blocks.map((b) => b.type).join(',') === 'title,intro,herbs,formula,lifestyle,food', '区块类型与顺序正确')
  assert(pkg.blocks.every((b) => ['compact', 'cozy', 'spacious'].includes(b.density)), '密度字段合法')
  assert(Object.keys(got.cards.herbs).length >= 4, `药材卡片数据已解析（${Object.keys(got.cards.herbs).length}）`)
  assert(Object.keys(got.cards.formulas).length === 1, '方剂卡片数据已解析')

  console.log('4) 编辑保存 → 提交审核')
  pkg.blocks[1].data.text = '【冒烟测试修改】小雪导语已更新。'
  const saved = await j('PUT', `/api/packages/${pkg.id}`, { blocks: pkg.blocks, theme: { mode: 'dark', brand: 'celadon', preset: 'ink-celadon' } })
  assert(saved.package.theme.mode === 'dark', '主题配置可保存（暗色·青瓷）')
  const submitted = await j('POST', `/api/packages/${pkg.id}/submit`)
  assert(submitted.package.status === 'pending' && submitted.package.round === 1, '提交后状态 pending / 第 1 轮')
  const locked = await fetch(BASE + `/api/packages/${pkg.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ blocks: pkg.blocks }) })
  assert(locked.status === 409, '待审核状态编辑锁定（409）')

  console.log('5) 审核人区块批注 → 退回')
  const c1 = await j('POST', `/api/packages/${pkg.id}/comments`, { blockId: 'blk-herbs', text: '药材卡片建议突出温肾类，肉桂放在第一位。', author: '审核·沈砚' })
  assert(!!c1.comment.id && c1.comment.blockId === 'blk-herbs', '区块批注已保存并锚定 blk-herbs')
  const returned = await j('POST', `/api/packages/${pkg.id}/return`, { note: '请核对药材季节性', comment: { blockId: 'blk-title', text: '主标题建议加上「温肾御寒」。' } })
  assert(returned.package.status === 'returned', '退回后状态 returned')
  assert(returned.package.comments.length === 2, `两条批注（含退回附带批注），实际 ${returned.package.comments.length}`)
  const resolved = await j('POST', `/api/comments/${c1.comment.id}/resolve`, { resolved: true })
  assert(resolved.comment.resolved === true, '批注可标记已处理')

  console.log('6) 编辑修改后重新提交 → 审核发布')
  pkg.blocks[2].data.herbIds = ['h-rougui', 'h-danggui', 'h-longyanrou', 'h-dazao']
  await j('PUT', `/api/packages/${pkg.id}`, { blocks: pkg.blocks })
  const resub = await j('POST', `/api/packages/${pkg.id}/submit`)
  assert(resub.package.status === 'pending' && resub.package.round === 2, '重新提交为第 2 轮 pending')
  const pub = await j('POST', `/api/packages/${pkg.id}/publish`)
  assert(pub.package.status === 'published', '发布后状态 published')
  assert(!!pub.artifacts.htmlUrl && !!pub.artifacts.dataUrl, '返回产物 URL')

  console.log('7) 静态预览与结构化数据包')
  const htmlRes = await fetch(BASE + pub.artifacts.htmlUrl)
  const html = await htmlRes.text()
  assert(htmlRes.status === 200 && html.includes('content-page'), '静态 HTML 可访问且含内容页结构')
  assert(html.includes('小雪') && html.includes('herb-grid') && html.includes('@container'), '静态 HTML 含节气内容、药材网格与容器断点')
  assert(html.includes('data-theme-mode="dark"') && html.includes('data-brand="celadon"'), '静态 HTML 内联发布时主题配置')
  const packet = await (await fetch(BASE + pub.artifacts.dataUrl)).json()
  assert(packet.schema === 'tcm-solar-content/v1', '数据包 schema 正确')
  assert(packet.blocks.length === 6 && packet.blocks[0].order === 0 && packet.blocks[5].order === 5, '数据包含区块顺序')
  assert(packet.cards.herbs.some((h) => h.id === 'h-rougui'), '数据包含卡片数据（调整后的药材）')
  assert(packet.theme.mode === 'dark' && packet.theme.brand === 'celadon', '数据包含主题配置')

  console.log('8) 队列与重置')
  const list = await j('GET', '/api/packages')
  assert(list.packages.some((p) => p.termId === 'xiaoxue' && p.status === 'published'), '队列列表反映发布状态')
  const reset = await j('POST', '/api/dev/reset')
  assert(reset.ok && reset.packages.includes('dongzhi') && reset.packages.includes('qiufen'), '演示数据可重置为内置示例')

  console.log(`\n冒烟结果：${pass} 通过，${fail} 失败`)
  process.exit(fail ? 1 : 0)
}

run().catch((e) => { console.error('冒烟脚本异常：', e); process.exit(1) })
