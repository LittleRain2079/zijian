import { DICT_TOTAL, WORD_GROUPS } from '../data/dict'

// 确定性分词：最大概率法，打分方式与结巴分词一致——
// 每个词的得分是 ln(词频/总词频)，一句话取总分最高的切法。
// 不依赖浏览器自带的分词，所以在任何设备上切出来的词都一样。

export interface DictEntry {
  /** 约 ln(词频) × 4 */
  level: number
  /** 词性首字母：n 名词、v 动词、a 形容词、d 副词、u 助词、r 代词…… */
  pos: string
}

const MAX_WORD = 8
const CUT_COST = Math.log(DICT_TOTAL) * 4

let table: Map<string, DictEntry> | null = null

function load(): Map<string, DictEntry> {
  const map = new Map<string, DictEntry>()
  for (const [lenText, [words, weights, pos]] of Object.entries(WORD_GROUPS)) {
    const len = Number(lenText)
    const stride = len === 1 ? 2 : 1
    for (let i = 0, j = 0; i < words.length; i += len, j++) {
      map.set(words.slice(i, i + len), { level: weights.charCodeAt(j) - 64, pos: pos.slice(j * stride, j * stride + stride).trim() })
    }
  }
  return map
}

export function lookup(word: string): DictEntry | null {
  table ??= load()
  return table.get(word) ?? null
}

/** 把一段纯汉字切成词。 */
export function splitHan(run: string): string[] {
  table ??= load()
  const n = run.length
  const best = new Float64Array(n + 1)
  const next = new Int32Array(n)
  for (let i = n - 1; i >= 0; i--) {
    let top = (table.get(run[i])?.level ?? 0) - CUT_COST + best[i + 1]
    let cut = i + 1
    const limit = Math.min(MAX_WORD, n - i)
    for (let l = 2; l <= limit; l++) {
      const entry = table.get(run.slice(i, i + l))
      if (!entry) continue
      const score = entry.level - CUT_COST + best[i + l]
      if (score > top) {
        top = score
        cut = i + l
      }
    }
    best[i] = top
    next[i] = cut
  }
  const out: string[] = []
  for (let i = 0; i < n; ) {
    const j = next[i]
    out.push(run.slice(i, j))
    i = j
  }
  return out
}
