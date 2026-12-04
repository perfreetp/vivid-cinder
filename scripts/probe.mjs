import fs from 'node:fs'
import puppeteer from 'puppeteer-core'

const PORT = process.env.UI_PORT || fs.readFileSync('.dev-port.txt', 'utf8').trim()
const BASE = `http://127.0.0.1:${PORT}`
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

await fetch(`${BASE}/api/dev/reset`, { method: 'POST' })

// 1) 直接看接口数据
const apiData = await (await fetch(`${BASE}/api/packages/by-term/xiaoxue`)).json()
console.log('API blocks:', apiData.package.blocks.map((b) => `${b.type}:${b.enabled}`).join(','))
const herbBlock = apiData.package.blocks.find((b) => b.type === 'herbs')
console.log('herbIds:', herbBlock.data.herbIds)
console.log('cards.herbs keys:', Object.keys(apiData.cards.herbs))
console.log('cards.formulas keys:', Object.keys(apiData.cards.formulas))
console.log('herb resolve sample:', apiData.cards.herbs['h-rougui']?.name)

// 2) 浏览器里看 DOM
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })
const responses = []
page.on('response', (r) => { if (r.url().includes('/api/') || r.status() >= 400) responses.push(`${r.status()} ${r.url()}`) })
page.on('console', (m) => console.log('[console]', m.type(), m.text().slice(0, 300)))
page.on('pageerror', (e) => console.log('[pageerror]', e.message))

await page.goto(`${BASE}/editor/xiaoxue`, { waitUntil: 'networkidle0' })
await new Promise((r) => setTimeout(r, 6000))

const state = await page.evaluate(() => {
  const q = (s) => document.querySelectorAll(s).length
  const herbSection = document.querySelector('.cp-block--herbs')
  let pinia = null
  try {
    const app = document.querySelector('#app').__vue_app__
    const p = app.config.globalProperties.$pinia
    const wf = p.state.value.workflow
    pinia = {
      hasCurrent: !!wf.current,
      currentKeys: wf.current ? Object.keys(wf.current) : null,
      cardsKeys: wf.current?.cards ? Object.keys(wf.current.cards) : null,
      herbsKeys: wf.current?.cards?.herbs ? Object.keys(wf.current.cards.herbs) : null,
      pkgHerbIds: wf.current?.package?.blocks?.find((b) => b.type === 'herbs')?.data?.herbIds,
      loadedAt: wf.loadedAt,
      saving: wf.saving
    }
  } catch (e) { pinia = `pinia inspect error: ${e.message}` }
  return {
    url: location.href,
    blockEditCards: q('.block-edit-card'),
    herbCardsAll: q('.herb-card'),
    herbCardsInPreview: q('.preview-col .herb-card'),
    herbGrid: q('.preview-col .herb-grid'),
    builderHidden: q('.cp-block--builder-hidden'),
    drawerOpen: q('.comments-drawer'),
    herbSectionHtmlLen: herbSection?.innerHTML.length || 0,
    herbSectionText: (herbSection?.textContent || '').slice(0, 200),
    contentPageTheme: document.querySelector('.preview-col .content-page')?.getAttribute('data-theme-mode'),
    pinia
  }
})
console.log('DOM STATE:', JSON.stringify(state, null, 2))
console.log('RESPONSES:\n' + responses.join('\n'))
await page.screenshot({ path: 'ui-shots/probe-editor.png' })
await browser.close()
