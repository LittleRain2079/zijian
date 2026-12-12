// 多音字纠错：注音词典对两类情况容易读错——
// 1）“得、着、地”这类虚词（把“爬得慢”读成 dé）；
// 2）动词义恰好是冷门读音的词（把“种花、倒水、教书”读成 zhǒng、dǎo、jiào）。
// 这里按分词结果纠正最常见的情况；说不准的不强行改，留给使用者点选切换。

/** 多字词的读音修正，按汉字逐个给出。注册进注音词典后生效，不受分词影响 */
export const WORD_READINGS: Record<string, string> = {
  // 还 huán：归还
  还给: 'huán gěi', 还书: 'huán shū', 还钱: 'huán qián', 还债: 'huán zhài', 还账: 'huán zhàng', 还款: 'huán kuǎn',
  还贷: 'huán dài', 还嘴: 'huán zuǐ', 还手: 'huán shǒu',
  // 种 zhòng：种植
  种花: 'zhòng huā', 种草: 'zhòng cǎo', 种田: 'zhòng tián', 种地: 'zhòng dì', 种树: 'zhòng shù', 种菜: 'zhòng cài',
  种下: 'zhòng xià', 种了: 'zhòng le', 种好: 'zhòng hǎo', 种植: 'zhòng zhí', 播种: 'bō zhòng',
  // 倒 dào：倾倒
  倒水: 'dào shuǐ', 倒茶: 'dào chá', 倒垃圾: 'dào lā jī', 倒掉: 'dào diào', 倒进: 'dào jìn', 倒入: 'dào rù',
  倒出: 'dào chū', 倒满: 'dào mǎn',
  // 缝 féng：缝补
  缝衣服: 'féng yī fu', 缝了: 'féng le', 缝好: 'féng hǎo', 缝上: 'féng shàng', 缝完: 'féng wán',
  // 教 jiāo：传授
  教书: 'jiāo shū', 教课: 'jiāo kè', 教给: 'jiāo gěi',
  // 盛 chéng：盛放
  盛饭: 'chéng fàn', 盛满: 'chéng mǎn', 盛了: 'chéng le', 盛到: 'chéng dào', 盛出: 'chéng chū',
  // 系 jì：打结
  系鞋带: 'jì xié dài', 系扣子: 'jì kòu zi', 系上: 'jì shàng', 系好: 'jì hǎo',
  // 蒙 mēng：欺骗
  蒙骗: 'mēng piàn', 蒙人: 'mēng rén', 蒙住: 'mēng zhù',
  // 挨 ái：遭受
  挨打: 'ái dǎ', 挨饿: 'ái è', 挨骂: 'ái mà', 挨批: 'ái pī', 挨揍: 'ái zòu',
  // 吐 tù：呕吐
  吐出来: 'tù chū lái', 吐了: 'tù le', 吐出: 'tù chū', 吐到: 'tù dào',
  // 数 shǔ：清点
  数一数: 'shǔ yi shǔ', 数数: 'shǔ shù', 数不清: 'shǔ bu qīng', 数着: 'shǔ zhe', 数出: 'shǔ chū', 数了: 'shǔ le',
  // 中 zhòng：命中
  中暑: 'zhòng shǔ', 中奖: 'zhòng jiǎng', 中毒: 'zhòng dú', 中弹: 'zhòng dàn', 中计: 'zhòng jì', 中招: 'zhòng zhāo',
  中肯: 'zhōng kěn',
  // 长 zhǎng：生长
  长高: 'zhǎng gāo', 长大: 'zhǎng dà', 长出: 'zhǎng chū', 长出来: 'zhǎng chū lái', 长得: 'zhǎng de', 长成: 'zhǎng chéng',
  // 发 fà：头发
  发蜡: 'fà là', 理发: 'lǐ fà', 发卡: 'fà qiǎ', 白发: 'bái fà', 黑发: 'hēi fà', 染发: 'rǎn fà', 假发: 'jiǎ fà',
  发型: 'fà xíng', 发夹: 'fà jiā', 短发: 'duǎn fà', 长发: 'cháng fà', 洗发: 'xǐ fà', 头发: 'tóu fa',
  // 扇 shān：扇动
  扇风: 'shān fēng', 扇动: 'shān dòng',
  // 卷
  卷尺: 'juǎn chǐ', 卷起: 'juǎn qǐ', 卷土重来: 'juǎn tǔ chóng lái', 花卷: 'huā juàn', 烟卷: 'yān juǎn', 胶卷: 'jiāo juǎn',
  // 圈 juàn：畜栏
  牛圈: 'niú juàn', 猪圈: 'zhū juàn', 羊圈: 'yáng juàn', 圈养: 'juàn yǎng',
  // 散 sàn：散开
  散射: 'sàn shè', 散开: 'sàn kāi', 散步: 'sàn bù', 散了: 'sàn le', 散场: 'sàn chǎng', 散会: 'sàn huì', 散心: 'sàn xīn',
  散落: 'sàn luò', 散布: 'sàn bù', 分散: 'fēn sàn', 扩散: 'kuò sàn', 消散: 'xiāo sàn', 飘散: 'piāo sàn', 散发: 'sàn fā',
  驱散: 'qū sàn', 烟消云散: 'yān xiāo yún sàn', 失散: 'shī sàn', 解散: 'jiě sàn',
  // 其余
  撒种: 'sǎ zhǒng', 撒落: 'sǎ luò', 一宿: 'yī xiǔ', 月晕: 'yuè yùn', 日晕: 'rì yùn', 喝止: 'hè zhǐ', 喝令: 'hè lìng',
  喝问: 'hè wèn', 逮捕: 'dài bǔ', 屏住: 'bǐng zhù', 屏息: 'bǐng xī', 屏气: 'bǐng qì', 呢子: 'ní zǐ', 呢绒: 'ní róng',
  和面: 'huó miàn', 和药: 'huò yào', 和弄: 'huò nòng', 应和: 'yìng hè', 和牌: 'hú pái', 为人: 'wéi rén',
  只得: 'zhǐ dé', 舍不得: 'shě bu de', 舍得: 'shě dé', 背东西: 'bēi dōng xi', 背起: 'bēi qǐ', 码头: 'mǎ tou',
  甜头: 'tián tou', 窝头: 'wō tou', 罐头: 'guàn tou', 下头: 'xià tou', 噱头: 'xué tou', 冲着: 'chòng zhe',
  得亏: 'děi kuī', 线头: 'xiàn tóu', 那头: 'nà tóu',
}

