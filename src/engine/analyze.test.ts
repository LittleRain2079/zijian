import { describe, expect, it } from 'vitest'
import { analyze, difficultyOf, LEVEL_LABELS } from './analyze'
import { buildDoc } from './text'

describe('文本分析', () => {
  it('统计字数、生字和多音字', () => {
    const doc = buildDoc('锄禾日当午，汗滴禾下土。靛蓝')
    const a = analyze(doc)
    expect(a.hanCount).toBe(12)
    expect(a.uniqueHan).toBe(11)
    expect(a.rareChars.map((c) => c.ch)).toEqual(['靛'])
    expect(a.rareTokens).toBe(1)
    expect(a.polyChars.map((c) => c.ch)).toContain('当')
    expect(a.sentenceCount).toBe(2)
  })

  it('超纲字按出现次数排序', () => {
    const a = analyze(buildDoc('蹿来蹿去'))
    expect(a.rareChars[0]).toMatchObject({ ch: '蹿', n: 2 })
  })

  it('空文本不会出错', () => {
    const a = analyze(buildDoc(''))
    expect(a.hanCount).toBe(0)
    expect(a.level).toBe(1)
    expect(LEVEL_LABELS[a.level - 1]).toBe('很轻松')
  })

  it('难度随生字密度和句长上升', () => {
    expect(difficultyOf(0, 5)).toBe(1)
    expect(difficultyOf(0.02, 12)).toBe(2)
    expect(difficultyOf(0.2, 40)).toBe(5)
    expect(difficultyOf(0.3, 60)).toBe(difficultyOf(0.3, 60))
  })

  it('古诗短句被评为轻松', () => {
    for (const text of ['床前明月光，疑是地上霜。\n举头望明月，低头思故乡。', '春眠不觉晓，处处闻啼鸟。\n夜来风雨声，花落知多少。']) {
      expect(analyze(buildDoc(text)).level).toBe(1)
    }
  })
})
