import crypto from 'node:crypto';
import { db, nowMs } from '../db/sqlite.js';

/** 本地日期 YYYY-MM-DD（基于服务器本地时区） */
export function localDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseHm(hm) {
  const [h, min] = hm.split(':').map(Number);
  return { h, min };
}

/** 按开班日期 + HH:MM 构造 Date；addDays 用于夜班跨天 */
function dateAt(baseDateStr, hm, addDays = 0) {
  const { h, min } = parseHm(hm);
  const d = new Date(`${baseDateStr}T00:00:00`);
  d.setDate(d.getDate() + addDays);
  d.setHours(h, min, 0, 0);
  return d;
}

function shiftDefs() {
  return db.prepare('SELECT * FROM shift_defs WHERE active = 1 ORDER BY start_hm').all();
}

/**
 * 找到覆盖当前时刻的班次实例；没有则按定义生成当日实例 + 计划点。
 * 计划时间 = 班次开始时间 + seq * 20 分钟。
 */
export function getOrCreateActiveInstance(dateStr = localDate(), now = new Date()) {
  const defs = shiftDefs();
  let activeDef = null;

  for (const def of defs) {
    const start = dateAt(dateStr, def.start_hm);
    let end = dateAt(dateStr, def.end_hm);
    if (end <= start) end = dateAt(dateStr, def.end_hm, 1); // 夜班跨天
    if (now >= start && now < end) {
      activeDef = { def, start, end };
      break;
    }
  }

  // 凌晨 0 点到早班开始前，属于前一天开班的夜班
  if (!activeDef) {
    for (const def of defs) {
      const start = dateAt(dateStr, def.start_hm, -1);
      let end = dateAt(dateStr, def.end_hm);
      if (end <= start) {
        if (now < end) {
          activeDef = { def, start, end };
          break;
        }
      }
    }
  }

  // 先看今天（按开班日期）是否已有实例，有则直接复用，避免同一天重复生成
  const existingToday = db
    .prepare('SELECT * FROM shift_instances WHERE date = ? ORDER BY start_at')
    .all(dateStr);
  const nowTime = now.getTime();
  const covering = existingToday.find((i) => nowTime >= new Date(i.start_at).getTime() && nowTime < new Date(i.end_at).getTime());
  if (covering) return covering;
  if (existingToday.length && !activeDef) {
    // 非班次时段但今天已有实例（含偏移种子），返回最近一个
    return existingToday[existingToday.length - 1];
  }

  if (!activeDef) {
    // 非班次时段（如演练环境），默认取第一个定义按今天生成
    const def = defs[0];
    activeDef = { def, start: dateAt(dateStr, def.start_hm), end: dateAt(dateStr, def.end_hm) };
  }

  const { def, start, end } = activeDef;
  const openDate = localDate(start);

  let instance = db
    .prepare('SELECT * FROM shift_instances WHERE shift_def_id = ? AND date = ?')
    .get(def.id, openDate);

  if (!instance) {
    instance = createInstance(def, openDate, start, end);
  }
  return instance;
}

export function createInstance(def, openDate, start, end) {
  const instanceId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO shift_instances (id, shift_def_id, date, start_at, end_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(instanceId, def.id, openDate, start.toISOString(), end.toISOString());

  const points = db.prepare('SELECT * FROM points ORDER BY seq').all();
  const insertPoint = db.prepare(
    `INSERT INTO shift_instance_points (id, shift_instance_id, point_id, seq, planned_at)
     VALUES (?, ?, ?, ?, ?)`
  );
  points.forEach((p, idx) => {
    const planned = new Date(start.getTime() + idx * 20 * 60_000);
    insertPoint.run(crypto.randomUUID(), instanceId, p.id, p.seq, planned.toISOString());
  });

  return db.prepare('SELECT * FROM shift_instances WHERE id = ?').get(instanceId);
}

export function getInstancePoints(instanceId) {
  return db
    .prepare(
      `SELECT sip.id, sip.seq, sip.planned_at,
              p.id AS point_id, p.name AS point_name, p.lat, p.lng, p.is_key_site
       FROM shift_instance_points sip
       JOIN points p ON p.id = sip.point_id
       WHERE sip.shift_instance_id = ?
       ORDER BY sip.seq`
    )
    .all(instanceId);
}

export function listShiftDefs() {
  return shiftDefs();
}
