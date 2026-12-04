// 定稿导出：1) 改动清单 Markdown（服务端账本 + 本地待发队列合并去重）
//          2) 带批注的版面预览 HTML（自包含、内嵌图片、红框校验标注、可直接打印给印厂）
import { downloadText, downloadBlob, todayStamp } from '../lib/images.js';
import { valueSummary, Q, fmtDateTime } from '../lib/contract.js';
import { effectivePage } from '../state/viewModel.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function mdCell(s) {
  return String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ⏎ ').slice(0, 220);
}

const STATUS_TEXT = {
  [Q.QUEUED]: '待发', [Q.SYNCING]: '回放中', [Q.SYNCED]: '已同步',
  [Q.CONFLICT]: '冲突待裁决', [Q.FAILED]: '失败待续传', [Q.REMOTE]: '冲突裁决-采用线上',
};

/** 合并服务端账本与本地队列，生成改动清单 Markdown */
export function buildChangeMarkdown({ catalog, queue, serverOps = [], author }) {
  const rows = new Map(); // key -> row
  for (const op of serverOps) {
    rows.set(op.key, {
      key: op.key, seq: null, source: 'server',
      pageNo: op.pageNo, field: op.field, kind: op.kind, author: op.author,
      at: op.appliedAt || op.createdAt, summary: op.summary || valueSummary(op.field, op.value),
      status: op.outcome === 'resolved-remote' ? '冲突裁决·采用线上' : op.outcome === 'resolved-local' ? '冲突裁决·保留本地' : '已同步',
      conflictOf: op.conflictOf || '',
    });
  }
  for (const it of queue) {
    const existing = rows.get(it.idempotencyKey);
    const row = {
      key: it.idempotencyKey, seq: it.seq, source: 'local',
      pageNo: it.pageNo, field: it.field, kind: it.kind, author: it.author,
      at: it.createdAt,
      summary: it.summary || valueSummary(it.field, it.value),
      status: STATUS_TEXT[it.status] || it.status,
      conflictOf: it.conflict ? `线上 v${it.conflict.server?.version}` : '',
    };
    if (existing) Object.assign(existing, { status: row.status === '待发' ? existing.status : row.status, seq: it.seq });
    else rows.set(it.idempotencyKey, row);
  }
  const list = [...rows.values()].sort((a, b) => {
    const ta = a.at ? new Date(a.at).getTime() : 0;
    const tb = b.at ? new Date(b.at).getTime() : 0;
    if (ta !== tb) return ta - tb;
    return (a.seq ?? 0) - (b.seq ?? 0);
  });

  const pending = queue.filter((i) => [Q.QUEUED, Q.SYNCING, Q.FAILED].includes(i.status)).length;
  const conflict = queue.filter((i) => i.status === Q.CONFLICT).length;
  const lines = [];
  lines.push(`# ${catalog?.title || '品牌画册'} —— 外勤采编改动清单`);
  lines.push('');
  lines.push(`- 客户/品牌：${catalog?.client || '—'}`);
  lines.push(`- 导出时间：${fmtDateTime(new Date().toISOString())}`);
  lines.push(`- 导出采编：${author || '—'}`);
  lines.push(`- 记录条目：${list.length} 条（其中本地待发/失败 ${pending} 条，未裁决冲突 ${conflict} 条）`);
  lines.push('- 幂等键：每条改动在本地生成 UUID，接口重放按该键去重，不会重复写入');
  lines.push('');
  lines.push('| 序 | 时间 | 页码 | 字段 | 类型 | 采编人 | 改动内容 | 状态 | 关联/幂等键 |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  list.forEach((r, i) => {
    lines.push(`| ${i + 1} | ${fmtDateTime(r.at)} | P${r.pageNo} | ${mdCell(r.field)} | ${mdCell(r.kind)} | ${mdCell(r.author)} | ${mdCell(r.summary)} | ${mdCell(r.status)} | ${mdCell(r.conflictOf || r.key.slice(0, 13))} |`);
  });
  lines.push('');
  lines.push('## 字段取值说明');
  lines.push('');
  lines.push('- `format`：开本（成品尺寸，mm）；`paper`：纸张克重/品类/表面处理。');
  lines.push('- `img:<块ID>`：图片替换（含文件名、自然像素、按框换算 DPI、服务端 URL）。');
  lines.push('- `txt:<块ID>`：文案改动（整块新文本）；`ann:<批注ID>`：版面批注（坐标 + 文字）。');
  lines.push('- 冲突条目在同步中心逐字段展示本地值与线上值，由采编选择保留后继续回放。');
  lines.push('');
  return lines.join('\n');
}

