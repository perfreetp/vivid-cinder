// 生成关键界面截图到 /screenshots，供视觉验收：node web/scripts/shot.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(ROOT, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });

const BASE = process.argv[2] || 'http://127.0.0.1:8791';
const CHROME = process.env.CHROME_BIN || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9334;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'moceshu-shot-'));

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${userData}`,
  '--window-size=1440,1000', 'about:blank',
], { stdio: 'ignore' });

class CDP {
  constructor(url) { this.ws = new WebSocket(url); this.id = 0; this.pending = new Map();
    this.ws.addEventListener('message', (e) => { const m = JSON.parse(e.data);
      if (m.id && this.pending.has(m.id)) { const p = this.pending.get(m.id); this.pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); } }); }
  open() { return new Promise((res, rej) => { this.ws.addEventListener('open', res, { once: true }); this.ws.addEventListener('error', rej, { once: true }); }); }
  send(method, params = {}) { const id = ++this.id; return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify({ id, method, params })); }); }
  close() { try { this.ws.close(); } catch { /* noop */ } }
}

async function main() {
  for (let i = 0; i < 40; i++) { try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await sleep(500); } }
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const cdp = new CDP(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await cdp.open();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

  const evalJs = async (expr) => {
    const r = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  };
  const waitFor = async (expr, label, timeout = 20000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { if (await evalJs(expr)) return; } catch { /* retry */ } await sleep(400); }
    throw new Error('等待超时：' + label);
  };
  const shot = async (name, fullPage = false) => {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: fullPage });
    const file = path.join(OUT, name);
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
    console.log('shot', name, (fs.statSync(file).size / 1024).toFixed(0) + 'KB');
  };

  try {
    // 1. 采编工作台 P1
    await cdp.send('Page.navigate', { url: BASE + '/#/editor' });
    await waitFor(`document.querySelectorAll('.page-item').length === 10`, 'editor');
    await sleep(2500);
    await shot('01-editor-p1.png');

    // 2. 校验页 P5（越界工艺图 + 批注）
    await evalJs(`location.hash='#/check'`);
    await waitFor(`document.querySelectorAll('.page-chip').length === 10`, 'check');
    await sleep(800);
    await evalJs(`[...document.querySelectorAll('.page-chip')].find(b=>b.textContent.includes('P5'))?.click()`);
    await sleep(1800);
    await shot('02-check-p5.png');

    // 3. 同步中心冲突态（触发演练）
    await evalJs(`location.hash='#/sync'`);
    await waitFor(`[...document.querySelectorAll('button')].some(b=>b.textContent.includes('一键演练'))`, 'sync');
    await sleep(800);
    await evalJs(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('一键演练'))?.click()`);
    await waitFor(`document.querySelectorAll('.conflict-card').length === 1`, 'conflict', 30000);
    await sleep(1200);
    await shot('03-sync-conflict.png', true);

    // 4. 定稿导出
    await evalJs(`location.hash='#/export'`);
    await waitFor(`[...document.querySelectorAll('button')].some(b=>b.textContent.includes('导出 改动清单'))`, 'export');
    await sleep(1200);
    await shot('04-export.png', true);

    console.log('截图完成 →', OUT);
  } finally {
    cdp.close();
    try { chrome.kill(); } catch { /* noop */ }
  }
}
main().catch((e) => { console.error(e); try { chrome.kill(); } catch { /* noop */ } process.exit(1); });
