import { describe, expect, it } from 'vitest'
import { BANDS, SAMPLES, samplesByBand } from './samples'

// 内置文库的数据完整性：选篇、分组、提示文案都依赖这些字段。

describe('内置文库', () => {
  it('每篇的 id 唯一', () => {
    expect(new Set(SAMPLES.map((s) => s.id)).size).toBe(SAMPLES.length)
  })

  it('每篇的标题唯一（界面上按标题认「当前这一篇」）', () => {
    expect(new Set(SAMPLES.map((s) => s.title)).size).toBe(SAMPLES.length)
  })

  it('每篇都有完整的展示字段和正文', () => {
    for (const s of SAMPLES) {
      expect(s.title.trim()).not.toBe('')
      expect(s.byline.trim()).not.toBe('')
      expect(s.grade.trim()).not.toBe('')
      expect(s.hint.trim()).not.toBe('')
      expect(s.text.trim().length).toBeGreaterThan(0)
    }
  })

  it('每个年级段都有内容', () => {
    const groups = samplesByBand()
    expect(groups.map((g) => g.id)).toEqual(BANDS.map((b) => b.id))
    for (const g of groups) expect(g.items.length).toBeGreaterThan(0)
  })

  it('分组后一篇不多一篇不少，且每组按 BANDS 顺序排', () => {
    const total = samplesByBand().reduce((n, g) => n + g.items.length, 0)
    expect(total).toBe(SAMPLES.length)
    for (const g of samplesByBand()) expect(g.items.every((s) => s.band === g.id)).toBe(true)
  })

  it('规模维持在 20 篇左右（改动是有意的就更新这里）', () => {
    expect(SAMPLES.length).toBe(20)
  })
})
