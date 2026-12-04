// 文件持久化的内存数据存储（零依赖）
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zonedWallToUtc, toZonedParts, HOUR_MS, MINUTE_MS } from '../shared/time.js';
import { endOfMonthLocal } from '../shared/recurrence.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, 'data');
const DB_FILE = join(DATA_DIR, 'db.json');

function pad(n) { return String(n).padStart(2, '0'); }

let seq = 0;
export function genId(prefix) {
  seq += 1;
  const t = Date.now().toString(36);
  return `${prefix}_${t}${seq.toString(36)}${process.pid.toString(36)}`;
}

export function genEventCode() {
  const d = new Date();
  const ymd = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  return `EVT-${ymd}-${pad((seq % 9000) + 1000)}`;
}

const RESOURCES = [
  // 巡护员
  { id: 'g-zhangwei', name: '张巍', group: 'guard', title: '高级巡护员' },
  { id: 'g-linana', name: '李安娜', group: 'guard', title: '巡护员' },
  { id: 'g-wangqiang', name: '王强', group: 'guard', title: '巡护员' },
  { id: 'g-zhaomin', name: '赵敏', group: 'guard', title: '实习巡护员' },
  // 车辆
  { id: 'v-pickup01', name: '皮卡·巡A01', group: 'vehicle', title: '四驱皮卡' },
  { id: 'v-atv02', name: '全地形车·巡B02', group: 'vehicle', title: 'ATV' },
  // 无人机
  { id: 'd-mavic01', name: '无人机·翼01', group: 'drone', title: '旋翼机' },
  { id: 'd-fixed02', name: '无人机·翼02', group: 'drone', title: '固定翼' },
];

function seedAssignments(sh) {
  // 以“今天”为锚，生成落在当前周的演示数据（全部存 UTC）
  const now = Date.now();
  const p = toZonedParts(now, sh);
  const at = (dayOffset, hh, mm) =>
    zonedWallToUtc(Date.UTC(p.year, p.month - 1, p.day + dayOffset, hh, mm, 0), sh);

  // ISO 星期：周一=1 … 周日=7；把重复主记录锚到规则包含的最近星期
  const isoWd = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[p.weekday];
  const offsetTo = (targetWd) => {
    let d = targetWd - isoWd;
    if (d > 0) d -= 7; // 取本周内（过去，含今天）
    return d;
  };
  const monWedFriOffset = offsetTo(5); // 本周五
  const tueThuOffset = offsetTo(4);     // 本周四

  const monthEnd = endOfMonthLocal(now, sh);
  return [
    {
      id: genId('asg'),
      resourceId: 'g-zhangwei',
      taskType: 'routine',
      title: '东坡例行巡线',
      startUtc: at(monWedFriOffset, 9, 0),
      endUtc: at(monWedFriOffset, 11, 30),
      fields: { routeName: '东坡-瞭望塔线', area: '核心区北片', guardCount: 2, note: '重点查看红外相机' },
      recurrence: { weekdays: [1, 3, 5], untilUtc: monthEnd },
      exDates: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: genId('asg'),
      resourceId: 'd-mavic01',
      taskType: 'routine',
      title: '林相航拍巡查',
      startUtc: at(tueThuOffset, 14, 0),
      endUtc: at(tueThuOffset, 16, 0),
      fields: { routeName: '西沟航拍环线', area: '缓冲区西片', guardCount: 1, note: '' },
      recurrence: { weekdays: [2, 4], untilUtc: monthEnd },
      exDates: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: genId('asg'),
      resourceId: 'v-pickup01',
      taskType: 'maintenance',
      title: '皮卡季度保养',
      startUtc: at(2, 10, 0),
      endUtc: at(2, 12, 0),
      fields: { deviceCode: 'V-A01', maintenanceItem: '机油/三滤更换、底盘检查', maintainer: '后勤组-孙工', powerOffRequired: 'yes' },
      recurrence: null,
      exDates: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: genId('asg'),
      resourceId: 'g-linana',
      taskType: 'emergency',
      title: '疑似盗伐核查',
      startUtc: at(0, 15, 0),
      endUtc: at(0, 17, 0),
      fields: {
        eventCode: genEventCode(),
        responseSlaMinutes: 60,
        incidentDesc: '群众举报核心区北片夜间有伐木声',
        contact: '管护站 0571-0000',
      },
      recurrence: null,
      exDates: [],
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function freshDb() {
  return {
    resources: RESOURCES,
    assignments: seedAssignments('Asia/Shanghai'),
    drafts: {}, // key -> { data, updatedAt }
  };
}

let db;

export function loadDb() {
  if (db) return db;
  try {
    if (existsSync(DB_FILE)) {
      db = JSON.parse(readFileSync(DB_FILE, 'utf8'));
      // 资源以代码为准（演示系统），安排/草稿沿用持久化数据
      db.resources = RESOURCES;
      db.drafts ||= {};
      return db;
    }
  } catch (err) {
    console.warn('[store] 读取持久化数据失败，重建种子数据：', err.message);
  }
  db = freshDb();
  persist();
  return db;
}

export function persist() {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
  } catch (err) {
    console.warn('[store] 持久化失败：', err.message);
  }
}

export function resetDb() {
  db = freshDb();
  persist();
  return db;
}

export function listAssignments() {
  return loadDb().assignments;
}

export function getAssignment(id) {
  return loadDb().assignments.find((a) => a.id === id) || null;
}

export function insertAssignment(data) {
  const now = Date.now();
  const record = {
    id: genId('asg'),
    exDates: [],
    ...data,
    createdAt: now,
    updatedAt: now,
  };
  loadDb().assignments.push(record);
  persist();
  return record;
}

export function updateAssignment(id, patch) {
  const dbNow = loadDb();
  const idx = dbNow.assignments.findIndex((a) => a.id === id);
  if (idx < 0) return null;
  const next = { ...dbNow.assignments[idx], ...patch, id, updatedAt: Date.now() };
  dbNow.assignments[idx] = next;
  persist();
  return next;
}

export function deleteAssignment(id) {
  const dbNow = loadDb();
  const before = dbNow.assignments.length;
  dbNow.assignments = dbNow.assignments.filter((a) => a.id !== id);
  persist();
  return dbNow.assignments.length < before;
}

export function saveDraft(key, data) {
  const dbNow = loadDb();
  const record = { data, updatedAt: Date.now() };
  dbNow.drafts[key] = record;
  persist();
  return record;
}

export function getDraft(key) {
  return loadDb().drafts[key] || null;
}

export function clearDraft(key) {
  const dbNow = loadDb();
  if (dbNow.drafts[key]) {
    delete dbNow.drafts[key];
    persist();
    return true;
  }
  return false;
}

export const HOUR = HOUR_MS;
export const MINUTE = MINUTE_MS;
