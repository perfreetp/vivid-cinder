// 发布产物：生成给小程序端的结构化数据包 + 自包含静态内容页
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveCards, SOLAR_TERMS } from './data.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const OUTPUT_DIR = path.join(__dirname, 'output')

const CN_NUM = ['壹', '贰', '叁', '肆', '伍', '陆']

export function escapeHtml(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function readCss(rel) {
  try {
    return fs.readFileSync(new URL(rel, import.meta.url), 'utf8')
  } catch {
    return ''
  }
}

// 小程序端结构化数据包：区块顺序、每个区块配置、解析后的卡片数据、主题配置
export function buildDataPacket(pkg) {
  const term = SOLAR_TERMS.find((t) => t.id === pkg.termId) || null
  const cards = resolveCards(pkg)
  return {
    schema: 'tcm-solar-content/v1',
    generatedAt: new Date().toISOString(),
    term: term && { id: term.id, name: term.name, pinyin: term.pinyin, index: term.index, season: term.season, range: term.range, theme: term.theme },
    page: {
      id: pkg.id,
      title: pkg.blocks.find((b) => b.type === 'title')?.data?.title || pkg.termName,
      status: 'published',
      publishedAt: pkg.publishedAt
    },
    theme: { ...pkg.theme, tokens: '见主题变量表：间距/字号/圆角/描边统一由 tokens.css 管理' },
    blocks: pkg.blocks.map((b, i) => ({
      order: i,
      id: b.id,
      type: b.type,
      enabled: b.enabled,
      density: b.density,
      data: b.data
    })),
    cards: {
      herbs: Object.values(cards.herbs),
      formulas: Object.values(cards.formulas),
      foods: cards.foods
    }
  }
}

function heading(block, idx, fallbackTitle) {
  const d = block.data || {}
  const title = d.title || fallbackTitle
  const subtitle = d.subtitle || ''
  return `
    <div class="block-head">
      <span class="block-head__index">${CN_NUM[idx] || idx + 1}</span>
      <div class="block-head__text">
        <h2 class="block-head__title">${escapeHtml(title)}</h2>
        ${subtitle ? `<p class="block-head__sub">${escapeHtml(subtitle)}</p>` : ''}
      </div>
      <span class="block-head__rule" aria-hidden="true"></span>
    </div>`
}

function renderTitle(b) {
  const d = b.data
  return `
  <header class="cp-title">
    <div class="cp-title__eyebrow">
      <span class="cp-title__seal">${escapeHtml(d.sealText || '养')}</span>
      <span class="cp-title__eyebrow-text">${escapeHtml(d.eyebrow || '')}</span>
    </div>
    <h1 class="cp-title__main">${escapeHtml(d.title)}</h1>
    <p class="cp-title__theme">${escapeHtml(d.themeLine || '')}</p>
    <p class="cp-title__meta">${escapeHtml(d.subtitle || '')}</p>
    <div class="cp-title__ornament" aria-hidden="true"><span></span><i>❖</i><span></span></div>
  </header>`
}

function renderIntro(b) {
  const d = b.data
  return `
  <div class="cp-intro">
    <span class="cp-intro__quote" aria-hidden="true">“</span>
    <p class="cp-intro__text">${escapeHtml(d.text)}</p>
    ${d.source ? `<p class="cp-intro__source">—— ${escapeHtml(d.source)}</p>` : ''}
  </div>`
}

function renderHerbs(b, cards) {
  const list = (b.data.herbIds || []).map((id) => cards.herbs[id]).filter(Boolean)
  const cardsHtml = list.map((h) => `
        <article class="herb-card">
          <div class="herb-card__visual">
            <span class="herb-card__glyph">${escapeHtml(h.name.slice(0, 1))}</span>
            <span class="herb-card__cat">${escapeHtml(h.category)}</span>
          </div>
          <div class="herb-card__body">
            <h3 class="herb-card__name">${escapeHtml(h.name)}<em>${escapeHtml(h.pinyin)}</em></h3>
            <div class="herb-card__meta">
              <span class="tag tag--nature">${escapeHtml(h.nature)}</span>
              <span class="tag">${escapeHtml(h.flavor)}</span>
              <span class="tag tag--meridian">归经 ${escapeHtml(h.meridian)}</span>
            </div>
            <p class="herb-card__efficacy">${escapeHtml(h.efficacy)}</p>
            <p class="herb-card__desc">${escapeHtml(h.desc)}</p>
            <p class="herb-card__caution">注意：${escapeHtml(h.caution)}</p>
          </div>
        </article>`).join('\n')
  return `${heading(b, 2, '药材卡片')}
      <div class="herb-grid">${cardsHtml}
      </div>`
}

function renderFormula(b, cards) {
  const list = (b.data.formulaIds || []).map((id) => cards.formulas[id]).filter(Boolean)
  const html = list.map((f) => `
        <article class="formula-card">
          <header class="formula-card__head">
            <div class="formula-card__titlewrap">
              <h3 class="formula-card__name">${escapeHtml(f.name)}<em>${escapeHtml(f.pinyin)}</em></h3>
              <p class="formula-card__source">${escapeHtml(f.source)} · ${escapeHtml(f.category)}</p>
            </div>
            <div class="formula-card__efficacy"><span class="formula-card__efficacy-label">功效</span>${escapeHtml(f.efficacy)}</div>
          </header>
          <div class="formula-card__grid">
            <section class="formula-card__compo">
              <h4 class="formula-card__h">组成</h4>
              <ul class="compo-chips">${f.composition.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul>
            </section>
            <section class="formula-card__notes">
              <p class="formula-card__row"><b>主治</b><span>${escapeHtml(f.indication)}</span></p>
              <p class="formula-card__row"><b>用法</b><span>${escapeHtml(f.usage)}</span></p>
              <p class="formula-card__row formula-card__row--caution"><b>宜忌</b><span>${escapeHtml(f.caution)}</span></p>
            </section>
          </div>
        </article>`).join('\n')
  return `${heading(b, 3, '方剂说明')}
      <div class="formula-list">${html}
      </div>`
}

function renderLifestyle(b) {
  const d = b.data
  const li = (arr, cls) => (arr || []).map((x) => `<li class="life-item life-item--${cls}"><span class="life-item__mark" aria-hidden="true">${cls === 'do' ? '宜' : '忌'}</span><span>${escapeHtml(x)}</span></li>`).join('')
  return `${heading(b, 4, '起居宜忌')}
      <div class="life-grid">
        <section class="life-col life-col--do">
          <h3 class="life-col__title"><span class="life-col__dot"></span>宜 · 顺时调养</h3>
          <ul class="life-list">${li(d.dos, 'do')}</ul>
        </section>
        <section class="life-col life-col--dont">
          <h3 class="life-col__title"><span class="life-col__dot"></span>忌 · 避伤正气</h3>
          <ul class="life-list">${li(d.donts, 'dont')}</ul>
        </section>
      </div>`
}

function renderFood(b) {
  const list = b.data.foods || []
  const html = list.map((f) => `
        <article class="food-card">
          <span class="food-card__kind">${escapeHtml(f.kind || '食单')}</span>
          <h3 class="food-card__name">${escapeHtml(f.name)}</h3>
          <p class="food-card__ing">${escapeHtml(f.ingredients || '')}</p>
          <p class="food-card__effect">${escapeHtml(f.effect || '')}</p>
        </article>`).join('\n')
  return `${heading(b, 5, '节气食单')}
      <div class="food-grid">${html}
      </div>`
}

const RENDERERS = {
  title: renderTitle,
  intro: renderIntro,
  herbs: renderHerbs,
  formula: renderFormula,
  lifestyle: renderLifestyle,
  food: renderFood
}

export function renderStaticHtml(pkg) {
  const cards = resolveCards(pkg)
  const tokensCss = readCss('../src/styles/tokens.css')
  const contentCss = readCss('../src/styles/content.css')
  const theme = pkg.theme || { mode: 'light', brand: 'cinnabar' }

  const sections = pkg.blocks
    .filter((b) => b.enabled !== false)
    .map((b, i) => {
      const renderer = RENDERERS[b.type]
      const inner = renderer ? renderer(b, cards) : ''
      const density = b.density || 'cozy'
      return `    <section class="cp-block cp-block--${b.type} cp-density--${density}" data-block-id="${escapeHtml(b.id)}" data-density="${density}" style="--block-order:${i}">\n${inner.split('\n').map((l) => '      ' + l).join('\n')}\n    </section>`
    })
    .join('\n')

  const term = SOLAR_TERMS.find((t) => t.id === pkg.termId)
  const now = new Date().toLocaleString('zh-CN', { hour12: false })

  return `<!doctype html>
<html lang="zh-CN" data-theme-mode="${theme.mode}" data-brand="${theme.brand}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>${escapeHtml(pkg.termName)} · 节气养生内容页</title>
<style>
${tokensCss}
${contentCss}
.static-note{max-width:1180px;margin:0 auto;padding:12px 24px;color:var(--c-ink-faint);font-size:12px;text-align:center}
</style>
</head>
<body>
<main class="content-page" data-theme-mode="${theme.mode}" data-brand="${theme.brand}">
  <div class="cp-inner">
${sections}
    <footer class="cp-footer">
      <span class="cp-footer__seal">中医馆 · 博物馆宣教</span>
      <p>《${escapeHtml(pkg.termName)}》节气养生内容 · 由中医药节气养生内容编排系统生成</p>
      <p class="cp-footer__meta">生成时间 ${escapeHtml(now)} · 养生建议仅供宣教参考，不能替代诊疗</p>
    </footer>
  </div>
</main>
</body>
</html>`
}

export function writeArtifacts(pkg) {
  const dir = path.join(OUTPUT_DIR, pkg.termId)
  fs.mkdirSync(dir, { recursive: true })
  const packet = buildDataPacket(pkg)
  const html = renderStaticHtml(pkg)
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(packet, null, 2), 'utf8')
  fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8')
  return {
    dir,
    htmlUrl: `/static/${pkg.termId}/index.html`,
    dataUrl: `/static/${pkg.termId}/package.json`,
    htmlBytes: Buffer.byteLength(html),
    packetBytes: Buffer.byteLength(JSON.stringify(packet, null, 2))
  }
}
