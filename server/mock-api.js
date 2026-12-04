// 本地模拟接口：/api/* 业务接口 + /static/* 发布产物静态服务
// 同时导出 Vite 插件（dev / preview 均挂载）与独立 HTTP 服务复用的请求处理器
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  SOLAR_TERMS, HERBS, FORMULAS, FOODS, BRANDS, THEME_PRESETS,
  buildDefaultPackage, resolveCards, genId
} from './data.js'
import { writeArtifacts, OUTPUT_DIR } from './artifacts.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const RUNTIME_DIR = path.join(__dirname, 'runtime')
const DB_FILE = path.join(RUNTIME_DIR, 'db.json')
const MATERIALS = { herb: HERBS, formula: FORMULAS, food: FOODS }

const delay = (ms) => new Promise((r) => setTimeout(r, ms))

function seedDb() {
  const now = new Date().toISOString()
  // 预置一份“待审核”的冬至页面，让审核台开箱即有队列
  const dongzhi = buildDefaultPackage('dongzhi')
  dongzhi.status = 'pending'
  dongzhi.round = 1
  dongzhi.submittedAt = now
  dongzhi.history.push({ action: 'submit', by: dongzhi.editor, at: now, note: '提交审核（首轮）' })

  // 预置一份“已发布”的秋分页面并生成产物，便于直接查看静态预览与数据包
  const qiufen = buildDefaultPackage('qiufen')
  qiufen.status = 'published'
  qiufen.round = 2
  qiufen.submittedAt = now
  qiufen.reviewedAt = now
  qiufen.publishedAt = now
  qiufen.history.push({ action: 'submit', by: qiufen.editor, at: now, note: '提交审核' })
  qiufen.history.push({ action: 'publish', by: qiufen.reviewer, at: now, note: '审核通过并发布，生成静态页与小程序数据包' })
  qiufen.artifacts = writeArtifacts(qiufen)

  const db = { version: 1, createdAt: now, packages: { dongzhi: dongzhi, qiufen: qiufen } }
  fs.mkdirSync(RUNTIME_DIR, { recursive: true })
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8')
  return db
}

let db
try {
  db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))
  if (!db.packages) db = seedDb()
} catch {
  db = seedDb()
}

function persist() {
  fs.mkdirSync(RUNTIME_DIR, { recursive: true })
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8')
}

function sendJson(res, code, payload, headers = {}) {
  const body = JSON.stringify(payload)
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', ...headers })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', (chunk) => {
      raw += chunk
      if (raw.length > 4 * 1024 * 1024) { reject(new Error('body too large')); req.destroy() }
    })
    req.on('end', () => {
      if (!raw) return resolve({})
      try { resolve(JSON.parse(raw)) } catch (e) { reject(e) }
    })
    req.on('error', reject)
  })
}

function withCards(pkg) {
  return { package: pkg, cards: resolveCards(pkg) }
}

function summary(pkg) {
  return {
    id: pkg.id, termId: pkg.termId, termName: pkg.termName, termIndex: pkg.termIndex,
    season: pkg.season, status: pkg.status, round: pkg.round,
    updatedAt: pkg.updatedAt, submittedAt: pkg.submittedAt, publishedAt: pkg.publishedAt,
    commentCount: (pkg.comments || []).filter((c) => !c.resolved).length,
    commentTotal: (pkg.comments || []).length
  }
}

function paginate(list, page, pageSize) {
  const p = Math.max(1, Number(page) || 1)
  const ps = Math.min(50, Math.max(1, Number(pageSize) || 8))
  const start = (p - 1) * ps
  const items = list.slice(start, start + ps)
  return { items, total: list.length, page: p, pageSize: ps, totalPages: Math.ceil(list.length / ps), hasMore: start + ps < list.length }
}

function serveStatic(req, res, pathname) {
  const m = pathname.match(/^\/static\/([\w-]+)(?:\/([\w.-]+))?\/?$/)
  if (!m) return false
  const termId = m[1]
  const file = m[2] || 'index.html'
  if (!/^[\w.-]+$/.test(file)) return false
  const filePath = path.join(OUTPUT_DIR, termId, file)
  const root = path.join(OUTPUT_DIR, termId)
  if (!filePath.startsWith(root) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Artifact not found. 请先在审核台发布该节气内容。')
    return true
  }
  const ext = path.extname(filePath).toLowerCase()
  const type = ext === '.html' ? 'text/html; charset=utf-8' : ext === '.json' ? 'application/json; charset=utf-8' : 'application/octet-stream'
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' })
  fs.createReadStream(filePath).pipe(res)
  return true
}

