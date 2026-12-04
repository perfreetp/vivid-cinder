import http from 'node:http'
import { db, REACTION_THRESHOLD, DAY_START, DAY_END, todayStr, addDays, diffDays } from './db.js'
import { seed } from './seed.js'
import { ensureCarryOver } from './carryover.js'

seed() // 首次启动自动灌入演示数据

const PORT = process.env.PORT || 3100

// ---------- 工具 ----------
function json(res, code, data) {
  const body = JSON.stringify(data)
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  })
  res.end(body)
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', (c) => { raw += c; if (raw.length > 1e6) req.destroy() })
    req.on('end', () => {
      if (!raw) return resolve({})
      try { resolve(JSON.parse(raw)) } catch { reject(new Error('请求体不是合法 JSON')) }
    })
    req.on('error', reject)
  })
}
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)

// 计算若干日期内,同舱时间重叠的疗次 id 集合
function conflictsForDates(dates) {
  const ids = new Set()
  const stmt = db.prepare('SELECT id, cabin_id, start_min, duration_min FROM sessions WHERE date = ? ORDER BY cabin_id, start_min')
  for (const date of dates) {
    const rows = stmt.all(date)
    let prevCabin = -1
    let maxEnd = -1
    let maxId = -1
    for (const r of rows) {
      if (r.cabin_id !== prevCabin) { prevCabin = r.cabin_id; maxEnd = -1; maxId = -1 }
      if (r.start_min < maxEnd) {
        ids.add(r.id)
        if (maxId !== -1) ids.add(maxId)
      }
      if (r.start_min + r.duration_min > maxEnd) { maxEnd = r.start_min + r.duration_min; maxId = r.id }
    }
  }
  return [...ids]
}

const sessionDetail = db.prepare(`
  SELECT s.*, c.body_part, c.total_sessions, c.default_dose, c.patient_id,
         p.name AS patient_name, p.doctor_id, u.name AS doctor_name, cab.name AS cabin_name
  FROM sessions s
  JOIN courses c ON c.id = s.course_id
  JOIN patients p ON p.id = c.patient_id
  JOIN users u ON u.id = p.doctor_id
  JOIN cabins cab ON cab.id = s.cabin_id
  WHERE s.id = ?
`)

function dayStats(date) {
  const rows = db.prepare(`
    SELECT s.status, s.reaction_flag, s.reviewed, s.duration_min, s.cabin_id
    FROM sessions s WHERE s.date = ?
  `).all(date)
  const perCabin = {}
  let done = 0, flagged = 0, unreviewed = 0
  for (const r of rows) {
    perCabin[r.cabin_id] = perCabin[r.cabin_id] || { count: 0, minutes: 0 }
    perCabin[r.cabin_id].count++
    perCabin[r.cabin_id].minutes += r.duration_min
    if (r.status === 'done') done++
    if (r.reaction_flag) {
      flagged++
      if (!r.reviewed) unreviewed++
    }
  }
  return { date, total: rows.length, done, pending: rows.length - done, flagged, unreviewed, perCabin }
}

// ---------- 路由 ----------
const routes = []
const route = (method, pattern, handler) => {
  const keys = []
  const rx = new RegExp('^' + pattern.replace(/:[^/]+/g, (m) => { keys.push(m.slice(1)); return '([^/]+)' }) + '$')
  routes.push({ method, rx, keys, handler })
}

route('GET', '/api/meta', (req, res) => {
  json(res, 200, {
    users: db.prepare('SELECT id, name, role FROM users ORDER BY role, id').all(),
    cabins: db.prepare('SELECT id, name FROM cabins ORDER BY id').all(),
    reactionThreshold: REACTION_THRESHOLD,
    dayStart: DAY_START,
    dayEnd: DAY_END,
    today: todayStr(),
  })
})

route('GET', '/api/schedule', (req, res, q) => {
  const date = isDate(q.date) ? q.date : todayStr()
  const carried = ensureCarryOver(date.slice(0, 7))
  const sessions = db.prepare(`
    SELECT s.id, s.course_id, s.seq, s.cabin_id, s.date, s.start_min, s.duration_min,
           s.status, s.reaction_flag, s.reviewed, s.carried,
           c.body_part, c.total_sessions, p.name AS patient_name, p.id AS patient_id
    FROM sessions s
    JOIN courses c ON c.id = s.course_id
    JOIN patients p ON p.id = c.patient_id
    WHERE s.date = ?
    ORDER BY s.cabin_id, s.start_min
  `).all(date)
  json(res, 200, {
    date,
    carried,
    sessions,
    conflicts: conflictsForDates([date]),
    summary: db.prepare('SELECT date, submitted_by, submitted_at FROM summaries WHERE date = ?').get(date) || null,
  })
})

