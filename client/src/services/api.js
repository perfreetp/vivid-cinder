const TOKEN_KEY = 'patrol:auth';

export function getToken() {
  try {
    return JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null')?.token || null;
  } catch {
    return null;
  }
}

async function request(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
      ...options.headers,
    },
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = new Error(data?.error?.message || `请求失败 (${res.status})`);
    err.status = res.status;
    err.code = data?.error?.code;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) }),

  login: (username, password) => request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  }),
  me: () => request('/auth/me'),
  points: () => request('/points'),
  activeInstance: (date) => request(`/shifts/active-instance${date ? `?date=${date}` : ''}`),
  openConflicts: () => request('/conflicts?status=open'),
  resolveConflict: (id, decision) => request(`/conflicts/${id}/resolve`, {
    method: 'POST',
    body: JSON.stringify({ decision }),
  }),
  shiftStatus: (date) => request(`/duty/shift-status${date ? `?date=${date}` : ''}`),
  tracks: (shiftInstanceId) =>
    request(`/duty/tracks${shiftInstanceId ? `?shiftInstanceId=${encodeURIComponent(shiftInstanceId)}` : ''}`),
  alarms: () => request('/alarms'),
  createAlarm: (body) => request('/alarms', { method: 'POST', body: JSON.stringify(body) }),
  transitionAlarm: (id, action) => request(`/alarms/${id}/transition`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  }),
  handovers: () => request('/handovers'),
  createHandover: (body) => request('/handovers', { method: 'POST', body: JSON.stringify(body) }),
  sentinels: () => request('/auth/sentinels'),
  version: () => request('/version'),

  /** multipart 上传打卡记录，409 由调用方按 err.status 分支处理 */
  uploadRecord(formData) {
    return request('/records', { method: 'POST', body: formData });
  },

  /** 带鉴权头拉取图片 Blob（对方冲突照片、merged 照片） */
  async authBlob(path) {
    const res = await fetch(path, {
      headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {},
    });
    if (!res.ok) throw new Error(`图片加载失败 (${res.status})`);
    return res.blob();
  },
};
