// IndexedDB 封装：本地药材库、发件箱、媒体、冲突、本地版本链
const DB_NAME = 'herb-survey-db';
const DB_VERSION = 1;

export const STORES = {
  HERBS: 'herbs',       // 本地药材记录（含本地修订状态）
  OUTBOX: 'outbox',     // 待同步操作队列（FIFO）
  MEDIA: 'media',       // 本地照片/语音 Blob
  CONFLICTS: 'conflicts', // 冲突条目
  REVISIONS: 'revisions', // 本地版本链
};

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.HERBS)) db.createObjectStore(STORES.HERBS, { keyPath: 'herbUid' });
      if (!db.objectStoreNames.contains(STORES.OUTBOX)) {
        const s = db.createObjectStore(STORES.OUTBOX, { keyPath: 'opId' });
        s.createIndex('seq', 'seq', { unique: true });
        s.createIndex('herbUid', 'herbUid');
      }
      if (!db.objectStoreNames.contains(STORES.MEDIA)) db.createObjectStore(STORES.MEDIA, { keyPath: 'mediaId' });
      if (!db.objectStoreNames.contains(STORES.CONFLICTS)) db.createObjectStore(STORES.CONFLICTS, { keyPath: 'conflictUid' });
      if (!db.objectStoreNames.contains(STORES.REVISIONS)) {
        const s = db.createObjectStore(STORES.REVISIONS, { keyPath: 'id', autoIncrement: true });
        s.createIndex('herbUid', 'herbUid');
        s.createIndex('rev', ['herbUid', 'rev'], { unique: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(storeName, mode = 'readonly') {
  return openDb().then((db) => db.transaction(storeName, mode).objectStore(storeName));
}

function requestToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbPut(storeName, value) {
  const store = await tx(storeName, 'readwrite');
  return requestToPromise(store.put(value));
}

export async function idbGet(storeName, key) {
  const store = await tx(storeName);
  return requestToPromise(store.get(key));
}

export async function idbGetAll(storeName) {
  const store = await tx(storeName);
  return requestToPromise(store.getAll());
}

export async function idbDelete(storeName, key) {
  const store = await tx(storeName, 'readwrite');
  return requestToPromise(store.delete(key));
}

export async function idbClear(storeName) {
  const store = await tx(storeName, 'readwrite');
  return requestToPromise(store.clear());
}

export async function idbGetAllByIndex(storeName, indexName, value) {
  const store = await tx(storeName);
  return requestToPromise(store.index(indexName).getAll(value));
}

// 发件箱按 seq 严格 FIFO
export async function getOutboxOrdered() {
  const all = await idbGetAll(STORES.OUTBOX);
  return all.sort((a, b) => a.seq - b.seq);
}

let seqCounter = null;
export async function nextSeq() {
  if (seqCounter === null) {
    const all = await idbGetAll(STORES.OUTBOX);
    seqCounter = all.reduce((m, o) => Math.max(m, o.seq || 0), 0);
  }
  seqCounter += 1;
  return seqCounter;
}

export async function resetDb() {
  if (dbPromise) (await dbPromise).close();
  dbPromise = null;
  await new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = resolve;
    req.onerror = () => reject(req.error);
    req.onblocked = resolve;
  });
}
