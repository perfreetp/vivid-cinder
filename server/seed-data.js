// 种子画册数据：10 页品牌画册版面定义。
// 坐标系：毫米，原点为裁切线（trim）左上角；出血区为负坐标向外扩展 bleedMm。
// 图片块的 imageSpec 在 seed.js 中据此生成真实 PNG 并回填 url/像素尺寸/dpi。

export const CATALOG = {
  id: 'cat-lanshan-2026-spring',
  title: '《岚山物候》2026 春季品牌画册',
  client: '岚山茶业有限公司',
  brand: '岚山物候',
  defaultFormat: { preset: 'big16', label: '大16开 · 210×285mm', widthMm: 210, heightMm: 285 },
  innerPaper: { grammage: 157, name: '铜版纸', finish: '光面', label: '157g 光面铜版纸' },
  coverPaper: { grammage: 300, name: '铜版纸', finish: '覆哑膜', label: '300g 铜版纸（覆哑膜）' },
};

export const GRID = { marginMm: 18, columns: 6, gutterMm: 6, alignToleranceMm: 1.2 };

const TOC_TEXT = [
  '01  封面 ………………………………………………… 01',
  '02  目录 ………………………………………………… 02',
  '03  一山一茶 · 品牌故事 ……………………………… 03',
  '04  春季产品系列 ……………………………………… 04',
  '05  手工制茶工艺 ……………………………………… 05',
  '06  茶园地图与门店 …………………………………… 06',
  '07  产品详览与规格 …………………………………… 07',
  '08  团队与致辞 ………………………………………… 08',
  '09  包装与物流 ………………………………………… 09',
  '10  封底与联系方式 …………………………………… 10',
].join('\n');

const TOC_TEXT_OLD = [
  '01  封面 ………………………………………………… 01',
  '02  目录 ………………………………………………… 02',
  '03  品牌故事 …………………………………………… 03',
  '04  春季产品系列 ……………………………………… 04',
  '05  手工制茶工艺 ……………………………………… 05',
  '06  茶园地图与门店 …………………………………… 06',
  '07  产品详览与规格 …………………………………… 07',
  '08  团队与致辞 ………………………………………… 08',
  '09  包装与物流 ………………………………………… 09',
].join('\n');

const STORY_BODY = [
  '岚山位于北纬 30° 的云雾带，海拔 800—1200 米。清明前后，茶树在晨雾中抽出第一芽。',
  '我们只采一芽一叶，遵循二十四节气，把春天的山场气息封进每一罐茶。',
  '',
  '2026 春季，我们以「物候」为题，记录一片叶子从山场到杯中的全过程。',
].join('\n');

const CRAFT_BODY = [
  '采摘 → 摊青 → 杀青 → 揉捻 → 烘焙。',
  '',
  '杀青温度严格控制在 220—240℃，老师傅凭手感判断叶色与香气；每锅仅 2.5 公斤鲜叶，全程约 4 小时。',
  '',
  '本页配图为 3 月 28 日杀青现场，画面右侧设备与工作台需在排版时核对安全边距。',
].join('\n');

const MAP_BODY = [
  '核心产区：岚山北坡 · 海拔 900m',
  '合作茶园 12 处，总面积 3,200 亩。',
  '',
  '门店：杭州西湖店 / 上海静安店',
  '北京三里屯店 / 成都太古里店',
].join('\n');

const STORE_TEXT = [
  '门店地址',
  '',
  '杭州 · 龙井路 88 号',
  '上海 · 南京西路 1266 号',
  '北京 · 三里屯路 19 号',
  '成都 · 中纱帽街 8 号',
  '',
  '营业时间 10:00—21:00',
].join('\n');

const SPEC_TEXT = [
  '明前龙井 · 特级',
  '产地：浙江杭州西湖',
  '净含量：125g / 罐',
  '保质期：18 个月',
  '储存：密封、避光、冷藏',
  '冲泡：85℃ 水温，3g 茶 / 150ml',
  '',
  '云雾毛峰 · 一级',
  '产地：安徽黄山',
  '净含量：200g / 礼盒',
].join('\n');

