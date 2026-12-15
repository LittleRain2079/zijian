// 档案与班级：把「一个人」和「一个班」落到本地存储里。
// 存储分两层：全局键（有哪些档案、当前是谁、有哪些班级）和按档案隔离的数据键。
// 所有函数都不碰 React，方便单独测试。

import { isCorrections, mergeCorrections, type Correction } from './engine/corrections'
import { trendOf, type Attempt } from './engine/fluency'
import { isNumber, isRecord, load, move, peek, save } from './platform/storage'
import {
  isAttempts,
  isClassGroups,
  isPracticeLog,
  isProfiles,
  isWordbook,
  newProfile,
  type ClassGroup,
  type PracticeRecord,
  type Profile,
  type WordEntry,
} from './state'

// 全局键：不属于任何档案，管「有哪些档案 / 当前是谁 / 有哪些班级」
export const G_PROFILES = 'g.profiles'
export const G_ACTIVE = 'g.active'
export const G_CLASSES = 'g.classes'

/** 按档案隔离的键：p.<档案 id>.<原键名> */
export const profileKey = (profileId: string, key: string) => `p.${profileId}.${key}`

// 旧版本把数据存在顶级键（如 zijian.v1.settings），1.2 起挪到「默认档案」名下。
const LEGACY_KEYS = ['settings', 'doc', 'wordbook', 'attempts', 'corrections', 'overrides', 'practice', 'intro', 'print', 'reader'] as const

/**
 * 只跑一次的迁移：把旧版顶级数据搬进一个新档案，并在当前档案里继续用。
 * 已经建过档案（存在全局 profiles）或本来就没有旧数据时，什么都不做。
 */
export function migrateLegacy(): string | null {
  if (peek(G_PROFILES) != null) return null
  const hasLegacy = LEGACY_KEYS.some((k) => peek(k) != null)
  if (!hasLegacy) return null
  const profile = newProfile('我', 'student')
  for (const k of LEGACY_KEYS) move(k, profileKey(profile.id, k))
  save(G_PROFILES, [profile])
  save(G_ACTIVE, profile.id)
  return profile.id
}

/** 一个学生（档案）在使用过程中攒下的数据。 */
export interface StudentData {
  attempts: Attempt[]
  wordbook: WordEntry[]
  practice: Record<string, PracticeRecord>
  corrections: Correction[]
}

/** 从本机存储读出某个档案的数据（用于老师看板）。 */
export function readStudentData(profileId: string): StudentData {
  return {
    attempts: load(profileKey(profileId, 'attempts'), [], isAttempts),
    wordbook: load(profileKey(profileId, 'wordbook'), [], isWordbook),
    practice: load(profileKey(profileId, 'practice'), {}, isPracticeLog),
    corrections: load(profileKey(profileId, 'corrections'), [], isCorrections),
  }
}

/** 把一份学生数据写回本机存储（用于导入合并）。 */
export function writeStudentData(profileId: string, data: StudentData): void {
  save(profileKey(profileId, 'attempts'), data.attempts)
  save(profileKey(profileId, 'wordbook'), data.wordbook)
  save(profileKey(profileId, 'practice'), data.practice)
  save(profileKey(profileId, 'corrections'), data.corrections)
}

/** 一个学生在老师看板上的汇总数字。 */
export interface StudentSummary {
  id: string
  name: string
  role: Profile['role']
  attempts: number
  latestCpm: number | null
  bestCpm: number | null
  words: number
  practiceRight: number
  practiceTotal: number
  corrections: number
}

export function summarizeStudent(profile: Profile, data: StudentData): StudentSummary {
  const trend = trendOf(data.attempts)
  let right = 0
  let total = 0
  for (const r of Object.values(data.practice)) {
    right += r.pick[0] + r.build[0] + (r.listen?.[0] ?? 0) + (r.review?.[0] ?? 0)
    total += r.pick[1] + r.build[1] + (r.listen?.[1] ?? 0) + (r.review?.[1] ?? 0)
  }
  return {
    id: profile.id,
    name: profile.name,
    role: profile.role,
    attempts: data.attempts.length,
    latestCpm: trend?.last ?? null,
    bestCpm: trend?.best ?? null,
    words: data.wordbook.length,
    practiceRight: right,
    practiceTotal: total,
    corrections: data.corrections.length,
  }
}

const ROLE_LABEL: Record<Profile['role'], string> = { teacher: '老师', student: '学生', parent: '家长' }

