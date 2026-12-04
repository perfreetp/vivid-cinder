/**
 * 主编侧专项浏览器验证：登录 → 终审汇总看板 → 终审操作 → 全量记录 → 本地时间格式。
 * 用法：node chief-ui.mjs [baseUrl]
 */
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(__dirname, 'shots');
const BASE = process.env.YYB_BASE || process.argv[2] || 'http://127.0.0.1:3217';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}  ${extra}`); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (page, n) => { await page.screenshot({ path: path.join(SHOTS, n) }); console.log(`  shot  ${n}`); };

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-crash-reporter',
    '--disable-breakpad', '--no-first-run', '--disable-extensions', '--window-size=1440,1000']
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1000 });
const pageErrors = [];
const consoleErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 400)));
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)); });

try {
  console.log('1) 主编登录');
  await page.goto(BASE + '/#/login', { waitUntil: 'networkidle2' });
  await page.waitForSelector('.login-card');
  await page.click('.da-btn:nth-child(5)');
  await page.waitForFunction(() => document.querySelector('.login-card input[autocomplete="username"]')?.value === 'chief');
  await page.click('.login-card form .el-button--primary');
  await page.waitForSelector('.dash-page', { timeout: 15000 });
  await page.waitForSelector('.dash-grid .stat-card');
  await sleep(1200);
  ok('进入主编终审看板', true);

  const statNums = await page.$$eval('.stat-card .sc-num', (els) => els.map((e) => e.textContent.trim()));
  ok('统计卡含总行数 31,880', statNums.some((n) => n.replace(/,/g, '').includes('31880')), JSON.stringify(statNums));
  ok('4 名校对员进度卡', (await page.$$('.proof-card')).length === 4);
  const sectionRows = await page.$$eval('.panel .el-table__row', (els) => els.length);
  ok('栏目/批次表格渲染≥20 行（22 栏目）', sectionRows >= 20, `rows=${sectionRows}`);
  const dailyBars = await page.$$('.daily-bar-col');
  ok('近 7 天活动柱状图 7 根', dailyBars.length === 7, `bars=${dailyBars.length}`);
  const pendingRows = await page.$$('.panel .el-table__row');
  ok('页面存在终审操作按钮', (await page.$$eval('button', (bs) => bs.some((b) => b.textContent.includes('终审通过')))));
  await shot(page, 'chief-01-dashboard.png');
  await page.evaluate(() => document.querySelector('.dash-page')?.scrollTo(0, 620));
  await sleep(500);
  await shot(page, 'chief-02-dashboard-mid.png');

  console.log('2) 终审第一个待审批次（通过 + 意见）');
  const beforePending = await page.$$eval('.panel .el-table__row', (els) => els.length);
  const btns = await page.$$('button');
  let approveBtn = null;
  for (const b of btns) {
    const t = (await b.evaluate((el) => el.textContent || '')).replace(/\s+/g, '');
    if (t.includes('终审通过')) { approveBtn = b; break; }
  }
  ok('找到“终审通过”按钮', !!approveBtn);
  await approveBtn.click();
  await page.waitForSelector('.el-message-box textarea', { visible: true, timeout: 8000 });
  await page.type('.el-message-box textarea', '主编专项验证：版面规格核对结果无误，同意终审通过。');
  await shot(page, 'chief-03-review-prompt.png');
  await page.click('.el-message-box__btns .el-button--primary');
  await page.waitForFunction(() => [...document.querySelectorAll('.el-message__content')].some((e) => e.textContent.includes('已终审通过')), { timeout: 10000 });
  await sleep(800);
  ok('终审通过成功提示出现', true);
  await shot(page, 'chief-04-after-review.png');

  console.log('3) 主编全量记录与本地时间');
  const navItems = await page.$$('.sidebar-nav .nav-item');
  for (const n of navItems) {
    const t = await n.evaluate((el) => el.textContent);
    if (t.includes('提交与修改记录')) { await n.click(); break; }
  }
  try {
    await page.waitForSelector('.history-page', { timeout: 10000 });
  } catch {
    // 偶发的点击时序问题：直接走 hash 路由兜底
    await page.evaluate(() => { location.hash = '#/history'; });
    await page.waitForSelector('.history-page', { timeout: 10000 });
  }
  await sleep(1200);
  const rowCount = await page.$$eval('.history-page .el-table__row', (els) => els.length);
  ok('记录页表格有数据行', rowCount >= 20, `rows=${rowCount}`);
  const domTags = await page.$$eval('.history-page .action-tag', (els) => [...new Set(els.map((e) => e.textContent.trim()))]);
  ok('记录页渲染动作标签且含刚完成的“主编终审通过”', domTags.some((t) => t.includes('主编终审通过')), JSON.stringify(domTags.slice(0, 12)));

  // 终审一个大批量会写入数百条终审记录、淹没表格首页，因此动作覆盖经接口大页核对
  const actionCoverage = await page.evaluate(async () => {
    const token = localStorage.getItem('yyb_token');
    const r = await fetch('/api/changes?pageSize=1000', { headers: { Authorization: 'Bearer ' + token } });
    const j = await r.json();
    return [...new Set(j.rows.map((c) => c.action))];
  });
  ok('审计动作类型齐全（submit/overwrite/keep/concurrent/chief_approve/chief_return）',
    ['submit', 'overwrite', 'keep', 'concurrent', 'chief_approve', 'chief_return'].every((a) => actionCoverage.includes(a)),
    JSON.stringify(actionCoverage));

  // 时间本地化校验：API 返回的 created_at_text 应等于浏览器按本地时区格式化的 created_at
  const timeCheck = await page.evaluate(async () => {
    const token = localStorage.getItem('yyb_token');
    const r = await fetch('/api/changes?pageSize=5', { headers: { Authorization: 'Bearer ' + token } });
    const j = await r.json();
    const p = (n) => String(n).padStart(2, '0');
    const localFmt = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
    const first = j.rows[0];
    return { text: first.created_at_text, expect: localFmt(first.created_at), ok: first.created_at_text === localFmt(first.created_at) };
  });
  ok('记录时间按本地时区格式化（非 UTC 偏移）', timeCheck.ok, JSON.stringify(timeCheck));
  await shot(page, 'chief-05-history.png');

  console.log('\n================ 主编专项结果 ================');
  console.log(`PASS ${pass} / FAIL ${fail}；pageerror=${pageErrors.length}；console.error=${consoleErrors.length}`);
  if (pageErrors.length) console.log('PAGEERRORS:\n' + pageErrors.join('\n'));
  if (consoleErrors.length) console.log('CONSOLE:\n' + [...new Set(consoleErrors)].slice(0, 8).join('\n'));
  await browser.close();
  process.exit(fail || pageErrors.length ? 1 : 0);
} catch (e) {
  console.error('主编专项脚本异常：', e);
  await shot(page, 'chief-99-error.png').catch(() => {});
  await browser.close().catch(() => {});
  process.exit(2);
}
