// 种子数据初始化：node server/seed.js --force 重建演示库；
// 被 server.js 启动时自动调用（库为空时）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase, DATA_DIR, UPLOAD_DIR, applyFieldOp } from './db.js';
import { CATALOG, GRID, PAGES, SEED_OPS } from './seed-data.js';
import { makeCanvas, pxForMm } from './lib/png.js';
import { paintImage, paintIcon } from './lib/paint.js';

const SEED_IMG_DIR = path.join(UPLOAD_DIR, 'seed');
const ICON_DIR = path.resolve(path.join(UPLOAD_DIR, '..', '..', 'web', 'public', 'icons'));

function resolveImageSpec(block) {
  const spec = block.image || {};
  let wPx, hPx;
  if (Array.isArray(spec.lowRes)) {
    [wPx, hPx] = spec.lowRes;
  } else {
    const dpi = spec.dpi || 300;
    wPx = pxForMm(block.w, dpi);
    hPx = pxForMm(block.h, dpi);
  }
  const dpiX = wPx / (block.w / 25.4);
  const dpiY = hPx / (block.h / 25.4);
  return { wPx, hPx, dpi: Math.round(Math.min(dpiX, dpiY)) };
}

function generateSeedImages() {
  fs.mkdirSync(SEED_IMG_DIR, { recursive: true });
  for (const page of PAGES) {
    for (const block of page.blocks) {
      if (block.type !== 'image' || !block.image?.file) continue;
      const { wPx, hPx, dpi } = resolveImageSpec(block);
      const canvas = makeCanvas(wPx, hPx);
      paintImage(block.image.paint, canvas, wPx, hPx);
      const outPath = path.join(SEED_IMG_DIR, block.image.file);
      fs.writeFileSync(outPath, canvas.toPNG());
      block.image.url = `/uploads/seed/${block.image.file}`;
      block.image.widthPx = wPx;
      block.image.heightPx = hPx;
      block.image.dpi = dpi;
      block.image.bytes = fs.statSync(outPath).size;
      console.log(`  image ${block.image.file} ${wPx}x${hPx} ~${dpi}dpi ${(block.image.bytes / 1024).toFixed(0)}KB`);
    }
  }
  // PWA 图标
  try {
    fs.mkdirSync(ICON_DIR, { recursive: true });
    for (const size of [192, 512]) {
      const c = makeCanvas(size, size);
      paintIcon(c, size, size);
      fs.writeFileSync(path.join(ICON_DIR, `icon-${size}.png`), c.toPNG());
    }
    const mask = makeCanvas(512, 512);
    paintIcon(mask, 512, 512);
    fs.writeFileSync(path.join(ICON_DIR, 'icon-maskable-512.png'), mask.toPNG());
    console.log('  icons icon-192.png / icon-512.png / icon-maskable-512.png');
  } catch (err) {
    console.warn('  图标生成跳过：', err.message);
  }
}

