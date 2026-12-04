// 接口客户端：所有写操作走 POST JSON；冲突以 ApiError.code='CONFLICT' 抛出
export class ApiError extends Error {
  constructor(message, kind = 'HTTP', status = 0, payload = null) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind; // 'NETWORK' | 'CONFLICT' | 'HTTP' | 'TIMEOUT'
    this.status = status;
    this.payload = payload;
  }
}

const REQUEST_TIMEOUT_MS = 20000;

async function request(path, options = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(path, {
      ...options,
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    });
  } catch (e) {
    if (e.name === 'AbortError') throw new ApiError('请求超时（20s），可能网络中断', 'TIMEOUT');
    throw new ApiError('无法连接接口服务（网络已断开或本地服务未启动），改动已保留在待发队列', 'NETWORK');
  } finally {
    clearTimeout(timer);
  }
  let json = null;
  const text = await res.text();
  if (text) {
    try { json = JSON.parse(text); } catch { json = { raw: text }; }
  }
  if (res.status === 409 && json?.code === 'CONFLICT') {
    throw new ApiError('同页同字段已被他人先修改', 'CONFLICT', 409, json.conflict);
  }
  if (!res.ok) {
    throw new ApiError(json?.error || `接口返回 ${res.status}`, 'HTTP', res.status, json);
  }
  return json;
}

export const api = {
  health: () => request('/api/health', { method: 'GET' }),
  bootstrap: () => request('/api/bootstrap', { method: 'GET' }),
  postOp: (op) => request('/api/ops', { method: 'POST', body: JSON.stringify(op) }),
  resolveConflict: (payload) => request('/api/ops/resolve', { method: 'POST', body: JSON.stringify(payload) }),
  demoRemoteEdit: (payload) => request('/api/demo/remote-edit', { method: 'POST', body: JSON.stringify(payload) }),
  finalize: (author) => request('/api/catalog/finalize', { method: 'POST', body: JSON.stringify({ author }) }),
  changesCsvUrl: () => '/api/export/changes.csv',
};
