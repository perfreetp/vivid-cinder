import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  freshContext, login, goOffline, goOnline, createRecord, waitForSynced,
  serverHerbs, serverHistory, USERS,
} from './helpers.js';

test.describe.configure({ mode: 'serial' });

const API = 'http://localhost:4000';
let browser;

test.beforeAll(async ({ browser: b }) => { browser = b; });

test('1. 离线录入：无信号照常保存并标明待同步，恢复网络后自动上传，服务端生成稳定编号', async () => {
  const { context, page } = await freshContext(browser);
  await login(page, '张队');

  await goOffline(page, context);
  await createRecord(page, { name: '离线金银花', family: '忍冬科', genus: '忍冬属', habitat: '山坡灌丛', part: '花蕾' });
  // 详情页明确标注待同步与本地/云端版本
  await expect(page.getByText(/待同步（本地 v1 \/ 云端 v0）/)).toBeVisible();
  await page.goto('/#/');
  await expect(page.getByTestId(/pending-/)).toBeVisible();
  // 离线期间服务端没有任何数据
  expect((await serverHerbs()).length).toBe(0);

  await goOnline(page, context);
  await waitForSynced(page, '离线金银花');
  await expect(page.getByText(/已同步 · v1/)).toBeVisible();

  const herbs = await serverHerbs();
  expect(herbs.length).toBe(1);
  expect(herbs[0].name).toBe('离线金银花');
  expect(herbs[0].herb_uid).toMatch(/^[0-9a-f-]{36}$/); // 稳定编号 UUID
  await context.close();
});

test('2. 队列顺序、失败原因与手动重试：坏请求显示原因，修复后重试成功', async () => {
  const { context, page } = await freshContext(browser);
  await login(page, '李队');

  // 第一次推送返回 400，验证失败原因展示；之后放行（先于录入注册，避免竞态）
  let failedOnce = false;
  await page.route('**/api/sync/push', async (route) => {
    if (!failedOnce) {
      failedOnce = true;
      await route.fulfill({ status: 400, contentType: 'application/json',
        body: JSON.stringify({ error: 'BAD_OP', message: 'opId/type/herbUid/actorId 必填' }) });
    } else {
      await route.continue();
    }
  });

  await createRecord(page, { name: '重试测试药材', part: '全草' });
  await page.goto('/#/');
  await expect(page.getByText('上传失败').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/失败原因：请求被拒绝/)).toBeVisible();

  await page.getByRole('button', { name: '重试本条' }).click();
  await waitForSynced(page, '重试测试药材');
  expect((await serverHerbs()).length).toBe(1);
  await context.close();
});

test('3. 重放幂等：客户端超时重试同一 opId，服务端不产生重复记录/重复修订', async () => {
  const { context, page } = await freshContext(browser);
  await login(page, '张队');

  // 先断网录入，确保请求停在发件箱，避免路由注册与即时同步的竞态
  await goOffline(page, context);
  await createRecord(page, { name: '幂等药材', family: '菊科' });

  // 模拟网关超时：第一次请求被服务端正常处理，但页面只收到 500；
  // 引擎退避后用同一个 opId 重试，服务端幂等层返回首次结果，不产生重复
  let swallowed = false;
  await page.route('**/api/sync/push', async (route) => {
    if (!swallowed) {
      swallowed = true;
      // 脱离页面路由直连服务端（页面走 5273 代理，Node 直连 4000），落库一次但页面只见 500
      const req = route.request();
      const direct = await fetch(req.url().replace(':5273', ':4000'), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-device-id': req.headers()['x-device-id'] || 'dbg' },
        body: req.postData(),
      });
      await route.fulfill({ status: 500, contentType: 'application/json',
        body: JSON.stringify({ error: 'SERVER_ERROR', message: '模拟网关超时' }) });
    } else {
      await route.continue();
    }
  });

  await goOnline(page, context);
  await waitForSynced(page, '幂等药材');

  const herbs = await serverHerbs();
  expect(herbs.length).toBe(1);
  const hist = await serverHistory(herbs[0].herb_uid);
  expect(hist.revisions.length).toBe(1); // 重放没有新增修订
  expect(hist.revisions[0].changes.name.to).toBe('幂等药材');
  await context.close();
});