const ZHUO_START = ['着想', '着手', '着装', '着落', '着重', '着陆', '着实', '着色', '着笔', '着力', '着墨', '着眼', '着意']
const ZHUO_END = ['沉着', '执着', '附着']
const ZHAO_START = ['着急', '着火', '着迷', '着凉', '着魔', '着慌', '着忙', '着风']
/** 两种读法都说得通的词，保留词典的判断 */
const AMBIGUOUS_ZHE = new Set(['睡着', '穿着', '赶着', '找着', '猜着', '摸着', '点着', '碰着', '买着', '烧着', '冻着', '气着', '背着'])
const DEI_WORDS = new Set(['就得', '非得', '总得', '必得', '还得', '可得'])
const DE_WORDS = new Set([
  '得到', '得救', '得意', '得知', '得出', '得数', '得分', '得奖', '得病', '得罪', '得力', '得以', '得胜', '得势',
  '得手', '得体', '得志', '得失', '得当', '得法', '得空', '得主', '得道', '得票', '得利', '得益', '得名',
  '取得', '获得', '心得', '值得', '懂得', '记得', '觉得', '显得', '博得', '赢得', '所得', '自得', '认得', '晓得', '使得',
  '来得及', '不得已', '得不偿失', '得意洋洋', '得意忘形', '得心应手',
])

interface Rule {
  words: string[]
  reading: string
}

