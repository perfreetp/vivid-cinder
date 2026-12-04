import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmp = mkdtempSync(join(tmpdir(), 'herb-test-'));
process.env.HERB_DB_PATH = join(tmp, 'test.db');
process.env.HERB_MEDIA_DIR = join(tmp, 'media');
process.env.HERB_ALLOW_RESET = '1';
process.env.PORT = '0';

const { createApp } = await import('../src/app.js');

let base;
const server = createApp().listen(0, () => {
  base = `http://127.0.0.1:${server.address().port}`;
});
await new Promise((r) => server.once('listening', r));

const api = {
  get: (p) => fetch(base + p).then(async (r) => ({ status: r.status, body: await r.json() })),
  post: (p, body) => fetch(base + p, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }).then(async (r) => ({ status: r.status, body: await r.json() })),
};
const opId = (() => { let n = 0; return (p = 'op') => `${p}-${++n}-${process.pid}`; })();
const HERB = 'herb-001';
const ZHANG = { actorId: 'u-zhang', actorName: '张队' };
const LI = { actorId: 'u-li', actorName: '李队' };

test('健康检查', async () => {
  const { status, body } = await api.get('/api/health');
  assert.equal(status, 200);
  assert.equal(body.ok, true);
});

test('创建药材 + 同一 opId 重放不产生重复记录（幂等）', async () => {
  const id = opId('create');
  const payload = {
    type: 'create', opId: id, herbUid: HERB, baseRev: 0, clientAt: '2026-12-01T08:00:00.000Z',
    ...ZHANG,
    fields: { name: '金银花', family: '忍冬科', genus: '忍冬属', habitat: '山坡灌丛', part: '花蕾' },
  };
  const r1 = await api.post('/api/sync/push', payload);
  assert.equal(r1.status, 200);
  assert.equal(r1.body.rev, 1);

  const r2 = await api.post('/api/sync/push', payload); // 断网重试导致的重放
  assert.equal(r2.status, 200);
  assert.equal(r2.body.replayed, true);
  assert.equal(r2.body.herb.currentRev, 1);

  const { body: herbs } = await api.get('/api/herbs');
  assert.equal(herbs.length, 1);
  const { body: hist } = await api.get(`/api/herbs/${HERB}/history`);
  assert.equal(hist.revisions.length, 1); // 重放没有新增修订
});

