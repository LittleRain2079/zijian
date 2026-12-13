import { customPinyin, pinyin } from 'pinyin-pro'
import { charLevel } from './chars'
import { WORD_READINGS, correctedReading, type Neighbors } from './polyphone'
import { lookup, splitHan } from './segment'

// 文档引擎：把一段文字拆成「字 → 词 → 句 → 段」，并给每个汉字注音。
// 全部是纯函数，不依赖浏览器，可以直接在 Node 里测试。

export interface Cell {
  /** 在全文中的序号（含标点） */
  i: number
  ch: string
  /** 注音（带声调），非汉字为空串 */
  py: string
  han: boolean
  /** 《通用规范汉字表》级别：1 一级，2 二级，0 表外 */
  lvl: 0 | 1 | 2
  poly: boolean
  word: number
  sent: number
  para: number
  cluster: number
}

export interface Range {
  /** 起始字序号（含） */
  start: number
  /** 结束字序号（不含） */
  end: number
}

export interface Word extends Range {
  text: string
  py: string
  /** 词性首字母，词典里没有时为空串 */
  pos: string
}

export interface Sentence extends Range {
  text: string
  /** 句内汉字数 */
  han: number
}

export interface Paragraph extends Range {
  text: string
}

export interface Doc {
  text: string
  cells: Cell[]
  words: Word[]
  /** 换行单元：一个词加上紧跟它的标点，行内不会从这里断开 */
  clusters: Range[]
  sentences: Sentence[]
  paragraphs: Paragraph[]
}

const SENT_FINAL = new Set(Array.from('。！？!?…‥．'))
const CLAUSE_BREAK = new Set(Array.from('，、；：,;:—…'))
const OPENING = new Set(Array.from('（(［[｛{「『《〈【“‘〔〖〘〙〚｢'))

export function isSentenceFinal(ch: string): boolean {
  return SENT_FINAL.has(ch)
}

export function isClauseBreak(ch: string): boolean {
  return CLAUSE_BREAK.has(ch)
}

export function isHanCode(code: number): boolean {
  return (
    (code >= 0x3400 && code <= 0x4dbf) || (code >= 0x4e00 && code <= 0x9fff) || (code >= 0xf900 && code <= 0xfaff)
  )
}

export function isHan(ch: string): boolean {
  return ch.length === 1 && isHanCode(ch.charCodeAt(0))
}

/** 一个带声调的拼音，例如「lǜ」「shuǎng」 */
export const PINYIN_RE = /^[a-züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜńňǹḿ]+$/
const PLACEHOLDER = '\uFFFC'

// 把整理好的多音词注册进注音词典，在字符串层面直接生效
customPinyin(WORD_READINGS)

/** 一个字的全部读音；多音字返回多个，单音字返回空数组。 */
const readingsCache = new Map<string, string[]>()
export function readingsOf(ch: string): string[] {
  const hit = readingsCache.get(ch)
  if (hit) return hit
  let out: string[] = []
  try {
    const all = pinyin(ch, { type: 'array', multiple: true, toneType: 'symbol' })
    out = [...new Set(all.filter((r) => PINYIN_RE.test(r)))]
    if (out.length < 2) out = []
    out = out.slice(0, 4)
  } catch {
    out = []
  }
  readingsCache.set(ch, out)
  return out
}

const defaultCache = new Map<string, string>()
/** 一个字单独念时的读音（多音字取最常用的那个）。用在正文之外的字上，比如练习的选项。 */
export function defaultReading(ch: string): string {
  const hit = defaultCache.get(ch)
  if (hit !== undefined) return hit
  let out = ''
  try {
    const first = pinyin(ch, { type: 'array', toneType: 'symbol' })[0] ?? ''
    out = PINYIN_RE.test(first) ? first : ''
  } catch {
    out = ''
  }
  defaultCache.set(ch, out)
  return out
}

type TokenKind = 'word' | 'space' | 'open' | 'close'
interface Token {
  start: number
  end: number
  text: string
  kind: TokenKind
}