const LETTER_TEXT = [
  '各位朋友：',
  '',
  '我们做茶二十年，始终相信好茶叶是「种」出来的，不是「包装」出来的。这本画册里的每一张照片、每一行字，都来自今年春天的真实山场。',
  '',
  '欢迎带着这本画册来印厂、来门店，和我们一起核对每一个细节。',
  '',
  '岚山茶业 创始人',
  '林远山 敬上',
].join('\n');

const PACK_NOTE = '所有外箱标注批次号与生产日期；印厂交货后由采编核对条码、防伪标与装箱单。大批量交付前需完成一次蓝纸打样核对。';

export const PAGES = [
  {
    pageNo: 1,
    title: '封面',
    kicker: 'COVER',
    format: CATALOG.defaultFormat,
    paper: CATALOG.coverPaper,
    blocks: [
      {
        id: 'img-cover', type: 'image', name: '封面主视觉·岚山晨雾',
        x: -3, y: -3, w: 216, h: 291, bleedBackground: true,
        image: { file: 'cover.png', paint: 'cover', dpi: 300, alt: '晨雾中的岚山茶园与日出' },
      },
      { id: 'txt-cover-seal', type: 'text', name: '封面印章', x: 178, y: 28, w: 20, h: 20, text: '岚', fontSizeMm: 11, color: '#f7f1e1', weight: 700, align: 'center', bg: '#b83a2a' },
      { id: 'txt-cover-title', type: 'text', name: '封面书名', x: 20, y: 206, w: 170, h: 26, text: '岚山物候', fontSizeMm: 21, color: '#f7f1e1', weight: 700, align: 'center' },
      { id: 'txt-cover-sub', type: 'text', name: '封面副标题', x: 20, y: 236, w: 170, h: 10, text: '2026 春季新茶 · 品牌画册', fontSizeMm: 5.2, color: '#e9e2cd', align: 'center', letterSpacingMm: 0.6 },
      { id: 'txt-cover-brand', type: 'text', name: '封面品牌署名', x: 20, y: 262, w: 170, h: 8, text: '岚山茶业有限公司  出品', fontSizeMm: 4, color: '#d8cfb4', align: 'center' },
    ],
  },
  {
    pageNo: 2,
    title: '目录',
    kicker: 'CONTENTS',
    format: CATALOG.defaultFormat,
    paper: CATALOG.innerPaper,
    blocks: [
      { id: 'txt-p2-kicker', type: 'text', name: '目录栏目标', x: 18, y: 24, w: 120, h: 6, text: 'CONTENTS · 目录', fontSizeMm: 4, color: '#8a7a55', weight: 600, letterSpacingMm: 0.4 },
      { id: 'txt-p2-title', type: 'text', name: '目录大标题', x: 18, y: 32, w: 120, h: 12, text: '目录', fontSizeMm: 11, color: '#22302a', weight: 700 },
      { id: 'txt-toc', type: 'text', name: '目录条目', x: 18, y: 58, w: 174, h: 190, text: TOC_TEXT, fontSizeMm: 5.1, lineHeight: 2.15, color: '#2c3a33' },
    ],
  },
  {
    pageNo: 3,
    title: '品牌故事',
    kicker: 'BRAND STORY',
    format: CATALOG.defaultFormat,
    paper: CATALOG.innerPaper,
    blocks: [
      { id: 'txt-p3-kicker', type: 'text', name: '栏目标', x: 18, y: 24, w: 120, h: 6, text: 'BRAND STORY · 品牌故事', fontSizeMm: 4, color: '#8a7a55', weight: 600, letterSpacingMm: 0.3 },
      { id: 'txt-p3-title', type: 'text', name: '故事标题', x: 18, y: 32, w: 174, h: 12, text: '一山一茶，物候有时', fontSizeMm: 10.5, color: '#22302a', weight: 700 },
      { id: 'txt-story-body', type: 'text', name: '故事正文', x: 18, y: 52, w: 96, h: 96, text: STORY_BODY, fontSizeMm: 4.5, lineHeight: 1.85, color: '#33403a' },
      {
        id: 'img-story', type: 'image', name: '品牌故事·茶园晨雾', x: 20, y: 52, w: 112, h: 84,
        image: { file: 'story.png', paint: 'story', dpi: 300, alt: '晨雾笼罩的茶园' },
      },
      { id: 'txt-story-caption', type: 'text', name: '图片说明', x: 20, y: 138, w: 112, h: 8, text: '图：清明前的岚山茶园（摄影：陈默）', fontSizeMm: 3.6, color: '#7a7464' },
      { id: 'txt-story-quote', type: 'text', name: '品牌引语', x: 18, y: 160, w: 174, h: 24, text: '「人不负山，山自不负人。」—— 岚山茶业创始人', fontSizeMm: 5.6, color: '#4a6b4f', weight: 600 },
    ],
    annotations: [
      { id: 'ann-seed-3', pageNo: 3, xMm: 26, yMm: 47, text: '标题字距再收紧一点，注意和栏线对齐', author: '周敏', color: '#c0392b', at: '2026-11-28T10:20:00+08:00' },
    ],
  },
  {
    pageNo: 4,
    title: '春季产品系列',
    kicker: 'SPRING COLLECTION',
    format: CATALOG.defaultFormat,
    paper: CATALOG.innerPaper, // 种子历史中被周敏改为 200g 哑粉（见 SEED_OPS）
    blocks: [
      { id: 'txt-p4-kicker', type: 'text', name: '栏目标', x: 18, y: 24, w: 120, h: 6, text: 'SPRING COLLECTION · 春季系列', fontSizeMm: 4, color: '#8a7a55', weight: 600, letterSpacingMm: 0.3 },
      { id: 'txt-p4-title', type: 'text', name: '系列标题', x: 18, y: 32, w: 174, h: 12, text: '2026 春季产品', fontSizeMm: 10.5, color: '#22302a', weight: 700 },
      { id: 'txt-p4-intro', type: 'text', name: '系列导语', x: 18, y: 48, w: 174, h: 8, text: '三款春季主推：明前龙井、云雾毛峰、岚山红茶。', fontSizeMm: 4.2, color: '#55605a' },
      {
        id: 'img-product-a', type: 'image', name: '产品A·明前龙井罐', x: 18, y: 62, w: 80, h: 104,
        image: { file: 'product-a.png', paint: 'productA', dpi: 300, alt: '明前龙井罐装产品图' },
      },
      { id: 'txt-product-a-cap', type: 'text', name: '产品A说明', x: 18, y: 168, w: 80, h: 16, text: '明前龙井 · 特级\n125g 罐装 · ￥288', fontSizeMm: 4.1, lineHeight: 1.7, color: '#2c3a33', weight: 600 },
      {
        id: 'img-product-b', type: 'image', name: '产品B·云雾毛峰盒', x: 112, y: 62, w: 80, h: 104,
        image: { file: 'product-b.png', paint: 'productB', dpi: 300, alt: '云雾毛峰礼盒产品图' },
      },
      { id: 'txt-product-b-cap', type: 'text', name: '产品B说明', x: 112, y: 168, w: 80, h: 16, text: '云雾毛峰 · 一级\n200g 礼盒 · ￥368', fontSizeMm: 4.1, lineHeight: 1.7, color: '#2c3a33', weight: 600 },
      { id: 'txt-p4-note', type: 'text', name: '页脚备注', x: 18, y: 198, w: 174, h: 16, text: '* 以上规格与价格为拟印数据，最终以印厂打样与客户确认为准。', fontSizeMm: 3.7, color: '#8a8372' },
    ],
  },
  {
    pageNo: 5,
    title: '手工制茶工艺',
    kicker: 'CRAFTSMANSHIP',
    format: CATALOG.defaultFormat,
    paper: CATALOG.innerPaper,
    blocks: [
      { id: 'txt-p5-kicker', type: 'text', name: '栏目标', x: 18, y: 24, w: 120, h: 6, text: 'CRAFTSMANSHIP · 工艺', fontSizeMm: 4, color: '#8a7a55', weight: 600, letterSpacingMm: 0.3 },
      { id: 'txt-p5-title', type: 'text', name: '工艺标题', x: 18, y: 32, w: 174, h: 12, text: '五道工序，一天一锅', fontSizeMm: 10.5, color: '#22302a', weight: 700 },
      { id: 'txt-craft-body', type: 'text', name: '工艺正文', x: 18, y: 52, w: 130, h: 120, text: CRAFT_BODY, fontSizeMm: 4.5, lineHeight: 1.85, color: '#33403a' },
      {
        id: 'img-craft', type: 'image', name: '杀青现场（右缘越界）', x: 160, y: 118, w: 72, h: 96,
        image: { file: 'craft.png', paint: 'craft', dpi: 300, alt: '手工杀青现场' },
      },
      { id: 'txt-craft-caption', type: 'text', name: '图片说明', x: 158, y: 216, w: 52, h: 8, text: '图：杀青车间现场', fontSizeMm: 3.6, color: '#7a7464' },
    ],
    annotations: [
      { id: 'ann-seed-1', pageNo: 5, xMm: 196, yMm: 140, text: '这张工艺图右缘压到裁切线、还出了出血位，请左移到栏线内', author: '周敏', color: '#c0392b', at: '2026-11-29T15:02:00+08:00' },
    ],
  },
  {
    pageNo: 6,
    title: '茶园地图与门店',
    kicker: 'MAP & STORES',
    format: CATALOG.defaultFormat,
    paper: CATALOG.innerPaper,
    blocks: [
      { id: 'txt-p6-kicker', type: 'text', name: '栏目标', x: 18, y: 24, w: 120, h: 6, text: 'MAP & STORES · 地图与门店', fontSizeMm: 4, color: '#8a7a55', weight: 600, letterSpacingMm: 0.3 },
      { id: 'txt-p6-title', type: 'text', name: '地图标题', x: 18, y: 32, w: 174, h: 12, text: '山场地图与线下门店', fontSizeMm: 10.5, color: '#22302a', weight: 700 },
      {
        id: 'img-map', type: 'image', name: '核心产区地图（分辨率不足）', x: 18, y: 60, w: 104, h: 78,
        image: { file: 'map.png', paint: 'map', lowRes: [640, 480], alt: '岚山核心产区地图' },
      },
      { id: 'txt-map-body', type: 'text', name: '地图说明', x: 18, y: 146, w: 104, h: 60, text: MAP_BODY, fontSizeMm: 4.3, lineHeight: 1.85, color: '#33403a' },
      { id: 'txt-store-list', type: 'text', name: '门店列表', x: 132, y: 60, w: 60, h: 150, text: STORE_TEXT, fontSizeMm: 4.1, lineHeight: 2.0, color: '#2c3a33' },
    ],
    annotations: [
      { id: 'ann-seed-2', pageNo: 6, xMm: 70, yMm: 96, text: '地图原图只有 640×480，印出来会糊，必须换 300dpi 以上原图', author: '陈默', color: '#d9822b', at: '2026-11-30T09:41:00+08:00' },
    ],
  },
  {
    pageNo: 7,
    title: '产品详览与规格',
    kicker: 'SPECIFICATIONS',
    format: CATALOG.defaultFormat,
    paper: CATALOG.innerPaper,
    blocks: [
      { id: 'txt-p7-kicker', type: 'text', name: '栏目标', x: 18, y: 24, w: 120, h: 6, text: 'SPECIFICATIONS · 产品详览', fontSizeMm: 4, color: '#8a7a55', weight: 600, letterSpacingMm: 0.3 },
      { id: 'txt-p7-title', type: 'text', name: '规格标题', x: 18, y: 32, w: 174, h: 12, text: '产品规格一览', fontSizeMm: 10.5, color: '#22302a', weight: 700 },
      {
        id: 'img-tea', type: 'image', name: '产品冲泡场景', x: 18, y: 58, w: 120, h: 90,
        image: { file: 'tea.png', paint: 'tea', dpi: 300, alt: '冲泡中的茶汤' },
      },
      { id: 'txt-p7-spec', type: 'text', name: '规格表文案', x: 18, y: 154, w: 120, h: 100, text: SPEC_TEXT, fontSizeMm: 4.3, lineHeight: 1.95, color: '#2c3a33' },
      { id: 'txt-p7-hotline', type: 'text', name: '订货热线', x: 162, y: 58, w: 30, h: 120, text: '订货热线\n\n400-826-1986\n\n微信扫码\n订阅春茶', fontSizeMm: 3.9, lineHeight: 1.9, color: '#4a6b4f', weight: 600, align: 'center' },
      { id: 'txt-p7-note', type: 'text', name: '红色警示注（越裁切线）', x: 150, y: 202, w: 62, h: 34, text: '注：价格与规格以订货单为准', fontSizeMm: 3.8, lineHeight: 1.6, color: '#b03a2e', weight: 600 },
    ],
  },
  {
    pageNo: 8,
    title: '团队与致辞',
    kicker: 'TEAM',
    format: CATALOG.defaultFormat,
    paper: CATALOG.innerPaper,
    blocks: [
      { id: 'txt-p8-kicker', type: 'text', name: '栏目标', x: 18, y: 24, w: 120, h: 6, text: 'TEAM · 团队', fontSizeMm: 4, color: '#8a7a55', weight: 600, letterSpacingMm: 0.3 },
      { id: 'txt-p8-title', type: 'text', name: '团队标题', x: 18, y: 32, w: 174, h: 12, text: '做茶的人', fontSizeMm: 10.5, color: '#22302a', weight: 700 },
      {
        id: 'img-portrait', type: 'image', name: '创始人肖像', x: 18, y: 62, w: 64, h: 84,
        image: { file: 'portrait.png', paint: 'portrait', dpi: 300, alt: '创始人林远山肖像' },
      },
      { id: 'txt-ceo-letter', type: 'text', name: '创始人致辞', x: 102, y: 60, w: 90, h: 150, text: LETTER_TEXT, fontSizeMm: 4.4, lineHeight: 1.9, color: '#33403a' },
      { id: 'txt-signature', type: 'text', name: '签名', x: 102, y: 214, w: 90, h: 12, text: '林远山 · 岚山茶业', fontSizeMm: 5, color: '#4a6b4f', weight: 700 },
    ],
  },
  {
    pageNo: 9,
    title: '包装与物流',
    kicker: 'PACKAGING',
    format: CATALOG.defaultFormat,
    paper: CATALOG.innerPaper,
    blocks: [
      { id: 'txt-p9-kicker', type: 'text', name: '栏目标', x: 18, y: 24, w: 120, h: 6, text: 'PACKAGING · 包装物流', fontSizeMm: 4, color: '#8a7a55', weight: 600, letterSpacingMm: 0.3 },
      { id: 'txt-p9-title', type: 'text', name: '包装标题', x: 18, y: 32, w: 174, h: 12, text: '包装与交付', fontSizeMm: 10.5, color: '#22302a', weight: 700 },
      {
        id: 'img-pack', type: 'image', name: '包装生产线', x: 18, y: 56, w: 174, h: 64,
        image: { file: 'pack.png', paint: 'pack', dpi: 300, alt: '包装生产线' },
      },
      { id: 'txt-step-1', type: 'text', name: '工序卡1', x: 18, y: 132, w: 54, h: 44, text: '01\n食品级铝箔内袋\n充氮保鲜', fontSizeMm: 4.2, lineHeight: 1.7, color: '#2c3a33', align: 'center', bg: '#eef2e8' },
      { id: 'txt-step-2', type: 'text', name: '工序卡2', x: 78, y: 132, w: 54, h: 44, text: '02\n天地盖礼盒\nFSC 环保纸张', fontSizeMm: 4.2, lineHeight: 1.7, color: '#2c3a33', align: 'center', bg: '#eef2e8' },
      { id: 'txt-step-3', type: 'text', name: '工序卡3', x: 138, y: 132, w: 54, h: 44, text: '03\n瓦楞外箱整托\n48h 直达', fontSizeMm: 4.2, lineHeight: 1.7, color: '#2c3a33', align: 'center', bg: '#eef2e8' },
      { id: 'txt-p9-note', type: 'text', name: '交付说明', x: 18, y: 188, w: 174, h: 34, text: PACK_NOTE, fontSizeMm: 4.2, lineHeight: 1.85, color: '#33403a' },
    ],
  },
  {
    pageNo: 10,
    title: '封底',
    kicker: 'BACK COVER',
    format: CATALOG.defaultFormat,
    paper: CATALOG.coverPaper,
    blocks: [
      {
        id: 'img-back', type: 'image', name: '封底主视觉（分辨率不足）', x: -3, y: -3, w: 216, h: 291, bleedBackground: true,
        image: { file: 'back.png', paint: 'back', lowRes: [1240, 1754], alt: '封底山水主视觉' },
      },
      { id: 'txt-back-logo', type: 'text', name: '封底品牌名', x: 24, y: 206, w: 162, h: 18, text: '岚山物候', fontSizeMm: 14, color: '#f3ecd9', weight: 700, align: 'center', letterSpacingMm: 2 },
      { id: 'txt-back-contact', type: 'text', name: '封底联系方式', x: 24, y: 230, w: 162, h: 44, text: '岚山茶业有限公司\n杭州市西湖区龙井路 88 号\n400-826-1986 · www.lanshan-tea.example\n© 2026 岚山茶业', fontSizeMm: 4.1, lineHeight: 2.0, color: '#e9e2cd', align: 'center' },
      { id: 'txt-back-seal', type: 'text', name: '封底印章', x: 94, y: 172, w: 22, h: 22, text: '茶', fontSizeMm: 12, color: '#f7f1e1', weight: 700, align: 'center', bg: '#b83a2a' },
    ],
  },
];

