import { describe, expect, it } from 'vitest'
import type { Attempt } from './fluency'
import { trendPoints, weeklyCsv, weeklyText, weekOf, type WeekInput } from './stats'

const attempt = (at: number, cpm: number): Attempt => ({ at, title: '春晓', han: 30, errors: 1, seconds: 60, cpm, acc: 0.97 })

// 2026-12-15（周二）中午，窗口是 12-09 ~ 12-15
const NOW = new Date(2026, 11, 15, 12, 0).getTime()
const DAY = 86_400_000

const input = (over: Partial<WeekInput> = {}): WeekInput => ({
  attempts: [],
  words: [],
  practice: {},
  checkins: {},
  goal: 100,
  ...over,
})

describe('weekOf', () => {
  it('只统计最近 7 天（含今天）', () => {
    const s = weekOf(
      input({
        attempts: [attempt(NOW - 8 * DAY, 10), attempt(NOW - 6 * DAY, 30), attempt(NOW, 50)],
        words: [{ at: NOW - 7 * DAY }, { at: NOW }],
      }),
      NOW,
    )
    expect(s.from).toBe('2026-12-09')
    expect(s.to).toBe('2026-12-15')
    expect(s.attempts).toBe(2)
    expect(s.avgCpm).toBe(40)
    expect(s.bestCpm).toBe(50)
    expect(s.newWords).toBe(1)
  })

  it('一次都没练过时，平均和最好是 null', () => {
    const s = weekOf(input(), NOW)
    expect(s.attempts).toBe(0)
    expect(s.avgCpm).toBeNull()
    expect(s.bestCpm).toBeNull()
  })

  it('练习是累计数，打卡按窗口里的天数算', () => {
    const s = weekOf(
      input({
        practice: { a: { pick: [3, 4] as [number, number], build: [1, 2] as [number, number] } },
        checkins: { '2026-12-09': 100, '2026-12-15': 150, '2026-12-01': 500 },
      }),
      NOW,
    )
    expect([s.practiceRight, s.practiceTotal]).toEqual([4, 6])
    // 12-01 不在窗口里，不算
    expect(s.checkinDays).toBe(2)
  })
})

describe('trendPoints', () => {
  it('按时间排序，最多取最近 n 次', () => {
    const pts = trendPoints([attempt(3, 30), attempt(1, 10), attempt(2, 20)], 2)
    expect(pts.map((p) => p.cpm)).toEqual([20, 30])
  })
})

describe('weeklyCsv / weeklyText', () => {
  const s = weekOf(
    input({
      attempts: [attempt(NOW, 42)],
      words: [{ at: NOW }],
      practice: { a: { pick: [3, 4] as [number, number], build: [0, 0] as [number, number] } },
      checkins: { '2026-12-15': 100 },
    }),
    NOW,
  )

  it('CSV 有表头和一行数据', () => {
    const lines = weeklyCsv(s).trim().split('\r\n')
    expect(lines[0]).toContain('读速次数')
    expect(lines[1]).toBe('2026-12-09,2026-12-15,1,42,42,1,3,4,75%,1,100')
  })

  it('文本版读得懂，空数据也有说法', () => {
    const text = weeklyText(s)
    expect(text).toContain('练了 1 次，平均 42 字/分')
    expect(text).toContain('打卡：1 / 7 天（每天 100 字）')
    expect(weeklyText(weekOf(input({ goal: 0 }), NOW))).toContain('这周还没有练过')
    expect(weeklyText(weekOf(input({ goal: 0 }), NOW))).toContain('还没有设每天的目标')
  })
})
