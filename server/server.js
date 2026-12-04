// 墨册 · 品牌画册外勤采编系统 —— Node 模拟接口服务 + SQLite
// 零第三方依赖：node:http + node:sqlite。同时托管 web/dist 构建产物与上传图片。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  openDatabase, UPLOAD_DIR, stateRow, getFieldState, listFieldStates,
  getOp, listOps, applyFieldOp,
} from './db.js';
import { seedDatabase } from './seed.js';
import { CATALOG } from './seed-data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'web', 'dist');
const PORT = Number(process.env.PORT || 8791);
const HOST = process.env.HOST || '127.0.0.1';
const MAX_BODY = 45 * 1024 * 1024; // 图片以 base64 随 OP 上传

const db = openDatabase();
seedDatabase(db, { force: false });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function sendJSON(res, status, obj) {
  const buf = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': buf.length });
  res.end(buf);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('请求体超过 45MB 限制')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch (e) { reject(new Error('JSON 解析失败：' + e.message)); }
    });
    req.on('error', reject);
  });
}

function opRow(r) {
  return {
    key: r.idempotency_key,
    resolutionKey: r.resolution_key ?? null,
    conflictOf: r.conflict_of ?? null,
    clientId: r.client_id ?? null,
    author: r.author ?? null,
    pageNo: r.page_no,
    field: r.field,
    kind: r.kind ?? 'set',
    outcome: r.outcome ?? 'applied',
    baseVersion: r.base_version ?? 0,
    value: r.value_json ? JSON.parse(r.value_json) : null,
    summary: r.summary ?? '',
    createdAt: r.created_at ?? null,
    appliedAt: r.applied_at ?? null,
  };
}

function catalogRow() {
  const r = db.prepare('SELECT * FROM catalog WHERE id=?').get(CATALOG.id) || db.prepare('SELECT * FROM catalog LIMIT 1').get();
  if (!r) return null;
  return { id: r.id, title: r.title, client: r.client, status: r.status, createdAt: r.created_at, finalizedAt: r.finalized_at };
}

function bootstrap() {
  const pages = db.prepare('SELECT * FROM pages ORDER BY page_no').all().map((r) => ({
    pageNo: r.page_no,
    catalogId: r.catalog_id,
    title: r.title,
    kicker: r.kicker,
    trimWmM: r.trim_w_mm,
    trimHmM: r.trim_h_mm,
    bleedMm: r.bleed_mm,
    grid: JSON.parse(r.grid_json),
    blocks: JSON.parse(r.blocks_json),
  }));
  return {
    ok: true,
    catalog: catalogRow(),
    pages,
    fieldStates: listFieldStates(db),
    ops: listOps(db, 300).map(opRow),
    serverTime: new Date().toISOString(),
  };
}

