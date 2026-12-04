// 服务端排程引擎：依赖顺延重算 + 冲突校验
const HANDOVER_MIN = 15; // 同一哨位换班交接间隔
const TRAVEL_MIN = 30; // 同一队员转场/返程间隔

function fmtTime(baseDate, absMin) {
  const d = new Date(baseDate.getTime() + absMin * 60000);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const cmp = (a, b) => a.start - b.start || (a.id < b.id ? -1 : 1);

function group(map, key, s) {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(s);
}

/**
 * 依赖顺延重算。
 * 依赖关系（动态从当前数据推导）：
 *  1) 同一哨位：后一班 start >= 前一班 end + 交接 15 分钟
 *  2) 同一队员：下一段 start >= 上一段 end + 返程/转场 30 分钟
 * 锁定（locked）的安排不参与重算；若它被依赖项要求移动，记入 violations。
 * @returns {{items, affected:Set<string>, violations:Array}}
 */
function recalc(allItems, changes) {
  const items = allItems.map((s) => ({ ...s }));
  const byId = new Map(items.map((s) => [s.id, s]));
  const affected = new Set();
  const violations = [];
  const direct = new Set(); // 直接拖动的安排：位置以用户操作为准，不被自动推移

  // 1. 应用直接修改（拖动改开始时间 / 拉两端改时长）
  for (const ch of changes || []) {
    const it = byId.get(ch.id);
    if (!it) continue;
    const dur = it.end - it.start;
    if (ch.start != null && ch.end != null) {
      it.start = ch.start;
      it.end = ch.end;
    } else if (ch.start != null) {
      it.start = ch.start;
      it.end = ch.start + dur;
    } else if (ch.end != null) {
      it.end = ch.end;
    }
    if (it.end - it.start < 15) it.end = it.start + 15; // 最短 15 分钟
    affected.add(it.id);
    direct.add(it.id);
  }

  // 2. 构建依赖链并按时间序迭代传播，直到不动点
  const postChains = new Map();
  const memberChains = new Map();
  for (const s of items) {
    group(postChains, s.postId, s);
    group(memberChains, s.memberId, s);
  }
  for (let iter = 0; iter < 500; iter++) {
    let movedAny = false;
    for (const [chains, gap] of [
      [postChains, HANDOVER_MIN],
      [memberChains, TRAVEL_MIN],
    ]) {
      for (const arr of chains.values()) {
        arr.sort(cmp);
        for (let i = 1; i < arr.length; i++) {
          const prev = arr[i - 1];
          const cur = arr[i];
          const earliest = prev.end + gap;
          if (cur.start < earliest) {
            if (cur.locked) {
              violations.push({ id: cur.id, needStart: earliest });
              continue; // 锁住的安排不参与重算
            }
            if (direct.has(cur.id)) continue; // 直接拖动的安排保持原位，由此产生的重叠由冲突校验暴露
            const dur = cur.end - cur.start;
            cur.start = earliest;
            cur.end = earliest + dur;
            affected.add(cur.id);
            movedAny = true;
          }
        }
      }
    }
    if (!movedAny) break;
  }
  return { items, affected, violations };
}

/**
 * 冲突校验：
 *  1) 同一队员同一时段被排到两处（时间重叠）
 *  2) 同一瞭望塔同一时段超过 2 人
 */
function findConflicts(items, postsById, membersById, baseDate) {
  const conflicts = [];
  const byMember = new Map();
  const byPost = new Map();
  for (const s of items) {
    group(byMember, s.memberId, s);
    group(byPost, s.postId, s);
  }
  const postName = (s) => {
    const p = postsById.get(s.postId);
    return p ? p.name : s.postId;
  };

  // 队员重复安排
  for (const [mid, arr] of byMember) {
    arr.sort(cmp);
    for (let i = 1; i < arr.length; i++) {
      const a = arr[i - 1];
      const b = arr[i];
      if (b.start < a.end) {
        const m = membersById.get(mid);
        conflicts.push({
          key: `mem-${a.id}-${b.id}`,
          type: 'member',
          ids: [a.id, b.id],
          message: `队员 ${m ? m.name : mid} 在 ${fmtTime(baseDate, Math.max(a.start, b.start))}–${fmtTime(
            baseDate,
            Math.min(a.end, b.end)
          )} 被同时安排到两处（${postName(a)} / ${postName(b)}）`,
        });
      }
    }
  }

  // 瞭望塔同一时段超过 2 人（扫描线）
  for (const [pid, arr] of byPost) {
    const post = postsById.get(pid);
    if (!post || post.type !== 'tower') continue;
    const evs = [];
    for (const s of arr) {
      evs.push({ t: s.start, d: 1, id: s.id });
      evs.push({ t: s.end, d: -1, id: s.id });
    }
    evs.sort((x, y) => x.t - y.t || x.d - y.d); // 同一时刻先处理后结束，再处理新开始
    let active = new Set();
    let winStart = null;
    let involved = new Set();
    let i = 0;
    while (i < evs.length) {
      const t = evs[i].t;
      while (i < evs.length && evs[i].t === t && evs[i].d === -1) active.delete(evs[i++].id);
      while (i < evs.length && evs[i].t === t && evs[i].d === 1) {
        active.add(evs[i].id);
        i++;
      }
      if (active.size > 2 && winStart === null) {
        winStart = t;
        involved = new Set(active);
      } else if (active.size > 2) {
        for (const id of active) involved.add(id);
      } else if (winStart !== null) {
        conflicts.push({
          key: `post-${pid}-${winStart}`,
          type: 'post',
          ids: [...involved],
          message: `${post.name} 在 ${fmtTime(baseDate, winStart)}–${fmtTime(baseDate, t)} 同时值守超过 2 人`,
        });
        winStart = null;
        involved = new Set();
      }
    }
    if (winStart !== null) {
      conflicts.push({
        key: `post-${pid}-${winStart}`,
        type: 'post',
        ids: [...involved],
        message: `${post.name} 自 ${fmtTime(baseDate, winStart)} 起同时值守超过 2 人`,
      });
    }
  }
  return conflicts;
}

module.exports = { recalc, findConflicts, fmtTime, HANDOVER_MIN, TRAVEL_MIN };
