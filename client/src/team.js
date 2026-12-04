// 普查队固定名册（内部工具，本机选择身份；服务端信任 actorId）
export const TEAM = [
  { actorId: 'u-zhang', name: '张队', role: 'collector', deviceId: 'dev-zhang' },
  { actorId: 'u-li', name: '李队', role: 'collector', deviceId: 'dev-li' },
  { actorId: 'u-wang', name: '王站长', role: 'admin', deviceId: 'dev-wang' },
];

export function currentUser() {
  try {
    const raw = localStorage.getItem('herb.user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setCurrentUser(user) {
  localStorage.setItem('herb.user', JSON.stringify(user));
}

export function getDeviceId() {
  let id = localStorage.getItem('herb.deviceId');
  if (!id) {
    id = `dev-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem('herb.deviceId', id);
  }
  return id;
}