test('4. 双队员同株冲突：逐条字段新旧值，手工合并并记录裁决人与时间', async () => {
  const { context: ctxA, page: pageA } = await freshContext(browser);
  await login(pageA, '张队');
  await createRecord(pageA, { name: '同株黄芩', habitat: '向阳草地', part: '根' });
  await waitForSynced(pageA, '同株黄芩');
  const herbs = await serverHerbs();
  const herbUid = herbs[0].herb_uid;

  // 第二个 context 不重置服务端
  const ctxB = await browser.newContext();
  const pageB = await ctxB.newPage();
  await pageB.goto('/');
  await login(pageB, '李队');
  await expect(pageB.getByText('同株黄芩')).toBeVisible({ timeout: 15_000 }); // 拉取到队友记录

  await Promise.all([goOffline(pageA, ctxA), goOffline(pageB, ctxB)]);

  // 张队离线改名称与生长环境
  await pageA.goto(`/#/herbs/${herbUid}/edit`);
  await pageA.getByTestId('input-name').fill('黄芩（张定名）');
  await pageA.getByTestId('input-habitat').fill('海拔 1200m 山顶草地');
  await pageA.getByTestId('save-record').click();

  // 李队离线改名称与采摘部位
  await pageB.goto(`/#/herbs/${herbUid}/edit`);
  await pageB.getByTestId('input-name').fill('土金茶根');
  await pageB.getByTestId('input-part').fill('根与根茎');
  await pageB.getByTestId('save-record').click();

  await goOnline(pageA, ctxA); // 张队先同步成功
  await pageA.goto(`/#/herbs/${herbUid}`);
  await expect(pageA.getByText(/已同步/).first()).toBeVisible({ timeout: 15_000 });
  await waitForSynced(pageA, '黄芩（张定名）');

  await goOnline(pageB, ctxB); // 李队后同步 → 冲突
  await pageB.goto(`/#/herbs/${herbUid}`);
  await expect(pageB.getByText('有冲突待裁决').first()).toBeVisible({ timeout: 15_000 });
  await pageB.goto('/#/conflicts');

  const card = pageB.getByTestId(/conflict-/).first();
  await expect(card).toBeVisible();
  // 冲突表逐条列出：共同旧值 / 本机新值 / 云端新值
  await expect(card.getByRole('table').getByText('药材名称')).toBeVisible();
  await expect(card.getByText('同株黄芩')).toBeVisible();       // base
  await expect(card.getByText('土金茶根')).toBeVisible();       // local
  await expect(card.getByText('黄芩（张定名）')).toBeVisible(); // remote
  await expect(card.getByText(/云端由 张队/)).toBeVisible();

  // 手工合并
  await card.getByTestId('decide-manual').click();
  await card.getByTestId('manual-name').fill('黄芩（合并定名）');
  await card.getByTestId('submit-resolution').click();

  // 裁决成功：待裁决计数归零，记录进入「裁决留痕」分组，含裁决人与裁决方式
  await expect(pageB.getByRole('button', { name: /待裁决（0）/ })).toBeVisible({ timeout: 10_000 });
  await pageB.getByRole('button', { name: /裁决留痕/ }).click();
  await expect(pageB.getByText(/李队 裁决（手工合并）/)).toBeVisible({ timeout: 10_000 });

  // 服务端留痕：裁决人、裁决时间；自动合并字段各取所长
  const hist = await serverHistory(herbUid);
  const finalHerb = hist.herb;
  expect(finalHerb.name).toBe('黄芩（合并定名）');
  expect(finalHerb.habitat).toBe('海拔 1200m 山顶草地'); // 张队独改，自动合并
  expect(finalHerb.part).toBe('根与根茎');               // 李队独改，自动合并
  const last = hist.revisions.at(-1);
  expect(last.resolvedConflictId).toBeTruthy();
  expect(last.actorId).toBe(USERS.li.actorId);

  const conflictsResp = await (await fetch(`http://127.0.0.1:4000/api/admin/conflicts?status=resolved`)).json();
  expect(conflictsResp[0].resolution.arbiterName).toBe('李队');
  expect(conflictsResp[0].resolvedAt).toBeTruthy();

  // 本机记录清除待同步并带裁决版本链
  await pageB.goto(`/#/herbs/${herbUid}`);
  await expect(pageB.getByText(/已同步/).first()).toBeVisible();
  await expect(pageB.getByText('本地 v').first()).toBeVisible();

  await ctxA.close();
  await ctxB.close();
});

test('5. 本机版本链可按时间回退，回退生成新版本并继续同步', async () => {
  const { context, page } = await freshContext(browser);
  await login(page, '张队');
  await createRecord(page, { name: '版本药材', part: '叶' });
  await waitForSynced(page, '版本药材');
  const herbUid = (await serverHerbs())[0].herb_uid;

  for (const part of ['茎', '根']) {
    await page.goto(`/#/herbs/${herbUid}/edit`);
    await page.getByTestId('input-part').fill(part);
    await page.getByTestId('save-record').click();
    await page.waitForTimeout(300);
  }
  await page.goto(`/#/herbs/${herbUid}`);
  await expect(page.getByTestId('rev-1')).toBeVisible();
  await expect(page.getByTestId('rev-2')).toBeVisible();
  await expect(page.getByTestId('rev-3')).toBeVisible();

  page.once('dialog', (d) => d.accept());
  await page.getByTestId('rollback-1').click();
  await expect(page.getByTestId('rev-4')).toBeVisible({ timeout: 10_000 });

  // 顶栏待同步消失，且服务端 part 真正回到 v1 的「叶」、修订数为 4
  await expect(page.locator('.topbar').getByText(/待同步/)).toHaveCount(0, { timeout: 20_000 });
  await expect.poll(
    async () => (await serverHistory(herbUid)).herb.part,
    { timeout: 15_000, intervals: [300, 500, 1000] }
  ).toBe('叶');
  const hist = await serverHistory(herbUid);
  expect(hist.herb.part).toBe('叶'); // 回到了 v1 的采摘部位
  expect(hist.revisions.length).toBe(4);
  await context.close();
});

