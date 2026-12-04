// 接口封装（Vite 代理 /api -> :4001）
async function request(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(payload.error || `请求失败 ${res.status}`);
    err.status = res.status;
    err.payload = payload;
    throw err;
  }
  return payload;
}

export const api = {
  meta: () => request('/api/meta'),
  listAssignments: () => request('/api/assignments'),
  createAssignment: (data) => request('/api/assignments', { method: 'POST', body: data }),
  updateAssignment: (id, data) => request(`/api/assignments/${id}`, { method: 'PUT', body: data }),
  deleteAssignment: (id) => request(`/api/assignments/${id}`, { method: 'DELETE' }),
  getDraft: (key) => request(`/api/drafts/${encodeURIComponent(key)}`),
  saveDraft: (key, data) => request(`/api/drafts/${encodeURIComponent(key)}`, { method: 'PUT', body: { data } }),
  clearDraft: (key) => request(`/api/drafts/${encodeURIComponent(key)}`, { method: 'DELETE' }),
  genEventCode: () => request('/api/event-code'),
  reset: () => request('/api/reset', { method: 'POST' }),
};