const ATOM = /[\u3400-\u4dbf\u4e00-\u9fff]+|[\p{L}\p{N}]+|\s+|./gu
const NUMERAL = new Set(Array.from('一二两三四五六七八九十零'))
const TIME_PART = new Set(Array.from('点分刻半'))
/** 这些单字后面的“着手”才是真正的动词“着手”（来着手准备），其余按动词处理（拍着手说） */
const NOT_BEFORE_ZHUOSHOU = new Set([
  '要', '会', '能', '想', '该', '就', '刚', '才', '已', '正', '在', '不', '没', '到', '至', '即', '将', '也', '又', '还',
  '都', '很', '太', '更', '最', '再', '便', '于', '而', '与', '和', '或', '及', '是', '为', '有', '无', '把', '被', '让',
  '给', '替', '比', '从', '向', '往', '朝', '对', '跟', '离', '且', '但', '却', '来', '去', '先',
])

function tokensOf(line: string, u2c: number[]): Token[] {
  const out: Token[] = []
  const push = (from: number, to: number, kind: TokenKind) =>
    out.push({ start: u2c[from], end: u2c[to], text: line.slice(from, to), kind })
  for (const m of line.matchAll(ATOM)) {
    const s = m[0]
    const at = m.index ?? 0
    if (isHan(s[0])) {
      let off = at
      for (const w of splitHan(s)) {
        push(off, off + w.length, 'word')
        off += w.length
      }
    } else if (/\s/u.test(s[0])) push(at, at + s.length, 'space')
    else if (/[\p{L}\p{N}]/u.test(s)) push(at, at + s.length, 'word')
    else push(at, at + s.length, OPENING.has(s[s.length - 1]) ? 'open' : 'close')
  }

  // “拍着手说”会被切成“拍 | 着手 | 说”，跟在单字动词后的“着手”要拆回“着 | 手”
  for (let i = 1; i < out.length; i++) {
    const t = out[i]
    const p = out[i - 1]
    if (t.kind !== 'word' || t.text !== '着手' || p.kind !== 'word' || p.text.length !== 1) continue
    if (NOT_BEFORE_ZHUOSHOU.has(p.text) || lookup(p.text)?.pos[0] !== 'v') continue
    out.splice(i, 1, { start: t.start, end: t.start + 1, text: '着', kind: 'word' }, { start: t.start + 1, end: t.end, text: '手', kind: 'word' })
  }

  // 数词后面的“封信”要拆开（一 | 封 | 信）
  for (let i = 1; i < out.length; i++) {
    const t = out[i]
    if (t.kind !== 'word' || t.text !== '封信' || out[i - 1].kind !== 'word' || !NUMERAL.has(out[i - 1].text)) continue
    out.splice(i, 1, { start: t.start, end: t.start + 1, text: '封', kind: 'word' }, { start: t.start + 1, end: t.end, text: '信', kind: 'word' })
  }

  // “十 | 一点 | 半”这样的时间词合并成一个词
  for (let i = 0; i < out.length; i++) {
    if (out[i].kind !== 'word' || ![...out[i].text].every((c) => NUMERAL.has(c) || TIME_PART.has(c))) continue
    let j = i
    let text = ''
    while (j < out.length && out[j].kind === 'word' && [...out[j].text].every((c) => NUMERAL.has(c) || TIME_PART.has(c))) {
      text += out[j].text
      j++
    }
    if (j - i > 1 && text.includes('点') && text.length <= 6) {
      const merged: Token = { start: out[i].start, end: out[j - 1].end, text, kind: 'word' }
      out.splice(i, j - i, merged)
    }
  }
  return out
}

function readingsOfParagraph(units: string[]): string[] {
  const sanitized = units.map((u) => (u.length === 1 ? u : PLACEHOLDER)).join('')
  try {
    const arr = pinyin(sanitized, { type: 'array', toneType: 'symbol', nonZh: 'spaced' })
    if (arr.length === units.length) return arr
  } catch {
    /* 落到逐字兜底 */
  }
  return units.map((u) => (isHan(u) ? (pinyin(u, { type: 'array', toneType: 'symbol' })[0] ?? '') : ''))
}

