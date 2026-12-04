/**
 * 种子数据：生成《滨江年鉴》2024 卷的版面核对清单。
 *
 * 运行：npm run seed        （库已存在且有数据时跳过）
 *       npm run seed:force  （删除旧库重建）
 *
 * 规模：22 个栏目 / 约 40,000 条条目，平均分配给 4 名校对员；
 * 另预置若干历史提交与变更记录，让「提交记录」和主编汇总开箱即有内容。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, initSchema, DB_PATH, DATA_DIR } from './db.js';

const force = process.argv.includes('--force');

fs.mkdirSync(DATA_DIR, { recursive: true });
if (force) {
  // 连接在 import db.js 时已打开，Windows 下不能删除占用中的文件，直接 DROP 重建
  db.exec(`
    DROP TABLE IF EXISTS row_changes;
    DROP TABLE IF EXISTS submissions;
    DROP TABLE IF EXISTS rows;
    DROP TABLE IF EXISTS sections;
    DROP TABLE IF EXISTS users;
  `);
  console.log('[seed] 已清空旧表结构');
}
initSchema();

const existing = db.prepare('SELECT COUNT(*) AS n FROM rows').get().n;
if (existing > 0 && !force) {
  console.log(`[seed] 数据库已有 ${existing} 行清单，跳过。如需重建执行 npm run seed:force`);
  process.exit(0);
}

/* ---------------- 确定性随机（保证每次种子数据一致） ---------------- */
function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20240517);
const ri = (min, max) => Math.floor(rand() * (max - min + 1)) + min;
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

/* ---------------- 用户 ---------------- */
const users = [
  { id: 1, username: 'chief', password: 'chief123', name: '沈望舒', role: 'chief', title: '年鉴主编', team: '编辑部' },
  { id: 2, username: 'proof01', password: 'proof123', name: '林砚', role: 'proofreader', title: '一级校对', team: '校样一组' },
  { id: 3, username: 'proof02', password: 'proof123', name: '周禾', role: 'proofreader', title: '二级校对', team: '校样一组' },
  { id: 4, username: 'proof03', password: 'proof123', name: '陈墨', role: 'proofreader', title: '一级校对', team: '校样二组' },
  { id: 5, username: 'proof04', password: 'proof123', name: '苏清', role: 'proofreader', title: '二级校对', team: '校样二组' }
];

const insertUser = db.prepare(
  `INSERT INTO users (id, username, password_hash, name, role, title, team)
   VALUES (?, ?, ?, ?, ?, ?, ?)`
);
for (const u of users) {
  insertUser.run(u.id, u.username, sha256(u.password), u.name, u.role, u.title, u.team);
}
console.log('[seed] 用户已写入：chief/chief123，proof01~04/proof123');

