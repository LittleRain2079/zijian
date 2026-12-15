import { describe, expect, it } from 'vitest'
import { addChars, calendarOf, charsOf, dayKey, metGoal, streakOf, totalsOf } from './checkin'

// 2026-12-15 是周二；12 月 1 日也是周二，月历第一格是 11 月 30 日（周一）。
const TUE = '2026-12-15'

describe('dayKey', () => {
  it('按本地日期生成键', () => {
    expect(dayKey(new Date(2026, 11, 15, 8, 30).getTime())).toBe(TUE)
    expect(dayKey(new Date(2026, 0, 5, 23, 59).getTime())).toBe('2026-01-05')
  })
})

describe('addChars / charsOf', () => {
  it('累加当天的字数，不改原表', () => {
    const m1 = addChars({}, TUE, 30)
    expect(charsOf(m1, TUE)).toBe(30)
    const m2 = addChars(m1, TUE, 20)
    expect(charsOf(m2, TUE)).toBe(50)
    expect(charsOf(m1, TUE)).toBe(30)
  })

  it('不是正数时原样返回', () => {
    const m = addChars({}, TUE, 30)
    expect(addChars(m, TUE, 0)).toBe(m)
    expect(addChars(m, TUE, -5)).toBe(m)
  })
})

describe('metGoal', () => {
  it('设了目标并读够才算打卡', () => {
    expect(metGoal(100, 100)).toBe(true)
    expect(metGoal(99, 100)).toBe(false)
    expect(metGoal(999, 0)).toBe(false)
  })
})

describe('streakOf', () => {
  const map = {
    '2026-12-11': 100,
    '2026-12-12': 100,
    // 13 号断了
    '2026-12-14': 100,
    '2026-12-15': 100,
  }

  it('连着读够的日子数', () => {
    expect(streakOf(map, 100, TUE)).toBe(2)
    expect(streakOf(map, 100, '2026-12-12')).toBe(2)
    // 13 号当天还没读：连续天数靠 11、12 号撑着，还是 2
    expect(streakOf(map, 100, '2026-12-13')).toBe(2)
    // 14 号读够了，但前面 13 号断了：只有 14 号这一天
    expect(streakOf(map, 100, '2026-12-14')).toBe(1)
    // 11 号当天读够了，连续天数是 1
    expect(streakOf(map, 100, '2026-12-11')).toBe(1)
    // 10 号没读、9 号也没读：才是真的 0
    expect(streakOf(map, 100, '2026-12-10')).toBe(0)
  })

  it('今天还没读够不算断签，从昨天往前数', () => {
    expect(streakOf(map, 100, '2026-12-16')).toBe(2)
    expect(streakOf({ '2026-12-14': 100 }, 100, '2026-12-16')).toBe(0)
  })

  it('没设目标时永远是 0', () => {
    expect(streakOf(map, 0, TUE)).toBe(0)
  })
})

describe('calendarOf', () => {
  it('从周一开始，整月盖住，前后补别的月', () => {
    const weeks = calendarOf({}, 100, TUE)
    expect(weeks.length).toBe(5)
    expect(weeks[0][0].day).toBe('2026-11-30')
    expect(weeks[0][0].date).toBe(30)
    // 最后一天是 2027-01-03（周日），属于别的月
    const last = weeks[4][6]
    expect(last.day).toBe('2027-01-03')
    expect(last.inMonth).toBe(false)
    // 每一行都是七天
    for (const w of weeks) expect(w.length).toBe(7)
  })

  it('标出今天、读够的格子和字数', () => {
    const weeks = calendarOf({ '2026-12-15': 120, '2026-11-30': 200 }, 100, TUE)
    const today = weeks.flat().find((d) => d.day === TUE)!
    expect(today.today).toBe(true)
    expect(today.met).toBe(true)
    expect(today.chars).toBe(120)
    // 上个月补位的格子也带着自己的数据
    const nov30 = weeks.flat().find((d) => d.day === '2026-11-30')!
    expect(nov30.inMonth).toBe(false)
    expect(nov30.met).toBe(true)
  })

  it('二月也能正好四周（2026 年 2 月 1 日是周日）', () => {
    const weeks = calendarOf({}, 100, '2026-02-10')
    expect(weeks[0][0].day).toBe('2026-01-26')
    expect(weeks[weeks.length - 1][6].day).toBe('2026-03-01')
    expect(weeks.length).toBe(5)
  })
})

describe('totalsOf', () => {
  it('汇总打卡天数和总字数', () => {
    expect(totalsOf({ a: 100, b: 50, c: 120 }, 100)).toEqual({ days: 2, chars: 270 })
    expect(totalsOf({}, 100)).toEqual({ days: 0, chars: 0 })
  })
})