// 已发生的线上协作记录（种子账本），用于改动清单与冲突基线
export const SEED_OPS = [
  {
    idempotencyKey: 'seed-hist-cover-replace',
    clientId: 'c-zhoumin', author: '周敏', pageNo: 1, field: 'img:img-cover', kind: 'set', outcome: 'applied',
    baseVersion: 0, createdAt: '2026-11-20T14:05:00+08:00',
    // 基线 v0 为旧封面（无文件，仅历史），本条把封面替换为当前 cover.png
    baselineValue: { blockId: 'img-cover', fileName: 'cover-old.jpg', widthPx: 1200, heightPx: 1600, dpi: 141, url: '/uploads/seed/cover-old.jpg' },
    value: { blockId: 'img-cover', fileName: 'cover.png', widthPx: null, heightPx: null, dpi: 300, url: '/uploads/seed/cover.png', alt: '晨雾中的岚山茶园与日出' },
  },
  {
    idempotencyKey: 'seed-hist-toc-revise',
    clientId: 'c-zhoumin', author: '周敏', pageNo: 2, field: 'txt:txt-toc', kind: 'set', outcome: 'applied',
    baseVersion: 0, createdAt: '2026-11-24T11:30:00+08:00',
    baselineValue: { blockId: 'txt-toc', text: TOC_TEXT_OLD },
    value: { blockId: 'txt-toc', text: TOC_TEXT },
  },
  {
    idempotencyKey: 'seed-hist-p4-paper',
    clientId: 'c-zhoumin', author: '周敏', pageNo: 4, field: 'paper', kind: 'set', outcome: 'applied',
    baseVersion: 0, createdAt: '2026-11-26T16:48:00+08:00',
    baselineValue: CATALOG.innerPaper,
    value: { grammage: 200, name: '哑粉纸', finish: '哑光', label: '200g 哑粉纸（产品页升级）' },
  },
  {
    idempotencyKey: 'seed-ann-p3',
    clientId: 'c-zhoumin', author: '周敏', pageNo: 3, field: 'ann:ann-seed-3', kind: 'annotation', outcome: 'applied',
    baseVersion: 0, createdAt: '2026-11-28T10:20:00+08:00',
    value: PAGES[2].annotations[0],
  },
  {
    idempotencyKey: 'seed-ann-p5',
    clientId: 'c-zhoumin', author: '周敏', pageNo: 5, field: 'ann:ann-seed-1', kind: 'annotation', outcome: 'applied',
    baseVersion: 0, createdAt: '2026-11-29T15:02:00+08:00',
    value: PAGES[4].annotations[0],
  },
  {
    idempotencyKey: 'seed-ann-p6',
    clientId: 'c-chenmo', author: '陈默', pageNo: 6, field: 'ann:ann-seed-2', kind: 'annotation', outcome: 'applied',
    baseVersion: 0, createdAt: '2026-11-30T09:41:00+08:00',
    value: PAGES[5].annotations[0],
  },
];
