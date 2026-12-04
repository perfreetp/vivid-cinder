// 极简 IndexedDB 封装（Promise 化，无第三方依赖）
const DB_NAME = 'pes-field-db'
const DB_VERSION = 1

let dbPromise = null

export function openDb() {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('records')) {
        const store = db.createObjectStore('records', { keyPath: 'id' })
        store.createIndex('status', 'status', { unique: false })
        store.createIndex('siteId', 'siteId', { unique: false })
        store.createIndex('syncState', 'syncState', { unique: false })
      }
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' })
      if (!db.objectStoreNames.contains('logs')) {
        const logs = db.createObjectStore('logs', { keyPath: 'id' })
        logs.createIndex('at', 'at', { unique: false })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

function tx(db, store, mode = 'readonly') {
  return db.transaction(store, mode).objectStore(store)
}

function reqAsPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function idbPut(storeName, value) {
  const db = await openDb()
  // Pinia/Vue 的 reactive Proxy 直接交给 IndexedDB 结构化克隆会抛 DataCloneError，
  // 这里统一序列化为纯 JSON 对象（本系统记录均为可 JSON 序列化的数据）。
  const plain = value && typeof value === 'object' ? JSON.parse(JSON.stringify(value)) : value
  return reqAsPromise(tx(db, storeName, 'readwrite').put(plain))
}

export async function idbGet(storeName, key) {
  const db = await openDb()
  return reqAsPromise(tx(db, storeName).get(key))
}

export async function idbGetAll(storeName) {
  const db = await openDb()
  return reqAsPromise(tx(db, storeName).getAll())
}

export async function idbDelete(storeName, key) {
  const db = await openDb()
  return reqAsPromise(tx(db, storeName, 'readwrite').delete(key))
}

export async function metaGet(key, fallback = null) {
  const row = await idbGet('meta', key)
  return row ? row.value : fallback
}

export async function metaSet(key, value) {
  return idbPut('meta', { key, value })
}

export async function addLog(entry) {
  await idbPut('logs', entry)
}

export async function getLogs(limit = 60) {
  const all = await idbGetAll('logs')
  return all.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit)
}
