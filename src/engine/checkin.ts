// 每日打卡：读完一次读速计时，就把读的字数记到当天。
// 这里全是纯函数，日期一律用「YYYY-MM-DD」的本地日期做键，方便存储和测试。

/** 日期 → 当天累计读的汉字数 */
export type CheckinMap = Record<string, number>

/** 某个时刻所在的本地日期，如 '2026-12-15' */
export function dayKey(at: number): string {
  const d = new Date(at)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 给某一天加上读过的字数，返回新表；n 不是正数时原样返回 */
export function addChars(map: CheckinMap, day: string, n: number): CheckinMap {
  if (!(n > 0)) return map
  return { ...map, [day]: (map[day] ?? 0) + n }
}

/** 当天读了多少字 */
export function charsOf(map: CheckinMap, day: string): number {
  return map[day] ?? 0
}

/** 这天算不算打过卡：设了目标（大于 0）并且读够了 */
export function metGoal(chars: number, goal: number): boolean {
  return goal > 0 && chars >= goal
}

/**
 * 到 day 为止连续打卡多少天。
 * 今天还没读够不算断签：从今天往前数，今天没够就从昨天开始数。
 */
export function streakOf(map: CheckinMap, goal: number, day: string): number {
  if (goal <= 0) return 0
  let streak = 0
  let cursor = new Date(`${day}T12:00:00`)
  // 今天没读够：从昨天开始数， streak 依然可能保持
  if (!metGoal(charsOf(map, day), goal)) cursor.setDate(cursor.getDate() - 1)
  for (;;) {
    const key = dayKey(cursor.getTime())
    if (!metGoal(charsOf(map, key), goal)) break
    streak++
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

/** 打卡日历上的一格 */
export interface CalendarDay {
  /** 'YYYY-MM-DD' */
  day: string
  /** 几号（1~31） */
  date: number
  chars: number
  met: boolean
  today: boolean
  /** 是不是本月的格子（前后补位的是别的月） */
  inMonth: boolean
}

/**
 * day 所在月的月历，每周从周一开始，行数刚好盖住整月（4~6 周）。
 * 空格用前后月份的日期补齐，方便画成整齐的格子。
 */
export function calendarOf(map: CheckinMap, goal: number, day: string): CalendarDay[][] {
  const anchor = new Date(`${day}T12:00:00`)
  const year = anchor.getFullYear()
  const month = anchor.getMonth()
  const first = new Date(year, month, 1, 12)
  // 周一是 0，周日是 6
  const offset = (first.getDay() + 6) % 7
  const start = new Date(first)
  start.setDate(start.getDate() - offset)

  const weeks: CalendarDay[][] = []
  const cursor = new Date(start)
  for (;;) {
    const week: CalendarDay[] = []
    for (let i = 0; i < 7; i++) {
      const key = dayKey(cursor.getTime())
      const chars = charsOf(map, key)
      week.push({
        day: key,
        date: cursor.getDate(),
        chars,
        met: metGoal(chars, goal),
        today: key === day,
        inMonth: cursor.getMonth() === month,
      })
      cursor.setDate(cursor.getDate() + 1)
    }
    weeks.push(week)
    // 下一行已经进了下个月，整月就盖住了
    if (cursor.getMonth() !== month) break
  }
  return weeks
}

/** 总共打过多少天卡、累计读了多少字 */
export function totalsOf(map: CheckinMap, goal: number): { days: number; chars: number } {
  let days = 0
  let chars = 0
  for (const n of Object.values(map)) {
    chars += n
    if (metGoal(n, goal)) days++
  }
  return { days, chars }
}
