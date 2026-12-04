// 节气日期工具：按二十四节气的常见交节日估算“当期节气”
const TERM_DAY = [
  ['xiaohan', 105], ['dahan', 120], ['lichun', 203], ['yushui', 218],
  ['jingzhe', 305], ['chunfen', 320], ['qingming', 404], ['guyu', 419],
  ['lixia', 505], ['xiaoman', 520], ['mangzhong', 605], ['xiazhi', 621],
  ['xiaoshu', 706], ['dashu', 722], ['liqiu', 807], ['chushu', 822],
  ['bailu', 907], ['qiufen', 922], ['hanlu', 1008], ['shuangjiang', 1023],
  ['lidong', 1107], ['xiaoxue', 1122], ['daxue', 1206], ['dongzhi', 1221]
]

export function getCurrentTermId(date = new Date()) {
  // getMonth() 为 0-based，需 +1 后拼成 MMDD（如 12 月 5 日 → 1205）
  const mmdd = (date.getMonth() + 1) * 100 + date.getDate()
  let current = 'dongzhi' // 1 月初（小寒前）仍属冬至气
  for (const [id, day] of TERM_DAY) {
    if (mmdd >= day) current = id
  }
  return current
}

export const CN_NUM = ['壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌']

export function formatTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function formatFullTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function downloadJson(filename, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}
