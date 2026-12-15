import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import type { CheckinMap } from './engine/checkin'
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

/** 打印设置。三个都是档位的序号，档位在 ui/PrintView.tsx 里 */
export interface PrintSettings {
  /** 字号：0 小 1 标准 2 大 3 特大 */
  size: number
  /** 行距：0 紧凑 1 标准 2 宽松 */
  leading: number
  /** 描红纸的格子：0 小 1 标准 2 大 */
  cell: number
}

export const DEFAULT_PRINT: PrintSettings = { size: 1, leading: 1, cell: 1 }

export function isPrintSettings(x: unknown): x is PrintSettings {
  const level = (v: unknown, max: number) => isNumber(v) && Number.isInteger(v) && v >= 0 && v <= max
  return isRecord(x) && level(x.size, 3) && level(x.leading, 2) && level(x.cell, 2)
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
  /** 1.2 起新增：听音选字、错字重练的成绩；旧记录没有这两项 */
  listen?: Score
  review?: Score
}

/** 档案角色：老师管班级、看进度；学生是读者；家长可以陪读。 */
export type Role = 'teacher' | 'student' | 'parent'

export interface Profile {
  id: string
  name: string
  role: Role
  /** 创建时间 */
  at: number
}

/** 班级：老师把学生档案归到一起，方便看全班进度。 */
export interface ClassGroup {
  id: string
  name: string
  /** 创建这个班级的老师档案 */
  ownerId: string
  /** 班级里的学生档案 id */
  studentIds: string[]
  at: number
}

const oneOf =
  <T extends string>(...values: readonly T[]) =>
  (x: unknown): x is T =>
    isString(x) && (values as readonly string[]).includes(x)

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

const isScore = (x: unknown): x is Score =>
  Array.isArray(x) && x.length === 2 && isNumber(x[0]) && isNumber(x[1]) && x[0] >= 0 && x[1] >= x[0]

/** 读速记录里「当时怎么显示的」这一项；1.1 之前的记录没有 */
const isReadingSetup = (x: unknown): boolean => isRecord(x) && isString(x.pinyin) && isBool(x.chunk) && isBool(x.focus)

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
        isNumber(a.acc) &&
        // 取值范围和 attemptOf 生成的记录一致
        a.han >= 0 &&
        a.errors >= 0 &&
        a.errors <= a.han &&
        a.seconds >= 0 &&
        a.cpm >= 0 &&
        a.acc >= 0 &&
        a.acc <= 1 &&
        // 这两项可以没有（旧记录）；有就必须是对的形状
        (a.setup === undefined || isReadingSetup(a.setup)) &&
        (a.reader === undefined || isString(a.reader)),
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
    Object.values(x).every(
      (r) =>
        isRecord(r) &&
        isScore(r.pick) &&
        isScore(r.build) &&
        (r.listen === undefined || isScore(r.listen)) &&
        (r.review === undefined || isScore(r.review)),
    )
  )
}

/** 错字本：单个常用字 → 错过几次 */
export function isMisses(x: unknown): x is Record<string, number> {
  return (
    isRecord(x) &&
    !Array.isArray(x) &&
    Object.entries(x).every(([k, v]) => [...k].length === 1 && isNumber(v) && Number.isInteger(v) && v > 0)
  )
}

/** 每日打卡：日期（YYYY-MM-DD）→ 当天读的汉字数 */
export function isCheckins(x: unknown): x is CheckinMap {
  return (
    isRecord(x) && !Array.isArray(x) && Object.entries(x).every(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && isNumber(v) && v >= 0)
  )
}

const isRole = (x: unknown): x is Role => x === 'teacher' || x === 'student' || x === 'parent'

export function isProfile(x: unknown): x is Profile {
  return isRecord(x) && isString(x.id) && x.id.length > 0 && isString(x.name) && isRole(x.role) && isNumber(x.at)
}

export function isProfiles(x: unknown): x is Profile[] {
  return Array.isArray(x) && x.every(isProfile) && new Set(x.map((p) => p.id)).size === x.length
}

export function isClassGroup(x: unknown): x is ClassGroup {
  return (
    isRecord(x) &&
    isString(x.id) &&
    x.id.length > 0 &&
    isString(x.name) &&
    isString(x.ownerId) &&
    Array.isArray(x.studentIds) &&
    x.studentIds.every(isString) &&
    isNumber(x.at)
  )
}

export function isClassGroups(x: unknown): x is ClassGroup[] {
  return Array.isArray(x) && x.every(isClassGroup) && new Set(x.map((c) => c.id)).size === x.length
}

/** 生成一个本机唯一的 id（离线单机够用）。 */
export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function newProfile(name: string, role: Role): Profile {
  return { id: newId(), name, role, at: Date.now() }
}

export function newClassGroup(name: string, ownerId: string): ClassGroup {
  return { id: newId(), name, ownerId, studentIds: [], at: Date.now() }
}

/** 保存在本机的一组状态：首次读取时校验，之后每次变化都会写回。 */
export function usePersistentState<T>(key: string, initial: T, guard: (x: unknown) => x is T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => load(key, initial, guard))
  useEffect(() => {
    save(key, value)
  }, [key, value])
  return [value, setValue]
}