/* ---------------- 栏目与条目名素材 ---------------- */
const sections = [
  { name: '特载', count: 180, pool: ['滨江经济社会发展综述', '年度重点工程建设纪实', '生态文明建设特别报道', '营商环境优化专稿', '乡村振兴滨江实践', '科技创新驱动发展巡礼', '城市更新三年行动报告', '民生实事项目盘点'] },
  { name: '大事记', count: 1400, pool: ['1月重大活动纪要', '2月重要会议记录', '3月项目签约掠影', '4月考察调研纪实', '5月节庆活动大事记', '6月安全生产月记录', '7月防汛抗灾纪要', '8月双拥工作记录', '9月开学季纪事', '10月国庆系列活动', '11月进博会参展纪实', '12月年度收官记事'] },
  { name: '滨江概况', count: 600, pool: ['行政区划与区位', '自然地理与资源', '人口与民族', '国民经济发展概览', '社会事业总览', '城市建设概况', '生态环境状况', '人民生活水平'] },
  { name: '政治', count: 1500, pool: ['区委全会工作报告', '区人大常委会决议', '区政协提案办理', '纪检监察工作', '组织建设与干部队伍', '宣传思想工作', '统一战线', '政法与综治', '机构编制管理', '街道乡镇政务'] },
  { name: '法治', count: 1100, pool: ['法治政府建设', '审判工作', '检察工作', '公安工作', '司法行政', '普法与依法治理', '法律服务与援助', '社区矫正', '矛盾纠纷化解', '公共法律服务'] },
  { name: '军事', count: 500, pool: ['人民武装建设', '国防教育', '民兵预备役', '兵役工作', '双拥共建', '退役军人事务', '人民防空', '驻军部队支持地方建设'] },
  { name: '经济', count: 2200, pool: ['经济运行综述', '产业结构调整', '招商引资', '重大项目推进', '产业园区建设', '营商环境', '民营经济', '数字经济', '质量强区', '统计与分析'] },
  { name: '农业农村', count: 1800, pool: ['农业生产', '粮食安全', '蔬菜基地', '特色种植', '畜牧水产', '农田水利', '乡村建设', '农村改革', '脱贫攻坚成果巩固', '农民增收', '美丽乡村', '农村人居环境'] },
  { name: '工业', count: 2400, pool: ['工业经济运行', '先进制造业', '智能制造', '生物医药', '新材料产业', '电子信息', '装备制造', '绿色工业', '企业技术改造', '工业园区', '龙头企业', '中小企业培育'] },
  { name: '服务业', count: 2000, pool: ['商贸流通', '电子商务', '现代物流', '金融服务', '文化旅游', '住宿餐饮', '房地产市场', '会展经济', '服务外包', '楼宇经济', '夜间经济', '消费促进'] },
  { name: '交通运输', count: 1200, pool: ['交通基础设施', '高速公路', '城市道路', '公共交通', '轨道交通', '港口航道', '运输管理', '交通安全', '物流枢纽', '农村公路'] },
  { name: '城乡建设', count: 1600, pool: ['城市规划', '城市更新', '住房保障', '棚户区改造', '市政设施', '园林绿化', '供水排水', '燃气供热', '物业管理', '镇村建设', '城市管理', '违建治理'] },
  { name: '生态环境', count: 1300, pool: ['环境质量', '污染防治攻坚', '大气治理', '水环境治理', '土壤修复', '垃圾处理', '节能减排', '碳达峰碳中和', '生态修复', '环保执法', '环境监测'] },
  { name: '科学技术', count: 1500, pool: ['科技计划项目', '创新平台', '高新技术企业', '产学研合作', '科技人才', '知识产权', '科普工作', '技术合同', '研发投入', '孵化器建设'] },
  { name: '教育', count: 1900, pool: ['教育事业综述', '学前教育', '义务教育', '高中教育', '职业教育', '高等教育合作', '特殊教育', '教师队伍', '教育经费', '校园建设', '双减工作', '招生考试'] },
  { name: '文化', count: 1700, pool: ['公共文化服务', '文化设施', '文艺创作', '群众文化', '文化遗产保护', '文物保护', '非遗传承', '图书馆', '博物馆', '文化产业', '广播电视', '档案方志'] },
  { name: '卫生健康', count: 1600, pool: ['卫生事业综述', '医药卫生体制改革', '公立医院', '基层医疗', '疾病防控', '公共卫生', '妇幼保健', '中医药', '爱国卫生', '医疗保障', '无偿献血', '健康滨江'] },
  { name: '体育', count: 900, pool: ['群众体育', '竞技体育', '体育设施', '体育赛事', '学校体育', '体育产业', '全民健身', '体教融合', '运动会', '社会体育指导'] },
  { name: '社会生活', count: 1800, pool: ['就业创业', '社会保障', '养老保险', '医疗保险', '社会救助', '低保五保', '养老服务', '儿童福利', '残疾人事业', '慈善事业', '志愿服务', '人口计生', '民政事务', '婚姻登记', '殡葬管理'] },
  { name: '乡镇街道', count: 2600, pool: ['滨江街道', '望江街道', '青山镇', '新港镇', '龙泉镇', '白石乡', '湖滨街道', '石桥街道', '桃园镇', '双溪镇', '永宁街道', '永安镇'] },
  { name: '人物', count: 1200, pool: ['先进人物', '劳动模范', '道德模范', '最美人物', '科技工作者', '教育名师', '名医专家', '文艺名家', '企业家', '见义勇为', '第一书记', '退役军人典型'] },
  { name: '附录', count: 900, pool: ['统计资料', '重要文件目录', '机构名录', '领导名单', '荣誉榜', '应急联络', '年鉴编委会', '编辑说明', '索引', '免责声明'] }
];

const suffixes = ['工作纪实', '年度回顾', '建设实录', '发展报告', '专项行动', '典型案例', '调查记录', '统计条目', '新闻摘录', '会议综述', '成果展示', '经验交流'];
const places = ['东区', '西区', '南区', '北区', '中心片区', '临港片区', '高新园区', '生态示范区', '老城片区', '新城核心区'];
const units = ['有限公司', '集团', '研究院', '中心', '医院', '学校', '派出所', '服务站', '合作社', '产业园', '项目部', '管委会'];

function makeEntryName(sec, pool, idx) {
  const base = pick(pool);
  const style = rand();
  if (style < 0.34) {
    // 栏目主题 + 序号化细分
    return `${base}（${String(idx + 1).padStart(3, '0')}）`;
  }
  if (style < 0.62) {
    return `${pick(places)}${base}${pick(suffixes)}`;
  }
  if (style < 0.82) {
    return `${base}·${pick(suffixes)}${ri(1, 9)}`;
  }
  return `${pick(places)}${pick(['华美', '恒信', '致远', '嘉和', '启明', '锦绣', '安泰', '宏图', '清源', '厚德'])}${pick(['', '']) || ''}${pick(units)}${ri(1, 99)}`;
}