export async function handleRequest(req, res) {
  const url = new URL(req.url, 'http://mock.local')
  const pathname = url.pathname
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-User-Role,X-User-Name'
  }
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return true }
  Object.entries(cors).forEach(([k, v]) => res.setHeader(k, v))

  if (serveStatic(req, res, pathname)) return true

  if (!pathname.startsWith('/api/')) return false

  const q = url.searchParams
  const route = pathname.replace(/^\/api/, '')
  const parts = route.split('/').filter(Boolean) // e.g. ['packages','pkg-lichun','comments']

  try {
    // ---------- 元数据 ----------
    if (route === '/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, service: 'tcm-solar-mock', time: new Date().toISOString() })
    }
    if (route === '/terms' && req.method === 'GET') {
      return sendJson(res, 200, { terms: SOLAR_TERMS, brands: BRANDS, themePresets: THEME_PRESETS })
    }

    // ---------- 素材分页拉取 ----------
    if (route === '/materials' && req.method === 'GET') {
      await delay(180) // 模拟网络分页延迟，便于呈现加载态
      const type = q.get('type') || 'herb'
      const list0 = MATERIALS[type]
      if (!list0) return sendJson(res, 400, { error: `未知素材类型: ${type}` })
      const kw = (q.get('q') || '').trim().toLowerCase()
      const category = q.get('category') || ''
      const season = q.get('season') || ''
      let list = list0
      if (category) list = list.filter((x) => x.category === category)
      if (season) list = list.filter((x) => (x.seasons || []).includes(season) || x.season === season)
      if (kw) list = list.filter((x) =>
        [x.name, x.pinyin, x.category, x.efficacy, x.source, x.ingredients, x.effect].filter(Boolean).join(' ').toLowerCase().includes(kw))
      const pageData = paginate(list, q.get('page'), q.get('pageSize'))
      pageData.categories = [...new Set(list0.map((x) => x.category).filter(Boolean))]
      return sendJson(res, 200, pageData)
    }

    if (parts[0] === 'materials' && parts.length === 3 && req.method === 'GET') {
      const [, type, id] = parts
      const item = (MATERIALS[type] || []).find((x) => x.id === id)
      return item ? sendJson(res, 200, { item }) : sendJson(res, 404, { error: '素材不存在' })
    }

    // ---------- 演示数据重置 ----------
    if (route === '/dev/reset' && req.method === 'POST') {
      try { fs.rmSync(OUTPUT_DIR, { recursive: true, force: true }) } catch { /* ignore */ }
      db = seedDb() // 重新播种（会顺带重新生成已发布示例的产物）
      return sendJson(res, 200, { ok: true, packages: Object.keys(db.packages) })
    }

    // ---------- 内容包列表 ----------
    if (route === '/packages' && req.method === 'GET') {
      const list = Object.values(db.packages)
        .sort((a, b) => a.termIndex - b.termIndex)
        .map(summary)
      return sendJson(res, 200, { packages: list })
    }

    // 按节气获取（不存在则按默认工厂创建）
    if (parts[0] === 'packages' && parts[1] === 'by-term' && parts[2] && req.method === 'GET') {
      const termId = parts[2]
      if (!SOLAR_TERMS.some((t) => t.id === termId)) return sendJson(res, 404, { error: '节气不存在' })
      if (!db.packages[termId]) {
        db.packages[termId] = buildDefaultPackage(termId)
        persist()
      }
      return sendJson(res, 200, withCards(db.packages[termId]))
    }

    // ---------- 单个内容包 ----------
    if (parts[0] === 'packages' && parts.length >= 2) {
      const pkg = db.packages[parts[1]] || Object.values(db.packages).find((p) => p.id === parts[1])
      if (!pkg) return sendJson(res, 404, { error: '内容页不存在' })

      if (parts.length === 2 && req.method === 'GET') return sendJson(res, 200, withCards(pkg))

      // 编辑保存（草稿 / 被退回状态可编辑）
      if (parts.length === 2 && req.method === 'PUT') {
        if (['pending', 'published'].includes(pkg.status)) {
          return sendJson(res, 409, { error: `当前状态为 ${pkg.status}，内容已锁定；审核退回后才可修改`, code: 'LOCKED' })
        }
        const body = await readBody(req)
        if (Array.isArray(body.blocks)) pkg.blocks = body.blocks
        if (body.theme) pkg.theme = { ...pkg.theme, ...body.theme }
        if (body.title) pkg.title = body.title
        pkg.updatedAt = new Date().toISOString()
        persist()
        return sendJson(res, 200, withCards(pkg))
      }

      // 提交审核
      if (parts[2] === 'submit' && req.method === 'POST') {
        if (!['draft', 'returned'].includes(pkg.status)) return sendJson(res, 409, { error: '仅草稿或被退回的内容可提交审核', code: 'BAD_STATE' })
        pkg.status = 'pending'
        pkg.round += 1
        pkg.submittedAt = new Date().toISOString()
        pkg.history.push({ action: 'submit', by: req.headers['x-user-name'] || pkg.editor, at: pkg.submittedAt, note: pkg.round > 1 ? `第${pkg.round}次提交（按批注修改后）` : '提交审核' })
        pkg.updatedAt = pkg.submittedAt
        persist()
        return sendJson(res, 200, withCards(pkg))
      }

      // 审核人就区块留批注
      if (parts[2] === 'comments' && req.method === 'POST') {
        const body = await readBody(req)
        if (!body.blockId || !String(body.text || '').trim()) return sendJson(res, 400, { error: '批注需要指定区块与内容' })
        const comment = {
          id: genId('cmt'), blockId: body.blockId, text: String(body.text).trim(),
          author: body.author || req.headers['x-user-name'] || pkg.reviewer,
          role: 'reviewer', createdAt: new Date().toISOString(), resolved: false
        }
        pkg.comments.push(comment)
        pkg.updatedAt = new Date().toISOString()
        persist()
        return sendJson(res, 200, { comment, package: withCards(pkg).package })
      }

      // 退回修改（可附带一条区块批注）
      if (parts[2] === 'return' && req.method === 'POST') {
        if (pkg.status !== 'pending') return sendJson(res, 409, { error: '仅待审核内容可退回', code: 'BAD_STATE' })
        const body = await readBody(req)
        if (body.comment && body.comment.blockId && String(body.comment.text || '').trim()) {
          pkg.comments.push({
            id: genId('cmt'), blockId: body.comment.blockId, text: String(body.comment.text).trim(),
            author: body.author || req.headers['x-user-name'] || pkg.reviewer, role: 'reviewer',
            createdAt: new Date().toISOString(), resolved: false, kind: 'return-note'
          })
        }
        pkg.status = 'returned'
        pkg.reviewedAt = new Date().toISOString()
        pkg.history.push({ action: 'return', by: req.headers['x-user-name'] || pkg.reviewer, at: pkg.reviewedAt, note: body.note || '审核退回，请按区块批注修改' })
        pkg.updatedAt = pkg.reviewedAt
        persist()
        return sendJson(res, 200, withCards(pkg))
      }

      // 审核通过并发布：生成静态预览 + 小程序数据包
      if (parts[2] === 'publish' && req.method === 'POST') {
        if (pkg.status !== 'pending') return sendJson(res, 409, { error: '仅待审核内容可发布', code: 'BAD_STATE' })
        const now = new Date().toISOString()
        pkg.status = 'published'
        pkg.reviewedAt = now
        pkg.publishedAt = now
        pkg.artifacts = writeArtifacts(pkg)
        pkg.history.push({ action: 'publish', by: req.headers['x-user-name'] || pkg.reviewer, at: now, note: '审核通过并发布，已生成静态预览与小程序数据包' })
        pkg.updatedAt = now
        persist()
        return sendJson(res, 200, { ...withCards(pkg), artifacts: pkg.artifacts })
      }
    }

    // 批注标记已处理 / 重新打开：/api/comments/:id/resolve
    if (parts[0] === 'comments' && parts[2] === 'resolve' && req.method === 'POST') {
      const body = await readBody(req)
      for (const pkg of Object.values(db.packages)) {
        const c = pkg.comments.find((x) => x.id === parts[1])
        if (c) {
          c.resolved = body.resolved !== false
          c.resolvedAt = new Date().toISOString()
          persist()
          return sendJson(res, 200, { comment: c })
        }
      }
      return sendJson(res, 404, { error: '批注不存在' })
    }

    return sendJson(res, 404, { error: `接口不存在: ${req.method} ${pathname}` })
  } catch (err) {
    return sendJson(res, 500, { error: err.message || '模拟服务内部错误' })
  }
}

// Vite 插件：dev 与 preview 都挂载同一套模拟接口
export function mockApiPlugin() {
  const middleware = (req, res, next) => {
    handleRequest(req, res).then((handled) => {
      if (!handled && typeof next === 'function') next()
    }).catch((err) => {
      if (typeof next === 'function') next(err)
      else { try { res.writeHead(500); res.end(String(err)) } catch { /* noop */ } }
    })
  }
  return {
    name: 'tcm-solar-mock-api',
    configureServer(server) { server.middlewares.use(middleware) },
    configurePreviewServer(server) { server.middlewares.use(middleware) }
  }
}
