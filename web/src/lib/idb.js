// 极简 Promise 化 IndexedDB 封装
// 库：moceshu-field v1
//  stores:
//   kv      { k: string, v: any }                     全局设置（clientId/author/forceOffline/seq）
//   pages   { pageNo: number, ...page }                服务端画册版面缓存（离线可浏览/校验）
//   fields  { key: `${pageNo}::${field}`, ... }       按页序号+字段的本地版本与当前值
//   queue   { id: string, seq: number, ...op }         待发/回放队列（创建顺序）
//   blobs   { id: string, blob: Blob, name, mime }    替换图片的本地二进制
const DB_NAME = 'moceshu-field';
const DB_VERSION = 1;

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'k' });
      if (!db.objectStoreNames.contains('pages')) db.createObjectStore('pages', { keyPath: 'pageNo' });
      if (!db.objectStoreNames.contains('fields')) db.createObjectStore('fields', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('queue')) {
        const q = db.createObjectStore('queue', { keyPath: 'id' });
        q.createIndex('seq', 'seq', { unique: true });
        q.createIndex('status', 'status');
      }
      if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode = 'readonly') {
  return openDB().then((db) => {
    const t = db.transaction(store, mode);
    return { t, store: t.objectStore(store) };
  });
}

function reqAsPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const idb = {
  async get(store, key) {
    const { store: s } = await tx(store);
    return reqAsPromise(s.get(key));
  },
  async set(store, value) {
    const { t, store: s } = await tx(store, 'readwrite');
    await reqAsPromise(s.put(value));
    return new Promise((resolve, reject) => { t.oncomplete = () => resolve(value); t.onerror = () => reject(t.error); });
  },
  async bulkSet(store, values) {
    if (!values.length) return;
    const { t, store: s } = await tx(store, 'readwrite');
    for (const v of values) s.put(v);
    await new Promise((resolve, reject) => { t.oncomplete = () => resolve(); t.onerror = () => reject(t.error); });
  },
  async del(store, key) {
    const { t, store: s } = await tx(store, 'readwrite');
    await reqAsPromise(s.delete(key));
    return new Promise((resolve, reject) => { t.oncomplete = () => resolve(); t.onerror = () => reject(t.error); });
  },
  async all(store) {
    const { store: s } = await tx(store);
    return reqAsPromise(s.getAll());
  },
  async clear(store) {
    const { t, store: s } = await tx(store, 'readwrite');
    await reqAsPromise(s.clear());
    return new Promise((resolve, reject) => { t.oncomplete = () => resolve(); t.onerror = () => reject(t.error); });
  },
  async clearAll() {
    for (const name of ['kv', 'pages', 'fields', 'queue', 'blobs']) await this.clear(name);
  },
};

export async function kvGet(k, fallback = null) {
  const row = await idb.get('kv', k);
  return row ? row.v : fallback;
}
export async function kvSet(k, v) {
  await idb.set('kv', { k, v });
  return v;
}
