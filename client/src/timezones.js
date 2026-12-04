// 可选时区：记录统一按 UTC 存储，展示与计算按所选 IANA 时区
export const TIME_ZONES = [
  { value: 'Asia/Shanghai', label: '保护区当地时间（北京 UTC+8）' },
  { value: 'Asia/Urumqi', label: '乌鲁木齐时间（UTC+6）' },
  { value: 'Asia/Bangkok', label: '曼谷（UTC+7）' },
  { value: 'Asia/Tokyo', label: '东京（UTC+9）' },
  { value: 'Europe/London', label: '伦敦（UTC+0/+1）' },
  { value: 'America/New_York', label: '纽约（UTC-5/-4）' },
  { value: 'America/Los_Angeles', label: '洛杉矶（UTC-8/-7）' },
  { value: 'Pacific/Auckland', label: '奥克兰（UTC+12/+13）' },
];

// 数据固有语义时区：重复规则的星期与“当地时刻”、合规判定都锚定保护区时区，
// 与用户切换的“显示时区”解耦——换显示时区只改文本，不改占用格子的 UTC 位置。
export const RESERVE_TZ = 'Asia/Shanghai';
export const DEFAULT_TZ = RESERVE_TZ;
const STORAGE_KEY = 'patrol.tz';

export function loadTz() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v && TIME_ZONES.some((z) => z.value === v)) return v;
  } catch { /* ignore */ }
  return DEFAULT_TZ;
}

export function saveTz(tz) {
  try { localStorage.setItem(STORAGE_KEY, tz); } catch { /* ignore */ }
}
