// 种子数据：巡护路线、哨位（瞭望塔/路口卡口/巡护线段）、队员、7 天排程
const DAY = 1440;

const ROUTES = [
  { id: 'r1', name: '北山林区巡护线' },
  { id: 'r2', name: '南河谷巡护线' },
];

const SURNAMES = '张李王刘陈杨赵黄周吴徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭'.split('');
const GIVEN = '伟强军民磊涛斌勇艳娟明霞平志国栋林森焱山川河松岩'.split('');

function makeMembers() {
  const members = [];
  for (let i = 0; i < 48; i++) {
    const name = SURNAMES[i % SURNAMES.length] + GIVEN[(i * 7 + 3) % GIVEN.length];
    members.push({
      id: 'm' + (i + 1),
      name,
      routeId: i < 26 ? 'r1' : 'r2',
      role: i % 6 === 0 ? '瞭望员' : i % 6 === 1 ? '卡口值守' : '巡护员',
      phone: '139' + String(10000000 + i * 137913).slice(0, 8),
      team: ['巡护一队', '巡护二队', '巡护三队'][i % 3],
      status: i % 11 === 10 ? '休假' : '在岗',
    });
  }
  return members;
}

function makePosts() {
  const posts = [];
  const towerNames = ['北岭瞭望塔', '鹰嘴岩瞭望塔', '松涛瞭望塔', '风口瞭望塔', '老君瞭望塔'];
  const cpNames = ['东沟路口卡口', '河湾路口卡口', '林场大门卡口', '古道垭口卡口'];
  const patrolNames = ['巡护一段(东线)', '巡护二段(中线)', '巡护三段(西线)'];
  for (const r of ROUTES) {
    towerNames.forEach((n, i) => posts.push({ id: r.id + '-t' + i, routeId: r.id, name: n, type: 'tower', typeName: '瞭望塔' }));
    cpNames.forEach((n, i) => posts.push({ id: r.id + '-c' + i, routeId: r.id, name: n, type: 'checkpoint', typeName: '路口卡口' }));
    patrolNames.forEach((n, i) => posts.push({ id: r.id + '-p' + i, routeId: r.id, name: n, type: 'patrol', typeName: '巡护线段' }));
  }
  return posts;
}

// 班次模板（相对当日 0 点的分钟数）
// 瞭望塔/卡口: 06:00-14:00, 14:30-22:00（交接 15 分钟、转场 30 分钟均满足）
// 巡护线段:   07:00-12:00, 15:00-21:00
const SHIFT = {
  tower: [[360, 840], [870, 1320]],
  checkpoint: [[360, 840], [870, 1320]],
  patrol: [[420, 720], [900, 1260]],
};
const SLOTS = { tower: 2, checkpoint: 1, patrol: 3 };

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeSchedules(posts, members) {
  const schedules = [];
  let seq = 1;
  for (const route of ROUTES) {
    const rPosts = posts.filter((p) => p.routeId === route.id);
    const rMembers = members.filter((m) => m.routeId === route.id);
    for (let day = 0; day < 7; day++) {
      const rand = rng(day * 7919 + route.id.charCodeAt(1) * 97 + 13);
      const pool = [...rMembers];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const base = day * DAY;
      // 上午班全部排完再排下午班；下午班从轮换后的池中偏移 13 取人，
      // 保证同一班次内不重复，同时让部分队员上午+下午各有一段（形成转场依赖链）
      const slots = [];
      for (const post of rPosts) {
        for (let si = 0; si < 2; si++) {
          for (let k = 0; k < SLOTS[post.type]; k++) slots.push({ post, si });
        }
      }
      slots.sort((a, b) => a.si - b.si);
      const morningCount = slots.filter((s) => s.si === 0).length;
      slots.forEach((slot, idx) => {
        const localIdx = slot.si === 0 ? idx : idx - morningCount;
        const offset = slot.si === 0 ? 0 : 13;
        const member = pool[(localIdx + offset) % pool.length];
        const [st, en] = SHIFT[slot.post.type][slot.si];
        schedules.push({
          id: 's' + seq++,
          routeId: route.id,
          postId: slot.post.id,
          memberId: member.id,
          start: base + st,
          end: base + en,
          locked: false,
        });
      });
    }
  }
  return schedules;
}

function buildData() {
  const baseDate = new Date();
  baseDate.setHours(0, 0, 0, 0);
  const posts = makePosts();
  const members = makeMembers();
  const schedules = makeSchedules(posts, members);
  return {
    baseDate,
    days: 7,
    routes: ROUTES,
    posts,
    members,
    schedules,
    postsById: new Map(posts.map((p) => [p.id, p])),
    membersById: new Map(members.map((m) => [m.id, m])),
    adjustments: [],
    adjSeq: 0,
    users: [
      { username: 'dispatcher', password: 'fire123', name: '王立新', role: '巡护调度员' },
      { username: 'admin', password: 'admin123', name: '李防火', role: '防火办主任' },
    ],
  };
}

module.exports = { buildData };
