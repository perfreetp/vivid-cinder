import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, device, shortDeviceId } from '../lib/client.js'
import { go } from '../lib/router.js'
import HerbGlyph, { toneBackground } from './HerbGlyph.jsx'

const PAGE_SIZE = 6

function Icon({ name, size = 18 }) {
  const paths = {
    back: <path d="M15 18l-6-6 6-6" />,
    gear: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></>,
    ar: <><path d="M3 7V5a2 2 0 0 1 2-2h2" /><path d="M17 3h2a2 2 0 0 1 2 2v2" /><path d="M21 17v2a2 2 0 0 1-2 2h-2" /><path d="M7 21H5a2 2 0 0 1-2-2v-2" /><circle cx="12" cy="12" r="3" /></>,
    check: <path d="M20 6L9 17l-5-5" />,
    leaf: <><path d="M11 20A7 7 0 0 1 4 13c0-6 7-9 16-9 0 9-3 16-9 16z" /><path d="M4 20c4-6 8-8 12-10" /></>,
    phone: <><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" /></>,
    box: <><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" /><path d="M3.3 7L12 12l8.7-5M12 22V12" /></>
  }
  return <svg className="ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

function CaseCard({ c, onOpen }) {
  const p = c.progress
  const pct = p?.percent || 0
  return (
    <button className="case-card fade-up" onClick={() => onOpen(c.id)} aria-label={`AR 识药：${c.name}`}>
      <div className="case-cover" style={{ background: toneBackground(c.coverTone) }}>
        <div className="glyph-wrap"><HerbGlyph kind={c.modelKind} label={c.name} /></div>
        <div className="cover-veil" />
        <div className="cover-tags">
          <span className="tag tag-dynasty">{c.dynasty}</span>
        </div>
        {p?.checkedIn && (
          <span className="seal seal-sm cover-checkin seal-stamp" title="已打卡">打卡</span>
        )}
        <span className="cover-ar-hint"><Icon name="ar" size={13} />AR 识别</span>
      </div>
      <div className="case-body">
        <div className="case-name-row">
          <span className="case-name">{c.name}</span>
          <span className="case-pinyin">{c.pinyin}</span>
        </div>
        <div className="case-latin">{c.latin}</div>
        <div className="case-tagline">{c.tagline}</div>
        <div className="case-summary">{c.summary}</div>
        <div className="case-meta">
          <span className="tag tag-zone">{c.segCount} 段讲解 · {Math.round(c.durationSec / 60)}′{String(c.durationSec % 60).padStart(2, '0')}″</span>
        </div>
        <div className="case-progress">
          <div className="progress-line">
            <span className={p?.allCompleted ? 'badge-done' : pct > 0 ? 'badge-doing' : 'badge-none'}>
              {p?.allCompleted ? '✓ 讲解已完成' : pct > 0 ? `收听中 ${p.completedSegments}/${p.totalSegments} 段` : '尚未收听'}
            </span>
            <span>{pct}%</span>
          </div>
          <div className="progress-track"><div className={`progress-fill ${p?.allCompleted ? 'done' : ''}`} style={{ width: `${pct}%` }} /></div>
        </div>
      </div>
    </button>
  )
}

export default function HallPage() {
  const [meta, setMeta] = useState(null)
  const [hallId, setHallId] = useState('h1')
  const [zoneId, setZoneId] = useState('')
  const [q, setQ] = useState('')
  const [debouncedQ, setDebouncedQ] = useState('')
  const [items, setItems] = useState([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [progressMap, setProgressMap] = useState({})
  const [checkins, setCheckins] = useState({})
  const syncSince = useRef(Date.now())
  const qTimer = useRef(null)

  // 元数据
  useEffect(() => { api.meta().then(setMeta).catch(() => {}) }, [])

  // 搜索防抖
  useEffect(() => {
    clearTimeout(qTimer.current)
    qTimer.current = setTimeout(() => setDebouncedQ(q.trim()), 280)
    return () => clearTimeout(qTimer.current)
  }, [q])

  const loadPage = useCallback(async (targetPage, { append = false } = {}) => {
    if (append) setLoadingMore(true); else setLoading(true)
    try {
      const data = await api.cases({ page: targetPage, pageSize: PAGE_SIZE, hallId, zoneId: zoneId || undefined, q: debouncedQ || undefined })
      setItems((prev) => append ? [...prev, ...data.items] : data.items)
      setPage(data.page); setTotal(data.total); setTotalPages(data.totalPages); setHasMore(data.hasMore)
    } catch (err) {
      console.error('加载展柜失败', err)
    } finally {
      setLoading(false); setLoadingMore(false)
    }
  }, [hallId, zoneId, debouncedQ])

  // 筛选变化回到第一页
  useEffect(() => { loadPage(1) }, [loadPage])

  const refreshProgress = useCallback(async () => {
    try {
      const p = await api.progress()
      setProgressMap(p.cases || {})
      setCheckins(p.checkins || {})
    } catch { /* ignore */ }
  }, [])
  useEffect(() => { refreshProgress() }, [refreshProgress])

  // 维护端改动轮询同步（增量 patch，不打断分页）
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const sync = await api.sync(syncSince.current - 5000)
        syncSince.current = sync.serverTime
        if (sync.changes?.length) {
          for (const ch of sync.changes) {
            try {
              const detail = await api.caseDetail(ch.id)
              setItems((prev) => prev.map((it) => it.id === detail.id ? { ...it, ...detail, progress: it.progress } : it))
            } catch { /* ignore */ }
          }
          refreshProgress()
        }
      } catch { /* 服务未启动时静默 */ }
    }, 6000)
    const onFocus = () => { loadPage(1); refreshProgress() }
    window.addEventListener('focus', onFocus)
    return () => { clearInterval(timer); window.removeEventListener('focus', onFocus) }
  }, [loadPage, refreshProgress])

  const zones = useMemo(() => (meta?.zones || []).filter((z) => z.hallId === hallId), [meta, hallId])
  const checkedCount = Object.keys(checkins).length
  const doneCount = Object.values(progressMap).filter((p) => p.allCompleted).length

  return (
    <div className="paper-bg">
      <header className="site-header">
        <div className="container inner">
          <div className="brand">
            <span className="brand-mark"><Icon name="leaf" size={26} /></span>
            <div className="brand-text">
              <div className="brand-title">本草镜</div>
              <div className="brand-sub">中医药博物馆 · AR 识药导览</div>
            </div>
          </div>
          <div className="header-spacer" />
          <span className="device-pill" title={device.model}>
            <Icon name="phone" size={15} />
            <span className="dev-id">{shortDeviceId()}</span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{device.model}</span>
          </span>
          <button className="btn btn-ghost btn-sm" onClick={() => go('/admin')}>
            <Icon name="gear" size={16} />讲解员维护台
          </button>
        </div>
      </header>

      <main className="container">
        <section className="hero">
          <div className="hero-grid">
            <div>
              <h1>悬壶展厅，<span className="accent">识药见本草</span></h1>
              <p className="lead">选择一个药材展柜，点击「AR 识别」，相机中将浮现三维药材模型与讲解标注。转动、缩放、跟随信息卡，聆听每一味药的故事。</p>
            </div>
            <div className="hero-actions">
              <button className="btn btn-primary" onClick={() => document.getElementById('cases')?.scrollIntoView({ behavior: 'smooth' })}>
                <Icon name="box" size={17} />浏览展柜
              </button>
              <button className="btn btn-ghost" onClick={() => go('/admin')}>维护入口</button>
            </div>
          </div>
          <div className="stats-strip">
            <div className="stat-card"><span className="num">{meta?.caseCount ?? '—'}</span><span className="lbl">在展药材<br />展柜</span></div>
            <div className="stat-card"><span className="num jade">{checkedCount}</span><span className="lbl">本设备<br />已打卡</span></div>
            <div className="stat-card"><span className="num gold">{doneCount}</span><span className="lbl">已完成<br />讲解</span></div>
            <div className="stat-card"><span className="num">{meta?.segmentCount ?? '—'}</span><span className="lbl">分段<br />讲解音频</span></div>
          </div>
        </section>

        <section id="cases">
          <div className="hall-tabs" role="tablist">
            {(meta?.halls || []).map((h) => (
              <button key={h.id} className={`hall-tab ${hallId === h.id ? 'active' : ''}`} onClick={() => { setHallId(h.id); setZoneId('') }} role="tab" aria-selected={hallId === h.id}>
                <div className="ht-name">{h.shortName}
                  <span className="ht-count">{meta?.hallCounts?.[h.id] ?? ''} 柜</span>
                </div>
                <div className="ht-intro">{h.intro}</div>
              </button>
            ))}
          </div>

          <div className="filter-bar">
            <div className="zone-chips">
              <button className={`chip ${zoneId === '' ? 'active' : ''}`} onClick={() => setZoneId('')}><span className="dot" />全部主题</button>
              {zones.map((z) => (
                <button key={z.id} className={`chip ${zoneId === z.id ? 'active' : ''}`} onClick={() => setZoneId(z.id)} title={z.desc}>
                  <span className="dot" style={{ background: z.icon === 'flower' ? '#b8862b' : z.icon === 'bark' ? '#96603c' : z.icon === 'berry' ? '#b3402f' : '#4f7a63' }} />
                  {z.name}
                </button>
              ))}
            </div>
            <div className="search-box">
              <Icon name="search" size={16} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索药名 / 拼音 / 功效…" aria-label="搜索药材" />
            </div>
          </div>

          {loading ? (
            <div className="row-loading"><span className="spinner dark" /> &nbsp;正在布置展厅…</div>
          ) : items.length === 0 ? (
            <div className="empty-state">
              <Icon name="search" size={64} />
              <p>没有找到匹配的展柜，换个关键词或主题试试。</p>
            </div>
          ) : (
            <>
              <div className="case-grid">
                {items.map((c) => <CaseCard key={c.id} c={c} onOpen={(id) => go(`/ar/${id}`)} />)}
              </div>
              <div className="list-meta">已加载 {items.length} / {total} 个展柜 · 第 {page} / {totalPages} 页{zoneId ? ` · ${zones.find((z) => z.id === zoneId)?.name || ''}` : ''}</div>
              {hasMore && (
                <div className="load-more-wrap">
                  <button className="btn btn-primary" disabled={loadingMore} onClick={() => loadPage(page + 1, { append: true })}>
                    {loadingMore ? <><span className="spinner" />加载中…</> : <>加载更多展柜 <Icon name="ar" size={16} /></>}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </main>

      <footer className="page-footer">
        <div className="container">
          <div className="tech"><span>React 18</span><span>Three.js / WebGL</span><span>本地模拟接口服务</span><span>分块断点续传</span><span>设备级收听记录</span></div>
          <div>本草镜 AR 识药导览 · 博物馆数字化演示项目 · 药材知识仅供科普，不构成用药建议</div>
        </div>
      </footer>
    </div>
  )
}
