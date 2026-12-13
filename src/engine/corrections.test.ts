import { describe, expect, it } from 'vitest'
import {
  CORRECTIONS_LIMIT,
  correctionOf,
  correctionsFromMap,
  correctionsIn,
  isCorrection,
  isCorrections,
  locateCorrections,
  mergeCorrections,
  parseCorrections,
  serializeCorrections,
  withoutCorrection,
  type Correction,
} from './corrections'
import { applyOverrides, buildBase, buildDoc, type Doc } from './text'

const fix = (ch: string, py: string, sent: string, at: number): Correction => ({ ch, py, sent, at })
const pyOf = (doc: Doc) => doc.cells.filter((c) => c.han).map((c) => c.py).join(' ')
const cellOf = (doc: Doc, ch: string, nth = 0) => doc.cells.filter((c) => c.ch === ch)[nth]

const CHUNXIAO = '春眠不觉晓，处处闻啼鸟。'
/** 「春眠不觉晓」里的「觉」是第 4 个字 */
const JUE = fix('觉', 'jiào', CHUNXIAO, 4)
const DE = fix('得', 'dé', '这个办法好得很。', 6)

describe('生成纠正', () => {
  it('记下字、读音、所在的句子和它在句子里的位置（从 1 数）', () => {
    const doc = buildBase(`${CHUNXIAO}\n夜来风雨声，花落知多少。`)
    const i = doc.cells.indexOf(cellOf(doc, '觉'))
    expect(correctionOf(doc, i, 'jiào')).toEqual(JUE)
  })

  it('标点、不合法的读音、越界的序号都生成不了纠正', () => {
    const doc = buildBase('春眠不觉晓。')
    expect(correctionOf(doc, 5, 'jiào')).toBeNull()
    expect(correctionOf(doc, 3, '睡觉')).toBeNull()
    expect(correctionOf(doc, 99, 'jiào')).toBeNull()
  })
})

describe('把词表落到文档上', () => {
  it('句子里那个位置上正是这个字，才改读音', () => {
    const base = buildBase(CHUNXIAO)
    const doc = applyOverrides(base, locateCorrections(base, [JUE]))
    expect(pyOf(doc)).toBe('chūn mián bù jiào xiǎo chù chù wén tí niǎo')
    const wordOf = (d: Doc) => d.words.find((w) => w.text.includes('觉'))?.py
    expect(wordOf(doc)).toContain('jiào')
    expect(wordOf(doc)).not.toContain('jué')
    expect(wordOf(base)).toContain('jué')
  })

  it('文字别处改了、换行不一样、前后加了内容，只要句子还在就对得上', () => {
    const variants = [
      '夜来风雨声。\r\n\r\n　　春眠不觉晓，处处闻啼鸟。\r\n花落知多少。',
      '标题\n\n春眠不觉晓，处处闻啼鸟。',
      CHUNXIAO,
    ]
    for (const text of variants) {
      const map = locateCorrections(buildBase(text), [JUE])
      expect(Object.keys(map)).toHaveLength(1)
      expect(cellOf(applyOverrides(buildBase(text), map), '觉').py).toBe('jiào')
    }
  })

  it('句子找不到，或者那个位置上换了别的字，就不落地', () => {
    expect(locateCorrections(buildBase('春天不觉得冷，处处闻啼鸟。'), [JUE])).toEqual({})
    expect(locateCorrections(buildBase('床前明月光。'), [JUE])).toEqual({})
  })

  it('同一句话出现几次，就用上几次', () => {
    const map = locateCorrections(buildBase('睡不着觉。睡不着觉。睡不着觉。'), [fix('觉', 'jiào', '睡不着觉。', 4)])
    expect(Object.values(map)).toEqual(['jiào', 'jiào', 'jiào'])
  })

  it('导出再导入，落到另一篇文字上结果一样', () => {
    const parsed = parseCorrections(serializeCorrections([JUE, DE]))
    expect(parsed).toEqual({ list: [JUE, DE], skipped: 0 })
    const text = `${CHUNXIAO}\n这个办法好得很。`
    const doc = applyOverrides(buildBase(text), locateCorrections(buildBase(text), parsed.list))
    expect(cellOf(doc, '觉').py).toBe('jiào')
    expect(cellOf(doc, '得').py).toBe('dé')
  })

  it('列出这一篇用得上的条目，按在正文中出现的先后排列', () => {
    const text = `这个办法好得很。\n${CHUNXIAO}`
    expect(correctionsIn(buildBase(text), [JUE, DE, fix('学', 'xiào', '好好学习。', 3)]).map((h) => h.c)).toEqual([DE, JUE])
    // 同一句话出现两次时，算在第一次出现的位置
    expect(correctionsIn(buildBase(`${CHUNXIAO}${CHUNXIAO}`), [JUE])).toEqual([{ at: 3, c: JUE }])
    expect(correctionsIn(buildBase('床前明月光。'), [JUE])).toEqual([])
  })
})

describe('合并词表', () => {
  it('同一个位置只能有一条，读音以新来的为准', () => {
    const again = fix('觉', 'jué', CHUNXIAO, 4)
    const first = mergeCorrections([JUE], [again])
    expect(first).toMatchObject({ added: 0, updated: 1, list: [again] })
    const same = mergeCorrections(first.list, [again])
    expect(same).toMatchObject({ added: 0, updated: 0, list: [again] })
  })

  it('新位置追加在后面，原来的不受影响', () => {
    const { list, added, updated } = mergeCorrections([JUE], [DE])
    expect(list).toEqual([JUE, DE])
    expect([added, updated]).toEqual([1, 0])
  })

  it('存到上限为止，超出时丢掉最早记下的', () => {
    const many = Array.from({ length: CORRECTIONS_LIMIT + 5 }, (_, k) => fix('字', 'zì', `字${k}。`, 1))
    const { list } = mergeCorrections([], many)
    expect(list).toHaveLength(CORRECTIONS_LIMIT)
    expect(list[0].sent).toBe('字5。')
  })

  it('撤销一条纠正', () => {
    expect(withoutCorrection([JUE, DE], JUE)).toEqual([DE])
  })
})