/** 图片 OP 的 dataUrl 落盘为文件，value 改为可访问 url */
function persistImageIfAny(key, field, value) {
  if (!field.startsWith('img:') || !value || typeof value.dataUrl !== 'string') return;
  const m = /^data:([\w/+.-]+);base64,(.*)$/s.exec(value.dataUrl);
  if (!m) return;
  const mime = m[1] || 'image/png';
  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : mime.includes('gif') ? 'gif' : 'jpg';
  const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || crypto.randomUUID();
  const fname = `${safeKey}.${ext}`;
  const filePath = path.join(UPLOAD_DIR, 'ops', fname);
  const buf = Buffer.from(m[2], 'base64');
  fs.writeFileSync(filePath, buf);
  value.url = `/uploads/ops/${fname}`;
  value.fileName = value.fileName || fname;
  value.mime = mime;
  value.bytes = buf.length;
  delete value.dataUrl;
  db.prepare(`INSERT INTO files (id,op_key,page_no,field,filename,mime,bytes,url,created_at)
              VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(crypto.randomUUID(), key, null, field, fname, mime, buf.length, value.url, new Date().toISOString());
}

/** 核心：幂等回放 + 同页同字段版本冲突判定 */
function handlePostOp(body) {
  const key = String(body.idempotencyKey || '').trim();
  if (!key) return { status: 400, body: { ok: false, error: '缺少 idempotencyKey' } };

  // 幂等：同一键重放（断网续传/重试）直接返回首次结果，绝不重复写
  const existing = getOp(db, key);
  if (existing) {
    const st = getFieldState(db, existing.page_no, existing.field);
    return { status: 200, body: { ok: true, outcome: 'duplicate', key, state: stateRow(st), op: opRow(existing) } };
  }

  const pageNo = Number(body.pageNo);
  const field = String(body.field || '');
  if (!Number.isInteger(pageNo) || !field) return { status: 400, body: { ok: false, error: 'pageNo/field 非法' } };
  if (body.value === undefined || body.value === null) return { status: 400, body: { ok: false, error: '缺少 value' } };

  const row = getFieldState(db, pageNo, field);
  const currentVersion = row ? row.version : 0;
  const baseVersion = Number.isInteger(body.baseVersion) ? body.baseVersion : 0;
  // 同一采编客户端的连续离线编辑形成版本链，允许链式追加以避免自冲突
  const sameClientChain = !!(row && body.clientId && row.client_id === body.clientId);

  if (baseVersion !== currentVersion && !sameClientChain) {
    return {
      status: 409,
      body: {
        ok: false,
        code: 'CONFLICT',
        conflict: {
          pageNo, field,
          localValue: body.value,
          baseValue: body.baseValue ?? null,
          baseVersion,
          server: {
            value: row ? JSON.parse(row.value_json) : null,
            version: currentVersion,
            updatedBy: row.author ?? null,
            updatedAt: row.updated_at ?? null,
            clientId: row.client_id ?? null,
          },
        },
      },
    };
  }

  persistImageIfAny(key, field, body.value);
  const state = applyFieldOp(db, {
    idempotencyKey: key,
    clientId: body.clientId,
    author: body.author,
    pageNo, field,
    kind: body.kind || 'set',
    outcome: 'applied',
    baseVersion,
    value: body.value,
    createdAt: body.createdAt,
  }, currentVersion + 1);

  return { status: 200, body: { ok: true, outcome: 'applied', key, version: state.version, state } };
}

function insertLedgerOnly(op) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO ops (idempotency_key,resolution_key,conflict_of,client_id,author,page_no,field,
                     kind,outcome,base_version,value_json,summary,created_at,applied_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    op.idempotencyKey, op.resolutionKey ?? null, op.conflictOf ?? null,
    op.clientId ?? null, op.author ?? null, op.pageNo, op.field,
    op.kind ?? 'resolve', op.outcome ?? 'resolved-remote', op.baseVersion ?? 0,
    JSON.stringify(op.value ?? null), op.summary ?? '', op.createdAt ?? now, now,
  );
}

/** 冲突裁决：保留本地（以最新线上版本为基线重放本地值，新幂等键）或采用线上（丢弃本地） */
function handleResolve(body) {
  const rk = String(body.resolutionKey || '').trim();
  if (!rk) return { status: 400, body: { ok: false, error: '缺少 resolutionKey' } };
  const existing = getOp(db, rk);
  if (existing) {
    const st = getFieldState(db, existing.page_no, existing.field);
    return { status: 200, body: { ok: true, outcome: 'duplicate', key: rk, state: stateRow(st) } };
  }
  const pageNo = Number(body.pageNo);
  const field = String(body.field || '');
  const row = getFieldState(db, pageNo, field);
  const current = row ? row.version : 0;

  if (body.decision === 'remote') {
    insertLedgerOnly({
      idempotencyKey: rk, conflictOf: body.conflictKey ?? null,
      clientId: body.clientId, author: body.author, pageNo, field,
      kind: 'resolve-remote', outcome: 'resolved-remote', baseVersion: current,
      value: row ? JSON.parse(row.value_json) : null,
      summary: `冲突裁决：采用线上值（${row?.author ?? '他人'} v${current}）`,
      createdAt: new Date().toISOString(),
    });
    return { status: 200, body: { ok: true, outcome: 'resolved-remote', state: stateRow(row) } };
  }

  // decision === 'local'
  if (Number(body.baseVersion) !== current) {
    return {
      status: 409,
      body: {
        ok: false, code: 'CONFLICT',
        conflict: {
          pageNo, field, localValue: body.value, baseVersion: Number(body.baseVersion),
          server: {
            value: row ? JSON.parse(row.value_json) : null, version: current,
            updatedBy: row.author ?? null, updatedAt: row.updated_at ?? null, clientId: row.client_id ?? null,
          },
        },
      },
    };
  }
  persistImageIfAny(rk, field, body.value);
  const state = applyFieldOp(db, {
    idempotencyKey: rk, conflictOf: body.conflictKey ?? null,
    clientId: body.clientId, author: body.author, pageNo, field,
    kind: 'resolve-local', outcome: 'applied', baseVersion: current,
    value: body.value, createdAt: new Date().toISOString(),
  }, current + 1);
  return { status: 200, body: { ok: true, outcome: 'resolved-local', key: rk, version: state.version, state } };
}

/** 演示辅助：模拟另一位采编（周敏）抢先提交同一字段，用于触发真实 409 冲突 */
function makeRemoteValue(field, cur) {
  if (field === 'paper') {
    const presets = [
      { grammage: 128, name: '铜版纸', finish: '光面', label: '128g 光面铜版纸' },
      { grammage: 157, name: '铜版纸', finish: '光面', label: '157g 光面铜版纸' },
      { grammage: 200, name: '哑粉纸', finish: '哑光', label: '200g 哑粉纸' },
      { grammage: 250, name: '铜版纸', finish: '光面', label: '250g 光面铜版纸' },
      { grammage: 300, name: '铜版纸', finish: '覆哑膜', label: '300g 铜版纸（覆哑膜）' },
    ];
    const idx = presets.findIndex((p) => p.grammage === cur?.grammage);
    return presets[(idx + 1 + presets.length) % presets.length];
  }
  if (field === 'format') {
    return cur?.widthMm === 210
      ? { preset: 'regular16', label: '正度16开 · 185×260mm', widthMm: 185, heightMm: 260 }
      : { preset: 'big16', label: '大16开 · 210×285mm', widthMm: 210, heightMm: 285 };
  }
  if (field.startsWith('txt:')) {
    return { blockId: cur?.blockId || field.slice(4), text: `${cur?.text ?? ''}\n（周敏补充：建议注明核心产区与采摘时间）` };
  }
  return null;
}

function handleDemoRemote(body) {
  const pageNo = Number(body.pageNo);
  const field = String(body.field || '');
  if (!Number.isInteger(pageNo) || !field) return { status: 400, body: { ok: false, error: 'pageNo/field 非法' } };
  const row = getFieldState(db, pageNo, field);
  const current = row ? row.version : 0;
  const value = body.value ?? makeRemoteValue(field, row ? JSON.parse(row.value_json) : null);
  if (value === null) return { status: 400, body: { ok: false, error: '图片字段不支持自动模拟，请用两个浏览器窗口分别登录不同采编演练' } };
  const key = `demo-${crypto.randomUUID()}`;
  const state = applyFieldOp(db, {
    idempotencyKey: key,
    clientId: 'c-colleague-zhoumin',
    author: '周敏（第二采编）',
    pageNo, field, kind: 'set', outcome: 'applied', baseVersion: current,
    value, createdAt: new Date().toISOString(),
  }, current + 1);
  return { status: 200, body: { ok: true, outcome: 'applied', demo: true, key, state } };
}

function csvCell(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function handleChangesCsv(res) {
  const rows = listOps(db, 2000);
  const header = ['幂等键', '裁决键', '冲突来源', '客户端', '采编人', '页码', '字段', '类型', '结果', '基线版本', '改动摘要', '本地创建时间', '服务端应用时间'];
  const lines = [header.map(csvCell).join(',')];
  for (const r of rows) {
    lines.push([
      r.idempotency_key, r.resolution_key, r.conflict_of, r.client_id, r.author,
      r.page_no, r.field, r.kind, r.outcome, r.base_version, r.summary,
      r.created_at, r.applied_at,
    ].map(csvCell).join(','));
  }
  const csv = '﻿' + lines.join('\r\n');
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="catalog-changes.csv"; filename*=UTF-8''${encodeURIComponent('画册改动清单.csv')}`,
  });
  res.end(csv);
}