function sliceText(cells: Cell[], start: number, end: number): string {
  let s = ''
  for (let i = start; i < end; i++) s += cells[i].ch
  return s
}

/** 某个字序号区间的原文。 */
export function textOf(doc: Doc, start: number, end: number): string {
  return sliceText(doc.cells, start, end)
}

export function hanCount(doc: Doc, start: number, end: number): number {
  let n = 0
  for (let i = start; i < end; i++) if (doc.cells[i].han) n++
  return n
}

/** 构建文档，并且应用改过的读音（overrides 的键是字序号）。 */
export function buildDoc(text: string, overrides: Readonly<Record<number, string>> = {}): Doc {
  return applyOverrides(buildBase(text), overrides)
}

/** 构建文档的第一步：拆字、分词、注音、断句。这时还没有应用改过的读音。 */
export function buildBase(text: string): Doc {
  const lines = text.replace(/\r\n?/g, '\n').replace(/[\t\u00a0]+/g, ' ').split('\n')
  const cells: Cell[] = []
  const words: Word[] = []
  const clusters: Range[] = []
  const sentences: Sentence[] = []
  const paragraphs: Paragraph[] = []

  lines.forEach((rawLine, paraIndex) => {
    const line = rawLine.trim()
    if (!line) return
    const units = Array.from(line)
    // code unit → code point 的映射
    const u2c: number[] = []
    for (let ui = 0, cp = 0; ui <= line.length; cp++) {
      u2c[ui] = cp
      const code = line.codePointAt(ui)
      if (code === undefined) break
      ui += code > 0xffff ? 2 : 1
    }
    const readings = readingsOfParagraph(units)
    const paraStart = cells.length
    let sentStart = paraStart
    let sentHan = 0
    // 句末标点之后的后引号、后括号要留在句子里，所以先记下“可以结束的位置”
    let pendingEnd = -1
    let cur: (Range & { sealed: boolean }) | null = null

    const closeSentence = (forcedEnd?: number) => {
      const end = forcedEnd ?? pendingEnd
      if (end <= sentStart) return
      sentences.push({ start: sentStart, end, text: sliceText(cells, sentStart, end), han: sentHan })
      sentStart = end
      sentHan = 0
      pendingEnd = -1
    }

    for (const tok of tokensOf(line, u2c)) {
      if (pendingEnd >= 0 && tok.kind !== 'close') closeSentence()
      const startCell = cells.length
      let tokHan = 0
      for (let cp = tok.start; cp < tok.end; cp++) {
        const ch = units[cp]
        const han = isHan(ch)
        const raw = han ? (readings[cp] ?? '') : ''
        if (han) tokHan++
        cells.push({
          i: cells.length,
          ch,
          py: raw && PINYIN_RE.test(raw) ? raw : '',
          han,
          lvl: han ? charLevel(ch) : 0,
          poly: han && readingsOf(ch).length > 1,
          word: -1,
          sent: -1,
          para: paraIndex,
          cluster: -1,
        })
      }
      const endCell = cells.length
      const last = cells[endCell - 1]

      if (tok.kind === 'word') {
        if (cur?.sealed) clusters.push(cur)
        cur = cur && !cur.sealed ? { start: cur.start, end: endCell, sealed: true } : { start: startCell, end: endCell, sealed: true }
        const wordIndex = words.length
        words.push({ start: startCell, end: endCell, text: tok.text, py: '', pos: lookup(tok.text)?.pos ?? '' })
        for (let i = startCell; i < endCell; i++) cells[i].word = wordIndex
        sentHan += tokHan
      } else if (tok.kind === 'space') {
        if (cur) clusters.push(cur)
        clusters.push({ start: startCell, end: endCell })
        cur = null
      } else if (tok.kind === 'open') {
        if (cur) clusters.push(cur)
        cur = { start: startCell, end: endCell, sealed: false }
      } else {
        // 收尾标点一律跟着前面的内容走，避免引号、括号出现在行首
        cur = cur ? { start: cur.start, end: endCell, sealed: cur.sealed } : { start: startCell, end: endCell, sealed: true }
      }

      if (last && isSentenceFinal(last.ch)) pendingEnd = endCell
      else if (last && isClauseBreak(last.ch) && sentHan >= 45) pendingEnd = endCell
      else if (pendingEnd >= 0) pendingEnd = endCell
    }
    if (cur) clusters.push(cur)
    closeSentence(cells.length)
    paragraphs.push({ start: paraStart, end: cells.length, text: line })
  })

  // 多音字纠错：按词和前后邻居判断
  const hanText = (w: Word) => sliceText(cells, w.start, w.end).replace(/[^\u3400-\u9fff\uf900-\ufaff]/g, '')
  const beside = (a: Word, b: Word) => a.end === b.start
  for (let k = 0; k < words.length; k++) {
    const w = words[k]
    const hanCells: Cell[] = []
    for (let i = w.start; i < w.end; i++) if (cells[i].han) hanCells.push(cells[i])
    if (!hanCells.length) continue
    const text = hanCells.map((c) => c.ch).join('')
    const p1 = words[k - 1]
    const p2 = words[k - 2]
    const n1 = words[k + 1]
    const n2 = words[k + 2]
    const near: Neighbors = {
      prev: p1 && beside(p1, w) ? hanText(p1) : '',
      prev2: p1 && p2 && beside(p2, p1) ? hanText(p2) : '',
      next: n1 && beside(w, n1) ? hanText(n1) : '',
      next2: n1 && n2 && beside(n1, n2) ? hanText(n2) : '',
      nextPos: n1 && beside(w, n1) ? n1.pos : '',
    }
    for (const c of hanCells) {
      const fixed = correctedReading(c.ch, text, near)
      if (fixed) c.py = fixed
    }
  }

  for (const word of words) word.py = readingsOfRange(cells, word)
  sentences.forEach((s, si) => {
    for (let i = s.start; i < s.end; i++) cells[i].sent = si
  })
  clusters.forEach((c, ci) => {
    for (let i = c.start; i < c.end; i++) cells[i].cluster = ci
  })

  return { text, cells, words, clusters, sentences, paragraphs }
}