/* ---------------- 写入栏目 ---------------- */
const insertSection = db.prepare('INSERT INTO sections (name, sort) VALUES (?, ?)');
const sectionRows = [];
sections.forEach((s, i) => {
  const r = insertSection.run(s.name, i + 1);
  sectionRows.push({ id: Number(r.lastInsertRowid), ...s });
});

/* ---------------- 生成清单行（批量事务） ---------------- */
const totalRows = sections.reduce((a, s) => a + s.count, 0);
console.log(`[seed] 计划生成 ${totalRows} 行，开始写入…`);

const insertRow = db.prepare(`
  INSERT INTO rows (id, section_id, name, width, height, cols, font_size, line_height,
                    caption, status, version, assignee_id, updated_by, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

// 4 名校对员按行号轮询分配，保证每人约 1 万行；用确定性偏移让分配交错
const proofIds = [2, 3, 4, 5];
// 历史提交时间相对“当前”生成（近 20 天内），让看板活动图与记录页开箱即有数据
const now = new Date();
const iso = (d) => d.toISOString();

let rowId = 0;
const tx = db.prepare('BEGIN');
const commit = db.prepare('COMMIT');
tx.run();

const nameUniq = new Set();
const assignedCounts = { 2: 0, 3: 0, 4: 0, 5: 0 };
// 记录一批“已被历史提交改过”的行，用于预置审计
const historySeeds = [];

for (const sec of sectionRows) {
  for (let i = 0; i < sec.count; i++) {
    rowId++;
    let name = makeEntryName(sec.name, sec.pool, i);
    // 名称去重（同名追加行号）
    let guard = 0;
    while (nameUniq.has(sec.id + ':' + name) && guard < 5) {
      name = `${name}#${rowId}`;
      guard++;
    }
    nameUniq.add(sec.id + ':' + name);

    // 版面规格：以年鉴常见值为中心做确定性扰动
    const width = pick([148, 150, 152, 155, 158, 160, 162, 165, 168, 170]);
    const height = pick([210, 220, 230, 235, 240, 245, 250, 260, 270, 280, 285]);
    const cols = pick([1, 2, 2, 2, 3, 3, 3, 4, 4, 5]);
    const fontSize = pick([9, 9.5, 10, 10.5, 10.5, 11, 11.5, 12]);
    const lineHeight = pick([13, 14, 14.5, 15, 15.5, 16, 16.5, 17, 18]);
    // 图注字数：约 35% 条目有图注
    const caption = rand() < 0.35 ? ri(8, 260) : (rand() < 0.5 ? 0 : ri(2, 40));

    const assignee = proofIds[(rowId + ri(0, 3)) % 4];
    assignedCounts[assignee]++;

    // 约 6% 的行预置为“已提交/终审通过/退回”状态并带历史
    const roll = rand();
    let status = 'pending';
    let version = 1;
    let updatedBy = null;
    let updatedAt = null;
    if (roll < 0.03) {
      status = 'approved';
      version = 2;
      updatedBy = assignee;
      updatedAt = iso(new Date(now.getTime() - ri(2, 20) * 86400000));
      historySeeds.push({ rowId, name, userId: assignee, action: 'submit', old: { fontSize: fontSize - 0.5, cols }, now: { fontSize, cols }, at: updatedAt, approved: true });
    } else if (roll < 0.045) {
      status = 'submitted';
      version = 2;
      updatedBy = assignee;
      updatedAt = iso(new Date(now.getTime() - ri(0, 6) * 86400000));
      historySeeds.push({ rowId, name, userId: assignee, action: 'submit', old: { lineHeight: lineHeight - 1 }, now: { lineHeight }, at: updatedAt, approved: false });
    } else if (roll < 0.052) {
      status = 'returned';
      version = 3;
      updatedBy = 1;
      updatedAt = iso(new Date(now.getTime() - ri(1, 10) * 86400000));
      historySeeds.push({ rowId, name, userId: assignee, action: 'submit', old: { caption: caption + 20 }, now: { caption }, at: iso(new Date(now.getTime() - ri(3, 12) * 86400000)), approved: false, returned: true });
    }

    insertRow.run(rowId, sec.id, name, width, height, cols, fontSize, lineHeight, caption,
      status, version, assignee, updatedBy, updatedAt);
  }
}
commit.run();
console.log(`[seed] 清单写入完成：${rowId} 行；分配`, assignedCounts);

