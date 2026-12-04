// 本地模拟服务的数据层：二十四节气 + 药材 / 方剂 / 食单素材 + 默认页面工厂
// 纯 ESM，被 Vite 插件中间件与独立 mock 服务器共同复用

export const BRANDS = [
  { id: 'cinnabar', name: '朱砂', desc: '馆藏正红 · 经典中医' },
  { id: 'celadon', name: '青瓷', desc: '宋瓷青釉 · 清润平和' },
  { id: 'ochre', name: '赭金', desc: '馆藏赭石 · 博物馆品牌' },
  { id: 'indigo', name: '黛蓝', desc: '古籍黛蓝 · 沉静典雅' }
]

// 预览区三种主题预设（亮色/暗色 × 品牌主色）
export const THEME_PRESETS = [
  { id: 'paper-cinnabar', name: '宣纸朱砂', mode: 'light', brand: 'cinnabar', swatch: '#B23A30' },
  { id: 'ink-celadon', name: '墨韵青瓷', mode: 'dark', brand: 'celadon', swatch: '#5FB3A2' },
  { id: 'museum-ochre', name: '馆藏赭金', mode: 'light', brand: 'ochre', swatch: '#9A6B2F' }
]

export const SOLAR_TERMS = [
  { id: 'lichun', name: '立春', pinyin: 'Lìchūn', index: 1, season: '春', range: '2月3—5日', theme: '疏肝升阳 · 春生始发', lead: '立春为二十四节气之首，东风解冻，万物始生。养生重在顺应阳气升发，疏肝理气、防风御寒，使身心与天地一同"醒"来。' },
  { id: 'yushui', name: '雨水', pinyin: 'Yǔshuǐ', index: 2, season: '春', range: '2月18—20日', theme: '健脾祛湿 · 润物养脾', lead: '雨水时节降雪渐少、降雨渐多，湿气渐重。中医认为湿困脾土，此时宜健脾利湿、调养脾胃，少食生冷，护好肩颈与足部。' },
  { id: 'jingzhe', name: '惊蛰', pinyin: 'Jīngzhé', index: 3, season: '春', range: '3月5—7日', theme: '疏风清热 · 蛰虫初醒', lead: '惊蛰春雷始鸣，蛰虫惊醒，气温回升而风邪当令。起居宜早起缓行、舒展筋骨，饮食以清淡疏风、清热润燥为要。' },
  { id: 'chunfen', name: '春分', pinyin: 'Chūnfēn', index: 4, season: '春', range: '3月20—22日', theme: '阴阳平衡 · 疏肝和中', lead: '春分昼夜均分、寒暑相平，养生讲究"平衡"二字。饮食寒温适宜、起居规律有度，情志舒畅，使阴阳两气调和。' },
  { id: 'qingming', name: '清明', pinyin: 'Qīngmíng', index: 5, season: '春', range: '4月4—6日', theme: '清润养肝 · 踏青舒怀', lead: '清明气清景明，草木繁茂，正值踏青郊游之时。宜户外活动以畅达肝气，饮食宜清润，兼以疏风明目、柔肝养肺。' },
  { id: 'guyu', name: '谷雨', pinyin: 'Gǔyǔ', index: 6, season: '春', range: '4月19—21日', theme: '健脾化湿 · 雨生百谷', lead: '谷雨是春季最后一个节气，雨水丰沛、湿邪渐盛。养生当健脾化湿、防过敏与关节湿痛，饮食可佐以薏米、砂仁等化湿之品。' },
  { id: 'lixia', name: '立夏', pinyin: 'Lìxià', index: 7, season: '夏', range: '5月5—7日', theme: '养心安神 · 夏气通心', lead: '立夏标志夏季开始，阳气渐盛、心气当令。养生重在养心安神、午休小憩，饮食清淡，辅以生津益气之品，戒暴怒与过度劳累。' },
  { id: 'xiaoman', name: '小满', pinyin: 'Xiǎomǎn', index: 8, season: '夏', range: '5月20—22日', theme: '清热利湿 · 小满即安', lead: '小满时节气温升高、雨水盈满，湿热交蒸。宜清热利湿、清淡饮食，忌肥甘厚味与贪凉饮冷，起居注意防暑而不过用空调。' },
  { id: 'mangzhong', name: '芒种', pinyin: 'Mángzhòng', index: 9, season: '夏', range: '6月5—7日', theme: '祛湿解暑 · 忙而有度', lead: '芒种农忙，亦逢梅雨，湿热之气盛行。养生需防暑湿伤脾，及时补水、午间小憩，饮食以解暑化湿、健脾开胃为主。' },
  { id: 'xiazhi', name: '夏至', pinyin: 'Xiàzhì', index: 10, season: '夏', range: '6月21—22日', theme: '滋阴养心 · 冬至夏至', lead: '夏至日长之至、阳气最盛，然阴气始生。养生宜"春夏养阳"而不忘滋阴，避免大汗伤津，食苦酸以清心，静息以养神。' },
  { id: 'xiaoshu', name: '小暑', pinyin: 'Xiǎoshǔ', index: 11, season: '夏', range: '7月6—8日', theme: '清心解暑 · 少动多静', lead: '小暑倏忽温风至，暑热渐盛。此时宜静心避暑、起居有常，午间补觉，饮食以清热解暑、益气生津为法，切忌贪凉伤阳。' },
  { id: 'dashu', name: '大暑', pinyin: 'Dàshǔ', index: 12, season: '夏', range: '7月22—24日', theme: '清暑化湿 · 冬病夏治', lead: '大暑为一年最热之时，暑湿交蒸。养生重在清暑、化湿、益气，可借此时行冬病夏治，注意防暑降温与饮食卫生。' },
  { id: 'liqiu', name: '立秋', pinyin: 'Lìqiū', index: 13, season: '秋', range: '8月7—9日', theme: '润肺防燥 · 收敛神气', lead: '立秋暑去凉来，秋气始收敛，燥邪当令。养生宜早卧早起、收敛神气，饮食增酸少辛、滋阴润肺，"贴秋膘"亦须循序渐进。' },
  { id: 'chushu', name: '处暑', pinyin: 'Chǔshǔ', index: 14, season: '秋', range: '8月22—24日', theme: '润燥健脾 · 暑退凉生', lead: '处暑即"出暑"，暑气渐消而秋燥渐起，昼夜温差加大。宜润燥兼健脾，防"秋老虎"与凉燥，起居调整作息以应秋收。' },
  { id: 'bailu', name: '白露', pinyin: 'Báilù', index: 15, season: '秋', range: '9月7—9日', theme: '滋阴润肺 · 白露身不露', lead: '白露阴气渐重，露凝而白，凉燥明显。民谚"白露身不露"，宜注意添衣保暖、护好肚脐与足踝，饮食以润肺生津为主。' },
  { id: 'qiufen', name: '秋分', pinyin: 'Qiūfēn', index: 16, season: '秋', range: '9月22—24日', theme: '阴阳平衡 · 润养肺金', lead: '秋分昼夜再均，秋半而燥气盛。养生仍守平衡：润燥而不寒凉，温补而不燥热，情志安宁，运动平缓，以养收之气。' },
  { id: 'hanlu', name: '寒露', pinyin: 'Hánlù', index: 17, season: '秋', range: '10月8—9日', theme: '润燥暖胃 · 寒露水寒', lead: '寒露露气寒冷将凝结，燥邪转凉燥。宜润肺养胃、暖足护颈，少食辛辣，可适当进食温润之品，运动避免大汗淋漓。' },
  { id: 'shuangjiang', name: '霜降', pinyin: 'Shuāngjiàng', index: 18, season: '秋', range: '10月23—24日', theme: '健脾养胃 · 补冬前奏', lead: '霜降是秋季最后节气，天气渐寒、霜始降。养生重在健脾养胃、御寒保暖，为入冬进补打好底子，饮食可温润平补。' },
  { id: 'lidong', name: '立冬', pinyin: 'Lìdōng', index: 19, season: '冬', range: '11月7—8日', theme: '藏阳补肾 · 冬之始也', lead: '立冬水始冰、地始冻，万物收藏。养生顺应"冬藏"，早卧晚起、必待日光，重点养肾藏精、温补阳气，运动以温和为要。' },
  { id: 'xiaoxue', name: '小雪', pinyin: 'Xiǎoxuě', index: 20, season: '冬', range: '11月22—23日', theme: '温肾御寒 · 调神防郁', lead: '小雪寒气渐盛、降水凝雪，阳气潜藏。宜温肾御寒、早睡晚起，饮食温润进补，同时注意调畅情志，防范冬日情绪低落。' },
  { id: 'daxue', name: '大雪', pinyin: 'Dàxuě', index: 21, season: '冬', range: '12月6—8日', theme: '温阳散寒 · 进补正当时', lead: '大雪雪盛，阴气最盛而阳气深伏。正是温补良机，宜温阳散寒、补肾强筋，护好头足与后背，进补需辨证、忌盲目厚味。' },
  { id: 'dongzhi', name: '冬至', pinyin: 'Dōngzhì', index: 22, season: '冬', range: '12月21—23日', theme: '一阳初生 · 冬至大如年', lead: '冬至日短之至、阴气极而一阳生，自古为重要节令。养生当护阳藏精、静养休整，食冬至佳肴以温补，正如"冬至一阳生"。' },
  { id: 'xiaohan', name: '小寒', pinyin: 'Xiǎohán', index: 23, season: '冬', range: '1月5—7日', theme: '温中建肾 · 寒极将春', lead: '小寒正值"三九"前后，天气寒冷。宜温中散寒、补肾固本，注意头部、足部保暖，饮食可酌用姜、桂等温热之品。' },
  { id: 'dahan', name: '大寒', pinyin: 'Dàhán', index: 24, season: '冬', range: '1月20—21日', theme: '散寒固阳 · 辞旧迎新', lead: '大寒为二十四节气之末，寒极而春将至。养生仍以藏阳固肾为主，同时渐转疏肝，饮食温热而不燥，为来年生发蓄势。' }
]