/** 单字后面紧跟这些词时，读指定的音 */
const IF_NEXT: Record<string, Rule[]> = {
  倒: [{ words: ['水', '茶', '油', '醋', '酱', '酒', '奶', '药', '汤', '粥', '进', '入', '出', '到', '进去', '进来', '出来', '满', '掉', '光'], reading: 'dào' }],
  缝: [{ words: ['里', '中', '儿', '隙', '子', '间', '内', '的', '处', '道'], reading: 'fèng' }],
  种: [{ words: ['下', '了', '上', '在', '到', '进', '出', '好', '完', '活', '死', '着', '过', '起', '花', '草', '树', '菜', '田', '地', '庄稼', '玉米'], reading: 'zhòng' }],
  数: [{ words: ['一', '了', '着', '出', '清', '不', '过', '完', '好', '到'], reading: 'shǔ' }],
  教: [{ words: ['我', '你', '他', '她', '它', '我们', '你们', '他们', '大家', '弟弟', '妹妹', '孩子', '同学', '学生'], reading: 'jiāo' }],
  盛: [{ words: ['饭', '菜', '汤', '粥', '水', '了', '满', '到', '出', '起', '一'], reading: 'chéng' }],
  系: [{ words: ['鞋带', '扣子', '带', '绳', '上', '好', '紧', '红'], reading: 'jì' }],
  蒙: [{ words: ['住', '上', '人', '骗', '一'], reading: 'mēng' }],
  挨: [{ words: ['打', '饿', '骂', '批', '揍', '整', '欺', '了'], reading: 'ái' }],
  吐: [{ words: ['出来', '出', '了', '到', '在', '一'], reading: 'tù' }],
  扇: [{ words: ['风', '了', '一'], reading: 'shān' }],
  卷: [{ words: ['起', '着', '进', '入', '上', '来', '走', '一'], reading: 'juǎn' }],
  长: [{ words: ['大', '高', '出', '得', '成', '相', '胖', '牙', '疙瘩'], reading: 'zhǎng' }],
  中: [{ words: ['奖', '暑', '毒', '计', '招', '弹', '标', '选'], reading: 'zhòng' }],
  和: [{ words: ['面'], reading: 'huó' }, { words: ['药', '弄', '稀泥', '泥'], reading: 'huò' }],
  喝: [{ words: ['止', '令', '问', '彩'], reading: 'hè' }],
  晕: [{ words: ['车', '船', '机'], reading: 'yùn' }],
  量: [{ words: ['一', '身', '出', '了', '量'], reading: 'liáng' }],
  干: [{ words: ['活', '起', '完', '得', '好', '过'], reading: 'gàn' }],
  觉: [{ words: ['悟', '得', '醒'], reading: 'jué' }],
  还: [
    { words: ['没', '不', '在', '有', '是', '要', '会', '能', '可以', '想', '得', '挺', '很', '真', '好', '太', '再', '又', '都', '就', '小'], reading: 'hái' },
    { words: ['回', '回去', '回来', '钱', '书', '债', '账', '贷', '款', '礼', '手', '嘴', '击', '价', '我', '你', '他', '她'], reading: 'huán' },
  ],
}

/** 单字前面紧挨着这些词时，读指定的音 */
const IF_PREV: Record<string, Rule[]> = {
  缝: [{ words: ['门', '墙', '裂', '夹', '天', '无', '有', '石', '窗', '齿', '板', '砖', '瓦', '一', '道', '条', '找', '填', '堵'], reading: 'fèng' }],
  种: [{ words: ['去', '来', '想', '要', '会', '能', '正在', '刚', '已经', '也', '都', '就', '又', '再', '被', '把', '给'], reading: 'zhòng' }],
  数: [{ words: ['数', '总', '一'], reading: 'shǔ' }, { words: ['计', '人', '次', '岁'], reading: 'shù' }],
  长: [
    { words: ['校', '队', '组', '市', '县', '省', '家', '局', '处', '部', '排', '班', '科', '车'], reading: 'zhǎng' },
    { words: ['很', '太', '最', '更', '真', '多', '较', '这', '那'], reading: 'cháng' },
  ],
  中: [{ words: ['打', '猜', '击', '射', '投', '说', '看', '选', '考'], reading: 'zhòng' }],
  和: [{ words: ['应'], reading: 'hè' }],
  觉: [{ words: ['睡', '午', '个', '一', '着'], reading: 'jiào' }],
  干: [{ words: ['没', '不', '也', '都', '就', '还', '在', '正在', '能', '会', '要', '想', '去', '来', '已', '已经', '刚', '别', '得', '被', '把', '正', '再', '又', '尽', '光'], reading: 'gàn' }],
}

/** “倒了一杯水”：后面隔一个“了”出现这些，读 dào。“倒在”有歧义，不处理 */
const DAO_AFTER_LE = new Set(['进', '出', '入'])
/** “干了一上午”：“了”后面出现这些，说明是干活，读 gàn */
const GAN_AFTER_LE = new Set(['上午', '下午', '晚上', '半天', '整天', '一整天', '活', '事', '件', '年', '月', '天', '很久', '许久', '好久'])
/** “地”前面是这些词时多半是名词，读 dì（交给词典） */
const BEFORE_DI = new Set([
  '之', '于', '沿', '到', '在', '从', '向', '往', '朝', '离', '距', '落', '归', '回', '进', '出', '去', '满', '遍', '铺',
  '洒', '掉', '躺', '站', '坐', '跪', '放', '种', '踩', '走', '跳', '飞', '贴', '挨', '靠', '块', '亩', '片', '顷', '方', '处', '畦',
])
/** “得”单用、前面是这些词时读 děi（我得走了） */
const BEFORE_DEI = new Set([
  '我', '你', '他', '她', '它', '咱们', '我们', '你们', '他们', '她们', '它们', '大家', '自己', '人家', '别人', '这', '那',
  '现在', '今天', '明天', '昨天', '以后', '后来', '总', '非', '可', '就', '也', '还', '又', '才', '都', '必须', '一定',
])
/** “着”单用、前面是这些词时读 zháo（睡不着） */
const BEFORE_ZHAO = new Set(['不', '没', '得'])