/** 班级进度汇总导出成 CSV（表格软件能直接打开）。 */
export function classSummaryCsv(rows: readonly StudentSummary[]): string {
  const head = ['姓名', '角色', '读速记录', '最近字/分', '最好字/分', '生字本', '练习正确', '练习总数', '读音纠正']
  const cell = (v: string | number | null) => {
    const s = v == null ? '' : String(v)
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const body = rows.map((r) =>
    [r.name, ROLE_LABEL[r.role], r.attempts, r.latestCpm, r.bestCpm, r.words, r.practiceRight, r.practiceTotal, r.corrections]
      .map(cell)
      .join(','),
  )
  return [head.join(','), ...body].join('\r\n') + '\r\n'
}

/** 完整备份：所有档案、所有班级、每个档案的数据。 */
export interface ClassExport {
  version: 1
  exportedAt: number
  profiles: Profile[]
  classes: ClassGroup[]
  students: Record<string, StudentData>
}

function isStudentData(x: unknown): x is StudentData {
  return isRecord(x) && isAttempts(x.attempts) && isWordbook(x.wordbook) && isPracticeLog(x.practice) && isCorrections(x.corrections)
}

function isClassExport(x: unknown): x is ClassExport {
  return (
    isRecord(x) &&
    x.version === 1 &&
    isNumber(x.exportedAt) &&
    isProfiles(x.profiles) &&
    isClassGroups(x.classes) &&
    isRecord(x.students) &&
    Object.values(x.students).every(isStudentData)
  )
}

export function exportBackup(profiles: readonly Profile[], classes: readonly ClassGroup[]): string {
  const students: Record<string, StudentData> = {}
  for (const p of profiles) students[p.id] = readStudentData(p.id)
  const data: ClassExport = { version: 1, exportedAt: Date.now(), profiles: [...profiles], classes: [...classes], students }
  return JSON.stringify(data, null, 2)
}

/** 解析备份文件。读不懂或形状不对时返回错误，不让坏文件拖垮现有数据。 */
export function parseBackup(text: string): { data: ClassExport } | { error: string } {
  try {
    // 导出的文件开头带 BOM（让 Windows 记事本认出 UTF-8），解析前去掉
    const parsed: unknown = JSON.parse(text.replace(/^\uFEFF/, ''))
    if (!isClassExport(parsed)) return { error: '这不是字间的班级备份文件' }
    return { data: parsed }
  } catch {
    return { error: '读不懂这个文件' }
  }
}

const attemptSig = (a: Attempt) => `${a.at}|${a.title}|${a.han}|${a.errors}|${a.reader ?? ''}`

export interface MergeCounts {
  profiles: number
  classes: number
  attempts: number
  words: number
  corrections: number
}

export interface MergeResult {
  profiles: Profile[]
  classes: ClassGroup[]
  added: MergeCounts
}

/**
 * 把备份合并进现有数据：新增档案、班级，学生数据按去重合并后写回本机。
 * 返回合并后的档案和班级列表，以及新增了多少条。
 */
export function mergeBackup(profiles: readonly Profile[], classes: readonly ClassGroup[], incoming: ClassExport): MergeResult {
  const profileById = new Map(profiles.map((p) => [p.id, p]))
  const classById = new Map(classes.map((c) => [c.id, c]))
  const nextProfiles = [...profiles]
  const nextClasses = [...classes]
  const added: MergeCounts = { profiles: 0, classes: 0, attempts: 0, words: 0, corrections: 0 }

  for (const p of incoming.profiles) {
    if (!profileById.has(p.id)) {
      profileById.set(p.id, p)
      nextProfiles.push(p)
      added.profiles++
    }
  }
  for (const c of incoming.classes) {
    if (!classById.has(c.id)) {
      classById.set(c.id, c)
      nextClasses.push(c)
      added.classes++
    }
  }

  for (const [id, data] of Object.entries(incoming.students)) {
    if (!profileById.has(id)) continue
    const existing = readStudentData(id)
    const merged = mergeStudentData(existing, data)
    writeStudentData(id, merged.data)
    added.attempts += merged.addedAttempts
    added.words += merged.addedWords
    added.corrections += merged.addedCorrections
  }

  return { profiles: nextProfiles, classes: nextClasses, added }
}

function mergeStudentData(
  existing: StudentData,
  incoming: StudentData,
): { data: StudentData; addedAttempts: number; addedWords: number; addedCorrections: number } {
  const seenAttempts = new Set(existing.attempts.map(attemptSig))
  const attempts = [...existing.attempts]
  let addedAttempts = 0
  for (const a of incoming.attempts) {
    const sig = attemptSig(a)
    if (seenAttempts.has(sig)) continue
    seenAttempts.add(sig)
    attempts.push(a)
    addedAttempts++
  }

  const seenWords = new Set(existing.wordbook.map((e) => e.ch))
  const wordbook = [...existing.wordbook]
  let addedWords = 0
  for (const e of incoming.wordbook) {
    if (seenWords.has(e.ch)) continue
    seenWords.add(e.ch)
    wordbook.push(e)
    addedWords++
  }

  const mergedCorrections = mergeCorrections(existing.corrections, incoming.corrections)

  const practice: Record<string, PracticeRecord> = { ...existing.practice }
  for (const [k, v] of Object.entries(incoming.practice)) {
    if (!(k in practice)) practice[k] = v
  }

  return {
    data: { attempts, wordbook, practice, corrections: mergedCorrections.list },
    addedAttempts,
    addedWords,
    addedCorrections: mergedCorrections.added,
  }
}