async function handleApi(req, res, p, url) {
  if (p === '/api/health' && req.method === 'GET') {
    return sendJSON(res, 200, { ok: true, service: 'moceshu-field-api', time: new Date().toISOString(), node: process.version });
  }
  if (p === '/api/bootstrap' && req.method === 'GET') return sendJSON(res, 200, bootstrap());
  if (p === '/api/export/changes.csv' && req.method === 'GET') return handleChangesCsv(res);

  if (req.method === 'POST') {
    const body = await readBody(req);
    let result;
    if (p === '/api/ops') result = handlePostOp(body);
    else if (p === '/api/ops/resolve') result = handleResolve(body);
    else if (p === '/api/demo/remote-edit') result = handleDemoRemote(body);
    else if (p === '/api/catalog/finalize') {
      const now = new Date().toISOString();
      const r = catalogRow();
      if (!r) return sendJSON(res, 404, { ok: false, error: '画册不存在' });
      db.prepare('UPDATE catalog SET status=?, finalized_at=COALESCE(finalized_at,?) WHERE id=?')
        .run('finalized', now, r.id);
      return sendJSON(res, 200, { ok: true, catalog: catalogRow() });
    } else {
      return sendJSON(res, 404, { ok: false, error: '未知接口：' + p });
    }
    return sendJSON(res, result.status, result.body);
  }
  return sendJSON(res, 404, { ok: false, error: '未知接口：' + p });
}

