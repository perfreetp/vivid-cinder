// 印前逐页校验（纯函数，可在 Node 下单测）：
//  1) 图文块边缘 vs 网格栏线对齐（容差 grid.alignToleranceMm）
//  2) 图文块是否越过裁切线（trim）/ 超出出血位（bleed）
//  3) 图片有效分辨率是否低于 300dpi（按块框毫米尺寸换算）
// 越界与低分辨率问题 severity='red'（红框 + 页码）；栏线偏差 severity='amber'。

export const DPI_MIN = 300;
const EPS = 0.01;

export function round2(n) {
  return Math.round(n * 100) / 100;
}

/** 生成栏线（每栏左右两条竖向边界），坐标相对裁切线左上角，单位 mm */
export function columnGuides(page) {
  const g = page.grid || {};
  const margin = g.marginMm ?? 18;
  const columns = g.columns ?? 6;
  const gutter = g.gutterMm ?? 6;
  const trimW = page.trimWmM ?? page.trim_w_mm ?? 210;
  const colW = (trimW - margin * 2 - gutter * (columns - 1)) / columns;
  const guides = [];
  for (let i = 0; i < columns; i++) {
    const start = margin + i * (colW + gutter);
    guides.push({ x: round2(start), col: i, edge: 'left' });
    guides.push({ x: round2(start + colW), col: i, edge: 'right' });
  }
  return { colW: round2(colW), guides, margin, gutter, columns };
}

export function nearestGuide(x, guides) {
  let best = null;
  for (const g of guides) {
    const delta = round2(Math.abs(x - g.x));
    if (!best || delta < best.delta) best = { guideX: g.x, col: g.col, edge: g.edge, delta };
  }
  return best;
}

function edgeOverflows(rect, box) {
  const out = [];
  if (rect.x0 < box.x0 - EPS) out.push({ edge: '左', over: round2(box.x0 - rect.x0), at: round2(rect.x0), boundary: box.x0 });
  if (rect.x1 > box.x1 + EPS) out.push({ edge: '右', over: round2(rect.x1 - box.x1), at: round2(rect.x1), boundary: box.x1 });
  if (rect.y0 < box.y0 - EPS) out.push({ edge: '上', over: round2(box.y0 - rect.y0), at: round2(rect.y0), boundary: box.y0 });
  if (rect.y1 > box.y1 + EPS) out.push({ edge: '下', over: round2(rect.y1 - box.y1), at: round2(rect.y1), boundary: box.y1 });
  return out;
}

function issue(id, pageNo, block, type, severity, message, extra = {}) {
  return {
    id, pageNo, blockId: block.id, blockName: block.name || block.id, type, severity, message,
    rect: { x: block.x, y: block.y, w: block.w, h: block.h },
    ...extra,
  };
}

/**
 * @param {object} page 版面页（camelCase 坐标）
 * @param {Map<string,{value:any}>} [fieldsMap] key=`${pageNo}::${field}` 的本地/线上字段记录
 */