export function seedDatabase(db, { force = false } = {}) {
  const count = db.prepare('SELECT COUNT(*) AS n FROM catalog').get().n;
  if (count > 0 && !force) {
    console.log('[seed] 数据库已有数据，跳过（使用 --force 可重建）');
    return false;
  }
  if (force) {
    db.exec('DROP TABLE IF EXISTS ops; DROP TABLE IF EXISTS files; DROP TABLE IF EXISTS field_state; DROP TABLE IF EXISTS pages; DROP TABLE IF EXISTS catalog;');
    db.exec(`
      CREATE TABLE catalog (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, client TEXT, status TEXT NOT NULL DEFAULT 'draft',
        created_at TEXT, finalized_at TEXT
      );
      CREATE TABLE pages (
        page_no INTEGER PRIMARY KEY, catalog_id TEXT NOT NULL, title TEXT, kicker TEXT,
        trim_w_mm REAL NOT NULL, trim_h_mm REAL NOT NULL, bleed_mm REAL NOT NULL DEFAULT 3,
        grid_json TEXT NOT NULL, blocks_json TEXT NOT NULL
      );
      CREATE TABLE field_state (
        page_no INTEGER NOT NULL, field TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0,
        value_json TEXT, client_id TEXT, author TEXT, op_key TEXT, updated_at TEXT,
        PRIMARY KEY (page_no, field)
      );
      CREATE TABLE ops (
        idempotency_key TEXT PRIMARY KEY, resolution_key TEXT, conflict_of TEXT, client_id TEXT,
        author TEXT, page_no INTEGER, field TEXT, kind TEXT, outcome TEXT, base_version INTEGER,
        value_json TEXT, summary TEXT, created_at TEXT, applied_at TEXT
      );
      CREATE TABLE files (
        id TEXT PRIMARY KEY, op_key TEXT, page_no INTEGER, field TEXT, filename TEXT,
        mime TEXT, bytes INTEGER, url TEXT, created_at TEXT
      );
    `);
  }

  console.log('[seed] 生成种子图片…');
  generateSeedImages();

  const now = new Date().toISOString();
  db.prepare('INSERT INTO catalog (id,title,client,status,created_at) VALUES (?,?,?,?,?)')
    .run(CATALOG.id, CATALOG.title, CATALOG.client, 'draft', '2026-11-15T08:00:00+08:00');

  const insertPage = db.prepare(`
    INSERT INTO pages (page_no,catalog_id,title,kicker,trim_w_mm,trim_h_mm,bleed_mm,grid_json,blocks_json)
    VALUES (?,?,?,?,?,?,?,?,?)
  `);
  for (const page of PAGES) {
    insertPage.run(
      page.pageNo, CATALOG.id, page.title, page.kicker ?? '',
      CATALOG.defaultFormat.widthMm, CATALOG.defaultFormat.heightMm, 3,
      JSON.stringify(GRID), JSON.stringify(page.blocks),
    );
  }

  // 组装每个字段的 v0 基线值（历史 OP 的 baselineValue 优先）
  const baselineOverrides = new Map(); // `${pageNo}::${field}` -> value
  for (const op of SEED_OPS) {
    if (op.baselineValue !== undefined) baselineOverrides.set(`${op.pageNo}::${op.field}`, op.baselineValue);
  }
  const upsertState = db.prepare(`
    INSERT INTO field_state (page_no,field,version,value_json,client_id,author,op_key,updated_at)
    VALUES (?,?,0,?,?,?,NULL,?)
  `);
  for (const page of PAGES) {
    const put = (field, value) => {
      const key = `${page.pageNo}::${field}`;
      const finalValue = baselineOverrides.has(key) ? baselineOverrides.get(key) : value;
      upsertState.run(page.pageNo, field, JSON.stringify(finalValue), 'seed', '系统种子', now);
    };
    put('format', page.format);
    put('paper', page.paper);
    for (const block of page.blocks) {
      if (block.type === 'image') put(`img:${block.id}`, { blockId: block.id, ...block.image });
      if (block.type === 'text') put(`txt:${block.id}`, { blockId: block.id, text: block.text });
    }
    for (const ann of page.annotations ?? []) put(`ann:${ann.id}`, ann);
  }

  // 回填封面历史 OP 中的真实像素
  for (const op of SEED_OPS) {
    if (op.field === 'img:img-cover' && op.value && op.value.fileName === 'cover.png') {
      const cover = PAGES[0].blocks.find((b) => b.id === 'img-cover').image;
      op.value.widthPx = cover.widthPx;
      op.value.heightPx = cover.heightPx;
      op.value.dpi = cover.dpi;
    }
  }

  // 回放历史账本（推进版本）
  for (const op of SEED_OPS) {
    applyFieldOp(db, {
      idempotencyKey: op.idempotencyKey,
      clientId: op.clientId,
      author: op.author,
      pageNo: op.pageNo,
      field: op.field,
      kind: op.kind,
      outcome: op.outcome,
      baseVersion: op.baseVersion,
      value: op.value,
      createdAt: op.createdAt,
    }, 1);
    console.log(`  ledger ${op.idempotencyKey} P${op.pageNo} ${op.field} by ${op.author}`);
  }

  const fileInsert = db.prepare(`
    INSERT INTO files (id,op_key,page_no,field,filename,mime,bytes,url,created_at)
    VALUES (?,?,?,?,?,?,?,?,?)
  `);
  for (const page of PAGES) {
    for (const block of page.blocks) {
      if (block.type === 'image' && block.image?.url) {
        fileInsert.run(
          `file-seed-${block.id}`, null, page.pageNo, `img:${block.id}`,
          block.image.file, 'image/png', block.image.bytes ?? 0, block.image.url, now,
        );
      }
    }
  }

  console.log(`[seed] 完成：${PAGES.length} 页，${SEED_OPS.length} 条历史账本，数据库 ${DATA_DIR}`);
  return true;
}

// 直接运行：node server/seed.js [--force]
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const force = process.argv.includes('--force');
  const db = openDatabase();
  try {
    seedDatabase(db, { force });
  } finally {
    db.close();
  }
}