export const HERBS = [
  { id: 'h-bohe', name: '薄荷', pinyin: 'Bòhe', category: '解表药', nature: '凉', flavor: '辛', meridian: '肺、肝', efficacy: '疏散风热，清利头目，利咽透疹', desc: '辛凉轻清，善治风热感冒、头痛目赤、咽喉肿痛，春夏家常代茶可清头目。', caution: '体虚多汗者不宜久服。', seasons: ['春', '夏'] },
  { id: 'h-juhua', name: '菊花', pinyin: 'Júhuā', category: '解表药', nature: '微寒', flavor: '甘、苦', meridian: '肺、肝', efficacy: '散风清热，平肝明目，清热解毒', desc: '杭白菊、贡菊皆为清润佳品，长于清肝明目，适合久坐用眼、秋燥头痛者。', caution: '脾胃虚寒、易腹泻者宜配枸杞或少量饮用。', seasons: ['春', '秋'] },
  { id: 'h-sangye', name: '桑叶', pinyin: 'Sāngyè', category: '解表药', nature: '寒', flavor: '苦、甘', meridian: '肺、肝', efficacy: '疏散风热，清肺润燥，清肝明目', desc: '经霜桑叶润燥之功尤胜，为秋燥咳嗽、风热目赤常用之品。', caution: '性寒，虚寒咳嗽者慎用。', seasons: ['秋'] },
  { id: 'h-jinyinhua', name: '金银花', pinyin: 'Jīnyínhuā', category: '清热药', nature: '寒', flavor: '甘', meridian: '肺、心、胃', efficacy: '清热解毒，疏散风热', desc: '"药铺小神仙"，痈肿疔疮、风热初起、咽痛口渴皆宜，春夏常备。', caution: '性寒，脾胃虚寒及经期不宜。', seasons: ['春', '夏'] },
  { id: 'h-lianqiao', name: '连翘', pinyin: 'Liánqiáo', category: '清热药', nature: '微寒', flavor: '苦', meridian: '肺、心、小肠', efficacy: '清热解毒，消肿散结，疏散风热', desc: '疮家圣药，与金银花相须为用，温病初起、瘰疬肿结常用。', caution: '气虚脓清者不宜。', seasons: ['春', '夏'] },
  { id: 'h-zisu', name: '紫苏叶', pinyin: 'Zǐsūyè', category: '解表药', nature: '温', flavor: '辛', meridian: '肺、脾', efficacy: '解表散寒，行气和胃，解鱼蟹毒', desc: '风寒感冒兼胸闷呕吐、食鱼蟹后不适，皆可佐用；鲜叶入馔亦是时令风味。', caution: '温病气弱、多汗者慎用。', seasons: ['冬', '春'] },
  { id: 'h-shengjiang', name: '生姜', pinyin: 'Shēngjiāng', category: '解表药', nature: '温', flavor: '辛', meridian: '肺、脾、胃', efficacy: '解表散寒，温中止呕，化痰止咳', desc: '"呕家圣药"，受寒饮姜糖水、烹饪去腥温中，四季厨房皆备。', caution: '阴虚火旺、痔疮目疾者不宜多食。', seasons: ['春', '夏', '秋', '冬'] },
  { id: 'h-guizhi', name: '桂枝', pinyin: 'Guìzhī', category: '解表药', nature: '温', flavor: '辛、甘', meridian: '心、肺、膀胱', efficacy: '发汗解肌，温通经脉，助阳化气', desc: '桂枝汤君药，善治风寒表虚、肢冷经脉痹痛，冬日温通要药。', caution: '温热病、阴虚阳盛者忌用。', seasons: ['冬'] },
  { id: 'h-huangqi', name: '黄芪', pinyin: 'Huángqí', category: '补益药', nature: '微温', flavor: '甘', meridian: '肺、脾', efficacy: '补气升阳，固表止汗，利水消肿', desc: '补气之长，表虚自汗、易感冒、倦怠乏力者宜之，冬令炖汤常用。', caution: '感冒发热、实证热证期间暂停。', seasons: ['秋', '冬'] },
  { id: 'h-dangshen', name: '党参', pinyin: 'Dǎngshēn', category: '补益药', nature: '平', flavor: '甘', meridian: '脾、肺', efficacy: '健脾益肺，养血生津', desc: '药力和缓，可代人参用于脾肺气虚、食少倦怠、气血不足，食疗宜之。', caution: '气滞、怒火盛者慎用。', seasons: ['秋', '冬'] },
  { id: 'h-gouqi', name: '枸杞子', pinyin: 'Gǒuqǐ', category: '补益药', nature: '平', flavor: '甘', meridian: '肝、肾', efficacy: '滋补肝肾，益精明目', desc: '药食同源代表，熬夜眼干、腰膝酸软者可嚼食、泡茶、入粥。', caution: '感冒发热、脾虚便溏者不宜过量。', seasons: ['春', '秋', '冬'] },
  { id: 'h-maidong', name: '麦冬', pinyin: 'Màidōng', category: '补益药', nature: '微寒', flavor: '甘、微苦', meridian: '心、肺、胃', efficacy: '养阴生津，润肺清心', desc: '秋燥咽干、干咳少痰、心烦不眠常用，配乌梅、甘草可生津。', caution: '脾胃虚寒、痰湿咳嗽者慎用。', seasons: ['秋'] },
  { id: 'h-baihe', name: '百合', pinyin: 'Bǎihé', category: '补益药', nature: '寒', flavor: '甘', meridian: '心、肺', efficacy: '养阴润肺，清心安神', desc: '百合羹、百合粥清润可口，燥咳、虚烦失眠者宜，鲜品尤佳。', caution: '风寒咳嗽、中寒便溏者不宜。', seasons: ['秋'] },
  { id: 'h-shanyao', name: '山药', pinyin: 'Shānyào', category: '补益药', nature: '平', flavor: '甘', meridian: '脾、肺、肾', efficacy: '补脾养胃，生津益肺，补肾涩精', desc: '性平不燥，老少皆宜，蒸食、煮粥、炖汤皆可，为平补脾胃佳品。', caution: '湿盛腹胀、便秘者不宜单食过量。', seasons: ['春', '秋', '冬'] },
  { id: 'h-fuling', name: '茯苓', pinyin: 'Fúlíng', category: '利水渗湿药', nature: '平', flavor: '甘、淡', meridian: '心、脾、肾', efficacy: '利水渗湿，健脾宁心', desc: '四时皆宜的健脾祛湿要药，茯苓糕、茯苓粥经典，脾虚湿盛、心悸失眠者宜。', caution: '阴虚津亏、口干者慎用。', seasons: ['春', '夏', '长夏', '秋'] },
  { id: 'h-yiyiren', name: '薏苡仁', pinyin: 'Yìyǐrén', category: '利水渗湿药', nature: '凉', flavor: '甘、淡', meridian: '脾、胃、肺', efficacy: '利水渗湿，健脾止泻，除痹排脓', desc: '湿热季节煮粥、打粉皆宜，炒用减其寒性，脾虚便溏者宜炒薏米。', caution: '孕妇慎用；津液不足者不宜久服。', seasons: ['夏', '长夏'] },
  { id: 'h-chenpi', name: '陈皮', pinyin: 'Chénpí', category: '理气药', nature: '温', flavor: '辛、苦', meridian: '脾、肺', efficacy: '理气健脾，燥湿化痰', desc: '"陈皮宜陈"，年份越久越和，入膳、泡茶可解油腻、化痰湿。', caution: '阴虚燥咳、气虚者不宜过量。', seasons: ['春', '夏', '秋', '冬'] },
  { id: 'h-meiguihua', name: '玫瑰花', pinyin: 'Méiguīhuā', category: '理气药', nature: '温', flavor: '甘、微苦', meridian: '肝、脾', efficacy: '行气解郁，和血止痛', desc: '春日花茶代表，情志不舒、胸胁胀闷、月经不调者宜，香气悦神。', caution: '月经量多者经期不宜。', seasons: ['春'] },
  { id: 'h-shanzha', name: '山楂', pinyin: 'Shānzhā', category: '消食药', nature: '微温', flavor: '酸、甘', meridian: '脾、胃、肝', efficacy: '消食健胃，行气散瘀，化浊降脂', desc: '消油腻肉积第一品，霜降前后红果上市，泡水、煮食皆宜。', caution: '胃酸过多、胃溃疡及孕妇慎用。', seasons: ['秋'] },
  { id: 'h-lianzi', name: '莲子', pinyin: 'Liánzǐ', category: '收涩药', nature: '平', flavor: '甘、涩', meridian: '脾、肾、心', efficacy: '补脾止泻，益肾涩精，养心安神', desc: '莲之实，清心安神，粥羹中常见，脾虚泄泻、夜寐不安者宜。', caution: '大便燥结者不宜多食。', seasons: ['夏', '秋'] },
  { id: 'h-longyanrou', name: '龙眼肉', pinyin: 'Lóngyǎnròu', category: '补益药', nature: '温', flavor: '甘', meridian: '心、脾', efficacy: '补益心脾，养血安神', desc: '即桂圆肉，冬日温补心脾，劳心耗血、心悸失眠者可食，亦入药膳。', caution: '痰火内盛、糖尿病者不宜多食。', seasons: ['冬'] },
  { id: 'h-dazao', name: '大枣', pinyin: 'Dàzǎo', category: '补益药', nature: '温', flavor: '甘', meridian: '脾、胃、心', efficacy: '补中益气，养血安神', desc: '"一日食三枣，百岁不显老"，调和诸药、入膳增甜，冬令粥汤常备。', caution: '湿盛脘胀、糖尿病者适量。', seasons: ['春', '冬'] },
  { id: 'h-rougui', name: '肉桂', pinyin: 'Ròuguì', category: '温里药', nature: '大热', flavor: '辛、甘', meridian: '肾、脾、心、肝', efficacy: '补火助阳，引火归元，散寒止痛', desc: '冬日温补肾阳要药，少量入红茶、炖肉可暖身，气味浓烈宜少量。', caution: '阴虚火旺、实热、孕妇忌用。', seasons: ['冬'] },
  { id: 'h-ganjiang', name: '干姜', pinyin: 'Gānjiāng', category: '温里药', nature: '热', flavor: '辛', meridian: '脾、胃、肾、心、肺', efficacy: '温中散寒，回阳通脉，温肺化饮', desc: '干姜守而不走，脾胃虚寒、冷痛吐泻、冬日寒饮咳喘者宜。', caution: '阴虚内热、血热妄行者忌用。', seasons: ['冬'] },
  { id: 'h-huoxiang', name: '广藿香', pinyin: 'Guǎnghuòxiāng', category: '化湿药', nature: '微温', flavor: '辛', meridian: '脾、胃、肺', efficacy: '芳香化湿，和中止呕，发表解暑', desc: '暑湿感冒、脘痞呕吐、舌苔厚腻之要药，藿香正气散君药。', caution: '阴虚血燥者慎用。', seasons: ['夏', '长夏'] },
  { id: 'h-sharen', name: '砂仁', pinyin: 'Shārén', category: '化湿药', nature: '温', flavor: '辛', meridian: '脾、胃、肾', efficacy: '化湿开胃，温脾止泻，理气安胎', desc: '入膳后下，香气醒脾，湿阻中焦、食少腹胀、夏日凉菜蘸料皆宜。', caution: '阴虚有热者慎用。', seasons: ['夏', '长夏'] },
  { id: 'h-xingren', name: '苦杏仁', pinyin: 'Kǔxìngrén', category: '化痰止咳药', nature: '微温', flavor: '苦（有小毒）', meridian: '肺、大肠', efficacy: '降气止咳平喘，润肠通便', desc: '秋燥咳嗽、肠燥便秘常用，须炮制后使用且不可过量；甜杏仁可入食。', caution: '苦杏仁有小毒，须遵炮制与剂量。', seasons: ['秋'] },
  { id: 'h-chuanbeimu', name: '川贝母', pinyin: 'Chuānbèimǔ', category: '化痰止咳药', nature: '微寒', flavor: '苦、甘', meridian: '肺、心', efficacy: '清热润肺，化痰止咳，散结消痈', desc: '川贝炖雪梨为秋燥经典食疗，燥咳无痰、痰少咽干者宜。', caution: '寒痰、湿痰者不宜；不宜与乌头类同用。', seasons: ['秋'] },
  { id: 'h-pipaye', name: '枇杷叶', pinyin: 'Pípáyè', category: '化痰止咳药', nature: '微寒', flavor: '苦', meridian: '肺、胃', efficacy: '清肺止咳，降逆止呕', desc: '刷毛蜜炙后煎水，肺热咳嗽、胃热呕逆常用，秋日枇杷浑身是宝。', caution: '必须去毛；胃寒呕吐者慎用。', seasons: ['秋'] },
  { id: 'h-gancao', name: '甘草', pinyin: 'Gāncǎo', category: '补益药', nature: '平', flavor: '甘', meridian: '心、肺、脾、胃', efficacy: '补脾益气，清热解毒，祛痰止咳，调和诸药', desc: '"国老"调和百药，甜润和中，汤包、酸梅汤中常见。', caution: '长期大量服用可致水肿，高血压者注意。', seasons: ['春', '夏', '秋', '冬'] },
  { id: 'h-danggui', name: '当归', pinyin: 'Dāngguī', category: '补益药', nature: '温', flavor: '甘、辛', meridian: '肝、心、脾', efficacy: '补血活血，调经止痛，润肠通便', desc: '妇科补血圣药，冬日当归生姜羊肉汤温而不燥，血虚畏寒者宜。', caution: '湿盛腹胀、便溏者慎用。', seasons: ['冬'] },
  { id: 'h-baizhu', name: '白术', pinyin: 'Báizhú', category: '补益药', nature: '温', flavor: '苦、甘', meridian: '脾、胃', efficacy: '健脾益气，燥湿利水，止汗安胎', desc: '健脾燥湿要药，与黄芪、防风同用为玉屏风散，脾虚湿困者宜。', caution: '阴虚燥渴、气滞胀闷者不宜。', seasons: ['长夏', '秋'] },
  { id: 'h-fangfeng', name: '防风', pinyin: 'Fángfēng', category: '解表药', nature: '温', flavor: '辛、甘', meridian: '膀胱、肝、脾', efficacy: '祛风解表，胜湿止痛，止痉', desc: '"风药中之润剂"，御风邪、固表止汗，玉屏风散组成之一。', caution: '血虚发痉、阴虚火旺者慎用。', seasons: ['春', '冬'] },
  { id: 'h-wuweizi', name: '五味子', pinyin: 'Wǔwèizǐ', category: '收涩药', nature: '温', flavor: '酸、甘', meridian: '肺、心、肾', efficacy: '收敛固涩，益气生津，补肾宁心', desc: '五味俱全以酸为主，生脉散要药，暑伤心气、汗多口渴、久咳者宜。', caution: '表邪未解、实热者不宜。', seasons: ['夏', '秋'] },
  { id: 'h-chaihu', name: '柴胡', pinyin: 'Cháihú', category: '解表药', nature: '微寒', flavor: '苦、辛', meridian: '肝、胆', efficacy: '疏散退热，疏肝解郁，升举阳气', desc: '疏肝解郁第一要药，逍遥散君药，春日情志不畅、胸胁苦满常用。', caution: '肝阳上亢、阴虚火旺者慎用。', seasons: ['春'] },
  { id: 'h-suanzaoren', name: '酸枣仁', pinyin: 'Suānzǎorén', category: '安神药', nature: '平', flavor: '甘、酸', meridian: '肝、胆、心', efficacy: '养心补肝，宁心安神，敛汗生津', desc: '"东方睡果"，炒用安神为佳，虚烦不眠、惊悸多梦、冬夜难眠者宜。', caution: '实邪郁火者慎用。', seasons: ['秋', '冬'] }
]

