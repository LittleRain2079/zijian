import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import type { Attempt } from './engine/fluency'
import { isBool, isNumber, isRecord, isString, load, save } from './platform/storage'

// 应用状态里需要保存到本地的部分，以及它们的校验规则。

export type PinyinMode = 'all' | 'hard' | 'off'
export type ReaderFont = 'kai' | 'hei' | 'song'
export type PaperColor = 'white' | 'cream' | 'mint' | 'yellow'

export interface Settings {
  pinyin: PinyinMode
  /** 词块 */
  chunk: boolean
  /** 专注行 */
  focus: boolean
  fontSize: number
  lineHeight: number
  font: ReaderFont
  paper: PaperColor
  rate: number
}

export const DEFAULT_SETTINGS: Settings = {
  pinyin: 'all',
  chunk: true,
  focus: false,
  fontSize: 28,
  lineHeight: 2.1,
  font: 'kai',
  paper: 'white',
  rate: 0.8,
}

export interface DocInfo {
  title: string
  byline: string
  text: string
  hint?: string
}

export interface WordEntry {
  ch: string
  py: string
  word: string
  wordPy: string
  title: string
  at: number
}

/** [答对的题数, 做过的题数] */
export type Score = [number, number]

export interface PracticeRecord {
  pick: Score
  build: Score
}

const oneOf =
  <T extends string>(...values: readonly T[]) =>
  (x: unknown): x is T =>
    isString(x) && (values as readonly string[]).includes(x)

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

const isScore = (x: unknown): x is Score =>
  Array.isArray(x) && x.length === 2 && isNumber(x[0]) && isNumber(x[1]) && x[0] >= 0 && x[1] >= x[0]

const isStringMap = (x: unknown): x is Record<string, string> =>
  isRecord(x) && Object.values(x).every(isString)

export function sanitizeSettings(s: Settings): Settings {
  return {
    ...s,
    fontSize: clamp(Math.round(s.fontSize), 22, 40),
    lineHeight: clamp(s.lineHeight, 1.7, 2.6),
    rate: clamp(s.rate, 0.5, 1.2),
  }
}

export function isSettings(x: unknown): x is Settings {
  return (
    isRecord(x) &&
    oneOf('all', 'hard', 'off')(x.pinyin) &&
    isBool(x.chunk) &&
    isBool(x.focus) &&
    isNumber(x.fontSize) &&
    isNumber(x.lineHeight) &&
    isNumber(x.rate) &&
    oneOf('kai', 'hei', 'song')(x.font) &&
    oneOf('white', 'cream', 'mint', 'yellow')(x.paper)
  )
}

export function isDocInfo(x: unknown): x is DocInfo {
  return isRecord(x) && isString(x.title) && isString(x.text) && x.text.trim().length > 0 && (x.byline === undefined || isString(x.byline))
}

export function isWordbook(x: unknown): x is WordEntry[] {
  return (
    Array.isArray(x) &&
    x.every((e) => isRecord(e) && isString(e.ch) && isString(e.py) && isString(e.word) && isString(e.wordPy) && isString(e.title))
  )
}

export function isAttempts(x: unknown): x is Attempt[] {
  return (
    Array.isArray(x) &&
    x.every(
      (a) =>
        isRecord(a) &&
        isNumber(a.at) &&
        isString(a.title) &&
        isNumber(a.han) &&
        isNumber(a.errors) &&
        isNumber(a.seconds) &&
        isNumber(a.cpm) &&
        isNumber(a.acc),
    )
  )
}

export type OverrideMap = Record<string, Record<number, string>>

export function isOverrides(x: unknown): x is OverrideMap {
  return isRecord(x) && Object.values(x).every(isStringMap)
}

export function isPracticeLog(x: unknown): x is Record<string, PracticeRecord> {
  return (
    isRecord(x) &&
    Object.values(x).every((r) => isRecord(r) && isScore(r.pick) && isScore(r.build))
  )
}

/** 保存在本机的一组状态：首次读取时校验，之后每次变化都会写回。 */
export function usePersistentState<T>(key: string, initial: T, guard: (x: unknown) => x is T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => load(key, initial, guard))
  useEffect(() => {
    save(key, value)
  }, [key, value])
  return [value, setValue]
}