export function checkPage(page, fieldsMap) {
  const pageNo = page.pageNo;
  const trimW = page.trimWmM ?? page.trim_w_mm ?? 210;
  const trimH = page.trimHmM ?? page.trim_h_mm ?? 285;
  const bleed = page.bleedMm ?? page.bleed_mm ?? 3;
  const tol = page.grid?.alignToleranceMm ?? 1.2;
  const { guides } = columnGuides(page);

  const trimBox = { x0: 0, y0: 0, x1: trimW, y1: trimH };
  const bleedBox = { x0: -bleed, y0: -bleed, x1: trimW + bleed, y1: trimH + bleed };

  const issues = [];
  const alignments = [];
  let seq = 0;
  const nid = (t) => `chk-p${pageNo}-${t}-${++seq}`;

  for (const block of page.blocks || []) {
    if (block.type !== 'image' && block.type !== 'text') continue;
    const rect = { x0: block.x, y0: block.y, x1: block.x + block.w, y1: block.y + block.h };

    // —— 越界检查（红框） ——
    const bleedHits = edgeOverflows(rect, bleedBox);
    const trimHits = edgeOverflows(rect, trimBox);
    if (bleedHits.length) {
      const top = bleedHits.reduce((a, b) => (b.over > a.over ? b : a));
      const trimDesc = trimHits.length
        ? `；并已越过裁切线（${trimHits.map((h) => `${h.edge}缘超出 ${h.over}mm`).join('，')}）`
        : '';
      issues.push(issue(nid('bleed'), pageNo, block, 'overflow-bleed', 'red',
        `「${block.name}」超出出血位：${top.edge}缘位于 ${top.at}mm，出血边界 ${top.boundary}mm，超出 ${top.over}mm${trimDesc}`,
        { edges: bleedHits, trimEdges: trimHits, boundary: 'bleed' }));
    } else if (trimHits.length) {
      const top = trimHits.reduce((a, b) => (b.over > a.over ? b : a));
      const bleedNote = block.bleedBackground
        ? '（满版出血块：内容进入出血区属预期，请确认 3mm 出血与裁切余量）'
        : '（图文块越过裁切线，印刷裁切后会被切掉或压边）';
      issues.push(issue(nid('trim'), pageNo, block, 'overflow-trim', 'red',
        `「${block.name}」越出裁切线：${top.edge}缘 ${top.at}mm，裁切线 ${top.boundary}mm，超出 ${top.over}mm${bleedNote}`,
        { edges: trimHits, boundary: 'trim', bleedBackground: !!block.bleedBackground }));
    }

    // —— 图片 DPI 检查（红框） ——
    if (block.type === 'image') {
      const fk = `img:${block.id}`;
      const fr = fieldsMap?.get(`${pageNo}::${fk}`);
      const img = fr?.value ? { ...(block.image || {}), ...fr.value } : (block.image || {});
      const iw = Number(img.widthPx);
      const ih = Number(img.heightPx);
      if (iw > 0 && ih > 0 && block.w > 0 && block.h > 0) {
        const dpiX = iw / (block.w / 25.4);
        const dpiY = ih / (block.h / 25.4);
        const dpi = Math.min(dpiX, dpiY);
        if (dpi < DPI_MIN) {
          issues.push(issue(nid('dpi'), pageNo, block, 'low-dpi', 'red',
            `「${block.name}」分辨率不足：${iw}×${ih}px 排入 ${round2(block.w)}×${round2(block.h)}mm 框，约 ${Math.round(dpiX)}×${Math.round(dpiY)}dpi（取低 ${Math.round(dpi)}dpi），低于 ${DPI_MIN}dpi，印出会发虚`,
            { widthPx: iw, heightPx: ih, dpiX: Math.round(dpiX), dpiY: Math.round(dpiY), dpi: Math.round(dpi) }));
        }
      }
    }

    // —— 栏线对齐检查（琥珀色提示，满版出血背景跳过） ——
    if (!block.bleedBackground) {
      const left = nearestGuide(block.x, guides);
      const right = nearestGuide(block.x + block.w, guides);
      const leftOk = left.delta <= tol;
      const rightOk = right.delta <= tol;
      alignments.push({
        blockId: block.id, blockName: block.name || block.id, type: block.type,
        left: { at: round2(block.x), ...left, ok: leftOk },
        right: { at: round2(block.x + block.w), ...right, ok: rightOk },
        aligned: leftOk && rightOk,
        tolerance: tol,
      });
      if (!leftOk || !rightOk) {
        const bad = [];
        if (!leftOk) bad.push(`左缘 ${block.x}mm 距栏线 ${left.guideX}mm 偏差 ${left.delta}mm`);
        if (!rightOk) bad.push(`右缘 ${round2(block.x + block.w)}mm 距栏线 ${right.guideX}mm 偏差 ${right.delta}mm`);
        issues.push(issue(nid('grid'), pageNo, block, 'grid-misalign', 'amber',
          `「${block.name}」未对齐栏线（容差 ${tol}mm）：${bad.join('；')}`,
          { alignment: { left, right } }));
      }
    }
  }

  const redIssues = issues.filter((i) => i.severity === 'red');
  const amberIssues = issues.filter((i) => i.severity === 'amber');
  const redBlockIds = [...new Set(redIssues.map((i) => i.blockId))];
  return {
    pageNo,
    issues,
    redIssues,
    amberIssues,
    alignments,
    alignedCount: alignments.filter((a) => a.aligned).length,
    redBlockIds,
    redCount: redIssues.length,
    amberCount: amberIssues.length,
  };
}

/** 逐页校验整册 */
export function checkAllPages(pages, fieldsMap) {
  const results = pages.map((p) => checkPage(p, fieldsMap));
  const summary = {
    pages: pages.length,
    pagesWithRed: results.filter((r) => r.redCount > 0).length,
    redIssues: results.reduce((n, r) => n + r.redCount, 0),
    redBlocks: new Set(results.flatMap((r) => r.redBlockIds.map((id) => `${r.pageNo}:${id}`))).size,
    amberIssues: results.reduce((n, r) => n + r.amberCount, 0),
    misalignedBlocks: results.reduce((n, r) => n + r.alignments.filter((a) => !a.aligned).length, 0),
  };
  return { results, summary };
}