test('6. 照片媒体离线保存、联网上传，服务端可取回且 mediaId 幂等', async () => {
  const { context, page } = await freshContext(browser);
  await login(page, '李队');

  // 1x1 PNG
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const file = join(tmpdir(), `herb-sample-${process.pid}.png`);
  writeFileSync(file, png);

  await goOffline(page, context);
  await page.getByTestId('new-record').click();
  await page.getByTestId('input-name').fill('带图药材');
  await page.locator('input[type=file]').setInputFiles(file);
  await expect(page.locator('img.thumb')).toBeVisible();
  await page.getByTestId('save-record').click();
  await expect(page.getByText(/待同步/)).toBeVisible();

  await goOnline(page, context);
  await waitForSynced(page, '带图药材');

  const herbs = await serverHerbs();
  const mediaId = herbs[0].photo_media_id;
  expect(mediaId).toBeTruthy();
  const r = await fetch(`${API}/api/media/${mediaId}`);
  expect(r.status).toBe(200);
  expect((await r.arrayBuffer()).byteLength).toBe(png.length);
  await context.close();
});

test('7. 站长台：队员待同步数、冲突条目、历史提交与字段级明细', async () => {
  const { context: ctxA, page: pageA } = await freshContext(browser);
  await login(pageA, '张队');
  await createRecord(pageA, { name: '站长可见药材', family: '唇形科' });
  await waitForSynced(pageA, '站长可见药材');
  // 等一次心跳落库，确保站长台能看到张队这一行
  await expect.poll(
    async () => (await (await fetch('http://127.0.0.1:4000/api/admin/stats')).json()).members.length,
    { timeout: 20_000, intervals: [500, 1000] }
  ).toBeGreaterThan(0);

  // 断网录入一条待同步
  await goOffline(pageA, ctxA);
  await pageA.goto('/#/');
  await createRecord(pageA, { name: '野外未上传药材' });
  await pageA.goto('/#/');
  await expect(pageA.getByTestId(/pending-/)).toBeVisible();

  // 恢复网络：push 与媒体暂时拦截（模拟同步服务端不可达），心跳接口保持放行，
  // 从而稳定制造「队员在线、心跳上报有 1 条积压」的场景
  await pageA.route('**/api/sync/push', (route) => route.abort('failed'));
  await pageA.route('**/api/media/**', (route) => route.abort('failed'));
  await goOnline(pageA, ctxA);
  // 推送被拦截后引擎会把操作留在发件箱；主动补发心跳直到服务端确认 pending=1
  await expect.poll(
    async () => {
      await pageA.evaluate(() => window.dispatchEvent(new Event('online')));
      await new Promise((r) => setTimeout(r, 600));
      const stats = await (await fetch('http://127.0.0.1:4000/api/admin/stats')).json();
      return stats.members.find((m) => m.actorId === 'u-zhang')?.pending ?? -1;
    },
    { timeout: 30_000, intervals: [1000] }
  ).toBe(1);

  const ctxAdmin = await browser.newContext();
  const pageAdmin = await ctxAdmin.newPage();
  await pageAdmin.goto('/');
  await login(pageAdmin, '王站长');
  await pageAdmin.goto('/#/admin');

  const zhangRow = pageAdmin.getByTestId('member-u-zhang');
  await expect(zhangRow).toBeVisible({ timeout: 15_000 });
  // 页面 stats 可能是稍早快照，轮询该行直到反映服务端的 pending=1
  await expect(zhangRow.locator('td').nth(2)).toContainText('1', { timeout: 20_000 });
  await expect(pageAdmin.getByText('历史提交总数')).toBeVisible();

  // 历史提交里能看到谁改了哪些字段
  await expect(pageAdmin.getByTestId(/rev-row-/).first()).toBeVisible();
  await pageAdmin.getByRole('button', { name: '明细' }).first().click();
  const drawer = pageAdmin.getByTestId('history-drawer');
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText(/唇形科/)).toBeVisible();
  await expect(drawer.getByText('张队')).toBeVisible();
  await drawer.getByRole('button', { name: '关闭' }).click();

  // 解除拦截后自动同步，站长台刷新看到待同步归零
  await pageA.unroute('**/api/sync/push');
  await pageA.unroute('**/api/media/**');
  await waitForSynced(pageA, '野外未上传药材');
  await pageAdmin.getByRole('button', { name: '刷新' }).click();
  await expect(zhangRow.locator('td').nth(2)).toContainText('0', { timeout: 15_000 });

  await ctxA.close();
  await ctxAdmin.close();
});
