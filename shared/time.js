// 纯时间工具：内部一律 UTC（毫秒时间戳），展示时按目标时区换算。
// 所有函数无副作用、无第三方依赖，浏览器与 Node 均可运行。

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

export { DAY_MS, HOUR_MS, MINUTE_MS };

// 某时刻在指定 IANA 时区下的 UTC 偏移（毫秒，东八区为 +480*60000）
export function tzOffsetMs(utcMs, timeZone) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const parts = dtf.formatToParts(new Date(utcMs));
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'),
    get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

// UTC 毫秒 -> 该时区下的“挂钟时间” Date 对象（其 UTC 字段承载挂钟分量，切勿直接当 UTC 解释）
export function toZonedParts(utcMs, timeZone) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    weekday: 'short',
  });
  const parts = dtf.formatToParts(new Date(utcMs));
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  const weekday = parts.find((p) => p.type === 'weekday').value;
  return {
    year: get('year'), month: get('month'), day: get('day'),
    hour: get('hour'), minute: get('minute'), second: get('second'),
    weekday,
    wallUtc: Date.UTC(get('year'), get('month') - 1, get('day'),
      get('hour'), get('minute'), get('second')),
  };
}

// 挂钟分量（Date.UTC 编码的毫秒）+ 时区 -> 真实 UTC 毫秒。
// 处理夏令时：若该挂钟时间落在跳变间隙/重影，按偏移做最近校正。
export function zonedWallToUtc(wallUtc, timeZone) {
  let guess = wallUtc - tzOffsetMs(wallUtc, timeZone);
  // 二次校正：用算出的 UTC 再取一次偏移，覆盖 DST 跳变
  const off2 = tzOffsetMs(guess, timeZone);
  guess = wallUtc - off2;
  const off3 = tzOffsetMs(guess, timeZone);
  if (off3 !== off2) guess = wallUtc - off3;
  return guess;
}

// 某 UTC 时刻在指定时区下的当地零点（00:00）对应的 UTC 毫秒
export function startOfDayInZone(utcMs, timeZone) {
  const p = toZonedParts(utcMs, timeZone);
  const wallMidnight = Date.UTC(p.year, p.month - 1, p.day);
  return zonedWallToUtc(wallMidnight, timeZone);
}

// 加 n 个“当地日”（跨 DST 也保持挂钟时刻不变）
export function addZonedDays(utcMs, days, timeZone) {
  const p = toZonedParts(utcMs, timeZone);
  const wall = Date.UTC(p.year, p.month - 1, p.day + days, p.hour, p.minute, p.second);
  return zonedWallToUtc(wall, timeZone);
}

// 对齐到 30 分钟网格（按当地挂钟时间取整，再折回 UTC）
export function snapToGrid(utcMs, gridMinutes, timeZone) {
  const grid = gridMinutes * MINUTE_MS;
  const p = toZonedParts(utcMs, timeZone);
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const snapped = Math.round(wall / grid) * grid;
  return zonedWallToUtc(snapped, timeZone);
}

// 时长（小时）
export function durationHours(startUtc, endUtc) {
  return (endUtc - startUtc) / HOUR_MS;
}

const pad = (n) => String(n).padStart(2, '0');

// 格式化为 "MM-dd HH:mm"（指定时区）
export function fmtRange(startUtc, endUtc, timeZone) {
  const a = toZonedParts(startUtc, timeZone);
  const b = toZonedParts(endUtc, timeZone);
  return `${pad(a.month)}-${pad(a.day)} ${pad(a.hour)}:${pad(a.minute)} – ` +
    `${pad(b.month)}-${pad(b.day)} ${pad(b.hour)}:${pad(b.minute)}`;
}

export function fmtTime(utcMs, timeZone) {
  const p = toZonedParts(utcMs, timeZone);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

export function fmtDay(utcMs, timeZone) {
  const p = toZonedParts(utcMs, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

// datetime-local 输入框值 "YYYY-MM-DDTHH:mm"（指定时区的挂钟时间）
export function toLocalInputValue(utcMs, timeZone) {
  const p = toZonedParts(utcMs, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

export function fromLocalInputValue(value, timeZone) {
  if (!value) return null;
  const [d, t] = value.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [hh, mm] = (t || '00:00').split(':').map(Number);
  return zonedWallToUtc(Date.UTC(y, m - 1, day, hh, mm, 0), timeZone);
}

export function offsetLabel(utcMs, timeZone) {
  const off = tzOffsetMs(utcMs, timeZone);
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  return `UTC${sign}${Math.floor(abs / HOUR_MS)}:${pad((abs % HOUR_MS) / MINUTE_MS)}`;
}

// 按当地挂钟小时取小时序号（0-23）
export function localHour(utcMs, timeZone) {
  return toZonedParts(utcMs, timeZone).hour;
}
