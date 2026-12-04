import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../state/AppStore.jsx';
import { effectivePage } from '../state/viewModel.js';
import { checkPage } from '../lib/layoutCheck.js';
import { Q } from '../lib/contract.js';
import PageCanvas from './PageCanvas.jsx';
import Inspector from './Inspector.jsx';

export default function EditorView({ route }) {
  const { pages, fieldIndex, snap, addAnnotation, toast } = useApp();
  const [pageNo, setPageNo] = useState(() => Number(route.params.p) || 1);
  const [selectedBlockId, setSelectedBlockId] = useState(route.params.b || null);
  const [annotateMode, setAnnotateMode] = useState(false);
  const [pendingPin, setPendingPin] = useState(null);
  const [showGuides, setShowGuides] = useState(true);

  // 校验页跳转带的 ?p=&b= 参数
  useEffect(() => {
    if (route.params.p) setPageNo(Number(route.params.p) || 1);
    if (route.params.b) setSelectedBlockId(route.params.b);
  }, [route.params.p, route.params.b]);

  const rawPage = pages.find((p) => p.pageNo === pageNo) || pages[0];

  const effPage = useMemo(
    () => (rawPage ? effectivePage(rawPage, fieldIndex) : null),
    [rawPage, fieldIndex],
  );
  const checkResult = useMemo(
    () => (effPage ? checkPage(effPage, fieldIndex) : null),
    [effPage, fieldIndex],
  );

  // 每页状态点
  const pageDots = useMemo(() => {
    const dots = new Map();
    for (const p of pages) {
      const eff = effectivePage(p, fieldIndex);
      const cr = checkPage(eff, fieldIndex);
      const items = snap.queue.filter((i) => i.pageNo === p.pageNo);
      const hasConflict = items.some((i) => i.status === Q.CONFLICT);
      const hasPending = items.some((i) => [Q.QUEUED, Q.SYNCING, Q.FAILED].includes(i.status));
      dots.set(p.pageNo, { red: cr.redCount > 0, amber: cr.amberCount > 0, pending: hasPending, conflict: hasConflict, redCount: cr.redCount });
    }
    return dots;
  }, [pages, fieldIndex, snap.queue]);

  if (!effPage) {
    return <div className="view"><div className="panel empty"><div className="big">📚</div>正在载入画册版面…</div></div>;
  }

  const selectPage = (n) => {
    setPageNo(n);
    setSelectedBlockId(null);
    setPendingPin(null);
    setAnnotateMode(false);
  };

  const armAnnotate = () => {
    setAnnotateMode((v) => !v);
    setPendingPin(null);
    setSelectedBlockId(null);
  };

  const handlePlace = (p) => {
    // 限制在含出血的整页范围内
    const bleed = effPage.bleedMm ?? 3;
    const x = Math.max(-bleed - 2, Math.min(effPage.trimWmM + bleed + 2, p.x));
    const y = Math.max(-bleed - 2, Math.min(effPage.trimHmM + bleed + 2, p.y));
    setPendingPin({ x, y });
    setAnnotateMode(false);
  };

  const savePin = async (text) => {
    if (!pendingPin) return;
    await addAnnotation(pageNo, { xMm: pendingPin.x, yMm: pendingPin.y, text });
    setPendingPin(null);
  };

  const redBlocks = checkResult.redBlockIds.length;

  return (
    <div className="view" style={{ padding: 14 }}>
      <div className="editor-layout">
        {/* 左：页序号列表 */}
        <aside className="panel page-list">
          <div className="panel-title"><span className="bar" />画册页序
            <span className="spacer tiny muted">{pages.length} 页</span>
          </div>
          <div className="page-list-body">
            {pages.map((p) => {
              const d = pageDots.get(p.pageNo) || {};
              return (
                <button key={p.pageNo} className={`page-item${p.pageNo === pageNo ? ' active' : ''}`} onClick={() => selectPage(p.pageNo)}>
                  <span className="pno">{String(p.pageNo).padStart(2, '0')}</span>
                  <span className="pt">
                    <b>{p.title}</b>
                    <small>{p.kicker || `P${p.pageNo}`}</small>
                  </span>
                  <span className="page-dots" title={`红框问题 ${d.redCount ?? 0}`}>
                    {d.conflict && <span className="pdot conflict" />}
                    {d.red && <span className="pdot red" />}
                    {d.amber && !d.red && <span className="pdot amber" />}
                    {d.pending && <span className="pdot pending" />}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* 中：版面画布 */}
        <section className="panel canvas-panel">
          <div className="canvas-toolbar">
            <span className="ct-title">第 {pageNo} 页 · {effPage.title}</span>
            <span className="ct-sub">{effPage.trimWmM}×{effPage.trimHmM}mm · 出血 {effPage.bleedMm}mm · {effPage.grid.columns} 栏</span>
            <span className="spacer" style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                <input type="checkbox" checked={showGuides} onChange={(e) => setShowGuides(e.target.checked)} style={{ marginRight: 5 }} />
                栏线
              </label>
              <button className={`btn btn-sm ${annotateMode ? 'btn-accent' : 'btn-tea'}`} onClick={armAnnotate}>
                📌 {annotateMode ? '点击版面落点…' : '添加批注'}
              </button>
              {redBlocks > 0 && <span className="badge b-red b-dot">本页 {checkResult.redCount} 处红框</span>}
            </span>
          </div>
          {annotateMode && (
            <div style={{ padding: '7px 14px', background: 'var(--amber-soft)', color: '#a85e12', fontSize: 12.5, fontWeight: 700, borderBottom: '1px solid var(--line)' }}>
              批注模式：在版面任意位置点击，放置批注点位（坐标按毫米记录）；点击块也可落点。
            </div>
          )}
          <div className="canvas-scroll">
            <div className="page-stage">
              <PageCanvas
                page={effPage}
                checkResult={checkResult}
                selectedBlockId={selectedBlockId}
                onSelectBlock={setSelectedBlockId}
                annotateMode={annotateMode}
                onPlaceAnnotation={handlePlace}
                showGuides={showGuides}
              />
            </div>
          </div>
        </section>

        {/* 右：检查器 */}
        <Inspector
          page={effPage}
          checkResult={checkResult}
          selectedBlockId={selectedBlockId}
          annotateMode={annotateMode}
          onArmAnnotate={armAnnotate}
          pendingPin={pendingPin}
          onCancelPin={() => setPendingPin(null)}
          onSavePin={savePin}
        />
      </div>
    </div>
  );
}
