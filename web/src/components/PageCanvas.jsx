import React, { useRef } from 'react';
import { columnGuides } from '../lib/layoutCheck.js';
import { resolveImageSrc } from '../state/viewModel.js';

function labelWidth(text) {
  return [...text].reduce((n, ch) => n + (/[一-鿿]/.test(ch) ? 2.95 : 1.65), 0) + 1.8;
}

/**
 * 版面画布：坐标单位 = 毫米，原点为裁切线左上角。
 * page：effectivePage() 结果；checkResult：checkPage() 结果（可选）
 */
export default function PageCanvas({
  page, checkResult, selectedBlockId, onSelectBlock,
  annotateMode = false, onPlaceAnnotation, showGuides = true, showIssues = true,
}) {
  const svgRef = useRef(null);
  const trimW = page.trimWmM ?? 210;
  const trimH = page.trimHmM ?? 285;
  const bleed = page.bleedMm ?? 3;
  const pad = 12;
  const vbX = -bleed - pad;
  const vbY = -bleed - pad;
  const vbW = trimW + bleed * 2 + pad * 2;
  const vbH = trimH + bleed * 2 + pad * 2;
  const { guides } = columnGuides(page);

  const toMm = (e) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const p = pt.matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  const handleRootClick = (e) => {
    if (!annotateMode || !onPlaceAnnotation) return;
    const p = toMm(e);
    if (p) onPlaceAnnotation(p);
  };

  const handleBlockClick = (e, b) => {
    e.stopPropagation();
    if (annotateMode && onPlaceAnnotation) {
      const p = toMm(e);
      if (p) onPlaceAnnotation(p);
      return;
    }
    onSelectBlock?.(b.id);
  };

  // 同一方块的多个问题标签纵向错开
  const labelsByBlock = new Map();
  const issueOverlays = [];
  if (showIssues && checkResult) {
    for (const iss of checkResult.issues) {
      const idx = labelsByBlock.get(iss.blockId) ?? 0;
      labelsByBlock.set(iss.blockId, idx + 1);
      issueOverlays.push({ iss, stackIdx: idx });
    }
  }

  return (
    <svg
      ref={svgRef}
      className={`page-svg${annotateMode ? ' annotating' : ''}`}
      viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
      xmlns="http://www.w3.org/2000/svg"
      onClick={handleRootClick}
      role="img"
      aria-label={`第 ${page.pageNo} 页版面`}
    >
      <defs>
        <filter id="paperShadow" x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx="0" dy="0.6" stdDeviation="0.8" floodColor="#000" floodOpacity="0.18" />
        </filter>
      </defs>

      {/* 出血纸底 */}
      <rect x={-bleed} y={-bleed} width={trimW + bleed * 2} height={trimH + bleed * 2} fill="#ffffff" filter="url(#paperShadow)" />
      {/* 出血边界 */}
      <rect x={-bleed} y={-bleed} width={trimW + bleed * 2} height={trimH + bleed * 2}
        fill="none" stroke="#d9822b" strokeWidth={0.18} strokeDasharray="1.4 1.2" opacity={0.8} />
      {/* 裁切线 */}
      <rect x={0} y={0} width={trimW} height={trimH} fill="none" stroke="#1f2a24" strokeWidth={0.32} />
      {/* 四角裁切标记 */}
      {[
        <g key="cm-tl" stroke="#1f2a24" strokeWidth={0.22}>
          <line x1={-5} y1={0} x2={-0.9} y2={0} /><line x1={0} y1={-5} x2={0} y2={-0.9} />
        </g>,
        <g key="cm-tr" stroke="#1f2a24" strokeWidth={0.22}>
          <line x1={trimW + 0.9} y1={0} x2={trimW + 5} y2={0} /><line x1={trimW} y1={-5} x2={trimW} y2={-0.9} />
        </g>,
        <g key="cm-bl" stroke="#1f2a24" strokeWidth={0.22}>
          <line x1={-5} y1={trimH} x2={-0.9} y2={trimH} /><line x1={0} y1={trimH + 0.9} x2={0} y2={trimH + 5} />
        </g>,
        <g key="cm-br" stroke="#1f2a24" strokeWidth={0.22}>
          <line x1={trimW + 0.9} y1={trimH} x2={trimW + 5} y2={trimH} /><line x1={trimW} y1={trimH + 0.9} x2={trimW} y2={trimH + 5} />
        </g>,
      ]}

      {/* 栏线网格 */}
      {showGuides && guides.map((g, i) => (
        <line key={`g-${i}`} x1={g.x} y1={0} x2={g.x} y2={trimH}
          stroke="#2f6fb0" strokeWidth={0.16} strokeDasharray="1.1 1.1" opacity={0.5} />
      ))}

      {/* 图文块视觉 */}
      {page.blocks.map((b) => {
        if (b.type === 'image') {
          const src = resolveImageSrc(b.image);
          return src ? (
            <image key={b.id} href={src} x={b.x} y={b.y} width={b.w} height={b.h}
              preserveAspectRatio="none" style={{ display: 'block' }} />
          ) : (
            <rect key={b.id} x={b.x} y={b.y} width={b.w} height={b.h} fill="#e8e2d0" />
          );
        }
        return (
          <foreignObject key={b.id} x={b.x} y={b.y} width={b.w} height={b.h} style={{ overflow: 'hidden' }}>
            <div
              xmlns="http://www.w3.org/1999/xhtml"
              style={{
                width: '100%', height: '100%', margin: 0,
                fontSize: `${b.fontSizeMm ?? 4.2}px`,
                lineHeight: b.lineHeight ?? 1.7,
                color: b.color || '#2c3a33',
                fontWeight: b.weight || 400,
                textAlign: b.align || 'left',
                letterSpacing: b.letterSpacingMm ? `${b.letterSpacingMm}px` : undefined,
                whiteSpace: 'pre-wrap', wordBreak: 'break-word', overflow: 'hidden',
                background: b.bg || 'transparent',
                padding: b.bg ? '0.6px' : 0,
                boxSizing: 'border-box',
              }}
            >{b.text || ''}</div>
          </foreignObject>
        );
      })}

      {/* 选中框 */}
      {selectedBlockId && (() => {
        const b = page.blocks.find((x) => x.id === selectedBlockId);
        if (!b) return null;
        return (
          <rect className="blk-outline" x={b.x - 0.4} y={b.y - 0.4} width={b.w + 0.8} height={b.h + 0.8}
            fill="rgba(47,111,176,0.06)" stroke="#2f6fb0" strokeWidth={0.5} strokeDasharray="1.6 0.9" pointerEvents="none" />
        );
      })()}

      {/* 校验红框/琥珀框 + 标签 */}
      {issueOverlays.map(({ iss, stackIdx }) => {
        const red = iss.severity === 'red';
        const color = red ? '#d62828' : '#d9822b';
        const label = iss.type === 'low-dpi' ? `低清 ${iss.dpi}dpi · P${page.pageNo}`
          : iss.type === 'overflow-bleed' ? `超出出血位 · P${page.pageNo}`
          : iss.type === 'overflow-trim' ? `越出裁切线 · P${page.pageNo}`
          : `栏线偏差 · P${page.pageNo}`;
        const lw = labelWidth(label);
        const ly = iss.rect.y - 1.2 - stackIdx * 4.4;
        const lx = Math.max(vbX + 0.5, Math.min(iss.rect.x, vbX + vbW - lw - 1));
        return (
          <g key={iss.id} pointerEvents="none">
            <rect x={iss.rect.x} y={iss.rect.y} width={iss.rect.w} height={iss.rect.h}
              fill={red ? 'rgba(214,40,40,0.08)' : 'rgba(217,130,43,0.07)'}
              stroke={color} strokeWidth={red ? 0.65 : 0.45} strokeDasharray={red ? undefined : '2 1.2'} />
            <g transform={`translate(${lx},${ly})`}>
              <rect x={0} y={-4.2} width={lw} height={4.1} rx={0.8} fill={color} />
              <text x={0.9} y={-1.25} fontSize={2.85} fill="#fff" fontWeight={800} style={{ fontFamily: 'inherit' }}>{label}</text>
            </g>
          </g>
        );
      })}

      {/* 改动角标 */}
      {page.blocks.map((b) => {
        const f = b._field;
        if (!f || !(f.origin === 'local-pending' || f.status === 'conflict')) return null;
        return (
          <g key={`chg-${b.id}`} pointerEvents="none" transform={`translate(${b.x + b.w - 5.2},${b.y - 0.2})`}>
            <rect x={0} y={0} width={5.2} height={5.2} rx={0.8} fill={f.status === 'conflict' ? '#d62828' : '#b83a2a'} />
            <text x={2.6} y={3.9} fontSize={3.1} fill="#fff" fontWeight={800} textAnchor="middle">改</text>
          </g>
        );
      })}

      {/* 批注钉 */}
      {page.annotations.map((a, i) => (
        <g key={a.id} transform={`translate(${a.xMm},${a.yMm})`} style={{ cursor: 'help' }}>
          <title>{`批注 ${i + 1}（${a.author || ''}）：${a.text}`}</title>
          <circle r={2.7} fill={a.color || '#c0392b'} stroke="#fff" strokeWidth={0.5} />
          <text y={1.05} fontSize={3.1} fill="#fff" fontWeight={800} textAnchor="middle">{i + 1}</text>
        </g>
      ))}

      {/* 块命中层（最上，透明） */}
      {page.blocks.map((b) => (
        <rect
          key={`hit-${b.id}`}
          className="blk-hit"
          x={b.x} y={b.y} width={b.w} height={b.h}
          fill="transparent"
          onClick={(e) => handleBlockClick(e, b)}
        />
      ))}
    </svg>
  );
}