describe('词表文件', () => {
  it('每条一行，四栏用制表符分开；说明行以 # 开头', () => {
    const lines = serializeCorrections([JUE]).trimEnd().split('\n')
    expect(lines).toHaveLength(4)
    expect(lines.slice(0, 3).every((l) => l.startsWith('# '))).toBe(true)
    expect(lines[3]).toBe('觉\tjiào\t春眠不觉晓，处处闻啼鸟。\t4')
  })

  it('句子里的空格原样保留', () => {
    const spaced = fix('好', 'hào', 'Hello 好学的小朋友。', 7)
    expect(parseCorrections(serializeCorrections([spaced]))).toEqual({ list: [spaced], skipped: 0 })
  })

  it('空行、说明行、行尾多余空白、Windows 换行、记事本的 BOM 都不影响', () => {
    const text = `\uFEFF# 字间 ZiJian 读音纠错词表\r\n\r\n觉\tjiào\t${CHUNXIAO}\t4  \r\n\n`
    expect(parseCorrections(text)).toEqual({ list: [JUE], skipped: 0 })
  })

  it('复制时制表符变成了空格，也认得出来', () => {
    const text = `觉 jiào ${CHUNXIAO} 4\n得 dé 这个办法好得很。 6`
    expect(parseCorrections(text)).toEqual({ list: [JUE, DE], skipped: 0 })
  })

  it('句子以数字结尾也不会认错位置', () => {
    const numbered = fix('得', 'dé', '他考了 100 分，高兴得很。', 13)
    expect(parseCorrections(serializeCorrections([numbered]))).toEqual({ list: [numbered], skipped: 0 })
    expect(parseCorrections('得 dé 他考了 100 分，高兴得很。 13')).toEqual({ list: [numbered], skipped: 0 })
  })

  it('看不懂的行跳过并计数，其余照常导入', () => {
    const text = [
      '随便写的一行',
      `觉\tjiào\t${CHUNXIAO}\t4`,
      `觉\t睡觉\t${CHUNXIAO}\t4`,
      `觉\tjiào\t${CHUNXIAO}\t99`,
      '得\tdé\t这个办法好得很。\t7',
      `，\tjiào\t${CHUNXIAO}\t4`,
    ].join('\n')
    expect(parseCorrections(text)).toEqual({ list: [JUE], skipped: 5 })
  })

  it('文件里同一个位置写了两遍，只算第一条', () => {
    const text = `觉\tjiào\t${CHUNXIAO}\t4\n觉\tjué\t${CHUNXIAO}\t4`
    expect(parseCorrections(text).list).toEqual([JUE])
  })
})

describe('存到本机的数据', () => {
  it('校验每一条：字、读音、句子、位置都要对得上', () => {
    expect(isCorrections([JUE])).toBe(true)
    expect(isCorrections([])).toBe(true)
    for (const bad of [
      fix('觉', 'jiào', '春眠不觉晓。', 5),
      fix('觉', 'jiào', CHUNXIAO, 0),
      fix('觉', 'jiào', CHUNXIAO, 4.5),
      fix('觉', 'jiao4', CHUNXIAO, 4),
      fix('睡觉', 'jiào', CHUNXIAO, 4),
      fix('觉', 'jiào', '', 1),
      fix('觉', 'jiào', '春眠不觉晓，\t处处闻啼鸟。', 4),
      null,
      '觉',
      { ch: '觉' },
    ]) {
      expect(isCorrection(bad)).toBe(false)
    }
  })
})

describe('旧版本按位置存的纠正', () => {
  it('换成按句子记的纠正，落回原文结果不变；对不上的丢掉', () => {
    // 「觉」是全文第 4 个字（序号 3）
    const doc = buildDoc(CHUNXIAO, { 3: 'jiào' })
    const rules = correctionsFromMap(doc, { 3: 'jiào', 4: '不是读音', 99: 'xíng' })
    expect(rules).toEqual([JUE])
    expect(applyOverrides(buildBase(CHUNXIAO), locateCorrections(buildBase(CHUNXIAO), rules))).toEqual(doc)
  })
})

describe('应用改过的读音', () => {
  const base = buildBase('一行白鹭上青天')

  it('改了读音的字和它所在的词都跟着变，别的不变', () => {
    const doc = applyOverrides(base, { 1: 'xíng' })
    expect(doc.cells[1].py).toBe('xíng')
    expect(doc.cells[1].poly).toBe(true)
    expect(doc.words.map((w) => w.py)).toEqual(base.words.map((w) => (w.text.includes('行') ? w.py.replace('háng', 'xíng') : w.py)))
  })

  it('不改动传进来的文档', () => {
    applyOverrides(base, { 1: 'xíng' })
    expect(base.cells[1].py).toBe('háng')
  })

  it('没有要改的地方就原样返回，乱写的条目被忽略', () => {
    expect(applyOverrides(base, {})).toBe(base)
    expect(applyOverrides(base, { 1: 'háng', 2: '不是读音', 99: 'xíng' })).toBe(base)
  })
})
