/** 网格列几何与列顺序（ProofGrid 与粘贴映射共用） */
import { FIELD_MAP } from '../../shared/spec-rules.js';

export const ROW_H = 40;
export const HEAD_H = 44;
export const OVERSCAN = 14;

export const CONTENT_COLUMNS = [
  { key: 'width', width: 106 },
  { key: 'height', width: 106 },
  { key: 'cols', width: 86 },
  { key: 'fontSize', width: 98 },
  { key: 'lineHeight', width: 98 },
  { key: 'caption', width: 118 }
];

export const GRID_COLUMNS = [
  { key: '__index', label: '序号', width: 56, align: 'center', frozen: 'left', type: 'index' },
  { key: 'name', label: '条目名称', width: 300, align: 'left', frozen: 'left', type: 'text' },
  { key: 'section', label: '所属栏目', width: 142, align: 'center', type: 'text' },
  ...CONTENT_COLUMNS.map((c) => {
    // 字段元数据从共享规则表取（label/unit/校验范围）
    const meta = FIELD_MAP[c.key];
    return {
      key: c.key, label: meta.label, unit: meta.unit, width: c.width,
      align: 'center', type: 'numeric', field: meta
    };
  }),
  { key: 'status', label: '修订状态', width: 158, align: 'center', frozen: 'right', type: 'status' }
];

export const COL_INDEX = Object.fromEntries(GRID_COLUMNS.map((c, i) => [c.key, i]));
export const CONTENT_W = GRID_COLUMNS.reduce((sum, c) => sum + c.width, 0);

/** 冻结列的 sticky 偏移（按同组冻结列宽度累加） */
export function frozenOffset(col) {
  if (col.frozen === 'left') {
    let offset = 0;
    for (const c of GRID_COLUMNS) {
      if (c.key === col.key) break;
      if (c.frozen === 'left') offset += c.width;
    }
    return offset;
  }
  if (col.frozen === 'right') {
    let offset = 0;
    const idx = GRID_COLUMNS.findIndex((c) => c.key === col.key);
    for (let i = idx + 1; i < GRID_COLUMNS.length; i++) {
      if (GRID_COLUMNS[i].frozen === 'right') offset += GRID_COLUMNS[i].width;
    }
    return offset;
  }
  return 0;
}

export function parseTsv(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  // Excel 复制末尾常带一个换行，产生空行，去掉唯一的尾部空行
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines.map((line) => line.split('\t'));
}

export function formatCellValue(row, col, stagedPatch) {
  if (stagedPatch && stagedPatch[col.key] !== undefined) return stagedPatch[col.key];
  const v = row[col.key];
  if (v === null || v === undefined) return '';
  return v;
}
