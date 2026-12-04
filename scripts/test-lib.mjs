// 共享纯逻辑的 Node 冒烟测试：node scripts/test-lib.mjs
import assert from 'node:assert/strict';
import {
  tzOffsetMs, toZonedParts, zonedWallToUtc, snapToGrid, addZonedDays,
  startOfDayInZone, toLocalInputValue, fromLocalInputValue, HOUR_MS, MINUTE_MS,
} from '../shared/time.js';
import { expandOne, endOfMonthLocal } from '../shared/recurrence.js';
import { validateAssignmentData, complianceChecks, findOverlaps } from '../shared/validation.js';
import { TASK_TYPES, getTaskConfig } from '../shared/config.js';

const SH = 'Asia/Shanghai';
const NY = 'America/New_York';

// 1. 时区换算：UTC 04:00 -> 上海 12:00
{
  const utc = Date.UTC(2026, 11, 5, 4, 0);
  const p = toZonedParts(utc, SH);
  assert.equal(p.hour, 12);
  assert.equal(tzOffsetMs(utc, SH), 8 * HOUR_MS);
  // 往返
  const back = zonedWallToUtc(p.wallUtc, SH);
  assert.equal(back, utc);
}

// 2. datetime-local 往返
{
  const utc = Date.UTC(2026, 11, 5, 4, 30);
  const v = toLocalInputValue(utc, SH);
  assert.equal(v, '2026-12-05T12:30');
  assert.equal(fromLocalInputValue(v, SH), utc);
}

// 3. 30 分钟网格对齐（当地挂钟）
{
  const utc = Date.UTC(2026, 11, 5, 4, 17); // 上海 12:17 -> 12:30
  const snapped = snapToGrid(utc, 30, SH);
  assert.equal(toZonedParts(snapped, SH).minute, 30);
}

// 4. DST：纽约
//   2026-03-08 春令时跳变（02:00 -> 03:00，间隙日，长 23h）
//   2026-11-01 夏令时结束（02:00 重影，长 25h）
{
  // 春季：3-07 09:00 EST(UTC-5) -> 3-08 09:00 EDT(UTC-4)，挂钟同为 09:00，间隔 23h
  const springDay1 = zonedWallToUtc(Date.UTC(2026, 2, 7, 9, 0), NY);
  const springDay2 = addZonedDays(springDay1, 1, NY);
  assert.equal(toZonedParts(springDay2, NY).hour, 9);
  assert.equal(springDay2 - springDay1, 23 * HOUR_MS);

  // 秋季：11-01 09:00 EST -> 11-02 09:00 EST，间隔 24h（09:00 已在重影之后）
  const fallDay1 = zonedWallToUtc(Date.UTC(2026, 10, 1, 9, 0), NY);
  const fallDay2 = addZonedDays(fallDay1, 1, NY);
  assert.equal(toZonedParts(fallDay2, NY).hour, 9);
  assert.equal(fallDay2 - fallDay1, 24 * HOUR_MS);
  // 重影日当天 00:00 -> 次日 00:00 为 25h
  const fallMidnight = startOfDayInZone(fallDay1, NY);
  const nextMidnight = addZonedDays(fallMidnight, 1, NY);
  assert.equal(nextMidnight - fallMidnight, 25 * HOUR_MS);
  assert.equal(toZonedParts(fallMidnight, NY).hour, 0);
}

// 5. 周重复：周一三五重复到月底
{
  // 2026-12-04 是周五
  const start = zonedWallToUtc(Date.UTC(2026, 11, 4, 9, 0), SH);
  const end = start + 2 * HOUR_MS;
  const until = endOfMonthLocal(start, SH);
  const a = {
    id: 'a1', resourceId: 'g1', startUtc: start, endUtc: end,
    recurrence: { weekdays: [1, 3, 5], untilUtc: until }, exDates: [],
  };
  const rangeStart = startOfDayInZone(start, SH);
  const rangeEnd = addZonedDays(until, 1, SH);
  const occ = expandOne(a, rangeStart, rangeEnd, SH);
  const days = occ.map((o) => toZonedParts(o.start, SH).day);
  // 12 月的周一三五：4(五) 7 9 11 14 16 18 21 23 25 28 30
  assert.deepEqual(days, [4, 7, 9, 11, 14, 16, 18, 21, 23, 25, 28, 30]);
  // 每段时长保持 2 小时
  assert.ok(occ.every((o) => o.end - o.start === 2 * HOUR_MS));
}

