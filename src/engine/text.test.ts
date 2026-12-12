import { describe, expect, it } from 'vitest'
import { SAMPLES } from '../data/samples'
import { buildDoc, chunksOfSentence, defaultReading, readingsOf, type Doc } from './text'

const hanPy = (doc: Doc) => doc.cells.filter((c) => c.han).map((c) => c.py).join(' ')

// 每一条期望读音都经过人工核对
const CASES: [string, string][] = [
  ['床前明月光，疑是地上霜。', 'chuáng qián míng yuè guāng yí shì dì shàng shuāng'],
  ['春眠不觉晓，处处闻啼鸟。', 'chūn mián bù jué xiǎo chù chù wén tí niǎo'],
  ['一行白鹭上青天', 'yī háng bái lù shàng qīng tiān'],
  ['银行门口', 'yín háng mén kǒu'],
  ['我爬得慢，今天就得出发。', 'wǒ pá de màn jīn tiān jiù děi chū fā'],
  ['他拍着手说：“你来得正好！”', 'tā pāi zhe shǒu shuō nǐ lái de zhèng hǎo'],
  ['急得直跺脚', 'jí de zhí duò jiǎo'],
  ['走得更远', 'zǒu de gèng yuǎn'],
  ['这可吃不得', 'zhè kě chī bù dé'],
  ['值得学习，取得了好成绩', 'zhí dé xué xí qǔ dé le hǎo chéng jì'],
  ['她眯着眼睛，斜斜地挂在墙上。', 'tā mī zhe yǎn jīng xié xié de guà zài qiáng shàng'],
  ['慢慢地走，认真地听', 'màn màn de zǒu rèn zhēn de tīng'],
  ['这块地种着玉米', 'zhè kuài dì zhòng zhe yù mǐ'],
  ['一席之地', 'yī xí zhī dì'],
  ['我们着手准备', 'wǒ men zhuó shǒu zhǔn bèi'],
  ['她着手画画', 'tā zhuó shǒu huà huà'],
  ['缝了衣服', 'féng le yī fu'],
  ['门缝里有一条缝', 'mén fèng lǐ yǒu yī tiáo fèng'],
  ['睡不着觉', 'shuì bù zháo jiào'],
  ['他很着急', 'tā hěn zháo jí'],
  ['我得走了', 'wǒ děi zǒu le'],
  ['长得又高又长大', 'zhǎng de yòu gāo yòu zhǎng dà'],
  ['音乐课上真快乐', 'yīn yuè kè shàng zhēn kuài lè'],
  ['只有一只小鸟', 'zhǐ yǒu yī zhī xiǎo niǎo'],
  ['种下了种子', 'zhòng xià le zhǒng zi'],
  ['还给了图书', 'huán gěi le tú shū'],
  ['还有时间', 'hái yǒu shí jiān'],
  ['数不清的星星', 'shǔ bù qīng de xīng xīng'],
  ['数学课', 'shù xué kè'],
  ['他倒在了床上', 'tā dǎo zài le chuáng shàng'],
  ['倒了一杯水', 'dào le yī bēi shuǐ'],
  ['线头那头', 'xiàn tóu nà tóu'],
  ['石头木头', 'shí tou mù tou'],
  ['懂了了解了不起受不了', 'dǒng le liǎo jiě liǎo bù qǐ shòu bù liǎo'],
  ['买着了', 'mǎi zháo le'],
  ['穿着衣服', 'chuān zhe yī fu'],
  ['穿着打扮', 'chuān zhuó dǎ bàn'],
  ['拿着扇子扇风', 'ná zhe shàn zi shān fēng'],
  ['什么农活也没干', 'shén me nóng huó yě méi gàn'],
  ['数一数有几只', 'shǔ yī shǔ yǒu jǐ zhī'],
  ['教我写字', 'jiāo wǒ xiě zì'],
  ['盛了饭', 'chéng le fàn'],
  ['系鞋带', 'jì xié dài'],
  ['挨了一顿打', 'ái le yī dùn dǎ'],
  ['小朋友们数着星星', 'xiǎo péng yǒu men shǔ zhe xīng xīng'],
  ['校长长高了', 'xiào zhǎng zhǎng gāo le'],
  ['喝止了他', 'hè zhǐ le tā'],
  ['晒干了', 'shài gān le'],
  ['干了一上午的活', 'gàn le yī shàng wǔ de huó'],
  ['散了会', 'sàn le huì'],
  ['小心翼翼地', 'xiǎo xīn yì yì de'],
  ['兴致勃勃地讲着故事', 'xìng zhì bó bó de jiǎng zhe gù shì'],
  ['教书', 'jiāo shū'],
  ['种花', 'zhòng huā'],
  ['倒水', 'dào shuǐ'],
  ['卷尺', 'juǎn chǐ'],
  ['牛圈', 'niú juàn'],
  ['月晕', 'yuè yùn'],
  ['一宿', 'yī xiǔ'],
]

