import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../state/AppStore.jsx';
import { api } from '../api/client.js';
import { checkAllPages } from '../lib/layoutCheck.js';
import { collectImageDataUrls } from '../state/viewModel.js';
import { exportChangeMarkdown, exportPreviewHtml } from '../export/exporters.js';
import { Q, fmtDateTime } from '../lib/contract.js';

function CheckRow({ ok, children, action }) {
  return (
    <li>
      <span className={`ck ${ok ? 'ok' : 'no'}`}>{ok ? '✓' : '!'}</span>
      <span style={{ flex: 1 }}>{children}</span>
      {action}
    </li>
  );
}

export default function ExportView({ navigate }) {
  const { catalog, pages, fieldIndex, snap, online, finalizeCatalog, toast } = useApp();
  const [serverOps, setServerOps] = useState([]);
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    api.bootstrap().then((b) => setServerOps(b.ops || [])).catch(() => { /* 离线时用队列 */ });
  }, [snap.queue.length]);

  const { summary } = useMemo(() => checkAllPages(pages, fieldIndex), [pages, fieldIndex]);
  const pending = snap.queue.filter((i) => [Q.QUEUED, Q.SYNCING, Q.FAILED].includes(i.status)).length;
  const conflict = snap.queue.filter((i) => i.status === Q.CONFLICT).length;
  const finalized = catalog?.status === 'finalized';
  const readyToFinalize = pending === 0 && conflict === 0 && online;

  const doMarkdown = async () => {
    try {
      let ops = serverOps;
      try {
        const b = await api.bootstrap();
        ops = b.ops || [];
        setServerOps(ops);
      } catch { /* 离线时使用已缓存的账本 */ }
      const name = exportChangeMarkdown({ catalog, queue: snap.queue, serverOps: ops, author: snap.author });
      toast(`改动清单已导出：${name}`, 'success', 5000);
    } catch (e) { toast(`导出失败：${e.message}`, 'error'); }
  };

  const doPreview = async () => {
    setBusy('preview');
    try {
      const { results } = checkAllPages(pages, fieldIndex);
      const imageMap = await collectImageDataUrls(pages, fieldIndex);
      await exportPreviewHtml({ catalog, pages, fieldIndex, checkResults: results, imageMap, author: snap.author });
      toast('带批注版面预览 HTML 已导出（图片已内嵌，可直接发印厂/打印）', 'success', 5200);
    } catch (e) {
      toast(`预览导出失败：${e.message}`, 'error', 6000);
    } finally { setBusy(null); }
  };

  const doFinalize = async () => {
    setBusy('final');
    const c = await finalizeCatalog();
    setBusy(null);
    if (c) {
      const b = await api.bootstrap().catch(() => null);
      if (b) setServerOps(b.ops || []);
    }
  };

  return (
    <div className="view view-narrow">
      <div className={`final-banner${finalized ? ' finalized' : ''}`}>
        <div className="final-seal">{finalized ? '定稿' : '待稿'}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 18, fontWeight: 800 }}>{catalog?.title || '品牌画册'}</div>
          <div className="muted tiny" style={{ marginTop: 3 }}>
            {catalog?.client}　·　状态：{finalized ? `已于 ${fmtDateTime(catalog.finalizedAt)} 整册定稿` : '编辑中（草稿）'}
            {!online && '　·　当前离线，定稿需联网'}
          </div>
        </div>
        {!finalized && (
          <button className="btn btn-accent" onClick={doFinalize} disabled={!readyToFinalize || busy === 'final'} title={!online ? '离线无法定稿' : pending || conflict ? '请先清空队列并解决冲突' : '标记整册定稿'}>
            {busy === 'final' ? <span className="spin" /> : '✦'} 整册定稿
          </button>
        )}
      </div>

      <div className="panel panel-pad" style={{ marginBottom: 16 }}>
        <div className="panel-title"><span className="bar" />定稿与导出前核对</div>
        <ul className="checklist">
          <CheckRow ok={pending === 0} action={<button className="btn btn-xs" onClick={() => navigate('/sync')}>去同步中心</button>}>
            待发/失败队列 {pending} 条{pending === 0 ? '（全部回放完成）' : '（需联网回放完毕，断点可续传）'}
          </CheckRow>
          <CheckRow ok={conflict === 0} action={<button className="btn btn-xs" onClick={() => navigate('/sync')}>处理冲突</button>}>
            未裁决字段冲突 {conflict} 个{conflict === 0 ? '（无冲突）' : '（需逐字段选择保留值）'}
          </CheckRow>
          <CheckRow ok={summary.redBlocks === 0} action={<button className="btn btn-xs" onClick={() => navigate('/check')}>去校验</button>}>
            印前红框问题 {summary.redBlocks} 块（越界 / 低 300dpi，涉及 {summary.pagesWithRed} 页）
            {summary.redBlocks > 0 && ' —— 可在预览中以红框标注交给印厂核对，或先回工作台修改'}
          </CheckRow>
          <CheckRow ok={online}>网络连接 {online ? '正常（可定稿与拉取账本）' : '离线（导出仍可基于本地数据生成）'}</CheckRow>
        </ul>
      </div>

      <div className="export-grid">
        <div className="panel export-card">
          <div className="ec-icon md">📋</div>
          <b style={{ fontSize: 15 }}>改动清单（Markdown）</b>
          <div className="hint" style={{ flex: 1 }}>
            合并服务端账本与本地队列：序号、时间、页码、字段（开本/纸张/图片/文案/批注）、采编人、改动摘要、同步状态与幂等键；冲突裁决记录一并保留。
          </div>
          <button className="btn btn-primary" onClick={doMarkdown}>导出 改动清单.md</button>
        </div>

        <div className="panel export-card">
          <div className="ec-icon html">🖨</div>
          <b style={{ fontSize: 15 }}>带批注版面预览（自包含 HTML）</b>
          <div className="hint" style={{ flex: 1 }}>
            逐页按真实毫米尺寸渲染：裁切线/出血/栏线、图文块、批注点位与文字、改动角标；越界与低于 300dpi 的块红框标注并带页码；图片内嵌为 dataURI，可直接发印厂或浏览器打印（已设 216×291mm 分页）。
          </div>
          <button className="btn btn-accent" onClick={doPreview} disabled={busy === 'preview'}>
            {busy === 'preview' ? <><span className="spin" /> 正在内嵌图片生成…</> : '导出 版面预览_带批注.html'}
          </button>
        </div>

        <div className="panel export-card">
          <div className="ec-icon csv">📊</div>
          <b style={{ fontSize: 15 }}>服务端账本（CSV）</b>
          <div className="hint" style={{ flex: 1 }}>
            由 Node + SQLite 接口直接导出的全部 OP 账本（含幂等键、冲突来源、裁决结果、应用时间），可用 Excel 打开核对，便于印厂/客户留档。
          </div>
          <a className="btn btn-tea" href={api.changesCsvUrl()} target="_blank" rel="noreferrer">下载 画册改动清单.csv</a>
        </div>

        <div className="panel export-card">
          <div className="ec-icon final">📦</div>
          <b style={{ fontSize: 15 }}>离线与同步说明</b>
          <div className="hint" style={{ flex: 1 }}>
            前端为 React + Workbox（PWA 预缓存与运行时缓存）+ IndexedDB；首次在线打开后可脱离服务浏览已缓存版面。所有编辑先落本地队列，回网按序幂等回放。
          </div>
          <button className="btn btn-ghost" onClick={() => navigate('/sync')}>查看同步机制与日志 →</button>
        </div>
      </div>
    </div>
  );
}