// 6. 排除日期（单次改动后的片段不再出现）
{
  const start = zonedWallToUtc(Date.UTC(2026, 11, 4, 9, 0), SH);
  const a = {
    id: 'a2', resourceId: 'g1', startUtc: start, endUtc: start + HOUR_MS,
    recurrence: { weekdays: [1, 3, 5], untilUtc: endOfMonthLocal(start, SH) },
    exDates: ['2026-12-07'],
  };
  const occ = expandOne(a, start, addZonedDays(endOfMonthLocal(start, SH), 1, SH), SH);
  assert.ok(!occ.some((o) => toZonedParts(o.start, SH).day === 7));
}

// 6b. 回归：主记录落在规则外的星期（周六）时，不得泄漏规则外片段
{
  // 2026-12-05 是周六；规则只含周一三五
  const sat = zonedWallToUtc(Date.UTC(2026, 11, 5, 9, 0), SH);
  const a = {
    id: 'a3', resourceId: 'g1', startUtc: sat, endUtc: sat + HOUR_MS,
    recurrence: { weekdays: [1, 3, 5], untilUtc: endOfMonthLocal(sat, SH) }, exDates: [],
  };
  const occ = expandOne(a, startOfDayInZone(sat, SH),
    addZonedDays(endOfMonthLocal(sat, SH), 1, SH), SH);
  assert.ok(occ.length >= 1, '后续周一三五仍应正常展开');
  assert.ok(!occ.some((o) => toZonedParts(o.start, SH).day === 5),
    '周六主日不在规则星期集，必须被排除');
  assert.ok(occ.every((o) => [1, 3, 5].includes(
    { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[toZonedParts(o.start, SH).weekday])));
  assert.ok(!occ.some((o) => o.master), '主日被排除时不应有任何 master 片段');
}

// 7. 硬校验：结束早于开始、SLA < 30
{
  const em = getTaskConfig('emergency');
  const r1 = validateAssignmentData({
    taskType: 'emergency', resourceId: 'g1',
    startUtc: 1000, endUtc: 500,
    fields: { eventCode: 'EVT-X', responseSlaMinutes: 25, incidentDesc: 'x' },
  }, em);
  assert.ok(r1.fieldErrors.endUtc);
  assert.ok(r1.fieldErrors['fields.responseSlaMinutes'].includes('30'));
  assert.equal(r1.valid, false);

  const r2 = validateAssignmentData({
    taskType: 'emergency', resourceId: 'g1',
    startUtc: 500, endUtc: 1000,
    fields: { eventCode: 'EVT-X', responseSlaMinutes: 45, incidentDesc: 'x' },
  }, em);
  assert.equal(r2.valid, true);
}

// 8. 合规提示：6.5 小时 + 22:30 出发
{
  const start = zonedWallToUtc(Date.UTC(2026, 11, 5, 22, 30), SH);
  const end = start + 6 * HOUR_MS + 30 * MINUTE_MS;
  const w = complianceChecks(start, end, SH);
  assert.equal(w.length, 2);
  assert.deepEqual(w.map((x) => x.code).sort(), ['NIGHT_START', 'TOO_LONG']);
}

// 9. 重叠检测
{
  const occ = [
    { occurrenceId: 'x1', assignmentId: 'x1', assignment: { resourceId: 'g1' }, start: 100, end: 200 },
    { occurrenceId: 'x2', assignmentId: 'x2', assignment: { resourceId: 'g1' }, start: 300, end: 400 },
    { occurrenceId: 'v1', assignmentId: 'v1', assignment: { resourceId: 'v1' }, start: 150, end: 250 },
  ];
  const target = { assignmentId: 'new', resourceId: 'g1', start: 150, end: 350 };
  const hits = findOverlaps(target, occ);
  assert.deepEqual(hits.map((h) => h.occurrence.occurrenceId), ['x1', 'x2']);
}

// 10. 三类任务配置齐全
{
  assert.deepEqual(TASK_TYPES.map((t) => t.key), ['routine', 'emergency', 'maintenance']);
}

console.log('ok - 11 组共享逻辑测试全部通过');
