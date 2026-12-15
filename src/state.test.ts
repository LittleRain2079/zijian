import { describe, expect, it } from 'vitest'
import { DEFAULT_PRINT, DEFAULT_SETTINGS, isAttempts, isCheckins, isMisses, isPracticeLog, isPrintSettings, sanitizeSettings } from './state'

// 存在本机的数据每次读出来都要先校验：格式不对的整份不用，退回默认值。

const attempt = (extra: Record<string, unknown> = {}) => ({ at: 1, title: '春晓', han: 10, errors: 0, seconds: 60, cpm: 10, acc: 1, ...extra })
const setup = { pinyin: 'all', chunk: true, focus: false }

describe('读速记录', () => {
  it('1.1 之前的记录没有显示设置和读者，照样认', () => {
    expect(isAttempts([attempt(), attempt({ reader: '小明' }), attempt({ setup })])).toBe(true)
    expect(isAttempts([])).toBe(true)
  })

  it('显示设置的形状不对，整份不用', () => {
    for (const bad of [
      attempt({ setup: null }),
      attempt({ setup: { pinyin: 'all', chunk: 'yes', focus: false } }),
      attempt({ setup: { pinyin: 'all', chunk: true } }),
      attempt({ reader: 12 }),
      attempt({ cpm: '10' }),
      attempt({ errors: -1 }),
      attempt({ errors: 11, han: 10 }),
      attempt({ acc: 1.2 }),
    ]) {
      expect(isAttempts([attempt(), bad])).toBe(false)
    }
  })
})

describe('打印设置', () => {
  it('三个档位都要在范围内', () => {
    expect(isPrintSettings(DEFAULT_PRINT)).toBe(true)
    expect(isPrintSettings({ size: 3, leading: 0, cell: 2 })).toBe(true)
    for (const bad of [null, {}, { size: 4, leading: 1, cell: 1 }, { size: 1.5, leading: 1, cell: 1 }, { size: 1, leading: 1, cell: '2' }]) {
      expect(isPrintSettings(bad)).toBe(false)
    }
  })
})

describe('每日打卡', () => {
  it('日期键和字数都要对', () => {
    expect(isCheckins({})).toBe(true)
    expect(isCheckins({ '2026-12-15': 120 })).toBe(true)
    for (const bad of [{ '12-15': 1 }, { '2026-12-15': -1 }, { '2026-12-15': '120' }, []]) {
      expect(isCheckins(bad)).toBe(false)
    }
  })
})

describe('练习记录', () => {
  it('旧记录只有选字和拼词，新记录可以带听音和重练', () => {
    expect(isPracticeLog({ a: { pick: [1, 2], build: [0, 0] } })).toBe(true)
    expect(isPracticeLog({ a: { pick: [1, 2], build: [0, 0], listen: [3, 4], review: [1, 1] } })).toBe(true)
    expect(isPracticeLog({ a: { pick: [1, 2], build: [0, 0], listen: [2] } })).toBe(false)
    expect(isPracticeLog({ a: { pick: [1, 2], build: [0, 0], review: 'x' } })).toBe(false)
  })
})

describe('错字本', () => {
  it('键是单个字，值是正整数次数', () => {
    expect(isMisses({})).toBe(true)
    expect(isMisses({ 在: 2 })).toBe(true)
    for (const bad of [{ 在: 0 }, { 在: 1.5 }, { 文字: 2 }, { 在: '2' }, []]) {
      expect(isMisses(bad)).toBe(false)
    }
  })
})

describe('阅读设置', () => {
  it('数值越界时拉回范围内', () => {
    const fixed = sanitizeSettings({ ...DEFAULT_SETTINGS, fontSize: 999, lineHeight: 0, rate: 9 })
    expect([fixed.fontSize, fixed.lineHeight, fixed.rate]).toEqual([40, 1.7, 1.2])
  })
})
