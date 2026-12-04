// 周重复规则展开。规则挂在“主安排”上，按保护区当地挂钟时间匹配星期，
// 因此跨夏令时也能保持“每天 09:00 出发”的语义。
import {
  DAY_MS, HOUR_MS, MINUTE_MS,
  addZonedDays, startOfDayInZone, toZonedParts, zonedWallToUtc, fmtDay,
} from './time.js';

const WEEKDAY_NUM = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

export function isoWeekday(utcMs, timeZone) {
  return WEEKDAY_NUM[toZonedParts(utcMs, timeZone).weekday];
}

// 展开一组安排为指定时间窗内的具体占用片段（occurrence）
export function expandAssignments(assignments, rangeStart, rangeEnd, timeZone) {
  const out = [];
  for (const a of assignments) {
    if (!a.recurrence) {
      if (a.endUtc > rangeStart && a.startUtc < rangeEnd) {
        out.push({
          occurrenceId: a.id, assignmentId: a.id, assignment: a,
          start: a.startUtc, end: a.endUtc, recurring: false,
        });
      }
      continue;
    }
    out.push(...expandOne(a, rangeStart, rangeEnd, timeZone));
  }
  return out;
}

export function expandOne(a, rangeStart, rangeEnd, timeZone) {
  const rule = a.recurrence;
  const duration = a.endUtc - a.startUtc;
  const masterParts = toZonedParts(a.startUtc, timeZone);
  const masterDayStart = Date.UTC(masterParts.year, masterParts.month - 1, masterParts.day);
  const timeOfDayMs = masterParts.wallUtc - masterDayStart;

  const untilDayStart = rule.untilUtc
    ? startOfDayInZone(rule.untilUtc, timeZone)
    : Number.POSITIVE_INFINITY;

  // 从主安排当天（或窗口起点，取更晚者）开始逐日扫描
  let cursor = startOfDayInZone(Math.max(a.startUtc, rangeStart), timeZone);
  const hardEnd = Math.min(rangeEnd, Number.isFinite(untilDayStart) ? untilDayStart + DAY_MS : rangeEnd);
  const out = [];
  const ex = new Set(a.exDates || []);

  // 主片段不特殊豁免：它同样必须匹配规则星期集（匹配到主日时标记 master）。
  // 这样“周一三五重复”绝不会在主记录恰好落在周六时泄漏出规则外片段。
  let guard = 0;
  while (cursor < hardEnd && guard < 400) {
    guard++;
    const dayWall = toZonedParts(cursor, timeZone);
    const dayStartWall = Date.UTC(dayWall.year, dayWall.month - 1, dayWall.day);
    const isMasterDay = dayStartWall === masterDayStart;
    const wd = WEEKDAY_NUM[dayWall.weekday];
    if (rule.weekdays.includes(wd) && dayStartWall <= untilDayStart) {
      const occStart = isMasterDay
        ? a.startUtc
        : zonedWallToUtc(dayStartWall + timeOfDayMs, timeZone);
      const occEnd = isMasterDay ? a.endUtc : occStart + duration;
      const dayKey = fmtDay(occStart, timeZone);
      if (occEnd > rangeStart && occStart < rangeEnd && !ex.has(dayKey)) {
        out.push({
          occurrenceId: `${a.id}@${dayKey}`,
          assignmentId: a.id, assignment: a,
          start: occStart, end: occEnd, recurring: true, master: isMasterDay,
        });
      }
    }
    cursor = addZonedDays(cursor, 1, timeZone);
  }
  return out;
}

// 工具：求“本月底”（当地时间 23:59:59.999 的 UTC）
export function endOfMonthLocal(utcMs, timeZone) {
  const p = toZonedParts(utcMs, timeZone);
  const lastDay = new Date(Date.UTC(p.year, p.month, 0)).getUTCDate(); // UTC 构造仅做日历运算
  const wall = Date.UTC(p.year, p.month - 1, lastDay, 23, 59, 59, 999);
  return zonedWallToUtc(wall, timeZone);
}

export const WEEKDAY_LABELS = [
  { num: 1, label: '周一' }, { num: 2, label: '周二' }, { num: 3, label: '周三' },
  { num: 4, label: '周四' }, { num: 5, label: '周五' }, { num: 6, label: '周六' },
  { num: 7, label: '周日' },
];
