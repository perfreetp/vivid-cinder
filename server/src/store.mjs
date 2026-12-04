// 极简 JSON 文件持久化（模拟服务端数据库）+ 事件 JSONL 追加日志
import fs from 'node:fs'
import path from 'node:path'
import { DATA_DIR } from './audio-seed.mjs'
import { buildSeedDb } from './seed-data.mjs'

const DB_FILE = path.join(DATA_DIR, 'db.json')
const EVENTS_FILE = path.join(DATA_DIR, 'events.jsonl')

let db = null

export function loadDb() {
  if (db) return db
  fs.mkdirSync(DATA_DIR, { recursive: true })
  if (fs.existsSync(DB_FILE)) {
    try {
      db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))
      if (!db || !Array.isArray(db.cases)) throw new Error('db.json 结构无效')
      return db
    } catch (err) {
      console.warn('[store] db.json 读取失败，重新播种：', err.message)
    }
  }
  db = buildSeedDb()
  saveDb()
  return db
}

export function saveDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  const tmp = DB_FILE + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8')
  fs.renameSync(tmp, DB_FILE)
}

export function appendEvent(rec) {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.appendFileSync(EVENTS_FILE, JSON.stringify(rec) + '\n', 'utf8')
}

export function readEvents(limit = 500) {
  if (!fs.existsSync(EVENTS_FILE)) return []
  const lines = fs.readFileSync(EVENTS_FILE, 'utf8').split(/\r?\n/).filter(Boolean)
  const items = []
  for (const line of lines) {
    try { items.push(JSON.parse(line)) } catch { /* 跳过损坏行 */ }
  }
  return items.slice(-limit)
}

export const PATHS = { DB_FILE, EVENTS_FILE }
