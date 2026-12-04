// 前端主题预设（与服务端 data.js 的 THEME_PRESETS / BRANDS 对应）
export const BRANDS = [
  { id: 'cinnabar', name: '朱砂', color: '#B23A30' },
  { id: 'celadon', name: '青瓷', color: '#2E7D6B' },
  { id: 'ochre', name: '赭金', color: '#96682C' },
  { id: 'indigo', name: '黛蓝', color: '#33507C' }
]

// 预览区三种主题：宣纸朱砂（亮）/ 墨韵青瓷（暗）/ 馆藏赭金（亮·品牌）
export const THEME_PRESETS = [
  { id: 'paper-cinnabar', name: '宣纸朱砂', mode: 'light', brand: 'cinnabar', swatch: '#B23A30' },
  { id: 'ink-celadon', name: '墨韵青瓷', mode: 'dark', brand: 'celadon', swatch: '#6FC3B0' },
  { id: 'museum-ochre', name: '馆藏赭金', mode: 'light', brand: 'ochre', swatch: '#96682C' }
]

export const DEVICES = [
  { id: 'desktop', name: '桌面', width: 1280, label: '≥1025 · 四列' },
  { id: 'tablet', name: '平板', width: 834, label: '641–1024 · 两列' },
  { id: 'phone', name: '手机', width: 390, label: '≤640 · 单列' }
]
