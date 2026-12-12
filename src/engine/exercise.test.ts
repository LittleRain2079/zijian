import { describe, expect, it } from 'vitest'
import { SAMPLES } from '../data/samples'
import { exactHomophones, isCommon, lookAlike, nearHomophones } from './chars'
import { confusables, makeQuestions } from './exercise'
import { buildDoc } from './text'

const story = buildDoc(SAMPLES.find((s) => s.id === 'woniu')!.text)

describe('选字填空', () => {
  it('每个选项都是四个不同的常用字，且包含正确答案', () => {
    for (const q of makeQuestions(story).pick) {
      expect(q.options).toHaveLength(4)
      expect(new Set(q.options).size).toBe(4)
      expect(q.options).toContain(q.answer)
      for (const o of q.options) expect(isCommon(o)).toBe(true)
    }
  })

  it('干扰项里至少有一个是答案的同音字或形近字', () => {
    for (const q of makeQuestions(story).pick) {
      const confusable = new Set([...exactHomophones(q.targetPy), ...nearHomophones(q.targetPy), ...lookAlike(q.answer)])
      expect(q.options.some((o) => o !== q.answer && confusable.has(o))).toBe(true)
    }
  })

  it('题目指向文本里真实的词，注音与正文一致', () => {
    for (const q of makeQuestions(story).pick) {
      const text = story.cells.slice(q.wordStart, q.wordStart + q.word.length).map((c) => c.ch).join('')
      expect(text).toBe(q.word)
      expect(story.cells[q.wordStart + q.targetOffset].py).toBe(q.targetPy)
      expect(q.word[q.targetOffset]).toBe(q.answer)
      expect(q.sent).toBeGreaterThanOrEqual(0)
    }
  })

  it('同一篇文本生成的题目稳定，且尽量来自不同的句子', () => {
    const a = makeQuestions(story)
    expect(makeQuestions(story)).toEqual(a)
    expect(new Set(a.pick.map((q) => q.word)).size).toBe(a.pick.length)
    expect(new Set(a.pick.map((q) => q.sent)).size).toBe(a.pick.length)
  })

  it('换一个种子会换一批词', () => {
    const a = JSON.stringify(makeQuestions(story, { seed: 1 }))
    const b = JSON.stringify(makeQuestions(story, { seed: 2 }))
    expect(a).not.toBe(b)
  })

  it('文本太短时题目数量相应减少，但不会出错', () => {
    const q = makeQuestions(buildDoc('你好。'))
    expect(q.pick.every((x) => x.options.length === 4)).toBe(true)
    expect(q.build.length).toBeLessThanOrEqual(1)
  })
})

describe('拼词', () => {
  it('字块由词里的字加一个干扰字组成', () => {
    for (const q of makeQuestions(story).build) {
      expect(q.tiles).toHaveLength(q.word.length + 1)
      for (const c of q.word) expect(q.tiles).toContain(c)
      expect(new Set(q.word).size).toBe(q.word.length)
    }
  })

  it('与选字填空不重复用词', () => {
    const { pick, build } = makeQuestions(story)
    for (const b of build) expect(pick.some((p) => p.word === b.word)).toBe(false)
  })

  it('同一个词、同一句话只出一次', () => {
    for (const s of SAMPLES) {
      const { build } = makeQuestions(buildDoc(s.text))
      expect(new Set(build.map((q) => q.word)).size).toBe(build.length)
      expect(new Set(build.map((q) => q.sent)).size).toBe(build.length)
    }
  })
})

describe('干扰候选', () => {
  it('排除词里已有的字', () => {
    const c = confusables('清', 'qīng', new Set('清洁'))
    expect(c.alike).not.toContain('洁')
    expect(c.same).not.toContain('清')
  })
})
