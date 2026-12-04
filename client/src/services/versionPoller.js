import { api } from './api.js';
import { getMeta, setMeta } from './metaRepo.js';
import { META_KEYS, VERSION_POLL_MS } from '../utils/constants.js';

const listeners = new Set();
let timer = null;
let currentServerVersion = null;

function notify(version) {
  for (const fn of listeners) fn(version);
}

export function onVersionChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function checkOnce() {
  if (!navigator.onLine) return;
  try {
    const { version } = await api.version();
    const stored = await getMeta(META_KEYS.SERVER_VERSION);
    if (!stored) {
      await setMeta(META_KEYS.SERVER_VERSION, version);
      currentServerVersion = version;
      return;
    }
    currentServerVersion = version;
    if (stored !== version) {
      notify({ serverVersion: version, storedVersion: stored });
    }
  } catch {
    /* 离线静默 */
  }
}

/** 用户确认刷新后更新本地基线，避免重复提示 */
export async function acknowledgeVersion(version) {
  await setMeta(META_KEYS.SERVER_VERSION, version);
}

const onVisible = () => {
  if (document.visibilityState === 'visible') checkOnce();
};

export function startVersionPoller() {
  checkOnce();
  document.addEventListener('visibilitychange', onVisible);
  timer = setInterval(checkOnce, VERSION_POLL_MS);
}

export function stopVersionPoller() {
  clearInterval(timer);
  timer = null;
  document.removeEventListener('visibilitychange', onVisible);
}

export function getCurrentServerVersion() {
  return currentServerVersion;
}
