import { expect } from '@playwright/test';

export const USERS = {
  zhang: { actorId: 'u-zhang', name: '张队' },
  li: { actorId: 'u-li', name: '李队' },
  wang: { actorId: 'u-wang', name: '王站长' },
};

/** 每个用例独立 context（IndexedDB / service worker 天然隔离），并重置服务端 */
export async function freshContext(browser) {
  await fetch('http://localhost:4000/api/admin/reset', { method: 'POST' });
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on('pageerror', (err) => console.log('[pageerror]', err.message));
  await page.goto('/');
  return { context, page };
}

export async function login(page, name) {
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await expect(page.getByText('我的野外记录')).toBeVisible();
}

/** 在 context 上建立持久 CDP 会话（缓存，导航不失效），用于真实翻转 navigator.onLine */
const cdpCache = new WeakMap();
async function cdpFor(context, page) {
  let cdp = cdpCache.get(context);
  if (!cdp) {
    cdp = await context.newCDPSession(page);
    cdpCache.set(context, cdp);
  }
  return cdp;
}

export async function goOffline(page, context) {
  // 用 CDP 让 navigator.onLine 真实变 false（仅 setOffline 不会改变该属性，引擎会误判在线）
  const cdp = await cdpFor(context, page);
  await cdp.send('Network.emulateNetworkConditions', {
    offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0,
  });
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(page.getByText('当前无信号')).toBeVisible();
}

export async function goOnline(page, context) {
  const cdp = await cdpFor(context, page);
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
  });
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText('当前无信号')).toHaveCount(0);
}

export async function createRecord(page, { name, family = '', genus = '', habitat = '', part = '' }) {
  await page.getByTestId('new-record').click();
  await page.getByTestId('input-name').fill(name);
  if (family) await page.getByTestId('input-family').fill(family);
  if (genus) await page.getByTestId('input-genus').fill(genus);
  if (habitat) await page.getByTestId('input-habitat').fill(habitat);
  if (part) await page.getByTestId('input-part').fill(part);
  await page.getByTestId('save-record').click();
  await expect(page).toHaveURL(/#\/herbs\//);
}

export async function waitForSynced(page, name) {
  await expect(page.getByText(name).first()).toBeVisible();
  // 顶栏的「待同步 N」消失即代表发件箱清空（任意页面通用）
  await expect(page.locator('.topbar').getByText(/待同步/)).toHaveCount(0, { timeout: 20_000 });
  // 再轮询服务端确认这条数据真正落库，避免「出队」与「提交完成」之间的窗口造成竞态
  await expect.poll(
    async () => (await serverHerbs()).some((h) => h.name === name),
    { timeout: 15_000, intervals: [300, 500, 1000] }
  ).toBe(true);
}

export async function serverHerbs() {
  const r = await fetch('http://localhost:4000/api/herbs');
  return r.json();
}

export async function serverHistory(herbUid) {
  const r = await fetch(`http://localhost:4000/api/herbs/${herbUid}/history`);
  return r.json();
}
