// 零依赖模拟接口服务：http://localhost:4001，前缀 /api
import { createServer } from 'node:http';
import {
  loadDb, resetDb, listAssignments, getAssignment, insertAssignment,
  updateAssignment, deleteAssignment, saveDraft, getDraft, clearDraft, genEventCode,
} from './store.js';
import { TASK_TYPES, getTaskConfig } from '../shared/config.js';
import { validateAssignmentData } from '../shared/validation.js';

const PORT = process.env.PORT || 4001;

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 2_000_000) reject(new Error('payload too large'));
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('invalid JSON')); }
    });
    req.on('error', reject);
  });
}

// 服务端只做硬校验（时间先后、必填、SLA 下限、重复规则）；
// 重叠与 6h/夜间属于业务合规提示，允许保存并由前端实时呈现。
function sanitizeAssignment(input) {
  const cfg = getTaskConfig(input.taskType);
  if (!cfg) return { error: '未知任务类型' };
  const data = {
    resourceId: String(input.resourceId || ''),
    taskType: cfg.key,
    title: String(input.title || '').slice(0, 120),
    startUtc: Number(input.startUtc),
    endUtc: Number(input.endUtc),
    fields: input.fields && typeof input.fields === 'object' ? input.fields : {},
    recurrence: input.recurrence
      ? {
          weekdays: [...new Set((input.recurrence.weekdays || []).map(Number))].filter((n) => n >= 1 && n <= 7),
          untilUtc: Number(input.recurrence.untilUtc),
        }
      : null,
    exDates: Array.isArray(input.exDates) ? input.exDates.map(String) : [],
  };
  const { valid, fieldErrors, hardErrors } = validateAssignmentData(data, cfg);
  if (!valid) return { error: '校验未通过', fieldErrors, hardErrors };
  return { data };
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const { pathname } = url;
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  try {
    // ---- 元数据 ----
    if (pathname === '/api/meta' && req.method === 'GET') {
      const dbNow = loadDb();
      return sendJson(res, 200, { resources: dbNow.resources, taskTypes: TASK_TYPES });
    }
    if (pathname === '/api/resources' && req.method === 'GET') {
      return sendJson(res, 200, loadDb().resources);
    }
    if (pathname === '/api/task-types' && req.method === 'GET') {
      return sendJson(res, 200, TASK_TYPES);
    }

    // ---- 事件编号 ----
    if (pathname === '/api/event-code' && req.method === 'GET') {
      return sendJson(res, 200, { eventCode: genEventCode() });
    }

    // ---- 安排 CRUD ----
    if (pathname === '/api/assignments' && req.method === 'GET') {
      return sendJson(res, 200, listAssignments());
    }
    if (pathname === '/api/assignments' && req.method === 'POST') {
      const input = await readBody(req);
      const check = sanitizeAssignment(input);
      if (check.error) return sendJson(res, 422, check);
      return sendJson(res, 201, insertAssignment(check.data));
    }

    const itemMatch = pathname.match(/^\/api\/assignments\/([\w-]+)$/);
    if (itemMatch) {
      const id = itemMatch[1];
      if (req.method === 'GET') {
        const found = getAssignment(id);
        return found ? sendJson(res, 200, found) : sendJson(res, 404, { error: '安排不存在' });
      }
      if (req.method === 'PUT' || req.method === 'PATCH') {
        const input = await readBody(req);
        const existing = getAssignment(id);
        if (!existing) return sendJson(res, 404, { error: '安排不存在' });
        const check = sanitizeAssignment({ ...existing, ...input,
          fields: { ...existing.fields, ...(input.fields || {}) } });
        if (check.error) return sendJson(res, 422, check);
        const next = updateAssignment(id, check.data);
        return sendJson(res, 200, next);
      }
      if (req.method === 'DELETE') {
        const ok = deleteAssignment(id);
        return ok ? sendJson(res, 200, { ok: true }) : sendJson(res, 404, { error: '安排不存在' });
      }
    }

    // ---- 草稿（key 形如 assignment-form / assignment-form:asg_xxx）----
    const draftMatch = pathname.match(/^\/api\/drafts\/([\w:-]+)$/);
    if (draftMatch) {
      const key = draftMatch[1];
      if (req.method === 'GET') return sendJson(res, 200, getDraft(key));
      if (req.method === 'PUT') {
        const body = await readBody(req);
        return sendJson(res, 200, saveDraft(key, body.data ?? body));
      }
      if (req.method === 'DELETE') {
        clearDraft(key);
        return sendJson(res, 200, { ok: true });
      }
    }

    if (pathname === '/api/reset' && req.method === 'POST') {
      return sendJson(res, 200, resetDb());
    }

    sendJson(res, 404, { error: `未找到接口 ${req.method} ${pathname}` });
  } catch (err) {
    sendJson(res, 500, { error: err.message || '服务器内部错误' });
  }
});

server.listen(PORT, () => {
  console.log(`[patrol-api] mock server listening on http://localhost:${PORT}`);
});
