import { LEVEL1, exactHomophones, isCommon, lookAlike, nearHomophones } from './chars'
import { createRng, hashString, shuffle } from './random'
import { lookup } from './segment'
import type { Doc, Word } from './text'

// 练习生成：从刚读过的文本里挑出内容词，用同音字、形近字做干扰项。
// 同一篇文本、同一个种子，生成的题目完全一样。

export interface PickQuestion {
  kind: 'pick'
  /** 目标词第一个字的序号 */
  wordStart: number
  /** 要填的字在词里的位置 */
  targetOffset: number
  word: string
  wordPy: string
  targetPy: string
  answer: string
  options: string[]
  sent: number
}

export interface BuildQuestion {
  kind: 'build'
  wordStart: number
  word: string
  wordPy: string
  tiles: string[]
  sent: number
}

export interface QuestionSet {
  pick: PickQuestion[]
  build: BuildQuestion[]
}

/** 名词、动词、形容词等实词的词性首字母 */
const CONTENT_POS = new Set(['n', 'v', 'a', 'b', 'z', 'i', 'l'])
/** 不适合出题的词 */
const SKIP = new Set(['什么', '怎么', '为什么', '因为', '所以', '但是', '如果', '可以', '已经', '就是', '还是', '不是', '知道'])

interface Candidate {
  word: Word
  text: string
  sent: number
}

function isPureHan(text: string): boolean {
  return [...text].every((c) => isCommon(c))
}

function pyOf(doc: Doc, w: Word): string {
  const pys: string[] = []
  for (let i = w.start; i < w.end; i++) if (doc.cells[i].han) pys.push(doc.cells[i].py)
  return pys.join(' ')
}

/** 文本里适合出题的词：实词、全是一级常用字、落在某一句里 */
function contentWords(doc: Doc, minLen: number, maxLen: number, distinct: boolean): Candidate[] {
  const out: Candidate[] = []
  for (const word of doc.words) {
    const text = word.text
    if (text.length < minLen || text.length > maxLen || !isPureHan(text)) continue
    if (!CONTENT_POS.has(lookup(text)?.pos ?? '') || SKIP.has(text)) continue
    if (distinct && new Set(text).size !== text.length) continue
    const sent = doc.cells[word.start]?.sent ?? -1
    if (sent >= 0) out.push({ word, text, sent })
  }
  return out
}

interface Confusables {
  alike: string[]
  same: string[]
  near: string[]
}

/** 一个字的干扰候选：形近、同音、音近 */
export function confusables(ch: string, py: string, exclude: ReadonlySet<string>): Confusables {
  const ok = (c: string) => c !== ch && !exclude.has(c) && isCommon(c)
  const alike = lookAlike(ch).filter(ok)
  const same = exactHomophones(py).filter((c) => ok(c) && !alike.includes(c))
  const near = nearHomophones(py).filter((c) => ok(c) && !alike.includes(c) && !same.includes(c))
  return { alike, same, near }
}

function randomCommon(rng: () => number, exclude: ReadonlySet<string>): string {
  for (let i = 0; i < 60; i++) {
    const c = LEVEL1[Math.floor(rng() * LEVEL1.length)]
    if (!exclude.has(c)) return c
  }
  return '一'
}

export function makeQuestions(doc: Doc, opts: { pick?: number; build?: number; seed?: number } = {}): QuestionSet {
  const wantPick = opts.pick ?? 6
  const wantBuild = opts.build ?? 4
  const base = opts.seed ?? hashString(doc.text)
  const pickRng = createRng(base)
  const buildRng = createRng(base ^ 0x9e3779b9)

  // 给每个候选词打分：能找到的干扰字越多，越适合出题
  const scored = contentWords(doc, 2, 3, false).map((c) => {
    let best: Confusables & { offset: number; py: string } = { offset: 0, py: '', alike: [], same: [], near: [] }
    const weight = (x: Confusables) => x.alike.length * 2 + x.same.length * 3 + x.near.length
    for (let j = 0; j < c.text.length; j++) {
      const found = confusables(c.text[j], doc.cells[c.word.start + j].py, new Set(c.text))
      if (weight(found) > weight(best)) best = { offset: j, py: doc.cells[c.word.start + j].py, ...found }
    }
    return { ...c, ...best, score: weight(best), tie: pickRng() }
  })

  // 同一个词只出一次，取第一次出现的位置
  const seenText = new Set<string>()
  const unique = scored.filter((s) => !seenText.has(s.text) && seenText.add(s.text))
  const used = new Set<number>()
  const usedSent = new Set<number>()
  const pick: PickQuestion[] = []
  // 分三轮放宽：先挑干扰字多的，再逐步降低要求
  for (const minScore of [4, 2, 0]) {
    // 同一档内按种子打乱顺序，换种子就能换一批词
    const pool = unique
      .filter((s) => !used.has(s.word.start) && s.score >= minScore)
      .sort((a, b) => Math.min(b.score, 8) - Math.min(a.score, 8) || a.tie - b.tie)
    for (const s of pool) {
      if (pick.length >= wantPick) break
      if (used.has(s.word.start) || usedSent.has(s.sent)) continue
      const answer = s.text[s.offset]
      const exclude = new Set(s.text)
      const distractors = shuffle(s.alike, pickRng).slice(0, 2)
      for (const c of shuffle(s.same, pickRng)) if (distractors.length < 3) distractors.push(c)
      for (const c of shuffle(s.near, pickRng)) if (distractors.length < 3) distractors.push(c)
      while (distractors.length < 3) distractors.push(randomCommon(pickRng, new Set([...exclude, ...distractors])))
      pick.push({
        kind: 'pick',
        wordStart: s.word.start,
        targetOffset: s.offset,
        word: s.text,
        wordPy: pyOf(doc, s.word),
        targetPy: s.py,
        answer,
        options: shuffle([answer, ...distractors], pickRng),
        sent: s.sent,
      })
      used.add(s.word.start)
      usedSent.add(s.sent)
    }
  }

  // 拼词：同一个词、同一句话只出一次
  const build: BuildQuestion[] = []
  const buildSeen = new Set<string>()
  const buildSent = new Set<number>()
  for (const c of shuffle(contentWords(doc, 2, 3, true).filter((x) => !used.has(x.word.start)), buildRng)) {
    if (build.length >= wantBuild) break
    if (buildSeen.has(c.text) || buildSent.has(c.sent)) continue
    buildSeen.add(c.text)
    buildSent.add(c.sent)
    let decoy = ''
    for (let j = 0; j < c.text.length && !decoy; j++) {
      const found = confusables(c.text[j], doc.cells[c.word.start + j].py, new Set(c.text))
      decoy = found.alike[0] ?? found.same[0] ?? ''
    }
    decoy ||= randomCommon(buildRng, new Set(c.text))
    build.push({ kind: 'build', wordStart: c.word.start, word: c.text, wordPy: pyOf(doc, c.word), tiles: shuffle([...c.text, decoy], buildRng), sent: c.sent })
  }

  return { pick, build }
}
