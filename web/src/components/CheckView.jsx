import React, { useMemo, useState, useEffect } from 'react';
import { useApp } from '../state/AppStore.jsx';
import { effectivePage } from '../state/viewModel.js';
import { checkAllPages } from '../lib/layoutCheck.js';
import PageCanvas from './PageCanvas.jsx';

const TYPE_LABEL = {
  'overflow-bleed': '越出出血位（红框）',
  'overflow-trim': '越出裁切线（红框）',
  'low-dpi': '图片分辨率低于 300dpi（红框）',
  'grid-misalign': '未对齐栏线（提示）',
};

export default function CheckView({ navigate }) {
  const { pages, fieldIndex } = useApp();
  const [pageNo, setPageNo] = useState(1);
  const [showGrid, setShowGrid] = useState(true);
  const [selectedBlock, setSelectedBlock] = useState(null);

  const { results, summary } = useMemo(() => checkAllPages(pages, fieldIndex), [pages, fieldIndex]);
  const effPages = useMemo(() => new Map(pages.map((p) => [p.pageNo, effectivePage(p, fieldIndex)])), [pages, fieldIndex]);

  useEffect(() => { if (!pages.find((p) => p.pageNo === pageNo) && pages.length) setPageNo(pages[0].pageNo); }, [pages, pageNo]);

  const cr = results.find((r) => r.pageNo === pageNo);
  const effPage = effPages.get(pageNo);
  const visibleResult = useMemo(() => {
    if (!cr) return cr;
    return { ...cr, issues: showGrid ? cr.issues : cr.issues.filter((i) => i.severity === 'red') };
  }, [cr, showGrid]);

  const goEdit = (blockId) => navigate(`/editor?p=${pageNo}&b=${encodeURIComponent(blockId)}`);
  const goPage = (n) => { setPageNo(n); setSelectedBlock(null); };

  if (!effPage || !cr) return <div className="view"><div className="panel empty"><div className="big">⊞</div>正在执行逐页校验…</div></div>;

  const pageIssues = [...cr.redIssues, ...cr.amberIssues].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'red' ? -1 : 1));

  return (
    <div className="view">
      <div className="stat-grid">
        <div className="stat-card ink"><span className="num">{summary.pages}</span><span className="lbl">整册页数（逐页比对）</span></div>
        <div className="stat-card red"><span className="num">{summary.redBlocks}</span><span className="lbl">红框问题块（越界 / 低 DPI）</span></div>
        <div className="stat-card red"><span className="num">{summary.pagesWithRed}</span><span className="lbl">存在红框的页码</span></div>
        <div className="stat-card amber"><span className="num">{summary.misalignedBlocks}</span><span className="lbl">栏线未对齐块（容差 1.2mm）</span></div>
      </div>

      <div className="page-chips">
        {results.map((r) => {
          const p = pages.find((x) => x.pageNo === r.pageNo);
          return (
            <button key={r.pageNo} className={`page-chip${r.pageNo === pageNo ? ' active' : ''}`} onClick={() => goPage(r.pageNo)}>
              P{r.pageNo} {p?.title || ''}
              {r.redCount > 0 && <span className="chip-iss">{r.redCount}</span>}
              {r.redCount === 0 && r.amberCount > 0 && <span className="chip-iss amber">{r.amberCount}</span>}
            </button>
          );
        })}
      </div>

      <div className="check-layout">
        <section className="panel canvas-panel" style={{ minHeight: '70vh' }}>
          <div className="canvas-toolbar">
            <button className="btn btn-xs" onClick={() => goPage(Math.max(1, pageNo - 1))}>← 上一页</button>
            <span className="ct-title">第 {pageNo} 页 · {effPage.title}</span>
            <span className="ct-sub">网格栏线 / 裁切线 / 出血位 / 分辨率</span>
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
              <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} style={{ marginRight: 5 }} />
                显示栏线偏差
              </label>
              <button className="btn btn-xs" onClick={() => goPage(Math.min(pages.length, pageNo + 1))}>下一页 →</button>
            </span>
          </div>
          <div className="canvas-scroll">
            <div className="page-stage">
              <PageCanvas
                page={effPage}
                checkResult={visibleResult}
                selectedBlockId={selectedBlock}
                onSelectBlock={setSelectedBlock}
                showGuides
              />
            </div>
          </div>
        </section>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
          <div className="panel panel-pad">
            <div className="panel-title"><span className="bar" />本页校验结果（{pageIssues.length}）</div>
            <div className="issue-list">
              {pageIssues.length === 0 && <div className="empty" style={{ padding: '24px 10px' }}><div className="big">✓</div>本页栏线对齐、无越界与低分辨率块</div>}
              {pageIssues.map((iss) => (
                <div key={iss.id} className={`issue-card${iss.severity === 'amber' ? ' amber' : ''}`}>
                  <div className="ic-head">
                    <span className={`badge ${iss.severity === 'red' ? 'b-red' : 'b-amber'}`}>{TYPE_LABEL[iss.type]}</span>
                    <b>P{pageNo} · {iss.blockName}</b>
                  </div>
                  <div className="ic-msg">{iss.message}</div>
                  <div className="ic-actions">
                    <button className="btn btn-sm btn-primary" onClick={() => goEdit(iss.blockId)}>去采编工作台修改此块</button>
                    {selectedBlock === iss.blockId && <span className="tiny muted">已在画布选中</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel panel-pad">
            <div className="panel-title"><span className="bar" />栏线对齐明细</div>
            <div style={{ overflowX: 'auto' }}>
              <table className="align-table">
                <thead><tr><th>图文块</th><th>左缘偏差</th><th>右缘偏差</th><th>结论</th></tr></thead>
                <tbody>
                  {cr.alignments.map((a) => (
                    <tr key={a.blockId} onClick={() => setSelectedBlock(a.blockId)} style={{ cursor: 'pointer' }}>
                      <td className="ellipsis" style={{ maxWidth: 150 }} title={a.blockName}>{a.blockName}</td>
                      <td className={a.left.ok ? 'ok' : 'bad'}>{a.left.ok ? '✓' : `✗ ${a.left.delta}mm`} <span className="muted">→{a.left.guideX}</span></td>
                      <td className={a.right.ok ? 'ok' : 'bad'}>{a.right.ok ? '✓' : `✗ ${a.right.delta}mm`} <span className="muted">→{a.right.guideX}</span></td>
                      <td className={a.aligned ? 'ok' : 'bad'}>{a.aligned ? '对齐' : '偏差'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="hint" style={{ marginTop: 8 }}>容差 {cr.alignments[0]?.tolerance ?? 1.2}mm；蓝虚线为网格栏线，黑实线为裁切线，橙虚线为出血边界（默认 3mm）。</div>
          </div>
        </div>
      </div>
    </div>
  );
}
