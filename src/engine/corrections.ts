import { PINYIN_RE, type Doc } from './text'

// 读音纠错词表。
// 一条纠正记的是「哪个句子里的第几个字，念什么」，而不是「这篇文字的第几个字」：
// 按位置记的话，文字改动一个字，纠正就全对不上了；按句子记，同一句话出现在哪篇文字里都认得，
// 所以可以导出后分享给别人。

export interface Correction {
  /** 改的是哪个字 */
  ch: string
  /** 改成的读音（带声调） */
  py: string
  /** 所在的句子，和正文里一模一样（含标点） */
  sent: string
  /** 这个字在句子里的第几位，从 1 数 */
  at: number
}

/** 词表最多存这么多条，够用，也不至于把本机的存储占满 */
export const CORRECTIONS_LIMIT = 3000

const HAN = /^[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]$/

export function isCorrection(x: unknown): x is Correction {
  if (typeof x !== 'object' || x === null) return false
  const c = x as Record<string, unknown>
  if (typeof c.ch !== 'string' || !HAN.test(c.ch)) return false
  if (typeof c.py !== 'string' || !PINYIN_RE.test(c.py)) return false
  // 句子里不会有制表符和换行：构建文档时制表符已经换成空格，换行用来分段
  if (typeof c.sent !== 'string' || !c.sent || /[\t\n\r]/.test(c.sent)) return false
  if (typeof c.at !== 'number' || !Number.isInteger(c.at) || c.at < 1) return false
  return Array.from(c.sent)[c.at - 1] === c.ch
}

export function isCorrections(x: unknown): x is Correction[] {
  return Array.isArray(x) && x.every(isCorrection)
}

/** 同一个句子的同一个位置只能有一条纠正 */
const keyOf = (c: Correction) => `${c.at}:${c.sent}`

/** 给正文里的一个字生成纠正：记下它所在的句子和它在句子里的位置 */
export function correctionOf(doc: Doc, i: number, py: string): Correction | null {
  const cell = doc.cells[i]
  const sent = cell && cell.sent >= 0 ? doc.sentences[cell.sent] : undefined
  if (!cell?.han || !sent || !PINYIN_RE.test(py)) return null
  return { ch: cell.ch, py, sent: sent.text, at: i - sent.start + 1 }
}

/** 旧版本把纠正按「字序号」存成一张表；换成按句子记的纠正。 */
export function correctionsFromMap(doc: Doc, map: Readonly<Record<number, string>>): Correction[] {
  const out: Correction[] = []
  for (const [key, py] of Object.entries(map)) {
    const c = correctionOf(doc, Number(key), py)
    if (c) out.push(c)
  }
  return out
}

/** 句子 → 这句话在文中是第几句（同一句话可能出现多次） */
function sentencesOf(doc: Doc): Map<string, number[]> {
  const bySent = new Map<string, number[]>()
  doc.sentences.forEach((s, si) => {
    const hits = bySent.get(s.text)
    if (hits) hits.push(si)
    else bySent.set(s.text, [si])
  })
  return bySent
}

/**
 * 把词表落到一篇文档上，返回「字序号 → 读音」。
 * 同一句话在文中出现几次就用上几次；句子找不到、或者那个位置上不是这个字的纠正不落地。
 */
export function locateCorrections(doc: Doc, list: readonly Correction[]): Record<number, string> {
  const bySent = sentencesOf(doc)
  const map: Record<number, string> = {}
  for (const c of list) {
    for (const si of bySent.get(c.sent) ?? []) {
      const i = doc.sentences[si].start + c.at - 1
      if (doc.cells[i]?.han && doc.cells[i].ch === c.ch) map[i] = c.py
    }
  }
  return map
}

/** 词表里在这篇文档上用得上的条目，按它们在正文中第一次出现的位置先后排列。 */
export function correctionsIn(doc: Doc, list: readonly Correction[]): { at: number; c: Correction }[] {
  const bySent = sentencesOf(doc)
  const hits: { at: number; c: Correction }[] = []
  for (const c of list) {
    for (const si of bySent.get(c.sent) ?? []) {
      const i = doc.sentences[si].start + c.at - 1
      if (doc.cells[i]?.han && doc.cells[i].ch === c.ch) {
        hits.push({ at: i, c })
        break
      }
    }
  }
  return hits.sort((a, b) => a.at - b.at)
}

/** 合并词表：同一个位置的读音以新来的为准；返回合并后的词表和变化了多少条。 */
export function mergeCorrections(
  existing: readonly Correction[],
  incoming: readonly Correction[],
  limit = CORRECTIONS_LIMIT,
): { list: Correction[]; added: number; updated: number } {
  const merged = new Map<string, Correction>()
  for (const c of existing) merged.set(keyOf(c), c)
  let added = 0
  let updated = 0
  for (const c of incoming) {
    const old = merged.get(keyOf(c))
    if (!old) added++
    else if (old.py !== c.py) updated++
    merged.set(keyOf(c), c)
  }
  // 超出上限时，从最早记下的开始丢（Map 按插入先后排列）
  while (merged.size > limit) merged.delete(merged.keys().next().value as string)
  return { list: [...merged.values()], added, updated }
}

export function withoutCorrection(list: readonly Correction[], target: Correction): Correction[] {
  const key = keyOf(target)
  return list.filter((c) => keyOf(c) !== key)
}

const HEADER = [
  '# 字间 ZiJian 读音纠错词表',
  '# 每行一条，四栏依次是：字、读音、所在的句子、这个字在句子里是第几个（从 1 数）',
  '# 用法：在字间里打开「读音纠错」，把整段文字贴进「导入词表」',
]

/** 导出成人能读、也能直接贴回来的一段文字。 */
export function serializeCorrections(list: readonly Correction[]): string {
  return [...HEADER, ...list.map((c) => [c.ch, c.py, c.sent, c.at].join('\t'))].join('\n') + '\n'
}

/** 解析一行：四栏用制表符分开。复制粘贴可能把制表符变成空格，所以也按「字、读音、句子、数字」再试一次。 */
function parseLine(line: string): Correction | null {
  let candidate: Correction
  const parts = line.split('\t')
  if (parts.length >= 4) {
    const at = Number(parts[parts.length - 1])
    candidate = { ch: parts[0].trim(), py: parts[1].trim(), sent: parts.slice(2, -1).join('\t'), at }
  } else {
    const m = line.match(/^(\S+)\s+(\S+)\s+(.+)\s+(\d+)$/)
    if (!m) return null
    candidate = { ch: m[1], py: m[2], sent: m[3], at: Number(m[4]) }
  }
  return isCorrection(candidate) ? candidate : null
}

/** 解析粘贴进来或从文件读到的词表。看不懂的行跳过并计数，不让一行坏数据拖垮整张词表。 */
export function parseCorrections(text: string): { list: Correction[]; skipped: number } {
  const list: Correction[] = []
  const seen = new Set<string>()
  let skipped = 0
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    // 只去掉整行两头的空白（还有记事本可能加在开头的 BOM）：句子一栏夹在中间，它自己的空格不受影响
    const line = raw.replace(/^\uFEFF/, '').trim()
    // 以 # 开头又没有制表符的是说明行
    if (!line || (line.startsWith('#') && !line.includes('\t'))) continue
    const c = parseLine(line)
    if (!c) {
      skipped++
      continue
    }
    const key = keyOf(c)
    if (seen.has(key)) continue
    seen.add(key)
    list.push(c)
  }
  return { list, skipped }
}
