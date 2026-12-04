/**
 * 版面规格字段定义与校验规则 —— 前后端共用的单一数据源。
 * 前端网格列定义、粘贴/编辑校验与服务端提交校验都引用这里。
 *
 * 字段 key 为前端/API 使用的驼峰名；column 为 SQLite rows 表的列名。
 */

export const EDITABLE_FIELDS = [
  {
    key: 'width',
    column: 'width',
    label: '版心宽',
    unit: 'mm',
    min: 120,
    max: 200,
    integer: true,
    step: 1,
    hint: '版心宽度，单位毫米，范围 120–200'
  },
  {
    key: 'height',
    column: 'height',
    label: '版心高',
    unit: 'mm',
    min: 210,
    max: 297,
    integer: true,
    step: 1,
    hint: '版心高度，单位毫米，范围 210–297'
  },
  {
    key: 'cols',
    column: 'cols',
    label: '栏数',
    unit: '栏',
    min: 1,
    max: 6,
    integer: true,
    step: 1,
    hint: '版面分栏数，整数 1–6'
  },
  {
    key: 'fontSize',
    column: 'font_size',
    label: '字号',
    unit: 'pt',
    min: 6,
    max: 18,
    integer: false,
    step: 0.5,
    hint: '正文字号，单位磅(pt)，范围 6–18，支持半磅'
  },
  {
    key: 'lineHeight',
    column: 'line_height',
    label: '行距',
    unit: 'pt',
    min: 10,
    max: 36,
    integer: false,
    step: 0.5,
    hint: '行距，单位磅(pt)，范围 10–36，支持半磅'
  },
  {
    key: 'caption',
    column: 'caption',
    label: '图注字数',
    unit: '字',
    min: 0,
    max: 600,
    integer: true,
    step: 1,
    hint: '图注文字字数，整数 0–600，无图注填 0'
  }
];

export const FIELD_MAP = Object.fromEntries(EDITABLE_FIELDS.map((f) => [f.key, f]));

/** 解析数字：接受 10、10.5、"10.5"、全角数字等；失败返回 null */
export function parseNumber(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim();
  if (s === '') return null;
  // 全角数字 / 常见单位后缀
  s = s.replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
  s = s.replace(/[，,]/g, '');
  s = s.replace(/(mm|MM|毫米|pt|PT|磅|栏|字)$/i, '').trim();
  // 允许 10.5 / .5
  if (!/^[+-]?\d+(\.\d+)?$|^[+-]?\.\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * 校验某个字段值。
 * @returns {{ok:true, value:number} | {ok:false, reason:string}}
 */
export function validateValue(fieldKey, raw) {
  const rule = FIELD_MAP[fieldKey];
  if (!rule) return { ok: false, reason: `未知字段「${fieldKey}」` };
  const n = parseNumber(raw);
  if (n === null) {
    return { ok: false, reason: `「${rule.label}」需要填写数值，收到的内容「${String(raw).slice(0, 20)}」不是有效数字` };
  }
  if (rule.integer && !Number.isInteger(n)) {
    return { ok: false, reason: `「${rule.label}」必须是整数，当前值 ${n}` };
  }
  if (n < rule.min || n > rule.max) {
    return {
      ok: false,
      reason: `「${rule.label}」数值越界：${n}${rule.unit} 超出允许范围 ${rule.min}–${rule.max}${rule.unit}`
    };
  }
  // 半磅步长校验（字号/行距）：对齐到 step
  if (!rule.integer && rule.step && rule.step < 1) {
    const stepped = Math.round(n / rule.step) * rule.step;
    if (Math.abs(stepped - n) > 1e-6) {
      return { ok: false, reason: `「${rule.label}」需按 ${rule.step} 磅步进（如 10、10.5、11），当前值 ${n}` };
    }
  }
  return { ok: true, value: n };
}

/** 把一行服务端 row（snake/camel 混合）按字段 key 取值 */
export function getFieldValue(row, fieldKey) {
  const rule = FIELD_MAP[fieldKey];
  if (!rule) return undefined;
  return row[fieldKey] !== undefined ? row[fieldKey] : row[rule.column];
}

export const STATUS_META = {
  pending: { label: '待核对', type: 'info' },
  staged: { label: '已暂存', type: 'warning' },
  submitted: { label: '已提交', type: 'primary' },
  approved: { label: '终审通过', type: 'success' },
  returned: { label: '已退回', type: 'danger' }
};

export const ACTION_META = {
  submit: { label: '提交', color: '#2563eb' },
  overwrite: { label: '冲突覆盖', color: '#d97706' },
  keep: { label: '保留服务器版', color: '#64748b' },
  concurrent: { label: '同事并发修改', color: '#dc2626' },
  chief_return: { label: '主编退回', color: '#dc2626' },
  chief_approve: { label: '主编终审通过', color: '#16a34a' }
};
