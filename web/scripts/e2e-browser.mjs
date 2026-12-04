// 无头 Chrome + CDP 端到端冒烟：node web/scripts/e2e-browser.mjs [baseUrl]
// 真实加载 web/dist（经 Node 服务托管），验证：
//  1) 四个路由无运行时异常、10 页与 SVG 版面渲染
//  2) 校验页红框统计与“去修改”跨路由跳转并选中图片块
//  3) 导出 Markdown 与自包含 HTML 真实落盘
//  4) 一键冲突演练 → 409 冲突卡 → 保留本地裁决 → 服务端版本正确
//  5) 模拟断网下录入纸张 → 队列待发 → 恢复在线 → 自动续传同步
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const BASE = process.argv[2] || 'http://127.0.0.1:8791';
const CHROME = process.env.CHROME_BIN || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DEBUG_PORT = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'moceshu-e2e-'));
const dlDir = fs.mkdtempSync(path.join(os.tmpdir(), 'moceshu-dl-'));
const userData = path.join(tmp, 'profile');

let pass = 0, fail = 0;
const pageErrors = [];
function ok(cond, msg) {
  if (cond) { pass++; console.log(`  PASS  ${msg}`); }
  else { fail++; console.error(`  FAIL  ${msg}`); }
}

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${userData}`,
  '--disable-features=Translate,OptimizationHints', 'about:blank',
], { stdio: 'ignore' });

async function getJson(url) {
  const r = await fetch(url);
  return r.json();
}

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.onEvent = null;
    this.ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) reject(new Error(JSON.stringify(m.error))); else resolve(m.result);
      } else if (m.method && this.onEvent) this.onEvent(m);
    });
  }
  open() { return new Promise((resolve, reject) => { this.ws.addEventListener('open', resolve, { once: true }); this.ws.addEventListener('error', reject, { once: true }); }); }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { try { this.ws.close(); } catch { /* noop */ } }
}

async function main() {
  // 等待调试端口
  let version;
  for (let i = 0; i < 40; i++) {
    try { version = await getJson(`http://127.0.0.1:${DEBUG_PORT}/json/version`); break; } catch { await sleep(500); }
  }
  if (!version) throw new Error('Chrome 远程调试端口未就绪');
  let list = await getJson(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
  let target = list.find((t) => t.type === 'page');
  const cdp = new CDP(target.webSocketDebuggerUrl);
  await cdp.open();
  cdp.onEvent = (m) => {
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      pageErrors.push('exception: ' + (d?.exception?.description || d?.text || JSON.stringify(d)));
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      pageErrors.push('console.error: ' + m.params.args.map((a) => a.description || a.value || '').join(' '));
    } else if (m.method === 'Log.entryAdded' && m.params.entry?.level === 'error') {
      const e = m.params.entry;
      if (!/favicon|net::ERR_|Failed to load resource/.test(e.text)) pageErrors.push('log: ' + e.text);
    }
  };
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await cdp.send('Log.enable');
  await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir, eventsEnabled: true });

  const evalJs = async (expr) => {
    const r = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('PAGE JS: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result?.value;
  };
  const waitFor = async (expr, label, timeout = 20000) => {
    const t0 = Date.now();
    let lastErr;
    while (Date.now() - t0 < timeout) {
      try { const v = await evalJs(expr); if (v) return v; } catch (e) { lastErr = e; }
      await sleep(450);
    }
    throw new Error(`等待超时：${label}${lastErr ? '（' + lastErr.message + '）' : ''}`);
  };
  const clickByText = async (selector, textPart) => evalJs(`(() => {
    const els = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const el = els.find(b => (b.innerText || b.textContent || '').includes(${JSON.stringify(textPart)}));
    if (!el) return false; el.click(); return true;
  })()`);
  const sleepMs = sleep;

  try {
    await cdp.send('Page.navigate', { url: BASE + '/' });
    await waitFor(`document.querySelectorAll('.nav-tab').length === 4`, '顶部 4 个导航');
    await waitFor(`document.querySelectorAll('.page-item').length === 10`, '左侧 10 个页序');
    await sleepMs(2500); // 等待 bootstrap 水合 / SW
    ok(pageErrors.length === 0, `首屏加载无页面异常（收集到 ${pageErrors.length} 条${pageErrors.length ? '：' + pageErrors.slice(0, 3).join(' | ') : ''}）`);

    // —— 工作台渲染 ——
    const svgCount = await evalJs(`document.querySelectorAll('.page-svg').length`);
    ok(svgCount >= 1, '采编工作台渲染 SVG 版面画布');
    const svgTexts = await evalJs(`[...document.querySelectorAll('.page-svg text')].map(t=>t.textContent).join('|')`);
    ok(svgTexts.includes('P1') && svgTexts.includes('裁切线'), `P1 画布含红框标签（${svgTexts.slice(0, 80)}…）`);
    const inspButtons = await evalJs(`[...document.querySelectorAll('.inspector .btn')].map(b=>b.innerText).join(' / ')`);
    ok(inspButtons.includes('记录开本改动并入队') && inspButtons.includes('记录纸张改动并入队'), '右栏含开本/纸张记录按钮');

    // —— 校验页 ——
    await evalJs(`location.hash = '#/check'`);
    await waitFor(`document.querySelectorAll('.page-chip').length === 10`, '校验页 10 个页码芯片');
    const stats = await evalJs(`[...document.querySelectorAll('.stat-card .num')].map(n=>n.textContent)`);
    ok(stats[0] === '10' && stats[1] === '5' && stats[2] === '5', `校验统计 10 页 / 红框块 5 / 涉红页码 5（实际 ${JSON.stringify(stats)}）`);
    await waitFor(`document.querySelectorAll('.issue-card').length === 5`, 'P1 列出 5 条校验问题（1 红 + 4 栏线）');
    const firstIssueGo = await clickByText('.issue-card .btn', '去采编工作台修改此块');
    ok(firstIssueGo, '点击问题卡“去修改”');
    await waitFor(`location.hash.includes('p=1') && location.hash.includes('b=img-cover')`, '跳转到工作台并带页码/块参数');
    await waitFor(`[...document.querySelectorAll('.insp-title')].some(t=>t.textContent.includes('图片替换'))`, '自动选中封面图片块并打开图片编辑器');
    const replaceBtn = await evalJs(`[...document.querySelectorAll('.inspector .btn')].some(b=>b.textContent.includes('选择新图片替换'))`);
    ok(replaceBtn, '图片替换按钮存在');

    // —— 导出 ——
    await evalJs(`location.hash = '#/export'`);
    await waitFor(`[...document.querySelectorAll('button')].some(b=>b.textContent.includes('导出 改动清单'))`, '导出页就绪');
    const mdClicked = await clickByText('button', '导出 改动清单');
    ok(mdClicked, '点击导出 Markdown 改动清单');
    let mdFile = null;
    for (let i = 0; i < 30; i++) { const f = fs.readdirSync(dlDir).find((x) => x.endsWith('.md')); if (f) { mdFile = path.join(dlDir, f); break; } await sleep(500); }
    ok(!!mdFile && fs.statSync(mdFile).size > 500, `Markdown 改动清单已下载（${mdFile ? fs.statSync(mdFile).size + 'B' : '未找到'}）`);
    if (mdFile) { const md = fs.readFileSync(mdFile, 'utf8'); ok(md.includes('改动清单') && md.includes('幂等键') && md.includes('周敏'), '清单内容含标题/幂等键/历史采编'); }

    const htmlClicked = await clickByText('button', '导出 版面预览_带批注');
    ok(htmlClicked, '点击导出带批注版面预览 HTML');
    let htmlFile = null;
    for (let i = 0; i < 60; i++) { const f = fs.readdirSync(dlDir).find((x) => x.endsWith('.html')); if (f) { htmlFile = path.join(dlDir, f); break; } await sleep(500); }
    ok(!!htmlFile && fs.statSync(htmlFile).size > 80000, `批注预览 HTML 已下载且自包含（${htmlFile ? (fs.statSync(htmlFile).size / 1024).toFixed(0) + 'KB' : '未找到'}）`);
    if (htmlFile) {
      const html = fs.readFileSync(htmlFile, 'utf8');
      ok(html.includes('岚山物候') && html.includes('issue-box') && html.includes('越出裁切线') && html.includes('300dpi'),
        '预览 HTML 含画册内容/红框/越界与 DPI 标注');
    }

    // —— 冲突演练 + 裁决 ——
    await evalJs(`location.hash = '#/sync'`);
    await waitFor(`[...document.querySelectorAll('button')].some(b=>b.textContent.includes('一键演练'))`, '同步中心就绪');
    const drillOn = await evalJs(`document.querySelector('.switch input')?.checked === false`);
    ok(drillOn, '新浏览器配置默认非模拟断网');
    await clickByText('button', '一键演练');
    await waitFor(`document.querySelectorAll('.conflict-card').length === 1`, '演练触发 409 并弹出冲突卡', 30000);
    const conflictText = await evalJs(`document.querySelector('.conflict-card')?.innerText || ''`);
    ok(conflictText.includes('本地值') && conflictText.includes('线上值') && conflictText.includes('157g') && conflictText.includes('周敏'),
      `冲突卡逐字段摆出本地 157g 与线上（周敏）值`);
    const resolveClicked = await clickByText('.conflict-card .btn', '保留本地值并继续');
    ok(resolveClicked, '点击“保留本地值并继续”');
    await waitFor(`document.querySelectorAll('.conflict-card').length === 0`, '裁决后冲突卡消失并继续回放', 20000);
    await sleepMs(1500);
    const p4 = await evalJs(`(async()=>{ const b=await (await fetch('/api/bootstrap')).json(); const s=b.fieldStates.find(x=>x.pageNo===4&&x.field==='paper'); return {version:s.version, label:s.value?.label, by:s.author}; })()`);
    ok(p4 && p4.version >= 3 && String(p4.label).includes('157'), `裁决保留本地已落库 P4 paper v${p4?.version}=${p4?.label} by=${p4?.by}`);

    // —— 离线录入 + 续传 ——
    const turnedOn = await evalJs(`(async()=>{ const input=document.querySelector('.switch input'); if(!input.checked) input.click(); await new Promise(r=>setTimeout(r,400)); return input.checked; })()`);
    ok(turnedOn === true, '点击“模拟断网”开关后勾选生效');
    await waitFor(`document.querySelector('.conn-pill')?.classList.contains('sim')`, '进入模拟断网状态');
    await evalJs(`location.hash = '#/editor'`);
    await waitFor(`document.querySelectorAll('.page-item').length === 10`, '断网下工作台仍可用本地缓存渲染');
    const setPaper = await evalJs(`(()=>{
      const lab=[...document.querySelectorAll('.field > label')].find(l=>l.textContent.includes('克重'));
      const input=lab.parentElement.querySelector('input');
      const setter=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;
      setter.call(input,'128'); input.dispatchEvent(new Event('input',{bubbles:true}));
      return input.value;
    })()`);
    ok(setPaper === '128', '纸张克重输入框已改为 128');
    const savedOffline = await clickByText('button', '记录纸张改动并入队');
    ok(savedOffline, '点击记录纸张改动（离线入 IndexedDB 队列）');
    await sleepMs(1200);
    await evalJs(`location.hash = '#/sync'`);
    await waitFor(`document.body.innerText.includes('128g')`, '队列/摘要中出现 128g 离线改动');
    const queuedBadge = await evalJs(`[...document.querySelectorAll('.queue-table tbody tr .badge')].some(b=>b.textContent.includes('待发'))`);
    ok(queuedBadge, '断网期间条目保持“待发”');

    // 恢复网络
    const turnedOff = await evalJs(`(async()=>{ const input=document.querySelector('.switch input'); if(input.checked) input.click(); await new Promise(r=>setTimeout(r,400)); return input.checked; })()`);
    ok(turnedOff === false, '关闭“模拟断网”开关');
    await waitFor(`![...document.querySelectorAll('.queue-table tbody tr .badge')].some(b=>b.textContent.includes('待发')||b.textContent.includes('失败'))`, '恢复在线后队列回放完成（无待发/失败）', 25000);
    await sleepMs(1500);
    const p1 = await evalJs(`(async()=>{ const b=await (await fetch('/api/bootstrap')).json(); const s=b.fieldStates.find(x=>x.pageNo===1&&x.field==='paper'); return {version:s.version, label:s.value?.label}; })()`);
    ok(p1 && p1.version === 1 && String(p1.label).includes('128'), `离线录入经续传同步落库 P1 paper v1=${p1?.version} label=${p1?.label}`);

    await sleepMs(1500);
    const realErrors = pageErrors.filter((e) => !/Failed to load resource|favicon/i.test(e));
    ok(realErrors.length === 0, `整个 E2E 过程无未处理页面异常（${realErrors.length}${realErrors.length ? '：' + realErrors.slice(0, 3).join(' | ') : ''}）`);
  } catch (e) {
    fail++;
    console.error('  E2E 流程异常：', e.message);
    console.error('  已收集页面错误：', pageErrors.slice(0, 5).join('\n    '));
  } finally {
    cdp.close();
    try { chrome.kill(); } catch { /* noop */ }
    console.log(`\n无头浏览器 E2E：${pass} 通过，${fail} 失败`);
    console.log(`下载目录：${dlDir}`);
    process.exit(fail ? 1 : 0);
  }
}

main().catch((e) => { console.error('E2E 启动失败：', e); try { chrome.kill(); } catch { /* noop */ } process.exit(1); });
