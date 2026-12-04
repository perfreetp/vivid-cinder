import { getDeviceId } from '../team.js';

const JSON_HEADERS = { 'content-type': 'application/json' };

async function parseError(res) {
  let body = null;
  try { body = await res.json(); } catch { /* 非 JSON 响应（离线/网关错误） */ }
  const err = new Error(body?.error || `HTTP_${res.status}`);
  err.status = res.status;
  err.body = body;
  return err;
}

export async function apiPost(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { ...JSON_HEADERS, 'x-device-id': getDeviceId() },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiGet(path) {
  const res = await fetch(path, { headers: { 'x-device-id': getDeviceId() } });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

/**
 * 媒体上传（XMLHttpRequest 以获得真实上传进度回调）。
 * 重试安全：mediaId 由客户端预先生成，服务端按 mediaId 幂等。
 */
export function uploadMedia(mediaId, blob, kind, actorId, herbUid, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/media/${mediaId}?kind=${kind}&actorId=${encodeURIComponent(actorId)}&herbUid=${encodeURIComponent(herbUid || '')}`);
    xhr.setRequestHeader('content-type', blob.type || 'application/octet-stream');
    xhr.setRequestHeader('x-device-id', getDeviceId());
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try { resolve(JSON.parse(xhr.responseText)); } catch { reject(new Error('BAD_MEDIA_RESPONSE')); }
      } else {
        const err = new Error(`HTTP_${xhr.status}`);
        err.status = xhr.status;
        try { err.body = JSON.parse(xhr.responseText); } catch { /* ignore */ }
        reject(err);
      }
    };
    xhr.onerror = () => reject(new Error('NETWORK_OFFLINE'));
    xhr.onabort = () => reject(new Error('ABORTED'));
    xhr.send(blob);
  });
}

export function isOfflineError(err) {
  return err?.message === 'NETWORK_OFFLINE' || err?.status === 0 || /Failed to fetch|NetworkError|load failed/i.test(err?.message || '');
}