/* ---------------- 预置提交批次与审计记录 ---------------- */
const insertSub = db.prepare(
  `INSERT INTO submissions (id, client_batch_id, user_id, total_rows, applied_count, kept_count,
                            status, review_comment, reviewed_by, reviewed_at, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
const insertChange = db.prepare(
  `INSERT INTO row_changes (submission_id, row_id, row_name, user_id, user_name, action, changes_json, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
);
const userName = { 1: '沈望舒', 2: '林砚', 3: '周禾', 4: '陈墨', 5: '苏清' };

// 把历史种子按校对员聚合成批次
const byUser = { 2: [], 3: [], 4: [], 5: [] };
for (const h of historySeeds) byUser[h.userId].push(h);

// 显式的历史批次终审计划：每位校对员两个分片，分别给出结案结论。
// pending 批次特意保留给主编登录后立即终审，让看板“待终审”表开箱即有可操作数据。
const BATCH_PLAN = {
  2: ['approved', 'pending'], // 林砚：一批已通过、一批待终审
  3: ['approved', 'pending'], // 周禾
  4: ['returned', 'approved'], // 陈墨：一批被退回、一批已通过
  5: ['approved', 'pending']  // 苏清
};
const CHIEF_COMMENT = {
  approved: '版面规格核对无误，各项数值符合年鉴版式规范，同意终审通过。',
  returned: '图注字数与版心规格存在不符，请校对员按退回意见复核后重新提交。'
};

const batchTx = db.prepare('BEGIN');
batchTx.run();
let batchSeq = 0;
const reviewedRowIds = { approved: [], returned: [] };
for (const uid of proofIds) {
  const list = byUser[uid];
  if (!list.length) continue;
  const half = Math.ceil(list.length / 2);
  const chunks = [list.slice(0, half), list.slice(half)].filter((c) => c.length);
  const plan = BATCH_PLAN[uid] || ['approved', 'pending'];
  chunks.forEach((chunk, ci) => {
    const decision = plan[ci] || 'approved';
    batchSeq++;
    const batchId = `B2025${String(1200 + batchSeq).slice(1)}${uid}${batchSeq}`.replace(/[^A-Z0-9]/g, '');
    // 待终审批次取几分钟前的提交时间，保证排在待审列表最前；已结案批次沿用条目编辑时间
    const createdAt = decision === 'pending'
      ? new Date(Date.now() - (3 + batchSeq * 4) * 60000).toISOString()
      : chunk[0].at;
    const reviewedAt = decision === 'pending' ? null : new Date(new Date(createdAt).getTime() + 3600000).toISOString();
    insertSub.run(
      batchId,
      `seed-client-${batchSeq}`,
      uid,
      chunk.length,
      chunk.length,
      0,
      decision,
      decision === 'pending' ? null : CHIEF_COMMENT[decision],
      decision === 'pending' ? null : 1,
      reviewedAt,
      createdAt
    );
    for (const h of chunk) {
      const changes = Object.entries(h.now).map(([k, nv]) => ({ field: k, old: h.old[k], new: nv }));
      insertChange.run(batchId, h.rowId, h.name, uid, userName[uid], 'submit', JSON.stringify(changes), h.at);
      if (decision !== 'pending') {
        // 主编对整批的终审留痕（每行一条），与真实终审接口行为一致
        insertChange.run(
          batchId, h.rowId, h.name, 1, userName[1],
          decision === 'approved' ? 'chief_approve' : 'chief_return',
          JSON.stringify([{ field: 'status', label: '修订状态', old: 'submitted', new: decision }]),
          reviewedAt
        );
        reviewedRowIds[decision].push(h.rowId);
      }
    }
    // 待终审批次涉及的行统一回到 submitted 状态，等待主编裁决
    if (decision === 'pending') {
      const upd = db.prepare('UPDATE rows SET status = ? WHERE id = ?');
      for (const h of chunk) upd.run('submitted', h.rowId);
    }
  });
}
// 已结案批次的行状态与终审结论对齐（覆盖随机种子阶段的临时状态）
const updRowStatus = db.prepare('UPDATE rows SET status = ? WHERE id = ?');
for (const decision of ['approved', 'returned']) {
  for (const id of new Set(reviewedRowIds[decision])) {
    updRowStatus.run(decision === 'approved' ? 'approved' : 'returned', id);
  }
}
db.exec('COMMIT');

const subCount = db.prepare('SELECT COUNT(*) AS n FROM submissions').get().n;
const chgCount = db.prepare('SELECT COUNT(*) AS n FROM row_changes').get().n;
console.log(`[seed] 历史批次 ${subCount} 个，变更记录 ${chgCount} 条`);
console.log('[seed] 完成。启动服务：npm start --prefix server （默认 http://127.0.0.1:3001）');
