/**
 * 接口封装：同源 /api（开发期由 Vite 代理到 Node 服务，生产期由 Express 托管）。
 * 登录令牌与用户信息保存在 localStorage。
 */
const TOKEN_KEY = 'yyb_token';
const USER_KEY = 'yyb_user';

export const tokenStore = {
  get token() { return localStorage.getItem(TOKEN_KEY) || ''; },
  get user() {
    try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch { return null; }
  },
  set(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },
  clear() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }
};

export class ApiError extends Error {
  constructor(message, { status, code, data } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

async function request(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const token = tokenStore.token;
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch('/api' + path, { ...options, headers });
  } catch (networkErr) {
    throw new ApiError('无法连接本地接口服务，请确认 Node 服务已启动（server，端口 3001/3217）', {
      status: 0, code: 'NETWORK', data: null
    });
  }

  let data = null;
  const text = await res.text();
  if (text) {
    try { data = JSON.parse(text); } catch { data = { raw: text }; }
  }

  if (!res.ok) {
    throw new ApiError(data?.error || `请求失败（HTTP ${res.status}）`, {
      status: res.status, code: data?.code || 'HTTP_ERROR', data
    });
  }
  return data;
}

export const api = {
  login(username, password) {
    return request('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) });
  },
  me() { return request('/auth/me'); },
  logout() { return request('/auth/logout', { method: 'POST' }).catch(() => {}); },
  meta() { return request('/meta'); },
  myRows() { return request('/rows/mine'); },
  allRows(assigneeId) {
    return request('/rows' + (assigneeId ? `?assigneeId=${assigneeId}` : ''));
  },
  submit(payload, { simulateFail = false } = {}) {
    return request('/submissions', {
      method: 'POST',
      body: JSON.stringify(payload),
      headers: simulateFail ? { 'x-simulate-fail': '1' } : {}
    });
  },
  submissions(params = {}) {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== null)).toString();
    return request('/submissions' + (q ? `?${q}` : ''));
  },
  changes(params = {}) {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== null)).toString();
    return request('/changes' + (q ? `?${q}` : ''));
  },
  summary() { return request('/summary'); },
  review(batchId, decision, comment) {
    return request('/chief/review', { method: 'POST', body: JSON.stringify({ batchId, decision, comment }) });
  },
  concurrentEdit(rowIds) {
    return request('/demo/concurrent-edit', { method: 'POST', body: JSON.stringify({ rowIds }) });
  }
};
