// 前后端共享的字段约定与工具
export const FIELD_FORMAT = 'format';
export const FIELD_PAPER = 'paper';

export const fieldKey = {
  image: (blockId) => `img:${blockId}`,
  text: (blockId) => `txt:${blockId}`,
  annotation: (annId) => `ann:${annId}`,
};

export function parseField(field) {
  const idx = String(field).indexOf(':');
  if (idx < 0) return { kind: field, id: null };
  return { kind: field.slice(0, idx), id: field.slice(idx + 1) };
}

export function fieldLabel(field, blockNameById = () => '') {
  const { kind, id } = parseField(field);
  if (field === FIELD_FORMAT) return '开本';
  if (field === FIELD_PAPER) return '纸张克重';
  if (kind === 'img') return `图片替换 · ${blockNameById(id) || id}`;
  if (kind === 'txt') return `文案改动 · ${blockNameById(id) || id}`;
  if (kind === 'ann') return `批注 · ${id}`;
  return field;
}

// 队列条目状态
export const Q = {
  QUEUED: 'queued',       // 待发
  SYNCING: 'syncing',     // 回放中（断网时可能停留于此，重试用同一幂等键）
  SYNCED: 'synced',       // 已同步
  CONFLICT: 'conflict',   // 同页同字段被他人先改，等待裁决
  FAILED: 'failed',       // 网络/服务错误，可续传重试
  REMOTE: 'resolved-remote', // 冲突裁决采用线上，本地放弃
};

export const ACTIVE_PENDING = [Q.QUEUED, Q.SYNCING, Q.FAILED];
export const DONE_STATES = [Q.SYNCED, Q.REMOTE];

export function uuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function shortKey(key) {
  if (!key) return '';
  return key.length > 18 ? `${key.slice(0, 8)}…${key.slice(-6)}` : key;
}

export function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function valueSummary(field, value) {
  if (value === null || value === undefined) return '（空）';
  if (typeof value === 'string') return value.slice(0, 120);
  if (field === FIELD_FORMAT) return value.label || `${value.widthMm}×${value.heightMm}mm`;
  if (field === FIELD_PAPER) return value.label || `${value.grammage}g ${value.name || ''}`;
  const { kind } = parseField(field);
  if (kind === 'img') return `${value.fileName || '图片'}｜${value.widthPx ?? '?'}×${value.heightPx ?? '?'}px｜${value.dpi ?? '?'}dpi`;
  if (kind === 'txt') return String(value.text || '').replace(/\s+/g, ' ').slice(0, 120);
  if (kind === 'ann') return `批注：${String(value.text || '').slice(0, 80)}`;
  try { return JSON.stringify(value).slice(0, 120); } catch { return ''; }
}

export function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