export function exportChangeMarkdown(opts) {
  const md = buildChangeMarkdown(opts);
  const name = `画册改动清单_${todayStamp()}.md`;
  downloadText(name, md, 'text/markdown;charset=utf-8');
  return name;
}

const SHORT_ISSUE = {
  'overflow-bleed': '超出出血位',
  'overflow-trim': '越出裁切线',
  'low-dpi': '分辨率<300dpi',
  'grid-misalign': '未对齐栏线',
};

function blockImageSrc(b, imageMap) {
  const src = b.image?.dataUrl || imageMap.get(b.id) || b.image?.url || '';
  return src;
}

/** 生成自包含带批注版面预览 HTML */
export function buildPreviewHtml({ catalog, pages, fieldIndex, checkResults, imageMap, author }) {
  const resultByPage = new Map(checkResults.map((r) => [r.pageNo, r]));
  const stamp = fmtDateTime(new Date().toISOString());
  const sheets = pages.map((page) => {
    const eff = effectivePage(page, fieldIndex);
    const cr = resultByPage.get(page.pageNo);
    const bleed = page.bleedMm ?? 3;
    const W = page.trimWmM + bleed * 2;
    const H = page.trimHmM + bleed * 2;
    const issueByBlock = new Map();
    for (const iss of cr?.issues || []) {
      if (!issueByBlock.has(iss.blockId)) issueByBlock.set(iss.blockId, []);
      issueByBlock.get(iss.blockId).push(iss);
    }
    let pinIdx = 0;
    const annItems = eff.annotations.map((a) => {
      pinIdx += 1;
      return { ...a, idx: pinIdx };
    });

    const blocksHtml = eff.blocks.map((b) => {
      const pos = `left:${b.x}mm;top:${b.y}mm;width:${b.w}mm;height:${b.h}mm;`;
      const changed = b._field && (b._field.origin === 'local-pending' || b._field.status === 'conflict');
      const issues = issueByBlock.get(b.id) || [];
      let blockEl = '';
      if (b.type === 'image') {
        const src = blockImageSrc(b, imageMap);
        blockEl += `<img class="blk-img" src="${esc(src)}" alt="${esc(b.name || '')}" style="${pos}"/>`;
      } else {
        const style = [
          pos,
          `font-size:${b.fontSizeMm ?? 4.2}mm;`,
          `line-height:${b.lineHeight ?? 1.7};`,
          `color:${b.color || '#2c3a33'};`,
          b.weight ? `font-weight:${b.weight};` : '',
          b.align ? `text-align:${b.align};` : '',
          b.letterSpacingMm ? `letter-spacing:${b.letterSpacingMm}mm;` : '',
          b.bg ? `background:${b.bg};padding:0.6mm;box-sizing:border-box;` : '',
        ].join('');
        blockEl += `<div class="blk-txt" style="${style}">${esc(b.text || '')}</div>`;
      }
      const issueBoxes = issues.map((iss) => {
        const cls = iss.severity === 'red' ? 'box-red' : 'box-amber';
        const tagCls = iss.severity === 'red' ? 'ov-red' : 'ov-amber';
        const label = iss.type === 'low-dpi' ? `低清 ${iss.dpi}dpi · P${page.pageNo}` : `${SHORT_ISSUE[iss.type] || '校验'} · P${page.pageNo}`;
        return `<div class="issue-box ${cls}" style="left:${b.x}mm;top:${b.y}mm;width:${b.w}mm;height:${b.h}mm;"><span class="issue-tag ${tagCls}">${esc(label)}</span></div>`;
      }).join('');
      const changeFlag = changed
        ? `<span class="flag-chg" style="left:${b.x + b.w - 5.5}mm;top:${b.y - 0.5}mm;">改</span>`
        : '';
      return `${blockEl}${issueBoxes}${changeFlag}`;
    }).join('\n');

    // 栏线
    const guides = [];
    const g = page.grid || {};
    const margin = g.marginMm ?? 18, cols = g.columns ?? 6, gutter = g.gutterMm ?? 6;
    const colW = (page.trimWmM - margin * 2 - gutter * (cols - 1)) / cols;
    for (let i = 0; i < cols; i++) {
      const sx = margin + i * (colW + gutter);
      guides.push(`<div class="guide" style="left:${sx}mm"></div><div class="guide" style="left:${sx + colW}mm"></div>`);
    }
    // 裁切线四角 crop marks
    const crops = ['tl', 'tr', 'bl', 'br'].map((c) => `<div class="crop crop-${c}"></div>`).join('');
    const pins = annItems.map((a) => `<div class="pin" style="left:${a.xMm}mm;top:${a.yMm}mm;background:${esc(a.color || '#c0392b')}" title="${esc(a.text)}">${a.idx}</div>`).join('');

    const redMsgs = (cr?.redIssues || []).map((i) => `<li><b>P${page.pageNo} · ${esc(i.blockName)}</b>：${esc(i.message)}</li>`).join('');
    const amberMsgs = (cr?.amberIssues || []).map((i) => `<li class="amber"><b>P${page.pageNo} · ${esc(i.blockName)}</b>：${esc(i.message)}</li>`).join('');
    const annList = annItems.map((a) => `<li><span class="pin-n" style="background:${esc(a.color || '#c0392b')}">${a.idx}</span> <b>${esc(a.author || '采编')}</b> · ${fmtDateTime(a.at)}<br>${esc(a.text)}</li>`).join('');

    return `
    <section class="sheet" data-page="${page.pageNo}">
      <header class="sheet-head">
        <div class="sh-title"><span class="pg-no">P${page.pageNo}</span> ${esc(page.title || '')} <span class="sh-kicker">${esc(page.kicker || '')}</span></div>
        <div class="sh-meta">开本 ${esc(eff.format?.label || `${page.trimWmM}×${page.trimHmM}mm`)} ｜ 纸张 ${esc(eff.paper?.label || '')} ｜ 红框 ${cr?.redCount ?? 0} ｜ 批注 ${annItems.length}</div>
      </header>
      <div class="bleed" style="width:${W}mm;height:${H}mm">
        <div class="coord" style="transform:translate(${bleed}mm,${bleed}mm);width:${page.trimWmM}mm;height:${page.trimHmM}mm">
          <div class="trim"></div>
          <div class="bleed-bound"></div>
          ${guides.join('')}
          ${crops}
          ${blocksHtml}
          ${pins}
        </div>
      </div>
      <div class="sheet-notes">
        ${redMsgs || ''}${amberMsgs || ''}
        ${annList ? `<ul class="ann-list">${annList}</ul>` : ''}
        ${(!redMsgs && !amberMsgs && !annList) ? '<p class="ok-line">本页无校验问题与批注。</p>' : ''}
      </div>
    </section>`;
  }).join('\n');

  const globalIssues = checkResults.flatMap((r) => r.redIssues.map((i) => ({ page: r.pageNo, ...i })));
  const issueIndex = globalIssues.map((i) => `<tr><td>P${i.page}</td><td>${esc(i.blockName)}</td><td>${esc(SHORT_ISSUE[i.type] || i.type)}</td><td>${esc(i.message)}</td></tr>`).join('');

  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${esc(catalog?.title || '品牌画册')} · 带批注版面预览</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;background:#e9e4d8;color:#22302a;font-family:"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif}
  .cover{max-width:1000px;margin:0 auto;padding:32px 28px 8px}
  .cover h1{font-size:26px;margin:0 0 6px;letter-spacing:1px}
  .cover .sub{color:#6b6557;font-size:13px;line-height:1.9}
  .legend{display:flex;flex-wrap:wrap;gap:10px;margin:16px 0;padding:12px 14px;background:#fff;border:1px solid #d8d1bf;border-radius:8px;font-size:12.5px}
  .legend span{display:inline-flex;align-items:center;gap:6px}
  .sw{width:14px;height:14px;border-radius:3px;display:inline-block}
  .sw-red{border:2.5px solid #d62828;background:rgba(214,40,40,.1)}
  .sw-amber{border:2.5px solid #d9822b;background:rgba(217,130,43,.1)}
  .sw-pin{border-radius:50%;background:#c0392b;width:14px;height:14px}
  .sw-chg{background:#b83a2a;color:#fff;border-radius:3px;font-size:11px;width:16px;height:16px;line-height:16px;text-align:center;font-weight:700}
  table.idx{width:100%;border-collapse:collapse;background:#fff;font-size:12.5px;margin:10px 0 26px;border:1px solid #d8d1bf}
  table.idx th,table.idx td{border:1px solid #e2dccb;padding:7px 9px;text-align:left;vertical-align:top}
  table.idx th{background:#f1ecdf}
  .sheet{max-width:1000px;margin:26px auto;background:#fff;border:1px solid #d8d1bf;border-radius:10px;padding:18px 22px 22px;box-shadow:0 6px 24px rgba(60,50,30,.10)}
  .sheet-head{display:flex;justify-content:space-between;align-items:baseline;gap:12px;border-bottom:2px solid #1f2a24;padding-bottom:8px;margin-bottom:14px;flex-wrap:wrap}
  .sh-title{font-size:17px;font-weight:700}
  .pg-no{display:inline-block;background:#1f2a24;color:#f4f0e6;border-radius:5px;padding:1px 8px;margin-right:8px;font-size:14px}
  .sh-kicker{color:#8a7a55;font-size:11px;letter-spacing:2px;margin-left:8px}
  .sh-meta{font-size:11.5px;color:#6b6557}
  .bleed{margin:0 auto;position:relative;background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.12);overflow:visible}
  .coord{position:absolute;left:0;top:0;overflow:visible}
  .trim{position:absolute;left:0;top:0;width:${pages[0]?.trimWmM ?? 210}mm;height:${pages[0]?.trimHmM ?? 285}mm;border:0.25mm solid #1f2a24;pointer-events:none}
  .bleed-bound{position:absolute;left:-3mm;top:-3mm;right:-3mm;bottom:-3mm;border:0.2mm dashed #d9822b;pointer-events:none}
  .guide{position:absolute;top:0;bottom:0;width:0;border-left:0.18mm dashed #2f6fb0;opacity:.55;pointer-events:none}
  .crop{position:absolute;width:4mm;height:4mm;pointer-events:none}
  .crop-tl{left:-5mm;top:-5mm;border-left:0.25mm solid #1f2a24;border-top:0.25mm solid #1f2a24}
  .crop-tr{right:-5mm;top:-5mm;border-right:0.25mm solid #1f2a24;border-top:0.25mm solid #1f2a24}
  .crop-bl{left:-5mm;bottom:-5mm;border-left:0.25mm solid #1f2a24;border-bottom:0.25mm solid #1f2a24}
  .crop-br{right:-5mm;bottom:-5mm;border-right:0.25mm solid #1f2a24;border-bottom:0.25mm solid #1f2a24}
  .blk-img{position:absolute;object-fit:fill;display:block}
  .blk-txt{position:absolute;white-space:pre-wrap;overflow:hidden;margin:0}
  .issue-box{position:absolute;border:0.5mm solid #d62828;background:rgba(214,40,40,.07);pointer-events:none;z-index:5}
  .issue-box.box-amber{border-color:#d9822b;background:rgba(217,130,43,.07)}
  .issue-tag{position:absolute;left:0;top:0;z-index:8;font-size:2.8mm;line-height:1.5;padding:0 1.2mm;border-radius:1mm;color:#fff;font-weight:700;white-space:nowrap;transform:translateY(-100%)}
  .issue-tag.ov-red{background:#d62828}.issue-tag.ov-amber{background:#d9822b}
  .flag-chg{position:absolute;z-index:9;width:5mm;height:5mm;line-height:5mm;text-align:center;background:#b83a2a;color:#fff;font-size:3mm;font-weight:700;border-radius:1mm}
  .pin{position:absolute;z-index:10;width:5.2mm;height:5.2mm;border-radius:50%;color:#fff;font-size:3mm;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 3px rgba(0,0,0,.4);border:0.35mm solid #fff;transform:translate(-50%,-50%)}
  .sheet-notes{margin-top:16px;font-size:12.5px;line-height:1.8}
  .sheet-notes ul{margin:6px 0;padding-left:0;list-style:none}
  .sheet-notes li{padding:5px 9px;border-left:3px solid #d62828;background:#fdf3f2;margin-bottom:5px;border-radius:0 6px 6px 0}
  .sheet-notes li.amber{border-color:#d9822b;background:#fdf6ec}
  .ann-list li{border-left-color:#c0392b;background:#faf3ef}
  .pin-n{display:inline-block;width:18px;height:18px;border-radius:50%;color:#fff;text-align:center;line-height:18px;font-size:12px;font-weight:700;margin-right:4px}
  .ok-line{color:#4a6b4f}
  .footer{max-width:1000px;margin:10px auto 40px;color:#8a8372;font-size:12px;text-align:center}
  @media print{
    body{background:#fff}
    .cover{padding:0;max-width:none}
    .sheet{box-shadow:none;border:none;border-radius:0;margin:0;padding:0;page-break-after:always;break-after:page}
    .sheet:last-child{page-break-after:auto}
    .sheet-head,.sheet-notes{display:none}
    @page{size:216mm 291mm;margin:0}
  }
</style></head>
<body>
  <div class="cover">
    <h1>${esc(catalog?.title || '品牌画册')} · 带批注版面预览</h1>
    <div class="sub">客户：${esc(catalog?.client || '—')}　｜　导出时间：${stamp}　｜　导出采编：${esc(author || '—')}<br/>
    本预览由墨册外勤采编系统生成，供印厂核对：红框为越出裁切线/超出出血位或图片低于 300dpi 的块（标注页码），琥珀框为未对齐栏线，图钉为现场批注，「改」角标为本次采编改动。</div>
    <div class="legend">
      <span><i class="sw sw-red"></i>红框：越界 / 低分辨率</span>
      <span><i class="sw sw-amber"></i>琥珀：栏线偏差</span>
      <span><i class="sw sw-pin"></i>批注点位</span>
      <span><i class="sw sw-chg">改</i>本地改动</span>
    </div>
    <table class="idx"><thead><tr><th>页码</th><th>块</th><th>类型</th><th>问题描述</th></tr></thead><tbody>${issueIndex || '<tr><td colspan="4">无红框问题</td></tr>'}</tbody></table>
  </div>
  ${sheets}
  <div class="footer">墨册 · 品牌画册外勤采编离线录入同步系统 —— 导出文件仅供印厂核对，最终以蓝纸/打样为准</div>
</body></html>`;
}

export async function exportPreviewHtml(opts) {
  const html = buildPreviewHtml(opts);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  downloadBlob(`版面预览_带批注_${todayStamp()}.html`, blob);
  return true;
}
