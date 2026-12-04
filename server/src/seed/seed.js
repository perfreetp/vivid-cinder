import crypto from 'node:crypto';
import { db, runMigrations, nowMs } from '../db/sqlite.js';
import { hashPassword } from '../services/auth.service.js';
import { getOrCreateActiveInstance, localDate } from '../services/shift.service.js';

/**
 * 用法：node src/seed/seed.js [--now-offset=分钟]
 * --now-offset 为负数可把班次计划时间整体前移，制造迟到/漏打场景（仅影响生成的计划点时间）。
 */
const offsetArg = process.argv.find((a) => a.startsWith('--now-offset='));
const nowOffsetMin = offsetArg ? Number(offsetArg.split('=')[1]) : 0;

runMigrations();

const insert = (sql, params) => db.prepare(sql).run(...params);

// 清库（保持可重复执行）
db.exec(`
  DELETE FROM record_sentinels;
  DELETE FROM record_photos;
  DELETE FROM conflicts;
  DELETE FROM records;
  DELETE FROM shift_instance_points;
  DELETE FROM shift_instances;
  DELETE FROM alarms;
  DELETE FROM handovers;
  DELETE FROM points;
  DELETE FROM shift_defs;
  DELETE FROM sentinels;
`);

const now = nowMs();

// ---------- 哨兵账号 ----------
const accounts = [
  { username: 'sentinel01', password: 'patrol123', name: '李哨兵', role: 'sentinel', squad: '一班' },
  { username: 'sentinel02', password: 'patrol123', name: '王哨兵', role: 'sentinel', squad: '一班' },
  { username: 'duty01', password: 'duty123', name: '张值班', role: 'duty', squad: '值班室' },
];
for (const a of accounts) {
  const { salt, hash } = hashPassword(a.password);
  insert(
    'INSERT INTO sentinels (id, username, password_hash, salt, name, role, squad, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)',
    [crypto.randomUUID(), a.username, hash, salt, a.name, a.role, a.squad, now]
  );
}

// ---------- 周界点位（含两个要害部位） ----------
const points = [
  { name: '周界1号哨-东门', lat: 39.9092, lng: 116.3974, key: 0 },
  { name: '周界2号哨-东北角', lat: 39.9105, lng: 116.4001, key: 0 },
  { name: '要害部位-弹药库', lat: 39.9118, lng: 116.3992, key: 1 },
  { name: '周界3号哨-北围墙', lat: 39.9126, lng: 116.3968, key: 0 },
  { name: '周界4号哨-西北角', lat: 39.9119, lng: 116.3935, key: 0 },
  { name: '周界5号哨-西围墙', lat: 39.9098, lng: 116.3921, key: 0 },
  { name: '要害部位-油料站', lat: 39.9079, lng: 116.3948, key: 1 },
  { name: '周界6号哨-南门', lat: 39.9081, lng: 116.3976, key: 0 },
];
const pointIds = [];
points.forEach((p, idx) => {
  const id = crypto.randomUUID();
  pointIds.push(id);
  insert(
    'INSERT INTO points (id, name, lat, lng, seq, is_key_site, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, p.name, p.lat, p.lng, idx + 1, p.key, now]
  );
});

// ---------- 班次定义 ----------
const dayDefId = crypto.randomUUID();
const nightDefId = crypto.randomUUID();
insert('INSERT INTO shift_defs (id, name, start_hm, end_hm, active) VALUES (?, ?, ?, ?, 1)', [
  dayDefId, '白班', '08:00', '20:00',
]);
insert('INSERT INTO shift_defs (id, name, start_hm, end_hm, active) VALUES (?, ?, ?, ?, 1)', [
  nightDefId, '夜班', '20:00', '08:00',
]);

// ---------- 当日班次实例（应用偏移以构造迟到/漏打） ----------
const virtualNow = new Date(Date.now() + nowOffsetMin * 60_000);
// 用虚拟时间选定班次；实例与计划点生成后做一次性整体平移
const instance = getOrCreateActiveInstance(localDate(virtualNow), virtualNow);
if (nowOffsetMin !== 0) {
  const shiftMs = nowOffsetMin * 60_000;
  db.prepare('UPDATE shift_instances SET start_at = datetime(start_at, ?), end_at = datetime(end_at, ?) WHERE id = ?')
    .run(`${nowOffsetMin} minutes`, `${nowOffsetMin} minutes`, instance.id);

  // 计划点在原始值上平移（不重新按 seq 排，避免二次偏移）
  const rows = db.prepare('SELECT * FROM shift_instance_points WHERE shift_instance_id = ?').all(instance.id);
  const upd = db.prepare('UPDATE shift_instance_points SET planned_at = datetime(planned_at, ?) WHERE id = ?');
  for (const r of rows) {
    upd.run(`${nowOffsetMin} minutes`, r.id);
  }
  console.log(`[seed] 已应用 now-offset=${nowOffsetMin} 分钟，班次与计划时间整体偏移`);
}

// ---------- 版本元数据 ----------
insert('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)', ['seeded_at', new Date().toISOString()]);

const count = (sql) => db.prepare(sql).get()['COUNT(*)'];
console.log('--- 种子数据完成 ---');
console.log('哨兵:', count('SELECT COUNT(*) FROM sentinels'));
console.log('点位:', count('SELECT COUNT(*) FROM points'), '(含要害部位', count('SELECT COUNT(*) FROM points WHERE is_key_site=1'), '个)');
console.log('班次定义:', count('SELECT COUNT(*) FROM shift_defs'));
console.log('当前班次实例:', instance.id, '/ 计划点:', count('SELECT COUNT(*) FROM shift_instance_points'));
console.log('');
console.log('账号: sentinel01 / sentinel02  密码 patrol123');
console.log('      duty01                  密码 duty123');