describe('注音', () => {
  it.each(CASES)('%s', (text, expected) => {
    expect(hanPy(buildDoc(text))).toBe(expected)
  })

  it('内置文本都能注上音', () => {
    for (const s of SAMPLES) {
      const doc = buildDoc(s.text)
      expect(doc.cells.filter((c) => c.han).every((c) => c.py.length > 0)).toBe(true)
    }
  })

  it('列出多音字的全部读音', () => {
    expect(readingsOf('行').slice(0, 2)).toEqual(['xíng', 'háng'])
    expect(readingsOf('清')).toEqual([])
  })

  it('手动改过的读音优先于自动注音', () => {
    const doc = buildDoc('一行白鹭', { 1: 'xíng' })
    expect(doc.cells[1].py).toBe('xíng')
    expect(doc.cells[1].poly).toBe(true)
  })
})

describe('断句与换行', () => {
  it('后引号留在句子里', () => {
    const doc = buildDoc('他说：“你好。”然后走了。')
    expect(doc.sentences.map((s) => s.text)).toEqual(['他说：“你好。”', '然后走了。'])
  })

  it('后括号跟着前面的内容，不会单独出现在行首', () => {
    const doc = buildDoc('地点：二楼（前进路一百二十号）。')
    const last = doc.clusters[doc.clusters.length - 1]
    expect(doc.cells.slice(last.start, last.end).map((c) => c.ch).join('')).toBe('号）。')
  })

  it('每个字都属于一个换行单元和一句话', () => {
    for (const s of SAMPLES) {
      const doc = buildDoc(s.text)
      const covered = doc.clusters.reduce((n, c) => n + (c.end - c.start), 0)
      expect(covered).toBe(doc.cells.length)
      expect(doc.sentences.reduce((n, x) => n + (x.end - x.start), 0)).toBe(doc.cells.length)
      for (const c of doc.cells) {
        expect(c.cluster).toBeGreaterThanOrEqual(0)
        expect(c.sent).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('换行单元不以收尾标点开头', () => {
    for (const s of SAMPLES) {
      const doc = buildDoc(s.text)
      for (const [i, c] of doc.clusters.entries()) {
        if (i === 0) continue
        expect('”』」）》！？，。'.includes(doc.cells[c.start].ch)).toBe(false)
      }
    }
  })

  it('表情符号和非 BMP 字符不会让注音错位', () => {
    const doc = buildDoc('你好😀世界 𝕏 测试')
    expect(doc.cells.filter((c) => c.han).map((c) => c.ch)).toEqual([...'你好世界测试'])
    expect(doc.cells.filter((c) => c.han).map((c) => c.py)).toEqual(['nǐ', 'hǎo', 'shì', 'jiè', 'cè', 'shì'])
  })

  it('很长的句子在逗号处也会断开', () => {
    const doc = buildDoc('这是一句' + '非常'.repeat(22) + '长的话，后面还有内容。')
    expect(doc.sentences.length).toBe(2)
  })

  it('朗读小块在逗号后断开', () => {
    const doc = buildDoc('床前明月光，疑是地上霜。')
    expect(chunksOfSentence(doc, 0).map((r) => doc.cells.slice(r.start, r.end).map((c) => c.ch).join(''))).toEqual(['床前明月光，', '疑是地上霜。'])
    expect(chunksOfSentence(doc, 99)).toEqual([])
  })
})

describe('正文之外的单字读音', () => {
  it('给出最常用的读音，不是汉字就没有', () => {
    expect(defaultReading('树')).toBe('shù')
    expect(defaultReading('好')).toBe('hǎo')
    expect(defaultReading('A')).toBe('')
    expect(defaultReading('，')).toBe('')
  })
})
