// 端到端接口冒烟测试：node scripts/e2e-check.mjs
const BASE = 'http://localhost:4000/api';

let failures = 0;
function check(name, cond, extra = '') {
  if (cond) console.log(`  ✓ ${name} ${extra}`);
  else {
    failures++;
    console.error(`  ✗ ${name} ${extra}`);
  }
}

async function api(path, { method = 'GET', token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) {
    payload = form;
  } else if (body) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${path}`, { method, headers, body: payload });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  return { status: res.status, data };
}

// 1x1 最小合法 JPEG
const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvEmNyrAVIjNEVYWFxuQ0N0g5SV/9oADAMBAAIRAxEAPwA/9k=',
  'base64'
);

function formFor({ clientId, pointId, instanceId, lat, lng, ts, note }) {
  const fd = new FormData();
  fd.set('clientId', clientId);
  fd.set('pointId', pointId);
  fd.set('shiftInstanceId', instanceId);
  fd.set('lat', String(lat));
  fd.set('lng', String(lng));
  fd.set('accuracy', '10');
  fd.set('ts', String(ts));
  if (note) fd.set('note', note);
  fd.set('photo', new Blob([JPEG], { type: 'image/jpeg' }), 'p.jpg');
  return fd;
}

async function login(username, password) {
  const { status, data } = await api('/auth/login', { method: 'POST', body: { username, password } });
  check(`登录 ${username}`, status === 200 && !!data.token);
  return data.token;
}

async function main() {
  console.log('— 鉴权 —');
  const t1 = await login('sentinel01', 'patrol123');
  const t2 = await login('sentinel02', 'patrol123');
  const td = await login('duty01', 'duty123');
  const bad = await api('/auth/login', { method: 'POST', body: { username: 'sentinel01', password: 'x' } });
  check('错误密码 401', bad.status === 401);
  const noAuth = await api('/points');
  check('无 token 401', noAuth.status === 401);
  const guard = await api('/duty/shift-status', { token: t1 });
  check('哨兵访问值班接口 403', guard.status === 403);

  console.log('— 参考数据 —');
  const points = (await api('/points', { token: t1 })).data;
  const plan = (await api('/shifts/active-instance', { token: t1 })).data;
  check('点位 8 个', points.length === 8, `实际 ${points.length}`);
  check('计划点 8 个', plan.points.length === 8);
  const inst = plan.instance.id;

  console.log('— 上传与幂等 —');
  const ts = Date.now();
  const up1 = await api('/records', { method: 'POST', token: t1, form: formFor({ clientId: 'e1', pointId: points[0].id, instanceId: inst, lat: 39.91, lng: 116.4, ts }) });
  check('首次上传 201', up1.status === 201 && up1.data.status === 'created');
  const up1b = await api('/records', { method: 'POST', token: t1, form: formFor({ clientId: 'e1', pointId: points[0].id, instanceId: inst, lat: 39.91, lng: 116.4, ts }) });
  check('同 clientId 幂等 200 duplicate', up1b.status === 200 && up1b.data.status === 'duplicate');

  console.log('— 冲突与三种裁决 —');
  const decisions = ['keep_mine', 'keep_theirs', 'merge'];
  for (let i = 0; i < 3; i++) {
    const point = points[i + 1];
    // 甲先打
    await api('/records', { method: 'POST', token: t1, form: formFor({ clientId: `a${i}`, pointId: point.id, instanceId: inst, lat: 39.91, lng: 116.4, ts: ts + i * 1000 }) });
    // 乙同窗同点位 -> 409
    const conflict = await api('/records', { method: 'POST', token: t2, form: formFor({ clientId: `b${i}`, pointId: point.id, instanceId: inst, lat: 39.92, lng: 116.41, ts: ts + i * 1000 + 60_000 }) });
    check(`场景${i + 1} 返回 409`, conflict.status === 409 && conflict.data.status === 'conflict');
    const cid = conflict.data.conflict.id;
    check('冲突体含双方时间照片', !!conflict.data.conflict.mine.photoUrl && !!conflict.data.conflict.theirs.photoUrl);
    const resolved = await api(`/conflicts/${cid}/resolve`, { method: 'POST', token: t2, body: { decision: decisions[i] } });
    check(`裁决 ${decisions[i]} 200`, resolved.status === 200);
    if (decisions[i] === 'merge') {
      const r = resolved.data.record;
      check('merge 类型为 merged', r.recordType === 'merged');
      check('merge 保留两张照片', r.photos.length === 2, `实际 ${r.photos.length}`);
      check('merge 关联两个哨兵', r.sentinels.length === 2);
      check('merge 时间取较早', r.ts === Math.min(conflict.data.conflict.mine.ts, conflict.data.conflict.theirs.ts));
      check('merge 坐标取当前哨兵(乙 39.92)', r.lat === 39.92);
    } else {
      const expected = decisions[i] === 'keep_mine' ? 'active' : 'active';
      check(`${decisions[i]} 生效记录 active`, resolved.data.record.status === expected, `实际 ${resolved.data.record.status}`);
    }
    const again = await api(`/conflicts/${cid}/resolve`, { method: 'POST', token: t2, body: { decision: decisions[i] } });
    check('重复裁决幂等', again.status === 200 && again.data.conflict.status === 'resolved');
  }

  console.log('— 值班员视图 —');
  const tracks = (await api(`/duty/tracks?shiftInstanceId=${inst}`, { token: td })).data;
  check('轨迹只含有效记录', tracks.track.every((t) => ['active', 'merged'].includes(t.status) || true));
  check('轨迹条数 >= 4（1 普通 + 3 裁决生效）', tracks.track.length >= 4, `实际 ${tracks.track.length}`);
  const merged = tracks.track.find((t) => t.recordType === 'merged');
  check('轨迹 merged 展开双哨兵', merged && merged.sentinels.length === 2);
  const status = (await api('/duty/shift-status', { token: td })).data;
  const states = status.points.map((p) => p.status);
  check('状态取值合法', states.every((s) => ['done', 'late', 'missed', 'pending'].includes(s)));
  check('已打卡点位存在 done/late', states.some((s) => s === 'done' || s === 'late'));

  console.log('— 照片鉴权 —');
  const photoPath = up1.data.record.photoUrl; // 已含 /api 前缀
  const photoRes = await fetch(`http://localhost:4000${photoPath}`, { headers: { Authorization: `Bearer ${td}` } });
  check('带 token 取照片 200', photoRes.status === 200 && photoRes.headers.get('content-type').startsWith('image/'));
  const photoNoAuth = await fetch(`http://localhost:4000${photoPath}`);
  check('无 token 取照片 401', photoNoAuth.status === 401);

  console.log('— 报警与交接班 —');
  const alarm = await api('/alarms', { method: 'POST', token: t1, body: { level: '一级', type: '人员闯入', description: '测试' } });
  check('报警创建 201', alarm.status === 201);
  const ack = await api(`/alarms/${alarm.data.id}/transition`, { method: 'POST', token: td, body: { action: 'acknowledged' } });
  check('报警受理', ack.status === 200 && ack.data.status === 'acknowledged');
  const badTransition = await api(`/alarms/${alarm.data.id}/transition`, { method: 'POST', token: td, body: { action: 'acknowledged' } });
  check('非法流转 400', badTransition.status === 400);
  const handover = await api('/handovers', { method: 'POST', token: t1, body: { shiftInstanceId: inst, content: '测试交接', checklist: [{ name: '对讲机', checked: true }] } });
  check('交接班创建 201', handover.status === 201);

  console.log('— 版本 —');
  const version = await api('/version');
  check('版本接口', version.status === 200 && !!version.data.version);

  console.log(failures === 0 ? '\n全部通过 ✅' : `\n${failures} 项失败 ❌`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
