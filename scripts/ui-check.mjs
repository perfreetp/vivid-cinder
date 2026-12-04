// 无头浏览器 UI 巡检：截图三断点/三主题，并真实走通 编辑→提交→批注→退回→重提→发布
// 运行：node scripts/ui-check.mjs（默认读取 .dev-port.txt，或用 UI_PORT=xxxx）
import fs from 'node:fs'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const PORT = process.env.UI_PORT
  || (fs.existsSync(path.join(process.cwd(), '.dev-port.txt'))
    ? fs.readFileSync(path.join(process.cwd(), '.dev-port.txt'), 'utf8').trim()
    : '5173')
const BASE = `http://127.0.0.1:${PORT}`
const SHOT_DIR = path.join(process.cwd(), 'ui-shots')
fs.mkdirSync(SHOT_DIR, { recursive: true })

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const issues = []
const stepErrors = []

function log(...a) { console.log('[ui-check]', ...a) }

async function shot(page, name, fullPage = false) {
  const file = path.join(SHOT_DIR, `${name}.png`)
  await page.screenshot({ path: file, fullPage })
  log('shot', name)
}

// 按可见文本点击元素
async function clickText(page, selector, text, timeout = 8000) {
  await page.waitForFunction(([sel, txt]) => {
    const els = [...document.querySelectorAll(sel)]
    return els.some((e) => e.offsetParent !== null && e.textContent.replace(/\s+/g, '').includes(txt.replace(/\s+/g, '')))
  }, { timeout }, [selector, text])
  await page.evaluate(([sel, txt]) => {
    const els = [...document.querySelectorAll(sel)]
    const el = els.find((e) => e.offsetParent !== null && e.textContent.replace(/\s+/g, '').includes(txt.replace(/\s+/g, '')))
    if (!el) throw new Error(`未找到可点击元素: ${sel} ~ ${txt}`)
    el.click()
  }, [selector, text])
  await new Promise((r) => setTimeout(r, 500))
}

async function countCols(page, sel) {
  return page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return -1
    return getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length
  }, sel)
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--force-device-scale-factor=1', '--disable-gpu']
})
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('favicon')) issues.push(`console.error: ${m.text()}`) })
page.on('pageerror', (e) => issues.push(`pageerror: ${e.message}`))
page.on('requestfailed', (r) => { if (!r.url().includes('favicon')) issues.push(`requestfailed: ${r.url()} :: ${r.failure()?.errorText}`) })
page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('favicon')) issues.push(`HTTP ${r.status()} ${r.url()}`) })

// 每次巡检前重置演示数据，保证流程幂等
await fetch(`${BASE}/api/dev/reset`, { method: 'POST' })
log('demo data reset')