export const FORMULAS = [
  { id: 'f-yinqiao', name: '银翘散', pinyin: 'Yínqiào Sǎn', source: '清·《温病条辨》', category: '解表剂', seasons: ['春', '夏'], efficacy: '辛凉透表，清热解毒', indication: '温病初起，发热微恶风寒、无汗或汗出不畅、头痛口渴、咳嗽咽痛。', composition: ['金银花 9g', '连翘 9g', '薄荷 6g（后下）', '荆芥穗 5g', '淡豆豉 6g', '牛蒡子 9g', '桔梗 6g', '淡竹叶 4g', '生甘草 5g'], usage: '水煎服，香气大出即取，勿过煎；温服取微汗。', caution: '风寒感冒恶寒重、无热象者不宜。', herbIds: ['h-jinyinhua', 'h-lianqiao', 'h-bohe', 'h-gancao'] },
  { id: 'f-sangju', name: '桑菊饮', pinyin: 'Sāngjú Yǐn', source: '清·《温病条辨》', category: '解表剂', seasons: ['春', '秋'], efficacy: '疏风清热，宣肺止咳', indication: '风温初起，但咳、身热不甚、口微渴，为"辛凉轻剂"。', composition: ['桑叶 7.5g', '菊花 3g', '杏仁 6g', '连翘 5g', '薄荷 2.5g（后下）', '桔梗 6g', '甘草 2.5g', '芦根 6g'], usage: '水煎温服，日一剂，分两次。', caution: '咳嗽属寒痰、湿痰者不宜。', herbIds: ['h-sangye', 'h-juhua', 'h-xingren', 'h-bohe', 'h-gancao'] },
  { id: 'f-yupingfeng', name: '玉屏风散', pinyin: 'Yùpíngfēng Sǎn', source: '元·《医方类聚》', category: '补益剂', seasons: ['冬', '春'], efficacy: '益气固表止汗', indication: '表虚自汗，色白㿠白、易感风邪、肢软乏力，常用于反复感冒体质调理。', composition: ['黄芪 30g', '白术 15g', '防风 6g'], usage: '研末冲服或水煎服；亦可作药膳炖鸡，连服数周。', caution: '感冒发热期间暂停；阴虚盗汗者非所宜。', herbIds: ['h-huangqi', 'h-baizhu', 'h-fangfeng'] },
  { id: 'f-guizhi', name: '桂枝汤', pinyin: 'Guìzhī Tāng', source: '东汉·《伤寒论》', category: '解表剂', seasons: ['冬'], efficacy: '解肌发表，调和营卫', indication: '外感风寒表虚证，头痛发热、汗出恶风、鼻鸣干呕。', composition: ['桂枝 9g', '芍药 9g', '生姜 9g', '大枣 12枚', '炙甘草 6g'], usage: '水煎温服，服后啜热稀粥以助药力，温覆取微汗。', caution: '表实无汗、湿热内蕴及温病发热者忌用。', herbIds: ['h-guizhi', 'h-shengjiang', 'h-dazao', 'h-gancao'] },
  { id: 'f-sijunzi', name: '四君子汤', pinyin: 'Sìjūnzǐ Tāng', source: '宋·《太平惠民和剂局方》', category: '补益剂', seasons: ['春', '秋', '冬'], efficacy: '益气健脾', indication: '脾胃气虚证，面色萎白、语声低微、食少便溏、四肢乏力。', composition: ['党参（人参）9g', '白术 9g', '茯苓 9g', '炙甘草 6g'], usage: '水煎服；亦可加粳米、红枣煮粥调养。', caution: '阴虚火旺、湿热食积者不宜单用。', herbIds: ['h-dangshen', 'h-baizhu', 'h-fuling', 'h-gancao'] },
  { id: 'f-shenling', name: '参苓白术散', pinyin: 'Shēnlíng Báizhú Sǎn', source: '宋·《太平惠民和剂局方》', category: '补益剂', seasons: ['长夏', '秋'], efficacy: '益气健脾，渗湿止泻', indication: '脾虚湿盛，食少便溏、四肢乏力、胸脘痞闷，亦治湿浊带下。', composition: ['党参 12g', '茯苓 12g', '白术 12g', '山药 15g', '莲子 10g', '白扁豆 10g', '薏苡仁 15g', '砂仁 3g（后下）', '桔梗 6g', '甘草 6g'], usage: '散剂每服 6—9g，枣汤送下；或水煎服。', caution: '湿热泄泻、阴虚燥结者慎用。', herbIds: ['h-shanyao', 'h-lianzi', 'h-yiyiren', 'h-sharen', 'h-fuling'] },
  { id: 'f-shengmai', name: '生脉散', pinyin: 'Shēngmài Sǎn', source: '金·《医学启源》', category: '补益剂', seasons: ['夏'], efficacy: '益气生津，敛阴止汗', indication: '暑热耗气伤津，体倦气短、咽干口渴、汗多，或久咳肺虚。', composition: ['人参（党参代）9g', '麦冬 9g', '五味子 6g'], usage: '水煎代茶，暑天可加西瓜翠衣；气阴两虚者宜。', caution: '外感发热、暑湿盛而无虚象者不宜。', herbIds: ['h-dangshen', 'h-maidong', 'h-wuweizi'] },
  { id: 'f-huoxiang', name: '藿香正气散', pinyin: 'Huòxiāng Zhèngqì Sǎn', source: '宋·《太平惠民和剂局方》', category: '祛湿剂', seasons: ['夏', '长夏'], efficacy: '解表化湿，理气和中', indication: '外感风寒、内伤湿滞，霍乱吐泻、恶寒发热、胸膈满闷、脘腹疼痛。', composition: ['藿香 9g', '紫苏 6g', '白芷 6g', '大腹皮 6g', '茯苓 9g', '白术 9g', '陈皮 6g', '厚朴 6g', '半夏曲 6g', '桔梗 6g', '甘草 5g', '生姜 3片', '大枣 2枚'], usage: '水煎服；成药有藿香正气水/胶囊，水剂含酒精，驾车者选胶囊。', caution: '风热感冒、阴虚火旺者不宜。', herbIds: ['h-huoxiang', 'h-zisu', 'h-fuling', 'h-baizhu', 'h-chenpi'] },
  { id: 'f-baihegujin', name: '百合固金汤', pinyin: 'Bǎihé Gùjīn Tāng', source: '明·《慎斋遗书》', category: '补益剂', seasons: ['秋'], efficacy: '滋养肺肾，止咳化痰', indication: '肺肾阴亏、虚火上炎，咳嗽气喘、痰中带血、咽喉燥痛、手足心热。', composition: ['百合 12g', '生地 12g', '熟地 12g', '麦冬 9g', '玄参 6g', '当归 6g', '白芍 6g', '桔梗 6g', '川贝母 6g', '甘草 3g'], usage: '水煎服，饭后温服。', caution: '脾虚便溏、痰湿咳嗽者慎用。', herbIds: ['h-baihe', 'h-maidong', 'h-chuanbeimu', 'h-danggui', 'h-gancao'] },
  { id: 'f-qingzao', name: '清燥救肺汤', pinyin: 'Qīngzào Jiùfèi Tāng', source: '清·《医门法律》', category: '治燥剂', seasons: ['秋'], efficacy: '清燥润肺，养阴益气', indication: '温燥伤肺，头痛身热、干咳无痰、气逆而喘、咽干鼻燥。', composition: ['桑叶 9g', '石膏 15g（先煎）', '甘草 3g', '人参 3g', '胡麻仁 9g', '阿胶 6g（烊化）', '麦冬 9g', '杏仁 6g', '枇杷叶 9g（去毛）'], usage: '水煎服，阿胶烊化兑入。', caution: '凉燥、痰湿者不宜；脾胃虚寒者减量。', herbIds: ['h-sangye', 'h-xingren', 'h-pipaye', 'h-maidong', 'h-gancao'] },
  { id: 'f-danggui-yangrou', name: '当归生姜羊肉汤', pinyin: 'Dāngguī Shēngjiāng Yángròu Tāng', source: '东汉·《金匮要略》', category: '食疗温里', seasons: ['冬'], efficacy: '温中补血，散寒补虚', indication: '血虚有寒，腹中冷痛、畏寒肢冷、产后虚寒、冬日手足不温。', composition: ['当归 15g', '生姜 30g', '羊肉 500g', '食盐适量'], usage: '羊肉焯水后与当归、生姜同炖至肉烂，喝汤食肉，冬至、大雪前后尤宜。', caution: '湿热体质、感冒发热、上火口疮者暂不宜。', herbIds: ['h-danggui', 'h-shengjiang'] },
  { id: 'f-lizhong', name: '理中丸（汤）', pinyin: 'Lǐzhōng Wán', source: '东汉·《伤寒论》', category: '温里剂', seasons: ['冬'], efficacy: '温中祛寒，补气健脾', indication: '脾胃虚寒，脘腹冷痛、喜温喜按、呕吐便溏、畏寒肢冷。', composition: ['人参（党参代）9g', '干姜 9g', '白术 9g', '炙甘草 9g'], usage: '丸剂每服 9g；汤剂水煎温服。', caution: '湿热内蕴、阴虚火旺者忌用。', herbIds: ['h-ganjiang', 'h-baizhu', 'h-dangshen', 'h-gancao'] },
  { id: 'f-suanzaoren', name: '酸枣仁汤', pinyin: 'Suānzǎorén Tāng', source: '东汉·《金匮要略》', category: '安神剂', seasons: ['秋', '冬'], efficacy: '养血安神，清热除烦', indication: '肝血不足、虚热内扰，虚烦不得眠、心悸盗汗、头目眩晕。', composition: ['炒酸枣仁 15g', '甘草 3g', '知母 9g', '茯苓 9g', '川芎 6g'], usage: '水煎睡前温服；酸枣仁宜炒用捣碎。', caution: '实热扰心、痰食内滞之失眠非宜。', herbIds: ['h-suanzaoren', 'h-fuling', 'h-gancao'] },
  { id: 'f-xiaoyao', name: '逍遥散', pinyin: 'Xiāoyáo Sǎn', source: '宋·《太平惠民和剂局方》', category: '疏肝剂', seasons: ['春'], efficacy: '疏肝解郁，养血健脾', indication: '肝郁血虚脾弱，两胁作痛、头痛目眩、神疲食少、月经不调、情志抑郁。', composition: ['柴胡 9g', '当归 9g', '白芍 9g', '白术 9g', '茯苓 9g', '甘草 6g', '薄荷 3g（后下）', '生姜 3片'], usage: '水煎服；成药有逍遥丸，情志不舒时节可在医师指导下选用。', caution: '肝郁化火明显者宜加味逍遥散；孕妇遵医嘱。', herbIds: ['h-chaihu', 'h-danggui', 'h-baizhu', 'h-fuling', 'h-bohe', 'h-shengjiang', 'h-gancao'] }
]

