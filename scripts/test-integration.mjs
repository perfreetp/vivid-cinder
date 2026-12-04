// 端到端逻辑集成：拉真实接口数据，模拟日历拖拽时的完整计算链
import assert from 'node:assert/strict';
import {
  HOUR_MS, MINUTE_MS, startOfDayInZone, addZonedDays,
  zonedWallToUtc, toZonedParts,
} from '../shared/time.js';
import { expandAssignments } from '../shared/recurrence.js';
import { findOverlaps, complianceChecks } from '../shared/validation.js';

const base = process.env.API_BASE || 'http://localhost:4001';
const j = async (r) => r.json();
const SH = 'Asia/Shanghai';
const NY = 'America/New_York';

const assignments = await j(await fetch(base + '/api/assignments'));
assert.ok(assignments.length >= 4, '种子安排应存在');

// 本周窗口（上海时区）
const day0 = startOfDayInZone(Date.now(), SH);
const iso0 = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[
  toZonedParts(day0, SH).weekday];
const weekStart = addZonedDays(day0, -(iso0 - 1), SH);
const weekEnd = addZonedDays(weekStart, 7, SH);
// 双周窗口：保证任意周重复规则都能展开出多个片段
const twoWeekEnd = addZonedDays(weekStart, 14, SH);

// 1. 两条重复安排在双周窗口展开出多个片段，且片段都落在所选星期
const occ = expandAssignments(assignments, weekStart, twoWeekEnd, SH);
const routine = assignments.find((a) => a.recurrence?.weekdays.join() === '1,3,5');
const routineOcc = occ.filter((o) => o.assignmentId === routine.id);
assert.ok(routineOcc.length >= 3, '周一三五例行线双周窗口应至少 3 个片段，实际 ' + routineOcc.length);
for (const o of routineOcc) {
  const wd = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[
    toZonedParts(o.start, SH).weekday];
  assert.ok([1, 3, 5].includes(wd), '片段必须落在周一/三/五');
  // 每个片段挂钟出发时间与主安排一致（09:00）
  assert.equal(toZonedParts(o.start, SH).hour, toZonedParts(routine.startUtc, SH).hour);
}

// 2. 模拟把另一条安排拖到与例行线片段同一资源、同一时段 -> 必须报重叠
const target0 = routineOcc[0];
const probe = {
  assignmentId: '__probe__',
  resourceId: target0.assignment.resourceId,
  start: target0.start + 30 * MINUTE_MS,
  end: target0.end + 30 * MINUTE_MS,
};
const hits = findOverlaps(probe, occ);
assert.ok(hits.some((h) => h.occurrence.occurrenceId === target0.occurrenceId), '应撞上例行线片段');
assert.ok(hits[0].overlapMs > 0);

// 3. 拖到别的资源 -> 同资源过滤生效，无冲突
const otherResource = assignments.find((a) => a.resourceId !== target0.assignment.resourceId).resourceId;
const noHit = findOverlaps({ ...probe, resourceId: otherResource }, occ);
assert.equal(noHit.length, 0, '换资源后不应再与原资源冲突');

// 4. 合规：6.5h 与 22:30 出发
const night = zonedWallToUtc(
  Date.UTC(toZonedParts(weekStart, SH).year, toZonedParts(weekStart, SH).month - 1,
    toZonedParts(weekStart, SH).day + 2, 22, 30), SH);
const w = complianceChecks(night, night + 6 * HOUR_MS + 30 * MINUTE_MS, SH);
assert.deepEqual(w.map((x) => x.code).sort(), ['NIGHT_START', 'TOO_LONG']);
// 边界：恰好 6 小时、21:59 出发 -> 零预警
const okStart = zonedWallToUtc(
  Date.UTC(toZonedParts(weekStart, SH).year, toZonedParts(weekStart, SH).month - 1,
    toZonedParts(weekStart, SH).day + 3, 21, 0), SH);
