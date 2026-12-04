// SSR 冒烟：预取真实接口数据后渲染整个 App，验证组件树无运行时异常
import React from 'react';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from '../client/src/App.jsx';

const base = process.env.API_BASE || 'http://localhost:4001';
const get = async (p) => (await fetch(base + p)).json();

async function main() {
  const meta = await get('/api/meta');
  const assignments = await get('/api/assignments');

  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(['meta'], meta);
  qc.setQueryData(['assignments'], assignments);

  let html;
  try {
    html = renderToString(
      <QueryClientProvider client={qc}>
        <App />
      </QueryClientProvider>,
    );
  } catch (err) {
    console.error('SSR 渲染抛出异常：', err);
    process.exit(1);
  }

  const mustContain = [
    '保护区巡护力量调度系统',
    '资源占用日历',
    '张巍', '皮卡·巡A01', '无人机·翼01',   // 三组资源行
    '东坡例行巡线', '林相航拍巡查',           // 种子安排
    '日常巡线', '应急核查', '设备维护',       // 三类任务图例
    '显示时区',
  ];
  const missing = mustContain.filter((s) => !html.includes(s));
  if (missing.length) {
    console.error('SSR 输出缺少关键内容：', missing);
    process.exit(1);
  }
  // 重复片段应已展开（东坡例行线周一三五，本视图至少出现多个“重复”标记）
  const repeatTags = (html.match(/重复/g) || []).length;
  if (repeatTags < 2) {
    console.error('重复展开标记不足，实际 ' + repeatTags);
    process.exit(1);
  }
  console.log(`ok - SSR 冒烟通过，渲染 ${html.length} 字符，重复标记 ${repeatTags} 处，关键内容全部存在`);
}

main();
