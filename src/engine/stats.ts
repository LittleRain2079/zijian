import { dayKey, metGoal, type CheckinMap } from './checkin'
import type { Attempt } from './fluency'

// 成长统计：把读速、练习、生字本、打卡的数据汇成「这一周」的数字。
// 练习记录没有按天记时间，所以练习用累计数，界面上会写明「累计」。

/** 汇总需要的数据。words 只需要时间，practice 只需要对错数，都是结构化入参。 */
export interface WeekInput {
  attempts: readonly Attempt[]
  words: readonly { at: number }[]
  practice: Record<
    string,
    { pick: readonly [number, number]; build: readonly [number, number]; listen?: readonly [number, number]; review?: readonly [number, number] }
  >
  checkins: CheckinMap
  /** 每天的目标字数，0 表示没设 */
  goal: number
}

export interface WeekStats {
  /** 窗口第一天和今天，'YYYY-MM-DD' */
  from: string
  to: string
  /** 读速次数；一次都没有时平均和最好是 null */
  attempts: number
  avgCpm: number | null
  bestCpm: number | null
  /** 生字本这周新收的字 */
  newWords: number
  /** 练习累计答对 / 累计做过的题数 */
  practiceRight: number
  practiceTotal: number
  /** 这 7 天里打卡达标的天数 */
  checkinDays: number
  goal: number
}

const DAY = 86_400_000

/** 最近 7 天（含今天）的汇总 */
export function weekOf(input: WeekInput, now: number): WeekStats {
  const d = new Date(now)
  const startOfToday = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const start = startOfToday - 6 * DAY

  const attempts = input.attempts.filter((a) => a.at >= start)
  const avgCpm = attempts.length ? Math.round(attempts.reduce((s, a) => s + a.cpm, 0) / attempts.length) : null
  const bestCpm = attempts.length ? Math.max(...attempts.map((a) => a.cpm)) : null
  const newWords = input.words.filter((w) => w.at >= start).length

  let practiceRight = 0
  let practiceTotal = 0
  for (const r of Object.values(input.practice)) {
    practiceRight += r.pick[0] + r.build[0] + (r.listen?.[0] ?? 0) + (r.review?.[0] ?? 0)
    practiceTotal += r.pick[1] + r.build[1] + (r.listen?.[1] ?? 0) + (r.review?.[1] ?? 0)
  }

  let checkinDays = 0
  for (let i = 0; i < 7; i++) {
    if (metGoal(input.checkins[dayKey(start + i * DAY)] ?? 0, input.goal)) checkinDays++
  }

  return { from: dayKey(start), to: dayKey(startOfToday), attempts: attempts.length, avgCpm, bestCpm, newWords, practiceRight, practiceTotal, checkinDays, goal: input.goal }
}

/** 读速趋势图上的点：按时间排好，最多取最近 n 次 */
export function trendPoints(attempts: readonly Attempt[], n = 20): { at: number; cpm: number }[] {
  return [...attempts]
    .sort((a, b) => a.at - b.at)
    .slice(-n)
    .map((a) => ({ at: a.at, cpm: a.cpm }))
}

const cell = (v: string | number) => {
  const s = String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** 周报导出成 CSV（表格软件能直接打开） */
export function weeklyCsv(s: WeekStats): string {
  const head = ['开始', '结束', '读速次数', '平均字/分', '最好字/分', '新增生字', '练习正确(累计)', '练习总题(累计)', '练习正确率(累计)', '打卡天数', '每日目标(字)']
  const acc = s.practiceTotal > 0 ? `${Math.round((s.practiceRight / s.practiceTotal) * 100)}%` : ''
  const row = [s.from, s.to, s.attempts, s.avgCpm ?? '', s.bestCpm ?? '', s.newWords, s.practiceRight, s.practiceTotal, acc, s.checkinDays, s.goal || '']
  return [head.map(cell).join(','), row.map(cell).join(',')].join('\r\n') + '\r\n'
}

/** 一句话版本的周报，方便复制发给家人或老师 */
export function weeklyText(s: WeekStats): string {
  const lines = [`字间周报（${s.from} 到 ${s.to}）`]
  lines.push(
    s.attempts > 0
      ? `· 一分钟读速：练了 ${s.attempts} 次，平均 ${s.avgCpm} 字/分，最好 ${s.bestCpm} 字/分`
      : '· 一分钟读速：这周还没有练过',
  )
  if (s.practiceTotal > 0) {
    lines.push(`· 练一练：累计答对 ${s.practiceRight} / ${s.practiceTotal} 题（${Math.round((s.practiceRight / s.practiceTotal) * 100)}%）`)
  }
  lines.push(`· 生字本：新收 ${s.newWords} 个字`)
  lines.push(s.goal > 0 ? `· 打卡：${s.checkinDays} / 7 天（每天 ${s.goal} 字）` : '· 打卡：还没有设每天的目标')
  return lines.join('\n')
}