test('快进更新：baseRev 等于当前版本直接成功并记录字段新旧值', async () => {
  const r = await api.post('/api/sync/push', {
    type: 'update', opId: opId('upd'), herbUid: HERB, baseRev: 1, ...LI,
    fields: { habitat: '疏林下' },
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.rev, 2);
  const { body: hist } = await api.get(`/api/herbs/${HERB}/history`);
  const rev2 = hist.revisions.find((x) => x.rev === 2);
  assert.equal(rev2.changes.habitat.from, '山坡灌丛');
  assert.equal(rev2.changes.habitat.to, '疏林下');
  assert.equal(rev2.actorId, 'u-li');
});

test('双队员分叉修改：冲突字段逐条列出 base/local/remote 新旧值', async () => {
  // 两人都基于 rev2，张改 name+family，李改 name+part
  const zhang = await api.post('/api/sync/push', {
    type: 'update', opId: opId('zhang'), herbUid: HERB, baseRev: 2, ...ZHANG,
    fields: { name: '金银花（鲁）', family: '忍冬科Caprifoliaceae' },
  });
  assert.equal(zhang.status, 200);
  assert.equal(zhang.body.rev, 3);

  const li = await api.post('/api/sync/push', {
    type: 'update', opId: opId('li'), herbUid: HERB, baseRev: 2, ...LI,
    fields: { name: '双花', part: '带叶嫩枝' },
  });
  assert.equal(li.status, 409);
  assert.equal(li.body.error, 'FIELDS_CONFLICT');
  assert.deepEqual(Object.keys(li.body.conflicts), ['name']); // family 李没改、part 张没改，自动合并
  assert.equal(li.body.conflicts.name.base, '金银花');
  assert.equal(li.body.conflicts.name.local, '双花');
  assert.equal(li.body.conflicts.name.remote, '金银花（鲁）');
  assert.equal(li.body.conflicts.name.remoteChange.actorId, 'u-zhang');
  assert.equal(li.body.autoMerged.part, '带叶嫩枝');

  const { body: stats } = await api.get('/api/admin/stats');
  assert.equal(stats.openConflicts, 1);
});

test('手工合并裁决：写回并记录裁决人与裁决时间', async () => {
  const { body: conflicts } = await api.get('/api/admin/conflicts?status=open');
  const c = conflicts[0];
  const r = await api.post(`/api/sync/conflicts/${c.conflictUid}/resolve`, {
    opId: opId('resolve'), decision: 'manual', actorId: 'u-admin', actorName: '王站长',
    manualFields: { name: '金银花（合并定名）' },
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.resolution.arbiterId, 'u-admin');
  assert.ok(r.body.resolution.at);

  const { body: hist } = await api.get(`/api/herbs/${HERB}/history`);
  const last = hist.revisions.at(-1);
  assert.equal(last.snapshot.name, '金银花（合并定名）');
  assert.equal(last.snapshot.family, '忍冬科Caprifoliaceae'); // 自动合并保留
  assert.equal(last.snapshot.part, '带叶嫩枝');
  assert.equal(last.resolvedConflictId, c.conflictUid);
  assert.equal(hist.herb.currentRev, 4);
});

test('保留云端裁决：本地冲突字段丢弃，自动合并字段保留', async () => {
  // 再造一次冲突
  await api.post('/api/sync/push', {
    type: 'update', opId: opId('a'), herbUid: HERB, baseRev: 4, ...ZHANG,
    fields: { habitat: '溪边' },
  });
  const li = await api.post('/api/sync/push', {
    type: 'update', opId: opId('b'), herbUid: HERB, baseRev: 4, ...LI,
    fields: { habitat: '田埂', family: '本地习称忍冬' },
  });
  assert.equal(li.status, 409);
  const r = await api.post(`/api/sync/conflicts/${li.body.conflictUid}/resolve`, {
    opId: opId('res2'), decision: 'remote', ...LI,
  });
  assert.equal(r.status, 200);
  const { body } = await api.get(`/api/herbs/${HERB}/history`);
  assert.equal(body.herb.habitat, '溪边');          // 云端胜出
  assert.equal(body.herb.family, '本地习称忍冬');   // 自动合并
  const done = await api.get('/api/admin/conflicts?status=resolved');
  assert.equal(done.body.length, 2);
  assert.ok(done.body.every((c) => c.resolution && c.resolvedAt));
});

test('媒体上传幂等：同一 mediaId 重放不产生重复', async () => {
  const bytes = Buffer.from([1, 2, 3, 4, 5]);
  const upload = () => fetch(`${base}/api/media/m-1?kind=photo&actorId=u-zhang`, {
    method: 'POST', headers: { 'content-type': 'image/png' }, body: bytes,
  }).then(async (r) => ({ status: r.status, body: await r.json() }));
  const r1 = await upload();
  assert.equal(r1.status, 200);
  assert.equal(r1.body.size, 5);
  const r2 = await upload();
  assert.equal(r2.status, 200);
  const back = await fetch(`${base}/api/media/m-1`);
  assert.equal(back.status, 200);
  assert.deepEqual(Buffer.from(await back.arrayBuffer()), bytes);
});

test('心跳与站长汇总：待同步数/冲突数/历史提交可查', async () => {
  await api.post('/api/heartbeat', {
    deviceId: 'dev-zhang', actorId: 'u-zhang', actorName: '张队', pending: 3, conflicts: 1,
  });
  await api.post('/api/heartbeat', {
    deviceId: 'dev-li', actorId: 'u-li', actorName: '李队', pending: 0, conflicts: 0,
  });
  const { body: stats } = await api.get('/api/admin/stats');
  assert.equal(stats.pendingTotal, 3);
  assert.equal(stats.members.length, 2);
  const zhang = stats.members.find((m) => m.actorId === 'u-zhang');
  assert.equal(zhang.pending, 3);

  const { body: revisions } = await api.get('/api/admin/revisions');
  assert.ok(revisions.length >= 5);
  const withName = revisions.find((r) => r.herbName && r.herbName.startsWith('金银花'));
  assert.ok(withName);
  assert.ok(withName.actorName);
});

test('pull 返回药材当前态与全部冲突留痕', async () => {
  const { body } = await api.get('/api/sync/pull?cursor=0');
  assert.equal(body.herbs.length, 1);
  assert.equal(body.herbs[0].currentRev >= 5, true);
  assert.equal(body.conflicts.length, 2);
  assert.ok(body.serverTime);
});

after(() => server.close());