function readingsOfRange(cells: readonly Cell[], range: Range): string {
  let py = ''
  for (let i = range.start; i < range.end; i++) if (cells[i].han) py += (py ? ' ' : '') + cells[i].py
  return py
}

/**
 * 在排好的文档上应用改过的读音（overrides 的键是字序号）。
 * 不改动传进来的文档；没有需要改的地方就原样返回。
 */
export function applyOverrides(doc: Doc, overrides: Readonly<Record<number, string>> = {}): Doc {
  const cells = doc.cells.slice()
  let changed = false
  for (const [key, py] of Object.entries(overrides)) {
    const cell = cells[Number(key)]
    if (!cell?.han || !PINYIN_RE.test(py) || cell.py === py) continue
    cells[cell.i] = { ...cell, py }
    changed = true
  }
  if (!changed) return doc
  const words = doc.words.map((word) => ({ ...word, py: readingsOfRange(cells, word) }))
  return { ...doc, cells, words }
}

/** 把一句话切成朗读小块：在逗号类标点后断开，过长的再在词边界断开。 */
export function chunksOfSentence(doc: Doc, sentIndex: number): Range[] {
  const sent = doc.sentences[sentIndex]
  if (!sent) return []
  const parts: Range[] = []
  let start = sent.start
  for (let i = sent.start; i < sent.end; i++) {
    if (isClauseBreak(doc.cells[i].ch) || i === sent.end - 1) {
      parts.push({ start, end: i + 1 })
      start = i + 1
    }
  }
  const out: Range[] = []
  for (const part of parts) {
    let from = part.start
    let han = 0
    for (let i = part.start; i < part.end; i++) {
      const cell = doc.cells[i]
      if (cell.han) han++
      const next = doc.cells[i + 1]
      const wordEnd = !next || next.word !== cell.word
      if (han >= 12 && wordEnd && i + 1 < part.end) {
        out.push({ start: from, end: i + 1 })
        from = i + 1
        han = 0
      }
    }
    if (from < part.end) out.push({ start: from, end: part.end })
  }
  return out
}
