// 视图模型：合并 服务端字段状态 / 本地字段版本 / 待发队列，得到每页有效版面
// 优先级：未完成队列项（本地最新改动，含冲突中的本地值） > fields 存储 > 版面块默认值

export function fieldKeyOf(pageNo, field) {
  return `${pageNo}::${field}`;
}

/**
 * @param {Array} fields IDB fields 记录
 * @param {Array} queue  队列项
 * @returns {Map<string, any>} key -> 有效字段记录（含 value / item / conflict）
 */
export function buildFieldIndex(fields, queue) {
  const map = new Map();
  for (const f of fields) map.set(f.key, { ...f });
  for (const it of queue) {
    if (it.status === 'synced' || it.status === 'resolved-remote') continue;
    const key = fieldKeyOf(it.pageNo, it.field);
    const prev = map.get(key);
    map.set(key, {
      key,
      pageNo: it.pageNo,
      field: it.field,
      value: it.value,
      version: prev?.version ?? 0, // 已知线上基线版本
      rev: (prev?.rev ?? 0) + 1,
      origin: 'local-pending',
      item: it,
      conflict: it.status === 'conflict' ? it.conflict : null,
      status: it.status,
    });
  }
  return map;
}

/** 把原始页面对象增强为带有效字段值与批注列表的页面 */
export function effectivePage(page, fieldIndex) {
  const blocks = (page.blocks || []).map((b) => {
    if (b.type === 'image') {
      const fr = fieldIndex.get(fieldKeyOf(page.pageNo, `img:${b.id}`));
      if (fr) return { ...b, image: { ...(b.image || {}), ...(fr.value || {}) }, _field: fr };
      return b;
    }
    if (b.type === 'text') {
      const fr = fieldIndex.get(fieldKeyOf(page.pageNo, `txt:${b.id}`));
      if (fr) return { ...b, text: fr.value?.text ?? b.text, _field: fr };
      return b;
    }
    return b;
  });

  const fmt = fieldIndex.get(fieldKeyOf(page.pageNo, 'format'));
  const paper = fieldIndex.get(fieldKeyOf(page.pageNo, 'paper'));

  const anns = [];
  for (const a of page.annotations || []) anns.push({ ...a, _seed: true });
  for (const fr of fieldIndex.values()) {
    if (fr.pageNo !== page.pageNo || !String(fr.field).startsWith('ann:')) continue;
    const v = fr.value;
    if (v && v.id) anns.push({ ...v, _pending: fr.origin === 'local-pending', _conflict: !!fr.conflict });
  }
  // 同 id 去重：字段/队列中的记录覆盖种子内嵌批注
  const byId = new Map();
  for (const a of anns) byId.set(a.id, a);

  return {
    ...page,
    blocks,
    format: fmt?.value ?? page.format,
    paper: paper?.value ?? page.paper,
    formatField: fmt || null,
    paperField: paper || null,
    annotations: [...byId.values()].sort((a, b) => String(a.at || '').localeCompare(String(b.at || ''))),
  };
}

export function resolveImageSrc(image) {
  if (!image) return '';
  if (image.dataUrl) return image.dataUrl;
  return image.url || '';
}

/** 收集整册所有图片的可导出 dataURL（同源 fetch 转 dataURI；本地待发图自带 dataUrl） */
export async function collectImageDataUrls(pages, fieldIndex) {
  const map = new Map();
  for (const page of pages) {
    const eff = effectivePage(page, fieldIndex);
    for (const b of eff.blocks) {
      if (b.type !== 'image') continue;
      const img = b.image || {};
      const src = resolveImageSrc(img);
      if (!src) continue;
      if (src.startsWith('data:')) { map.set(src.split(',')[0]?.slice(0, 40) + b.id, src); map.set(b.id, src); continue; }
      if (map.has(b.id)) continue;
      try {
        const r = await fetch(src, { cache: 'force-cache' });
        const blob = await r.blob();
        const dataUrl = await new Promise((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(fr.result);
          fr.onerror = reject;
          fr.readAsDataURL(blob);
        });
        map.set(b.id, dataUrl);
      } catch {
        map.set(b.id, src); // 离线且缓存未命中：退回相对 URL（同机服务可访问）
      }
    }
  }
  return map; // blockId -> dataUrl|url
}