try {
  // 1. 总览
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle0', timeout: 30000 })
  await page.waitForSelector('.term-card', { timeout: 15000 })
  await new Promise((r) => setTimeout(r, 800))
  await shot(page, '01-dashboard', true)
  log('dashboard term cards =', await page.$$eval('.term-card', (els) => els.length))

  // 2. 编辑器桌面 + 四列
  await page.goto(`${BASE}/editor/xiaoxue`, { waitUntil: 'networkidle0', timeout: 30000 })
  await page.waitForSelector('.block-edit-card', { timeout: 15000 })
  await page.waitForSelector('.preview-col .herb-card', { timeout: 15000 })
  await new Promise((r) => setTimeout(r, 1200))
  const colsDesktop = await countCols(page, '.preview-col .herb-grid')
  log('desktop herb columns =', colsDesktop)
  await shot(page, '02-editor-desktop')

  // 3. 平板两列
  await clickText(page, '.preview-toolbar .segmented button', '平板')
  await new Promise((r) => setTimeout(r, 700))
  const colsTablet = await countCols(page, '.preview-col .herb-grid')
  log('tablet herb columns =', colsTablet)
  await shot(page, '03-editor-tablet')

  // 4. 手机单列 + 导语不溢出
  await clickText(page, '.preview-toolbar .segmented button', '手机')
  await new Promise((r) => setTimeout(r, 700))
  const colsPhone = await countCols(page, '.preview-col .herb-grid')
  const introOverflow = await page.evaluate(() => {
    const t = document.querySelector('.preview-col .cp-intro__text')
    return t ? { scrollWidth: t.scrollWidth, clientWidth: t.clientWidth, overflow: t.scrollWidth - t.clientWidth } : null
  })
  log('phone herb columns =', colsPhone, 'intro overflow =', JSON.stringify(introOverflow))
  await shot(page, '04-editor-phone')

  // 5. 主题：墨韵青瓷暗色 / 馆藏赭金
  await clickText(page, '.preview-toolbar .segmented button', '桌面')
  await clickText(page, '.theme-preset-btn', '墨韵青瓷')
  await new Promise((r) => setTimeout(r, 700))
  const themeDark = await page.evaluate(() => {
    const el = document.querySelector('.preview-col .content-page')
    return { mode: el.getAttribute('data-theme-mode'), brand: el.getAttribute('data-brand'), bg: getComputedStyle(el).backgroundColor }
  })
  log('dark theme =', JSON.stringify(themeDark))
  await shot(page, '05-editor-dark-ink')

  await clickText(page, '.theme-preset-btn', '馆藏赭金')
  await new Promise((r) => setTimeout(r, 600))
  const themeOchre = await page.evaluate(() => {
    const el = document.querySelector('.preview-col .content-page')
    return { mode: el.getAttribute('data-theme-mode'), brand: el.getAttribute('data-brand') }
  })
  log('ochre theme =', JSON.stringify(themeOchre))
  await shot(page, '06-editor-museum-ochre')
  await clickText(page, '.theme-preset-btn', '宣纸朱砂')

  // 6. 工作室窄屏（手机视口下编排台堆叠）
  await page.setViewport({ width: 390, height: 844 })
  await page.reload({ waitUntil: 'networkidle0' })
  await page.waitForSelector('.block-edit-card', { timeout: 15000 })
  await new Promise((r) => setTimeout(r, 800))
  await shot(page, '07-editor-studio-phone')
  await page.setViewport({ width: 1440, height: 900 })

  // 7. 编辑提交
  await page.goto(`${BASE}/editor/xiaoxue`, { waitUntil: 'networkidle0' })
  await page.waitForSelector('.block-edit-card', { timeout: 15000 })
  await new Promise((r) => setTimeout(r, 1200))
  await clickText(page, '.editor-topbar__actions .btn--primary', '提交审核')
  await page.waitForSelector('.flow-banner--pending', { timeout: 15000 })
  await new Promise((r) => setTimeout(r, 600))
  await shot(page, '08-editor-submitted')
  log('submit OK, status badge =', await page.$$eval('.editor-topbar .status-badge', (e) => e[0]?.textContent.trim()))

  // 8. 审核台：区块批注
  await page.goto(`${BASE}/review/xiaoxue`, { waitUntil: 'networkidle0' })
  await page.waitForSelector('.review-panel .block-outline', { timeout: 15000 })
  await page.waitForSelector('.outline-item', { timeout: 10000 })
  await clickText(page, '.outline-item', '药材卡片区')
  await page.waitForSelector('.composer textarea', { timeout: 5000 })
  await page.type('.composer textarea', '药材卡片请把肉桂放到第一位，并在功效中补充温肾散寒的说明。')
  await clickText(page, '.composer .btn--primary', '提交区块批注')
  await page.waitForSelector('.review-comments .rcard', { timeout: 10000 })
  await new Promise((r) => setTimeout(r, 500))
  await shot(page, '09-review-comment')
  log('review comments =', await page.$$eval('.review-comments .rcard', (e) => e.length))

  // 9. 退回
  await clickText(page, '.review-actionbar .btn--danger-soft', '退回修改')
  await page.waitForSelector('.modal-wrap .modal textarea', { timeout: 5000 })
  await page.type('.modal-wrap .modal textarea', '请按药材区块批注调整排序后重新提交。')
  await clickText(page, '.modal__foot .btn--danger', '确认退回')
  await page.waitForSelector('.review-state--returned', { timeout: 10000 })
  await new Promise((r) => setTimeout(r, 500))
  await shot(page, '10-review-returned')
  log('return OK')

  // 10. 编辑侧看到批注并定位
  await page.goto(`${BASE}/editor/xiaoxue`, { waitUntil: 'networkidle0' })
  await page.waitForSelector('.flow-banner--returned', { timeout: 15000 })
  await clickText(page, '.flow-banner--returned .banner-link', '批注')
  await page.waitForSelector('.comments-drawer .comment-card', { timeout: 10000 })
  await new Promise((r) => setTimeout(r, 400))
  await shot(page, '11-editor-comments-drawer')
  await clickText(page, '.comments-drawer .comment-card .btn--surface', '定位到')
  await new Promise((r) => setTimeout(r, 900))
  const locatedCard = await page.$('.block-edit-card.is-highlighted')
  const locatedPreview = await page.$('.preview-col .cp-block.is-highlight')
  log('locate highlight: editor card =', !!locatedCard, ' preview block =', !!locatedPreview)
  await shot(page, '12-editor-locate-highlight')
  // 关闭抽屉
  await page.click('.comments-drawer .drawer__head .btn--icon')
  await new Promise((r) => setTimeout(r, 400))

  // 11. 重新提交
  await clickText(page, '.editor-topbar__actions .btn--primary', '重新提交')
  await page.waitForSelector('.flow-banner--pending', { timeout: 15000 })
  await new Promise((r) => setTimeout(r, 500))
  await shot(page, '13-editor-resubmitted')
  log('resubmit OK')

  // 12. 审核发布 + 产物弹窗
  await page.goto(`${BASE}/review/xiaoxue`, { waitUntil: 'networkidle0' })
  await page.waitForSelector('.review-actionbar .btn--success', { timeout: 15000 })
  await clickText(page, '.review-actionbar .btn--success', '审核通过并发布')
  await page.waitForSelector('.publish-result', { timeout: 20000 })
  await new Promise((r) => setTimeout(r, 800))
  await shot(page, '14-publish-result-modal')
  log('publish modal OK')

  // 13. 静态预览（桌面 + 手机）
  await page.goto(`${BASE}/static/xiaoxue/index.html`, { waitUntil: 'networkidle0' })
  await page.waitForSelector('.content-page .herb-grid', { timeout: 10000 })
  await new Promise((r) => setTimeout(r, 600))
  const staticColsDesktop = await countCols(page, '.herb-grid')
  await shot(page, '15-static-desktop', true)
  await page.setViewport({ width: 390, height: 844 })
  await page.reload({ waitUntil: 'networkidle0' })
  await new Promise((r) => setTimeout(r, 600))
  const staticColsPhone = await countCols(page, '.herb-grid')
  await shot(page, '16-static-phone', true)
  log('static columns desktop/phone =', staticColsDesktop, '/', staticColsPhone)
  await page.setViewport({ width: 1440, height: 900 })

  // 14. 素材库
  await page.goto(`${BASE}/library`, { waitUntil: 'networkidle0' })
  await page.waitForSelector('.lib-herb', { timeout: 15000 })
  await new Promise((r) => setTimeout(r, 800))
  await shot(page, '17-library-herbs', true)
  await clickText(page, '.lib-tabs button', '方剂')
  await page.waitForSelector('.lib-formula', { timeout: 10000 })
  await new Promise((r) => setTimeout(r, 600))
  await shot(page, '18-library-formulas', true)
  log('library formula cards =', await page.$$eval('.lib-formula', (e) => e.length))

  // 15. 已发布示例页（秋分种子数据）
  await page.goto(`${BASE}/published/qiufen`, { waitUntil: 'networkidle0' })
  await page.waitForSelector('.content-page', { timeout: 15000 })
  await new Promise((r) => setTimeout(r, 800))
  await shot(page, '19-published-qiufen')
  log('ALL UI STEPS DONE')
} catch (e) {
  stepErrors.push(e.stack || e.message)
  console.error('[ui-check] STEP FAILED:', e.message)
  try { await shot(page, 'error-state') } catch { /* ignore */ }
} finally {
  await browser.close()
}

console.log('\n===== UI CHECK REPORT =====')
console.log('step errors:', stepErrors.length)
stepErrors.forEach((e) => console.error('  !', e.split('\n').slice(0, 3).join('\n    ')))
console.log('browser issues:', issues.length)
issues.slice(0, 30).forEach((i) => console.error('  -', i))
fs.writeFileSync(path.join(SHOT_DIR, 'report.json'), JSON.stringify({ stepErrors, issues }, null, 2))
process.exit(stepErrors.length || issues.length ? 1 : 0)