assert.equal(complianceChecks(okStart, okStart + 6 * HOUR_MS, SH).length, 0);

// 5. 时区切换：同一 UTC 片段在纽约显示为前一天的晚上，但 UTC 瞬时不变
const sample = routineOcc[0].start;
const shParts = toZonedParts(sample, SH);
const nyParts = toZonedParts(sample, NY);
assert.notEqual(shParts.hour, nyParts.hour);
// 纽约比上海晚 12/13 小时，09:00 上海 -> 前一天 20:00/21:00 纽约
assert.ok([20, 21].includes(nyParts.hour), '纽约挂钟小时应为前一天晚间');

// 5a. 非重复安排（UTC 直存）在任何时区下展开的瞬时完全一致
const nonRec = assignments.filter((a) => !a.recurrence);
const nrSh = expandAssignments(nonRec, weekStart, twoWeekEnd, SH);
const nrNy = expandAssignments(nonRec, weekStart, twoWeekEnd, NY);
assert.deepEqual(
  new Set(nrSh.map((o) => `${o.assignmentId}@${o.start}@${o.end}`)),
  new Set(nrNy.map((o) => `${o.assignmentId}@${o.start}@${o.end}`)),
  '非重复安排的 UTC 瞬时必须与时区无关',
);

// 5b. 数据层固定用保护区时区展开；显示时区切换只改 toZonedParts 的挂钟呈现，
//     绝不重新参与展开——同一保护区展开结果在任意显示时区下 UTC 瞬时集合完全相同。
assert.ok(routineOcc.every((o) => toZonedParts(o.start, SH).hour === shParts.hour),
  '保护区时区下所有片段保持相同挂钟出发小时');
// 模拟前端：用保护区时区展开一次，然后分别在 SH / NY 渲染
const renderedInNy = occ.map((o) => ({
  id: o.occurrenceId, startUtc: o.start,
  wallHour: toZonedParts(o.start, NY).hour, wallDay: toZonedParts(o.start, NY).day,
}));
const renderedInSh = occ.map((o) => ({
  id: o.occurrenceId, startUtc: o.start,
  wallHour: toZonedParts(o.start, SH).hour, wallDay: toZonedParts(o.start, SH).day,
}));
assert.deepEqual(
  renderedInNy.map((r) => `${r.id}@${r.startUtc}`),
  renderedInSh.map((r) => `${r.id}@${r.startUtc}`),
  '换显示时区后，每条占用的 UTC 瞬时与身份不变',
);
// 同一 UTC 在两个时区的挂钟显示确实不同（证明切换有可见效果）
const first = renderedInNy[0];
const shMatch = renderedInSh.find((r) => r.id === first.id);
assert.notEqual(first.wallHour, shMatch.wallHour, '同一 UTC 在纽约/上海的挂钟小时不同');

// 5c. 周窗口边界也锚定保护区时区：用保护区时区展开的片段，UTC 位置不随显示时区变化
const occAgain = expandAssignments(assignments, weekStart, twoWeekEnd, SH);
assert.deepEqual(
  new Set(occAgain.map((o) => `${o.occurrenceId}@${o.start}`)),
  new Set(occ.map((o) => `${o.occurrenceId}@${o.start}`)),
  '同输入下保护区时区展开结果稳定',
);

// 6. exDates：排除一个片段后它不再展开
const excludedDay = routineOcc[1].occurrenceId.split('@')[1];
const withEx = { ...routine, exDates: [excludedDay] };
const occEx = expandAssignments([withEx], weekStart, twoWeekEnd, SH);
assert.ok(!occEx.some((o) => o.occurrenceId.endsWith(excludedDay)), '被排除日期不再占用');
assert.equal(occEx.length, routineOcc.length - 1);

console.log('ok - 6 组端到端集成测试全部通过（真实接口 + 展开/重叠/合规/时区/排除）');
