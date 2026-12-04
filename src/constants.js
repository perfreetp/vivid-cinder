export const BUILDINGS = ['A栋', 'B栋', 'C栋', 'D栋', 'E栋', 'F栋', 'G栋', 'H栋']
export const DEVICE_TYPES = ['烟感探测器', '手动报警按钮', '室内消防栓', '应急照明灯', '监控摄像头', '门禁控制器', '灭火器', '喷淋头']
export const STATUSES = ['正常', '异常', '待核查', '已停用']
export const TEAMS = {
  '维保一组': ['A栋', 'B栋'],
  '维保二组': ['C栋', 'D栋'],
  '维保三组': ['E栋', 'F栋'],
  '维保四组': ['G栋', 'H栋'],
}

export const ROW_H = 36

// 列定义：id/building 左冻结，status 右冻结
export const COLUMNS = [
  { key: 'id', title: '部位编号', width: 130, sticky: 'left', left: 0, editable: false },
  { key: 'building', title: '楼栋', width: 90, sticky: 'left', left: 130, editable: true },
  { key: 'room', title: '房间', width: 90, editable: true },
  { key: 'deviceType', title: '设备类型', width: 140, editable: true },
  { key: 'owner', title: '责任人', width: 100, editable: true },
  { key: 'lastCheckDate', title: '上次检查日期', width: 130, editable: true },
  { key: 'remark', title: '备注', width: 240, editable: true },
  { key: 'status', title: '状态', width: 90, sticky: 'right', editable: true },
]
export const TOTAL_WIDTH = COLUMNS.reduce((a, c) => a + c.width, 0)

// 粘贴 / 批量赋值 / 单元格编辑共用的校验与归一化
export function validateValue(key, raw) {
  const v = String(raw ?? '').trim()
  switch (key) {
    case 'lastCheckDate': {
      const m = v.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/)
      if (!m) return { ok: false }
      return { ok: true, value: `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` }
    }
    case 'status':
      return STATUSES.includes(v) ? { ok: true, value: v } : { ok: false }
    case 'building':
      return BUILDINGS.includes(v) ? { ok: true, value: v } : { ok: false }
    case 'deviceType':
      return DEVICE_TYPES.includes(v) ? { ok: true, value: v } : { ok: false }
    default:
      return { ok: true, value: v }
  }
}
