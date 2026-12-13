import { describe, expect, it } from 'vitest'
import { accuracyOf, attemptsCsv, attemptOf, cpmOf, recentAttempts, setupLabel, trendOf, type Attempt } from './fluency'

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

describe('读速记录里的显示方式和读者', () => {
  const setup = { pinyin: 'hard', chunk: false, focus: true }

  it('生成记录时带上开始读时的显示设置和读者', () => {
    const a = attemptOf(60, 0, 60, '春晓', 1000, { setup, reader: '小明' })
    expect(a.setup).toEqual(setup)
    expect(a.reader).toBe('小明')
  })

  it('没填读者、没有显示设置时不留空字段，旧记录的形状不变', () => {
    const a = attemptOf(60, 0, 60, '春晓', 1000)
    expect('setup' in a).toBe(false)
    expect('reader' in a).toBe(false)
    expect(attemptOf(1, 0, 10, 'x', 1, { reader: '   ' }).reader).toBeUndefined()
  })

  it('把显示设置写成一句话', () => {
    expect(setupLabel({ pinyin: 'all', chunk: true, focus: false })).toBe('注音全部 · 词块开 · 专注行关')
    expect(setupLabel({ pinyin: 'off', chunk: false, focus: true })).toBe('不注音 · 词块关 · 专注行开')
    expect(setupLabel(undefined)).toBe('没记显示设置')
  })

  it('导出成表格软件能打开的 CSV：按时间先后、带表头，逗号和引号处理好', () => {
    const at = new Date(2026, 11, 5, 14, 3).getTime()
    const csv = attemptsCsv([
      attemptOf(60, 0, 60, 'Tom said "hi", then left', at + 1000, { setup, reader: '小明' }),
      attemptOf(30, 2, 20, '春晓', at),
    ])
    expect(csv.trimEnd().split('\r\n')).toEqual([
      '日期时间,读者,文字,读了多少字,读错几个,用时（秒）,字/分,正确率,注音,词块,专注行',
      '12-05 14:03,,春晓,30,2,20.0,90,93%,,,',
      '12-05 14:03,小明,"Tom said ""hi"", then left",60,0,60.0,60,100%,只注难字,关,开',
    ])
    expect(csv.endsWith('\r\n')).toBe(true)
  })
})
