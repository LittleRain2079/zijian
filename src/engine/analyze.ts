import { hanCount, type Doc } from './text'

// 文本分析：生字密度、多音字、句子长度，以及一个粗略的阅读难度参考。
// 难度只是启发式估计，用来给家长和老师一个直观印象，不是测评。

export interface CharHit {
  ch: string
  py: string
  /** 出现次数 */
  n: number
  /** 第一次出现的字序号 */
  first: number
}

export interface Analysis {
  /** 汉字总数 */
  hanCount: number
  /** 不重复的汉字数 */
  uniqueHan: number
  wordCount: number
  /** 不在一级字表里的字（按出现次数排序） */
  rareChars: CharHit[]
  /** 超纲字出现的总次数 */
  rareTokens: number
  /** 超纲字占全部汉字的比例 */
  density: number
  /** 多音字（按出现次数排序） */
  polyChars: CharHit[]
  sentenceCount: number
  /** 平均每句汉字数 */
  avgSentence: number
  longest: { text: string; han: number }
  /** 难度 1–5，越大越难 */
  level: 1 | 2 | 3 | 4 | 5
  levelLabel: string
}

export const LEVEL_LABELS = ['很轻松', '轻松', '适中', '有点挑战', '比较费力'] as const

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))

/** 难度 = 生字密度为主，句子长度为辅。 */
export function difficultyOf(density: number, avgSentence: number): 1 | 2 | 3 | 4 | 5 {
  const score = 0.6 * clamp01(density / 0.05) + 0.4 * clamp01((avgSentence - 8) / 26)
  return score < 0.18 ? 1 : score < 0.36 ? 2 : score < 0.55 ? 3 : score < 0.75 ? 4 : 5
}

export function analyze(doc: Doc): Analysis {
  const rare = new Map<string, CharHit>()
  const poly = new Map<string, CharHit>()
  const unique = new Set<string>()
  let hanCount_ = 0
  for (const cell of doc.cells) {
    if (!cell.han) continue
    hanCount_++
    unique.add(cell.ch)
    if (cell.lvl !== 1) {
      const hit = rare.get(cell.ch)
      if (hit) hit.n++
      else rare.set(cell.ch, { ch: cell.ch, py: cell.py, n: 1, first: cell.i })
    }
    if (cell.poly) {
      const hit = poly.get(cell.ch)
      if (hit) hit.n++
      else poly.set(cell.ch, { ch: cell.ch, py: cell.py, n: 1, first: cell.i })
    }
  }
  const rareChars = [...rare.values()].sort((a, b) => b.n - a.n || a.first - b.first)
  const polyChars = [...poly.values()].sort((a, b) => b.n - a.n || a.first - b.first)
  const sentenceCount = doc.sentences.length
  const avgSentence = sentenceCount ? hanCount(doc, 0, doc.cells.length) / sentenceCount : 0
  let longest = { text: '', han: 0 }
  for (const s of doc.sentences) if (s.han > longest.han) longest = { text: s.text, han: s.han }
  const density = hanCount_ ? rareChars.reduce((n, c) => n + c.n, 0) / hanCount_ : 0
  const level = hanCount_ < 20 ? 1 : difficultyOf(density, avgSentence)
  return {
    hanCount: hanCount_,
    uniqueHan: unique.size,
    wordCount: doc.words.length,
    rareChars,
    rareTokens: rareChars.reduce((n, c) => n + c.n, 0),
    density,
    polyChars,
    sentenceCount,
    avgSentence,
    longest,
    level,
    levelLabel: LEVEL_LABELS[level - 1],
  }
}
