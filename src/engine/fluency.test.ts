import { describe, expect, it } from 'vitest'
import { accuracyOf, attemptOf, cpmOf, recentAttempts, trendOf, type Attempt } from './fluency'

const attempt = (cpm: number, at: number, han = 50): Attempt => ({ at, title: '测试', han, errors: 0, seconds: 60, cpm, acc: 1 })

describe('一分钟读速', () => {
  it('按每分钟折算读过的字数', () => {
    expect(cpmOf(60, 60)).toBe(60)
    expect(cpmOf(30, 30)).toBe(60)
    expect(cpmOf(0, 60)).toBe(0)
  })

  it('不足 10 秒的按 10 秒计，避免数字失真', () => {
    expect(cpmOf(5, 1)).toBe(30)
  })

  it('正确率不会小于 0', () => {
    expect(accuracyOf(20, 3)).toBeCloseTo(0.85)
    expect(accuracyOf(20, 25)).toBe(0)
    expect(accuracyOf(0, 0)).toBe(0)
  })

  it('生成一条读速记录', () => {
    const a = attemptOf(72, 6, 60, '小蜗牛的信', 1000)
    expect(a).toMatchObject({ han: 72, errors: 6, seconds: 60, cpm: 72, acc: 0.9166666666666666, title: '小蜗牛的信', at: 1000 })
  })

  it('读错的字数不会超过读过的字数', () => {
    expect(attemptOf(10, 99, 60, 'x').errors).toBe(10)
  })

  it('趋势按时间先后计算，忽略没有读出字的记录', () => {
    const t = trendOf([attempt(80, 3), attempt(0, 2, 0), attempt(50, 1), attempt(65, 4)])
    expect(t).toEqual({ count: 3, first: 50, last: 65, best: 80 })
    expect(trendOf([])).toBeNull()
  })

  it('最近的记录按时间先后排列', () => {
    const list = recentAttempts([attempt(1, 1), attempt(2, 3), attempt(3, 2)], 2)
    expect(list.map((a) => a.cpm)).toEqual([3, 2])
  })
})
