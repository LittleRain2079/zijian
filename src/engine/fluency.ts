// 一分钟读速：读 60 秒（或任意时长），记下读到了哪里、读错了几个字，
// 算出每分钟读多少字、正确率多少。这是老师常用的朗读流畅度口径，不是测评。
// 每条记录还会记下当时正文是怎么显示的（注音、词块、专注行）和是谁读的，
// 这样想比较「开着」和「关着」的差别时，导出来就能分开看。

export const FLUENCY_SECONDS = 60

export interface ReadingSetup {
  /** 注音：all 全部 / hard 只注难字 / off 不注音 */
  pinyin: string
  /** 词块 */
  chunk: boolean
  /** 专注行 */
  focus: boolean
}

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
  /** 读的时候正文是怎么显示的。1.1 之前的记录没有这一项 */
  setup?: ReadingSetup
  /** 是谁读的（可以不填） */
  reader?: string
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

export function attemptOf(
  han: number,
  errors: number,
  seconds: number,
  title: string,
  at = Date.now(),
  extra: { setup?: ReadingSetup; reader?: string } = {},
): Attempt {
  const safeErrors = Math.max(0, Math.min(errors, han))
  const reader = extra.reader?.trim()
  return {
    at,
    title,
    han,
    errors: safeErrors,
    seconds: Math.max(0, seconds),
    cpm: cpmOf(han, seconds),
    acc: accuracyOf(han, safeErrors),
    ...(extra.setup ? { setup: extra.setup } : {}),
    ...(reader ? { reader } : {}),
  }
}

const PINYIN_LABELS: Record<string, string> = { all: '注音全部', hard: '只注难字', off: '不注音' }

/** 「注音全部 · 词块开 · 专注行关」 */
export function setupLabel(setup?: ReadingSetup): string {
  if (!setup) return '没记显示设置'
  return [PINYIN_LABELS[setup.pinyin] ?? '注音？', setup.chunk ? '词块开' : '词块关', setup.focus ? '专注行开' : '专注行关'].join(' · ')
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

/** 「12-05 14:03」这样的本地时间；pad 是补到几位 */
function localStamp(at: number): string {
  const d = new Date(at)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 表格软件（Excel、WPS）能直接打开的 CSV：按时间先后，每行一条记录 */
export function attemptsCsv(attempts: readonly Attempt[]): string {
  const head = ['日期时间', '读者', '文字', '读了多少字', '读错几个', '用时（秒）', '字/分', '正确率', '注音', '词块', '专注行']
  const cell = (v: string | number) => {
    const s = String(v)
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const rows = [...attempts].sort((a, b) => a.at - b.at).map((a) => [
    localStamp(a.at),
    a.reader ?? '',
    a.title,
    a.han,
    a.errors,
    a.seconds.toFixed(1),
    a.cpm,
    `${Math.round(a.acc * 100)}%`,
    a.setup ? (PINYIN_LABELS[a.setup.pinyin] ?? '') : '',
    a.setup ? (a.setup.chunk ? '开' : '关') : '',
    a.setup ? (a.setup.focus ? '开' : '关') : '',
  ])
  return [head, ...rows].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}
