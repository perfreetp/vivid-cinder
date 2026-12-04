// 接口冒烟/契约测试：node server/smoke-test.mjs [baseUrl]
// 覆盖：健康检查、引导数据、幂等重放、跨客户端冲突 409、本地/线上裁决、
//       同客户端离线链式追加、模拟同事接口、CSV 导出。
const BASE = process.argv[2] || process.env.SMOKE_BASE || 'http://127.0.0.1:8791';
let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; console.log(`  PASS  ${msg}`); }
  else { fail++; console.error(`  FAIL  ${msg}`); }
}
async function waitForHealth(tries = 30) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return true;
    } catch { /* 等待服务启动 */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}
async function post(path, body) {
  const r = await fetch(`${BASE}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  let json = null;
  try { json = await r.json(); } catch { /* no json */ }
  return { status: r.status, json };
}

const uuid = () => crypto.randomUUID();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log(`冒烟测试目标：${BASE}`);
  ok(await waitForHealth(), '服务 /api/health 可用');

  const boot = await (await fetch(`${BASE}/api/bootstrap`)).json();
  ok(boot.ok && Array.isArray(boot.pages) && boot.pages.length === 10, `bootstrap 返回 10 页（实际 ${boot.pages?.length}）`);
  const p4paper = boot.fieldStates.find((s) => s.pageNo === 4 && s.field === 'paper');
  ok(p4paper && p4paper.version === 1 && p4paper.author === '周敏', `P4 paper 种子冲突基线为周敏 v1（实际 v${p4paper?.version} ${p4paper?.author}）`);
  ok(boot.ops.length >= 6, `历史账本 ≥6 条（实际 ${boot.ops.length}）`);

  // —— 幂等 + 首次写入 ——
  const keyA = `smoke-a-${uuid()}`;
  const opA = {
    idempotencyKey: keyA, clientId: 'smoke-client-a', author: '测试员A',
    pageNo: 99, field: 'format', baseVersion: 0, baseValue: null,
    value: { preset: 'big16', label: '测试开本 210×285', widthMm: 210, heightMm: 285 },
    createdAt: new Date().toISOString(),
  };
  const r1 = await post('/api/ops', opA);
  ok(r1.status === 200 && r1.json.outcome === 'applied' && r1.json.version === 1, 'A 首次提交 applied v1');

  const r2 = await post('/api/ops', opA); // 断网重试：同幂等键
  ok(r2.status === 200 && r2.json.outcome === 'duplicate' && r2.json.state.version === 1, '同键重放返回 duplicate 且不重复写');

  // —— 别人先改 → 409 ——
  const keyB = `smoke-b-${uuid()}`;
  const opB = {
    idempotencyKey: keyB, clientId: 'smoke-client-b', author: '测试员B',
    pageNo: 99, field: 'format', baseVersion: 0, baseValue: opA.value,
    value: { preset: 'regular16', label: 'B 的正度16开 185×260', widthMm: 185, heightMm: 260 },
    createdAt: new Date().toISOString(),
  };
  const r3 = await post('/api/ops', opB);
  ok(r3.status === 409 && r3.json.code === 'CONFLICT', 'B 基于旧版本提交被标为 409 CONFLICT');
  ok(r3.json.conflict?.server?.version === 1 && r3.json.conflict?.server?.clientId === 'smoke-client-a',
    '冲突载荷带线上值/版本/修改人');
  ok(JSON.stringify(r3.json.conflict.localValue).includes('185'), '冲突载荷带本地值');

  // —— 裁决：保留本地 ——
  const rkLocal = `smoke-resolve-local-${uuid()}`;
  const r4 = await post('/api/ops/resolve', {
    resolutionKey: rkLocal, conflictKey: keyB, clientId: 'smoke-client-b', author: '测试员B',
    pageNo: 99, field: 'format', decision: 'local', baseVersion: 1, value: opB.value,
  });
  ok(r4.status === 200 && r4.json.outcome === 'resolved-local' && r4.json.state.version === 2, '裁决“保留本地”应用为 v2');

  // 裁决幂等：重复提交裁决键
  const r4b = await post('/api/ops/resolve', {
    resolutionKey: rkLocal, conflictKey: keyB, clientId: 'smoke-client-b', author: '测试员B',
    pageNo: 99, field: 'format', decision: 'local', baseVersion: 1, value: opB.value,
  });
  ok(r4b.status === 200 && r4b.json.outcome === 'duplicate', '裁决键重放幂等');

  // —— 再冲突 + 裁决：采用线上 ——
  const keyC = `smoke-c-${uuid()}`;
  const opC = {
    idempotencyKey: keyC, clientId: 'smoke-client-c', author: '测试员C',
    pageNo: 99, field: 'format', baseVersion: 0,
    value: { label: 'C 的值' }, createdAt: new Date().toISOString(),
  };
  const r5 = await post('/api/ops', opC);
  ok(r5.status === 409, 'C 再次触发冲突');
  const r6 = await post('/api/ops/resolve', {
    resolutionKey: `smoke-resolve-remote-${uuid()}`, conflictKey: keyC,
    clientId: 'smoke-client-c', author: '测试员C', pageNo: 99, field: 'format',
    decision: 'remote', baseVersion: 2,
  });
  ok(r6.status === 200 && r6.json.outcome === 'resolved-remote' && r6.json.state.value.label.includes('185'),
    '裁决“采用线上”保留 B 的 v2 值');

  // —— 同一客户端连续离线编辑链式追加（不应自冲突） ——
  const chain1 = {
    idempotencyKey: `smoke-chain-1-${uuid()}`, clientId: 'smoke-chain', author: '链式员',
    pageNo: 99, field: 'paper', baseVersion: 0, value: { grammage: 157, label: '157g' },
    createdAt: new Date().toISOString(),
  };
  const c1 = await post('/api/ops', chain1);
  ok(c1.status === 200 && c1.json.version === 1, '链式编辑第 1 条 applied v1');
  const chain2 = {
    idempotencyKey: `smoke-chain-2-${uuid()}`, clientId: 'smoke-chain', author: '链式员',
    pageNo: 99, field: 'paper', baseVersion: 0, // 仍基于离线前基线
    value: { grammage: 200, label: '200g' }, createdAt: new Date().toISOString(),
  };
  const c2 = await post('/api/ops', chain2);
  ok(c2.status === 200 && c2.json.version === 2 && c2.json.outcome === 'applied', '同客户端第 2 条链式追加为 v2（不自冲突）');

  // —— 模拟同事接口 ——
  const d1 = await post('/api/demo/remote-edit', { pageNo: 98, field: 'paper' });
  ok(d1.status === 200 && d1.json.demo === true && d1.json.state.author.includes('周敏'), '模拟同事抢先修改成功');

  // —— CSV 导出 ——
  const csv = await fetch(`${BASE}/api/export/changes.csv`);
  const csvText = await csv.text();
  ok(csv.status === 200 && csvText.includes('幂等键') && csvText.includes(keyA), 'CSV 改动清单包含表头与本次幂等键');

  // —— 静态站点（若已构建） ——
  const root = await fetch(`${BASE}/`, { headers: { Accept: 'text/html' } });
  const rootText = await root.text();
  if (rootText.includes('<div id="root">') || rootText.includes('/assets/')) {
    ok(root.status === 200 && rootText.includes('<div id="root">'), '服务端托管 web/dist 首页');
    const sw = await fetch(`${BASE}/sw.js`);
    ok(sw.status === 200 && (await sw.text()).includes('workbox'), 'Workbox sw.js 可访问');
  } else {
    console.log('  SKIP  web/dist 未构建，跳过静态站点检查（构建后重跑本测试）');
  }

  console.log(`\n结果：${pass} 通过，${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('冒烟测试异常：', e); process.exit(1); });
