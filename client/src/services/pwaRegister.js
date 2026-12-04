import { Workbox } from 'workbox-window';

let wb = null;
const waitListeners = new Set();

/** 仅生产环境、页面 load 后注册 SW */
export function registerPWA() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  wb = new Workbox('/sw.js');

  wb.addEventListener('waiting', () => {
    for (const fn of waitListeners) fn({ source: 'sw' });
  });
  wb.addEventListener('controlling', () => {
    window.location.reload();
  });

  wb.register().catch((err) => console.warn('[PWA] 注册失败', err));
}

export function onSWWaiting(fn) {
  waitListeners.add(fn);
  return () => waitListeners.delete(fn);
}

/** 用户点击刷新：让 waiting 的 SW 接管，controllerchange 后自动 reload */
export function applySWUpdate() {
  if (wb) wb.messageSkipWaiting();
  else window.location.reload();
}
