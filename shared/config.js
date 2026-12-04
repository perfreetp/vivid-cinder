// 任务类型驱动的字段配置：表单按此动态渲染，校验也按 required/type 执行
export const TASK_TYPES = [
  {
    key: 'routine',
    label: '日常巡线',
    color: '#2f7d4f',
    defaultSlaMinutes: null,
    fields: [
      { key: 'routeName', label: '巡线路线', type: 'text', required: true, placeholder: '如：东坡-瞭望塔线' },
      { key: 'area', label: '巡护区域', type: 'text', required: true, placeholder: '如：核心区北片' },
      { key: 'guardCount', label: '同行人数', type: 'number', required: true, min: 1 },
      { key: 'note', label: '备注', type: 'textarea', required: false },
    ],
  },
  {
    key: 'emergency',
    label: '应急核查',
    color: '#c0392b',
    // 选择该类型时自动带出：事件编号 + 响应时限
    autoFill: { eventCode: 'gen', responseSlaMinutes: 60 },
    fields: [
      { key: 'eventCode', label: '事件编号', type: 'text', required: true, readonly: true, hint: '系统自动生成，可重新生成' },
      { key: 'responseSlaMinutes', label: '响应时限（分钟）', type: 'number', required: true, min: 0, hint: '不得少于 30 分钟' },
      { key: 'incidentDesc', label: '事件描述', type: 'textarea', required: true },
      { key: 'contact', label: '现场联系人', type: 'text', required: false },
    ],
  },
  {
    key: 'maintenance',
    label: '设备维护',
    color: '#b9770e',
    fields: [
      { key: 'deviceCode', label: '设备编号', type: 'text', required: true, placeholder: '如：CAM-N-017' },
      { key: 'maintenanceItem', label: '维护内容', type: 'textarea', required: true },
      { key: 'maintainer', label: '负责厂商/人员', type: 'text', required: true },
      { key: 'powerOffRequired', label: '是否需断电', type: 'select', required: true,
        options: [{ value: 'yes', label: '是' }, { value: 'no', label: '否' }] },
    ],
  },
];

export const RESOURCE_GROUPS = [
  { key: 'guard', label: '巡护员' },
  { key: 'vehicle', label: '巡护车辆' },
  { key: 'drone', label: '无人机' },
];

export function getTaskConfig(key) {
  return TASK_TYPES.find((t) => t.key === key) || null;
}

let seq = 0;
export function genEventCode() {
  // 形如 EVT-20261205-0007；服务端也有一份同规则实现
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  seq += 1;
  return `EVT-${ymd}-${String(seq).padStart(4, '0')}`;
}