export const FOODS = [
  { id: 'fd-sp1', name: '春笋荠菜粥', kind: '粥品', season: '春', ingredients: '春笋、荠菜、粳米', effect: '疏肝健脾，清解春困' },
  { id: 'fd-sp2', name: '玫瑰枸杞茶', kind: '茶饮', season: '春', ingredients: '玫瑰花、枸杞子', effect: '疏肝解郁，养血明目' },
  { id: 'fd-sp3', name: '韭菜炒鸡蛋', kind: '菜肴', season: '春', ingredients: '韭菜、鸡蛋', effect: '温阳生发，助阳气升发' },
  { id: 'fd-sp4', name: '菠菜猪肝汤', kind: '汤羹', season: '春', ingredients: '菠菜、猪肝、姜丝', effect: '养血柔肝，补充铁质' },
  { id: 'fd-sp5', name: '香椿拌豆腐', kind: '菜肴', season: '春', ingredients: '香椿、嫩豆腐', effect: '清热理气，时令尝鲜' },
  { id: 'fd-sp6', name: '红枣山药糕', kind: '糕点', season: '春', ingredients: '山药、红枣、糯米粉', effect: '健脾养胃，甘甜和中' },
  { id: 'fd-sp7', name: '薄荷绿豆汤', kind: '汤羹', season: '春', ingredients: '薄荷、绿豆、冰糖', effect: '疏风清热，清利头目' },
  { id: 'fd-su1', name: '荷叶薏米粥', kind: '粥品', season: '夏', ingredients: '鲜荷叶、炒薏苡仁、粳米', effect: '清暑利湿，健脾轻身' },
  { id: 'fd-su2', name: '古法酸梅汤', kind: '茶饮', season: '夏', ingredients: '乌梅、山楂、甘草、陈皮、冰糖', effect: '生津止渴，消食解暑' },
  { id: 'fd-su3', name: '藿香烧鲫鱼', kind: '菜肴', season: '夏', ingredients: '藿香叶、鲫鱼', effect: '化湿和中，醒脾开胃' },
  { id: 'fd-su4', name: '冬瓜莲子汤', kind: '汤羹', season: '夏', ingredients: '冬瓜、莲子、海米', effect: '清热利水，清心健脾' },
  { id: 'fd-su5', name: '苦瓜炒蛋', kind: '菜肴', season: '夏', ingredients: '苦瓜、鸡蛋', effect: '清心降火，缓解暑烦' },
  { id: 'fd-su6', name: '绿豆百合羹', kind: '汤羹', season: '夏', ingredients: '绿豆、鲜百合', effect: '清心安神，解暑除烦' },
  { id: 'fd-su7', name: '砂仁陈皮茶', kind: '茶饮', season: '夏', ingredients: '砂仁、陈皮', effect: '理气化湿，改善暑天纳呆' },
  { id: 'fd-au1', name: '银耳百合莲子羹', kind: '汤羹', season: '秋', ingredients: '银耳、百合、莲子、冰糖', effect: '润肺安神，滋阴润燥' },
  { id: 'fd-au2', name: '川贝雪梨炖冰糖', kind: '甜品', season: '秋', ingredients: '雪梨、川贝母粉、冰糖', effect: '润燥止咳，化痰利咽' },
  { id: 'fd-au3', name: '山药枸杞粥', kind: '粥品', season: '秋', ingredients: '山药、枸杞子、粳米', effect: '健脾润肺，平补不燥' },
  { id: 'fd-au4', name: '山楂陈皮饮', kind: '茶饮', season: '秋', ingredients: '山楂、陈皮、麦芽糖', effect: '消食理气，化解秋补油腻' },
  { id: 'fd-au5', name: '杏仁露', kind: '饮品', season: '秋', ingredients: '甜杏仁、糯米、冰糖', effect: '润肺降气，润肤通便' },
  { id: 'fd-au6', name: '枇杷叶蜂蜜水', kind: '茶饮', season: '秋', ingredients: '蜜炙枇杷叶、蜂蜜', effect: '清肺止咳，和胃降逆' },
  { id: 'fd-au7', name: '莲藕排骨汤', kind: '汤羹', season: '秋', ingredients: '莲藕、排骨、生姜', effect: '养阴润燥，健脾养血' },
  { id: 'fd-wi1', name: '当归生姜羊肉汤', kind: '汤羹', season: '冬', ingredients: '当归、生姜、羊肉', effect: '温阳散寒，补血补虚' },
  { id: 'fd-wi2', name: '桂圆红枣粥', kind: '粥品', season: '冬', ingredients: '龙眼肉、大枣、粳米', effect: '补益心脾，养血安神' },
  { id: 'fd-wi3', name: '黄芪炖母鸡', kind: '菜肴', season: '冬', ingredients: '黄芪、母鸡、红枣', effect: '补气固表，增强御寒' },
  { id: 'fd-wi4', name: '肉桂红茶', kind: '茶饮', season: '冬', ingredients: '红茶、肉桂小段、红糖', effect: '温肾助阳，暖手暖足' },
  { id: 'fd-wi5', name: '黑芝麻核桃糊', kind: '甜品', season: '冬', ingredients: '黑芝麻、核桃仁、糯米', effect: '补肾益精，乌发润肠' },
  { id: 'fd-wi6', name: '山药羊肉汤', kind: '汤羹', season: '冬', ingredients: '山药、羊肉、葱姜', effect: '温补脾肾，暖胃御寒' },
  { id: 'fd-wi7', name: '板栗烧鸡', kind: '菜肴', season: '冬', ingredients: '板栗、鸡肉、香菇', effect: '补肾强筋，益气养血' }
]

