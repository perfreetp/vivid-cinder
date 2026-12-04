// 校验规则：硬校验（拦住提交）与合规提示（软提示，日历标红/文案警告）
import { durationHours, localHour } from './time.js';

export const MAX_DURATION_HOURS = 6;
export const NIGHT_START_HOUR = 22;
export const MIN_RESPONSE_MINUTES = 30;

// 按任务类型配置产出逐字段错误；返回 { fieldErrors: {...}, hardErrors: [...] }
export function validateAssignmentData(data, taskConfig) {
  const fieldErrors = {};
  const hardErrors = [];

  if (!data || !data.taskType) {
    hardErrors.push('请选择任务类型');
  }
  if (!data.resourceId) fieldErrors.resourceId = '请选择巡护资源';
  if (!Number.isFinite(data.startUtc)) {
    fieldErrors.startUtc = '请填写开始时间';
  }
  if (!Number.isFinite(data.endUtc)) {
    fieldErrors.endUtc = '请填写结束时间';
  }
  if (Number.isFinite(data.startUtc) && Number.isFinite(data.endUtc)) {
    if (data.endUtc <= data.startUtc) {
      fieldErrors.endUtc = '结束时间必须晚于开始时间';
    }
  }

  const fields = taskConfig?.fields || [];
  for (const f of fields) {
    const v = data.fields?.[f.key];
    const empty = v === undefined || v === null || String(v).trim() === '';
    if (f.required && empty) {
      fieldErrors[`fields.${f.key}`] = `请填写${f.label}`;
    }
    if (!empty && f.type === 'number') {
      const n = Number(v);
      if (!Number.isFinite(n)) fieldErrors[`fields.${f.key}`] = `${f.label}必须是数字`;
    }
  }

  // 跨字段：应急核查的响应时限不得少于 30 分钟
  const sla = data.fields?.responseSlaMinutes;
  if (data.taskType === 'emergency' && sla !== undefined && sla !== null && sla !== '') {
    const n = Number(sla);
    if (Number.isFinite(n) && n < MIN_RESPONSE_MINUTES) {
      fieldErrors['fields.responseSlaMinutes'] =
        `响应时限不得少于 ${MIN_RESPONSE_MINUTES} 分钟（当前 ${n} 分钟）`;
    }
  }

  // 重复规则完整性
  if (data.recurrence) {
    if (!Array.isArray(data.recurrence.weekdays) || data.recurrence.weekdays.length === 0) {
      fieldErrors['recurrence.weekdays'] = '请至少选择一个重复星期';
    }
    if (!Number.isFinite(data.recurrence.untilUtc)) {
      fieldErrors['recurrence.untilUtc'] = '请选择重复截止日期';
    } else if (Number.isFinite(data.startUtc) && data.recurrence.untilUtc < data.startUtc) {
      fieldErrors['recurrence.untilUtc'] = '截止日期不能早于首次开始时间';
    }
  }

  for (const msg of Object.values(fieldErrors)) hardErrors.push(msg);
  return { fieldErrors, hardErrors, valid: hardErrors.length === 0 };
}

// 合规（软）检查：连续巡护 > 6 小时；22:00 后出发。均按保护区当地时间判定。
export function complianceChecks(startUtc, endUtc, timeZone) {
  const warnings = [];
  if (!Number.isFinite(startUtc) || !Number.isFinite(endUtc) || endUtc <= startUtc) {
    return warnings;
  }
  const hours = durationHours(startUtc, endUtc);
  if (hours > MAX_DURATION_HOURS) {
    warnings.push({
      code: 'TOO_LONG',
      message: `连续巡护 ${hours.toFixed(1)} 小时，超过 ${MAX_DURATION_HOURS} 小时上限，不合规`,
    });
  }
  const startHour = localHour(startUtc, timeZone);
  if (startHour >= NIGHT_START_HOUR) {
    warnings.push({
      code: 'NIGHT_START',
      message: `当地 ${String(startHour).padStart(2, '0')} 点后出发（夜间 ${NIGHT_START_HOUR}:00 起），不合规`,
    });
  }
  return warnings;
}

// 同资源重叠检测。occurrences: expandAssignments 的结果；
// 忽略自身（同 assignmentId + 同一天的自身片段）。
export function findOverlaps(target, occurrences) {
  const conflicts = [];
  const seen = new Set();
  for (const o of occurrences) {
    if (o.assignmentId === target.assignmentId) continue;
    if (o.assignment.resourceId !== target.resourceId) continue;
    const overlap = Math.min(target.end, o.end) - Math.max(target.start, o.start);
    if (overlap > 0) {
      const key = o.occurrenceId;
      if (seen.has(key)) continue;
      seen.add(key);
      conflicts.push({ occurrence: o, overlapMs: overlap });
    }
  }
  return conflicts;
}
