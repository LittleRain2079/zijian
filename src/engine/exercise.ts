import { LEVEL1, exactHomophones, isCommon, lookAlike, nearHomophones } from './chars'
import { createRng, hashString, shuffle } from './random'
import { lookup } from './segment'
import { defaultReading, type Doc, type Word } from './text'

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
  /** 听音选字：读出这个词，选出听到的那个字。结构和选字填空一样，只是不给出上下文 */
  listen: PickQuestion[]
}

/** 错字重练的题：看拼音，从四个字里选出它 */
export interface ReviewQuestion {
  kind: 'review'
  ch: string
  py: string
  /** 这个字已经错过几次（生成题目时的记录） */
  times: number
  options: string[]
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

type Scored = Candidate & Confusables & { offset: number; py: string; score: number; tie: number }

/** 一个候选词变成一道选字题：答案 + 三个干扰字，打乱顺序 */
function toPickQuestion(doc: Doc, s: Scored, rng: () => number): PickQuestion {
  const answer = s.text[s.offset]
  const exclude = new Set(s.text)
  const distractors = shuffle(s.alike, rng).slice(0, 2)
  for (const c of shuffle(s.same, rng)) if (distractors.length < 3) distractors.push(c)
  for (const c of shuffle(s.near, rng)) if (distractors.length < 3) distractors.push(c)
  while (distractors.length < 3) distractors.push(randomCommon(rng, new Set([...exclude, ...distractors])))
  return {
    kind: 'pick',
    wordStart: s.word.start,
    targetOffset: s.offset,
    word: s.text,
    wordPy: pyOf(doc, s.word),
    targetPy: s.py,
    answer,
    options: shuffle([answer, ...distractors], rng),
    sent: s.sent,
  }
}

export function makeQuestions(doc: Doc, opts: { pick?: number; build?: number; listen?: number; seed?: number } = {}): QuestionSet {
  const wantPick = opts.pick ?? 6
  const wantBuild = opts.build ?? 4
  const wantListen = opts.listen ?? 4
  const base = opts.seed ?? hashString(doc.text)
  const pickRng = createRng(base)
  const buildRng = createRng(base ^ 0x9e3779b9)
  const listenRng = createRng(base ^ 0x51ed270b)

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
      pick.push(toPickQuestion(doc, s, pickRng))
      used.add(s.word.start)
      usedSent.add(s.sent)
    }
  }

  // 听音选字：不给上下文，所以不限制句子；只避开选字填空已经用过的词。
  // 用单独的集合记账：拼词只避开选字填空，不受听音题影响
  const listen: PickQuestion[] = []
  const listenUsed = new Set(used)
  const listenPool = shuffle(unique.filter((s) => !listenUsed.has(s.word.start)), listenRng)
  for (const s of listenPool) {
    if (listen.length >= wantListen) break
    listen.push(toPickQuestion(doc, s, listenRng))
    listenUsed.add(s.word.start)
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

  return { pick, build, listen }
}

/**
 * 错字重练：把「错字 → 错过几次」变成看拼音选字的题。
 * 错得多的先练；同一批错字、同一个种子，题目完全一样。
 */
export function makeReviewQuestions(misses: Record<string, number>, opts: { count?: number; seed?: number } = {}): ReviewQuestion[] {
  const want = opts.count ?? 6
  const rng = createRng(opts.seed ?? 0x5eed)
  // 错得多的排前面，次数一样时按字排序，保证稳定
  const pool = Object.entries(misses)
    .filter(([ch, n]) => n > 0 && isCommon(ch))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'))
    .slice(0, want * 2)
  return shuffle(pool, rng)
    .slice(0, want)
    .map(([ch, times]) => {
      const py = defaultReading(ch)
      const found = confusables(ch, py, new Set([ch]))
      const distractors = shuffle(found.alike, rng).slice(0, 2)
      for (const c of shuffle(found.same, rng)) if (distractors.length < 3) distractors.push(c)
      for (const c of shuffle(found.near, rng)) if (distractors.length < 3) distractors.push(c)
      while (distractors.length < 3) distractors.push(randomCommon(rng, new Set([ch, ...distractors])))
      return { kind: 'review' as const, ch, py, times, options: shuffle([ch, ...distractors], rng) }
    })
}