export const LIFESTYLE = {
  春: {
    dos: ['夜卧早起，广步于庭，晨起舒展筋骨、慢走或八段锦', '衣着"上薄下厚"，颈背与脚踝注意防风，不急脱冬衣', '调畅情志，多踏青赏花，保持心情舒展豁达', '饮食省酸增甘，多食时令青蔬与芽苗，养护脾胃', '规律午睡 15—30 分钟，化解春困'],
    donts: ['忌骤减衣物、迎风大汗后受凉', '忌暴怒抑郁，情绪郁结最伤肝气', '忌过食酸收、油腻与生冷，阻碍阳气升发', '忌久卧久坐、熬夜耗伤肝血']
  },
  夏: {
    dos: ['夜卧早起，午间小憩 20—40 分钟以养心气', '及时补充温水或淡盐水，少量多次', '居室通风，空调温度不低于 26℃，避免直吹', '运动选清晨或傍晚，以散步、太极、游泳为宜', '饮食清淡，适当食用苦味与酸味食物清心生津'],
    donts: ['忌贪食冰饮冷食，损伤脾阳', '忌长时间吹空调、冷水冲淋', '忌烈日下剧烈运动致大汗亡津', '忌饮食不洁、隔夜饭菜与过量夜宵']
  },
  秋: {
    dos: ['早卧早起，与鸡俱兴，保证睡眠以收敛神气', '随气温添衣，注意腹部、颈后与足踝保暖', '多做深呼吸、扩胸运动，练习秋季度舒缓功法', '饮食滋阴润燥，银耳、百合、雪梨、蜂蜜可常伴', '保持情绪安宁，登高远眺以解秋悲'],
    donts: ['忌辛辣燥热、烧烤烈酒，加重秋燥', '忌剧烈运动到大汗淋漓，耗散津气', '忌"秋冻"过度，老人儿童及体弱者及时添衣', '忌悲秋情绪放任，久郁伤肺']
  },
  冬: {
    dos: ['早卧晚起，必待日光，等日出后再晨练', '重点保暖头、颈、背、足，外出戴帽围巾', '睡前温水泡脚 15 分钟，可加生姜或艾叶', '进补先健脾胃，羊肉、核桃、黑芝麻等温润为佳', '运动以八段锦、快走、瑜伽为主，微汗即止', '多晒太阳、多与亲友交流，防范冬季情志低落'],
    donts: ['忌晨练过早、大雾天户外锻炼', '忌大汗运动后吹风，阳气外泄', '忌盲目堆砌名贵补品、不分体质乱补', '忌过食生冷与苦寒，损伤肾阳', '忌久坐不动、长期闭户不出']
  }
}

