// 校验引擎单测：node web/scripts/verify-check.mjs
// 直接复用 server/seed-data.js 的版面定义与 src/lib/layoutCheck.js 纯函数。
import { PAGES, GRID, CATALOG } from '../../server/seed-data.js';
import { pxForMm } from '../../server/lib/png.js';
import { checkAllPages, checkPage } from '../src/lib/layoutCheck.js';

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; console.log(`  PASS  ${msg}`); }
  else { fail++; console.error(`  FAIL  ${msg}`); }
}

// 模拟 seed.js 的图片像素回填
const pages = PAGES.map((p) => {
  const blocks = p.blocks.map((b) => {
    if (b.type !== 'image' || !b.image) return b;
    const spec = b.image;
    let wPx, hPx;
    if (Array.isArray(spec.lowRes)) [wPx, hPx] = spec.lowRes;
    else { wPx = pxForMm(b.w, spec.dpi || 300); hPx = pxForMm(b.h, spec.dpi || 300); }
    return { ...b, image: { ...spec, widthPx: wPx, heightPx: hPx } };
  });
  return { ...p, trimWmM: CATALOG.defaultFormat.widthMm, trimHmM: CATALOG.defaultFormat.heightMm, bleedMm: 3, grid: GRID, blocks };
});

const { results, summary } = checkAllPages(pages, new Map());
const byPage = Object.fromEntries(results.map((r) => [r.pageNo, r]));

const typesOn = (pageNo, blockId) => {
  const r = byPage[pageNo];
  const issues = r.issues.filter((i) => i.blockId === blockId);
  return {
    red: issues.filter((i) => i.severity === 'red').map((i) => i.type),
    amber: issues.filter((i) => i.severity === 'amber').map((i) => i.type),
    all: issues,
  };
};

console.log('逐页校验结果：');
for (const r of results) {
  console.log(`  P${r.pageNo}: 红 ${r.redCount}（块 ${r.redBlockIds.join(',') || '—'}） 琥珀 ${r.amberCount} 栏对齐 ${r.alignedCount}/${r.alignments.length}`);
}

ok(byPage[5].issues.some((i) => i.blockId === 'img-craft' && i.type === 'overflow-bleed' && i.severity === 'red'),
  'P5 img-craft 超出出血位 → 红框 overflow-bleed');
ok(byPage[7].issues.some((i) => i.blockId === 'txt-p7-note' && i.type === 'overflow-trim' && i.severity === 'red'),
  'P7 txt-p7-note 越出裁切线 → 红框 overflow-trim');
ok(byPage[6].issues.some((i) => i.blockId === 'img-map' && i.type === 'low-dpi' && i.dpi <= 200),
  'P6 img-map 640×480 → 低分辨率红框（约156dpi）');
ok(byPage[10].issues.some((i) => i.blockId === 'img-back' && i.type === 'low-dpi'),
  'P10 img-back 1240×1754 → 低分辨率红框');
ok(byPage[1].issues.some((i) => i.blockId === 'img-cover' && i.type === 'overflow-trim'),
  'P1 满版封面越过裁切线（出血块）→ 红框提示');
ok(!byPage[3].issues.some((i) => i.blockId === 'img-story' && i.type === 'low-dpi'),
  'P3 img-story 按 300dpi 生成 → 不报低分辨率');
ok(byPage[4].issues.some((i) => i.blockId === 'img-product-a' && i.type === 'grid-misalign' && i.severity === 'amber'),
  'P4 img-product-a 边缘偏离栏线 4mm → 琥珀栏线偏差');
for (const id of ['txt-step-1', 'txt-step-2', 'txt-step-3']) {
  const a = byPage[9].alignments.find((x) => x.blockId === id);
  ok(a && a.aligned, `P9 ${id} 卡片四边对齐栏线`);
}
// 红框块集合精确匹配预期
const redSet = new Set(results.flatMap((r) => r.redIssues.map((i) => `${r.pageNo}:${i.blockId}`)));
const expectedRed = ['1:img-cover', '5:img-craft', '6:img-map', '6:img-map', '7:txt-p7-note', '10:img-back', '10:img-back'];
const redBlockSet = new Set(results.flatMap((r) => r.redBlockIds.map((id) => `${r.pageNo}:${id}`)));
ok([...redBlockSet].sort().join('|') === ['1:img-cover', '10:img-back', '5:img-craft', '6:img-map', '7:txt-p7-note'].sort().join('|'),
  `红框块集合 = 封面/工艺图/地图/警示注/封底（实际 ${[...redBlockSet].join(',')}）`);
ok(summary.pagesWithRed === 5, `涉及红框的页码数为 5（实际 ${summary.pagesWithRed}）`);

// 动态场景：用户把低清地图替换为 300dpi 大图后，低 DPI 问题应消失
const fieldsMap = new Map([['6::img:img-map', { value: { blockId: 'img-map', widthPx: 2000, heightPx: 1500, dpi: 305, url: '/uploads/ops/new.png' } }]]);
const after = checkPage(pages[5], fieldsMap);
ok(!after.issues.some((i) => i.blockId === 'img-map' && i.type === 'low-dpi'), '替换为 2000×1500 大图后 P6 低 DPI 红框消除');
ok(after.issues.some((i) => i.blockId === 'img-map' && i.type === 'grid-misalign'), '地图块栏线偏差仍在（几何未变）');

console.log(`\n校验引擎测试：${pass} 通过，${fail} 失败`);
process.exit(fail ? 1 : 0);
