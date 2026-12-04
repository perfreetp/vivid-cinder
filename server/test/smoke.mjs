/**
 * 端到端冒烟测试（本地接口）：
 *   node test/smoke.mjs [baseUrl]
 * 覆盖：登录、清单拉取、并发冲突 409、冲突裁决(overwrite/keep)、
 *       模拟服务端失败整体回滚、数值越界拒绝、审计记录、主编汇总与终审。
 */
const BASE = process.env.YYB_BASE || process.argv[2] || 'http://127.0.0.1:3217';

let pass = 0, fail = 0;
function ok(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}  ${extra}`); }
}
async function api(path, opts = {}, token) {
  const res = await fetch(BASE + path, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(opts.headers || {})
    }
  });
  let body = null;
  try { body = await res.json(); } catch { /* no json */ }
  return { status: res.status, body };
}

async function login(username, password) {
  const r = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) });
  if (r.status !== 200) throw new Error(`login ${username} failed: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.token;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const runId = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

try {
  console.log('1) 登录与权限');
  const t1 = await login('proof01', 'proof123');
  const tChief = await login('chief', 'chief123');
  const bad = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'proof01', password: 'wrong' }) });
  ok('错误密码返回 401', bad.status === 401);
  const noToken = await api('/api/rows/mine');
  ok('无 token 访问清单返回 401', noToken.status === 401);
  const chiefRows = await api('/api/rows/mine', {}, tChief);
  ok('主编不能调用校对员清单接口 403', chiefRows.status === 403);

  console.log('2) 拉取我的工作清单');
  const mine = await api('/api/rows/mine', {}, t1);
  ok('清单返回约 8 千行', mine.body.total > 7000 && mine.body.total < 9000, `total=${mine.body.total}`);
  const rows = mine.body.rows;
  const targetA = rows.find((r) => r.status === 'pending');
  const targetB = rows.find((r) => r.id !== targetA.id && r.status === 'pending');
  ok('行数据含全部规格字段', ['name', 'section', 'width', 'height', 'cols', 'fontSize', 'lineHeight', 'caption', 'status', 'version'].every((k) => k in targetA));
  console.log(`     目标行 A id=${targetA.id}《${targetA.name.slice(0, 16)}》v${targetA.version}；B id=${targetB.id}`);

  console.log('3) 模拟别的校样员并发修改 A 行');
  const conc = await api('/api/demo/concurrent-edit', {
    method: 'POST', body: JSON.stringify({ rowIds: [targetA.id] })
  }, t1);
  ok('并发修改接口成功', conc.status === 200 && conc.body.rows?.[0]?.version === targetA.version + 1, JSON.stringify(conc.body).slice(0, 200));
  const aServer = conc.body.rows[0];
  console.log(`     A 被 ${conc.body.editor.name} 改为 fontSize=${aServer.fontSize}（v${aServer.version}）`);

  console.log('4) 首次提交 → 应返回 409 冲突且不写入');
  const myChangeA = { fontSize: 12, cols: 3 };
  const myChangeB = { lineHeight: 18 };
  const first = await api('/api/submissions', {
    method: 'POST',
    body: JSON.stringify({
      clientBatchId: `smoke-${runId}-batch-1`,
      items: [
        { rowId: targetA.id, baseVersion: targetA.version, changes: myChangeA },
        { rowId: targetB.id, baseVersion: targetB.version, changes: myChangeB }
      ]
    })
  }, t1);
  ok('返回 409 CONFLICT', first.status === 409 && first.body.code === 'CONFLICT', `status=${first.status}`);
  ok('冲突列表含 A 行且带服务器最新值', first.body.conflicts?.length === 1 && first.body.conflicts[0].rowId === targetA.id
    && first.body.conflicts[0].currentVersion === targetA.version + 1
    && first.body.conflicts[0].serverEditor?.name, JSON.stringify(first.body.conflicts?.[0]?.serverEditor));
  // 确认 B 行未被首次提交写入
  const afterFirst = await api('/api/rows', {}, t1);
  const bNow = afterFirst.body.rows.find((r) => r.id === targetB.id);
  ok('冲突未裁决前整批不写入（B 行版本不变）', bNow.version === targetB.version && bNow.lineHeight === targetB.lineHeight);

  console.log('5) 带裁决再次提交：A 选择覆盖，B 正常提交');
  const second = await api('/api/submissions', {
    method: 'POST',
    body: JSON.stringify({
      clientBatchId: `smoke-${runId}-batch-2`,
      resolutions: { [targetA.id]: 'overwrite' },
      items: [
        { rowId: targetA.id, baseVersion: targetA.version, changes: myChangeA },
        { rowId: targetB.id, baseVersion: targetB.version, changes: myChangeB }
      ]
    })
  }, t1);
  ok('裁决提交成功', second.status === 200 && second.body.applied === 2, JSON.stringify(second.body).slice(0, 200));
  const aAfter = second.body.rows.find((r) => r.id === targetA.id);
  const bAfter = second.body.rows.find((r) => r.id === targetB.id);
  ok('A 行以本人值覆盖（fontSize=12, cols=3，版本+1）', aAfter.fontSize === 12 && aAfter.cols === 3 && aAfter.version === targetA.version + 2);
  ok('B 行改动落库（lineHeight=18，状态 submitted）', bAfter.lineHeight === 18 && bAfter.status === 'submitted' && bAfter.version === targetB.version + 1);
  const batchId = second.body.batchId;

  console.log('6) 冲突裁决选“保留服务器版”');
  const targetC = rows.find((r) => r.id !== targetA.id && r.id !== targetB.id && r.status === 'pending');
  const conc2 = await api('/api/demo/concurrent-edit', { method: 'POST', body: JSON.stringify({ rowIds: [targetC.id] }) }, t1);
  const cServer = conc2.body.rows[0];
  const third = await api('/api/submissions', {
    method: 'POST',
    body: JSON.stringify({
      clientBatchId: `smoke-${runId}-batch-3`,
      resolutions: { [targetC.id]: 'keep' },
      items: [{ rowId: targetC.id, baseVersion: targetC.version, changes: { fontSize: 6.5 } }]
    })
  }, t1);
  ok('keep 裁决提交成功且 kept=1', third.status === 200 && third.body.kept === 1 && third.body.applied === 0, JSON.stringify(third.body).slice(0, 160));
  const cAfter = third.body.rows[0];
  ok('C 行保留同事的修改值（非本人暂存值 6.5）', cAfter.fontSize === cServer.fontSize && cAfter.fontSize !== 6.5);

  console.log('7) 数值越界 / 非法值被服务端拒绝');
  const bad1 = await api('/api/submissions', {
    method: 'POST', body: JSON.stringify({ clientBatchId: `smoke-${runId}-bad-1`, items: [{ rowId: targetC.id, baseVersion: cAfter.version, changes: { cols: 9 } }] })
  }, t1);
  ok('栏数 9 越界返回 400', bad1.status === 400 && /越界/.test(bad1.body.error), JSON.stringify(bad1.body));
  const bad2 = await api('/api/submissions', {
    method: 'POST', body: JSON.stringify({ clientBatchId: `smoke-${runId}-bad-2`, items: [{ rowId: targetC.id, baseVersion: cAfter.version, changes: { fontSize: 'abc' } }] })
  }, t1);
  ok('字号非数字返回 400', bad2.status === 400 && /有效数字/.test(bad2.body.error));

  console.log('8) 模拟服务端失败 → 事务整体回滚，暂存数据不变');
  const beforeFail = (await api('/api/rows', {}, t1)).body.rows.find((r) => r.id === targetC.id);
  const failRes = await api('/api/submissions', {
    method: 'POST',
    headers: { 'x-simulate-fail': '1' },
    body: JSON.stringify({ clientBatchId: `smoke-${runId}-fail-1`, items: [{ rowId: targetC.id, baseVersion: beforeFail.version, changes: { caption: 333 } }] })
  }, t1);
  ok('模拟失败返回 500 SIMULATED_FAILURE', failRes.status === 500 && failRes.body.code === 'SIMULATED_FAILURE');
  await sleep(300);
  const afterFail = (await api('/api/rows', {}, t1)).body.rows.find((r) => r.id === targetC.id);
  ok('回滚后行数据与版本完全不变', afterFail.caption === beforeFail.caption && afterFail.version === beforeFail.version,
    `before caption=${beforeFail.caption} v${beforeFail.version} / after caption=${afterFail.caption} v${afterFail.version}`);

  console.log('9) 审计记录可查（谁何时改了哪些行）');
  const chg = await api('/api/changes?pageSize=50', {}, t1);
  ok('校对员能查到自己的变更记录', chg.status === 200 && chg.body.total > 0 && Array.isArray(chg.body.rows));
  const actions = new Set(chg.body.rows.map((c) => c.action));
  ok('校对员自己的记录含 submit / overwrite / keep 动作', ['submit', 'overwrite', 'keep'].every((a) => actions.has(a)), [...actions].join(','));
  const concChg = await api('/api/changes?action=concurrent&pageSize=10', {}, tChief);
  ok('主编全量审计中能看到 concurrent（同事并发修改）记录', concChg.status === 200 && concChg.body.rows.some((c) => c.action === 'concurrent'),
    `total=${concChg.body.total}`);

  console.log('10) 主编汇总与终审');
  const sum = await api('/api/summary', {}, tChief);
  ok('主编汇总返回总量与按人/按栏目统计', sum.status === 200 && sum.body.totalRows > 30000 && sum.body.perProof.length === 4 && sum.body.perSection.length === 22,
    `total=${sum.body.totalRows}`);
  const review = await api(`/api/chief/review`, {
    method: 'POST', body: JSON.stringify({ batchId, decision: 'approve', comment: '冒烟测试终审通过' })
  }, tChief);
  ok('主编终审通过批次成功', review.status === 200 && review.body.status === 'approved' && review.body.affectedRows >= 2, JSON.stringify(review.body));
  const reviewAgain = await api('/api/chief/review', { method: 'POST', body: JSON.stringify({ batchId, decision: 'reject' }) }, tChief);
  ok('重复终审被 409 拒绝', reviewAgain.status === 409);
  const allChg = await api('/api/changes?pageSize=10', {}, tChief);
  ok('主编可看全量审计', allChg.status === 200 && allChg.body.total > chg.body.total);

  console.log('\n================ 冒烟结果 ================');
  console.log(`PASS ${pass} / FAIL ${fail}`);
  process.exit(fail ? 1 : 0);
} catch (e) {
  console.error('冒烟脚本异常：', e);
  process.exit(2);
}