// 每个节气的选题预设：精选药材、方剂与食单（食单可由季节池按序补足）
export const TERM_PRESETS = {
  lichun: { herbs: ['h-meiguihua', 'h-chenpi', 'h-bohe', 'h-shanyao'], formula: 'f-xiaoyao', foods: ['fd-sp2', 'fd-sp1', 'fd-sp3', 'fd-sp6', 'fd-sp5'] },
  yushui: { herbs: ['h-shanyao', 'h-fuling', 'h-chenpi', 'h-dazao'], formula: 'f-sijunzi', foods: ['fd-sp6', 'fd-sp1', 'fd-sp4', 'fd-sp3', 'fd-sp7'] },
  jingzhe: { herbs: ['h-juhua', 'h-sangye', 'h-bohe', 'h-jinyinhua'], formula: 'f-sangju', foods: ['fd-sp7', 'fd-sp2', 'fd-sp5', 'fd-sp1', 'fd-sp4'] },
  chunfen: { herbs: ['h-meiguihua', 'h-gouqi', 'h-chenpi', 'h-shanyao'], formula: 'f-xiaoyao', foods: ['fd-sp2', 'fd-sp4', 'fd-sp6', 'fd-sp3', 'fd-sp1'] },
  qingming: { herbs: ['h-juhua', 'h-sangye', 'h-bohe', 'h-gancao'], formula: 'f-sangju', foods: ['fd-sp5', 'fd-sp7', 'fd-sp2', 'fd-sp4', 'fd-sp1'] },
  guyu: { herbs: ['h-huoxiang', 'h-sharen', 'h-yiyiren', 'h-fuling'], formula: 'f-shenling', foods: ['fd-sp1', 'fd-sp6', 'fd-sp3', 'fd-sp4', 'fd-sp2'] },
  lixia: { herbs: ['h-bohe', 'h-jinyinhua', 'h-gancao', 'h-lianzi'], formula: 'f-shengmai', foods: ['fd-su2', 'fd-su6', 'fd-su1', 'fd-su5', 'fd-su4'] },
  xiaoman: { herbs: ['h-yiyiren', 'h-fuling', 'h-chenpi', 'h-huoxiang'], formula: 'f-huoxiang', foods: ['fd-su1', 'fd-su7', 'fd-su4', 'fd-su5', 'fd-su2'] },
  mangzhong: { herbs: ['h-huoxiang', 'h-sharen', 'h-yiyiren', 'h-jinyinhua'], formula: 'f-huoxiang', foods: ['fd-su3', 'fd-su7', 'fd-su1', 'fd-su4', 'fd-su6'] },
  xiazhi: { herbs: ['h-maidong', 'h-lianzi', 'h-baihe', 'h-gancao'], formula: 'f-shengmai', foods: ['fd-su2', 'fd-su6', 'fd-su4', 'fd-su1', 'fd-su5'] },
  xiaoshu: { herbs: ['h-lianzi', 'h-baihe', 'h-fuling', 'h-yiyiren'], formula: 'f-shengmai', foods: ['fd-su6', 'fd-su2', 'fd-su4', 'fd-su1', 'fd-su7'] },
  dashu: { herbs: ['h-huoxiang', 'h-yiyiren', 'h-sharen', 'h-chenpi'], formula: 'f-huoxiang', foods: ['fd-su3', 'fd-su1', 'fd-su7', 'fd-su2', 'fd-su6'] },
  liqiu: { herbs: ['h-sangye', 'h-xingren', 'h-baihe', 'h-maidong'], formula: 'f-qingzao', foods: ['fd-au1', 'fd-au3', 'fd-au7', 'fd-au2', 'fd-au5'] },
  chushu: { herbs: ['h-baihe', 'h-lianzi', 'h-yiyiren', 'h-fuling'], formula: 'f-shenling', foods: ['fd-au1', 'fd-au3', 'fd-au4', 'fd-au7', 'fd-au6'] },
  bailu: { herbs: ['h-baihe', 'h-maidong', 'h-chuanbeimu', 'h-xingren'], formula: 'f-baihegujin', foods: ['fd-au2', 'fd-au1', 'fd-au5', 'fd-au3', 'fd-au7'] },
  qiufen: { herbs: ['h-chuanbeimu', 'h-baihe', 'h-maidong', 'h-pipaye'], formula: 'f-baihegujin', foods: ['fd-au2', 'fd-au1', 'fd-au6', 'fd-au5', 'fd-au4'] },
  hanlu: { herbs: ['h-xingren', 'h-pipaye', 'h-chenpi', 'h-gancao'], formula: 'f-qingzao', foods: ['fd-au6', 'fd-au5', 'fd-au4', 'fd-au7', 'fd-au3'] },
  shuangjiang: { herbs: ['h-shanzha', 'h-chenpi', 'h-shanyao', 'h-gouqi'], formula: 'f-sijunzi', foods: ['fd-au4', 'fd-au7', 'fd-au3', 'fd-au1', 'fd-au2'] },
  lidong: { herbs: ['h-huangqi', 'h-dangshen', 'h-dazao', 'h-guizhi'], formula: 'f-yupingfeng', foods: ['fd-wi3', 'fd-wi2', 'fd-wi6', 'fd-wi5', 'fd-wi7'] },
  xiaoxue: { herbs: ['h-rougui', 'h-ganjiang', 'h-longyanrou', 'h-dazao'], formula: 'f-guizhi', foods: ['fd-wi4', 'fd-wi2', 'fd-wi1', 'fd-wi5', 'fd-wi6'] },
  daxue: { herbs: ['h-danggui', 'h-shengjiang', 'h-rougui', 'h-huangqi'], formula: 'f-danggui-yangrou', foods: ['fd-wi1', 'fd-wi5', 'fd-wi3', 'fd-wi2', 'fd-wi7'] },
  dongzhi: { herbs: ['h-danggui', 'h-longyanrou', 'h-dazao', 'h-rougui'], formula: 'f-danggui-yangrou', foods: ['fd-wi1', 'fd-wi2', 'fd-wi5', 'fd-wi6', 'fd-wi7'] },
  xiaohan: { herbs: ['h-ganjiang', 'h-rougui', 'h-dangshen', 'h-huangqi'], formula: 'f-lizhong', foods: ['fd-wi4', 'fd-wi6', 'fd-wi3', 'fd-wi2', 'fd-wi1'] },
  dahan: { herbs: ['h-guizhi', 'h-shengjiang', 'h-dazao', 'h-gancao'], formula: 'f-guizhi', foods: ['fd-wi1', 'fd-wi7', 'fd-wi3', 'fd-wi5', 'fd-wi2'] }
}

