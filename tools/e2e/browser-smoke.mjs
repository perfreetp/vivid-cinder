/**
 * 浏览器端到端冒烟（puppeteer-core + 系统 Chrome）。
 * 用法：node browser-smoke.mjs [baseUrl]
 * 覆盖自定义虚拟网格的全部关键交互，并截图到 ./shots。
 */
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const BASE = process.env.YYB_BASE || process.argv[2] || 'http://127.0.0.1:3217';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

let pass = 0, fail = 0;
const checks = [];
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}  ${extra}`); checks.push({ name, extra }); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shot(page, name) {
  await page.screenshot({ path: path.join(SHOTS, name), fullPage: false });
  console.log(`  shot  ${name}`);
}
async function clickButtonByText(page, text, root = 'body') {
  const handles = await page.$$(`${root} button`);
  for (const h of handles) {
    const t = (await h.evaluate((el) => el.textContent || '')).replace(/\s+/g, '');
    if (t.includes(text.replace(/\s+/g, ''))) { await h.click(); return true; }
  }
  return false;
}
async function waitForText(page, selector, text, timeout = 15000) {
  await page.waitForFunction(
    ({ selector, text }) => {
      const el = document.querySelector(selector);
      return el && (el.textContent || '').includes(text);
    },
    { timeout },
    { selector, text }
  );
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1600,1000']
});
const page = await browser.newPage();
await page.setViewport({ width: 1366, height: 900 });

async function dblclickAt(x, y) {
  await page.mouse.click(x, y);
  await sleep(70);
  await page.mouse.click(x, y); // 两次快速点击由浏览器合成 dblclick
}

const consoleErrors = [];
const pageErrors = [];
page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 300)); });
page.on('pageerror', (err) => pageErrors.push(String(err).slice(0, 500)));

try {
  console.log('1) 登录页与演示账号');
  await page.goto(BASE + '/#/login', { waitUntil: 'networkidle2' });
  await page.waitForSelector('.login-card', { timeout: 10000 });
  await shot(page, '01-login.png');
  check('登录页标题渲染', await page.$eval('.login-title', (el) => el.textContent.includes('校样组登录')));

  await page.click('.da-btn:nth-child(1)'); // proof01 林砚
  await page.click('.login-card form .el-button--primary');
  await page.waitForSelector('.workbench', { timeout: 15000 });
  await page.waitForSelector('.grid-scroll .grid-row', { timeout: 20000 });
  await sleep(800);
  check('进入工作台且虚拟行已渲染', (await page.$$('.grid-scroll .grid-row')).length >= 8);
  const hint = await page.$eval('.grid-card-head .gch-hint', (el) => el.textContent);
  check('清单行数为 proof01 的 8,063 行', hint.includes('8,063'), hint.slice(0, 80));
  await shot(page, '02-workbench.png');

  console.log('2) 冻结列与横向滚动');
  const stickyLeft = await page.$eval('.grid-header .h-cell.frozen-left', (el) => getComputedStyle(el).position);
  const stickyRight = await page.$eval('.grid-scroll .cell.frozen-right', (el) => getComputedStyle(el).position);
  check('左冻结列表头 position=sticky', stickyLeft === 'sticky', stickyLeft);
  check('右冻结状态列 position=sticky', stickyRight === 'sticky', stickyRight);

  await page.evaluate(() => { document.querySelector('.grid-scroll').scrollLeft = 420; });
  await sleep(400);
  const geom = await page.evaluate(() => {
    const scEl = document.querySelector('.grid-scroll');
    const sc = scEl.getBoundingClientRect();
    const name = document.querySelector('.grid-row .cell.cell-name').getBoundingClientRect();
    const status = document.querySelector('.grid-row .cell.cell-status').getBoundingClientRect();
    return {
      scLeft: sc.left, scRight: sc.right,
      sbW: scEl.offsetWidth - scEl.clientWidth,
      scrollLeft: scEl.scrollLeft,
      nameLeft: name.left, statusRight: status.right
    };
  });
  check('横向确实发生滚动（scrollLeft>100）', geom.scrollLeft > 100, JSON.stringify(geom));
  check('横滚后条目名仍冻结在左侧（偏移 56px 序号列）', Math.abs(geom.nameLeft - (geom.scLeft + 56)) < 3, JSON.stringify(geom));
  check('横滚后修订状态仍冻结在右侧（避开纵向滚动条）', Math.abs(geom.statusRight - (geom.scRight - geom.sbW)) < 4, JSON.stringify(geom));
  await shot(page, '03-hscroll-frozen.png');
  await page.evaluate(() => { const sc = document.querySelector('.grid-scroll'); sc.scrollLeft = 0; sc.scrollTop = 999999; });
  await sleep(500);
  const bottomInfo = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.grid-row .cell.cell-index')];
    const last = rows[rows.length - 1];
    return { rendered: document.querySelectorAll('.grid-row').length, lastIndex: last?.textContent };
  });
  check('滚动到底部虚拟渲染正常且序号接近 8063', bottomInfo.rendered >= 8 && Number(bottomInfo.lastIndex) > 7900, JSON.stringify(bottomInfo));
  await page.evaluate(() => { document.querySelector('.grid-scroll').scrollTop = 0; });
  await sleep(400);

  console.log('3) 双击编辑单元格 → 本地暂存计数');
  // Puppeteer 合成的两次 click 不会被 Chrome 计为 dblclick，直接派发标准 dblclick 事件
  await page.evaluate(() => {
    const el = document.querySelector('.grid-row .cell[data-col-key="fontSize"]');
    el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window }));
  });
  await page.waitForSelector('.cell-editor', { timeout: 5000 });
  await page.waitForFunction(() => document.querySelector('.cell-editor')?.matches('input'));
  await page.keyboard.type('17.5'); // 种子字号池最大 12，此值必然与基准不同且合法
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.staging-bar .st-count')?.textContent === '1', { timeout: 8000 });
  check('编辑后暂存行数=1', true);
  check('出现琥珀色已暂存单元格', (await page.$$('.grid-row .cell.cell-staged')).length >= 1);
  await shot(page, '04-edit-staged.png');

  console.log('4) 鼠标框选多行 → 批量改栏数');
  const colsCells = await page.$$('.grid-row .cell[data-col-key="cols"]');
  check('框选目标单元格存在', colsCells.length >= 6, `count=${colsCells.length}`);
  const b1 = await colsCells[2].boundingBox();
  const b2 = await colsCells[5].boundingBox();
  await page.mouse.move(b1.x + b1.width / 2, b1.y + b1.height / 2);
  await page.mouse.down();
  await page.mouse.move(b1.x + b1.width / 2 + 4, b1.y + b1.height / 2, { steps: 3 });
  await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2, { steps: 10 });
  await page.mouse.up();
  await page.waitForSelector('.batch-bar', { visible: true, timeout: 5000 });
  const rangeText = await page.$eval('.batch-bar .bb-range', (el) => el.textContent.replace(/\s+/g, ''));
  check('浮动批量工具条显示框选 4 行', rangeText.includes('4行'), rangeText);
  const bbBtns = await page.$$('.batch-bar .bb-btn');
  await bbBtns[1].click(); // 批量改栏数
  await page.waitForSelector('.batch-panel', { visible: true, timeout: 5000 });
  // 精确选中批量“数值输入框”（面板内第一个 input 属于 el-select，不能用）
  const batchInput = await page.waitForSelector('.batch-panel .el-input__inner', { visible: true });
  await batchInput.click();
  await page.keyboard.type('6'); // 栏数上限 6，种子栏数池不含 6，四行必然都产生暂存
  const typedVal = await page.$eval('.batch-panel .el-input__inner', (el) => el.value);
  check('批量数值输入框接收到 6', typedVal === '6', `value=${typedVal}`);
  await page.click('.batch-panel .el-button--primary');
  await page.waitForFunction(() => Number(document.querySelector('.staging-bar .st-count')?.textContent || 0) >= 3, { timeout: 8000 });
  check('批量应用后暂存行数≥3（含编辑行）', Number(await page.$eval('.staging-bar .st-count', (el) => el.textContent)) >= 3);
  await shot(page, '05-batch-select.png');
  await page.click('.batch-bar .bb-close').catch(() => {});
  await sleep(200);

  console.log('5) Excel 整列粘贴：合法/越界/非数字逐行校验');
  const pasteCell = await page.$('.grid-row .cell[data-col-key="fontSize"]');
  const pasteBox = await pasteCell.boundingBox();
  await page.mouse.click(pasteBox.x + pasteBox.width / 2, pasteBox.y + pasteBox.height / 2);
  await sleep(150);
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', '16\n15\n999\nabc\n');
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await page.waitForSelector('.el-drawer', { visible: true, timeout: 8000 });
  await page.waitForFunction(() => document.querySelectorAll('.paste-error-item').length >= 2, { timeout: 8000 });
  const errItems = await page.$$eval('.paste-error-item', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 160)));
  const redCells = await page.$$('.grid-row .cell.cell-error');
  check('粘贴问题列表含 2 个错误行（999 越界 + abc 非数字）', errItems.length >= 2, JSON.stringify(errItems, null, 1));
  check('网格中至少 2 个单元格逐行标红', redCells.length >= 2, `red=${redCells.length}`);
  const reasons = errItems.join(' | ');
  check('错误原因包含“越界”和“有效数字”', reasons.includes('越界') && reasons.includes('有效数字'), reasons.slice(0, 400));
  await shot(page, '06-paste-errors.png');
  await page.click('.el-drawer__close-btn');
  await sleep(300);

  console.log('6) 模拟同事并发修改 → 提交 → 冲突裁决（首行保留、其余覆盖）');
  const stagedBefore = await page.$eval('.staging-bar .st-count', (el) => el.textContent);
  check('粘贴后暂存行数继续增加', Number(stagedBefore) >= 5, `staged=${stagedBefore}`);
  const concClicked = await clickButtonByText(page, '模拟同事并发修改');
  check('点击“模拟同事并发修改”', concClicked);
  await waitForText(page, '.el-message__content', '并发修改');
  await sleep(500);
  await shot(page, '07-concurrent-sim.png');

  await page.click('.staging-bar .el-button--primary'); // 确认提交（N 行）
  await page.waitForSelector('.el-message-box', { visible: true, timeout: 8000 });
  await shot(page, '08-submit-confirm.png');
  await page.click('.el-message-box__btns .el-button--primary');
  await page.waitForFunction(() => document.querySelectorAll('.conflict-card').length > 0, { timeout: 20000 });
  const conflictCount = await page.$$eval('.conflict-card', (els) => els.length);
  check('提交返回冲突并弹出裁决卡片（≥1 行）', conflictCount >= 1, `conflicts=${conflictCount}`);
  const conflictText = await page.$eval('.conflict-card', (el) => el.textContent.replace(/\s+/g, ' '));
  check('冲突卡片显示同事姓名与版本变化', conflictText.includes('v') && (conflictText.includes('修改')), conflictText.slice(0, 200));
  await shot(page, '09-conflict-dialog.png');

  // 第一张冲突卡选择“保留服务器版”，其余保持默认“覆盖”
  const keepRadio = await page.$('.conflict-card:first-child .el-radio:nth-child(2)');
  await keepRadio.click();
  await sleep(200);
  const resolvedCls = await page.$eval('.conflict-card:first-child', (el) => el.className);
  check('首张卡切换为 keep 裁决样式', resolvedCls.includes('cc-resolved-keep'), resolvedCls);
  const confirmResolve = await clickButtonByText(page, '按裁决结果统一提交', '.el-dialog');
  check('点击裁决提交按钮', confirmResolve);
  await page.waitForFunction(() => {
    const titles = [...document.querySelectorAll('.el-dialog__title')].map((el) => el.textContent || '');
    return titles.some((t) => t.includes('提交完成')) && !!document.querySelector('.el-descriptions');
  }, { timeout: 20000 });
  const resultText = await page.evaluate(() => {
    const dlg = document.querySelector('.el-dialog .el-descriptions')?.closest('.el-dialog');
    return (dlg || document.querySelector('.el-dialog')).textContent.replace(/\s+/g, ' ');
  });
  check('提交结果对话框显示成功与批次号', resultText.includes('提交完成') && resultText.includes('批次'), resultText.slice(0, 300));
  check('结果含保留服务器版行数（首行 keep）', /保留服务器版行数\s*1/.test(resultText), resultText.slice(0, 400));
  await shot(page, '10-submit-result.png');
  await clickButtonByText(page, '查看提交记录', '.el-dialog');
  await page.waitForSelector('.history-page .el-table__row', { timeout: 15000 });
  await sleep(800);
  check('跳转到提交记录页且审计表有行', (await page.$$('.history-page .el-table__row')).length >= 5);
  await shot(page, '11-history-proof.png');

  console.log('7) 退出并以主编登录 → 看板与终审');
  await page.click('.logout-btn');
  await page.waitForSelector('.el-message-box', { visible: true });
  await page.click('.el-message-box__btns .el-button--primary'); // 退出
  // 等待退出确认框及其遮罩淡出并移除，避免吞掉后续点击
  await page.waitForFunction(() => !document.querySelector('.el-message-box'), { timeout: 10000 });
  await page.waitForSelector('.login-card', { timeout: 10000 });
  await sleep(500); // 等遮罩过渡结束
  await page.click('.da-btn:nth-child(5)'); // chief 沈望舒
  await page.waitForFunction(
    () => document.querySelector('.login-card input[autocomplete="username"]')?.value === 'chief',
    { timeout: 5000 }
  );
  await page.click('.login-card form .el-button--primary');
  await page.waitForSelector('.dash-page', { timeout: 15000 });
  await page.waitForSelector('.dash-grid .stat-card', { timeout: 10000 });
  await sleep(1000);
  const statNums = await page.$$eval('.stat-card .sc-num', (els) => els.map((e) => e.textContent.trim()));
  check('主编看板统计卡渲染（总行数 31,880）', statNums.some((n) => n.replace(/,/g, '').includes('31880')), JSON.stringify(statNums));
  check('看板含 4 名校对员进度', (await page.$$('.proof-card')).length === 4);
  check('看板含 22 栏目进度表', (await page.$$('.panel .el-table__row')).length >= 20);
  await shot(page, '12-dashboard-top.png');
  await page.evaluate(() => document.querySelector('.dash-page')?.scrollTo(0, 500));
  await sleep(400);
  await shot(page, '13-dashboard-mid.png');

  // 终审最新批次（即刚提交的批次）
  const approveClicked = await clickButtonByText(page, '终审通过');
  check('主编点击待终审批次的“终审通过”', approveClicked);
  await page.waitForSelector('.el-message-box textarea', { visible: true, timeout: 8000 });
  await page.type('.el-message-box textarea', '浏览器端到端冒烟：汇总与冲突流程验证通过，同意终审。');
  await shot(page, '14-review-prompt.png');
  await page.click('.el-message-box__btns .el-button--primary');
  await waitForText(page, '.el-message__content', '已终审通过');
  await sleep(600);
  await shot(page, '15-reviewed.png');

  // 主编查看全量记录
  const navItems = await page.$$('.sidebar-nav .nav-item');
  for (const n of navItems) {
    const t = await n.evaluate((el) => el.textContent);
    if (t.includes('提交与修改记录')) { await n.click(); break; }
  }
  try {
    await page.waitForSelector('.history-page', { timeout: 10000 });
  } catch {
    await page.evaluate(() => { location.hash = '#/history'; });
    await page.waitForSelector('.history-page', { timeout: 10000 });
  }
  await sleep(1000);
  const chiefRows = await page.$$eval('.history-page .el-table__row', (els) => els.length);
  check('主编记录页展示全量审计（≥20 行）', chiefRows >= 20, `rows=${chiefRows}`);
  const actionTags = await page.$$eval('.history-page .action-tag', (els) => [...new Set(els.map((e) => e.textContent.trim()))]);
  check('审计动作类型丰富（含提交/冲突/并发/终审）', ['提交', '冲突覆盖', '同事并发修改', '主编终审通过'].every((a) => actionTags.some((t) => t.includes(a))), JSON.stringify(actionTags));
  await shot(page, '16-chief-history.png');

  console.log('\n================ 浏览器冒烟结果 ================');
  console.log(`PASS ${pass} / FAIL ${fail}`);
  console.log(`页面未捕获异常: ${pageErrors.length}；console.error: ${consoleErrors.length}`);
  if (pageErrors.length) console.log('PAGE ERRORS:\n' + pageErrors.join('\n'));
  if (consoleErrors.length) console.log('CONSOLE ERRORS:\n' + [...new Set(consoleErrors)].slice(0, 10).join('\n'));
  await browser.close();
  process.exit(fail || pageErrors.length ? 1 : 0);
} catch (e) {
  console.error('浏览器冒烟脚本异常：', e);
  await shot(page, '99-error.png').catch(() => {});
  await browser.close().catch(() => {});
  process.exit(2);
}