function serveFile(res, filePath, { download = false } = {}) {
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const headers = { 'Content-Type': type };
  if (ext === '.html' || ext === '.webmanifest' || path.basename(filePath) === 'sw.js' || path.basename(filePath) === 'registerSW.js') {
    headers['Cache-Control'] = 'no-cache';
  } else {
    headers['Cache-Control'] = 'public, max-age=3600';
  }
  if (download) headers['Content-Disposition'] = 'attachment';
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => { if (!res.headersSent) { res.writeHead(404); res.end('not found'); } });
  res.writeHead(200, headers);
  stream.pipe(res);
}

function serveUpload(res, p) {
  const rel = p.replace(/^\/uploads\//, '');
  const filePath = path.normalize(path.join(UPLOAD_DIR, rel));
  if (!filePath.startsWith(UPLOAD_DIR)) { res.writeHead(403); return res.end('forbidden'); }
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('图片不存在：' + rel); }
    serveFile(res, filePath);
  });
}

function serveWeb(res, p) {
  if (!fs.existsSync(DIST)) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Web 构建产物不存在：请先在项目根目录运行 npm run build:web，然后重新启动服务。\n开发模式可运行 npm run dev:web（Vite 5173，已配置 /api 代理）。');
  }
  const rel = p === '/' ? '/index.html' : p;
  const filePath = path.normalize(path.join(DIST, rel));
  if (!filePath.startsWith(DIST)) { res.writeHead(403); return res.end('forbidden'); }
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) {
      if (path.extname(rel)) { res.writeHead(404); return res.end('not found'); }
      return serveFile(res, path.join(DIST, 'index.html')); // SPA 回退
    }
    serveFile(res, filePath);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const p = decodeURIComponent(url.pathname);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    if (p.startsWith('/api/')) return await handleApi(req, res, p, url);
    if (p.startsWith('/uploads/')) return serveUpload(res, p);
    return serveWeb(res, p);
  } catch (err) {
    console.error('[server] 请求处理失败：', err);
    if (!res.headersSent) sendJSON(res, 500, { ok: false, error: err.message || String(err) });
    else res.end();
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[server] 端口 ${PORT} 已被占用。请关闭占用进程，或用 $env:PORT=8788; node server/server.js 指定其他端口。`);
  } else {
    console.error('[server] 启动失败：', err);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log('────────────────────────────────────────────────────');
  console.log('  墨册 · 品牌画册外勤采编同步系统 —— 接口服务已启动');
  console.log(`  本机访问：  http://${HOST}:${PORT}/`);
  console.log(`  健康检查：  http://${HOST}:${PORT}/api/health`);
  console.log(`  改动 CSV：  http://${HOST}:${PORT}/api/export/changes.csv`);
  console.log(`  数据库：    ${path.join(__dirname, 'data', 'moceshu.db')}`);
  console.log('────────────────────────────────────────────────────');
});