export const BLOCK_TYPES = [
  { type: 'title', name: '标题区', icon: 'title', desc: '节气题名、主题与导语署名' },
  { type: 'intro', name: '导语', icon: 'intro', desc: '当期养生主旨短文' },
  { type: 'herbs', name: '药材卡片区', icon: 'herb', desc: '从药材素材库勾选卡片' },
  { type: 'formula', name: '方剂说明', icon: 'formula', desc: '从方剂素材库选择经典方剂' },
  { type: 'lifestyle', name: '起居宜忌', icon: 'life', desc: '当期宜做与忌做清单' },
  { type: 'food', name: '节气食单', icon: 'food', desc: '节气食疗餐单' }
]

let uid = 0
export const genId = (prefix) => `${prefix}-${Date.now().toString(36)}-${(uid++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

// 依据节气素材预设构建一份全新的内容页（六个区块，默认全部显示、密度适中）
export function buildDefaultPackage(termId) {
  const term = SOLAR_TERMS.find((t) => t.id === termId) || SOLAR_TERMS[0]
  const preset = TERM_PRESETS[term.id] || { herbs: HERBS.slice(0, 4).map((h) => h.id), formula: FORMULAS[0].id, foods: FOODS.filter((f) => f.season === term.season).slice(0, 5).map((f) => f.id) }
  const life = LIFESTYLE[term.season] || LIFESTYLE.春
  const now = new Date().toISOString()

  const blocks = [
    {
      id: 'blk-title', type: 'title', enabled: true, density: 'cozy',
      data: {
        eyebrow: `二十四节气 · 第${term.index}候 · ${term.season}季`,
        title: `${term.name} · ${term.theme.split(' · ')[0]}`,
        themeLine: term.theme,
        subtitle: `${term.range}｜${term.pinyin}`,
        sealText: term.name.slice(0, 1)
      }
    },
    {
      id: 'blk-intro', type: 'intro', enabled: true, density: 'cozy',
      data: { text: term.lead, source: '中医药宣教编辑部 · 依《黄帝内经》四气调神大论辑录' }
    },
    {
      id: 'blk-herbs', type: 'herbs', enabled: true, density: 'cozy',
      data: { title: '当期药材', subtitle: `按${term.name}节气气机甄选 · 药食同源`, herbIds: [...preset.herbs] }
    },
    {
      id: 'blk-formula', type: 'formula', enabled: true, density: 'cozy',
      data: { title: '经典方剂', subtitle: '出处、组成与用法供宣教参考', formulaIds: [preset.formula] }
    },
    {
      id: 'blk-lifestyle', type: 'lifestyle', enabled: true, density: 'cozy',
      data: { title: '起居宜忌', subtitle: '顺时而养 · 日行可持', dos: [...life.dos.slice(0, 5)], donts: [...life.donts] }
    },
    {
      id: 'blk-food', type: 'food', enabled: true, density: 'cozy',
      data: { title: '节气食单', subtitle: '应季而食 · 调养于日常', foods: preset.foods.map((id) => {
        const f = FOODS.find((x) => x.id === id)
        return f ? { ...f, uid: `food-${id}` } : null
      }).filter(Boolean) }
    }
  ]

  return {
    id: `pkg-${term.id}`,
    termId: term.id,
    termName: term.name,
    termIndex: term.index,
    season: term.season,
    status: 'draft', // draft | pending | returned | approved | published
    round: 0,
    theme: { mode: 'light', brand: 'cinnabar', preset: 'paper-cinnabar' },
    blocks,
    comments: [],
    history: [{ action: 'create', by: '编辑·林晚', at: now, note: `按${term.name}选题生成初始编排` }],
    editor: '编辑·林晚',
    reviewer: '审核·沈砚',
    createdAt: now,
    updatedAt: now,
    submittedAt: null,
    reviewedAt: null,
    publishedAt: null,
    artifacts: null
  }
}

export function resolveCards(pkg) {
  const herbs = {}
  const formulas = {}
  const foods = []
  for (const b of pkg.blocks) {
    if (b.type === 'herbs') for (const id of b.data.herbIds || []) {
      const h = HERBS.find((x) => x.id === id)
      if (h) herbs[id] = h
    }
    if (b.type === 'formula') for (const id of b.data.formulaIds || []) {
      const f = FORMULAS.find((x) => x.id === id)
      if (f) formulas[id] = f
    }
    if (b.type === 'food') foods.push(...(b.data.foods || []))
  }
  return { herbs, formulas, foods }
}