route('GET', '/api/sessions/:id', (req, res, q, p) => {
  const s = sessionDetail.get(p.id)
  if (!s) return json(res, 404, { error: '疗次不存在' })
  json(res, 200, s)
})

// 拖动/拉伸/改期: 移动后,同疗程后续疗次按天差自动顺延
route('PATCH', '/api/sessions/:id', async (req, res, q, p) => {
  const body = await readBody(req)
  const s = db.prepare('SELECT * FROM sessions WHERE id = ?').get(p.id)
  if (!s) return json(res, 404, { error: '疗次不存在' })

  const startMin = body.start_min ?? s.start_min
  const duration = body.duration_min ?? s.duration_min
  const cabinId = body.cabin_id ?? s.cabin_id
  const date = body.date ?? s.date
  if (!isDate(date)) return json(res, 400, { error: '日期格式错误' })
  if (!db.prepare('SELECT 1 FROM cabins WHERE id = ?').get(cabinId)) return json(res, 400, { error: '治疗舱不存在' })
  if (duration < 5 || duration > 120) return json(res, 400, { error: '时长需在 5~120 分钟之间' })
  if (startMin < DAY_START - 120 || startMin + duration > DAY_END + 120) {
    return json(res, 400, { error: '时间超出可排程范围' })
  }

  const dayDelta = diffDays(s.date, date)
  const affectedDates = new Set([s.date, date])
  const affected = []

  db.exec('BEGIN')
  try {
    db.prepare('UPDATE sessions SET date = ?, start_min = ?, duration_min = ?, cabin_id = ? WHERE id = ?')
      .run(date, startMin, duration, cabinId, s.id)
    affected.push(s.id)

    if (dayDelta !== 0) {
      const later = db.prepare('SELECT id, date FROM sessions WHERE course_id = ? AND seq > ? ORDER BY seq')
        .all(s.course_id, s.seq)
      const shift = db.prepare('UPDATE sessions SET date = ? WHERE id = ?')
      for (const row of later) {
        const nd = addDays(row.date, dayDelta)
        shift.run(nd, row.id)
        affected.push(row.id)
        affectedDates.add(row.date)
        affectedDates.add(nd)
      }
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }

  const getFull = db.prepare(`
    SELECT s.id, s.course_id, s.seq, s.cabin_id, s.date, s.start_min, s.duration_min,
           s.status, s.reaction_flag, s.reviewed, s.carried,
           c.body_part, c.total_sessions, p.name AS patient_name, p.id AS patient_id
    FROM sessions s JOIN courses c ON c.id = s.course_id JOIN patients p ON p.id = c.patient_id
    WHERE s.id = ?`)
  json(res, 200, {
    sessions: affected.map((id) => getFull.get(id)),
    conflicts: conflictsForDates([...affectedDates]),
  })
})

// 填写本次照射剂量与皮肤反应分级
route('PUT', '/api/sessions/:id/record', async (req, res, q, p) => {
  const body = await readBody(req)
  const s = db.prepare('SELECT * FROM sessions WHERE id = ?').get(p.id)
  if (!s) return json(res, 404, { error: '疗次不存在' })

  const dose = Number(body.dose)
  const grade = Number(body.reaction_grade)
  if (!(dose > 0 && dose <= 20)) return json(res, 400, { error: '剂量需在 0~20 J/cm² 之间' })
  if (!Number.isInteger(grade) || grade < 0 || grade > 4) return json(res, 400, { error: '反应分级需为 0~4 级' })

  const flag = grade >= REACTION_THRESHOLD ? 1 : 0
  const reviewed = flag ? (body.reviewed ? 1 : 0) : 0
  db.prepare(`UPDATE sessions SET status='done', dose=?, reaction_grade=?, reaction_flag=?,
              reviewed=?, note=?, done_at=? WHERE id=?`)
    .run(dose, grade, flag, reviewed, String(body.note || ''), new Date().toISOString(), s.id)

  json(res, 200, {
    session: sessionDetail.get(s.id),
    warn: flag && !reviewed ? `皮肤反应 ${grade} 级已达阈值(${REACTION_THRESHOLD}级),请复核确认` : null,
  })
})

// 医生视角: 自己患者当天排程 + 最近反应记录
route('GET', '/api/doctor/today', (req, res, q) => {
  const doctorId = Number(q.doctor_id)
  const date = isDate(q.date) ? q.date : todayStr()
  if (!doctorId) return json(res, 400, { error: '缺少 doctor_id' })
  ensureCarryOver(date.slice(0, 7))
  const schedule = db.prepare(`
    SELECT s.id, s.seq, s.date, s.start_min, s.duration_min, s.status, s.reaction_flag, s.reviewed,
           s.dose, s.reaction_grade, cab.name AS cabin_name,
           c.body_part, c.total_sessions, p.id AS patient_id, p.name AS patient_name
    FROM sessions s
    JOIN courses c ON c.id = s.course_id
    JOIN patients p ON p.id = c.patient_id
    JOIN cabins cab ON cab.id = s.cabin_id
    WHERE p.doctor_id = ? AND s.date = ?
    ORDER BY s.start_min
  `).all(doctorId, date)
  const reactions = db.prepare(`
    SELECT s.id, s.date, s.dose, s.reaction_grade, s.reaction_flag, s.reviewed, s.note, s.done_at,
           c.body_part, p.name AS patient_name
    FROM sessions s
    JOIN courses c ON c.id = s.course_id
    JOIN patients p ON p.id = c.patient_id
    WHERE p.doctor_id = ? AND s.status = 'done'
    ORDER BY s.done_at DESC LIMIT 50
  `).all(doctorId)
  json(res, 200, { date, schedule, reactions })
})

route('GET', '/api/patients', (req, res, q) => {
  const cond = q.doctor_id ? 'WHERE p.doctor_id = ' + Number(q.doctor_id) : ''
  json(res, 200, db.prepare(`
    SELECT p.id, p.name, p.gender, p.age, u.name AS doctor_name,
           COUNT(DISTINCT c.id) AS course_count,
           COALESCE(SUM(c.total_sessions), 0) AS total_sessions,
           COALESCE(SUM((SELECT COUNT(*) FROM sessions s WHERE s.course_id = c.id AND s.status = 'done')), 0) AS done_sessions
    FROM patients p
    JOIN users u ON u.id = p.doctor_id
    LEFT JOIN courses c ON c.patient_id = p.id
    ${cond}
    GROUP BY p.id ORDER BY p.id
  `).all())
})

route('GET', '/api/patients/:id/photos', (req, res, q, p) => {
  const patient = db.prepare('SELECT id, name FROM patients WHERE id = ?').get(p.id)
  if (!patient) return json(res, 404, { error: '患者不存在' })
  const photos = db.prepare('SELECT id, body_part, taken_at FROM photos WHERE patient_id = ? ORDER BY taken_at').all(p.id)
  json(res, 200, { patient, photos })
})

// 皮损照片: 服务端按需生成的占位 SVG(真实系统这里是照片文件)
route('GET', '/api/photos/:id', (req, res, q, p) => {
  const photo = db.prepare(`
    SELECT ph.*, pt.name AS patient_name FROM photos ph JOIN patients pt ON pt.id = ph.patient_id WHERE ph.id = ?
  `).get(String(p.id).replace(/\.svg$/, ''))
  if (!photo) return json(res, 404, { error: '照片不存在' })
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240">
  <defs><radialGradient id="g" cx="45%" cy="40%" r="75%">
    <stop offset="0%" stop-color="hsl(${photo.hue},45%,72%)"/>
    <stop offset="60%" stop-color="hsl(${photo.hue},40%,58%)"/>
    <stop offset="100%" stop-color="hsl(${(photo.hue + 30) % 360},35%,42%)"/>
  </radialGradient></defs>
  <rect width="320" height="240" fill="url(#g)"/>
  <ellipse cx="${120 + (photo.id * 37) % 120}" cy="${90 + (photo.id * 53) % 80}" rx="${18 + (photo.id * 7) % 22}" ry="${12 + (photo.id * 11) % 16}" fill="hsl(${(photo.hue + 340) % 360},55%,45%)" opacity="0.55"/>
  <text x="12" y="24" font-family="sans-serif" font-size="13" fill="rgba(255,255,255,.92)">${photo.patient_name} · ${photo.body_part}</text>
  <text x="12" y="228" font-family="sans-serif" font-size="11" fill="rgba(255,255,255,.75)">${photo.taken_at} · 皮损照 #${photo.id}</text>
</svg>`
  res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*' })
  res.end(svg)
})

// 管理员: 各舱占用 + 患者剩余次数
route('GET', '/api/admin/overview', (req, res, q) => {
  const date = isDate(q.date) ? q.date : todayStr()
  ensureCarryOver(date.slice(0, 7))
  const cabins = db.prepare(`
    SELECT cab.id, cab.name,
           COUNT(s.id) AS session_count,
           COALESCE(SUM(s.duration_min), 0) AS occupied_min,
           COALESCE(SUM(CASE WHEN s.status='done' THEN 1 ELSE 0 END), 0) AS done_count
    FROM cabins cab LEFT JOIN sessions s ON s.cabin_id = cab.id AND s.date = ?
    GROUP BY cab.id ORDER BY cab.id
  `).all(date).map(c => ({ ...c, capacity_min: DAY_END - DAY_START, utilization: Math.round((c.occupied_min / (DAY_END - DAY_START)) * 100) }))
  const remaining = db.prepare(`
    SELECT p.id AS patient_id, p.name AS patient_name, u.name AS doctor_name,
           c.id AS course_id, c.body_part, c.total_sessions,
           (SELECT COUNT(*) FROM sessions s WHERE s.course_id = c.id AND s.status = 'done') AS done_sessions
    FROM courses c JOIN patients p ON p.id = c.patient_id JOIN users u ON u.id = p.doctor_id
    ORDER BY (c.total_sessions - done_sessions) DESC
  `).all().map(r => ({ ...r, remaining: r.total_sessions - r.done_sessions }))
  const summaries = db.prepare(`
    SELECT sm.date, sm.submitted_at, u.name AS submitted_by_name, sm.stats
    FROM summaries sm JOIN users u ON u.id = sm.submitted_by ORDER BY sm.date DESC LIMIT 14
  `).all()
  json(res, 200, { date, cabins, remaining, summaries })
})

// 技师下班前提交当日汇总
route('POST', '/api/summary', async (req, res) => {
  const body = await readBody(req)
  const date = isDate(body.date) ? body.date : todayStr()
  const userId = Number(body.user_id)
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId)
  if (!user || user.role === 'doctor') return json(res, 403, { error: '仅技师或管理员可提交当日汇总' })
  const stats = dayStats(date)
  db.prepare(`INSERT INTO summaries (date, submitted_by, stats, submitted_at) VALUES (?, ?, ?, ?)
              ON CONFLICT(date) DO UPDATE SET submitted_by=excluded.submitted_by, stats=excluded.stats, submitted_at=excluded.submitted_at`)
    .run(date, userId, JSON.stringify(stats), new Date().toISOString())
  json(res, 200, { stats, submitted_by: user.name })
})

route('GET', '/api/summary', (req, res, q) => {
  const date = isDate(q.date) ? q.date : todayStr()
  const row = db.prepare(`
    SELECT sm.*, u.name AS submitted_by_name FROM summaries sm JOIN users u ON u.id = sm.submitted_by WHERE sm.date = ?
  `).get(date)
  json(res, 200, row ? { ...row, stats: JSON.parse(row.stats) } : null)
})

// ---------- 启动 ----------
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
    if (req.method === 'OPTIONS') return json(res, 204, null)
    for (const r of routes) {
      if (r.method !== req.method) continue
      const m = url.pathname.match(r.rx)
      if (!m) continue
      const params = {}
      r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]) })
      const query = Object.fromEntries(url.searchParams)
      return await r.handler(req, res, query, params)
    }
    json(res, 404, { error: `接口不存在: ${req.method} ${url.pathname}` })
  } catch (e) {
    console.error(e)
    json(res, 500, { error: e.message || '服务器内部错误' })
  }
})

server.listen(PORT, () => console.log(`光疗排程模拟接口已启动: http://localhost:${PORT}`))
