import { chromium } from 'playwright-core'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const URL = 'http://127.0.0.1:4173/'
const shots = []

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } })
const errors = []
page.on('pageerror', e => errors.push('pageerror: ' + e.message))
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()) })

await page.goto(URL)
await page.waitForSelector('.placeholder-card')

// 1) 载入黄昏广场示例底片
await page.getByRole('button', { name: '载入黄昏广场示例' }).first().click()
await page.waitForSelector('.konvajs-content canvas')
await page.waitForTimeout(600)
const hint = await page.locator('.topbar-hint').innerText()
const toast = await page.locator('.toast.suggest .toast-title').first().innerText()
console.log('顶栏光向:', hint)
console.log('提示气泡:', toast)
if (!hint.includes('左上')) throw new Error('光向分析未识别为左上方')
await page.screenshot({ path: 'smoke/shots/01-plate.png' })

// 2) 拖入水柱 / 雾化 / 灯光(Chromium 支持 HTML5 拖放合成)
const cards = page.locator('.catalog-card')
await page.dragAndDrop('.catalog-card:has-text("水柱图形")', '.canvas-wrap', { targetPosition: { x: 400, y: 500 } })
await page.waitForTimeout(200)
await cards.filter({ hasText: '雾化效果' }).first().hover()
await page.dragAndDrop('.catalog-card:has-text("雾化效果")', '.canvas-wrap', { targetPosition: { x: 700, y: 560 } })
await page.waitForTimeout(200)
await page.dragAndDrop('.catalog-card:has-text("灯光光斑")', '.canvas-wrap', { targetPosition: { x: 500, y: 300 } })
await page.waitForTimeout(400)

const layerRows = await page.locator('.layer-row').count()
console.log('图层栈行数(含背景):', layerRows)
if (layerRows !== 4) throw new Error('应存在 4 个图层(背景+3 特效),实际 ' + layerRows)

const lightToast = await page.locator('.toast.suggest', { hasText: '灯光光斑已添加' }).locator('.toast-body').innerText()
console.log('灯光提示:', lightToast)
if (!lightToast.includes('左上')) throw new Error('灯光未自动对齐左上光向')
await page.screenshot({ path: 'smoke/shots/02-three-effects.png' })

// 3) 选中水柱,验证属性面板出现射程/仰角
await page.locator('.layer-row', { hasText: '水柱 1' }).click()
await page.waitForTimeout(150)
const jetPanel = await page.locator('.props-scroll').innerText()
if (!jetPanel.includes('射程') || !jetPanel.includes('仰角')) throw new Error('水柱属性面板缺失')
console.log('水柱属性 OK')

// 4) 选中灯光,检查渐变中心已自动偏向左上(X 为负、Y 为负)
await page.locator('.layer-row', { hasText: '灯光光斑 1' }).click()
await page.waitForTimeout(150)
const sliders = await page.locator('.props-scroll input[type=range]').evaluateAll(nodes =>
  nodes.map(n => ({ aria: n.closest('.field')?.querySelector('.field-label')?.textContent?.trim(), value: +n.value })))
const offX = sliders.find(s => s.aria?.includes('渐变中心 X'))
const offY = sliders.find(s => s.aria?.includes('渐变中心 Y'))
console.log('光斑偏移:', offX, offY)
if (!(offX.value < 0 && offY.value < 0)) throw new Error('光斑渐变中心未偏向左上方')

// 5) 混合模式切换为滤色
await page.locator('.props-scroll select').selectOption('screen')
await page.waitForTimeout(150)

// 6) 关键帧:第 0 拍亮度 0.3 → 第 4 拍 1.3
async function setBeat(beat) {
  const ruler = page.locator('.beat-ruler')
  const box = await ruler.boundingBox()
  const xFrac = (beat + 0.5) / 17
  console.log(`setBeat(${beat}) ruler=`, JSON.stringify(box), 'click local x=', (box.width * xFrac).toFixed(1))
  await ruler.click({ position: { x: box.width * xFrac, y: box.height / 2 } })
  await page.waitForTimeout(150)
  console.log('  → 播放头:', (await page.locator('.beat-readout').innerText()).trim())
}
async function setBrightness(v) {
  const bright = page.locator('.field:has-text("亮度") input[type=range]').first()
  // range 用 setValue 再触发 input 事件
  await bright.evaluate((n, val) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(n, val)
    n.dispatchEvent(new Event('input', { bubbles: true }))
  }, v)
  await page.waitForTimeout(100)
}
await setBeat(0)
console.log('打点前播放头:', (await page.locator('.beat-readout').innerText()).trim())
await setBrightness(0.3)
await page.getByRole('button', { name: /打关键帧/ }).click()
await setBeat(4)
console.log('跳转后播放头:', (await page.locator('.beat-readout').innerText().catch(() => 'N/A')).trim())
await setBrightness(1.3)
await page.getByRole('button', { name: /打关键帧/ }).click()
await page.waitForTimeout(150)
console.log('关键帧行:', await page.locator('.kf-row').allInnerTexts())
const kfCount = await page.locator('.kf-diamond').count()
console.log('关键帧菱形数:', kfCount)
if (kfCount !== 2) throw new Error('应生成 2 个关键帧')
await page.screenshot({ path: 'smoke/shots/03-keyframes.png' })

// 7) 播放:回到第 0 拍后播放,等待若干拍,亮度应被插值驱动
await setBeat(0)
await page.getByRole('button', { name: '按节拍播放' }).click()
await page.waitForTimeout(2600)
const beatText = await page.locator('.beat-readout').innerText()
console.log('播放中:', beatText)
const curCell = await page.locator('.beat-cell.cur').count()
if (curCell !== 1) throw new Error('播放头未移动')
await page.screenshot({ path: 'smoke/shots/04-playing.png' })
await page.getByRole('button', { name: '暂停' }).click()

// 8) 图层栈操作:复制灯光
const before = await page.locator('.layer-row').count()
await page.locator('.layer-row', { hasText: '灯光光斑 1' }).locator('button[title="复制图层"]').click()
await page.waitForTimeout(150)
const after = await page.locator('.layer-row').count()
console.log('复制前后图层数:', before, '→', after)
if (after !== before + 1) throw new Error('复制图层失败')

// 9) 雾化属性
await page.locator('.layer-row', { hasText: '雾化 1' }).click()
await page.waitForTimeout(150)
const fogPanel = await page.locator('.props-scroll').innerText()
if (!fogPanel.includes('粒径') || !fogPanel.includes('浓度')) throw new Error('雾化属性面板缺失')

if (errors.length) {
  console.error('运行时错误:\n' + errors.join('\n'))
  process.exit(1)
}
console.log('全部冒烟检查通过,无控制台错误')
await browser.close()