export interface Neighbors {
  /** 紧挨着的前一个词（中间有标点则算断开） */
  prev: string
  prev2: string
  next: string
  next2: string
  /** 后一个词的词性首字母 */
  nextPos: string
}

const EMPTY: Neighbors = { prev: '', prev2: '', next: '', next2: '', nextPos: '' }

function isReduplicated(s: string): boolean {
  const a = Array.from(s)
  return (a.length === 2 && a[0] === a[1]) || (a.length === 3 && a[0] === a[1]) || (a.length === 4 && a[0] === a[2] && a[1] === a[3])
}

function singleReading(ch: string, n: Neighbors): string | null {
  switch (ch) {
    case '一':
      return 'yī'
    case '不':
      return 'bù'
    case '得':
      return BEFORE_DEI.has(n.prev) ? 'děi' : 'de'
    case '着':
      if (BEFORE_ZHAO.has(n.prev) || n.next === '了') return 'zháo'
      return n.next === '打扮' ? 'zhuó' : 'zhe'
    case '地':
      if (BEFORE_DI.has(n.prev) || BEFORE_DI.has(n.prev[n.prev.length - 1])) return null
      return n.nextPos && 'nsftm'.includes(n.nextPos) ? null : 'de'
    case '倒':
      if (IF_NEXT.倒[0].words.includes(n.next)) return 'dào'
      if (n.next === '了' && (DAO_AFTER_LE.has(n.next2) || /^[一半几]/.test(n.next2))) return 'dào'
      return null
    case '缝':
      // 单用的“缝”多是动词“缝补”；只有夹在名词中间时才是名词“缝隙”
      if (IF_NEXT.缝[0].words.includes(n.next) || IF_PREV.缝[0].words.includes(n.prev[n.prev.length - 1])) return 'fèng'
      return 'féng'
    case '系':
      // 单用的“系”多是动词“系鞋带、系扣子”
      return IF_NEXT.系[0].words.includes(n.next) ? 'jì' : 'jì'
    case '干':
      // “干了一上午的活”是干活，“晒干了”是干燥
      if (n.next === '了' && (/^[一半几两三]/.test(n.next2) || GAN_AFTER_LE.has(n.next2))) return 'gàn'
      break
    default:
      break
  }
  for (const rule of IF_NEXT[ch] ?? []) if (rule.words.includes(n.next)) return rule.reading
  for (const rule of IF_PREV[ch] ?? []) if (rule.words.includes(n.prev)) return rule.reading
  return null
}

function readingInWord(ch: string, text: string, n: Neighbors): string | null {
  if (text.length === 1) return singleReading(ch, n)
  switch (ch) {
    case '一':
      return 'yī'
    case '不':
      return 'bù'
    case '得':
      if (DEI_WORDS.has(text)) return 'děi'
      if (DE_WORDS.has(text)) return 'dé'
      // “爬得慢”读 de，“吃不得、要不得”读 dé
      if (text.endsWith('不得')) return 'dé'
      return text.endsWith('得') ? 'de' : null
    case '着':
      if (ZHAO_START.some((p) => text.startsWith(p))) return 'zháo'
      if (ZHUO_START.some((p) => text.startsWith(p)) || ZHUO_END.some((p) => text.endsWith(p))) return 'zhuó'
      if (text === '穿着' && n.next === '打扮') return 'zhuó'
      return AMBIGUOUS_ZHE.has(text) ? null : 'zhe'
    case '地':
      return text.endsWith('地') && isReduplicated(text.slice(0, -1)) ? 'de' : null
    default:
      return null
  }
}

/** 返回纠正后的读音；不需要纠正时返回 null（保留词典结果）。 */
export function correctedReading(ch: string, text: string, n: Neighbors = EMPTY): string | null {
  return readingInWord(ch, text, n)
}
