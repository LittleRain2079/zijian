// 一分钟读速：读 60 秒（或任意时长），记下读到了哪里、读错了几个字，
// 算出每分钟读多少字、正确率多少。这是老师常用的朗读流畅度口径，不是测评。

export const FLUENCY_SECONDS = 60

export interface Attempt {
  /** 记录时间戳 */
  at: number
  title: string
  /** 读过的汉字数 */
  han: number
  /** 读错的字数 */
  errors: number
  /** 用时（秒） */
  seconds: number
  /** 每分钟读的字数 */
  cpm: number
  /** 正确率 0–1 */
  acc: number
}

/** 不足 10 秒的按 10 秒折算，避免时间太短时数字失真 */
export function cpmOf(han: number, seconds: number): number {
  if (han <= 0) return 0
  return Math.round((han / Math.max(seconds, 10)) * 60)
}

export function accuracyOf(han: number, errors: number): number {
  if (han <= 0) return 0
  return Math.max(0, Math.min(1, (han - errors) / han))
}

export function attemptOf(han: number, errors: number, seconds: number, title: string, at = Date.now()): Attempt {
  const safeErrors = Math.max(0, Math.min(errors, han))
  return { at, title, han, errors: safeErrors, seconds: Math.max(0, seconds), cpm: cpmOf(han, seconds), acc: accuracyOf(han, safeErrors) }
}

export interface Trend {
  count: number
  first: number
  last: number
  best: number
}

/** 按时间先后看变化；只统计有读出字的记录 */
export function trendOf(attempts: readonly Attempt[]): Trend | null {
  const valid = [...attempts].filter((a) => a.han > 0).sort((a, b) => a.at - b.at)
  if (!valid.length) return null
  return { count: valid.length, first: valid[0].cpm, last: valid[valid.length - 1].cpm, best: Math.max(...valid.map((a) => a.cpm)) }
}

/** 把读速记录按月归并，返回适合画柱状图的最近若干次 */
export function recentAttempts(attempts: readonly Attempt[], limit = 8): Attempt[] {
  return [...attempts].sort((a, b) => b.at - a.at).slice(0, limit).reverse()
}
